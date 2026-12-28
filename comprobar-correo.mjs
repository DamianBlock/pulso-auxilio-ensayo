// Comprobación manual de entrega. No se ejecuta con npm start, check ni test.
// Con --enviar solo se permite el alias +dalego de la casilla de origen.
// El operador debe proporcionar un vencimiento UTC cercano y dos UUID nuevos.
import {randomBytes} from 'node:crypto'
import {start} from './src/server.mjs'
import {pilotMail} from './src/acceso-piloto.mjs'
import {inProcess} from './test/support/http.mjs'

const pass=()=>randomBytes(24).toString('base64url')
const ensure=ok=>{if(!ok)throw new Error('Comprobación fallida')}
const [mode,until,first,second]=process.argv.slice(2)
const live=mode==='--enviar'
const deadline=Date.parse(until)
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const active=()=>deadline>Date.now()&&deadline<=Date.now()+15*60_000

async function run(){
  ensure(!process.env.DATABASE_URL&&!process.env.DB_FILE)
  ensure(mode==='--simular'||(live&&active()&&uuid.test(first)&&uuid.test(second)&&first!==second))
  const from=live?process.env.DALEGO_BREVO_FROM:'prueba@example.invalid'
  if(live)ensure(/^[a-z0-9.]+@gmail\.com$/i.test(from))
  const email=from.replace('@','+dalego@')
  const config=live?process.env:{DALEGO_BREVO_API_KEY:pass(),DALEGO_BREVO_FROM:from}
  let count=0,step='inicio',status=0
  const transport=pilotMail(config,async(url,options)=>{
    const letter=JSON.parse(options.body)
    ensure(letter.to.length===1&&letter.to[0].email===email&&count<2)
    const tag=count===0?'alta':'recuperacion'
    ensure(letter.tags[0]==='dalego-piloto-'+tag)
    step=tag
    status=0
    letter.headers={IdempotencyKey:count===0?first:second}
    letter.subject='[Prueba] '+letter.subject
    letter.textContent+='\n\nPrueba de entrega en una base descartable. No tenés que hacer nada.'
    count++
    if(!live)return Response.json({messageId:'<simulado>'},{status:201})
    ensure(active())
    const result=await fetch(url,{...options,body:JSON.stringify(letter)})
    status=result.status
    return result
  })
  ensure(transport)
  let pending
  const mail=(to,pin,purpose)=>{
    pending=transport(to,pin,purpose).then(()=>pin)
    return pending
  }
  const origin='https://prueba.invalid'
  const app=await start({pilot:true,publicOrigin:origin,filename:':memory:',url:'',listen:false,mail})
  try{
    const call=async(path,data)=>{
      const res=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
        method:data?'POST':'GET',body:JSON.stringify(data),signal:AbortSignal.timeout(15000),
        headers:{Host:'prueba.invalid',Origin:origin,'Content-Type':'application/json','X-DaleGo-App':'cliente'}
      })
      ensure(res.status===200)
      return res.json()
    }
    const {legal:{version}}=await call('/api/state')
    const phone='3810000180',role='driver',password=pass()
    await call('/api/pilot/email',{phone,email,role})
    await call('/api/register',{phone,email,role,pin:await pending,name:'Prueba local',dni:'00000001',
      password:pass(),legal:{version,terms:true,privacy:true,marketing:false}})
    pending=null
    await call('/api/pilot/recovery-email',{email})
    ensure(pending)
    await call('/api/pilot/recover-email',{email,pin:await pending,password})
    ensure((await call('/api/login',{phone,password})).user.role===role&&count===2)
    console.log('DaleGo · Alta, recuperación e ingreso correctos en SQLite descartable ·',
      live?'2 mensajes aceptados por Brevo':'2 envíos simulados')
  }catch{
    console.error('DaleGo · No se completó la prueba de correo',step,status)
    process.exitCode=1
  }finally{await app.close()}
}
run().catch(()=>{
  console.error('DaleGo · Revisá las condiciones de la prueba manual.')
  process.exitCode=1
})
