import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bloquePortada,conectarConsultas,informeConsultas,conectarInforme} from '../public/consultas.js'
import {SERVICES,VEHICLE_TYPES} from '../src/util.mjs'

const esc=v=>String(v).replaceAll('<','&lt;').replaceAll('>','&gt;')
const ctx={
  state:{services:SERVICES,vehicle_types:VEHICLE_TYPES},
  esc,date:String,money:n=>'$ '+BigInt(n)/100n
}
const cotizacion={ok:true,low:600000,high:800000}
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/

function nodo(hijos={}){
  const acciones={}
  return {
    isConnected:true,dataset:{},hijos,focus(){},
    querySelector:key=>hijos[key],
    setAttribute(key,value){this[key]=value},
    addEventListener:(key,fn)=>{acciones[key]=fn},
    emitir:key=>acciones[key]({preventDefault(){},stopPropagation(){}}),
    replaceChildren(){this.innerHTML=''}
  }
}

function estimador(enviar=async()=>cotizacion){
  const eventos=[],ingresos=[]
  const toggle=nodo({span:{}})
  const panel=nodo()
  Object.defineProperty(panel,'innerHTML',{
    set(html){
      this.html=html
      this.hijos['[data-dg-aviso]']=html.includes('data-dg-aviso')?nodo():null
    },
    get(){return this.html}
  })
  const submit=nodo(),tramo=nodo()
  const form=nodo({'[type="submit"]':submit,'[data-dg-tramo]':tramo,'[data-dg-ayuda]':nodo(),'[data-dg-resultado]':panel})
  form.hidden=true
  form.elements={service:{value:'tow',focus(){}},vehicle_type:{value:'moto'},km:{value:'3'}}
  const main=nodo({
    '#dg-consulta':form,'[data-dg-abrir]':toggle,
    '.invite [data-act="join"]':{click:()=>ingresos.push('join')}
  })
  conectarConsultas({...ctx,api:async(path,evento)=>{
    assert.equal(path,'/api/consultas')
    eventos.push(evento)
    return enviar(evento)
  }},main)
  return {toggle,form,panel,submit,tramo,eventos,ingresos}
}

