import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {fixture,inProcess} from './support/http.mjs'
import {cloudConfig} from '../src/cloud.mjs'
import {start} from '../src/server.mjs'
import {consultas,purgarConsultas} from '../src/consultas.mjs'
import {SERVICES} from '../src/util.mjs'
import {crearVerificador} from '../src/clave-consultas.mjs'

const events='/api/consultas',panel='/api/admin/consultas'
const clave=randomUUID(),consultasSha256=createHash('sha256').update(clave).digest('hex')
const demo=t=>fixture(t,true,false,{consultasSha256})
const open=()=>({event:'open',event_id:randomUUID()})
const estimate=(service='battery',vehicle_type='moto')=>({
  event:'estimate',event_id:randomUUID(),service,vehicle_type,...(service==='tow'?{km:3}:{})
})
const ad=parent=>({event:'ad',event_id:randomUUID(),estimate_id:parent.event_id})

test('el panel distingue aperturas, consultas completadas y clics únicos sin convertirlos en pedidos',async t=>{
  const {session,db}=await demo(t)
  const a=await session(),b=await session(),admin=await session('admin')
  const form=open(),tow=estimate('tow','car'),click=ad(tow)
  const visit=await a.raw(events,form)
  assert.equal(visit.status,200)
  const cookie=visit.headers.getSetCookie()[0]
  assert.match(cookie,/^dgVisita=.*; Path=\/; HttpOnly; SameSite=Strict/)
  const token=cookie.split('=')[1].split('.')[0]
  assert.deepEqual(visit.body,{ok:true,event_id:form.event_id})
  await a.api(events,form)
  await b.api(events,open())
  const retry=await Promise.all([a.api(events,tow),a.api(events,tow)])
  assert.deepEqual(retry[0],{ok:true,event_id:tow.event_id,low:3500000,high:3780000})
  assert.deepEqual(retry[1],retry[0])
  assert.deepEqual(await a.api(events,click),{ok:true,event_id:click.event_id})
  await a.api(events,click)
  await a.denied(events,ad(tow),[409])
  await a.denied(events,{...tow,km:6},[409])
  await b.denied(events,tow,[409])
  await b.denied(events,ad(tow),[404])
  await a.denied(events,ad(form),[404])
  await a.denied(events,ad(click),[404])
  const guest=await db.get('SELECT * FROM price_events WHERE event_id=?',tow.event_id)
  assert.equal(guest.account_id,null)
  assert.match(guest.visitor_key,/^[0-9a-f]{64}$/)
  assert.ok(!JSON.stringify(guest).includes(token))

  const login=await a.raw('/api/demo',{as:'driver'})
  assert.ok(login.headers.getSetCookie().some(line=>/^dgVisita=.*Max-Age=0/.test(line)))
  await a.denied(events,ad(tow),[404])
  const battery=estimate()
  await a.api(events,open())
  assert.deepEqual(await a.api(events,battery),{ok:true,event_id:battery.event_id,low:1600000,high:1700000})
  await a.api(events,estimate())
  await b.denied(events,ad(battery),[404])
  const anotherDevice=await session('driver')
  await anotherDevice.api(events,ad(battery))
  const summary=await admin.api(panel,{clave})
  assert.equal(summary.trial,false)
  assert.equal(summary.days,30)
  assert.equal(Date.parse(summary.until)-Date.parse(summary.from),30*86400000)
  assert.deepEqual(summary.totals,{opens:3,estimates:3,ads:2,accounts:1,visitors:1})
  assert.deepEqual(summary.services,[{service:'battery',estimates:2,ads:1},{service:'tow',estimates:1,ads:1}])
  assert.equal(summary.people.length,3)
  assert.equal(summary.truncated,false)
  const person=summary.people.find(x=>x.kind==='account')
  assert.deepEqual(person,{name:'Inés Luna',kind:'account',opens:1,estimates:2,ads:1,
    last_at:person.last_at,last_estimate_at:person.last_estimate_at,last_service:'battery',last_vehicle_type:'moto'})
  assert.ok(Date.parse(person.last_at)>=Date.parse(person.last_estimate_at))
  const visits=summary.people.filter(x=>x.kind==='visitor')
  assert.deepEqual(visits.map(x=>x.name).sort(),['Visita 1','Visita 2'])
  assert.equal(visits.find(x=>x.ads===1).last_service,'tow')
  const onlyOpen=visits.find(x=>x.estimates===0)
  assert.deepEqual(onlyOpen,{name:onlyOpen.name,kind:'visitor',opens:1,estimates:0,ads:0,
    last_at:onlyOpen.last_at,last_estimate_at:null,last_service:null,last_vehicle_type:null})
  for(const key of [guest.visitor_key,token,tow.event_id,login.body.user.id,login.body.user.phone])
    assert.ok(!JSON.stringify(summary).includes(key))
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM jobs')).n,0)
})

