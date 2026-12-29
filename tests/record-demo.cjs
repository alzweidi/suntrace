// run after building the offline page. recording needs chromium, playwright, ffmpeg and ffprobe.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { join, dirname } = require('node:path')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const fps = 25
const width = 1440
const height = 842
const strip = 118
const output = process.env.SUNTRACE_VIDEO_OUTPUT || 'portfolio/Suntrace-walkthrough.mp4'
const source = pathToFileURL(process.env.SUNTRACE_VIDEO_INPUT || 'portfolio/Suntrace.html').href
const findings = [
  [
    'Who gets a solar review?',
    'Among 797 eligible sites, 2.77% in the UK reached priority review, against 1.15% in the US.',
  ],
  [
    'Changing the denominator',
    'Count only sites with both local comparisons and the US leads, 4.72% to 2.82%.',
  ],
  [
    'Testing the rule',
    'With three neighbours required instead of five, the UK leads again, 2.82% to 2.73%.',
  ],
  [
    'Missing comparisons',
    'Even if all six unresolved US cases passed, 2.52% would still fall short of the UK’s 2.77%.',
  ],
]
const examples = [
  [
    'Checking a month',
    'The real sites stay private. Here’s how to check the July shortfall at a fictional US site.',
  ],
  [
    'UK certificates',
    'REGO measures certified output. Adding the RO figure would double-count electricity.',
  ],
  [
    'Testing one neighbour at a time',
    'Each time we leave out one of the six Welsh neighbours, the estimated gap stays above 20%.',
  ],
  [
    'A three-site investment',
    'If the gap recurs, NPV is +$1.24m. With just one recovery window it falls to −$873k.',
  ],
  [
    'Shared weather',
    'Two sites share a weather cell. Moving their estimates together increases the spread of sales.',
  ],
  [
    'Testing the downside',
    'At zero recovery, the $2m upfront cost and all three annual commitments remain.',
  ],
  [
    'Before committing capital',
    'What would justify the spend? Check meter data, export limits, contracts and recurrence.',
  ],
]
const captions = [...findings, ...examples]

// keep captions outside the application viewport, including when a drawer is open.
async function strips(page, dir) {
  for (const [index, [label, copy]] of captions.entries()) {
    const context =
      index < findings.length
        ? '2026 study   /   real aggregate counts'
        : 'worked example   /   fictional sites'
    const fits = await page.evaluate(
      ({ index, label, copy, strip, count, context }) => {
        const rail = document.createElement('div')
        rail.id = 'record-caption'
        rail.style.cssText = [
          'position:fixed',
          'inset:0 0 auto',
          'background:#122839',
          'color:white',
          'z-index:2147483647',
          'display:flex',
          'flex-direction:column',
          'justify-content:center',
          'gap:9px',
          'padding:0 76px',
          'height:' + strip + 'px',
          'font:500 26px/1.15 Geist,sans-serif',
          'letter-spacing:-.5px',
        ].join(';')
        const heading = document.createElement('div')
        heading.style.cssText =
          'display:flex;justify-content:space-between;font-size:15px;line-height:19px;letter-spacing:1.7px;font-weight:630;text-transform:uppercase'
        const chapter = document.createElement('span')
        chapter.textContent = String(index + 1).padStart(2, '0') + ' / ' + count + '  ·  ' + label
        chapter.style.color = '#ffad69'
        const scope = document.createElement('span')
        scope.textContent = context
        scope.style.color = '#c5d5df'
        heading.append(chapter, scope)
        const body = document.createElement('div')
        body.textContent = copy
        rail.append(heading, body)
        document.body.append(rail)
        return (
          body.offsetHeight <= 32 &&
          heading.offsetHeight <= 20 &&
          rail.scrollWidth <= rail.clientWidth
        )
      },
      { index, label, copy, strip, count: captions.length, context },
    )
    assert.ok(fits, 'caption too long: ' + label)
    await page.locator('#record-caption').screenshot({ path: join(dir, 'title' + index + '.png') })
    await page.locator('#record-caption').evaluate((el) => el.remove())
  }
}

