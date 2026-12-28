import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start} from '../src/server.mjs'
import {SERVICES} from '../src/util.mjs'
import {documents,statements} from '../src/documentos.mjs'
import {inProcess} from './support/http.mjs'
import {portadaPiloto,inicioCliente,motivoRapido,cabeceraPedido,fotoServicio} from '../public/inicio-piloto.js'
import {serviceCatalog} from '../public/app.js'
import {serviceGroups} from '../public/panels.js'
import {navegacionPiloto,pedidosPiloto,periodoHistorial} from '../public/inicio-piloto.js'

const servicios=Object.keys(SERVICES)
const imagenes=html=>html.match(/<img\b[^>]*>/g)??[]
const archivo=key=>({maintenance:'moto-service',tow:'grua'})[key]??key

function revisarTarjetas(html,prefijo,keys){
  const enlaces=html.match(/<a\b[^>]*\bhref="[^"]*#request\/[^"]+"[^>]*>[\s\S]*?<\/a>/g)??[]
  assert.equal(enlaces.length,keys.length)
  for(const key of keys){
    const tarjeta=enlaces.find(a=>a.includes('href="'+prefijo+'#request/'+key+'"'))
    assert.ok(tarjeta,'Falta el enlace de '+key)
    const fotos=imagenes(tarjeta)
    assert.equal(fotos.length,1,key)
    assert.ok(fotos[0].includes('src="/'+key+'-mini-v1.webp"'),key)
    assert.match(fotos[0],/\sloading="lazy"/)
    assert.match(fotos[0],/\salt=""/)
    assert.ok(tarjeta.replace(/<[^>]+>/g,'').trim(),'Falta el nombre visible de '+key)
  }
}

test('la portada pública agrega doce miniaturas y cada acceso por perfil conserva una única foto',()=>{
  for(const [perfil,foto] of [['','moto-ruta'],['cliente','mecanica'],['conductor','moto-service']]){
    const page=portadaPiloto(perfil)
    assert.equal(imagenes(page).length,perfil?1:13)
    assert.ok(page.includes('/'+foto+'-v1.webp'))
    assert.match(page,/ilustrativas generadas con IA/)
    if(!perfil){
      for(const tipo of ['cliente','conductor'])assert.ok(page.includes('href="/'+tipo+'/#registro">Registrarme como '+tipo))
      assert.doesNotMatch(page,/gestion|admin/i)
    }else assert.match(page,/data-act="register"[^>]*>Registrarme/)
    if(!perfil)revisarTarjetas(page,'/cliente/',servicios)
  }
})

test('el catálogo del piloto conserva las fotos al filtrar y la demo mantiene sus íconos',()=>{
  const catalogo=serviceCatalog(SERVICES,'all',true)
  revisarTarjetas(catalogo,'',servicios)
  for(const {id,keys} of serviceGroups(SERVICES)){
    revisarTarjetas(serviceCatalog(SERVICES,id,true),'',keys)
  }
  const demo=serviceCatalog(SERVICES)
  assert.equal(imagenes(demo).length,0)
  assert.equal(demo.match(/class="tile"/g)?.length,servicios.length)
})

