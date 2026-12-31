import {createECDH,ECDH} from 'node:crypto'
import {canalApp} from './apps.mjs'
import {sid} from './auth.mjs'
import {lastChoice,legalState,requireAcceptance} from './consentimiento.mjs'
import {check,id,now} from './util.mjs'

// Los destinos son credenciales opacas, nunca URLs arbitrarias. Comparar el
// texto original excluye puertos explícitos, redirecciones, escapes y userinfo.
const destination=/^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm\/send|wp)\/[A-Za-z0-9_:-]{12,}|updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/[A-Za-z0-9_-]{12,}={0,2}|web\.push\.apple\.com\/[A-Za-z0-9_-]{12,}={0,2})$/
const invalid='La suscripción del navegador no es válida.'
const busy='Esa instalación ya tiene una sesión activa. Cerrá esa sesión antes de volver a activar los avisos.'
const currentVersion=legalState(null,null,{}).version

function fields(obj,allowed){
  return obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>allowed.includes(k))
}
function exactBytes(text,bytes){
  if(typeof text!=='string'||text.length!==Math.ceil(bytes*4/3))return false
  const decoded=Buffer.from(text,'base64url')
  return decoded.length===bytes&&decoded.toString('base64url')===text
}
function publicPoint(text){
  if(!exactBytes(text,65))return false
  const value=Buffer.from(text,'base64url')
  try{return value[0]===4&&ECDH.convertKey(value,'prime256v1').equals(value)}
  catch{return false}
}
function subscriptionData(input){
  check(fields(input,['endpoint','keys','expirationTime'])&&fields(input.keys,['auth','p256dh']),invalid)
  const {endpoint,expirationTime=null,keys:{auth,p256dh}}=input
  check(typeof endpoint==='string'&&endpoint.length<=2048&&destination.test(endpoint),invalid)
  check(exactBytes(auth,16)&&publicPoint(p256dh),invalid)
  check(expirationTime===null||(Number.isSafeInteger(expirationTime)&&expirationTime>Date.now()&&expirationTime<=8640000000000000),invalid)
  return {endpoint,keys:{auth,p256dh}}
}
function settings(env){
  if(env.DALEGO_PUSH_ENABLED!=='1')return null
  const {DALEGO_VAPID_PUBLIC_KEY:publicKey,DALEGO_VAPID_PRIVATE_KEY:privateKey,DALEGO_VAPID_SUBJECT:subject}=env
  const error='Revisá la configuración VAPID de DaleGo.'
  const contact=typeof subject==='string'&&subject.length<256&&
    /^(?:mailto:[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|https:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[a-zA-Z0-9_/-]*)?)$/.test(subject)
  if(!contact||!publicPoint(publicKey)||!exactBytes(privateKey,32))throw new Error(error)
  try{
    const key=createECDH('prime256v1')
    key.setPrivateKey(Buffer.from(privateKey,'base64url'))
    if(key.getPublicKey().toString('base64url')!==publicKey)throw new Error(error)
  }catch{throw new Error(error)}
  return {publicKey,privateKey,subject}
}

