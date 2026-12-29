import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {start} from '../src/server.mjs'
import {inProcess} from './support/http.mjs'

const publicOrigin='https://piloto.invalid'
const path='/api/admin/captacion'
const token=()=>randomBytes(24).toString('base64url')

function sesion(app,canal){
  const headers={Host:'piloto.invalid',Origin:publicOrigin,'Content-Type':'application/json'}
  if(canal)headers['X-DaleGo-App']=canal
  return async (ruta,datos,esperado=200)=>{
    const method=datos===undefined?'GET':'POST'
    const response=await inProcess(app.server,new URL(ruta,'http://127.0.0.1'),{
      method,headers,body:JSON.stringify(datos),signal:AbortSignal.timeout(15000)
    })
    const result=await response.json()
    assert.equal(response.status,esperado,method+' '+ruta+' '+(result.error||response.status))
    if(esperado!==200)assert.deepEqual(Object.keys(result),['error'])
    for(const cookie of response.headers.getSetCookie()){
      if(!cookie.startsWith('__Host-dgVisita='))headers.Cookie=cookie.split(';')[0]
    }
    return result
  }
}

test('Captación del piloto restringida a administración, sin duplicados ni sobrescritura de revisiones',async t=>{
  const app=await start({pilot:true,publicOrigin,filename:':memory:',url:'',listen:false,mail:null})
  t.after(()=>app.close())
  const admin=sesion(app),cliente=sesion(app,'cliente'),conductor=sesion(app,'conductor')
  const {legal:{version,settings_at}}=await admin('/api/state')
  const legal={version,terms:true,privacy:true,marketing:false}
  const invitation=token()
  await app.db.run('INSERT INTO pilot_invites(token_hash,role,expires_at) VALUES (?,?,?)',
    createHash('sha256').update(invitation).digest('hex'),'admin',new Date(Date.now()+60000).toISOString())
  await admin('/api/register',{name:'Gestión de prueba',phone:'3810000100',password:token(),role:'admin',legal,invitation})
  await cliente('/api/register',{name:'Cliente de prueba',phone:'3810000101',dni:'00000001',password:token(),
    role:'driver',legal,invitation:(await admin('/api/pilot/invite',{role:'driver'})).invitation})
  await conductor('/api/register',{name:'Conductor de prueba',phone:'3810000102',password:token(),role:'provider',
    legal:{...legal,settings_at,documentation:true,commercial:true,service:true},
    invitation:(await admin('/api/pilot/invite',{role:'provider'})).invitation})

  const alta={name:'Taller de prueba',zone:'Lomas de Tafí',category:'motos',address:'Calle de prueba 123',
    phone:'3815551234',source:'https://example.com/',wa:true}
  for(const invalido of [{phone:'123'},{category:'inexistente'},{source:'javascript:void(0)'}]){
    await admin(path,{...alta,...invalido},400)
  }
  assert.deepEqual((await admin(path)).items,[])
  const {item}=await admin(path,alta)
  assert.ok(item.id)
  assert.equal(item.stage,'nuevo')
  assert.equal(item.revision,1)
  assert.equal(item.phone,alta.phone)
  assert.equal(item.wa,1)
  await admin(path,{...alta,name:'Otro taller'},409)

  const cambio={id:item.id,revision:item.revision,stage:'contactado',notes:'test',followup:'2027-02-28'}
  for(const [usuario,estado] of [[sesion(app),401],[cliente,403],[conductor,403]]){
    await usuario(path,undefined,estado)
    await usuario(path,{...alta,phone:'3815551235'},estado)
    await usuario(path,cambio,estado)
    assert.ok(!JSON.stringify(await usuario('/api/state')).includes(alta.phone))
  }
  await admin(path,{...cambio,stage:'inexistente'},400)
  await admin(path,{...cambio,followup:'2027-02-30'},400)
  const {item:actual}=await admin(path,cambio)
  assert.equal(actual.id,item.id)
  assert.equal(actual.revision,2)
  assert.equal(actual.stage,cambio.stage)
  assert.equal(actual.notes,cambio.notes)
  assert.equal(actual.followup,cambio.followup)
  await admin(path,{...cambio,notes:'Cambio obsoleto'},409)
  assert.deepEqual((await admin(path)).items,[actual])
  await admin(path,{...alta,phone:'+54 9 381 555-1234'},409)
  await admin(path,{...cambio,revision:2,stage:'no_contactar'},400)
  const cierre={...cambio,revision:2,stage:'no_contactar',followup:''}
  const {item:cerrado}=await admin(path,cierre)
  await admin(path,{...cambio,revision:cerrado.revision},409)
  assert.deepEqual((await admin(path)).items,[cerrado])
})
