// Proyección Web Mercator. Las posiciones están en píxeles del nivel de zoom actual.
const lado=256, minZoom=10, maxZoom=19
const credito='https://www.openstreetmap.org/copyright'
const limitar=(n,min,max)=>Math.max(min,Math.min(n,max))
const ancho=z=>lado*2**z
const envolver=(x,total)=>((x%total)+total)%total

function pixeles({lat,lon},z){
  const rad=limitar(lat,-85.05112878,85.05112878)*Math.PI/180
  return [(lon+180)/360*ancho(z),(.5-Math.asinh(Math.tan(rad))/(2*Math.PI))*ancho(z)]
}
function grados(x,y,z){
  return {lat:Math.atan(Math.sinh(Math.PI*(1-2*y/ancho(z))))*180/Math.PI, lon:x/ancho(z)*360-180}
}

export function mapaHTML(traslado=false){
  return `<div class="mapa" data-mapa>
    <div class="mapa-panel">
      <div class="mapa-marco">
        <div class="mapa-vista" role="group" tabindex="0" aria-label="Mapa de calles. Tocá para elegir un punto o usá las flechas del teclado para moverlo.">
          <div class="mapa-capa" aria-hidden="true"></div>
          ${traslado?`<svg class="tr-linea" width="100%" height="100%" aria-hidden="true">
            <polyline class="tr-base"/><polyline class="tr-tramo"/>
            <g data-pin="A" visibility="hidden"><circle r="15"/><text y="5">A</text></g>
            <g data-pin="B" visibility="hidden"><circle r="15"/><text y="5">B</text></g>
          </svg>`:''}
          <svg class="mapa-pin" width="38" height="48" viewBox="0 0 38 48" aria-hidden="true">
            <path d="M19 46C14 40 2 29 2 19a17 17 0 1 1 34 0c0 10-12 21-17 27Z" fill="currentColor" stroke="white" stroke-width="2"/>
            <circle cx="19" cy="19" r="7" fill="var(--lime)"/>
          </svg>
        </div>
        <button class="mapa-tamano" type="button" aria-label="Ampliar mapa" aria-haspopup="dialog">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 7V1h6m4 0h6v6m0 4v6h-6m-4 0H1v-6"/></svg>
          <span>Ampliar</span>
        </button>
        <div class="mapa-zoom">
          <button type="button" aria-label="Acercar mapa" data-acercar>+</button>
          <button type="button" aria-label="Alejar mapa" data-alejar>−</button>
        </div>
        <a class="mapa-credito" href="${credito}" target="_blank" rel="noopener">© OpenStreetMap</a>
      </div>
      <small class="mapa-ayuda">${traslado?'Tocá para marcar el punto elegido.':'Tocá el punto de encuentro.'} Ampliá el mapa para arrastrarlo en cualquier dirección.</small>
      <div class="mapa-aviso">
        <span role="status">Cargando calles…</span>
        <button class="link" type="button" hidden>Reintentar mapa</button>
      </div>
    </div>
    <dialog class="mapa-grande" aria-label="${traslado?'Elegir punto del traslado':'Elegir punto de encuentro'}"></dialog>
  </div>`
}

