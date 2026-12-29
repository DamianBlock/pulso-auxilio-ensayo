import {randomUUID} from 'node:crypto'
import {check,str} from './util.mjs'
import {localidades} from '../public/territorio.js'

const zones=Object.keys(localidades)
const categories=['gomeria','bateria','mecanica','electricidad','motos','auxilio']
const stages=['nuevo','contactado','interesado','entrevistado','registrado','verificado','descartado','no_contactar']
function fields(body,allowed){
  check(Object.keys(body).every(k=>allowed.includes(k)),'Campo desconocido en la ficha.')
}
function phoneAR(value){
  const raw=str(value,10,32,'Teléfono')
  check(/^\+?[\d ()-]+$/.test(raw),'Revisá el teléfono.')
  const digits=raw.replace(/\D/g,'').replace(/^54(?:9)?(?=\d{10}$)/,'').replace(/^0/,'')
    .replace(/^38115(?=\d{7}$)/,'381').replace(/^(386[357])15(?=\d{6}$)/,'$1')
  check(/^[1-3]\d{9}$/.test(digits),'Usá el código de área y el número argentino de diez dígitos.')
  return digits
}
function sourceUrl(value){
  const raw=str(value,0,1024,'Fuente')
  if(!raw)return ''
  const url=URL.canParse(raw)?new URL(raw):null
  check(url?.protocol==='https:'&&!url.username&&!url.password&&url.href.length<=1024,'La fuente debe ser un enlace HTTPS público.')
  return url.href
}
function schedule(value){
  const date=str(value,0,10,'Fecha')
  if(!date)return ''
  const stamp=Date.parse(date+'T00:00:00Z')
  check(/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===date,'Revisá la fecha de seguimiento.')
  return date
}

const directory=`SELECT p.*,COALESCE(m.channel,'ninguno') AS permission,m.origin AS permission_origin,
  m.authorized_on AS permission_date,m.recorded_at AS permission_recorded
  FROM prospects p LEFT JOIN prospect_permissions m ON m.prospect_id=p.id AND m.revision=(
    SELECT MAX(h.revision) FROM prospect_permissions h WHERE h.prospect_id=p.id)`
function permissionFor(body){
  const value=body.contact
  if(value===undefined&&body.stage!=='no_contactar')return null
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'}).format(new Date())
  if(body.stage==='no_contactar'){
    check(value===undefined,'No se puede autorizar un contacto bloqueado.')
    return {channel:'ninguno',origin:'retiro',date:day}
  }
  check(value&&typeof value==='object'&&!Array.isArray(value),'Permiso inválido.')
  fields(value,['channel','origin','date','confirmed'])
  if(value.channel==='ninguno'){
    check(Object.keys(value).length===1,'Al retirar el permiso no indiques datos adicionales.')
    return {channel:'ninguno',origin:'retiro',date:day}
  }
  check(['whatsapp','llamada','ambos'].includes(value.channel)&&value.confirmed===true,
    'Confirmá que recibiste permiso para ese canal.')
  check(['visita','facebook','consulta','formulario'].includes(value.origin),'Indicá cómo recibiste el permiso.')
  const date=schedule(value.date)
  check(date&&date<=day,'La fecha del permiso no puede estar en el futuro.')
  check(body.stage!=='descartado','No se puede autorizar un contacto descartado.')
  return {channel:value.channel,origin:value.origin,date}
}

// Registro comercial exclusivo del titular. Las etapas nunca crean usuarios,
// aprueban documentación, envían mensajes ni habilitan pedidos.
export async function captacion({db,user,method,body,pilot}){
  check(pilot,'Ruta inexistente.',404)
  check(user,'Ingresá para continuar.',401)
  check(user.role==='admin','Solo para administración.',403)
  if(method==='GET')return {items:await db.all(directory+' ORDER BY p.wa DESC, p.name, p.id')}
  check(method==='POST','Método no permitido.',405)
  const stamp=new Date().toISOString()
  let id
  if(Object.hasOwn(body,'id')){
    fields(body,['id','revision','stage','notes','followup','contact','mobile'])
    id=str(body.id,36,36,'Identificador')
    check(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id),'Ficha inválida.')
    check(Number.isSafeInteger(body.revision)&&body.revision>0&&body.revision<2147483647,'Versión inválida.')
    check(stages.includes(body.stage),'Etapa inválida.')
    check(!Object.hasOwn(body,'mobile')||typeof body.mobile==='boolean','Indicá si confirmó asistencia móvil.')
    check(body.mobile!==true||body.stage==='verificado','Solo las fichas verificadas pueden confirmar asistencia móvil.')
    const notes=str(body.notes,0,1200,'Notas')
    const followup=schedule(body.followup)
    check(!followup||!['no_contactar','descartado'].includes(body.stage),'Quitá el seguimiento para cerrar la ficha.')
    const permission=permissionFor(body)
    const before=await db.get('SELECT stage,revision,mobile_since FROM prospects WHERE id=?',id)
    check(before,'No se encontró esa ficha.',404)
    check(before.revision===body.revision,'La ficha cambió. Actualizá antes de guardar.',409)
    check(before.stage!=='no_contactar'||body.stage==='no_contactar','El contacto está bloqueado.',409)
    const mobileSince=body.stage!=='verificado'||body.mobile===false?'':before.mobile_since||(body.mobile===true?stamp:'')
    const edit=await db.run('UPDATE prospects SET stage=?, notes=?, followup=?, mobile_since=?, updated_at=?, revision=revision+1 WHERE id=? AND revision=?',
      body.stage,notes,followup,mobileSince,stamp,id,body.revision)
    check(edit.changes===1,'La ficha cambió. Actualizá antes de guardar.',409)
    if(permission&&before.stage!=='no_contactar'){
      await db.run(`INSERT INTO prospect_permissions
        (prospect_id,revision,channel,origin,authorized_on,recorded_at,actor_id,purpose)
        VALUES (?,?,?,?,?,?,?,'piloto_prestadores')`,
        id,body.revision+1,permission.channel,permission.origin,permission.date,stamp,user.id)
    }
  }else{
    fields(body,['name','zone','category','address','phone','source','wa'])
    check(zones.includes(body.zone)&&categories.includes(body.category),'Elegí una zona y un rubro válidos.')
    check(typeof body.wa==='boolean','Indicá si publica WhatsApp.')
    const source=sourceUrl(body.source??'')
    check(!body.wa||source,'Agregá el enlace donde publica WhatsApp.')
    id=randomUUID()
    const created=await db.run('INSERT INTO prospects (id,name,zone,category,address,phone,source,wa,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(phone) DO NOTHING',
      id,str(body.name,2,120,'Nombre'),body.zone,body.category,str(body.address??'',0,200,'Dirección'),
      phoneAR(body.phone),source,Number(body.wa),stamp,stamp)
    check(created.changes===1,'Ese teléfono ya figura en Captación.',409)
  }
  return {item:await db.get(directory+' WHERE p.id=?',id)}
}
