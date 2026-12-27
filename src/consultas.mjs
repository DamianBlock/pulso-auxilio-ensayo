import {createHash} from 'node:crypto'
import {check,int,now,SERVICES,VEHICLE_TYPES} from './util.mjs'
import {exampleRange} from './trial.mjs'

const days=30, limit=100, minute=60000
const isoAgo=(stamp,ms)=>new Date(Date.parse(stamp)-ms).toISOString()
const windowStart=stamp=>isoAgo(stamp,days*86400000)
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const required={
  open:['event','event_id'],
  estimate:['event','event_id','service','vehicle_type'],
  ad:['event','event_id','estimate_id']
}
function parseId(value){
  check(typeof value==='string'&&uuid.test(value),'Identificador de consulta inválido.')
  return value.toLowerCase()
}

function parseEvent(body){
  const event=body?.event
  check(typeof event==='string'&&Object.hasOwn(required,event),'Acción de consulta desconocida.')
  const keys=event==='estimate'&&body.service==='tow'?[...required.estimate,'km']:required[event]
  check(Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k)),
    'Revisá los campos de la consulta.')
  if(event==='estimate'){
    check(typeof body.service==='string'&&Object.hasOwn(SERVICES,body.service),'Servicio desconocido.')
    check(typeof body.vehicle_type==='string'&&Object.hasOwn(VEHICLE_TYPES,body.vehicle_type),'Elegí auto o moto.')
    if(body.service==='tow')int(body.km,1,500,'Kilómetros de remolque')
  }
  const result={event_id:parseId(body.event_id),event_type:event}
  if(event==='estimate')Object.assign(result,{service:body.service,vehicle_type:body.vehicle_type,km:body.km??null})
  if(event==='ad')result.estimate_id=parseId(body.estimate_id)
  return result
}

export function purgarConsultas(db){
  return db.run('DELETE FROM price_events WHERE created_at < ?',windowStart(now()))
}

function response(e){
  const result={ok:true,event_id:e.event_id}
  if(e.event_type==='estimate')Object.assign(result,{low:e.low_cents,high:e.high_cents})
  return result
}

async function record({db,body,user,visitor}){
  check(!user||user.role==='driver','Solo clientes o visitantes pueden consultar precios.',403)
  check(user||typeof visitor==='string'&&/^[A-Za-z0-9_-]{32,128}$/.test(visitor),
    'Volvé a abrir el formulario para iniciar una consulta.',401)
  const e=parseEvent(body)
  // Nunca escribimos la cookie ni identificamos al visitante desde el cuerpo.
  e.account_id=user?.id??null
  e.visitor_key=user?null:createHash('sha256').update('consultas:'+visitor).digest('hex')
  const stamp=now()
  await purgarConsultas(db)
  const prior=await db.get('SELECT * FROM price_events WHERE event_id=?',e.event_id)
  if(prior){
    check(Object.keys(e).every(k=>prior[k]===e[k]),'El identificador de consulta ya fue utilizado.',409)
    return response(prior)
  }
  const byOwner=user?'account_id=?':'visitor_key=?'
  const owner=e.account_id??e.visitor_key
  const recent=await db.get('SELECT COUNT(*) AS n FROM price_events WHERE '+byOwner+' AND created_at >= ?',
    owner,isoAgo(stamp,minute))
  check(recent.n<60,'Demasiadas consultas. Esperá un momento para volver a intentar.',429)
  if(e.event_type==='ad'){
    const parent=await db.get("SELECT service FROM price_events WHERE event_id=? AND event_type='estimate' AND "+byOwner,
      e.estimate_id,owner)
    check(parent,'Consulta no encontrada.',404)
    e.service=parent.service
    const previous=await db.get('SELECT event_id FROM price_events WHERE estimate_id=?',e.estimate_id)
    check(!previous,'Ya se contó el clic de esta consulta.',409)
  }
  const range=e.event_type==='estimate'?exampleRange(e.service,e.km):null
  e.low_cents=range?.low??null
  e.high_cents=range?.high??null
  await db.run(`INSERT INTO price_events
    (event_id,event_type,account_id,visitor_key,created_at,service,vehicle_type,km,low_cents,high_cents,estimate_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    e.event_id,e.event_type,e.account_id,e.visitor_key,stamp,e.service??null,e.vehicle_type??null,e.km??null,
    e.low_cents,e.high_cents,e.estimate_id??null)
  return response(e)
}

const counts=`COUNT(CASE WHEN event_type='open' THEN 1 END) AS opens,
  COUNT(CASE WHEN event_type='estimate' THEN 1 END) AS estimates,
  COUNT(CASE WHEN event_type='ad' THEN 1 END) AS ads`
async function summary({db,user,trial}){
  check(user,'Ingresá para continuar.',401)
  check(user.role==='admin','Solo para administración.',403)
  const until=now(),from=windowStart(until)
  const totals=await db.get(`SELECT ${counts},
    COUNT(DISTINCT CASE WHEN event_type='estimate' THEN account_id END) AS accounts,
    COUNT(DISTINCT CASE WHEN event_type='estimate' THEN visitor_key END) AS visitors
    FROM price_events WHERE created_at BETWEEN ? AND ?`,from,until)
  const services=await db.all(`SELECT service,
    COUNT(CASE WHEN event_type='estimate' THEN 1 END) AS estimates,
    COUNT(CASE WHEN event_type='ad' THEN 1 END) AS ads
    FROM price_events WHERE service IS NOT NULL AND created_at BETWEEN ? AND ?
    GROUP BY service ORDER BY estimates DESC,service`,from,until)
  // Se limita la lista, no los totales. La fecha del último cálculo se
  // distingue de la última actividad, que puede ser solo abrir el formulario.
  const rows=await db.all(`WITH events AS (
    SELECT e.*,ROW_NUMBER() OVER (PARTITION BY account_id,visitor_key
      ORDER BY CASE WHEN event_type='estimate' THEN 0 ELSE 1 END,created_at DESC,event_id DESC) AS pos
    FROM price_events e WHERE created_at BETWEEN ? AND ?
  ), grouped AS (
    SELECT account_id,visitor_key,${counts},MAX(created_at) AS last_at,
      MAX(CASE WHEN event_type='estimate' THEN created_at END) AS last_estimate_at,
      MAX(CASE WHEN pos=1 AND event_type='estimate' THEN service END) AS last_service,
      MAX(CASE WHEN pos=1 THEN vehicle_type END) AS last_vehicle_type
    FROM events GROUP BY account_id,visitor_key
  )
  SELECT u.name,g.opens,g.estimates,g.ads,g.last_at,g.last_estimate_at,g.last_service,g.last_vehicle_type
  FROM grouped g LEFT JOIN users u ON g.account_id=u.id
  ORDER BY g.last_at DESC,g.account_id,g.visitor_key LIMIT ?`,from,until,limit+1)
  let anonymous=0
  const people=rows.slice(0,limit).map(row=>row.name?{...row,kind:'account'}:
    {...row,kind:'visitor',name:'Visita '+(++anonymous)})
  return {days,from,until,totals,services,people,limit,truncated:rows.length>limit,trial:!!trial}
}

export async function consultas(ctx){
  if(ctx.path==='/api/consultas'){
    check(ctx.method==='POST','Método no permitido.',405)
    return record(ctx)
  }
  if(ctx.path==='/api/admin/consultas'){
    check(ctx.method==='GET','Método no permitido.',405)
    return summary(ctx)
  }
}
