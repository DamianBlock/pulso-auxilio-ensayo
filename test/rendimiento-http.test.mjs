import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { start } from '../src/server.mjs'
import { inProcess } from './support/http.mjs'

const origin = 'https://rendimiento.invalid'
const metrics = '/api/admin/rendimiento'
const push = '/api/push'
const channels = { driver: 'cliente', provider: 'conductor' }

async function fixture(t, trial = false) {
  const app = await start({
    publicOrigin: origin, listen: false, pilot: !trial, trial, demo: trial, example: trial,
    filename: ':memory:', url: '', mail: null, pushEnv: {}
  })
  t.after(() => app.close())
  assert.equal(app.server.listening, false)
  function browser(token, channel) {
    const cookies = new Map()
    if (token) cookies.set(channel ? '__Host-dg-' + channel : 'sid', token)
    return async (path, expected = 200, body) => {
      const headers = { Host: new URL(origin).host, Origin: origin, 'Content-Type': 'application/json' }
      if (channel) headers['X-DaleGo-App'] = channel
      if (cookies.size) headers.Cookie = [...cookies].map(([k, v]) => k + '=' + v).join('; ')
      const res = await inProcess(app.server, new URL(path, 'http://127.0.0.1'), {
        method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      })
      for (const cookie of res.headers.getSetCookie()) {
        const [name, value] = cookie.split(';', 1)[0].split('=')
        if (value) cookies.set(name, value)
        else cookies.delete(name)
      }
      const payload = await res.json()
      assert.equal(res.status, expected, path + ' ' + (payload.error || ''))
      assert.equal(res.headers.get('cache-control'), 'no-store')
      if (expected !== 200) assert.deepEqual(Object.keys(payload), ['error'])
      return payload
    }
  }
  let suffix = 0
  async function existing(role) {
    const id = randomUUID(), token = randomBytes(32).toString('hex')
    const hash = createHash('sha256').update(token).digest('hex')
    await app.db.run('INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES (?,?,?,?,?,?)',
      id, role, 'Ficha privada', '+549381000096' + (++suffix), '!', new Date().toISOString())
    await app.db.run('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)',
      hash, id, new Date(Date.now() + 60000).toISOString())
    const api = browser(token, channels[role])
    const { user, legal } = await api('/api/state')
    assert.equal(user.id, id)
    assert.equal(legal.pending, true)
    const decision = { expected_user_id: id, version: legal.version, terms: true, privacy: true, marketing: false }
    if (role === 'provider') Object.assign(decision, {
      documentation: true, commercial: true, service: true, settings_at: legal.settings_at
    })
    return { id, api, accept: () => api('/api/pilot/consent', 200, decision) }
  }
  return { guest: browser(), existing, db: app.db }
}

test('Rendimiento HTTP · solo administración con acuerdos vigentes y GET sin parámetros', async t => {
  const { guest, existing } = await fixture(t)
  await guest(metrics, 401)
  const admin = await existing('admin')
  await admin.api(metrics, 403)
  await admin.accept()
  await admin.api(metrics, 405, {})
  await admin.api(metrics + '?user_id=otro', 400)
  for (const role of ['driver', 'provider']) {
    const participant = await existing(role)
    await participant.accept()
    await participant.api(metrics, 403)
  }
  const sample = await admin.api(metrics)
  assert.equal(sample.active, 3)
  assert.equal(sample.connected, 0)
  assert.equal(sample.requests, 6) // Estado y aceptación de cada cuenta.
  assert.equal(sample.clientErrors, 0)
  assert.equal(sample.series.reduce((a, b) => a + b, 0), 6)
  assert.doesNotMatch(JSON.stringify(sample), /Ficha privada|549381|user_id|token|session/i)
  assert.equal(JSON.stringify(sample).includes(admin.id), false)
  await guest('/healthz')
  assert.equal((await admin.api(metrics)).requests, sample.requests)
  await guest(push, 401)
  const next = await admin.api(metrics)
  assert.equal(next.requests, sample.requests + 1)
  assert.equal(next.clientErrors, 1)
  await admin.api('/api/logout', 200, {})
  await admin.api(metrics, 401)
})

test('Avisos HTTP · bloquea visitas, administración y cuentas con aceptación pendiente', async t => {
  const { guest, existing, db } = await fixture(t)
  await guest(push, 401)
  await guest(push, 401, {})
  for (const role of ['admin', 'driver', 'provider']) {
    const { id, api, accept } = await existing(role)
    const disable = { action: 'unsubscribe', expected_user_id: id }
    await api(push, 403)
    await api(push, 403, disable)
    await accept()
    if (role === 'admin') {
      await api(push, 403)
      await api(push, 403, disable)
    } else {
      const status = { enabled: false, publicKey: '', subscribed: false }
      assert.deepEqual(await api(push), status)
      await api(push + '?id=otro', 400)
      await api(push, 409, { ...disable, expected_user_id: randomUUID() })
      assert.deepEqual(await api(push, 200, disable), status)
    }
  }
  assert.deepEqual(await db.all('SELECT 1 FROM push_subscriptions'), [])
})

test('Ensayo web · el administrador ficticio no tiene rutas de rendimiento ni avisos del piloto', async t => {
  const { guest } = await fixture(t, true)
  assert.equal((await guest('/api/state')).trial, true)
  assert.equal((await guest('/api/demo', 200, { as: 'admin' })).user.role, 'admin')
  await guest(metrics, 404)
  await guest(push, 404)
})
