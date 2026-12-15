// Formato do bicho do Neko (lib/neko-skin.ts): todo bicho embutido (lib/neko-skins/*.ts) e todo enfeite passam no parseSkin/parseAccessory;
// os ruins são recusados (fora da caixa, letra estranha no caminho, cor inválida, formas demais, formato 2); e a config da interface.
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { parseSkin, parseAccessory, pathPoints, REFERENCE_ANCHORS } = await import('../../src/lib/neko-skin.ts')
const { NEKO_ACCESSORIES, resolveAccessories, visibleAccessories } = await import('../../src/lib/neko-accessories.ts')
const { NEKO_SKIN } = await import('../../src/lib/neko-skins/neko.ts')

// Todos os bichos embutidos: cada arquivo de lib/neko-skins/ exporta objetos { format: 1, id, ... }
const SKIN_DIR = new URL('../../src/lib/neko-skins/', import.meta.url)
const builtins = []
for (const file of fs.readdirSync(SKIN_DIR).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = await import(new URL(file, SKIN_DIR).href)
  for (const value of Object.values(mod)) if (value && typeof value === 'object' && value.format === 1 && 'body' in value) builtins.push({ file, skin: value })
}
const clone = (o) => JSON.parse(JSON.stringify(o))
const MOODS = ['idle', 'working', 'waiting', 'done', 'sleepy', 'tired', 'limit']

test('todo bicho embutido passa sem erro, com id único', () => {
  assert.ok(builtins.length >= 1)
  const ids = new Set()
  for (const { file, skin } of builtins) {
    const { skin: parsed, errors } = parseSkin(clone(skin))
    assert.deepEqual(errors, [], file)
    assert.ok(parsed, file)
    assert.ok(!ids.has(skin.id), 'id repetido: ' + skin.id)
    ids.add(skin.id)
  }
})

test('o Neko: id neko, âncoras de referência e os 7 rostos', () => {
  assert.equal(NEKO_SKIN.id, 'neko')
  assert.deepEqual(NEKO_SKIN.anchors, REFERENCE_ANCHORS)
  assert.deepEqual(NEKO_SKIN.anchors, { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] })
  for (const m of MOODS) assert.ok(NEKO_SKIN.faces[m], m)
  // o parse devolve o mesmo objeto (nada some, nada sobra)
  assert.deepEqual(parseSkin(clone(NEKO_SKIN)).skin, clone(NEKO_SKIN))
})

test('todo enfeite do catálogo passa, com id único por encaixe', () => {
  const ids = new Set()
  for (const a of NEKO_ACCESSORIES) {
    const { accessory, errors } = parseAccessory(clone(a))
    assert.deepEqual(errors, [], a.id)
    assert.ok(accessory)
    assert.ok(!ids.has(a.id), 'id repetido: ' + a.id)
    ids.add(a.id)
  }
})

const bad = (mutate) => {
  const s = clone(NEKO_SKIN)
  mutate(s)
  return parseSkin(s)
}
const refused = (name, mutate, pattern) => {
  const { skin, errors } = bad(mutate)
  assert.equal(skin, null, name)
  assert.ok(errors.length, name)
  if (pattern) assert.ok(errors.some((e) => pattern.test(e)), name + ': ' + errors.join(' | '))
}

test('recusa forma fora da caixa 2..62', () => {
  refused('retângulo passando à direita', (s) => s.body.push({ el: 'rect', x: 50, y: 10, w: 20, h: 5, fill: 'mood' }), /caixa/)
  refused('círculo encostando no 0', (s) => s.body.push({ el: 'circle', cx: 3, cy: 30, r: 2, fill: 'mood' }), /caixa/)
  refused('caminho com ponto em 63', (s) => s.body.push({ el: 'path', d: 'M10 10 L63 10', stroke: 'mood' }), /caixa/)
  refused('caminho relativo que sai da caixa', (s) => s.body.push({ el: 'path', d: 'M60 10 l5 0', stroke: 'mood' }), /caixa/)
  refused('controle de curva fora', (s) => s.body.push({ el: 'path', d: 'M10 10 C70 10 20 20 30 30', stroke: 'mood' }), /caixa/)
  refused('girada saindo da caixa', (s) => s.body.push({ el: 'rect', x: 4, y: 30, w: 56, h: 4, rotate: [90, 4, 32], fill: 'mood' }), /caixa/)
  refused('rosto fora', (s) => s.faces.idle.eyes.push({ el: 'ellipse', cx: 32, cy: 61, rx: 4, ry: 2, fill: 'mood' }), /caixa/)
  refused('âncora fora', (s) => { s.anchors.hand = [64, 55] }, /âncora/)
})

