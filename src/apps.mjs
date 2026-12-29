import {readFile} from 'node:fs/promises'
import {check} from './util.mjs'

// La práctica compartida permite cotizar desde otra ventana del navegador.
// Cada instalación mantiene su propia sesión y solo admite sus perfiles.
const perfiles={
  cliente:{titulo:'Cliente',rol:'driver',descripcion:'Pedí auxilio o service para tu auto o moto.'},
  conductor:{titulo:'Conductor',rol:'provider',descripcion:'Recibí pedidos y gestioná tus clientes, turnos y presupuestos propios.'}
}
export function canalApp(req,trial){
  const tipo=req.headers['x-dalego-app']
  if(tipo===undefined)return {cookieName:'sid'}
  check(trial&&Object.hasOwn(perfiles,tipo),'Aplicación no disponible.',403)
  return {cookieName:'__Host-dg-'+tipo,rol:perfiles[tipo].rol}
}

const inicioApp=tipo=>tipo==='gestion'?'/admin':'/'+tipo+'/'

function manifiesto(tipo,pilot=false){
  // Instalar Gestión no habilita un canal de API ni crea un perfil nuevo.
  const {titulo,descripcion}=tipo==='gestion'
    ?{titulo:'Gestión',descripcion:'Acceso privado al panel de administración de DaleGo.'}
    :perfiles[tipo]
  // Conservar el id y la URL del manifiesto permite actualizar la misma instalación.
  const id='/'+tipo+'/',base=inicioApp(tipo)
  const name='DaleGo '+titulo+(pilot?' · Piloto':'')
  return {id,name,short_name:tipo==='gestion'?'DaleGo Gestión':pilot?'Piloto '+titulo:name,
    start_url:base,scope:base,lang:'es-AR',description:descripcion,display:'standalone',
    theme_color:'#10233c',background_color:'#f6f7f9',icons:[192,512].flatMap(lado=>
      ['any','maskable'].map(purpose=>({src:'/'+tipo+'-'+lado+'.png',sizes:lado+'x'+lado,type:'image/png',purpose})))}
}
export async function paginaApp(path,res,pilot=false){
  // Solo se entrega la pantalla de ingreso. Los datos los sirve la API
  // después de validar la sesión administrativa, el rol y los acuerdos.
  const recurso=/^\/(cliente|conductor|gestion)(\/|\/manifest\.webmanifest)?$/.exec(path)
  const general=path==='/'||path==='/index.html'
  const tipo=path==='/admin'||path==='/admin/'?'gestion':recurso?.[1]
  if(!general&&!tipo)return false
  if(tipo==='gestion'&&!pilot)return false
  if(recurso?.[2]==='/manifest.webmanifest'){
    res.writeHead(200,{'Content-Type':'application/manifest+json; charset=utf-8'})
    res.end(JSON.stringify(manifiesto(tipo,pilot)))
    return true
  }
  if(tipo&&path!==inicioApp(tipo)){
    res.writeHead(308,{Location:inicioApp(tipo),'Content-Type':'text/plain; charset=utf-8'})
    res.end()
    return true
  }
  // La portada no anuncia un manifiesto que se superponga a las instalaciones.
  let html=await readFile(new URL('../public/index.html',import.meta.url),'utf8')
  html=html.replace(/<link rel="apple-touch-icon"[^>]*>/g,'')
    .replace(/<link rel="manifest"[^>]*>/,tipo?
      '<link rel="apple-touch-icon" href="/'+tipo+'-192.png"><link rel="manifest" href="/'+tipo+'/manifest.webmanifest">':'')
  if(pilot)html=html.replace('</head>','<link rel="stylesheet" href="/piloto.css">\n<link rel="stylesheet" href="/taller.css">\n<link rel="stylesheet" href="/tarjeta.css">\n</head>')
    .replace('<body>','<body class="piloto">')
  if(pilot&&!tipo)html=html.replace(/<title>[^<]+<\/title>/,'<title>DaleGo Piloto</title>')
  if(tipo)html=html.replace(/<title>[^<]+<\/title>/,'<title>'+manifiesto(tipo,pilot).name+'</title>')
    .replace('href="/mark.svg" type="image/svg+xml"','href="/'+tipo+'-192.png" type="image/png"')
  if(tipo==='gestion')html=html.replace(/<meta name="description"[^>]*>/,
    '<meta name="description" content="'+manifiesto(tipo,pilot).description+'"><meta name="apple-mobile-web-app-title" content="DaleGo Gestión">')
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
  res.end(html)
  return true
}
