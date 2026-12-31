import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {start} from '../src/server.mjs'
import {inProcess,requestBody,offer} from './support/http.mjs'
import {verificarCuenta} from './support/verificacion.mjs'
import {command,panel} from '../public/panels.js'
import {leerDocumentos,solicitudDocumentos,estadoDocumentos} from '../public/identidad.js'

const publicOrigin='https://documentacion.invalid'
const path='/api/profile',approve='/api/admin/approve'
const token=()=>randomBytes(24).toString('base64url')
const docs={example:true,vehiculo_ejemplo:'A',licencia_hasta:'2098-12-31',seguro_hasta:'2097-01-15'}

function session(app,channel){
  const headers={Host:'documentacion.invalid',Origin:publicOrigin,'Content-Type':'application/json'}
  if(channel)headers['X-DaleGo-App']=channel
  return async(route,body,status=200,expected)=>{
    const response=await inProcess(app.server,new URL(route,'http://127.0.0.1'),{
      method:body===undefined?'GET':'POST',headers:expected?{...headers,'X-DaleGo-Cuenta':expected}:headers,
      body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    })
    const result=await response.json()
    assert.equal(response.status,status,route+' · '+(result.error||response.status))
    if(status!==200)assert.deepEqual(Object.keys(result),['error'])
    for(const c of response.headers.getSetCookie())if(!c.startsWith('__Host-dgVisita='))headers.Cookie=c.split(';')[0]
    return result
  }
}

test('Piloto · ficha revisada, moto que atiende autos, cambio de vehículo y vencimiento en viaje',async t=>{
  const app=await start({pilot:true,publicOrigin,filename:':memory:',url:'',listen:false,mail:null})
  t.after(()=>app.close())
  const admin=session(app),driver=session(app,'cliente'),provider=session(app,'conductor')
  const {legal:{version,settings_at},zones}=await admin('/api/state')
  const zone=zones.find(z=>z.active)
  const legal={version,terms:true,privacy:true,marketing:false}
  const invitation=token()
  await app.db.run('INSERT INTO pilot_invites(token_hash,role,expires_at) VALUES (?,?,?)',
    createHash('sha256').update(invitation).digest('hex'),'admin',new Date(Date.now()+60000).toISOString())
  await admin('/api/register',{name:'Prueba de gestión',phone:'3810000220',password:token(),role:'admin',legal,invitation})
  await driver('/api/register',{name:'Cliente de prueba',phone:'3810000221',dni:'00000001',password:token(),
    role:'driver',legal,invitation:(await admin('/api/pilot/invite',{role:'driver'})).invitation})
  const {user:{id}}=await provider('/api/register',{name:'Prestador de prueba',phone:'3810000222',password:token(),role:'provider',
    legal:{...legal,settings_at,documentation:true,commercial:true,service:true},
    invitation:(await admin('/api/pilot/invite',{role:'provider'})).invitation})
  const info={zone_id:zone.id,lat:zone.lat,lon:zone.lon,radius_km:10,schedule:'Prueba',
    available:1,services:['tire'],vehicle_types:['car'],transport:'moto'}
  const present=changes=>({...info,documents:{...docs,...changes}})
  const review=async()=>{
    const {providers:[p]}=await admin('/api/admin')
    return {approved:1,id:p.id,documents_reviewed:true,review_id:p.documentation.review_id}
  }
  const job=async()=>'/api/jobs/'+(await driver('/api/jobs',requestBody(zone,{vehicle_type:'car'}))).id

  for(const wrong of [{vehiculo_ejemplo:'ZZ999ZZ'},{licencia_hasta:'2000-01-01'},
    {seguro_hasta:'2099-02-30'},{seguro_hasta:'2000-01-01'},{example:false},{patente:'ZZ999ZZ'},{review_id:'propio'}]){
    await provider(path,present(wrong),400)
  }
  await provider(path,{...present(),services:['tow']},400)
  assert.equal((await provider(path,present())).approved,0)
  await driver('/api/jobs',requestBody(zone,{vehicle_type:'car'}),409)
  await admin(approve,await review(),409)
  await verificarCuenta(driver,admin)
  const fichaA=await verificarCuenta(provider,admin)
  const first=await review()
  assert.ok(first.review_id)
  await admin(approve,{...first,documents_reviewed:false},409)
  await admin(approve,{...first,review_id:undefined},409)
  await provider(approve,first,403)
  await admin(approve,first)
  const stale=await job()
  const quote=await provider(stale+'/quotes',offer)
  const accept={quote_id:quote.id,payment:'cash'}
  assert.equal((await driver(stale)).quotes[0].can_accept,1)
  await provider(path,{...info,transport:'van'},400)
  assert.equal((await provider(path,present({vehiculo_ejemplo:'B'}))).approved,0)
  assert.deepEqual((await provider('/api/jobs')).jobs,[])
  await provider(stale,undefined,403)
  await provider(stale+'/quotes',offer,403)
  await driver(stale+'/accept',accept,409)
  await admin(approve,first,409)
  const cambio=await provider('/api/verificacion',undefined,200,id)
  assert.notEqual(cambio.caseRevision,fichaA.caseRevision)
  assert.equal(cambio.ready,false)
  assert.deepEqual(cambio.contacts,fichaA.contacts)
  for(const item of cambio.items){
    if(['licencia','cedula','seguro','vehiculo','patente','permiso_tire'].includes(item.key)){
      assert.equal(item.status,'missing')
      assert.equal(item.revision,undefined)
    }else assert.deepEqual(item,fichaA.items.find(old=>old.key===item.key))
  }
  await admin(approve,await review(),409)
  await verificarCuenta(provider,admin)
  const second=await review()
  assert.notEqual(second.review_id,first.review_id)
  await admin(approve,first,409)
  await admin(approve,second)
  assert.equal((await driver(stale)).quotes[0].can_accept,0)
  await driver(stale+'/accept',accept,409)
  assert.equal((await driver(stale)).contract,null)

  const active=await job(),waiting=await job(),unseen=await job()
  const chosen=await provider(active+'/quotes',offer)
  const pending=await provider(waiting+'/quotes',offer)
  await driver(active+'/accept',{quote_id:chosen.id,payment:'cash'})
  await provider(active+'/status',{status:'en_route'})
  const original=(await driver(active)).contract
  await provider(path,present(),409)
  const saved=JSON.parse((await app.db.get('SELECT documentation FROM providers WHERE id=?',id)).documentation)
  assert.equal(saved.vehiculo_ejemplo,'B')
  for(const key of ['licencia_hasta','seguro_hasta']){
    await app.db.run('UPDATE providers SET documentation=? WHERE id=?',JSON.stringify({...saved,[key]:'2000-01-01'}),id)
    assert.equal((await provider('/api/state')).profile.documentation.valid,false)
    assert.deepEqual((await provider('/api/jobs')).jobs.map(j=>j.id),[active.slice('/api/jobs/'.length)])
    await provider(unseen,undefined,404)
    await provider(unseen+'/quotes',offer,404)
    await provider(waiting,undefined,404)
    await admin(approve,second,409)
    assert.equal((await driver(waiting)).quotes[0].can_accept,0)
    await driver(waiting+'/accept',{quote_id:pending.id,payment:'cash'},409)
    assert.deepEqual((await provider(active)).contract,original)
  }
  await provider('/api/exemptions',{phone:'3810000221',evidence:'Prueba temporal'},403)
  await provider(active+'/incidents',{body:'Venció mi documentación de prueba en viaje.'})
  assert.equal((await admin(active)).incidents.length,1)
  await admin(active+'/status',{status:'cancelled',expected_status:'en_route'})
  assert.deepEqual((await driver(active)).contract,original)
  assert.equal((await provider(active)).job.address,undefined)
  assert.equal((await provider(path,present())).approved,0)
  await verificarCuenta(provider,admin)
  await admin(approve,await review())
  assert.equal((await driver(waiting)).quotes[0].can_accept,0)
  assert.equal((await provider(path,{...info,available:0})).approved,1)
  assert.equal((await provider(path,{...info,radius_km:20})).approved,0)
})

