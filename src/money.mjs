// La API intercambia centavos y puntos básicos como enteros seguros.
// Todo cálculo financiero (incluido el producto intermedio) usa BigInt.
export const concepts = Object.freeze(['travel', 'labor', 'extra', 'materials', 'parts', 'other'])

function cents(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError('Cada importe debe expresarse en centavos enteros no negativos.')
  }
  return BigInt(value)
}

export function totals(quote) {
  const [travel, labor, extra, materials, parts, other] =
    concepts.map(key => cents(quote[key] === undefined ? 0 : quote[key]))
  const base = travel + labor + extra
  const total = base + materials + parts + other
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('El total excede la precisión admitida.')
  }
  return { total: Number(total), base: Number(base) }
}

export function calculate(quote, settings, exempt = false) {
  const { commission_bps: bps, commission_enabled: enabled } = settings
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000 ||
      ![0, 1].includes(enabled) || typeof exempt !== 'boolean') {
    throw new RangeError('Las condiciones de comisión no son válidas.')
  }
  const { total, base } = totals(quote)
  // Redondeo al centavo más próximo, con medio centavo hacia arriba.
  const commission = enabled && !exempt ? (BigInt(base) * BigInt(bps) + 5000n) / 10000n : 0n
  return { total, base, commission: Number(commission) }
}
