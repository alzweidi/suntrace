import {
  $,
  icon,
  options,
  esc,
  fmt,
  pct,
  flag,
  reasonText,
  statusLabel,
  getStatus,
} from './common.mjs'
const defaults = () => ({
  search: '',
  condition: 'all',
  market: 'all',
  status: 'active',
  age: 'all',
  quality: 'all',
  sort: 'rank',
  page: 0,
})
const limit = 25
const columns = [
  ['rank', 'Review priority'],
  ['gap', 'Energy gap · MWh'],
  ['pct', 'Shortfall · %'],
  ['capacity', 'Capacity · MW'],
  ['name', 'Site name A–Z'],
]
const statusOptions = [
  ['active', 'Active reviews'],
  ['all', 'All statuses'],
  ['new', 'Unreviewed'],
  ['investigating', 'Investigating'],
  ['open', 'Reopened / open'],
  ['closed', 'Closed'],
]
const ageOptions = [
  ['all', 'Any age'],
  ['young', 'Under 5 years'],
  ['middle', '5–9 years'],
  ['older', '10+ years'],
  ['unknown', 'Age unknown'],
]
const coverageOptions = [
  ['all', 'All coverage'],
  ['missing', 'Missing energy readings'],
  ['zero', 'Zero readings'],
  ['sparse', 'Fewer than 5 peers'],
  ['location', 'Provisional location'],
  ['ro', 'RO check failed'],
]
const includes = (s, scope) =>
  ({
    all: true,
    priority: s.priority,
    unresolved: s.unresolved,
    signal: s.signal,
    eligible: s.reason === 'included',
    excluded: s.reason !== 'included',
    held: s.flags.includes('nonpositive'),
    value: s.canPrice,
  })[scope]
const rank = (s) =>
  s.priority
    ? 0
    : s.signal
      ? 1
      : s.flags.includes('nonpositive')
        ? 2
        : s.reason === 'included'
          ? 3
          : 4
