import { $, esc, fmt, pct, flag, options, downloadCSV } from './common.mjs'
import { finance, financeDefaults } from './finance.mjs'
import { grid } from './study.mjs'
const markets = ['US', 'UK']
const preset = ['low', 'central', 'high']
const missingThresholds = {
  breakEvenUpfront: 'Infeasible',
  breakEvenPrice: 'Unavailable',
  breakEvenRecovery: 'No positive margin',
}

// apply these invented commitments only to the complete fictional us example.
export const portfolioExample = Object.freeze({
  ...financeDefaults,
  haircut: 20,
  compensation: 2,
  variableCost: 3,
  upfront: 2000000,
  fixedCost: 30000,
  horizon: 3,
  degradation: 1,
})

function createInvestment(pick, title) {
  const saved = {}
  let market = 'US'
  const fresh = (sites, inputs = financeDefaults) => ({
    a: { ...inputs },
    keys: new Set(sites.map((s) => s.key)),
    hub: '0',
  })
  function render(pool, context = {}, target = null) {
    if (target) market = pool.find((s) => s.key === target.key)?.market ?? market
    const sites = pool.filter((s) => s.market === market)
    const example = market === 'US' && sites.length === 3 && sites.every((s) => s.synthetic)
    const symbol = market === 'US' ? '$' : '£'
    const money = (x, d = 0) =>
      x == null
        ? 'Unavailable'
        : `${x < 0 && Math.abs(x) >= 0.5 * 10 ** -d ? '−' : ''}${symbol}${fmt(Math.abs(x), d)}`
    const currency = market === 'US' ? 'USD' : 'GBP'
    if (target) {
      saved[market] = fresh(sites.filter((s) => s.key === target.key))
      Object.assign(saved[market].a, {
        mode: target.mode,
        custom: target.custom === '' ? null : target.custom,
        recovery: target.share,
      })
    }
    const state = (saved[market] ??= fresh(sites, example ? portfolioExample : financeDefaults))
    const { a, keys } = state
    const input = (
      id,
      label,
      unit = '%',
      min = 0,
      max = 100,
    ) => `<label><span>${esc(label)}${unit ? ` (${unit})` : ''}</span>
   <input type="number" inputmode="${min == null ? 'text' : 'decimal'}" step="${id === 'horizon' ? 1 : 'any'}" ${min == null ? '' : 'min=' + min} ${max == null ? '' : 'max=' + max} id="f-${id}" value="${esc(a[id])}"></label>`
    const cost = (id, label, unit = symbol) => input(id, label, unit, 0, null)
    const per = symbol + '/MWh'
    const container = $('#finance')
    container.innerHTML = `<div class="section-heading"><div><h1>Recovery economics</h1><p>January to August · Hypothetical cash flows in ${currency}</p></div>
  <div class="f-switch">${markets.map((c) => `<button id="f-${c}" aria-pressed="${market === c}">${flag(c)} ${c}</button>`).join('')}</div></div>
  <div class="f-grid">
  <div class="f-assumptions">
  <section class="card study-card">
    <div class="study-head"><h2>Assumptions</h2><button class="link" id="f-reset">Reset</button></div>
    ${example ? '<div class="study-tools"><button class="link" id="f-example">Load three-site example</button></div>' : ''}
    <details id="f-sites"><summary></summary>
    <div class="study-tools"><button class="link" id="f-all">All</button><button class="link" id="f-one">First only</button><button class="link" id="f-priority">Priority only</button></div>
    ${sites.map((s, i) => `<div class="site-choice"><input id="f-site-${i}" type="checkbox" ${keys.has(s.key) ? 'checked' : ''} value="${i}"><label for="f-site-${i}">${esc(title(s))}</label><button type="button" data-row="${i}" aria-label="Investigate ${esc(title(s))}">View</button></div>`).join('')}
    </details>
    <p class="caption">${example ? 'Copper Finch passed both peer checks. Cinder Bench and Saltbush Flats lack enough neighbours. Their gaps remain hypothetical.' : 'Only sites that pass the pricing checks. Their gaps remain hypothetical.'}</p>
    <label class="f-price">Price per MWh<select id="f-mode"></select></label>
    <div id="f-custom-field">${input('custom', 'Custom price', per, null, null)}</div><p class="caption" id="f-source"></p>
    <div class="f-fields">
     ${input('recovery', 'Recovery')}${input('horizon', 'Years', '', 1, 30)}
     ${cost('upfront', 'Upfront cost')}${input('discount', 'Discount rate')}
    </div>
    <details id="f-advanced"><summary>Dispatch, costs &amp; weather</summary>
    <div class="f-fields">${input('haircut', 'Export blocked')}${input('degradation', 'Annual decline')}${cost('compensation', 'Forgone pay', per)}${cost('incentive', 'Incentive', per)}${cost('variableCost', 'Variable cost', per)}${cost('fixedCost', 'Yearly cost')}${input('stress', 'Sunlight shock')}</div>
    <p class="caption">Remove any share of recovered energy still blocked by dispatch limits. Forgone pay is curtailment compensation surrendered per delivered MWh. Costs per year and at inception apply to the entire selection.</p>
    </details>
    <button class="btn" id="f-jump">View results</button>
    <button class="btn" id="f-export">Export scenario CSV</button>
  </section>
  <div id="f-context"></div></div>
  <div class="finance-wrap" id="f-out" tabindex="-1"></div></div>`
    for (const c of markets)
      $('#f-' + c).onclick = () => {
        market = c
        render(pool, context)
      }
    $('#f-jump').onclick = () => {
      $('#f-out').focus()
      $('#f-out').scrollIntoView({ block: 'start' })
    }
    $('#f-reset').onclick = () => {
      saved[market] = fresh(sites)
      render(pool, context)
    }
    if (example)
      $('#f-example').onclick = () => {
        saved[market] = fresh(sites, portfolioExample)
        render(pool, context)
      }
    const selection = () => sites.filter((s) => keys.has(s.key))
    const boxes = Array.from(container.querySelectorAll('#f-sites input'))
    boxes.forEach(
      (box, i) =>
        (box.onchange = () => {
          if (box.checked) keys.add(sites[i].key)
          else keys.delete(sites[i].key)
          refresh()
        }),
    )
    for (const b of container.querySelectorAll('[data-row]'))
      b.onclick = (e) => {
        e.preventDefault()
        pick(sites[b.dataset.row].key)
      }
    for (const id of ['all', 'one', 'priority'])
      $('#f-' + id).onclick = () => {
        keys.clear()
        boxes.forEach((b, i) => {
          b.checked = id === 'all' || (id === 'one' ? i === 0 : sites[i].priority)
          if (b.checked) keys.add(sites[i].key)
        })
        refresh()
      }
    $('#f-mode').onchange = (e) => {
      a.mode = e.target.value
      if (a.mode === 'custom' && a.custom == null) {
        a.custom = sites[0].pricing.presets[1]
        $('#f-custom').value = a.custom
      }
      calculate()
    }
    for (const key of Object.keys(a))
      if (key !== 'mode') {
        const el = $('#f-' + key)
        el.oninput = () => {
          a[key] = el.value.trim() === '' ? null : Number(el.value)
          calculate()
        }
      }
    const bench = context?.[market]
    if (bench?.length) {
      $('#f-context').innerHTML =
        `<section class="card study-card"><h2>Market context</h2><p>${market === 'US' ? 'US peak hub · ICE via EIA' : 'Great Britain · ONS imbalance price'}</p>
    <select id="f-hub" aria-label="Market benchmark">${options(
      bench.map((x, i) => [String(i), x.label]),
      state.hub,
    )}</select>
    <div id="f-series"></div>
    <p class="caption">Jan–Aug 2026 · ${per}. ${market === 'US' ? 'Volume weighted by delivery start month. These hubs have no automatic site mapping.' : 'Published monthly system prices exclude Northern Ireland.'} These benchmarks never set the sale price above.</p></section>`
      const draw = () => {
        state.hub = $('#f-hub').value
        const series = bench[state.hub].prices
        $('#f-series').innerHTML = grid(
          ['Month', per],
          series.map((v, i) => [
            'Jan Feb Mar Apr May Jun Jul Aug'.split(' ')[i],
            v === null ? 'Missing' : money(v, 2),
          ]),
        )
      }
      $('#f-hub').onchange = draw
      draw()
    }
    function refresh() {
      const list = selection()
      $('#f-sites summary').textContent = `${list.length} of ${sites.length} sites selected`
      const rates = sites[0]?.pricing.presets
      const choices = preset.map((p, i) => [
        p,
        `${['Low', 'Central', 'High'][i]} · ${money(rates?.[i], 2)}`,
      ])
      if (list.length && list.every((s) => s.pricing.reference))
        choices.unshift(['reference', 'Case reference'])
      choices.push(['custom', 'Custom price'])
      if (!choices.some(([k]) => k === a.mode)) a.mode = 'central'
      $('#f-mode').innerHTML = options(choices, a.mode)
      calculate()
    }
    function calculate() {
      const out = $('#f-out')
      const save = $('#f-export')
      const list = selection()
      $('#f-custom-field').hidden = a.mode !== 'custom'
      $('#f-source').textContent =
        a.mode === 'reference' && list.length
          ? `Case proxy · ${[...new Set(list.flatMap((s) => s.pricing.reference))].map((n) => money(n, 2)).join(' / ')}. Site contract unknown.`
          : 'Flat assumption for each delivered MWh.'
      const opened = $('#f-more')?.open,
        split = $('#f-split')?.open
      let r, zero
      try {
        r = finance(list, a)
        zero = finance(list, { ...a, recovery: 0 }).npv
      } catch (e) {
        out.innerHTML = `<section class="card study-card" role="status"><h2>Scenario paused</h2><p>${esc(e.message)}</p></section>`
        save.disabled = true
        save.onclick = null
        return
      }
      save.disabled = false
      save.onclick = () => exportCase(r, zero)
      const risk = r.risk
      const line = (label, value) =>
        `<div class="cash-line"><span>${label}</span><strong>${value}</strong></div>`
      const stat = (label, value, id) =>
        `<div><span>${label}</span><strong id="${id}">${value}</strong></div>`
      const bridge = [
        ['Energy sales', r.gross],
        ['Marginal incentives', r.incentives],
        ['Forgone compensation', -r.foregone],
        ['Variable costs', -r.variable],
        ['Annual fixed costs', -a.fixedCost],
        ['Net cash in year one', r.net],
      ]
      const max = Math.max(1, ...bridge.map((b) => Math.abs(b[1])))
      const recovery = r.breakEvenRecovery
      const amount = (x) =>
        x == null ? missingThresholds.breakEvenRecovery : x > 100 ? 'Above 100%' : pct(x)
      const depends = r.npv > 0 && r.oneOffNpv < 0
      const repeat = a.horizon === 1
        ? 'One eight-month window. The two present values coincide.'
        : `The repeat case assumes ${a.horizon} January–August windows. A single delivery window still incurs all ${a.horizon} annual costs.`
      const exposure = list.length > 1
        ? `<p class="caption">${list.length} sites · ${risk.cells} weather ${risk.cells === 1 ? 'cell' : 'cells'}. At a ±${fmt(a.stress, 2)}% shock, year-one sales standard deviation is <strong id="f-independent">${money(risk.independentSD)}</strong> for independent sites and <strong id="f-shared">${money(risk.sharedSD)}</strong> for sites moving together within each cell.</p>`
        : ''
      out.innerHTML = `<section class="card study-card">
    <div class="kicker">Illustrative scenario · ${currency}</div>
    <h2>${depends ? 'The investment needs repeat delivery' : 'What would recovery be worth?'}</h2>
    <div class="finance-kpi" aria-live="polite">
    ${stat('Year 1 gross sales', money(r.gross), 'f-gross')}${stat('Net present value', money(r.npv), 'f-npv')}${stat('If it never repeats', money(r.oneOffNpv), 'f-once')}</div>
    <div class="f-caveat">${repeat} With no recovery, NPV is <strong id="f-no-delivery">${money(zero)}</strong>.</div>
    ${exposure}
    <div class="finance-risk">
      <div><h3>From gap to sale</h3>${line('Estimated gap', fmt(r.gap, 1) + ' MWh')}${line('Assumed recovery', fmt(r.recovered, 1) + ' MWh')}${line('Export blocked', fmt(r.blocked, 1) + ' MWh')}${line('Delivered', fmt(r.energy, 1) + ' MWh')}</div>
      <div><h3>Break-even conditions</h3>${line('Upfront limit', r.breakEvenUpfront == null ? missingThresholds.breakEvenUpfront : money(r.breakEvenUpfront))}${line('Flat rate per MWh', money(r.breakEvenPrice, 2))}${line('Recovery needed', amount(recovery))}</div>
    </div>
    <p class="caption">Each threshold changes one input at a time. The model assumes ${money(a.upfront)} upfront and ${money(a.fixedCost)} per year for the selection. ${r.breakEvenPrice == null ? 'No delivery means there is no unique break-even rate.' : recovery == null ? 'A non-positive margin rules out a profitable recovery share.' : 'Check dispatch and contract terms before relying on these figures.'}</p>
    </section>
    <section class="card study-card"><h2>First-year cash flow</h2>
    <div class="cash-bars">${bridge.map(([name, v]) => `<div><span>${name}</span><i aria-hidden="true"><b style="width:${(100 * Math.abs(v)) / max}%;background:${v < 0 ? '#bc531b' : '#2069b4'}"></b></i><strong>${money(v)}</strong></div>`).join('')}</div>
    <details id="f-split" ${split ? 'open' : ''}><summary>Contributions by site · ${list.length}</summary>
    ${grid(
      ['Site', 'Gap MWh', 'Delivered MWh', 'Sales', 'Margin'],
      r.rows.map((x, i) => [
        title(list[i]),
        fmt(x.gap, 2),
        fmt(x.energy, 2),
        money(x.gross, 2),
        money(x.margin, 2),
      ]),
    )}
    <p>These margins precede the portfolio’s fixed costs. Review the monthly evidence from the site selector before judging any intervention.</p></details>
    <details id="f-more" ${opened ? 'open' : ''}><summary>Discounted cash flows · ${a.horizon} ${a.horizon === 1 ? 'year' : 'years'}</summary>
    ${grid(
      ['Year', 'MWh', 'Gross', 'Net', 'Discounted', 'Running NPV'],
      r.years.map((y) => [
        y.year,
        fmt(y.energy, 1),
        ...[y.gross, y.net, y.discounted, y.cumulative].map((n) => money(n, 2)),
      ]),
    )}
    <p>Upfront at time zero. Each subsequent year ends with one January–August window, discounted at ${pct(a.discount)}. Delivered energy declines ${pct(a.degradation)} per year. Flat unit economics, no September–December output, taxes, financing or terminal value.</p></details>
    </section>
    <section class="card study-card"><h2>Price and sunlight sensitivity</h2>
    <p>Price trials hold volume fixed. Sunlight trials change estimated output at every selected site by the same percentage. Observations stay fixed. A site’s net gap can fall to zero.</p>
    ${grid(
      ['Flat rate / MWh', 'Year 1 gross', 'Year 1 margin', 'NPV'],
      r.priceCases.map((p) => [money(p.price, 2), money(p.gross), money(p.margin), money(p.npv)]),
    )}
    ${grid(
      ['Estimate shift', 'Weight', 'Year 1 MWh', 'Year 1 gross', 'NPV'],
      r.scenarios.map((p) => [
        pct(p.shift),
        pct(p.weight * 100),
        fmt(p.energy, 1),
        money(p.gross),
        money(p.npv),
      ]),
    )}
    <p class="caption">Margin precedes fixed costs. Illustrative weights only. The weighted mean NPV is ${money(risk.meanNpv)}. The selection stays fixed across stresses.</p></section>
    <section class="card study-card"><h2>Shared weather exposure</h2>
    <p>${list.length} selected · ${risk.cells} weather ${risk.cells === 1 ? 'cell' : 'cells'}. The largest cell holds ${pct(risk.largestCellShare)} of the estimated gap. Concentration is equivalent to ${fmt(risk.effectiveCells, 2)} equally sized cells.</p>
    ${grid(
      ['Standard deviation', 'Year 1 gross', 'NPV'],
      [
        ['Independent sites', money(risk.independentSD), money(risk.independentNpvSD)],
        ['Shared within cells', money(risk.sharedSD), money(risk.sharedNpvSD)],
        ['One common shock', money(risk.commonSD), money(risk.commonNpvSD)],
      ],
    )}
    <p class="caption">Standard deviation uses the three weights above. A cell shock moves its sites together and other cells independently. The common shock moves every site together. These assumptions illustrate concentration risk. Historical probabilities are unknown.</p>
    </section>`
    }
    function exportCase(r, zero) {
      const rows = [
        ['Suntrace', sites.every((s) => s.synthetic) ? 'Fictional sites · hypothetical only' : 'Hypothetical only', r.currency],
        ['Sites', r.rows.length],
        ['Market', r.market],
        ['Window', sites[0].months[0].month, sites[0].months.at(-1).month],
        ['Input', 'Value'],
        ...Object.entries(r.inputs),
        ['Output', 'Value'],
        ['noDeliveryNpv', zero],
        ...Object.entries(r).filter(([, v]) => typeof v === 'number'),
        ...Object.entries(missingThresholds).filter(([key]) => r[key] == null),
        ...Object.entries(r.risk),
        ...(sites.every((s) => s.synthetic)
          ? [
              ['Fictional site', 'Weather cell', 'Gap MWh', 'Delivered MWh', 'Gross', 'Margin'],
              ...r.rows.map((s) => [s.key, s.cell, s.gap, s.energy, s.gross, s.margin]),
            ]
          : []),
        ['Year', 'MWh', 'Gross', 'Margin', 'Cost', 'Net', 'Discounted', 'Running NPV'],
        ...r.years.map((y) => [
          y.year,
          y.energy,
          y.gross,
          y.margin,
          y.cost,
          y.net,
          y.discounted,
          y.cumulative,
        ]),
        ['Shift pct', 'Weight', 'MWh', 'Gross', 'NPV'],
        ...r.scenarios.map((s) => [s.shift, s.weight, s.energy, s.gross, s.npv]),
        ['Assumed price', 'Gross', 'NPV'],
        ...r.priceCases.map((s) => [s.price, s.gross, s.npv]),
      ]
      downloadCSV(`Suntrace-${r.market}-scenario.csv`, rows)
    }
    refresh()
  }
  return { render }
}
export { createInvestment }
