import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contractJob, createJob, fixture, offer, requestBody } from './support/http.mjs'

function rules(settings, patch = {}) {
  const { commission_bps, commission_enabled, cash_enabled, transfer_enabled,
    free_registration, registration_cents, monthly_cents, promo_until } = settings
  return { commission_bps, commission_enabled, cash_enabled, transfer_enabled,
    free_registration, registration_cents, monthly_cents, promo_until, ...patch }
}

test('el conductor compara ofertas, contrata, conversa y califica. La plataforma contabiliza y concilia', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const first = await session('provider')
  const second = await session('second')
  const admin = await session('admin')
  const { settings } = await admin.api('/api/state')
  assert.equal(settings.commission_bps, 1000)
  assert.equal(settings.commission_enabled, 1)
  assert.equal(settings.free_registration, 1)
  assert.equal(settings.registration_cents, 0)
  assert.equal(settings.monthly_cents, 0)
  const job = await createJob(driver)
  const { id: selected } = await first.api(job + '/quotes', offer)
  await second.api(job + '/quotes', { ...offer, labor: 2_600_000, eta_min: 18 })
  const { quotes } = await driver.api(job)
  assert.deepEqual(quotes.map(q => q.total).sort((a, b) => a - b), [5_000_000, 5_100_000])
  assert.ok(quotes.every(q => q.provider_name && q.eta_min))
  await driver.api(job + '/accept', { quote_id: selected, payment: 'transfer' })
  await admin.api('/api/admin/settings', rules(settings, { commission_bps: 1500 }))
  const booked = await first.api(job)
  assert.equal(booked.job.status, 'accepted')
  assert.equal(booked.contract.payment, 'transfer')
  assert.equal(booked.contract.terms.commission_bps, 1000)
  assert.equal(booked.contract.base, 3_500_000)
  assert.equal(booked.contract.total, 5_000_000)
  assert.equal(booked.contract.commission, 350_000)
  assert.equal((await first.api('/api/account')).balance, 0)
  await driver.api(job + '/messages', { body: 'Estoy junto a la plaza.' })
  await first.api(job + '/messages', { body: 'En camino.' })
  const chat = await driver.api(job)
  assert.deepEqual(chat.messages.map(m => m.body), ['Estoy junto a la plaza.', 'En camino.'])
  assert.ok(chat.messages.every(m => m.actor_name))
  assert.ok(chat.messages[0].created_at < chat.messages[1].created_at)
  const steps = ['en_route', 'arrived', 'working', 'completed']
  for (const status of steps) await first.api(job + '/status', { status })
  await first.denied(job + '/status', { status: 'completed' }, [409])
  const closed = await driver.api(job)
  assert.deepEqual(closed.events.map(event => event.status), ['open', 'accepted', ...steps])
  assert.equal(closed.contract.terms.commission_bps, 1000)
  await driver.api(job + '/review', { stars: 5, body: 'Llegó a tiempo.' })
  await driver.denied(job + '/review', { stars: 4, body: 'Segundo intento.' }, [409])
  assert.equal((await first.api(job)).review.stars, 5)

  const account = await first.api('/api/account')
  assert.equal(account.balance, 350_000)
  assert.equal(account.ledger.length, 1)
  assert.equal(account.ledger[0].kind, 'charge')
  assert.equal(account.ledger[0].amount, 350_000)
  const { metrics, providers } = await admin.api('/api/admin')
  assert.equal(metrics.completed, 1)
  assert.equal(metrics.volume, 5_000_000)
  assert.equal(metrics.commission, 350_000)
  assert.equal(metrics.balance, 350_000)
  const summary = providers.find(p => p.id === first.user.id)
  assert.equal(summary.review_count, 1)
  assert.equal(summary.rating, 5)
  const payment = { provider_id: first.user.id, amount: 350_000, note: 'Cobro conciliado en prueba' }
  await admin.denied('/api/admin/payment', { ...payment, amount: 350_001 }, [409])
  await admin.api('/api/admin/payment', payment)
  await admin.denied('/api/admin/payment', payment, [409])
  const paid = await first.api('/api/account')
  assert.equal(paid.balance, 0)
  assert.equal(paid.ledger.find(item => item.kind === 'payment').amount, -350_000)
  assert.equal((await admin.api('/api/admin')).metrics.balance, 0)
  assert.equal((await second.api('/api/account')).balance, 0)
})

