// Notch › Notas rápidas: o comando da busca ("> nota comprar pão"), título e hora da lista, o store (espera de 500 ms, uma gravação por vez, repetições, apagar, lista do host),
// as listas de mensagens (skip, drop, off e o que fica de fora do celular) e a privacidade (nada de localStorage nem console nos arquivos novos). Sem React: o desenho está na cena notas.mjs
// Rodar (em notch2/ui): node --test tools/testes/notas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'

globalThis.window = globalThis.window ?? {} // o remote.ts não precisa, mas outros módulos importados olham para window ao carregar
const require = createRequire(import.meta.url)
const notes = await import('../../src/lib/notes.ts')
const { createNotesStore, SAVE_DELAY_MS, REPLY_WAIT_MS, RETRY_MS, RETRIES_MAX, SLOW_MS, SAVED_SHOW_MS } = await import('../../src/lib/notes-store.ts')
const remote = await import('../../src/lib/remote.ts')
const caps = await import('../../src/lib/capabilities.ts')
const launcher = await import('../../src/lib/launcher.ts')
const { MIRROR_TYPES } = require('../../../phone/mirror.js')
const { RULES, WATCH_TYPES } = require('../../../phone/relay.js')

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const ID_A = '9f2c41d07be8a635'
const ID_B = '0123456789abcdef'
const ID_C = 'aaaaaaaaaaaaaaaa'

// ---------- comando da busca ----------

test('noteArgs: "nota" e "anotar" seguidos de espaço ou do fim; "notas" e "notavel" não casam', () => {
  assert.equal(notes.noteArgs('nota comprar pão'), 'comprar pão')
  assert.equal(notes.noteArgs('Nota x'), 'x', 'maiúscula')
  assert.equal(notes.noteArgs('  nota   ligar pro João '), 'ligar pro João', 'espaços antes e depois')
  assert.equal(notes.noteArgs('anotar x'), 'x')
  assert.equal(notes.noteArgs('anotar'), '', 'só a palavra: sem texto ainda')
  assert.equal(notes.noteArgs('nota'), '')
  assert.equal(notes.noteArgs('notas'), null)
  assert.equal(notes.noteArgs('notavel'), null)
  assert.equal(notes.noteArgs('anotacao x'), null)
  assert.equal(notes.noteArgs('lembrar x'), null)
  assert.equal(notes.noteArgs(''), null)
})

test('noteRowText: sem texto é a dica; com texto, o que será guardado; passou de 3000 avisa', () => {
  assert.deepEqual(notes.noteRowText(''), { kind: 'hint' })
  assert.deepEqual(notes.noteRowText('   '), { kind: 'hint' })
  assert.deepEqual(notes.noteRowText('comprar pão'), { kind: 'note', text: 'comprar pão', tooLong: false })
  assert.equal(notes.noteRowText('a'.repeat(3001)).tooLong, true)
  assert.equal(notes.noteRowText('a'.repeat(3000)).tooLong, false)
})

test('os textos dos motivos da busca', () => {
  assert.equal(notes.failureText('full'), 'Já são 100 notas: apague alguma em Notas')
  assert.equal(notes.failureText('long'), 'Passou de 3000 caracteres')
  assert.equal(notes.failureText('io'), 'Não deu para guardar. Tente de novo')
  assert.equal(notes.failureText('invalid'), 'Não deu para guardar. Tente de novo')
  assert.equal(notes.failureText(''), 'Não deu para guardar. Tente de novo')
})

// ---------- título, hora, ordem e validação ----------

test('título: primeira linha com texto, sem espaços repetidos, cortada com reticências', () => {
  assert.equal(notes.noteTitle('comprar pão\nleite'), 'comprar pão')
  assert.equal(notes.noteTitle('\n\n   segunda   linha  \nterceira'), 'segunda linha')
  assert.equal(notes.noteTitle(''), '')
  const long = notes.noteTitle('x'.repeat(200))
  assert.equal(long.length, 80)
  assert.ok(long.endsWith('…'))
})

