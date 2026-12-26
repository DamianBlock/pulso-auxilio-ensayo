// Ayudas del pedido: frases rápidas, mapa tras el GPS y reloj de búsqueda.
const ESPERA = 5 * 60 * 1000

document.addEventListener('click', event => {
  const frase = event.target.closest('[data-frase]')
  if (frase) {
    const campo = frase.closest('form').elements.description
    campo.value = frase.dataset.frase
    campo.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const reintento = event.target.closest('[data-reintentar]')
  if (reintento) {
    try { sessionStorage.setItem('busqueda' + reintento.dataset.reintentar, Date.now()) } catch {}
    actualizar()
  }
})

// Con el GPS listo se abre el mapa centrado ahí, para ajustar el punto.
document.addEventListener('gps-listo', event => event.target.querySelector('[data-act="mapa"]')?.click())

function actualizar() {
  for (const caja of document.querySelectorAll('[data-busqueda]')) {
    let desde = Date.parse(caja.dataset.busqueda)
    try { desde = Math.max(desde, Number(sessionStorage.getItem('busqueda' + caja.dataset.pedido)) || 0) } catch {}
    const resta = Math.ceil((desde + ESPERA - Date.now()) / 1000)
    const texto = caja.querySelector('p'), boton = caja.querySelector('[data-reintentar]')
    const mensaje = resta > 0
      ? `Buscando un prestador… ${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, '0')}`
      : 'Todavía no respondió ningún prestador. Podés volver a buscar o cancelar el pedido.'
    if (texto.textContent !== mensaje) texto.textContent = mensaje
    boton.hidden = resta > 0
  }
}
setInterval(actualizar, 1000)
