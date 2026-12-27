import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {cloudConfig} from '../src/cloud.mjs'
import {start} from '../src/server.mjs'
import {trialPool} from '../src/trial.mjs'
import {inProcess, requestBody, offer} from './support/http.mjs'

const origin='https://auxilio-prueba.invalid'
const host=new URL(origin).host
const config={...cloudConfig({RENDER_EXTERNAL_URL:origin}),listen:false}
const trialCookie='__Host-auxilio'

async function web(t){
  const app=await start(config)
  t.after(()=>app.close())
  // Se simula el HTTP interno del proxy. Ninguna solicitud sale del proceso.
  return function browser(){
    const jar=new Map()
    async function request(path,data,expected=200,overrides={}){
      const headers={Host:host,Origin:origin,'Content-Type':'application/json'}
      if(jar.size)headers.Cookie=[...jar.values()].join('; ')
      const response=await inProcess(app.server,new URL(path,'http://127.0.0.1'),{
        method:data===undefined?'GET':'POST', headers:{...headers,...overrides},
        body:JSON.stringify(data),signal:AbortSignal.timeout(10000)
      })
      assert.equal(response.status,expected,path)
      const cookies=response.headers.getSetCookie()
      for(const cookie of cookies){
        const pair=cookie.split(';',1)[0], name=pair.split('=',1)[0]
        assert.match(cookie,/; Secure(?:;|$)/i)
        assert.match(cookie,/; HttpOnly(?:;|$)/i)
        assert.match(cookie,/; SameSite=Strict(?:;|$)/i)
        assert.match(cookie,/; Path=\/(?:;|$)/i)
        assert.doesNotMatch(cookie,/; Domain=/i)
        if(pair===name+'=')jar.delete(name)
        else jar.set(name,pair)
      }
      if(expected!==200)assert.deepEqual(cookies,[])
      const body=response.headers.get('content-type').startsWith('application/json')
        ? await response.json() : await response.text()
      return {body,headers:response.headers,cookies}
    }
    const api=async(path,data)=>(await request(path,data)).body
    const role=as=>api('/api/demo',{as})
    return {request,api,role,jar}
  }
}

test('la demo web exige HTTPS y rechaza credenciales, bases operativas y opciones incompatibles',async()=>{
  assert.equal(config.host,'0.0.0.0')
  assert.equal(config.publicOrigin,origin)
  assert.equal(config.filename,':memory:')
  assert.equal(config.url,'')
  assert.equal(cloudConfig({PUBLIC_ORIGIN:origin,PORT:'8050'}).port,8050)
  for(const publicOrigin of [undefined,'http://auxilio-prueba.invalid',origin+'/ruta',origin+'?a=1']){
    assert.throws(()=>cloudConfig({RENDER_EXTERNAL_URL:publicOrigin}))
  }
  for(const port of ['0','-1','65536','3.5','dato']){
    assert.throws(()=>cloudConfig({PUBLIC_ORIGIN:origin,PORT:port}))
  }
  for(const key of ['DB_FILE','DATABASE_URL','ADMIN_PASSWORD','ADMIN_PHONE']){
    assert.throws(()=>cloudConfig({PUBLIC_ORIGIN:origin,[key]:'valor-ficticio'}))
  }
  // Al desactivar el modo de ensayo, la demo convencional sigue limitada a localhost.
  for(const patch of [{trial:false},{trial:false,host:'127.0.0.1'},{trial:false,publicOrigin:''},
    {production:true},{demo:false},{example:false},{publicOrigin:''},{publicOrigin:'http://auxilio-prueba.invalid'},
    {filename:'no-crear.sqlite'},{url:'postgres://ejemplo.invalid/descartable'},{admin:{phone:'ficticio'}}]){
    await assert.rejects(start({...config,...patch}),{status:400})
  }
})

