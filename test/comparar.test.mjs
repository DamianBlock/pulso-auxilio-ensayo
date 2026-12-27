import {test} from 'node:test'
import assert from 'node:assert/strict'
import {detail,ordenarPropuestas,confirmarPropuesta,cancelJob} from '../public/detail.js'

const sample={
  id:'traslado',service:'tow',vehicle:'Moto de prueba',description:'Necesito una grúa',
  zone_name:'Tafí Viejo',status:'open',lat:-26.741,lon:-65.251,address:'Inicio <prueba>',
  destination_lat:-26.752,destination_lon:-65.265,destination_address:'Taller <prueba>',
  tow_estimated:false,tow_km:3.2,route_m:3200
}
function quote(name,travel,eta_min,rating,review_count,can_accept=1){
  return {id:name,provider_name:name,transport:'tow',distance_km:1.2,labor:2400000,
    travel,total:2400000+travel,eta_min,rating,review_count,can_accept,note:'Carga y descarga'}
}
const offers=[
  quote('Vencida',100000,1,5,80,0),quote('Rápida',620000,12,4.3,10),
  {...quote('Conocida',590000,18,4.8,20),demo_rating:true},quote('Económica',500000,30,null,0),
  quote('Otra',580000,20,4.8,2)
]
const esc=v=>String(v).replaceAll('<','&lt;')
function render(job=sample,quotes=offers,role='driver',settings={cash_enabled:true,transfer_enabled:true}){
  const state={user:{role,id:'uno'},settings,services:{tow:'Grúa',battery:'Batería'},transports:{tow:'Grúa'}}
  return detail({state,esc,status:String,date:String,money:value=>'ARS'+value},
    {job,quotes,events:[],messages:[],incidents:[]})
}

test('se comparan solo ofertas habilitadas. Los km del vehículo se diferencian del acercamiento',()=>{
  const html=render()
  assert.match(html,/Origen[\s\S]*Inicio &lt;prueba>[\s\S]*Destino[\s\S]*Taller &lt;prueba>/)
  assert.match(html,/Remolque · 3,2 km por ruta aprox\./)
  assert.match(html,/Acercamiento aprox\. 1,2 km/)
  assert.match(html,/18 min antes[\s\S]*ARS120000 más/)
  assert.match(html,/Menor precio[\s\S]*Económica[\s\S]*Sin calificaciones/)
  assert.match(html,/4,8 de 5 · 20 opiniones de ejemplo/)
  assert.equal(html.match(/data-op="accept"/g).length,4)
  assert.equal(html.match(/Menor demora estimada/g).length,1)
  assert.equal(html.match(/Mejor calificación/g).length,2)
  assert.match(html,/Desplazamiento[\s\S]*Mano de obra[\s\S]*Total[\s\S]*ARS2900000/)
  assert.doesNotMatch(html,/value="Vencida"|<prueba>/)
  assert.doesNotMatch(render(sample,offers.slice(0,2)),/data-orden=|Menor precio|Mejor calificación/)
  assert.doesNotMatch(render(sample,offers,'driver',{}),/data-op="accept"/)
  assert.doesNotMatch(render({...sample,service:'battery'}),/Remolque ·|Destino|Taller/)
})

test('al ordenar se conserva el medio de pago, las no disponibles quedan al final y el orden sobrevive a una actualización',()=>{
  const job={...sample,id:'orden'}
  const html=render(job)
  const lista={children:[...html.matchAll(/<article class="offer([^>]+)>[\s\S]*?<h3>([^<]+)<\/h3>/g)].map(m=>({
    name:m[2],dataset:Object.fromEntries([...m[1].matchAll(/data-(\w+)="(\d+)"/g)].map(([,k,v])=>[k,v]))
  })),append(...items){this.children=items}}
  const leyenda={}
  const panel={dataset:{comparar:job.id},querySelector:s=>s==='[data-ofertas]'?lista:leyenda,
    querySelectorAll:()=>buttons}
  const buttons=['precio','llegada','reputacion'].map(orden=>({
    dataset:{orden},closest:()=>panel,setAttribute(k,v){this[k]=v}
  }))
  const names=()=>lista.children.map(el=>el.name)
  assert.deepEqual(names(),['Económica','Otra','Conocida','Rápida','Vencida'])
  lista.children[2].payment='transfer'
  ordenarPropuestas(buttons[1])
  assert.deepEqual(names(),['Rápida','Conocida','Otra','Económica','Vencida'])
  assert.equal(buttons[1]['aria-pressed'],'true')
  ordenarPropuestas(buttons[2])
  assert.deepEqual(names(),['Conocida','Otra','Rápida','Económica','Vencida'])
  assert.equal(lista.children[0].payment,'transfer')
  assert.equal(buttons[1]['aria-pressed'],'false')
  assert.match(leyenda.textContent,/mejor calificación/)
  const updated=render(job)
  assert.match(updated,/data-orden="reputacion" aria-pressed="true"/)
  assert.ok(updated.indexOf('<h3>Conocida')<updated.indexOf('<h3>Económica'))
  assert.match(render(),/data-orden="precio" aria-pressed="true"/)
  ordenarPropuestas(buttons[0])
  assert.equal(names()[0],'Económica')
})

test('solo el elegido ve el destino y las acciones del remolque separan las dos llegadas',()=>{
  const job={...sample,provider_id:'uno',tow_estimated:true,route_m:null}
  const asProvider=status=>render({...job,status},[offers[1]],'provider')
  const hidden=/Inicio &lt;|Taller &lt;|-26\.752|-26\.741|data-op="accept"/
  assert.doesNotMatch(asProvider('open'),hidden)
  assert.doesNotMatch(asProvider('cancelled'),hidden)
  assert.match(asProvider('open'),/3,2 km en línea recta/)
  assert.match(asProvider('accepted'),/Taller &lt;prueba>[\s\S]*-26\.752/)
  assert.match(asProvider('en_route'),/Confirmar llegada al vehículo/)
  assert.match(asProvider('arrived'),/Iniciar remolque/)
  assert.match(asProvider('working'),/Confirmar entrega y finalizar/)
})

test('antes de confirmar se identifica prestador, total, pago, alcance y límite de cancelación',()=>{
  const form={closest:()=>({querySelector:s=>({textContent:s==='h3'?'Grúa ficticia':'$ 37.000'})})}
  assert.match(confirmarPropuesta(form,'transfer',false),/Grúa ficticia por \$ 37.000 por transferencia[\s\S]*contacto[\s\S]*inicie el viaje/)
  assert.match(confirmarPropuesta(form,'cash',true),/Simular[\s\S]*efectivo[\s\S]*No habrá cobros/)
  let formHtml=''
  const modal={querySelector:()=>({elements:{cancel_reason:{addEventListener(){}}},querySelectorAll:()=>[]})}
  const dialog=(_,html)=>{formHtml=html}
  const cancel=stage=>cancelJob({dataset:{id:'orden',stage,role:'driver',servicio:'tow'}},dialog,modal,esc)
  cancel('en_route')
  assert.equal(formHtml,'')
  cancel('accepted')
  assert.match(formHtml,/El chat pasa a solo lectura[\s\S]*no cobra por cancelar[\s\S]*Necesito cambiar el recorrido/)
  const enRoute=render({...sample,status:'en_route'})
  assert.doesNotMatch(enRoute,/data-act="cancel-job"/)
  assert.match(enRoute,/Informar un problema/)
})
