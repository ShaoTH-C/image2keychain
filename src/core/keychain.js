import { resample, blur, distance, regions, sample, blend } from './field.js'
import { trace, simplify, area, circle } from './outline.js'
import { triangulate } from './triangulate.js'
import { subject, autoLevel, byLight, byColour, colours, meanColour, hex } from './picture.js'
import { extrude, check } from './solid.js'

export const NOZZLE = 0.4
export const FLOOR = 0.6
const RING_WALL = 2.2
const HANG = 0.3
const RIM = 0.6
const SOFT = 0.07
const DOT = 0.5
const PLA = 1.24

export const DEFAULTS = {
  mode: 'light', level: null, dark: null, count: null, raised: null,
  cut: true, shape: 'outline', holes: false,
  size: 45, margin: 2, smooth: null, specks: null, thicken: false,
  style: 'raised', base: 2.4, relief: 0.8,
  hole: 4, at: null, strokes: [],
}

export function maker(pic) {
  const kept = new Map()
  const once = (name, key, make) => {
    const k = JSON.stringify(key), old = kept.get(name)
    if (old && old.k === k) return old.v
    const v = make()
    kept.set(name, { k, v })
    return v
  }
  return options => build(pic, once, { ...DEFAULTS, ...options })
}

function build(pic, once, o) {
  const art = !!pic.back || pic.transparent
  const auto = once('level', 0, () => autoLevel(pic))
  const level = o.level ?? auto.level, dark = o.dark ?? auto.dark
  const smooth = o.smooth ?? (art ? 0.1 : 0.3), specks = o.specks ?? (art ? 0.1 : 1)

  const maskKey = [o.cut, o.holes, o.size, specks, o.strokes]
  const mask = once('mask', maskKey, () => dust(paint(subject(pic, o), pic, o.strokes.filter(s => s.add)), pic, o.size, specks))
  const box = once('box', maskKey, () => bounds(mask, pic.w, pic.h))
  if (!box) throw new Error('blank')

  let palette = null, raised = null, cover
  if (o.mode === 'colour') {
    palette = once('palette', [maskKey, o.count], () => colours(pic, mask, o.count))
    raised = (o.raised ?? palette.list.map((_, k) => k).filter(k => k || palette.k === 1)).filter(k => k < palette.k)
  }
  const coverKey = [maskKey, o.mode, level, dark, o.count, raised]
  cover = once('cover', coverKey, () => paint(raised ? byColour(palette.label, raised) : byLight(pic, mask, { level, dark }), pic, o.strokes))

  const tint = once('tint', coverKey, () => {
    const rest = Float32Array.from(mask, (v, i) => (v > 0.9 && cover[i] < 0.1 ? 1 : 0))
    const share = rest.reduce((s, v) => s + v, 0) / mask.reduce((s, v) => s + v, 0)
    const top = meanColour(pic, cover)
    const under = share > 0.08 ? meanColour(pic, rest) : pic.back ? hex(pic.back.rgb) : meanColour(pic, rest)
    return { top, under }
  })

  // millimetres from here on, origin in the middle of the subject, y up
  const wide = box.x1 - box.x0 + 1, tall = box.y1 - box.y0 + 1
  const midX = (box.x0 + box.x1) / 2, midY = (box.y0 + box.y1) / 2
  const crop = o.shape === 'circle' && !pic.transparent && wide * tall > pic.w * pic.h * 0.98
  const px = o.size / (crop ? Math.min(wide, tall) : Math.max(wide, tall))
  const R = o.hole / 2, tab = R + RING_WALL

  const baseKey = [maskKey, o.shape, o.margin]
  const form = once('form', baseKey, () => {
    if (o.shape === 'rect') return plate(wide * px / 2 + o.margin, tall * px / 2 + o.margin, o.margin + 1.5)
    if (o.shape === 'circle') return disc(crop ? Math.min(wide, tall) * px / 2 : reachFrom(mask, pic, midX, midY) * px + o.margin)
    return hug(mask, pic, midX, midY, px, wide * px / 2, tall * px / 2, o)
  })

  const pad = o.hole + HANG + RING_WALL + 1.5
  const ex = form.x + pad, ey = form.y + pad
  const cell = Math.min(0.2, Math.max(0.06, 2 * Math.max(ex, ey) / 760))
  const w = Math.ceil(2 * ex / cell) + 1, h = Math.ceil(2 * ey / cell) + 1
  const gridKey = [baseKey, o.hole, coverKey]

  const X = i => i * cell - ex, Y = j => ey - j * cell
  const inkKey = [gridKey, smooth, specks]
  const raw = once('raw', gridKey, () => resample(cover, pic.w, pic.h, w, h, midX - ex / px, midY - ey / px, cell / px))
  const ink = once('ink', inkKey, () => scale(distance(tidy(blur(raw, w, h, smooth / cell), w, h, cell, specks), w, h), cell))
  const flatBase = once('flatBase', gridKey, () => {
    const f = new Float32Array(w * h)
    for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) f[i] = form.at(X(k), Y(j))
    return f
  })

  const hole = place(form, o.at && [o.at[0] * o.size, o.at[1] * o.size], R + HANG)
  const base = new Float32Array(w * h), limit = new Float32Array(w * h)
  const rim = crop ? o.margin : RIM
  for (let j = 0, i = 0; j < h; j++) {
    for (let k = 0; k < w; k++, i++) {
      const dx = X(k) - hole[0], dy = Y(j) - hole[1], d = Math.sqrt(dx * dx + dy * dy)
      base[i] = blend(flatBase[i], tab - d, 3)
      limit[i] = Math.min(base[i] - rim, d - R - 1)
    }
  }

  // before smoothing, which wipes out thin lines (in photos it should, that is noise)
  const detail = art ? once('detail', [gridKey, specks], () => scale(distance(tidy(blur(raw, w, h, SOFT / cell), w, h, cell, specks, 0.28), w, h), cell)) : ink
  let slim = tooThin(least(detail, limit), w, h, cell, art ? 0.045 : 0)
  let top = least(ink, limit)
  for (let pass = 0; o.thicken && slim.count && pass < 3; pass++) {
    top = least(most(top, widen(pass ? top : detail, slim.field, w, h, cell, 0.05 + pass * 0.06)), limit)
    slim = tooThin(top, w, h, cell)
  }

  const tol = 10
  const baseRings = trace(base, w, h, -ex, ey, cell), topRings = trace(top, w, h, -ex, ey, cell)
  const rings = simplify([...baseRings, ...topRings], tol)
  const under = rings.slice(0, baseRings.length), upper = rings.slice(baseRings.length)
  const eye = circle(hole[0], hole[1], R, 96)
  if (!under.length) throw new Error('blank')

  const net = triangulate([
    ...under.map(points => ({ points, bit: 1 })),
    { points: eye, bit: 1 },
    ...upper.map(points => ({ points, bit: 2 })),
  ])
  const um = v => Math.round(v * 1000)
  const flat = o.style === 'flat'
  const H = um(o.base), step = um(flat ? Math.min(o.relief, o.base - FLOOR) : o.relief)
  const span = extent(under)
  const shift = [Math.round((span.x0 + span.x1) / 2), Math.round((span.y0 + span.y1) / 2)]
  const [floor, roof] = flat ? [H - step, H] : [H, H + step]
  const parts = { base: extrude(net, l => (l === 0 ? null : [0, flat && l === 3 ? floor : H]), shift) }
  if (upper.length) parts.top = extrude(net, l => (l === 3 ? [floor, roof] : null), shift)
  parts.single = flat || !upper.length ? parts.base : extrude(net, l => (l === 0 ? null : [0, l === 3 ? roof : H]), shift)

  const sum = list => list.reduce((s, r) => s + area(r), 0) / 1e6
  const plan = sum(under) + area(eye) / 1e6, lifted = sum(upper)
  const want = {
    base: plan * H / 1000 - (flat ? lifted * step / 1000 : 0),
    top: lifted * step / 1000,
    single: plan * H / 1000 + (flat ? -1 : 1) * lifted * step / 1000,
  }
  for (const [name, mesh] of Object.entries(parts)) {
    const c = check(mesh)
    if (!c.closed || !c.outward || Math.abs(c.volume - want[name]) > 1e-4 * want[name] + 1e-3) throw new Error('mesh')
  }

  return {
    parts,
    plan: {
      base: under, top: upper,
      hole: { x: hole[0], y: hole[1], r: R, edge: sample(base, w, h, (hole[0] + ex) / cell, (ey - hole[1]) / cell) },
      thin: slim.count ? trace(slim.field, w, h, -ex, ey, cell) : [],
      box: { x0: span.x0 / 1000, x1: span.x1 / 1000, y0: span.y0 / 1000, y1: span.y1 / 1000 },
      picture: { x: -(midX + 0.5) * px, y: (midY + 0.5) * px, w: pic.w * px, h: pic.h * px },
    },
    shift: [shift[0] / 1000, shift[1] / 1000],
    size: [(span.x1 - span.x0) / 1000, (span.y1 - span.y0) / 1000, (upper.length ? roof : H) / 1000],
    grams: (want.base + want.top) / 1000 * PLA,
    thin: slim.count,
    empty: !upper.length,
    used: { level, dark, smooth, specks, cut: o.cut && !!pic.back, plain: !!pic.back, transparent: pic.transparent, raised },
    palette: palette && palette.list,
    moreColours: !!palette?.more,
    tint,
  }
}

