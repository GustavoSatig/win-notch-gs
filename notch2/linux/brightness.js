// @ts-check
'use strict'
// Brilho da tela do notebook: lê /sys/class/backlight/<placa>/{brightness,max_brightness} e grava pelo logind
// (org.freedesktop.login1.Session.SetBrightness na sessão "auto", sem root). Se o logind recusar, tenta o brightnessctl.
// Sem backlight (desktop, monitor externo): null, e a interface esconde o controle. NOTCH_BACKLIGHT_DIR troca a pasta (só testes).

const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')

const BACKLIGHT_DIR = '/sys/class/backlight'
// Preferência quando há mais de uma: firmware/plataforma antes de raw (raw costuma ser a da GPU que não manda na tela)
const TYPE_ORDER = ['firmware', 'platform', 'raw']

/**
 * Placa de backlight a usar: a de tipo preferido; empate pelo nome. null sem nenhuma.
 * @param {{ name: string, type: string }[]} list
 */
function pickBacklight(list) {
  if (!list.length) return null
  const rank = (/** @type {string} */ t) => { const i = TYPE_ORDER.indexOf(t); return i < 0 ? TYPE_ORDER.length : i }
  return [...list].sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name))[0].name
}

/** @param {number} value @param {number} max @returns {number} 0 a 100 */
function toPercent(value, max) {
  return max > 0 ? Math.max(0, Math.min(100, Math.round((100 * value) / max))) : 0
}

/** % -> valor bruto (nunca 0: tela apagada não volta pelo notch) @param {number} pct @param {number} max */
function fromPercent(pct, max) {
  const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)))
  return Math.max(1, Math.round((p * max) / 100))
}

/**
 * @param {{ bus: import('./dbus').Bus, log: (m: string) => void, dir?: string }} deps
 */
function createBrightness({ bus, log, dir = process.env.NOTCH_BACKLIGHT_DIR || BACKLIGHT_DIR }) {
  /** @type {string | null | undefined} undefined = ainda não procurou */
  let device

  function find() {
    if (device !== undefined) return device
    let names = []
    try { names = fs.readdirSync(dir) } catch {}
    const list = names.map((name) => {
      let type = ''
      try { type = fs.readFileSync(path.join(dir, name, 'type'), 'utf8').trim() } catch {}
      return { name, type }
    })
    device = pickBacklight(list)
    return device
  }

  /** @returns {{ value: number, max: number } | null} */
  function readRaw() {
    const name = find()
    if (!name) return null
    try {
      const value = Number(fs.readFileSync(path.join(dir, name, 'brightness'), 'utf8').trim())
      const max = Number(fs.readFileSync(path.join(dir, name, 'max_brightness'), 'utf8').trim())
      return Number.isFinite(value) && Number.isFinite(max) && max > 0 ? { value, max } : null
    } catch { return null }
  }

  /** Brilho em % ou null sem backlight */
  function read() {
    const r = readRaw()
    return r ? toPercent(r.value, r.max) : null
  }

  /** @param {number} pct */
  async function set(pct) {
    const name = find()
    const r = readRaw()
    if (!name || !r) return false
    const value = fromPercent(pct, r.max)
    try {
      await bus.call({ destination: 'org.freedesktop.login1', path: '/org/freedesktop/login1/session/auto', interface: 'org.freedesktop.login1.Session', member: 'SetBrightness', signature: 'ssu', body: ['backlight', name, value] }, { throwErrors: true })
      return true
    } catch (e) {
      log(`Brilho (logind): ${e instanceof Error ? e.message : e}; tentando brightnessctl`)
      return new Promise((resolve) => execFile('brightnessctl', ['-d', name, 'set', String(value)], { timeout: 3000 }, (err) => resolve(!err)))
    }
  }

  return { read, set, get device() { return find() } }
}

module.exports = { createBrightness, pickBacklight, toPercent, fromPercent }
