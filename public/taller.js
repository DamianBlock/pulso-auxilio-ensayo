import {icon} from './icons.js'
import {cents} from './revision-piloto.js'
import {conectarTarjeta} from './tarjeta.js'

const statuses={quote:'Presupuesto',scheduled:'Agendado',completed:'Finalizado',cancelled:'Cancelado'}
const amounts={labor_cents:'Mano de obra',materials_cents:'Materiales',travel_cents:'Traslado',other_cents:'Otros'}
const origins={propio:'Cliente habitual',whatsapp:'WhatsApp propio',qr:'QR o tarjeta'}
const categories={fuel:'Combustible',other:'Otros gastos'}
const zone='America/Argentina/Tucuman'
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date())
const byTime=(a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||'')
const options=(list,key)=>Object.entries(list).map(([id,label])=>`<option value="${id}"${key===id?' selected':''}>${label}</option>`).join('')
const dateLabel=day=>new Date(day+'T12:00:00Z').toLocaleDateString('es-AR',{timeZone:zone,day:'numeric',month:'short',year:'numeric'})
const amountText=value=>String(BigInt(value)/100n)+(value%100?','+String(value%100).padStart(2,'0'):'')
const active=w=>['quote','scheduled'].includes(w.status)
const identity=row=>row?{id:row.id,revision:row.revision}:{}
const normalized=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()

function saldoPropio({works,expenses},period){
  const completed=works.filter(w=>w.status==='completed'&&w.date.startsWith(period))
  const spent=expenses.filter(g=>g.date.startsWith(period))
  const income=completed.reduce((total,w)=>total+BigInt(w.total_cents),0n)
  const amount=category=>spent.reduce((sum,g)=>g.category===category?sum+BigInt(g.amount_cents):sum,0n)
  const fuel=amount('fuel'),other=amount('other')
  return {count:completed.length,income,fuel,other,balance:income-fuel-other}
}

function calendarioPropio(item,now=new Date()){
  const stamp=now.toISOString().slice(0,19).replace(/[-:]/g,'')+'Z'
  const date=item.date.replaceAll('-','')
  if(!/^\d{8}$/.test(date)||!/^[a-z0-9-]{1,48}$/i.test(item.id))throw Error('Revisá la fecha del recordatorio.')
  // Plegado de líneas en octetos UTF-8 y escape de texto para iCalendar.
  let line='SUMMARY:',lines=[]
  const title=item.title.replace(/([\\;,])/g,'\\$1').replace(/\r\n?|\n/g,'\\n')
  const encoder=new TextEncoder()
  for(const char of title){
    if(encoder.encode(line+char).length>75){lines.push(line);line=' '}
    line+=char
  }
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DaleGo//Mi taller//ES','BEGIN:VEVENT',
    `UID:${item.id}@dalego`,`DTSTAMP:${stamp}`,`DTSTART;VALUE=DATE:${date}`,
    ...lines,line,'CLASS:PRIVATE','END:VEVENT','END:VCALENDAR',''].join('\r\n')
}

function payloadPropio(action,raw,current){
  const b={action,...identity(current)}
  const read=name=>(raw[name]||'').trim()
  const amount=name=>{
    const value=cents(read(name)||'0')
    if(value>1_000_000_000)throw Error('El máximo por importe es $ 10.000.000.')
    return value
  }
  switch(action){
    case 'client':return {...b,name:read('name'),phone:read('phone'),origin:read('origin'),vehicle:read('vehicle'),notes:read('notes')}
    case 'expense':return {...b,date:read('date'),category:read('category'),amount_cents:amount('amount_cents'),detail:read('detail')}
    case 'work':return {...b,client_id:current?.client_id||read('client_id'),title:read('title'),detail:read('detail'),
      date:read('date'),time:read('time'),status:read('status'),...Object.fromEntries(Object.keys(amounts).map(key=>[key,amount(key)]))}
    case 'reminder':return {...b,client_id:current?.client_id||read('client_id'),title:read('title'),date:read('date'),done:!!current?.done}
    default:throw Error('Volvé a abrir la ficha.')
  }
}

