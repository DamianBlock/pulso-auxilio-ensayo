import {test} from 'node:test'
import assert from 'node:assert/strict'
import {portadaPiloto,resumenPiloto,novedadPiloto} from '../public/app.js'
import {command,panel} from '../public/panels.js'
import {detail} from '../public/detail.js'

const cliente={id:'c',role:'driver',name:'Cliente'}
const prestador={id:'p',role:'provider',name:'Prestador'}
const servicio={id:'a',status:'open',quote_count:0,quoted:0,vehicle_type:'moto',service:'maintenance',vehicle:'Honda'}
const base={pilot:true,demo:false,services:{maintenance:'Service'},zones:[{id:'v',name:'Tafí Viejo',active:1,lat:-26.7,lon:-65.2}],
  vehicle_types:{moto:'Moto'},transports:{moto:'Moto'},settings:{cash_enabled:1,transfer_enabled:1}}
const vista={status:s=>s,date:()=>'',esc:String,money:n=>'$'+n}

test('las portadas privadas separan acceso, invitación, instalación y administración',()=>{
  const sitio=portadaPiloto('')
  assert.match(sitio,/href="\/cliente\/"[\s\S]*href="\/conductor\/"/)
  assert.match(sitio,/Ingresar al panel/)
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
  let user=null,jobs=[],intervalo,actualizar,borrador=false
  const llamadas=[]
  const fetch=async(path,opts)=>{
    llamadas.push([path,opts.headers['X-DaleGo-App']])
    return Response.json(path==='/api/state'?{...base,user}:path==='/api/jobs'?{jobs}:{})
  }
  const dibujado=Promise.withResolvers()
  const main={querySelector:s=>s.includes('data-dirty')&&borrador?{}:null,
    set innerHTML(v){this.html=v;dibujado.resolve()}}
  const head={},toast={classList:{add(){},remove(){}}}
  const modal={open:false,addEventListener(){},close(){}}
  const nodes={'#main':main,'#head':head,'#toast':toast,'#modal':modal}
  const eventos={}
  const on=(name,fn)=>{eventos[name]=fn}
  const document={querySelector:s=>nodes[s],addEventListener:on,body:{append(){}}}
  const window={addEventListener:on,scrollTo(){},location,navigator:{}}
  const originalTimeout=globalThis.setTimeout
  for(const [key,value] of Object.entries({document,window,location,fetch,setInterval:(fn,ms)=>{actualizar=fn;intervalo=ms},
    setTimeout:(fn,ms,...args)=>ms===4600?undefined:originalTimeout(fn,ms,...args)})){
    const previo=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
    t.after(()=>previo?Object.defineProperty(globalThis,key,previo):delete globalThis[key])
  }
  await import('../public/app.js?piloto-conductor')
  await dibujado.promise
  assert.deepEqual(llamadas,[['/api/state','conductor']])
  assert.match(main.html,/Tengo una invitación/)
  assert.match(head.innerHTML,/DaleGo Piloto/)
  assert.doesNotMatch(head.innerHTML,/Mis pedidos|Pedir auxilio|Perfiles/)
  assert.equal(intervalo,6000)
  user=prestador
  location.hash='#jobs'
  eventos.hashchange()
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(main.html,/Completá tu ficha/)
  const previo=main.html
  borrador=true
  jobs=[servicio]
  await actualizar()
  assert.equal(main.html,previo)
  assert.match(toast.textContent,/nuevo pedido/)
  assert.ok(llamadas.every(([path,rol])=>rol==='conductor'&&path!=='/api/demo'))
  document.hidden=true
  const total=llamadas.length
  await actualizar()
  assert.equal(llamadas.length,total)
})
