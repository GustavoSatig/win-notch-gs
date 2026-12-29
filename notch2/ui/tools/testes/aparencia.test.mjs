// Aparência (lib/look.ts): padrão, normalização, contraste do destaque e temas com destaque próprio
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { DEFAULT_LOOK, normalizeLook, contrast, accentInk, accentVars, ACCENT_COLORS, MOTION_OPTIONS, INK_DARK } = await import('../../src/lib/look.ts')
const { STYLE_PRESETS, presetOf, clampDark } = await import('../../src/lib/style.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { resolveMotion } = await import('../../src/lib/motion.ts')

test('padrão: automático, ícones, branco, vidro desligado', () => {
  assert.deepEqual(DEFAULT_LOOK, { motion: 'auto', tabs: 'icons', accent: 'white', glass: 'off' })
  assert.deepEqual(normalizeLook(undefined), DEFAULT_LOOK)
  assert.deepEqual(normalizeLook('x'), DEFAULT_LOOK)
  assert.deepEqual(normalizeLook(null), DEFAULT_LOOK)
})

test('normalizeLook: valor inválido vira o padrão, campo a campo', () => {
  assert.deepEqual(normalizeLook({ motion: 'fluid', tabs: 'text', accent: '#5eead4' }), { motion: 'fluid', tabs: 'text', accent: '#5EEAD4', glass: 'off' })
  assert.deepEqual(normalizeLook({ motion: 'rapido', tabs: 'texto', accent: 'azul' }), DEFAULT_LOOK)
  assert.deepEqual(normalizeLook({ motion: 5, tabs: true, accent: '#12345' }), DEFAULT_LOOK)
  assert.equal(normalizeLook({ accent: 'mood' }).accent, 'mood')
  assert.equal(normalizeLook({ accent: 'cover' }).accent, 'cover')
  assert.equal(normalizeLook({ motion: 'economy' }).motion, 'economy')
})

test('normalizeSettings: host antigo (sem look) e look do host', () => {
  assert.deepEqual(normalizeSettings({}).look, DEFAULT_LOOK)
  assert.deepEqual(DEFAULT_SETTINGS.look, DEFAULT_LOOK)
  assert.equal(normalizeSettings({ look: { tabs: 'text' } }).look.tabs, 'text')
})

test('o movimento escolhido vale; o Modo Jogo sempre dá economia', () => {
  for (const m of MOTION_OPTIONS.filter((o) => o.id !== 'auto')) {
    assert.equal(resolveMotion({ choice: m.id, systemReduced: true, game: false }), m.id)
    assert.equal(resolveMotion({ choice: m.id, systemReduced: false, game: true }), 'economy')
  }
  assert.equal(resolveMotion({ choice: 'auto', systemReduced: true, game: false }), 'economy')
  assert.equal(resolveMotion({ choice: 'auto', systemReduced: false, game: false }), 'fluid')
})

test('contraste mínimo de 4,5 entre --accent-ink e --accent em todas as amostras', () => {
  const samples = ['#FFFFFF', ...ACCENT_COLORS.map((c) => c.color), ...STYLE_PRESETS.map((p) => p.accent).filter((a) => a.startsWith('#')), '#000000', '#808080', '#FF0000', '#00FF00', '#0000FF', '#8B7CFF', '#F5A524']
  for (const color of samples) {
    const vars = accentVars(color, '#FFFFFF')
    assert.equal(vars['--accent'], color)
    const ratio = contrast(vars['--accent'], vars['--accent-ink'])
    assert.ok(ratio >= 4.5, `${color} com ${vars['--accent-ink']}: ${ratio.toFixed(2)}`)
    assert.equal(vars['--accent-ink'], accentInk(color))
  }
  // as cores do humor (todas as do Neko): o destaque "Humor" usa a cor viva
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
    const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
    assert.ok(contrast(hex, accentInk(hex)) >= 4.5, hex)
  }
})