async function record(dir) {
  const browser = await chromium.launch()
  try {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors = []
    p.setDefaultTimeout(4500)
    p.on('pageerror', (error) => errors.push(error.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.route('**/*', (r) => {
      const url = r.request().url()
      if (url === source || url.startsWith('data:')) return r.continue()
      errors.push('Unexpected request')
      return r.abort()
    })
    await p.goto(source)
    assert.ok(await p.locator('#to-study').count(), 'the release must include the aggregate study')
    assert.equal(await p.evaluate(() => globalThis.suntraceDemo?.report.synthetic), true)
    await p.click('#to-study')
    await p.waitForSelector('#study-reading .slope svg')
    await p.evaluate(() => document.fonts.ready)
    await strips(p, dir)
    await p.evaluate(() => {
      const cursor = document.createElement('div')
      cursor.id = 'record-cursor'
      cursor.popover = 'manual'
      cursor.style.cssText =
        'pointer-events:none;position:fixed;inset:0 auto auto 0;width:28px;height:32px;margin:0;border:0;padding:0;overflow:visible;background:none;filter:drop-shadow(0px 1px 1.5px #0005);transform-origin:3px 3px'
      cursor.innerHTML =
        '<svg width="28" height="32" viewBox="0 0 28 32"><path d="M3 3L22 17.5L13.7 18L18.6 27.2L13.8 29.7L9 20.5L3 26Z" stroke="white" stroke-linejoin="round" stroke-width="2" fill="#10212d"/></svg>'
      document.body.append(cursor)
    })

    // step the cursor by frame number so capture time never changes the motion.
    const frames = [],
      titles = []
    let x = 76,
      y = 94,
      elapsed = 0
    function chapter() {
      console.log((elapsed / fps).toFixed(2), captions[titles.length][0])
      titles.push({ file: 'title' + titles.length + '.png', length: 0 })
    }
    async function frame(length = 1, down = false) {
      assert.deepEqual(errors, [])
      await p.evaluate(
        ({ x, y, down }) => {
          const cursor = document.querySelector('#record-cursor')
          if (cursor.matches(':popover-open')) cursor.hidePopover()
          cursor.style.transform =
            'translate(' + (x - 3) + 'px,' + (y - 3) + 'px) scale(' + (down ? 0.81 : 1) + ')'
          cursor.showPopover()
        },
        { x, y, down },
      )
      const file = 'screen' + frames.length + '.png'
      await p.screenshot({ path: join(dir, file), animations: 'disabled', caret: 'hide' })
      frames.push({ file, length })
      titles.at(-1).length += length
      elapsed += length
    }
    const pause = (s) => frame(Math.round(s * fps))
    async function tween(seconds, action) {
      const steps = Math.round(seconds * fps)
      for (let step = 1; step <= steps; step++) {
        const amount = (1 - Math.cos((Math.PI * step) / steps)) / 2
        await action(amount)
        await frame()
      }
    }
    async function move(selector, seconds = 0.72, fx = 0.5, fy = 0.5) {
      const rect = await p.locator(selector).first().boundingBox()
      assert.ok(rect, selector)
      const x0 = x,
        y0 = y,
        dx = rect.x + fx * rect.width - x,
        dy = rect.y + fy * rect.height - y
      assert.ok(y0 + dy < height && y0 + dy > 0, selector + ' must be in view')
      await tween(seconds, async (t) => {
        x = x0 + t * dx
        y = y0 + t * dy
        await p.mouse.move(x, y)
      })
    }
    async function click() {
      await p.mouse.down()
      await frame(3, true)
      await p.mouse.up()
    }
    async function close() {
      await p.keyboard.press('Escape')
      await pause(0.36)
    }
    async function select(i) {
      await move('#pick', 0.87)
      await click()
      await pause(0.27)
      await move('[data-site="' + i + '"]', 0.5, 0.48)
      await click()
    }
    async function scrollTo(top) {
      const from = await p.evaluate(() => scrollY)
      if (Math.abs(top - from) < 1) return
      await tween(0.66, (t) =>
        p.evaluate((y) => window.scrollTo(0, y), Math.round(from + (top - from) * t)),
      )
    }
    async function show(selector) {
      const target = await p
        .locator(selector)
        .first()
        .evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return rect.top >= 30 && rect.bottom <= innerHeight - 35
            ? scrollY
            : Math.max(0, scrollY + rect.top - innerHeight * 0.44)
        })
      await scrollTo(target)
    }

    const graph = '#study-reading .slope svg'
    const reading = async () => {
      const clipped = await p.locator(graph).evaluate((svg) => {
        const r = svg.getBoundingClientRect()
        return Array.from(svg.querySelectorAll('text'))
          .filter((el) => {
            const box = el.getBoundingClientRect()
            return (
              box.top < r.top || box.bottom > r.bottom || box.left < r.left || box.right > r.right
            )
          })
          .map((el) => el.textContent)
      })
      assert.deepEqual(clipped, [], 'the chart must show every percentage in full')
      return p.locator('#study-reading').textContent()
    }
    const rate = (text) => graph + ' .sl-rate:has-text("' + text + '")'
    chapter()
    assert.equal(await p.inputValue('#study-rule'), 'base')
    const initial = await reading()
    for (const share of ['1.15%', '2.77%', '4.72%', '2.82%']) {
      assert.ok(initial.includes(share), share)
    }
    await show(graph)
    await pause(1.5)
    await move(rate('UK 2.77%'), 0.78, 1.21, 1.16)
    await pause(1.76)
    await move(rate('US 1.15%'), 0.63, 1.21, 1.16)
    await pause(1.28)

    chapter()
    await move(rate('US 4.72%'), 1.02, -0.27, 1.16)
    await pause(2.1)
    await move(rate('UK 2.82%'), 0.76, -0.27, 1.16)
    await pause(2.1)

    chapter()
    await show('#study-rule')
    await move('#study-rule', 0.86, 0.92)
    await frame(3, true)
    await p.selectOption('#study-rule', '3')
    assert.match(await reading(), /2[.]73%/)
    assert.match(await reading(), /2[.]82%/)
    await show(graph)
    await move(rate('US 2.73%'), 0.7, -0.27, 0.43)
    await pause(3.9)

    chapter()
    await show('#study-reset')
    await move('#study-reset', 0.75)
    await click()
    assert.equal(await p.inputValue('#study-rule'), 'base')
    assert.match(await p.innerText('#bound-text'), /2[.]52%/)
    await show('#bound-text')
    await move('#bound-text strong', 0.74, 0.76, 1.13)
    await pause(3.78)
    await scrollTo(0)
    await move('#to-investigation', 0.74)
    await click()
    await p.waitForSelector('#plot .point')

    chapter()
    assert.match(await p.innerText('#report'), /24\.57%/)
    await pause(1.5)
    await move('.point[data-month="6"]', 0.72, 0.54, 0.31)
    await pause(1.32)
    await click()
    await p.waitForSelector('dialog[open]')
    await pause(2.36)
    await close()

    chapter()
    await select(1)
    assert.match(await p.innerText('#pick'), /UK-DEMO-01/)
    await pause(1.36)
    await move('[data-open="cert"]', 0.96)
    await click()
    await p.waitForSelector('dialog[open]')
    assert.match(await p.innerText('dialog'), /-0\.70%/)
    await move('dialog b:has-text("difference")', 0.58, 1.17)
    await pause(2.46)
    await close()

    chapter()
    await move('#site-map', 0.6)
    await click()
    await p.waitForSelector('#map-peers')
    await move('#map-peers', 0.72)
    await click()
    await p.waitForSelector('#map-stability')
    assert.match(await p.innerText('#map-stability'), /6 of 6.*27\.98% to 29\.97%/)
    const mapOffset = Math.ceil(
      await p.locator('#demo-banner').evaluate((el) => el.getBoundingClientRect().bottom),
    )
    await move('#map-canvas', 0.55, 0.86, 0.55)
    const reveal = (t) => p.evaluate((y) => scrollTo(0, y), Math.round(mapOffset * t))
    await tween(0.56, reveal)
    assert.ok(
      await p
        .locator('.map-legend')
        .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    )
    await pause(3)
    await tween(0.56, (t) => reveal(1 - t))
    await move('#to-finance', 0.75)
    await click()
    await p.waitForSelector('#f-npv')

    chapter()
    const base = await p.innerText('#f-npv')
    const once = await p.innerText('#f-once')
    const committed = await p.innerText('#f-no-delivery')
    assert.equal(await p.inputValue('#f-horizon'), '3')
    assert.equal(Number(await p.inputValue('#f-upfront')), 2000000)
    assert.equal(base, '$1,243,112')
    assert.equal(once, '−$872,927')
    await pause(1.17)
    await move('#f-npv', 0.71, 0.76, 1.2)
    await pause(1.82)
    await move('#f-once', 0.74, 0.76, 1.2)
    await pause(1.9)

    chapter()
    const money = async (selector) => Number((await p.innerText(selector)).replace(/[$,]/g, ''))
    assert.ok((await money('#f-shared')) > (await money('#f-independent')))
    await show('#f-shared')
    await move('#f-independent', 0.85, 0.85, 1.2)
    await pause(1.87)
    await move('#f-shared', 0.72, 0.85, 1.2)
    await pause(2.15)

    chapter()
    await scrollTo(0)
    await show('#f-recovery')
    await move('#f-recovery', 0.75)
    await click()
    await p.fill('#f-recovery', '0')
    await p.keyboard.press('Tab')
    assert.equal(await p.innerText('#f-gross'), '$0')
    assert.equal(await p.innerText('#f-npv'), committed)
    assert.equal(await p.innerText('#f-once'), committed)
    await pause(1.15)
    await move('#f-npv', 0.75, 0.8, 1.15)
    await pause(2.65)

    chapter()
    await show('#f-example')
    await move('#f-example', 0.88)
    await click()
    await p.waitForFunction((prev) => document.querySelector('#f-npv')?.innerText === prev, base)
    await scrollTo(0)
    await move('#f-once', 0.86, 0.8, 1.15)
    await pause(3.45)
    assert.deepEqual(errors, [])
    assert.equal(titles.length, captions.length)
    assert.ok(elapsed / fps >= 56 && elapsed / fps < 76)
    console.log(elapsed / fps, 'seconds', frames.length, 'captures')
    return { frames, titles, elapsed }
  } finally {
    await browser.close()
  }
}

