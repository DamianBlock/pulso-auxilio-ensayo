import {ocultarClaves} from './mostrar-clave.js'

const roles={cliente:'driver',conductor:'provider'}
const names={driver:'Cliente',provider:'Conductor',admin:'Administración'}
const guess={driver:'381 000 2101',provider:'381 000 2102',admin:'381 000 2100'}
const password=(label,current=false)=>`<label>${label}<input name="password" type="password" required minlength="10" maxlength="128" placeholder="Mínimo 10 caracteres" autocomplete="${current?'current-password':'new-password'}"></label>`
const token=(label,name)=>`<label>${label}<input name="${name}" required minlength="22" maxlength="128" autocomplete="off" autocapitalize="none" spellcheck="false"></label>`

const comunes=['terms','privacy']
const dePrestador=['documentation','commercial','service']
function documento(legal,key,esc){
  const {title,sections}=legal.documents[key]
  return `<details class="dg-documento"><summary>Leer ${esc(title)}</summary>
    <div class="stack small">${sections.map(([heading,text])=>`<div><h3>${esc(heading)}</h3><p>${esc(text)}</p></div>`).join('')}
      <button type="button" class="link" data-act="cerrar-texto">Cerrar documento</button>
    </div></details>`
}
function casilla(legal,key,esc,checked=false){
  const optional=key==='marketing'
  return `<label class="dg-casilla"><input type="checkbox" name="legal_${key}" autocomplete="off"${optional?(checked?' checked':''):' required'}>
    <span>${esc(legal.statements[key])}${optional?' <strong>(Opcional)</strong>':''}</span></label>`
}
function tarifas(terms,money){
  const promocion=Date.parse(terms.promo_until)>Date.now()
  const comision=terms.commission_enabled?String(terms.commission_bps/100).replace('.',',')+' %':'desactivada'
  const pausa=terms.commission_enabled&&promocion?'Suspendida hasta el '+new Date(terms.promo_until).toLocaleString('es-AR',{timeZone:'America/Argentina/Tucuman'})+' (hora argentina).':''
  return `<p class="notice"><b>Tarifas de prueba</b><br>Alta ${money(terms.registration_cents)} · Mensualidad ${money(terms.monthly_cents)}<br>
    Comisión ${comision}. ${pausa} Se excluyen repuestos y materiales. Sin pagos reales.</p>`
}
export function documentosPiloto({legal},provider,esc){
  const keys=provider?[...comunes,'commercial','service']:comunes
  return `<div class="dg-legal"><small>Versión ${esc(legal.version)}</small>
    ${keys.map(key=>documento(legal,key,esc)).join('')}</div>`
}
function condiciones(state,provider,esc,money){
  const {legal}=state
  const required=key=>`<div class="dg-clausula">${documento(legal,key,esc)}${casilla(legal,key,esc)}</div>`
  return `<fieldset class="dg-legal"><legend>Acuerdos del piloto</legend>
    <small>Versión ${esc(legal.version)} · Solo para esta simulación. Leé los documentos y marcá las casillas obligatorias.</small>
    ${comunes.map(required).join('')}
    ${provider?`<div class="dg-clausula"><h3>Como prestador</h3><small>Usá únicamente documentos de ejemplo.</small>
      ${casilla(legal,'documentation',esc)}${tarifas(state.settings,money)}</div>
      ${required('commercial')}${required('service')}`:''}
    <div class="dg-clausula">${casilla(legal,'marketing',esc)}<small>Podés cambiar esta opción desde tu cuenta. Durante la prueba no enviamos publicidad.</small></div>
  </fieldset>`
}
export function pendientesPiloto(state,esc,money){
  const {user,legal}=state
  return `<section class="card stack dg-pendientes">
    <div><span class="badge">${names[user.role]} · ${esc(user.name)}</span><h1>Antes de continuar</h1>
    <p>Tu cuenta ya está creada. Para seguir usando DaleGo, revisá y aceptá los acuerdos vigentes.</p></div>
    <form id="pilot-consent" class="stack" method="post" data-version="${esc(legal.version)}"
      data-user="${esc(user.id)}" data-settings="${esc(legal.settings_at)}">
      ${condiciones(state,user.role==='provider',esc,money)}
      <button type="submit" class="btn">Aceptar y continuar</button>
      <button type="button" class="btn secondary" data-act="logout">Salir sin aceptar</button>
    </form></section>`
}
export function preferenciasPiloto(state,esc){
  const {legal,user}=state
  return `<form id="pilot-marketing" class="stack" method="post" data-user="${esc(user.id)}" data-version="${esc(legal.version)}">
    ${legal.accepted_at?`<p>Registramos tu aceptación el ${esc(new Date(legal.accepted_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Tucuman'}))} (hora argentina).</p>`:''}
    ${documentosPiloto(state,user.role==='provider',esc)}
    <div><h3>Promociones y novedades</h3>${casilla(legal,'marketing',esc,legal.marketing)}
    <small>Para retirar tu autorización, desmarcá la casilla y guardá. Esta elección no cambia los avisos de tus pedidos.</small></div>
    <button class="btn" type="submit">Guardar preferencia</button>
  </form>`
}
// Enviamos la versión que vio la persona, aun si se actualizó la app mientras leía.
export function acuerdosPiloto(fields,provider,version,settingsAt){
  const legal={version}
  const keys=provider?[...comunes,...dePrestador,'marketing']:[...comunes,'marketing']
  for(const key of keys){
    legal[key]=fields['legal_'+key]==='on'
    delete fields['legal_'+key]
  }
  if(provider)legal.settings_at=settingsAt
  return legal
}
export function accesoPiloto({modo,tipoApp,api,signedIn,dialog,state,toast,esc,money,modal,onLinked}){
  const role=roles[tipoApp]||'admin'
  const signup=modo==='register',login=modo==='login',invite=modo==='invitar'
  const byMail=modo==='recuperar'&&state.pilotMail
  const reset=modo==='recuperar'||modo==='respaldo',link=modo==='vincular'
  const verify=signup&&state.pilotMail,privateCode=signup&&(!verify||role==='admin')
  const emailStep=link||byMail
  const terms=state.settings
  const heading={login:'Ingresar',register:role==='admin'?'Activar cuenta':'Registrarme',invitar:'Invitar al piloto',
    resguardo:'Código de respaldo',recuperar:'Recuperar mi cuenta',respaldo:'Usar mi respaldo',vincular:'Vincular correo'}
  const submitText=reset?'Cambiar contraseña':signup?(role==='admin'?'Activar mi cuenta':'Crear mi cuenta'):
    link?'Verificar y vincular':invite?'Generar invitación':login?'Ingresar':'Generar un código nuevo'
  const path={login:'/api/login',register:'/api/register',invitar:'/api/pilot/invite',resguardo:'/api/pilot/recovery-code',
    recuperar:byMail?'/api/pilot/recover-email':'/api/pilot/recover',respaldo:'/api/pilot/recover',vincular:'/api/pilot/link-email'}
  const tel=`<label>Celular de prueba con código de área<input name="phone" type="tel" required autocomplete="username" placeholder="${guess[role]}" maxlength="35"></label>`
  const provider=signup&&role==='provider'
  const paid=provider&&(terms.registration_cents||terms.monthly_cents)
  const emailField=`<label>${byMail?'Correo verificado de tu cuenta':'Tu correo electrónico'}<input name="email" type="email" required maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false"></label>`
  const pinField=`<label>Código del correo<input class="dg-pin" name="pin" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{8}" maxlength="8" placeholder="8 dígitos"></label>`
  const notice='<p class="dg-codigo" role="status" data-aviso-correo></p>'
  const mailInfo='<small>DaleGo usa Brevo para enviarte un código de 8 dígitos. Vence en 10 minutos. No lo compartas.</small>'
  const mailFields=`${emailField}<small>Usá una casilla propia. Te servirá para recuperar la contraseña.</small>${mailInfo}
    <button type="button" class="btn secondary" data-correo>Enviarme el código por correo</button>
    ${notice}${pinField}`
  const identity=signup?`<p>Usá un nombre y un celular ficticios. Recordá el número para ingresar.${provider?' Para recibir pedidos tenés que completar tu ficha y esperar la aprobación.':''}</p>
    ${privateCode?(role==='admin'?'':'<p class="notice">El registro por correo todavía no está habilitado. Por ahora, pedile una invitación al titular del piloto.</p>')+token('Código de invitación','invitation'):''}
    <label>${provider?'Nombre o negocio de prueba':'Nombre de prueba'}<input name="name" required autocomplete="off" minlength="2" maxlength="80"></label>
    ${role==='driver'?'<label>DNI ficticio<input name="dni" value="00000001" readonly><small>Usamos un ejemplo para la prueba. No ingreses tu DNI real.</small></label>':''}`:''
  const backup=reset&&!byMail?`<p>${state.pilotMail?'':'El envío por correo todavía no está habilitado. '}Usá el código de respaldo que guardaste al crear tu cuenta o al generar uno nuevo. Ese código no se envía por correo.</p>
    <small>Si todavía podés entrar, tocá tu inicial y elegí «Generar código de respaldo».</small>`:''
  const credentials=emailStep?`
    <p>${link?'Confirmá tu contraseña actual y verificá una casilla propia para poder recuperar el acceso.':'Ingresá el correo que verificaste para este perfil. Si todavía no vinculaste uno, usá tu código de respaldo.'}</p>
    ${emailField}${mailInfo}${link?password('Contraseña actual',true):''}
    ${notice}
    <fieldset class="stack dg-paso" data-paso hidden disabled>
      <legend>Verificación por correo</legend>
      ${pinField}${byMail?password('Contraseña nueva'):''}
      <button type="button" class="link" data-correo>Reenviar código</button>
    </fieldset>`:`${identity}${backup}${tel}${verify?mailFields:''}
    ${reset?token('Código privado de respaldo','recovery'):''}
    ${password(reset?'Contraseña nueva':'Contraseña',login)}
    ${signup?condiciones(state,provider,esc,money):''}`
  const title=heading[modo]+(signup||login||reset?' · '+names[role]:'')
  dialog(title,`<form class="stack" method="post" data-pilot-auth>
    ${invite?`<label>Perfil de la invitación<select name="role" required><option value="driver">Cliente</option><option value="provider">Conductor · Prestador</option></select></label>
      <p>Cada invitación sirve para una persona y vence en 7 días.</p>`:
      modo==='resguardo'?`<p>Guardá este código en un lugar privado. Podrás usarlo una vez si olvidás la contraseña. Al generar uno nuevo se anula el anterior.</p>${password('Contraseña actual',true)}`:credentials}
    <button class="btn" type="submit">${emailStep?'Enviar código al correo':submitText}</button>
    ${byMail?'<button type="button" class="link" data-respaldo>Usar mi código de respaldo</button>':''}
    ${modo==='respaldo'&&state.pilotMail?'<button type="button" class="link" data-recover>Recuperar por correo</button>':''}
    ${login?`<button type="button" class="link" data-recover>Olvidé mi contraseña</button>
      ${role==='admin'?'':'<button type="button" class="btn secondary" data-act="register">Registrarme</button>'}`:
      signup||reset?'<button type="button" class="link" data-act="login">Volver al ingreso</button>':''}
    </form>`)
  const form=modal.querySelector('[data-pilot-auth]')
  const cambiar=modo=>accesoPiloto({modo,tipoApp,api,signedIn,dialog,state,toast,esc,money,modal,onLinked})
  form.querySelector('[data-recover]')?.addEventListener('click',()=>cambiar('recuperar'))
  form.querySelector('[data-respaldo]')?.addEventListener('click',()=>cambiar('respaldo'))
  const paso=form.querySelector('[data-paso]')
  const aviso=form.querySelector('[data-aviso-correo]')
  const action=form.querySelector('[type="submit"]')
  function reiniciarEnvio(){
    if(!aviso)return
    ocultarClaves(form)
    aviso.textContent=''
    form.elements.pin.value=''
    if(paso){
      paso.hidden=paso.disabled=true
      action.textContent='Enviar código al correo'
      if(byMail)form.elements.password.value=''
    }
  }
  if(verify||emailStep){
    for(const name of ['email','phone','invitation'])form.elements?.[name]?.addEventListener('input',reiniciarEnvio)
  }
  function showCode(result,chosen){
    const code=result.invitation||result.recovery
    const installed=chosen==='provider'?'Conductor':'Cliente'
    const info=result.invitation?`Enviá este código en privado a quien vaya a probar DaleGo ${installed}. Puede usarlo una sola vez en los próximos 7 días.`:
      'Guardalo en privado. Se muestra una sola vez y te permite recuperar la contraseña si no tenés acceso al correo.'
    dialog(result.invitation?'Invitación para '+installed:'Código de respaldo',`<div class="stack">
      ${reset?'<strong>Contraseña actualizada. Se cerraron las sesiones anteriores.</strong>':''}
      <label>${info}<input readonly data-code autocomplete="off" value="${esc(code)}"></label>
      <button type="button" class="btn secondary" data-copy>Copiar código</button>
      <button type="button" class="btn" data-act="close">${reset?'Ya lo guardé. Ingresar':'Listo'}</button></div>`)
    const input=modal.querySelector('[data-code]')
    modal.querySelector('[data-copy]').addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(input.value);toast('Código copiado.')}
      catch{input.focus();input.select();toast('Seleccioná Copiar en el menú del celular.')}
    })
    modal.addEventListener('close',()=>{
      input.value=''
      if(result.user)signedIn(result.user)
      else if(reset)cambiar('login')
    },{once:true})
  }
  let busy=false
  async function run(send){
    if(busy)return
    ocultarClaves(form)
    busy=true
    const buttons=[...modal.querySelectorAll('button')]
    buttons.forEach(b=>b.disabled=true)
    const stop=event=>event.preventDefault()
    modal.addEventListener('cancel',stop)
    const fields=[...form.querySelectorAll?.('input:not([readonly])')||[]]
    try{
      const body=Object.fromEntries(new FormData(form))
      fields.forEach(el=>el.readOnly=true)
      if(signup){
        body.role=role
        body.legal=acuerdosPiloto(body,provider,state.legal.version,state.legal.settings_at)
        if(paid&&body.legal.commercial)body.terms_at=body.legal.settings_at
      }
      for(const key of ['invitation','recovery','email','pin'])if(body[key])body[key]=body[key].trim()
      if(send){
        const {invitation,email,phone}=body
        if(byMail)await api('/api/pilot/recovery-email',{email})
        else if(link)await api('/api/pilot/link-email',{email,password:body.password})
        else await api('/api/pilot/email',{...(privateCode?{invitation}:{}),email,phone,role})
        if(paso){
          paso.hidden=paso.disabled=false
          action.textContent=submitText
        }
        aviso.textContent=(byMail?'Si hay una cuenta verificada con ese correo, te llegará un código.':'Código enviado. ')+
          ' Revisá también spam. Vence en 10 minutos. Para reenviar, esperá un minuto.'
        form.elements.pin.value=''
        form.elements.pin.readOnly=false
        form.elements.pin.focus()
        return
      }
      const result=await api(path[modo],body)
      form.reset()
      if(link&&result.verified){
        state.pilotVerified=true
        modal.close()
        toast('Correo verificado. Ya podés recuperar tu contraseña por correo.')
        await onLinked?.()
      }else if(result.invitation||result.recovery)showCode(result,body.role)
      else await signedIn(result.user)
    }catch(error){toast(error.message)}
    finally{
      busy=false
      fields.forEach(el=>el.readOnly=false)
      buttons.forEach(b=>b.disabled=false)
      modal.removeEventListener('cancel',stop)
    }
  }
  form.querySelector('[data-correo]')?.addEventListener('click',()=>{
    const required=link?['email','password']:byMail?['email']:privateCode?['invitation','phone','email']:['phone','email']
    if(required.every(key=>form.elements[key].reportValidity()))run(true)
  })
  form.addEventListener('submit',event=>{
    event.preventDefault()
    event.stopPropagation()
    run(Boolean(paso?.disabled))
  })
}
