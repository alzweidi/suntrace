import { $, esc, request, demo } from './common.mjs'
import { renderValidation } from './validation.mjs'
import { renderStudy } from './study.mjs'
import { createInvestment } from './investment.mjs'
import { createQueue } from './queue.mjs'
import { createExplorer } from './explore.mjs'
function workspace({ featured, setSite }) {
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
  const title = (site) => site.name
  const code = (site) => site.key
  const investment = createInvestment(pick, title)
  let pool = null
  function populate() {
    queue.render(items.map((s) => ({ ...s, label: title(s), id: code(s) })), logs)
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
  function linkedView() {
    const name = location.hash.slice(1)
    return views.includes(name) ? name : 'investigation'
  }
  function reveal(view) {
    resetFeedback()
    // update the address only once the view is ready. back and forward already have that address.
    if (view !== linkedView()) history.pushState(null, '', '#' + view)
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
      (!geo && view === 'map') ||
      (!items && view === 'queue') ||
      (!pool && view === 'finance') ||
      (!validation && view === 'validation')
    ) {
      $('#feedback').textContent = 'Loading local evidence…'
      $('#feedback').hidden = false
    }
    try {
      if (view === 'map') {
        const [catalog, places] = await Promise.all([
          items || request('/queue.json'),
          geo || request('/locations.json'),
        ])
        if (id !== transition) return
        items = catalog
        geo = places
        reveal(view)
        explorer.render(items, geo, target)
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
        pool ??= items.filter((s) => s.canPrice).map((s) => demo.sites[s.key])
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
  function followLink() {
    if ($('dialog').open) $('dialog').close()
    return visit(linkedView())
  }
  window.addEventListener('hashchange', followLink)
  for (const name of views) $('#to-' + name).onclick = () => visit(name)
  $('#start-study').onclick = () => visit('study')
  $('#back-example').onclick = () => visit('investigation')
  $('.privacy').textContent = 'Fictional data'
  return {
    title,
    code,
    pick,
    visit,
    followLink,
    refreshLog,
    log: (key) => logs[key],
    record: (r) => {
      logs[r.key] = { status: r.status, revision: r.revision, updated: r.updated }
    },
  }
}
export { workspace }
