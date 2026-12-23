import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './support/http.mjs'

test('el correo es opcional, único y sirve para ingresar',async t=>{
  const {session}=await fixture(t)
  const password='Clave-de-prueba-24', base={role:'driver',name:'Persona de prueba',password}
  const first=await session()
  const {user}=await first.api('/api/register',{...base,phone:'381 555-3001',email:' Prueba@Example.com '})
  const again=await session()
  await again.denied('/api/register',{...base,phone:'381 555-3002',email:'prueba@example.com'},[409])
  await again.denied('/api/register',{...base,phone:'381 555-3002',email:'sin-arroba'},[400])
  await again.api('/api/register',{...base,phone:'381 555-3002'})
  const other=await session()
  assert.equal((await other.api('/api/login',{phone:'PRUEBA@example.com',password})).user.id,user.id)
})
