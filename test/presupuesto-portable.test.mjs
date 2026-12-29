import test from 'node:test'
import assert from 'node:assert/strict'
import {detail} from '../public/detail.js'
import {botonPresupuesto,descargarPresupuesto,presupuestoPDF} from '../public/presupuesto.js'

const state={pilot:true,user:{id:'cliente',role:'driver'},services:{tire:'Gomería móvil'},settings:{cash_enabled:1}}
const ctx={state,esc:s=>String(s).replaceAll('<','&lt;'),date:String,money:String,status:String}
const created_at='2026-12-29T17:30:00.000Z'
const job={id:'pedido-001',driver_id:'cliente',service:'tire',vehicle:'Auto de prueba',status:'open',address:'Calle privada',counterparty_phone:'3810001111'}
const q={id:'cotizacion-02',job_id:job.id,provider_id:'prestador',provider_name:'Taller de prueba',created_at,eta_min:20,
  travel:400000,labor:200000,materials:100025,parts:0,other:0,extra:0,total:700025,note:'Revisión y auxilio'}
const sample={job,quotes:[q],contract:null,events:[],messages:[{body:'Conversación privada'}],incidents:[]}
const accepted={...sample,job:{...job,provider_id:q.provider_id,status:'accepted'},contract:{
  job_id:job.id,provider_id:q.provider_id,quote_id:q.id,total:q.total,created_at,payment:'cash',terms:{commission_bps:1000}
}}
const read=pdf=>new TextDecoder().decode(pdf)
const text=pdf=>Array.from(read(pdf).matchAll(/<([0-9a-f]+)> Tj/g),m=>Buffer.from(m[1],'hex').toString('latin1')).join('\n')

test('Presupuesto individual en PDF solo en el piloto, con detalle y centavos, sin incluir datos del encuentro',()=>{
  assert.match(detail(ctx,sample),/Descargar presupuesto en PDF/)
  assert.doesNotMatch(detail({...ctx,state:{...state,pilot:false}},sample),/descargar-presupuesto/)
  const pdf=presupuestoPDF(state,sample,q.id),raw=read(pdf),words=text(pdf)
  assert.match(raw,/^%PDF-1.4/)
  const start=Number(raw.match(/startxref\n(\d+)/)[1])
  assert.equal(raw.slice(start,start+4),'xref')
  assert.match(words,/Gomería móvil/)
  assert.match(words,/cotizacion-02/)
  assert.match(words,/Desplazamiento[\s\S]*Mano de obra[\s\S]*Materiales/)
  assert.match(words,/7\.000,25/)
  assert.match(words,/sin valor fiscal/)
  assert.doesNotMatch(words,/Conversación privada|Calle privada|3810001111/)
  const max={...q,travel:0,labor:Number.MAX_SAFE_INTEGER,materials:0,total:Number.MAX_SAFE_INTEGER}
  assert.ok(text(presupuestoPDF(state,{...sample,quotes:[max]},q.id)).includes('90.071.992.547.409,91'))
})

test('El acuerdo conserva el total original e incluye solo adicionales aceptados, con paginado y texto inerte',()=>{
  const approved={id:'extra-1',description:'Trabajo adicional',status:'accepted',labor:10000,materials:125,decided_at:created_at}
  const additions=[approved,{...approved,status:'pending',description:'Pendiente privado'},{...approved,status:'rejected',description:'Rechazado privado'}]
  const data={...accepted,additions,settlement:{total:710150}}
  assert.match(detail(ctx,data),/Total original/)
  assert.match(detail(ctx,data),/Descargar acuerdo en PDF/)
  const words=text(presupuestoPDF(state,data,q.id))
  assert.match(words,/Total original\n\$ 7\.000,25/)
  assert.match(words,/Trabajo adicional/)
  assert.match(words,/Total con adicionales aprobados\n\$ 7\.101,50/)
  assert.doesNotMatch(words,/Pendiente privado|Rechazado privado/)
  assert.throws(()=>presupuestoPDF(state,{...data,settlement:{total:710151}},q.id),/Actualizá/)
  const note=') /JavaScript (alert(1)) endstream\n</script> contacto@ejemplo.test 3810002222'
  const long={...data,quotes:[{...q,note}],additions:Array.from({length:10},()=>({...approved,description:'A'.repeat(300)})),settlement:{total:801275}}
  const pdf=presupuestoPDF(state,long,q.id)
  assert.doesNotMatch(read(pdf),/\/JavaScript|<\/script>|alert\(1\)/)
  assert.match(text(pdf),/Hoja 2/)
  assert.doesNotMatch(text(pdf),/contacto@ejemplo\.test|3810002222/)
  assert.match(text(pdf),/8\.012,75/)
  assert.match(text(presupuestoPDF(state,{...accepted,job:{...accepted.job,status:'cancelled'}},q.id)),/Pedido cancelado/)
})

test('Revalida el recurso antes de descargar y rechaza roles ajenos, oferta distinta y pantalla obsoleta',async()=>{
  for(const user of [null,{id:'otro',role:'driver'},{id:'otro',role:'provider'}]){
    assert.equal(botonPresupuesto({...state,user},sample,q),'')
    assert.throws(()=>presupuestoPDF({...state,user},sample,q.id))
  }
  assert.throws(()=>presupuestoPDF(state,{...accepted,contract:{...accepted.contract,quote_id:'otra'}},q.id))
  assert.throws(()=>presupuestoPDF(state,{...sample,quotes:[{...q,job_id:'otro'}]},q.id))
  assert.throws(()=>presupuestoPDF({...state,legal:{pending:true}},sample,q.id))
  const el={isConnected:true,dataset:{pedido:job.id,oferta:q.id}}
  let calls=0
  await assert.rejects(descargarPresupuesto(el,state,async path=>{
    calls++;assert.equal(path,'/api/jobs/pedido-001');throw Error('Sin permiso')
  }),/Sin permiso/)
  assert.equal(calls,1)
  await assert.rejects(descargarPresupuesto({...el,isConnected:false},state,async()=>sample),/Actualizá/)
  await assert.rejects(descargarPresupuesto({...el,dataset:{pedido:'../cuenta',oferta:q.id}},state,async()=>assert.fail()),/Actualizá/)
  assert.ok(botonPresupuesto({...state,user:{role:'provider',id:q.provider_id}},accepted,q))
})
