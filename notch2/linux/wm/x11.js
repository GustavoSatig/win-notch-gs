// @ts-check
'use strict'
// Camada fina sobre o cliente X11 em JS puro (pacote `x11`): átomos, propriedades de janela, mensagens para o root e eventos.
// Tudo que fala com o servidor X passa por aqui; o resto do host só usa estas funções (e os testes usam as funções puras).

const fs = require('node:fs')
const net = require('node:net')

// O pacote `x11` só entra ao conectar no servidor X: as funções puras (WM_HINTS, listas, mensagens) e os testes delas
// funcionam sem ele instalado
function loadX11() { return require('x11') }

// Átomos fixos do protocolo X (não precisam de InternAtom)
const ATOM = { ATOM: 4, CARDINAL: 6, STRING: 31, WINDOW: 33, WM_HINTS: 35 }

// Máscaras de evento
const MASK_PROPERTY_CHANGE = 0x400000
const MASK_SUBSTRUCTURE = 0x100000 | 0x80000 // SubstructureRedirect | SubstructureNotify (o WM escuta isso no root)
const BUTTON1_MASK = 0x100 // botão esquerdo apertado (estado do QueryPointer)

/**
 * WM_HINTS tem 9 campos de 32 bits: flags, input, initial_state, icon_pixmap, icon_window, icon_x, icon_y, icon_mask, window_group.
 * @param {Buffer | null} data valor atual (ou null se a janela ainda não tem)
 */
function parseWmHints(data) {
  const words = []
  for (let i = 0; data && i + 4 <= data.length; i += 4) words.push(data.readUInt32LE(i))
  const flags = words[0] || 0
  return { flags, input: Boolean(flags & 1) ? words[1] !== 0 : null, words }
}

/**
 * Devolve um WM_HINTS com o campo `input` ajustado (InputHint ligado) e o resto preservado.
 * input=false: o WM não dá o foco à janela no clique (o clique continua chegando nela); input=true: o WM pode focar.
 * @param {Buffer | null} current
 * @param {boolean} input
 */
function buildWmHints(current, input) {
  const words = parseWmHints(current).words
  while (words.length < 9) words.push(0)
  words[0] = (words[0] | 1) >>> 0 // InputHint
  words[1] = input ? 1 : 0
  const out = Buffer.alloc(36)
  words.slice(0, 9).forEach((w, i) => out.writeUInt32LE(w >>> 0, i * 4))
  return out
}

/** Lista de textos de propriedades STRING/UTF8_STRING (separados por NUL) */
function decodeStringList(data) {
  const text = data.toString('utf8')
  return text.split('\0').filter((s, i, all) => s !== '' || i < all.length - 1)
}

/** Vetor de inteiros de 32 bits (CARDINAL, WINDOW, ATOM) */
function decodeCardinals(data) {
  const out = []
  for (let i = 0; i + 4 <= data.length; i += 4) out.push(data.readUInt32LE(i))
  return out
}

/**
 * ClientMessage (32 bytes) no formato de 32 bits por item.
 * @param {number} window janela de destino do evento (a que o assunto diz respeito)
 * @param {number} type átomo da mensagem
 * @param {number[]} data até 5 inteiros
 */
function clientMessageBytes(window, type, data) {
  const b = Buffer.alloc(32)
  b[0] = 33 // ClientMessage
  b[1] = 32 // formato
  b.writeUInt32LE(window >>> 0, 4)
  b.writeUInt32LE(type >>> 0, 8)
  for (let i = 0; i < 5; i++) b.writeUInt32LE((data[i] || 0) >>> 0, 12 + i * 4)
  return b
}

/**
 * Opções de conexão. Servidor local sem o arquivo /tmp/.X11-unix/X<n> (ex.: Xvfb no WSL, onde a pasta é do WSLg)
 * só tem o socket abstrato: nesse caso conecta nele direto. No resto, o pacote x11 resolve sozinho (inclusive o cookie de acesso).
 * @param {string} name
 */
function connectOptions(name) {
  const m = /^:(\d+)(?:\.\d+)?$/.exec(name)
  if (m && !fs.existsSync(`/tmp/.X11-unix/X${m[1]}`)) return { display: name, stream: net.createConnection({ path: `\0/tmp/.X11-unix/X${m[1]}` }) }
  return { display: name }
}

class XConnection {
  /** @param {any} display @param {any} client */
  constructor(display, client) {
    this.display = display
    this.X = client
    this.root = display.screen[0].root
    /** @type {Map<string, number>} */
    this.atoms = new Map()
    /** @type {Map<number, string>} */
    this.atomNames = new Map()
    /** @type {((event: { wid: number, atom: number }) => void)[]} */
    this.rootListeners = []
    /** ouvintes de PropertyNotify de outras janelas (janela ativa, janelas do dock) @type {Map<number, ((event: { wid: number, atom: number }) => void)[]>} */
    this.windowListeners = new Map()
  }

