import {additionsHtml} from './revision-piloto.js'
import {quoteForm} from './panels.js'
import {icon} from './icons.js'
import {botonPresupuesto,conceptos as concepts,concepto} from './presupuesto.js'

const next={accepted:['en_route','Iniciar viaje'],en_route:['arrived','Confirmar llegada'],arrived:['working','Comenzar trabajo'],working:['completed','Finalizar servicio']}
const reviews=['Mala','Regular','Buena','Muy buena','Excelente']
export const labels={open:'Buscando propuestas',accepted:'Contratado',en_route:'En camino',arrived:'En el lugar',working:'En servicio',completed:'Finalizado',cancelled:'Cancelado'}
export function vehicleLabel(state,job){
  const type=state.vehicle_types?.[job.vehicle_type]
  return type&&job.vehicle_type!=='unspecified'?type+' · '+job.vehicle:job.vehicle
}

const ordenarPor={precio:'Precio',llegada:'Llegada',reputacion:'Reputación'}
const leyendas={
  precio:'Primero, el menor precio total.',
  llegada:'Primero, la menor demora hasta el vehículo.',
  reputacion:'Primero, la mejor calificación. En caso de empate, más opiniones.'
}
const puntaje=q=>q.review_count>0&&q.rating!=null?Number(Number(q.rating).toFixed(1)):0
const porPrecio=(a,b)=>a.total-b.total||a.eta_min-b.eta_min
const porLlegada=(a,b)=>a.eta_min-b.eta_min||porPrecio(a,b)
const porReputacion=(a,b)=>puntaje(b)-puntaje(a)||b.review_count-a.review_count||porPrecio(a,b)
const criterios={precio:porPrecio,llegada:porLlegada,reputacion:porReputacion}
const km=n=>n<0.1?'menos de 0,1 km':n.toLocaleString('es-AR',{maximumFractionDigits:1})+' km'
let preferencia

// Las posiciones son locales a estas ofertas. Al reordenar se mueven las fichas
// ya dibujadas, conservando el medio de pago y el detalle de cada presupuesto.
export function ordenarPropuestas(el){
  const grupo=el.closest('[data-comparar]')
  const criterio=el.dataset.orden
  if(!grupo||!Object.hasOwn(ordenarPor,criterio))return
  const lista=grupo.querySelector('[data-ofertas]')
  const fichas=[...lista.children].sort((a,b)=>Number(a.dataset[criterio])-Number(b.dataset[criterio]))
  lista.append(...fichas)
  for(const btn of grupo.querySelectorAll('[data-orden]')){
    btn.setAttribute('aria-pressed',String(btn===el))
  }
  grupo.querySelector('[data-leyenda]').textContent=leyendas[criterio]
  preferencia={pedido:grupo.dataset.comparar,criterio}
}

export function confirmarPropuesta(form,payment,demo){
  const ficha=form.closest('.offer')
  const nombre=ficha.querySelector('h3').textContent
  const total=ficha.querySelector('.price').textContent
  const metodo=payment==='cash'?'en efectivo':'por transferencia'
  const texto=demo?'¿Simular la contratación de':'¿Confirmás la contratación de'
  const aviso=demo?'No habrá cobros ni envíos de auxilio.':'Se compartirán tu contacto y los puntos del pedido con el prestador elegido.'
  return texto+' '+nombre+' por '+total+' '+metodo+'?\n\n'+aviso+' Podés cancelar hasta que el prestador inicie el viaje.'
}

