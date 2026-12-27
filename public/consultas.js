import {icon} from './icons.js'

const opciones=(items,esc,inicial)=>Object.entries(items).map(([key,label])=>
  `<option value="${esc(key)}"${key===inicial?' selected':''}>${esc(label)}</option>`).join('')

// En la vista previa móvil por HTTP local, randomUUID puede estar deshabilitado.
function idEvento(){
  if(crypto.randomUUID)return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]&15)|64
  bytes[8]=(bytes[8]&63)|128
  return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('')
}

export function bloquePortada({state,esc}){
  if(state.user&&state.user.role!=='driver')return ''
  const privacidad=state.user
    ? 'Administración puede ver tu nombre, tus clics y tus consultas.'
    : 'Contamos clics y consultas por sesión anónima.'
  return `<section class="card dg-precios" aria-labelledby="dg-titulo">
    <div class="dg-intro">
      <div>
        <h2 id="dg-titulo">¿Cuánto puede costar?</h2>
        <p>Calculá un precio de ejemplo sin enviar un pedido.</p>
        <small id="dg-privacidad">${privacidad} Sin DNI ni ubicación.</small>
      </div>
      <button class="btn dark" type="button" data-dg-abrir aria-controls="dg-consulta" aria-expanded="false" aria-describedby="dg-privacidad">
        <span>Consultar precios</span>${icon('chevron',16)}
      </button>
    </div>
    <form id="dg-consulta" data-consulta-form hidden>
      <div class="dg-filtros">
        <label>Servicio<select name="service" required>${opciones(state.services,esc,'tow')}</select></label>
        <label>Vehículo<select name="vehicle_type" required>${opciones(state.vehicle_types,esc,'car')}</select></label>
        <label data-dg-tramo>Kilómetros de grúa<input type="number" name="km" inputmode="numeric" min="1" max="500" step="1" value="3" required></label>
        <button class="btn" type="submit">Estimar precio</button>
      </div>
      <small data-dg-ayuda>Usá de 1 a 500 km enteros, desde donde está el vehículo hasta el destino.</small>
      <div data-dg-resultado aria-live="polite" aria-atomic="true"></div>
    </form>
  </section>`
}

function resultado({state,esc,money},pedido,datos){
  const {service,vehicle_type,km}=pedido
  const {low,high}=datos
  if(!Number.isSafeInteger(low)||!Number.isSafeInteger(high)||low<0||high<low)throw Error('Reintentá la consulta.')
  return `<div class="dg-valor">
    <div>
      <small>${esc(state.services[service])} · ${esc(state.vehicle_types[vehicle_type])}${km?' · '+km+' km':''}</small>
      <strong>${esc(money(low))} a ${esc(money(high))}</strong>
      <p>Estimación de prueba en pesos argentinos. Cada prestador confirma su presupuesto.</p>
    </div>
    <a class="btn" href="#request/${esc(service)}" data-service="${esc(service)}" data-vehicle-type="${esc(vehicle_type)}">Pedir presupuestos ${icon('arrow',18)}</a>
  </div>
  <aside class="dg-aviso" aria-label="Publicidad propia">
    <div><small>Publicidad · DaleGo</small><p>¿Hacés auxilio o service a domicilio? Ofrecé tus servicios en tu zona.</p></div>
    <button class="link" type="button" data-dg-aviso>${state.trial?'Probar como prestador':'Quiero ofrecer servicios'}</button>
  </aside>`
}

// Las mediciones accesorias no deben bloquear el precio ni el acceso al alta.
function breve(promise){
  let timeout
  const limite=new Promise(resolve=>{timeout=setTimeout(resolve,1500)})
  return Promise.race([promise.catch(()=>{}),limite]).finally(()=>clearTimeout(timeout))
}