test('hora da lista: "14:32" hoje, "ontem" e "12/12" antes', () => {
  const now = new Date(2026, 11, 27, 15, 0, 0).getTime()
  assert.equal(notes.noteTimeLabel(new Date(2026, 11, 27, 14, 32, 0).getTime(), now), '14:32')
  assert.equal(notes.noteTimeLabel(new Date(2026, 11, 26, 23, 59, 0).getTime(), now), 'ontem')
  assert.equal(notes.noteTimeLabel(new Date(2026, 11, 12, 9, 0, 0).getTime(), now), '12/12')
  assert.equal(notes.noteTimeLabel(new Date(2025, 0, 5, 9, 0, 0).getTime(), now), '05/01')
  assert.equal(notes.noteTimeLabel(new Date(2026, 11, 28, 9, 0, 0).getTime(), now), '28/12', 'do futuro: a data')
})

test('ordem: mais recente primeiro, empate pela criação e pelo id', () => {
  const list = [
    { id: 'b', updated: 5, created: 1 },
    { id: 'a', updated: 5, created: 1 },
    { id: 'c', updated: 9, created: 1 },
    { id: 'd', updated: 5, created: 3 },
  ]
  assert.deepEqual(notes.sortNotes(list).map((n) => n.id), ['c', 'd', 'a', 'b'])
  assert.deepEqual(list.map((n) => n.id), ['b', 'a', 'c', 'd'], 'não muda a lista original')
})

test('parseNotes: tira item sem id válido ou sem texto, repetido e o que não é lista', () => {
  const ok = { id: ID_A, text: 'um', created: 1, updated: 2 }
  assert.deepEqual(notes.parseNotes([ok]), [ok])
  assert.deepEqual(notes.parseNotes(null), [])
  assert.deepEqual(notes.parseNotes({}), [])
  assert.deepEqual(notes.parseNotes([{ ...ok, id: 'curto' }, { ...ok, id: ID_A.toUpperCase() }, { ...ok, text: '   ' }, { ...ok, text: 3 }, null, 7]), [])
  assert.equal(notes.parseNotes([ok, { ...ok, text: 'repetido' }]).length, 1)
  assert.deepEqual(notes.parseNotes([{ id: ID_A, text: 'x' }]), [{ id: ID_A, text: 'x', created: 0, updated: 0 }], 'hora que falta vira 0')
})

test('id novo: 16 hexadecimais minúsculos, e o sorteio é trocável', () => {
  for (let i = 0; i < 20; i++) assert.match(notes.newNoteId(), /^[0-9a-f]{16}$/)
  assert.equal(notes.newNoteId((bytes) => bytes.fill(255)), 'ffffffffffffffff')
  assert.ok(notes.isNoteId(ID_A))
  assert.ok(!notes.isNoteId(ID_A + '0') && !notes.isNoteId('ABC') && !notes.isNoteId(5))
})

test('textos de estado do rodapé', () => {
  assert.equal(notes.statusText('idle'), '')
  assert.equal(notes.statusText('saving'), 'Salvando…')
  assert.equal(notes.statusText('saved'), 'Salvo')
  assert.equal(notes.statusText('retrying'), 'Não salvou. Tentando de novo…')
  assert.equal(notes.statusText('failed'), 'Não deu para salvar. Copie o texto para não perder.')
  assert.equal(notes.statusText('empty'), 'Vazia não é salva. Use a lixeira para apagar.')
  assert.ok(notes.isProblem('failed') && notes.isProblem('retrying') && !notes.isProblem('saved') && !notes.isProblem('idle'))
})

// ---------- o store, com relógio e timers de mentira ----------

function setup(ids = [ID_A, ID_B, ID_C]) {
  let time = 1_000_000
  let seq = 0
  const timers = new Map()
  const sent = []
  const queue = [...ids]
  const store = createNotesStore({
    send: (m) => sent.push(m),
    now: () => time,
    after: (fn, ms) => {
      const handle = ++seq
      timers.set(handle, { at: time + ms, fn })
      return handle
    },
    cancel: (handle) => void timers.delete(handle),
    newId: () => queue.shift() ?? notes.newNoteId(),
  })
  /** anda o relógio, disparando os timers na ordem */
  const advance = (ms) => {
    const end = time + ms
    for (;;) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
      if (!next) break
      timers.delete(next[0])
      time = Math.max(time, next[1].at)
      next[1].fn()
    }
    time = end
  }
  const saves = () => sent.filter((m) => m.type === 'noteSave')
  const deletes = () => sent.filter((m) => m.type === 'noteDelete')
  const reply = (message, over = {}) => store.onHostMessage({ type: 'noteResult', seq: message.seq, id: message.id, ok: true, reason: '', updated: time, ...over })
  const hostList = (items, ok = true) => store.onHostMessage({ type: 'notes', ok, items })
  const item = (id, text, updated = 100, created = 50) => ({ id, text, created, updated })
  const row = (id) => store.getSnapshot().byId[id]
  return { store, sent, saves, deletes, advance, reply, hostList, item, row, timers, now: () => time }
}

