import { test } from 'node:test'
import assert from 'node:assert/strict'
import { project, peerSensitivity, hitTest } from '../src/web/geography.mjs'
test('US projection keeps coasts in order and separates the Hawaii inset', () => {
  const sf = project('US', 37.77, -122.4),
    ny = project('US', 40.73, -74)
  assert.ok(sf.x < ny.x && ny.y < sf.y)
  assert.ok(project('US', 21.3, -157.8).y > sf.y)
  const east = project('UK', 52, 1.7),
    west = project('UK', 52, -5.3)
  assert.ok(east.x > west.x && project('UK', 56, -2).y < east.y)
  assert.equal(project('UK', null, 0), null)
  assert.equal(project('US', 20, Infinity), null)
})
test('zero weather-adjusted residual and single-peer dependence', () => {
  const sample = (ratios, output = 80) => ({
    total: { observed: output * 8 },
    months: Array.from({ length: 8 }, () => ({ expected: 100 })),
    peers: ratios.map((r) => ({ ratios: Array(8).fill(r) })),
  })
  assert.equal(peerSensitivity(sample([1, 1, 1, 1, 1])), null)
  const fixed = peerSensitivity(sample([1, 1, 1, 1, 1, 1]))
  assert.equal(fixed.above, 6)
  assert.equal(fixed.low, 20)
  assert.equal(fixed.high, 20)
  const mixed = peerSensitivity(sample([0.7, 0.8, 0.9, 1.1, 1.2, 1.3]))
  assert.equal(mixed.above, 3)
  assert.ok(Math.abs(mixed.low - 100 / 9) < 1e-8)
  assert.ok(Math.abs(mixed.high - 300 / 11) < 1e-8)
  assert.equal(peerSensitivity(sample([1, 1, 1, 1, 1, 1], 100)).high, 0)
  assert.equal(peerSensitivity(sample([0, 0, 0, 0, 1, 1])), null)
})
test('coincident sites stay separate, priority never replaces the nearest point', () => {
  const pts = [
    { x: 4, y: 0, id: 'p' },
    { x: 0, y: 0, id: 'q' },
    { x: 0, y: 0, id: 'r' },
    { x: 4.01, y: 0, id: 's' },
  ]
  assert.deepEqual(
    hitTest(pts, 0, 0, 4).map((s) => s.id),
    ['q', 'r', 'p'],
  )
})
