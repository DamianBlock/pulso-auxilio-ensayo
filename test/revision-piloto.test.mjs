import {test} from 'node:test'
import assert from 'node:assert/strict'
import {additionsHtml,rightsHtml,cents} from '../public/revision-piloto.js'
const ctx=role=>({state:{user:{role},pilot:true},esc:x=>String(x).replaceAll('<','&lt;'),date:String,money:String})

test('La bandeja conserva la separación de roles y trata la respuesta como texto',()=>{
  const items=[{id:'referencia',request_type:'acceso',role:'provider',name:'<prueba>',user_id:'clave-cuenta'}]
  const owner=rightsHtml(ctx('driver'),items)
  assert.match(owner,/Registrar solicitud/)
  assert.doesNotMatch(owner,/clave-cuenta|data-reply/)
  const admin=rightsHtml(ctx('admin'),items)
  assert.match(admin,/data-reply/)
  assert.doesNotMatch(admin,/<prueba>|Registrar solicitud/)
  assert.doesNotMatch(rightsHtml(ctx('provider'),[{...items[0],reply:'<script>',replied_at:'hoy'}]),/<script>/)
})

test('Los adicionales diferencian al cliente del prestador y expresan pesos en centavos exactos',()=>{
  for(const [s,n] of [['1,01',101],['45.2',4520],['90071992547409,91',Number.MAX_SAFE_INTEGER]])assert.equal(cents(s),n)
  for(const s of ['','-3','1,001','123.4.5','10e5','90071992547409,92'])assert.throws(()=>cents(s))
  const data={job:{id:'orden',status:'working'},contract:{},settlement:{total:100},additions:[]}
  assert.match(additionsHtml(ctx('provider'),data),/Pedir autorización/)
  assert.equal(additionsHtml(ctx('driver'),data),'')
  data.additions.push({id:'extra',labor:20,materials:10,status:'pending',description:'<script>'})
  const driver=additionsHtml(ctx('driver'),data)
  assert.match(driver,/130/)
  assert.match(driver,/Rechazar adicional/)
  assert.match(driver,/Aceptar 30/)
  assert.doesNotMatch(driver,/<script>/)
  for(const role of ['provider','admin'])assert.doesNotMatch(additionsHtml(ctx(role),data),/Pedir autorización|Aceptar 30/)
  const trial=ctx('driver')
  trial.state.pilot=false
  assert.equal(additionsHtml(trial,data),'')
})
