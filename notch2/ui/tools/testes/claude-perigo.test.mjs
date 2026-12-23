// Claude › Sempre permitir e comando perigoso (CC3): o que o notch lê do hook (perigo, regras do "Sempre", comando cortado), as regras da tela
// (lib/ask.ts), o segurar para permitir (lib/hold.ts, relógio falso) e o que o celular lê da ponte. Sem React: o desenho está na cena claude-perigo.mjs
// Rodar (em notch2/ui): node --test tools/testes/claude-perigo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseRequests } = await import('../../src/lib/claude.ts')
const ask = await import('../../src/lib/ask.ts')
const { createHold, HOLD_MS } = await import('../../src/lib/hold.ts')
const phone = await import('../../src/phone/phone-logic.ts')

const base = { sessao: 's1', projeto: 'proj', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'ls', tipo: 'comando', criado: '2026-12-23T10:00:00.000Z' }
const raw = (id, extra = {}) => ({ id, ...base, ...extra })
const one = (extra) => parseRequests([raw('a', extra)])[0]

test('perigo: motivo vira danger; null é "conferido, normal"; ausente é "não conferido"', () => {
  assert.equal(one({ formato: 2, perigo: { motivo: 'apaga arquivos' } }).danger, 'apaga arquivos')
  assert.equal(one({ formato: 2, perigo: null }).danger, null)
  assert.equal(one({ formato: 2 }).danger, undefined)
  assert.equal(ask.isDangerous(one({ formato: 2, perigo: null })), false)
  assert.equal(ask.isDangerous(one({ formato: 2 })), false)
  assert.equal(ask.isDangerous(one({ perigo: { motivo: 'apaga arquivos' } })), true, 'o perigo vale até num pedido sem formato')
})

test('perigo malformado continua perigoso (nunca vira "normal" por defeito do arquivo)', () => {
  for (const perigo of [{}, { motivo: '' }, { motivo: 3 }, { motivo: '   ' }, 'sim', 1, true, []]) {
    const r = one({ formato: 2, perigo })
    assert.equal(r.danger, 'parece perigoso', JSON.stringify(perigo))
    assert.equal(ask.isDangerous(r), true)
  }
  assert.equal(ask.dangerText({ danger: 'apaga arquivos' }), 'Parece perigoso: apaga arquivos')
  assert.equal(ask.dangerText({ danger: null }), '')
})

test('regras do Sempre: só no formato 2, até 4, texto limpo; perigo, plano, pergunta e fila nunca têm Sempre', () => {
  const r = one({ formato: 2, perigo: null, sempre: ['Bash(npm test)', 3, '', 'Bash(npm run *)', 'a', 'b', 'c'] })
  assert.deepEqual(r.always, ['Bash(npm test)', 'Bash(npm run *)', 'a', 'b'])
  assert.equal(ask.canAlways(r), true)
  assert.equal(one({ perigo: null, sempre: ['Bash(npm test)'] }).always, undefined, 'hook antigo (sem formato): regra ignorada')
  assert.equal(ask.canAlways(one({ perigo: null, sempre: ['Bash(npm test)'] })), false)
  assert.equal(ask.canAlways(one({ formato: 2 })), false, 'sem regras aprovadas pelo hook: sem botão')
  assert.equal(ask.canAlways(one({ formato: 2, sempre: ['Bash(npm test)'], perigo: { motivo: 'x' } })), false)
  assert.equal(ask.canAlways(one({ formato: 2, sempre: ['Bash(npm test)'], tipo: 'plano', plano: { texto: 'x', cortado: false, aprovar: true } })), false)
  assert.equal(ask.canAlways(one({ formato: 2, sempre: ['Bash(npm test)'], tipo: 'fila' })), false)
  assert.equal(ask.alwaysText({ always: ['Bash(npm test)', 'Read'] }), 'Bash(npm test), Read')
})

test('mensagem do Sempre: permitir com always só quando canAlways; a regra nunca vai na mensagem', () => {
  const r = one({ formato: 2, perigo: null, sempre: ['Bash(npm test)'] })
  assert.deepEqual(ask.alwaysMessage(r), { type: 'permission', id: 'a', decision: 'permitir', always: true })
  const perigoso = one({ formato: 2, sempre: ['Bash(npm test)'], perigo: { motivo: 'x' } })
  assert.deepEqual(ask.alwaysMessage(perigoso), { type: 'permission', id: 'a', decision: 'permitir' })
  assert.deepEqual(ask.decisionMessage(r, 'permitir'), { type: 'permission', id: 'a', decision: 'permitir' })
})

test('comando cortado: cut e o texto inteiro só quando o hook mandou; sem ele o painel avisa', () => {
  const cortado = one({ formato: 2, alvo: 'abc…', alvoCortado: true, alvoInteiro: 'abcdef' })
  assert.deepEqual([cortado.cut, cortado.fullTarget], [true, 'abcdef'])
  assert.equal(ask.fullTargetText(cortado), 'abcdef')
  const semInteiro = one({ formato: 2, alvo: 'abc…', alvoCortado: true })
  assert.deepEqual([semInteiro.cut, semInteiro.fullTarget], [true, undefined])
  assert.equal(ask.fullTargetText(semInteiro), 'abc…')
  const inteiro = one({ formato: 2, alvoInteiro: 'sobra' })
  assert.deepEqual([inteiro.cut, inteiro.fullTarget], [undefined, undefined], 'alvoInteiro sem alvoCortado é ignorado')
  assert.equal(ask.fullTargetText(inteiro), 'ls')
})

