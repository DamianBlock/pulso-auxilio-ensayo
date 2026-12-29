import {test} from 'node:test'
import assert from 'node:assert/strict'
import {constants, copyFile, mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openDb} from '../src/db.mjs'
import {bootstrap} from '../src/auth.mjs'
import {createExample} from '../src/example.mjs'
import {jobsApi} from '../src/jobs.mjs'
import {management} from '../src/management.mjs'
import {settingsOf} from '../src/util.mjs'
import {changeMarketing, lastChoice, legalState, recordConsent} from '../src/consentimiento.mjs'

// Comparar filas completas, incluidas las instantáneas JSON, sin depender del
// orden físico de SQLite ni fijar una versión concreta del esquema o los textos.
async function snapshot(db){
  const result={}
  for(const [table,sort] of [
    ['schema_versions','version'],['settings_history','updated_at'],['jobs','id'],['quotes','id'],
    ['contracts','job_id'],['ledger','id'],['pilot_consents','user_id,version'],
    ['pilot_marketing','user_id,version,seq']
  ])result[table]=await db.all('SELECT * FROM '+table+' ORDER BY '+sort)
  return result
}

test('recuperación aislada del piloto conserva contrato, movimientos y aceptaciones de dos ediciones',async t=>{
  // El origen siempre es nuevo y en memoria, incluso si alguien configuró DATABASE_URL.
  const dir=await mkdtemp(join(tmpdir(),'dalego-restauracion-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const backup=join(dir,'copia.sqlite')
  const destino=join(dir,'restaurada.sqlite')
  const origen=await openDb({filename:':memory:',url:''})
  try{
    const actors=await bootstrap(origen,true)
    const client=actors.get('driver'), tech=actors.get('provider'), admin=actors.get('admin')
    const settings=await settingsOf(origen)
    const {version}=legalState(client,null,settings)
    const common={version,terms:true,privacy:true,marketing:false}
    async function marketing(tx,enabled){
      const choice=await lastChoice(tx,client)
      return changeMarketing(tx,client,{version,expected_user_id:client.id,marketing:enabled},choice)
    }

    await origen.transaction(async tx=>{
      // El historial de una edición anterior debe sobrevivir a la nueva aceptación.
      const past='2000-01-01T00:00:00.000Z'
      await tx.run(`INSERT INTO pilot_consents
        (user_id,version,role,accepted_at,terms,privacy,documents_json,marketing)
        VALUES (?,'anterior-ficticia','driver',?,1,1,?,0)`,client.id,past,JSON.stringify({terms:'Ensayo previo'}))
      await tx.run(`INSERT INTO pilot_marketing (user_id,version,seq,enabled,recorded_at)
        VALUES (?,'anterior-ficticia',1,0,?)`,client.id,past)
      await recordConsent(tx,client,{...common,expected_user_id:client.id,marketing:true})
      await marketing(tx,false)
      await recordConsent(tx,tech,{...common,expected_user_id:tech.id,documentation:true,commercial:true,
        service:true,settings_at:settings.updated_at})
    })
    const {car}=await createExample(origen,actors)
    const path='/api/jobs/'+car
    const quote=await origen.get('SELECT id FROM quotes WHERE job_id=? AND provider_id=?',car,tech.id)
    const post=(user,action,body)=>origen.transaction(db=>jobsApi({db,user,path:path+action,method:'POST',body}))
    await post(client,'/accept',{quote_id:quote.id,payment:'cash'})
    for(const status of ['en_route','arrived','working','completed'])await post(tech,'/status',{status})
    const payment=db=>db.transaction(tx=>management({db:tx,user:admin,path:'/api/admin/payment',method:'POST',
      body:{provider_id:tech.id,amount:100000,note:'Pago parcial de prueba'}}))
    await payment(origen)

    const before=await snapshot(origen)
    assert.equal(before.contracts.length,1)
    assert.equal(before.contracts[0].quote_id,quote.id)
    assert.equal(before.contracts[0].commission,350000)
    assert.equal(before.ledger.length,2)
    assert.equal(before.pilot_consents.length,3)
    assert.equal(before.pilot_marketing.length,4)
    await origen.run('VACUUM INTO ?',backup)
    // El cambio posterior a la copia solo existe en el origen.
    await origen.transaction(tx=>marketing(tx,true))
    assert.equal((await lastChoice(origen,client)).enabled,1)

    await copyFile(backup,destino,constants.COPYFILE_EXCL)
    const restored=await openDb({filename:destino,url:''})
    try{
      assert.equal((await restored.get('PRAGMA integrity_check')).integrity_check,'ok')
      assert.deepEqual(await restored.all('PRAGMA foreign_key_check'),[])
      assert.deepEqual(await snapshot(restored),before)
      const choice=await lastChoice(restored,client)
      assert.equal(choice.enabled,0)
      assert.equal(legalState(client,choice,settings).pending,false)
      const account=await management({db:restored,user:tech,path:'/api/account',method:'GET',pilot:true})
      assert.equal(account.balance,250000)
      await assert.rejects(payment(restored),{status:409})
      for(const sql of [
        'UPDATE contracts SET total=total+1',
        'UPDATE ledger SET amount=amount+1',
        'UPDATE pilot_consents SET documents_json=documents_json',
        'UPDATE pilot_marketing SET enabled=1-enabled'
      ])await assert.rejects(restored.run(sql),/inmutable/)
      assert.deepEqual(await snapshot(restored),before)
    }finally{await restored.close()}
  }finally{await origen.close()}
})
