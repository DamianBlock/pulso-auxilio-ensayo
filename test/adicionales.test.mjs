import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {openDb} from '../src/db.mjs'
import {bootstrap} from '../src/auth.mjs'
import {createExample} from '../src/example.mjs'
import {jobsApi} from '../src/jobs.mjs'
import {management} from '../src/management.mjs'
import {settingsOf} from '../src/util.mjs'

const proposal=(data={})=>({action:'propose',request_id:randomUUID(),
  description:'Cambio de válvula adicional',labor:10005,materials:25000,...data})
const decide=(item,action)=>({action,addition_id:item.request_id})
const initial={total:5000000,base:3500000,commission:350000}

async function setup(t){
  const db=await openDb({filename:':memory:',url:''})
  t.after(()=>db.close())
  const actors=await bootstrap(db,true)
  const {car,moto}=await createExample(db,actors)
  const other={id:randomUUID(),role:'driver'}
  await db.run(`INSERT INTO users(id,role,name,phone,password_hash,created_at)
    VALUES (?,'driver','Otro cliente de prueba','+5493810000999','!',?)`,other.id,new Date().toISOString())
  actors.set('other',other)
  const job=(as,path,body,pilot=true)=>db.transaction(tx=>jobsApi({
    db:tx,user:actors.get(as),method:body===undefined?'GET':'POST',path:'/api/jobs/'+path,body,pilot
  }))
  const manage=(as,path,body)=>db.transaction(tx=>management({
    db:tx,user:actors.get(as),method:body===undefined?'GET':'POST',path:'/api/'+path,body,pilot:true
  }))
  async function accept(id=car){
    const {quotes}=await job('driver',id)
    const quote=quotes.find(q=>q.provider_id===actors.get('provider').id)
    await job('driver',id+'/accept',{quote_id:quote.id,payment:'cash'})
  }
  const advance=(status,id=car)=>job('provider',id+'/status',{status})
  const change=(as,body,id=car)=>job(as,id+'/additions',body)
  const settings=async data=>manage('admin','admin/settings',{...await settingsOf(db),...data})
  async function arrive(id=car){
    await accept(id)
    await advance('en_route',id)
    await advance('arrived',id)
  }
  return {db,job,manage,car,moto,accept,advance,change,settings,arrive}
}

test('Adicionales exige piloto, etapa, rol, recurso y montos en centavos válidos',async t=>{
  const {job,car,moto,accept,advance,change,arrive}=await setup(t)
  const item=proposal()
  await accept()
  await assert.rejects(change('provider',item),{status:409})
  await advance('en_route')
  await assert.rejects(change('provider',item),{status:409})
  await advance('arrived')
  assert.equal(await job('provider',car+'/additions',item,false),undefined)
  assert.equal(await job('driver',car+'/additions'),undefined)
  await assert.rejects(change('provider',item,randomUUID()),{status:404})
  for(const role of ['driver','admin','other','second'])await assert.rejects(change(role,item),{status:403})
  for(const invalid of [{labor:-1},{materials:-1},{labor:0,materials:0},{labor:0.5},{labor:'50'},
    {labor:Number.MAX_SAFE_INTEGER,materials:0},{materials:Number.MAX_SAFE_INTEGER+1},
    {description:' '},{request_id:'abc'},{commission:100}]){
    await assert.rejects(change('provider',{...item,...invalid}),{status:400})
  }
  assert.deepEqual((await job('driver',car)).additions,[])
  assert.deepEqual(await change('provider',item),{ok:true})
  const decision=decide(item,'accepted')
  for(const role of ['provider','admin','other','second'])await assert.rejects(change(role,decision),{status:403})
  for(const role of ['other','second'])await assert.rejects(job(role,car),{status:404})
  await assert.rejects(change('driver',decide(item,'pending')),{status:400})
  await assert.rejects(change('driver',{...decision,labor:50}),{status:400})
  await arrive(moto)
  await assert.rejects(change('driver',decision,moto),{status:404})
  await assert.rejects(change('provider',item,moto),{status:409})
  assert.deepEqual((await job('driver',moto)).additions,[])
  assert.equal((await job('driver',car)).additions[0].status,'pending')
})

test('Si el seguro vence con un adicional pendiente se puede rechazar pero no aceptar',async t=>{
  const {db,job,car,arrive,change}=await setup(t)
  await arrive()
  const item=proposal()
  await change('provider',item)
  const {provider_id}=await db.get('SELECT provider_id FROM jobs WHERE id=?',car)
  const {documentation}=await db.get('SELECT documentation FROM providers WHERE id=?',provider_id)
  await db.run('UPDATE providers SET documentation=? WHERE id=?',JSON.stringify({...JSON.parse(documentation),seguro_hasta:'2000-01-01'}),provider_id)
  await assert.rejects(change('driver',decide(item,'accepted')),{status:409})
  await change('driver',decide(item,'rejected'))
  assert.deepEqual((await job('driver',car)).settlement,initial)
})

