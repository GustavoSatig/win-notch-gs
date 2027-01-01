// Arrumação dos Ajustes (AR1 e AR2), Ajustes enxutos (Organizar o notch, parte 1) e Organização das abas (partes 4 e 5): páginas com pai (Uso da IA é aba de Claude,
// Módulos é aba de Geral, Indicadores e Estilo são abas de Aparência, Tela e Atalhos são abas de Celular), página Dock, índice da busca com capacidades, a opção do chip de uso só em Indicadores
// e o aviso das teclas de volume em Teclado
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { SETTING_IDS, SETTINGS_PAGES, navPages, navOwner, pageTabs, withHiddenChildren } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings, firstResult } = await import('../../src/lib/settings-index.ts')
const { normalizeSettings } = await import('../../src/lib/settings.ts')

test('navPages: 8 páginas, Aparência (O que aparece, Modo, Estilo, Perfis); sem Uso da IA, Módulos, Modo, Estilo, Perfis, Tela e Atalhos (abas de outra) e sem Indicadores (virou a tela O que aparece)', () => {
  const ids = navPages([]).map((p) => p.id)
  assert.deepEqual(ids, ['general', 'items', 'neko', 'dock', 'keys', 'claude', 'phone', 'about'])
  assert.equal(ids.length, 8)
  assert.ok(!ids.includes('modules') && !ids.includes('usage') && !ids.includes('mode') && !ids.includes('style') && !ids.includes('profiles') && !ids.includes('phoneRemote') && !ids.includes('shortcuts'))
  assert.equal(SETTINGS_PAGES.find((p) => p.id === 'items')?.label, 'Aparência')
  assert.equal(SETTINGS_PAGES.find((p) => p.id === 'mode')?.label, 'Modo')
  assert.ok(!SETTINGS_PAGES.some((p) => p.id === 'closed'), 'a página Indicadores saiu')
})

test('navPages: as escondidas saem (Teclado sem a tecla Win e sem o aviso de volume, Dock sem o dock)', () => {
  assert.ok(!navPages(['keys']).some((p) => p.id === 'keys'))
  assert.equal(navPages(['keys']).length, 7)
  assert.ok(!navPages(['dock']).some((p) => p.id === 'dock'))
  assert.deepEqual(navPages(['dock']).map((p) => p.id).slice(0, 3), ['general', 'items', 'neko'])
  assert.equal(navPages(['keys', 'dock']).length, 6)
  assert.equal(navPages().length, 8, 'sem argumento: nenhuma escondida')
})

test('navOwner: Uso da IA acende Claude, Módulos acende Geral, Modo e Estilo acendem Aparência; as outras acendem a si mesmas', () => {
  assert.equal(navOwner('usage'), 'claude')
  assert.equal(navOwner('mode'), 'items')
  assert.equal(navOwner('style'), 'items')
  assert.equal(navOwner('claude'), 'claude')
  assert.equal(navOwner('modules'), 'general')
  assert.equal(navOwner('phoneRemote'), 'phone')
  assert.equal(navOwner('shortcuts'), 'phone')
  assert.equal(navOwner('general'), 'general')
  for (const p of SETTINGS_PAGES.filter((p) => !p.parent)) assert.equal(navOwner(p.id), p.id)
})

