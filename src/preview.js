import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, BufferAttribute, MeshStandardMaterial,
  ShadowMaterial, PlaneGeometry, TorusGeometry, DirectionalLight, PMREMGenerator, PCFShadowMap,
  NeutralToneMapping, RoomEnvironment,
} from '../vendor/three/three.js'

const RING = 10, WIRE = 0.6, WALL = -17

export function createPreview(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = NeutralToneMapping
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 10, 1200)
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.05).texture
  scene.environmentIntensity = 0.55

  const sun = new DirectionalLight(0xffffff, 2.4)
  sun.position.set(-45, 80, 130)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 6
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.05
  scene.add(sun)

  const shade = new ShadowMaterial({ opacity: 0.2 })
  const wall = new Mesh(new PlaneGeometry(900, 900), shade)
  wall.position.z = WALL
  wall.receiveShadow = true
  scene.add(wall)

  const plastic = () => new MeshStandardMaterial({ roughness: 0.52, metalness: 0 })
  const metal = new MeshStandardMaterial({ color: 0xc9ced2, roughness: 0.24, metalness: 1 })
  const body = new Group(), spin = new Group()
  const base = new Mesh(new BufferGeometry(), plastic()), top = new Mesh(new BufferGeometry(), plastic())
  const loop = new Group()
  for (const side of [-1, 1]) {
    const coil = new Mesh(new TorusGeometry(RING, WIRE, 16, 120), metal)
    coil.position.z = side * WIRE * 0.95
    loop.add(coil)
  }
  body.add(base, top, loop)
  body.traverse(m => { m.castShadow = m.receiveShadow = true })
  loop.visible = false
  spin.add(body)
  scene.add(spin)

  let yaw = -0.5, pitch = 0.16, zoom = 1, wide = 30, high = 40, queued = false
  const draw = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      spin.rotation.set(pitch, yaw, 0)
      const away = Math.max(high, wide / camera.aspect) / Math.tan(camera.fov * Math.PI / 360)
      camera.position.set(0, 0, away / zoom)
      renderer.render(scene, camera)
    })
  }

  const fit = () => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    draw()
  }
  new ResizeObserver(fit).observe(canvas.parentElement)

  const fingers = new Map()
  let gap = 0
  canvas.addEventListener('pointerdown', e => {
    fingers.set(e.pointerId, e)
    canvas.setPointerCapture(e.pointerId)
    gap = 0
  })
  canvas.addEventListener('pointermove', e => {
    const old = fingers.get(e.pointerId)
    if (!old) return
    fingers.set(e.pointerId, e)
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], now = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      if (gap) zoom = Math.min(4, Math.max(0.6, zoom * now / gap))
      gap = now
    } else {
      yaw += (e.clientX - old.clientX) * 0.01
      pitch = Math.min(1.3, Math.max(-1.3, pitch + (e.clientY - old.clientY) * 0.01))
    }
    draw()
  })
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => { fingers.delete(e.pointerId); gap = 0 })
  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    zoom = Math.min(4, Math.max(0.6, zoom * Math.exp(-e.deltaY * 0.0012)))
    draw()
  }, { passive: false })
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]
    if (!step) return
    e.preventDefault()
    yaw += step[0]
    pitch = Math.min(1.3, Math.max(-1.3, pitch + step[1]))
    draw()
  })

  return {
    show(result) {
      const [w, h, d] = result.size, { hole } = result.plan
      base.geometry.dispose()
      top.geometry.dispose()
      base.geometry = shape(result.parts.base)
      top.geometry = result.parts.top ? shape(result.parts.top) : new BufferGeometry()
      const x = hole.x - result.shift[0], y = hole.y - result.shift[1], len = Math.hypot(x, y) || 1
      loop.visible = hole.edge < RING
      loop.rotation.set(Math.PI / 2, 0, 0)
      loop.rotation.order = 'ZXY'
      loop.rotation.z = Math.atan2(y, x)
      loop.position.set(x + x / len * RING, y + y / len * RING, d / 2)
      const hang = loop.visible ? RING - hole.edge / 2 : 0
      body.position.set(-x / len * hang, -y / len * hang, -d / 2)
      wide = w / 2 + Math.abs(x / len * hang) + 5
      high = h / 2 + Math.abs(y / len * hang) + 5
      const s = sun.shadow.camera, reach = Math.max(wide, high) * 1.6
      s.left = s.bottom = -reach
      s.right = s.top = reach
      s.near = 20
      s.far = 320
      s.updateProjectionMatrix()
      draw()
    },
    paint(under, over) {
      base.material.color.set(under)
      top.material.color.set(over)
      draw()
    },
    theme(dark) {
      shade.opacity = dark ? 0.55 : 0.2
      draw()
    },
  }
}

function shape({ verts, faces }) {
  const n = faces.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), around = new Map()
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = verts[faces[i] * 3 + k] / 1000
  for (let i = 0; i < n * 3; i += 9) {
    const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2]
    const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2]
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    const len = Math.hypot(x, y, z) || 1
    x /= len; y /= len; z /= len
    const side = Math.abs(z) < 0.5
    for (let k = 0; k < 9; k += 3) {
      nor[i + k] = x; nor[i + k + 1] = y; nor[i + k + 2] = side ? 0 : Math.sign(z)
      if (!side) continue
      const v = faces[(i + k) / 3]
      if (!around.has(v)) around.set(v, [])
      around.get(v).push(x, y)
    }
  }
  for (let i = 0; i < n; i++) {
    if (nor[i * 3 + 2]) continue
    const list = around.get(faces[i]), x = nor[i * 3], y = nor[i * 3 + 1]
    let sx = 0, sy = 0
    for (let k = 0; k < list.length; k += 2) if (list[k] * x + list[k + 1] * y > 0.75) { sx += list[k]; sy += list[k + 1] }
    const len = Math.hypot(sx, sy) || 1
    nor[i * 3] = sx / len
    nor[i * 3 + 1] = sy / len
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3))
  return g
}
