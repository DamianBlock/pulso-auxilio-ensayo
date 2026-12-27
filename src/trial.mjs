import {randomBytes} from 'node:crypto'
import {openDb} from './db.mjs'
import {bootstrap} from './auth.mjs'
import {createExample} from './example.mjs'
import {check} from './util.mjs'
import {jobsApi,towMeters} from './jobs.mjs'
import {totals} from './money.mjs'

// Importes ficticios en centavos para practicar desde un solo teléfono.
// Las cotizaciones manuales siguen disponibles si se desmarca la simulación.
const examplesByService={
  tire:[900000,0,300000,'Revisión y cambio de rueda'],
  battery:[1100000,0,0,'Asistencia de arranque'],
  mechanic:[1550000,0,0,'Revisión mecánica en el lugar'],
  maintenance:[1400000,1200000,300000,'Service con aceite y filtro'],
  tow:[2400000,0,0,'Carga y descarga'],
  locksmith:[1900000,0,0,'Visita de cerrajería con acreditación de titularidad'],
  fuel:[300000,600000,0,'Entrega y combustible de ejemplo'],
  parts:[200000,0,1500000,'Compra y entrega del repuesto solicitado'],
  electrical:[1600000,0,0,'Revisión del circuito eléctrico'],
  scan:[1250000,0,0,'Lectura de fallas y entrega del diagnóstico'],
  wash:[850000,200000,0,'Lavado con insumos incluidos'],
  accessories:[1500000,0,0,'Instalación del accesorio aportado por el cliente']
}
// La orientación pública y los presupuestos del ensayo usan los mismos datos
// ficticios. Los costos comerciales de prestadores reales no intervienen.
function exampleOffers(service,meters,hasRoute=false){
  const [labor,materials,parts,description]=examplesByService[service]
  const towing=service==='tow'
  // Ejemplos exclusivamente para el ensayo. El traslado incluye la salida
  // y una parte por metro del recorrido. La carga se muestra en mano de obra.
  const options=towing?[['provider',500000,32,200000],['crane',600000,15,260000]]
                      :[['provider',500000,32],['second',600000,15]]
  return options.map(([as,base,eta_min,perKm])=>{
    const travel=towing?Number(BigInt(base)+(BigInt(meters)*BigInt(perKm)+500n)/1000n):base
    let note='Presupuesto simulado · '+description
    if(towing){
      const money=value=>'$'+(BigInt(value)/100n).toLocaleString('es-AR')
      const km=(meters/1000).toLocaleString('es-AR',{maximumFractionDigits:3})
      note+=' · Salida '+money(base)+' + '+money(perKm)+'/km por '+km+' km'+
        (hasRoute?' de ruta estimada':' en línea recta')+'. Sin adicionales.'
    }
    return {as,body:{travel,labor,materials,parts,other:0,extra:0,eta_min,note}}
  })
}

export function exampleRange(service,km){
  const meters=service==='tow'?Number(BigInt(km)*1000n):null
  const prices=exampleOffers(service,meters).map(({body})=>totals(body).total)
  return {low:Math.min(...prices),high:Math.max(...prices)}
}

export async function trialQuotes(db,actors,id,service){
  const path='/api/jobs/'+id+'/quotes'
  const job=service==='tow'?await db.get('SELECT service,lat,lon,destination_lat,destination_lon,route_m FROM jobs WHERE id=?',id):null
  for(const {as,body} of exampleOffers(service,job?towMeters(job):null,job?.route_m!=null)){
    const user=actors.get(as)
    if(!user)continue
    try{
      await jobsApi({db,user,path,method:'POST',body})
    }catch(error){
      // La misma autorización que al cotizar manualmente decide si el
      // prestador está habilitado para la zona, el canal y el vehículo.
      if(![403,404].includes(error.status))throw error
    }
  }
}

// Cada navegador practica con su propia base. La cookie del ensayo identifica
// la base, nunca el rol. La sesión de aplicación sigue siendo obligatoria.
const ttlSeconds=3600
const cookieName='__Host-auxilio'
const readKey=req=>req.headers.cookie?.match(/(?:^|;\s*)__Host-auxilio=([a-f0-9]{64})(?:;|$)/)?.[1]
async function createTrial(){
  const db=await openDb({filename:':memory:',url:''})
  try{
    const actors=await bootstrap(db,true)
    const examples=await createExample(db,actors)
    return {db,actors,examples,visitor:randomBytes(24).toString('hex')}
  }catch(error){
    await db.close()
    throw error
  }
}

export function trialPool({max=48,clock=Date.now}={}){
  const entries=new Map()
  async function dispose(token,entry){
    if(entries.get(token)!==entry)return
    entries.delete(token)
    const data=await entry.promise.catch(()=>null)
    if(data)await data.db.close()
  }
  async function sweep(){
    const now=clock()
    await Promise.all([...entries].filter(([,e])=>!e.active&&e.until<=now).map(([t,e])=>dispose(t,e)))
  }
  const timer=setInterval(()=>sweep().catch(()=>console.error('No se pudo cerrar un ensayo vencido.')),60000)
  timer.unref()
  return {
    async acquire(req,res,path){
      await sweep()
      let key=readKey(req)
      let entry=entries.get(key)
      if(!entry||entry.until<=clock()){
        check(req.method==='GET'&&path==='/api/state','Se terminó tu práctica. Volvé al inicio para empezar otra.',401)
        check(entries.size<max,'La demo está ocupada. Volvé a intentar más tarde.',429)
        key=randomBytes(32).toString('hex')
        entry={until:clock()+ttlSeconds*1000,active:0,writes:0,promise:createTrial()}
        entries.set(key,entry)
        res.setHeader('Set-Cookie',cookieName+'='+key+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+ttlSeconds)
      }
      if(req.method==='POST')check(++entry.writes<=450,'Se alcanzó el límite de esta práctica.',429)
      entry.active++
      try{
        const data=await entry.promise
        return {...data,release(){entry.active--}}
      }catch(error){
        entry.active--
        await dispose(key,entry)
        throw error
      }
    },
    async close(){
      clearInterval(timer)
      await Promise.all([...entries].map(([key,entry])=>dispose(key,entry)))
    }
  }
}
