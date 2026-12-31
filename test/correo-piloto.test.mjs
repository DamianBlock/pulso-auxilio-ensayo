import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {start} from '../src/server.mjs'
import {bootstrap} from '../src/auth.mjs'
import {inProcess} from './support/http.mjs'

const digest=str=>createHash('sha256').update(str).digest('hex')
const token=()=>randomBytes(24).toString('base64url')
const origin='https://piloto.invalid'
const email='cliente@example.invalid'
const request='/api/pilot/recovery-email',reset='/api/pilot/recover-email',link='/api/pilot/link-email'

async function fixture(t,{offline=false,fail=false}={}){
  const inbox=[]
  const mail=offline?null:async(to,pin,purpose)=>{
    inbox.push({to,pin,purpose})
    if(fail)throw Error('Correo de prueba rechazado')
  }
  const app=await start({pilot:true,publicOrigin:origin,filename:':memory:',url:'',listen:false,mail})
  t.after(()=>app.close())
  const db=app.db
  function session(type='cliente'){
    const headers={Host:'piloto.invalid',Origin:origin,'Content-Type':'application/json'}
    if(type)headers['X-DaleGo-App']=type
    return async(path,body,expected=200,extra={})=>{
      const res=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
        method:body?'POST':'GET',headers:{...headers,...extra},body:JSON.stringify(body),
        signal:AbortSignal.timeout(15000)
      })
      const out=await res.json()
      assert.ok([expected].flat().includes(res.status),path+' '+res.status+' '+(out.error||''))
      if(res.status!==200)assert.deepEqual(Object.keys(out),['error'])
      for(const cookie of res.headers.getSetCookie())headers.Cookie=cookie.split(';')[0]
      return out
    }
  }
  const a=session()
  async function signup(){
    const invitation=token(),password=token(),phone='3810000211'
    const {legal:{version}}=await a('/api/state')
    await db.run('INSERT INTO pilot_invites(token_hash,role,expires_at) VALUES (?,?,?)',
      digest(invitation),'driver',new Date(Date.now()+60000).toISOString())
    const body={email,phone,invitation,role:'driver'}
    await a('/api/pilot/email',body)
    const out=await a('/api/register',{...body,password,name:'Prueba',dni:'00000001',pin:inbox.pop().pin,
      legal:{version,terms:true,privacy:true,marketing:false}})
    return {...out,phone,password}
  }
  return {inbox,db,session,a,signup}
}

test('Documentación reutiliza el correo verificado por el alta y no admite el sustituto de ejemplo',async t=>{
  const {a,inbox,signup}=await fixture(t)
  const {user}=await signup()
  const h={'X-DaleGo-Cuenta':user.id}
  const view=await a('/api/verificacion',undefined,200,h)
  assert.equal(view.accountEmail,true)
  assert.deepEqual(view.contacts,{email:true,sms:false})
  await a('/api/verificacion/contacto',{action:'send',channel:'email'},409,h)
  assert.equal(inbox.length,0)
})

test('vincular correo requiere sesión, acuerdos, contraseña y PIN correctos de la misma cuenta',async t=>{
  const {db,session,inbox}=await fixture(t)
  const admin=session(''),login={phone:'3810000210',password:token()}
  await bootstrap(db,false,login)
  const body={email,password:login.password}
  await admin(link,body,401)
  const {user}=await admin('/api/login',login)
  await admin(link,body,403)
  const {legal:{version}}=await admin('/api/state')
  await admin('/api/pilot/consent',{version,terms:true,privacy:true,marketing:false,expected_user_id:user.id})
  await admin(link,{...body,user_id:user.id},400)
  await admin(link,{...body,password:token()},403)
  assert.equal(inbox.length,0)
  assert.deepEqual(await admin(link,body),{sent:true})
  await admin(link,body,429)
  const [{pin,to,purpose}]=inbox
  assert.equal(to,email)
  assert.equal(purpose,'link')
  await admin(link,{...body,pin,email:'otra@example.invalid'},403)
  await admin(link,{...body,pin,password:token()},403)
  assert.equal(await db.get('SELECT user_id FROM pilot_verified'),undefined)
  assert.deepEqual(await admin(link,{...body,pin}),{verified:true})
  await admin(link,{...body,pin},409)
  assert.deepEqual(await db.get('SELECT user_id,email_hash FROM pilot_verified'),{user_id:user.id,email_hash:digest(email)})
  await admin(request,{email})
  assert.equal(inbox.at(-1).purpose,'reset')
  assert.ok(!JSON.stringify(await admin('/api/state')).includes(email))
})

