'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { notchPaths } = require('../paths')
const q = require('../queue')
const u = require('../usage')
const a = require('../agents')

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notch-l2-'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function session(paths, id) {
  fs.mkdirSync(paths.claude, { recursive: true })
  fs.writeFileSync(path.join(paths.claude, `${id}.json`), JSON.stringify({ id, estado: 'trabalhando', projeto: 'p', atualizado: new Date().toISOString() }))
}

// ---------- queue.js ----------
test('fila.json: itens válidos, add corta texto e recusa sessão inválida, sobe dentro da seção', () => {
  const dir = tmp()
  const file = path.join(dir, 'fila.json')
  fs.writeFileSync(file, '[{"id":"a","texto":"x","criado":"","sessao":""},{"id":"","texto":"sem id"},{"texto":"sem id 2"},"lixo"]')
  assert.deepEqual(q.readQueue(file), [{ id: 'a', texto: 'x', criado: '', sessao: '' }])
  fs.writeFileSync(file, '{ quebrado')
  assert.deepEqual(q.readQueue(file), [])
  let list = q.addEntry([], '  oi  ', '../etc')
  assert.equal(list[0].texto, 'oi')
  assert.equal(list[0].sessao, '')
  list = q.addEntry(list, 'y'.repeat(9000), 'sessao-1')
  assert.equal(list[1].texto.length, q.QUEUE_TEXT_MAX)
  assert.equal(q.addEntry(list, '   ', '').length, 2)
  for (let i = 0; i < 60; i++) list = q.addEntry(list, `t${i}`, '')
  assert.equal(list.length, q.QUEUE_MAX)
  const e = (id, sessao) => ({ id, texto: id, criado: '', sessao })
  assert.deepEqual(q.moveUp([e('1', 'A'), e('2', 'B'), e('3', 'A')], '3').map((x) => x.id), ['3', '2', '1'])
  assert.deepEqual(q.moveUp([e('1', 'A'), e('2', 'B')], '2').map((x) => x.id), ['1', '2'])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('próximo por sessão: o primeiro dela; "qualquer" só com uma sessão aberta', () => {
  const e = (id, sessao) => ({ id, texto: id, criado: '', sessao })
  const items = [e('1', ''), e('2', 'B'), e('3', 'A'), e('4', 'A')]
  assert.deepEqual([...q.wantedNext(items, ['A', 'B'])].map(([s, x]) => [s, x.id]), [['B', '2'], ['A', '3']])
  assert.deepEqual([...q.wantedNext(items, ['A'])].map(([s, x]) => [s, x.id]), [['A', '1'], ['B', '2']])
})

test('despacho: grava .proximo, consome .enviado (queueSent) e solta destino de sessão fechada', async () => {
  const data = tmp()
  const paths = notchPaths(data)
  session(paths, 'A')
  session(paths, 'B')
  const sent = []
  const queue = q.createQueue({ paths, send: (m) => sent.push(m), log: () => {}, enabled: () => true, autoSend: () => true, clipboard: { readText: () => 'colado', writeText: () => {} }, focus: async () => true, keyboardOff: () => {} })
  await queue.handle({ type: 'queueAdd', text: 'para A', session: 'A' })
  await queue.handle({ type: 'queueAdd', text: 'qualquer', session: '' })
  await queue.handle({ type: 'queueAdd', text: 'para B', session: 'B' })
  const nextA = JSON.parse(fs.readFileSync(path.join(paths.claude, 'A.proximo'), 'utf8'))
  assert.equal(nextA.texto, 'para A')
  assert.equal(nextA.sessao, 'A')
  assert.equal(JSON.parse(fs.readFileSync(path.join(paths.claude, 'B.proximo'), 'utf8')).texto, 'para B')
  assert.deepEqual(sent.at(-1).items.map((i) => i.text), ['para A', 'qualquer', 'para B'])

  // hook: Sim no notch -> .enviado
  fs.renameSync(path.join(paths.claude, 'A.proximo'), path.join(paths.claude, 'A.enviado'))
  queue.dispatch()
  assert.deepEqual(sent.find((m) => m.type === 'queueSent'), { type: 'queueSent', id: nextA.id, session: 'A', text: 'para A' })
  assert.equal(fs.existsSync(path.join(paths.claude, 'A.enviado')), false)
  assert.deepEqual(q.readQueue(queue.file).map((x) => x.texto), ['qualquer', 'para B'])
  // A não tem mais item próprio e há duas sessões: "qualquer" não vale para A
  assert.equal(fs.existsSync(path.join(paths.claude, 'A.proximo')), false)

  // B fechou: o item dela vira "qualquer"; com A sozinha, o primeiro "qualquer" vira o próximo de A
  fs.rmSync(path.join(paths.claude, 'B.json'))
  queue.dispatch()
  assert.deepEqual(q.readQueue(queue.file).map((x) => x.sessao), ['', ''])
  assert.equal(JSON.parse(fs.readFileSync(path.join(paths.claude, 'A.proximo'), 'utf8')).texto, 'qualquer')
  assert.equal(fs.existsSync(path.join(paths.claude, 'B.proximo')), false)

  // fila desligada / notch fechando: tira os .proximo
  queue.stop()
  assert.equal(fs.readdirSync(paths.claude).filter((n) => n.endsWith('.proximo')).length, 0)
  fs.rmSync(data, { recursive: true, force: true })
})

test('despacho: ajuste "oferecer a fila" desligado não grava .proximo; .perguntando velho é apagado', async () => {
  const data = tmp()
  const paths = notchPaths(data)
  session(paths, 'A')
  const queue = q.createQueue({ paths, send: () => {}, log: () => {}, enabled: () => true, autoSend: () => false, clipboard: { readText: () => '', writeText: () => {} }, focus: async () => true, keyboardOff: () => {} })
  await queue.handle({ type: 'queueAdd', text: 'x', session: 'A' })
  assert.equal(fs.existsSync(path.join(paths.claude, 'A.proximo')), false)
  const ask = path.join(paths.claude, 'A.perguntando')
  fs.writeFileSync(ask, '{}')
  const old = new Date(Date.now() - 200 * 1000)
  fs.utimesSync(ask, old, old)
  queue.dispatch()
  assert.equal(fs.existsSync(ask), false)
  fs.rmSync(data, { recursive: true, force: true })
})

test('queueUse: copia, tira da fila, desliga o teclado e foca o projeto; queuePaste usa a área de transferência', async () => {
  const data = tmp()
  const paths = notchPaths(data)
  const calls = []
  const queue = q.createQueue({
    paths, send: () => {}, log: () => {}, enabled: () => true, autoSend: () => true,
    clipboard: { readText: async () => 'do clipboard', writeText: (t) => calls.push(['copy', t]) },
    focus: async (p, o) => { calls.push(['focus', p, o]); return true }, keyboardOff: () => { calls.push(['kb']) },
  })
  await queue.handle({ type: 'queuePaste', session: '' })
  const [item] = q.readQueue(queue.file)
  assert.equal(item.texto, 'do clipboard')
  await queue.handle({ type: 'queueUse', id: item.id, project: 'note-setup', origin: 'painel' })
  assert.deepEqual(calls, [['copy', 'do clipboard'], ['kb'], ['focus', 'note-setup', 'painel']])
  assert.deepEqual(q.readQueue(queue.file), [])
  await queue.handle({ type: 'queueTarget', id: 'x', session: '../../etc' }) // recusado sem erro
  fs.rmSync(data, { recursive: true, force: true })
})

// ---------- usage.js ----------
const CACHE = {
  accountUuid: 'AAA', fetchedAtMs: Date.parse('2026-12-07T15:00:00Z'),
  utilization: { five_hour: { utilization: 41, utilization_precise: 41.26, resets_at: '2026-12-07T18:00:00Z' }, seven_day: { utilization: 12, resets_at: 1765400000 }, extra_usage: { is_enabled: false } },
}

test('~/.claude.json: varre o texto e pega só cachedUsageUtilization e oauthAccount de menor profundidade', () => {
  const text = JSON.stringify({ projects: { 'c:/x': { cachedUsageUtilization: { fake: true } }, 'C:/x': {} }, oauthAccount: { accountUuid: 'aaa', emailAddress: 'nao@lido' }, cachedUsageUtilization: CACHE, s: 'texto com "aspas" e { chaves' })
  const scan = u.scanClaudeJson(text)
  assert.equal(scan.complete, true)
  assert.deepEqual(JSON.parse(scan.cache), CACHE)
  assert.equal(JSON.parse(scan.account).accountUuid, 'aaa')
  assert.equal(u.scanClaudeJson(text.slice(0, text.length - 3)).complete, false)
})

test('cache -> fonte "claude" via cache; conta diferente descarta; mais novo vence', () => {
  const r = u.buildFromCache(JSON.stringify(CACHE), JSON.stringify({ accountUuid: 'aaa' }))
  assert.deepEqual(r, {
    versao: 1, fonte: 'claude', nome: 'Claude', atualizado: '2026-12-07T15:00:00.000Z', via: 'cache',
    janelas: [
      { id: '5h', rotulo: '5 h', uso: 41.3, volta: '2026-12-07T18:00:00.000Z' },
      { id: 'semana', rotulo: 'Semana', uso: 12, volta: new Date(1765400000 * 1000).toISOString() },
    ],
  })
  assert.equal(u.buildFromCache(JSON.stringify(CACHE), JSON.stringify({ accountUuid: 'outra' })), null)
  assert.equal(u.buildFromCache(JSON.stringify({ ...CACHE, fetchedAtMs: 0 }), null), null)
  const file = { atualizado: '2026-12-07T14:00:00Z', x: 'linha' }
  assert.equal(u.mergeClaude(file, r), r)
  assert.equal(u.mergeClaude({ ...file, atualizado: '2026-12-07T16:00:00Z' }, r).x, 'linha')
  assert.equal(u.mergeClaude(null, null), null)
})

test('pasta uso/: valida nome, versão e fonte; status line: ours, chained, other, none, error', () => {
  const dir = tmp()
  const w = (name, obj) => fs.writeFileSync(path.join(dir, name), typeof obj === 'string' ? obj : JSON.stringify(obj))
  w('claude.json', { versao: 1, fonte: 'claude', nome: 'Claude', atualizado: 'x', janelas: [] })
  w('codex.json', { versao: 1, fonte: 'codex', nome: 'Codex', atualizado: 'x', janelas: [] })
  w('outra.json', { versao: 1, fonte: 'diferente', janelas: [] })
  w('Maiuscula.json', { versao: 1, fonte: 'Maiuscula', janelas: [] })
  w('v2.json', { versao: 2, fonte: 'v2', janelas: [] })
  w('lixo.json', '{')
  const r = u.readUsageFolder(dir)
  assert.equal(r.claude.fonte, 'claude')
  assert.deepEqual(r.sources.map((s) => s.fonte), ['codex'])

  const settings = path.join(dir, 'settings.json')
  assert.equal(u.statusLineState(settings, true).state, 'none')
  assert.deepEqual(u.statusLineState(settings, false), { type: 'usageStatus', state: 'error', detail: 'Node.js não encontrado' })
  fs.writeFileSync(settings, JSON.stringify({ statusLine: { command: 'node /home/x/note-setup/notch/claude/statusline.js' } }))
  assert.equal(u.statusLineState(settings, true).state, 'ours')
  fs.writeFileSync(settings, JSON.stringify({ statusLine: { command: 'node /home/x/note-setup/notch/claude/statusline.js --encadear' } }))
  assert.equal(u.statusLineState(settings, true).state, 'chained')
  fs.writeFileSync(settings, JSON.stringify({ statusLine: { command: 'starship' } }))
  assert.deepEqual(u.statusLineState(settings, true), { type: 'usageStatus', state: 'other', detail: 'starship' })
  fs.writeFileSync(settings, '{ inválido')
  assert.equal(u.statusLineState(settings, true).state, 'error')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('uso no host: manda a pasta + o cache e reage quando o ~/.claude.json muda', async () => {
  const data = tmp()
  const paths = notchPaths(data)
  const home = tmp()
  const claudeJson = path.join(home, '.claude.json')
  fs.writeFileSync(claudeJson, JSON.stringify({ cachedUsageUtilization: CACHE }))
  const sent = []
  const usage = u.createUsage({ paths, send: (m) => sent.push(m), log: () => {}, nodeExe: () => '/usr/bin/node', claudeJson, claudeSettings: path.join(home, 'settings.json'), root: data })
  usage.start()
  const first = sent.find((m) => m.type === 'usage')
  assert.equal(first.sources[0].via, 'cache')
  assert.equal(first.sources[0].janelas[0].uso, 41.3)
  assert.deepEqual(sent.find((m) => m.type === 'usageStatus'), { type: 'usageStatus', state: 'none', detail: null })
  fs.writeFileSync(claudeJson, JSON.stringify({ cachedUsageUtilization: { ...CACHE, fetchedAtMs: CACHE.fetchedAtMs + 60000, utilization: { five_hour: { utilization: 55 } } } }))
  await wait(1500)
  assert.equal(sent.filter((m) => m.type === 'usage').at(-1).sources[0].janelas[0].uso, 55)
  usage.stop()
  fs.rmSync(data, { recursive: true, force: true })
  fs.rmSync(home, { recursive: true, force: true })
})

// ---------- agents.js ----------
test('agentes: por sessão, ignora JSON inválido e pasta com nome estranho; sessao.json vira info', () => {
  const dir = tmp()
  const s1 = path.join(dir, 'sessao-1')
  fs.mkdirSync(s1)
  fs.writeFileSync(path.join(s1, 'ag1.json'), JSON.stringify({ versao: 1, id: 'ag1', estado: 'rodando' }))
  fs.writeFileSync(path.join(s1, 'ag2.json'), '{ quebrado')
  fs.writeFileSync(path.join(s1, 'sessao.json'), JSON.stringify({ versao: 1, sessao: 'sessao-1', nome: 'X' }))
  fs.writeFileSync(path.join(s1, 'lancar-1.pend'), '')
  fs.mkdirSync(path.join(dir, 'nome estranho'))
  fs.writeFileSync(path.join(dir, 'nome estranho', 'a.json'), '{}')
  fs.mkdirSync(path.join(dir, 'so-info'))
  fs.writeFileSync(path.join(dir, 'so-info', 'sessao.json'), '{}')
  const cache = new Map()
  const r = a.readAgents(dir, cache)
  assert.deepEqual(r.sessions, [{ id: 'sessao-1', info: { versao: 1, sessao: 'sessao-1', nome: 'X' }, agents: [{ versao: 1, id: 'ag1', estado: 'rodando' }] }])
  assert.equal(a.readAgents(dir, cache).signature, r.signature)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('agentes: limpeza apaga agente velho, temporário velho e pasta parada', () => {
  const dir = tmp()
  const s = path.join(dir, 'sess')
  fs.mkdirSync(s)
  const now = Date.now()
  const old = new Date(now - 7 * 3600 * 1000)
  fs.writeFileSync(path.join(s, 'velho.json'), '{}')
  fs.utimesSync(path.join(s, 'velho.json'), old, old)
  fs.writeFileSync(path.join(s, 'x.pend'), '')
  fs.utimesSync(path.join(s, 'x.pend'), old, old)
  fs.writeFileSync(path.join(s, 'novo.json'), '{}')
  a.cleanFolder(dir, now)
  assert.deepEqual(fs.readdirSync(s), ['novo.json'])
  const p = path.join(dir, 'parada')
  fs.mkdirSync(p)
  fs.writeFileSync(path.join(p, 'sessao.json'), '{}')
  fs.utimesSync(path.join(p, 'sessao.json'), old, old)
  a.cleanFolder(dir, now)
  assert.equal(fs.existsSync(p), false)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('agentes no host: avisa quando um agente muda (fs.watch recursivo)', async () => {
  const data = tmp()
  const paths = notchPaths(data)
  const sent = []
  const agents = a.createAgents({ paths, send: (m) => sent.push(m), log: () => {} })
  agents.start()
  assert.deepEqual(sent.at(-1), { type: 'agents', sessions: [] })
  const s = path.join(data, 'agentes', 'sess-9')
  fs.mkdirSync(s, { recursive: true })
  fs.writeFileSync(path.join(s, 'ag.json'), JSON.stringify({ versao: 1, id: 'ag', estado: 'pronto' }))
  await wait(900)
  agents.update() // garante a leitura mesmo onde o fs.watch recursivo demora
  assert.equal(sent.at(-1).sessions[0].id, 'sess-9')
  agents.stop()
  fs.rmSync(data, { recursive: true, force: true })
})
