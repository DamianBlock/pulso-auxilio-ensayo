import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trasladoHTML,conectarTraslado,distanciaTraslado,validarTraslado,calcularRuta,buscarCalles} from '../public/traslado.js'
import {requestPayload,newRequest} from '../public/app.js'
import {locateRequest,chooseZone} from '../public/ubicacion.js'
import {setImmediate} from 'node:timers/promises'
const z={id:'tf',name:'Tafí Viejo',radius_km:9,lat:-26.7335,lon:-65.2592}
const a={lat:z.lat,lon:z.lon},b={lat:z.lat-.02,lon:z.lon}
function construir(d,consultar){
  class Nodo extends EventTarget{
    value=''
    dataset={}
    isConnected=true
    setAttribute(k,v){this[k]=v}
    replaceChildren(){this.textContent=''}
    click(){this.dispatchEvent(new Event('click'))}
    scrollIntoView(){}
  }
  const nodes=new Map()
  const $=s=>{if(!nodes.has(s))nodes.set(s,new Nodo());return nodes.get(s)}
  const f=$('form')
  f.elements={zone_id:$('zona'),address:$('origen'),destination_address:$('destino')}
  f.elements.zone_id.value=z.id
  f.querySelector=$
  let press
  const paths=[]
  const ctl=conectarTraslado(f,d,[z],{consultar,mapFactory(root,c,onPoint,before){
    press=p=>{before();onPoint(p)}
    return {centrar(){},destruir(){},trazar(...args){paths.push(args)}}
  }})
  return {f,$,ctl,press,paths}
}
test('grúa · muestra dos campos accesibles y valida la distancia antes de enviar',()=>{
  const html=trasladoHTML({},'',v=>v||'',()=>'' )
  for(const key of ['address','destination_address'])assert.ok(html.includes('name="'+key+'"'))
  for(const [tag] of html.matchAll(/<button[^>]*>/g))assert.match(tag,/type="button"/)
  const d=newRequest('tow',z.id)
  assert.throws(()=>requestPayload(d,z),/origen/)
  Object.assign(d,a)
  assert.throws(()=>validarTraslado(d),/destino/)
  Object.assign(d,{destination_lat:a.lat,destination_lon:a.lon})
  assert.throws(()=>validarTraslado(d),/20 m/)
  d.destination_lat=b.lat
  assert.match(distanciaTraslado(d),/línea recta/)
  const id=requestPayload(d,z).request_id
  d.route_m=3000
  assert.equal(distanciaTraslado(d),'3 km por calles')
  assert.notEqual(requestPayload(d,z).request_id,id)
})
test('marcar destino preserva el origen, frena el GPS y descarta una ruta anterior que llega tarde',async()=>{
  const d=newRequest('tow',z.id)
  let resolver,fix,stop
  const {f,$,ctl,press,paths}=construir(d,()=>new Promise(done=>{resolver=done}))
  locateRequest(f,d,[z],{watchPosition(fn){fix=fn;return 47},clearWatch(id){stop=id}})
  f.elements.address.value='Prueba de origen'
  fix({coords:{latitude:a.lat,longitude:a.lon}})
  $('[data-modo="B"]').click()
  assert.equal(stop,47)
  press(b)
  assert.equal(d.lat,a.lat)
  assert.equal(d.destination_lat,b.lat)
  assert.match($('[data-distancia]').textContent,/recta/)
  $('[data-ruta]').click()
  assert.throws(()=>ctl.validar(),/cálculo/)
  const c={lat:b.lat,lon:b.lon-.003}
  press(c)
  resolver({m:3000,puntos:[a,b]})
  await setImmediate()
  assert.equal(d.route_m,undefined)
  assert.equal(d.destination_lon,c.lon)
  assert.equal(f.elements.address.value,'Prueba de origen')
  assert.deepEqual(paths.at(-1).slice(0,2),[a,c])
  ctl.validar()
  ctl.destroy()
})
test('cambiar de localidad quita la distancia previa y mantiene el destino',()=>{
  const d=newRequest('tow',z.id)
  const {ctl,$,f}=construir(d)
  ctl.example()
  const destino=d.destination_lon
  chooseZone(f,d)
  assert.equal(d.destination_lon,destino)
  assert.equal($('[data-ruta]').disabled,true)
  assert.match($('[data-distancia]').textContent,/origen/)
  ctl.destroy()
})
test('ejemplo de grúa llena ambos puntos con una única acción y mantiene la avería',()=>{
  const d={...newRequest('tow',z.id),description:'No se mueve'}
  const {ctl,paths,f}=construir(d)
  ctl.example()
  ctl.validar()
  assert.ok(f.elements.address.value&&f.elements.destination_address.value)
  assert.ok(paths.at(-1)[3])
  assert.equal(d.description,'No se mueve')
  ctl.destroy()
})
test('consulta de calles usa solo coordenadas redondeadas y rechaza desvíos y respuestas incompletas',async t=>{
  const save=globalThis.fetch
  t.after(()=>{globalThis.fetch=save})
  let payload
  globalThis.fetch=async(url,opt)=>{
    assert.equal(opt.credentials,'omit')
    assert.equal(new URL(url).origin,'https://router.project-osrm.org')
    assert.ok(!url.includes('123456')&&!url.includes('secreto'))
    return {ok:true,json:async()=>payload}
  }
  payload={code:'Ok',routes:[{distance:3012.1,geometry:{coordinates:[[a.lon,a.lat],[b.lon,b.lat]]}}]}
  assert.equal((await calcularRuta({...a,address:'secreto'},b)).m,3012)
  payload.routes[0].distance=5000000
  await assert.rejects(calcularRuta(a,b))
  payload.routes=[]
  await assert.rejects(calcularRuta(a,b))
})
test('búsqueda manual de dirección conserva solo respuestas válidas y cercanas',async t=>{
  const save=globalThis.fetch
  t.after(()=>{globalThis.fetch=save})
  globalThis.fetch=async url=>{
    assert.equal(new URL(url).searchParams.get('q'),'Taller ficticio')
    return {ok:true,json:async()=>({features:[{geometry:{coordinates:[0,0]},properties:{name:'Lejos'}},{geometry:{coordinates:[b.lon,b.lat]},properties:{name:'Taller'}}]})}
  }
  const found=await buscarCalles('Taller ficticio',a)
  assert.deepEqual(found,[{...b,label:'Taller'}])
})