// Mantener la clave para el mismo intento si se corta la conexión.
function reintentoPropio(){
  let previous,key
  return body=>{
    const next=JSON.stringify(body)
    if(previous!==next){key=crypto.randomUUID();previous=next}
    return {...body,request_id:key}
  }
}

function vistaTaller(data,{esc,money,ruta,date},day=today()){

  const {works,clients,expenses,reminders,inquiries=[]}=data
  const [,view='',id='',mode='']=ruta.split('/')
  const people=new Map(clients.map(c=>[c.id,c]))
  const jobs=[...works].sort(byTime)
  const alerts=[...reminders].sort(byTime)
  const outstanding=alerts.filter(r=>!r.done&&r.date<=day)
  const leads=inquiries.filter(i=>i.status==='pending')
  const person=people.get(id)
  const work=works.find(w=>w.id===id),reminder=reminders.find(r=>r.id===id)
  const tab=['cliente','ficha','consultas'].includes(view)?'clientes':view==='gasto'?'caja':view==='aviso'?'avisos':
    work&&!active(work)?'historial':['trabajo','nuevo','editar'].includes(view)?'':view
  const path=dest=>'#taller'+(dest?'/'+esc(dest):'')
  const link=(dest,text,style='btn secondary')=>`<a href="${path(dest)}" data-act="ir-piloto" class="${style}">${text}</a>`
  const btn=(op,row,label,style='btn secondary')=>`<button type="button" class="${style}" data-tw-op="${op}" data-tw-id="${esc(row.id)}">${label}</button>`
  const labelOf=row=>esc(row.client_name||people.get(row.client_id)?.name||'Cliente')
  const shortDay=d=>d===day?'Hoy':dateLabel(d)
  const empty=message=>`<p class="tw-empty">${message}</p>`
  const sections=[['','Agenda','clock'],['clientes','Clientes','user',leads.length],['historial','Historial','mechanic'],
    ['caja','Caja','fuel'],['avisos','Avisos','maintenance',outstanding.length],['tarjeta','Mi tarjeta','star']]
  const top=`<div class="tw-top"><div class="flex"><h1>Mi taller</h1><span class="tw-free">${icon('shield',17)} 0 % de comisión</span></div>
    <p>Trabajos propios · Usá solo datos ficticios en el piloto.</p></div>
    <div class="tw-nav" role="navigation" aria-label="Mi taller">${sections.map(([key,name,symbol,count])=>`<a href="${path(key)}" data-act="ir-piloto" ${tab===key?'aria-current="page"':''}>
      ${icon(symbol,18)}<span>${name}</span>${count?`<b>${count}</b>`:''}</a>`).join('')}</div>`
  const unavailable=()=>empty('No encontramos esta ficha en tu taller. '+link('','Ir a la agenda','link'))
  const actions=content=>`<div class="tw-actions">${content}</div>`
  const dateField=(value=day,label='Fecha')=>`<label>${label}<input type="date" name="date" min="2000-01-01" max="2099-12-31" required value="${esc(value)}"></label>`
  const dateFilter=()=>`<label class="tw-filter">Filtrar por día<input type="date" data-tw-day></label>`
  const titleField=(value,example)=>`<label>Detalle breve<input name="title" minlength="2" maxlength="100" required placeholder="${example}" value="${esc(value)}"></label>`
  const fee=(key,label,value,required=false)=>`<label>${label} ($)<input type="text" name="${key}" ${required?'required':''} maxlength="11" inputmode="decimal" placeholder="0,00" value="${value==null?'':amountText(value)}"></label>`
  const selectedClient=(item,owner)=>{
    if(item)return `<p>Cliente · <b>${labelOf(item)}</b></p>`
    return `<label>Cliente<select name="client_id" required><option value="">Elegí un cliente</option>
      ${[...clients].sort((a,b)=>a.name.localeCompare(b.name,'es')).map(c=>`<option value="${esc(c.id)}" ${owner===c.id?'selected':''}>${esc(c.name+(c.vehicle?' · '+c.vehicle:''))}</option>`).join('')}</select></label>`
  }
  const form=(action,row,title,fields,save,back)=>`<form autocomplete="off" class="card tw-form" data-pa-form data-tw-form="${action}" data-tw-id="${esc(row?.id)}">
    <h2>${title}</h2>${fields}<div role="alert" class="tw-error" hidden></div>
    ${actions(`<button class="btn">${save}</button>`+link(back,'Volver'))}</form>`
  const badge=status=>`<span class="tw-badge tw-${status}">${statuses[status]}</span>`
  const search=placeholder=>`<label class="tw-filter">Buscar<input data-tw-search type="search" placeholder="${placeholder}" autocomplete="off"></label>`
  const noMatch='<p data-tw-none role="status" class="tw-empty" hidden>Sin resultados. Revisá los filtros.</p>'
  const heading=(title,action='')=>`<div class="flex"><h2>${title}</h2>${action}</div>`
  const pair=(name,value)=>`<div class="tw-pair"><dt>${name}</dt><dd>${value}</dd></div>`
  const personRow=c=>`<a data-tw-item data-act="ir-piloto" class="tw-line" href="${path('ficha/'+c.id)}">
    <span class="tw-initial">${esc(Array.from(c.name)[0]?.toUpperCase())}</span><span class="tw-detail"><strong>${esc(c.name)}</strong>
    <small>${esc([c.vehicle,c.phone].filter(Boolean).join(' · ')||origins[c.origin])}</small></span>${icon('arrow',18)}</a>`
  const workRow=w=>`<a class="tw-line" data-tw-item data-day="${esc(w.date)}" data-status="${esc(w.status)}" href="${path('trabajo/'+w.id)}" data-act="ir-piloto">
    <span class="tw-detail"><small class="${active(w)&&w.date<day?'tw-late':''}">${shortDay(w.date)} · ${esc(w.time)} h</small>
      <strong>${esc(w.title)}</strong><span>${labelOf(w)}</span></span>
    <span class="tw-end">${badge(w.status)}<strong>${money(w.total_cents)}</strong></span></a>`
  const alertRow=r=>`<article class="tw-alert" data-tw-item>
    <div class="tw-line"><span class="tw-detail"><small class="${r.date<day&&!r.done?'tw-late':''}">${shortDay(r.date)}${r.done?' · Listo':r.date<day?' · Vencido':''}</small>
    <strong>${esc(r.title)}</strong><span>${labelOf(r)}</span></span>${btn('done',r,r.done?'Reabrir':'Listo','btn secondary')}</div>
    ${actions(link('aviso/'+r.id,'Editar','link')+btn('ics',r,'Calendario (.ics)','link')+link('ficha/'+r.client_id,'Ver cliente','link'))}</article>`
  const list=(rows,fn,message)=>rows.length?`<div class="tw-list">${rows.map(fn).join('')}</div>`:empty(message)
  const addClient=()=>link('cliente','+ Cliente','btn dark')
  const needClient=()=>`<div class="card tw-stack"><h2>Primero, agregá un cliente</h2><p>Después vas a poder agendar turnos, preparar presupuestos y registrar mantenimientos.</p>${addClient()}</div>`
  const inbox=()=>leads.length?link('consultas',`${icon('user',18)} Consultas por QR o tarjeta · ${leads.length} ${icon('arrow',18)}`,'tw-callout'):''
  function agenda(){
    const upcoming=jobs.filter(active)
    const metric=(dest,text,val)=>link(dest,`<small>${text}</small><strong>${val}</strong>`,'tw-stat')
    return `${inbox()}
    <div class="tw-summary">
      ${metric('','Turnos de hoy',upcoming.filter(w=>w.status==='scheduled'&&w.date===day).length)}
      ${metric('caja','Ingresos de hoy',money(saldoPropio(data,day).income))}
      ${metric('avisos','Avisos vencidos o de hoy',outstanding.length)}
    </div>
    ${actions((clients.length?link('nuevo','+ Trabajo','btn'):'')+addClient()+(clients.length?link('nuevo//quote','+ Presupuesto'):''))}
    ${!clients.length?empty('Agregá tu primer cliente para darle un turno o preparar un presupuesto. La agenda es privada y queda separada de los pedidos que recibís por DaleGo.'):`
      ${heading('Turnos y presupuestos')}
      ${upcoming.length?`<div class="tw-two">${dateFilter()}<label class="tw-filter">Mostrar<select data-tw-status><option value="">Todos</option>${options({scheduled:'Turnos',quote:'Presupuestos'})}</select></label></div>`:''}
      ${list(upcoming,workRow,'No hay turnos ni presupuestos pendientes.')}${noMatch}`}`
  }
  function clientView(){
    if(!person)return unavailable()
    const rows=jobs.filter(w=>w.client_id===id)
    return `<div class="card tw-stack">
      ${heading(esc(person.name),link('cliente/'+id,'Editar ficha','link'))}
      <p>${esc([origins[person.origin],person.vehicle,person.phone].filter(Boolean).join(' · '))}</p>
      ${person.notes?`<p class="prose">${esc(person.notes)}</p>`:''}
      ${actions(link('nuevo/'+id,'+ Trabajo','btn')+link('nuevo/'+id+'/quote','Presupuestar')+link('aviso//'+id,'+ Aviso'))}
    </div>
    <h3>Próximos mantenimientos</h3>${list(alerts.filter(r=>r.client_id===id&&!r.done),alertRow,'Sin recordatorios pendientes.')}
    <h3>Turnos y presupuestos</h3>${list(rows.filter(active),workRow,'Sin trabajos pendientes.')}
    <h3>Historial de reparaciones</h3>${list(rows.filter(w=>!active(w)).reverse(),workRow,'Todavía no hay trabajos cerrados.')}`
  }
  function clientForm(){
    if(id&&!person)return unavailable()
    return form('client',person,person?'Editar cliente':'Nuevo cliente',`
      <label>Nombre o alias de prueba<input name="name" required minlength="2" maxlength="80" placeholder="Ej. Cliente Azul" value="${esc(person?.name)}"></label>
      <div class="tw-two"><label>Teléfono ficticio (opcional)<input type="tel" name="phone" maxlength="32" value="${esc(person?.phone)}"></label>
      <label>Origen<select name="origin">${options(origins,person?.origin)}</select></label></div>
      <label>Vehículo (opcional)<input name="vehicle" maxlength="80" placeholder="Ej. Honda Wave 110" value="${esc(person?.vehicle)}"></label>
      <label>Notas privadas (opcional)<textarea rows="2" name="notes" maxlength="300">${esc(person?.notes)}</textarea></label>
      <small>Esta ficha queda en tu taller. No cambia comisiones de pedidos recibidos por DaleGo.</small>`,
      'Guardar cliente',person?'ficha/'+id:'clientes')
  }

  function workForm(){
    const current=view==='editar'?work:null
    if((view==='editar'&&(!current||!active(current)))||(view==='nuevo'&&id&&!person))return unavailable()
    if(!clients.length)return needClient()
    const stage=current?.status||(mode==='quote'?'quote':'scheduled')
    return form('work',current,current?'Editar trabajo':stage==='quote'?'Nuevo presupuesto':'Nuevo trabajo',`
      ${selectedClient(current,id)}
      ${titleField(current?.title,'Ej. Cambio de cubierta')}
      <label>Detalle del trabajo (opcional)<textarea name="detail" maxlength="500" rows="2">${esc(current?.detail)}</textarea></label>
      <div class="tw-two">${dateField(current?.date,'Fecha del trabajo')}<label>Hora de Tucumán<input type="time" name="time" value="${esc(current?.time||'09:00')}" required></label></div>
      <label>Estado<select name="status">${options({quote:'Presupuesto',scheduled:'Agendado',completed:'Finalizado'},stage)}</select></label>
      <fieldset class="tw-costs"><legend>Importes en pesos</legend><small>Sin puntos de miles. Ejemplo 12500,50.</small>
        <div class="tw-two">${Object.entries(amounts).map(([key,name])=>fee(key,name,current?.[key])).join('')}</div>
      </fieldset>
      <div class="tw-total">Total · Comisión $ 0 <output data-tw-total>${money(current?.total_cents||0)}</output></div>
      <small>Al finalizar, el total se anota como ingreso en la fecha del trabajo. Si todavía no conocés los importes, guardalo como agendado o presupuesto.</small>`,
      'Guardar trabajo',current?'trabajo/'+id:id?'ficha/'+id:'')
  }
  function workView(){
    if(!work)return unavailable()
    const w=work
    return `<article class="card tw-stack">
      <div class="flex">${badge(w.status)}<span>${dateLabel(w.date)} · ${esc(w.time)} h</span></div>
      <h2>${esc(w.title)}</h2>${link('ficha/'+w.client_id,labelOf(w),'link')}
      ${w.vehicle?`<p>${esc(w.vehicle)}</p>`:''}
      ${w.detail?`<p class="prose">${esc(w.detail)}</p>`:''}
      <dl>${Object.entries(amounts).map(([key,name])=>pair(name,money(w[key]))).join('')}${pair('Comisión DaleGo',money(0))}</dl>
      <div class="tw-total">Total <b>${money(w.total_cents)}</b></div>
      ${actions((active(w)?link('editar/'+id,'Editar','btn dark'):'')+(w.status!=='cancelled'?btn('pdf',w,'Presupuesto PDF'):'')+link('aviso//'+w.client_id,'+ Aviso'))}
      ${active(w)?actions((w.status==='quote'?btn('scheduled',w,'Agendar'):'')+btn('completed',w,'Finalizar','btn')+btn('cancelled',w,'Cancelar trabajo','link tw-late')):''}
      ${link(active(w)?'':'historial',active(w)?'Volver a la agenda':'Volver al historial','link')}
    </article>`
  }
  function cash(){
    const dateKey=/^20\d\d-\d\d-\d\d$/.test(id)&&Number.isFinite(Date.parse(id))?id:day
    const month=dateKey.slice(0,7)
    const report=(title,period)=>{
      const row=saldoPropio(data,period)
      return `<section class="card tw-stack">
        <h3>${title}</h3><dl>${pair(`Ingresos (${row.count})`,money(row.income))}${pair('Combustible',money(row.fuel))}${pair('Otros gastos',money(row.other))}</dl>
        <div class="tw-total">Saldo <strong>${money(row.balance)}</strong></div>
      </section>`
    }
    const spent=expenses.filter(g=>g.date.startsWith(month)).sort(byTime).reverse()
    const line=g=>`<div class="tw-line"><span class="tw-detail"><small>${shortDay(g.date)}</small><strong>${categories[g.category]}</strong>
      ${g.detail?`<span>${esc(g.detail)}</span>`:''}</span><strong>${money(g.amount_cents)}</strong></div>`
    return `${heading('Caja del taller',link('gasto/'+dateKey,'+ Gasto','btn dark'))}
      <label class="tw-filter">Día de consulta<input data-tw-date type="date" value="${dateKey}" min="2000-01-01" max="2099-12-31"></label>
      <div class="tw-reports">${report(shortDay(dateKey),dateKey)}${report(new Date(dateKey+'T12:00:00Z').toLocaleDateString('es-AR',{timeZone:zone,month:'long',year:'numeric'}),month)}</div>
      <small>Solo cuenta trabajos propios finalizados, por fecha del trabajo, menos los gastos que registraste. Sin cobros reales ni descuentos de DaleGo.</small>
      <h3>Gastos del mes</h3>${list(spent,line,'No cargaste gastos este mes.')}
      <h3>Ingresos del mes</h3>${list(jobs.filter(w=>w.status==='completed'&&w.date.startsWith(month)).reverse(),workRow,'Sin trabajos finalizados este mes.')}`
  }
  function inquiriesView(){
    const lead=i=>`<article class="card tw-stack"><small>${esc(date(i.created_at))}</small><h3>${esc(i.alias)}</h3><p class="prose">${esc(i.detail)}</p>
      ${i.status==='pending'?actions(btn('converted',i,'Agregar a clientes','btn')+btn('archived',i,'Archivar')):i.status==='converted'?link('ficha/'+i.client_id,'Ver cliente','link'):'<small>Archivada</small>'}</article>`
    return `${heading('Consultas por tarjeta',link('clientes','Ver clientes','link'))}
      <p>Cada consulta llega a tu taller. Al agregarla se crea una ficha privada sin comisión.</p>
      ${leads.map(lead).join('')||empty('No hay consultas pendientes.')}
      <details><summary>Consultas anteriores</summary>${inquiries.filter(i=>i.status!=='pending').map(lead).join('')||empty('Todavía no hay consultas anteriores.')}</details>`
  }
  function section(){
    switch(view){
      case '':return agenda()
      case 'cliente':return clientForm()
      case 'ficha':return clientView()
      case 'clientes':return `${heading('Clientes propios',addClient())}${leads.length?inbox():link('consultas','Consultas de mi tarjeta','link')}
        ${clients.length?search('Nombre, vehículo o teléfono'):''}${list([...clients].sort((a,b)=>a.name.localeCompare(b.name,'es')),personRow,'Tu agenda de clientes está vacía.')}${noMatch}`
      case 'consultas':return inquiriesView()
      case 'nuevo':case 'editar':return workForm()
      case 'trabajo':return workView()
      case 'historial':return `<h2>Historial de reparaciones</h2>
        <div class="tw-two">${search('Cliente o trabajo')}${dateFilter()}</div>
        ${list(jobs.filter(w=>!active(w)).reverse(),workRow,'Los trabajos cerrados van a aparecer acá.')}${noMatch}`
      case 'caja':return cash()
      case 'gasto':return form('expense',null,'Nuevo gasto',`${dateField(/^20\d\d-\d\d-\d\d$/.test(id)?id:day)}
        <div class="tw-two"><label>Rubro<select name="category">${options(categories)}</select></label>${fee('amount_cents','Importe',null,true)}</div>
        <label>Detalle (opcional)<input name="detail" maxlength="180" placeholder="Ej. Nafta de la moto"></label>
        <small>Importe en pesos, sin separador de miles. Una vez registrado, el gasto queda fijo.</small>`,'Guardar gasto','caja')
      case 'aviso':return !clients.length?needClient():id&&!reminder?unavailable():form('reminder',reminder,reminder?'Editar aviso':'Nuevo aviso',
        selectedClient(reminder,mode)+titleField(reminder?.title,'Ej. Próximo cambio de aceite')+dateField(reminder?.date,'Programar para'),
        'Guardar aviso','avisos')
      case 'avisos':return `${heading('Mantenimientos',link('aviso','+ Aviso','btn dark'))}
        <p>Revisá tus avisos acá o importá el título y la fecha en tu calendario. Los cambios posteriores quedan en la app. No se envían mensajes.</p>
        ${list(alerts.filter(r=>!r.done),alertRow,'Sin avisos pendientes.')}
        <details><summary>Resueltos</summary>${list(alerts.filter(r=>r.done).reverse(),alertRow,'No hay avisos resueltos.')}</details>`
      case 'tarjeta':return '<div data-tw-card></div>'
      default:return unavailable()
    }
  }
  return `<section class="tw">${top}${section()}</section>`
}

