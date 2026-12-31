import { check, str, int, coord, distance, id, now, SERVICES, isLegacyService, VEHICLE_TYPES, settingsOf, profileRow, audit } from './util.mjs'
import { calculate, totals, concepts } from './money.mjs'
import { changeOrder, noPending, settlement, changesFor } from './adicionales.mjs'

const next = Object.freeze({
  accepted: 'en_route', en_route: 'arrived', arrived: 'working', working: 'completed'
})

const requirePermission = (condition) => check(condition, 'No tenés permiso para esta acción.', 403)
const requireVisible = (condition) => check(condition, 'No se encontró el pedido.', 404)
const requireOpen = job => check(job.status === 'open', 'El pedido ya no recibe propuestas.', 409)
const participant = (job, user) => job.driver_id === user.id || job.provider_id === user.id

async function profileFor(db, providerId) {
  return profileRow(await db.get(`SELECT p.*, z.active AS zone_active FROM providers p
    JOIN zones z ON z.id = p.zone_id WHERE p.id = ?`, providerId))
}

function matches(job, profile) {
  return job.status === 'open' && job.zone_active && profile?.zone_active &&
    profile.approved && profile.documentation?.valid && profile.documentation.cleared!==false && profile.available && profile.services.includes(job.service) &&
    profile.vehicle_types.includes(job.vehicle_type==='unspecified'?'car':job.vehicle_type) &&
    !(job.service==='tow' && profile.transport==='moto') &&
    (!job.personal_provider_id || (job.personal_approved && job.personal_provider_id === profile.id)) &&
    distance(job.zone_lat, job.zone_lon, job.lat, job.lon) <= job.zone_radius
}

async function canOffer(db, job, providerId, knownProfile) {
  const profile = knownProfile ?? await profileFor(db, providerId)
  return matches(job, profile) && (await db.nearby(job.lat, job.lon)).includes(providerId)
}

function visibleInArea(job, profile) {
  return matches(job, profile) && distance(profile.lat, profile.lon, job.lat, job.lon) <= profile.radius_km
}

// Solo se distribuye una señal para volver a leer. Se consulta el estado
// confirmado y se aplican las mismas reglas que en la lista de pedidos.
export async function destinatarios(db, change, connected, subscribers) {
  const job = await db.get(selectJobs + ' WHERE j.id = ?', change.actor, change.id)
  const live = new Set(), push = new Set()
  if (!job) return {live,push}
  const add = (id, alert = true) => {
    if (connected.has(id)) live.add(id)
    if (alert && id !== change.actor) push.add(id)
  }
  add(job.driver_id)
  if (job.provider_id && await db.get('SELECT id FROM providers WHERE id=? AND approved=1',job.provider_id)) {
    add(job.provider_id)
  }
  // Al asignar o cancelar se retira el aviso de la lista de candidatos
  // anteriores sin mandarles push sobre la actividad de los participantes.
  const opening = change.action === 'created' && job.status === 'open'
  const removing = change.action === 'accept' ||
    (change.action === 'status' && job.status === 'cancelled' && !job.provider_id)
  if (opening || removing) {
    const candidates = [...new Set([...connected, ...(opening ? subscribers : [])])]
    const visible = {...job,status:'open'}
    for (let i=0; i<candidates.length; i+=400) {
      const ids = candidates.slice(i,i+400)
      const rows = await db.all(`SELECT p.*,z.active AS zone_active FROM providers p
        JOIN zones z ON z.id=p.zone_id WHERE p.approved=1 AND p.available=1
        AND p.id IN (${ids.map(()=>'?').join(',')})`,...ids)
      for (const row of rows) {
        if (visibleInArea(visible,profileRow(row))) add(row.id,opening)
      }
    }
  }
  return {live,push}
}

// La ficha puede cambiar de vehículo sin cambiar el medio de llegada.
// Las ofertas anteriores a la nueva revisión quedan solo como historial.
function currentOffer(profile, createdAt) {
  const cutoff = profile.documentation?.quoted_through
  return !cutoff || createdAt > cutoff
}

// Los campos de texto no son un canal de contacto. El filtrado reduce
// exposiciones accidentales, pero no garantiza el anonimato del texto libre.
function hideContact(text) {
  return text.replace(/\+?(?:\d[ ()./-]*){7,}\d/g, '[contacto oculto]')
    .replace(/\S+@\S+\.\S+/g, '[correo oculto]')
}

