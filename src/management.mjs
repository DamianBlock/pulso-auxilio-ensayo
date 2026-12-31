import {check,str,int,coord,distance,now,id,SERVICES,isLegacyService,VEHICLE_TYPES,TRANSPORTS,flag,phone,profileRow,settingsOf,recordSettings,audit,estadoDocumental} from './util.mjs'
import {huellaDni,prepararDocumentos} from './identidad.mjs'
import {actualizarFicha} from './verificacion.mjs'

const max=Number.MAX_SAFE_INTEGER
const byId=value=>str(value,1,80,'Identificador')
async function balance(db,provider){
  return int((await db.get('SELECT COALESCE(SUM(amount),0) AS value FROM effective_ledger WHERE provider_id=?',provider)).value,0,max)
}
async function updateProfile(db,user,b,trial,pilot,documents){
  if(trial)check(!['dni','licencia','patente','cedula','seguro','foto'].some(key=>Object.hasOwn(b,key)),
    'La demo solo admite documentos de ejemplo.')
  const zone=await db.get('SELECT * FROM zones WHERE id=? AND active=1',byId(b.zone_id))
  check(zone,'Elegí una localidad con cobertura.')
  const lat=coord(b.lat,-90,90),lon=coord(b.lon,-180,180)
  check(distance(lat,lon,zone.lat,zone.lon)<=zone.radius_km,'Tu ubicación queda fuera de la localidad elegida.')
  check(Array.isArray(b.services)&&b.services.length>0&&b.services.every(k=>typeof k==='string'&&Object.hasOwn(SERVICES,k)),
    'Elegí al menos un servicio válido.')
  const services=JSON.stringify([...new Set(b.services)].sort())
  const existing=await db.get('SELECT * FROM providers WHERE id=?',user.id)
  // Conservar campos al pausar desde un cliente anterior, sin ampliar la ficha.
  const onlyLegacyServices=b.services.every(isLegacyService)
  const legacy=!pilot&&!existing&&b.vehicle_types===undefined&&b.transport===undefined&&onlyLegacyServices
  check(existing||legacy||b.vehicle_types!==undefined,'Indicá qué vehículos atendés.')
  const types=b.vehicle_types===undefined?JSON.parse(existing?.vehicle_types??'["car"]'):b.vehicle_types
  check(Array.isArray(types)&&types.length>0&&types.every(k=>typeof k==='string'&&Object.hasOwn(VEHICLE_TYPES,k)),
    'Elegí si atendés autos, motos o ambos.')
  const vehicleTypes=JSON.stringify([...new Set(types)].sort())
  const transport=b.transport===undefined?(existing?.transport??'unspecified'):b.transport
  check(typeof transport==='string'&&Object.hasOwn(TRANSPORTS,transport),'Elegí cómo llegás al lugar.')
  check(transport!=='unspecified'||legacy||(existing?.transport==='unspecified'&&!types.includes('moto')&&onlyLegacyServices),
    'Indicá el medio que usás para llegar al lugar.')
  check(transport!=='moto'||!b.services.includes('tow'),'Para ofrecer grúa y remolque necesitás otro medio de traslado.')
  const radius=coord(b.radius_km,1,500)
  const revised=existing && (existing.zone_id!==zone.id || ((pilot||documents)&&radius>existing.radius_km) || JSON.stringify(JSON.parse(existing.services).sort())!==services ||
    existing.vehicle_types!==vehicleTypes || existing.transport!==transport || b.documents!==undefined)
  if(revised) check(!await db.get("SELECT id FROM jobs WHERE provider_id=? AND status NOT IN ('completed','cancelled')",user.id),
    'Terminá los trabajos en curso antes de cambiar la ficha o presentar nuevos documentos.',409)
  let documentation=b.documents===undefined?existing?.documentation:await prepararDocumentos(b.documents,trial,pilot||documents?.simulation)
  check(existing?.transport===transport||b.documents!==undefined,'Presentá la documentación para el medio de llegada elegido.')
  check(estadoDocumental(documentation).valid,'Completá o renová los documentos personales y del vehículo.')
  if(documents&&(!existing||revised)){
    documentation=await actualizarFicha(db,user.id,documentation,b.documents!==undefined,services)
  }
  const approved=revised?0:(existing?.approved||0)
  await db.run(`INSERT INTO providers(id,zone_id,lat,lon,radius_km,schedule,services,available,bio,approved,vehicle_types,transport,documentation)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET zone_id=excluded.zone_id,
    lat=excluded.lat,lon=excluded.lon,radius_km=excluded.radius_km,schedule=excluded.schedule,
    services=excluded.services,available=excluded.available,bio=excluded.bio,approved=excluded.approved,
    vehicle_types=excluded.vehicle_types,transport=excluded.transport,documentation=excluded.documentation`,
    user.id,zone.id,lat,lon,radius,str(b.schedule,2,160,'Horario'),services,flag(b.available),
    str(b.bio??'',0,400,'Descripción'),approved,vehicleTypes,transport,documentation)
  return {ok:true,approved}
}
async function providerApi({db,user,path,method,body:b,trial,pilot,documents}){
  check(user.role==='provider','Solo para prestadores.',403)
  if(path==='/api/profile'&&method==='POST') return updateProfile(db,user,b,trial,pilot,documents)
  if(path==='/api/account'&&method==='GET'){
    // Para el resumen del prestador se usa el importe contratado, incluso si
    // cambió la comisión o si el trabajo estaba exento. No sumar los pagos.
    const ledger=await db.all(pilot?`SELECT l.*,c.total FROM effective_ledger l
      LEFT JOIN effective_contracts c ON l.kind='charge' AND c.job_id=l.job_id AND c.provider_id=l.provider_id
      WHERE l.provider_id=? ORDER BY l.created_at DESC`:
      'SELECT * FROM ledger WHERE provider_id=? ORDER BY created_at DESC',user.id)
    const exemptions=await db.all(`SELECT e.*,u.name AS driver_name FROM exemptions e
      JOIN users u ON u.id=e.driver_id WHERE e.provider_id=? ORDER BY e.created_at DESC`,user.id)
    const signup=await db.get('SELECT terms,created_at FROM subscriptions WHERE provider_id=?',user.id)
    const subscription=signup ? {created_at:signup.created_at,terms:JSON.parse(signup.terms)} : null
    return {ledger,exemptions,balance:await balance(db,user.id),subscription}
  }
  if(path==='/api/exemptions'&&method==='POST'){
    const profile=await db.get('SELECT documentation FROM providers WHERE id=? AND approved=1',user.id)
    check(profile,'Falta aprobar tu ficha.',403)
    if(documents)check(estadoDocumental(profile.documentation).valid&&estadoDocumental(profile.documentation).cleared!==false,'Renová la documentación para solicitar una acreditación.',403)
    const driver=await db.get("SELECT id FROM users WHERE role='driver' AND phone=?",phone(b.phone))
    check(driver,'Revisá el celular del conductor registrado.')
    const evidence=str(b.evidence,3,1000,'Acreditación')
    check(!await db.get('SELECT id FROM exemptions WHERE provider_id=? AND driver_id=?',user.id,driver.id),
      'Ya hay una acreditación para este vínculo.',409)
    await db.run('INSERT INTO exemptions (id,provider_id,driver_id,evidence,approved,created_at) VALUES (?,?,?,?,0,?)',
      id(),user.id,driver.id,evidence,now())
    return {ok:true}
  }
}
async function dashboard(db){
  const rows=await db.all(`SELECT p.*,u.name,u.phone,
    (SELECT AVG(CAST(stars AS DOUBLE PRECISION)) FROM reviews r WHERE r.provider_id=p.id) AS rating,
    (SELECT COUNT(*) FROM reviews r WHERE r.provider_id=p.id) AS review_count,
    (SELECT COALESCE(SUM(l.amount),0) FROM effective_ledger l WHERE l.provider_id=p.id) AS balance
    FROM providers p JOIN users u ON p.id=u.id ORDER BY p.approved,u.name`)
  const providers=rows.map(profileRow)
  const incidents=await db.all(`SELECT i.*,u.name AS actor_name FROM incidents i JOIN users u ON u.id=i.actor_id
    ORDER BY i.created_at DESC`)
  const exemptions=await db.all(`SELECT e.*,p.name AS provider_name,d.name AS driver_name FROM exemptions e
    JOIN users p ON e.provider_id=p.id JOIN users d ON e.driver_id=d.id ORDER BY e.created_at DESC`)
  const ledger=await db.all(`SELECT l.*,u.name AS provider_name FROM effective_ledger l JOIN users u ON u.id=l.provider_id ORDER BY l.created_at DESC`)
  const metrics=await db.get(`SELECT (SELECT COUNT(*) FROM jobs) AS jobs,
    (SELECT COUNT(*) FROM jobs WHERE status='open') AS open,
    (SELECT COUNT(*) FROM users WHERE role='driver') AS drivers,
    (SELECT COALESCE(SUM(amount),0) FROM effective_ledger) AS balance,
    COUNT(*) AS completed,COALESCE(SUM(c.total),0) AS volume,COALESCE(SUM(c.commission),0) AS commission
    FROM effective_contracts c JOIN jobs j ON j.id=c.job_id WHERE j.status='completed'`)
  const log=await db.all('SELECT * FROM audit ORDER BY created_at DESC LIMIT 100')
  const settings_history=await db.all(`SELECT h.*,u.name AS actor_name FROM settings_history h
    LEFT JOIN users u ON u.id=h.actor_id ORDER BY h.updated_at DESC`)
  return {providers,incidents,exemptions,ledger,metrics,audit:log,settings_history}
}
function promotionEnd(value){
  const text=str(value,0,40,'Fin de promoción')
  if(!text)return ''
  const parts=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?Z$/.exec(text)
  check(parts && Number.isFinite(Date.parse(text)),'Fecha de promoción inválida.')
  const normalized=parts[1]+':'+(parts[2]??'00')+'.'+(parts[3]??'').padEnd(3,'0')+'Z'
  check(new Date(text).toISOString()===normalized,'Fecha de promoción inválida.')
  return normalized
}
async function settings(db,b,user){
  const previous=await settingsOf(db)
  // Aceptar clientes de la API v1. El panel siempre compara la versión que mostró.
  if(b.expected_updated_at!==undefined){
    check(b.expected_updated_at===previous.updated_at,
      'Las condiciones cambiaron mientras editabas. Actualizá la pantalla y revisá la nueva versión.',409)
  }
  const cash=flag(b.cash_enabled),transfer=flag(b.transfer_enabled)
  check(cash||transfer,'Dejá al menos un medio de pago habilitado.')
  const promo=promotionEnd(b.promo_until)
  const registration=int(b.registration_cents??previous.registration_cents,0,max,'Registro')
  check(flag(b.free_registration)===Number(registration===0),'El precio de registro es inconsistente.')
  // Diferenciar cambios aun cuando el reloj se repita o retroceda.
  const stamp=new Date(Math.max(Date.now(),Date.parse(previous.updated_at)+1)).toISOString()
  await db.run(`UPDATE settings SET commission_bps=?,commission_enabled=?,cash_enabled=?,transfer_enabled=?,
    free_registration=?,monthly_cents=?,registration_cents=?,promo_until=?,updated_at=? WHERE id='main'`,
    int(b.commission_bps,0,10000,'Porcentaje'),flag(b.commission_enabled),cash,transfer,
    b.free_registration,int(b.monthly_cents,0,max,'Abono'),registration,promo,stamp)
  await recordSettings(db,user.id)
  return JSON.stringify(await settingsOf(db))
}
async function zone(db,b){
  const fields=['name','department','province','country'].map(k=>str(b[k],2,90,'Localidad o región'))
  const key=b.id?byId(b.id):id()
  check(!await db.get('SELECT id FROM zones WHERE name=? AND department=? AND province=? AND country=? AND id<>?',...fields,key),
    'Ya existe esa localidad.',409)
  const args=[...fields,coord(b.lat,-90,90),coord(b.lon,-180,180),coord(b.radius_km,1,500),flag(b.active),key]
  if(b.id){
    const {changes}=await db.run('UPDATE zones SET name=?,department=?,province=?,country=?,lat=?,lon=?,radius_km=?,active=? WHERE id=?',...args)
    check(changes,'Localidad inexistente.',404)
  }else await db.run('INSERT INTO zones (name,department,province,country,lat,lon,radius_km,active,id) VALUES (?,?,?,?,?,?,?,?,?)',...args)
  return key
}
export async function management(ctx){
  const {db,user,path,body:b,method}=ctx
  // Paso de actualización para cuentas anteriores a 004. La misma transacción
  // revierte la huella si la solicitud de auxilio es rechazada.
  if(path==='/api/jobs'&&method==='POST'&&user.role==='driver'){
    if(ctx.trial)check(b.dni===undefined||b.dni==='DEMO-DNI','Usá el DNI de ejemplo.')
    else if(await db.get('SELECT id FROM users WHERE id=? AND dni_hash IS NULL',user.id)){
      await db.run('UPDATE users SET dni_hash=? WHERE id=? AND dni_hash IS NULL',await huellaDni(b.dni),user.id)
    }
    delete b.dni
  }
  if(['/api/profile','/api/account','/api/exemptions'].includes(path)) return providerApi(ctx)
  if(!path.startsWith('/api/admin')) return
  check(user.role==='admin','Solo para administración.',403)
  if(path==='/api/admin'&&method==='GET') return dashboard(db)
  if(method!=='POST') return
  let detail
  switch(path){
    case '/api/admin/settings':detail=await settings(db,b,user);break
    case '/api/admin/zones':detail=await zone(db,b);break
    case '/api/admin/approve':
    case '/api/admin/exemption':{
      const table=path.endsWith('approve')?'providers':'exemptions'
      if(table==='providers'&&b.approved===1){
        const p=await db.get('SELECT documentation FROM providers WHERE id=?',byId(b.id))
        check(p,'No se encontró la ficha.',404)
        const docs=estadoDocumental(p.documentation)
        check(docs.valid,'Faltan documentos o hay vencimientos pendientes.',409)
        if(ctx.documents){
          const provider=await db.get("SELECT id,phone,role FROM users WHERE id=? AND role='provider'",b.id)
          check(provider&&docs.example===ctx.documents.simulation&&b.documents_reviewed===true,'Confirmá la revisión de la ficha y las vigencias.',409)
          check(!!docs.review_id&&docs.review_id===b.review_id,'La ficha cambió. Actualizá y volvé a revisar los datos.',409)
          const until=await ctx.documents.authorize(db,provider)
          await db.run('UPDATE providers SET documentation=? WHERE id=?',JSON.stringify({...JSON.parse(p.documentation),clearance_until:until}),b.id)
        }else check(docs.example||b.documents_reviewed===true,'Confirmá el cotejo personal y del vehículo antes de habilitar la ficha.',409)
      }
      const {changes}=await db.run('UPDATE '+table+' SET approved=? WHERE id=?',flag(b.approved),byId(b.id))
      check(changes,'No se encontró la ficha.',404)
      detail=b.id+' · '+(b.approved?'aprobado':'suspendido')
      break
    }
    case '/api/admin/resolve':{
      const {changes}=await db.run('UPDATE incidents SET resolution=? WHERE id=? AND resolution IS NULL',
        str(b.resolution,3,1000,'Resolución'),byId(b.id))
      check(changes,'Incidencia inexistente o cerrada.',409)
      detail=b.id
      break
    }
    case '/api/admin/payment':{
      const provider=byId(b.provider_id)
      const amount=int(b.amount,1,max,'Importe')
      const note=str(b.note,3,250,'Referencia')
      check(!await db.get("SELECT id FROM ledger WHERE provider_id=? AND kind='payment' AND note=?",provider,note),
        'Esta referencia ya se registró para el prestador. Usá una referencia única por pago.',409)
      check(amount<=await balance(db,provider),'El pago supera la deuda pendiente.',409)
      const key=id()
      await db.run("INSERT INTO ledger (id,job_id,provider_id,kind,amount,note,created_at) VALUES (?,NULL,?,'payment',?,?,?)",
        key,provider,-amount,note,now())
      detail=key
      break
    }
    default:return
  }
  await audit(db,user,path.split('/').at(-1),detail)
  return {ok:true}
}
