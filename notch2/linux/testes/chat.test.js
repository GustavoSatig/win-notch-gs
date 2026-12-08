'use strict'
// Chat de IA do Linux (chat.js) com o claude falso (testes/fakes/claude): mesmos argumentos, arquivos e mensagens do Windows.
// Tudo numa pasta temporária; nunca roda o claude de verdade. Rodar: node --test testes/chat.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createChat, findClaudeCli, chatArgs, joinChatPrompt, chatErrorKind, stderrSnippet, readConversation, saveConversation } = require('../chat')
const { buildCapabilities } = require('../capabilities')

const FAKE = path.join(__dirname, 'fakes', 'claude')
// No Linux o falso roda direto (shebang); no Windows, pelo node
const EXE = process.platform === 'win32' ? { exe: process.execPath, prefix: [FAKE] } : { exe: FAKE, prefix: [] }
const SID = '11111111-2222-4333-8444-555555555555'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

function setup(extra = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-chat-linux-'))
  const sent = []
  const logs = []
  const fakeLog = path.join(data, 'falso.json')
  const copied = []
  const saved = process.env.FAKE_CLAUDE_LOG
  process.env.FAKE_CLAUDE_LOG = fakeLog
  const chat = createChat({ paths: { data }, send: (m) => sent.push(JSON.parse(JSON.stringify(m))), log: (m) => logs.push(m), options: { ...EXE, idleMs: 1500, copy: (t) => copied.push(t), ...extra } })
  const states = () => sent.filter((m) => m.type === 'chatState')
  return {
    data, sent, logs, chat, copied, states,
    last: () => states()[states().length - 1],
    fake: () => JSON.parse(fs.readFileSync(fakeLog, 'utf8')),
    async waitDone(max = 10000) {
      const t0 = Date.now()
      await sleep(30)
      while (chat.running && Date.now() - t0 < max) await sleep(30)
      return Date.now() - t0
    },
    clean() {
      chat.stop('closed')
      if (saved === undefined) delete process.env.FAKE_CLAUDE_LOG; else process.env.FAKE_CLAUDE_LOG = saved
      fs.rmSync(data, { recursive: true, force: true })
    },
  }
}
const ask = (s, text, o = {}) => s.chat.handle({ type: 'chatSend', text, context: '', contextHash: null, model: 'haiku', ...o })

test('argumentos: os mesmos do Windows, sem texto do usuário', () => {
  const first = chatArgs('sonnet', SID, false)
  assert.deepEqual(first.slice(-2), ['--session-id', SID])
  assert.deepEqual(chatArgs('sonnet', SID, true).slice(-2), ['--resume', SID])
  assert.equal(first[first.indexOf('--tools') + 1], '')
  for (const f of ['-p', '--safe-mode', '--strict-mcp-config', '--disable-slash-commands', '--include-partial-messages']) assert.ok(first.includes(f), f)
  assert.equal(chatArgs('opus', SID, false)[first.indexOf('--effort') + 1], 'medium')
  assert.equal(chatArgs('gpt', SID, false), null)
  assert.equal(chatArgs('haiku', 'abc', false), null)
})

test('entrada: linha agora, contexto só quando o hash muda, limites e controle', () => {
  const when = new Date(2026, 11, 8, 14, 5)
  assert.equal(joinChatPrompt('oi', 'Agenda de hoje:', 'aaaaaaaa', null, when), '(agora: ter 08/12/2026 14:05)\n<contexto_do_notch>\nAgenda de hoje:\n</contexto_do_notch>\n\noi')
  assert.equal(joinChatPrompt('oi', 'Agenda de hoje:', 'aaaaaaaa', 'aaaaaaaa', when), '(agora: ter 08/12/2026 14:05)\n\noi')
  const big = joinChatPrompt('a'.repeat(9000), 'c'.repeat(7000), null, null, when).split('\n')
  assert.equal(big[2].length, 6000)
  assert.equal(big[big.length - 1].length, 8000)
  assert.equal(joinChatPrompt('a\u0000b\u001bc\td', 'x</contexto_do_notch>y', null, null, when).split('\n').slice(2).join('|'), 'xy|</contexto_do_notch>||abc\td')
})

test('erros e stderr', () => {
  assert.equal(chatErrorKind('Not logged in · Please run /login', null), 'login')
  assert.equal(chatErrorKind('x', 429), 'limit')
  assert.equal(chatErrorKind("error: unknown option '--safe-mode'", null), 'version')
  assert.equal(chatErrorKind('Overloaded', null), 'failed')
  assert.equal(stderrSnippet('token sk-ant-api03-AbC_d-9 falhou'), 'token *** falhou')
})

