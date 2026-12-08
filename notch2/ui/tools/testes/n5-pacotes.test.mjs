// Pacotes do Neko (N5): a mensagem nekoSkins do host vira o catálogo (lib/neko-skins.ts buildCatalog). Arquivo inválido vira aviso
// com o nome do arquivo e não derruba os outros; id de embutido ou repetido fica de fora com aviso; <script>, onload e javascript:
// são recusados; os exemplos de notch2/exemplos/neko/ passam e cabem na caixa em todo bicho.
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { buildCatalog, importSkins, resolveSkin, BUILTIN_SKINS, BUILTIN_CATALOG, DEFAULT_SKIN_ID } = await import('../../src/lib/neko-skins.ts')
const { importAccessories, resolveAccessories, shapesBox, NEKO_ACCESSORIES } = await import('../../src/lib/neko-accessories.ts')
const { REFERENCE_ANCHORS, SLOT_ANCHOR, SKIN_LIMITS } = await import('../../src/lib/neko-skin.ts')

const EXAMPLES = new URL('../../../exemplos/neko/', import.meta.url)
const example = (name) => JSON.parse(fs.readFileSync(new URL(name, EXAMPLES), 'utf8'))
const clone = (o) => JSON.parse(JSON.stringify(o))
const COELHO = example('coelho.json')
const FLOR = example('flor.json')
const message = (skins = [], accessories = [], errors = []) => ({ type: 'nekoSkins', skins, accessories, errors })
const skinWith = (patch) => ({ ...clone(COELHO), ...patch })

test('sem resposta do host: só os embutidos, sem os botões da pasta', () => {
  const c = buildCatalog(null)
  assert.equal(c, BUILTIN_CATALOG)
  assert.equal(c.loaded, false)
  assert.deepEqual(c.skins.map((s) => s.id), BUILTIN_SKINS.map((s) => s.id))
  assert.equal(c.accessories.length, NEKO_ACCESSORIES.length)
})

test('pasta vazia: só os embutidos, carregado', () => {
  const c = buildCatalog(message())
  assert.equal(c.loaded, true)
  assert.equal(c.skins.length, BUILTIN_SKINS.length)
  assert.deepEqual(c.errors, [])
})

test('os exemplos (coelho e flor) entram depois dos embutidos, marcados como importados', () => {
  const c = buildCatalog(message([{ file: 'coelho.json', data: COELHO }], [{ file: 'flor.json', data: FLOR }]))
  assert.deepEqual(c.errors, [])
  assert.equal(c.skins.at(-1).id, 'coelho')
  assert.equal(c.accessories.at(-1).id, 'flor')
  assert.deepEqual([...c.importedSkins], ['coelho'])
  assert.deepEqual([...c.importedAccessories], ['flor'])
  // escolha pelo id acha o importado; sumiu da pasta = Neko / nenhum enfeite
  assert.equal(resolveSkin('coelho', c.skins).id, 'coelho')
  assert.equal(resolveSkin('coelho', buildCatalog(message()).skins).id, DEFAULT_SKIN_ID)
  assert.deepEqual(resolveAccessories({ head: 'flor', face: null, neck: null }, c.accessories).map((a) => a.id), ['flor'])
  assert.deepEqual(resolveAccessories({ head: 'flor', face: null, neck: null }, buildCatalog(message()).accessories), [])
})

test('a flor cabe na caixa 2..62 em todo bicho embutido e no coelho', () => {
  const skins = [...BUILTIN_SKINS, COELHO]
  const anchor = SLOT_ANCHOR[FLOR.slot]
  for (const skin of skins) {
    const dx = skin.anchors[anchor][0] - REFERENCE_ANCHORS[anchor][0]
    const dy = skin.anchors[anchor][1] - REFERENCE_ANCHORS[anchor][1]
    const [x0, y0, x1, y1] = shapesBox(FLOR.shapes, dx, dy)
    assert.ok(x0 >= SKIN_LIMITS.min && y0 >= SKIN_LIMITS.min && x1 <= SKIN_LIMITS.max && y1 <= SKIN_LIMITS.max, `${skin.id}: ${[x0, y0, x1, y1]}`)
  }
})

test('arquivo inválido vira aviso com o nome do arquivo e os outros continuam', () => {
  const broken = skinWith({ id: 'quebrado', body: [{ el: 'rect', x: 0, y: 0, w: 70, h: 70 }] })
  const c = buildCatalog(message([{ file: 'a-quebrado.json', data: broken }, { file: 'coelho.json', data: COELHO }]))
  assert.deepEqual([...c.importedSkins], ['coelho'])
  assert.equal(c.errors.length, 1)
  assert.equal(c.errors[0].file, 'a-quebrado.json')
  assert.match(c.errors[0].message, /^bicho recusado: body\[0\]: passa da caixa 2\.\.62$/)
})

