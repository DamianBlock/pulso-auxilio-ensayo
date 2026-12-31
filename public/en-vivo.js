// La sesión viaja por la cookie segura del perfil. No guardar tokens ni
// coordenadas, y volver a pedir los datos por HTTP con sus permisos normales.
export function crearEnVivo(refrescar, entorno=globalThis){
  let ws,reintento,pendiente,cuenta='',intentos=0,ultimo=0,novedad=false
  const limpiar=()=>{
    clearTimeout(reintento)
    clearTimeout(pendiente)
    reintento=pendiente=null
    novedad=false
    const anterior=ws
    ws=null
    anterior?.close()
  }
  const actualizar=()=>{
    if(pendiente)return
    pendiente=setTimeout(()=>{
      pendiente=null
      const aviso=novedad
      novedad=false
      if(cuenta)void refrescar(aviso)
    },200)
  }
  function volver(){
    if(!cuenta||reintento)return
    const espera=Math.min(30000,1000*2**Math.min(5,intentos++))
    reintento=setTimeout(()=>{reintento=null;abrir()},espera+Math.floor(Math.random()*500))
  }
  function abrir(){
    if(!cuenta||ws||reintento||!entorno.WebSocket||entorno.location?.protocol!=='https:')return
    const canal=cuenta.split('/')[0]
    let nuevo
    try{nuevo=new entorno.WebSocket('wss://'+entorno.location.host+'/api/live/'+canal)}
    catch{volver();return}
    ws=nuevo
    nuevo.onopen=()=>{
      if(ws!==nuevo)return
      intentos=0
      ultimo=Date.now()
      actualizar()
    }
    nuevo.onmessage=evento=>{
      if(nuevo!==ws||evento.data!=='refresh')return
      novedad=true
      actualizar()
    }
    nuevo.onclose=()=>{
      if(ws!==nuevo)return
      ws=null
      volver()
    }
    nuevo.onerror=()=>{if(nuevo===ws&&nuevo.readyState<2)nuevo.close()}
  }
  return {
    sync(canal,id){
      const siguiente=id&&['cliente','conductor'].includes(canal)?canal+'/'+id:''
      if(siguiente!==cuenta){
        cuenta=siguiente
        limpiar()
        intentos=0
      }
      abrir()
    },
    get conectado(){return ws?.readyState===1},
    sondeo(){
      if(this.conectado&&Date.now()-ultimo<45000)return
      ultimo=Date.now()
      return refrescar()
    }
  }
}