test('solo GET de estado inicia la práctica. El perfil ficticio requiere su propia sesión',async t=>{
  const browser=await web(t), b=browser()
  for(const path of ['/','/healthz','/app.js'])assert.deepEqual((await b.request(path)).cookies,[])
  await b.request('/api/jobs',undefined,401)
  await b.request('/api/demo',{as:'driver'},401)
  await b.request('/api/state',{},401)
  await b.request('/api/state',undefined,403,{Host:'ajeno.invalid'})
  assert.equal(b.jar.size,0)
  const {body,headers,cookies}=await b.request('/api/state')
  assert.equal(body.trial,true)
  assert.equal(body.demo,true)
  assert.equal(body.user,null)
  assert.equal(headers.get('permissions-policy'),'camera=(), microphone=(), geolocation=(self)')
  const page=await b.request('/')
  assert.equal(page.headers.get('permissions-policy'),headers.get('permissions-policy'))
  const policy=page.headers.get('content-security-policy')
  assert.match(policy,/img-src 'self' data: https:\/\/tile\.openstreetmap\.org;/)
  assert.match(policy,/connect-src 'self' https:\/\/photon\.komoot\.io https:\/\/router\.project-osrm\.org$/)
  assert.match(headers.get('x-robots-tag'),/noindex/)
  assert.equal(headers.get('cache-control'),'no-store')
  assert.equal(cookies.length,1)
  assert.match(cookies[0],/^__Host-auxilio=[0-9a-f]{64};/)
  assert.match(cookies[0],/; Max-Age=3600(?:;|$)/)
  const trial=b.jar.get(trialCookie)
  assert.deepEqual((await b.request('/api/state')).cookies,[])
  await b.request('/api/jobs',undefined,401)
  for(const path of ['/api/register','/api/login']){
    await b.request(path,{role:'driver',name:'Prueba',phone:'3815551278',password:'Texto-prueba-2026'},403)
  }
  await b.request('/api/demo',{as:'admin'},403,{Origin:'https://ajeno.invalid'})
  await b.request('/api/demo',{as:'admin'},403,{Host:'ajeno.invalid'})
  await b.request('/api/demo',{as:'desconocido'},404)
  const login=await b.request('/api/demo',{as:'driver'})
  assert.equal(login.cookies.length,1)
  assert.match(login.cookies[0],/^sid=[0-9a-f]{64};/)
  const firstSid=b.jar.get('sid')
  await b.request('/api/admin',undefined,403)
  await b.role('admin')
  assert.notEqual(b.jar.get('sid'),firstSid)
  assert.equal(b.jar.get(trialCookie),trial)
  await b.request('/api/jobs',undefined,401,{Cookie:trial+'; '+firstSid})
  await b.api('/api/logout',{})
  assert.equal(b.jar.has('sid'),false)
  assert.equal(b.jar.get(trialCookie),trial)
  const after=await b.api('/api/state')
  assert.equal(after.user,null)
  assert.equal(after.example_job_id,body.example_job_id)
  await b.request('/api/admin',undefined,401)
})

test('la portada de la demo ofrece dos instalaciones con ámbitos, nombres e íconos propios',async t=>{
  const crear=await web(t), b=crear()
  assert.doesNotMatch(await b.api('/'),/rel="manifest"/)
  assert.doesNotMatch(await b.api('/index.html'),/rel="manifest"/)
  const iconos=new Set()
  for(const tipo of ['cliente','conductor']){
    const inicio='/'+tipo+'/'
    assert.equal((await b.request('/'+tipo,undefined,308)).headers.get('location'),inicio)
    const pagina=await b.api(inicio)
    assert.ok(pagina.includes('rel="manifest" href="'+inicio+'manifest.webmanifest"'))
    assert.ok(pagina.includes('rel="apple-touch-icon" href="/'+tipo+'-192.png"'))
    const res=await b.request(inicio+'manifest.webmanifest')
    assert.match(res.headers.get('content-type'),/^application\/manifest\+json/)
    const manifiesto=JSON.parse(res.body)
    assert.equal(manifiesto.id,inicio)
    assert.equal(manifiesto.scope,inicio)
    assert.equal(manifiesto.start_url,inicio)
    assert.ok(manifiesto.name.toLowerCase().endsWith(' '+tipo))
    assert.equal(manifiesto.display,'standalone')
    for(const lado of [192,512]){
      const icono=manifiesto.icons.find(i=>i.sizes===lado+'x'+lado&&i.purpose==='any')
      assert.equal(icono.src,'/'+tipo+'-'+lado+'.png')
      assert.equal((await b.request(icono.src)).headers.get('content-type'),'image/png')
      iconos.add(icono.src)
    }
  }
  assert.equal(iconos.size,4)
  await b.request('/admin/manifest.webmanifest',undefined,404)
  await b.request('/cliente/api/admin',undefined,404)
  assert.equal(b.jar.size,0)
})

