import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {openDb} from '../src/db.mjs'
import {createContacts} from '../src/contactos.mjs'

const driver={id:'cliente',role:'driver',phone:'+5493810000001'}
const provider={id:'prestador',role:'provider',phone:'+5493810000002'}
const email='cliente@example.invalid'
const send=channel=>({action:'send',channel})
const verify=(channel,code)=>({action:'verify',channel,code})
const wrong=code=>code==='00000000'?'11111111':'00000000'
const earlier=seconds=>new Date(Date.now()-seconds*1000).toISOString()
const env={DALEGO_CONTACT_SECRET:randomBytes(32).toString('base64')}

async function fixture(t){
  const db=await openDb({filename:':memory:',url:''})
  t.after(()=>db.close())
  for(const u of [driver,provider]){
    await db.run('INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES (?,?,?,?,?,?)',
      u.id,u.role,'Prueba',u.phone,'!',new Date().toISOString())
  }
  const request=(api,body,user=driver,method='POST')=>db.transaction(tx=>api.handle({db:tx,user,method,body}))
  const record=()=>db.get('SELECT * FROM verification_contacts WHERE user_id=?',driver.id)
  return {db,request,record}
}

test('Contactos · el piloto aísla cada canal, no admite destinos ni entregas y conserva las confirmaciones',async t=>{
  const {db,request,record}=await fixture(t)
  let calls=0
  const pilot=createContacts({simulation:true,env,transport:()=>{calls++}})
  const real=createContacts({simulation:false,env})
  const sendMail=send('email')
  await assert.rejects(request(pilot,sendMail,null),{status:401})
  await assert.rejects(request(pilot,sendMail,{...driver,role:'admin'}),{status:403})
  await assert.rejects(request(pilot,sendMail,driver,'GET'),{status:405})
  for(const bad of [null,[],{...sendMail,email},{...sendMail,user_id:provider.id},
    {...send('sms'),phone:provider.phone},send('otro'),verify('sms',12345678),verify('sms','1234')]){
    await assert.rejects(request(pilot,bad),{status:400})
  }
  const {exampleCode}=await request(pilot,sendMail)
  assert.match(exampleCode,/^\d{8}$/)
  assert.equal((await request(pilot,verify('email',exampleCode),provider)).status,400)
  assert.equal((await request(pilot,verify('sms',exampleCode))).status,400)
  assert.equal((await request(real,verify('email',exampleCode))).status,400)
  assert.deepEqual(await request(pilot,verify('email',exampleCode)),{ok:true})
  assert.equal((await record()).code_hash,null)
  assert.equal((await request(pilot,verify('email',exampleCode))).status,400)
  await assert.rejects(request(pilot,sendMail),{status:409})
  const sms=await request(pilot,send('sms'))
  assert.deepEqual(await request(pilot,verify('sms',sms.exampleCode)),{ok:true})
  assert.deepEqual(await createContacts({simulation:true}).status(db,driver),{sms:true,email:true})
  assert.deepEqual(await real.status(db,driver),{sms:false,email:false})
  assert.equal(calls,0)
})

test('Contactos · los rechazos consumen intentos, hay límites de reenvío y vencimiento',async t=>{
  const {db,request,record}=await fixture(t)
  const api=createContacts({simulation:true})
  const {exampleCode}=await request(api,send('sms'))
  await assert.rejects(request(api,send('sms')),{status:429})
  for(let i=0;i<5;i++){
    assert.equal((await request(api,verify('sms',wrong(exampleCode)))).status,400)
  }
  assert.equal((await record()).attempts,5)
  assert.equal((await record()).code_hash,null)
  assert.equal((await request(api,verify('sms',exampleCode))).status,400)
  await db.run('UPDATE verification_contacts SET sent_at=?',earlier(65))
  const next=await request(api,send('sms'))
  assert.equal((await record()).attempts,0)
  assert.equal((await record()).sends,2)
  await db.run('UPDATE verification_contacts SET sent_at=?,sends=5',earlier(601))
  assert.equal((await request(api,verify('sms',next.exampleCode))).status,400)
  await assert.rejects(request(api,send('sms')),{status:429})
  await db.run('UPDATE verification_contacts SET sent_at=?,window_start=?',earlier(3605),earlier(3650))
  await request(api,send('sms'))
  assert.equal((await record()).sends,1)
  assert.deepEqual(await api.status(db,driver),{sms:false,email:false})
})

test('Contactos · la entrega privada es posterior al commit y no devuelve códigos ni acepta cambios de destino',async t=>{
  const {db,request,record}=await fixture(t)
  const messages=[]
  const api=createContacts({simulation:false,env,transport:async msg=>messages.push(msg)})
  for(const invalid of [undefined,'a@b','a..a@example.com','<prueba>@mail.org','ana@test.co\nbcc:otra','a@-example.org']){
    await assert.rejects(request(api,{...send('email'),email:invalid}),{status:400})
  }
  const start=await request(api,{...send('email'),email:email.toUpperCase()})
  assert.equal(messages.length,0)
  assert.deepEqual(await start.deliver(),{ok:true})
  const [mail]=messages
  assert.equal(mail.to,email)
  assert.equal(mail.channel,'email')
  assert.equal(mail.expiresInSeconds,600)
  assert.match(mail.code,/^\d{8}$/)
  const row=await record()
  assert.match(row.code_hash,/^[a-f0-9]{64}$/)
  assert.match(row.target_hash,/^[a-f0-9]{64}$/)
  assert(!Object.values(row).includes(mail.code))
  assert(!JSON.stringify(row).includes(email))
  await assert.rejects(request(api,{...send('email'),email},provider),{status:429})
  assert.deepEqual(await request(api,verify('email',mail.code)),{ok:true})
  await assert.rejects(request(api,{...send('email'),email:'otro@example.invalid'}),{status:409})
  await assert.rejects(request(api,{...send('sms'),phone:provider.phone}),{status:400})
  assert.deepEqual(await (await request(api,send('sms'))).deliver(),{ok:true})
  assert.equal(messages[1].to,driver.phone)
  const confirmation=verify('sms',messages[1].code)
  const changed={...driver,phone:provider.phone}
  assert.equal((await request(api,confirmation,changed)).status,400)
  assert.deepEqual(await request(api,confirmation),{ok:true})
  assert.deepEqual(await api.status(db,driver),{sms:true,email:true})
  assert.deepEqual(await api.status(db,changed),{sms:false,email:true})
  assert.deepEqual(await api.status(db,provider),{sms:false,email:false})
})

test('Contactos · si falta transporte seguro, no hay simulación ni filtración de errores',async t=>{
  const {db,request,record}=await fixture(t)
  for(const config of [{},env,{...env,DALEGO_CONTACT_URL:'http://contactos.invalid',DALEGO_CONTACT_TOKEN:'x'.repeat(32)}]){
    const api=createContacts({simulation:false,env:config})
    assert.equal((await request(api,send('sms'))).status,503)
    assert.equal(await record(),undefined)
  }
  const api=createContacts({simulation:false,env,transport:async msg=>{throw new Error('privado '+msg.code)}})
  const failure=await (await request(api,send('sms'),provider)).deliver()
  assert.equal(failure.status,503)
  assert.doesNotMatch(failure.error,/privado|\d{8}/)
  assert.deepEqual(await api.status(db,provider),{sms:false,email:false})
})