test('store: o texto grava 500 ms depois da última tecla (e cada tecla recomeça a espera)', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  assert.equal(id, ID_A)
  t.store.setText(id, 'c')
  t.advance(SAVE_DELAY_MS - 1)
  t.store.setText(id, 'co')
  t.advance(SAVE_DELAY_MS - 1)
  assert.equal(t.saves().length, 0, 'ainda esperando')
  t.advance(1)
  assert.equal(t.saves().length, 1)
  assert.deepEqual({ ...t.saves()[0], seq: 0 }, { type: 'noteSave', id, text: 'co', seq: 0 })
})

test('store: a nota só entra na lista com texto (rascunho em branco fica fora e some ao sair)', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  assert.equal(t.store.getSnapshot().count, 0)
  assert.ok(t.row(id), 'o rascunho existe para o editor')
  t.store.setText(id, '   ')
  assert.equal(t.store.getSnapshot().count, 0, 'só espaços não é nota')
  t.advance(2000)
  assert.equal(t.saves().length, 0, 'nada gravado')
  t.store.leave(id)
  assert.equal(t.row(id), undefined, 'o rascunho em branco some')
  assert.equal(t.store.newNote(), ID_B, 'o próximo começa com id novo')
  t.store.setText(ID_B, 'oi')
  assert.equal(t.store.getSnapshot().count, 1)
  assert.equal(t.store.getSnapshot().rows[0].text, 'oi')
})

test('store: "Nova nota" de novo reaproveita o rascunho em branco; com 100 notas recusa', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  assert.equal(t.store.newNote(), id)
  const full = setup()
  full.hostList(Array.from({ length: 100 }, (_, i) => full.item(i.toString(16).padStart(16, '0'), `n${i}`, i)))
  assert.equal(full.store.getSnapshot().full, true)
  assert.equal(full.store.newNote(), null)
})

test('store: gravação imediata ao sair do campo, trocar de nota e ocultar (flush, leave, flushAll)', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'antiga'), t.item(ID_B, 'outra')])
  t.store.setText(ID_A, 'antiga editada')
  t.store.flush(ID_A)
  assert.equal(t.saves().length, 1, 'flush grava já')
  t.reply(t.saves()[0])
  t.store.setText(ID_B, 'outra editada')
  t.store.leave(ID_B)
  assert.equal(t.saves().length, 2, 'leave grava já')
  t.reply(t.saves()[1])
  t.store.setText(ID_A, 'terceira')
  t.store.flushAll()
  assert.equal(t.saves().length, 3, 'flushAll grava o que estava esperando')
  t.advance(5000)
  assert.equal(t.saves().length, 3, 'e o timer antigo não grava de novo')
})

test('store: nada a gravar quando o texto é igual ao salvo', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'igual')])
  t.store.setText(ID_A, 'igual')
  t.advance(2000)
  t.store.flush(ID_A)
  assert.equal(t.saves().length, 0)
})

test('store: uma gravação em voo por nota; se o texto mudou, grava de novo depois da resposta', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.advance(SAVE_DELAY_MS)
  assert.equal(t.saves().length, 1)
  t.store.setText(ID_A, 'abc')
  t.advance(SAVE_DELAY_MS)
  assert.equal(t.saves().length, 1, 'a primeira ainda não respondeu: não manda a segunda por cima')
  t.reply(t.saves()[0], { updated: 777 })
  assert.equal(t.saves().length, 2, 'respondeu: manda o texto novo')
  assert.equal(t.saves()[1].text, 'abc')
  assert.equal(t.saves()[1].id, ID_A)
  t.reply(t.saves()[1], { updated: 888 })
  assert.equal(t.row(ID_A).updated, 888)
  assert.equal(t.saves().length, 2)
})

