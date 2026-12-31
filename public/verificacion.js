import {icon} from './icons.js'

const base='/api/verificacion'
const estados={missing:'Falta presentar',pending:'En revisión',approved:'Aprobado',rejected:'Corregir',expired:'Vencido'}
const roles={provider:'Prestador',driver:'Cliente'}
const hoy=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Tucuman'}).format(new Date())
const fecha=date=>date.split('-').reverse().join('/')
const etiqueta=(text,style='')=>`<span class="dv-state ${style}">${text}</span>`
const pendiente=item=>item.status==='pending'
const alerta=item=>Number.isInteger(item.alert)
const revisar=item=>item.revision&&(pendiente(item)||item.status==='approved')
const fallo='<p class="dv-error" role="alert"></p>'
function vigencia(item,esc){
  if(!item.date)return ''
  const dias=item.days??item.alert
  const aviso=!alerta(item)?'':dias<0?' · Vencido':dias===0?' · Vence hoy':dias===1?' · Vence mañana':` · Faltan ${dias} días`
  return `<small class="${aviso?'dv-warning':''}">${icon('clock',15)} Vencimiento ${esc(fecha(item.date)+aviso)}</small>`
}

function contacto(channel,view,ctx){
  const sms=channel==='sms',nombre=sms?'Celular':'Correo electrónico'
  const confirmado=view.contacts[channel]
  if(!sms&&view.accountEmail)return `<section class="dv-contact">
    <div class="dv-row"><h3>Correo de tu cuenta</h3>${confirmado?etiqueta('Verificado','approved'):etiqueta('Sin verificar')}</div>
    ${confirmado?'<p>Ya lo verificaste con el código de tu cuenta.</p>':'<p>Usá una casilla propia. El código llegará a tu correo real.</p><button type="button" class="btn secondary" data-act="vincular">Vincular correo</button>'}
  </section>`
  const numero=sms&&!view.simulation&&ctx.state.user.phone
  return `<section class="dv-contact">
    <div class="dv-row"><h3>${nombre}</h3>${confirmado?etiqueta('Verificado','approved'):etiqueta('Sin verificar')}</div>
    ${numero?`<p>${ctx.esc(numero)}</p>`:''}
    ${confirmado?'':`<form method="post" data-contact="${channel}">
      ${!sms&&!view.simulation?'<label>Tu correo<input name="email" required type="email" autocomplete="email" maxlength="254" placeholder="nombre@ejemplo.com"></label>':''}
      <button class="btn secondary" type="submit">${view.simulation?'Simular envío':sms?'Recibir código por SMS':'Recibir código por correo'}</button>
      <button type="button" class="link" data-code>Ya tengo el código</button>
      ${fallo}</form>
    <form method="post" data-verify="${channel}" hidden>
      <p role="status"></p>
      <label>Código de 8 dígitos<input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8"></label>
      <div class="dv-row"><button class="btn">Verificar</button>
      <button type="button" class="link" data-resend>Volver al envío</button></div>
      ${fallo}</form>`}
  </section>`
}

function introducirCodigo(form,texto){
  const verify=form.closest('.dv-contact').querySelector('[data-verify]')
  form.hidden=true
  verify.hidden=false
  verify.querySelector('.dv-error').textContent=''
  verify.querySelector('[role="status"]').textContent=texto
  verify.elements.code.focus()
}

