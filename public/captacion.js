const zones={'Lomas de Tafí':'Lomas de Tafí','Tafí Viejo':'Tafí Viejo',Centro:'Centro · San Miguel','Yerba Buena':'Yerba Buena'}
const categories={gomeria:'Gomería',bateria:'Baterías',mecanica:'Mecánica',electricidad:'Electricidad',motos:'Motos',auxilio:'Auxilio'}
const stages={nuevo:'Nuevo',contactado:'Contactado',interesado:'Interesado',entrevistado:'Entrevistado',registrado:'Registrado',verificado:'Verificado',descartado:'Descartado',no_contactar:'No contactar'}
const closed=stage=>stage==='no_contactar'||stage==='descartado'
const clean=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'}).format(new Date())
const due=item=>item.followup&&item.followup<=today()
const options=(labels,current)=>Object.entries(labels).map(([key,label])=>`<option value="${key}" ${current===key?'selected':''}>${label}</option>`).join('')
const path='/api/admin/captacion'

export function chatLink(item){
  if(closed(item.stage)||!/^\d{10}$/.test(item.phone))return ''
  const zona=item.zone==='Centro'?'el centro de San Miguel de Tucumán':item.zone
  const text=`¡Hola! ¿Hablo con ${item.name}? Soy Franco, de DaleGo. Estamos preparando un piloto de asistencia vehicular en Tucumán. ¿Hacen servicios a domicilio en ${zona}? Si les interesa, ¿les puedo contar cómo funcionaría? Si prefieren que no los contacte más, avísenme.`
  return 'https://wa.me/549'+item.phone+'?text='+encodeURIComponent(text)
}
export function filtrar(items,{q='',zone='',category='',stage='',channel='',pending=false}){
  const term=clean(q)
  const digits=/^[+0-9 ()-]+$/.test(term)?term.replace(/\D/g,'').slice(-10):''
  return items.filter(x=>(!zone||x.zone===zone)&&(!category||x.category===category)&&(!stage||x.stage===stage)
    &&(!channel||String(x.wa)===channel)&&(!pending||due(x))
    &&(!term||(digits&&x.phone.includes(digits))||clean([x.name,x.address,x.zone,categories[x.category],x.notes].join(' ')).includes(term)))
}
export function conectarCaptacion(root,items,{api,esc,toast}){
  const find=s=>root.querySelector(s)
  root.innerHTML=`<section class="cap">
    <div class="flex"><h1>Captación</h1><button type="button" data-cap-add class="btn dark" aria-expanded="false" aria-controls="cap-new">+ Agregar comercio</button></div>
    <p>Agenda privada de candidatos. Confirmá la cobertura y el servicio a domicilio. Las etapas son de seguimiento y no habilitan cuentas.</p>
    <form id="cap-new" class="card" hidden>
      <h2>Nuevo comercio</h2>
      <div class="cap-grid">
        <label>Nombre comercial<input name="name" required minlength="2" maxlength="120"></label>
        <label>Teléfono argentino<input name="phone" type="tel" required maxlength="32" placeholder="381 000 0000"></label>
        <label>Zona<select name="zone">${options(zones)}</select></label>
        <label>Rubro<select name="category">${options(categories)}</select></label>
        <label>Dirección comercial<input name="address" maxlength="200"></label>
        <label>Enlace público<input type="url" name="source" placeholder="https://…" maxlength="1024"></label>
      </div>
      <label class="cap-check"><input type="checkbox" name="wa">La fuente publica WhatsApp</label>
      <div class="inline"><button class="btn dark">Guardar ficha</button><button type="button" class="link" data-cap-close>Cancelar</button></div>
    </form>
    <div data-cap-totals class="cap-totals"></div>
    <form class="card cap-filters" aria-label="Filtros de captación">
      <label class="cap-search">Buscar<input name="q" type="search" autocomplete="off" placeholder="Comercio, dirección, teléfono o nota"></label>
      <label>Zona<select name="zone"><option value="">Todas las zonas</option>${options(zones)}</select></label>
      <label>Rubro<select name="category"><option value="">Todos los rubros</option>${options(categories)}</select></label>
      <label>Etapa<select name="stage"><option value="">Todas las etapas</option>${options(stages)}</select></label>
      <label>Canal<select name="channel"><option value="">Todos los canales</option><option value="1">WhatsApp publicado</option><option value="0">Sin confirmar</option></select></label>
      <label class="cap-check"><input type="checkbox" name="pending">Seguimientos de hoy y vencidos</label>
      <button type="button" class="link" data-cap-clear>Limpiar filtros</button>
    </form>
    <div class="flex"><strong aria-live="polite" data-cap-count></strong><button class="link" data-cap-refresh>Actualizar</button></div>
    <p class="cap-sub">WhatsApp abre un borrador individual. Comprobá el número y el permiso para escribirle antes de enviar. Un teléfono publicado no implica consentimiento. Marcá el contacto después de escribir.</p>
    <div class="cap-grid" data-cap-list></div>
    <button class="btn secondary" data-cap-more>Ver más comercios</button>
  </section>`
  const form=find('.cap-filters'),add=find('#cap-new'),list=find('[data-cap-list]'),more=find('[data-cap-more]')
  let limit=12
  function card(x){
    const wa=chatLink(x),blocked=x.stage==='no_contactar'
    const phone=x.phone.slice(0,3)+' '+x.phone.slice(3,6)+'-'+x.phone.slice(6)
    const source=x.source.startsWith('https://')?`<a class="cap-source" href="${esc(x.source)}" target="_blank" rel="noopener noreferrer">Ver fuente ↗</a>`:'Alta manual'
    const follow=x.followup?`<span class="cap-next ${due(x)?'cap-due':''}">Seguimiento · ${esc(x.followup.split('-').reverse().join('/'))}</span>`:''
    return `<article class="card cap-card" data-id="${esc(x.id)}">
      <div class="flex"><span class="cap-rubro">${categories[x.category]}</span><span class="badge ${closed(x.stage)?'grey':''}">${stages[x.stage]}</span></div>
      <h2>${esc(x.name)}</h2>
      <div><b>${zones[x.zone]}</b><p>${esc(x.address||'Dirección a confirmar')}</p></div>
      <div class="cap-contact">
        <div class="flex"><strong>${esc(phone)}</strong>${source}</div>
        <span class="${x.wa?'cap-ok':'cap-sub'}">${x.wa?'WhatsApp publicado':'WhatsApp sin confirmar'}</span>
        ${wa?`<div class="cap-actions"><a class="btn ${x.wa?'cap-wa':'secondary'}" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${x.wa?'Abrir WhatsApp ↗':'Probar WhatsApp ↗'}</a><a class="btn secondary" href="${esc('tel:+54'+x.phone)}">Llamar</a></div>`:'<p>Contacto desactivado</p>'}
      </div>
      ${follow}
      ${x.notes?`<p class="cap-note">${esc(x.notes)}</p>`:''}
      <details>
        <summary>Seguimiento y notas</summary>
        <form class="cap-edit">
          <label>Etapa<select name="stage" ${blocked?'disabled':''}>${options(stages,x.stage)}</select></label>
          <label>Volver a contactar<input type="date" name="followup" value="${esc(x.followup)}" min="2000-01-01" max="2099-12-31" ${closed(x.stage)?'disabled':''}></label>
          <label>Notas comerciales<textarea name="notes" rows="3" maxlength="1200" placeholder="Cobertura, horarios, próximo paso…">${esc(x.notes)}</textarea></label>
          <p class="cap-sub">No incluyas DNI ni datos privados. Último cambio · ${esc(new Date(x.updated_at).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Tucuman'}))}</p>
          <button class="btn dark">Guardar seguimiento</button>
        </form>
      </details>
    </article>`
  }
  function show(reset=false){
    if(reset)limit=12
    const filtered=filtrar(items,Object.fromEntries(new FormData(form)))
    const metrics=[['Candidatos',items.length],['Nuevos',items.filter(x=>x.stage==='nuevo').length],['WhatsApp publicado',items.filter(x=>x.wa&&!closed(x.stage)).length],['Para hoy o vencidos',items.filter(due).length]]
    find('[data-cap-totals]').innerHTML=metrics.map(([label,n])=>`<div><b>${n}</b><span>${label}</span></div>`).join('')
    find('[data-cap-count]').textContent=`${filtered.length} de ${items.length} fichas`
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
  find('[data-cap-clear]').onclick=()=>{form.reset();show(true)}
  find('[data-cap-refresh]').onclick=async()=>{
    try{items=(await api(path)).items;show();toast('Agenda actualizada.')}catch(error){toast(error.message)}
  }
  more.onclick=()=>{limit+=12;show()}
  form.oninput=()=>show(true)
  list.onchange=event=>{
    if(event.target.name==='stage')event.target.form.elements.followup.disabled=closed(event.target.value)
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
      body={id:x.id,revision:x.revision,stage,notes:body.notes,followup:body.followup||''}
    }
    button.disabled=true
    try{
      const {item}=await api(path,body)
      if(isNew){
        items.unshift(item)
        form.reset();add.reset();toggleAdd(false)
      }else items=items.map(x=>x.id===item.id?item:x)
      show(isNew)
      toast(isNew?'Comercio agregado.':'Seguimiento guardado.')
    }catch(error){toast(error.message)}finally{button.disabled=false}
  }
  show()
}
