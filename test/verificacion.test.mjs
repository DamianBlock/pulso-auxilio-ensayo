import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {start} from '../src/server.mjs'
import {marcaPreparacion,esquemaPreparado} from '../src/db.mjs'
import {inProcess,requestBody,offer} from './support/http.mjs'
import {foto} from './support/foto.mjs'
import {documentos} from './support/documentos.mjs'
import {ventana,avisarVencimientos,iniciarVerificacion} from '../src/verificacion.mjs'

const base='/api/verificacion'
const password='Contraseña-local-aleatoria-'+randomBytes(12).toString('hex')
const key=()=>randomBytes(32).toString('base64')
test('El relevo de PostgreSQL exige las dos migraciones exactas y la marca del propietario',async()=>{
  const applied=Array.from({length:11},(_,i)=>String(i+1).padStart(3,'0'))
  const tx={dialect:'postgres',get:async()=>({marker:marcaPreparacion()})}
  assert.equal(await esquemaPreparado(tx,applied),true)
  assert.equal(await esquemaPreparado(tx,applied.slice(0,-1)),false)
  assert.equal(await esquemaPreparado({...tx,dialect:'sqlite'},applied),false)
  assert.equal(await esquemaPreparado({...tx,get:async()=>({marker:null})},applied),false)
  assert.equal(await esquemaPreparado({...tx,get:async()=>({marker:'otra versión'})},applied),false)
})
const example={filename:':memory:',url:'',listen:false,verification:true}
const env=()=>({DALEGO_DOCUMENT_KEY:key(),DALEGO_CONTACT_SECRET:key()})
const card=(owner,item)=>({id:owner.id,key:item.key,revision:item.revision})
const approve=(ref,caseRevision=null)=>({...ref,caseRevision,decision:'approved',checked:true})
const send=(key,more={})=>({key,expected:null,caseRevision:null,image:foto,...more})
function browser(app){
  let cookie='',uid
  const api=async(path,body,code=200,account=uid)=>{
    const headers={Host:new URL(app.origin).host,Origin:app.origin,'Content-Type':'application/json',Cookie:cookie}
    if(account)headers['X-DaleGo-Cuenta']=account
    const res=await inProcess(app.server,new URL(path,app.origin),{method:body?'POST':'GET',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)})
    const result=await res.json()
    assert.equal(res.status,code,path+' '+(result.error||''))
    assert.equal(res.headers.get('Cache-Control'),'no-store')
    if(code!==200)assert.deepEqual(Object.keys(result),['error'])
    for(const h of res.headers.getSetCookie())if(h.startsWith('sid='))cookie=h.split(';')[0]
    if(result.user)uid=result.user.id
    return result
  }
  return api
}

test('Separación de entornos, permisos y adjuntos ficticios en la práctica local',async t=>{
  await assert.rejects(start(example),/clave/)
  const app=await start({...example,demo:true})
  t.after(()=>app.close())
  await assert.rejects(iniciarVerificacion(app.db,{simulation:false}),/entorno/)
  const api=browser(app),admin=browser(app)
  await api(base,undefined,401)
  const {user}=await api('/api/demo',{as:'driver'})
  await admin('/api/demo',{as:'admin'})
  await api(base,undefined,409,'otra')
  await api(base+'?uid=otro',undefined,400)
  await api(base,{},405)
  await api(base+'/otro',{},404)
  await api(base+'/contacto',{channel:'email',action:'send',email:'prueba@example.org'},400)
  await admin(base+'/contacto',{channel:'sms',action:'send'},403)
  await admin(base+'/presentar',{},403)
  await admin(base+'/retirar',{},403)
  await api(base+'/ver',{},403)
  await api(base+'/revisar',{},403)
  await api(base+'/presentar',send('dni_frente'),400)
  const sample={key:'dni_frente',expected:null,caseRevision:null,example:true}
  await api(base+'/presentar',{...sample,key:'seguro'},404)
  await api(base+'/presentar',{...sample,id:'ajeno'},400)
  await api(base+'/presentar',{...sample,date:'2021-02-29'},400)
  await api(base+'/presentar',sample)
  await api(base+'/presentar',sample,409)
  const ref=card(user,(await api(base)).items[0])
  await admin(base+'/revisar',approve(ref),409)
  await admin(base+'/ver',{...ref,id:'otra'},404)
  assert.deepEqual(await admin(base+'/ver',ref),{example:true})
  await admin(base+'/revisar',{...approve(ref),checked:false},400)
  await api(base+'/retirar',{key:ref.key,revision:'otra'},409)
  await api(base+'/retirar',{key:ref.key,revision:ref.revision})
  await admin(base+'/revisar',approve(ref),409)
  await admin(base+'/ver',ref,409)
  await api('/api/jobs',{},409)
})

