import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scenario } from '../src/web/scenario.mjs'
import { order, match } from '../src/web/queue.mjs'
const site = {
  market: 'US',
  total: { canPrice: true, gap: 20 },
  months: [{ gap: 20 }],
  pricing: { reference: null, currency: 'USD', presets: [25, 40, 60] },
}
test('absent case reference is unavailable and generic rates work', () => {
  assert.equal(scenario(site, 'reference', null, 100), null)
  assert.equal(scenario(site, 'central', null, 50).gross, 400)
})
test('no price coercion or multiplication overflow', () => {
  assert.equal(scenario(site, 'custom', false, 100), null)
  assert.equal(scenario(site, 'custom', 1e308, 100), null)
  assert.equal(scenario(site, 'custom', '0', 100).gross, 0)
})
test('review filters include 5 and 9 years, omit 4 and 10 and ages unknown', () => {
  const f = {
    age: 'middle',
    market: 'US',
    condition: 'eligible',
    status: 'active',
    quality: 'sparse',
  }
  const record = { reason: 'included', flags: [], peerCount: 4, market: 'US', age: 5 }
  for (const age of [4, 5, 9, 10, null])
    assert.equal(match({ ...record, age }, f, 'open', ''), [5, 9].includes(age))
  assert.equal(match(record, f, 'closed', ''), false)
  assert.equal(match({ ...record, peerCount: 5 }, f, 'open', ''), false)
  assert.ok(order({ gap: 0 }, { gap: null }, 'gap') < 0)
})

test('the offline reader never requests a server if the embedded study is missing', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected network request')
  })
  const { request } = await import('../src/web/common.mjs')
  await assert.rejects(request('/report.json'), /offline/i)
  assert.equal(network.mock.callCount(), 0)
})

test('only a known fictional site can receive a review', async () => {
  const key = 'US-DEMO-01'
  globalThis.suntraceDemo = { sites: { [key]: { key } } }
  try {
    const { request } = await import('../src/web/common.mjs?fixtures')
    const note = { status: 'investigating' }
    await assert.rejects(request('/reviews/unknown', note))
    await assert.rejects(request('/unknown/' + key, note))
    await assert.rejects(request('/site/toString'))
    assert.deepEqual(await request('/reviews.json'), {})
    assert.equal((await request('/site/' + key)).key, key)
    const saved = await request('/reviews/' + key, note)
    assert.equal(saved.revision, 1)
    assert.deepEqual(await request('/reviews/' + key), [saved])
  } finally {
    delete globalThis.suntraceDemo
  }
})
