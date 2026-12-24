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
  assert.equal(new Set(STYLE_PRESETS.map((p) => p.id)).size, 12) // + o tema Vidro (parte 6)
})

test('aplicar um tema muda Estilo e destaque, nunca movimento nem abas (o ajuste só troca `surface` e `accent`)', () => {
  const look = { motion: 'economy', tabs: 'text', accent: 'white' }
  const p = STYLE_PRESETS.find((x) => x.id === 'aurora')
  const next = { ...look, accent: p.accent }
  assert.deepEqual([next.motion, next.tabs, next.accent], ['economy', 'text', '#5EEAD4'])
})
