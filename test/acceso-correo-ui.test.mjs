import {test} from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'
import {documents,statements} from '../src/documentos.mjs'
import {accesoPiloto} from '../public/acceso-piloto.js'
import {conectarClaves} from '../public/mostrar-clave.js'

const email='persona@example.invalid',pin='12345678',password='Ejemplo de prueba'
function nodo(props={}){
  return Object.assign(new EventTarget(),{
    setAttribute(k,v){this[k]=v},
    toggleAttribute(k,v){this[k]=v},
    emitir(tipo){this.dispatchEvent(new Event(tipo,{cancelable:true}))},
    append(etiqueta,boton){this.boton=boton},
    querySelector(s){if(s==='.dg-ojo')return this.boton},
    focus(){this.enFoco=true},
    reportValidity(){return !!this.value}
  },props)
}

// Los controles del DOM simulado salen de la plantilla real. No hay red.
function vista(t,modo,tipoApp='cliente',pilotMail=true){
  const envios=[],avisos=[],sesiones=[]
  const state={pilotMail,settings:{},legal:{version:'v1',settings_at:'v2',documents,statements}}
  const ui={envios,avisos,sesiones,state}
  const modal=nodo({ownerDocument:{createElement:()=>nodo()},close(){this.emitir('close');ui.cerrado=true}})
  const Original=globalThis.FormData
  t.after(()=>{globalThis.FormData=Original})
  globalThis.FormData=class extends Map{
    constructor(form){
      super()
      for(const [k,el] of Object.entries(form.elements)){
        if(el.enPaso&&ui.paso.disabled||el.type==='checkbox'&&!el.checked)continue
        this.set(k,el.value)
      }
    }
  }
  function dialog(titulo,html){
    const form=nodo({elements:{},reset(){this.emitir('reset')}})
    const controles={'[data-pilot-auth]':form,'[type="submit"]':nodo()}
    for(const k of ['data-paso','data-aviso-correo','data-correo','data-recover','data-respaldo','data-code','data-copy']){
      if(html.includes(k))controles['['+k+']']=nodo()
    }
    const paso=controles['[data-paso]']
    if(paso){
      const attrs=html.match(/<fieldset[^>]+data-paso[^>]*>/)[0]
      paso.disabled=attrs.includes('disabled')
      paso.hidden=attrs.includes('hidden')
    }
    Object.assign(ui,{titulo,html,form,paso,controles,campos:form.elements})
    for(const m of html.matchAll(/<input\b[^>]+name="([^"]+)"[^>]*>/g)){
      const [tag,name]=m
      const type=tag.match(/type="([^"]+)"/)?.[1]||'text'
      const etiqueta={textContent:html.slice(0,m.index).split('<label>').at(-1),replaceWith(g){this.grupo=g}}
      form.elements[name]=nodo({form,type,value:type==='checkbox'?'on':tag.match(/value="([^"]+)"/)?.[1]||'',
        readOnly:tag.includes('readonly'),enPaso:!!paso&&m.index>html.indexOf('data-paso'),
        closest:s=>s==='label'?etiqueta:s==='.dg-clave'?etiqueta.grupo:null})
    }
    modal.querySelector=form.querySelector=s=>controles[s]||null
    modal.querySelectorAll=form.querySelectorAll=s=>{
      const campos=Object.values(form.elements)
      if(s==='input[type="password"]')return campos.filter(c=>c.type==='password')
      if(s==='.dg-clave input[type="text"]')return campos.filter(c=>c.type==='text'&&c.closest('.dg-clave'))
      if(s==='input:not([readonly])')return campos.filter(c=>!c.readOnly)
      if(s==='button')return [controles['[type="submit"]'],ui.ojo].filter(Boolean)
      return []
    }
    conectarClaves(modal)
    ui.ojo=form.elements.password?.closest('.dg-clave')?.boton
  }
  const api=async(path,body)=>{
    envios.push([path,body])
    if(ui.error)throw Error(ui.error)
    return ui.resultado||{sent:true}
  }
  accesoPiloto({modo,tipoApp,api,modal,dialog,state,esc:String,money:String,
    toast:m=>avisos.push(m),signedIn:u=>sesiones.push(u)})
  ui.enviar=async()=>{ui.form.emitir('submit');await setImmediate()}
  ui.tocar=async k=>{ui.controles['[data-'+k+']'].emitir('click');await setImmediate()}
  ui.cerrar=()=>modal.close()
  return ui
}

for(const modo of ['register','recuperar','vincular']){
  test(modo+' informa el uso de Brevo y el vencimiento antes de solicitar el código',t=>{
    const {html}=vista(t,modo)
    assert.match(html,/Brevo.*8 dígitos.*10 minutos.*No lo compartas\.<\/small>/)
    assert.doesNotMatch(html,/Resend/i)
    if(modo==='register')assert.match(html,/Brevo recibe tu dirección y el mensaje con el código/)
  })
}

