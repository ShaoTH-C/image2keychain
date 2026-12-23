const TEXT = {
  en: {
    choose: 'Choose a picture',
    samples: 'Samples',
    cat: 'Cat', home: 'Home', planet: 'Planet',
    flatView: 'Plan', solidView: '3D',
    hole: 'Ring hole',
    move: 'Move hole', add: 'Paint raised', wipe: 'Paint flat', undo: 'Undo', photo: 'Show picture',
    brush: 'Brush',
    standsOut: 'Raised part',
    light: 'Brightness', colour: 'Colour',
    dark: 'Dark', bright: 'Light',
    level: 'Threshold',
    count: 'Colours', fewer: 'Fewer colours', more: 'More colours',
    cut: 'Remove background',
    edges: 'Edges',
    smooth: 'Smoothing', specks: 'Minimum area', thicken: 'Thicken thin lines',
    base: 'Base',
    outline: 'Outline', rect: 'Rectangle', circle: 'Circle',
    margin: 'Border', holes: 'Cut holes through', thickness: 'Thickness',
    relief: 'Relief',
    raised: 'Raised', flat: 'Flush', height: 'Height', depth: 'Depth',
    size: 'Size',
    picture: 'Picture', holeSize: 'Ring hole', recentre: 'Reset hole',
    colours: 'Colours', baseColour: 'Base', topColour: 'Picture',
    get3mf: 'Download 3MF', getStl: 'Download STL',
    thin1: '1 spot too thin for a 0.4 mm nozzle',
    thin: '{n} spots too thin for a 0.4 mm nozzle',
    fix: 'Thicken',
    empty: 'Nothing raised',
    blank: 'Empty picture',
    badFile: 'Cannot open this file',
    failed: 'Could not build a solid, try more smoothing',
    noWebgl: '3D view needs WebGL',
    auto: 'Auto',
  },
  zh: {
    choose: '选择图片',
    samples: '示例',
    cat: '猫', home: '小屋', planet: '行星',
    flatView: '平面', solidView: '立体',
    hole: '挂孔',
    move: '移动挂孔', add: '涂成凸起', wipe: '涂成底板', undo: '撤销', photo: '显示原图',
    brush: '笔刷',
    standsOut: '凸起部分',
    light: '按明暗', colour: '按颜色',
    dark: '深色', bright: '浅色',
    level: '阈值',
    count: '颜色数', fewer: '减少颜色', more: '增加颜色',
    cut: '去除背景',
    edges: '边缘',
    smooth: '平滑', specks: '最小面积', thicken: '加粗细线',
    base: '底板',
    outline: '轮廓', rect: '矩形', circle: '圆形',
    margin: '边距', holes: '镂空', thickness: '厚度',
    relief: '图案',
    raised: '凸起', flat: '齐平', height: '高度', depth: '深度',
    size: '尺寸',
    picture: '图案', holeSize: '挂孔', recentre: '重置挂孔',
    colours: '颜色', baseColour: '底板', topColour: '图案',
    get3mf: '下载 3MF', getStl: '下载 STL',
    thin1: '1 处过细（0.4 mm 喷嘴）',
    thin: '{n} 处过细（0.4 mm 喷嘴）',
    fix: '加粗',
    empty: '没有凸起部分',
    blank: '空白图片',
    badFile: '无法打开这个文件',
    failed: '无法生成实体，请调高平滑',
    noWebgl: '立体预览需要 WebGL',
    auto: '自动',
  },
}

let lang = 'en'

export function t(key, values = {}) {
  return TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k) => values[k])
}

export function setLanguage(next, root = document) {
  lang = next
  root.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t)
  for (const el of root.querySelectorAll('[data-label]')) {
    el.setAttribute('aria-label', t(el.dataset.label))
    if (el.tagName === 'BUTTON') el.title = t(el.dataset.label)
  }
}

export function firstLanguage() {
  const saved = localStorage.getItem('image2keychain.lang')
  if (saved in TEXT) return saved
  return (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

export const keys = Object.fromEntries(Object.entries(TEXT).map(([k, v]) => [k, Object.keys(v)]))
