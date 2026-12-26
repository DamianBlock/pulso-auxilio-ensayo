import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chooseZone, locateRequest, newRequest, requestPayload } from '../public/app.js'
import { detail } from '../public/detail.js'
import { contractJob, createJob, fixture, offer, requestBody } from './support/http.mjs'

test('el borrador reintenta el mismo pedido y renueva la clave al modificar lo enviado', async t => {
  const {session}=await fixture(t)
  const driver=await session('driver')
  const [zone]=(await driver.api('/api/state')).zones
  const draft=newRequest('tire',zone.id)
  const key=draft.request_id
  assert.match(key,/^[a-f0-9-]{36}$/)
  const {vehicle,description,address}=requestBody(zone)
  Object.assign(draft,{vehicle,description,address})
  const first=requestPayload(draft,zone)
  assert.equal(first.request_id,key)
  assert.equal(first.lat,zone.lat)
  const job=await driver.api('/api/jobs',first)
  // Una revisión del formulario puede reordenar las propiedades sin editar los datos.
  delete draft.vehicle
  draft.vehicle=vehicle
  draft.address=' '+address.normalize('NFD')+' '
  draft.personal_provider_id=''
  const retry=requestPayload(draft,zone)
  assert.deepEqual(retry,first)
  assert.deepEqual(await driver.api('/api/jobs',retry),job)
  draft.address='Otro punto de encuentro'
  const revised=requestPayload(draft,zone)
  assert.notEqual(revised.request_id,key)
  assert.deepEqual(requestPayload(draft,zone),revised)
  assert.notEqual((await driver.api('/api/jobs',revised)).id,job.id)
  assert.equal((await driver.api('/api/jobs')).jobs.length,2)
  draft.lat=zone.lat+0.001
  assert.notEqual(requestPayload(draft,zone).request_id,revised.request_id)
})

test('el GPS respeta la elección manual, descarta posiciones vencidas y advierte si no hay cobertura', () => {
  const zones=[{id:'a',lat:-26.73,lon:-65.26,radius_km:10},{id:'b',lat:-26.77,lon:-65.24,radius_km:5}]
  const draft=newRequest('tire','a')
  const picker={value:'a'},status={}
  const form={isConnected:true,elements:{zone_id:picker},dataset:{},querySelector:key=>key==='#geoStatus'?status:null}
  const position={coords:{latitude:-26.771,longitude:-65.242,accuracy:6}}
  const calls=[]
  const gps={getCurrentPosition:(success,failure)=>calls.push({success,failure})}
  const start=()=>locateRequest(form,draft,zones,gps)
  start()
  assert.ok(form.dataset.locating)
  picker.value='b'
  chooseZone(form,draft)
  calls[0].success({coords:{latitude:zones[0].lat,longitude:zones[0].lon}})
  assert.equal(picker.value,'b')
  assert.equal(requestPayload(draft,zones[1]).lat,zones[1].lat)
  start()
  start()
  calls[2].success(position)
  calls[1].failure()
  assert.equal(draft.lat,position.coords.latitude)
  assert.equal(draft.zone_id,'b')
  assert.match(status.textContent,/GPS activo/)
  start()
  calls[3].failure()
  assert.equal(draft.lat,null)
  assert.equal(draft.lon,null)
  assert.equal(form.dataset.locating,undefined)
  start()
  calls[4].success({coords:{latitude:0,longitude:0}})
  assert.equal(picker.value,'')
  assert.match(status.textContent,/fuera de cobertura/)
  assert.throws(()=>requestPayload(draft,zones[0]),/localidad/)
})

