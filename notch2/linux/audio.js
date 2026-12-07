// @ts-check
'use strict'
// Som: volume e mudo da saída padrão (aba Note) e a tela "Som" (saídas, microfones, microfone mudo, volume por app).
// Dois jeitos, escolhidos na hora pelo que existe no PATH:
//   pactl (pulseaudio-utils, também fala com o PipeWire): `pactl -f json list ...`; com a tela aberta, `pactl subscribe` avisa as mudanças
//   wpctl (WirePlumber, PipeWire sem pactl): `wpctl status` + `wpctl get-volume`; com a tela aberta, relê a cada 1,5 s
// Sem nenhum dos dois: volume null (a interface esconde o controle). Formato: ui/src/lib/sound.ts e device.ts.
// Ids que a interface manda (dispositivo, app) só valem se vieram na última lista.

const path = require('node:path')
const fs = require('node:fs')
const { execFile, spawn } = require('node:child_process')

const AUDIO_MS = 1500
const SUBSCRIBE_DEBOUNCE_MS = 150
const RUN_TIMEOUT_MS = 3000
const TEST_SOUNDS = ['/usr/share/sounds/freedesktop/stereo/audio-channel-front-left.oga', '/usr/share/sounds/freedesktop/stereo/audio-channel-front-right.oga']

/** @typedef {{ id: string, name: string, default: boolean }} AudioDevice */
/** @typedef {{ pid: number, name: string, volume: number, muted: boolean, system: boolean, icon: string | null }} AudioApp */
/** @typedef {{ outputs: AudioDevice[], inputs: AudioDevice[], mic: { volume: number, muted: boolean } | null, apps: AudioApp[] }} AudioState */
/** @typedef {{ outputs: AudioDevice[], inputs: AudioDevice[], mic: { volume: number, muted: boolean } | null, apps: (AudioApp & { ref: string })[], volume: number | null, muted: boolean }} AudioRead */

/** Primeiro programa achado no PATH @param {string[]} names @param {string | undefined} pathVar @param {(p: string) => boolean} exists */
function which(names, pathVar, exists) {
  for (const name of names) {
    for (const dir of String(pathVar || '').split(path.delimiter).filter(Boolean)) if (exists(path.join(dir, name))) return { name, file: path.join(dir, name) }
  }
  return null
}

/** Volume do pactl em % (média dos canais; "value_percent": "65%") @param {any} volume */
function pactlPercent(volume) {
  if (!volume || typeof volume !== 'object') return null
  const values = Object.values(volume).map((ch) => parseInt(String(ch && ch.value_percent), 10)).filter((n) => Number.isFinite(n))
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}

/** Nome do app de um sink-input do pactl @param {any} props */
function pactlAppName(props) {
  const p = props || {}
  return String(p['application.name'] || p['application.process.binary'] || p['media.name'] || 'App')
}

/**
 * Saída do pactl (JSON) -> estado. Monitores de saída ("*.monitor") não são microfones.
 * @param {{ sinks: any[], sources: any[], inputs: any[], defaultSink: string, defaultSource: string }} raw
 * @returns {AudioRead}
 */
function parsePactl({ sinks, sources, inputs, defaultSink, defaultSource }) {
  const outputs = (Array.isArray(sinks) ? sinks : []).map((s) => ({ id: String(s.name), name: String(s.description || s.name), default: s.name === defaultSink }))
  const realSources = (Array.isArray(sources) ? sources : []).filter((s) => !String(s.name).endsWith('.monitor') && !(s.properties && s.properties['device.class'] === 'monitor'))
  const inputsList = realSources.map((s) => ({ id: String(s.name), name: String(s.description || s.name), default: s.name === defaultSource }))
  const sink = (sinks || []).find((s) => s.name === defaultSink)
  const source = realSources.find((s) => s.name === defaultSource)
  const apps = (Array.isArray(inputs) ? inputs : []).map((i) => {
    const pid = parseInt(String(i.properties && i.properties['application.process.id']), 10)
    return { ref: String(i.index), pid: Number.isFinite(pid) ? pid : Number(i.index), name: pactlAppName(i.properties), volume: pactlPercent(i.volume) ?? 0, muted: Boolean(i.mute), system: false, icon: null }
  })
  return {
    outputs,
    inputs: inputsList,
    mic: source ? { volume: pactlPercent(source.volume) ?? 0, muted: Boolean(source.mute) } : null,
    apps,
    volume: sink ? pactlPercent(sink.volume) : null,
    muted: Boolean(sink && sink.mute),
  }
}

