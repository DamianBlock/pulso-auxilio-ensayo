import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {opcionesApps,barraInstalacion,iniciarInstalacion,conectarInstalacion} from '../public/instalar.js'

function objetivo(props={}){
  const eventos=new Map()
  return {...props,
    addEventListener(tipo,fn){
      if(!eventos.has(tipo))eventos.set(tipo,[])
      eventos.get(tipo).push(fn)
    },
    emitir(tipo,e){return Promise.all((eventos.get(tipo)||[]).map(fn=>fn(e)))}
  }
}
function ventana(tipo='cliente',modo='web'){
  const win=objetivo({location:{pathname:tipo==='gestion'?'/admin':'/'+tipo+'/'},
    navigator:{standalone:modo==='ios'},matchMedia:()=>({matches:modo==='instalada'})})
  iniciarInstalacion(win)
  iniciarInstalacion(win)
  return win
}
function vista(tipo='cliente'){
  const boton=objetivo({isConnected:true,hidden:true,dataset:{}})
  const opciones={},estado={}
  const hijos={'.dg-instalar-opciones':opciones,'[data-instalar]':boton,'[role="status"]':estado}
  const barra={dataset:{app:tipo},querySelector:q=>hijos[q]}
  const main={querySelector:q=>q==='.dg-instalar'?barra:null}
  conectarInstalacion(main)
  conectarInstalacion(main)
  return {boton,opciones,estado}
}

test('los dos accesos distinguen al cliente del prestador que también trabaja en moto',()=>{
  const html=opcionesApps()
  assert.equal(html.match(/<a /g).length,2)
  assert.match(html,/href="\/cliente\/"[\s\S]+Instalar Cliente[\s\S]+Pedí auxilio/)
  assert.match(html,/href="\/conductor\/"[\s\S]+Instalar Conductor[\s\S]+Ofrecé servicios, también en moto/)
  assert.equal(barraInstalacion('admin'),'')
  assert.equal(barraInstalacion('__proto__'),'')
  assert.doesNotMatch(opcionesApps(true)+html,/gestion|Gestión/)
})

test('la instalación de Gestión se ofrece con guía para PC y celular solo en su propia vista',async()=>{
  const win=ventana('gestion')
  assert.match(barraInstalacion('gestion'),/Instalar Gestión[\s\S]+Chrome o Edge[\s\S]+Android[\s\S]+iPhone[\s\S]+sesión de administración/)
  let veces=0
  const cliente=vista('cliente')
  await win.emitir('beforeinstallprompt',{preventDefault(){},prompt(){veces++;return {outcome:'accepted'}}})
  assert.equal(cliente.boton.hidden,true)
  const actual=vista('gestion')
  assert.equal(actual.boton.hidden,false)
  assert.equal(veces,0)
  await actual.boton.emitir('click')
  assert.equal(veces,1)
  await win.emitir('appinstalled')
  assert.match(actual.estado.textContent,/DaleGo Gestión/)
  assert.equal(barraInstalacion('gestion'),'')
  for(const modo of ['ios','instalada']){
    ventana('gestion',modo)
    assert.equal(barraInstalacion('gestion'),'')
  }
})

test('sin conexión se reintenta Gestión sin conservar datos privados ni interceptar la API',async()=>{
  const eventos={}
  runInNewContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),{
    self:{addEventListener:(name,fn)=>{eventos[name]=fn}},
    URL,Response,fetch:async()=>{throw Error('Sin red')}
  })
  eventos.fetch({request:{mode:'same-origin',url:'https://piloto.invalid/api/admin'},respondWith(){assert.fail()}})
  for(const ruta of ['/admin','/admin/','/gestion','/gestion/']){
    let respuesta
    eventos.fetch({request:{mode:'navigate',url:'https://piloto.invalid'+ruta+'?origen=prueba'},respondWith:res=>{respuesta=res}})
    const res=await respuesta
    assert.equal(res.status,503)
    assert.equal(res.headers.get('cache-control'),'no-store')
    const html=await res.text()
    assert.match(html,/href="\/admin"/)
    assert.doesNotMatch(html,/origen=prueba|pedidos/)
  }
})

