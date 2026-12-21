// Celular › Controle da tela mais rápido (parte 5): comandos em lote (fila de 40 ms, entre dois cliques vale o último movimento, peso e limites), teclas e combinações,
// touchpad dentro da tela (ponteiro desenhado, acompanhar o ponteiro com zoom, modo guardado) e o hook que junta tudo. Sem rede de verdade e sem injetar nada.
// Rodar (em notch2/ui): node --test tools/testes/tela-controle.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const lg = await import('../../src/phone/screen-logic.ts')
const st = await import('../../src/phone/screen-stream.ts')
const api = await import('../../src/phone/screen-api.ts')

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`)
const BOX = { w: 1000, h: 600 }
const SHOWN = { w: 1000, h: 562.5 }

test('teclas: a fileira e o "Mais teclas" cobrem exatamente as teclas da ponte, cada uma com rótulo, e as que fecham coisas pedem confirmação', () => {
  const all = [...lg.SPECIAL_KEYS]
  assert.equal(new Set(all).size, all.length, 'sem repetida')
  const shown = [...lg.KEY_ROWS.flat(), ...lg.MORE_KEYS]
  assert.equal(new Set(shown).size, shown.length, 'nenhuma tecla em dois lugares')
  assert.deepEqual([...shown].sort(), [...all].sort(), 'tudo o que a ponte aceita tem botão, e nada além')
  for (const k of all) assert.ok(lg.KEY_LABELS[k].label && lg.KEY_LABELS[k].aria, k)
  assert.deepEqual(lg.KEY_ROWS[0], ['esc', 'tab', 'left', 'up', 'down', 'right', 'delete'])
  assert.deepEqual(lg.KEY_ROWS[1], ['ctrl+c', 'ctrl+v', 'ctrl+z', 'ctrl+a', 'alt+tab'])
  assert.deepEqual([...lg.CLOSING_KEYS], ['alt+f4', 'ctrl+w'])
  for (const k of lg.CLOSING_KEYS) assert.ok(lg.MORE_KEYS.includes(k), `${k} fica atrás de "Mais teclas"`)
  // sem Win+qualquer coisa nem Ctrl+Alt+Del
  for (const k of all.filter((x) => x.includes('+'))) assert.ok(/^(ctrl|alt|shift)\+[a-z0-9]+$/.test(k) && !/win|del/.test(k), k)
  // tecla ou combinação vira um pedido só; combinação nunca leva repeat
  assert.deepEqual(lg.typedBodies({ kind: 'key', key: 'ctrl+c' }), [{ kind: 'key', key: 'ctrl+c' }])
  assert.deepEqual(lg.pushKey([], 'alt+tab'), [{ kind: 'key', key: 'alt+tab' }])
})

test('lote: peso de cada comando é o mesmo da ponte (ponto + clique ou rolagem = 2, tecla repetida = repeat)', () => {
  assert.equal(lg.inputWeight({ kind: 'move', x: 0.1, y: 0.2 }), 1)
  assert.equal(lg.inputWeight({ kind: 'click' }), 1)
  assert.equal(lg.inputWeight({ kind: 'click', x: 0.1, y: 0.2 }), 2)
  assert.equal(lg.inputWeight({ kind: 'click', x: 0.1, y: 0.2, button: 'right' }), 2)
  assert.equal(lg.inputWeight({ kind: 'scroll', dy: -120 }), 1)
  assert.equal(lg.inputWeight({ kind: 'scroll', dy: 120, x: 0.5, y: 0.5 }), 2)
  assert.equal(lg.inputWeight({ kind: 'text', text: 'oi' }), 1)
  assert.equal(lg.inputWeight({ kind: 'key', key: 'tab' }), 1)
  assert.equal(lg.inputWeight({ kind: 'key', key: 'backspace', repeat: 7 }), 7)
  assert.equal(lg.BATCH_MAX, 32)
  assert.equal(lg.BATCH_WEIGHT_MAX, 30)
  assert.equal(lg.BATCH_MS, 40)
})

test('lote: entre dois cliques vale só o último movimento; clique e rolagem nunca se perdem nem trocam de ordem', () => {
  let q = []
  q = lg.pushLoose(q, { kind: 'move', x: 0.1, y: 0.1 }, 0)
  q = lg.pushLoose(q, { kind: 'move', x: 0.2, y: 0.2 }, 5)
  q = lg.pushLoose(q, { kind: 'move', x: 0.3, y: 0.3 }, 10)
  assert.deepEqual(q.map((i) => i.body), [{ kind: 'move', x: 0.3, y: 0.3 }], 'três movimentos viram um (o último)')
  assert.equal(q[0].at, 10, 'e valem a hora do último')
  q = lg.pushLoose(q, { kind: 'click' }, 12)
  q = lg.pushLoose(q, { kind: 'move', x: 0.5, y: 0.5 }, 14)
  q = lg.pushLoose(q, { kind: 'move', x: 0.6, y: 0.6 }, 16)
  q = lg.pushLoose(q, { kind: 'click', button: 'right' }, 18)
  q = lg.pushLoose(q, { kind: 'scroll', dy: -120 }, 20)
  q = lg.pushLoose(q, { kind: 'scroll', dy: -120 }, 22)
  assert.deepEqual(q.map((i) => i.body), [
    { kind: 'move', x: 0.3, y: 0.3 },
    { kind: 'click' },
    { kind: 'move', x: 0.6, y: 0.6 },
    { kind: 'click', button: 'right' },
    { kind: 'scroll', dy: -120 },
    { kind: 'scroll', dy: -120 },
  ])
  // a fila de entrada não é alterada (pura)
  const before = lg.pushLoose([], { kind: 'move', x: 0, y: 0 }, 1)
  lg.pushLoose(before, { kind: 'move', x: 1, y: 1 }, 2)
  assert.deepEqual(before.map((i) => i.body), [{ kind: 'move', x: 0, y: 0 }])
})

test('lote: takeBatch leva até 32 comandos e peso 30, descarta o que esperou demais e deixa o resto', () => {
  const clicks = (n, at = 0) => Array.from({ length: n }, () => ({ body: { kind: 'click' }, at }))
  // 40 cliques de peso 1: 30 (o peso manda, não os 32)
  let r = lg.takeBatch(clicks(40), 0)
  assert.equal(r.items.length, 30)
  assert.equal(r.rest.length, 10)
  // 20 de peso 1 e 20 de peso 2: pára antes de passar de 30
  const mixed = [...clicks(20), ...Array.from({ length: 20 }, () => ({ body: { kind: 'click', x: 0.1, y: 0.1 }, at: 0 }))]
  r = lg.takeBatch(mixed, 0)
  assert.equal(r.items.length, 25, '20 + 5 de peso 2 = 30')
  assert.equal(lg.batchBody(r.items.map((i) => i.body)).events.length, 25)
  // 32 de peso 0 não existe; o teto de 32 comandos vale com comandos de peso 1 só se o peso deixar: 30 < 32, então o peso é o limite real
  assert.ok(lg.BATCH_WEIGHT_MAX <= lg.BATCH_MAX)
  // o que esperou mais que STALE_MS some; o que acabou de entrar fica
  const old = [{ body: { kind: 'click' }, at: 0 }, { body: { kind: 'click', button: 'right' }, at: lg.STALE_MS + 100 }]
  r = lg.takeBatch(old, lg.STALE_MS + 101)
  assert.deepEqual(r.items.map((i) => i.body), [{ kind: 'click', button: 'right' }])
  assert.deepEqual(lg.takeBatch([], 0), { items: [], rest: [] })
  // um comando mais pesado que o lote inteiro nunca trava a fila (a ponte recusaria: peso > 30)
  const heavy = lg.takeBatch([{ body: { kind: 'key', key: 'backspace', repeat: 30 }, at: 0 }, { body: { kind: 'click' }, at: 0 }], 0)
  assert.equal(heavy.items.length, 1)
  assert.equal(heavy.rest.length, 1)
})

test('lote: um comando vai como sempre (ponte antiga entende); dois ou mais vão em events', () => {
  const click = { kind: 'click', x: 0.5, y: 0.5 }
  assert.deepEqual(lg.batchBody([click]), click)
  assert.deepEqual(lg.batchBody([{ kind: 'move', x: 0.1, y: 0.1 }, { kind: 'click' }]), { events: [{ kind: 'move', x: 0.1, y: 0.1 }, { kind: 'click' }] })
})

test('screenInput: o corpo do lote vai inteiro, a resposta devolve done só quando a ponte manda, e nada mais é guardado', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const realWindow = globalThis.window
  globalThis.window = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
  let reply = { status: 200, body: { ok: true, done: 3 } }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return { status: reply.status, headers: { get: () => 'application/json' }, json: async () => reply.body }
  }
  const note = { host: 'thinkpad.tail1234.ts.net', token: 'T'.repeat(43) }
  try {
    const batch = { events: [{ kind: 'move', x: 0.1, y: 0.2 }, { kind: 'click' }, { kind: 'key', key: 'ctrl+v' }] }
    assert.deepEqual(await api.screenInput(note, batch), { status: 200, error: undefined, ms: undefined, done: 3 })
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/screen/input')
    assert.deepEqual(JSON.parse(calls[0].init.body), batch)
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    reply = { status: 409, body: { error: 'pausado', ms: 2400, done: 1 } }
    assert.deepEqual(await api.screenInput(note, batch), { status: 409, error: 'pausado', ms: 2400, done: 1 })
    reply = { status: 429, body: { error: 'ritmo', done: 0 } }
    assert.equal((await api.screenInput(note, batch)).done, 0)
    reply = { status: 200, body: { ok: true } }
    assert.deepEqual(await api.screenInput(note, { kind: 'key', key: 'tab' }), { status: 200, error: undefined, ms: undefined }, 'comando sozinho: sem done')
    reply = { status: 200, body: { ok: true, done: -1 } }
    assert.equal('done' in (await api.screenInput(note, batch)), false, 'done ruim é ignorado')
    reply = { status: 200, body: { ok: true, done: 1.5 } }
    assert.equal('done' in (await api.screenInput(note, batch)), false)
  } finally {
    globalThis.fetch = realFetch
    globalThis.window = realWindow
  }
})

test('touchpad: o ponteiro anda o que o dedo andou dividido pelo zoom, preso às bordas do quadro', () => {
  const p = lg.padMove({ x: 0.5, y: 0.5 }, 100, 0, SHOWN, 1)
  near(p.x, 0.6)
  near(p.y, 0.5)
  const z = lg.padMove({ x: 0.5, y: 0.5 }, 100, 56.25, SHOWN, 2)
  near(z.x, 0.55, 1e-9)
  near(z.y, 0.55, 1e-9)
  const left = lg.padMove({ x: 0.02, y: 0.98 }, -500, 500, SHOWN, 1)
  assert.deepEqual(left, { x: 0, y: 1 })
  const right = lg.padMove({ x: 0.9, y: 0.1 }, 900, -900, SHOWN, 1)
  assert.deepEqual(right, { x: 1, y: 0 })
  // sem tamanho ou zoom ruim: não anda
  assert.deepEqual(lg.padMove({ x: 0.3, y: 0.3 }, 10, 10, { w: 0, h: 0 }, 1), { x: 0.3, y: 0.3 })
  assert.deepEqual(lg.padMove({ x: 0.3, y: 0.3 }, 10, 10, SHOWN, 0), { x: 0.3, y: 0.3 })
})

test('touchpad: frameToPoint é o contrário de pointToFrame (com zoom, arrasto e faixa preta)', () => {
  for (const view of [lg.FIT, { zoom: 2, x: 120, y: -40 }, { zoom: 3.2, x: -300, y: 90 }]) {
    for (const frame of [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0.37, y: 0.81 }, { x: 0.5, y: 0.5 }]) {
      const at = lg.frameToPoint(frame, view, BOX, SHOWN)
      const back = lg.pointToFrame(at, view, BOX, SHOWN)
      assert.ok(back, 'um ponto do quadro sempre volta ao quadro (mesmo fora da caixa)')
      near(back.x, frame.x, 1e-9)
      near(back.y, frame.y, 1e-9)
    }
  }
  // o centro do quadro sem zoom fica no centro da caixa
  const center = lg.frameToPoint({ x: 0.5, y: 0.5 }, lg.FIT, BOX, SHOWN)
  near(center.x, 500)
  near(center.y, 300)
})

test('touchpad: com zoom a imagem acompanha o ponteiro quando ele chega perto da borda; sem zoom não mexe', () => {
  assert.equal(lg.followPointer(lg.FIT, BOX, SHOWN, { x: 1, y: 1 }), lg.FIT, 'sem zoom nada a fazer')
  const view = { zoom: 3, x: 0, y: 0 }
  // ponteiro no meio: não mexe
  assert.equal(lg.followPointer(view, BOX, SHOWN, { x: 0.5, y: 0.5 }), view)
  // ponteiro no canto de baixo à direita do quadro com a imagem centrada: sai da caixa, a imagem se desloca até ele voltar à vista (com folga)
  const moved = lg.followPointer(view, BOX, SHOWN, { x: 0.95, y: 0.95 })
  assert.notEqual(moved, view)
  const at = lg.frameToPoint({ x: 0.95, y: 0.95 }, moved, BOX, SHOWN)
  assert.ok(at.x <= BOX.w - 1 && at.x >= 0 && at.y <= BOX.h - 1 && at.y >= 0, JSON.stringify(at))
  // a imagem continua dentro dos limites do arrasto (nunca mostra o fundo)
  assert.deepEqual(moved, lg.clampView(moved, BOX, SHOWN))
  // ponteiro longe da borda mas fora da vista: a imagem vem até ele
  const far = lg.followPointer({ zoom: 3, x: -800, y: 0 }, BOX, SHOWN, { x: 0.05, y: 0.5 })
  const farAt = lg.frameToPoint({ x: 0.05, y: 0.5 }, far, BOX, SHOWN)
  assert.ok(farAt.x >= 0 && farAt.x <= BOX.w, JSON.stringify(farAt))
})

test('touchpad: o modo (toque direto ou touchpad) é a única preferência nova, guardada neste aparelho; sem nada guardado vale o toque direto', () => {
  assert.equal(st.MODE_KEY, 'notch.screen.mode.v1')
  const mem = new Map()
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => void mem.set(k, v) }
  assert.equal(st.readMode(storage), 'direct')
  st.writeMode(storage, 'pad')
  assert.equal(mem.get(st.MODE_KEY), 'pad')
  assert.equal(st.readMode(storage), 'pad')
  st.writeMode(storage, 'direct')
  assert.equal(st.readMode(storage), 'direct')
  mem.set(st.MODE_KEY, 'lixo')
  assert.equal(st.readMode(storage), 'direct')
  assert.equal(st.readMode(null), 'direct')
  assert.equal(st.readMode({ getItem: () => { throw new Error('bloqueado') } }), 'direct', 'armazenamento bloqueado')
  assert.doesNotThrow(() => st.writeMode({ setItem: () => { throw new Error('bloqueado') } }, 'pad'))
  assert.doesNotThrow(() => st.writeMode(null, 'pad'))
  assert.equal(lg.TWO_TAP_MS, 350)
})

test('código: o lote sai a cada 40 ms com um pedido por vez, o touchpad usa só funções puras e nada de digitado é guardado nem logado', () => {
  const input = read('../../src/phone/use-screen-input.ts')
  assert.ok(input.includes('BATCH_MS') && input.includes('takeBatch(') && input.includes('batchBody(') && input.includes('pushLoose('))
  assert.ok(input.includes('MAX_IN_FLIGHT = 1'), 'um pedido de lote por vez (a ordem importa)')
  assert.ok(input.includes("step.kind === 'paused' || step.kind === 'off' || step.kind === 'locked' || step.kind === 'end'"), 'pausa, controle desligado, bloqueio e fim jogam fora a fila')
  assert.ok(input.includes('single.current'), 'ponte antiga sem events: um comando por pedido')
  const viewer = read('../../src/phone/screen.tsx')
  assert.ok(viewer.includes('loadMode') && viewer.includes('storeMode') && viewer.includes('<ModeChips'))
  assert.ok(viewer.includes("const pad = control && mode === 'pad'"), 'o touchpad só vale com o controle ligado')
  assert.ok(viewer.includes('data-pad-pointer'), 'ponteiro desenhado na hora')
  // no touchpad o toque e a rolagem não levam ponto: valem onde o ponteiro do PC está (depois de levá-lo até o desenhado)
  assert.ok(viewer.includes("input.send(button === 'right' ? { kind: 'click', button: 'right' } : { kind: 'click' })"))
  assert.ok(viewer.includes("input.send({ kind: 'scroll', dy: wheel })"))
  const keyboard = read('../../src/phone/screen-control.tsx')
  assert.ok(keyboard.includes('KEY_ROWS') && keyboard.includes('MORE_KEYS') && keyboard.includes('CLOSING_KEYS') && keyboard.includes('Confirmar?'))
  const gestures = read('../../src/phone/use-view-gestures.ts')
  assert.ok(gestures.includes('onPadRightTap') && gestures.includes('TWO_TAP_MS') && gestures.includes('onPadMove'))
  for (const [name, text] of [['screen.tsx', viewer], ['use-screen-input.ts', input], ['screen-control.tsx', keyboard], ['use-view-gestures.ts', gestures]]) {
    const code = text.replace(/\/\/ .*$/gm, '')
    assert.ok(!/localStorage|sessionStorage|indexedDB|caches\.|navigator\.clipboard|FormData|console\./.test(code), `${name}: nada de armazenamento, área de transferência nem log`)
  }
})
