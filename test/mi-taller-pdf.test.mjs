import {test} from 'node:test'
import assert from 'node:assert/strict'
import {presupuestoPropioPDF,descargarPresupuestoPropio} from '../public/presupuesto.js'
import {navegacionPiloto} from '../public/inicio-piloto.js'

const state={pilot:true,user:{role:'provider',name:'Taller de prueba',id:'test-provider'}}
const work={id:'test-work',revision:2,client_id:'test-c',client_name:'Cliente de prueba',vehicle:'Moto de prueba',
  title:'Reparación',detail:'Ajuste de cadena',date:'2026-12-29',time:'17:30',recorded_at:'2026-12-29T12:00:00.000Z',
  status:'scheduled',labor_cents:2100000,materials_cents:1025,travel_cents:250000,other_cents:0,total_cents:2351025,
  commission_cents:0,phone:'NO-CONTACTO',notes:'NOTAS-INTERNAS'}
const client={id:work.client_id}

test('el prestador accede a Mi taller desde la barra y el menú, el cliente no',()=>{
  for(const side of [false,true]){
    const links=navegacionPiloto({tipo:'conductor',state,tab:'taller',esc:String},side)
    assert.match(links,/href="#taller" aria-current="page"[\s\S]*Mi taller/)
    for(const [tipo,user] of [['cliente',{role:'driver',name:'Cliente'}],['conductor',null],['',{role:'admin'}]]){
      assert.doesNotMatch(navegacionPiloto({tipo,state:{pilot:true,user},tab:'taller',esc:String},side),/Mi taller|#taller/)
    }
  }
})
test('PDF de trabajo propio con revisión, centavos exactos, sin teléfonos ni notas privadas',()=>{
  const bytes=presupuestoPropioPDF(state,work)
  const decoded=Buffer.from(bytes).toString('ascii')
  assert.match(decoded,/^%PDF-1\.4/)
  const text=[...decoded.matchAll(/<([a-f0-9]+)> Tj/g)].map(m=>Buffer.from(m[1],'hex').toString('latin1')).join('\n')
  assert.match(text,/test-work  \/  v2/)
  assert.match(text,/\$ 23\.510,25/)
  assert.match(text,/Sin comisión de DaleGo/)
  assert.match(text,/Ajuste de cadena/)
  assert.doesNotMatch(text,/NO-CONTACTO|NOTAS-INTERNAS/)
  for(const item of [{status:'open'},{commission_cents:1},{labor_cents:1.01},{total_cents:0}]){
    assert.throws(()=>presupuestoPropioPDF(state,{...work,...item}))
  }
  for(const o of [{user:null},{pilot:false},{legal:{pending:true}},{user:{id:'a',role:'admin'}}])
    assert.throws(()=>presupuestoPropioPDF({...state,...o},work))
})
test('para exportar se vuelve a consultar la agenda y se rechaza un cambio de sesión o versión',async()=>{
  let calls=0
  const api=async path=>{assert.equal(path,'/api/taller');calls++;return {works:[{...work,revision:3}]}}
  await assert.rejects(descargarPresupuestoPropio(work,client,state,api,{isConnected:true}),/cambió/)
  await assert.rejects(descargarPresupuestoPropio(work,client,state,api,{isConnected:false}))
  await assert.rejects(descargarPresupuestoPropio(work,{id:'otro'},state,api,{isConnected:true}))
  await assert.rejects(descargarPresupuestoPropio(work,client,state,async()=>({works:[]}),{isConnected:true}),/cambió/)
  assert.equal(calls,1)
})

