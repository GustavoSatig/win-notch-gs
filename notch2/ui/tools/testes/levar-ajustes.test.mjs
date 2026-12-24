// Perfis › Levar para outro PC: a tela (parte 5 de 5): limpeza da mensagem `settingsTransfer`, o que muda com cada resposta, escolhas da prévia e o pedido de aplicar
// Rodar (em notch2/ui): node --test tools/testes/levar-ajustes.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const T = await import('../../src/lib/transfer.ts')

const group = (id, changes = ['Tamanho: M → G'], on = true) => ({ id, label: id, changes, on })
const message = (over = {}) => ({ type: 'settingsTransfer', state: 'idle', token: null, file: null, version: null, groups: [], skipped: [], profile: null, undo: false, error: null, ...over })
const previewMessage = (over = {}) => message({ state: 'preview', token: 't1', file: 'notch-ajustes-2026-12-24.json', version: '0.9.0', groups: [group('aparencia'), group('geral'), group('modoJogo', ['Fechar: entra steam'], false), group('atalhos', [], false)], profile: 'Casa', ...over })
const clean = (over) => T.normalizeTransfer(message(over))
const preview = (over) => T.normalizeTransfer(previewMessage(over))
const opened = (over) => T.receiveTransfer(T.NO_TRANSFER_VIEW, preview(over))

// ---------- a mensagem do host ----------

test('settingsTransfer: a mensagem boa passa igual', () => {
  const s = preview({ skipped: [{ what: 'Turbo', why: 'só existe no Avell' }], undo: true })
  const { type: _type, ...sent } = previewMessage({ skipped: [{ what: 'Turbo', why: 'só existe no Avell' }], undo: true })
  assert.deepEqual(s, sent)
})

test('settingsTransfer: lixo não derruba a tela ({} no lugar de null ou de lista, item sem id, id repetido, tipo errado)', () => {
  for (const raw of [null, undefined, 'x', 3, [], {}, { state: {} }, { state: 'outro' }]) assert.deepEqual(T.normalizeTransfer(raw), T.NO_TRANSFER)
  for (const raw of [{}, null, 'x', 7]) {
    const s = preview({ groups: raw, skipped: raw, file: {}, version: [], profile: {}, undo: 'sim', error: {} })
    assert.deepEqual(s, { ...T.NO_TRANSFER, state: 'preview', token: 't1' })
  }
  const s = preview({ groups: [null, 'x', {}, { id: {} }, { id: 'geral', label: {}, changes: {}, on: 'sim' }, group('geral'), { id: 'apps', label: 'Apps', changes: ['a', null, {}, 3, ' '], on: 1 }], skipped: [null, 'x', {}, { what: {} }, { what: 'Turbo', why: {} }] })
  assert.deepEqual(s.groups, [{ id: 'geral', label: 'geral', changes: [], on: false }, { id: 'apps', label: 'Apps', changes: ['a'], on: false }])
  assert.deepEqual(s.skipped, [{ what: 'Turbo', why: '' }])
})

test('settingsTransfer: prévia sem token não vale; token, blocos e perfil só existem na prévia', () => {
  for (const token of [null, '', {}, 5]) assert.equal(preview({ token }).state, 'idle')
  const done = T.normalizeTransfer(previewMessage({ state: 'done' }))
  assert.deepEqual([done.token, done.groups, done.profile], [null, [], null])
})

test('texto do arquivo: sem controle nem invisível, até 80, sem partir um emoji', () => {
  assert.equal(T.cleanTransferText('  Ca\u0007sa\u202e\u200b\n '), 'Casa')
  assert.equal(T.cleanTransferText('<b>oi</b>'), '<b>oi</b>', 'vai como texto puro')
  assert.equal(T.cleanTransferText('x'.repeat(80)), 'x'.repeat(80))
  assert.equal(T.cleanTransferText('x'.repeat(200)), 'x'.repeat(79) + '…')
  const emoji = T.cleanTransferText('😀'.repeat(200))
  assert.equal([...emoji].length, 80)
  assert.ok(!/\p{Cs}/u.test(emoji))
})

test('Modo Jogo e bloco sem mudança nunca vêm marcados, nem se o host disser que sim', () => {
  const v = opened({ groups: [group('geral'), group('modoJogo'), group('atalhos', [])] })
  assert.deepEqual(v.picked, ['geral'])
})

test('erros: todo código que o host manda tem texto próprio; o resto cai no geral', () => {
  const source = fs.readFileSync(new URL('../../../host/settings-transfer.ps1', import.meta.url), 'utf8')
  const codes = new Set([...source.matchAll(/Send-SettingsTransferError '(\w+)'/g), ...source.matchAll(/\$?r?\.?error = '(\w+)'/g)].map((m) => m[1]))
  assert.deepEqual([...codes].sort(), ['busy', 'empty', 'expired', 'format', 'read', 'size', 'undo', 'version', 'write'])
  const general = T.transferErrorText('')
  for (const code of codes) assert.notEqual(T.transferErrorText(code), general, code)
  for (const code of ['outro', 'toString', 'constructor']) assert.equal(T.transferErrorText(code), general)
  assert.equal(clean({ state: 'error', error: {} }).error, '')
  assert.equal(clean({ state: 'done', error: 'write' }).error, null)
})

