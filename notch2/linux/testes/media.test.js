'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const m = require('../media')
const { createMemoryBus } = require('./fakes/memory-bus')

const SPOTIFY = 'org.mpris.MediaPlayer2.spotify'
const PATH = '/org/mpris/MediaPlayer2'
const PLAYER = 'org.mpris.MediaPlayer2.Player'

function spotifyBus(extra = {}) {
  return createMemoryBus({
    objects: {
      [SPOTIFY]: {
        [PATH]: {
          [PLAYER]: {
            PlaybackStatus: 'Playing', CanGoNext: true, CanGoPrevious: true, CanControl: true, Position: 30_000_000,
            Metadata: { 'xesam:title': 'Música', 'xesam:artist': ['Banda A', 'Banda B'], 'mpris:length': 200_000_000, 'mpris:artUrl': '' },
          },
          'org.mpris.MediaPlayer2': { Identity: 'Spotify', DesktopEntry: 'spotify', CanRaise: false },
        },
      },
      'org.mpris.MediaPlayer2.playerctld': { [PATH]: { [PLAYER]: { PlaybackStatus: 'Playing', Metadata: { 'xesam:title': 'Música' } } } },
      'org.freedesktop.Notifications': {},
      ...extra,
    },
    owners: { [SPOTIFY]: ':1.42' },
    methods: {
      [`${SPOTIFY}|${PATH}|${PLAYER}.PlayPause`]: () => [],
      [`${SPOTIFY}|${PATH}|${PLAYER}.Next`]: () => [],
    },
  })
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

test('nomes MPRIS: playerctld fica de fora (espelho do player ativo)', () => {
  assert.equal(m.isPlayerName(SPOTIFY), true)
  assert.equal(m.isPlayerName('org.mpris.MediaPlayer2.firefox.instance_1_23'), true)
  assert.equal(m.isPlayerName('org.mpris.MediaPlayer2.playerctld'), false)
  assert.equal(m.isPlayerName('org.freedesktop.Notifications'), false)
  assert.equal(m.appFromBusName('org.mpris.MediaPlayer2.firefox.instance_1_23'), 'Firefox')
})

test('sessão no formato de lib/media.ts: segundos, artistas juntos, sem título = nada', () => {
  const s = m.buildSession(SPOTIFY, {
    player: { PlaybackStatus: 'Playing', CanGoNext: true, CanGoPrevious: false, Metadata: { 'xesam:title': 'T', 'xesam:artist': ['A', 'B'], 'mpris:length': 123_456_789n } },
    identity: 'Spotify', position: 61_000_000, positionAt: 1000, cover: null,
  })
  assert.deepEqual(s, { id: SPOTIFY, app: 'Spotify', title: 'T', artist: 'A, B', playing: true, canPrev: false, canNext: true, position: 61, duration: 123.5, positionAt: 1000, cover: null, icon: null })
  assert.equal(m.buildSession(SPOTIFY, { player: { Metadata: {} }, positionAt: 0, cover: null }), null)
  // CanControl falso desliga os botões
  assert.equal(m.buildSession(SPOTIFY, { player: { CanControl: false, Metadata: { 'xesam:title': 'x' } }, positionAt: 0, cover: null }).canNext, false)
})

test('tocando primeiro, no máximo 3; assinatura ignora a posição', () => {
  const mk = (id, playing) => ({ id, playing, title: id, artist: '', duration: 1, cover: null, canPrev: true, canNext: true, position: 0, positionAt: 0, app: '', icon: null })
  const list = m.pickSessions([mk('a', false), mk('b', true), mk('c', false), mk('d', true)])
  assert.deepEqual(list.map((x) => x.id), ['b', 'd', 'a'])
  assert.equal(m.mediaSignature([{ ...mk('a', true), position: 1 }]), m.mediaSignature([{ ...mk('a', true), position: 50 }]))
})

test('posição: só manda de novo se pulou mais de 2 s do que a interface estima', () => {
  const sent = { id: 'a', playing: true, position: 10, duration: 100, positionAt: 0 }
  assert.equal(m.drifted(sent, { ...sent, position: 15, positionAt: 5000 }), false)
  assert.equal(m.drifted(sent, { ...sent, position: 40, positionAt: 5000 }), true)
  assert.equal(m.drifted(undefined, sent), true)
})

test('capa: só file:// e https://; tipo pelos bytes', () => {
  assert.equal(m.coverSource('file:///tmp/a.png'), 'file')
  assert.equal(m.coverSource('https://i.scdn.co/image/x'), 'https')
  assert.equal(m.coverSource('http://x/a.jpg'), null)
  assert.equal(m.coverSource('data:image/png;base64,AA'), null)
  assert.equal(m.imageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png')
  assert.equal(m.imageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(m.imageMime(Buffer.from('não é imagem')), null)
})

test('capa https: limite de 2 MB e erro do servidor = sem capa', async () => {
  const big = { ok: true, headers: new Map([['content-length', String(3 * 1024 * 1024)]]), arrayBuffer: async () => new ArrayBuffer(8) }
  assert.equal(await m.loadCover('https://x/y', { fetchImpl: async () => big }), null)
  const bad = { ok: false, headers: new Map(), arrayBuffer: async () => new ArrayBuffer(8) }
  assert.equal(await m.loadCover('https://x/y', { fetchImpl: async () => bad }), null)
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])
  const ok = { ok: true, headers: new Map(), arrayBuffer: async () => jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + jpg.length) }
  assert.deepEqual(await m.loadCover('https://x/y', { fetchImpl: async () => ok }), jpg)
})