test('recuperación por correo desde el ingreso de Gestión, sin celular y con ojo en la clave nueva',async t=>{
  const ui=vista(t,'login','')
  assert.doesNotMatch(ui.html,/data-act="register"/)
  await ui.tocar('recover')
  assert.ok(ui.paso.hidden&&ui.paso.disabled)
  assert.doesNotMatch(ui.html,/name="phone"|name="recovery"/)
  ui.campos.email.value=' '+email+' '
  await ui.enviar()
  assert.deepEqual(ui.envios,[['/api/pilot/recovery-email',{email}]])
  assert.equal(ui.paso.hidden,false)
  assert.equal(ui.paso.disabled,false)
  assert.ok(ui.campos.pin.enFoco)
  assert.match(ui.controles['[data-aviso-correo]'].textContent,/Si hay una cuenta/)
  assert.equal(ui.ojo['aria-label'],'Mostrar contraseña nueva')
  ui.campos.pin.value=pin
  ui.campos.password.value=password
  ui.ojo.emitir('click')
  assert.equal(ui.campos.password.type,'text')
  assert.equal(ui.envios.length,1)
  ui.error='Código inválido'
  await ui.enviar()
  assert.equal(ui.campos.password.type,'password')
  assert.deepEqual(ui.envios[1],['/api/pilot/recover-email',{email,pin,password}])
  assert.equal(ui.avisos.at(-1),ui.error)
  assert.equal(ui.ojo.disabled,false)
  assert.equal(ui.campos.password.readOnly,false)
  ui.error=''
  ui.resultado={recovery:'respaldo-ficticio'}
  await ui.enviar()
  assert.match(ui.html,/Contraseña actualizada/)
  ui.cerrar()
  assert.match(ui.titulo,/Ingresar/)
  assert.deepEqual(ui.sesiones,[])
})

test('cambiar el correo descarta el PIN y la clave nueva, y el respaldo usa otro formulario',async t=>{
  const ui=vista(t,'recuperar')
  ui.campos.email.value=email
  await ui.enviar()
  ui.campos.pin.value=pin
  ui.campos.password.value=password
  ui.ojo.emitir('click')
  assert.equal(ui.campos.password.type,'text')
  ui.campos.email.value='otra@example.invalid'
  ui.campos.email.emitir('input')
  assert.equal(ui.campos.password.type,'password')
  assert.equal(ui.campos.password.value,'')
  assert.equal(ui.campos.pin.value,'')
  assert.ok(ui.paso.hidden&&ui.paso.disabled)
  await ui.tocar('respaldo')
  assert.match(ui.html,/name="recovery"/)
  assert.doesNotMatch(ui.html,/name="email"|name="pin"/)
  await ui.tocar('recover')
  assert.ok(ui.paso.hidden&&ui.paso.disabled)
  assert.equal(ui.envios.length,1)
})

for(const [perfil,role] of [['cliente','driver'],['conductor','provider']]){
  test('registro de '+perfil+' por correo sin invitación y con acuerdos del perfil',async t=>{
    const ui=vista(t,'register',perfil)
    assert.doesNotMatch(ui.html,/name="invitation"/)
    const phone='3810001001'
    const campos=ui.campos
    campos.email.value=email
    await ui.tocar('correo')
    assert.equal(ui.envios.length,0)
    campos.phone.value=phone
    campos.name.value='Prueba'
    campos.password.value=password
    await ui.tocar('correo')
    assert.deepEqual(ui.envios,[['/api/pilot/email',{email,phone,role}]])
    campos.pin.value=pin
    campos.phone.emitir('input')
    assert.equal(campos.pin.value,'')
    campos.pin.value=pin
    for(const [k,c] of Object.entries(campos))if(k.startsWith('legal_')&&k!=='legal_marketing')c.checked=true
    ui.resultado={user:{role},recovery:'respaldo-ficticio'}
    await ui.enviar()
    const legal={version:'v1',terms:true,privacy:true,marketing:false}
    if(role==='provider')Object.assign(legal,{documentation:true,commercial:true,service:true,settings_at:'v2'})
    assert.deepEqual(ui.envios[1],['/api/register',{name:'Prueba',email,phone,role,pin,password,legal,
      ...(role==='driver'?{dni:'00000001'}:{})}])
    assert.deepEqual(ui.sesiones,[])
    ui.cerrar()
    assert.deepEqual(ui.sesiones,[{role}])
  })
}

test('solo la confirmación del PIN vincula el correo a una cuenta anterior',async t=>{
  const ui=vista(t,'vincular','conductor')
  ui.campos.email.value=email
  ui.campos.password.value=password
  assert.equal(ui.ojo['aria-label'],'Mostrar contraseña actual')
  ui.ojo.emitir('click')
  await ui.enviar()
  assert.equal(ui.campos.password.type,'password')
  assert.deepEqual(ui.envios,[['/api/pilot/link-email',{email,password}]])
  assert.ok(!ui.state.pilotVerified&&!ui.cerrado)
  ui.ojo.emitir('click')
  ui.campos.pin.value=pin
  await ui.tocar('correo')
  assert.equal(ui.campos.password.type,'password')
  assert.equal(ui.campos.pin.value,'')
  assert.deepEqual(ui.envios[1],['/api/pilot/link-email',{email,password}])
  ui.campos.pin.value=pin
  ui.resultado={verified:true}
  await ui.enviar()
  assert.deepEqual(ui.envios[2],['/api/pilot/link-email',{email,password,pin}])
  assert.ok(ui.state.pilotVerified&&ui.cerrado)
  assert.match(ui.avisos.at(-1),/Correo verificado/)
})

test('el alta de Gestión mantiene la invitación incluso con correo habilitado',t=>{
  const admin=vista(t,'register','')
  assert.match(admin.html,/name="invitation"/)
  assert.match(admin.html,/name="email"/)
})

test('sin correo se explica el respaldo manual y no se ofrece el envío',t=>{
  const sinCorreo=vista(t,'recuperar','cliente',false)
  assert.match(sinCorreo.html,/no está habilitado/)
  assert.match(sinCorreo.html,/name="recovery"/)
  assert.doesNotMatch(sinCorreo.html,/name="email"|name="pin"|data-correo|Brevo/)
})