  /**
   * @param {string} [displayName] padrão: $DISPLAY
   * @returns {Promise<XConnection>}
   */
  static open(displayName) {
    return new Promise((resolve, reject) => {
      const name = displayName || process.env.DISPLAY || ':0'
      const client = loadX11().createClient(connectOptions(name), (err, display) => {
        if (err) return reject(err)
        const conn = new XConnection(display, display.client)
        // Erro de uma requisição (janela que sumiu, por exemplo) não pode derrubar o host
        display.client.on('error', () => {})
        display.client.on('event', (/** @type {any} */ ev) => {
          if (ev.name !== 'PropertyNotify') return
          if (ev.wid === conn.root) for (const l of conn.rootListeners) l(ev)
          const own = conn.windowListeners.get(ev.wid)
          if (own) for (const l of own) l(ev)
        })
        resolve(conn)
      })
      client.on('error', (/** @type {Error} */ e) => reject(e))
    })
  }

  /** @param {string} name @returns {Promise<number>} */
  atom(name) {
    const known = this.atoms.get(name)
    if (known !== undefined) return Promise.resolve(known)
    return new Promise((resolve, reject) => {
      this.X.InternAtom(false, name, (/** @type {Error | null} */ err, /** @type {number} */ id) => {
        if (err) return reject(err)
        this.atoms.set(name, id)
        this.atomNames.set(id, name)
        resolve(id)
      })
    })
  }

  /**
   * Lê uma propriedade inteira (até `maxLongs` palavras de 32 bits). null = não existe ou a janela sumiu.
   * @param {number} win
   * @param {string} name
   * @param {number} [type] átomo do tipo (0 = qualquer)
   * @param {number} [maxLongs]
   * @returns {Promise<{ type: number, format: number, data: Buffer } | null>}
   */
  async getProperty(win, name, type = 0, maxLongs = 8192) {
    const atom = await this.atom(name)
    return new Promise((resolve) => {
      this.X.GetProperty(0, win, atom, type, 0, maxLongs, (/** @type {Error | null} */ err, /** @type {any} */ prop) => {
        if (err || !prop || !prop.data || prop.type === 0) return resolve(null)
        resolve({ type: prop.type, format: prop.format, data: prop.data })
      })
    })
  }

  /** @param {number} win @param {string} name @returns {Promise<number[]>} */
  async getCardinals(win, name) {
    const p = await this.getProperty(win, name)
    return p && p.format === 32 ? decodeCardinals(p.data) : []
  }

  /** Texto de uma propriedade (UTF8_STRING ou STRING); null se não existir */
  async getText(win, name) {
    const p = await this.getProperty(win, name)
    if (!p) return null
    return decodeStringList(p.data)[0] ?? ''
  }

  /** Substitui uma propriedade de 32 bits @param {number} win @param {string} name @param {number} type @param {number[]} values */
  async setProperty32(win, name, type, values) {
    const atom = await this.atom(name)
    this.X.ChangeProperty(0, win, atom, type, 32, values)
  }

  /** Grava um WM_HINTS com o campo `input` pedido (preserva o resto) */
  async setInputHint(win, input) {
    const current = await this.getProperty(win, 'WM_HINTS')
    const hints = buildWmHints(current ? current.data : null, input)
    const atom = await this.atom('WM_HINTS')
    this.X.ChangeProperty(0, win, atom, ATOM.WM_HINTS, 32, hints)
  }

  /**
   * Manda uma ClientMessage para o root (é assim que se pede coisas ao WM: ativar janela, mudar estado...)
   * @param {number} win janela a que a mensagem se refere
   * @param {string} message nome do átomo da mensagem
   * @param {number[]} data
   */
  async sendToRoot(win, message, data) {
    const type = await this.atom(message)
    this.X.SendEvent(this.root, false, MASK_SUBSTRUCTURE, clientMessageBytes(win, type, data))
  }

  /** Avisa quando uma propriedade do root muda (ex.: _NET_ACTIVE_WINDOW). Devolve a função que cancela */
  watchRoot(listener) {
    if (!this.rootListeners.length) this.X.ChangeWindowAttributes(this.root, { eventMask: MASK_PROPERTY_CHANGE })
    this.rootListeners.push(listener)
    return () => {
      this.rootListeners = this.rootListeners.filter((l) => l !== listener)
    }
  }

  /**
   * Avisa quando uma propriedade de outra janela muda (ex.: _NET_WM_STATE da janela ativa). Devolve a função que cancela.
   * A máscara de eventos é só desta conexão: não mexe no que o app dono da janela pediu.
   * @param {number} win @param {(event: { wid: number, atom: number }) => void} listener
   */
  watchWindow(win, listener) {
    const list = this.windowListeners.get(win) || []
    if (!list.length) this.X.ChangeWindowAttributes(win, { eventMask: MASK_PROPERTY_CHANGE })
    list.push(listener)
    this.windowListeners.set(win, list)
    return () => {
      const rest = (this.windowListeners.get(win) || []).filter((l) => l !== listener)
      if (rest.length) { this.windowListeners.set(win, rest); return }
      this.windowListeners.delete(win)
      try { this.X.ChangeWindowAttributes(win, { eventMask: 0 }) } catch {}
    }
  }

