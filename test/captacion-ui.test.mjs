import test from 'node:test'
import assert from 'node:assert/strict'
import {chatLink,filtrar,canContact,currentChannel} from '../public/captacion.js'

test('Un cambio de permiso en otro dispositivo invalida el acceso anterior sin abrir chats',async()=>{
  const original={id:'prueba',name:'Taller',zone:'Centro',stage:'nuevo',phone:'3815551111',revision:2,permission:'ambos'}
  const mock=data=>async path=>{assert.equal(path,'/api/admin/captacion');return {items:[{...original,...data}]}}
  assert.equal(await currentChannel(original,'llamada',mock({})),'tel:+543815551111')
  assert.equal(await currentChannel(original,'whatsapp',mock({})),chatLink(original))
  for(const data of [{stage:'no_contactar'},{permission:'ninguno'},{revision:3},{phone:'3810001111'},{id:'otro'}]){
    assert.equal(await currentChannel(original,'whatsapp',mock(data)),'')
    assert.equal(await currentChannel(original,'llamada',mock(data)),'')
  }
})

test('Captación prepara solo un borrador argentino, sin notas, y bloquea descartados',()=>{
  const item={name:'Taller A&B',stage:'nuevo',zone:'Centro',notes:'Secreto de prueba',phone:'3815551111'}
  assert.equal(chatLink({...item,wa:1}),'')
  assert.equal(chatLink({...item,permission:'llamada'}),'')
  assert.equal(canContact({...item,permission:'llamada'},'llamada'),true)
  item.permission='whatsapp'
  assert.equal(canContact(item,'llamada'),false)
  const u=new URL(chatLink(item))
  assert.equal(u.origin,'https://wa.me')
  assert.equal(u.pathname,'/5493815551111')
  assert.ok(u.searchParams.get('text').includes(item.name))
  assert.ok(!u.searchParams.get('text').includes(item.notes))
  for(const stage of ['no_contactar','descartado'])assert.equal(chatLink({...item,stage}),'')
  assert.equal(chatLink({...item,phone:'otro'}),'')
})
test('Filtros de agenda por acentos, número argentino, etapa, canal y seguimiento',()=>{
  const a={name:'Taller',phone:'3815551111',stage:'contactado',zone:'Tafí Viejo',category:'motos',wa:0,followup:'2020-03-01'}
  const b={...a,zone:'Centro',wa:1,phone:'3815550000',stage:'nuevo',followup:''}
  for(const params of [{q:'tafi'},{q:'+54 9 381 555-1111'},{channel:'0'},{pending:true},{stage:'contactado',category:'motos'}]){
    assert.deepEqual(filtrar([a,b],params),[a])
  }
  assert.deepEqual(filtrar([a,b],{zone:'Centro',channel:'1'}),[b])
  a.permission='ambos'
  a.permission_origin='visita'
  b.permission='llamada'
  assert.deepEqual(filtrar([a,b],{permission:'whatsapp'}),[a])
  assert.deepEqual(filtrar([a,b],{origin:'visita'}),[a])
  assert.equal(canContact({...a,stage:'no_contactar'},'llamada'),false)
})
