// Música nova (lib/media-look.ts e as peças em components/media-*.tsx): semente, barrinhas, onda, cor da capa e nada em loop
// Rodar (em notch2/ui): node --test tools/testes/musica.test.mjs
import './ts.mjs'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { trackSeed, barHeights, barPixels, wavePath, pickAccent, artKey, textKey, liveBars, isWideCover, nextDiscAngle, DISC_DEG_PER_S, DISC_LABEL, REST_STROKE } = await import('../../src/lib/media-look.ts')
const { onMediaTick, MEDIA_TICK_MS } = await import('../../src/lib/media-tick.ts')
const { clampSeek, seekFraction, stepSeek, SEEK_STEP_S } = await import('../../src/lib/media.ts')
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('trackSeed e barHeights: a mesma música dá as mesmas barras, entre 0,35 e 1', () => {
  assert.equal(trackSeed('Faixa', 'Artista'), trackSeed('Faixa', 'Artista'))
  assert.notEqual(trackSeed('Faixa', 'Artista'), trackSeed('Faixa', 'Outro'))
  const a = barHeights(trackSeed('Faixa', 'Artista'), 4)
  assert.deepEqual(a, barHeights(trackSeed('Faixa', 'Artista'), 4))
  assert.equal(a.length, 4)
  for (let i = 0; i < 200; i++) for (const h of barHeights(trackSeed('t' + i, 'a'), 6)) assert.ok(h >= 0.35 && h <= 1, String(h))
  assert.notDeepEqual(barHeights(trackSeed('Faixa', 'A'), 4), barHeights(trackSeed('Outra', 'B'), 4))
  for (const px of barPixels(trackSeed('Faixa', 'Artista'))) assert.ok(px >= 4 && px <= 14)
})

test('wavePath: termina na altura em que começou e o período de 0 a λ é igual ao de λ a 2λ', () => {
  const width = 96
  const d = wavePath(width, 12, 16)
  assert.match(d, /^M0 6/)
  assert.match(d, new RegExp(`${width} 6$`))
  // 96 / 8 = 12 meias ondas; cada uma é um Q
  assert.equal((d.match(/Q/g) ?? []).length, 12)
  const nums = (s) => (s.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  const q = d.slice(d.indexOf('Q')).split('Q').filter(Boolean).map(nums)
  // meia onda i+2 é a meia onda i deslocada de λ (16 px)
  for (let i = 0; i + 2 < q.length; i++) {
    assert.deepEqual(q[i + 2].map((n, k) => (k % 2 === 0 ? n - 16 : n)), q[i], `meia onda ${i}`)
  }
  // os picos ficam dentro da altura (traço de 3 px incluso)
  const ys = q.flatMap((n) => [n[1], n[3]])
  const peak = Math.max(...q.map((n) => Math.abs((n[1] - 6) / 2)))
  assert.ok(peak + 1.5 <= 6 + 1e-6, `pico ${peak}`)
  assert.ok(ys.every((y) => Number.isFinite(y)))
})

// Pixels RGBA de uma imagem 8x8 de uma cor só
const solid = (r, g, b, a = 255) => Uint8ClampedArray.from(Array.from({ length: 64 }, () => [r, g, b, a]).flat())
const lightness = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2
}

