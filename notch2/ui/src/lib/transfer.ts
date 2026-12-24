// Levar os ajustes para outro PC (Ajustes › Aparência › Perfis): formato das mensagens, limpeza do que o host manda e as regras da tela.
// O arquivo é do host (host/settings-transfer.ps1). Contrato: CONTRATOS.md §2.2. Funções puras (tools/testes/levar-ajustes.test.mjs)

const STAGES = ['idle', 'saved', 'preview', 'done', 'undone', 'error'] as const
export type TransferStage = (typeof STAGES)[number]

/** Um bloco do arquivo na prévia */
export interface TransferGroup {
  id: string
  label: string
  /** mudanças em texto pronto ("Tamanho: M → G"); vazio = nada muda */
  changes: string[]
  /** já vem marcado */
  on: boolean
}

export interface SettingsTransferState {
  state: TransferStage
  /** identifica a prévia (novo a cada arquivo) */
  token: string | null
  /** só o nome do arquivo */
  file: string | null
  /** versão do notch que fez o arquivo */
  version: string | null
  groups: TransferGroup[]
  /** o que ficou de fora e por quê */
  skipped: { what: string; why: string }[]
  /** na prévia: o perfil que estava ligado na origem; null = não oferecer ligar */
  profile: string | null
  /** dá para voltar ao que era antes da última importação */
  undo: boolean
  /** código do motivo (TRANSFER_ERROR_TEXT) */
  error: string | null
}

export const NO_TRANSFER: SettingsTransferState = { state: 'idle', token: null, file: null, version: null, groups: [], skipped: [], profile: null, undo: false, error: null }

/** Blocos com regra própria na tela */
const LOOK_GROUP = 'aparencia' // é nele que vêm os perfis
export const GAME_GROUP = 'modoJogo' // fecha programas: nunca vem marcado

const TEXT_MAX = 80
/** Mudanças à vista por bloco; o resto fica em "mais N" */
export const CHANGES_SHOWN = 6

const TRANSFER_ERROR_TEXT: Record<string, string> = {
  busy: 'Com o Modo Jogo ligado ou um app em tela cheia não dá para mexer nisto. Tente de novo depois.',
  read: 'Não consegui ler o arquivo.',
  size: 'O arquivo passa de 256 KB: não é um arquivo de ajustes do notch.',
  format: 'Este não é um arquivo de ajustes do notch.',
  version: 'O arquivo é de um notch mais novo. Atualize o notch deste PC e abra de novo.',
  expired: 'A prévia venceu (vale por 10 minutos). Abra o arquivo de novo.',
  empty: 'Nenhum bloco marcado muda algo aqui.',
  write: 'Não consegui gravar.',
  undo: 'Não há mais uma cópia de antes para voltar.',
}
export const transferErrorText = (code: string): string => (Object.hasOwn(TRANSFER_ERROR_TEXT, code) ? TRANSFER_ERROR_TEXT[code] : 'Não deu certo. Tente de novo.')

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Texto que veio do arquivo: sem caractere de controle ou invisível, até 80 */
export function cleanTransferText(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const chars = [...raw.replace(/\p{C}/gu, '').trim()]
  return chars.length > TEXT_MAX ? chars.slice(0, TEXT_MAX - 1).join('') + '…' : chars.join('')
}
const textOrNull = (raw: unknown): string | null => cleanTransferText(raw) || null
const list = (raw: unknown): unknown[] => (Array.isArray(raw) ? raw : [])

/** A mensagem `settingsTransfer` limpa: o que vier torto sai, e prévia sem token não vale */
export function normalizeTransfer(raw: unknown): SettingsTransferState {
  if (!isObject(raw)) return NO_TRANSFER
  const token = typeof raw.token === 'string' && raw.token ? raw.token : null
  const said = STAGES.find((s) => s === raw.state) ?? 'idle'
  const state = said === 'preview' && !token ? 'idle' : said
  const preview = state === 'preview'
  const groups: TransferGroup[] = []
  for (const entry of preview ? list(raw.groups) : []) {
    if (!isObject(entry) || typeof entry.id !== 'string' || !entry.id || groups.some((g) => g.id === entry.id)) continue
    const changes = list(entry.changes).map(cleanTransferText).filter(Boolean)
    groups.push({ id: entry.id, label: cleanTransferText(entry.label) || cleanTransferText(entry.id), changes, on: entry.on === true && changes.length > 0 && entry.id !== GAME_GROUP })
  }
  const skipped = list(raw.skipped).flatMap((entry) => {
    const what = isObject(entry) ? cleanTransferText(entry.what) : ''
    return what && isObject(entry) ? [{ what, why: cleanTransferText(entry.why) }] : []
  })
  return {
    state,
    token: preview ? token : null,
    file: textOrNull(raw.file),
    version: textOrNull(raw.version),
    groups,
    skipped,
    profile: preview ? textOrNull(raw.profile) : null,
    undo: raw.undo === true,
    error: state === 'error' ? (typeof raw.error === 'string' ? raw.error : '') : null,
  }
}