function foto(item){
  const selfie=item.key==='selfie'
  const elegir=(texto,capture='')=>`<label class="btn secondary dv-select">${texto}
    <input type="file" data-image accept="image/jpeg,image/png,image/webp" ${capture}></label>`
  return `<p>${selfie?'Sacate una selfie de frente, con buena luz y sin filtros. Gestión comparará tu cara con la foto del DNI.':'Mostrá el documento o el vehículo completo, bien enfocado y sin reflejos.'}</p>
    <div class="dv-actions">${elegir('Tomar foto',selfie?'capture="user"':'capture="environment"')}${elegir('Elegir archivo')}</div>
    <small>JPG, PNG o WebP de hasta 15 MB. Revisá la imagen antes de enviarla a Gestión.</small>
    <img data-preview hidden alt="Vista previa del archivo que vas a enviar">`
}
function formArchivo(item,sim){
  const vencimiento=item.fixedDate?'<small>El vencimiento se toma de <a class="link" href="#profile">Mi ficha</a>. Actualizalo allí antes de renovar.</small>':
    item.expires||item.optionalDate?`<label>Vencimiento${item.optionalDate?' (si figura en el documento)':''}
      <input type="date" name="date" min="${hoy()}" max="2099-12-31" ${item.optionalDate?'':'required'}></label>`:''
  return `<form method="post" data-upload>
    ${vencimiento}
    ${sim?'<p>Se presentará un ejemplo ficticio, sin subir archivos.</p>':foto(item)}
    ${item.status==='approved'?'<p class="dv-warning">Si reemplazás el archivo, vas a necesitar otra aprobación.</p>':''}
    <div class="dv-row">
      <button class="btn" type="submit" ${sim?'':'disabled'}>${sim?'Presentar ejemplo':'Enviar a revisión'}</button>
      ${item.revision&&item.status!=='rejected'?'<button type="button" class="link dv-danger" data-remove>Retirar archivo</button>':''}
    </div>${fallo}</form>`
}
function documento(item,view,admin,esc){
  const label=esc(item.label)
  const status=Object.hasOwn(estados,item.status)?item.status:'missing'
  const action=admin?'Examinar':({missing:'Presentar',rejected:'Corregir',pending:'Editar',approved:'Actualizar',expired:'Renovar'})[status]
  const title=`<span class="dv-title"><strong>${label}</strong>${vigencia(item,esc)}
    ${item.reason?`<small class="dv-danger">Motivo de Gestión · ${esc(item.reason)}</small>`:''}</span>
    ${etiqueta(estados[status],status)}`
  const props=`data-document="${esc(item.key)}" data-status="${status}" data-revision="${esc(item.revision??'')}"`
  if(admin&&!revisar(item))return `<div class="dv-line" ${props}>${title}</div>`
  return `<details class="dv-document" ${props}>
    <summary class="dv-line">${title}<span class="dv-open">${action} ${icon('chevron',16)}</span></summary>
    ${admin?`<div class="dv-inspect"><button type="button" class="btn secondary" data-show>Ver ${label}</button>
      <div data-review></div>${fallo}</div>`:formArchivo(item,view.simulation)}
  </details>`
}

function panelCuenta(view,ctx){
  const done=view.items.filter(i=>i.status==='approved').length
  const prestador=view.role==='provider'
  return `<section class="dv-box">
      <h2>Datos de contacto</h2>
      <div class="dv-pair">${contacto('sms',view,ctx)}${contacto('email',view,ctx)}</div>
    </section>
    <section class="dv-box" data-case="${ctx.esc(view.caseRevision??'')}">
      <div class="dv-row"><h2>Mis documentos</h2><b>${done} de ${view.items.length} aprobados</b></div>
      <progress value="${done}" max="${view.items.length||1}" aria-label="Documentos aprobados"></progress>
      ${view.profileRequired?'<p class="dv-warning">Guardá <a href="#profile" class="link">Mi ficha</a> para ver los requisitos de tu vehículo y de cada servicio.</p>':''}
      ${view.items.some(alerta)?'<p class="dv-warning">Revisá los vencimientos marcados. Te avisamos cuando faltan 30, 15 y 7 días.</p>':''}
      ${view.items.map(item=>documento(item,view,false,ctx.esc)).join('')}
    </section>
    ${prestador?'<p>Cuando se aprueben los documentos, Gestión debe habilitar <a class="link" href="#profile">tu ficha de prestador</a>.</p>':''}`
}

function persona(p,view,esc){
  const fila=p.items.filter(pendiente).length,avisos=p.items.filter(alerta).length
  return `<details class="dv-person" data-case="${esc(p.caseRevision??'')}" data-person="${esc(p.id)}" data-pending="${fila}" data-alerts="${avisos}">
    <summary class="dv-line"><span class="dv-title"><strong>${esc(p.name)}</strong>
      <small>${roles[p.role]} · ${esc(p.phone)}</small></span>
      <span class="dv-chips">${fila?etiqueta(fila+' para revisar','pending'):etiqueta(p.ready?'Completo':'Incompleto',p.ready?'approved':'')}
      ${avisos?etiqueta(avisos+' con alerta','expired'):''}</span>${icon('chevron',18)}</summary>
    <div class="dv-chips">${['sms','email'].map(ch=>etiqueta((ch==='sms'?'Celular':'Correo')+(p.contacts[ch]?' verificado':' sin verificar'),p.contacts[ch]?'approved':'')).join('')}</div>
    ${p.items.map(item=>documento(item,view,true,esc)).join('')}
  </details>`
}
function panelGestion(view,esc){
  const people=[...view.people].sort((a,b)=>Number(b.items.some(pendiente))-Number(a.items.some(pendiente)))
  return `<section class="dv-box">
    <h2>Cuentas</h2>
    <div class="dv-filters">
      <label>Buscar por nombre o celular<input type="search" data-search autocomplete="off" placeholder="Escribí para buscar"></label>
      <label>Mostrar<select data-filter><option value="all">Todas</option><option value="pending">Con documentos para revisar</option><option value="alerts">Con alertas de vencimiento</option></select></label>
    </div>
    <small role="status" data-count>${people.length?people.length+(people.length===1?' cuenta':' cuentas'):'Todavía no hay cuentas.'}</small>
    ${people.map(p=>persona(p,view,esc)).join('')}
  </section><p>La habilitación final se realiza desde <a class="link" href="#providers">Prestadores</a>.</p>`
}

