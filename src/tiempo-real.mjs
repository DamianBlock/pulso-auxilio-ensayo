import {createRequire} from 'node:module'
import {currentUser,sid} from './auth.mjs'
import {lastChoice,requireAcceptance} from './consentimiento.mjs'
import {canalApp} from './apps.mjs'
import {check,now} from './util.mjs'
import {destinatarios} from './jobs.mjs'

const require=createRequire(import.meta.url)
const maxClientes=4096

// Un solo proceso del piloto. El canal no admite operaciones del cliente.
// Cada cambio invalida una vista; los datos siguen pasando por la API.
export function createRealtime({server,db,origin,limit,push}){
  const clientes=new Set(), pendientes=new Set()
  const host=new URL(origin).host
  let cerrado=false, revisando=false
  function retirar(c){
    clientes.delete(c)
    c.socket.destroy()
  }
  function rechazar(socket,code){
    if(!socket.destroyed)socket.end('HTTP/1.1 '+code+' Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  }
  async function conectar(req,socket,head){
    socket.on('error',()=>socket.destroy())
    socket.setTimeout?.(10000,()=>socket.destroy())
    try{
      const canal=/^\/api\/live\/(cliente|conductor)$/.exec(req.url)
      check(canal,'Canal inválido.',404)
      check(req.method==='GET'&&req.headers.origin===origin&&req.headers.host===host,'Origen inválido.',403)
      check(req.headers.upgrade?.toLowerCase()==='websocket'&&
        /(?:^|,)\s*upgrade\s*(?:,|$)/i.test(req.headers.connection||'')&&
        req.headers['sec-websocket-version']==='13'&&/^[a-zA-Z0-9+/]{22}==$/.test(req.headers['sec-websocket-key']||'')&&
        !req.headers['transfer-encoding']&&!req.headers['content-length'],'Conexión inválida.',400)
      // El proxy puede compartir la misma dirección entre muchos celulares.
      limit('live:'+socket.remoteAddress,maxClientes)
      const {cookieName,rol}=canalApp({headers:{'x-dalego-app':canal[1]}},true)
      const user=await currentUser(db,req,cookieName)
      check(user,'Ingresá para continuar.',401)
      check(user.role===rol,'Perfil incorrecto.',403)
      limit('live-user:'+user.id,24)
      requireAcceptance(await lastChoice(db,user))
      check(!cerrado&&!socket.destroyed&&clientes.size<maxClientes,'Canal ocupado.',503)
      check([...clientes].filter(c=>c.user===user.id).length<4,'Demasiadas conexiones.',429)
      const session=sid(req,cookieName)
      const WebSocket=require('faye-websocket')
      socket.setTimeout?.(0)
      const ws=new WebSocket(req,socket,head,[],{maxLength:256})
      const c={socket,ws,user:user.id,session,alive:true}
      clientes.add(c)
      ws.on('message',()=>retirar(c))
      ws.on('error',()=>retirar(c))
      ws.on('close',()=>clientes.delete(c))
      socket.on('close',()=>clientes.delete(c))
    }catch(error){rechazar(socket,error.status||503)}
  }
  function track(task){
    pendientes.add(task)
    task.catch(()=>console.error('Aviso del piloto pendiente de actualización por consulta.'))
      .finally(()=>pendientes.delete(task))
  }
  server.on('upgrade',(req,socket,head)=>track(conectar(req,socket,head)))
  async function comprobar(lista,accion){
    for(let i=0;i<lista.length;i+=400){
      const grupo=lista.slice(i,i+400)
      const filas=await db.all('SELECT id,user_id FROM sessions WHERE expires_at>? AND id IN ('+
        grupo.map(()=>'?').join(',')+')',now(),...grupo.map(c=>c.session))
      const validas=new Map(filas.map(r=>[r.id,r.user_id]))
      for(const c of grupo){
        if(!clientes.has(c))continue
        if(validas.get(c.session)!==c.user||c.socket.writableLength>32768)retirar(c)
        else accion(c)
      }
    }
  }
  const reloj=setInterval(()=>{
    if(revisando||!clientes.size)return
    revisando=true
    track(comprobar([...clientes],c=>{
      if(!c.alive)return retirar(c)
      c.alive=false
      c.ws.ping('',()=>{c.alive=true})
    }).finally(()=>{revisando=false}))
  },30000)
  reloj.unref()
  const cuentas=()=>new Set([...clientes].map(c=>c.user))
  async function despachar(change){
    const inicial=change.action==='created'
    const subs=inicial&&push.enabled?await push.targets():[]
    const ids=await destinatarios(db,change,cuentas(),subs)
    const lista=[...clientes].filter(c=>ids.live.has(c.user))
    await Promise.all([
      comprobar(lista,c=>c.ws.send('refresh')),
      push.enabled&&ids.push.size?push.notify([...ids.push]):undefined
    ])
  }
  return {
    count:()=>cuentas().size,
    changed(change){
      if(!cerrado&&(clientes.size||push.enabled))track(despachar(change))
    },
    revoke(session){
      for(const c of clientes)if(c.session===session)retirar(c)
    },
    async close(){
      cerrado=true
      clearInterval(reloj)
      for(const c of clientes)retirar(c)
      await Promise.allSettled([...pendientes])
    }
  }
}
