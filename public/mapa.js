// Mapa mínimo de OpenStreetMap para marcar un punto: se mueve el mapa bajo el puntero.
const T=256
const aPixel=(lat,lon,z)=>{
  const s=Math.sin(lat*Math.PI/180),m=T*2**z
  return [(lon+180)/360*m,(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*m]
}
const aGrados=(x,y,z)=>{
  const m=T*2**z
  return [Math.atan(Math.sinh(Math.PI*(1-2*y/m)))*180/Math.PI,x/m*360-180]
}

export function elegirPunto(centro){
  return new Promise(resolve=>{
    const d=document.createElement('dialog')
    d.className='mapa'
    d.innerHTML=`<p>Mové el mapa hasta que la punta del puntero quede donde estás.</p>
      <div class="mapa-vista"><div class="mapa-capa"></div><span class="mapa-puntero">📍</span>
      <span class="mapa-zoom"><button type="button" data-z="1" aria-label="Acercar">+</button><button type="button" data-z="-1" aria-label="Alejar">−</button></span>
      <a class="mapa-credito" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></div>
      <button type="button" class="btn" data-ok>Usar este punto</button><button type="button" class="btn secondary" data-no>Cancelar</button>`
    document.body.append(d)
    d.showModal()
    const vista=d.querySelector('.mapa-vista'),capa=d.querySelector('.mapa-capa')
    let z=16,[x,y]=aPixel(centro.lat,centro.lon,z),previo=null
    function dibujar(){
      const w=vista.clientWidth,h=vista.clientHeight,izq=x-w/2,arriba=y-h/2,visibles=new Set()
      for(let i=Math.floor(izq/T);i*T<izq+w;i++)for(let j=Math.floor(arriba/T);j*T<arriba+h;j++){
        const clave=z+'/'+i+'/'+j
        visibles.add(clave)
        let img=capa.querySelector(`[data-k="${clave}"]`)
        if(!img){
          img=new Image()
          img.dataset.k=clave
          img.alt=''
          img.draggable=false
          // OpenStreetMap exige saber desde qué sitio se piden las imágenes.
          img.referrerPolicy='strict-origin-when-cross-origin'
          img.src=`https://tile.openstreetmap.org/${clave}.png`
          capa.append(img)
        }
        img.style.left=Math.round(i*T-izq)+'px'
        img.style.top=Math.round(j*T-arriba)+'px'
      }
      for(const img of [...capa.children])if(!visibles.has(img.dataset.k))img.remove()
    }
    vista.addEventListener('pointerdown',e=>{
      if(e.target.closest('button,a'))return
      previo=[e.clientX,e.clientY]
      vista.setPointerCapture(e.pointerId)
    })
    vista.addEventListener('pointermove',e=>{
      if(!previo)return
      x-=e.clientX-previo[0];y-=e.clientY-previo[1]
      previo=[e.clientX,e.clientY]
      dibujar()
    })
    for(const tipo of ['pointerup','pointercancel'])vista.addEventListener(tipo,()=>previo=null)
    const cerrar=valor=>{d.close();d.remove();resolve(valor)}
    d.addEventListener('cancel',e=>{e.preventDefault();cerrar(null)})
    d.addEventListener('click',e=>{
      e.stopPropagation()
      const paso=e.target.closest('[data-z]')
      if(paso){
        const nuevo=Math.min(19,Math.max(11,z+Number(paso.dataset.z))),f=2**(nuevo-z)
        x*=f;y*=f;z=nuevo;dibujar()
      }else if(e.target.closest('[data-ok]')){
        const [lat,lon]=aGrados(x,y,z)
        cerrar({lat,lon})
      }else if(e.target.closest('[data-no]'))cerrar(null)
    })
    dibujar()
  })
}
