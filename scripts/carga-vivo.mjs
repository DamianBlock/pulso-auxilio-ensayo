import {duplexPair} from 'node:stream'
import {once} from 'node:events'
import {setImmediate as turno} from 'node:timers/promises'
import {laboratorio,opciones} from './carga.mjs'

// Canales y HTTP en streams locales, sin DNS, puertos, usuarios ni red reales.
export async function entrega(n){
  const lab=await laboratorio(n)
  const clientes=[],destinos=[],vistas=[]
  const frame=Buffer.concat([Buffer.from([129,7]),Buffer.from('refresh')])
  let inicio,invalidas=0,abiertas=0
  try{
    const abrir=async i=>{
      const [client,socket]=duplexPair()
      clientes.push(client)
      Object.assign(socket,{setTimeout(){},setNoDelay(){},setKeepAlive(){},remoteAddress:'127.0.0.1'})
      const recibe=once(client,'data',{signal:AbortSignal.timeout(8000)})
      lab.conectar(i,socket)
      const [res]=await recibe
      if(!res.toString().startsWith('HTTP/1.1 101 '))throw Error('No se pudo abrir el canal de prueba')
      abiertas++
      client.on('data',datos=>{
        if(!datos.equals(frame)||!inicio||i%2===0&&i!==n-2||destinos[i]!==undefined){invalidas++;return}
        destinos[i]=Math.ceil(performance.now()-inicio)
      })
    }
    for(let i=0;i<n;i+=25)await Promise.all(Array.from({length:Math.min(25,n-i)},(_,j)=>abrir(i+j)))
    inicio=performance.now()
    const {id}=await lab.crearPedido()
    const esperadas=n/2+1
    // La entrega es asíncrona tras el commit. Dejar completar el lote
    // antes de comprobar las lecturas de todos los destinatarios.
    for(let j=0;j<100&&destinos.filter(v=>v!==undefined).length<esperadas;j++)await turno()
    const tiempos=destinos.filter(v=>v!==undefined).sort((a,b)=>a-b)
    if(abiertas!==n||invalidas||tiempos.length!==esperadas)throw Error('Cantidad o destinatarios de las señales incorrectos')
    const ids=destinos.map((_,i)=>i).filter(i=>i!==undefined)
    const desde=performance.now()
    let indice=0
    async function trabajador(){
      while(indice<ids.length){
        const i=ids[indice++]
        if(!await lab.actualizado(i,id))throw Error('Lectura posterior al aviso inválida')
        vistas.push(i)
      }
    }
    await Promise.all(Array.from({length:32},trabajador))
    if(invalidas||vistas.length!==esperadas)throw Error('No se validaron todas las vistas')
    return {canales:abiertas,avisos:tiempos.length,p95AvisoMs:tiempos[Math.ceil(.95*tiempos.length)-1],
      ultimoAvisoMs:tiempos.at(-1),lecturas:vistas.length*2,duracionLecturasMs:Math.ceil(performance.now()-desde)}
  }finally{
    for(const client of clientes)client.destroy()
    await lab.close()
  }
}
if(import.meta.main){
  const config=opciones(process.argv.slice(2))
  if(config.k6)throw Error('La prueba de canales usa únicamente el servidor local en memoria.')
  for(const n of config.grupos)console.log(JSON.stringify(await entrega(n)))
}