test('las dos apps pueden compartir un pedido de prueba sin intercambiar sesiones ni acceder a administración',async t=>{
  const crear=await web(t), b=crear()
  const app=tipo=>async(path,data,status=200)=>(await b.request(path,data,status,{'X-DaleGo-App':tipo})).body
  const cliente=app('cliente'),conductor=app('conductor')
  const {zones}=await b.api('/api/state')
  await b.role('admin')
  await app('admin')('/api/state',undefined,403)
  for(const canal of [cliente,conductor]){
    assert.equal((await canal('/api/state')).user,null)
    await canal('/api/demo',{as:'admin'},403)
  }
  await cliente('/api/demo',{as:'provider'},403)
  await conductor('/api/demo',{as:'driver'},403)
  await cliente('/api/demo',{as:'driver'})
  await conductor('/api/demo',{as:'second'})
  assert.equal((await cliente('/api/state')).user.role,'driver')
  assert.equal((await conductor('/api/state')).user.role,'provider')
  assert.equal((await b.api('/api/state')).user.role,'admin')
  for(const canal of [cliente,conductor]){
    await canal('/api/admin',undefined,403)
    await canal('/api/admin/consultas',{clave:randomUUID()},403)
  }
  const trabajo=await cliente('/api/jobs',requestBody(zones[0],{vehicle_type:'moto',
    service:'electrical',vehicle:'Moto de prueba',description:'Revisar luces de prueba'}))
  const path='/api/jobs/'+trabajo.id
  await conductor(path+'/quotes',offer)
  assert.equal((await cliente(path)).quotes.length,1)
  await conductor('/api/logout',{})
  assert.equal((await conductor('/api/state')).user,null)
  assert.equal((await cliente('/api/state')).user.role,'driver')
  assert.equal((await b.api('/api/state')).user.role,'admin')
})

test('dos visitantes del mismo origen e IP tienen perfiles, pedidos, cargos y ejemplos independientes',async t=>{
  const browser=await web(t), a=browser(), b=browser()
  const [first,second]=await Promise.all([a.api('/api/state'),b.api('/api/state')])
  assert.notEqual(a.jar.get(trialCookie),b.jar.get(trialCookie))
  assert.notEqual(first.example_job_id,second.example_job_id)
  assert.notEqual(first.example_moto_job_id,second.example_moto_job_id)
  await a.role('driver')
  assert.equal((await b.api('/api/state')).user,null)
  await b.role('admin')
  const crossed=a.jar.get(trialCookie)+'; '+b.jar.get('sid')
  await a.request('/api/admin',undefined,401,{Cookie:crossed})
  await a.request('/api/admin',undefined,403)
  await a.request('/api/admin',undefined,401,{Cookie:b.jar.get('sid')})
  const payload=requestBody(first.zones[0],{vehicle_type:'moto',vehicle:'Honda Wave 110',
    service:'electrical',description:'Revisar la luz trasera de prueba'})
  const path='/api/jobs/'+(await a.api('/api/jobs',payload)).id
  await b.request(path,undefined,404)
  assert.equal((await b.api('/api/jobs')).jobs.length,2)
  await a.role('second')
  const choice=await a.api(path+'/quotes',offer)
  await a.role('driver')
  await a.api(path+'/accept',{quote_id:choice.id,payment:'cash'})
  await a.role('second')
  for(const status of ['en_route','arrived','working','completed'])await a.api(path+'/status',{status})
  assert.equal((await a.api('/api/account')).balance,350000)
  await a.role('admin')
  const metricsA=(await a.api('/api/admin')).metrics
  const metricsB=(await b.api('/api/admin')).metrics
  assert.deepEqual([metricsA.jobs,metricsA.completed,metricsA.balance],[3,1,350000])
  assert.deepEqual([metricsB.jobs,metricsB.completed,metricsB.balance],[2,0,0])
  await b.role('second')
  assert.equal((await b.api('/api/account')).balance,0)
  assert.equal((await a.api('/api/state')).user.role,'admin')
})

