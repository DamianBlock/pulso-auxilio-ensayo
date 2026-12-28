import {icon} from './icons.js'

const appsPublicas={
  cliente:{nombre:'Cliente',icono:'user',texto:'Pedí auxilio y compará precios.'},
  conductor:{nombre:'Conductor',icono:'mechanic',texto:'Ofrecé servicios, también en moto.'}
}
const apps={...appsPublicas,gestion:{nombre:'Gestión',icono:'shield'}}

export function opcionesApps(piloto=false){
  return `<section class="card dg-apps" id="apps" aria-labelledby="dg-apps-titulo">
    <h2 id="dg-apps-titulo">Instalá la app en tu celular</h2>
    <div class="dg-apps-opciones">${Object.entries(appsPublicas).map(([tipo,app])=>
      `<a class="btn ${tipo==='conductor'?'dark':''}" href="/${tipo}/">
        ${icon(app.icono,23)}
        <span><strong>Instalar ${app.nombre}</strong><small>${piloto&&tipo==='conductor'?'Ofrecé service en moto, auxilio o grúa.':app.texto}</small></span>
        ${icon('arrow',18)}
      </a>`).join('')}</div>
  </section>`
}

let instalacion
function enApp(win){
  return win.navigator?.standalone===true||win.matchMedia?.('(display-mode: standalone)')?.matches===true
}

// El navegador entrega un aviso de un solo uso para el manifiesto de esta página.
// Guardarlo antes del primer pedido de datos evita perderlo en una conexión lenta.
export function iniciarInstalacion(win=window){
  if(instalacion?.win===win)return
  const ruta=win.location?.pathname
  const tipo=ruta==='/admin'?'gestion':ruta?.split('/')[1]
  const actual=instalacion={win,tipo,instalada:enApp(win)}
  if(!Object.hasOwn(apps,tipo)||actual.instalada)return
  win.addEventListener('beforeinstallprompt',evento=>{
    if(actual.instalada||typeof evento.prompt!=='function')return
    evento.preventDefault()
    actual.aviso=evento
    actual.actualizar?.()
  })
  win.addEventListener('appinstalled',()=>{
    actual.instalada=true
    actual.aviso=null
    actual.mensaje='App instalada. Buscá el ícono de DaleGo '+apps[tipo].nombre+' en tu dispositivo.'
    actual.actualizar?.()
  })
}

export function barraInstalacion(tipo){
  if(!Object.hasOwn(apps,tipo))return ''
  const app=apps[tipo]
  const gestion=tipo==='gestion'
  const instalada=instalacion?.tipo===tipo&&instalacion.instalada
  if(gestion&&instalada)return ''
  return `<section class="card dg-instalar" data-app="${tipo}" aria-label="DaleGo ${app.nombre}">
    <div class="dg-instalar-cabecera">
      <strong>${icon(app.icono,19)} DaleGo ${app.nombre}</strong>
      ${gestion?'':'<a class="link" href="/">Sitio principal</a>'}
    </div>
    <div class="dg-instalar-opciones"${instalada?' hidden':''}>
      <button class="btn dark" type="button" data-instalar hidden>${gestion?'Instalar Gestión':'Instalar app'}</button>
      <details>
        <summary>${gestion?'Cómo instalar Gestión':'Cómo instalar'}</summary>
        ${gestion?'<p><b>Computadora</b> · Abrí esta página en Chrome o Edge y elegí el ícono de instalación en la barra de direcciones. Confirmá «Instalar».</p>':''}
        <p><b>Android</b> · Abrí esta página en Chrome. Tocá los tres puntos y buscá «Instalar app» o «Agregar a la pantalla principal». Confirmá la instalación.</p>
        <p><b>iPhone</b> · En Safari, tocá Compartir y «Agregar a la pantalla de inicio». Si aparece «Abrir como app web», activalo y tocá Agregar.</p>
        <small>${gestion?'Usá un dispositivo de confianza. Para entrar al panel necesitás conexión y una sesión de administración.':'Las opciones dependen del navegador. También podés usar la app desde esta página.'}</small>
      </details>
    </div>
    <p role="status"></p>
  </section>`
}

export function conectarInstalacion(main){
  const actual=instalacion
  if(!actual)return
  const barra=main.querySelector('.dg-instalar')
  actual.actualizar=null
  if(!barra||barra.dataset.app!==actual.tipo)return
  const opciones=barra.querySelector('.dg-instalar-opciones')
  const boton=barra.querySelector('[data-instalar]')
  const estado=barra.querySelector('[role="status"]')
  actual.actualizar=()=>{
    opciones.hidden=!!actual.instalada
    boton.hidden=!actual.aviso||actual.instalada||!!actual.enCurso
    estado.textContent=actual.mensaje||''
  }
  actual.actualizar()
  if(boton.dataset.conectado)return
  boton.dataset.conectado='1'
  boton.addEventListener('click',async()=>{
    const aviso=actual.aviso
    if(!aviso||actual.instalada||actual.enCurso||!boton.isConnected)return
    actual.aviso=null
    actual.enCurso=true
    actual.mensaje=''
    actual.actualizar()
    try{
      const respuesta=await aviso.prompt()
      const decision=respuesta?.outcome?respuesta:await aviso.userChoice
      if(!actual.instalada)actual.mensaje=decision?.outcome==='accepted'
        ?'Aceptaste la instalación. Esperá la confirmación del navegador.'
        :'Podés seguir usando la app desde esta página.'
    }catch{
      if(!actual.instalada)actual.mensaje='No se pudo abrir el instalador. Consultá «Cómo instalar».'
    }finally{
      actual.enCurso=false
      actual.actualizar?.()
    }
  })
}
