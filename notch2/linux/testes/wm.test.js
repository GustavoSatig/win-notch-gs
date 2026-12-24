'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const x = require('../wm/x11')
const i3 = require('../wm/i3-ipc')
const { classifyWm } = require('../wm/detect')
const { matchWindow, matchClaudeDesktop } = require('../focus')

test('WM_HINTS: liga o InputHint e preserva o resto', () => {
  const current = Buffer.alloc(36)
  current.writeUInt32LE(2, 0) // só StateHint
  current.writeUInt32LE(1, 8) // initial_state = NormalState
  current.writeUInt32LE(0xabc, 32) // window_group
  const out = x.buildWmHints(current, false)
  assert.equal(out.length, 36)
  assert.equal(out.readUInt32LE(0), 3) // StateHint | InputHint
  assert.equal(out.readUInt32LE(4), 0) // input = False
  assert.equal(out.readUInt32LE(8), 1)
  assert.equal(out.readUInt32LE(32), 0xabc)
  assert.deepEqual({ ...x.parseWmHints(out), words: undefined }, { flags: 3, input: false, words: undefined })
  assert.equal(x.parseWmHints(x.buildWmHints(out, true)).input, true)
})

test('WM_HINTS: janela sem propriedade ainda ganha um valor válido', () => {
  const out = x.buildWmHints(null, false)
  assert.equal(out.length, 36)
  assert.equal(x.parseWmHints(out).input, false)
  assert.equal(x.parseWmHints(Buffer.alloc(36)).input, null) // sem InputHint = não informado
})

test('decodeStringList e decodeCardinals', () => {
  assert.deepEqual(x.decodeStringList(Buffer.from('a\0bc\0', 'utf8')), ['a', 'bc'])
  assert.deepEqual(x.decodeStringList(Buffer.from('Visual Studio Code', 'utf8')), ['Visual Studio Code'])
  assert.deepEqual(x.decodeStringList(Buffer.from('ação\0', 'utf8')), ['ação'])
  const b = Buffer.alloc(8); b.writeUInt32LE(7, 0); b.writeUInt32LE(0x600006, 4)
  assert.deepEqual(x.decodeCardinals(b), [7, 0x600006])
})

test('ClientMessage tem 32 bytes no formato esperado pelo WM (_NET_ACTIVE_WINDOW, origem 2)', () => {
  const m = x.clientMessageBytes(0x1200024, 345, [2, 0, 0x800002])
  assert.equal(m.length, 32)
  assert.equal(m[0], 33)
  assert.equal(m[1], 32)
  assert.equal(m.readUInt32LE(4), 0x1200024)
  assert.equal(m.readUInt32LE(8), 345)
  assert.deepEqual([m.readUInt32LE(12), m.readUInt32LE(16), m.readUInt32LE(20), m.readUInt32LE(24)], [2, 0, 0x800002, 0])
})

test('i3 ipc: quadro "i3-ipc" + tamanho + tipo em little-endian', () => {
  const frame = i3.encode(i3.RUN_COMMAND, '[id=1] sticky enable')
  assert.equal(frame.subarray(0, 6).toString(), 'i3-ipc')
  assert.equal(frame.readUInt32LE(6), 20)
  assert.equal(frame.readUInt32LE(10), 0)
  assert.equal(frame.subarray(14).toString(), '[id=1] sticky enable')
  assert.equal(i3.encode(i3.SUBSCRIBE, '["window"]').readUInt32LE(10), 2)
})

test('i3 ipc: o parser junta pedaços e separa quadros colados', () => {
  const a = i3.encode(0, '[{"success":true}]')
  const b = i3.encode(2, '{"success":true}')
  const all = Buffer.concat([a, b])
  const p = new i3.FrameParser()
  assert.deepEqual(p.push(all.subarray(0, 5)), [])
  assert.deepEqual(p.push(all.subarray(5, 20)), [])
  const frames = p.push(all.subarray(20))
  assert.deepEqual(frames, [{ type: 0, payload: '[{"success":true}]' }, { type: 2, payload: '{"success":true}' }])
  assert.throws(() => new i3.FrameParser().push(Buffer.from('lixo lixo lixo lixo lixo')), /inválido/)
})

test('i3 ipc: socket por I3SOCK ou pela propriedade do root', async () => {
  assert.equal(await i3.socketPath({ env: { I3SOCK: '/run/x' }, rootProperty: async () => '/root/y' }), '/run/x')
  assert.equal(await i3.socketPath({ env: {}, rootProperty: async () => '/root/y' }), '/root/y')
  assert.equal(await i3.socketPath({ env: {} }), null)
})

test('i3 ipc: runCommand fala com um socket de verdade (servidor falso)', async () => {
  const net = require('node:net')
  const path = require('node:path')
  const os = require('node:os')
  // Windows não tem socket Unix em qualquer pasta: usa pipe nomeado (o net do Node trata igual)
  const sock = process.platform === 'win32' ? '\\\\.\\pipe\\i3-falso-' + process.pid : path.join(os.tmpdir(), `i3-falso-${process.pid}.sock`)
  let received = ''
  const server = net.createServer((c) => {
    const p = new i3.FrameParser()
    c.on('data', (d) => { for (const f of p.push(d)) { received = f.payload; c.write(i3.encode(0, '[{"success":true}]')) } })
  })
  await new Promise((r) => server.listen(sock, r))
  try {
    const reply = await i3.runCommand(sock, '[id=5] border none')
    assert.deepEqual(reply, [{ success: true }])
    assert.equal(received, '[id=5] border none')
  } finally { server.close() }
})

test('detecção do WM pelo nome', () => {
  assert.equal(classifyWm('i3'), 'i3')
  assert.equal(classifyWm('Muffin'), 'cinnamon')
  assert.equal(classifyWm('i3 (tree)'), 'i3')
  assert.equal(classifyWm('Mutter (Muffin)'), 'cinnamon') // como o Muffin de verdade se anuncia
  assert.equal(classifyWm('GNOME Shell'), 'gnome')
  assert.equal(classifyWm('Mutter'), 'gnome')
  assert.equal(classifyWm('Mutter(Gala)'), 'gala')
  assert.equal(classifyWm('Xfwm4'), 'xfce')
  assert.equal(classifyWm('KWin'), 'kde')
  assert.equal(classifyWm('Metacity (Marco)'), 'mate')
  assert.equal(classifyWm('Openbox'), 'openbox')
  assert.equal(classifyWm('bspwm'), 'other')
  assert.equal(classifyWm(null), 'other')
})

test('foco: acha a janela do VS Code pelo projeto no título', () => {
  const windows = [
    { id: 1, title: 'Terminal' },
    { id: 2, title: 'README.md - outro-projeto - Visual Studio Code' },
    { id: 3, title: 'main.js - note-setup - Visual Studio Code' },
    { id: 4, title: 'note-setup - Firefox' },
  ]
  assert.equal(matchWindow(windows, 'note-setup'), 3)
  assert.equal(matchWindow(windows, 'NOTE-SETUP'), 3)
  assert.equal(matchWindow(windows, 'nao-existe'), null)
  assert.equal(matchWindow(windows, ''), null)
  assert.equal(matchClaudeDesktop([{ id: 9, title: 'Claude' }, { id: 8, title: 'Claude - conversa' }]), 9)
  assert.equal(matchClaudeDesktop([{ id: 8, title: 'Claudete' }]), null)
})
