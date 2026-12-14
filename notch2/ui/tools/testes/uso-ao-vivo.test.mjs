// Uso ao vivo (lib/usage-refresh.ts): a mensagem usageRefreshState do host, a linha de estado, o aviso de login e o botão "Atualizar agora";
// o ajuste usageAutoRefresh (lib/settings.ts), a linha na busca de Ajustes, as duas mensagens nos mapas do celular e a previsão (fresh 40 min)
// Rodar (em notch2/ui): node --test tools/testes/uso-ao-vivo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseUsageRefreshState, refreshStatusText, loginWarning, refreshLockLeft, refreshButton, formatClock, REFRESH_LOCK_MS, LOGIN_WARN_DAYS } = await import('../../src/lib/usage-refresh.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { SETTING_IDS, SETTINGS_PAGES } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings, firstResult } = await import('../../src/lib/settings-index.ts')
const { MIRROR_KIND, RELAY_KIND } = await import('../../src/lib/remote.ts')
const { forecastWindow } = await import('../../src/lib/usage-forecast.ts')

const MIN = 60_000
const H = 60 * MIN
const DAY = 24 * H
const NOW = Date.parse('2026-12-14T13:00:00')

// Mensagem do host (CONTRATOS.md §2.3); o que não vem fica null
const msg = (over = {}) => ({
  type: 'usageRefreshState',
  available: true,
  auto: true,
  state: 'waiting',
  reason: null,
  error: null,
  lastOkAt: null,
  lastTryAt: null,
  nextAt: null,
  loginEndsAt: null,
  ...over,
})
const st = (over = {}) => parseUsageRefreshState(msg(over))
const clock = (ms) => formatClock(ms)

test('mensagem: campos certos viram o estado; type não entra', () => {
  const s = st({ state: 'paused', reason: 'game', lastOkAt: NOW - 5 * MIN, lastTryAt: NOW - 5 * MIN, nextAt: NOW + 25 * MIN, loginEndsAt: NOW + 3 * DAY })
  assert.deepEqual(s, { available: true, auto: true, state: 'paused', reason: 'game', error: null, lastOkAt: NOW - 5 * MIN, lastTryAt: NOW - 5 * MIN, nextAt: NOW + 25 * MIN, loginEndsAt: NOW + 3 * DAY })
  assert.equal('type' in s, false)
})

test('mensagem: torta vira null (host novo demais ou lixo)', () => {
  assert.equal(parseUsageRefreshState(null), null)
  assert.equal(parseUsageRefreshState(undefined), null)
  assert.equal(parseUsageRefreshState('texto'), null)
  assert.equal(parseUsageRefreshState(42), null)
  assert.equal(parseUsageRefreshState({}), null)
  assert.equal(parseUsageRefreshState(msg({ state: 'dormindo' })), null)
  assert.equal(parseUsageRefreshState(msg({ state: undefined })), null)
  assert.equal(parseUsageRefreshState(msg({ available: 'sim' })), null)
  assert.equal(parseUsageRefreshState(msg({ auto: undefined })), null)
})

test('mensagem: motivo e erro desconhecidos viram null; horas ruins viram null', () => {
  const s = st({ reason: 'lua-cheia', error: 'explodiu', lastOkAt: 'ontem', lastTryAt: -5, nextAt: 0, loginEndsAt: Number.NaN })
  assert.equal(s.reason, null)
  assert.equal(s.error, null)
  assert.equal(s.lastOkAt, null)
  assert.equal(s.lastTryAt, null)
  assert.equal(s.nextAt, null)
  assert.equal(s.loginEndsAt, null)
  // todos os estados, motivos e erros do contrato passam
  for (const state of ['idle', 'running', 'paused', 'waiting', 'error']) assert.equal(st({ state }).state, state)
  for (const reason of ['game', 'fullscreen', 'anticheat', 'battery', 'fresh', 'starting']) assert.equal(st({ reason }).reason, reason)
  for (const error of ['missing', 'signature', 'login', 'version', 'spent', 'timeout', 'failed']) assert.equal(st({ error }).error, error)
  // hora quebrada é arredondada
  assert.equal(st({ nextAt: 1000.6 }).nextAt, 1001)
})