test('la simulación cotiza las doce categorías para auto y moto una sola vez y excluye insumos de la comisión',async t=>{
  const browser=await web(t), b=browser()
  const {services,zones}=await b.api('/api/state')
  assert.equal(Object.keys(services).length,12)
  await b.role('driver')
  for(const [service,description] of Object.entries(services)){
    for(const [vehicle_type,vehicle] of [['car','Fiat Palio'],['moto','Honda Wave 110']]){
      const data=requestBody(zones[0],{service,description,vehicle_type,vehicle,simulate:true,request_id:randomUUID()})
      if(service==='tow')Object.assign(data,{destination_address:'Taller de ejemplo',destination_lat:zones[0].lat-0.02,
        destination_lon:zones[0].lon,route_m:3000})
      const first=await b.api('/api/jobs',data)
      const path='/api/jobs/'+first.id
      const {quotes,job}=await b.api(path)
      assert.equal(job.vehicle_type,vehicle_type)
      const expected=service==='tow'?['tow','van']:['moto','van']
      assert.deepEqual(quotes.map(q=>q.transport).sort(),expected,service)
      if(service==='tow'){
        assert.equal(job.tow_km,3)
        assert.equal(job.tow_estimated,false)
        const sorted=[...quotes].sort((a,b)=>a.total-b.total)
        assert.deepEqual(sorted.map(q=>q.total),[3500000,3780000])
        assert.ok(sorted[0].eta_min>sorted[1].eta_min)
        assert.ok(sorted.every(q=>q.demo_rating&&q.rating>0&&q.review_count>0&&q.distance_km>0))
        assert.notEqual(sorted[0].rating,sorted[1].rating)
      }
      for(const q of quotes){
        assert.match(q.note,/simulado/i)
        assert.equal(q.can_accept,1)
        assert.equal(q.base,q.travel+q.labor+q.extra)
        assert.equal(q.total,q.base+q.materials+q.parts+q.other)
        if(['maintenance','wash','fuel'].includes(service))assert.ok(q.materials>0)
        if(['maintenance','tire','parts'].includes(service))assert.ok(q.parts>0)
      }
      assert.deepEqual(await b.api('/api/jobs',data),first)
      assert.deepEqual((await b.api(path)).quotes,quotes)
      const selected=quotes[0]
      await b.api(path+'/accept',{quote_id:selected.id,payment:'cash'})
      const {contract}=await b.api(path)
      assert.equal(contract.base,selected.base)
      assert.equal(contract.total,selected.total)
      assert.equal(contract.commission,Number((BigInt(selected.base)*1000n+5000n)/10000n))
      assert.deepEqual(await b.api('/api/jobs',data),first)
    }
  }
  assert.equal((await b.api('/api/jobs')).jobs.length,26)
})

test('sin simulación no hay ofertas automáticas y un reintento conserva la elección inicial',async t=>{
  const browser=await web(t), b=browser()
  const {zones}=await b.api('/api/state')
  await b.role('driver')
  for(const option of [{},{simulate:false}]){
    const body=requestBody(zones[0],{...option,vehicle_type:'car',service:'wash',request_id:randomUUID()})
    const first=await b.api('/api/jobs',body)
    const path='/api/jobs/'+first.id
    assert.deepEqual((await b.api(path)).quotes,[])
    assert.deepEqual(await b.api('/api/jobs',{...body,simulate:true}),first)
    assert.deepEqual((await b.api(path)).quotes,[])
  }
})