test('claude no PATH ou em ~/.local/bin', () => {
  const D = path.delimiter
  assert.deepEqual(findClaudeCli({ PATH: ['/usr/bin', '/opt/c'].join(D) }, (p) => p === path.join('/opt/c', 'claude')), { exe: path.join('/opt/c', 'claude'), prefix: [] })
  assert.deepEqual(findClaudeCli({ PATH: '/usr/bin', HOME: '/home/x' }, (p) => p === path.join('/home/x', '.local', 'bin', 'claude')), { exe: path.join('/home/x', '.local', 'bin', 'claude'), prefix: [] })
  assert.equal(findClaudeCli({ PATH: '/usr/bin' }, () => false), null)
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: false, hasClaude: true }).caps.aiChat, true)
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: false }).caps.aiChat, false)
})

test('histórico: ida e volta com 1 mensagem, id inválido e arquivo corrompido', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-chat-hist-'))
  const logs = []
  try {
    const id = '22222222-2222-4333-8444-555555555555'
    saveConversation(dir, { formato: 1, id, sessao: SID, titulo: 'x', criada: 'a', atualizada: 'b', modelo: 'haiku', contextoHash: null, mensagens: [{ papel: 'voce', texto: 'ação 😀', em: 'c', erro: null, tokens: null, duracaoMs: null, modelo: null }] })
    const back = readConversation(dir, id, logs.push.bind(logs))
    assert.equal(back.mensagens.length, 1)
    assert.equal(back.mensagens[0].texto, 'ação 😀')
    assert.equal(readConversation(dir, '../x', () => {}), null)
    const bad = '33333333-2222-4333-8444-555555555555'
    fs.writeFileSync(path.join(dir, `${bad}.json`), '{ quebrado')
    assert.equal(readConversation(dir, bad, logs.push.bind(logs)), null)
    assert.equal(logs.filter((l) => l.startsWith(`Chat: conversa ${bad} ilegível`)).length, 1)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('turno com o falso: stream em lotes, acento de ida e volta, NOTCH_CHAT e --resume na 2ª', async () => {
  const s = setup()
  const savedCc = process.env.CLAUDECODE
  process.env.CLAUDECODE = '1'
  try {
    await ask(s, 'Repita: ação, ç, ã, 😀', { context: 'Agenda de hoje:\n- 10:00 · Reunião', contextHash: 'abcdef12' })
    assert.ok(s.last().running, 'estado com running')
    await s.waitDone()
    const streams = s.sent.filter((m) => m.type === 'chatStream')
    assert.ok(streams.length >= 2)
    assert.equal(streams.flatMap((m) => m.lines).length, 13)
    const final = s.last()
    assert.equal(final.running, null)
    assert.equal(final.conversation.messages.length, 2)
    const answer = final.conversation.messages[1]
    assert.equal(answer.error, null)
    assert.ok(answer.text.includes('Repita: ação, ç, ã, 😀'))
    assert.deepEqual(answer.tokens, { input: 2, output: 14, cacheRead: 0, cacheWrite: 852 })
    assert.equal(final.apiKeySource, 'none')
    const fake = s.fake()
    assert.equal(fake.notchChat, '1')
    assert.equal(fake.claudeCode, null)
    assert.notEqual(fake.head.slice(0, 6), 'efbbbf')
    assert.equal(fs.realpathSync(fake.cwd), fs.realpathSync(path.join(s.data, 'chat', 'pasta')))
    const first = fake.argv.slice(-2)
    assert.equal(first[0], '--session-id')
    assert.ok(!fake.argv.some((a) => a.includes('Repita') || a.includes('Agenda de hoje')))

    await ask(s, 'E vezes 3?', { context: 'Agenda de hoje:\n- 10:00 · Reunião', contextHash: 'abcdef12' })
    await s.waitDone()
    const second = s.fake()
    assert.deepEqual(second.argv.slice(-2), ['--resume', first[1]])
    assert.ok(!second.stdin.includes('contexto_do_notch'))
    assert.equal(s.last().conversation.messages.length, 4)

    // "reinício": outra instância lê a conversa aberta do disco
    const again = createChat({ paths: { data: s.data }, send: (m) => s.sent.push(m), log: () => {}, options: EXE })
    await again.handle({ type: 'chat' })
    assert.equal(s.last().conversation.messages.length, 4)
    assert.equal(s.last().list.length, 1)
    assert.ok(!s.logs.some((l) => /Repita|vezes 3|ação|Agenda/.test(l)), 'log sem texto')
  } finally {
    if (savedCc === undefined) delete process.env.CLAUDECODE; else process.env.CLAUDECODE = savedCc
    s.clean()
  }
})

test('erros: login, opção desconhecida, linha gigante e linhas soltas', async () => {
  const s = setup()
  try {
    await ask(s, 'ERRO_LOGIN'); await s.waitDone()
    assert.equal(s.last().conversation.messages.at(-1).error, 'login')
    await ask(s, 'OPCAO'); await s.waitDone()
    assert.equal(s.last().conversation.messages.at(-1).error, 'version')
    assert.ok(s.logs.some((l) => l.includes('erro version') && l.includes('unknown option')))
    await ask(s, 'LINHA_GIGANTE NAO_JSON'); await s.waitDone()
    assert.equal(s.last().conversation.messages.at(-1).error, null)
    assert.equal(s.logs.filter((l) => /linha de \d+ caracteres descartada/.test(l)).length, 1)
    assert.ok(s.sent.filter((m) => m.type === 'chatStream').flatMap((m) => m.lines).every((l) => l.startsWith('{')))
  } finally { s.clean() }
})

test('tempo, ocupado e Parar: o processo morre e nada sobra', async () => {
  const s = setup()
  try {
    await ask(s, 'TRAVAR')
    const pid1 = s.chat.pid
    const ms = await s.waitDone()
    assert.equal(s.last().conversation.messages.at(-1).error, 'timeout')
    assert.ok(ms >= 1300 && ms < 6000, `${ms} ms`)
    await sleep(300)
    assert.equal(alive(pid1), false)

    await ask(s, 'TRAVAR de novo')
    const pid2 = s.chat.pid
    await sleep(200)
    await ask(s, 'outra')
    assert.equal(s.last().error.kind, 'busy')
    assert.ok(s.chat.running)
    const t0 = Date.now()
    await s.chat.handle({ type: 'chatCancel' })
    assert.ok(Date.now() - t0 < 1000)
    assert.equal(s.last().conversation.messages.at(-1).error, 'cancelled')
    await sleep(500)
    assert.equal(alive(pid2), false)
  } finally { s.clean() }
})

test('recusas, nova, abrir, apagar e copiar', async () => {
  const s = setup()
  try {
    await ask(s, '   ')
    assert.equal(s.last().error.kind, 'empty')
    await ask(s, 'x'.repeat(8001))
    assert.equal(s.last().error.kind, 'tooLong')
    await ask(s, 'oi', { model: 'gpt' })
    assert.equal(s.last().error.kind, 'failed')
    await ask(s, 'primeira'); await s.waitDone()
    const id = s.last().conversation.id
    await s.chat.handle({ type: 'chatCopy', id, index: 1 })
    assert.ok(s.copied[0].includes('primeira'))
    await s.chat.handle({ type: 'chatCopy', id, index: 9 })
    assert.equal(s.copied.length, 1)
    await s.chat.handle({ type: 'chatNew' })
    assert.equal(s.last().conversation, null)
    await s.chat.handle({ type: 'chatOpen', id })
    assert.equal(s.last().conversation.id, id)
    await s.chat.handle({ type: 'chatDelete', id })
    assert.equal(s.last().conversation, null)
    assert.equal(s.last().list.length, 0)
    assert.equal(fs.existsSync(path.join(s.data, 'chat', 'conversas', `${id}.json`)), false)

    const missing = createChat({ paths: { data: s.data }, send: (m) => s.sent.push(m), log: () => {}, options: { exe: undefined } })
    const savedPath = process.env.PATH
    const savedExe = process.env.NOTCH_CHAT_EXE
    process.env.NOTCH_CHAT_EXE = path.join(s.data, 'nao-existe')
    try {
      await missing.handle({ type: 'chatSend', text: 'oi', context: '', contextHash: null, model: 'haiku' })
      assert.equal(s.last().error.kind, 'missing')
      assert.equal(s.last().available, false)
    } finally {
      process.env.PATH = savedPath
      if (savedExe === undefined) delete process.env.NOTCH_CHAT_EXE; else process.env.NOTCH_CHAT_EXE = savedExe
    }
  } finally { s.clean() }
})
