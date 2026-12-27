import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fixture, requestBody, offer } from './support/http.mjs'

const jobs = '/api/jobs'
async function run(t) {
  const {session}=await fixture(t)
  const driver=await session('driver'), van=await session('provider'), crane=await session('crane')
  const {zones}=await driver.api('/api/state')
  const z=zones[0]
  const body=requestBody(z,{
    service:'tow', vehicle_type:'moto', vehicle:'Moto 110 de ejemplo', description:'Necesito remolque',
    destination_address:'Destino privado de prueba', destination_lat:z.lat-0.02, destination_lon:z.lon, route_m:3000,
    request_id:randomUUID()
  })
  return {session,driver,van,crane,body,zones}
}

function assertPrivate(row) {
  for(const key of ['address','lat','lon','destination_address','destination_lat','destination_lon','route_m',
    'driver_id','counterparty_phone']){
    assert.ok(!Object.hasOwn(row,key),key)
  }
  assert.equal(row.tow_km,3)
  assert.equal(row.tow_estimated,false)
}

test('grúa valida los dos puntos y el recorrido sin pedir destino para batería',async t=>{
  const {driver,van,body}=await run(t)
  const {destination_lat,destination_lon,destination_address,route_m,...onePoint}=body
  await driver.denied(jobs,onePoint,[400])
  await van.denied(jobs,body,[403])
  for(const bad of [
    {destination_lat:undefined},{destination_lon:null},{destination_address:' '},{destination_lat:91},
    {destination_lon:-181},{destination_address:'x'.repeat(201)},{destination_lat:body.lat},
    {destination_lat:body.lat+0.00001},{destination_lat:body.lat+8,route_m:undefined},
    {route_m:'3000'},{route_m:2000},{route_m:500001},{route_m:3000.5},{route_m:30000},
    {service:'battery'},{service:'maintenance',route_m:null}
  ])await driver.denied(jobs,{...body,...bad},[400])
  assert.deepEqual((await driver.api(jobs)).jobs,[])
  const {id}=await driver.api(jobs,{...onePoint,service:'battery'})
  const {job}=await driver.api(jobs+'/'+id)
  assert.ok(!('tow_km' in job)&&!('destination_address' in job))
})

test('la clave del pedido conserva el itinerario y distingue la ruta de la distancia directa',async t=>{
  const {driver,van,body}=await run(t)
  const first=await driver.api(jobs,body)
  assert.deepEqual(await driver.api(jobs,body),first)
  for(const change of [{destination_address:'Otro taller'}, {destination_lon:body.lon+0.001},
    {destination_lat:body.lat-0.019}, {route_m:3100},{route_m:undefined}]){
    await driver.denied(jobs,{...body,...change},[409])
  }
  const {id}=await driver.api(jobs,{...body,request_id:randomUUID(),route_m:undefined})
  const owner=(await driver.api(jobs+'/'+id)).job
  assert.equal(owner.route_m,null)
  assert.equal(owner.tow_estimated,true)
  assert.equal(owner.tow_km,2.22)
  const visible=(await van.api(jobs+'/'+id)).job
  assert.equal(visible.tow_km,owner.tow_km)
  assert.equal(visible.tow_estimated,true)
  assert.equal((await driver.api(jobs)).jobs.length,2)
})

test('la grúa elegida ve los puntos solo desde la contratación hasta la cancelación',async t=>{
  const {driver,van,crane,body,session}=await run(t)
  const {id}=await driver.api(jobs,body)
  const path=jobs+'/'+id
  const moto=await session('second')
  await moto.denied(path,undefined,[404])
  await moto.denied(path+'/quotes',offer,[404])
  for(const provider of [crane,van]){
    assertPrivate((await provider.api(path)).job)
    assertPrivate((await provider.api(jobs)).jobs[0])
  }
  const selected=await crane.api(path+'/quotes',{...offer,distance_km:500})
  await van.api(path+'/quotes',{...offer,eta_min:30})
  const {job,quotes}=await driver.api(path)
  assert.equal(job.destination_address,body.destination_address)
  assert.equal(job.tow_km,3)
  assert.equal(quotes.length,2)
  assert.ok(quotes.every(q=>!q.demo_rating&&q.rating===null&&q.review_count===0))
  assert.deepEqual(quotes.map(q=>q.distance_km).sort((a,b)=>a-b),[0.9,2.2])
  assert.equal((await crane.api(path)).quotes.length,1)
  await driver.api(path+'/accept',{quote_id:selected.id,payment:'cash'})
  const assigned=await crane.api(path)
  for(const key of ['address','lat','lon','destination_address','destination_lat','destination_lon','route_m']){
    assert.equal(assigned.job[key],body[key])
  }
  assert.equal(assigned.contract.terms.tow_km,3)
  assert.ok(!('destination_address' in assigned.contract.terms))
  await van.denied(path,undefined,[404])
  await driver.api(path+'/status',{status:'cancelled',expected_status:'accepted',cancel_reason:'Otra solución'})
  const cancelled=await crane.api(path)
  assertPrivate(cancelled.job)
  assertPrivate((await crane.api(jobs)).jobs[0])
  assert.ok(!JSON.stringify(cancelled).includes(body.destination_address))
  assert.deepEqual(cancelled.contract,assigned.contract)
  assert.equal((await driver.api(path)).job.destination_address,body.destination_address)
})

test('la distancia de acercamiento se congela al cotizar y la reseña proviene del trabajo terminado',async t=>{
  const {driver,crane,body}=await run(t)
  const path=jobs+'/'+(await driver.api(jobs,body)).id
  const {id}=await crane.api(path+'/quotes',offer)
  const before=(await driver.api(path)).quotes[0]
  const {profile}=await crane.api('/api/state')
  await crane.api('/api/profile',{...profile,lat:body.lat+0.04})
  assert.equal((await driver.api(path)).quotes[0].distance_km,before.distance_km)
  await driver.api(path+'/accept',{quote_id:id,payment:'transfer'})
  for(const status of ['en_route','arrived','working','completed'])await crane.api(path+'/status',{status})
  await driver.api(path+'/review',{stars:4,body:'Buena atención'})
  const next=jobs+'/'+(await driver.api(jobs,{...body,request_id:randomUUID()})).id
  await crane.api(next+'/quotes',offer)
  const after=(await driver.api(next)).quotes[0]
  assert.notEqual(after.distance_km,before.distance_km)
  assert.deepEqual([after.rating,after.review_count,after.demo_rating],[4,1,false])
})

test('los dos prestadores de remolque de práctica cubren todas las localidades iniciales',async t=>{
  const {driver,van,crane,zones}=await run(t)
  for(const z of zones){
    const {id}=await driver.api(jobs,requestBody(z,{service:'tow',vehicle_type:'car',destination_lat:z.lat+0.01,
      destination_lon:z.lon,destination_address:'Taller de la localidad'}))
    for(const p of [van,crane])assert.equal((await p.api(jobs+'/'+id)).job.id,id)
  }
})