export async function createPush({db,transport,env=process.env}){
  const vapidDetails=settings(env),publicKey=vapidDetails?.publicKey||'',enabled=!!vapidDetails
  if(enabled&&!transport){
    // web-push usa https.request sin seguir respuestas 3xx.
    const {default:client}=await import('web-push')
    transport=(...args)=>client.sendNotification(...args)
  }
  const status=subscribed=>({enabled,publicKey,subscribed})
  async function handle({db:tx,user,method,body,req,cookieName}){
    check(user,'Iniciá sesión nuevamente.',401)
    const channel=canalApp(req,true)
    check(channel.rol&&channel.rol===user.role&&channel.cookieName===cookieName,'Perfil no habilitado.',403)
    const sessionId=sid(req,cookieName),at=now()
    const session=await tx.get(
      'SELECT s.expires_at FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.id=? AND s.user_id=? AND u.role=? AND s.expires_at>?',
      sessionId,user.id,user.role,at)
    check(session,'Iniciá sesión nuevamente.',401)
    requireAcceptance(await lastChoice(tx,user))
    if(method==='GET'){
      // Aun con los envíos en pausa, la persona puede retirar su asociación.
      const stored=await tx.get('SELECT app_key FROM push_subscriptions WHERE session_id=? AND expires_at>?',sessionId,at)
      return status(!!stored&&(!enabled||stored.app_key===publicKey))
    }
    check(method==='POST','Método no permitido.',405)
    const subscribe=body?.action==='subscribe'
    check((subscribe||body?.action==='unsubscribe')&&fields(body,subscribe?
      ['action','expected_user_id','subscription']:['action','expected_user_id']),invalid)
    check(body.expected_user_id===user.id,'Cambió la cuenta. Actualizá la página.',409)
    if(!subscribe){
      await tx.run('DELETE FROM push_subscriptions WHERE session_id=?',sessionId)
      return status(false)
    }
    check(enabled,'Los avisos todavía no están disponibles.',503)
    const {endpoint,keys}=subscriptionData(body.subscription)
    const expiry=new Date(Math.min(body.subscription.expirationTime??Infinity,Date.parse(session.expires_at))).toISOString()
    // El POST se ejecuta completo dentro de la transacción de la API.
    await tx.run('DELETE FROM push_subscriptions WHERE expires_at<=?',at)
    check(!await tx.get('SELECT 1 FROM push_subscriptions WHERE endpoint=? AND session_id<>?',endpoint,sessionId),busy,409)
    await tx.run('DELETE FROM push_subscriptions WHERE session_id=?',sessionId)
    const inserted=await tx.run(
      'INSERT INTO push_subscriptions (session_id,id,endpoint,p256dh,auth,app_key,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      sessionId,id(),endpoint,keys.p256dh,keys.auth,publicKey,expiry,at)
    check(inserted.changes===1,busy,409)
    return status(true)
  }

  // Agrupar avisos cercanos evita formar una cola ilimitada bajo carga. No hay
  // datos de servicios ni de personas en el mensaje o en el tema de reemplazo.
  const pending=new Set()
  let running=null,closed=false
  const eligible=' FROM push_subscriptions p JOIN sessions s ON p.session_id=s.id JOIN users u ON u.id=s.user_id '+
    'JOIN pilot_consents c ON c.user_id=u.id AND c.role=u.role AND c.version=? '+
    "WHERE u.role IN ('driver','provider') AND p.app_key=? AND p.expires_at>? AND s.expires_at>? "+
    'AND EXISTS (SELECT 1 FROM pilot_marketing m WHERE m.user_id=c.user_id AND m.version=c.version)'
  async function targets(tx=db){
    if(!enabled||closed)return []
    const at=now()
    const rows=await tx.all('SELECT DISTINCT u.id'+eligible,currentVersion,publicKey,at,at)
    return rows.map(row=>row.id)
  }
  async function deliver(row){
    if(closed||row.expires_at<=now())return
    const app=row.role==='driver'?'cliente':'conductor'
    const subscription=subscriptionData({endpoint:row.endpoint,keys:{auth:row.auth,p256dh:row.p256dh}})
    const payload=JSON.stringify({app,title:'DaleGo Piloto',body:'Tenés novedades. Abrí DaleGo para revisarlas.'})
    let statusCode
    try{
      const result=await transport(subscription,payload,{vapidDetails,TTL:60,timeout:5000,urgency:'high',topic:'dalego-'+app})
      statusCode=result?.statusCode
    }catch(err){statusCode=err?.statusCode}
    // Una respuesta atrasada no debe borrar una suscripción renovada.
    if(statusCode===404||statusCode===410)await db.run('DELETE FROM push_subscriptions WHERE id=?',row.id)
  }
  async function drain(){
    try{
      while(!closed&&pending.size){
        const ids=[]
        for(const uid of pending){
          ids.push(uid)
          pending.delete(uid)
          if(ids.length===50)break
        }
        let after=''
        while(!closed){
          const at=now()
          const rows=await db.all(
            'SELECT p.id,p.endpoint,p.auth,p.p256dh,p.expires_at,u.role'+eligible+
            ' AND u.id IN ('+ids.map(()=>'?').join(',')+') AND p.id>? ORDER BY p.id LIMIT 4',
            currentVersion,publicKey,at,at,...ids,after)
          await Promise.allSettled(rows.map(deliver))
          if(rows.length<4)break
          after=rows.at(-1).id
        }
      }
    }catch{
      // Una falla de entrega nunca revierte el pedido ni expone secretos en logs.
      pending.clear()
    }finally{running=null}
  }
  async function notify(userIds){
    if(!enabled||closed||!Array.isArray(userIds))return
    for(const uid of userIds){
      if(pending.size>=1000)break
      if(typeof uid==='string'&&uid.length>0)pending.add(uid)
    }
    if(!running&&pending.size)running=drain()
    await running
  }
  async function close(){
    closed=true
    pending.clear()
    await running
  }
  return {enabled,handle,targets,notify,close}
}
