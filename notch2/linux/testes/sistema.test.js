'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const audio = require('../audio')
const br = require('../brightness')
const sys = require('../system')
const launch = require('../launch')
const { unwrap, matchRule, signalMatches } = require('../dbus')
const { createMemoryBus } = require('./fakes/memory-bus')

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notch-sis-'))
const fakeLog = () => { const lines = []; const log = (m) => lines.push(m); log.once = (_k, m) => lines.push(m); log.lines = lines; return log }

// ---------- dbus.js ----------
test('dbus: tira os Variant, BigInt vira número, ay fica Buffer', () => {
  const v = (signature, value) => ({ signature, value })
  const out = unwrap({ a: v('s', 'x'), b: v('x', 5n), c: v('ay', Buffer.from('ab')), d: [v('i', 1)], e: { f: v('b', true) } })
  assert.deepEqual(out, { a: 'x', b: 5, c: Buffer.from('ab'), d: [1], e: { f: true } })
})

test('dbus: regra do AddMatch e filtro dos sinais', () => {
  const m = { sender: 'org.freedesktop.DBus', interface: 'org.freedesktop.DBus', member: 'NameOwnerChanged', arg0namespace: 'org.mpris.MediaPlayer2' }
  assert.equal(matchRule(m), "type='signal',sender='org.freedesktop.DBus',interface='org.freedesktop.DBus',member='NameOwnerChanged',arg0namespace='org.mpris.MediaPlayer2'")
  const base = { sender: ':1.1', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'NameOwnerChanged' }
  assert.equal(signalMatches(m, { ...base, body: ['org.mpris.MediaPlayer2.spotify', '', ':1.9'] }), true)
  assert.equal(signalMatches(m, { ...base, body: ['org.mpris.MediaPlayer2', '', ':1.9'] }), true)
  assert.equal(signalMatches(m, { ...base, body: ['org.mpris.MediaPlayer2x', '', ':1.9'] }), false)
  assert.equal(signalMatches({ pathNamespace: '/org/bluez' }, { ...base, path: '/org/bluez/hci0/dev_X', body: [] }), true)
  assert.equal(signalMatches({ pathNamespace: '/org/bluez' }, { ...base, path: '/org/bluezz', body: [] }), false)
  assert.equal(signalMatches({ sender: ':1.5' }, { ...base, body: [] }), false)
})

// ---------- audio.js ----------
const PACTL_SINKS = [
  { index: 49, name: 'alsa_output.pci.analog-stereo', description: 'Áudio interno Estéreo analógico', mute: false, volume: { 'front-left': { value: 42598, value_percent: '65%' }, 'front-right': { value: 42598, value_percent: '65%' } } },
  { index: 50, name: 'bluez_output.XX.1', description: 'Fone Bluetooth', mute: true, volume: { mono: { value_percent: '30%' } } },
]
const PACTL_SOURCES = [
  { name: 'alsa_output.pci.analog-stereo.monitor', description: 'Monitor de Áudio interno', mute: false, volume: {} },
  { name: 'alsa_input.pci.analog-stereo', description: 'Microfone interno', mute: true, volume: { 'front-left': { value_percent: '80%' } } },
]
const PACTL_INPUTS = [{ index: 77, mute: false, volume: { 'front-left': { value_percent: '100%' } }, properties: { 'application.name': 'Spotify', 'application.process.id': '4242' } }]

test('pactl -f json: saídas, microfones (sem monitor), apps e volume do padrão', () => {
  const r = audio.parsePactl({ sinks: PACTL_SINKS, sources: PACTL_SOURCES, inputs: PACTL_INPUTS, defaultSink: 'alsa_output.pci.analog-stereo', defaultSource: 'alsa_input.pci.analog-stereo' })
  assert.deepEqual(r.outputs, [
    { id: 'alsa_output.pci.analog-stereo', name: 'Áudio interno Estéreo analógico', default: true },
    { id: 'bluez_output.XX.1', name: 'Fone Bluetooth', default: false },
  ])
  assert.deepEqual(r.inputs, [{ id: 'alsa_input.pci.analog-stereo', name: 'Microfone interno', default: true }])
  assert.deepEqual(r.mic, { volume: 80, muted: true })
  assert.equal(r.volume, 65)
  assert.equal(r.muted, false)
  assert.deepEqual(r.apps, [{ ref: '77', pid: 4242, name: 'Spotify', volume: 100, muted: false, system: false, icon: null }])
})

