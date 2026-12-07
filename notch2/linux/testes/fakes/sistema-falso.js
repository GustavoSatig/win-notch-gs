'use strict'
// NetworkManager, UPower, BlueZ e logind falsos num barramento de sistema privado (teste no WSL, DBUS_SYSTEM_BUS_ADDRESS).
// Cabo ligado, Wi-Fi conectado em "Casa" com 3 redes por perto, bateria em 76% na tomada, mouse sem fio, fone e teclado
// Bluetooth pareados. SetBrightness grava no arquivo da pasta NOTCH_BACKLIGHT_DIR, como o kernel faria.
// Uso: node sistema-falso.js   (escreve PRONTO quando os nomes estão no barramento)

const fs = require('node:fs')
const path = require('node:path')
const dbus = require('@particle/dbus-next')
const { Variant } = dbus
const { serve, dbusError } = require('./servico-dbus')

const NM = 'org.freedesktop.NetworkManager'
const NMP = '/org/freedesktop/NetworkManager'
const ssid = (s) => Buffer.from(s, 'utf8')
const backlight = process.env.NOTCH_BACKLIGHT_DIR || ''

/** Ponto de acesso @param {string} name @param {number} strength @param {number} freq @param {number} rsn */
const ap = (name, strength, freq, rsn) => ({
  [`${NM}.AccessPoint`]: { props: { Ssid: ['ay', ssid(name)], Strength: ['y', strength], Frequency: ['u', freq], Flags: ['u', rsn ? 1 : 0], WpaFlags: ['u', 0], RsnFlags: ['u', rsn] } },
})