test('Un adicional pendiente impide cerrar y uno rechazado no genera cargo adicional',async t=>{
  const {db,job,car,arrive,advance,change,manage}=await setup(t)
  await arrive()
  const item=proposal()
  await change('provider',item)
  await advance('working')
  await assert.rejects(advance('completed'),{status:409})
  await assert.rejects(change('provider',proposal()),{status:409})
  assert.deepEqual(await db.all('SELECT * FROM ledger'),[])
  assert.deepEqual((await job('driver',car)).settlement,initial)
  const refusal=decide(item,'rejected')
  assert.deepEqual(await change('driver',refusal),{ok:true})
  assert.deepEqual(await change('driver',refusal),{ok:true})
  await assert.rejects(change('driver',decide(item,'accepted')),{status:409})
  await advance('completed')
  await assert.rejects(change('provider',proposal()),{status:409})
  await assert.rejects(advance('completed'),{status:409})
  const detail=await job('driver',car)
  assert.deepEqual(detail.settlement,initial)
  assert.equal(detail.additions[0].status,'rejected')
  assert.deepEqual(await db.all('SELECT status,commission_delta FROM addition_decisions'),[{status:'rejected',commission_delta:0}])
  const {ledger,balance}=await manage('provider','account')
  assert.equal(ledger.length,1)
  assert.equal(balance,initial.commission)
})

test('Los adicionales aceptados preservan el contrato y redondean una sola vez a la tasa pactada',async t=>{
  const {db,job,car,arrive,advance,change,manage,settings}=await setup(t)
  await arrive()
  const original=await job('driver',car)
  assert.deepEqual(original.settlement,initial)
  assert.equal(original.contract.terms.commission_bps,1000)
  await settings({commission_bps:1500})
  await advance('working')
  const first=proposal()
  assert.deepEqual(await change('provider',first),{ok:true})
  assert.deepEqual(await change('provider',first),{ok:true})
  await assert.rejects(change('provider',{...first,labor:10006}),{status:409})
  assert.equal((await job('driver',car)).additions.length,1)
  const accepted=decide(first,'accepted')
  assert.deepEqual(await change('driver',accepted),{ok:true})
  assert.deepEqual(await change('driver',accepted),{ok:true})
  await assert.rejects(change('driver',decide(first,'rejected')),{status:409})
  assert.deepEqual((await job('provider',car)).settlement,{total:5035005,base:3510005,commission:351001})
  // Cada mano de obra por separado da medio centavo. Al sumar ambas bases,
  // la diferencia es un centavo y los materiales quedan fuera de la comisión.
  const second=proposal({description:'Trabajo de prueba adicional',labor:5,materials:0})
  await change('provider',second)
  await change('driver',decide(second,'accepted'))
  const expected={total:5035010,base:3510010,commission:351001}
  assert.deepEqual(await db.all('SELECT * FROM ledger'),[])
  await advance('completed')
  const result=await job('driver',car)
  assert.deepEqual(result.contract,original.contract)
  assert.deepEqual(result.settlement,expected)
  assert.deepEqual(result.additions.map(a=>a.status),['accepted','accepted'])
  const {ledger,balance}=await manage('provider','account')
  assert.equal(ledger.length,1)
  assert.equal(ledger[0].total,expected.total)
  assert.equal(ledger[0].amount,expected.commission)
  assert.equal(balance,expected.commission)
  const dashboard=await manage('admin','admin')
  assert.equal(dashboard.metrics.completed,1)
  assert.equal(dashboard.metrics.volume,expected.total)
  assert.equal(dashboard.metrics.commission,expected.commission)
  assert.equal(dashboard.metrics.balance,expected.commission)
  assert.equal(dashboard.ledger[0].amount,expected.commission)
  await assert.rejects(db.run('UPDATE job_additions SET labor=0'),/inmutable/)
  await assert.rejects(db.run("UPDATE addition_decisions SET status='rejected'"),/inmutable/)
})

test('El adicional conserva la exención aunque se habilite la comisión durante el trabajo',async t=>{
  const {arrive,settings,advance,change,manage,job,car}=await setup(t)
  await settings({commission_enabled:0})
  await arrive()
  await settings({commission_enabled:1})
  const item=proposal()
  await change('provider',item)
  await change('driver',decide(item,'accepted'))
  await advance('working')
  await advance('completed')
  assert.deepEqual((await job('driver',car)).settlement,{total:5035005,base:3510005,commission:0})
  assert.equal((await manage('provider','account')).balance,0)
})
