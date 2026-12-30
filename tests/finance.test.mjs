import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { finance, financeDefaults } from '../src/web/finance.mjs'
import { portfolioExample } from '../src/web/investment.mjs'
import { scenario } from '../src/web/scenario.mjs'

// the default site falls short by 25 mwh a month, or 200 mwh over eight months.
function site(id = 'a', cell = 'west', market = 'US', observations = Array(8).fill(75)) {
  const months = observations.map((observed, i) => ({
    month: '2026-0' + (i + 1),
    observed,
    expected: 100,
    gap: 100 - observed,
    status: market === 'UK' ? 'usable' : 'positive',
    frequency: market === 'UK' ? 'single_month' : 'M',
    check: null,
    ro: market === 'UK' ? observed : null,
  }))
  const observed = observations.reduce((a, b) => a + b, 0)
  return {
    key: market + '-EXAMPLE-' + id,
    cell,
    market,
    reason: 'included',
    canPrice: true,
    signal: true,
    flags: [],
    pricing: { currency: market === 'UK' ? 'GBP' : 'USD', presets: [30, 50, 70], reference: null },
    months,
    total: {
      observed,
      expected: 800,
      gap: 800 - observed,
      canPrice: true,
      signal: true,
      flags: [],
      roDiff: market === 'UK' ? 0 : null,
    },
  }
}

const plan = {
  recovery: 50,
  haircut: 20,
  incentive: 2,
  compensation: 5,
  variableCost: 7,
  upfront: 2000,
  fixedCost: 200,
  discount: 10,
  horizon: 2,
  degradation: 5,
  stress: 10,
}
function close(actual, expected) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < 1e-8,
    actual + ' vs ' + expected,
  )
}

test('the worked example accounts for each MWh, both windows and upfront costs once', () => {
  const f = finance([site()], plan)
  for (const [field, expected] of Object.entries({
    gap: 200,
    recovered: 100,
    blocked: 20,
    energy: 80,
    full: 10000,
    gross: 4000,
    incentives: 160,
    foregone: 400,
    variable: 560,
    margin: 3200,
    net: 3000,
    npv: -2000 + 3000 / 1.1 + 2840 / 1.21,
    oneOffNpv: -2000 + 3000 / 1.1 - 200 / 1.21,
    breakEvenUpfront: 3000 / 1.1 + 2840 / 1.21,
    breakEvenPrice: 10 + 2840 / 164,
    breakEvenRecovery: (50 * 2840) / (3200 * 2.05),
  }))
    close(f[field], expected)
  assert.equal(f.rows.length, 1)
  assert.equal(f.rows[0].key, site().key)
  assert.equal(f.rows[0].cell, 'west')
  close(f.rows[0].margin, 3200)
  assert.deepEqual(
    f.years.map((y) => [y.year, y.energy, y.gross, y.margin, y.cost, y.net]),
    [
      [0, 0, 0, 0, 2000, -2000],
      [1, 80, 4000, 3200, 200, 3000],
      [2, 76, 3800, 3040, 200, 2840],
    ],
  )
  close(f.years[1].discounted, 3000 / 1.1)
  close(f.years[2].cumulative, f.npv)
  for (const [key, value] of [
    ['custom', f.breakEvenPrice],
    ['recovery', f.breakEvenRecovery],
    ['upfront', f.breakEvenUpfront],
  ]) {
    close(
      finance([site()], { ...plan, [key]: value, mode: key === 'custom' ? 'custom' : 'central' })
        .npv,
      0,
    )
  }
})

test('zero recovery, zero dispatch headroom and a compensated gap are distinct', () => {
  for (const options of [{ recovery: 0 }, { haircut: 100 }]) {
    const f = finance([site()], { ...plan, ...options })
    for (const key of ['gross', 'energy', 'margin', 'foregone', 'incentives', 'variable'])
      assert.equal(f[key], 0)
    close(f.npv, -2000 - 200 / 1.1 - 200 / 1.21)
    close(f.oneOffNpv, f.npv)
    assert.equal(f.breakEvenPrice, null)
    assert.equal(f.breakEvenUpfront, null)
  }
  const noHeadroom = finance([site()], { ...plan, haircut: 100 })
  assert.equal(noHeadroom.blocked, 100)
  assert.equal(noHeadroom.breakEvenRecovery, null)
  close(finance([site()], { ...plan, recovery: 0 }).breakEvenRecovery, (50 * 2840) / (3200 * 2.05))
  const compensated = finance([site()], { compensation: 50 })
  assert.equal(compensated.gross, 5000)
  assert.equal(compensated.margin, 0)
  assert.equal(compensated.npv, 0)
  assert.equal(compensated.breakEvenRecovery, null)
  assert.equal(compensated.breakEvenUpfront, 0)
  assert.ok(finance([site()], { upfront: 20000 }).breakEvenRecovery > 100)
})

