// Arquivo arrastado para a pílula ou o dock = mandar ao celular: regras puras (rodam também no node --test, tools/testes/envio-arquivo.test.mjs).
// A interface nunca vê o caminho do arquivo: ela só entrega o arquivo solto ao WebView2 (postMessageWithAdditionalObjects) e o host lê o caminho de lá.

/** Texto do realce enquanto o arquivo está em cima da pílula ou do dock */
export const FILE_DROP_HINT = 'Soltar para mandar ao celular'

/** Quem tem este atributo aceita arquivo solto (só a pílula fechada e a barra do dock) */
export const FILE_DROP_ATTR = 'data-file-drop'
export const FILE_DROP_SELECTOR = `[${FILE_DROP_ATTR}]`

export interface FileDropContext {
  /** o transporte entrega arquivos ao host (só o WebView2; no Electron e no celular não) */
  canSend: boolean
  /** a ponte do celular está de pé */
  bridgeOk: boolean
  /** aparelhos pareados */
  devices: number
  /** Modo Jogo: o notch some e o host ignora */
  game: boolean
}

/** Soltar arquivo na pílula/dock só vale com ponte de pé, ao menos um aparelho pareado e transporte que leva arquivo */
export function fileDropAllowed(ctx: FileDropContext): boolean {
  return ctx.canSend && ctx.bridgeOk && ctx.devices > 0 && !ctx.game
}

/** O arrasto traz arquivo (e não texto ou link)? `types` é o dataTransfer.types do evento */
export function carriesFiles(types: ArrayLike<string> | null | undefined): boolean {
  return !!types && Array.prototype.includes.call(types, 'Files')
}
