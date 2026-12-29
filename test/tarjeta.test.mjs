import test from 'node:test'
import assert from 'node:assert/strict'
import {qrMatrix,qrSvg,descargarQr} from '../public/qr.js'
import {conectarTarjeta,tarjetaPublica,conectarConsultaTarjeta} from '../public/tarjeta.js'

const origin='https://dalego-piloto-tucuman.onrender.com'
const token='10000000-1111-4222-a333-444444444444'
const url=origin+'/cliente/#tarjeta/'+token
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const card={alias:'Ejemplo & Taller',zone:'Lomas de Tafí',hours:'Lunes a sábado',description:'Baterías',
  services:['Gomería móvil','Service a domicilio'],rating:4.5,reviews:2,revision:1,eligible:true,published:true,token}
function stub(t,name,value){
  const prior=Object.getOwnPropertyDescriptor(globalThis,name)
  Object.defineProperty(globalThis,name,{value,configurable:true})
  t.after(()=>prior?Object.defineProperty(globalThis,name,prior):delete globalThis[name])
}

test('Tarjeta pública limita los datos, escapa textos y prepara WhatsApp sin destinatario ni datos privados',async t=>{
  stub(t,'location',{origin})
  const api=async path=>{
    assert.equal(path,'/api/tarjetas/'+token)
    return {...card,description:'<img onerror="alert(1)">',phone:'privado123',owner:'secreto123',clients:['cliente123']}
  }
  const guest=await tarjetaPublica(token,{state:{},esc,api})
  assert.match(guest,/Ejemplo &amp; Taller/)
  assert.match(guest,/&lt;img onerror/)
  assert.match(guest,/4,5 de 5 · 2 valoraciones/)
  assert.match(guest,/Gomería móvil/)
  assert.match(guest,/href="#login"/)
  assert.doesNotMatch(guest,/privado123|secreto123|cliente123|<img onerror|data-dg-inquiry/)
  const wa=new URL(guest.match(/href="(https:\/\/wa.me\/[^"]+)"/)[1])
  assert.equal(wa.pathname,'/')
  assert.ok(wa.searchParams.get('text').endsWith(url))
  assert.ok(!wa.searchParams.get('text').includes(card.alias))
  for(const role of ['provider','admin','driver']){
    const html=await tarjetaPublica(token,{state:{user:{role}},esc,api})
    assert.equal(html.includes('data-dg-inquiry'),role==='driver')
  }
  const pending=await tarjetaPublica(token,{state:{user:{role:'driver'},legal:{pending:true}},esc,api})
  assert.doesNotMatch(pending,/data-dg-inquiry/)
})

test('Tarjeta rechaza identificadores manipulados y omite acciones ante una publicación retirada',async()=>{
  for(const wrong of [token+'/otra',token+'?x=1','../admin','','javascript:alert()']){
    const html=await tarjetaPublica(wrong,{api:()=>assert.fail('No debe pedir datos')})
    assert.match(html,/no está disponible/)
  }
  const html=await tarjetaPublica(token,{api:()=>{throw Object.assign(Error('privado'),{status:404})}})
  assert.doesNotMatch(html,/wa.me|privado|data-dg-inquiry/)
})

test('Una consulta directa conserva el identificador tras un corte y nunca crea un pedido del mercado',async()=>{
  const error={},button={},calls=[]
  let submit
  const form={dataset:{dgInquiry:token},elements:{alias:{value:' Ejemplo '},detail:{value:'¿Atienden motos?'}},
    addEventListener:(event,fn)=>{if(event==='submit')submit=fn},
    querySelector:selector=>selector==='button'?button:error,setAttribute(){},removeAttribute(){}}
  const main={querySelector:()=>form}
  const api=async(path,body)=>{
    calls.push({path,body})
    if(calls.length===1)throw Error('Sin conexión')
    return {ok:true}
  }
  conectarConsultaTarjeta(main,{state:{user:{role:'provider'}},api})
  assert.equal(submit,undefined)
  conectarConsultaTarjeta(main,{state:{user:{role:'driver'}},api})
  await submit({preventDefault(){}})
  assert.equal(error.textContent,'Sin conexión')
  await submit({preventDefault(){}})
  assert.deepEqual(calls[0],calls[1])
  assert.equal(calls[1].path,'/api/tarjetas/'+token)
  assert.equal(calls[1].body.alias,'Ejemplo')
  assert.deepEqual(Object.keys(calls[1].body).sort(),['alias','detail','request_id'])
  assert.match(form.innerHTML,/Consulta de prueba enviada/)
})

