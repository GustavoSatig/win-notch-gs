// Vidro fosco (lib/glass.ts, lib/look.ts, lib/style.ts): padrão e normalização, contraste do texto branco sobre papel de parede branco,
// imagem ancorada (parada na tela) nos casos do notch, da ilha, do dock e de "Os dois", e o que não pode ir ao celular
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

const { DEFAULT_LOOK, normalizeLook, normalizeGlass, contrast, luminance, INK_LIGHT } = await import('../../src/lib/look.ts')
const { GLASS_ALPHA, GLASS_ALPHA_DARK, GLASS_DARK_LUM, GLASS_BRIGHT_LUM, GLASS_SHINE_TOP, GLASS_MIN_CONTRAST, glassOffsets, glassAlpha, glassShine, backdropOf, surfaceRect } = await import('../../src/lib/glass.ts')
const { STYLE_PRESETS, BACKGROUND_SWATCHES, DEFAULT_SURFACE, presetOf, clampDark, MAX_BACKGROUND_L, hexToOklab, oklabToHex } = await import('../../src/lib/style.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { canWallpaper, can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { MIRROR_KIND, RELAY_KIND, REMOTE_CAPS, remoteCapabilities } = await import('../../src/lib/remote.ts')

test('padrão: vidro desligado; valor inválido vira desligado', () => {
  assert.equal(DEFAULT_LOOK.glass, 'off')
  assert.equal(DEFAULT_SETTINGS.look.glass, 'off')
  assert.equal(normalizeLook({}).glass, 'off')
  assert.equal(normalizeLook({ glass: 'soft' }).glass, 'soft')
  assert.equal(normalizeLook({ glass: 'strong' }).glass, 'strong')
  for (const bad of ['forte', 'on', 1, true, null, undefined, {}]) assert.equal(normalizeGlass(bad), 'off')
  assert.equal(normalizeSettings({ look: { glass: 'strong' } }).look.glass, 'strong')
  assert.equal(normalizeSettings({}).look.glass, 'off') // host antigo, sem look
})

test('opacidades do plano: 0,86 (suave) e 0,78 (forte)', () => {
  assert.deepEqual(GLASS_ALPHA, { soft: 0.86, strong: 0.78 })
})

// O pior caso do texto: papel de parede branco. O fundo com a opacidade do vidro por cima do branco, medido contra o texto branco
const blendOnWhite = (bg, alpha) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(bg.slice(i, i + 2), 16) * alpha + 255 * (1 - alpha)).toString(16).padStart(2, '0')).join('').toUpperCase()

function surfacesOf() {
  const out = []
  for (const p of STYLE_PRESETS) out.push([`tema ${p.label}`, clampDark(p.surface.background.color)])
  for (const s of BACKGROUND_SWATCHES) out.push([`paleta ${s.label}`, clampDark(s.color)])
  out.push(['padrão', clampDark(DEFAULT_SURFACE.background.color)])
  // a cor mais clara que o Estilo deixa passar (clampDark prende em MAX_BACKGROUND_L), em vários tons
  for (const hex of ['#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#00FFFF', '#FF00FF', '#B0B0B0']) out.push([`mais clara ${hex}`, clampDark(hex)])
  return out
}

test('contraste: texto branco sobre papel de parede branco, em todo fundo do Estilo, nos dois níveis', () => {
  for (const level of ['soft', 'strong']) {
    for (const [name, bg] of surfacesOf()) {
      const ratio = contrast(INK_LIGHT, blendOnWhite(bg, GLASS_ALPHA[level]))
      assert.ok(ratio >= GLASS_MIN_CONTRAST, `${level} ${name} (${bg}): contraste ${ratio.toFixed(2)}`)
    }
  }
})

test('contraste: medidas de referência (fundo padrão e o mais claro permitido)', () => {
  const dark = clampDark(DEFAULT_SURFACE.background.color)
  const lightest = oklabToHex({ ...hexToOklab('#808080'), L: MAX_BACKGROUND_L })
  assert.ok(contrast(INK_LIGHT, blendOnWhite(dark, GLASS_ALPHA.strong)) >= 7, 'fundo padrão a 0,78: contraste alto')
  assert.ok(contrast(INK_LIGHT, blendOnWhite(lightest, GLASS_ALPHA.strong)) >= GLASS_MIN_CONTRAST, 'o fundo mais claro permitido a 0,78 ainda passa')
  // por que o piso é 0,78: com 0,5 o mesmo fundo claro já fica abaixo do mínimo
  assert.ok(contrast(INK_LIGHT, blendOnWhite(lightest, 0.5)) < GLASS_MIN_CONTRAST, 'a 0,5 o fundo claro perderia contraste')
  assert.ok(contrast(INK_LIGHT, blendOnWhite(dark, 0.5)) < contrast(INK_LIGHT, blendOnWhite(dark, 0.78)))
})

