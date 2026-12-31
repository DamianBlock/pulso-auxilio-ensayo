import {icon} from './icons.js'
import {opcionesApps} from './instalar.js'

const fotos={
  mecanica:['mecanica-v1','Mecánico revisando la batería de un auto'],
  ruta:['moto-ruta-v1','Técnico en moto por la ruta con su caja de herramientas trasera']
}
function foto(key){
  const [nombre,alt]=fotos[key]
  return `<img class="dg-foto" src="/${nombre}.webp" width="1080" height="${nombre.startsWith('moto-')?540:539}" alt="${alt}" fetchpriority="high">`
}

// La portada pública funciona sin consultar datos de la cuenta. Los textos
// breves acompañan a las fotos, incluso antes de que carguen las miniaturas.
const servicios={
  tire:['Gomería móvil','Gomero trabajando en una rueda con una llave de impacto'],
  battery:['Auxilio de batería','Pinzas de arranque conectadas a la batería de un auto'],
  fuel:['Combustible','Prestador cargando combustible con un bidón'],
  tow:['Grúa y remolque','Grúa de plataforma trasladando un auto','grua'],
  maintenance:['Service a domicilio','Mecánico que llegó en moto haciendo un service en la calle','moto-service'],
  mechanic:['Mecánica ligera','Mecánico ajustando una pieza del motor con una llave'],
  electrical:['Electricidad','Técnica revisando los fusibles con un multímetro'],
  scan:['Escaneo','Equipo de diagnóstico conectado en el interior del auto'],
  locksmith:['Cerrajería','Cerrajero entregando una llave de auto'],
  parts:['Repuestos','Entrega de filtros y un disco de freno en moto'],
  wash:['Lavado a domicilio','Lavado de un auto con espuma y agua a presión'],
  accessories:['Accesorios','Colocación de un baúl de herramientas en una moto']
}
export function fotoServicio(key,mini=false){
  if(typeof key!=='string'||!Object.hasOwn(servicios,key))return ''
  const [,alt,archivo=key]=servicios[key]
  return mini
    ?`<img class="dg-mini" src="/${key}-mini-v1.webp" width="384" height="192" loading="lazy" decoding="async" fetchpriority="low" alt="">`
    :`<img class="dg-foto" src="/${archivo}-v1.webp" width="832" height="416" alt="${alt}" fetchpriority="high">`
}
function galeria(){
  return `<section class="dg-galeria" aria-labelledby="dg-elegir">
    <h2 id="dg-elegir">Elegí un servicio</h2>
    <p>Entrá a DaleGo Cliente para pedir presupuestos.</p>
    <div class="dg-fichas">${Object.entries(servicios).map(([key,[titulo]])=>
      `<a class="dg-ficha" href="/cliente/#request/${key}">${fotoServicio(key,true)}
        <span>${titulo} ${icon('arrow',18)}</span></a>`).join('')}</div>
  </section>`
}

export function portadaGestion(activar=false){
  return `<section class="card dg-gestion">
    <strong>${icon('shield',21)} Acceso del titular</strong>
    <h1>Gestión de DaleGo</h1>
    <p>Invitá clientes y prestadores, revisá la documentación de prueba y administrá la cobertura, las comisiones y las incidencias.</p>
    ${activar?'<p>La activación se hace una sola vez con el código privado del titular.</p><button type="button" class="btn" data-act="register">Activar mi cuenta de administración</button>':''}
    <button type="button" class="btn ${activar?'secondary':'dark'}" data-act="login">Ingresar al panel ${icon('arrow',18)}</button>
    <a class="back" href="/">Volver al sitio principal</a>
  </section>`
}

