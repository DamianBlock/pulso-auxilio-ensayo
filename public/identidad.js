export function campoDni(trial=false){
  return trial
    ? `<label class="id-dni">DNI del cliente
         <select name="dni" required><option value="DEMO-DNI">00.000.000 · DNI de ejemplo</option></select>
         <small>En esta práctica usamos una identidad ficticia.</small></label>`
    : `<label class="id-dni">DNI del cliente
         <input name="dni" inputmode="numeric" autocomplete="off" required minlength="7" maxlength="8" pattern="[0-9]{7,8}" placeholder="7 u 8 cifras sin puntos">
         <small>Guardamos una huella del DNI. El prestador no recibe tu número.</small></label>`
}

export function documentosDemo(){
  return `<aside class="id-demo">
    <div><strong>Documentación de prueba</strong>
    <p>El cliente usa un DNI ficticio. Como prestador, podés ensayar la presentación del DNI, la licencia, la cédula y el seguro.</p></div>
    <button class="btn secondary" type="button" data-act="docs-provider">Probar ficha del prestador</button>
  </aside>`
}

const fecha=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):'Pendiente'
const hoy=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'}).format(new Date())
export function estadoDocumentos(p,pilot=false){
  const d=p?.documentation
  if(!d?.submitted)return '<p class="id-pending">Falta presentar los documentos personales y del vehículo.</p>'
  const first=[d.licencia_hasta,d.seguro_hasta].sort()[0]
  const aviso=!pilot?'':!d.valid
    ? '<small>Sin pedidos nuevos. Si hay un trabajo en curso, informá el problema a administración. Al finalizar o cancelar, renová la ficha de prueba.</small>'
    : first===hoy()?'<small>Una vigencia termina hoy en Tucumán. Desde mañana se pausarán los pedidos nuevos.</small>':''
  return `<div class="id-status ${d.valid?'':'id-pending'}">
    <strong>${d.valid?(d.example?'Documentos de ejemplo':p.approved?'Documentos revisados':'Documentos para revisar'):'Documentación vencida'}</strong>
    ${pilot&&d.example?'<small>Vehículo de ejemplo '+(d.vehiculo_ejemplo==='B'?'B':'A')+'</small>':''}
    <small>DNI, patente y cédula declarados</small>
    <small>Licencia hasta ${fecha(d.licencia_hasta)} · Seguro hasta ${fecha(d.seguro_hasta)}</small>${aviso}</div>`
}