test('decimal rates that cancel leave no residual profit or loss', () => {
  for (const options of [
    { custom: 0.3, compensation: 0.1, variableCost: 0.2 },
    { custom: 0.1, incentive: 0.2, compensation: 0.3 },
    { custom: -0.1, incentive: 0.3, variableCost: 0.2 },
    { custom: 3e-9, compensation: 1e-9, variableCost: 2e-9 },
  ]) {
    const r = finance([site()], { mode: 'custom', ...options })
    assert.equal(r.margin, 0)
    assert.equal(r.npv, 0)
    assert.equal(r.breakEvenUpfront, 0)
    assert.equal(r.breakEvenPrice, options.custom)
    assert.equal(r.breakEvenRecovery, null)
    assert.equal(r.risk.sharedNpvSD, 0)
  }
})

test('prices one representable step either side of break-even keep their sign', () => {
  for (const custom of [0.29999999999999993, 0.30000000000000004]) {
    const r = finance([site()], { mode: 'custom', custom, compensation: 0.1, variableCost: 0.2 })
    assert.equal(Math.sign(r.margin), Math.sign(custom - 0.3))
    assert.equal(Math.sign(r.npv), Math.sign(custom - 0.3))
    assert.equal(r.breakEvenUpfront, custom < 0.3 ? null : r.npv)
    assert.equal(r.breakEvenRecovery, custom < 0.3 ? null : 0)
  }
})

test('the default assumes one window and no selling beyond August', () => {
  const f = finance([site()])
  assert.deepEqual(f.inputs, financeDefaults)
  assert.equal(f.years.length, 2)
  assert.equal(f.energy, 100)
  assert.equal(f.gross, 5000)
  close(f.oneOffNpv, f.npv)
  const expired = finance([site()], { discount: 0, horizon: 30, degradation: 100, fixedCost: 5 })
  close(expired.npv, 5000 - 30 * 5)
  close(expired.npv, expired.oneOffNpv)
  const two = finance([site(), site('b')], { ...plan, discount: 0, degradation: 0 })
  close(two.npv, -2000 + 2 * (6400 - 200))
  close(two.oneOffNpv, -2000 + 6400 - 400)
})

test('uniform and signed reference pricing use the existing single-site convention', () => {
  const s = site('a', 'w', 'US', [125, 50, 50, 50, 50, 50, 50, 50])
  s.pricing.reference = [100, 10, 10, 10, 10, 10, 10, 10]
  for (const m of s.months)
    m.check = { match: true, observed: m.observed, expected: m.expected, delta: 0 }
  const base = finance([s], { mode: 'reference', recovery: 100 })
  assert.equal(base.gross, 1000)
  for (const mode of ['reference', 'low', 'central', 'high', 'custom']) {
    const f = finance([s], { mode, custom: -5, recovery: 70 })
    const prior = scenario(s, mode, -5, 70)
    close(f.energy, prior.energy)
    close(f.full, prior.full)
    close(f.gross, prior.gross)
  }
  const negative = finance([s], { mode: 'custom', custom: -5 })
  assert.ok(negative.gross < 0 && negative.npv < 0)
  assert.equal(negative.breakEvenRecovery, null)
  assert.equal(negative.breakEvenUpfront, null)
  assert.equal(finance([s], { mode: 'custom', custom: 0 }).gross, 0)
  assert.throws(() => finance([s, site('b')], { mode: 'reference' }))
  s.months[3].check = null
  assert.throws(() => finance([s], { mode: 'reference' }))
  assert.throws(() => finance([s], { mode: 'central' }))
})

test('stress values, exact population moments and common-cell concentration', () => {
  const a = site(),
    b = site('b'),
    c = site('c', 'east')
  const f = finance([a], plan)
  assert.deepEqual(
    f.scenarios.map((s) => [s.shift, s.weight, s.energy, s.gross]),
    [
      [-10, 0.25, 48, 2400],
      [0, 0.5, 80, 4000],
      [10, 0.25, 112, 5600],
    ],
  )
  assert.deepEqual(
    f.priceCases.map((s) => [s.mode, s.price, s.gross]),
    [
      ['low', 30, 2400],
      ['central', 50, 4000],
      ['high', 70, 5600],
    ],
  )
  close(f.risk.meanGross, 4000)
  close(f.risk.meanNpv, f.npv)
  const paired = finance([a, b], plan).risk
  assert.equal(paired.cells, 1)
  close(paired.largestCellShare, 100)
  close(paired.effectiveCells, 1)
  close(paired.sharedSD, 1600 * Math.SQRT2)
  close(paired.independentSD, 1600)
  close(paired.sharedNpvSD, (1280 * Math.SQRT2 * 2.05) / 1.21)
  close(paired.independentNpvSD, (1280 * 2.05) / 1.21)
  const diverse = finance([a, c], plan).risk
  assert.equal(diverse.cells, 2)
  close(diverse.sharedSD, 1600)
  close(diverse.largestCellShare, 50)
  close(diverse.effectiveCells, 2)
  const mixed = finance([c, b, a], plan).risk
  close(mixed.effectiveCells, 9 / 5)
  close(mixed.largestCellShare, 200 / 3)
  close(mixed.sharedSD, 1600 * Math.sqrt(5 / 2))
  close(mixed.independentSD, 1600 * Math.sqrt(3 / 2))
  close(mixed.commonSD, (1600 * 3) / Math.SQRT2)
  close(mixed.commonNpvSD, (1280 * 3 * 2.05) / (1.21 * Math.SQRT2))
  close(finance([a], { stress: 0 }).risk.sharedSD, 0)
})