test('store: resposta com seq antigo é ignorada', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.advance(SAVE_DELAY_MS)
  const first = t.saves()[0]
  t.reply(first)
  t.store.setText(ID_A, 'abc')
  t.advance(SAVE_DELAY_MS)
  const second = t.saves()[1]
  t.reply({ ...first }, { updated: 5, ok: false, reason: 'io' }) // uma resposta velha chegando tarde
  assert.equal(t.row(ID_A).status, 'idle', 'o estado não mudou (a segunda gravação ainda está no ar)')
  assert.equal(t.row(ID_A).status === 'retrying', false, 'a resposta velha não agenda repetição')
  assert.equal(t.timers.size > 0, true)
  t.advance(100)
  assert.equal(t.saves().length, 2)
  t.reply(second)
  assert.equal(t.row(ID_A).status, 'saved')
})

test('store: sem resposta em 2 s repete em 5 s, até 3 vezes, com o mesmo id e o mesmo texto; depois fica "não deu"', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.advance(SAVE_DELAY_MS)
  assert.equal(t.saves().length, 1)
  t.advance(REPLY_WAIT_MS)
  assert.equal(t.row(ID_A).status, 'retrying')
  for (let n = 1; n <= RETRIES_MAX; n++) {
    t.advance(RETRY_MS)
    assert.equal(t.saves().length, 1 + n, `repetição ${n}`)
    assert.deepEqual([t.saves()[n].id, t.saves()[n].text], [ID_A, 'ab'])
    t.advance(REPLY_WAIT_MS)
  }
  assert.equal(t.row(ID_A).status, 'failed')
  t.advance(RETRY_MS * 3)
  assert.equal(t.saves().length, 1 + RETRIES_MAX, 'parou de repetir')
  assert.equal(t.row(ID_A).text, 'ab', 'o texto continua na memória')
})

test('store: resposta io também repete; tecla nova recomeça a conta', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.advance(SAVE_DELAY_MS)
  t.reply(t.saves()[0], { ok: false, reason: 'io', updated: 0 })
  assert.equal(t.row(ID_A).status, 'retrying')
  t.advance(RETRY_MS)
  assert.equal(t.saves().length, 2)
  t.reply(t.saves()[1], { ok: false, reason: 'io', updated: 0 })
  t.store.setText(ID_A, 'abc') // tecla nova: recomeça
  assert.equal(t.row(ID_A).status, 'idle')
  t.advance(SAVE_DELAY_MS)
  assert.equal(t.saves().length, 3)
  assert.equal(t.saves()[2].text, 'abc')
  t.reply(t.saves()[2])
  assert.equal(t.row(ID_A).status, 'saved')
  t.advance(SAVED_SHOW_MS)
  assert.equal(t.row(ID_A).status, 'idle', '"Salvo" some depois de um tempo')
})

test('store: recusa do host (full, long) não repete e mostra o motivo', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  t.store.setText(id, 'oi')
  t.advance(SAVE_DELAY_MS)
  t.reply(t.saves()[0], { ok: false, reason: 'full', updated: 0 })
  assert.equal(t.row(id).status, 'full')
  t.advance(RETRY_MS * 4)
  assert.equal(t.saves().length, 1)
})

test('store: "Salvando…" só aparece se passar de 400 ms', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.advance(SAVE_DELAY_MS)
  t.advance(SLOW_MS - 1)
  assert.equal(t.row(ID_A).status, 'idle')
  t.advance(1)
  assert.equal(t.row(ID_A).status, 'saving')
  t.reply(t.saves()[0])
  assert.equal(t.row(ID_A).status, 'saved')
})

test('store: esvaziar uma nota que existe não manda noteSave; sair dela volta o texto salvo', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'guardada')])
  t.store.setText(ID_A, '')
  assert.equal(t.row(ID_A).status, 'empty')
  t.advance(5000)
  t.store.flush(ID_A)
  assert.equal(t.saves().length, 0, 'vazia não é salva')
  assert.equal(t.store.getSnapshot().count, 1, 'e a nota continua na lista')
  t.store.leave(ID_A)
  assert.equal(t.row(ID_A).text, 'guardada')
  assert.equal(t.row(ID_A).status, 'idle')
})

