import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import {check} from './util.mjs'

const maxBytes=500*1024
const prefix='data:image/jpeg;base64,'
const badPhoto='Elegí una foto JPEG válida de hasta 500 KiB y 4096 píxeles por lado.'
const unavailable='No se pudo abrir la foto protegida.'
const encodedLength=size=>4*Math.ceil(size/3)
function decode(text,max){
  if(typeof text!=='string'||!text.length||text.length>encodedLength(max))return null
  const data=Buffer.from(text,'base64')
  return data.length<=max&&data.toString('base64')===text?data:null
}

// El navegador vuelve a codificar la imagen en canvas. Comprobar su estructura
// también en el servidor, sin decodificar píxeles ni confiar en el tipo declarado.
// APP y comentarios pueden contener miniaturas, EXIF, ubicación o texto libre.
function photoBytes(image){
  check(typeof image==='string'&&image.startsWith(prefix),badPhoto)
  const data=decode(image.slice(prefix.length),maxBytes)
  check(data&&data[0]===0xff&&data[1]===0xd8,badPhoto)
  const parts=[data.subarray(0,2)]
  let offset=2,frame=0,scans=0,tables=false,codes=false
  for(let count=0;count<256&&offset<data.length;count++){
    const start=offset
    check(data[offset++]===0xff,badPhoto)
    const marker=data[offset++]
    if(marker===0xd9){
      check(scans>0&&offset===data.length,badPhoto)
      parts.push(data.subarray(start))
      return Buffer.concat(parts)
    }
    check(offset+2<=data.length,badPhoto)
    const size=data.readUInt16BE(offset)
    check(size>=2&&offset+size<=data.length,badPhoto)
    const body=data.subarray(offset+2,offset+size)
    offset+=size
    if(marker===0xfe||(marker>=0xe0&&marker<=0xef)){
      // Conservar solo el encabezado JFIF de tamaño fijo, sin miniatura.
      if(marker!==0xe0||body.length!==14||body.toString('latin1',0,5)!=='JFIF\0'||body[12]||body[13])continue
    }else if(marker===0xc0||marker===0xc2){
      check(!frame&&body.length>=6&&body[0]===8,badPhoto)
      const height=body.readUInt16BE(1),width=body.readUInt16BE(3)
      check(height&&width&&height<=4096&&width<=4096,badPhoto)
      frame=body[5]
      check((frame===1||frame===3)&&body.length===6+3*frame,badPhoto)
    }else if(marker===0xdb){
      check(body.length>=65,badPhoto)
      tables=true
    }else if(marker===0xc4){
      check(body.length>=18,badPhoto)
      codes=true
    }else if(marker===0xdd){
      check(body.length===2,badPhoto)
    }else if(marker===0xda){
      check(frame&&tables&&codes&&body[0]>0&&body[0]<=frame&&body.length===4+2*body[0],badPhoto)
      const entropy=offset
      // FF00 representa un byte de datos. FFD0..FFD7 reinician el flujo.
      while(offset<data.length){
        if(data[offset]!==0xff){offset++;continue}
        const next=data[offset+1]
        if(next!==0&&!(next>=0xd0&&next<=0xd7))break
        offset+=2
      }
      check(offset>entropy,badPhoto)
      scans++
    }else check(false,badPhoto)
    parts.push(data.subarray(start,offset))
  }
  check(false,badPhoto)
}

function aad(context){
  check(typeof context==='string'&&context.trim().length>0,'Falta identificar el adjunto.',500)
  return Buffer.from('dalego/adjunto/v1\0'+context,'utf8')
}

// Formato v1. El contexto proviene de la cuenta, el documento y su revisión.
// El servidor conserva la clave fuera de la base y usa un IV nuevo por imagen.
export function createVault(key){
  const secret=decode(key,32)
  check(secret?.length===32,'Configurá una clave de adjuntos de 32 bytes en base64.',500)
  return {
    seal(image,context){
      const data=photoBytes(image),iv=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',secret,iv)
      cipher.setAAD(aad(context))
      const encrypted=cipher.update(data)
      const tail=cipher.final()
      return 'v1.'+Buffer.concat([iv,cipher.getAuthTag(),encrypted,tail]).toString('base64')
    },
    open(ciphertext,context){
      check(typeof ciphertext==='string'&&ciphertext.startsWith('v1.'),unavailable,500)
      const data=decode(ciphertext.slice(3),maxBytes+28)
      check(data&&data.length>28,unavailable,500)
      const decipher=createDecipheriv('aes-256-gcm',secret,data.subarray(0,12),{authTagLength:16})
      decipher.setAAD(aad(context))
      decipher.setAuthTag(data.subarray(12,28))
      try{
        const bytes=Buffer.concat([decipher.update(data.subarray(28)),decipher.final()])
        return prefix+bytes.toString('base64')
      }catch{check(false,unavailable,500)}
    }
  }
}
