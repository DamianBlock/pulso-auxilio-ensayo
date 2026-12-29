import test from 'node:test'
import assert from 'node:assert/strict'
import {conectarTaller,vistaTaller,saldoPropio,payloadPropio,reintentoPropio,calendarioPropio} from '../public/taller.js'

const day='2027-01-07'
const client={id:'client',revision:1,name:'Azul',phone:'12345',origin:'propio',vehicle:'Moto',notes:'nota privada'}
const work={id:'work',revision:2,client_id:client.id,title:'Cambio de cubierta',date:day,time:'17:00',status:'quote',
  labor_cents:30010,travel_cents:90,materials_cents:1000,other_cents:0,total_cents:31100}
const alert={id:'alert',revision:1,client_id:client.id,title:'Control de aceite',date:day,done:false}
const data={clients:[client],works:[work],expenses:[],reminders:[alert],inquiries:[]}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const ctx={date:String,money:n=>'$'+n,esc}
const view=(ruta='',rows=data)=>vistaTaller(rows,{...ctx,ruta:'taller'+ruta},day)

test('Mi taller separa agenda, fichas, avisos, tarjeta, presupuesto y caja',()=>{
  assert.match(view(),/0 % de comisión/)
  assert.match(view(),/#taller\/trabajo\/work/)
  assert.match(view('/clientes'),/#taller\/ficha\/client/)
  assert.match(view('/ficha/client'),/nota privada/)
  assert.match(view('/cliente/client'),/data-tw-form="client"/)
  assert.match(view('/avisos'),/Calendario \(\.ics\)/)
  assert.match(view('/aviso//client'),/value="client" selected/)
  assert.match(view('/caja'),/Sin trabajos finalizados/)
  assert.match(view('/gasto'),/Combustible/)
  assert.match(view('/tarjeta'),/data-tw-card/)
  assert.match(view('/nuevo//quote'),/value="quote" selected/)
  assert.match(view('/nuevo/client'),/value="scheduled" selected/)
  assert.match(view('/editar/work'),/value="300,10"/)
  assert.match(view('/trabajo/work'),/Presupuesto PDF/)
  assert.doesNotMatch(view('/trabajo/work'),/nota privada/)
  assert.match(view('/trabajo/ajeno'),/No encontramos/)
  assert.match(view('/nuevo',{...data,clients:[]}),/agregá un cliente/)
  const completed={...data,works:[{...work,status:'completed'}]}
  assert.doesNotMatch(view('',completed),/Cambio de cubierta/)
  assert.match(view('/historial',completed),/Cambio de cubierta/)
  assert.doesNotMatch(view('/trabajo/work',completed),/Cancelar trabajo|Finalizar|Editar/)
  assert.match(view('/editar/work',completed),/No encontramos/)
})

test('La agenda escapa textos privados y separa las consultas de tarjeta',()=>{
  const attempt='<svg onload="prueba()">'
  const rows={...data,clients:[{...client,name:attempt,notes:attempt,vehicle:attempt}],
    works:[{...work,title:attempt}],reminders:[{...alert,title:attempt}],
    inquiries:[{id:'lead',alias:attempt,detail:'Consulta de QR',status:'pending'}]}
  for(const path of ['','/ficha/client','/cliente/client','/nuevo','/editar/work','/trabajo/work','/avisos','/aviso/alert','/consultas']){
    const html=view(path,rows)
    assert.ok(html.includes('&lt;svg'))
    assert.doesNotMatch(html,/<svg onload/)
  }
  assert.match(view('',rows),/#taller\/consultas/)
  assert.match(view('/consultas',rows),/Agregar a clientes/)
  assert.doesNotMatch(view('/clientes',rows),/Consulta de QR/)
})

test('La caja usa centavos exactos por fecha y excluye presupuestos, turnos y cancelaciones',()=>{
  const rows={...data,works:['scheduled','cancelled','completed','quote'].map(status=>({...work,status})).concat(
    {...work,date:'2027-01-30',status:'completed'},{...work,date:'2026-12-30',status:'completed'}),
    expenses:[{category:'fuel',date:day,amount_cents:40001},{category:'other',date:'2027-01-30',amount_cents:103}]}
  assert.deepEqual(saldoPropio(rows,day),{count:1,income:31100n,fuel:40001n,other:0n,balance:-8901n})
  assert.deepEqual(saldoPropio(rows,'2027-01'),{count:2,income:62200n,fuel:40001n,other:103n,balance:22096n})
})

test('La edición conserva el cliente y la revisión e ignora comisiones y campos ajenos',()=>{
  const raw={client_id:'otro',commission_cents:'99',title:' Cambio ',labor_cents:'25,65',travel_cents:'1.4',provider_id:'otro',status:'quote',date:day,time:'11:00'}
  const body=payloadPropio('work',raw,work)
  assert.deepEqual(body,{id:work.id,revision:2,client_id:client.id,action:'work',title:'Cambio',detail:'',labor_cents:2565,travel_cents:140,
    other_cents:0,materials_cents:0,status:'quote',date:day,time:'11:00'})
  for(const value of ['-20','1.000','1e4','10000000,01']){
    assert.throws(()=>payloadPropio('expense',{amount_cents:value}))
  }
  const attempt=reintentoPropio()
  const first=attempt(body)
  assert.deepEqual(attempt({...body}),first)
  assert.notEqual(attempt({...body,title:'Edición'}).request_id,first.request_id)
  assert.equal(payloadPropio('client',{name:' Azul ',origin:'qr'}).name,'Azul')
  assert.equal(payloadPropio('reminder',{title:'Revisar',date:day},alert).done,false)
})

test('El calendario conserva el día, escapa saltos y pliega títulos UTF-8 sin exportar la ficha',()=>{
  const ics=calendarioPropio({...alert,title:'Control, aceite; \r\nEND:VEVENT'+'á'.repeat(95),phone:'secreto'},new Date('2026-12-29T12:00:00Z'))
  assert.match(ics,/DTSTART;VALUE=DATE:20270107\r\n/)
  assert.match(ics,/Control\\, aceite\\; \\nEND:VEVENT/)
  assert.equal(ics.split('\r\n').filter(line=>line==='END:VEVENT').length,1)
  assert.ok(ics.split('\r\n').every(line=>Buffer.byteLength(line)<=75))
  assert.doesNotMatch(ics,/secreto/)
})

test('El botón de aviso resuelto usa la revisión vigente y solo la API de taller',async()=>{
  const events={}
  const root={querySelector:()=>null,addEventListener:(name,fn)=>{events[name]=fn},isConnected:false}
  let request
  conectarTaller(root,data,{...ctx,ruta:'taller/avisos',api:async(path,body)=>{request={path,body};return {saved_id:'alert'}}})
  const button={dataset:{twOp:'done',twId:'alert'}}
  events.click({target:{closest:()=>button}})
  await new Promise(r=>setImmediate(r))
  assert.equal(request.path,'/api/taller')
  assert.deepEqual(request.body,{action:'reminder',id:'alert',revision:1,done:true,request_id:request.body.request_id})
  assert.match(request.body.request_id,/^[a-f0-9-]{36}$/)
  assert.equal(button.disabled,false)
})
