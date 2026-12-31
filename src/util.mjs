import {randomUUID} from 'node:crypto'

export const id = randomUUID
export const now = () => new Date().toISOString()
// Solo el catálogo anterior a la migración 003 admite solicitudes sin tipo
// de vehículo y fichas anteriores sin medio de llegada.
const initialServices = Object.freeze({
  tire:'Gomería móvil', battery:'Auxilio de batería', mechanic:'Mecánica ligera', tow:'Grúa y remolque'
})
export const isLegacyService = key => Object.hasOwn(initialServices,key)
export const SERVICES = Object.freeze({
  ...initialServices,
  maintenance:'Service a domicilio',
  locksmith:'Cerrajería automotor',
  fuel:'Combustible de emergencia',
  parts:'Compra y entrega de repuestos',
  electrical:'Electricidad automotor',
  scan:'Escaneo computarizado',
  wash:'Lavado a domicilio',
  accessories:'Instalación de accesorios'
})
export const VEHICLE_TYPES=Object.freeze({car:'Auto',moto:'Moto'})
export const TRANSPORTS=Object.freeze({
  moto:'Moto',car:'Auto',van:'Camioneta o utilitario',tow:'Grúa',other:'Otro medio',unspecified:'Sin informar'
})
export function check(ok,message,status=400){
  if(!ok) throw Object.assign(new Error(message),{status})
}
export function str(value,min,max,label='Campo'){
  check(typeof value==='string',label+' debe ser texto.')
  const text=value.trim().normalize('NFC')
  check(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text) && text.length>=min && text.length<=max,
    label+' debe tener entre '+min+' y '+max+' caracteres.')
  return text
}
export function int(value,min,max,label='Valor'){
  check(Number.isSafeInteger(value) && value>=min && value<=max,label+' fuera del rango permitido.')
  return value
}
export function coord(value,min,max){
  check(Number.isFinite(value) && value>=min && value<=max,'Coordenada fuera de rango.')
  return value
}
export function distance(lat,lon,lat2,lon2){
  const r=Math.PI/180
  const h=Math.sin((lat-lat2)*r/2)**2 + Math.cos(lat*r)*Math.cos(lat2*r)*Math.sin((lon-lon2)*r/2)**2
  return 12742.0176*Math.asin(Math.min(1,Math.sqrt(h)))
}
// La cuenta se identifica con un celular argentino, ingresado con característica.
export function phone(value){
  const raw=str(value,8,35,'Celular')
  check(/^\+?[\d\s().-]+$/.test(raw),'Revisá el celular.')
  let n=raw.replace(/\D/g,'')
  if(n.startsWith('0054')) n=n.slice(4)
  else if(n.startsWith('54') && n.length>=12) n=n.slice(2)
  else check(!raw.startsWith('+'),'Usá un celular argentino con prefijo +54.')
  n=n.replace(/^0/,'')
  if(n.length===11 && n.startsWith('9')) n=n.slice(1)
  if(n.length===12) n=n.replace(/^(11|[23]\d{2,3})15/,'$1')
  check(/^(?:11|[23]\d)\d{8}$/.test(n),'Ingresá el código de área y el celular, por ejemplo 381 y 7 dígitos.')
  return '+549'+n
}
export const flag=v=>int(v,0,1)
export const settingsOf=db=>db.get('SELECT * FROM settings WHERE id = ?', 'main')
export async function recordSettings(db,actorId){
  await db.run(`INSERT INTO settings_history
    (updated_at,actor_id,commission_bps,commission_enabled,cash_enabled,transfer_enabled,
     free_registration,monthly_cents,registration_cents,promo_until)
    SELECT updated_at,?,commission_bps,commission_enabled,cash_enabled,transfer_enabled,
      free_registration,monthly_cents,registration_cents,promo_until FROM settings WHERE id='main'`,actorId)
}
const fechaLocal=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'})
export function vigente(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<fechaLocal.format(Date.now()))return false
  const date=new Date(value+'T00:00:00Z')
  return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value
}
// Consultar las vigencias también al aceptar una oferta. Solo se exponen fechas
// y estado al titular y a administración, nunca la huella de la presentación.
export function estadoDocumental(stored){
  if(!stored)return {valid:false,submitted:false}
  const {example,fingerprint,licencia_hasta,seguro_hasta,vehiculo_ejemplo,review_id,quoted_through,clearance_until}=JSON.parse(stored)
  const submitted=example===true||/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(fingerprint)
  const valid=submitted&&vigente(licencia_hasta)&&vigente(seguro_hasta)
  return {submitted,valid,example:example===true,licencia_hasta,seguro_hasta,
    ...(clearance_until?{cleared:vigente(clearance_until)}:{}),
    ...(example===true&&['A','B'].includes(vehiculo_ejemplo)?{vehiculo_ejemplo}:{}),
    ...(review_id?{review_id}:{}),...(quoted_through?{quoted_through}:{})}
}
export const profileRow=row=>row ? {...row,services:JSON.parse(row.services),vehicle_types:JSON.parse(row.vehicle_types),
  documentation:estadoDocumental(row.documentation)} : null
export async function audit(db,user,action,detail){
  await db.run('INSERT INTO audit (id,actor_id,action,detail,created_at) VALUES (?,?,?,?,?)',id(),user.id,action,detail,now())
}
