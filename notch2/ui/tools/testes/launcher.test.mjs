// Launcher da aba Apps: a conta (= 2,5*4), os prefixos (=, > e /) e a lista de comandos do notch (> jogo). A busca de arquivos ("/") tem o teste próprio em busca-arquivos.test.mjs
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { calculate, CALC_MESSAGES, CALC_MAX_LENGTH } = await import('../../src/lib/calc.ts')
const { parseLauncherQuery, LAUNCHER_COMMANDS, searchCommands, availableCommands, suggestCommands, APP_SUGGESTION_MAX } = await import('../../src/lib/launcher.ts')
const { searchApps } = await import('../../src/lib/apps.ts')

// ---------- conta ----------

const num = (source) => {
  const r = calculate(source)
  assert.ok(r.ok, `"${source}" devia dar certo e deu ${r.reason}`)
  return r.value
}
const text = (source) => {
  const r = calculate(source)
  assert.ok(r.ok, `"${source}" devia dar certo e deu ${r.reason}`)
  return r.text
}
const fails = (source) => {
  const r = calculate(source)
  assert.equal(r.ok, false, `"${source}" devia falhar e deu ${r.ok ? r.value : ''}`)
  return r.reason
}

test('conta: precedência (multiplicação antes da soma, parênteses mandam)', () => {
  assert.equal(num('2+3*4'), 14)
  assert.equal(num('(2+3)*4'), 20)
  assert.equal(num('10-4-3'), 3, 'subtração associa à esquerda')
  assert.equal(num('100/10/5'), 2, 'divisão associa à esquerda')
  assert.equal(num('2*3+4*5'), 26)
})

test('conta: os operadores x, ×, ÷ valem como * e /', () => {
  assert.equal(num('3x4'), 12)
  assert.equal(num('3 × 4'), 12)
  assert.equal(num('12 ÷ 4'), 3)
  assert.equal(num('2X5'), 10)
})

test('conta: ^ vai da direita para a esquerda e prende mais que * (2^3^2 = 512)', () => {
  assert.equal(num('2^3^2'), 512)
  assert.equal(num('2*3^2'), 18)
  assert.equal(num('2^2*3'), 12)
  assert.equal(num('2^-1'), 0.5, 'expoente com menos unário')
})

test('conta: menos unário (e que ele pega depois da potência: -2^2 = -4)', () => {
  assert.equal(num('-5+2'), -3)
  assert.equal(num('--5'), 5)
  assert.equal(num('3*-2'), -6)
  assert.equal(num('-2^2'), -4)
  assert.equal(num('-(2+3)'), -5)
  assert.equal(num('+4'), 4)
})

test('conta: % depois do número divide por 100 (200*10% = 20)', () => {
  assert.equal(num('200*10%'), 20)
  assert.equal(num('50%'), 0.5)
  assert.equal(num('(20+30)%'), 0.5)
  assert.equal(num('200*10%%'), 0.2)
})

test('conta: vírgula ou ponto como decimal; sem separador de milhar', () => {
  assert.equal(num('2,5*4'), 10)
  assert.equal(num('2.5*4'), 10)
  assert.equal(num(',5+.5'), 1)
  assert.equal(text('1234,5'), '1.234,5', 'o resultado sai com o milhar do Brasil')
  assert.equal(fails('1.000.000'), 'invalid', '1.000.000 não é um número (sem milhar na entrada)')
})

test('conta: resultado em pt-BR com até 10 casas e sem ruído de ponto flutuante', () => {
  assert.equal(text('0,1+0,2'), '0,3')
  assert.equal(text('1/3'), '0,3333333333')
  assert.equal(text('10/4'), '2,5')
  assert.equal(text('1000000*3'), '3.000.000')
  assert.equal(text('0-0'), '0')
  assert.equal(text('-0'), '0', 'nunca "-0"')
  assert.equal(text('-0,00000000001'), '0', 'arredondar para zero também não deixa "-0"')
})

test('conta: espaços em qualquer lugar', () => {
  assert.equal(num('  2 +  3 * ( 4 - 1 ) '), 11)
})

test('conta: incompleta devolve a dica de exemplo', () => {
  for (const source of ['', '   ', '2+', '2*', '(2+3', '2^', '-', '2,', '(']) {
    assert.equal(fails(source), 'incomplete', `"${source}"`)
  }
  assert.equal(CALC_MESSAGES.incomplete, 'ex.: = 12*3,5')
  assert.equal(calculate('2+').message, 'ex.: = 12*3,5')
})

