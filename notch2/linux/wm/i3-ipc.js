// @ts-check
'use strict'
// IPC do i3: socket Unix, quadro "i3-ipc" + tamanho (uint32) + tipo (uint32) + JSON.
// Só o que o notch usa: RUN_COMMAND, GET_TREE e GET_VERSION (pedido e resposta) e SUBSCRIBE (eventos de área de trabalho, para a reserva).

const net = require('node:net')

const MAGIC = Buffer.from('i3-ipc')
const HEADER = MAGIC.length + 8
const RUN_COMMAND = 0
const SUBSCRIBE = 2
const GET_TREE = 4
const GET_VERSION = 7
// Quadro de evento: tipo com o bit mais alto ligado; o resto é o tipo do evento (0 = workspace)
const EVENT_BIT = 0x80000000
const EVENT_WORKSPACE = 0

/** @param {number} type @param {string} payload */
function encode(type, payload = '') {
  const body = Buffer.from(payload, 'utf8')
  const out = Buffer.alloc(HEADER + body.length)
  MAGIC.copy(out, 0)
  out.writeUInt32LE(body.length, MAGIC.length)
  out.writeUInt32LE(type, MAGIC.length + 4)
  body.copy(out, HEADER)
  return out
}

/** Junta os pedaços que chegam do socket e entrega um quadro por vez */
class FrameParser {
  constructor() {
    this.buffer = Buffer.alloc(0)
  }

  /** @param {Buffer} chunk @returns {{ type: number, payload: string }[]} */
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk])
    const frames = []
    while (this.buffer.length >= HEADER) {
      if (!this.buffer.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('quadro do i3 inválido')
      const length = this.buffer.readUInt32LE(MAGIC.length)
      if (this.buffer.length < HEADER + length) break
      frames.push({ type: this.buffer.readUInt32LE(MAGIC.length + 4), payload: this.buffer.subarray(HEADER, HEADER + length).toString('utf8') })
      this.buffer = this.buffer.subarray(HEADER + length)
    }
    return frames
  }
}

/**
 * Caminho do socket: $I3SOCK, ou a propriedade I3_SOCKET_PATH do root (o i3 grava lá).
 * @param {{ env?: Record<string, string | undefined>, rootProperty?: () => Promise<string | null> }} options
 */
async function socketPath({ env = process.env, rootProperty } = {}) {
  if (env.I3SOCK) return env.I3SOCK
  const fromRoot = rootProperty ? await rootProperty() : null
  return fromRoot || null
}

/**
 * Um pedido e a resposta (JSON) numa conexão curta. Quadros de evento no meio são ignorados.
 * @param {string} path @param {number} type @param {string} [payload] @param {number} [timeoutMs]
 * @returns {Promise<any>}
 */
function request(path, type, payload = '', timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const parser = new FrameParser()
    const socket = net.createConnection(path)
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('i3 não respondeu')) }, timeoutMs)
    socket.on('connect', () => socket.write(encode(type, payload)))
    socket.on('data', (chunk) => {
      try {
        const frame = parser.push(chunk).find((f) => !(f.type & EVENT_BIT))
        if (!frame) return
        clearTimeout(timer)
        socket.end()
        resolve(JSON.parse(frame.payload))
      } catch (e) { clearTimeout(timer); socket.destroy(); reject(e) }
    })
    socket.on('error', (e) => { clearTimeout(timer); reject(e) })
  })
}

/**
 * Executa comandos do i3 numa conexão curta e devolve a resposta (lista de { success, error? }).
 * @param {string} path
 * @param {string} command
 * @param {number} [timeoutMs]
 * @returns {Promise<{ success: boolean, error?: string }[]>}
 */
function runCommand(path, command, timeoutMs = 3000) {
  return request(path, RUN_COMMAND, command, timeoutMs)
}

/** Versão do i3: { major, minor, patch } (null se não respondeu) @param {string} path */
async function version(path) {
  try {
    const v = await request(path, GET_VERSION)
    return { major: Number(v.major) || 0, minor: Number(v.minor) || 0, patch: Number(v.patch) || 0 }
  } catch { return null }
}

/** O comando `gaps` existe a partir do i3 4.22 @param {{ major: number, minor: number } | null} v */
function supportsGaps(v) {
  if (!v) return false
  return v.major > 4 || (v.major === 4 && v.minor >= 22)
}

/**
 * Conexão longa que recebe eventos (ex.: ['workspace']). Devolve a função que fecha.
 * @param {string} path @param {string[]} events @param {(type: number, body: any) => void} onEvent
 * @param {(e: Error) => void} [onError]
 */
function subscribe(path, events, onEvent, onError = () => {}) {
  const parser = new FrameParser()
  const socket = net.createConnection(path)
  socket.on('connect', () => socket.write(encode(SUBSCRIBE, JSON.stringify(events))))
  socket.on('data', (chunk) => {
    try {
      for (const f of parser.push(chunk)) {
        if (!(f.type & EVENT_BIT)) continue
        onEvent((f.type & ~EVENT_BIT) >>> 0, JSON.parse(f.payload))
      }
    } catch (e) { socket.destroy(); onError(e instanceof Error ? e : new Error(String(e))) }
  })
  socket.on('error', onError)
  return () => { socket.destroy() }
}

module.exports = { encode, FrameParser, socketPath, request, runCommand, version, supportsGaps, subscribe, RUN_COMMAND, SUBSCRIBE, GET_TREE, GET_VERSION, EVENT_BIT, EVENT_WORKSPACE }
