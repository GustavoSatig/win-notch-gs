'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createClaude, readJsonFolder } = require('../claude')
const { notchPaths } = require('../paths')

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-linux-claude-'))
  const paths = notchPaths(dir)
  fs.mkdirSync(paths.requests, { recursive: true })
  fs.mkdirSync(paths.answers, { recursive: true })
  /** @type {any[]} */
  const sent = []
  const logs = []
  const claude = createClaude({ paths, send: (m) => sent.push(m), log: (m) => logs.push(m) })
  const write = (file, obj) => fs.writeFileSync(file, typeof obj === 'string' ? obj : JSON.stringify(obj))
  return { dir, paths, sent, logs, claude, write, done: () => { claude.stop(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
const old = (file, hoursAgo) => { const t = new Date(Date.now() - hoursAgo * 3600 * 1000); fs.utimesSync(file, t, t) }

test('pasta de dados segue NOTCH_DATA_DIR (testes nunca tocam na pasta real)', () => {
  const p = notchPaths('/tmp/x')
  assert.equal(p.claude, path.join('/tmp/x', 'claude'))
  assert.equal(p.heartbeat, path.join('/tmp/x', 'notch2.vivo'))
  assert.equal(p.log, path.join('/tmp/x', 'notch-linux.log'))
})

test('manda sessões, pedidos e limite; ignora JSON inválido e arquivo sem id', () => {
  const t = setup()
  try {
    t.write(path.join(t.paths.claude, 'a.json'), { id: 'a', estado: 'pronto', projeto: 'p' })
    t.write(path.join(t.paths.claude, 'b.json'), '{ incompleto')
    t.write(path.join(t.paths.claude, 'c.json'), { semid: true })
    t.write(path.join(t.paths.claude, 'd.passo'), '')
    t.write(path.join(t.paths.requests, 'r1.json'), { id: 'r1', sessao: 'a' })
    t.write(t.paths.limit, { desde: '2026-01-01T00:00:00Z', volta: null })
    t.claude.refresh(true)
    assert.equal(t.sent.length, 1)
    const m = t.sent[0]
    assert.equal(m.type, 'claude')
    assert.deepEqual(m.sessions.map((s) => s.id), ['a'])
    assert.deepEqual(m.requests.map((r) => r.id), ['r1'])
    assert.equal(m.limit.desde, '2026-01-01T00:00:00Z')
  } finally { t.done() }
})

test('só manda de novo quando algo mudou (nome ou horário de gravação)', () => {
  const t = setup()
  try {
    const f = path.join(t.paths.claude, 'a.json')
    t.write(f, { id: 'a' })
    t.claude.refresh()
    t.claude.refresh()
    assert.equal(t.sent.length, 1)
    t.write(f, { id: 'a', estado: 'trabalhando' })
    fs.utimesSync(f, new Date(Date.now() + 5000), new Date(Date.now() + 5000))
    t.claude.refresh()
    assert.equal(t.sent.length, 2)
    assert.equal(t.sent[1].sessions[0].estado, 'trabalhando')
    t.claude.refresh(true) // force manda mesmo sem mudança
    assert.equal(t.sent.length, 3)
  } finally { t.done() }
})

test('apaga sessão com mais de 6 h e pedido com mais de 15 min', () => {
  const t = setup()
  try {
    const s1 = path.join(t.paths.claude, 'velha.json'), s2 = path.join(t.paths.claude, 'nova.json')
    const r1 = path.join(t.paths.requests, 'velho.json'), r2 = path.join(t.paths.requests, 'novo.json')
    t.write(s1, { id: 'velha' }); t.write(s2, { id: 'nova' }); t.write(r1, { id: 'velho' }); t.write(r2, { id: 'novo' })
    old(s1, 6.1); old(s2, 5.9); old(r1, 16 / 60); old(r2, 14 / 60)
    t.claude.refresh(true)
    assert.deepEqual(t.sent[0].sessions.map((s) => s.id), ['nova'])
    assert.deepEqual(t.sent[0].requests.map((r) => r.id), ['novo'])
    assert.equal(fs.existsSync(s1), false)
    assert.equal(fs.existsSync(r1), false)
    assert.equal(fs.existsSync(s2), true)
  } finally { t.done() }
})

test('resposta: grava atômica no formato que o hook lê', () => {
  const t = setup()
  try {
    assert.equal(t.claude.answer('abc-123_x', 'permitir'), true)
    const file = path.join(t.paths.answers, 'abc-123_x.json')
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { decisao: 'permitir' })
    assert.equal(t.claude.answer('q1', 'responder', { 'Qual cor?': 'Verde', ruim: 3 }), true)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.paths.answers, 'q1.json'), 'utf8')), { decisao: 'responder', respostas: { 'Qual cor?': 'Verde' } })
    assert.deepEqual(fs.readdirSync(t.paths.answers).filter((n) => !n.endsWith('.json')), []) // sem .tmp sobrando
  } finally { t.done() }
})