const routeKeys = ['destination_address', 'destination_lat', 'destination_lon', 'route_m']

function routeFields(body, service, lat, lon) {
  const route = {destination_address:null, destination_lat:null, destination_lon:null, route_m:null}
  if (routeKeys.every(key => body[key] == null)) return route
  check(service === 'tow', 'Solo los traslados en grúa admiten destino.')
  route.destination_address = str(body.destination_address, 3, 200, 'Destino')
  route.destination_lat = coord(body.destination_lat, -90, 90)
  route.destination_lon = coord(body.destination_lon, -180, 180)
  const straight = distance(lat, lon, route.destination_lat, route.destination_lon) * 1000
  check(straight >= 20 && straight <= 500000, 'Elegí otro destino, entre 20 metros y 500 km del origen.')
  if (body.route_m != null) {
    // La ruta enviada es una estimación para la vista previa. No liquida
    // cargos reales. Acotar desvíos evita distancias arbitrarias del cliente.
    route.route_m = int(body.route_m, Math.round(straight), Math.min(500000, Math.round(straight * 5 + 2000)),
      'La distancia de la ruta')
  }
  return route
}

export function towMeters(job) {
  if (job.service !== 'tow' || job.destination_lat == null) return null
  return job.route_m ?? Math.round(distance(job.lat, job.lon, job.destination_lat, job.destination_lon) * 1000)
}

function routeSummary(job) {
  const meters = towMeters(job)
  if (meters === null) return {}
  return {tow_km: Math.round(meters / 10) / 100, tow_estimated: job.route_m == null}
}

function projectForViewer(job, user, profile) {
  const { zone_active, zone_lat, zone_lon, zone_radius, personal_approved, ...row } = job
  const route = routeSummary(job)
  Object.assign(row,route)
  // Las coordenadas y la referencia de destino quedan entre el cliente
  // y el prestador elegido. Al cancelar se revoca también este acceso.
  if (job.service !== 'tow' || !(user.id === job.driver_id ||
      (user.id === job.provider_id && job.status !== 'cancelled'))) {
    for (const key of routeKeys) delete row[key]
  }
  if (user.role !== 'provider') {
    delete row.quoted
    return row
  }
  const km = profile ? distance(profile.lat, profile.lon, job.lat, job.lon) : null
  if (user.id === job.provider_id) {
    if (job.status === 'cancelled') {
      const { address, lat, lon, driver_id, ...summary } = row
      return { ...summary, vehicle: hideContact(row.vehicle), description: hideContact(row.description) }
    }
    return { ...row, distance_km: km === null ? null : Math.round(km * 100) / 100 }
  }
  // Lista permitida explícita. Un campo privado futuro no se vuelve público
  // por accidente al ampliar el modelo de datos.
  return {
    id: row.id, service: row.service, vehicle_type: row.vehicle_type, vehicle: hideContact(row.vehicle),
    description: hideContact(row.description), zone_id: row.zone_id, zone_name: row.zone_name,
    provider_id: null, personal_provider_id: row.personal_provider_id, status: row.status,
    created_at: row.created_at, updated_at: row.updated_at,
    quoted: row.quoted, quote_count: row.quote_count, distance_km: Math.round(km), ...route
  }
}

const selectJobs = `SELECT j.*, z.name AS zone_name, z.active AS zone_active, u.name AS provider_name,
  z.lat AS zone_lat, z.lon AS zone_lon, z.radius_km AS zone_radius,
  CASE WHEN j.personal_provider_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM exemptions e WHERE e.provider_id = j.personal_provider_id AND e.driver_id = j.driver_id
      AND e.approved = 1 AND e.created_at <= j.created_at) THEN 1 ELSE 0 END AS personal_approved,
  (SELECT COUNT(*) FROM quotes q WHERE q.job_id = j.id) AS quote_count,
  CASE WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.job_id = j.id AND q.provider_id = ?) THEN 1 ELSE 0 END AS quoted
  FROM jobs j JOIN zones z ON z.id = j.zone_id LEFT JOIN users u ON u.id = j.provider_id`

