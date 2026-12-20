// Ajustes › Sobre: a linha de atualizar (pacote e clone), o commit, a pasta e a resposta imediata da página
// Rodar (em notch2/ui): node --test tools/testes/sobre-atualizar.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { isPackage, formatClock, packageUpdateRow, cloneUpdateRow, updateRow, commitLabel, folderLabel, optimisticAbout } = await import('../../src/lib/about-update.ts')
const { SETTING_IDS } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')

const SHA = 'abc1234def5678abc1234def5678abc1234def56'
const base = { version: '0.7.0', webview: '1.0', commit: null, builtAt: null, root: 'C:\\repo', dataDir: 'C:\\dados', updating: false }
const pack = (update, extra = {}) => ({ ...base, commit: SHA, root: 'C:\\Notch\\atual', install: { kind: 'package', dir: 'C:\\Notch', tag: 'v0.7.0' }, ...(update ? { update } : {}), ...extra })
const upd = (state, extra = {}) => ({ state, latest: null, checkedAt: null, error: null, ...extra })
const clone = (git, extra = {}) => ({ ...base, commit: SHA, branch: 'main', ...(git ? { git } : {}), ...extra })

test('isPackage: só com install.kind = package (host antigo e clone = clone)', () => {
  assert.equal(isPackage(null), false)
  assert.equal(isPackage(base), false)
  assert.equal(isPackage({ ...base, install: { kind: 'clone', dir: null, tag: null } }), false)
  assert.equal(isPackage(pack()), true)
})

test('formatClock: hora local de um ISO; lixo e vazio viram null', () => {
  assert.equal(formatClock('2026-12-20T17:02:11.000Z', 'America/Sao_Paulo'), '14:02')
  assert.equal(formatClock('2026-12-20T03:05:00.000Z', 'UTC'), '03:05')
  assert.equal(formatClock(null), null)
  assert.equal(formatClock('ontem'), null)
})

test('pacote: sem conferência ainda = "Procurar versão nova", que manda checkUpdate', () => {
  for (const about of [pack(), pack(upd('idle'))]) {
    const row = packageUpdateRow(about)
    assert.equal(row.label, 'Procurar versão nova')
    assert.equal(row.action, 'checkUpdate')
    assert.equal(row.disabled, false)
    assert.equal(row.busy, false)
  }
})

test('pacote: procurando = spinner e sem clique', () => {
  const row = packageUpdateRow(pack(upd('checking')))
  assert.equal(row.label, 'Procurando…')
  assert.equal(row.busy, true)
  assert.equal(row.disabled, true)
  assert.equal(row.action, null)
})

test('pacote: em dia mostra a hora da conferência e deixa conferir de novo', () => {
  const row = packageUpdateRow(pack(upd('current', { checkedAt: '2026-12-20T17:02:00.000Z' })), 'America/Sao_Paulo')
  assert.equal(row.label, 'Atualizado · conferido às 14:02')
  assert.equal(row.action, 'checkUpdate')
  assert.equal(row.tone, 'ok')
  assert.equal(packageUpdateRow(pack(upd('current'))).label, 'Atualizado') // sem hora gravada
})

test('pacote: versão nova = "Atualizar para X", que manda installUpdate', () => {
  const row = packageUpdateRow(pack(upd('available', { latest: '0.7.1' })))
  assert.equal(row.label, 'Atualizar para 0.7.1')
  assert.match(row.detail, /baixa do GitHub, confere e reabre/)
  assert.equal(row.action, 'installUpdate')
  assert.equal(row.tone, 'new')
  assert.equal(row.disabled, false)
  assert.equal(packageUpdateRow(pack(upd('available'))).label, 'Atualizar para a versão nova') // host sem o número
})

test('pacote: erro diz o motivo e clicar tenta de novo', () => {
  const row = packageUpdateRow(pack(upd('error', { error: 'Demorou demais' })))
  assert.equal(row.label, 'Não consegui falar com o GitHub')
  assert.equal(row.detail, 'tentar de novo · Demorou demais')
  assert.equal(row.action, 'checkUpdate')
  assert.equal(row.tone, 'error')
  assert.equal(packageUpdateRow(pack(upd('error'))).detail, 'tentar de novo')
})

test('pacote: atualizando trava a linha (a página mostra o aviso "Atualizando…")', () => {
  const row = packageUpdateRow(pack(upd('available', { latest: '0.7.1' }), { updating: true }))
  assert.equal(row.disabled, true)
  assert.equal(row.action, null)
  assert.equal(row.label, 'Atualizar para 0.7.1')
})

test('clone: repositório limpo e com upstream puxa (pullUpdate)', () => {
  const row = cloneUpdateRow(clone({ repo: true, clean: true, upstream: true }))
  assert.equal(row.label, 'Atualizar')
  assert.equal(row.action, 'pullUpdate')
  assert.match(row.detail, /Puxa do GitHub \(git pull\) e recompila/)
  assert.equal(row.disabled, false)
})