export async function vistaVerificacion(ctx){
  const view=await ctx.api(base)
  if(view.role!==ctx.state.user.role)throw Error('Cambió la cuenta. Volvé a ingresar.')
  const admin=view.role==='admin'
  const total=admin?view.people.reduce((n,p)=>n+p.items.filter(pendiente).length,0):0
  return `<section class="dv" data-verificacion="${view.simulation?'simulation':'real'}">
    <div class="dv-banner">
      <div><span>${icon('shield',19)} ${admin?'Gestión':roles[view.role]}</span>
        <h1>${admin?'Revisión documental':'Verificá tu cuenta'}</h1></div>
      <strong>${admin?total+' por revisar':view.ready?'Verificación completa':'Verificación pendiente'}</strong>
    </div>
    <div class="dv-row">
      <p>${view.simulation?(view.accountEmail?'<b>Piloto.</b> El correo se verifica de verdad. El celular y los documentos son de prueba. No subas fotos personales. ':'<b>Simulación.</b> Usá solo ejemplos. No se envían SMS ni correos. '):''}La revisión es manual, sin reconocimiento facial automático ni consultas a registros oficiales.</p>
      <button type="button" class="btn secondary" data-reload>${icon('refresh',17)} Actualizar</button>
    </div>
    ${admin||view.simulation?'':'<p class="dv-info">Al enviar una foto, autorizás a Gestión a revisarla. Se guarda cifrada. Podés retirarla y presentar otra. No subas documentación de otras personas.</p>'}
    ${admin?panelGestion(view,ctx.esc):panelCuenta(view,ctx)}
  </section>`
}

// Se recodifica la imagen antes de mostrar exactamente lo que recibirá Gestión.
export async function prepararFoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file?.type)||file.size>15*1024*1024||!file.size)
    throw Error('Elegí una imagen JPG, PNG o WebP de hasta 15 MB.')
  if(typeof createImageBitmap!=='function')throw Error('Actualizá tu navegador para poder preparar la foto.')
  const original=await createImageBitmap(file).catch(()=>{throw Error('No pudimos leer la imagen. Probá con otra foto.')})
  try{
    const canvas=document.createElement('canvas')
    const largo=Math.max(original.width,original.height)
    for(let lado=Math.min(largo,1800);lado>0;lado=Math.floor(lado*.8)){
      canvas.width=Math.max(1,Math.round(original.width*lado/largo))
      canvas.height=Math.max(1,Math.round(original.height*lado/largo))
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(original,0,0,canvas.width,canvas.height)
      for(const calidad of [.9,.78,.65]){
        const url=canvas.toDataURL('image/jpeg',calidad)
        if(!url.startsWith('data:image/jpeg;base64,'))throw Error('Tu navegador no pudo preparar la foto.')
        if((url.length-'data:image/jpeg;base64,'.length)*.75<=500*1024)return url
      }
      if(lado<=650)break
    }
    throw Error('No pudimos reducir la foto. Elegí otra imagen.')
  }finally{original.close()}
}

function decision(revisado,bloqueado){
  return `<form method="post" data-decision>
    ${revisado||bloqueado?'':`<label class="dv-check"><input type="checkbox" name="checked" autocomplete="off">
      Confirmo que cotejé el documento y su vigencia. Para la selfie, comparé el rostro con el frente del DNI.</label>
      <button type="submit" name="decision" value="approved" class="btn">Aprobar documento</button>`}
    <details><summary class="dv-danger">${revisado?'Revocar aprobación':'Rechazar documento'}</summary>
      <label>Motivo que verá la persona<textarea name="reason" maxlength="240" placeholder="Indicá qué debe corregir. Omití datos privados."></textarea></label>
      <button type="submit" name="decision" value="rejected" class="btn secondary dv-danger">Confirmar rechazo</button>
    </details>
    ${fallo}
  </form>`
}

