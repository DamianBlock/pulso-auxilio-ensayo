import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,requestBody,createJob,offer} from './support/http.mjs'
import {documentos} from './support/documentos.mjs'
import {campoDni,documentosDemo,solicitudDocumentos,leerDocumentos} from '../public/identidad.js'
import {command,panel} from '../public/panels.js'

const cuenta={role:'driver',name:'Cliente de prueba',phone:'381 555 1289',password:'Prueba-local-1234'}
const profile='/api/profile'
const approve='/api/admin/approve'

test('alta de cliente exige DNI y conserva una huella sin devolverla al navegador',async t=>{
  const {session,db}=await fixture(t,false)
  const driver=await session()
  for(const dni of [undefined,null,12345678,'abcdefg','00000000','123.456','123456789','123456']){
    await driver.denied('/api/register',{...cuenta,dni},[400])
  }
  const {user}=await driver.api('/api/register',{...cuenta,dni:documentos.dni})
  const state=await driver.api('/api/state')
  assert.equal(state.needs_dni,false)
  assert.doesNotMatch(JSON.stringify([user,state]),/dni_hash|00000001/)
  const {dni_hash}=await db.get('SELECT dni_hash FROM users WHERE id=?',user.id)
  assert.match(dni_hash,/^[a-f0-9]{32}:[a-f0-9]{64}$/)
})

test('cuentas anteriores declaran el DNI en el primer pedido válido sin filtrar el dato ni romper reintentos',async t=>{
  const {session,db}=await fixture(t)
  const customer=await session('driver')
  await db.run('UPDATE users SET dni_hash=NULL WHERE id=?',customer.user.id)
  const current=()=>customer.api('/api/state')
  const {zones,needs_dni}=await current()
  assert.equal(needs_dni,true)
  const body=requestBody(zones[0],{request_id:randomUUID()})
  await customer.denied('/api/jobs',body,[400])
  await customer.denied('/api/jobs',{...body,dni:documentos.dni,address:''},[400])
  assert.equal((await current()).needs_dni,true)
  const created=await customer.api('/api/jobs',{...body,dni:documentos.dni})
  assert.equal((await current()).needs_dni,false)
  assert.deepEqual(await customer.api('/api/jobs',body),created)
  const provider=await session('provider')
  const result=await provider.api('/api/jobs/'+created.id)
  assert.doesNotMatch(JSON.stringify(result),/dni_hash|"dni"|00000001/)
})

test('la ficha profesional requiere documentos vigentes y cotejo. Renovar inhabilita hasta nueva revisión',async t=>{
  const {session,db}=await fixture(t)
  const admin=await session('admin'), p=await session(), client=await session('driver')
  const {user}=await p.api('/api/register',{...cuenta,role:'provider'})
  const {zones:[z]}=await p.api('/api/state')
  const info={zone_id:z.id,lat:z.lat,lon:z.lon,services:['battery'],transport:'van',vehicle_types:['car'],
    radius_km:12,available:1,schedule:'9 a 17',bio:'Ficha ficticia'}
  await client.denied(profile,{...info,documents:documentos},[403])
  await p.denied(profile,info,[400])
  await p.denied(profile,{...info,documentation:{valid:true},documents:{example:true}},[400])
  for(const missing of Object.keys(documentos)){
    await p.denied(profile,{...info,documents:{...documentos,[missing]:undefined}},[400])
  }
  for(const invalid of [{dni:'-1'},{patente:'AB'},{seguro_hasta:'2098-02-30'},
    {licencia_hasta:'2000-01-01'},{seguro_hasta:'2001-09-11'},{foto:'archivo'}]){
    await p.denied(profile,{...info,documents:{...documentos,...invalid}},[400])
  }
  const result=await p.api(profile,{...info,documents:documentos,approved:1})
  assert.equal(result.approved,0)
  const payload={id:user.id,approved:1,documents_reviewed:true}
  await p.denied(approve,payload,[403])
  await admin.denied(approve,{...payload,documents_reviewed:false},[409])
  const view=(await admin.api('/api/admin')).providers.find(pro=>pro.id===user.id)
  assert.equal(view.documentation.valid,true)
  assert.equal(view.documentation.seguro_hasta,documentos.seguro_hasta)
  const raw=await db.get('SELECT documentation FROM providers WHERE id=?',user.id)
  assert.ok(JSON.parse(raw.documentation).fingerprint)
  const state=await p.api('/api/state')
  assert.doesNotMatch(JSON.stringify([view,state]),/fingerprint|PRUEBA-|ZZ000ZZ|00000001/)
  assert.doesNotMatch(raw.documentation,/PRUEBA-|ZZ000ZZ|00000001/)
  await admin.api(approve,payload)
  assert.equal((await p.api(profile,{...info,available:0})).approved,1)
  await p.denied(profile,{...info,transport:'moto'},[400])
  assert.equal((await p.api(profile,{...info,documents:documentos})).approved,0)
})