export function montarMapa(root,centro,onPoint,onStart){
  const buscar=selector=>root.querySelector(selector)
  const panel=buscar('.mapa-panel'), dialogo=buscar('.mapa-grande')
  const vista=buscar('.mapa-vista'), capa=buscar('.mapa-capa')
  const ampliar=buscar('.mapa-tamano'), ayuda=buscar('.mapa-ayuda')
  const mensaje=buscar('[role="status"]'), reintentar=buscar('.mapa-aviso button')
  const acercar=buscar('[data-acercar]'), alejar=buscar('[data-alejar]')
  const controlador=new AbortController()
  const escuchar=(el,tipo,fn)=>el.addEventListener(tipo,fn,{signal:controlador.signal})
  const tiles=new Map()
  let z=15, x=0, y=0, gesto=null, cuadro=0
  let visible=typeof IntersectionObserver==='undefined'
  let recorrido, ajustar=false
  const minimo=root.querySelector('.tr-linea')?.tagName?.toLowerCase()==='svg'?5:minZoom
  function trazar(a,b,calle,encuadrar=false){
    recorrido={a,b,calle}
    ajustar=!!(encuadrar&&a&&b)
    mover(x,y)
  }
  function dibujarRecorrido(w,h){
    if(!recorrido)return
    const {a,b,calle}=recorrido
    const ruta=a&&b?[a,...(calle||[]),b]:[]
    if(ajustar&&ruta.length){
      ajustar=false
      const xy=ruta.map(p=>pixeles(p,0))
      const xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1])
      const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),u=Math.max(...ys)
      const escala=Math.min(Math.max(40,w-132)/Math.max(r-l,1e-7),Math.max(40,h-105)/Math.max(u-t,1e-7))
      z=limitar(Math.floor(Math.log2(escala)),minimo,18)
      x=(l+r)/2*2**z
      y=(t+u)/2*2**z
      acercar.disabled=z===maxZoom
      alejar.disabled=z===minimo
    }
    const proyectar=p=>{
      const [px,py]=pixeles(p,z)
      return [Math.round(px-x+w/2),Math.round(py-y+h/2)].join(',')
    }
    const puntos=ruta.map(proyectar).join(' ')
    buscar('.tr-base').setAttribute('points',puntos)
    buscar('.tr-tramo').setAttribute('points',puntos)
    buscar('.tr-linea').classList.toggle('tr-recta',!calle)
    for(const [id,p] of [['A',a],['B',b]]){
      const pin=buscar('[data-pin="'+id+'"]')
      pin.setAttribute('visibility',p?'visible':'hidden')
      if(p)pin.setAttribute('transform','translate('+proyectar(p)+')')
    }
  }

  function estado(){
    const imagenes=[...tiles.values()]
    const error=imagenes.some(img=>img.dataset.estado==='error')
    const cargando=imagenes.some(img=>img.dataset.estado==='pendiente')
    const texto=error?'No cargaron todas las calles. Revisá tu conexión o escribí la dirección.':cargando?'Cargando calles…':''
    if(mensaje.textContent!==texto)mensaje.textContent=texto
    reintentar.hidden=!error
  }
  function crearTile(clave){
    const img=root.ownerDocument.createElement('img')
    img.alt=''
    img.draggable=false
    img.referrerPolicy='strict-origin-when-cross-origin'
    img.dataset.estado='pendiente'
    for(const evento of ['load','error']){
      img.addEventListener(evento,()=>{
        if(tiles.get(clave)!==img)return
        img.dataset.estado=evento
        estado()
      },{once:true})
    }
    tiles.set(clave,img)
    capa.append(img)
    img.src=`https://tile.openstreetmap.org/${clave}.png`
    return img
  }
  function dibujar(){
    cuadro=0
    const w=vista.clientWidth, h=vista.clientHeight
    if(!visible||!w||!h||controlador.signal.aborted)return
    dibujarRecorrido(w,h)
    const izq=x-w/2, arriba=y-h/2, actuales=new Set()
    // Únicamente las imágenes de la vista, sin pedir niveles de zoom vecinos.
    for(let i=Math.floor(izq/lado);i*lado<izq+w;i++){
      for(let j=Math.max(0,Math.floor(arriba/lado));j*lado<arriba+h&&j<2**z;j++){
        const clave=`${z}/${envolver(i,2**z)}/${j}`
        actuales.add(clave)
        const img=tiles.get(clave)??crearTile(clave)
        img.style.left=Math.round(i*lado-izq)+'px'
        img.style.top=Math.round(j*lado-arriba)+'px'
      }
    }
    for(const [clave,img] of tiles){
      if(!actuales.has(clave)){img.remove();tiles.delete(clave)}
    }
    estado()
  }
  function mover(px,py){
    x=envolver(px,ancho(z))
    y=limitar(py,0,ancho(z))
    if(!cuadro&&visible)cuadro=requestAnimationFrame(dibujar)
  }
  function centrar(punto,zoom=z){
    if(controlador.signal.aborted||!Number.isFinite(punto?.lat)||!Number.isFinite(punto?.lon))return
    gesto=null
    z=limitar(Math.round(zoom),minimo,maxZoom)
    acercar.disabled=z===maxZoom
    alejar.disabled=z===minimo
    mover(...pixeles(punto,z))
  }
  function cambiarZoom(paso){centrar(grados(x,y,z),z+paso)}
  escuchar(acercar,'click',()=>cambiarZoom(1))
  escuchar(alejar,'click',()=>cambiarZoom(-1))
  escuchar(reintentar,'click',()=>{
    for(const [clave,img] of tiles){
      if(img.dataset.estado==='error'){img.remove();tiles.delete(clave)}
    }
    mover(x,y)
  })

  escuchar(vista,'pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||gesto)return
    gesto={id:e.pointerId,x,y,cx:e.clientX,cy:e.clientY,arrastrando:false}
    vista.setPointerCapture(e.pointerId)
  })
  escuchar(vista,'pointermove',e=>{
    if(gesto?.id!==e.pointerId)return
    const dx=e.clientX-gesto.cx, dy=e.clientY-gesto.cy
    if(!gesto.arrastrando){
      if(Math.hypot(dx,dy)<6)return
      // Un gesto vertical en la vista chica desplaza el formulario.
      if(e.pointerType==='touch'&&!dialogo.open&&Math.abs(dy)>Math.abs(dx)){gesto=null;return}
      gesto.arrastrando=true
      onStart()
    }
    mover(gesto.x-dx,gesto.y-dy)
  })
  escuchar(vista,'pointerup',e=>{
    if(gesto?.id!==e.pointerId)return
    if(!gesto.arrastrando){
      const rect=vista.getBoundingClientRect()
      onStart()
      mover(x+e.clientX-rect.left-rect.width/2,y+e.clientY-rect.top-rect.height/2)
    }
    gesto=null
    onPoint(grados(x,y,z))
  })
  function cancelar(e){
    if(gesto?.id!==e.pointerId)return
    mover(gesto.x,gesto.y)
    gesto=null
  }
  escuchar(vista,'pointercancel',cancelar)
  escuchar(vista,'lostpointercapture',cancelar)
  escuchar(vista,'keydown',e=>{
    const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}
    if(e.key==='+'||e.key==='-'){e.preventDefault();cambiarZoom(e.key==='+'?1:-1);return}
    if(!Object.hasOwn(delta,e.key))return
    e.preventDefault()
    onStart()
    const [dx,dy]=delta[e.key],paso=e.shiftKey?6:36
    mover(x+paso*dx,y+paso*dy)
    onPoint(grados(x,y,z))
  })
  const indicaciones=ayuda.textContent
  function tamano(grande){
    ajustar=!!(recorrido?.a&&recorrido?.b)
    ampliar.querySelector('span').textContent=grande?'Volver':'Ampliar'
    ampliar.setAttribute('aria-label',grande?'Volver al pedido':'Ampliar mapa')
    const pista=recorrido?'Tocá para marcar '+(root.dataset.punto==='B'?'el destino B.':'el origen A.'):indicaciones
    ayuda.textContent=grande?pista+' Al terminar, volvé al pedido.':pista
    mover(x,y)
  }
  escuchar(ampliar,'click',()=>{
    if(dialogo.open)return dialogo.close()
    dialogo.append(panel)
    dialogo.showModal()
    tamano(true)
    ampliar.focus({preventScroll:true})
  })
  escuchar(dialogo,'close',()=>{
    root.insertBefore(panel,dialogo)
    tamano(false)
    ampliar.focus({preventScroll:true})
  })
  const tam=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>mover(x,y)):null
  tam?.observe(vista)
  const obs=visible?null:new IntersectionObserver(([entrada])=>{
    visible=entrada.isIntersecting
    if(visible)mover(x,y)
  })
  obs?.observe(vista)
  centrar(centro)
  return {centrar,trazar,destruir(){
    controlador.abort()
    tam?.disconnect()
    obs?.disconnect()
    if(cuadro)cancelAnimationFrame(cuadro)
    if(dialogo.open)dialogo.close()
    tiles.clear()
  }}
}
