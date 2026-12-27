import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { documentos } from './support/documentos.mjs'
import { fixture, requestBody, offer, createJob, contractJob } from './support/http.mjs'
import { newRequest, requestPayload, requestHints } from '../public/app.js'
import { detail, vehicleLabel } from '../public/detail.js'

const moto = { service:'maintenance', vehicle_type:'moto', vehicle:'Honda Wave 110', description:'Cambio de aceite y filtro' }
const car = { service:'maintenance', vehicle_type:'car', vehicle:'Fiat Palio 2014', description:'Cambio de aceite y filtros' }
const approve = (admin,provider) => admin.api('/api/admin/approve',{id:provider.user.id,approved:1,documents_reviewed:true})
async function complete(provider,path) {
  for (const status of ['en_route','arrived','working','completed']) await provider.api(path+'/status',{status})
}

test('un técnico que llega en moto puede completar un service de auto a domicilio',async t=>{
  const {session}=await fixture(t)
  const d=await session('driver'), p=await session('second'), a=await session('admin')
  const {profile}=await p.api('/api/state')
  const revised=await p.api('/api/profile',{...profile,services:['maintenance'],vehicle_types:['car'],transport:'moto'})
  assert.equal(revised.approved,0)
  await approve(a,p)
  const path=await createJob(d,car)
  const other=await createJob(d,moto)
  await p.denied(other+'/quotes',offer,[404])
  const contract=await contractJob(d,p,path,'cash',{...offer,materials:1200000,note:'Llevo aceite y filtro en la moto'})
  const assigned=await p.api(path)
  assert.equal(assigned.job.vehicle_type,'car')
  assert.equal(assigned.quotes[0].transport,'moto')
  assert.ok(assigned.job.address)
  assert.equal(assigned.job.counterparty_phone,d.user.phone)
  assert.deepEqual([contract.total,contract.base,contract.commission],[6200000,3500000,350000])
  await complete(p,path)
  assert.equal((await d.api(path)).job.status,'completed')
  assert.equal((await p.api('/api/account')).balance,350000)
})

test('el vehículo atendido filtra lista, detalle, cotización y canal personal independientemente de la movilidad',async t=>{
  const {session}=await fixture(t)
  const d=await session('driver'), p=await session('second'), a=await session('admin')
  const {profile,zones}=await p.api('/api/state')
  assert.equal(profile.transport,'moto')
  const bike=await createJob(d,moto), auto=await createJob(d,car), tow=await createJob(d,{...moto,service:'tow',
    destination_address:'Taller ficticio',destination_lat:zones[0].lat-0.02,destination_lon:zones[0].lon})
  const paths=async client=>(await client.api('/api/jobs')).jobs.map(j=>'/api/jobs/'+j.id).sort()
  assert.deepEqual(await paths(p),[bike,auto].sort())
  const summary=(await p.api(bike)).job
  assert.equal(summary.vehicle_type,'moto')
  for(const k of ['address','lat','lon','driver_id','counterparty_phone']) assert.ok(!(k in summary))
  await p.denied(tow,undefined,[404])
  await p.denied(tow+'/quotes',offer,[404])
  const van=await session('provider')
  assert.ok((await paths(van)).includes(tow))
  await p.api(auto+'/quotes',offer)
  assert.equal((await d.api(auto)).quotes[0].transport,'moto')

  const changed=await p.api('/api/profile',{...profile,vehicle_types:['moto']})
  assert.equal(changed.approved,0)
  await p.denied(bike,undefined,[403])
  await approve(a,p)
  assert.deepEqual(await paths(p),[bike])
  await p.denied(auto,undefined,[404])
  await p.denied(auto+'/quotes',offer,[404])
  await d.denied(auto+'/accept',{quote_id:(await d.api(auto)).quotes[0].id,payment:'cash'},[409])
  await p.api('/api/exemptions',{phone:d.user.phone,evidence:'Vínculo previo registrado'})
  await a.api('/api/admin/exemption',{id:(await a.api('/api/admin')).exemptions[0].id,approved:1})
  const personal=requestBody(zones[0],{...moto,personal_provider_id:p.user.id})
  await d.denied('/api/jobs',{...personal,...car},[409])
  const path='/api/jobs/'+(await d.api('/api/jobs',personal)).id
  await van.denied(path,undefined,[404])
  const c=await contractJob(d,p,path)
  assert.equal(c.commission,0)
  assert.equal(c.terms.exemption_reason,'personal')
})

test('validación de ficha, compatibilidad anterior y pausa sin perder la modalidad aprobada',async t=>{
  const {session}=await fixture(t)
  const p=await session('second'), fresh=await session()
  const {profile}=await p.api('/api/state')
  const {vehicle_types,transport,...legacy}=profile
  for(const patch of [{vehicle_types:[]},{vehicle_types:['van']},{vehicle_types:['car',null]},
    {vehicle_types:'moto'},{transport:'bici'},{transport:'unspecified'},{transport:['car']},{services:['tow','maintenance']}]){
    await p.denied('/api/profile',{...profile,...patch},[400])
  }
  await p.api('/api/profile',{...legacy,available:0})
  const paused=(await p.api('/api/state')).profile
  assert.equal(paused.approved,1)
  assert.equal(paused.transport,transport)
  assert.deepEqual(paused.vehicle_types,vehicle_types)
  await fresh.api('/api/register',{role:'provider',name:'Prestador de prueba',phone:'381 555-1249',password:'Texto-para-pruebas-24'})
  for(const patch of [{},{transport},{vehicle_types}]) await fresh.denied('/api/profile',{...legacy,...patch},[400])
  await fresh.api('/api/profile',{...legacy,services:['tire'],documents:documentos})
  const old=(await fresh.api('/api/state')).profile
  assert.deepEqual(old.vehicle_types,['car'])
  assert.equal(old.transport,'unspecified')
  await fresh.denied('/api/profile',{...old,vehicle_types:['moto']},[400])
  await fresh.denied('/api/profile',{...old,services:['maintenance']},[400])
  assert.equal((await fresh.api('/api/profile',{...profile,vehicle_types:['moto'],documents:{...documentos,patente:'Z000ZZZ'}})).approved,0)
})