test('linha de estado: consultando', () => {
  assert.deepEqual(refreshStatusText(st({ state: 'running' }), NOW), { text: 'Consultando o Claude Code…', tone: 'idle' })
})

test('linha de estado: pausada, um texto por motivo, em amarelo', () => {
  const text = (reason) => refreshStatusText(st({ state: 'paused', reason }), NOW)
  assert.deepEqual(text('game'), { text: 'Pausada: Modo Jogo', tone: 'warn' })
  assert.deepEqual(text('fullscreen'), { text: 'Pausada: tela cheia', tone: 'warn' })
  assert.deepEqual(text('anticheat'), { text: 'Pausada: anti-cheat aberto', tone: 'warn' })
  assert.deepEqual(text('battery'), { text: 'Pausada: bateria abaixo de 20%', tone: 'warn' })
})

test('linha de estado: erros, em vermelho; timeout e falha em amarelo com a hora da nova tentativa', () => {
  const err = (error, over = {}) => refreshStatusText(st({ state: 'error', error, ...over }), NOW)
  assert.equal(err('login').tone, 'bad')
  assert.match(err('login').text, /não está logado/)
  assert.match(err('missing').text, /não encontrado/)
  assert.match(err('signature').text, /assinatura da Anthropic/)
  assert.match(err('version').text, /atualize/)
  assert.match(err('spent').text, /chamou o modelo/)
  for (const e of ['login', 'missing', 'signature', 'version', 'spent']) assert.equal(err(e).tone, 'bad')
  assert.deepEqual(err('failed', { nextAt: NOW + 30 * MIN }), { text: `Falhou; tenta de novo às ${clock(NOW + 30 * MIN)}`, tone: 'warn' })
  assert.deepEqual(err('timeout', { nextAt: NOW + 60 * MIN }), { text: `Falhou; tenta de novo às ${clock(NOW + 60 * MIN)}`, tone: 'warn' })
  assert.deepEqual(err('failed'), { text: 'Falhou', tone: 'warn' })
  // texto de erro nunca vaza o texto do claude: só as frases fixas
  for (const e of ['login', 'missing', 'signature', 'version', 'spent']) assert.doesNotMatch(err(e).text, /SENTINELA|token|Bearer/i)
})

test('linha de estado: tudo certo mostra a última consulta e a próxima', () => {
  const ok = refreshStatusText(st({ lastOkAt: NOW - 12 * MIN, nextAt: NOW + 18 * MIN }), NOW)
  assert.deepEqual(ok, { text: `Última consulta há 12 min · próxima às ${clock(NOW + 18 * MIN)}`, tone: 'good' })
  assert.deepEqual(refreshStatusText(st({ lastOkAt: NOW - 20_000, nextAt: NOW + 30 * MIN }), NOW).text, `Última consulta agora · próxima às ${clock(NOW + 30 * MIN)}`)
  assert.match(refreshStatusText(st({ lastOkAt: NOW - 3 * H, nextAt: NOW + 30 * MIN }), NOW).text, /Última consulta há 3 h · próxima às/)
  // relógio do PC adiantado em relação ao host: nunca "há -5 min"
  assert.match(refreshStatusText(st({ lastOkAt: NOW + 5 * MIN, nextAt: NOW + 35 * MIN }), NOW).text, /Última consulta agora/)
})

test('linha de estado: antes da primeira consulta', () => {
  assert.deepEqual(refreshStatusText(st({ reason: 'starting', nextAt: NOW + 3 * MIN }), NOW), { text: `Primeira consulta às ${clock(NOW + 3 * MIN)}`, tone: 'idle' })
  assert.deepEqual(refreshStatusText(st({ nextAt: NOW + 3 * MIN }), NOW), { text: `Ainda sem consulta · próxima às ${clock(NOW + 3 * MIN)}`, tone: 'idle' })
  assert.deepEqual(refreshStatusText(st(), NOW), { text: 'Ainda sem consulta', tone: 'idle' })
})