async function examinar(box,row,api,sim){
  const id=row.closest('[data-person]').dataset.person
  let ilegible=false
  const foto=async (doc,label)=>{
    const {document:key,revision}=doc.dataset
    const data=await api(base+'/ver',{id,key,revision})
    const area=document.createElement('div')
    const title=document.createElement('strong')
    title.textContent=label
    area.append(title)
    if(sim&&data.example===true){
      const p=document.createElement('p')
      p.textContent='Ejemplo ficticio sin imagen personal.'
      area.append(p)
    }else if(!sim&&typeof data.image==='string'&&data.image.startsWith('data:image/jpeg;base64,')){
      const image=new Image()
      image.alt=label
      image.src=data.image
      try{
        await image.decode()
        area.append(image)
      }catch{
        ilegible=true
        const aviso=document.createElement('p')
        aviso.className='dv-warning'
        aviso.textContent='No se pudo mostrar la foto. Volvé a abrirla o pedí una nueva presentación.'
        area.append(aviso)
      }
    }else throw Error('Imagen no disponible. Actualizá la lista.')
    return area
  }
  const revision=box.querySelector('[data-review]')
  const primary=await foto(row,row.querySelector('strong').textContent)
  const compare=row.dataset.document==='selfie'
  const dni=row.closest('[data-person]').querySelector('details[data-document="dni_frente"]')
  const pares=document.createElement('div')
  pares.className='dv-pair'
  pares.append(primary)
  if(compare&&dni)pares.append(await foto(dni,'Frente del DNI para comparar'))
  if(!box.isConnected||!row.open||!row.closest('[data-person]').open)return
  revision.replaceChildren(pares)
  const dorso=row.closest('[data-person]').querySelector('[data-document="dni_dorso"]')
  const faltanCaras=compare&&(dni?.dataset.status!=='approved'||dorso?.dataset.status!=='approved')
  revision.insertAdjacentHTML('beforeend',decision(row.dataset.status==='approved',faltanCaras||ilegible))
  if(faltanCaras)revision.insertAdjacentHTML('afterbegin','<p class="dv-warning">Aprobá ambos lados del DNI antes de aceptar la selfie.</p>')
  box.querySelector('[data-show]').hidden=true
}

function filtros(panel){
  const busca=panel.querySelector('[data-search]')
  const filtro=panel.querySelector('[data-filter]')
  if(!busca)return
  const norm=text=>text.toLowerCase().normalize('NFD').replace(/\p{M}|\s|[-()+]/gu,'')
  const filtrar=()=>{
    let total=0
    for(const p of panel.querySelectorAll('[data-person]')){
      const coincide=norm(p.querySelector('.dv-title').textContent).includes(norm(busca.value))
      p.hidden=!coincide||(filtro.value!=='all'&&!Number(p.dataset[filtro.value]))
      if(!p.hidden)total++
      else p.open=false
    }
    panel.querySelector('[data-count]').textContent=total?`${total} ${total===1?'cuenta':'cuentas'}`:'Sin coincidencias.'
  }
  busca.addEventListener('input',filtrar)
  filtro.addEventListener('change',filtrar)
}

