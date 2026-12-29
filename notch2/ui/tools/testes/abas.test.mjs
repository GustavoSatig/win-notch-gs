// Central › Organização (abas do topo): a barra tem no máximo 6 abas, nunca pula com subagente, "Note" virou "Controle" (id `device` igual)
// e os Agentes são uma tela dentro da Agora. Rodar (em notch2/ui): node --test tools/testes/abas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const tabs = await import('../../src/lib/panel-tabs.ts')
const { panelView } = await import('../../src/lib/shell.ts')
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const read = (p) => readFileSync(here(p), 'utf8')

const ALL_ON = { chat: true, work: true, queue: true, apps: true }
const ids = (o) => tabs.visibleTabs(o).map((t) => t.id)

test('barra completa: 6 abas, nesta ordem e com o nome inteiro', () => {
  const all = tabs.visibleTabs({ active: ALL_ON, workConfigured: true })
  assert.deepEqual(
    all.map((t) => [t.id, t.label]),
    [
      ['now', 'Agora'],
      ['queue', 'Fila'],
      ['work', 'Trabalho'],
      ['device', 'Controle'],
      ['apps', 'Apps'],
      ['chat', 'Chat'],
    ],
  )
  assert.ok(all.length <= 6, 'no máximo 6 abas')
  assert.ok(tabs.TABS.length <= 6, 'a lista de abas nunca passa de 6')
})

test('Agentes nunca é aba: não está na lista nem no módulo que liga as abas', () => {
  assert.ok(!tabs.TABS.some((t) => t.id === 'agents'))
  assert.ok(!('agents' in tabs.TAB_MODULE))
  for (const active of [ALL_ON, { chat: false, work: false, queue: false, apps: false }]) {
    for (const workConfigured of [true, false]) assert.ok(!ids({ active, workConfigured }).includes('agents'))
  }
  // a barra só depende dos módulos e da config do trabalho: subagente começando ou terminando não muda nada nela
  assert.deepEqual(ids({ active: ALL_ON, workConfigured: true }), ids({ active: { ...ALL_ON }, workConfigured: true }))
})

test('Trabalho só aparece com a config da máquina E o módulo ligado', () => {
  assert.ok(!ids({ active: ALL_ON, workConfigured: false }).includes('work'))
  assert.ok(!ids({ active: { ...ALL_ON, work: false }, workConfigured: true }).includes('work'))
  assert.ok(ids({ active: ALL_ON, workConfigured: true }).includes('work'))
  // sem a config (Avell): 5 abas
  assert.deepEqual(ids({ active: ALL_ON, workConfigured: false }), ['now', 'queue', 'device', 'apps', 'chat'])
})

test('módulo desligado tira a aba (Chat, Fila, Apps); Agora e Controle ficam sempre', () => {
  assert.deepEqual(ids({ active: { ...ALL_ON, chat: false }, workConfigured: true }), ['now', 'queue', 'work', 'device', 'apps'])
  assert.deepEqual(ids({ active: { ...ALL_ON, queue: false }, workConfigured: true }), ['now', 'work', 'device', 'apps', 'chat'])
  assert.deepEqual(ids({ active: { ...ALL_ON, apps: false }, workConfigured: true }), ['now', 'queue', 'work', 'device', 'chat'])
  assert.deepEqual(ids({ active: { chat: false, work: false, queue: false, apps: false }, workConfigured: true }), ['now', 'device'])
})

test('"Note" virou "Controle", mas o id interno continua `device` (Win+A, notch.open e launcher não mudam)', () => {
  const device = tabs.TABS.find((t) => t.id === 'device')
  assert.equal(device.label, 'Controle')
  assert.ok(!tabs.TABS.some((t) => t.label === 'Note'))
  // o destino do host continua o mesmo id e leva à mesma aba
  assert.deepEqual(panelView('device', true).tab, 'device')
  assert.match(read('../../src/lib/shell.ts'), /export type ShellPart = 'apps' \| 'notices' \| 'device' \| 'tray' \| 'windows'/)
  assert.match(read('../../src/hooks/use-launcher-commands.ts'), /case 'printer\.open':\s*return openPart\('printer'\)/)
})

test('Agentes: destino `agents` abre a Agora com a tela dos Agentes (sem aba)', () => {
  const view = panelView('agents', true)
  assert.equal(view.tab, 'now')
  assert.equal(view.agents, true)
  // nenhum outro destino liga a tela dos Agentes
  for (const target of ['apps', 'tray', 'device', 'notices', 'windows', 'now', 'queue', 'calendar', 'background', 'printer', { settings: 'usage' }]) {
    assert.equal(panelView(target, true).agents, false, `destino ${JSON.stringify(target)}`)
  }
  // a bolinha do notch fechado e `> Agentes` continuam pelo mesmo destino
  assert.match(read('../../src/components/closed-pill.tsx'), /<ChipButton target="agents" label="Subagentes: ver os agentes"/)
  assert.match(read('../../src/hooks/use-launcher-commands.ts'), /case 'agents\.open':\s*return openPart\('agents'\)/)
})