function conectarTaller(root,data,ctx){
  const {api,toast,go,refresh,money,pdf,ruta}=ctx
  const find=selector=>root.querySelector(selector)
  root.innerHTML=vistaTaller(data,ctx)
  if(find('[data-tw-card]'))return conectarTarjeta(find('[data-tw-card]'),data,ctx)
  const attempt=reintentoPropio()
  const get=(key,id)=>data[key].find(row=>row.id===id)
  const total=body=>Object.keys(amounts).reduce((sum,key)=>sum+BigInt(body[key]),0n)
  const form=find('[data-tw-form]')
  function filter(){
    const day=find('[data-tw-day]')?.value
    const status=find('[data-tw-status]')?.value
    const search=normalized(find('[data-tw-search]')?.value||'')
    let visible=0
    const items=root.querySelectorAll('[data-tw-item]')
    for(const el of items){
      el.hidden=!!((day&&el.dataset.day!==day)||(status&&el.dataset.status!==status)||(search&&!normalized(el.textContent).includes(search)))
      if(!el.hidden)visible++
    }
    const none=find('[data-tw-none]')
    if(none)none.hidden=!items.length||!!visible
  }
  function read(){
    const action=form.dataset.twForm
    const current={client:'clients',work:'works',reminder:'reminders'}[action]
    return payloadPropio(action,Object.fromEntries(new FormData(form)),current&&get(current,form.dataset.twId))
  }
  root.addEventListener('input',e=>{
    if(e.target.matches('[data-tw-day],[data-tw-status],[data-tw-search]'))filter()
    else if(e.target.name?.endsWith('_cents')&&find('[data-tw-total]')){
      const out=find('[data-tw-total]')
      try{out.value=money(total(read()))}catch{out.value='Revisá los importes'}
    }
  })
  root.addEventListener('change',e=>{
    if(e.target.matches('[data-tw-date]')&&e.target.value&&e.target.validity.valid)go('taller/caja/'+e.target.value)
    if(e.target.matches('[data-tw-day],[data-tw-status]'))filter()
  })
  async function save(body){
    if(body.status==='completed'){
      const w=body.date?body:get('works',body.id)
      const value=body.date?total(body):w.total_cents
      if(!confirm(`¿Finalizar y registrar ${money(value)} el ${dateLabel(w.date)}? El trabajo quedará cerrado, sin comisión y sin cobro real.`))return
    }
    if(body.status==='cancelled'&&!confirm('¿Cancelar definitivamente este trabajo? No se sumará a los ingresos.'))return
    if(body.status==='archived'&&!confirm('¿Archivar esta consulta sin agregar un cliente?'))return
    if(body.action==='expense'&&!confirm(`¿Registrar un gasto de ${money(body.amount_cents)} el ${dateLabel(body.date)}? No se podrá editar.`))return
    const {saved_id}=await api('/api/taller',attempt(body))
    if(!root.isConnected||location.hash!=='#'+ruta)return
    if(form)delete form.dataset.dirty
    const dest=body.action==='client'||body.status==='converted'?'ficha/'+saved_id:
      body.action==='work'?'trabajo/'+saved_id:body.action==='expense'?'caja/'+body.date:
        body.action==='inquiry'?'consultas':ruta.startsWith('taller/ficha/')?ruta.slice(7):'avisos'
    toast('Guardado en Mi taller.')
    await go('taller/'+dest)
  }
  let busy=false
  async function run(button,fn){
    if(busy)return
    busy=true
    if(button)button.disabled=true
    const message=find('.tw-error')
    if(message)message.hidden=true
    try{await fn()}catch(error){
      if(!root.isConnected)return
      if(message){message.hidden=false;message.textContent=error.message}
      toast(error.message)
      if(error.status===409&&confirm(error.message+' ¿Volver a cargar? Se perderán los cambios sin guardar.'))await refresh()
    }finally{
      if(button)button.disabled=false
      busy=false
    }
  }
  form?.addEventListener('submit',e=>{
    e.preventDefault()
    e.stopPropagation()
    void run(form.querySelector('button'),()=>save(read()))
  })
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-tw-op]')
    if(!button)return
    const {twOp:op,twId:id}=button.dataset
    void run(button,async()=>{
      if(op==='ics'){
        const text=calendarioPropio(get('reminders',id))
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([text],{type:'text/calendar;charset=utf-8'}))
        a.download='DaleGo-mantenimiento.ics'
        document.body.append(a)
        a.click();a.remove()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }else if(op==='pdf'){
        const w=get('works',id)
        await pdf(w,get('clients',w.client_id))
      }else if(op==='done'){
        const r=get('reminders',id)
        await save({action:'reminder',...identity(r),done:!r.done})
      }else if(['converted','archived'].includes(op)){
        await save({action:'inquiry',...identity(get('inquiries',id)),status:op})
      }else if(['scheduled','completed','cancelled'].includes(op)){
        await save({action:'work',...identity(get('works',id)),status:op})
      }
    })
  })
}

export {conectarTaller,vistaTaller,saldoPropio,payloadPropio,reintentoPropio,calendarioPropio}
