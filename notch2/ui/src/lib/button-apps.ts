// Central › App de cada botão: regras puras (sem React) da escolha do app que Captura, Tarefas e Config. abrem.
// O host guarda a escolha em `config.json` › `notch` › `botoes` e a manda em `notchConfig` como `buttonApps` (contrato em docs/planos/central-configuravel.md §4)
import type { Capabilities } from './capabilities'

/** Botões que podem abrir outro app (Bloquear, Avell e o resto ficam como são) */
export type ButtonTarget = 'settings' | 'taskmgr' | 'snip'

export const BUTTON_TARGETS: readonly ButtonTarget[] = ['settings', 'taskmgr', 'snip']

/** App escolhido: `app` = id da lista do sistema (Menu Iniciar no Windows, `.desktop` no Linux); `known` = programa da lista fixa do Linux (ex.: flameshot) */
export interface ButtonApp {
  kind: 'app' | 'known'
  id: string
  name: string
}

export type ButtonApps = Partial<Record<ButtonTarget, ButtonApp>>

/** Programa conhecido que o host Linux achou no PATH (`launchOptions`) */
export interface LaunchOption {
  id: string
  name: string
}

export type LaunchOptions = Partial<Record<ButtonTarget, LaunchOption[]>>

export const BUTTON_ID_MAX = 300
export const BUTTON_NAME_MAX = 80
/** Quanto tempo o aviso "app não achado" fica no título do grupo */
export const LAUNCH_NOTICE_MS = 5000

const isTarget = (v: unknown): v is ButtonTarget => typeof v === 'string' && (BUTTON_TARGETS as readonly string[]).includes(v)
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/

/** Id válido: texto de 1 a 300 caracteres, sem caractere de controle (o mesmo critério do host) */
function cleanId(v: unknown): string | null {
  return typeof v === 'string' && v.length >= 1 && v.length <= BUTTON_ID_MAX && !CONTROL.test(v) ? v : null
}

/** Nome válido: texto de 1 a 80 caracteres depois de aparado, sem caractere de controle */
function cleanName(v: unknown): string | null {
  if (typeof v !== 'string' || CONTROL.test(v)) return null
  const name = v.trim()
  return name.length >= 1 && name.length <= BUTTON_NAME_MAX ? name : null
}

/** O que veio do host -> escolhas válidas: só alvo conhecido, `kind` app ou known, id e nome limpos; o resto sai */
export function normalizeButtonApps(raw: unknown): ButtonApps {
  const out: ButtonApps = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const target of BUTTON_TARGETS) {
    const entry = (raw as Record<string, unknown>)[target]
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue
    const { kind, id, name } = entry as Record<string, unknown>
    const okId = cleanId(id)
    const okName = cleanName(name)
    if ((kind === 'app' || kind === 'known') && okId && okName) out[target] = { kind, id: okId, name: okName }
  }
  return out
}

/** Troca (ou tira, com null) a escolha de um botão; devolve um mapa novo */
export function setButtonApp(map: ButtonApps, target: ButtonTarget, app: ButtonApp | null): ButtonApps {
  const next: ButtonApps = { ...map }
  if (app) next[target] = app
  else delete next[target]
  return next
}

/** Programas conhecidos como o host Linux manda: só alvo conhecido e itens com id e nome limpos (até 8 por alvo) */
export function normalizeLaunchOptions(raw: unknown): LaunchOptions {
  const out: LaunchOptions = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const target of BUTTON_TARGETS) {
    const list = (raw as Record<string, unknown>)[target]
    if (!Array.isArray(list)) continue
    const items: LaunchOption[] = []
    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) continue
      const id = cleanId((entry as Record<string, unknown>).id)
      const name = cleanName((entry as Record<string, unknown>).name)
      if (id && name && !items.some((i) => i.id === id)) items.push({ id, name })
      if (items.length >= 8) break
    }
    if (items.length) out[target] = items
  }
  return out
}

/** Nome curto do botão nos textos */
export const BUTTON_LABEL: Record<ButtonTarget, string> = { settings: 'Config.', taskmgr: 'Tarefas', snip: 'Captura' }

/** Dica do botão sem escolha (a de sempre) */
const BASE_TITLE: Record<ButtonTarget, string> = { settings: 'Configurações', taskmgr: 'Gerenciador de Tarefas', snip: 'Captura de tela' }

/** O que o botão abre quando nada foi escolhido: no Windows o app do sistema; no Linux o 1º que existir */
export function defaultAppName(target: ButtonTarget, platform: Capabilities['platform']): string {
  if (platform !== 'windows') return 'Automático (o 1º que existir)'
  return target === 'snip' ? 'Captura de Tela' : target === 'taskmgr' ? 'Gerenciador de Tarefas' : 'Configurações'
}

/** Dica do botão: "Captura de tela" ou, com app escolhido, "Captura de tela · ShareX" */
export function buttonTitle(target: ButtonTarget, app: ButtonApp | null | undefined): string {
  return app ? `${BASE_TITLE[target]} · ${app.name}` : BASE_TITLE[target]
}

/** Resposta do host quando o app escolhido não abriu (`launchResult`) */
export interface LaunchResultMessage {
  target?: unknown
  ok?: unknown
  reason?: unknown
  app?: unknown
  fallback?: unknown
}

/** Aviso curto para o título do grupo, ou null se não há o que avisar. Ex.: "ShareX não foi achado · abri o padrão" */
export function launchNotice(msg: LaunchResultMessage): string | null {
  if (msg.ok !== false || !isTarget(msg.target)) return null
  const app = cleanName(msg.app) ?? 'O app escolhido'
  const what = msg.reason === 'missing' ? 'não foi achado' : 'não abriu'
  return msg.fallback === true ? `${app} ${what} · abri o padrão` : `${app} ${what}`
}

/** O alvo do `launch` é um dos três botões que aceitam escolha de app? */
export const isButtonTarget = isTarget

/** Monta a escolha a partir de um item da lista (app do sistema ou programa conhecido); null se o id ou o nome não valem para o host */
export function toButtonApp(kind: ButtonApp['kind'], id: string, name: string): ButtonApp | null {
  const okId = cleanId(id)
  const okName = cleanName(name.length > BUTTON_NAME_MAX ? name.slice(0, BUTTON_NAME_MAX) : name)
  return okId && okName ? { kind, id: okId, name: okName } : null
}
