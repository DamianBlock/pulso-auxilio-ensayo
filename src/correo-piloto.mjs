import {createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto'
import {check,now} from './util.mjs'

// Una sola instancia del piloto. Cada servidor conserva sus desafíos aparte.
// Reiniciar invalida los PIN pendientes y conserva los respaldos en la base.
const stores=new WeakMap()
const secret=randomBytes(32)
const minute=60_000
const invalid='El código de correo es incorrecto o venció. Podés pedir uno nuevo.'
const proof=(key,emailHash,account,pin)=>createHmac('sha256',secret)
  .update(JSON.stringify([key,emailHash,account.id,account.password_hash,account.token_hash,pin])).digest()

function reserve(db,key,emailHash,account){
  if(!stores.has(db))stores.set(db,new Map())
  const store=stores.get(db),at=Date.now()
  // Se conserva la cuota aunque el PIN ya se haya consumido o haya vencido.
  for(const [k,row] of store)if(row.sentAt+60*minute<=at)store.delete(k)
  const prior=store.get(key)
  const sends=(prior?.sends||[]).filter(time=>time+60*minute>at)
  if((!prior&&store.size>=2000)||prior?.sentAt+minute>at||sends.length>=5)return null
  const pin=String(randomInt(10000000,100000000))
  const row={sentAt:at,sends:[...sends,at],attempts:0,proof:proof(key,emailHash,account,pin)}
  store.set(key,row)
  return {pin,row}
}
function verify(db,key,emailHash,account,pin){
  const row=stores.get(db)?.get(key)
  check(account&&row?.proof&&row.sentAt+10*minute>Date.now(),invalid,403)
  if(typeof pin!=='string'||!/^\d{8}$/.test(pin)||!timingSafeEqual(row.proof,proof(key,emailHash,account,pin))){
    if(++row.attempts>=5)row.proof=null
    check(false,invalid,403)
  }
  return row
}

const resetOwner=(conn,rol,emailHash)=>conn.get(`SELECT u.id,u.password_hash,r.token_hash
  FROM pilot_verified v JOIN users u ON u.id=v.user_id
  LEFT JOIN pilot_recovery r ON r.user_id=u.id WHERE v.email_hash=? AND u.role=?`,emailHash,rol)

export async function requestReset({db,rol,email,emailHash,mail}){
  const account=await resetOwner(db,rol,emailHash)
  const pending=account&&reserve(db,'reset/'+rol+'/'+emailHash,emailHash,account)
  // La respuesta tampoco espera al proveedor. La demora, el límite por cuenta
  // y un fallo de entrega no deben revelar si ese correo está registrado.
  if(pending)Promise.resolve().then(()=>mail(email,pending.pin,'reset')).catch(()=>{pending.row.proof=null})
  return {sent:true}
}

export async function resetByMail({db,rol,emailHash,body},hash,newRecovery){
  const key='reset/'+rol+'/'+emailHash
  const ticket=verify(db,key,emailHash,await resetOwner(db,rol,emailHash),body.pin)
  const password=await hash(body.password)
  return db.transaction(async tx=>{
    // Revalidar después de scrypt. Un reenvío o cambio de clave o de respaldo
    // intermedio invalida el PIN incluso si dos solicitudes llegaron juntas.
    const owner=await resetOwner(tx,rol,emailHash)
    check(ticket===verify(db,key,emailHash,owner,body.pin),invalid,403)
    ticket.proof=null
    await tx.run('UPDATE users SET password_hash=? WHERE id=?',password,owner.id)
    await tx.run('DELETE FROM sessions WHERE user_id=?',owner.id)
    return newRecovery(tx,owner.id)
  })
}

export async function linkEmail({db,rol,email,emailHash,body,mail},actor,matches){
  const {id}=await actor(db)
  const owner=await db.get('SELECT id,password_hash FROM users WHERE id=? AND role=?',id,rol)
  check(owner&&await matches(body.password,owner.password_hash),'Revisá tu contraseña actual.',403)
  const key='link/'+rol+'/'+id
  const pending=await db.transaction(async tx=>{
    check((await actor(tx)).id===id&&await tx.get('SELECT id FROM users WHERE id=? AND password_hash=?',id,owner.password_hash),
      'Ingresá nuevamente.',403)
    check(!await tx.get('SELECT user_id FROM pilot_verified WHERE user_id=?',id),'Tu cuenta ya tiene un correo verificado.',409)
    if(!Object.hasOwn(body,'pin')){
      const ticket=reserve(db,key,emailHash,owner)
      check(ticket,'Esperá un minuto entre envíos. Podés pedir hasta cinco por hora.',429)
      return ticket
    }
    const ticket=verify(db,key,emailHash,owner,body.pin)
    ticket.proof=null
    check(!await tx.get('SELECT user_id FROM pilot_verified WHERE email_hash=?',emailHash),'Este correo ya está vinculado a otra cuenta.',409)
    await tx.run('INSERT INTO pilot_verified(user_id,email_hash,verified_at) VALUES (?,?,?)',id,emailHash,now())
  })
  if(!pending)return {verified:true}
  try{await mail(email,pending.pin,'link')}
  catch{
    pending.row.proof=null
    check(false,'No pudimos enviar el correo. Reintentá más tarde.',503)
  }
  return {sent:true}
}
