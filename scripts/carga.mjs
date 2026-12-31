import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { Agent, createServer, get } from 'node:http'
import { once } from 'node:events'
import { setTimeout as espera } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from '../src/server.mjs'
import { recordConsent } from '../src/consentimiento.mjs'
import { ejemploDocumental } from '../src/identidad.mjs'
import { inProcess, requestBody } from '../test/support/http.mjs'
import { escalas, intervalo, rondas, abiertos, rutas, persona, respuestaValida } from './carga-modelo.mjs'

const publicOrigin = 'https://carga.invalid'
const baseHeaders = { Host: 'carga.invalid', Origin: publicOrigin, 'Content-Type': 'application/json' }

export function opciones(args) {
  const opciones = args.filter(a => a !== '--k6' && a !== '--http')
  const cantidad = escalas.find(n => opciones[0] === '--usuarios=' + n)
  if (args.length - opciones.length > 1 || opciones.length > 1 || (opciones.length && !cantidad)) {
    throw Error('Uso local: node scripts/carga.mjs [--k6|--http] [--usuarios=100|300|500|1000]')
  }
  return { k6: args.includes('--k6'), http: args.includes('--http'), grupos: cantidad ? [cantidad] : escalas }
}

// La preparación de cuentas y pedidos queda fuera del cronómetro.
export async function laboratorio(cantidad) {
  if (!escalas.includes(cantidad)) throw Error('Escala no permitida')
  const app = await start({ pilot: true, listen: false, publicOrigin, filename: ':memory:', url: '',
    production: false, mail: null, pushEnv: {} })
  const sesiones = []
  const leer = async (i, ruta, body) => {
    const res = await inProcess(app.server, new URL(ruta, 'http://127.0.0.1'), {
      method: body ? 'POST' : 'GET', headers: sesiones[i] || baseHeaders,
      body: JSON.stringify(body), signal: AbortSignal.timeout(8000)
    })
    if (res.status !== 200) throw Error(ruta + ' HTTP ' + res.status)
    return res.json()
  }
  try {
    const { zones, legal } = await leer(-1, rutas[0])
    const zona = zones.find(z => z.active)
    await app.db.transaction(async tx => {
      const stamp=new Date().toISOString()
      const reviewer=randomUUID()
      await tx.run("INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES(?,'admin','Gestión de prueba','+5493810004999','!',?)",reviewer,stamp)
      for (let i = 0; i < cantidad; i++) {
        const { id, role, app: canal } = persona(i)
        const prestador = role === 'provider'
        const token = randomBytes(32).toString('hex')
        const hash = createHash('sha256').update(token).digest('hex')
        const phone = '+549381000' + String(5000 + i)
        await tx.run('INSERT INTO users(id,role,name,phone,password_hash,created_at,dni_hash) VALUES(?,?,?,?,?,?,?)',
          id, role, 'Prueba ' + i, phone, 'ficticio', new Date().toISOString(), prestador ? null : 'prueba-' + i)
        if (prestador) {
          await tx.run(`INSERT INTO providers
            (id, services, zone_id, lat, lon, radius_km, schedule, available, approved, bio, vehicle_types, transport, documentation)
            VALUES (?, '["tire"]', ?, ?, ?, 20, 'Prueba', 1, 1, '', '["car","moto"]', 'moto', ?)`,
          id, zona.id, zona.lat, zona.lon, ejemploDocumental())
        }
        // Mismo conjunto de pruebas ya revisadas que encontraría la lectura en producción.
        for(const channel of ['sms','email']){
          await tx.run(`INSERT INTO verification_contacts(user_id,channel,simulation,target_hash,sent_at,attempts,window_start,sends,verified_at)
            VALUES(?,?,1,?,?,0,?,1,?)`,id,channel,createHash('sha256').update(id+channel).digest('hex'),stamp,stamp,stamp)
        }
        const kinds=['dni_frente','dni_dorso','selfie']
        if(prestador)kinds.push('licencia','cedula','seguro','vehiculo','patente','cuit','antecedentes','permiso_tire')
        for(const kind of kinds){
          await tx.run(`INSERT INTO verification_items(user_id,kind,revision,simulation,expiry,status,submitted_at,reviewer,reviewed_at)
            VALUES (?,?,?,1,?,'approved',?,?,?)`,id,kind,randomUUID(),['seguro','licencia'].includes(kind)?'2099-12-31':null,stamp,reviewer,stamp)
        }
        await recordConsent(tx, { id, role }, {
          version: legal.version, terms: true, privacy: true, marketing: false,
          ...(prestador ? { documentation: true, commercial: true, service: true, settings_at: legal.settings_at } : {})
        }, true)
        await tx.run('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)',
          hash, id, new Date(Date.now() + 600000).toISOString())
        sesiones.push({ ...baseHeaders, 'X-DaleGo-App': canal, Cookie: '__Host-dg-' + canal + '=' + token })
      }
    })
    for (let i = 0; i < abiertos; i++) {
      await leer(2 * i, rutas[1], requestBody(zona, { vehicle_type: 'car', request_id: randomUUID() }))
    }
    async function consultar(i, ruta) {
      if (!sesiones[i] || !Number.isInteger(i) || !rutas.includes(ruta)) throw Error('Lectura inválida')
      return respuestaValida(i, ruta, await leer(i, ruta))
    }
    for (const i of [0, 1, cantidad - 2]) {
      for (const ruta of rutas) if (!await consultar(i, ruta)) throw Error('Preparación incorrecta de ' + ruta)
    }
    // Entorno en memoria exclusivo para el ensayo de entrega. El llamador
    // no recibe credenciales ni puede elegir otra URL o base de datos.
    function conectar(i,socket) {
      if(!Number.isInteger(i)||!sesiones[i])throw Error('Sesión inexistente')
      const headers={host:baseHeaders.Host,origin:publicOrigin,cookie:sesiones[i].Cookie,
        connection:'Upgrade',upgrade:'websocket','sec-websocket-version':'13',
        'sec-websocket-key':randomBytes(16).toString('base64')}
      app.server.emit('upgrade',{url:'/api/live/'+persona(i).app,method:'GET',headers,connection:socket,socket},socket,Buffer.alloc(0))
    }
    const crearPedido=()=>leer(cantidad-2,rutas[1],requestBody(zona,{vehicle_type:'car',request_id:randomUUID()}))
    async function actualizado(i,id) {
      if(!await consultar(i,rutas[0]))return false
      const {jobs}=await leer(i,rutas[1])
      const fila=jobs.find(j=>j.id===id)
      return fila?.status==='open'&&jobs.length===persona(i).pedidos+1&&
        (i===cantidad-2?fila.driver_id===persona(i).id:
          persona(i).role==='provider'&&!['address','lat','lon','driver_id'].some(k=>k in fila))
    }
    return { consultar, close: app.close, cantidad, conectar, crearPedido, actualizado, puente: clave => puenteK6(app.server, sesiones, clave) }
  } catch (error) {
    await app.close()
    throw error
  }
}

