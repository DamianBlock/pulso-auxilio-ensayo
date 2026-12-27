import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../src/server.mjs'
import { documentos } from './support/documentos.mjs'
import { contractJob, createJob, fixture, offer, requestBody } from './support/http.mjs'

function registration(role, localPhone) {
  // Únicamente identidades ficticias en la base desechable de cada prueba.
  return {
    role, name: 'Persona de prueba', phone: localPhone,
    ...(role==='driver'?{dni:documentos.dni}:{}),
    password: 'Texto-para-pruebas-24',
  }
}

test('sin demo no hay acceso rápido. Alta, celular normalizado, sesión y cierre real', async t => {
  const { session } = await fixture(t, false)
  const visitor = await session()
  const publicState = await visitor.api('/api/state')
  assert.equal(publicState.demo, false)
  assert.equal(publicState.user, null)
  await visitor.denied('/api/demo', { as: 'admin' })
  await visitor.denied('/api/jobs', undefined, [401])
  await visitor.denied('/api/admin', undefined, [401])
  const identity = registration('driver', '0381 15 555-1201')
  await visitor.denied('/api/register', { ...identity, role: 'admin' })
  await visitor.denied('/api/register', { ...identity, password: 'muycorta' })
  const response = await visitor.raw('/api/register', identity)
  assert.equal(response.status, 200)
  assert.equal(response.body.user.role, 'driver')
  assert.equal(response.body.user.phone, '+5493815551201')
  assert.doesNotMatch(JSON.stringify(response.body), /password|Texto-para-pruebas/)
  assert.ok(visitor.cookie.startsWith('sid='))
  const cookie = response.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=(Lax|Strict)/i)
  const otherBrowser = await session()
  await otherBrowser.denied('/api/register', { ...identity, phone: '+54 9 381 5551201' })
  await otherBrowser.denied('/api/login', { phone: identity.phone, password: 'Otra contraseña' })
  const oldCookie = visitor.cookie
  await visitor.api('/api/logout', {})
  assert.equal((await visitor.api('/api/state')).user, null)
  assert.equal((await otherBrowser.raw('/api/jobs', undefined, { Cookie: oldCookie })).status, 401)
  const relogged = await visitor.api('/api/login', { phone: '3815551201', password: identity.password })
  assert.equal(relogged.user.id, response.body.user.id)
  assert.notEqual(visitor.cookie, oldCookie)
})

test('el origen y el contenido de las mutaciones importan. Los privilegios dependen del servidor', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const admin = await session('admin')
  const { settings, zones } = await driver.api('/api/state')
  const body = requestBody(zones[0])
  const foreign = await driver.raw('/api/jobs', body, { Origin: 'https://no-autorizado.invalid' })
  assert.equal(foreign.status, 403)
  const unexpected = await driver.raw('/api/jobs', body, { 'Content-Type': 'text/plain' })
  assert.ok([400, 415].includes(unexpected.status))
  await driver.denied('/api/jobs', [body], [400])
  await driver.denied('/api/jobs', { ...body, description: 'x'.repeat(33_000) }, [413])
  assert.equal((await driver.api('/api/jobs')).jobs.length, 0)
  await driver.denied('/api/admin', undefined, [403])
  await provider.denied('/api/admin', undefined, [403])
  await provider.denied('/api/admin/settings', { ...settings, commission_bps: 0 }, [403])
  await provider.denied('/api/admin/approve', { id: provider.user.id, approved: 1 }, [403])
  await driver.denied('/api/account', undefined, [403])
  await provider.denied('/api/jobs', { ...body, role: 'driver' }, [403])
  await admin.denied('/api/jobs', body, [403])
  assert.equal((await admin.api('/api/state')).settings.commission_bps, 1000)
})

test('la demo es local y descartable. El modo de producción requiere HTTPS y motor remoto', async () => {
  const base = { listen: false, filename: ':memory:', url: '' }
  await assert.rejects(start({ ...base, demo: true, host: '0.0.0.0' }), /demo/)
  await assert.rejects(start({ ...base, demo: true, production: true }), /demo/)
  await assert.rejects(start({ ...base, production: true }), /HTTPS/)
  await assert.rejects(start({ ...base, production: true, publicOrigin: 'https://piloto.invalid' }), /PostgreSQL/)
})

