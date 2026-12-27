import {mapaHTML,montarMapa} from './mapa.js'
import {conectarUbicacion,distanceM,pointText} from './ubicacion.js'

// El trazado sólo vive mientras existe el borrador. No viaja con el pedido.
const trazados=new WeakMap()
const punto=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180
const origen=d=>punto(d)?{lat:d.lat,lon:d.lon}:null
const destino=d=>origen({lat:d.destination_lat,lon:d.destination_lon})
const km=m=>(m/1000).toLocaleString('es-AR',{maximumFractionDigits:2})+' km'
const opciones=signal=>({signal,credentials:'omit',referrerPolicy:'strict-origin-when-cross-origin',redirect:'error'})
const valida=(m,recta)=>Number.isInteger(m)&&m>=Math.round(recta)&&m<=Math.min(500000,recta*5+2000)
export function distanciaTraslado(d){
  const a=origen(d),b=destino(d)
  if(!a||!b)return ''
  const recta=distanceM(a,b)
  if(recta<20||recta>500000)return ''
  return valida(d.route_m,recta)?km(d.route_m)+' por calles':km(recta)+' en línea recta'
}
export function validarTraslado(d){
  if(!origen(d))throw Error('Marcá el origen A en el mapa o usá el GPS.')
  if(!destino(d))throw Error('Marcá el destino B en el mapa o buscá la dirección.')
  if(!distanciaTraslado(d))throw Error('Elegí un destino entre 20 m y 500 km del origen.')
}
export async function buscarCalles(texto,cerca,signal){
  const q=texto.trim()
  if(q.length<3)throw Error('Escribí una calle o un lugar para buscar.')
  const query=new URLSearchParams({q,limit:'5',lat:cerca.lat.toFixed(3),lon:cerca.lon.toFixed(3)})
  const resp=await fetch('https://photon.komoot.io/api/?'+query,opciones(signal))
  if(!resp.ok)throw Error('No se pudo buscar. Podés elegir el punto en el mapa.')
  const {features}=await resp.json()
  const resultados=[]
  for(const f of Array.isArray(features)?features.slice(0,5):[]){
    const [lon,lat]=f?.geometry?.coordinates||[],p=f?.properties
    const label=[...new Set([p?.name,p?.street,p?.housenumber,p?.city||p?.district,p?.state].filter(x=>typeof x==='string'&&x.trim()))].join(' · ').slice(0,200)
    if(punto({lat,lon})&&distanceM(cerca,{lat,lon})<=500000&&label.length>=3)resultados.push({lat,lon,label})
  }
  return resultados
}

export async function calcularRuta(a,b,signal){
  const par=p=>p.lon.toFixed(4)+','+p.lat.toFixed(4)
  const url='https://router.project-osrm.org/route/v1/driving/'+par(a)+';'+par(b)+'?overview=simplified&geometries=geojson&steps=false&alternatives=false'
  const r=await fetch(url,opciones(signal))
  if(!r.ok)throw Error('Sin ruta')
  const data=await r.json(),ruta=data.routes?.[0],coords=ruta?.geometry?.coordinates
  if(data.code!=='Ok'||!Array.isArray(coords)||coords.length<2||coords.length>20000||!Number.isFinite(ruta.distance))throw Error('Ruta no válida')
  const puntos=coords.map(([lon,lat])=>({lat,lon}))
  if(!puntos.every(punto)||distanceM(a,puntos[0])>200||distanceM(b,puntos.at(-1))>200)throw Error('Revisá las calles')
  const recta=distanceM(a,b),m=Math.round(ruta.distance)
  if(m<recta-35||!valida(Math.max(m,Math.round(recta)),recta))throw Error('Distancia no válida')
  return {m:Math.max(m,Math.round(recta)),puntos}
}

