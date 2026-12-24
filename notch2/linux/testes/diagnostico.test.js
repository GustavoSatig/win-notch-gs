'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const d = require('../diagnostico')

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notch-diag-'))
const NOW = Date.parse('2026-12-10T12:00:00.000Z')
const iso = (msAgo) => new Date(NOW - msAgo).toISOString()

/** Cenário: home com settings.json e .claude.json, pasta de dados com sessões e uso */
function scenario({ hookFile = true, withHooks = true, statusLine = null, sessions = [], usageFile = null, cacheUsage = null, account = 'conta-a' } = {}) {
  const root = tmp()
  const home = path.join(root, 'home')
  const data = path.join(root, 'dados')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  fs.mkdirSync(path.join(data, 'claude'), { recursive: true })
  fs.mkdirSync(path.join(data, 'uso'), { recursive: true })
  const hookJs = path.join(root, 'repo', 'notch', 'claude', 'hook.js').replace(/\\/g, '/')
  if (hookFile) { fs.mkdirSync(path.dirname(hookJs), { recursive: true }); fs.writeFileSync(hookJs, '') }
  const settings = {}
  if (withHooks) settings.hooks = { Stop: [{ hooks: [{ type: 'command', command: `node "${hookJs}" Stop` }] }], SessionEnd: [{ hooks: [{ type: 'command', command: `node "${hookJs}" SessionEnd` }] }], Notification: [{ hooks: [{ type: 'command', command: 'echo outro' }] }] }
  if (statusLine) settings.statusLine = { type: 'command', command: statusLine }
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(settings))
  const claudeJson = { numStartups: 3, oauthAccount: { accountUuid: account, emailAddress: 'segredo@example.com' } }
  if (cacheUsage) claudeJson.cachedUsageUtilization = { accountUuid: 'conta-a', fetchedAtMs: NOW - cacheUsage.agoMs, utilization: { five_hour: { utilization: cacheUsage.five, resets_at: new Date(NOW + 3600e3).toISOString() } } }
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(claudeJson))
  for (const s of sessions) fs.writeFileSync(path.join(data, 'claude', `${s.id}.json`), JSON.stringify({ projeto: '/home/ele/segredo', ...s }))
  if (usageFile) fs.writeFileSync(path.join(data, 'uso', 'claude.json'), JSON.stringify({ versao: 1, fonte: 'claude', nome: 'Claude', ...usageFile }))
  return { root, home, data, run: (env = {}) => d.report({ env: { PATH: '', ...env }, home, dataDir: data, now: NOW, version: '9.9.9' }) }
}

test('formatadores de tempo: curtos, sem negativo e com data inválida', () => {
  assert.equal(d.span(40e3), '40 s')
  assert.equal(d.span(12 * 60e3), '12 min')
  assert.equal(d.span(125 * 60e3), '2 h 5 min')
  assert.equal(d.span(3 * 24 * 3600e3), '3 dias')
  assert.equal(d.ago(iso(0), NOW), 'agora')
  assert.equal(d.ago(iso(5 * 60e3), NOW), 'há 5 min')
  assert.equal(d.ago('lixo', NOW), 'data inválida')
  assert.equal(d.until(iso(-3600e3), NOW), 'em 1 h')
  assert.match(d.until(iso(2 * 3600e3), NOW), /já passou \(2 h atrás\)/)
})

test('hooks: conta eventos do notch e acusa hook.js que não existe mais', () => {
  const ok = scenario()
  assert.equal(d.hooksState(path.join(ok.home, '.claude', 'settings.json')).ok, true)
  assert.match(d.hooksState(path.join(ok.home, '.claude', 'settings.json')).text, /^2 eventos/)
  const gone = scenario({ hookFile: false })
  const g = d.hooksState(path.join(gone.home, '.claude', 'settings.json'))
  assert.equal(g.ok, false)
  assert.match(g.text, /NÃO existe/)
  const none = scenario({ withHooks: false })
  assert.match(d.hooksState(path.join(none.home, '.claude', 'settings.json')).text, /nenhum hook do notch/)
  assert.match(d.hooksState(path.join(none.home, 'nao-existe.json')).text, /não existe/)
  fs.writeFileSync(path.join(none.home, 'quebrado.json'), '{ nao e json')
  assert.match(d.hooksState(path.join(none.home, 'quebrado.json')).text, /ilegível/)
  for (const s of [ok, gone, none]) fs.rmSync(s.root, { recursive: true, force: true })
})

