import { scenario } from './scenario.mjs'

import {
  $,
  fmt,
  pct,
  icon,
  flag,
  esc,
  request,
  reasonText,
  statusLabel,
  getStatus,
  demo,
  downloadCSV,
} from './common.mjs'
import { workspace } from './workspace.mjs'
import { review } from './review.mjs'

const money = (v, d = 0) => (v < 0 ? '−' : '') + (uk() ? '£' : '$') + fmt(Math.abs(v), d)
const names = 'January February March April May June July August'.split(' ')
const short = (i) => names[i].slice(0, 3)
const modal = $('dialog')
const extras = { calendar: false, local: false }
let data,
  site,
  desk,
  current = 0,
  masked = !demo && location.hash === '#masked'
const controls = () => ({
  mode: site.pricing?.reference ? 'reference' : 'central',
  custom: '',
  share: 100,
})
const prices = Object.create(null)
const uk = () => site.market === 'UK'
const held = () => site.total?.flags.includes('nonpositive')
const worked = () => !demo && current >= 0
const title = (s) => esc(desk.title(s))
const code = (s) => esc(desk.code(s))
const basis = () =>
  `${demo ? 'Simulated ' : ''}${uk() ? 'Ofgem REGO-certified output' : 'EIA net generation'}`
const status = () => (site.total ? getStatus(site) : 'Excluded')
const energy = (n) => fmt(n, Number.isInteger(n) ? 0 : 2)
const checked = () => site.months.filter((m) => m.check?.match).length
const matched = () => site.months.every((m) => m.check?.match)
const hasSource = () => site.months.some((m) => m.check)
const linked = (text, action) =>
  `<button class="link" data-open="${action}">${text}${icon('chevron-right', 15)}</button>`

