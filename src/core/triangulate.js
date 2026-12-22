// keeps points in the middle of a straight side, the walls need them

const follow = e => (e % 3 === 2 ? e - 2 : e + 1)
const before = e => (e % 3 === 0 ? e + 2 : e - 1)

export function triangulate(rings) {
  const X = [], Y = [], edges = []
  for (const { points, bit } of rings) {
    const base = X.length, n = points.length / 2
    for (let i = 0; i < n; i++) {
      X.push(points[i * 2])
      Y.push(points[i * 2 + 1])
      edges.push(base + i, base + (i + 1) % n, bit)
    }
  }
  const n = X.length
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i])
    y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i])
  }
  const m = 5000
  X.push(x0 - m, x1 + m, x1 + m, x0 - m)
  Y.push(y0 - m, y0 - m, y1 + m, y1 + m)

  const size = (n + 2) * 2 * 3
  const tri = new Int32Array(size), twin = new Int32Array(size).fill(-1), cross = new Uint8Array(size)
  const from = new Int32Array(n + 4)
  let used = 0

  const link = (a, b) => {
    twin[a] = b
    if (b >= 0) twin[b] = a
  }
  const add = (a, b, c, ab, bc, ca) => {
    const t = used
    used += 3
    set(t, a, b, c, ab, bc, ca)
    return t
  }
  const set = (t, a, b, c, ab, bc, ca) => {
    tri[t] = a; tri[t + 1] = b; tri[t + 2] = c
    from[a] = t; from[b] = t + 1; from[c] = t + 2
    link(t, ab); link(t + 1, bc); link(t + 2, ca)
  }
  const side = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a])

  const inCircle = (a, b, c, p) => {
    const ax = X[a] - X[p], ay = Y[a] - Y[p], bx = X[b] - X[p], by = Y[b] - Y[p], cx = X[c] - X[p], cy = Y[c] - Y[p]
    const al = ax * ax + ay * ay, bl = bx * bx + by * by, cl = cx * cx + cy * cy
    const det = ax * (by * cl - bl * cy) - ay * (bx * cl - bl * cx) + al * (bx * cy - by * cx)
    // rounding noise could flip near-cocircular pairs back and forth
    return det > 1e-9 * (al + bl + cl) * (Math.abs(bx * cy) + Math.abs(by * cx) + Math.abs(ax * by) + Math.abs(ay * bx))
  }

  const flip = a => {
    const b = twin[a], ar = before(a), al = follow(a), bl = before(b), br = follow(b)
    const p0 = tri[ar], pr = tri[a], pl = tri[al], p1 = tri[bl]
    tri[a] = p1
    tri[b] = p0
    link(a, twin[bl])
    link(b, twin[ar])
    cross[a] = cross[bl]
    cross[b] = cross[ar]
    link(ar, bl)
    cross[ar] = cross[bl] = 0
    from[p1] = a; from[p0] = b; from[pl] = al; from[pr] = br
  }

  add(n, n + 1, n + 2, -1, -1, -1)
  add(n, n + 2, n + 3, 2, -1, -1)

  let last = 0
  const locate = p => {
    let t = last, came = -1
    for (let step = 0; ; step++) {
      let moved = false
      for (let k = 0; k < 3; k++) {
        const e = t + (k + step) % 3
        if (e === came || twin[e] < 0) continue
        if (side(tri[e], tri[follow(e)], p) < 0) {
          came = twin[e]
          t = came - came % 3
          moved = true
          break
        }
      }
      if (!moved) return t
    }
  }

  const todo = []
  const settle = () => {
    while (todo.length) {
      const e = todo.pop(), o = twin[e]
      if (o < 0 || !inCircle(tri[before(e)], tri[e], tri[follow(e)], tri[before(o)])) continue
      flip(e)
      todo.push(e, follow(o))
    }
  }

  const insert = p => {
    const t = locate(p)
    let on = -1
    for (let e = t; e < t + 3; e++) if (side(tri[e], tri[follow(e)], p) === 0) on = e
    if (on < 0) {
      const a = tri[t], b = tri[t + 1], c = tri[t + 2], ab = twin[t], bc = twin[t + 1], ca = twin[t + 2]
      const t1 = used, t2 = used + 3
      used += 6
      set(t, a, b, p, ab, -1, -1)
      set(t1, b, c, p, bc, -1, t + 1)
      set(t2, c, a, p, ca, t + 2, t1 + 1)
      todo.push(t, t1, t2)
    } else {
      const o = twin[on]
      const a = tri[on], b = tri[follow(on)], c = tri[before(on)], d = tri[before(o)]
      const bc = twin[follow(on)], ca = twin[before(on)], ad = twin[follow(o)], db = twin[before(o)]
      const t0 = on - on % 3, t1 = o - o % 3, t2 = used, t3 = used + 3
      used += 6
      set(t0, b, c, p, bc, -1, -1)
      set(t1, c, a, p, ca, -1, t0 + 1)
      set(t2, a, d, p, ad, -1, t1 + 1)
      set(t3, d, b, p, db, t0 + 2, t2 + 1)
      todo.push(t0, t1, t2, t3)
    }
    settle()
    last = from[p] - from[p] % 3
  }

  for (let stride = 256; stride >= 1; stride /= 4) {
    for (let i = 0; i < n; i += stride) if (stride === 256 || i % (stride * 4)) insert(i)
  }

  const look = (a, b) => {
    const s = from[a]
    let e = s
    do {
      const x = tri[follow(e)], y = tri[before(e)]
      if (x === b) return { edge: e }
      if (side(a, x, b) > 0 && side(a, y, b) < 0) return { exit: follow(e) }
      e = twin[before(e)]
    } while (e >= 0 && e !== s)
    throw new Error('mesh')
  }

  // box corners have an open fan, so turn both ways
  const between = (u, v) => {
    for (let e = from[u], first = true; e >= 0 && (first || e !== from[u]); e = twin[before(e)], first = false) if (tri[follow(e)] === v) return e
    for (let e = twin[from[u]]; e >= 0; e = twin[follow(e)]) if (tri[follow(follow(e))] === v) return follow(e)
    throw new Error('mesh')
  }

  for (let k = 0; k < edges.length; k += 3) {
    const a = edges[k], b = edges[k + 1], bit = edges[k + 2]
    let at = look(a, b)
    if (at.edge === undefined) {
      const queue = []
      for (let e = at.exit; ;) {
        queue.push([tri[e], tri[follow(e)]])
        const o = twin[e], z = tri[before(o)]
        if (z === b) break
        const s = side(a, b, z)
        if (s === 0) throw new Error('mesh')
        e = s > 0 ? follow(o) : before(o)
      }
      for (let guard = queue.length * 50 + 1000; queue.length; guard--) {
        if (!guard) throw new Error('mesh')
        const [u, v] = queue.shift()
        const e = between(u, v), p = tri[before(e)], q = tri[before(twin[e])]
        if (side(p, q, u) > 0 === side(p, q, v) > 0 || !side(p, q, u) || !side(p, q, v)) {
          queue.push([u, v])
          continue
        }
        flip(e)
        if (p !== a && p !== b && q !== a && q !== b && side(a, b, p) > 0 !== side(a, b, q) > 0) queue.push([p, q])
      }
      at = look(a, b)
    }
    cross[at.edge] = cross[twin[at.edge]] = bit
  }

  const inside = new Uint8Array(used / 3), seen = new Uint8Array(used / 3), stack = [from[n] - from[n] % 3]
  seen[stack[0] / 3] = 1
  while (stack.length) {
    const t = stack.pop()
    for (let e = t; e < t + 3; e++) {
      if (twin[e] < 0) continue
      const o = twin[e] - twin[e] % 3
      if (seen[o / 3]) continue
      seen[o / 3] = 1
      inside[o / 3] = inside[t / 3] ^ cross[e]
      stack.push(o)
    }
  }
  return { x: X, y: Y, tri: tri.subarray(0, used), twin: twin.subarray(0, used), inside }
}
