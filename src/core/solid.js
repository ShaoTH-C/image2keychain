export function extrude(net, range, shift = [0, 0]) {
  const { x, y, tri, twin, inside } = net
  const verts = [], faces = [], seen = new Map()
  const at = (p, z) => {
    const key = p * 4e5 + z
    let i = seen.get(key)
    if (i === undefined) {
      seen.set(key, i = verts.length / 3)
      verts.push(x[p] - shift[0], y[p] - shift[1], z)
    }
    return i
  }
  for (let t = 0; t < tri.length; t += 3) {
    const here = range(inside[t / 3])
    if (!here) continue
    const [lo, hi] = here, a = tri[t], b = tri[t + 1], c = tri[t + 2]
    faces.push(at(a, hi), at(b, hi), at(c, hi), at(a, lo), at(c, lo), at(b, lo))
    for (let e = t; e < t + 3; e++) {
      const there = twin[e] < 0 ? null : range(inside[(twin[e] - twin[e] % 3) / 3])
      const foot = there ? Math.max(lo, there[1]) : lo
      if (foot >= hi) continue
      const u = tri[e], v = tri[e % 3 === 2 ? e - 2 : e + 1]
      faces.push(at(u, foot), at(v, foot), at(v, hi), at(u, foot), at(v, hi), at(u, hi))
    }
  }
  return { verts: Int32Array.from(verts), faces: Uint32Array.from(faces) }
}

export function volume({ verts: v, faces: f }) {
  let s = 0
  for (let i = 0; i < f.length; i += 3) {
    const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3
    s += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) +
      v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) +
      v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])
  }
  return s / 6e9
}

export function check(mesh) {
  const { verts, faces } = mesh, n = verts.length / 3, edges = new Set()
  let doubled = 0, flat = 0
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]]
    for (const k of [a * n + b, b * n + c, c * n + a]) {
      if (edges.has(k)) doubled++
      edges.add(k)
    }
    if (a === b || b === c || c === a) flat++
  }
  let open = 0
  for (const k of edges) if (!edges.has(k % n * n + Math.floor(k / n))) open++
  const cubic = volume(mesh)
  return { closed: faces.length > 0 && !open && !doubled && !flat, outward: cubic > 0, open, doubled, flat, volume: cubic }
}
