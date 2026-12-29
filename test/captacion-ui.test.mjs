import test from 'node:test'
import assert from 'node:assert/strict'
import {chatLink,filtrar} from '../public/captacion.js'

test('Captación prepara solo un borrador argentino, sin notas, y bloquea descartados',()=>{
  const item={name:'Taller A&B',stage:'nuevo',zone:'Centro',notes:'Secreto de prueba',phone:'3815551111'}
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
})
