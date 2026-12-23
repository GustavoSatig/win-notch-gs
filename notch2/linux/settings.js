// @ts-check
'use strict'
// config.json do notch (mesmo arquivo do Windows, na pasta de dados).
//   chave `notch`: os ajustes EM INGLÊS, do jeito que a interface manda no notchConfigSave e recebe no notchConfig
//                  (o Linux não converte pt↔en: guarda e devolve igual; o host lê `size`, `modules`, `closed.system` e `autoQueue`)
//   chave `linux`: só do host: { gpu: 'auto' | 'off', offsetY: número } à mão; { screen, places } gravados pelo host (posição, L3)
//                  (veja notch2/CONTRATOS.md, seção 8)
// Arquivo ausente, vazio ou com lixo = padrões. Gravação atômica (arquivo temporário + renomear), preservando as outras chaves.

const fs = require('node:fs')
const path = require('node:path')
const { zoomFor, clampOffsetY } = require('./geometry')

const MAX_NOTCH_JSON = 64 * 1024

/** @param {unknown} v @returns {v is Record<string, any>} */
function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Lê o config.json inteiro; qualquer problema vira {} @param {string} file */
function readConfig(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return isPlainObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/** @param {string} file @param {Record<string, any>} config */
function writeConfig(file, config) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2))
  fs.renameSync(tmp, file)
}

/** Ajustes do notch como estão gravados (objeto vazio = tudo no padrão da interface) @param {Record<string, any>} config */
function notchSettings(config) {
  return isPlainObject(config.notch) ? config.notch : {}
}

/**
 * O que veio no notchConfigSave vira o que se grava: sem o `type`, com `size` válido (ou ausente) e de tamanho razoável.
 * Devolve null se não der para gravar.
 * @param {Record<string, any>} message
 */
function sanitizeNotch(message) {
  if (!isPlainObject(message)) return null
  const { type: _type, ...rest } = message
  if (rest.size !== undefined && !['P', 'M', 'G'].includes(rest.size)) delete rest.size
  let json
  try { json = JSON.stringify(rest) } catch { return null }
  if (!json || json.length > MAX_NOTCH_JSON) return null
  return JSON.parse(json)
}

/** Grava a chave `notch` e devolve o que ficou gravado (ou null se recusou) @param {string} file @param {Record<string, any>} message */
function saveNotchSettings(file, message) {
  const clean = sanitizeNotch(message)
  if (!clean) return null
  const config = readConfig(file)
  config.notch = clean
  writeConfig(file, config)
  return clean
}

/** Zoom do tamanho P/M/G @param {Record<string, any>} notch */
function zoomOf(notch) {
  return zoomFor(notch.size)
}

/** Módulos ligados (padrão ligado): claude, media, accessories, agents, usage, queue mudam o que o host lê @param {Record<string, any>} notch */
function moduleEnabled(notch, id) {
  return !(isPlainObject(notch.modules) && notch.modules[id] === false)
}

/** Item "sistema" (CPU/RAM) do notch fechado ligado? (padrão desligado, como na interface) @param {Record<string, any>} notch */
function closedSystemOn(notch) {
  return isPlainObject(notch.closed) && notch.closed.system === true
}

/** "Oferecer a fila quando a sessão termina" (padrão ligado) @param {Record<string, any>} notch */
function autoQueueOn(notch) {
  return notch.autoQueue !== false
}

/** Chave `linux` do config: { gpu, offsetY } com padrões @param {Record<string, any>} config */
function linuxSettings(config) {
  const l = isPlainObject(config.linux) ? config.linux : {}
  return { gpu: l.gpu === 'off' ? 'off' : 'auto', offsetY: clampOffsetY(l.offsetY) }
}

/**
 * Modo da janela principal: 'dock' ou 'notch'. "Os dois" (`both`) conta como 'notch': a principal é o notch e o dock é a segunda janela (dock-window.js);
 * o `placement` mandado à interface continua sendo o do notch.
 * @param {Record<string, any>} notch
 */
function layoutOf(notch) {
  return notch.layout === 'dock' ? 'dock' : 'notch'
}

/**
 * `linux.dockWindow: false` desliga o modo "Os dois" (a opção some dos Ajustes): saída de emergência se a segunda janela não funcionar no WM.
 * Só `false` desliga.
 * @param {Record<string, any>} config
 */
function dockWindowEnabled(config) {
  return !(isPlainObject(config.linux) && config.linux.dockWindow === false)
}

/** Os ajustes pedem "Os dois" (notch e dock em duas janelas)? Quem decide se dá para abrir a segunda janela é main.js @param {Record<string, any>} notch */
function bothOf(notch) {
  return notch.layout === 'both'
}

/**
 * Onde o notch fica (o host grava; L3): `linux.screen` = chave da tela escolhida, `linux.places` = { chave: { x, y, floating } }
 * em fração da tela (0 a 1). Valor inválido é ignorado.
 * @param {Record<string, any>} config
 * @returns {{ screen: string | null, places: Record<string, { x: number, y: number, floating: boolean }> }}
 */
function linuxPlace(config) {
  const l = isPlainObject(config.linux) ? config.linux : {}
  /** @type {Record<string, { x: number, y: number, floating: boolean }>} */
  const places = {}
  if (isPlainObject(l.places)) {
    for (const [key, p] of Object.entries(l.places)) {
      const ok = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
      if (key.length <= 64 && isPlainObject(p) && ok(p.x) && ok(p.y)) places[key] = { x: p.x, y: p.y, floating: p.floating === true }
    }
  }
  return { screen: typeof l.screen === 'string' && l.screen && l.screen.length <= 64 ? l.screen : null, places }
}

/**
 * Grava `linux.screen` e `linux.places` sem mexer no resto (inclusive `linux.gpu` e `linux.offsetY`, que são do usuário).
 * @param {string} file @param {{ screen: string | null, places: Record<string, { x: number, y: number, floating: boolean }> }} place
 */
function saveLinuxPlace(file, place) {
  const config = readConfig(file)
  const l = isPlainObject(config.linux) ? config.linux : {}
  if (place.screen) l.screen = place.screen; else delete l.screen
  if (Object.keys(place.places).length) l.places = place.places; else delete l.places
  config.linux = l
  writeConfig(file, config)
}

module.exports = {
  readConfig, writeConfig, notchSettings, sanitizeNotch, saveNotchSettings, zoomOf, moduleEnabled, closedSystemOn, autoQueueOn,
  linuxSettings, layoutOf, bothOf, dockWindowEnabled, linuxPlace, saveLinuxPlace, isPlainObject,
}
