// Mudo do microfone (Usos › Microfone mudo): o ajuste do atalho, o texto do aviso, a regra do chip "Mudo", o comando do launcher e a classificação das mensagens novas
// Rodar (em notch2/ui): node --test tools/testes/microfone.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

globalThis.window = globalThis.window ?? {} // o bridge.ts escolhe o transporte ao carregar (sem host = none)
const mic = await import('../../src/lib/mic.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { searchCommands, availableCommands, LAUNCHER_COMMANDS } = await import('../../src/lib/launcher.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')
const remote = await import('../../src/lib/remote.ts')
const { can } = await import('../../src/lib/capabilities.ts')
const { callActive } = await import('../../src/lib/in-call.ts')
const { SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')

const ids = (list) => list.map((c) => c.id)
const WIN = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 't', caps: {} }
const ALL_MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true, printer: true }
const ctx = (over = {}) => ({ caps: WIN, modules: ALL_MODULES, game: false, layout: 'notch', powerAvailable: true, muted: false, ...over })

test('ajuste: padrão Ctrl+Alt+M; valor estranho ou ausente volta ao padrão; os três valores valem', () => {
  assert.equal(mic.DEFAULT_MIC.hotkey, 'ctrlAltM')
  assert.deepEqual(DEFAULT_SETTINGS.mic, { hotkey: 'ctrlAltM' })
  assert.deepEqual(mic.normalizeMic(undefined), { hotkey: 'ctrlAltM' })
  assert.deepEqual(mic.normalizeMic(null), { hotkey: 'ctrlAltM' })
  assert.deepEqual(mic.normalizeMic({}), { hotkey: 'ctrlAltM' })
  assert.deepEqual(mic.normalizeMic({ hotkey: 'F13' }), { hotkey: 'ctrlAltM' })
  assert.deepEqual(mic.normalizeMic({ hotkey: 7 }), { hotkey: 'ctrlAltM' })
  assert.deepEqual(mic.normalizeMic({ hotkey: 'nenhum' }), { hotkey: 'ctrlAltM' }, 'a interface fala off; nenhum é do config.json do host')
  for (const hotkey of ['off', 'ctrlAltM', 'pause']) assert.deepEqual(mic.normalizeMic({ hotkey }), { hotkey })
  assert.deepEqual(mic.MIC_HOTKEY_OPTIONS.map((o) => o.id), ['ctrlAltM', 'pause', 'off'])
})

test('ajustes do host: sem a chave mic (host antigo) vale o padrão; com a chave, o valor', () => {
  assert.equal(normalizeSettings({}).mic.hotkey, 'ctrlAltM')
  assert.equal(normalizeSettings({ mic: { hotkey: 'pause' } }).mic.hotkey, 'pause')
  assert.equal(normalizeSettings({ mic: { hotkey: 'off' } }).mic.hotkey, 'off')
  assert.equal(normalizeSettings({ mic: { hotkey: 'xyz' } }).mic.hotkey, 'ctrlAltM')
})

test('aviso: o texto segue o estado de verdade, inclusive sem microfone', () => {
  assert.equal(mic.micNoticeText(true), 'Microfone mudo')
  assert.equal(mic.micNoticeText(false), 'Microfone ligado')
  assert.equal(mic.micNoticeText(null), 'Sem microfone')
})

test('chip "Mudo": só com algum app usando o microfone E o sistema mudo (nunca por mudo sozinho, nunca por uso sozinho)', () => {
  assert.equal(mic.showMicChip({ inUse: true, muted: true }), true)
  assert.equal(mic.showMicChip({ inUse: true, muted: false }), false)
  assert.equal(mic.showMicChip({ inUse: false, muted: true }), false, 'mudo esquecido sem ninguém usando não incomoda')
  assert.equal(mic.showMicChip({ inUse: true, muted: null }), false, 'sem leitura ou sem microfone')
  assert.equal(mic.showMicChip({ inUse: false, muted: null }), false)
})

test('chip "Mudo": o teste de microfone do próprio notch não conta como uso (a lista de uso é a mesma da chamada)', () => {
  const using = { mic: [{ name: 'Teams', icon: null }], cam: [] }
  assert.equal(callActive(using, false), true)
  assert.equal(callActive(using, true), false, 'durante o teste do notch o host é quem abre o microfone')
})