test('cada pedido incluye la foto de su servicio y un nombre imprevisto nunca arma una URL',()=>{
  for(const key of servicios){
    const html=cabeceraPedido(key,SERVICES[key])
    for(const pantalla of [portadaPiloto('cliente',key),html]){
      const fotos=imagenes(pantalla)
      assert.equal(fotos.length,1,key)
      assert.ok(fotos[0].includes('src="/'+archivo(key)+'-v1.webp"'),key)
      assert.match(fotos[0],/\salt="[^"]+"/)
    }
    assert.ok(html.includes('<h1>'+SERVICES[key]+'</h1>'))
  }
  for(const key of [null,['tire'],'','sin-servicio','constructor','__proto__','../mecanica','tire" onload="x']){
    assert.equal(fotoServicio(key),'')
    assert.equal(fotoServicio(key,true),'')
    assert.doesNotMatch(cabeceraPedido(key,'Servicio'),/<img\b/)
  }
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
  async function revisarWebP(tipo,limite){
    const ruta='/'+tipo+'-v1.webp'
    const res=await get(ruta)
    assert.equal(res.status,200,ruta)
    assert.equal(res.headers.get('content-type'),'image/webp')
    assert.match(res.headers.get('cache-control'),/immutable/)
    const raw=Buffer.from(await res.arrayBuffer())
    assert.equal(raw.toString('ascii',0,4),'RIFF',ruta)
    assert.equal(raw.toString('ascii',8,12),'WEBP',ruta)
    assert.equal(raw.readUInt32LE(4)+8,raw.length,ruta)
    assert.ok(raw.length<=limite,ruta+' supera los '+limite+' bytes')
  }
  for(const tipo of ['mecanica','moto','moto-ruta',...servicios.map(archivo)]){
    await revisarWebP(tipo,160000)
  }
  for(const key of servicios)await revisarWebP(key+'-mini',30000)
  for(const ruta of ['/desconocido-v1.webp','/constructor-mini-v1.webp','/tire-v1.webp.jpg','/carpeta/tire-v1.webp']){
    assert.equal((await get(ruta)).status,404,ruta)
  }
  assert.equal((await get('/api/account')).status,401)
  const panel=await get('/admin')
  assert.equal(panel.status,200)
  assert.equal(panel.headers.get('location'),null)
  assert.match(panel.headers.get('x-robots-tag'),/noindex/)
  assert.match(panel.headers.get('cache-control'),/no-store/)
  const html=await panel.text()
  assert.match(html,/DaleGo Gestión · Piloto/)
  assert.match(html,/rel="manifest" href="\/gestion\/manifest\.webmanifest"/)
  assert.match(html,/rel="apple-touch-icon" href="\/gestion-192\.png"/)
  assert.doesNotMatch(html,/Invitar al piloto|Prestadores pendientes/)
  for(const path of ['/gestion','/gestion/','/admin/','/gestion/?next=https://ejemplo.invalid']){
    const redirect=await get(path)
    assert.equal(redirect.status,308)
    assert.equal(redirect.headers.get('location'),'/admin')
    assert.equal(redirect.headers.get('set-cookie'),null)
  }
  for(const path of ['/gestion/manifest.webmanifest/','/admin/manifest.webmanifest','/gestion/admin','/gestion//','/gestion/api/state','/admin//','/admin/api/state','/administrador','/Admin']){
    assert.equal((await get(path)).status,404)
  }
  assert.equal((await get('/api/admin/consultas')).status,401)
})

test('Gestión tiene instalación propia y no habilita un canal de datos de administración',async t=>{
  const publicOrigin='https://piloto.invalid'
  const app=await start({pilot:true,publicOrigin,filename:':memory:',url:'',listen:false,mail:null})
  t.after(()=>app.close())
  const get=(path,headers={})=>inProcess(app.server,new URL(path,'http://127.0.0.1'),{
    method:'GET',headers:{Host:'piloto.invalid',Origin:publicOrigin,...headers},signal:AbortSignal.timeout(10000)
  })
  for(const path of ['/','/index.html','/cliente/','/conductor/']){
    assert.doesNotMatch(await (await get(path)).text(),/gestion|Gestión|\/admin/)
  }
  const res=await get('/gestion/manifest.webmanifest')
  assert.equal(res.status,200)
  assert.match(res.headers.get('content-type'),/^application\/manifest\+json/)
  assert.equal(res.headers.get('cache-control'),'no-store')
  assert.equal(res.headers.get('set-cookie'),null)
  const manifest=await res.json()
  assert.equal(manifest.short_name,'DaleGo Gestión')
  assert.equal(manifest.id,'/gestion/')
  for(const key of ['scope','start_url'])assert.equal(manifest[key],'/admin')
  assert.equal(manifest.display,'standalone')
  for(const size of [192,512]){
    const imagenes=manifest.icons.filter(i=>i.sizes===size+'x'+size)
    assert.deepEqual(imagenes.map(i=>i.purpose),['any','maskable'])
    for(const icono of imagenes)assert.equal(icono.src,'/gestion-'+size+'.png')
    const archivo=await get(imagenes[0].src)
    assert.equal(archivo.headers.get('content-type'),'image/png')
    const png=Buffer.from(await archivo.arrayBuffer())
    assert.equal(png.toString('ascii',1,4),'PNG')
    assert.equal(png.readUInt32BE(16),size)
    assert.equal(png.readUInt32BE(20),size)
  }
  assert.equal((await get('/api/state',{'X-DaleGo-App':'gestion'})).status,403)
  assert.equal((await get('/api/state',{'X-DaleGo-App':'admin'})).status,403)
  assert.equal((await get('/api/admin')).status,401)
})

