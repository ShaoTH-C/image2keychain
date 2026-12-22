export const FAR = 1e6

export function resample(src, sw, sh, w, h, x0, y0, step) {
  const col = taps(sw, w, x0, step), row = taps(sh, h, y0, step)
  const mid = new Float32Array(w * sh), out = new Float32Array(w * h)
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      const a = col.from[x], k = x * col.size
      for (let j = 0; j < col.count[x]; j++) s += src[y * sw + a + j] * col.weight[k + j]
      mid[y * w + x] = s
    }
  }
  for (let y = 0; y < h; y++) {
    const a = row.from[y], k = y * row.size
    for (let j = 0; j < row.count[y]; j++) {
      const f = row.weight[k + j], line = (a + j) * w
      for (let x = 0; x < w; x++) out[y * w + x] += mid[line + x] * f
    }
  }
  return out
}

function taps(n, m, start, step) {
  const reach = Math.max(1, step), size = Math.ceil(reach) * 2 + 1
  const from = new Int32Array(m), count = new Int32Array(m), weight = new Float32Array(m * size)
  for (let i = 0; i < m; i++) {
    const c = start + i * step
    const lo = Math.ceil(c - reach), hi = Math.floor(c + reach)
    let total = 0
    for (let j = lo; j <= hi; j++) total += 1 - Math.abs(j - c) / reach
    const a = Math.max(0, lo), b = Math.min(n - 1, hi)
    from[i] = a
    count[i] = Math.max(0, b - a + 1)
    for (let j = a; j <= b; j++) weight[i * size + j - a] = (1 - Math.abs(j - c) / reach) / total
  }
  return { from, count, weight, size }
}

export function blur(src, w, h, sigma) {
  if (sigma < 0.2) return src
  const r = Math.ceil(sigma * 3), k = new Float32Array(r + 1)
  let total = 0
  for (let i = 0; i <= r; i++) {
    k[i] = Math.exp(-i * i / (2 * sigma * sigma))
    total += i ? 2 * k[i] : k[i]
  }
  for (let i = 0; i <= r; i++) k[i] /= total
  const mid = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      let s = src[i] * k[0]
      for (let j = 1; j <= r; j++) s += k[j] * ((x >= j ? src[i - j] : 0) + (x + j < w ? src[i + j] : 0))
      mid[i] = s
    }
  }
  for (let y = 0; y < h; y++) {
    const at = y * w
    for (let x = 0; x < w; x++) out[at + x] = mid[at + x] * k[0]
    for (let j = 1; j <= r; j++) {
      const f = k[j]
      if (y >= j) for (let x = 0, b = at - j * w; x < w; x++) out[at + x] += mid[b + x] * f
      if (y + j < h) for (let x = 0, b = at + j * w; x < w; x++) out[at + x] += mid[b + x] * f
    }
  }
  return out
}

// signed distance in cells, positive inside (Danielsson sweeps with sub-cell foot points)
export function distance(f, w, h) {
  const n = w * h
  const near = new Int32Array(n).fill(-1), best = new Float32Array(n).fill(Infinity)
  const fx = new Float32Array(n), fy = new Float32Array(n)
  let found = false
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const v = f[i] || -1e-6, inside = v > 0
      let tx = 0, ty = 0
      if (x > 0 && f[i - 1] > 0 !== inside) tx = -v / (v - f[i - 1])
      if (x < w - 1 && f[i + 1] > 0 !== inside) {
        const t = v / (v - f[i + 1])
        if (!tx || t < -tx) tx = t
      }
      if (y > 0 && f[i - w] > 0 !== inside) ty = -v / (v - f[i - w])
      if (y < h - 1 && f[i + w] > 0 !== inside) {
        const t = v / (v - f[i + w])
        if (!ty || t < -ty) ty = t
      }
      if (!tx && !ty) continue
      if (tx && ty) {
        const q = tx * tx + ty * ty, a = tx * ty * ty / q
        ty = ty * tx * tx / q
        tx = a
      }
      fx[i] = x + tx
      fy[i] = y + ty
      near[i] = i
      best[i] = tx * tx + ty * ty
      found = true
    }
  }
  const out = new Float32Array(n)
  if (!found) {
    for (let i = 0; i < n; i++) out[i] = f[i] > 0 ? FAR : -FAR
    return out
  }
  const pull = (i, x, y, j) => {
    const s = near[j]
    if (s < 0) return
    const dx = x - fx[s], dy = y - fy[s], d = dx * dx + dy * dy
    if (d < best[i]) {
      best[i] = d
      near[i] = s
    }
  }
  for (let y = 0; y < h; y++) {
    const at = y * w
    for (let x = 0; x < w; x++) {
      const i = at + x
      if (y > 0) {
        if (x > 0) pull(i, x, y, i - w - 1)
        pull(i, x, y, i - w)
        if (x < w - 1) pull(i, x, y, i - w + 1)
      }
      if (x > 0) pull(i, x, y, i - 1)
    }
    for (let x = w - 2; x >= 0; x--) pull(at + x, x, y, at + x + 1)
  }
  for (let y = h - 1; y >= 0; y--) {
    const at = y * w
    for (let x = w - 1; x >= 0; x--) {
      const i = at + x
      if (y < h - 1) {
        if (x < w - 1) pull(i, x, y, i + w + 1)
        pull(i, x, y, i + w)
        if (x > 0) pull(i, x, y, i + w - 1)
      }
      if (x < w - 1) pull(i, x, y, i + 1)
    }
    for (let x = 1; x < w; x++) pull(at + x, x, y, at + x - 1)
  }
  for (let i = 0; i < n; i++) out[i] = f[i] > 0 ? Math.sqrt(best[i]) : -Math.sqrt(best[i])
  return out
}

export function regions(f, w, h, inside = true) {
  const label = new Int32Array(w * h), stack = new Int32Array(w * h), list = []
  for (let s = 0; s < f.length; s++) {
    if (label[s] || f[s] > 0 !== inside) continue
    const id = list.length + 1
    let area = 0, edge = false, top = 0
    stack[top++] = s
    label[s] = id
    while (top) {
      const i = stack[--top], x = i % w
      area++
      if (x === 0 || x === w - 1 || i < w || i >= w * (h - 1)) edge = true
      if (x > 0 && !label[i - 1] && f[i - 1] > 0 === inside) label[stack[top++] = i - 1] = id
      if (x < w - 1 && !label[i + 1] && f[i + 1] > 0 === inside) label[stack[top++] = i + 1] = id
      if (i >= w && !label[i - w] && f[i - w] > 0 === inside) label[stack[top++] = i - w] = id
      if (i < w * (h - 1) && !label[i + w] && f[i + w] > 0 === inside) label[stack[top++] = i + w] = id
    }
    list.push({ area, edge })
  }
  return { label, list }
}

export function sample(f, w, h, x, y) {
  x = Math.min(Math.max(x, 0), w - 1.001)
  y = Math.min(Math.max(y, 0), h - 1.001)
  const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy, i = iy * w + ix
  return (f[i] * (1 - u) + f[i + 1] * u) * (1 - v) + (f[i + w] * (1 - u) + f[i + w + 1] * u) * v
}

export function blend(a, b, k) {
  const t = Math.max(k - Math.abs(a - b), 0) / k
  return Math.max(a, b) + t * t * k / 4
}