export function portadaPiloto(tipo,seleccion=''){
  const prestador=tipo==='conductor', sitio=!tipo
  const elegido=tipo==='cliente'&&Object.hasOwn(servicios,seleccion)
  const imagen=elegido?fotoServicio(seleccion):prestador?fotoServicio('maintenance'):foto(sitio?'ruta':'mecanica')
  const titulo=elegido?servicios[seleccion][0]:sitio?'Auxilio y service para autos y motos':prestador?'Recibí pedidos y enviá presupuestos':'Pedí auxilio para tu auto o moto'
  const descripcion=elegido?'Ingresá para completar los datos del vehículo y la ubicación. Antes de enviar el pedido vas a poder revisarlo.':
    sitio?'Un mecánico en moto, una gomería móvil o una grúa. Elegí el servicio que necesitás y compará presupuestos.':
    prestador?'¿Hacés service en moto? Elegí tu zona y los trabajos que ofrecés. También hay pedidos para móviles de auxilio y grúas.':
    'Marcá dónde estás y elegí quién te asiste según el precio, la demora y las calificaciones.'
  return `<section class="dg-bienvenida">
    <div class="dg-portada-foto${sitio?' dg-ruta':''}">${imagen}</div>
    <div class="dg-presentacion">
      <strong>${icon(sitio?'pin':prestador?'mechanic':'car',19)} ${sitio?'Tucumán':prestador?'DaleGo Conductor':'DaleGo Cliente'}</strong>
      <h1>${titulo}</h1><p>${descripcion}</p>
      ${sitio?'':`<div class="dg-ingreso">
        <button type="button" class="btn" data-act="login">Ingresar ${icon('arrow',18)}</button>
        <button type="button" class="btn secondary" data-act="register" data-join="${prestador?1:0}">Registrarme</button>
      </div>`}
    </div>
  </section>
  ${elegido?'<a class="back dg-volver" href="/">Elegir otro servicio</a>':''}
  ${sitio?opcionesApps(true)+`<nav class="dg-registro" aria-label="Crear una cuenta"><strong>¿Primera vez en DaleGo?</strong>
    ${['cliente','conductor'].map(perfil=>`<a class="link" href="/${perfil}/#registro">Registrarme como ${perfil}</a>`).join('')}</nav>`+galeria():
    `<details class="dg-guia"><summary>Cómo probar ${prestador?'como conductor':'como cliente'}</summary>
    <p>${prestador?'Completá Mi ficha y esperá la habilitación. Activá tu disponibilidad y elegí la misma localidad y el mismo servicio que el cliente.':
      'Elegí un servicio y una localidad que cubra el prestador. Dejá abierto el pedido para recibir su presupuesto.'}</p>
    <p>Usá datos y direcciones de ejemplo. El piloto conserva los pedidos. En la campana de Avisos podés consultar las opciones de tu dispositivo.</p></details>`}
  <small class="dg-aviso-foto">Imágenes ilustrativas generadas con IA.</small>`
}

// Las opciones describen síntomas. La persona puede editar el motivo antes de enviar.
const accesos={
  battery:['No arranca','No arranca'],
  tire:['Pinché','Pinché una rueda'],
  fuel:['Sin combustible','Sin combustible'],
  tow:['Necesito grúa','Necesito una grúa']
}
export function motivoRapido(key){
  return Object.hasOwn(accesos,key)?accesos[key][1]:''
}

export function inicioCliente({state,esc},zone,current,rows,catalog,precios){
  const botones=Object.entries(accesos).filter(([key])=>Object.hasOwn(state.services,key)).map(([key,[label]])=>
    `<a class="dg-atajo ${key==='tow'?'dg-remolque':''}" data-act="atajo" data-rapido="${key}" href="#request/${key}">
      <span><i>${icon(key,25)}</i>${icon('arrow',18)}</span>
      <strong>${label}</strong></a>`).join('')
  const service=Object.hasOwn(state.services,'maintenance')
  const zona=`<button class="dg-zona" data-act="zones" aria-label="Cambiar localidad. ${esc(zone?.name||'Elegí tu zona')}">${icon('pin',17)}<span>${esc(zone?.name||'Elegí tu zona')}</span>${icon('chevron',15)}</button>`
  return `<div class="dg-cliente">
    ${current.length?`<section class="dg-actual"><h2>${current.length===1?'Tu pedido en curso':'Tus pedidos en curso'}</h2>${rows}</section>`:''}
    <section class="dg-urgente${current.length?' dg-con-pedido':''}">
      ${current.length?'':`<div class="dg-escena">${foto('mecanica')}<span>${icon('car',18)} Auto o moto</span></div>`}
      <div class="dg-acciones">
        <div class="flex"><h1>¿Qué te pasó?</h1>${zona}</div>
        <div class="dg-atajos">${botones}</div>
        ${service?`<a class="dg-service" href="#request/maintenance">${icon('maintenance',22)} Service a domicilio ${icon('arrow',19)}</a>`:''}
      </div>
    </section>
    <details class="dg-catalogo">
      <summary>Ver los ${Object.keys(state.services).length} servicios ${icon('chevron',20)}</summary>
      <div id="catalog">${catalog}</div>
    </details>
    ${precios}
    <div class="dg-pie"><button type="button" class="link" data-act="help">¿Cómo funciona?</button>
      <a class="back" href="#jobs">Mis pedidos ${icon('arrow',16)}</a></div>
  </div>`
}

