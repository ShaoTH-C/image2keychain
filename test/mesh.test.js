import test from 'node:test'
import assert from 'node:assert/strict'
import { triangulate } from '../src/core/triangulate.js'
import { extrude, check, volume } from '../src/core/solid.js'
import { distance, regions } from '../src/core/field.js'
import { trace, area, clashes, simplify } from '../src/core/outline.js'

const square = (x, y, s, cw = false, per = 1) => {
  const c = [[0, 0], [1, 0], [1, 1], [0, 1]], out = []
  c.forEach(([a, b], i) => {
    const [u, v] = c[(i + 1) % 4]
    for (let k = 0; k < per; k++) out.push([x + s * (a + (u - a) * k / per), y + s * (b + (v - b) * k / per)])
  })
  return (cw ? out.reverse() : out).flat()
}
const solid = (net, top = 2000) => extrude(net, l => (l === 0 ? null : [0, l === 3 ? top : 1000]))

test('points in the middle of straight sides are kept, so walls and caps meet', () => {
  const net = triangulate([{ points: square(0, 0, 10000, false, 10), bit: 1 }, { points: square(3000, 3000, 4000, false, 8), bit: 2 }])
  assert.equal(new Set(net.tri).size, 40 + 32 + 4)
  const mesh = solid(net)
  assert.ok(check(mesh).closed)
  assert.equal(volume(mesh), 100 + 16)
})

test('random star shapes with holes stay closed', () => {
  let s = 11
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let round = 0; round < 40; round++) {
    const star = (r0, r1, n) => Array.from({ length: n }, (_, i) => {
      const a = 2 * Math.PI * i / n, r = r0 + rnd() * (r1 - r0)
      return [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))]
    }).flat()
    const rings = [star(20000, 30000, 90), star(14000, 19000, 60), star(6000, 13000, 120), star(1000, 5000, 9)]
    const net = triangulate(rings.map((points, i) => ({ points, bit: i === 0 || i === 3 ? 1 : 2 })))
    const mesh = solid(net), c = check(mesh)
    assert.ok(c.closed && c.outward)
    const [a, b, d, e] = rings.map(r => area(r) / 1e6)
    assert.ok(Math.abs(c.volume - (a - e + b - d)) < 1e-6 * a)
  }
})

test('an open or inside-out mesh does not pass', () => {
  const mesh = solid(triangulate([{ points: square(0, 0, 5000), bit: 1 }]))
  assert.equal(check({ verts: mesh.verts, faces: mesh.faces.slice(3) }).closed, false)
  assert.equal(check({ verts: mesh.verts, faces: mesh.faces.slice().reverse() }).outward, false)
})

const W = 200, H = 160
const disc = r => Float32Array.from({ length: W * H }, (_, i) => r - Math.hypot(i % W - 97.3, Math.floor(i / W) - 80.6))

test('offsets are right to a few hundredths of a cell', () => {
  const field = distance(disc(40).map(v => Math.tanh(v)), W, H), want = disc(40)
  let worst = 0
  for (let i = 0; i < field.length; i++) if (Math.abs(want[i]) > 4) worst = Math.max(worst, Math.abs(field[i] - want[i]))
  assert.ok(worst < 0.06, String(worst))
})

test('a traced annulus has the right area and winding', () => {
  const inner = disc(15), field = disc(40).map((v, i) => Math.min(v, -inner[i]))
  const rings = trace(field, W, H, 0, H, 1).map(area).sort((a, b) => a - b)
  assert.equal(rings.length, 2)
  assert.ok(Math.abs(rings[0] / 1e6 + Math.PI * 225) < 2)
  assert.ok(Math.abs(rings[1] / 1e6 - Math.PI * 1600) < 4)
})

test('simplifying never makes rings touch', () => {
  const arc = (r, n) => Array.from({ length: n }, (_, i) => [Math.round(r * Math.cos(2 * Math.PI * i / n)), Math.round(r * Math.sin(2 * Math.PI * i / n))]).flat()
  const rings = [arc(20000, 700), arc(19990, 640)]
  assert.equal(clashes(rings).size, 0)
  const out = simplify(rings, 60)
  assert.equal(clashes(out).size, 0)
  assert.ok(out[0].length + out[1].length < rings[0].length + rings[1].length)
})

test('crossing and touching rings are found', () => {
  assert.equal(clashes([square(0, 0, 1000), square(2000, 0, 1000)]).size, 0)
  assert.equal(clashes([square(0, 0, 1000), square(500, 500, 1000)]).size, 2)
  assert.equal(clashes([square(0, 0, 1000), square(1000, 0, 1000)]).size, 2)
  assert.equal(clashes([[0, 0, 1000, 1000, 1000, 0, 0, 1000]]).size, 1)
})

test('regions are counted with their area', () => {
  const two = disc(20).map((v, i) => Math.max(v, 10 - Math.hypot(i % W - 20, Math.floor(i / W) - 20)))
  const { list } = regions(two, W, H)
  assert.equal(list.length, 2)
  assert.deepEqual(regions(two, W, H, false).list.map(r => r.edge), [true])
})