test('conta: expressão errada (não incompleta) é inválida', () => {
  for (const source of ['2 3', ')', '2+)', '*2', '2**3', '()', '2)(3', '1.2.3', '2(3)', '%', '2%3']) {
    assert.equal(fails(source), 'invalid', `"${source}"`)
  }
})

test('conta: divisão por zero tem mensagem própria', () => {
  assert.equal(fails('1/0'), 'zero')
  assert.equal(fails('0/0'), 'zero')
  assert.equal(fails('5/(3-3)'), 'zero')
  assert.equal(fails('1/(1/0)'), 'zero', 'mesmo quando o resto da conta "salvaria" o resultado')
  assert.equal(fails('0^-1'), 'zero')
  assert.equal(calculate('1/0').message, 'Não dá para dividir por zero')
})

test('conta: resultado que não cabe (Infinity) e raiz de negativo não viram texto', () => {
  assert.equal(fails('9^9^9^9'), 'range')
  assert.equal(fails('10^400'), 'range')
  assert.equal(fails('(-8)^0,5'), 'invalid')
})

test('conta: texto malicioso é recusado (nunca eval)', () => {
  const evil = [
    'constructor',
    'constructor.constructor("return 1")()',
    'alert(1)',
    'process.exit()',
    '1;process.exit()',
    '__proto__',
    'globalThis',
    '`${1+1}`',
    '"a"+"b"',
    '1+1//',
    '2*(3+require("fs"))',
    'Math.PI',
    'this',
    '2e3',
  ]
  for (const source of evil) assert.equal(fails(source), 'invalid', `"${source}"`)
  // nada do que foi digitado vazou para o ambiente
  assert.equal(globalThis.__calc_pwned, undefined)
})

test('conta: conta enorme é recusada sem estourar a pilha', () => {
  assert.equal(fails('('.repeat(CALC_MAX_LENGTH + 5)), 'invalid')
  assert.equal(fails('('.repeat(80) + '1' + ')'.repeat(80) + '+'), 'incomplete')
  assert.equal(num('('.repeat(90) + '1' + ')'.repeat(90)), 1)
})

// ---------- prefixos ----------

test('prefixos: sem prefixo = apps, "=" = conta, ">" = comandos, "/" = arquivos', () => {
  assert.deepEqual(parseLauncherQuery('code'), { kind: 'apps', text: 'code' })
  assert.deepEqual(parseLauncherQuery('= 2,5*4'), { kind: 'calc', text: ' 2,5*4' })
  assert.deepEqual(parseLauncherQuery('=2+2'), { kind: 'calc', text: '2+2' })
  assert.deepEqual(parseLauncherQuery('>jogo'), { kind: 'commands', text: 'jogo' })
  assert.deepEqual(parseLauncherQuery('> jogo'), { kind: 'commands', text: ' jogo' })
  assert.deepEqual(parseLauncherQuery('/relat'), { kind: 'files', text: 'relat' })
})

test('prefixos: espaços antes do prefixo não atrapalham; ">" e "=" sozinhos', () => {
  assert.equal(parseLauncherQuery('  = 1+1').kind, 'calc')
  assert.equal(parseLauncherQuery('  >').kind, 'commands')
  assert.equal(parseLauncherQuery('>').text, '')
  assert.equal(parseLauncherQuery('=').kind, 'calc')
  assert.equal(parseLauncherQuery('').kind, 'apps')
  assert.equal(parseLauncherQuery('a=b').kind, 'apps', 'só vale no começo')
})

// ---------- comandos ----------

const WIN = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 't', caps: {} }
// O que o host Linux manda (notch2/linux/capabilities.js): sem Avell, sem barra do Windows
const LINUX = {
  platform: 'linux',
  shell: 'electron',
  hostVersion: 't',
  caps: { avell: false, fps: false, claudeDesktop: false, taskbar: false, appBar: true, dockTop: false, dockThumbs: false, dockBadges: false, startup: false, background: false, winKey: false, tray: false, docker: false, work: false, printer: false, wifiJoin: true, perMonitorDpi: false, fileSearch: false, bluetooth: true, dock: true, gameMode: true, gpu: false, aiChat: true },
}
const ALL_MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true, printer: true }
const ctx = (over = {}) => ({ caps: WIN, modules: ALL_MODULES, game: false, layout: 'notch', powerAvailable: true, muted: false, ...over })
const ids = (list) => list.map((c) => c.id)

