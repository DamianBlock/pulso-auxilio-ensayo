import {montarMapa} from './mapa.js'

const controls=new WeakMap()
const generated=new WeakMap()
const radians=Math.PI/180
export function distanceM(a,b){
  const h=Math.sin((a.lat-b.lat)*radians/2)**2+
    Math.cos(a.lat*radians)*Math.cos(b.lat*radians)*Math.sin((a.lon-b.lon)*radians/2)**2
  return 12742017.6*Math.asin(Math.sqrt(Math.min(1,h)))
}
export function nearestZone(point,zones){
  if(![point.lat,point.lon].every(Number.isFinite)||Math.abs(point.lat)>90||Math.abs(point.lon)>180)return
  return zones.map(zone=>({zone,m:distanceM(point,zone)}))
    .filter(({zone,m})=>m<=zone.radius_km*1000).sort((a,b)=>a.m-b.m)[0]?.zone
}
export const pointText=p=>p.lat.toFixed(5)+', '+p.lon.toFixed(5)
const reason={
  1:'El permiso está bloqueado. Habilitá Ubicación en los permisos del sitio.',
  2:'El teléfono no pudo determinar tu ubicación.',
  3:'La búsqueda tardó demasiado. Volvé a intentar.'
}

// Solo se solicita una calle al elegir GPS o tocar Buscar dirección.
// Las sucesivas lecturas del teléfono no se transmiten al geocodificador.
export async function reverseStreet(point,signal){
  const params=new URLSearchParams({lat:point.lat.toFixed(4),lon:point.lon.toFixed(4),limit:'5'})
  const result=await fetch('https://photon.komoot.io/reverse?'+params,{
    credentials:'omit',referrerPolicy:'strict-origin-when-cross-origin',signal
  })
  if(!result.ok)throw Error('Sin respuesta de direcciones')
  const {features}=await result.json()
  for(const {geometry,properties:p} of features||[]){
    const [lon,lat]=geometry?.coordinates||[]
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||distanceM(point,{lat,lon})>100)continue
    const road=p?.street||(p?.osm_key==='highway'&&p.name)
    if(typeof road!=='string'||!road.trim())continue
    return [road,p.housenumber,p.city||p.district].filter(Boolean).join(' ').trim().slice(0,200)
  }
  return ''
}

export function chooseZone(form,draft){
  const ui=controls.get(form)
  ui?.reset()
  delete form.dataset.locating
  draft.zone_id=form.elements.zone_id.value
  draft.lat=draft.lon=null
  form.querySelector('#geoStatus').textContent='La búsqueda usa el centro de la localidad como referencia.'
}

