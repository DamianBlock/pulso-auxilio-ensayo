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
export function accesoPiloto({modo,tipoApp,api,signedIn,dialog,state,toast,esc,money,modal}){
  const role=roles[tipoApp]||'admin'
  const signup=modo==='register',login=modo==='login',reset=modo==='recuperar',invite=modo==='invitar'
  const mail=signup&&state.pilotMail
  const terms=state.settings
  const heading={login:'Ingresar',register:'Activar cuenta',invitar:'Invitar al piloto',resguardo:'Código de recuperación',recuperar:'Recuperar mi cuenta'}
  const button={login:'Ingresar',register:'Activar mi cuenta',invitar:'Generar invitación',resguardo:'Generar un código nuevo',recuperar:'Cambiar contraseña'}
  const path={login:'/api/login',register:'/api/register',invitar:'/api/pilot/invite',resguardo:'/api/pilot/recovery-code',recuperar:'/api/pilot/recover'}
  const tel=`<label>Celular de prueba con código de área<input name="phone" type="tel" required autocomplete="username" placeholder="${guess[role]}" maxlength="35"></label>`
  const provider=signup&&role==='provider'
  const paid=provider&&(terms.registration_cents||terms.monthly_cents)
  const mailFields=`<label>Correo para verificar la cuenta<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
    <button type="button" class="btn secondary" data-correo>Enviarme el código por correo</button>
    <label>Código recibido<input name="pin" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{8}" maxlength="8"></label>`
  const identity=signup?`<p>Usá un nombre y un celular ficticios. Recordá el número que elijas para ingresar al piloto.</p>
    ${token('Código de invitación','invitation')}
    <label>${provider?'Nombre o negocio de prueba':'Nombre de prueba'}<input name="name" required autocomplete="off" minlength="2" maxlength="80"></label>
    ${role==='driver'?'<label>DNI ficticio<input name="dni" value="00000001" readonly><small>Usamos un ejemplo para la prueba. No ingreses tu DNI real.</small></label>':''}`:''
  const credentials=`${identity}${tel}${mail?mailFields:''}
    ${reset?token('Código privado de recuperación','recovery'):''}
    ${password(reset?'Contraseña nueva':'Contraseña',login)}
    ${signup?condiciones(state,provider,esc,money):''}`
  const title=heading[modo]+(signup||login||reset?' · '+names[role]:'')
  dialog(title,`<form class="stack" method="post" data-pilot-auth>
    ${invite?`<label>Perfil de la invitación<select name="role" required><option value="driver">Cliente</option><option value="provider">Conductor · Prestador</option></select></label>
      <p>Cada invitación sirve para una persona y vence en 7 días.</p>`:
      modo==='resguardo'?`<p>Este código te permite cambiar la contraseña si la olvidás. Al generar uno nuevo se anula el anterior.</p>${password('Contraseña actual',true)}`:credentials}
    <button class="btn" type="submit">${button[modo]}</button>
    ${login?`<button type="button" class="link" data-recover>Olvidé mi contraseña</button>
      ${role==='admin'?'':'<button type="button" class="btn secondary" data-act="register">Tengo una invitación</button>'}`:
      signup||reset?'<button type="button" class="link" data-act="login">Volver al ingreso</button>':''}
    </form>`)
  const form=modal.querySelector('[data-pilot-auth]')
  form.querySelector('[data-recover]')?.addEventListener('click',()=>{
    accesoPiloto({modo:'recuperar',tipoApp,api,signedIn,dialog,state,toast,esc,money,modal})
  })
  function showCode(result,chosen){
    const code=result.invitation||result.recovery
    const installed=chosen==='provider'?'Conductor':'Cliente'
    const info=result.invitation?`Enviá este código en privado a quien vaya a probar DaleGo ${installed}. Puede usarlo una sola vez en los próximos 7 días.`:
      'Guardalo en privado. Sirve una sola vez para cambiar tu contraseña y solo se muestra ahora.'
    dialog(result.invitation?'Invitación para '+installed:'Código de recuperación',`<div class="stack">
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
      else if(reset)accesoPiloto({modo:'login',tipoApp,api,signedIn,dialog,state,toast,esc,money,modal})
    },{once:true})
  }
  let busy=false
  async function run(send){
    if(busy)return
    busy=true
    const buttons=[...modal.querySelectorAll('button')]
    buttons.forEach(b=>b.disabled=true)
    const stop=event=>event.preventDefault()
    modal.addEventListener('cancel',stop)
    try{
      const body=Object.fromEntries(new FormData(form))
      if(signup){
        body.role=role
        body.legal=acuerdosPiloto(body,provider,state.legal.version,state.legal.settings_at)
        if(paid&&body.legal.commercial)body.terms_at=body.legal.settings_at
      }
      for(const key of ['invitation','recovery','email','pin'])if(body[key])body[key]=body[key].trim()
      if(send){
        const {invitation,email,phone}=body
        await api('/api/pilot/email',{invitation,email,phone,role})
        toast('Código enviado. Revisá tu correo y la carpeta de spam.')
        form.elements.pin.focus()
        return
      }
      const result=await api(path[modo],body)
      form.reset()
      if(result.invitation||result.recovery)showCode(result,body.role)
      else await signedIn(result.user)
    }catch(error){toast(error.message)}
    finally{
      busy=false
      buttons.forEach(b=>b.disabled=false)
      modal.removeEventListener('cancel',stop)
    }
  }
  form.querySelector('[data-correo]')?.addEventListener('click',()=>{
    if(['invitation','phone','email'].every(key=>form.elements[key].reportValidity()))run(true)
  })
  form.addEventListener('submit',event=>{
    event.preventDefault()
    event.stopPropagation()
    run(false)
  })
}