test('comandos: "> " lista todos os disponíveis, na ordem da tabela', () => {
  const list = searchCommands(ctx(), '')
  assert.deepEqual(ids(list), ids(availableCommands(ctx())))
  assert.ok(list.length >= 15)
  assert.equal(new Set(ids(list)).size, list.length, 'ids únicos')
  assert.ok(list.every((c) => c.label && c.hint !== undefined))
})

test('comandos: o filtro acha por rótulo e por palavra-chave, sem acento e sem maiúscula', () => {
  assert.ok(ids(searchCommands(ctx(), 'jogo')).includes('game.toggle'))
  assert.ok(ids(searchCommands(ctx(), 'JOGO')).includes('game.toggle'))
  assert.ok(ids(searchCommands(ctx(), 'reiniciar')).includes('notch.reopen'))
  assert.ok(ids(searchCommands(ctx(), 'travar')).includes('windows.lock'), 'palavra-chave')
  assert.ok(ids(searchCommands(ctx(), 'configuracoes')).includes('windows.settings'))
  assert.deepEqual(ids(searchCommands(ctx(), 'zzzzz')), [])
})

test('comandos: busca de várias palavras (todas precisam aparecer)', () => {
  assert.ok(ids(searchCommands(ctx(), 'ligar jogo')).includes('game.toggle'))
  assert.ok(ids(searchCommands(ctx(), 'modo jogo')).includes('game.toggle'))
  assert.deepEqual(ids(searchCommands(ctx(), 'jogo banana')), [])
})

test('comandos: o melhor casamento vem primeiro (começo do rótulo > palavra > contém)', () => {
  assert.equal(searchCommands(ctx(), 'jogo')[0].id, 'game.toggle')
  assert.equal(searchCommands(ctx(), 'avell')[0].id.startsWith('avell.'), true)
  // "tela": palavra de "Bloquear a tela" e de "Recortar a tela"; mesma nota, fica a ordem da tabela
  assert.deepEqual(ids(searchCommands(ctx(), 'tela')).slice(0, 2), ['windows.lock', 'windows.snip'])
  // começa com o texto (4) vem antes de só ter a palavra (3): "virar" abre os dois "Virar ..."
  assert.equal(searchCommands(ctx({ layout: 'notch' }), 'virar')[0].id, 'layout.dock')
})

test('comandos: rótulo do Modo Jogo muda com o estado', () => {
  const off = searchCommands(ctx({ game: false }), 'jogo').find((c) => c.id === 'game.toggle')
  const on = searchCommands(ctx({ game: true }), 'jogo').find((c) => c.id === 'game.toggle')
  assert.equal(off.label, 'Ligar Modo Jogo')
  assert.equal(on.label, 'Desligar Modo Jogo')
})

test('comandos: layout mostra só o outro modo', () => {
  assert.ok(ids(searchCommands(ctx({ layout: 'notch' }), '')).includes('layout.dock'))
  assert.ok(!ids(searchCommands(ctx({ layout: 'notch' }), '')).includes('layout.notch'))
  assert.ok(ids(searchCommands(ctx({ layout: 'dock' }), '')).includes('layout.notch'))
  assert.ok(!ids(searchCommands(ctx({ layout: 'dock' }), '')).includes('layout.dock'))
})

test('comandos: sem a capacidade dock, "virar dock" some (e "virar notch" continua no dock)', () => {
  const noDock = { ...WIN, caps: { dock: false } }
  assert.ok(!ids(searchCommands(ctx({ caps: noDock }), '')).includes('layout.dock'))
  assert.ok(ids(searchCommands(ctx({ caps: noDock, layout: 'dock' }), '')).includes('layout.notch'), 'quem já está no dock sempre pode voltar')
})

test('comandos: conjunto Linux (sem Avell, sem taskbar, sem Impressora 3D)', () => {
  // o host Linux manda work e printer false: o módulo fica indisponível (modules.ts: ligado E com a capacidade)
  const list = ids(searchCommands(ctx({ caps: LINUX, modules: { ...ALL_MODULES, printer: false, work: false }, powerAvailable: false }), ''))
  assert.ok(!list.includes('printer.open'), 'Impressora 3D só no Windows')
  assert.ok(!list.some((id) => id.startsWith('power.')), 'sem leitura do modo de energia')
  assert.ok(!list.some((id) => id.startsWith('avell.')), 'sem Avell')
  assert.ok(list.includes('game.toggle'), 'gameMode existe no Linux')
  assert.ok(list.includes('layout.dock'), 'dock existe no Linux')
  for (const id of ['windows.lock', 'windows.taskmgr', 'windows.snip', 'windows.settings']) assert.ok(list.includes(id), id + ' tem equivalente no launch.js do Linux')
  assert.ok(list.includes('sound.mute'))
  assert.ok(list.includes('notch.reopen'))
  // nada que dependa da barra do Windows
  assert.ok(!list.some((id) => id.startsWith('taskbar')))
})

