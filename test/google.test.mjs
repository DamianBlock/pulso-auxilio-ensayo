import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {googleVerifier} from '../src/google.mjs'

const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const keys=async()=>[{...publicKey.export({format:'jwk'}),kid:'k1'}]
const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
function token(changes={}){
  const body=part({alg:'RS256',kid:'k1'})+'.'+part({iss:'https://accounts.google.com',aud:'cliente',sub:'123',
    name:'Persona de prueba',email:'Persona@Example.com',email_verified:true,exp:Math.floor(Date.now()/1000)+600,...changes})
  return body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')
}

test('solo se aceptan tokens de Google firmados, vigentes y de esta app',async()=>{
  const verify=googleVerifier('cliente',keys)
  assert.deepEqual(await verify(token()),{sub:'123',name:'Persona de prueba',email:'persona@example.com'})
  assert.equal((await verify(token({email_verified:false}))).email,null)
  const tampered=token().split('.')
  tampered[1]=part({iss:'https://accounts.google.com',aud:'cliente',sub:'999',exp:9999999999})
  for(const bad of ['',token({aud:'otra'}),token({iss:'x'}),token({exp:1}),tampered.join('.')])
    await assert.rejects(verify(bad),{status:401})
})
