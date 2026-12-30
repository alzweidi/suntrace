const $ = (s) => document.querySelector(s)
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
const icon = (name, size = 17) =>
  `<svg width="${size}" height="${size}" class="icon" aria-hidden="true"><use href="#suntrace-icon-${name}"/></svg>`
const fmt = (v, d = 0) =>
  v == null
    ? 'Unavailable'
    : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (v) => (v == null ? 'Unavailable' : fmt(v, 2) + '%')
const flag = (market) => `<span class="flag ${market}" aria-hidden="true"></span>`
const reasonText = {
  below_5_mw: 'Below the 5 MW minimum',
  capacity_change: 'Capacity changed',
  missing_inventory: 'Missing inventory',
  mixed_or_storage: 'Mixed generation or storage',
  vintage_or_status: 'Operating history too short or uncertain',
  ambiguous_technology: 'Inconsistent or unknown mounting',
  verify_location: 'Provisional location',
  reporting_frequency: 'Monthly reporting unavailable',
  weather_missing: 'Missing sunlight',
  incomplete_observations: 'Incomplete readings',
  nonpositive_history: 'Zero or negative historical reading',
  certificate_coverage: 'Incomplete certificates',
  above_capacity: 'Capacity check failed',
  measurement_basis: 'Measurement basis changed',
}
const statusLabel = { open: 'Open', investigating: 'Investigating', closed: 'Closed' }
const getStatus = (s) => {
  if (s.reason !== 'included') return 'Excluded'
  if (s.flags?.includes('nonpositive')) return 'Held back'
  if (s.unresolved) return 'Peer result needed'
  if (s.signal && s.flags?.length) return 'Reporting review'
  return s.priority ? 'Priority review' : s.signal ? 'Initial signal' : 'Below threshold'
}
const demo = globalThis.suntraceDemo
const scratch = new Map()
async function request(path, body) {
  if (!demo) throw new Error('Open the complete offline file, Suntrace.html.')
  if (!body) {
    if (path === '/report.json') return demo.report
    if (path === '/locations.json') return demo.locations
    if (path === '/queue.json') return demo.queue
    if (path === '/metrics.json') return demo.metrics
    if (path === '/reviews.json')
      return Object.fromEntries([...scratch].map(([key, list]) => [key, list[0]]))
  }
  const match = /^\/(site|reviews)\/([^/]+)$/.exec(path)
  if (!match || !Object.hasOwn(demo.sites, match[2])) throw new Error('Unknown demo record.')
  const [, resource, key] = match
  if (resource === 'site') {
    if (body) throw new Error('The example data are read-only.')
    return demo.sites[key]
  }
  const history = scratch.get(key) || []
  if (!body) return history
  const event = { ...body, key, revision: history.length + 1, updated: new Date().toISOString() }
  scratch.set(key, [event, ...history])
  return event
}
function options(values, active) {
  return values
    .map(
      ([v, name]) =>
        `<option value="${esc(v)}" ${active === v ? 'selected' : ''}>${esc(name)}</option>`,
    )
    .join('')
}
function downloadCSV(fileName, rows) {
  const field = (v) => {
    if (v == null) return ''
    const text = typeof v === 'string' && /^[=+@-]/.test(v) ? `'${v}` : String(v)
    return `"${text.replaceAll('"', '""')}"`
  }
  const content = rows.map((row) => row.map(field).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export {
  $,
  esc,
  icon,
  fmt,
  pct,
  flag,
  reasonText,
  statusLabel,
  getStatus,
  demo,
  request,
  options,
  downloadCSV,
}
