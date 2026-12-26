import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start} from '../src/server.mjs'
import {fixture} from './support/http.mjs'

test('en operación no se crea una cuenta sin aceptar los términos',async t=>{
  const app=await start({filename:':memory:',url:'',port:0,requireConsent:true})
  t.after(()=>app.close())
  const register=body=>fetch(app.origin+'/api/register',{method:'POST',headers:{origin:app.origin,'content-type':'application/json'},body:JSON.stringify(body)}).then(r=>r.status)
  const base={name:'Persona de prueba',password:'Clave-de-prueba-24'}
  assert.equal(await register({...base,role:'driver',phone:'381 555-6001'}),400)
  assert.equal(await register({...base,role:'provider',phone:'381 555-6002',accept:'si'}),400)
  assert.equal(await register({...base,role:'driver',phone:'381 555-6001',accept:'si'}),200)
  assert.equal(await register({...base,role:'provider',phone:'381 555-6002',accept:'si',accept_docs:'si'}),200)
})

test('solo el administrador anota la verificación de documentos',async t=>{
  const {session}=await fixture(t)
  const admin=await session('admin'), provider=await session('provider')
  const id=(await admin.api('/api/admin')).providers[0].id
  await provider.denied('/api/admin/verify',{id,dni:'1'},[403])
  await admin.denied('/api/admin/verify',{id,seguro:'mañana'},[400])
  await admin.api('/api/admin/verify',{id,dni:'1',seguro:'2027-05-01'})
  const ficha=(await admin.api('/api/admin')).providers.find(p=>p.id===id)
  assert.equal(JSON.parse(ficha.checks).seguro,'2027-05-01')
})
