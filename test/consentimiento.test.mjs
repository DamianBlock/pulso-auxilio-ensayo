import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {start} from '../src/server.mjs'
import {inProcess} from './support/http.mjs'

const consent='/api/pilot/consent'
const marketing='/api/pilot/marketing'
const origin='https://aceptaciones.invalid'

// Reproduce las cookies emitidas antes de la actualización sin pasar por un nuevo login.
async function piloto(t){
  const app=await start({pilot:true,publicOrigin:origin,filename:':memory:',url:'',listen:false,mail:null})
  t.after(()=>app.close())
  const {db}=app
  function browser(token,channel){
    const headers={Host:new URL(origin).host,Origin:origin,'Content-Type':'application/json'}
    if(channel)headers['X-DaleGo-App']=channel
    if(token)headers.Cookie=(channel?'__Host-dg-'+channel:'sid')+'='+token
    return async(path,body,expected=200,extra={})=>{
      const res=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
        method:body===undefined?'GET':'POST',headers:{...headers,...extra},
        body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
      })
      const data=await res.json()
      assert.equal(res.status,expected,path+' '+(data.error||''))
      if(expected!==200)assert.deepEqual(Object.keys(data),['error'])
      return data
    }
  }
  async function existing(role,phone,channel){
    const id=randomUUID(),token=randomBytes(32).toString('hex')
    const hash=createHash('sha256').update(token).digest('hex')
    await db.run('INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES (?,?,?,?,?,?)',
      id,role,'Prueba',phone,'!',new Date().toISOString())
    await db.run('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)',
      hash,id,new Date(Date.now()+60000).toISOString())
    const api=browser(token,channel)
    const {user,legal}=await api('/api/state')
    assert.equal(user.id,id)
    assert.equal(legal.pending,true)
    assert.equal(legal.marketing,false)
    const decision={expected_user_id:id,version:legal.version,terms:true,privacy:true,marketing:false}
    return {id,api,decision,otherChannel:browser(token,'conductor')}
  }
  return {db,existing,guest:browser()}
}

test('una sesión previa de administración debe aceptar antes de invitar, consultar o generar un código',async t=>{
  const {db,existing}=await piloto(t)
  const {api,id,decision}=await existing('admin','+5493810000911')
  await api('/api/pilot/invite',{role:'driver'},403)
  await api('/api/pilot/recovery-code',{password:'x'},403)
  await api('/api/admin/consultas',undefined,403)
  await api('/api/consultas',{},403)
  await api(marketing,{expected_user_id:id,version:decision.version,marketing:true},403)
  assert.deepEqual(await db.all('SELECT role FROM pilot_invites'),[])
  assert.deepEqual(await db.all('SELECT user_id FROM pilot_consents'),[])
  assert.deepEqual(await api(consent,decision),{ok:true})
  assert.equal((await api('/api/state')).legal.pending,false)
  assert.ok((await api('/api/pilot/invite',{role:'driver'})).invitation)
  await api('/api/admin/consultas')
})

test('solo el titular de la sesión y del canal puede responder, con versión actual y decisiones explícitas',async t=>{
  const {db,guest,existing}=await piloto(t)
  const a=await existing('driver','+5493810000912','cliente')
  const b=await existing('driver','+5493810000913','cliente')
  const {api,decision,otherChannel}=a
  const promo={expected_user_id:a.id,version:decision.version,marketing:true}
  for(const [route,body] of [[consent,decision],[marketing,promo]]){
    await guest(route,body,401)
    await otherChannel(route,body,403)
    await api(route,body,403,{Origin:'https://externo.invalid'})
    await api(route,undefined,405)
  }
  await api(consent,{...decision,expected_user_id:undefined},409)
  await b.api(consent,decision,409)
  await api(consent,{...decision,version:'vencida'},409)
  for(const data of [{terms:false},{privacy:undefined},{terms:'true'},{marketing:'false'},{user_id:b.id}]){
    await api(consent,{...decision,...data},400)
  }
  assert.deepEqual(await db.all('SELECT user_id FROM pilot_consents'),[])
  assert.deepEqual(await db.all('SELECT user_id FROM pilot_marketing'),[])
  await api(consent,decision)
  await api(consent,{...decision,marketing:true},409)
  assert.equal((await api('/api/state')).legal.marketing,false)
  assert.equal((await b.api('/api/state')).legal.pending,true)
  await b.api('/api/logout',{})
  await b.api(consent,b.decision,401)
})

test('cambiar y revocar promociones conserva el comprobante original y registra solo cambios efectivos',async t=>{
  const {db,existing}=await piloto(t)
  const {api,id,decision}=await existing('driver','+5493810000914','cliente')
  const {version}=decision
  await api(consent,decision)
  const receipt=await db.get('SELECT * FROM pilot_consents WHERE user_id=?',id)
  assert.equal(receipt.version,version)
  assert.equal(receipt.role,'driver')
  assert.equal(receipt.terms,1)
  assert.equal(receipt.privacy,1)
  assert.equal(receipt.marketing,0)
  assert.equal(receipt.commercial,null)
  assert.equal(receipt.accepted_at,new Date(receipt.accepted_at).toISOString())
  const texts=JSON.parse(receipt.documents_json)
  const state=await api('/api/state')
  assert.equal(state.legal.accepted_at,receipt.accepted_at)
  assert.deepEqual(texts.statements,state.legal.statements)
  assert.match(texts.statements.privacy,/tratamiento de mis datos/)
  for(const key of ['terms','privacy']){
    assert.ok(texts[key].sections.length)
    assert.deepEqual(texts[key],state.legal.documents[key])
  }
  const optIn={expected_user_id:id,version,marketing:true}
  await api(marketing,{...optIn,version:'anterior'},409)
  await api(marketing,{...optIn,expected_user_id:randomUUID()},409)
  await api(marketing,{...optIn,user_id:id},400)
  await api(marketing,{...optIn,marketing:1},400)
  assert.deepEqual(await api(marketing,optIn),{ok:true})
  assert.equal((await api('/api/state')).legal.marketing,true)
  await api(marketing,optIn)
  await api(marketing,{...optIn,marketing:false})
  const after=await api('/api/state')
  assert.equal(after.legal.marketing,false)
  assert.equal(after.legal.pending,false)
  assert.deepEqual(await db.get('SELECT * FROM pilot_consents WHERE user_id=?',id),receipt)
  const changes=await db.all('SELECT seq,enabled,recorded_at FROM pilot_marketing WHERE user_id=? AND version=? ORDER BY seq',id,version)
  assert.deepEqual(changes.map(x=>[x.seq,x.enabled]),[[1,0],[2,1],[3,0]])
  for(const row of changes)assert.equal(row.recorded_at,new Date(row.recorded_at).toISOString())
  await assert.rejects(db.run('UPDATE pilot_consents SET marketing=1 WHERE user_id=?',id))
  await assert.rejects(db.run('DELETE FROM pilot_marketing WHERE user_id=?',id))
})
