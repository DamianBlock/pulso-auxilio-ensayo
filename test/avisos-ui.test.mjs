import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {crearEnVivo} from '../public/en-vivo.js'
import {conectarAvisosPush} from '../public/avisos-push.js'

test('La PWA agrupa señales, respalda el canal con consultas y corta la reconexión al salir',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:100})
  const sockets=[],consultas=[]
  class Canal{
    constructor(url){this.url=url;sockets.push(this)}
    close(){this.readyState=3;this.onclose?.()}
  }
  const live=crearEnVivo((real=false)=>consultas.push(real),{WebSocket:Canal,location:{protocol:'https:',host:'piloto.invalid'}})
  live.sync('admin','x')
  live.sync('conductor','')
  assert.equal(sockets.length,0)
  live.sync('conductor','privado')
  live.sync('conductor','privado')
  assert.equal(sockets.length,1)
  const [canal]=sockets
  assert.equal(canal.url,'wss://piloto.invalid/api/live/conductor')
  canal.readyState=1
  canal.onopen()
  t.mock.timers.tick(250)
  assert.equal(live.conectado,true)
  assert.deepEqual(consultas,[false])
  canal.onmessage({data:'refresh'})
  canal.onmessage({data:'refresh'})
  canal.onmessage({data:'dato ajeno'})
  t.mock.timers.tick(300)
  live.sondeo()
  assert.deepEqual(consultas,[false,true])
  t.mock.timers.tick(48000)
  live.sondeo()
  canal.close()
  assert.equal(live.conectado,false)
  live.sondeo()
  assert.deepEqual(consultas,[false,true,false,false])
  t.mock.timers.tick(1800)
  assert.equal(sockets.length,2)
  canal.onmessage({data:'refresh'})
  sockets[1].onmessage({data:'refresh'})
  live.sync()
  t.mock.timers.tick(60000)
  assert.equal(sockets.length,2)
  assert.equal(consultas.length,4)
})

function dispositivo(){
  const estado={},boton={hidden:true},root={isConnected:true,querySelector:sel=>sel==='small'?estado:boton}
  let permisos=0,altas=0,bajas=0,usuario='a'
  const llamadas=[],cambios=[]
  const sub={toJSON:()=>({endpoint:'ficticio'}),unsubscribe:()=>bajas++}
  const entorno={Notification:{permission:'default',async requestPermission(){permisos++;this.permission='granted';return this.permission}},
    PushManager:class{},navigator:{serviceWorker:{getRegistration:async()=>({active:true,pushManager:{
      getSubscription:async()=>null,subscribe:async options=>{
        assert.equal(options.userVisibleOnly,true)
        assert.deepEqual([...options.applicationServerKey],[1,2,3])
        altas++
        return sub
      }
    }})}}}
  const config={enabled:true,publicKey:'AQID',subscribed:false}
  const args={entorno,cuenta:usuario,vigente:()=>usuario,cambio:valor=>cambios.push(valor),
    api:async(path,body)=>{
      assert.equal(path,'/api/push')
      if(body){
        llamadas.push(body)
        assert.equal(body.expected_user_id,usuario)
        config.subscribed=body.action==='subscribe'
      }
      return config
    }}
  return {root,boton,estado,args,llamadas,cambios,config,sub,contar:()=>[permisos,altas,bajas],salir:()=>{usuario='b'}}
}

test('Activar push requiere un gesto, el permiso del dispositivo y la cuenta que abrió el cuadro',async()=>{
  const d=dispositivo()
  await conectarAvisosPush(d.root,d.args)
  assert.deepEqual(d.contar(),[0,0,0])
  assert.equal(d.boton.hidden,false)
  await d.boton.onclick()
  assert.deepEqual(d.contar(),[1,1,0])
  assert.deepEqual(d.llamadas[0],{action:'subscribe',expected_user_id:'a',subscription:{endpoint:'ficticio'}})
  assert.match(d.boton.textContent,/Desactivar/)
  await d.boton.onclick()
  assert.deepEqual(d.llamadas[1],{action:'unsubscribe',expected_user_id:'a'})
  assert.deepEqual(d.cambios,[false,true,false])
  d.salir()
  await d.boton.onclick()
  assert.equal(d.llamadas.length,2)
  assert.deepEqual(d.contar(),[1,1,0])
})