async function list(db, user, profile) {
  const args = [user.id]
  let where = ''
  if (user.role === 'driver') {
    where = ' WHERE j.driver_id = ?'
    args.push(user.id)
  } else if (user.role === 'provider') {
    if (!profile?.approved) return { jobs: [] }
    where = ' WHERE j.provider_id = ?'
    args.push(user.id)
    // Un grado de latitud supera los 110 km. El margen solo descarta
    // candidatos imposibles. visibleInArea sigue decidiendo la cobertura.
    if (profile.available && profile.documentation?.valid && profile.documentation.cleared!==false && profile.zone_active && profile.services.length) {
      const delta = profile.radius_km / 110 + 0.001
      where += ` OR (j.status = 'open' AND j.service IN (${profile.services.map(()=>'?').join(',')})
        AND j.lat BETWEEN ? AND ? AND (j.personal_provider_id IS NULL OR j.personal_provider_id = ?))`
      args.push(...profile.services, profile.lat - delta, profile.lat + delta, user.id)
    }
  } else {
    requirePermission(user.role === 'admin')
  }
  const rows = await db.all(selectJobs + where + ' ORDER BY j.created_at DESC, j.id', ...args)
  // Evaluar el radio desde un único perfil evita una consulta geográfica por pedido.
  const jobs = []
  for (const row of rows) {
    if (user.role === 'provider' && user.id !== row.provider_id && !visibleInArea(row, profile)) {
      continue
    }
    jobs.push(projectForViewer(row, user, profile))
  }
  return { jobs }
}

// Solo el servidor de ensayo entrega los actores de la práctica. Nunca se
// agregan reseñas ficticias a la base. Una reseña efectiva tiene prioridad.
function reputation(q, actors) {
  if (actors && q.rating == null) {
    for (const [key, rating, review_count] of [['provider', 4.7, 38], ['second', 4.8, 22], ['crane', 4.9, 54]]) {
      if (actors.get(key)?.id === q.provider_id) return {rating, review_count, demo_rating:true}
    }
  }
  return {rating: q.rating === null ? null : Number(q.rating), review_count:Number(q.review_count), demo_rating:false}
}