test('painel: barra com data-tab, sem "Trab.", Agentes como tela da Agora aberta pela linha do cartão do Claude', () => {
  const view = read('../../src/components/panel-view.tsx')
  // a barra é o panel-tabs-bar (só ícones, V3): data-tab, title e aria-label com o nome inteiro
  const bar = read('../../src/components/panel-tabs-bar.tsx')
  assert.match(bar, /data-tab=\{t\.id\}/)
  assert.match(bar, /title=\{t\.label\}\s*aria-label=\{t\.label\}/)
  assert.match(view, /<PanelTabsBar\s+tabs=\{tabs\}/)
  assert.ok(!/Trab\./.test(view) && !/Trab\./.test(bar), 'o rótulo de Trabalho nunca é cortado')
  assert.ok(!/activeTab === 'agents'/.test(view) && !/setTab\('agents'\)/.test(view), 'Agentes não é mais aba')
  // clicar numa aba fecha a tela dos Agentes, como fecha a Agenda
  assert.match(view, /onPick=\{\(id\) => \{\s*setTab\(id\)\s*setSettingsOpen\(false\)\s*setCalendarOpen\(false\)\s*setAgentsOpen\(false\)\s*setMediaOpen\(false\)\s*setNotesOpen\(false\)\s*setTasksOpen\(false\)\s*setNoticesOpen\(false\)/)
  // a tela vem depois da Agenda e antes do cartão da Agora; o cartão do Claude abre
  assert.match(view, /case 'calendar':\s*return <CalendarView[\s\S]*?case 'agents':\s*return <AgentsView [\s\S]*?default:/)
  assert.match(read('../../src/lib/panel-size.ts'), /if \(i\.calendar\) return 'calendar'\s*if \(i\.agents\) return 'agents'\s*if \(i\.media\) return 'media'\s*if \(i\.notes\) return 'notes'\s*if \(i\.tasks\) return 'tasks'\s*return 'now'/)
  assert.match(view, /onAgents=\{active\.agents \? \(\) => setAgentsOpen\(true\) : undefined\}/)
  assert.match(view, /<AgentsView [^>]*onBack=\{\(\) => setAgentsOpen\(false\)\}/)
})

test('notch: barra pelo visibleTabs, agentsOpen como o calendarOpen e volta para a Agora se os agentes somem', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.match(notch, /const tabs = visibleTabs\(\{ active, workConfigured: work\.state\.configured \}\)/)
  assert.ok(!/TAB_MODULE|TABS\./.test(notch) && !/t\.id !== 'agents'/.test(notch), 'a barra não filtra mais por subagente')
  assert.match(notch, /const \[agentsOpen, setAgentsOpen\] = useState\(false\)/)
  assert.match(notch, /setAgentsOpen\(view\.agents\)/)
  // fechar o painel e abrir os Ajustes também fecham a tela
  assert.match(notch, /setCalendarOpen\(false\)\s*setAgentsOpen\(false\)\s*setMediaOpen\(false\)\s*setNotesOpen\(false\)\s*setTasksOpen\(false\)\s*setNoticesOpen\(false\)\s*setWindowsOpen\(false\)\s*dismissPeek\(\)/)
  assert.match(notch, /setCalendarOpen\(false\)\s*setAgentsOpen\(false\)\s*setMediaOpen\(false\)\s*setNotesOpen\(false\)\s*setTasksOpen\(false\)\s*setSettingsOpen\(true\)/)
  // sem subagente (ou módulo desligado) a tela não aparece e o estado volta ao fechado
  assert.match(notch, /const agentsShown = agentsOpen && hasAgents && active\.agents/)
  assert.match(notch, /if \(agentsOpen && !agentsShown\) setAgentsOpen\(false\)/)
  assert.match(notch, /agentsOpen=\{agentsShown\}/)
})

test('tela dos Agentes: ‹ volta e Esc volta (em captura, antes do Esc que fecha o notch), sem tomar o Esc de um campo de texto', () => {
  const src = read('../../src/components/agents-view.tsx')
  assert.match(src, /title="Voltar para a Agora \(Esc\)"\s*onClick=\{onBack\}/)
  assert.match(src, /event\.key !== 'Escape' \|\| isEditable\(activeElementAny\(\)\)/)
  assert.match(src, /event\.stopImmediatePropagation\(\)\s*onBack\(\)/)
  assert.match(src, /onSurfaceEvent\('keydown', onKey, true\)/) // vale nas duas janelas de "Os dois"
  assert.match(src, /<AgentsTab \{\.\.\.tab\} lead=\{/)
})

test('textos: nada visível chama a aba de "Note"/"Agentes aba"', () => {
  assert.match(read('../../src/lib/launcher.ts'), /hint: 'Abre os Agentes na aba Agora'/)
  assert.match(read('../../src/lib/launcher.ts'), /hint: 'Abre a Impressora na aba Controle'/)
  assert.match(read('../../src/lib/settings-index.ts'), /Wi-Fi e rede ficam em Controle › Rede/)
  assert.match(read('../../src/components/settings-keys.tsx'), /label="Win\+A → aba Controle"/)
  assert.ok(!/label="(Controle|Ajustes|Gerenciador)"/.test(read('../../src/components/quick-menu.tsx')), 'o menu rápido não tem mais Controle, Ajustes nem Gerenciador')
  assert.match(read('../../src/lib/dock.ts'), /Clique para abrir a aba Controle/)
  assert.ok(!/aba Agentes/.test(read('../../src/lib/modules.ts')), 'o módulo Agentes não fala mais em aba')
  assert.match(read('../../src/lib/modules.ts'), /some a entrada do Docker na aba Controle/)
  assert.match(read('../../../CONTRATOS.md'), /`device` aba Controle/)
})

test('cenas: usam o rótulo Controle e a cena abas-topo existe no slot 112', () => {
  const abas = read('../scenes/abas-topo.mjs')
  assert.match(abas, /PREVIEW_SLOT|112/)
  assert.match(abas, /data-tab/)
  for (const f of ['abas-cabem', 'ai', 'base', 'botoes', 'celular-area', 'celular-envio', 'config-rapidas', 'impressora', 'linux', 'parear-bluetooth', 'som-medidor', 'tailscale', 'vpn']) {
    assert.ok(!/clickText\('Note'/.test(read(`../scenes/${f}.mjs`)), `${f}: ainda clica em "Note"`)
  }
})