const ejemplo=[
  ['dni','DNI · 00.000.000'],
  ['licencia','Licencia · DEMO-01 · Vence el 31/12/2099'],
  ['cedula','Cédula · DEMO-02 · Patente de ejemplo'],
  ['seguro','Seguro · DEMO-03 · Vence el 31/12/2099']
]
function adjuntosDemo(){
  return `<p>Seleccioná los cuatro documentos ficticios para practicar el envío.</p>
    ${ejemplo.map(([name,label])=>`<label class="pa-check"><input type="checkbox" required name="example_${name}" value="1">${label}</label>`).join('')}`
}
function adjuntosPiloto(d){
  const today=hoy()
  const date=(key,label)=>{
    const value=d?.[key]
    const selected=/^20\d{2}-\d{2}-\d{2}$/.test(value)&&value>=today?value:'2099-12-31'
    return `<label class="pa-field">${label}<input type="date" name="example_${key}" required min="${today}" max="2099-12-31" value="${selected}"></label>`
  }
  return `<label class="pa-field">Vehículo de prueba para llegar al lugar
    <select name="example_vehicle"><option value="A">Vehículo A</option><option value="B" ${d?.vehiculo_ejemplo==='B'?'selected':''}>Vehículo B</option></select></label>
    <small>Para simular un cambio de vehículo del mismo tipo, elegí el otro ejemplo. No cargues identificaciones reales.</small>
    <div class="pa-grid">${date('licencia_hasta','Licencia de prueba válida hasta')}${date('seguro_hasta','Seguro de prueba válido hasta')}</div>
    ${ejemplo.map(([key,label])=>`<label class="pa-check"><input type="checkbox" required name="example_${key}" value="1">${label.split(' · Vence')[0]}</label>`).join('')}`
}
const text=(name,label,attrs='')=>`<label class="pa-field">${label}<input name="doc_${name}" autocomplete="off" required ${attrs||'maxlength="32" minlength="3"'}></label>`
function camposPersonales(verification){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'}).format(new Date())
  const date='type="date" min="'+today+'"'
  return `<p>Presentá los originales al equipo de DaleGo para que coteje los datos antes de habilitarte. Guardamos las vigencias y una huella de los datos declarados.</p>
    <h3>Datos personales</h3>
    ${text('dni','DNI del prestador','inputmode="numeric" minlength="7" maxlength="8" pattern="[0-9]{7,8}" placeholder="Sin puntos"')}
    <div class="pa-grid">${text('licencia','N.º de licencia de conducir')}${text('licencia_hasta','Vencimiento de la licencia',date)}</div>
    <h3>Vehículo que usás para trabajar</h3>
    <div class="pa-grid">${text('patente','Patente','maxlength="10" minlength="6" autocapitalize="characters"')}${text('cedula','N.º de cédula de identificación')}</div>
    <div class="pa-grid">${text('seguro','N.º de póliza de seguro')}${text('seguro_hasta','Vencimiento del seguro',date)}</div>
    ${verification?'<small>Las fotos se envían desde Documentación después de guardar la ficha.</small>':`<details><summary>Revisar fotos en este dispositivo</summary>
      <p>Opcional. Podés revisar hasta cuatro imágenes de 6 MB cada una. Solo se ven en tu pantalla y no se envían al guardar la ficha.</p>
      <label class="pa-field">Elegir fotos<input type="file" data-id-preview accept="image/jpeg,image/png,image/webp" multiple></label>
      <div class="id-preview" aria-live="polite"></div>
    </details>`}`
}
export function solicitudDocumentos(p,trial,pilot=false,verification=false){
  const renovar=p?.documentation?.valid
  return `<section class="id-section"><h2>Documentación del prestador</h2>
    ${estadoDocumentos(p,pilot)}
    ${pilot?'<small>En el piloto solo se usan documentos ficticios.</small>':trial?'<small>Demo sin archivos ni datos personales. Usá los documentos de ejemplo.</small>':''}
    ${renovar?`<label class="pa-check"><input type="checkbox" name="renovar_documentos" value="1"> ${trial||pilot?'Practicar la presentación de documentos':'Actualizar mis documentos'}</label>`:''}
    <fieldset class="id-fields" data-doc-fields ${renovar?'hidden disabled':''}>
      ${pilot?adjuntosPiloto(p?.documentation):trial?adjuntosDemo():camposPersonales(verification)}
      <small>Al guardar la documentación, la ficha queda pendiente de revisión. Necesitás una nueva aprobación para recibir pedidos.</small>
    </fieldset>
  </section>`
}
export function activarDocumentos(form,on){
  const area=form.querySelector('[data-doc-fields]')
  if(!area)return
  const check=form.querySelector('[name="renovar_documentos"]')
  if(!check)return
  check.checked=on
  area.disabled=area.hidden=!on
  if(!on){
    for(const field of area.querySelectorAll('input')){
      if(field.type==='checkbox')field.checked=false
      else if(field.type==='date'&&field.name.startsWith('example_'))field.value=field.defaultValue
      else field.value=''
    }
    const vehicle=area.querySelector('[name="example_vehicle"]')
    if(vehicle)vehicle.value=vehicle.querySelector('option[selected]')?.value||'A'
    area.querySelector('.id-preview')?.replaceChildren()
  }
}
export function leerDocumentos(data,trial,pilot=false){
  if(trial||pilot){
    if(!data.has('renovar_documentos')&&!ejemplo.some(([key])=>data.has('example_'+key)))return {}
    if(ejemplo.some(([key])=>!data.has('example_'+key)))throw Error('Elegí los cuatro documentos de ejemplo.')
    const documents={example:true}
    if(pilot&&data.has('example_vehicle')){
      documents.vehiculo_ejemplo=data.get('example_vehicle')
      documents.licencia_hasta=data.get('example_licencia_hasta')
      documents.seguro_hasta=data.get('example_seguro_hasta')
    }
    return {documents}
  }
  if(!data.has('doc_dni'))return {}
  const fields=['dni','licencia','licencia_hasta','cedula','patente','seguro','seguro_hasta']
  return {documents:Object.fromEntries(fields.map(name=>[name,String(data.get('doc_'+name)??'').trim()]))}
}

// Las imágenes de referencia no tienen nombre de formulario ni se serializan.
export function revisarFotos(input){
  const output=input.closest('details').querySelector('.id-preview')
  const files=Array.from(input.files)
  output.replaceChildren()
  if(files.length>4||files.some(file=>file.size>6*1024*1024||!['image/jpeg','image/webp','image/png'].includes(file.type))){
    input.value=''
    output.textContent='Elegí hasta cuatro fotos JPG, PNG o WebP de hasta 6 MB cada una.'
    return
  }
  for(const [index,file] of files.entries()){
    const img=document.createElement('img')
    img.alt='Foto para revisar '+(index+1)
    output.append(img)
    const reader=new FileReader()
    reader.onload=()=>{if(img.isConnected)img.src=reader.result}
    reader.onerror=()=>img.replaceWith('No se pudo abrir una de las imágenes.')
    reader.readAsDataURL(file)
  }
}