test('Operación aislada con fotos sintéticas, corrección, cotejo, vencimientos y retiro',async t=>{
  const messages=[]
  const app=await start({...example,verificationEnv:env(),contactTransport:async m=>messages.push(m),admin:{phone:'3810000111',password}})
  t.after(()=>app.close())
  const {db}=app
  const admin=browser(app),client=browser(app),pro=browser(app)
  await admin('/api/login',{phone:'3810000111',password})
  const driver=(await client('/api/register',{role:'driver',phone:'3810000112',name:'Cliente',dni:'00000001',password})).user
  const provider=(await pro('/api/register',{role:'provider',phone:'3810000113',name:'Prestador',password})).user
  const zone=(await client('/api/state')).zones[0]
  await client('/api/jobs',requestBody(zone),409)
  const info={zone_id:zone.id,services:['tire'],vehicle_types:['car'],transport:'van',lat:zone.lat,lon:zone.lon,radius_km:12,
    schedule:'De 10 a 18',available:1,documents:documentos}
  assert.equal((await pro(base)).profileRequired,true)
  await pro('/api/profile',info)
  const ficha=async()=>({id:provider.id,approved:1,documents_reviewed:true,review_id:(await pro('/api/state')).profile.documentation.review_id})
  const previous=await ficha()
  await admin('/api/admin/approve',previous,409)
  await client(base+'/presentar',{...send('dni_frente'),example:true},400)
  await client(base+'/presentar',send('dni_frente',{image:'data:image/jpeg;base64,aGVsbG8='}),400)
  await client(base+'/presentar',send('dni_frente',{image:'x'.repeat(690000)}),413)
  await client(base+'/presentar',send('dni_frente'),403,provider.id)
  await client(base+'/presentar',send('dni_frente'))
  const front=card(driver,(await client(base)).items[0])
  await pro(base+'/ver',front,403)
  const stored=async()=>db.get('SELECT ciphertext FROM verification_items WHERE revision=?',front.revision)
  assert.match((await stored()).ciphertext,/^v1\./)
  assert.doesNotMatch(JSON.stringify(await admin(base)),/ciphertext|data:image|code_hash/)
  assert.equal((await admin(base+'/ver',front)).image,foto)
  const reject={...front,decision:'rejected',caseRevision:null,reason:'La foto está borrosa.'}
  await admin(base+'/revisar',{...reject,reason:'no'},400)
  await admin(base+'/revisar',reject)
  assert.equal((await stored()).ciphertext,null)
  await admin(base+'/ver',front,404)
  assert.equal((await client(base)).items[0].reason,reject.reason)
  for(const [api,u] of [[client,driver],[pro,provider]]){
    for(const channel of ['sms','email']){
      const to=channel==='sms'?u.phone:'prueba'+u.role+'@example.org'
      const result=await api(base+'/contacto',{action:'send',channel,...(channel==='email'?{email:to}:{})})
      assert.deepEqual(result,{ok:true})
      const msg=messages.at(-1)
      assert.equal(msg.to,to)
      const wrong=msg.code==='00000000'?'11111111':'00000000'
      await api(base+'/contacto',{action:'verify',channel,code:wrong},400)
      assert.equal((await db.get('SELECT attempts FROM verification_contacts WHERE user_id=? AND channel=?',u.id,channel)).attempts,1)
      await api(base+'/contacto',{action:'verify',channel,code:msg.code})
      await api(base+'/contacto',{action:'verify',channel,code:msg.code},400)
    }
    const {items,caseRevision}=await api(base)
    for(const item of items){
      const body=send(item.key,{caseRevision,expected:item.revision??null})
      if(item.key==='antecedentes')body.date='2097-01-25'
      if(item.fixedDate)await api(base+'/presentar',{...body,date:'2098-01-01'},400)
      await api(base+'/presentar',body)
    }
    const uploaded=await api(base)
    assert.equal(uploaded.ready,false)
    if(u===driver)await admin(base+'/revisar',approve(front),409)
    const selfie=card(u,uploaded.items.find(x=>x.key==='selfie'))
    await admin(base+'/ver',selfie)
    await admin(base+'/revisar',approve(selfie,caseRevision),409)
    for(const item of uploaded.items){
      const ref=card(u,item)
      assert.equal((await admin(base+'/ver',ref)).image,foto)
      await admin(base+'/revisar',approve(ref,caseRevision))
    }
    assert.equal((await api(base)).ready,true)
  }
  await admin('/api/admin/approve',previous,409)
  await admin('/api/admin/approve',await ficha())
  const job=await client('/api/jobs',requestBody(zone))
  assert.ok((await pro('/api/jobs')).jobs.some(x=>x.id===job.id))
  const q=await pro('/api/jobs/'+job.id+'/quotes',offer)
  const raw=await db.get('SELECT documentation FROM providers WHERE id=?',provider.id)
  assert.equal(JSON.parse(raw.documentation).clearance_until,'2097-01-25')
  const pushed=[],push={enabled:true,targets:async()=>[provider.id],notify:async ids=>pushed.push(ids)}
  for(const today of ['2096-12-26','2097-01-10','2097-01-18','2097-01-25','2097-01-26']){
    await avisarVencimientos(db,push,today)
    await avisarVencimientos(db,push,today)
  }
  assert.deepEqual(pushed,Array(5).fill([provider.id]))
  await db.run('UPDATE providers SET documentation=? WHERE id=?',JSON.stringify({...JSON.parse(raw.documentation),clearance_until:'2000-01-01'}),provider.id)
  assert.deepEqual((await pro('/api/jobs')).jobs,[])
  await client('/api/jobs/'+job.id+'/accept',{quote_id:q.id,payment:'cash'},409)
  const doc=(await client(base)).items[0]
  await client(base+'/retirar',{key:doc.key,revision:doc.revision})
  const state=await client(base)
  assert.equal(state.ready,false)
  assert.equal(state.items[2].status,'pending')
  await client('/api/jobs',requestBody(zone),409)
  const history=await db.all('SELECT * FROM audit')
  assert.ok(history.some(x=>x.action==='documento.rejected'))
  assert.doesNotMatch(JSON.stringify(history),/data:image|borrosa|example.org|ciphertext/)
})

