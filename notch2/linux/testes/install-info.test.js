'use strict'
// install-info.js: pacote ou clone, a linha do --so-verificar e as ações do Sobre (conferir e instalar versão nova).
// Nenhum processo de verdade: o spawn é falso e as pastas são temporárias.
const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { readInstall, parseCheck, installLine, installDir, createUpdater } = require('../install-info')

function pasta() { return fs.mkdtempSync(path.join(os.tmpdir(), 'notch-info-')) }

function pacoteEm(raiz, extra = {}) {
  fs.mkdirSync(raiz, { recursive: true })
  fs.writeFileSync(path.join(raiz, 'pacote.json'), JSON.stringify({ formato: 1, plataforma: 'linux', versao: '0.7.0', tag: 'v0.7.0', commit: 'abc123', ...extra }, null, 2))
}

// ---------- readInstall ----------

test('readInstall: pasta com pacote.json é pacote; tag, commit e versão vêm dele; dir = pai da ligação "atual"', () => {
  const base = pasta()
  const atual = path.join(base, 'gustavo-notch', 'atual')
  pacoteEm(atual)
  const i = readInstall(atual)
  assert.deepEqual(i, { kind: 'package', dir: path.join(base, 'gustavo-notch'), tag: 'v0.7.0', commit: 'abc123', version: '0.7.0' })
  fs.rmSync(base, { recursive: true, force: true })
})

test('readInstall: pasta da versão (versoes/<v>) também acha a pasta da instalação', () => {
  const base = pasta()
  const v = path.join(base, 'gustavo-notch', 'versoes', '0.7.0')
  pacoteEm(v)
  assert.equal(readInstall(v).dir, path.join(base, 'gustavo-notch'))
  assert.equal(installDir('/x/y'), path.resolve('/x/y'))
  fs.rmSync(base, { recursive: true, force: true })
})

test('readInstall: sem pacote.json é clone (sem pasta, tag nem commit)', () => {
  const base = pasta()
  assert.deepEqual(readInstall(base), { kind: 'clone', dir: null, tag: null, commit: null, version: null })
  fs.rmSync(base, { recursive: true, force: true })
})

test('readInstall: pacote.json quebrado continua sendo pacote, sem tag', () => {
  const base = pasta()
  const atual = path.join(base, 'atual')
  fs.mkdirSync(atual)
  fs.writeFileSync(path.join(atual, 'pacote.json'), '{ isto não é json')
  const i = readInstall(atual)
  assert.equal(i.kind, 'package')
  assert.equal(i.tag, null)
  assert.equal(i.commit, null)
  fs.rmSync(base, { recursive: true, force: true })
})

test('installLine: pacote e clone', () => {
  assert.equal(installLine({ kind: 'package', dir: '/home/x/.local/share/gustavo-notch', tag: 'v0.7.0', commit: null, version: '0.7.0' }, '/ignorado'), 'Instalação: pacote v0.7.0 em /home/x/.local/share/gustavo-notch')
  assert.equal(installLine({ kind: 'package', dir: '/p', tag: null, commit: null, version: '0.7.0' }, '/a'), 'Instalação: pacote v0.7.0 em /p')
  assert.equal(installLine({ kind: 'clone', dir: null, tag: null, commit: null, version: null }, '/home/x/note-setup'), 'Instalação: clone em /home/x/note-setup')
})

// ---------- parseCheck ----------

test('parseCheck: lê a última linha JSON, ignorando o que vem antes', () => {
  const r = parseCheck('algum aviso\n{"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}\n')
  assert.deepEqual(r, { current: '0.7.0', latest: '0.7.1', tag: 'v0.7.1', hasNew: true, error: null })
})

test('parseCheck: sem versão nova, e com erro', () => {
  assert.deepEqual(parseCheck('{"atual":"0.7.0","nova":"0.7.0","tag":"v0.7.0","temNova":false,"erro":null}'), { current: '0.7.0', latest: '0.7.0', tag: 'v0.7.0', hasNew: false, error: null })
  assert.deepEqual(parseCheck('{"atual":null,"nova":null,"tag":null,"temNova":false,"erro":"Não consegui falar com o GitHub"}'), { current: null, latest: null, tag: null, hasNew: false, error: 'Não consegui falar com o GitHub' })
})

test('parseCheck: lixo, vazio e JSON sem temNova viram null', () => {
  assert.equal(parseCheck(''), null)
  assert.equal(parseCheck('texto solto'), null)
  assert.equal(parseCheck('{"atual":"1"}'), null)
  assert.equal(parseCheck('[1,2]'), null)
  assert.equal(parseCheck(undefined), null)
})