test('la demo independiente no tiene una página ni un manifiesto de gestión del piloto',async t=>{
  const app=await start({demo:true,trial:true,example:true,publicOrigin:'https://demo.invalid',filename:':memory:',url:'',listen:false})
  t.after(()=>app.close())
  for(const path of ['/admin','/admin/','/gestion','/gestion/','/gestion/manifest.webmanifest']){
    const res=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
      method:'GET',headers:{Host:'demo.invalid'},signal:AbortSignal.timeout(10000)
    })
    assert.equal(res.status,404)
  }
})

test('la portada no consulta datos de sesión ni restaura el panel con una ruta privada',async t=>{
  const handlers={},location={pathname:'/',hash:'#overview'},calls=[]
  const on=(name,fn)=>{handlers[name]=fn}
  const main={},head={},modal={addEventListener(){},close(){},querySelector(){},showModal(){}}
  const nodes={'#head':head,'#main':main,'#modal':modal}
  const document={body:{classList:{contains:k=>k==='piloto'}},addEventListener:on,querySelector:s=>nodes[s]}
  const window={addEventListener:on,scrollTo(){}}
  const fetch=async(path,options)=>{
    calls.push([path,options.credentials])
    return Response.json({pilot:true,user:{role:'admin',name:'Titular',id:'titular'}})
  }
  for(const [key,value] of Object.entries({document,window,location,fetch,setInterval:()=>{}})){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>{if(saved)Object.defineProperty(globalThis,key,saved);else delete globalThis[key]})
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  await import('../public/app.js?portada-piloto-sin-sesion')
  for(const hash of ['#overview','#activar','#consultas','#job/123']){
    location.hash=hash
    handlers.hashchange()
    await new Promise(resolve=>setImmediate(resolve))
    assert.match(main.innerHTML,/moto-ruta-v1.webp/)
    assert.doesNotMatch(head.innerHTML+main.innerHTML,/Titular|Administración|Ingresar al panel|Activar mi cuenta|Invitar al piloto/)
  }
  assert.deepEqual(calls,[])
  const help={dataset:{act:'help'},closest:()=>help,matches:()=>false}
  handlers.click({target:help})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(calls,[['/api/state','omit']])
  assert.doesNotMatch(modal.innerHTML,/Titular|Invitar al piloto/)
})

// Navegador de Cliente con ubicación simulada. Las escrituras se registran
// para comprobar que abrir una foto nunca publique el pedido por sí solo.
async function navegadorCliente(t,ruta='#home',pendiente=false){
  const cliente={id:'test',role:'driver',name:'Prueba'}
  const state={pilot:true,user:ruta==='#home'?cliente:null,services:SERVICES,
    zones:[{id:'prueba',active:1,name:'Tafí Viejo',lat:-26.7,lon:-65.2,radius_km:10}],
    vehicle_types:{car:'Auto',moto:'Moto'},settings:{},exemptions:[],
    legal:{pending:false,documents,statements,version:'v1'}}
  const handlers={},location={pathname:'/cliente/',get hash(){return ruta},set hash(value){
    const next=value.startsWith('#')?value:'#'+value
    if(ruta!==next){ruta=next;queueMicrotask(()=>emit('hashchange'))}
  }}
  const on=(type,fn)=>{(handlers[type]??=[]).push(fn)}
  const emit=(type,target)=>handlers[type].forEach(fn=>fn({target,preventDefault(){}}))
  const click=(act,data={})=>{
    const target={dataset:{act,...data},closest:()=>target,matches:()=>false}
    emit('click',target)
  }
  const block=()=>({querySelector:()=>null,querySelectorAll:()=>[],innerHTML:''})
  const main=block(),gps={focus(){},click:()=>click('gps'),setAttribute(){}},label={},status={}
  const fields={'[data-act="gps"]':gps,'[data-gps-rapido]':label,'#geoStatus':status}
  const form={id:'request',dataset:{},elements:{vehicle_type:{value:''},zone_id:{value:'prueba'},
    address:{value:''},description:{value:''}},querySelector:key=>fields[key]||null,addEventListener(){}}
  const auth={...block(),reset(){},addEventListener(type,fn){if(type==='submit')this.submit=fn}}
  const modal={...block(),addEventListener(){},removeEventListener(){},close(){this.open=false},
    showModal(){this.open=true},querySelector:key=>key==='[data-pilot-auth]'?auth:null}
  const nodes={'#head':block(),'#main':main,'#request':form,'#ubicacion':{scrollIntoView(){}},
    '#catalog':block(),'#catalog [aria-pressed="true"]':{focus(){}},
    '#modal':modal,'#toast':{classList:{add(){},remove(){}}},...fields}
  const watches=[],cleared=[],posts=[]
  const geolocation={watchPosition(){return watches.push(1)},clearWatch(id){cleared.push(id)}}
  const document={querySelector:key=>nodes[key],addEventListener:on,body:{append(){}}}
  const window={addEventListener:on,scrollTo(){},matchMedia:()=>({matches:false}),location}
  const fetch=async(path,options)=>{
    if(options.method==='POST')posts.push(path)
    if(path==='/api/login'){
      state.user=cliente
      state.legal.pending=pendiente
      return Response.json({user:cliente})
    }
    if(path==='/api/pilot/consent')state.legal.pending=false
    return Response.json(path==='/api/state'?state:{jobs:[]})
  }
  const FormData=class extends Map{constructor(form){super(Object.entries(form.valores||{}))}}
  const timeout=globalThis.setTimeout
  for(const [key,value] of Object.entries({document,window,location,fetch,navigator:{geolocation},FormData,
    setInterval:()=>{},setTimeout:(fn,ms,...args)=>ms===4600?undefined:timeout(fn,ms,...args)})){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>{if(saved)Object.defineProperty(globalThis,key,saved);else delete globalThis[key]})
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  const settle=()=>new Promise(resolve=>setImmediate(resolve))
  const ingresar=async()=>{
    click('login')
    await settle()
    auth.submit({preventDefault(){},stopPropagation(){}})
    await settle()
  }
  await import('../public/app.js?inicio-cliente='+encodeURIComponent(ruta)+'&pendiente='+pendiente)
  await settle()
  return {main,location,emit,nodes,click,watches,cleared,label,settle,posts,ingresar}
}

