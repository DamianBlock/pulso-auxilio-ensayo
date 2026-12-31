import {test} from 'node:test'
import assert from 'node:assert/strict'
import {portadaPiloto,resumenPiloto,novedadPiloto} from '../public/app.js'
import {portadaGestion} from '../public/inicio-piloto.js'
import {accesoPiloto,pendientesPiloto,preferenciasPiloto} from '../public/acceso-piloto.js'
import {documents,statements} from '../src/documentos.mjs'
import {command,panel} from '../public/panels.js'
import {detail} from '../public/detail.js'

const cliente={id:'c',role:'driver',name:'Cliente'}
const prestador={id:'p',role:'provider',name:'Prestador'}
const servicio={id:'a',status:'open',quote_count:0,quoted:0,vehicle_type:'moto',service:'maintenance',vehicle:'Honda'}
const base={pilot:true,demo:false,services:{maintenance:'Service'},zones:[{id:'v',name:'Tafí Viejo',active:1,lat:-26.7,lon:-65.2}],
  vehicle_types:{moto:'Moto'},transports:{moto:'Moto'},settings:{cash_enabled:1,transfer_enabled:1}}
const vista={status:s=>s,date:()=>'',esc:String,money:n=>'$'+n}
const legal={documents,statements,pending:true,version:'v1',settings_at:'2026-12-28',marketing:false}
const tarifas={registration_cents:0,monthly_cents:0,commission_enabled:true,commission_bps:1050,promo_until:''}
const checks={legal_terms:'on',legal_privacy:'on',legal_documentation:'on',legal_commercial:'on',legal_service:'on'}
const expected={version:legal.version,terms:true,privacy:true,marketing:false,documentation:true,commercial:true,service:true,settings_at:legal.settings_at}

test('acuerdos nuevos y pendientes por perfil, sin casillas premarcadas y con lectura integrada',()=>{
  for(const [tipoApp,user] of [['cliente',cliente],['conductor',prestador],['',{role:'admin',name:'Admin',id:'a'}]]){
    const state={...base,user,legal,settings:tarifas}
    const form={querySelector(){},addEventListener(){}}
    let alta
    accesoPiloto({...vista,modo:'register',tipoApp,state,dialog:(_,html)=>{alta=html},modal:{querySelector:()=>form}})
    const pendiente=pendientesPiloto(state,vista.esc,vista.money)
    assert.match(pendiente,/Salir sin aceptar/)
    for(const html of [alta,pendiente]){
      const pro=user.role==='provider'
      assert.equal((html.match(/<summary>Leer /g)||[]).length,pro?4:2)
      assert.equal((html.match(/type="checkbox"[^>]* required/g)||[]).length,pro?5:2)
      assert.doesNotMatch(html,/<input[^>]* checked/)
      assert.match(html,/name="legal_marketing" autocomplete="off">/)
      assert.match(html,/Leer Términos y Condiciones/)
      assert.match(html,/Leer Política de Privacidad/)
      assert.equal(html.includes('name="legal_documentation"'),pro)
      assert.equal(html.includes('Comisión 10,5 %'),pro)
    }
    const cambios=preferenciasPiloto({...state,legal:{...legal,pending:false,marketing:true}},vista.esc)
    assert.match(cambios,/name="legal_marketing"[^>]* checked/)
    assert.doesNotMatch(cambios,/name="legal_(terms|privacy|service)"/)
  }
})

test('el alta de conductor manda booleanos, versión vista y tarifas con o sin cargo',async t=>{
  const original=globalThis.FormData
  globalThis.FormData=class extends Map{constructor(form){super(Object.entries(form.valores))}}
  t.after(()=>{globalThis.FormData=original})
  for(const monthly_cents of [0,12500]){
    const state={...base,legal,settings:{...tarifas,monthly_cents}}
    let enviar
    const recibido=Promise.withResolvers()
    const form={valores:{name:'Prueba',...checks},querySelector(){},addEventListener(tipo,fn){if(tipo==='submit')enviar=fn},reset(){}}
    const modal={querySelector:()=>form,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}}
    accesoPiloto({...vista,modo:'register',tipoApp:'conductor',state,modal,dialog(){},signedIn(){},
      api:async(path,body)=>{recibido.resolve([path,body]);return {user:prestador}}})
    enviar({preventDefault(){},stopPropagation(){}})
    assert.deepEqual(await recibido.promise,['/api/register',{role:'provider',name:'Prueba',legal:expected,
      ...(monthly_cents?{terms_at:legal.settings_at}:{})}])
  }
})

