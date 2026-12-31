import test from 'node:test'
import assert from 'node:assert/strict'
import {createECDH,randomBytes} from 'node:crypto'
import {bootstrap,sid} from '../src/auth.mjs'
import {legalState,recordConsent} from '../src/consentimiento.mjs'
import {openDb} from '../src/db.mjs'
import {createPush} from '../src/push.mjs'
import {now,settingsOf} from '../src/util.mjs'

// Claves efímeras en memoria. Nunca se contacta a un servicio de mensajería.
function mockConfiguration(){
  const pair=createECDH('prime256v1')
  pair.generateKeys()
  return {DALEGO_PUSH_ENABLED:'1',DALEGO_VAPID_PUBLIC_KEY:pair.getPublicKey().toString('base64url'),
    DALEGO_VAPID_PRIVATE_KEY:Buffer.from(pair.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url'),
    DALEGO_VAPID_SUBJECT:'mailto:pruebas@example.org'}
}
function subscription(base='https://fcm.googleapis.com/fcm/send/'){
  return {endpoint:base+randomBytes(22).toString('base64url'),expirationTime:null,
    keys:{p256dh:mockConfiguration().DALEGO_VAPID_PUBLIC_KEY,auth:randomBytes(16).toString('base64url')}}
}
async function setup(t){
  const db=await openDb({filename:':memory:',url:''})
  const actors=await bootstrap(db,true)
  const env=mockConfiguration(),messages=[],instances=[]
  async function service(settings=env,transport=async(...args)=>{messages.push(args)}){
    const push=await createPush({db,env:settings,transport})
    instances.push(push)
    return push
  }
  const push=await service()
  t.after(async()=>{
    for(const item of instances)await item.close()
    await db.close()
  })
  async function login(name='driver',accept=true){
    const user=actors.get(name)
    const channel=user.role==='driver'?'cliente':'conductor',cookieName='__Host-dg-'+channel
    const req={headers:{cookie:cookieName+'='+randomBytes(32).toString('hex'),'x-dalego-app':channel}}
    const hash=sid(req,cookieName)
    const args={user,req,cookieName}
    await db.run('INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,?)',hash,user.id,new Date(Date.now()+900000).toISOString())
    if(accept&&!await db.get('SELECT 1 FROM pilot_consents WHERE user_id=?',user.id)){
      const body={terms:true,privacy:true,marketing:false,version:legalState(null,null,{}).version}
      if(user.role==='provider')Object.assign(body,{documentation:true,commercial:true,service:true,settings_at:(await settingsOf(db)).updated_at})
      await db.transaction(tx=>recordConsent(tx,user,body,true))
    }
    const call=(body,instance=push,overrides={})=>db.transaction(tx=>
      instance.handle({db:tx,method:body?'POST':'GET',...args,body,...overrides}))
    const subscribe=(data=subscription(),instance)=>call({action:'subscribe',expected_user_id:user.id,subscription:data},instance)
    const off={action:'unsubscribe',expected_user_id:user.id}
    return {call,subscribe,off,hash,uid:user.id,args}
  }
  return {db,env,login,push,messages,service}
}

test('Push queda desactivado por defecto y rechaza la configuración incompleta o cruzada',async t=>{
  const {login,env,service,messages}=await setup(t)
  const client=await login(),off=await service({})
  assert.equal(off.enabled,false)
  assert.deepEqual(await client.call(null,off),{enabled:false,subscribed:false,publicKey:''})
  await assert.rejects(client.subscribe(subscription(),off),{status:503})
  await off.notify([client.uid])
  assert.deepEqual(await off.targets(),[])
  assert.deepEqual(messages,[])
  for(const change of [{DALEGO_VAPID_PRIVATE_KEY:''},{DALEGO_VAPID_PUBLIC_KEY:mockConfiguration().DALEGO_VAPID_PUBLIC_KEY},
    {DALEGO_VAPID_SUBJECT:'https://localhost:9000/'},{DALEGO_VAPID_SUBJECT:'bad'}]){
    await assert.rejects(service({...env,...change}),/configuración VAPID/)
  }
  await client.subscribe()
  assert.equal((await client.call(null,off)).subscribed,true)
  await client.call(client.off,off)
  assert.equal((await client.call()).subscribed,false)
})

test('Push rechaza otros perfiles, sesión ausente, cuenta ajena, falta de consentimiento y datos extra',async t=>{
  const {login,db}=await setup(t)
  const admin=await login('admin',false),driver=await login(),provider=await login('provider'),pending=await login('second',false)
  await assert.rejects(admin.call(),{status:403})
  await assert.rejects(pending.call(),{status:403})
  await assert.rejects(pending.subscribe(),{status:403})
  await assert.rejects(driver.call(null,undefined,{method:'PUT'}),{status:405})
  await assert.rejects(driver.call(null,undefined,{cookieName:'sid'}),{status:403})
  await assert.rejects(driver.call(null,undefined,{user:provider.args.user}),{status:403})
  await assert.rejects(driver.call(null,undefined,{user:{...driver.args.user,id:provider.uid}}),{status:401})
  await assert.rejects(driver.call({...driver.off,expected_user_id:provider.uid}),{status:409})
  await assert.rejects(driver.call({...driver.off,endpoint:subscription().endpoint}),{status:400})
  await assert.rejects(driver.call({...driver.off,action:'reset'}),{status:400})
  await db.run('DELETE FROM sessions WHERE id=?',driver.hash)
  await assert.rejects(driver.subscribe(),{status:401})
})

test('Push acepta solo servicios previstos y claves de navegador válidas, sin URLs libres',async t=>{
  const {login,db,messages,push}=await setup(t)
  const client=await login(),valid=subscription()
  await client.subscribe(valid)
  const {endpoint}=valid
  const urls=[endpoint.replace('https','http'),endpoint.replace('.com/','.com:443/'),
    endpoint.replace('.com/','.com@localhost/'),endpoint.replace('.com/','.com.example.org/'),
    endpoint+'?next=https://example.org',endpoint+'#fragmento',endpoint+'%2f',endpoint+'\n',
    endpoint+'x'.repeat(2048),endpoint.replace('fcm/send','fcm/send/../send'),
    endpoint.replace('fcm.googleapis.com','127.0.0.1'),endpoint.replace('fcm.googleapis.com','[::1]'),
    'https://fcm.googleapis.com/fcm/send/','https://web.push.apple.com/../foo','https://web.push.apple.com:8443/123456789012']
  for(const url of urls)await assert.rejects(client.subscribe({...valid,endpoint:url}),{status:400})
  for(const changes of [{expirationTime:0},{expirationTime:'3000'},{expirationTime:Date.now()-1},
    {keys:{...valid.keys,p256dh:Buffer.alloc(65,4).toString('base64url')}},
    {keys:{...valid.keys,auth:'1234'}},{keys:{...valid.keys,secret:'no'}},{payload:'contenido libre'}]){
    await assert.rejects(client.subscribe({...valid,...changes}),{status:400})
  }
  assert.equal((await db.get('SELECT endpoint FROM push_subscriptions')).endpoint,endpoint)
  await db.run('UPDATE push_subscriptions SET endpoint=? WHERE session_id=?',
    'https://example.invalid/destino-no-autorizado',client.hash)
  await push.notify([client.uid])
  assert.deepEqual(messages,[])
})

test('Push no prolonga el vencimiento del navegador ni la vigencia de la sesión',async t=>{
  const {login,db}=await setup(t)
  const client=await login()
  const expires=Date.now()+120000
  for(const expirationTime of [expires,Date.now()+3600000,null]){
    await client.subscribe({...subscription(),expirationTime})
    const row=await db.get('SELECT p.expires_at AS push,s.expires_at AS session FROM push_subscriptions p JOIN sessions s ON s.id=p.session_id WHERE s.id=?',client.hash)
    assert.equal(row.push,expirationTime===expires?new Date(expires).toISOString():row.session)
  }
})

test('Push aísla los dispositivos y no permite tomar ni borrar una suscripción ajena',async t=>{
  const {db,login,push,env}=await setup(t)
  const a=await login(),b=await login('provider'),other=await login()
  const data=subscription()
  assert.deepEqual(await a.subscribe(data),{enabled:true,subscribed:true,publicKey:env.DALEGO_VAPID_PUBLIC_KEY})
  await assert.rejects(other.subscribe(data),{status:409})
  await b.subscribe()
  await assert.rejects(b.subscribe(data),{status:409})
  assert.equal((await b.call()).subscribed,true)
  await b.call(b.off)
  assert.equal((await a.call()).subscribed,true)
  await other.subscribe()
  assert.deepEqual(await push.targets(),[a.uid])
  await db.run('DELETE FROM sessions WHERE id=?',a.hash)
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM push_subscriptions')).n,1)
  assert.equal((await other.call()).subscribed,true)
  await other.call(other.off)
  assert.deepEqual(await push.targets(),[])
})

test('Push distribuye avisos neutros solo a los destinatarios elegidos y vigentes',async t=>{
  const {db,login,push,messages,service,env}=await setup(t)
  const client=await login(),provider=await login('provider'),someone=await login('second')
  const apple=subscription('https://web.push.apple.com/'),mozilla=subscription('https://updates.push.services.mozilla.com/wpush/v2/')
  await client.subscribe(apple)
  await provider.subscribe(mozilla)
  await someone.subscribe()
  await push.notify([client.uid,provider.uid,client.uid])
  assert.equal(messages.length,2)
  for(const [sub,payload,options] of messages){
    const app=sub.endpoint===apple.endpoint?'cliente':'conductor'
    assert.deepEqual(sub.keys,app==='cliente'?apple.keys:mozilla.keys)
    assert.deepEqual(JSON.parse(payload),{app,title:'DaleGo Piloto',body:'Tenés novedades. Abrí DaleGo para revisarlas.'})
    assert.equal(options.topic,'dalego-'+app)
    assert.equal(options.TTL,60)
  }
  const rotated=await service(mockConfiguration())
  assert.deepEqual(await rotated.targets(),[])
  await db.run('UPDATE sessions SET expires_at=? WHERE id=?',now(),provider.hash)
  await client.call(client.off)
  // Simula un dispositivo vinculado antes de un cambio de versión de los acuerdos.
  const old=await login('crane',false)
  await db.run('INSERT INTO push_subscriptions(session_id,id,endpoint,p256dh,auth,app_key,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)',
    old.hash,'anterior',apple.endpoint,apple.keys.p256dh,apple.keys.auth,env.DALEGO_VAPID_PUBLIC_KEY,now(),new Date(Date.now()+50000).toISOString())
  await db.run('UPDATE push_subscriptions SET created_at=?,expires_at=? WHERE session_id=?',
    '2020-01-01T01:00:00.000Z','2020-01-01T02:00:00.000Z',someone.hash)
  await push.notify([client.uid,provider.uid,someone.uid,old.uid])
  assert.deepEqual(await push.targets(),[])
  assert.equal(messages.length,2)
})

test('Web Push prepara el aviso con la biblioteca instalada sin realizar envíos',async t=>{
  const {default:webPush}=await import('web-push')
  const {login,push,messages}=await setup(t)
  const client=await login()
  const destino=subscription()
  await client.subscribe(destino)
  await push.notify([client.uid])
  assert.equal(messages.length,1)
  // Preparar la petición localmente no abre sockets ni usa credenciales reales.
  const request=webPush.generateRequestDetails(...messages[0])
  assert.equal(request.method,'POST')
  assert.equal(request.endpoint,destino.endpoint)
  assert.equal(request.headers.Topic,'dalego-cliente')
  assert.equal(Number(request.headers.TTL),60)
  assert.ok(request.body.length>0)
  assert.ok(!request.body.includes(messages[0][1]))
})

test('Push descarta bajas 404/410, conserva fallos temporales y protege la renovación concurrente',async t=>{
  const {login,service}=await setup(t)
  const client=await login()
  for(const statusCode of [302,429,500,404,410]){
    let attempts=0
    const failing=await service(undefined,async()=>{attempts++;throw {statusCode}})
    await client.subscribe()
    await failing.notify([client.uid])
    assert.equal(attempts,1)
    assert.equal((await client.call()).subscribed,![404,410].includes(statusCode))
  }
  await client.subscribe()
  const renewed=await service(undefined,async()=>{
    await client.subscribe()
    return {statusCode:410}
  })
  await renewed.notify([client.uid])
  assert.equal((await client.call()).subscribed,true)
})

test('Push limita envíos simultáneos por cuenta y deja de enviar al cerrarse',async t=>{
  const {login,service}=await setup(t)
  let sent=0,concurrent=0,max=0
  const push=await service(undefined,async()=>{
    concurrent++
    max=Math.max(max,concurrent)
    await new Promise(resolve=>setImmediate(resolve))
    concurrent--
    sent++
  })
  const accounts=[]
  for(let i=0;i<9;i++){
    const client=await login()
    await client.subscribe()
    accounts.push(client.uid)
  }
  await push.notify(accounts)
  assert.equal(sent,9)
  assert.equal(max,4)
  await push.close()
  await push.notify(accounts)
  assert.equal(sent,9)
})