test('altura do aviso: perigo é mais alto; motivo aberto soma a mesma folga', () => {
  assert.equal(ask.permissionHeight(false), ask.PERMISSION_H)
  assert.equal(ask.permissionHeight(false, true), ask.PERMISSION_DANGER_H)
  assert.equal(ask.permissionHeight(true), ask.PERMISSION_REASON_H)
  assert.equal(ask.permissionHeight(true, true), ask.PERMISSION_DANGER_H + ask.PERMISSION_EXTRA_H)
  assert.ok(ask.PERMISSION_DANGER_H > ask.PERMISSION_H)
})

// ---- segurar para permitir, com relógio falso ----
function relogio() {
  let agora = 0
  const fila = []
  let id = 0
  return {
    timers: {
      set: (fn, ms) => { fila.push({ id: ++id, em: agora + ms, fn }); return id },
      clear: (h) => { const i = fila.findIndex((t) => t.id === h); if (i >= 0) fila.splice(i, 1) },
    },
    avancar(ms) {
      agora += ms
      for (;;) {
        const i = fila.findIndex((t) => t.em <= agora)
        if (i < 0) return
        fila.splice(i, 1)[0].fn()
      }
    },
    pendentes: () => fila.length,
  }
}
function segurar() {
  const rel = relogio()
  const eventos = { feito: 0, mudou: [] }
  const hold = createHold(() => { eventos.feito++ }, (h) => eventos.mudou.push(h), rel.timers)
  return { rel, eventos, hold }
}

test('segurar: HOLD_MS é 1,2 s; completa uma vez só', () => {
  assert.equal(HOLD_MS, 1200)
  const { rel, eventos, hold } = segurar()
  hold.start()
  assert.equal(hold.holding(), true)
  rel.avancar(HOLD_MS - 1)
  assert.equal(eventos.feito, 0, 'um instante antes: nada')
  rel.avancar(1)
  assert.equal(eventos.feito, 1)
  assert.equal(hold.holding(), false)
  rel.avancar(5000)
  assert.equal(eventos.feito, 1, 'não dispara de novo sozinho')
  assert.deepEqual(eventos.mudou, [true, false])
})

test('segurar: soltar antes zera e não dispara; apertar de novo recomeça do zero', () => {
  const { rel, eventos, hold } = segurar()
  hold.start()
  rel.avancar(900)
  hold.cancel()
  assert.equal(hold.holding(), false)
  assert.equal(rel.pendentes(), 0)
  rel.avancar(5000)
  assert.equal(eventos.feito, 0)
  hold.start()
  rel.avancar(900)
  assert.equal(eventos.feito, 0, 'os 900 ms de antes não contam')
  rel.avancar(300)
  assert.equal(eventos.feito, 1)
})

test('segurar: depois de completar só vale apertar de novo depois de soltar (Enter repetido do teclado não permite outra vez)', () => {
  const { rel, eventos, hold } = segurar()
  hold.start(); rel.avancar(HOLD_MS)
  assert.equal(eventos.feito, 1)
  hold.start(); rel.avancar(HOLD_MS * 2)
  assert.equal(eventos.feito, 1, 'sem soltar, não arma')
  hold.cancel()
  hold.start(); rel.avancar(HOLD_MS)
  assert.equal(eventos.feito, 2)
})

test('segurar: start repetido (repetição de tecla) não reinicia nem duplica o relógio', () => {
  const { rel, eventos, hold } = segurar()
  hold.start(); rel.avancar(600)
  hold.start(); hold.start()
  assert.equal(rel.pendentes(), 1)
  rel.avancar(600)
  assert.equal(eventos.feito, 1, 'completa nos 1200 ms contados do primeiro aperto')
})

test('segurar: cancelar sem estar segurando não faz nada', () => {
  const { eventos, hold } = segurar()
  hold.cancel(); hold.cancel()
  assert.deepEqual(eventos.mudou, [])
  assert.equal(eventos.feito, 0)
})

// ---- celular ----
test('celular: pedido perigoso vem com danger/cut; o que não é permissão nunca leva danger', () => {
  const [perm, cortado, fila] = phone.parseRequests([
    { id: 'a1', kind: 'permission', danger: 'apaga arquivos', cut: false, answerable: true },
    { id: 'a2', kind: 'permission', danger: '', cut: true, answerable: true },
    { id: 'a3', kind: 'queue', danger: 'x', cut: true, answerable: true },
  ])
  assert.deepEqual([perm.danger, perm.cut], ['apaga arquivos', false])
  assert.deepEqual([cortado.danger, cortado.cut], ['', true])
  assert.deepEqual([fila.danger, fila.cut], ['', false])
  assert.equal(phone.parseRequests([{ id: 'a4', kind: 'permission' }])[0].danger, '', 'ponte antiga: sem perigo')
})

test('celular: 400 so-no-pc vira onlyPc; outro 400 continua inválido', () => {
  assert.equal(phone.answerErrorKind(400, 'so-no-pc'), 'onlyPc')
  assert.equal(phone.answerErrorKind(400, 'invalid'), 'invalid')
  assert.equal(phone.answerErrorKind(400, undefined), 'invalid')
  assert.ok(phone.ERROR_TEXT.onlyPc && /PC/.test(phone.ERROR_TEXT.onlyPc))
})