/**
 * `wpctl status` -> nós de áudio. Linha: "│  *   49. Nome do dispositivo   [vol: 0.40 MUTED]" (o * marca o padrão).
 * @param {string} out
 * @returns {{ sinks: { id: string, name: string, default: boolean, volume: number | null, muted: boolean }[], sources: { id: string, name: string, default: boolean, volume: number | null, muted: boolean }[], streams: { id: string, name: string }[] }}
 */
function parseWpctlStatus(out) {
  /** @type {ReturnType<typeof parseWpctlStatus>} */
  const result = { sinks: [], sources: [], streams: [] }
  let top = ''
  let section = ''
  for (const raw of String(out).split(/\r?\n/)) {
    if (/^\S/.test(raw)) { top = raw.trim(); section = ''; continue }
    if (top !== 'Audio') continue
    const head = /^[\s│├└─]*(Devices|Sinks|Sources|Filters|Streams):\s*$/.exec(raw)
    if (head) { section = head[1]; continue }
    if (section === 'Streams') {
      // Só o nó do stream (a linha com recuo menor); as portas (output_FL > ...) ficam embaixo
      const m = /^[\s│]{0,10}(\d+)\.\s+(.+?)\s*$/.exec(raw)
      if (m && !/\s[<>]\s/.test(m[2])) result.streams.push({ id: m[1], name: m[2].trim() })
      continue
    }
    if (section !== 'Sinks' && section !== 'Sources') continue
    const m = /^[\s│├└─]*(\*)?\s*(\d+)\.\s+(.+?)\s*(?:\[vol:\s*([\d.]+)(\s+MUTED)?\])?\s*$/.exec(raw)
    if (!m) continue
    const node = { id: m[2], name: m[3].trim(), default: Boolean(m[1]), volume: m[4] ? Math.round(parseFloat(m[4]) * 100) : null, muted: Boolean(m[5]) }
    ;(section === 'Sinks' ? result.sinks : result.sources).push(node)
  }
  return result
}

/** "Volume: 0.40 [MUTED]" -> { volume: 40, muted: true } @param {string} out */
function parseWpctlVolume(out) {
  const m = /Volume:\s*([\d.]+)(\s*\[MUTED\])?/.exec(String(out))
  return m ? { volume: Math.round(parseFloat(m[1]) * 100), muted: Boolean(m[2]) } : null
}

/** @param {unknown} v @returns {number} 0 a 100 */
function clampPercent(v) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0
}

/**
 * @param {{ send: (m: object) => void, log: ((m: string) => void) & { once: (key: string, m: string) => void }, pathVar?: string, exists?: (p: string) => boolean,
 *           run?: (file: string, args: string[]) => Promise<string>, spawnImpl?: typeof spawn, onChange?: () => void }} deps
 */
