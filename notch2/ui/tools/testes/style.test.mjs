// Estilo (lib/style.ts): temas, cor escura do fundo, extensão do brilho (cabe na área clicável) e normalização
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const style = await import('../../src/lib/style.ts')
const { DOCK_CARD_GAP } = await import('../../src/lib/dock.ts')
const { GLOW_MARGIN, SHOULDER } = await import('../../src/lib/bounds.ts')
const { clampDark, hexToOklab, STYLE_PRESETS, BACKGROUND_SWATCHES, GLOW_TABLE, GLOW_STRENGTHS, glowExtent, presetOf, surfaceFor, normalizeStyle, normalizeSurface, styleVars, DEFAULT_SURFACE, DEFAULT_STYLE } = style

test('clampDark: cor clara fica com L <= 0,40; escura volta igual', () => {
  for (const hex of ['#FFFFFF', '#FFFF00', '#00FFFF', '#FF00FF', '#E5E7EB', '#8B7CFF', '#808080']) {
    const out = clampDark(hex)
    assert.ok(hexToOklab(out).L <= 0.4 + 1e-9, `${hex} -> ${out} L=${hexToOklab(out).L}`)
  }
  assert.equal(clampDark('#191923'), '#191923')
  assert.equal(clampDark('#0b0b0d'), '#0B0B0D')
})

test('temas e paleta passam no clampDark sem mudar', () => {
  assert.equal(STYLE_PRESETS.length, 16) // 7 de antes, 4 com destaque, 4 coloridos (Rosé, Sakura, Oceano, Uva) e o Vidro
  for (const p of STYLE_PRESETS) {
    assert.equal(clampDark(p.surface.background.color), p.surface.background.color, p.label)
    if (p.surface.background.top) assert.equal(clampDark(p.surface.background.top), p.surface.background.top, p.label)
    assert.equal(presetOf(p.surface), p.id)
  }
  assert.equal(BACKGROUND_SWATCHES.length, 10)
  for (const s of BACKGROUND_SWATCHES) assert.equal(clampDark(s.color), s.color, s.label)
})

test('brilho: extensão cabe na área clicável de cada peça', () => {
  for (const g of GLOW_STRENGTHS) {
    const box = glowExtent(g, 'box')
    assert.ok(box.bottom <= 32, `${g} caixa embaixo ${box.bottom}`)
    assert.ok(box.side <= GLOW_MARGIN + SHOULDER, `${g} caixa lados ${box.side}`)
    assert.ok(box.top <= GLOW_MARGIN, `${g} caixa em cima ${box.top}`)
    const card = glowExtent(g, 'card')
    assert.ok(card.bottom <= DOCK_CARD_GAP, `${g} cartão embaixo ${card.bottom}`)
    assert.ok(card.side <= GLOW_MARGIN && card.top <= GLOW_MARGIN, `${g} cartão ${JSON.stringify(card)}`)
    assert.deepEqual(glowExtent(g, 'dockBase'), { top: 0, side: 0, bottom: 0 }, `${g} base do dock por dentro`)
    for (const kind of ['box', 'card', 'dockBase']) {
      for (const s of GLOW_TABLE[g].shadows[kind]) assert.ok(s.blur <= 32, `${g} ${kind} desfoque ${s.blur}`)
    }
  }
})

test('Padrão desenha igual a antes (sombra, degradê e borda)', () => {
  const v = styleVars(DEFAULT_SURFACE, '#8B7CFF', 'box')
  assert.equal(v['--bg-top'], '#060609')
  assert.equal(v['--bg-mid'], '#111118')
  assert.equal(v['--bg'], '#191923')
  assert.equal(v['--glow-shadow'], '0 12px 32px -12px var(--glow-c), 0 3px 16px -6px color-mix(in oklab, var(--glow-c) 70%, transparent)')
  assert.equal(v['--glow-c'], 'var(--mood)')
  assert.equal(v['--glow-a'], '0.6')
  assert.equal(v['--border-c'], 'color-mix(in oklab, var(--mood) 75%, transparent)')
  assert.equal(v['--border-w'], '1px')
  // fundo sem topo: sólido (o topo e o meio são a própria cor)
  const solid = styleVars({ ...DEFAULT_SURFACE, background: { color: '#0B0B0D', top: null, moodTint: false } }, '#8B7CFF', 'box')
  assert.equal(solid['--bg-top'], '#0B0B0D')
  assert.equal(solid['--bg-mid'], '#0B0B0D')
  assert.equal(solid['--bg-tint'], 'transparent')
  // fundo claro posto à mão no config: aparece escurecido
  assert.ok(hexToOklab(styleVars({ ...DEFAULT_SURFACE, background: { color: '#FFFFFF', top: null, moodTint: false } }, '#8B7CFF', 'box')['--bg']).L <= 0.4 + 1e-9)
})