const scale = (f, k) => f.map(v => v * k)

function least(a, b) {
  const out = new Float32Array(a.length)
  for (let i = 0; i < out.length; i++) out[i] = a[i] < b[i] ? a[i] : b[i]
  return out
}

function most(a, b) {
  const out = new Float32Array(a.length)
  for (let i = 0; i < out.length; i++) out[i] = a[i] > b[i] ? a[i] : b[i]
  return out
}

function bounds(mask, w, h) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x] < 0.5) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 < 0 ? null : { x0, x1, y0, y1 }
}

function extent(rings) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i])
      y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1])
    }
  }
  return { x0, x1, y0, y1 }
}

function paint(field, { w, h }, strokes) {
  if (!strokes.length) return field
  const out = Float32Array.from(field)
  for (const { points, r, add } of strokes) {
    for (let k = 0; k < points.length; k += 2) {
      const ax = points[k], ay = points[k + 1], bx = points[k + 2] ?? ax, by = points[k + 3] ?? ay
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r))
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + r))
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const t = len ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)) : 0
          const c = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x - ax - t * dx, y - ay - t * dy)))
          const i = y * w + x
          if (c > 0) out[i] = add ? Math.max(out[i], c) : Math.min(out[i], 1 - c)
        }
      }
    }
  }
  return out
}

