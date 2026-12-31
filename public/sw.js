// La interfaz no debe mostrar pedidos ni estados desactualizados sin conexión.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
// No se muestran textos arbitrarios, ubicaciones ni enlaces del servidor.
self.addEventListener('push',event=>{
  let app
  try{app=event.data.json().app}catch{return}
  if(!['cliente','conductor'].includes(app))return
  event.waitUntil(self.registration.showNotification('DaleGo Piloto',{
    body:'Tenés novedades. Abrí DaleGo para revisarlas.',tag:'piloto-'+app,
    icon:'/'+app+'-192.png',data:{app}
  }))
})
self.addEventListener('notificationclick',event=>{
  event.notification.close()
  const tipo=event.notification.data?.app
  if(!['cliente','conductor',''].includes(tipo))return
  const ruta=tipo?'/'+tipo+'/':'/'
  event.waitUntil((async()=>{
    const ventanas=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    const actual=ventanas.find(v=>new URL(v.url).pathname===ruta)
    if(actual)return actual.focus()
    return self.clients.openWindow(ruta)
  })())
})
self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(()=>{
      const ruta=new URL(event.request.url).pathname
      const gestion=['/admin','/admin/','/gestion','/gestion/'].includes(ruta)
      const inicio=gestion?'/admin':['/cliente/','/conductor/'].includes(ruta)?ruta:'/'
      const ayuda=gestion?'Volvé a conectarte para abrir el panel.':'Volvé a conectarte y revisá tus pedidos antes de volver a enviar.'
      return new Response(
        '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sin conexión</title><h1>Sin conexión</h1><p>'+ayuda+'</p><a href="'+inicio+'">Reintentar</a></html>',
        {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})
    }))
  }
})
