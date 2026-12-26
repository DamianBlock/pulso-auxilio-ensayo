import {quoteForm} from './panels.js'
import {icon} from './icons.js'

const concepts={travel:'Desplazamiento',labor:'Mano de obra',extra:'Otros servicios',materials:'Materiales',parts:'Repuestos',other:'Otros conceptos'}
const next={accepted:['en_route','Iniciar viaje'],en_route:['arrived','Confirmar llegada'],arrived:['working','Comenzar trabajo'],working:['completed','Finalizar servicio']}
const reviews=['Mala','Regular','Buena','Muy buena','Excelente']
export const labels={open:'Buscando propuestas',accepted:'Contratado',en_route:'En camino',arrived:'En el lugar',working:'En servicio',completed:'Finalizado',cancelled:'Cancelado'}
export function vehicleLabel(state,job){
  const type=state.vehicle_types?.[job.vehicle_type]
  return type&&job.vehicle_type!=='unspecified'?type+' · '+job.vehicle:job.vehicle
}

export function cancelJob(el,dialog,modal,esc){
  const {id,role,stage}=el.dataset
  const options=role==='admin'
    ? ['Lo pidió el conductor','Lo pidió el prestador','Pedido duplicado','Problema de seguridad']
    : ['Ya lo resolví','Me equivoqué de servicio','Conseguí otra ayuda',
       stage==='open'?'No recibí una propuesta conveniente':'La demora es muy larga']
  dialog('Cancelar pedido',`<form class="stack small" data-op="status" data-id="${esc(id)}" data-confirm-cancel>
    <input type="hidden" name="status" value="cancelled">
    <input type="hidden" name="expected_status" value="${esc(stage)}">
    <p>${stage==='open'?'Se cerrará la búsqueda de propuestas.':'Se cancelará el servicio y se cerrará el chat.'} No se generará comisión.</p>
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
  const {role,id}=state.user,driver=role==='driver',provider=role==='provider',admin=role==='admin'
  const open=j.status==='open',cancelled=j.status==='cancelled',done=j.status==='completed'
  const canCancel=!cancelled&&!done&&(admin||driver&&(open||j.status==='accepted'))
  const payments=[state.settings.cash_enabled?'<option value="cash">Efectivo</option>':'',state.settings.transfer_enabled?'<option value="transfer">Transferencia</option>':''].join('')
  const post=(route,fields,action,cls='')=>`<form class="stack small ${cls}" data-op="${route}" data-id="${j.id}">${fields}<button class="btn">${action}</button></form>`
  const block=(title,body,extra='')=>`<section class="card stack ${extra}"><h2>${title}</h2>${body}</section>`
  const list=quotes.filter(q=>!c||q.id===c.quote_id).sort((a,b)=>a.total-b.total||a.eta_min-b.eta_min)
  const available=list.filter(q=>q.can_accept!==0)
  const compare=driver&&open&&available.length>1
  const fastest=compare?available.reduce((m,q)=>Math.min(m,q.eta_min),Infinity):null
  const differentTimes=compare&&available.some(q=>q.eta_min!==fastest)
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
    const arrival=transport&&q.transport!=='unspecified'?
      (done||cancelled||unavailable?'Movilidad declarada · '+transport:'Llega en '+transport.toLocaleLowerCase('es-AR')):''
    const wins=[]
    if(!unavailable&&compare&&q.total===available[0].total&&q.total!==available.at(-1).total)wins.push('Menor precio')
    if(!unavailable&&differentTimes&&q.eta_min===fastest)wins.push('Menor demora estimada')
    const reputation=q.review_count?Number(q.rating).toLocaleString('es-AR',{maximumFractionDigits:1})+' · '+q.review_count+(q.review_count===1?' opinión':' opiniones'):'Sin calificaciones'
    return `<article class="offer stack">
      ${wins.length?`<span class="badge">${wins.join(' · ')}</span>`:''}
      <div class="flex"><div><h3>${e(q.provider_name)}</h3>
      <small class="inline">${icon('star',15)} ${reputation}</small></div><strong class="price">${money(q.total)}</strong></div>
      <span class="inline">${icon('clock',17)} ${open?'Llegada estimada en':'Demora presupuestada ·'} ${q.eta_min} min</span>
      ${arrival?`<span class="inline">${icon(['moto','tow','car'].includes(q.transport)?q.transport:'pin',19)} ${e(arrival)}</span>`:''}
      <dl class="amounts">${Object.entries(concepts).filter(([k])=>q[k]>0||['labor','travel'].includes(k)).map(([k,v])=>`<div><dt>${v}</dt><dd>${money(q[k])}</dd></div>`).join('')}</dl>
      ${q.note?`<p class="prose">${e(q.note)}</p>`:''}
      ${unavailable?'<p class="notice">Esta propuesta ya no está disponible. Podés esperar otra oferta o hacer un pedido nuevo.</p>':
        driver&&open?post('accept',`<input type="hidden" name="quote_id" value="${q.id}"><label>${state.trial?'Medio de pago simulado':'Pago directo al prestador'}<select name="payment" required>${payments}</select></label>`,(state.trial?'Simular por ':'Elegir por ')+money(q.total)):''}
    </article>`
  }
  const progress=`<ol class="steps">${events.map(x=>`<li><strong>${labels[x.status]}</strong><small>${date(x.created_at)}</small>${x.cancel_reason?`<p>Motivo · ${e(x.cancel_reason)}</p>`:''}</li>`).join('')}</ol>`
  const cancel=canCancel?`<div class="stack destructive"><button class="btn" type="button" data-act="cancel-job" data-id="${e(j.id)}" data-role="${role}" data-stage="${j.status}">Cancelar pedido</button></div>`:
    !done&&!cancelled&&!open?'<small>Si necesitás cancelar, usá Informar un problema para pedir la revisión de administración.</small>':''
  const move=provider&&next[j.status]?post('status',`<input type="hidden" name="status" value="${next[j.status][0]}">`,next[j.status][1]):''
  const reason={personal:'Exenta por canal personal',promotion:'Exenta por promoción',disabled:'Comisión suspendida'}
  const terms=!c?'':cancelled?'<div class="notice">Pedido cancelado. No se generó comisión.</div>':
    `<div class="notice">${state.trial?'Pago simulado':'Pago directo'} · ${c.payment==='cash'?'Efectivo':'Transferencia'}${!driver?
    `<p>Base ${money(c.base)} · Comisión ${money(c.commission)}</p>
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
    <div class="flex"><a href="#${admin?'overview':provider?'jobs':'history'}" class="back">${icon('left',18)} Volver a pedidos</a>
      <button class="btn secondary" data-act="refresh">${icon('refresh',17)} Actualizar</button></div>
    <div class="flex"><h1>${e(state.services[j.service])}</h1>${status(j.status)}</div>
    <div class="columns">
    <div class="stack">
    ${block(e(vehicleLabel(state,j)),`<p class="prose">${e(j.description)}</p><div class="inline">${icon('pin',18)} ${e(j.zone_name)}${j.address?' · '+e(j.address):''}${j.distance_km!=null?' · aprox. '+e(j.distance_km)+' km':''}</div>
    ${j.lat!=null?`<small>Ubicación de referencia · ${j.lat.toFixed(5)}, ${j.lon.toFixed(5)}</small>`:''}
    ${j.personal_provider_id?'<span class="badge">Canal propio acreditado</span>':''}
    ${move}${cancel}`)}
    ${provider&&open&&!quotes.length?quoteForm(ctx,j):''}
    ${list.length?block(c?'Presupuesto elegido':provider?'Tu presupuesto':'Propuestas recibidas · '+list.length,
      terms+list.map(proposal).join('')):open&&!provider?block('Esperando propuestas',`<p>El pedido está abierto. La asistencia se confirma cuando elegís un presupuesto.</p>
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