test('estado público y comprobación de salud sin datos privados ni caché. Solo se sirven recursos públicos', async t => {
  const { session } = await fixture(t)
  const visitor = await session()
  assert.deepEqual(await visitor.api('/healthz'), { ok: true })
  const { body, headers } = await visitor.raw('/api/state')
  assert.equal(body.user, null)
  assert.equal(body.profile, null)
  assert.deepEqual(body.exemptions, [])
  assert.equal(headers.get('cache-control'), 'no-store')
  assert.equal(headers.get('x-content-type-options'), 'nosniff')
  assert.match(headers.get('content-security-policy'), /frame-ancestors 'none'/)
  await visitor.denied('/src/server.mjs', undefined, [404])
  await visitor.denied('/db/001.sql', undefined, [404])
})

test('solo los participantes contratados conocen dirección y contacto. Cada oferente ve su propia oferta', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const anotherProvider = await session('second')
  const outsider = await session()
  await outsider.api('/api/register', registration('driver', '381 555-1202'))
  const job = await createJob(driver, {
    description: 'Rueda trasera. Mi celular es ' + driver.user.phone + ', mi correo es correo@prueba.invalid',
  })
  await outsider.denied(job, undefined, [403, 404])
  assert.equal((await outsider.api('/api/jobs')).jobs.length, 0)
  const { id } = await provider.api(job + '/quotes', { ...offer, note: 'Consulta al ' + provider.user.phone })
  await anotherProvider.api(job + '/quotes', { ...offer, note: 'Oferta privada del competidor' })
  const preview = await provider.api(job)
  const listing = await provider.api('/api/jobs')
  for (const item of [listing.jobs[0], preview.job]) {
    for (const field of ['address', 'lat', 'lon', 'driver_id', 'counterparty_phone']) {
      assert.ok(item[field] == null, 'Dato privado visible antes de contratar: ' + field)
    }
  }
  const rawPreview = JSON.stringify([listing, preview])
  for (const secret of ['Referencia privada 927', driver.user.id, driver.user.phone, 'correo@prueba.invalid',
    'Oferta privada del competidor']) {
    assert.ok(!rawPreview.includes(secret), 'La vista previa expone información de terceros')
  }
  assert.equal(preview.quotes.length, 1)
  assert.equal(preview.quotes[0].id, id)
  assert.ok(!JSON.stringify(await driver.api(job)).includes(provider.user.phone))
  await outsider.denied(job + '/accept', { quote_id: id, payment: 'cash' }, [403, 404])
  await provider.denied(job + '/messages', { body: 'Antes del contrato' })
  await driver.api(job + '/accept', { quote_id: id, payment: 'cash' })
  const confirmed = await provider.api(job)
  assert.match(confirmed.job.address, /Referencia privada 927/)
  assert.equal(confirmed.job.counterparty_phone, driver.user.phone)
  assert.equal((await driver.api(job)).job.counterparty_phone, provider.user.phone)
  assert.equal((await anotherProvider.api('/api/jobs')).jobs.length, 0)
  await anotherProvider.denied(job, undefined, [403, 404])
  await anotherProvider.denied(job + '/status', { status: 'en_route' })
  await outsider.denied(job + '/messages', { body: 'No participo' }, [403, 404])
  await outsider.denied(job + '/incidents', { body: 'No participo' }, [403, 404])
  assert.equal((await driver.api(job)).messages.length, 0)
  await driver.api(job + '/status', { status: 'cancelled' })
  const cancelled = (await provider.api(job)).job
  for (const field of ['address', 'lat', 'lon', 'driver_id', 'counterparty_phone', 'driver_name']) {
    assert.ok(cancelled[field] == null, 'Dato privado tras cancelar: ' + field)
  }
  assert.ok(!JSON.stringify(await driver.api(job)).includes(provider.user.phone))
  await provider.denied(job + '/messages', { body: 'Mensaje al pedido cancelado' }, [409])
})

