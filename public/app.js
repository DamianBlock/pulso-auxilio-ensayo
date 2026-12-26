import {icon,serviceBike} from './icons.js'
import {detail,labels,vehicleLabel} from './detail.js'
import {panel,serviceGroups} from './panels.js'
const $=s=>globalThis.document?.querySelector(s)
const main=$('#main'), modal=$('#modal')
const tabs={
  driver:{home:'Pedir auxilio',history:'Mis pedidos'},
  provider:{jobs:'Pedidos',profile:'Mi ficha',account:'Mi cuenta'},
  admin:{overview:'Resumen',providers:'Prestadores',ledger:'Comisiones',rules:'Reglas',zones:'Cobertura',incidents:'Incidencias'}
}
const names={driver:'Conductor',provider:'Prestador',admin:'Administración'}
const demos={driver:'Inés · Conductora',provider:'Auxilio del Cerro · Prestador',second:'Taller Norte · Prestador',admin:'Equipo DaleGo · Administración'}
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
const activeZone=()=>state.zones.find(z=>z.id===zoneId)||state.zones[0]
const route=()=>location.hash.slice(1)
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
  if(!modal.open) modal.showModal()
}
async function api(path,body){
  const r=await fetch(path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await r.json()
  if(!r.ok){
    if(r.status===401&&state?.user){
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
function header(tab){
  const u=state.user
  const active=tab==='job'?(role()==='driver'?'history':defaultTab()):tab
  const nav=Object.entries(tabs[role()]).map(([k,title])=>`<a href="#${k}" ${active===k?'aria-current="page"':''}>${title}</a>`).join('')
  $('#head').innerHTML=`<div class="wrap bar">
    <a class="brand" href="#${defaultTab()}"><img src="/mark.svg" width="39" height="39" alt=""><b>DaleGo</b></a>
    <nav aria-label="Secciones">${nav}</nav>
    <div class="tools">${state.demo?`<button data-act="demo" class="demo">${icon('swap',16)} ${state.trial?'Perfiles':'Demo'}</button>`:''}
    ${u?`<button class="avatar" aria-label="Cuenta de ${esc(u.name)}" data-act="account">${esc(u.name.slice(0,1).toUpperCase())}</button>`:
    state.trial?'':`<button data-act="login" class="btn dark">${icon('user',18)} Ingresar</button>`}</div></div>
    ${state.trial?`<div class="trial-note"><strong>${u?esc(u.name)+' · ':''}Demo</strong> · Usá datos ficticios. Sin pedidos ni pagos reales.</div>`:''}`
}
function history(jobs){
  return `<div class="stack"><div class="flex"><h1>Mis pedidos</h1><button class="btn secondary" data-act="refresh">${icon('refresh',17)} Actualizar</button></div>${jobs.length?jobs.map(row).join(''):
    `<section class="card stack"><h2>Tu primer pedido</h2><p>Acá vas a comparar presupuestos y seguir la asistencia que elijas.</p>
    <div><${state.user?'a href="#home"':'button data-act="login"'} class="btn">${state.user?'Pedir auxilio':'Ingresar a mi cuenta'}</${state.user?'a':'button'}></div></section>`}</div>`
}
function row(j){
  return `<a class="card jobrow" href="#job/${j.id}"><div class="tile">${icon(j.service,26)}</div>
    <div class="grow"><h3>${esc(state.services[j.service])} · ${esc(vehicleLabel(state,j))}</h3>
    <small>${esc(j.zone_name)} · ${date(j.created_at)}${j.status==='open'?' · '+j.quote_count+(j.quote_count===1?' propuesta':' propuestas'):''}</small></div>${status(j.status)}${icon('arrow')}</a>`
}
let serviceFilter='all'
export function serviceCatalog(services,filter='all'){
  const groups=serviceGroups(services)
  if(!groups.some(g=>g.id===filter))filter='all'
  const options=[{id:'all',label:'Todos'},...groups]
  return `<div class="service-filters" role="group" aria-label="Filtrar servicios">
    ${options.map(({id,label})=>`<button data-act="filter" data-group="${id}" aria-pressed="${id===filter}" aria-controls="services">${label}</button>`).join('')}
    </div>
    <div class="services" id="services" aria-live="polite">
    ${groups.filter(g=>filter==='all'||g.id===filter).map(group=>group.keys.map(key=>`<a class="service" data-group="${group.id}" href="#request/${esc(key)}">
      <span class="tile">${icon(key,27)}</span>
      <div><h3>${esc(services[key])}</h3><p>${esc(copy[key])}</p></div>
      ${icon('arrow',18)}</a>`).join('')).join('')}</div>`
}
function home(jobs){
  const zone=activeZone(),current=jobs.filter(x=>!['completed','cancelled'].includes(x.status))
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
    ${!state.user&&!state.demo?`<section class="portada"><h2>Instalá DaleGo en tu celular</h2>
      <div class="portada-pasos"><div><h3>Si necesitás auxilio</h3><p>Pedí el servicio, compará presupuestos y elegí.</p></div>
      <div><h3>Si sos prestador</h3><p>Creá tu cuenta, completá tu ficha y esperá la aprobación.</p></div></div>
      <button class="btn" data-instalar>Instalar DaleGo</button><p id="pasos" role="status"></p>
      <small>Versión de prueba: usá solo datos ficticios.</small></section>`:''}
    ${current.length?`<div class="stack group"><h2>En curso</h2>${current.map(row).join('')}</div>`:''}
    <section class="group"><div class="flex"><h2>Elegí un servicio</h2><button class="link" data-act="help">¿Cómo funciona?</button></div>
      <div id="catalog">${serviceCatalog(state.services,serviceFilter)}</div></section>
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
  // La API compara texto recortado y normalizado y acepta el canal abierto sin clave.
  for(const key of ['vehicle','description','address']){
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
function frasesPara(service,type){
  const v=type==='moto'?'La moto':type==='car'?'El auto':'El vehículo'
  const frases={
    tire:['Pinché una rueda','Se reventó la cubierta','La rueda pierde aire'],
    battery:[v+' no arranca','La batería está descargada','No enciende el tablero'],
    fuel:['Me quedé sin nafta','Me quedé sin gasoil'],
    mechanic:[v+' no arranca',v+' se apagó andando','Se cortó un cable o una cadena','Hace un ruido raro'],
    tow:['Necesito llevarlo a un taller','Quedó varado y no se mueve','Tuve un choque leve'],
    locksmith:['Perdí la llave','La llave quedó adentro','La cerradura está trabada'],
    electrical:['No andan las luces','Salta un fusible'],
    scan:['Se prendió una luz en el tablero']
  }
  return frases[service]||[]
}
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
  if(!selected) draft.lat=draft.lon=null
  const hints=requestHints(service,draft.vehicle_type)
  return `<div class="stack">
    <a href="#home" class="back">${icon('left',17)} Cambiar servicio</a>
    <h1>${esc(state.services[service])}</h1>
    <form id="request" class="columns">
    <div class="stack">
      <section class="card stack">
      <fieldset class="vehicle-types"><legend>¿Qué vehículo necesita atención?</legend>
        <div>${Object.entries(state.vehicle_types).map(([type,name])=>`<label>
          <input type="radio" name="vehicle_type" value="${esc(type)}" required ${draft.vehicle_type===type?'checked':''}>
          ${icon(type,26)} ${esc(name)}</label>`).join('')}</div>
      </fieldset>
      ${state.trial?`<button type="button" class="btn secondary" data-act="fill-example">Completar con datos de ejemplo</button>`:''}
      <label><span id="vehicleLabel">${esc(hints.label)}</span><input name="vehicle" value="${esc(draft.vehicle)}" required minlength="2" maxlength="100" placeholder="${esc(hints.model)}"></label>
      <div class="frases" role="group" aria-label="Frases rápidas">${frasesPara(service,draft.vehicle_type).map(t=>`<button type="button" data-frase="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <label>${esc(prompts[service]||'¿Qué necesitás resolver?')}<textarea name="description" rows="3" required minlength="3" maxlength="800" placeholder="${esc(hints.description)}">${esc(draft.description)}</textarea></label>
      <small>Estos datos son visibles para prestadores compatibles. Evitá incluir teléfonos, patentes o direcciones.</small>
      </section>
      <section class="card stack"><div class="flex"><h2>Ubicación</h2>${state.trial?'':`<button class="btn secondary" type="button" data-act="gps">${icon('gps',17)} Usar GPS</button><button class="btn secondary" type="button" data-act="mapa">Marcar en el mapa</button>`}</div>
      <label>Localidad<select name="zone_id" required><option value="">Elegí una localidad</option>${options(selected)}</select></label>
      <small id="geoStatus">${draft.lat!=null?'Ubicación GPS guardada para este pedido.':'Sin GPS, la búsqueda usa el centro de la localidad como referencia.'}</small>
      <label>${state.trial?'Punto de encuentro ficticio':'Dirección exacta o punto de encuentro'}<input name="address" value="${esc(draft.address)}" required minlength="3" maxlength="200" placeholder="${state.trial?'Ej. Portón azul de práctica':'Calle, altura y una referencia'}" autocomplete="off"></label>
      </section>
    </div>
    <aside class="card stack"><h2>Antes de pedir</h2><p>Recibí propuestas sin compromiso. Vas a poder comparar el importe y la demora antes de elegir.</p>
      ${state.trial?`<div class="notice stack"><label class="inline"><input type="checkbox" name="simulate" ${draft.simulate===false?'':'checked'}> Recibir presupuestos simulados</label>
      <small>Usá Tafí Viejo para ver propuestas de ejemplo. Podés desmarcar esta opción y cotizar vos desde Perfiles.</small></div>`:
      `<div class="notice">${icon('shield',20)} Solo el prestador que contrates recibirá tu dirección y teléfono. DaleGo accede para gestionar el servicio.</div>`}
      ${state.exemptions.length?`<label>Canal del pedido<select name="personal_provider_id"><option value="">Pedido abierto · Comparar</option>${state.exemptions.map(x=>`<option value="${x.provider_id}" ${draft.personal_provider_id===x.provider_id?'selected':''}>Directo · ${esc(x.provider_name)}</option>`).join('')}</select></label>`:''}
      <button class="btn">Revisar pedido ${icon('arrow',18)}</button>
      <small>Si hay personas heridas o peligro inmediato, contactá al servicio de emergencias de tu zona.</small>
    </aside></form></div>`
}
function renderDemo(){
  dialog('Probar perfiles',`<p>${state.trial?'Cada navegador tiene su propia práctica. Podés cambiar de perfil sin perder el pedido. La práctica se borra al cabo de una hora o al reiniciar el servidor. Usá solo datos ficticios.':'Usá datos ficticios. Podés cambiar de perfil sin perder el pedido. Al apagar el servidor se borra toda la práctica.'}</p>
   <div class="stack small">${Object.entries(demos).map(([key,name])=>`<button data-as="${key}" class="btn secondary">${name} ${icon('arrow',17)}</button>`).join('')}</div>`)
}
function login(kind='login',join=false){
  if(state.trial)return renderDemo()
  const signup=kind==='register',terms=state.settings
  const provider=join?`<p class="notice">${terms.registration_cents||terms.monthly_cents?'Alta '+money(terms.registration_cents)+' · Mensualidad '+money(terms.monthly_cents)+' · Coordinación manual.':'Registro gratis y sin mensualidad.'}
    Comisión vigente ${terms.commission_enabled&&!(Date.parse(terms.promo_until)>Date.now())?String(terms.commission_bps/100).replace('.',',')+' %':'desactivada'}. No se aplica sobre repuestos ni materiales.</p>`:''
  dialog(signup?(join?'Sumate como prestador':route().startsWith('request/')?'¿A quién tiene que buscar el prestador?':'Creá tu cuenta de conductor'):'Ingresá a tu cuenta',
    `<form id="auth" class="stack" data-kind="${kind}">
    ${provider}${signup?`<input type="hidden" name="role" value="${join?'provider':'driver'}"><label>${join?'Nombre o negocio':'Nombre'}<input name="name" autocomplete="name" minlength="2" maxlength="80" required></label>`:''}
    <label>${signup?'Celular con código de área':'Celular o correo'}<input name="phone" type="${signup?'tel':'text'}" autocomplete="${signup?'tel':'username'}" placeholder="381 555 1234" required maxlength="254"></label>
    ${signup?'<label>Correo (opcional)<input name="email" type="email" autocomplete="email" maxlength="254"></label>':''}
    <label>Contraseña<input name="password" autocomplete="${signup?'new-password':'current-password'}" type="password" minlength="10" maxlength="128" placeholder="Mínimo 10 caracteres" required></label>
    ${join&&(terms.registration_cents||terms.monthly_cents)?`<label class="inline"><input type="checkbox" name="terms_at" value="${terms.updated_at}" required>Acepto las tarifas indicadas</label>`:''}
    ${signup?aceptacion(join):''}<button class="btn">${signup?'Crear cuenta':'Ingresar'}</button></form>
    ${state.google_client_id?'<div id="google"></div>':''}
    <button class="link" data-act="${signup?'login':'register'}">${signup?'Ya tengo cuenta':'Crear cuenta de conductor'}</button>
    ${state.demo?'<button class="btn secondary" data-act="demo">Usar perfiles de práctica</button>':''}`)
  if(state.google_client_id)googleButton(join)
}
function aceptacion(provider){
  if(state.demo||state.trial)return ''
  return `<label class="inline"><input type="checkbox" name="accept" value="si" required><span>Acepto los <a href="/legal.html" target="_blank">términos y la política de privacidad</a>, y que mis datos se guarden en servidores de Estados Unidos.</span></label>
    ${provider?'<label class="inline"><input type="checkbox" name="accept_docs" value="si" required><span>Acepto que DaleGo verifique mi identidad, licencia, cédula y seguro, y anote sus vencimientos.</span></label>':''}`
}
let googleScript,googleCredential
async function googleButton(join){
  googleScript??=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://accounts.google.com/gsi/client'
    script.onload=resolve
    script.onerror=()=>{googleScript=null;script.remove();reject()}
    document.head.append(script)
  })
  try{await googleScript}catch{return toast('No se pudo cargar el acceso con Google.')}
  const box=modal.querySelector('#google')
  if(!box)return
  google.accounts.id.initialize({client_id:state.google_client_id,callback:async({credential})=>{
    try{
      googleCredential=credential
      const result=await api('/api/google',{credential})
      if(result.user)return signedIn(result.user)
      googlePhone(join)
    }catch(error){toast(error.message)}
  }})
  google.accounts.id.renderButton(box,{theme:'outline',size:'large',text:'continue_with',locale:'es-419',width:Math.min(box.clientWidth||320,400)})
}
function googlePhone(join){
  const terms=state.settings,paid=join&&(terms.registration_cents||terms.monthly_cents)
  dialog(join?'Sumate como prestador':'Falta tu celular',`<form id="googlePhone" class="stack">
    <input type="hidden" name="role" value="${join?'provider':'driver'}">
    <label>Celular con código de área<input name="phone" type="tel" autocomplete="tel" placeholder="381 555 1234" required maxlength="35"></label>
    ${paid?`<p class="notice">Alta ${money(terms.registration_cents)} · Mensualidad ${money(terms.monthly_cents)} · Coordinación manual.</p><label class="inline"><input type="checkbox" name="terms_at" value="${terms.updated_at}" required>Acepto las tarifas indicadas</label>`:''}
    ${aceptacion(join)}<button class="btn">Crear cuenta</button></form>`)
}
function confirmRequest(){
  if(!draft)return
  if(!state.user) return login('register')
  const z=state.zones.find(x=>x.id===draft.zone_id)
  if(!z) return toast('Revisá la localidad seleccionada.')
  const direct=state.exemptions.find(x=>x.provider_id===draft.personal_provider_id)
  if(draft.personal_provider_id&&!direct)return toast('Revisá el canal del pedido. La acreditación ya no está disponible.')
  dialog('Revisá tu pedido',`<div class="stack"><h3>${esc(state.services[draft.service])} · ${esc(vehicleLabel(state,draft))}</h3>
    <p class="prose">${esc(draft.description)}</p><p>${esc(z.name)} · ${esc(draft.address)}</p>
    <small>${draft.lat!=null?'La búsqueda usará tu ubicación GPS.':'La búsqueda usará el centro de la localidad. Confirmá que la dirección esté dentro de la zona.'}</small>
    <small>${direct?'Pedido dirigido a '+esc(direct.provider_name):'Pedido abierto a prestadores compatibles.'} Se envía una solicitud de presupuesto. Todavía no contrataste un servicio.</small>
    ${state.trial?`<p class="notice">Vas a simular el pedido como Inés. No se contactará a ningún prestador real.</p>`:''}
    <button class="btn" data-act="send">${state.trial?'Simular pedido':'Solicitar presupuestos'}</button><button class="btn secondary" data-act="close">Editar</button></div>`)
}
async function signedIn(user){
  modal.close()
  const keep=route().startsWith('request/')&&draft?.vehicle&&user.role==='driver'
  if(!keep) draft=null
  if(keep){await refresh();confirmRequest()}
  else go(user.role==='provider'?'jobs':user.role==='admin'?'overview':'home')
}
let gpsVersion=0
export function locateRequest(f,draft,zones,geolocation){
  const el=f.querySelector('#geoStatus'),picker=f.elements.zone_id
  const token=String(++gpsVersion)
  f.dataset.locating=token
  draft.lat=draft.lon=null
  function finish(){
    if(!f.isConnected||f.dataset.locating!==token)return false
    delete f.dataset.locating
    return true
  }
  function unavailable(error){
    const reason={1:' El permiso de ubicación está bloqueado.',2:' El teléfono no pudo determinar la posición.',3:' La búsqueda tardó demasiado; volvé a intentar.'}[error?.code]||''
    if(finish())el.textContent='Sin acceso a tu GPS. La búsqueda usará el centro de la localidad que elijas.'+reason
  }
  if(!geolocation)return unavailable()
  el.textContent='Buscando ubicación…'
  function located({coords}){
    if(!finish())return
    const {latitude:lat,longitude:lon}=coords
    const r=Math.PI/180
    const candidates=zones.map(z=>[z,12742.0176*Math.asin(Math.sqrt(Math.sin((lat-z.lat)*r/2)**2+Math.cos(lat*r)*Math.cos(z.lat*r)*Math.sin((lon-z.lon)*r/2)**2))]).filter(([z,d])=>d<=z.radius_km).sort((a,b)=>a[1]-b[1])
    if(!candidates.length){
      picker.value=draft.zone_id=''
      el.textContent='Estás fuera de cobertura según el GPS. Volvé a intentar o elegí la localidad si el vehículo está en otra zona.'
      return
    }
    picker.value=draft.zone_id=candidates[0][0].id
    draft.lat=lat;draft.lon=lon
    el.textContent='GPS activo · Precisión aproximada de '+Math.round(coords.accuracy)+' m. Confirmá la dirección.'
    f.dispatchEvent?.(new Event('gps-listo',{bubbles:true}))
  }
  try{geolocation.getCurrentPosition(located,unavailable,{timeout:10000,enableHighAccuracy:true})}
  catch{unavailable()}
}
export function chooseZone(f,draft){
  delete f.dataset.locating
  draft.zone_id=f.elements.zone_id.value
  draft.lat=draft.lon=null
  f.querySelector('#geoStatus').textContent='La búsqueda usa el centro de la localidad como referencia.'
}
async function marcarEnMapa(){
  const f=$('#request'),picker=f.elements.zone_id,el=f.querySelector('#geoStatus')
  const zona=state.zones.find(z=>z.id===picker.value)||state.zones[0]
  const {elegirPunto}=await import('./mapa.js')
  const punto=await elegirPunto(draft.lat!=null?draft:zona)
  if(!punto||!f.isConnected)return
  delete f.dataset.locating
  const r=Math.PI/180,km=z=>12742.0176*Math.asin(Math.sqrt(Math.sin((punto.lat-z.lat)*r/2)**2+Math.cos(punto.lat*r)*Math.cos(z.lat*r)*Math.sin((punto.lon-z.lon)*r/2)**2))
  const cercana=state.zones.filter(z=>km(z)<=z.radius_km).sort((a,b)=>km(a)-km(b))[0]
  if(!cercana){el.textContent='Ese punto está fuera de las localidades con cobertura.';return}
  picker.value=draft.zone_id=cercana.id
  draft.lat=punto.lat;draft.lon=punto.lon
  const direccion=f.elements.address
  if(direccion&&!direccion.value.trim()){direccion.value='Punto marcado en el mapa';direccion.dispatchEvent(new Event('input',{bubbles:true}))}
  el.textContent='Punto marcado en el mapa. Agregá una referencia en la dirección (ruta, kilómetro, algo que se vea).'
}
function ctx(tab,jobs){return {state,tab,jobs,esc,api,date,money,status,go,refresh,toast}}
async function refresh(quiet=false){
  const version=++rev
  try{
    const nextState=await api('/api/state')
    if(version!==rev) return
    if(state?.user?.id&&nextState.user?.id!==state.user.id){
      draft=null
      modal.close()
      main.replaceChildren()
      quiet=false
    }
    state=nextState
    const [target,key]=route().split('/')
    const tab=Object.hasOwn(tabs[role()],target)||target==='job'&&state.user||target==='request'&&role()==='driver'?target:defaultTab()
    const jobView=tab==='job'&&/^[a-z0-9-]+$/i.test(key||'')
    let jobs=[],data
    if(jobView) data=await api('/api/jobs/'+key)
    else if(state.user&&!['request','profile','account','rules','zones','incidents','ledger','providers'].includes(tab)) jobs=(await api('/api/jobs')).jobs
    if(version!==rev) return
    const result=JSON.stringify([route(),state,jobs,data])
    // Una cancelación retira los datos privados aun con un mensaje en edición.
    if(data?.job.status==='cancelled'&&lastStatus!=='cancelled')quiet=false
    if(quiet&&(result===lastResult||editing())) return
    const c=ctx(tab,jobs)
    const html=jobView?detail(c,data):role()!=='driver'?await panel(c):tab==='history'?history(jobs):tab==='request'?request(key):home(jobs)
    if(version!==rev||quiet&&editing()) return
    lastResult=result
    lastStatus=data?.job.status
    header(tab)
    main.innerHTML=html
    const chat=$('.chat')
    if(chat)chat.scrollTop=chat.scrollHeight
    if(!quiet) document.title=(main.querySelector('h1')?.textContent||'Asistencia')+' · DaleGo'
  }catch(error){
    if(version!==rev) return
    if(quiet&&![401,403,404].includes(error.status)){toast('No pudimos actualizar. Revisá tu conexión.');return}
    lastResult=''
    lastStatus=undefined
    modal.close()
    if(state) header(defaultTab())
    main.innerHTML=`<div class="card stack"><h1>No pudimos abrir esta pantalla</h1><p>${esc(error.message)}</p><div class="inline"><a href="#${state?defaultTab():'home'}" class="btn secondary">Volver</a><button class="btn" data-act="refresh">Reintentar</button></div></div>`
  }
}
function editing(){
  return modal.open||inFlight||main.querySelector('form:focus-within,form[data-dirty],details[open]')||document.hidden
}
async function guard(action){
  if(inFlight) return
  inFlight=true
  try{await action()}catch(error){toast(error.message)}finally{inFlight=false}
}
if(typeof document!=='undefined'){
  modal.addEventListener('close',()=>{const t=modal.querySelector('#toast');if(t)document.body.append(t)})
  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-act],[data-as],.skip')
    if(!el) return
    if(el.matches('.skip')){event.preventDefault();main.focus();return}
    guard(async()=>{
      if(el.dataset.as) return signedIn((await api('/api/demo',{as:el.dataset.as})).user)
      switch(el.dataset.act){
        case 'filter':{
          serviceFilter=el.dataset.group
          $('#catalog').innerHTML=serviceCatalog(state.services,serviceFilter)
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
          if(!state.trial||!draft)return
          const form=$('#request')
          const type=form.elements.vehicle_type.value||'moto'
          const hints=requestHints(draft.service,type)
          form.elements.vehicle_type.value=type
          draft.vehicle_type=type
          form.querySelector('#vehicleLabel').textContent=hints.label
          form.elements.vehicle.value=hints.vehicle
          form.elements.description.value=hints.description
          exampleFields.set(draft,{vehicle:hints.vehicle,description:hints.description})
          form.elements.address.value='Punto de prueba · Portón azul'
          const zone=state.zones.find(z=>z.name==='Tafí Viejo')
          if(zone)form.elements.zone_id.value=zone.id
          chooseZone(form,draft)
          form.dataset.dirty='1'
          toast('Datos de práctica cargados. Podés editarlos antes de confirmar.')
          return
        }
        case 'mapa':return marcarEnMapa()
        case 'close':return modal.close()
        case 'refresh':return refresh()
        case 'demo':return renderDemo()
        case 'account':return dialog(state.user.name,`<p>${names[role()]} · ${esc(state.user.phone)}</p>${role()==='admin'||state.demo||state.trial?'':`<form id="changePhone" class="stack"><label>Corregir celular<input name="phone" type="tel" autocomplete="tel" required maxlength="35"></label><label>Contraseña actual<input name="password" type="password" autocomplete="current-password" maxlength="128"></label><small>Si entrás con Google, dejá la contraseña vacía.${role()==='provider'?' Tu ficha vuelve a revisión.':''}</small><button class="btn">Guardar celular</button></form>`}${state.demo||state.trial?'':`<form id="changePassword" class="stack"><label>Contraseña actual<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label><label>Contraseña nueva<input name="next" type="password" autocomplete="new-password" required minlength="10" maxlength="128"></label><button class="btn">Cambiar contraseña</button></form>`}<button class="btn secondary" data-act="logout">Cerrar sesión</button>`)
        case 'logout':await api('/api/logout',{});modal.close();draft=null;return go('home')
        case 'login':return login()
        case 'register':return login('register')
        case 'join':return state.trial?signedIn((await api('/api/demo',{as:'second'})).user):login('register',true)
        case 'zones':return dialog('Zona de asistencia',`<form class="stack" id="zones"><label>Localidad<select name="zone_id" required>${options(activeZone())}</select></label><button class="btn">Elegir localidad</button></form>`)
        case 'gps':return locateRequest($('#request'),draft,state.zones,navigator.geolocation)
        case 'help':return dialog('Cómo funciona',state.trial?
          `<ol class="instructions"><li>Elegí un servicio y marcá Auto o Moto. Tocá Completar con datos de ejemplo.</li><li>Simulá el pedido en Tafí Viejo para comparar precios y demoras.</li><li>Elegí una oferta y usá Perfiles para continuar como prestador o revisar la comisión como Equipo DaleGo.</li></ol><p>La práctica dura como máximo una hora. Las tarifas son ficticias. No hay cobros ni envíos de auxilio.</p>`:
          `<ol class="instructions"><li>Elegí el servicio, indicá si es para un auto o una moto y contanos qué necesitás. Podés usar el GPS o indicar una dirección.</li><li>Compará precios, demoras y calificaciones. En el presupuesto podés ver cómo se traslada el prestador, incluso si llega en moto.</li><li>Al elegir una propuesta compartís los datos de encuentro con el prestador. Pagale directamente por el medio acordado.</li></ol><p>El equipo de DaleGo puede revisar pedidos, conversaciones e incidencias. Usá datos de prueba en la demo. La plataforma no sustituye a emergencias.</p>`)
        case 'send':{
          const zone=state.zones.find(z=>z.id===draft.zone_id)
          const payload=requestPayload(draft,zone)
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
    if(f.hasAttribute('data-pa-form')) return
    event.preventDefault()
    const b=Object.fromEntries(new FormData(f))
    if((f.id==='googlePhone'||f.id==='changePhone'||(f.id==='auth'&&f.dataset.kind==='register'))&&
      !confirm(`¿Tu celular es ${b.phone}? Revisalo: ahí te van a contactar.`))return
    guard(async()=>{
      if(f.id==='changePassword'){await api('/api/password',b);modal.close();await refresh();return toast('Contraseña cambiada. Ingresá de nuevo.')}
      if(f.id==='changePhone'){await api('/api/phone',b);modal.close();await refresh();return toast('Celular actualizado.')}
      if(f.id==='zones'){zoneId=b.zone_id;modal.close();return refresh()}
      if(f.id==='googlePhone') return signedIn((await api('/api/google',{...b,credential:googleCredential})).user)
      if(f.id==='auth') return signedIn((await api('/api/'+f.dataset.kind,b)).user)
      if(f.id==='request'){
        if(!Object.hasOwn(state.vehicle_types,b.vehicle_type))return toast('Elegí si el servicio es para un auto o una moto.')
        if(f.dataset.locating)return toast('Esperá el resultado del GPS o elegí la localidad manualmente.')
        delete draft.personal_provider_id
        if(state.trial)b.simulate=b.simulate==='on'
        Object.assign(draft,b);zoneId=b.zone_id
        if(state.trial&&!state.user)return signedIn((await api('/api/demo',{as:'driver'})).user)
        return confirmRequest()
      }
      if(!f.dataset.op)return
      if(b.stars)b.stars=Number(b.stars)
      const question=b.status==='completed'?'¿Confirmás que terminaste el servicio? Se registrará la comisión acordada.':
        b.status==='cancelled'?'¿Confirmás que querés cancelar este pedido?':
        b.quote_id?(state.demo?'¿Simular la contratación? No se realizará ningún cobro.':'¿Confirmás la contratación por el importe elegido? Se compartirán los datos de contacto.'):''
      if(question&&!confirm(question))return
      try{await api('/api/jobs/'+f.dataset.id+'/'+f.dataset.op,b)}
      catch(error){
        if([403,404,409].includes(error.status)&&f.isConnected)await refresh()
        throw error
      }
      await refresh()
      toast('Se guardó el cambio.')
    })
  })
  window.addEventListener('hashchange',()=>{
    if(!route().startsWith('request/'))draft=null
    modal.close();window.scrollTo(0,0);refresh()
  })
  setInterval(()=>{
    if(!state?.user||document.hidden||inFlight)return
    const page=route()||defaultTab()
    if(page.startsWith('job/')||(!editing()&&/^(history|jobs|home|overview)/.test(page)))return refresh(true)
  },12000)
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
  refresh()
}