test('comandos: Avell só com a capacidade avell', () => {
  assert.ok(ids(searchCommands(ctx(), 'turbo')).includes('avell.turbo'))
  assert.deepEqual(ids(searchCommands(ctx({ caps: { ...WIN, caps: { avell: false } } }), 'turbo')), [])
  assert.deepEqual(ids(availableCommands(ctx())).filter((id) => id.startsWith('avell.')).sort(), ['avell.balance', 'avell.office', 'avell.turbo'])
})

test('comandos: modo de energia só quando o host lê o modo (powerAvailable)', () => {
  assert.deepEqual(ids(availableCommands(ctx({ powerAvailable: true }))).filter((id) => id.startsWith('power.')).sort(), ['power.balanced', 'power.efficiency', 'power.performance'])
  assert.deepEqual(ids(availableCommands(ctx({ powerAvailable: false }))).filter((id) => id.startsWith('power.')), [])
})

test('comandos: módulo desligado esconde o que depende dele', () => {
  const off = (m) => ({ ...ALL_MODULES, [m]: false })
  assert.ok(!ids(availableCommands(ctx({ modules: off('printer') }))).includes('printer.open'))
  assert.ok(!ids(availableCommands(ctx({ modules: off('queue') }))).includes('queue.open'))
  assert.ok(!ids(availableCommands(ctx({ modules: off('agents') }))).includes('agents.open'))
  assert.ok(!ids(availableCommands(ctx({ modules: off('agenda') }))).includes('calendar.open'))
  assert.ok(ids(availableCommands(ctx())).includes('printer.open'))
  // Avisos e Ajustes não dependem de módulo
  assert.ok(ids(availableCommands(ctx({ modules: Object.fromEntries(Object.keys(ALL_MODULES).map((k) => [k, false])) }))).includes('notices.open'))
})

test('comandos: silenciar muda para reativar', () => {
  assert.equal(searchCommands(ctx({ muted: false }), 'som').find((c) => c.id === 'sound.mute').label, 'Silenciar o som')
  assert.equal(searchCommands(ctx({ muted: true }), 'som').find((c) => c.id === 'sound.mute').label, 'Reativar o som')
})

test('sugestões sem prefixo: só com 2+ letras, no máximo 3, só bom casamento', () => {
  assert.equal(APP_SUGGESTION_MAX, 3)
  assert.deepEqual(suggestCommands(ctx(), 'j'), [], '1 letra: nada')
  assert.deepEqual(suggestCommands(ctx(), ' j '), [], 'espaços não contam como letra')
  assert.deepEqual(suggestCommands(ctx(), ''), [])
  assert.ok(ids(suggestCommands(ctx(), 'jo')).includes('game.toggle'), '2 letras: já sugere')
  // "mo" abre "Ligar Modo Jogo" e os "Energia: ..." só pela palavra-chave de modo: no máximo 3 de qualquer jeito
  assert.ok(suggestCommands(ctx(), 'en').length <= 3)
  assert.equal(searchCommands(ctx(), 'en').length > 3, true, 'com ">" aparecem todos')
  assert.equal(suggestCommands(ctx(), 'en').length, 3, 'sem prefixo: corta em 3')
  // "contém" no meio da palavra não vale sem prefixo (muito ruído): "odo" está dentro de "Modo"
  assert.deepEqual(suggestCommands(ctx(), 'odo'), [])
  assert.ok(ids(searchCommands(ctx(), 'odo')).includes('game.toggle'), 'mas com ">" vale')
  // iniciais: "lmj" = Ligar Modo Jogo
  assert.ok(ids(suggestCommands(ctx(), 'lmj')).includes('game.toggle'))
  // sem o que casar, nada: a lista de apps fica sozinha
  assert.deepEqual(suggestCommands(ctx(), 'visual studio'), [])
})

test('apps: a busca de apps continua igual (regressão)', () => {
  const apps = [
    { id: '1', name: 'Visual Studio Code', icon: 'a' },
    { id: '2', name: 'Calculator', icon: 'b' },
    { id: '3', name: 'Configurações', icon: 'c' },
  ]
  assert.deepEqual(searchApps(apps, 'vsc').map((a) => a.id), ['1'])
  assert.deepEqual(searchApps(apps, 'configuracoes').map((a) => a.id), ['3'])
  assert.deepEqual(searchApps(apps, '').map((a) => a.id), [])
})

