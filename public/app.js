import {icon,serviceBike} from './icons.js'
import {crearEnVivo} from './en-vivo.js'
import {conectarAvisosPush} from './avisos-push.js'
import {descargarPresupuesto,descargarPresupuestoPropio} from './presupuesto.js'
import {rightsButton,rightsHtml,cents} from './revision-piloto.js'
import {conectarClaves,ocultarClaves} from './mostrar-clave.js'
import {portadaPiloto,portadaGestion,inicioCliente,motivoRapido,cabeceraPedido,fotoServicio,navegacionPiloto,pedidosPiloto} from './inicio-piloto.js'
export {portadaPiloto}
import {detail,labels,vehicleLabel,cancelJob,ordenarPropuestas,confirmarPropuesta} from './detail.js'
import {motivosHTML,conectarMotivos,refrescarMotivos} from './motivos.js'
import {campoDni,documentosDemo} from './identidad.js'
import {trasladoHTML,conectarTraslado,distanciaTraslado,validarTraslado} from './traslado.js'
import {mapaHTML} from './mapa.js'
import {conectarUbicacion,chooseZone,locateRequest,pointText} from './ubicacion.js'
export {chooseZone,locateRequest}
import {panel,serviceGroups} from './panels.js'
import {bloquePortada,conectarConsultas,informeConsultas,conectarInforme} from './consultas.js'
import {iniciarInstalacion,opcionesApps,barraInstalacion,conectarInstalacion} from './instalar.js'
import {accesoPiloto,acuerdosPiloto,documentosPiloto,pendientesPiloto,preferenciasPiloto} from './acceso-piloto.js'
const tipoApp=({'/cliente/':'cliente','/conductor/':'conductor'})[globalThis.location?.pathname]||''
const gestion=globalThis.location?.pathname==='/admin'
const sitioPublico=!gestion&&!tipoApp&&globalThis.document?.body?.classList?.contains('piloto')
const $=s=>globalThis.document?.querySelector(s)
const main=$('#main'), modal=$('#modal')
const tabs={
  driver:{home:'Pedir auxilio',history:'Mis pedidos'},
  provider:{jobs:'Pedidos',profile:'Mi ficha',account:'Mi cuenta'},
  admin:{overview:'Resumen',...(gestion?{captacion:'Captación',rendimiento:'Rendimiento'}:{}),consultas:'Consultas',providers:'Prestadores',ledger:'Comisiones',rules:'Reglas',zones:'Cobertura',incidents:'Incidencias'}
}
const names={driver:'Cliente',provider:'Prestador',admin:'Administración'}
const demos={driver:'Inés · Cliente',provider:'Auxilio del Cerro · Prestador',second:'Taller Norte · Prestador en moto',crane:'Grúas del Valle · Prestador',admin:'Equipo DaleGo · Administración'}
const copy={
  tire:'Pinchadura o cambio de rueda',
  battery:'Problemas de arranque o batería descargada',
  tow:'Traslado a un taller u otro destino',
  mechanic:'Fallas menores del motor o del embrague',
  maintenance:'Cambio de aceite y filtros, revisión de cadena',
  locksmith:'Llave extraviada o cerradura trabada',
  fuel:'Envío de nafta o gasoil si te quedaste sin combustible',
  parts:'Conseguí la pieza que necesitás donde estés',
  electrical:'Revisión de luces, fusibles y cableado',
  scan:'Lectura de fallas y alertas del tablero',
  wash:'Limpieza de tu auto o moto donde lo estacionás',
  accessories:'Colocación de soportes, cámaras o baúles'
}
const prompts={
  maintenance:'¿Qué querés incluir en el service?',
  locksmith:'¿Qué pasó con la llave o la cerradura?',
  fuel:'¿Qué combustible y cuántos litros necesitás?',
  parts:'¿Qué repuesto necesitás y en qué cantidad?',
  electrical:'¿Qué componente eléctrico está fallando?',
  scan:'¿Qué falla o alerta querés revisar?',
  wash:'¿Qué partes querés que se laven?',
  accessories:'¿Qué querés instalar? ¿Ya tenés el accesorio?'
}
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const date=v=>new Date(v).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Tucuman'})
function money(v){
  const n=BigInt(v),a=n<0n?-n:n
  return (n<0n?'−':'')+'$ '+(a/100n).toLocaleString('es-AR')+(a%100n?','+String(a%100n).padStart(2,'0'):'')
}
const status=k=>`<span class="badge ${k==='cancelled'?'grey':''}">${esc(labels[k])}</span>`
let state,zoneId,draft,notify,rev=0,lastResult='',lastStatus,inFlight=false
let timer,cargando=false,anterior,avisosActivos=false
let lecturaPendiente=false,vistaPendiente=false
const vivo=crearEnVivo(actualizarSiVisible)
function sincronizarCanal(){
  vivo.sync(tipoApp,state?.pilot&&!state.legal?.pending&&!document.hidden&&state.user?.id)
}
let ubicacion
const activeZone=()=>state.zones.find(z=>z.id===zoneId)||state.zones[0]
const route=()=>location.hash.slice(1)
function servicioEnlace(){
  const [vista,key,...extra]=route().split('/')
  return vista==='request'&&key&&!extra.length&&Object.hasOwn(state.services,key)?key:''
}
const role=()=>state.user?.role||'driver'
const defaultTab=()=>Object.keys(tabs[role()])[0]
function toast(text){
  const el=$('#toast')
  clearTimeout(notify)
  el.textContent=text
  if(modal.open) modal.append(el)
  else document.body.append(el)
  el.classList.add('show')
  notify=setTimeout(()=>el.classList.remove('show'),4600)
}
function dialog(title,body){
  if(modal.querySelector('#toast'))document.body.append($('#toast'))
  modal.innerHTML=`<div class="flex"><h2 id="modalTitle">${esc(title)}</h2><button aria-label="Cerrar" class="round" data-act="close">${icon('x')}</button></div>${body}`
  conectarClaves(modal)
  if(!modal.open) modal.showModal()
  else modal.querySelector('.round')?.focus?.()
  modal.scrollTop=0
}
async function api(path,body){
  if(sitioPublico&&(path!=='/api/state'||body!==undefined))throw Error('Abrí la aplicación de tu perfil.')
  const headers=tipoApp?{'X-DaleGo-App':tipoApp}:{}
  if(state?.user?.id&&(path.startsWith('/api/verificacion')||path==='/api/taller'||body!==undefined&&path.startsWith('/api/tarjetas/')))
    headers['X-DaleGo-Cuenta']=state.user.id
  const r=await fetch(path,body===undefined?{cache:'no-store',credentials:sitioPublico?'omit':'same-origin',headers}:{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await r.json()
  if(!r.ok){
    if(r.status===401&&state?.user){
      vivo.sync()
      state.user=null
      draft=null
      go('home')
    }
    throw Object.assign(new Error(data.error||'No pudimos procesar la solicitud.'),{status:r.status})
  }
  return data
}
function go(to){
  if(route()===to) return refresh()
  location.hash=to
}
let pantallaPiloto, tarjetaPendiente=''
function header(tab,job){
  pantallaPiloto={tipo:tipoApp,state,tab,job,esc}
  const barra=navegacionPiloto(pantallaPiloto)
  if(barra){
    $('#head').innerHTML=barra
    return
  }
  const u=state.pilot&&state.legal?.pending?null:state.user
  const active=tab==='job'?(role()==='driver'?'history':defaultTab()):tab
  const links=u&&state.verification?{...tabs[role()],documentacion:'Documentación'}:tabs[role()]
  const nav=state.pilot&&!u?'':Object.entries(links).map(([k,title])=>`<a href="#${k}" ${active===k?'aria-current="page"':''}>${title}</a>`).join('')
  $('#head').innerHTML=`<div class="wrap bar">
    <a class="brand" href="#${defaultTab()}"><img src="/mark.svg" width="39" height="39" alt=""><b>DaleGo${state.pilot?' Piloto':''}</b></a>
    ${nav?'<nav aria-label="Secciones">'+nav+'</nav>':''}
    <div class="tools">${state.demo&&tipoApp!=='cliente'?`<button data-act="demo" class="demo">${icon('swap',16)} ${state.trial?'Perfiles':'Demo'}</button>`:''}
    ${state.pilot&&u&&u.role!=='admin'?'<button class="demo" data-act="avisos">Avisos</button>':''}
    ${u?`<button class="avatar" aria-label="Cuenta de ${esc(u.name)}" data-act="account">${esc(u.name.slice(0,1).toUpperCase())}</button>`:
    state.pilot?'<button data-act="help" class="demo">Cómo probar</button>':
    state.trial?'':`<button data-act="login" class="btn dark">${icon('user',18)} Ingresar</button>`}</div></div>
    ${state.pilot?'<div class="trial-note"><strong>Modo de prueba</strong> · Usá datos ficticios. Sin viajes ni pagos reales.</div>':
      state.trial?`<div class="trial-note"><strong>${u?esc(u.name)+' · ':''}Demo</strong> · Usá datos ficticios. Sin pedidos ni pagos reales.</div>`:''}`
}
function history(jobs){
  return `<div class="stack"><div class="flex"><h1>Mis pedidos</h1><button class="btn secondary" data-act="refresh">${icon('refresh',17)} Actualizar</button></div>${jobs.length?jobs.map(row).join(''):
    `<section class="card stack"><h2>Tu primer pedido</h2><p>Acá vas a comparar presupuestos y seguir la asistencia que elijas.</p>
    <div><${state.user?'a href="#home"':'button data-act="login"'} class="btn">${state.user?'Pedir auxilio':'Ingresar a mi cuenta'}</${state.user?'a':'button'}></div></section>`}</div>`
}
function avisoDocumentos(tab){
  const v=state.verification
  if(!state.user||!v||tab==='documentacion')return ''
  const admin=role()==='admin'
  const upcoming=v.alerts?.slice().sort((a,b)=>a.days-b.days)[0]
  const message=admin?(v.pending?'Documentos en revisión · '+v.pending:'Revisión documental'):
    upcoming?upcoming.label+(upcoming.days<0?' · Vencido':upcoming.days===0?' · Vence hoy':upcoming.days===1?' · Vence mañana':' · Vence en '+upcoming.days+' días'):
    v.rejected?'Documentos para corregir · '+v.rejected:
    v.ready?'':v.profileRequired?'Completá tu ficha y verificá tu cuenta':
    role()==='driver'?'Verificá tu cuenta para pedir auxilio':'Verificá tu cuenta para recibir pedidos'
  if(!message||admin&&!['providers','overview'].includes(tab))return ''
  return `<a class="dg-doc-alert${upcoming||v.rejected?' dg-doc-warning':''}" href="#documentacion">
    ${icon('shield',20)}<span>${esc(message)}</span><strong>${admin?'Revisar':'Documentación'} ›</strong></a>`
}
function row(j){
  return `<a class="card jobrow" href="#job/${esc(j.id)}"><div class="tile">${icon(j.service,26)}</div>
    <div class="grow"><h3>${esc(state.services[j.service])} · ${esc(vehicleLabel(state,j))}</h3>
    <small>${esc(j.zone_name)} · ${date(j.created_at)}${j.status==='open'?' · '+j.quote_count+(j.quote_count===1?' propuesta':' propuestas'):''}</small></div>${status(j.status)}${icon('arrow')}</a>`
}
let serviceFilter='all'
export function serviceCatalog(services,filter='all',piloto=false){
  const groups=serviceGroups(services)
  if(!groups.some(g=>g.id===filter))filter='all'
  const options=[{id:'all',label:'Todos'},...groups]
  return `<div class="service-filters" role="group" aria-label="Filtrar servicios">
    ${options.map(({id,label})=>`<button data-act="filter" data-group="${id}" aria-pressed="${id===filter}" aria-controls="services">${label}</button>`).join('')}
    </div>
    <div class="services" id="services" aria-live="polite">
    ${groups.filter(g=>filter==='all'||g.id===filter).map(group=>group.keys.map(key=>`<a class="service" data-group="${group.id}" href="#request/${esc(key)}">
      ${piloto&&fotoServicio(key,true)||`<span class="tile">${icon(key,27)}</span>`}
      <div><h3>${esc(services[key])}</h3><p>${esc(copy[key])}</p></div>
      ${icon('arrow',18)}</a>`).join('')).join('')}</div>`
}
function home(jobs){
  const zone=activeZone(),current=jobs.filter(x=>!['completed','cancelled'].includes(x.status))
  if(state.pilot){
    const c=ctx('home',jobs)
    return inicioCliente(c,zone,current,current.map(row).join(''),serviceCatalog(state.services,serviceFilter,true),bloquePortada(c))
  }
  return `<section class="hero">
    <div class="heroCopy"><button class="zone" data-act="zones">${icon('pin',17)} ${esc(zone?.name||'Ver cobertura')} ${icon('chevron',14)}</button>
    <h1>Auxilio y service<br>para <em>autos y motos</em></h1>
    <p>Compará presupuestos y elegí quién te asiste en tu zona o a domicilio.</p>
    ${state.demo&&!state.user&&(state.example_job_id||state.example_moto_job_id)?`<div class="examples">
      ${state.example_moto_job_id?`<button class="btn" data-act="example" data-vehicle="moto">${icon('moto')} Ejemplo en moto</button>`:''}
      ${state.example_job_id?`<button class="btn secondary" data-act="example" data-vehicle="car">${icon('car')} Ejemplo en auto</button>`:''}
    </div>`:''}</div>
    <img class="truck" src="/auxilio.svg" width="680" height="350" alt="">
    </section>
    ${(state.trial||state.pilot)&&!tipoApp?opcionesApps():''}
    ${current.length?`<div class="stack group"><h2>En curso</h2>${current.map(row).join('')}</div>`:''}
    ${bloquePortada(ctx('home',jobs))}
    <section class="group"><div class="flex"><h2>Elegí un servicio</h2><button class="link" data-act="help">¿Cómo funciona?</button></div>
      <div id="catalog">${serviceCatalog(state.services,serviceFilter)}</div></section>
    ${state.trial&&!tipoApp?documentosDemo():''}
    <section class="invite flex">
      ${serviceBike}
      <div><h2>¿Hacés auxilio o service a domicilio?</h2><p>También podés ir en moto. Indicá qué vehículos atendés y hasta dónde llegás.</p></div>
      <button class="btn secondary" data-act="join">${state.trial?'Probar como prestador':'Quiero ser prestador'} ${icon('arrow',18)}</button>
    </section>`
}
function options(zone){
  return state.zones.map(z=>`<option value="${z.id}" ${z.id===zone?.id?'selected':''}>${esc(z.name)} · ${esc(z.province)}</option>`).join('')
}
// Conservá la misma clave si la respuesta se perdió. Editar lo ya enviado
// constituye un pedido nuevo, incluso si solo cambió el punto de encuentro.
const attempts=new WeakMap()
// Separado del cuerpo del pedido para que solo se envíen los datos del formulario.
const exampleFields=new WeakMap()
const requestId=()=>globalThis.crypto?.randomUUID?.()
export function newRequest(service,zone_id){
  return {service,zone_id,request_id:requestId()}
}
export function requestPayload(draft,zone){
  if(!zone||zone.id!==draft.zone_id)throw Error('Revisá la localidad seleccionada.')
  const payload={...draft,lat:draft.lat??zone.lat,lon:draft.lon??zone.lon}
  delete payload.request_id
  delete payload.dni
  if(draft.service==='tow')validarTraslado(draft)
  // La API compara texto recortado y normalizado y acepta el canal abierto sin clave.
  for(const key of ['vehicle','description','address','destination_address']){
    if(typeof payload[key]==='string')payload[key]=payload[key].trim().normalize('NFC')
  }
  if(!payload.personal_provider_id)delete payload.personal_provider_id
  const signature=JSON.stringify(payload,Object.keys(payload).sort())
  if(attempts.has(draft)&&attempts.get(draft)!==signature)draft.request_id=requestId()
  attempts.set(draft,signature)
  if(draft.request_id)payload.request_id=draft.request_id
  return payload
}
// Al cambiar de vehículo se preservan el texto que ya escribió la persona,
// la ubicación y el canal elegido. Los ejemplos sin editar se adaptan al tipo.
export function requestHints(service,type){
  if(!type)return {label:'Marca y modelo',model:'Ej. Honda Wave o Fiat Palio',description:'Contanos qué necesitás y qué repuestos tenés.'}
  const moto=type==='moto'
  const vehicle=moto?(service==='scan'?'Honda GLH 150 cc':'Honda Wave 110 cc'):'Fiat Palio 2014'
  const descriptions={
    maintenance:moto?'Cambio de aceite y filtro, revisión y ajuste de cadena.':'Cambio de aceite y filtros. Tengo los repuestos.',
    tire:moto?'Se pinchó la rueda trasera. Usa cámara.':'Se pinchó la rueda delantera. Tengo auxilio.',
    battery:moto?'La moto no arranca y el tablero no enciende.':'El auto no arranca. Creo que se descargó la batería.',
    mechanic:moto?'Necesito revisar el cable del embrague de mi moto.':'El motor falla al arrancar.',
    tow:moto?'Necesito trasladar mi moto hasta un taller.':'Necesito llevar el auto al taller.',
    locksmith:moto?'Perdí la llave de la moto y necesito una nueva.':'El auto quedó cerrado con la llave adentro.',
    fuel:moto?'Me quedé sin nafta en la moto. Necesito 2 litros de súper.':'Me quedé sin combustible en el auto. Necesito 5 litros de nafta súper.',
    parts:moto?'Necesito que me traigan un juego de espejos para la moto.':'Necesito la compra y entrega de dos escobillas delanteras.',
    electrical:moto?'Los guiños de la moto dejaron de funcionar.':'No prenden las luces bajas del auto.',
    scan:moto?'Quedó encendido el testigo de inyección de la moto.':'Se encendió la luz de motor del auto. Quiero una lectura de fallas.',
    wash:moto?'Quiero lavar la moto, incluidas las llantas y los guardabarros.':'Quiero un lavado exterior del auto y aspirado del interior.',
    accessories:moto?'Tengo un baúl con su base y necesito que lo instalen en la moto.':'Necesito instalar una cámara de retroceso que ya compré.'
  }
  return {label:moto?'Marca, modelo y cilindrada':'Marca, modelo y año',vehicle,model:'Ej. '+vehicle,description:descriptions[service]}
}
function request(service){
  if(!Object.hasOwn(state.services,service)) return home([])
  if(!state.zones.length) return '<div class="card">Sin localidades habilitadas en este momento. <a href="#home">Volver</a></div>'
  const z=activeZone()
  if(!draft||draft.service!==service) draft=newRequest(service,z.id)
  const selected=state.zones.find(x=>x.id===draft.zone_id)
  if(!selected){draft.lat=draft.lon=null;delete draft.route_m}
  const hints=requestHints(service,draft.vehicle_type)
  return `<div class="stack">
    <div class="flex"><a href="#home" class="back">${icon('left',17)} Cambiar servicio</a>
      <button type="button" class="jump-map" data-act="jump-map" aria-controls="ubicacion">${icon('pin',16)} Ver mapa</button></div>
    ${state.pilot?cabeceraPedido(service,esc(state.services[service])):`<h1>${esc(state.services[service])}</h1>`}
    <form id="request" class="columns">
    <div class="stack">
      ${state.pilot?`<div class="dg-localizar">
        <button type="button" class="btn dark" data-act="gps-inicio" aria-controls="ubicacion" aria-pressed="false" aria-describedby="aviso-gps">${icon('gps',18)} <span data-gps-rapido>Usar mi GPS</span></button>
        <small id="aviso-gps">Opcional. Photon recibe el punto aproximado para sugerir la calle. También podés marcar un lugar de prueba en el mapa.</small>
      </div>`:''}
      <section class="card stack">
      <fieldset class="vehicle-types"><legend>¿Qué vehículo necesita atención?</legend>
        <div>${Object.entries(state.vehicle_types).map(([type,name])=>`<label>
          <input type="radio" name="vehicle_type" value="${esc(type)}" required ${draft.vehicle_type===type?'checked':''}>
          ${icon(type,26)} ${esc(name)}</label>`).join('')}</div>
      </fieldset>
      ${state.trial||state.pilot?`<button type="button" class="btn secondary" data-act="fill-example">Completar con datos de ejemplo</button>`:''}
      <label><span id="vehicleLabel">${esc(hints.label)}</span><input name="vehicle" value="${esc(draft.vehicle)}" required minlength="2" maxlength="100" placeholder="${esc(hints.model)}"></label>
      ${motivosHTML(service,draft.vehicle_type,draft.description)}
      <label>${esc(prompts[service]||'¿Qué necesitás resolver?')}<textarea name="description" rows="3" required minlength="3" maxlength="800" placeholder="${esc(hints.description)}">${esc(draft.description)}</textarea></label>
      <small>Estos datos son visibles para prestadores compatibles. Evitá incluir teléfonos, patentes o direcciones.</small>
      </section>
      ${service==='tow'?trasladoHTML(draft,options(selected),esc,icon):`<section class="card stack geo-card" id="ubicacion" aria-labelledby="geoTitle">
      <h2 id="geoTitle">¿Dónde está el vehículo?</h2>
      <button class="btn dark" type="button" data-act="gps" aria-describedby="gpsPrivacy" aria-pressed="false">${icon('gps',19)} <span data-gps-label>Usar GPS en vivo</span></button>
      <small id="gpsPrivacy">El GPS se detiene al revisar o salir. OpenStreetMap muestra las calles. Al usar GPS o buscar una dirección, Photon recibe el punto aproximado para sugerir la calle.</small>
      <label>Localidad<select name="zone_id" required><option value="">Elegí una localidad</option>${options(selected)}</select></label>
      <small id="geoStatus" role="status">${draft.lat!=null?'Se usará el punto marcado.':'Tocá el mapa para marcar el punto o usá el GPS. Por defecto se toma el centro de la localidad.'}</small>
      ${mapaHTML()}
      <div class="flex geo-actions"><small data-coords>${draft.lat!=null?pointText(draft):''}</small>
        <button type="button" class="btn secondary" data-calle>Buscar dirección</button></div>
      <label>Dirección o punto de encuentro<input name="address" value="${esc(draft.address)}" required minlength="3" maxlength="200" placeholder="Calle, altura o una referencia" autocomplete="off"></label>
      <small data-direccion role="status"></small>
      </section>`}
    </div>
    <aside class="card stack"><h2>Antes de pedir</h2><p>Recibí propuestas sin compromiso. Vas a poder comparar el importe, la demora y las calificaciones antes de elegir.</p>
      ${state.trial||state.needs_dni?campoDni(!!state.trial):''}
      ${state.trial?`<div class="notice stack"><label class="inline"><input type="checkbox" name="simulate" ${draft.simulate===false?'':'checked'}> Recibir presupuestos simulados</label>
      <small>Usá Tafí Viejo para ver propuestas de ejemplo. Podés desmarcar esta opción y cotizar vos desde ${tipoApp?'la app Conductor en este navegador':'Perfiles'}.</small></div>`:
      `<div class="notice">${icon('shield',20)} ${state.pilot?'En el piloto se guardan los pedidos. Usá una dirección de ejemplo. ':''}Solo el prestador que contrates recibirá tu dirección y teléfono. DaleGo accede para gestionar el servicio.</div>`}
      ${state.exemptions.length?`<label>Canal del pedido<select name="personal_provider_id"><option value="">Pedido abierto · Comparar</option>${state.exemptions.map(x=>`<option value="${x.provider_id}" ${draft.personal_provider_id===x.provider_id?'selected':''}>Directo · ${esc(x.provider_name)}</option>`).join('')}</select></label>`:''}
      <button class="btn">Revisar pedido ${icon('arrow',18)}</button>
      <button type="button" class="link cancel-draft" data-act="cancel-draft">Cancelar solicitud</button>
      <small>Si hay personas heridas o peligro inmediato, contactá al servicio de emergencias de tu zona.</small>
    </aside></form></div>`
}
function renderDemo(){
  const disponibles=Object.entries(demos).filter(([as])=>!tipoApp||(tipoApp==='cliente'?as==='driver':['provider','crane','second'].includes(as)))
  dialog('Probar perfiles',`<p>${state.trial?'Cada navegador tiene su propia práctica. Podés cambiar de perfil sin perder el pedido. La práctica se borra al cabo de una hora o al reiniciar el servidor. Usá solo datos ficticios.':'Usá datos ficticios. Podés cambiar de perfil sin perder el pedido. Al apagar el servidor se borra toda la práctica.'}</p>
   <div class="stack small">${disponibles.map(([key,name])=>`<button data-as="${key}" class="btn secondary">${name} ${icon('arrow',17)}</button>`).join('')}</div>${state.trial&&!tipoApp?documentosDemo():''}`)
}
function login(kind='login',join=false){
  if(state.pilot)return accesoPiloto({modo:kind,tipoApp,join:tipoApp?tipoApp==='conductor':join,api,signedIn,dialog,state,toast,esc,money,modal,onLinked:()=>refresh()})
  if(state.trial)return renderDemo()
  const signup=kind==='register',terms=state.settings
  const provider=join?`<p class="notice">${terms.registration_cents||terms.monthly_cents?'Alta '+money(terms.registration_cents)+' · Mensualidad '+money(terms.monthly_cents)+' · Coordinación manual.':'Registro gratis y sin mensualidad.'}
    Comisión vigente ${terms.commission_enabled&&!(Date.parse(terms.promo_until)>Date.now())?String(terms.commission_bps/100).replace('.',',')+' %':'desactivada'}. No se aplica sobre repuestos ni materiales.</p>`:''
  dialog(signup?(join?'Sumate como prestador':'Creá tu cuenta de conductor'):'Ingresá a tu cuenta',
    `<form id="auth" class="stack" data-kind="${kind}">
    ${signup?provider:''}${signup?`<input type="hidden" name="role" value="${join?'provider':'driver'}"><label>${join?'Nombre o negocio':'Nombre'}<input name="name" autocomplete="name" minlength="2" maxlength="80" required></label>`:''}
    ${signup&&!join?campoDni():''}
    <label>Celular con código de área<input name="phone" type="tel" autocomplete="tel" placeholder="381 555 1234" required maxlength="35"></label>
    <label>Contraseña<input name="password" autocomplete="${signup?'new-password':'current-password'}" type="password" minlength="10" maxlength="128" placeholder="Mínimo 10 caracteres" required></label>
    ${signup&&join&&(terms.registration_cents||terms.monthly_cents)?`<label class="inline"><input type="checkbox" name="terms_at" value="${terms.updated_at}" required>Acepto las tarifas indicadas</label>`:''}
    <button class="btn">${signup?'Crear cuenta':'Ingresar'}</button></form>
    <button class="link" data-act="${signup?'login':'register'}" data-join="${join?'1':'0'}">${signup?'Ya tengo cuenta':join?'Volver al alta de prestador':'Crear cuenta de conductor'}</button>
    ${state.demo?'<button class="btn secondary" data-act="demo">Usar perfiles de práctica</button>':''}`)
}
function confirmRequest(){
  if(!draft)return
  if(!state.user) return login('register')
  if(state.verification&&!state.verification.ready){
    toast('Verificá tus contactos y documentos antes de pedir auxilio.')
    return go('documentacion')
  }
  if(!state.trial&&state.needs_dni&&!$('#request')?.elements?.dni?.value){
    $('#request')?.elements?.dni?.focus()
    return toast('Completá tu DNI antes de revisar el pedido.')
  }
  const z=state.zones.find(x=>x.id===draft.zone_id)
  if(!z) return toast('Revisá la localidad seleccionada.')
  const direct=state.exemptions.find(x=>x.provider_id===draft.personal_provider_id)
  if(draft.personal_provider_id&&!direct)return toast('Revisá el canal del pedido. La acreditación ya no está disponible.')
  dialog('Revisá tu pedido',`<div class="stack"><h3>${esc(state.services[draft.service])} · ${esc(vehicleLabel(state,draft))}</h3>
    <p class="prose">${esc(draft.description)}</p>
    ${draft.service==='tow'?`<div class="tr-review"><p><b>A · Origen</b> · ${esc(z.name)} · ${esc(draft.address)}</p>
      <p><b>B · Destino</b> · ${esc(draft.destination_address)}</p>
      <strong>${distanciaTraslado(draft)}</strong>
      <small>${draft.route_m?'Trayecto orientativo en auto por OSRM.':'Estimación directa. La distancia real por calles puede ser mayor.'} Revisá ambos puntos antes de pedir propuestas.</small></div>`:`<p>${esc(z.name)} · ${esc(draft.address)}</p>
    <small>${draft.lat!=null?'Punto fijado en '+pointText(draft)+'. El GPS está detenido.':'La búsqueda usará el centro de la localidad. Confirmá que la dirección esté dentro de la zona.'}</small>`}
    <small>${direct?'Pedido dirigido a '+esc(direct.provider_name):'Pedido abierto a prestadores compatibles.'} Se envía una solicitud de presupuesto. Todavía no contrataste un servicio.</small>
    ${state.pilot?'<p class="notice">El pedido queda guardado y se comparte con los prestadores del piloto. No se realiza un viaje ni se cobra.</p>':
      state.trial?`<p class="notice">Al simular, el punto y la dirección se guardan en tu práctica hasta una hora. No se contactará a ningún prestador real.</p>`:''}
    <button class="btn" data-act="send">${state.trial?'Simular pedido':'Solicitar presupuestos'}</button><button class="btn secondary" data-act="close">Editar</button></div>`)
}
async function signedIn(user){
  modal.close()
  if(route()==='documentacion')return refresh()
  if(state.pilot&&gestion&&user.role==='admin'&&['captacion','rendimiento'].includes(route()))return refresh()
  if(state.pilot&&tipoApp==='conductor'&&user.role==='provider'&&/^taller(\/|$)/.test(route()))return refresh()
  if(state.pilot&&tipoApp==='cliente'&&user.role==='driver'&&tarjetaPendiente){
    const back=tarjetaPendiente
    tarjetaPendiente=''
    return go(back)
  }
  if(state.pilot&&tipoApp==='cliente'&&user.role==='driver'&&servicioEnlace()){
    draft=null
    return refresh()
  }
  const keep=route().startsWith('request/')&&draft?.vehicle&&user.role==='driver'
  if(!keep) draft=null
  if(keep){await refresh();if(!state.legal?.pending)confirmRequest()}
  else go(user.role==='provider'?'jobs':user.role==='admin'?'overview':'home')
}
function ctx(tab,jobs){return {state,tab,jobs,esc,api,date,money,status,go,refresh,toast}}
// Las novedades se comparan por cuenta y vista. El aviso nunca incluye datos
// del pedido ni mensajes en la pantalla de bloqueo del celular.
export function resumenPiloto(user,tab,jobs,data,profile){
  if(!user||user.role==='admin')return
  const detalle=data?.job
  const actuales=detalle?[detalle]:jobs
  return {usuario:user.id,rol:user.role,vista:detalle?.id||tab,habilitado:!!profile?.approved,
    pedidos:new Map(actuales.map(j=>[j.id,{estado:j.status,cotizado:j.quoted,cantidad:j.quote_count}])),
    mensaje:data?.messages?.filter(m=>m.actor_id!==user.id).at(-1)?.id}
}
export function novedadPiloto(prev,next){
  if(!prev||!next||prev.usuario!==next.usuario||prev.vista!==next.vista||prev.rol!==next.rol)return ''
  if(next.rol==='provider'&&!prev.habilitado&&next.habilitado)return 'Se habilitó tu ficha de prestador.'
  for(const [id,item] of next.pedidos){
    const old=prev.pedidos.get(id)
    if(!old){
      if(next.rol==='provider'&&item.estado==='open'&&!item.cotizado)return 'Hay un nuevo pedido para cotizar.'
      continue
    }
    if(item.estado!==old.estado){
      if(next.rol==='provider'&&item.estado==='accepted')return 'El cliente eligió tu presupuesto.'
      return 'Cambio en tu pedido · '+(labels[item.estado]||'Revisá el detalle.')
    }
    if(next.rol==='driver'&&item.cantidad>old.cantidad)return 'Recibiste un nuevo presupuesto.'
  }
  if(next.mensaje&&next.mensaje!==prev.mensaje)return 'Tenés un mensaje en el pedido.'
  return ''
}
function opcionesAvisos(){
  const admitido=globalThis.Notification?.requestPermission&&navigator.serviceWorker?.getRegistration
  dialog('Avisos del piloto',`<div class="stack"><p>${vivo.conectado?'Conexión en vivo activa.':'Consulta automática cada 6 segundos.'} La lista y el detalle se actualizan sin borrar lo que estés escribiendo.</p>
    <section class="stack" id="avisos-push"><h3>Con la app cerrada</h3><small role="status">Consultando disponibilidad…</small>
      <details><summary>Qué datos se usan</summary><p>Si los activás, DaleGo asocia a tu sesión una dirección de entrega y las claves de notificación del navegador. El servicio de mensajería de tu dispositivo recibe el aviso cifrado. No incluye tu dirección ni datos del pedido. Al desactivar los avisos o cerrar sesión, DaleGo quita la asociación. El permiso del navegador se administra aparte.</p></details>
      <button class="btn" type="button" hidden>Activar avisos en este dispositivo</button></section>
    <section class="stack" id="avisos-local"><h3>Con la app abierta</h3>
    ${!admitido?'<small>Este navegador admite avisos dentro de la app.</small>':
      Notification.permission==='denied'?'<small>El navegador bloqueó los avisos del sistema. Podés habilitarlos en los permisos del sitio.</small>':
      `<p>También podés recibir un aviso del sistema durante esta sesión mientras la app esté en primer plano.</p>
       <button class="btn" data-act="activar-avisos">${avisosActivos?'Desactivar':'Activar'} avisos del sistema</button>`}
    </section></div>`)
  void conectarAvisosPush(modal.querySelector('#avisos-push'),{
    api,cuenta:state.user.id,vigente:()=>state.user?.id,
    cambio:activo=>{
      if(activo)avisosActivos=false
      modal.querySelector('#avisos-local').hidden=activo
    }
  })
}
async function cambiarAvisos(){
  if(avisosActivos)avisosActivos=false
  else{
    const cuenta=state.user.id
    const permiso=await Notification.requestPermission()
    if(state.user?.id!==cuenta)return
    if(permiso!=='granted')return toast('Los avisos seguirán apareciendo dentro de la app.')
    avisosActivos=true
  }
  modal.close()
  toast(avisosActivos?'Avisos activados para esta sesión.':'Solo verás avisos dentro de la app.')
}
async function avisar(texto){
  if(!texto||document.hidden)return
  toast(texto)
  if(!avisosActivos||globalThis.Notification?.permission!=='granted')return
  try{
    const cuenta=state.user.id
    const registro=await navigator.serviceWorker.getRegistration()
    if(!registro||!avisosActivos||document.hidden||state.user?.id!==cuenta)return
    await registro.showNotification('DaleGo Piloto',{body:texto,tag:'piloto-'+tipoApp,icon:'/icon-192.png',data:{app:tipoApp}})
  }catch{avisosActivos=false}
}
async function actualizarSiVisible(aviso=false){
  if(!state?.user||document.hidden)return
  const page=route()||defaultTab()
  const listado=['history','jobs','home','overview'].includes(page)
  if(!page.startsWith('job/')&&(!listado||!state.pilot&&editing())){
    if(aviso&&state.pilot)toast('Hay novedades. Revisá tus pedidos.')
    return
  }
  if(inFlight||cargando){
    // Una señal posterior a la lectura en curso puede corresponder a otro cambio.
    if(aviso&&state.pilot)lecturaPendiente=true
    return
  }
  return refresh(true)
}
function reanudarActualizacion(){
  if(inFlight||cargando||document.hidden)return
  if(lecturaPendiente||vistaPendiente&&!editing())void actualizarSiVisible()
}
function diferirVista(){
  if(!editing())return false
  // El aviso ya se mostró. Volver a consultar al salir, sin guardar el HTML
  // ni reemplazar lo que la persona todavía está escribiendo.
  if(state.pilot&&tipoApp)vistaPendiente=true
  return true
}
async function refresh(quiet=false){
  const version=++rev
  cargando=true
  lecturaPendiente=vistaPendiente=false
  try{
    // La portada no restaura una sesión del titular, ni con un hash de panel.
    if(sitioPublico){
      state={pilot:true,user:null}
      header('home')
      main.innerHTML=portadaPiloto('')
      document.title='Auxilio y service para autos y motos · DaleGo Piloto'
      return
    }
    let nextState=await api('/api/state')
    // Solo el ensayo admite perfiles ficticios. Reabrir una app conserva su
    // sesión independiente y nunca cambia el perfil de la portada ni de la otra.
    if(tipoApp&&nextState.trial&&!nextState.user&&version===rev){
      await api('/api/demo',{as:tipoApp==='cliente'?'driver':'provider'})
      nextState=await api('/api/state')
    }
    if(version!==rev) return
    if(state?.user?.id&&nextState.user?.id!==state.user.id){
      ubicacion?.destroy();ubicacion=null
      draft=null
      modal.close()
      main.replaceChildren()
      quiet=false
    }
    if(nextState.pilot&&!state?.pilot){
      clearInterval(timer)
      timer=setInterval(()=>vivo.sondeo(),6000)
    }
    if(!nextState.user||state?.user?.id!==nextState.user.id){
      anterior=undefined
      avisosActivos=false
      lecturaPendiente=false
    }
    const pendiente=state?.pilot&&state.legal?.pending
    state=nextState
    sincronizarCanal()
    // Nunca cargar pedidos ni paneles antes de resolver la aceptación, aun
    // al restaurar una sesión desde un acceso directo o un enlace profundo.
    if(state.pilot&&state.user&&state.legal?.pending){
      if(quiet&&pendiente&&main.querySelector('#pilot-consent'))return
      ubicacion?.destroy();ubicacion=null
      draft=null
      anterior=undefined
      avisosActivos=false
      lastResult=''
      lastStatus=undefined
      modal.close()
      header(defaultTab())
      main.innerHTML=pendientesPiloto(state,esc,money)+(state.user.role==='admin'?'':rightsButton)
      document.title='Antes de continuar · DaleGo Piloto'
      return
    }
    if(pendiente)quiet=false
    const [target,key]=route().split('/')
    if(target==='documentacion'&&state.user&&state.verification){
      const {vistaVerificacion,activarVerificacion}=await import('./verificacion.js')
      const owner=state.user.id
      const active=()=>version===rev&&owner===state.user?.id&&route()==='documentacion'
      if(!active())return
      const options={root:main,state,esc,toast,refresh:()=>active()&&refresh(),api:(path,body)=>{
        if(!active())throw Error('Volvé a abrir Documentación.')
        return api(path,body)
      }}
      const html=await vistaVerificacion(options)
      if(!active())return
      header('documentacion')
      ubicacion?.destroy();ubicacion=null
      main.innerHTML=html
      activarVerificacion(options)
      document.title=(role()==='admin'?'Revisión documental':'Documentación')+' · DaleGo'
      return
    }
    const invitado=state.pilot&&!state.user
    const servicio=state.pilot&&tipoApp==='cliente'?servicioEnlace():''
    const solicitud=target==='request'&&role()==='driver'&&(!state.pilot||!!servicio)
    const operativa=state.pilot&&!!tipoApp&&!!state.user&&!gestion
    const verTarjeta=state.pilot&&tipoApp==='cliente'&&target==='tarjeta'
    if(verTarjeta){
      const ruta=route(), contexto=ctx('tarjeta',[])
      const {tarjetaPublica,conectarConsultaTarjeta}=await import('./tarjeta.js')
      const vista=await tarjetaPublica(ruta.slice(8),contexto)
      if(version!==rev||ruta!==route())return
      tarjetaPendiente=invitado&&/^tarjeta\/[0-9a-f-]{36}$/.test(ruta)?ruta:''
      ubicacion?.destroy();ubicacion=null
      header('tarjeta')
      main.innerHTML='<div id="dg-card"></div>'
      const root=main.querySelector('#dg-card')
      root.innerHTML=vista
      conectarConsultaTarjeta(root,contexto)
      document.title='Tarjeta del prestador · DaleGo Piloto'
      return
    }
    if(!invitado||!['login','registro'].includes(target))tarjetaPendiente=''
    if(operativa&&state.user.role==='provider'&&target==='taller'){
      const ruta=route(), owner=state.user.id
      const [{conectarTaller},agenda]=await Promise.all([import('./taller.js'),api('/api/taller')])
      if(version!==rev||ruta!==route()||owner!==state.user?.id)return
      ubicacion?.destroy();ubicacion=null
      header('taller')
      main.innerHTML='<div id="dg-taller"></div>'
      const root=main.querySelector('#dg-taller')
      conectarTaller(root,agenda,{...ctx('taller',[]),ruta,
        pdf:(work,client)=>descargarPresupuestoPropio(work,client,state,api,root)})
      document.title='Mi taller · DaleGo Conductor'
      return
    }
    const listaPiloto=operativa&&(target==='history'||target==='jobs'&&role()==='driver')
    const tab=invitado?defaultTab():listaPiloto||Object.hasOwn(tabs[role()],target)||target==='job'&&state.user||solicitud?target:defaultTab()
    const jobView=tab==='job'&&/^[a-z0-9-]+$/i.test(key||'')
    let jobs=[],data
    if(jobView) data=await api('/api/jobs/'+key)
    else if(state.user&&!['request','profile','account','rules','zones','incidents','ledger','providers','consultas','captacion','rendimiento'].includes(tab)) jobs=(await api('/api/jobs')).jobs
    if(version!==rev) return
    const result=JSON.stringify([route(),state,jobs,data])
    if(state.pilot){
      const actual=resumenPiloto(state.user,tab,jobs,data,state.profile)
      if(quiet)void avisar(novedadPiloto(anterior,actual))
      anterior=actual
    }
    // Una cancelación retira los datos privados aun con un mensaje en edición.
    if(data?.job.status==='cancelled'&&lastStatus!=='cancelled')quiet=false
    if(quiet&&(result===lastResult&&!(state.pilot&&tab==='overview')||diferirVista())) return
    const c=ctx(tab,jobs)
    const agenda=tab==='captacion'&&gestion&&state.pilot&&state.user?.role==='admin'
      ?await Promise.all([import('./captacion.js'),api('/api/admin/captacion')]):null
    const rendimiento=tab==='rendimiento'&&gestion&&state.pilot&&state.user?.role==='admin'
      ?await import('./rendimiento.js'):null
    const html=rendimiento?'<div id="dg-rendimiento"></div>':agenda?'<div id="dg-leads"></div>':invitado?(gestion?portadaGestion(target==='activar'):portadaPiloto(tipoApp,servicio)):jobView?detail(c,data):tab==='consultas'&&role()==='admin'?await informeConsultas(c):
      listaPiloto?pedidosPiloto(c,row,route()):role()!=='driver'?await panel(c):tab==='history'?history(jobs):tab==='request'?request(key):home(jobs)
    if(version!==rev||quiet&&diferirVista()) return
    lastResult=result
    lastStatus=data?.job.status
    header(tab,data?.job)
    ubicacion?.destroy();ubicacion=null
    const appInstalable=gestion&&state.pilot?'gestion':tipoApp
    const instalar=(state.trial||state.pilot)&&appInstalable&&tab===defaultTab()
    const barra=instalar?barraInstalacion(appInstalable):''
    main.innerHTML=avisoDocumentos(tab)+(state.pilot&&(!gestion||invitado)?html+barra:barra+html)
    if(agenda)agenda[0].conectarCaptacion(main.querySelector('#dg-leads'),agenda[1].items,{api,esc,toast})
    if(rendimiento)rendimiento.conectarRendimiento(main.querySelector('#dg-rendimiento'),{api})
    if(instalar)conectarInstalacion(main)
    if(invitado&&tipoApp&&target==='login'&&!quiet&&!modal.open)login('login')
    if(invitado&&tipoApp&&target==='registro'&&!quiet&&!modal.open){
      window.history?.replaceState(null,'',location.pathname)
      login('register')
    }
    if(tab==='home'&&!invitado&&role()==='driver')conectarConsultas(c,main)
    if(tab==='consultas'&&role()==='admin'){conectarClaves(main);conectarInforme(c,main)}
    const form=tab==='request'&&$('#request')
    if(form&&draft){
      conectarMotivos(form,draft.service)
      ubicacion=draft.service==='tow'?conectarTraslado(form,draft,state.zones):conectarUbicacion(form,draft,state.zones)
    }
    const chat=$('.chat')
    if(chat)chat.scrollTop=chat.scrollHeight
    if(!quiet) document.title=(main.querySelector('h1')?.textContent||'Asistencia')+' · DaleGo'+(state.pilot?' Piloto':'')+(tipoApp==='cliente'?' Cliente':tipoApp==='conductor'?' Conductor':'')
  }catch(error){
    if(version!==rev) return
    if(quiet&&![401,403,404].includes(error.status)){toast('No pudimos actualizar. Revisá tu conexión.');return}
    ubicacion?.destroy();ubicacion=null
    lastResult=''
    lastStatus=undefined
    modal.close()
    if(state) header(defaultTab())
    main.innerHTML=`<div class="card stack"><h1>No pudimos abrir esta pantalla</h1><p>${esc(error.message)}</p><div class="inline"><a href="#${state?defaultTab():'home'}" class="btn secondary">Volver</a><button class="btn" data-act="refresh">Reintentar</button></div></div>`
  }finally{
    if(version===rev){
      cargando=false
      reanudarActualizacion()
    }
  }
}
function editing(){
  return modal.open||inFlight||main.querySelector('form:focus-within,form[data-dirty],details[open],[aria-busy="true"]')||document.hidden
}
function rightsPath(){
  return state.user?.role==='admin'?'/api/admin/privacy':'/api/pilot/privacy'
}
async function showRights(){
  if(!state?.pilot||!state.user)return
  const owner=state.user.id
  const {items}=await api(rightsPath())
  if(owner===state.user?.id)dialog('Solicitudes de privacidad',rightsHtml({state,esc,date},items))
}
async function guard(action){
  if(inFlight) return
  inFlight=true
  try{await action()}catch(error){toast(error.message)}finally{
    inFlight=false
    reanudarActualizacion()
  }
}
if(typeof document!=='undefined'){
  if(tipoApp||gestion)iniciarInstalacion(window)
  modal.addEventListener('close',()=>{
    ocultarClaves(modal)
    const t=modal.querySelector('#toast')
    if(t)document.body.append(t)
    reanudarActualizacion()
  })
  document.addEventListener('toggle',reanudarActualizacion,true)
  document.addEventListener('focusout',()=>queueMicrotask(reanudarActualizacion))
  document.addEventListener('click',event=>{
    if(event.target===modal&&modal.querySelector('.dg-lateral')){
      const r=modal.getBoundingClientRect()
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)modal.close()
      return
    }
    const el=event.target.closest('[data-act],[data-as],.skip,a[data-service][data-vehicle-type]')
    if(!el) return
    if(el.matches('.skip')){event.preventDefault();main.focus();return}
    if(el.dataset.act==='ir-piloto'){
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
      event.preventDefault()
      if(inFlight)return
      const dest=el.hash.slice(1)
      if(dest!==route()&&main.querySelector('form[data-dirty]:not(#filtro-historial)')&&
        !confirm('Hay cambios sin guardar. ¿Querés salir de esta pantalla y descartarlos?'))return
      modal.close()
      if(dest!==route())go(dest)
      else window.scrollTo(0,0)
      return
    }
    if(el.dataset.act==='gps-inicio'||el.dataset.act==='jump-map'){
      $('#ubicacion').scrollIntoView({block:'start'})
      const gps=$('[data-act="gps"]')
      gps.focus({preventScroll:true})
      // Un único clic activa el selector de origen de grúa y el seguimiento.
      if(el.dataset.act==='gps-inicio'&&!inFlight)gps.click()
      return
    }
    if(el.dataset.service&&el.dataset.vehicleType){
      const {service,vehicleType}=el.dataset
      if(role()==='driver'&&Object.hasOwn(state.services,service)&&Object.hasOwn(state.vehicle_types,vehicleType))
        draft={...newRequest(service,activeZone()?.id),vehicle_type:vehicleType}
      return
    }
    guard(async()=>{
      if(el.dataset.as) return signedIn((await api('/api/demo',{as:el.dataset.as})).user)
      switch(el.dataset.act){
        case 'menu-piloto':{
          if(!state.pilot||!tipoApp||state.legal?.pending)return
          const lateral=navegacionPiloto(pantallaPiloto,true)
          if(lateral)dialog('Menú',lateral)
          return
        }
        case 'atajo':{
          if(!state.pilot||state.user?.role!=='driver'||state.legal?.pending)return
          const key=el.dataset.rapido,description=motivoRapido(key)
          if(description&&Object.hasOwn(state.services,key)&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
            draft={...newRequest(key,activeZone()?.id),description}
          }
          return
        }
        case 'filter':{
          serviceFilter=el.dataset.group
          $('#catalog').innerHTML=serviceCatalog(state.services,serviceFilter,state.pilot)
          $('#catalog [aria-pressed="true"]').focus({preventScroll:true})
          return
        }
        case 'example':{
          if(!state.demo||state.user)return
          const job=el.dataset.vehicle==='moto'?state.example_moto_job_id:state.example_job_id
          if(!job)return
          await api('/api/demo',{as:'driver'})
          return go('job/'+job)
        }
        case 'fill-example':{
          if((!state.trial&&!state.pilot)||!draft)return
          const form=$('#request')
          const type=form.elements.vehicle_type.value||'moto'
          const hints=requestHints(draft.service,type)
          form.elements.vehicle_type.value=type
          draft.vehicle_type=type
          form.querySelector('#vehicleLabel').textContent=hints.label
          const fields=exampleFields.get(draft)||{}
          for(const key of ['vehicle','description']){
            const input=form.elements[key]
            if(!input.value.trim()||input.value===fields[key])input.value=fields[key]=hints[key]
          }
          exampleFields.set(draft,fields)
          if(draft.service==='tow'){
            if(!form.dataset.locating)ubicacion.example()
          }else if(!form.elements.address.value.trim()&&draft.lat==null&&!form.dataset.locating){
            if(!form.dataset.dirty){
              const zone=state.zones.find(z=>z.name==='Tafí Viejo')
              if(zone)form.elements.zone_id.value=zone.id
              chooseZone(form,draft)
            }
            ubicacion.example('Punto de prueba · Portón azul')
          }
          refrescarMotivos(form)
          form.dataset.dirty='1'
          toast('Datos de práctica cargados. Podés editarlos antes de confirmar.')
          return
        }
        case 'close':return modal.close()
        case 'cerrar-texto':{
          const texto=el.closest('details')
          texto.open=false
          texto.querySelector('summary').focus()
          return
        }
        case 'refresh':return refresh()
        case 'demo':return renderDemo()
        case 'descargar-presupuesto':return descargarPresupuesto(el,state,api)
        case 'solicitudes-datos':return showRights()
        case 'ordenar-propuestas':return ordenarPropuestas(el)
        case 'docs-provider':{
          if(!state.trial)return
          if(draft&&!confirm('¿Salir del pedido y pasar a la ficha del prestador? Se descartará tu borrador.'))return
          await api('/api/demo',{as:'provider'})
          modal.close()
          draft=null
          return go('profile')
        }
        case 'cuenta-piloto':
        case 'account':return dialog(state.user.name,`<div class="stack small">
          <p>${names[role()]} · ${esc(state.user.phone)}</p>
          ${state.pilot&&role()==='admin'&&!state.pilotMail?'<button class="btn" data-act="invitar">Invitar al piloto</button>':''}
          ${state.pilot&&state.legal?'<button class="btn secondary" data-act="privacidad">Términos y privacidad</button>':''}
          ${state.pilot&&state.user?rightsButton:''}
          ${state.pilot&&state.pilotMail?(state.pilotVerified?'<p class="dg-codigo">Correo de recuperación verificado</p>':'<button class="btn" data-act="vincular">Vincular correo de recuperación</button>'):''}
          ${state.pilot?'<button class="btn secondary" data-act="resguardo">Generar código de respaldo</button>':''}
          <button class="btn secondary" data-act="logout">Cerrar sesión</button></div>`)
        case 'privacidad':if(state.pilot&&state.user&&!state.legal.pending)return dialog('Términos y privacidad',preferenciasPiloto(state,esc)+rightsButton)
          return
        case 'invitar':if(state.pilot&&state.user?.role==='admin')return login('invitar')
          return
        case 'resguardo':if(state.pilot&&state.user)return login('resguardo')
          return
        case 'vincular':if(state.pilotMail&&state.user&&!state.pilotVerified)return login('vincular')
          return
        case 'avisos':return opcionesAvisos()
        case 'activar-avisos':return cambiarAvisos()
        case 'logout':await api('/api/logout',{});vivo.sync();modal.close();draft=null;return tipoApp&&!state.pilot?location.assign('/'):go('home')
        case 'login':return login('login',el.dataset.join==='1')
        case 'register':return login('register',el.dataset.join==='1')
        case 'join':if(state.pilot||tipoApp==='cliente')return location.assign('/conductor/')
          return state.trial?signedIn((await api('/api/demo',{as:'second'})).user):login('register',true)
        case 'zones':return dialog('Zona de asistencia',`<form class="stack" id="zones"><label>Localidad<select name="zone_id" required>${options(activeZone())}</select></label><button class="btn">Elegir localidad</button></form>`)
        case 'gps':return locateRequest($('#request'),draft,state.zones,navigator.geolocation)
        case 'cancel-job':return cancelJob(el,dialog,modal,esc)
        case 'cancel-draft':
          ubicacion?.pause()
          return dialog('¿Descartar esta solicitud?',`<div class="stack"><p>Todavía no enviaste el pedido. Si lo descartás, se borrarán los datos que completaste.</p>
            <div class="destructive"><button type="button" class="btn" data-act="discard-draft">Descartar solicitud</button></div>
            <button type="button" class="btn secondary" data-act="close">Seguir editando</button></div>`)
        case 'discard-draft':
          draft=null
          modal.close()
          return go('home')
        case 'help':
          if(sitioPublico&&!state.legal)state.legal=(await api('/api/state')).legal
          if(state?.pilot)return dialog('Cómo probar DaleGo',`<ol class="instructions">
          <li>En un celular abrí Cliente y en otro Conductor. Ingresá en cada uno con su propia cuenta.</li>
          <li>El prestador necesita una ficha habilitada y disponible. En la misma localidad, pedí un servicio que pueda atender.</li>
          <li>El prestador abre Pedidos y cotiza. El cliente elige la oferta y ambos pueden conversar hasta finalizar la prueba.</li>
          </ol><p>Los pedidos y las conversaciones quedan guardados. Administración puede revisarlos. Usá solo datos ficticios y no envíes dinero. Este piloto no presta asistencia real.</p>
          ${state.legal?documentosPiloto(state,tipoApp!=='cliente',esc):''}
          ${state.user&&state.legal&&!state.legal.pending?'<button class="btn secondary" data-act="privacidad">Preferencia de promociones</button>':''}`)
          if(tipoApp)return dialog('Cómo funciona',tipoApp==='conductor'?
          '<p>En Pedidos elegí una solicitud compatible para cotizar. Desde Perfiles podés probar un prestador en moto, una grúa o un móvil de auxilio. Completá Mi ficha para revisar tus servicios y la documentación de ejemplo.</p><p>Los datos de prueba se borran al reiniciar o al cumplir una hora. No hay viajes ni cobros reales.</p>':
          '<p>Elegí el servicio y el vehículo. Usá datos de ejemplo y revisá la solicitud. Podés recibir propuestas simuladas o probar la app Conductor en el mismo navegador para cotizar.</p><p>Los datos de prueba se borran al reiniciar o al cumplir una hora. No hay viajes ni cobros reales.</p>')
          return dialog('Cómo funciona',state.trial?
          `<ol class="instructions"><li>Elegí un servicio y marcá Auto o Moto. Tocá Completar con datos de ejemplo.</li><li>Simulá el pedido en Tafí Viejo para comparar precios y demoras.</li><li>Elegí una oferta y usá Perfiles para continuar como prestador o revisar la comisión como Equipo DaleGo.</li></ol><p>La práctica dura como máximo una hora. Las tarifas son ficticias. No hay cobros ni envíos de auxilio.</p>`:
          `<ol class="instructions"><li>Elegí el servicio, indicá si es para un auto o una moto y contanos qué necesitás. Podés usar el GPS o indicar una dirección.</li><li>Compará precios, demoras y calificaciones. En el presupuesto podés ver cómo se traslada el prestador, incluso si llega en moto.</li><li>Al elegir una propuesta compartís los datos de encuentro con el prestador. Pagale directamente por el medio acordado.</li></ol><p>El equipo de DaleGo puede revisar pedidos, conversaciones e incidencias. Usá datos de prueba en la demo. La plataforma no sustituye a emergencias.</p>`)
        case 'send':{
          const zone=state.zones.find(z=>z.id===draft.zone_id)
          const payload=requestPayload(draft,zone)
          if(!state.trial&&state.needs_dni)payload.dni=$('#request').elements.dni?.value
          const {id}=await api('/api/jobs',payload).catch(error=>{
            if(error.status<500)throw error
            throw Error(payload.request_id?'No pudimos confirmar el envío. Reintentá sin editar el pedido o revisá Mis pedidos.':
              'No pudimos confirmar el envío. Revisá Mis pedidos antes de volver a enviar.')
          })
          modal.close();draft=null
          return go('job/'+id)
        }
      }
    })
  })
  document.addEventListener('input',e=>{
    const {form,name}=e.target
    if(form)form.dataset.dirty='1'
    if(form?.id==='request'&&draft)delete exampleFields.get(draft)?.[name]
  })
  document.addEventListener('change',e=>{
    const f=e.target.form
    if(f?.id!=='request'||!draft)return
    if(e.target.name==='zone_id')chooseZone(f,draft)
    if(e.target.name==='vehicle_type'){
      draft.vehicle_type=e.target.value
      const hints=requestHints(draft.service,draft.vehicle_type)
      f.querySelector('#vehicleLabel').textContent=hints.label
      f.elements.vehicle.placeholder=hints.model
      f.elements.description.placeholder=hints.description
      const fields=exampleFields.get(draft)
      if(fields)for(const key of Object.keys(fields)){
        const input=f.elements[key]
        if(input.value===fields[key]){
          fields[key]=hints[key]
          input.value=hints[key]
        }
      }
    }
  })
  document.addEventListener('submit',event=>{
    const f=event.target
    if(f.closest?.('#dg-taller,#dg-card'))return
    if(f.hasAttribute('data-pa-form')||f.hasAttribute('data-consulta-form')) return
    event.preventDefault()
    const b=Object.fromEntries(new FormData(f))
    if(f.id==='filtro-historial'&&state.pilot&&tipoApp&&state.user&&!state.legal?.pending){
      if(b.desde>b.hasta)return toast('La fecha de inicio debe ser anterior o igual a la de fin.')
      return go('history/fechas/'+b.desde+'/'+b.hasta)
    }
    guard(async()=>{
      if(state.pilot&&state.user&&(f.id==='dg-rights'||f.dataset?.reply)){
        const payload=f.dataset.reply?{request_id:f.dataset.reply,reply:b.reply}:{request_type:b.request_type}
        if(f.dataset.reply&&!confirm('La respuesta quedará registrada y será visible en esta cuenta. ¿Confirmás?'))return
        await api(rightsPath(),payload)
        await showRights()
        toast(f.dataset.reply?'Respuesta registrada.':'Consultá la referencia y el estado en Mis solicitudes.')
        return
      }
      if(state.pilot&&state.user&&(f.id==='dg-extra'||f.dataset?.decide)){
        const jobId=f.dataset.jobId
        if(route()!=='job/'+jobId)throw Error('Volvé a abrir el pedido.')
        let body
        if(f.id==='dg-extra'){
          const labor=cents(b.labor),materials=cents(b.materials)
          if(BigInt(labor)+BigInt(materials)<1n)throw Error('Ingresá un importe mayor que cero.')
          f.dataset.requestId||=crypto.randomUUID()
          body={action:'propose',request_id:f.dataset.requestId,description:b.description,labor,materials}
        }else{
          const action=event.submitter?.value
          if(!['accepted','rejected'].includes(action))return
          if(!confirm(action==='accepted'?'¿Aceptás sumar este importe al total de prueba?':'¿Rechazás este adicional?'))return
          body={action,addition_id:f.dataset.decide}
        }
        await api('/api/jobs/'+jobId+'/additions',body)
        await refresh()
        toast(f.id==='dg-extra'?'Adicional enviado al cliente.':'Decisión registrada.')
        return
      }
      if(state.pilot&&state.user&&(f.id==='pilot-consent'||f.id==='pilot-marketing')){
        const {version,user,settings}=f.dataset
        const aceptar=f.id==='pilot-consent'
        const body=aceptar?acuerdosPiloto(b,role()==='provider',version,settings):{version,marketing:b.legal_marketing==='on'}
        try{await api(aceptar?'/api/pilot/consent':'/api/pilot/marketing',{...body,expected_user_id:user})}
        catch(error){
          if([403,409].includes(error.status)){modal.close();await refresh()}
          throw error
        }
        if(!aceptar)modal.close()
        await refresh()
        toast(aceptar?'Guardamos tu aceptación.':'Guardamos tu preferencia de promociones.')
        return
      }
      if(f.id==='zones'){zoneId=b.zone_id;modal.close();return refresh()}
      if(f.id==='auth') return signedIn((await api('/api/'+f.dataset.kind,b)).user)
      if(f.id==='request'){
        if(!Object.hasOwn(state.vehicle_types,b.vehicle_type))return toast('Elegí si el servicio es para un auto o una moto.')
        if(f.dataset.locating)return toast('Esperá el resultado del GPS o detenelo para elegir una dirección.')
        ubicacion?.validar?.()
        ubicacion?.pause()
        delete b.dni
        delete draft.personal_provider_id
        if(state.trial)b.simulate=b.simulate==='on'
        Object.assign(draft,b);zoneId=b.zone_id
        if(state.trial&&!state.user)return signedIn((await api('/api/demo',{as:'driver'})).user)
        return confirmRequest()
      }
      if(!f.dataset.op)return
      if(b.stars)b.stars=Number(b.stars)
      const question=b.status==='completed'?(state.pilot?'¿Finalizás la prueba? Se registrará una comisión simulada.':'¿Confirmás que terminaste el servicio? Se registrará la comisión acordada.'):
        b.status==='cancelled'&&!f.hasAttribute('data-confirm-cancel')?'¿Confirmás que querés cancelar este pedido?':
        b.quote_id?confirmarPropuesta(f,b.payment,state.demo||state.pilot):''
      if(question&&!confirm(question))return
      try{await api('/api/jobs/'+f.dataset.id+'/'+f.dataset.op,b)}
      catch(error){
        if([403,404,409].includes(error.status)&&f.isConnected){
          if(f.hasAttribute('data-confirm-cancel'))modal.close()
          await refresh()
        }
        throw error
      }
      if(f.hasAttribute('data-confirm-cancel'))modal.close()
      await refresh()
      toast('Se guardó el cambio.')
    })
  })
  const pausar=()=>{vivo.sync();ocultarClaves(document);ubicacion?.pause()}
  window.addEventListener('pagehide',pausar)
  window.addEventListener('pageshow',sincronizarCanal)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pausar();else if(state?.pilot){sincronizarCanal();void actualizarSiVisible()}})
  window.addEventListener('hashchange',()=>{
    ubicacion?.destroy();ubicacion=null
    if(!route().startsWith('request/')&&route()!=='documentacion')draft=null
    modal.close();window.scrollTo(0,0);refresh()
  })
  timer=setInterval(actualizarSiVisible,12000)
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
  refresh()
}
