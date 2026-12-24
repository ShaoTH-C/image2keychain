import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../src/core/picture.js'
import { maker, FLOOR } from '../src/core/keychain.js'
import { check } from '../src/core/solid.js'
import { area, clashes } from '../src/core/outline.js'
import { canvas, dot, ring, box, line, text, noisy, WHITE, BLACK, CLEAR } from './pictures.js'

const start = pic => maker(read(pic.data, pic.w, pic.h))

const lines = canvas(900, 600, WHITE).fill(box(60, 60, 200, 540), BLACK)
const WIDTHS = [2, 4, 6, 8, 12, 20]
WIDTHS.forEach((t, i) => lines.fill(line(260, 90 + i * 80, 860, 90 + i * 80, t), BLACK))

const target = canvas(600, 600, WHITE)
;[[260, BLACK], [210, WHITE], [160, BLACK], [110, WHITE], [60, BLACK]].forEach(([r, c]) => target.fill(dot(300, 300, r), c))

const PICTURES = {
  text: text('HEAKY', 160, 26, 40),
  'thin lines': lines,
  islands: canvas(800, 500, WHITE).fill(dot(100, 100, 60), BLACK).fill(dot(700, 120, 50), BLACK).fill(dot(400, 420, 40), BLACK),
  'far islands': canvas(1000, 300, WHITE).fill(dot(60, 150, 30), BLACK).fill(dot(940, 150, 30), BLACK),
  'holes in holes': target,
  'light on dark': canvas(500, 300, [20, 24, 40]).fill(box(80, 80, 420, 130), WHITE).fill(dot(250, 210, 40), WHITE),
  photo: noisy(640, 420),
  transparent: canvas(500, 500, CLEAR).fill(ring(250, 250, 160, 60), [200, 30, 40]).fill(dot(250, 250, 40), [30, 60, 160]),
  'touches the edge': canvas(300, 300, WHITE).fill(box(-10, 100, 310, 200), BLACK),
  speckled: canvas(400, 400, WHITE).fill(dot(200, 200, 130), BLACK).fill(dot(20, 20, 2), BLACK).fill(dot(200, 200, 2), WHITE),
}

const SETUPS = [
  {},
  { style: 'flat', shape: 'rect' },
  { shape: 'circle', thicken: true, hole: 6 },
  { mode: 'colour', holes: true, margin: 1 },
  { size: 90, smooth: 0.6, at: [0.5, 0.1], base: 1.2, relief: 2 },
]

function span(mesh) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  mesh.verts.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v) })
  return hi.map((v, i) => (v - lo[i]) / 1000)
}

for (const [name, pic] of Object.entries(PICTURES)) {
  test(`${name}: every setup gives closed solids of the size shown`, () => {
    const make = start(pic)
    for (const setup of SETUPS) {
      const k = make(setup), where = `${name} ${JSON.stringify(setup)}`
      assert.ok(k.parts.top, where)
      for (const mesh of Object.values(k.parts)) {
        const c = check(mesh)
        assert.ok(c.closed && c.outward, where)
      }
      span(k.parts.single).forEach((v, i) => assert.ok(Math.abs(v - k.size[i]) < 0.002, `${where}: ${v} shown as ${k.size[i]}`))
      assert.equal(k.plan.base.filter(r => area(r) > 0).length, 1, `${where}: base in one piece`)
      assert.equal(clashes([...k.plan.base, ...k.plan.top]).size, 0, where)
    }
  })
}

const reach = (rings, x, y) => {
  let best = Infinity
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const ax = r[j] / 1000, ay = r[j + 1] / 1000, dx = r[i] / 1000 - ax, dy = r[i + 1] / 1000 - ay
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
    }
  }
  return best
}

