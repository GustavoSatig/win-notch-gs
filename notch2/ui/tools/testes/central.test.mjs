// Central › Organização (parte 1: uma regra só para os botões): ordem e filtro das pílulas, grade de 3 colunas, folhas na coluna da direita,
// Esc que volta nas telas, e Modo avião e Projetar de volta na fileira (parte 1b).
// Parte 2 (cartão Sistema com nome em tudo): `toolRows` (as ferramentas de cada linha), energia no topo do cartão, números em 2 colunas, legenda "Conexões",
// Gerenciador de Tarefas e Captura de tela continuam na linha "Windows ↗". Rodar (em notch2/ui): node --test tools/testes/central.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const c = await import('../../src/lib/central.ts')

const read = (rel) => fs.readFileSync(new URL(`../../src/${rel}`, import.meta.url), 'utf8')
const devicePanel = read('components/device-panel.tsx')
const quickToggles = read('components/quick-toggles.tsx')
const quickSheets = read('components/quick-sheets.tsx')
const noteTab = read('components/note-tab.tsx')
const pillsHook = read('hooks/use-connection-pills.ts')
const cells = read('components/system-cells.tsx')

test('quickPillIds: Modo avião, Hotspot, Projetar, Tailscale e VPN, nessa ordem; Tailscale e VPN só com o que a máquina tem', () => {
  assert.deepEqual(c.quickPillIds({ quick: true, tailscale: true, vpn: true }), ['airplane', 'hotspot', 'display', 'tailscale', 'vpn'])
  assert.deepEqual(c.quickPillIds({ quick: true, tailscale: true, vpn: false }), ['airplane', 'hotspot', 'display', 'tailscale'])
  assert.deepEqual(c.quickPillIds({ quick: true, tailscale: false, vpn: true }), ['airplane', 'hotspot', 'display', 'vpn'])
  assert.deepEqual(c.quickPillIds({ quick: true, tailscale: false, vpn: false }), ['airplane', 'hotspot', 'display'])
})

test('quickPillIds: sem a capacidade quickSettings (Linux, celular) nenhuma pílula, mesmo com Tailscale e VPN', () => {
  assert.deepEqual(c.quickPillIds({ quick: false, tailscale: true, vpn: true }), [])
  assert.deepEqual(c.quickPillIds({ quick: false, tailscale: false, vpn: false }), [])
})

test('isEditableTarget: campo de texto cuida do Esc; botão e nada em foco não', () => {
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) assert.equal(c.isEditableTarget({ tagName }), true, tagName)
  assert.equal(c.isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true)
  assert.equal(c.isEditableTarget({ tagName: 'DIV', isContentEditable: false }), false)
  assert.equal(c.isEditableTarget({ tagName: 'BUTTON' }), false)
  assert.equal(c.isEditableTarget({ tagName: 'BODY' }), false)
  assert.equal(c.isEditableTarget(null), false)
  assert.equal(c.isEditableTarget(undefined), false)
})

test('grade: as pílulas usam as mesmas 3 colunas iguais dos blocos (fileiras do SizedGroup), sem col-span nem proporção própria', () => {
  assert.match(quickToggles, /<SizedGroup\s+group="connections"[\s\S]*part="quick-toggles"/)
  assert.match(devicePanel, /<SizedGroup\s+group="tiles"/, 'os blocos também usam as fileiras de 3 colunas')
  assert.match(read('lib/control-layout.ts'), /tiles: \{ cols: 3, rows: 1[^}]*gap: 8/)
  assert.match(read('lib/control-layout.ts'), /connections: \{ cols: 3, rows: 2[^}]*gap: 8/)
  assert.equal(/col-span/.test(quickToggles), false, 'nada de col-span')
  assert.equal(/1fr_1\.35fr_1\.15fr/.test(quickToggles + devicePanel), false, 'sem a proporção antiga da fileira')
  assert.equal(/narrow/.test(quickToggles), false, 'sem o modo estreito: cada pílula é uma coluna')
  assert.match(pillsHook, /quickPillIds\(\{ quick, tailscale: canTailscale, vpn: showVpn \}\)/, 'as pílulas à mostra vêm de um hook só (o ControlsCard e o QuickToggles usam as mesmas)')
})