const WPCTL_STATUS = `PipeWire 'pipewire-0' [1.0.5, gu@note, cookie:1]
 └─ Clients:
        33. WirePlumber                         [1.0.5, gu@note, pid:1234]

Audio
 ├─ Devices:
 │      42. Built-in Audio                      [alsa]
 │
 ├─ Sinks:
 │  *   49. Built-in Audio Analog Stereo        [vol: 0.40]
 │      52. HDMI / DisplayPort 1 Output         [vol: 1.00 MUTED]
 │
 ├─ Sources:
 │  *   50. Built-in Audio Analog Stereo        [vol: 0.85 MUTED]
 │
 ├─ Filters:
 │
 └─ Streams:
        63. Spotify
             64. output_FL       > Built-in Audio:playback_FL	[active]
             65. output_FR       > Built-in Audio:playback_FR	[active]

Video
 ├─ Devices:
 │      44. Integrated Camera                   [v4l2]
`

test('wpctl status: sinks, sources e streams (com o * do padrão)', () => {
  const s = audio.parseWpctlStatus(WPCTL_STATUS)
  assert.deepEqual(s.sinks, [
    { id: '49', name: 'Built-in Audio Analog Stereo', default: true, volume: 40, muted: false },
    { id: '52', name: 'HDMI / DisplayPort 1 Output', default: false, volume: 100, muted: true },
  ])
  assert.deepEqual(s.sources, [{ id: '50', name: 'Built-in Audio Analog Stereo', default: true, volume: 85, muted: true }])
  assert.deepEqual(s.streams, [{ id: '63', name: 'Spotify' }])
  assert.deepEqual(audio.parseWpctlVolume('Volume: 0.40 [MUTED]\n'), { volume: 40, muted: true })
  assert.deepEqual(audio.parseWpctlVolume('Volume: 1.00'), { volume: 100, muted: false })
  assert.equal(audio.parseWpctlVolume('erro'), null)
})

test('som: escolhe pactl, senão wpctl; sem os dois, volume null', async () => {
  const exists = (set) => (p) => set.some((n) => p.endsWith(path.sep + n))
  assert.equal(audio.which(['pactl', 'wpctl'], '/usr/bin', exists(['wpctl', 'pactl'])).name, 'pactl')
  assert.equal(audio.which(['pactl', 'wpctl'], '/usr/bin', exists(['wpctl'])).name, 'wpctl')
  const log = fakeLog()
  const none = audio.createAudio({ send: () => {}, log, pathVar: '/usr/bin', exists: () => false })
  assert.equal(none.tool, null)
  assert.deepEqual(await none.controls(), { volume: null, muted: false })
  assert.ok(log.lines.some((l) => /sem pactl nem wpctl/.test(l)))
})

test('som (wpctl): volume e mudo; ids que não vieram na lista são recusados', async () => {
  const runs = []
  const run = async (_file, args) => {
    runs.push(args.join(' '))
    if (args[0] === 'status') return WPCTL_STATUS
    if (args[0] === 'get-volume' && args[1] === '@DEFAULT_AUDIO_SINK@') return 'Volume: 0.40'
    if (args[0] === 'get-volume' && args[1] === '63') return 'Volume: 0.70 [MUTED]'
    return ''
  }
  const sent = []
  const a = audio.createAudio({ send: (m) => sent.push(m), log: fakeLog(), pathVar: '/usr/bin', exists: (p) => p.endsWith(path.sep + 'wpctl'), run })
  assert.equal(a.tool, 'wpctl')
  assert.deepEqual(await a.controls(), { volume: 40, muted: false })
  await a.setVolume(155)
  assert.ok(runs.includes('set-volume @DEFAULT_AUDIO_SINK@ 1.00'))
  const st = await a.read()
  assert.deepEqual(st.apps, [{ ref: '63', pid: 63, name: 'Spotify', volume: 70, muted: true, system: false, icon: null }])
  await a.handle({ type: 'audioDefault', id: '52' })
  assert.ok(runs.includes('set-default 52'))
  runs.length = 0
  await a.handle({ type: 'audioDefault', id: '999; rm -rf ~' })
  assert.deepEqual(runs, [])
  await a.handle({ type: 'audioApp', pid: 63, volume: 30 })
  assert.ok(runs.includes('set-volume 63 0.30'))
})

// ---------- brightness.js ----------
test('brilho: placa preferida, % e valor bruto (nunca 0)', () => {
  assert.equal(br.pickBacklight([{ name: 'nvidia_0', type: 'raw' }, { name: 'intel_backlight', type: 'raw' }, { name: 'acpi_video0', type: 'firmware' }]), 'acpi_video0')
  assert.equal(br.pickBacklight([{ name: 'amdgpu_bl1', type: 'raw' }]), 'amdgpu_bl1')
  assert.equal(br.pickBacklight([]), null)
  assert.equal(br.toPercent(128, 255), 50)
  assert.equal(br.fromPercent(0, 255), 1)
  assert.equal(br.fromPercent(100, 255), 255)
})

