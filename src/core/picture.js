const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})
const root = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)

export function toLab(r, g, b) {
  r = LINEAR[r]; g = LINEAR[g]; b = LINEAR[b]
  const x = root((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505)
  const y = root(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = root((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

export function read(rgba, w, h) {
  const n = w * h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), alpha = new Float32Array(n)
  const seen = new Map()
  let clear = 0
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]
    const key = r << 16 | g << 8 | b
    let c = seen.get(key)
    if (!c) seen.set(key, c = toLab(r, g, b))
    L[i] = c[0]; A[i] = c[1]; B[i] = c[2]
    alpha[i] = rgba[i * 4 + 3] / 255
    if (alpha[i] < 0.5) clear++
  }
  const pic = { w, h, rgba, L, A, B, alpha, transparent: clear > n * 0.005 }
  pic.back = pic.transparent ? null : plainBackground(pic)
  return pic
}

function plainBackground({ w, h, rgba, L, A, B }) {
  const rim = []
  for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) rim.push(y * w, y * w + w - 1)
  const mid = c => {
    const v = rim.map(i => rgba[i * 4 + c]).sort((a, b) => a - b)
    return v[v.length >> 1]
  }
  const rgb = [mid(0), mid(1), mid(2)], lab = toLab(...rgb)
  const same = rim.filter(i => Math.hypot(L[i] - lab[0], A[i] - lab[1], B[i] - lab[2]) < 10).length
  return same > rim.length * 0.6 ? { rgb, lab } : null
}

export function subject(pic, { cut, holes, reach = 14 }) {
  const { w, h, L, A, B, alpha, back, transparent } = pic
  if (transparent) return alpha
  const out = new Float32Array(w * h).fill(1)
  if (!cut || !back) return out
  const [l, a, b] = back.lab
  const like = i => (L[i] - l) ** 2 + (A[i] - a) ** 2 + (B[i] - b) ** 2 < reach * reach
  if (holes) {
    for (let i = 0; i < out.length; i++) if (like(i)) out[i] = 0
    return out
  }
  const stack = []
  const visit = i => {
    if (out[i] && like(i)) {
      out[i] = 0
      stack.push(i)
    }
  }
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1) }
  while (stack.length) {
    const i = stack.pop(), x = i % w
    if (x) visit(i - 1)
    if (x < w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < w * (h - 1)) visit(i + w)
  }
  return out
}

export function autoLevel(pic) {
  const { L, alpha, back } = pic, bins = new Float64Array(101)
  let total = 0, sum = 0
  for (let i = 0; i < L.length; i++) {
    if (alpha[i] < 0.5) continue
    const v = Math.round(Math.min(100, Math.max(0, L[i])))
    bins[v]++
    total++
    sum += v
  }
  let best = -1, level = 50, darker = 0, meanDark = 0, meanLight = 0
  for (let t = 0, n = 0, s = 0; t < 100; t++) {
    n += bins[t]
    s += t * bins[t]
    if (!n || n === total) continue
    const a = s / n, b = (sum - s) / (total - n), gain = n * (total - n) * (b - a) ** 2
    if (gain > best) {
      best = gain
      level = Math.round((a + b) / 2)
      darker = n / total
      meanDark = a
      meanLight = b
    }
  }
  if (best < 0 || meanLight - meanDark < 15) return { level: 100, dark: true }
  return { level, dark: back ? back.lab[0] > 50 : pic.transparent ? darker <= 0.6 : true }
}

export function byLight(pic, mask, { level, dark }) {
  const { L } = pic, out = new Float32Array(L.length)
  if (level >= 100 && dark || level <= 0 && !dark) return mask
  for (let i = 0; i < out.length; i++) {
    const v = 0.5 + (dark ? level - L[i] : L[i] - level) / 20
    out[i] = v <= 0 ? 0 : Math.min(v, 1) * mask[i]
  }
  return out
}