async function detail(db, user, row, profile, demoActors, pilot) {
  const provider = user.role === 'provider'
  const authorized = participant(row, user) || user.role === 'admin'
  if (!authorized) {
    requireVisible(provider && matches(row, profile) && (await db.nearby(row.lat, row.lon)).includes(user.id))
  }
  const job = projectForViewer(row, user, profile)
  if (row.provider_id && participant(row, user) && row.status !== 'cancelled') {
    const person = await db.get('SELECT name, phone FROM users WHERE id = ?',
      provider ? row.driver_id : row.provider_id)
    job.counterparty_phone = person.phone
    if (provider) job.driver_name = person.name
  }
  if (user.role === 'admin') {
    job.driver_name = (await db.get('SELECT name FROM users WHERE id = ?', row.driver_id)).name
  }
  const rawQuotes = await db.all(`SELECT q.*, u.name AS provider_name,
    (SELECT AVG(stars) FROM reviews r WHERE r.provider_id = q.provider_id) AS rating,
    (SELECT COUNT(*) FROM reviews r WHERE r.provider_id = q.provider_id) AS review_count
    FROM quotes q JOIN users u ON u.id = q.provider_id WHERE q.job_id = ?` +
    (provider ? ' AND q.provider_id = ?' : '') + ' ORDER BY q.created_at, q.id',
    row.id, ...(provider ? [user.id] : []))
  // Mostrar el presupuesto original sin recomendar una propuesta que ya no
  // se puede contratar. La aceptación vuelve a verificar todo en la transacción.
  const openForDriver = user.role === 'driver' && row.status === 'open'
  const eligible = new Set()
  if (openForDriver && rawQuotes.length) {
    const profiles = await db.all(`SELECT p.*, z.active AS zone_active, q.created_at AS quoted_at FROM providers p
      JOIN zones z ON z.id = p.zone_id JOIN quotes q ON q.provider_id = p.id
      WHERE q.job_id = ? AND q.transport = p.transport`, row.id)
    for (const p of profiles) {
      const candidate=profileRow(p)
      if (visibleInArea(row,candidate) && currentOffer(candidate,p.quoted_at)) eligible.add(p.id)
    }
  }
  const quotes = rawQuotes.map(q => {
    const filter = user.role === 'driver' && (row.quote_id !== q.id || row.status === 'cancelled')
    return { ...q, ...totals(q), ...(openForDriver ? {can_accept: Number(eligible.has(q.provider_id))} : {}),
      ...reputation(q, demoActors),
      provider_name: filter ? hideContact(q.provider_name) : q.provider_name,
      note: filter ? hideContact(q.note) : q.note }
  })
  const events = await db.all(`SELECT status, created_at FROM events WHERE job_id = ?
    ORDER BY created_at, CASE status WHEN 'open' THEN 0 WHEN 'accepted' THEN 1 WHEN 'en_route' THEN 2
      WHEN 'arrived' THEN 3 WHEN 'working' THEN 4 ELSE 5 END`, row.id)
  // No consultar el contrato ni conversaciones después de autorizar desde
  // una foto previa a la asignación: otro prestador podría ganar en paralelo.
  const result = { job, quotes, events, contract: null, messages: [], review: null, incidents: [] }
  if (!authorized) return result
  // El motivo libre de una cancelación puede contener datos privados.
  // Solo lo leen quien lo escribió y administración, nunca el prestador.
  if (row.status === 'cancelled' && !provider) {
    const prefix = row.id + ' · '
    const record = await db.get(`SELECT actor_id, detail FROM audit
      WHERE action = 'job.cancel' AND substr(detail, 1, ?) = ? ORDER BY created_at DESC LIMIT 1`,
      prefix.length, prefix)
    const cancellation = events.find(item => item.status === 'cancelled')
    if (cancellation && record && (user.role === 'admin' || record.actor_id === user.id)) {
      cancellation.cancel_reason = record.detail.slice(prefix.length)
    }
  }
  result.incidents = await db.all('SELECT * FROM incidents WHERE job_id = ?' +
    (user.role === 'admin' ? '' : ' AND actor_id = ?') + ' ORDER BY created_at',
    row.id, ...(user.role === 'admin' ? [] : [user.id]))
  if (row.provider_id) {
    const contract = await db.get('SELECT * FROM contracts WHERE job_id = ?', row.id)
    if (contract) result.contract = { ...contract, terms: JSON.parse(contract.terms) }
    if (contract && pilot && row.status !== 'cancelled') {
      result.additions = await changesFor(db, row.id)
      result.settlement = await settlement(db, row.id)
    }
    result.messages = await db.all(`SELECT m.*, u.name AS actor_name FROM messages m
      JOIN users u ON u.id = m.actor_id WHERE m.job_id = ? ORDER BY m.created_at, m.id`, row.id)
    result.review = await db.get('SELECT * FROM reviews WHERE job_id = ?', row.id) || null
  }
  return result
}

async function event(db, jobId, actorId, status, stamp) {
  await db.run('INSERT INTO events (id, job_id, actor_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
    id(), jobId, actorId, status, stamp)
}

async function exemption(db, job) {
  return db.get(`SELECT id FROM exemptions WHERE provider_id = ? AND driver_id = ?
    AND approved = 1 AND created_at <= ?`, job.personal_provider_id, job.driver_id, job.created_at)
}

