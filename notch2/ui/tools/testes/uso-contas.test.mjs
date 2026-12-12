// Uso do Claude separado por conta (lib/usage.ts: parseUsageSources, nameClaudeAccounts, newestClaude; lib/settings.ts: usageAccounts;
// lib/neko.ts e lib/edge-limit.ts: usam a conta de leitura mais nova; a previsão guarda amostras por fonte)
// Rodar (em notch2/ui): node --test tools/testes/uso-contas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseUsageSources, nameClaudeAccounts, isClaudeSource, newestClaude, applyForecast, usageTooltip, worstWindow } = await import('../../src/lib/usage.ts')
const { normalizeUsageAccounts, normalizeSettings, USAGE_ACCOUNT_LABEL_MAX, USAGE_ACCOUNTS_MAX } = await import('../../src/lib/settings.ts')
const { claudeUsage } = await import('../../src/lib/neko.ts')
const { edgeLimit } = await import('../../src/lib/edge-limit.ts')
const { samplesOf } = await import('../../src/lib/usage-forecast.ts')

const MIN = 60_000
const H = 60 * MIN
const NOW = Date.parse('2026-12-11T12:00:00Z')
const K1 = '11e594f48195'
const K2 = '642c62760aa5'
const K3 = 'abcdef012345'

// Arquivo de uso como o host manda (fonte `claude-<chave>`); ago = há quanto tempo foi lido
const win = (id, uso, back = 3 * H) => ({ id, rotulo: id === '5h' ? '5 h' : 'Semana', uso, volta: new Date(NOW + back).toISOString() })
const file = (key, ago, uso5h, usoSem, over = {}) => ({
  versao: 1,
  fonte: key ? `claude-${key}` : 'claude',
  nome: 'Claude',
  ...(key ? { conta: key } : {}),
  via: 'cache',
  atualizado: new Date(NOW - ago).toISOString(),
  janelas: [win('5h', uso5h), win('semana', usoSem, 100 * H)],
  ...over,
})
const parse = (raw) => parseUsageSources(raw, NOW)
const names = (sources) => sources.map((s) => s.name)

test('isClaudeSource: "claude" e "claude-<chave>"; outras fontes não', () => {
  assert.equal(isClaudeSource('claude'), true)
  assert.equal(isClaudeSource(`claude-${K1}`), true)
  assert.equal(isClaudeSource('codex'), false)
  assert.equal(isClaudeSource('claudex'), false)
  assert.equal(isClaudeSource('my-claude-x'), false)
})

test('parse: lê conta e plano só no Claude; chave ou plano inválidos são ignorados', () => {
  const [a] = parse([file(K1, MIN, 10, 20, { plano: 'Max 5x' })])
  assert.equal(a.id, `claude-${K1}`)
  assert.equal(a.account, K1)
  assert.equal(a.plan, 'Max 5x')
  // chave fora do formato (maiúscula, tamanho) e plano que parece e-mail/URL não passam
  const [b] = parse([file(K1, MIN, 10, 20, { conta: 'ABCDEF012345', plano: 'a@b.com' })])
  assert.equal(b.account, undefined)
  assert.equal(b.plan, undefined)
  const [c] = parse([file(K1, MIN, 10, 20, { conta: 'abc', plano: 'x'.repeat(40) })])
  assert.equal(c.account, undefined)
  assert.equal(c.plan, undefined)
  // fonte que não é do Claude não carrega conta nem plano
  const [d] = parse([{ versao: 1, fonte: 'codex', nome: 'Codex', conta: K1, plano: 'Pro', via: 'statusline', atualizado: new Date(NOW).toISOString(), janelas: [win('5h', 5)] }])
  assert.equal(d.account, undefined)
  assert.equal(d.plan, undefined)
})

test('uma conta só: o nome continua "Claude" (leitura do arquivo antigo `claude` ou da chave nova)', () => {
  assert.deepEqual(names(nameClaudeAccounts(parse([file(null, MIN, 10, 20)]))), ['Claude'])
  assert.deepEqual(names(nameClaudeAccounts(parse([file(K1, MIN, 10, 20, { plano: 'Ultra' })]))), ['Claude'])
  // uma conta do Claude e uma outra fonte: ainda é uma conta só
  const other = { versao: 1, fonte: 'codex', nome: 'Codex', via: 'statusline', atualizado: new Date(NOW).toISOString(), janelas: [win('5h', 5)] }
  assert.deepEqual(names(nameClaudeAccounts(parse([file(K1, MIN, 10, 20), other]))), ['Claude', 'Codex'])
})

test('duas contas com planos diferentes: "Claude · <plano>"', () => {
  const sources = nameClaudeAccounts(parse([file(K1, MIN, 10, 20, { plano: 'Ultra' }), file(K2, 2 * MIN, 30, 40, { plano: 'Max 5x' })]))
  assert.deepEqual(names(sources), ['Claude · Ultra', 'Claude · Max 5x'])
  assert.deepEqual(sources.map((s) => s.defaultLabel), ['Ultra', 'Max 5x'])
})

