import { DEFAULTS } from './core/keychain.js'
import { stl, threeMf } from './core/files.js'
import { createPlan } from './plan.js'
import { createPreview } from './preview.js'
import { t, language, setLanguage, firstLanguage } from './text.js'

const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]

const SAMPLES = {
  cat: { paint: ['#ffc83d', '#2a3138'] },
  home: { paint: ['#f3efe6', '#c23b2e'] },
  planet: { paint: ['#1d3557', '#f2a65a'], options: { mode: 'colour' } },
}
const LONGEST = 1100

const FRESH = { mode: 'light', level: null, dark: null, count: null, raised: null, cut: true, smooth: null, specks: null, thicken: false, at: null, strokes: [] }

const options = structuredClone(DEFAULTS)
let paint = [null, null], name = 'keychain', picture = null, result = null, problem = null

const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' })
let busy = false, again = false, ticket = 0, slow = 0

const plan = createPlan($('#plan'), {
  onHole(at) {
    const { size } = options
    options.at = [at[0] / size, at[1] / size]
    update()
  },
  onStroke(stroke) {
    options.strokes = [...options.strokes, stroke]
    update()
  },
})

let preview = null
try {
  preview = createPreview($('#solid canvas'))
} catch {
  $('#solid canvas').hidden = true
  $('.nogl').hidden = false
}

function update() {
  if (!picture) return
  if (busy) {
    again = true
    return
  }
  busy = true
  slow = setTimeout(() => { $('#working').hidden = false }, 250)
  worker.postMessage({ id: ++ticket, options })
}

worker.onmessage = ({ data }) => {
  busy = false
  clearTimeout(slow)
  $('#working').hidden = true
  if (data.id === ticket) {
    if (data.error) problem = data.error === 'blank' ? 'blank' : 'failed'
    else {
      problem = null
      result = data.result
      plan.show(result)
      preview?.show(result)
      colour()
    }
    sync()
  }
  if (again) {
    again = false
    update()
  }
}

function colour() {
  const { under, top } = result.tint
  const over = paint[1] ?? top ?? '#2a3138'
  const below = paint[0] ?? under ?? (bright(over) ? '#23292e' : '#f4f1ea')
  $('#baseColour').value = below
  $('#topColour').value = over
  $('#plan').style.setProperty('--under', below)
  $('#plan').style.setProperty('--over', over)
  preview?.paint(below, over)
}

const bright = c => parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5), 16) * 0.11 > 140

function sync() {
  const used = result?.used ?? {}
  const now = { ...options, level: options.level ?? used.level, dark: options.dark ?? used.dark, smooth: options.smooth ?? used.smooth, specks: options.specks ?? used.specks }
  for (const seg of $$('.seg[data-key]')) {
    for (const input of seg.querySelectorAll('input')) input.checked = input.value === String(now[seg.dataset.key])
  }
  for (const input of $$('input[type="range"][data-key]')) {
    const value = now[input.dataset.key]
    if (value === undefined) continue
    input.value = value
    track(input)
    input.parentElement.querySelector('output').textContent = reading(input, value)
  }
  for (const input of $$('input[type="checkbox"][data-key]')) input.checked = !!now[input.dataset.key]
  for (const el of $$('[data-when]')) el.hidden = el.dataset.when !== options.mode
  for (const el of $$('[data-only]')) el.hidden = el.dataset.only !== options.shape
  $('#cutRow').hidden = !used.plain
  $('#reliefName').textContent = t(options.style === 'flat' ? 'depth' : 'height')
  $('#undo').disabled = !options.strokes.length
  $('#recentre').hidden = !options.at

  chips()

  const stale = !!problem && problem !== 'badFile'
  $('#views').classList.toggle('stale', stale)
  const ok = result && !stale && !result.empty
  $('#get3mf').disabled = $('#getStl').disabled = !ok
  const notice = $('#notice'), [words, fix] = notice.children
  const thin = ok ? result.thin : 0
  words.textContent = problem ? t(problem) : result?.empty ? t('empty') : thin ? t(thin === 1 ? 'thin1' : 'thin', { n: thin }) : ''
  notice.hidden = !words.textContent
  fix.hidden = !!problem || !!result?.empty || options.thicken
  if (!result) return
  $('#dims').textContent = result.size.map(v => v.toFixed(1)).join(' × ') + ' mm'
  $('#grams').textContent = t('grams', { n: result.grams < 10 ? result.grams.toFixed(1) : Math.round(result.grams) })
  $('#stlNote').textContent = t(options.style === 'flat' ? 'getStlFlat' : 'getStlNote')
  $('#tip').textContent = options.style === 'flat' ? t('flush', { z: used.relief.toFixed(1) }) : t('swap', { z: options.base.toFixed(1) })
}

function reading(input, value) {
  if (input.dataset.key === 'level') return options.level === null ? t('auto') : String(value)
  const places = (input.step.split('.')[1] ?? '').length
  return `${Number(value).toFixed(places)} ${input.dataset.unit}`
}

function track(input) {
  input.style.setProperty('--at', (input.value - input.min) / (input.max - input.min) * 100 + '%')
}

function chips() {
  const list = result?.palette
  if (!list) return
  const box = $('#chips'), raised = result.used.raised
  box.replaceChildren(...list.map((c, k) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.style.setProperty('--c', c.hex)
    b.setAttribute('aria-pressed', raised.includes(k))
    b.setAttribute('aria-label', c.hex)
    b.onclick = () => {
      options.raised = raised.includes(k) ? raised.filter(i => i !== k) : [...raised, k].sort()
      paint = [null, null]
      update()
      queueMicrotask(() => box.children[k]?.focus())
    }
    return b
  }))
  $('#count').textContent = list.length
  $('#fewer').disabled = list.length <= 1
  $('#more').disabled = list.length >= 6
}

