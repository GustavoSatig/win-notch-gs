// Vibração curta nos botões que mandam algo ao PC (Permitir, Negar, energia, ações). Sem suporte (iPhone, computador) ou com o aviso do sistema desligado não faz nada.

/** Vibra `ms` milissegundos (10 por padrão: um toque leve) */
export function buzz(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms)
  } catch {
    // o navegador recusou: sem vibração, o botão funciona igual
  }
}