test('El aviso explica la falta de configuración y conserva la suscripción de otra sesión',async()=>{
  const d=dispositivo()
  d.config.enabled=false
  await conectarAvisosPush(d.root,d.args)
  assert.equal(d.boton.hidden,true)
  assert.match(d.estado.textContent,/servidor/)
  d.config.enabled=true
  d.args.api=async(path,body)=>{
    if(body)throw Object.assign(Error('Otra sesión activa'),{status:409})
    return d.config
  }
  await conectarAvisosPush(d.root,d.args)
  await d.boton.onclick()
  assert.equal(d.estado.textContent,'Otra sesión activa')
  assert.deepEqual(d.contar(),[1,1,0])
  assert.equal(d.boton.disabled,false)
})

test('Mantiene los avisos de primer plano si falta el permiso o la suscripción ya no sirve',async()=>{
  for(const [permiso,estado] of [['default','vigente'],['denied','vigente'],['granted','ausente'],['granted','vencida']]){
    const d=dispositivo()
    d.config.subscribed=true
    d.args.entorno.Notification.permission=permiso
    if(estado==='vencida')d.sub.expirationTime=Date.now()-1000
    d.args.entorno.navigator.serviceWorker.getRegistration=async()=>({active:true,pushManager:{
      getSubscription:async()=>estado==='ausente'?null:d.sub
    }})
    await conectarAvisosPush(d.root,d.args)
    assert.deepEqual(d.cambios,[false])
    assert.doesNotMatch(d.estado.textContent,/Avisos activados/)
    assert.equal(d.boton.hidden,false)
    await d.boton.onclick()
    assert.deepEqual(d.llamadas,[{action:'unsubscribe',expected_user_id:'a'}])
    assert.deepEqual(d.contar(),[0,0,0])
  }
})

test('Una clave anterior muestra cómo recuperar los avisos sin modificar la suscripción compartida',async()=>{
  for(const clave of [[1,2,3],[1,2,4],[1,2]]){
    const d=dispositivo(),misma=clave.join()==='1,2,3'
    d.config.subscribed=misma
    d.args.entorno.Notification.permission='granted'
    d.sub.options={applicationServerKey:new Uint8Array(clave).buffer}
    d.args.entorno.navigator.serviceWorker.getRegistration=async()=>({active:true,pushManager:{getSubscription:async()=>d.sub}})
    await conectarAvisosPush(d.root,d.args)
    assert.deepEqual(d.cambios,[misma])
    assert.equal(d.boton.hidden,!misma)
    if(misma)assert.match(d.estado.textContent,/Avisos activados/)
    else{
      assert.match(d.estado.textContent,/clave.*Cliente y Conductor.*restablecer/)
      await d.boton.onclick()
    }
    assert.deepEqual(d.llamadas,[])
    assert.deepEqual(d.contar(),[0,0,0])
  }
})

test('Si el navegador no expone la clave y rechaza el alta, conserva la suscripción anterior',async()=>{
  const d=dispositivo()
  d.args.entorno.Notification.permission='granted'
  d.args.entorno.navigator.serviceWorker.getRegistration=async()=>({active:true,pushManager:{
    getSubscription:async()=>d.sub,
    subscribe:async()=>{throw new DOMException('Configuración distinta','InvalidStateError')}
  }})
  await conectarAvisosPush(d.root,d.args)
  await d.boton.onclick()
  assert.match(d.estado.textContent,/clave.*restablecer/)
  assert.equal(d.boton.hidden,true)
  assert.deepEqual(d.cambios,[false,false])
  assert.deepEqual(d.llamadas,[])
  assert.deepEqual(d.contar(),[0,0,0])
})

test('El worker ignora destinos externos y genera avisos genéricos para ambas apps',async()=>{
  const eventos={},avisos=[],rutas=[]
  const self={addEventListener:(k,fn)=>{eventos[k]=fn},
    registration:{showNotification:async(title,opts)=>avisos.push({title,...opts})},
    clients:{matchAll:async()=>[],openWindow:async url=>rutas.push(url)}}
  runInNewContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL})
  const tareas=[]
  const waitUntil=p=>tareas.push(p)
  for(const app of ['cliente','conductor','https://externo.invalid','admin']){
    eventos.push({waitUntil,data:{json:()=>({app,title:'Nombre privado',body:'Dirección privada'})}})
    eventos.notificationclick({waitUntil,notification:{close(){},data:{app}}})
  }
  eventos.push({waitUntil,data:null})
  await Promise.all(tareas)
  assert.deepEqual(avisos.map(a=>a.data.app),['cliente','conductor'])
  assert.doesNotMatch(JSON.stringify(avisos),/Nombre|Dirección|externo/)
  assert.deepEqual(rutas,['/cliente/','/conductor/'])
})