export function cabeceraPedido(service,label){
  const image=fotoServicio(service)
  return image?`<div class="dg-portada-pedido">${image}<h1>${label}</h1></div>`:`<h1>${label}</h1>`
}

const trazos={
  taller:'M3 21V8l9-5 9 5v13M7 21V10h10v11M7 14h10M7 18h10',
  menu:'M3 6h18M3 12h18M3 18h18',
  home:'m3 11 9-8 9 8M5 10v11h5v-7h4v7h5V10',
  jobs:'M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 12h8m-8 4h5',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
  account:'M4 7V6a2 2 0 0 1 2-2h12v4M4 6v12a2 2 0 0 0 2 2h15V8H6a2 2 0 0 1-2-2m17 6h-5v4h5',
  avisos:'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5l-2 3m6 3a2.5 2.5 0 0 0 4 0M12 2v1',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2c-1 .8-2 1.2-2 2.8m0 3v.1',
  logout:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  register:'M15 12h7m-3.5-3.5v7M2 20a6 6 0 0 1 12 0M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0'
}
function dibujo(key){
  return Object.hasOwn(trazos,key)?`<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${trazos[key]}"/></svg>`:icon(key,23)
}
const secciones={
  cliente:[['home','Inicio'],['jobs','Pedidos'],['history','Historial'],['help','Ayuda']],
  conductor:[['jobs','Pedidos'],['taller','Mi taller'],['history','Historial'],['account','Ganancias'],['profile','Mi ficha','user']]
}
const invitado=[['home','Inicio'],['login','Ingresar','user'],['register','Registro'],['help','Ayuda']]
const navegables=['home','jobs','history','account','profile','taller','documentacion']
const cerrado=j=>j.status==='cancelled'||j.status==='completed'
export function seccionPiloto(tab,job){
  if(tab==='job')return job&&cerrado(job)?'history':'jobs'
  return tab==='request'?'home':tab
}
export function navegacionPiloto({tipo,state,tab,job,esc},lateral=false){
  if(!state.pilot||!Object.hasOwn(secciones,tipo)||state.legal?.pending)return ''
  const u=state.user,cliente=tipo==='cliente'
  if(u&&u.role!==(cliente?'driver':'provider'))return ''
  const nombre=cliente?'Cliente':'Conductor'
  const activa=u?seccionPiloto(tab,job):'home'
  const item=([key,label,glyph])=>{
    const dentro=`<span>${dibujo(glyph||key)}</span>${label}`
    return navegables.includes(key)?`<a data-act="ir-piloto" href="#${key}"${activa===key?' aria-current="page"':''}>${dentro}</a>`:
      `<button type="button" data-act="${key}">${dentro}</button>`
  }
  const opciones=u?secciones[tipo]:invitado
  const accesos=opciones.map(item).join('')
  if(lateral){
    const mas=u?[
      ...(state.verification?[['documentacion','Documentación','shield']]:[]),
      ['cuenta-piloto','Mi cuenta','user'],['avisos','Avisos'],['privacidad','Términos y privacidad','shield'],
      ...(!cliente?[['help','Ayuda']]:[]),['logout','Cerrar sesión']
    ]:[]
    return `<div class="dg-lateral">
      <div class="dg-perfil"><span>${u?esc(u.name.slice(0,1).toUpperCase()):dibujo('user')}</span>
        <div><strong>${u?esc(u.name):'DaleGo '+nombre}</strong><small>${u?nombre+' · Piloto':'Acceso al piloto'}</small></div></div>
      <nav aria-label="Secciones de ${nombre}">${accesos}</nav>
      ${mas.length?`<div class="dg-cuenta">${mas.map(item).join('')}</div>`:''}
      <small>Modo de prueba · Sin viajes ni pagos reales.</small></div>`
  }
  return `<div class="wrap dg-cabecera">
    <button class="dg-control" data-act="menu-piloto" aria-label="Abrir menú" aria-haspopup="dialog" aria-controls="modal">${dibujo('menu')}</button>
    <a class="brand" data-act="ir-piloto" href="#${u&&!cliente?'jobs':'home'}" aria-label="DaleGo Piloto · ${nombre}"><img src="/mark.svg" width="36" height="36" alt=""><span>DaleGo<small>${nombre}</small></span></a>
    ${u?`<button class="dg-control" data-act="avisos" aria-label="Avisos">${dibujo('avisos')}</button>
    <button class="avatar" aria-label="Cuenta de ${esc(u.name)}" data-act="account">${esc(u.name.slice(0,1).toUpperCase())}</button>`:
    '<button class="link" data-act="help">Cómo probar</button>'}
    </div>
    <div class="trial-note">${u?'Piloto · Sin viajes ni pagos reales.':'Modo de prueba · Usá datos ficticios. Sin viajes ni pagos reales.'}</div>
    <nav class="dg-pestanas" aria-label="Accesos de ${nombre}">${accesos}</nav>`
}

