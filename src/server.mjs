import {createServer} from 'node:http'
import release from '../package.json' with {type:'json'}
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {verificarClave} from './clave-consultas.mjs'
import {canalApp,paginaApp} from './apps.mjs'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {openDb} from './db.mjs'
import {check,SERVICES} from './util.mjs'
import {bootstrap, auth, state, currentUser, sid} from './auth.mjs'
import {createMetrics} from './metricas.mjs'
import {createPush} from './push.mjs'
import {createRealtime} from './tiempo-real.mjs'
import {pilotAccountPaths,pilotMail} from './acceso-piloto.mjs'
import {lastChoice,legalState,requireAcceptance,recordConsent,changeMarketing} from './consentimiento.mjs'
import {management} from './management.mjs'
import {createVerification,iniciarVerificacion,avisarVencimientos} from './verificacion.mjs'
import {jobsApi} from './jobs.mjs'
import {createExample} from './example.mjs'
import {trialPool,trialQuotes} from './trial.mjs'
import {consultas,purgarConsultas} from './consultas.mjs'
import {captacion} from './captacion.mjs'
import {privacyRequests} from './privacidad.mjs'
import {taller,tarjeta} from './taller.mjs'

const types={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webmanifest:'application/manifest+json',png:'image/png',webp:'image/webp'}
const assets=new Set(['index.html','style.css','app.js','acceso-piloto.js','detail.js','panels.js','panels.css','auxilio.svg','mark.svg','manifest.webmanifest','sw.js','icons.js','icon-180.png','icon-192.png','icon-512.png',
  'mostrar-clave.js','captacion.js','territorio.js','mapa-captacion.js','mapa-captacion.css','presupuesto.js','revision-piloto.js',
  'taller.js','taller.css','tarjeta.js','tarjeta.css','qr.js',
  'en-vivo.js','avisos-push.js','rendimiento.js','rendimiento.css','verificacion.js','verificacion.css',
  ...Object.keys(SERVICES).map(key=>key+'-mini-v1.webp'),
  ...Object.keys(SERVICES).filter(key=>!['tow','maintenance'].includes(key)).map(key=>key+'-v1.webp'),
  'motivos.js','motivos.css','mapa.js','mapa.css','ubicacion.js','traslado.js','traslado.css','identidad.js','identidad.css','comparar.css','consultas.js','consultas.css',
  'instalar.js','instalar.css','cliente-192.png','cliente-512.png','conductor-192.png','conductor-512.png',
  'gestion-192.png','gestion-512.png',
  'inicio-piloto.js','piloto.css','mecanica-v1.webp','grua-v1.webp','moto-v1.webp','moto-ruta-v1.webp','moto-service-v1.webp'])