test('a downward stress cannot sell a negative shortfall or erase another site', () => {
  const s = site()
  const other = site('b', 'east', 'US', Array(8).fill(50))
  const f = finance([s, other], { stress: 40, recovery: 100 })
  close(f.scenarios[0].energy, 80)
  close(f.scenarios[0].gross, 4000)
  close(f.risk.meanGross, 0.25 * 4000 + 0.5 * f.gross + 0.25 * f.scenarios[2].gross)
  close(finance([s], { stress: 25 }).scenarios[0].energy, 0)
  close(finance([s], { stress: 100 }).scenarios[0].energy, 0)
})

test('rejects mixed markets, duplicated or withheld selections and invalid evidence', () => {
  const a = site()
  for (const list of [
    [],
    [a, a],
    [a, site('b', 'e', 'UK')],
    [a, { ...site('b'), synthetic: true }],
    null,
  ])
    assert.throws(() => finance(list))
  for (const edit of [
    (s) => (s.canPrice = false),
    (s) => (s.total.canPrice = false),
    (s) => (s.reason = 'missing_inventory'),
    (s) => (s.total.flags = ['nonpositive']),
    (s) => (s.flags = ['incomplete_ro']),
    (s) => (s.pricing = null),
    (s) => (s.pricing.currency = 'GBP'),
    (s) => (s.cell = ''),
    (s) => (s.pricing.presets[0] = NaN),
    (s) => s.months.pop(),
    (s) => (s.months[1].month = '2026-01'),
    (s) => (s.months[2].observed = null),
    (s) => (s.months[0].observed = 0),
    (s) => (s.months[1].expected = Infinity),
    (s) => (s.months[0].gap = 990),
    (s) => (s.total.gap += 1),
    (s) => (s.months[2].check = { match: false }),
  ]) {
    const s = site('b')
    edit(s)
    assert.throws(() => finance([a, s]), String(edit))
  }
  const uk = site('uk', 'north', 'UK')
  uk.months[4].ro = null
  assert.throws(() => finance([uk]))
  const disputed = site('uk', 'north', 'UK')
  disputed.months[0].ro += 30
  disputed.total.roDiff = 5
  assert.equal(finance([disputed]).currency, 'GBP')
  disputed.months[0].ro += 0.01
  assert.throws(() => finance([disputed]))
})

test('validates numeric controls without coercing blanks, booleans or infinity', () => {
  for (const name of ['recovery', 'haircut', 'discount', 'degradation', 'stress']) {
    for (const val of [-0.01, 100.01, '', false, null, Infinity])
      assert.throws(() => finance([site()], { [name]: val }))
    for (const val of [0, 100]) assert.ok(Number.isFinite(finance([site()], { [name]: val }).npv))
  }
  for (const name of ['upfront', 'variableCost', 'fixedCost', 'compensation', 'incentive']) {
    for (const val of [-0.01, NaN, null, ''])
      assert.throws(() => finance([site()], { [name]: val }))
  }
  for (const options of [
    { price: 10 },
    { mode: 'x' },
    { mode: 'custom', custom: ' ' },
    { mode: 'custom', custom: true },
    { mode: 'custom', custom: 1e308 },
    { horizon: 31 },
    { horizon: 1.5 },
    { horizon: 0 },
  ]) {
    assert.throws(() => finance([site()], options))
  }
})