test('las rutas validan el rol, origen, propietario y los campos exactos antes de contar',async t=>{
  const {session,db}=await demo(t)
  const a=await session(),driver=await session('driver'),admin=await session('admin'),provider=await session('provider')
  await a.denied(panel,{clave},[401])
  for(const client of [provider,driver])await client.denied(panel,{clave},[403])
  for(const client of [provider,admin])await client.denied(events,estimate(),[403])
  await admin.denied(panel,undefined,[403])
  await admin.denied(panel,{},[403])
  await admin.denied(panel,{clave:randomUUID()},[403])
  await admin.denied(panel,{clave:consultasSha256},[403])
  await a.denied(events,undefined,[405])
  assert.equal((await a.raw(events,open(),{Origin:'https://ajeno.invalid'})).status,403)
  await assert.rejects(consultas({db,method:'POST',path:events,body:open()}),{status:401})
  const tow=estimate('tow')
  for(const bad of [{},{event:'toString',event_id:randomUUID()},{...open(),event_id:'no-es-uuid'},
      {...open(),service:'battery'},{...open(),event_id:'00000000-0000-0000-0000-000000000000'},
      {...estimate(),km:1},{...estimate(),low:1},{...estimate(),name:'Nombre suplantado'},
      {...estimate(),visitor:'0'.repeat(48)},{...estimate(),account_id:driver.user.id},
      {...estimate(),lat:1,lon:1},{...estimate(),vehicle_type:'van'},{...estimate(),vehicle_type:'constructor'},
      estimate('toString'),estimate('sin-servicio'),{...tow,km:undefined},
      ...[0,501,1.5,'5',null].map(km=>({...tow,km})),{...ad(tow),estimate_id:'sin-id'}]){
    const response=await a.raw(events,bad)
    assert.equal(response.status,400)
    assert.deepEqual(response.headers.getSetCookie(),[])
  }
  await driver.denied(events,{...estimate(),account_id:admin.user.id},[400])
  await driver.denied(events,{...open(),name:'Nombre suplantado'},[400])
  await driver.denied(events,ad(tow),[404])
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM price_events')).n,0)
  assert.deepEqual((await admin.api(panel,{clave})).totals,{opens:0,estimates:0,ads:0,accounts:0,visitors:0})
})

test('sin configurar una clave la demo nunca habilita el panel aunque se elija el perfil administrador',async t=>{
  const {session}=await fixture(t)
  const actor=await session('admin')
  await actor.denied(panel,{clave},[403])
  await actor.denied(panel,{clave:''},[403])
  await actor.denied(panel,undefined,[403])
})

test('al cambiar el verificador, solo la frase nueva y el perfil administrador abren el informe',async t=>{
  const nueva='camino árbol '+randomUUID().slice(0,8)
  const verificador=await crearVerificador(nueva)
  const {session}=await fixture(t,true,false,{consultasSha256:verificador})
  const admin=await session('admin'),cliente=await session('driver')
  await cliente.denied(panel,{clave:nueva},[403])
  await admin.denied(panel,{clave:verificador},[403])
  await admin.denied(panel,{clave},[403])
  await admin.denied(panel,{clave:nueva,rol:'admin'},[403])
  await admin.denied(panel,{clave:nueva+' '},[403])
  const ok=await admin.raw(panel,{clave:nueva.normalize('NFD')})
  assert.equal(ok.status,200)
  assert.equal(ok.headers.get('cache-control'),'no-store')
  assert.deepEqual(ok.body.people,[])
  assert.ok(!JSON.stringify(ok.body).includes(verificador))
  await admin.denied(panel,undefined,[403])
})

test('el panel operativo solo lo consulta la cuenta administradora autenticada',async t=>{
  const admin={phone:'3810000000',password:randomUUID()}
  const {session}=await fixture(t,false,false,{admin})
  const actor=await session()
  await actor.denied(panel,undefined,[401])
  await actor.api(events,estimate())
  await actor.api('/api/login',admin)
  await actor.denied(panel,{clave},[405])
  const summary=await actor.api(panel)
  assert.equal(summary.totals.visitors,1)
  assert.equal(summary.totals.accounts,0)
  assert.equal(summary.people[0].name,'Visita 1')
  await actor.api('/api/logout',{})
  await actor.denied(panel,undefined,[401])
})

