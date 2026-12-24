// Entradas (o que chega de fora do notch): o aviso aparece em cartão ou vai só para o sino? Regra única, em função pura.
// Só para o que ninguém pediu na hora (aviso de script). O que responde a um gesto da pessoa (print) aparece sempre
// Roda também no node --test (tools/testes/aviso-script.test.mjs)

export interface EntryState {
  game: boolean
  inCall: boolean
  /** Modo fino */
  thin: boolean
  /** silêncio de qualquer motivo que esconde aviso de baixa prioridade (lib/quiet.ts › hush) */
  quiet: boolean
}

/** `card` = cartão, som e sino; `bell` = só o sino */
export function entryDelivery(state: EntryState): 'card' | 'bell' {
  return state.game || state.inCall || state.thin || state.quiet ? 'bell' : 'card'
}