// a soft edge between two colours would count as a third, so only flat areas do
export function colours(pic, mask, want) {
  const { w, h, rgba, L, A, B } = pic, n = w * h
  const flat = new Uint8Array(n)
  let flats = 0, solid = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (mask[i] < 0.5) continue
      solid++
      let even = true
      for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, y ? i - w : i, y < h - 1 ? i + w : i]) {
        if (mask[j] < 0.5 || (L[i] - L[j]) ** 2 + (A[i] - A[j]) ** 2 + (B[i] - B[j]) ** 2 > 36) { even = false; break }
      }
      if (even) { flat[i] = 1; flats++ }
    }
  }
  const usable = flats > solid * 0.1

  const bins = new Map()
  for (let i = 0; i < n; i++) {
    if (mask[i] < 0.5 || usable && !flat[i]) continue
    const key = rgba[i * 4] >> 3 << 10 | rgba[i * 4 + 1] >> 3 << 5 | rgba[i * 4 + 2] >> 3
    let c = bins.get(key)
    if (!c) bins.set(key, c = { n: 0, L: 0, A: 0, B: 0, r: 0, g: 0, b: 0 })
    c.n++
    c.L += L[i]; c.A += A[i]; c.B += B[i]
    c.r += rgba[i * 4]; c.g += rgba[i * 4 + 1]; c.b += rgba[i * 4 + 2]
  }
  const pts = [...bins.values()].map(c => ({ n: c.n, L: c.L / c.n, A: c.A / c.n, B: c.B / c.n, r: c.r / c.n, g: c.g / c.n, b: c.b / c.n }))
  if (!pts.length) return { list: [], label: new Int8Array(n).fill(-1), k: 0 }

  let fit
  if (want) fit = cluster(pts, want)
  else for (let k = 1; k <= 6; k++) {
    fit = cluster(pts, k)
    if (fit.error < 7) break
  }

  const order = fit.centres.map((c, i) => i).filter(i => fit.centres[i].n).sort((a, b) => fit.centres[b].n - fit.centres[a].n)
  const centres = order.map(i => fit.centres[i])
  const label = new Int8Array(n).fill(-1)
  const pick = (i, from) => {
    let best = Infinity, at = -1
    for (const k of from) {
      const c = centres[k], d = (L[i] - c.L) ** 2 + (A[i] - c.A) ** 2 + (B[i] - c.B) ** 2
      if (d < best) { best = d; at = k }
    }
    return at
  }
  const all = centres.map((_, k) => k)
  for (let i = 0; i < n; i++) if (mask[i] >= 0.5 && (flat[i] || !usable)) label[i] = pick(i, all)
  if (usable) {
    const edge = new Int8Array(n).fill(-1)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (mask[i] < 0.5 || flat[i]) continue
        const near = new Set()
        for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) {
          for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) if (flat[v * w + u]) near.add(label[v * w + u])
        }
        edge[i] = pick(i, near.size ? near : all)
      }
    }
    for (let i = 0; i < n; i++) if (edge[i] >= 0) label[i] = edge[i]
  }
  const count = centres.map(() => 0)
  for (let i = 0; i < n; i++) if (label[i] >= 0) count[label[i]]++
  return { list: centres.map((c, k) => ({ hex: hex([c.r, c.g, c.b]), share: count[k] / solid })), label, k: centres.length, more: pts.length > centres.length }
}

function cluster(pts, k) {
  const dist = (p, c) => (p.L - c.L) ** 2 + (p.A - c.A) ** 2 + (p.B - c.B) ** 2
  const centres = [pts.reduce((a, b) => (b.n > a.n ? b : a))].map(c => ({ ...c }))
  while (centres.length < k) {
    let best = -1, at = null
    for (const p of pts) {
      const d = Math.min(...centres.map(c => dist(p, c))) * Math.sqrt(p.n)
      if (d > best) { best = d; at = p }
    }
    if (best <= 0) break
    centres.push({ ...at })
  }
  let error = 0
  for (let round = 0; round < 25; round++) {
    const sum = centres.map(() => ({ n: 0, L: 0, A: 0, B: 0, r: 0, g: 0, b: 0 }))
    let total = 0, off = 0
    for (const p of pts) {
      let at = 0, best = Infinity
      centres.forEach((c, i) => {
        const d = dist(p, c)
        if (d < best) { best = d; at = i }
      })
      for (const key of ['L', 'A', 'B', 'r', 'g', 'b']) sum[at][key] += p[key] * p.n
      sum[at].n += p.n
      total += p.n
      off += best * p.n
    }
    error = Math.sqrt(off / total)
    let moved = 0
    sum.forEach((s, i) => {
      if (!s.n) { centres[i].n = 0; return }
      const c = { n: s.n }
      for (const key of ['L', 'A', 'B', 'r', 'g', 'b']) c[key] = s[key] / s.n
      moved += dist(c, centres[i])
      centres[i] = c
    })
    if (moved < 0.01) break
  }
  return { centres, error }
}

export function byColour(label, raised) {
  return Float32Array.from(label, k => (k >= 0 && raised.includes(k) ? 1 : 0))
}

export function meanColour(pic, weight) {
  let n = 0, r = 0, g = 0, b = 0
  for (let i = 0; i < weight.length; i++) {
    const v = weight[i]
    if (v < 0.9) continue
    n++
    r += LINEAR[pic.rgba[i * 4]]
    g += LINEAR[pic.rgba[i * 4 + 1]]
    b += LINEAR[pic.rgba[i * 4 + 2]]
  }
  if (!n) return null
  const back = c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
  return hex([back(r / n), back(g / n), back(b / n)])
}

export { hex }
