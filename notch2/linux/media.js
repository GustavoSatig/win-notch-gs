// @ts-check
'use strict'
// Mídia pelo MPRIS (D-Bus da sessão): Spotify, navegador, players. Mesmo formato do host do Windows (ui/src/lib/media.ts).
//   lista:   nomes org.mpris.MediaPlayer2.* (o playerctld é só um espelho do player ativo: fica de fora)
//   eventos: NameOwnerChanged (player abriu/fechou), PropertiesChanged (música, play/pause) e Seeked (pulou)
//   posição: o MPRIS não avisa a posição; só é lida com o painel aberto (a cada 1,5 s), ao mudar de música e no Seeked
//   capa:    mpris:artUrl; file:// lida do disco e https:// baixada (5 s, 2 MB no máximo); vai uma vez por chave na mensagem "image"
// Com o notch fechado não há timer: só os sinais.

const fs = require('node:fs')
const { fileURLToPath } = require('node:url')

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.'
const MPRIS_PATH = '/org/mpris/MediaPlayer2'
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player'
const ROOT_IFACE = 'org.mpris.MediaPlayer2'
const POSITION_MS = 1500
const SOON_MS = 350
const MAX_MEDIA = 3
const COVER_MAX_BYTES = 2 * 1024 * 1024
const COVER_TIMEOUT_MS = 5000
const DRIFT_S = 2 // posição lida longe da estimada mais que isso = pulou: manda de novo

/** @typedef {import('./dbus').Bus} Bus */
/** @typedef {{ id: string, app: string, title: string, artist: string, playing: boolean, canPrev: boolean, canNext: boolean, position: number, duration: number, positionAt: number, cover: string | null, icon: string | null }} MediaSession */

/** Nome de player MPRIS que entra na lista? (fora o playerctld, que repete o player ativo) @param {string} name */
function isPlayerName(name) {
  return typeof name === 'string' && name.startsWith(MPRIS_PREFIX) && !name.startsWith(MPRIS_PREFIX + 'playerctld')
}

/** Nome do app quando o player não diz (Identity): "org.mpris.MediaPlayer2.spotify" -> "Spotify"; "firefox.instance_1_2" -> "Firefox" @param {string} busName */
function appFromBusName(busName) {
  const tail = busName.slice(MPRIS_PREFIX.length).split('.')[0] || busName
  return tail.charAt(0).toUpperCase() + tail.slice(1)
}

/** @param {any} v */
function text(v) {
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' && x).join(', ')
  return typeof v === 'string' ? v : ''
}

/** Microssegundos (número ou BigInt) em segundos com 1 casa @param {any} us */
function seconds(us) {
  const n = Number(us)
  return Number.isFinite(n) && n > 0 ? Math.round(n / 100000) / 10 : 0
}

/** Chave da capa (muda com a música) @param {string} id @param {string} title @param {string} artist */
function coverKey(id, title, artist) {
  return `cover:${id}|${title}|${artist}`
}

/**
 * Estado do player (propriedades do MPRIS já sem Variant) -> sessão da interface. null = sem título (nada para mostrar).
 * @param {string} id nome do player no barramento
 * @param {{ player: Record<string, any>, identity?: string, position?: number, positionAt: number, cover: string | null }} p
 * @returns {MediaSession | null}
 */
function buildSession(id, { player, identity, position, positionAt, cover }) {
  const meta = player && typeof player.Metadata === 'object' && player.Metadata ? player.Metadata : {}
  const title = text(meta['xesam:title'])
  if (!title) return null
  return {
    id,
    app: identity || appFromBusName(id),
    title,
    artist: text(meta['xesam:artist']) || text(meta['xesam:albumArtist']),
    playing: player.PlaybackStatus === 'Playing',
    canPrev: player.CanGoPrevious !== false && player.CanControl !== false,
    canNext: player.CanGoNext !== false && player.CanControl !== false,
    position: seconds(position ?? player.Position),
    duration: seconds(meta['mpris:length']),
    positionAt,
    cover,
    icon: null,
  }
}

