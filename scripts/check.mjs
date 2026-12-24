import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { get } from 'node:http'
import { duplexPair } from 'node:stream'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const [major, minor] = process.versions.node.split('.').map(Number)
assert(major > 24 || major === 24 && minor >= 15, 'Usá Node.js 24.15 o posterior.')
assert.equal(json('package.json').type, 'module')

const files = globSync('{src,test,scripts,public}/**/*.{mjs,js,cjs}')
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { windowsHide: true, stdio: 'inherit' })
  if (result.error) throw result.error
  assert.equal(result.status, 0, 'Error de sintaxis en ' + file)
}
console.log('Sintaxis correcta en %d archivos de JavaScript.', files.length)

const config = json('config/defaults.json')
for (const key of ['cash_enabled', 'transfer_enabled', 'commission_enabled']) {
  assert([0, 1].includes(config[key]), 'Valor inválido en ' + key)
}
assert(config.cash_enabled || config.transfer_enabled, 'Habilitá un medio de pago.')
assert(Number.isInteger(config.commission_bps) && config.commission_bps >= 0 && config.commission_bps <= 10000,
  'Porcentaje de comisión inválido.')
for (const key of ['monthly_cents', 'registration_cents']) {
  assert(Number.isSafeInteger(config[key]) && config[key] >= 0, 'Centavos inválidos en ' + key)
}
assert(Array.isArray(config.zones) && config.zones.length, 'Faltan localidades iniciales.')
for (const row of config.zones) {
  assert(Array.isArray(row) && row.length === 5, 'Formato de localidad inválido.')
  const [name, department, lat, lon, radius] = row
  assert([name, department].every(s => typeof s === 'string' && s.trim().length >= 2 && s.length <= 90),
    'Revisá la localidad y el departamento.')
  assert([lat, lon, radius].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 &&
    radius >= 1 && radius <= 500, 'Cobertura inválida en ' + name)
}
console.log('Configuración inicial válida para %d localidades.', config.zones.length)

// Usar el servidor real en memoria verifica su lista de archivos permitidos,
// sin abrir puertos ni usar las conexiones o los datos del entorno.
function fetchAsset(app, path) {
  return new Promise((resolve, reject) => {
    get(new URL(path, app.origin), {
      createConnection() {
        const [client, server] = duplexPair()
        app.server.emit('connection', server)
        return client
      },
      signal: AbortSignal.timeout(5000)
    }, async res => {
      try {
        const chunks = []
        for await (const chunk of res) chunks.push(chunk)
        assert.equal(res.statusCode, 200, 'Recurso inaccesible en ' + path)
        resolve(Buffer.concat(chunks))
      } catch (error) { reject(error) }
    }).on('error', reject)
  })
}

const { start } = await import('../src/server.mjs')
const app = await start({ listen: false, filename: ':memory:', url: '' })
try {
  const versions = await app.db.all('SELECT version FROM schema_versions ORDER BY version')
  assert(versions.length, 'Faltan migraciones aplicadas.')
  const expected = versions.flatMap(({ version }) => [version + '.sql', version + '-sqlite.sql', version + '-postgis.sql'])
  assert.deepEqual(globSync('*.sql', { cwd: 'db' }).sort(), expected.sort(), 'Revisá las migraciones de ambos motores.')
  for (const file of expected) assert(read('db/' + file).trim(), 'Migración vacía en ' + file)
  assert.equal((await app.db.get('PRAGMA integrity_check')).integrity_check, 'ok')
  assert.deepEqual(await app.db.all('PRAGMA foreign_key_check'), [])
  console.log('SQLite en memoria correcto. Se verificó la presencia de los scripts PostGIS.')

  const assets = new Set(globSync('*.{html,css,js,svg,webmanifest,png,ico}', { cwd: 'public' }))
  function checkReference(ref, from) {
    if (ref.startsWith('#') || ref.startsWith('data:') || ref.includes('${')) return
    if (ref === 'https://accounts.google.com/gsi/client') return // único script externo: acceso con Google
    if (ref === 'https://www.openstreetmap.org/copyright') return // crédito obligatorio del mapa
    const url = new URL(ref, app.origin + '/' + from)
    assert(url.origin === app.origin && (url.pathname === '/' || assets.has(url.pathname.slice(1))),
      'Recurso desconocido en ' + from + ' → ' + ref)
  }
  const manifest = json('public/manifest.webmanifest')
  assert(manifest.name && manifest.start_url && manifest.icons?.length, 'Manifiesto incompleto.')
  checkReference(manifest.start_url, 'manifest.webmanifest')
  for (const icon of manifest.icons) checkReference(icon.src, 'manifest.webmanifest')

  for (const file of assets) {
    const data = await fetchAsset(app, '/' + file)
    assert(data.length && data.equals(readFileSync('public/' + file)), 'Contenido inesperado en ' + file)
    if (!/\.(html|js|css)$/.test(file)) continue
    const refs = /(?:\b(?:src|href)\s*=\s*|\bfrom\s+|serviceWorker\.register\(\s*)["']([^"']+)["']/g
    for (const [, ref] of data.toString().matchAll(refs)) checkReference(ref, file)
    if (file.endsWith('.css')) {
      for (const [, ref] of data.toString().matchAll(/url\(\s*["']?([^"'\s)]+)/g)) checkReference(ref, file)
    }
  }
  assert((await fetchAsset(app, '/')).equals(readFileSync('public/index.html')), 'Revisá la portada.')
  console.log('Portada, manifiesto y %d recursos públicos verificados.', assets.size)
} finally {
  await app.close()
}

const guides=['AGENTS','README','ROADMAP','ARCHITECTURE','PRODUCT_REQUIREMENTS','BUSINESS_RULES',
  'DATABASE','SECURITY','API','TESTING','DEPLOYMENT','CHANGELOG','DECISIONS','PROJECT_STATUS']
for(const name of guides){
  const md=read(name+'.md')
  assert(md.trim().startsWith('# '),'Falta el título de '+name)
  for(const [,ref] of md.matchAll(/\]\(([^)\s]+)\)/g)){
    if(/^(?:https?:|#)/.test(ref))continue
    const target=resolve(ref.split('#')[0])
    assert(target.startsWith(process.cwd()+sep)&&statSync(target,{throwIfNoEntry:false})?.isFile(),
      'Revisá el enlace de '+name+'.md a '+ref)
  }
}
console.log('Documentación del piloto y enlaces locales verificados en %d archivos.',guides.length)
