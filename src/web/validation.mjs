import { $, icon, esc, options, pct, demo } from './common.mjs'
import { renderStudy } from './study.mjs'
function renderValidation(data, review) {
  const root = $('#validation')
  const counts = data.validation
  const examples = counts.filter((r) => r.year === 2025)
  const uk = examples.find((r) => r.market === 'UK')
  const us = examples.find((r) => r.market === 'US')
  const change = (r) => Math.abs(r.calendar - r.sunlight).toFixed(2)
  const conclusion = demo
    ? 'These fictional examples demonstrate how to compare prediction errors.'
    : uk && us
      ? `In the 2025 reconstruction, sunlight ${uk.calendar >= uk.sunlight ? 'reduced' : 'increased'} the UK error by ${change(uk)} percentage points. US error ${Math.abs(us.calendar - us.sunlight) < 0.01 ? 'barely changed' : (us.calendar >= us.sunlight ? 'fell' : 'rose') + ' by ' + change(us) + ' percentage points'}.`
      : 'Compare errors on the same sites within each market.'
  const bars = examples
    .map(
      (r) => `<div class="bar-group">
    <h3>${r.market === 'US' ? 'United States' : 'United Kingdom'} <small>${r.sites} sites</small></h3>
    ${['calendar', 'sunlight'].map((k, i) => `<div class="error-bar ${k}"><span>${i ? 'Sunlight' : 'Calendar'}</span><span style="--length:${(100 * r[k]) / (Math.max(...examples.flatMap((d) => [d.calendar, d.sunlight])) || 1)}%"></span><strong>${pct(r[k])}</strong></div>`).join('')}
 </div>`,
    )
    .join('')
  const table = (cols, rows) =>
    `<div class="grid-scroll" tabindex="0"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  root.innerHTML = `<div class="section-heading"><div><h1>Model validation</h1><p>January to August · Three prior years per comparison</p></div><button class="btn" data-open="method">${icon('book-open')}Method notes</button></div>
 ${data.research ? '<div id="research"></div>' : ''}
 <section class="card comparison"><h2>Did sunlight improve the estimate?</h2>
 <p>${conclusion}</p>
 <div class="paired-bars">${bars}</div>
 <p class="footnote">Weighted absolute percentage error (WAPE) divides the sum of absolute errors in eight-month site totals by observed energy. Lower is better. The 2025 reconstruction uses 2022–24 history. The 2026 examples have already been inspected.</p>
 </section>
 <div class="validation-grid">
 <section class="card"><h2>All eligible sites</h2>
 ${table(
   ['Period', 'Sites', 'Calendar', 'Sunlight', 'Sun bias'],
   counts.map((r) => [
     `${r.year} ${r.market}`,
     r.sites,
     pct(r.calendar),
     pct(r.sunlight),
     pct(r.bias),
   ]),
 )}
 <p class="footnote">Positive bias means the sunlight model overestimated output. Aggregate error gives larger sites more weight.</p></section>
 <section class="card"><h2>Sites with local comparisons</h2>
 ${table(
   ['Period', 'Sites', 'Sunlight', 'Local', 'Temp.'],
   counts.map((r) => [
     `${r.year} ${r.market}`,
     r.peerSites,
     pct(r.peerSunlight),
     pct(r.peerLocal),
     pct(r.peerTemp),
   ]),
 )}
 <p class="footnote">All three tests use the same sites with at least five peers within 100 km. This subset can differ from the full cohort.</p></section>
 </div>
 <div class="row validation-controls"><h2>Explore the screen</h2>
 <label>Market<select id="validation-market">${options(
   [
     ['US', 'United States'],
     ['UK', 'United Kingdom'],
   ],
   'US',
 )}</select></label></div>
 <div class="validation-grid">
 <section class="card"><h2>How many sites qualify?</h2><p class="subtle">2026 initial signals / priority leads</p>
 <div id="thresholds"></div>
 <p class="footnote">The highlighted rule requires a 20% period gap and six months at least 15% short. Rows change the overall, local and temperature cutoffs together. Columns change the qualifying month count.</p></section>
 <section class="card"><div class="row"><h2>2025 error</h2><select id="dimension" aria-label="Break down error by">${options(
   [
     ['size', 'Capacity'],
     ['region', 'Region'],
     ['technology', 'Mounting'],
   ],
   'size',
 )}</select></div>
 <div id="groups"></div>
 <p class="footnote">Median is the middle absolute error relative to each site’s own estimate. Small samples can be unstable.</p></section></div>
 <div id="benchmark"></div>
 <p class="footnote">A reconstruction tests the estimates against reported output. Equipment faults, avoidable losses and calibrated probabilities require independent evidence.</p>`
  if (data.benchmark && !demo) {
    const rows = data.benchmark.rows
    const interval = rows.filter((r) => r.interval)
    const lower = rows.every((r) => r.sunlight < r.pooled)
    $('#benchmark').innerHTML = `<section class="card">
    <h2>Can other regions predict a site’s output?</h2>
    <p>${lower ? 'A site’s own sunlight history gave a lower error than the pooled model in every comparison.' : 'The models give different errors across periods.'} For each market, the ridge regression used three prior years of weather and site characteristics. It excluded the entire weather cell being tested.</p>
    ${table(
      ['Period', 'Sites', 'Cells', 'Calendar', 'Sunlight', 'Ridge', 'Ridge bias', 'Ridge median'],
      rows.map((r) => [
        `${r.year} ${r.market}`,
        r.sites,
        r.cells,
        pct(r.calendar),
        pct(r.sunlight),
        pct(r.pooled),
        pct(r.bias),
        pct(r.median),
      ]),
    )}
    <h3>How wide was the historical error range?</h3>
    <p class="footnote">For each 2026 cell, take the largest 2025 site error in each other cell and use the upper 90% rank of those errors. Apply that percentage either side of the sunlight estimate. A single outlier can widen the range considerably.</p>
    ${table(
      ['2026', 'Median half-width', 'Sites inside', 'All sites in cell inside'],
      interval.map((r) => [
        r.market,
        pct(r.interval.halfWidth),
        pct(r.interval.siteCoverage),
        pct(r.interval.cellCoverage),
      ]),
    )}
    <p class="footnote">These ranges describe a retrospective test. They cannot establish a site’s probability of failure. Run <code>python3 -B -m src.benchmark</code> to reproduce both tables.</p>
    </section>`
  }
  function populate() {
    const market = $('#validation-market').value
    const selected = data.thresholds.filter((r) => r.market === market)
    $('#thresholds').innerHTML = table(
      ['Gap', '4 months', '6 months', '8 months'],
      [15, 20, 25].map((cut) => [
        cut + '%',
        ...[4, 6, 8].map((n) => {
          const cell = selected.find((r) => r.months === n && r.period === cut)
          return `${cell.signals} / ${cell.priority}`
        }),
      ]),
    )
    const dim = $('#dimension').value
    const groups = data.breakdown
      .filter((r) => r.market === market && r.year === 2025 && r.dimension === dim)
      .sort((a, b) => b.sites - a.sites)
    $('#groups').innerHTML = table(
      ['Group', 'Sites', 'Calendar', 'Sunlight', 'Median'],
      groups.map((r) => [r.group, r.sites, pct(r.calendar), pct(r.sunlight), pct(r.median)]),
    )
  }
  if (data.research) renderStudy(data.research, data.prospective, review)
  $('#validation-market').onchange = populate
  $('#dimension').onchange = populate
  populate()
}
export { renderValidation }