const fechaLocal=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'})
const esDia=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
export function periodoHistorial(ruta,hoy=new Date()){
  const [,tipo,desde,hasta,extra]=ruta.split('/')
  const fin=fechaLocal.format(hoy)
  if(tipo==='14'&&desde===undefined)return {desde:new Date(Date.parse(fin)-13*86400000).toISOString().slice(0,10),hasta:fin}
  if(tipo==='fechas'&&extra===undefined&&esDia(desde)&&esDia(hasta)&&desde<=hasta)return {desde,hasta}
  return {desde:'',hasta:''}
}
export function pedidosPiloto({state,jobs,tab,esc},fila,ruta){
  const historial=tab==='history',prestador=state.user?.role==='provider'
  if(prestador&&!state.profile?.approved)return `<section class="card stack"><h1>Historial</h1>
    <p>Para consultar tus trabajos necesitás tener la ficha habilitada.</p>
    <div><a class="btn" href="#profile">Ver mi ficha</a></div></section>`
  const {desde,hasta}=periodoHistorial(ruta)
  const lista=jobs.filter(j=>cerrado(j)===historial)
  const visibles=historial&&desde?lista.filter(j=>{
    const dia=fechaLocal.format(new Date(j.created_at))
    return dia>=desde&&dia<=hasta
  }):lista
  const filtro=historial?`<section class="card dg-fechas" aria-label="Fecha del pedido">
    <div class="flex"><strong>Fecha del pedido</strong><a href="#history/14" class="link">Últimas 2 semanas</a></div>
    <form id="filtro-historial"><label>Desde<input name="desde" type="date" required value="${esc(desde)}"></label>
    <label>Hasta<input name="hasta" type="date" required value="${esc(hasta)}"></label>
    <button class="btn dark" type="submit">Filtrar</button></form>
    ${desde?'<a class="link" href="#history">Ver todas las fechas</a>':''}</section>`:''
  const vacio=historial?(desde?'No hay pedidos cerrados en esas fechas.':'Acá vas a ver tus pedidos finalizados y cancelados.'):'Todavía no tenés pedidos en curso.'
  return `<div class="stack dg-listado">
    <div class="flex"><h1>${historial?'Historial':'Mis pedidos'}</h1>
      <button class="btn secondary" data-act="refresh">${icon('refresh',17)} Actualizar</button></div>
    ${filtro}
    ${visibles.length?`<h2>${historial?'Finalizados y cancelados':'En curso'} · ${visibles.length}</h2>${visibles.map(fila).join('')}`:
      `<section class="card dg-sin-pedidos">${dibujo(historial?'history':'jobs')}<p>${vacio}</p>
        <a class="btn" href="#${prestador?'jobs':'home'}">${prestador?'Ver pedidos':'Pedir auxilio'}</a></section>`}
    ${!historial?'<a href="#history" class="link">Ver historial de pedidos</a>':''}
  </div>`
}
