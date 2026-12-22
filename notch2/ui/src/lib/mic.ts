// Mudo do microfone: atalho, aviso e chip "Mudo". Funções puras (só import type): rodam também no node --test (tools/testes/microfone.test.mjs).
// O host (mic.ps1) é quem muda o mudo do sistema; aqui só o texto, a regra do chip e o ajuste do atalho.

/** Atalho global do mudo: off = nenhum */
export type MicHotkey = 'off' | 'ctrlAltM' | 'pause'

/** Ajustes › Teclado › Mudo do microfone (config.json › notch › microfone › atalho) */
export interface MicSettings {
  hotkey: MicHotkey
}

export const DEFAULT_MIC: MicSettings = { hotkey: 'ctrlAltM' }

/** As opções da linha dos Ajustes, na ordem em que aparecem */
export const MIC_HOTKEY_OPTIONS: { id: MicHotkey; label: string }[] = [
  { id: 'ctrlAltM', label: 'Ctrl+Alt+M' },
  { id: 'pause', label: 'Pause' },
  { id: 'off', label: 'Nenhum' },
]

/** Valor fora da lista (host antigo, config à mão) vira o padrão */
export function normalizeMic(raw: { hotkey?: unknown } | null | undefined): MicSettings {
  const hotkey = raw?.hotkey
  return { hotkey: hotkey === 'off' || hotkey === 'ctrlAltM' || hotkey === 'pause' ? hotkey : DEFAULT_MIC.hotkey }
}

/** Quem mudou o mudo: o atalho, o comando do launcher (ou o chip), ou o sistema (outro programa, a tela Som). Só os dois primeiros mostram o aviso */
export type MicSource = 'key' | 'command' | 'system'

/** Estado do atalho que o host mandou: off (sem atalho) | on | paused (ver reason) | conflict (outro programa já usa a combinação) */
export type MicKeyState = 'off' | 'on' | 'paused' | 'conflict'
export type MicKeyReason = 'game' | 'fullscreen' | 'anticheat' | 'noUi'

/** O aviso do cartão: o estado de verdade depois da troca (null = o Windows não tem microfone) */
export function micNoticeText(muted: boolean | null): string {
  if (muted === null) return 'Sem microfone'
  return muted ? 'Microfone mudo' : 'Microfone ligado'
}

/** O chip vermelho "Mudo" aparece quando algum app usa o microfone e o sistema está com ele mudo */
export function showMicChip(input: { inUse: boolean; muted: boolean | null }): boolean {
  return input.inUse && input.muted === true
}

/** Comando do launcher: o rótulo e a dica seguem o estado */
export function micCommandLabel(muted: boolean): string {
  return muted ? 'Ligar o microfone' : 'Silenciar o microfone'
}
export function micCommandHint(muted: boolean): string {
  return muted ? 'Tira o mudo do microfone do sistema' : 'Deixa o microfone do sistema mudo'
}

const PAUSE_REASON: Record<MicKeyReason, string> = {
  game: 'Modo Jogo',
  fullscreen: 'tela cheia',
  anticheat: 'anti-cheat aberto',
  noUi: 'notch carregando',
}

/** Estado do atalho em palavras para a linha dos Ajustes */
export function micKeyStatus(hotkey: MicHotkey, state: MicKeyState, reason: MicKeyReason | null): { text: string; tone: 'ok' | 'warn' | 'bad' | 'off' } {
  if (hotkey === 'off') return { text: 'Sem atalho: use o comando "Silenciar o microfone" da busca', tone: 'off' }
  if (state === 'conflict') return { text: 'Outro programa já usa este atalho. Escolha outro.', tone: 'bad' }
  if (state === 'paused') return { text: 'Pausado: ' + PAUSE_REASON[reason ?? 'noUi'], tone: 'warn' }
  if (state === 'on') return { text: 'Ativo', tone: 'ok' }
  return { text: 'Ligando…', tone: 'off' }
}