test('launcher: "Silenciar o microfone" / "Ligar o microfone" seguem o estado; some sem a capacidade micKey', () => {
  const cmd = LAUNCHER_COMMANDS.find((c) => c.id === 'mic.mute')
  assert.ok(cmd, 'comando mic.mute existe')
  assert.equal(cmd.needs, 'micKey')
  assert.equal(cmd.prefixOnly, undefined, 'também aparece sem o ">" quando a busca casa bem')
  const label = (c) => (typeof cmd.label === 'function' ? cmd.label(c) : cmd.label)
  assert.equal(label(ctx()), 'Silenciar o microfone')
  assert.equal(label(ctx({ micMuted: false })), 'Silenciar o microfone')
  assert.equal(label(ctx({ micMuted: true })), 'Ligar o microfone')
  assert.ok(ids(availableCommands(ctx())).includes('mic.mute'), 'host do Windows (capacidade ausente vale sim)')
  assert.ok(!ids(availableCommands(ctx({ caps: { ...WIN, caps: { micKey: false } } }))).includes('mic.mute'), 'Linux e host sem o atalho')
  assert.deepEqual(ids(searchCommands(ctx(), 'microfone')), ['mic.mute'])
  assert.ok(ids(searchCommands(ctx(), 'mudo')).includes('mic.mute'))
  assert.ok(ids(searchCommands(ctx(), 'mudo')).includes('sound.mute'), 'o mudo da saída de áudio continua lá')
  assert.equal(mic.micCommandLabel(true), 'Ligar o microfone')
  assert.equal(mic.micCommandLabel(false), 'Silenciar o microfone')
})

test('Ajustes › Teclado: estado do atalho em palavras (conflito, pausa com o motivo, ativo, sem atalho)', () => {
  assert.deepEqual(mic.micKeyStatus('ctrlAltM', 'on', null), { text: 'Ativo', tone: 'ok' })
  assert.equal(mic.micKeyStatus('ctrlAltM', 'conflict', null).text, 'Outro programa já usa este atalho. Escolha outro.')
  assert.equal(mic.micKeyStatus('ctrlAltM', 'conflict', null).tone, 'bad')
  assert.equal(mic.micKeyStatus('pause', 'paused', 'game').text, 'Pausado: Modo Jogo')
  assert.equal(mic.micKeyStatus('pause', 'paused', 'fullscreen').text, 'Pausado: tela cheia')
  assert.equal(mic.micKeyStatus('pause', 'paused', 'anticheat').text, 'Pausado: anti-cheat aberto')
  assert.equal(mic.micKeyStatus('pause', 'paused', 'noUi').text, 'Pausado: notch carregando')
  assert.equal(mic.micKeyStatus('pause', 'paused', null).tone, 'warn')
  assert.equal(mic.micKeyStatus('off', 'off', null).tone, 'off')
  assert.equal(mic.micKeyStatus('off', 'conflict', null).tone, 'off', 'sem atalho escolhido não há conflito para mostrar')
  assert.equal(mic.micKeyStatus('ctrlAltM', 'off', null).text, 'Ligando…', 'escolheu agora e o host ainda não respondeu')
})

test('Ajustes: a linha keys.mic existe e depende da capacidade micKey (some no Linux e em host sem o atalho)', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'keys.mic')
  assert.equal(entry.page, 'keys')
  assert.deepEqual(entry.caps, ['micKey'])
})

test('o aviso do microfone usa o cartão de volume: a prioridade dos cartões não mudou', () => {
  const NONE = {
    layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false,
    game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
    open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none',
    meeting: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false, usage: false, summary: false, printer: false,
    remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, phoneInbox: false, quiet: false, held: false,
  }
  assert.equal(resolveSurface({ ...NONE, keyOsd: true }).card, 'volume')
  assert.equal(resolveSurface({ ...NONE, keyOsd: true, quiet: true }).card, 'volume', 'o aviso aparece também em chamada (é onde o mudo importa)')
  assert.equal(resolveSurface({ ...NONE, keyOsd: true, request: 'permission' }).card, 'permission')
  assert.equal(resolveSurface({ ...NONE, keyOsd: true, layout: 'dock', variant: { notch: 'strip', dock: 'full' } }).card, 'volume')
})

test('mensagens novas: micState e micKey ficam no PC, micToggle nunca vem do celular, capacidade micKey não vai ao celular', () => {
  assert.equal(remote.MIRROR_KIND.micState, 'skip')
  assert.equal(remote.MIRROR_KIND.micKey, 'skip')
  assert.equal(remote.RELAY_KIND.micToggle, 'drop')
  assert.equal(remote.REMOTE_CAPS.micKey, 'off')
  assert.equal(remote.RELAY_KIND.micMute, 'relay', 'o botão de mudo da tela Som do celular continua como era')
})

test('capacidade micKey: ausente vale sim (host do Windows); o Linux manda false', () => {
  assert.equal(can(WIN, 'micKey'), true)
  assert.equal(can({ ...WIN, caps: { micKey: false } }, 'micKey'), false)
  const linux = fs.readFileSync(new URL('../../../linux/capabilities.js', import.meta.url), 'utf8')
  assert.match(linux, /micKey:\s*false/)
})

test('contrato: o host manda micState e micKey; a interface manda micToggle', () => {
  const messages = fs.readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')
  const hostPart = messages.slice(messages.indexOf('export type HostMessage'), messages.indexOf('export type UiMessage'))
  const uiPart = messages.slice(messages.indexOf('export type UiMessage'))
  assert.match(hostPart, /type: 'micState'; muted: boolean \| null; source: MicSource/)
  assert.match(hostPart, /type: 'micKey'; state: MicKeyState/)
  assert.match(uiPart, /\{ type: 'micToggle' \}/)
})
