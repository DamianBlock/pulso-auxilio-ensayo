import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

// El formato fija el costo en el servidor. Ningún parámetro viene del formulario.
const derivar=promisify(scrypt)
const opciones={N:65536,r:8,p:2,maxmem:96*1024*1024}
const formato=/^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{64})$/
const minimo=10,maximo=128
const invalida=`Usá entre ${minimo} y ${maximo} caracteres en una sola línea, con algo más que espacios.`

function frase(clave){
  if(typeof clave!=='string'||clave.length>1024||!clave.isWellFormed()||/[\r\n\0]/.test(clave))return
  const texto=clave.normalize('NFC')
  const largo=Array.from(texto).length
  if(largo>=minimo&&largo<=maximo&&/\S/u.test(texto))return texto
}

export async function crearVerificador(clave){
  const texto=frase(clave)
  if(!texto)throw new Error(invalida)
  const sal=randomBytes(16)
  const hash=await derivar(texto,sal,32,opciones)
  return 'scrypt-v1:'+sal.toString('hex')+':'+hash.toString('hex')
}

export async function verificarClave(clave,verificador){
  if(typeof clave!=='string'||typeof verificador!=='string')return false
  // Solo para las claves aleatorias emitidas antes de incorporar frases.
  if(/^[0-9a-f]{64}$/.test(verificador)){
    return clave.length>=32&&clave.length<=128&&clave.isWellFormed()&&
      timingSafeEqual(createHash('sha256').update(clave).digest(),Buffer.from(verificador,'hex'))
  }
  const partes=formato.exec(verificador)
  if(!partes)return false
  const texto=frase(clave)
  if(!texto)return false
  const hash=await derivar(texto,Buffer.from(partes[1],'hex'),32,opciones)
  return timingSafeEqual(hash,Buffer.from(partes[2],'hex'))
}

// El asistente de PowerShell manda las dos entradas por un conducto UTF-8 privado.
// No admitir argumentos ni mostrar las entradas, incluso ante un error.
async function generar(){
  if(process.argv.length!==2)return 1
  let entrada=''
  process.stdin.setEncoding('utf8')
  for await(const trozo of process.stdin){
    entrada+=trozo
    if(entrada.length>2052)return 2
  }
  const lineas=entrada.split(/\r?\n/)
  const texto=frase(lineas[0])
  if(lineas.length!==3||lineas[2]!==''||!texto)return 2
  if(texto!==frase(lineas[1]))return 3
  process.stdout.write(await crearVerificador(texto))
  return 0
}

async function copiarWindows(valor){
  if(process.platform!=='win32'||!process.env.SystemRoot)return false
  const {spawnSync}=await import('node:child_process')
  const {join}=await import('node:path')
  const clip=join(process.env.SystemRoot,'System32','clip.exe')
  const resultado=spawnSync(clip,[],{input:valor,windowsHide:true,timeout:5000})
  return resultado.status===0
}

// No mostrar la frase ni habilitar historial, incluso si se pega desde otra app.
export async function asistente(entrada,salida,copiar){
  const {createInterface}=await import('node:readline')
  const {Writable}=await import('node:stream')
  const mudo=new Writable({write(trozo,codificacion,listo){listo()}})
  const lector=createInterface({input:entrada,output:mudo,terminal:true,historySize:0})
  salida.write(`Elegí una clave única de ${minimo} a ${maximo} caracteres. Los espacios cuentan.\n`)
  salida.write('La escritura queda oculta. Nueva frase privada > ')
  // En Windows restaurar el modo de la terminal antes de escribir el resultado
  // puede dejar la salida esperando otro Enter. Pausar y cerrar al terminar.
  const lineas=[]
  try{
    await new Promise(resolve=>{
      lector.once('close',resolve)
      lector.once('SIGINT',()=>{lineas.length=0;resolve()})
      lector.on('line',linea=>{
        lineas.push(frase(linea))
        if(!lineas[0]||lineas.length>=2){
          lector.pause()
          resolve()
        }else salida.write('\nRepetí la frase > ')
      })
    })
    if(lineas.length&&!lineas[0]){salida.write('\n'+invalida+'\n');return 2}
    if(lineas.length!==2){salida.write('\nCancelado.\n');return 1}
    if(lineas[0]!==lineas[1]){salida.write('\nLas frases no coinciden. Volvé a intentarlo.\n');return 3}
    const verificador=await crearVerificador(lineas[0])
    const copiado=copiar&&await copiar(verificador).catch(()=>false)
    if(copiado)salida.write('\nVerificador copiado al portapapeles.\n')
    else salida.write('\nCopiá únicamente esta línea para Render\n'+verificador+'\n')
    salida.write('La nueva clave todavía no está activa. En Render abrí pulso-auxilio-ensayo → Environment → Edit.\n')
    salida.write('Pegá el verificador en DALEGO_CONSULTAS_SHA256 y elegí Save and deploy.\n')
    salida.write('Cuando figure Live, usá la frase en Administración → Consultas. El archivo cifrado anterior queda sin cambios.\n')
    return 0
  }finally{lector.close()}
}

if(import.meta.main){
  try{
    if(!process.stdin.isTTY)process.exitCode=await generar()
    else if(process.argv.length===2||process.argv.length===3&&process.argv[2]==='--sin-portapapeles')
      process.exitCode=await asistente(process.stdin,process.stdout,process.argv.length===2?copiarWindows:null)
    else process.exitCode=1
  }catch{
    if(process.stdin.isTTY)process.stderr.write('No se pudo generar el verificador. Usá Node.js 24.15 o posterior.\n')
    process.exitCode=1
  }
}
