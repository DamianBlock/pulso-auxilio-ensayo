import {randomBytes, scrypt, timingSafeEqual, createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {ejemploDocumental,huellaDni} from './identidad.mjs'
import {recordConsent} from './consentimiento.mjs'
import {pilotAccountPaths,pilotAccount,prepareInvite,consumeInvite,newRecovery} from './acceso-piloto.mjs'
import config from '../config/defaults.json' with {type:'json'}
import {check, id, now, str, phone, SERVICES, VEHICLE_TYPES, TRANSPORTS, settingsOf, recordSettings, profileRow} from './util.mjs'

const derive=promisify(scrypt)
const key=(pass,salt)=>derive(pass,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024})
const digest=value=>createHash('sha256').update(value).digest('hex')
const token=()=>randomBytes(32).toString('hex')
const dummy=token()
const seconds=12*60*60
function validate(pass){
  check(typeof pass==='string' && pass.length>=10 && pass.length<=128 && pass.trim().length>=10,
    'Usá una contraseña de 10 a 128 caracteres.')
  return pass
}
async function hash(pass){
  const salt=token()
  return salt+':'+(await key(validate(pass),salt)).toString('hex')
}
async function matches(pass,stored){
  const [salt,expected]=(stored||dummy).split(':')
  const out=await key(validate(pass),salt)
  return Boolean(expected && timingSafeEqual(out,Buffer.from(expected,'hex')))
}
async function insertUser(db,role,name,number,hashed,dniHash=null){
  const user={id:id(),role,name,phone:number}
  await db.run('INSERT INTO users(id,role,name,phone,password_hash,created_at,dni_hash) VALUES (?,?,?,?,?,?,?)',
    user.id,role,name,number,hashed,now(),dniHash)
  if(role==='provider'){
    await db.run('INSERT INTO subscriptions(provider_id,terms,created_at) VALUES (?,?,?)',
      user.id,JSON.stringify(await settingsOf(db)),now())
  }
  return user
}
export async function bootstrap(db,demo,admin){
  return db.transaction(async tx=>{
    if(!await settingsOf(tx)){
      const c=config
      await tx.run(`INSERT INTO settings(id,commission_bps,commission_enabled,cash_enabled,transfer_enabled,
        free_registration,monthly_cents,registration_cents,promo_until,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        'main',c.commission_bps,c.commission_enabled,c.cash_enabled,c.transfer_enabled,
        Number(!c.registration_cents),c.monthly_cents,c.registration_cents,'',now())
      await recordSettings(tx,null)
      for(const [name,dep,lat,lon,radius] of c.zones){
        await tx.run('INSERT INTO zones(id,name,department,province,country,lat,lon,radius_km,active) VALUES (?,?,?,?,?,?,?,?,?)',
          id(),name,dep,'Tucumán','Argentina',lat,lon,radius,1)
      }
    }
    const actors=new Map()
    if(demo){
      const zone=await tx.get('SELECT * FROM zones WHERE name=?',config.zones[0][0])
      let index=0
      for(const [as,name] of [['driver','Inés Luna'],['provider','Auxilio del Cerro'],['second','Taller Norte'],['admin','Equipo DaleGo'],['crane','Grúas del Valle']]){
        const role=as==='second'||as==='crane'?'provider':as
        const user=await insertUser(tx,role,name,'+549381000000'+(++index),'!')
        actors.set(as,user)
        if(role==='provider'){
          const transport=as==='second'?'moto':as==='crane'?'tow':'van'
          const services=as==='crane'?['tow']:Object.keys(SERVICES).filter(k=>transport!=='moto'||k!=='tow')
          await tx.run(`INSERT INTO providers(id,services,zone_id,lat,lon,radius_km,schedule,available,approved,bio,vehicle_types,transport)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,user.id,JSON.stringify(services),zone.id,zone.lat+(as==='crane'?-0.008:index/100),zone.lon,
            35,'Todos los días',1,1,'Prestador ficticio para practicar.',JSON.stringify(Object.keys(VEHICLE_TYPES)),transport)
        }
      }
      await tx.run('UPDATE users SET dni_hash=? WHERE id=?','demo',actors.get('driver').id)
      for(const actor of actors.values()){
        if(actor.role==='provider')await tx.run('UPDATE providers SET documentation=? WHERE id=?',ejemploDocumental(),actor.id)
      }
    }else if(admin?.phone||admin?.password){
      check(admin.phone&&admin.password,'Definí ADMIN_PHONE y ADMIN_PASSWORD juntos.')
      const number=phone(admin.phone)
      const existing=await tx.get('SELECT role FROM users WHERE phone=?',number)
      check(!existing || existing.role==='admin','El celular de administración ya existe con otro rol.')
      if(!existing) await insertUser(tx,'admin','Administración DaleGo',number,await hash(admin.password))
    }
    return actors
  })
}
export function sid(req,cookieName){
  const pair=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))
  const value=pair?.slice(cookieName.length+1)
  return digest(value&&/^[a-f0-9]{64}$/.test(value)?value:'')
}
export async function currentUser(db,req,cookieName='sid'){
  return await db.get(`SELECT u.id,u.role,u.name,u.phone FROM users u JOIN sessions s ON u.id=s.user_id
    WHERE s.id=? AND s.expires_at>?`,sid(req,cookieName),now())||null
}
export async function state(db,user,demo){
  const settings=await settingsOf(db)
  const zones=await db.all('SELECT * FROM zones '+(user?.role==='admin'?'':'WHERE active=1 ')+
    'ORDER BY CASE WHEN name=? THEN 0 ELSE 1 END, name',config.zones[0][0])
  const profile=user?.role==='provider'?profileRow(await db.get('SELECT * FROM providers WHERE id=?',user.id)):null
  const links=user?.role==='driver'?await db.all(`SELECT e.provider_id, p.name AS provider_name,
    CASE WHEN u.dni_hash IS NULL THEN 1 ELSE 0 END AS missing
    FROM users u LEFT JOIN exemptions e ON e.driver_id=u.id AND e.approved=1
    LEFT JOIN users p ON p.id=e.provider_id WHERE u.id=?`,user.id):[]
  const exemptions=links.filter(row=>row.provider_id).map(({provider_id,provider_name})=>({provider_id,provider_name}))
  const needs_dni=!!links[0]?.missing
  return {user,demo,needs_dni,services:SERVICES,vehicle_types:VEHICLE_TYPES,transports:TRANSPORTS,settings,zones,profile,exemptions}
}
let active=0
export async function auth(options){
  const limited=options.pilot&&['/api/login','/api/register','/api/pilot/recover','/api/pilot/recovery-code',
    '/api/pilot/link-email','/api/pilot/recover-email'].includes(options.path)
  if(limited){
    check(active<2,'Reintentá en unos segundos.',429)
    active++
  }
  try{return await account(options)}
  finally{if(limited)active--}
}
async function account(options){
  const {db,req,res,path,body,actors,secure,cookieName='sid',pilot,mail,rol}=options
  if(pilot&&pilotAccountPaths.includes(path))return pilotAccount(options,{currentUser,hash,matches})
  let user=null, registration, invitation, recovery, original
  if(path==='/api/demo'){
    check(!pilot,'Perfil de práctica no disponible.',403)
    user=actors.get(body.as)
    check(user,'Perfil de práctica no disponible.',404)
  }else if(path==='/api/register'){
    if(pilot)invitation=await prepareInvite(db,body,rol,mail)
    else check(['provider','driver'].includes(body.role),'Rol no permitido.',403)
    if(pilot&&body.role==='driver')check(body.dni==='00000001','Usá el DNI ficticio del piloto.')
    const dniHash=body.role==='driver'?await huellaDni(body.dni):null
    registration=[body.role,str(body.name,2,80,'Nombre'),phone(body.phone),await hash(body.password),dniHash]
  }else if(path==='/api/login'){
    const record=await db.get('SELECT * FROM users WHERE phone=?',phone(body.phone))
    check(await matches(body.password,record?.password_hash),'Celular o contraseña incorrectos.',401)
    if(pilot&&rol)check(record.role===rol,'Ingresá desde la aplicación que corresponda a tu cuenta.',403)
    original=record.password_hash
    user={id:record.id,name:record.name,phone:record.phone,role:record.role}
  }
  const session=token()
  await db.transaction(async tx=>{
    // La recuperación puede revocar la clave mientras se calcula scrypt.
    if(pilot&&original)check(await tx.get('SELECT id FROM users WHERE id=? AND password_hash=?',user.id,original),
      'La contraseña cambió. Ingresá nuevamente.',401)
    if(registration){
      if(pilot)await consumeInvite(tx,invitation,body.role)
      check(!await tx.get('SELECT id FROM users WHERE phone=?',registration[2]),'El celular ya está registrado.',409)
      if(body.role==='provider'){
        const terms=await settingsOf(tx)
        if(terms.registration_cents||terms.monthly_cents) check(body.terms_at===terms.updated_at,
          'Revisá y aceptá las tarifas vigentes antes de registrarte.',409)
      }
      user=await insertUser(tx,...registration)
      if(pilot){
        await recordConsent(tx,user,body.legal,true)
        recovery=await newRecovery(tx,user.id,invitation.emailHash)
      }
    }
    await tx.run('DELETE FROM sessions WHERE id=? OR expires_at<=?',sid(req,cookieName),now())
    if(user) await tx.run('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)',
      digest(session),user.id,new Date(Date.now()+seconds*1000).toISOString())
  })
  res.setHeader('Set-Cookie',cookieName+'='+(user?session:'')+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(user?seconds:0)+(secure?'; Secure':''))
  return {user,...recovery}
}