test('recusa caminho com letra estranha, mal formado ou longo demais', () => {
  refused('letra estranha', (s) => s.body.push({ el: 'path', d: 'M10 10 X20 20', stroke: 'mood' }), /caractere/)
  refused('script no caminho', (s) => s.body.push({ el: 'path', d: '<script>alert(1)</script>', stroke: 'mood' }), /caractere/)
  refused('onload', (s) => s.body.push({ el: 'path', d: 'M10 10 onload=x', stroke: 'mood' }), /caractere/)
  refused('url()', (s) => s.body.push({ el: 'path', d: 'url(#x)', stroke: 'mood' }), /caractere/)
  refused('sem M no começo', (s) => s.body.push({ el: 'path', d: 'L10 10', stroke: 'mood' }), /mal formado/)
  refused('número faltando', (s) => s.body.push({ el: 'path', d: 'M10 10 L20', stroke: 'mood' }), /mal formado/)
  refused('2001 caracteres', (s) => s.body.push({ el: 'path', d: 'M10 10' + ' L10 10'.repeat(300), stroke: 'mood' }), /2000/)
  assert.deepEqual(pathPoints('M10 10 h5 v5 Z'), [[10, 10], [15, 10], [15, 15]])
  assert.deepEqual(pathPoints('m10 10 5 5'), [[10, 10], [15, 15]])
})

test('recusa cor inválida', () => {
  refused('nome de cor', (s) => { s.body[0].fill = 'red' }, /cor/)
  refused('#RGB curto', (s) => { s.body[0].stroke = '#fff' }, /cor/)
  refused('url()', (s) => { s.body[0].fill = 'url(#x)' }, /cor/)
  refused('degradê com 3 cores', (s) => { s.gradient = ['#000000', '#111111', '#222222'] }, /gradient/)
  refused('degradê com token', (s) => { s.gradient = ['mood', '#111111'] }, /gradient/)
  for (const ok of ['body', 'mood', 'ink', 'light', 'dark', 'blush', 'none', '#A1b2C3']) {
    assert.deepEqual(bad((s) => { s.body[0].fill = ok }).errors, [], ok)
  }
})

test('recusa formas demais, formato 2 e outros campos ruins', () => {
  refused('500 formas', (s) => { s.body = Array.from({ length: 500 }, () => ({ el: 'rect', x: 10, y: 10, w: 2, h: 2, fill: 'mood' })) }, /formas/)
  refused('121 somando rostos', (s) => { s.faces.done.rest = Array.from({ length: 100 }, () => ({ el: 'circle', cx: 30, cy: 30, r: 1, fill: 'mood' })) }, /formas/)
  refused('format 2', (s) => { s.format = 2 }, /formato/)
  refused('sem format', (s) => { delete s.format }, /formato/)
  refused('id com barra', (s) => { s.id = '../x' }, /id/)
  refused('id maiúsculo', (s) => { s.id = 'Neko' }, /id/)
  refused('nome vazio', (s) => { s.name = ' ' }, /nome/)
  refused('elemento image', (s) => s.body.push({ el: 'image', x: 10, y: 10, w: 5, h: 5 }), /tipo/)
  refused('traço grosso', (s) => { s.body[0].sw = 5 }, /traço/)
  refused('opacidade 2', (s) => { s.body[0].opacity = 2 }, /opacity/)
  refused('cap quadrado', (s) => { s.body[0].cap = 'square' }, /cap/)
  refused('rotate com 2 números', (s) => { s.body[3].rotate = [10, 20] }, /rotate/)
  refused('retângulo sem altura', (s) => s.body.push({ el: 'rect', x: 10, y: 10, w: 5, fill: 'mood' }), /falta h/)
  refused('número em texto', (s) => { s.body[2].x = '7.5' }, /número/)
  refused('NaN', (s) => { s.body[2].x = NaN }, /número/)
  assert.equal(parseSkin(null).skin, null)
  assert.equal(parseSkin([]).skin, null)
  assert.equal(parseSkin('neko').skin, null)
})

