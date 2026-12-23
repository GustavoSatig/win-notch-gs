// Bandeja › Ícones do sistema: unidades removíveis (Ejetar) e chip de microfone/câmera em uso: textos, medidas, altura do menu do "^", capacidades e ligações
// Rodar (em notch2/ui): node --test tools/testes/icones-sistema.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const sys = await import('../../src/lib/system-icons.ts')
const {
  formatDriveSize, driveStateText, driveTitle, dockUsbTitle, privacyTitle, withGhosts, driveState, ejectResultState, drivesSectionHeight,
  DRIVES_HEADER_H, DRIVES_ROW_H, DRIVES_GAP, DRIVES_AFTER_H, DRIVE_RESULT_MS, DRIVE_EJECT_WAIT_MS,
} = sys
const { trayMenuHeight, TRAY_MENU_MAX_H } = await import('../../src/lib/tray.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const src = (rel) => fs.readFileSync(new URL('../../src/' + rel, import.meta.url), 'utf8')
const drive = (over = {}) => ({ id: 'd1', label: 'Kingston (E:)', letters: ['E'], size: 15_999_000_000, busy: false, ...over })

test('tamanho: base 1024 como o Explorer, GB com uma casa, vírgula brasileira', () => {
  assert.equal(formatDriveSize(15_999_000_000), '14,9 GB')
  assert.equal(formatDriveSize(31_914_983_424), '29,7 GB')
  assert.equal(formatDriveSize(512 * 1024 * 1024), '512 MB')
  assert.equal(formatDriveSize(2 * 1024 ** 4), '2,0 TB')
  assert.equal(formatDriveSize(900), '900 B')
})

test('tamanho: desconhecido (null, zero, lixo) não mostra nada', () => {
  for (const v of [null, undefined, 0, -1, NaN, Infinity]) assert.equal(formatDriveSize(v), '')
})

test('textos da linha: ejetando, pode remover, em uso e falha', () => {
  assert.equal(driveStateText('ejecting'), 'Ejetando…')
  assert.equal(driveStateText('removable'), 'Pode remover')
  assert.equal(driveStateText('inUse'), 'Em uso por algum app')
  assert.equal(driveStateText('failed'), 'Não deu para ejetar')
})

test('dicas: unidade com e sem tamanho, ícone USB do dock, chips de privacidade', () => {
  assert.equal(driveTitle(drive()), 'Kingston (E:) · 14,9 GB')
  assert.equal(driveTitle(drive({ size: null })), 'Kingston (E:)')
  assert.equal(dockUsbTitle(1), 'Unidade removível: ejetar com segurança')
  assert.equal(dockUsbTitle(2), '2 unidades removíveis: ejetar com segurança')
  assert.equal(privacyTitle('mic', [{ name: 'Discord', icon: null }, { name: 'Gravador de Voz', icon: 'app:x' }]), 'Microfone em uso: Discord, Gravador de Voz')
  assert.equal(privacyTitle('cam', [{ name: 'Teams', icon: null }]), 'Câmera em uso: Teams')
  assert.equal(privacyTitle('cam', []), 'Câmera em uso')
  assert.equal(privacyTitle('mic', [{ name: '', icon: null }]), 'Microfone em uso')
})

test('estado da linha: o resultado guardado vale; sem ele, busy do host = ejetando; senão o botão Ejetar', () => {
  assert.equal(driveState(drive(), {}), null)
  assert.equal(driveState(drive({ busy: true }), {}), 'ejecting')
  assert.equal(driveState(drive({ busy: true }), { d1: 'inUse' }), 'inUse')
  assert.equal(driveState(drive(), { d2: 'inUse' }), null)
})

test('resposta do host vira estado: ok = pode remover; inUse; qualquer outra recusa = falhou', () => {
  assert.equal(ejectResultState(true, null), 'removable')
  assert.equal(ejectResultState(false, 'inUse'), 'inUse')
  assert.equal(ejectResultState(false, 'failed'), 'failed')
  assert.equal(ejectResultState(false, null), 'failed')
})

test('unidade que saiu da lista logo depois de "Pode remover" continua na tela só enquanto o resultado dura (sem repetir)', () => {
  const a = drive({ id: 'd1' })
  const b = drive({ id: 'd2', label: 'Cartão (G:)' })
  assert.deepEqual(withGhosts([b], [a]).map((i) => i.id), ['d2', 'd1'])
  assert.deepEqual(withGhosts([a, b], [a]).map((i) => i.id), ['d1', 'd2'])
  assert.deepEqual(withGhosts([], []), [])
})

test('o resultado fica 5 s na linha e o host já desiste da ejeção antes da interface (45 s < 50 s)', () => {
  assert.equal(DRIVE_RESULT_MS, 5000)
  assert.ok(DRIVE_EJECT_WAIT_MS > 45_000)
})

test('altura da seção: zero sem unidade; cabeçalho + linhas + espaços + respiro', () => {
  assert.equal(drivesSectionHeight(0), 0)
  assert.equal(drivesSectionHeight(-3), 0)
  assert.equal(drivesSectionHeight(1), DRIVES_HEADER_H + DRIVES_ROW_H + DRIVES_AFTER_H)
  assert.equal(drivesSectionHeight(2), DRIVES_HEADER_H + 2 * DRIVES_ROW_H + DRIVES_GAP + DRIVES_AFTER_H)
})

test('menu do "^": sem unidades a altura é a de antes; com unidades cresce, sem passar do teto; vazio ou lendo não conta unidades', () => {
  for (const count of [null, 0, 1, 5, 6, 10, 30]) assert.equal(trayMenuHeight(count), trayMenuHeight(count, 0), `count ${count}`)
  assert.equal(trayMenuHeight(null, 2), trayMenuHeight(null))
  assert.equal(trayMenuHeight(0, 2), trayMenuHeight(0))
  assert.ok(trayMenuHeight(5, 1) > trayMenuHeight(5))
  assert.ok(trayMenuHeight(5, 2) > trayMenuHeight(5, 1))
  for (const drives of [1, 2, 3, 4, 8]) for (const count of [1, 5, 11, 40]) assert.ok(trayMenuHeight(count, drives) <= TRAY_MENU_MAX_H, `${count} ícones, ${drives} unidades`)
  assert.equal(trayMenuHeight(40, 8), TRAY_MENU_MAX_H)
})

test('capacidades: sem a chave valem "sim" (host antigo); false esconde', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'drives'), true)
  assert.equal(can(DEFAULT_CAPABILITIES, 'privacyUse'), true)
  const linux = { ...DEFAULT_CAPABILITIES, platform: 'linux', caps: { drives: false, privacyUse: false } }
  assert.equal(can(linux, 'drives'), false)
  assert.equal(can(linux, 'privacyUse'), false)
})

