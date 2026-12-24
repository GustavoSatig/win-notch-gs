// @ts-check
'use strict'
// Atalhos da aba Note (mensagem launch): a interface só manda o nome; o comando sai desta lista fixa (nada de comando livre).
// Para cada atalho, vale o primeiro programa da lista que existir no PATH. Nenhum: só uma linha no log.

const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('node:child_process')

/** @typedef {{ cmd: string, args: string[], name?: string }} Command */
/** @typedef {'settings' | 'taskmgr' | 'snip'} ButtonTarget */
/** @typedef {{ kind: 'app' | 'known', id: string, name?: string }} ButtonChoice */

/**
 * Candidatos por atalho. No i3 o bloqueio vai pelo i3lock (o loginctl só bloqueia se houver um bloqueador ouvindo, ex.: xss-lock).
 * @param {import('./wm/detect').WmKind} wm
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
    // Config., Tarefas e Captura: a ordem decide o padrão (o 1º que existir). Os do fim (spectacle, ksnip, plasma-systemmonitor) só entram
    // por escolha em "Programas conhecidos" (resolveButtonLaunch) ou quando nenhum de antes existe; `name` é o que a interface mostra
    settings: [
      { cmd: 'cinnamon-settings', args: [], name: 'Configurações do Cinnamon' },
      { cmd: 'gnome-control-center', args: [], name: 'Configurações do GNOME' },
      { cmd: 'xfce4-settings-manager', args: [], name: 'Configurações do Xfce' },
    ],
    taskmgr: [
      { cmd: 'gnome-system-monitor', args: [], name: 'Monitor do sistema (GNOME)' },
      { cmd: 'mate-system-monitor', args: [], name: 'Monitor do sistema (MATE)' },
      { cmd: 'xfce4-taskmanager', args: [], name: 'Gerenciador de tarefas (Xfce)' },
      { cmd: 'plasma-systemmonitor', args: [], name: 'Monitor do sistema (KDE)' },
    ],
    snip: [
      { cmd: 'gnome-screenshot', args: ['-i'], name: 'Captura de tela (GNOME)' },
      { cmd: 'flameshot', args: ['gui'], name: 'Flameshot' },
      { cmd: 'xfce4-screenshooter', args: [], name: 'Captura de tela (Xfce)' },
      { cmd: 'spectacle', args: ['-r'], name: 'Spectacle' },
      { cmd: 'ksnip', args: [], name: 'ksnip' },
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

/** Botões que aceitam escolha de app (Central › App de cada botão) */
const BUTTON_TARGETS = /** @type {const} */ (['settings', 'taskmgr', 'snip'])

/** @param {unknown} target @returns {target is ButtonTarget} */
function isButtonTarget(target) { return typeof target === 'string' && /** @type {readonly string[]} */ (BUTTON_TARGETS).includes(target) }

/** Caminho completo do programa no PATH, ou null @param {string} cmd @param {string | undefined} pathVar @param {(p: string) => boolean} exists */
function findOnPath(cmd, pathVar, exists) {
  for (const d of String(pathVar || '').split(path.delimiter).filter(Boolean)) {
    const p = path.join(d, cmd)
    if (exists(p)) return p
  }
  return null
}

/**
 * Programas conhecidos de cada botão que existem no PATH, para a interface listar em "Programas conhecidos" (mensagem launchOptions).
 * Só a lista fixa; nada que veio do config.
 * @param {Record<string, Command[]>} table @param {string | undefined} pathVar @param {(p: string) => boolean} exists
 * @returns {Partial<Record<ButtonTarget, { id: string, name: string }[]>>}
 */
function knownOptions(table, pathVar, exists) {
  /** @type {Partial<Record<ButtonTarget, { id: string, name: string }[]>>} */
  const out = {}
  for (const target of BUTTON_TARGETS) {
    const list = []
    for (const c of table[target] || []) {
      if (c.name && !list.some((i) => i.id === c.cmd) && findOnPath(c.cmd, pathVar, exists)) list.push({ id: c.cmd, name: c.name })
    }
    if (list.length) out[target] = list
  }
  return out
}

