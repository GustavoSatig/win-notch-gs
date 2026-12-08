// Bichos da N2 (lib/neko-skins/): passam no parseSkin, traço grosso o bastante para 24 px, âncoras perto das do Neko
// (os indicadores encaixam), e o Neko retrô tem os 7 rostos em quadradinhos com olho fechado sem piscar.
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseSkin, REFERENCE_ANCHORS } = await import('../../src/lib/neko-skin.ts')
const { RAPOSA_SKIN } = await import('../../src/lib/neko-skins/raposa.ts')
const { PANDA_SKIN } = await import('../../src/lib/neko-skins/panda.ts')
const { ROBO_SKIN } = await import('../../src/lib/neko-skins/robo.ts')
const { NEKO_RETRO_SKIN } = await import('../../src/lib/neko-skins/neko-retro.ts')

const SKINS = [RAPOSA_SKIN, PANDA_SKIN, ROBO_SKIN, NEKO_RETRO_SKIN]
const MOODS = ['idle', 'working', 'waiting', 'done', 'sleepy', 'tired', 'limit']
const clone = (o) => JSON.parse(JSON.stringify(o))
const allShapes = (s) => [...s.body, ...(s.cheeks ?? []), ...Object.values(s.faces ?? {}).flatMap((f) => [...f.eyes, ...(f.rest ?? [])])]

test('os 4 bichos: ids esperados e parseSkin sem erro, sem perder nada', () => {
  assert.deepEqual(SKINS.map((s) => s.id), ['raposa', 'panda', 'robo', 'neko-retro'])
  for (const s of SKINS) {
    const { skin, errors } = parseSkin(clone(s))
    assert.deepEqual(errors, [], s.id)
    assert.deepEqual(skin, clone(s), s.id)
  }
})

test('traço de pelo menos 1,2 (some em 24 px se for mais fino)', () => {
  for (const s of SKINS) for (const shape of allShapes(s)) if (shape.stroke && shape.stroke !== 'none') assert.ok(shape.sw >= 1.2, `${s.id}: traço ${shape.sw}`)
})

test('âncoras no lugar das do Neko (óculos nos olhos, fone nas laterais, mouse na pata)', () => {
  for (const s of SKINS) for (const name of ['eyes', 'head', 'neck', 'hand']) {
    const [dx, dy] = [s.anchors[name][0] - REFERENCE_ANCHORS[name][0], s.anchors[name][1] - REFERENCE_ANCHORS[name][1]]
    assert.ok(Math.abs(dx) <= 2 && Math.abs(dy) <= 2, `${s.id}.${name}`)
  }
})

test('Neko retrô: pixel art com os 7 rostos; olho fechado (Feliz, Com sono) em rest, sem piscar', () => {
  assert.equal(NEKO_RETRO_SKIN.crisp, true)
  for (const m of MOODS) assert.ok(NEKO_RETRO_SKIN.faces[m], m)
  for (const m of ['done', 'sleepy', 'tired', 'limit']) assert.deepEqual(NEKO_RETRO_SKIN.faces[m].eyes, [], m)
  // tudo retângulo, na grade de meio quadradinho (2 unidades)
  for (const shape of allShapes(NEKO_RETRO_SKIN)) {
    assert.equal(shape.el, 'rect')
    for (const k of ['x', 'y']) assert.equal(shape[k] % 1, 0, `${k} = ${shape[k]}`)
  }
})

test('rostos distintos: nenhum par de humores do Neko retrô com o mesmo desenho', () => {
  const key = (f) => JSON.stringify(f)
  const seen = new Map()
  for (const m of MOODS) {
    const k = key(NEKO_RETRO_SKIN.faces[m])
    assert.ok(!seen.has(k), `${m} igual a ${seen.get(k)}`)
    seen.set(k, m)
  }
})
