import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {PassThrough} from 'node:stream'
import {asistente,crearVerificador,verificarClave} from '../src/clave-consultas.mjs'
import {fixture} from './support/http.mjs'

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
  for(const mala of [null,false,[],{},'',123,' '.repeat(20),'🚗'.repeat(9),'🚗'.repeat(129),
    'a\u0301'.repeat(9),frase+'\uD800',frase+'\0',frase+'\r',frase+'\n']){
    await assert.rejects(crearVerificador(mala),/10 y 128/)
    assert.equal(await verificarClave(mala,'scrypt-v1:'+'0'.repeat(32)+':'+'0'.repeat(64)),false)
  }
  assert.match(await crearVerificador('🛵'.repeat(10)),formato)
  assert.match(await crearVerificador('🛵'.repeat(128)),formato)
})

test('la clave de 10 caracteres abre el informe solo a administración y se rechazan 9',async t=>{
  const clave=randomBytes(5).toString('hex')
  const corta=clave.slice(0,9)
  await assert.rejects(crearVerificador(corta),/10 y 128/)
  const consultasSha256=await crearVerificador(clave)
  const {session}=await fixture(t,true,false,{consultasSha256})
  const admin=await session('admin'),panel='/api/admin/consultas'
  for(const rol of ['driver','provider']){
    const usuario=await session(rol)
    await usuario.denied(panel,{clave},[403])
  }
  await admin.denied(panel,{clave:corta},[403])
  assert.deepEqual((await admin.api(panel,{clave})).people,[])
  await admin.denied(panel,{clave:corta},[403])
})

test('la consola entrega el resultado al segundo Enter antes de restaurar la terminal',async()=>{
  const entrada=new PassThrough()
  let oculta=false,confirmado=false,visible='',copias=0
  entrada.setRawMode=valor=>{oculta=valor}
  const salida={write(texto){
    visible+=texto
    if(texto.includes('Verificador copiado'))confirmado=oculta
  }}
  const clave=randomBytes(5).toString('hex')
  const resultado=asistente(entrada,salida,async valor=>{
    copias++
    return formato.test(valor)
  })
  entrada.write(clave+'\r'+clave+'\r')
  assert.equal(await resultado,0)
  assert.equal(copias,1)
  assert.equal(confirmado,true)
  assert.equal(oculta,false)
  assert.ok(!visible.includes(clave))
  assert.match(visible,/todavía no está activa/)
  entrada.end()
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
  const diez='Árbol '.padEnd(10,'a')
  const generado=ejecutar(diez+'\r\n'+diez.normalize('NFD')+'\r\n')
  assert.equal(generado.status,0)
  assert.equal(generado.stderr,'')
  assert.match(generado.stdout,formato)
  assert.equal(await verificarClave(diez,generado.stdout),true)
  for(const [entrada,status,args] of [
    [frase+'\n'+frase.trim()+'\n',3,[]],[(diez.slice(0,9)+'\n').repeat(2),2,[]],[frase+'\n',2,[]],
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