test('pílula de 30 px e bloco de 44 px: os dois únicos tamanhos', () => {
  // cada um é o MÍNIMO (cresce com a sobra de altura: pílula até 40, bloco até 64)
  assert.match(quickToggles, /min-h-\[30px\][^`]*rounded-full/)
  assert.match(devicePanel, /min-h-\[44px\][^`]*rounded-2xl/)
  assert.equal(/\bh-7\b/.test(quickToggles), false, 'a altura antiga de 28 px saiu')
})

test('um ícone só para "mais detalhes": ChevronRight; ChevronUp, Settings2 e SlidersHorizontal saíram', () => {
  for (const [name, src] of [['device-panel', devicePanel], ['quick-toggles', quickToggles], ['quick-sheets', quickSheets]]) {
    for (const gone of ['ChevronUp', 'Settings2', 'SlidersHorizontal']) assert.equal(src.includes(gone), false, `${gone} em ${name}`)
  }
  assert.match(quickToggles, /ChevronRight/)
  // Wi-Fi, Bluetooth, Modo Jogo e o botão do Som: todos com a seta
  assert.equal((devicePanel.match(/<ChevronRight size=\{16\} \/>/g) ?? []).length, 4)
})

test('a seta abre o detalhe numa divisória de 28 px; VPN leva a seta dentro, sem divisória e sem aria-pressed', () => {
  assert.match(quickToggles, /absolute inset-y-0 right-0 grid w-7 place-items-center border-l transition \$\{tile \? 'rounded-r-2xl' : 'rounded-r-full'\}/)
  assert.match(quickToggles, /aria-pressed=\{opensSheet \|\| opensScreen \? undefined : on\}/)
  assert.match(quickToggles, /aria-haspopup=\{opensSheet \? popup : undefined\}/)
  assert.match(quickToggles, /popup = 'dialog'/, 'padrão: caixa de diálogo; o Projetar diz que é uma lista (menu)')
  assert.match(quickToggles, /opensScreen\n?\s*onClick/, 'a pílula VPN abre uma tela: sem aria-haspopup nem folha')
  // o corpo da pílula é o 1º button do invólucro data-part (as cenas usam "> button")
  assert.match(quickToggles, /<div className="relative grid min-w-0" data-part=\{part\}>\s*<button/)
})

