// @ts-check
'use strict'
// IPC do i3: socket Unix, quadro "i3-ipc" + tamanho (uint32) + tipo (uint32) + JSON. Só o que o notch usa (RUN_COMMAND e SUBSCRIBE).

const net = require('node:net')

const MAGIC = Buffer.from('i3-ipc')
const HEADER = MAGIC.length + 8
const RUN_COMMAND = 0
const SUBSCRIBE = 2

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
 * Executa comandos do i3 numa conexão curta e devolve a resposta (lista de { success, error? }).
 * @param {string} path
 * @param {string} command
 * @param {number} [timeoutMs]
 * @returns {Promise<{ success: boolean, error?: string }[]>}
 */
function runCommand(path, command, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const parser = new FrameParser()
    const socket = net.createConnection(path)
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('i3 não respondeu')) }, timeoutMs)
    socket.on('connect', () => socket.write(encode(RUN_COMMAND, command)))
    socket.on('data', (chunk) => {
      try {
        const [frame] = parser.push(chunk)
        if (!frame) return
        clearTimeout(timer)
        socket.end()
        resolve(JSON.parse(frame.payload))
      } catch (e) { clearTimeout(timer); socket.destroy(); reject(e) }
    })
    socket.on('error', (e) => { clearTimeout(timer); reject(e) })
  })
}

module.exports = { encode, FrameParser, socketPath, runCommand, RUN_COMMAND, SUBSCRIBE }