for(const pendiente of [true,false]){
  test('entrar desde la foto de gomería conserva el servicio '+(pendiente?'con acuerdos pendientes':'con acuerdos vigentes'),async t=>{
    const {main,location,emit,watches,settle,posts,ingresar}=await navegadorCliente(t,'#request/tire',pendiente)
    assert.match(main.innerHTML,/data-act="login"/)
    assert.ok(main.innerHTML.includes('src="/tire-v1.webp"'))
    assert.doesNotMatch(main.innerHTML,/id="request"/)
    await ingresar()
    assert.deepEqual(posts,['/api/login'])
    if(pendiente){
      assert.match(main.innerHTML,/id="pilot-consent"/)
      assert.doesNotMatch(main.innerHTML,/id="request"/)
      emit('submit',{id:'pilot-consent',hasAttribute:()=>false,dataset:{version:'v1',user:'test'},
        valores:{legal_terms:'on',legal_privacy:'on'}})
      await settle()
      assert.deepEqual(posts,['/api/login','/api/pilot/consent'])
    }
    assert.equal(location.hash,'#request/tire')
    assert.match(main.innerHTML,/id="request"/)
    assert.ok(main.innerHTML.includes('src="/tire-v1.webp"'))
    assert.equal(watches.length,0)
  })
}

for(const ruta of ['#request/tire/extra','#request/desconocido']){
  test('al ingresar se descarta la selección inválida '+ruta,async t=>{
    const {main,posts,ingresar}=await navegadorCliente(t,ruta)
    await ingresar()
    assert.match(main.innerHTML,/data-rapido="battery"/)
    assert.doesNotMatch(main.innerHTML,/id="request"/)
    assert.deepEqual(posts,['/api/login'])
  })
}

test('la barra separa perfiles y el menú no revela accesos de Gestión',()=>{
  const esc=s=>s.replaceAll('<','&lt;')
  const user={name:'<ejemplo>',role:'driver'}
  const ctx={tipo:'cliente',tab:'job',state:{pilot:true,user},esc}
  const barra=navegacionPiloto(ctx)
  assert.match(barra,/href="#jobs" aria-current="page"/)
  assert.doesNotMatch(barra,/Ganancias|Mi ficha|<ejemplo>|gestión|admin/i)
  assert.match(navegacionPiloto(ctx,true),/&lt;ejemplo>[\s\S]*Mi cuenta[\s\S]*Cerrar sesión/)
  const conductor={...ctx,tipo:'conductor',job:{status:'completed'},state:{pilot:true,user:{...user,role:'provider'}}}
  assert.match(navegacionPiloto(conductor),/href="#history" aria-current="page"[\s\S]*Ganancias[\s\S]*Mi ficha/)
  for(const tipo of ['cliente','conductor']){
    const visita=navegacionPiloto({...ctx,tipo,state:{pilot:true}})
    assert.match(visita,/Ingresar[\s\S]*Registro/)
    assert.doesNotMatch(visita,/Pedidos|Historial|Ganancias|Mi ficha|gestión|admin/i)
  }
  for(const opc of [{tipo:'gestion'},{tipo:'conductor'},{tipo:''},{state:{pilot:false,user}},
    {state:{pilot:true,user:{...user,role:'admin'}}},{state:{pilot:true,user,legal:{pending:true}}}]){
    for(const lat of [false,true])assert.equal(navegacionPiloto({...ctx,...opc},lat),'')
  }
})