test('os ids com regra própria existem no host', () => {
  const source = fs.readFileSync(new URL('../../../host/settings-transfer.ps1', import.meta.url), 'utf8')
  for (const id of ['aparencia', T.GAME_GROUP]) assert.ok(source.includes(`'${id}'`), id)
})

// ---------- respostas ----------

test('prévia nova abre a folha com as marcas do host; a mesma prévia de novo guarda as escolhas dele', () => {
  const first = opened()
  assert.equal(first.open, true)
  assert.deepEqual(first.picked, ['aparencia', 'geral'])
  const mine = { ...first, picked: ['geral', 'modoJogo'], turnOn: true }
  const again = T.receiveTransfer(mine, preview())
  assert.deepEqual(again.picked, ['geral', 'modoJogo'])
  assert.equal(again.turnOn, true)
  const other = T.receiveTransfer(mine, preview({ token: 't2' }))
  assert.deepEqual(other.picked, ['aparencia', 'geral'])
  assert.equal(other.turnOn, false)
  assert.equal(T.receiveTransfer({ ...first, open: false }, preview()).open, false, 'fechada, a mesma prévia não reabre')
})

test('prévia de que ele desistiu não volta com uma resposta atrasada', () => {
  const v = { ...T.NO_TRANSFER_VIEW, dropped: 't1' }
  assert.equal(T.receiveTransfer(v, preview()).transfer.state, 'idle')
  assert.equal(T.receiveTransfer(v, preview({ token: 't2' })).transfer.state, 'preview')
})

test('aplicar e voltar só destravam com o resultado deles; as caixas de arquivo, com qualquer resposta', () => {
  const applying = { ...opened(), job: 'apply' }
  assert.equal(T.receiveTransfer(applying, preview()), applying, 'a prévia pedida ao abrir a página chega no meio')
  assert.equal(T.receiveTransfer(applying, clean()), applying)
  for (const state of ['done', 'error']) assert.equal(T.receiveTransfer(applying, clean({ state, error: 'write' })).job, null)
  assert.equal(T.receiveTransfer(applying, preview({ token: 't2' })).job, null)
  const undoing = { ...T.NO_TRANSFER_VIEW, transfer: clean({ state: 'done', undo: true }), job: 'undo' }
  assert.equal(T.receiveTransfer(undoing, clean({ state: 'done', undo: true })), undoing)
  assert.equal(T.receiveTransfer(undoing, clean({ state: 'undone' })).transfer.state, 'undone')
  for (const job of ['export', 'pick']) assert.equal(T.receiveTransfer({ ...T.NO_TRANSFER_VIEW, job }, clean()).job, null, 'fechou a caixa sem escolher')
})

test('ocupado e "nada marcado" aparecem em cima da prévia, que continua valendo; os outros erros a derrubam', () => {
  const applying = { ...opened(), job: 'apply' }
  for (const error of ['busy', 'empty']) {
    const v = T.receiveTransfer(applying, clean({ state: 'error', error }))
    assert.deepEqual([v.transfer.state, v.transfer.error, v.job, v.picked], ['preview', error, null, applying.picked])
    assert.equal(T.receiveTransfer(v, preview()).transfer.error, null)
  }
  for (const error of ['expired', 'write']) assert.equal(T.receiveTransfer(applying, clean({ state: 'error', error })).transfer.state, 'error')
})

test('sair da página fecha a folha, menos com uma prévia ou um pedido sem resposta', () => {
  assert.equal(T.leaveTransfer(opened()).open, true)
  assert.equal(T.leaveTransfer({ ...T.NO_TRANSFER_VIEW, open: true, job: 'export' }).open, true)
  assert.equal(T.leaveTransfer({ ...T.NO_TRANSFER_VIEW, open: true, transfer: clean({ state: 'saved' }) }).open, false)
  assert.equal(T.leaveTransfer(T.NO_TRANSFER_VIEW), T.NO_TRANSFER_VIEW)
})

// ---------- aplicar ----------

test('aplicar: só os blocos marcados que mudam algo, na ordem do arquivo', () => {
  const v = opened()
  assert.deepEqual(T.applyRequest(v), { groups: ['aparencia', 'geral'], turnOn: false })
  assert.deepEqual(T.applyRequest({ ...v, picked: ['modoJogo', 'geral', 'atalhos', 'sumiu'] }), { groups: ['geral', 'modoJogo'], turnOn: false })
  assert.deepEqual(T.applyRequest({ ...v, picked: [] }), { groups: [], turnOn: false })
})

test('ligar o perfil: pede a Aparência marcada; com os perfis já iguais, vale sozinho e leva o bloco junto', () => {
  const v = { ...opened(), turnOn: true }
  assert.deepEqual(T.applyRequest(v), { groups: ['aparencia', 'geral'], turnOn: true })
  assert.deepEqual(T.applyRequest({ ...v, picked: ['geral'] }), { groups: ['geral'], turnOn: false })
  const equal = { ...opened({ groups: [group('aparencia', [], false)] }), turnOn: true }
  assert.deepEqual(equal.picked, [])
  assert.deepEqual(T.applyRequest(equal), { groups: ['aparencia'], turnOn: true })
  assert.equal(T.canTurnOn(opened({ profile: null })), false)
  assert.equal(T.canTurnOn(opened({ groups: [group('geral')] })), false)
})
