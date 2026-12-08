// @ts-check
'use strict'
// Bichos e enfeites do Neko importados (pasta <dados>/neko). Mesmo contrato do host do Windows (neko-skins.ps1):
//   até 32 arquivos .json (em ordem de nome) de até 64 KB; com "slot" = enfeite, senão bicho. A interface valida as formas (parseSkin/parseAccessory).
// Mensagens: host -> UI 'nekoSkins' { skins: { file, data }[], accessories: { file, data }[], errors: { file, message }[] }
//            UI -> host 'nekoSkins' (pedir ou recarregar) e 'nekoSkinsFolder' (cria a pasta e abre no gerenciador de arquivos)
// Eventos: fs.watch na pasta, juntando avisos em 300 ms.

const fs = require('node:fs')
const path = require('node:path')

const MAX_FILES = 32
const MAX_BYTES = 64 * 1024
const DEBOUNCE_MS = 300

/**
 * Lê a pasta e monta a mensagem nekoSkins (sem pasta: listas vazias)
 * @param {string} dir
 */
function readNekoPacks(dir) {
  /** @type {{ file: string, data: unknown }[]} */ const skins = []
  /** @type {{ file: string, data: unknown }[]} */ const accessories = []
  /** @type {{ file: string, message: string }[]} */ const errors = []
  /** @type {string[]} */
  let names = []
  try {
    names = fs.readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.json')).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
  } catch { /* pasta ainda não existe */ }
  let read = 0
  for (const file of names) {
    const full = path.join(dir, file)
    try {
      const stat = fs.statSync(full)
      if (!stat.isFile()) continue
      if (read >= MAX_FILES) { errors.push({ file, message: `ignorado: só os ${MAX_FILES} primeiros arquivos são lidos` }); continue }
      read++
      if (stat.size > MAX_BYTES) { errors.push({ file, message: `ignorado: arquivo com mais de ${MAX_BYTES / 1024} KB` }); continue }
      let data
      try { data = JSON.parse(fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '')) } catch { errors.push({ file, message: 'não é um JSON válido' }); continue }
      if (!data || typeof data !== 'object' || Array.isArray(data)) { errors.push({ file, message: 'não é um bicho nem um enfeite (esperado um objeto { ... })' }); continue }
      if (Object.prototype.hasOwnProperty.call(data, 'slot')) accessories.push({ file, data })
      else skins.push({ file, data })
    } catch { errors.push({ file, message: 'não deu para ler o arquivo' }) }
  }
  return { type: 'nekoSkins', skins, accessories, errors }
}

/**
 * @param {{ paths: { data: string }, send: (msg: object) => void, log: (line: string) => void, openPath: (p: string) => Promise<string> | void }} deps
 */
function createNekoSkins({ paths, send, log, openPath }) {
  const dir = path.join(paths.data, 'neko')
  /** @type {fs.FSWatcher | null} */
  let watcher = null
  /** @type {NodeJS.Timeout | null} */
  let timer = null

  const push = () => { try { send(readNekoPacks(dir)) } catch (e) { log(`Neko (pacotes): ${e}`) } }
  const stop = () => {
    if (timer) clearTimeout(timer)
    timer = null
    if (watcher) { try { watcher.close() } catch { /* já fechado */ } }
    watcher = null
  }
  // Cria a pasta, (re)liga a vigia e manda a leitura
  const start = () => {
    try {
      fs.mkdirSync(dir, { recursive: true })
      stop()
      watcher = fs.watch(dir, () => {
        if (timer) return
        timer = setTimeout(() => { timer = null; push() }, DEBOUNCE_MS)
      })
      watcher.on('error', () => stop())
    } catch (e) { log(`Neko (vigia): ${e}`) }
    push()
  }

  /** @param {{ type: string }} msg */
  function handle(msg) {
    if (msg.type === 'nekoSkins') start()
    else if (msg.type === 'nekoSkinsFolder') {
      start()
      try { void openPath(dir) } catch (e) { log(`Neko (abrir pasta): ${e}`) }
    }
  }

  return { start, stop, handle, dir }
}

module.exports = { readNekoPacks, createNekoSkins, MAX_FILES, MAX_BYTES }
