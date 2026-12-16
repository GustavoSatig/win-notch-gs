// Aba Apps: apps do Menu Iniciar, fixados e janelas abertas (o host lê; a interface busca e mostra)

export interface StartApp {
  id: string
  name: string
  /** chave do ícone (pedido ao host com appIcons) */
  icon: string
}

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

export function searchApps(apps: StartApp[], query: string) {
  const q = normalize(query.trim())
  if (!q) return []
  return apps
    .map((app) => ({ app, s: score(app.name, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.app.name.length - b.app.name.length || a.app.name.localeCompare(b.app.name))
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
