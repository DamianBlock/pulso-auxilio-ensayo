import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createMetrics } from '../src/metricas.mjs'
import { conectarRendimiento, resumenRendimiento } from '../public/rendimiento.js'

function monitor() {
  let t = 0
  const metrics = createMetrics({ now: () => t })
  function request(code = 200, url = '/api/privada?dato=oculto') {
    const response = new EventEmitter()
    response.statusCode = code
    metrics.observe({ url }, response)
    return response
  }
  return { ...metrics, request, tick: ms => { t += ms } }
}

test('Rendimiento · cuenta solo respuestas completas y distingue cortes, 429 y 5xx', () => {
  const m = monitor()
  assert.equal(m.snapshot().p95Ms, null)
  assert.deepEqual(m.snapshot().series, [0])
  for (const url of ['/healthz', '/healthz?x', '/api/admin/rendimiento', '/api/admin/rendimiento?x']) {
    assert.equal(m.request(200, url).listenerCount('finish'), 0)
  }
  const file = m.request(304, '/assets/imagen.webp')
  const early = m.request(500)
  early.emit('close')
  early.emit('finish')
  assert.equal(early.listenerCount('finish'), 0)
  file.emit('finish')
  file.emit('close')
  assert.equal(file.listenerCount('close'), 0)
  for (const code of [200, 403, 429, 501]) m.request(code).emit('finish')
  const complete = m.request(204)
  complete.writableFinished = true
  complete.emit('close')
  const stats = m.snapshot(3)
  assert.equal(stats.requests, 6)
  assert.equal(stats.aborted, 1)
  assert.equal(stats.clientErrors, 2)
  assert.equal(stats.limited, 1)
  assert.equal(stats.serverErrors, 1)
  assert.equal(stats.connected, 3)
  assert.deepEqual(stats.series, [6])
  assert.equal(m.snapshot(-1).connected, 0)
  assert.doesNotMatch(JSON.stringify(stats), /privada|oculto|assets/i)
})

test('Rendimiento · últimos 60 segundos sin mezclar instancias ni reutilizar muestras vencidas', () => {
  const m = monitor()
  for (let i = 0; i < 60; i++) {
    m.request(i === 0 ? 503 : 200).emit('finish')
    m.tick(1000)
    if (i === 2) assert.deepEqual(m.snapshot().series, [1, 1, 1, 0])
  }
  m.request().emit('finish')
  const sample = m.snapshot()
  assert.equal(sample.windowSeconds, 60)
  assert.equal(sample.serverErrors, 0)
  assert.equal(sample.rps, 1)
  assert.deepEqual(sample.series, Array(60).fill(1))
  sample.series[0] = 999
  assert.equal(m.snapshot().series[0], 1)
  assert.equal(monitor().snapshot().requests, 0)
  m.tick(240000)
  assert.equal(m.snapshot().uptimeSeconds, 300)
  assert.equal(m.snapshot().requests, 0)
  assert.equal(m.snapshot().p95Ms, null)
})

test('Rendimiento · p95 con muestras breves, valores extremos y respuestas de más de un minuto', () => {
  const m = monitor()
  const responses = Array.from({ length: 20 }, () => m.request())
  m.tick(12.2)
  for (const r of responses.slice(1)) r.emit('finish')
  m.tick(5800)
  responses[0].emit('finish')
  assert.equal(m.snapshot().p95Ms, 13)
  for (const [time, p95, over] of [[1101, 1110, false], [60000, 60000, false], [60001, 60000, true]]) {
    const r = m.request()
    m.tick(time)
    r.emit('finish')
    assert.equal(m.snapshot().p95Ms, p95)
    assert.equal(m.snapshot().p95Over, over)
  }
})

test('Rendimiento · deduplica cuentas, vence cada una por inactividad y limita memoria', () => {
  const m = monitor()
  for (const id of ['', null, undefined, 'x'.repeat(129)]) m.active(id)
  m.active('dato-privado-1')
  m.active('dato-privado-2')
  m.tick(30000)
  m.active('dato-privado-1')
  assert.equal(m.snapshot().active, 2)
  assert.doesNotMatch(JSON.stringify(m.snapshot()), /dato-privado/)
  m.tick(30000)
  assert.equal(m.snapshot().active, 1)
  for (let i = 0; i < 8192; i++) m.active('cuenta-' + i)
  assert.equal(m.snapshot().active, 8192)
  assert.equal(m.snapshot().activeLimited, true)
  m.tick(60000)
  assert.equal(m.snapshot().active, 0)
  assert.equal(m.snapshot().activeLimited, false)
})

