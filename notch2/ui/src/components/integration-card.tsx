import { useEffect, useState, type ReactNode } from 'react'
import { Check, ClipboardCopy, RefreshCw, TerminalSquare, X } from 'lucide-react'
import { useNow } from '../hooks/use-now'
import type { IntegrationApi } from '../hooks/use-integration'
import {
  describeHooks,
  describeStatusLine,
  fixTarget,
  formatAgoShort,
  ORIGIN_LABEL,
  TONE_COLOR,
  type ClaudeHealth,
  type ClaudeFixResult,
  type Row,
} from '../lib/integration'

const CONFIRM_MS = 4000 // o botão de confirmar volta ao normal depois disso
const STALE_READING_MS = 2 * 60 * 60_000 // mesma idade em que o chip de uso esmaece

// Botão em dois passos: o primeiro clique pede confirmação por 4 s, o segundo faz
function useConfirm() {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [armed])
  return { armed, arm: () => setArmed(true), disarm: () => setArmed(false) }
}

function StatusRow({ label, row, setting, action }: { label: string; row: Row; setting?: 'claude.hooks' | 'claude.statusLine'; /** botão à direita da linha (ex.: Instalar/Remover) */ action?: ReactNode }) {
  return (
    <div data-setting={setting} title={row.detail} className="flex h-[19px] items-center gap-2 px-1.5">
      <span className="size-2 shrink-0 rounded-full" style={{ background: TONE_COLOR[row.tone] }} />
      <span className="w-[88px] shrink-0 truncate text-[11.5px] text-white/55">{label}</span>
      <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-white/90">{row.text}</span>
      {action}
    </div>
  )
}

function timeRow(at: number | null, now: number, goodMs: number, empty: string): Row {
  if (at === null) return { tone: 'idle', text: empty }
  const age = Math.max(0, now - at)
  return { tone: age <= goodMs ? 'good' : 'idle', text: formatAgoShort(age) }
}

// Resultado do último Corrigir (só os alvos dos instaladores)
function FixNote({ result }: { result: ClaudeFixResult | null }) {
  if (!result || result.target === 'vscodeCopy' || result.target === 'vscodeEnable') return null
  const detail = result.output
  const first = detail.split('\n').find((line) => line.trim()) ?? ''
  return (
    <p className={`px-1.5 text-[10.5px] leading-snug ${result.ok ? 'text-emerald-300/80' : 'text-red-300/90'}`} title={detail}>
      {result.ok ? 'Pronto. O settings.json do Claude Code foi atualizado (com backup).' : `Não deu certo: ${first.slice(0, 110)}`}
    </p>
  )
}

// Ajustes › Claude › Integração: o que está instalado, de onde vem cada sessão e o botão Corrigir
export function IntegrationCard({
  api,
  tabs,
  statusLineAction,
}: {
  api: IntegrationApi
  /** abas da página Claude: ocupam o lugar do título para não gastar altura */
  tabs?: ReactNode
  /** botão Instalar/Remover da linha "Status line" */
  statusLineAction?: ReactNode
}) {
  const { health, fixResult, actions } = api
  const now = useNow(30_000, true)
  const confirm = useConfirm()
  const target = health ? fixTarget(health) : null

  const fix = () => {
    if (!target) return
    if (!confirm.armed) {
      confirm.arm()
      return
    }
    confirm.disarm()
    actions.fix(target)
  }

  return (
    <section data-setting="claude.integration" className="card flex min-h-0 min-w-0 flex-col gap-1 py-2.5">
      <div className="flex items-center gap-1 px-1.5">
        {tabs ?? <p className="text-[11.5px] font-semibold text-white/60">Integração</p>}
        <span className="flex-1" />
        {target && !confirm.armed && (
          <button
            type="button"
            onClick={fix}
            title="Instala ou refaz o que falta no settings.json do Claude Code (com backup)"
            className="h-6 rounded-full bg-emerald-400/20 px-3 text-[11.5px] font-semibold text-emerald-200 transition hover:bg-emerald-400/30 active:scale-95"
          >
            Corrigir
          </button>
        )}
        <button
          type="button"
          title="Conferir de novo"
          aria-label="Conferir de novo"
          onClick={actions.refresh}
          className="grid size-6 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white/85 active:scale-90"
        >
          <RefreshCw size={12} />
        </button>
      </div>

      {!health && <p className="px-1.5 text-[11.5px] text-white/40">Verificando…</p>}
      {health && (
        <>
          {!health.node.found && <StatusRow label="Node.js" row={{ tone: 'bad', text: 'não encontrado', detail: 'Sem o Node.js o notch não consegue instalar nem conferir a integração.' }} />}
          <StatusRow label="Hooks" row={describeHooks(health)} setting="claude.hooks" />
          <StatusRow label="Status line" row={describeStatusLine(health)} setting="claude.statusLine" action={statusLineAction} />
          <StatusRow label="Atividade" row={timeRow(health.lastHookAt, now, 30 * 60_000, 'nenhuma ainda')} />
          <StatusRow label="Leitura de uso" row={timeRow(health.lastStatusLineAt, now, STALE_READING_MS, 'nenhuma ainda')} />

          {target && confirm.armed && (
            <button
              type="button"
              onClick={fix}
              className="mx-1.5 mt-0.5 min-h-6.5 rounded-full bg-amber-400/25 px-3 py-[3px] text-[11.5px] leading-tight font-semibold text-amber-100 transition hover:bg-amber-400/35 active:scale-[0.98]"
            >
              Confirmar: muda o ~/.claude/settings.json (faz backup)
            </button>
          )}
          <FixNote result={fixResult} />

          <SessionList health={health} />
        </>
      )}
    </section>
  )
}