test('vencimiento posterior impide aprobar, recibir y contratar nuevas ofertas',async t=>{
  const {session,db}=await fixture(t)
  const admin=await session('admin'), p=await session('provider'), customer=await session('driver')
  const path=await createJob(customer)
  const offerId=(await p.api(path+'/quotes',offer)).id
  const old=JSON.parse((await db.get('SELECT documentation FROM providers WHERE id=?',p.user.id)).documentation)
  await db.run('UPDATE providers SET documentation=? WHERE id=?',JSON.stringify({...old,licencia_hasta:'2000-01-01'}),p.user.id)
  await admin.denied(approve,{id:p.user.id,approved:1,documents_reviewed:true},[409])
  assert.equal((await p.api('/api/state')).profile.documentation.valid,false)
  assert.equal((await p.api('/api/jobs')).jobs.length,0)
  assert.equal((await customer.api(path)).quotes[0].can_accept,0)
  await customer.denied(path+'/accept',{quote_id:offerId,payment:'cash'},[409])
  assert.equal((await customer.api(path)).contract,null)
})

test('la interfaz separa el ensayo público del registro local y no envía fotos',async()=>{
  assert.match(campoDni(),/name="dni"[^>]+required/)
  assert.match(campoDni(true),/<select name="dni" required>/)
  assert.doesNotMatch(campoDni(true),/<input/)
  assert.match(documentosDemo(),/data-act="docs-provider"/)
  const trial=solicitudDocumentos(null,true)
  assert.equal((trial.match(/type="checkbox" required/g)||[]).length,4)
  assert.doesNotMatch(trial,/type="file"|name="doc_/)
  const demo=new FormData()
  demo.set('example_dni','1')
  assert.throws(()=>leerDocumentos(demo,true),/cuatro documentos/)
  for(const k of ['licencia','cedula','seguro'])demo.set('example_'+k,'1')
  assert.deepEqual(leerDocumentos(demo,true),{documents:{example:true}})
  const html=solicitudDocumentos(null,false)
  const form=new FormData()
  for(const [key,value] of Object.entries(documentos)){
    assert.ok(html.includes('name="doc_'+key+'"'))
    form.append('doc_'+key,value)
  }
  form.append('foto',new Blob(['imagen ficticia']))
  assert.deepEqual(leerDocumentos(form,false),{documents:documentos})
  const ctx={tab:'providers',state:{user:{role:'admin'},zones:[],services:{}},money:String,
    api:async()=>({providers:[{name:'Prueba',id:'test',approved:0,services:[],documentation:{valid:true,submitted:true}}],exemptions:[]})}
  assert.match(await panel(ctx),/name="documents_reviewed" required/)
  const checked=new FormData()
  checked.set('approved','1')
  checked.set('documents_reviewed','on')
  assert.equal(command(ctx,'approve','test',checked)[1].documents_reviewed,true)
})