test('las portadas privadas separan acceso, invitación, instalación y administración',()=>{
  const sitio=portadaPiloto('')
  assert.match(sitio,/href="\/cliente\/"[\s\S]*href="\/conductor\/"/)
  assert.doesNotMatch(sitio,/administración|Ingresar al panel|data-act="register"|\/gestion/i)
  assert.match(sitio,/service en moto/i)
  assert.match(portadaGestion(),/Ingresar al panel/)
  assert.doesNotMatch(portadaGestion(),/data-act="register"|Instalar /)
  assert.match(portadaGestion(true),/Activar mi cuenta de administración/)
  let acceso
  accesoPiloto({...vista,modo:'login',tipoApp:'',state:base,dialog:(_,html)=>{acceso=html},
    modal:{querySelector:()=>({querySelector(){},addEventListener(){}})}})
  assert.match(acceso,/Olvidé mi contraseña/)
  assert.doesNotMatch(acceso,/data-act="register"|invitación/)
  for(const tipo of ['cliente','conductor']){
    const html=portadaPiloto(tipo)
    assert.match(html,/data-act="login"/)
    assert.match(html,new RegExp('data-act="register" data-join="'+(tipo==='cliente'?0:1)+'"'))
    assert.doesNotMatch(html,/administración<|data-act="demo"|data-as=|Perfiles|Simular pedido/)
  }
})

test('la ficha privada usa documentos de prueba y activa la disponibilidad al habilitarla',async()=>{
  const c={...vista,state:{...base,user:prestador},tab:'profile'}
  const html=await panel(c)
  assert.match(html,/name="available" value="1" checked/)
  assert.doesNotMatch(html,/name="doc_dni"|type="file"|data-act="invitar"/)
  const form=new FormData()
  for(const [k,v] of Object.entries({zone_id:'v',transport:'moto',vehicle_types:'moto',services:'maintenance',
    available:'1',radius_km:'10',schedule:'Lunes'}))form.set(k,v)
  for(const k of ['dni','licencia','cedula','seguro']){
    assert.ok(html.includes('name="example_'+k+'"'))
    form.set('example_'+k,'1')
  }
  const [ruta,body]=command(c,'profile','',form)
  assert.equal(ruta,'/api/profile')
  assert.equal(body.transport,'moto')
  assert.equal(body.available,1)
  assert.deepEqual(body.documents,{example:true})
  form.delete('example_seguro')
  assert.throws(()=>command(c,'profile','',form),/cuatro documentos/)
})

test('la aceptación del piloto muestra el pago como simulado',()=>{
  const html=detail({...vista,state:{...base,user:cliente}},{job:servicio,events:[],messages:[],incidents:[],
    quotes:[{id:'q',vehicle_type:'moto',provider_name:'Taller',eta_min:20,transport:'moto',travel:0,labor:100,total:100}]})
  assert.match(html,/Medio de pago simulado/)
  assert.match(html,/No transfieras dinero/)
  assert.match(html,/Simular por \$100/)
  assert.doesNotMatch(html,/Pago directo|data-act="demo"/)
})

