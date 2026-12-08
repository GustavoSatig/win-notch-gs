// @ts-check
'use strict'
// Modo Jogo simples do Linux: só o arquivo `modo-jogo.ativo` na pasta de dados (o mesmo do Windows) e o estado na interface.
// Não fecha apps, não mexe em energia nem mede FPS (isso é do Windows). Ligar = criar o arquivo; desligar = apagar.
// O arquivo também pode ser criado ou apagado por fora (script, outro programa): o host percebe pelo fs.watch da pasta
// (filtrando o nome) e confere de novo a cada 15 s por segurança.
// Mensagens: gameMode (U->H), gameConfig e gameConfigSave (U->H: o Linux responde listas vazias e não grava nada);
// game e gameConfig (H->U). controls.gameMode = { on, busy: false } vem de `isOn()`.

const fs = require('node:fs')
const path = require('node:path')

const RECHECK_MS = 15000

/** Config do Modo Jogo no Linux: nada para configurar (formato GameConfig de ui/src/lib/device.ts) */
function gameConfigMessage() {
  return { type: 'gameConfig', closeApps: [], killApps: [], stopWsl: false, avellTurbo: false, anticheatPause: false, apps: [], hasAvell: false }
}

/**
 * @param {{ flag: string, send: (m: object) => void, log: (m: string) => void, onChange?: (on: boolean) => void }} deps
 *   flag: caminho do modo-jogo.ativo; onChange: além de mandar `game`, avisa quem mais depende (controles da aba Note)
 */
function createGame({ flag, send, log, onChange = () => {} }) {
  let on = exists()
  /** @type {fs.FSWatcher | null} */ let watcher = null
  /** @type {NodeJS.Timeout | null} */ let timer = null

  function exists() {
    try { return fs.statSync(flag).isFile() } catch { return false }
  }

  /** Confere o arquivo e avisa se mudou @param {boolean} [force] manda mesmo sem mudar */
  function check(force = false) {
    const now = exists()
    if (now === on && !force) return
    const changed = now !== on
    on = now
    send({ type: 'game', on })
    if (changed) { log(`Modo Jogo: ${on ? 'ligado' : 'desligado'}`); onChange(on) }
  }

  /** Liga ou desliga pelo arquivo (gravação atômica; apagar é idempotente) @param {boolean} want */
  function set(want) {
    try {
      if (want) {
        fs.mkdirSync(path.dirname(flag), { recursive: true })
        const tmp = `${flag}.${process.pid}.tmp`
        fs.writeFileSync(tmp, new Date().toISOString())
        fs.renameSync(tmp, flag)
      } else {
        fs.rmSync(flag, { force: true })
      }
    } catch (e) { log(`Modo Jogo: ${e}`) }
    check()
  }

  function start() {
    if (watcher || timer) return
    const name = path.basename(flag)
    try {
      fs.mkdirSync(path.dirname(flag), { recursive: true })
      watcher = fs.watch(path.dirname(flag), (_event, file) => { if (!file || String(file) === name) check() })
    } catch (e) { log(`Modo Jogo (watch): ${e}`) }
    timer = setInterval(() => check(), RECHECK_MS)
    check(true)
  }

  function stop() {
    if (watcher) { watcher.close(); watcher = null }
    if (timer) { clearInterval(timer); timer = null }
  }

  /** Mensagens da interface @param {any} msg */
  function handle(msg) {
    switch (msg && msg.type) {
      case 'gameMode': set(Boolean(msg.on)); break
      case 'gameConfig': case 'gameConfigSave': send(gameConfigMessage()); break
    }
  }

  return { start, stop, set, check, handle, isOn: () => on }
}

module.exports = { createGame, gameConfigMessage }