export function cancelJob(el,dialog,modal,esc){
  const {id,role,stage}=el.dataset
  if(role!=='admin'&&!(role==='driver'&&['open','accepted'].includes(stage)))return
  const alcance=stage==='open'?'Se cierra la búsqueda y se descartan las propuestas.':
    stage==='accepted'?'Se cancela la asistencia antes de la salida. El chat pasa a solo lectura.':
    'La asistencia ya comenzó. Se cerrará el chat y quedará constancia de la cancelación.'
  const options=role==='admin'
    ? ['Lo pidió el conductor','Lo pidió el prestador','Pedido duplicado','Problema de seguridad']
    : ['Ya lo resolví','Me equivoqué de servicio','Conseguí otra ayuda',
       el.dataset.servicio==='tow'?'Necesito cambiar el recorrido':'Me equivoqué de ubicación',
       stage==='open'?'No recibí una propuesta conveniente':'La demora es muy larga']
  dialog('Cancelar pedido',`<form class="stack small" data-op="status" data-id="${esc(id)}" data-confirm-cancel>
    <input type="hidden" name="status" value="cancelled">
    <input type="hidden" name="expected_status" value="${esc(stage)}">
    <p>${alcance} <strong>La app no cobra por cancelar.</strong> No se generará comisión.</p>
    <div class="stack small" role="group" aria-label="Motivos frecuentes">
      ${options.map(reason=>`<button type="button" class="btn secondary" data-reason aria-pressed="false">${esc(reason)}</button>`).join('')}
    </div>
    <label>Motivo de la cancelación
      <textarea rows="2" name="cancel_reason" required minlength="3" maxlength="160" placeholder="Elegí una opción o escribí otro motivo"></textarea>
    </label>
    <small>El motivo queda entre vos y administración. Evitá incluir datos personales.</small>
    <div class="stack destructive"><button class="btn" type="submit">Confirmar cancelación</button></div>
    <button class="btn secondary" type="button" data-act="close">Volver sin cancelar</button>
  </form>`)
  const form=modal.querySelector('[data-confirm-cancel]')
  const input=form.elements.cancel_reason
  const buttons=form.querySelectorAll('[data-reason]')
  function highlight(){
    for(const button of buttons){
      const selected=button.textContent===input.value
      button.classList.toggle('secondary',!selected)
      button.setAttribute('aria-pressed',String(selected))
    }
  }
  for(const button of buttons)button.addEventListener('click',()=>{
    input.value=button.textContent
    highlight()
  })
  input.addEventListener('input',highlight)
}
export function detail(ctx,data){
  const {job:j,contract:c,events,quotes,review,incidents,messages}=data
  const {state,esc:e,money,date,status}=ctx
  const simulado=state.trial||state.pilot
  const {role,id}=state.user,driver=role==='driver',provider=role==='provider',admin=role==='admin'
  const open=j.status==='open',cancelled=j.status==='cancelled',done=j.status==='completed'
  const canCancel=!cancelled&&!done&&(admin||driver&&(open||j.status==='accepted'))
  const payments=[state.settings.cash_enabled?'<option value="cash">Efectivo</option>':'',state.settings.transfer_enabled?'<option value="transfer">Transferencia</option>':''].join('')
  const post=(route,fields,action,cls='')=>`<form class="stack small ${cls}" data-op="${route}" data-id="${j.id}">${fields}<button class="btn">${action}</button></form>`
  const block=(title,body,extra='')=>`<section class="card stack ${extra}"><h2>${title}</h2>${body}</section>`
  const list=quotes.filter(q=>!c||q.id===c.quote_id)
  const available=list.filter(q=>q.can_accept!==0)
  const compare=driver&&open&&available.length>1
  const order=compare&&preferencia?.pedido===j.id?preferencia.criterio:'precio'
  const sortedBy=criterio=>(a,b)=>Number(a.can_accept===0)-Number(b.can_accept===0)||criterios[criterio](a,b)
  const ranking={}
  if(compare)for(const key of Object.keys(criterios)){
    ranking[key]=new Map([...list].sort(sortedBy(key)).map((q,i)=>[q,i]))
  }
  list.sort(sortedBy(order))
  const best=(items,value,choose)=>{
    if(!compare||items.length<2)return null
    const result=items.map(value).reduce((a,b)=>choose(a,b))
    return items.some(q=>value(q)!==result)?result:null
  }
  const lowest=best(available,q=>q.total,Math.min)
  const fastest=best(available,q=>q.eta_min,Math.min)
  const highest=best(available.filter(q=>puntaje(q)>0),puntaje,Math.max)
  // Cada cifra corresponde al mejor valor disponible de ese criterio. No
  // combinamos todas las ventajas en una supuesta oferta única.
  function sortLabel(key,label){
    if(!state.pilot)return label
    const first=available.reduce((a,b)=>criterios[key](a,b)<=0?a:b)
    const rating=puntaje(first)
    const value=key==='precio'?money(first.total):key==='llegada'?first.eta_min+' min':
      rating?rating.toLocaleString('es-AR',{minimumFractionDigits:1})+' / 5':'Sin datos'
    return `<span>${label}</span><strong>${e(value)}</strong>`
  }
  function difference(){
    const cheapest=available.reduce((a,b)=>porPrecio(a,b)<=0?a:b)
    const quickest=available.reduce((a,b)=>porLlegada(a,b)<=0?a:b)
    const minutes=cheapest.eta_min-quickest.eta_min
    const extra=quickest.total-cheapest.total
    if(minutes<=0||extra<=0)return ''
    return `<p class="comparar-diferencia">La opción más rápida llegaría <strong>${minutes} min antes</strong> por <strong>${money(extra)} más</strong> que la más económica.</p>`
  }
  const sortTools=compare?`<div class="comparar-orden">${difference()}
      <div role="group" aria-label="Ordenar propuestas por">
        ${Object.entries(ordenarPor).map(([key,label])=>`<button type="button" data-act="ordenar-propuestas" data-orden="${key}" aria-pressed="${key===order}" aria-controls="presupuestos">${sortLabel(key,label)}</button>`).join('')}
      </div>
      <small data-leyenda role="status">${leyendas[order]}</small>
    </div>`:''
  const towing=j.service==='tow'
  const hasDistance=towing&&Number.isFinite(j.tow_km)
  const routeDistance=hasDistance?`<span class="inline comparar-km">${icon('tow',19)} Remolque · ${km(j.tow_km)} ${j.tow_estimated?'en línea recta':'por ruta'} aprox.</span>`:''
  const visiblePoint=!provider||(!open&&!cancelled&&j.provider_id===id)
  function point(title,address,lat,lon){
    if(!visiblePoint||!address)return ''
    return `<div><dt>${title}</dt><dd>${e(address)}</dd>
      ${Number.isFinite(lat)&&Number.isFinite(lon)?`<dd><small>${lat.toFixed(5)}, ${lon.toFixed(5)}</small></dd>`:''}</div>`
  }
  const points=point(towing?'Origen':'Punto de encuentro',j.address,j.lat,j.lon)+
    (towing?point('Destino',j.destination_address,j.destination_lat,j.destination_lon):'')
  const location=`<div class="comparar-ubicacion">
    <span class="inline">${icon('pin',18)} ${e(j.zone_name)}${provider&&Number.isFinite(j.distance_km)?' · Acercamiento aprox. '+(open&&j.distance_km===0?'menos de 1 km':km(j.distance_km)):''}</span>
    ${points?`<dl class="comparar-puntos">${points}</dl>`:''}
    ${routeDistance}
    ${towing&&provider&&open?'<small>Verás las direcciones cuando te contraten.</small>':''}
  </div>`
  function practice(){
    const bike=state.example_moto_job_id===j.id
    if(!state.demo||(!bike&&state.example_job_id!==j.id))return ''
    let hint
    if(open&&driver)hint=bike?'Inés necesita un service para su moto. Revisá cómo llega cada prestador, qué incluye y cuánto cobra. Elegí una propuesta para continuar.':'Como Inés, compará el precio y la demora. Elegí una propuesta para simular la contratación.'
    else if(open)hint='Cambiá al perfil de Inés y elegí una propuesta en Mis pedidos para simular la contratación.'
    else if(cancelled)hint='El trabajo quedó cancelado. Reiniciá la demo para volver al ejemplo inicial.'
    else if(!done)hint=driver?'Cambiá al perfil de '+j.provider_name+' y abrí el pedido en curso para iniciar o continuar el viaje.':
      provider?'Avanzá con los botones del pedido hasta finalizar el servicio.':'Revisá los datos del pedido y su seguimiento.'
    else if(provider)hint='Revisá el cargo en Mi cuenta. Cambiá al perfil de Inés para calificar el trabajo.'
    else if(driver&&!review)hint='Calificá el servicio y después entrá como Equipo DaleGo para ver la comisión.'
    else hint='En Administración podés revisar el trabajo finalizado y el saldo en Comisiones.'
    return `<section class="notice stack small"><strong>Ejemplo con datos ficticios</strong><p>${e(hint)}</p>
      ${(!open||!driver)&&!cancelled?'<button class="btn secondary" data-act="demo">Cambiar de perfil</button>':''}</section>`
  }
  function proposal(q){
    const transport=state.transports?.[q.transport]
    const unavailable=driver&&open&&q.can_accept===0
    const enabled=state.pilot&&driver&&open&&q.can_accept===1
    const canChoose=driver&&open&&!unavailable
    const arrival=transport&&q.transport!=='unspecified'?
      (done||cancelled||unavailable?'Movilidad declarada · '+transport:'Llega en '+transport.toLocaleLowerCase('es-AR')):''
    const wins=[]
    if(canChoose&&q.total===lowest)wins.push('Menor precio')
    if(canChoose&&q.eta_min===fastest)wins.push('Menor demora estimada')
    if(canChoose&&puntaje(q)===highest)wins.push('Mejor calificación')
    const reputation=puntaje(q)?puntaje(q).toLocaleString('es-AR',{minimumFractionDigits:1})+' de 5 · '+e(q.review_count)+
      (q.review_count===1?' opinión':' opiniones')+(q.demo_rating?' de ejemplo':''):'Sin calificaciones'
    const ranks=compare?Object.keys(criterios).map(key=>'data-'+key+'="'+ranking[key].get(q)+'"').join(' '):''
    const breakdown=`<dl class="amounts">
      ${Object.entries(concepts).filter(([k])=>q[k]>0||['labor','travel'].includes(k)).map(([k,v])=>
        `<div><dt>${state.pilot?concepto(j.service,k):v}</dt><dd>${money(q[k])}</dd></div>`).join('')}
      <div class="comparar-total"><dt>${c&&data.additions?.some(a=>a.status==='accepted')?'Total original':'Total'}</dt><dd>${money(q.total)}</dd></div></dl>
      ${q.note?`<p class="prose">${e(q.note)}</p>`:''}`
    const choose=payments?post('accept',`<input type="hidden" name="quote_id" value="${e(q.id)}">
      <label>${simulado?'Medio de pago simulado':'Pago directo al prestador'}
        <select name="payment" required>${payments}</select></label>
      <small>${state.pilot?'El prestador elegido verá los datos de encuentro del piloto. No transfieras dinero.':
        state.trial?'La simulación no realiza cobros ni envía una grúa o un técnico.':
        'Solo el prestador que elijas recibirá tu teléfono y '+(towing?'las dos direcciones.':'la ubicación.')}</small>`,
      (simulado?'Simular por ':'Elegir por ')+money(q.total)):'<p class="notice">No hay medios de pago habilitados.</p>'
    return `<article class="offer stack comparar-ficha${unavailable?' comparar-inactiva':''}" ${ranks}>
      ${wins.length?`<div class="comparar-ventajas">${wins.map(w=>`<span class="badge">${w}</span>`).join('')}</div>`:''}
      <div class="flex comparar-nombre"><h3>${e(q.provider_name)}</h3><strong class="price">${money(q.total)}</strong></div>
      <small class="inline comparar-estrellas">${!state.pilot||puntaje(q)?icon('star',16):''} ${reputation}</small>
      ${enabled?`<small class="dg-habilitado">${icon('shield',16)} Habilitado para este pedido en el piloto</small>`:''}
      <div class="comparar-datos">
        <span class="inline">${icon('clock',17)} ${open?(state.pilot&&driver?'Llegaría en':'Llegada estimada en'):'Demora presupuestada ·'} ${e(q.eta_min)} min</span>
        ${!provider&&Number.isFinite(q.distance_km)&&!cancelled&&!done?`<span class="inline">${icon('pin',17)} Acercamiento aprox. ${km(q.distance_km)}</span>`:''}
        ${arrival?`<span class="inline">${icon(['moto','tow','car'].includes(q.transport)?q.transport:'pin',18)} ${e(arrival)}</span>`:''}
      </div>
      ${canChoose?`<details class="comparar-revisar" name="propuesta">
        <summary aria-label="Revisar y elegir a ${e(q.provider_name)}">Revisar y elegir ${icon('chevron',19)}</summary>
        <div class="stack small">${breakdown}${choose}</div>
      </details>`:breakdown}
      ${botonPresupuesto(state,data,q)}
      ${unavailable?'<p class="notice">Esta propuesta ya no está disponible. Podés esperar otra oferta o hacer un pedido nuevo.</p>':''}
    </article>`
  }
  const progress=`<ol class="steps">${events.map(x=>`<li><strong>${labels[x.status]}</strong><small>${date(x.created_at)}</small>${x.cancel_reason?`<p>Motivo · ${e(x.cancel_reason)}</p>`:''}</li>`).join('')}</ol>`
  const cancel=canCancel?`<div class="comparar-cancelar">
    <button type="button" data-act="cancel-job" data-id="${e(j.id)}" data-role="${role}" data-stage="${j.status}" data-servicio="${e(j.service)}">Cancelar pedido</button>
    <small>${admin?'No genera comisión.':'Sin cargo hasta que el prestador inicie el viaje.'}</small></div>`:
    !done&&!cancelled&&!open?`<small>${j.status!=='accepted'?'El viaje ya comenzó. ':''}Para solicitar la cancelación, usá «Informar un problema» en Incidencias. Si administración cancela el pedido, la app no cobra comisión.</small>`:''
  const etapas={accepted:'Ir al punto de origen',en_route:'Confirmar llegada al vehículo',arrived:'Iniciar remolque',working:'Confirmar entrega y finalizar'}
  const move=provider&&j.status==='working'&&data.additions?.some(x=>x.status==='pending')?'<p>Para finalizar, falta que el cliente decida sobre el adicional.</p>':provider&&next[j.status]?post('status',`<input type="hidden" name="status" value="${next[j.status][0]}">`,towing?etapas[j.status]:next[j.status][1]):''
  const reason={personal:'Exenta por canal personal',promotion:'Exenta por promoción',disabled:'Comisión suspendida'}
  const terms=!c?'':cancelled?'<div class="notice">Pedido cancelado. No se generó comisión.</div>':
    `<div class="notice">${simulado?'Pago simulado':'Pago directo'} · ${c.payment==='cash'?'Efectivo':'Transferencia'}${!driver?
    `<p>Base ${money(data.settlement?.base??c.base)} · Comisión ${money(data.settlement?.commission??c.commission)}</p>
    <small>${e(reason[c.terms.exemption_reason]??'Tasa pactada del '+String(c.terms.commission_bps/100).replace('.',',')+' %')} · ${done?'Cargo registrado':'Se registra al finalizar'}</small>`:''}</div>`
  const chat=messages.map(m=>`<div class="bubble ${id===m.actor_id?'mine':''}"><small>${e(m.actor_name)} · ${date(m.created_at)}</small><p class="prose">${e(m.body)}</p></div>`).join('')
  const contact=c&&(!cancelled||chat)?block('Conversación',`${!cancelled&&j.counterparty_phone?`<div>${e(provider?j.driver_name:j.provider_name)} · ${e(j.counterparty_phone)}</div>`:''}
    <div class="chat">${chat||'<span class="muted">Todavía no hay mensajes.</span>'}</div>
    ${cancelled?'<small>La conversación se cerró al cancelar el pedido.</small>':!admin?post('messages','<label>Mensaje<textarea name="body" rows="2" required maxlength="1500" placeholder="Coordiná la asistencia por acá"></textarea></label>','Enviar mensaje'):''}`):''
  const rating=review?block('Calificación',`<strong>${review.stars} de 5 · ${reviews[review.stars-1]}</strong><p>${e(review.body)}</p>`):
    done&&driver?block('¿Cómo te fue?',post('review',`<label>Calificación<select name="stars" required><option value="">Elegí una puntuación</option>${reviews.map((s,i)=>`<option value="${i+1}">${i+1} · ${s}</option>`).reverse().join('')}</select></label>
    <label>Comentario opcional<textarea name="body" maxlength="800"></textarea></label>`,'Publicar calificación')):''
  const reports=incidents.map(i=>`<article class="notice"><small>${date(i.created_at)}</small><p>${e(i.body)}</p><strong>${i.resolution?'Resolución · '+e(i.resolution):'Pendiente de revisión'}</strong></article>`).join('')
  return `<div class="stack">
    <div class="flex"><a href="#${admin?'overview':state.pilot?(done||cancelled?'history':'jobs'):provider?'jobs':'history'}" class="back">${icon('left',18)} ${state.pilot&&!admin&&(done||cancelled)?'Volver al historial':'Volver a pedidos'}</a>
      <button class="btn secondary" data-act="refresh">${icon('refresh',17)} Actualizar</button></div>
    <div class="flex"><h1>${e(state.services[j.service])}</h1>${status(j.status)}</div>
    <div class="columns">
    <div class="stack">
    ${block(e(vehicleLabel(state,j)),`<p class="prose">${e(j.description)}</p>${location}
    ${j.personal_provider_id?'<span class="badge">Canal propio acreditado</span>':''}
    ${move}${cancel}`,'comparar-pedido')}
    ${additionsHtml(ctx,data)}
    ${provider&&open&&!quotes.length?quoteForm(ctx,j):''}
    ${list.length?block(c?'Presupuesto elegido':provider?'Tu presupuesto':'Propuestas recibidas · '+list.length,
      `${terms}<div data-comparar="${e(j.id)}">${sortTools}
        <div class="stack small" data-ofertas id="presupuestos">${list.map(proposal).join('')}</div>
      </div>`,state.pilot&&open&&driver?'comparar-listado dg-comparar':'comparar-listado'):open&&!provider?block('Esperando propuestas',`<p>El pedido está abierto. La asistencia se confirma cuando elegís un presupuesto.</p>
      ${state.demo?'<button class="btn secondary" data-act="demo">Cambiar a prestador para cotizar</button>':''}`):''}
    ${rating}${contact}
    </div>
    <aside class="stack">
      ${practice()}
      ${block('Seguimiento',progress)}
      ${!admin&&(driver||c)||reports?block('Incidencias',reports+(!admin?`<details><summary>Informar un problema</summary>${post('incidents','<label>Contanos qué pasó<textarea required name="body" rows="3" minlength="3" maxlength="1500"></textarea></label>','Enviar a DaleGo')}</details>`:'')):''}
      <small>Pedido ${e(j.id.slice(0,8))} · Horario de Tucumán</small>
    </aside></div></div>`
}