test('la simulación respeta cobertura, aprobación y el canal de un cliente propio',async t=>{
  const browser=await web(t), b=browser()
  const {zones}=await b.api('/api/state')
  const {user:driver}=await b.role('driver')
  const {user:tech}=await b.role('second')
  await b.api('/api/exemptions',{phone:driver.phone,evidence:'Relación ficticia para la práctica'})
  await b.role('admin')
  const {exemptions}=await b.api('/api/admin')
  await b.api('/api/admin/exemption',{id:exemptions[0].id,approved:1})
  const distant={name:'Localidad de práctica',department:'Prueba',province:'Prueba',country:'Argentina',
    active:1,lat:-35,lon:-61,radius_km:2}
  await b.api('/api/admin/zones',distant)
  await b.role('driver')
  const far=(await b.api('/api/state')).zones.find(z=>z.name===distant.name)
  const data={vehicle_type:'car',service:'scan',simulate:true}
  const remote=await b.api('/api/jobs',requestBody(far,data))
  assert.deepEqual((await b.api('/api/jobs/'+remote.id)).quotes,[])
  const direct=await b.api('/api/jobs',requestBody(zones[0],{...data,personal_provider_id:tech.id}))
  const path='/api/jobs/'+direct.id
  const {quotes}=await b.api(path)
  assert.deepEqual(quotes.map(q=>q.provider_id),[tech.id])
  await b.api(path+'/accept',{quote_id:quotes[0].id,payment:'cash'})
  assert.equal((await b.api(path)).contract.commission,0)
  await b.role('admin')
  await b.api('/api/admin/approve',{id:tech.id,approved:0})
  await b.role('driver')
  const open=await b.api('/api/jobs',requestBody(zones[0],data))
  assert.deepEqual((await b.api('/api/jobs/'+open.id)).quotes.map(q=>q.transport),['van'])
})

test('al vencer la práctica, se protege la operación en curso y se descartan los datos al liberar el cupo',async t=>{
  let now=0
  const pool=trialPool({max:1,clock:()=>now})
  t.after(()=>pool.close())
  let cookie=''
  const response={setHeader(name,value){
    assert.equal(name,'Set-Cookie')
    cookie=value.split(';',1)[0]
  }}
  const acquire=(method,path,token=cookie)=>pool.acquire({method,headers:{cookie:token}},response,path)
  const first=await acquire('GET','/api/state')
  const old=cookie
  assert.ok(old)
  await assert.rejects(acquire('GET','/api/state',''),{status:429})
  now=3599999
  const same=await acquire('GET','/api/state')
  assert.equal(same.db,first.db)
  same.release()
  now=3600000
  await assert.rejects(acquire('POST','/api/demo'),{status:401})
  assert.equal((await first.db.get('SELECT COUNT(*) AS count FROM jobs')).count,2)
  first.release()
  await assert.rejects(acquire('GET','/api/jobs'),{status:401})
  await assert.rejects(first.db.get('SELECT 1'))
  const fresh=await acquire('GET','/api/state')
  assert.notEqual(cookie,old)
  assert.notEqual(fresh.examples.moto,first.examples.moto)
  await assert.rejects(acquire('GET','/api/jobs',old),{status:401})
  fresh.release()
})

test('el ensayo permite presentar documentos ficticios y rechaza identificadores personales',async t=>{
  const b=(await web(t))()
  const {zones}=await b.api('/api/state')
  await b.role('driver')
  await b.request('/api/jobs',requestBody(zones[0],{dni:'00000001'}),400)
  await b.role('provider')
  const {profile}=await b.api('/api/state')
  assert.equal(profile.documentation.example,true)
  await b.request('/api/profile',{...profile,dni:'00000001'},400)
  await b.request('/api/profile',{...profile,documents:{example:true,dni:'00000001'}},400)
  await b.request('/api/profile',{...profile,documents:{dni:'00000001'}},400)
  const updated=await b.api('/api/profile',{...profile,documents:{example:true}})
  assert.equal(updated.approved,0)
  await b.role('admin')
  await b.api('/api/admin/approve',{id:profile.id,approved:1})
  const review=(await b.api('/api/admin')).providers.find(p=>p.id===profile.id)
  assert.equal(review.approved,1)
  assert.equal(review.documentation.example,true)
})