test('the ring hole keeps a solid wall wherever it is dragged', () => {
  for (const pic of [PICTURES.text, target]) {
    const make = start(pic)
    for (const hole of [3, 4, 8]) {
      for (const at of [null, [0, 0], [3, 3], [-0.5, 0], [0.2, -4], [0.02, 0.3]]) {
        const { plan } = make({ hole, at }), { x, y } = plan.hole
        assert.ok(reach(plan.base, x, y) > hole / 2 + 2, `${hole} ${at}: wall ${reach(plan.base, x, y) - hole / 2}`)
        if (plan.top.length) assert.ok(reach(plan.top, x, y) > hole / 2 + 0.9)
      }
    }
  }
})

test('a round hole of the asked width goes through', () => {
  const make = start(target)
  for (const hole of [3, 4, 5.5]) {
    const { plan, parts, shift } = make({ hole })
    const rim = new Set()
    for (let i = 0; i < parts.base.verts.length; i += 3) {
      const d = Math.hypot(parts.base.verts[i] / 1000 + shift[0] - plan.hole.x, parts.base.verts[i + 1] / 1000 + shift[1] - plan.hole.y)
      if (d < hole / 2 + 1) rim.add(d)
    }
    assert.ok(Math.min(...rim) >= hole / 2 - 0.001 && Math.max(...rim) < hole / 2 + 0.01)
  }
})

test('the picture gets the size on the slider', () => {
  const make = start(canvas(400, 300, WHITE).fill(box(50, 50, 350, 250), BLACK))
  for (const size of [20, 45, 100]) {
    const { plan } = make({ size, margin: 3 })
    const xs = plan.top[0].filter((_, i) => i % 2 === 0)
    assert.ok(Math.abs((Math.max(...xs) - Math.min(...xs)) / 1000 - size) < 0.15)
  }
})

test('the raised part stays off the edge of the base', () => {
  for (const shape of ['outline', 'rect', 'circle']) {
    const { plan } = start(PICTURES['touches the edge'])({ shape, margin: 1 })
    for (const r of plan.top) for (let i = 0; i < r.length; i += 20) assert.ok(reach(plan.base, r[i] / 1000, r[i + 1] / 1000) > 0.5)
  }
})

test('a flush picture leaves a floor under it', () => {
  const { parts } = start(PICTURES.islands)({ style: 'flat', base: 1.2, relief: 3 })
  const z = parts.top.verts.filter((_, i) => i % 3 === 2)
  assert.deepEqual([Math.min(...z), Math.max(...z)], [FLOOR * 1000, 1200])
})

test('lines thinner than the nozzle are reported and can be thickened', () => {
  const make = start(lines), px = 45 / 800
  const thin = WIDTHS.filter(t => t * px < 0.38).length
  assert.equal(make({}).thin, thin)
  const fixed = make({ thicken: true })
  assert.equal(fixed.thin, 0)
  assert.equal(fixed.plan.top.length, WIDTHS.length + 1)
  for (const r of fixed.plan.top) {
    const ys = r.filter((_, i) => i % 2)
    assert.ok(Math.max(...ys) - Math.min(...ys) >= 400)
  }
})

test('thickened lines are about 0.5 mm wide in every direction', () => {
  for (const size of [20, 45, 100]) {
    const pic = canvas(640, 640, WHITE).fill(ring(320, 320, 300, 150 / size), BLACK)
    const k = start(pic)({ size, thicken: true }), [outer, inner] = k.plan.top
    assert.equal(k.thin, 0)
    for (let i = 0; i < outer.length; i += 2) {
      const wide = reach([inner], outer[i] / 1000, outer[i + 1] / 1000)
      assert.ok(wide > 0.5 && wide < 0.7, `size ${size}: ${wide}`)
    }
  }
})

test('short bars and small dots are reported too, corners are not', () => {
  const pic = canvas(1100, 620, WHITE).fill(box(10, 10, 40, 610), BLACK).fill(box(1060, 10, 1090, 610), BLACK)
  const bar = (x, mm) => pic.fill(box(x, 300, x + 25, 390), BLACK).fill(box(x + 55, 300, x + 80, 390), BLACK).fill(box(x + 10, 345 - mm * 12.5, x + 70, 345 + mm * 12.5), BLACK)
  bar(200, 0.3)
  bar(500, 0.5)
  pic.fill(dot(300, 100, 0.2 * 25), BLACK).fill(dot(600, 100, 0.35 * 25), BLACK)
  const make = start(pic)
  assert.equal(make({ size: 43.2 }).thin, 2)
  assert.equal(make({ size: 43.2, thicken: true }).thin, 0)
})