test('una exención acreditada solo afecta al encargo personal que se dirige a ese prestador', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const second = await session('second')
  const admin = await session('admin')
  const { zones } = await driver.api('/api/state')
  const personal = { personal_provider_id: provider.user.id }
  await provider.api('/api/exemptions', {
    phone: driver.user.phone, evidence: 'Reserva anterior al piloto en el canal propio. Referencia A-102.',
  })
  await driver.denied('/api/jobs', requestBody(zones[0], personal))
  const { exemptions } = await admin.api('/api/admin')
  const exemption = exemptions.find(row => row.provider_id === provider.user.id)
  assert.equal(exemption.approved, 0)
  await admin.api('/api/admin/exemption', { id: exemption.id, approved: 1 })
  const direct = await createJob(driver, personal)
  assert.equal((await second.api('/api/jobs')).jobs.length, 0)
  await second.denied(direct + '/quotes', offer, [403, 404, 409])
  const personalContract = await contractJob(driver, provider, direct)
  assert.equal(personalContract.base, 3_500_000)
  assert.equal(personalContract.commission, 0)
  assert.equal(personalContract.terms.exemption_reason, 'personal')
  assert.equal(personalContract.terms.exemption_id, exemption.id)
  await driver.api(direct + '/status', { status: 'cancelled' })
  const regular = await createJob(driver)
  const marketContract = await contractJob(driver, provider, regular)
  assert.equal(marketContract.commission, 350_000)
  assert.equal(marketContract.terms.exemption_reason, null)
  assert.equal((await provider.api('/api/account')).ledger.length, 0)
  await driver.api(regular + '/status', { status: 'cancelled' })
  const pending = await createJob(driver, personal)
  const pendingQuote = await provider.api(pending + '/quotes', offer)
  await admin.api('/api/admin/exemption', { id: exemption.id, approved: 0 })
  await provider.denied(pending, undefined, [404])
  await driver.denied(pending + '/accept', { quote_id: pendingQuote.id, payment: 'cash' }, [409])
  assert.equal((await driver.api(pending)).contract, null)
  assert.deepEqual((await driver.api(direct)).contract, personalContract)
})

test('al contratar se congelan tarifa, promoción y medios de pago, incluso si cambian antes de la finalización', async t => {
  const { session } = await fixture(t)
  const admin = await session('admin')
  const driver = await session('driver')
  const provider = await session('provider')
  const { settings } = await admin.api('/api/state')
  const job = await createJob(driver)
  const { id } = await provider.api(job + '/quotes', offer)
  await admin.api('/api/admin/settings', rules(settings, { commission_bps: 1250, cash_enabled: 0 }))
  await driver.denied(job + '/accept', { quote_id: id, payment: 'cash' })
  await driver.api(job + '/accept', { quote_id: id, payment: 'transfer' })
  const { contract } = await driver.api(job)
  assert.equal(contract.commission, 437_500)
  assert.equal(contract.terms.cash_enabled, 0)
  await driver.api(job + '/status', { status: 'cancelled' })

  for (const [patch, reason] of [
    [{ commission_enabled: 0 }, 'disabled'],
    [{ promo_until: new Date(Date.now() + 86400000).toISOString() }, 'promotion'],
  ]) {
    await admin.api('/api/admin/settings', rules(settings, patch))
    const exemptJob = await createJob(driver)
    const snapshot = await contractJob(driver, provider, exemptJob)
    assert.equal(snapshot.terms.exemption_reason, reason)
    assert.equal(snapshot.total, offer.travel + offer.labor + offer.parts)
    assert.equal(snapshot.commission, 0)
    await driver.api(exemptJob + '/status', { status: 'cancelled' })
  }
  assert.deepEqual((await driver.api(job)).contract, contract)
})

