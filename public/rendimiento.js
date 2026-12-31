const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
const clock = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Tucuman', hour: '2-digit', minute: '2-digit', second: '2-digit'
})
const path = '/api/admin/rendimiento'
const mounts = new WeakMap()
const valid = n => Number.isSafeInteger(n) && n >= 0
const fmt = n => number.format(n)

function uptime(seconds) {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor(seconds / 3600) % 24
  const minutes = Math.floor(seconds / 60) % 60
  if (days) return fmt(days) + ' d ' + hours + ' h'
  if (hours) return hours + ' h ' + minutes + ' min'
  if (minutes) return minutes + ' min ' + (seconds % 60) + ' s'
  return seconds + ' s'
}

function chart(series) {
  const peak = Math.max(...series)
  if (!peak) return '<p class="dg-r-empty">Todavía no hay respuestas HTTP en este intervalo.</p>'
  // La escala tiene 60 posiciones. Al iniciar, dejamos el pasado sin dibujar.
  const bars = series.map((n, i) => {
    const height = n ? Math.max(2, Math.round(104 * n / peak)) : 0
    const x = 10 * (60 - series.length + i)
    return `<rect x="${x}" y="${112 - height}" width="7" height="${height}" rx="2"/>`
  }).join('')
  return `<svg class="dg-r-bars" aria-hidden="true" viewBox="0 0 600 114" preserveAspectRatio="none">
    <path d="M0 8H600 M0 60H600 M0 112H600" />${bars}
  </svg>`
}

// Vista con valores numéricos agregados. Los textos de error y los valores
// desconocidos del servidor nunca se insertan como HTML.
export function resumenRendimiento(data) {
  const { uptimeSeconds, windowSeconds, connected, active, activeLimited, requests,
    clientErrors, serverErrors, limited, aborted, rps, p95Ms, p95Over, series } = data
  if (![uptimeSeconds, windowSeconds, connected, active, requests, clientErrors, serverErrors,
    limited, aborted].every(valid) || !Number.isFinite(rps) || rps < 0 ||
    windowSeconds < 1 || windowSeconds > 60 || !Array.isArray(series) ||
    series.length !== windowSeconds || !series.every(valid) ||
    series.reduce((sum, n) => sum + n, 0) !== requests ||
    clientErrors + serverErrors > requests || limited > clientErrors ||
    (requests ? !valid(p95Ms) : p95Ms !== null)) throw Error('Muestra inválida')
  const interval = windowSeconds === 60 ? 'Último minuto' : 'Desde el inicio · ' + windowSeconds + ' s'
  const delay = requests ? (p95Over ? 'Más de ' : '') + fmt(p95Ms) + ' ms' : 'Sin datos'
  const peak = Math.max(...series)
  const message = requests === 0 ? 'Sin respuestas completas para analizar.'
    : serverErrors ? fmt(100 * serverErrors / requests) + ' % de las respuestas fueron errores del servidor.'
      : 'Sin errores del servidor en este intervalo.'
  return `<div class="dg-r-grid">
    <section class="dg-r-chart">
      <div class="flex"><h2>Tráfico HTTP</h2><span>${interval}</span></div>
      <p><strong>${fmt(rps)}</strong> solicitudes por segundo en promedio</p>
      ${chart(series)}
      <div class="flex"><span>${fmt(requests)} respuestas</span><span>Pico de ${fmt(peak)} en un segundo</span></div>
    </section>
    <dl class="dg-r-kpis">
      <div><dt>En línea ahora</dt><dd>${fmt(connected)}</dd><dd>Cuentas únicas conectadas por WebSocket</dd></div>
      <div><dt>Actividad reciente</dt><dd>${activeLimited ? '≥ ' : ''}${fmt(active)}</dd><dd>Cuentas con actividad HTTP en el último minuto</dd></div>
      <div><dt>Tiempo de respuesta</dt><dd>${delay}</dd><dd>Percentil 95 aproximado del servidor</dd></div>
      <div><dt>Tiempo en marcha</dt><dd>${uptime(uptimeSeconds)}</dd><dd>Desde el inicio de esta instancia</dd></div>
    </dl>
  </div>
  <section class="card dg-r-detail">
    <div class="flex"><h2>Resultado de las solicitudes</h2><small>${interval}</small></div>
    <p class="${serverErrors ? 'dg-r-alert' : ''}">${message}</p>
    <dl>
      <div><dt>Respuestas 2xx y 3xx</dt><dd>${fmt(requests - serverErrors - clientErrors)}</dd></div>
      <div><dt>Rechazos 4xx</dt><dd>${fmt(clientErrors)}</dd></div>
      <div><dt>De esos, por límite de uso 429</dt><dd>${fmt(limited)}</dd></div>
      <div><dt>Errores del servidor 5xx</dt><dd>${fmt(serverErrors)}</dd></div>
      <div><dt>Conexiones HTTP interrumpidas</dt><dd>${fmt(aborted)}</dd></div>
    </dl>
  </section>`
}