test('folhas: PanelSheet por createPortal na coluna da direita, sem fechar por clique fora e sem cobrir os controles', () => {
  assert.match(quickToggles, /import \{ createPortal \} from 'react-dom'/)
  assert.match(quickToggles, /import \{ PanelSheet \} from '\.\/panel-sheet'/)
  for (const title of ['Zona Wi-Fi', 'Projetar', 'Desligar o Tailscale']) assert.ok(quickToggles.includes(`<PanelSheet title="${title}"`), title)
  assert.equal(quickToggles.includes('<PanelSheet title="VPNs"'), false, 'a VPN não abre mais folha: abre a tela de VPNs')
  assert.equal((quickToggles.match(/createPortal\(/g) ?? []).length, 3, 'Hotspot, Projetar e a confirmação do Tailscale')
  assert.equal(/pointerdown/.test(quickToggles), false, 'sem fechar por clique fora (o portal não está dentro da fileira)')
  assert.equal(/POPOVER|bottom-\[calc\(100%\+6px\)\]/.test(quickToggles + quickSheets), false, 'nada abre para cima por cima dos sliders')
  // o conteúdo mantém os papéis e o data-part de antes
  assert.match(quickSheets, /role="dialog" aria-label="Hotspot"/)
  assert.equal(quickSheets.includes('aria-label="VPNs"'), false)
  assert.match(quickSheets, /role="menu" aria-label="Projetar"/)
  assert.match(quickSheets, /role="menuitemradio"/)
  assert.match(quickSheets, /role="alertdialog" aria-label="Desligar o Tailscale"/)
  assert.match(quickSheets, /data-part="hotspot-password"/)
})

test('suporte da folha: só no PC, em cima do cartão Sistema, e vazio não pega o mouse', () => {
  assert.match(devicePanel, /const \[sheetHost, setSheetHost\] = useState<HTMLElement \| null>\(null\)/)
  assert.match(devicePanel, /<div ref=\{setSheetHost\} data-part="sheet-host" className="pointer-events-none absolute inset-0 z-20 \[&>\*\]:pointer-events-auto" \/>/)
  assert.match(devicePanel, /\{remote \? \(\s*systemCard\s*\) : \(/, 'no celular o cartão fica sem o suporte')
  assert.match(devicePanel, /<QuickToggles edit=\{edit\} pills=\{connections\} sheetHost=\{sheetHost\} onOpenVpn=\{onOpenVpn\} \/>/)
  // a fileira (com a legenda "Conexões") só entra com a capacidade quickSettings e com ao menos uma pílula no grupo (tudo escondido, ou uma só que subiu para os blocos: o título some junto)
  assert.match(devicePanel, /\{canQuick && connections\.length > 0 && \(\s*<div className="flex flex-col" data-part="connections-group"[^>]*>\s*<GroupTitle>Conexões<\/GroupTitle>\s*<QuickToggles/)
})

test('gancho da tela de VPNs: onOpenVpn nos dois componentes e no note-tab; a pílula chama a tela (no celular não há pílula)', () => {
  assert.match(devicePanel, /onOpenVpn\?: \(\) => void/)
  assert.match(quickToggles, /onOpenVpn\?: \(\) => void/)
  assert.match(quickToggles, /closeSheet\(\)\s*onOpenVpn\?\.\(\)/)
  assert.match(pillsHook, /Boolean\(onOpenVpn\)/, 'sem o gancho a pílula não aparece')
  assert.match(noteTab, /onOpenVpn=\{remote \? undefined : \(\) => setView\('vpn'\)\}/)
  assert.match(noteTab, /if \(view === 'vpn'\) return <VpnView onBack=\{back\} onTyping=\{onTyping\} \/>/)
})

test('Esc nas telas: useEscBack no note-tab, antes de qualquer retorno, só fora da tela principal', () => {
  assert.match(noteTab, /import \{ useEscBack \} from '\.\.\/hooks\/use-esc-back'/)
  // na config do Modo Jogo o Esc fecha antes a escolha de app (gameEsc); nas outras telas volta direto
  assert.match(noteTab, /useEscBack\(view !== 'main', view === 'game' \? \(\) => \(gameEsc\.current\?\.\(\) \? undefined : back\(\)\) : back\)/)
  assert.ok(noteTab.indexOf('useEscBack(') < noteTab.indexOf("if (view === 'game') return"), 'hook antes dos retornos (ordem dos hooks)')
  const hook = read('hooks/use-esc-back.ts')
  assert.match(hook, /onSurfaceEvent\('keydown', onKey, true\)/, 'captura, como o PanelSheet, nas duas janelas')
  assert.match(hook, /isEditableTarget\(activeElementAny\(\)\)/)
  assert.match(hook, /stopImmediatePropagation\(\)/)
})

test('textos preservados (as cenas e o celular dependem deles)', () => {
  for (const text of [
    'Rede: cabo, Wi-Fi, ping e Tailscale',
    'Bluetooth: aparelhos pareados e bateria',
    'Configurar o Modo Jogo',
    'Som: saída, microfone e apps',
    'Hotspot: rede, conectados e senha',
    'Hotspot: detalhes',
  ]) assert.ok((devicePanel + quickToggles).includes(text), text)
  assert.match(devicePanel, /title=\{`\$\{label\}: \$\{detail\}`\}/, 'o bloco continua com "Wi-Fi: …", "Bluetooth: …", "Modo Jogo: …"')
  for (const part of ['quick-toggles', 'airplane-toggle', 'hotspot-toggle', 'display-toggle', 'tailscale-toggle', 'vpn-toggle']) assert.ok(quickToggles.includes(`"${part}"`), part)
  assert.match(quickToggles, /title=\{`Tailscale: \$\{view\.hint\}`\}/)
  assert.match(quickToggles, /title=\{`VPN: \$\{vpnPillDetail\(vpnItems, vpnInfo\.connections\)\}`\}/)
  assert.match(quickToggles, /label="VPN"/)
})

test('Modo avião e Projetar voltaram à fileira (as pílulas, a folha e o hook); o cartão Sistema não os tem', () => {
  for (const part of ['label="Modo avião"', 'label="Projetar"', 'setAirplane', 'project(mode)', 'MonitorUp', 'DisplaySheetBody']) assert.ok(quickToggles.includes(part), `${part} em quick-toggles`)
  assert.ok(quickSheets.includes('DISPLAY_MODES'), 'a folha lista os 4 modos')
  for (const gone of ['Modo avião', 'Projetar', 'setAirplane', 'DISPLAY_MODES', 'MonitorUp']) assert.equal(devicePanel.includes(gone), false, `${gone} em device-panel`)
  // a pílula de Modo avião só liga e desliga (sem seta); a de Projetar abre a folha inteira e nunca acende
  assert.match(quickToggles, /part="display-toggle"\s+tile=\{tile\}\s+on=\{false\}/)
  assert.match(quickToggles, /part="display-toggle"[\s\S]*?opensSheet\s+popup="menu"/)
  const airplanePill = quickToggles.match(/part="airplane-toggle"[\s\S]*?\n\s*\/>/)?.[0] ?? ''
  assert.ok(airplanePill.includes('setAirplane') && !airplanePill.includes('opensSheet') && !airplanePill.includes('onDetail'), 'Modo avião: só liga e desliga')
  const hook = read('hooks/use-quick-settings.ts')
  assert.deepEqual([...hook.matchAll(/action: '(\w+)'/g)].map((m) => m[1]).sort(), ['airplane', 'display', 'hotspot'])
  // o contrato do host não muda: a mensagem quick ainda traz os dois e o quickAction ainda os aceita
  const messages = read('contracts/messages.ts')
  assert.match(messages, /action: 'airplane' \| 'hotspot'; on: boolean/)
  assert.match(messages, /action: 'display'; mode: DisplayMode/)
})

// ---------- Parte 2: cartão Sistema com nome em tudo ----------

const NONE = { remote: false, hasAvell: false, canAvell: false, canBackground: false, docker: false, printer: false, phone: false, keyboard: false }
const ALL = { remote: false, hasAvell: true, canAvell: true, canBackground: true, docker: true, printer: true, phone: true, keyboard: true }

test('toolRows: no PC com tudo, a linha do notch é 2º plano, Docker, Impressora, Celular e teclado; a do Windows é Config., Gerenciador, Captura, Bloquear e Avell (5 e 5)', () => {
  const rows = c.toolRows(ALL)
  assert.deepEqual(rows, { notch: ['background', 'docker', 'printer', 'phone', 'keyboard'], windows: ['settings', 'taskmgr', 'snip', 'lock', 'avell'] })
  assert.equal(rows.notch.length, rows.windows.length, 'as duas linhas têm 5 células')
})

test('toolRows: sem nada ligado sobram Config., Gerenciador, Captura e Bloquear (a linha do notch fica vazia)', () => {
  assert.deepEqual(c.toolRows(NONE), { notch: [], windows: ['settings', 'taskmgr', 'snip', 'lock'] })
})

test('toolRows: no celular só Bloquear, Docker e Impressora, mesmo com tudo ligado (sem janelas do Windows, sem telas só do PC)', () => {
  assert.deepEqual(c.toolRows({ ...ALL, remote: true }), { notch: ['docker', 'printer'], windows: ['lock'] })
  assert.deepEqual(c.toolRows({ ...NONE, remote: true }), { notch: [], windows: ['lock'] })
  assert.deepEqual(c.toolRows({ ...NONE, remote: true, docker: true }), { notch: ['docker'], windows: ['lock'] })
  assert.deepEqual(c.toolRows({ ...NONE, remote: true, printer: true }), { notch: ['printer'], windows: ['lock'] })
})

test('toolRows: Avell só com o app instalado E a capacidade avell', () => {
  assert.equal(c.toolRows({ ...NONE, hasAvell: true, canAvell: true }).windows.includes('avell'), true)
  assert.equal(c.toolRows({ ...NONE, hasAvell: true, canAvell: false }).windows.includes('avell'), false)
  assert.equal(c.toolRows({ ...NONE, hasAvell: false, canAvell: true }).windows.includes('avell'), false)
  assert.equal(c.toolRows({ ...NONE }).windows.includes('avell'), false)
})

test('toolRows: teclado só no PC e só com layouts para mostrar', () => {
  assert.deepEqual(c.toolRows({ ...NONE, keyboard: true }).notch, ['keyboard'])
  assert.deepEqual(c.toolRows({ ...NONE, keyboard: false }).notch, [])
  assert.deepEqual(c.toolRows({ ...NONE, keyboard: true, remote: true }).notch, [])
})

test('toolRows: Segundo plano só com a capacidade background (e nunca no celular)', () => {
  assert.deepEqual(c.toolRows({ ...NONE, canBackground: true }).notch, ['background'])
  assert.deepEqual(c.toolRows({ ...NONE, canBackground: false }).notch, [])
  assert.deepEqual(c.toolRows({ ...NONE, canBackground: true, remote: true }).notch, [])
})

test('toolRows: Gerenciador de Tarefas e Captura de tela aparecem no PC depois de Config. e antes de Bloquear, em qualquer combinação (e nunca no celular)', () => {
  const keys = Object.keys(NONE)
  for (let mask = 0; mask < 1 << keys.length; mask++) {
    const caps = Object.fromEntries(keys.map((k, i) => [k, Boolean(mask & (1 << i))]))
    const { notch, windows } = c.toolRows(caps)
    const where = JSON.stringify(caps)
    if (caps.remote) {
      assert.deepEqual(windows, ['lock'], where)
    } else {
      assert.deepEqual(windows.slice(0, 4), ['settings', 'taskmgr', 'snip', 'lock'], where)
      assert.equal(windows.length <= 5, true, `no máximo 5 células em ${where}`)
    }
    // nenhuma ferramenta da linha do notch cai na do Windows, e a ordem dentro de cada linha é sempre a mesma, sem repetir
    assert.deepEqual(notch, ['background', 'docker', 'printer', 'phone', 'keyboard'].filter((id) => notch.includes(id)), where)
    assert.deepEqual(windows, ['settings', 'taskmgr', 'snip', 'lock', 'avell'].filter((id) => windows.includes(id)), where)
  }
})

test('cartão Sistema: a energia sobe para o topo (antes dos números e das ferramentas) e sai do cartão de controles', () => {
  const controlsCard = devicePanel.slice(devicePanel.indexOf('function ControlsCard('), devicePanel.indexOf('// Metade direita de um bloco'))
  assert.equal(/<Segmented/.test(controlsCard), false, 'o cartão da esquerda não tem mais a energia')
  assert.equal(/usePlatform|useCan\('avell'\)/.test(controlsCard), false)
  const system = devicePanel.slice(devicePanel.indexOf('function SystemCard('))
  const power = system.indexOf('<PowerSection')
  assert.ok(power > 0 && power < system.indexOf('data-part="stats"') && system.indexOf('data-part="stats"') < system.indexOf('<Tools'), 'energia, números e ferramentas, nessa ordem')
  // a regra de quando aparece não mudou: Windows ou powerMode lido; Modo Avell com a capacidade e o app
  assert.match(system, /label="Energia"/)
  assert.match(system, /label="Modo Avell"/)
  assert.match(system, /powerKind\(c, canAvell, usePlatform\(\)\)/) // a regra mora em lib/control-layout.ts (testada em controle-editavel.test.mjs)
  assert.match(system, /busy=\{Boolean\(c\?\.avell\?\.busy \|\| c\?\.gameMode\.busy\)\}/)
  // o título do grupo vira "Trocando…"; a pílula tem botões de 24 px
  assert.match(devicePanel, /<GroupTitle busy=\{busy\}>\{busy \? 'Trocando…' : label\}<\/GroupTitle>/)
  assert.match(devicePanel, /flex h-6 flex-1 items-center justify-center gap-1\.5 rounded-full/)
})

test('legenda "Conexões" na esquerda: só com a capacidade quickSettings (no celular não aparece), no mesmo estilo dos outros títulos', () => {
  assert.equal(devicePanel.split('<GroupTitle>Conexões</GroupTitle>').length - 1, 1)
  assert.match(devicePanel, /const canQuick = useCan\('quickSettings'\)/)
  const at = devicePanel.indexOf('<GroupTitle>Conexões</GroupTitle>')
  assert.ok(at > devicePanel.indexOf('function ControlsCard(') && at < devicePanel.indexOf('function SystemCard('))
})

test('um gap só no cartão Sistema: 4 px entre colunas, fileiras e grupos, sem gap-x, gap-y nem outro valor', () => {
  assert.match(cells, /export const GAP = 'gap-1'/)
  const system = devicePanel.slice(devicePanel.indexOf('function SystemCard('))
  assert.match(system, /card flex min-h-0 min-w-0 flex-col py-2\.5 \$\{GAP\} \$\{remote \? 'shrink-0' : 'card-scroll'\}/)
  assert.match(system, /grid shrink-0 grid-cols-2 \$\{GAP\} \$\{remote \? '' : '\[&>:last-child:nth-child\(odd\)\]:col-span-2'\}`/, 'o número sozinho na última linha ocupa as duas colunas (só no PC)')
  assert.match(system, /<div className=\{`flex shrink-0 flex-col \$\{GAP\}`\} data-part="tools">/)
  assert.equal(system.includes('mt-auto'), false, 'as ferramentas ficam logo depois dos números (sem colar no rodapé)')
  assert.equal((system.match(/grid grid-cols-5 \$\{GAP\}/g) ?? []).length, 2, 'as duas grades de ferramentas')
  // nada de outro espaçamento no cartão (o gap-px do botão é o respiro de 1 px entre o ícone e o nome)
  assert.equal(/\bgap-[xy]-|\bgap-(2|3|5|6)\b|gap-2\.5|gap-1\.5/.test(system), false)
  assert.equal(/justify-around|justify-between/.test(system), false)
})

test('ícones do cartão Sistema: todos de 14 px (números, energia, ferramentas, acessórios, raio)', () => {
  assert.match(cells, /export const SYSTEM_ICON = 14/)
  const system = devicePanel.slice(devicePanel.indexOf('// Modo de desempenho da Avell'))
  assert.equal(/size=\{(1[0-9]|[0-9])\}/.test(system), false, 'nenhum tamanho solto')
  assert.equal((system.match(/size=\{SYSTEM_ICON\}/g) ?? []).length, 21, '3 do Modo Avell + 3 da energia + 5 dos números + 10 das ferramentas')
  const acc = read('components/accessories.tsx')
  assert.equal((acc.match(/size=\{SYSTEM_ICON\}/g) ?? []).length, 4, 'ícone do tipo e raio do acessório + ícone e raio da célula do celular')
})

test('títulos de grupo: um componente só (10 px, 14 px de linha com o respiro), usado em Conexões, energia, Telas e Windows ↗', () => {
  assert.match(cells, /mb-0\.5 truncate text-\[10px\] leading-3 \$\{warn \? 'text-amber-300' : busy \? 'text-white\/70' : 'text-white\/40'\}/)
  assert.equal((devicePanel.match(/<GroupTitle[ >]/g) ?? []).length, 4)
  assert.match(devicePanel, /<GroupTitle>Telas<\/GroupTitle>/)
  assert.match(devicePanel, /<GroupTitle warn=\{launchNotice !== null\}>\{launchNotice \?\? windowsTitle\}<\/GroupTitle>/) // o aviso "app não achado" ocupa o lugar do título por 5 s
  assert.match(devicePanel, /platform === 'windows' \? 'Windows ↗' : 'Sistema ↗'/)
  // ninguém mais escreve um título à mão
  assert.equal(/text-\[10px\] leading-\[14px\]/.test(devicePanel), false)
})

test('números: uma célula só para CPU, RAM, GPU, VRAM, Bateria e acessórios (rótulo à esquerda, valor à direita, barra de 3 px); a bateria mostra só o %', () => {
  const stats = devicePanel.slice(devicePanel.indexOf('const statCells'), devicePanel.indexOf('<Tools\r\n') > 0 ? devicePanel.indexOf('<Tools\r\n') : devicePanel.indexOf('<Tools\n'))
  assert.ok(stats.indexOf('label="Bateria"') < stats.indexOf('<AccessoryCell'), 'acessórios depois da bateria, nas células que sobram')
  assert.equal(/<Stat\b/.test(devicePanel), false, 'não há mais uma célula só do device-panel')
  assert.equal((stats.match(/<StatCell/g) ?? []).length, 5)
  assert.match(stats, /value=\{bat \? `\$\{bat\.pct\}%` : s \? 'sem bateria' : '–'\}/)
  assert.match(stats, /title=\{bat \? `Bateria: \$\{bat\.pct\}%\$\{bat\.charging \? ' · carregando' : bat\.plugged \? ' · na tomada' : ''\}` : undefined\}/)
  // a célula: ícone e nome à esquerda, valor à direita, linha de 15 px e barra de 3 px (19 px no total); a 2ª coluna ganha a divisória
  assert.match(cells, /flex items-center gap-1 text-\[11\.5px\] leading-\[15px\]/)
  assert.match(cells, /min-w-0 truncate font-medium text-white\/70/)
  assert.match(cells, /ml-auto flex shrink-0 items-center gap-0\.5 pl-1 font-medium tabular-nums/)
  assert.match(cells, /mt-px h-\[3px\] overflow-hidden rounded-full/)
  assert.match(cells, /even:border-l even:border-white\/\[0\.07\] even:pl-2/)
  const acc = read('components/accessories.tsx')
  assert.match(acc, /export function AccessoryCell/)
  assert.equal((acc.match(/<StatCell/g) ?? []).length, 3, 'com e sem bateria usam a mesma célula, e a do celular também')
  assert.match(acc, /export function PhoneBatteryCell/)
  assert.match(acc, /part="phone-battery"/)
  assert.ok(devicePanel.indexOf('<AccessoryCell') < devicePanel.indexOf('<PhoneBatteryCell'), 'a célula do celular vem depois dos acessórios')
  assert.match(acc, /part="accessory"/)
  assert.match(acc, /label=\{KIND_LABEL\[d\.kind\]\}/)
  assert.equal(/AccessoryRow/.test(acc + devicePanel), false, 'a linha de chips antiga saiu')
})

test('ferramentas: 2 grupos de 5 colunas iguais, célula de 32 px com ícone de 14 px e nome de 10 px curto; os title de antes ficam', () => {
  assert.match(devicePanel, /grid grid-cols-5 \$\{GAP\}`\} data-part="tools-notch"/)
  assert.match(devicePanel, /grid grid-cols-5 \$\{GAP\}`\} data-part="tools-windows"/)
  assert.match(devicePanel, /relative flex h-8 min-w-0 flex-col items-center justify-center gap-px rounded-xl/)
  assert.match(devicePanel, /block max-w-full truncate text-\[10px\] leading-\[11px\] tracking-tight/)
  // nomes curtos; a seta ↗ saiu dos botões e foi para o título do grupo
  for (const label of ['2º plano', 'Docker', 'Impressora', 'Celular', 'Config.', 'Tarefas', 'Captura', 'Bloquear', 'Avell']) assert.ok(devicePanel.includes(`label="${label}"`), label)
  assert.equal(/label="[^"]*↗/.test(devicePanel), false, 'sem seta nos botões')
  assert.match(devicePanel, /label=\{kbCurrent\?\.label \?\? '–'\}/, 'o rótulo do teclado é o layout (US / ABNT)')
  for (const title of ['Segundo plano: o que abre com o Windows e o que está rodando', 'Docker: containers e imagens', 'Impressora 3D: falta configurar', "'Impressora 3D'", 'Celular: mandar o texto copiado', 'Bloquear o note', 'Avell Custom Control']) assert.ok(devicePanel.includes(title), title)
  assert.match(devicePanel, /`Teclado: \$\{kbCurrent\.label\} \(\$\{kbCurrent\.name\}\)\$\{kbNext \? ` · clique para \$\{kbNext\.label\}` : ''\}`/)
  // pontos da impressora e do celular e o gancho das cenas
  assert.match(devicePanel, /dot=\{printerDot\}/)
  assert.match(devicePanel, /dot=\{phoneDot\}\s*phoneOpen/)
  assert.match(devicePanel, /data-phone-open=\{phoneOpen \? '' : undefined\}/)
  // as ferramentas vêm de toolRows e ninguém mais filtra por conta própria
  assert.match(devicePanel, /toolRows\(\{/)
  assert.match(devicePanel, /arrangeGroup\('screens', rows\.notch, edit\.layout, edit\.editing\)/) // a ordem e o que fica escondido vêm do desenho salvo
  assert.match(devicePanel, /arrangeGroup\('windows', rows\.windows, edit\.layout, edit\.editing\)/)
})

test('Gerenciador de Tarefas e Captura de tela continuam na tela (linha Windows ↗, ícones de antes); o Segundo plano fica no grupo das telas do notch', () => {
  // os dois ícones de antes (Atividade e Tesoura) e os launch de antes; os atalhos soltos e o chip de teclado antigos não voltam
  assert.match(devicePanel, /case 'taskmgr':\s*return <ToolButton key=\{id\} icon=\{<Activity size=\{SYSTEM_ICON\} \/>\} label="Tarefas" title=\{buttonTitle\('taskmgr', buttonApps\.taskmgr\)\} onClick=\{\(\) => actions\.launch\('taskmgr'\)\}/)
  assert.match(devicePanel, /case 'snip':\s*return <ToolButton key=\{id\} icon=\{<Scissors size=\{SYSTEM_ICON\} \/>\} label="Captura" title=\{buttonTitle\('snip', buttonApps\.snip\)\} onClick=\{\(\) => actions\.launch\('snip'\)\}/)
  for (const gone of ['SHORTCUTS', 'KeyboardChip']) assert.equal(devicePanel.includes(gone), false, gone)
  assert.match(devicePanel, /<ToolButton key=\{id\} icon=\{<ListChecks size=\{SYSTEM_ICON\} \/>\} label="2º plano"[^>]*onClick=\{onOpenBackground\}/)
  assert.equal(/sc\.target/.test(devicePanel), false, 'o Segundo plano não depende mais de outro botão')
  // o host e o launcher seguem aceitando os dois
  const device = read('lib/device.ts')
  assert.match(device, /'taskmgr' \| 'snip'/)
  const launcher = read('lib/launcher.ts')
  assert.ok(launcher.includes("id: 'windows.taskmgr'") && launcher.includes("id: 'windows.snip'"), 'comandos > Gerenciador de tarefas e > Recortar a tela')
})

test('Config., Gerenciador, Captura, Bloquear e Avell chamam o mesmo launch de antes', () => {
  assert.match(devicePanel, /onClick=\{\(\) => actions\.launch\('settings'\)\}/)
  assert.match(devicePanel, /onClick=\{\(\) => actions\.launch\('taskmgr'\)\}/)
  assert.match(devicePanel, /onClick=\{\(\) => actions\.launch\('snip'\)\}/)
  assert.match(devicePanel, /onClick=\{\(\) => actions\.launch\('lock'\)\}/)
  assert.match(devicePanel, /onClick=\{\(\) => actions\.launch\('avell'\)\}/)
  assert.match(devicePanel, /onClick=\{\(\) => kbNext && actions\.keyboardLayout\(kbNext\.id\)\}/)
})

test('o cartão Sistema rola por dentro no PC (card-scroll), para o caso do Avell com 2 ou mais acessórios; no celular não rola', () => {
  assert.match(devicePanel, /\$\{remote \? 'shrink-0' : 'card-scroll'\}/)
  // cada grupo e a grade de números não encolhem (o que passar rola, não amassa)
  assert.match(devicePanel, /data-part="power"/)
  assert.ok(devicePanel.includes('flex shrink-0 flex-col" data-part="power"'))
})