test('alta con tarifa requiere aceptar la versión vigente. El registro de conductor sigue siendo independiente', async t => {
  const { session } = await fixture(t)
  const admin = await session('admin')
  const { settings } = await admin.api('/api/state')
  await admin.denied('/api/admin/settings', rules(settings, { cash_enabled: 0, transfer_enabled: 0 }))
  await admin.denied('/api/admin/settings', rules(settings, { commission_bps: -1 }))
  await admin.denied('/api/admin/settings', rules(settings, { registration_cents: 20, free_registration: 1 }))
  await admin.api('/api/admin/settings', rules(settings, {
    registration_cents: 10_000, free_registration: 0, monthly_cents: 2500,
  }))
  const applicant = await session()
  const identity = { role: 'provider', name: 'Perfil de prueba', phone: '3815551204', password: 'Ensayo-de-alta-24' }
  await applicant.denied('/api/register', identity, [409])
  await applicant.denied('/api/register', { ...identity, terms_at: '2000-01-01T00:00:00.000Z' }, [409])
  const current = (await applicant.api('/api/state')).settings
  assert.equal(current.commission_bps, 1000)
  assert.equal(current.registration_cents, 10_000)
  assert.equal(current.monthly_cents, 2500)
  await applicant.api('/api/register', { ...identity, terms_at: current.updated_at })
  const driver = await session()
  await driver.api('/api/register', { ...identity, role: 'driver', phone: '3815551205', dni:'00000003' })
  assert.equal((await driver.api('/api/state')).user.role, 'driver')
})

test('una zona nueva se puede habilitar y pausar. El historial permanece consultable al pausarla', async t => {
  const { session } = await fixture(t)
  const admin = await session('admin')
  const driver = await session('driver')
  const provider = await session('provider')
  const config = {
    name: 'Localidad de ensayo', department: 'Departamento de ensayo', province: 'Tucumán',
    country: 'Argentina', lat: -26.75, lon: -65.26, radius_km: 4, active: 1,
  }
  await admin.api('/api/admin/zones', config)
  await admin.denied('/api/admin/zones', config, [409])
  const zone = (await driver.api('/api/state')).zones.find(z => z.name === config.name)
  assert.ok(zone?.id)
  const { id } = await driver.api('/api/jobs', requestBody(zone, { lat: zone.lat + 0.02 }))
  const path = '/api/jobs/' + id
  const proposal = await provider.api(path + '/quotes', offer)
  await admin.api('/api/admin/zones', { ...zone, radius_km: 1 })
  await provider.denied(path, undefined, [404])
  await driver.denied(path + '/accept', { quote_id: proposal.id, payment: 'cash' }, [409])
  await admin.api('/api/admin/zones', { ...zone, active: 0 })
  assert.ok(!(await driver.api('/api/state')).zones.some(z => z.id === zone.id))
  await driver.denied('/api/jobs', requestBody(zone))
  assert.equal((await driver.api('/api/jobs/' + id)).job.zone_id, zone.id)
  assert.equal((await admin.api('/api/admin')).audit.filter(row => row.action === 'zones').length, 3)
})

test('dos aceptaciones simultáneas tienen un único ganador y dos cierres generan un solo cargo', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const providers = [await session('provider'), await session('second')]
  const job = await createJob(driver)
  const quotes = await Promise.all(providers.map(p => p.api(job + '/quotes', offer)))
  const decisions = await Promise.all(quotes.map(q => driver.raw(job + '/accept', {
    quote_id: q.id, payment: 'cash',
  })))
  assert.deepEqual(decisions.map(r => r.status).sort(), [200, 409])
  const winner = decisions.findIndex(r => r.status === 200)
  const provider = providers[winner]
  assert.equal((await driver.api(job)).contract.quote_id, quotes[winner].id)
  for (const status of ['en_route', 'arrived', 'working']) {
    await provider.api(job + '/status', { status })
  }
  const finishes = await Promise.all([0, 1].map(() => provider.raw(job + '/status', { status: 'completed' })))
  assert.deepEqual(finishes.map(r => r.status).sort(), [200, 409])
  assert.equal((await provider.api('/api/account')).ledger.length, 1)
  assert.equal((await providers[1 - winner].api('/api/account')).balance, 0)
})
