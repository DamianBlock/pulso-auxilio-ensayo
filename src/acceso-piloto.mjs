import {createHash,randomBytes,randomInt} from 'node:crypto'
import {check,now,phone} from './util.mjs'
import {lastChoice,requireAcceptance} from './consentimiento.mjs'
import {requestReset,resetByMail,linkEmail} from './correo-piloto.mjs'

const mailPaths=['/api/pilot/recovery-email','/api/pilot/recover-email','/api/pilot/link-email']
export const pilotAccountPaths=['/api/pilot/invite','/api/pilot/recovery-code','/api/pilot/recover','/api/pilot/email',...mailPaths]
const digest=value=>createHash('sha256').update(value).digest('hex')
const token=()=>randomBytes(24).toString('base64url')
const future=ms=>new Date(Date.now()+ms).toISOString()
const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{22,128}$/.test(value)
const noInvite='La invitación no corresponde al perfil, venció o ya se usó.'
const noRecovery='Revisá el celular, la aplicación y el código de recuperación.'
const noMail='El código de correo es incorrecto o venció. Podés pedir uno nuevo.'
function fields(body,allowed){
  check(Object.keys(body).every(key=>allowed.includes(key)),'Datos inesperados.')
}
export function pilotMail(env=process.env,send=globalThis.fetch){
  // Solo se aceptan las credenciales del piloto. No recurrir a otra cuenta
  // ni a un proveedor alternativo si se rechaza un envío.
  const {DALEGO_BREVO_API_KEY:key,DALEGO_BREVO_FROM:from}=env
  if(!key&&!from)return null
  check(typeof key==='string'&&/^[!-~]{20,1024}$/.test(key)&&from,
    'Revisá las dos variables de correo de DaleGo Piloto.')
  const sender={email:emailOf(from),name:'DaleGo Piloto'}
  return async(email,pin,purpose='signup')=>{
    check(['signup','reset','link'].includes(purpose)&&typeof pin==='string'&&/^\d{8}$/.test(pin),'Código de correo no válido.')
    const to=[{email:emailOf(email)}]
    const subject=purpose==='reset'?'Recuperá tu contraseña de DaleGo Piloto':
      purpose==='link'?'Vinculá tu correo a DaleGo Piloto':'Verificá tu correo para DaleGo Piloto'
    const tag={signup:'alta',reset:'recuperacion',link:'vinculacion'}[purpose]
    const textContent=subject+'\n\nTu código es '+pin+'. Vence en 10 minutos.\n'+
      'Ingresalo solo en DaleGo Piloto. No lo compartas con nadie. Si no lo pediste, ignorá este mensaje.'
    try{
      const response=await send('https://api.brevo.com/v3/smtp/email',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{'api-key':key,'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify({sender,to,subject,textContent,tags:['dalego-piloto-'+tag]})
      })
      if(response.status===201){
        const receipt=await response.json()
        if(typeof receipt?.messageId==='string'&&receipt.messageId.trim())return
      }else await response.body?.cancel()
    }catch{
      // El error original puede contener datos del envío. No propagarlo ni
      // reenviar automáticamente un código tras un timeout.
    }
    throw new Error('Correo no disponible.')
  }
}
async function inviteKey(db,body,rol){
  check(valid(body.invitation)&&['driver','provider','admin'].includes(body.role)&&(!rol||rol===body.role),noInvite,403)
  const key=digest(body.invitation)
  check(await db.get('SELECT role FROM pilot_invites WHERE token_hash=? AND role=? AND expires_at>?',key,body.role,now()),noInvite,403)
  return key
}
function emailOf(value){
  check(typeof value==='string'&&value.length<=254&&/^[a-zA-Z0-9_.+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}$/.test(value),'Revisá el correo.')
  return value.toLowerCase()
}
// El alta pública reutiliza el vencimiento y borrado en cascada de pilot_mail.
// El separador nunca es válido en una invitación. Este identificador interno
// no se devuelve al navegador ni sirve como credencial sin verificar el correo.
function signupKey(body,rol){
  check((rol==='driver'||rol==='provider')&&body.role===rol,noInvite,403)
  return digest(['alta',rol,emailOf(body.email)].join('|'))
}
const challenge=(body,code)=>digest([body.invitation,body.role,emailOf(body.email),phone(body.phone),code].join('|'))
async function startMail(db,body,rol,mail){
  check(mail,'No se habilitó el correo en este piloto.',403)
  fields(body,['invitation','role','email','phone'])
  const email=emailOf(body.email),pin=String(randomInt(10000000,100000000))
  const value=challenge(body,pin)
  await db.transaction(async tx=>{
    const open=body.invitation===undefined
    const key=open?signupKey(body,rol):await inviteKey(tx,body,rol)
    if(open)await tx.run('DELETE FROM pilot_invites WHERE expires_at<=?',now())
    const last=await tx.get('SELECT sent,sent_at FROM pilot_mail WHERE token_hash=?',key)
    check(!last||last.sent<5,open?'Llegaste al límite de envíos. Probá en una hora.':'Llegaste al límite de envíos. Solicitá otra invitación.',429)
    check(!last||last.sent_at<=future(-60000),'Esperá un minuto antes de volver a pedir el código.',429)
    if(open){
      if(last)await tx.run('DELETE FROM pilot_invites WHERE token_hash=?',key)
      await tx.run('INSERT INTO pilot_invites(token_hash,role,expires_at) VALUES (?,?,?)',key,rol,future(3600000))
    }else await tx.run('DELETE FROM pilot_mail WHERE token_hash=?',key)
    await tx.run('INSERT INTO pilot_mail(token_hash,challenge,expires_at,sent_at,sent,attempts) VALUES (?,?,?,?,?,?)',
      key,value,future(600000),now(),(last?.sent||0)+1,0)
  })
  try{await mail(email,pin)}
  catch{
    await db.run('UPDATE pilot_mail SET attempts=5 WHERE token_hash=? AND challenge=?',
      body.invitation===undefined?signupKey(body,rol):digest(body.invitation),value)
    check(false,'No pudimos enviar el correo. Volvé a intentarlo más tarde.',503)
  }
  return {sent:true}
}
export async function prepareInvite(db,body,rol,mail){
  const key=mail&&body.invitation===undefined?signupKey(body,rol):await inviteKey(db,body,rol)
  if(!mail)return {key}
  check(typeof body.pin==='string'&&/^\d{8}$/.test(body.pin),noMail,403)
  const proof=challenge(body,body.pin)
  // Contar los errores por separado para que el rechazo del alta no los revierta.
  const ok=await db.transaction(async tx=>{
    const current=await tx.get('SELECT challenge FROM pilot_mail WHERE token_hash=? AND expires_at>? AND attempts<5',key,now())
    if(!current)return false
    if(current.challenge===proof)return true
    await tx.run('UPDATE pilot_mail SET attempts=attempts+1 WHERE token_hash=?',key)
    return false
  })
  check(ok,noMail,403)
  return {key,proof,emailHash:digest(emailOf(body.email))}
}
export async function consumeInvite(tx,invitation,role){
  const {key,proof,emailHash}=invitation
  if(role==='admin')check(!await tx.get('SELECT id FROM users WHERE role=?','admin'),noInvite,403)
  if(proof){
    check(await tx.get('SELECT sent FROM pilot_mail WHERE token_hash=? AND challenge=? AND expires_at>? AND attempts<5',key,proof,now()),noMail,403)
    check(!await tx.get('SELECT user_id FROM pilot_verified WHERE email_hash=?',emailHash),'El correo ya fue verificado por otra cuenta.',409)
  }
  const result=await tx.run('DELETE FROM pilot_invites WHERE token_hash=? AND role=? AND expires_at>?',key,role,now())
  check(result.changes===1,noInvite,403)
}
export async function newRecovery(tx,id,emailHash){
  if(emailHash)await tx.run('INSERT INTO pilot_verified(user_id,email_hash,verified_at) VALUES (?,?,?)',id,emailHash,now())
  const recovery=token()
  await tx.run('DELETE FROM pilot_recovery WHERE user_id=?',id)
  await tx.run('INSERT INTO pilot_recovery(user_id,token_hash) VALUES (?,?)',id,digest(recovery))
  return {recovery}
}

