import {createHash} from 'node:crypto'
import {check,id,int,now,str,SERVICES,estadoDocumental} from './util.mjs'
import {lastChoice} from './consentimiento.mjs'

// El taller no crea cuentas, pedidos del mercado, exenciones, contratos ni asientos.
// Todos los identificadores de dueño provienen de la sesión o del QR publicado.
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const invalid='Identificador inválido.'
const refresh='El registro cambió. Actualizá el taller antes de guardar.'
const absent='No se encontró el registro.'
const cardMissing='La tarjeta no está disponible.'
const workColumns=`id,revision,client_id,client_name,vehicle,origin,title,detail,work_date AS date,work_time AS time,
  status,labor_cents,materials_cents,travel_cents,other_cents,total_cents,commission_cents,recorded_at`
const fields={
  client:['id','revision','name','phone','vehicle','notes','origin'],
  work:['id','revision','client_id','title','detail','date','time','labor_cents','materials_cents','travel_cents','other_cents','status'],
  reminder:['id','revision','client_id','date','title','done'],
  expense:['date','category','detail','amount_cents'],
  card:['revision','alias','description','hours','zone','published'],
  inquiry:['id','revision','status']
}
function identifier(value){
  check(typeof value==='string'&&uuid.test(value),invalid)
  return value
}
function date(value){
  check(typeof value==='string'&&/^20\d\d-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&
    new Date(value).toISOString().slice(0,10)===value,'Revisá la fecha.')
  return value
}
function amount(value,min=0){return int(value,min,1000000000,'Centavos')}
function allowed(body,keys){
  check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.entries(body).every(([key,v])=>
    keys.includes(key)&&['number','string','boolean'].includes(typeof v)),'Datos inesperados en el taller.')
  identifier(body.request_id)
}
function revision(body){
  if(!Object.hasOwn(body,'id')){
    check(!Object.hasOwn(body,'revision'),'No indiques una versión al crear el registro.')
    return 0
  }
  identifier(body.id)
  return int(body.revision,1,2147483646,'Versión')
}

// El servidor ejecuta este bloque dentro de la transacción de escritura.
// Un reintento devuelve el mismo identificador y la vista vigente del dueño.
async function once(db,actor,scope,body,save){
  const digest=createHash('sha256').update(JSON.stringify([scope,Object.entries(body).sort(([a],[b])=>a.localeCompare(b))])).digest('hex')
  const prior=await db.get('SELECT digest,saved_id FROM workshop_requests WHERE actor_id=? AND request_id=?',actor,body.request_id)
  if(prior){
    check(prior.digest===digest,'La solicitud ya se usó con otros datos.',409)
    return prior.saved_id
  }
  const saved=await save()
  await db.run('INSERT INTO workshop_requests(actor_id,request_id,digest,saved_id,created_at) VALUES (?,?,?,?,?)',
    actor,body.request_id,digest,saved,now())
  return saved
}

