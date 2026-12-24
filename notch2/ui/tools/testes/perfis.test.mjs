// Perfis › A tela e a busca (parte 2 de 5): limpeza da mensagem `profiles`, regras do nome, Desfazer, modelos Mínimo e Padrão, capacidades, busca (> perfil) e busca dos Ajustes
// Rodar (em notch2/ui): node --test tools/testes/perfis.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const S = await import('../../src/lib/profile-set.ts')
const P = await import('../../src/lib/profiles.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { availableCommands, commandProfile, searchCommands, suggestCommands } = await import('../../src/lib/launcher.ts')
const { pageTabs, navOwner } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')
const { MIRROR_KIND, RELAY_KIND, remoteCapabilities } = await import('../../src/lib/remote.ts')

const item = (id, name, over = {}) => ({ id, name, icon: 'home', layout: 'both', fallback: false, when: { game: false, monitor: null, network: null }, ...over })
const state = (over = {}) => S.normalizeProfiles({ active: 'p1', changed: false, max: 8, error: null, items: [item('p1', 'Casa'), item('p2', 'Trabalho', { layout: 'dock' })], ...over })
const caps = (map) => ({ ...DEFAULT_CAPABILITIES, caps: map })
const ON = caps({ profiles: true })

// ---------- a mensagem do host ----------

test('profiles: a mensagem boa passa igual, com as condições', () => {
  const s = state({ changed: true, items: [item('p1', 'Casa', { fallback: true, when: { game: true, monitor: { key: 'DELA0B1', name: 'DELL U2723QE' }, network: { key: 'cabo', name: 'Cabo' } } }), item('p2', 'Mesa', { when: { game: false, monitor: 'any', network: null } })] })
  assert.equal(s.active, 'p1')
  assert.equal(s.changed, true)
  assert.deepEqual(s.items[0].when, { game: true, monitor: { key: 'DELA0B1', name: 'DELL U2723QE' }, network: { key: 'cabo', name: 'Cabo' } })
  assert.equal(s.items[0].fallback, true)
  assert.equal(s.items[1].when.monitor, 'any')
  assert.equal(S.activeProfile(s).name, 'Casa')
})

test('profiles: o que o PowerShell manda torto ({} no lugar de null ou de lista, item sem nome, id repetido) não derruba a tela', () => {
  for (const raw of [null, undefined, 'x', [], {}, { items: {} }]) assert.deepEqual(S.normalizeProfiles(raw), S.NO_PROFILES)
  const s = S.normalizeProfiles({ active: {}, changed: true, max: {}, error: {}, items: [null, 'x', {}, { id: 'a' }, { id: 'b', name: {} }, { id: 'c', name: 'C', icon: 'foguete', layout: {}, when: { monitor: {}, network: {} } }, { id: 'c', name: 'Outro' }] })
  assert.deepEqual(s, { active: '', changed: false, max: 8, error: null, items: [{ id: 'c', name: 'C', icon: 'star', layout: 'notch', fallback: false, when: { game: false, monitor: null, network: null } }] })
  assert.equal(state({ active: 'sumiu' }).active, '', 'ligado que não está na lista não vale')
  assert.equal(S.activeProfile(state({ active: 'sumiu' })), null)
  assert.equal(state({ error: 'limit' }).error, 'limit')
  assert.equal(state({ error: 'outro' }).error, null)
})

test('nome: limpa espaços e controle, corta em 24 e não diferencia maiúsculas ao comparar', () => {
  assert.equal(S.cleanProfileName('  Casa \t\n de   praia '), 'Casa de praia')
  assert.equal(S.cleanProfileName(' \u0007 '), '')
  assert.equal(S.cleanProfileName('x'.repeat(40)).length, 24)
  assert.equal(S.cleanProfileName('x'.repeat(23) + ' y'), 'x'.repeat(23), 'o corte não deixa espaço no fim')
  const { items } = state()
  assert.equal(S.profileNamed(items, 'TRABALHO')?.id, 'p2')
  assert.equal(S.profileNamed(items, 'trabalho', 'p2'), null, 'o próprio não conta ao renomear')
  assert.equal(S.profileNamed(items, 'Jogo'), null)
})

test('Desfazer: vale só com o perfil dele ligado, e o da troca só com o de antes ainda na lista', () => {
  const swap = { kind: 'apply', to: 'p2', back: 'p1' }
  assert.equal(S.usableUndo(state({ active: 'p1' }), swap), null, 'a troca ainda não chegou (ou outra veio depois)')
  assert.equal(S.usableUndo(state({ active: 'p2' }), swap), swap)
  assert.equal(S.usableUndo(state({ active: 'p2', items: [item('p2', 'Trabalho')] }), swap), null)
  const restore = { kind: 'restore', to: 'p1', before: DEFAULT_SETTINGS }
  assert.equal(S.usableUndo(state(), restore), restore)
  assert.equal(S.usableUndo(state({ active: 'p2' }), restore), null)
  assert.equal(S.usableUndo(state(), null), null)
})

// ---------- modelos ----------

test('chaves do perfil: as mesmas do host (host/profiles.ps1), fora o que é global', () => {
  const source = fs.readFileSync(new URL('../../../host/profiles.ps1', import.meta.url), 'utf8')
  const hostKeys = (name) => [...source.match(new RegExp(`^\\$${name} = (.*)$`, 'm'))[1].matchAll(/'(\w+)'/g)].map((m) => m[1])
  const ROOT = { tamanho: 'size', modo: 'layout', variante: 'variant', fino: 'thin', abrirPainel: 'openPanel', fechado: 'closed', itens: 'surfaceItems', estilo: 'style', visual: 'look', neko: 'neko', esconderBarra: 'hideTaskbar', som: 'sound' }
  // dock.esconderBarra vai em hideTaskbar.dock na interface
  const DOCK = { abertos: 'openApps', reservar: 'reserve', reservarNeko: 'reserveNeko', status: 'status', data: 'date', miniaturas: 'thumbnails', notificacoes: 'notifications', abertosPrimeiro: 'openFirst', bandeja: 'tray', borda: 'edge', esconderSozinho: 'autoHide', ampliar: 'magnify' }
  assert.deepEqual(hostKeys('PROFILE_KEYS').map((k) => ROOT[k] ?? `? ${k}`), [...P.PROFILE_KEYS])
  assert.deepEqual(hostKeys('PROFILE_DOCK_KEYS').filter((k) => k !== 'esconderBarra').map((k) => DOCK[k] ?? `? ${k}`), [...P.PROFILE_DOCK_KEYS])
  for (const k of P.PROFILE_KEYS) assert.ok(k in DEFAULT_SETTINGS, k)
  for (const k of P.PROFILE_DOCK_KEYS) assert.ok(k in DEFAULT_SETTINGS.dock, k)
})

const mine = () => normalizeSettings({ ...structuredClone(DEFAULT_SETTINGS), size: 'G', layout: 'dock', sound: !DEFAULT_SETTINGS.sound, wheelVolume: false, focusMinutes: 50, profile: 'p1', closed: { ...DEFAULT_SETTINGS.closed, media: false, system: true }, dock: { ...DEFAULT_SETTINGS.dock, tray: !DEFAULT_SETTINGS.dock.tray, trayMenu: !DEFAULT_SETTINGS.dock.trayMenu } })

test('modelo Padrão: de fábrica só no que é do perfil; o global e o resto ficam como estão', () => {
  const s = mine()
  const t = P.templateSettings('default', s)
  for (const k of P.PROFILE_KEYS) assert.deepEqual(t[k], DEFAULT_SETTINGS[k], k)
  for (const k of P.PROFILE_DOCK_KEYS) assert.deepEqual(t.dock[k], DEFAULT_SETTINGS.dock[k], k)
  assert.equal(t.dock.trayMenu, s.dock.trayMenu)
  for (const k of Object.keys(s).filter((k) => k !== 'dock' && !P.PROFILE_KEYS.includes(k))) assert.deepEqual(t[k], s[k], k)
})

test('modelo Mínimo: o mesmo remendo do botão Mínimo, sobre como está agora', () => {
  const s = mine()
  const t = P.templateSettings('minimal', s)
  assert.deepEqual(t, P.applyPatch(s, P.minimalPatch(s)))
  assert.equal(t.layout, 'notch')
  assert.equal(t.size, 'G', 'o que o Mínimo não mexe fica como está')
})

test('withProfileOf: desfazer o "Voltar como estava" devolve só o do perfil; um ajuste global mudado no meio fica', () => {
  const before = mine()
  const now = { ...structuredClone(DEFAULT_SETTINGS), focusMinutes: 15, wheelVolume: true }
  const back = P.withProfileOf(now, before)
  assert.equal(back.size, 'G')
  assert.equal(back.dock.tray, before.dock.tray)
  assert.equal(back.focusMinutes, 15)
  assert.equal(back.wheelVolume, true)
  assert.equal(back.dock.trayMenu, now.dock.trayMenu)
})

test('settings.profile: guarda o id que o host mandou (para devolver ao salvar) e não existe num host sem perfis', () => {
  assert.equal(normalizeSettings({ profile: 'p3' }).profile, 'p3')
  assert.equal(normalizeSettings({ profile: '' }).profile, '')
  for (const raw of [{}, { profile: null }, { profile: {} }]) assert.ok(!('profile' in normalizeSettings(raw)))
})

// ---------- capacidades e celular ----------

test('capacidades profiles, profilesAuto e settingsTransfer: ausente vale não; as outras continuam ausente = sim', () => {
  for (const cap of ['profiles', 'profilesAuto', 'settingsTransfer']) {
    assert.equal(can(DEFAULT_CAPABILITIES, cap), false, cap)
    assert.equal(can(caps({ [cap]: false }), cap), false, cap)
    assert.equal(can(caps({ [cap]: true }), cap), true, cap)
    assert.equal(can(remoteCapabilities(caps({ [cap]: true })), cap), false, `${cap} no celular`)
  }
  assert.equal(can(DEFAULT_CAPABILITIES, 'dock'), true)
})

test('celular: nada de perfis nem de levar os ajustes vai ou volta', () => {
  for (const t of ['profiles', 'profileAutoState', 'settingsTransfer']) assert.equal(MIRROR_KIND[t], 'skip', t)
  for (const t of Object.keys(RELAY_KIND).filter((t) => /^(profile|settings(Transfer|Export|Import))/.test(t))) assert.equal(RELAY_KIND[t], 'drop', t)
  assert.equal(Object.keys(RELAY_KIND).filter((t) => /^profile/.test(t)).length, 8)
})

// ---------- busca de comandos ----------

const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true, printer: true }
const ctx = (over = {}) => ({ caps: ON, modules: MODULES, game: false, layout: 'notch', powerAvailable: true, muted: false, profiles: state(), ...over })
const ids = (list) => list.map((c) => c.id)