test('host: lista o Spotify (sem o playerctld), reage a PropertiesChanged e manda a capa uma vez', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-media-'))
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  fs.writeFileSync(path.join(dir, 'capa.png'), png)
  const bus = spotifyBus()
  bus.objects[SPOTIFY][PATH][PLAYER].Metadata['mpris:artUrl'] = pathToFileURL(path.join(dir, 'capa.png')).toString()
  const sent = []
  const media = m.createMedia({ bus, send: (x) => sent.push(x), log: () => {}, now: () => 5000 })
  await media.start()
  await wait(20)
  const lists = () => sent.filter((x) => x.type === 'media')
  const images = () => sent.filter((x) => x.type === 'image')
  assert.equal(images().length, 1)
  assert.match(images()[0].data, /^data:image\/png;base64,/)
  const last = lists().at(-1)
  assert.equal(last.sessions.length, 1)
  assert.equal(last.sessions[0].app, 'Spotify')
  assert.equal(last.sessions[0].artist, 'Banda A, Banda B')
  assert.equal(last.sessions[0].cover, images()[0].key)
  assert.equal(last.sessions[0].position, 30)

  // pausa: chega pelo sinal do nome único do player
  bus.emit({ sender: ':1.42', path: PATH, interface: 'org.freedesktop.DBus.Properties', member: 'PropertiesChanged', body: [PLAYER, { PlaybackStatus: 'Paused' }, []] })
  bus.objects[SPOTIFY][PATH][PLAYER].PlaybackStatus = 'Paused'
  await wait(450)
  assert.equal(lists().at(-1).sessions[0].playing, false)

  // botões: só player da lista
  assert.equal(await media.action(SPOTIFY, 'playpause'), true)
  assert.equal(await media.action('org.mpris.MediaPlayer2.outro', 'playpause'), false)
  assert.equal(await media.action(SPOTIFY, 'rm -rf'), false)
  assert.ok(bus.calls.some((c) => c.member === 'PlayPause' && c.destination === SPOTIFY))

  // player fechou
  bus.emit({ sender: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'NameOwnerChanged', body: [SPOTIFY, ':1.42', ''] })
  assert.deepEqual(lists().at(-1).sessions, [])
  media.stop()
  assert.equal(bus.subscriptions, 0)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('host: posição só com o painel aberto (sem timer com o notch fechado)', async () => {
  const bus = spotifyBus()
  const media = m.createMedia({ bus, send: () => {}, log: () => {} })
  await media.start()
  const before = bus.calls.filter((c) => c.member === 'Get').length
  await wait(1700)
  assert.equal(bus.calls.filter((c) => c.member === 'Get').length, before, 'fechado: nenhuma leitura de posição')
  media.setPanelOpen(true)
  await wait(1700)
  assert.ok(bus.calls.filter((c) => c.member === 'Get').length > before)
  media.stop()
})

test('host: sono profundo para a posição mesmo com o painel aberto; acordar relê e religa', async () => {
  const bus = spotifyBus()
  const media = m.createMedia({ bus, send: () => {}, log: () => {} })
  await media.start()
  media.setSleeping(true)
  media.setPanelOpen(true)
  const gets = () => bus.calls.filter((c) => c.member === 'Get').length
  const before = gets()
  await wait(1700)
  assert.equal(gets(), before, 'dormindo: nenhuma leitura de posição')
  media.setSleeping(false)
  await wait(1700)
  assert.ok(gets() > before, 'acordou: posição volta')
  media.stop()
})
