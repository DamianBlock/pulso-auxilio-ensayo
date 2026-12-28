import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {start} from '../src/server.mjs'
import {pilotMail} from '../src/acceso-piloto.mjs'
import {documents,statements} from '../src/documentos.mjs'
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
  const {legal:{version,settings_at}}=await browser()('/api/state')
  const legal={version,terms:true,privacy:true,marketing:false}
  const acceptance={...legal,documentation:true,commercial:true,service:true,settings_at}
  return {browser,seed,db,legal,acceptance}
}
test('altas privadas por rol y uso único, sin administración pública ni acceso a otros canales',async t=>{
  const {browser,seed,db,legal,acceptance}=await pilot(t)
  const root=browser(),client=browser('cliente'),pro=browser('conductor')
  const acc={...admin,legal,invitation:await seed('admin')}
  await root('/api/register',{...admin,legal},403)
  await client('/api/register',acc,403)
  await root('/api/pilot/invite',{role:'driver'},401)
  await root('/api/register',acc,403,{Origin:'https://externo.invalid'})
  const registered=await root('/api/register',acc)
  assert.equal(registered.user.role,'admin')
  assert.equal((await root('/api/state')).pilotMail,false)
  await root('/api/pilot/invite',{role:'admin'},403)
  const {invitation}=await root('/api/pilot/invite',{role:'driver'})
  await pro('/api/register',{...provider,legal:acceptance,invitation},403)
  await client('/api/register',{...driver,legal,invitation:await seed('driver',-100)},403)
  await client('/api/register',{...driver,legal,invitation,phone:admin.phone},409)
  const {user,recovery}=await client('/api/register',{...driver,legal,invitation})
  assert.equal(user.role,'driver')
  assert.deepEqual(await db.get('SELECT * FROM pilot_recovery WHERE user_id=?',user.id),{user_id:user.id,token_hash:hash(recovery)})
  await client('/api/register',{...driver,legal,invitation,phone:'3810000110'},403)
  await client('/api/pilot/invite',{role:'provider'},403)
  await client('/api/admin/consultas',undefined,403)
  await root('/api/register',{...admin,legal,phone:'3810000112',invitation:await seed('admin')},403)
  const providerToken=await root('/api/pilot/invite',{role:'provider'})
  assert.equal((await pro('/api/register',{...provider,legal:acceptance,invitation:providerToken.invitation})).user.role,'provider')
  await pro('/api/admin/consultas',undefined,403)
  await pro('/api/pilot/invite',{role:'driver'},403)
  assert.ok(!JSON.stringify(await root('/api/state')).includes(registered.recovery))
})
test('el alta exige la versión vigente y cada decisión obligatoria sin gastar la invitación ante un rechazo',async t=>{
  const {browser,seed,db,legal,acceptance}=await pilot(t)
  const client=browser('cliente'),pro=browser('conductor')
  const person={...driver,invitation:await seed('driver')}
  const business={...provider,invitation:await seed('provider')}
  await client('/api/register',person,400)
  await client('/api/register',{...person,legal:{...legal,version:'anterior'}},409)
  for(const field of ['terms','privacy']){
    await client('/api/register',{...person,legal:{...legal,[field]:false}},400)
  }
  await pro('/api/register',{...business,legal:{...acceptance,settings_at:'anterior'}},409)
  for(const field of ['documentation','commercial','service']){
    await pro('/api/register',{...business,legal:{...acceptance,[field]:false}},400)
  }
  assert.deepEqual(await db.all('SELECT id FROM users'),[])
  assert.deepEqual(await db.all('SELECT id FROM sessions'),[])
  assert.deepEqual(await db.all('SELECT provider_id FROM subscriptions'),[])
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM pilot_invites')).n,2)
  await client('/api/register',{...person,legal})
  await pro('/api/register',{...business,legal:{...acceptance,marketing:true}})
  const a=await client('/api/state'),b=await pro('/api/state')
  assert.equal(a.legal.pending,false)
  assert.equal(a.legal.marketing,false)
  assert.equal(b.legal.pending,false)
  assert.equal(b.legal.marketing,true)
  const receipt=await db.get('SELECT * FROM pilot_consents WHERE user_id=?',b.user.id)
  assert.equal(receipt.role,'provider')
  assert.deepEqual([receipt.documentation,receipt.commercial,receipt.service],[1,1,1])
  assert.equal(receipt.settings_at,acceptance.settings_at)
  assert.equal(JSON.parse(receipt.settings_json).commission_bps,b.settings.commission_bps)
  for(const key of ['commercial','service'])assert.deepEqual(JSON.parse(receipt.documents_json)[key],documents[key])
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM pilot_invites')).n,0)
})
test('recuperación privada por cuenta, rota el código y cierra las sesiones de los dos dispositivos',async t=>{
  const {browser,seed,legal}=await pilot(t)
  const a=browser('cliente'),b=browser('cliente'),c=browser('conductor')
  const {phone,password}=driver
  const first=await a('/api/register',{...driver,legal,invitation:await seed('driver')})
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
test('el correo se habilita solo con la pareja exclusiva de variables de DaleGo',async t=>{
  const key=token(),from='prueba@example.invalid'
  assert.equal(pilotMail({RESEND_API_KEY:key,PILOT_MAIL_FROM:from,BREVO_API_KEY:key,BREVO_FROM:from}),null)
  assert.throws(()=>pilotMail({DALEGO_BREVO_API_KEY:key}))
  assert.throws(()=>pilotMail({DALEGO_BREVO_API_KEY:key,DALEGO_BREVO_FROM:'inválido'}))
  assert.throws(()=>pilotMail({DALEGO_BREVO_API_KEY:key+'\n',DALEGO_BREVO_FROM:from}))
  const app=await start({pilot:true,publicOrigin:'https://piloto.invalid',filename:':memory:',url:'',listen:false})
  t.after(()=>app.close())
  const res=await inProcess(app.server,new URL('http://127.0.0.1/api/state'),{
    method:'GET',headers:{Host:'piloto.invalid',Origin:'https://piloto.invalid','X-DaleGo-App':'cliente'}})
  assert.equal((await res.json()).pilotMail,false)
})

test('Brevo separa los tres propósitos y no envía otros datos de la cuenta',async()=>{
  const key=token(),from='piloto@example.invalid',recipient='prueba@example.invalid'
  const outgoing=[]
  const send=pilotMail({DALEGO_BREVO_API_KEY:key,DALEGO_BREVO_FROM:from},async(url,opts)=>{
    outgoing.push({url,opts})
    return Response.json({messageId:'<prueba>'},{status:201})
  })
  for(const [purpose,tag,pattern] of [[undefined,'alta',/Verificá/],['link','vinculacion',/Vinculá/],['reset','recuperacion',/Recuperá/]]){
    await send(recipient,'12345678',purpose)
    const {url,opts}=outgoing.pop(),body=JSON.parse(opts.body)
    assert.equal(url,'https://api.brevo.com/v3/smtp/email')
    assert.equal(opts.method,'POST')
    assert.equal(opts.redirect,'error')
    assert.ok(opts.signal instanceof AbortSignal)
    assert.equal(opts.headers['api-key'],key)
    assert.equal(opts.headers['Content-Type'],'application/json')
    assert.deepEqual(Object.keys(body).sort(),['sender','subject','tags','textContent','to'])
    assert.deepEqual(body.sender,{name:'DaleGo Piloto',email:from})
    assert.deepEqual(body.to,[{email:recipient}])
    assert.deepEqual(body.tags,['dalego-piloto-'+tag])
    assert.match(body.subject,pattern)
    assert.doesNotMatch(body.subject,/12345678/)
    assert.match(body.textContent,/12345678.*10 minutos/)
    assert.ok(!opts.body.includes(key))
  }
  await assert.rejects(send('no es una casilla','12345678'))
  await assert.rejects(send(recipient,'12345678','publicidad'))
  await assert.rejects(send(recipient,'1234'))
  assert.equal(outgoing.length,0)
})

test('Brevo no reintenta ni expone errores, credenciales o PIN ante rechazos y respuestas incompletas',async()=>{
  for(const status of [200,201,401,403,429,500,0]){
    let calls=0
    const send=pilotMail({DALEGO_BREVO_API_KEY:token(),DALEGO_BREVO_FROM:'piloto@example.invalid'},async()=>{
      calls++
      if(!status)throw new DOMException('datos privados','TimeoutError')
      return Response.json({message:'datos privados'},{status})
    })
    await assert.rejects(send('prueba@example.invalid','12345678'),{message:'Correo no disponible.'})
    assert.equal(calls,1)
  }
})

test('Brevo simulado permite alta y recuperación sin invitación, invalida la sesión y admite la clave nueva',async t=>{
  const inbox=[]
  const send=pilotMail({DALEGO_BREVO_API_KEY:token(),DALEGO_BREVO_FROM:'piloto@example.invalid'},async(_,opts)=>{
    inbox.push(JSON.parse(opts.body))
    return Response.json({messageId:'<prueba>'},{status:201})
  })
  const {browser,legal}=await pilot(t,send)
  const client=browser('cliente'),other=browser('cliente')
  const start={role:driver.role,email:'persona@example.invalid',phone:driver.phone}
  await client('/api/pilot/email',start)
  const pin=inbox[0].textContent.match(/\d{8}/)[0]
  await client('/api/register',{...driver,...start,pin,legal})
  const {email,phone}=start,password=token()
  await other('/api/pilot/recovery-email',{email})
  assert.equal(inbox.length,2)
  assert.deepEqual(inbox[1].tags,['dalego-piloto-recuperacion'])
  const recovery={email,pin:inbox[1].textContent.match(/\d{8}/)[0],password}
  await other('/api/pilot/recover-email',recovery)
  await other('/api/pilot/recover-email',recovery,403)
  assert.ok(!(await client('/api/state')).user)
  assert.equal((await other('/api/login',{phone,password})).user.role,driver.role)
})

test('correo desactivado por defecto y verificación simulada ligada al alta, con vencimiento y límite de intentos',async t=>{
  const {browser:offline}=await pilot(t)
  await offline('cliente')('/api/pilot/email',{},403)
  assert.equal(pilotMail({}),null)
  assert.throws(()=>pilotMail({DALEGO_BREVO_FROM:'prueba@example.invalid'}))
  const inbox=[]
  const send=pilotMail({DALEGO_BREVO_API_KEY:token(),DALEGO_BREVO_FROM:'prueba@example.invalid'},async(url,options)=>{
    assert.equal(url,'https://api.brevo.com/v3/smtp/email')
    const letter=JSON.parse(options.body)
    assert.deepEqual(letter.to,[{email:'cliente@example.invalid'}])
    inbox.push(letter.textContent.match(/\d{8}/)[0])
    return Response.json({messageId:'<prueba>'},{status:201})
  })
  const {browser,seed,db,legal}=await pilot(t,send)
  const client=browser('cliente')
  const start={role:'driver',invitation:await seed('driver'),email:'cliente@example.invalid',phone:driver.phone}
  assert.equal((await client('/api/state')).pilotMail,true)
  await client('/api/pilot/email',{...start,invitation:token()},403)
  await client('/api/pilot/email',{...start,email:'no es correo'},400)
  await client('/api/pilot/email',start)
  await client('/api/pilot/email',start,429)
  assert.equal(inbox.length,1)
  const account={...driver,...start,legal,pin:inbox[0]}
  await client('/api/register',{...account,email:'otro@example.invalid'},403)
  await client('/api/register',{...account,phone:provider.phone},403)
  for(let n=0;n<3;n++)await client('/api/register',{...account,pin:'00000000'},403)
  await client('/api/register',account,403)
  assert.equal((await db.get('SELECT attempts FROM pilot_mail')).attempts,5)
  const other={...start,invitation:await seed('driver')}
  await client('/api/pilot/email',other)
  await db.run('UPDATE pilot_mail SET expires_at=?',new Date(0).toISOString())
  await client('/api/register',{...driver,...other,legal,pin:inbox[1]},403)
  const fresh={...start,invitation:await seed('driver')}
  await client('/api/pilot/email',fresh)
  const {user}=await client('/api/register',{...driver,...fresh,legal,pin:inbox[2]})
  assert.equal((await db.get('SELECT email_hash FROM pilot_verified WHERE user_id=?',user.id)).email_hash,hash(start.email))
  assert.ok(!await db.get('SELECT * FROM pilot_mail WHERE token_hash=?',hash(fresh.invitation)))
})
test('el diálogo de alta separa los tres perfiles y solo pide correo si está configurado',()=>{
  for(const tipoApp of ['','cliente','conductor']){
    let out
    const form={addEventListener(){},querySelector(){}}
    const config={modo:'register',tipoApp,esc:String,state:{settings:{},legal:{documents,statements,version:'1',settings_at:'1'}},modal:{querySelector:()=>form},
      money:()=>'',dialog:(title,body)=>{out=title+body}}
    accesoPiloto(config)
    assert.match(out,/Código de invitación/)
    assert.equal(out.includes('name="dni"'),tipoApp==='cliente')
    assert.equal(out.includes('· Administración'),tipoApp==='')
    assert.equal(out.includes('name="email"'),false)
    config.state.pilotMail=true
    accesoPiloto(config)
    assert.match(out,/name="email"/)
    assert.equal(out.includes('name="invitation"'),tipoApp==='')
    assert.match(out,/name="pin"/)
  }
})

test('alta sin invitación exige correo verificado para cada aplicación y preserva la aprobación manual',async t=>{
  const letters=[]
  const {browser,db,legal,acceptance}=await pilot(t,async(email,pin)=>{letters.push({email,pin})})
  const client=browser('cliente'),pro=browser('conductor'),root=browser()
  const start={email:'cliente@example.invalid',phone:driver.phone,role:driver.role}
  await client('/api/pilot/email',{...start,role:'admin'},403)
  await root('/api/pilot/email',{...start,role:'admin'},403)
  await root('/api/register',{...admin,email:start.email,legal,pin:'00000000'},403)
  await pro('/api/pilot/email',start,403)
  assert.equal(letters.length,0)
  assert.deepEqual(await client('/api/pilot/email',start),{sent:true})
  await client('/api/pilot/email',{...start,email:start.email.toUpperCase()},429)
  const account={...driver,...start,legal,pin:letters[0].pin}
  await client('/api/register',{...account,pin:undefined},403)
  await client('/api/register',{...account,phone:provider.phone},403)
  await pro('/api/register',{...account,role:'provider',legal:acceptance},403)
  await client('/api/register',{...account,legal:{...legal,terms:false}},400)
  const {user}=await client('/api/register',account)
  assert.equal(user.role,'driver')
  assert.equal((await client('/api/state')).pilotVerified,true)
  assert.equal((await root('/api/state')).pilotVerified,false)
  await client('/api/register',account,403)
  const prof={role:'provider',email:'prestador@example.invalid',phone:provider.phone}
  await pro('/api/pilot/email',prof)
  const {user:providerUser}=await pro('/api/register',{...provider,...prof,legal:acceptance,pin:letters[1].pin})
  assert.equal(providerUser.role,'provider')
  assert.ok(!(await pro('/api/state')).profile)
  assert.equal((await db.all('SELECT * FROM providers WHERE approved=1')).length,0)
  assert.equal((await db.all('SELECT * FROM pilot_invites')).length,0)
  assert.equal((await db.all('SELECT * FROM pilot_mail')).length,0)
  assert.equal((await db.all("SELECT * FROM users WHERE role='admin'")).length,0)
})

test('sin remitente o ante un envío fallido no se puede activar una cuenta pública',async t=>{
  const start={role:driver.role,email:'falla@example.invalid',phone:driver.phone}
  const offline=await pilot(t)
  await offline.browser('cliente')('/api/register',{...driver,...start,pin:'00000000',legal:offline.legal},403)
  let code
  const {browser,legal}=await pilot(t,async(email,pin)=>{code=pin;throw Error('rechazado')})
  const client=browser('cliente')
  await client('/api/pilot/email',start,503)
  await client('/api/register',{...driver,...start,legal,pin:code},403)
})