function encode(dir, { frames, titles, elapsed }) {
  for (const [name, items] of Object.entries({ frames, titles })) {
    const concat = items
      .map(({ file, length }) => 'file ' + file + '\nduration ' + length / fps + '\n')
      .join('')
    fs.writeFileSync(join(dir, name + '.txt'), concat + 'file ' + items.at(-1).file + '\n')
  }
  const video = join(dir, 'movie.mp4')
  execFileSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-i',
      join(dir, 'frames.txt'),
      '-f',
      'concat',
      '-i',
      join(dir, 'titles.txt'),
      '-filter_complex',
      '[0:v]fps=25[ui];[1:v]fps=25[rail];[ui][rail]vstack=inputs=2[combined]',
      '-map',
      '[combined]',
      '-frames:v',
      String(elapsed),
      '-an',
      '-c:v',
      'libx264',
      '-crf',
      '15',
      '-preset',
      'medium',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=Suntrace | 2026 solar screening study and fictional worked examples',
      video,
    ],
    { stdio: 'inherit' },
  )
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', video]),
  )
  assert.equal(probe.streams.length, 1)
  const track = probe.streams[0]
  assert.equal(track.codec_name, 'h264')
  assert.equal(track.width, width)
  assert.equal(track.height, height + strip)
  assert.equal(+track.nb_frames, elapsed)
  fs.renameSync(video, output)
  console.log(output)
}

;(async () => {
  fs.mkdirSync(dirname(output), { recursive: true })
  const dir = fs.mkdtempSync(join(dirname(output), '.recording-'))
  try {
    encode(dir, await record(dir))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