async function create(db, user, body, onCreated) {
  requirePermission(user.role === 'driver')
  const zoneId = str(body.zone_id, 1, 100, 'Localidad')
  const service = str(body.service, 1, 50, 'Servicio')
  const lat = coord(body.lat, -90, 90)
  const lon = coord(body.lon, -180, 180)
  const vehicle = str(body.vehicle, 2, 100, 'Vehículo')
  const vehicleType = body.vehicle_type === undefined ? 'unspecified' : str(body.vehicle_type,1,24,'Tipo de vehículo')
  check(Object.hasOwn(VEHICLE_TYPES,vehicleType) || (body.vehicle_type === undefined && isLegacyService(service)),
    'Elegí auto o moto para el pedido.')
  const description = str(body.description, 3, 800, 'Descripción')
  const address = str(body.address, 3, 200, 'Dirección')
  const route = routeFields(body,service,lat,lon)
  const personal = body.personal_provider_id == null || body.personal_provider_id === ''
    ? null : str(body.personal_provider_id, 1, 100, 'Prestador')

  // La transacción serializa el reintento con el alta original. Su resultado
  // sigue siendo válido aunque hayan cambiado la cobertura o el estado.
  let requestId
  if (body.request_id !== undefined) {
    check(typeof body.request_id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.request_id),
      'El identificador de solicitud debe ser un UUID v4.')
    requestId = body.request_id.toLowerCase()
    const original = await db.get(`SELECT j.* FROM job_requests r
      JOIN jobs j ON j.id = r.job_id AND j.driver_id = r.driver_id
      WHERE r.driver_id = ? AND r.request_id = ?`, user.id, requestId)
    if (original) {
      const fields = { zone_id: zoneId, service, lat, lon, vehicle, vehicle_type:vehicleType, description, address, personal_provider_id: personal, ...route }
      check(Object.entries(fields).every(([key, value]) => original[key] === value),
        'Este identificador ya se usó para otro pedido. Revisá tu historial antes de crear uno nuevo.', 409)
      return { id: original.id }
    }
  }

  check(Object.hasOwn(SERVICES, service), 'Elegí un servicio válido.')
  // Se permite repetir sin cambios un pedido previo a la migración 004.
  check(service !== 'tow' || route.destination_address, 'Marcá el destino de la grúa y completá su dirección.')
  const zone = await db.get('SELECT * FROM zones WHERE id = ? AND active = 1', zoneId)
  check(zone && distance(zone.lat, zone.lon, lat, lon) <= zone.radius_km,
    'La ubicación está fuera de la cobertura activa de la localidad.')
  const jobId = id()
  const stamp = now()
  if (personal) {
    const pending = { lat, lon, service, vehicle_type:vehicleType, zone_active: zone.active, status: 'open',
      zone_lat: zone.lat, zone_lon: zone.lon, zone_radius: zone.radius_km,
      personal_provider_id: personal, personal_approved: 1, driver_id: user.id, created_at: stamp }
    check(await exemption(db, pending), 'El vínculo con el prestador aún no está acreditado.', 403)
    check(await canOffer(db, pending, personal), 'El prestador no está disponible para este pedido.', 409)
  }
  await db.run(`INSERT INTO jobs
    (id, driver_id, zone_id, service, vehicle, vehicle_type, description, address, lat, lon, status,
     provider_id, quote_id, personal_provider_id, created_at, updated_at, destination_address, destination_lat, destination_lon, route_m)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    jobId, user.id, zoneId, service, vehicle, vehicleType, description, address, lat, lon, personal, stamp, stamp,
    route.destination_address, route.destination_lat, route.destination_lon, route.route_m)
  if (requestId) {
    await db.run('INSERT INTO job_requests (driver_id, request_id, job_id) VALUES (?, ?, ?)',
      user.id, requestId, jobId)
  }
  await event(db, jobId, user.id, 'open', stamp)
  if (onCreated) await onCreated(jobId)
  return { id: jobId }
}

async function quote(db, user, job, body, profile) {
  requirePermission(user.role === 'provider')
  requireOpen(job)
  requireVisible(await canOffer(db, job, user.id, profile))
  check(!job.quoted, 'Ya presentaste una propuesta para este pedido.', 409)
  const eta = int(body.eta_min, 1, 1440, 'Demora estimada en minutos')
  const amounts = concepts.map(key => int(body[key], 0, Number.MAX_SAFE_INTEGER, 'Importe en centavos'))
  try {
    totals(body)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    check(false, error.message)
  }
  const note = str(body.note ?? '', body.extra || body.other ? 3 : 0, 800, 'Detalle de la propuesta')
  const quoteId = id()
  // Aun si se solapan dos escrituras en el mismo milisegundo, la oferta
  // posterior tiene que distinguirse de las de la ficha reemplazada.
  const cutoff = profile.documentation.quoted_through
  const stamp = cutoff ? new Date(Math.max(Date.now(), Date.parse(cutoff) + 1)).toISOString() : now()
  const approachKm = Math.round(distance(profile.lat, profile.lon, job.lat, job.lon) * 10) / 10
  await db.run(`INSERT INTO quotes
    (id, job_id, provider_id, travel, labor, extra, materials, parts, other, note, eta_min, created_at, transport, distance_km)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    quoteId, job.id, user.id, ...amounts, note, eta, stamp, profile.transport, approachKm)
  await db.run('UPDATE jobs SET updated_at = ? WHERE id = ?', stamp, job.id)
  return { id: quoteId }
}

