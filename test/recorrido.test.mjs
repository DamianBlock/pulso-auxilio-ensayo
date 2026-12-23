import {test} from 'node:test'
import assert from 'node:assert/strict'
import {walkthrough} from '../scripts/recorrido.mjs'

function screen(html,id){
  const start=html.indexOf('<section class="screen" id="'+id+'"')
  assert.ok(start>=0,'Falta la pantalla '+id)
  return html.slice(start,html.indexOf('</section>',start))
}

test('el recorrido estático permite cambiar de vehículo en cada etapa sin red ni datos de contacto',async ()=>{
  const html=await walkthrough()
  assert.doesNotMatch(html,/<script|<form|<iframe|<link\b|\bsrc=|(?:\+549|@example\.com|portón verde|portón azul)|\b[a-f0-9]{8}-[a-f0-9]{4}-/i)
  const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
  assert.equal(new Set(ids).size,ids.length)
  for(const [,href] of html.matchAll(/href="([^"]+)"/g)){
    assert.ok(href.startsWith('#')&&ids.includes(href.slice(1)),href)
  }
  const routes=[...html.matchAll(/<section class="screen" id="([^"]+)"/g)].map(m=>m[1])
  assert.equal(routes.length,10)
  // La pantalla inicial queda al final para que la otra seleccionada pueda ocultarla con CSS.
  assert.equal(routes.at(-1),'moto')
  for(const route of routes){
    const page=screen(html,route)
    assert.match(page,/href="#moto"[^>]*>Moto<\/a>/)
    assert.match(page,/href="#auto"[^>]*>Auto<\/a>/)
    assert.ok(page.includes('href="#'+route.split('-')[0]+'" aria-current="true"'))
  }
})

test('el recorrido conserva el auxilio del auto e incluye el service de moto con los cuatro saldos correctos',async ()=>{
  const html=await walkthrough()
  const auto=screen(html,'auto')
  const moto=screen(html,'moto')
  assert.match(auto,/Fiat Palio[\s\S]*Gomería móvil/)
  assert.match(auto,/13 minutos antes por \$ 8\.000 más/)
  assert.match(moto,/Honda Wave 110[\s\S]*Service a domicilio/)
  assert.match(moto,/20 minutos antes por \$ 1\.000 más/)
  assert.match(moto,/Aceite · materiales[\s\S]*\$ 12\.000[\s\S]*Filtro · repuestos[\s\S]*\$ 3\.000/)
  assert.doesNotMatch(auto,/Aceite · materiales|Honda Wave/)
  for(const [type,i,total,base,fee,net] of [
    ['auto',0,'50.000','35.000','3.500','46.500'],
    ['auto',1,'58.000','43.000','4.300','53.700'],
    ['moto',0,'34.000','19.000','1.900','32.100'],
    ['moto',1,'35.000','20.000','2.000','33.000']
  ]){
    const provider=i?'Taller Norte':'Auxilio del Cerro'
    const transport=i?'moto':'camioneta'
    const card=screen(html,type).split('<article>')[i+1].split('</article>')[0]
    assert.ok(card.includes(provider)&&card.includes('Llega en '+transport)&&card.includes('$ '+total))
    assert.ok(card.includes('href="#'+type+'-viaje-'+i+'"'))
    const journey=screen(html,type+'-viaje-'+i)
    assert.ok(journey.includes('Saliste en '+transport)&&journey.includes('href="#'+type+'-cierre-'+i+'"'))
    const result=screen(html,type+'-cierre-'+i)
    assert.ok(result.includes('Base de cálculo</span><b>$ '+base))
    assert.ok(result.includes('Comisión del 10 %</span><b>$ '+fee))
    assert.ok(result.includes('Luego de la comisión</span><b>$ '+net))
    assert.ok(result.includes('href="#'+type+'">Probar la otra propuesta'))
    assert.ok(result.includes('$ 15.000 de '+(type==='moto'?'aceite y filtro':'repuestos')+' quedan fuera de la base'))
  }
})
