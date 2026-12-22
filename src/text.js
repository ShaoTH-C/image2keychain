const TEXT = {
  en: {
    tagline: 'Turn a picture into a two-colour keychain you can 3D print.',
    choose: 'Choose a picture',
    drop: 'or drop one on the page',
    samples: 'Samples',
    cat: 'Cat', home: 'Home', planet: 'Planet',
    flatView: 'Plan', solidView: '3D',
    dragHole: 'Drag the hole',
    hole: 'Ring hole',
    move: 'Move the hole', add: 'Paint raised', wipe: 'Paint flat', undo: 'Undo', photo: 'Show the picture',
    brush: 'Brush',
    standsOut: 'What stands out',
    light: 'Brightness', colour: 'Colour',
    dark: 'Dark parts', bright: 'Light parts',
    level: 'Threshold',
    count: 'Colours', fewer: 'Fewer colours', more: 'More colours',
    chips: 'Tap a colour to raise or lower it.',
    cut: 'Leave out the background',
    edges: 'Edges',
    smooth: 'Smoothing', specks: 'Ignore spots under', thicken: 'Thicken thin lines',
    base: 'Base',
    outline: 'Outline', rect: 'Rectangle', circle: 'Circle',
    margin: 'Border', holes: 'Cut holes through', thickness: 'Thickness',
    relief: 'Relief',
    raised: 'Raised', flat: 'Flush', height: 'Height', depth: 'Depth',
    size: 'Size',
    picture: 'Picture', holeSize: 'Ring hole', recentre: 'Hole back on top',
    colours: 'Colours', baseColour: 'Base', topColour: 'Picture',
    grams: 'up to {n} g of PLA',
    get3mf: 'Download 3MF', get3mfNote: 'two colours',
    getStl: 'Download STL', getStlNote: 'one piece', getStlFlat: 'one piece, engraved',
    swap: 'No multi-colour printer? Print the STL and change filament at {z} mm.',
    flush: 'The picture sits {z} mm deep in the base, so the front stays flat.',
    thin1: 'One spot is thinner than 0.4 mm and will not print.',
    thin: '{n} spots are thinner than 0.4 mm and will not print.',
    fix: 'Thicken them',
    empty: 'Nothing stands out. Move the threshold or pick a colour.',
    blank: 'This picture is empty.',
    badFile: 'That file is not a picture this browser can open.',
    failed: 'This shape could not be made into a solid. Try more smoothing.',
    noWebgl: 'The 3D view needs WebGL. Downloads still work.',
    auto: 'Auto',
  },
  zh: {
    tagline: '把图片变成能 3D 打印的双色钥匙扣。',
    choose: '选择图片',
    drop: '或把图片拖进页面',
    samples: '示例',
    cat: '猫', home: '小屋', planet: '行星',
    flatView: '平面', solidView: '立体',
    dragHole: '拖动圆孔',
    hole: '挂孔',
    move: '移动挂孔', add: '涂成凸起', wipe: '涂成底面', undo: '撤销', photo: '显示原图',
    brush: '笔刷',
    standsOut: '凸起部分',
    light: '按明暗', colour: '按颜色',
    dark: '深色部分', bright: '浅色部分',
    level: '分界',
    count: '颜色数', fewer: '减少颜色', more: '增加颜色',
    chips: '点一下颜色，切换凸起或底面。',
    cut: '去掉背景',
    edges: '边缘',
    smooth: '平滑', specks: '忽略小于', thicken: '加粗细线',
    base: '底板',
    outline: '沿轮廓', rect: '矩形', circle: '圆形',
    margin: '边距', holes: '镂空', thickness: '厚度',
    relief: '图案',
    raised: '凸起', flat: '齐平', height: '高度', depth: '深度',
    size: '尺寸',
    picture: '图案', holeSize: '挂孔', recentre: '挂孔回到顶部',
    colours: '颜色', baseColour: '底板', topColour: '图案',
    grams: '最多约 {n} 克 PLA',
    get3mf: '下载 3MF', get3mfNote: '双色',
    getStl: '下载 STL', getStlNote: '单个实体', getStlFlat: '单个实体，凹刻',
    swap: '单色打印机可以打 STL，在 {z} mm 处换料。',
    flush: '图案嵌入底板 {z} mm，正面是平的。',
    thin1: '有 1 处细于 0.4 mm，打印不出来。',
    thin: '有 {n} 处细于 0.4 mm，打印不出来。',
    fix: '加粗',
    empty: '没有凸起的部分。调一下分界，或者选一种颜色。',
    blank: '这张图片是空白的。',
    badFile: '浏览器打不开这个文件，换一张图片试试。',
    failed: '这个形状没法生成实体，把平滑调高再试。',
    noWebgl: '立体预览需要 WebGL，下载不受影响。',
    auto: '自动',
  },
}

let lang = 'en'

export const language = () => lang

export function t(key, values = {}) {
  return TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k) => values[k])
}

export function setLanguage(next, root = document) {
  lang = next
  root.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t)
  for (const el of root.querySelectorAll('[data-label]')) {
    el.setAttribute('aria-label', t(el.dataset.label))
    el.title = t(el.dataset.label)
  }
}

export function firstLanguage() {
  const saved = localStorage.getItem('image2keychain.lang')
  if (saved in TEXT) return saved
  return (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

export const keys = Object.fromEntries(Object.entries(TEXT).map(([k, v]) => [k, Object.keys(v)]))