test('> perfil: um comando por perfil que não está ligado, junto de "Perfis do notch", com ids únicos', () => {
  const all = ids(availableCommands(ctx()))
  assert.ok(!all.includes('profile:p1'), 'o ligado não entra')
  assert.equal(all.indexOf('profile:p2') + 1, all.indexOf('profiles.open'))
  assert.equal(new Set(all).size, all.length)
  assert.equal(commandProfile('profile:p2'), 'p2')
  assert.equal(commandProfile('profiles.open'), null)
  const found = searchCommands(ctx(), 'perfil trabalho')
  assert.equal(found[0].id, 'profile:p2')
  assert.equal(found[0].label, 'Perfil: Trabalho')
  assert.match(found[0].hint, /só dock/)
  assert.ok(ids(searchCommands(ctx(), 'perfis')).includes('profiles.open'))
})

test('> perfil: ganha dos perfis da Avell, e um perfil chamado "Jogo" não passa na frente do Modo Jogo', () => {
  const profiles = state({ items: [item('p1', 'Casa'), item('p2', 'Turbo'), item('p3', 'Jogo')] })
  assert.equal(searchCommands(ctx({ profiles }), 'perfil turbo')[0].id, 'profile:p2')
  assert.equal(searchCommands(ctx({ profiles }), 'jogo')[0].id, 'game.toggle')
})

