// @ts-check
'use strict'
// Sono do notch no Linux (o mesmo vocabulário do Windows: awake, light, deep; só os níveis que existem aqui).
//   awake: o normal.
//   light: Modo Jogo ligado, notch na tela: só a bateria dos acessórios (HID/BlueZ) para; o chip e o resto seguem.
//   deep:  tela cheia na tela do notch (o notch está escondido): device, status do dock, posição da mídia e
//          acessórios param; o Chromium segura a página (window.js: setBackgroundThrottling). Ao acordar tudo volta e relê.
// Não manda `wake` para a interface (o Linux não usa) e ignora `wakeAck`. NOTCH_SLEEP=0 desliga (diagnóstico).
// Quem usa: main.js (liga a tela cheia e o Modo Jogo ao `apply`).

/** @typedef {'awake' | 'light' | 'deep'} SleepLevel */

/**
 * Nível pelo estado atual.
 * @param {{ hidden?: boolean, gameOn?: boolean, disabled?: boolean }} s hidden: tela cheia na tela do notch (janela escondida)
 * @returns {SleepLevel}
 */
function sleepLevel({ hidden = false, gameOn = false, disabled = false } = {}) {
  if (disabled) return 'awake'
  if (hidden) return 'deep'
  if (gameOn) return 'light'
  return 'awake'
}

/**
 * Guarda o nível e chama `apply(level, previous)` só quando muda.
 * @param {{ apply: (level: SleepLevel, previous: SleepLevel) => void, disabled?: boolean, log?: (m: string) => void }} deps
 */
function createSleep({ apply, disabled = false, log = () => {} }) {
  /** @type {SleepLevel} */ let level = 'awake'
  /** @param {{ hidden?: boolean, gameOn?: boolean }} state */
  function update(state) {
    const next = sleepLevel({ ...state, disabled })
    if (next === level) return level
    const previous = level
    level = next
    log(`Sono: ${previous} → ${next}`)
    try { apply(next, previous) } catch (e) { log(`Sono: ${e}`) }
    return level
  }
  return { update, get level() { return level } }
}

module.exports = { sleepLevel, createSleep }
