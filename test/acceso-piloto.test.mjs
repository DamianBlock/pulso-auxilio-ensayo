import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {start} from '../src/server.mjs'
import {pilotMail} from '../src/acceso-piloto.mjs'
import {inProcess} from './support/http.mjs'
import {accesoPiloto} from '../public/acceso-piloto.js'

const hash=value=>createHash('sha256').update(value).digest('hex')
const token=()=>randomBytes(24).toString('base64url')
const admin={name:'Titular de prueba',role:'admin',phone:'3810000100',password:token()}
const driver={name:'Cliente de prueba',role:'driver',phone:'3810000101',dni:'00000001',password:token()}
const provider={name:'Taller de prueba',role:'provider',phone:'3810000102',password:token()}
async function pilot(t,mail=null){
  const origin='https://piloto.invalid'
  const app=await start({pilot:true,publicOrigin:origin,filename:':memory:',url:'',listen:false,mail})
  t.after(()=>app.close())
  const db=app.db
  async function seed(role,ttl=60000){
    const raw=token()
    await db.run('INSERT INTO pilot_invites(token_hash,role,expires_at) VALUES (?,?,?)',hash(raw),role,new Date(Date.now()+ttl).toISOString())
    return raw
  }
  function browser(type){
    const headers={Host:'piloto.invalid',Origin:origin,'Content-Type':'application/json'}
    if(type)headers['X-DaleGo-App']=type
    return async(path,data,status=200,extra={})=>{
      const res=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{method:data?'POST':'GET',headers:{...headers,...extra},
        body:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
      const out=await res.json()
      assert.equal(res.status,status,path+' '+(out.error||''))
      for(const cookie of res.headers.getSetCookie()){
        assert.equal(status,200)
        if(!cookie.startsWith('__Host-dgVisita='))headers.Cookie=cookie.split(';')[0]
      }
      if(status!==200)assert.deepEqual(Object.keys(out),['error'])
      return out
    }
  }
  return {browser,seed,db}
}
test('altas privadas por rol y uso único, sin administración pública ni acceso a otros canales',async t=>{
  const {browser,seed,db}=await pilot(t)
  const root=browser(),client=browser('cliente'),pro=browser('conductor')
  const acc={...admin,invitation:await seed('admin')}
  await root('/api/register',admin,403)
  await client('/api/register',acc,403)
  await root('/api/pilot/invite',{role:'driver'},401)
  await root('/api/register',acc,403,{Origin:'https://externo.invalid'})
  const registered=await root('/api/register',acc)
  assert.equal(registered.user.role,'admin')
  assert.equal((await root('/api/state')).pilotMail,false)
  await root('/api/pilot/invite',{role:'admin'},403)
  const {invitation}=await root('/api/pilot/invite',{role:'driver'})
  await pro('/api/register',{...provider,invitation},403)
  await client('/api/register',{...driver,invitation:await seed('driver',-100)},403)
  await client('/api/register',{...driver,invitation,phone:admin.phone},409)
  const {user,recovery}=await client('/api/register',{...driver,invitation})
  assert.equal(user.role,'driver')
  assert.deepEqual(await db.get('SELECT * FROM pilot_recovery WHERE user_id=?',user.id),{user_id:user.id,token_hash:hash(recovery)})
  await client('/api/register',{...driver,invitation,phone:'3810000110'},403)
  await client('/api/pilot/invite',{role:'provider'},403)
  await root('/api/register',{...admin,phone:'3810000112',invitation:await seed('admin')},403)
  const providerToken=await root('/api/pilot/invite',{role:'provider'})
  assert.equal((await pro('/api/register',{...provider,...{invitation:providerToken.invitation}})).user.role,'provider')
  await pro('/api/admin/consultas',undefined,403)
  assert.ok(!JSON.stringify(await root('/api/state')).includes(registered.recovery))
})
test('recuperación privada por cuenta, rota el código y cierra las sesiones de los dos dispositivos',async t=>{
  const {browser,seed}=await pilot(t)
  const a=browser('cliente'),b=browser('cliente'),c=browser('conductor')
  const {phone,password}=driver
  const first=await a('/api/register',{...driver,invitation:await seed('driver')})
  await b('/api/login',{phone,password})
  await c('/api/pilot/recovery-code',{password},401)
  await a('/api/pilot/recovery-code',{password:token()},403)
  await a('/api/pilot/recovery-code',{password,user_id:token()},400)
  const {recovery}=await a('/api/pilot/recovery-code',{password})
  assert.notEqual(recovery,first.recovery)
  const next={phone,password:token(),recovery}
  await c('/api/pilot/recover',next,403)
  await b('/api/pilot/recover',{...next,phone:provider.phone},403)
  await b('/api/pilot/recover',{...next,recovery:first.recovery},403)
  await b('/api/pilot/recover',{...next,password:'corta'},400)
  const updated=await b('/api/pilot/recover',next)
  assert.ok(updated.recovery&&updated.recovery!==recovery)
  for(const session of [a,b])assert.equal((await session('/api/state')).user,null)
  await b('/api/pilot/recover',next,403)
  await a('/api/login',{phone,password},401)
  assert.equal((await a('/api/login',{phone,password:next.password})).user.id,first.user.id)
})
test('correo desactivado por defecto y verificación simulada ligada al alta, con vencimiento y límite de intentos',async t=>{
  const {browser:offline}=await pilot(t)
  await offline('cliente')('/api/pilot/email',{},403)
  assert.equal(pilotMail({}),null)
  assert.throws(()=>pilotMail({PILOT_MAIL_FROM:'prueba@example.invalid'}))
  const inbox=[]
  const send=pilotMail({RESEND_API_KEY:token(),PILOT_MAIL_FROM:'prueba@example.invalid'},async(url,options)=>{
    assert.equal(url,'https://api.resend.com/emails')
    const letter=JSON.parse(options.body)
    assert.deepEqual(letter.to,['cliente@example.invalid'])
    inbox.push(letter.text.match(/\d{8}/)[0])
    return {ok:true}
  })
  const {browser,seed,db}=await pilot(t,send)
  const client=browser('cliente')
  const start={role:'driver',invitation:await seed('driver'),email:'cliente@example.invalid',phone:driver.phone}
  assert.equal((await client('/api/state')).pilotMail,true)
  await client('/api/pilot/email',{...start,invitation:token()},403)
  await client('/api/pilot/email',{...start,email:'no es correo'},400)
  await client('/api/pilot/email',start)
  await client('/api/pilot/email',start,429)
  assert.equal(inbox.length,1)
  const account={...driver,...start,pin:inbox[0]}
  await client('/api/register',{...account,email:'otro@example.invalid'},403)
  await client('/api/register',{...account,phone:provider.phone},403)
  for(let n=0;n<3;n++)await client('/api/register',{...account,pin:'00000000'},403)
  await client('/api/register',account,403)
  assert.equal((await db.get('SELECT attempts FROM pilot_mail')).attempts,5)
  const other={...start,invitation:await seed('driver')}
  await client('/api/pilot/email',other)
  await db.run('UPDATE pilot_mail SET expires_at=?',new Date(0).toISOString())
  await client('/api/register',{...driver,...other,pin:inbox[1]},403)
  const fresh={...start,invitation:await seed('driver')}
  await client('/api/pilot/email',fresh)
  const {user}=await client('/api/register',{...driver,...fresh,pin:inbox[2]})
  assert.equal((await db.get('SELECT email_hash FROM pilot_verified WHERE user_id=?',user.id)).email_hash,hash(start.email))
  assert.ok(!await db.get('SELECT * FROM pilot_mail WHERE token_hash=?',hash(fresh.invitation)))
})
test('el diálogo de alta separa los tres perfiles y solo pide correo si está configurado',()=>{
  for(const tipoApp of ['','cliente','conductor']){
    let out
    const form={addEventListener(){},querySelector(){}}
    const config={modo:'register',tipoApp,state:{settings:{}},modal:{querySelector:()=>form},
      money:()=>'',dialog:(title,body)=>{out=title+body}}
    accesoPiloto(config)
    assert.match(out,/Código de invitación/)
    assert.equal(out.includes('DNI ficticio'),tipoApp==='cliente')
    assert.equal(out.includes('Administración'),tipoApp==='')
    assert.equal(out.includes('name="email"'),false)
    config.state.pilotMail=true
    accesoPiloto(config)
    assert.match(out,/name="email"/)
  }
})
