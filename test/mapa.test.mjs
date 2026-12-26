import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mapaHTML,montarMapa} from '../public/mapa.js'

const tafi={lat:-26.7335,lon:-65.2592}
class Nodo extends EventTarget{
  dataset={}
  style={}
  hijos=new Set()
  clientWidth=300
  clientHeight=230
  getBoundingClientRect(){return {left:10,top:20,width:this.clientWidth,height:this.clientHeight}}
  append(el){el.remove();this.hijos.add(el);el.padre=this}
  remove(){this.padre?.hijos.delete(this)}
  insertBefore(el){this.append(el)}
  setAttribute(clave,valor){this[clave]=valor}
  emit(tipo,datos={}){this.dispatchEvent(Object.assign(new Event(tipo),datos))}
  setPointerCapture(){}
  showModal(){this.open=true}
  close(){this.open=false;this.emit('close')}
  focus(){}
}

// Un DOM mínimo sin red. Las imágenes solo registran la URL solicitada.
function montar(t){
  const doc={createElement:()=>new Nodo()}
  const nodos=new Map()
  const nodo=s=>{
    if(!nodos.has(s))nodos.set(s,Object.assign(new Nodo(),{ownerDocument:doc,querySelector:nodo}))
    return nodos.get(s)
  }
  const cola=new Map(),eventos=[]
  let id=0
  const guardar=(clave,fn)=>{
    const previo=Object.getOwnPropertyDescriptor(globalThis,clave)
    globalThis[clave]=fn
    t.after(()=>{if(previo)Object.defineProperty(globalThis,clave,previo);else delete globalThis[clave]})
  }
  guardar('requestAnimationFrame',fn=>{cola.set(++id,fn);return id})
  guardar('cancelAnimationFrame',i=>cola.delete(i))
  const dibujar=()=>{for(const [k,fn] of cola){cola.delete(k);fn()}}
  const mapa=montarMapa(nodo('root'),tafi,p=>eventos.push(p),()=>eventos.push('pausa'))
  const vista=nodo('.mapa-vista')
  const puntero=(tipo,x=160,y=135)=>vista.emit(tipo,{isPrimary:true,pointerType:'touch',pointerId:5,button:0,clientX:x,clientY:y})
  dibujar()
  return {mapa,nodo,dibujar,eventos,puntero,tiles:()=>[...nodo('.mapa-capa').hijos]}
}

test('mapa con atribución visible y controles que no envían el formulario',()=>{
  const html=mapaHTML()
  assert.match(html,/data-mapa/)
  assert.match(html,/href="https:\/\/www.openstreetmap.org\/copyright".*© OpenStreetMap/)
  assert.match(html,/tabindex="0"/)
  for(const [boton] of html.matchAll(/<button[^>]*>/g))assert.match(boton,/type="button"/)
})

test('solo solicita el área visible, reutiliza las imágenes y permite reintentar las que fallan',t=>{
  const {nodo,dibujar,tiles,mapa,eventos}=montar(t)
  const imagenes=tiles()
  assert.ok(imagenes.length>=2&&imagenes.length<=6)
  for(const img of imagenes){
    assert.match(img.src,/^https:\/\/tile\.openstreetmap\.org\/15\/\d+\/\d+\.png$/)
    assert.equal(img.referrerPolicy,'strict-origin-when-cross-origin')
    const left=parseInt(img.style.left),top=parseInt(img.style.top)
    assert.ok(left<300&&left+256>0&&top<230&&top+256>0)
  }
  imagenes[0].emit('error')
  for(const img of imagenes.slice(1))img.emit('load')
  const aviso=nodo('[role="status"]'),boton=nodo('.mapa-aviso button')
  assert.match(aviso.textContent,/conexión/)
  assert.equal(boton.hidden,false)
  boton.emit('click')
  dibujar()
  const reemplazo=tiles().find(img=>img.src===imagenes[0].src)
  assert.notEqual(reemplazo,imagenes[0])
  assert.ok(imagenes.slice(1).every(img=>tiles().includes(img)))
  reemplazo.emit('load')
  assert.equal(aviso.textContent,'')
  assert.equal(boton.hidden,true)
  mapa.centrar(tafi,17)
  dibujar()
  assert.ok(tiles().every(img=>img.src.includes('/17/')))
  assert.deepEqual(eventos,[])
  mapa.destruir()
})

test('toque, flechas y arrastre fijan el punto. El scroll y el zoom no modifican el pedido',t=>{
  const {mapa,nodo,eventos,puntero,dibujar}=montar(t)
  puntero('pointerdown')
  puntero('pointermove',160,165)
  puntero('pointercancel')
  nodo('[data-acercar]').emit('click')
  nodo('[data-alejar]').emit('click')
  assert.deepEqual(eventos,[])
  puntero('pointerdown')
  puntero('pointerup')
  assert.equal(eventos[0],'pausa')
  assert.ok(Math.abs(eventos[1].lat-tafi.lat)<1e-8)
  assert.ok(Math.abs(eventos[1].lon-tafi.lon)<1e-8)
  puntero('pointerdown',200)
  puntero('pointerup',200)
  assert.ok(eventos[3].lon>tafi.lon)
  nodo('.mapa-tamano').emit('click')
  assert.ok(nodo('.mapa-grande').open)
  puntero('pointerdown')
  puntero('pointermove',160,170)
  puntero('pointerup',160,170)
  assert.ok(eventos[5].lat>tafi.lat)
  nodo('.mapa-tamano').emit('click')
  assert.equal(nodo('.mapa-grande').open,false)
  nodo('.mapa-vista').emit('keydown',{key:'ArrowLeft'})
  assert.ok(eventos[7].lon<eventos[5].lon)
  mapa.destruir()
  dibujar()
  puntero('pointerdown')
  puntero('pointerup')
  assert.equal(eventos.length,8)
})