test('Tarjeta privada sin enlace, y publicación y retiro explícitos con la revisión guardada',async t=>{
  stub(t,'location',{origin})
  stub(t,'confirm',()=>true)
  const calls=[],events={}
  const elements=Object.fromEntries(['alias','hours','zone','description'].map(k=>[k,{value:card[k]}]))
  const form={elements,dataset:{},isConnected:true,addEventListener:(event,fn)=>events[event]=fn,
    hasAttribute:()=>false,setAttribute(){},removeAttribute(){},querySelectorAll:()=>[],querySelector:()=>({})}
  const hide={addEventListener:(_,fn)=>events.hide=fn}
  const root={querySelector:selector=>selector==='.dg-card-form'?form:selector==='[data-dg-hide]'?hide:null}
  const ctx={api:async(path,body)=>calls.push({path,body}),refresh(){},toast(){},esc}
  conectarTarjeta(root,{card:{...card,published:false,token:null,eligible:false}},ctx)
  assert.doesNotMatch(root.innerHTML,/wa.me|data-dg-download|value="publish"/)
  const submit=value=>events.submit({preventDefault(){},submitter:{value}})
  await submit('publish')
  assert.equal(calls.length,0)
  await submit('draft')
  assert.equal(calls[0].body.published,false)
  conectarTarjeta(root,{card:{...card,published:false,token:null}},ctx)
  await submit('publish')
  assert.equal(calls[1].body.published,true)
  conectarTarjeta(root,{card},ctx)
  assert.match(root.innerHTML,/data-dg-download/)
  elements.alias.value='Cambio sin guardar'
  await events.hide()
  assert.equal(calls[2].body.alias,card.alias)
  assert.equal(calls[2].body.published,false)
  assert.ok(calls.every(x=>x.path==='/api/taller'&&x.body.action==='card'&&x.body.revision===1&&!('token' in x.body)))
})

test('El SVG y el PNG representan la misma matriz QR con cuatro módulos libres alrededor',t=>{
  assert.throws(()=>qrMatrix('x'.repeat(107)),RangeError)
  assert.throws(()=>qrMatrix('ñ'.repeat(54)),RangeError)
  const matrix=qrMatrix(url)
  assert.equal(matrix.length,41)
  assert.ok(matrix.every(row=>row.length===41&&row.every(v=>typeof v==='boolean')))
  assert.notDeepEqual(matrix,qrMatrix(url.slice(0,-1)+'5'))
  const svg=qrSvg(url)
  assert.match(svg,/viewBox="0 0 49 49"/)
  assert.doesNotMatch(svg,/https?:/)
  const expected=[]
  for(const [,x,y,w] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+Z/g)){
    assert.ok(+x>=4&&+x+(+w)<=45&&+y>=4&&+y<45)
    for(let i=0;i<+w;i++)assert.ok(matrix[y-4][+x+i-4])
    expected.push([x*20,y*20,w*20,20])
  }
  assert.equal(expected.reduce((sum,row)=>sum+row[2]/20,0),matrix.flat().filter(Boolean).length)
  const actual=[],a={click(){this.clicked=true}}
  const canvas={getContext:()=>({fillRect:(...rect)=>actual.push(rect)}),toDataURL:type=>'data:'+type}
  stub(t,'document',{createElement:tag=>tag==='canvas'?canvas:a})
  descargarQr(url)
  assert.deepEqual(actual.shift(),[0,0,980,980])
  assert.deepEqual(actual,expected)
  assert.equal(a.href,'data:image/png')
  assert.match(a.download,/\.png$/)
  assert.ok(a.clicked)
})