export function conectarRendimiento(root, { api }) {
  mounts.get(root)?.()
  root.innerHTML = `<section class="dg-r-panel" aria-label="Rendimiento del piloto">
    <div class="flex">
      <h1>Rendimiento</h1>
      <div class="dg-r-tools">
        <button class="btn secondary" type="button" data-r-pause>Pausar</button>
        <button class="btn dark" type="button" data-r-reload>Actualizar</button>
      </div>
    </div>
    <div class="flex dg-r-line"><span data-r-status role="status">Consultando el servidor…</span><small data-r-time></small></div>
    <div class="dg-r-results" data-r-data></div>
    <details class="card dg-r-how">
      <summary>Cómo leer el panel</summary>
      <p>Los datos corresponden a esta instancia del piloto. Se reinician junto con el servidor. Para calcular la disponibilidad histórica hace falta un monitor externo.</p>
      <p>El gráfico muestra respuestas completas por segundo, de izquierda a derecha. Incluye archivos y consultas, salvo los controles de salud y la consulta de este panel. La última barra puede estar en curso. El promedio describe el tráfico observado y no mide la capacidad máxima.</p>
      <p>El percentil 95 indica el tiempo aproximado dentro del cual respondió el servidor al 95 % de las solicitudes. No incluye el viaje de los datos hasta el celular. Los cortes sin respuesta completa se cuentan por separado.</p>
      <p>Una cuenta puede figurar en ambas cifras de actividad. La primera cuenta conexiones en vivo sin duplicar pestañas y la segunda registra cuentas autenticadas que hicieron consultas recientes. El signo ≥ indica un mínimo.</p>
    </details>
  </section>`
  const find = key => root.querySelector('[data-r-' + key + ']')
  const reload = find('reload'), pause = find('pause'), data = find('data')
  const status = find('status'), time = find('time')
  let stopped = false, paused = false, busy = false, timer
  const visible = () => !document.hidden && root.isConnected && data.isConnected && !stopped
  const observer = new MutationObserver(() => {
    if (!root.isConnected || !data.isConnected) stop()
  })
  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    observer.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
    reload.onclick = pause.onclick = null
    mounts.delete(root)
  }
  function onVisibility() {
    clearTimeout(timer)
    if (visible() && !paused) void update()
  }
  function showState(text, error = false) {
    if (status.textContent !== text) status.textContent = text
    status.classList.toggle('dg-r-alert', error)
  }
  async function update() {
    if (!visible() || busy) return
    clearTimeout(timer)
    busy = reload.disabled = true
    try {
      const sample = await api(path)
      if (stopped || !data.isConnected) return
      data.innerHTML = resumenRendimiento(sample)
      time.textContent = 'Última lectura · ' + clock.format(new Date())
      showState(paused ? 'Actualización pausada' : 'Actualización cada 10 segundos')
    } catch (error) {
      if (stopped || !data.isConnected) return
      data.replaceChildren()
      time.textContent = ''
      if (error?.status === 401 || error?.status === 403) {
        showState('Ingresá con la cuenta de administración para ver las métricas.', true)
        stop()
        pause.hidden = reload.hidden = true
      } else showState('No se pudo consultar el servidor. Volvé a intentar.', true)
    } finally {
      busy = reload.disabled = false
      if (!paused && visible()) timer = setTimeout(update, 10000)
    }
  }
  pause.onclick = () => {
    paused = !paused
    clearTimeout(timer)
    pause.textContent = paused ? 'Reanudar' : 'Pausar'
    showState(paused ? 'Actualización pausada' : 'Consultando el servidor…')
    if (!paused) void update()
  }
  reload.onclick = update
  mounts.set(root, stop)
  observer.observe(document.body, { childList: true, subtree: true })
  document.addEventListener('visibilitychange', onVisibility)
  void update()
  return stop
}
