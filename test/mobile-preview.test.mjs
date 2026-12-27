import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preview} from '../scripts/mobile-preview.mjs'
import {SERVICES} from '../src/util.mjs'

test('vista previa autónoma de 24 pedidos con 48 alternativas y cierres',async()=>{
  const html=await preview()
  assert.doesNotMatch(html,/<(?:script|form|iframe|input|img)\b|(?:tel|mailto):|Punto de práctica|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/i)
  const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1])
  const targets=new Set(ids)
  assert.equal(targets.size,ids.length)
  for(const [,href] of html.matchAll(/href="([^"]+)"/g)){
    assert.ok(href.startsWith('#')&&targets.has(href.slice(1)),href)
  }
  const pages=new Map(Array.from(html.matchAll(/<section tabindex="-1" id="([^"]+)">([\s\S]*?)<\/section>/g),m=>[m[1],m[2]]))
  assert.equal(pages.size,122)
  assert.equal([...pages.keys()].at(-1),'moto')
  for(const type of ['moto','car']){
    for(const [key,label] of Object.entries(SERVICES)){
      const id=type+'-'+key
      assert.ok(pages.get(type).includes('href="#'+id+'"'))
      const cards=pages.get(id)
      assert.ok(cards.includes(label))
      const count=2
      assert.equal(cards.match(/Elegir esta propuesta/g).length,count)
      if(key==='tow'){
        assert.doesNotMatch(cards,/Llega en moto/)
        assert.match(cards,/Llega en grúa/)
        assert.match(cards,/3 km/)
      }
      for(let i=0;i<count;i++){
        const ride=id+'-viaje-'+i, close=id+'-cierre-'+i
        assert.ok(cards.includes('href="#'+ride+'"'))
        assert.ok(pages.get(ride).includes('href="#'+close+'"'))
        assert.match(pages.get(close),/Servicio finalizado[\s\S]*Comisión de DaleGo/)
        assert.ok(pages.get(close).includes('href="#'+type+'"'))
      }
    }
  }
  assert.match(pages.get('moto-parts-cierre-1'),/\$ 23\.000[\s\S]*\$ 8\.000[\s\S]*\$ 800[\s\S]*\$ 22\.200/)
})
