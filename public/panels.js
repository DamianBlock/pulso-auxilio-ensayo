// Paneles privados. La autorización y todos los importes definitivos los verifica la API.
import {activarDocumentos,estadoDocumentos,leerDocumentos,revisarFotos,solicitudDocumentos} from './identidad.js'
import {icon as serviceIcon} from './icons.js'
const icons = {
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  empty: 'M3 12l4-8h10l4 8v7H3ZM3 12h6l2 3h2l2-3h6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  gps: 'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 2v4m0 12v4M2 12h4m12 0h4M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  refresh: 'M3 4v6h6M3 10a9 9 0 1 1 1 7',
  power: 'M12 2v9m-5-6a9 9 0 1 0 10 0',
}
const icon = key => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const tag = (label, tone='') => `<span class="pa-tag ${tone}">${esc(label)}</span>`
const link = (hash, label, tone='pa-ghost') => `<a class="pa-action ${tone}" href="#${esc(hash)}">${esc(label)}${icon('arrow')}</a>`
const submit = (label, tone='', context='') => `<button type="submit" class="pa-action ${tone}"${context ? ' aria-label="'+esc(label+' · '+context)+'"' : ''}>${esc(label)}</button>`
const action = (name, label, glyph, tone='pa-ghost') =>
  `<button type="button" class="pa-action ${tone}" data-pa-action="${name}">${glyph ? icon(glyph) : ''}${esc(label)}</button>`
const empty = (title, hint='') => `<div class="pa-empty">${icon('empty')}<h3>${esc(title)}</h3>${hint ? `<p>${esc(hint)}</p>` : ''}</div>`
const heading = (title, text='', side='') => `<div class="pa-flex">
  <div class="pa-stack"><h1>${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}</div>${side}</div>`
const box = (title, content, aside='') => `<section class="pa-box"><div class="pa-flex"><h2>${esc(title)}</h2>${aside}</div>${content}</section>`
const stat = (name, value, emphasis=false) => `<dl class="pa-stat${emphasis ? ' pa-dark' : ''}"><dt>${esc(name)}</dt><dd>${esc(value)}</dd></dl>`
const form = (kind, content, id='') => `<form data-pa-form="${kind}" data-pa-id="${esc(id)}" class="pa-form">${content}</form>`
const field = (label, name, value='', attr='', hint='') => `<label class="pa-field">${esc(label)}
  <input name="${name}" value="${esc(value)}" ${attr}>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`
const area = (label, name, min, max, value='') => `<label class="pa-field">${esc(label)}
  <textarea name="${name}" rows="3" ${min ? `required minlength="${min}"` : ''} maxlength="${max}">${esc(value)}</textarea></label>`
