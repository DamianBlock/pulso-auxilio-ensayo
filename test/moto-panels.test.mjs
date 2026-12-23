import {test} from 'node:test'
import assert from 'node:assert/strict'
import {command,panel,quoteForm} from '../public/panels.js'
import {SERVICES,TRANSPORTS,VEHICLE_TYPES} from '../src/util.mjs'

const base={zone_id:'zona',services:['maintenance'],lat:-26.74,lon:-65.25,
  radius_km:7,schedule:'9 a 15',bio:'Taller móvil',available:1}
const mixed={...base,vehicle_types:['car','moto'],transport:'moto'}
const provider={...mixed,id:'taller',approved:1,name:'Taller móvil'}
const job={id:'pedido',status:'open',service:'maintenance',vehicle_type:'car',
  vehicle:'Auto de práctica',description:'Cambio de aceite'}
function context(profile=provider){
  return {
    state:{profile,services:SERVICES,transports:TRANSPORTS,vehicle_types:VEHICLE_TYPES,
      zones:[{id:'zona',name:'Tafí Viejo',active:1,lat:base.lat,lon:base.lon}],
      user:{role:'provider'},settings:{commission_bps:1000,commission_enabled:1}},
    jobs:[job],money:String,status:String,date:String
  }
}
function profileCommand(ctx,values){
  const data=new FormData()
  for(const [key,value] of Object.entries(values)){
    for(const x of [value].flat())data.append(key,x)
  }
  return command(ctx,'profile','',data)
}

test('la ficha distingue qué vehículos atiende el prestador y en qué se traslada',async ()=>{
  const ctx=context(null)
  const html=await panel({...ctx,tab:'profile'})
  assert.match(html,/¿Qué vehículos atendés\?/)
  assert.match(html,/¿Cómo llegás al lugar\?/)
  assert.match(html,/name="transport" required/)
  assert.doesNotMatch(html,/name="vehicle_types"[^>]*checked|value="unspecified"/)
  assert.match(html,/value="maintenance"[^>]*>Service a domicilio/)
  const [path,body]=profileCommand(ctx,mixed)
  assert.equal(path,'/api/profile')
  assert.deepEqual(body,mixed)
  const carOnly={...mixed,vehicle_types:['car']}
  assert.deepEqual(profileCommand(ctx,carOnly)[1],carOnly)
  const motoOnly={...mixed,vehicle_types:['moto'],transport:'van',services:['maintenance','tow']}
  assert.deepEqual(profileCommand(ctx,motoOnly)[1],motoOnly)
  assert.throws(()=>profileCommand(ctx,base),/tipo de vehículo/)
  for(const vehicle_types of [[],['moto','otro'],['__proto__']]){
    assert.throws(()=>profileCommand(context(),{...mixed,vehicle_types}),/tipo de vehículo/)
  }
  for(const transport of ['','unspecified','desconocido','toString']){
    assert.throws(()=>profileCommand(ctx,{...mixed,transport}),/cómo llegás/)
  }
  assert.throws(()=>profileCommand(ctx,{...mixed,services:['tow','maintenance']}),/grúa y remolque/)
})

test('editar, pausar y reactivar preservan el traslado en moto y las especialidades de la ficha',async ()=>{
  const ctx=context()
  const html=await panel({...ctx,tab:'profile'})
  assert.match(html,/name="vehicle_types" value="car" checked/)
  assert.match(html,/name="vehicle_types" value="moto" checked/)
  assert.match(html,/option value="moto" selected/)
  assert.match(html,/name="services" value="tow" disabled/)
  assert.match(html,/name="services" value="maintenance" checked/)
  assert.deepEqual(profileCommand(ctx,base)[1],mixed)
  for(const available of [0,1]){
    const [path,body]=command(context({...provider,available}),'availability')
    assert.equal(path,'/api/profile')
    assert.deepEqual(body,{...mixed,available:1-available})
    assert.ok(!('approved' in body))
  }
})

test('pedidos, presupuesto y administración distinguen auto del cliente y traslado en moto',async ()=>{
  const ctx=context()
  const summary=/Vehículos atendidos · Auto y Moto<br>Medio de llegada · Moto/
  const jobs=await panel({...ctx,tab:'jobs'})
  assert.match(jobs,summary)
  assert.match(jobs,/Service a domicilio[\s\S]*>Auto<\/span>/)
  assert.match(quoteForm(ctx,job),/Vehículo del cliente · Auto<br>Tu medio de llegada · Moto/)
  assert.match(quoteForm(ctx,{...job,vehicle_type:'unspecified'}),/Tipo sin informar/)
  const admin={...ctx,state:{...ctx.state,profile:null,user:{role:'admin'}},tab:'providers',
    api:async()=>({providers:[{...provider,balance:0}],exemptions:[]})}
  assert.match(await panel(admin),summary)
})

test('al cambiar a moto se borra la selección de grúa y queda un aviso hasta elegir otro medio',async t=>{
  let change
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document')
  t.after(()=>previous ? Object.defineProperty(globalThis,'document',previous) : delete globalThis.document)
  const document={addEventListener(type,callback){if(type==='change') change=callback}}
  Object.defineProperty(globalThis,'document',{value:document,configurable:true})
  await import('../public/panels.js?movilidad')
  const tow={checked:true,disabled:false}
  const hint={hidden:true}
  const form={querySelector:selector=>({
    'input[name="services"][value="tow"]':tow,'[data-pa-tow]':hint
  })[selector]}
  const target={form,value:'moto',matches:s=>s==='form[data-pa-form="profile"] select[name="transport"]'}
  change({target})
  assert.deepEqual(tow,{checked:false,disabled:true})
  assert.equal(hint.hidden,false)
  target.value='tow'
  change({target})
  assert.deepEqual(tow,{checked:false,disabled:false})
  assert.equal(hint.hidden,true)
})
