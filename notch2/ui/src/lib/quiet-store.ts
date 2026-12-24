// O silêncio na memória e no localStorage do WebView2 (sobrevive ao notch reiniciar). As contas ficam em lib/quiet.ts.
// Mesmo desenho de lib/reminders-store.ts: quem muda chama as funções daqui, quem desenha assina com subscribeQuiet.
// Não importa bridge.ts nem notices.ts (os dois importam este arquivo): fecharia um ciclo.
import { loadQuiet, manualActive, NO_INPUTS, QUIET_HOUR_MS, QUIET_STORAGE_KEY, quietState, sameQuiet, type ManualQuiet, type QuietInputs, type QuietState } from './quiet'

function read(): string | null {
  try {
    return localStorage.getItem(QUIET_STORAGE_KEY)
  } catch {
    return null
  }
}

const saved = loadQuiet(read(), Date.now())
let inputs: QuietInputs = NO_INPUTS
let manual: ManualQuiet | null = saved.manual
let heldSince: number | null = saved.heldSince
let snapshot: QuietState = quietState(inputs, manual, Date.now())
const listeners = new Set<() => void>()

function persist() {
  try {
    if (manual === null && heldSince === null) localStorage.removeItem(QUIET_STORAGE_KEY)
    else localStorage.setItem(QUIET_STORAGE_KEY, JSON.stringify({ manual, heldSince }))
  } catch {
    // sem espaço: o silêncio continua só na memória
  }
}

/** Recalcula com a hora de agora: o silêncio manual que venceu cai; o silêncio que começa marca `heldSince`. Avisa só se algo mudou */
export function refreshQuiet(now = Date.now()) {
  let dirty = false
  if (manual !== null && !manualActive(manual, now)) {
    manual = null
    dirty = true
  }
  const next = quietState(inputs, manual, now)
  if (next.reasons.length > 0 && heldSince === null) {
    heldSince = now
    dirty = true
  }
  if (dirty) persist()
  if (!sameQuiet(next, snapshot)) {
    snapshot = next
    for (const listener of listeners) listener()
  }
}

/** O estado para quem desenha (a mesma referência enquanto nada muda) */
export const getQuiet = (): QuietState => snapshot

/** Nenhum som agora? Conta com a hora de agora (o `send` do bridge pergunta a cada som, sem esperar o timer do hook) */
export function isMuted(now = Date.now()): boolean {
  return quietState(inputs, manual, now).muted
}

/** O estado de agora, recalculado na hora (para quem decide algo naquele instante, como marcar um aviso retido) */
export function quietNow(now = Date.now()): QuietState {
  return quietState(inputs, manual, now)
}

export function subscribeQuiet(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** As entradas que o notch sabe (jogo, chamada, foco, Foco do Windows); campo ausente = mantém */
export function setQuietInputs(next: Partial<QuietInputs>) {
  const merged = { ...inputs, ...next }
  if (merged.game === inputs.game && merged.call === inputs.call && merged.focus === inputs.focus && merged.windows === inputs.windows) return
  inputs = merged
  refreshQuiet()
}

/** Liga o silêncio manual: `minutes` a partir de agora, ou null = até desligar */
export function startManual(minutes: number | null = QUIET_HOUR_MS / 60_000, now = Date.now()) {
  manual = { since: now, until: minutes === null ? null : now + minutes * 60_000 }
  persist()
  refreshQuiet(now)
}

export function stopManual() {
  if (manual === null) return
  manual = null
  persist()
  refreshQuiet()
}

/** O silêncio manual de agora (o que a busca e os Avisos mostram) */
export const getManual = (): ManualQuiet | null => (manual !== null && manualActive(manual, Date.now()) ? manual : null)

/** Quando o silêncio atual começou; null = nenhum aviso retido a contar */
export const getHeldSince = (): number | null => heldSince

/** O cartão ao sair foi resolvido (mostrado ou sem nada a mostrar): o próximo silêncio conta de novo do zero */
export function clearHeld() {
  if (heldSince === null) return
  heldSince = null
  persist()
}

// Se o notch abriu com o silêncio manual guardado, `heldSince` já veio; se não veio, o refresh marca agora
refreshQuiet()