test('> perfil: sem ">" nunca é sugestão; sem perfis sobra "Perfis do notch"; sem a capacidade não há nada', () => {
  for (const q of ['perfil', 'perfil trabalho', 'trabalho', 'perfis do notch']) assert.ok(!ids(suggestCommands(ctx(), q)).some((id) => id.startsWith('profile')), q)
  assert.deepEqual(ids(availableCommands(ctx({ profiles: S.NO_PROFILES }))).filter((id) => id.startsWith('profile')), ['profiles.open'])
  assert.ok(!ids(availableCommands(ctx({ caps: DEFAULT_CAPABILITIES }))).some((id) => id.startsWith('profile')))
})

// ---------- Ajustes ----------

test('Ajustes: Perfis é a quarta aba de Aparência, e some quando escondida', () => {
  assert.deepEqual(pageTabs('profiles').map((p) => p.id), ['items', 'mode', 'style', 'profiles'])
  assert.deepEqual(pageTabs('items', ['profiles']).map((p) => p.id), ['items', 'mode', 'style'])
  assert.equal(navOwner('profiles'), 'items')
})

test('busca dos Ajustes: "perfil" leva à aba Perfis (não mais aos modos), e cada linha pede a própria capacidade', () => {
  assert.equal(searchSettings('perfil').entries[0]?.page, 'profiles')
  assert.ok(!searchSettings('perfil').entries.some((e) => e.id === 'items.profile'))
  const only = (...list) => searchSettings('perfis', [], (c) => list.includes(c)).entries.map((e) => e.id).filter((id) => id.startsWith('profiles.')).sort()
  assert.deepEqual(only(), [])
  assert.deepEqual(only('profiles'), ['profiles.list', 'profiles.new'])
  assert.deepEqual(only('profiles', 'profilesAuto', 'settingsTransfer'), ['profiles.auto', 'profiles.list', 'profiles.new', 'profiles.transfer'])
  for (const id of ['profiles.list', 'profiles.new', 'profiles.auto', 'profiles.transfer']) assert.equal(SETTINGS_INDEX.find((e) => e.id === id)?.page, 'profiles', id)
})