export function conectarUbicacion(form,draft,zones,{mapFactory=montarMapa,reverse=reverseStreet,onOrigin=()=>{}}={}){
  const picker=form.elements.zone_id, address=form.elements.address
  const status=form.querySelector('#geoStatus'),button=form.querySelector('[data-act="gps"]')
  const find=form.querySelector('[data-calle]'),hint=form.querySelector('[data-direccion]')
  const label=form.querySelector('[data-gps-label]'),pointLabel=form.querySelector('[data-coords]')
  let map,watch,search,firstFix=false,selected=null
  const zone=()=>zones.find(z=>z.id===picker.value)
  const active=()=>form.isConnected&&controls.get(form)===ctl
  const updateButton=value=>{
    if(label)label.textContent=value?'Detener GPS':'Usar GPS en vivo'
    button?.setAttribute?.('aria-pressed',String(value))
    const rapido=form.querySelector('[data-gps-rapido]')
    if(rapido){
      rapido.textContent=value?'Detener GPS':'Usar mi GPS'
      form.querySelector('[data-act="gps-inicio"]')?.setAttribute?.('aria-pressed',String(value))
    }
  }
  function stop(){
    const current=watch
    watch=null
    delete form.dataset.locating
    if(current?.id!=null)current.source.clearWatch?.(current.id)
    updateButton(false)
  }
  function abort(){
    search?.abort()
    search=null
    if(find)find.disabled=false
  }
  function addressValue(value){
    if(!address)return
    generated.set(draft,value)
    address.value=value
  }
  function manual(){
    return address?.value.trim()&&address.value!==generated.get(draft)
  }
  function reset(){
    stop()
    abort()
    if(!manual())addressValue('')
    if(hint)hint.textContent=''
    if(pointLabel)pointLabel.textContent=''
    selected=null
    if(zone())map?.centrar(zone(),14)
    onOrigin(null)
  }
  async function lookup(point){
    if(!address||manual())return
    abort()
    const request=search=new AbortController()
    const timeout=setTimeout(()=>request.abort(),7500)
    if(hint)hint.textContent='Buscando la calle del punto marcado…'
    if(find)find.disabled=true
    let street=''
    try{street=await reverse(point,request.signal)}catch{}finally{clearTimeout(timeout)}
    if(search!==request||!active())return
    search=null
    if(find)find.disabled=false
    if(manual()||!selected||distanceM(selected,point)>35)return
    if(street)addressValue(street)
    hint.textContent=street?'Dirección aproximada. Verificá la altura y agregá una referencia.':
      'No encontramos la calle. Podés usar el punto marcado o escribir una referencia.'
  }
  function setPoint(p,gps=false){
    const match=nearestZone(p,zones)
    picker.value=draft.zone_id=match?.id||''
    form.dataset.dirty='1'
    if(!match){
      abort()
      draft.lat=draft.lon=null
      selected=null
      if(!manual())addressValue('')
      if(pointLabel)pointLabel.textContent=''
      if(hint)hint.textContent=''
      status.textContent='Estás fuera de cobertura. Marcá el vehículo en una zona habilitada o elegí otra localidad.'
      onOrigin(null)
      return false
    }
    const moved=!selected||distanceM(selected,p)>35
    draft.lat=p.lat
    draft.lon=p.lon
    if(pointLabel)pointLabel.textContent=pointText(p)
    if(moved||!gps){
      abort()
      selected={...p}
      if(!manual())addressValue('Punto de encuentro · '+pointText(p))
      if(hint)hint.textContent=manual()?'Conservamos tu texto. Revisá que coincida con el punto.':'Podés buscar la calle o escribir una referencia.'
    }else if(!manual()&&address?.value.startsWith('Punto de encuentro · ')){
      addressValue('Punto de encuentro · '+pointText(p))
    }
    onOrigin(p,gps)
    return true
  }
  function locate(source){
    if(watch){
      stop()
      status.textContent=draft.lat!=null?'GPS detenido. Conservamos el último punto.':'GPS detenido. Elegí un punto en el mapa.'
      return
    }
    reset()
    draft.lat=draft.lon=null
    const session=watch={source}
    firstFix=true
    form.dataset.locating='1'
    status.textContent='Buscando ubicación…'
    updateButton(true)
    function failed(error){
      if(!active()||watch!==session)return
      stop()
      status.textContent='Sin acceso a tu GPS. '+(reason[error?.code]||'')+
        (draft.lat!=null?' Se conservó el último punto.':' Marcá el punto en el mapa o ingresá la dirección.')
    }
    function located({coords,timestamp}){
      if(!active()||watch!==session)return
      if(timestamp&&timestamp<session.timestamp)return
      if(timestamp)session.timestamp=timestamp
      const point={lat:coords.latitude,lon:coords.longitude}
      delete form.dataset.locating
      if(!setPoint(point,true)){
        stop()
        status.textContent='El GPS indica que estás fuera de cobertura. Elegí una localidad si el vehículo está en otra zona.'
        return
      }
      map?.centrar(point,firstFix?17:undefined)
      const accuracy=Number.isFinite(coords.accuracy)?' · Precisión aprox. '+Math.round(coords.accuracy)+' m':''
      status.textContent='GPS activo'+accuracy+'. Mové el mapa para ajustar el punto.'
      if(firstFix)lookup(point)
      firstFix=false
      if(!source.watchPosition){stop();status.textContent='GPS activo al tomar el punto'+accuracy+'.'}
    }
    const options={enableHighAccuracy:true,maximumAge:0,timeout:16000}
    try{
      if(source?.watchPosition){
        session.id=source.watchPosition(located,failed,options)
        if(watch!==session&&session.id!=null)source.clearWatch?.(session.id)
      }else if(source?.getCurrentPosition)source.getCurrentPosition(located,failed,options)
      else failed()
    }catch{failed()}
  }
  function pause(){
    if(watch){
      stop()
      status.textContent=draft.lat!=null?'GPS detenido. Se usará el punto marcado.':'GPS detenido. Podés activarlo nuevamente.'
    }
    abort()
    if(hint?.textContent?.includes('Buscando la calle'))hint.textContent='Revisá la dirección antes de confirmar.'
  }
  function destroy(){
    pause()
    map?.destruir()
    controls.delete(form)
  }
  const ctl={reset,locate,pause,destroy,example(value){addressValue(value)},marcar(point,text){
    pause()
    if(!setPoint(point))return false
    if(text)addressValue(text)
    map?.centrar(point,15)
    status.textContent='Origen marcado. Verificá el punto de encuentro.'
    return true
  }}
  controls.set(form,ctl)
  const container=form.querySelector('[data-mapa]')
  if(form.addEventListener&&container){
    const center=draft.lat!=null?{lat:draft.lat,lon:draft.lon}:zone()||zones[0]
    if(draft.lat!=null)selected={...center}
    map=mapFactory(container,center,point=>{
      if(!active())return
      pause()
      if(setPoint(point))status.textContent='Punto marcado. Verificá la dirección antes de continuar.'
    },pause)
    address.addEventListener('input',()=>{
      abort()
      generated.delete(draft)
      hint.textContent=''
    })
    find.addEventListener('click',()=>{
      if(!active())return
      if(manual()&&!confirm('¿Reemplazar la dirección escrita por la del punto marcado?'))return
      pause()
      const point=selected?{lat:draft.lat,lon:draft.lon}:zone()
      if(!point)return
      if(!selected&&!setPoint({lat:point.lat,lon:point.lon}))return
      addressValue('Punto de encuentro · '+pointText(point))
      lookup(point)
    })
  }
  return ctl
}

export function locateRequest(form,draft,zones,source){
  const current=controls.get(form)
  // En navegadores sin seguimiento, un nuevo intento reemplaza el anterior.
  if(!source?.watchPosition)current?.pause()
  const controller=current||conectarUbicacion(form,draft,zones)
  controller.locate(source)
}