test('pageTabs: Claude e Uso da IA têm as mesmas duas abas; Geral e Módulos também; as outras páginas não têm', () => {
  assert.deepEqual(pageTabs('usage').map((p) => p.id), ['claude', 'usage'])
  assert.deepEqual(pageTabs('claude').map((p) => p.id), ['claude', 'usage'])
  assert.equal(pageTabs('claude')[0].tabLabel, 'Integração')
  assert.deepEqual(pageTabs('general').map((p) => p.id), ['general', 'modules'])
  assert.deepEqual(pageTabs('modules').map((p) => p.id), ['general', 'modules'])
  assert.equal(pageTabs('general')[0].tabLabel, 'Geral')
  assert.equal(pageTabs('modules')[1].label, 'Módulos')
  assert.equal(SETTINGS_PAGES.find((p) => p.id === 'modules')?.parent, 'general')
  // Aparência: O que aparece | Modo | Estilo | Perfis (a primeira aba usa o tabLabel da mãe, as outras o rótulo)
  for (const page of ['items', 'mode', 'style', 'profiles']) assert.deepEqual(pageTabs(page).map((p) => p.id), ['items', 'mode', 'style', 'profiles'], page)
  assert.equal(pageTabs('style')[0].tabLabel, 'O que aparece')
  assert.equal(pageTabs('style')[1].label, 'Modo')
  assert.equal(pageTabs('style')[2].label, 'Estilo')
  assert.equal(pageTabs('style')[3].label, 'Perfis')
  // Celular: Conexão | Tela | Atalhos (a primeira aba usa o tabLabel da mãe)
  for (const page of ['phone', 'phoneRemote', 'shortcuts']) assert.deepEqual(pageTabs(page).map((p) => p.id), ['phone', 'phoneRemote', 'shortcuts'], page)
  assert.equal(pageTabs('phone')[0].tabLabel, 'Conexão')
  assert.equal(pageTabs('phone')[1].label, 'Tela')
  assert.equal(pageTabs('phone')[2].label, 'Atalhos')
  for (const p of ['dock', 'keys', 'neko', 'about']) assert.deepEqual(pageTabs(p), [], p)
})

test('pageTabs com páginas escondidas e withHiddenChildren: a mãe escondida leva as filhas, e uma aba só não vira barra de abas', () => {
  assert.deepEqual(pageTabs('items', ['profiles']).map((p) => p.id), ['items', 'mode', 'style'], 'host sem perfis')
  assert.deepEqual(pageTabs('items', ['style', 'profiles']).map((p) => p.id), ['items', 'mode'])
  assert.deepEqual(pageTabs('items', ['mode', 'style', 'profiles']), [], 'sobra só a mãe: sem abas')
  assert.deepEqual(pageTabs('claude', ['usage']), [])
  assert.deepEqual(pageTabs('general', []).map((p) => p.id), ['general', 'modules'])
  assert.deepEqual([...withHiddenChildren(['items'])].sort(), ['items', 'mode', 'profiles', 'style'])
  assert.deepEqual(withHiddenChildren(['dock']), ['dock'])
  assert.deepEqual(withHiddenChildren([]), [])
  assert.deepEqual([...withHiddenChildren(['claude', 'keys'])].sort(), ['claude', 'keys', 'usage'])
  // Celular: sem Atalhos sobram Conexão e Tela; sem Tela e sem Atalhos (só o Tailscale) não há barra de abas; a mãe escondida leva as duas filhas
  assert.deepEqual(pageTabs('phone', ['shortcuts']).map((p) => p.id), ['phone', 'phoneRemote'])
  assert.deepEqual(pageTabs('phone', ['phoneRemote']).map((p) => p.id), ['phone', 'shortcuts'])
  assert.deepEqual(pageTabs('phone', ['phoneRemote', 'shortcuts']), [])
  assert.deepEqual([...withHiddenChildren(['phone'])].sort(), ['phone', 'phoneRemote', 'shortcuts'])
  assert.deepEqual(withHiddenChildren(['shortcuts']), ['shortcuts'])
  // a busca deixa de mostrar as linhas das filhas de uma mãe escondida
  assert.ok(!searchSettings('faixa', withHiddenChildren(['items'])).entries.some((e) => e.page === 'items' || e.page === 'mode'))
})

test('busca na Aparência: "faixa" acha os closed.*, "modo" abre primeiro os botões de modo da tela O que aparece, "cor do humor" vai ao Neko e "estilo" acha os style.*', () => {
  const faixa = searchSettings('faixa').entries.map((e) => e.id)
  for (const id of SETTING_IDS.filter((id) => id.startsWith('closed.'))) assert.ok(faixa.includes(id), id)
  assert.equal(firstResult('modo')?.id, 'items.profile')
  assert.ok(searchSettings('modo').entries.some((e) => e.id === 'mode.layout'), 'os quadros de variante continuam achando por "modo"')
  assert.equal(firstResult('cor do humor')?.id, 'neko.color')
  const estilo = searchSettings('estilo').entries.map((e) => e.id)
  for (const id of SETTING_IDS.filter((id) => id.startsWith('style.'))) assert.ok(estilo.includes(id), id)
  // as linhas do Modo achadas por "modo" são as mesmas de antes (nenhum id mudou de página)
  for (const id of ['mode.dockEdge', 'mode.hideTaskbar', 'mode.reserve']) assert.ok(searchSettings('modo').entries.some((e) => e.id === id), id)
  assert.equal(SETTINGS_INDEX.find((e) => e.id === 'closed.thin')?.page, 'mode')
  assert.equal(SETTINGS_INDEX.find((e) => e.id === 'closed.time')?.page, 'items')
  assert.equal(SETTINGS_INDEX.find((e) => e.id === 'style.limit')?.page, 'style')
})

