import assert from 'node:assert/strict'
import { request } from 'node:http'
import { duplexPair } from 'node:stream'
import { start } from '../../src/server.mjs'

const network = process.env.AUXILIO_TEST_NETWORK === '1'

// En entornos sin acceso a loopback conectamos los dos extremos de HTTP/1.1
// mediante streams. Se ejecutan los parsers de Node y el servidor completo.
export async function inProcess(server, url, { method, headers, body, signal }) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method, headers, signal,
      createConnection() {
        const [clientSide, serverSide] = duplexPair()
        Object.assign(serverSide, { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1' })
        server.emit('connection', serverSide)
        return clientSide
      },
    }, async res => {
      try {
        const headers = new Headers()
        for (let i = 0; i < res.rawHeaders.length; i += 2) {
          headers.append(res.rawHeaders[i], res.rawHeaders[i + 1])
        }
        const chunks = []
        for await (const chunk of res) chunks.push(chunk)
        resolve(new Response(chunks.length ? Buffer.concat(chunks) : null, {
          status: res.statusCode, headers,
        }))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
    req.end(body)
  })
}

export async function fixture(t, demo = true, example = false, { consultasSha256, admin } = {}) {
  const app = await start({ filename: ':memory:', url: '', port: 0, demo, example, listen: network, consultasSha256, admin })
  t.after(() => app.close())

  async function session(as) {
    let cookie = '', visit = ''
    async function raw(path, data, overrides = {}) {
      const headers = { Origin: app.origin, 'Content-Type': 'application/json' }
      if (cookie || visit) headers.Cookie = [cookie,visit].filter(Boolean).join('; ')
      const method = data === undefined ? 'GET' : 'POST'
      const options = {
        method, headers: { ...headers, ...overrides },
        body: data === undefined ? undefined : JSON.stringify(data),
        signal: AbortSignal.timeout(10_000), redirect: 'manual',
      }
      const url = new URL(path, app.origin)
      assert.equal(url.origin, app.origin)
      const response = network ? await fetch(url, options) : await inProcess(app.server, url, options)
      for (const item of response.headers.getSetCookie()) {
        if (item.startsWith('sid=')) cookie = item.split(';', 1)[0]
        if (item.startsWith('dgVisita=')) visit = item.includes('Max-Age=0') ? '' : item.split(';', 1)[0]
      }
      const body = await response.json()
      return { status: response.status, headers: response.headers, body }
    }
    async function api(path, data) {
      const { status, body } = await raw(path, data)
      assert.equal(status, 200, path + ' respondió ' + status + ': ' + body?.error)
      return body
    }
    async function denied(path, data, statuses = [400, 401, 403, 404, 409, 422]) {
      const { status, body } = await raw(path, data)
      assert.ok(statuses.includes(status), path + ' debió rechazarse, respondió ' + status)
      assert.ok(typeof body.error === 'string' && body.error.length)
      assert.ok(!body.stack)
      return body
    }
    const client = { raw, api, denied, get cookie() { return cookie } }
    if (as) client.user = (await api('/api/demo', { as })).user
    return client
  }
  return { session, db: app.db }
}

export function requestBody(zone, overrides = {}) {
  return {
    zone_id: zone.id, service: 'tire', vehicle: 'Fiat Palio 2014',
    address: 'Referencia privada 927, portón verde',
    description: 'Rueda delantera pinchada. Tengo rueda de auxilio.',
    lat: zone.lat, lon: zone.lon, ...overrides,
  }
}

export const offer = Object.freeze({
  travel: 1_000_000, labor: 2_500_000, parts: 1_500_000,
  materials: 0, other: 0, extra: 0, note: 'Incluye el repuesto', eta_min: 24,
})

export async function createJob(driver, overrides = {}) {
  const state = await driver.api('/api/state')
  const values = requestBody(state.zones.find(zone => zone.active), overrides)
  const { id } = await driver.api('/api/jobs', values)
  assert.ok(id)
  return '/api/jobs/' + id
}

export async function contractJob(driver, provider, job, payment = 'cash', quote = offer) {
  const { id } = await provider.api(job + '/quotes', quote)
  await driver.api(job + '/accept', { quote_id: id, payment })
  return (await driver.api(job)).contract
}