$('#panel').addEventListener('input', e => {
  const input = e.target, key = input.dataset.key ?? input.closest('[data-key]')?.dataset.key
  if (!key) return
  if (input.type === 'checkbox') options[key] = input.checked
  else if (input.type === 'range') options[key] = Number(input.value)
  else options[key] = input.value === 'true' ? true : input.value === 'false' ? false : input.value
  if (['mode', 'dark'].includes(key)) paint = [null, null]
  sync()
  update()
})
$('#panel').addEventListener('submit', e => e.preventDefault())

for (const [id, by] of [['#fewer', -1], ['#more', 1]]) {
  $(id).onclick = () => {
    options.count = Math.min(6, Math.max(1, result.palette.length + by))
    options.raised = null
    update()
  }
}
$('#recentre').onclick = () => {
  options.at = null
  update()
}
$('#notice button').onclick = () => {
  options.thicken = true
  update()
}
$('#undo').onclick = () => {
  options.strokes = options.strokes.slice(0, -1)
  update()
}
$('#peek').onclick = e => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'
  e.currentTarget.setAttribute('aria-pressed', on)
  plan.peek(on)
}
for (const b of $$('[data-tool]')) {
  if (b.tagName !== 'BUTTON') continue
  b.onclick = () => {
    for (const o of $$('button[data-tool]')) o.setAttribute('aria-pressed', o === b)
    $('.brush').hidden = b.dataset.tool === 'move'
    plan.tool(b.dataset.tool)
  }
}
$('#brush').oninput = e => {
  track(e.target)
  $('.brush output').textContent = `${Number(e.target.value).toFixed(1)} mm`
  plan.brush(Number(e.target.value))
}
for (const [i, id] of ['#baseColour', '#topColour'].entries()) {
  $(id).oninput = e => {
    paint[i] = e.target.value
    if (result) colour()
  }
}
$('#switch').addEventListener('change', e => { $('#views').dataset.view = e.target.value })

async function open(blob, label, preset = {}) {
  const url = URL.createObjectURL(blob), img = new Image()
  img.src = url
  try {
    await img.decode()
    // SVG without a size
    const w0 = img.naturalWidth || 1000, h0 = img.naturalHeight || 1000
    const k = Math.min(LONGEST / Math.max(w0, h0), Math.max(1, 400 / Math.max(w0, h0)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w0 * k))
    canvas.height = Math.max(1, Math.round(h0 * k))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    picture = ctx.getImageData(0, 0, canvas.width, canvas.height)
    plan.picture(canvas.toDataURL(), canvas.width)
  } catch {
    problem = 'badFile'
    sync()
    return
  } finally {
    URL.revokeObjectURL(url)
  }
  Object.assign(options, structuredClone(FRESH), preset.options)
  paint = preset.paint ?? [null, null]
  name = label.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 60) || 'keychain'
  for (const b of $$('[data-sample]')) b.setAttribute('aria-pressed', b.dataset.sample === preset.key)
  worker.postMessage({ picture: { data: picture.data, width: picture.width, height: picture.height } })
  update()
}

async function sample(key) {
  const file = await fetch(`samples/${key}.svg`)
  await open(await file.blob(), key, { ...SAMPLES[key], key })
}

$('#file').onchange = e => {
  const [file] = e.target.files
  if (file) open(file, file.name)
  e.target.value = ''
}
for (const b of $$('[data-sample]')) b.onclick = () => sample(b.dataset.sample)

let depth = 0
const files = e => e.dataTransfer?.types.includes('Files')
addEventListener('dragenter', e => { if (files(e)) { depth++; $('#veil').hidden = false } })
addEventListener('dragleave', e => { if (files(e) && --depth <= 0) { depth = 0; $('#veil').hidden = true } })
addEventListener('dragover', e => { if (files(e)) e.preventDefault() })
addEventListener('drop', e => {
  if (!files(e)) return
  e.preventDefault()
  depth = 0
  $('#veil').hidden = true
  const [file] = e.dataTransfer.files
  if (file) open(file, file.name)
})
addEventListener('paste', e => {
  const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/'))
  if (file) open(file, 'pasted.png')
})

function save(bytes, file, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type }))
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
$('#getStl').onclick = () => save(stl(result.parts.single), `${name}-keychain.stl`, 'model/stl')
$('#get3mf').onclick = async () => {
  const parts = [{ name: 'Base', colour: $('#baseColour').value, mesh: result.parts.base }, { name: 'Picture', colour: $('#topColour').value, mesh: result.parts.top }]
  save(await threeMf(parts, `${name} keychain`), `${name}-keychain.3mf`, 'model/3mf')
}

function speak(lang) {
  setLanguage(lang)
  for (const b of $$('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === lang)
  plan.label()
  sync()
}
for (const b of $$('[data-lang]')) {
  b.onclick = () => {
    localStorage.setItem('image2keychain.lang', b.dataset.lang)
    speak(b.dataset.lang)
  }
}

const night = matchMedia('(prefers-color-scheme: dark)')
night.addEventListener('change', () => preview?.theme(night.matches))
preview?.theme(night.matches)
track($('#brush'))
speak(firstLanguage())
document.fonts?.ready.then(() => plan.label())
sample('cat')
