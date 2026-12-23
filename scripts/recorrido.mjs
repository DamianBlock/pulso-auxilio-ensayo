import {serviceBike as bike} from '../public/icons.js'
import {readFile,writeFile} from 'node:fs/promises'
import {start} from '../src/server.mjs'
import {jobsApi} from '../src/jobs.mjs'
import {management} from '../src/management.mjs'
import {SERVICES} from '../src/util.mjs'
import assert from 'node:assert/strict'

// Cada alternativa se obtiene cerrando un trabajo en una instancia aislada.
// Solo se exportan los datos ficticios de la comparación. No se exportan
// teléfonos, direcciones, identificadores, sesiones, ubicaciones ni bases.
async function scenario(type,index){
  const app=await start({demo:true,example:true,listen:false,filename:':memory:',url:''})
  try{
    return await app.db.transaction(async db=>{
      const driver=await db.get("SELECT id,role FROM users WHERE role='driver'")
      const {id}=await db.get("SELECT id FROM jobs WHERE driver_id=? AND vehicle_type=? AND status='open'",driver.id,type)
      const path='/api/jobs/'+id
      const post=(user,op,body)=>jobsApi({db,user,method:'POST',body,path:path+'/'+op})
      const {job,quotes}=await jobsApi({db,user:driver,method:'GET',path})
      const q=quotes.sort((a,b)=>a.total-b.total)[index]
      const provider=await db.get('SELECT id,role FROM users WHERE id=?',q.provider_id)
      await post(driver,'accept',{quote_id:q.id,payment:'cash'})
      for(const status of ['en_route','arrived','working','completed'])await post(provider,'status',{status})
      const {contract}=await jobsApi({db,user:provider,method:'GET',path})
      const {balance}=await management({db,user:provider,method:'GET',path:'/api/account'})
      assert.equal(contract.commission,balance)
      assert.equal(contract.total,q.total)
      assert.equal(job.vehicle_type,type)
      assert.ok(['moto','van'].includes(q.transport))
      return {zone:job.zone_name,vehicle:job.vehicle,service:SERVICES[job.service],
        description:job.description,name:q.provider_name,transport:q.transport==='moto'?'moto':'camioneta',
        mins:q.eta_min,travel:q.travel,labor:q.labor,parts:q.parts,materials:q.materials,base:contract.base,
        total:contract.total,fee:balance,bps:contract.terms.commission_bps}
    })
  }finally{await app.close()}
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function ars(value){
  const n=BigInt(value)
  return '$ '+(n/100n).toLocaleString('es-AR')+(n%100n?','+String(n%100n).padStart(2,'0'):'')
}
const row=(label,value)=>`<div class="line"><span>${esc(label)}</span><b>${esc(value)}</b></div>`
const link=(href,label)=>`<a class="btn" href="#${href}">${esc(label)} <span aria-hidden="true">→</span></a>`
const breakdown=o=>row('Desplazamiento',ars(o.travel))+row('Mano de obra',ars(o.labor))+
  (o.materials?row('Aceite · materiales',ars(o.materials)):'')+
  row(o.materials?'Filtro · repuestos':'Repuestos',ars(o.parts))

const nav=type=>`<nav aria-label="Vehículo de Inés"><b>Vehículo de Inés</b><div>${
  [['moto','Moto'],['auto','Auto']].map(([key,label])=>`<a href="#${key}"${type===key?' aria-current="true"':''}>${label}</a>`).join('')
}</div></nav>`

async function example(type,illustration){
  const key=type==='moto'?'moto':'auto'
  const quotes=[await scenario(type,0),await scenario(type,1)]
  const [cheap,fast]=quotes
  assert.ok(cheap.total<fast.total&&cheap.mins>fast.mins)
  const screen=(id,content)=>`<section class="screen" id="${id}" tabindex="-1">${nav(key)}${content}</section>`
  const option=(o,i)=>`<article>
    <div class="line"><span class="pill">${i?'Menor demora':'Menor precio'}</span><strong>${o.mins} min</strong></div>
    <div><h3>${esc(o.name)}</h3><p class="transport">Llega en ${esc(o.transport)}</p></div>
    <div class="amount">${ars(o.total)}</div>
    <div class="list">${breakdown(o)}</div>${link(key+'-viaje-'+i,'Elegir esta propuesta')}</article>`
  const stages=(o,i)=>screen(key+'-viaje-'+i,`
    <p class="kicker">02 / 03 · Prestador</p><h2>Trabajo asignado a ${esc(o.name)}</h2>
    <p>Inés eligió tu propuesta por ${ars(o.total)} para su ${esc(o.vehicle)}. Ahora pueden coordinar el encuentro por chat.</p>
    <div class="grid"><article><h3>Seguimiento del servicio</h3>
    <ol><li>Inés eligió la propuesta</li><li>Saliste en ${esc(o.transport)} con las herramientas</li><li>Llegaste al lugar</li><li>Empezaste el trabajo</li></ol>
    <p>En la aplicación, el prestador confirma cada etapa por separado.</p></article>
    <article><h3>Presupuesto elegido</h3><div class="list">${breakdown(o)}${row('Total acordado',ars(o.total))}</div>
    <p>En este ejemplo, Inés paga en efectivo directamente al prestador.</p>
    ${link(key+'-cierre-'+i,'Simular la finalización')}</article></div>`)+
    screen(key+'-cierre-'+i,`
    <p class="kicker">03 / 03 · Administración</p><h2>Servicio finalizado</h2>
    <p>El cierre genera un solo cargo para ${esc(o.name)}. Inés ya puede calificar el trabajo.</p>
    <div class="grid"><article><h3>Cálculo de la comisión</h3><div class="list">
    ${row('Desplazamiento',ars(o.travel))}${row('Mano de obra',ars(o.labor))}${row('Base de cálculo',ars(o.base))}
    ${row('Comisión del '+String(o.bps/100).replace('.',',')+' %',ars(o.fee))}</div>
    <p>Los ${ars(BigInt(o.parts)+BigInt(o.materials))} de ${o.materials?'aceite y filtro':'repuestos'} quedan fuera de la base.</p></article>
    <article class="dark"><h3>Saldo a favor de DaleGo</h3><div class="amount">${ars(o.fee)}</div>
    <div class="list">${row('Importe del servicio',ars(o.total))}${row('Luego de la comisión',ars(BigInt(o.total)-BigInt(o.fee)))}</div>
    <p>Este saldo queda pendiente hasta que administración verifique el pago del prestador.</p>
    ${link(key,'Probar la otra propuesta')}</article></div>`)
  return quotes.map(stages).join('')+screen(key,`
    <div class="hero"><div><b>${esc(cheap.zone)} · ${esc(cheap.vehicle)}</b><h1>${esc(cheap.service)}</h1>
    <p>${esc(cheap.description)}</p></div>${illustration}</div>
    <p class="kicker">01 / 03 · Conductora</p><h2>¿Precio o tiempo de llegada?</h2>
    <p>Ayudá a Inés a elegir. ${esc(fast.name)} estima llegar ${cheap.mins-fast.mins} minutos antes por ${ars(BigInt(fast.total)-BigInt(cheap.total))} más.</p>
    <div class="grid">${quotes.map(option).join('')}</div>`)
}

export async function walkthrough(){
  const truck=await readFile(new URL('../public/auxilio.svg',import.meta.url),'utf8')
  const mark=await readFile(new URL('../public/mark.svg',import.meta.url),'utf8')
  return `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>DaleGo · Recorrido sin conexión</title>
<style>
*{box-sizing:border-box}body{margin:0;font:16px/1.46 "Segoe UI",Arial,sans-serif;color:#10233c;background:#f3f6f8}
main{width:min(940px,92%);margin:auto;padding-bottom:30px}
header,footer,nav,.line,.btn,.brand{display:flex;align-items:center;justify-content:space-between;gap:12px}
header{padding:19px 0}.brand{font-size:20px;gap:6px;font-weight:600;letter-spacing:-.05em}.brand b{font-style:italic;font-weight:900}.brand svg{width:37px;height:37px}
h1,h2,h3,p{margin:0}h1,h2,h3,.amount{line-height:1.1;letter-spacing:-.035em}p{color:#4b6076}
nav{border-top:1px solid #d2dde7;padding:15px 0;flex-wrap:wrap}nav div{display:flex;background:#dce5ed;padding:4px;border-radius:14px}
nav a{min-width:90px;text-align:center;padding:10px 16px;border-radius:11px;text-decoration:none}nav a[aria-current]{background:#10233c;color:#c5f55c}
.transport{margin-top:5px;color:#316745;font-size:0.96rem;font-weight:650}
.hero,.dark{background:#10233c;color:white}.hero{position:relative;isolation:isolate;border-radius:23px;padding:28px 4%;overflow:hidden;margin-bottom:24px}
.hero svg{position:absolute;right:0;width:49%;height:100%;top:0;z-index:-1}
.hero div{max-width:50%}.hero p,.dark p{color:#d8e4f1}.hero b,.dark .amount{color:#c5f55c}
h1{font-size:clamp(1.85rem,4vw,2.7rem);margin:11px 0}h2{font-size:clamp(1.65rem,3vw,2.1rem);margin:6px 0 9px}h3{font-size:1.24rem}
.screen{padding-bottom:24px;scroll-margin-top:120px;display:none}#moto,.screen:target{display:block}.screen:target~#moto{display:none}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:17px;margin-top:19px}
article{display:flex;flex-direction:column;gap:15px;background:white;border:1px solid #dce5ec;padding:24px;border-radius:20px;min-width:0}
.amount{font-size:2rem;font-weight:750}.list{display:grid;gap:9px;border-top:1px solid #bdcbd747;padding-top:16px}.line b{white-space:nowrap}
a{font-weight:650;color:inherit}.btn{background:#c5f55c;color:#10233c;padding:14px 17px;border-radius:12px;text-decoration:none;margin-top:auto}.btn:hover{background:#b2e849}a:focus-visible{outline:3px solid #306fdf;outline-offset:3px}
.pill,.kicker{font-size:.83rem;font-weight:700;color:#2a5c42}.kicker{letter-spacing:.075em;text-transform:uppercase}
.pill{padding:6px 12px;border-radius:20px;background:#e5f5cf}ol{display:grid;gap:13px;margin:7px 0;padding-left:24px}li::marker{color:#32664f;font-weight:800}
footer{border-top:1px solid #d2dde7;padding:20px 0;flex-wrap:wrap;font-size:.92rem}footer p{max-width:670px}
@media(max-width:700px){.grid{grid-template-columns:1fr}.hero div{max-width:100%}.hero svg{position:relative;width:90%;height:auto;margin:-5px 0 -20px 10%;display:block}.hero{padding:22px}.brand{font-size:17px}.brand svg{width:29px;height:29px}.pill{font-size:.78rem}article{padding:19px}header{flex-wrap:wrap}nav a{min-width:70px;padding-inline:12px}}
</style></head><body><main>
<header><div class="brand">${mark}<b>DaleGo</b></div><span class="pill">Demo sin conexión</span></header>
${await example('car',truck)}
${await example('moto',bike)}
<footer><p>Recorrido con datos ficticios. No se envían pedidos, mensajes ni pagos. Los tiempos y precios son ilustrativos.</p><a href="#moto">Volver al inicio</a></footer>
</main></body></html>`
}
if(import.meta.main){
  const file=new URL('../PULSO-Auxilio-Recorrido.html',import.meta.url)
  await writeFile(file,await walkthrough(),'utf8')
  console.log('Recorrido sin conexión generado en PULSO-Auxilio-Recorrido.html')
}
