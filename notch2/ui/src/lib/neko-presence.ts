// Presença do Gustavo para o espreguiçar do Neko (N6): quando ele "volta ao note" depois de um bom tempo fora.
// Puro e sem DOM: o relógio vem de fora. Quem escuta a janela, o mouse e o Modo Jogo é hooks/use-neko-gesture.ts.

/** Janela escondida (app em tela cheia) ou Modo Jogo ligado por tanto tempo: ao voltar, o Neko espreguiça */
export const STRETCH_AWAY_MS = 10 * 60_000

/** Nenhuma interação com o notch por tanto tempo: a primeira que vier (mouse chegando, painel abrindo, tecla) deixa um espreguiçar devido */
export const STRETCH_IDLE_MS = 30 * 60_000

/** Quanto tempo um espreguiçar devido espera por uma hora livre (painel aberto, arrasto, janela escondida) antes de desistir */
export const STRETCH_WAIT_MS = 30_000

export interface Presence {
  /** a janela foi escondida (true) ou voltou a ficar à vista (false); devolve true se voltou depois de tempo suficiente */
  hidden(hidden: boolean): boolean
  /** o Modo Jogo ligou (true) ou desligou (false); devolve true se desligou depois de tempo suficiente */
  game(on: boolean): boolean
  /** houve interação com o notch (mouse, clique, tecla); devolve true se passou tempo suficiente desde a anterior */
  activity(): boolean
}

export function createPresence(clock: () => number = Date.now): Presence {
  let hiddenSince: number | null = null
  let gameSince: number | null = null
  let lastActive = clock()

  // Fim de uma ausência: devolve se durou o bastante; voltar já conta como interação (aviso repetido sem ausência não conta)
  const back = (since: number | null) => {
    if (since === null) return false
    const now = clock()
    lastActive = now
    return now - since >= STRETCH_AWAY_MS
  }

  return {
    hidden(hidden) {
      if (hidden) {
        hiddenSince ??= clock()
        return false
      }
      const long = back(hiddenSince)
      hiddenSince = null
      return long
    },
    game(on) {
      if (on) {
        gameSince ??= clock()
        return false
      }
      const long = back(gameSince)
      gameSince = null
      return long
    },
    activity() {
      const now = clock()
      const idle = now - lastActive
      lastActive = now
      return idle >= STRETCH_IDLE_MS
    },
  }
}