test('both generated markets retain their qualified single-site result, including the UK RO gate', () => {
  const examples = JSON.parse(
    execFileSync(
      'python3',
      [
        '-B',
        '-c',
        'import json; from src.demo import DemoCatalog; print(json.dumps(DemoCatalog().report()["sites"]))',
      ],
      { encoding: 'utf8' },
    ),
  )
  const before = JSON.stringify(examples)
  for (const s of examples.slice(0, 2)) {
    const f = finance([s], { mode: 'high', recovery: 80 })
    close(f.gross, scenario(s, 'high', null, 80).gross)
    assert.equal(f.currency, s.pricing.currency)
    assert.throws(() => finance([s], { mode: 'reference' }))
    const offset = finance([s], { recovery: 5, haircut: 15, compensation: s.pricing.presets[1] })
    assert.equal(offset.margin, 0)
    assert.equal(offset.breakEvenUpfront, 0)
    assert.equal(offset.risk.sharedNpvSD, 0)
    assert.ok(
      finance([s], { recovery: 5, haircut: 15, compensation: s.pricing.presets[1] + 0.01 }).margin <
        0,
    )
  }
  assert.throws(() => finance([examples[2]]))
  assert.equal(JSON.stringify(examples), before)
})

test('weather groups match a direct enumeration with clipping and negative rates', () => {
  const west = site('a', 'west')
  const west2 = site('b', 'west', 'US', Array(8).fill(50))
  const east = site('c', 'east', 'US', Array(8).fill(65))
  const f = finance([west, west2, east], {
    recovery: 70,
    haircut: 10,
    mode: 'custom',
    custom: -7,
    stress: 30,
    upfront: 40,
    fixedCost: 5,
    horizon: 2,
    discount: 20,
    degradation: 50,
  })
  // four equally weighted states encode the middle scenario twice.
  const shifts = [-240, 0, 0, 240]
  const independent = [],
    shared = []
  for (const i of shifts)
    for (const j of shifts)
      for (const k of shifts) {
        const a = Math.max(0, 200 + i)
        const c = Math.max(0, 280 + k)
        independent.push((a + 400 + j + c) * 0.63 * -7)
        shared.push((a + 400 + i + c) * 0.63 * -7)
      }
  const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / xs.length
  const sd = (xs) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)))
  const pv = (g) => -40 + (g - 5) / 1.2 + (g * 0.5 - 5) / 1.44
  close(f.risk.independentSD, sd(independent))
  close(f.risk.sharedSD, sd(shared))
  close(f.risk.independentNpvSD, sd(independent.map(pv)))
  close(f.risk.sharedNpvSD, sd(shared.map(pv)))
  close(f.risk.meanGross, mean(shared))
  close(f.risk.meanNpv, mean(shared.map(pv)))
  close(f.risk.meanNpv, mean(independent.map(pv)))
})

test('a stale source match cannot override a changed reading', () => {
  const s = site()
  s.pricing.reference = Array(8).fill(42)
  for (const m of s.months)
    m.check = { match: true, observed: m.observed, expected: m.expected, delta: 0 }
  s.months[6].check.observed += 0.01
  s.months[6].check.delta = 0.01
  close(finance([s], { mode: 'reference' }).gross, 4200)
  s.months[6].check.observed += 0.001
  assert.throws(() => finance([s], { mode: 'reference' }))
})

test('the fictional portfolio changes sign with recurrence and retains two weather groups', () => {
  const pool = JSON.parse(
    execFileSync(
      'python3',
      [
        '-B',
        '-c',
        'import json; from src.demo import DemoCatalog; c=DemoCatalog(); print(json.dumps([c.detail(s["key"]) for s in c.summary() if s["canPrice"]]))',
      ],
      { encoding: 'utf8' },
    ),
  )
  const us = pool.filter((s) => s.market === 'US')
  assert.equal(us.length, 3)
  assert.equal(portfolioExample.horizon, 3)
  const r = finance(us, portfolioExample)
  const gap = us.flatMap((s) => s.months).reduce((sum, m) => sum + m.expected - m.observed, 0)
  const energy = gap * 0.5 * 0.8
  const margin = energy * (40 - 2 - 3)
  const pv = (years) =>
    [1, 2, 3].reduce(
      (sum, t) => sum + ((t <= years ? margin * 0.99 ** (t - 1) : 0) - 30000) / 1.08 ** t,
      -2000000,
    )
  close(r.gross, energy * 40)
  close(r.npv, pv(3))
  close(r.oneOffNpv, pv(1))
  close(finance(us, { ...portfolioExample, recovery: 0 }).npv, pv(0))
  assert.ok(r.oneOffNpv < 0 && r.npv > 0)
  assert.equal(Math.round(r.scenarios[0].npv), -5482)
  assert.equal(r.risk.cells, 2)
  const [a, b, c] = us.map((s) => (s.expected * 0.1 * 0.5 * 0.8 * 40) / Math.SQRT2)
  close(r.risk.independentSD, Math.hypot(a, b, c))
  close(r.risk.sharedSD, Math.hypot(a, b + c))
  close(r.risk.commonSD, a + b + c)
  assert.ok(r.risk.independentSD < r.risk.sharedSD && r.risk.sharedSD < r.risk.commonSD)
  assert.equal(finance([us[0]]).inputs.horizon, 1)
})