test('SETTING_IDS e o índice da busca têm os mesmos ids, e cada entrada aponta para uma página que existe', () => {
  const indexIds = SETTINGS_INDEX.map((e) => e.id)
  assert.deepEqual([...indexIds].sort(), [...SETTING_IDS].sort())
  assert.equal(new Set(SETTING_IDS).size, SETTING_IDS.length, 'sem id repetido')
  const pages = new Set(SETTINGS_PAGES.map((p) => p.id))
  for (const e of SETTINGS_INDEX) assert.ok(pages.has(e.page), `${e.id}: página ${e.page}`)
})

test('busca: linha que depende de capacidade ausente não vira resultado; com a capacidade, acha', () => {
  const without = (cap) => (c) => c !== cap
  assert.equal(searchSettings('miniaturas', [], without('dockThumbs')).entries.length, 0)
  assert.ok(searchSettings('miniaturas').entries.some((e) => e.id === 'dock.thumbnails'))
  assert.equal(searchSettings('selo', [], without('dockBadges')).entries.filter((e) => e.id === 'dock.notifications').length, 0)
  assert.ok(searchSettings('selo').entries.some((e) => e.id === 'dock.notifications'))
  // bandeja: a linha do dock e a do Win+B dependem de `tray`
  const noTray = searchSettings('bandeja', [], without('tray')).entries.map((e) => e.id)
  assert.ok(!noTray.includes('dock.tray') && !noTray.includes('dock.trayMenu') && !noTray.includes('keys.tray'))
  assert.ok(searchSettings('bandeja').entries.some((e) => e.id === 'keys.tray'))
  // sem `dock` nenhuma opção do dock é resultado; Modo (quadros) continua
  const noDock = searchSettings('dock', [], without('dock')).entries.map((e) => e.id)
  assert.ok(!noDock.some((id) => ['dock.openApps', 'dock.openFirst', 'dock.status', 'dock.date', 'mode.dockEdge'].includes(id)))
  assert.ok(noDock.includes('mode.layout'))
  // a barra do Windows e a reserva de espaço também dependem de capacidade
  assert.ok(!searchSettings('barra', [], without('taskbar')).entries.some((e) => e.id === 'mode.hideTaskbar'))
  assert.ok(!searchSettings('reservar', [], without('appBar')).entries.some((e) => e.id === 'mode.reserve'))
})

test('busca: linha travada de capacidade comum (FPS, módulos) continua nos resultados', () => {
  assert.ok(searchSettings('fps', [], (c) => c !== 'fps').entries.some((e) => e.id === 'closed.fps'))
})

test('busca: Embaixo/No topo e Reservar espaço apontam para os quadros quando a linha não está na tela; as linhas da página Dock não precisam de fallback', () => {
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  for (const id of ['mode.dockEdge', 'mode.reserve']) assert.equal(byId[id].fallback, 'mode.layout', id)
  assert.equal(byId['mode.layout'].fallback, undefined)
  // exceção: a linha de Notificações por app só existe com o selo ligado, então cai na linha do selo
  for (const e of SETTINGS_INDEX.filter((e) => e.page === 'dock' && e.id !== 'dock.notifApps')) assert.equal(e.fallback, undefined, e.id)
  // as fichas de itens que o modo atual pode não ter (dock só em Só dock e Os dois; Segundos só no menu da Hora) caem nos botões de modo ou na ficha da Hora
  for (const id of ['dock.tray', 'items.windows', 'items.apps', 'items.trayMenu', 'items.desktop', 'items.bell']) assert.equal(byId[id].fallback, 'items.profile', id)
  assert.equal(byId['closed.seconds'].fallback, 'closed.time')
  // o fallback existe como ajuste e fica na mesma página
  for (const e of SETTINGS_INDEX.filter((e) => e.fallback)) assert.equal(byId[e.fallback].page, e.page)
})