export async function pilotAccount({db,path,body,req,cookieName,rol,mail},{currentUser,hash,matches}){
  if(path==='/api/pilot/email')return startMail(db,body,rol,mail)
  if(path==='/api/pilot/recover'){
    fields(body,['phone','password','recovery'])
    check(valid(body.recovery),noRecovery,403)
    const key=digest(body.recovery)
    const account=await db.get(`SELECT u.id,u.role FROM users u JOIN pilot_recovery r ON r.user_id=u.id
      WHERE u.phone=? AND r.token_hash=?`,phone(body.phone),key)
    check(account&&(!rol||rol===account.role),noRecovery,403)
    const password=await hash(body.password)
    return db.transaction(async tx=>{
      const result=await tx.run('DELETE FROM pilot_recovery WHERE user_id=? AND token_hash=?',account.id,key)
      check(result.changes===1,noRecovery,403)
      await tx.run('UPDATE users SET password_hash=? WHERE id=?',password,account.id)
      await tx.run('DELETE FROM sessions WHERE user_id=?',account.id)
      return newRecovery(tx,account.id)
    })
  }
  const actor=async conn=>{
    const user=await currentUser(conn,req,cookieName)
    check(user,'Ingresá para continuar.',401)
    check(!rol||user.role===rol,'Cuenta de otra aplicación.',403)
    requireAcceptance(await lastChoice(conn,user))
    return user
  }
  if(mailPaths.includes(path)){
    check(mail,'No se habilitó el correo en este piloto.',403)
    check(['admin','driver','provider'].includes(rol),'Aplicación no disponible.',403)
    const request=path==='/api/pilot/recovery-email'
    fields(body,request?['email']:['email','password','pin'])
    const email=emailOf(body.email)
    const ctx={db,rol,email,emailHash:digest(email),mail,body}
    if(request)return requestReset(ctx)
    if(path==='/api/pilot/recover-email')return resetByMail(ctx,hash,newRecovery)
    return linkEmail(ctx,actor,matches)
  }
  if(path==='/api/pilot/invite'){
    return db.transaction(async tx=>{
      const admin=await actor(tx)
      check(admin.role==='admin','Solo administración puede generar invitaciones.',403)
      fields(body,['role'])
      check(['driver','provider'].includes(body.role),'Seleccioná cliente o prestador.',403)
      const invitation=token(),expires_at=future(7*86400000)
      await tx.run('DELETE FROM pilot_invites WHERE expires_at<=?',now())
      await tx.run('INSERT INTO pilot_invites(token_hash,role,expires_at,issued_by) VALUES (?,?,?,?)',
        digest(invitation),body.role,expires_at,admin.id)
      return {invitation,expires_at}
    })
  }
  check(path==='/api/pilot/recovery-code','Ruta inexistente.',404)
  fields(body,['password'])
  const {id}=await actor(db)
  const owner=await db.get('SELECT password_hash FROM users WHERE id=?',id)
  check(await matches(body.password,owner?.password_hash),'Revisá tu contraseña actual.',403)
  return db.transaction(async tx=>{
    check((await actor(tx)).id===id,'Ingresá nuevamente.',403)
    return newRecovery(tx,id)
  })
}