test('surfaceFor: com "mesmo estilo" o dock usa o do notch', () => {
  const graphite = STYLE_PRESETS.find((p) => p.id === 'graphite').surface
  const s = { dockSameAsNotch: true, notch: DEFAULT_SURFACE, dock: graphite }
  assert.equal(surfaceFor(s, 'dock'), DEFAULT_SURFACE)
  assert.equal(surfaceFor({ ...s, dockSameAsNotch: false }, 'dock'), graphite)
  assert.equal(surfaceFor(s, 'notch'), DEFAULT_SURFACE)
})

test('normalizeStyle: ausente = Padrão; lixo vira o padrão; válido passa', () => {
  assert.deepEqual(normalizeStyle(undefined), DEFAULT_STYLE)
  assert.deepEqual(normalizeStyle({ dock: [] }), DEFAULT_STYLE)
  const junk = normalizeSurface({ background: { color: 'red', top: 5, moodTint: 'x' }, border: { on: 1, color: 'blue', width: 3 }, glow: { on: null, color: 7, strength: 7 } })
  assert.deepEqual(junk, DEFAULT_SURFACE)
  const ok = normalizeSurface({ background: { color: '#abcdef', top: null, moodTint: false }, border: { on: false, color: 'neutral', width: 2 }, glow: { on: false, color: '#38bdf8', strength: 'strong' } })
  assert.deepEqual(ok, { background: { color: '#ABCDEF', top: null, moodTint: false }, border: { on: false, color: 'neutral', width: 2 }, glow: { on: false, color: '#38BDF8', strength: 'strong' } })
  assert.equal(normalizeStyle({ dockSameAsNotch: false }).dockSameAsNotch, false)
  assert.equal(normalizeStyle({}).limitOnEdge, true)
  assert.equal(normalizeStyle({ limitOnEdge: 'x' }).limitOnEdge, true)
  assert.equal(normalizeStyle({ limitOnEdge: false }).limitOnEdge, false)
  assert.equal(presetOf(ok), null)
})

// Limite do Claude na borda (lib/edge-limit.ts)
const { edgeLimit } = await import('../../src/lib/edge-limit.ts')
const { levelColor } = await import('../../src/lib/usage.ts')
const NOW = Date.UTC(2026, 11, 7, 18)
const src = (id, windows, ageH = 0.1, stale = ageH > 2) => ({ id, name: id === 'claude' ? 'Claude' : id, via: 'statusline', updatedAt: NOW - ageH * 3_600_000, stale, windows: windows.map(([wid, percent]) => ({ id: wid, label: wid === '5h' ? '5 h' : 'semana', percent, resetsAt: null })) })

test('edgeLimit: janela de 5 h do Claude, cor do nível e dica', () => {
  const e = edgeLimit([src('claude', [['5h', 42], ['semana', 90]])], NOW)
  assert.deepEqual(e, { percent: 42, color: levelColor(42), stale: false, title: 'Claude · 5 h: 42%' })
  assert.equal(edgeLimit([src('claude', [['5h', 80]])], NOW).color, levelColor(80))
  assert.equal(edgeLimit([src('claude', [['5h', 95]])], NOW).color, levelColor(95))
  assert.equal(edgeLimit([src('claude', [['5h', 140]])], NOW).percent, 100) // passou do limite: barra cheia
})

test('edgeLimit: sem 5 h usa a semana; sem leitura = null (nunca 0% inventado)', () => {
  assert.equal(edgeLimit([src('claude', [['semana', 30]])], NOW).title, 'Claude · semana: 30%')
  assert.equal(edgeLimit([], NOW), null)
  assert.equal(edgeLimit([src('claude', [])], NOW), null)
})

test('edgeLimit: leitura velha fica marcada e diz a idade; recente passa na frente', () => {
  const old = edgeLimit([src('claude', [['5h', 60]], 3)], NOW)
  assert.equal(old.stale, true)
  assert.equal(old.title, 'Claude · 5 h: 60% · pode estar desatualizado (leitura de 3 h atrás)')
  const mixed = edgeLimit([src('claude', [['5h', 60]], 3), src('outra', [['5h', 20]])], NOW)
  assert.equal(mixed.stale, false)
  assert.equal(mixed.percent, 20)
  // Claude na frente de outra fonte recente
  assert.equal(edgeLimit([src('outra', [['5h', 90]]), src('claude', [['5h', 10]])], NOW).percent, 10)
})