test('resposta: id inválido, decisão desconhecida e responder sem escolhas são recusados', () => {
  const t = setup()
  try {
    for (const id of ['../fora', 'a/b', 'a b', '', 'a.json', 5, null, undefined, '..\\x']) assert.equal(t.claude.answer(id, 'permitir'), false, String(id))
    for (const d of ['talvez', '', 'PERMITIR', undefined, 7]) assert.equal(t.claude.answer('ok', d), false, String(d))
    assert.equal(t.claude.answer('ok', 'responder'), false)
    assert.equal(t.claude.answer('ok', 'responder', {}), false)
    assert.equal(t.claude.answer('ok', 'responder', { a: 1 }), false)
    assert.deepEqual(fs.readdirSync(t.paths.answers), [])
  } finally { t.done() }
})

test('batimento: grava a data ISO, para ao desligar o módulo e some ao parar', () => {
  const t = setup()
  try {
    t.claude.beat()
    assert.match(fs.readFileSync(t.paths.heartbeat, 'utf8'), /^\d{4}-\d{2}-\d{2}T/)
    t.claude.setEnabled(false)
    assert.equal(fs.existsSync(t.paths.heartbeat), false)
    t.claude.beat() // desligado: não grava
    assert.equal(fs.existsSync(t.paths.heartbeat), false)
    t.claude.setEnabled(true)
    assert.equal(fs.existsSync(t.paths.heartbeat), true)
    t.claude.stop()
    assert.equal(fs.existsSync(t.paths.heartbeat), false)
  } finally { t.done() }
})

test('start observa a pasta: arquivo novo vira mensagem sem ninguém chamar refresh', async () => {
  const t = setup()
  try {
    t.claude.start()
    t.write(path.join(t.paths.claude, 'nova.json'), { id: 'nova', estado: 'trabalhando' })
    for (let i = 0; i < 40 && !t.sent.length; i++) await new Promise((r) => setTimeout(r, 50))
    assert.ok(t.sent.length >= 1, 'nenhuma mensagem em 2 s')
    assert.deepEqual(t.sent[t.sent.length - 1].sessions.map((s) => s.id), ['nova'])
  } finally { t.done() }
})

test('readJsonFolder: pasta que não existe devolve lista vazia', () => {
  assert.deepEqual(readJsonFolder(path.join(os.tmpdir(), 'nao-existe-notch-linux'), 1000, Date.now()), [])
})