test('pickAccent: capa preta, branca e cinza não dão cor; colorida dá, clareada até 0,7', () => {
  assert.equal(pickAccent(solid(0, 0, 0)), null)
  assert.equal(pickAccent(solid(255, 255, 255)), null)
  assert.equal(pickAccent(solid(120, 120, 120)), null)
  assert.equal(pickAccent(solid(200, 10, 10, 0)), null, 'transparente não conta')
  const dark = pickAccent(solid(120, 10, 10))
  assert.match(dark, /^#[0-9a-f]{6}$/)
  assert.ok(lightness(dark) >= 0.7 - 0.01, `luminosidade ${lightness(dark)}`)
  const blue = pickAccent(solid(20, 40, 220))
  assert.ok(lightness(blue) >= 0.7 - 0.01)
  assert.ok(parseInt(blue.slice(5, 7), 16) > parseInt(blue.slice(1, 3), 16), 'continua azul')
  // vence o pixel mais vivo, não o mais frequente
  const mixed = solid(110, 110, 110)
  mixed.set([10, 220, 30, 255], 0)
  const green = pickAccent(mixed)
  assert.ok(parseInt(green.slice(3, 5), 16) > parseInt(green.slice(1, 3), 16))
})

test('artKey e textKey: a posição nova que o host reenvia não conta como outra faixa', () => {
  const m = { id: 's', app: 'Spotify', title: 'T', artist: 'A', playing: true, canPrev: true, canNext: true, position: 10, duration: 200, positionAt: 1, cover: 'c1', icon: 'i' }
  assert.equal(artKey(m), artKey({ ...m, position: 99, positionAt: 5 }))
  assert.equal(textKey(m), textKey({ ...m, cover: 'c2' }))
  assert.notEqual(artKey(m), artKey({ ...m, cover: 'c2' }))
  assert.notEqual(textKey(m), textKey({ ...m, title: 'Outra' }))
})

test('nada anima em loop: nenhuma animação infinite nos arquivos novos e a onda só anda por intervalo curto', () => {
  const files = ['src/components/media-parts.tsx', 'src/components/media-card.tsx', 'src/components/media-view.tsx', 'src/components/vinyl-disc.tsx', 'src/hooks/use-cover-tone.ts', 'src/lib/media-look.ts', 'src/lib/media-tick.ts']
  for (const f of files) assert.doesNotMatch(read(f), /\binfinite\b|requestAnimationFrame/, f)
  const css = read('src/styles/polish.css')
  const musica = css.slice(css.indexOf('Música (V2)'))
  assert.doesNotMatch(musica, /infinite/)
  assert.match(musica, /bar-once 900ms ease-in-out 1 both/)
  // o relógio é um só (onda e disco), em lib/media-tick
  const tick = read('src/lib/media-tick.ts')
  assert.match(tick, /MEDIA_TICK_MS = 42/)
  assert.match(tick, /clearInterval/)
  assert.match(tick, /document\.hidden/)
  assert.doesNotMatch(read('src/components/media-parts.tsx') + read('src/components/vinyl-disc.tsx'), /setInterval/, 'onda e disco usam o relógio único')
})

test('a onda só anda tocando, no nível fluido e fora do celular; a barra de progresso não tem transição', () => {
  const card = read('src/components/media-card.tsx')
  assert.match(card, /const moving = wavy && level === 'fluid' && !remote/)
  assert.match(card, /const wavy = media\.playing && level !== 'economy'/)
  assert.doesNotMatch(card, /transition-\[width\]/)
  assert.doesNotMatch(read('src/components/media-parts.tsx'), /transition: 'clip-path|transition-\[clip/)
})

test('a tela Música volta com Esc e ‹ (e usa o ouvinte da superfície, não o document)', () => {
  const view = read('src/components/media-view.tsx')
  assert.match(view, /onSurfaceEvent\('keydown', onKey, true\)/)
  assert.match(view, /event\.key !== 'Escape'/)
  assert.match(view, /stopImmediatePropagation/)
  assert.doesNotMatch(view, /document\.addEventListener|window\.addEventListener/)
})

// ---------- V5: Música que responde ----------

test('liveBars: sem nível ou nível 0 as barras ficam baixas e iguais; 100 enche as barras; sempre entre 0,15 e 1', () => {
  const seed = trackSeed('Faixa', 'Artista')
  const still = liveBars(null, seed)
  assert.equal(still.length, 4)
  assert.ok(still.every((s) => s === 0.15), 'parado = piso')
  assert.deepEqual(liveBars(0, seed), still)
  assert.deepEqual(liveBars(Number.NaN, seed), still, 'nível inválido = parado')
  const full = liveBars(100, seed)
  assert.ok(Math.min(...full) >= 0.45 && Math.max(...full) <= 1, "100 enche: da menor (0,35) à maior (1) barra")
  const mid = liveBars(40, seed)
  for (let i = 0; i < 4; i++) assert.ok(still[i] <= mid[i] && mid[i] <= full[i], `barra ${i} cresce com o nível`)
  for (const level of [-50, 0, 40, 100, 400]) for (const s of liveBars(level, seed)) assert.ok(s >= 0.15 && s <= 1, `${level}: ${s}`)
  assert.deepEqual(liveBars(70, seed), liveBars(70, seed), 'mesma faixa e nível, mesmo desenho')
  assert.notDeepEqual(liveBars(70, trackSeed('Faixa', 'A')), liveBars(70, trackSeed('Outra', 'B')), 'cada faixa tem o seu desenho')
})

test('seek: posição limitada à faixa, fração do ponteiro e setas de 5 s', () => {
  assert.equal(SEEK_STEP_S, 5)
  assert.equal(clampSeek(-3, 200), 0)
  assert.equal(clampSeek(250, 200), 200)
  assert.equal(clampSeek(61.5, 200), 61.5)
  assert.equal(clampSeek(Number.NaN, 200), 0)
  assert.equal(clampSeek(Number.POSITIVE_INFINITY, 200), 0)
  assert.equal(clampSeek(10, 0), 0, 'sem duração não há para onde ir')
  assert.equal(seekFraction(150, 100, 200), 0.25)
  assert.equal(seekFraction(50, 100, 200), 0, 'antes do começo')
  assert.equal(seekFraction(900, 100, 200), 1, 'depois do fim')
  assert.equal(seekFraction(150, 100, 0), 0, 'caixa sem largura')
  assert.equal(stepSeek(100, 1, 200), 105)
  assert.equal(stepSeek(100, -1, 200), 95)
  assert.equal(stepSeek(2, -1, 200), 0, 'não passa do começo')
  assert.equal(stepSeek(198, 1, 200), 200, 'nem do fim')
})

test('contrato V5: peakWatch e seek saem da interface, mediaPeak vem do host, e nada disso vai ao celular', async () => {
  const remote = await import('../../src/lib/remote.ts')
  assert.equal(remote.RELAY_KIND.peakWatch, 'drop')
  assert.equal(remote.MIRROR_KIND.mediaPeak, 'skip')
  const messages = read('src/contracts/messages.ts')
  assert.match(messages, /\{ type: 'mediaPeak'; level: number \| null \}/)
  assert.match(messages, /\{ type: 'peakWatch'; on: boolean; surface\?: Surface \}/)
  assert.match(messages, /action: 'seek'; position: number/)
  // o celular nunca manda o seek (nem pela ponte, nem pelo transporte)
  const { relayBody } = await import('../../src/phone/mirror-core.ts')
  assert.equal(relayBody({ type: 'media', id: 'x', action: 'seek', position: 30 }), null)
  assert.deepEqual(relayBody({ type: 'media', id: 'x', action: 'next' }), { message: { type: 'media', id: 'x', action: 'next' } })
  assert.equal(relayBody({ type: 'peakWatch', on: true }), null)
  assert.match(read('../phone/relay.js'), /MEDIA_ACTIONS = \['playpause', 'next', 'prev'\]/)
  assert.match(read('../host/phone-mirror.ps1'), /@\('playpause', 'next', 'prev'\) -notcontains \$action/)
})

test('a onda vira controle só com seek (canSeek, no PC): role slider, data-no-drag, um só envio ao soltar; prévia e celular ficam desenho', () => {
  const parts = read('src/components/media-parts.tsx')
  assert.match(parts, /role: 'slider'/)
  assert.match(parts, /'data-no-drag': true/)
  assert.match(parts, /onPointerUp/)
  assert.match(parts, /setPointerCapture/)
  const move = parts.slice(parts.indexOf('onPointerMove'), parts.indexOf('onPointerUp'))
  assert.doesNotMatch(move, /onSeek|seekMedia/, 'arrastar só mexe na tela: nada vai ao host antes de soltar')
  assert.match(parts, /ArrowLeft/)
  const card = read('src/components/media-card.tsx')
  assert.match(card, /media\.canSeek && !remote/)
  assert.doesNotMatch(read('src/components/style-preview.tsx'), /seek|LiveBars|MediaProgress/, 'a prévia dos Ajustes não vira controle nem liga o medidor')
  assert.doesNotMatch(read('src/phone/notch-remote.tsx'), /LiveBars|peakWatch/)
})

test('medidor: só tocando, no nível fluido e fora do celular; cada janela pede a sua; desliga ao desmontar e pede de novo no wake', () => {
  const parts = read('src/components/media-parts.tsx')
  assert.match(parts, /const active = media\.playing && level === 'fluid' && !remote/)
  const hook = read('src/hooks/use-media-peak.ts')
  assert.match(hook, /surface === 'dock'/)
  assert.match(hook, /type: 'peakWatch', on, \.\.\.where/)
  assert.match(hook, /ask\(false\)/)
  assert.match(hook, /message\.type === 'wake'/)
  assert.doesNotMatch(hook, /audioWatch/, 'não usa o audioWatch, que relê todos os aparelhos')
  assert.doesNotMatch(read('src/index.css') + read('src/styles/polish.css'), /live-bar[^}]*infinite/)
})

// ---------- Progresso em onda e capa como disco ----------

test('isWideCover: só capa quadrada (até 1,15) vira disco', () => {
  assert.equal(isWideCover(300, 300), false)
  assert.equal(isWideCover(300, 270), false, '1,11')
  assert.equal(isWideCover(1280, 720), true, '16:9')
  assert.equal(isWideCover(720, 1280), true, 'retrato')
  assert.equal(isWideCover(0, 0), false)
  assert.equal(isWideCover(300, 0), false)
  assert.equal(isWideCover(Number.NaN, 300), false)
})

test('nextDiscAngle: 30°/s, volta completa, passo limitado a 0,2 s e dt negativo não anda', () => {
  assert.equal(DISC_DEG_PER_S, 30)
  assert.ok(Math.abs(nextDiscAngle(0, MEDIA_TICK_MS / 1000) - 1.26) < 1e-9, '1 passo de 42 ms = 1,26°')
  // volta completa: 12 s em passos de 42 ms
  let a = 0
  for (let i = 0; i < Math.round(12000 / MEDIA_TICK_MS); i++) a = nextDiscAngle(a, MEDIA_TICK_MS / 1000)
  assert.ok(Math.abs(a - 0) < 1 || Math.abs(a - 360) < 1, `volta completa: ${a}`)
  assert.ok(nextDiscAngle(0, 5) <= 6 + 1e-9, 'depois de uma parada longa o disco não salta')
  assert.equal(nextDiscAngle(100, -3), 100)
  assert.equal(nextDiscAngle(100, Number.NaN), 100)
  assert.ok(nextDiscAngle(359, 0.2) < 360 && nextDiscAngle(359, 0.2) >= 0, 'sempre entre 0 e 360')
  assert.ok(Math.abs(nextDiscAngle(359, 0.2) - 5) < 1e-9)
})

test('onMediaTick: um setInterval só para todos os ouvintes, mesmo valor, desliga no último e religa ao voltar', () => {
  mock.timers.enable({ apis: ['setInterval'] })
  try {
    const a = []
    const b = []
    const offA = onMediaTick((s) => a.push(s))
    const offB = onMediaTick((s) => b.push(s))
    mock.timers.tick(MEDIA_TICK_MS)
    assert.equal(a.length, 1)
    assert.equal(b.length, 1)
    assert.equal(a[0], b[0], 'mesmo valor para os dois')
    mock.timers.tick(MEDIA_TICK_MS * 2)
    assert.equal(a.length, 3, 'um passo por intervalo (não dois relógios)')
    offA()
    mock.timers.tick(MEDIA_TICK_MS)
    assert.equal(a.length, 3)
    assert.equal(b.length, 4, 'o outro continua')
    offB()
    mock.timers.tick(MEDIA_TICK_MS * 5)
    assert.equal(b.length, 4, 'sem ouvinte o relógio desliga')
    const c = []
    const offC = onMediaTick((s) => c.push(s))
    mock.timers.tick(MEDIA_TICK_MS)
    assert.equal(c.length, 1, 'entrar de novo religa')
    offC()
  } finally {
    mock.timers.reset()
  }
})

test('disco: gira só tocando, no nível fluido, fora do celular e com capa; a capa larga e o fechado não usam o disco', () => {
  const parts = read('src/components/media-parts.tsx')
  assert.match(parts, /const spinning = disc && Boolean\(cover\) && media\.playing && level === 'fluid' && !remote/)
  assert.match(read('src/components/media-card.tsx'), /disc=\{!tone\.wide\}/)
  assert.match(read('src/components/media-view.tsx'), /disc=\{!tone\.wide\}/)
  const pill = read('src/components/closed-pill.tsx')
  assert.doesNotMatch(pill, /VinylDisc|TrackArt/)
  const disc = read('src/components/vinyl-disc.tsx')
  assert.match(disc, /onMediaTick/)
  assert.doesNotMatch(disc, /style=\{\{[^}]*transform:/, 'o ângulo mora só no ref: um render não pode apagá-lo')
  assert.equal(DISC_LABEL, 0.64)
})

test('onda: o resto é uma linha reta fina (sem camada ondulada apagada) e o ponto é um div, fora do recorte', () => {
  const parts = read('src/components/media-parts.tsx')
  assert.equal(REST_STROKE, 2)
  assert.match(parts, /data-part="wave-rest"/)
  assert.match(parts, /<div[^>]*\n?\s*aria-hidden\s+data-part="wave-dot"/)
  assert.doesNotMatch(parts, /rgba\(255,255,255,0\.2\)/, 'a camada apagada ondulada saiu')
  // o ponto vem depois do contêiner com overflow-hidden
  assert.ok(parts.indexOf('data-part="wave-dot"') > parts.indexOf('relative size-full overflow-hidden'))
})
