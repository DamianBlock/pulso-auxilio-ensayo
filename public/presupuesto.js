// Copia local del presupuesto visible. El servidor vuelve a autorizar el
// detalle al descargar. No se guardan copias ni datos del pedido en la PWA.
export const conceptos={travel:'Desplazamiento',labor:'Mano de obra',extra:'Otros servicios',materials:'Materiales',parts:'Repuestos',other:'Otros conceptos'}
export const concepto=(service,k)=>service==='tow'&&k==='labor'?'Remolque':service==='fuel'&&k==='materials'?'Combustible':conceptos[k]
const valido=id=>typeof id==='string'&&/^[a-z0-9-]{1,80}$/i.test(id)
const invalid=()=>{throw Error('Actualizá el pedido para descargar el presupuesto.')}
const fecha=stamp=>new Date(stamp).toLocaleString('es-AR',{timeZone:'America/Argentina/Tucuman',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function pesos(value){
  if(!Number.isSafeInteger(value)||value<0)invalid()
  const cents=BigInt(value)
  return '$ '+(cents/100n).toLocaleString('es-AR')+','+String(cents%100n).padStart(2,'0')
}
function visible(state,{job:j,contract:c},q){
  const user=state.user
  if(!state.pilot||!user?.id||state.legal?.pending||!q||!valido(j.id)||!valido(q.id)||q.job_id!==j.id)return false
  if(c&&(j.id!==c.job_id||q.id!==c.quote_id||q.provider_id!==c.provider_id||j.provider_id!==q.provider_id))return false
  if(!c&&!['open','cancelled'].includes(j.status))return false
  return user.role==='admin'||user.role==='driver'&&j.driver_id===user.id||user.role==='provider'&&q.provider_id===user.id
}
export function botonPresupuesto(state,data,quote){
  if(!visible(state,data,quote))return ''
  return `<button type="button" class="btn secondary dg-presupuesto" data-act="descargar-presupuesto" data-pedido="${data.job.id}" data-oferta="${quote.id}">Descargar ${data.contract?'acuerdo':'presupuesto'} en PDF</button>`
}

// El contenido del PDF es ASCII. Los datos se escriben exclusivamente como
// texto hexadecimal WinAnsi, nunca como instrucciones, acciones o enlaces.
function hex(text){
  const plain=String(text).normalize('NFC').replace(/[–—]/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'")
  return Array.from(plain,c=>{
    const code=c.codePointAt(0)
    return (code>=32&&code<=126||code>=160&&code<=255?code:63).toString(16)
  }).join('')
}
function empaquetar(pages){
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>']
  const refs=[]
  for(const stream of pages){
    const id=objects.length+1
    refs.push(id+' 0 R')
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(id+1)+' 0 R >>',
      '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream')
  }
  objects[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+refs.join(' ')+'] >>'
  let pdf='%PDF-1.4\n',xref='0000000000 65535 f \n'
  objects.forEach((item,i)=>{
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n'
    pdf+=(i+1)+' 0 obj\n'+item+'\nendobj\n'
  })
  const start=pdf.length
  pdf+='xref\n0 '+(objects.length+1)+'\n'+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n'
  return new TextEncoder().encode(pdf)
}
const azul='0.06 0.14 0.24',gris='0.28 0.34 0.41',linea='0.84 0.88 0.9',menta='0.9 0.97 0.82'
function hoja(title,ref){
  const pages=[]
  let y
  const draw=s=>{pages[pages.length-1]+=s+'\n'}
  const rect=(x,top,w,h,color)=>draw(`${color} rg ${x} ${842-top-h} ${w} ${h} re f`)
  const put=(x,top,txt,size=11,bold=false,color=azul)=>draw(`BT /${bold?'F2':'F1'} ${size} Tf ${color} rg ${x} ${842-top} Td <${hex(txt)}> Tj ET`)
  function nueva(){
    pages.push('')
    put(40,49,'DaleGo',24,true)
    rect(134,31,60,21,menta)
    put(144,45,'PILOTO',10,true)
    put(395,46,'TUCUMÁN  /  ARGENTINA',10,true,gris)
    rect(40,65,515,1,linea)
    put(40,97,title,21,true)
    put(40,118,'Presupuesto  '+ref,10,false,gris)
    rect(40,776,515,1,linea)
    put(40,795,'Simulación sin valor fiscal. No es factura, recibo ni orden de pago.',10,true)
    put(40,811,'Horarios de Tucumán  ·  Moneda ARS  ·  Sin cobros ni despachos reales',9,false,gris)
    put(497,795,'Hoja '+pages.length,10,true)
    y=145
  }
  function space(height){if(y+height>768)nueva()}
  function row(key,value,highlight=false){
    space(highlight?37:24)
    if(highlight)rect(40,y-13,515,27,menta)
    put(50,y+4,key,11,highlight,highlight?azul:gris)
    // Los dígitos y el signo pesos de Helvetica miden 556 milésimas de em.
    const units=[...value].reduce((n,ch)=>n+(/[., ]/.test(ch)?278:556),0)
    put(545-Math.ceil(units*11/1000),y+4,value,11,true)
    y+=highlight?36:23
  }
  function line(value,bold=false){
    space(20)
    put(50,y,value,10.5,bold,bold?azul:gris)
    y+=17
  }
  function section(label,min=44){
    space(min)
    rect(40,y-8,515,1,linea)
    put(50,y+13,label,12,true)
    y+=34
  }
  function note(raw){
    // Evitar que una nota arrastre correos o números de contacto habituales.
    const txt=String(raw||'').replace(/\S+@\S+\.\S+/g,'[correo omitido]')
      .replace(/\+?(?:\d[ ()./-]*){7,}\d/g,'[contacto omitido]').replace(/\s+/g,' ').trim()
    if(!txt)return
    // Cortes conservadores incluso para palabras sin espacios o mayúsculas.
    for(const part of txt.match(/.{1,50}(?:\s|$)|.{1,50}/gu)||[])line(part.trim())
  }
  nueva()
  return {space,row,line,section,note,finish:()=>empaquetar(pages)}
}

export function presupuestoPDF(state,data,quoteId){
  const {job:j,quotes,contract:c,additions=[],settlement}=data
  const q=quotes.find(off=>off.id===quoteId)
  if(!visible(state,data,q))invalid()
  const accepted=c?additions.filter(a=>a.status==='accepted'):[]
  const total=c?c.total:q.total
  // Evitar descargar cifras de dos revisiones si se aprobó un adicional
  // entre la consulta del listado y la de la liquidación.
  if(c&&c.total!==q.total)invalid()
  if(c&&settlement&&accepted.reduce((n,a)=>n+BigInt(a.labor)+BigInt(a.materials),BigInt(total))!==BigInt(settlement.total))invalid()
  const h=hoja(c?'Acuerdo de prueba':'Presupuesto de prueba',q.id)
  h.line('Pedido  '+j.id)
  h.line('Emitido  '+fecha(q.created_at)+(c?'     ·     Aceptado  '+fecha(c.created_at):''))
  h.line('Servicio  '+state.services[j.service]+'     ·     Demora estimada  '+q.eta_min+' min',true)
  h.note('Prestador  '+q.provider_name)
  if(j.status==='cancelled')h.line('Pedido cancelado. Importes solo de referencia.',true)
  else if(!c)h.line(q.can_accept===0?'Propuesta ya no disponible.':'Presupuesto sin aceptar.',true)
  else h.line('Medio de pago simulado  '+(c.payment==='cash'?'Efectivo':'Transferencia'))
  h.section('Detalle del presupuesto',210)
  for(const key of Object.keys(conceptos))h.row(concepto(j.service,key),pesos(q[key]))
  h.row(accepted.length?'Total original':'Total del presupuesto',pesos(total),true)
  if(q.note){
    h.space(40)
    h.line('Detalle informado por el prestador',true)
    h.note(q.note)
  }
  if(c&&additions.length){
    h.section('Adicionales de prueba',85)
    h.line('Solo se incluyen los aceptados. Los pendientes y rechazados no se suman.')
    for(const a of accepted){
      h.space(93)
      h.line('Aprobado  '+fecha(a.decided_at)+'     ·     Ref. '+a.id,true)
      h.note(a.description)
      h.space(48)
      h.row('Mano de obra adicional',pesos(a.labor))
      h.row('Materiales adicionales',pesos(a.materials))
    }
    if(accepted.length)h.row('Total con adicionales aprobados',pesos(settlement?.total),true)
  }
  return h.finish()
}

// Los trabajos propios se exportan con los importes y datos del cliente que
// quedaron en esa revisión. El teléfono y las notas privadas no se incluyen.
const itemsTaller={labor_cents:'Mano de obra',materials_cents:'Materiales y repuestos',travel_cents:'Desplazamiento',other_cents:'Otros conceptos'}
export function presupuestoPropioPDF(state,w){
  if(!state?.pilot||state.user?.role!=='provider'||!state.user.id||state.legal?.pending||
    !w||!valido(w.id)||!valido(w.client_id)||!Number.isSafeInteger(w.revision)||w.revision<1||
    w.commission_cents!==0||!Number.isSafeInteger(w.total_cents)||!['quote','scheduled','completed','cancelled'].includes(w.status))invalid()
  const valores=Object.keys(itemsTaller).map(key=>w[key])
  if(valores.some(n=>!Number.isSafeInteger(n)||n<0)||valores.reduce((v,n)=>v+BigInt(n),0n)!==BigInt(w.total_cents))invalid()
  const h=hoja('Mi taller · Presupuesto de prueba',w.id+'  /  v'+w.revision)
  const estados={quote:'Presupuesto',scheduled:'Turno agendado',completed:'Trabajo finalizado',cancelled:'Cancelado · Solo referencia'}
  h.line(estados[w.status]+'     ·     Registrado  '+fecha(w.recorded_at),true)
  h.note('Prestador  '+state.user.name)
  h.note('Cliente  '+w.client_name)
  if(w.vehicle)h.note('Vehículo  '+w.vehicle)
  h.line('Fecha del trabajo  '+w.date.split('-').reverse().join('/')+'  ·  '+w.time+' h')
  h.section('Trabajo solicitado')
  h.note(w.title)
  h.note(w.detail)
  h.section('Importes en pesos',203)
  for(const [key,titulo] of Object.entries(itemsTaller))h.row(titulo,pesos(w[key]))
  h.row('Total del trabajo',pesos(w.total_cents),true)
  h.line('Trabajo propio · Sin comisión de DaleGo.',true)
  return h.finish()
}

export async function descargarPresupuestoPropio(work,client,state,api,root){
  if(!valido(work?.id)||!root.isConnected||client?.id!==work.client_id||
    state?.user?.role!=='provider'||!state.pilot||state.legal?.pending)invalid()
  const owner=state.user.id
  const data=await api('/api/taller')
  const w=data.works?.find(x=>x.id===work.id)
  if(!root.isConnected||state.user?.id!==owner||!w||w.revision!==work.revision||w.client_id!==client.id)
    throw Error('El trabajo cambió. Actualizá Mi taller antes de descargarlo.')
  guardarPDF(presupuestoPropioPDF(state,w),'DaleGo-taller-'+w.id+'-v'+w.revision+'.pdf')
}

export async function descargarPresupuesto(el,state,api){
  const {pedido,oferta}=el.dataset
  if(!valido(pedido)||!valido(oferta)||!state?.pilot||!state.user||state.legal?.pending)invalid()
  const data=await api('/api/jobs/'+pedido)
  if(!el.isConnected||data.job?.id!==pedido)invalid()
  guardarPDF(presupuestoPDF(state,data,oferta),'DaleGo-'+(data.contract?'acuerdo-':'presupuesto-')+oferta+'.pdf')
}
function guardarPDF(pdf,nombre){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}))
  link.download=nombre
  document.body.append(link)
  try{link.click()}finally{
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
}