async function client(db,owner,body){
  const rev=revision(body),key=rev?body.id:id()
  check(['propio','whatsapp','qr'].includes(body.origin),'Revisá el origen del cliente.')
  const phone=str(body.phone??'',0,32,'Teléfono')
  check(!phone||(/^[+\d ()-]+$/.test(phone)&&/\d/.test(phone)),'Revisá el teléfono de prueba.')
  const data=[str(body.name,2,80,'Nombre'),phone,str(body.vehicle??'',0,80,'Vehículo'),
    str(body.notes??'',0,300,'Notas'),body.origin]
  if(rev){
    await getClient(db,owner,key)
    const result=await db.run(`UPDATE workshop_clients SET revision=revision+1,name=?,phone=?,vehicle=?,notes=?,origin=?
      WHERE provider_id=? AND id=? AND revision=?`,...data,owner,key,rev)
    check(result.changes===1,refresh,409)
  }else{
    await db.run(`INSERT INTO workshop_clients(provider_id,id,revision,name,phone,vehicle,notes,origin)
      VALUES (?,?,1,?,?,?,?,?)`,owner,key,...data)
  }
  return key
}
async function getClient(db,owner,key){
  const row=await db.get('SELECT id,name,vehicle,origin FROM workshop_clients WHERE provider_id=? AND id=?',owner,identifier(key))
  check(row,absent,404)
  return row
}
async function work(db,owner,body){
  const rev=revision(body),key=rev?body.id:id()
  if(rev){
    const current=await db.get(`SELECT ${workColumns} FROM workshop_works
      WHERE provider_id=? AND id=? ORDER BY revision DESC LIMIT 1`,owner,key)
    check(current,absent,404)
    check(current.revision===rev,refresh,409)
    check(!['completed','cancelled'].includes(current.status),'El trabajo ya se cerró.',409)
    check(!Object.hasOwn(body,'client_id')||current.client_id===body.client_id,'No se puede cambiar el cliente de un trabajo.')
    body={...current,...body}
  }
  const c=await getClient(db,owner,body.client_id)
  check(['quote','scheduled','completed','cancelled'].includes(body.status),'Estado de trabajo inválido.')
  check(typeof body.time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.time),'Revisá la hora.')
  const cents=[body.labor_cents,body.materials_cents,body.travel_cents,body.other_cents].map(v=>amount(v))
  const total=Number(cents.reduce((sum,n)=>sum+BigInt(n),0n))
  await db.run(`INSERT INTO workshop_works(provider_id,id,revision,client_id,client_name,vehicle,origin,title,detail,
    work_date,work_time,status,labor_cents,materials_cents,travel_cents,other_cents,total_cents,commission_cents,recorded_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)`,owner,key,rev+1,c.id,c.name,c.vehicle,c.origin,
    str(body.title,2,100,'Trabajo'),str(body.detail??'',0,500,'Detalle'),date(body.date),body.time,body.status,...cents,total,now())
  return key
}
async function reminder(db,owner,body){
  const rev=revision(body),key=rev?body.id:id()
  if(rev){
    const current=await db.get(`SELECT revision,client_id,title,due_date AS date,done FROM workshop_reminders
      WHERE provider_id=? AND id=?`,owner,key)
    check(current,absent,404)
    check(current.revision===rev,refresh,409)
    body={...current,done:!!current.done,...body}
  }
  check(typeof body.done==='boolean','Estado del recordatorio inválido.')
  const c=await getClient(db,owner,body.client_id)
  const data=[c.id,str(body.title,2,100,'Recordatorio'),date(body.date),Number(body.done)]
  if(rev){
    const result=await db.run(`UPDATE workshop_reminders SET revision=revision+1,client_id=?,title=?,due_date=?,done=?
      WHERE provider_id=? AND id=? AND revision=?`,...data,owner,key,rev)
    check(result.changes===1,refresh,409)
  }else{
    await db.run(`INSERT INTO workshop_reminders(provider_id,id,revision,client_id,title,due_date,done)
      VALUES (?,?,1,?,?,?,?)`,owner,key,...data)
  }
  return key
}
async function expense(db,owner,body){
  check(['fuel','other'].includes(body.category),'Elegí el tipo de gasto.')
  const key=id()
  await db.run(`INSERT INTO workshop_expenses(provider_id,id,expense_date,category,detail,amount_cents,recorded_at)
    VALUES (?,?,?,?,?,?,?)`,owner,key,date(body.date),body.category,str(body.detail??'',0,180,'Detalle'),amount(body.amount_cents,1),now())
  return key
}

// La tarjeta solo expone los textos ingresados para este fin, servicios
// habilitados y totales de calificaciones del piloto. No se exportan reseñas.
const cardSelect=`SELECT u.id AS owner,c.revision,c.alias,c.description,c.hours,c.zone,c.token,
  p.services,p.approved,p.documentation,z.active,
  (SELECT COUNT(*) FROM reviews r WHERE r.provider_id=u.id) AS reviews,
  (SELECT AVG(r.stars) FROM reviews r WHERE r.provider_id=u.id) AS rating
  FROM users u LEFT JOIN workshop_cards c ON c.provider_id=u.id
  LEFT JOIN providers p ON p.id=u.id LEFT JOIN zones z ON z.id=p.zone_id
  WHERE u.role='provider' AND `
function eligible(row){
  return !!(row?.approved&&row.active&&estadoDocumental(row.documentation).valid)
}
function publicFields(row){
  return {alias:row.alias??'',description:row.description??'',hours:row.hours??'',zone:row.zone??'',
    services:JSON.parse(row.services??'[]').filter(k=>Object.hasOwn(SERVICES,k)).map(k=>SERVICES[k]),
    reviews:row.reviews,rating:row.reviews?Number(Number(row.rating).toFixed(1)):null}
}
function cardText(value,min,max,label){
  const text=str(value,min,max,label)
  check(!/@|https?:|www\.|(?:\d[ .()+-]*){7,}/i.test(text),'Omití teléfonos, documentos, correos y enlaces en la tarjeta de prueba.')
  return text
}
async function card(db,owner,b){
  const row=await db.get(cardSelect+'u.id=?',owner)
  check(typeof b.published==='boolean','Indicá si querés publicar la tarjeta.')
  const rev=int(b.revision,0,2147483646,'Versión')
  check((row.revision??0)===rev,refresh,409)
  check(!b.published||eligible(row),'Para publicar necesitás una ficha aprobada, documentos vigentes y zona activa.',409)
  const token=b.published?(row.token||id()):null
  const data=[cardText(b.alias??row.alias,2,70,'Alias'),cardText(b.description??row.description??'',0,220,'Descripción'),
    cardText(b.hours??row.hours,2,90,'Horario'),cardText(b.zone??row.zone,2,80,'Zona'),token,now()]
  if(rev){
    const result=await db.run(`UPDATE workshop_cards SET revision=revision+1,alias=?,description=?,hours=?,zone=?,token=?,revised_at=?
      WHERE provider_id=? AND revision=?`,...data,owner,rev)
    check(result.changes===1,refresh,409)
  }else{
    await db.run(`INSERT INTO workshop_cards(provider_id,revision,alias,description,hours,zone,token,revised_at)
      VALUES (?,1,?,?,?,?,?,?)`,owner,...data)
  }
  return owner
}
async function inquiry(db,owner,b){
  check(revision(b)===1,'La consulta ya se procesó.',409)
  check(['archived','converted'].includes(b.status),'Decisión inválida.')
  const row=await db.get('SELECT status,alias,detail FROM workshop_inquiries WHERE provider_id=? AND id=?',owner,b.id)
  check(row,absent,404)
  check(row.status==='pending','La consulta ya se procesó.',409)
  const key=b.status==='converted'?await client(db,owner,{name:row.alias,notes:row.detail,origin:'qr'}):null
  const result=await db.run(`UPDATE workshop_inquiries SET status=?,client_id=?
    WHERE provider_id=? AND id=? AND status='pending'`,b.status,key,owner,b.id)
  check(result.changes===1,refresh,409)
  return key??b.id
}