test('a plain disc has nothing thin', () => {
  assert.equal(start(canvas(300, 300, WHITE).fill(dot(150, 150, 100), BLACK))({}).thin, 0)
})

test('specks are dropped, small holes are filled', () => {
  const make = start(PICTURES.speckled)
  assert.equal(make({ specks: 0.6 }).plan.top.length, 1)
  assert.equal(make({ specks: 0 }).plan.top.length, 3)
})

test('holes can go through the base', () => {
  const hoop = canvas(500, 500, WHITE).fill(ring(250, 250, 160, 60), BLACK), make = start(hoop)
  assert.equal(make({}).plan.base.length, 1)
  assert.equal(make({ holes: true, margin: 1 }).plan.base.length, 2)
  const small = start(canvas(500, 500, WHITE).fill(ring(250, 250, 140, 220), BLACK))
  assert.equal(small({}).plan.base.length, 1)
  assert.equal(small({ holes: true, margin: 1 }).plan.base.length, 2)
  assert.equal(start(PICTURES.transparent)({ holes: true }).plan.base.length, 1, 'an island is not cut loose')
})

test('light and dark side are picked from the background', () => {
  assert.equal(start(PICTURES.text)({}).used.dark, true)
  assert.equal(start(PICTURES['light on dark'])({}).used.dark, false)
})

test('a picture without contrast is raised as a whole', () => {
  const k = start(canvas(300, 300, CLEAR).fill(dot(150, 150, 100), [240, 200, 40]))({})
  assert.equal(k.plan.top.length, 1)
  assert.equal(k.tint.top, '#f0c828')
})

test('colours: soft edges do not become a colour of their own', () => {
  const pic = canvas(400, 400, WHITE).fill(dot(200, 200, 170), [30, 60, 160]).fill(dot(200, 200, 90), [240, 200, 40])
  const make = start(pic), k = make({ mode: 'colour' })
  assert.deepEqual(k.palette.map(c => c.hex), ['#1e3ca0', '#f0c828'])
  assert.deepEqual(k.used.raised, [1])
  assert.equal(k.plan.top.length, 1)
  const other = make({ mode: 'colour', raised: [0] })
  assert.equal(other.plan.top.length, 2)
})

test('more colours are offered while the picture has some left', () => {
  const pic = canvas(300, 300, WHITE).fill(box(20, 20, 280, 280), [30, 60, 160]).fill(box(60, 60, 120, 240), [240, 200, 40]).fill(box(180, 60, 240, 240), [250, 185, 60])
  const make = start(pic), seen = [null, 3, 4].map(count => make({ mode: 'colour', count })).map(k => [k.palette.length, k.moreColours])
  assert.deepEqual(seen, [[2, true], [3, false], [3, false]])
})

test('painting raises and lowers parts', () => {
  const make = start(PICTURES.islands), count = o => make(o).plan.top.length
  assert.equal(count({}), 3)
  assert.equal(count({ strokes: [{ points: [100, 100, 101, 100], r: 80, add: false }] }), 2)
  assert.equal(count({ strokes: [{ points: [100, 100, 700, 120], r: 15, add: true }] }), 2)
  assert.equal(count({ strokes: [{ points: [400, 200], r: 30, add: true }] }), 4)
})

test('nothing raised is reported, an empty picture is refused', () => {
  const k = start(PICTURES.text)({ level: 0 })
  assert.equal(k.empty, true)
  assert.equal(k.size[2], 2.4)
  assert.throws(() => start(canvas(100, 100, CLEAR))({}), /blank/)
})

test('a plain white page still gives a plate', () => {
  assert.throws(() => start(canvas(100, 100, WHITE))({}), /blank/)
  assert.ok(start(canvas(100, 100, WHITE))({ cut: false }).parts.single)
})
