// Valida el token de "Acceder con Google" sin dependencias externas.
import {createPublicKey,verify} from 'node:crypto'
import {check} from './util.mjs'

let cache={until:0,keys:[]}
async function googleKeys(){
  if(Date.now()<cache.until)return cache.keys
  const res=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(8000)})
  if(!res.ok)throw Error('No se pudieron leer las claves de Google')
  cache={until:Date.now()+3600000,keys:(await res.json()).keys}
  return cache.keys
}
export function googleVerifier(clientId,keys=googleKeys){
  return async credential=>{
    const invalid='No pudimos validar tu cuenta de Google. Volvé a intentar.'
    const parts=String(credential??'').split('.')
    check(parts.length===3,invalid,401)
    const read=part=>{try{return JSON.parse(Buffer.from(part,'base64url'))}catch{return {}}}
    const head=read(parts[0]),data=read(parts[1])
    const jwk=(await keys()).find(k=>k.kid===head.kid)
    check(head.alg==='RS256'&&jwk,invalid,401)
    check(verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')),invalid,401)
    check(['accounts.google.com','https://accounts.google.com'].includes(data.iss)&&data.aud===clientId&&
      data.exp*1000>Date.now()&&typeof data.sub==='string'&&data.sub,invalid,401)
    const name=String(data.name??'').trim().slice(0,80)
    return {sub:data.sub,name:name.length<2?'Usuario de Google':name,
      email:data.email_verified===true?String(data.email).toLowerCase():null}
  }
}
