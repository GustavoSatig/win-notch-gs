import type { GameConfig, GameHotkey, GameOpenApp, GameSettings } from './device'

// Modo Jogo › "Abrir ao ligar": regras puras da tela (a lista de verdade e a validação ficam no host)

/** Até quantos apps o Modo Jogo abre (igual ao host) */
export const GAME_OPEN_MAX = 6

/** AppID do Counter-Strike 2 no Iniciar */
export const CS2_ID = 'steam://rungameid/730'

/** Nomes (exatos, como no Iniciar) que a tela sugere com um clique, na ordem */
export const GAME_OPEN_SUGGESTED = ['Steam', 'FACEIT', 'Counter-Strike 2'] as const

/** O mínimo que a tela precisa de um app do Iniciar */
interface AppRef {
  id: string
  name: string
}

/** Config do Modo Jogo como a tela usa: os campos de "Abrir ao ligar" sempre existem (host antigo e Linux não mandam) */
export type GameConfigState = Omit<GameConfig, 'openApps' | 'openBlocked' | 'canOpenApps' | 'hotkey'> & {
  openApps: GameOpenApp[]
  openBlocked: string[]
  canOpenApps: boolean
  /** atalho Ctrl+Alt+J; ausente = o host não tem o atalho (a linha do ajuste não aparece e a tela não manda o campo) */
  hotkey?: GameHotkey
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// O PowerShell 5.1 solta a lista de 1 item como o próprio item: aceita os dois jeitos
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : isObj(v) || typeof v === 'string' ? [v] : [])

// Nome para mostrar quando o host não manda: a folha do AppID sem ".exe"
const fallbackName = (id: string) => id.split('\\').pop()!.replace(/\.exe$/i, '') || id

/**
 * Campos de "Abrir ao ligar" sem surpresa: ausentes viram vazio/falso, itens tortos saem, sem repetir id, até 6.
 * `canOpenApps` só vale com `true` de verdade (texto "false" ou `{}` não conta).
 */
export function normalizeGameConfig(raw: GameConfig): GameConfigState {
  const seen = new Set<string>()
  const openApps: GameOpenApp[] = []
  for (const item of asList(raw.openApps)) {
    if (!isObj(item)) continue
    const id = item.id
    if (typeof id !== 'string' || !id || id.length > 300 || seen.has(id)) continue
    seen.add(id)
    const name = typeof item.name === 'string' && item.name.trim() ? item.name : fallbackName(id)
    openApps.push({ id, name, missing: item.missing === true })
    if (openApps.length >= GAME_OPEN_MAX) break
  }
  const openBlocked = asList(raw.openBlocked).filter((s): s is string => typeof s === 'string' && s !== '')
  const { hotkey: rawHotkey, ...rest } = raw
  const state: GameConfigState = { ...rest, openApps, openBlocked, canOpenApps: raw.canOpenApps === true }
  // Atalho: só vale um objeto com `on` booleano (o PowerShell 5.1 escreve {} no lugar de null); qualquer outra coisa = o host não tem o atalho
  const hotkey: unknown = rawHotkey
  if (isObj(hotkey) && typeof hotkey.on === 'boolean') state.hotkey = { on: hotkey.on, taken: hotkey.taken === true }
  // Cartão "Vai jogar?": só vale um booleano de verdade (o PowerShell 5.1 escreve {} no lugar de null); qualquer outra coisa = o host não tem o cartão
  const askFaceit: unknown = raw.askFaceit
  if (typeof askFaceit === 'boolean') state.askFaceit = askFaceit
  else delete state.askFaceit
  return state
}

/**
 * O que um salvamento manda ao host e como a tela se atualiza na hora. "Abrir ao ligar" só vai com o script do Modo Jogo (canOpenApps);
 * o atalho Ctrl+Alt+J só vai (e só muda na tela) se o host mandou `hotkey` no gameConfig: sem ele o host mantém o salvo.
 */
export function gameSavePlan(current: GameConfigState | null, next: GameSettings, open?: GameOpenApp[]): { message: GameSettings; apply: (c: GameConfigState) => GameConfigState } {
  const list = open ?? current?.openApps ?? []
  const { hotkey, askFaceit, ...fields } = next
  const hotkeyOn = current?.hotkey && typeof hotkey === 'boolean' ? hotkey : undefined
  const askOn = typeof current?.askFaceit === 'boolean' && typeof askFaceit === 'boolean' ? askFaceit : undefined
  const body: GameSettings = {
    ...fields,
    ...(hotkeyOn === undefined ? {} : { hotkey: hotkeyOn }),
    ...(askOn === undefined ? {} : { askFaceit: askOn }),
  }
  const message: GameSettings = current?.canOpenApps ? { ...body, openApps: list.map((a) => a.id) } : body
  const apply = (c: GameConfigState): GameConfigState => ({
    ...c,
    ...fields,
    openApps: list,
    ...(c.hotkey && hotkeyOn !== undefined ? { hotkey: { ...c.hotkey, on: hotkeyOn } } : {}),
    ...(typeof c.askFaceit === 'boolean' && askOn !== undefined ? { askFaceit: askOn } : {}),
  })
  return { message, apply }
}

/** A linha do ajuste "Ligar com Ctrl+Alt+J" (Controle › Modo Jogo): o texto e o aviso de conflito (âmbar) */
export const GAME_HOTKEY_LABEL = 'Ligar com Ctrl+Alt+J'
export const GAME_HOTKEY_DETAIL = 'Aperte duas vezes para confirmar'
export const GAME_HOTKEY_TAKEN = 'Outro programa já usa Ctrl+Alt+J'
export function gameHotkeyDetail(hotkey: GameHotkey): { text: string; warn: boolean } {
  // Só o ajuste ligado pode estar em conflito: desligado, a tecla nem é pedida ao Windows
  return hotkey.on && hotkey.taken ? { text: GAME_HOTKEY_TAKEN, warn: true } : { text: GAME_HOTKEY_DETAIL, warn: false }
}

/** A linha do ajuste "Perguntar ao abrir a FACEIT" (Controle › Modo Jogo); o texto longo vai na dica da linha compacta */
export const GAME_ASK_LABEL = 'Perguntar ao abrir a FACEIT'
export const GAME_ASK_DETAIL = 'Mostra "Vai jogar?" quando a FACEIT vem para a frente'

/** É o Counter-Strike 2 (abrir por aqui joga sem o anti-cheat da FACEIT) */
export const isCs2 = (id: string) => id.toLowerCase() === CS2_ID

/** Sugestões de um clique: Steam, FACEIT e CS2 que existem no Iniciar e ainda não foram escolhidos nem são anti-cheat */
export function gameOpenSuggestions<T extends AppRef>(startApps: readonly T[], chosen: readonly string[], blocked: readonly string[]): T[] {
  const skip = new Set([...chosen, ...blocked])
  const out: T[] = []
  for (const name of GAME_OPEN_SUGGESTED) {
    const same = startApps.filter((a) => a.name === name)
    if (same.length === 0 || same.some((a) => skip.has(a.id))) continue
    out.push(same[0])
  }
  return out
}

/** Apps que a escolha oferece: sem os já escolhidos e sem anti-cheat, sem repetir, de A a Z */
export function pickableApps<T extends AppRef>(startApps: readonly T[], chosen: readonly string[], blocked: readonly string[]): T[] {
  const skip = new Set([...chosen, ...blocked])
  const seen = new Set<string>()
  const out: T[] = []
  for (const a of startApps) {
    if (skip.has(a.id) || seen.has(a.id)) continue
    seen.add(a.id)
    out.push(a)
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
}
