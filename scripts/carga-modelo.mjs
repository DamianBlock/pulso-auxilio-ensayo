// Contrato de prueba compartido por Node y k6. No hay URLs de despliegue.
export const escalas = [100, 300, 500, 1000]
export const intervalo = 6000
export const rondas = 2
export const abiertos = 30
export const rutas = ['/api/state', '/api/jobs']

export function persona(i) {
  const conductor = i % 2 === 1
  return {
    id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
    role: conductor ? 'provider' : 'driver',
    app: conductor ? 'conductor' : 'cliente',
    pedidos: conductor ? abiertos : Number(i < abiertos * 2)
  }
}

export function respuestaValida(i, ruta, datos) {
  const usuario = persona(i)
  if (ruta === rutas[0]) {
    return datos?.pilot === true && datos.user?.id === usuario.id &&
      datos.user.role === usuario.role && datos.legal?.pending === false
  }
  return ruta === rutas[1] && Array.isArray(datos?.jobs) &&
    datos.jobs.length === usuario.pedidos &&
    datos.jobs.every(j => j.status === 'open' && j.service === 'tire' &&
      (usuario.role === 'driver' ? j.driver_id === usuario.id :
        ['address', 'lat', 'lon', 'driver_id'].every(k => !(k in j))))
}
