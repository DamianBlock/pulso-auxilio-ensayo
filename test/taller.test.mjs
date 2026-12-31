import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {start} from '../src/server.mjs'
import {inProcess} from './support/http.mjs'
import {verificarCuenta} from './support/verificacion.mjs'

const publicOrigin='https://taller.invalid'
const path='/api/taller'
const link=token=>'/api/tarjetas/'+token
const token=()=>randomBytes(24).toString('base64url')
const send=data=>({...data,request_id:randomUUID()})

function session(app,channel){
  const headers={Host:'taller.invalid',Origin:publicOrigin,'Content-Type':'application/json'}
  if(channel)headers['X-DaleGo-App']=channel
  return async(route,body,status=200,expected)=>{
    const response=await inProcess(app.server,new URL(route,'http://127.0.0.1'),{
      method:body===undefined?'GET':'POST',headers:expected?{...headers,'X-DaleGo-Cuenta':expected}:headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    })
    const result=await response.json()
    assert.equal(response.status,status,route+' · '+(result.error||response.status))
    if(status!==200)assert.deepEqual(Object.keys(result),['error'])
    for(const c of response.headers.getSetCookie())if(!c.startsWith('__Host-dgVisita='))headers.Cookie=c.split(';')[0]
    return result
  }
}
async function setup(t){
  const app=await start({pilot:true,publicOrigin,filename:':memory:',url:'',listen:false,mail:null})
  t.after(()=>app.close())
  const admin=session(app),guest=session(app,'cliente'),driver=session(app,'cliente')
  const shop=session(app,'conductor'),other=session(app,'conductor')
  const {legal:{version,settings_at},zones}=await admin('/api/state')
  const legal={version,terms:true,privacy:true,marketing:false}
  const invitation=token()
  await app.db.run('INSERT INTO pilot_invites(token_hash,role,expires_at) VALUES (?,?,?)',
    createHash('sha256').update(invitation).digest('hex'),'admin',new Date(Date.now()+60000).toISOString())
  await admin('/api/register',{name:'Administración de prueba',phone:'3810000200',password:token(),role:'admin',legal,invitation})
  const invite=async role=>(await admin('/api/pilot/invite',{role})).invitation
  await driver('/api/register',{name:'Cliente de prueba',phone:'3810000201',dni:'00000001',password:token(),
    role:'driver',legal,invitation:await invite('driver')})
  for(const [api,phone] of [[shop,'3810000202'],[other,'3810000203']]){
    await api('/api/register',{name:'Privado de prueba',phone,password:token(),role:'provider',
      legal:{...legal,settings_at,documentation:true,commercial:true,service:true},invitation:await invite('provider')})
  }
  return {db:app.db,admin,guest,driver,shop,other,zone:zones.find(z=>z.active)}
}