/** Tocando primeiro, no máximo 3 @param {MediaSession[]} list */
function pickSessions(list) {
  return [...list].sort((a, b) => Number(b.playing) - Number(a.playing)).slice(0, MAX_MEDIA)
}

/** Assinatura do que a interface mostra (sem a posição: ela anda sozinha na interface) @param {MediaSession[]} list */
function mediaSignature(list) {
  return list.map((m) => [m.id, m.title, m.artist, m.playing, m.duration, m.cover, m.canPrev, m.canNext].join('|')).join(';')
}

/** A posição lida está longe da que a interface estima? (pulou, ou a lista é nova) @param {MediaSession | undefined} sent @param {MediaSession} now */
function drifted(sent, now) {
  if (!sent) return true
  if (!now.duration) return false
  const elapsed = sent.playing ? Math.max(0, (now.positionAt - sent.positionAt) / 1000) : 0
  const expected = Math.min(sent.duration, sent.position + elapsed)
  return Math.abs(expected - now.position) > DRIFT_S
}

/** Tipo da imagem pelos primeiros bytes (PNG, JPEG, WebP, GIF); null se não for imagem @param {Buffer} b */
function imageMime(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (b.length > 6 && b.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  return null
}

/** Endereço da capa aceito? Só file:// e https:// @param {unknown} url */
function coverSource(url) {
  if (typeof url !== 'string' || !url) return null
  if (url.startsWith('file://')) return 'file'
  if (url.startsWith('https://')) return 'https'
  return null
}

/**
 * Bytes da capa, ou null. file:// do disco; https:// com fetch (5 s, 2 MB).
 * @param {string} url @param {{ fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<Buffer | null>}
 */
async function loadCover(url, { fetchImpl = globalThis.fetch } = {}) {
  const kind = coverSource(url)
  try {
    if (kind === 'file') {
      const file = fileURLToPath(url)
      if (fs.statSync(file).size > COVER_MAX_BYTES) return null
      return fs.readFileSync(file)
    }
    if (kind === 'https' && fetchImpl) {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS), redirect: 'follow' })
      if (!res.ok) return null
      const declared = Number(res.headers.get('content-length') || 0)
      if (declared > COVER_MAX_BYTES) return null
      const buf = Buffer.from(await res.arrayBuffer())
      return buf.length > COVER_MAX_BYTES ? null : buf
    }
  } catch { /* sem capa */ }
  return null
}

/**
 * @param {{ bus: Bus, send: (m: object) => void, log: (m: string) => void, now?: () => number, fetchImpl?: typeof fetch, raise?: (id: string, identity: string, desktopEntry: string) => Promise<boolean> }} deps
 */