async function getWorkshop(db,owner){
  const [clients,works,expenses,reminders,inquiries,row]=await Promise.all([
    db.all(`SELECT id,revision,name,phone,vehicle,notes,origin FROM workshop_clients
      WHERE provider_id=? ORDER BY name,id`,owner),
    db.all(`SELECT ${workColumns} FROM workshop_works w WHERE w.provider_id=? AND w.revision=(
      SELECT MAX(h.revision) FROM workshop_works h WHERE h.provider_id=w.provider_id AND h.id=w.id)
      ORDER BY work_date DESC,work_time DESC,w.id`,owner),
    db.all(`SELECT id,1 AS revision,expense_date AS date,category,detail,amount_cents,recorded_at FROM workshop_expenses
      WHERE provider_id=? ORDER BY expense_date DESC,recorded_at DESC,id`,owner),
    db.all(`SELECT id,revision,client_id,title,due_date AS date,done FROM workshop_reminders
      WHERE provider_id=? ORDER BY done,due_date,id`,owner),
    db.all(`SELECT id,CASE WHEN status='pending' THEN 1 ELSE 2 END AS revision,alias,detail,created_at,status,client_id
      FROM workshop_inquiries WHERE provider_id=? ORDER BY created_at DESC,id`,owner),
    db.get(cardSelect+'u.id=?',owner)
  ])
  return {clients,works,expenses,reminders:reminders.map(r=>({...r,done:!!r.done})),inquiries,
    card:{...publicFields(row),revision:row.revision??0,published:!!row.token,token:row.token,eligible:eligible(row)}}
}

const actions={client,work,expense,reminder,card,inquiry}
export async function taller({db,user,pilot,method,body}){
  check(pilot,'Ruta inexistente.',404)
  check(user,'Ingresá para continuar.',401)
  check(user.role==='provider','Solo para prestadores.',403)
  if(method==='GET')return getWorkshop(db,user.id)
  check(method==='POST','Método no permitido.',405)
  check(typeof body?.action==='string'&&Object.hasOwn(actions,body.action),'Acción de taller inválida.')
  allowed(body,['action','request_id',...fields[body.action]])
  const saved_id=await once(db,user.id,'taller',body,()=>actions[body.action](db,user.id,body))
  return {...await getWorkshop(db,user.id),saved_id}
}

export async function tarjeta({db,user,pilot,method,token,body}){
  check(pilot,'Ruta inexistente.',404)
  check(typeof token==='string'&&uuid.test(token),cardMissing,404)
  check(['GET','POST'].includes(method),'Método no permitido.',405)
  if(method==='POST'){
    check(user,'Ingresá como cliente para consultar.',401)
    check(user.role==='driver','Solo los clientes pueden consultar.',403)
  }
  const row=await db.get(cardSelect+'c.token=?',token)
  check(eligible(row)&&await lastChoice(db,{id:row.owner,role:'provider'}),cardMissing,404)
  if(method==='GET')return publicFields(row)
  allowed(body,['request_id','alias','detail'])
  await once(db,user.id,token,body,async()=>{
    const alias=cardText(body.alias,2,80,'Alias'),detail=cardText(body.detail,3,300,'Consulta')
    const since=new Date(Date.now()-86400000).toISOString()
    const {count}=await db.get('SELECT COUNT(*) AS count FROM workshop_inquiries WHERE driver_id=? AND created_at>=?',user.id,since)
    check(count<3,'Ya enviaste tres consultas en las últimas 24 horas.',429)
    check(!await db.get(`SELECT 1 AS ok FROM workshop_inquiries WHERE driver_id=? AND provider_id=? AND status='pending'`,
      user.id,row.owner),'Ya tenés una consulta pendiente con este prestador.',429)
    const key=id()
    await db.run(`INSERT INTO workshop_inquiries(provider_id,id,driver_id,alias,detail,created_at,status)
      VALUES (?,?,?,?,?,?,'pending')`,row.owner,key,user.id,alias,detail,now())
    return key
  })
  return {ok:true}
}
