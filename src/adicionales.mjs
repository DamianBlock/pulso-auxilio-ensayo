import {check, str, int, now} from './util.mjs'
import {calculate} from './money.mjs'

const max=Number.MAX_SAFE_INTEGER
const changes=`SELECT a.id,a.description,a.labor,a.materials,a.created_at,
  COALESCE(d.status,'pending') AS status,d.decided_at
  FROM job_additions a LEFT JOIN addition_decisions d ON d.addition_id=a.id
  WHERE a.job_id=?`
export async function settlement(db,jobId){
  return db.get('SELECT total,base,commission FROM effective_contracts WHERE job_id=?',jobId)
}
export async function changesFor(db,jobId){
  return db.all(changes+' ORDER BY a.created_at,a.id',jobId)
}
export async function noPending(db,jobId){
  check(!await db.get(changes+' AND d.status IS NULL',jobId),
    'El cliente debe aceptar o rechazar el adicional antes de continuar.',409)
}
function only(body,keys){
  check(Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k)),'Datos incompletos o inesperados.')
}
async function validateTotal(db,jobId,labor,materials){
  const {volume}=await db.get(`SELECT COALESCE(SUM(c.total),0) AS volume
    FROM effective_contracts c JOIN jobs j ON j.id=c.job_id WHERE j.status<>'cancelled'`)
  const amount=BigInt(labor)+BigInt(materials)
  check(amount>0n&&BigInt(volume)+amount<=BigInt(max),'El monto debe ser positivo y estar dentro del límite.')
  const before=await settlement(db,jobId)
  const {terms}=await db.get('SELECT terms FROM contracts WHERE job_id=?',jobId)
  const settings=JSON.parse(terms)
  const base=BigInt(before.base)+BigInt(labor)
  // Calcular una vez sobre la nueva base, sin volver a tasar la oferta original.
  const updated=calculate({labor:Number(base)},settings,Boolean(settings.exemption_reason))
  return updated.commission-before.commission
}

// El llamador vuelve a validar la ficha y serializa las escrituras por transacción.
export async function changeOrder(db,user,job,body,profile,hideContact){
  const provider=user.role==='provider'&&user.id===job.provider_id
  const driver=user.role==='driver'&&user.id===job.driver_id
  check(provider||driver,'Solo pueden intervenir las partes del pedido.',403)
  check(['arrived','working'].includes(job.status),'El trabajo debe estar en el lugar o en curso.',409)
  const stamp=now()
  if(body.action==='propose'){
    check(provider&&profile?.documentation?.valid,'Se requiere el prestador asignado con documentación vigente.',403)
    only(body,['action','description','labor','materials','request_id'])
    const description=hideContact(str(body.description,3,300,'Detalle')).replace(/\s+/g,' ').trim()
    check(description.length>=3&&description.length<=300,'Revisá el detalle del adicional.')
    const labor=int(body.labor,0,max,'Mano de obra'),materials=int(body.materials,0,max,'Materiales')
    check(typeof body.request_id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.request_id),'Referencia inválida.')
    const prior=await db.get('SELECT * FROM job_additions WHERE id=?',body.request_id)
    if(prior){
      check(prior.job_id===job.id&&prior.provider_id===user.id&&prior.labor===labor&&prior.materials===materials&&prior.description===description,'La referencia ya está en uso.',409)
      return {ok:true}
    }
    await noPending(db,job.id)
    await validateTotal(db,job.id,labor,materials)
    await db.run('INSERT INTO job_additions(id,job_id,provider_id,description,labor,materials,created_at) VALUES(?,?,?,?,?,?,?)',
      body.request_id,job.id,user.id,description,labor,materials,stamp)
  }else{
    check(driver,'Solo el cliente puede decidir sobre el adicional.',403)
    only(body,['action','addition_id'])
    check(['accepted','rejected'].includes(body.action),'Elegí aceptar o rechazar.')
    const request=await db.get(changes+' AND a.id=?',job.id,str(body.addition_id,36,36,'Adicional'))
    check(request,'No se encontró el adicional.',404)
    if(request.status===body.action)return {ok:true}
    check(request.status==='pending','Este adicional ya tiene una decisión.',409)
    if(body.action==='accepted'){
      check(profile?.approved&&profile.documentation?.valid,
        'El prestador requiere una revisión. Podés rechazar el adicional o informar el problema.',409)
    }
    const delta=body.action==='accepted'?await validateTotal(db,job.id,request.labor,request.materials):0
    await db.run('INSERT INTO addition_decisions(addition_id,driver_id,status,commission_delta,decided_at) VALUES (?,?,?,?,?)',
      request.id,user.id,body.action,delta,stamp)
  }
  await db.run('UPDATE jobs SET updated_at=? WHERE id=?',stamp,job.id)
  return {ok:true}
}