const accountPaths=['/api/login','/api/register','/api/demo','/api/logout']
function protect(res,secure,websocket){
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self' https://photon.komoot.io https://router.project-osrm.org"+websocket)
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)')
  res.setHeader('Cache-Control','no-store')
  if(secure) res.setHeader('Strict-Transport-Security','max-age=31536000')
}
function send(res,data,code=200){
  const json=JSON.stringify(data)
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
  res.end(json)
}
async function parse(req,max=32768){
  check(req.headers['content-type']?.split(';')[0].toLowerCase()==='application/json','Se requiere JSON.',415)
  let size=0
  const chunks=[]
  for await(const chunk of req){
    size+=chunk.length
    check(size<=max,'Solicitud demasiado grande.',413)
    chunks.push(chunk)
  }
  let b
  try{ b=JSON.parse(Buffer.concat(chunks).toString('utf8')) }catch{check(false,'JSON inválido.')}
  check(b && typeof b==='object' && !Array.isArray(b),'Se esperaba un objeto.')
  return b
}
// La visita dura como máximo una hora. Su identificador es distinto del de
// autenticación y se descarta al iniciar sesión. No se vincula con la cuenta.
function visitas(secure){
  const secret=randomBytes(32)
  const sign=value=>createHmac('sha256',secret).update(value).digest('hex')
  const attrs='; Path=/; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')
  const name=secure?'__Host-dgVisita':'dgVisita'
  const read=req=>req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1)
  return {
    clear(req,res){
      if(read(req))res.appendHeader('Set-Cookie',name+'='+attrs+'; Max-Age=0')
    },
    get(req){
      const match=/^([a-f0-9]{48})\.(\d{13})\.([a-f0-9]{64})$/.exec(read(req)||'')
      if(match&&Number(match[2])>Date.now()&&timingSafeEqual(Buffer.from(match[3]),Buffer.from(sign(match[1]+'.'+match[2]))))
        return {visitor:match[1]}
      const visitor=randomBytes(24).toString('hex')
      const value=visitor+'.'+(Date.now()+3600000)
      return {visitor,cookie:name+'='+value+'.'+sign(value)+attrs}
    }
  }
}
function limiter(){
  const limits=new Map()
  return (key,cap)=>{
    const now=Date.now()
    let record=limits.get(key)
    if(!record||now>=record.until){
      if(limits.size>=10000) for(const [k,v] of limits) if(now>=v.until) limits.delete(k)
      check(limits.size<10000,'Reintentá en un minuto.',429)
      record={count:0,until:now+60000}
      limits.set(key,record)
    }
    check(++record.count<=cap,'Demasiados intentos. Reintentá en un minuto.',429)
  }
}
export async function start({filename,url,port=4310,host='127.0.0.1',demo=false,example=false,listen=true,publicOrigin='',admin,production=false,trial=false,consultasSha256,pilot=false,mail=pilot&&production?pilotMail():null,
  pushTransport,pushEnv=production?process.env:{},verification=false,verificationEnv=production?process.env:{},contactTransport}={}){
  if(pilot)check(!trial&&!demo&&!example&&!admin&&publicOrigin.startsWith('https://')&&
    (production||(!listen&&filename===':memory:'&&url==='')),'El piloto requiere un entorno separado, sin perfiles públicos.')
  check(!example || demo,'El ejemplo solo está disponible en la demo.')
  if(trial)check(demo&&example&&!production&&!url&&!admin&&(!filename||filename===':memory:')&&publicOrigin.startsWith('https://'),
    'El ensayo web requiere HTTPS y ejemplos aislados, sin base persistente ni administrador externo.')
  check(!demo || trial || (!production && host==='127.0.0.1' && !publicOrigin && !url && (!filename||filename===':memory:')),
    'La demo requiere localhost y base descartable.')
  check(!production || (publicOrigin.startsWith('https://') && url),'Producción requiere origen HTTPS y PostgreSQL.')
  check(host==='127.0.0.1'||publicOrigin.startsWith('https://'),'Configurá un origen HTTPS público detrás de un proxy.')
  if(publicOrigin) check(new URL(publicOrigin).origin===publicOrigin,'PUBLIC_ORIGIN debe ser un origen sin barra final.')
  const documents=production||pilot||verification?createVerification({simulation:pilot||demo,accountEmail:!!(pilot&&mail),env:verificationEnv,transport:contactTransport}):null
  check(!trial||!documents,'La demo pública no admite verificación.')
  const base=await openDb(demo?{filename:':memory:',url:''}:{filename,url})
  let local,live,push
  const metrics=pilot?createMetrics():null
  const websocket=pilot?' wss://'+new URL(publicOrigin).host:''
  try{
    if(!trial){
      if(!demo)await iniciarVerificacion(base,documents)
      const actors=await bootstrap(base,demo,admin)
      if(demo&&documents)await iniciarVerificacion(base,documents)
      local={db:base,actors,examples:example?await createExample(base,actors):null}
      if(pilot){
        check(production||pushEnv.DALEGO_PUSH_ENABLED!=='1'||typeof pushTransport==='function','Usá un transporte simulado en pruebas.')
        push=await createPush({db:base,env:pushEnv,transport:pushTransport})
      }
    }
  }catch(error){await base.close();throw error}
  const pool=trial?trialPool():null
  let cleanup
  if(!trial){
    const purge=()=>base.transaction(tx=>purgarConsultas(tx))
    try{await purge()}catch(error){await push?.close();await base.close();throw error}
    cleanup=setInterval(()=>purge().catch(()=>console.error('No se pudo depurar el registro de consultas.')),86400000)
    cleanup.unref()
  }
  let alarm,running
  if(documents&&push?.enabled){
    const checkDates=()=>{
      if(!running)running=avisarVencimientos(base,push)
        .catch(()=>console.error('No se pudieron procesar los avisos de vigencia.')).finally(()=>{running=null})
    }
    alarm=setInterval(checkDates,3600000)
    alarm.unref()
    checkDates()
  }
  async function dispose(){clearInterval(cleanup);clearInterval(alarm);await running;await push?.close();await pool?.close();await base.close()}
  const limit=limiter(),secure=publicOrigin.startsWith('https://')
  // El perfil de práctica es público. La autorización se renueva en cada lectura.
  // Limitar también el costo simultáneo de scrypt entre prácticas distintas.
  let verificaciones=0
  async function autorizarInforme(method,body){
    const error='Acceso privado. Revisá la clave de administración.'
    check(method==='POST'&&Object.keys(body).length===1&&typeof body.clave==='string',error,403)
    limit('informe:total',30)
    check(verificaciones<2,'Reintentá en unos segundos.',429)
    verificaciones++
    try{check(await verificarClave(body.clave,consultasSha256),error,403)}
    finally{verificaciones--}
  }
  const sessions=visitas(secure)
  let origin=publicOrigin||'http://'+host+':'+(port||4310)
  const server=createServer({requestTimeout:20000,headersTimeout:10000},async (req,res)=>{
    metrics?.observe(req,res)
    protect(res,secure,websocket)
    let scope
    if(trial||pilot){
      res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive')
    }
    try{
      check(req.headers.host===new URL(origin).host,'Servidor no reconocido.',403)
      const method=req.method,path=req.url.split('?')[0]
      check(['GET','POST'].includes(method),'Método no permitido.',405)
      if(path==='/healthz' && method==='GET'){
        res.setHeader('X-DaleGo-Version',release.version)
        // El piloto valida PostgreSQL al arrancar. El chequeo recurrente de
        // Render no debe impedir que Neon suspenda el cómputo sin actividad.
        if(!pilot)await base.get('SELECT 1 AS alive')
        return send(res,{ok:true})
      }
      if(method==='GET' && !path.startsWith('/api/')){
        if((trial||pilot)&&await paginaApp(path,res,pilot))return
        const file=path==='/'?'index.html':path.slice(1)
        check(assets.has(file),'Recurso inexistente.',404)
        const content=await readFile(new URL('../public/'+file,import.meta.url))
        const mime=types[file.split('.').at(-1)]
        // Solo las fotos públicas con versión se reutilizan al volver al inicio.
        if(mime==='image/webp')res.setHeader('Cache-Control','public, max-age=2592000, immutable')
        res.writeHead(200,{'Content-Type':['image/png','image/webp'].includes(mime)?mime:mime+'; charset=utf-8'})
        return res.end(content)
      }
      const verificationPath=path==='/api/verificacion'||path.startsWith('/api/verificacion/')
      const upload=documents&&!documents.simulation&&path==='/api/verificacion/presentar'
      let body={}
      if(method==='POST'){
        check(req.headers.origin===origin,'Origen no autorizado.',403)
        if(trial)check(!['/api/register','/api/login'].includes(path),'Usá los perfiles ficticios en la demo.',403)
        const ip=req.socket.remoteAddress
        if(verificationPath&&documents){
          limit('verification:'+ip,600)
          if(upload){
            const channel=canalApp(req,trial||pilot)
            const owner=await currentUser(local.db,req,channel.cookieName)
            check(owner,'Ingresá para continuar.',401)
            check(['driver','provider'].includes(owner.role)&&owner.id===req.headers['x-dalego-cuenta'],'Solo el titular puede enviar adjuntos.',403)
            limit('foto:'+owner.id,30)
          }
        }else limit('post'+ip,160)
        if(['/api/register','/api/login'].includes(path)||(pilot&&pilotAccountPaths.includes(path))) limit('auth'+ip,16)
        body=await parse(req,upload?685000:32768)
      }
      if(trial&&path==='/api/state'&&method==='GET')limit('state'+req.socket.remoteAddress,300)
      const {cookieName,rol=pilot?'admin':undefined}=canalApp(req,trial||pilot)
      scope=trial?await pool.acquire(req,res,path):local
      const {db,actors,examples}=scope
      if(method==='POST'&&(accountPaths.includes(path)||(pilot&&pilotAccountPaths.includes(path)))){
        if(pilot)check(path!=='/api/demo','No hay perfiles de práctica en el piloto.',403)
        if(rol&&path==='/api/demo')check(actors.get(body.as)?.role===rol,'Perfil no disponible para esta app.',403)
        const response=await auth({db,path,body,actors,secure,req,res,cookieName,pilot,mail,rol})
        if(pilot&&path==='/api/logout')live.revoke(sid(req,cookieName))
        if(!trial)sessions.clear(req,res)
        return send(res,response)
      }
      let visitCookie,change
      const dispatch=async tx=>{
        const user=await currentUser(tx,req,cookieName)
        if(rol&&user)check(user.role===rol,'Perfil no disponible para esta app.',403)
        if(pilot){
          if(user&&path!=='/api/admin/rendimiento')metrics.active(user.id)
          const cardPath=path.match(/^\/api\/tarjetas\/([^/]{1,80})$/)
          if(cardPath&&method==='GET'){
            limit('tarjetas:'+req.socket.remoteAddress,180)
            return tarjeta({db:tx,pilot,method,token:cardPath[1]})
          }
          if(path==='/api/pilot/consent'||path==='/api/pilot/marketing'){
            check(method==='POST','Método no permitido.',405)
            check(user,'Ingresá para continuar.',401)
            if(path==='/api/pilot/consent')return recordConsent(tx,user,body)
            return changeMarketing(tx,user,body,await lastChoice(tx,user))
          }
          const choice=await lastChoice(tx,user)
          if(path==='/api/state'&&method==='GET'){
            // Hasta confirmar, no exponer la ficha, los vínculos ni zonas inactivas.
            const view=await state(tx,choice?user:null,false)
            const pilotVerified=!!(user&&choice&&mail&&await tx.get('SELECT 1 AS ok FROM pilot_verified WHERE user_id=?',user.id))
            if(user&&choice)view.verification=await documents.summary(tx,user)
            return {...view,user,pilot:true,pilotMail:!!mail,pilotVerified,legal:legalState(user,choice,view.settings)}
          }
          // Permitir a cada persona consultar sus propios pedidos de privacidad
          // aunque tenga pendiente revisar una nueva edición de las condiciones.
          if(path==='/api/pilot/privacy')return privacyRequests({db:tx,user,method,body,admin:false})
          if(user)requireAcceptance(choice)
          if(path==='/api/admin/rendimiento'){
            check(user,'Ingresá para continuar.',401)
            check(user.role==='admin','Solo para administración.',403)
            check(method==='GET','Método no permitido.',405)
            check(req.url===path,'No se admiten parámetros.')
            return metrics.snapshot(live.count())
          }
          if(path==='/api/push'){
            check(user,'Ingresá para continuar.',401)
            check(['provider','driver'].includes(user.role),'Solo para Cliente y Conductor.',403)
            check(req.url===path,'No se admiten parámetros.')
            if(method==='POST')limit('push:'+user.id,12)
            return push.handle({db:tx,user,method,body,req,cookieName})
          }
          if(path==='/api/taller'||cardPath){
            const expected=req.headers['x-dalego-cuenta']
            if(expected&&user)check(expected===user.id,'La sesión cambió. Volvé a abrir la aplicación.',409)
          }
          if(path==='/api/taller'){
            check(user,'Ingresá para abrir Mi taller.',401)
            check(user.role==='provider','Solo para prestadores.',403)
            return taller({db:tx,user,pilot,method,body})
          }
          if(cardPath){
            check(user,'Ingresá como cliente para consultar.',401)
            check(user.role==='driver','Solo para clientes.',403)
            limit('consulta-tarjeta:'+user.id,20)
            return tarjeta({db:tx,user,pilot,method,token:cardPath[1],body})
          }
          if(path==='/api/admin/privacy')return privacyRequests({db:tx,user,method,body,admin:true})
        }
        if(path==='/api/admin/captacion')return captacion({db:tx,user,method,body,pilot})
        if(path==='/api/consultas'||path==='/api/admin/consultas'){
          if(demo&&path==='/api/admin/consultas'){
            check(user,'Ingresá para continuar.',401)
            check(user.role==='admin','Solo para administración.',403)
            limit('informe:'+user.id,12)
            await autorizarInforme(method,body)
            return consultas({db:tx,user,path,method:'GET',body:{},trial})
          }
          const guest=!user&&path==='/api/consultas'&&method==='POST'
          const visit=guest?(trial?{visitor:scope.visitor}:sessions.get(req)):null
          if(visit||user)limit('precios:'+(user?.id||visit.visitor),45)
          const result=await consultas({db:tx,user,method,path,body,trial,visitor:visit?.visitor})
          check(result!==undefined,'Ruta inexistente.',404)
          visitCookie=visit?.cookie
          return result
        }
        if(path==='/api/state'&&method==='GET'){
          const view=await state(tx,user,demo)
          if(documents&&user)view.verification=await documents.summary(tx,user)
          if(trial)view.trial=true
          if(examples){
            view.example_job_id=examples.car
            view.example_moto_job_id=examples.moto
          }
          return view
        }
        check(user,'Ingresá para continuar.',401)
        const ctx={db:tx,method,path,user,body,trial,pilot,documents,demoActors:trial?actors:null}
        if(verificationPath){
          check(documents,'Verificación no disponible en este entorno.',404)
          check(req.url===path,'No se admiten parámetros.')
          check(req.headers['x-dalego-cuenta']===user.id,'Cambió la cuenta. Volvé a abrir la aplicación.',409)
          limit('docs:'+user.id,user.role==='admin'?480:120)
          return documents.handle(ctx)
        }
        if(documents&&method==='POST'&&user.role==='driver'&&(path==='/api/jobs'||/^\/api\/jobs\/[^/]+\/accept$/.test(path))){
          await documents.authorize(tx,user)
        }
        if(pilot&&method==='POST'){
          if(path==='/api/jobs')ctx.onCreated=id=>{change={id,action:'created',actor:user.id}}
          const action=/^\/api\/jobs\/([^/]+)\/(quotes|accept|status|messages|additions|review)$/.exec(path)
          if(action)change={id:action[1],action:action[2],actor:user.id}
        }
        if(trial&&method==='POST'&&path==='/api/jobs'&&body.simulate===true){
          ctx.onCreated=id=>trialQuotes(tx,actors,id,body.service.trim())
        }
        const result=(await management(documents?.simulation&&path==='/api/profile'?{...ctx,trial:true}:ctx))??(await jobsApi(ctx))
        check(result!==undefined,'Ruta inexistente.',404)
        return result
      }
      const response=await (method==='POST'?db.transaction(dispatch):dispatch(db))
      if(verificationPath){
        const result=typeof response.deliver==='function'?await response.deliver():response
        if(result.error)return send(res,{error:result.error},result.status)
        return send(res,result)
      }
      if(change)live.changed(change)
      if(visitCookie)res.setHeader('Set-Cookie',visitCookie)
      send(res,response)
    }catch(err){
      if(pilot&&err.status===503&&req.url==='/api/push'&&!res.headersSent){
        return send(res,{error:'Los avisos todavía no están disponibles.'},503)
      }
      if(pilot&&err.status===503&&['/api/pilot/email','/api/pilot/link-email'].includes(req.url.split('?')[0])&&!res.headersSent){
        return send(res,{error:'No pudimos enviar el correo. Esperá un minuto y volvé a intentarlo.'},503)
      }
      const status=Number.isInteger(err.status)&&err.status>=400&&err.status<500?err.status:500
      if(status===500) console.error('Error interno',err.code||err.name,err.stack?.split('\n')[1])
      if(!res.headersSent) send(res,{error:status===500?'No se pudo completar la operación.':err.message},status)
      else res.end()
    }finally{scope?.release?.()}
  })
  if(pilot)live=createRealtime({server,db:base,origin,limit,push})
  if(listen){
    try{
      server.listen(port,host)
      await once(server,'listening')
      if(!publicOrigin) origin='http://'+host+':'+server.address().port
    }catch(error){await live?.close();await dispose();throw error}
  }
  return {server,db:base,origin,async close(){
    await live?.close()
    if(server.listening) await new Promise(resolve=>server.close(resolve))
    await dispose()
  }}
}
if(import.meta.main){
  const e=process.env, demo=process.argv.includes('--demo')
  const app=await start({demo,example:process.argv.includes('--example'),host:e.HOST||'127.0.0.1',port:Number(e.PORT||4310),url:demo?'':e.DATABASE_URL,
    verification:!demo||process.argv.includes('--documentos'),verificationEnv:e,
    publicOrigin:e.PUBLIC_ORIGIN,production:e.NODE_ENV==='production',consultasSha256:e.DALEGO_CONSULTAS_SHA256,admin:{phone:e.ADMIN_PHONE,password:e.ADMIN_PASSWORD}})
  console.log('DaleGo | '+(demo?'Práctica local en memoria':'Modo persistente')+' | '+app.origin)
  for(const signal of ['SIGTERM','SIGINT']) process.once(signal,async()=>{await app.close();process.exit(0)})
}
