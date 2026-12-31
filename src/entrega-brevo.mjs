function email(value){
  if(typeof value!=='string'||value.length>254)return false
  const [local,domain,...extra]=value.split('@')
  return !extra.length&&/^[a-z0-9_.+%-]{1,64}$/i.test(local)&&!/(^\.|\.\.|\.$)/.test(local)&&
    /\.[a-z]{2,63}$/i.test(domain)&&domain.split('.').every(part=>/^[a-z0-9-]{1,63}$/i.test(part)&&!part.startsWith('-')&&!part.endsWith('-'))
}
const phone=value=>typeof value==='string'&&/^\+549(?:11|[23]\d)\d{8}$/.test(value)
const unavailable=()=>new Error('El envío del código no está disponible.')

// La selección del proveedor y el permiso para enviar SMS son independientes.
// El servidor no debe crear este transporte en el modo de simulación.
export function entregaBrevo(env={},request=fetch){
  const {DALEGO_BREVO_API_KEY:key,DALEGO_BREVO_FROM:from,DALEGO_BREVO_SMS_SENDER:sender}=env
  if(env.DALEGO_CONTACT_PROVIDER!=='brevo'||typeof key!=='string'||!/^[!-~]{20,1024}$/.test(key))return null
  const mail=email(from)
  const sms=env.DALEGO_BREVO_SMS_ENABLED==='1'&&typeof sender==='string'&&/^(?:[A-Za-z0-9]{1,11}|\d{1,15})$/.test(sender)
  if(!mail&&!sms)return null
  const supports=channel=>channel==='sms'?sms:channel==='email'&&mail
  async function deliver({channel,to,code,expiresInSeconds}={}){
    if(!supports(channel)||typeof code!=='string'||!/^\d{8}$/.test(code)||expiresInSeconds!==600)throw unavailable()
    const text=channel==='sms'
    if(!(text?phone(to):email(to)))throw unavailable()
    const url=text?'https://api.brevo.com/v3/transactionalSMS/send':'https://api.brevo.com/v3/smtp/email'
    // Un solo SMS sin caracteres que requieran Unicode. No incluir datos de la ficha.
    const payload=text?{
      sender,recipient:to.slice(1),type:'transactional',unicodeEnabled:false,
      content:'DaleGo. Tu codigo es '+code+'. Vence en 10 minutos. No lo compartas con nadie.'
    }:{
      sender:{email:from,name:'DaleGo'},to:[{email:to}],subject:'Verificá tu correo en DaleGo',
      textContent:'Tu código de verificación de DaleGo es '+code+'. Vence en 10 minutos.\n'+
        'Ingresalo solo en DaleGo. No lo compartas con nadie. Si no lo pediste, ignorá este mensaje.'
    }
    try{
      const response=await request(url,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
        headers:{'api-key':key,'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify(payload)
      })
      if(response.status===201){
        const receipt=await response.json()
        const id=receipt?.messageId
        const valid=text
          ?(Number.isInteger(id)&&id>0)||(typeof id==='string'&&/^[1-9]\d*$/.test(id))
          :typeof id==='string'&&id.trim()
        if(valid)return
      }else await response.body?.cancel()
    }catch{
      // Nunca reenviar automáticamente, exponer la respuesta ni registrar destinos o códigos.
    }
    throw unavailable()
  }
  deliver.supports=supports
  return deliver
}