export function activarVerificacion({root,api,refresh,toast}){
  const panel=root.querySelector('[data-verificacion]')
  if(!panel)return
  const sim=panel.dataset.verificacion==='simulation'
  filtros(panel)
  async function procesar(box,fn){
    if(panel.getAttribute('aria-busy')==='true')return toast('Esperá a que termine la operación.')
    const error=box.querySelector(':scope > .dv-error')
    if(error)error.textContent=''
    panel.setAttribute('aria-busy','true')
    try{await fn()}
    catch(e){
      if(error)error.textContent=e.message
      else toast(e.message)
    }finally{panel.removeAttribute('aria-busy')}
  }
  async function recargar(box,msg){
    if(!panel.isConnected)return
    const person=box.closest('[data-person]')?.dataset.person
    const search=panel.querySelector('[data-search]')?.value
    const filter=panel.querySelector('[data-filter]')?.value
    const key=box.closest('[data-document]')?.dataset.document
    await refresh()
    const next=root.querySelector('[data-verificacion]')
    if(!next)return
    if(msg)toast(msg)
    if(filter&&next.querySelector('[data-filter]')){
      next.querySelector('[data-search]').value=search
      const select=next.querySelector('[data-filter]')
      select.value=filter
      select.dispatchEvent(new Event('change'))
    }
    const target=person?[...next.querySelectorAll('[data-person]')].find(p=>p.dataset.person===person&&!p.hidden):next
    if(target&&person)target.open=true
    const row=key&&target&&[...target.querySelectorAll('[data-document]')].find(d=>d.dataset.document===key)
    row?.querySelector('summary')?.focus()
  }
  panel.addEventListener('toggle',event=>{
    const box=event.target
    if(box.open||!box.matches('details.dv-person,details.dv-document'))return
    for(const dest of box.querySelectorAll('[data-review]'))dest.replaceChildren()
    for(const button of box.querySelectorAll('[data-show]'))button.hidden=false
    for(const img of box.querySelectorAll('[data-preview]')){
      img.hidden=true
      img.removeAttribute('src')
      const form=img.closest('form')
      form.querySelector('[type="submit"]').disabled=true
      form.reset()
      delete form.dataset.dirty
    }
  },true)
  panel.addEventListener('change',event=>{
    const input=event.target
    if(!input.matches('[data-image]'))return
    const file=input.files[0]
    input.value=''
    if(!file||sim)return
    const form=input.form,img=form.querySelector('[data-preview]')
    void procesar(form,async()=>{
      const submit=form.querySelector('[type="submit"]')
      submit.disabled=img.hidden=true
      img.removeAttribute('src')
      const image=await prepararFoto(file)
      if(!form.isConnected||!form.closest('details').open)return
      img.src=image
      submit.disabled=img.hidden=false
    })
  })
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button[type="button"]')
    if(!button)return
    const form=button.form,row=button.closest('[data-document]')
    if(button.hasAttribute('data-code'))introducirCodigo(form,'Usá el último código recibido. Vence en 10 minutos.')
    if(button.hasAttribute('data-reload')&&(!panel.querySelector('form[data-dirty]')||confirm('Al actualizar se descartarán los cambios sin enviar. ¿Continuar?')))void procesar(panel,()=>recargar(panel))
    if(button.hasAttribute('data-resend')){
      const send=form.closest('.dv-contact').querySelector('[data-contact]')
      form.hidden=true
      form.reset()
      send.hidden=false
      send.querySelector('button').focus()
    }
    if(button.hasAttribute('data-show')){
      const box=button.closest('.dv-inspect')
      void procesar(box,()=>examinar(box,row,api,sim))
    }
    if(button.hasAttribute('data-remove')&&confirm('¿Querés retirar este archivo? Perderás la habilitación hasta que lo presentes de nuevo y Gestión lo apruebe.')){
      void procesar(form,async()=>{
        await api(base+'/retirar',{key:row.dataset.document,revision:row.dataset.revision})
        await recargar(form,'Se retiró el archivo.')
      })
    }
  })
  panel.addEventListener('submit',event=>{
    event.preventDefault()
    event.stopPropagation()
    const form=event.target,campos=form.elements,submit=event.submitter
    void procesar(form,async()=>{
      const channel=form.dataset.contact||form.dataset.verify
      if(form.hasAttribute('data-contact')){
        const body={action:'send',channel}
        if(!sim&&channel==='email')body.email=campos.email.value.trim()
        const data=await api(base+'/contacto',body)
        return introducirCodigo(form,(sim?'Código de ejemplo '+data.exampleCode+'.':'Código enviado.')+' Vence en 10 minutos. Podés pedir otro en 60 segundos.')
      }
      if(form.hasAttribute('data-verify')){
        await api(base+'/contacto',{action:'verify',channel,code:campos.code.value})
        return recargar(form,'Contacto verificado.')
      }
      const row=form.closest('[data-document]')
      const {document:key,revision}=row.dataset
      const caseRevision=form.closest('[data-case]').dataset.case||null
      if(form.hasAttribute('data-upload')){
        const body={key,expected:revision||null,caseRevision}
        if(campos.date?.value)body.date=campos.date.value
        if(sim)body.example=true
        else{
          const preview=form.querySelector('[data-preview]')
          if(preview.hidden||!preview.src.startsWith('data:image/jpeg;base64,'))throw Error('Primero elegí una foto.')
          body.image=preview.src
        }
        await api(base+'/presentar',body)
        return recargar(form,'Documento enviado a Gestión.')
      }
      if(form.hasAttribute('data-decision')){
        const id=form.closest('[data-person]').dataset.person
        const body={id,key,revision,caseRevision,decision:submit?.value}
        if(body.decision==='approved'){
          if(!campos.checked?.checked)throw Error('Confirmá el cotejo antes de aprobar.')
          body.checked=true
        }else if(body.decision==='rejected'){
          body.reason=campos.reason.value.trim()
          if(body.reason.length<5)throw Error('Explicá el motivo en al menos 5 caracteres.')
        }else return
        await api(base+'/revisar',body)
        return recargar(form,body.checked?'Documento aprobado.':'Rechazo registrado.')
      }
    })
  })
}