test('Rendimiento · panel sin datos ficticios y con validación de la respuesta', () => {
  const m = monitor()
  const empty = resumenRendimiento(m.snapshot())
  assert.match(empty, /Todavía no hay respuestas HTTP/)
  assert.match(empty, /Sin datos/)
  assert.doesNotMatch(empty, /<rect/)
  m.request(500).emit('finish')
  const sample = m.snapshot()
  const html = resumenRendimiento(sample)
  assert.match(html, /100 % de las respuestas/)
  assert.match(html, /<rect x="590"/)
  for (const bad of [{ connected: '<script>' }, { series: ['<script>'] }, { limited: 1 }, { requests: 2 }]) {
    assert.throws(() => resumenRendimiento({ ...sample, ...bad }), /Muestra inválida/)
  }
})

// Sustitutos mínimos del DOM para controlar si la vista está visible o montada.
function dom(t) {
  const old = { document: globalThis.document, MutationObserver: globalThis.MutationObserver }
  const nodes = Object.fromEntries(['reload', 'pause', 'data', 'status', 'time'].map(key => [key, {
    isConnected: true, classList: { toggle() {} }, replaceChildren() { this.innerHTML = '' }
  }]))
  const root = { isConnected: true, querySelector: selector => nodes[selector.slice(8, -1)] }
  let onVisibility, onMutation
  globalThis.document = {
    hidden: false, body: {},
    addEventListener(name, fn) { if (name === 'visibilitychange') onVisibility = fn },
    removeEventListener(name, fn) { if (name === 'visibilitychange' && fn === onVisibility) onVisibility = null }
  }
  globalThis.MutationObserver = class {
    constructor(fn) { onMutation = fn }
    observe() {}
    disconnect() { onMutation = null }
  }
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })
  return {
    ...nodes, root,
    hide(value) { document.hidden = value; onVisibility?.() },
    unmount() { nodes.data.isConnected = false; onMutation?.() },
    stopped: () => !onMutation && !onVisibility
  }
}

test('Rendimiento · pausa al ocultar, evita superposición y descarta lecturas tras salir', async t => {
  const view = dom(t)
  const paths = []
  const pending = Promise.withResolvers()
  view.hide(true)
  const stop = conectarRendimiento(view.root, { api(path) {
    paths.push(path)
    return paths.length === 1 ? monitor().snapshot() : pending.promise
  } })
  t.after(stop)
  assert.equal(paths.length, 0)
  view.hide(false)
  await Promise.resolve()
  assert.deepEqual(paths, ['/api/admin/rendimiento'])
  assert.match(view.data.innerHTML, /Tráfico HTTP/)
  view.pause.onclick()
  view.hide(true)
  view.hide(false)
  assert.equal(paths.length, 1)
  view.pause.onclick()
  await view.reload.onclick()
  assert.equal(paths.length, 2)
  const before = view.data.innerHTML
  view.unmount()
  pending.resolve(monitor().snapshot(5))
  await Promise.resolve()
  assert.equal(view.stopped(), true)
  assert.equal(view.data.innerHTML, before)
  assert.equal(view.reload.onclick, null)
})

test('Rendimiento · elimina datos anteriores y detiene las consultas al perder autorización', async t => {
  const view = dom(t)
  let authorized = true
  const stop = conectarRendimiento(view.root, { async api() {
    if (authorized) return monitor().snapshot(5)
    throw Object.assign(Error('texto privado'), { status: 403 })
  } })
  t.after(stop)
  await Promise.resolve()
  assert.match(view.data.innerHTML, /Tráfico HTTP/)
  authorized = false
  await view.reload.onclick()
  assert.equal(view.data.innerHTML, '')
  assert.equal(view.stopped(), true)
  assert.equal(view.pause.hidden, true)
  assert.doesNotMatch(view.status.textContent, /privado/)
})
