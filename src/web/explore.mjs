import {
  $,
  flag,
  esc,
  fmt,
  pct,
  icon,
  demo,
  request,
  options,
  reasonText,
  getStatus,
} from './common.mjs'
import { order } from './queue.mjs'
import { atlas, colours } from './mapbase.mjs'
import { project, peerSensitivity } from './geography.mjs'
import { boundaries } from './boundaries.mjs'
const category = (s) =>
  s.reason !== 'included'
    ? 'excluded'
    : s.flags.includes('nonpositive')
      ? 'held'
      : s.priority
        ? 'priority'
        : s.signal
          ? 'signal'
          : 'eligible'
const pretty = {
  priority: 'Priority',
  signal: 'Other signal',
  held: 'Held back',
  eligible: 'Below threshold',
  excluded: 'Excluded',
  peer: 'Peer',
  subject: 'Selected site',
}
const dot = (type) => `<i class="map-dot" style="--pin:${colours[type]}"></i>`
const legend = (types) => types.map((t) => `<span>${dot(t)}${pretty[t]}</span>`).join('')
const amount = (n) => `${fmt(n)} site${n === 1 ? '' : 's'}`
const reason = (p) =>
  ({
    postcode:
      'Approximate postcode location. The installation can be some distance from this point.',
    repd_reviewed: 'Manually reviewed planning match. The plant boundary remains unverified.',
    EIA_plant: 'Approximate EIA plant location. The point may represent several generators.',
    fictional: 'Invented location for the portfolio demonstration.',
    repd_provisional: 'Pin withheld. This proposed planning match still needs review.',
    region_conflict:
      'Pin withheld. The supplied postcode falls outside the recorded nation. Verify the station address before using its distance.',
  })[p.basis] || 'Pin withheld. The source could not establish a consistent location.'
const label = (s, regions) => regions.get(s.region) || s.region
const screens = [
  ['', 'All outcomes'],
  ['priority', 'Priority review'],
  ['signal', 'All initial signals'],
  ['eligible', 'All eligible sites'],
  ['held', 'Held back'],
  ['sparse', 'Under 5 peers'],
  ['excluded', 'Excluded'],
]
const sorts = [
  ['rank', 'Review priority'],
  ['gap', 'Largest gap'],
  ['pct', 'Shortfall %'],
  ['capacity', 'Capacity'],
  ['name', 'Name A–Z'],
]
const batch = 30