test('el detalle refleja los permisos y el paso siguiente desde la propuesta hasta la reseña', async t => {
  const {session}=await fixture(t)
  const driver=await session('driver'),provider=await session('provider'),admin=await session('admin')
  const second=await session('second')
  const path=await createJob(driver)
  async function view(client){
    return detail({
      state:await client.api('/api/state'),money:v=>'ARS_'+v,
      status:v=>v, date:v=>v, esc:v=>String(v).replaceAll('<','&lt;')
    },await client.api(path))
  }
  assert.match(await view(provider),/data-pa-form="quote"/)
  const quote=await provider.api(path+'/quotes',{...offer,note:'<img> en repuestos'})
  const alternative=await second.api(path+'/quotes',{...offer,labor:2_400_000})
  assert.doesNotMatch(await view(provider),/data-pa-form="quote"|data-op="accept"|ARS_4900000/)
  const proposals=await view(driver)
  assert.match(proposals,/data-op="accept"/)
  assert.match(proposals,/Elegir por ARS_5000000/)
  assert.ok(proposals.includes(alternative.id)&&proposals.indexOf(alternative.id)<proposals.indexOf(quote.id))
  assert.doesNotMatch(proposals,/<img>|data-op="messages"/)
  await driver.api(path+'/accept',{quote_id:quote.id,payment:'transfer'})
  assert.match(await view(driver),/Pago directo · Transferencia/)
  assert.match(await view(provider),/Comisión ARS_350000/)
  assert.doesNotMatch(await view(admin),/data-op="messages"/)
  for(const status of ['en_route','arrived','working','completed']){
    assert.match(await view(provider),new RegExp('name="status" value="'+status+'"'))
    await provider.api(path+'/status',{status})
    assert.doesNotMatch(await view(driver),/data-op="status"/)
  }
  assert.doesNotMatch(await view(provider),/data-op="status"|data-op="review"/)
  assert.match(await view(driver),/data-op="review"/)
  await driver.api(path+'/review',{stars:5,body:'Llegó a tiempo'})
  assert.match(await view(provider),/5 de 5 · Excelente/)
  assert.doesNotMatch(await view(driver),/data-op="review"/)
})

// Usamos el ciclo real de actualización y la API en memoria. Los únicos dobles
// son el reloj, los nodos mínimos de la pantalla y el transporte del navegador.
test('al actualizar una cancelación se conserva el chat en lectura y al suspender se retira el detalle', async t => {
  const {session}=await fixture(t)
  const driver=await session('driver'),provider=await session('provider'),admin=await session('admin')
  const path=await createJob(driver)
  await contractJob(driver,provider,path)
  await driver.api(path+'/messages',{body:'Estoy junto al portón <verde>'})
  const drawn=Promise.withResolvers()
  const main={
    querySelector:selector=>selector.includes('data-dirty')?{}:null,
    set innerHTML(value){this.html=value;drawn.resolve()}
  }
  const modal={open:false,addEventListener(){},close(){}}
  const nodes={'#main':main,'#modal':modal,'#head':{}}
  const dom={
    document:{querySelector:s=>nodes[s],addEventListener(){}},
    window:{addEventListener(){}},location:{hash:'#job/'+path.split('/').at(-1)}
  }
  for(const [key,value] of Object.entries(dom)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
    Object.defineProperty(globalThis,key,{configurable:true,value})
  }
  let poll
  t.mock.method(globalThis,'setInterval',fn=>{poll=fn})
  const networkFetch=globalThis.fetch
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url instanceof URL)return networkFetch(url,options)
    const {body,status}=await provider.raw(url)
    return Response.json(body,{status})
  })
  await import('../public/app.js?actualizacion')
  await drawn.promise
  assert.ok(main.html.includes(driver.user.phone))
  assert.match(main.html,/Referencia privada 927/)
  await driver.api(path+'/status',{status:'cancelled'})
  await poll()
  assert.match(main.html,/No se generó comisión/)
  assert.match(main.html,/Estoy junto al portón &lt;verde&gt;/)
  assert.ok(!main.html.includes(driver.user.phone))
  assert.doesNotMatch(main.html,/Referencia privada 927|data-op="messages"|data-op="status"/)
  await admin.api('/api/admin/approve',{id:provider.user.id,approved:0})
  await poll()
  assert.match(main.html,/No tenés permiso/)
  assert.doesNotMatch(main.html,/Estoy junto|Fiat Palio/)
})