function dust(mask, { w, h }, size, specks) {
  const box = bounds(mask, w, h)
  if (!box) return mask
  const px = size / Math.max(box.x1 - box.x0 + 1, box.y1 - box.y0 + 1)
  const f = mask.map(v => v - 0.499)
  const { label, list } = regions(f, w, h)
  if (list.length < 2) return mask
  const small = list.map(r => r.area * px * px < specks)
  if (!small.includes(true) || !small.includes(false)) return mask
  return mask.map((v, i) => (label[i] && small[label[i] - 1] ? 0 : v))
}

function tidy(cover, w, h, cell, specks, level = 0.5) {
  const f = cover.map(v => v - level)
  for (const inside of [true, false]) {
    const { label, list } = regions(f, w, h, inside)
    const drop = list.map(r => !r.edge && r.area * cell * cell < specks)
    if (!drop.includes(true)) continue
    const long = lengths(label, list.length, w)
    for (let i = 0; i < f.length; i++) {
      const k = label[i] - 1
      if (k >= 0 && drop[k] && !(inside && long[k] * cell > 3 * Math.sqrt(specks))) f[i] = inside ? -0.5 : 0.5
    }
  }
  return f
}

function lengths(label, count, w) {
  const x0 = new Int32Array(count).fill(1e9), x1 = new Int32Array(count).fill(-1), y0 = new Int32Array(count).fill(1e9), y1 = new Int32Array(count).fill(-1)
  for (let i = 0; i < label.length; i++) {
    const k = label[i] - 1
    if (k < 0) continue
    const x = i % w, y = (i - x) / w
    if (x < x0[k]) x0[k] = x
    if (x > x1[k]) x1[k] = x
    if (y < y0[k]) y0[k] = y
    if (y > y1[k]) y1[k] = y
  }
  return Array.from({ length: count }, (_, k) => Math.hypot(x1[k] - x0[k], y1[k] - y0[k]))
}

