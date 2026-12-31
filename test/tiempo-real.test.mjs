import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createECDH} from 'node:crypto'
import {duplexPair} from 'node:stream'
import {once} from 'node:events'
import {setImmediate as turno} from 'node:timers/promises'
import {start} from '../src/server.mjs'
import {sid,bootstrap} from '../src/auth.mjs'
import {recordConsent,legalState} from '../src/consentimiento.mjs'
import {settingsOf} from '../src/util.mjs'
import {inProcess} from './support/http.mjs'
import {verificarCuenta,renovarFicha} from './support/verificacion.mjs'

const origin='https://piloto.invalid',host='piloto.invalid'
function keys(){
  const key=createECDH('prime256v1')
  key.generateKeys()
  return {DALEGO_PUSH_ENABLED:'1',DALEGO_VAPID_SUBJECT:'mailto:pruebas@example.org',
    DALEGO_VAPID_PUBLIC_KEY:key.getPublicKey().toString('base64url'),
    DALEGO_VAPID_PRIVATE_KEY:Buffer.from(key.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url')}
}
async function preparar(t){
  const mensajes=[]
  const app=await start({pilot:true,listen:false,filename:':memory:',url:'',publicOrigin:origin,
    pushEnv:keys(),pushTransport:async(sub,payload)=>mensajes.push({endpoint:sub.endpoint,payload:JSON.parse(payload)})})
  t.after(()=>app.close())
  const {db}=app
  const users=await bootstrap(db,true)
  const zone=await db.get('SELECT z.* FROM zones z JOIN providers p ON p.zone_id=z.id WHERE p.id=?',users.get('provider').id)
  const pedido={request_id:randomUUID(),service:'tire',zone_id:zone.id,lat:zone.lat,lon:zone.lon,vehicle_type:'car',
    vehicle:'Auto de prueba',description:'Rueda sin aire',address:'Calle privada de prueba'}
  async function sesion(as,acepta=true){
    const user=users.get(as)
    const canal={driver:'cliente',provider:'conductor'}[user.role]
    const cookieName=canal?'__Host-dg-'+canal:'sid'
    const cookie=cookieName+'='+randomBytes(32).toString('hex')
    const hash=sid({headers:{cookie}},cookieName)
    await db.run('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)',hash,user.id,new Date(Date.now()+900000).toISOString())
    if(acepta&&!await db.get('SELECT 1 FROM pilot_consents WHERE user_id=?',user.id)){
      const body={version:legalState(null,null,{}).version,terms:true,privacy:true,marketing:false}
      if(user.role==='provider')Object.assign(body,{service:true,documentation:true,commercial:true,settings_at:(await settingsOf(db)).updated_at})
      await db.transaction(tx=>recordConsent(tx,user,body,true))
    }
    async function api(path,body,status=200,expected){
      const headers={Host:host,Origin:origin,Cookie:cookie,'Content-Type':'application/json'}
      if(canal)headers['X-DaleGo-App']=canal
      if(expected)headers['X-DaleGo-Cuenta']=expected
      const res=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{method:body?'POST':'GET',
        headers,body:JSON.stringify(body),signal:AbortSignal.timeout(4000)})
      const data=await res.json()
      assert.equal(res.status,status,path+' '+(data.error||''))
      return data
    }
    async function activar(){
      const endpoint='https://fcm.googleapis.com/fcm/send/'+randomBytes(20).toString('base64url')
      const subscription={endpoint,keys:{auth:randomBytes(16).toString('base64url'),p256dh:keys().DALEGO_VAPID_PUBLIC_KEY}}
      const data=await api('/api/push',{action:'subscribe',expected_user_id:user.id,subscription})
      assert.equal(data.subscribed,true)
      return endpoint
    }
    async function conectar(status=101,extra={},url='/api/live/'+canal){
      const [client,socket]=duplexPair()
      Object.assign(socket,{setNoDelay(){},setTimeout(){},setKeepAlive(){},remoteAddress:'127.0.0.1'})
      t.after(()=>client.destroy())
      const headers={cookie,host,origin,upgrade:'websocket',connection:'Upgrade',
        'sec-websocket-key':randomBytes(16).toString('base64'),'sec-websocket-version':'13',...extra}
      const response=once(client,'data',{signal:AbortSignal.timeout(2500)})
      app.server.emit('upgrade',{headers,url,method:'GET',connection:socket,socket},socket,Buffer.alloc(0))
      const [data]=await response
      assert.equal(Number(data.toString().split(' ')[1]),status,data.toString().split('\r\n')[0])
      const frames=[]
      client.on('data',part=>frames.push(part))
      return {frames,socket}
    }
    return {api,activar,conectar,hash,cookie,id:user.id}
  }
  return {db,sesion,pedido,mensajes}
}

test('En vivo valida canal, origen, credenciales, consentimiento y rol antes de conectar',async t=>{
  const {sesion}=await preparar(t)
  const driver=await sesion('driver',false)
  await driver.conectar(403)
  await driver.conectar(403,{origin:'https://otro.invalid'})
  await driver.conectar(403,{host:'otro.invalid'})
  await driver.conectar(400,{'sec-websocket-key':'x'})
  await driver.conectar(401,{cookie:''})
  await driver.conectar(404,{},'/api/live/cliente?cuenta=ajena')
  await driver.conectar(404,{},'/api/live/admin')
  await driver.conectar(403,{cookie:driver.cookie.replace('cliente','conductor')},'/api/live/conductor')
})

test('El pedido confirmado avisa solo a perfiles aptos, sin exponer datos ni duplicar al reintentar',async t=>{
  const {db,sesion,pedido,mensajes}=await preparar(t)
  const driver=await sesion('driver'),provider=await sesion('provider'),lejos=await sesion('second'),admin=await sesion('admin')
  await verificarCuenta(driver.api,admin.api)
  await renovarFicha(provider.api,admin.api)
  await renovarFicha(lejos.api,admin.api)
  await db.run('UPDATE providers SET radius_km=1 WHERE id=?',lejos.id)
  const endpoints=[await provider.activar(),await driver.activar()]
  await lejos.activar()
  const a=await driver.conectar(),b=await provider.conectar(),c=await lejos.conectar()
  const checkFrame=buf=>assert.deepEqual(buf,Buffer.concat([Buffer.from([129,7]),Buffer.from('refresh')]))
  assert.equal((await admin.api('/api/admin/rendimiento')).connected,3)
  await driver.api('/api/jobs',{...pedido,lat:0},400)
  await turno()
  assert.equal(b.frames.length,0)
  const {id}=await driver.api('/api/jobs',pedido)
  await turno()
  assert.equal((await lejos.api('/api/jobs')).jobs.length,0)
  assert.equal((await provider.api('/api/jobs')).jobs.length,1)
  assert.equal(a.frames.length,1)
  assert.equal(b.frames.length,1)
  checkFrame(a.frames[0])
  checkFrame(b.frames[0])
  assert.equal(c.frames.length,0)
  assert.deepEqual(mensajes.map(m=>m.endpoint),endpoints.slice(0,1))
  assert.deepEqual(mensajes[0].payload,{app:'conductor',title:'DaleGo Piloto',body:'Tenés novedades. Abrí DaleGo para revisarlas.'})
  assert.equal((await driver.api('/api/jobs',pedido)).id,id)
  await driver.api('/api/jobs',{...pedido,address:'Otra dirección'},409)
  await turno()
  assert.equal(b.frames.length,1)
  assert.equal(mensajes.length,1)
  const oferta={eta_min:20,travel:100,labor:200,extra:0,materials:0,parts:0,other:0}
  const quote=await provider.api('/api/jobs/'+id+'/quotes',oferta)
  await turno()
  assert.equal(a.frames.length,2)
  assert.deepEqual(mensajes.map(m=>m.endpoint),endpoints)
  await driver.api('/api/jobs/'+id+'/accept',{quote_id:quote.id,payment:'cash'})
  await turno()
  assert.equal(b.frames.length,2)
  assert.equal(c.frames.length,0)
  assert.deepEqual(mensajes.map(m=>m.endpoint),[...endpoints,endpoints[0]])
  await provider.api('/api/logout',{})
  assert.ok(b.socket.destroyed)
  assert.equal((await admin.api('/api/admin/rendimiento')).connected,2)
  await db.run('DELETE FROM sessions WHERE id=?',driver.hash)
  const siguiente=await sesion('driver')
  await siguiente.api('/api/jobs',{...pedido,request_id:randomUUID()})
  await turno()
  assert.ok(a.socket.destroyed)
  assert.equal(mensajes.length,3)
})

test('Un vínculo personal limita la creación y la baja al prestador elegido aunque haya otro en la misma zona',async t=>{
  const {db,sesion,pedido,mensajes}=await preparar(t)
  const driver=await sesion('driver'),elegido=await sesion('second'),otro=await sesion('provider')
  const admin=await sesion('admin')
  await verificarCuenta(driver.api,admin.api)
  await renovarFicha(elegido.api,admin.api)
  await renovarFicha(otro.api,admin.api)
  await db.run('INSERT INTO exemptions(id,provider_id,driver_id,evidence,approved,created_at) VALUES (?,?,?,?,1,?)',
    randomUUID(),elegido.id,driver.id,'Relación simulada',new Date().toISOString())
  const endpoint=await elegido.activar()
  await otro.activar()
  const a=await elegido.conectar(),b=await otro.conectar()
  const {id}=await driver.api('/api/jobs',{...pedido,personal_provider_id:elegido.id})
  await turno()
  assert.equal((await otro.api('/api/jobs')).jobs.length,0)
  assert.equal((await elegido.api('/api/jobs')).jobs.length,1)
  assert.equal(a.frames.length,1)
  assert.equal(b.frames.length,0)
  await driver.api('/api/jobs/'+id+'/status',{status:'cancelled',expected_status:'open'})
  await turno()
  assert.equal(a.frames.length,2)
  assert.equal(b.frames.length,0)
  assert.deepEqual(mensajes.map(m=>m.endpoint),[endpoint])
  assert.equal((await elegido.api('/api/jobs')).jobs.length,0)
})

test('Los avisos llegan con la aplicación cerrada y se retiran al desactivar la sesión',async t=>{
  const {sesion,pedido,mensajes}=await preparar(t)
  const driver=await sesion('driver'),provider=await sesion('provider')
  const admin=await sesion('admin')
  await verificarCuenta(driver.api,admin.api)
  await renovarFicha(provider.api,admin.api)
  const endpoint=await provider.activar()
  await driver.api('/api/jobs',pedido)
  await turno()
  assert.deepEqual(mensajes.map(m=>m.endpoint),[endpoint])
  await provider.api('/api/push',{action:'unsubscribe',expected_user_id:provider.id})
  await driver.api('/api/jobs',{...pedido,request_id:randomUUID()})
  await turno()
  assert.equal(mensajes.length,1)
})
