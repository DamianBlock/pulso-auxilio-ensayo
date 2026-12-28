import {test} from 'node:test'
import assert from 'node:assert/strict'
import {conectarClaves,ocultarClaves} from '../public/mostrar-clave.js'

function nodo(){
  return Object.assign(new EventTarget(),{
    atributos:{},
    setAttribute(k,v){this.atributos[k]=v},
    toggleAttribute(k,activo){if(activo)this.atributos[k]='';else delete this.atributos[k]},
    append(etiqueta,boton){this.boton=boton},
    querySelector(s){if(s==='.dg-ojo')return this.boton},
    emitir(tipo){return this.dispatchEvent(new Event(tipo,{cancelable:true}))}
  })
}

function formulario(){
  const form=nodo()
  const campos=['Contraseña actual','Contraseña nueva'].map((texto,i)=>{
    const etiqueta={textContent:texto,replaceWith(grupo){this.grupo=grupo}}
    return Object.assign(nodo(),{form,type:'password',id:i?'nueva':'',value:'Solo para probar',
      autocomplete:i?'new-password':'current-password',
      closest:s=>s==='label'?etiqueta:s==='.dg-clave'?etiqueta.grupo:null})
  })
  const raiz={ownerDocument:{createElement:nodo},querySelectorAll(s){
    if(s==='input[type="password"]')return campos.filter(c=>c.type==='password')
    if(s==='.dg-clave input[type="text"]')return campos.filter(c=>c.type==='text')
    return []
  }}
  conectarClaves(raiz)
  return {raiz,form,campos,botones:campos.map(c=>c.closest('.dg-clave').boton)}
}

test('el ojo es un botón independiente por contraseña y conserva el campo original',()=>{
  const {raiz,campos:[actual,nueva],botones:[a,b]}=formulario()
  conectarClaves(raiz)
  assert.equal(actual.closest('.dg-clave').boton,a)
  assert.equal(a.type,'button')
  assert.equal(a.atributos['aria-controls'],actual.id)
  assert.equal(b.atributos['aria-controls'],'nueva')
  assert.notEqual(actual.id,nueva.id)
  assert.equal(a.atributos['aria-label'],'Mostrar contraseña actual')
  assert.equal(b.atributos['aria-label'],'Mostrar contraseña nueva')
  assert.match(a.innerHTML,/<svg[^>]+aria-hidden="true"/)
  assert.equal(actual.type,'password')
  raiz.ownerDocument.activeElement=actual
  assert.equal(a.emitir('mousedown'),false)
  a.emitir('click')
  assert.equal(actual.type,'text')
  assert.equal(nueva.type,'password')
  assert.equal(a.atributos['aria-label'],'Ocultar contraseña actual')
  assert.ok('data-visible' in a.atributos)
  assert.equal(actual.spellcheck,false)
  assert.equal(actual.atributos.autocapitalize,'none')
  assert.equal(actual.atributos.autocorrect,'off')
  assert.equal(actual.autocomplete,'current-password')
  assert.equal(nueva.autocomplete,'new-password')
  assert.ok(!JSON.stringify(a.atributos).includes(actual.value))
  a.emitir('click')
  assert.equal(actual.type,'password')
  assert.equal(actual.value,'Solo para probar')
  assert.equal(a.atributos['aria-label'],'Mostrar contraseña actual')
  assert.ok(!('data-visible' in a.atributos))
})

test('al enviar, restablecer o salir de la vista se ocultan todas las contraseñas',()=>{
  const {raiz,form,campos,botones}=formulario()
  for(const paso of ['submit','reset','salir']){
    botones.forEach(b=>b.emitir('click'))
    assert.ok(campos.every(c=>c.type==='text'))
    if(paso==='salir')ocultarClaves(raiz)
    else assert.ok(form.emitir(paso))
    assert.ok(campos.every(c=>c.type==='password'))
    assert.ok(botones.every(b=>b.atributos['aria-label'].startsWith('Mostrar')))
  }
})