const check = (label, name, on, value='1',disabled=false) => `<label class="pa-check"><input type="checkbox" name="${name}" value="${esc(value)}" ${disabled?'disabled':on?'checked':''}>${esc(label)}</label>`
const select = (label, name, items, selected) => `<label class="pa-field">${esc(label)}<select name="${name}" required>
  <option value="">Seleccioná una opción</option>${items.map(([id,text]) =>
    `<option value="${esc(id)}" ${selected === id ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`
const refresh = () => action('refresh','Actualizar','refresh')
const zoneName = (ctx,id) => ctx.state.zones.find(z => z.id === id)?.name ?? 'Zona inactiva'
const moneyField = (label,name,value='') => field(label,name,value,'inputmode="decimal" maxlength="24" placeholder="0,00"')
const vehicleName = (ctx,type) => ctx.state.vehicle_types?.[type] ?? 'Tipo sin informar'
const transportName = (ctx,p) => ctx.state.transports?.[p?.transport] ?? 'Sin informar'
// La portada y la ficha presentan la misma selección y respetan el catálogo de la API.
export function serviceGroups(catalog) {
  const groups = [
    ['aid','Auxilio',['tire','battery','fuel','tow']],
    ['shop','Taller',['mechanic','electrical','scan','locksmith']],
    ['care','Cuidado',['maintenance','parts','wash','accessories']]
  ]
  const known = new Set(groups.flatMap(([, ,keys])=>keys))
  groups.push(['other','Otros',Object.keys(catalog).filter(k=>!known.has(k))])
  return groups.map(([id,label,keys])=>({
    id,label,keys:keys.filter(k=>Object.hasOwn(catalog,k))
  })).filter(group=>group.keys.length)
}
function profileSummary(ctx,p) {
  const types = (p.vehicle_types ?? []).map(key=>vehicleName(ctx,key)).join(' y ')
  return `<p>Vehículos atendidos · ${esc(types || 'Sin informar')}<br>Medio de llegada · ${esc(transportName(ctx,p))}</p>`
}

// Convierte pesos o porcentajes a centavos o puntos básicos, sin aritmética decimal binaria.
function hundredths(value,allowGrouping=true) {
  const raw = String(value ?? '').trim()
  if (!raw) return 0
  const grouped = allowGrouping && /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw)
  if ((!grouped && !/^\d+(?:[.,]\d{1,2})?$/.test(raw)) || raw.length > 24)
    throw Error(allowGrouping ? 'Ingresá un valor positivo o cero, con hasta dos decimales. Por ejemplo, 12.500,50.' : 'Usá hasta dos decimales para el porcentaje.')
  const ungrouped = grouped ? raw.replaceAll('.', '') : raw
  const [whole, decimals=''] = ungrouped.split(/[.,]/)
  const n = BigInt(whole + decimals.padEnd(2,'0'))
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('El importe supera el máximo admitido.')
  return Number(n)
}
function decimal(value) {
  const digits = String(value ?? 0).padStart(3,'0')
  return digits.slice(0,-2) + ',' + digits.slice(-2)
}
const quoteItems = { travel:'Desplazamiento', labor:'Mano de obra', extra:'Otros servicios', materials:'Materiales', parts:'Repuestos', other:'Otros conceptos' }
function amounts(data) {
  return Object.fromEntries(Object.keys(quoteItems).map(key => [key,hundredths(data.get(key))]))
}
export function estimate(ctx, q, personal) {
  const s = ctx.state.settings
  const promo = Date.parse(s.promo_until) > Date.now()
  const base = BigInt(q.travel) + BigInt(q.labor) + BigInt(q.extra)
  const total = base + BigInt(q.materials) + BigInt(q.parts) + BigInt(q.other)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('El total supera el máximo admitido.')
  const bps = !s.commission_enabled || personal || promo ? 0 : s.commission_bps
  const commission = (base * BigInt(bps) + 5000n) / 10000n
  const row = (key, value) => `<div><dt>${esc(key)}</dt><dd>${esc(ctx.money(Number(value)))}</dd></div>`
  const reason = personal ? 'Pedido por canal personal acreditado.' : !s.commission_enabled ? 'Comisión suspendida.' : promo ? 'Promoción vigente.' : ''
  return `<dl class="pa-tally">${row(ctx.state.pilot?'Total que paga el cliente':'Total al conductor',total)}${row('Base comisionable',base)}
    ${row('Comisión estimada ('+decimal(bps)+' %)',commission)}${row('Después de la comisión',total-commission)}</dl>
    <p>${reason} Rigen las condiciones del momento en que acepten tu oferta. La comisión no se suma al precio.</p>`
}
let current
const quoteHelp = {
  tow:'Separá el acercamiento del remolque. Aclará los kilómetros incluidos y si hay adicionales.',
  maintenance:'Separá la mano de obra de los materiales y repuestos. Aclará qué incluye el service.',
  locksmith:'Aclarale al cliente qué incluye el trabajo y si cotizás una llave nueva.',
  fuel:'Cargá el combustible en Materiales. Detallá el tipo y la cantidad en litros.',
  parts:'Cargá el valor de las piezas en Repuestos y el traslado en Desplazamiento.',
  electrical:'Detallá qué vas a revisar y separá la mano de obra de los repuestos.',
  scan:'Indicá si incluís la lectura de fallas, el informe o una revisión adicional.',
  wash:'Indicá qué zonas incluye el lavado y si necesitás agua o electricidad en el lugar.',
  accessories:'Separá la instalación del valor de los accesorios que lleves.'
}
function pilotQuote(ctx,job,personal) {
  const mainItems=['travel','labor']
  if(job.service==='fuel')mainItems.push('materials')
  if(job.service==='parts')mainItems.push('parts')
  const additional=Object.keys(quoteItems).filter(key=>!mainItems.includes(key))
  const entry=key=>{
    const label=key==='labor'&&job.service==='tow'?'Remolque':key==='materials'&&job.service==='fuel'?'Combustible':quoteItems[key]
    return moneyField(label+' ($)',key)
  }
  const type=vehicleName(ctx,job.vehicle_type)
  const transport=transportName(ctx,ctx.state.profile)
  const hint=job.service==='fuel'?'Detallá el tipo y la cantidad de litros.':quoteHelp[job.service]
  return `<section class="pa pa-box dg-cotizar">
    <div class="pa-flex"><h2>Tu presupuesto</h2>${tag('Pesos argentinos')}</div>
    ${form('quote',`
      <dl class="dg-cotizar-ruta">
        <div><dt>Vehículo a atender</dt><dd>${esc(type)}</dd></div>
        <div><dt>Llegás en</dt><dd>${esc(transport)}</dd></div>
      </dl>
      <div class="dg-cotizar-importes">${mainItems.map(entry).join('')}</div>
      ${field('Llegada estimada (minutos)','eta_min','','type="number" inputmode="numeric" min="1" max="1440" step="1" required placeholder="Ej. 25"')}
      <details class="dg-cotizar-mas">
        <summary>Agregar otros importes</summary>
        <div class="dg-cotizar-importes">${additional.map(entry).join('')}</div>
      </details>
      <label class="pa-field">Aclaraciones
        <textarea name="note" rows="2" maxlength="800" placeholder="¿Qué incluye el presupuesto?"></textarea>
        <small>${hint?esc(hint)+' ':''}Si agregás otros servicios u otros conceptos, detallalos acá.</small>
      </label>
      <div class="pa-box pa-dark" data-pa-estimate="${Number(personal)}" role="status" aria-live="polite" aria-atomic="true">
        ${estimate(ctx,amounts(new FormData()),personal)}
      </div>
      ${submit('Enviar presupuesto','pa-primary')}
      <small>Simulación del piloto. No se cobra dinero.</small>`,job.id)}
  </section>`
}
export function quoteForm(ctx,job) {
  current = ctx
  const personal = !!job.personal_provider_id
  if(ctx.state.pilot)return pilotQuote(ctx,job,personal)
  return `<section class="pa pa-box"><div class="pa-flex"><h2>Prepará tu presupuesto</h2>${tag('Pesos argentinos')}</div>
    ${form('quote', `<p class="pa-note">Vehículo del cliente · ${esc(vehicleName(ctx,job.vehicle_type))}<br>Tu medio de llegada · ${esc(transportName(ctx,ctx.state.profile))}</p>
      <p>${esc(quoteHelp[job.service] || 'Usá el detalle para explicar cada concepto.')} Si un ítem no corresponde, dejalo vacío.</p>
      <div class="pa-grid">${Object.entries(quoteItems).map(([key,text]) => moneyField(text+' ($)',key)).join('')}</div>
      ${field('Demora hasta llegar (minutos)','eta_min','','type="number" min="1" max="1440" step="1" required placeholder="Ej. 25"')}
      ${area('Aclaraciones y detalle de otros conceptos','note',0,800)}
      <div class="pa-box pa-dark" data-pa-estimate="${Number(personal)}" role="status" aria-live="polite" aria-atomic="true">
        ${estimate(ctx,amounts(new FormData()),personal)}</div>
      ${submit('Enviar presupuesto')}`, job.id)}</section>`
}

const inProgress = j => !['completed','cancelled','open'].includes(j.status)
function jobRow(ctx,j) {
  const pendingOffer = j.status === 'open' && !j.quoted && ctx.state.user.role === 'provider'
  return `<article class="pa-flex pa-row">
    <div class="pa-stack">
      <div class="pa-line"><h3>${esc(ctx.state.services[j.service] ?? j.service)}</h3>
        ${tag(vehicleName(ctx,j.vehicle_type))}
        ${j.quoted && j.status === 'open' ? tag('Ya cotizaste','pa-ok') : ctx.status(j.status)}
        ${j.personal_provider_id ? tag('Canal personal') : ''}</div>
      <p>${esc(j.vehicle)} · ${esc(j.description)}</p>
      <small class="pa-line">${icon('pin')}${esc(j.zone_name)}
        ${j.distance_km != null ? ' · '+(j.distance_km < 1 ? 'Menos de 1 km' : esc(j.distance_km)+' km aprox.') : ''}
        ${j.service==='tow'&&j.tow_km!=null?' · Remolque ≈ '+esc(j.tow_km)+' km':''}
        ${icon('clock')}${esc(ctx.date(j.created_at))}</small>
    </div>${link('job/'+j.id, pendingOffer ? 'Cotizar' : 'Ver pedido', pendingOffer ? 'pa-primary':'pa-ghost')}</article>`
}
function jobTile(ctx,j) {
  const open = j.status === 'open'
  const distance = j.distance_km == null ? '' : j.distance_km < 1 ? 'Menos de 1 km' :
    Number(j.distance_km).toLocaleString('es-AR')+' km aprox.'
  const vehicle = vehicleName(ctx,j.vehicle_type)
  const label = !open ? 'Seguir trabajo' : j.quoted ? 'Ver mi propuesta' : 'Cotizar pedido'
  return `<article class="pa-box pa-job-card">
    <div class="pa-line"><span class="pa-service-icon">${serviceIcon(j.service)}</span>
      <h3>${esc(ctx.state.services[j.service] ?? j.service)}</h3>
      ${open ? j.quoted ? tag('Ya cotizaste','pa-ok') : '' : ctx.status(j.status)}
      ${j.personal_provider_id ? tag('Canal personal') : ''}</div>
    <div class="pa-line">${icon('pin')}<strong>${esc(j.zone_name)}</strong>${distance ? tag(distance,'pa-ok') : ''}</div>
    ${j.service==='tow'&&j.tow_km!=null ? `<small>Recorrido de remolque · ${esc(j.tow_km)} km aprox.</small>` : ''}
    <dl class="pa-job-facts">
      <div><dt>Vehículo a atender</dt><dd>${esc(vehicle)} · ${esc(j.vehicle)}</dd></div>
      <div><dt>Llegás en</dt><dd>${esc(transportName(ctx,ctx.state.profile))}</dd></div>
    </dl>
    <p>${esc(j.description)}</p>
    <small class="pa-line">${icon('clock')}${esc(ctx.date(j.created_at))}</small>
    ${link('job/'+j.id,label,open && j.quoted ? 'pa-ghost' : 'pa-primary')}</article>`
}
function pilotBoard(ctx,availability,canReceive,active,open,history) {
  const p = ctx.state.profile
  const tiles = (label,jobs) => jobs.length ? `<section class="pa-job-group"><h2>${label} · ${jobs.length}</h2>
    <div class="pa-job-grid">${jobs.map(j => jobTile(ctx,j)).join('')}</div></section>` : ''
  const sorted = open.filter(j=>!j.quoted)
    .sort((a,b)=>(a.distance_km??Infinity)-(b.distance_km??Infinity))
  const queue = canReceive && p.available ? tiles('Pedidos cercanos',sorted) +
    tiles('Presupuestos enviados',open.filter(j=>j.quoted)) +
    (!open.length ? empty('Sin pedidos nuevos','Te mostramos los pedidos que coincidan con tu zona y tus servicios.') : '') : ''
  const status = canReceive ? `<section class="pa-box pa-dark pa-shift">
    <div class="pa-flex"><h2>${p.available?'Disponible':'Pedidos en pausa'}</h2>
      ${action('availability',p.available?'Pausar pedidos':'Activar pedidos','power',p.available?'pa-ghost':'pa-primary')}</div>
    <p class="pa-line">${icon('pin')}${esc(zoneName(ctx,p.zone_id))} · ${esc(p.radius_km)} km de radio · ${esc(transportName(ctx,p))}</p>
    ${!p.available ? '<small>Podés seguir con tus trabajos asignados.</small>' : ''}
    <a href="#profile">Ver ficha y cobertura</a>
  </section>` : availability
  return `<div class="pa-dashboard-title"><h1>Mis pedidos</h1>${refresh()}</div>` +
    tiles('En curso',active) + status +
    `<a class="pa-box pa-own-work" href="#taller"><span><strong>Mi taller</strong><small>Clientes, turnos y presupuestos propios · 0% de comisión</small></span>${icon('arrow')}</a>` + queue +
    `<div class="pa-grid">
      ${link('account','Ganancias y comisiones','pa-ghost pa-income-link')}
      ${link('history',p?.approved ? 'Historial · '+history.length : 'Historial')}
    </div>`
}
function providerJobs(ctx) {
  const {profile:p} = ctx.state
  const open = ctx.jobs.filter(j => j.status === 'open')
  const active = ctx.jobs.filter(inProgress)
  const history = ctx.jobs.filter(j => ['completed','cancelled'].includes(j.status))
  let availability = ''
  if (!p) availability = box('Completá tu ficha',`<p>Podés ir en moto a hacer service de autos o motos. Indicá cómo te trasladás, qué vehículos atendés y tu zona. DaleGo revisará tu ficha antes de habilitar los pedidos.</p>`, link('profile','Crear ficha','pa-primary'))
  else if (p.documentation&&!p.documentation.valid) availability = box('Actualizá tu documentación', estadoDocumentos(p,ctx.state.pilot), link('profile','Ver ficha'))
  else if (p.documentation?.cleared===false) availability = box('Renová tu documentación','<p>Los pedidos nuevos están en pausa. Podés terminar los trabajos asignados.</p>',link('documentacion','Ver documentos'))
  else if (!p.approved) availability = box('Ficha sin habilitar', '<p>Tu ficha necesita la aprobación de DaleGo para recibir pedidos.</p>', link('profile','Ver ficha'))
  else if (!ctx.state.zones.some(z=>z.id===p.zone_id)) availability = box('Zona inactiva','<p>Elegí una localidad con cobertura para volver a recibir pedidos.</p>',link('profile','Cambiar zona'))
  else if (!ctx.state.pilot) availability = `<section class="pa-box pa-dark pa-flex"><div class="pa-stack"><h2>${p.available ? 'Estás disponible' : 'Pedidos en pausa'}</h2>
      <p>${esc(zoneName(ctx,p.zone_id))} · Radio de ${esc(p.radius_km)} km · ${esc(p.schedule)}</p>
      ${profileSummary(ctx,p)}
      <small>${p.available ? 'Al pausar dejás de recibir pedidos nuevos.' : 'Podés seguir con tus trabajos asignados.'}</small></div>
      ${action('availability',p.available ? 'Pausar pedidos':'Activar pedidos','power',p.available?'pa-ghost':'pa-primary')}</section>`
  if (ctx.state.pilot) return pilotBoard(ctx,availability,!availability,active,open,history)
  return heading('Mis pedidos','Elegí los trabajos que podés atender.',refresh()) + availability +
    (active.length ? box('En curso',active.map(j => jobRow(ctx,j)).join('')) : '') +
    (p?.approved && p.documentation?.valid!==false && p.documentation?.cleared!==false && p.available && ctx.state.zones.some(z=>z.id===p.zone_id) ? box('Pedidos cercanos',open.map(j => jobRow(ctx,j)).join('') ||
      empty('Sin pedidos nuevos','Cuando haya un pedido en tu radio y especialidad aparecerá acá.')) : '') +
    (history.length ? box('Historial',history.map(j => jobRow(ctx,j)).join('')) : '')
}

function profile(ctx) {
  const {state:{profile:p,zones,services,vehicle_types,transports}} = ctx
  const options = Object.entries(transports).filter(([id])=>id!=='unspecified'||p?.transport===id)
  const onMoto = p?.transport==='moto'
  const active = zones.filter(z => z.active)
  const selected = active.find(z => z.id === p?.zone_id)
  const point = selected ? p : null
  const save = !active.length ? empty('No hay localidades habilitadas','Volvé a revisar cuando se habilite la cobertura.') :
    form('profile', `${p?.approved ? '<p class="pa-note">Si cambiás la localidad, los servicios, los vehículos que atendés o cómo te trasladás, DaleGo tendrá que habilitar tu ficha nuevamente. Finalizá los trabajos en curso antes de hacerlo.</p>':''}
      ${ctx.state.pilot&&p?'<small>Ampliar el radio o renovar documentos también requiere revisión. Los presupuestos anteriores sin contratar pierden vigencia cuando cambiás la ficha y se requiere otra aprobación.</small>':''}
      <div class="pa-grid">
        <fieldset><legend>¿Qué vehículos atendés?</legend><div class="pa-vehicles">
          ${Object.entries(vehicle_types).map(([id,name]) => check(name,'vehicle_types',p?.vehicle_types.includes(id),id)).join('')}
        </div><small>Podés elegir ambos.</small></fieldset>
        <div class="pa-stack">${select('¿Cómo llegás al lugar?','transport',options,p?.transport)}
          <small>Por ejemplo, podés llegar en moto para hacerle el service a un auto.</small></div>
      </div>
      ${solicitudDocumentos(p,ctx.state.trial,ctx.state.pilot||ctx.state.verification?.simulation,!!ctx.state.verification)}
      ${ctx.state.verification?'<p>Después de guardar esta ficha, completá <a class="link" href="#documentacion">Documentación</a> para que Gestión pueda habilitarte.</p>':''}
      <fieldset><legend>Servicios que ofrecés</legend>
        <small>Elegí al menos uno. Podés combinar servicios de distintos grupos.</small>
        ${serviceGroups(services).map(({id,label,keys})=>`<fieldset class="pa-service-group">
          <legend>${esc(label)}</legend><div class="pa-service-list">
          ${keys.map(key=>check(services[key],'services',p?.services.includes(key),key,onMoto&&key==='tow')).join('')}</div>
          ${id==='aid'?`<small data-pa-tow role="status" ${onMoto?'':'hidden'}>Al elegir moto como medio de llegada, se desactiva la opción de grúa y remolque.</small>`:''}
        </fieldset>`).join('')}
      </fieldset>
      <div class="pa-grid">${select('Localidad de base','zone_id',active.map(z => [z.id,z.name]),selected?.id)}
      ${field('Radio de atención (km)','radius_km', p?.radius_km ?? '', 'type="number" min="1" max="500" step="any" required placeholder="Ej. 15"')}</div>
      <div class="pa-stack pa-note"><div class="pa-flex">
        <div class="pa-stack"><strong>Punto de partida</strong>
          <p data-pa-point role="status">${point ? 'Se conserva tu punto guardado.' : 'Se usará el centro de la localidad que elijas.'}</p></div>
        <div class="pa-line">${ctx.state.trial?'':action('gps','Usar mi ubicación','gps')}${action('center','Usar centro','pin')}</div></div>
        <input type="hidden" name="lat" value="${esc(point?.lat)}"><input type="hidden" name="lon" value="${esc(point?.lon)}">
        <small>Usamos este punto para buscar pedidos dentro de tu radio. Al cambiar de localidad se toma su centro.</small></div>
      ${field('Días y horarios','schedule',p?.schedule,'required minlength="2" maxlength="160" placeholder="Ej. Lunes a viernes de 8 a 18"','Son informativos. Podés activar y pausar la recepción de pedidos desde Mis pedidos.')}
      ${area('Presentación y herramientas disponibles','bio',0,400,p?.bio)}
      ${check('Quiero recibir pedidos cuando mi ficha esté habilitada','available',p?.available??ctx.state.pilot)}
      ${submit('Guardar ficha')}`)
  const enabled=p?.approved&&p.documentation?.valid!==false&&p.documentation?.cleared!==false
  return heading('Mi ficha','Vos definís tu zona, tu horario y tus servicios.',p ? tag(enabled ? 'Habilitada' : 'Sin habilitar',enabled ? 'pa-ok' : 'pa-notice') : '') +
    box('Cobertura y disponibilidad',save)
}

function ledgerRows(ctx,ledger) {
  const canInspect = ctx.state.user.role==='admin' || ctx.state.profile?.approved
  return ledger.map(row => `<article class="pa-row pa-flex"><div class="pa-stack">
    <div class="pa-line">${row.kind==='payment' ? tag('Pago acreditado','pa-ok') : tag('Comisión')}
    ${row.provider_name ? `<strong>${esc(row.provider_name)}</strong>` : ''}
    ${row.job_id && canInspect ? `<a href="#job/${esc(row.job_id)}">Ver pedido</a>` : ''}</div>
    <p>${esc(row.note)}</p><small>${esc(ctx.date(row.created_at))}</small></div>
    <strong>${esc(ctx.money(row.amount))}</strong></article>`).join('') || empty('Sin movimientos','Los cargos se registran al finalizar cada trabajo.')
}
function personalRow(ctx,x,admin) {
  return `<article class="pa-row pa-flex"><div class="pa-stack"><h3>${esc(x.driver_name)}</h3>
    ${admin ? `<p>Prestador · ${esc(x.provider_name)}</p>` : ''}
    <p>${esc(x.evidence)}</p><small>${esc(ctx.date(x.created_at))}</small></div>
    <div class="pa-line">${tag(x.approved ? 'Acreditado':'Sin acreditar',x.approved ? 'pa-ok':'pa-notice')}
      ${admin ? approval('exemption',x) : ''}</div></article>`
}
// Usamos la fecha de cierre del cargo, no la de creación de la solicitud.
// La fecha civil en Tucumán se convierte en un día UTC para operar con semanas
// sin depender de la zona horaria del celular.
const tucuman = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'})
const civilDay = stamp => new Date(tucuman.format(new Date(stamp))+'T00:00:00.000Z')
export function ingresosPiloto(ledger,now=Date.now()) {
  const today = civilDay(now)
  const monday = new Date(today)
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay()+6)%7)
  const totals = () => ({count:0,total:0n,commission:0n,after:0n})
  const day = totals(),week = totals()
  for (const entry of ledger) {
    if (entry.kind !== 'charge') continue
    const date = civilDay(entry.created_at)
    if (date < monday || date > today) continue
    // Una respuesta de una versión previa no debe convertirse en ingresos cero.
    if (!Number.isSafeInteger(entry.total) || !Number.isSafeInteger(entry.amount) ||
        entry.amount<0 || entry.total<entry.amount) return null
    const total = BigInt(entry.total), commission = BigInt(entry.amount)
    for (const period of date.getTime()===today.getTime() ? [day,week] : [week]) {
      period.count++
      period.total += total
      period.commission += commission
      period.after += total - commission
    }
  }
  return {day,week}
}
function earnings(ctx,ledger) {
  const data = ingresosPiloto(ledger)
  if (!data) return '<p class="pa-note">No se pudo calcular el resumen de ingresos. Actualizá la cuenta.</p>'
  const period = (label,row) => `<section class="pa-box pa-income">
    <div class="pa-flex"><h2>${label}</h2>${tag(row.count+' '+(row.count===1?'trabajo':'trabajos'))}</div>
    <dl><div><dt>Total de trabajos</dt><dd>${esc(ctx.money(row.total))}</dd></div>
      <div><dt>Comisiones</dt><dd>${esc(ctx.money(row.commission))}</dd></div>
      <div><dt>Después de comisión</dt><dd>${esc(ctx.money(row.after))}</dd></div></dl>
  </section>`
  return `<div class="pa-grid">${period('Hoy',data.day)}${period('Esta semana',data.week)}</div>
    <small>Trabajos finalizados en horario de Tucumán. La semana empieza el lunes e incluye hoy.
    El total incluye repuestos y materiales. Solo descontamos la comisión, sin verificar cobros ni otros gastos.</small>`
}
function account(ctx,data) {
  const title = ctx.state.pilot
    ? heading('Ganancias y comisiones','Las ganancias son simuladas. Te mostramos cuánto queda después de la comisión. No pagues ni cobres dinero real.',refresh())
    : heading('Cuenta corriente','Los pagos de los conductores se acuerdan directamente con vos.',refresh())
  if (ctx.state.pilot && (!Array.isArray(data?.ledger) || !Array.isArray(data.exemptions) || !Number.isSafeInteger(data.balance)))
    return title + empty('No pudimos cargar tu cuenta','Tocá Actualizar para volver a intentarlo.')
  const terms = data.subscription ? box('Condiciones de tu alta',`
    <p>Te registraste el ${esc(ctx.date(data.subscription.created_at))} con estas condiciones.</p>
    <p>${esc(describeTerms(ctx,data.subscription.terms))}</p>
    <small>La comisión de cada servicio se fija cuando el conductor acepta tu propuesta. Podés consultarla en el pedido.</small>`) : ''
  const signup = !ctx.state.profile?.approved ? '<p>Podrás acreditar clientes propios cuando DaleGo habilite tu ficha.</p>' : form('client',`<p>Para acreditar un cliente previo, indicá cómo te contactó por fuera de DaleGo. Solo los pedidos por canal personal habilitado quedan exentos.</p>
    ${field('Teléfono del conductor registrado','phone','','type="tel" required maxlength="30" autocomplete="off"')}
    ${area('Referencia que acredite el origen del contacto','evidence',3,1000)}
    <small>Usá referencias verificables. Evitá incluir datos bancarios o documentación sensible.</small>
    ${submit('Solicitar acreditación')}`)
  return title +
    (ctx.state.pilot ? earnings(ctx,data.ledger) + link('taller/caja','Ver ingresos y gastos de Mi taller · 0% de comisión','pa-ghost') : '') +
    `<section class="pa-box pa-dark pa-stack"><span class="pa-label">${ctx.state.pilot?'Comisiones pendientes · Saldo simulado':'Saldo a pagar a DaleGo'}</span>
      <h2>${esc(ctx.money(data.balance))}</h2><p>Incluye las comisiones de trabajos finalizados, menos los pagos registrados por administración.</p></section>`+
    box('Movimientos',ledgerRows(ctx,data.ledger))+terms+
    `<div class="pa-grid">${box(ctx.state.pilot?'Canal personal de pedidos':'Acreditar cliente propio',(ctx.state.pilot?'<p>Para anotar tus trabajos sin comisión, usá <a href="#taller">Mi taller</a>. Esta acreditación es solo para pedidos dirigidos desde la app Cliente.</p>':'')+signup)}
      ${box('Clientes propios',data.exemptions.map(x=>personalRow(ctx,x,false)).join('')||empty('Sin acreditaciones'))}</div>`
}

const auditNames = { payment:'Pago acreditado', settings:'Condiciones comerciales', approve:'Habilitación de ficha',
  'documento.ver':'Consulta de adjunto','documento.presentar':'Presentación de documento',
  'documento.approved':'Documento aprobado','documento.rejected':'Documento rechazado','documento.retirar':'Retiro de adjunto',
  zones:'Cambio de cobertura', resolve:'Incidencia resuelta', exemption:'Acreditación de cliente', 'job.cancel':'Pedido cancelado' }
function describeTerms(ctx,s) {
  return [s.commission_enabled ? 'Comisión del '+decimal(s.commission_bps)+' %':'Comisión suspendida ('+decimal(s.commission_bps)+' % configurado)',
    'Registro '+ctx.money(s.registration_cents ?? 0),'Mensualidad '+ctx.money(s.monthly_cents ?? 0),
    s.cash_enabled && 'Efectivo', s.transfer_enabled && 'Transferencia', s.promo_until && 'Exención hasta '+ctx.date(s.promo_until)].filter(Boolean).join(' · ')
}
function auditDetail(ctx,event) {
  if(event.action.startsWith('documento.')){
    try{
      const [uid,kind]=JSON.parse(event.detail)
      return 'Cuenta '+uid.slice(0,8)+' · '+kind.replaceAll('_',' ')
    }catch{return 'Registro documental'}
  }
  if (event.action==='settings') {
    try {
      return describeTerms(ctx,JSON.parse(event.detail))
    } catch { return 'Condiciones actualizadas' }
  }
  return event.detail
}
function overview(ctx,data) {
  const m = data.metrics
  const pending = data.providers.filter(p => !p.approved||p.documentation?.valid===false||p.documentation?.cleared===false)
  const open = data.incidents.filter(i => !i.resolution)
  const unverified = data.exemptions.filter(x => !x.approved)
  const queue = (tab,title,count) => `<div class="pa-row pa-flex">
    <h3>${esc(title)} · ${esc(count)}</h3>${link(tab,'Revisar')}</div>`
  const activeJobs = ctx.jobs.filter(inProgress)
  return heading('Resumen de actividad',ctx.state.pilot?'Pedidos y movimientos del piloto.':'Totales acumulados del marketplace.',refresh()) +
    (ctx.state.pilot?'<div class="pa-flex"><button class="btn dark" data-act="invitar">Invitar al piloto</button><small>Generá un código de un solo uso para cada participante.</small></div>':'') +
    `<div class="pa-stats">${stat('Pedidos',m.jobs)}${stat('Buscando prestador',m.open)}${stat('Finalizados',m.completed)}
      ${stat('Conductores',m.drivers)}${stat('Prestadores habilitados',data.providers.length-pending.length)}</div>
    <div class="pa-stats">${stat('Trabajos finalizados',ctx.money(m.volume))}
      ${stat('Comisiones generadas',ctx.money(m.commission))}${stat('Saldo por cobrar',ctx.money(m.balance),true)}</div>
    <div class="pa-grid">${box('Revisión operativa',queue('providers','Fichas sin habilitar',pending.length) +
      queue('providers','Clientes sin acreditar',unverified.length) + queue('incidents','Incidencias abiertas',open.length))}
    ${box('Trabajos en curso',activeJobs.map(j=>jobRow(ctx,j)).join('') || empty('Sin trabajos en curso'))}</div>` +
    box('Otros pedidos',ctx.jobs.filter(j=>!inProgress(j)).map(j=>jobRow(ctx,j)).join('') || empty('Sin otros pedidos')) +
    box('Registro administrativo',data.audit.map(event => `<div class="pa-row pa-stack"><div class="pa-flex">
      <strong>${esc(auditNames[event.action] ?? event.action)}</strong><small>${esc(ctx.date(event.created_at))}</small></div>
      <p>${esc(auditDetail(ctx,event))}</p><small>Operador · ${esc(event.actor_name ?? event.actor_id)}</small></div>`).join('') || empty('Sin cambios registrados'))
}
function approval(kind,x,pilot=false) {
  const label = kind === 'approve' ? (x.approved ? 'Suspender ficha':'Habilitar ficha') : (x.approved ? 'Revocar':'Acreditar')
  const context = x.name ?? x.driver_name+' con '+x.provider_name
  const review=kind==='approve'&&!x.approved
  if(review&&x.documentation?.valid===false)return tag('Documentación pendiente','pa-notice')
  const revision=review&&x.documentation?.review_id?`<input type="hidden" name="review_id" value="${esc(x.documentation.review_id)}">`:''
  const verify=review&&pilot
    ? '<label class="pa-check"><input type="checkbox" name="documents_reviewed" required>Revisé el vehículo, los servicios, la cobertura y las vigencias de prueba.</label>'
    :review&&x.documentation?.valid&&!x.documentation.example
    ? '<label class="pa-check"><input type="checkbox" name="documents_reviewed" required>Cotejé los originales del DNI, licencia, cédula, patente y seguro.</label>':''
  return form(kind, `<input type="hidden" name="approved" value="${x.approved?0:1}">${revision}${verify}${submit(label,x.approved ? 'pa-warn':'pa-primary',context)}`,x.id)
}
function providers(ctx,data) {
  const rows = [...data.providers].sort((a,b)=>a.approved-b.approved).map(p => `<article class="pa-row pa-stack">
    <div class="pa-flex"><div class="pa-line"><h3>${esc(p.name)}</h3>
      ${tag(p.approved&&p.documentation?.valid!==false&&p.documentation?.cleared!==false ? (p.available ? 'Disponible' : 'En pausa') : 'Sin habilitar',p.approved&&p.documentation?.valid!==false&&p.documentation?.cleared!==false ? 'pa-ok':'pa-notice')}</div>
      ${approval('approve',p,ctx.state.pilot||ctx.state.verification?.simulation)}</div>
    ${estadoDocumentos(p,ctx.state.pilot)}
    <p>${esc(p.phone)} · ${esc(zoneName(ctx,p.zone_id))} · ${esc(p.radius_km)} km · ${esc(p.schedule)}</p>
    ${profileSummary(ctx,p)}
    <p>${esc(p.services.map(key => ctx.state.services[key] ?? key).join(' · '))}</p>
    ${p.bio ? `<p>${esc(p.bio)}</p>` : ''}
    <small>${p.review_count > 0 ? Number(p.rating).toLocaleString('es-AR',{maximumFractionDigits:1})+' / 5 ('+esc(p.review_count)+')' : 'Sin reseñas'} · Saldo ${esc(ctx.money(p.balance))}</small></article>`).join('')
  return heading('Prestadores','Revisá cada ficha antes de habilitarla para recibir pedidos.',refresh()) +
    box('Fichas recibidas',rows || empty('No hay fichas para revisar')) +
    box('Acreditaciones por canal personal',data.exemptions.map(x=>personalRow(ctx,x,true)).join('') || empty('Sin solicitudes'))
}
function ledgerPage(ctx,data) {
  const due = data.providers.filter(p=>p.balance > 0)
  const record = due.length ? form('payment', `
    ${select('Prestador y saldo pendiente','provider_id',due.map(p=>[p.id,p.name+' · '+p.phone+' · '+ctx.money(p.balance)]))}
    ${field('Pago recibido ($)','amount','','inputmode="decimal" maxlength="24" required placeholder="0,00"')}
    ${field('Referencia del comprobante','note','','required minlength="3" maxlength="250"')}
    <label class="pa-check"><input type="checkbox" required>${ctx.state.pilot?'Confirmo que es un pago ficticio.':'Verifiqué el ingreso de este pago a DaleGo.'}</label>
    ${submit(ctx.state.pilot?'Registrar pago simulado':'Registrar pago')}`) : empty('Sin deudas pendientes')
  return heading('Comisiones',ctx.state.pilot?'Los saldos y pagos son de prueba. Usá referencias ficticias.':'Registrá únicamente pagos de prestadores a DaleGo. No se efectúan transferencias desde esta pantalla.',refresh()) +
    `<div class="pa-stats">${stat('Saldo a cobrar',ctx.money(data.metrics.balance),true)}${stat('Prestadores con saldo',due.length)}
      ${stat('Comisiones generadas',ctx.money(data.metrics.commission))}</div>
    <div class="pa-grid">${box('Acreditar pago',record)}
      ${box('Saldos pendientes',due.map(p=>`<div class="pa-flex pa-row"><div class="pa-stack"><strong>${esc(p.name)}</strong>
        <small>${esc(p.phone)}</small></div><strong>${esc(ctx.money(p.balance))}</strong></div>`).join('')||empty('Todos al día'))}</div>` +
    box('Movimientos',ledgerRows(ctx,data.ledger))
}

// El piloto opera en UTC−03, independientemente de la zona horaria del navegador.
function tucumanInput(iso) {
  if (!iso) return ''
  const dt = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Argentina/Tucuman', dateStyle:'short',timeStyle:'medium', hourCycle:'h23'})
  return dt.format(new Date(iso)).replace(' ','T')
}
function rules(ctx,history) {
  const s = history[0] ?? ctx.state.settings
  const versions = history.map((row,index)=>`<article class="pa-row pa-stack">
    <div class="pa-flex"><h3>Versión ${history.length-index} · ${esc(ctx.date(row.updated_at))}</h3>
      ${index===0 ? tag('Vigente','pa-ok') : ''}</div>
    <p>${esc(describeTerms(ctx,row))}</p>
    <small>${row.actor_id ? 'Guardó '+esc(row.actor_name ?? row.actor_id) : 'Configuración de partida'}</small>
    </article>`).join('')
  return heading('Reglas comerciales','Los cambios se aplican a nuevas contrataciones. Se conservan los acuerdos anteriores.',refresh()) +
    box('Condiciones del marketplace',form('rules',`
      <input type="hidden" name="expected_updated_at" value="${esc(s.updated_at)}">
      <div class="pa-grid">
        ${field('Comisión sobre la base (%)','commission_bps',decimal(s.commission_bps),'required maxlength="6" inputmode="decimal"','Entre 0 y 100. Ejemplo, 7,50.')}
        ${field('Exención general hasta','promo_until',tucumanInput(s.promo_until),'type="datetime-local" step="1"','Hora de Tucumán. Dejá el campo vacío para quitar la promoción.')}
      </div>
      ${check('Cobrar comisión por trabajos del marketplace','commission_enabled',s.commission_enabled)}
      <p>La base incluye desplazamiento, mano de obra y otros servicios autorizados. Se excluyen los repuestos, materiales y otros conceptos aprobados.</p>
      <fieldset><legend>Formas de pago directo al prestador</legend><div class="pa-line">
        ${check('Efectivo','cash_enabled',s.cash_enabled)}${check('Transferencia','transfer_enabled',s.transfer_enabled)}</div></fieldset>
      <div class="pa-grid">${moneyField('Registro del prestador ($)','registration_cents',decimal(s.registration_cents))}
        ${moneyField('Mensualidad del prestador ($)','monthly_cents',decimal(s.monthly_cents))}</div>
      <p class="pa-note pa-notice">Usá cero para mantener el registro y la mensualidad sin cargo. Los importes positivos requieren gestión manual. El sistema no los cobra en forma automática.</p>
      ${submit('Guardar condiciones')}`)) +
    box('Historial de condiciones',versions || empty('Sin versiones registradas'))
}
function zoneForm(zone) {
  const attr = 'required minlength="2" maxlength="90"'
  return form('zone', `<div class="pa-grid">
    ${field('Localidad','name',zone?.name,attr)}
    ${field('Departamento','department',zone?.department,attr)}
    ${field('Provincia','province',zone?.province,attr)}
    ${field('País','country',zone?.country,attr)}
    ${field('Latitud del centro','lat',zone?.lat,'type="number" min="-90" max="90" step="any" required')}
    ${field('Longitud del centro','lon',zone?.lon,'type="number" min="-180" max="180" step="any" required')}
    ${field('Radio de cobertura (km)','radius_km',zone?.radius_km,'type="number" min="1" max="500" step="any" required')}
    ${check('Habilitar pedidos en esta localidad','active',zone?.active ?? true)}</div>
    ${submit(zone ? 'Guardar localidad':'Agregar localidad')}`,zone?.id)
}
function zones(ctx) {
  const all = ctx.state.zones
  return heading('Cobertura geográfica','Definí el centro y el radio de atención de cada localidad.') +
    `<div class="pa-box"><details ${all.length?'':'open'}><summary>Agregar una localidad</summary>${zoneForm()}</details></div>` +
    box('Localidades',all.map(z => `<details class="pa-row"><summary>${esc(z.name)} · ${esc(z.province)} · ${esc(z.radius_km)} km
      ${tag(z.active ? 'Activa':'Inactiva',z.active ? 'pa-ok' : '')}</summary>${zoneForm(z)}</details>`).join('') || empty('Sin localidades'))
}
function incidents(ctx,data) {
  function incident(i) {
    return `<article class="pa-row pa-stack"><div class="pa-flex"><div class="pa-stack"><h3>${esc(i.actor_name)}</h3>
      <small>${esc(ctx.date(i.created_at))}</small></div>${link('job/'+i.job_id,'Ver pedido')}</div><p>${esc(i.body)}</p>
      ${i.resolution ? `<p class="pa-note">Resolución · ${esc(i.resolution)}</p>` :
        `<details><summary>Registrar resolución</summary>${form('resolve',area('Cómo se resolvió','resolution',3,1000)+submit('Resolver incidencia'),i.id)}</details>`}</article>`
  }
  return heading('Incidencias','Revisá el pedido y los mensajes antes de resolver.',refresh()) +
    box('Pendientes',data.incidents.filter(i=>!i.resolution).map(incident).join('')||empty('No hay incidencias abiertas')) +
    box('Resueltas',data.incidents.filter(i=>i.resolution).map(incident).join('')||empty('Sin incidencias resueltas'))
}
export async function panel(ctx) {
  current = ctx
  const {tab,state:{user:{role}}} = ctx
  let content
  if (role === 'provider') {
    if (tab === 'profile') content = profile(ctx)
    else if (tab === 'account') content = account(ctx,await ctx.api('/api/account'))
    else content = providerJobs(ctx)
  } else if (role === 'admin') {
    if (tab === 'rules') content = rules(ctx,(await ctx.api('/api/admin')).settings_history)
    else if (tab === 'zones') content = zones(ctx)
    else {
      const pages = {overview,providers,ledger:ledgerPage,incidents}
      const render = Object.hasOwn(pages,tab) ? pages[tab] : overview
      content = render(ctx,await ctx.api('/api/admin'))
    }
  } else throw Error('Este panel es privado.')
  return `<div class="pa pa-body">${content}</div>`
}

export function command(ctx,kind,id,data) {
  const get = key => String(data.get(key) ?? '').trim()
  const num = key => Number(get(key))
  const flag = key => Number(data.has(key))
  switch (kind) {
    case 'quote': {
      const q = amounts(data)
      if(ctx.state?.pilot){
        const minutes=num('eta_min')
        if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('Indicá una llegada de 1 a 1440 minutos.')
        if(Object.values(q).reduce((sum,n)=>sum+BigInt(n),0n)>BigInt(Number.MAX_SAFE_INTEGER))
          throw Error('El total supera el máximo admitido.')
      }
      if ((q.extra || q.other) && get('note').length < 3) throw Error('Detallá los otros conceptos o servicios en Aclaraciones.')
      if (Object.values(q).every(v=>v===0) && !confirm('El total es $0. ¿Querés ofrecer el trabajo gratis?')) return
      return ['/api/jobs/'+encodeURIComponent(id)+'/quotes',{...q,note:get('note'),eta_min:num('eta_min')},'Presupuesto enviado.']
    }
    case 'profile': {
      const services = data.getAll('services')
      if (!services.length) throw Error('Elegí al menos un servicio.')
      if (services.some(k=>!Object.hasOwn(ctx.state.services,k))) throw Error('Revisá los servicios seleccionados.')
      // Conservar la ficha en clientes anteriores que no enviaban ninguno de los dos campos.
      const prior = !data.has('transport') && !data.has('vehicle_types') ? ctx.state.profile : null
      const vehicle_types = prior?.vehicle_types ?? data.getAll('vehicle_types')
      const transport = prior?.transport ?? get('transport')
      if (!vehicle_types.length || vehicle_types.some(key=>!Object.hasOwn(ctx.state.vehicle_types,key))) {
        throw Error('Elegí al menos un tipo de vehículo para atender.')
      }
      if (!Object.hasOwn(ctx.state.transports,transport) ||
          (transport==='unspecified'&&(ctx.state.profile?.transport!==transport||vehicle_types.includes('moto')||
            services.some(k=>!['tire','battery','mechanic','tow'].includes(k))))) {
        throw Error('Elegí cómo llegás al lugar.')
      }
      if (transport==='moto' && services.includes('tow')) throw Error('No podés ofrecer grúa y remolque si llegás en moto.')
      const z = ctx.state.zones.find(zone=>zone.id===get('zone_id'))
      if (!z) throw Error('Elegí una localidad habilitada.')
      return ['/api/profile',{...leerDocumentos(data,ctx.state.trial,ctx.state.pilot||ctx.state.verification?.simulation),zone_id:z.id,services,vehicle_types,transport,radius_km:num('radius_km'),schedule:get('schedule'),
        available:flag('available'),bio:get('bio'),lat:get('lat') ? num('lat') : z.lat,lon:get('lon') ? num('lon') : z.lon},'Ficha guardada.']
    }
    case 'availability': {
      const {zone_id,services,vehicle_types,transport,lat,lon,radius_km,schedule,bio,available} = ctx.state.profile
      return ['/api/profile',{zone_id,services,vehicle_types,transport,lat,lon,radius_km,schedule,bio,available:Number(!available)},
        available ? 'Recepción de pedidos pausada.' : 'Ya podés recibir pedidos.']
    }
    case 'client':
      return ['/api/exemptions',{phone:get('phone'),evidence:get('evidence')},'Solicitud enviada a revisión.']
    case 'approve':
    case 'exemption':
      if (!num('approved') && !confirm(kind==='approve' ? 'El prestador perderá acceso a los pedidos en curso y anteriores. ¿Suspendés la ficha?' : '¿Revocás la acreditación de este cliente?')) return
      return ['/api/admin/'+kind,{id,approved:num('approved'),
        ...(kind==='approve'&&data.has('documents_reviewed')?{documents_reviewed:true}:{}),
        ...(kind==='approve'&&data.has('review_id')?{review_id:get('review_id')}:{})},kind==='approve' ? 'Ficha actualizada.' : 'Acreditación actualizada.']
    case 'resolve':
      return ['/api/admin/resolve',{id,resolution:get('resolution')},'Incidencia resuelta.']
    case 'payment': {
      const amount = hundredths(get('amount'))
      if (!amount) throw Error('Ingresá un pago mayor que cero.')
      return ['/api/admin/payment',{provider_id:get('provider_id'),amount,note:get('note')},'Pago registrado.']
    }
    case 'rules': {
      const s = ctx.state.settings
      const commission_bps = hundredths(get('commission_bps'),false)
      if (commission_bps > 10000) throw Error('El porcentaje no puede superar el 100 %.')
      if (!flag('cash_enabled') && !flag('transfer_enabled')) throw Error('Dejá al menos una forma de pago habilitada.')
      const registration_cents = hundredths(get('registration_cents'))
      const monthly_cents = hundredths(get('monthly_cents'))
      if ((registration_cents || monthly_cents) && (registration_cents!==s.registration_cents || monthly_cents!==s.monthly_cents) &&
          !confirm('El registro quedará en '+ctx.money(registration_cents)+' y la mensualidad en '+ctx.money(monthly_cents)+'. El cobro será manual. ¿Guardás el cambio?')) return
      const local = get('promo_until')
      const promo_until = local ? new Date(local+'-03:00').toISOString() : ''
      return ['/api/admin/settings',{expected_updated_at:get('expected_updated_at') || s.updated_at,
        commission_bps,commission_enabled:flag('commission_enabled'),cash_enabled:flag('cash_enabled'),
        transfer_enabled:flag('transfer_enabled'),free_registration:Number(registration_cents===0),registration_cents,
        monthly_cents,promo_until},'Condiciones guardadas.']
    }
    case 'zone':
      return ['/api/admin/zones',{...(id?{id}:{}),name:get('name'),department:get('department'),province:get('province'),
        country:get('country'),lat:num('lat'),lon:num('lon'),radius_km:num('radius_km'),active:flag('active')},'Cobertura actualizada.']
  }
}

function assignPoint(f,point) {
  f.elements.namedItem('lat').value = point?.latitude ?? ''
  f.elements.namedItem('lon').value = point?.longitude ?? ''
  f.querySelector('[data-pa-point]').textContent = point
    ? 'Ubicación capturada. Precisión estimada de '+Math.round(point.accuracy)+' m. Guardá la ficha para aplicarla.'
    : 'Se usará el centro de la localidad que elijas.'
}
async function requestPoint(f) {
  if (!navigator.geolocation) throw Error('Tu navegador no admite la ubicación. Podés usar el centro de tu localidad.')
  const zone = f.elements.namedItem('zone_id').value
  if (!zone) throw Error('Elegí primero la localidad para tu ficha.')
  const position = await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,
    ()=>reject(Error('No pudimos obtener tu ubicación. Podés usar el centro de tu localidad.')),
    {timeout:10000,enableHighAccuracy:true,maximumAge:30000}))
  if (f.isConnected && zone===f.elements.namedItem('zone_id').value) assignPoint(f,position.coords)
}
async function send(ctx,element,request) {
  if (!request || element.getAttribute('aria-busy')==='true') return
  const [path,body,message] = request
  const button = element.matches('form') ? element.querySelector('[type=submit]') : element
  element.setAttribute('aria-busy','true')
  if (button) button.disabled = true
  let saved = false
  try {
    const result = await ctx.api(path,body)
    saved = true
    if (!element.isConnected) return
    if(ctx.state.pilot&&path==='/api/profile'&&ctx.tab==='profile')await ctx.go('jobs')
    else await ctx.refresh()
    ctx.toast(path==='/api/profile' && !result.approved ? 'Ficha guardada. Queda pendiente de aprobación.' : message)
  } catch (error) {
    ctx.toast(saved ? 'Se guardó el cambio. Recargá la página para ver los datos actualizados.' : error.message)
  } finally {
    element.removeAttribute('aria-busy')
    if (button && !saved) button.disabled = false
  }
}
function onSubmit(event) {
  const f = event.target
  if (f.closest?.('#dg-taller,#dg-card') || !f.matches('form[data-pa-form]')) return
  event.preventDefault()
  try {
    void send(current,f,command(current,f.dataset.paForm,f.dataset.paId,new FormData(f)))
  } catch (error) { current.toast(error.message) }
}
async function onClick(event) {
  const b = event.target.closest('button[data-pa-action]')
  if (!b || b.disabled) return
  const ctx = current
  try {
    switch (b.dataset.paAction) {
      case 'refresh': await ctx.refresh(); break
      case 'center': assignPoint(b.form,null); break
      case 'gps': {
        const f=b.form
        const buttons = [...f.querySelectorAll('button')]
        buttons.forEach(btn=>btn.disabled=true)
        f.setAttribute('aria-busy','true')
        try { await requestPoint(f) }
        finally {
          f.removeAttribute('aria-busy')
          buttons.forEach(btn=>btn.disabled=false)
        }
        break
      }
      case 'availability': {
        await send(ctx,b,command(ctx,'availability'))
        break
      }
    }
  } catch (error) { ctx.toast(error.message) }
}
function onInput(event) {
  const f = event.target.form
  if (f?.dataset.paForm!=='quote' || !Object.hasOwn(quoteItems,event.target.name)) return
  const preview = f.querySelector('[data-pa-estimate]')
  try {
    preview.innerHTML = estimate(current,amounts(new FormData(f)),preview.dataset.paEstimate==='1')
  } catch (error) { preview.textContent = error.message }
}
if (typeof document !== 'undefined') {
  document.addEventListener('submit',onSubmit)
  document.addEventListener('click',onClick)
  document.addEventListener('input',onInput)
  document.addEventListener('change',event=>{
    if (event.target.matches('input[data-id-preview]')) revisarFotos(event.target)
    if (event.target.matches('form[data-pa-form="profile"] input[name="renovar_documentos"]')) activarDocumentos(event.target.form,event.target.checked)
    if (event.target.matches('form[data-pa-form="profile"] select[name="zone_id"]')) assignPoint(event.target.form,null)
    if (event.target.matches('form[data-pa-form="profile"] select[name="transport"]')) {
      const {form,value}=event.target
      if (current?.state.profile&&current.state.profile.transport!==value) activarDocumentos(form,true)
      const tow=form.querySelector('input[name="services"][value="tow"]')
      if (!tow) return
      tow.disabled=value==='moto'
      if (tow.disabled) tow.checked=false
      form.querySelector('[data-pa-tow]').hidden=!tow.disabled
    }
  })
}
