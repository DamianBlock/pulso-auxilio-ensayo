import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start} from '../src/server.mjs'
import {SERVICES} from '../src/util.mjs'
import {inProcess} from './support/http.mjs'
import {portadaPiloto,inicioCliente,motivoRapido,cabeceraPedido} from '../public/inicio-piloto.js'

test('cada portada anuncia su perfil y carga únicamente la escena correspondiente',()=>{
  for(const [perfil,foto] of [['','grua'],['cliente','mecanica'],['conductor','moto']]){
    const page=portadaPiloto(perfil)
    assert.equal(page.match(/<img /g)?.length,1)
    assert.ok(page.includes('/'+foto+'-v1.webp'))
    assert.match(page,/ilustrativas generadas con IA/)
  }
  assert.match(cabeceraPedido('maintenance','Service'),/moto-v1.webp/)
  assert.match(cabeceraPedido('tow','Grúa'),/grua-v1.webp/)
  assert.doesNotMatch(cabeceraPedido('tire','Gomería'),/img/)
})

test('cuatro problemas frecuentes, catálogo completo y prioridad para el pedido en curso',()=>{
  const inicio=jobs=>inicioCliente({state:{services:SERVICES},esc:String},{name:'Tafí Viejo'},jobs,'pedido-actual','todos-los-servicios','consulta-precios')
  const html=inicio([])
  assert.equal(html.match(/data-act="atajo"/g)?.length,4)
  for(const [key,motivo] of Object.entries({battery:'No arranca',tire:'Pinché una rueda',tow:'Necesito una grúa',fuel:'Sin combustible'})){
    assert.ok(html.includes('data-rapido="'+key+'" href="#request/'+key+'"'))
    assert.equal(motivoRapido(key),motivo)
  }
  assert.equal(motivoRapido('constructor'),'')
  assert.match(html,/#request\/maintenance/)
  assert.match(html,/Ver los 12 servicios[\s\S]+todos-los-servicios[\s\S]+consulta-precios/)
  assert.doesNotMatch(html,/pedido-actual/)
  const activo=inicio([{}])
  assert.match(activo,/Tu pedido en curso[\s\S]+pedido-actual[\s\S]+¿Qué te pasó\?/)
  assert.doesNotMatch(activo,/<img /)
})

test('el piloto sirve imágenes WebP livianas y mantiene privadas las cuentas',async t=>{
  const publicOrigin='https://piloto.invalid'
  const app=await start({pilot:true,publicOrigin,filename:':memory:',url:'',listen:false,mail:null})
  t.after(()=>app.close())
  const get=path=>inProcess(app.server,new URL(path,'http://127.0.0.1'),{
    method:'GET',headers:{Host:'piloto.invalid',Origin:publicOrigin},signal:AbortSignal.timeout(10000)
  })
  for(const path of ['/','/cliente/','/conductor/']){
    const res=await get(path)
    assert.equal(res.status,200)
    assert.match(await res.text(),/href="\/piloto.css"[\s\S]+<body class="piloto">/)
  }
  for(const path of ['/piloto.css','/inicio-piloto.js']){
    const res=await get(path)
    assert.equal(res.status,200)
    assert.match(res.headers.get('cache-control'),/no-store/)
  }
  for(const tipo of ['grua','mecanica','moto']){
    const res=await get('/'+tipo+'-v1.webp')
    assert.equal(res.status,200)
    assert.equal(res.headers.get('content-type'),'image/webp')
    assert.match(res.headers.get('cache-control'),/immutable/)
    const raw=Buffer.from(await res.arrayBuffer())
    assert.equal(raw.toString('ascii',8,12),'WEBP')
    assert.ok(raw.length<160000)
  }
  assert.equal((await get('/api/account')).status,401)
})

test('desde el inicio se precarga el motivo y solo se enciende y apaga el GPS al tocarlo',async t=>{
  const state={pilot:true,user:{id:'test',role:'driver',name:'Prueba'},services:SERVICES,
    zones:[{id:'prueba',active:1,name:'Tafí Viejo',lat:-26.7,lon:-65.2,radius_km:10}],
    vehicle_types:{car:'Auto',moto:'Moto'},settings:{},exemptions:[],legal:{pending:false}}
  const handlers={},location={hash:'#home',pathname:'/cliente/'}
  const on=(type,fn)=>{(handlers[type]??=[]).push(fn)}
  const emit=(type,target)=>handlers[type].forEach(fn=>fn({target}))
  const click=(act,rapido)=>{
    const target={dataset:{act,rapido},closest:()=>target,matches:()=>false}
    emit('click',target)
  }
  const block=()=>({querySelector:()=>null,querySelectorAll:()=>[],innerHTML:''})
  const main=block(),gps={focus(){},click:()=>click('gps'),setAttribute(){}},label={},status={}
  const fields={'[data-act="gps"]':gps,'[data-gps-rapido]':label,'#geoStatus':status}
  const form={id:'request',dataset:{},elements:{vehicle_type:{value:''},zone_id:{value:'prueba'},
    address:{value:''},description:{value:''}},querySelector:key=>fields[key]||null,addEventListener(){}}
  const nodes={'#head':block(),'#main':main,'#request':form,'#ubicacion':{scrollIntoView(){}},
    '#modal':{...block(),addEventListener(){},close(){}},...fields}
  const watches=[],cleared=[]
  const geolocation={watchPosition(){return watches.push(1)},clearWatch(id){cleared.push(id)}}
  const document={querySelector:key=>nodes[key],addEventListener:on}
  const window={addEventListener:on,scrollTo(){},matchMedia:()=>({matches:false})}
  const fetch=async path=>Response.json(path==='/api/state'?state:{jobs:[]})
  for(const [key,value] of Object.entries({document,window,location,fetch,navigator:{geolocation},setInterval:()=>{}})){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>{if(saved)Object.defineProperty(globalThis,key,saved);else delete globalThis[key]})
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  const settle=()=>new Promise(resolve=>setImmediate(resolve))
  await import('../public/app.js?prueba-atajo-piloto')
  await settle()
  assert.match(main.innerHTML,/data-rapido="battery"/)
  click('atajo','battery')
  location.hash='#request/battery'
  emit('hashchange')
  await settle()
  assert.match(main.innerHTML,/data-act="gps-inicio"/)
  assert.match(main.innerHTML,/>No arranca<\/textarea>/)
  assert.equal(watches.length,0)
  click('gps-inicio')
  await settle()
  assert.equal(watches.length,1)
  assert.equal(label.textContent,'Detener GPS')
  click('gps-inicio')
  await settle()
  assert.deepEqual(cleared,[1])
  assert.equal(label.textContent,'Usar mi GPS')
})