test('recuperar con correo verificado protege el rol, revoca sesiones y reemplaza el respaldo una sola vez',async t=>{
  const {a,inbox,session,signup}=await fixture(t)
  const {user,phone,password,recovery}=await signup()
  const b=session(),pro=session('conductor')
  await b('/api/login',{phone,password})
  for(const result of [await pro(request,{email}),await a(request,{email:'desconocido@example.invalid'})]){
    assert.deepEqual(result,{sent:true})
  }
  assert.deepEqual(inbox,[])
  assert.deepEqual(await a(request,{email:email.toUpperCase()}),{sent:true})
  assert.deepEqual(await a(request,{email}),{sent:true})
  assert.equal(inbox.length,1)
  const [{to,pin,purpose}]=inbox
  assert.equal(to,email)
  assert.equal(purpose,'reset')
  assert.match(pin,/^[0-9]{8}$/)
  const body={email,pin,password:token()}
  await pro(reset,body,403)
  await a(reset,{...body,password:'corta'},400)
  await a(reset,{...body,email:'otra@example.invalid'},403)
  const both=await Promise.all([a(reset,body,[200,403]),b(reset,body,[200,403])])
  assert.equal(both.filter(out=>out.recovery&&out.recovery!==recovery).length,1)
  for(const call of [a,b])assert.equal((await call('/api/state')).user,null)
  await a(reset,body,403)
  await a('/api/pilot/recover',{phone,password,recovery},403)
  await a('/api/login',{phone,password},401)
  assert.equal((await a('/api/login',{phone,password:body.password})).user.id,user.id)
})

test('los PIN de correo caducan, se limitan y quedan invalidados si se rota el respaldo',async t=>{
  const {a,inbox,signup}=await fixture(t)
  const {password}=await signup()
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  await a(request,{email})
  const next={email,pin:inbox[0].pin,password:token()}
  for(let i=0;i<5;i++)await a(reset,{...next,pin:'00000000'},403)
  await a(reset,next,403)
  t.mock.timers.tick(60000)
  await a(request,{email})
  t.mock.timers.tick(600000)
  await a(reset,{...next,pin:inbox[1].pin},403)
  await a(request,{email})
  await a('/api/pilot/recovery-code',{password})
  await a(reset,{...next,pin:inbox[2].pin},403)
  for(let i=0;i<3;i++){
    t.mock.timers.tick(60000)
    assert.deepEqual(await a(request,{email}),{sent:true})
  }
  assert.equal(inbox.length,5)
  t.mock.timers.tick(3600000)
  await a(request,{email})
  assert.equal(inbox.length,6)
})

test('ningún envío ni recuperación por correo si está deshabilitado o llegan campos inválidos',async t=>{
  const {a}=await fixture(t,{offline:true})
  for(const path of [request,reset,link])await a(path,{email},403)
  const {a:online,inbox}=await fixture(t)
  for(const path of [request,reset,link]){
    await online(path,{email:'hola'},400)
    await online(path,{email,role:'admin'},400)
    await online(path,{email},403,{Origin:'https://otro.invalid'})
  }
  assert.deepEqual(inbox,[])
})

test('una entrega de recuperación rechazada mantiene la respuesta genérica y anula el PIN',async t=>{
  const {session,db,inbox}=await fixture(t,{fail:true})
  const admin=session('')
  await bootstrap(db,false,{phone:'3810000210',password:token()})
  await db.run('INSERT INTO pilot_verified(user_id,email_hash,verified_at) SELECT id,?,? FROM users',
    digest(email),new Date().toISOString())
  assert.deepEqual(await admin(request,{email}),{sent:true})
  await admin(reset,{email,pin:inbox[0].pin,password:token()},403)
})
