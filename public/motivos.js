// El catálogo es local. Lo que se escribe no sale del formulario para sugerir frases.
function frases(service,type){
  const vehiculo=(general,auto,moto)=>type==='moto'?moto:type==='car'?auto:general
  const opciones={
    tire:['Pinché una rueda','Pierde aire','Se rompió la cubierta',vehiculo('Necesito un cambio','Tengo auxilio','Uso cámara')],
    battery:['No arranca','Batería descargada','Tablero apagado',vehiculo('Hace clic','Necesito un puente','Falla el arranque eléctrico')],
    fuel:['Sin combustible','Nafta súper','Nafta premium',vehiculo('Necesito una carga','Gasoil','Necesito 2 litros')],
    tow:['Necesito una grúa','Traslado al taller','No se mueve',vehiculo('No arranca','Rueda trabada','Se cortó la cadena')],
    mechanic:['No arranca','Se apagó en marcha','Hace ruido',vehiculo('Pierde aceite','Falla el embrague','Se salió la cadena')],
    maintenance:['Cambio de aceite','Cambio de filtros','Revisar frenos',vehiculo('Control general','Revisar correas','Ajustar la cadena')],
    locksmith:['Perdí la llave','Se trabó la llave','Se rompió la llave',vehiculo('Necesito una copia','La llave quedó adentro','No abre el asiento')],
    parts:['Necesito un repuesto','Juego de espejos','Una batería',vehiculo('Filtro de aceite','Dos escobillas','Un kit de transmisión')],
    electrical:['No arranca','Fallan las luces','Saltó un fusible',vehiculo('Falla el tablero','No anda el cierre central','No andan los guiños')],
    scan:['Luz de motor','Falla la inyección','No arranca',vehiculo('Alerta en el tablero','Luz de airbag','Luz de ABS')],
    wash:['Lavado exterior','Limpiar llantas','Quitar barro',vehiculo('Lavado completo','Aspirar el interior','Lavar guardabarros')],
    accessories:['Soporte de celular','Cargador USB','Ya tengo el accesorio',vehiculo('Instalar luces','Cámara de retroceso','Instalar un baúl')]
  }
  return Object.hasOwn(opciones,service)?opciones[service]:[]
}

const normalizar=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
const palabras=s=>' '+normalizar(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '

// Completar «mi moto no arr» conserva el prefijo escrito y agrega solo «anca».
function propuesta(texto,frase){
  if(palabras(texto).includes(palabras(frase)))return {valor:texto,incluida:true}
  const inicio=normalizar(frase)
  const final=normalizar(texto).slice(-inicio.length)
  for(const m of final.matchAll(/[\p{L}\p{N}]+/gu)){
    const parte=final.slice(m.index)
    if(parte.length<2||!inicio.startsWith(parte))continue
    if(/[\p{L}\p{N}]/u.test(normalizar(texto).at(-parte.length-1)||''))continue
    return {valor:texto+frase.slice(parte.length),completa:true}
  }
  const separador=!texto.trim()||/\s$/u.test(texto)?'':/[.!?,:]$/u.test(texto)?' ':'. '
  return {valor:texto+separador+frase}
}

// Solo se insertan las frases fijas del catálogo, nunca el texto de la persona.
export function motivosHTML(service,type,description=''){
  const lista=frases(service,type)
  if(!lista.length)return ''
  return `<div class="motivos" role="group" aria-label="Motivos frecuentes">
    <span>Tocá para completar el motivo</span>
    <div class="motivos-opciones">${lista.map(frase=>{
      const {incluida,completa}=propuesta(description,frase)
      return `<button type="button" data-motivo aria-disabled="${!!incluida}" data-completa="${!!completa}">${frase}</button>`
    }).join('')}</div>
    <small role="status"></small>
  </div>`
}

const servicios=new WeakMap()
export function refrescarMotivos(form){
  const service=servicios.get(form)
  if(!service)return
  const {description,vehicle_type}=form.elements
  const opciones=frases(service,vehicle_type.value)
  const grupo=form.querySelector('.motivos')
  grupo.querySelectorAll('[data-motivo]').forEach((boton,i)=>{
    const frase=opciones[i]
    if(boton.textContent!==frase)boton.textContent=frase
    const {incluida,completa}=propuesta(description.value,frase)
    boton.setAttribute('aria-disabled',String(!!incluida))
    boton.dataset.completa=String(!!completa)
  })
  grupo.querySelector('[role="status"]').textContent=''
}

export function conectarMotivos(form,service){
  const grupo=form?.querySelector('.motivos')
  if(!grupo?.addEventListener||servicios.has(form))return
  servicios.set(form,service)
  const campo=form.elements.description
  campo.addEventListener('input',()=>refrescarMotivos(form))
  form.addEventListener('change',e=>{
    // El formulario puede ajustar también el ejemplo al cambiar de vehículo.
    if(e.target.name==='vehicle_type')queueMicrotask(()=>refrescarMotivos(form))
  })
  grupo.addEventListener('click',e=>{
    const boton=e.target.closest('[data-motivo]')
    if(!boton)return
    const frase=boton.textContent
    const {valor,incluida}=propuesta(campo.value,frase)
    if(incluida)return
    const aviso=grupo.querySelector('[role="status"]')
    if(campo.maxLength>=0&&valor.length>campo.maxLength){
      aviso.textContent='No entra la frase completa. Acortá el motivo para agregarla.'
      return
    }
    campo.value=valor
    campo.dispatchEvent(new Event('input',{bubbles:true}))
    aviso.textContent='Se agregó '+frase+'.'
  })
  refrescarMotivos(form)
}
