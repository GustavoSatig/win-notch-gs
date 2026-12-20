// @ts-check
'use strict'
// Energia pelo notch no Linux: contagem de 10 s para Reiniciar, Desligar e Sair da sessão (mensagens powerAsk, powerNow e remotePowerCancel).
// Contrato: notch2/CONTRATOS.md §2.11 (remotePower) e §8.9. Suspender, Hibernar e Bloquear não passam por aqui: vão direto pelo launch.js.
//   - powerAsk { action }: começa a contagem (origem notch) e manda remotePower { action, until, origin: 'notch' }. Já há contagem: ignora.
//   - powerNow {}: executa já a contagem em andamento (só origem notch).
//   - remotePowerCancel {}: cancela e manda remotePower { action: null }.
//   - Recusa sem interface aberta (o cartão não apareceria) e em tela cheia; cancela se entrar em tela cheia e ao fechar o notch.
//   - Se o relógio andou mais do que a contagem (máquina suspensa no meio), cancela em vez de executar.
// Relógio, timer e lançador entram por parâmetro: os testes rodam sem desligar nada.

const COUNTDOWN_ACTIONS = ['restart', 'shutdown', 'signout']
const COUNTDOWN_S = 10
const LATE_MS = 5000 // o timer disparou tão depois do prazo que o notebook dormiu: não executa

/** @typedef {'restart' | 'shutdown' | 'signout'} CountdownAction */
/** @typedef {{ action: CountdownAction, deadline: number, origin: 'notch' | 'celular' }} Countdown */

/**
 * @param {{ send: (m: object) => void, launch: (target: string) => boolean, log: (m: string) => void,
 *           now?: () => number, setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (t: any) => void,
 *           seconds?: number, uiReady?: () => boolean, fullscreen?: () => boolean }} deps
 */
function createPowerCountdown({ send, launch, log, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, seconds = COUNTDOWN_S, uiReady = () => true, fullscreen = () => false }) {
  /** @type {Countdown | null} */ let current = null
  /** @type {any} */ let timer = null

  function clearTimerNow() {
    if (timer !== null) { clearTimer(timer); timer = null }
  }

  /** @param {Countdown} c */
  function message(c) {
    return { type: 'remotePower', action: c.action, until: c.deadline, origin: c.origin }
  }

  /** Executa a contagem em andamento (o prazo acabou, ou o usuário clicou em Agora) @param {boolean} byButton */
  function run(byButton) {
    const c = current
    if (!c) return
    current = null
    clearTimerNow()
    send({ type: 'remotePower', action: null })
    log(`Energia: ${c.action}${byButton ? ' agora' : ''} (${c.origin})`)
    let ok = false
    try { ok = launch(c.action) } catch (e) { log(`Energia: ${c.action} falhou: ${e instanceof Error ? e.message : e}`) }
    if (!ok) log(`Energia: ${c.action} não executou (sem comando no PATH ou erro)`)
  }

  function onTimer() {
    timer = null
    const c = current
    if (!c) return
    if (now() - c.deadline > LATE_MS) { cancel('relógio andou: máquina suspensa?'); return }
    run(false)
  }

  /** Começa a contagem @param {unknown} action */
  function ask(action) {
    if (typeof action !== 'string' || !COUNTDOWN_ACTIONS.includes(action)) { log(`Energia: ação ${String(action)} não tem contagem; ignorada`); return false }
    if (current) { log(`Energia: já há uma contagem (${current.action}); pedido de ${action} ignorado`); return false }
    if (!uiReady()) { log(`Energia: ${action} recusado (interface fechada: o cartão não apareceria)`); return false }
    if (fullscreen()) { log(`Energia: ${action} recusado (tela cheia)`); return false }
    current = { action: /** @type {CountdownAction} */ (action), deadline: now() + seconds * 1000, origin: 'notch' }
    log(`Energia: ${action} em ${seconds} s (notch)`)
    send(message(current))
    timer = setTimer(onTimer, seconds * 1000)
    return true
  }

  /** Agora: executa já, só com a origem notch */
  function runNow() {
    if (!current) { log('Energia: agora sem contagem; ignorado'); return false }
    if (current.origin !== 'notch') { log('Energia: agora só vale para a contagem do notch; ignorado'); return false }
    run(true)
    return true
  }

  /** Cancela qualquer contagem @param {string} [reason] */
  function cancel(reason = 'pelo usuário') {
    const c = current
    if (!c) return false
    current = null
    clearTimerNow()
    send({ type: 'remotePower', action: null })
    log(`Energia: ${c.action} cancelada (${reason})`)
    return true
  }

  /** A interface recarregou: manda de novo o que está em andamento (o cartão volta com o tempo certo) */
  function resend() {
    if (current) send(message(current))
  }

  /** Tela cheia na tela do notch: a contagem some junto @param {boolean} hidden */
  function onFullscreen(hidden) {
    if (hidden) cancel('tela cheia')
  }

  /** Fechando o notch: não deixa a contagem rodando sem cartão */
  function stop() {
    cancel('notch fechando')
  }

  return { ask, now: runNow, cancel, resend, onFullscreen, stop, get active() { return current ? current.action : null } }
}

/** `CanHibernate` do logind: só o texto "yes" vale (challenge, na, no ou erro = não) @param {unknown} value */
function hibernateAllowed(value) {
  return value === 'yes'
}

module.exports = { createPowerCountdown, hibernateAllowed, COUNTDOWN_ACTIONS, COUNTDOWN_S }