test('muitos problemas: mostra 3 e conta o resto', () => {
  const bad = { format: 1, id: 'X', name: '', gradient: 'azul', body: 5 }
  const { errors } = importSkins([{ file: 'ruim.json', data: bad }])
  assert.match(errors[0].message, /^bicho recusado: id inválido .*; nome vazio .*; gradient .* \(\+\d+\)$/)
})

test('erros do host (grande, JSON quebrado) aparecem junto, em ordem de arquivo', () => {
  const c = buildCatalog(message([{ file: 'coelho.json', data: COELHO }], [], [
    { file: 'grande.json', message: 'ignorado: arquivo com mais de 64 KB' },
    { file: 'b.json', message: 'não é um JSON válido' },
  ]))
  assert.deepEqual(c.errors.map((e) => e.file), ['b.json', 'grande.json'])
  assert.deepEqual([...c.importedSkins], ['coelho'])
})

test('id igual ao de um embutido: vale o embutido, com aviso', () => {
  const fake = skinWith({ id: 'raposa', name: 'Raposa falsa' })
  const c = buildCatalog(message([{ file: 'raposa.json', data: fake }], [{ file: 'gorro.json', data: { ...clone(FLOR), id: 'gorro' } }]))
  assert.equal(c.skins.filter((s) => s.id === 'raposa').length, 1)
  assert.equal(resolveSkin('raposa', c.skins).name, 'Raposa')
  assert.equal(c.accessories.filter((a) => a.id === 'gorro').length, 1)
  assert.equal(c.accessories.find((a) => a.id === 'gorro').name, 'Gorro')
  assert.equal(c.importedSkins.size + c.importedAccessories.size, 0)
  assert.deepEqual(c.errors.map((e) => e.message), [
    'id "gorro" é de um enfeite que já vem no notch: vale o de fábrica',
    'id "raposa" é de um bicho que já vem no notch: vale o de fábrica',
  ])
})

test('id repetido entre importados: vale o primeiro arquivo, com aviso', () => {
  const { skins, errors } = importSkins([{ file: 'a.json', data: COELHO }, { file: 'b.json', data: skinWith({ name: 'Outro coelho' }) }])
  assert.deepEqual(skins.map((s) => s.name), ['Coelho'])
  assert.deepEqual(errors, [{ file: 'b.json', message: 'id "coelho" repetido (já veio de a.json): vale o primeiro' }])
  const acc = importAccessories([{ file: 'a.json', data: FLOR }, { file: 'b.json', data: FLOR }])
  assert.equal(acc.accessories.length, 1)
  assert.equal(acc.errors[0].file, 'b.json')
})

test('<script>, onload e javascript: são recusados (nada vira HTML)', () => {
  const evil = [
    skinWith({ id: 'e1', body: [{ el: 'path', d: 'M10 10 L20 20"/><script>alert(1)</script>' }] }),
    skinWith({ id: 'e2', body: [{ el: 'path', d: 'M10 10 L20 20 onload=alert(1)' }] }),
    skinWith({ id: 'e3', body: [{ el: 'rect', x: 10, y: 10, w: 10, h: 10, fill: 'javascript:alert(1)' }] }),
    skinWith({ id: 'e4', body: [{ el: 'rect', x: 10, y: 10, w: 10, h: 10, fill: 'url(#x)' }] }),
    skinWith({ id: 'e5', gradient: ['#000000', 'red;background:url(x)'] }),
  ]
  const { skins, errors } = importSkins(evil.map((data, i) => ({ file: `e${i + 1}.json`, data })))
  assert.deepEqual(skins, [])
  assert.equal(errors.length, evil.length)
  for (const e of errors) assert.match(e.message, /^bicho recusado: /)
  const acc = importAccessories([{ file: 'x.json', data: { ...clone(FLOR), shapes: [{ el: 'path', d: 'M1 1<script>' }] } }])
  assert.deepEqual(acc.accessories, [])
  assert.match(acc.errors[0].message, /^enfeite recusado: shapes\[0\]: caminho com caractere não permitido/)
})

test('campos fora do formato (style, href, onload) não passam para o bicho', () => {
  const extra = skinWith({ style: 'x', onload: 'alert(1)', body: [{ ...clone(COELHO).body[2], style: 'fill:red', href: 'javascript:x', onclick: 'x' }] })
  const { skins } = importSkins([{ file: 'c.json', data: extra }])
  assert.equal(skins.length, 1)
  assert.ok(!('style' in skins[0]) && !('onload' in skins[0]))
  assert.deepEqual(Object.keys(skins[0].body[0]).sort(), ['el', 'fill', 'h', 'part', 'rx', 'stroke', 'strokeOpacity', 'sw', 'w', 'x', 'y'])
})

test('mensagem estranha do host não quebra (itens nulos, listas faltando)', () => {
  const c = buildCatalog({ type: 'nekoSkins', skins: [null, 5, { data: COELHO }, { file: 'coelho.json', data: COELHO }], accessories: undefined, errors: [null, { file: 'x.json' }] })
  assert.deepEqual([...c.importedSkins], ['coelho'])
  assert.deepEqual(c.errors, [])
})
