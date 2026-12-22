import { t } from './text.js'

const NS = 'http://www.w3.org/2000/svg'

function make(tag, attrs = {}, parent) {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  parent?.append(el)
  return el
}

const path = rings => rings.map(r => {
  let d = `M${r[0]} ${r[1]}`
  for (let i = 2; i < r.length; i += 2) d += `L${r[i]} ${r[i + 1]}`
  return d + 'Z'
}).join('')

export function createPlan(root, { onHole, onStroke }) {
  const svg = make('svg', { role: 'group' })
  root.prepend(svg)
  const mat = make('path', { class: 'mat' }, svg)
  const world = make('g', {}, svg)
  const base = make('path', { class: 'base', 'fill-rule': 'evenodd' }, world)
  const top = make('path', { class: 'top', 'fill-rule': 'evenodd' }, world)
  const photo = make('image', { class: 'photo', preserveAspectRatio: 'none' }, world)
  const thin = make('path', { class: 'thin', 'fill-rule': 'evenodd' }, world)
  const frame = make('rect', { class: 'frame' }, world)
  const wet = make('path', { class: 'wet' }, world)
  const dims = make('g', { class: 'dims' }, svg)
  const grip = make('g', { class: 'grip', tabindex: '0', role: 'button' }, svg)
  make('circle', { class: 'reach', r: 24 }, grip)
  const eye = make('circle', { class: 'eye' }, grip)
  const hint = make('g', { class: 'hint' }, svg)
  const plate = make('rect', { rx: 6, height: 24 }, hint)
  const words = make('text', { y: 16 }, hint)
  const cursor = make('circle', { class: 'cursor' }, svg)

  let result = null, view = null, held = null, tool = 'move', brush = 2.5, stroke = null, used = false, pixels = 1

  const screen = (x, y) => [view.x + x * view.s, view.y - y * view.s]
  const mm = e => {
    const box = svg.getBoundingClientRect()
    return [(e.clientX - box.left - view.x) / view.s, (view.y - e.clientY + box.top) / view.s]
  }

  function layout() {
    const W = root.clientWidth, H = root.clientHeight
    if (!result || !W || !H) return
    const { x0, x1, y0, y1 } = result.plan.box
    const s = Math.min((W - 92) / (x1 - x0), (H - 92) / (y1 - y0), 14)
    view = { s, W, H, x: W / 2 + 14 - (x0 + x1) / 2 * s, y: H / 2 - 12 + (y0 + y1) / 2 * s }
  }

  function draw() {
    if (!result) return
    if (!held) layout()
    if (!view) return
    const { plan } = result, { s, W, H } = view
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    world.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${s / 1000} ${-s / 1000})`)
    const lines = []
    for (let x = view.x % (10 * s); x < W; x += 10 * s) lines.push(`M${x.toFixed(1)} 0V${H}`)
    for (let y = view.y % (10 * s); y < H; y += 10 * s) lines.push(`M0 ${y.toFixed(1)}H${W}`)
    mat.setAttribute('d', lines.join(''))
    base.setAttribute('d', path(plan.base))
    top.setAttribute('d', path(plan.top))
    thin.setAttribute('d', path(plan.thin))
    const p = plan.picture
    for (const [k, v] of Object.entries({ x: p.x * 1000, y: -p.y * 1000, width: p.w * 1000, height: p.h * 1000, transform: 'scale(1 -1)' })) {
      photo.setAttribute(k, v)
      frame.setAttribute(k, v)
    }
    ruler(plan.box)
    ring(held ?? plan.hole)
  }

  function ring({ x, y }) {
    const [px, py] = screen(x, y), r = result.plan.hole.r * view.s
    grip.setAttribute('transform', `translate(${px} ${py})`)
    eye.setAttribute('r', r)
    const wide = words.getComputedTextLength() + 20
    plate.setAttribute('width', wide)
    words.setAttribute('x', 10)
    const right = px + r + 14 + wide < view.W
    hint.setAttribute('transform', `translate(${right ? px + r + 14 : px - r - 14 - wide} ${py - 12})`)
  }

  function ruler({ x0, x1, y0, y1 }) {
    dims.replaceChildren()
    const [l, b] = screen(x0, y0), [r, u] = screen(x1, y1), y = b + 20, x = l - 20
    make('path', { d: `M${l} ${y}H${r}M${l} ${b + 6}V${y + 5}M${r} ${b + 6}V${y + 5}M${x} ${u}V${b}M${x - 5} ${u}H${l - 6}M${x - 5} ${b}H${l - 6}` }, dims)
    make('text', { x: (l + r) / 2, y: y + 17, 'text-anchor': 'middle' }, dims).textContent = `${(x1 - x0).toFixed(1)} mm`
    make('text', { transform: `translate(${x - 8} ${(u + b) / 2}) rotate(-90)`, 'text-anchor': 'middle' }, dims).textContent = `${(y1 - y0).toFixed(1)} mm`
  }

  const dismiss = () => {
    used = true
    hint.classList.add('gone')
  }

  svg.addEventListener('pointerdown', e => {
    if (!result || e.button) return
    const [x, y] = mm(e)
    if (tool === 'move') {
      const { hole } = result.plan
      if (Math.hypot(x - hole.x, y - hole.y) * view.s > Math.max(26, hole.r * view.s + 8)) return
      held = { x: hole.x, y: hole.y, dx: hole.x - x, dy: hole.y - y }
      dismiss()
    } else {
      stroke = [x, y]
      trail()
    }
    svg.setPointerCapture(e.pointerId)
    svg.classList.add('busy')
  })
  svg.addEventListener('pointermove', e => {
    if (!view) return
    const [x, y] = mm(e)
    if (held) {
      held.x = x + held.dx
      held.y = y + held.dy
      onHole([held.x, held.y])
    } else if (stroke) {
      stroke.push(x, y)
      trail()
    }
    if (tool !== 'move') {
      const [cx, cy] = screen(x, y)
      for (const [k, v] of Object.entries({ cx, cy, r: brush / 2 * view.s })) cursor.setAttribute(k, v)
    }
  })
  const drop = () => {
    svg.classList.remove('busy')
    if (held) {
      held = null
      draw()
    }
    if (stroke) {
      const p = result.plan.picture, k = pixels / p.w, points = stroke.map((v, i) => Math.round((i % 2 ? p.y - v : v - p.x) * k * 10) / 10)
      stroke = null
      onStroke({ points, r: brush / 2 * k, add: tool === 'add' })
    }
  }
  svg.addEventListener('pointerup', drop)
  svg.addEventListener('pointercancel', drop)

  grip.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, 0.5], ArrowDown: [0, -0.5] }[e.key]
    if (!step || !result) return
    e.preventDefault()
    dismiss()
    onHole([result.plan.hole.x + step[0], result.plan.hole.y + step[1]])
  })

  function trail() {
    wet.setAttribute('d', `M${stroke[0] * 1000} ${stroke[1] * 1000}` + stroke.slice(2).reduce((d, v, i) => d + (i % 2 ? ` ${v * 1000}` : `L${v * 1000}`), '') + 'l0 1')
    wet.setAttribute('stroke-width', brush * 1000)
  }

  new ResizeObserver(draw).observe(root)

  return {
    show(next) {
      result = next
      if (!stroke) wet.setAttribute('d', '')
      draw()
      if (held) ring(result.plan.hole)
    },
    picture(url, width) {
      photo.setAttribute('href', url)
      pixels = width
    },
    tool(name) {
      tool = name
      svg.dataset.tool = name
      hint.classList.toggle('gone', used || name !== 'move')
    },
    brush(size) { brush = size },
    peek(on) { svg.classList.toggle('peek', on) },
    label() {
      words.textContent = t('dragHole')
      grip.setAttribute('aria-label', t('hole'))
      draw()
    },
  }
}
