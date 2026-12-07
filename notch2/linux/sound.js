// @ts-check
'use strict'
// Sons do notch: os sons do tema freedesktop, tocados por um player de linha de comando (paplay ou pw-play).
// Sem player ou sem o arquivo de som, fica mudo (uma linha no log).

const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')

const DIR = '/usr/share/sounds/freedesktop/stereo'
const FILES = { done: 'complete.oga', attention: 'dialog-warning.oga', focus: 'bell.oga' }
const PLAYERS = ['paplay', 'pw-play']

/** @param {unknown} kind @returns {string | null} nome do arquivo ou null */
function soundFileName(kind) {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(FILES, kind) ? FILES[/** @type {'done'|'attention'|'focus'} */ (kind)] : null
}

/** Primeiro player encontrado no PATH @param {string | undefined} pathVar @param {(p: string) => boolean} exists */
function findPlayer(pathVar, exists) {
  for (const name of PLAYERS) {
    for (const dir of String(pathVar || '').split(path.delimiter).filter(Boolean)) if (exists(path.join(dir, name))) return path.join(dir, name)
  }
  return null
}

/**
 * @param {((m: string) => void) & { once: (key: string, m: string) => void }} log
 * @param {{ dir?: string, pathVar?: string, run?: typeof spawn }} [options] só os testes trocam
 */
function createSound(log, { dir = DIR, pathVar = process.env.PATH, run = spawn } = {}) {
  /** @param {unknown} kind */
  return function play(kind) {
    const name = soundFileName(kind)
    if (!name) return false
    const file = path.join(dir, name)
    const player = findPlayer(pathVar, fs.existsSync)
    if (!player || !fs.existsSync(file)) { log.once('sound', 'Som: sem player (paplay/pw-play) ou sem os sons do tema freedesktop; fica mudo'); return false }
    try {
      const child = run(player, [file], { stdio: 'ignore', detached: true })
      child.on('error', () => {})
      child.unref()
      return true
    } catch { return false }
  }
}

module.exports = { soundFileName, findPlayer, createSound }