test('Mi taller · solo su dueño, revisiones, reintentos y trabajos sin cargos ni pedidos del mercado',async t=>{
  const {db,admin,guest,driver,shop,other}=await setup(t)
  const form=send({action:'client',name:'Alias de prueba',phone:'3810000000',vehicle:'Moto',origin:'whatsapp'})
  for(const [api,status] of [[admin,403],[driver,403],[guest,401]]){
    await api(path,undefined,status)
    await api(path,form,status)
  }
  for(const invalid of [{action:'constructor'},{origin:'marketplace'},{phone:'http://'},{request_id:'1'},{provider_id:randomUUID()}]){
    await shop(path,{...form,...invalid},400)
  }
  await shop(path,form,409,randomUUID())
  await shop(path,undefined,409,randomUUID())
  const first=await shop(path,form)
  const client_id=first.saved_id
  assert.deepEqual(await shop(path,form),first)
  assert.equal(first.clients[0].id,client_id)
  await shop(path,{...form,name:'Conflicto'},409)
  const edit=send({...form,id:client_id,revision:1,name:'Alias nuevo'})
  await other(path,edit,404)
  const work=send({action:'work',client_id,title:'Cambio de cubierta',date:'2027-03-10',time:'13:30',
    labor_cents:150099,materials_cents:1000,travel_cents:555,other_cents:6,status:'quote'})
  for(const bad of [{time:'25:30'},{time:'12:60'},{date:'2027-02-29'},{commission_cents:0},{labor_cents:-1},
    {other_cents:1.5},{materials_cents:'1'},{travel_cents:1000000001},{total_cents:12},{job_id:randomUUID()},{status:'accepted'}]){
    await shop(path,{...work,...bad},400)
  }
  await other(path,work,404)
  const [a,b]=await Promise.all([shop(path,work),shop(path,work)])
  assert.equal(a.saved_id,b.saved_id)
  const item=a.works[0]
  assert.equal(item.status,'quote')
  assert.equal(item.total_cents,151660)
  assert.equal(item.commission_cents,0)
  const move=send({action:'work',id:item.id,revision:1,status:'scheduled'})
  await other(path,move,404)
  await shop(path,{...move,client_id:randomUUID()},400)
  assert.equal((await shop(path,move)).works[0].revision,2)
  await shop(path,send(move),409)
  const finish=send({...move,revision:2,status:'completed'})
  const closed=await shop(path,finish)
  assert.deepEqual(await shop(path,finish),closed)
  assert.equal(closed.works.length,1)
  assert.equal(closed.works[0].status,'completed')
  assert.equal(closed.works[0].commission_cents,0)
  await shop(path,send({...move,revision:3}),409)
  const edited=await shop(path,edit)
  assert.equal(edited.clients[0].name,'Alias nuevo')
  assert.equal(edited.works[0].client_name,form.name)
  await shop(path,send(edit),409)
  const remind=send({action:'reminder',client_id,title:'Revisar presión',date:'2028-02-29',done:false})
  await other(path,remind,404)
  await shop(path,{...remind,done:'false'},400)
  const check=send({action:'reminder',id:(await shop(path,remind)).saved_id,revision:1,done:true})
  await other(path,check,404)
  assert.equal((await shop(path,check)).reminders[0].done,true)
  await shop(path,send(check),409)
  const fuel=send({action:'expense',date:'2027-01-20',amount_cents:33001,category:'fuel'})
  for(const bad of [{category:'cash'},{amount_cents:0},{amount_cents:1.1},{date:'1'},{id:randomUUID()}]){
    await shop(path,{...fuel,...bad},400)
  }
  await shop(path,fuel)
  assert.equal((await shop(path,fuel)).expenses.length,1)
  const separate=await other(path)
  for(const key of ['clients','works','expenses','reminders'])assert.deepEqual(separate[key],[])
  for(const table of ['ledger','jobs','exemptions','contracts'])assert.deepEqual(await db.all('SELECT * FROM '+table),[])
  assert.deepEqual((await shop('/api/account')).ledger,[])
  assert.equal((await db.all('SELECT * FROM workshop_works')).length,3)
  await assert.rejects(db.run('UPDATE workshop_works SET total_cents=0'),/inmutable/)
  await assert.rejects(db.run('DELETE FROM workshop_expenses'),/inmutable/)
  await assert.rejects(db.run('DELETE FROM workshop_requests'),/inmutable/)
  assert.deepEqual(await db.all('PRAGMA foreign_key_check'),[])
})

