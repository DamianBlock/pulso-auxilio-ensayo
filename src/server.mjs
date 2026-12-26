import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {openDb} from './db.mjs'
import {check} from './util.mjs'
import {bootstrap, auth, state, currentUser,changePhone,changePassword} from './auth.mjs'
import {management} from './management.mjs'
import {jobsApi} from './jobs.mjs'
import {createExample} from './example.mjs'
import {trialPool,trialQuotes} from './trial.mjs'
import {googleVerifier} from './google.mjs'

const types={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webmanifest:'application/manifest+json',png:'image/png'}
const assets=new Set(['index.html','style.css','app.js','detail.js','panels.js','panels.css','auxilio.svg','mark.svg','manifest.webmanifest','sw.js','icons.js','icon-180.png','icon-192.png','icon-512.png','portada.js','portada.css','mapa.js','mapa.css','filtro.js','ojo.js','pedido.js','legal.html'])
const accountPaths=['/api/login','/api/register','/api/google','/api/demo','/api/logout']
function protect(res,secure){
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: https://tile.openstreetmap.org")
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
async function parse(req){
  check(req.headers['content-type']?.split(';')[0].toLowerCase()==='application/json','Se requiere JSON.',415)
  let size=0
  const chunks=[]
  for await(const chunk of req){
    size+=chunk.length
    check(size<=32768,'Solicitud demasiado grande.',413)
    chunks.push(chunk)
  }
  let b
  try{ b=JSON.parse(Buffer.concat(chunks).toString('utf8')) }catch{check(false,'JSON inválido.')}
  check(b && typeof b==='object' && !Array.isArray(b),'Se esperaba un objeto.')
  return b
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
export async function start({filename,url,port=4310,host='127.0.0.1',demo=false,example=false,listen=true,publicOrigin='',admin,production=false,trial=false,googleClientId='',googleKeys,requireConsent=false}={}){
  const google=googleClientId&&!demo?googleVerifier(googleClientId,googleKeys):null
  check(!example || demo,'El ejemplo solo está disponible en la demo.')
  if(trial)check(demo&&example&&!production&&!url&&!admin&&(!filename||filename===':memory:')&&publicOrigin.startsWith('https://'),
    'El ensayo web requiere HTTPS y ejemplos aislados, sin base persistente ni administrador externo.')
  check(!demo || trial || (!production && host==='127.0.0.1' && !publicOrigin && !url && (!filename||filename===':memory:')),
    'La demo requiere localhost y base descartable.')
  check(!production || (publicOrigin.startsWith('https://') && url),'Producción requiere origen HTTPS y PostgreSQL.')
  check(host==='127.0.0.1'||publicOrigin.startsWith('https://'),'Configurá un origen HTTPS público detrás de un proxy.')
  if(publicOrigin) check(new URL(publicOrigin).origin===publicOrigin,'PUBLIC_ORIGIN debe ser un origen sin barra final.')
  const base=await openDb(demo?{filename:':memory:',url:''}:{filename,url})
  let local
  try{
    if(!trial){
      const actors=await bootstrap(base,demo,admin)
      local={db:base,actors,examples:example?await createExample(base,actors):null}
    }
  }catch(error){await base.close();throw error}
  const pool=trial?trialPool():null
  async function dispose(){await pool?.close();await base.close()}
  const limit=limiter(),secure=publicOrigin.startsWith('https://')
  let origin=publicOrigin||'http://'+host+':'+(port||4310)
  const server=createServer({requestTimeout:20000,headersTimeout:10000},async (req,res)=>{
    protect(res,secure)
    if(google){
      const gsi='https://accounts.google.com/gsi/'
      res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy')+`; script-src 'self' ${gsi}client; frame-src ${gsi}; connect-src 'self' ${gsi}; style-src 'self' ${gsi}style`)
      res.setHeader('Referrer-Policy','strict-origin-when-cross-origin')
    }
    let scope
    if(trial){
      res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
      res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive')
    }
    try{
      check(req.headers.host===new URL(origin).host,'Servidor no reconocido.',403)
      const method=req.method,path=req.url.split('?')[0]
      check(['GET','POST'].includes(method),'Método no permitido.',405)
      if(path==='/healthz' && method==='GET'){
        await base.get('SELECT 1 AS alive')
        return send(res,{ok:true})
      }
      if(method==='GET' && !path.startsWith('/api/')){
        const file=path==='/'?'index.html':path.slice(1)
        check(assets.has(file),'Recurso inexistente.',404)
        const content=await readFile(new URL('../public/'+file,import.meta.url))
        res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)]+'; charset=utf-8'})
        return res.end(content)
      }
      let body={}
      if(method==='POST'){
        check(req.headers.origin===origin,'Origen no autorizado.',403)
        if(trial)check(!['/api/register','/api/login','/api/google'].includes(path),'Usá los perfiles ficticios en la demo.',403)
        const ip=req.socket.remoteAddress
        limit('post'+ip,160)
        if(['/api/register','/api/login','/api/google','/api/phone','/api/password'].includes(path)) limit('auth'+ip,16)
        body=await parse(req)
      }
      if(trial&&path==='/api/state'&&method==='GET')limit('state'+req.socket.remoteAddress,300)
      scope=trial?await pool.acquire(req,res,path):local
      const {db,actors,examples}=scope
      if(method==='POST'&&accountPaths.includes(path))return send(res,await auth({db,path,body,actors,secure,req,res,google,requireConsent}))
      const dispatch=async tx=>{
        const user=await currentUser(tx,req)
        if(path==='/api/state'&&method==='GET'){
          const view=await state(tx,user,demo)
          if(trial)view.trial=true
          if(google)view.google_client_id=googleClientId
          if(examples){
            view.example_job_id=examples.car
            view.example_moto_job_id=examples.moto
          }
          return view
        }
        check(user,'Ingresá para continuar.',401)
        if(path==='/api/phone'&&method==='POST')return changePhone(tx,user,body)
        if(path==='/api/password'&&method==='POST')return changePassword(tx,user,body)
        const ctx={db:tx,method,path,user,body}
        if(trial&&method==='POST'&&path==='/api/jobs'&&body.simulate===true){
          ctx.onCreated=id=>trialQuotes(tx,actors,id,body.service.trim())
        }
        const result=(await management(ctx))??(await jobsApi(ctx))
        check(result!==undefined,'Ruta inexistente.',404)
        return result
      }
      send(res,await (method==='POST'?db.transaction(dispatch):dispatch(db)))
    }catch(err){
      const status=Number.isInteger(err.status)&&err.status>=400&&err.status<500?err.status:500
      if(status===500) console.error('Error interno',err.code||err.name,err.stack?.split('\n')[1])
      if(!res.headersSent) send(res,{error:status===500?'No se pudo completar la operación.':err.message},status)
      else res.end()
    }finally{scope?.release?.()}
  })
  if(listen){
    try{
      server.listen(port,host)
      await once(server,'listening')
      if(!publicOrigin) origin='http://'+host+':'+server.address().port
    }catch(error){await dispose();throw error}
  }
  return {server,db:base,origin,async close(){
    if(server.listening) await new Promise(resolve=>server.close(resolve))
    await dispose()
  }}
}
if(import.meta.main){
  const e=process.env, demo=process.argv.includes('--demo')
  const app=await start({requireConsent:!demo,demo,example:process.argv.includes('--example'),host:e.HOST||'127.0.0.1',port:Number(e.PORT||4310),url:demo?'':e.DATABASE_URL,
    publicOrigin:e.PUBLIC_ORIGIN,googleClientId:e.GOOGLE_CLIENT_ID,production:e.NODE_ENV==='production',admin:{phone:e.ADMIN_PHONE,password:e.ADMIN_PASSWORD}})
  console.log('DaleGo | '+(demo?'Práctica local en memoria':'Modo persistente')+' | '+app.origin)
  for(const signal of ['SIGTERM','SIGINT']) process.once(signal,async()=>{await app.close();process.exit(0)})
}
