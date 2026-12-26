import test from 'node:test'
import assert from 'node:assert/strict'
import {cancelJob, detail} from '../public/detail.js'
import {fixture, createJob, contractJob} from './support/http.mjs'

const cancel = cancel_reason => ({status:'cancelled', cancel_reason})
const esc = value => String(value ?? '').replaceAll('<', '&lt;')
const view = async (client, path) => detail({
  state:await client.api('/api/state'), money:String, status:String, date:String, esc
},await client.api(path))

test('cancelación guiada permite elegir, corregir el motivo o volver sin enviar', () => {
  let html, onEdit
  const input = {value:'', addEventListener(name,fn){ if (name==='input') onEdit=fn }}
  const buttons = ['Ya lo resolví','Conseguí otra ayuda'].map(textContent=>({
    textContent, classList:{toggle(){}},
    setAttribute(name, value){ this[name]=value },
    addEventListener(name,fn){ this[name]=fn }
  }))
  const modal = {querySelector(){return {elements:{cancel_reason:input},querySelectorAll:()=>buttons}}}
  const el = {dataset:{id:'pedido',role:'driver',stage:'open'}}
  cancelJob(el, (title,body)=>{html=body}, modal, esc)
  assert.match(html,/data-op="status" data-id="pedido" data-confirm-cancel/)
  assert.match(html,/name="status" value="cancelled"/)
  assert.match(html,/name="expected_status" value="open"/)
  assert.match(html,/name="cancel_reason" required minlength="3" maxlength="160"/)
  assert.match(html,/type="button" data-act="close">Volver sin cancelar/)
  assert.match(html,/type="submit">Confirmar cancelación/)
  for(const button of buttons) {
    assert.ok(html.includes(button.textContent))
    button.click()
    assert.equal(button['aria-pressed'],'true')
    assert.equal(input.value, button.textContent)
  }
  input.value='Cambié la fecha del viaje'
  onEdit()
  assert.ok(buttons.every(b=>b['aria-pressed']==='false'))
  assert.equal(input.value,'Cambié la fecha del viaje')
})

test('al cancelar se valida el motivo y queda una sola entrada de auditoría', async t => {
  const {session}=await fixture(t)
  const driver=await session('driver'),admin=await session('admin'),provider=await session('provider')
  const path=await createJob(driver)
  assert.match(await view(driver,path),/data-act="cancel-job"/)
  assert.doesNotMatch(await view(provider,path),/data-act="cancel-job"/)
  for (const reason of [null,[],4,'  ','a'.repeat(161),'inválido\u0001']) {
    await driver.denied(path+'/status',cancel(reason),[400])
  }
  await provider.denied(path+'/status',cancel('No corresponde'),[403])
  assert.equal((await driver.api(path)).job.status,'open')
  await driver.api(path+'/status',cancel('  Ya lo resolví  '))
  await driver.denied(path+'/status',cancel('Otro motivo'),[409])
  const result=await driver.api(path)
  assert.deepEqual(result.events.map(x=>x.status),['open','cancelled'])
  assert.equal(result.events.at(-1).cancel_reason,'Ya lo resolví')
  assert.match(await view(driver,path),/Motivo · Ya lo resolví/)
  assert.doesNotMatch(await view(driver,path),/data-act="cancel-job"/)
  const log=(await admin.api('/api/admin')).audit.filter(row=>row.action==='job.cancel')
  assert.equal(log.length,1)
  assert.equal(log[0].actor_id,driver.user.id)
  assert.equal(log[0].detail,result.job.id+' · Ya lo resolví')
  await provider.denied(path,undefined,[404])
})

test('cancelar un contrato oculta el motivo al prestador y conserva los importes sin cobrar',async t=>{
  const {session}=await fixture(t)
  const driver=await session('driver'),provider=await session('provider'),admin=await session('admin')
  const path=await createJob(driver)
  const before=await contractJob(driver,provider,path)
  await driver.denied(path+'/status',{...cancel('Pedido actualizado'),expected_status:'open'},[409])
  assert.equal((await driver.api(path)).job.status,'accepted')
  await driver.api(path+'/status',{...cancel('Me ayudó <luz> 3810001112 prueba@example.org'),expected_status:'accepted'})
  const data=await provider.api(path)
  assert.deepEqual(data.contract,before)
  assert.equal(data.job.status,'cancelled')
  assert.doesNotMatch(JSON.stringify(data),/cancel_reason|Me ayudó|3810001112|prueba@example/)
  const adminView=await view(admin,path)
  assert.match(adminView,/Me ayudó &lt;luz>/)
  assert.doesNotMatch(adminView,/<luz>|3810001112|prueba@example/)
  assert.equal((await admin.api('/api/admin')).ledger.filter(x=>x.job_id===data.job.id).length,0)
})

test('con el viaje iniciado solo administración puede cancelar y su motivo es reservado',async t=>{
  const {session}=await fixture(t)
  const driver=await session('driver'),provider=await session('provider'),admin=await session('admin')
  const path=await createJob(driver)
  await contractJob(driver,provider,path)
  await provider.denied(path+'/status',{status:'en_route',cancel_reason:'No corresponde'},[400])
  await provider.api(path+'/status',{status:'en_route'})
  await driver.denied(path+'/status',cancel('Cancelación tardía'),[409])
  await provider.denied(path+'/status',cancel('No corresponde'),[403])
  assert.doesNotMatch(await view(driver,path),/data-act="cancel-job"/)
  assert.match(await view(driver,path),/Informar un problema/)
  assert.match(await view(admin,path),/data-act="cancel-job"/)
  await admin.api(path+'/status',cancel('Problema de seguridad'))
  assert.equal((await admin.api(path)).events.at(-1).cancel_reason,'Problema de seguridad')
  for(const client of [driver,provider])assert.equal((await client.api(path)).events.at(-1).cancel_reason,undefined)
  const other=await createJob(driver)
  await driver.api(other+'/status',{status:'cancelled'})
  assert.equal((await admin.api(other)).events.at(-1).cancel_reason,undefined)
})
