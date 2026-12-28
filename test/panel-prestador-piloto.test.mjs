import {test} from 'node:test'
import assert from 'node:assert/strict'
import {panel,command,ingresosPiloto} from '../public/panels.js'
import {SERVICES,TRANSPORTS,VEHICLE_TYPES} from '../src/util.mjs'

const charge=(created_at,total,amount)=>({kind:'charge',created_at,total,amount})
const context=()=>({
  tab:'jobs',money:String,date:String,status:String,
  state:{pilot:true,user:{role:'provider'},zones:[{id:'t',name:'Tafí Viejo',active:1}],
    transports:TRANSPORTS,vehicle_types:VEHICLE_TYPES,services:SERVICES,
    profile:{approved:1,available:1,documentation:{valid:true},transport:'moto',zone_id:'t',
      radius_km:10,vehicle_types:['car','moto'],services:['maintenance']}},
  jobs:[]
})
test('el panel del piloto separa pedidos activos, cercanos, ya cotizados e históricos',async()=>{
  const ctx=context()
  const order={service:'maintenance',vehicle:'Auto modelo A',vehicle_type:'car',status:'open',
    description:'<img> Prueba',zone_name:'Tafí Viejo',created_at:'2026-12-28T13:00:00Z'}
  ctx.jobs=[{...order,id:'lejano',distance_km:7},{...order,id:'cotizado',quoted:1},
    {...order,id:'cercano',distance_km:0},{...order,id:'activo',status:'accepted'},
    {...order,id:'historico',status:'completed'},{...order,id:'baja',status:'cancelled'}]
  const html=await panel(ctx)
  assert.doesNotMatch(html,/<img>|undefined/)
  assert.match(html,/Vehículo a atender[\s\S]*Auto modelo A[\s\S]*Llegás en[\s\S]*Moto/)
  assert.match(html,/Menos de 1 km/)
  assert.match(html,/data-pa-action="availability"/)
  assert.match(html,/#job\/activo[\s\S]*Pedidos cercanos[\s\S]*#job\/cercano[\s\S]*#job\/lejano[\s\S]*Presupuestos enviados[\s\S]*#job\/cotizado/)
  assert.match(html,/href="#account">Ganancias y comisiones/)
  assert.match(html,/href="#history">Historial · 2/)
  assert.doesNotMatch(html,/#job\/historico|#job\/baja/)
  assert.equal(command(ctx,'availability')[1].available,0)
  ctx.state.profile.available=0
  const paused=await panel(ctx)
  assert.match(paused,/Seguir trabajo/)
  assert.match(paused,/Activar pedidos/)
  assert.doesNotMatch(paused,/Cotizar pedido/)
  assert.match(paused,/href="#history">Historial · 2/)
  ctx.state.profile.approved=0
  assert.doesNotMatch(await panel(ctx),/data-pa-action="availability"/)
  ctx.state.pilot=false
  const demo=await panel(ctx)
  assert.doesNotMatch(demo,/pa-job-card|Ganancias y comisiones|href="#history"/)
  assert.match(demo,/Historial[\s\S]*#job\/historico[\s\S]*#job\/baja/)
})

test('solo se computan cargos al cierre con hora local de Tucumán y semanas desde el lunes',()=>{
  const ledger=[
    charge('2026-12-28T02:59:59.999Z',500,20),
    charge('2026-12-28T03:00:00.000Z',900,90),
    charge('2026-12-29T02:59:59.999Z',100,0),
    charge('2026-12-29T03:00:00.000Z',150,15),
    {kind:'payment',amount:-20,created_at:'2026-12-29T03:01:00.000Z'}]
  const {day,week}=ingresosPiloto(ledger,'2026-12-29T03:05:00Z')
  assert.deepEqual(day,{count:1,total:150n,commission:15n,after:135n})
  assert.deepEqual(week,{count:3,total:1150n,commission:105n,after:1045n})
  const monday=ingresosPiloto(ledger,'2026-12-28T23:00:00Z')
  assert.equal(monday.day.count,2) // El registro del martes no se muestra el lunes.
  assert.deepEqual(monday.day,monday.week)
  assert.equal(ingresosPiloto([charge('2026-12-28T03:20:00Z',null,25)],'2026-12-29T03:05:00Z'),null)
})

test('la cuenta separa el saldo de los totales de trabajos y preserva centavos',async()=>{
  const ctx=context()
  ctx.tab='account'
  const now=new Date().toISOString()
  ctx.api=async path=>{
    assert.equal(path,'/api/account')
    return {ledger:[charge(now,10001,1),charge(now,10002,2)],balance:2,exemptions:[]}
  }
  const html=await panel(ctx)
  assert.match(html,/<h1>Ganancias y comisiones<\/h1>[\s\S]*simuladas[\s\S]*después de la comisión/)
  assert.match(html,/Hoy[\s\S]*20003[\s\S]*Después de comisión[\s\S]*20000[\s\S]*Esta semana/)
  assert.match(html,/Comisiones pendientes · Saldo simulado[\s\S]*<h2>2<\/h2>/)
  ctx.state.pilot=false
  assert.doesNotMatch(await panel(ctx),/Esta semana|Después de comisión|Ganancias y comisiones/)
})

test('sin ficha o con ficha pendiente hay acceso a ganancias e historial sin habilitar pedidos',async()=>{
  for(const profile of [null,{approved:0}]){
    const ctx=context()
    ctx.state.profile=profile
    const jobs=await panel(ctx)
    assert.match(jobs,/href="#account"/)
    assert.match(jobs,/href="#history">Historial<svg/)
    assert.doesNotMatch(jobs,/data-pa-action="availability"/)
    ctx.tab='account'
    ctx.api=async()=>({ledger:[],balance:0,subscription:null,exemptions:[]})
    const account=await panel(ctx)
    assert.match(account,/0 trabajos[\s\S]*Sin movimientos/)
    assert.match(account,/Podrás acreditar clientes propios/)
    assert.doesNotMatch(account,/data-pa-form="client"|NaN|undefined/)
  }
})

test('una respuesta de cuenta incompleta permite reintentar sin mostrar montos inventados',async()=>{
  const ctx=context()
  ctx.tab='account'
  ctx.money=()=>assert.fail('No se puede mostrar un importe sin datos.')
  for(const data of [null,{}, {ledger:[],exemptions:[],balance:null}]){
    ctx.api=async()=>data
    const html=await panel(ctx)
    assert.match(html,/data-pa-action="refresh"[\s\S]*No pudimos cargar tu cuenta/)
    assert.doesNotMatch(html,/Sin movimientos|0 trabajos/)
  }
})