export async function medir(lab) {
  const tiempos = [], demoras = []
  const porRuta = Object.fromEntries(rutas.map(ruta => [ruta, []]))
  let siguiente = 0, errores = 0, tardios = 0
  const comienzo = performance.now()
  const n = lab.cantidad
  const turnos = rondas * n
  // Distribuir la fase evita que todas las pestañas arranquen en el mismo ms.
  // El máximo de 32 pares activos protege la PC. La demora de cola se reporta.
  async function trabajador() {
    while (siguiente < turnos) {
      const paso = siguiente++
      const previsto = comienzo + paso * intervalo / n
      await espera(Math.max(0, previsto - performance.now()))
      const inicio = performance.now()
      if (inicio - comienzo > rondas * intervalo + 8000) break
      demoras.push(Math.max(0, inicio - previsto))
      for (const ruta of rutas) {
        const t = performance.now()
        try {
          if (!await lab.consultar(paso % n, ruta)) errores++
        } catch { errores++ }
        const demora = performance.now() - t
        tiempos.push(demora)
        porRuta[ruta].push(demora)
      }
      if (performance.now() - previsto > intervalo) tardios++
    }
  }
  await Promise.all(Array.from({ length: 32 }, trabajador))
  await espera(Math.max(0, comienzo + rondas * intervalo - performance.now()))
  const duracion = performance.now() - comienzo
  for (const serie of [tiempos, demoras, ...Object.values(porRuta)]) serie.sort((a, b) => a - b)
  const percentil = (serie, p) => Math.ceil(serie[Math.ceil(serie.length * p) - 1] ?? 0)
  return {
    sesiones: n, ms: Math.round(duracion), solicitudes: tiempos.length, errores,
    omitidas: turnos * rutas.length - tiempos.length, ciclosFueraDePlazo: tardios,
    rps: Number((tiempos.length * 1000 / duracion).toFixed(1)),
    p50ms: percentil(tiempos, .50), p95ms: percentil(tiempos, .95), p99ms: percentil(tiempos, .99),
    p95InicioMs: percentil(demoras, .95),
    p95RutaMs: Object.fromEntries(rutas.map(ruta => [ruta, percentil(porRuta[ruta], .95)]))
  }
}

