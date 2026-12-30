// all values are hypothetical incremental cash flows, in one market and currency.
// the browser supplies a frozen selection from catalog.detail. no live rates or i/o.
import { scenario } from './scenario.mjs'

export const financeDefaults = Object.freeze({
  mode: 'central',
  custom: null,
  recovery: 50,
  haircut: 0,
  compensation: 0,
  incentive: 0,
  variableCost: 0,
  upfront: 0,
  fixedCost: 0,
  discount: 8,
  horizon: 1,
  degradation: 0,
  stress: 10,
})
const presets = ['low', 'central', 'high']
const currency = { US: 'USD', UK: 'GBP' }

function requireValid(condition, message) {
  if (!condition) throw new Error(message)
}

function controls(options) {
  requireValid(
    options &&
      typeof options === 'object' &&
      !Array.isArray(options) &&
      Object.keys(options).every((k) => Object.hasOwn(financeDefaults, k)),
    'Check the scenario inputs.',
  )
  const a = { ...financeDefaults, ...options }
  requireValid([...presets, 'custom', 'reference'].includes(a.mode), 'Select a price option.')
  if (a.mode === 'custom') {
    if (typeof a.custom === 'string' && a.custom.trim()) a.custom = Number(a.custom)
    requireValid(Number.isFinite(a.custom), 'Enter a finite custom price per MWh.')
  } else a.custom = null
  for (const name of ['recovery', 'haircut', 'discount', 'degradation', 'stress']) {
    requireValid(
      Number.isFinite(a[name]) && a[name] >= 0 && a[name] <= 100,
      'Enter a percentage from 0 to 100.',
    )
  }
  for (const name of ['upfront', 'fixedCost', 'variableCost', 'compensation', 'incentive']) {
    requireValid(
      Number.isFinite(a[name]) && a[name] >= 0,
      'Costs, incentives and compensation must be zero or positive.',
    )
  }
  requireValid(
    Number.isInteger(a.horizon) && a.horizon >= 1 && a.horizon <= 30,
    'Choose 1 to 30 yearly windows.',
  )
  return a
}

function agrees(left, right) {
  return (
    Number.isFinite(left) &&
    Number.isFinite(right) &&
    Math.abs(left - right) <= 1e-10 * Math.max(1, Math.abs(left), Math.abs(right))
  )
}

function matchesReading(value, checked) {
  // decimal 0.01 may acquire a few ulps when two json numbers are subtracted.
  const tolerance = 0.01 + Number.EPSILON * Math.max(1, Math.abs(value))
  return Number.isFinite(checked) && Math.abs(value - checked) <= tolerance
}

function validate(details, a) {
  requireValid(Array.isArray(details) && details.length > 0, 'Select at least one priceable site.')
  const first = details[0]
  const year = first?.months?.[0]?.month?.slice(0, 4)
  const keys = new Set()
  for (const s of details) {
    requireValid(
      s?.reason === 'included' &&
        s.canPrice === true &&
        s.total?.canPrice === true &&
        s.pricing &&
        s.total.signal === true &&
        s.signal === true &&
        s.flags?.length === 0 &&
        s.total.flags?.length === 0,
      'All selected sites must pass the pricing checks.',
    )
    requireValid(
      s.market === first.market &&
        Object.hasOwn(currency, s.market) &&
        s.pricing.currency === currency[s.market] &&
        Boolean(s.synthetic) === Boolean(first.synthetic),
      'Use a single market, currency and data source.',
    )
    requireValid(
      typeof s.key === 'string' &&
        s.key.startsWith(s.market + '-') &&
        s.key.length > 3 &&
        !keys.has(s.key) &&
        typeof s.cell === 'string' &&
        s.cell.trim(),
      'Select unique sites with a weather cell.',
    )
    keys.add(s.key)
    const rates = s.pricing.presets
    requireValid(
      Array.isArray(rates) &&
        rates.length === 3 &&
        presets.every((_, i) => Number.isFinite(rates[i]) && rates[i] === first.pricing.presets[i]),
      'Use one set of price sensitivities.',
    )
    requireValid(
      Array.isArray(s.months) && s.months.length === 8 && /^\d{4}$/.test(year),
      'Eight matched January to August readings are required.',
    )
    const verified =
      s.pricing.reference != null ||
      a.mode === 'reference' ||
      s.months.some((m) => m?.check != null)
    let expected = 0,
      observed = 0,
      ro = 0
    for (const [i, m] of s.months.entries()) {
      requireValid(
        m?.month === year + '-0' + (i + 1) &&
          Number.isFinite(m.expected) &&
          m.expected > 0 &&
          Number.isFinite(m.observed) &&
          m.observed > 0 &&
          agrees(m.gap, m.expected - m.observed),
        'Each site needs matching months, positive observations and reconciled gaps.',
      )
      if (verified) {
        requireValid(
          m.check?.match === true &&
            matchesReading(m.observed, m.check.observed) &&
            matchesReading(m.expected, m.check.expected) &&
            Number.isFinite(m.check.delta) &&
            m.check.delta >= 0 &&
            m.check.delta <= 0.01,
          'All eight source checks must match for a checked site.',
        )
      }
      if (s.market === 'UK') {
        requireValid(
          m.status === 'usable' &&
            m.frequency === 'single_month' &&
            Number.isFinite(m.ro) &&
            m.ro >= 0,
          'The UK scenario requires eight usable REGO and matching RO months.',
        )
        ro += m.ro
      }
      expected += m.expected
      observed += m.observed
    }
    requireValid(
      agrees(expected, s.total.expected) &&
        agrees(observed, s.total.observed) &&
        s.total.gap > 0 &&
        agrees(expected - observed, s.total.gap),
      'Site totals must reconcile to the monthly evidence.',
    )
    if (s.market === 'UK') {
      requireValid(
        Math.abs(ro - observed) <= observed * 0.05 &&
          agrees((100 * (ro - observed)) / observed, s.total.roDiff),
        'The RO difference must be within 5% of certified output.',
      )
    }
  }
}