// ---------- transparência conforme o papel de parede ----------
test('papel claro ou sem medida: as opacidades de sempre e sem reflexo; papel escuro: bem mais transparente, com reflexo', () => {
  for (const level of ['soft', 'strong']) {
    for (const lum of [null, 1, GLASS_BRIGHT_LUM]) assert.equal(glassAlpha(level, lum), GLASS_ALPHA[level])
    for (const lum of [0, GLASS_DARK_LUM]) assert.equal(glassAlpha(level, lum), GLASS_ALPHA_DARK[level])
    const mid = glassAlpha(level, (GLASS_DARK_LUM + GLASS_BRIGHT_LUM) / 2)
    assert.ok(mid > GLASS_ALPHA_DARK[level] && mid < GLASS_ALPHA[level])
  }
  assert.ok(glassAlpha('strong', 0) < glassAlpha('soft', 0))
  assert.deepEqual([null, 1, 0].map(glassShine), [0, 0, 1])
})

test('contraste: em todo cinza e cor do papel de parede, todo fundo do Estilo, com o reflexo por cima', () => {
  const papers = Array.from({ length: 52 }, (_, i) => '#' + (i * 5).toString(16).padStart(2, '0').repeat(3))
  for (const c of ['30', '60', '90', 'C0', 'FF']) papers.push('#' + c + '0000', '#00' + c + '00', '#0000' + c, '#' + c + c + '00', '#00' + c + c, '#' + c + '00' + c)
  const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('')
  for (const level of ['soft', 'strong']) {
    for (const [name, bg] of surfacesOf()) {
      for (const paper of papers) {
        const lum = luminance(paper)
        const shown = mix('#FFFFFF', mix(bg, paper, glassAlpha(level, lum)), GLASS_SHINE_TOP * glassShine(lum))
        const ratio = contrast(INK_LIGHT, shown)
        assert.ok(ratio >= GLASS_MIN_CONTRAST, `${level} ${name} (${bg}) sobre ${paper}: ${ratio.toFixed(2)}`)
      }
    }
  }
})

test('mede só o que está atrás da superfície: um ponto branco longe não conta, dentro conta', () => {
  const cols = 64, rows = 36
  const data = new Uint8ClampedArray(cols * rows * 4)
  for (let i = 0; i < cols * rows; i++) data.set([5, 10, 48, 255], i * 4)
  const geo = { w: 1920, h: 1080, x: 510, y: 0 }
  const view = { x: 0, y: 0, w: 900, h: 420 }
  const put = (x, y) => data.set([255, 255, 255, 255], (y * cols + x) * 4)
  put(32, 30)
  const far = backdropOf({ cols, rows, data }, geo, view)
  assert.ok(far.brightest < GLASS_DARK_LUM)
  assert.equal(far.top, 'rgb(5 10 48)')
  assert.ok(backdropOf({ cols, rows, data }, { ...geo, y: 660 }, view).brightest > 0.99) // o dock, na base, pega o ponto
  put(32, 5)
  assert.ok(backdropOf({ cols, rows, data }, geo, view).brightest > 0.99)
  // o dock fechado não mede a janela inteira: um ponto claro no meio da tela, dentro da janela dele, não conta
  data.set([5, 10, 48, 255], (30 * cols + 32) * 4)
  put(32, 24)
  const base = surfaceRect({ cx: 450, edge: 'bottom', at: 6, winH: 420 }, { w: 520, h: 40 })
  assert.deepEqual(base, { x: 190, y: 374, w: 520, h: 40 })
  assert.ok(backdropOf({ cols, rows, data }, { ...geo, y: 660 }, base).brightest < GLASS_DARK_LUM)
  assert.ok(backdropOf({ cols, rows, data }, { ...geo, y: 660 }, view).brightest > 0.99)
  // janela saindo da tela não lê fora da imagem
  assert.ok(Number.isFinite(backdropOf({ cols, rows, data }, { ...geo, x: -200, y: 900 }, view).brightest))
})

