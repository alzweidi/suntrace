import { boundaries } from './boundaries.mjs'
import { project, extent, circle, hitTest } from './geography.mjs'
const ocean = '#dcecf2'
const colours = {
  priority: '#e26c22',
  signal: '#8849ac',
  held: '#a43e55',
  eligible: '#2466bc',
  excluded: '#8798a1',
  peer: '#236abb',
  subject: '#d85d1b',
}
const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
const cache = new Map()
function paths(market) {
  if (cache.has(market)) return cache.get(market)
  const records = (key) =>
    boundaries[key].map(({ id, name, rings }) => {
      const path = new Path2D()
      const points = []
      let largest = 0,
        label
      for (const ring of rings) {
        let area = 0,
          cx = 0,
          cy = 0,
          prev
        for (const [lon, lat] of ring) {
          const p = project(market, lat, lon)
          points.push(p)
          if (prev) {
            path.lineTo(p.x, p.y)
            const cross = prev.x * p.y - p.x * prev.y
            cx += (p.x + prev.x) * cross
            cy += (p.y + prev.y) * cross
            area += cross
          } else path.moveTo(p.x, p.y)
          prev = p
        }
        path.closePath()
        if (Math.abs(area) > largest) {
          label = { x: cx / (3 * area), y: cy / (3 * area) }
          largest = Math.abs(area)
        }
      }
      return { path, id, name, label, area: largest / 2, bounds: extent(points) }
    })
  const land = records(market)
  const frame = extent(
    land.flatMap(({ bounds: b }) => [
      { x: b.left, y: b.top },
      { x: b.right, y: b.bottom },
    ]),
  )
  const geometry = {
    land,
    frame,
    context: records('context' + market),
    lakes: records('lakes' + market),
  }
  cache.set(market, geometry)
  return geometry
}
function atlas(root, { choose, onMove, tooltip }) {
  const canvas = root.querySelector('canvas'),
    ctx = canvas.getContext('2d')
  const tip = root.querySelector('.map-tip'),
    points = new Map()
  let market,
    geo,
    markers = [],
    pixels = [],
    radius = [],
    selection,
    region,
    home
  let w,
    h,
    scale = 1,
    base = 1,
    x = 0,
    y = 0,
    cursor = '',
    over = '',
    auto = true,
    frame
  const screen = (p) => ({ x: w / 2 + (p.x - x) * scale, y: h / 2 + (p.y - y) * scale })
  const visible = (p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h
  function fit(box, minSpan = 0) {
    const spanX = Math.max(box.right - box.left, minSpan)
    const spanY = Math.max(box.bottom - box.top, minSpan)
    const inset = box === geo.frame ? 0.91 : 0.85
    return {
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2,
      scale:
        Math.min((market === 'US' && box === geo.frame ? w - 36 : w) / spanX, h / spanY) * inset,
    }
  }
  function focus() {
    auto = true
    const current = home()
    scale = clamp(current.scale, base, base * 160)
    x = current.x + (market === 'US' && scale === base ? 18 / scale : 0)
    y = current.y
    refresh()
  }
  function resize() {
    if (!geo || !canvas.clientWidth || !canvas.clientHeight) return
    const zoom = scale / base
    w = canvas.clientWidth
    h = canvas.clientHeight
    const dpr = Math.min(devicePixelRatio, 2)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    base = fit(geo.frame).scale
    if (auto) focus()
    else {
      scale = zoom * base
      refresh()
    }
    // resize clears the bitmap. repaint before returning to avoid a blank frame.
    cancelAnimationFrame(frame)
    frame = 0
    draw()
  }
  function refresh() {
    tip.hidden = true
    over = ''
    canvas.dataset.zoom = scale / base
    pixels = markers.map((m) => ({ ...screen(m.pos), site: m }))
    schedule()
    onMove(pixels.filter(visible).map((m) => m.site.key))
  }
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        draw()
      })
  }
  function set({
    country,
    sites,
    selected = null,
    filter = '',
    ranges = false,
    fitPoints = false,
  }) {
    market = country
    geo = paths(market)
    selection = selected
    region = filter
    cursor = ''
    markers = sites.filter((s) => s.pos).sort((a, b) => dots[a.type] - dots[b.type])
    radius =
      ranges && selected?.pos ? [100, 75].map((km) => circle(market, selected.point, km)) : []
    home = () => {
      if (radius.length) return fit(extent(radius[0]))
      if (selected?.pos) return fit(extent([selected.pos]), market === 'US' ? 380 : 170)
      if (fitPoints && markers.length)
        return fit(extent(markers.map((m) => m.pos)), market === 'US' ? 120 : 70)
      const state = geo.land.find((r) => r.id === region)
      return fit(state?.bounds || geo.frame)
    }
    auto = true
    resize()
  }
  const dots = {
    excluded: 2.6,
    eligible: 3.5,
    held: 4.1,
    signal: 4.8,
    priority: 6,
    peer: 5.8,
    subject: 7,
  }
  function background() {
    ctx.fillStyle = ocean
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.scale(scale, scale)
    ctx.translate(-x, -y)
    ctx.lineJoin = 'round'
    function land(layer, fill, stroke, weight) {
      ctx.fillStyle = fill
      ctx.strokeStyle = stroke
      ctx.lineWidth = weight / scale
      for (const r of layer) {
        const { left, right, top, bottom } = r.bounds
        if (
          left > x + w / 2 / scale ||
          right < x - w / 2 / scale ||
          top > y + h / 2 / scale ||
          bottom < y - h / 2 / scale
        )
          continue
        ctx.fill(r.path, 'evenodd')
        ctx.stroke(r.path)
      }
    }
    land(geo.context, '#e9ede8', '#c6d1d1', 0.75)
    if (market === 'US') {
      ctx.fillStyle = ocean
      ctx.strokeStyle = '#809da8'
      ctx.lineWidth = 0.8 / scale
      ctx.fillRect(-2355, 1010, 760, 550)
      ctx.setLineDash([4 / scale, 3 / scale])
      ctx.strokeRect(-2355, 1010, 760, 550)
      ctx.setLineDash([])
    }
    land(geo.land, '#fbfaf4', '#aebec4', 0.85)
    if (region)
      land(
        geo.land.filter((s) => s.id === region),
        '#fff5d9',
        '#9f884d',
        1.35,
      )
    land(geo.lakes, ocean, '#c4dade', 0.6)
    for (const [i, line] of radius.entries()) {
      ctx.beginPath()
      for (const p of line) ctx.lineTo(p.x, p.y)
      ctx.closePath()
      ctx.fillStyle = '#2572c90d'
      ctx.fill()
      ctx.lineWidth = 1.6 / scale
      ctx.strokeStyle = i ? '#235ec2' : '#50749d'
      ctx.setLineDash(i ? [] : [5 / scale, 4 / scale])
      ctx.stroke()
    }
    ctx.restore()
    if (scale / base > 2) grid()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `550 ${w < 500 ? 10 : 11}px Geist, sans-serif`
    for (const r of geo.land) {
      const label = market === 'US' ? r.id : r.name
      if (!r.label || r.area * scale ** 2 < (market === 'US' ? 780 : 1600)) continue
      const { x: px, y: py } = screen(r.label)
      ctx.fillStyle = '#71818a'
      if (r.id !== 'HI') ctx.fillText(label, px, py)
    }
    if (market === 'US' && w > 480) {
      const p = screen({ x: -1975, y: 1080 })
      ctx.fillStyle = '#526d7b'
      ctx.fillText('Hawaii', p.x, p.y)
    }
  }
  // projected graticule for close-ups where state lines are off screen.
  function grid() {
    const hi = market === 'US' && x < -1580 && y > 980
    const [south, north, west, east] =
      market === 'UK' ? [46, 63, -15, 8] : hi ? [17, 24, -164, -151] : [20, 55, -132, -61]
    const step = scale < 1.1 ? 2 : scale < 2.1 ? 1 : scale < 5 ? 0.5 : scale < 12 ? 0.25 : 0.1
    ctx.save()
    ctx.lineWidth = 0.75
    ctx.strokeStyle = '#6b86962c'
    ctx.fillStyle = '#586e7c'
    ctx.font = '500 10px Geist, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const drawLine = (p, q, label, vertical) => {
      if (
        Math.max(p.x, q.x) < 0 ||
        Math.min(p.x, q.x) > w ||
        Math.max(p.y, q.y) < 0 ||
        Math.min(p.y, q.y) > h
      )
        return
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(q.x, q.y)
      if (vertical && p.y >= 9 && q.y < 9) {
        const px = p.x + ((q.x - p.x) * (9 - p.y)) / (q.y - p.y)
        if (px > 50 && px < w - 68) ctx.fillText(label, px + 4, 11)
      }
      if (!vertical && p.x <= 5 && q.x > 5) {
        const py = p.y + ((q.y - p.y) * (5 - p.x)) / (q.x - p.x)
        if (py > 25 && py < h - 50) ctx.fillText(label, 7, py - 8)
      }
    }
    const point = (lat, lon) => screen(project(market, lat, lon))
    const degree = (v) => Math.abs(Number(v.toFixed(2))) + '°'
    ctx.beginPath()
    for (let i = west; i <= east; i += step) {
      let p = point(south, i)
      const label = degree(i) + (i < 0 ? ' W' : ' E')
      for (let j = south + 1; j <= north; j++) {
        const q = point(j, i)
        drawLine(p, q, label, true)
        p = q
      }
    }
    for (let j = south; j <= north; j += step) {
      let p = point(j, west)
      const label = degree(j) + ' N'
      for (let i = west + 1; i <= east; i++) {
        const q = point(j, i)
        drawLine(p, q, label, false)
        p = q
      }
    }
    ctx.stroke()
    ctx.restore()
  }
  function labels() {
    if (scale / base < 2) return
    const occupied = []
    const collision = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t
    const dots = pixels.filter(visible)
    for (const p of dots) occupied.push({ l: p.x - 10, r: p.x + 10, t: p.y - 10, b: p.y + 10 })
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = '550 11px Geist, sans-serif'
    for (const p of dots
      .reverse()
      .sort((a, b) => Number(b.site.key === selection?.key) - Number(a.site.key === selection?.key))
      .slice(0, 36)) {
      const name = p.site.label
      const width = ctx.measureText(name).width + 8
      for (const [dx, dy] of [
        [13, 0],
        [-width - 13, 0],
        [-width / 2, 21],
        [-width / 2, -21],
      ]) {
        const box = { l: p.x + dx, r: p.x + dx + width, t: p.y + dy - 9, b: p.y + dy + 9 }
        if (
          box.l < 42 ||
          box.r > w - 6 ||
          box.t < 22 ||
          box.b > h - 34 ||
          (box.r > w - 67 && box.t < 135) ||
          occupied.some((a) => collision(a, box))
        )
          continue
        ctx.fillStyle = '#ffffffdf'
        ctx.fillRect(box.l, box.t, width, 18)
        ctx.fillStyle = '#243e50'
        ctx.fillText(name, box.l + 4, p.y + dy)
        occupied.push(box)
        break
      }
    }
    ctx.restore()
  }
  function marker(p, active) {
    const type = p.site.type
    const size = dots[type] * (w < 480 ? 0.82 : 1) + Math.min(2, Math.log2(scale / base) * 0.48)
    const disc = (r, fill, edge, width) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, 2 * Math.PI)
      ctx.fillStyle = fill
      ctx.fill()
      if (edge) {
        ctx.strokeStyle = edge
        ctx.lineWidth = width
        ctx.stroke()
      }
    }
    if (active) disc(size + 6, '#fff9', '#163c56', 2)
    if (type === 'priority' || type === 'subject') disc(size + 2, '#fff', '#c25e20', 1)
    disc(size, colours[type], 'white', 0.85)
    if (type === 'priority' || type === 'subject') disc(1.7, 'white')
  }
  function draw() {
    if (!w || !h) return
    background()
    for (const p of pixels) if (visible(p)) marker(p, false)
    for (const p of pixels)
      if (p.site.key === selection?.key || p.site.key === (cursor || over)) marker(p, true)
    labels()
    const magnitude = 10 ** Math.floor(Math.log10(90 / scale))
    const km = [5, 2, 1].find((i) => i * magnitude * scale <= 90) * magnitude
    const len = km * scale
    ctx.save()
    ctx.translate(market === 'US' && scale / base < 1.6 ? w / 2 - len / 2 - 18 : 0, 0)
    ctx.fillStyle = '#ffffffe8'
    ctx.fillRect(10, h - 37, len + 18, 28)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#435b6c'
    ctx.font = '550 10px Geist, sans-serif'
    ctx.fillText(`≈ ${km} km`, 18, h - 26)
    ctx.strokeStyle = '#435b6c'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(18, h - 18)
    ctx.lineTo(18, h - 15)
    ctx.lineTo(18 + len, h - 15)
    ctx.lineTo(18 + len, h - 18)
    ctx.stroke()
    ctx.restore()
    canvas.dataset.ready = 'true'
  }
  function adjust(factor, px = w / 2, py = h / 2, dx = 0, dy = 0) {
    const next = clamp(scale * factor, base, base * 160)
    auto = false
    const b = geo.frame
    x = clamp(x + (px - w / 2) * (1 / scale - 1 / next) - dx / next, b.left, b.right)
    y = clamp(y + (py - h / 2) * (1 / scale - 1 / next) - dy / next, b.top, b.bottom)
    scale = next
    refresh()
  }
  const local = (e) => {
    const b = canvas.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  const gesture = () => {
    const [p, q = p] = points.values()
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, span: Math.hypot(p.x - q.x, p.y - q.y) }
  }
  let start = null
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId, local(e))
    start = points.size === 1 ? local(e) : null
    canvas.classList.add('moving')
  }
  canvas.onpointermove = (e) => {
    const p = local(e)
    if (points.has(e.pointerId)) {
      const prev = gesture()
      points.set(e.pointerId, p)
      if (start && Math.hypot(start.x - p.x, start.y - p.y) < 4) return
      const anchor = start || prev
      start = null
      const next = gesture()
      adjust(
        prev.span > 0 ? next.span / prev.span : 1,
        anchor.x,
        anchor.y,
        next.x - anchor.x,
        next.y - anchor.y,
      )
      return
    }
    if (e.pointerType !== 'mouse') return
    const near = hitTest(pixels, p.x, p.y, 9)
    over = near[0]?.site.key || ''
    canvas.classList.toggle('over-marker', !!over)
    tip.hidden = !over
    if (over) {
      tip.innerHTML = tooltip(near[0].site, near.length)
      tip.style.left = clamp(p.x - tip.offsetWidth / 2, 6, w - tip.offsetWidth - 6) + 'px'
      tip.style.top = (p.y > tip.offsetHeight + 18 ? p.y - tip.offsetHeight - 14 : p.y + 14) + 'px'
    }
    schedule()
  }
  canvas.onpointerup = (e) => {
    if (!points.delete(e.pointerId)) return
    canvas.classList.remove('moving')
    if (start) {
      const p = local(e)
      if (Math.hypot(start.x - p.x, start.y - p.y) < 5) {
        const near = hitTest(pixels, p.x, p.y, e.pointerType === 'touch' ? 15 : 9)
        if (near.length) choose(near.map((r) => r.site))
      }
    }
    start = null
  }
  canvas.onpointercancel = (e) => {
    points.delete(e.pointerId)
    start = null
    canvas.classList.remove('moving')
  }
  canvas.onpointerleave = () => {
    tip.hidden = true
    over = ''
    schedule()
  }
  canvas.onwheel = (e) => {
    if (!e.ctrlKey && !e.metaKey && document.activeElement !== canvas) return
    if (scale === base && e.deltaY > 0 && !e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    const p = local(e)
    adjust(Math.exp(-clamp(e.deltaY, -100, 100) * 0.004), p.x, p.y)
  }
  canvas.ondblclick = (e) => {
    const p = local(e)
    adjust(2, p.x, p.y)
  }
  const zoom = () => adjust(1.65),
    reduce = () => adjust(1 / 1.65)
  root.querySelector('#map-plus').onclick = zoom
  root.querySelector('#map-minus').onclick = reduce
  root.querySelector('#map-home').onclick = focus
  canvas.onkeydown = (e) => {
    const move = {
      ArrowUp: () => adjust(1, w / 2, h / 2, 0, 60),
      ArrowDown: () => adjust(1, w / 2, h / 2, 0, -60),
      ArrowLeft: () => adjust(1, w / 2, h / 2, 60, 0),
      ArrowRight: () => adjust(1, w / 2, h / 2, -60, 0),
      Home: focus,
      '+': zoom,
      '=': zoom,
      '-': reduce,
    }
    if (Object.hasOwn(move, e.key)) {
      e.preventDefault()
      move[e.key]()
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  function restore(camera) {
    if (!camera || camera.auto) return
    auto = false
    x = camera.x
    y = camera.y
    scale = base * camera.zoom
    refresh()
  }
  return {
    set,
    restore,
    camera: () => ({ auto, x, y, zoom: scale / base }),
    highlight: (key) => {
      cursor = key
      schedule()
    },
    destroy: () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    },
  }
}
export { atlas, colours }
