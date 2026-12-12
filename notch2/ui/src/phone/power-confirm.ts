// Energia pelo celular (suspender, reiniciar, desligar, sair): as três confirmações em sequência, o botão armado e a contagem do notch.
// Lógica pura (testada em tools/testes/phone.test.mjs). Quem executa é o notch do PC, depois de 15 s com Cancelar na tela dele.
import type { ControlAction, PendingPower } from './control-logic'

export type PowerKind = PendingPower['action']

/** Quanto o botão de confirmar fica travado depois que a tela de confirmação aparece (o toque que veio junto não confirma) */
export const ARM_MS = 700
/** A contagem no notch (igual ao host): o celular só mostra */
export const POWER_COUNTDOWN_S = 15

export const POWER_KINDS: readonly PowerKind[] = ['sleep', 'restart', 'shutdown', 'signout']
export const POWER_LABEL: Record<PowerKind, string> = { sleep: 'Suspender', restart: 'Reiniciar', shutdown: 'Desligar', signout: 'Sair da conta' }
export const POWER_ACTION: Record<PowerKind, ControlAction> = { sleep: 'pc.sleep', restart: 'pc.restart', shutdown: 'pc.shutdown', signout: 'pc.signout' }
const POWER_ING: Record<PowerKind, string> = { sleep: 'Suspendendo', restart: 'Reiniciando', shutdown: 'Desligando', signout: 'Saindo da conta' }

/** Texto sob os botões que apagam o PC do alcance do celular */
export const POWER_NOTE = 'Para ligar ou acordar de novo, só no PC.'

export interface PowerStep {
  title: string
  text: string
  cancel: string
  ok: string
}

/** As três telas de confirmação da ação (o nome do PC é o do pareamento) */
export function powerSteps(kind: PowerKind, pcName: string): [PowerStep, PowerStep, PowerStep] {
  const pc = pcName.trim() || 'o PC'
  const first: Record<PowerKind, [string, string]> = {
    sleep: ['Suspender o PC?', 'O PC dorme e o celular perde o controle até você acordá-lo no PC.'],
    restart: ['Reiniciar o PC?', 'O que não foi salvo nos apps pode se perder.'],
    shutdown: ['Desligar o PC?', 'O que não foi salvo nos apps pode se perder.'],
    signout: ['Sair da conta no PC?', 'O que não foi salvo nos apps pode se perder.'],
  }
  const last: Record<PowerKind, string> = {
    sleep: `Suspender ${pc} agora?`,
    restart: `Reiniciar ${pc} agora?`,
    shutdown: `Desligar ${pc} agora?`,
    signout: `Sair da conta em ${pc} agora?`,
  }
  const ok: Record<PowerKind, string> = { sleep: 'Suspender', restart: 'Reiniciar', shutdown: 'Desligar', signout: 'Sair' }
  return [
    { title: first[kind][0], text: first[kind][1], cancel: 'Cancelar', ok: 'Continuar' },
    { title: 'Tem certeza?', text: `No PC aparece um aviso de ${POWER_COUNTDOWN_S} s com Cancelar antes.`, cancel: 'Cancelar', ok: 'Tenho certeza' },
    { title: 'Última confirmação', text: last[kind], cancel: 'Cancelar', ok: ok[kind] },
  ]
}

/** Segundos que faltam da contagem do notch (ISO UTC): para cima, preso entre 0 e 15 */
export function pendingSeconds(until: string, now: number): number {
  const t = Date.parse(until)
  if (!Number.isFinite(t)) return 0
  return Math.min(POWER_COUNTDOWN_S, Math.max(0, Math.ceil((t - now) / 1000)))
}

/** "Desligando em 12 s" */
export const pendingText = (kind: PowerKind, seconds: number): string => `${POWER_ING[kind]} em ${seconds} s`

/** Frase depois do pedido aceito */
export const requestedText = (kind: PowerKind): string => `${POWER_ING[kind]}: no PC aparece a contagem de ${POWER_COUNTDOWN_S} s com Cancelar.`
