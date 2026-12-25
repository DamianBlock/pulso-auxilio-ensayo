// Agrega a cada campo de contraseña un botón para mostrarla u ocultarla.
function agregar() {
  for (const campo of document.querySelectorAll('input[type="password"]:not([data-ojo])')) {
    campo.dataset.ojo = '1'
    const caja = document.createElement('span'), boton = document.createElement('button')
    caja.className = 'ojo'
    boton.type = 'button'
    boton.textContent = '👁'
    boton.setAttribute('aria-label', 'Mostrar contraseña')
    boton.setAttribute('aria-pressed', 'false')
    boton.addEventListener('click', event => {
      event.preventDefault()
      event.stopPropagation()
      const ver = campo.type === 'password'
      campo.type = ver ? 'text' : 'password'
      boton.textContent = ver ? '🙈' : '👁'
      boton.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña')
      boton.setAttribute('aria-pressed', String(ver))
    })
    campo.before(caja)
    caja.append(campo, boton)
  }
}
new MutationObserver(agregar).observe(document.documentElement, { childList: true, subtree: true })