const central = (s) => (s.canPrice ? Math.max(0, s.gap) * s.centralRate : null)
function match(s, f, state, term) {
  return (
    (!term || [s.label, s.id, s.region, s.market].join(' ').toLowerCase().includes(term)) &&
    includes(s, f.condition) &&
    (f.market === 'all' || f.market === s.market) &&
    (f.status === 'all' || (f.status === 'active' ? state !== 'closed' : state === f.status)) &&
    (f.age === 'all' ||
      (s.age == null ? 'unknown' : s.age < 5 ? 'young' : s.age < 10 ? 'middle' : 'older') ===
        f.age) &&
    (f.quality === 'all' ||
      {
        missing: s.missing > 0,
        zero: s.zeros > 0,
        sparse: s.reason === 'included' && s.peerCount < 5,
        location: s.reason === 'verify_location' || s.locationBasis === 'repd_provisional',
        ro: s.flags.some((v) => ['incomplete_ro', 'disagreement'].includes(v)),
      }[f.quality])
  )
}
function order(a, b, k) {
  if (k === 'rank') return rank(a) - rank(b) || order(a, b, 'gap')
  if (k === 'name') return a.label.localeCompare(b.label, undefined, { numeric: true })
  const x = k === 'value' ? central(a) : a[k],
    y = k === 'value' ? central(b) : b[k]
  return (x == null) - (y == null) || (y ?? 0) - (x ?? 0) || a.id.localeCompare(b.id)
}
function createQueue(selectSite) {
  let rows = [],
    reviews = {},
    expanded = false,
    masked = false
  let f = defaults()
  const area = $('#queue')
  function render(entries, logs, hidden) {
    if (masked !== hidden) f.search = ''
    masked = hidden
    rows = entries
    reviews = logs
    const num = (condition) => fmt(rows.filter((r) => includes(r, condition)).length)
    const select = (id, label, opts) =>
      `<label>${label}<select id="${id}">${options(opts, f[id])}</select></label>`
    area.innerHTML = `<div class="section-heading"><div><h1>Review queue</h1>
   <p>${num('eligible')} eligible sites · ${num('signal')} initial signals · ${num('priority')} priority leads</p></div>
   <span class="date">${icon('calendar-days', 16)}Jan – Aug 2026</span></div>
   <div class="card desk">
   <div class="list-tools">
   <label class="search-box">${icon('search', 18)}<input type="search" id="search" aria-label="Search sites" placeholder="${masked ? 'Search case or country' : 'Search site, region or ID'}" value="${esc(f.search)}" autocomplete="off"></label>
   ${select('market', 'Market', [
     ['all', 'US & UK'],
     ['US', 'United States'],
     ['UK', 'United Kingdom'],
   ])}
   ${select('condition', 'Screen', [
     ['all', 'All sites'],
     ['priority', 'Priority'],
     ['unresolved', 'Peer result needed'],
     ['signal', 'Initial signals'],
     ['eligible', 'Eligible'],
     ['held', 'Nonpositive output'],
     ['value', 'Priced scenarios'],
     ['excluded', 'Excluded'],
   ])}
   <button id="filters" class="btn" aria-expanded="${expanded}" aria-controls="advanced">${icon('sliders-horizontal', 16)}Filters</button>
   </div>
   <div id="advanced" ${expanded ? '' : 'hidden'}>
   ${select('status', 'Review status', statusOptions)}${select('quality', 'Data checks', coverageOptions)}${select('age', 'Operating age', ageOptions)}
   </div>
   <div class="list-info">
    <div><span id="results-note" role="status"></span> <button id="clear-filters" class="link">Reset</button></div>
    <label>Sort by <select id="sort"></select></label>
   </div>
   <div id="results"></div></div>
   <p class="footnote">The active list omits closed reviews. Counts above include the full snapshot. A negative gap means output exceeded the estimate. Operating age uses the latest US generator start or UK commissioning year.</p>`
    const redraw = () => {
      if (f.market === 'all' && f.sort === 'value') f.sort = 'rank'
      $('#sort').innerHTML = options(
        [
          ...columns,
          ...(f.market === 'all'
            ? []
            : [['value', `Gross scenario · ${f.market === 'US' ? 'USD' : 'GBP'}`]]),
        ],
        f.sort,
      )
      const term = f.search.trim().toLowerCase()
      const found = rows
        .filter((s) => match(s, f, reviews[s.key]?.status || 'new', term))
        .sort((a, b) => order(a, b, f.sort))
      const pages = Math.max(1, Math.ceil(found.length / limit))
      f.page = Math.min(f.page, pages - 1)
      const start = f.page * limit
      const visible = found.slice(start, start + limit)
      $('#results-note').textContent = found.length
        ? `${fmt(start + 1)}–${fmt(start + visible.length)} of ${fmt(found.length)} sites`
        : 'No results'
      const more = ['status', 'age', 'quality'].filter((k) => f[k] !== defaults()[k]).length
      $('#filters').innerHTML =
        icon('sliders-horizontal', 16) + 'Filters' + (more ? ` (${more})` : '')
      const price = f.sort === 'value'
      $('#results').classList.toggle('priced', price)
      $('#results').innerHTML = found.length
        ? `
       ${price && found.some((s) => s.canPrice) ? `<p class="footnote">Hypothetical gross at ${(f.market === 'US' ? '$' : '£') + rows.find((s) => s.market === f.market && s.canPrice)?.centralRate}/MWh and 100% recovery. No confirmed losses.</p>` : ''}
       <div class="queue-head" aria-hidden="true"><span>Site</span><span>MW</span><span>Gap · MWh</span><span>Shortfall</span><span>${price ? 'Gross scenario' : 'After peers'}</span><span>Decision</span><span></span></div>
       ${visible
         .map((s, i) => {
           const log = reviews[s.key],
             state = getStatus(s),
             included = s.reason === 'included'
           const detail = !included
             ? reasonText[s.reason]
             : log
               ? statusLabel[log.status]
               : s.peerCount < 5
                 ? 'Limited peers'
                 : `${s.count} of 8 months low`
           const priceText = s.canPrice
             ? `${s.market === 'US' ? '$' : '£'}${fmt(central(s))}`
             : 'Withheld'
           return `<button class="queue-row" data-key="${esc(masked ? s.id : s.key)}" data-index="${i}">
           <span class="site-col">${flag(s.market)}<span><strong>${esc(s.label)}</strong><small>${esc(s.id)}${s.region ? ` · ${esc(s.region)}` : ''}</small></span></span>
           <span class="mw-col"><span class="sr-only">MW </span>${s.capacity == null ? 'N/A' : fmt(s.capacity, 1)}</span>
           <span class="gap-col"><span class="sr-only">Energy gap </span>${included ? fmt(s.gap) : 'N/A'}<small>MWh</small></span>
           <span class="pct-col ${s.signal ? 'signal' : ''}"><span class="sr-only">Shortfall </span>${included ? pct(s.pct) : 'N/A'}</span>
           <span class="peer-col"><span class="sr-only">${price ? 'Gross' : 'Peer-adjusted'} </span>${price ? priceText : s.localPct == null ? 'N/A' : pct(s.localPct)}</span>
           <span class="outcome"><strong class="${s.priority ? 'priority' : !included ? 'excluded' : ''}">${state}</strong><small>${esc(detail)}</small></span>
           ${icon('chevron-right', 16)}
         </button>`
         })
         .join('')}
       ${pages > 1 ? `<div class="pager"><button class="btn" id="prev" ${f.page === 0 ? 'disabled' : ''}>${icon('chevron-left', 15)}Previous</button>Page ${f.page + 1} of ${pages}<button class="btn" id="next" ${f.page === pages - 1 ? 'disabled' : ''}>Next${icon('chevron-right', 15)}</button></div>` : ''}`
        : `<div class="empty-results"><h2>No matching sites</h2><p>Try a different name or include closed reviews.</p><button class="btn" id="clear-results">Reset filters</button></div>`
      $('#results').onclick = (e) => {
        const row = e.target.closest('[data-index]')
        if (row) selectSite(visible[+row.dataset.index].key)
        if (e.target.closest('#clear-results')) reset()
        const page = e.target.closest('#prev,#next')
        if (page) {
          f.page += page.id === 'prev' ? -1 : 1
          redraw()
          $('.queue-row')?.focus()
          area.scrollIntoView()
        }
      }
    }
    const reset = () => {
      f = defaults()
      render(rows, reviews, masked)
      $('#search').focus({ preventScroll: true })
    }
    $('#clear-filters').onclick = reset
    $('#filters').onclick = () => {
      expanded = !expanded
      $('#filters').setAttribute('aria-expanded', expanded)
      $('#advanced').hidden = !expanded
    }
    area.oninput = (e) => {
      if (!Object.hasOwn(f, e.target.id)) return
      f[e.target.id] = e.target.value
      f.page = 0
      redraw()
    }
    redraw()
  }
  return {
    render,
    filter(condition) {
      f = { ...defaults(), status: 'all', condition }
      expanded = true
    },
  }
}
export { createQueue, match, order }