// thin is more than 0.6 mm away from where a nozzle-wide circle fits
// fat: how much wider than the drawing the field is, on each side
function tooThin(f, w, h, cell, fat = 0) {
  const r = NOZZLE / 2 - 0.015 + fat
  const d = distance(f.map(v => v - r), w, h)
  const field = f.map((v, i) => Math.min(v, -d[i] * cell - r - 0.05))
  const { label, list } = regions(field, w, h), pieces = regions(f, w, h)
  const tiny = pieces.list.map(p => 2 * Math.sqrt(p.area * cell * cell / Math.PI) - 2 * fat < DOT)
  // corner tips are fine, a bar joining two wide parts is not
  const bad = new Uint8Array(list.length), rims = list.map(() => new Set())
  const near = [-w - 1, -w, 1 - w, -1, 1, w - 1, w, w + 1]
  for (let i = 0; i < f.length; i++) {
    const k = label[i] - 1
    if (k < 0 || tiny[pieces.label[i] - 1]) continue
    if (-d[i] * cell - r > 0.6) bad[k] = 1
    for (const n of near) if (f[i + n] > 0 && !label[i + n]) rims[k].add(i + n)
  }
  rims.forEach((rim, k) => { if (!bad[k] && patches(rim, near) > 1) bad[k] = 1 })
  let count = tiny.filter(Boolean).length
  for (const b of bad) count += b
  for (let i = 0; i < f.length; i++) {
    if (tiny[pieces.label[i] - 1]) field[i] = f[i]
    else if (label[i] && !bad[label[i] - 1]) field[i] = -1
  }
  return { field, count }
}

function patches(cells, near) {
  const left = new Set(cells)
  let n = 0
  for (const start of cells) {
    if (!left.delete(start)) continue
    const stack = [start]
    n++
    while (stack.length) {
      const i = stack.pop()
      for (const s of near) if (left.delete(i + s)) stack.push(i + s)
    }
  }
  return n
}

function widen(f, slim, w, h, cell, extra) {
  const spine = new Float32Array(w * h)
  for (let i = w; i < spine.length - w; i++) {
    if (slim[i] > 0) spine[i] = Math.max(0, 1 - Math.hypot(f[i + 1] - f[i - 1], f[i + w] - f[i - w]) / (2 * cell))
  }
  // blurred, the 0.054 line runs 1.8 to 2 cells to either side of the spine
  const d = distance(blur(spine, w, h, 1).map(v => v - 0.054), w, h)
  return d.map(v => NOZZLE / 2 + extra + (v - 1.75) * cell)
}

function plate(x, y, r) {
  r = Math.min(r, x, y)
  return {
    x, y,
    at(px, py) {
      const dx = Math.abs(px) - x + r, dy = Math.abs(py) - y + r
      return r - Math.min(Math.max(dx, dy), 0) - Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2)
    },
  }
}

