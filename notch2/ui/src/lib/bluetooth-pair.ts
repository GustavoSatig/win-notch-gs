// Subtela "Parear novo" da tela Bluetooth, como o host manda (btFound e btPairState). Regras puras: textos, sinal e etapas
import type { BluetoothKind } from './bluetooth'

/** Aparelho achado na busca (ainda não pareado); o id é opaco ("n1"), só vale para a lista que o host mandou */
export interface FoundDevice {
  id: string
  name: string
  kind: BluetoothKind
  /** Bluetooth LE */
  le: boolean
  /** 0 a 100 (em passos de 10); null = o aparelho não informa */
  signal: number | null
}

/** A busca do host: procura por 30 s e depois para sozinha */
export interface BluetoothFound {
  scanning: boolean
  devices: FoundDevice[]
}

export type PairStage = 'pairing' | 'confirmPin' | 'showPin' | 'paired' | 'failed'
export type PairReason = 'timeout' | 'rejected' | 'needsPin' | 'notReady' | 'failed'

/** Pareamento em andamento (ou o último resultado) */
export interface BluetoothPairState {
  id: string
  stage: PairStage
  /** confirmPin: o PIN para comparar com o do aparelho; showPin: o PIN para digitar no aparelho */
  pin: string | null
  /** só em failed */
  reason: PairReason | null
}

/** O pareamento está rodando (a interface segura o painel aberto e o botão vira "Cancelar") */
export const pairActive = (stage: PairStage) => stage === 'pairing' || stage === 'confirmPin' || stage === 'showPin'

/** Mensagem de cada motivo de falha (o texto de needsPin manda para as Configurações) */
export const PAIR_REASON_TEXT: Record<PairReason, string> = {
  timeout: 'O aparelho não respondeu a tempo.',
  rejected: 'O pareamento foi recusado.',
  needsPin: 'Este aparelho pede um PIN digitado, e o notch ainda não faz isso. Pareie pelas Configurações.',
  notReady: 'O aparelho não está pronto. Coloque-o em modo de pareamento e tente de novo.',
  failed: 'Não deu para parear.',
}

/** Falha que só as Configurações resolvem: a tela mostra o atalho no lugar de "Tentar de novo" */
export const needsSettings = (reason: PairReason | null) => reason === 'needsPin'

/** Barras de sinal (0 = sem informação, não desenha) */
export function signalBars(signal: number | null): 0 | 1 | 2 | 3 | 4 {
  if (signal === null) return 0
  if (signal >= 80) return 4
  if (signal >= 55) return 3
  if (signal >= 30) return 2
  return 1
}

/** Nome do aparelho do pareamento (o último que a lista mandou); sem ele, um nome neutro */
export const pairName = (devices: FoundDevice[], id: string) => devices.find((d) => d.id === id)?.name ?? 'o aparelho'

/** Título e dica de cada etapa do pareamento */
export function pairStageText(stage: PairStage, name: string): { title: string; hint: string | null } {
  switch (stage) {
    case 'pairing':
      return { title: `Pareando com ${name}…`, hint: 'Se for um fone ou teclado, ele precisa estar em modo de pareamento.' }
    case 'confirmPin':
      return { title: 'O PIN confere com o do aparelho?', hint: `Compare com o que ${name} mostra.` }
    case 'showPin':
      return { title: 'Digite este PIN no aparelho', hint: 'Depois de digitar, aperte Enter no aparelho.' }
    case 'paired':
      return { title: `${name} pareado`, hint: 'Já aparece na lista de pareados.' }
    case 'failed':
      return { title: `Não deu para parear ${name}`, hint: null }
  }
}

/** Quanto tempo a tela mostra "pareado" antes de voltar sozinha à lista de pareados */
export const PAIR_DONE_HOLD_MS = 2500