export function trasladoHTML(d,localidades,esc,icon){
  return `<section class="card stack geo-card traslado" id="ubicacion" aria-labelledby="geoTitle">
    <h2 id="geoTitle">¿Hasta dónde va la grúa?</h2>
    <label>Localidad de origen<select name="zone_id" required><option value="">Elegí una localidad</option>${localidades}</select></label>
    <div class="tr-puntos">
    ${['A','B'].map((id,i)=>`<div class="tr-punto">
      <button type="button" data-elegir="${id}" aria-pressed="${!i}" aria-label="Marcar ${i?'destino':'origen'} en el mapa">${id}</button>
      <label for="tr-${id}">${i?'Destino · taller o dirección':'Origen · dónde está el vehículo'}</label>
      <input id="tr-${id}" name="${i?'destination_address':'address'}" value="${esc(i?d.destination_address:d.address)}" required minlength="3" maxlength="200" autocomplete="off" placeholder="${i?'Calle, altura y ciudad':'Ubicación o referencia'}">
      <button type="button" data-buscar="${id}" aria-label="Buscar ${i?'destino':'origen'} por dirección">Buscar</button>
    </div>`).join('')}
    </div>
    <div data-resultados aria-live="polite"></div>
    <div class="tr-modos">
      <button type="button" class="btn dark" data-act="gps" aria-describedby="gpsPrivacy" aria-pressed="false">${icon('gps',18)} <span data-gps-label>Usar GPS en vivo</span></button>
      <button type="button" class="link" data-centro>Usar centro</button>
    </div>
    <small id="gpsPrivacy">El GPS ubica el origen y se detiene al marcar el destino o revisar. Al buscar, Photon recibe la dirección o el punto aproximado. Usá solo datos de prueba en la demo.</small>
    <small id="geoStatus" role="status">${origen(d)?'Origen marcado.':'Elegí dónde está el vehículo.'}</small>
    <div class="tr-selector" role="group" aria-label="Punto para marcar en el mapa">
      <button type="button" data-modo="A" aria-pressed="true">A · Origen</button>
      <button type="button" data-modo="B" aria-pressed="false">B · Destino</button>
    </div>
    ${mapaHTML(true)}
    <div class="tr-modos"><small data-coords>${origen(d)?pointText(d):''}</small><button type="button" class="link" data-calle>Buscar calle de origen</button></div>
    <small data-direccion role="status"></small>
    <div class="tr-resumen">
      <div><small>Traslado de A a B</small><strong data-distancia aria-live="polite"></strong></div>
      <button type="button" class="btn" data-ruta>Calcular por calles</button>
    </div>
    <small data-estado-ruta role="status"></small>
    <small>Al calcular por calles, OSRM recibe ambos puntos redondeados. La línea punteada solo indica distancia directa. La ruta en auto es orientativa para una grúa.</small>
  </section>`
}
let proximaConsulta=0
export function conectarTraslado(form,d,zones,{mapFactory=montarMapa,consultar=calcularRuta,buscar=buscarCalles}={}){
  const el=s=>form.querySelector(s)
  const entrada=id=>id==='A'?form.elements.address:form.elements.destination_address
  const zona=()=>zones.find(z=>z.id===form.elements.zone_id.value)||zones[0]
  const estado=el('[data-estado-ruta]'),boton=el('[data-ruta]'),lista=el('[data-resultados]')
  let mapa,modo='A',a=origen(d),b=destino(d),ruta=trazados.get(d),consulta,busqueda
  const vida=new AbortController()
  const on=(node,tipo,fn)=>node.addEventListener(tipo,fn,{signal:vida.signal})
  function pintar(ajustar=false){
    mapa?.trazar(a,b,ruta?.puntos,ajustar)
    const dist=a&&b?distanciaTraslado(d):''
    el('[data-distancia]').textContent=dist||(!a?'Falta marcar el origen':!b?'Falta marcar el destino':'Revisá la distancia')
    boton.disabled=!dist||!!consulta
    boton.textContent=consulta?'Calculando…':ruta?'Ver recorrido':'Calcular por calles'
  }
  function limpiar(){
    consulta?.abort()
    consulta=null
    ruta=null
    delete d.route_m
    trazados.delete(d)
    estado.textContent=''
  }
  function cancelarBusqueda(){
    busqueda?.abort()
    busqueda=null
    lista.replaceChildren()
  }
  function elegir(id){
    if(id==='B')base.pause()
    cancelarBusqueda()
    modo=id
    for(const k of ['A','B'])for(const attr of ['elegir','modo'])el('[data-'+attr+'="'+k+'"]').setAttribute('aria-pressed',String(id===k))
    el('[data-mapa]').dataset.punto=id
    el('.mapa-ayuda').textContent='Tocá el mapa para marcar '+(id==='A'?'el origen A.':'el destino B.')+' Ampliá para mover el mapa en cualquier dirección.'
  }
  function marcarB(p,label){
    base.pause()
    cancelarBusqueda()
    limpiar()
    b={lat:p.lat,lon:p.lon}
    d.destination_lat=p.lat
    d.destination_lon=p.lon
    entrada('B').value=label||'Destino · '+pointText(p)
    form.dataset.dirty='1'
    pintar(!!a)
    estado.textContent=a&&!distanciaTraslado(d)?'El destino debe quedar entre 20 m y 500 km del origen.':'Verificá el destino B. Podés agregar una referencia.'
  }
  const base=conectarUbicacion(form,d,zones,{
    mapFactory(root,centro,marcarA,inicio){
      mapa=mapFactory(root,centro,p=>{
        if(modo==='B')marcarB(p)
        else marcarA(p)
      },()=>{cancelarBusqueda();inicio()})
      return mapa
    },
    onOrigin(p,gps){
      limpiar()
      a=p?{lat:p.lat,lon:p.lon}:null
      pintar(!gps&&!!a&&!!b)
    }
  })
  for(const id of ['A','B']){
    const input=entrada(id)
    on(input,'focus',()=>elegir(id))
    on(input,'input',()=>{cancelarBusqueda();estado.textContent='Para cambiar el punto, buscá la dirección o marcalo en el mapa. Verificá que coincida con la referencia.'})
    for(const k of ['elegir','modo'])on(el('[data-'+k+'="'+id+'"]'),'click',()=>{
      elegir(id)
      const p=id==='A'?a:b
      if(p)mapa.centrar(p,15)
      else if(id==='B')mapa.centrar(a||zona(),13)
      else mapa.centrar(zona(),14)
      if(k==='elegir')el('[data-modo="A"]').scrollIntoView({block:'center'})
    })
    const accion=el('[data-buscar="'+id+'"]')
    on(input,'keydown',e=>{if(e.key==='Enter'){e.preventDefault();accion.click()}})
    on(accion,'click',async()=>{
      elegir(id)
      base.pause()
      const req=busqueda=new AbortController()
      const timer=setTimeout(()=>req.abort(),8000)
      lista.textContent='Buscando dirección…'
      try{
        const opciones=await buscar(input.value,a||zona(),req.signal)
        if(busqueda!==req)return
        lista.textContent=opciones.length?'Elegí una coincidencia':'Sin coincidencias cercanas. Agregá la localidad o marcá el punto.'
        for(const lugar of opciones){
          const item=form.ownerDocument.createElement('button')
          item.type='button'
          item.textContent=lugar.label
          item.addEventListener('click',()=>{
            cancelarBusqueda()
            if(id==='B')marcarB(lugar,lugar.label)
            else base.marcar({lat:lugar.lat,lon:lugar.lon},lugar.label)
          })
          lista.append(item)
        }
      }catch{
        if(busqueda===req)lista.textContent='Revisá la dirección o elegí el punto en el mapa.'
      }finally{clearTimeout(timer);if(busqueda===req)busqueda=null}
    })
  }
  on(el('[data-act="gps"]'),'click',()=>elegir('A'))
  on(el('[data-centro]'),'click',()=>{
    elegir('A')
    const z=zona()
    base.marcar({lat:z.lat,lon:z.lon},'Centro de '+z.name)
  })
  on(form.elements.zone_id,'change',()=>elegir('A'))
  on(boton,'click',async()=>{
    if(!a||!b||consulta)return
    base.pause()
    if(ruta){pintar(true);return}
    if(Date.now()<proximaConsulta){estado.textContent='Esperá un segundo y volvé a calcular.';return}
    proximaConsulta=Date.now()+1100
    const req=consulta=new AbortController()
    const timer=setTimeout(()=>req.abort(),9000)
    pintar()
    estado.textContent='Buscando una ruta por calles…'
    try{
      const datos=await consultar(a,b,req.signal)
      if(consulta!==req)return
      ruta=datos
      trazados.set(d,ruta)
      d.route_m=ruta.m
      estado.textContent='Recorrido estimado por OSRM · © OpenStreetMap. El prestador confirma condiciones y precio.'
    }catch{
      if(consulta===req)estado.textContent='No se pudo trazar por calles. Podés reintentar o pedir propuestas con la distancia directa.'
    }finally{
      clearTimeout(timer)
      if(consulta===req){consulta=null;pintar(true)}
    }
  })
  elegir(a&&!b?'B':'A')
  pintar(true)
  function pause(){
    base.pause()
    cancelarBusqueda()
    if(consulta){limpiar();pintar()}
  }
  return {pause,destroy(){pause();vida.abort();base.destroy()},
    validar(){
      if(consulta)throw Error('Esperá el cálculo del recorrido.')
      validarTraslado(d)
    },
    example(){
      const z=zona()
      if(!a&&entrada('A').value.trim()||!b&&entrada('B').value.trim()){
        estado.textContent='Buscá las direcciones que escribiste o marcalas en el mapa antes de revisar.'
        return
      }
      if(!a)base.marcar({lat:z.lat,lon:z.lon},'Punto de prueba · '+z.name)
      if(!b)marcarB({lat:a.lat-.021,lon:a.lon+.013},'Taller de ejemplo')
      elegir('B')
      pintar(true)
    }}
}
