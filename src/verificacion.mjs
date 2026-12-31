import {check,id,now,str,audit,SERVICES,vigente,estadoDocumental} from './util.mjs'
import {createVault} from './adjuntos.mjs'
import {createContacts} from './contactos.mjs'

const calendario=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'})
const hoy=()=>calendario.format(Date.now())
const identidad=[
  {key:'dni_frente',label:'DNI · frente',optionalDate:true},
  {key:'dni_dorso',label:'DNI · dorso'},
  {key:'selfie',label:'Selfie de identidad'}
]
const constancias=[
  {key:'cuit',label:'Constancia de CUIT',optionalDate:true},
  {key:'antecedentes',label:'Certificado de antecedentes penales',optionalDate:true}
]
const vehiculo=[
  {key:'licencia',label:'Licencia de conducir',dateField:'licencia_hasta'},
  {key:'cedula',label:'Cédula del vehículo',optionalDate:true},
  {key:'seguro',label:'Póliza de seguro',dateField:'seguro_hasta'},
  {key:'vehiculo',label:'Foto del vehículo completo'},
  {key:'patente',label:'Foto de la patente colocada'}
]
const errorCambio='Cambió la presentación. Actualizá la pantalla y revisá la última versión.'
const rolValido=u=>['driver','provider'].includes(u?.role)
const only=(body,fields)=>check(Object.keys(body).every(k=>fields.includes(k)),'Revisá los campos enviados.')
const context=(uid,key,revision)=>JSON.stringify([uid,key,revision])
const meta='kind,revision,status,expiry,reason'
const active="status NOT IN ('cancelled','completed')"
const self='/api/verificacion'
export function ventana(expiry,today=hoy()){
  if(!expiry)return {}
  const days=(Date.parse(expiry)-Date.parse(today))/86400000
  const alert=days<0?-1:[0,7,15,30].find(limit=>days<=limit)
  return {days,...(alert!==undefined?{alert}:{})}
}

function required(profile){
  if(!profile)return identidad
  return [...identidad,...vehiculo,...constancias,...JSON.parse(profile.services).map(service=>({
    key:'permiso_'+service,label:'Habilitación · '+SERVICES[service],optionalDate:true
  }))]
}
function checklist(profile,rows){
  const d=profile?.documentation?JSON.parse(profile.documentation):{}
  return required(profile).map(({key,label,dateField,optionalDate})=>{
    const r=rows.find(x=>x.kind===key)
    const date=dateField?d[dateField]:r?.expiry
    const info=ventana(date)
    let status=r?.status||'missing'
    if(r&&status!=='rejected'&&(info.days<0||dateField&&r.expiry!==date))status='expired'
    return {key,label,expires:!!(dateField||optionalDate),optionalDate:!!optionalDate,
      fixedDate:!!dateField,status,...(date?{date,...info}:{}),
      ...(r?{revision:r.revision}:{}),...(r?.reason?{reason:r.reason}:{})}
  })
}

// Una autorización antigua nunca acredita adjuntos que aún no se presentaron.
// Los pedidos ya asignados conservan al prestador y el contrato original.
export async function iniciarVerificacion(db,verification){
  await db.transaction(async tx=>{
    const row=await tx.get('SELECT simulation FROM verification_scope WHERE id=1')
    if(row){
      check(verification&&row.simulation===Number(verification.simulation),'Usá el entorno de verificación de esta base.')
      return
    }
    if(!verification)return
    await tx.run('INSERT INTO verification_scope(id,simulation) VALUES(1,?)',Number(verification.simulation))
    for(const p of await tx.all('SELECT id,approved,documentation FROM providers')){
      const d=JSON.parse(p.documentation||'{}')
      const ongoing=p.approved&&await tx.get('SELECT id FROM jobs WHERE provider_id=? AND '+active,p.id)
      await tx.run('UPDATE providers SET approved=?,documentation=? WHERE id=?',ongoing?1:0,
        JSON.stringify({...d,review_id:id(),case_id:id(),clearance_until:ongoing?'2000-01-01':null}),p.id)
    }
  })
}

