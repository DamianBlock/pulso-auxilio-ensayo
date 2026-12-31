import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {fixture,createJob,contractJob} from './support/http.mjs'
import {start} from '../src/server.mjs'
import {panel, command} from '../public/panels.js'

const rules='/api/admin/settings'
const adminView=async admin=>(await admin.api('/api/admin')).settings_history
async function render(client,tab) {
  return panel({api:client.api,tab,state:await client.api('/api/state'),money:String,date:String})
}

test('el historial y las condiciones de alta son privados y sobreviven a cambios comerciales',async t=>{
  const {session}=await fixture(t)
  const admin=await session('admin'),provider=await session('provider'),driver=await session('driver')
  const initial=(await admin.api('/api/state')).settings
  const first=await adminView(admin)
  assert.equal(first.length,1)
  assert.equal(first[0].actor_id,null)
  assert.equal(first[0].updated_at,initial.updated_at)
  assert.equal(first[0].commission_bps,1000)
  const path=await createJob(driver)
  const original=await contractJob(driver,provider,path)
  await admin.api(rules,{...initial,commission_bps:725,expected_updated_at:initial.updated_at})
  const versions=await adminView(admin)
  assert.equal(versions.length,2)
  assert.deepEqual(versions[1],first[0])
  assert.equal(versions[0].actor_id,admin.user.id)
  assert.equal(versions[0].actor_name,admin.user.name)
  assert.equal(versions[0].commission_bps,725)
  assert.deepEqual((await provider.api(path)).contract,original)
  const account=await provider.api('/api/account')
  assert.deepEqual(account.subscription.terms,initial)
  assert.ok(!('settings_history' in account))
  for(const client of [driver,provider,await session()]){
    const state=await client.api('/api/state')
    assert.ok(!('settings_history' in state || 'subscription' in state))
    await client.denied('/api/admin',undefined,[401,403])
  }
  await driver.denied('/api/account',undefined,[403])
  const html=await render(admin,'rules')
  assert.match(html,/Historial de condiciones/)
  assert.match(html,/Versión 2/)
  assert.ok(html.includes('name="expected_updated_at" value="'+versions[0].updated_at+'"'))
  assert.match(html,/7,25 %/)
  assert.match(await render(provider,'account'),/Condiciones de tu alta[\s\S]*10,00 %/)
})

test('dos ediciones de la misma versión no se pisan y los rechazos no agregan historial',async t=>{
  const {session}=await fixture(t)
  const a=await session('admin'),b=await session('admin')
  const state=await a.api('/api/state')
  const initial=state.settings
  const form=new FormData()
  for(const key of ['commission_enabled','cash_enabled','transfer_enabled'])form.set(key,'1')
  form.set('expected_updated_at',initial.updated_at)
  form.set('commission_bps','8,00')
  const [url,values]=command({state},'rules','',form)
  assert.equal(values.expected_updated_at,initial.updated_at)
  assert.equal(url,rules)
  // Ambas escrituras reciben exactamente el mismo milisegundo del reloj.
  t.mock.method(Date,'now',()=>Date.parse(initial.updated_at))
  const edits=await Promise.all([a.raw(url,values),b.raw(url,{...values,commission_bps:1500})])
  assert.deepEqual(edits.map(x=>x.status).sort(),[200,409])
  const current=(await a.api('/api/state')).settings
  assert.ok(current.updated_at>initial.updated_at)
  assert.equal(current.commission_bps,edits[0].status===200 ? 800:1500)
  const audit=(await a.api('/api/admin')).audit
  assert.equal(audit.filter(x=>x.action==='settings').length,1)
  for(const promo_until of ['2031-02-29T18:45:00Z','mañanaZ','2027-10-10T24:00:00Z']){
    await a.denied(url,{...current,promo_until},[400])
  }
  assert.equal((await adminView(a)).length,2)
  await a.api(url,{...current,expected_updated_at:current.updated_at,promo_until:'2032-02-29T18:45Z'})
  const latest=await adminView(a)
  assert.equal(latest.length,3)
  assert.equal(latest[0].promo_until,'2032-02-29T18:45:00.000Z')
  assert.ok(latest[0].updated_at>latest[1].updated_at)
})

test('la actualización de SQLite 001 a 013 conserva condiciones y respaldos históricos al reiniciar',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'pulso-upgrade-'))
  const filename=join(dir,'prueba.sqlite')
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const sql=async file=>readFile(new URL('../db/'+file+'.sql',import.meta.url),'utf8')
  const stamp='2026-10-01T03:00:00.000Z'
  const original=new DatabaseSync(filename)
  try{
    original.exec('CREATE TABLE schema_versions(version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
    original.exec((await sql('001')).replaceAll('BIGINT','INTEGER').replaceAll('DOUBLE PRECISION','REAL')
      .replace(/^-- @sqlite /gm,'').replace(/^\);$/gm,') STRICT;'))
    original.exec(await sql('001-sqlite'))
    original.prepare("INSERT INTO schema_versions VALUES ('001',?)").run(stamp)
    original.prepare("INSERT INTO settings VALUES ('main',1175,1,1,0,1,12500,'',?,0)").run(stamp)
    original.prepare("INSERT INTO users VALUES ('p','provider','Taller','demo','!',?)").run(stamp)
    original.prepare("INSERT INTO subscriptions VALUES ('p',?,?)").run('{"commission_bps":725}',stamp)
  }finally{original.close()}
  for(let i=0;i<2;i++){
    const app=await start({filename,url:'',listen:false})
    try{
      const {db}=app
      assert.deepEqual((await db.all('SELECT version FROM schema_versions ORDER BY version')).map(x=>x.version),['001','002','003','004','005','006','007','008','009','010','011','012','013'])
      assert.equal((await db.get('SELECT count(*) AS n FROM settings_history')).n,1)
      const {actor_id,...snapshot}=await db.get('SELECT * FROM settings_history')
      const {id,...active}=await db.get('SELECT * FROM settings')
      assert.equal(id,'main')
      assert.equal(actor_id,null)
      assert.equal(active.commission_bps,1175)
      assert.equal(active.updated_at,stamp)
      assert.deepEqual(snapshot,active)
      assert.equal((await db.get('SELECT terms FROM subscriptions')).terms,'{"commission_bps":725}')
      await assert.rejects(db.run('UPDATE settings_history SET commission_bps=0'),/inmutable/)
      await assert.rejects(db.run('DELETE FROM settings_history'),/inmutable/)
      await assert.rejects(db.run('INSERT OR REPLACE INTO settings_history SELECT * FROM settings_history'),/inmutable/)
      assert.deepEqual(await db.all('PRAGMA foreign_key_check'),[])
    }finally{await app.close()}
  }
})
