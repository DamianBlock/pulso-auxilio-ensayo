// Buscador y filtro por estado del panel. Se vuelve a aplicar cuando la pantalla se actualiza.
let texto = '', estado = '', pantalla = location.hash
function aplicar() {
  if (location.hash !== pantalla) { pantalla = location.hash; texto = estado = '' }
  const buscador = document.querySelector('[data-buscar]'), selector = document.querySelector('[data-filtrar]')
  if (!buscador && !selector) return
  if (buscador && buscador.value !== texto) buscador.value = texto
  if (selector && selector.value !== estado) selector.value = estado
  for (const fila of document.querySelectorAll('#main [data-estado]')) {
    fila.hidden = Boolean((estado && fila.dataset.estado !== estado) || (texto && !fila.textContent.toLowerCase().includes(texto.toLowerCase())))
  }
}
document.addEventListener('input', event => {
  if (event.target.matches('[data-buscar]')) texto = event.target.value
  else if (event.target.matches('[data-filtrar]')) estado = event.target.value
  else return
  aplicar()
})
new MutationObserver(aplicar).observe(document.documentElement, { childList: true, subtree: true })