test('Piloto · simulación de documentos y control de la versión revisada en la interfaz',async()=>{
  const html=solicitudDocumentos(null,false,true)
  assert.match(html,/name="example_vehicle"/)
  assert.match(html,/name="example_licencia_hasta"/)
  assert.match(html,/name="example_seguro_hasta"/)
  assert.doesNotMatch(html,/type="file"|name="doc_dni"/)
  assert.doesNotMatch(solicitudDocumentos(null,true),/name="example_vehicle"|type="date"/)
  const form=new FormData()
  for(const key of ['dni','licencia','cedula','seguro'])form.set('example_'+key,'1')
  form.set('example_vehicle','A')
  form.set('example_licencia_hasta',docs.licencia_hasta)
  form.set('example_seguro_hasta',docs.seguro_hasta)
  assert.deepEqual(leerDocumentos(form,false,true),{documents:docs})
  assert.deepEqual(leerDocumentos(form,true),{documents:{example:true}})
  const p={id:'p',approved:0,name:'Taller',services:['tire'],documentation:{...docs,submitted:true,valid:true,review_id:'rev'}}
  const ctx={state:{pilot:true,user:{role:'admin'},zones:[],services:{tire:'Gomería'}},tab:'providers',
    money:String,api:async()=>({providers:[p],exemptions:[]})}
  const view=await panel(ctx)
  assert.match(view,/name="documents_reviewed" required/)
  assert.match(view,/name="review_id" value="rev"/)
  assert.match(view,/Vehículo de ejemplo A/)
  const formAdmin=new FormData()
  for(const [key,value] of Object.entries({approved:'1',documents_reviewed:'on',review_id:'rev'}))formAdmin.set(key,value)
  assert.deepEqual(command(ctx,'approve','p',formAdmin)[1],{id:'p',approved:1,documents_reviewed:true,review_id:'rev'})
  p.documentation.valid=false
  assert.match(estadoDocumentos(p,true),/Sin pedidos nuevos/)
  assert.doesNotMatch(await panel(ctx),/Habilitar ficha/)
})