test('relatório: sessões, uso pelo cache e a fonte que vale', () => {
  const sc = scenario({
    sessions: [{ id: 'aaaaaaaa-1111', estado: 'trabalhando', origem: 'terminal', atualizado: iso(30e3) }, { id: 'bbbbbbbb-2222', estado: 'pronto', origem: 'painel', atualizado: iso(8 * 3600e3) }],
    cacheUsage: { agoMs: 20 * 60e3, five: 12.5 },
  })
  const out = sc.run({ XDG_SESSION_TYPE: 'x11' })
  assert.match(out, /Notch Linux 9\.9\.9/)
  assert.match(out, /sessão: x11/)
  assert.match(out, /hooks: ok: 2 eventos/)
  assert.match(out, /2 sessões \(1 com mais de 6 h/)
  assert.match(out, /aaaaaaaa {2}trabalhando {2}origem=terminal {2}atualizada há 30 s/)
  assert.match(out, /status line: não instalada/)
  assert.match(out, /status line \(uso\/claude\.json\): sem arquivo/)
  assert.match(out, /cache \(~\/\.claude\.json\): lido, atualizado há 20 min/)
  assert.match(out, /5 h: 12\.5%, volta em 1 h/)
  assert.match(out, /valendo: o cache, há 20 min/)
  assert.doesNotMatch(out, /desatualizado/)
  assert.doesNotMatch(out, /segredo/, 'não imprime e-mail nem caminho de projeto')
  fs.rmSync(sc.root, { recursive: true, force: true })
})

test('relatório: a leitura mais nova vence, leitura velha avisa, conta diferente descarta o cache', () => {
  const win = { rotulo: '5 h', id: '5h', uso: 3, volta: iso(-3600e3) }
  const sc = scenario({ usageFile: { atualizado: iso(90 * 60e3), janelas: [win] }, cacheUsage: { agoMs: 2 * 3600e3, five: 99 } })
  const out = sc.run()
  assert.match(out, /valendo: a status line, há 1 h 30 min \(o notch avisa "pode estar desatualizado"/)
  fs.rmSync(sc.root, { recursive: true, force: true })

  const other = scenario({ cacheUsage: { agoMs: 60e3, five: 50 }, account: 'conta-b' })
  const o = other.run()
  assert.match(o, /cache de OUTRA conta/)
  assert.match(o, /valendo: nada/)
  fs.rmSync(other.root, { recursive: true, force: true })
})

test('relatório: CLAUDE_CONFIG_DIR e status line de outro programa são avisados; nada é gravado nem apagado', () => {
  const sc = scenario({ statusLine: 'meu-programa --x', sessions: [{ id: 'velha-1', estado: 'pronto', atualizado: iso(9 * 3600e3) }] })
  const before = fs.readdirSync(path.join(sc.data, 'claude')).join()
  const out = sc.run({ CLAUDE_CONFIG_DIR: '/tmp/outra' })
  assert.match(out, /CLAUDE_CONFIG_DIR está definido: o notch NÃO lê essa pasta/)
  assert.match(out, /status line: é de outro programa/)
  assert.doesNotMatch(out, /meu-programa/, 'não imprime o comando da status line do usuário')
  assert.equal(fs.readdirSync(path.join(sc.data, 'claude')).join(), before, 'sessão velha continua lá (só o host apaga)')
  assert.equal(fs.existsSync(path.join(sc.data, 'notch-linux.log')), false)
  fs.rmSync(sc.root, { recursive: true, force: true })
})

test('relatório: máquina sem nada instalado não quebra', () => {
  const root = tmp()
  const out = d.report({ env: { PATH: '' }, home: path.join(root, 'vazio'), dataDir: path.join(root, 'dados'), now: NOW, version: '1.0.0' })
  assert.match(out, /settings\.json não existe/)
  assert.match(out, /pasta claude\/ não existe/)
  assert.match(out, /arquivo não existe/)
  assert.match(out, /sem arquivo de pid/)
  assert.match(out, /\(sem log ainda\)/)
  fs.rmSync(root, { recursive: true, force: true })
})

test('summaryLine: uma linha só, sem conta nem caminho', () => {
  const sc = scenario({ cacheUsage: { agoMs: 60e3, five: 7 } })
  const line = d.summaryLine({ env: { PATH: '' }, home: sc.home })
  assert.equal(line.includes('\n'), false)
  assert.match(line, /^Claude: hooks ok; status line: none; cache de uso \(~\/\.claude\.json\): lido$/)
  assert.doesNotMatch(line, /segredo|conta-a/)
  assert.match(d.summaryLine({ env: { CLAUDE_CONFIG_DIR: '/x' }, home: path.join(sc.root, 'nada') }), /hooks PROBLEMA.*CLAUDE_CONFIG_DIR definido e ignorado/)
  fs.rmSync(sc.root, { recursive: true, force: true })
})

test('relatório com duas contas: uma linha "valendo" por conta, sem UUID, chave nem e-mail', () => {
  const sc = scenario({ cacheUsage: { agoMs: 20 * 60e3, five: 12.5 } })
  const ORG = '00000000-0000-4000-8000-000000000001'
  const OTHER_KEY = '642c62760aa5'
  const claudeJson = JSON.parse(fs.readFileSync(path.join(sc.home, '.claude.json'), 'utf8'))
  claudeJson.oauthAccount = { accountUuid: 'conta-a', organizationUuid: ORG, planDisplayName: 'Ultra', emailAddress: 'segredo@example.com' }
  fs.writeFileSync(path.join(sc.home, '.claude.json'), JSON.stringify(claudeJson))
  fs.writeFileSync(path.join(sc.data, 'uso', `claude-${OTHER_KEY}.json`), JSON.stringify({ versao: 1, fonte: `claude-${OTHER_KEY}`, nome: 'Claude', conta: OTHER_KEY, plano: 'Pro', atualizado: iso(5 * 60e3), janelas: [{ id: '5h', rotulo: '5 h', uso: 33, volta: iso(-3600e3) }] }))
  const out = sc.run()
  assert.match(out, /status line \(uso\/claude\*\.json\): 1 arquivo, o mais novo atualizado há 5 min/)
  assert.match(out, /valendo \(conta 1\): a status line, há 5 min/)
  assert.match(out, /valendo \(conta 2\): o cache, há 20 min/)
  for (const proibido of [ORG, OTHER_KEY, 'segredo', 'organizationUuid']) assert.equal(out.includes(proibido), false, `vazou ${proibido}`)
  fs.rmSync(sc.root, { recursive: true, force: true })
})

test('log: só as linhas da lista de permissão saem; nome de projeto, app, tela e caminho não', () => {
  const at = '2026-12-10T11:59:00.000Z'
  const show = (m) => { const r = d.safeLogLine(`${at} ${m}`); return r && r.slice(at.length + 1) }
  assert.equal(show("Foco: janela de 'segredo' não encontrada"), null)
  assert.equal(show('Notch movido para a tela DELL U2720Q (12345)'), null)
  assert.equal(show("Dock: app sem .desktop, não dá para abrir"), null)
  assert.equal(show('watch /home/ana/x: Error: ENOENT'), null)
  assert.equal(show('linha nova que ninguém conhece'), null)
  for (const m of ['Painéis: topo 28 px, base 40 px', 'Limites do desktop: dock não, reserva sim', 'Reserva: o gerenciador de janelas não aceitou']) assert.equal(show(m), m)
  assert.equal(d.safeLogLine('linha sem data'), null)
  assert.equal(show('WM: Mutter (Muffin) (cinnamon); compositor: sim; i3 ipc: -'), 'WM: Mutter (Muffin) (cinnamon); compositor: sim; i3 ipc: não')
  assert.equal(show('WM: i3 (i3); compositor: não; i3 ipc: /run/user/1000/i3/ipc-socket.9'), 'WM: i3 (i3); compositor: não; i3 ipc: sim')
  assert.equal(show('notch-linux 0.9.0 iniciando (electron 45.6.1, chrome 150.0.1.2, DISPLAY=:0)'), 'notch-linux 0.9.0 iniciando (electron 45.6.1, chrome 150.0.1.2, DISPLAY=:0)')
  assert.match(show('notch-linux 0.9.0 iniciando (electron 45.6.1, chrome 150.0.1.2, DISPLAY=servidor:10.0)'), /DISPLAY=\(de outra máquina\)\)$/)
  assert.equal(show('janela notch 12 (0xc) mapeada em Xfwm4, transparente'), 'janela notch 12 (0xc) mapeada em Xfwm4, transparente')
  assert.equal(show('Claude: hooks PROBLEMA (12 eventos, mas o hook.js apontado NÃO existe: /srv/segredo/hook.js); status line: none'), 'Claude: hooks PROBLEMA')
  assert.equal(show("X11: Error: connect ECONNREFUSED 10.0.0.5:6000 (sem X o foco e o recorte da janela não funcionam)"), 'X11: ECONNREFUSED (detalhe omitido)')
  assert.equal(show("Dock: TypeError: x em '/home/ana/segredo'"), 'Dock: TypeError (detalhe omitido)')
  assert.equal(show('Dock: a interface não abriu a janela do dock em 5 s; voltando para Notch só na memória'), 'Dock: a interface não abriu a janela do dock em 5 s; voltando para Notch só na memória')
})

test('redact: pasta, máquina e usuário; nome comum de live CD não estraga o texto', () => {
  const who = { home: '/home/ana', user: 'ana', host: 'ana-notebook.lan' }
  assert.equal(d.redact('/home/ana/x de ana em ana-notebook.lan e ANA-NOTEBOOK; semana', who), '~/x de <usuário> em <máquina> e <máquina>; semana')
  assert.equal(d.redact('Linux Mint 23; ubuntu:GNOME', { home: '/home/mint', user: 'mint', host: 'ubuntu' }), 'Linux Mint 23; ubuntu:GNOME')
  assert.equal(d.redact('/home/gustavo/.local/share/gustavo-notch de gustavo', { home: '/home/gustavo', user: 'gustavo', host: 'pc' }), '~/.local/share/gustavo-notch de <usuário>')
  assert.equal(d.redact('a.b+c', { home: '', user: 'b+c', host: '' }), 'a.<usuário>')
})

test('texto do --diagnostico: usuário, máquina, projeto e título plantados não aparecem', async () => {
  const sc = scenario({ sessions: [{ id: 'aaaaaaaa-1', estado: 'pronto', origem: 'terminal', titulo: 'segredo-titulo', atualizado: iso(60e3) }] })
  fs.writeFileSync(path.join(sc.data, 'notch-linux.log'), [
    "2026-12-10T11:58:00.000Z Foco: janela de 'segredo-projeto' não encontrada",
    '2026-12-10T11:58:30.000Z Notch movido para a tela SEGREDO-MONITOR (1)',
    '2026-12-10T11:59:00.000Z Tela cheia na tela do notch: não',
  ].join('\n'))
  const out = await d.fullReport({
    env: { PATH: '', DISPLAY: ':0' }, home: sc.home, dataDir: sc.data, now: NOW, version: '9.9.9', appDir: path.join(sc.home, 'app'),
    user: 'fulanodetal', host: 'pc-da-sala', desktop: async () => 'Desktop\n  sessões instaladas: X11: fulanodetal-i3 em pc-da-sala',
  })
  assert.doesNotMatch(out, /segredo|fulanodetal|pc-da-sala/i)
  assert.equal(out.includes(sc.home), false)
  assert.match(out, /Instalação: clone em ~/)
  assert.match(out, /Tela cheia na tela do notch: não\n {2}\(2 linhas omitidas/)
  assert.match(out, /X11: <usuário>-i3 em <máquina>/)
  fs.rmSync(sc.root, { recursive: true, force: true })
})
