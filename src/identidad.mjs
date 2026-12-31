import {randomBytes, scrypt} from 'node:crypto'
import {promisify} from 'node:util'
import {check,vigente} from './util.mjs'

// Esta ficha guarda huellas y vigencias. Los adjuntos para cotejo se gestionan
// por separado en verificacion.mjs y son siempre ficticios en el piloto.
const derive=promisify(scrypt)
async function huella(value){
  const salt=randomBytes(16).toString('hex')
  const key=await derive(value,salt,32,{N:65536,r:8,p:1,maxmem:96*1024*1024})
  return salt+':'+key.toString('hex')
}
function dni(value){
  check(typeof value==='string' && /^\d{7,8}$/.test(value) && !/^0+$/.test(value),
    'Ingresá un DNI de 7 u 8 cifras, sin puntos.')
  return value
}
export const huellaDni=value=>huella('dni:'+dni(value))
export const ejemploDocumental=()=>JSON.stringify({
  example:true,licencia_hasta:'2099-12-31',seguro_hasta:'2099-12-31'
})
const keys=['dni','licencia','licencia_hasta','patente','cedula','seguro','seguro_hasta']
function numero(value,label){
  check(typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9./-]{2,31}$/.test(value)&&/\d/.test(value),
    'Revisá el número de '+label+'.')
  return value.toUpperCase()
}
export async function prepararDocumentos(data,trial,pilot=false){
  check(data && typeof data==='object' && !Array.isArray(data),'Completá los documentos personales y del vehículo.')
  if(pilot){
    const allowed=['example','vehiculo_ejemplo','licencia_hasta','seguro_hasta']
    check(data.example===true&&Object.keys(data).every(k=>allowed.includes(k)),'Usá solo documentos ficticios del piloto.')
    // Los clientes anteriores enviaban únicamente {example:true}.
    const {vehiculo_ejemplo='A',licencia_hasta='2099-12-31',seguro_hasta='2099-12-31'}=data
    check(['A','B'].includes(vehiculo_ejemplo),'Elegí un vehículo de ejemplo.')
    check(vigente(licencia_hasta)&&licencia_hasta<='2099-12-31','Revisá el vencimiento de la licencia de ejemplo.')
    check(vigente(seguro_hasta)&&seguro_hasta<='2099-12-31','Revisá el vencimiento del seguro de ejemplo.')
    return JSON.stringify({example:true,vehiculo_ejemplo,licencia_hasta,seguro_hasta})
  }
  if(trial){
    check(data.example===true&&Object.keys(data).length===1,'Usá los documentos de ejemplo.')
    return ejemploDocumental()
  }
  check(Object.keys(data).every(k=>keys.includes(k)),'Enviá solo los campos de la ficha documental.')
  const {licencia_hasta,seguro_hasta}=data
  const number=dni(data.dni)
  const licencia=numero(data.licencia,'licencia')
  check(vigente(licencia_hasta),'Revisá la fecha de vencimiento de la licencia.')
  const patente=typeof data.patente==='string'?data.patente.toUpperCase().replace(/[ -]/g,''):''
  check(/^(?:[A-Z]{3}\d{3}|\d{3}[A-Z]{3}|[A-Z]{2}\d{3}[A-Z]{2}|[A-Z]\d{3}[A-Z]{3})$/.test(patente),
    'Ingresá la patente del auto, moto o grúa.')
  const cedula=numero(data.cedula,'cédula')
  const seguro=numero(data.seguro,'póliza de seguro')
  check(vigente(seguro_hasta),'Revisá la fecha de vencimiento del seguro.')
  const fingerprint=await huella(JSON.stringify([number,licencia,licencia_hasta,patente,cedula,seguro,seguro_hasta]))
  return JSON.stringify({fingerprint,licencia_hasta,seguro_hasta})
}