// ---------- createUpdater ----------

/** Spawn falso: guarda as chamadas e devolve um filho que o teste controla */
function fakeSpawn() {
  const calls = []
  const spawnImpl = (cmd, args, options) => {
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.killed = false
    child.kill = () => { child.killed = true }
    child.unref = () => { child.unrefed = true }
    calls.push({ cmd, args, options, child })
    return child
  }
  return { calls, spawnImpl }
}

function montar(extra = {}) {
  const dados = pasta()
  const raiz = path.join(pasta(), 'gustavo-notch', 'atual')
  pacoteEm(raiz)
  const { calls, spawnImpl } = fakeSpawn()
  const mudancas = []
  const logs = []
  let agora = Date.parse('2026-12-20T12:00:00Z')
  const updater = createUpdater({
    install: readInstall(raiz), appDir: raiz, dataDir: dados, log: (m) => logs.push(m), onChange: () => mudancas.push(updater.fields().update.state),
    spawnImpl, now: () => agora, env: { PATH: '/usr/bin', ELECTRON_RUN_AS_NODE: '1', NOTCH_SEM_ABRIR: '1' }, ...extra,
  })
  return { updater, calls, mudancas, logs, raiz, dados, avancar: (ms) => { agora += ms }, limpar: () => { fs.rmSync(dados, { recursive: true, force: true }); fs.rmSync(path.dirname(path.dirname(raiz)), { recursive: true, force: true }) } }
}

const NOVA = '{"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}\n'

test('check: roda "sh instalar-linux.sh --so-verificar" com a pasta da instalação e acha versão nova', () => {
  const m = montar()
  m.updater.check()
  assert.equal(m.calls.length, 1)
  const c = m.calls[0]
  assert.equal(c.cmd, 'sh')
  assert.deepEqual(c.args, [path.join(m.raiz, 'notch2', 'linux', 'instalar-linux.sh'), '--so-verificar'])
  assert.equal(c.options.env.NOTCH_INSTALL_DIR, path.dirname(m.raiz))
  assert.equal(c.options.env.ELECTRON_RUN_AS_NODE, undefined)
  assert.equal(c.options.env.NOTCH_SEM_ABRIR, undefined)
  assert.equal(m.updater.fields().update.state, 'checking')
  c.child.stdout.emit('data', Buffer.from(NOVA))
  c.child.emit('close', 0)
  const u = m.updater.fields().update
  assert.equal(u.state, 'available')
  assert.equal(u.latest, '0.7.1')
  assert.equal(u.error, null)
  assert.equal(u.checkedAt, '2026-12-20T12:00:00.000Z')
  assert.deepEqual(m.mudancas, ['checking', 'available'])
  m.limpar()
})

test('check: versão igual vira "current"; erro do verificador, saída estranha e falha do spawn viram "error"', () => {
  const m = montar()
  m.updater.check()
  m.calls[0].child.stdout.emit('data', '{"atual":"0.7.0","nova":"0.7.0","tag":"v0.7.0","temNova":false,"erro":null}\n')
  m.calls[0].child.emit('close', 0)
  assert.equal(m.updater.fields().update.state, 'current')

  m.updater.check()
  m.calls[1].child.stdout.emit('data', '{"atual":"0.7.0","nova":null,"tag":null,"temNova":false,"erro":"Não consegui falar com o GitHub"}\n')
  m.calls[1].child.emit('close', 0)
  assert.equal(m.updater.fields().update.state, 'error')
  assert.equal(m.updater.fields().update.error, 'Não consegui falar com o GitHub')

  m.updater.check()
  m.calls[2].child.emit('close', 1)
  assert.equal(m.updater.fields().update.error, 'Resposta inesperada do verificador')

  m.updater.check()
  m.calls[3].child.emit('error', new Error('ENOENT'))
  assert.equal(m.updater.fields().update.state, 'error')
  m.limpar()
})

test('check: passou do tempo mata o verificador e vira erro (uma vez só)', async () => {
  const m = montar({ timeoutMs: 20 })
  m.updater.check()
  await new Promise((r) => setTimeout(r, 80))
  assert.equal(m.calls[0].child.killed, true)
  assert.equal(m.updater.fields().update.state, 'error')
  assert.match(m.updater.fields().update.error, /Demorou demais/)
  // a resposta que chegar depois não muda mais nada
  m.calls[0].child.stdout.emit('data', NOVA)
  m.calls[0].child.emit('close', 0)
  assert.equal(m.updater.fields().update.state, 'error')
  m.limpar()
})

