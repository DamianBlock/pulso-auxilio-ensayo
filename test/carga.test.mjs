import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { laboratorio, opciones } from '../scripts/carga.mjs'
import { entrega } from '../scripts/carga-vivo.mjs'
import { respuestaValida, rutas } from '../scripts/carga-modelo.mjs'
import { inProcess } from './support/http.mjs'

test('carga local únicamente, con escalas acotadas y sin parámetro de destino', async () => {
  assert.deepEqual(opciones([]), { k6: false, http: false, grupos: [100, 300, 500, 1000] })
  assert.deepEqual(opciones(['--usuarios=300', '--k6']), { k6: true, http: false, grupos: [300] })
  assert.deepEqual(opciones(['--http', '--usuarios=100']), { k6: false, http: true, grupos: [100] })
  for (const args of [['--url=https://ejemplo.invalid'], ['--usuarios=2000'], ['--usuarios=100', '--usuarios=300'],
    ['--k6', '--k6'], ['--k6', '--host=127.0.0.1'], ['--http', '--k6'], ['--http', '--http'],
    ['--http', '--url=https://ejemplo.invalid'], ['--http', '--port=9999']]) {
    assert.throws(() => opciones(args), /Uso local/)
  }
  await assert.rejects(laboratorio(10000), /Escala no permitida/)
})

test('100 canales de prueba reciben solo las 51 señales previstas y vuelven a leer sus vistas', async () => {
  const r=await entrega(100)
  assert.equal(r.canales,100)
  assert.equal(r.avisos,51)
  assert.equal(r.lecturas,102)
  assert.ok(r.ultimoAvisoMs>=r.p95AvisoMs)
})

test('carga con sesiones aisladas, pedidos ficticios y puente de solo lectura para k6', async t => {
  const lab = await laboratorio(100)
  t.after(() => lab.close())
  const clave = randomBytes(32).toString('hex')
  const servidor = lab.puente(clave)
  assert.equal(servidor.listening, false)
  const leer = (indice, ruta, token = clave, method = 'GET') =>
    inProcess(servidor, new URL(ruta, 'http://127.0.0.1'), {
      method, signal: AbortSignal.timeout(5000),
      headers: { 'X-Carga': token, 'X-Carga-VU': String(indice) }
    })
  for (const i of [0, 1, 98, 99]) {
    for (const ruta of rutas) {
      assert.equal(await lab.consultar(i, ruta), true)
      const res = await leer(i, ruta)
      assert.equal(res.status, 200)
      const datos = await res.json()
      assert.equal(respuestaValida(i, ruta, datos), true)
      assert.equal(respuestaValida(i ^ 1, ruta, datos), false)
      if (ruta === rutas[1] && i === 1) {
        datos.jobs[0].address = 'privado'
        assert.equal(respuestaValida(i, ruta, datos), false)
      }
    }
  }
  await assert.rejects(lab.consultar(0, '/api/admin'), /Lectura inválida/)
  for (const args of [[0, rutas[0], 'incorrecta'], [1, rutas[1], clave, 'POST'],
    [0, '/api/admin'], [100, rutas[1]], ['01', rutas[0]], [-1, rutas[0]], [1, rutas[1] + '?extra=1']]) {
    assert.equal((await leer(...args)).status, 403)
  }
})