// Adaptador exclusivo del ensayo local. Jamás se instala en el servidor publicado.
// No se exponen cookies a k6. Solo se aceptan las dos lecturas del escenario.
function puenteK6(server, sesiones, clave) {
  return createServer((req, res) => {
    const indice = Number(req.headers['x-carga-vu'])
    if (req.socket.remoteAddress !== '127.0.0.1' || !clave || req.headers['x-carga'] !== clave ||
        req.headers['x-carga-vu'] !== String(indice) ||
        req.method !== 'GET' || !rutas.includes(req.url) || !Number.isInteger(indice) || !sesiones[indice]) {
      res.writeHead(403).end()
      return
    }
    req.headers = Object.fromEntries(Object.entries(sesiones[indice]).map(([k, v]) => [k.toLowerCase(), v]))
    server.emit('request', req, res)
  })
}

async function conPuente(lab, ejecutar) {
  const clave = randomBytes(32).toString('hex')
  const servidor = lab.puente(clave)
  try {
    servidor.listen(0, '127.0.0.1')
    await once(servidor, 'listening')
    return await ejecutar(lab.cantidad, servidor.address().port, clave)
  } finally {
    servidor.close()
    servidor.closeAllConnections()
  }
}

// Mismo ritmo y validaciones que en memoria, esta vez con sockets TCP locales.
// El agente no toma el proxy del sistema. Tampoco se siguen redirecciones.
async function medirHttp(cantidad, port, clave) {
  const agent = new Agent({ keepAlive: true, maxSockets: 32 })
  function consultar(i, ruta) {
    if (!rutas.includes(ruta) || !Number.isInteger(i) || i < 0 || i >= cantidad) throw Error('Lectura inválida')
    return new Promise((resolve, reject) => {
      get({ hostname: '127.0.0.1', port, path: ruta, agent, signal: AbortSignal.timeout(8000),
        headers: { 'X-Carga': clave, 'X-Carga-VU': String(i) } }, res => {
        let texto = ''
        res.setEncoding('utf8')
        res.on('data', parte => { texto += parte })
        res.on('error', reject)
        res.on('end', () => {
          try { resolve(res.statusCode === 200 && respuestaValida(i, ruta, JSON.parse(texto))) }
          catch (error) { reject(error) }
        })
      }).on('error', reject)
    })
  }
  try { return await medir({ cantidad, consultar }) }
  finally { agent.destroy() }
}

async function ejecutarK6(cantidad, puerto, clave) {
  const dir = await mkdtemp(join(tmpdir(), 'dalego-k6-'))
  const config = join(dir, 'local.json')
  try {
    await writeFile(config, '{}', { flag: 'wx' })
    const env = { DG_PORT: String(puerto), DG_USERS: String(cantidad), DG_KEY: clave,
      NO_PROXY: '*', K6_NO_USAGE_REPORT: 'true', GOMAXPROCS: '2' }
    for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) {
      if (process.env[key]) env[key] = process.env[key]
    }
    const script = fileURLToPath(new URL('./carga-k6.js', import.meta.url))
    const proceso = spawn('k6', ['run', '--config', config, '--no-usage-report', '--quiet', script], {
      env, stdio: 'inherit', windowsHide: true
    })
    // Si falta el ejecutable, no esperar 70 segundos antes de devolver el error.
    const limite = setTimeout(() => proceso.kill(), 70000).unref()
    try {
      const [codigo] = await once(proceso, 'exit')
      return codigo === 0
    } finally { clearTimeout(limite) }
  } finally {
    await rm(config, { force: true })
    await rmdir(dir)
  }
}

if (import.meta.main) {
  try {
    const { k6, http, grupos } = opciones(process.argv.slice(2))
    for (const cantidad of grupos) {
      console.log((k6 ? 'k6 local' : http ? 'Node HTTP local' : 'Node en memoria') + ' · ' + cantidad + ' sesiones ficticias')
      const lab = await laboratorio(cantidad)
      try {
        if (k6) {
          if (!await conPuente(lab, ejecutarK6)) process.exitCode = 1
        } else {
          const r = http ? await conPuente(lab, medirHttp) : await medir(lab)
          console.log(JSON.stringify(r))
          if (r.errores || r.omitidas || r.ciclosFueraDePlazo) process.exitCode = 1
        }
      } finally { await lab.close() }
    }
  } catch (e) {
    console.error(e.code === 'ENOENT' && e.path === 'k6' ? 'No se encontró k6 en el PATH. Podés probar con npm run carga:http.' : e.message)
    process.exitCode = 1
  }
}
