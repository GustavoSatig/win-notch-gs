// Cartão "Vai jogar?": a janela da FACEIT veio para a frente com o Modo Jogo desligado. Confere o que o host mandou (`gameAsk`) e monta os textos.
// Nada aqui liga o Modo Jogo: o botão do cartão manda o mesmo `gameMode { on: true }` do botão da aba Controle.
// Sempre sem som e sem título de janela: o cartão só leva a conta de quantos apps o Modo Jogo fecha.
// Funções puras: rodam também no node --test (tools/testes/vai-jogar.test.mjs)

/** Quanto o cartão fica na tela (a contagem para com o mouse em cima e segue ao sair, com o mínimo do print: SHOT_LEAVE_MS) */
export const GAME_ASK_MS = 12_000

export interface GameAsk {
  /** quantos apps o Modo Jogo fecha, no máximo (a conta do Ctrl+Alt+J) */
  apps: number
}

/**
 * Mensagem `gameAsk` do host: `GameAsk` = mostrar; `null` = sumir (começou uma pausa); `undefined` = fora do formato (ignorar).
 * `show` tem de ser booleano de verdade; `apps` torto vira 0 (o cartão mostra "Deixa o PC pronto para o jogo")
 */
export function parseGameAsk(message: { show?: unknown; apps?: unknown }): GameAsk | null | undefined {
  if (message.show === false) return null
  if (message.show !== true) return undefined
  const apps = typeof message.apps === 'number' && Number.isFinite(message.apps) ? Math.max(0, Math.floor(message.apps)) : 0
  return { apps }
}

export const GAME_ASK_TITLE = 'Vai jogar?'
export const GAME_ASK_BUTTON = 'Ligar Modo Jogo'

/** A segunda linha do cartão: "O Modo Jogo fecha 6 apps", "O Modo Jogo fecha 1 app" ou, sem nada marcado, "Deixa o PC pronto para o jogo" */
export function gameAskLine(apps: number): string {
  if (apps <= 0) return 'Deixa o PC pronto para o jogo'
  return apps === 1 ? 'O Modo Jogo fecha 1 app' : `O Modo Jogo fecha ${apps} apps`
}