test('store: repetir o mesmo noteSave (resposta perdida) usa o mesmo id e não duplica a nota', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  t.store.setText(id, 'comprar pão')
  t.advance(SAVE_DELAY_MS + REPLY_WAIT_MS + RETRY_MS)
  assert.equal(t.saves().length, 2)
  assert.equal(t.saves()[0].id, t.saves()[1].id)
  t.reply(t.saves()[1])
  assert.equal(t.store.getSnapshot().count, 1)
})

test('store: apagar manda noteDelete e só tira da lista com ok', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a'), t.item(ID_B, 'b', 200)])
  t.store.remove(ID_A)
  assert.equal(t.deletes().length, 1)
  assert.equal(t.store.getSnapshot().count, 2, 'ainda na lista, apagando')
  assert.equal(t.row(ID_A).status, 'deleting')
  t.reply(t.deletes()[0], { updated: 0 })
  assert.equal(t.row(ID_A), undefined)
  assert.equal(t.store.getSnapshot().count, 1)
})

test('store: apagar com falha repete e depois avisa; clicar de novo tenta outra vez', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.remove(ID_A)
  t.reply(t.deletes()[0], { ok: false, reason: 'io', updated: 0 })
  t.advance(RETRY_MS)
  assert.equal(t.deletes().length, 2, 'repetiu')
  for (let n = 0; n < RETRIES_MAX; n++) {
    t.reply(t.deletes()[t.deletes().length - 1], { ok: false, reason: 'io', updated: 0 })
    t.advance(RETRY_MS)
  }
  assert.equal(t.row(ID_A).status, 'deleteFailed')
  const before = t.deletes().length
  t.store.remove(ID_A)
  assert.equal(t.deletes().length, before + 1)
})

test('store: apagar com gravação pendente cancela a espera e a nota não ressuscita', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.store.remove(ID_A) // a gravação ainda esperava os 500 ms
  t.advance(SAVE_DELAY_MS * 2)
  assert.equal(t.saves().length, 0, 'a gravação não saiu')
  assert.equal(t.deletes().length, 1)
  t.reply(t.deletes()[0], { updated: 0 })
  t.advance(10_000)
  assert.equal(t.saves().length, 0)
  assert.equal(t.row(ID_A), undefined)
})

test('store: apagar com gravação em voo: a resposta dela não ressuscita a nota', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'ab')
  t.advance(SAVE_DELAY_MS)
  const save = t.saves()[0]
  t.store.remove(ID_A)
  t.reply(save) // a resposta velha chega depois
  assert.equal(t.row(ID_A).status, 'deleting')
  t.reply(t.deletes()[0], { updated: 0 })
  assert.equal(t.row(ID_A), undefined)
  t.advance(20_000)
  assert.equal(t.saves().length, 1, 'e nenhuma repetição foi agendada')
})

test('store: apagar o que nunca foi enviado sai na hora, sem mandar nada', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  t.store.setText(id, 'rascunho')
  t.store.remove(id)
  assert.equal(t.row(id), undefined)
  assert.equal(t.deletes().length, 0)
  t.advance(5000)
  assert.equal(t.saves().length, 0)
})

test('store: a lista do host não passa por cima do texto ainda não gravado', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'a, digitando')
  t.hostList([t.item(ID_A, 'a', 300)]) // chegou uma lista nova (ex.: "Tentar de novo")
  assert.equal(t.row(ID_A).text, 'a, digitando')
  t.advance(SAVE_DELAY_MS)
  assert.equal(t.saves().length, 1, 'e continua indo para o disco')
  // sem alteração local, a lista do host vale
  const u = setup()
  u.hostList([u.item(ID_A, 'a')])
  u.hostList([u.item(ID_A, 'a nova versão', 300)])
  assert.equal(u.row(ID_A).text, 'a nova versão')
})

test('store: nota nova ainda sem resposta fica quando a lista do host não a traz', () => {
  const t = setup()
  t.hostList([])
  const id = t.store.newNote()
  t.store.setText(id, 'recém-escrita')
  t.advance(SAVE_DELAY_MS)
  t.hostList([]) // a lista foi montada antes de a gravação chegar
  assert.equal(t.row(id).text, 'recém-escrita')
  assert.equal(t.store.getSnapshot().count, 1)
})