test('el rango en centavos cubre el catálogo de autos y motos y los dos extremos del remolque',async t=>{
  const {session}=await fixture(t)
  const client=await session('driver')
  for(const service of Object.keys(SERVICES))for(const vehicle of ['car','moto']){
    const request=estimate(service,vehicle)
    if(service==='tow')request.km=vehicle==='car'?1:500
    const {low,high}=await client.api(events,request)
    assert.ok(Number.isSafeInteger(low)&&Number.isSafeInteger(high)&&high>=low&&low>0)
    if(service==='tow')assert.deepEqual([low,high],vehicle==='car'?[3100000,3260000]:[102900000,133000000])
  }
})

test('la ventana de 30 días limita la lista sin recortar los totales y elimina los eventos vencidos',async t=>{
  const {session,db}=await demo(t)
  const admin=await session('admin')
  const old=randomUUID(),oldOwner='a'.repeat(64)
  await db.run(`INSERT INTO price_events(event_id,event_type,visitor_key,created_at,service,vehicle_type,low_cents,high_cents)
     VALUES (?,'estimate',?,'2000-01-01T00:00:00.000Z','battery','car',100,200)`,old,oldOwner)
  const insertAd=`INSERT INTO price_events(event_id,event_type,visitor_key,created_at,estimate_id,service)
    VALUES (?,'ad',?,?,?,?)`
  const stamp=new Date().toISOString()
  await assert.rejects(db.run(insertAd,randomUUID(),'b'.repeat(64),stamp,old,'battery'))
  await assert.rejects(db.run(insertAd,randomUUID(),oldOwner,stamp,old,'tow'))
  await db.run(insertAd,randomUUID(),oldOwner,stamp,old,'battery')
  await assert.rejects(db.run('UPDATE price_events SET visitor_key=? WHERE event_id=?','b'.repeat(64),old))
  await db.transaction(tx=>purgarConsultas(tx))
  assert.deepEqual(await db.all('SELECT event_type FROM price_events'),[{event_type:'ad'}])
  const remaining=await admin.api(panel,{clave})
  assert.deepEqual(remaining.services,[{service:'battery',estimates:0,ads:1}])
  assert.equal(remaining.people[0].last_service,null)
  const post=(visitor,body)=>consultas({db,path:events,method:'POST',visitor,body})
  for(let i=0;i<101;i++)await post(String(i).padStart(48,'0'),estimate())
  const summary=await admin.api(panel,{clave})
  assert.equal(summary.totals.visitors,101)
  assert.equal(summary.totals.estimates,101)
  assert.equal(summary.people.length,summary.limit)
  assert.equal(summary.limit,100)
  assert.equal(summary.truncated,true)
  const visitor='c'.repeat(48),first=open()
  await post(visitor,first)
  for(let i=1;i<60;i++)await post(visitor,open())
  await post(visitor,first)
  await assert.rejects(post(visitor,open()),{status:429})
})

test('en el ensayo HTTPS cada visitante administra solo su práctica y sus perfiles ficticios',async t=>{
  const origin='https://consultas.invalid'
  const app=await start({...cloudConfig({RENDER_EXTERNAL_URL:origin,DALEGO_CONSULTAS_SHA256:consultasSha256}),listen:false})
  t.after(()=>app.close())
  function browser(){
    const jar=new Map()
    return async (path,data,status=200)=>{
      const headers={Host:new URL(origin).host,Origin:origin,'Content-Type':'application/json',Cookie:[...jar.values()].join('; ')}
      const response=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
        method:data===undefined?'GET':'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(10000)
      })
      assert.equal(response.status,status,path)
      for(const line of response.headers.getSetCookie()){
        const pair=line.split(';',1)[0]
        jar.set(pair.split('=',1)[0],pair)
      }
      return response.json()
    }
  }
  const a=browser(),b=browser(),result=estimate()
  await a(events,open(),401)
  for(const client of [a,b])await client('/api/state')
  await a(events,open())
  await a(events,result)
  await b(events,ad(result),404)
  await a('/api/demo',{as:'driver'})
  await a(events,ad(result),404)
  await a(events,estimate('tow','car'))
  for(const client of [a,b])await client('/api/demo',{as:'admin'})
  await a(panel,undefined,403)
  await a(panel,{clave:randomUUID()},403)
  const summary=await a(panel,{clave})
  assert.equal(summary.trial,true)
  assert.deepEqual(summary.totals,{opens:1,estimates:2,ads:0,accounts:1,visitors:1})
  assert.deepEqual(summary.people.map(row=>row.name).sort(),['Inés Luna','Visita 1'])
  assert.deepEqual((await b(panel,{clave})).people,[])
})
