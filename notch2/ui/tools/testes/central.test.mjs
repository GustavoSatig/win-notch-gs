// Central › Organização (parte 1: uma regra só para os botões): ordem e filtro das pílulas, grade de 3 colunas, folhas na coluna da direita,
// Esc que volta nas telas, e Modo avião e Projetar de volta na fileira (parte 1b). Rodar (em notch2/ui): node --test tools/testes/central.test.mjs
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

test('grade: as pílulas usam as mesmas 3 colunas iguais dos blocos, sem col-span nem proporção própria', () => {
  assert.match(quickToggles, /className="grid grid-cols-3 gap-2" data-part="quick-toggles"/)
  assert.match(devicePanel, /grid-cols-3/, 'os blocos continuam em 3 colunas')
  assert.equal(/col-span/.test(quickToggles), false, 'nada de col-span')
  assert.equal(/1fr_1\.35fr_1\.15fr/.test(quickToggles + devicePanel), false, 'sem a proporção antiga da fileira')
  assert.equal(/narrow/.test(quickToggles), false, 'sem o modo estreito: cada pílula é uma coluna')
  assert.match(quickToggles, /quickPillIds\(\{ quick: true, tailscale: canTailscale, vpn: showVpn \}\)/)
})

test('pílula de 30 px e bloco de 44 px: os dois únicos tamanhos', () => {
  assert.match(quickToggles, /h-\[30px\][^`]*rounded-full/)
  assert.match(devicePanel, /h-\[44px\][^`]*rounded-2xl/)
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
  assert.match(quickToggles, /absolute inset-y-0 right-0 grid w-7 place-items-center rounded-r-full border-l/)
  assert.match(quickToggles, /aria-pressed=\{opensSheet \? undefined : on\}/)
  assert.match(quickToggles, /aria-haspopup=\{opensSheet \? popup : undefined\}/)
  assert.match(quickToggles, /popup = 'dialog'/, 'padrão: caixa de diálogo; o Projetar diz que é uma lista (menu)')
  assert.match(quickToggles, /opensSheet\n?\s*expanded=\{sheet === 'vpn'\}/)
  // o corpo da pílula é o 1º button do invólucro data-part (as cenas usam "> button")
  assert.match(quickToggles, /<div className="relative grid min-w-0" data-part=\{part\}>\s*<button/)
})

test('folhas: PanelSheet por createPortal na coluna da direita, sem fechar por clique fora e sem cobrir os controles', () => {
  assert.match(quickToggles, /import \{ createPortal \} from 'react-dom'/)
  assert.match(quickToggles, /import \{ PanelSheet \} from '\.\/panel-sheet'/)
  for (const title of ['Zona Wi-Fi', 'Projetar', 'VPNs', 'Desligar o Tailscale']) assert.ok(quickToggles.includes(`<PanelSheet title="${title}"`), title)
  assert.equal((quickToggles.match(/createPortal\(/g) ?? []).length, 4, 'Hotspot, Projetar, VPN e a confirmação do Tailscale')
  assert.equal(/pointerdown/.test(quickToggles), false, 'sem fechar por clique fora (o portal não está dentro da fileira)')
  assert.equal(/POPOVER|bottom-\[calc\(100%\+6px\)\]/.test(quickToggles + quickSheets), false, 'nada abre para cima por cima dos sliders')
  // o conteúdo mantém os papéis e o data-part de antes
  assert.match(quickSheets, /role="dialog" aria-label="Hotspot"/)
  assert.match(quickSheets, /role="dialog" aria-label="VPNs"/)
  assert.match(quickSheets, /role="menu" aria-label="Projetar"/)
  assert.match(quickSheets, /role="menuitemradio"/)
  assert.match(quickSheets, /role="alertdialog" aria-label="Desligar o Tailscale"/)
  assert.match(quickSheets, /data-part="hotspot-password"/)
})

test('suporte da folha: só no PC, em cima do cartão Sistema, e vazio não pega o mouse', () => {
  assert.match(devicePanel, /const \[sheetHost, setSheetHost\] = useState<HTMLElement \| null>\(null\)/)
  assert.match(devicePanel, /<div ref=\{setSheetHost\} data-part="sheet-host" className="pointer-events-none absolute inset-0 z-20 \[&>\*\]:pointer-events-auto" \/>/)
  assert.match(devicePanel, /\{remote \? \(\s*systemCard\s*\) : \(/, 'no celular o cartão fica sem o suporte')
  assert.match(devicePanel, /<QuickToggles sheetHost=\{sheetHost\} onOpenVpn=\{onOpenVpn\} \/>/)
  assert.match(devicePanel, /\{canQuick && <QuickToggles/)
})

test('gancho da tela de VPNs: onOpenVpn nos dois componentes; com ele a pílula chama a tela, sem ele abre a folha', () => {
  assert.match(devicePanel, /onOpenVpn\?: \(\) => void/)
  assert.match(quickToggles, /onOpenVpn\?: \(\) => void/)
  assert.match(quickToggles, /if \(onOpenVpn\) \{\s*closeSheet\(\)\s*onOpenVpn\(\)\s*\} else toggleSheet\('vpn'\)/)
  assert.equal(/onOpenVpn/.test(noteTab), false, 'quem liga o gancho à tela é a fase da tela de VPNs')
})

test('Esc nas telas: useEscBack no note-tab, antes de qualquer retorno, só fora da tela principal', () => {
  assert.match(noteTab, /import \{ useEscBack \} from '\.\.\/hooks\/use-esc-back'/)
  assert.match(noteTab, /useEscBack\(view !== 'main', back\)/)
  assert.ok(noteTab.indexOf('useEscBack(') < noteTab.indexOf("if (view === 'game') return"), 'hook antes dos retornos (ordem dos hooks)')
  const hook = read('hooks/use-esc-back.ts')
  assert.match(hook, /addEventListener\('keydown', onKey, true\)/, 'captura, como o PanelSheet')
  assert.match(hook, /isEditableTarget\(document\.activeElement\)/)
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
  assert.match(quickToggles, /title=\{`VPN: \$\{vpnPillDetail\(vpnItems\)\}`\}/)
  assert.match(quickToggles, /label="VPN"/)
})

test('Modo avião e Projetar voltaram à fileira (as pílulas, a folha e o hook); o cartão Sistema não os tem', () => {
  for (const part of ['label="Modo avião"', 'label="Projetar"', 'setAirplane', 'project(mode)', 'MonitorUp', 'DisplaySheetBody']) assert.ok(quickToggles.includes(part), `${part} em quick-toggles`)
  assert.ok(quickSheets.includes('DISPLAY_MODES'), 'a folha lista os 4 modos')
  for (const gone of ['Modo avião', 'Projetar', 'setAirplane', 'DISPLAY_MODES', 'MonitorUp']) assert.equal(devicePanel.includes(gone), false, `${gone} em device-panel`)
  // a pílula de Modo avião só liga e desliga (sem seta); a de Projetar abre a folha inteira e nunca acende
  assert.match(quickToggles, /part="display-toggle"\s+on=\{false\}/)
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

test('o Segundo plano continua no cartão Sistema, ao lado do Gerenciador de Tarefas (que só sai na parte 2)', () => {
  assert.match(devicePanel, /sc\.target === 'taskmgr' && canBackground/)
  assert.match(devicePanel, /onClick=\{onOpenBackground\}/)
})
