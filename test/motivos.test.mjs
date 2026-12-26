import {test} from 'node:test'
import assert from 'node:assert/strict'
import {SERVICES} from '../src/util.mjs'
import {conectarMotivos,motivosHTML,refrescarMotivos} from '../public/motivos.js'

test('motivos visibles antes de elegir vehículo y en los doce servicios de auto y moto',()=>{
  assert.equal(Object.keys(SERVICES).length,12)
  for(const service of Object.keys(SERVICES)){
    for(const type of ['', 'car', 'moto']){
      const html=motivosHTML(service,type,'<b>texto privado</b>')
      assert.equal((html.match(/<button type="button" data-motivo/g)||[]).length,4)
      assert.match(html,/aria-label="Motivos frecuentes"/)
      assert.doesNotMatch(html,/texto privado|undefined/)
    }
    assert.notEqual(motivosHTML(service,'car'),motivosHTML(service,'moto'))
  }
  assert.equal(motivosHTML('constructor'),'')
  assert.match(motivosHTML('fuel'),/>Sin combustible</)
  assert.match(motivosHTML('battery'),/>No arranca</)
  assert.match(motivosHTML('battery','moto','no ar'),/data-completa="true">No arranca</)
  assert.match(motivosHTML('battery','moto','La moto NO ARRANCA.'),/aria-disabled="true"[^>]*>No arranca</)
})

function formulario(service,valor=''){
  const aviso={},opciones=Array.from({length:4},()=>({
    dataset:{},setAttribute(nombre,valor){this[nombre]=valor},closest(){return this}
  }))
  const grupo={
    querySelectorAll:()=>opciones,querySelector:()=>aviso,
    addEventListener(tipo,fn){this[tipo]=fn}
  }
  const description=Object.assign(new EventTarget(),{value:valor,maxLength:800})
  const form={
    elements:{description,vehicle_type:{value:''}},
    querySelector:()=>grupo,addEventListener(tipo,fn){this[tipo]=fn}
  }
  conectarMotivos(form,service)
  function tocar(frase){
    const boton=opciones.find(b=>b.textContent===frase)
    assert.ok(boton,'Falta el botón '+frase)
    grupo.click({target:boton})
    return boton
  }
  return {form,description,opciones,tocar,aviso}
}

test('un toque completa lo escrito, emite input, evita duplicados y permite edición',()=>{
  const {description,tocar,opciones}=formulario('battery','En frío la moto no ar')
  let cambios=0
  description.addEventListener('input',e=>{if(e.bubbles)cambios++})
  assert.equal(opciones[0].dataset.completa,'true')
  assert.equal(tocar('No arranca')['aria-disabled'],'true')
  assert.equal(description.value,'En frío la moto no arranca')
  tocar('No arranca')
  tocar('Tablero apagado')
  assert.equal(description.value,'En frío la moto no arranca. Tablero apagado')
  assert.equal(cambios,2)
  description.value='Sin luces'
  description.dispatchEvent(new Event('input'))
  assert.equal(opciones[0]['aria-disabled'],'false')
  tocar('No arranca')
  assert.equal(description.value,'Sin luces. No arranca')
})

test('el cambio de vehículo y la carga del ejemplo actualizan los botones sin borrar texto',async()=>{
  const {form,description,tocar,opciones}=formulario('fuel')
  tocar('Sin combustible')
  assert.equal(description.value,'Sin combustible')
  form.elements.vehicle_type.value='car'
  form.change({target:{name:'vehicle_type'}})
  await Promise.resolve()
  assert.equal(opciones.at(-1).textContent,'Gasoil')
  assert.equal(description.value,'Sin combustible')
  form.elements.vehicle_type.value='moto'
  description.value='Necesito 2 litros de nafta super.'
  refrescarMotivos(form)
  assert.equal(opciones.at(-1).textContent,'Necesito 2 litros')
  tocar('Nafta súper')
  assert.equal(description.value,'Necesito 2 litros de nafta super.')
})

test('si no entra la frase conserva el motivo y avisa sin truncarlo',()=>{
  const {description,tocar,aviso}=formulario('battery','x'.repeat(795))
  tocar('No arranca')
  assert.equal(description.value,'x'.repeat(795))
  assert.match(aviso.textContent,/Acortá el motivo/)
})
