import {test} from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate, setTimeout as wait} from 'node:timers/promises'
import {cloudConfig} from '../src/cloud.mjs'
import {start} from '../src/server.mjs'
import {inProcess} from './support/http.mjs'

// Se ejecuta la aplicación cliente con un DOM mínimo y el servidor real.
// El transporte es interno. Esta prueba no comprueba el diseño en un teléfono.
test('demo web sin cuenta → repuestos en moto → revisión como Inés → dos ofertas simuladas',async t=>{
  const origin='https://prueba-movil.invalid'
  const app=await start({...cloudConfig({PUBLIC_ORIGIN:origin}),listen:false})
  t.after(()=>app.close())
  const jar=new Map(), calls=[]
  async function fetch(path,{method='GET',headers,body}={}){
    const response=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
      method,body,signal:AbortSignal.timeout(10000),
      headers:{...headers,Host:new URL(origin).host,Origin:origin,Cookie:[...jar.values()].join('; ')}
    })
    for(const item of response.headers.getSetCookie()){
      const pair=item.split(';',1)[0]
      jar.set(pair.split('=',1)[0],pair)
    }
    calls.push({method,path,data:body&&JSON.parse(body),status:response.status})
    return response
  }
  const listeners={}, location={hash:'#request/parts'}
  const on=(name,handler)=>{ (listeners[name]??=[]).push(handler) }
  const emit=(name,target)=>listeners[name].forEach(handler=>handler({target,preventDefault(){}}))
  const block=()=>({innerHTML:'',querySelector:()=>null})
  const main=block(),head=block(),toast={classList:{add(){},remove(){}}}
  const modal={...block(),open:false,addEventListener(){},showModal(){this.open=true},close(){this.open=false}}
  const inputs=['vehicle_type','vehicle','description','zone_id','address']
  const elements=Object.fromEntries(inputs.map(key=>[key,{value:''}]))
  const form={
    id:'request',elements,dataset:{},hasAttribute:()=>false,matches:()=>false,querySelector:()=>({})
  }
  const nodes={'#main':main,'#head':head,'#modal':modal,'#toast':toast,'#request':form}
  const document={addEventListener:on,querySelector:selector=>nodes[selector],body:{append(){}}}
  const window={addEventListener:on,scrollTo(){}}
  const click=act=>{
    const target={dataset:{act},matches:()=>false,closest:()=>target}
    emit('click',target)
  }
  // FormData de Node no recibe un HTMLFormElement. Se incluyen exactamente
  // los valores de los controles y el valor nativo de la casilla marcada.
  class FormValues extends FormData{
    constructor(source){
      super()
      if(source!==form)return
      for(const key of inputs)this.set(key,elements[key].value)
      if(/name="simulate"\s+checked/.test(main.innerHTML))this.set('simulate','on')
    }
  }
  const saved=new Map()
  const nativeTimeout=globalThis.setTimeout
  for(const [key,value] of Object.entries({
    document,window,location,fetch,FormData:FormValues,setInterval:()=>{},
    setTimeout:(fn,ms,...args)=>ms===4600?undefined:nativeTimeout(fn,ms,...args)
  })){
    saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  t.after(()=>{
    for(const [key,prop] of saved)if(prop)Object.defineProperty(globalThis,key,prop)
    else delete globalThis[key]
  })
  async function until(ready){
    for(let i=0;i<300;i++){
      if(ready())return setImmediate()
      await wait(10)
    }
    assert.fail(toast.textContent||main.innerHTML.substring(0,300))
  }
  await import('../public/app.js?ensayo-movil')
  await until(()=>main.innerHTML.includes('id="request"'))
  assert.match(head.innerHTML,/Usá datos ficticios/)
  assert.doesNotMatch(head.innerHTML,/data-act="login"/)
  assert.match(main.innerHTML,/Compra y entrega de repuestos/)
  assert.match(main.innerHTML,/name="vehicle_type" value="moto" required/)
  assert.match(main.innerHTML,/data-act="fill-example"/)
  assert.match(main.innerHTML,/data-act="gps"/)
  assert.match(main.innerHTML,/data-mapa/)
  assert.match(main.innerHTML,/data-motivo/)
  assert.match(main.innerHTML,/data-act="cancel-draft"/)
  function chooseType(value){
    elements.vehicle_type.value=value
    emit('change',{form,name:'vehicle_type',value,matches:()=>false})
  }
  function edit(name,value){
    elements[name].value=value
    emit('input',{form,name,value})
  }
  chooseType('moto')
  click('fill-example')
  await setImmediate()
  assert.match(elements.vehicle.value,/Honda Wave/)
  assert.match(elements.description.value,/espejos/)
  assert.match(elements.address.value,/prueba/)
  assert.ok(elements.zone_id.value)
  chooseType('car')
  assert.match(elements.vehicle.value,/Fiat Palio/)
  assert.match(elements.description.value,/escobillas/)
  const description='Necesito un juego de espejos y un repuesto adicional.'
  edit('description',description)
  edit('address','Punto ficticio junto al parque')
  chooseType('moto')
  assert.match(elements.vehicle.value,/Honda Wave/)
  assert.equal(elements.description.value,description)
  assert.equal(elements.address.value,'Punto ficticio junto al parque')
  edit('vehicle','Honda Wave 110 cc de prueba')
  chooseType('car')
  assert.equal(elements.vehicle.value,'Honda Wave 110 cc de prueba')
  chooseType('moto')
  emit('submit',form)
  await until(()=>modal.open)
  assert.match(head.innerHTML,/Inés/)
  assert.match(modal.innerHTML,/Revisá tu pedido/)
  assert.match(modal.innerHTML,/Moto · Honda Wave/)
  assert.match(modal.innerHTML,/Tafí Viejo/)
  assert.match(modal.innerHTML,/data-act="send"/)
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/api/demo'])
  assert.equal(calls.find(c=>c.path==='/api/demo').data.as,'driver')
  click('send')
  await until(()=>location.hash.startsWith('job/'))
  const sent=calls.filter(c=>c.path==='/api/jobs'&&c.method==='POST')
  assert.equal(sent.length,1)
  assert.equal(sent[0].data.simulate,true)
  assert.equal(sent[0].data.service,'parts')
  assert.equal(sent[0].data.vehicle_type,'moto')
  assert.equal(sent[0].data.vehicle,'Honda Wave 110 cc de prueba')
  assert.equal(sent[0].data.address,'Punto ficticio junto al parque')
  assert.equal(sent[0].data.description,elements.description.value)
  location.hash='#'+location.hash
  emit('hashchange',window)
  await until(()=>main.innerHTML.includes('Propuestas recibidas'))
  assert.match(main.innerHTML,/Propuestas recibidas · 2/)
  assert.match(main.innerHTML,/Menor precio[\s\S]*Auxilio del Cerro[\s\S]*Llega en camioneta/)
  assert.match(main.innerHTML,/Menor demora estimada[\s\S]*Taller Norte[\s\S]*Llega en moto/)
  assert.equal(main.innerHTML.match(/data-op="accept"/g)?.length,2)
  assert.match(main.innerHTML,/Medio de pago simulado/)
  assert.match(main.innerHTML,/Simular por/)
  assert.equal(calls.every(c=>c.status===200),true)
})