test('duas contas com o mesmo plano: "Conta N" pela ordem fixa da chave, não pela leitura mais nova', () => {
  // K1 (11e5…) vem antes de K2 (642c…) mesmo quando K2 foi lida por último
  const sources = nameClaudeAccounts(parse([file(K1, 5 * MIN, 10, 20, { plano: 'Pro' }), file(K2, MIN, 30, 40, { plano: 'Pro' })]))
  assert.deepEqual(sources.map((s) => [s.account, s.name]), [[K2, 'Claude · Conta 2'], [K1, 'Claude · Conta 1']])
  // a numeração não muda quando a leitura mais nova troca de conta
  const swapped = nameClaudeAccounts(parse([file(K1, MIN, 10, 20, { plano: 'Pro' }), file(K2, 5 * MIN, 30, 40, { plano: 'Pro' })]))
  assert.deepEqual(swapped.map((s) => [s.account, s.name]), [[K1, 'Claude · Conta 1'], [K2, 'Claude · Conta 2']])
})

test('sem plano nenhum: "Conta N"; um com plano e outro sem: o plano só vale se for único', () => {
  const sources = nameClaudeAccounts(parse([file(K1, MIN, 10, 20), file(K2, 2 * MIN, 30, 40, { plano: 'Max 5x' })]))
  assert.deepEqual(sources.map((s) => [s.account, s.name]), [[K1, 'Claude · Conta 1'], [K2, 'Claude · Max 5x']])
})

test('nome dado nas Ajustes vence o plano; vazio ou de outra conta não vale', () => {
  const raw = [file(K1, MIN, 10, 20, { plano: 'Ultra' }), file(K2, 2 * MIN, 30, 40, { plano: 'Max 5x' })]
  const sources = nameClaudeAccounts(parse(raw), { [K2]: 'Trabalho', [K3]: 'Outra' })
  assert.deepEqual(names(sources), ['Claude · Ultra', 'Claude · Trabalho'])
  assert.deepEqual(names(nameClaudeAccounts(parse(raw), { [K1]: '   ' })), ['Claude · Ultra', 'Claude · Max 5x'])
  // com uma conta só o nome dado não aparece (o nome é "Claude")
  assert.deepEqual(names(nameClaudeAccounts(parse([raw[0]]), { [K1]: 'Pessoal' })), ['Claude'])
})

test('o nome não muda o id nem a conta (a previsão e os avisos seguem a conta)', () => {
  const raw = [file(K1, MIN, 10, 20, { plano: 'Ultra' }), file(K2, 2 * MIN, 30, 40, { plano: 'Max 5x' })]
  const plain = parse(raw)
  const named = nameClaudeAccounts(plain, { [K1]: 'Casa' })
  assert.deepEqual(named.map((s) => s.id), plain.map((s) => s.id))
  assert.deepEqual(named.map((s) => s.account), plain.map((s) => s.account))
  assert.equal(plain.every((s) => !('defaultLabel' in s)), true) // não mexe nas fontes originais
})

test('ordem: Claude na frente (leitura mais nova primeiro), depois as outras fontes por nome', () => {
  const other = (id, nome) => ({ versao: 1, fonte: id, nome, via: 'statusline', atualizado: new Date(NOW).toISOString(), janelas: [win('5h', 5)] })
  const sources = parse([other('zeta', 'Zeta'), file(K1, 9 * MIN, 10, 20), other('alfa', 'Alfa'), file(K2, MIN, 30, 40)])
  assert.deepEqual(sources.map((s) => s.id), [`claude-${K2}`, `claude-${K1}`, 'alfa', 'zeta'])
})

test('limite de fontes: 4 contas do Claude e mais 8 outras cabem', () => {
  const raw = []
  for (let i = 0; i < 4; i++) raw.push(file(`00000000000${i}`, MIN, 10, 20))
  for (let i = 0; i < 8; i++) raw.push({ versao: 1, fonte: `fonte${i}`, nome: `Fonte ${i}`, via: 'statusline', atualizado: new Date(NOW).toISOString(), janelas: [win('5h', 5)] })
  assert.equal(parse(raw).length, 12)
  assert.equal(parse([...raw, file(K3, MIN, 1, 1)]).length, 12)
})

test('janela que já recomeçou sai e a conta sem janela some', () => {
  const gone = file(K2, MIN, 30, 40, { janelas: [win('5h', 30, -MIN)] })
  assert.deepEqual(parse([file(K1, MIN, 10, 20), gone]).map((s) => s.id), [`claude-${K1}`])
})

