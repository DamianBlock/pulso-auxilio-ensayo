import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './support/http.mjs'

test('el panel distingue pendiente de bloqueado y la contraseña se cambia cerrando sesiones',async t=>{
  const {session}=await fixture(t)
  const password='Clave-de-prueba-24', next='Otra-clave-de-prueba-24'
  const provider=await session()
  const {user}=await provider.api('/api/register',{role:'provider',name:'Taller de prueba',phone:'381 555-5001',password})
  const zone=(await provider.api('/api/state')).zones[0]
  await provider.api('/api/profile',{zone_id:zone.id,lat:zone.lat,lon:zone.lon,radius_km:5,schedule:'9 a 17',available:1,
    services:['tire'],vehicle_types:['moto'],transport:'moto'})
  const admin=await session('admin')
  const ficha=async()=>(await admin.api('/api/admin')).providers.find(p=>p.id===user.id)
  assert.equal((await ficha()).suspended,0)
  await admin.api('/api/admin/approve',{id:user.id,approved:0})
  assert.equal((await ficha()).suspended,1)
  await admin.api('/api/admin/approve',{id:user.id,approved:1})
  assert.equal((await ficha()).suspended,0)
  await provider.denied('/api/admin',undefined,[403])
  await provider.denied('/api/password',{password:'Clave-equivocada-24',next},[403])
  await provider.api('/api/password',{password,next})
  assert.equal((await provider.api('/api/state')).user,null)
  await provider.denied('/api/login',{phone:'381 555-5001',password},[401])
  await provider.api('/api/login',{phone:'381 555-5001',password:next})
})
