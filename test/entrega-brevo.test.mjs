import test from 'node:test'
import assert from 'node:assert/strict'
import {entregaBrevo} from '../src/entrega-brevo.mjs'

const env={DALEGO_CONTACT_PROVIDER:'brevo',DALEGO_BREVO_API_KEY:'solo-prueba-para-fetch-simulado',
  DALEGO_BREVO_FROM:'prueba@example.invalid',DALEGO_BREVO_SMS_ENABLED:'1',DALEGO_BREVO_SMS_SENDER:'DaleGo'}
const mail={channel:'email',code:'01234567',to:'persona@example.invalid',expiresInSeconds:600}
const sms={...mail,channel:'sms',to:'+5493810000001'}
const declined={message:'El envío del código no está disponible.'}

test('Brevo · se elige expresamente y permite habilitar cada canal por separado',async()=>{
  const requests=[]
  const mock=async(...args)=>{requests.push(args);return Response.json({messageId:'1234'},{status:201})}
  for(const options of [{DALEGO_CONTACT_PROVIDER:''},{DALEGO_CONTACT_PROVIDER:'webhook'},
    {DALEGO_BREVO_API_KEY:''},{DALEGO_BREVO_API_KEY:'demasiado-corta'},
    {DALEGO_BREVO_API_KEY:env.DALEGO_BREVO_API_KEY+'\r\n'},
    {DALEGO_BREVO_FROM:'error',DALEGO_BREVO_SMS_ENABLED:'0'}]){
    assert.equal(entregaBrevo({...env,...options},mock),null)
  }
  for(const options of [{DALEGO_BREVO_SMS_ENABLED:undefined},{DALEGO_BREVO_SMS_ENABLED:'true'},
    {DALEGO_BREVO_SMS_SENDER:'nombre-demasiado-largo'},{DALEGO_BREVO_SMS_SENDER:''}]){
    const send=entregaBrevo({...env,...options},mock)
    assert.equal(send.supports('sms'),false)
    assert.equal(send.supports('email'),true)
    await assert.rejects(send(sms),declined)
  }
  const textOnly=entregaBrevo({...env,DALEGO_BREVO_FROM:undefined},mock)
  assert.equal(textOnly.supports('email'),false)
  assert.equal(textOnly.supports('sms'),true)
  assert.equal(textOnly.supports('otro'),false)
  await assert.rejects(textOnly(mail),declined)
  assert.equal(requests.length,0)
})

test('Brevo · usa las API transaccionales y conserva el cero inicial sin revelar el código en el asunto',async()=>{
  const requests=[]
  const send=entregaBrevo(env,async(url,options)=>{
    requests.push({url,...options,payload:JSON.parse(options.body)})
    const sms=url.endsWith('/transactionalSMS/send')
    return Response.json({messageId:sms?1511882900100020:'correo-de-prueba'},{status:201})
  })
  assert.equal(await send({...mail,extra:'información privada'}),undefined)
  assert.equal(await send({...sms,extra:'información privada'}),undefined)
  const [a,b]=requests
  assert.equal(a.url,'https://api.brevo.com/v3/smtp/email')
  assert.deepEqual(a.payload.to,[{email:mail.to}])
  assert.deepEqual(a.payload.sender,{email:env.DALEGO_BREVO_FROM,name:'DaleGo'})
  assert.ok(!a.payload.subject.includes(mail.code))
  assert.equal(b.url,'https://api.brevo.com/v3/transactionalSMS/send')
  assert.equal(b.payload.sender,'DaleGo')
  assert.equal(b.payload.recipient,'5493810000001')
  assert.equal(b.payload.type,'transactional')
  assert.equal(b.payload.unicodeEnabled,false)
  assert.match(b.payload.content,/^[ -~]{1,160}$/)
  for(const req of requests){
    assert.equal(req.method,'POST')
    assert.equal(req.redirect,'error')
    assert.ok(req.signal instanceof AbortSignal)
    assert.equal(req.headers['api-key'],env.DALEGO_BREVO_API_KEY)
    assert.equal(req.headers['Content-Type'],'application/json')
    assert.match(req.body,/01234567.*10 minutos/)
    assert.doesNotMatch(req.body,/información privada|solo-prueba-para-fetch-simulado|webUrl/)
  }
})

test('Brevo · rechaza entradas incorrectas antes de realizar una solicitud',async()=>{
  let calls=0
  const send=entregaBrevo(env,async()=>{calls++})
  for(const options of [{code:12345678},{code:'9999999'},{expiresInSeconds:0},{channel:'otro'},
    {to:'correo@ejemplo.com\nBcc:otro@ejemplo.org'},{to:'correo@dominio..com'},
    {channel:'sms',to:'3810000001'},{channel:'sms',to:'+34600000000'}]){
    await assert.rejects(send({...mail,...options}),declined)
  }
  assert.equal(calls,0)
})

test('Brevo · exige confirmación de recepción y no expone ni reintenta errores',async()=>{
  for(const request of [
    async()=>Response.json({messageId:'1'},{status:200}),
    async()=>Response.json({messageId:''},{status:201}),
    async()=>Response.json({code:'error privado'},{status:403}),
    async()=>new Response('respuesta no válida',{status:201}),
    async()=>{throw Error(JSON.stringify({env,mail}))}
  ]){
    let calls=0
    const send=entregaBrevo(env,async()=>{calls++;return request()})
    for(const channel of [mail,sms])await assert.rejects(send(channel),declined)
    assert.equal(calls,2)
  }
})
