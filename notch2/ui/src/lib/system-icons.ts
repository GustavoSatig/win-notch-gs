// Ícones do sistema no notch: remover hardware com segurança (Apps › Bandeja, menu do "^" e ícone USB do dock) e o chip de microfone/câmera em uso.
// Tipos das mensagens do host (system-icons.ps1) e funções puras de texto e medida

/** Uma unidade removível (pendrive, cartão SD): o disco inteiro, com todas as letras dele */
export interface DriveItem {
  /** id opaco (d1, d2...): é o que a interface devolve em driveEject */
  id: string
  /** "Kingston (E:)" ou "Disco removível (E:, F:)" */
  label: string
  letters: string[]
  /** tamanho total em bytes; null = o Windows não disse */
  size: number | null
  /** o host está ejetando esta unidade agora */
  busy: boolean
}

/** Resposta do Windows à ejeção: null = pode remover; inUse = algum app ou serviço usa a unidade; failed = qualquer outra recusa */
export type DriveEjectReason = 'inUse' | 'failed' | null

/** O que a linha da unidade mostra no lugar do botão: ejetando, pode remover, em uso, falhou */
export type DriveEjectState = 'ejecting' | 'removable' | 'inUse' | 'failed'

/** Um app usando o microfone ou a câmera; icon = chave 'app:*' (ícone vem por image), null se não achou */
export interface PrivacyUse {
  name: string
  icon: string | null
}

export type PrivacyKind = 'mic' | 'cam'

/** Quanto tempo o resultado da ejeção (Pode remover, Em uso...) fica na linha */
export const DRIVE_RESULT_MS = 5000
/** Sem resposta do host neste tempo, a ejeção conta como falha (o host já desiste sozinho em 45 s) */
export const DRIVE_EJECT_WAIT_MS = 50_000

// ---------- Medidas da seção "Unidades removíveis" (px de CSS) ----------

/** Cabeçalho da seção, cada linha de unidade, o espaço entre as linhas e o respiro antes da grade de ícones */
export const DRIVES_HEADER_H = 22
export const DRIVES_ROW_H = 30
export const DRIVES_GAP = 2
export const DRIVES_AFTER_H = 8

/** Altura da seção com `count` unidades (0 = não aparece, não ocupa nada) */
export function drivesSectionHeight(count: number): number {
  if (!count || count < 0) return 0
  return DRIVES_HEADER_H + count * DRIVES_ROW_H + (count - 1) * DRIVES_GAP + DRIVES_AFTER_H
}

// ---------- Textos ----------

/** "14,9 GB", "512 MB", "" quando o tamanho não veio. Base 1024, como o Explorer */
export function formatDriveSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const digits = unit >= 3 && value < 100 ? 1 : 0 // GB e TB com uma casa; o resto inteiro
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${units[unit]}`
}

/** O que a linha diz depois de pedir para ejetar */
export function driveStateText(state: DriveEjectState): string {
  switch (state) {
    case 'ejecting':
      return 'Ejetando…'
    case 'removable':
      return 'Pode remover'
    case 'inUse':
      return 'Em uso por algum app'
    case 'failed':
      return 'Não deu para ejetar'
  }
}

/** Dica da linha da unidade: "Kingston (E:) · 14,9 GB" */
export function driveTitle(item: DriveItem): string {
  const size = formatDriveSize(item.size)
  return size ? `${item.label} · ${size}` : item.label
}

/** Dica do ícone USB do dock: quantas unidades e o que ele abre */
export function dockUsbTitle(count: number): string {
  return count === 1 ? 'Unidade removível: ejetar com segurança' : `${count} unidades removíveis: ejetar com segurança`
}

/** Dica do chip de privacidade: "Microfone em uso: Discord, Gravador de Voz" (sem nomes, só "Microfone em uso") */
export function privacyTitle(kind: PrivacyKind, uses: readonly PrivacyUse[]): string {
  const base = kind === 'mic' ? 'Microfone em uso' : 'Câmera em uso'
  const names = uses.map((use) => use.name).filter(Boolean)
  return names.length > 0 ? `${base}: ${names.join(', ')}` : base
}

/** Junta o que o host mandou com o que a tela já sabe: unidade que saiu da lista logo depois de "Pode remover" continua na tela só enquanto o resultado dura */
export function withGhosts(items: readonly DriveItem[], ghosts: readonly DriveItem[]): DriveItem[] {
  const ids = new Set(items.map((item) => item.id))
  return [...items, ...ghosts.filter((ghost) => !ids.has(ghost.id))]
}

/** O estado que a linha mostra: o resultado guardado da ejeção ou, sem ele, "ejetando" se o host diz que está; null = o botão Ejetar */
export function driveState(item: DriveItem, results: Readonly<Record<string, DriveEjectState>>): DriveEjectState | null {
  return results[item.id] ?? (item.busy ? 'ejecting' : null)
}

/** Resposta do host (ok e reason) -> o que a linha mostra */
export function ejectResultState(ok: boolean, reason: DriveEjectReason): DriveEjectState {
  if (ok) return 'removable'
  return reason === 'inUse' ? 'inUse' : 'failed'
}
