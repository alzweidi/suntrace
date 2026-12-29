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
    return `<g transform="translate(${i ? 452 : 138} ${pos})" text-anchor="${i ? 'start' : 'end'}"><text class="sl-rate">${country} ${pct(item[rate])}</text><text class="sl-n" y="23">${item.priority} / ${item[n]}</text></g>`
  }
  return `<div class="slope">
 <div><span>All eligible</span><span>Both peer tests available</span></div>
 <svg role="img" aria-label="Priority rates by denominator. US ${pct(s.US.allPct)} to ${pct(s.US.supportedPct)}. UK ${pct(s.UK.allPct)} to ${pct(s.UK.supportedPct)}." viewBox="0 0 590 232">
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
function followup(rehearsal, status, audit) {
  const m = rehearsal.markets
  const groups = [
    ['priority', 'Priority'],
    ['sunlight', 'Sunlight rank'],
    ['calendar', 'Calendar rank'],
    ['controls', 'Controls'],
    ['all', 'Entire cohort'],
  ]
  const score = (g) => `${g.positive} / ${g.selected} · ${g.unknown} unknown`
  const ok = status?.integrity
  return `<div class="study-stats">
 <section class="card study-card"><div class="kicker">Historical replay · 2025 to 2026</div>
 <h2>Did the signal repeat?</h2>
 <p>Use the same number of reviews per ranking. Count repeat signals out of all picks, keeping missing outcomes visible.</p>
 ${grid(
   ['Selection', 'US', 'UK'],
   groups.map(([k, label]) => [label, score(m.US[k]), score(m.UK[k])]),
 )}
 <p>The two simple rules chose the same sites in each market. They found one more US repeat. Each shared ${m.UK.differences.calendar.overlap} UK picks with the priority list. These years were already known.</p>
 <details id="replay-check"><summary>What changes if output must stay positive?</summary>
 <p>Exploratory test · Keep every original slot. Count only repeat signals with positive readings in every target month.</p>
 ${grid(
   ['Selection', 'US repeats', 'UK repeats'],
   groups.slice(0, 3).map(([k, label]) => [
     label,
     ...['US', 'UK'].map((c) => {
       const g = audit.markets[c][k]
       return g.strict + ' / ' + g.selected
     }),
   ]),
 )}
 <p>Every simple US repeat included a zero. Screening out flagged records before ranking by sunlight gives ${audit.markets.US.flagFree.sunlight.repeats} US repeats under the original outcome. This comparison cannot identify equipment faults.</p>
 <p>Timing matters too. ${audit.timing.lateRego} UK sites had REGO records issued after the end of the screening year, including neighbours of ${audit.timing.priorityUsingLatePeers} priority cases. This is a retrospective exercise.</p></details></section>
 <section class="card study-card" id="prospective"><div class="kicker">Prospective test · Jan–Aug 2027</div>
 <h2>${ok ? (status.revision ? 'Outcomes on file' : 'Waiting for new observations') : 'Registration unavailable'}</h2>
 ${
   ok
     ? `<p>The local lock fixes ${status.cohort} sites and ${status.priority} priority picks. Compare them with two simpler rankings and ${status.controls} controls. Score repeat signals separately from independently audited faults.</p>
 ${grid(
   ['Cohort', 'Eligible', 'Priority', 'Controls'],
   ['US', 'UK'].map((c) => {
     const r = status.markets[c]
     return [c, r.cohort, r.priority, r.controls]
   }),
 )}
 <p>${status.usable} usable · ${status.unknown} unknown · ${status.audited} with completed fault reviews. The first evidence cutoff is 31 December 2027.</p>
 <details><summary>Inspect local registration</summary><p>Protocol ${esc(status.version)} · ${esc(status.frozenAt)} · revision ${status.revision}. This local checksum has no external timestamp. Restart the app after scoring.</p><code>${esc(status.sha256)}</code></details>`
     : '<p>Check the prospective protocol and registration files before using this evaluation.</p>'
 }
 </section></div>`
}
function renderStudy(data, status, review) {
  const root = $('#research')
  const years = data.years
  const standard = years.at(-1)
  const rules = standard.robustness
  const primary = (r) =>
    r.minimum === standard.minimum &&
    r.nearKm === standard.nearKm &&
    r.farKm === standard.farKm &&
    r.matching === standard.matching
  const choices = [
    ['base', 'Original · 5 peers · 75/100 km'],
    ...rules.flatMap((r, i) =>
      primary(r)
        ? []
        : [
            [
              String(i),
              `${r.matching === 'distance' ? 'Distance only · ' : ''}${r.minimum} peers · ${r.nearKm}/${r.farKm} km`,
            ],
          ],
    ),
  ]
  root.innerHTML = `<section class="card study-card"><div class="study-head"><div><div class="kicker">Geographic selection</div><h2>Who gets a fair comparison?</h2></div>
 <div class="study-tools"><select aria-label="Year of study" id="study-year">${options(
   years.map((y) => [y.year, y.year]),
   standard.year,
 )}</select>
 <select aria-label="Rule for local peers" id="study-rule">${options(choices, 'base')}</select>
 <button class="link" id="study-reset">Reset</button></div></div>
 <div id="study-reading"></div><details id="study-influence"><summary>Check robustness under the original rule</summary><div></div></details></section>
 ${followup(data.rehearsal, status, data.audit)}`
  function show() {
    const year = years.find((y) => y.year === Number($('#study-year').value))
    const s = year.robustness[$('#study-rule').value] ?? year
    const { US: u, UK: k } = s
    const rate = (r) => `${r.priority} / ${r.eligible} (${pct(r.allPct)})`
    $('#study-reading').innerHTML = `<div class="study-rates">
 <div>${slope(s)}<p class="caption">Priority share · Difference in percentage points, US minus UK. Each line keeps its numerator fixed.</p></div>
 <div class="interpret"><h3>${s.reversal ? 'The ranking flips when the denominator changes.' : 'This rule does not reproduce the reversal.'}</h3>
 <p>Only ${pct(u.coveragePct)} of US sites have enough peers at both distances, against ${pct(k.coveragePct)} in the UK. The full cohort measures screening yield. The restricted group measures yield where comparison is possible.</p>
 <p>${u.missing} US and ${k.missing} UK cases lack a decisive peer result. If all unresolved US cases passed, the US rate could reach ${pct(u.highPct)}, ${u.highPct < k.lowPct ? 'still below' : 'at or above'} the UK minimum of ${pct(k.lowPct)}.</p>
 <p>These rates describe a review process. Neither measures fault prevalence.</p></div></div>
 ${grid(
   ['Screening stage', 'US', 'UK'],
   [
     ['Eligible sites', u.eligible, k.eligible],
     ['Both peer tests available', u.supported, k.supported],
     ['Initial signals', u.signals, k.signals],
     ['After reporting & temperature checks', u.prePeer, k.prePeer],
     ['Known peer failure', u.failed, k.failed],
     ['Unresolved peer result', u.missing, k.missing],
     ['Priority / eligible', rate(u), rate(k)],
     ['Possible priority share', ...[u, k].map((r) => pct(r.lowPct) + ' – ' + pct(r.highPct))],
   ],
 )}
 <p class="caption">A failed test is decisive even if the other comparison is missing. Bounds let every unresolved result fail or pass. Matching uses US mounting and balancing area, or UK nation. Distance only removes those restrictions.</p>`
    if (s === standard) {
      const links = document.createElement('div')
      links.className = 'study-tools track-options'
      links.innerHTML =
        '<button class="btn" id="review-priority">Review ' +
        (u.priority + k.priority) +
        ' priorities</button><button class="btn" id="review-unresolved">Inspect ' +
        (u.missing + k.missing) +
        ' unresolved cases</button>'
      $('#study-reading').append(links)
      $('#review-priority').onclick = () => review('priority')
      $('#review-unresolved').onclick = () => review('unresolved')
    }
    const [us, uk] = data.access.filter((a) => a.year === year.year)
    const b = year.bootstrap,
      l = year.influence,
      o = data.overlap
    $('#study-influence div').innerHTML = `<h3>How much does matching cost?</h3>
    <p>Start with at least five eligible neighbours within 75 km and more than 0.5 km away. Add each matching rule to that same pool.</p>
    ${grid(
      ['Access to neighbours', 'US', 'UK'],
      [
        ['Distance alone', us.distance, uk.distance],
        ['Plus balancing authority', us.ba, '—'],
        ['Plus mounting type', us.mounting, '—'],
        ['All matching rules', us.matched, uk.matched],
      ],
    )}
    <p>${us.eligible - us.distance} US sites lack enough neighbours by distance alone. Matching reduces support by another ${us.distance - us.matched}. Of ${us.unsupportedCandidates} US candidates without full support after the earlier checks, ${us.sparseCandidates} lack enough neighbours even without matching. The UK requires the same constituent nation.</p>
    <p>Original rule, ${year.year} · 5 peers at 75 and 100 km. The ranking flips in ${year.robustness.filter((q) => q.reversal).length} of ${year.robustness.length} rule choices. Each deletion drops one weather cell in one country.</p>
 ${grid(
   ['Sensitivity', 'Reversals', 'Eligible difference', 'Restricted difference'],
   [
     [l.frozen, 'Fixed peers'],
     [l.reselected, 'Reselect peers'],
     [b, 'Resample cells'],
   ].map(([r, name]) => [
     name,
     r.reversals + ' / ' + r.valid,
     interval(r.allDelta),
     interval(r.supportedDelta),
   ]),
 )}
 <p>Deletion ranges show extremes. Resampling shows the middle 95% of ${fmt(b.draws)} draws with peer links fixed. These are descriptive stress tests. Years overlap by ${o.US.eligibleBoth} US and ${o.UK.eligibleBoth} UK sites. UK certificates and US generation also differ in scope.</p>`
  }
  $('#study-year').onchange = $('#study-rule').onchange = show
  $('#study-reset').onclick = () => {
    $('#study-year').value = standard.year
    $('#study-rule').value = 'base'
    show()
  }
  show()
}
export { renderStudy, grid }
