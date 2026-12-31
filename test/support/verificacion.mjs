import assert from 'node:assert/strict'

// Las sesiones de pruebas conservan sus propias cookies. Una misma persona
// nunca puede convalidar su documentación desde la sesión del solicitante.
export async function verificarCuenta(api,admin){
  const {user:owner,profile}=await api('/api/state')
  const {user:reviewer}=await admin('/api/state')
  assert.equal(reviewer.role,'admin')
  assert.notEqual(reviewer.id,owner.id)
  const mine=(route='',body)=>api('/api/verificacion'+route,body,200,owner.id)
  const review=(route,body)=>admin('/api/verificacion/'+route,body,200,reviewer.id)
  const current=await mine()
  assert.equal(current.simulation,true)
  const expected=['dni_frente','dni_dorso','selfie']
  if(owner.role==='provider')expected.push('licencia','cedula','seguro','vehiculo','patente','cuit','antecedentes',
    ...profile.services.map(service=>'permiso_'+service))
  assert.deepEqual(current.items.map(item=>item.key).sort(),expected.sort())
  for(const channel of ['sms','email']){
    if(current.contacts[channel])continue
    const {exampleCode}=await mine('/contacto',{channel,action:'send'})
    assert.match(exampleCode,/^\d{8}$/)
    assert.equal((await mine('/contacto',{channel,action:'verify',code:exampleCode})).ok,true)
  }
  // Si cambió el vehículo, se conservan los documentos personales aprobados.
  const caseRevision=current.caseRevision??null
  for(const item of current.items){
    if(item.status==='approved')continue
    const body={key:item.key,example:true,expected:item.revision??null,caseRevision}
    assert.equal((await mine('/presentar',body)).ok,true)
  }
  const submitted=await mine()
  assert.deepEqual(submitted.contacts,{email:true,sms:true})
  assert.equal(submitted.caseRevision??null,caseRevision)
  for(const {key,revision,status} of submitted.items){
    if(status==='approved')continue
    assert.equal(status,'pending')
    assert.ok(revision)
    const item={id:owner.id,key,revision}
    assert.equal((await review('ver',item)).example,true)
    const decision={...item,decision:'approved',checked:true,caseRevision}
    assert.equal((await review('revisar',decision)).ok,true)
  }
  const final=await mine()
  assert.equal(final.ready,true)
  assert.ok(final.items.every(item=>item.status==='approved'))
  return final
}

// Las cuentas antiguas de las pruebas de mensajería y dos celulares tienen
// ficha precargada. Volver a presentarla crea la revisión del vehículo actual.
export async function renovarFicha(api,admin){
  const {user,profile}=await api('/api/state')
  const {zone_id,lat,lon,radius_km,schedule,available,services,vehicle_types,transport,bio}=profile
  const body={zone_id,lat,lon,radius_km,schedule,available,services,vehicle_types,transport,bio,documents:{example:true}}
  assert.equal((await api('/api/profile',body)).approved,0)
  await verificarCuenta(api,admin)
  const {providers}=await admin('/api/admin')
  const {documentation}=providers.find(p=>p.id===user.id)
  assert.ok(documentation.review_id)
  await admin('/api/admin/approve',{id:user.id,approved:1,documents_reviewed:true,review_id:documentation.review_id})
  assert.equal((await api('/api/state')).profile.approved,1)
}