function createMedia({ bus, send, log, now = Date.now, fetchImpl, raise }) {
  /** @type {Map<string, { owner: string | null, identity: string, desktopEntry: string, canRaise: boolean, player: Record<string, any>, position?: number, positionAt: number }>} */
  const players = new Map()
  /** @type {Map<string, boolean>} chave -> true (mandada) | false (sem imagem) */
  const imageCache = new Map()
  /** @type {Set<string>} capas sendo baixadas */
  const loading = new Set()
  /** @type {MediaSession[]} */
  let sent = []
  let signatureSent = ''
  let running = false
  let panelOpen = false
  /** sono profundo: sem timer de posição */
  let sleeping = false
  /** @type {(() => void)[]} */
  let unsubscribe = []
  /** @type {NodeJS.Timeout | null} */
  let positionTimer = null
  /** @type {NodeJS.Timeout | null} */
  let soonTimer = null

  /** Nome conhecido do player dono de um nome único (sinais chegam com o nome único) @param {string} owner */
  function byOwner(owner) {
    for (const [id, p] of players) if (p.owner === owner) return id
    return null
  }

  /** Lê tudo de um player (propriedades do Player e do objeto raiz) @param {string} id */
  async function readPlayer(id) {
    const [player, root, owner] = await Promise.all([bus.getAll(id, MPRIS_PATH, PLAYER_IFACE), bus.getAll(id, MPRIS_PATH, ROOT_IFACE), bus.nameOwner(id)])
    if (!player) { players.delete(id); return }
    players.set(id, {
      owner,
      identity: root && typeof root.Identity === 'string' ? root.Identity : '',
      desktopEntry: root && typeof root.DesktopEntry === 'string' ? root.DesktopEntry : '',
      canRaise: Boolean(root && root.CanRaise),
      player,
      position: typeof player.Position === 'number' ? player.Position : undefined,
      positionAt: now(),
    })
  }

  /** Relê a posição de quem está tocando (painel aberto) */
  async function readPositions() {
    await Promise.all([...players.entries()].map(async ([id, p]) => {
      if (p.player.PlaybackStatus !== 'Playing') return
      const pos = await bus.getProp(id, MPRIS_PATH, PLAYER_IFACE, 'Position')
      if (typeof pos === 'number') { p.position = pos; p.positionAt = now() }
    }))
  }

  /** Capa da música atual: manda a imagem uma vez por chave; devolve a chave ou null @param {string} id @param {Record<string, any>} player */
  function coverFor(id, player) {
    const meta = player.Metadata || {}
    const title = text(meta['xesam:title'])
    const key = coverKey(id, title, text(meta['xesam:artist']))
    if (imageCache.has(key)) return imageCache.get(key) ? key : null
    const url = meta['mpris:artUrl']
    if (!coverSource(url)) return null
    if (!loading.has(key)) {
      loading.add(key)
      loadCover(url, { fetchImpl }).then((bytes) => {
        loading.delete(key)
        const mime = bytes ? imageMime(bytes) : null
        imageCache.set(key, Boolean(mime))
        if (bytes && mime) {
          send({ type: 'image', key, data: `data:${mime};base64,${bytes.toString('base64')}` })
          signatureSent = '' // a lista vai de novo, agora com a chave da capa
          publish()
        }
      })
    }
    return null
  }

  /** Monta a lista e manda se mudou (ou se a posição de alguém pulou) */
  function publish() {
    if (!running) return
    /** @type {MediaSession[]} */
    const list = []
    for (const [id, p] of players) {
      const s = buildSession(id, { player: p.player, identity: p.identity, position: p.position, positionAt: p.positionAt, cover: coverFor(id, p.player) })
      if (s) list.push(s)
    }
    const picked = pickSessions(list)
    const sig = mediaSignature(picked)
    const moved = picked.some((m) => drifted(sent.find((x) => x.id === m.id), m))
    if (sig === signatureSent && !moved) return
    signatureSent = sig
    sent = picked
    send({ type: 'media', sessions: picked })
  }

  /** Relê um player e publica logo depois (junta rajadas de sinais) @param {string} [id] */
  function soon(id) {
    if (soonTimer) clearTimeout(soonTimer)
    soonTimer = setTimeout(async () => {
      soonTimer = null
      try {
        if (id) await readPlayer(id)
        publish()
      } catch (e) { log(`Mídia: ${e}`) }
    }, SOON_MS)
  }

  async function refreshAll() {
    const names = (await bus.listNames()).filter(isPlayerName)
    for (const id of [...players.keys()]) if (!names.includes(id)) players.delete(id)
    await Promise.all(names.map(readPlayer))
    publish()
  }

  function syncPositionTimer() {
    const want = running && panelOpen && !sleeping
    if (want && !positionTimer) {
      positionTimer = setInterval(() => { readPositions().then(publish).catch((e) => log(`Mídia (posição): ${e}`)) }, POSITION_MS)
    } else if (!want && positionTimer) {
      clearInterval(positionTimer)
      positionTimer = null
    }
  }

  async function start() {
    if (running) return
    running = true
    if (!bus.get()) { send({ type: 'media', sessions: [] }); return }
    unsubscribe = [
      bus.onSignal({ sender: 'org.freedesktop.DBus', interface: 'org.freedesktop.DBus', member: 'NameOwnerChanged', arg0namespace: 'org.mpris.MediaPlayer2' }, (msg) => {
        const [name, , newOwner] = msg.body
        if (!isPlayerName(name)) return
        if (newOwner) soon(name)
        else { players.delete(name); publish() }
      }),
      bus.onSignal({ path: MPRIS_PATH, interface: 'org.freedesktop.DBus.Properties', member: 'PropertiesChanged' }, (msg) => {
        const id = byOwner(msg.sender)
        const [iface, changed] = msg.body
        if (!id || iface !== PLAYER_IFACE || !changed) return
        const p = players.get(id)
        if (!p) return
        const trackChanged = changed.Metadata !== undefined
        Object.assign(p.player, changed)
        if (trackChanged || changed.PlaybackStatus !== undefined) soon(id) // posição nova junto com a música / o play
        else publish()
      }),
      bus.onSignal({ path: MPRIS_PATH, interface: PLAYER_IFACE, member: 'Seeked' }, (msg) => {
        const id = byOwner(msg.sender)
        const p = id ? players.get(id) : null
        if (!p) return
        p.position = Number(msg.body[0])
        p.positionAt = now()
        publish()
      }),
    ]
    try { await refreshAll() } catch (e) { log(`Mídia: ${e}`) }
    syncPositionTimer()
  }

  function stop() {
    running = false
    for (const u of unsubscribe) u()
    unsubscribe = []
    if (soonTimer) { clearTimeout(soonTimer); soonTimer = null }
    syncPositionTimer()
    players.clear()
    sent = []
    signatureSent = ''
    send({ type: 'media', sessions: [] })
  }

  /** A interface recarregou: manda as capas e a lista de novo */
  function reset() {
    imageCache.clear()
    signatureSent = ''
    sent = []
    if (running) refreshAll().catch((e) => log(`Mídia: ${e}`))
  }

  /** Sono profundo: para o timer de posição (os sinais do D-Bus continuam, não custam nada); ao acordar, relê a posição @param {boolean} on */
  function setSleeping(on) {
    if (on === sleeping) return
    sleeping = on
    syncPositionTimer()
    if (!on && running && panelOpen) readPositions().then(publish).catch(() => {})
  }

  /** @param {boolean} open */
  function setPanelOpen(open) {
    panelOpen = open
    syncPositionTimer()
    if (open && running) readPositions().then(publish).catch(() => {})
  }

  /** Botões do card: só para player da lista @param {unknown} id @param {unknown} action */
  async function action(id, action) {
    const member = { playpause: 'PlayPause', next: 'Next', prev: 'Previous' }[String(action)]
    if (typeof id !== 'string' || !players.has(id) || !member) return false
    await bus.call({ destination: id, path: MPRIS_PATH, interface: PLAYER_IFACE, member })
    soon(id)
    return true
  }

  /** Clique no card: Raise do MPRIS (se o player deixa) ou a janela do app pelo X11 @param {unknown} id */
  async function focus(id) {
    if (typeof id !== 'string') return false
    const p = players.get(id)
    if (!p) return false
    if (p.canRaise) {
      const r = await bus.call({ destination: id, path: MPRIS_PATH, interface: ROOT_IFACE, member: 'Raise' })
      if (r) return true
    }
    return raise ? raise(id, p.identity, p.desktopEntry) : false
  }

  return { start, stop, reset, setPanelOpen, setSleeping, action, focus, get running() { return running } }
}

module.exports = { createMedia, isPlayerName, appFromBusName, buildSession, pickSessions, mediaSignature, drifted, imageMime, coverSource, coverKey, loadCover, seconds }