test('store: nota que sumiu do host (e está limpa) sai da lista', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a'), t.item(ID_B, 'b')])
  t.hostList([t.item(ID_B, 'b')])
  assert.equal(t.row(ID_A), undefined)
  assert.equal(t.store.getSnapshot().count, 1)
})

test('store: ok:false (arquivo preso) não vira lista vazia, e "Tentar de novo" pede de novo', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.hostList([], false)
  const snap = t.store.getSnapshot()
  assert.equal(snap.failed, true)
  assert.equal(snap.loaded, true)
  assert.equal(snap.count, 1, 'a lista que já havia continua na memória, não é trocada pelo vazio')
  t.store.load()
  assert.deepEqual(t.sent.at(-1), { type: 'notes' })
  t.hostList([t.item(ID_A, 'a'), t.item(ID_B, 'b')])
  assert.equal(t.store.getSnapshot().failed, false)
  assert.equal(t.store.getSnapshot().count, 2)
})

test('store: a ordem não muda enquanto digita; reordena ao sair do campo', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'velha', 100), t.item(ID_B, 'nova', 200)])
  assert.deepEqual(t.store.getSnapshot().rows.map((r) => r.id), [ID_B, ID_A])
  t.store.setText(ID_A, 'velha editada')
  t.advance(SAVE_DELAY_MS)
  t.reply(t.saves()[0], { updated: 900 })
  assert.deepEqual(t.store.getSnapshot().rows.map((r) => r.id), [ID_B, ID_A], 'ainda na mesma posição')
  t.store.settle()
  assert.deepEqual(t.store.getSnapshot().rows.map((r) => r.id), [ID_A, ID_B])
})

test('store: o snapshot só muda de objeto quando algo muda', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  const one = t.store.getSnapshot()
  assert.equal(t.store.getSnapshot(), one)
  let calls = 0
  const off = t.store.subscribe(() => calls++)
  t.store.setText(ID_A, 'ab')
  assert.ok(calls > 0)
  assert.notEqual(t.store.getSnapshot(), one)
  off()
})

test('store: anotar pela busca (quickSave) responde ok e põe a nota na lista', () => {
  const t = setup()
  t.hostList([])
  let result = null
  t.store.quickSave(ID_A, 'comprar pão', (r) => (result = r))
  assert.deepEqual({ ...t.saves()[0], seq: 0 }, { type: 'noteSave', id: ID_A, text: 'comprar pão', seq: 0 })
  assert.equal(result, null, 'ainda esperando')
  t.reply(t.saves()[0], { updated: 4242 })
  assert.deepEqual(result, { ok: true })
  assert.equal(t.store.getSnapshot().count, 1)
  assert.equal(t.row(ID_A).text, 'comprar pão')
  assert.equal(t.row(ID_A).updated, 4242)
})

test('store: quickSave com recusa ou sem resposta em 2 s avisa a falha; repetir usa o mesmo id; resposta tardia ainda entra na lista', () => {
  const t = setup()
  t.hostList([])
  const results = []
  t.store.quickSave(ID_A, 'comprar pão', (r) => results.push(r))
  t.reply(t.saves()[0], { ok: false, reason: 'full', updated: 0 })
  assert.deepEqual(results.at(-1), { ok: false, reason: 'full' })
  assert.equal(t.store.getSnapshot().count, 0)
  t.store.quickSave(ID_A, 'comprar pão', (r) => results.push(r))
  t.advance(REPLY_WAIT_MS)
  assert.deepEqual(results.at(-1), { ok: false, reason: 'io' }, 'sem resposta: falha')
  assert.equal(results.length, 2, 'e avisou uma vez só')
  t.store.quickSave(ID_A, 'comprar pão', (r) => results.push(r))
  assert.deepEqual(t.saves().map((m) => m.id), [ID_A, ID_A, ID_A], 'sempre o mesmo id')
  t.reply(t.saves()[1], { updated: 50 }) // a resposta da segunda tentativa chega tarde
  assert.equal(t.store.getSnapshot().count, 1, 'a nota entrou na lista mesmo assim')
  assert.equal(results.length, 2, 'sem avisar de novo uma tentativa que já falhou')
  t.reply(t.saves()[2], { updated: 60 })
  assert.deepEqual(results.at(-1), { ok: true })
  assert.equal(t.store.getSnapshot().count, 1, 'não duplicou')
})

