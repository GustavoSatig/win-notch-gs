// claude -p /usage falso para o teste do uso ao vivo (testes\uso-ao-vivo.test.ps1). Rodado com node: node claude-uso-falso.js <argumentos do claude>
// Lê a entrada padrão até o fim (como o claude -p: se o host não fechar a entrada, trava) e responde um JSON só, no formato do claude 2.1.x.
// FAKE_USO_MODO: ok (padrão) | login | travar | modelo | versao | semlocal | naojson | saida
//   ok       resultado do /usage local (num_turns 0, custo 0, local_command usage, credential_expires_at) e regrava o NOTCH_CLAUDE_JSON com cachedUsageUtilization
//   login    result com is_error "Not logged in", código 1
//   travar   não responde nada e fica vivo (o host tem de matar pelo PID)
//   modelo   chamou o modelo: num_turns 1, custo maior que 0, sem local_command
//   versao   stderr "unknown option", código 1, sem nada no stdout
//   semlocal result de sucesso mas sem local_command e sem turnos (versão que não conhece o /usage local)
//   naojson  texto solto no stdout, código 0
//   saida    ok, mas com mais de 256 KB de lixo antes da linha JSON
// FAKE_USO_5H e FAKE_USO_7D: % que o modo ok grava no cache (padrão 22 e 3). FAKE_USO_VENCE: credential_expires_at (padrão 2026-12-20T20:00:00.000Z)
// FAKE_USO_SEMCACHE=1: o modo ok não regrava o cache (o claude limita a gravação a uma por minuto)
// FAKE_USO_SENTINELA: texto que vai no result e no stderr (o teste confere que nunca aparece no log do notch)
// FAKE_CLAUDE_LOG=<arquivo>: grava argv, cwd, as variáveis de ambiente que interessam (só os nomes do CLAUDE_CODE_*), a entrada padrão (hex) e o pid
'use strict'
const fs = require('node:fs')

const args = process.argv.slice(2)
const mode = process.env.FAKE_USO_MODO || 'ok'
const sentinel = process.env.FAKE_USO_SENTINELA || ''
const expires = process.env.FAKE_USO_VENCE || '2026-12-20T20:00:00.000Z'
const out = (text) => process.stdout.write(text + '\n')

const chunks = []
process.stdin.on('data', (c) => chunks.push(c))
process.stdin.on('end', () => {
  const stdin = Buffer.concat(chunks)
  if (process.env.FAKE_CLAUDE_LOG) {
    fs.writeFileSync(
      process.env.FAKE_CLAUDE_LOG,
      JSON.stringify({
        argv: args,
        cwd: process.cwd(),
        notchChat: process.env.NOTCH_CHAT ?? null,
        disableAutoupdater: process.env.DISABLE_AUTOUPDATER ?? null,
        claudeCode: process.env.CLAUDECODE ?? null,
        claudeProjectDir: process.env.CLAUDE_PROJECT_DIR ?? null,
        claudeCodeNames: Object.keys(process.env).filter((n) => n.startsWith('CLAUDE_CODE_')).sort(),
        oauthTokenPresent: Object.prototype.hasOwnProperty.call(process.env, 'CLAUDE_CODE_OAUTH_TOKEN'),
        stdinHex: stdin.toString('hex'),
        pid: process.pid,
      }),
    )
  }
  const base = { type: 'result', subtype: 'success', is_error: false, duration_ms: 3, duration_api_ms: 0, num_turns: 0, session_id: '00000000-0000-4000-8000-000000000000', total_cost_usd: 0, usage: { input_tokens: 0, output_tokens: 0 }, modelUsage: {} }
  const text = `You are currently using your subscription to power your Claude Code usage\nCurrent session: 22% used · resets Dec 14, 1pm (America/Sao_Paulo)\nCurrent week (all models): 3% used · resets Dec 20, 8pm (America/Sao_Paulo) ${sentinel}`
  if (sentinel) process.stderr.write(`aviso ${sentinel}\n`)

  if (mode === 'travar') {
    setInterval(() => {}, 60_000)
    return
  }
  if (mode === 'versao') {
    process.stderr.write("error: unknown option '--safe-mode'\n")
    process.exit(1)
  }
  if (mode === 'naojson') {
    out('isto não é json nenhum')
    return
  }
  if (mode === 'login') {
    out(JSON.stringify({ ...base, is_error: true, result: `Not logged in · Please run /login ${sentinel}`, local_command: 'usage', credential_expires_at: expires }))
    process.exitCode = 1
    return
  }
  if (mode === 'modelo') {
    out(JSON.stringify({ ...base, num_turns: 1, total_cost_usd: 0.0009, result: `Resposta do modelo ${sentinel}` }))
    return
  }
  if (mode === 'semlocal') {
    out(JSON.stringify({ ...base, result: `texto ${sentinel}` }))
    return
  }
  // ok (e saida): regrava o cache do Claude Code como o /usage local faz
  if (process.env.NOTCH_CLAUDE_JSON && !process.env.FAKE_USO_SEMCACHE) {
    let doc = {}
    try {
      doc = JSON.parse(fs.readFileSync(process.env.NOTCH_CLAUDE_JSON, 'utf8'))
    } catch {}
    const at = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString()
    doc.cachedUsageUtilization = {
      fetchedAtMs: Date.now(),
      utilization: {
        five_hour: { utilization_precise: Number(process.env.FAKE_USO_5H || 22), resets_at: at(120) },
        seven_day: { utilization_precise: Number(process.env.FAKE_USO_7D || 3), resets_at: at(3000) },
      },
    }
    fs.writeFileSync(process.env.NOTCH_CLAUDE_JSON, JSON.stringify(doc))
  }
  if (mode === 'saida') out('x'.repeat(300 * 1024))
  out(JSON.stringify({ ...base, result: text, local_command: 'usage', credential_expires_at: expires }))
})