// ---------- o que a tela guarda ----------

/** O pedido em andamento: trava os botões até o host responder */
export type TransferJob = 'export' | 'pick' | 'apply' | 'undo'

export interface TransferView {
  transfer: SettingsTransferState
  job: TransferJob | null
  /** a folha está aberta */
  open: boolean
  /** blocos marcados na prévia */
  picked: string[]
  /** "Ligar o perfil Casa agora" marcado */
  turnOn: boolean
  /** prévia de que ele desistiu: uma resposta atrasada não a traz de volta */
  dropped: string | null
}
export const NO_TRANSFER_VIEW: TransferView = { transfer: NO_TRANSFER, job: null, open: false, picked: [], turnOn: false, dropped: null }

/** A resposta é a do pedido em andamento? Aplicar e voltar só acabam com o resultado: a página pede o estado ao abrir, e essa resposta pode chegar no meio */
function endsJob(view: TransferView, next: SettingsTransferState): boolean {
  if (view.job === 'apply') return next.state === 'done' || next.state === 'error' || (next.state === 'preview' && next.token !== view.transfer.token)
  if (view.job === 'undo') return next.state === 'undone' || next.state === 'error'
  return true
}

/** O que muda na tela com uma resposta do host */
export function receiveTransfer(view: TransferView, next: SettingsTransferState): TransferView {
  if (!endsJob(view, next)) return view
  const before = view.transfer
  // A prévia continua valendo no host depois destes dois: mostra o motivo em cima dela
  if (before.state === 'preview' && next.state === 'error' && (next.error === 'busy' || next.error === 'empty')) return { ...view, job: null, transfer: { ...before, undo: next.undo, error: next.error } }
  if (next.state !== 'preview') return { ...view, job: null, transfer: next, picked: [], turnOn: false }
  if (next.token === view.dropped) return { ...view, job: null }
  const same = next.token === before.token
  const picked = next.groups.filter((g) => g.changes.length > 0 && (same ? view.picked.includes(g.id) : g.on)).map((g) => g.id)
  return { ...view, job: null, transfer: next, open: same ? view.open : true, picked, turnOn: same && view.turnOn }
}

/** A página saiu da tela: a folha só continua aberta para uma prévia ou para um pedido sem resposta */
export const leaveTransfer = (view: TransferView): TransferView => (view.open && view.job === null && view.transfer.state !== 'preview' ? { ...view, open: false } : view)

/** Dá para ligar o perfil da origem? Só com a Aparência marcada, ou sem nada para mudar nela (os perfis daqui já são iguais) */
export function canTurnOn(view: Pick<TransferView, 'transfer' | 'picked'>): boolean {
  const look = view.transfer.groups.find((g) => g.id === LOOK_GROUP)
  return view.transfer.profile !== null && look !== undefined && (look.changes.length === 0 || view.picked.includes(LOOK_GROUP))
}
export const hasProfileOffer = (transfer: SettingsTransferState, groupId: string): boolean => groupId === LOOK_GROUP && transfer.profile !== null

/** O que vai no settingsImportApply; `groups` vazio = nada a aplicar */
export function applyRequest(view: Pick<TransferView, 'transfer' | 'picked' | 'turnOn'>): { groups: string[]; turnOn: boolean } {
  const turnOn = view.turnOn && canTurnOn(view)
  const groups = view.transfer.groups.filter((g) => (g.changes.length > 0 && view.picked.includes(g.id)) || (turnOn && g.id === LOOK_GROUP)).map((g) => g.id)
  return { groups, turnOn }
}