function actionLabel() {
  const summary = desk.log(site.key)
  return summary ? `${statusLabel[summary.status]} · Review log` : 'Record review'
}
function displaySite(s) {
  site = s
  current = data.sites.findIndex((item) => item.key === s.key)
  prices[s.key] ??= controls()
  render()
}
function drawHeader() {
  $('#mask').innerHTML =
    `${icon(masked ? 'eye' : 'eye-off')}<span>${masked ? 'Show names' : 'Hide names'}</span>`
  $('#mask').setAttribute('aria-label', masked ? 'Show names' : 'Hide names')
  $('#mask').setAttribute('aria-pressed', masked)
  $('#identity').innerHTML = `
    <div class="site-meta">
      <div class="picker">
        <button id="pick" class="btn" aria-expanded="false" aria-controls="sites" aria-label="Switch site, ${code(site)}">
          ${flag(site.market)}${code(site)}${icon('chevron-down', 16)}
        </button>
        <div id="sites" hidden>${data.sites
          .map(
            (s, i) => `
          <button data-site="${i}" aria-current="${i === current}">${flag(s.market)}
            <span>${title(s)}<small>${code(s)}</small></span>
            ${i === current ? icon('circle-check-big') : ''}</button>`,
          )
          .join('')}
      <button id="browse-all">${icon('search')}Browse all sites${icon('arrow-right', 16)}</button></div>
      </div>
      <span class="badge ${site.priority ? '' : held() || (site.flags?.length && site.signal) ? 'hold' : 'neutral'}">${status()}</span>
      ${masked ? '' : `<button id="site-map" aria-label="View on map">${icon('map', 16)}<span>View on map</span></button>`}
    </div>
    <h1>${title(site)}</h1>
    <div class="specs">
      <span>${icon('map-pin')}${masked ? (uk() ? 'United Kingdom' : 'United States') : `${site.region === 'CA' ? 'California' : esc(site.region)}, ${site.market}`}</span>
      <span>${icon('zap')}${site.capacity == null ? 'Capacity unknown' : `${site.capacity} MW ${uk() ? 'installed' : 'nameplate'}`}</span>
      <span>${icon('database')}${basis()}</span>
    </div>`
  if ($('#site-map')) $('#site-map').onclick = () => desk.visit('map', site)
  $('#browse-all').onclick = () => {
    toggleMenu(false)
    desk.visit('queue')
  }
  $('#pick').onclick = () => toggleMenu($('#sites').hidden)
  $('#pick').onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      toggleMenu(true)
    }
  }
  $('#sites').onkeydown = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const buttons = [...$('#sites').querySelectorAll('[data-site]')]
    const at = buttons.indexOf(e.target)
    buttons[(at + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length].focus()
  }
}
function toggleMenu(open) {
  if (!$('#sites')) return
  $('#sites').hidden = !open
  $('#pick').setAttribute('aria-expanded', open)
  if (open) $(`[data-site="${Math.max(0, current)}"]`).focus()
}
function unavailable() {
  const advice = {
    missing_inventory: 'Check which annual inventories cover the same generators and capacities.',
    incomplete_observations: uk()
      ? 'Check the issue date and whether Ofgem accepted a single-month REGO batch. An RO certificate cannot fill the gap.'
      : 'Check the monthly filing against the export meter. A missing reading has no assumed value.',
    weather_missing:
      'Monthly sunlight is unavailable. Temperature alone cannot support an estimate.',
    certificate_coverage:
      'A single-month REGO batch could not be verified. Check for unresolved periods or overlapping certificates.',
    nonpositive_history:
      'All 24 baseline readings must be positive. Verify the historical meter readings and outage dates.',
    capacity_change:
      'Compare the generator inventory before and after the change. Restart the baseline with comparable capacity.',
    above_capacity:
      'Check units, monthly energy and capacity against the maximum possible production hours.',
    below_5_mw: 'The comparison covers reporting identities of at least 5 MW.',
    verify_location:
      'Verify the station location and reporting boundary before using weather or neighbouring stations.',
    vintage_or_status:
      'Check the opening date and operating status. The site must predate the first baseline year.',
    mixed_or_storage:
      'Separate solar generation from other generation and storage before comparing reported output.',
    ambiguous_technology: 'Confirm the mounting type and check for changes in the baseline years.',
  }
  const rows = site.coverage
  return `<section class="card unavailable">
    <h2>Estimate withheld</h2>
    <p><b>${site.month ? esc(site.month) + ' · ' : ''}${reasonText[site.reason] || 'Incomplete evidence'}</b></p>
    <p>${advice[site.reason] || 'Check the reporting boundary.'}</p>
    <p>Performance remains unknown. The screen needs comparable records for all 32 months.</p>
    <button class="btn" id="back-list">${icon('arrow-left', 15)}Return to queue</button>${recordButton()}
    </section>${
      rows
        ? `<section id="coverage" class="card">
    <h2>Reading coverage</h2><p>${site.missing} missing and ${site.zeros} zero readings · ${basis()} in MWh</p>
    <div class="grid-scroll" tabindex="0"><table><thead><tr><th>Month</th>${[2023, 2024, 2025, 2026].map((y) => `<th>${y}</th>`).join('')}</tr></thead>
    <tbody>${names
      .map(
        (name, i) =>
          `<tr><th>${short(i)}</th>${[0, 8, 16, 24]
            .map((offset) => {
              const item = rows[offset + i]
              const unknown = item.observed == null
              const value = unknown
                ? item.status === 'pending'
                  ? 'Pending'
                  : 'Missing'
                : energy(item.observed)
              return `<td class="${unknown ? 'absent' : item.observed <= 0 ? 'signal' : ''}">${value}</td>`
            })
            .join('')}</tr>`,
      )
      .join('')}</tbody></table></div>
    <p class="footnote">A zero is a recorded value. Missing readings stay blank in the calculation.${uk() ? ' Only the primary scheme appears here.' : ''}</p></section>`
        : ''
    }`
}
function chartCard() {
  const t = site.total
  return `<section class="card chart-card">
    <div class="row"><h2>Monthly output</h2><span class="date">${icon('calendar-days', 16)}Jan – Aug 2026</span></div>
    <div class="metrics">${[
      ['Observed', t.observed],
      ['Sunlight estimate', t.expected],
      ['Estimated gap', t.gap],
    ]
      .map(
        ([label, v], i) => `
      <div><span>${i === 1 ? '<span class="metric-long">Sunlight estimate</span><span class="metric-short">Sunlight</span>' : label}</span><strong>${fmt(v)} <small>MWh</small></strong>
      ${i === 2 ? `<span class="gap-badge ${t.gap < 0 ? 'above' : ''}"><span class="sr-only">${t.gap < 0 ? 'Above' : 'Below'} estimate</span>${icon(t.gap < 0 ? 'arrow-up-right' : 'arrow-down-right', 15)}${pct(Math.abs(t.pct))}</span>` : ''}</div>`,
      )
      .join('')}</div>
    <div id="plot"></div>
    <div class="legend">
      <span><i class="swatch"></i>Observed</span>
      <span><i class="swatch expected"></i>Sunlight estimate</span>
      <span><i class="hatch"></i>Gap</span>
      <div class="toggles">${[
        ['calendar', 'Calendar'],
        ['local', 'Local peers'],
      ]
        .map(
          ([k, label]) =>
            `<label><input type="checkbox" data-series="${k}" ${extras[k] && (k !== 'local' || site.local) ? 'checked' : ''} ${k === 'local' && !site.local ? 'disabled' : ''}>${label}</label>`,
        )
        .join('')}</div>
    </div>
  </section>`
}
function chart() {
  if (!$('#plot')) return
  const w = $('#plot').clientWidth,
    h = $('#plot').clientHeight,
    small = w < 500
  if (!w || !h) return
  const m = site.months,
    exp = m.map((row) => row.expected),
    obs = m.map((row) => row.observed),
    cal = m.map((row) => row.calendar)
  const left = small ? 39 : 48,
    right = small ? 16 : 20,
    top = 13,
    base = h - 30
  const max = Math.max(...exp, ...obs, ...cal, ...(site.local?.months || []))
  const unit = 10 ** Math.floor(Math.log10(max / 4))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * unit >= max / 4) * unit
  const min = Math.min(0, ...obs)
  const tick = (v) => (v >= 1000 ? Number((v / 1000).toFixed(2)) + 'k' : Number(v.toFixed(1)))
  const count = Math.ceil(max / step)
  const x = (i) => left + ((w - left - right) * i) / 7,
    y = (v) => base - ((v - min) / (step * count - min)) * (base - top)
  const points = (arr) => arr.map((v, i) => `${x(i)},${y(v)}`)
  const line = (arr, color, dash = '', thickness = 2.5, markers = true) => `
    <polyline points="${points(arr).join(' ')}" stroke="${color}" fill="none" stroke-width="${thickness}" stroke-dasharray="${dash}" stroke-linejoin="round" stroke-linecap="round"/>
    ${markers ? arr.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${small ? 3.4 : 4.4}" stroke="${color}" stroke-width="2.3" fill="white"/>`).join('') : ''}`
  $('#plot').innerHTML =
    `<svg aria-hidden="true" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="7" height="7">
      <rect width="7" height="7" fill="#fff6e9"/><path d="M-2 2L2 -2M0 7L7 0M5 9L9 5" stroke="#f9c894" stroke-width=".95"/></pattern>
      <linearGradient id="under" x2="0" y2="1"><stop stop-color="#2575cd" stop-opacity=".1"/><stop offset="1" stop-color="#2575cd" stop-opacity="0"/></linearGradient></defs>
    ${Array.from(
      { length: count + 1 },
      (
        _,
        j,
      ) => `<text x="${left - 10}" y="${y(j * step) + 4}" text-anchor="end">${tick(j * step)}</text>
      <path d="M${left} ${y(j * step)} H${w - right}" stroke="#dce2e8" stroke-dasharray="${j ? '3 4' : '0'}"/>`,
    ).join('')}
    <polygon points="${points(obs).join(' ')} ${x(7)},${base} ${x(0)},${base}" fill="url(#under)"/>
    <polygon points="${[...points(exp), ...points(obs).reverse()].join(' ')}" fill="url(#hatch)"/>
    ${extras.calendar ? line(cal, '#7862a2', '3 5', 2, false) : ''}
    ${extras.local && site.local ? line(site.local.months, '#078777', '', 2, false) : ''}
    ${line(exp, '#ee812c', '7 6')}${line(obs, '#246bd4', '', 2.8)}
    ${m.map((row, i) => `<text x="${x(i)}" y="${h - 5}" text-anchor="middle">${short(i)}</text>`).join('')}
    <path id="guide" stroke="#778395" stroke-dasharray="3 3" visibility="hidden"/>
    </svg>
    ${m
      .map((row, i) => {
        const a = i === 0 ? 0 : x(i - 0.5),
          b = i === 7 ? w : x(i + 0.5)
        return `<button class="point" style="left:${a}px;width:${b - a}px" data-month="${i}" aria-label="${names[i]}, ${energy(row.observed)} observed, ${fmt(row.expected, 2)} estimated MWh. Inspect evidence"></button>`
      })
      .join('')}<div id="tooltip" hidden></div>`
  const hide = () => {
    $('#tooltip').hidden = true
    $('#guide').setAttribute('visibility', 'hidden')
  }
  document.querySelectorAll('.point').forEach((button, i) => {
    const show = () => {
      if (!$('#tooltip')?.hidden && $('#tooltip').dataset.month === String(i)) return
      $('#tooltip').dataset.month = String(i)
      const row = m[i]
      $('#guide').setAttribute('d', `M${x(i)} ${top}V${base}`)
      $('#guide').setAttribute('visibility', 'visible')
      const box = $('#tooltip')
      box.innerHTML = `<b>${names[i]} 2026 · MWh</b>
        <div>Observed <b>${energy(row.observed)}</b></div><div>Sunlight <b>${fmt(row.expected, 2)}</b></div>
        ${extras.calendar ? `<div>Calendar <b>${fmt(row.calendar, 2)}</b></div>` : ''}
        ${extras.local && site.local ? `<div>Local <b>${fmt(site.local.months[i], 2)}</b></div>` : ''}
        <div>Signed gap <b>${fmt(row.gap, 2)}</b></div><small>Click for evidence</small>`
      box.hidden = false
      box.style.left =
        Math.max(0, Math.min(w - box.offsetWidth, x(i) + (i < 4 ? 13 : -box.offsetWidth - 13))) +
        'px'
    }
    button.onpointermove = (e) => {
      if (e.pointerType === 'mouse') show()
    }
    button.onfocus = show
    button.onpointerleave = hide
    button.onblur = hide
  })
}
function recordButton() {
  return masked
    ? ''
    : `<button id="record" class="primary" data-open="record">${icon('notebook-pen', 16)}${actionLabel()}</button>`
}
function insight() {
  const t = site.total
  if (held()) {
    const zeros = site.months.flatMap((m, i) => (m.observed === 0 ? [i] : []))
    const run = zeros.length > 1 && zeros.at(-1) - zeros[0] === zeros.length - 1
    const when = run
      ? `from ${names[zeros[0]]} to ${names[zeros.at(-1)]}`
      : `in ${zeros.map((i) => names[i]).join(', ')}`
    const reason = zeros.length
      ? `${zeros.length === 4 ? 'Four' : zeros.length} ${run ? 'consecutive ' : ''}reported ${zeros.length === 1 ? 'zero' : 'zeros'} ${when}.`
      : 'A negative reading needs checking.'
    return `${reason} ${t.count} of 8 months meet the 15% threshold. Six are required.`
  }
  if (t.flags.length && t.signal)
    return 'The energy gap passes the initial screen. The second certificate scheme cannot corroborate it within the required tolerance.'
  if (worked() && current === 0 && t.gap > 0) {
    const spring = site.months[3].gap + site.months[4].gap
    return `April and May account for ${fmt((100 * spring) / t.gap, 1)}% of the estimated gap.${site.previous ? ` The gap changed from ${pct(site.previous.pct)} in 2025 to ${pct(t.pct)} in 2026.` : ''}`
  }
  if (t.gap <= 0)
    return `Output was ${t.gap === 0 ? 'in line with' : `${energy(Math.abs(Math.round(t.gap)))} MWh above`} the eight-month estimate. ${t.gap < 0 && site.months.every((m) => m.gap <= 0) ? 'All eight months met or exceeded the estimate.' : 'Months above estimate offset shortfalls elsewhere.'}`
  const peak = site.months.reduce((a, b) => (a.gap > b.gap ? a : b))
  return `${uk() ? 'Certified output' : 'Generation'} was at least 15% below estimate in ${t.count === 8 ? 'all eight months' : t.count === 1 ? 'one month' : t.count + ' months'}. ${names[site.months.indexOf(peak)]} had the largest gap at ${fmt(peak.gap)} MWh.`
}
function nextCheck() {
  if (held()) return 'Check for an outage or a reporting issue. Gross value withheld.'
  if (!site.total.signal)
    return 'Below the review threshold. Smaller or long-standing problems may go undetected.'
  if (site.total.flags.length)
    return 'Check RO coverage, revisions and meter boundaries before pricing.'
  if (!site.pricing)
    return 'Review the source checks and price inputs before prioritising this site.'
  if (!site.tight || !site.local)
    return 'Too few comparable neighbours to establish a priority. Check local weather and availability.'
  if (site.total.tempPct == null)
    return 'A missing temperature prevents the sensitivity check. Check the source weather record.'
  if (!site.priority)
    return 'The gap falls below 20% in at least one sensitivity test. Review the comparison before drawing conclusions.'
  return uk()
    ? 'Cause unconfirmed. Verify meter coverage and certificate revisions.'
    : 'Cause unconfirmed. Check dispatch limits and plant availability.'
}
function findings() {
  const t = site.total
  const checkRow = (
    action,
    symbol,
    label,
    value,
    ok = false,
  ) => `<button class="check-row" data-open="${action}">
    ${icon(symbol, 18)}<span>${label}</span><strong class="${ok ? 'success' : ''}">${value}</strong>${icon('chevron-right', 16)}</button>`
  return `<section class="card findings">
    <h2>${held() ? 'Why it’s held back' : 'Investigation findings'}</h2>
    <p class="lead">${insight()}</p>
    <div class="checks">
      ${checkRow('screen', 'chart-column-big', 'Months ≥15% short', t.count + ' of 8')}
      ${checkRow('peers', 'network', 'Peer-adjusted gap', pct(site.local?.pct))}
      ${checkRow('temp', 'thermometer-sun', 'Temperature test', pct(t.tempPct))}
      ${uk() ? checkRow('cert', 'layers', 'RO vs REGO', pct(t.roDiff)) : ''}
      ${checkRow('audit', 'file-check-2', 'Source checks', !hasSource() ? 'Unavailable' : `${checked()}/8 matched`, matched())}
    </div>
    <div class="callout ${held() ? 'caution' : ''}">${icon(held() ? 'circle-alert' : 'info', 17)}
      <div>${nextCheck()}</div>
    </div>
    <div class="hero-actions">${linked('Review evidence', 'review')}${recordButton()}</div>
  </section>`
}
function table() {
  const t = site.total
  return `<section class="card evidence">
    <div class="row"><h2>Monthly evidence</h2><button id="export" class="btn">${icon('download', 15)}Export CSV</button></div>
    <p class="subtle">Energy in MWh. Select a month to inspect the calculation and source checks.</p>
    <table id="ledger"><thead><tr><th>2026</th><th>Observed</th><th class="season">Calendar</th><th>Sunlight<span class="long"> est.</span></th><th>Gap</th><th>Short<span class="long">fall</span></th><th><span class="sr-only">Open evidence</span></th></tr></thead>
    <tbody>${site.months
      .map(
        (
          m,
          i,
        ) => `<tr data-month="${i}"><th><button data-month="${i}" aria-label="${short(i)} · Inspect ${names[i]}">${short(i)}</button></th>
      <td>${energy(m.observed)}</td><td class="season">${fmt(m.calendar, 2)}</td><td>${fmt(m.expected, 2)}</td><td>${fmt(m.gap, 2)}</td>
      <td><span class="pc ${m.pct >= 15 ? 'low' : ''}">${pct(m.pct)}</span></td><td>${icon('chevron-right', 15)}</td></tr>`,
      )
      .join('')}</tbody>
    <tfoot><tr><th>Total</th><td>${energy(t.observed)}</td><td class="season">${fmt(t.calendar, 2)}</td><td>${fmt(t.expected, 2)}</td><td>${fmt(t.gap, 2)}</td><td>${pct(t.pct)}</td><td></td></tr></tfoot></table>
    <div class="row note"><span>Gap = sunlight estimate − observed</span>${linked('How it’s calculated', 'screen')}</div>
  </section>`
}
function valuation() {
  if (held()) {
    const zeroRows = site.months.filter((m) => m.observed === 0)
    const zeroSum = zeroRows.reduce((s, m) => s + m.gap, 0)
    return `<section class="card withheld"><h2>Value withheld</h2>
      <p>A reported zero or negative month blocks pricing, even if the period gap passes 20%.</p>
      ${
        zeroRows.length
          ? `<h3>Zero-output months</h3>
        ${grid(
          ['Month', 'Observed', 'Est. MWh'],
          zeroRows.map((m) => [short(site.months.indexOf(m)), 0, fmt(m.expected, 2)]),
        )}
        <p>These months account for <b>${fmt(zeroSum)} MWh</b>${site.total.gap > 0 ? ', or <b>' + pct((100 * zeroSum) / site.total.gap) + '</b> of the estimated gap' : ''}.</p>`
          : ''
      }
      <h3>Outage or reporting issue?</h3>
      <p>Compare revised output reports with meter readings and outage logs. If the readings stand, compare export instructions with equipment availability.</p>
      ${linked('View decision rules', 'screen')}
    </section>`
  }
  if (!site.pricing)
    return `<section class="card withheld">
    <h2>Value withheld</h2><p>${site.total.flags.length ? 'The RO comparison requires all eight months and agreement within 5%.' : site.total.signal ? 'A required source check or price input is missing or inconsistent.' : 'This site falls below the initial screening threshold. Pricing is reserved for persistent gaps.'}</p>
    ${linked('View decision rules', 'screen')}</section>`
  const p = prices[site.key],
    rates = site.pricing
  return `<section class="card value"><div class="row"><h2>Value scenario</h2>
      <button class="reset" id="reset">${icon('rotate-ccw', 14)}Reset</button></div>
    <div class="gross"><div>Hypothetical gross value · ${rates.currency}</div><output id="gross" aria-live="polite"></output></div>
    <label for="mode">Price per MWh</label>
    <select id="mode">${['reference', 'low', 'central', 'high', 'custom']
      .map((k, i) => {
        if (i === 0 && !rates.reference) return ''
        const amount =
          i === 0
            ? uk()
              ? rates.reference[0].toFixed(2) + ' / £' + rates.reference.at(-1).toFixed(2)
              : rates.reference[0].toFixed(2)
            : rates.presets[i - 1]
        return `<option value="${k}" ${p.mode === k ? 'selected' : ''}>${['Case reference', 'Low', 'Central', 'High', 'Custom price'][i]}${i === 4 ? '' : ` · ${uk() ? '£' : '$'}${amount}`}</option>`
      })
      .join('')}</select>
    <div id="custom-wrap" hidden><label for="custom">Custom ${rates.currency}/MWh</label>
      <input id="custom" type="number" step="any" value="${p.custom}"></div>
    <p id="price-source"></p>
    <div class="row"><label for="share">Recovery share</label><b id="share-label"></b></div>
    <input id="share" type="range" min="0" max="100" step="1" value="${p.share}">
    <div class="row captions"><span>0%</span><span>100%</span></div>
    <p id="quantity"></p>
    ${linked('Price sources & calculation', 'price')}
    <button id="open-finance" class="btn">Explore cash flows ${icon('chevron-right', 14)}</button>
    <div class="disclaim">Assumes the selected share can be recovered and sold. Actual losses are unknown and recoverable cash could be zero.</div>
  </section>`
}
function updatePrice() {
  const p = prices[site.key]
  const result = scenario(site, p.mode, p.custom, p.share)
  $('#custom-wrap').hidden = p.mode !== 'custom'
  $('#gross').textContent = result ? money(result.gross) : 'Enter a price'
  $('#price-source').textContent =
    p.mode === 'reference'
      ? uk()
        ? `Portfolio hedges · ${money(result.rates[0], 2)} Jan–Mar, ${money(result.rates.at(-1), 2)} Apr–Aug. Site terms unknown.`
        : 'GridInfo · Aug–Sep 2025 historical sale. The 2026 price is unknown.'
      : p.mode === 'custom'
        ? 'User assumption for all eight months.'
        : 'Illustrative flat rate for all eight months.'
  $('#share-label').textContent = p.share + '%'
  $('#quantity').textContent = result
    ? `${fmt(result.energy, 2)} MWh assumed saleable`
    : 'Use a finite price to calculate this scenario.'
}
function priceEvents() {
  if (!site.pricing) return
  const p = prices[site.key]
  $('#open-finance').onclick = () => desk.visit('finance', { ...p, key: site.key })
  $('#mode').onchange = (e) => {
    p.mode = e.target.value
    if (p.mode === 'custom' && p.custom === '')
      $('#custom').value = p.custom = site.pricing.presets[1]
    updatePrice()
    if (p.mode === 'custom') $('#custom').select()
  }
  $('#share').oninput = (e) => {
    p.share = Number(e.target.value)
    updatePrice()
  }
  $('#custom').oninput = (e) => {
    p.custom = e.target.value
    updatePrice()
  }
  $('#reset').onclick = () => {
    Object.assign(p, controls())
    $('#mode').value = p.mode
    $('#custom').value = ''
    $('#share').value = p.share
    updatePrice()
  }
  updatePrice()
}
function exportEvidence() {
  const p = prices[site.key],
    value = scenario(site, p.mode, p.custom, p.share)
  const columns = [
    'scope',
    'site',
    'basis',
    'month',
    'observed_mwh',
    'days',
    'ghi_kwh_m2',
    'temperature_c',
    ...[2023, 2024, 2025].flatMap((year) =>
      ['mwh', 'days', 'ghi_kwh_m2', 'temperature_c'].map((k) => `${year}_${k}`),
    ),
    'calendar_mwh',
    'sunlight_mwh',
    'signed_gap_mwh',
    'shortfall_pct',
    'stress_mwh',
    'local_mwh',
    'rego_batches',
    'last_issue',
    'ro_cross_check_mwh',
    'check_observed_mwh',
    'check_expected_mwh',
    'check_match',
    'scenario',
    'currency',
    'price_per_mwh',
    'recovery_pct',
    'hypothetical_gross',
  ]
  const rows = site.months.map((m, i) => [
    demo ? 'Fictional' : 'Private estimate',
    desk.code(site),
    basis(),
    m.month,
    m.observed,
    m.days,
    m.ghi,
    m.temp,
    ...m.history.flatMap((h) => [h.observed, h.days, h.ghi, h.temp]),
    m.calendar,
    m.expected,
    m.gap,
    m.pct,
    m.stress,
    site.local?.months[i],
    m.batches,
    m.issue,
    m.ro,
    m.check?.observed,
    m.check?.expected,
    m.check?.match,
    value ? p.mode : null,
    value ? site.pricing.currency : null,
    value?.rates[i],
    value ? p.share : null,
    value ? m.gap * value.rates[i] * (p.share / 100) : null,
  ])
  downloadCSV(`Suntrace-${desk.code(site).replace(/[^a-z0-9]+/gi, '-')}-2026.csv`, [
    columns,
    ...rows,
  ])
}
function render() {
  drawHeader()
  $('#report').innerHTML = site.total
    ? chartCard() + findings() + table() + valuation()
    : unavailable()
  chart()
  priceEvents()
  if ($('#back-list')) $('#back-list').onclick = () => desk.visit('queue')
  if ($('#export')) $('#export').onclick = exportEvidence
  document.querySelectorAll('[data-series]').forEach(
    (input) =>
      (input.onchange = () => {
        extras[input.dataset.series] = input.checked
        chart()
      }),
  )
}
function grid(headers, rows) {
  return `<div class="grid-scroll" tabindex="0"><table class="detail"><thead><tr>${headers.map((v) => `<th>${v}</th>`).join('')}</tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
