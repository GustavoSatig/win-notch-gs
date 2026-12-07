'use strict'
// Player MPRIS falso no barramento da sessão (teste no WSL): "Spotify" tocando, com capa file://, e um playerctld que espelha
// (o host tem que mostrar só um). PlayPause/Next mudam o estado e emitem PropertiesChanged, como o player de verdade.
// Uso: dbus-run-session -- node mpris-falso.js <capa.png>   (escreve PRONTO quando os nomes estão no barramento)

const dbus = require('@particle/dbus-next')
const { pathToFileURL } = require('node:url')
const { Variant } = dbus
const { serve } = require('./servico-dbus')

const cover = process.argv[2] || ''
const PATH = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'
const tracks = [
  { title: 'Faixa de Teste', artist: ['Banda Falsa'], length: 215_000_000 },
  { title: 'Segunda Faixa', artist: ['Outra Banda', 'Participação'], length: 187_000_000 },
]
let current = 0
let startedAt = Date.now() - 42_000
let playing = true

function metadata() {
  const t = tracks[current]
  return {
    'mpris:trackid': new Variant('o', `/fake/track/${current}`),
    'mpris:length': new Variant('x', BigInt(t.length)),
    'xesam:title': new Variant('s', t.title),
    'xesam:artist': new Variant('as', t.artist),
    'mpris:artUrl': new Variant('s', cover ? pathToFileURL(cover).toString() : ''),
  }
}
const position = () => BigInt((playing ? Date.now() - startedAt : 42_000) * 1000)

async function main() {
  const bus = dbus.sessionBus()
  const objects = {
    [PATH]: {
      'org.mpris.MediaPlayer2': { props: { Identity: ['s', 'Spotify'], DesktopEntry: ['s', 'spotify'], CanRaise: ['b', false] } },
      [PLAYER]: {
        props: {
          PlaybackStatus: ['s', 'Playing'], Metadata: ['a{sv}', metadata()], Position: ['x', position()],
          CanGoNext: ['b', true], CanGoPrevious: ['b', true], CanControl: ['b', true], CanPlay: ['b', true], CanPause: ['b', true],
        },
        methods: {
          PlayPause: { fn: () => { playing = !playing; svc.set(PATH, PLAYER, 'PlaybackStatus', playing ? 'Playing' : 'Paused'); console.log(`PlayPause -> ${playing}`) } },
          Next: { fn: () => { current = (current + 1) % tracks.length; startedAt = Date.now(); svc.set(PATH, PLAYER, 'Metadata', metadata()); console.log(`Next -> ${tracks[current].title}`) } },
          Previous: { fn: () => { current = (current + tracks.length - 1) % tracks.length; startedAt = Date.now(); svc.set(PATH, PLAYER, 'Metadata', metadata()) } },
        },
      },
    },
  }
  const svc = serve(bus, objects)
  // Position é lida na hora
  setInterval(() => { objects[PATH][PLAYER].props.Position[1] = position() }, 200)
  await bus.requestName('org.mpris.MediaPlayer2.spotify', 0)
  await bus.requestName('org.mpris.MediaPlayer2.playerctld', 0)
  console.log('PRONTO')
}

main().catch((e) => { console.error(e); process.exit(1) })