test('o reflexo do CSS usa o mesmo branco que o teste de contraste', () => {
  assert.match(read('../../src/styles/glass.css'), new RegExp(`linear-gradient\\(180deg, rgb\\(255 255 255 / ${GLASS_SHINE_TOP}\\)`))
})

// ---------- imagem ancorada ----------
// Cada caso: a superfície (centro, ponta presa e tamanho) numa janela com canto (x, y) dentro da tela w x h. A imagem tem que cair em (0, 0) da tela
function imageInWindow(box, anchor, geo) {
  const off = glassOffsets(anchor, geo)
  // left: 50% do contêiner + margin-left
  const left = box.cx - box.w / 2 + box.w / 2 + off.marginLeft
  let top
  if (anchor.edge === 'top') top = box.top + off.top
  else {
    const boxBottom = anchor.winH - anchor.at
    top = boxBottom - off.bottom - geo.h // bottom: distância da borda de baixo da caixa à de baixo da imagem
  }
  return { left, top }
}

const GEO = { w: 1706.7, h: 1066.7, x: 403.3, y: 0 } // 2560 x 1600 a 150 %: janela de 900 px no centro, no topo
const CASES = [
  { name: 'notch no topo, fechado', anchor: { cx: 450, edge: 'top', at: 0, winH: 420 }, size: { w: 190, h: 34 }, geo: GEO },
  { name: 'notch no topo, painel aberto', anchor: { cx: 450, edge: 'top', at: 0, winH: 420 }, size: { w: 760, h: 310 }, geo: GEO },
  { name: 'notch deslocado dentro da janela (dx)', anchor: { cx: 450 + 120, edge: 'top', at: 0, winH: 420 }, size: { w: 760, h: 310 }, geo: GEO },
  { name: 'ilha solta no meio da tela', anchor: { cx: 450, edge: 'top', at: 30, winH: 420 }, size: { w: 340, h: 34 }, geo: { ...GEO, x: 100, y: 300 } },
  { name: 'ilha solta embaixo (abre para cima)', anchor: { cx: 450, edge: 'bottom', at: 30, winH: 420 }, size: { w: 760, h: 310 }, geo: { ...GEO, x: 100, y: 646.7 } },
  { name: 'dock embaixo: base', anchor: { cx: 450, edge: 'bottom', at: 6, winH: 420 }, size: { w: 520, h: 40 }, geo: { ...GEO, y: 646.7 } },
  { name: 'dock embaixo: cartão aberto', anchor: { cx: 450, edge: 'bottom', at: 54, winH: 420 }, size: { w: 760, h: 310 }, geo: { ...GEO, y: 646.7 } },
  { name: 'dock no topo: base', anchor: { cx: 450, edge: 'top', at: 0, winH: 420 }, size: { w: 520, h: 40 }, geo: GEO },
  { name: 'dock no topo: cartão', anchor: { cx: 450, edge: 'top', at: 48, winH: 420 }, size: { w: 760, h: 310 }, geo: GEO },
  { name: 'dock em tela menor (125 %, janela G)', anchor: { cx: 391, edge: 'bottom', at: 6, winH: 365 }, size: { w: 500, h: 40 }, geo: { w: 1536, h: 864, x: 377, y: 499 } },
  { name: 'o dock de "Os dois": janela própria na base', anchor: { cx: 450, edge: 'bottom', at: 6, winH: 420 }, size: { w: 520, h: 40 }, geo: { ...GEO, y: 646.7 } },
]

test('a imagem fica parada na tela: o canto dela cai em (0, 0) em todos os lugares', () => {
  for (const c of CASES) {
    const box = { cx: c.anchor.cx, w: c.size.w, top: c.anchor.edge === 'top' ? c.anchor.at : c.anchor.winH - c.anchor.at - c.size.h }
    const at = imageInWindow(box, c.anchor, c.geo)
    assert.ok(Math.abs(at.left + c.geo.x) < 1e-6, `${c.name}: esquerda ${at.left} + x ${c.geo.x}`)
    assert.ok(Math.abs(at.top + c.geo.y) < 1e-6, `${c.name}: topo ${at.top} + y ${c.geo.y}`)
  }
})

