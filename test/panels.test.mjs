import {test} from 'node:test'
import assert from 'node:assert/strict'
import {panel, quoteForm, estimate, command} from '../public/panels.js'
import {calculate} from '../src/money.mjs'
import {fixture, createJob, offer} from './support/http.mjs'

// Verifica el HTML y los datos que enviará cada formulario, sin simular un navegador.
const format = {
  money: cents => 'ARS_cents_' + cents,
  date: iso => iso,
  status: code => code,
}
async function context({api}) {
  return {api, ...format, state:await api('/api/state'), jobs:(await api('/api/jobs')).jobs}
}
function serialize(ctx,kind,id,fields) {
  const form = new FormData()
  for (const [name,value] of Object.entries(fields)) {
    for (const v of [value].flat()) form.append(name,v)
  }
  return command(ctx,kind,id,form)
}
async function submit(ctx,kind,id,fields) {
  const [path,body] = serialize(ctx,kind,id,fields)
  return ctx.api(path,body)
}

test('el anticipo al prestador coincide con el servidor incluso en bordes de redondeo', () => {
  for (const commission_bps of [0,1,15,2300,3333,9999,10000]) {
    const settings = {commission_enabled:1,commission_bps}
    const ctx = {...format,state:{settings}}
    for (let cents=0;cents<1200;cents+=7) {
      const quote = {...offer, travel:cents, labor:0}
      const html = estimate(ctx,quote,false)
      const expected = calculate(quote,settings)
      assert.deepEqual(html.match(/ARS_cents_\d+/g), [
        expected.total, expected.base, expected.commission, expected.total - expected.commission
      ].map(format.money))
    }
    assert.match(estimate(ctx,offer,true),/ARS_cents_0</)
  }
})

test('el formulario reconoce agrupamientos en ARS y rechaza datos ambiguos o fracciones de centavo',()=>{
  const body = travel => serialize({},'quote','job',{travel,labor:'25.000',parts:'15.000,00',eta_min:24,note:offer.note})[1]
  assert.deepEqual(body('10.000'),offer)
  assert.equal(body('10.000,05').travel,1_000_005)
  assert.equal(body('0,01').travel,1)
  assert.equal(body('19.90').travel,1_990)
  for (const n of ['0,001','0.001','-2','15.99,00','abc','1e3','90071992547409,92']) assert.throws(()=>body(n))
  assert.throws(()=>serialize({state:{}},'rules','',{commission_bps:'0.100'}),/porcentaje/)
  assert.throws(()=>serialize({},'quote','job',{extra:'250',eta_min:10}),/Detallá/)
})

test('los dos paneles integran sus formularios con la API y escapan texto de terceros', async t=>{
  const {session} = await fixture(t)
  const driver = await session('driver')
  const provider = await session('provider')
  const admin = await session('admin')
  const p = await context(provider)
  const a = await context(admin)
  async function checkPanels() {
    const cases = [
      [provider,['jobs','profile','account']],
      [admin,['overview','providers','ledger','zones','rules','incidents']]
    ]
    for (const [client,tabs] of cases) {
      const ctx = await context(client)
      for (const tab of tabs) {
        const html = await panel({...ctx,tab})
        assert.match(html,/<h1>/)
        assert.doesNotMatch(html,/<img|undefined/)
      }
    }
  }
  await checkPanels()
  await submit(p,'profile','',{zone_id:p.state.zones[0].id,services:p.state.profile.services,
    radius_km:12,schedule:'24 hs',bio:'<img> en la ficha',available:1})
  await submit(a,'approve',provider.user.id,{approved:1})
  await submit(p,'client','',{phone:driver.user.phone,evidence:'<img> en la acreditación'})
  await submit(a,'exemption',(await a.api('/api/admin')).exemptions[0].id,{approved:1})
  const path = await createJob(driver,{description:'<img> en la descripción'})
  await checkPanels()
  const {job} = await p.api(path)
  assert.match(quoteForm(p,job),/data-pa-form="quote"/)
  const quote = await submit(p,'quote',job.id,{travel:'10.000',labor:'25.000',parts:'15.000',eta_min:24})
  await driver.api(path+'/accept',{quote_id:quote.id,payment:'cash'})
  const incident = await driver.api(path+'/incidents',{body:'<img> en la incidencia'})
  await checkPanels()
  await submit(a,'resolve',incident.id,{resolution:'<img> en la resolución'})
  for (const status of ['en_route','arrived','working','completed']) await p.api(path+'/status',{status})
  await checkPanels()
  await submit(a,'payment','',{amount:'3.500,00',provider_id:provider.user.id,note:'<img> en el recibo'})
  assert.equal((await p.api('/api/account')).balance,0)
  await submit(a,'rules','',{commission_enabled:1,commission_bps:'7,50',cash_enabled:1,transfer_enabled:1,
    registration_cents:'0',monthly_cents:'0',promo_until:'2097-12-31T23:30:15'})
  const {settings} = await a.api('/api/state')
  assert.equal(settings.commission_bps,750)
  assert.equal(settings.promo_until,'2098-01-01T02:30:15.000Z')
  assert.match(await panel({...await context(admin),tab:'rules'}),/2097-12-31T23:30:15/)
  await submit(a,'zone','',{name:'<img> zona',department:'Departamento',country:'Argentina',
    province:'Tucumán',lat:'-26.5',lon:'-65.25',radius_km:'2',active:1})
  await checkPanels()
})
