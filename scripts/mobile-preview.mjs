import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {openDb} from '../src/db.mjs'
import {bootstrap} from '../src/auth.mjs'
import {jobsApi} from '../src/jobs.mjs'
import {trialQuotes} from '../src/trial.mjs'
import {SERVICES,VEHICLE_TYPES} from '../src/util.mjs'
import {requestHints} from '../public/app.js'
import {serviceGroups} from '../public/panels.js'
import {icon,serviceBike} from '../public/icons.js'

// Cada camino se calcula con el motor de práctica. Solo se muestra una selección
// de datos ficticios, sin enviar al HTML la base, las identidades ni las ubicaciones.
async function simulate(db,actors,zone,service,type,hints,index){
  const driver=actors.get('driver')
  const {id}=await jobsApi({db,user:driver,method:'POST',path:'/api/jobs',body:{
    service,vehicle_type:type,vehicle:hints.vehicle,description:hints.description,
    ...(service==='tow'?{destination_address:'Taller de práctica',destination_lat:zone.lat-0.02,destination_lon:zone.lon,route_m:3000}:{}),
    zone_id:zone.id,lat:zone.lat,lon:zone.lon,address:'Punto de práctica'
  },onCreated:jobId=>trialQuotes(db,actors,jobId,service)})
  const path='/api/jobs/'+id
  const get=()=>jobsApi({db,user:driver,path,method:'GET'})
  const post=(user,action,body)=>jobsApi({db,user,path:path+'/'+action,method:'POST',body})
  const {quotes}=await get()
  const q=quotes.sort((a,b)=>a.total-b.total||a.eta_min-b.eta_min)[index]
  assert.equal(q.can_accept,1)
  const actor=[...actors.values()].find(a=>a.id===q.provider_id)
  await post(driver,'accept',{quote_id:q.id,payment:'cash'})
  for(const status of ['en_route','arrived','working','completed'])await post(actor,'status',{status})
  const {contract:c}=await get()
  const charge=await db.get("SELECT amount FROM ledger WHERE job_id=? AND kind='charge'",id)
  assert.equal(charge.amount,c.commission)
  assert.equal(q.total,c.total)
  assert.ok(['moto','van','tow'].includes(q.transport))
  return {count:quotes.length,total:c.total,base:c.base,fee:c.commission,bps:c.terms.commission_bps,
    name:q.provider_name,transport:{moto:'moto',van:'camioneta',tow:'grúa'}[q.transport],eta:q.eta_min,
    travel:q.travel,labor:q.labor,parts:q.parts,materials:q.materials,note:q.note}
}