test('store: quickSave devolve como cancelar: depois dele a resposta ainda põe a nota na lista, sem avisar', () => {
  const t = setup()
  t.hostList([])
  let calls = 0
  const cancel = t.store.quickSave(ID_A, 'oi', () => calls++)
  cancel()
  t.reply(t.saves()[0], { updated: 9 })
  assert.equal(calls, 0)
  assert.equal(t.store.getSnapshot().count, 1)
})

test('store: quickSave recusa na hora texto vazio e de mais de 3000 caracteres, sem mandar nada', () => {
  const t = setup()
  const results = []
  t.store.quickSave(ID_A, '   ', (r) => results.push(r))
  t.store.quickSave(ID_A, 'x'.repeat(3001), (r) => results.push(r))
  assert.deepEqual(results, [{ ok: false, reason: 'empty' }, { ok: false, reason: 'long' }])
  assert.equal(t.sent.length, 0)
})

test('store: texto de mais de 3000 não é gravado e mostra o motivo', () => {
  const t = setup()
  t.hostList([t.item(ID_A, 'a')])
  t.store.setText(ID_A, 'x'.repeat(3001))
  t.advance(5000)
  assert.equal(t.saves().length, 0)
  assert.equal(t.row(ID_A).status, 'long')
})

// ---------- capacidade, comandos e listas de mensagens ----------

test('capacidade ausente = sem comando (só com a capacidade dita pelo host)', () => {
  assert.equal(caps.can({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }, 'notes'), false)
  assert.equal(caps.can({ platform: 'linux', shell: 'electron', hostVersion: '', caps: { notes: false } }, 'notes'), false)
  assert.equal(caps.can({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: { notes: true } }, 'notes'), true)
  const base = { modules: {}, game: false, layout: 'notch', powerAvailable: true, muted: false }
  const without = launcher.availableCommands({ ...base, caps: { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} } }).map((c) => c.id)
  assert.ok(!without.includes('notes.open') && !without.includes('note.new'))
  const withNotes = launcher.availableCommands({ ...base, caps: { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: { notes: true } } }).map((c) => c.id)
  assert.ok(withNotes.includes('notes.open') && withNotes.includes('note.new'))
})

test('comandos: "Notas" também é sugerido sem ">", "Nota…" só com ">"; ambos antes dos system.*', () => {
  const ctx = { caps: { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: { notes: true } }, modules: {}, game: false, layout: 'notch', powerAvailable: true, muted: false }
  assert.ok(launcher.suggestCommands(ctx, 'notas').some((c) => c.id === 'notes.open'), 'sem o ">"')
  assert.ok(!launcher.suggestCommands(ctx, 'nota').some((c) => c.id === 'note.new'), '"Nota…" só com o ">"')
  assert.ok(launcher.searchCommands(ctx, 'nota').some((c) => c.id === 'note.new'), 'com o ">"')
  const ids = launcher.LAUNCHER_COMMANDS.map((c) => c.id)
  assert.ok(ids.indexOf('notes.open') < ids.indexOf('system.sleep') && ids.indexOf('note.new') < ids.indexOf('system.sleep'))
  assert.equal(launcher.LAUNCHER_COMMANDS.find((c) => c.id === 'note.new').prefixOnly, true)
})

test('listas de mensagens: notes e noteResult são skip; notes, noteSave e noteDelete são drop; a capacidade é off no celular', () => {
  for (const type of ['notes', 'noteResult']) assert.equal(remote.MIRROR_KIND[type], 'skip', type)
  for (const type of ['notes', 'noteSave', 'noteDelete']) assert.equal(remote.RELAY_KIND[type], 'drop', type)
  assert.equal(remote.REMOTE_CAPS.notes, 'off')
  const phone = remote.remoteCapabilities({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '1', caps: { notes: true } })
  assert.equal(caps.can(phone, 'notes'), false, 'no celular a capacidade vale false')
})

