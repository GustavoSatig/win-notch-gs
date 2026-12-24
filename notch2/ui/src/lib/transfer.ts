// Levar os ajustes para outro PC (Ajustes › Aparência › Perfis): formato das mensagens. O arquivo é do host (host/settings-transfer.ps1); a tela é da parte 5.
// Contrato: CONTRATOS.md §2.2

export type TransferStage = 'idle' | 'saved' | 'preview' | 'done' | 'undone' | 'error'

/** Um bloco do arquivo na prévia */
export interface TransferGroup {
  id: string
  label: string
  /** mudanças em texto pronto ("Tamanho: M → G") */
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
  /** dá para voltar ao que era antes da última importação */
  undo: boolean
  error: string | null
}
