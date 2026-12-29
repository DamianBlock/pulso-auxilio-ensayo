import {localidades} from './territorio.js'
import {mapaCaptacion} from './mapa-captacion.js'

const sorted=values=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}))
const labels=values=>Object.fromEntries(sorted(values).map(s=>[s,s]))
const zones=labels(Object.keys(localidades))
zones.Centro='Centro · San Miguel'
const departments=labels(Object.values(localidades).map(x=>x.d))
const routes=labels(Object.values(localidades).flatMap(x=>x.routes))
const mobile=x=>x.stage==='verificado'&&Boolean(x.mobile_since)
const categories={gomeria:'Gomería',bateria:'Baterías',mecanica:'Mecánica',electricidad:'Electricidad',motos:'Motos',auxilio:'Auxilio'}
const stages={nuevo:'Nuevo',contactado:'Contactado',interesado:'Interesado',entrevistado:'Entrevistado',registrado:'Registrado',verificado:'Verificado',descartado:'Descartado',no_contactar:'No contactar'}
const channels={ninguno:'Sin permiso',whatsapp:'WhatsApp',llamada:'Llamada',ambos:'WhatsApp y llamada'}
const origins={visita:'Visita al negocio',facebook:'Mensaje de Facebook',consulta:'Consulta entrante',formulario:'Formulario',retiro:'Permiso retirado'}
const closed=stage=>stage==='no_contactar'||stage==='descartado'
export const canContact=(item,channel)=>!closed(item.stage)&&['whatsapp','llamada'].includes(channel)
  &&[channel,'ambos'].includes(item.permission)&&/^\d{10}$/.test(item.phone)
const clean=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'}).format(new Date())
const due=item=>item.followup&&item.followup<=today()
const options=(labels,current)=>Object.entries(labels).map(([key,label])=>`<option value="${key}" ${current===key?'selected':''}>${label}</option>`).join('')
const path='/api/admin/captacion'

