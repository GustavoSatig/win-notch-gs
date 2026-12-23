// Segurar para confirmar (comando perigoso): o botão só vale depois de HOLD_MS apertado. Soltar, sair do botão, perder o foco ou trocar de pedido zera.
// Controlador puro (relógio injetado): roda também no node --test (tools/testes/claude-perigo.test.mjs). O botão (components/hold-button.tsx) só liga o mouse,
// o toque e o teclado nele e desenha a barra enchendo.

/** Quanto tempo segurar para permitir um comando que parece perigoso (ms) */
export const HOLD_MS = 1200

export interface HoldTimers {
  set: (fn: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

export interface HoldController {
  /** começou a apertar (mouse, toque, Espaço ou Enter). Já apertando, não faz nada */
  start: () => void
  /** soltou, saiu do botão, perdeu o foco ou o pedido mudou: zera, e não dispara */
  cancel: () => void
  /** está segurando agora (a barra está enchendo) */
  holding: () => boolean
}

/**
 * `onDone` dispara UMA vez por aperto, quando completa HOLD_MS. Depois de disparar, só um novo `start` (depois de `cancel`, isto é, de soltar) arma de novo.
 * `onChange` avisa a interface quando começa ou zera (para a barra).
 */
export function createHold(onDone: () => void, onChange: (holding: boolean) => void, timers: HoldTimers, ms = HOLD_MS): HoldController {
  let handle: unknown = null
  let holding = false
  let spent = false // já disparou neste aperto: precisa soltar para apertar de novo
  return {
    start() {
      if (holding || spent) return
      holding = true
      onChange(true)
      handle = timers.set(() => {
        handle = null
        holding = false
        spent = true
        onChange(false)
        onDone()
      }, ms)
    },
    cancel() {
      spent = false
      if (!holding) return
      if (handle !== null) timers.clear(handle)
      handle = null
      holding = false
      onChange(false)
    },
    holding: () => holding,
  }
}
