// points in whole micrometres, y up, outer rings counter-clockwise, holes clockwise

const TOP = 0, RIGHT = 1, BOTTOM = 2, LEFT = 3

// 1 top left, 2 top right, 4 bottom right, 8 bottom left
const PATHS = [
  [], [LEFT, TOP], [TOP, RIGHT], [LEFT, RIGHT],
  [RIGHT, BOTTOM], null, [TOP, BOTTOM], [LEFT, BOTTOM],
  [BOTTOM, LEFT], [BOTTOM, TOP], null, [BOTTOM, RIGHT],
  [RIGHT, LEFT], [RIGHT, TOP], [TOP, LEFT], [],
]
const SADDLE = {
  5: { apart: [LEFT, TOP, RIGHT, BOTTOM], joined: [RIGHT, TOP, LEFT, BOTTOM] },
  10: { apart: [TOP, RIGHT, BOTTOM, LEFT], joined: [TOP, LEFT, BOTTOM, RIGHT] },
}

export function trace(field, w, h, toX, toY, scale) {
  // off the grid nodes, or two rings could meet there after rounding
  const gap = 0.03 * scale
  const f = field.map(v => (v > 0 ? Math.max(v, gap) : Math.min(v, -gap)))
  for (let x = 0; x < w; x++) f[x] = f[(h - 1) * w + x] = -1
  for (let y = 0; y < h; y++) f[y * w] = f[y * w + w - 1] = -1

  const next = new Int32Array(w * h * 2).fill(-1)
  const starts = []
  const edge = (i, side) => side === TOP ? i * 2 : side === LEFT ? i * 2 + 1 : side === RIGHT ? i * 2 + 3 : (i + w) * 2
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x
      const a = f[i], b = f[i + 1], c = f[i + w + 1], d = f[i + w]
      const code = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0)
      if (code === 0 || code === 15) continue
      const path = PATHS[code] || SADDLE[code][a + b + c + d > 0 ? 'joined' : 'apart']
      for (let k = 0; k < path.length; k += 2) {
        const from = edge(i, path[k])
        next[from] = edge(i, path[k + 1])
        starts.push(from)
      }
    }
  }

  const rings = []
  for (const s of starts) {
    if (next[s] < 0) continue
    const ring = []
    let e = s
    while (next[e] >= 0) {
      const i = e >> 1, x = i % w, y = (i - x) / w, v = f[i]
      const t = e & 1 ? v / (v - f[i + w]) : v / (v - f[i + 1])
      const px = Math.round((toX + (e & 1 ? x : x + t) * scale) * 1000)
      const py = Math.round((toY - (e & 1 ? y + t : y) * scale) * 1000)
      const m = ring.length
      if (!m || ring[m - 2] !== px || ring[m - 1] !== py) ring.push(px, py)
      const n = next[e]
      next[e] = -1
      e = n
    }
    if (ring.length > 6 && ring[0] === ring[ring.length - 2] && ring[1] === ring[ring.length - 1]) ring.length -= 2
    if (ring.length >= 6 && area(ring) !== 0) rings.push(ring)
  }
  return rings
}

export function area(ring) {
  let s = 0
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) s += ring[j] * ring[i + 1] - ring[i] * ring[j + 1]
  return s / 2
}

export function circle(cx, cy, r, n) {
  const ring = []
  // corners outside the circle, the opening is never tighter than r
  const R = r / Math.cos(Math.PI / n)
  for (let i = 0; i < n; i++) {
    const a = -2 * Math.PI * i / n
    ring.push(Math.round((cx + R * Math.cos(a)) * 1000), Math.round((cy + R * Math.sin(a)) * 1000))
  }
  return ring
}

function simplifyRing(ring, tol) {
  const n = ring.length / 2
  if (n < 8 || tol <= 0) return ring
  const X = i => ring[(i % n) * 2], Y = i => ring[(i % n) * 2 + 1]
  let far = 0, most = -1
  for (let i = 1; i < n; i++) {
    const d = (X(i) - X(0)) ** 2 + (Y(i) - Y(0)) ** 2
    if (d > most) { most = d; far = i }
  }
  const keep = new Uint8Array(n)
  keep[0] = keep[far] = 1
  const stack = [[0, far], [far, n]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const ax = X(a), ay = Y(a), dx = X(b) - ax, dy = Y(b) - ay, len = dx * dx + dy * dy
    let worst = tol * tol, at = -1
    for (let i = a + 1; i < b; i++) {
      const px = X(i) - ax, py = Y(i) - ay
      const t = len ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2
      if (d > worst) { worst = d; at = i }
    }
    if (at >= 0) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  const out = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(X(i), Y(i))
  return out.length >= 6 ? out : ring
}

export function simplify(rings, tol) {
  let out = rings.map(r => simplifyRing(r, tol))
  for (let t = tol / 3; ; t = t > 1 ? t / 3 : 0) {
    const bad = clashes(out)
    if (!bad.size) return out
    if (t === 0 && [...bad].every(i => out[i] === rings[i])) throw new Error('outline')
    out = out.map((r, i) => (bad.has(i) ? simplifyRing(rings[i], t) : r))
  }
}

const turn = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

function meet(ax, ay, bx, by, cx, cy, dx, dy) {
  if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx)) return false
  if (Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) return false
  const p = turn(ax, ay, bx, by, cx, cy), q = turn(ax, ay, bx, by, dx, dy)
  const r = turn(cx, cy, dx, dy, ax, ay), s = turn(cx, cy, dx, dy, bx, by)
  return !((p > 0 && q > 0) || (p < 0 && q < 0) || (r > 0 && s > 0) || (r < 0 && s < 0))
}

export function clashes(rings, size = 800) {
  const seg = [], cells = new Map(), bad = new Set()
  rings.forEach((r, ring) => {
    const n = r.length / 2
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      seg.push({ ring, i, n, ax: r[i * 2], ay: r[i * 2 + 1], bx: r[j * 2], by: r[j * 2 + 1] })
    }
  })
  seg.forEach((s, id) => {
    const x1 = Math.floor(Math.max(s.ax, s.bx) / size), y1 = Math.floor(Math.max(s.ay, s.by) / size)
    for (let x = Math.floor(Math.min(s.ax, s.bx) / size); x <= x1; x++) {
      for (let y = Math.floor(Math.min(s.ay, s.by) / size); y <= y1; y++) {
        const key = x * 1e6 + y
        const cell = cells.get(key)
        if (!cell) { cells.set(key, [id]); continue }
        for (const o of cell) {
          const t = seg[o]
          if (t.ring === s.ring && bad.has(s.ring)) continue
          if (t.ring === s.ring && (t.i + 1) % t.n === s.i) {
            if (turn(t.ax, t.ay, s.ax, s.ay, s.bx, s.by) === 0 && (s.bx - s.ax) * (t.ax - s.ax) + (s.by - s.ay) * (t.ay - s.ay) > 0) bad.add(s.ring)
          } else if (t.ring === s.ring && (s.i + 1) % s.n === t.i) {
            if (turn(s.ax, s.ay, t.ax, t.ay, t.bx, t.by) === 0 && (t.bx - t.ax) * (s.ax - t.ax) + (t.by - t.ay) * (s.ay - t.ay) > 0) bad.add(s.ring)
          } else if (meet(s.ax, s.ay, s.bx, s.by, t.ax, t.ay, t.bx, t.by)) {
            bad.add(s.ring)
            bad.add(t.ring)
          }
        }
        cell.push(id)
      }
    }
  })
  return bad
}