const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function money(cents){
  const n=BigInt(cents),rest=n%100n
  return '$ '+(n/100n).toLocaleString('es-AR')+(rest?','+String(rest).padStart(2,'0'):'')
}
const row=(name,cents)=>`<div class="line"><span>${name}</span><b>${money(cents)}</b></div>`
const button=(id,label)=>`<a class="btn" href="#${id}">${label} ${icon('arrow',19)}</a>`
const page=(id,content)=>`<section tabindex="-1" id="${id}">${content}</section>`
const back=(id,text)=>`<a class="back" href="#${id}">${icon('left',17)} ${text}</a>`
const mode=(type,tail='')=>`<nav aria-label="Vehículo">${['moto','car'].map(key=>`<a href="#${key}${tail}"${key===type?' aria-current="page"':''}>${icon(key,24)} ${VEHICLE_TYPES[key]}</a>`).join('')}</nav>`
function home(type,art,zone){
  return page(type,`<div class="hero"><div><strong>${esc(zone.name)} · Tucumán</strong>
    <h1>Auxilio y service <em>para tu ${VEHICLE_TYPES[type].toLowerCase()}</em></h1></div>${art}</div>
    <h2>¿Qué vehículo necesita atención?</h2>${mode(type)}
    <p>Elegí un servicio para comparar presupuestos de ejemplo.</p>
    ${serviceGroups(SERVICES).map(group=>`<h3 class="category">${group.label}</h3><div class="catalog">
    ${group.keys.map(key=>`<a class="tile" href="#${type}-${key}"><span>${icon(key,24)}</span>${esc(SERVICES[key])}${icon('arrow',17)}</a>`).join('')}</div>`).join('')}`)
}
async function servicePage(db,actors,zone,type,service){
  const id=type+'-'+service, title=esc(SERVICES[service]),hints=requestHints(service,type)
  const offers=[]
  do{
    offers.push(await simulate(db,actors,zone,service,type,hints,offers.length))
  }while(offers.length<offers[0].count)
  const provider=o=>`<div class="provider"><strong>${esc(o.name)}</strong><p>Llega en ${o.transport} · ${o.eta} min</p></div>`
  const cards=offers.map((o,i)=>`<article>
    <span class="pill">${offers.length===1?'Única oferta':i?'Menor demora':'Menor precio'}</span>
    ${provider(o)}<b class="amount">${money(o.total)}</b><p>${esc(o.note)}</p>
    <div class="lines">${row('Desplazamiento',o.travel)}${row('Mano de obra',o.labor)}
    ${o.parts?row('Repuestos',o.parts):''}${o.materials?row('Materiales',o.materials):''}</div>
    ${button(id+'-viaje-'+i,'Elegir esta propuesta')}</article>`).join('')
  const choose=page(id,`${back(type,'Cambiar servicio')}${mode(type,'-'+service)}
    <div class="step">01 / 03 · Pedido de práctica</div><h1>${title}</h1>
    <p><b>${esc(hints.vehicle)} · ${esc(zone.name)}</b></p><p>${esc(hints.description)}</p>
    ${service==='tow'?'<p class="hint">Traslado de 3 km hasta un taller de ejemplo. Quien llega en moto no puede ofrecer remolque.</p>':''}
    <div class="grid">${cards}</div>`)
  const rest=offers.map((o,i)=>{
    const ride=page(id+'-viaje-'+i,`${back(id,'Ver presupuestos')}
      <div class="step">02 / 03 · Prestador</div><h1>Contratación simulada</h1>
      <p>${title} · ${esc(hints.vehicle)}</p>
      <article>${provider(o)}${row('Total acordado',o.total)}
      <ol><li>Inés eligió la propuesta</li><li>El prestador salió en ${o.transport}</li><li>Llegó al lugar y empezó el trabajo</li></ol>
      <p>En esta práctica, Inés paga directamente al prestador.</p>
      ${button(id+'-cierre-'+i,'Simular cierre del servicio')}</article>`)
    const close=page(id+'-cierre-'+i,`${back(id,'Volver a comparar')}
      <div class="step">03 / 03 · Administración</div><h1>Servicio finalizado</h1>
      <p>${title} · ${esc(hints.vehicle)} · ${esc(o.name)}</p>
      <article><p>Total del servicio</p><b class="amount">${money(o.total)}</b>
      <div class="lines">${row('Base de la comisión',o.base)}${row('Comisión de DaleGo ('+String(o.bps/100).replace('.',',')+' %)',o.fee)}</div>
      <p>La comisión se calcula sobre el traslado y la mano de obra. Se excluyen los repuestos y materiales.</p>
      <div class="balance"><span>Para el prestador, antes de sus costos</span><b class="amount">${money(BigInt(o.total)-BigInt(o.fee))}</b></div>
      ${button(type,'Probar otro servicio')}</article>`)
    return ride+close
  }).join('')
  return choose+rest
}
export async function preview(){
  const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')
  const [mark,truck]=await Promise.all([read('mark.svg'),read('auxilio.svg')])
  const db=await openDb({filename:':memory:',url:''})
  try{
    const actors=await bootstrap(db,true)
    const zone=await db.get("SELECT * FROM zones WHERE name='Tafí Viejo'")
    const content=await db.transaction(async tx=>{
      const pages=[]
      for(const type of ['moto','car'])for(const service of Object.keys(SERVICES)){
        pages.push(await servicePage(tx,actors,zone,type,service))
      }
      return pages.join('\n')
    })
    return `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>DaleGo · Práctica móvil</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f7f9;color:#10233c;font:16px/1.45 "Segoe UI",Arial,sans-serif}
main{width:min(92%,850px);margin:auto;padding-bottom:26px}a{color:inherit;text-decoration:none;font-weight:650}
a:focus-visible{outline:3px solid #266bc5;outline-offset:3px}a:active{transform:translateY(1px)}
header,header a,nav,nav a,.back,.tile,.tile span,.line,.btn{display:flex;align-items:center;gap:8px}
header,.line,.btn{justify-content:space-between}header{padding:15px 0;font-weight:650;letter-spacing:-.03em}
header a{font-size:1.12rem;gap:5px}header b{font-weight:950;font-style:italic}header svg{width:33px;height:33px}
.pill{display:inline-block;background:#e7f7cf;color:#285332;font-size:.8rem;font-weight:700;padding:6px 10px;border-radius:20px;width:max-content}
.hint,footer{color:#526379;font-size:.87rem}.hint{margin:0 0 16px;padding:12px;background:#e7edf2;border-radius:12px}
footer{padding-top:18px;margin-top:24px;border-top:1px solid #dce3e9}
h1,h2,h3,p,ol{margin:0}h1,h2,h3,.amount{line-height:1.14;letter-spacing:-.035em}h1{font-size:clamp(1.68rem,4.6vw,2.4rem);margin:6px 0 12px}
h2{font-size:1.2rem}p{color:#415268}p+p{margin-top:5px}svg{flex-shrink:0}
section{display:none;scroll-margin-top:165px}#moto,section:target{display:block}section:target~#moto{display:none}
.hero,.balance{border-radius:20px;color:#fff;background:#10233c;padding:18px}
.hero{display:grid;align-items:center;grid-template-columns:1.1fr 1fr;margin-bottom:20px}
.hero strong,.hero em,.balance b{color:#c5f55c;font-style:normal}.hero strong{font-size:.85rem}.hero em{display:block}
.hero svg{width:100%;height:auto}.hero h1{margin:8px 0 0}
nav{background:#e0e7ee;border-radius:15px;padding:4px;margin:12px 0}
nav a{justify-content:center;flex:1;border-radius:12px;min-height:45px}nav a[aria-current]{background:#10233c;color:#c5f55c}
.category{margin:23px 0 10px;font-size:1.25rem}.catalog,.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.tile,article{background:#fff;border:1px solid #dce3e9;border-radius:16px}
.tile{padding:12px;gap:13px;line-height:1.25}.tile span{justify-content:center;width:42px;height:42px;background:#eaf8cf;color:#1c4237;flex:none;border-radius:13px}
.tile>svg{margin-left:auto}.tile:hover,.tile:focus-visible{border-color:#7ba83b}
.step{margin-top:18px;font-size:.82rem;letter-spacing:.07em;text-transform:uppercase;font-weight:700;color:#285d42}
.back{min-height:44px;width:fit-content}.grid,section>article,section>p.hint{margin-top:16px}
article,.lines,.balance,ol{display:grid;gap:10px}article{padding:18px;gap:14px;align-content:start}
.provider strong{font-size:1.18rem}.provider p{color:#285d42;font-weight:650;font-size:.95rem}
.amount{font-size:1.92rem;font-weight:750}.lines{border-top:1px solid #dce3e9;padding-top:14px}
.line b{white-space:nowrap}ol{padding-left:24px}li::marker{color:#285d42;font-weight:700}.btn{background:#c5f55c;border-radius:12px;min-height:48px;padding:13px 15px}
@media(max-width:650px){.grid,.catalog{grid-template-columns:1fr}.hero{grid-template-columns:1fr 40%;padding:17px}.hero h1{font-size:1.54rem}.hero strong{font-size:.76rem}}
@media(max-width:385px){header a{font-size:1rem}.hero{grid-template-columns:1fr 32%;padding:14px}.hero h1{font-size:1.33rem}header{flex-wrap:wrap}.tile{font-size:.94rem}article{padding:15px}}
</style></head><body><main>
<header><a href="#moto">${mark}<b>DaleGo</b> Auxilio</a><span class="pill">Sin conexión</span></header>
<p class="hint">Práctica con datos ficticios. No se envían pedidos ni se realizan cobros.</p>
${content}
${home('car',truck,zone)}
${home('moto',serviceBike,zone)}
<footer>Podés repetir los ejemplos sin crear una cuenta. Los importes y las demoras son ilustrativos. Esta vista previa no guarda cambios.</footer>
</main></body></html>`
  }finally{await db.close()}
}
if(import.meta.main){
  await writeFile(new URL('../DaleGo-Auxilio-Movil.html',import.meta.url),await preview(),'utf8')
  console.log('Práctica móvil generada en DaleGo-Auxilio-Movil.html')
}
