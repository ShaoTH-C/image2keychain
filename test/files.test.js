import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateRawSync, crc32 as crc } from 'node:zlib'
import { read } from '../src/core/picture.js'
import { maker } from '../src/core/keychain.js'
import { stl, threeMf } from '../src/core/files.js'
import { check, volume } from '../src/core/solid.js'
import { text } from './pictures.js'

const pic = text('HEY', 160, 26, 20)
const result = maker(read(pic.data, pic.w, pic.h))({})

function unzip(bytes) {
  const buf = Buffer.from(bytes), out = {}, end = buf.length - 22
  assert.equal(buf.readUInt32LE(end), 0x06054b50)
  let at = buf.readUInt32LE(end + 16)
  for (let k = buf.readUInt16LE(end + 10); k > 0; k--) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50)
    const [method, sum, packed, size, n] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 16), buf.readUInt32LE(at + 20), buf.readUInt32LE(at + 24), buf.readUInt16LE(at + 28)]
    const head = buf.readUInt32LE(at + 42), name = buf.toString('utf8', at + 46, at + 46 + n)
    const body = buf.subarray(head + 30 + n, head + 30 + n + packed), raw = method ? inflateRawSync(body) : body
    assert.equal(raw.length, size)
    assert.equal(crc(raw), sum)
    out[name] = raw.toString()
    at += 46 + n
  }
  return out
}

test('the 3mf holds one object with a coloured part for each filament', async () => {
  const parts = [{ name: 'Base', colour: '#ffc83d', mesh: result.parts.base }, { name: 'Picture', colour: '#2a3138', mesh: result.parts.top }]
  const files = unzip(await threeMf(parts, 'A & <B>'))
  assert.deepEqual(Object.keys(files), ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', 'Metadata/model_settings.config'])
  const model = files['3D/3dmodel.model']
  assert.match(model, /unit="millimeter"/)
  assert.match(model, /<base name="Base" displaycolor="#FFC83D"\/><base name="Picture" displaycolor="#2A3138"\/>/)
  assert.match(model, /A &#38; &#60;B&#62;/)
  assert.equal(model.match(/<item /g).length, 1)
  assert.equal(model.match(/<component /g).length, 2)
  const meshes = [...model.matchAll(/<mesh>.*?<\/mesh>/g)].map(([xml]) => ({
    verts: Int32Array.from([...xml.matchAll(/<vertex x="(.*?)" y="(.*?)" z="(.*?)"/g)].flatMap(m => m.slice(1).map(v => Math.round(v * 1000)))),
    faces: Uint32Array.from([...xml.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].flatMap(m => m.slice(1).map(Number))),
  }))
  assert.equal(meshes.length, 2)
  meshes.forEach((m, i) => {
    assert.ok(check(m).closed)
    assert.equal(volume(m), volume(parts[i].mesh))
  })
  assert.deepEqual([...files['Metadata/model_settings.config'].matchAll(/<part id="(\d)".*?key="extruder" value="(\d)"/g)].map(m => m.slice(1)), [['2', '1'], ['3', '2']])
})

test('the stl is binary, in millimetres, with outward normals', () => {
  const mesh = result.parts.single, view = new DataView(stl(mesh).buffer), count = mesh.faces.length / 3
  assert.equal(view.byteLength, 84 + 50 * count)
  assert.equal(view.getUint32(80, true), count)
  let lo = Infinity, hi = -Infinity, six = 0
  for (let t = 0; t < count; t++) {
    const f = Array.from({ length: 12 }, (_, k) => view.getFloat32(84 + t * 50 + k * 4, true))
    const [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz] = f
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-5)
    lo = Math.min(lo, ax, bx, cx)
    hi = Math.max(hi, ax, bx, cx)
    six += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
  }
  assert.ok(Math.abs(hi - lo - result.size[0]) < 0.002)
  assert.ok(Math.abs(six / 6 - volume(mesh)) < 0.05)
})