export function conectarConsultas(ctx,main){
  const form=main.querySelector('#dg-consulta')
  if(!form||form.dataset.conectado)return
  form.dataset.conectado='1'
  const toggle=main.querySelector('[data-dg-abrir]')
  const {service,vehicle_type:vehiculo,km}=form.elements
  const enviar=form.querySelector('[type="submit"]')
  const panel=form.querySelector('[data-dg-resultado]')
  const registrar=datos=>ctx.api('/api/consultas',datos)
  let version=0,pendiente,procesando=false,apertura
  function cambiar(){
    version++
    pendiente=null
    panel.replaceChildren()
    const grua=service.value==='tow'
    km.disabled=!grua
    form.querySelector('[data-dg-tramo]').hidden=!grua
    form.querySelector('[data-dg-ayuda]').hidden=!grua
  }
  cambiar()
  toggle.addEventListener('click',()=>{
    form.hidden=!form.hidden
    toggle.setAttribute('aria-expanded',String(!form.hidden))
    toggle.querySelector('span').textContent=form.hidden?'Consultar precios':'Cerrar consulta'
    if(form.hidden){
      delete form.dataset.dirty
      cambiar()
      return
    }
    form.dataset.dirty='1'
    apertura=breve(registrar({event:'open',event_id:idEvento()}))
    service.focus({preventScroll:true})
  })
  form.addEventListener('input',cambiar)
  form.addEventListener('change',cambiar)
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    event.stopPropagation()
    if(form.hidden||procesando)return
    const campos={service:service.value,vehicle_type:vehiculo.value}
    if(campos.service==='tow'){
      campos.km=Number(km.value)
      if(!Number.isInteger(campos.km)||campos.km<1||campos.km>500){
        panel.textContent='Ingresá de 1 a 500 kilómetros enteros.'
        return
      }
    }
    // Si se perdió una respuesta, repetir el mismo intento evita duplicar la medición.
    const actual=version
    const intento=pendiente??={event:'estimate',event_id:idEvento(),...campos}
    enviar.disabled=procesando=true
    panel.textContent='Calculando…'
    try{
      // El primer clic establece la sesión anónima aunque se calcule muy rápido.
      await apertura
      if(actual!==version||!form.isConnected)return
      const datos=await registrar(intento)
      if(actual!==version||!form.isConnected)return
      panel.innerHTML=resultado(ctx,intento,datos)
      pendiente=null
      const aviso=panel.querySelector('[data-dg-aviso]')
      let medido=false
      aviso.addEventListener('click',async()=>{
        if(aviso.disabled)return
        aviso.disabled=true
        if(!medido){
          medido=true
          await breve(registrar({event:'ad',event_id:idEvento(),estimate_id:intento.event_id}))
        }
        if(aviso.isConnected){
          aviso.disabled=false
          main.querySelector('.invite [data-act="join"]')?.click()
        }
      })
    }catch{
      if(actual===version&&form.isConnected)panel.textContent='No pudimos estimar el precio. Volvé a intentar.'
    }finally{
      enviar.disabled=procesando=false
    }
  })
}

const cantidad=v=>Number.isSafeInteger(v)&&v>=0?v.toLocaleString('es-AR'):'—'
function indicador(label,n,leyenda){
  return `<div><dt>${label}</dt><dd>${cantidad(n)}</dd><dd>${leyenda}</dd></div>`
}

const privado=state=>state.demo||state.trial
const rutaInforme='/api/admin/consultas'
export async function informeConsultas(ctx){
  if(ctx.state.user?.role!=='admin')throw Error('Solo para administración.')
  if(!privado(ctx.state))return resumen(ctx,await ctx.api(rutaInforme))
  return `<div class="dg-privado">
    <form class="stack" data-pa-form data-dg-acceso method="post" autocomplete="off">
      <h1>Consultas de precios</h1>
      <div class="card stack">
        <h2>Informe privado</h2>
        <p>Para ver las estadísticas, ingresá la clave del titular. El informe se bloquea al cambiar de pestaña o después de 5 minutos.</p>
        <label>Clave privada<input type="password" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>
        <button type="submit" class="btn dark">Ver informe</button>
        <p data-dg-estado role="status"></p>
      </div>
    </form>
    <div data-dg-informe></div>
  </div>`
}

let desconectarInforme
export function conectarInforme(ctx,main){
  desconectarInforme?.()
  const form=main.querySelector('[data-dg-acceso]')
  if(!form||!privado(ctx.state)||ctx.state.user?.role!=='admin')return
  const doc=main.ownerDocument,win=doc.defaultView
  const panel=main.querySelector('[data-dg-informe]')
  const campo=form.querySelector('[type="password"]')
  const boton=form.querySelector('[type="submit"]')
  const estado=form.querySelector('[data-dg-estado]')
  const control=new AbortController()
  const opciones={signal:control.signal}
  let version=0,timer
  function bloquear(mensaje=''){
    version++
    win.clearTimeout(timer)
    campo.value=''
    form.hidden=false
    boton.disabled=false
    estado.textContent=mensaje
    panel.replaceChildren()
  }
  desconectarInforme=()=>{
    bloquear()
    control.abort()
    desconectarInforme=undefined
  }
  win.addEventListener('hashchange',desconectarInforme,opciones)
  win.addEventListener('pagehide',()=>bloquear(),opciones)
  doc.addEventListener('visibilitychange',()=>{
    if(doc.hidden)bloquear()
  },opciones)
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    event.stopPropagation()
    if(boton.disabled||form.hidden||doc.hidden||!campo.value)return
    const intento=++version
    const caduca=Date.now()+300000
    const vigente=()=>version===intento&&form.isConnected&&!doc.hidden
    boton.disabled=true
    estado.textContent='Verificando…'
    timer=win.setTimeout(()=>bloquear('El acceso venció. Volvé a ingresar la clave.'),300000)
    try{
      const solicitud=ctx.api(rutaInforme,{clave:campo.value})
      campo.value=''
      const datos=await solicitud
      if(!vigente())return
      if(Date.now()>=caduca||ctx.state.user?.role!=='admin')return bloquear()
      panel.innerHTML=resumen(ctx,datos)
      form.hidden=true
      const cerrar=panel.querySelector('[data-dg-bloquear]')
      cerrar.addEventListener('click',()=>{bloquear();campo.focus()})
      cerrar.focus({preventScroll:true})
    }catch(error){
      if(!vigente())return
      bloquear(error.status===403?'Acceso denegado. Verificá la clave privada.':
        error.status===429?'Demasiados intentos. Esperá unos minutos.':'No pudimos abrir el informe. Volvé a intentar.')
    }
  },opciones)
}

