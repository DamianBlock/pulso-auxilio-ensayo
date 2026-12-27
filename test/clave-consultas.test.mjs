import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {PassThrough} from 'node:stream'
import {asistente,crearVerificador,verificarClave} from '../src/clave-consultas.mjs'

const frase='  Árbol de práctica con una moto 🛵  '
const formato=/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/

test('el verificador usa sal nueva, NFC y conserva todos los espacios',async()=>{
  const original=await crearVerificador(frase)
  assert.match(original,formato)
  assert.notEqual(original,await crearVerificador(frase))
  assert.equal(await verificarClave(frase.normalize('NFD'),original),true)
  assert.equal(await verificarClave(frase.trim(),original),false)
  assert.equal(await verificarClave(original,original),false)
  for(const invalido of [undefined,null,false,[],{},'',original+' ',original+'\n',
    original.replace('v1','v0'),original.slice(0,-1),original.toUpperCase()]){
    assert.equal(await verificarClave(frase,invalido),false)
  }
})

test('los límites cuentan caracteres Unicode tras normalizar y el formato rechaza valores vacíos',async()=>{
  for(const mala of [null,false,[],{},'',123,' '.repeat(20),'🚗'.repeat(14),'🚗'.repeat(129),
    'a\u0301'.repeat(14),frase+'\uD800',frase+'\0',frase+'\r',frase+'\n']){
    await assert.rejects(crearVerificador(mala),/15 y 128/)
    assert.equal(await verificarClave(mala,'scrypt-v1:'+'0'.repeat(32)+':'+'0'.repeat(64)),false)
  }
  assert.match(await crearVerificador('🛵'.repeat(15)),formato)
  assert.match(await crearVerificador('🛵'.repeat(128)),formato)
})

test('solo el verificador histórico acepta el formato anterior de clave aleatoria',async()=>{
  const clave=randomBytes(24).toString('base64url')
  const sha=valor=>createHash('sha256').update(valor).digest('hex')
  assert.equal(await verificarClave(clave,sha(clave)),true)
  assert.equal(await verificarClave(clave,sha(clave+'x')),false)
  assert.equal(await verificarClave(sha(clave),sha(clave)),false)
  const corta='corta de prueba'
  assert.equal(await verificarClave(corta,sha(corta)),false)
  assert.equal(await verificarClave(clave,await crearVerificador(frase)),false)
})

test('el asistente local lee solo dos entradas, responde sin revelar la frase y se detiene si difieren',async()=>{
  const archivo=fileURLToPath(new URL('../src/clave-consultas.mjs',import.meta.url))
  const ejecutar=(input,...args)=>spawnSync(process.execPath,[archivo,...args],{input,encoding:'utf8',windowsHide:true})
  const generado=ejecutar(frase+'\r\n'+frase.normalize('NFD')+'\r\n')
  assert.equal(generado.status,0)
  assert.equal(generado.stderr,'')
  assert.match(generado.stdout,formato)
  assert.equal(await verificarClave(frase,generado.stdout),true)
  for(const [entrada,status,args] of [
    [frase+'\n'+frase.trim()+'\n',3,[]],['corta\ncorta\n',2,[]],[frase+'\n',2,[]],
    [frase+'\n'+frase+'\ntexto extra\n',2,[]],['',1,['--opcion-invalida']]
  ]){
    const rechazado=ejecutar(entrada,...args)
    assert.equal(rechazado.status,status)
    assert.equal(rechazado.stdout+rechazado.stderr,'')
  }
})

test('la consola no imprime lo escrito, solo entrega el verificador y permite cancelar',async()=>{
  async function simular(teclas,portapapeles){
    const entrada=new PassThrough()
    let pantalla=''
    const resultado=asistente(entrada,{write:valor=>{pantalla+=valor}},portapapeles)
    entrada.end(teclas)
    const codigo=await resultado
    assert.ok(!pantalla.includes('Árbol'))
    return {codigo,pantalla}
  }
  let copiado
  const teclas=frase+'\r'+frase+'\r'
  const correcto=await simular(teclas,async valor=>{copiado=valor;return true})
  assert.equal(correcto.codigo,0)
  assert.match(copiado,formato)
  assert.equal(await verificarClave(frase,copiado),true)
  assert.doesNotMatch(correcto.pantalla,/scrypt-v1/)
  assert.match(correcto.pantalla,/Save and deploy/)
  const manual=await simular(teclas,async()=>{throw Error('Sin acceso al portapapeles')})
  assert.equal(manual.codigo,0)
  assert.ok(manual.pantalla.split('\n').some(linea=>formato.test(linea)))
  const cancelado=await simular(frase+'\u0003',null)
  assert.equal(cancelado.codigo,1)
  assert.doesNotMatch(cancelado.pantalla,/scrypt-v1/)
  const distinto=await simular(frase+'\r'+frase.trim()+'\r',null)
  assert.equal(distinto.codigo,3)
  assert.doesNotMatch(distinto.pantalla,/scrypt-v1/)
})
