import {start} from './server.mjs'

// Punto de entrada exclusivo del servicio de práctica. Nunca pasa credenciales
// operativas al servidor. El origen de confianza proviene del alojamiento.
export function cloudConfig(env){
  if(env.DATABASE_URL||env.DB_FILE||env.ADMIN_PHONE||env.ADMIN_PASSWORD){
    throw Error('El ensayo web no admite credenciales ni bases operativas.')
  }
  const publicOrigin=env.RENDER_EXTERNAL_URL||env.PUBLIC_ORIGIN
  const port=Number(env.PORT||10000)
  if(!Number.isInteger(port)||port<1||port>65535||!publicOrigin?.startsWith('https://')||new URL(publicOrigin).origin!==publicOrigin){
    throw Error('Configurá el puerto y el origen HTTPS de la demo.')
  }
  return {host:'0.0.0.0',port,publicOrigin,trial:true,demo:true,example:true,filename:':memory:',url:'',
    consultasSha256:env.DALEGO_CONSULTAS_SHA256}
}
if(import.meta.main){
  const app=await start(cloudConfig(process.env))
  console.log('DaleGo · Ensayo por navegador · '+app.origin)
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{await app.close();process.exit(0)})
}