// Una declaración nueva invalida las fotos ligadas al vehículo anterior.
// No volver a pedir documentos personales por un cambio de cobertura.
export async function actualizarFicha(db,uid,documentation,replace,services){
  const d=JSON.parse(documentation)
  const current=new Set(JSON.parse(services).map(s=>'permiso_'+s))
  for(const {kind,revision} of await db.all('SELECT kind,revision FROM verification_items WHERE user_id=?',uid)){
    if((replace&&vehiculo.some(x=>x.key===kind))||(kind.startsWith('permiso_')&&(replace||!current.has(kind)))){
      await db.run('DELETE FROM verification_items WHERE revision=?',revision)
    }
  }
  const {last}=await db.get('SELECT MAX(created_at) AS last FROM quotes WHERE provider_id=?',uid)
  return JSON.stringify({...d,review_id:id(),case_id:id(),quoted_through:last,clearance_until:null})
}

export function createVerification({simulation,accountEmail=false,env={},transport}){
  const vault=simulation?null:createVault(env.DALEGO_DOCUMENT_KEY)
  if(!simulation)check(typeof env.DALEGO_CONTACT_SECRET==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(env.DALEGO_CONTACT_SECRET)&&
    env.DALEGO_CONTACT_SECRET!==env.DALEGO_DOCUMENT_KEY,'Configurá una clave independiente para los contactos.')
  const contacts=createContacts({simulation,env,transport})
  const mode=Number(simulation)
  async function dossier(db,u,bulk){
    const provider=u.role==='provider'
    const profile=!provider?null:bulk?(u.services?u:null):await db.get('SELECT documentation,services FROM providers WHERE id=?',u.id)
    const contact=await contacts.status(db,u,bulk?.contacts)
    // En el piloto privado con correo, respetar la comprobación de la cuenta.
    // Nunca aceptar un código de ejemplo como sustituto del PIN de Brevo.
    if(accountEmail)contact.email=bulk?!!u.linked:!!await db.get('SELECT 1 FROM pilot_verified WHERE user_id=?',u.id)
    const rows=bulk?.items??await db.all('SELECT '+meta+' FROM verification_items WHERE user_id=? AND simulation=?',u.id,mode)
    const items=checklist(profile,rows)
    const docs=estadoDocumental(profile?.documentation)
    const profileRequired=provider&&!docs.submitted
    const ready=!!(contact.sms&&contact.email&&(!provider||docs.valid&&docs.example===simulation)&&items.every(x=>x.status==='approved'))
    const caseRevision=profile?.documentation?JSON.parse(profile.documentation).case_id??null:null
    return {id:u.id,name:u.name,phone:u.phone,role:u.role,contacts:contact,caseRevision,profileRequired,items,ready}
  }
  async function summary(db,user){
    if(user.role==='admin'){
      const pending=await db.get("SELECT COUNT(*) AS n FROM verification_items WHERE status='pending' AND simulation=? AND (expiry IS NULL OR expiry>=?)",mode,hoy())
      return {simulation,pending:pending.n}
    }
    const d=await dossier(db,user)
    return {simulation,ready:d.ready,profileRequired:d.profileRequired,
      rejected:d.items.filter(x=>x.status==='rejected').length,
      pending:d.items.filter(x=>x.status==='pending').length,
      alerts:d.items.filter(x=>x.alert!==undefined&&x.status!=='rejected').map(({label,days,alert,date})=>({label,days,alert,date}))}
  }
  async function authorize(db,u){
    const d=await dossier(db,u)
    check(d.ready,'Completá Documentación y esperá la aprobación de Gestión para continuar.',409)
    return d.items.map(x=>x.date).filter(Boolean).sort()[0]||null
  }

  async function change(db,u,actor,b,action){
    const d=await dossier(db,u)
    const item=d.items.find(x=>x.key===b.key)
    check(item,'Documento no disponible para esta cuenta.',404)
    const presenting=action==='presentar',reviewing=action==='revisar'
    if(presenting||reviewing)check(b.caseRevision===d.caseRevision,errorCambio,409)
    if(presenting)check(b.expected===(item.revision??null),errorCambio,409)
    else check(item.revision&&item.revision===b.revision,errorCambio,409)
    const {key,revision}=item
    const args=[u.id,key,mode]
    if(action==='ver'){
      only(b,['id','key','revision'])
      const row=await db.get('SELECT ciphertext FROM verification_items WHERE user_id=? AND kind=? AND simulation=? AND revision=? AND status<>?',...args,revision,'rejected')
      check(row,'Esta imagen ya no está disponible.',404)
      const image=simulation?null:vault.open(row.ciphertext,context(u.id,key,revision))
      await db.run('INSERT INTO verification_views(revision,reviewer,viewed_at) VALUES (?,?,?) ON CONFLICT(revision,reviewer) DO UPDATE SET viewed_at=excluded.viewed_at',revision,actor.id,now())
      await audit(db,actor,'documento.ver',context(u.id,key,revision))
      return simulation?{example:true}:{image}
    }

    const approve=reviewing&&b.decision==='approved'
    const invalidate=!approve
    if(invalidate&&u.role==='provider'){
      check(!await db.get('SELECT id FROM jobs WHERE provider_id=? AND '+active,u.id),'Terminá los trabajos en curso antes de cambiar la documentación.',409)
    }
    if(presenting){
      only(b,['key','expected','caseRevision',simulation?'example':'image',...(item.optionalDate?['date']:[])])
      const expiry=item.fixedDate?item.date:(b.date??null)
      if(item.fixedDate||expiry!==null)check(vigente(expiry)&&expiry<='2099-12-31','Revisá la vigencia. Para licencia y seguro, actualizá Mi ficha.')
      const next=id()
      if(simulation)check(b.example===true,'En el piloto solo se admiten ejemplos.')
      const cipher=simulation?null:vault.seal(b.image,context(u.id,key,next))
      await db.run('DELETE FROM verification_items WHERE user_id=? AND kind=? AND simulation=?',...args)
      await db.run('INSERT INTO verification_items(user_id,kind,simulation,revision,ciphertext,expiry,status,submitted_at) VALUES (?,?,?,?,?,?,?,?)',
        ...args,next,cipher,expiry,'pending',now())
      await audit(db,actor,'documento.presentar',context(u.id,key,next))
    }else if(reviewing){
      only(b,['key','id','caseRevision','revision','decision',approve?'checked':'reason'])
      check(approve||b.decision==='rejected','Revisá la decisión.')
      check(item.status==='pending'||(!approve&&item.status==='approved'),errorCambio,409)
      const viewed=async ref=>ref&&await db.get('SELECT revision FROM verification_views WHERE revision=? AND reviewer=?',ref,actor.id)
      check(await viewed(revision),'Abrí el documento antes de decidir.',409)
      if(approve){
        check(b.checked===true,'Confirmá que revisaste la presentación.')
        if(key==='selfie'){
          const front=d.items.find(x=>x.key==='dni_frente')
          check(front.status==='approved'&&d.items.find(x=>x.key==='dni_dorso').status==='approved'&&await viewed(front.revision),
            'Aprobá ambos lados del DNI y abrí el frente para cotejar la selfie.',409)
        }
      }
      const reason=approve?null:str(b.reason,5,240,'Motivo de corrección')
      await db.run('UPDATE verification_items SET status=?,reviewer=?,reviewed_at=?,reason=?,ciphertext=CASE WHEN ?=1 THEN ciphertext ELSE NULL END WHERE revision=?',
        b.decision,actor.id,now(),reason,Number(approve),revision)
      await audit(db,actor,'documento.'+b.decision,context(u.id,key,revision))
    }else{
      only(b,['key','revision'])
      await db.run('DELETE FROM verification_items WHERE revision=?',revision)
      await audit(db,actor,'documento.retirar',context(u.id,key,revision))
    }
    if(invalidate&&key.startsWith('dni_')){
      // No trasladar el cotejo de la cara a un DNI distinto.
      await db.run("DELETE FROM verification_views WHERE revision IN (SELECT revision FROM verification_items WHERE user_id=? AND kind='selfie')",u.id)
      await db.run("UPDATE verification_items SET status='pending',reviewer=NULL,reviewed_at=NULL WHERE user_id=? AND kind='selfie' AND status='approved'",u.id)
    }
    if(invalidate&&u.role==='provider'){
      const profile=await db.get('SELECT documentation FROM providers WHERE id=?',u.id)
      if(profile?.documentation){
        const {last}=await db.get('SELECT MAX(created_at) AS last FROM quotes WHERE provider_id=?',u.id)
        const updated={...JSON.parse(profile.documentation),review_id:id(),quoted_through:last,clearance_until:null}
        await db.run('UPDATE providers SET approved=0,documentation=? WHERE id=?',JSON.stringify(updated),u.id)
      }
    }
    return {ok:true}
  }

  async function handle(ctx){
    const {db,user,path,method,body}=ctx
    check(user,'Ingresá para continuar.',401)
    if(path===self){
      check(method==='GET','Método no permitido.',405)
      if(rolValido(user))return {simulation,accountEmail,...await dossier(db,user)}
      check(user.role==='admin','Solo Gestión.',403)
      // Tres consultas para todo el listado, sin abrir ni transportar fotos.
      const users=await db.all(`SELECT u.id,u.name,u.phone,u.role,p.documentation,p.services,
        EXISTS(SELECT 1 FROM pilot_verified v WHERE v.user_id=u.id) AS linked FROM users u
        LEFT JOIN providers p ON u.id=p.id WHERE u.role IN ('driver','provider') ORDER BY u.name,u.id`)
      const grouped=new Map(users.map(u=>[u.id,{contacts:[],items:[]}]))
      for(const c of await db.all('SELECT user_id,channel,target_hash FROM verification_contacts WHERE verified_at IS NOT NULL AND simulation=?',mode)){
        grouped.get(c.user_id)?.contacts.push(c)
      }
      for(const item of await db.all('SELECT user_id,'+meta+' FROM verification_items WHERE simulation=?',mode)){
        grouped.get(item.user_id)?.items.push(item)
      }
      const people=await Promise.all(users.map(person=>dossier(db,person,grouped.get(person.id))))
      return {simulation,accountEmail,role:user.role,people}
    }
    check(method==='POST','Método no permitido.',405)
    if(path===self+'/contacto'){
      check(!accountEmail||body.channel!=='email','Verificá el correo vinculándolo desde tu cuenta.',409)
      return contacts.handle(ctx)
    }
    const action=path.slice(self.length+1)
    if(action==='presentar'||action==='retirar'){
      check(rolValido(user),'Solo el titular puede enviar o retirar sus documentos.',403)
      return change(db,user,user,body,action)
    }
    check(action==='revisar'||action==='ver','Ruta inexistente.',404)
    check(user.role==='admin','Solo Gestión puede revisar documentos.',403)
    const target=await db.get('SELECT id,role,name,phone FROM users WHERE id=?',str(body.id,1,80,'Cuenta'))
    check(rolValido(target),'No se encontró la cuenta.',404)
    return change(db,target,user,body,action)
  }
  return {handle,summary,authorize,simulation}
}

// En un servidor activo se reclama una sola vez el tramo más urgente.
// La alerta dentro de la aplicación se calcula aun sin Web Push o tras una pausa.
export async function avisarVencimientos(db,push,today=hoy()){
  if(!push?.enabled)return
  const users=await db.transaction(async tx=>{
    const eligible=new Set(await push.targets(tx))
    const recipients=new Set()
    if(!eligible.size)return []
    const until=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10)
    for(const row of await tx.all("SELECT user_id,revision,expiry FROM verification_items WHERE expiry<=? AND status IN ('pending','approved')",until)){
      if(!eligible.has(row.user_id))continue
      const {alert}=ventana(row.expiry,today)
      const result=await tx.run('INSERT INTO verification_notifications(revision,threshold,created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING',row.revision,alert,now())
      if(result.changes)recipients.add(row.user_id)
    }
    return [...recipients]
  })
  for(let i=0;i<users.length;i+=200)await push.notify(users.slice(i,i+200))
}