test('as mensagens das notas não estão nas listas do que passa para o celular (TS, mirror.js, relay.js, phone-mirror.ps1)', () => {
  const types = ['notes', 'noteSave', 'noteDelete', 'noteResult']
  const hostSource = read('../../../host/phone-mirror.ps1')
  const relaySource = read('../../../phone/relay.js')
  const mirrorSource = read('../../../phone/mirror.js')
  for (const type of types) {
    assert.ok(!MIRROR_TYPES.includes(type), `${type} em MIRROR_TYPES`)
    assert.ok(!(type in RULES), `${type} em RULES`)
    assert.ok(!WATCH_TYPES.includes(type), `${type} em WATCH_TYPES`)
    assert.ok(!hostSource.includes(`'${type}'`), `${type} no phone-mirror.ps1`)
    assert.ok(!relaySource.includes(`'${type}'`) && !mirrorSource.includes(`'${type}'`), `${type} em relay.js ou mirror.js`)
  }
})

test('noteResult entra nos eventos do sono (duas respostas não viram uma) e o host tem os três casos', () => {
  const sleep = read('../../../host/sleep.ps1')
  const line = /\$SLEEP_EVENT_TYPES\s*=\s*([^\n]*)/.exec(sleep)[1]
  assert.ok(line.includes("'noteResult'"))
  assert.ok(!line.includes("'notes'"), 'a lista é estado: só a última importa')
  const main = read('../../../host/notch2.ps1')
  for (const type of ['notes', 'noteSave', 'noteDelete']) assert.match(main, new RegExp(`'${type}'\\s*\\{`), type)
  assert.match(read('../../../host/capabilities.ps1'), /notes\s*=\s*\{ \[bool\]\$NOTES_READY \}/)
})

test('os limites da interface e do host são os mesmos', () => {
  const ps = read('../../../host/notes.ps1')
  assert.equal(Number(/\$NOTES_MAX\s*=\s*(\d+)/.exec(ps)[1]), notes.NOTES_MAX)
  assert.equal(Number(/\$NOTE_TEXT_MAX\s*=\s*(\d+)/.exec(ps)[1]), notes.NOTE_TEXT_MAX)
  assert.equal(notes.NOTES_MAX, 100)
  assert.equal(notes.NOTE_TEXT_MAX, 3000)
})

test('sem capacidade, o hook não pede a lista nem assina o host', () => {
  const hook = read('../../src/hooks/use-notes.ts')
  const guard = hook.indexOf('if (!enabled) return')
  assert.ok(guard > 0)
  assert.ok(hook.indexOf('store.load()') > guard && hook.indexOf('onHostMessage(store.onHostMessage)') > guard)
})

// ---------- privacidade ----------

test('os arquivos novos não usam localStorage nem console, e o host não põe texto de nota no log', () => {
  for (const file of ['../../src/lib/notes.ts', '../../src/lib/notes-store.ts', '../../src/hooks/use-notes.ts', '../../src/components/notes-view.tsx']) {
    const source = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '') // sem os comentários, que falam do que NÃO se faz
    assert.ok(!/localStorage|sessionStorage|indexedDB/.test(source), `${file}: armazenamento do navegador`)
    assert.ok(!/console\./.test(source), `${file}: console`)
  }
  const ps = read('../../../host/notes.ps1')
  const logCalls = ps.split('\n').filter((l) => l.includes('Write-NotchLog'))
  assert.ok(logCalls.length > 0)
  for (const l of logCalls) {
    assert.ok(!/\$_(?!\.Exception\.GetType)/.test(l.replace(/\$_\.Exception\.GetType\(\)\.Name/g, '')), `log com $_: ${l.trim()}`)
    assert.ok(!/Exception\.Message|\$text|\$body|\.text\b|\$raw/.test(l), `log com texto: ${l.trim()}`)
  }
})

test('o texto da nota não vai para os Avisos nem para o título da janela', () => {
  for (const file of ['../../src/lib/notes-store.ts', '../../src/components/notes-view.tsx', '../../src/hooks/use-notes.ts']) {
    const source = read(file)
    assert.ok(!/pushNotice|document\.title/.test(source), file)
  }
})