test('chip de uso: só uma chave (closed.usage); a busca devolve ela e não usage.showClosed', () => {
  assert.ok(!SETTING_IDS.includes('usage.showClosed'))
  const ids = searchSettings('chip uso').entries.map((e) => e.id)
  assert.ok(ids.includes('closed.usage'))
  assert.ok(!ids.includes('usage.showClosed'))
  assert.equal(searchSettings('barrinhas').entries.filter((e) => e.label.toLowerCase().includes('uso')).length, 1)
  assert.equal(firstResult('chip uso')?.id, 'closed.usage')
})

test('firstResult respeita a capacidade', () => {
  assert.equal(firstResult('miniaturas')?.id, 'dock.thumbnails')
  assert.equal(firstResult('miniaturas', [], (c) => c !== 'dockThumbs'), undefined)
  assert.equal(firstResult('no topo', [], (c) => c !== 'dockTop')?.id !== 'mode.dockEdge', true)
})

test('as palavras do uso continuam achando as linhas que ficaram na aba Uso da IA', () => {
  assert.equal(searchSettings('niveis').entries[0]?.id, 'usage.levels')
  assert.equal(searchSettings('statusline').entries.some((e) => e.id === 'claude.statusLine'), true)
  assert.equal(SETTINGS_PAGES.find((p) => p.id === 'usage')?.parent, 'claude')
})

