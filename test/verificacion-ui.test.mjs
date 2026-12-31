import test from 'node:test'
import assert from 'node:assert/strict'
import {vistaVerificacion,activarVerificacion,prepararFoto} from '../public/verificacion.js'

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const cuenta={role:'driver',simulation:true,contacts:{sms:false,email:false},items:[
  {key:'dni_frente',label:'Frente del DNI',status:'missing',optionalDate:true},
  {key:'dni_dorso',label:'Dorso del DNI',status:'rejected',reason:'Corregí <datos>'},
  {key:'selfie',label:'Selfie',status:'pending',revision:'a1'}
]}
const vista=(data,role=data.role)=>vistaVerificacion({esc,state:{user:{role,phone:'123456789'}},api:async path=>{
  assert.equal(path,'/api/verificacion')
  return data
}})

test('Verificación · simulación sin archivos personales ni correo real, con estados y motivos seguros',async()=>{
  const html=await vista(cuenta)
  assert.match(html,/Simulación/)
  assert.match(html,/Simular envío/)
  assert.match(html,/Corregí &lt;datos>/)
  assert.match(html,/En revisión/)
  assert.match(html,/Retirar archivo/)
  assert.doesNotMatch(html,/type="file"|type="email"|123456789|<datos>/)
  await assert.rejects(vista(cuenta,'admin'),/Cambió la cuenta/)
})