test('linha de estado: consulta sozinha desligada não promete próxima', () => {
  assert.deepEqual(refreshStatusText(st({ auto: false, state: 'idle', lastOkAt: NOW - 12 * MIN }), NOW), { text: 'Última consulta há 12 min · consulta sozinha desligada', tone: 'idle' })
  assert.deepEqual(refreshStatusText(st({ auto: false, state: 'idle' }), NOW), { text: 'Ainda sem consulta · consulta sozinha desligada', tone: 'idle' })
  // desligada mas pausada por Modo Jogo: a pausa continua aparecendo (o botão também trava)
  assert.equal(refreshStatusText(st({ auto: false, state: 'paused', reason: 'game' }), NOW).text, 'Pausada: Modo Jogo')
})

test('aviso de login: só nos últimos 7 dias', () => {
  assert.equal(LOGIN_WARN_DAYS, 7)
  const warn = (left) => loginWarning(st({ loginEndsAt: NOW + left }), NOW)
  assert.equal(warn(3 * DAY), 'Login do Claude Code vence em 3 dias (rode claude auth login)')
  assert.equal(warn(7 * DAY), 'Login do Claude Code vence em 7 dias (rode claude auth login)')
  assert.equal(warn(7 * DAY + 1), null)
  assert.equal(warn(10 * DAY), null)
  assert.equal(warn(20 * H), 'Login do Claude Code vence em 1 dia (rode claude auth login)')
  assert.equal(warn(MIN), 'Login do Claude Code vence em 1 dia (rode claude auth login)')
  assert.equal(warn(2 * DAY - MIN), 'Login do Claude Code vence em 2 dias (rode claude auth login)')
  assert.equal(warn(0), null)
  assert.equal(warn(-DAY), null)
  assert.equal(loginWarning(st(), NOW), null)
})

test('botão: livre, consultando e travas', () => {
  const free = refreshButton(st({ lastTryAt: NOW - 10 * MIN }), NOW)
  assert.deepEqual([free.label, free.disabled], ['Atualizar agora', false])
  assert.deepEqual([refreshButton(st(), NOW).label, refreshButton(st(), NOW).disabled], ['Atualizar agora', false])
  const running = refreshButton(st({ state: 'running', lastTryAt: NOW - 1000 }), NOW)
  assert.deepEqual([running.label, running.disabled], ['Consultando…', true])
  assert.equal(refreshButton(st({ state: 'paused', reason: 'game' }), NOW).disabled, true)
  assert.match(refreshButton(st({ state: 'paused', reason: 'game' }), NOW).title, /Modo Jogo/)
  assert.equal(refreshButton(st({ state: 'paused', reason: 'anticheat' }), NOW).disabled, true)
  assert.match(refreshButton(st({ state: 'paused', reason: 'anticheat' }), NOW).title, /anti-cheat/)
  // tela cheia e bateria fraca não travam o botão (o host decide: o notch some na tela cheia e quem clica quer o número)
  assert.equal(refreshButton(st({ state: 'paused', reason: 'fullscreen' }), NOW).disabled, false)
  assert.equal(refreshButton(st({ state: 'paused', reason: 'battery' }), NOW).disabled, false)
  // spent e signature desligam o botão; login, version e falhas deixam tentar de novo
  assert.equal(refreshButton(st({ state: 'error', error: 'spent' }), NOW).disabled, true)
  assert.equal(refreshButton(st({ state: 'error', error: 'signature' }), NOW).disabled, true)
  for (const error of ['login', 'version', 'missing', 'failed', 'timeout']) assert.equal(refreshButton(st({ state: 'error', error }), NOW).disabled, false, error)
})

