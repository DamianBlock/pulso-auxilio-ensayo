// Instalación de la PWA desde la portada.
let aviso = null
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  aviso = event
})
addEventListener('appinstalled', () => {
  aviso = null
  const texto = document.querySelector('#pasos')
  if (texto) texto.textContent = 'Listo: buscá el ícono de DaleGo en tu pantalla de inicio.'
})

document.addEventListener('click', async event => {
  if (!event.target.closest('[data-instalar]')) return
  const texto = document.querySelector('#pasos')
  if (instalada()) texto.textContent = 'Ya estás usando la app instalada.'
  else if (aviso) {
    const pedido = aviso
    aviso = null
    await pedido.prompt()
  } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    texto.textContent = 'En iPhone: abrí esta página en Safari, tocá Compartir y después “Agregar a inicio”.'
  } else {
    texto.textContent = 'Abrí el menú del navegador y elegí “Instalar app” o “Agregar a pantalla principal”. Si ya la instalaste, buscá el ícono de DaleGo.'
  }
})
