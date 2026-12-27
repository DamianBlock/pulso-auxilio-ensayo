import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fixture, requestBody, contractJob } from './support/http.mjs'

const jobs = '/api/jobs'

test('los reintentos simultáneos normalizados crean un solo pedido y un solo evento', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const anotherSession = await session('driver')
  const zone = (await driver.api('/api/state')).zones[0]
  const body = requestBody(zone, { request_id: randomUUID(), address: 'Portón verde' })
  const variant = { ...body, request_id: body.request_id.toUpperCase(), personal_provider_id: '',
    address: '  ' + body.address.normalize('NFD') + ' ', vehicle: ' ' + body.vehicle }
  const results = await Promise.all([
    driver.api(jobs, body), anotherSession.api(jobs, variant), driver.api(jobs, body)
  ])
  const id = results[0].id
  assert.ok(id)
  for (const result of results) assert.deepEqual(result, { id })
  assert.deepEqual((await driver.api(jobs)).jobs.map(row => row.id), [id])
  assert.deepEqual((await driver.api(jobs + '/' + id)).events.map(row => row.status), ['open'])
  for (const actor of [driver, await session('provider'), await session('admin')]) {
    for (const path of [jobs, jobs + '/' + id]) {
      const response = JSON.stringify(await actor.api(path))
      assert.ok(!response.includes(body.request_id) && !response.includes('request_id'))
    }
  }
})

test('el reintento recupera un pedido contratado aunque la zona esté pausada y no cambia su historial', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const admin = await session('admin')
  const zone = (await driver.api('/api/state')).zones[0]
  const body = requestBody(zone, { request_id: randomUUID() })
  const initial = await driver.api(jobs, body)
  const path = jobs + '/' + initial.id
  const contract = await contractJob(driver, provider, path)
  await admin.api('/api/admin/zones', { ...zone, active: 0 })
  await driver.denied(jobs, { ...body, request_id: randomUUID() }, [400])
  assert.deepEqual(await driver.api(jobs, body), initial)
  await driver.api(path + '/status', { status: 'cancelled' })
  assert.deepEqual(await driver.api(jobs, body), initial)
  const after = await driver.api(path)
  assert.deepEqual(after.contract, contract)
  assert.deepEqual(after.events.map(row => row.status), ['open', 'accepted', 'cancelled'])
})

test('la misma clave con datos distintos da conflicto aunque los envíos sean simultáneos', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const { zones } = await driver.api('/api/state')
  const body = requestBody(zones[0], { request_id: randomUUID() })
  const attempts = [body, { ...body, vehicle: 'Fiat Cronos' }]
  const results = await Promise.all(attempts.map(input => driver.raw(jobs, input)))
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
  const winner = results.findIndex(r => r.status === 200)
  const stored = attempts[winner]
  for (const change of [
    { zone_id: zones[1].id }, { service: 'battery' }, { lat: body.lat + 0.001 }, { lon: body.lon + 0.001 },
    { vehicle: 'Fiat Uno' }, { description: 'Otro problema' }, { address: 'Portón azul' },
    { personal_provider_id: randomUUID() }
  ]) {
    const error = await driver.denied(jobs, { ...stored, ...change }, [409])
    assert.ok(!JSON.stringify(error).includes(body.request_id))
  }
  assert.deepEqual(await driver.api(jobs, stored), results[winner].body)
  assert.deepEqual((await driver.api(jobs)).jobs.map(row => row.vehicle), [stored.vehicle])
})

test('la clave pertenece al conductor autenticado y ningún otro rol puede recuperarla', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const other = await session()
  await other.api('/api/register', { role: 'driver', name: 'Otro conductor', dni:'00000002',
    phone: '3815551209', password: 'Ensayo-reintento-24' })
  const zone = (await driver.api('/api/state')).zones[0]
  const body = requestBody(zone, { request_id: randomUUID() })
  const initial = await driver.api(jobs, body)
  await (await session()).denied(jobs, body, [401])
  for (const role of ['provider', 'admin']) await (await session(role)).denied(jobs, body, [403])
  const second = await other.api(jobs, { ...body, driver_id: driver.user.id })
  assert.notEqual(second.id, initial.id)
  assert.deepEqual(await other.api(jobs, body), second)
  await other.denied(jobs + '/' + initial.id, undefined, [404])
  await driver.denied(jobs + '/' + second.id, undefined, [404])
})

test('solo se admiten claves UUID v4, los errores no las consumen y sigue siendo opcional enviarlas', async t => {
  const { session } = await fixture(t)
  const driver = await session('driver')
  const zone = (await driver.api('/api/state')).zones[0]
  const body = requestBody(zone)
  for (const request_id of [null, 1, '', [randomUUID()], 'incorrecto',
    'abcde123-1234-1234-8abc-123456789abc', 'abcde123-1234-4234-0abc-123456789abc']) {
    await driver.denied(jobs, { ...body, request_id }, [400])
  }
  const request_id = randomUUID()
  await driver.denied(jobs, { ...body, request_id, lat: 0 }, [400])
  await driver.api(jobs, { ...body, request_id })
  const first = await driver.api(jobs, body)
  const second = await driver.api(jobs, body)
  assert.notEqual(first.id, second.id)
  assert.equal((await driver.api(jobs)).jobs.length, 3)
})
