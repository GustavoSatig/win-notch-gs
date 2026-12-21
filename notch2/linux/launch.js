// @ts-check
'use strict'
// Atalhos da aba Note (mensagem launch): a interface só manda o nome; o comando sai desta lista fixa (nada de comando livre).
// Para cada atalho, vale o primeiro programa da lista que existir no PATH. Nenhum: só uma linha no log.

const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('node:child_process')

/** @typedef {{ cmd: string, args: string[] }} Command */

/**
 * Candidatos por atalho. No i3 o bloqueio vai pelo i3lock (o loginctl só bloqueia se houver um bloqueador ouvindo, ex.: xss-lock).
 * @param {'i3' | 'cinnamon' | 'other'} wm
 * @returns {Record<string, Command[]>}
 */
function launchTable(wm) {
  // No i3 o cinnamon-screensaver não roda (o comando existiria no Mint e não faria nada)
  const lock = wm === 'i3'
    ? [{ cmd: 'i3lock', args: ['-c', '000000'] }, { cmd: 'loginctl', args: ['lock-session'] }]
    : [{ cmd: 'cinnamon-screensaver-command', args: ['--lock'] }, { cmd: 'loginctl', args: ['lock-session'] }]
  // Sair da sessão: o i3 sai pelo i3-msg; nos outros, o cinnamon-session-quit
  const signout = wm === 'i3'
    ? [{ cmd: 'i3-msg', args: ['exit'] }]
    : [{ cmd: 'cinnamon-session-quit', args: ['--logout', '--no-prompt'] }, { cmd: 'gnome-session-quit', args: ['--logout', '--no-prompt'] }]
  return {
    settings: [
      { cmd: 'cinnamon-settings', args: [] },
      { cmd: 'gnome-control-center', args: [] },
      { cmd: 'xfce4-settings-manager', args: [] },
    ],
    taskmgr: [
      { cmd: 'gnome-system-monitor', args: [] },
      { cmd: 'mate-system-monitor', args: [] },
      { cmd: 'xfce4-taskmanager', args: [] },
    ],
    snip: [
      { cmd: 'gnome-screenshot', args: ['-i'] },
      { cmd: 'flameshot', args: ['gui'] },
      { cmd: 'xfce4-screenshooter', args: [] },
    ],
    lock,
    // Energia (menu do ⊞): a interface já confirmou; aqui só o comando
    sleep: [{ cmd: 'systemctl', args: ['suspend'] }],
    // Hibernar: o main.js só deixa passar com o logind dizendo CanHibernate = yes (capacidade hibernate)
    hibernate: [{ cmd: 'systemctl', args: ['hibernate'] }],
    restart: [{ cmd: 'systemctl', args: ['reboot'] }],
    shutdown: [{ cmd: 'systemctl', args: ['poweroff'] }],
    signout,
    terminal: [
      { cmd: 'i3-sensible-terminal', args: [] },
      { cmd: 'x-terminal-emulator', args: [] },
      { cmd: 'gnome-terminal', args: [] },
    ],
    wifi: [
      { cmd: 'nm-connection-editor', args: [] },
      { cmd: 'cinnamon-settings', args: ['network'] },
      { cmd: 'gnome-control-center', args: ['wifi'] },
    ],
    vpn: [
      { cmd: 'nm-connection-editor', args: [] },
      { cmd: 'cinnamon-settings', args: ['network'] },
      { cmd: 'gnome-control-center', args: ['network'] },
    ],
    bluetooth: [
      { cmd: 'blueman-manager', args: [] },
      { cmd: 'cinnamon-settings', args: ['bluetooth'] },
      { cmd: 'gnome-control-center', args: ['bluetooth'] },
    ],
  }
}

/**
 * Comando do atalho: o primeiro que existe no PATH, ou null.
 * @param {string} target @param {Record<string, Command[]>} table @param {string | undefined} pathVar @param {(p: string) => boolean} exists
 */
function resolveLaunch(target, table, pathVar, exists) {
  if (!Object.prototype.hasOwnProperty.call(table, target)) return null
  const dirs = String(pathVar || '').split(path.delimiter).filter(Boolean)
  for (const c of table[target]) {
    for (const d of dirs) if (exists(path.join(d, c.cmd))) return { cmd: path.join(d, c.cmd), args: c.args }
  }
  return null
}

/**
 * @param {{ wm: 'i3' | 'cinnamon' | 'other', log: (m: string) => void, pathVar?: string, exists?: (p: string) => boolean, spawnImpl?: typeof spawn }} deps
 */
function createLauncher({ wm, log, pathVar = process.env.PATH, exists = fs.existsSync, spawnImpl = spawn }) {
  const table = launchTable(wm)
  /** @param {unknown} target */
  return function launch(target) {
    const name = String(target)
    const c = resolveLaunch(name, table, pathVar, exists)
    if (!c) { log(`Abrir ${name}: nenhum programa da lista no PATH`); return false }
    try {
      const child = spawnImpl(c.cmd, c.args, { stdio: 'ignore', detached: true })
      child.on('error', (e) => log(`Abrir ${name}: ${e.message}`))
      child.unref()
      return true
    } catch (e) { log(`Abrir ${name}: ${e}`); return false }
  }
}

module.exports = { createLauncher, launchTable, resolveLaunch }
