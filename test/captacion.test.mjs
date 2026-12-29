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

  const mine='/api/pilot/privacy',box='/api/admin/privacy'
  const request={request_type:'acceso'}
  for(const api of [mine,box]){
    await sesion(app)(api,undefined,401)
    await sesion(app)(api,request,401)
  }
  await admin(mine,request,403)
  await cliente(mine,{...request,user_id:'otro'},400)
  await cliente(mine,{request_type:'invalido'},400)
  const receipt=await cliente(mine,request)
  assert.deepEqual(await cliente(mine,request),receipt)
  const response={request_id:receipt.id,reply:'Se revisó el pedido de prueba.'}
  for(const api of [cliente,conductor]){
    await api(box,undefined,403)
    await api(box,response,403)
    await api(mine,response,400)
  }
  assert.deepEqual((await conductor(mine)).items,[])
  const queue=(await admin(box)).items
  assert.equal(queue.length,1)
  assert.equal(queue[0].id,receipt.id)
  assert.equal(queue[0].role,'driver')
  assert.ok(queue[0].user_id)
  await admin(box,{...response,reply:'x'},400)
  await admin(box,{...response,request_id:'00000000-0000-0000-0000-000000000000'},404)
  await admin(box,response)
  await admin(box,response,409)
  assert.equal((await cliente(mine)).items[0].reply,response.reply)
  assert.deepEqual((await conductor(mine)).items,[])
  assert.ok((await cliente(mine,{request_type:'baja'})).id)
  assert.ok((await cliente('/api/state')).user)
  const alta={name:'Taller de prueba',zone:'Lomas de Tafí',category:'motos',address:'Calle de prueba 123',
    phone:'3815551234',source:'https://example.com/',wa:true}
  for(const invalido of [{phone:'123'},{category:'inexistente'},{source:'javascript:void(0)'},{zone:'Córdoba'},
    {zone:'__proto__'},{mobile:true},{mobile_since:new Date().toISOString()}]){
    await admin(path,{...alta,...invalido},400)
  }
  assert.deepEqual((await admin(path)).items,[])
  const {item}=await admin(path,alta)
  assert.ok(item.id)
  assert.equal(item.stage,'nuevo')
  assert.equal(item.mobile_since,'')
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
  assert.equal(cerrado.permission,'ninguno')
  const permission={channel:'whatsapp',origin:'visita',date:'2025-08-01',confirmed:true}
  await admin(path,{...cierre,revision:3,contact:permission},400)
  await admin(path,{...alta,phone:'+54 9 381 555 1234'},409)
  const second=(await admin(path,{...alta,phone:'3810000200'})).item
  assert.equal(second.permission,'ninguno')
  const edit={...cambio,id:second.id,revision:1,contact:permission}
  for(const bad of [{origin:'publicado'},{confirmed:false},{date:'2099-01-01'},{channel:'todos'},{date:'2023-02-30'}]){
    await admin(path,{...edit,contact:{...permission,...bad}},400)
  }
  const registered=(await admin(path,edit)).item
  assert.equal(registered.permission,'whatsapp')
  assert.equal(registered.permission_origin,'visita')
  assert.equal(registered.permission_date,'2025-08-01')
  const withdrawn=(await admin(path,{...edit,revision:2,contact:{channel:'ninguno'}})).item
  assert.equal(withdrawn.permission,'ninguno')
  assert.equal(withdrawn.permission_origin,'retiro')
  await admin(path,edit,409)
  const history=await app.db.all('SELECT channel FROM prospect_permissions WHERE prospect_id=? ORDER BY revision',second.id)
  assert.deepEqual(history.map(x=>x.channel),['whatsapp','ninguno'])
  await assert.rejects(app.db.run("UPDATE prospect_permissions SET channel='ambos'"),/inmutable/)
  await assert.rejects(app.db.run('DELETE FROM privacy_requests'),/inmutable/)
  await assert.rejects(app.db.run('DELETE FROM privacy_replies'),/inmutable/)

  await t.test('Normaliza teléfonos del interior y evita duplicados entre localidades',async()=>{
    for(const [zone,prefix] of [['Monteros','3863'],['Concepción','3865']]){
      const local={...alta,zone,phone:'0'+prefix+' 15-000123'}
      const {item:interior}=await admin(path,local)
      assert.equal(interior.zone,zone)
      assert.equal(interior.phone,prefix+'000123')
      await admin(path,{...alta,phone:'+54 9 '+prefix+' 000123'},409)
      await admin(path,{...alta,phone:'0'+prefix+' 15-0001234'},400)
    }
  })

  await t.test('Solo administración puede confirmar asistencia móvil en una ficha verificada',async()=>{
    const {item:base}=await admin(path,{...alta,phone:'0381 15-0001234',zone:'Trancas'})
    const change={id:base.id,revision:1,notes:'Visita',followup:'',stage:'verificado',mobile:true}
    for(const [usuario,estado] of [[sesion(app),401],[cliente,403],[conductor,403]]){
      await usuario(path,change,estado)
    }
    for(const stage of ['nuevo','contactado','interesado','entrevistado','registrado','descartado','no_contactar']){
      await admin(path,{...change,stage},400)
    }
    for(const mobile of ['true',1,null,{}])await admin(path,{...change,mobile},400)
    await admin(path,{...change,mobile_since:new Date().toISOString()},400)
    const {item:confirmed}=await admin(path,change)
    assert.equal(confirmed.mobile_since,confirmed.updated_at)
    assert.equal(new Date(confirmed.mobile_since).toISOString(),confirmed.mobile_since)
    assert.equal(confirmed.permission,'ninguno')
    assert.deepEqual((await admin(path)).items.find(row=>row.id===base.id),confirmed)
    await admin(path,{...change,mobile:false},409)
    const notesOnly={id:base.id,stage:'verificado',notes:'Otra visita',followup:''}
    const {item:kept}=await admin(path,{...notesOnly,revision:2})
    assert.equal(kept.mobile_since,confirmed.mobile_since)
    const {item:repeat}=await admin(path,{...change,revision:3})
    assert.equal(repeat.mobile_since,confirmed.mobile_since)
    const {item:removed}=await admin(path,{...change,revision:4,mobile:false})
    assert.equal(removed.mobile_since,'')
    const {item:again}=await admin(path,{...change,revision:5})
    assert.equal(again.mobile_since,again.updated_at)
    const {item:unverified}=await admin(path,{...notesOnly,revision:6,stage:'registrado'})
    assert.equal(unverified.mobile_since,'')
    const {item:verified}=await admin(path,{...notesOnly,revision:7})
    assert.equal(verified.mobile_since,'')
  })
})
