import type { DockApp } from './dock'

// Abas do navegador (Opera GX) ao lado da prévia do dock: validação do que o host mandou e agrupamento por janela.
// Sem import de bridge: tudo aqui é puro (o pedido e a resposta ficam em hooks/use-dock-tabs.ts).

/** Uma aba: `id` opaco (só vale para dockTabOpen, junto com a chave do app, enquanto o host guarda a última lista) */
export interface DockTab {
  id: string
  title: string
  active: boolean
}

/** As abas de uma janela do navegador; `id` = o id da janela no dock; `more` = abas que o host cortou desta janela */
export interface DockTabsWindow {
  id: string
  tabs: DockTab[]
  more: number
}

/** Limites do contrato: 4 janelas, 60 abas no total, id de até 64 caracteres, título de até 200 */
export const DOCK_TABS_WINDOWS_MAX = 4
export const DOCK_TABS_MAX = 60
const ID_MAX = 64
const TITLE_MAX = 200
const MORE_MAX = 9999
/** Aba sem título (o host manda vazio) */
export const DOCK_TAB_UNTITLED = 'Sem título'

const NONE: DockTabsWindow[] = []

/**
 * O que o host mandou em `dockTabsList.windows` → janelas seguras para a tela: até 4 janelas e 60 abas no total (o resto é descartado),
 * `id` de janela e de aba em texto não vazio de até 64 caracteres e sem repetir, título em texto (sem caracteres de controle, até 200; vazio vira "Sem título"),
 * `active` só se for `true`, `more` inteiro de 0 a 9999 (outra coisa = 0), só os campos do contrato. Janela sem aba válida fica de fora. Lixo vira lista vazia
 */
export function parseDockTabs(value: unknown): DockTabsWindow[] {
  if (!Array.isArray(value)) return NONE
  const windows: DockTabsWindow[] = []
  const seenWindows = new Set<string>()
  const seenTabs = new Set<string>()
  let total = 0
  for (const raw of value) {
    if (windows.length >= DOCK_TABS_WINDOWS_MAX || total >= DOCK_TABS_MAX) break
    if (typeof raw !== 'object' || raw === null) continue
    const { id, tabs, more } = raw as Record<string, unknown>
    if (typeof id !== 'string' || !id || id.length > ID_MAX || seenWindows.has(id) || !Array.isArray(tabs)) continue
    const list: DockTab[] = []
    for (const rawTab of tabs) {
      if (total + list.length >= DOCK_TABS_MAX) break
      if (typeof rawTab !== 'object' || rawTab === null) continue
      const { id: tabId, title, active } = rawTab as Record<string, unknown>
      if (typeof tabId !== 'string' || !tabId || tabId.length > ID_MAX || seenTabs.has(tabId) || typeof title !== 'string') continue
      // eslint-disable-next-line no-control-regex -- o título da aba pode trazer caracteres de controle: nenhum chega à tela
      const clean = title.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, TITLE_MAX)
      seenTabs.add(tabId)
      list.push({ id: tabId, title: clean || DOCK_TAB_UNTITLED, active: active === true })
    }
    if (!list.length) continue
    seenWindows.add(id)
    total += list.length
    windows.push({ id, tabs: list, more: typeof more === 'number' && Number.isInteger(more) && more > 0 ? Math.min(more, MORE_MAX) : 0 })
  }
  return windows.length ? windows : NONE
}

/** As janelas da lista que ainda são janelas do app, na ordem de `app.windows` (a ordem da prévia); janela que já fechou fica de fora */
export function tabsForApp(app: DockApp, windows: DockTabsWindow[]): DockTabsWindow[] {
  const byId = new Map(windows.map((w) => [w.id, w]))
  return app.windows.flatMap((w) => byId.get(w.id) ?? [])
}

/** Rótulo do grupo quando há mais de uma janela: "Janela 2 · 5 abas" ("1 aba" no singular; `more` entra na conta) */
export function dockTabsGroupLabel(index: number, window: DockTabsWindow): string {
  const count = window.tabs.length + window.more
  return `Janela ${index + 1} · ${count} ${count === 1 ? 'aba' : 'abas'}`
}
