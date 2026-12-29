const types={acceso:'Acceso a mis datos',rectificacion:'Corregir datos',supresion:'Suprimir datos',oposicion:'Oponerme al uso de datos',baja:'Baja de la cuenta'}
const decisions={pending:'Falta la decisión del cliente',accepted:'Aceptado',rejected:'Rechazado'}
export const rightsButton='<button type="button" class="btn secondary" data-act="solicitudes-datos">Solicitudes de privacidad</button>'

export function rightsHtml({state,esc,date},items){
  const admin=state.user.role==='admin'
  return `<div class="stack dg-requests">
    <p>${admin?'Las respuestas se ven en la cuenta solicitante. Verificá la identidad antes de dar acceso o corregir información.':'Elegí qué necesitás. Vas a poder ver tu referencia y la respuesta de administración al volver a esta sección.'}</p>
    <p>La solicitud queda registrada para revisión. El trámite no borra datos ni da de baja la cuenta automáticamente.</p>
    ${admin?'':`<form id="dg-rights" class="stack">
      <label>Motivo<select required name="request_type"><option value="">Elegí una opción</option>${Object.entries(types).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
      <button class="btn dark">Registrar solicitud</button>
    </form>`}
    <h3>${admin?'Bandeja de solicitudes':'Mis solicitudes'} · ${items.length}</h3>
    ${items.map(x=>`<article class="card stack">
      <strong>${esc(types[x.request_type])}</strong>
      ${admin?`<span>${esc(x.name)} · ${x.role==='driver'?'Cliente':'Prestador'} · cuenta ${esc(x.user_id)}</span>`:''}
      <small>${esc(date(x.created_at))} · Ref. ${esc(x.id)}</small>
      ${x.replied_at?`<strong>Respuesta · ${esc(date(x.replied_at))}</strong><p>${esc(x.reply)}</p>`:
        admin?`<form class="stack" data-reply="${esc(x.id)}"><label>Respuesta visible en la cuenta<textarea name="reply" minlength="5" maxlength="600" required placeholder="Indicá el próximo paso. Omití datos privados y claves."></textarea></label><button class="btn dark">Guardar respuesta</button></form>`:'<span class="badge">En revisión</span>'}
    </article>`).join('')||'<p>Todavía no hay solicitudes.</p>'}
  </div>`
}
export function cents(value){
  const s=String(value??'').trim()
  if(!/^\d{1,14}([.,]\d{1,2})?$/.test(s))throw Error('Usá pesos sin separador de miles y hasta dos decimales.')
  const [whole,dec='']=s.split(/[.,]/)
  const result=BigInt(whole)*100n+BigInt(dec.padEnd(2,'0'))
  if(result>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Importe demasiado alto.')
  return Number(result)
}
export function additionsHtml({state,esc,date,money},data){
  if(!state.pilot||!data.settlement||!data.contract||!Array.isArray(data.additions))return ''
  const {job,additions,settlement}=data
  const provider=state.user.role==='provider',driver=state.user.role==='driver'
  const active=['arrived','working'].includes(job.status)
  const pending=additions.find(x=>x.status==='pending')
  if(!additions.length&&(!active||!provider))return ''
  return `<section class="card stack dg-additions">
    <div class="flex"><h2>Adicionales de prueba</h2><strong>Total aprobado · ${money(settlement.total)}</strong></div>
    <p>El presupuesto original se conserva. Solo se suman los adicionales que el cliente acepta antes de finalizar el trabajo.</p>
    ${additions.map(a=>{
      const amount=BigInt(a.labor)+BigInt(a.materials)
      return `<article class="stack">
        <div class="flex"><b>${esc(a.description)}</b><span>${money(amount)}</span></div>
        <p>Mano de obra ${money(a.labor)} · Materiales ${money(a.materials)}</p>
        <small>${decisions[a.status]} · ${esc(date(a.decided_at||a.created_at))}</small>
        ${a.status==='pending'&&active&&driver?`<form class="stack" data-decide="${esc(a.id)}" data-job-id="${esc(job.id)}">
          <p>Si aceptás, el total de prueba será ${money(BigInt(settlement.total)+amount)}.</p>
          <div class="inline"><button class="btn secondary" name="decision" value="rejected">Rechazar adicional</button>
          <button class="btn dark" name="decision" value="accepted">Aceptar ${money(amount)}</button></div>
        </form>`:''}
      </article>`
    }).join('')}
    ${active&&provider&&!pending?`<details>
      <summary>Proponer un adicional</summary>
      <form id="dg-extra" class="stack" data-job-id="${esc(job.id)}">
        <label>Trabajo adicional<textarea required name="description" minlength="3" maxlength="300" placeholder="Qué falta hacer y por qué. Evitá datos personales."></textarea></label>
        <label>Mano de obra en pesos<input required inputmode="decimal" name="labor" value="0" maxlength="17"></label>
        <label>Materiales en pesos<input required inputmode="decimal" name="materials" value="0" maxlength="17"></label>
        <button class="btn dark">Pedir autorización al cliente</button>
      </form>
    </details>`:''}
    ${pending&&provider?'<p>Esperá la respuesta del cliente antes de hacer el trabajo adicional o cerrar el pedido.</p>':''}
  </section>`
}