test('los avisos comparan solo la vista y el usuario actuales sin revelar datos privados',()=>{
  const lista=jobs=>resumenPiloto(prestador,'jobs',jobs,undefined,{approved:1})
  const abierta=lista([servicio])
  assert.match(novedadPiloto(lista([]),abierta),/nuevo pedido/)
  assert.equal(novedadPiloto(undefined,abierta),'')
  assert.equal(novedadPiloto(abierta,abierta),'')
  assert.equal(novedadPiloto({...abierta,usuario:'otra'},abierta),'')
  assert.equal(novedadPiloto({...abierta,vista:'otra'},abierta),'')
  assert.match(novedadPiloto(abierta,lista([{...servicio,status:'accepted'}])),/eligió tu presupuesto/)
  const pedido=(n,messages=[])=>resumenPiloto(cliente,'job',[],{job:{...servicio,quote_count:n,address:'privado'},messages})
  assert.match(novedadPiloto(pedido(0),pedido(1)),/nuevo presupuesto/)
  assert.equal(novedadPiloto(pedido(1),pedido(1,[{id:'m',actor_id:'c'}])),'')
  const chat=pedido(1,[{id:'m',actor_id:'p',body:'privado'}])
  assert.match(novedadPiloto(pedido(1),chat),/mensaje/)
  assert.ok(!JSON.stringify([chat,...chat.pedidos]).includes('privado'))
})

test('el navegador de Conductor espera la cuenta y avisa sin interrumpir ediciones',async t=>{
  const location={pathname:'/conductor/',hash:''}
  let user=null,jobs=[],intervalo,actualizar,borrador=false,pendiente=false,promo=false
  const llamadas=[]
  const cambios=[]
  const fetch=async(path,opts)=>{
    llamadas.push([path,opts.headers['X-DaleGo-App']])
    if(opts.method==='POST'){
      const body=JSON.parse(opts.body)
      cambios.push([path,body])
      if(path==='/api/pilot/consent')pendiente=false
      promo=body.marketing
    }
    return Response.json(path==='/api/state'?{...base,user,settings:tarifas,legal:{...legal,pending:pendiente,marketing:promo}}:path==='/api/jobs'?{jobs}:{})
  }
  const dibujado=Promise.withResolvers()
  const main={querySelector:s=>s.includes('data-dirty')&&borrador||s==='#pilot-consent'&&main.html?.includes('id="pilot-consent"')?{}:null,
    set innerHTML(v){this.html=v;dibujado.resolve()}}
  const head={},toast={classList:{add(){},remove(){}}}
  const modal={open:false,addEventListener(){},close(){}}
  const nodes={'#main':main,'#head':head,'#toast':toast,'#modal':modal}
  const eventos={}
  const on=(name,fn)=>{eventos[name]=fn}
  const document={querySelector:s=>nodes[s],addEventListener:on,body:{append(){}}}
  const window={addEventListener:on,scrollTo(){},location,navigator:{}}
  const originalTimeout=globalThis.setTimeout
  const FormData=class extends Map{constructor(form){super(Object.entries(form.valores))}}
  for(const [key,value] of Object.entries({document,window,location,fetch,FormData,setInterval:(fn,ms)=>{actualizar=fn;intervalo=ms},
    setTimeout:(fn,ms,...args)=>ms===4600?undefined:originalTimeout(fn,ms,...args)})){
    const previo=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
    t.after(()=>previo?Object.defineProperty(globalThis,key,previo):delete globalThis[key])
  }
  await import('../public/app.js?piloto-conductor')
  await dibujado.promise
  assert.deepEqual(llamadas,[['/api/state','conductor']])
  assert.match(main.html,/Registrarme/)
  assert.match(head.innerHTML,/DaleGo Piloto/)
  assert.doesNotMatch(head.innerHTML,/Mis pedidos|Pedir auxilio|Perfiles/)
  assert.equal(intervalo,6000)
  user=prestador
  pendiente=true
  location.hash='#job/privado'
  eventos.hashchange()
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(main.html,/Aceptar y continuar/)
  assert.doesNotMatch(head.innerHTML,/Mis pedidos|Mi ficha|Avisos|data-act="account"/)
  location.hash='#jobs'
  eventos.hashchange()
  await new Promise(resolve=>setImmediate(resolve))
  await actualizar()
  assert.ok(llamadas.every(([path])=>path==='/api/state'))
  const enviar=async(id,valores)=>{
    const dataset={user:user.id,version:legal.version,settings:legal.settings_at}
    eventos.submit({target:{id,dataset,valores,hasAttribute:()=>false},preventDefault(){}})
    await new Promise(resolve=>setImmediate(resolve))
  }
  await enviar('pilot-consent',{...checks,legal_marketing:'on'})
  assert.deepEqual(cambios,[['/api/pilot/consent',{...expected,marketing:true,expected_user_id:user.id}]])
  assert.match(main.html,/Completá tu ficha/)
  await enviar('pilot-marketing',{})
  assert.deepEqual(cambios[1],['/api/pilot/marketing',{version:legal.version,marketing:false,expected_user_id:user.id}])
  assert.equal(promo,false)
  const previo=main.html
  borrador=true
  jobs=[servicio]
  await actualizar()
  assert.equal(main.html,previo)
  assert.match(toast.textContent,/nuevo pedido/)
  assert.ok(llamadas.every(([path,rol])=>rol==='conductor'&&path!=='/api/demo'))
  const duranteEdicion=llamadas.length
  eventos.focusout()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(llamadas.length,duranteEdicion)
  borrador=false
  eventos.focusout()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(llamadas.slice(duranteEdicion).map(([ruta])=>ruta),['/api/state','/api/jobs'])
  eventos.toggle()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(llamadas.length,duranteEdicion+2)
  document.hidden=true
  const total=llamadas.length
  await actualizar()
  assert.equal(llamadas.length,total)
})

