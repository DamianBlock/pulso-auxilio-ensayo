import {test} from 'node:test'
import assert from 'node:assert/strict'
import {quoteForm,command,estimate} from '../public/panels.js'
import {detail} from '../public/detail.js'

const state={pilot:true,settings:{commission_enabled:1,commission_bps:1000,cash_enabled:1},
  services:{maintenance:'Service a domicilio'},vehicle_types:{car:'Auto'},transports:{moto:'Moto'},
  profile:{transport:'moto'},user:{role:'provider',id:'tecnico'}}
const ctx={state,esc:String,date:String,status:String,money:cents=>'ARS '+cents}
const job={id:'pedido',service:'maintenance',status:'open',vehicle_type:'car',vehicle:'Auto de prueba'}
const form=fields=>{
  const data=new FormData()
  for(const [key,value] of Object.entries(fields))data.set(key,String(value))
  return data
}
const prepare=values=>command(ctx,'quote',job.id,form(values))

test('cotización móvil separa el vehículo y la movilidad, y adelanta los conceptos más usados',()=>{
  const html=quoteForm(ctx,job)
  const [top,more]=html.split('<details')
  assert.match(top,/Vehículo a atender<\/dt><dd>Auto[\s\S]*Llegás en<\/dt><dd>Moto/)
  assert.match(top,/name="travel"[\s\S]*name="labor"[\s\S]*name="eta_min"/)
  assert.match(top,/min="1" max="1440"/)
  for(const field of ['extra','materials','parts','other']){
    assert.doesNotMatch(top,new RegExp('name="'+field+'"'))
    assert.ok(more.split('</details>')[0].includes('name="'+field+'"'))
  }
  assert.match(more,/data-pa-estimate="0" role="status"[\s\S]*Total que paga el cliente/)
  assert.match(quoteForm(ctx,{...job,service:'tow'}),/Remolque \(\$\)/)
  for(const [service,field] of [['fuel','materials'],['parts','parts']]){
    const markup=quoteForm(ctx,{...job,service})
    assert.ok(markup.split('<details')[0].includes('name="'+field+'"'))
    assert.equal(markup.split('name="'+field+'"').length,2)
  }
  const demo=quoteForm({...ctx,state:{...state,pilot:false}},job)
  assert.match(demo,/Total al conductor/)
  assert.doesNotMatch(demo,/dg-cotizar/)
})

test('presupuesto rápido conserva centavos y comisión sin sumar materiales o repuestos a la base',()=>{
  const [url,quote]=prepare({travel:'1.000,55',labor:'2,50',materials:'12',parts:'400',extra:'1',other:'0,01',note:'Detalle extra',eta_min:14})
  assert.equal(url,'/api/jobs/pedido/quotes')
  assert.deepEqual(quote,{travel:100055,labor:250,materials:1200,parts:40000,extra:100,other:1,note:'Detalle extra',eta_min:14})
  const preview=estimate(ctx,quote,false)
  assert.match(preview,/Total que paga el cliente<\/dt><dd>ARS 141606/)
  assert.match(preview,/Base comisionable<\/dt><dd>ARS 100405/)
  assert.match(preview,/Comisión estimada \(10,00 %\)<\/dt><dd>ARS 10041/)
  assert.match(preview,/Después de la comisión<\/dt><dd>ARS 131565/)
  assert.throws(()=>prepare({eta_min:3,extra:'200'}),/Aclaraciones/)
  assert.throws(()=>prepare({eta_min:1,labor:'-10'}),/valor positivo/)
  assert.throws(()=>prepare({eta_min:5,labor:'90071992547409,91',travel:'0,01'}),/total supera/)
  for(const eta_min of [0,1441,1.5])assert.throws(()=>prepare({eta_min,travel:'10'}),/minutos/)
})

test('el resumen compara ofertas vigentes y solo indica habilitación cuando la API lo acredita',()=>{
  const driver={...ctx,state:{...state,user:{role:'driver',id:'cliente'}}}
  const offer={id:'a',provider_name:'Moto Norte',transport:'moto',total:2200,eta_min:20,travel:1200,labor:1000,can_accept:1}
  const render=quotes=>detail(driver,{job,quotes,events:[],incidents:[],messages:[]})
  const html=render([offer,{...offer,id:'b',total:3000,travel:2000,eta_min:9,rating:4.8,review_count:2},
    {...offer,id:'x',can_accept:0,total:100,travel:100,labor:0,eta_min:1,rating:5,review_count:4}])
  assert.match(html,/Precio<\/span><strong>ARS 2200/)
  assert.match(html,/Llegada<\/span><strong>9 min/)
  assert.match(html,/Reputación<\/span><strong>4,8 \/ 5/)
  assert.equal(html.match(/Habilitado para este pedido en el piloto/g).length,2)
  assert.doesNotMatch(html,/name="quote_id" value="x"/)
  assert.doesNotMatch(render([{...offer,can_accept:undefined}]),/Habilitado para este pedido/)
})