const disc = r => ({ x: r, y: r, at: (x, y) => r - Math.sqrt(x * x + y * y) })

function reachFrom(mask, { w, h }, cx, cy) {
  let far = 0
  for (let i = 0; i < w * h; i++) if (mask[i] >= 0.5) far = Math.max(far, Math.hypot(i % w - cx, Math.floor(i / w) - cy))
  return far + 0.5
}

function hug(mask, pic, midX, midY, px, hx, hy, { margin, holes }) {
  const most = 12, ex = hx + margin + most + 2, ey = hy + margin + most + 2
  const cell = Math.max(0.2, 2 * Math.max(ex, ey) / 420)
  const w = Math.ceil(2 * ex / cell) + 1, h = Math.ceil(2 * ey / cell) + 1
  const cover = resample(mask, pic.w, pic.h, w, h, midX - ex / px, midY - ey / px, cell / px)
  // low, a hairline covers little of these coarse cells
  const near = distance(cover.map(v => v - 0.2), w, h)
  let f = null
  for (const c of [1.5, 3, 5, 8, most]) {
    const wide = distance(near.map(v => v * cell + margin + c), w, h).map(v => v * cell - c)
    if (regions(wide, w, h).list.length === 1) { f = wide; break }
  }
  f ??= hull(near, w, h).map(v => v * cell + margin)
  const gaps = regions(f, w, h, false)
  f = f.map((v, i) => (gaps.label[i] && !gaps.list[gaps.label[i] - 1].edge ? 0.5 : v))
  if (holes) {
    const open = near.map(v => v * cell + margin), eyes = regions(open, w, h, false)
    const keep = eyes.list.map(r => !r.edge && r.area * cell * cell > 3)
    const cut = f.map((v, i) => (eyes.label[i] && !keep[eyes.label[i] - 1] ? v : Math.min(v, open[i])))
    if (regions(cut, w, h).list.length === 1) f = cut
  }
  f = distance(f, w, h).map(v => v * cell)
  return { x: hx + margin + 1, y: hy + margin + 1, at: (x, y) => sample(f, w, h, (x + ex) / cell, (ey - y) / cell) }
}

function hull(f, w, h) {
  const pts = []
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1
    for (let x = 0; x < w; x++) if (f[y * w + x] > 0) { if (a < 0) a = x; b = x }
    if (a >= 0) pts.push([a, y], [b, y])
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = list => {
    const out = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2)
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  const ring = [...half(pts), ...half(pts.reverse())]
  const out = new Float32Array(w * h)
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      let d = Infinity
      for (let k = 0; k < ring.length; k++) {
        const [ax, ay] = ring[k], [bx, by] = ring[(k + 1) % ring.length]
        const len = Math.hypot(bx - ax, by - ay)
        if (len) d = Math.min(d, ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / len)
      }
      out[i] = d
    }
  }
  return out
}

function place(form, want, reach) {
  if (!want) {
    let sx = 0, n = 0
    for (let y = -form.y; y <= form.y; y += 0.5) for (let x = -form.x; x <= form.x; x += 0.5) if (form.at(x, y) > 0) { sx += x; n++ }
    const x = n ? sx / n : 0
    let y = form.y + reach + 1
    while (y > -form.y && form.at(x, y) < -reach) y -= 0.05
    return [x, y]
  }
  let x = Math.min(Math.max(want[0], -form.x - 8), form.x + 8), y = Math.min(Math.max(want[1], -form.y - 8), form.y + 8)
  for (let k = 0; k < 40; k++) {
    const miss = -reach - form.at(x, y)
    if (miss <= 0.01) break
    const gx = form.at(x + 0.2, y) - form.at(x - 0.2, y), gy = form.at(x, y + 0.2) - form.at(x, y - 0.2), g = Math.hypot(gx, gy) || 1
    x += gx / g * miss
    y += gy / g * miss
  }
  return [x, y]
}