test('campo desconhecido é ignorado (nada de SVG cru, href, style ou filtro passa)', () => {
  const s = clone(NEKO_SKIN)
  s.onload = 'x'
  s.body[0].href = 'javascript:alert(1)'
  s.body[0].style = 'fill:red'
  s.body[0].filter = 'url(#x)'
  s.faces.idle.eyes[0].onclick = 'x'
  s.faces.feliz = { eyes: [] }
  const { skin, errors } = parseSkin(s)
  assert.deepEqual(errors, [])
  assert.deepEqual(skin, clone(NEKO_SKIN))
})

test('enfeites: formato, encaixe e caixa', () => {
  const hat = { format: 1, id: 'gorro', name: 'Gorro', slot: 'head', shapes: [{ el: 'path', d: 'M16 14 Q32 2 48 14 Z', fill: '#E11D48', stroke: 'ink', sw: 1.2 }] }
  assert.deepEqual(parseAccessory(hat).errors, [])
  assert.equal(parseAccessory({ ...hat, format: 2 }).accessory, null)
  assert.equal(parseAccessory({ ...hat, slot: 'tail' }).accessory, null)
  assert.equal(parseAccessory({ ...hat, shapes: [] }).accessory, null)
  assert.equal(parseAccessory({ ...hat, shapes: [{ el: 'rect', x: 0, y: 0, w: 10, h: 10, fill: 'mood' }] }).accessory, null)
  const { accessory } = parseAccessory({ ...hat, extra: 1 })
  assert.deepEqual(accessory, hat)
})

test('enfeites escolhidos: catálogo, encaixe e o indicador vence', () => {
  const list = [
    { format: 1, id: 'gorro', name: 'Gorro', slot: 'head', shapes: [] },
    { format: 1, id: 'escuros', name: 'Óculos escuros', slot: 'face', shapes: [] },
    { format: 1, id: 'laco', name: 'Laço', slot: 'neck', shapes: [] },
  ]
  const all = resolveAccessories({ head: 'gorro', face: 'escuros', neck: 'laco' }, list)
  assert.deepEqual(all.map((a) => a.id), ['gorro', 'escuros', 'laco'])
  assert.deepEqual(resolveAccessories({ head: 'laco', face: 'nada', neck: null }, list), []) // encaixe errado e id desconhecido
  assert.deepEqual(resolveAccessories({ head: 'gorro', face: null, neck: null }, []), []) // catálogo vazio
  assert.deepEqual(visibleAccessories(all, { glasses: true, headphones: false }).map((a) => a.id), ['gorro', 'laco'])
  assert.deepEqual(visibleAccessories(all, { glasses: false, headphones: true }).map((a) => a.id), ['escuros', 'laco'])
  assert.deepEqual(visibleAccessories(all, { glasses: true, headphones: true }).map((a) => a.id), ['laco'])
})

test('config da interface: bicho, enfeites e gestos com lixo viram o padrão', async () => {
  const { normalizeSettings } = await import('../../src/lib/settings.ts')
  const look = (neko) => { const n = normalizeSettings({ neko }).neko; return [n.species, n.accessories.head, n.accessories.face, n.accessories.neck, n.gestures] }
  // padrão dos gestos: "Também de vez em quando" (desde o N6); quem escolheu "Só nos eventos" ou "Nenhum" continua com a escolha
  assert.deepEqual(look(undefined), ['neko', null, null, null, 'all'])
  assert.deepEqual(look({ species: '../x', accessories: 5, gestures: 'todos' }), ['neko', null, null, null, 'all'])
  assert.deepEqual(look({ gestures: 'events' }), ['neko', null, null, null, 'events'])
  assert.deepEqual(look({ gestures: 'none' }), ['neko', null, null, null, 'none'])
  assert.equal((await import('../../src/lib/neko-style.ts')).DEFAULT_NEKO.gestures, 'all')
  assert.deepEqual(look({ species: 'Raposa', accessories: { head: 'gorro', face: '<b>', neck: 3 }, gestures: 'all' }), ['neko', 'gorro', null, null, 'all'])
  assert.deepEqual(look({ species: 'raposa', accessories: { head: null, face: 'escuros', neck: 'laco' }, gestures: 'none' }), ['raposa', null, 'escuros', 'laco', 'none'])
  const n = normalizeSettings({ neko: { glow: false, moods: { idle: { on: false } } } }).neko
  assert.equal(n.glow, false)
  assert.equal(n.moods.idle.on, true)
})
