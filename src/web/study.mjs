import { $, esc, fmt, pct, options } from './common.mjs'
const pp = (n) => (n == null ? '—' : `${n > 0 ? '+' : ''}${fmt(n, 2)} pp`)
const interval = (v) => v.map(pp).join(' to ')
function grid(headers, rows) {
  return `<div class="audit-scroll" tabindex="0"><table class="audit-table"><thead><tr>${headers.map((x) => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(([h, ...r]) => `<tr><th scope="row">${esc(h)}</th>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
function slope(s) {
  const max = Math.max(s.US.supportedPct, s.UK.supportedPct, 1)
  const y = (v) => 183 - (150 * v) / max
  const sides = [
    ['allPct', 'eligible'],
    ['supportedPct', 'supported'],
  ]
  const labels = (country, i) => {
    const [rate, n] = sides[i],
      item = s[country],
      other = s[country === 'US' ? 'UK' : 'US']
    const top = item[rate] > other[rate] || (item[rate] === other[rate] && country === 'US')
    const pos = top
      ? Math.min(y(item[rate]), (y(item[rate]) + y(other[rate])) / 2 - 27)
      : Math.max(y(item[rate]), (y(item[rate]) + y(other[rate])) / 2 + 27)
    const link =
      Math.abs(pos - y(item[rate])) > 6
        ? `<path stroke="currentColor" opacity="0.6" d="M${i ? 440 : 150} ${y(item[rate])}L${i ? 450 : 140} ${pos - 4}"/>`
        : ''
    return (
      link +
      `<g transform="translate(${i ? 452 : 138} ${pos})" text-anchor="${i ? 'start' : 'end'}"><text class="sl-rate">${country} ${pct(item[rate])}</text><text class="sl-n" y="23">${item.priority} / ${item[n]}</text></g>`
    )
  }
  return `<div class="slope">
 <div><span>All eligible</span><span>Both peer tests available</span></div>
 <svg role="img" aria-label="Priority rates by denominator. US ${pct(s.US.allPct)} to ${pct(s.US.supportedPct)}. UK ${pct(s.UK.allPct)} to ${pct(s.UK.supportedPct)}." viewBox="0 -24 590 256">
 <path d="M157 10v190M433 10v190" stroke="#d6dfe5" stroke-width="2"/>
 ${['US', 'UK']
   .map(
     (c, i) => `<g fill="${i ? '#a74c14' : '#155ab9'}">
 <path d="M157 ${y(s[c].allPct)}L433 ${y(s[c].supportedPct)}" stroke="${i ? '#c55c20' : '#296bc4'}" stroke-width="4" ${i ? 'stroke-dasharray="10 5"' : ''}/>
 ${sides.map(([r], j) => `<circle cx="${j ? 433 : 157}" cy="${y(s[c][r])}" r="8" stroke="#fff" stroke-width="3"/>` + labels(c, j)).join('')}</g>`,
   )
   .join('')}
 </svg><div><span>${pp(s.allDelta)}</span><span>${pp(s.supportedDelta)}</span></div></div>`
}

function downloadPaper() {
  const file = atob($('#paper').content.textContent)
  const bytes = Uint8Array.from(file, (ch) => ch.charCodeAt(0))
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  link.download = 'Suntrace-paper.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
function ruleCode(q) {
  if (q.matching === 'distance') return 'distance'
  if (q.nearKm === 75) return q.minimum === 5 ? 'base' : String(q.minimum)
  return `${q.minimum}-${q.nearKm}`
}
function coverage(g, c) {
  return `<div class="access-item"><div><b>${c}</b><span>${g.supported} of ${g.eligible}</span><strong>${pct(g.coveragePct)}</strong></div>
 <div class="access-track"><i style="width:${g.coveragePct}%"></i></div></div>`
}
function outcomes(r, c) {
  const p = r.priority,
    s = r.sunlight
  return [
    c,
    `${p.repeats} / ${p.selected}`,
    `${s.repeats} / ${s.selected}`,
    `${p.unknown} / ${s.unknown}`,
  ]
}
function renderStudy(data) {
  const root = $('#study'),
    latest = data.years.at(-1)
  const variants = latest.robustness.map((q) => {
    const id = ruleCode(q)
    return [
      id,
      `${id === 'base' ? 'Original · ' : id === 'distance' ? 'Distance only · ' : ''}${q.minimum} peers · ${q.nearKm}/${q.farKm} km`,
    ]
  })
  const base = variants.splice(
    variants.findIndex(([k]) => k === 'base'),
    1,
  )[0]
  const audit = data.replay
  root.innerHTML = `<div class="section-heading research-lead">
 <div><h1>Who gets a solar performance review?</h1>
 <p id="study-subtitle"></p></div>
 <button class="btn" id="study-paper">Download paper · PDF <span aria-hidden="true">↓</span></button></div>
 <section class="study-card card">
 <div class="study-head">
 <h2>Priority share by comparison group</h2>
 <div class="study-tools"><select id="study-year" aria-label="Year">${options(
   data.years.map((y) => [y.year, y.year]),
   latest.year,
 )}</select>
 <select id="study-rule" aria-label="Minimum neighbours and search radii">${options([base, ...variants], 'base')}</select>
 <button class="link" id="study-reset">Reset</button></div></div>
 <div id="study-reading" aria-live="polite"></div>
 <details id="study-funnel"><summary>Follow the screening decisions</summary><div></div></details>
 <details id="study-sensitivity"><summary>How stable is the result?</summary><div></div></details>
 </section>
 <section class="card study-card historical"><h2>Which ranking found more repeat shortfalls?</h2>
 <p><strong>Original 2025 selection.</strong> The calendar and sunlight rankings picked the same sites. Each ranking received the same number of reviews within a market. Unknown outcomes keep their slots.</p>
 <p>A repeat means another shortfall in January–August 2026 of at least 20% overall and at least 15% in six or more months. We kept the 2022–24 sunlight baseline fixed.</p>
 ${grid(['Repeat signals', 'Priority picks', 'Simple ranking', 'Unknowns, priority / simple'], [outcomes(audit.US, 'US'), outcomes(audit.UK, 'UK')])}
 <p>All three US repeats from the simple ranking included a zero. Requiring positive readings throughout changes the comparison to two repeats for priority and none for the simple ranking. That extra condition was chosen after seeing the results. Zeros can reflect genuine outages.</p>
 <p>Ten UK picks overlapped. ${data.timing.priorityUsingLatePeers} of eleven UK priority cases used at least one neighbour with a certificate issued after 2025. The historical replay cannot establish what was knowable at year-end.</p>
 </section>
 <p class="study-provenance">US EIA net generation · Ofgem REGO-certified output · NASA POWER sunlight and temperature. The study uses anonymous counts. The site examples elsewhere in this demo are fictional. Run <code>python3 -B research/reproduce.py</code> in the source folder to check the aggregate calculations.</p>`
  function show() {
    const y = data.years.find((t) => t.year === Number($('#study-year').value))
    const id = $('#study-rule').value
    const idx = y.robustness.findIndex((q) => ruleCode(q) === id)
    const r = y.robustness[idx],
      u = r.US,
      k = r.UK
    const a = $('#study-reading')
    a.dataset.index = idx
    a.dataset.reversal = r.reversal
    $('#study-subtitle').textContent =
      `January–August ${y.year} · ${u.eligible + k.eligible} eligible sites · US and UK`
    const high = u.highPct,
      low = k.lowPct
    const original = id === 'base'
    const lead = r.reversal ? 'The ranking flips.' : 'The UK leads in both groups.'
    const intro = r.reversal
      ? 'The UK has more priority cases per eligible site. Restrict the comparison to sites with enough neighbours, and the US share is higher.'
      : 'This rule leaves the UK share higher even among sites with enough neighbours. The original reversal depends on the rule.'
    const missing = u.missing + k.missing
    const tested = u.preSupported + k.preSupported
    const rejected = u.failed + k.failed
    const all = u.prePeer + k.prePeer
    a.innerHTML = `<div class="study-rates">
 <div>${slope(r)}
 <p class="caption">Difference in percentage points, US minus UK. The lines connect two ways of counting the same ${u.priority + k.priority} priorities.</p></div>
 <div class="interpret"><h3>${lead}</h3>
 <p>${intro}</p>
 <div class="access-lines"><h4>Eligible sites with both comparisons</h4>${coverage(u, 'US')}${coverage(k, 'UK')}</div>
 <p class="caption">${r.matching === 'distance' ? 'Only distance applies within each market.' : 'US neighbours must share mounting type and balancing authority. UK neighbours must share a constituent nation.'}</p></div></div>
 <div id="bound-text"><b>What if every unresolved US case passed?</b>
 <span>${u.missing ? `That would give the US ${u.priority + u.missing} priorities out of ${u.eligible}` : 'Every US case already has a decision'}, or <strong>${pct(high)}</strong>. That is ${high < low ? 'still below' : 'at least as high as'} the UK minimum of <strong>${pct(low)}</strong>. These are review rates. A fault requires independent evidence.</span></div>`
    $('#study-funnel div').innerHTML =
      `<p>${all} cases reached the peer checks. ${tested} had both comparisons. Across all candidates, ${u.priority + k.priority} passed, ${rejected} failed and ${missing} remained unresolved. One failure is decisive even when the other test is unavailable.</p>
 ${grid(
   ['Screening stage', 'US', 'UK'],
   [
     ['Eligible sites', u.eligible, k.eligible],
     ['Initial signals', u.signals, k.signals],
     ['After reporting and temperature checks', u.prePeer, k.prePeer],
     ['Known peer failure', u.failed, k.failed],
     ['Unresolved peer test', u.missing, k.missing],
     ['Priority cases', u.priority, k.priority],
     [
       'Possible shares, all eligible',
       ...[u, k].map((t) => pct(t.lowPct) + ' – ' + pct(t.highPct)),
     ],
   ],
 )}
 <p>Each bound keeps the eligible sites and known decisions fixed. Count all unresolved cases as failures for the lower endpoint and passes for the upper endpoint.</p>`
    const [us, uk] = data.access.filter((s) => s.year === y.year)
    const l = y.influence,
      b = y.bootstrap
    $('#study-sensitivity div').innerHTML =
      `<p>Original rule for ${y.year} · At least five neighbours at both 75 and 100 km. The ranking reverses under ${y.robustness.filter((t) => t.reversal).length} of the ten choices in the menu. ${original ? 'Try three neighbours at the same distances.' : 'Reset to see the original rule.'}</p>
 ${grid(
   ['Access at 75 km', 'US', 'UK'],
   [
     ['Distance only', us.distance, uk.distance],
     ['Distance and balancing authority', us.ba, '—'],
     ['Distance and mounting type', us.mounting, '—'],
     ['All matching rules', us.matched, uk.matched],
   ],
 )}
 <p>${us.eligible - us.distance} US sites have too few neighbours before matching. Matching removes another ${us.distance - us.matched}. Of ${us.unsupportedCandidates} US candidates without full peer coverage, ${us.sparseCandidates} are too isolated even without matching.</p>
 ${grid(
   ['Original rule', 'Reversals', 'All eligible', 'Both comparisons'],
   [
     [l.frozen, 'Drop a cell, fixed peers'],
     [l.reselected, 'Drop a cell, replace peers'],
     [b, 'Resample cells'],
   ].map(([s, n]) => [
     n,
     fmt(s.reversals) + ' / ' + fmt(s.valid),
     interval(s.allDelta),
     interval(s.supportedDelta),
   ]),
 )}
 <p>Delete one weather cell at a time and report the smallest and largest differences. Resampling changes the weight of many cells at once, keeping peer sets fixed. Its ranges show the middle 95% of the draws. They measure sensitivity, without a confidence guarantee. The two years share ${data.overlap.US.eligibleBoth} US and ${data.overlap.UK.eligibleBoth} UK sites.</p>`
  }
  $('#study-year').onchange = $('#study-rule').onchange = show
  $('#study-reset').onclick = () => {
    $('#study-year').value = latest.year
    $('#study-rule').value = 'base'
    show()
  }
  $('#study-paper').onclick = downloadPaper
  show()
}
export { renderStudy, grid }
