import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requestHints,serviceCatalog} from '../public/app.js'
import {command,panel,quoteForm,serviceGroups} from '../public/panels.js'
import {icon} from '../public/icons.js'
import {SERVICES,TRANSPORTS,VEHICLE_TYPES} from '../src/util.mjs'

const newKeys=['locksmith','fuel','parts','electrical','scan','wash','accessories']
const links=html=>Array.from(html.matchAll(/href="#request\/([a-z]+)"/g),m=>m[1])
const profile={zone_id:'centro',vehicle_types:['car'],services:['tire'],transport:'unspecified'}
const ctx={tab:'profile',money:String,state:{
  services:SERVICES,vehicle_types:VEHICLE_TYPES,transports:TRANSPORTS,
  user:{role:'provider'},profile,settings:{commission_enabled:1,commission_bps:1000},
  zones:[{id:profile.zone_id,name:'Centro',active:1,lat:-26.74,lon:-65.25}]
}}

test('las doce tarjetas tienen íconos distintos, texto y un filtro por grupo sin perder opciones',()=>{
  const all=serviceCatalog(SERVICES)
  const keys=Object.keys(SERVICES)
  assert.equal(keys.length,12)
  assert.deepEqual(links(all).sort(),keys.sort())
  assert.equal(new Set(keys.map(key=>icon(key))).size,12)
  for(const key of keys){
    assert.match(icon(key),/<(?:path|circle|rect)\b/)
    assert.ok(all.includes('<h3>'+SERVICES[key]+'</h3>'))
  }
  assert.doesNotMatch(all,/<p><\/p>|undefined/)
  const groups=serviceGroups(SERVICES)
  assert.deepEqual(groups.map(g=>g.label),['Auxilio','Taller','Cuidado'])
  for(const group of groups){
    const html=serviceCatalog(SERVICES,group.id)
    assert.equal(group.keys.length,4)
    assert.deepEqual(links(html),group.keys)
    assert.equal(html.match(/aria-pressed="true"/g).length,1)
    assert.ok(html.includes('data-group="'+group.id+'" aria-pressed="true"'))
  }
  const reduced=serviceCatalog({fuel:'<etiqueta>'},'care')
  assert.deepEqual(links(reduced),['fuel'])
  assert.ok(reduced.includes('&lt;etiqueta&gt;'))
})

test('cada servicio trae un modelo y una descripción de práctica según vehículo',()=>{
  const descriptions=new Set()
  for(const key of Object.keys(SERVICES)){
    for(const type of ['car','moto']){
      const hint=requestHints(key,type)
      assert.ok(hint.vehicle.length>=2&&hint.vehicle.length<=100)
      assert.equal(hint.model,'Ej. '+hint.vehicle)
      assert.ok(hint.description.length>=3&&hint.description.length<=800)
      descriptions.add(hint.description)
    }
  }
  assert.equal(descriptions.size,24)
  assert.match(requestHints('fuel','moto').description,/litros/)
  assert.match(requestHints('parts','car').description,/escobillas/)
})

test('las fichas anteriores requieren declarar el traslado para sumar servicios y los presupuestos orientan el desglose',async()=>{
  const html=await panel(ctx)
  const shown=Array.from(html.matchAll(/name="services" value="([a-z]+)"/g),m=>m[1])
  assert.deepEqual(shown,links(serviceCatalog(SERVICES)))
  function save(keys,transport){
    const data=new FormData()
    data.set('zone_id',profile.zone_id)
    data.set('vehicle_types','car')
    data.set('transport',transport)
    data.set('schedule','Lunes a viernes')
    data.set('radius_km','10')
    for(const k of keys)data.append('services',k)
    return command(ctx,'profile','',data)[1]
  }
  assert.equal(save(['tire'],'unspecified').transport,'unspecified')
  assert.throws(()=>save([],'moto'),/al menos un servicio/)
  assert.throws(()=>save(['desconocido'],'moto'),/servicios seleccionados/)
  for(const key of newKeys){
    assert.throws(()=>save(['tire',key],'unspecified'),/cómo llegás/)
    const quote=quoteForm(ctx,{id:'pedido',vehicle_type:'car',service:key})
    assert.doesNotMatch(quote,/Usá el detalle para explicar cada concepto|undefined/)
    assert.match(quote,/name="eta_min"[^>]*required/)
  }
  assert.deepEqual(save(newKeys,'moto').services,newKeys)
})
