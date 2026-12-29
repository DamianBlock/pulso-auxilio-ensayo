import {check,id,str,now} from './util.mjs'

const types=['acceso','oposicion','rectificacion','supresion','baja']
const requests=`SELECT r.id,r.request_type,r.created_at,a.reply,a.replied_at`
const from=` FROM privacy_requests r LEFT JOIN privacy_replies a ON a.request_id=r.id`
const order=' ORDER BY CASE WHEN a.request_id IS NULL THEN 0 ELSE 1 END,r.created_at DESC,r.id'
function fields(body,keys){
  check(Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k)),'Solicitud inválida.')
}

// Un pedido es una constancia. Nunca se borra una cuenta ni se modifica un
// contrato en respuesta a una solicitud sin revisión del responsable.
export async function privacyRequests({db,user,body,method,admin}){
  check(user,'Ingresá para continuar.',401)
  if(admin)check(user.role==='admin','Solo para administración.',403)
  else check(['driver','provider'].includes(user.role),'Usá la bandeja de administración.',403)
  if(method==='GET'){
    const items=admin?
      await db.all(requests+',r.user_id,u.name,u.role'+from+' JOIN users u ON u.id=r.user_id'+order):
      await db.all(requests+from+' WHERE r.user_id=?'+order,user.id)
    return {items}
  }
  check(method==='POST','Método no permitido.',405)
  if(admin){
    fields(body,['request_id','reply'])
    const key=str(body.request_id,36,36,'Referencia')
    const reply=str(body.reply,5,600,'Respuesta')
    const item=await db.get(requests+from+' WHERE r.id=?',key)
    check(item,'Solicitud inexistente.',404)
    check(!item.replied_at,'Esta solicitud ya recibió respuesta.',409)
    await db.run('INSERT INTO privacy_replies(request_id,responder_id,reply,replied_at) VALUES (?,?,?,?)',key,user.id,reply,now())
    return {ok:true}
  }
  fields(body,['request_type'])
  check(types.includes(body.request_type),'Elegí un motivo válido.')
  const old=await db.get(requests+from+' WHERE r.user_id=? AND r.request_type=? AND a.request_id IS NULL',user.id,body.request_type)
  if(old)return {id:old.id}
  const key=id()
  await db.run('INSERT INTO privacy_requests(id,user_id,request_type,created_at) VALUES(?,?,?,?)',key,user.id,body.request_type,now())
  return {id:key}
}
