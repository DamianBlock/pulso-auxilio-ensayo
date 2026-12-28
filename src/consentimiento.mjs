import {createHash} from 'node:crypto'
import {check,now,settingsOf} from './util.mjs'
import {documents,statements} from './documentos.mjs'

// Los cambios de texto abren una nueva edición sin modificar constancias previas.
const snapshot=JSON.stringify({...documents,statements})
const version='2026-12-28.'+createHash('sha256').update(snapshot).digest('hex').slice(0,16)
const required='Revisá y aceptá las condiciones de tu cuenta para continuar.'
const reload='Los documentos cambiaron. Actualizá la página y revisá la nueva versión.'
const newSession='Cambió la cuenta. Actualizá la página antes de continuar.'
const providerFields=['documentation','commercial','service','settings_at']

export async function lastChoice(db,user){
  if(!user)return null
  return await db.get(`SELECT c.accepted_at,m.enabled,m.seq FROM pilot_consents c
    JOIN pilot_marketing m ON m.user_id=c.user_id AND m.version=c.version
    WHERE c.user_id=? AND c.role=? AND c.version=? ORDER BY m.seq DESC LIMIT 1`,
    user.id,user.role,version)||null
}

export function legalState(user,choice,settings){
  return {version,documents,statements,accepted_at:choice?.accepted_at??null,settings_at:settings.updated_at,pending:!!user&&!choice,marketing:choice?.enabled===1}
}
export function requireAcceptance(choice){
  check(choice,required,403)
}
function verify(body,keys){
  check(body&&typeof body==='object'&&!Array.isArray(body),required)
  check(Object.keys(body).every(k=>keys.includes(k)),'Datos inesperados.')
  check(body.version===version,reload,409)
  check(typeof body.marketing==='boolean','Revisá la preferencia de promociones.')
}

// Se invoca en la misma transacción que el alta o desde una sesión identificada.
export async function recordConsent(tx,user,body,signup=false){
  const provider=user.role==='provider'
  const fields=['version','terms','privacy','marketing']
  if(provider)fields.push(...providerFields)
  if(!signup)fields.push('expected_user_id')
  verify(body,fields)
  check(body.terms===true&&body.privacy===true,required)
  if(!signup){
    check(body.expected_user_id===user.id,newSession,409)
    check(!await lastChoice(tx,user),'Ya aceptaste esta versión. Actualizá la página.',409)
  }
  const settings=provider?await settingsOf(tx):null
  if(provider){
    check(body.documentation===true&&body.commercial===true&&body.service===true,
      'Confirmá la documentación, las comisiones y las condiciones de prestación.')
    check(body.settings_at===settings.updated_at,'Las tarifas cambiaron. Actualizá la página y revisalas.',409)
  }
  const at=now(),flag=provider?1:null,marketing=Number(body.marketing)
  await tx.run(`INSERT INTO pilot_consents
    (user_id,version,role,accepted_at,terms,privacy,documentation,commercial,service,
     settings_at,settings_json,documents_json,marketing) VALUES (?,?,?,?,1,1,?,?,?,?,?,?,?)`,
    user.id,version,user.role,at,flag,flag,flag,settings?.updated_at??null,
    provider?JSON.stringify(settings):null,snapshot,marketing)
  await appendChoice(tx,user,1,marketing,at)
  return {ok:true}
}
async function appendChoice(tx,user,seq,enabled,at){
  await tx.run('INSERT INTO pilot_marketing(user_id,version,seq,enabled,recorded_at) VALUES (?,?,?,?,?)',
    user.id,version,seq,enabled,at)
}
export async function changeMarketing(tx,user,body,choice){
  requireAcceptance(choice)
  verify(body,['expected_user_id','version','marketing'])
  check(body.expected_user_id===user.id,newSession,409)
  const enabled=Number(body.marketing)
  if(choice.enabled!==enabled)await appendChoice(tx,user,choice.seq+1,enabled,now())
  return {ok:true}
}