// add per-mwh rates at a common decimal scale before testing the sign.
// this keeps 0.30 − 0.10 − 0.20 at zero without discarding small genuine margins.
function sumRates(...rates) {
  const terms = rates.map((rate) => {
    requireValid(Number.isFinite(rate), 'The scenario is outside the numeric range.')
    const [digits, exponent] = rate.toExponential().split('e')
    const [whole, fraction = ''] = digits.split('.')
    return { amount: BigInt(whole + fraction), power: Number(exponent) - fraction.length }
  })
  const scale = Math.min(...terms.map((term) => term.power))
  let sum = 0n
  for (const { amount, power } of terms) sum += amount * 10n ** BigInt(power - scale)
  return Number(`${sum}e${scale}`)
}

// price above-estimate months as signed offsets. a stressed site with no remaining
// period gap contributes no incremental energy. the original screen stays fixed.
function siteFlow(site, a, base, shift) {
  const shock = shift / 100
  const gap = Math.max(0, site.total.gap + shock * site.total.expected)
  let full = base.full
  if (!gap) full = 0
  else if (shift !== 0)
    full =
      a.mode === 'reference'
        ? site.months.reduce((sum, m, i) => sum + (m.gap + shock * m.expected) * base.rates[i], 0)
        : gap * base.rates[0]
  const recovered = gap * (a.recovery / 100)
  const blocked = recovered * (a.haircut / 100)
  const energy = recovered - blocked
  // apply the same delivered volume to both flat price and compensation.
  // exactly offsetting rates then cancel even at fractional recovery.
  const unitPrice = base.flat ?? (gap ? full / gap : 0)
  const gross = energy ? unitPrice * energy : 0
  const incentives = energy * a.incentive
  const foregone = energy * a.compensation
  const variable = energy * a.variableCost
  const unitMargin = sumRates(unitPrice, a.incentive, -a.compensation, -a.variableCost)
  const margin = energy ? energy * unitMargin : 0
  const fullRecoveryMargin = gap * (1 - a.haircut / 100) * unitMargin
  return {
    key: site.key,
    cell: site.cell,
    gap,
    recovered,
    blocked,
    energy,
    full,
    gross,
    incentives,
    foregone,
    variable,
    margin,
    fullRecoveryMargin,
  }
}

function total(rows) {
  const result = {}
  for (const field of [
    'gap',
    'recovered',
    'blocked',
    'energy',
    'full',
    'gross',
    'incentives',
    'foregone',
    'variable',
    'margin',
    'fullRecoveryMargin',
  ]) {
    result[field] = rows.reduce((sum, r) => sum + r[field], 0)
  }
  return result
}

// each annual step includes only an explicitly repeated eight-month window.
// fixed commitments continue over the chosen term even if no gap recurs.
function schedule(a) {
  const windows = []
  let volumeFactor = 0,
    fixedPV = 0
  for (let year = 1; year <= a.horizon; year++) {
    const scale = (1 - a.degradation / 100) ** (year - 1)
    const discount = 1 / (1 + a.discount / 100) ** year
    windows.push({ year, scale, discount })
    volumeFactor += scale * discount
    fixedPV += a.fixedCost * discount
  }
  return { windows, volumeFactor, fixedPV }
}