test('Verificación · el cliente puede sacar una selfie o elegir una foto, prestador ve vigencias',async()=>{
  const html=await vista({...cuenta,simulation:false,contacts:{sms:true,email:false}})
  assert.match(html,/capture="user"/)
  assert.match(html,/capture="environment"/)
  assert.match(html,/type="email"/)
  assert.match(html,/Se guarda cifrada/)
  assert.doesNotMatch(html,/Presentar ejemplo|data-contact="sms"/)
  assert.match(await vista({...cuenta,role:'provider',profileRequired:true}),/#profile/)
  const vencimientos=[30,15,7,0,-1].map(alert=>({key:'permiso_'+alert,label:'Permiso',date:'2098-03-09',expires:true,
    fixedDate:true,status:alert<0?'expired':'approved',alert,days:alert===7?6:alert}))
  const prestador=await vista({...cuenta,role:'provider',caseRevision:'p1',items:vencimientos})
  assert.match(prestador,/data-case="p1"/)
  assert.match(prestador,/09\/03\/2098/)
  for(const aviso of ['Faltan 30 días','Faltan 15 días','Faltan 6 días','Vence hoy','Vencido'])assert.ok(prestador.includes(aviso))
  assert.doesNotMatch(prestador,/type="date"/)
})

test('Gestión · ordena por pendientes, permite filtrar y no precarga evidencia ni controles de aprobación',async()=>{
  const lista=await vista({role:'admin',simulation:false,people:[
    {...cuenta,id:'b',name:'Sin pendientes',phone:'123',items:[]},
    {...cuenta,id:'a',name:'<script>',phone:'456',items:[{...cuenta.items[2],image:'dato-privado'}]}
  ]})
  assert.match(lista,/data-search/)
  assert.match(lista,/data-filter/)
  assert.match(lista,/Ver Selfie/)
  assert.ok(lista.indexOf('&lt;script>')<lista.indexOf('Sin pendientes'))
  assert.doesNotMatch(lista,/<script>|dato-privado|Aprobar documento|<img |data-upload/)
  assert.match(lista,/#providers/)
})

test('Verificación · comprime antes de enviar, preserva proporción y libera el bitmap',async t=>{
  await assert.rejects(prepararFoto({type:'image/svg+xml',size:200}),/JPG/)
  await assert.rejects(prepararFoto({type:'image/png',size:16*1024*1024}),/JPG/)
  const original=globalThis.document,create=globalThis.createImageBitmap
  t.after(()=>{
    if(original)globalThis.document=original
    else delete globalThis.document
    if(create)globalThis.createImageBitmap=create
    else delete globalThis.createImageBitmap
  })
  let closed=false
  globalThis.createImageBitmap=async()=>({width:3000,height:6000,close:()=>closed=true})
  const canvas={
    getContext:()=>({fillRect(){},drawImage(){}}),
    toDataURL:(type,quality)=>'data:'+type+';base64,'+(quality>.8?'x'.repeat(710000):'/9j/AA==')
  }
  globalThis.document={createElement:()=>canvas}
  assert.equal(await prepararFoto({type:'image/png',size:10000}),'data:image/jpeg;base64,/9j/AA==')
  assert.equal(canvas.width,900)
  assert.equal(canvas.height,1800)
  assert.equal(closed,true)
})

// Prueba la ruta de envío con una vista ya montada, sin archivos ni mensajes reales.
async function enviar(attrs,elements,decision){
  const listeners={},errors={},peticiones=[]
  const wait=Promise.withResolvers()
  const panel={dataset:{verificacion:'simulation'},addEventListener:(type,fn)=>listeners[type]=fn,
    querySelector:()=>null,getAttribute:()=>null,setAttribute(){},removeAttribute:()=>wait.resolve()}
  const form={dataset:attrs,elements,hasAttribute:k=>Object.hasOwn(attrs,k.slice(5)),
    querySelector:()=>errors,closest:()=>({dataset:{person:'c',document:'dni_frente',revision:'r',case:'f'}})}
  activarVerificacion({root:{querySelector:()=>panel},api:async(...args)=>peticiones.push(args)})
  listeners.submit({target:form,submitter:{value:decision},preventDefault(){},stopPropagation(){}})
  await wait.promise
  return {peticiones,error:errors.textContent}
}

test('Verificación · al presentar se identifica la revisión y el ejemplo, el cotejo y el motivo son obligatorios',async()=>{
  assert.deepEqual((await enviar({upload:''},{date:{value:'2098-03-09'}})).peticiones,
    [['/api/verificacion/presentar',{key:'dni_frente',expected:'r',caseRevision:'f',example:true,date:'2098-03-09'}]])
  const vacio=await enviar({decision:''},{checked:{checked:false}},'approved')
  assert.match(vacio.error,/cotejo/)
  assert.deepEqual(vacio.peticiones,[])
  const sinMotivo=await enviar({decision:''},{reason:{value:'   '}},'rejected')
  assert.match(sinMotivo.error,/motivo/)
  assert.deepEqual(sinMotivo.peticiones,[])
  assert.deepEqual((await enviar({decision:''},{checked:{checked:true}},'approved')).peticiones,
    [['/api/verificacion/revisar',{id:'c',key:'dni_frente',revision:'r',caseRevision:'f',decision:'approved',checked:true}]])
  assert.deepEqual((await enviar({decision:''},{reason:{value:'Falta una esquina del documento.'}},'rejected')).peticiones,
    [['/api/verificacion/revisar',{id:'c',key:'dni_frente',revision:'r',caseRevision:'f',decision:'rejected',reason:'Falta una esquina del documento.'}]])
  assert.deepEqual((await enviar({verify:'sms'},{code:{value:'00001234'}})).peticiones,
    [['/api/verificacion/contacto',{action:'verify',channel:'sms',code:'00001234'}]])
})

test('Gestión · al cotejar la selfie se abre también el frente del DNI y se exige aprobación de ambos lados',async t=>{
  const document=globalThis.document
  t.after(()=>{if(document)globalThis.document=document;else delete globalThis.document})
  globalThis.document={createElement:()=>({append(){}})}
  for(const aprobado of [true,false]){
    const listeners={},calls=[],finish=Promise.withResolvers()
    const panel={dataset:{verificacion:'simulation'},addEventListener:(k,f)=>listeners[k]=f,querySelector:()=>null,
      getAttribute:()=>null,setAttribute(){},removeAttribute:()=>finish.resolve()}
    const person={open:true,dataset:{person:'p'},querySelector:s=>s.includes('dni_frente')?
      {dataset:{document:'dni_frente',revision:'f',status:'approved'}}:{dataset:{status:aprobado?'approved':'pending'}}}
    const doc={dataset:{document:'selfie',revision:'s',status:'pending'},open:true,closest:()=>person,
      querySelector:()=>({textContent:'Selfie'})}
    let html=''
    const decision={replaceChildren(){},insertAdjacentHTML:(_,text)=>html+=text}
    const area={isConnected:true,querySelector:s=>s==='[data-review]'?decision:{}}
    const button={hasAttribute:k=>k==='data-show',closest:s=>s==='[data-document]'?doc:area}
    activarVerificacion({root:{querySelector:()=>panel},api:async(...args)=>{calls.push(args);return {example:true}}})
    listeners.click({target:{closest:()=>button}})
    await finish.promise
    assert.deepEqual(calls,[
      ['/api/verificacion/ver',{id:'p',key:'selfie',revision:'s'}],
      ['/api/verificacion/ver',{id:'p',key:'dni_frente',revision:'f'}]
    ])
    assert.equal(html.includes('Aprobar documento'),aprobado)
    assert.ok(html.includes('Confirmar rechazo'))
  }
})