test('la portada avisa cómo se mide antes del clic y no muestra un precio ni publicidad inicial',()=>{
  const portada=bloquePortada(ctx)
  assert.ok(portada.indexOf('sesión anónima')>=0&&portada.indexOf('sesión anónima')<portada.indexOf('Consultar precios'))
  assert.match(portada,/sin enviar un pedido/)
  assert.match(portada,/aria-expanded="false"/)
  assert.doesNotMatch(portada,/Publicidad|\$|https?:\/\//)
  for(const key of [...Object.keys(SERVICES),...Object.keys(VEHICLE_TYPES)])assert.ok(portada.includes('value="'+key+'"'))
  const para=role=>bloquePortada({...ctx,state:{...ctx.state,user:{role,name:'Reservado'}}})
  assert.match(para('driver'),/Administración puede ver tu nombre/)
  assert.doesNotMatch(para('driver'),/Reservado/)
  assert.equal(para('admin'),'')
  assert.equal(para('provider'),'')
})

test('se mide el clic al abrir, se espera la sesión y aparece un solo aviso por cálculo',async()=>{
  const inicio=Promise.withResolvers()
  const {toggle,form,panel,submit,tramo,eventos,ingresos}=estimador(e=>e.event==='open'?inicio.promise:cotizacion)
  assert.deepEqual(eventos,[])
  toggle.emitir('click')
  assert.equal(toggle['aria-expanded'],'true')
  assert.equal(form.dataset.dirty,'1')
  const primero=form.emitir('submit')
  await form.emitir('submit')
  assert.deepEqual(eventos.map(e=>e.event),['open'])
  assert.equal(submit.disabled,true)
  inicio.resolve()
  await primero
  assert.equal(submit.disabled,false)
  assert.deepEqual(eventos[1],{event:'estimate',event_id:eventos[1].event_id,service:'tow',vehicle_type:'moto',km:3})
  assert.match(panel.innerHTML,/\$ 6000 a \$ 8000/)
  assert.match(panel.innerHTML,/Estimación de prueba/)
  assert.match(panel.innerHTML,/href="#request\/tow" data-service="tow" data-vehicle-type="moto"/)
  assert.equal(panel.innerHTML.match(/Publicidad ·/g).length,1)
  const aviso=panel.querySelector('[data-dg-aviso]')
  await aviso.emitir('click')
  await aviso.emitir('click')
  assert.equal(ingresos.length,2)
  assert.equal(eventos.length,3)
  assert.equal(eventos[2].estimate_id,eventos[1].event_id)
  form.elements.service.value='battery'
  form.emitir('change')
  assert.equal(panel.innerHTML,'')
  assert.ok(form.elements.km.disabled&&tramo.hidden)
  await form.emitir('submit')
  assert.ok(!('km' in eventos[3]))
  assert.match(panel.innerHTML,/#request\/battery/)
  assert.equal(panel.innerHTML.match(/Publicidad ·/g).length,1)
  await panel.querySelector('[data-dg-aviso]').emitir('click')
  assert.deepEqual(eventos.map(e=>e.event),['open','estimate','ad','estimate','ad'])
  assert.equal(eventos[4].estimate_id,eventos[3].event_id)
  assert.equal(new Set(eventos.map(e=>e.event_id)).size,eventos.length)
  for(const e of eventos)assert.match(e.event_id,uuid)
  toggle.emitir('click')
  assert.equal(form.dataset.dirty,undefined)
  assert.equal(panel.innerHTML,'')
  assert.equal(eventos.length,5)
})

test('los km inválidos no generan consultas y reintentar una respuesta perdida mantiene el mismo evento',async()=>{
  let fallar=true
  const {toggle,form,panel,eventos}=estimador(async e=>{
    if(e.event==='open'||fallar)throw Error('sin red')
    return cotizacion
  })
  toggle.emitir('click')
  for(const valor of ['','0','1.5','501']){
    form.elements.km.value=valor
    await form.emitir('submit')
    assert.match(panel.textContent,/kilómetros enteros/)
  }
  assert.equal(eventos.length,1)
  form.elements.km.value='500'
  await form.emitir('submit')
  assert.match(panel.textContent,/Volvé a intentar/)
  fallar=false
  await form.emitir('submit')
  assert.deepEqual(eventos[1],eventos[2])
  assert.match(panel.innerHTML,/500 km/)
})

test('se descarta una respuesta tardía si cambió la selección',async()=>{
  const enviado=Promise.withResolvers(),respuesta=Promise.withResolvers()
  const {toggle,form,panel}=estimador(e=>{
    if(e.event==='estimate'){enviado.resolve();return respuesta.promise}
    return {ok:true}
  })
  toggle.emitir('click')
  const tarea=form.emitir('submit')
  await enviado.promise
  form.elements.km.value='20'
  form.emitir('input')
  respuesta.resolve(cotizacion)
  await tarea
  assert.equal(panel.innerHTML,'')
})

test('la vista móvil sin randomUUID también genera identificadores válidos',async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(crypto,'randomUUID')
  Object.defineProperty(crypto,'randomUUID',{value:undefined,configurable:true})
  try{
    const {toggle,form,eventos}=estimador()
    toggle.emitir('click')
    await form.emitir('submit')
    assert.equal(eventos.length,2)
    for(const evento of eventos)assert.match(evento.event_id,uuid)
    assert.notEqual(eventos[0].event_id,eventos[1].event_id)
  }finally{
    if(descriptor)Object.defineProperty(crypto,'randomUUID',descriptor)
    else delete crypto.randomUUID
  }
})

test('solo administración ve nombres escapados, sesiones y totales con el período correcto',async()=>{
  const datos={
    totals:{opens:4,estimates:2,ads:1,accounts:1,visitors:0},
    from:'2026-10-01',until:'2026-10-31',trial:false,
    services:[{service:'tow',estimates:2,ads:1}],
    people:[
      {kind:'account',name:'<Cliente>',opens:3,estimates:2,ads:1,last_service:'tow',last_vehicle_type:'moto',last_estimate_at:'2026-10-20',email:'privado@example.org'},
      {kind:'visitor',name:'Visita 1',opens:1,estimates:0,ads:0}
    ]
  }
  let lecturas=0
  const informe=role=>informeConsultas({...ctx,state:{...ctx.state,user:{role}},api:async(path,body)=>{
    lecturas++
    assert.equal(path,'/api/admin/consultas')
    assert.equal(body,undefined)
    return datos
  }})
  for(const role of ['driver','provider',undefined])await assert.rejects(informe(role),/Solo para administración/)
  assert.equal(lecturas,0)
  const html=await informe('admin')
  assert.match(html,/Últimos 30 días/)
  assert.match(html,/&lt;Cliente&gt;/)
  assert.doesNotMatch(html,/<Cliente>|privado@example.org|undefined/)
  assert.match(html,/Visita 1/)
  assert.match(html,/Sesión anónima/)
  assert.match(html,/2026-10-20/)
  assert.match(html,/Sin consultas/)
  assert.match(html,/Aperturas<\/dt><dd>4/)
  assert.match(html,/Consultas<\/dt><dd>2/)
  assert.match(html,/Clics en el anuncio<\/dt><dd>1/)
  datos.trial=true
  datos.services=[]
  datos.people=[]
  datos.totals={opens:0,estimates:0,ads:0,accounts:0,visitors:0}
  const demo=await informe('admin')
  assert.match(demo,/este navegador · Hasta una hora/)
  assert.match(demo,/Todavía no hubo actividad/)
  assert.doesNotMatch(demo,/Últimos 30 días/)
})

const ejemplo={
  trial:true,totals:{opens:1,estimates:1,ads:0,accounts:1,visitors:0},
  services:[{service:'tow',estimates:1,ads:0}],
  people:[{kind:'account',name:'Cuenta reservada',opens:1,estimates:1,ads:0}]
}
async function accesoDemo(responder,trial=true){
  const peticiones=[]
  const c={...ctx,state:{...ctx.state,user:{role:'admin'},demo:true,trial},
    api(path,body){peticiones.push({path,body});return responder(body)}}
  const html=await informeConsultas(c)
  assert.match(html,/type="password"/)
  assert.match(html,/autocomplete="off"/)
  assert.doesNotMatch(html,/Cuenta reservada|data-dg-bloquear|<table/)
  assert.deepEqual(peticiones,[])
  const campo=nodo(),boton=nodo(),estado=nodo(),cerrar=nodo()
  const form=nodo({'[type="password"]':campo,'[type="submit"]':boton,'[data-dg-estado]':estado})
  const panel=nodo({'[data-dg-bloquear]':cerrar})
  const main=nodo({'[data-dg-acceso]':form,'[data-dg-informe]':panel})
  const win=new EventTarget()
  let alarma
  win.setTimeout=(callback,ms)=>alarma={callback,ms}
  win.clearTimeout=()=>{alarma=null}
  const doc=Object.assign(new EventTarget(),{defaultView:win,hidden:false})
  main.ownerDocument=doc
  conectarInforme(c,main)
  const abrir=()=>{campo.value='secreto de prueba';return form.emitir('submit')}
  return {abrir,peticiones,form,panel,campo,estado,cerrar,doc,win,alarma:()=>alarma}
}

test('en demo la clave se manda por POST una vez y un 403 mantiene el informe bloqueado',async()=>{
  const {abrir,peticiones,form,panel,campo,estado,alarma}=await accesoDemo(async()=>{
    throw Object.assign(Error('contenido confidencial'),{status:403})
  },false)
  const intento=abrir()
  assert.equal(campo.value,'')
  await intento
  assert.deepEqual(peticiones,[{path:'/api/admin/consultas',body:{clave:'secreto de prueba'}}])
  assert.match(estado.textContent,/Acceso denegado/)
  assert.doesNotMatch(estado.textContent,/confidencial|secreto/)
  assert.equal(panel.innerHTML,'')
  assert.equal(form.hidden,false)
  assert.equal(alarma(),null)
})

test('el informe privado se limpia al bloquear, ocultar la página, salir o cumplir cinco minutos',async()=>{
  const {abrir,peticiones,form,panel,campo,cerrar,doc,win,alarma}=await accesoDemo(async()=>ejemplo)
  for(const accion of ['botón','reloj','ocultar','pagehide','hashchange']){
    await abrir()
    assert.equal(campo.value,'')
    assert.equal(form.hidden,true)
    assert.match(panel.innerHTML,/Cuenta reservada/)
    assert.match(panel.innerHTML,/Bloquear informe/)
    assert.doesNotMatch(panel.innerHTML,/secreto de prueba/)
    assert.equal(alarma().ms,300000)
    if(accion==='botón')cerrar.emitir('click')
    else if(accion==='reloj')alarma().callback()
    else if(accion==='ocultar'){
      doc.hidden=true
      doc.dispatchEvent(new Event('visibilitychange'))
      doc.hidden=false
      doc.dispatchEvent(new Event('visibilitychange'))
    }else win.dispatchEvent(new Event(accion))
    assert.equal(panel.innerHTML,'')
    assert.equal(form.hidden,false)
    assert.equal(alarma(),null)
  }
  assert.equal(peticiones.length,5)
})

test('una verificación tardía no reabre el informe tras ocultar la pestaña',async()=>{
  const solicitud=Promise.withResolvers()
  const {abrir,form,panel,doc}=await accesoDemo(()=>solicitud.promise)
  const intento=abrir()
  doc.hidden=true
  doc.dispatchEvent(new Event('visibilitychange'))
  doc.hidden=false
  solicitud.resolve(ejemplo)
  await intento
  assert.equal(panel.innerHTML,'')
  assert.equal(form.hidden,false)
})
