export function stl({ verts, faces }) {
  const count = faces.length / 3, out = new DataView(new ArrayBuffer(84 + count * 50))
  out.setUint32(80, count, true)
  for (let t = 0, at = 84; t < count; t++, at += 50) {
    const p = [0, 1, 2].map(k => {
      const i = faces[t * 3 + k] * 3
      return [verts[i] / 1000, verts[i + 1] / 1000, verts[i + 2] / 1000]
    })
    const [a, b, c] = p
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const len = Math.hypot(...n) || 1
    n.map(x => x / len).concat(a, b, c).forEach((x, k) => out.setFloat32(at + k * 4, x, true))
  }
  return new Uint8Array(out.buffer)
}

const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'

// Bambu Studio ignores the model colours, the filament comes from the config file
export async function threeMf(parts, name) {
  const mesh = ({ verts, faces }) => {
    const out = ['<mesh><vertices>']
    for (let i = 0; i < verts.length; i += 3) out.push(`<vertex x="${verts[i] / 1000}" y="${verts[i + 1] / 1000}" z="${verts[i + 2] / 1000}"/>`)
    out.push('</vertices><triangles>')
    for (let i = 0; i < faces.length; i += 3) out.push(`<triangle v1="${faces[i]}" v2="${faces[i + 1]}" v3="${faces[i + 2]}"/>`)
    out.push('</triangles></mesh>')
    return out.join('')
  }
  const whole = parts.length + 2
  const model = `${xml}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${escape(name)}</metadata>
<resources>
<basematerials id="1">${parts.map(p => `<base name="${escape(p.name)}" displaycolor="${p.colour.toUpperCase()}"/>`).join('')}</basematerials>
${parts.map((p, i) => `<object id="${i + 2}" type="model" name="${escape(p.name)}" pid="1" pindex="${i}">${mesh(p.mesh)}</object>`).join('\n')}
<object id="${whole}" type="model" name="${escape(name)}"><components>${parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object>
</resources>
<build><item objectid="${whole}" transform="1 0 0 0 1 0 0 0 1 90 90 0"/></build>
</model>`
  const config = `${xml}<config>
<object id="${whole}">
<metadata key="name" value="${escape(name)}"/>
<metadata key="extruder" value="1"/>
${parts.map((p, i) => `<part id="${i + 2}" subtype="normal_part"><metadata key="name" value="${escape(p.name)}"/><metadata key="extruder" value="${i + 1}"/></part>`).join('\n')}
</object>
</config>`
  return zip([
    ['[Content_Types].xml', `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>`],
    ['_rels/.rels', `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`],
    ['3D/3dmodel.model', model],
    ['Metadata/model_settings.config', config],
  ])
}

const escape = s => s.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`)

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})

export function crc32(bytes) {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    return null // older browsers have the class but not deflate-raw
  }
}

async function zip(files) {
  const text = new TextEncoder(), body = [], index = []
  let at = 0
  for (const [path, content] of files) {
    const name = text.encode(path), raw = text.encode(content), packed = await deflate(raw)
    const data = packed ?? raw
    const head = new DataView(new ArrayBuffer(30))
    const fields = [[4, 20], [6, 0], [8, packed ? 8 : 0], [10, 0], [12, 0x5821]]
    head.setUint32(0, 0x04034b50, true)
    for (const [k, v] of fields) head.setUint16(k, v, true)
    head.setUint32(14, crc32(raw), true)
    head.setUint32(18, data.length, true)
    head.setUint32(22, raw.length, true)
    head.setUint16(26, name.length, true)
    const row = new DataView(new ArrayBuffer(46))
    row.setUint32(0, 0x02014b50, true)
    row.setUint16(4, 20, true)
    new Uint8Array(row.buffer).set(new Uint8Array(head.buffer, 4, 26), 6)
    row.setUint32(42, at, true)
    body.push(new Uint8Array(head.buffer), name, data)
    index.push(new Uint8Array(row.buffer), name)
    at += 30 + name.length + data.length
  }
  const size = index.reduce((s, b) => s + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, at, true)
  return new Uint8Array(await new Blob([...body, ...index, new Uint8Array(end.buffer)]).arrayBuffer())
}
