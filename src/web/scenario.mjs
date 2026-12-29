// only a qualifying site's own currency may enter its scenario.
// offset above-expected months before pricing a flat-rate period.
export function scenario(site, mode, custom, share) {
  const { pricing, months, total } = site
  if (!pricing || !total?.canPrice) return null
  if (pricing.currency !== { US: 'USD', UK: 'GBP' }[site.market]) throw Error('Unexpected currency')
  if (!Number.isFinite(share) || share < 0 || share > 100) return null
  const flat =
    mode === 'custom'
      ? (typeof custom === 'number' || typeof custom === 'string') && String(custom).trim()
        ? Number(custom)
        : NaN
      : pricing.presets[['low', 'central', 'high'].indexOf(mode)]
  const rates = mode === 'reference' ? pricing.reference : months.map(() => flat)
  if (!Array.isArray(rates) || rates.length !== months.length || !rates.every(Number.isFinite))
    return null
  const full =
    mode === 'reference'
      ? months.reduce((sum, m, i) => sum + m.gap * rates[i], 0)
      : Math.max(0, total.gap) * flat
  if (!Number.isFinite(full)) return null
  return { rates, full, gross: share ? full * (share / 100) : 0, energy: total.gap * (share / 100) }
}