test('brilho: lê do /sys e grava pelo logind (sessão auto, sem root)', async () => {
  const dir = tmp()
  fs.mkdirSync(path.join(dir, 'amdgpu_bl1'))
  fs.writeFileSync(path.join(dir, 'amdgpu_bl1', 'brightness'), '102\n')
  fs.writeFileSync(path.join(dir, 'amdgpu_bl1', 'max_brightness'), '255\n')
  fs.writeFileSync(path.join(dir, 'amdgpu_bl1', 'type'), 'raw\n')
  const bus = createMemoryBus({ methods: { 'org.freedesktop.login1|/org/freedesktop/login1/session/auto|org.freedesktop.login1.Session.SetBrightness': (body) => { bus.got = body; return [] } } })
  const b = br.createBrightness({ bus, log: () => {}, dir })
  assert.equal(b.read(), 40)
  assert.equal(await b.set(60), true)
  assert.deepEqual(bus.got, ['backlight', 'amdgpu_bl1', 153])
  assert.equal(br.createBrightness({ bus, log: () => {}, dir: path.join(dir, 'nada') }).read(), null)
  fs.rmSync(dir, { recursive: true, force: true })
})

// ---------- system.js ----------
test('CPU pela diferença do /proc/stat e RAM pelo MemAvailable', () => {
  const a = sys.parseCpuTimes('cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 1 2 3 4\n')
  const b = sys.parseCpuTimes('cpu  150 0 150 900 0 0 0 0 0 0\n')
  assert.deepEqual(a, { idle: 800, total: 1000 })
  assert.equal(sys.cpuPercent(a, b), 50)
  assert.equal(sys.cpuPercent(null, b), 0)
  const mem = sys.parseMeminfo('MemTotal:       32000000 kB\nMemFree:  1000 kB\nMemAvailable:   24000000 kB\n')
  assert.deepEqual(mem, { used: 8000000 * 1024, total: 32000000 * 1024 })
})

test('bateria do note (DisplayDevice) e acessórios do UPower', () => {
  assert.deepEqual(sys.batteryFrom({ IsPresent: true, Type: 2, Percentage: 66.4, State: 1 }, false), { pct: 66, plugged: true, charging: true })
  assert.deepEqual(sys.batteryFrom({ IsPresent: true, Type: 2, Percentage: 50, State: 2 }, true), { pct: 50, plugged: false, charging: false })
  assert.equal(sys.batteryFrom({ IsPresent: false, Type: 2, Percentage: 0 }, false), null)
  assert.equal(sys.batteryFrom(null, undefined), null)
  assert.deepEqual(sys.accessoryFrom('/org/freedesktop/UPower/devices/mouse_dev_AA', { Type: 5, Model: 'MX Master', Percentage: 12, State: 2, IsPresent: true, PowerSupply: false }),
    { id: 'upower:mouse_dev_AA', name: 'MX Master', kind: 'mouse', level: 12, charging: false, hasBattery: true })
  // Sem bateria informada (UPower manda 0 e estado desconhecido): "conectado"
  assert.equal(sys.accessoryFrom('/x/keyboard_dev_BB', { Type: 6, Model: 'K', Percentage: 0, State: 0, PowerSupply: false }).hasBattery, false)
  assert.equal(sys.accessoryFrom('/x/line_power_AC', { Type: 1 }), null)
})

