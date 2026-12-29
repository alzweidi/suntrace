// run node tests/portfolio.cjs [suntrace.html] with playwright, chromium and webkit installed.
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { chromium, webkit } = require('playwright')
const url = pathToFileURL(process.argv[2] || 'portfolio/Suntrace.html').href

async function checkLayout(page, view) {
  const edges = [370, 605, 760, 935, 1010, 1120, 1121, 1150, 1200, 1650]
  const widths = new Set([375, 390, 768, 1280, ...edges.flatMap((w) => [w - 1, w, w + 1])])
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 })
    const issues = await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const bad = []
      if (document.documentElement.scrollWidth > innerWidth) bad.push('horizontal scroll')
      for (const row of document.querySelectorAll(
        '.top,.view-tabs,.metrics,.list-tools,.hero-actions,.validation-controls',
      )) {
        if (!row.getClientRects().length) continue
        const rects = Array.from(row.children)
          .filter((el) => el.getClientRects().length)
          .map((el) => el.getBoundingClientRect())
        if (row.scrollWidth > row.clientWidth + 1) bad.push(row.className + ' overflows')
        if (
          rects.some((r, i) =>
            rects
              .slice(i + 1)
              .some(
                (s) =>
                  Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 &&
                  Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1,
              ),
          )
        )
          bad.push(row.className + ' overlaps')
      }
      return bad
    })
    assert.deepEqual(issues, [], view + ' at ' + width + 'px ' + issues.join(', '))
  }
}

async function inspectSites(page) {
  // inspect every rendered drawer, including excluded sites and peers outside the featured three.
  const result = await page.evaluate(async () => {
    const $ = (s) => document.querySelector(s)
    const sites = Object.values(suntraceDemo.sites)
    let drawers = 0
    for (const site of sites) {
      $('#to-queue').click()
      await new Promise(requestAnimationFrame)
      $('#search').value = site.key
      $('#search').dispatchEvent(new Event('input', { bubbles: true }))
      $('[data-key="' + site.key + '"]').click()
      await new Promise(requestAnimationFrame)
      if (!$('#pick').innerText.includes(site.key)) throw Error('Could not open ' + site.key)
      if (Boolean($('#gross')) !== site.canPrice)
        throw Error('Unexpected price controls at ' + site.key)
      for (const button of document.querySelectorAll(
        '#report [data-open], #ledger button[data-month]',
      )) {
        button.click()
        if (!$('dialog').open || /\b(NaN|undefined|null|Infinity)\b/.test(document.body.innerText))
          throw Error(site.key + ' ' + button.textContent.trim() + ' failed')
        $('dialog').close()
        drawers++
      }
    }
    return { sites: sites.length, drawers }
  })
  assert.equal(result.sites, 20)
  assert.ok(result.drawers >= 16 * 8)
  return result
}

async function run(engine) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (r.url() !== url && !/^(data|blob):/.test(r.url()))
        errors.push('Unexpected request ' + r.url().slice(0, 100))
    })
    await page.addInitScript(() => {
      window.fetches = []
      window.fetch = (path) => {
        window.fetches.push(path)
        throw Error('Unexpected fetch')
      }
    })
    await page.goto(url)
    await page.waitForSelector('#plot .point')
    assert.match(await page.innerText('#demo-banner'), /Fictional/)
    assert.ok(
      await page.evaluate(async () => {
        await document.fonts.ready
        return (
          [...document.fonts].some((f) => f.family.includes('Geist') && f.status === 'loaded') &&
          document.querySelector('#method use').getBBox().width > 0 &&
          document.querySelector('.brand img').naturalWidth > 0 &&
          getComputedStyle(document.querySelector('#hero')).backgroundImage.includes(
            'data:image/svg+xml;base64',
          )
        )
      }),
      'Expected embedded typeface, sprite, logo and landscape',
    )
    await checkLayout(page, 'investigation')
    await page.click('#site-map')
    await page.click('#map-peers')
    await page.waitForSelector('#map-stability')
    assert.match(await page.innerText('#map-stability'), /7 of 7.*22\.36% to 23\.81%/)
    await page.click('#map-analysis [data-trial="UK-DEMO-01"]')
    await page.waitForSelector('#map-stability')
    assert.match(await page.innerText('#map-stability'), /6 of 6.*27\.98% to 29\.97%/)
    assert.doesNotMatch(await page.innerText('#map-evidence'), /Heather Lane/)
    assert.match(await page.innerText('#map-analysis'), /Heather Lane/)
    await page.click('#map-peers')
    await page.fill('#map-search', 'UK-DEMO-09')
    await page.waitForSelector('#map-results [data-marker="UK-DEMO-09"]')
    assert.match(await page.innerText('#map-results'), /Heather Lane/)
    await page.click('#to-investigation')
    assert.equal(await page.inputValue('#mode'), 'central')
    assert.equal(await page.locator('#mode option[value=reference]').count(), 0)
    await page.selectOption('#mode', 'custom')
    await page.fill('#custom', '50')
    await page.locator('#share').press('Home')
    assert.match(await page.innerText('#gross'), /\$0$/)
    await page.locator('#share').press('End')
    assert.doesNotMatch(await page.innerText('#gross'), /\$0$/)
    const download = page.waitForEvent('download')
    await page.click('#export')
    let content = ''
    for await (const chunk of await (await download).createReadStream()) content += chunk
    assert.match(content, /Fictional/)
    assert.equal(content.trim().split('\n').length, 9)
    await page.click('#record')
    await page.fill('#explanation', 'Check interval readings.')
    await page.setViewportSize({ width: 375, height: 850 })
    await page.click('#save-review')
    await page.waitForSelector('#saved-review')
    await page.click('#close')
    assert.match(await page.innerText('#record'), /Investigating/)
    await page.click('#record')
    assert.equal(await page.inputValue('#explanation'), 'Check interval readings.')
    await page.reload()
    await page.click('#record')
    assert.equal(await page.inputValue('#explanation'), '')
    await page.click('#close')
    await page.click('#pick')
    await page.setViewportSize({ width: 768, height: 850 })
    await page.click('[data-site="1"]')
    assert.match(await page.innerText('#pick'), /UK-DEMO-01/)
    await page.click('#to-queue')
    await page.click('#filters')
    await checkLayout(page, 'queue')
    assert.equal(
      await page.locator('#search').count(),
      1,
      'Search input and SVG symbols require distinct IDs',
    )
    await page.fill('#search', 'UK-DEMO-08')
    await page.click('[data-key="UK-DEMO-08"]')
    assert.ok(await page.locator('.unavailable').isVisible())
    const summary = await inspectSites(page)
    await page.click('#to-validation')
    await page.waitForSelector('#thresholds')
    await checkLayout(page, 'validation')
    await page.selectOption('#validation-market', 'UK')
    await page.click('#sources')
    assert.match(await page.innerText('dialog'), /fictional/i)
    assert.deepEqual(await page.evaluate(() => window.fetches), [])
    assert.deepEqual(errors, [])
    console.log(engine.name(), summary, 'offline checks passed')
  } finally {
    await browser.close()
  }
}
;(async () => {
  for (const engine of [chromium, webkit]) await run(engine)
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