test('Tarjeta · optativa y revocable, consultas de cliente por QR, sin filtrar datos de cuenta',async t=>{
  const {db,admin,guest,driver,shop,other,zone}=await setup(t)
  const texts={alias:'Gomería de prueba',description:'Moto y auto',hours:'De 9 a 18',zone:'Lomas de Tafí'}
  const card=send({action:'card',revision:0,...texts,published:true})
  assert.equal((await shop(path)).card.token,null)
  await shop(path,card,409)
  const draft=await shop(path,send({...card,published:false}))
  assert.equal(draft.card.token,null)
  await guest(link('prueba'),undefined,404)
  await guest(link(randomUUID()),undefined,404)
  const documents={example:true,vehiculo_ejemplo:'B',licencia_hasta:'2099-12-31',seguro_hasta:'2099-01-01'}
  await shop('/api/profile',{zone_id:zone.id,lat:zone.lat,lon:zone.lon,radius_km:10,schedule:'Prueba',
    available:1,services:['tire'],vehicle_types:['car'],transport:'moto',documents})
  await verificarCuenta(shop,admin)
  const {providers:[p]}=await admin('/api/admin')
  const publish=send({...card,revision:1})
  await shop(path,publish,409)
  await admin('/api/admin/approve',{approved:1,id:p.id,documents_reviewed:true,review_id:p.documentation.review_id})
  await shop(path,{...publish,alias:'Tel 3810000200'},400)
  const live=await shop(path,publish)
  const url=link(live.card.token)
  assert.ok(live.card.token)
  assert.deepEqual(await guest(url),{...texts,reviews:0,rating:null,services:['Gomería móvil']})
  assert.equal((await other(path)).card.token,null)
  await shop(path,send(publish),409)
  const q=send({alias:'Ejemplo',detail:'Consulta por una cubierta'})
  for(const [api,status] of [[admin,403],[guest,401],[shop,403],[other,403]])await api(url,q,status)
  await driver(link(randomUUID()),q,404)
  for(const bad of [{driver_id:p.id},{detail:'a'},{alias:'correo@example.invalid'},{request_id:'1'}]){
    await driver(url,{...q,...bad},400)
  }
  assert.deepEqual(await driver(url,q),{ok:true})
  assert.deepEqual(await driver(url,q),{ok:true})
  await driver(url,{...q,alias:'Cambio'},409)
  await driver(url,send(q),429)
  const box=await shop(path)
  assert.equal(box.inquiries.length,1)
  const [first]=box.inquiries
  assert.equal(first.alias,q.alias)
  assert.equal(first.driver_id,undefined)
  assert.deepEqual((await other(path)).inquiries,[])
  const save=send({action:'inquiry',id:first.id,revision:1,status:'converted'})
  await other(path,save,404)
  await shop(path,{...save,status:'paid'},400)
  const converted=await shop(path,save)
  assert.deepEqual(await shop(path,save),converted)
  assert.equal(converted.inquiries[0].client_id,converted.saved_id)
  assert.equal(converted.clients[0].origin,'qr')
  assert.equal(converted.clients[0].name,q.alias)
  assert.equal(converted.clients[0].notes,q.detail)
  await shop(path,send(save),409)
  for(let n=0;n<2;n++){
    await driver(url,send(q))
    const row=(await shop(path)).inquiries.find(i=>i.status==='pending')
    await shop(path,send({...save,id:row.id,status:'archived'}))
  }
  await driver(url,send(q),429)
  assert.equal((await shop(path)).clients.length,1)
  assert.deepEqual(await db.all('SELECT * FROM jobs'),[])
  const hidden=await shop(path,send({action:'card',revision:2,published:false}))
  assert.equal(hidden.card.token,null)
  await guest(url,undefined,404)
  await driver(url,send(q),404)
  const again=await shop(path,send({...publish,revision:3}))
  assert.notEqual(again.card.token,live.card.token)
  await guest(url,undefined,404)
  const newLink=link(again.card.token)
  assert.equal((await guest(newLink)).alias,texts.alias)
  await db.run('UPDATE providers SET approved=0 WHERE id=?',p.id)
  await guest(newLink,undefined,404)
  await driver(newLink,send(q),404)
  assert.equal((await shop(path)).card.eligible,false)
  await shop(path,send({action:'card',revision:4,published:false}))
  assert.deepEqual(await db.all('PRAGMA foreign_key_check'),[])
})