function createAudio({ send, log, pathVar = process.env.PATH, exists = fs.existsSync, run, spawnImpl = spawn, onChange }) {
  const tool = which(['pactl', 'wpctl'], pathVar, exists)
  const env = { ...process.env, LC_ALL: 'C' }
  const exec = run || ((/** @type {string} */ file, /** @type {string[]} */ args) => new Promise((resolve, reject) => {
    execFile(file, args, { timeout: RUN_TIMEOUT_MS, env, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))))
  }))
  /** @type {AudioRead | null} */
  let last = null
  let watching = false
  /** @type {NodeJS.Timeout | null} */
  let timer = null
  /** @type {NodeJS.Timeout | null} */
  let debounce = null
  /** @type {import('node:child_process').ChildProcess | null} */
  let subscriber = null

  if (!tool) log.once('audio', 'Som: sem pactl nem wpctl no PATH; volume fica indisponível')

  /** @param {string[]} args */
  async function pactlJson(args) {
    return JSON.parse(await exec(/** @type {any} */ (tool).file, ['-f', 'json', ...args]))
  }

  /** Lê tudo pelo programa disponível; null sem programa ou se falhar @returns {Promise<AudioRead | null>} */
  async function read() {
    if (!tool) return null
    try {
      if (tool.name === 'pactl') {
        const [sinks, sources, inputs, defaultSink, defaultSource] = await Promise.all([
          pactlJson(['list', 'sinks']), pactlJson(['list', 'sources']), pactlJson(['list', 'sink-inputs']),
          exec(tool.file, ['get-default-sink']).then((s) => s.trim()), exec(tool.file, ['get-default-source']).then((s) => s.trim()),
        ])
        last = parsePactl({ sinks, sources, inputs, defaultSink, defaultSource })
      } else {
        const status = parseWpctlStatus(await exec(tool.file, ['status']))
        const sink = status.sinks.find((s) => s.default) || null
        const source = status.sources.find((s) => s.default) || null
        const apps = []
        for (const s of status.streams) {
          const v = parseWpctlVolume(await exec(tool.file, ['get-volume', s.id]).catch(() => ''))
          if (v) apps.push({ ref: s.id, pid: Number(s.id), name: s.name, volume: v.volume, muted: v.muted, system: false, icon: null })
        }
        last = {
          outputs: status.sinks.map((s) => ({ id: s.id, name: s.name, default: s.default })),
          inputs: status.sources.map((s) => ({ id: s.id, name: s.name, default: s.default })),
          mic: source ? { volume: source.volume ?? 0, muted: source.muted } : null,
          apps,
          volume: sink ? sink.volume : null,
          muted: Boolean(sink && sink.muted),
        }
      }
      return last
    } catch (e) {
      log.once('audio-read', `Som: leitura falhou (${tool.name}): ${e instanceof Error ? e.message.split('\n')[0] : e}`)
      return null
    }
  }

  /** Volume e mudo da saída padrão (para a mensagem controls) */
  async function controls() {
    if (!tool) return { volume: null, muted: false }
    if (tool.name === 'wpctl') {
      const v = parseWpctlVolume(await exec(tool.file, ['get-volume', '@DEFAULT_AUDIO_SINK@']).catch(() => ''))
      return v ? { volume: v.volume, muted: v.muted } : { volume: null, muted: false }
    }
    try {
      const [vol, mute] = await Promise.all([exec(tool.file, ['get-sink-volume', '@DEFAULT_SINK@']), exec(tool.file, ['get-sink-mute', '@DEFAULT_SINK@'])])
      const pcts = [...vol.matchAll(/(\d+)%/g)].map((m) => Number(m[1]))
      return { volume: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null, muted: /:\s*yes/i.test(mute) }
    } catch { return { volume: null, muted: false } }
  }

  async function sendAudio() {
    const r = await read()
    if (!r) { send({ type: 'audio', outputs: [], inputs: [], mic: null, apps: [] }); return }
    send({ type: 'audio', outputs: r.outputs, inputs: r.inputs, mic: r.mic, apps: r.apps.map(({ ref: _ref, ...a }) => a) })
  }

  function scheduleSend() {
    if (debounce) return
    debounce = setTimeout(() => { debounce = null; sendAudio().catch(() => {}); if (onChange) onChange() }, SUBSCRIBE_DEBOUNCE_MS)
  }

  /** Tela "Som" aberta/fechada @param {boolean} on */
  function setWatch(on) {
    watching = on
    if (!on) {
      if (timer) { clearInterval(timer); timer = null }
      if (subscriber) { subscriber.kill(); subscriber = null }
      return
    }
    sendAudio().catch(() => {})
    if (!tool || timer || subscriber) return
    if (tool.name === 'pactl') {
      try {
        subscriber = spawnImpl(tool.file, ['subscribe'], { stdio: ['ignore', 'pipe', 'ignore'], env })
        subscriber.stdout && subscriber.stdout.on('data', (chunk) => { if (/'(change|new|remove)' on (sink|source|sink-input|server)/.test(String(chunk))) scheduleSend() })
        subscriber.on('exit', () => { subscriber = null })
        subscriber.on('error', () => { subscriber = null })
      } catch (e) { log(`Som (subscribe): ${e}`) }
    } else {
      timer = setInterval(() => { sendAudio().catch(() => {}) }, AUDIO_MS)
    }
  }

  /** @param {number} value */
  async function setVolume(value) {
    if (!tool) return
    const pct = clampPercent(value)
    if (tool.name === 'pactl') {
      await exec(tool.file, ['set-sink-volume', '@DEFAULT_SINK@', `${pct}%`])
      await exec(tool.file, ['set-sink-mute', '@DEFAULT_SINK@', '0'])
    } else {
      await exec(tool.file, ['set-volume', '@DEFAULT_AUDIO_SINK@', (pct / 100).toFixed(2)])
      await exec(tool.file, ['set-mute', '@DEFAULT_AUDIO_SINK@', '0'])
    }
  }

  /** @param {boolean} on */
  async function setMute(on) {
    if (!tool) return
    if (tool.name === 'pactl') await exec(tool.file, ['set-sink-mute', '@DEFAULT_SINK@', on ? '1' : '0'])
    else await exec(tool.file, ['set-mute', '@DEFAULT_AUDIO_SINK@', on ? '1' : '0'])
  }

  /** Mensagens da tela "Som" @param {any} msg */
  async function handle(msg) {
    if (!tool) return
    try {
      switch (msg.type) {
        case 'audioDefault': {
          const id = String(msg.id)
          if (!last) await read()
          const out = last && last.outputs.find((d) => d.id === id)
          const inp = last && last.inputs.find((d) => d.id === id)
          if (!out && !inp) return
          if (tool.name === 'pactl') await exec(tool.file, [out ? 'set-default-sink' : 'set-default-source', id])
          else await exec(tool.file, ['set-default', id])
          break
        }
        case 'audioApp': {
          const app = last && last.apps.find((a) => a.pid === Number(msg.pid))
          if (!app) return
          if (msg.volume !== undefined && msg.volume !== null) {
            const pct = clampPercent(msg.volume)
            if (tool.name === 'pactl') await exec(tool.file, ['set-sink-input-volume', app.ref, `${pct}%`])
            else await exec(tool.file, ['set-volume', app.ref, (pct / 100).toFixed(2)])
          }
          if (msg.muted !== undefined && msg.muted !== null) {
            if (tool.name === 'pactl') await exec(tool.file, ['set-sink-input-mute', app.ref, msg.muted ? '1' : '0'])
            else await exec(tool.file, ['set-mute', app.ref, msg.muted ? '1' : '0'])
          }
          return // arrastar o volume manda muitos valores: a próxima leitura confirma
        }
        case 'micMute':
          if (tool.name === 'pactl') await exec(tool.file, ['set-source-mute', '@DEFAULT_SOURCE@', msg.on ? '1' : '0'])
          else await exec(tool.file, ['set-mute', '@DEFAULT_AUDIO_SOURCE@', msg.on ? '1' : '0'])
          break
        case 'soundTest':
          playTest()
          return
        default:
          return
      }
      await sendAudio()
      if (onChange) onChange()
    } catch (e) { log(`Som (${msg.type}): ${e instanceof Error ? e.message.split('\n')[0] : e}`) }
  }

  /** Teste de som: canal esquerdo e depois o direito (sons do tema freedesktop, se existirem) */
  function playTest() {
    const player = which(['paplay', 'pw-play'], pathVar, exists)
    const files = TEST_SOUNDS.filter((f) => exists(f))
    if (!player || !files.length) { log.once('sound-test', 'Som: teste sem paplay/pw-play ou sem os sons do freedesktop'); return }
    const playNext = (/** @type {number} */ i) => {
      if (i >= files.length) return
      try {
        const child = spawnImpl(player.file, [files[i]], { stdio: 'ignore' })
        child.on('error', () => {})
        child.on('exit', () => playNext(i + 1))
      } catch {}
    }
    playNext(0)
  }

  function stop() { setWatch(false) }

  return { read, controls, setVolume, setMute, setWatch, handle, stop, get tool() { return tool ? tool.name : null }, get watching() { return watching } }
}

module.exports = { createAudio, which, parsePactl, parseWpctlStatus, parseWpctlVolume, pactlPercent, clampPercent }