test('Tramos de alerta inclusive hoy y vencido, cambio de año y días intermedios',()=>{
  const target='2028-03-01'
  for(const [days,limit] of [[31,undefined],[30,30],[16,30],[15,15],[8,15],[7,7],[1,7],[0,0],[-1,-1]]){
    const today=new Date(Date.parse(target)-days*86400000).toISOString().slice(0,10)
    assert.equal(ventana(target,today).alert,limit)
    assert.equal(ventana(target,today).days,days)
  }
})

test('La ruta Documentación de la práctica carga los tres perfiles con su propia sesión HTTP',async t=>{
  const app=await start({...example,demo:true})
  t.after(()=>app.close())
  const block=()=>({addEventListener(){},querySelector(){return null},innerHTML:''})
  const main=block(),head=block(),modal=block()
  const nodes={'#main':main,'#head':head,'#modal':modal}
  const location={pathname:'/',hash:'#documentacion'}
  let api
  const calls=[]
  const fetch=async(path,{headers})=>{
    calls.push([path,headers['X-DaleGo-Cuenta']])
    return Response.json(await api(path,undefined,200,headers['X-DaleGo-Cuenta']??null))
  }
  const document={...block(),body:{},querySelector:s=>nodes[s]}
  const window={...block(),location}
  for(const [name,value] of Object.entries({location,window,document,navigator:{},fetch,setInterval:()=>{}})){
    const prev=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true})
    t.after(()=>{if(prev)Object.defineProperty(globalThis,name,prev);else delete globalThis[name]})
  }
  for(const [as,content] of [['driver',/DNI · dorso/],['provider',/Constancia de CUIT/],['admin',/Revisión documental/]]){
    api=browser(app)
    const {user}=await api('/api/demo',{as})
    main.innerHTML=''
    calls.length=0
    await import('../public/app.js?verificacion-integrada='+as)
    for(let n=0;!main.innerHTML&&n<80;n++)await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(calls,[['/api/state',undefined],[base,user.id]])
    assert.match(head.innerHTML,/href="#documentacion"/)
    assert.match(main.innerHTML,content)
    assert.doesNotMatch(main.innerHTML,/type="file"/)
  }
})
