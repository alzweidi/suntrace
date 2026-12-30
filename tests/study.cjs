const { chromium, webkit } = require('playwright')
const { pathToFileURL } = require('node:url')
const { readFileSync } = require('node:fs')
const assert = require('node:assert/strict')
const url = pathToFileURL(process.argv[2] || 'portfolio/Suntrace.html').href
const evidence = JSON.parse(readFileSync('research/evidence.json'))
const paper = readFileSync('research/Suntrace-paper.pdf')
const widths = new Set([
  320,
  375,
  390,
  768,
  1280,
  ...[370, 430, 605, 760, 935, 1010, 1120, 1150].flatMap((w) => [w - 1, w, w + 1]),
])
async function checkChart(p, id) {
  const clipped = await p.locator('.slope svg').evaluate((svg) => {
    const frame = svg.getBoundingClientRect()
    return Array.from(svg.querySelectorAll('text'))
      .filter((el) => {
        const b = el.getBoundingClientRect()
        return (
          b.top < frame.top - 0.5 ||
          b.bottom > frame.bottom + 0.5 ||
          b.left < frame.left - 0.5 ||
          b.right > frame.right + 0.5
        )
      })
      .map((el) => el.textContent)
  })
  assert.deepEqual(clipped, [], id)
}
async function checkLayout(p) {
  for (const width of widths) {
    await p.setViewportSize({ width, height: 860 })
    const issues = await p.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const bad = []
      const seen = (e) => e.getClientRects().length && !e.closest('details:not([open])')
      for (const e of [
        document.documentElement,
        ...document.querySelectorAll(
          '.view-tabs,.top,#study,.study-tools,.study-head,.study-rates,.study-stats,.slope,#demo-banner,.research-lead,.finance-kpi,.f-fields,.f-grid,.finance-risk,.f-switch,.site-choice',
        ),
      ]) {
        if (!seen(e)) continue
        if (e.scrollWidth > e.clientWidth + 1) bad.push('overflow ' + e.className)
        if (e === document.documentElement) continue
        const rects = [...e.children].filter(seen).map((el) => el.getBoundingClientRect())
        if (
          rects.some((a, i) =>
            rects
              .slice(i + 1)
              .some(
                (b) =>
                  Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
                  Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1,
              ),
          )
        )
          bad.push('overlap ' + e.className)
      }
      for (const el of document.querySelectorAll(
        '.view-tabs button,#demo-banner button,#study button,#study select,#finance button,#finance input',
      )) {
        if (!seen(el)) continue
        const r = el.getBoundingClientRect()
        if (
          r.top > 0 &&
          r.bottom < innerHeight &&
          !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
          bad.push('blocked ' + el.id)
      }
      return bad
    })
    assert.deepEqual(issues, [], width + 'px ' + issues)
  }
}
async function scenarioCsv(p) {
  const csv = p.waitForEvent('download')
  await p.click('#f-export')
  const file = await csv
  const rows = readFileSync(await file.path(), 'utf8')
  await file.delete()
  return rows
}
async function checkFinance(p) {
  const read = (id) => p.locator('#f-' + id).innerText()
  await p.click('#to-finance')
  assert.equal(await read('npv'), '$1,243,112')
  assert.equal(await read('once'), '−$872,927')
  assert.equal(await read('gross'), '$1,486,556')
  assert.equal(await read('shared'), '$313,721')
  assert.equal(await read('independent'), '$233,242')
  await p.click('#f-advanced summary')
  await p.click('#f-sites summary')
  await checkLayout(p)
  await p.setViewportSize({ width: 375, height: 800 })
  await p.click('#f-priority')
  assert.match(await read('sites'), /1 of 3/)
  assert.equal(await read('npv'), '−$1,325,288')
  assert.equal(await p.locator('#f-shared').count(), 0)
  await p.setViewportSize({ width: 1280, height: 880 })
  await p.click('#f-all')
  assert.equal(await read('npv'), '$1,243,112')
  await p.fill('#f-recovery', '0')
  assert.equal(await read('npv'), '−$2,077,313')
  await p.click('#f-UK')
  assert.match(await read('gross'), /£/)
  assert.equal(await p.locator('#f-example').count(), 0)
  await p.click('#f-US')
  assert.equal(await read('npv'), '−$2,077,313')
  await p.click('#f-reset')
  assert.equal(await p.inputValue('#f-horizon'), '1')
  assert.equal(await p.inputValue('#f-upfront'), '0')
  assert.equal(await read('npv'), await read('once'))
  await p.click('#f-example')
  assert.equal(await read('npv'), '$1,243,112')
  const rows = await scenarioCsv(p)
  const parts = rows
    .split('\r\n')
    .filter((row) => row.startsWith('"US-DEMO-'))
    .map((row) => row.slice(1, -1).split('","'))
  assert.deepEqual(parts.map((row) => row[0]).sort(), ['US-DEMO-01', 'US-DEMO-10', 'US-DEMO-11'])
  assert.equal(new Set(parts.map((row) => row[1])).size, 2)
  assert.equal(Math.round(parts.reduce((sum, row) => sum + Number(row[4]), 0)), 1486556)
  assert.match(rows, /Fictional sites · hypothetical only","USD/)
  assert.doesNotMatch(rows, /UK-DEMO-/)
  assert.match(rows, /"breakEvenUpfront","3243112\./)
  await p.click('#to-investigation')
  await p.click('#open-finance')
  assert.match(await read('sites'), /1 of 3/)
  assert.equal(await p.inputValue('#f-horizon'), '1')
  assert.equal(await p.inputValue('#f-upfront'), '0')
  const central = await read('gross')
  await p.selectOption('#f-mode', 'custom')
  assert.equal(await p.inputValue('#f-custom'), '40')
  assert.equal(await read('gross'), central)
  await p.fill('#f-custom', '')
  assert.match(await read('out'), /Scenario paused/)
  assert.ok(await p.isDisabled('#f-export'))
  await p.fill('#f-custom', '0')
  await p.selectOption('#f-mode', 'low')
  await p.selectOption('#f-mode', 'custom')
  assert.equal(await p.inputValue('#f-custom'), '0')
  assert.equal(await read('gross'), '$0')
  await p.click('#f-example')
  await p.click('#f-advanced summary')
  await p.fill('#f-haircut', '100')
  const blocked = await scenarioCsv(p)
  for (const [name, status] of [
    ['breakEvenUpfront', 'Infeasible'],
    ['breakEvenPrice', 'Unavailable'],
    ['breakEvenRecovery', 'No positive margin'],
  ]) {
    assert.ok((await read('out')).includes(status), name)
    assert.ok(blocked.includes('"' + name + '","' + status + '"'), name)
  }
}
async function run(engine) {
  const browser = await engine.launch()
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 850 },
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(3600)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url()))
        errors.push('external request')
    })
    await p.goto(url)
    const read = (s) => p.locator(s).innerText()
    assert.equal(
      await p.locator('#start-study').count(),
      1,
      'a visible route to the real finding must be present',
    )
    await p.click('#start-study')
    await p.waitForSelector('#study-reading')
    assert.match(await read('#study'), /797/)
    assert.match(await read('#bound-text'), /2\.52%/)
    assert.doesNotMatch(await read('#study'), /DEMO-|Copper Finch|Willow Reach/)
    assert.match(await read('#demo-banner'), /Real/)
    await checkLayout(p)
    await p.selectOption('#study-rule', '3')
    assert.match(await read('#study-reading'), /2\.73%/)
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 810 })
      await checkChart(p, width + 'px')
    }
    await p.setViewportSize({ width: 1280, height: 900 })
    await p.click('#study-reset')
    for (const y of evidence.years) {
      await p.selectOption('#study-year', String(y.year))
      const opts = await p
        .locator('#study-rule option')
        .evaluateAll((rows) => rows.map((r) => r.value))
      assert.equal(opts.length, 10)
      for (const id of opts) {
        await p.selectOption('#study-rule', id)
        const el = p.locator('#study-reading')
        const pos = Number(await el.getAttribute('data-index'))
        const rule = y.robustness[pos]
        await checkChart(p, `${y.year}/${id}`)
        assert.equal(await el.getAttribute('data-reversal'), String(rule.reversal))
        const text = await read('.slope')
        for (const market of ['US', 'UK'])
          for (const rate of ['allPct', 'supportedPct'])
            assert.ok(text.includes(rule[market][rate].toFixed(2) + '%'), id)
      }
    }
    await p.click('#study-reset')
    await p.setViewportSize({ width: 375, height: 800 })
    await p.click('#study-sensitivity summary')
    await p.setViewportSize({ width: 1280, height: 920 })
    assert.match(await read('#study-sensitivity'), /3,678/)
    const get = p.waitForEvent('download')
    await p.click('#study-paper')
    const download = await get
    assert.ok(readFileSync(await download.path()).equals(paper))
    await download.delete()
    await p.click('#method')
    assert.match(await read('dialog'), /denominator/i)
    await p.click('#close')
    await p.click('#to-investigation')
    assert.match(await read('#pick'), /US-DEMO-01/)
    assert.match(await read('#demo-banner'), /Fictional/)
    await p.click('#licence')
    assert.match(await read('dialog'), /commercial use requires/i)
    await p.click('#close')
    await checkFinance(p)
    await p.goto(url + '#study')
    await p.waitForSelector('#study-reading')
    await p.reload()
    await p.waitForSelector('#study-reading')
    await p.click('#to-queue')
    await p.waitForSelector('.queue-row')
    assert.doesNotMatch(await read('#queue'), /797 eligible/)
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      'all 20 combinations, resize, finance, export, paper, notices and separation passed',
    )
  } finally {
    await browser.close()
  }
}
;(async () => {
  for (const engine of [chromium, webkit]) await run(engine)
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
