import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './support/http.mjs'
import {start} from '../src/server.mjs'
import {detail} from '../public/detail.js'

test('el pedido preparado se limita a la práctica opcional en memoria',async t=>{
  const base={listen:false,filename:':memory:',url:'',example:true}
  await assert.rejects(start(base),/solo está disponible en la demo/)
  await assert.rejects(start({...base,demo:true,filename:'otro.sqlite'}),/descartable/)
  await assert.rejects(start({...base,demo:true,production:true}),/demo/)
  for(const demo of [true,false]){
    const {session}=await fixture(t,demo)
    const client=await session(demo?'driver':undefined)
    const state=await client.api('/api/state')
    assert.ok(!('example_job_id' in state))
    assert.ok(!('example_moto_job_id' in state))
    if(demo)assert.deepEqual(await client.api('/api/jobs'),{jobs:[]})
  }
})

for(const [as,total,eta,commission] of [['provider',5000000,25,350000],['second',5800000,12,430000]]){
  test('ejemplo guiado con '+(as==='provider'?'menor precio':'menor demora')+' y conciliación',async t=>{
    const {session}=await fixture(t,true,true)
    const visitor=await session()
    const path='/api/jobs/'+(await visitor.api('/api/state')).example_job_id
    await visitor.denied(path,undefined,[401])
    const driver=await session('driver'),winner=await session(as),admin=await session('admin')
    const other=await session(as==='provider'?'second':'provider')
    const initial=await driver.api(path)
    const render=async client=>detail({state:await client.api('/api/state'),esc:String,
      money:String,date:String,status:String},await client.api(path))
    assert.equal(initial.job.zone_name,'Tafí Viejo')
    assert.equal(initial.quotes.length,2)
    const choice=initial.quotes.find(q=>q.provider_id===winner.user.id)
    assert.equal(choice.total,total)
    assert.equal(choice.eta_min,eta)
    assert.match(await render(driver),/Menor precio[\s\S]*Menor demora estimada/)
    assert.doesNotMatch(await render(other),/Menor precio|Menor demora estimada/)
    await driver.api(path+'/accept',{quote_id:choice.id,payment:'cash'})
    assert.ok((await render(driver)).includes('Cambiá al perfil de '+winner.user.name))
    await other.denied(path,undefined,[404])
    for(const status of ['en_route','arrived','working','completed'])await winner.api(path+'/status',{status})
    await driver.api(path+'/review',{stars:5,body:'Ejemplo'})
    const {metrics}=await admin.api('/api/admin')
    assert.equal(metrics.completed,1)
    assert.equal(metrics.volume,total)
    assert.equal(metrics.commission,commission)
    assert.equal(metrics.balance,commission)
    assert.match(await render(winner),/Tasa pactada del 10 % · Cargo registrado/)
    await admin.api('/api/admin/payment',{provider_id:winner.user.id,amount:commission,note:'Práctica local'})
    assert.equal((await winner.api('/api/account')).balance,0)
  })
}