async function main() {
  const bus = dbus.systemBus()
  let nextConn = 10
  let nextActive = 10
  const objects = {
    // NetworkManager
    [NMP]: {
      [NM]: {
        props: { WirelessEnabled: ['b', true], NetworkingEnabled: ['b', true], State: ['u', 70] },
        methods: {
          GetDevices: { out: 'ao', fn: () => [[`${NMP}/Devices/1`, `${NMP}/Devices/2`]] },
          ActivateConnection: { out: 'o', fn: ([conn]) => { console.log(`ActivateConnection ${conn}`); return [activeFor()] } },
          AddAndActivateConnection: {
            out: 'oo',
            fn: ([settings, , apPath]) => {
              const sec = settings['802-11-wireless-security']
              const key = sec && sec.psk ? sec.psk.value : ''
              const name = Buffer.from(settings['802-11-wireless'].ssid.value).toString('utf8')
              console.log(`AddAndActivateConnection ssid=${name} key-mgmt=${sec ? sec['key-mgmt'].value : 'nenhuma'} senha=${key ? key.length + ' caracteres' : 'nenhuma'} ap=${apPath}`)
              if (key && key !== 'senha-certa') return [addConn(name), activeFor(4)] // senha errada: desativa
              return [addConn(name), activeFor()]
            },
          },
        },
        onSet: (name, value) => console.log(`Set ${name}=${value}`),
      },
    },
    [`${NMP}/Devices/1`]: {
      [`${NM}.Device`]: { props: { DeviceType: ['u', 1], State: ['u', 100], Interface: ['s', 'enp3s0'], Ip4Config: ['o', `${NMP}/IP4Config/1`] } },
      [`${NM}.Device.Wired`]: { props: { Speed: ['u', 1000] } },
    },
    [`${NMP}/Devices/2`]: {
      [`${NM}.Device`]: { props: { DeviceType: ['u', 2], State: ['u', 100], Interface: ['s', 'wlp2s0'], Ip4Config: ['o', `${NMP}/IP4Config/2`] } },
      [`${NM}.Device.Wireless`]: {
        props: { ActiveAccessPoint: ['o', `${NMP}/AccessPoint/1`], Bitrate: ['u', 866700], LastScan: ['x', 0n] },
        methods: {
          GetAllAccessPoints: { out: 'ao', fn: () => [[1, 2, 3].map((n) => `${NMP}/AccessPoint/${n}`)] },
          RequestScan: { fn: () => console.log('RequestScan') },
        },
      },
    },
    [`${NMP}/IP4Config/1`]: { [`${NM}.IP4Config`]: { props: { AddressData: ['aa{sv}', [{ address: new Variant('s', '192.168.0.20'), prefix: new Variant('u', 24) }]], Gateway: ['s', '192.168.0.1'] } } },
    [`${NMP}/IP4Config/2`]: { [`${NM}.IP4Config`]: { props: { AddressData: ['aa{sv}', [{ address: new Variant('s', '192.168.0.31'), prefix: new Variant('u', 24) }]], Gateway: ['s', '192.168.0.1'] } } },
    [`${NMP}/AccessPoint/1`]: ap('Casa', 82, 5180, 0x100),
    [`${NMP}/AccessPoint/2`]: ap('Vizinho 2.4', 47, 2437, 0x100),
    [`${NMP}/AccessPoint/3`]: ap('Café Aberto', 30, 2412, 0),
    [`${NMP}/Settings`]: {
      [`${NM}.Settings`]: { props: {}, methods: { ListConnections: { out: 'ao', fn: () => [Object.keys(objects).filter((p) => p.startsWith(`${NMP}/Settings/`))] } } },
    },
    [`${NMP}/Settings/1`]: conn('Casa'),
    [`${NMP}/Settings/2`]: { [`${NM}.Settings.Connection`]: { props: {}, methods: { GetSettings: { out: 'a{sa{sv}}', fn: () => [{ connection: { id: new Variant('s', 'Cabo'), type: new Variant('s', '802-3-ethernet') } }] } } } },

    // UPower
    '/org/freedesktop/UPower': {
      'org.freedesktop.UPower': {
        props: { OnBattery: ['b', false] },
        methods: { EnumerateDevices: { out: 'ao', fn: () => [['/org/freedesktop/UPower/devices/battery_BAT0', '/org/freedesktop/UPower/devices/mouse_hidpp_1', '/org/freedesktop/UPower/devices/line_power_AC']] } },
      },
    },
    '/org/freedesktop/UPower/devices/DisplayDevice': upower({ Type: ['u', 2], IsPresent: ['b', true], Percentage: ['d', 76], State: ['u', 1], PowerSupply: ['b', true] }),
    '/org/freedesktop/UPower/devices/battery_BAT0': upower({ Type: ['u', 2], IsPresent: ['b', true], Percentage: ['d', 76], State: ['u', 1], PowerSupply: ['b', true], Model: ['s', 'BAT0'] }),
    '/org/freedesktop/UPower/devices/mouse_hidpp_1': upower({ Type: ['u', 5], IsPresent: ['b', true], Percentage: ['d', 55], State: ['u', 2], PowerSupply: ['b', false], Model: ['s', 'MX Master 3'] }),
    '/org/freedesktop/UPower/devices/line_power_AC': upower({ Type: ['u', 1], IsPresent: ['b', true], Online: ['b', true] }),

    // BlueZ
    '/': {},
    '/org/bluez/hci0': {
      'org.bluez.Adapter1': { props: { Powered: ['b', true], Address: ['s', '00:11:22:33:44:55'], Alias: ['s', 'note'] }, onSet: (n, v) => console.log(`BlueZ ${n}=${v}`) },
    },
    '/org/bluez/hci0/dev_AA_BB_CC_DD_EE_01': btDevice('AA:BB:CC:DD:EE:01', 'Fone WH-1000', 'audio-headset', true, 'public', 80),
    '/org/bluez/hci0/dev_AA_BB_CC_DD_EE_02': btDevice('AA:BB:CC:DD:EE:02', 'Teclado K380', 'input-keyboard', false, 'random', null),

    // logind (brilho)
    '/org/freedesktop/login1/session/auto': {
      'org.freedesktop.login1.Session': {
        props: {},
        methods: {
          SetBrightness: {
            fn: ([subsystem, name, value]) => {
              if (subsystem !== 'backlight' || !backlight) throw dbusError('org.freedesktop.DBus.Error.AccessDenied', 'sem backlight')
              fs.writeFileSync(path.join(backlight, name, 'brightness'), `${value}\n`)
              console.log(`SetBrightness ${name}=${value}`)
            },
          },
        },
      },
    },
  }

  function conn(name) {
    return { [`${NM}.Settings.Connection`]: { props: {}, methods: {
      GetSettings: { out: 'a{sa{sv}}', fn: () => [{ connection: { id: new Variant('s', name), type: new Variant('s', '802-11-wireless') }, '802-11-wireless': { ssid: new Variant('ay', ssid(name)) } }] },
      Delete: { fn: (_b, msg) => { console.log(`Delete ${msg.path}`); delete objects[msg.path] } },
    } } }
  }
  function addConn(name) {
    const p = `${NMP}/Settings/${nextConn++}`
    objects[p] = conn(name)
    return p
  }
  function activeFor(state = 2) {
    const p = `${NMP}/ActiveConnection/${nextActive++}`
    objects[p] = { [`${NM}.Connection.Active`]: { props: { State: ['u', 1] } } }
    setTimeout(() => { objects[p][`${NM}.Connection.Active`].props.State[1] = state }, 1200)
    return p
  }
  function upower(props) { return { 'org.freedesktop.UPower.Device': { props } } }
  function btDevice(addr, alias, icon, connected, type, battery) {
    const o = {
      'org.bluez.Device1': {
        props: { Address: ['s', addr], Alias: ['s', alias], Icon: ['s', icon], Paired: ['b', true], Connected: ['b', connected], AddressType: ['s', type], Adapter: ['o', '/org/bluez/hci0'] },
        methods: {
          Connect: { fn: (_b, msg) => new Promise((r) => setTimeout(() => { svc.set(msg.path, 'org.bluez.Device1', 'Connected', true); console.log(`Connect ${alias}`); r(undefined) }, 1500)) },
          Disconnect: { fn: (_b, msg) => { svc.set(msg.path, 'org.bluez.Device1', 'Connected', false); console.log(`Disconnect ${alias}`) } },
        },
      },
    }
    if (battery !== null) o['org.bluez.Battery1'] = { props: { Percentage: ['y', battery] } }
    return o
  }

  const svc = serve(bus, objects)
  for (const name of [NM, 'org.freedesktop.UPower', 'org.bluez', 'org.freedesktop.login1']) await bus.requestName(name, 0)
  console.log('PRONTO')
}

main().catch((e) => { console.error(e); process.exit(1) })