test('abrir Gestión ofrece instalar junto al ingreso sin crear una sesión ni pedir datos del panel',async t=>{
  const location={pathname:'/admin',hash:'#overview'}
  const window=objetivo({location}),main={querySelector:()=>null},head={}
  const modal=objetivo({close(){}})
  const nodos={'#main':main,'#head':head,'#modal':modal}
  const document=objetivo({querySelector:s=>nodos[s],body:{classList:{contains:k=>k==='piloto'}}})
  const llamadas=[]
  const fetch=async(path,opciones)=>{
    llamadas.push([path,opciones.method||'GET',opciones.headers['X-DaleGo-App']])
    return Response.json({pilot:true,user:null})
  }
  for(const [clave,valor] of Object.entries({document,window,location,fetch,setInterval:()=>{}})){
    const previo=Object.getOwnPropertyDescriptor(globalThis,clave)
    t.after(()=>previo?Object.defineProperty(globalThis,clave,previo):delete globalThis[clave])
    Object.defineProperty(globalThis,clave,{configurable:true,writable:true,value:valor})
  }
  await import('../public/app.js?instalacion-gestion')
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(llamadas,[['/api/state','GET',undefined]])
  assert.match(main.innerHTML,/Ingresar al panel[\s\S]+data-app="gestion"[\s\S]+Cómo instalar Gestión/)
  assert.doesNotMatch(main.innerHTML,/data-act="register"|Invitar al piloto|Prestadores pendientes/)
  let capturado=false
  await window.emitir('beforeinstallprompt',{preventDefault(){capturado=true},prompt(){assert.fail()}})
  assert.equal(capturado,true)
})

test('sin aviso nativo hay una guía desplegable para Android e iPhone y se puede volver al sitio',()=>{
  for(const tipo of ['cliente','conductor']){
    ventana(tipo)
    const {boton,opciones}=vista(tipo)
    assert.equal(boton.hidden,true)
    assert.equal(opciones.hidden,false)
    const html=barraInstalacion(tipo)
    assert.match(html,/<details>[\s\S]+<summary>Cómo instalar<\/summary>[\s\S]+Android[\s\S]+Chrome[\s\S]+iPhone[\s\S]+Safari/)
    assert.match(html,/href="\/">Sitio principal/)
  }
})

test('solo se abre el aviso tras un clic y solo una vez incluso si la vista se vuelve a generar',async()=>{
  const win=ventana('conductor')
  const eleccion=Promise.withResolvers()
  let prevenido=0,abierto=0
  await win.emitir('beforeinstallprompt',{preventDefault(){prevenido++},prompt(){abierto++},userChoice:eleccion.promise})
  assert.equal(prevenido,1)
  assert.equal(abierto,0)
  const {boton}=vista('conductor')
  assert.equal(boton.hidden,false)
  const clic=boton.emitir('click')
  await boton.emitir('click')
  assert.equal(abierto,1)
  boton.isConnected=false
  const segundo=vista('conductor')
  eleccion.resolve({outcome:'accepted'})
  await clic
  assert.match(segundo.estado.textContent,/Esperá la confirmación/)
  assert.equal(segundo.boton.hidden,true)
  await win.emitir('appinstalled')
  assert.match(segundo.estado.textContent,/App instalada/)
  assert.equal(segundo.opciones.hidden,true)
})

test('la cancelación y un error conservan la opción manual, el aviso puede renovarse',async()=>{
  const win=ventana()
  const {boton,opciones,estado}=vista()
  const ofrecer=prompt=>win.emitir('beforeinstallprompt',{preventDefault(){},prompt})
  await ofrecer(async()=>({outcome:'dismissed'}))
  assert.equal(boton.hidden,false)
  await boton.emitir('click')
  assert.match(estado.textContent,/seguir usando/)
  assert.equal(boton.hidden,true)
  await ofrecer(()=>{throw Error('No disponible')})
  assert.equal(boton.hidden,false)
  await boton.emitir('click')
  assert.match(estado.textContent,/Cómo instalar/)
  assert.equal(opciones.hidden,false)
  assert.equal(boton.hidden,true)
})

test('un aviso tardío se limita a la página correspondiente y no ofrece reinstalar en modo app',async()=>{
  for(const modo of ['ios','instalada']){
    const win=ventana('cliente',modo)
    assert.match(barraInstalacion('cliente'),/class="dg-instalar-opciones" hidden/)
    const {opciones}=vista()
    await win.emitir('beforeinstallprompt',{preventDefault(){assert.fail()},prompt(){assert.fail()}})
    assert.equal(opciones.hidden,true)
  }
  const win=ventana()
  const otra=vista('conductor')
  await win.emitir('beforeinstallprompt',{preventDefault(){},prompt(){assert.fail()}})
  assert.equal(otra.boton.hidden,true)
  const actual=vista()
  await win.emitir('appinstalled')
  assert.equal(actual.opciones.hidden,true)
  await actual.boton.emitir('click')
})
