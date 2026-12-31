import {createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto'
import {check,phone} from './util.mjs'
import {entregaBrevo} from './entrega-brevo.mjs'

const lifetime=600
const unavailable=()=>({error:'El envío de códigos no está disponible. Probá más tarde.',status:503})
const invalid=()=>({error:'El código no es válido o venció. Revisalo o pedí uno nuevo.',status:400})
const iso=time=>new Date(time).toISOString()

function email(value){
  check(typeof value==='string'&&value.length<=254,'Revisá el correo.')
  const address=value.trim().toLowerCase()
  const [local,domain,...extra]=address.split('@')
  check(!extra.length&&/^[a-z0-9_.+%-]{1,64}$/.test(local)&&!/(^\.|\.\.|\.$)/.test(local)&&
    domain&&/\.[a-z]{2,63}$/.test(domain)&&domain.split('.').every(
      part=>/^[a-z0-9-]{1,63}$/.test(part)&&!part.startsWith('-')&&!part.endsWith('-')
    ),'Revisá el correo.')
  return address
}

function webhook(env){
  const token=env.DALEGO_CONTACT_TOKEN
  if(typeof token!=='string'||!(/^[!-~]{32,1024}$/).test(token))return null
  let url
  try{url=new URL(env.DALEGO_CONTACT_URL)}catch{return null}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null
  return async message=>{
    const response=await fetch(url,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(message)
    })
    await response.body?.cancel()
    if(!response.ok)throw new Error('Entrega rechazada.')
  }
}

// El modo se decide en el servidor. En el piloto las únicas referencias son
// los identificadores de cuenta ficticios, sin acceso al transporte externo.
export function createContacts({simulation,env={},transport}){
  check(typeof simulation==='boolean','Indicá el modo de verificación de contacto.')
  const mode=Number(simulation)
  const secret=env.DALEGO_CONTACT_SECRET
  const key=simulation?randomBytes(32):typeof secret==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(secret)
    ?Buffer.from(secret,'base64'):null
  const deliver=simulation?null:transport??(env.DALEGO_CONTACT_PROVIDER==='brevo'?entregaBrevo(env):
    env.DALEGO_CONTACT_PROVIDER?null:webhook(env))
  const digest=(...fields)=>createHmac('sha256',key).update(JSON.stringify(fields)).digest('hex')
  const target=(channel,to)=>digest('destino',channel,to)
  const challenge=(who,channel,destination,time,code)=>digest('codigo',who,channel,destination,time,code)

  async function status(db,user,verified){
    const result={sms:false,email:false}
    if(!key||!['driver','provider'].includes(user?.role))return result
    const rows=verified??await db.all(`SELECT channel,target_hash FROM verification_contacts
      WHERE user_id=? AND simulation=? AND verified_at IS NOT NULL`,user.id,mode)
    for(const row of rows){
      if(row.channel==='sms')result.sms=simulation||Boolean(user.phone&&target('sms',phone(user.phone))===row.target_hash)
      if(row.channel==='email')result.email=true
    }
    return result
  }

  // El servidor llama a handle dentro de la transacción de escritura de
  // DaleGo. Un error de código se devuelve para que se confirme el intento.
  async function handle({db,user,method,body}){
    check(user,'Ingresá para verificar tus datos.',401)
    check(['driver','provider'].includes(user.role),'Solo para clientes y prestadores.',403)
    check(method==='POST','Método no permitido.',405)
    check(body&&typeof body==='object'&&!Array.isArray(body),'Revisá la solicitud.')
    const {channel,action}=body
    check(['sms','email'].includes(channel)&&['send','verify'].includes(action),'Revisá la acción y el canal.')
    const fields=['channel','action']
    if(action==='verify')fields.push('code')
    else if(channel==='email'&&!simulation)fields.push('email')
    check(Object.keys(body).length===fields.length&&fields.every(k=>Object.hasOwn(body,k)),'Revisá los datos de verificación.')
    if(!key)return unavailable()
    const ids=[user.id,channel,mode]
    const current=await db.get('SELECT * FROM verification_contacts WHERE user_id=? AND channel=? AND simulation=?',...ids)
    const time=Date.now(),stamp=iso(time)
    if(action==='verify'){
      const code=body.code
      check(typeof code==='string'&&/^\d{8}$/.test(code),'Ingresá el código de 8 dígitos.')
      if(!current?.code_hash||current.verified_at||current.attempts>=5||
        current.sent_at<=iso(time-lifetime*1000)||current.sent_at>stamp)return invalid()
      if(!simulation&&channel==='sms'&&current.target_hash!==target(channel,phone(user.phone)))return invalid()
      const value=challenge(user.id,channel,current.target_hash,current.sent_at,code)
      if(!timingSafeEqual(Buffer.from(value),Buffer.from(current.code_hash))){
        await db.run(`UPDATE verification_contacts SET attempts=attempts+1,
          code_hash=CASE WHEN attempts>=4 THEN NULL ELSE code_hash END
          WHERE user_id=? AND channel=? AND simulation=?`,...ids)
        return invalid()
      }
      await db.run(`UPDATE verification_contacts SET code_hash=NULL,verified_at=?
        WHERE user_id=? AND channel=? AND simulation=?`,stamp,...ids)
      return {ok:true}
    }

    check(!current?.verified_at,'Ya verificaste este contacto.',409)
    const to=simulation?user.id:channel==='sms'?phone(user.phone):email(body.email)
    if(!simulation&&(typeof deliver!=='function'||deliver.supports?.(channel)===false))return unavailable()
    const destination=target(channel,to)
    const hour=iso(time-3600000),minute=iso(time-60000)
    const reset=!current||current.window_start<=hour
    const recent=await db.get(`SELECT MAX(sent_at) AS latest,SUM(sends) AS total FROM verification_contacts
      WHERE target_hash=? AND simulation=? AND sent_at>?`,destination,mode,hour)
    check(!(current?.sent_at>minute||recent.latest>minute),'Esperá un minuto para volver a pedir un código.',429)
    check((reset||current.sends<5)&&recent.total<5,'Llegaste al límite de envíos. Probá en una hora.',429)
    const code=String(randomInt(100000000)).padStart(8,'0')
    await db.run(`INSERT INTO verification_contacts
      (user_id,channel,simulation,target_hash,code_hash,sent_at,attempts,window_start,sends)
      VALUES (?,?,?,?,?,?,0,?,?) ON CONFLICT (user_id,channel,simulation) DO UPDATE SET
        target_hash=excluded.target_hash,code_hash=excluded.code_hash,sent_at=excluded.sent_at,
        attempts=0,window_start=excluded.window_start,sends=excluded.sends`,
      ...ids,destination,challenge(user.id,channel,destination,stamp,code),stamp,
      reset?stamp:current.window_start,reset?1:current.sends+1)
    if(simulation)return {ok:true,exampleCode:code}

    // Nunca esperar al servicio externo dentro del bloqueo de escritura.
    // No reintentar en forma automática ni registrar el cuerpo de la entrega.
    return {deliver:async()=>{
      try{
        await deliver({channel,to,code,expiresInSeconds:lifetime})
        return {ok:true}
      }catch{return unavailable()}
    }}
  }
  return {handle,status}
}