test('contrato: as 5 mensagens existem nos tipos da ponte e o hook de unidades responde às duas do host', () => {
  const messages = src('contracts/messages.ts')
  for (const t of ["type: 'drives'", "type: 'driveEjectResult'", "type: 'privacy'", "type: 'sysIcons'", "type: 'driveEject'"]) assert.ok(messages.includes(t), t)
  const drives = src('hooks/use-drives.ts')
  assert.ok(drives.includes("message.type === 'drives'") && drives.includes("message.type === 'driveEjectResult'"))
  assert.ok(drives.includes("type: 'driveEject', id"))
  assert.ok(src('hooks/use-privacy.ts').includes("message.type !== 'privacy'"))
  assert.ok(src('lib/system-icons-ask.ts').includes("type: 'sysIcons'"))
})

test('capacidade: os dois hooks só pedem ao host com a capacidade (o host Linux nem ouve falar disto)', () => {
  assert.ok(src('hooks/use-drives.ts').includes("useCan('drives')"))
  assert.ok(src('hooks/use-privacy.ts').includes("useCan('privacyUse')"))
  assert.ok(/if \(enabled\) requestSystemIcons\(\)/.test(src('hooks/use-drives.ts')))
  assert.ok(/if \(enabled\) requestSystemIcons\(\)/.test(src('hooks/use-privacy.ts')))
})

test('ligações: chip de privacidade primeiro nos chips (notch fechado e dock), seção de unidades no topo da grade, ícone USB antes do "^", unidades na altura do menu', () => {
  const pill = src('components/closed-pill.tsx')
  // o chip de privacidade mora nos chips fixos, que vêm antes dos chips da lista (no notch junto do Neko; no dock, no começo da primeira fileira de chips)
  assert.ok(pill.indexOf('<PrivacyChip />') > 0 && pill.indexOf('<PrivacyChip />') < pill.indexOf('if (items.agents)'))
  assert.ok(pill.includes('<FixedChips key="fixed"'))
  const grid = src('components/tray-grid.tsx')
  assert.ok(grid.indexOf('<DrivesSection />') > 0 && grid.indexOf('<DrivesSection />') < grid.indexOf('gridTemplateColumns'))
  const dock = src('components/dock-bar.tsx')
  assert.ok(dock.indexOf('<Usb size={14} />') > 0 && dock.indexOf('<Usb size={14} />') < dock.indexOf('label="Bandeja"'))
  assert.ok(dock.includes('drives.items.length > 0'))
  assert.ok(src('components/notch.tsx').includes('trayMenuHeight(tray.items ? tray.items.length : null, drives.items.length)'))
})

test('o chip de privacidade não anima em loop (notch fechado a 240 Hz) e não é botão', () => {
  const chip = src('components/privacy-chip.tsx')
  assert.ok(!/animate-|animation|transition|motion/.test(chip))
  assert.ok(!/<button|onClick/.test(chip))
})
