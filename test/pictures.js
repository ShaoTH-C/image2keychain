export function canvas(w, h, [r, g, b, a = 255]) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([r, g, b, a], i * 4)
  const pic = {
    w, h, data,
    fill(d, [R, G, B, A = 255]) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const c = Math.min(1, Math.max(0, 0.5 - d(x + 0.5, y + 0.5))), i = (y * w + x) * 4
          if (!c) continue
          const under = data[i + 3] / 255, over = A / 255 * c, sum = over + under * (1 - over)
          if (sum) [R, G, B].forEach((v, k) => { data[i + k] = (v * over + data[i + k] * under * (1 - over)) / sum })
          data[i + 3] = sum * 255
        }
      }
      return pic
    },
  }
  return pic
}

export const dot = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r
export const ring = (cx, cy, r, t) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - t / 2
export const box = (x0, y0, x1, y1) => (x, y) => Math.max(x0 - x, x - x1, y0 - y, y - y1)
export const line = (ax, ay, bx, by, t) => (x, y) => {
  const dx = bx - ax, dy = by - ay, s = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - ax - s * dx, y - ay - s * dy) - t / 2
}

export const WHITE = [255, 255, 255], BLACK = [0, 0, 0], CLEAR = [0, 0, 0, 0]

const LETTERS = {
  H: [[0, 0, 0, 2], [1, 0, 1, 2], [0, 1, 1, 1]],
  E: [[0, 0, 0, 2], [0, 0, 1, 0], [0, 1, 0.8, 1], [0, 2, 1, 2]],
  A: [[0, 2, 0.5, 0], [0.5, 0, 1, 2], [0.2, 1.3, 0.8, 1.3]],
  K: [[0, 0, 0, 2], [1, 0, 0, 1], [0, 1, 1, 2]],
  Y: [[0, 0, 0.5, 1], [1, 0, 0.5, 1], [0.5, 1, 0.5, 2]],
}

export function text(word, size, stroke, gap) {
  const step = size / 2 + gap, pic = canvas(Math.round(word.length * step + size), Math.round(size * 1.6), WHITE)
  ;[...word].forEach((c, i) => {
    const x = size * 0.4 + i * step, y = size * 0.3
    for (const [a, b, u, v] of LETTERS[c]) pic.fill(line(x + a * size / 2, y + b * size / 2, x + u * size / 2, y + v * size / 2, stroke), BLACK)
  })
  return pic
}

export function noisy(w, h, seed = 7) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const waves = Array.from({ length: 14 }, (_, i) => [rnd() * 6, rnd() * 6, rnd() * 6.3, 60 / (i + 2)])
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 128
      for (const [a, b, c, k] of waves) v += k * Math.sin(a * x / w * 6 + b * y / h * 6 + c)
      v += (rnd() - 0.5) * 40
      const i = (y * w + x) * 4
      data[i] = v * 1.05; data[i + 1] = v * 0.95; data[i + 2] = v * 0.8; data[i + 3] = 255
    }
  }
  return { w, h, data }
}