  /**
   * Retângulo da janela na tela (pixels do X, relativo ao root). null = a janela sumiu.
   * @param {number} win @returns {Promise<{ x: number, y: number, width: number, height: number } | null>}
   */
  geometry(win) {
    return new Promise((resolve) => {
      this.X.GetGeometry(win, (/** @type {Error | null} */ err, /** @type {any} */ g) => {
        if (err || !g) return resolve(null)
        this.X.TranslateCoordinates(win, this.root, 0, 0, (/** @type {Error | null} */ err2, /** @type {any} */ t) => {
          if (err2 || !t) return resolve(null)
          resolve({ x: t.destX, y: t.destY, width: g.width, height: g.height })
        })
      })
    })
  }

  /** Cursor na tela (pixels do X) e botões apertados (button1 = esquerdo) @returns {Promise<{ x: number, y: number, button1: boolean } | null>} */
  pointer() {
    return new Promise((resolve) => {
      this.X.QueryPointer(this.root, (/** @type {Error | null} */ err, /** @type {any} */ p) => {
        if (err || !p) return resolve(null)
        resolve({ x: p.rootX, y: p.rootY, button1: Boolean(p.keyMask & BUTTON1_MASK) })
      })
    })
  }

  /** Põe o cursor em (x, y) da tela (pixels do X, relativo ao root) @param {number} x @param {number} y */
  warpPointer(x, y) {
    try { this.X.WarpPointer(0, this.root, 0, 0, 0, 0, Math.round(x), Math.round(y)) } catch {}
  }

  /**
   * Cria uma janela só de entrada (InputOnly, nada é desenhado), filha do root. Devolve o id.
   * @param {{ x: number, y: number, width: number, height: number }} r
   */
  createInputOnly(r) {
    const id = this.X.AllocID()
    this.X.CreateWindow(id, this.root, r.x, r.y, Math.max(1, r.width), Math.max(1, r.height), 0, 0, 2 /* InputOnly */, 0, {})
    return id
  }

  /** @param {number} win */
  map(win) { this.X.MapWindow(win) }

  /** @param {number} win */
  destroy(win) { try { this.X.DestroyWindow(win) } catch {} }

  /** Dono da seleção (ex.: _NET_WM_CM_S0 = compositor). 0 = ninguém @param {string} name @returns {Promise<number>} */
  async selectionOwner(name) {
    const atom = await this.atom(name)
    return new Promise((resolve) => this.X.GetSelectionOwner(atom, (/** @type {Error | null} */ err, /** @type {number} */ owner) => resolve(err ? 0 : owner)))
  }

  /** O servidor X tem a extensão? @param {string} name @returns {Promise<boolean>} */
  hasExtension(name) {
    return new Promise((resolve) => this.X.QueryExtension(name, (/** @type {Error | null} */ err, /** @type {any} */ ext) => resolve(!err && Boolean(ext && ext.present))))
  }

  /** Janelas filhas, de baixo para cima (vazio = a janela sumiu) @param {number} win @returns {Promise<number[]>} */
  children(win) {
    return new Promise((resolve) => this.X.QueryTree(win, (/** @type {Error | null} */ err, /** @type {any} */ t) => resolve(err || !t ? [] : t.children)))
  }

  /** A janela está mapeada e visível? null = a janela sumiu @param {number} win @returns {Promise<boolean | null>} */
  isViewable(win) {
    return new Promise((resolve) => this.X.GetWindowAttributes(win, (/** @type {Error | null} */ err, /** @type {any} */ a) => resolve(err || !a ? null : a.mapState === 2)))
  }

  /** Retângulos dos monitores em pixels do X, sem nome nem modelo (Xinerama). Vazio = não deu para ler @returns {Promise<{ x: number, y: number, width: number, height: number }[]>} */
  async monitors() {
    if (!await this.hasExtension('XINERAMA')) return []
    return new Promise((resolve) => {
      this.X.require('xinerama', (/** @type {Error | null} */ err, /** @type {any} */ ext) => {
        if (err || !ext) return resolve([])
        ext.QueryScreens((/** @type {Error | null} */ err2, /** @type {any[]} */ list) => resolve(err2 || !Array.isArray(list) ? [] : list))
      })
    })
  }

  close() {
    try { this.X.terminate() } catch {}
  }
}

module.exports = { XConnection, ATOM, parseWmHints, buildWmHints, decodeStringList, decodeCardinals, clientMessageBytes }
