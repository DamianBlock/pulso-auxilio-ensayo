const ojo=`<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none"
  stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="M2 12Q6 5 12 5T22 12Q18 19 12 19T2 12Z"/>
  <circle cx="12" cy="12" r="3"/>
  <path class="dg-ojo-tacha" d="M3 3l18 18"/>
</svg>`
let numero=0

function visibilidad(campo,boton,visible){
  campo.type=visible?'text':'password'
  boton.toggleAttribute('data-visible',visible)
  boton.title=(visible?'Ocultar ':'Mostrar ')+campo.closest('label').textContent.trim().toLowerCase()
  boton.setAttribute('aria-label',boton.title)
}

// El campo original conserva sus restricciones y autocompletado. El botón
// queda fuera del label y nunca participa de los datos del formulario.
export function conectarClaves(raiz){
  for(const campo of raiz.querySelectorAll?.('input[type="password"]')||[]){
    const etiqueta=campo.closest('label')
    if(!etiqueta||campo.closest('.dg-clave'))continue
    const grupo=raiz.ownerDocument.createElement('div')
    grupo.className='dg-clave'
    const boton=raiz.ownerDocument.createElement('button')
    boton.className='dg-ojo'
    boton.type='button'
    boton.innerHTML=ojo
    campo.id||='dg-clave-'+(++numero)
    campo.spellcheck=false
    campo.setAttribute('autocapitalize','none')
    campo.setAttribute('autocorrect','off')
    boton.setAttribute('aria-controls',campo.id)
    etiqueta.replaceWith(grupo)
    grupo.append(etiqueta,boton)
    const ocultar=()=>visibilidad(campo,boton,false)
    ocultar()
    boton.addEventListener('mousedown',evento=>{
      if(raiz.ownerDocument.activeElement===campo)evento.preventDefault()
    })
    boton.addEventListener('click',()=>visibilidad(campo,boton,campo.type==='password'))
    campo.form?.addEventListener('reset',ocultar)
    campo.form?.addEventListener('submit',ocultar)
  }
}

export function ocultarClaves(raiz){
  for(const campo of raiz.querySelectorAll?.('.dg-clave input[type="text"]')||[]){
    visibilidad(campo,campo.closest('.dg-clave').querySelector('.dg-ojo'),false)
  }
}