test('página Dock: os ids dock.* são da página dock, menos status, bandeja e data (fichas da tela O que aparece), e as linhas do dock saíram de Modo', () => {
  const dockIds = SETTING_IDS.filter((id) => id.startsWith('dock.'))
  assert.deepEqual(dockIds, ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.notifications', 'dock.notifApps', 'dock.status', 'dock.tray', 'dock.trayMenu', 'dock.date', 'dock.autoHide', 'dock.magnify'])
  for (const id of dockIds) assert.equal(SETTINGS_INDEX.find((e) => e.id === id)?.page, ['dock.status', 'dock.tray', 'dock.date'].includes(id) ? 'items' : 'dock', id)
  const modeIds = SETTING_IDS.filter((id) => id.startsWith('mode.'))
  assert.deepEqual(modeIds, ['mode.layout', 'mode.dockEdge', 'mode.hideTaskbar', 'mode.reserve'])
  for (const id of modeIds) assert.equal(SETTINGS_INDEX.find((e) => e.id === id)?.page, 'mode', id)
  assert.deepEqual(pageTabs('dock'), [], 'a página Dock não tem abas')
})

test('Notificações por app: a busca leva à linha nova, que depende do selo e cai na linha do selo se estiver escondida', () => {
  assert.equal(searchSettings('associar').entries[0]?.id, 'dock.notifApps')
  assert.equal(searchSettings('whatsapp').entries[0]?.id, 'dock.notifApps')
  const entry = SETTINGS_INDEX.find((e) => e.id === 'dock.notifApps')
  assert.deepEqual(entry.caps, ['dock', 'dockBadges'])
  assert.equal(entry.fallback, 'dock.notifications')
  assert.equal(searchSettings('associar', [], (c) => c !== 'dockBadges').entries.length, 0)
})

test('página Dock: sem a capacidade dock a página some e a busca não leva a ela', () => {
  const noDock = (c) => c !== 'dock'
  assert.ok(!searchSettings('abertos primeiro', ['dock'], noDock).entries.some((e) => e.page === 'dock'))
  assert.equal(searchSettings('abertos primeiro').entries[0]?.id, 'dock.openFirst')
  assert.equal(searchSettings('data', [], (c) => c !== 'dock').entries.some((e) => e.id === 'dock.date'), false)
  // a página Dock aparece como resultado pelo nome da página
  assert.ok(searchSettings('dock').entries.some((e) => e.id === 'dock.status'))
})

test('página Dock: as chaves salvas continuam as mesmas (nada renomeado nas configurações)', () => {
  const settings = normalizeSettings({})
  assert.deepEqual(Object.keys(settings), ['size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'sound', 'keyOsd', 'wheelVolume', 'mic', 'askKeys', 'screenshotCard', 'focusMinutes', 'focusBreak', 'quiet', 'hideTaskbar', 'desktopClick', 'meetingAlerts', 'autoQueue', 'usageAlerts', 'usageAccounts', 'usageAutoRefresh', 'neko', 'dock', 'winKey', 'modules', 'packs', 'phone', 'api', 'shortcuts', 'style', 'look', 'control', 'buttonApps', 'surfaceItems'])
  assert.deepEqual(Object.keys(settings.dock), ['openApps', 'reserve', 'reserveNeko', 'status', 'date', 'thumbnails', 'notifications', 'openFirst', 'tray', 'trayMenu', 'edge', 'autoHide', 'magnify', 'browserTabs'])
})

test('aviso das teclas de volume: sai de Geral e vira keys.volume em Teclado; a busca "volume" leva a ele', () => {
  assert.ok(!SETTING_IDS.includes('general.keyOsd'))
  assert.ok(SETTING_IDS.includes('keys.volume'))
  const entry = SETTINGS_INDEX.find((e) => e.id === 'keys.volume')
  assert.equal(entry.page, 'keys')
  assert.deepEqual(entry.caps, ['keyOsd'])
  assert.equal(firstResult('volume')?.id, 'keys.volume')
  assert.equal(searchSettings('teclas de volume').entries[0]?.id, 'keys.volume')
  assert.equal(searchSettings('osd').entries[0]?.id, 'keys.volume')
  // sem a capacidade keyOsd a linha não é resultado (a busca por "volume" cai na roda do mouse e, sem ela também, nos ícones de status do dock)
  assert.ok(!searchSettings('volume', [], (c) => c !== 'keyOsd').entries.some((e) => e.id === 'keys.volume'))
  assert.equal(firstResult('volume', [], (c) => c !== 'keyOsd')?.id, 'general.wheelVolume')
  assert.equal(firstResult('volume', [], (c) => c !== 'keyOsd' && c !== 'volumeStep')?.id, 'dock.status')
  // a página Geral ficou com os ajustes do dia a dia
  const general = SETTING_IDS.filter((id) => id.startsWith('general.'))
  assert.deepEqual(general, ['general.size', 'general.openPanel', 'general.packs', 'general.focus', 'general.meetings', 'general.screenshots', 'general.wheelVolume', 'general.windowsFocus'])
})

test('foco, pausa e Foco do Windows: faixas, padrão de quem não tem a chave e a linha que some no Linux', () => {
  const old = normalizeSettings({ focusMinutes: 50 })
  assert.deepEqual([old.focusMinutes, old.focusBreak, old.quiet], [50, 5, { windowsFocus: true }], 'host antigo: 5 min de pausa e segue o Foco do Windows')
  const s = normalizeSettings({ focusMinutes: 35, focusBreak: 12, quiet: { windowsFocus: false } })
  assert.deepEqual([s.focusMinutes, s.focusBreak, s.quiet], [35, 12, { windowsFocus: false }])
  for (const [minutes, pause] of [[4, 0], [121, 31], ['50', '5'], [25.5, 1.5], [null, null]]) {
    const bad = normalizeSettings({ focusMinutes: minutes, focusBreak: pause, quiet: null })
    assert.deepEqual([bad.focusMinutes, bad.focusBreak, bad.quiet.windowsFocus], [25, 5, true], `${minutes}/${pause}`)
  }
  assert.equal(firstResult('foco do windows')?.id, 'general.windowsFocus')
  assert.equal(firstResult('pomodoro')?.id, 'general.focus')
  // no Linux não há barra do Windows: a linha some da busca junto com a da tela
  assert.ok(!searchSettings('foco do windows', [], (c) => c !== 'taskbar').entries.some((e) => e.id === 'general.windowsFocus'))
})

test('Som do Claude: general.sound virou claude.sound na página Claude, e a busca "som do claude" leva a ele', () => {
  assert.ok(!SETTING_IDS.includes('general.sound'))
  assert.ok(SETTING_IDS.includes('claude.sound'))
  assert.equal(SETTINGS_INDEX.find((e) => e.id === 'claude.sound')?.page, 'claude')
  assert.equal(firstResult('som do claude')?.id, 'claude.sound')
  assert.equal(firstResult('barulho')?.id, 'claude.sound')
})

test('Celular em abas: as linhas da aba Tela vão para phoneRemote sem fallback; Conexão, Tailscale e Atalhos ficam onde estavam; a busca por "touchpad" abre a Tela', () => {
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  for (const id of ['phone.screen', 'phone.control', 'phone.touchpad', 'phone.mirror']) {
    assert.equal(byId[id].page, 'phoneRemote', id)
    assert.equal(byId[id].fallback, undefined, id)
    assert.deepEqual(byId[id].caps, ['phone'], id)
  }
  for (const id of ['phone.enabled', 'phone.status', 'phone.pair', 'phone.tailscale', 'phone.devices']) assert.equal(byId[id].page, 'phone', id)
  assert.equal(byId['shortcuts.list'].page, 'shortcuts')
  assert.equal(firstResult('touchpad')?.id, 'phone.touchpad')
  assert.equal(navOwner(firstResult('touchpad').page), 'phone')
  assert.equal(SETTINGS_PAGES.find((p) => p.id === 'phoneRemote')?.parent, 'phone')
  // sem a ponte (hidden com phoneRemote e Atalhos) a busca não leva à aba Tela
  assert.equal(searchSettings('touchpad', ['phoneRemote', 'shortcuts']).entries.length, 0)
})

test('status line do Uso: a linha vira link para Claude e continua sendo o fallback de "Consultar o uso sozinho"', () => {
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  assert.equal(byId['usage.statusLine'].page, 'usage')
  assert.equal(byId['usage.autoRefresh'].fallback, 'usage.statusLine')
  assert.equal(byId['claude.statusLine'].page, 'claude')
})

test('Teclado aparece com a tecla Win ou com o aviso de volume: as linhas da Win dependem de winKey, a de volume de keyOsd', () => {
  const keys = SETTINGS_INDEX.filter((e) => e.page === 'keys')
  for (const e of keys) {
    if (e.id === 'keys.volume') assert.deepEqual(e.caps, ['keyOsd'], e.id)
    else if (e.id === 'keys.mic') assert.deepEqual(e.caps, ['micKey'], e.id)
    else if (e.id === 'keys.askKeys') assert.deepEqual(e.caps, ['askKeys'], e.id)
    else assert.ok(e.caps?.includes('winKey'), e.id + ' depende de winKey')
  }
  // host só com o aviso de volume (sem a captura da Win): só a linha de volume sobra na página
  const onlyVolume = (c) => c !== 'winKey' && c !== 'micKey' && c !== 'askKeys'
  assert.equal(searchSettings('win', [], onlyVolume).entries.some((e) => e.page === 'keys' && e.id !== 'keys.volume'), false)
  assert.equal(searchSettings('tecla', [], onlyVolume).entries.filter((e) => e.page === 'keys').map((e) => e.id).join(), 'keys.volume')
  // host só com a Win (sem o aviso): a linha de volume sai
  assert.ok(!searchSettings('tecla', [], (c) => c !== 'keyOsd').entries.some((e) => e.id === 'keys.volume'))
  assert.ok(searchSettings('tecla', [], (c) => c !== 'keyOsd').entries.some((e) => e.id === 'keys.enabled'))
})

test('Módulos é aba de Geral: as 13 linhas continuam em modules.*, com a página que a busca abre sendo a de Módulos', () => {
  const moduleIds = SETTING_IDS.filter((id) => id.startsWith('modules.'))
  assert.equal(moduleIds.length, 13)
  for (const id of moduleIds) assert.equal(SETTINGS_INDEX.find((e) => e.id === id)?.page, 'modules', id)
  assert.equal(firstResult('modulo docker')?.id, 'modules.docker')
  // a coluna acende Geral quando a busca abre uma linha de Módulos
  assert.equal(navOwner(SETTINGS_INDEX.find((e) => e.id === 'modules.docker').page), 'general')
})

test('"Menu da bandeja" (vale nos dois modos, página Dock) e "Ícones da bandeja" (ficha de O que aparece) são linhas diferentes', () => {
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  assert.equal(byId['dock.trayMenu'].label, 'Menu da bandeja')
  assert.equal(byId['dock.tray'].label, 'Ícones da bandeja')
  assert.equal(byId['dock.trayMenu'].page, 'dock')
  assert.equal(searchSettings('menu da bandeja').entries[0]?.id, 'dock.trayMenu')
  // sem a capacidade tray nenhuma das duas é resultado
  const ids = searchSettings('bandeja', [], (c) => c !== 'tray').entries.map((e) => e.id)
  assert.ok(!ids.includes('dock.tray') && !ids.includes('dock.trayMenu'))
})