test('clone: mudanças locais ou sem upstream só recompilam (update) e avisam', () => {
  const sujo = cloneUpdateRow(clone({ repo: true, clean: false, upstream: true }))
  assert.equal(sujo.action, 'update')
  assert.equal(sujo.detail, 'Só recompila: há mudanças locais')
  assert.equal(sujo.tone, 'warn')
  const semUpstream = cloneUpdateRow(clone({ repo: true, clean: true, upstream: false }))
  assert.equal(semUpstream.action, 'update')
  assert.match(semUpstream.detail, /Só recompila: a branch não tem upstream/)
})

test('clone: conferindo o git ainda não deixa clicar', () => {
  for (const git of [{ repo: true, clean: null, upstream: null }, { repo: true, clean: true, upstream: null }, { repo: true, clean: null, upstream: true }]) {
    const row = cloneUpdateRow(clone(git))
    assert.equal(row.disabled, true)
    assert.equal(row.action, null)
    assert.match(row.detail, /Conferindo/)
  }
})

test('clone sem git (ou host sem o campo git, como o Linux): explica o pacote e não manda nada', () => {
  for (const about of [clone({ repo: false, clean: null, upstream: null }), clone(null), null]) {
    const row = cloneUpdateRow(about)
    assert.equal(row.disabled, true)
    assert.equal(row.action, null)
    assert.match(row.detail, /comando de instalação do pacote/)
  }
})

test('clone: atualizando trava o botão', () => {
  const row = cloneUpdateRow(clone({ repo: true, clean: true, upstream: true }, { updating: true }))
  assert.equal(row.disabled, true)
  assert.equal(row.action, null)
})

test('updateRow escolhe a linha certa; no pacote nunca manda update nem pullUpdate', () => {
  assert.equal(updateRow(pack(upd('idle'))).action, 'checkUpdate')
  assert.equal(updateRow(clone({ repo: true, clean: true, upstream: true })).action, 'pullUpdate')
  for (const state of ['idle', 'checking', 'available', 'current', 'error']) {
    const action = updateRow(pack(upd(state, { latest: '0.7.1' }))).action
    assert.ok(action !== 'update' && action !== 'pullUpdate', state)
  }
})

test('commitLabel: "abc1234 · v0.7.0" (a tag da release) no pacote, o branch no clone', () => {
  assert.equal(commitLabel(pack()), 'abc1234 · v0.7.0')
  assert.equal(commitLabel(pack(null, { install: { kind: 'package', dir: 'C:\\Notch', tag: null } })), 'abc1234')
  assert.equal(commitLabel(pack(null, { commit: null })), 'sem registro')
  assert.equal(commitLabel(clone(null)), 'abc1234 · main')
  assert.equal(commitLabel(clone(null, { branch: null })), 'abc1234')
  assert.equal(commitLabel(clone(null, { commit: null })), 'sem git')
  assert.equal(commitLabel(null), 'sem git')
})

test('folderLabel: a pasta da instalação no pacote, a do repositório no clone', () => {
  assert.equal(folderLabel(pack()), 'C:\\Notch')
  assert.equal(folderLabel(pack(null, { install: { kind: 'package', dir: null, tag: 'v0.7.0' } })), 'C:\\Notch\\atual')
  assert.equal(folderLabel(clone(null)), 'C:\\repo')
  assert.equal(folderLabel(null), '—')
})

test('optimisticAbout: atualizar liga "atualizando" e limpa o erro; procurar liga "procurando"', () => {
  const erro = { ...pack(upd('available', { latest: '0.7.1' })), updateError: 'falhou' }
  for (const action of ['update', 'pullUpdate', 'installUpdate']) {
    const r = optimisticAbout(erro, action)
    assert.equal(r.updating, true, action)
    assert.equal(r.updateError, null, action)
  }
  const checking = optimisticAbout(pack(upd('error', { error: 'x', latest: '0.7.1' })), 'checkUpdate')
  assert.equal(checking.update.state, 'checking')
  assert.equal(checking.update.error, null)
  assert.equal(checking.update.latest, '0.7.1')
  assert.equal(optimisticAbout(pack(), 'checkUpdate').update.state, 'checking') // host que ainda não mandou `update`
  assert.equal(optimisticAbout(erro, 'restart'), erro)
})

test('ids da busca: about.pull acabou, about.checkUpdate entrou e os dois de atualizar se apontam', () => {
  assert.ok(!SETTING_IDS.includes('about.pull'))
  assert.ok(SETTING_IDS.includes('about.update'))
  assert.ok(SETTING_IDS.includes('about.checkUpdate'))
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  assert.equal(byId['about.update'].fallback, 'about.checkUpdate')
  assert.equal(byId['about.checkUpdate'].fallback, 'about.update')
  for (const q of ['versao nova', 'atualizar', 'git pull']) {
    const ids = searchSettings(q).entries.map((e) => e.id)
    assert.ok(ids.includes('about.update') || ids.includes('about.checkUpdate'), q)
  }
})
