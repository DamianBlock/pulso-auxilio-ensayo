import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as next} from 'node:timers/promises'
import {conectarUbicacion,chooseZone,reverseStreet,nearestZone} from '../public/ubicacion.js'

const zones=[
  {id:'a',lat:-26.7335,lon:-65.2592,radius_km:9},
  {id:'b',lat:-26.7719,lon:-65.2426,radius_km:5}
]
function fixture(reverse=async()=> 'Calle de prueba 100'){
  const callbacks=[],stops=[],moved=[],draft={zone_id:'a'}
  const control=()=>({value:'',textContent:'',addEventListener(k,fn){this[k]=fn}})
  const fields=Object.fromEntries(['#geoStatus','[data-mapa]','[data-calle]','[data-direccion]',
    '[data-coords]','[data-gps-label]','[data-act="gps"]'].map(key=>[key,control()]))
  const address=control(),picker={value:'a'}
  const form={dataset:{},isConnected:true,addEventListener(){},querySelector:k=>fields[k],
    elements:{zone_id:picker,address}}
  const gps={watchPosition(ok,bad,options){
    assert.ok(options.enableHighAccuracy)
    assert.equal(options.maximumAge,0)
    return callbacks.push({ok,bad})-1
  },clearWatch:id=>stops.push(id)}
  let touch,removed=false
  const ui=conectarUbicacion(form,draft,zones,{reverse,mapFactory(root,center,onPoint,onStart){
    touch=p=>{onStart();onPoint(p)}
    return {centrar:p=>moved.push(p),destruir:()=>{removed=true}}
  }})
  const emit=(lat,lon,time=1,index=0)=>callbacks[index].ok({coords:{latitude:lat,longitude:lon,accuracy:9},timestamp:time})
  return {ui,draft,form,fields,callbacks,stops,moved,picker,address,touch,emit,start:()=>ui.locate(gps),removed:()=>removed}
}

test('GPS en vivo solo al tocar, ajusta la zona, no transmite una serie de posiciones y se detiene al revisar',async()=>{
  const requests=[]
  const f=fixture(async p=>{requests.push(p);return 'Calle de prueba 100'})
  assert.equal(f.callbacks.length,0)
  f.start()
  assert.ok(f.form.dataset.locating)
  f.emit(-26.77191,-65.24265,3)
  await next()
  assert.equal(f.picker.value,'b')
  assert.equal(f.form.dataset.locating,undefined)
  assert.equal(f.address.value,'Calle de prueba 100')
  f.emit(-26.77199,-65.24270,4)
  f.emit(-26.74120,-65.24920,2)
  // El primer movimiento centra la localidad mientras se obtiene la señal.
  assert.deepEqual(f.moved.map(p=>p.lat),[zones[0].lat,-26.77191,-26.77199])
  assert.equal(f.draft.lat,-26.77199)
  assert.equal(requests.length,1)
  f.ui.pause()
  f.emit(-26.762,-65.247,6)
  assert.equal(f.draft.lat,-26.77199)
  assert.deepEqual(f.stops,[0])
  f.ui.destroy()
  assert.ok(f.removed())
})

test('elegir en el mapa detiene el GPS y descarta una respuesta de calle que llegó tarde',async()=>{
  let done
  const f=fixture(()=>new Promise(r=>{done=r}))
  f.start()
  f.emit(-26.77192,-65.2426)
  f.touch({lat:-26.73351,lon:-65.25921})
  done('Una dirección atrasada')
  await next()
  assert.deepEqual(f.stops,[0])
  assert.match(f.address.value,/-26.73351/)
  assert.equal(f.draft.zone_id,'a')
  f.emit(-26.7719,-65.2426,4)
  assert.equal(f.draft.zone_id,'a')
  f.picker.value='b'
  chooseZone(f.form,f.draft)
  assert.equal(f.address.value,'')
  assert.equal(f.draft.lat,null)
  assert.equal(f.moved.at(-1).id,'b')
})

test('una referencia escrita a mano siempre prevalece y un permiso rechazado permite usar el mapa',async()=>{
  let done
  const f=fixture(()=>new Promise(r=>{done=r}))
  f.start()
  f.emit(-26.7719,-65.2426)
  f.address.value='Junto al portón'
  f.address.input()
  done('Otra calle')
  await next()
  f.callbacks[0].bad({code:1})
  assert.match(f.fields['#geoStatus'].textContent,/permiso/)
  assert.deepEqual(f.stops,[0])
  f.touch({lat:-26.73,lon:-65.26})
  assert.equal(f.address.value,'Junto al portón')
  assert.equal(f.draft.lat,-26.73)
  f.touch({lat:0,lon:0})
  assert.equal(f.picker.value,'')
  assert.equal(f.draft.lat,null)
  assert.match(f.fields['#geoStatus'].textContent,/fuera de cobertura/)
  assert.equal(nearestZone({lat:NaN,lon:3},zones),undefined)
})

test('se conserva el punto si falla la sugerencia y la búsqueda manual se puede reintentar',async()=>{
  let n=0
  const f=fixture(async()=>{if(!n++)throw Error('Sin red');return 'Calle ejemplo 200'})
  f.start()
  f.emit(-26.7719,-65.2426)
  await next()
  assert.match(f.address.value,/Punto de encuentro/)
  assert.match(f.fields['[data-direccion]'].textContent,/No encontramos/)
  f.fields['[data-calle]'].click()
  await next()
  assert.equal(f.address.value,'Calle ejemplo 200')
  assert.deepEqual(f.stops,[0])
})

test('la consulta de calles omite credenciales, redondea el punto y omite resultados alejados',async t=>{
  const point={lat:-26.77191,lon:-65.24261}
  const native=globalThis.fetch
  t.after(()=>{globalThis.fetch=native})
  globalThis.fetch=async(url,opts)=>{
    const u=new URL(url)
    assert.equal(u.origin,'https://photon.komoot.io')
    assert.equal(u.searchParams.get('lat'),'-26.7719')
    assert.equal(u.searchParams.get('lon'),'-65.2426')
    assert.equal(opts.credentials,'omit')
    return {ok:true,json:async()=>({features:[
      {geometry:{coordinates:[0,0]},properties:{street:'Lejos'}},
      {geometry:{coordinates:[point.lon,point.lat]},properties:{street:'Calle Uno',housenumber:'345',city:'Localidad'}}
    ]})}
  }
  assert.equal(await reverseStreet(point),'Calle Uno 345 Localidad')
})