test('destaque branco: o de sempre (interruptor verde, trilho branco); cor da capa: tinta escura e cai no branco sem capa', () => {
  const white = accentVars('white', '#8B7CFF')
  assert.equal(white['--accent'], '#FFFFFF')
  assert.equal(white['--accent-ui'], '#34D399')
  assert.equal(white['--accent-ink'], INK_DARK)
  const cover = accentVars('cover', '#8B7CFF')
  assert.match(cover['--accent'], /--cover-accent, #FFFFFF/)
  assert.equal(cover['--accent-ink'], INK_DARK)
  assert.equal(accentVars('mood', '#8B7CFF')['--accent'], '#8B7CFF')
  assert.equal(accentVars('mood', 'var(--mood)')['--accent'], '#FFFFFF') // humor que não é hex: branco
})

test('temas: os 4 novos têm fundo e destaque do plano; os 7 de antes ficam com destaque branco', () => {
  const want = { aurora: ['#0B1416', '#5EEAD4'], brasa: ['#17100C', '#FDBA74'], lilas: ['#14101C', '#C4B5FD'], gelo: ['#0E1319', '#7DD3FC'] }
  for (const [id, [bg, accent]] of Object.entries(want)) {
    const p = STYLE_PRESETS.find((x) => x.id === id)
    assert.ok(p, id)
    assert.equal(p.surface.background.color, bg)
    assert.equal(p.accent, accent)
    assert.equal(clampDark(bg), bg)
    assert.equal(presetOf(p.surface), id)
  }
  for (const p of STYLE_PRESETS.slice(0, 7)) assert.equal(p.accent, 'white', p.id)
  assert.equal(new Set(STYLE_PRESETS.map((p) => p.id)).size, 16) // + os 4 coloridos e o tema Vidro
})

test('aplicar um tema muda Estilo e destaque, nunca movimento nem abas (o ajuste só troca `surface` e `accent`)', () => {
  const look = { motion: 'economy', tabs: 'text', accent: 'white' }
  const p = STYLE_PRESETS.find((x) => x.id === 'aurora')
  const next = { ...look, accent: p.accent }
  assert.deepEqual([next.motion, next.tabs, next.accent], ['economy', 'text', '#5EEAD4'])
})

// ---------- Temas de cores (Rosé, Sakura, Oceano, Uva) ----------
const { presetSwatch } = await import('../../src/lib/style.ts')
const { searchSettings } = await import('../../src/lib/settings-index.ts')
const { readdirSync, readFileSync } = await import('node:fs')

const NEW_THEMES = {
  rose: ['Rosé', '#301D1D', '#130A0A', '#F2B8A8'],
  sakura: ['Sakura', '#331626', '#14070F', '#F9A8D4'],
  oceano: ['Oceano', '#0A2233', '#040C13', '#7DD3FC'],
  uva: ['Uva', '#261A3D', '#0E0918', '#C4B5FD'],
}

test('temas de cores: fundo, topo e destaque do plano; clampDark não muda; presetOf devolve o id; sem vidro', () => {
  for (const [id, [label, bg, top, accent]] of Object.entries(NEW_THEMES)) {
    const p = STYLE_PRESETS.find((x) => x.id === id)
    assert.ok(p, id)
    assert.equal(p.label, label)
    assert.equal(p.surface.background.color, bg)
    assert.equal(p.surface.background.top, top)
    assert.equal(p.accent, accent)
    assert.equal(clampDark(bg), bg, id)
    assert.equal(clampDark(top), top, id)
    assert.equal(presetOf(p.surface), id)
    assert.equal(p.glass, undefined, `${id} não liga o vidro`)
    // borda e brilho suave na cor do destaque, sem tom do humor (como a Aurora)
    assert.equal(p.surface.background.moodTint, false)
    assert.deepEqual(p.surface.border, { on: true, color: accent, width: 1 })
    assert.deepEqual(p.surface.glow, { on: true, color: accent, strength: 'soft' })
  }
  // entram depois de Gelo e antes de Vidro
  const ids = STYLE_PRESETS.map((p) => p.id)
  assert.deepEqual(ids.slice(ids.indexOf('gelo') + 1), ['rose', 'sakura', 'oceano', 'uva', 'glass'])
})

// Mistura `fg` com a opacidade `alpha` por cima de `bg` (cor sólida #RRGGBB)
const blend = (fg, bg, alpha) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0')).join('').toUpperCase()

test('contraste em todos os 16 temas: texto branco, texto a 50%, destaque e tinta do destaque, sobre o fundo e sobre o cartão', () => {
  assert.equal(STYLE_PRESETS.length, 16)
  for (const p of STYLE_PRESETS) {
    const bg = clampDark(p.surface.background.color) // ponto mais claro do degradê
    const card = blend('#FFFFFF', bg, 0.035) // cartão do painel: branco a 3,5% por cima
    for (const [name, base] of [['fundo', bg], ['cartão', card]]) {
      assert.ok(contrast('#FFFFFF', base) >= 7, `${p.label}: branco sobre ${name} ${contrast('#FFFFFF', base).toFixed(2)}`)
      const half = blend('#FFFFFF', base, 0.5)
      assert.ok(contrast(half, base) >= 4.5, `${p.label}: branco a 50% sobre ${name} ${contrast(half, base).toFixed(2)}`)
      if (p.accent.startsWith('#')) assert.ok(contrast(p.accent, base) >= 3, `${p.label}: destaque sobre ${name} ${contrast(p.accent, base).toFixed(2)}`)
    }
    if (p.accent.startsWith('#')) assert.ok(contrast(p.accent, accentInk(p.accent)) >= 4.5, `${p.label}: tinta sobre o destaque`)
  }
})

test('presetSwatch: tema com destaque leva as duas cores; os outros, o degradê de sempre', () => {
  for (const [id, [, bg, , accent]] of Object.entries(NEW_THEMES)) {
    const swatch = presetSwatch(STYLE_PRESETS.find((x) => x.id === id))
    assert.ok(swatch.includes(bg) && swatch.includes(accent), id)
    assert.equal(swatch, `linear-gradient(135deg, ${bg} 50%, ${accent} 50%)`)
  }
  const def = STYLE_PRESETS.find((x) => x.id === 'default')
  assert.equal(presetSwatch(def), `linear-gradient(180deg, ${def.surface.background.top}, ${def.surface.background.color})`)
  const minimal = STYLE_PRESETS.find((x) => x.id === 'minimal') // sem topo: o fundo dos dois lados
  assert.equal(presetSwatch(minimal), `linear-gradient(180deg, ${minimal.surface.background.color}, ${minimal.surface.background.color})`)
  const glass = STYLE_PRESETS.find((x) => x.id === 'glass')
  assert.ok(!presetSwatch(glass).startsWith('linear-gradient(135deg'))
})

test('o destaque em hex de cada tema existe em ACCENT_COLORS (a bolinha acende)', () => {
  const colors = ACCENT_COLORS.map((c) => c.color)
  for (const p of STYLE_PRESETS.filter((x) => x.accent.startsWith('#'))) assert.ok(colors.includes(p.accent), `${p.label} ${p.accent}`)
  assert.equal(ACCENT_COLORS.length, 8)
  assert.deepEqual(ACCENT_COLORS.slice(-2).map((c) => c.label), ['Rosé', 'Sakura'])
})

test('menus seguem o tema: nenhum componente tem mais a cor fixa dos menus', () => {
  const dir = new URL('../../src/components/', import.meta.url)
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.tsx'))) {
    const text = readFileSync(new URL(f, dir), 'utf8')
    assert.ok(!text.includes('bg-[#121219]'), `${f} ainda tem bg-[#121219]`)
    assert.ok(!text.includes('bg-[#14141a]'), `${f} ainda tem bg-[#14141a]`)
  }
})

test('busca nos Ajustes: "sakura" e "rosé" caem em Tema do notch', () => {
  for (const q of ['sakura', 'rosé', 'rose', 'oceano', 'uva', 'colorido']) {
    assert.ok(searchSettings(q).entries.some((e) => e.id === 'style.theme'), q)
  }
  for (const q of ['sakura', 'rosé']) assert.ok(searchSettings(q).entries.some((e) => e.id === 'style.accent'), `${q} no destaque`)
})
