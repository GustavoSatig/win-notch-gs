// claude -p falso para os testes do chat (host Windows e Linux). Rodado com node: node claude-falso.js <argumentos do claude>
// Lê a entrada padrão inteira (bytes UTF-8) e responde em stream-json com as linhas da amostra (ui/tools/testes/fixtures/chat-stream.jsonl),
// trocando o session_id pelo de --session-id/--resume; o result ecoa a entrada padrão.
// Modos (palavra na pergunta): TRAVAR (init e fica parado), ERRO_LOGIN (result com is_error, código 1), LINHA_GIGANTE (uma linha de 1,1 MB antes),
// NAO_JSON (linhas soltas no meio), OPCAO (stderr "unknown option", código 1, sem nada no stdout)
// FAKE_CLAUDE_LOG=<arquivo>: grava argv, cwd, NOTCH_CHAT, os primeiros bytes da entrada e o pid (os testes conferem)
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const FIXTURE = path.join(__dirname, '..', '..', '..', 'ui', 'tools', 'testes', 'fixtures', 'chat-stream.jsonl')
const args = process.argv.slice(2)
const pick = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : null
}
const session = pick('--session-id') || pick('--resume') || '00000000-0000-4000-8000-000000000000'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = (obj) => process.stdout.write((typeof obj === 'string' ? obj : JSON.stringify(obj)) + '\n')

const chunks = []
process.stdin.on('data', (c) => chunks.push(c))
process.stdin.on('end', async () => {
  const bytes = Buffer.concat(chunks)
  const text = bytes.toString('utf8')
  if (process.env.FAKE_CLAUDE_LOG) {
    fs.writeFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ argv: args, cwd: process.cwd(), notchChat: process.env.NOTCH_CHAT ?? null, claudeCode: process.env.CLAUDECODE ?? null, head: bytes.subarray(0, 4).toString('hex'), stdin: text, pid: process.pid }))
  }
  if (text.includes('OPCAO')) {
    process.stderr.write("error: unknown option '--safe-mode'\n")
    process.exit(1)
  }
  const lines = fs.readFileSync(FIXTURE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const fix = (o) => ({ ...o, session_id: session })
  out(fix(lines[0])) // init
  if (text.includes('TRAVAR')) {
    setInterval(() => {}, 60_000)
    return
  }
  if (text.includes('ERRO_LOGIN')) {
    out({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login', session_id: session, usage: null, duration_ms: 5 })
    process.exitCode = 1
    return
  }
  if (text.includes('LINHA_GIGANTE')) out(JSON.stringify({ type: 'gigante', pad: 'a'.repeat(1_100_000) }))
  for (const o of lines.slice(1)) {
    if (text.includes('NAO_JSON')) out('linha solta que não é JSON')
    if (o.type === 'result') out(fix({ ...o, result: text }))
    else out(fix(o))
    await sleep(20)
  }
})
