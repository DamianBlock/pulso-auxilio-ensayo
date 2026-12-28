const roles={cliente:'driver',conductor:'provider'}
const names={driver:'Cliente',provider:'Conductor',admin:'Administración'}
const guess={driver:'381 000 2101',provider:'381 000 2102',admin:'381 000 2100'}
const password=(label,current=false)=>`<label>${label}<input name="password" type="password" required minlength="10" maxlength="128" placeholder="Mínimo 10 caracteres" autocomplete="${current?'current-password':'new-password'}"></label>`
const token=(label,name)=>`<label>${label}<input name="${name}" required minlength="22" maxlength="128" autocomplete="off" autocapitalize="none" spellcheck="false"></label>`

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
    ${provider?`<small>Simulación sin pagos reales. Alta ${money(terms.registration_cents)} · mensualidad ${money(terms.monthly_cents)}. Comisión ${terms.commission_enabled&&!(Date.parse(terms.promo_until)>Date.now())?String(terms.commission_bps/100).replace('.',',')+' %':'desactivada'} sobre servicios, sin repuestos ni materiales.</small>`:''}
    ${paid?`<label class="inline"><input type="checkbox" name="terms_at" value="${esc(terms.updated_at)}" required>Acepto las tarifas de prueba.</label>`:''}`
  const title=heading[modo]+(signup||login||reset?' · '+names[role]:'')
  dialog(title,`<form class="stack" method="post" data-pilot-auth>
    ${invite?`<label>Perfil de la invitación<select name="role" required><option value="driver">Cliente</option><option value="provider">Conductor · Prestador</option></select></label>
      <p>Cada invitación sirve para una persona y vence en 7 días.</p>`:
      modo==='resguardo'?`<p>Este código te permite cambiar la contraseña si la olvidás. Al generar uno nuevo se anula el anterior.</p>${password('Contraseña actual',true)}`:credentials}
    <button class="btn" type="submit">${button[modo]}</button>
    ${login?`<button type="button" class="link" data-recover>Olvidé mi contraseña</button>
      <button type="button" class="btn secondary" data-act="register">Tengo una invitación</button>`:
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
      if(signup)body.role=role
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