test('Neko e borda usam a conta de leitura mais nova (a que está em uso agora)', () => {
  const sources = nameClaudeAccounts(parse([file(K1, 20 * MIN, 95, 10, { plano: 'Ultra' }), file(K2, MIN, 20, 85, { plano: 'Max 5x' })]))
  // Neko: janelas da conta mais nova (K2): 20% e 85% da semana
  assert.deepEqual(claudeUsage(sources), { percent: 85, window: 'da semana' })
  // borda: barra de 5 h da conta mais nova (K2), com o nome da conta na dica
  const edge = edgeLimit(sources, NOW)
  assert.equal(edge.percent, 20)
  assert.match(edge.title, /^Claude · Max 5x · 5 h: 20%/)
  // se a mais nova está velha (mais de 1 h), a outra conta recente vale
  const stale = nameClaudeAccounts(parse([file(K1, 20 * MIN, 95, 10, { plano: 'Ultra' }), file(K2, 2 * H, 20, 85, { plano: 'Max 5x' })]))
  assert.deepEqual(claudeUsage(stale), { percent: 95, window: 'de 5 h' })
  assert.equal(edgeLimit(stale, NOW).percent, 95)
  // todas velhas: o Neko não fica cansado à toa
  const allStale = nameClaudeAccounts(parse([file(K1, 3 * H, 95, 10), file(K2, 2 * H, 20, 85)]))
  assert.equal(claudeUsage(allStale), null)
})

test('a janela mais cheia (chip) olha todas as contas', () => {
  const sources = nameClaudeAccounts(parse([file(K1, MIN, 10, 20, { plano: 'Ultra' }), file(K2, 2 * MIN, 30, 90, { plano: 'Max 5x' })]))
  const worst = worstWindow(sources)
  assert.equal(worst.source.account, K2)
  assert.equal(worst.window.percent, 90)
})

test('previsão: as amostras ficam separadas por conta (fonte|janela)', () => {
  const store = new Map()
  const a = parse([file(K1, 30 * MIN, 30, 20), file(K2, 30 * MIN, 60, 40)])
  applyForecast(a, store, NOW)
  const b = parse([file(K1, MIN, 40, 20), file(K2, MIN, 61, 40)])
  applyForecast(b, store, NOW)
  assert.deepEqual(samplesOf(store, `claude-${K1}`, '5h').map((s) => s.pct), [30, 40])
  assert.deepEqual(samplesOf(store, `claude-${K2}`, '5h').map((s) => s.pct), [60, 61])
  assert.equal(samplesOf(store, 'claude', '5h').length, 0)
  // cada conta tem a própria previsão (K2 quase parada, K1 subindo mais rápido)
  const one = b.find((s) => s.account === K1).windows.find((w) => w.id === '5h').forecast
  const two = b.find((s) => s.account === K2).windows.find((w) => w.id === '5h').forecast
  assert.notDeepEqual(one, two)
})

test('a dica do chip traz o nome de cada conta e nada de e-mail, id ou chave', () => {
  const sources = nameClaudeAccounts(parse([file(K1, MIN, 10, 20, { plano: 'Ultra' }), file(K2, 2 * MIN, 30, 40, { plano: 'Max 5x' })]), { [K1]: 'Casa' })
  const tip = usageTooltip(sources, NOW)
  assert.match(tip, /Claude · Casa · 5 h: 10%/)
  assert.match(tip, /Claude · Max 5x · 5 h: 30%/)
  assert.doesNotMatch(tip, new RegExp(`${K1}|${K2}|@`))
})

test('normalizeUsageAccounts: só chave válida, nome sem controle e até 24 letras, no máximo 8 contas', () => {
  assert.deepEqual(normalizeUsageAccounts(null), {})
  assert.deepEqual(normalizeUsageAccounts([K1]), {})
  assert.deepEqual(normalizeUsageAccounts({ [K1]: '  Casa  ', ABC: 'x', [K2]: 5, [K3]: '   ' }), { [K1]: 'Casa' })
  assert.deepEqual(normalizeUsageAccounts({ [K1]: 'a\u0000b\nc' }), { [K1]: 'abc' })
  assert.equal(normalizeUsageAccounts({ [K1]: 'x'.repeat(60) })[K1].length, USAGE_ACCOUNT_LABEL_MAX)
  const many = {}
  for (let i = 0; i < 12; i++) many[`00000000000${i.toString(16)}`] = `Conta ${i}`
  assert.equal(Object.keys(normalizeUsageAccounts(many)).length, USAGE_ACCOUNTS_MAX)
  // as configurações guardam o campo e o padrão é vazio
  assert.deepEqual(normalizeSettings({}).usageAccounts, {})
  assert.deepEqual(normalizeSettings({ usageAccounts: { [K1]: 'Casa', lixo: 'x' } }).usageAccounts, { [K1]: 'Casa' })
})