test('la movilidad se toma de la ficha, se revalida al aceptar y queda en el presupuesto histórico',async t=>{
  const {session}=await fixture(t)
  const d=await session('driver'), p=await session('second'), a=await session('admin')
  const {profile}=await p.api('/api/state')
  const path=await createJob(d,car)
  const {id}=await p.api(path+'/quotes',{...offer,transport:'van'})
  assert.equal((await d.api(path)).quotes[0].transport,'moto')
  assert.equal((await p.api('/api/profile',{...profile,transport:'van',documents:documentos})).approved,0)
  await approve(a,p)
  await d.denied(path+'/accept',{quote_id:id,payment:'cash'},[409])
  const expired=await d.api(path)
  assert.equal(expired.contract,null)
  assert.equal(expired.quotes[0].can_accept,0)
  const html=detail({state:await d.api('/api/state'),esc:String,money:String,date:String,status:String},expired)
  assert.match(html,/ya no está disponible/)
  assert.doesNotMatch(html,/data-op="accept"|Menor precio|Menor demora estimada/)
  const current=await createJob(d,moto)
  const c=await contractJob(d,p,current)
  await p.denied('/api/profile',profile,[409])
  await p.denied('/api/profile',{...profile,transport:'van',vehicle_types:['car']},[409])
  await complete(p,current)
  await p.api('/api/profile',{...profile,documents:{...documentos,patente:'Z000ZZZ'}})
  const history=await d.api(current)
  assert.deepEqual(history.contract,c)
  assert.equal(history.quotes[0].transport,'van')
  assert.equal(history.job.vehicle_type,'moto')
})

test('service exige tipo válido y el cambio de tipo renueva la clave del formulario',async t=>{
  const {session}=await fixture(t)
  const d=await session('driver')
  const state=await d.api('/api/state'), zone=state.zones[0]
  const data=requestBody(zone,{...moto,request_id:randomUUID()})
  for(const vehicle_type of [undefined,null,[],'unspecified','van','__proto__']){
    await d.denied('/api/jobs',{...data,vehicle_type},[400])
  }
  const first=await d.api('/api/jobs',data)
  assert.deepEqual(await d.api('/api/jobs',data),first)
  await d.denied('/api/jobs',{...data,vehicle_type:'car'},[409])
  const draft=Object.assign(newRequest('maintenance',zone.id),data)
  const key=requestPayload(draft,zone).request_id
  assert.equal(key,requestPayload(draft,zone).request_id)
  draft.vehicle_type='car'
  assert.notEqual(key,requestPayload(draft,zone).request_id)
  assert.match(requestHints('maintenance','moto').description,/cadena/)
  assert.doesNotMatch(requestHints('maintenance','car').description,/cadena/)
  assert.equal(vehicleLabel(state,moto),'Moto · Honda Wave 110')
  const old=await createJob(d)
  assert.equal(vehicleLabel(state,(await d.api(old)).job),'Fiat Palio 2014')
})

for (const [as,transport,total,base,commission] of [
  ['second','moto',3500000,2000000,200000],['provider','van',3400000,1900000,190000]
]) {
  test('service de moto con llegada en '+transport+' excluye aceite y filtro, y conserva el pedido de auto',async t=>{
    const {session}=await fixture(t,true,true)
    const guest=await session(), d=await session('driver'), p=await session(as), a=await session('admin')
    const state=await guest.api('/api/state')
    assert.ok(state.example_moto_job_id && state.example_moto_job_id!==state.example_job_id)
    const path='/api/jobs/'+state.example_moto_job_id
    await guest.denied(path,undefined,[401])
    const data=await d.api(path)
    assert.equal(data.job.vehicle_type,'moto')
    assert.equal(data.job.service,'maintenance')
    assert.equal(data.quotes.length,2)
    const html=async()=>detail({state:await d.api('/api/state'),esc:String,money:String,date:String,status:String},await d.api(path))
    assert.match(await html(),/Llega en moto/i)
    const q=data.quotes.find(q=>q.provider_id===p.user.id)
    assert.equal(q.can_accept,1)
    assert.equal(q.transport,transport)
    assert.equal(q.parts,300000)
    assert.equal(q.materials,1200000)
    await d.api(path+'/accept',{quote_id:q.id,payment:'cash'})
    const {contract}=await d.api(path)
    assert.deepEqual([contract.total,contract.base,contract.commission],[total,base,commission])
    assert.equal((await p.api('/api/account')).balance,0)
    await complete(p,path)
    assert.match(await html(),/Movilidad declarada/)
    const {metrics}=await a.api('/api/admin')
    assert.deepEqual([metrics.open,metrics.completed,metrics.volume,metrics.commission],[1,1,total,commission])
    assert.equal((await d.api('/api/jobs/'+state.example_job_id)).job.status,'open')
    assert.equal((await p.api('/api/account')).balance,commission)
    await a.api('/api/admin/payment',{provider_id:p.user.id,amount:commission,note:'Práctica local'})
    assert.equal((await p.api('/api/account')).balance,0)
  })
}
