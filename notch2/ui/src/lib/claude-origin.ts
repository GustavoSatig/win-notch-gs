import type { ClaudeSessionOrigin } from './integration'
import type { PermissionRequest, Question } from './claude'

// Origem da sessão do Claude Code (campos origem/entrada gravados pelo hook.js) e espelhos do Claude Desktop.
// Só `import type`: dá para testar este arquivo direto no node.

// Valor de "origem" no arquivo da sessão -> origem da interface
const ORIGINS: Record<string, ClaudeSessionOrigin> = {
  painel: 'panel',
  'terminal-vscode': 'vscodeTerminal',
  terminal: 'terminal',
  sdk: 'sdk',
  desktop: 'desktop',
  outro: 'other',
}

/** Origem a partir dos campos do arquivo (arquivo antigo com origem "outro" e entrada claude-desktop também é o app) */
export function originFromRaw(origem?: string, entrada?: string): ClaudeSessionOrigin {
  if ((entrada ?? '').startsWith('claude-desktop')) return 'desktop'
  return ORIGINS[origem ?? ''] ?? 'unknown'
}

/** Pedido lido da janela do app pelo host (id desk-...), não de um hook */
export const isDesktopAppRequest = (id: string) => id.startsWith('desk-')

// Quanto tempo vale um "Responder no app" para esconder o espelho da mesma pergunta
export const HANDOFF_TTL_MS = 10 * 60_000

/** Perguntas que o Gustavo mandou responder no app (chaves de questionKeys) e quando */
export type HandedOff = { keys: string[]; at: number }

// Opção de texto livre: o app a mostra, o notch não
const OTHER_LABEL = /^(other|outr[oa])\b/

const normalizeLabel = (label: string) => label.replace(/\s+/g, ' ').trim().toLowerCase()

/** Uma chave por pergunta: rótulos (sem espaços sobrando, minúsculos, sem "Other/Outro") ordenados. Pergunta sem opção não gera chave */
export function questionKeys(questions: Pick<Question, 'options'>[] | undefined): string[] {
  const keys: string[] = []
  for (const q of questions ?? []) {
    const labels = q.options.map((o) => normalizeLabel(o.label)).filter((l) => l && !OTHER_LABEL.test(l))
    if (labels.length) keys.push([...labels].sort().join('\u0001'))
  }
  return keys
}

/**
 * Tira o card lido do app (desk-...) quando é espelho de uma pergunta que já aparece por outro caminho:
 * o pedido de um hook de sessão do Claude Desktop aberto agora, ou uma pergunta mandada "Responder no app" há menos de 10 min.
 * Se os rótulos não batem, o card fica (duplica, como antes).
 */
export function hideDesktopMirrors(requests: PermissionRequest[], handedOff: HandedOff[], now: number): PermissionRequest[] {
  const known = new Set<string>()
  for (const r of requests) {
    if (r.origin === 'desktop' && !isDesktopAppRequest(r.id)) for (const k of questionKeys(r.questions)) known.add(k)
  }
  for (const h of handedOff) {
    if (now - h.at < HANDOFF_TTL_MS) for (const k of h.keys) known.add(k)
  }
  if (!known.size) return requests
  return requests.filter((r) => {
    if (!isDesktopAppRequest(r.id)) return true
    const keys = questionKeys(r.questions)
    return !(keys.length > 0 && keys.every((k) => known.has(k)))
  })
}
