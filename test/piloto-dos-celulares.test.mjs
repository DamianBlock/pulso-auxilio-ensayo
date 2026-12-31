import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { start } from '../src/server.mjs'
import { ejemploDocumental } from '../src/identidad.mjs'
import { inProcess, offer, requestBody } from './support/http.mjs'
import { verificarCuenta, renovarFicha } from './support/verificacion.mjs'

const publicOrigin = 'https://prueba.invalid'

// Dos navegadores sin cookies compartidas. El proxy termina HTTPS y las
// solicitudes de esta prueba viajan por streams internos, sin abrir puertos.
function celular(app, tipo) {
  const jar = new Map()
  return async (path, data, expected = 200, cuenta) => {
    const headers = {
      Host: new URL(publicOrigin).host, Origin: publicOrigin,
      'Content-Type': 'application/json'
    }
    if (tipo) headers['X-DaleGo-App'] = tipo
    if (cuenta) headers['X-DaleGo-Cuenta'] = cuenta
    if (jar.size) headers.Cookie = [...jar.values()].join('; ')
    const response = await inProcess(app.server, new URL(path, 'http://127.0.0.1'), {
      method: data === undefined ? 'GET' : 'POST', headers,
      body: JSON.stringify(data), signal: AbortSignal.timeout(15000)
    })
    const result = await response.json()
    assert.equal(response.status, expected, tipo + ' ' + path + ' ' + (result.error || response.status))
    const cookies = response.headers.getSetCookie()
    if (expected !== 200) assert.deepEqual(cookies, [])
    for (const cookie of cookies) {
      const pair = cookie.split(';', 1)[0]
      const [name, value] = pair.split('=')
      assert.equal(name, tipo ? '__Host-dg-' + tipo : 'sid')
      assert.match(cookie, /; Secure(?:;|$)/i)
      assert.match(cookie, /; HttpOnly(?:;|$)/i)
      assert.match(cookie, /; SameSite=Strict(?:;|$)/i)
      assert.match(cookie, /; Path=\/(?:;|$)/i)
      if (value) jar.set(name, pair)
      else jar.delete(name)
    }
    return result
  }
}

async function cuenta(db, role, phone) {
  const password = randomBytes(16).toString('hex')
  const salt = randomBytes(32).toString('hex')
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 })
  await db.run(`INSERT INTO users(id, role, name, phone, password_hash, created_at, dni_hash)
    VALUES (?,?,?,?,?,?,?)`, randomUUID(), role, 'Prueba ' + role, phone,
    salt + ':' + hash.toString('hex'), new Date().toISOString(), role === 'driver' ? 'ficticio' : null)
  return { phone, password }
}