test('Conductor vuelve a leer una sola vez si hay señales durante una lectura o una acción lenta',async t=>{
  const location={pathname:'/conductor/',hash:'#jobs',protocol:'https:',host:'piloto.invalid'}
  const eventos={},on=(nombre,funcion)=>{eventos[nombre]=funcion}
  const turno=()=>new Promise(resolve=>setImmediate(resolve))
  const main={querySelector:()=>null},modal={open:false,addEventListener:on,close(){}}
  const nodes={'#main':main,'#head':{},'#modal':modal,'#toast':{classList:{add(){},remove(){}}}}
  const document={querySelector:s=>nodes[s],addEventListener:on,body:{append(){}}}
  const window={location,addEventListener:on,navigator:{}}
  const profile={approved:1,available:1,zone_id:'v',transport:'moto',radius_km:10}
  let canal,agrupada,lecturas=0,bloqueo
  class WebSocket{
    constructor(){canal=this;this.readyState=1}
    close(){this.readyState=3}
  }
  const fetch=async path=>{
    if(path==='/api/state')return Response.json({...base,user:prestador,profile,settings:tarifas,legal:{...legal,pending:false}})
    assert.equal(path,'/api/jobs')
    const respuesta=Response.json({jobs:[{...servicio,description:'Cambio '+(++lecturas),created_at:'2026-12-30T00:00:00Z'}]})
    if(bloqueo)await bloqueo.promise
    return respuesta
  }
  const setTimeout=(fn,ms)=>{if(ms===200)agrupada=fn}
  for(const [key,value] of Object.entries({document,window,location,fetch,WebSocket,setTimeout,setInterval:()=>{}})){
    const previo=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
    t.after(()=>previo?Object.defineProperty(globalThis,key,previo):delete globalThis[key])
  }
  await import('../public/app.js?piloto-senales')
  await turno()
  assert.match(main.innerHTML,/Cambio 1/)
  function senal(){
    canal.onmessage({data:'refresh'})
    const cb=agrupada
    agrupada=undefined
    cb()
  }
  for(const manual of [false,true]){
    const inicio=lecturas
    bloqueo=Promise.withResolvers()
    if(manual)eventos.click({target:{closest:()=>({dataset:{act:'refresh'},matches:()=>false})}})
    else senal()
    await turno()
    senal()
    senal()
    assert.equal(lecturas,inicio+1)
    bloqueo.resolve()
    bloqueo=null
    await turno()
    assert.equal(lecturas,inicio+2)
    assert.ok(main.innerHTML.includes('Cambio '+lecturas))
  }
})
