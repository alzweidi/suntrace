const rad = Math.PI / 180
const R = 6371
// spherical albers equal-area projection centred on the contiguous us.
const a = 29.5 * rad,
  b = 45.5 * rad,
  n = (Math.sin(a) + Math.sin(b)) / 2
const c = Math.cos(a) ** 2 + 2 * n * Math.sin(a)
const rho = (lat) => (R * Math.sqrt(c - 2 * n * Math.sin(lat * rad))) / n
const origin = rho(38)
function project(market, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (market === 'UK')
    return { x: R * rad * (lon + 3.5) * Math.cos(54 * rad), y: R * rad * (54 - lat) }
  if (lon < -150) return { x: -1980 + (lon + 157.5) * 104, y: 1260 - (lat - 20.8) * 111 }
  const theta = n * (lon + 96) * rad
  const r = rho(lat)
  return { x: r * Math.sin(theta), y: r * Math.cos(theta) - origin }
}
// spherical destinations for the illustrative search radii. eligibility always
// comes from the full-precision comparison in the python model.
function circle(market, location, km) {
  const p = location.lat * rad,
    d = km / R
  return Array.from({ length: 121 }, (_, i) => {
    const bearing = (i * Math.PI) / 60
    const lat = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(bearing))
    const dl = Math.atan2(
      Math.sin(bearing) * Math.sin(d) * Math.cos(p),
      Math.cos(d) - Math.sin(p) * Math.sin(lat),
    )
    return project(market, lat / rad, location.lon + dl / rad)
  })
}
const extent = (pts) => ({
  left: Math.min(...pts.map((p) => p.x)),
  right: Math.max(...pts.map((p) => p.x)),
  top: Math.min(...pts.map((p) => p.y)),
  bottom: Math.max(...pts.map((p) => p.y)),
})
function hitTest(points, x, y, radius) {
  const d = (p) => (p.x - x) ** 2 + (p.y - y) ** 2
  return points.filter((p) => d(p) <= radius ** 2).sort((a, b) => d(a) - d(b))
}
function median(numbers) {
  const v = numbers.sort((a, b) => a - b)
  return (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2
}
// omit each of the original 100 km peers once. no replacements, no change
// to the frozen review screen or to the quantity used for pricing.
function peerSensitivity(site) {
  if (!site.total || site.peers.length < 6) return null
  const gaps = site.peers.map((_, omit) => {
    const peers = site.peers.filter((p, j) => j !== omit)
    const expected = site.months.reduce(
      (sum, m, i) => sum + m.expected * median(peers.map((p) => p.ratios[i])),
      0,
    )
    return expected > 0 ? (100 * (expected - site.total.observed)) / expected : null
  })
  if (!gaps.every(Number.isFinite)) return null
  return {
    gaps,
    low: Math.min(...gaps),
    high: Math.max(...gaps),
    above: gaps.filter((g) => g >= 20).length,
  }
}
export { project, circle, extent, hitTest, peerSensitivity }
