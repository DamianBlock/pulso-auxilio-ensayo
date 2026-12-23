import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculate, concepts } from '../src/money.mjs'

const standard = Object.freeze({ commission_enabled: 1, commission_bps: 1000 })
const example = Object.freeze({ travel: 1000000, labor: 2500000, parts: 1500000 })

test('con repuestos: $50.000 totales, $35.000 de base y $3.500 de comisión', () => {
  assert.deepEqual(calculate(example, standard), { total: 5000000, base: 3500000, commission: 350000 })
})

test('sin repuestos: extra autorizado suma a la base, materiales y otros no', () => {
  const quote = { travel: 1500, labor: 2500, extra: 500, materials: 3200, other: 320 }
  assert.deepEqual(calculate(quote, standard), { total: 8020, base: 4500, commission: 450 })
})

test('servicio gratuito y venta sin conceptos comisionables', () => {
  assert.deepEqual(calculate({ labor: 0 }, standard), { base: 0, total: 0, commission: 0 })
  assert.deepEqual(calculate({ parts: 550, materials: 310 }, standard), { base: 0, total: 860, commission: 0 })
})

test('exención por promoción, piloto o canal propio verificado conserva base y total', () => {
  const noFee = { base: 3500000, total: 5000000, commission: 0 }
  assert.deepEqual(calculate(example, standard, true), noFee)
  assert.deepEqual(calculate(example, { ...standard, commission_enabled: 0 }), noFee)
  assert.deepEqual(calculate(example, { ...standard, commission_bps: 0 }), noFee)
})

test('se redondea una sola vez, al centavo, con empates hacia arriba', () => {
  assert.equal(calculate({ labor: 4 }, standard).commission, 0)
  assert.equal(calculate({ labor: 4, travel: 1 }, standard).commission, 1)
  assert.equal(calculate({ labor: 5, travel: 5 }, standard).commission, 1)
  assert.equal(calculate({ labor: 10000 }, { ...standard, commission_bps: 1125 }).commission, 1125)
})

test('intermedios que exceden el máximo seguro de Number se calculan exactamente', () => {
  const max = Number.MAX_SAFE_INTEGER
  assert.equal(calculate({ labor: max }, { ...standard, commission_bps: 10000 }).commission, max)
  assert.equal(calculate({ labor: max }, standard).commission, 900719925474099)
  assert.throws(() => calculate({ labor: max, travel: 1 }, standard), RangeError)
})

test('rechaza importes ambiguos, negativos, fraccionarios y condiciones manipuladas', () => {
  for (const key of concepts) {
    for (const invalid of [1.5, -1, NaN, Infinity, '10', true, null, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => calculate({ [key]: invalid }, standard), RangeError)
    }
  }
  for (const bps of [NaN, '10', 7.5, -1, 10001]) {
    assert.throws(() => calculate(example, { ...standard, commission_bps: bps }), RangeError)
  }
  assert.throws(() => calculate(example, { ...standard, commission_enabled: '0' }), RangeError)
  assert.throws(() => calculate(example, standard, 'false'), RangeError)
})
