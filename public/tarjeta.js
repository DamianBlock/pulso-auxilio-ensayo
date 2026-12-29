import {icon} from './icons.js'
import {qrSvg,descargarQr} from './qr.js'

const valid=token=>typeof token==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token)
const path=token=>'/api/tarjetas/'+token
function link(token){
  // Usar exclusivamente el origen actual y el identificador público rotativo.
  return new URL('/cliente/#tarjeta/'+token,location.origin).href
}
function whatsapp(url){
  const text='Te comparto esta tarjeta de prueba de DaleGo. Mirá los servicios y horarios del taller. '+url
  const draft='https://wa.me/?text='+encodeURIComponent(text)
  return `<a href="${draft}" class="btn secondary" target="_blank" rel="noopener noreferrer">Compartir por WhatsApp ↗</a>`
}
function profile(card,esc,preview=false){
  const title=preview?'h3':'h1'
  const rating=card.reviews>0&&Number.isFinite(card.rating)
    ?icon('star',17)+' '+esc(card.rating.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1}))+' de 5 · '+esc(card.reviews)+(card.reviews===1?' valoración':' valoraciones')+' en DaleGo'
    :'Aún sin valoraciones en DaleGo'
  return `<article class="dg-business">
    <div class="dg-business-top">
      <div><img src="/mark.svg" width="32" height="32" alt=""> DaleGo · Tarjeta de prueba</div>
      <${title}>${esc(card.alias||'Nombre de tu taller')}</${title}>
      <span>${rating}</span>
    </div>
    <div class="dg-business-info">
      ${card.description?`<p>${esc(card.description)}</p>`:''}
      <dl>
        <div><dt>${icon('pin',18)} Zona</dt><dd>${esc(card.zone||'Zona de atención')}</dd></div>
        <div><dt>${icon('clock',18)} Horarios</dt><dd>${esc(card.hours||'Días y horarios de atención')}</dd></div>
      </dl>
      <div><b>Servicios</b>
        ${card.services.length?`<ul>${card.services.map(name=>`<li>${esc(name)}</li>`).join('')}</ul>`:'<p>Completá los servicios en Mi ficha.</p>'}
      </div>
    </div>
  </article>`
}
function unavailable(){
  return `<section class="card stack dg-card-public">
    <h1>Esta tarjeta no está disponible</h1><p>Pedile al prestador el enlace más reciente.</p>
    <a href="#home" class="btn dark">Ir a DaleGo Cliente</a></section>`
}
export async function tarjetaPublica(token,{state,api,esc}){
  if(!valid(token))return unavailable()
  let card
  try{card=await api(path(token))}
  catch(error){
    if([400,403,404,410].includes(error.status))return unavailable()
    throw error
  }
  const driver=state.user?.role==='driver'&&!state.legal?.pending
  return `<div class="stack dg-card-public">
    ${profile(card,esc)}
    <section class="card stack small">
      <h2>Consulta directa al taller</h2>
      <p>Esta prueba llega solo a este prestador, sin comisión. No reserva un turno ni pide auxilio.</p>
      ${driver?`<form class="stack small" data-pa-form data-dg-inquiry="${token}" autocomplete="off">
        <label>Alias de prueba<input name="alias" required minlength="2" maxlength="80" placeholder="Ej. Cliente 12"></label>
        <label>Tu consulta<textarea name="detail" required rows="3" minlength="3" maxlength="300" placeholder="¿Qué incluye el service de una moto?"></textarea></label>
        <small>Usá datos ficticios. Omití teléfono, dirección, patente y otros datos personales.</small>
        <button type="submit" class="btn dark">Enviar consulta de prueba</button>
        <small role="alert"></small>
      </form>`:!state.user?'<a class="btn dark" href="#login">Ingresar como cliente para consultar</a>':'<p>Para consultar necesitás una cuenta de cliente con las aceptaciones al día.</p>'}
    </section>
    ${whatsapp(link(token))}
    <a href="#home" class="back">${icon('left',17)} Ir a DaleGo Cliente</a>
  </div>`
}
// Si hay un reintento tras una falla de red, conservar la clave solo para los mismos datos.
function requestKey(){
  let previous,id
  return fields=>{
    const next=JSON.stringify(fields)
    if(previous!==next){id=crypto.randomUUID();previous=next}
    return id
  }
}
export function conectarConsultaTarjeta(main,{state,api}){
  const form=main.querySelector('[data-dg-inquiry]')
  if(!form||state.user?.role!=='driver'||state.legal?.pending)return
  const token=form.dataset.dgInquiry,key=requestKey()
  if(!valid(token))return
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    const button=form.querySelector('button'),error=form.querySelector('[role=alert]')
    if(button.disabled)return
    const fields={alias:form.elements.alias.value.trim(),detail:form.elements.detail.value.trim()}
    if(fields.alias.length<2||fields.detail.length<3){
      error.textContent='Completá el alias y una consulta breve.'
      return
    }
    error.textContent=''
    button.disabled=true
    form.setAttribute('aria-busy','true')
    try{
      await api(path(token),{...fields,request_id:key(fields)})
      form.innerHTML='<p class="dg-card-ok" role="status">Consulta de prueba enviada. El prestador ya puede verla en Mi taller.</p>'
    }catch(e){error.textContent=e.message}
    finally{button.disabled=false;form.removeAttribute('aria-busy')}
  })
}
function qrSection(url,esc){
  let image=''
  // Un dominio de desarrollo inusualmente largo no debe bloquear el editor.
  try{image=qrSvg(url)}catch(e){if(!(e instanceof RangeError))throw e}
  return `<section class="card stack small dg-card-qr">
    <h3>Compartí tu tarjeta</h3>
    ${image?`<div class="dg-card-code">${image}</div>
      <button type="button" class="btn dark" data-dg-download>Descargar QR en PNG</button>`:'<p>El enlace es demasiado largo para el QR. Compartilo como texto.</p>'}
    <div class="dg-card-actions">
      <button type="button" class="btn secondary" data-dg-copy>Copiar enlace</button>
      <a class="btn secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Ver tarjeta ↗</a>
    </div>
    <label hidden data-dg-manual>Copiá este enlace<input readonly value="${esc(url)}"></label>
    ${whatsapp(url)}
    <small>WhatsApp abre un borrador. Elegí a quién enviárselo. Las consultas de esta tarjeta llegan a Mi taller.</small>
  </section>`
}
function read(form){
  return Object.fromEntries(['alias','zone','hours','description'].map(k=>[k,form.elements[k].value.trim()]))
}
export function conectarTarjeta(root,{card},{api,toast,esc,refresh}){
  const live=card.published&&card.eligible&&valid(card.token)
  const url=live?link(card.token):''
  const key=requestKey()
  root.innerHTML=`<div class="dg-card-grid">
    <form class="card stack small dg-card-form" data-pa-form autocomplete="off">
      <div class="flex"><h2>Tarjeta digital</h2><span class="badge ${live?'':'grey'}">${live?'Publicada':card.published?'Pausada':'Privada'}</span></div>
      <p>Elegí qué mostrar. Escribí datos comerciales ficticios, sin teléfonos, correos, direcciones exactas ni otros datos personales.</p>
      <label>Nombre comercial<input name="alias" required minlength="2" maxlength="70" value="${esc(card.alias)}" placeholder="Ej. Taller Las Lomas"></label>
      <label>Zona de atención<input name="zone" required minlength="2" maxlength="80" value="${esc(card.zone)}" placeholder="Ej. Tafí Viejo y alrededores"></label>
      <label>Días y horarios<input name="hours" required minlength="2" maxlength="90" value="${esc(card.hours)}" placeholder="Ej. Lunes a viernes de 9 a 18"></label>
      <label>Presentación opcional<textarea name="description" rows="3" maxlength="220" placeholder="Ej. Hacemos service a domicilio para motos.">${esc(card.description)}</textarea></label>
      <small>Tu ficha aporta los servicios. Las valoraciones corresponden a los pedidos de DaleGo.</small>
      ${card.eligible?
        '<p>Cualquiera con el enlace o el QR podrá ver la tarjeta publicada y volver a compartirla.</p>':
        '<p>Para publicar necesitás la ficha aprobada y la documentación de prueba vigente.</p><a class="back" href="#profile">Revisar mi ficha →</a>'}
      ${!card.published?'<button class="btn secondary" type="submit" value="draft">Guardar borrador privado</button>':''}
      ${card.eligible?`<button class="btn dark" type="submit" value="publish">${live?'Actualizar tarjeta pública':'Publicar tarjeta de prueba'}</button>`:''}
      ${card.published?'<button class="link dg-card-withdraw" type="button" data-dg-hide>Dejar de publicar e invalidar QR</button>':''}
      <small role="alert"></small>
    </form>
    <div class="stack small">
      <h2>Vista previa</h2>
      <div data-dg-preview>${profile(card,esc,true)}</div>
      ${live?qrSection(url,esc):'<small>Al publicar, vas a poder descargar tu QR y compartir el enlace.</small>'}
    </div>
  </div>`
  const find=selector=>root.querySelector(selector),form=find('.dg-card-form')
  form.addEventListener('input',()=>{
    form.dataset.dirty='1'
    find('[data-dg-preview]').innerHTML=profile({...card,...read(form)},esc,true)
  })
  async function save(values,published){
    if(form.hasAttribute('aria-busy'))return
    const fields={action:'card',revision:card.revision,alias:values.alias,zone:values.zone,hours:values.hours,description:values.description,published}
    const error=form.querySelector('[role=alert]')
    error.textContent=''
    form.setAttribute('aria-busy','true')
    const controls=form.querySelectorAll('input,textarea,button')
    controls.forEach(item=>item.disabled=true)
    try{
      await api('/api/taller',{...fields,request_id:key(fields)})
      if(!form.isConnected)return
      delete form.dataset.dirty
      await refresh()
      toast(published?'Tarjeta publicada. Ya podés compartirla.':card.published?'Tarjeta retirada. El QR anterior dejó de funcionar.':'Borrador privado guardado.')
    }catch(e){error.textContent=e.message}
    finally{
      controls.forEach(item=>item.disabled=false)
      form.removeAttribute('aria-busy')
    }
  }
  form.addEventListener('submit',event=>{
    event.preventDefault()
    const publish=event.submitter?.value==='publish'
    if((!publish&&card.published)||(publish&&!card.eligible))return
    if(publish&&!live&&!confirm('¿Publicar la tarjeta de prueba? Cualquiera con el enlace podrá ver lo que aparece en la vista previa.'))return
    return save(read(form),publish)
  })
  find('[data-dg-hide]')?.addEventListener('click',()=>{
    if(confirm('¿Retirar la tarjeta? Se invalidarán el enlace y el QR anteriores. Se conservará la última versión guardada.'))return save(card,false)
  })
  find('[data-dg-copy]')?.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(url);toast('Enlace copiado.')}
    catch{
      const manual=find('[data-dg-manual]')
      manual.hidden=false
      manual.querySelector('input').select()
    }
  })
  find('[data-dg-download]')?.addEventListener('click',()=>{
    try{descargarQr(url)}
    catch{toast('No se pudo descargar el QR. Podés copiar el enlace.')}
  })
}