/**
 * O que abrir quando há app escolhido para o botão. `app`: id de .desktop que está na lista; `known`: programa da lista fixa daquele alvo que existe no PATH
 * (o id só vale se for o `cmd` de uma entrada da lista: nada de comando livre). Qualquer outra coisa abre o padrão: `reason` 'missing' se havia escolha e ela não vale
 * mais (avisa a interface), null se não havia escolha de verdade.
 * @param {string} target @param {unknown} choice
 * @param {{ appIds: { has: (id: string) => boolean }, table: Record<string, Command[]>, pathVar: string | undefined, exists: (p: string) => boolean }} deps
 * @returns {{ kind: 'app', id: string } | { kind: 'cmd', cmd: string, args: string[] } | { kind: 'default', reason: null | 'missing' }}
 */
function resolveButtonLaunch(target, choice, { appIds, table, pathVar, exists }) {
  if (!isButtonTarget(target) || typeof choice !== 'object' || choice === null) return { kind: 'default', reason: null }
  const { kind, id } = /** @type {Record<string, unknown>} */ (choice)
  if ((kind !== 'app' && kind !== 'known') || typeof id !== 'string' || !id) return { kind: 'default', reason: null }
  if (kind === 'app') return appIds.has(id) ? { kind: 'app', id } : { kind: 'default', reason: 'missing' }
  const entry = (Object.prototype.hasOwnProperty.call(table, target) ? table[target] : []).find((c) => c.cmd === id)
  const found = entry ? findOnPath(entry.cmd, pathVar, exists) : null
  return entry && found ? { kind: 'cmd', cmd: found, args: entry.args } : { kind: 'default', reason: 'missing' }
}

/**
 * Sem `getChoice` (ou sem escolha para o botão) tudo funciona como antes. Com escolha:
 *   getChoice(target) -> { kind, id, name } | null; appExists(id) -> o id está na lista de .desktop; launchApp(id) -> abriu;
 *   onResult({ type: 'launchResult', ... }) -> avisa a interface quando o app escolhido não abriu (e o padrão abre no lugar).
 * @param {{ wm: import('./wm/detect').WmKind, log: (m: string) => void, pathVar?: string, exists?: (p: string) => boolean, spawnImpl?: typeof spawn,
 *   getChoice?: (target: ButtonTarget) => ButtonChoice | null | undefined, appExists?: (id: string) => boolean, launchApp?: (id: string) => boolean, onResult?: (msg: Record<string, unknown>) => void }} deps
 */
function createLauncher({ wm, log, pathVar = process.env.PATH, exists = fs.existsSync, spawnImpl = spawn, getChoice, appExists, launchApp, onResult }) {
  const table = launchTable(wm)

  /** @param {string} name @param {string} cmd @param {string[]} args */
  function run(name, cmd, args) {
    try {
      const child = spawnImpl(cmd, args, { stdio: 'ignore', detached: true })
      child.on('error', (e) => log(`Abrir ${name}: ${e.message}`))
      child.unref()
      return true
    } catch (e) { log(`Abrir ${name}: ${e}`); return false }
  }

  /** O app escolhido abriu? Se havia escolha e não abriu, avisa a interface e devolve false (quem chamou abre o padrão) @param {ButtonTarget} name */
  function launchChoice(name) {
    let choice = null
    try { choice = getChoice ? getChoice(name) : null } catch (e) { log(`Abrir ${name}: escolha ilegível (${e})`) }
    if (!choice) return false
    const r = resolveButtonLaunch(name, choice, { appIds: { has: (id) => Boolean(appExists && appExists(id)) }, table, pathVar, exists })
    if (r.kind === 'default' && r.reason === null) return false
    const app = typeof choice.name === 'string' && choice.name ? choice.name : null
    /** @param {'missing' | 'failed'} reason */
    const notify = (reason) => { if (onResult) onResult({ type: 'launchResult', target: name, ok: false, reason, app, fallback: true }) }
    if (r.kind === 'app') {
      let ok = false
      try { ok = Boolean(launchApp && launchApp(r.id)) } catch (e) { log(`Abrir ${name}: ${e}`) }
      if (ok) return true
      notify('failed')
      return false
    }
    if (r.kind === 'cmd') {
      if (run(name, r.cmd, r.args)) return true
      notify('failed')
      return false
    }
    notify('missing')
    return false
  }

  /** @param {unknown} target */
  return function launch(target) {
    const name = String(target)
    if (isButtonTarget(name) && launchChoice(name)) return true
    const c = resolveLaunch(name, table, pathVar, exists)
    if (!c) { log(`Abrir ${name}: nenhum programa da lista no PATH`); return false }
    return run(name, c.cmd, c.args)
  }
}

module.exports = { createLauncher, launchTable, resolveLaunch, resolveButtonLaunch, knownOptions, isButtonTarget, BUTTON_TARGETS }
