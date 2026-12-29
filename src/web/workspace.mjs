import { $, esc, request, demo } from './common.mjs'
import { renderValidation } from './validation.mjs'
import { renderStudy } from './study.mjs'
import { createInvestment } from './investment.mjs'
import { createQueue } from './queue.mjs'
import { createExplorer } from './explore.mjs'
function workspace({ featured, masked, setSite, maskChanged }) {
  const views = ['investigation', 'study', 'map', 'queue', 'validation', 'finance']
  let items = null,
    validation = null,
    logs = {},
    transition = 0
  const queue = createQueue(pick)
  const explorer = createExplorer(pick)
  let geo = null
  const refreshLog = async () => {
    logs = await request('/reviews.json')
    return logs
  }
  function numberFor(key) {
    const index = featured.findIndex((s) => s.key === key)
    return index >= 0
      ? 'ABC'[index]
      : String(1 + (items?.findIndex((s) => s.key === key) ?? 0)).padStart(4, '0')
  }
  const title = (s) => (masked() ? `Solar site ${numberFor(s.key)}` : s.name)
  const code = (s) => (masked() ? `${s.market} · Case ${numberFor(s.key)}` : s.key)
  const investment = createInvestment(pick, title)
  let pool = null
  function populate() {
    queue.render(
      items.map((s) => ({ ...s, label: title(s), id: code(s), region: masked() ? '' : s.region })),
      logs,
      masked(),
    )
  }
  function resetFeedback() {
    $('#feedback').hidden = true
    $('#feedback').replaceChildren()
  }
  function issue(message, retry) {
    $('#feedback').hidden = false
    $('#feedback').innerHTML = `${esc(message)} <button class="link">Try again</button>`
    $('#feedback button').onclick = retry
  }
  function reveal(view) {
    resetFeedback()
    $('#sample-banner').hidden = view === 'study'
    $('#real-banner').hidden = view !== 'study'
    $('.privacy').textContent = view === 'study' ? 'Real aggregates' : 'Fictional data'
    for (const name of views) {
      $('#' + name).hidden = name !== view
      const tab = $('#to-' + name)
      if (view === name) tab.setAttribute('aria-current', 'page')
      else tab.removeAttribute('aria-current')
    }
    window.scrollTo(0, 0)
  }
  async function visit(view, target = null) {
    const id = ++transition
    if (view === 'study') {
      if (!$('#study-year')) renderStudy(demo.study)
      reveal(view)
      return
    }
    if (view === 'investigation') {
      reveal(view)
      return
    }
    if (
      (!geo && view === 'map' && !masked()) ||
      (!items && view === 'queue') ||
      (!pool && view === 'finance') ||
      (!validation && view === 'validation')
    ) {
      $('#feedback').textContent = 'Loading local evidence…'
      $('#feedback').hidden = false
    }
    try {
      if (view === 'map') {
        if (!masked()) {
          const [catalog, places] = await Promise.all([
            items || request('/queue.json'),
            geo || request('/locations.json'),
          ])
          if (id !== transition) return
          items = catalog
          geo = places
        }
        reveal(view)
        if (masked()) explorer.clear()
        else explorer.render(items, geo, target)
        return
      }
      if (view === 'finance') {
        const [catalog, metrics] = await Promise.all([
          items || request('/queue.json'),
          validation || request('/metrics.json'),
        ])
        if (id !== transition) return
        items = catalog
        validation = metrics
        const priced = items.filter((s) => s.canPrice)
        if (!pool) {
          const details = []
          for (let i = 0; i < priced.length; i += 5) {
            details.push(
              ...(await Promise.all(
                priced
                  .slice(i, i + 5)
                  .map(
                    (s) =>
                      featured.find((d) => d.key === s.key) ||
                      request('/site/' + encodeURIComponent(s.key)),
                  ),
              )),
            )
            if (id !== transition) return
          }
          pool = details
        }
        investment.render(pool, metrics.context, target)
      } else if (view === 'queue') {
        const [catalog, summary] = await Promise.all([
          items || request('/queue.json'),
          request('/reviews.json'),
        ])
        if (id !== transition) return
        items = catalog
        logs = summary
        if (['priority', 'unresolved'].includes(target)) queue.filter(target)
        populate()
      } else {
        validation ??= await request('/metrics.json')
        if (id !== transition) return
        renderValidation(validation)
      }
      reveal(view)
    } catch (e) {
      if (id === transition)
        issue('Could not open this view. Check the local app.', () => visit(view, target))
    }
  }
  async function pick(key) {
    const id = ++transition
    try {
      const selected =
        featured.find((s) => s.key === key) ?? (await request('/site/' + encodeURIComponent(key)))
      if (id !== transition) return
      reveal('investigation')
      setSite(selected)
      $('#pick').focus({ preventScroll: true })
    } catch (e) {
      if (id === transition) issue('This record could not be loaded.', () => pick(key))
    }
  }
  function privacyChange() {
    if ($('dialog').open) $('dialog').close()
    $('#drawer').replaceChildren()
    maskChanged(location.hash === '#masked')
    if (pool) investment.render(pool, validation.context)
    if (items) populate()
    if (masked()) explorer.clear()
    if (!$('#map').hidden || location.hash === '#map') visit('map')
  }
  window.addEventListener('hashchange', () => {
    if (['#study', '#finance', '#validation'].includes(location.hash)) {
      const view = location.hash.slice(1)
      if ($('dialog').open) $('dialog').close()
      // following a link within the active page must not undo the privacy switch.
      if (masked() && !demo) history.replaceState(null, '', '#masked')
      return visit(view)
    }
    privacyChange()
  })
  $('#mask').onclick = () => {
    if (demo) {
      maskChanged(!masked())
      if (items) populate()
      return
    }
    history.replaceState(null, '', masked() ? location.pathname : '#masked')
    privacyChange()
  }
  for (const name of views) $('#to-' + name).onclick = () => visit(name)
  if (demo) {
    $('#start-study').onclick = () => visit('study')
    $('#back-example').onclick = () => visit('investigation')
    $('.privacy').textContent = 'Fictional data'
    $('#mask').hidden = true
  }
  return {
    title,
    code,
    pick,
    visit,
    refreshLog,
    log: (key) => logs[key],
    record: (r) => {
      logs[r.key] = { status: r.status, revision: r.revision, updated: r.updated }
    },
  }
}
export { workspace }