function resumen({state,esc,date},{totals:t,services,people,trial,from,until,truncated,limit}){
  const tipo=key=>esc(state.services[key]||'Otro servicio')
  const servicio=s=>`<tr><th scope="row">${tipo(s.service)}</th><td>${cantidad(s.estimates)}</td><td>${cantidad(s.ads)}</td></tr>`
  const persona=p=>{
    const cuenta=p.kind==='account'
    const ultima=p.last_service?
      `${tipo(p.last_service)} · ${esc(state.vehicle_types[p.last_vehicle_type])}`:'Sin consultas'
    return `<tr>
      <th scope="row">${esc(p.name)}<small>${cuenta?'Cuenta de cliente':'Sesión anónima'}</small></th>
      <td data-label="Aperturas">${cantidad(p.opens)}</td>
      <td data-label="Consultas">${cantidad(p.estimates)}</td>
      <td data-label="Anuncio">${cantidad(p.ads)}</td>
      <td class="dg-ultima" data-label="Última consulta">${ultima}${p.last_estimate_at?`<small>${esc(date(p.last_estimate_at))}</small>`:''}</td>
    </tr>`
  }
  const demo=trial||state.trial
  return `<div class="stack dg-informe">
    <div class="flex"><h1>Consultas de precios</h1>${privado(state)?
      '<button type="button" class="btn dark" data-dg-bloquear>Bloquear informe</button>':
      `<button class="btn secondary" data-act="refresh">${icon('refresh',17)} Actualizar</button>`}</div>
    <p>${demo?'Práctica de este navegador · Hasta una hora. Al reiniciar el servidor se borran estos datos.':'Últimos 30 días · '+esc(date(from))+' a '+esc(date(until))}</p>
    <dl class="dg-indicadores">
      ${indicador('Aperturas',t.opens,'Clics en «Consultar precios»')}
      ${indicador('Consultas',t.estimates,'Precios calculados')}
      ${indicador('Clics en el anuncio',t.ads,'Máximo uno por resultado')}
    </dl>
    <section class="card stack">
      <h2>¿Qué servicios consultan?</h2>
      ${services.length?`<table class="dg-tabla" aria-label="Consultas y clics en publicidad por servicio">
        <thead><tr><th scope="col">Servicio</th><th scope="col">Consultas</th><th scope="col">Clics en el anuncio</th></tr></thead>
        <tbody>${services.map(servicio).join('')}</tbody></table>`:'<p>Todavía no se calculó ningún precio.</p>'}
    </section>
    <section class="card stack">
      <h2>¿Quién consulta?</h2>
      <p><strong>${cantidad(t.accounts)}</strong> ${t.accounts===1?'cuenta':'cuentas'} y <strong>${cantidad(t.visitors)}</strong> ${t.visitors===1?'sesión anónima':'sesiones anónimas'} con al menos una consulta.</p>
      <small>Las aperturas sin cálculo también figuran en el detalle. Una persona puede usar varias sesiones. ${state.demo?'Los nombres de la demo son ficticios.':''}</small>
      ${people.length?`<table class="dg-tabla dg-personas" aria-label="Actividad por cuenta o sesión">
        <thead><tr><th scope="col">Cuenta o visita</th><th scope="col">Aperturas</th><th scope="col">Consultas</th><th scope="col">Clics en el anuncio</th><th scope="col">Última consulta</th></tr></thead>
        <tbody>${people.map(persona).join('')}</tbody></table>`:'<p>Todavía no hubo actividad en el estimador.</p>'}
      ${truncated?`<small>Se muestran las ${cantidad(limit)} cuentas y sesiones más recientes. Los totales incluyen toda la actividad del período.</small>`:''}
    </section>
  </div>`
}