test('botão: 60 s entre duas consultas', () => {
  assert.equal(REFRESH_LOCK_MS, 60_000)
  assert.equal(refreshLockLeft(st(), NOW), 0)
  assert.equal(refreshLockLeft(st({ lastTryAt: NOW - 20_000 }), NOW), 40_000)
  assert.equal(refreshLockLeft(st({ lastTryAt: NOW - 60_000 }), NOW), 0)
  assert.equal(refreshLockLeft(st({ lastTryAt: NOW - 5 * MIN }), NOW), 0)
  assert.equal(refreshLockLeft(st({ lastTryAt: NOW + 5000 }), NOW), REFRESH_LOCK_MS + 5000)
  const locked = refreshButton(st({ lastTryAt: NOW - 20_000 }), NOW)
  assert.deepEqual([locked.disabled, locked.title], [true, 'Espere 1 min entre duas consultas'])
  assert.equal(refreshButton(st({ lastTryAt: NOW - 61_000 }), NOW).disabled, false)
})

test('hora do dia: HH:mm com zero à esquerda', () => {
  assert.equal(clock(new Date(2026, 11, 14, 9, 5).getTime()), '09:05')
  assert.equal(clock(new Date(2026, 11, 14, 23, 59).getTime()), '23:59')
  assert.equal(clock(new Date(2026, 11, 14, 0, 0).getTime()), '00:00')
})

test('ajuste: usageAutoRefresh liga por padrão e só desliga com false', () => {
  assert.equal(DEFAULT_SETTINGS.usageAutoRefresh, true)
  assert.equal(normalizeSettings({}).usageAutoRefresh, true)
  assert.equal(normalizeSettings({ usageAutoRefresh: false }).usageAutoRefresh, false)
  assert.equal(normalizeSettings({ usageAutoRefresh: true }).usageAutoRefresh, true)
  assert.equal(normalizeSettings({ usageAutoRefresh: 'não' }).usageAutoRefresh, true)
  assert.equal(normalizeSettings({ usageAutoRefresh: 0 }).usageAutoRefresh, true)
  assert.equal(normalizeSettings({ usageAutoRefresh: null }).usageAutoRefresh, true)
})

test('busca de Ajustes: "Consultar o uso sozinho" fica em Uso da IA e acha por palavras de uso', () => {
  assert.ok(SETTING_IDS.includes('usage.autoRefresh'))
  const entry = SETTINGS_INDEX.find((e) => e.id === 'usage.autoRefresh')
  assert.ok(entry)
  assert.equal(entry.page, 'usage')
  assert.equal(entry.label, 'Consultar o uso sozinho')
  assert.equal(entry.fallback, 'usage.statusLine')
  assert.equal(entry.soon, undefined)
  assert.ok(SETTINGS_PAGES.some((p) => p.id === 'usage'))
  assert.equal(firstResult('consultar o uso sozinho')?.id, 'usage.autoRefresh')
  assert.ok(searchSettings('atualizar agora').entries.some((e) => e.id === 'usage.autoRefresh'))
  assert.ok(searchSettings('cota ao vivo').entries.some((e) => e.id === 'usage.autoRefresh'))
  assert.ok(searchSettings('consulta automatica').entries.some((e) => e.id === 'usage.autoRefresh'))
  // sem a página Uso (ex.: módulo desligado) a linha some da busca
  assert.equal(searchSettings('consultar o uso sozinho', ['usage']).entries.some((e) => e.id === 'usage.autoRefresh'), false)
})

test('celular: usageRefreshState só vale no note (skip) e usageRefresh não passa pelo celular (drop)', () => {
  assert.equal(MIRROR_KIND.usageRefreshState, 'skip')
  assert.equal(RELAY_KIND.usageRefresh, 'drop')
})

// Previsão da janela de 5 h: o host consulta a cada 30 min; a última amostra pode ter até 39 min e a previsão continua no ritmo recente
test('previsão: amostra de 39 min ainda é recente; de 41 min cai no ritmo da janela', () => {
  const win = { id: '5h', exact: 40, resetsAt: NOW + 2 * H }
  const smp = (agoMs, pct) => ({ source: 'claude', window: '5h', at: NOW - agoMs, pct, resetsAt: NOW + 2 * H })
  const recent = forecastWindow(win, [smp(55 * MIN, 30), smp(39 * MIN, 36)], NOW)
  const old = forecastWindow(win, [smp(59 * MIN, 30), smp(41 * MIN, 36)], NOW)
  assert.equal(recent.basis, 'recent')
  assert.equal(old.basis, 'window')
})
