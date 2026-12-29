import {randomUUID} from 'node:crypto'
import {check,str} from './util.mjs'

const zones=['Lomas de Tafí','Tafí Viejo','Centro','Yerba Buena']
const categories=['gomeria','bateria','mecanica','electricidad','motos','auxilio']
const stages=['nuevo','contactado','interesado','entrevistado','registrado','verificado','descartado','no_contactar']
function fields(body,allowed){
  check(Object.keys(body).every(k=>allowed.includes(k)),'Campo desconocido en la ficha.')
}
function phoneAR(value){
  const raw=str(value,10,32,'Teléfono')
  check(/^\+?[\d ()-]+$/.test(raw),'Revisá el teléfono.')
  const digits=raw.replace(/\D/g,'').replace(/^54(?:9)?(?=\d{10}$)/,'').replace(/^0/,'').replace(/^38115(?=\d{7}$)/,'381')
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

// Registro comercial exclusivo del titular. Las etapas nunca crean usuarios,
// aprueban documentación, envían mensajes ni habilitan pedidos.
export async function captacion({db,user,method,body,pilot}){
  check(pilot,'Ruta inexistente.',404)
  check(user,'Ingresá para continuar.',401)
  check(user.role==='admin','Solo para administración.',403)
  if(method==='GET')return {items:await db.all('SELECT * FROM prospects ORDER BY wa DESC, name, id')}
  check(method==='POST','Método no permitido.',405)
  const stamp=new Date().toISOString()
  let id
  if(Object.hasOwn(body,'id')){
    fields(body,['id','revision','stage','notes','followup'])
    id=str(body.id,36,36,'Identificador')
    check(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id),'Ficha inválida.')
    check(Number.isSafeInteger(body.revision)&&body.revision>0&&body.revision<2147483647,'Versión inválida.')
    check(stages.includes(body.stage),'Etapa inválida.')
    const notes=str(body.notes,0,1200,'Notas')
    const followup=schedule(body.followup)
    check(!followup||!['no_contactar','descartado'].includes(body.stage),'Quitá el seguimiento para cerrar la ficha.')
    const before=await db.get('SELECT stage,revision FROM prospects WHERE id=?',id)
    check(before,'No se encontró esa ficha.',404)
    check(before.revision===body.revision,'La ficha cambió. Actualizá antes de guardar.',409)
    check(before.stage!=='no_contactar'||body.stage==='no_contactar','El contacto está bloqueado.',409)
    const edit=await db.run('UPDATE prospects SET stage=?, notes=?, followup=?, updated_at=?, revision=revision+1 WHERE id=? AND revision=?',
      body.stage,notes,followup,stamp,id,body.revision)
    check(edit.changes===1,'La ficha cambió. Actualizá antes de guardar.',409)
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
  return {item:await db.get('SELECT * FROM prospects WHERE id=?',id)}
}