function createExplorer(pick) {
  const area = $('#map')
  let saved = null
  let map,
    geo,
    rows,
    market = 'US',
    index,
    regions,
    candidates,
    cluster,
    selected,
    peers,
    page,
    onlyMissing,
    view,
    epoch = 0
  const query = (id) => $('#map-' + id)
  const country = () => rows.filter((r) => r.market === market)
  function clear() {
    epoch++
    saved = null
    map?.destroy()
    map = geo = rows = index = selected = candidates = cluster = peers = view = null
    market = 'US'
    if (area.hidden) return area.replaceChildren()
    area.innerHTML = `<div class="section-heading"><div><h1>Site map</h1><p>Locations can identify a project. Choose Show names to open this view privately.</p></div></div>`
  }
  function render(items, locations, target) {
    if (!map) {
      geo = locations
      rows = items.map((s) => {
        const point = locations.points[s.key]
        const pos = project(s.market, point.lat, point.lon)
        return { ...s, label: s.name, id: s.key, type: category(s), point, pos }
      })
      index = new Map(rows.map((s) => [s.key, s]))
      area.innerHTML = `<div class="section-heading map-heading">
   <div><h1>Site map</h1><p id="map-total"></p></div>
   <div class="market-switch" role="group" aria-label="Map country">
   <button id="map-US">${flag('US')}United States</button>
   <button id="map-UK">${flag('UK')}United Kingdom</button></div></div>
   <section class="card atlas" aria-label="Browse solar sites">
   <div class="map-tools">
   <label class="search-box">${icon('search', 18)}<input type="search" id="map-search" aria-label="Search by site, region or ID" placeholder="Search by site, region or ID" autocomplete="off"></label>
   <select id="map-region" aria-label="Region"></select>
   <select id="map-screen" aria-label="Screening outcome">${options(screens, '')}</select>
   <button class="link" id="map-reset" aria-label="Reset map and filters">${icon('rotate-ccw', 15)}Reset</button></div>
   <div class="map-layout">
   <div class="map-left">
   <div class="map-chart"><canvas tabindex="0" id="map-canvas" role="img" aria-label="Site locations. Pan with arrow keys, zoom with plus and minus, reset with Home. All records also appear in the list."></canvas>
   <div class="map-controls"><button id="map-plus" aria-label="Zoom in" title="Zoom in">${icon('plus', 18)}</button><button id="map-minus" aria-label="Zoom out" title="Zoom out">${icon('minus', 18)}</button><button id="map-home" title="Fit selection" aria-label="Fit selection">${icon('maximize-2', 16)}</button></div>
   <div class="map-tip" hidden></div>
   <span class="map-credit">Natural Earth</span>
   <div class="map-message" hidden></div>
   </div>
   <div class="map-legend"></div>
   </div>
   <div class="map-panel" id="map-results" aria-label="Site results" role="region"></div></div>
   </section>
   <div class="map-summary"><span></span><button id="map-withheld" class="link"></button></div>
   <div id="map-analysis"></div>`
      map = atlas(area, {
        choose,
        onMove(keys) {
          view = new Set(keys)
          if (query('visible')?.checked && !selected && !cluster) list(true)
        },
        tooltip: (s, n) =>
          `<b>${esc(s.label)}</b><small>${esc(s.key)} · ${s.pct == null ? 'Excluded' : pct(s.pct) + ' gap'}</small>${n > 1 ? `<small>${n} sites here · Select to compare</small>` : ''}`,
      })
      query('US').onclick = () => switchMarket('US')
      query('UK').onclick = () => switchMarket('UK')
      query('search').oninput = filter
      query('region').onchange = filter
      query('screen').onchange = filter
      query('reset').onclick = () => switchMarket(market)
      query('withheld').onclick = () => {
        const show = !onlyMissing
        switchMarket(market)
        onlyMissing = show
        filter()
        if (show) bringResults()
      }
      query('results').onclick = act
      query('results').onpointerover = (e) =>
        map.highlight(e.target.closest('[data-marker]')?.dataset.marker || '')
      query('results').onpointerleave = () => map.highlight('')
      query('results').onfocusin = query('results').onpointerover
      query('results').onfocusout = () => map.highlight('')
      query('analysis').onclick = async (e) => {
        const group = e.target.closest('[data-sparse]')?.dataset.sparse
        if (group) {
          switchMarket(group)
          query('screen').value = 'sparse'
          filter()
          area.scrollIntoView()
          return
        }
        const key = e.target.closest('[data-trial]')?.dataset.trial
        if (!key) return
        switchMarket(index.get(key).market)
        preview(index.get(key))
        area.scrollIntoView()
        await compare()
      }
      analysis()
      if (!target) switchMarket(market)
    }
    if (target) {
      switchMarket(target.market)
      preview(index.get(target.key))
    }
  }
  function switchMarket(value) {
    market = value
    const group = country()
    for (const id of ['US', 'UK']) query(id).setAttribute('aria-pressed', id === market)
    query('total').textContent =
      `${amount(group.length)} · ${fmt(group.filter((s) => s.reason === 'included').length)} eligible · ${group.filter((s) => s.priority).length} priority`
    regions = new Map(boundaries[market].map((r) => [r.id, r.name]))
    const present = [...new Set(group.map((s) => s.region))]
      .map((r) => [r, regions.get(r) || r])
      .sort((a, b) => a[1].localeCompare(b[1]))
    query('region').innerHTML = options(
      [['', market === 'US' ? 'All states' : 'All nations'], ...present],
      '',
    )
    query('screen').value = ''
    query('search').value = ''
    onlyMissing = false
    const miss = group.filter((s) => !s.pos).length
    $('.map-summary span').textContent = demo
      ? 'All sites, figures and locations are fictional.'
      : `${fmt(group.length - miss)} approximate pins · ${market === 'US' ? 'EIA plant coordinates' : 'Postcodes and reviewed planning matches'} · Rounded to 0.01°`
    query('withheld').hidden = !miss
    query('withheld').textContent = `${miss} pins withheld`
    filter()
  }
  function filter() {
    const term = query('search').value.trim().toLowerCase()
    const place = query('region').value
    const field = query('screen').value
    query('withheld').setAttribute('aria-pressed', onlyMissing)
    candidates = country().filter(
      (s) =>
        (!onlyMissing || !s.pos) &&
        (!place || s.region === place) &&
        (!term ||
          [s.name, s.key, s.region, label(s, regions)].join(' ').toLowerCase().includes(term)) &&
        (!field ||
          (field === 'sparse'
            ? s.reason === 'included' && s.peerCount < 5
            : field === 'eligible'
              ? s.reason === 'included'
              : field === 'signal'
                ? s.signal
                : s.type === field)),
    )
    browse()
  }
  function draw() {
    const selectedPeers = peers?.map((p) => ({ ...index.get(p.key), type: 'peer' }))
    const shown = selectedPeers
      ? [...selectedPeers, { ...selected, type: 'subject' }]
      : selected && !candidates.includes(selected)
        ? [...candidates, selected]
        : candidates
    const fit = demo || !!query('search').value.trim() || !!query('screen').value
    map.set({
      country: market,
      sites: shown,
      selected,
      filter: query('region').value,
      ranges: !!peers,
      fitPoints: fit,
    })
    $('.map-legend').innerHTML = peers
      ? `${legend(['subject', 'peer'])}<span><i class="radius"></i>75 km</span><span><i class="radius outer"></i>100 km</span>`
      : legend(['priority', 'signal', 'held', 'eligible', 'excluded'])
    const note = $('.map-message')
    note.hidden = selected ? !!selected.pos : shown.some((p) => p.pos)
    note.textContent = shown.length
      ? 'Location withheld · Check the evidence in the list'
      : 'No sites match these filters'
  }
  function remember() {
    if (saved || !query('sort')) return
    saved = {
      page,
      scroll: $('.map-list').scrollTop,
      sort: query('sort').value,
      visible: query('visible').checked,
      camera: map.camera(),
    }
  }
  function browse(restore = false) {
    epoch++
    selected = peers = cluster = null
    const back = restore ? saved : null
    saved = null
    const sort = back?.sort || query('sort')?.value || 'rank'
    query('results').innerHTML = `<div class="map-list-heading"><b id="map-count" role="status"></b>
   <select id="map-sort" aria-label="Sort sites">${options(sorts, sort)}</select></div>
   <div class="map-subhead"><label><input type="checkbox" id="map-visible">Only sites in view</label><span>Est. gap</span></div>
   <div class="map-list"></div><div class="map-pages"></div>`
    query('sort').onchange = () => list(true)
    query('visible').onchange = () => list(true)
    draw()
    if (back) {
      map.restore(back.camera)
      query('visible').checked = back.visible
      page = back.page
      list()
      $('.map-list').scrollTop = back.scroll
      query('sort').focus({ preventScroll: true })
    } else list(true)
  }
  function list(reset = false) {
    if (reset) page = 0
    const inView = query('visible')?.checked
    const filtered =
      cluster ||
      candidates
        .filter((s) => !inView || view.has(s.key))
        .sort((a, b) => order(a, b, query('sort').value))
    const pages = Math.ceil(filtered.length / batch)
    page = Math.max(0, Math.min(page, pages - 1))
    const slice = filtered.slice(page * batch, page * batch + batch)
    query('count').textContent = amount(filtered.length)
    const box = $('.map-list')
    box.innerHTML =
      slice
        .map(
          (s) => `<div class="map-row" data-marker="${esc(s.key)}">
   <button data-preview="${esc(s.key)}">${dot(s.type)}<span class="map-name"><strong>${esc(s.name)}</strong>
   <small>${esc(s.key)} · ${esc(s.region)}${s.pos ? '' : ' · Pin withheld'}</small></span>
   <span class="row-gap" title="${esc(getStatus(s))}">${s.pct == null ? '—' : pct(s.pct)}</span></button>
   <button data-investigate="${esc(s.key)}" title="Open investigation" aria-label="Investigate ${esc(s.name)}">${icon('chevron-right', 16)}</button></div>`,
        )
        .join('') ||
      `<p class="map-empty">No sites in this selection. <button class="link" data-reset>Clear filters</button></p>`
    box.scrollTop = 0
    $('.map-pages').innerHTML =
      pages < 2
        ? ''
        : `<span>${fmt(page * batch + 1)}–${fmt(page * batch + slice.length)} of ${fmt(filtered.length)}</span>
   <button aria-label="Previous sites" data-step="-1" ${page === 0 ? 'disabled' : ''}>${icon('chevron-left', 16)}</button>
   <button aria-label="Next sites" data-step="1" ${page + 1 === pages ? 'disabled' : ''}>${icon('chevron-right', 16)}</button>`
  }
  function bringResults() {
    if (matchMedia('(max-width: 935px)').matches)
      query('results').scrollIntoView({ block: 'nearest' })
  }
  function choose(near) {
    remember()
    if (near.length === 1) {
      const s = index.get(near[0].key)
      if (selected?.key !== s.key) preview(s)
    } else {
      epoch++
      cluster = near.map((s) => index.get(s.key))
      query('results').innerHTML =
        `<div class="map-list-heading"><button class="link" id="map-back">${icon('arrow-left', 15)}All results</button><b id="map-count"></b></div><div class="map-subhead">Nearby markers · Closest first</div><div class="map-list"></div><div class="map-pages"></div>`
      list(true)
    }
    bringResults()
  }
  function act(e) {
    const button = e.target.closest('button')
    if (!button) return
    const d = button.dataset
    if (d.investigate) pick(d.investigate)
    if (d.preview) preview(index.get(d.preview))
    if (d.step) {
      page += Number(d.step)
      list()
      $('.map-row button')?.focus({ preventScroll: true })
    }
    if (d.reset !== undefined) switchMarket(market)
    if (button.id === 'map-open') pick(selected.key)
    if (button.id === 'map-back') browse(true)
    if (button.id === 'map-peers') peers ? preview(selected) : compare()
  }
  function preview(s) {
    remember()
    epoch++
    selected = s
    cluster = peers = null
    const included = s.reason === 'included'
    const gap =
      s.gap == null
        ? ''
        : `<div class="map-values"><div><small>Est. gap</small><b>${pct(s.pct)}</b></div>
   <div><small>Energy gap</small><b>${fmt(s.gap)} MWh</b></div></div>`
    query('results').innerHTML = `<div id="map-detail" class="map-inspector">
  <button class="link" id="map-back">${icon('arrow-left', 16)}Results</button>
  <div class="map-identity"><span>${dot(s.type)}${esc(getStatus(s))}</span>
  <h2>${esc(s.name)}</h2><small>${esc(s.key)} · ${esc(label(s, regions))}${s.capacity == null ? '' : ' · ' + fmt(s.capacity, 2) + ' MW'}</small></div>
  <div class="map-actions"><button class="primary" id="map-open">Investigate${icon('arrow-right', 16)}</button>
  ${s.pos && s.peerCount ? `<button class="btn" id="map-peers">${icon('network', 16)}${s.peerCount} peers</button>` : ''}</div>
  <div id="map-evidence">${gap}
   <p>${
     included
       ? s.flags.includes('nonpositive')
         ? 'Nonpositive readings block a value scenario. Verify reporting before drawing conclusions.'
         : 'January–August 2026. The estimated gap alone cannot establish a fault or financial loss.'
       : esc(reasonText[s.reason] || s.reason)
   }</p>
   <div class="map-source"><strong>${icon('map-pin', 15)}Location evidence</strong>
   <p>${esc(reason(s.point))}${s.point.near_boundary ? ' Near a coastline or border. Check against the original register.' : ''}</p></div>
  </div></div>`
    draw()
    query('back').focus({ preventScroll: true })
  }
  async function compare() {
    const id = ++epoch
    const button = query('peers')
    if (!button) return
    button.disabled = true
    try {
      const site = await request('/site/' + encodeURIComponent(selected.key))
      if (epoch !== id) return
      const trial = peerSensitivity(site)
      const meta = geo.stability?.[selected.key]
      const skipped = site.peers.filter((p) => !index.get(p.key).pos).length
      peers = site.peers
      button.innerHTML = `${icon('map-pin', 16)}Site only`
      const count = peers.length
      query('evidence').innerHTML = `<div id="map-stability">
    <strong>Remove one peer at a time</strong>
    ${
      trial
        ? `<p><b>${trial.above} of ${count}</b> runs clear the 20% threshold. The adjusted gap ranges from <b>${pct(trial.low)} to ${pct(trial.high)}</b>.</p>`
        : '<p>Each 20% test needs at least five remaining peers and a positive estimate. Too little support for a range.</p>'
    }
    <p>${selected.localPct == null ? 'Full group · Fewer than five peers or no positive estimate.' : 'Full group · ' + pct(selected.localPct) + ' gap.'} ${meta ? `${meta.sharedCell} of ${count} share this weather cell.` : ''}</p>
   </div>
   <div class="map-peer-title">Peer omitted · No replacement <span>New gap</span></div>
   ${peers
     .map(
       (p, i) => `<button data-preview="${esc(p.key)}" data-marker="${esc(p.key)}" class="map-peer">
    <span>${esc(p.key)} · ${fmt(p.km, 1)} km</span><b>${trial ? pct(trial.gaps[i]) : '—'}</b></button>`,
     )
     .join('')}
   <p>${skipped ? `${skipped} pins withheld. ` : ''}Distances use original coordinates. Pins use approximate positions. ${peers.every((p) => p.km <= 75) ? 'Both radii use the same neighbours.' : ''} This test leaves the review decision unchanged.</p>`
      draw()
    } catch {
      if (epoch === id)
        query('evidence').textContent =
          'Could not load the comparison. Retry using the peers button.'
    } finally {
      button.disabled = false
    }
  }
  function analysis() {
    const a = geo.audit,
      tests = Object.entries(geo.stability || {})
    if (demo) {
      query('analysis').innerHTML = `<section class="card map-research">
    <div><h2>Could one neighbour explain the gap?</h2>
    <p>Remove each of the seven US peers in turn and recalculate the monthly medians. Does the gap fall below 20% in any run?</p>
    <button class="link" data-trial="${esc(demo.report.sites[0].key)}">Run the comparison ${icon('arrow-right', 16)}</button></div>
    <div><h2>Which sites count as local?</h2>
    <p>US peers must share a balancing authority and mounting type. In the UK, Heather Lane is within 100 km of Willow Reach but in England. Inspect the Welsh group, then choose Site only and search for UK-DEMO-09 to find the excluded neighbour.</p>
    <button class="link" data-trial="${esc(demo.report.sites[1].key)}">Inspect the Welsh group ${icon('arrow-right', 16)}</button></div>
    </section>`
      return
    }
    if (!a || !tests.length) return
    const fragile = tests.filter(([, r]) => r.above < r.tests)
    const n = tests.filter(([, r]) => r.tests > 0 && r.above === r.tests).length
    const total = tests.reduce((sum, [, r]) => sum + r.tests, 0)
    const identical = tests.filter(([, r]) => r.sameRadius).length
    const min = Math.min(15, ...tests.map(([, r]) => r.low)),
      max = Math.max(25, ...tests.map(([, r]) => r.high)) + 2
    const offset = (v) => ((v - min) * 100) / (max - min)
    const stable = a.added.length === 0 && a.removed.length === 0
    const coverage = ['US', 'UK']
      .map((country) => {
        const cohort = rows.filter((r) => r.market === country && r.reason === 'included')
        const missing = cohort.filter((r) => r.peerCount < 5).length
        return `<button class="link" data-sparse="${country}">${country} · ${missing} of ${cohort.length} (${fmt((100 * missing) / cohort.length, 1)}%) ${icon('arrow-right', 15)}</button>`
      })
      .join('')
    query('analysis').innerHTML = `<section class="card map-research"><div>
   <h2>Does one neighbour change the result?</h2>
   <p>Across both markets, ${n} of ${tests.length} priority sites stayed at or above a 20% peer-adjusted gap every time we removed a neighbour. We ran ${total} comparisons using the original 100 km groups, without replacements.</p>
   ${fragile.map(([k, r]) => `<button class="link" data-trial="${esc(k)}">Explore ${r.tests - r.above} below-threshold runs ${icon('arrow-right', 16)}</button>`).join('')}
   </div><div><h2>Can the location be trusted?</h2>
   <p>${a.conflicts} postcode locations conflict with their recorded nation. Removing them as possible peers changed ${a.changedPeers} groups. ${stable ? `The same ${a.priorityAfter} sites kept priority.` : `Priority changed from ${a.priorityBefore} to ${a.priorityAfter}.`}</p>
   <details><summary>Location checks and limits</summary>
   <p>We checked the original positions against simplified state and national boundaries. Points just outside a border or coastline stay visible with a warning within 5 km in the UK or 15 km in the US. ${a.near} carry a warning. Provisional planning matches have no pin.</p><p>With disputed neighbours removed and replacements allowed, the number of sites with five peers within 75 km went from ${a.tightSitesBefore} to ${a.tightSitesAfter}. Within 100 km it went from ${a.peerSitesBefore} to ${a.peerSitesAfter}. The original screen stays fixed.</p></details>
   </div>
   <div class="map-coverage"><h2>Who lacks a local comparison?</h2>
   <p>Priority requires five comparable neighbours at both distances. Even at 100 km, many more US sites lack five peers. That limits who can reach the shortlist. Comparing priority counts alone would give a misleading picture of performance.</p>
   <div>${coverage}</div></div>
   <details class="map-ranges"><summary>Compare all ${tests.length} priority sites</summary>
   <p>Select a row to see the neighbours behind it. The line spans the lowest and highest gap after one omission. The vertical mark shows 20%. ${identical} sites use identical groups at 75 and 100 km. Shared weather cells and dispatch constraints can make sites move together.</p>
   ${tests
     .sort((a, b) => a[1].low - b[1].low)
     .map(
       ([key, r]) => `<button data-trial="${esc(key)}">
   <span>${esc(key)}</span><span class="range-bar" style="--lo:${offset(r.low)}%;--hi:${offset(r.high)}%;--cut:${offset(20)}%"></span>
   <span>${pct(r.low)} – ${pct(r.high)}</span><b>${r.above}/${r.tests}</b>${icon('chevron-right', 15)}</button>`,
     )
     .join('')}
   </details>
   </section>`
  }
  return { render, clear }
}
export { createExplorer }
