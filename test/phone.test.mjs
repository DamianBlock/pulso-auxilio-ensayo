import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './support/http.mjs'

test('el celular se corrige con la contraseña y el prestador vuelve a revisión',async t=>{
  const {session}=await fixture(t)
  const password='Clave-de-prueba-24'
  const provider=await session()
  const {user}=await provider.api('/api/register',{role:'provider',name:'Taller de prueba',phone:'381 555-4001',password})
  const zone=(await provider.api('/api/state')).zones[0]
  await provider.api('/api/profile',{zone_id:zone.id,lat:zone.lat,lon:zone.lon,radius_km:5,schedule:'9 a 17',available:1,
    services:['tire'],vehicle_types:['moto'],transport:'moto'})
  const admin=await session('admin')
  await admin.api('/api/admin/approve',{id:user.id,approved:1})
  await provider.denied('/api/phone',{phone:'381 555-4002',password:'Otra-clave-de-prueba'},[403])
  await admin.denied('/api/phone',{phone:'381 555-4002',password},[403])
  await provider.api('/api/phone',{phone:'381 555-4002',password})
  assert.equal((await provider.api('/api/state')).profile.approved,0)
  const other=await session()
  await other.api('/api/login',{phone:'381 555-4002',password})
  await other.api('/api/register',{role:'driver',name:'Persona de prueba',phone:'381 555-4001',password})
  await other.denied('/api/phone',{phone:'381 555-4002',password},[409])
})