test('las dos semanas son inclusivas en Tucumán y el rango debe ser válido',()=>{
  assert.deepEqual(periodoHistorial('history/14',new Date('2027-01-05T02:59:59Z')),{desde:'2026-12-22',hasta:'2027-01-04'})
  for(const rango of ['2026-02-29/2026-03-01','2026-05-01/2026-04-30','2026-01-01/2026-06-01/extra','a/b']){
    assert.deepEqual(periodoHistorial('history/fechas/'+rango),{desde:'',hasta:''})
  }
})

test('los pedidos en curso y cerrados son disjuntos y se filtran por día de solicitud',()=>{
  const jobs=['open','assigned','completed','cancelled'].map((status,i)=>({status,
    created_at:i===2?'2026-12-27T02:59:59Z':'2026-12-27T03:00:00Z'}))
  const mostrar=(tab,ruta=tab,state={user:{role:'driver'}})=>pedidosPiloto({state,jobs,tab,esc:String},j=>'@'+j.status,ruta)
  assert.match(mostrar('jobs'),/@open@assigned/)
  assert.doesNotMatch(mostrar('jobs'),/@completed|@cancelled|filtro-historial/)
  assert.match(mostrar('history'),/@completed@cancelled/)
  const rango='history/fechas/2026-12-27/2026-12-27'
  const vista=mostrar('history',rango,{user:{role:'provider'},profile:{approved:true}})
  assert.match(vista,/@cancelled/)
  assert.doesNotMatch(vista,/@completed|@open|@assigned/)
  const bloqueado=mostrar('history',rango,{user:{role:'provider'},profile:{approved:false}})
  assert.doesNotMatch(bloqueado,/@/)
  assert.match(bloqueado,/Ver mi ficha/)
})

test('desde el menú se puede consultar el historial sin escribir datos en el servidor',async t=>{
  const {main,location,nodes,click,emit,settle,posts}=await navegadorCliente(t,'#home',true)
  click('menu-piloto')
  await settle()
  assert.ok(nodes['#modal'].open)
  assert.match(nodes['#modal'].innerHTML,/dg-lateral[\s\S]*Historial/)
  const target={dataset:{act:'ir-piloto'},hash:'#history',closest:()=>target,matches:()=>false}
  emit('click',target)
  await settle()
  assert.equal(nodes['#modal'].open,false)
  assert.match(main.innerHTML,/filtro-historial/)
  const filtrar=(desde,hasta)=>emit('submit',{id:'filtro-historial',hasAttribute:()=>false,valores:{desde,hasta}})
  filtrar('2026-12-25','2026-12-24')
  assert.equal(location.hash,'#history')
  filtrar('2026-12-24','2026-12-25')
  await settle()
  assert.equal(location.hash,'#history/fechas/2026-12-24/2026-12-25')
  assert.match(main.innerHTML,/Ver todas las fechas/)
  assert.deepEqual(posts,[])
})

test('desde el inicio se precarga el motivo y solo se enciende y apaga el GPS al tocarlo',async t=>{
  const {main,location,nodes,click,watches,cleared,label,settle}=await navegadorCliente(t)
  assert.match(main.innerHTML,/data-rapido="battery"/)
  assert.ok(main.innerHTML.includes('src="/battery-mini-v1.webp"'))
  click('filter',{group:'shop'})
  await settle()
  revisarTarjetas(nodes['#catalog'].innerHTML,'',serviceGroups(SERVICES).find(g=>g.id==='shop').keys)
  click('atajo',{rapido:'battery'})
  location.hash='#request/battery'
  await settle()
  assert.match(main.innerHTML,/data-act="gps-inicio"/)
  assert.ok(main.innerHTML.includes('src="/battery-v1.webp"'))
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