test('comandos: a lista traz id, rótulo e dica de cada comando, sem repetição de id', () => {
  const seen = new Set()
  for (const c of LAUNCHER_COMMANDS) {
    assert.ok(!seen.has(c.id), 'id repetido: ' + c.id)
    seen.add(c.id)
    assert.ok(typeof c.label === 'string' || typeof c.label === 'function')
    assert.ok(Array.isArray(c.keywords))
  }
})

// Energia pelo notch (parte 2): comandos de sistema só com ">", contagem e hibernar dependem do host
const SYS = ['system.sleep', 'system.hibernate', 'system.restart', 'system.shutdown', 'system.signout', 'notch.quit']
const withHost = (over = {}) => ctx({ hibernate: true, countdown: true, ...over })

test('energia: com ">" aparecem Suspender, Hibernar, Reiniciar, Desligar, Sair e Fechar o notch (nesta ordem, no fim da tabela)', () => {
  const list = ids(searchCommands(withHost(), ''))
  assert.deepEqual(list.filter((id) => SYS.includes(id)), SYS)
  assert.deepEqual(list.slice(-SYS.length), SYS)
  const byId = Object.fromEntries(searchCommands(withHost(), '').map((c) => [c.id, c]))
  assert.equal(byId['system.shutdown'].label, 'Desligar o computador')
  assert.equal(byId['system.signout'].label, 'Sair da conta')
  assert.equal(byId['notch.quit'].label, 'Fechar o notch')
})

test('energia: "desl" com ">" acha Desligar; sem ">" não sugere Desligar (nem nenhum comando de energia)', () => {
  assert.equal(searchCommands(withHost(), 'desl')[0].id, 'system.shutdown')
  for (const q of ['desl', 'des', 'susp', 'hib', 'reini', 'sair', 'fechar', 'fe', 'logout', 'shutdown']) {
    assert.deepEqual(ids(suggestCommands(withHost(), q)).filter((id) => SYS.includes(id)), [], q + ' sem ">"')
  }
})

test('energia: Hibernar só com a capacidade; contagem ausente esconde Reiniciar, Desligar e Sair (a busca não tem segundo clique)', () => {
  assert.ok(!ids(availableCommands(ctx())).includes('system.hibernate'), 'host sem a chave hibernate')
  assert.ok(ids(availableCommands(withHost())).includes('system.hibernate'))
  assert.ok(!ids(availableCommands(withHost({ hibernate: false }))).includes('system.hibernate'))
  const semContagem = ids(availableCommands(withHost({ countdown: false })))
  for (const id of ['system.restart', 'system.shutdown', 'system.signout']) assert.ok(!semContagem.includes(id), id)
  for (const id of ['system.sleep', 'notch.quit']) assert.ok(semContagem.includes(id), id)
})

test('energia: no Linux o rótulo é "Sair da sessão"; "sair" com ">" acha Sair antes de Fechar o notch, e "Bloquear" continua achando por "sair"', () => {
  const linux = withHost({ caps: LINUX })
  assert.equal(searchCommands(linux, 'sessao').find((c) => c.id === 'system.signout').label, 'Sair da sessão')
  const sair = ids(searchCommands(withHost(), 'sair'))
  assert.ok(sair.includes('system.signout'))
  assert.ok(!sair.includes('notch.quit'), '"sair" nunca leva a fechar o notch')
  assert.deepEqual(sair.slice(0, 2), ['windows.lock', 'system.signout'], 'Bloquear (palavra-chave "sair", como antes) e a contagem de Sair')
  assert.ok(ids(searchCommands(withHost(), 'fechar')).includes('notch.quit'))
})

test('energia: o hook manda powerAsk, launch (sleep e hibernate) e quit; mensagens novas nunca saem do celular', () => {
  const hook = fs.readFileSync(new URL('../../src/hooks/use-launcher-commands.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  for (const [id, call] of [
    ['system.sleep', "deviceActions.launch('sleep')"],
    ['system.hibernate', "deviceActions.launch('hibernate')"],
    ['system.restart', "send({ type: 'powerAsk', action: 'restart' })"],
    ['system.shutdown', "send({ type: 'powerAsk', action: 'shutdown' })"],
    ['system.signout', "send({ type: 'powerAsk', action: 'signout' })"],
    ['notch.quit', "send({ type: 'quit' })"],
  ]) assert.ok(hook.includes(`case '${id}':\n        return ${call}`), id)
  assert.match(hook, /hibernate: canHibernate\(capabilities\), countdown: can\(capabilities, 'powerCountdown'\)/)
})