async function accept(db, user, job, body) {
  requirePermission(user.id === job.driver_id)
  requireOpen(job)
  const quoteId = str(body.quote_id, 1, 100, 'Presupuesto')
  const chosen = await db.get('SELECT * FROM quotes WHERE id = ? AND job_id = ?', quoteId, job.id)
  check(chosen, 'El presupuesto no corresponde al pedido.', 400)
  const profile = await profileFor(db, chosen.provider_id)
  check(profile && await canOffer(db, job, chosen.provider_id,profile), 'El prestador ya no está disponible para este pedido.', 409)
  check(chosen.transport === profile.transport,
    'El prestador cambió su medio de llegada. Elegí otra propuesta o iniciá un pedido nuevo.',409)
  check(currentOffer(profile,chosen.created_at),
    'La ficha cambió después del presupuesto. Elegí otra propuesta o iniciá un pedido nuevo.',409)
  const settings = await settingsOf(db)
  const payment = body.payment
  check((payment === 'cash' && settings.cash_enabled) ||
    (payment === 'transfer' && settings.transfer_enabled), 'Elegí un medio de pago habilitado.')
  // La relación por sí sola nunca exime una contratación originada en el marketplace.
  const personal = job.personal_provider_id && await exemption(db, job)
  check(!job.personal_provider_id || personal, 'La acreditación del canal personal ya no está vigente.', 409)
  const stamp = now()
  const promotion = Date.parse(settings.promo_until) > Date.parse(stamp)
  const reason = personal ? 'personal' : !settings.commission_enabled ? 'disabled' : promotion ? 'promotion' : null
  const terms = { ...settings, exemption_reason: reason, exemption_id: personal?.id ?? null, ...routeSummary(job) }
  const { total, base, commission } = calculate(chosen, settings, Boolean(reason))
  // El volumen de servicios y todos los saldos derivados deben seguir siendo
  // representables por la API. Reservar margen al contratar evita trabar el cierre.
  const { volume } = await db.get(`SELECT COALESCE(SUM(c.total), 0) AS volume FROM effective_contracts c
      JOIN jobs j ON j.id = c.job_id WHERE j.status <> 'cancelled'`)
  check(BigInt(volume) + BigInt(total) <= BigInt(Number.MAX_SAFE_INTEGER),
    'El volumen acumulado excedería la precisión admitida. Contactá a administración.', 409)
  await db.run(`UPDATE jobs SET status = 'accepted', updated_at = ?, provider_id = ?, quote_id = ? WHERE id = ?`,
    stamp, chosen.provider_id, quoteId, job.id)
  await db.run(`INSERT INTO contracts
    (job_id, quote_id, provider_id, total, base, commission, terms, payment, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    job.id, quoteId, chosen.provider_id, total, base, commission, JSON.stringify(terms), payment, stamp)
  await event(db, job.id, user.id, 'accepted', stamp)
  return { ok: true }
}

async function advance(db, user, job, body) {
  const status = str(body.status, 1, 30, 'Estado')
  let cancelReason
  if (status === 'cancelled') {
    requirePermission(user.id === job.driver_id || user.role === 'admin')
    check(user.role === 'admin' ? !['completed', 'cancelled'].includes(job.status)
      : ['open', 'accepted'].includes(job.status), 'Ya no se puede cancelar el pedido.', 409)
    check(body.expected_status === undefined || body.expected_status === job.status,
      'El pedido cambió de estado. Revisalo antes de cancelar.', 409)
    // Clientes anteriores al selector de motivos solo enviaban el estado.
    if (body.cancel_reason !== undefined) {
      cancelReason = hideContact(str(body.cancel_reason, 3, 160, 'Motivo de cancelación')).replace(/\s+/g, ' ')
    }
  } else {
    requirePermission(user.id === job.provider_id)
    check(next[job.status] === status, 'El cambio de estado no corresponde a esta etapa.', 409)
    if (status === 'completed') await noPending(db, job.id)
    check(body.cancel_reason === undefined, 'Solo se admite un motivo al cancelar.')
  }
  const stamp = now()
  await db.run('UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?', status, stamp, job.id)
  await event(db, job.id, user.id, status, stamp)
  if (status === 'cancelled') await audit(db, user, 'job.cancel', cancelReason ? job.id + ' · ' + cancelReason : job.id)
  if (status === 'completed') {
    const { commission } = await db.get('SELECT commission FROM contracts WHERE job_id = ?', job.id)
    await db.run(`INSERT INTO ledger (id, job_id, provider_id, amount, kind, note, created_at)
      VALUES (?, ?, ?, ?, 'charge', ?, ?)`, id(), job.id, job.provider_id,
      commission, 'Comisión por servicio completado', stamp)
  }
  return { ok: true }
}

async function message(db, user, job, body) {
  requirePermission(participant(job, user) && job.provider_id)
  check(job.status !== 'cancelled', 'El pedido está cancelado.', 409)
  const text = str(body.body, 1, 1500, 'Mensaje')
  const messageId = id()
  // El orden de envío debe sobrevivir incluso a dos escrituras en el mismo milisegundo.
  const previous = await db.get('SELECT MAX(created_at) AS stamp FROM messages WHERE job_id = ?', job.id)
  let stamp = now()
  if (previous.stamp && previous.stamp >= stamp) stamp = new Date(Date.parse(previous.stamp) + 1).toISOString()
  await db.run('INSERT INTO messages (id, job_id, actor_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
    messageId, job.id, user.id, text, stamp)
  return { id: messageId }
}

async function report(db, user, job, body) {
  requirePermission(participant(job, user))
  const text = str(body.body, 3, 1500, 'Incidente')
  const incidentId = id()
  await db.run('INSERT INTO incidents (id, job_id, actor_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
    incidentId, job.id, user.id, text, now())
  return { id: incidentId }
}

async function review(db, user, job, body) {
  requirePermission(user.id === job.driver_id)
  check(job.status === 'completed', 'Solo se califican trabajos completados.', 409)
  check(!await db.get('SELECT job_id FROM reviews WHERE job_id = ?', job.id),
    'Ya calificaste este trabajo.', 409)
  const stars = int(body.stars, 1, 5, 'Calificación')
  const text = str(body.body ?? '', 0, 800, 'Comentario')
  await db.run(`INSERT INTO reviews (job_id, provider_id, driver_id, stars, body, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`, job.id, job.provider_id, user.id, stars, text, now())
  return { ok: true }
}

const actions = Object.freeze({ quotes: quote, accept, status: advance, messages: message, incidents: report, review })

// Las escrituras entran con una transacción serializada de la capa HTTP.
// Se vuelven a leer estado, aprobación, cobertura y condiciones dentro de ella.
export async function jobsApi({ db, user, method, path, body, onCreated, demoActors, pilot }) {
  if (path !== '/api/jobs' && !path.startsWith('/api/jobs/')) return
  const profile = user.role === 'provider' ? await profileFor(db, user.id) : null
  if (path === '/api/jobs') {
    if (method === 'GET') return list(db, user, profile)
    if (method === 'POST') return create(db, user, body, onCreated)
    return
  }
  const match = /^\/api\/jobs\/([^/]+)(?:\/([^/]+))?$/.exec(path)
  if (!match) return
  const [, jobId, action] = match
  const reading = method === 'GET' && !action
  const addition = pilot && action === 'additions' && method === 'POST'
  if (!reading && !addition && !(method === 'POST' && action && Object.hasOwn(actions, action))) return
  // La suspensión interrumpe incluso el acceso por enlaces de trabajos ya asignados.
  requirePermission(user.role !== 'provider' || profile?.approved)
  const job = await db.get(selectJobs + ' WHERE j.id = ?', user.id, jobId)
  requireVisible(job)
  if (reading) return detail(db, user, job, profile, demoActors, pilot)
  if (addition) {
    const assigned = user.id === job.driver_id && body.action === 'accepted' && job.provider_id
      ? await profileFor(db, job.provider_id) : profile
    return changeOrder(db, user, job, body, assigned, hideContact)
  }
  return actions[action](db, user, job, body, profile)
}