test('aprobación, servicio, distancia y disponibilidad limitan la recepción de pedidos', async t => {
  const { session } = await fixture(t)
  const admin = await session('admin')
  const driver = await session('driver')
  const candidate = await session()
  const { user } = await candidate.api('/api/register', registration('provider', '381 555-1203'))
  const { zones } = await driver.api('/api/state')
  const zone = zones[0]
  const profile = {
    zone_id: zone.id, lat: zone.lat, lon: zone.lon, services: ['tire'],
    radius_km: 1, available: 1, schedule: 'Lunes a sábado de 8 a 18', bio: 'Auxilio en zona norte',
  }
  await candidate.api('/api/profile', { ...profile, documents: documentos })
  const job = await createJob(driver)
  const count = async () => (await candidate.api('/api/jobs')).jobs.length
  assert.equal(await count(), 0)
  await candidate.denied(job + '/quotes', offer)
  await admin.api('/api/admin/approve', { id: user.id, approved: 1, documents_reviewed:true })
  assert.equal(await count(), 1)
  for (const patch of [{ available: 0 }, { lat: zone.lat + 0.015 }]) {
    await candidate.api('/api/profile', { ...profile, ...patch })
    assert.equal(await count(), 0)
    await candidate.denied(job + '/quotes', offer)
  }
  await candidate.api('/api/profile', { ...profile, services: ['battery'] })
  assert.equal((await candidate.api('/api/state')).profile.approved, 0)
  await admin.api('/api/admin/approve', { id: user.id, approved: 1, documents_reviewed:true })
  assert.equal(await count(), 0)
  await candidate.denied(job + '/quotes', offer)
  await candidate.api('/api/profile', profile)
  assert.equal(await count(), 0)
  await admin.api('/api/admin/approve', { id: user.id, approved: 1, documents_reviewed:true })
  assert.equal(await count(), 1)
  const { id } = await candidate.api(job + '/quotes', offer)
  await admin.api('/api/admin/approve', { id: user.id, approved: 0 })
  assert.equal(await count(), 0)
  await driver.denied(job + '/accept', { quote_id: id, payment: 'cash' })
  const saved = (await candidate.api('/api/state')).profile
  assert.equal(saved.approved, 0)
})

test('la cobertura, los importes, el pago y las transiciones se validan antes de cambiar datos', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const { zones } = await driver.api('/api/state')
  for (const patch of [{ lat: 100 }, { lon: 0 }, { service: 'inexistente' }, { address: '' }]) {
    await driver.denied('/api/jobs', requestBody(zones[0], patch))
  }
  assert.equal((await driver.api('/api/jobs')).jobs.length, 0)
  const job = await createJob(driver)
  for (const invalid of [{ travel: -1 }, { labor: 100.25 }, { other: 25, note: '' }, { eta_min: 0 }]) {
    await provider.denied(job + '/quotes', { ...offer, ...invalid })
  }
  assert.equal((await driver.api(job)).quotes.length, 0)
  const { id } = await provider.api(job + '/quotes', offer)
  await driver.denied(job + '/accept', { quote_id: id, payment: 'card' })
  assert.equal((await driver.api(job)).contract, null)
  await driver.api(job + '/accept', { quote_id: id, payment: 'cash' })
  await provider.denied(job + '/status', { status: 'completed' })
  await driver.denied(job + '/status', { status: 'en_route' })
  await driver.denied(job + '/review', { stars: 5, body: 'Aún no terminó.' })
  await driver.api(job + '/status', { status: 'cancelled' })
  await provider.denied(job + '/status', { status: 'en_route' })
  assert.equal((await driver.api(job)).job.status, 'cancelled')
  assert.equal((await provider.api('/api/account')).balance, 0)

  const maxAmount = { ...offer, travel: 0, labor: Number.MAX_SAFE_INTEGER, parts: 0 }
  const reserved = await createJob(driver)
  const large = await contractJob(driver, provider, reserved, 'cash', maxAmount)
  assert.equal(large.total, Number.MAX_SAFE_INTEGER)
  const following = await createJob(driver)
  const quote = await provider.api(following + '/quotes', offer)
  const decision = { quote_id: quote.id, payment: 'transfer' }
  await driver.denied(following + '/accept', decision, [409])
  assert.equal((await driver.api(following)).job.status, 'open')
  await driver.api(reserved + '/status', { status: 'cancelled' })
  await driver.api(following + '/accept', decision)
})

test('el incidente solo se muestra al denunciante y al administrador. La resolución requiere permisos', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const admin = await session('admin')
  const job = await createJob(driver)
  await contractJob(driver, provider, job)
  const detail = 'Demora sin aviso durante el traslado.'
  await driver.api(job + '/incidents', { body: detail })
  assert.equal((await driver.api(job)).incidents[0].body, detail)
  assert.ok(!JSON.stringify(await provider.api(job)).includes(detail))
  const incident = (await admin.api('/api/admin')).incidents[0]
  assert.equal(incident.body, detail)
  const reply = { id: incident.id, resolution: 'Se verificó la demora y se acordó la nueva hora.' }
  await provider.denied('/api/admin/resolve', reply, [403])
  await driver.denied('/api/admin/resolve', reply, [403])
  await admin.api('/api/admin/resolve', reply)
  assert.equal((await driver.api(job)).incidents[0].resolution, reply.resolution)
  assert.ok(!JSON.stringify(await provider.api(job)).includes(reply.resolution))
})