test('check: não roda duas conferências ao mesmo tempo', () => {
  const m = montar()
  m.updater.check()
  m.updater.check()
  assert.equal(m.calls.length, 1)
  m.limpar()
})

test('autoCheck: confere na primeira vez e só de novo depois de 6 h', () => {
  const m = montar()
  m.updater.autoCheck()
  assert.equal(m.calls.length, 1)
  m.calls[0].child.stdout.emit('data', NOVA)
  m.calls[0].child.emit('close', 0)
  m.avancar(5 * 3600 * 1000)
  m.updater.autoCheck()
  assert.equal(m.calls.length, 1)
  m.avancar(2 * 3600 * 1000)
  m.updater.autoCheck()
  assert.equal(m.calls.length, 2)
  m.limpar()
})

test('clone: conferir e instalar são ignorados, e o about diz clone', () => {
  const dados = pasta()
  const { calls, spawnImpl } = fakeSpawn()
  const updater = createUpdater({ install: readInstall(dados), appDir: dados, dataDir: dados, log: () => {}, onChange: () => {}, spawnImpl })
  updater.check(); updater.autoCheck(); updater.installUpdate()
  assert.equal(calls.length, 0)
  const f = updater.fields()
  assert.deepEqual(f.install, { kind: 'clone', dir: null, tag: null })
  assert.equal(f.commit, null)
  assert.equal(f.updating, false)
  assert.deepEqual(f.update, { state: 'idle', latest: null, checkedAt: null, error: null })
  fs.rmSync(dados, { recursive: true, force: true })
})

test('installUpdate: só com versão nova achada; roda o instalador solto, com a saída em atualizar.log', () => {
  const m = montar()
  m.updater.installUpdate()
  assert.equal(m.calls.length, 0, 'sem conferência antes, nada a instalar')
  m.updater.check()
  m.calls[0].child.stdout.emit('data', NOVA)
  m.calls[0].child.emit('close', 0)
  m.updater.installUpdate()
  assert.equal(m.calls.length, 2)
  const c = m.calls[1]
  assert.equal(c.cmd, 'sh')
  assert.deepEqual(c.args, [path.join(m.raiz, 'notch2', 'linux', 'instalar-linux.sh')])
  assert.equal(c.options.detached, true)
  assert.equal(c.options.env.NOTCH_INSTALL_DIR, path.dirname(m.raiz))
  assert.equal(c.options.stdio[0], 'ignore')
  assert.equal(typeof c.options.stdio[1], 'number')
  assert.equal(c.options.stdio[1], c.options.stdio[2])
  assert.equal(c.child.unrefed, true)
  assert.ok(fs.existsSync(path.join(m.dados, 'atualizar.log')))
  const f = m.updater.fields()
  assert.equal(f.updating, true)
  assert.equal(f.updateError, null)
  // segundo clique enquanto instala não faz nada, e conferir também não
  m.updater.installUpdate(); m.updater.check()
  assert.equal(m.calls.length, 2)
  m.limpar()
})

test('installUpdate: instalador que falha devolve o motivo (última linha do atualizar.log)', () => {
  const m = montar()
  m.updater.check()
  m.calls[0].child.stdout.emit('data', NOVA)
  m.calls[0].child.emit('close', 0)
  m.updater.installUpdate()
  fs.writeFileSync(path.join(m.dados, 'atualizar.log'), '== Baixando o pacote v0.7.1\nErro: o sha256 do pacote não confere\n')
  m.calls[1].child.emit('exit', 1)
  const f = m.updater.fields()
  assert.equal(f.updating, false)
  assert.equal(f.updateError, 'Erro: o sha256 do pacote não confere')
  assert.equal(f.update.state, 'available', 'a versão nova continua disponível para tentar de novo')
  // tentar de novo limpa o erro
  m.updater.installUpdate()
  assert.equal(m.updater.fields().updateError, null)
  assert.equal(m.updater.fields().updating, true)
  m.limpar()
})

test('installUpdate: código 0 com o notch ainda vivo confere a versão de novo', () => {
  const m = montar()
  m.updater.check()
  m.calls[0].child.stdout.emit('data', NOVA)
  m.calls[0].child.emit('close', 0)
  m.updater.installUpdate()
  m.calls[1].child.emit('exit', 0)
  assert.equal(m.updater.fields().updating, false)
  assert.equal(m.calls.length, 3)
  assert.deepEqual(m.calls[2].args.slice(-1), ['--so-verificar'])
  m.limpar()
})