const banner = (text) => `<div class="callout">${icon('info')}<div>${text}</div></div>`
const calc = (text) => `<div class="calc">${text}</div>`
const peerCode = (p, i) => (masked ? `Peer ${i + 1}` : p.key)
function monthBody(i) {
  const m = site.months[i],
    past = m.history,
    c = m.check
  const ratio = m.expected / m.ghi
  const source = demo
    ? 'Simulated observation and reporting dates for this example.'
    : uk()
      ? `${m.batches} usable REGO batch${m.batches === 1 ? '' : 'es'} · Last issued ${m.issue}. ${m.ro == null ? 'RO unavailable.' : `RO ${fmt(m.ro, 5)} MWh for comparison only.`}`
      : `EIA-923 · September 2026 preliminary release. ${m.observed === 0 ? 'This zero is a reported reading.' : 'Output can be revised.'}`
  return `<div class="row stepper"><button data-month="${(i + 7) % 8}">${icon('chevron-left')}${short((i + 7) % 8)}</button>
    <span>Month ${i + 1} of 8</span><button data-month="${(i + 1) % 8}">${short((i + 1) % 8)}${icon('chevron-right')}</button></div>
    <h3>${basis()}</h3>
    ${calc(`${fmt(m.expected, 2)} estimated − ${energy(m.observed)} observed<br><b>${fmt(m.gap, 2)} MWh signed gap · ${pct(m.pct)}</b>`)}
    <p>${source}</p>
    <h3>Same month in the three prior years</h3>
    ${grid(
      ['Year', 'Days', 'MWh', 'GHI', 'MWh / GHI'],
      past.map((h) => [
        h.month.slice(0, 4),
        h.days,
        energy(h.observed),
        fmt(h.ghi, 4),
        fmt(h.observed / h.ghi, 6),
      ]),
    )}
    <p>GHI is monthly sunlight on a horizontal surface in kWh/m². The middle of the three MWh per GHI ratios gives the historical response.</p>
    ${calc(`Median ${fmt(ratio, 6)} × ${fmt(m.ghi, 4)} GHI<br><b>${fmt(m.expected, 5)} MWh sunlight estimate</b>`)}
    <p>${demo ? 'Simulated weather' : 'NASA POWER'}${masked ? '' : ` · Cell ${esc(site.cell.replace('_', ', '))}`} · ${m.days} days · ${fmt(m.temp, 2)} °C. The monthly GHI already includes the day count.</p>
    <p>Calendar alone uses median MWh per day. ${fmt(m.calendar / m.days, 6)} × ${m.days} days = <b>${fmt(m.calendar, 2)} MWh</b>. Using the smallest and largest sunlight responses gives ${fmt(m.low, 2)} to ${fmt(m.high, 2)} MWh. This range has no statistical confidence level.</p>
    ${
      uk()
        ? `<h3>Historical REGO coverage</h3>
    ${grid(
      ['Output', 'Usable batches', 'Last issue'],
      past.map((h) => [h.month, h.batches, h.issue]),
    )}`
        : demo
          ? ''
          : '<p>2023–2025 observations use monthly EIA-923 final releases.</p>'
    }
    <h3>Independent source check</h3>
    ${
      c
        ? grid(
            ['MWh', 'This run', 'Source check'],
            [
              ['Observed', energy(m.observed), fmt(c.observed)],
              ['Sunlight', fmt(m.expected, 5), fmt(c.expected, 5)],
            ],
          ) +
          banner(
            !c.match && c.delta <= 0.01
              ? 'Both values are within tolerance. The supplied source check did not pass.'
              : `${c.match ? 'Match' : 'Mismatch'} · Maximum absolute difference ${fmt(c.delta, 7)} MWh. Tolerance 0.01 MWh.`,
          )
        : banner(
            demo
              ? 'Fictional data. No independent observations.'
              : 'No independent raw reconstruction was supplied for this month.',
          )
    }
    ${linked('All source checks', 'audit')}
    <h3>Neighbour evidence</h3>
    ${
      site.local
        ? `<p>The median observed-to-estimated ratio is ${fmt(site.local.months[i] / m.expected, 6)}. Applied to this month’s estimate it gives <b>${fmt(site.local.months[i], 2)} MWh</b>.</p>
      ${grid(
        ['Peer', 'Distance', 'Observed / est.'],
        site.peers.map((p, j) => [peerCode(p, j), fmt(p.km, 2) + ' km', fmt(p.ratios[i], 6)]),
      )}`
        : '<p>Too few comparable sites.</p>'
    }
    ${linked('Peer selection rules', 'peers')}
    <h3>Temperature sensitivity</h3>
    <p>Prior monthly temperatures in year order were ${past.map((h) => fmt(h.temp, 2)).join(', ')} °C. With the temperature stress the estimate is ${fmt(m.stress, 2)} MWh.</p>
    ${linked('How the stress works', 'temp')}`
}
function screenBody() {
  const t = site.total
  return `<p>Review requires at least 20% short across the period and at least six months 15% or more below the sunlight estimate. The months need not be consecutive.</p>
    ${calc(`${fmt(t.expected, 2)} − ${energy(t.observed)} = ${fmt(t.gap, 2)} MWh<br>${fmt(t.gap, 2)} ÷ ${fmt(t.expected, 2)} = <b>${pct(t.pct)}</b>`)}
    <p>The period uses unrounded totals. Months above the estimate reduce the gap.</p>
    ${grid(
      ['Month', 'Shortfall', '≥15% short'],
      site.months.map((m, i) => [short(i), pct(m.pct), m.pct >= 15 ? 'Yes' : 'No']),
    )}
    ${banner(`${t.count} of 8 months qualify. ${t.signal ? 'Passes' : 'Does not pass'} the initial screen. ${held() ? 'Any nonpositive month separately blocks a value scenario.' : ''}`)}
    <h3>Priority review</h3><p>Require positive output, a complete UK certificate cross-check where applicable, and at least 20% short under both local radii and the temperature test. These fictional sites have no independent source records. Changing the price leaves the screening decision unchanged. ${site.priority ? 'This site passes each rule.' : 'This site does not clear all rules.'}</p>
    ${linked('Compare the alternatives', 'review')}`
}
function reviewBody() {
  const t = site.total,
    p = site.previous
  return `<p>${insight()}</p>
    ${grid(['Jan–Aug', 'Observed', 'Sunlight', 'Shortfall'], [...(p ? [[2025, fmt(p.observed), fmt(p.expected, 2), pct(p.pct)]] : []), [2026, energy(t.observed), fmt(t.expected, 2), pct(t.pct)]])}
    <h3>What changes the result?</h3>
    ${grid(
      ['2026 test', 'Expected MWh', 'Shortfall'],
      [
        ['Calendar', t.calendar],
        ['Sunlight', t.expected],
        ['Lowest history', t.low],
        ['Temperature', t.stress],
        ['75 km peers', site.tight?.expected],
        ['100 km peers', site.local?.expected],
      ].map(([k, v]) => [k, fmt(v, 2), pct(v ? 100 * (1 - t.observed / v) : null)]),
    )}
    <p>Lowest history uses the least productive sunlight response from the three previous instances of each month. This sensitivity range cannot establish the true available output.</p>
    <h3>${held() ? 'Outage or reporting review' : 'What to verify next'}</h3>
    ${
      demo
        ? '<p>For a real site, compare interval meters with operational records, dispatch limits and the reporting boundary.</p>'
        : !worked()
          ? uk()
            ? `<p>Match certified months against settled exports and check the accreditation, planning phase, issue dates and meter boundary before attributing a gap.</p>${linked('Certificate evidence', 'cert')}`
            : `<p>Compare revised filings with monthly meter totals. Check generator changes, maintenance and dispatch records for months below estimate.</p>${grid(
                ['EIA year', 'MW', 'DC MW', 'Mounting'],
                site.inventory.map((r) => [r.year, r.mw, r.dc_mw, r.technology]),
              )}`
          : uk()
            ? `<p>Compare settled export readings, especially July, with certificate resubmissions, network limits and inverter availability. The planning candidate differs in postcode and the commissioning dates conflict. Confirm the project phase and meter boundary first.</p>
      <p>The location uses a postcode. Installed capacity is a register snapshot. Neither establishes an unchanged boundary. The snapshot has no site-level network events.</p>${linked('Certificate evidence', 'cert')}`
            : `<p>${
                held()
                  ? 'Check the April drop and May–August zeros against revised EIA data, interval meters, outages and export instructions. Output above the estimate in February and March offsets some of the gap.'
                  : 'Start with April and May. Compare interval meters with dispatch targets, export limits and plant availability. Portfolio curtailment is a plausible explanation, but only matched records can demonstrate a site instruction.'
              }</p>
      ${grid(
        ['EIA year', 'MW', 'DC MW', 'Mounting'],
        site.inventory.map((r) => [r.year, r.mw, r.dc_mw, r.technology]),
      )}
      <p>Annual capacity is stable in these records. The September 2026 inventory does not resolve tracker changes within the year.</p>`
    }
    ${banner('Model error, dispatch limits, reporting revisions and planned downtime can all create gaps. No cause or realised loss has been verified.')}
    ${linked('Decision rules', 'screen')}`
}
function peerBody() {
  const { peers, local, tight } = site
  const near = peers.filter((p) => p.km <= 75)
  return `<p>Choose up to 12 nearest eligible ${uk() ? 'stations in the same UK nation' : 'plants with the same balancing authority and 2025 mounting type'}. Exclude distances of 0.5 km or less. At least five peers are required for each radius.</p>
    ${grid(
      ['Radius', 'Peers', 'Est. MWh', 'Shortfall'],
      [
        [75, near, tight],
        [100, peers, local],
      ].map(([d, pp, c]) => [d + ' km', pp.length, fmt(c?.expected, 2), pct(c?.pct)]),
    )}
    <p>${peers.length ? `Farthest peer · ${fmt(peers.at(-1).km, 1)} km.` : ''} ${local && near.length === peers.length ? 'Both radii use the same peers, so these results count as one comparison.' : ''} A shared grid constraint can mask a regional decline.</p>
    <h3>Monthly adjustment</h3>
    <p>Multiply the site’s sunlight estimate by the median of peer observed-to-estimated ratios. Select any month on the chart for individual peer ratios.</p>
    ${
      local
        ? grid(
            ['2026', 'Median ratio', 'Local MWh', 'Shortfall'],
            local.months.map((v, i) => [
              short(i),
              fmt(v / site.months[i].expected, 5),
              fmt(v, 2),
              pct(v > 0 ? 100 * (1 - site.months[i].observed / v) : null),
            ]),
          )
        : ''
    }
    ${banner('This diagnostic does not alter the energy used in a value scenario.')}`
}
function tempBody() {
  return `<p>Stress each historical MWh per GHI ratio using the monthly mean air temperature at two metres. A warmer target month lowers the response in this test.</p>
    ${calc('Factor = 1 − 0.004 × (current °C − prior °C)')}
    <p>Take the median of the three adjusted ratios and multiply by current GHI. The coefficient is an assumption. Air temperature is a weak proxy for panel temperature.</p>
    ${grid(
      ['Month', 'Air °C', 'Sunlight MWh', 'Stress MWh'],
      site.months.map((m, i) => [short(i), fmt(m.temp, 2), fmt(m.expected, 2), fmt(m.stress, 2)]),
    )}
    ${banner(`Under this assumption the period estimate is ${fmt(site.total.stress, 2)} MWh and the gap is ${pct(site.total.tempPct)}.`)}`
}
function certBody() {
  const differences = site.months.map((m) =>
    m.ro == null || m.observed <= 0 ? null : (100 * (m.ro - m.observed)) / m.observed,
  )
  const outside = differences.flatMap((d, i) => (d != null && Math.abs(d) > 5 ? [names[i]] : []))
  const note =
    outside.length > 2
      ? `${outside.length} individual months differ by more than 5%.`
      : outside.length
        ? `${outside.join(' and ')} ${outside.length === 1 ? 'differs' : 'differ'} by more than 5%.`
        : ''
  const missing = '<span class="sr-only">Unavailable</span>—'
  return `<p>${demo ? 'These certificate records are simulated.' : 'Only usable single-month REGO batches count toward observed output.'} The last issue date can fall after the output month. Both schemes are shown in MWh. Difference measures RO relative to REGO.</p>
    ${grid(
      ['2026', 'Last issue', 'REGO', 'RO', 'Diff.'],
      site.months.map((m, i) => {
        const d = differences[i]
        return [
          short(i),
          m.issue || missing,
          energy(m.observed),
          m.ro == null ? missing : fmt(m.ro, 2),
          d == null ? missing : pct(Math.abs(d) < 0.005 ? 0 : d),
        ]
      }),
    )}
    <p>${note} The 5% pricing rule compares the <b>eight-month totals</b> and requires all eight RO readings.</p>
    ${site.total.ro == null ? banner('Incomplete RO coverage. No pricing.') : calc(`(${fmt(site.total.ro, 2)} RO ÷ ${energy(site.total.observed)} REGO − 1) × 100<br><b>${pct(site.total.roDiff)} difference</b>`)}
    <p>RO${masked || !site.roKey ? '' : ` (${site.roKey})`} is a cross-check only. The two schemes can share readings. Adding their MWh would double count energy. Agreement cannot verify the physical meter.</p>
    ${demo ? '' : '<p>The batch audit excludes revoked and refused records and holds unresolved batches. Some partial range overlaps may remain undetected.</p>'}`
}
function auditBody() {
  if (demo)
    return banner(
      'All measurements in this example are fictional. For a real site, recount the original records separately and compare each estimate and observation to within 0.01 MWh.',
    )
  const failed = site.months.flatMap((m, i) => (m.check && !m.check.match ? [names[i]] : []))
  return `<p>${hasSource() ? `The independent preparation script ${uk() ? 'recounted Ofgem REGO batches' : 'read EIA workbook cells directly'} and recalculated expectations with NASA POWER. A match requires a successful source check and agreement within 0.01 MWh for both observed and expected energy.` : 'The supplied source-check file has no rows for this site. The monthly estimates use the same prepared inputs and rules as the two checked cases.'}</p>
    ${
      hasSource()
        ? grid(
            ['Month', 'Raw MWh', 'Check est.', 'Max diff.'],
            site.months.map((m, i) => [
              short(i),
              fmt(m.check?.observed),
              fmt(m.check?.expected, 5),
              fmt(m.check?.delta, 7),
            ]),
          )
        : ''
    }
    ${failed.length ? banner(`The source check did not pass for ${failed.join(', ')}. Inspect the monthly evidence before using the estimate.`) : banner('Agreement checks transcription and arithmetic. A model estimate still needs independent evidence of what the site could have produced.')}
    <h3>Reproduce locally</h3>
    ${worked() ? '<p>With the full snapshot, run <code>python3 -B -m src.recount</code> to recalculate all three examples from the original files. This separate check includes the site with four zero months.</p>' : ''}
    <p>Join <code>data/prepared/site_months.csv</code> by key and month. Compare the estimates with <code>checks/baseline_months_2026.csv</code> and any supplied source checks in <code>checks/case_source_check.csv</code>. Run <code>python3 -B -m unittest discover -s tests</code> in the project folder.</p>`
}
function priceBody() {
  const p = prices[site.key],
    result = scenario(site, p.mode, p.custom, p.share)
  if (!result) return '<p>Enter a price to see this calculation.</p>'
  return `<p>${
    p.mode === 'reference'
      ? uk()
        ? 'March 2026 fund disclosure via The AIC, recorded in the private case price inputs. Portfolio hedge averages for FY 2025/26 apply to January–March and FY 2026/27 to April–August. Coverage was partial and site terms are unknown.'
        : 'GridInfo’s display of historical FERC energy sales · August and September 2025. The 2026 settlement price, curtailment compensation and marginal terms remain unverified.'
      : p.mode === 'custom'
        ? 'Your flat rate applies to every month.'
        : 'Illustrative flat rate. These round assumptions have no contract basis.'
  }</p>
    ${grid(
      ['2026', 'Gap MWh', 'Per MWh', 'Full gross'],
      site.months.map((m, i) => [
        short(i),
        fmt(m.gap, 2),
        money(result.rates[i], 2),
        money(result.rates[i] * m.gap, 2),
      ]),
    )}
    ${calc(`${money(result.full, 2)} × ${p.share}% = <b>${money(result.gross, 2)}</b>`)}
    <p>Case references price each signed monthly gap. Flat scenarios price the net period gap floored at zero. Calculations use unrounded energy. No currency conversion or annualisation.</p>
    ${banner('Gross value excludes compensation, operating costs, subsidies, credits and penalties. Interval prices can be negative. Verify dispatch, meter boundaries, contract terms and costs before estimating any actual loss.')}`
}
function methodBody() {
  if (!$('#study').hidden)
    return `<p>Both priority rates use the same numerator. Switch the denominator from all eligible sites to those with enough neighbours at both distances.</p>
    <h3>How the screen works</h3>
    <p>Estimate each month from sunlight and the median output per unit of sunlight in the same month over the previous three years. An initial signal requires a gap of at least 20% overall and at least six months 15% short.</p>
    <p>Require positive readings, UK certificate agreement where relevant, and a gap of at least 20% after a temperature adjustment. Apply each local check separately, with the same 20% threshold.</p>
    <h3>What counts as a neighbour?</h3><p>Choose up to twelve nearest eligible sites over 0.5 km away within each radius. Match US sites on balancing authority and mounting type, UK sites on constituent nation. Distance only removes those matching rules. Scale expected output by the monthly median of the neighbours’ observed-to-expected ratios.</p>
    <p>If one test fails, the case cannot pass. If a test is unavailable and no test fails, the case remains unresolved. The full comparison gives each unresolved case a fail, then a pass, to show the limits.</p>${linked('Sources & limitations', 'sources')}`
  const cohort = Object.values(data.current)
  return `${demo ? banner('All results below use fictional records.') : ''}<p>From ${fmt(cohort.reduce((n, r) => n + r.sites, 0))} eligible reporting sites, ${cohort.reduce((n, r) => n + r.signals, 0)} passed the persistence screen and ${data.priority} remained priorities. These cases were selected after screening. The 2026 cases have already been inspected. A blind test requires a fresh period.</p>
    <h3>Season and sunlight</h3><p>Compare each month with the same month in the three preceding years. For 2026 use 2023–2025. Each baseline reading must be positive. All 32 readings and sunlight values must be present.</p>
    ${calc('Calendar = days × median(prior MWh / days)<br>Sunlight = GHI × median(prior MWh / GHI)')}
    <p>GHI is horizontal solar energy in kWh/m² for the month, including leap days. It approximates light at the panels. Coarse weather cells can miss local clouds, snow and orientation. A site’s own history can hide long-standing problems.</p>
    <h3>Which gaps warrant review?</h3>
    <p>Subtract total observed from total sunlight estimate, then divide by total estimate. Require 20% overall and at least six of eight months 15% short. Current zeros are readings. Zero or negative output blocks pricing. An incomplete or inconsistent UK RO comparison also blocks pricing.</p>
    <p>Priority review additionally requires at least 20% short under the temperature stress and both local comparisons. These thresholds are screening choices without confirmed fault labels.</p>
    <h3>Reconstruction error</h3>
    ${grid(
      ['Year', 'Sites', 'Calendar', 'Sunlight'],
      ['past', 'current'].flatMap((k, i) =>
        Object.entries(data[k]).map(([market, r]) => [
          2025 + i + ' ' + market,
          r.sites,
          pct(r.calendar),
          pct(r.sunlight),
        ]),
      ),
    )}
    <p>Weighted absolute percentage error divides the sum of absolute site-period errors by total observed MWh. The 2025 reconstruction used 2022–2024 histories and the December 2026 snapshot. Revised data and survivorship can bias this test.</p>
    ${banner('The energy model has no calibrated confidence interval. Neither a fault nor a cash loss can be inferred from these estimates alone.')}
    ${linked('Sources & limitations', 'sources')}`
}
function sourcesBody() {
  if (!$('#study').hidden)
    return `<p>The study uses anonymous totals from the 19 December 2026 snapshot. US EIA net generation and UK Ofgem REGO-certified output measure different things. RO provides a separate coverage check. NASA POWER supplies sunlight and temperature.</p>
  <p>The UK and US use different reporting boundaries and matching rules. Neither comparison estimates national fault rates. The two years overlap and later publications can change past results.</p>
  <p>The research folder includes the working paper, disclosed totals and verification code. Site-level records are private. The map, queue, finance and worked examples use separate fictional inputs.</p>
  <p>Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026.</p>`
  if (demo)
    return (
      '<p>All site-level examples, weather, peers, certificate dates and rates are fictional. The Study tab separately presents aggregate findings from real records. The illustration depicts a generic solar array.</p><p>Run the bundled tests to reproduce the scenarios from the generated inputs in src/demo.py. These results do not measure real-world model accuracy.</p>' +
      banner('This demonstration runs offline. Reloading clears your review log.')
    )
  return `<p>Snapshot collected 19 December 2026. The local manifest records source URLs and file digests. The header shows an illustration of a solar array. This single vintage cannot establish when readings first became available or how much they changed.</p>
    <h3>United States</h3><p>US Energy Information Administration · EIA-923 net solar generation, final through 2025 and preliminary in the September 2026 release. EIA-860 and 860M inventories screen for operating history, fixed capacity, mixed equipment and storage.</p>
    <h3>United Kingdom</h3><p>Ofgem Renewable Electricity Register · REGO electricity by output month. RO is corroboration only. Accredited boundaries can differ from whole farms. Postcodes and DESNZ planning points are approximations. The Renewable Energy Foundation index is context only.</p>
    <h3>Weather</h3><p>NASA POWER Project · SYN1DEG and MERRA-2. Daily mean irradiation × calendar days gives monthly GHI. September 2026 sunlight was missing in ${data.septemberMissing} cells, so both markets stop in August.</p>
    <h3>Commercial inputs</h3><p>GridInfo historical FERC sale display and a portfolio hedge disclosure via The AIC. The EIA wholesale and ONS imbalance series do not set site prices. See the private case_rate_inputs.csv and scenario_rates.csv files for the reference periods and generic assumptions.</p>
    <p>Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026.</p>
    ${banner('Local use only. Hiding names masks labels on screen. Figures and source details could still identify a site. Data rights require review before sharing.')}`
}
const trail = []
function openDetail(kind, i, restore = null) {
  if (!modal.open) trail.length = 0
  else if (!restore && !(kind === 'month' && trail.at(-1)?.kind === 'month')) {
    const last = trail.at(-1)
    if (last) last.scroll = modal.scrollTop
  }
  if (restore || (kind === 'month' && trail.at(-1)?.kind === 'month')) trail.pop()
  trail.push({ kind, i })
  const panels = {
    record: ['Review log', () => '<div id="review-pane"></div>'],
    licence: [
      'Licence and notices',
      () => '<div class="licence-copy">' + esc($('#terms').content.textContent) + '</div>',
    ],
    method: ['Methodology', methodBody],
    sources: ['Sources & limitations', sourcesBody],
    month: [names[i] + ' 2026', () => monthBody(i)],
    screen: ['Screening rules', screenBody],
    review: ['Review evidence', reviewBody],
    peers: ['Local comparison', peerBody],
    temp: ['Temperature test', tempBody],
    cert: ['Certificate coverage', certBody],
    audit: ['Independent checks', auditBody],
    price: ['Price calculation', priceBody],
  }
  const [heading, body] = panels[kind]
  trail.at(-1).title = heading
  $('#drawer').innerHTML =
    `<div class="drawer-top"><div><span>${['method', 'sources', 'licence'].includes(kind) ? 'Suntrace' : title(site)}</span>
    <h2 id="dialogTitle">${heading}</h2></div><button aria-label="Close" id="close">${icon('x', 22)}</button></div>
    <div class="drawer-content">${trail.length > 1 ? `<button class="link" id="drawer-back">${icon('arrow-left', 15)}Back to ${trail.at(-2).title}</button>` : ''}${body()}</div>`
  if ($('#drawer-back'))
    $('#drawer-back').onclick = () => {
      trail.pop()
      const previous = trail.at(-1)
      openDetail(previous.kind, previous.i, previous)
    }
  $('#close').onclick = () => modal.close()
  if (kind === 'record' && !masked)
    review(site, $('#review-pane'), (entry) => {
      desk.record(entry)
      if ($('#record')) $('#record').innerHTML = icon('notebook-pen', 16) + actionLabel()
    })
  if (!modal.open) modal.showModal()
  modal.scrollTop = restore?.scroll ?? 0
  $('#close').focus({ preventScroll: true })
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.picker')) toggleMenu(false)
  const target = e.target.closest('[data-site],[data-month],[data-open]')
  if (!target) return
  if (target.hasAttribute('data-site')) {
    desk.pick(data.sites[Number(target.dataset.site)].key)
  } else if (target.hasAttribute('data-month')) openDetail('month', Number(target.dataset.month))
  else openDetail(target.dataset.open)
})
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('.picker')) toggleMenu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#sites') && !$('#sites').hidden) {
    toggleMenu(false)
    $('#pick').focus()
  }
})
modal.onclick = (e) => {
  if (e.target === modal && e.clientX < modal.getBoundingClientRect().left) modal.close()
}
$('#sources').onclick = () => {
  if (data) openDetail('sources')
}
$('#method').onclick = () => {
  if (data) openDetail('method')
}
async function boot() {
  try {
    data = await request('/report.json')
    desk = workspace({
      featured: data.sites,
      masked: () => masked,
      setSite: displaySite,
      maskChanged: (value) => {
        masked = value
        render()
      },
    })
    displaySite(data.sites[0])
    if (['#map', '#study', '#finance', '#validation'].includes(location.hash))
      await desk.visit(location.hash.slice(1))
    new ResizeObserver(chart).observe($('#report'))
    await desk
      .refreshLog()
      .then(() => {
        if ($('#record')) $('#record').innerHTML = icon('notebook-pen') + actionLabel()
      })
      .catch(() => {})
  } catch (e) {
    console.error(e)
    $('#report').innerHTML =
      '<div class="unavailable card">The local report could not load. Check the snapshot and restart the app. <button class="link">Reload</button></div>'
    $('#report button').onclick = () => location.reload()
  }
}
boot()
