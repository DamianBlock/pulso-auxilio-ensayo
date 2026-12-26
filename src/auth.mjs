import {randomBytes, scrypt, timingSafeEqual, createHash} from 'node:crypto'
import {promisify} from 'node:util'
import config from '../config/defaults.json' with {type:'json'}
import {check, id, now, str, phone, SERVICES, VEHICLE_TYPES, TRANSPORTS, settingsOf, recordSettings, profileRow, audit} from './util.mjs'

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
async function insertUser(db,role,name,number,hashed){
  const user={id:id(),role,name,phone:number}
  await db.run('INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES (?,?,?,?,?,?)',
    user.id,role,name,number,hashed,now())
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
      for(const [as,name] of [['driver','Inés Luna'],['provider','Auxilio del Cerro'],['second','Taller Norte'],['admin','Equipo DaleGo']]){
        const role=as==='second'?'provider':as
        const user=await insertUser(tx,role,name,'+549381000000'+(++index),'!')
        actors.set(as,user)
        if(role==='provider'){
          const transport=as==='second'?'moto':'van'
          const services=Object.keys(SERVICES).filter(k=>transport!=='moto'||k!=='tow')
          await tx.run(`INSERT INTO providers(id,services,zone_id,lat,lon,radius_km,schedule,available,approved,bio,vehicle_types,transport)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,user.id,JSON.stringify(services),zone.id,zone.lat+index/100,zone.lon,
            35,'Todos los días',1,1,'Prestador ficticio para practicar.',JSON.stringify(Object.keys(VEHICLE_TYPES)),transport)
        }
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
function sid(req){
  return digest(req.headers.cookie?.match(/(?:^|;\s*)sid=([a-f0-9]{64})(?:;|$)/)?.[1]||'')
}
export async function currentUser(db,req){
  return await db.get(`SELECT u.id,u.role,u.name,u.phone FROM users u JOIN sessions s ON u.id=s.user_id
    WHERE s.id=? AND s.expires_at>?`,sid(req),now())||null
}
export async function state(db,user,demo){
  const settings=await settingsOf(db)
  const zones=await db.all('SELECT * FROM zones '+(user?.role==='admin'?'':'WHERE active=1 ')+
    'ORDER BY CASE WHEN name=? THEN 0 ELSE 1 END, name',config.zones[0][0])
  const profile=user?.role==='provider'?profileRow(await db.get('SELECT * FROM providers WHERE id=?',user.id)):null
  const exemptions=user?.role==='driver'?await db.all(`SELECT e.provider_id, u.name AS provider_name FROM exemptions e
    JOIN users u ON u.id=e.provider_id WHERE driver_id=? AND approved=1`,user.id):[]
  return {user,demo,services:SERVICES,vehicle_types:VEHICLE_TYPES,transports:TRANSPORTS,settings,zones,profile,exemptions}
}
function mail(value){
  const text=String(value).trim().toLowerCase()
  check(text.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text),'Revisá el correo electrónico.')
  return text
}
// Cambia la contraseña propia y cierra todas las sesiones abiertas.
export async function changePassword(db,user,body){
  const record=await db.get('SELECT password_hash,google_sub FROM users WHERE id=?',user.id)
  check(!record.google_sub,'Tu cuenta entra con Google: la contraseña se administra ahí.',400)
  check(await matches(body.password,record.password_hash),'La contraseña actual no es correcta.',403)
  check(body.next!==body.password,'La contraseña nueva tiene que ser distinta.')
  await db.run('UPDATE users SET password_hash=? WHERE id=?',await hash(body.next),user.id)
  await db.run('DELETE FROM sessions WHERE user_id=?',user.id)
  await audit(db,user,'password_changed',user.id)
  return {ok:true}
}
// Corrige el celular propio. Un prestador vuelve a quedar pendiente de aprobación.
export async function changePhone(db,user,body){
  check(user.role!=='admin','El celular del administrador no se cambia desde acá.',403)
  const record=await db.get('SELECT password_hash,google_sub FROM users WHERE id=?',user.id)
  if(!record.google_sub)check(await matches(body.password,record.password_hash),'La contraseña no es correcta.',403)
  const number=phone(body.phone)
  if(number===user.phone)return {ok:true}
  check(!await db.get('SELECT id FROM users WHERE phone=?',number),'El celular ya está registrado.',409)
  if(user.role==='provider'){
    check(!await db.get("SELECT id FROM jobs WHERE provider_id=? AND status NOT IN ('completed','cancelled')",user.id),
      'Terminá los trabajos en curso antes de cambiar tu celular.',409)
    await db.run('UPDATE providers SET approved=0 WHERE id=?',user.id)
  }
  await db.run('UPDATE users SET phone=? WHERE id=?',number,user.id)
  await audit(db,user,'phone_changed',user.id)
  return {ok:true}
}
export async function auth({db,req,res,path,body,actors,secure,google,requireConsent}){
  let user=null, registration, email, sub
  if(path==='/api/demo'){
    user=actors.get(body.as)
    check(user,'Perfil de práctica no disponible.',404)
  }else if(path==='/api/register'){
    check(['provider','driver'].includes(body.role),'Rol no permitido.',403)
    registration=[body.role,str(body.name,2,80,'Nombre'),phone(body.phone),await hash(body.password)]
    email=body.email?mail(body.email):null
  }else if(path==='/api/google'){
    check(google,'El ingreso con Google no está disponible.',404)
    const who=await google(body.credential)
    const record=await db.get('SELECT id,name,phone,role FROM users WHERE google_sub=?',who.sub)
    if(record)user={...record}
    else if(!body.phone)return {user:null,needs_phone:true}
    else{
      check(['provider','driver'].includes(body.role),'Rol no permitido.',403)
      registration=[body.role,who.name,phone(body.phone),await hash(token())]
      email=who.email
      sub=who.sub
    }
  }else if(path==='/api/login'){
    const login=String(body.phone??'')
    const record=login.includes('@')?await db.get('SELECT * FROM users WHERE email=?',mail(login))
      :await db.get('SELECT * FROM users WHERE phone=?',phone(login))
    check(await matches(body.password,record?.password_hash),'Celular, correo o contraseña incorrectos.',401)
    user={id:record.id,name:record.name,phone:record.phone,role:record.role}
  }
  const session=token()
  await db.transaction(async tx=>{
    if(registration){
      check(!await tx.get('SELECT id FROM users WHERE phone=?',registration[2]),'El celular ya está registrado.',409)
      if(body.role==='provider'){
        const terms=await settingsOf(tx)
        if(terms.registration_cents||terms.monthly_cents) check(body.terms_at===terms.updated_at,
          'Revisá y aceptá las tarifas vigentes antes de registrarte.',409)
      }
      if(email&&await tx.get('SELECT id FROM users WHERE email=?',email)){
        // Un correo cargado a mano no está verificado: no se unen las cuentas.
        check(sub,'El correo ya está registrado.',409)
        email=null
      }
      user=await insertUser(tx,...registration)
      if(email)await tx.run('UPDATE users SET email=? WHERE id=?',email,user.id)
      if(sub)await tx.run('UPDATE users SET google_sub=? WHERE id=?',sub,user.id)
      if(requireConsent)check(body.accept==='si'&&(registration[0]!=='provider'||body.accept_docs==='si'),
        'Para crear la cuenta tenés que aceptar los términos y la privacidad.')
      if(body.accept==='si')await tx.run('UPDATE users SET terms_version=?,terms_accepted=? WHERE id=?','2026-12-borrador',new Date().toISOString(),user.id)
    }
    await tx.run('DELETE FROM sessions WHERE id=? OR expires_at<=?',sid(req),now())
    if(user) await tx.run('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)',
      digest(session),user.id,new Date(Date.now()+seconds*1000).toISOString())
  })
  res.setHeader('Set-Cookie','sid='+(user?session:'')+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(user?seconds:0)+(secure?'; Secure':''))
  return {user}
}
