import {icon} from './icons.js'
import {opcionesApps} from './instalar.js'

const fotos={
  mecanica:['mecanica-v1','Mecánico revisando la batería de un auto'],
  ruta:['moto-ruta-v1','Técnico en moto por la ruta con su caja de herramientas trasera'],
  service:['moto-service-v1','Mecánico que llegó en moto haciendo un service en la calle'],
  grua:['grua-v1','Grúa de plataforma trasladando un auto']
}
function foto(key){
  const [nombre,alt]=fotos[key]
  return `<img class="dg-foto" src="/${nombre}.webp" width="1080" height="${nombre.startsWith('moto-')?540:539}" alt="${alt}" fetchpriority="high">`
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

export function portadaPiloto(tipo){
  const prestador=tipo==='conductor', sitio=!tipo
  const titulo=sitio?'Auxilio y service para autos y motos':prestador?'Recibí pedidos y enviá presupuestos':'Pedí auxilio para tu auto o moto'
  const descripcion=sitio?'Un mecánico en moto, una gomería móvil o una grúa. Elegí el servicio que necesitás y compará presupuestos.':
    prestador?'¿Hacés service en moto? Elegí tu zona y los trabajos que ofrecés. También hay pedidos para móviles de auxilio y grúas.':
    'Marcá dónde estás y elegí quién te asiste según el precio, la demora y las calificaciones.'
  return `<section class="dg-bienvenida">
    <div class="dg-portada-foto${sitio?' dg-ruta':''}">${foto(sitio?'ruta':prestador?'service':'mecanica')}</div>
    <div class="dg-presentacion">
      <strong>${icon(sitio?'pin':prestador?'mechanic':'car',19)} ${sitio?'Tucumán':prestador?'DaleGo Conductor':'DaleGo Cliente'}</strong>
      <h1>${titulo}</h1><p>${descripcion}</p>
      ${sitio?'':`<div class="dg-ingreso">
        <button type="button" class="btn" data-act="login">Ingresar ${icon('arrow',18)}</button>
        <button type="button" class="btn secondary" data-act="register" data-join="${prestador?1:0}">Tengo una invitación</button>
      </div>`}
    </div>
  </section>
  ${sitio?opcionesApps(true):
    `<details class="dg-guia"><summary>Cómo probar ${prestador?'como conductor':'como cliente'}</summary>
    <p>${prestador?'Completá Mi ficha y esperá la habilitación. Activá tu disponibilidad y elegí la misma localidad y el mismo servicio que el cliente.':
      'Elegí un servicio y una localidad que cubra el prestador. Dejá abierto el pedido para recibir su presupuesto.'}</p>
    <p>Usá datos y direcciones de ejemplo. El piloto conserva los pedidos. Los avisos se actualizan mientras tenés la app abierta.</p></details>`}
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
      <a class="back" href="#history">Mis pedidos ${icon('arrow',16)}</a></div>
  </div>`
}

export function cabeceraPedido(service,label){
  const image=service==='tow'?'grua':service==='maintenance'?'service':null
  return image?`<div class="dg-portada-pedido">${foto(image)}<h1>${label}</h1></div>`:`<h1>${label}</h1>`
}