// Un permiso retirado desde otro dispositivo invalida la ficha ya abierta.
export async function currentChannel(item,channel,api){
  if(!canContact(item,channel))return ''
  const {items}=await api(path)
  const actual=items.find(x=>x.id===item.id)
  if(!actual||!canContact(actual,channel)||actual.revision!==item.revision||actual.phone!==item.phone)return ''
  return channel==='whatsapp'?chatLink(actual):'tel:+54'+actual.phone
}
export function chatLink(item){
  if(!canContact(item,'whatsapp'))return ''
  const zona=item.zone==='Centro'?'el centro de San Miguel de Tucumán':item.zone
  const text=`¡Hola! Soy Franco, de DaleGo. Gracias por permitirnos escribirles a ${item.name} sobre la prueba de asistencia vehicular en Tucumán. ¿Qué servicios a domicilio ofrecen en ${zona} y en qué horarios? Si prefieren no recibir más mensajes, avísenme.`
  return 'https://wa.me/549'+item.phone+'?text='+encodeURIComponent(text)
}
export function filtrar(items,{q='',zone='',department='',route='',area='',coverage='',category='',stage='',channel='',permission='',origin='',pending=false}){
  const term=clean(q)
  const digits=/^[+0-9 ()-]+$/.test(term)?term.replace(/\D/g,'').slice(-10):''
  return items.filter(x=>(!zone||x.zone===zone)
    &&(!department||localidades[x.zone]?.d===department)
    &&(!route||localidades[x.zone]?.routes.includes(route))
    &&(!area||area===(localidades[x.zone]?.initial?'base':'interior'))
    &&(!coverage||coverage===(mobile(x)?'movil':'pendiente'))
    &&(!category||x.category===category)&&(!stage||x.stage===stage)
    &&(!channel||String(x.wa)===channel)&&(!pending||due(x))
    &&(!permission||(permission==='ninguno'?x.permission==='ninguno':canContact(x,permission)))
    &&(!origin||x.permission_origin===origin)
    &&(!term||(digits&&x.phone.includes(digits))||clean([x.name,x.address,x.zone,localidades[x.zone]?.d,...(localidades[x.zone]?.routes||[]),categories[x.category],x.notes].join(' ')).includes(term)))
}
export function conectarCaptacion(root,items,{api,esc,toast}){
  const find=s=>root.querySelector(s)
  root.innerHTML=`<section class="cap">
    <div class="flex"><h1>Captación</h1><button type="button" data-cap-add class="btn dark" aria-expanded="false" aria-controls="cap-new">+ Agregar comercio</button></div>
    <p>Agenda privada de posibles prestadores. Verificar una ficha no habilita su cuenta ni activa pedidos.</p>
    <form id="cap-new" class="card" hidden>
      <h2>Nuevo comercio</h2>
      <div class="cap-grid">
        <label>Nombre comercial<input name="name" required minlength="2" maxlength="120"></label>
        <label>Teléfono argentino<input name="phone" type="tel" required maxlength="32" placeholder="381 000 0000"></label>
        <label>Localidad<select name="zone" required><option value="">Elegí una localidad</option>${options(zones)}</select></label>
        <label>Rubro<select name="category">${options(categories)}</select></label>
        <label>Dirección comercial<input name="address" maxlength="200"></label>
        <label>Enlace público<input type="url" name="source" placeholder="https://…" maxlength="1024"></label>
      </div>
      <label class="cap-check"><input type="checkbox" name="wa">La fuente publica WhatsApp</label>
      <div class="inline"><button class="btn dark">Guardar ficha</button><button type="button" class="link" data-cap-close>Cancelar</button></div>
    </form>
    <div data-cap-totals class="cap-totals"></div>
    <form class="card cap-filters" aria-label="Filtros de captación">
      <div class="cap-region cap-search">
        <div class="cap-zonebar">
          <label>Área<select name="area"><option value="">Toda la provincia</option><option value="interior">Interior</option><option value="base">4 zonas iniciales</option></select></label>
          <label>Ruta o acceso<select name="route"><option value="">Todas las rutas</option>${options(routes)}</select></label>
          <label>Departamento<select name="department"><option value="">Todos</option>${options(departments)}</select></label>
          <label>Localidad<select name="zone"><option value="">Todas</option>${options(zones)}</select></label>
        </div>
        <div data-cap-map></div>
        <div class="cap-region-foot">
          <p class="cap-sub">Las rutas orientan la búsqueda por localidad. Confirmá con cada comercio los tramos, el horario y si sale a domicilio.</p>
          <button class="btn dark" type="button" data-cap-jump></button>
        </div>
      </div>
      <label class="cap-search">Buscar<input name="q" type="search" autocomplete="off" placeholder="Comercio, dirección, teléfono o nota"></label>
      <label>Asistencia móvil<select name="coverage"><option value="">Todas las fichas</option><option value="movil">Confirmada</option><option value="pendiente">Sin confirmar</option></select></label>
      <label>Rubro<select name="category"><option value="">Todos los rubros</option>${options(categories)}</select></label>
      <label>Etapa<select name="stage"><option value="">Todas las etapas</option>${options(stages)}</select></label>
      <label>Publicación<select name="channel"><option value="">Todas las fuentes</option><option value="1">WhatsApp publicado</option><option value="0">Sin confirmar</option></select></label>
      <label>Permiso<select name="permission"><option value="">Cualquier permiso</option><option value="whatsapp">WhatsApp habilitado</option><option value="llamada">Llamada habilitada</option><option value="ninguno">Sin permiso</option></select></label>
      <label>Origen del permiso<select name="origin"><option value="">Todos los orígenes</option>${options(origins)}</select></label>
      <div class="cap-actions"><label class="cap-check"><input type="checkbox" name="pending">Seguimientos de hoy y vencidos</label>
      <button type="button" class="link" data-cap-clear>Limpiar filtros</button></div>
    </form>
    <div class="flex cap-results" tabindex="-1"><strong aria-live="polite" data-cap-count></strong><button class="link" data-cap-refresh>Actualizar</button></div>
    <p class="cap-sub">Un teléfono publicado no implica autorización. En Seguimiento registrá el canal que el comercio aceptó para el piloto. WhatsApp solo abre un borrador. Revisá la ficha y el permiso antes de enviarlo.</p>
    <div class="cap-grid" data-cap-list></div>
    <button class="btn secondary" data-cap-more>Ver más comercios</button>
  </section>`
  const form=find('.cap-filters'),add=find('#cap-new'),list=find('[data-cap-list]'),more=find('[data-cap-more]')
  const map=find('[data-cap-map]'),jump=find('[data-cap-jump]')
  const controls=form.elements
  let limit=12,mode='candidatos'
  function card(x){
    const wa=chatLink(x),blocked=x.stage==='no_contactar'
    const prefix=/^386[35]/.test(x.phone)?4:3
    const phone=x.phone.slice(0,prefix)+' '+x.phone.slice(prefix,-4)+'-'+x.phone.slice(-4)
    const place=localidades[x.zone]
    const source=x.source.startsWith('https://')?`<a class="cap-source" href="${esc(x.source)}" target="_blank" rel="noopener noreferrer">Ver fuente ↗</a>`:'Alta manual'
    const follow=x.followup?`<span class="cap-next ${due(x)?'cap-due':''}">Seguimiento · ${esc(x.followup.split('-').reverse().join('/'))}</span>`:''
    return `<article class="card cap-card" data-id="${esc(x.id)}">
      <div class="flex"><span class="cap-rubro">${categories[x.category]}</span><span class="badge ${closed(x.stage)?'grey':''}">${stages[x.stage]}</span></div>
      <h2>${esc(x.name)}</h2>
      <div><b>${zones[x.zone]}</b>
        <span class="cap-where">${place.d} · ${place.routes.join(' / ')}</span>
        ${mobile(x)?'<span class="cap-ok">Móvil confirmado · '+esc(new Date(x.mobile_since).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Tucuman'}))+'</span>':''}
        <p>${esc(x.address||'Dirección a confirmar')}</p></div>
      <div class="cap-contact">
        <div class="flex"><strong>${esc(phone)}</strong>${source}</div>
        <span class="${x.wa?'cap-ok':'cap-sub'}">${x.wa?'WhatsApp publicado':'WhatsApp sin confirmar'}</span>
        <span class="cap-sub">${esc(channels[x.permission]||channels.ninguno)}${x.permission_origin?' · '+esc(origins[x.permission_origin])+' · '+esc(x.permission_date):''}</span>
        ${wa||canContact(x,'llamada')?`<div class="cap-actions">${wa?'<button type="button" class="btn cap-wa" data-contact="whatsapp">Abrir WhatsApp ↗</button>':''}${canContact(x,'llamada')?'<button type="button" class="btn secondary" data-contact="llamada">Llamar</button>':''}</div>`:'<p>Contacto desactivado</p>'}
      </div>
      ${follow}
      ${x.notes?`<p class="cap-note">${esc(x.notes)}</p>`:''}
      <details>
        <summary>Seguimiento, permisos y notas</summary>
        <form class="cap-edit">
          <label>Etapa<select name="stage" ${blocked?'disabled':''}>${options(stages,x.stage)}</select></label>
          <label class="cap-check"><input name="mobile" type="checkbox" ${mobile(x)?'checked':''} ${x.stage==='verificado'?'':'disabled'}>Confirmé que presta asistencia móvil en esta localidad.</label>
          <small>Se habilita al elegir Verificado. Registrá tramos y horarios en notas.</small>
          <label>Volver a contactar<input type="date" name="followup" value="${esc(x.followup)}" min="2000-01-01" max="2099-12-31" ${closed(x.stage)?'disabled':''}></label>
          ${blocked?'':`<label>Permiso para la convocatoria<select name="permission"><option value="">Mantener el actual</option><option value="whatsapp">Solo WhatsApp</option><option value="llamada">Solo llamada</option><option value="ambos">Ambos canales</option><option value="ninguno">Retirar permiso</option></select></label>
          <fieldset class="cap-permission" disabled hidden>
            <legend>Constancia del permiso</legend>
            <label>Cómo lo autorizó<select name="origin" required><option value="">Elegí una opción</option>${options(Object.fromEntries(Object.entries(origins).filter(([key])=>key!=='retiro')))}</select></label>
            <label>Cuándo lo autorizó<input name="date" type="date" required min="2000-01-01" max="${today()}"></label>
            <label class="cap-check"><input type="checkbox" name="confirmed" required>El comercio autorizó el contacto por los canales elegidos sobre el piloto de prestadores.</label>
          </fieldset>`}
          <label>Notas comerciales<textarea name="notes" rows="3" maxlength="1200" placeholder="Cobertura, horarios, próximo paso…">${esc(x.notes)}</textarea></label>
          <p class="cap-sub">No incluyas DNI ni datos privados. Último cambio · ${esc(new Date(x.updated_at).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Tucuman'}))}</p>
          <button class="btn dark">Guardar seguimiento</button>
        </form>
      </details>
    </article>`
  }
  function show(reset=false){
    if(reset)limit=12
    const params=Object.fromEntries(new FormData(form))
    const scope=filtrar(items,{...params,department:''})
    const filtered=scope.filter(x=>!params.department||localidades[x.zone].d===params.department)
    map.innerHTML=mapaCaptacion(scope,params.department,mode)
    jump.textContent='Ver fichas ('+filtered.length+')'
    for(const opt of controls.zone.options){
      const place=localidades[opt.value]
      if(place)opt.disabled=Boolean((params.department&&place.d!==params.department)||
        (params.route&&!place.routes.includes(params.route))||(params.area&&params.area!==(place.initial?'base':'interior')))
    }
    const metrics=[['Candidatos',items.length],['Nuevos',items.filter(x=>x.stage==='nuevo').length],['WhatsApp publicado',items.filter(x=>x.wa&&!closed(x.stage)).length],['Para hoy o vencidos',items.filter(due).length]]
    find('[data-cap-totals]').innerHTML=metrics.map(([label,n])=>`<div><b>${n}</b><span>${label}</span></div>`).join('')
    find('[data-cap-count]').textContent=`${filtered.length} de ${items.length} fichas · ${filtered.filter(mobile).length} con asistencia móvil confirmada`
    list.innerHTML=filtered.slice(0,limit).map(card).join('')||'<p>No hay coincidencias con estos filtros.</p>'
    more.hidden=limit>=filtered.length
    more.textContent='Ver más comercios ('+Math.max(0,filtered.length-limit)+')'
  }
  function toggleAdd(open){
    find('[data-cap-add]').setAttribute('aria-expanded',String(open))
    add.hidden=!open
    if(open)add.elements.name.focus()
  }
  find('[data-cap-add]').onclick=()=>toggleAdd(add.hidden)
  find('[data-cap-close]').onclick=()=>toggleAdd(false)
  function resetFilters(){
    form.reset()
    mode='candidatos'
  }
  find('[data-cap-clear]').onclick=()=>{resetFilters();show(true)}
  jump.onclick=()=>{
    const results=find('.cap-results')
    results.focus({preventScroll:true})
    results.scrollIntoView({block:'start'})
  }
  find('[data-cap-refresh]').onclick=async()=>{
    try{items=(await api(path)).items;show();toast('Agenda actualizada.')}catch(error){toast(error.message)}
  }
  more.onclick=()=>{limit+=12;show()}
  function changeRegion(name){
    // No dejar oculta una localidad incompatible con el corredor o departamento.
    if(['area','route','department'].includes(name)){
      const p=localidades[controls.zone.value]
      if(p&&((controls.department.value&&p.d!==controls.department.value)||
        (controls.route.value&&!p.routes.includes(controls.route.value))||
        (controls.area.value&&controls.area.value!==(p.initial?'base':'interior'))))controls.zone.value=''
    }
    show(true)
  }
  form.oninput=event=>changeRegion(event.target.name)
  map.onclick=event=>{
    const target=event.target.closest('[data-dept],[data-mode]')
    if(!target)return
    const prevScroll=map.querySelector('.mc-list').scrollTop
    const {dept,mode:choice}=target.dataset
    const index=[...map.querySelectorAll('[data-dept],[data-mode]')].indexOf(target)
    if(choice){
      mode=choice
      const params=Object.fromEntries(new FormData(form))
      map.innerHTML=mapaCaptacion(filtrar(items,{...params,department:''}),params.department,mode)
    }else{
      controls.department.value=controls.department.value===dept?'':dept
      changeRegion('department')
    }
    const candidates=[...map.querySelectorAll('[data-dept],[data-mode]')]
    const same=x=>x&&x.dataset.dept===dept&&x.dataset.mode===choice
    const focus=same(candidates[index])?candidates[index]:candidates.find(same)
    map.querySelector('.mc-list').scrollTop=prevScroll
    const nextFocus=focus||controls.department
    nextFocus.focus({preventScroll:true})
  }
  map.onkeydown=event=>{
    const target=event.target.closest('g[data-dept]')
    if(target&&['Enter',' '].includes(event.key)){
      event.preventDefault()
      if(!event.repeat)target.dispatchEvent(new MouseEvent('click',{bubbles:true}))
    }
  }
  list.onclick=async event=>{
    const button=event.target.closest('button[data-contact]')
    if(!button||button.disabled)return
    const card=button.closest('article')
    const item=items.find(x=>x.id===card.dataset.id)
    if(!item)return
    if(card.querySelector('form[data-dirty]'))return toast('Guardá los cambios antes de abrir el contacto.')
    button.disabled=true
    try{
      const link=await currentChannel(item,button.dataset.contact,api)
      if(!link)return toast('Cambió la ficha o el permiso. Actualizá la agenda.')
      if(button.isConnected)window.location.assign(link)
    }catch(e){toast(e.message)}finally{button.disabled=false}
  }
  list.onchange=event=>{
    const f=event.target.form
    if(!f)return
    if(event.target.name==='stage'){
      f.elements.followup.disabled=closed(event.target.value)
      f.elements.mobile.disabled=event.target.value!=='verificado'
      if(f.elements.mobile.disabled)f.elements.mobile.checked=false
    }
    const field=f.querySelector('.cap-permission')
    if(!field)return
    const lock=closed(f.elements.stage.value)
    f.elements.permission.disabled=lock
    field.disabled=field.hidden=lock||['','ninguno'].includes(f.elements.permission.value)
  }
  root.onsubmit=async event=>{
    event.preventDefault()
    event.stopPropagation()
    const target=event.target
    if(target===form)return
    const button=target.querySelector('button')
    if(button.disabled)return
    let body=Object.fromEntries(new FormData(target))
    const isNew=target===add
    if(isNew)body.wa=target.elements.wa.checked
    else{
      const x=items.find(i=>i.id===target.closest('article').dataset.id)
      const stage=target.elements.stage.value
      if(stage==='no_contactar'&&x.stage!==stage&&!confirm('Se bloquearán futuros contactos con este número y se quitará el recordatorio. No se podrá reactivar desde el panel. ¿Confirmás?'))return
      const channel=body.permission
      const contact=!channel?undefined:channel==='ninguno'?{channel}:{channel,origin:body.origin,date:body.date,confirmed:body.confirmed==='on'}
      body={id:x.id,revision:x.revision,stage,mobile:stage==='verificado'&&target.elements.mobile.checked,notes:body.notes,followup:body.followup||'',contact}
    }
    button.disabled=true
    try{
      const {item}=await api(path,body)
      if(isNew){
        items.unshift(item)
        resetFilters();add.reset();toggleAdd(false)
      }else items=items.map(x=>x.id===item.id?item:x)
      show(isNew)
      toast(isNew?'Comercio agregado.':'Seguimiento guardado.')
    }catch(error){toast(error.message)}finally{button.disabled=false}
  }
  show()
}