test('a imagem não escorrega quando a caixa cresce (nada na posição depende do tamanho dela)', () => {
  for (const c of CASES) {
    const a = glassOffsets(c.anchor, c.geo)
    for (const size of [{ w: 120, h: 6 }, { w: 190, h: 34 }, { w: 760, h: 310 }, { w: 782, h: 365 }]) {
      const box = { cx: c.anchor.cx, w: size.w, top: c.anchor.edge === 'top' ? c.anchor.at : c.anchor.winH - c.anchor.at - size.h }
      const at = imageInWindow(box, c.anchor, c.geo)
      assert.ok(Math.abs(at.left + c.geo.x) < 1e-6 && Math.abs(at.top + c.geo.y) < 1e-6, `${c.name} com ${size.w}x${size.h}`)
    }
    assert.deepEqual(a, glassOffsets(c.anchor, c.geo))
  }
})

test('"Os dois": cada janela ancora a sua imagem (o canto de cada uma é outro)', () => {
  const notch = { cx: 450, edge: 'top', at: 0, winH: 420 }
  const dock = { cx: 450, edge: 'bottom', at: 6, winH: 420 }
  const geoNotch = { w: 1706.7, h: 1066.7, x: 403.3, y: 0 }
  const geoDock = { w: 1706.7, h: 1066.7, x: 403.3, y: 646.7 }
  const a = glassOffsets(notch, geoNotch)
  const b = glassOffsets(dock, geoDock)
  assert.ok('top' in a && 'bottom' in b)
  assert.notEqual(a.top, b.bottom)
  // o dock, no pé da tela, vê a parte de baixo do papel de parede: sua imagem sobe até o topo da janela dele
  const boxDock = { cx: 450, w: 520, top: 420 - 6 - 40 }
  const at = imageInWindow(boxDock, dock, geoDock)
  assert.ok(Math.abs(at.top + geoDock.y) < 1e-6)
})

// ---------- tema Vidro, capacidade e celular ----------
test('o tema Vidro: dedutível pelos valores, liga o suave e é o único que liga', () => {
  const glass = STYLE_PRESETS.find((p) => p.id === 'glass')
  assert.ok(glass, 'o tema Vidro existe')
  assert.equal(glass.glass, 'soft')
  assert.equal(glass.accent, 'white')
  assert.equal(presetOf(glass.surface), 'glass')
  assert.deepEqual(STYLE_PRESETS.filter((p) => p.glass).map((p) => p.id), ['glass'])
  assert.equal(new Set(STYLE_PRESETS.map((p) => p.id)).size, STYLE_PRESETS.length)
  for (const p of STYLE_PRESETS.filter((q) => q.id !== 'glass')) assert.notEqual(presetOf(p.surface), 'glass')
})

test('capacidade wallpaper: ausente vale false (host antigo, Linux), ao contrário das outras', () => {
  assert.equal(canWallpaper(DEFAULT_CAPABILITIES), false)
  assert.equal(can(DEFAULT_CAPABILITIES, 'wallpaper'), true) // can() é "ausente = tem": por isso o ajudante próprio
  assert.equal(canWallpaper({ ...DEFAULT_CAPABILITIES, caps: { wallpaper: true } }), true)
  assert.equal(canWallpaper({ ...DEFAULT_CAPABILITIES, caps: { wallpaper: false } }), false)
})

test('celular: nada do vidro vai (mensagem, pedido e capacidade)', () => {
  assert.equal(MIRROR_KIND.wallpaper, 'skip')
  assert.equal(RELAY_KIND.wallpaperWatch, 'drop')
  assert.equal(REMOTE_CAPS.wallpaper, 'off')
  const real = { ...DEFAULT_CAPABILITIES, caps: { wallpaper: true } }
  assert.equal(canWallpaper(remoteCapabilities(real)), false)
})

test('celular: o espelho do host (phone/mirror.js) descarta a imagem do papel de parede, mas deixa passar a capa', async () => {
  const { createRequire } = await import('node:module')
  const { sanitize } = createRequire(import.meta.url)('../../../phone/mirror.js')
  const data = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  assert.equal(sanitize({ type: 'image', key: 'wallpaper:0123456789ab', data }), null)
  assert.equal(sanitize({ type: 'wallpaper', image: 'wallpaper:0123456789ab', w: 1, h: 1, x: 0, y: 0 }), null)
  assert.deepEqual(sanitize({ type: 'image', key: 'cover:abc', data }), { type: 'image', key: 'cover:abc', data })
})