function discountedFlows(base, a, { windows, volumeFactor, fixedPV }) {
  let cumulative = a.upfront ? -a.upfront : 0
  const years = [
    {
      year: 0,
      energy: 0,
      gross: 0,
      margin: 0,
      cost: a.upfront,
      net: cumulative,
      discounted: cumulative,
      cumulative,
    },
  ]
  for (const { year, scale, discount } of windows) {
    const margin = base.margin * scale
    const net = margin - a.fixedCost
    const discounted = net * discount
    cumulative += discounted
    years.push({
      year,
      energy: base.energy * scale,
      gross: base.gross * scale,
      margin,
      cost: a.fixedCost,
      net,
      discounted,
      cumulative,
    })
  }
  const costs = a.upfront + fixedPV
  const contribution = base.margin * volumeFactor - fixedPV
  const perMWh = sumRates(a.compensation, a.variableCost, -a.incentive)
  const maximumPV = base.fullRecoveryMargin * volumeFactor
  return {
    net: years[1].net,
    years,
    npv: cumulative,
    oneOffNpv: base.margin * windows[0].discount - costs,
    breakEvenUpfront: contribution >= 0 ? contribution : null,
    breakEvenPrice: base.energy > 0 ? perMWh + costs / (base.energy * volumeFactor) : null,
    breakEvenRecovery: maximumPV > 0 ? 100 * (costs / maximumPV) : null,
  }
}

// exact first two moments under the three illustrative weights. for each cell,
// sum its sites in each state *before* measuring dispersion. across independent
// cells variances add. the same calculation per site gives the comparison.
function exposure(states, volumeFactor) {
  const sites = states[1].rows
  const cells = new Map()
  sites.forEach(({ cell }, i) => {
    if (!cells.has(cell)) cells.set(cell, [])
    cells.get(cell).push(i)
  })
  const groups = Array.from(cells.values())
  const shares = groups.map(
    (group) => group.reduce((sum, i) => sum + sites[i].gap, 0) / states[1].gap,
  )
  const mean = (values) => values.reduce((sum, v, i) => sum + states[i].weight * v, 0)
  function sd(group, field) {
    const values = states.map((s) => group.reduce((sum, i) => sum + s.rows[i][field], 0))
    const center = mean(values)
    return Math.hypot(...values.map((v, i) => (v - center) * Math.sqrt(states[i].weight)))
  }
  const measure = (partitions, field) => Math.hypot(...partitions.map((group) => sd(group, field)))
  const common = sites.map((_, i) => i)
  const singletons = common.map((i) => [i])
  return {
    cells: groups.length,
    largestCellShare: 100 * Math.max(...shares),
    effectiveCells: 1 / shares.reduce((sum, s) => sum + s * s, 0),
    meanGross: mean(states.map((s) => s.gross)),
    meanNpv: mean(states.map((s) => s.npv)),
    commonSD: sd(common, 'gross'),
    commonNpvSD: volumeFactor * sd(common, 'margin'),
    sharedSD: measure(groups, 'gross'),
    independentSD: measure(singletons, 'gross'),
    sharedNpvSD: volumeFactor * measure(groups, 'margin'),
    independentNpvSD: volumeFactor * measure(singletons, 'margin'),
  }
}

function finiteResult(item) {
  if (typeof item === 'number')
    requireValid(Number.isFinite(item), 'The scenario is outside the numeric range.')
  else if (item && typeof item === 'object') Object.values(item).forEach(finiteResult)
}

export function finance(details, options = {}) {
  const inputs = controls(options)
  validate(details, inputs)
  const { market } = details[0]
  const timing = schedule(inputs)
  const priced = details.map((site) => {
    const rates = scenario(site, inputs.mode, inputs.custom, 100)
    requireValid(rates, 'This price is unavailable for the selected sites.')
    return { ...rates, flat: inputs.mode === 'reference' ? null : rates.rates[0] }
  })
  function summarize(rows) {
    const flow = total(rows)
    return { ...flow, npv: flow.margin * timing.volumeFactor - timing.fixedPV - inputs.upfront }
  }
  const states = ['Lower estimate', 'Base estimate', 'Higher estimate'].map((label, i) => {
    const shift = (i - 1) * inputs.stress
    const rows = details.map((s, j) => siteFlow(s, inputs, priced[j], shift))
    return { label, weight: i === 1 ? 0.5 : 0.25, shift, rows, ...summarize(rows) }
  })
  const rows = states[1].rows
  const base = total(rows)
  const result = {
    market,
    currency: currency[market],
    inputs,
    ...base,
    rows,
    ...discountedFlows(base, inputs, timing),
    scenarios: states.map(({ rows, ...state }) => state),
    risk: exposure(states, timing.volumeFactor),
    priceCases: presets.map((mode, i) => {
      const price = details[0].pricing.presets[i]
      const values = details.map((s) =>
        siteFlow(s, inputs, { full: price * s.total.gap, flat: price }, 0),
      )
      return { mode, price, ...summarize(values) }
    }),
  }
  finiteResult(result)
  return result
}
