// Iniciar únicamente desde node scripts/carga.mjs --k6.
import http from 'k6/http'
import { check, sleep } from 'k6'
import { escalas, intervalo, rondas, rutas, respuestaValida } from './carga-modelo.mjs'

const n = Number(__ENV.DG_USERS)
const puerto = Number(__ENV.DG_PORT)
const clave = __ENV.DG_KEY || ''
if (!escalas.includes(n) || !Number.isInteger(puerto) || puerto < 1024 || puerto > 65535 ||
    !/^[a-f0-9]{64}$/.test(clave)) {
  throw Error('Usá node scripts/carga.mjs --k6 para crear un piloto descartable.')
}

export const options = {
  scenarios: {
    local: {
      executor: 'per-vu-iterations', vus: n, iterations: rondas,
      maxDuration: '45s', gracefulStop: '0s'
    }
  },
  maxRedirects: 0,
  thresholds: {
    http_req_failed: ['rate==0'], http_reqs: ['count==' + (rondas * n * rutas.length)],
    checks: ['rate==1']
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max']
}

export default function () {
  const i = __VU - 1
  const fase = intervalo * i / n
  if (__ITER === 0) sleep(fase / 1000)
  const inicio = Date.now()
  for (const ruta of rutas) {
    const res = http.get('http://127.0.0.1:' + puerto + ruta, {
      headers: { 'X-Carga': clave, 'X-Carga-VU': String(i) },
      redirects: 0, timeout: '8s', tags: { name: ruta }
    })
    check(res, {
      'HTTP 200 y datos del perfil correcto': r => {
        try { return r.status === 200 && respuestaValida(i, ruta, r.json()) }
        catch { return false }
      }
    })
  }
  const duracion = Date.now() - inicio
  check(duracion, { 'par de lecturas dentro del intervalo': ms => ms <= intervalo })
  const resto = intervalo - duracion - (__ITER === rondas - 1 ? fase : 0)
  if (resto > 0) sleep(resto / 1000)
}
