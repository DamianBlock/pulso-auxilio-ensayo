import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createVault} from '../src/adjuntos.mjs'
import {foto} from './support/foto.mjs'

const key=()=>randomBytes(32).toString('base64')
const context='cuenta1/dni-frente/revision1'
const jpeg=Buffer.from(foto.split(',')[1],'base64')
const url=bytes=>'data:image/jpeg;base64,'+bytes.toString('base64')

test('Adjuntos · la clave requiere exactamente 32 bytes en base64 canónica',()=>{
  for(const invalid of [undefined,null,123,'','x'.repeat(32),key().slice(0,-1),key()+'\n',randomBytes(33).toString('base64')]){
    assert.throws(()=>createVault(invalid),{status:500})
  }
})

test('Adjuntos · cada foto se vincula a cuenta, documento y revisión, con un IV nuevo',()=>{
  const secret=key(),vault=createVault(secret)
  const encrypted=vault.seal(foto,context)
  assert.notEqual(vault.seal(foto,context),encrypted)
  assert.equal(encrypted.includes(foto.slice(23,80)),false)
  assert.equal(createVault(secret).open(encrypted,context),foto)
  for(const other of ['',null,'cuenta2/dni-frente/revision1','cuenta1/selfie/revision1','cuenta1/dni-frente/revision2']){
    assert.throws(()=>vault.open(encrypted,other),{status:500})
  }
  assert.throws(()=>vault.seal(foto,''),{status:500})
  assert.throws(()=>createVault(key()).open(encrypted,context),{status:500})
  for(const position of [0,12,28]){
    const bytes=Buffer.from(encrypted.slice(3),'base64')
    bytes[position]^=1
    assert.throws(()=>vault.open('v1.'+bytes.toString('base64'),context),{status:500})
  }
  for(const value of [null,'','v1.AAAA',encrypted.replace('v1','v2'),encrypted+'!']){
    assert.throws(()=>vault.open(value,context),{status:500})
  }
})

test('Adjuntos · se descartan EXIF, perfiles de color, comentarios y miniaturas antes de cifrar',()=>{
  const vault=createVault(key())
  function segment(marker,text){
    const data=Buffer.from(text)
    return Buffer.concat([Buffer.from([0xff,marker,0,data.length+2]),data])
  }
  const bytes=Buffer.concat([jpeg.subarray(0,2),segment(0xe1,'Exif\0\0GPS'),
    segment(0xe2,'ICC_PROFILE\0'),segment(0xfe,'etiqueta'),segment(0xe0,'JFIF\0con miniatura'),jpeg.subarray(2)])
  assert.equal(vault.open(vault.seal(url(bytes),context),context),foto)
})

test('Adjuntos · rechaza fotos demasiado grandes, formatos ajenos y segmentos truncados',()=>{
  const vault=createVault(key())
  const frame=jpeg.indexOf(Buffer.from([0xff,0xc0]))
  const scan=jpeg.indexOf(Buffer.from([0xff,0xda]))
  const mutate=(index,value)=>{
    const copy=Buffer.from(jpeg)
    copy.writeUInt16BE(value,index)
    return url(copy)
  }
  const bad=[null,false,{},'',foto+'!',foto+'\n',foto.replace('jpeg','png'),url(Buffer.from('<svg/>')),
    url(Buffer.concat([jpeg,Buffer.from('extra')])),url(Buffer.alloc(500*1024+1)),
    url(Buffer.from([0xff,0xd8,0xff,0xd9])),url(jpeg.subarray(0,scan+1)),url(jpeg.subarray(0,-2)),
    mutate(frame+5,0),mutate(frame+7,4097),mutate(scan+2,65535),mutate(frame+2,1),
    mutate(scan,0xffc0),mutate(0,0x8950)]
  for(const image of bad)assert.throws(()=>vault.seal(image,context),{status:400})
})