test('Piloto comparte pedido, presupuesto, contrato y cierre entre dos celulares con sesiones independientes', async t => {
  const app = await start({ pilot: true, publicOrigin, filename: ':memory:', url: '', listen: false })
  t.after(() => app.close())
  const cliente = celular(app, 'cliente')
  const conductor = celular(app, 'conductor')
  const inicio = await cliente('/api/state')
  assert.equal(inicio.pilot, true)
  assert.equal(inicio.demo, false)
  assert.equal(inicio.user, null)
  await cliente('/api/demo', { as: 'driver' }, 403)
  await conductor('/api/demo', { as: 'admin' }, 403)
  const pasajero = await cuenta(app.db, 'driver', '+5493810000201')
  const prestador = await cuenta(app.db, 'provider', '+5493810000202')
  const zone = inicio.zones.find(z => z.active)
  const { id } = await app.db.get('SELECT id FROM users WHERE phone = ?', prestador.phone)
  await app.db.run(`INSERT INTO providers(id, services, zone_id, lat, lon, radius_km, schedule,
    available, approved, bio, vehicle_types, transport, documentation)
    VALUES (?, '["maintenance"]', ?, ?, ?, 20, 'Todo el día', 1, 1, '', '["car","moto"]', 'moto', ?)`,
    id, zone.id, zone.lat, zone.lon, ejemploDocumental())

  await cliente('/api/login', prestador, 403)
  assert.equal((await cliente('/api/login', pasajero)).user.role, 'driver')
  await conductor('/api/jobs', undefined, 401)
  assert.equal((await conductor('/api/login', prestador)).user.id, id)
  // Las dos cuentas ya existían antes de incorporar las aceptaciones.
  const clientePendiente = await cliente('/api/state')
  const conductorPendiente = await conductor('/api/state')
  assert.equal(clientePendiente.legal.pending, true)
  assert.equal(conductorPendiente.legal.pending, true)
  assert.equal(conductorPendiente.profile, null)
  // El titular puede solicitar sus datos sin aceptar una versión nueva.
  const privacy=await cliente('/api/pilot/privacy',{request_type:'acceso'})
  assert.equal((await cliente('/api/pilot/privacy')).items[0].id,privacy.id)
  assert.deepEqual((await conductor('/api/pilot/privacy')).items,[])
  await cliente('/api/admin/privacy',undefined,403)
  await cliente('/api/jobs', requestBody(zone), 403)
  await conductor('/api/jobs', undefined, 403)
  const general = { version: clientePendiente.legal.version, terms: true, privacy: true, marketing: false }
  await cliente('/api/pilot/consent', { ...general, expected_user_id: clientePendiente.user.id })
  assert.equal((await conductor('/api/state')).legal.pending, true)
  const professional = {
    ...general, expected_user_id: id, version: conductorPendiente.legal.version,
    settings_at: conductorPendiente.legal.settings_at, documentation: true, commercial: true, service: true
  }
  await conductor('/api/pilot/consent', { ...professional, commercial: false }, 400)
  await conductor('/api/pilot/consent', { ...professional, settings_at: 'anterior' }, 409)
  await conductor('/api/pilot/consent', professional)
  assert.equal((await conductor('/api/state')).profile.transport, 'moto')
  await cliente('/api/admin/consultas', undefined, 403)
  await conductor('/api/admin/consultas', undefined, 403)

  const admin = celular(app)
  const titular = await cuenta(app.db, 'admin', '+5493810000203')
  const { user } = await admin('/api/login', titular)
  await admin('/api/pilot/consent', { ...general, expected_user_id: user.id })
  await verificarCuenta(cliente, admin)
  await renovarFicha(conductor, admin)

  const solicitud = requestBody(zone, {
    service: 'maintenance', vehicle_type: 'moto', vehicle: 'Moto de prueba',
    description: 'Necesito service a domicilio.', request_id: randomUUID()
  })
  const pedido = await cliente('/api/jobs', solicitud)
  const path = '/api/jobs/' + pedido.id
  const lista = (await conductor('/api/jobs')).jobs
  assert.deepEqual(lista.map(j => j.id), [pedido.id])
  assert.equal(lista[0].status, 'open')
  assert.equal(lista[0].address, undefined)
  assert.equal(lista[0].lat, undefined)
  assert.deepEqual((await cliente(path)).quotes, [])
  await cliente(path + '/quotes', offer, 403)
  const propuesta = await conductor(path + '/quotes', offer)
  const { quotes } = await cliente(path)
  assert.equal(quotes.length, 1)
  assert.equal(quotes[0].id, propuesta.id)
  assert.equal(quotes[0].transport, 'moto')
  assert.equal(quotes[0].can_accept, 1)
  await cliente(path + '/accept', { quote_id: propuesta.id, payment: 'cash' })
  const confirmado = await conductor(path)
  assert.equal(confirmado.job.status, 'accepted')
  assert.equal(confirmado.job.address, solicitud.address)
  assert.equal(confirmado.contract.provider_id, id)
  assert.equal(confirmado.contract.quote_id, propuesta.id)
  assert.deepEqual((await cliente(path)).contract, confirmado.contract)

  await cliente('/api/logout', {})
  await cliente(path, undefined, 401)
  for (const status of ['en_route', 'arrived', 'working', 'completed']) {
    if(status==='completed'){
      const url=path+'/additions'
      const extra={request_id:randomUUID(),action:'propose',description:'Válvula adicional',labor:10000,materials:5000}
      await cliente(url,extra,401)
      await cliente('/api/login',pasajero)
      await cliente(url,extra,403)
      await conductor(url,extra)
      await conductor(path+'/status',{status},409)
      const offered=await cliente(path)
      assert.equal(offered.additions[0].status,'pending')
      // El cliente rechaza y se mantiene el importe ya acordado.
      await cliente(url,{action:'rejected',addition_id:extra.request_id})
      assert.equal((await conductor(path)).additions[0].status,'rejected')
      await cliente('/api/logout',{})
    }
    await conductor(path + '/status', { status })
  }
  const reconectado = celular(app, 'cliente')
  await reconectado('/api/login', pasajero)
  assert.equal((await reconectado('/api/state')).legal.pending, false)
  const final = await reconectado(path)
  assert.equal(final.job.status, 'completed')
  assert.deepEqual(final.contract, confirmado.contract)
  assert.equal(final.additions[0].status,'rejected')
  assert.equal(final.settlement.total,final.contract.total)
  await reconectado('/api/account',undefined,403)
  await reconectado('/api/logout',{})
  await reconectado(path,undefined,401)
  await reconectado('/api/pilot/privacy',undefined,401)
  await cliente('/api/account',undefined,401)
  const cuentaPropia=await conductor('/api/account')
  assert.equal(cuentaPropia.balance,final.contract.commission)
  assert.equal(cuentaPropia.ledger.length,1)
  assert.equal(cuentaPropia.ledger[0].total,final.contract.total)
  assert.equal(cuentaPropia.ledger[0].provider_id,id)
  assert.equal(cuentaPropia.ledger[0].job_id,pedido.id)
})