function SessionList({ health }: { health: ClaudeHealth }) {
  return (
    <>
      <p className="mt-1 px-1.5 text-[11px] font-semibold text-white/50" title="A origem é um palpite: vem de uma variável do Claude Code que não é documentada">
        Sessões abertas (origem provável)
      </p>
      <div className="notch-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1.5">
        {health.sessions.length === 0 && <p className="text-[11px] text-white/40">Nenhuma sessão do Claude Code aberta.</p>}
        {health.sessions.map((s) => (
          <div key={s.id} className="flex h-[19px] items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/85" title={s.project}>
              {s.project || 'sem pasta'}
            </span>
            <span className="shrink-0 rounded-full bg-white/[0.07] px-1.5 py-px text-[10.5px] text-white/65">{ORIGIN_LABEL[s.origin]}</span>
            <span title={s.statusLine ? 'A status line rodou nesta sessão' : 'A status line não rodou nesta sessão'} className="shrink-0">
              {s.statusLine ? <Check size={13} className="text-emerald-400" /> : <X size={13} className="text-white/30" />}
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

const TERMINAL_TEXT =
  'No painel do VS Code a status line não roda, então o % do limite só chega de sessões no terminal. Ligue “Claude Code: Use Terminal” no VS Code (Ctrl+, e busque “use terminal”) ou rode claude no terminal integrado (Ctrl+`). Ligar troca o painel gráfico pelo terminal.'

// Bloco "Status line no painel": explica o caminho do terminal e oferece copiar o ajuste ou ligar pelo notch
export function VscodeTerminalBlock({ api }: { api: IntegrationApi }) {
  const { health, fixResult, actions } = api
  const confirm = useConfirm()
  const state = health?.vscodeTerminal ?? null
  const result = fixResult && (fixResult.target === 'vscodeCopy' || fixResult.target === 'vscodeEnable') ? fixResult : null

  const enable = () => {
    if (!confirm.armed) {
      confirm.arm()
      return
    }
    confirm.disarm()
    actions.vscodeTerminal('enable')
  }

  let body: string = TERMINAL_TEXT
  if (state === 'on') body = 'O Claude Code abre no terminal do VS Code, onde a status line roda. Se o painel gráfico ainda aparece, recarregue a janela (Ctrl+Shift+P, “Reload Window”).'
  else if (state === 'noVscode') body = 'O VS Code não foi encontrado nesta máquina.'
  else if (state === 'unknown') body = `${TERMINAL_TEXT} O settings.json do VS Code não pôde ser lido (tem comentários?), então copie o ajuste e cole você mesmo.`

  const canCopy = state === 'off' || state === 'unknown'
  const canEnable = state === 'off'
  const buttonCls = 'inline-flex h-6.5 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-semibold transition active:scale-95'

  return (
    <div data-setting="claude.terminal" className="flex flex-col gap-1 px-1.5">
      <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-white/60">
        <TerminalSquare size={13} />
        {state === 'on' ? 'Terminal do VS Code ligado' : 'Status line no painel do VS Code'}
      </p>
      {!confirm.armed && <p className="text-[10.5px] leading-snug text-white/50">{body}</p>}
      {(canCopy || canEnable) && (
        <div className="flex flex-wrap gap-1.5">
          {canCopy && (
            <button type="button" onClick={() => actions.vscodeTerminal('copy')} className={`${buttonCls} bg-white/[0.08] text-white/75 hover:bg-white/[0.14]`}>
              <ClipboardCopy size={12} />
              Copiar ajuste
            </button>
          )}
          {canEnable && (
            <button
              type="button"
              onClick={enable}
              className={`${buttonCls} ${confirm.armed ? 'h-auto min-h-6.5 py-[3px] leading-tight bg-amber-400/25 text-amber-100 hover:bg-amber-400/35' : 'bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/30'}`}
            >
              {confirm.armed ? 'Confirmar: muda o settings.json do VS Code (faz backup)' : 'Ligar para mim'}
            </button>
          )}
        </div>
      )}
      {result && (
        <p className={`text-[10.5px] leading-snug ${result.ok ? 'text-emerald-300/80' : 'text-red-300/90'}`}>
          {result.target === 'vscodeCopy' && result.ok ? 'Copiado: cole no settings.json do VS Code.' : result.output}
        </p>
      )}
    </div>
  )
}