test('nvidia-smi: parser e guarda do runtime_status (não acorda a dGPU)', () => {
  assert.deepEqual(sys.parseNvidiaSmi('12, 45, 300, 8188\n'), { use: 12, temp: 45, memUsed: 300, memTotal: 8188 })
  assert.equal(sys.parseNvidiaSmi(''), null)
  const dir = tmp()
  const dev = path.join(dir, '0000-01-00.0')
  fs.mkdirSync(path.join(dev, 'power'), { recursive: true })
  fs.writeFileSync(path.join(dev, 'vendor'), '0x10de\n')
  fs.writeFileSync(path.join(dev, 'class'), '0x030000\n')
  fs.writeFileSync(path.join(dev, 'power', 'runtime_status'), 'suspended\n')
  fs.mkdirSync(path.join(dir, '0000-00-02.0'))
  fs.writeFileSync(path.join(dir, '0000-00-02.0', 'vendor'), '0x8086\n')
  fs.writeFileSync(path.join(dir, '0000-00-02.0', 'class'), '0x030000\n')
  assert.equal(sys.findNvidiaPci(dir), dev)
  assert.equal(sys.gpuSleeping(dev), true)
  fs.writeFileSync(path.join(dev, 'power', 'runtime_status'), 'active\n')
  assert.equal(sys.gpuSleeping(dev), false)
  assert.equal(sys.gpuSleeping(null), false)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('system: mensagem no formato de lib/device.ts (SystemStats)', async () => {
  const dir = tmp()
  fs.writeFileSync(path.join(dir, 'stat'), 'cpu  100 0 100 800 0 0 0 0\n')
  fs.writeFileSync(path.join(dir, 'meminfo'), 'MemTotal: 16000000 kB\nMemAvailable: 8000000 kB\n')
  const bus = createMemoryBus({
    objects: { 'org.freedesktop.UPower': {
      '/org/freedesktop/UPower/devices/DisplayDevice': { 'org.freedesktop.UPower.Device': { IsPresent: true, Type: 2, Percentage: 80, State: 4 } },
      '/org/freedesktop/UPower': { 'org.freedesktop.UPower': { OnBattery: false } },
    } },
  })
  const s = sys.createSystem({ bus, log: () => {}, nvidiaSmi: null, procDir: dir, pciDir: dir })
  const st = await s.stats()
  assert.deepEqual(st, { type: 'system', cpu: 0, ramUsed: 7.6, ramTotal: 15.3, gpu: null, hasGpu: false, battery: { pct: 80, plugged: true, charging: false } })
  assert.deepEqual(Object.keys(s.mini()), ['type', 'cpu', 'ram'])
  fs.rmSync(dir, { recursive: true, force: true })
})

// ---------- launch.js ----------
test('atalhos: lista fixa, primeiro programa que existe; i3 bloqueia pelo i3lock', () => {
  const exists = (names) => (p) => names.some((n) => p === path.join('/usr/bin', n))
  const i3 = launch.launchTable('i3')
  assert.deepEqual(launch.resolveLaunch('lock', i3, '/usr/bin', exists(['i3lock', 'loginctl'])), { cmd: path.join('/usr/bin', 'i3lock'), args: ['-c', '000000'] })
  assert.deepEqual(launch.resolveLaunch('lock', launch.launchTable('cinnamon'), '/usr/bin', exists(['i3lock', 'loginctl'])), { cmd: path.join('/usr/bin', 'loginctl'), args: ['lock-session'] })
  assert.deepEqual(launch.resolveLaunch('snip', i3, '/usr/bin', exists(['gnome-screenshot'])), { cmd: path.join('/usr/bin', 'gnome-screenshot'), args: ['-i'] })
  assert.equal(launch.resolveLaunch('avell', i3, '/usr/bin', () => true), null)
  assert.equal(launch.resolveLaunch('constructor', i3, '/usr/bin', () => true), null)
  const log = fakeLog()
  const l = launch.createLauncher({ wm: 'i3', log, pathVar: '/usr/bin', exists: () => false })
  assert.equal(l('taskmgr'), false)
  assert.ok(log.lines[0].includes('taskmgr'))
})

test('atalhos de energia e terminal: comando certo, sem executar nada (spawn gravador)', () => {
  const exists = (names) => (p) => names.some((n) => p === path.join('/usr/bin', n))
  const i3 = launch.launchTable('i3')
  const cin = launch.launchTable('cinnamon')
  const at = (t, table, names) => launch.resolveLaunch(t, table, '/usr/bin', exists(names))
  assert.deepEqual(at('sleep', i3, ['systemctl']), { cmd: path.join('/usr/bin', 'systemctl'), args: ['suspend'] })
  assert.deepEqual(at('restart', i3, ['systemctl']), { cmd: path.join('/usr/bin', 'systemctl'), args: ['reboot'] })
  assert.deepEqual(at('shutdown', cin, ['systemctl']), { cmd: path.join('/usr/bin', 'systemctl'), args: ['poweroff'] })
  assert.deepEqual(at('signout', i3, ['i3-msg', 'cinnamon-session-quit']), { cmd: path.join('/usr/bin', 'i3-msg'), args: ['exit'] })
  assert.deepEqual(at('signout', cin, ['i3-msg', 'cinnamon-session-quit']), { cmd: path.join('/usr/bin', 'cinnamon-session-quit'), args: ['--logout', '--no-prompt'] })
  assert.deepEqual(at('terminal', i3, ['x-terminal-emulator', 'gnome-terminal']), { cmd: path.join('/usr/bin', 'x-terminal-emulator'), args: [] })
  assert.equal(at('devmgmt', i3, ['systemctl']), null) // Gerenciador de Dispositivos não existe no Linux
  // pelo lançador: o gravador recebe o comando e nada roda
  const calls = []
  const spawnImpl = (cmd, args) => { calls.push([cmd, args]); return { on() {}, unref() {} } }
  const l = launch.createLauncher({ wm: 'cinnamon', log: fakeLog(), pathVar: '/usr/bin', exists: exists(['systemctl']), spawnImpl })
  assert.equal(l('restart'), true)
  assert.deepEqual(calls, [[path.join('/usr/bin', 'systemctl'), ['reboot']]])
  assert.equal(l('devmgmt'), false)
  assert.equal(calls.length, 1)
})
