function clavePublica(valor){
  const base=valor.replaceAll('-','+').replaceAll('_','/')
  return Uint8Array.from(atob(base),c=>c.charCodeAt(0))
}

function claveAnterior(suscripcion,valor){
  const guardada=suscripcion?.options?.applicationServerKey
  if(!guardada)return false
  const actual=clavePublica(valor),anterior=new Uint8Array(guardada)
  return anterior.length!==actual.length||anterior.some((byte,i)=>byte!==actual[i])
}

// Se pide permiso únicamente al tocar Activar. Una suscripción del mismo
// navegador puede pertenecer a otra sesión. Nunca revocarla por un conflicto.
export async function conectarAvisosPush(root,{api,cuenta,vigente,cambio,entorno=globalThis}){
  if(!root)return
  const estado=root.querySelector('small'),boton=root.querySelector('button')
  const actual=()=>root.isConnected&&cuenta===vigente()
  const mensaje=texto=>{if(actual())estado.textContent=texto}
  const {Notification:avisos,navigator}=entorno
  if(!avisos?.requestPermission||!navigator.serviceWorker?.getRegistration||!entorno.PushManager){
    mensaje('El navegador no permite estos avisos. En iPhone, abrí la app desde la pantalla de inicio.')
    return
  }
  let config,registro,suscripcion,renovar=false
  function mostrar(){
    const activo=config.subscribed
    const bloqueado=avisos.permission==='denied'
    const sinVencer=!!suscripcion&&(suscripcion.expirationTime==null||suscripcion.expirationTime>Date.now())
    const disponible=activo&&config.enabled&&sinVencer&&!renovar&&avisos.permission==='granted'
    boton.hidden=!activo&&(bloqueado||!config.enabled||renovar)
    boton.textContent=activo?'Desactivar avisos en este dispositivo':'Activar avisos en este dispositivo'
    mensaje(!config.enabled?'Los envíos están en pausa. Podés quitar la asociación de este dispositivo.':
      renovar?'La clave de avisos cambió. Cliente y Conductor comparten el permiso. Antes de restablecer las notificaciones de DaleGo en el navegador, revisá ambas apps. Después volvé a abrir la app y activá los avisos.':
      bloqueado?'Revisá los permisos de notificaciones del sitio.':
      disponible?'Avisos activados hasta que cierres sesión o venza el acceso.':
      activo?'El dispositivo perdió la suscripción o el permiso. Desactivá y volvé a activar los avisos.':
      'Podés recibir avisos de tus pedidos aunque cierres la app, mientras dure tu sesión. El aviso no incluye datos del pedido.')
    cambio(disponible)
  }
  try{
    config=await api('/api/push')
    if(!actual())return
    if(!config.enabled&&!config.subscribed)return mensaje('Los avisos con la app cerrada todavía no están habilitados en el servidor.')
    if(config.enabled){
      registro=await navigator.serviceWorker.getRegistration()
      if(!registro?.active||!registro.pushManager)return mensaje('Volvé a abrir la app para preparar los avisos.')
      suscripcion=await registro.pushManager.getSubscription()
      renovar=claveAnterior(suscripcion,config.publicKey)
    }
    if(!actual())return
    mostrar()
  }catch{return mensaje('No pudimos consultar los avisos. Volvé a intentarlo.')}
  boton.onclick=async()=>{
    if(!actual()||boton.disabled||boton.hidden)return
    boton.disabled=true
    try{
      if(config.subscribed){
        config=await api('/api/push',{action:'unsubscribe',expected_user_id:cuenta})
        // La baja en el servidor es suficiente. El registro del navegador
        // está compartido por ambas PWA y puede haberse reasignado.
      }else{
        const permiso=avisos.permission==='granted'?'granted':await avisos.requestPermission()
        if(!actual())return
        if(permiso!=='granted')return mensaje('No se activaron los avisos. Podés revisar los permisos del sitio.')
        try{
          suscripcion=await registro.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:clavePublica(config.publicKey)})
        }catch(error){
          // Algunos navegadores no exponen la clave de la suscripción anterior.
          if(error.name!=='InvalidStateError'||!suscripcion)throw error
          renovar=true
          if(actual())mostrar()
          return
        }
        if(!actual())return
        config=await api('/api/push',{action:'subscribe',expected_user_id:cuenta,subscription:suscripcion.toJSON()})
      }
      if(actual())mostrar()
    }catch(error){
      mensaje(error.status===409?error.message:'No se pudo cambiar la configuración. Revisá los permisos y la conexión.')
    }finally{boton.disabled=false}
  }
}