test('resposta: motivo ao negar e texto livre (CC1) gravam no formato que o hook lê', () => {
  const t = setup()
  try {
    const read = (id) => JSON.parse(fs.readFileSync(path.join(t.paths.answers, `${id}.json`), 'utf8'))
    assert.equal(t.claude.answer('n1', 'negar', undefined, 'agora não,\ncom ç'), true)
    assert.deepEqual(read('n1'), { decisao: 'negar', mensagem: 'agora não,\ncom ç' })
    assert.equal(t.claude.answer('n2', 'negar', undefined, undefined), true)
    assert.deepEqual(read('n2'), { decisao: 'negar' })
    assert.equal(t.claude.answer('n3', 'negar', undefined, 'x'.repeat(2000)), true)
    // um item só em `free` continua lista (o hook exige lista)
    assert.equal(t.claude.answer('f1', 'responder', { 'Qual cor?': 'ROXO\nsim', 'Extras?': 'X' }, undefined, ['Qual cor?']), true)
    assert.deepEqual(read('f1'), { decisao: 'responder', respostas: { 'Qual cor?': 'ROXO\nsim', 'Extras?': 'X' }, livres: ['Qual cor?'] })
    assert.equal(t.claude.answer('f2', 'responder', { A: 'a', B: 'b' }, undefined, []), true)
    assert.deepEqual(read('f2'), { decisao: 'responder', respostas: { A: 'a', B: 'b' } }, 'lista vazia não vira livres')
  } finally { t.done() }
})

test('resposta: motivo fora do negar, texto vazio ou grande, tipo errado e free sem pergunta são recusados e nada vai para o log', () => {
  const t = setup()
  try {
    const segredo = 'SEGREDO-DIGITADO'
    for (const m of ['', '   ', 'x'.repeat(2001), 5, true, ['a'], { a: 1 }]) assert.equal(t.claude.answer('r1', 'negar', undefined, m), false, JSON.stringify(m).slice(0, 20))
    for (const d of ['permitir', 'terminal']) assert.equal(t.claude.answer('r2', d, undefined, segredo), false, d)
    assert.equal(t.claude.answer('r3', 'responder', { A: 'a' }, segredo), false, 'motivo no responder')
    const ruins = [['Nao existe'], ['A', 'A'], [7], [null], 'A', ['A', 'B', 'C', 'D', 'E']]
    for (const free of ruins) assert.equal(t.claude.answer('r4', 'responder', { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, undefined, free), false, JSON.stringify(free))
    assert.equal(t.claude.answer('r5', 'responder', { A: '   ' }, undefined, ['A']), false)
    assert.equal(t.claude.answer('r6', 'responder', { A: 'y'.repeat(2001) }, undefined, ['A']), false)
    assert.equal(t.claude.answer('r7', 'permitir', undefined, undefined, ['A']), false, 'free fora do responder')
    assert.equal(t.claude.answer('r8', 'negar', undefined, segredo.repeat(300)), false)
    assert.deepEqual(fs.readdirSync(t.paths.answers), [])
    assert.ok(!t.logs.join('\n').includes(segredo), 'o texto digitado nunca vai para o log')
  } finally { t.done() }
})

test('resposta: "Sempre" (always) só vale como true literal e só com permitir; a regra nunca passa por aqui', () => {
  const t = setup()
  try {
    const read = (id) => JSON.parse(fs.readFileSync(path.join(t.paths.answers, `${id}.json`), 'utf8'))
    assert.equal(t.claude.answer('s1', 'permitir', undefined, undefined, undefined, true), true)
    assert.deepEqual(read('s1'), { decisao: 'permitir', sempre: true })
    assert.equal(t.claude.answer('s2', 'permitir', undefined, undefined, undefined, undefined), true)
    assert.deepEqual(read('s2'), { decisao: 'permitir' }, 'sem always não há a chave sempre')
    assert.equal(t.claude.answer('s3', 'permitir', undefined, undefined, undefined, null), true)
    assert.deepEqual(read('s3'), { decisao: 'permitir' })
    for (const ruim of [false, 'true', 1, 'sim', [true], { a: 1 }]) assert.equal(t.claude.answer('s4', 'permitir', undefined, undefined, undefined, ruim), false, JSON.stringify(ruim))
    for (const d of ['negar', 'terminal']) assert.equal(t.claude.answer('s5', d, undefined, undefined, undefined, true), false, d)
    assert.equal(t.claude.answer('s5', 'responder', { A: 'a' }, undefined, undefined, true), false)
    assert.equal(fs.existsSync(path.join(t.paths.answers, 's4.json')) || fs.existsSync(path.join(t.paths.answers, 's5.json')), false)
    assert.ok(t.logs.some((l) => l.includes('sempre inválido')))
  } finally { t.done() }
})
