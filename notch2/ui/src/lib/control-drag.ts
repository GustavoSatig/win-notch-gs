// Arrasto em andamento na edição da aba Controle (um só por vez): o Esc do painel cancela o arrasto antes de sair da edição

let cancelActive: (() => void) | null = null

/** A vaga que começou a arrastar se registra aqui (null ao terminar) */
export function setActiveControlDrag(cancel: (() => void) | null): void {
  cancelActive = cancel
}

/** A vaga que se registrou ainda é a do arrasto ativo? */
export function isActiveControlDrag(cancel: () => void): boolean {
  return cancelActive === cancel
}

/** Esc: cancela o arrasto em andamento, se houver. true = havia (o Esc já foi usado) */
export function cancelControlDrag(): boolean {
  if (!cancelActive) return false
  cancelActive()
  return true
}
