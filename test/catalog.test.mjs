import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {documentos} from './support/documentos.mjs'
import {fixture, requestBody, offer, createJob, contractJob} from './support/http.mjs'

const added={
  locksmith:'Cerrajería automotor',
  fuel:'Combustible de emergencia',
  parts:'Compra y entrega de repuestos',
  electrical:'Electricidad automotor',
  scan:'Escaneo computarizado',
  wash:'Lavado a domicilio',
  accessories:'Instalación de accesorios'
}
const original=['tire','battery','mechanic','tow']

test('el catálogo conserva los anteriores y exige tipo para cada categoría nueva',async t=>{
  const {session}=await fixture(t)
  const guest=await session(), driver=await session('driver'), provider=await session('provider')
  const {services,zones}=await guest.api('/api/state')
  const zone=zones[0]
  for(const service of original){
    assert.ok(services[service])
    const route=service==='tow'?{destination_address:'Taller ficticio',destination_lat:zone.lat+.012,destination_lon:zone.lon}:{}
    const path=await createJob(driver,{service,...route})
    assert.equal((await driver.api(path)).job.vehicle_type,'unspecified')
  }
  assert.ok(services.maintenance)
  for(const [service,title] of Object.entries(added)){
    assert.equal(services[service],title)
    const body=requestBody(zone,{service})
    await driver.denied('/api/jobs',body,[400])
    await driver.denied('/api/jobs',{...body,vehicle_type:'unspecified'},[400])
    await guest.denied('/api/jobs',{...body,vehicle_type:'moto'},[401])
    await provider.denied('/api/jobs',{...body,vehicle_type:'car'},[403])
  }
  await driver.denied('/api/jobs',requestBody(zone,{service:'desconocido',vehicle_type:'moto'}),[400])
  assert.equal((await driver.api('/api/jobs')).jobs.length,original.length)
})

test('las fichas anteriores deben informar la movilidad y pasar por una nueva aprobación',async t=>{
  const {session}=await fixture(t)
  const admin=await session('admin'), driver=await session('driver'), provider=await session()
  const {user}=await provider.api('/api/register',{
    role:'provider',name:'Taller de prueba',phone:'381 555-1248',password:'Ensayo-catalogo-24'
  })
  const zone=(await provider.api('/api/state')).zones[0]
  const fields={zone_id:zone.id,lat:zone.lat,lon:zone.lon,radius_km:5,schedule:'9 a 17',available:1}
  const profile='/api/profile'
  for(const service of Object.keys(added)){
    await provider.denied(profile,{...fields,services:[service]},[400])
    await provider.denied(profile,{...fields,services:[service],vehicle_types:['moto']},[400])
    await provider.denied(profile,{...fields,services:[service],transport:'moto'},[400])
  }
  await provider.api(profile,{...fields,services:['battery'],documents:documentos})
  const approve=()=>admin.api('/api/admin/approve',{id:user.id,approved:1,documents_reviewed:true})
  await approve()
  const old=(await provider.api('/api/state')).profile
  assert.equal(old.transport,'unspecified')
  for(const service of Object.keys(added)){
    await provider.denied(profile,{...old,services:['battery',service]},[400])
  }
  const scan=await createJob(driver,{service:'scan',vehicle_type:'car'})
  const wash=await createJob(driver,{service:'wash',vehicle_type:'car'})
  await provider.denied(scan,undefined,[404])
  await provider.denied(scan+'/quotes',offer,[404])
  const update={...old,transport:'moto',services:['scan'],documents:{...documentos,patente:'Z000ZZZ'}}
  await provider.denied(profile,{...update,services:['scan','tow']},[400])
  await provider.denied(profile,{...update,services:['scan','inventado']},[400])
  assert.equal((await provider.api(profile,update)).approved,0)
  await provider.denied(scan,undefined,[403])
  await approve()
  assert.deepEqual((await provider.api('/api/jobs')).jobs.map(j=>'/api/jobs/'+j.id),[scan])
  await provider.denied(wash,undefined,[404])
  await provider.denied(wash+'/quotes',offer,[404])
  await provider.api(scan+'/quotes',offer)
  assert.equal((await driver.api(scan)).quotes[0].transport,'moto')
})

for(const [service,title] of Object.entries(added)){
  test(title+' para auto y moto respeta permisos y descuenta solo la comisión de servicios',async t=>{
    const {session}=await fixture(t)
    const driver=await session('driver'), tech=await session('second'), other=await session('provider')
    const zone=(await driver.api('/api/state')).zones[0]
    for(const [vehicle_type,vehicle] of [['car','Fiat Palio'],['moto','Honda Wave 110']]){
      const body=requestBody(zone,{service,vehicle_type,vehicle,description:title,request_id:randomUUID()})
      const created=await driver.api('/api/jobs',body)
      assert.deepEqual(await driver.api('/api/jobs',body),created)
      await driver.denied('/api/jobs',{...body,service:'maintenance'},[409])
      const path='/api/jobs/'+created.id
      const {job}=await tech.api(path)
      assert.deepEqual([job.service,job.vehicle_type],[service,vehicle_type])
      for(const key of ['address','lat','lon','driver_id','counterparty_phone'])assert.ok(!(key in job))
      await driver.denied(path+'/quotes',offer,[403])
      const quote={...offer,materials:200000,parts:400000,note:'Propuesta de práctica con insumos separados.'}
      const c=await contractJob(driver,tech,path,'cash',quote)
      assert.deepEqual([c.total,c.base,c.commission],[4100000,3500000,350000])
      const assigned=await driver.api(path)
      assert.equal(assigned.quotes[0].transport,'moto')
      await other.denied(path,undefined,[404])
      await other.denied(path+'/status',{status:'en_route'},[403])
      for(const status of ['en_route','arrived','working','completed'])await tech.api(path+'/status',{status})
      await tech.denied(path+'/status',{status:'completed'},[409])
      assert.deepEqual((await driver.api(path)).contract,c)
    }
    const account=await tech.api('/api/account')
    assert.equal(account.balance,700000)
    assert.deepEqual(account.ledger.map(entry=>entry.amount),[350000,350000])
  })
}
