import { createHmac, randomBytes } from 'node:crypto'
import { performance } from 'node:perf_hooks'

// Solo agregados del proceso. No guardamos rutas, cuerpos, direcciones ni cookies.
const seconds = 60
const capacity = 8192
const bounds = []
for (const [end, step] of [[1000, 1], [3000, 10], [10000, 100], [60000, 1000]]) {
  for (let ms = (bounds.at(-1) || 0) + step; ms <= end; ms += step) bounds.push(ms)
}
function bucket(ms) {
  let lo = 0, hi = bounds.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (bounds[mid] < ms) lo = mid + 1
    else hi = mid
  }
  return lo
}

function second(index) {
  return {
    index, count: 0, clientErrors: 0, serverErrors: 0, limited: 0, aborted: 0,
    histogram: new Uint32Array(bounds.length + 1)
  }
}

export function createMetrics({ now = () => performance.now() } = {}) {
  const started = now()
  const slots = new Array(seconds)
  const users = new Map()
  const secret = randomBytes(32)
  let fullUntil = 0
  function expire(t) {
    for (const [key, stamp] of users) {
      if (t - stamp < seconds * 1000) break
      users.delete(key)
    }
  }

  // Clave efímera por arranque. La tabla caduca por inactividad y también tiene
  // un tope absoluto. Si se alcanza, el panel informa un mínimo de cuentas.
  function active(userId) {
    if (typeof userId !== 'string' || !userId || userId.length > 128) return
    const t = now()
    expire(t)
    const key = createHmac('sha256', secret).update(userId).digest('hex')
    users.delete(key)
    if (users.size >= capacity) {
      users.delete(users.keys().next().value)
      fullUntil = t + seconds * 1000
    }
    users.set(key, t)
  }

  function observe(req, res) {
    const path = req.url?.split('?', 1)[0]
    if (path === '/healthz' || path === '/api/admin/rendimiento') return
    const began = now()
    function record(aborted) {
      res.off('finish', finish)
      res.off('close', close)
      const t = now()
      const index = Math.floor((t - started) / 1000)
      const pos = index % seconds
      if (slots[pos]?.index !== index) slots[pos] = second(index)
      const slot = slots[pos]
      if (aborted) {
        slot.aborted++
        return
      }
      slot.count++
      slot.histogram[bucket(t - began)]++
      if (res.statusCode >= 500) slot.serverErrors++
      else if (res.statusCode >= 400) slot.clientErrors++
      if (res.statusCode === 429) slot.limited++
    }
    function finish() { record(false) }
    function close() { record(!res.writableFinished) }
    res.once('finish', finish)
    res.once('close', close)
  }

  function snapshot(connected = 0) {
    const t = now()
    expire(t)
    const uptimeSeconds = Math.floor((t - started) / 1000)
    const windowSeconds = Math.min(seconds, uptimeSeconds + 1)
    const counts = {
      uptimeSeconds, windowSeconds,
      connected: Number.isSafeInteger(connected) && connected >= 0 ? connected : 0,
      active: users.size, activeLimited: t < fullUntil,
      requests: 0, clientErrors: 0, serverErrors: 0, limited: 0, aborted: 0,
      rps: 0, p95Ms: null, p95Over: false, series: []
    }
    const histogram = new Float64Array(bounds.length + 1)
    // Una muestra por segundo, incluida la fracción en curso. Antes del primer
    // minuto se omiten los segundos anteriores a la creación del monitor.
    for (let i = uptimeSeconds - windowSeconds + 1; i <= uptimeSeconds; i++) {
      const s = slots[i % seconds]
      if (s?.index !== i) {
        counts.series.push(0)
        continue
      }
      counts.series.push(s.count)
      counts.requests += s.count
      counts.clientErrors += s.clientErrors
      counts.serverErrors += s.serverErrors
      counts.limited += s.limited
      counts.aborted += s.aborted
      for (let j = 0; j < histogram.length; j++) histogram[j] += s.histogram[j]
    }
    counts.rps = counts.requests / windowSeconds
    if (counts.requests) {
      let target = Math.ceil(counts.requests * 0.95)
      for (let j = 0; j < histogram.length; j++) {
        target -= histogram[j]
        if (target > 0) continue
        counts.p95Over = j === bounds.length
        counts.p95Ms = bounds[j] ?? bounds.at(-1)
        break
      }
    }
    return counts
  }
  return { observe, active, snapshot }
}
