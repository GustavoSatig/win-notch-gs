// Selos de não lidos no dock: o número vem do título da janela, sem host e sem mensagem nova.
// Só funções puras (testadas em tools/testes/dock-badge.test.mjs).
import type { DockApp } from './dock'

/** Regra 1: "(3) Discord", "(12+) WhatsApp" (Discord, WhatsApp Web, YouTube, Teams) */
const LEADING = /^\((\d{1,4})\+?\)\s+/
/** Regra 2: "Caixa de entrada (5) - a@b - Gmail", "Inbox (1)" (Gmail, Outlook web) */
const INBOX = /\b(?:Caixa de entrada|Inbox) \((\d{1,5})\)/

/** Número de não lidos que o título anuncia; zero e títulos fora das duas regras dão null.
 *  Falso positivo aceito: "(1) foto.png" conta 1 (a regra 1 não sabe se é arquivo); "foto (2).png" e "Sem título (1)" ficam sem selo */
export function titleCount(title: string): number | null {
  const m = LEADING.exec(title) ?? INBOX.exec(title)
  const n = m ? Number(m[1]) : 0
  return n > 0 ? n : null
}

/** Selo de um app: o número que as janelas anunciam no título (soma) ou, sem ele, as notificações pendentes do app (`toastCount`,
 *  vindo do host). Nunca as duas somadas: o mesmo aviso costuma estar nos dois (null = nenhum número) e se alguma janela está piscando */
export function appBadge(app: DockApp, toastCount = 0): { count: number | null; flashing: boolean } {
  let total = 0
  for (const w of app.windows) total += titleCount(w.title) ?? 0
  if (total <= 0 && Number.isFinite(toastCount) && toastCount > 0) total = Math.floor(toastCount)
  return { count: total > 0 ? total : null, flashing: app.windows.some((w) => w.flashing) }
}

/** Mensagem `dockBadges` do host → contagem por chave de app. Só números inteiros acima de zero entram; null = mensagem mal formada
 *  (`counts` que não é um objeto), que a interface ignora */
export function parseBadgeCounts(counts: unknown): ReadonlyMap<string, number> | null {
  if (typeof counts !== 'object' || counts === null || Array.isArray(counts)) return null
  const out = new Map<string, number>()
  for (const [key, value] of Object.entries(counts)) {
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) out.set(key, value)
  }
  return out
}

/** Texto do selo: o número até 99, depois "99+" */
export const badgeLabel = (count: number): string => (count > 99 ? '99+' : String(count))
