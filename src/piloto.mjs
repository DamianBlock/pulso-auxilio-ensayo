import {start} from './server.mjs'
import {check} from './util.mjs'

// Entrada exclusiva del piloto compartido. Si falta la conexión, nunca
// iniciar una base temporal ni cargar los perfiles públicos de ensayo.
export function pilotConfig(env){
  const publicOrigin=env.RENDER_EXTERNAL_URL||env.PUBLIC_ORIGIN
  const port=Number(env.PORT||10000)
  check(Number.isInteger(port)&&port>0&&port<=65535&&publicOrigin?.startsWith('https://')&&
    new URL(publicOrigin).origin===publicOrigin,'Configurá el puerto y el origen HTTPS del piloto.')
  check(!env.ADMIN_PHONE&&!env.ADMIN_PASSWORD&&!env.DB_FILE&&!env.DALEGO_CONSULTAS_SHA256,
    'El piloto usa invitaciones privadas y una base exclusiva.')
  let db
  try{db=new URL(env.DATABASE_URL)}catch{throw Error('Falta la conexión PostgreSQL del piloto.')}
  check(['postgresql:','postgres:'].includes(db.protocol)&&db.username==='dalego_app'&&
    db.password&&db.pathname==='/dalego'&&db.hostname.endsWith('.neon.tech'),
    'Se requiere el rol de aplicación de la base del piloto.')
  db.search=''
  db.searchParams.set('sslmode','verify-full')
  return {pilot:true,production:true,host:'0.0.0.0',port,publicOrigin,url:db.href}
}

if(import.meta.main){
  try{
    const app=await start(pilotConfig(process.env))
    console.log('DaleGo Piloto · PostgreSQL · '+app.origin)
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{await app.close();process.exit(0)})
  }catch(e){
    const code=/^[0-9A-Z_]{3,35}$/.test(e.code||'')?e.code:'CONFIG'
    console.error('No se pudo iniciar DaleGo Piloto. Revisá conexión, esquema y configuración.',code)
    process.exitCode=1
  }
}
