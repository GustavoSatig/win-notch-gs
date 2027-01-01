// Aba Apps: apps do Menu Iniciar, fixados e janelas abertas (o host lê; a interface busca e mostra)
import { NO_USAGE, compareUsage, type LaunchUsage } from './launch-history'

export interface StartApp {
  id: string
  name: string
  /** chave do ícone (pedido ao host com appIcons) */
  icon: string
  /** apareceu no Menu Iniciar há menos de 7 dias e não foi aberto pelo notch (só na lista de apps; ausente = não, como no Linux) */
  isNew?: boolean
}

/** Conta do Windows para a foto da aba Apps: `picture` é a chave da imagem ('app:user', chega por `image`) ou null */
export interface AppUser {
  name: string
  picture: 'app:user' | null
}

/** Que linhas o menu do botão direito de um app pode mostrar (resposta ao appInfo) */
export interface AppInfo {
  id: string
  admin: boolean
  folder: boolean
  uninstall: boolean
}

/** Ações do menu do app que o host executa; `uninstall` só abre a tela do Windows */
export type AppAction = 'admin' | 'folder' | 'uninstall'

export interface PinnedApp extends StartApp {
  /** não está mais no Menu Iniciar (desinstalado) */
  missing: boolean
}

export interface OpenWindow {
  id: string
  title: string
  app: string
  icon: string | null
}

export const MAX_RESULTS = 30

// Sem acento e minúsculo: "Configurações" acha com "configuracoes"
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

// Pontua o nome: começa com a busca > alguma palavra começa > iniciais ("vsc" -> Visual Studio Code) > contém
export function score(name: string, query: string) {
  const n = normalize(name)
  if (n.startsWith(query)) return 4
  const words = n.split(/[\s\-_.()]+/).filter(Boolean)
  if (words.some((w) => w.startsWith(query))) return 3
  if (query.length >= 2 && words.map((w) => w[0]).join('').startsWith(query)) return 2
  if (n.includes(query)) return 1
  return 0
}

// usage (histórico de aberturas): só desempata dentro da MESMA nota de texto, antes do tamanho do nome; nunca põe na frente quem casa pior
export function searchApps(apps: StartApp[], query: string, usage: LaunchUsage = NO_USAGE) {
  const q = normalize(query.trim())
  if (!q) return []
  return apps
    .map((app) => ({ app, s: score(app.name, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || compareUsage(a.app.id, b.app.id, usage) || a.app.name.length - b.app.name.length || a.app.name.localeCompare(b.app.name))
    .slice(0, MAX_RESULTS)
    .map((x) => x.app)
}

/** O que o corpo da aba Apps mostra: resultados da busca; no Modo Notch, fixados e janelas; no Dock, só a Bandeja (ou a dica, sem ela) */
export type AppsBody = 'results' | 'notch' | 'dockTray' | 'dockHint'

export function appsBody({ docked, searching, canTray }: { docked: boolean; searching: boolean; canTray: boolean }): AppsBody {
  if (searching) return 'results'
  if (!docked) return 'notch'
  return canTray ? 'dockTray' : 'dockHint'
}
