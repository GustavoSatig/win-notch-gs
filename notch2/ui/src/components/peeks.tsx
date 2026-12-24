import { useLayoutEffect, useRef } from 'react'
import { AppWindow, ClipboardCopy, Eye, Gamepad2, ShieldAlert, SquareTerminal, Timer } from 'lucide-react'
import { AccessoryIcon } from './accessories'
import { KIND_LABEL, type Accessory } from '../lib/accessories'
import { Mascot } from './mascot'
import type { QueueItem } from '../lib/queue'
import type { GameSummary } from '../lib/settings'
import { AskText } from './ask-text'
import { AlwaysRow } from './always-row'
import { PermissionActions, type PermissionDecision } from './permission-actions'
import { PlanReview } from './plan-review'
import { QuestionForm } from './question-form'
import type { ClaudeSession, PermissionRequest, QuestionAnswers } from '../lib/claude'
import { canQuestionKeys } from '../lib/ask-keys'
import { alwaysText, canAlways, canWriteAsk, dangerText, isDangerous } from '../lib/ask'
import { agentPrefix } from '../lib/agents'
import { discreetLabel } from '../lib/in-call'
import { VPN_NOTICE_TITLE, vpnNoticeDetail, type VpnNotice } from '../lib/vpn'

// Avisos que o notch mostra sozinho, sem abrir o painel

const PEEK_PADDING_Y = 26 // pt-3 + pb-3.5 do aviso de pergunta

// Pedido de permissão: fica até você responder (aqui, no painel ou no terminal)
// discreet (em chamada): só o projeto e a ferramenta, sem o comando nem o caminho; clicar no aviso abre o painel com tudo. Perigoso: só "Ver" e "Negar"
// reason: o lápis do Negar abre o campo "Diga o motivo" embaixo (o cartão cresce de 62 para 112 px); só com o hook que aceita texto
// always: "Sempre" abre a linha "Nesta sessão, não perguntar mais: ..." (mesma altura do motivo); só com regras aprovadas pelo hook e nunca em perigo
// perigoso (request.danger): cartão vermelho de 114 px com o comando em até 3 linhas; Permitir só segurando (HoldButton)
interface PermissionPeekProps {
  request: PermissionRequest
  onDecide: (d: PermissionDecision, message?: string) => void
  /** "Sempre" confirmado: permite e não pergunta mais nesta sessão */
  onAlways?: () => void
  onOpen: () => void
  discreet?: boolean
  reasonOpen?: boolean
  onOpenReason?: () => void
  onCloseReason?: () => void
  alwaysOpen?: boolean
  onOpenAlways?: () => void
  onCloseAlways?: () => void
  onTyping?: (typing: boolean) => void
  /** quais atalhos (Ctrl+Alt+Enter permite, Ctrl+Alt+Backspace nega) valem agora: a dica aparece nos botões. Em chamada não há atalho */
  keyHints?: { allow: boolean; deny: boolean }
}

export function PermissionPeek({ request, onDecide, onAlways, onOpen, discreet = false, reasonOpen = false, onOpenReason, onCloseReason, alwaysOpen = false, onOpenAlways, onCloseAlways, onTyping, keyHints }: PermissionPeekProps) {
  const danger = isDangerous(request)
  const where = request.origin === 'desktop' ? 'app' : 'terminal'
  if (discreet) {
    const label = discreetLabel(request)
    return (
      <div className="flex h-full items-center gap-3 pr-3 pl-4" data-discreet="permission" data-danger={danger ? '' : undefined} onClick={onOpen}>
        <Mascot mood="waiting" size={34} animated={false} className="shrink-0" />
        <div className="min-w-0 flex-1 cursor-pointer" title="Em chamada: o comando fica oculto. Clique para ver no painel">
          <p className="truncate text-[11.5px] text-white/50">
            <span className="font-semibold text-sky-300">{label.project}</span> · pede permissão
            {danger && <span className="font-semibold text-rose-300"> · parece perigoso</span>}
          </p>
          <p className="truncate font-mono text-[12.5px] text-white/95">{label.tool}</p>
        </div>
        {danger ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpen()
              }}
              className="flex h-8 items-center gap-1.5 rounded-full bg-white/[0.12] px-3.5 text-[12.5px] font-semibold text-white/90 transition hover:bg-white/[0.2] active:scale-95"
            >
              <Eye size={14} />
              Ver
            </button>
            <PermissionActions danger onDecide={(d) => onDecide(d)} where={where} />
          </div>
        ) : (
          <PermissionActions onDecide={(d) => onDecide(d)} where={where} />
        )}
      </div>
    )
  }
  const canReason = canWriteAsk(request) && Boolean(onTyping && onOpenReason && onCloseReason)
  const reasonShown = reasonOpen && canReason
  const canAlwaysNow = canAlways(request) && Boolean(onAlways && onOpenAlways && onCloseAlways)
  const alwaysShown = alwaysOpen && canAlwaysNow
  const extra = reasonShown || alwaysShown
  const actions = (
    <PermissionActions
      danger={danger}
      holdKey={request.id}
      onHold={danger ? () => onDecide('permitir') : undefined}
      onDecide={(d) => onDecide(d)}
      where={where}
      keyHints={extra ? undefined : keyHints}
      onReason={canReason ? (reasonShown ? onCloseReason : onOpenReason) : undefined}
      reasonOpen={reasonShown}
      onAlways={canAlwaysNow ? (alwaysShown ? onCloseAlways : onOpenAlways) : undefined}
      alwaysOpen={alwaysShown}
    />
  )
  const extraRow = (
    <>
      {reasonShown && onTyping && onCloseReason && (
        <div className="shrink-0 px-4 pb-3">
          <AskText label="Motivo" placeholder="Diga o motivo" submitLabel="Negar com o motivo" tone="rose" onTyping={onTyping} onCancel={onCloseReason} onSubmit={(text) => onDecide('negar', text)} />
        </div>
      )}
      {alwaysShown && onAlways && onCloseAlways && (
        <div className="shrink-0 px-4 pb-3">
          <AlwaysRow rules={alwaysText(request)} onConfirm={onAlways} onBack={onCloseAlways} />
        </div>
      )}
    </>
  )
  const cutNote = request.cut && <span className="text-amber-300"> · Comando cortado · ver inteiro</span>

  if (danger) {
    return (
      <div className="flex h-full flex-col rounded-[inherit] bg-rose-950/25 shadow-[inset_0_0_0_1.5px_rgb(251_113_133/0.65)]" data-danger>
        <div className={`flex flex-col ${extra ? 'h-[114px] shrink-0' : 'min-h-0 flex-1'}`}>
          <div className="flex min-h-0 flex-1 cursor-pointer items-start gap-3 pt-2 pr-3 pl-4" onClick={onOpen}>
            <Mascot mood="waiting" size={34} animated={false} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] text-white/55">
                <span className="font-semibold text-sky-300">{request.project}</span> · {request.agent && <span className="text-violet-300">{agentPrefix(request.agent)} · </span>}
                <span className="font-semibold text-rose-300">{dangerText(request)}</span>
                {cutNote}
              </p>
              <pre className="notch-scroll mt-0.5 max-h-[43px] overflow-y-auto font-mono text-[12px] leading-[1.2] break-all whitespace-pre-wrap text-rose-100" title={request.target} data-danger-command>
                {request.target}
              </pre>
            </div>
          </div>
          <div className="flex h-[44px] shrink-0 items-center justify-end pr-3 pb-2.5">{actions}</div>
        </div>
        {extraRow}
      </div>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <div className={`flex items-center gap-3 pr-3 pl-4 ${extra ? 'h-[62px] shrink-0' : 'min-h-0 flex-1'}`} onClick={onOpen}>
        <Mascot mood="waiting" size={34} animated={false} className="shrink-0" />
        <div className="min-w-0 flex-1 cursor-pointer">
          <p className="truncate text-[11.5px] text-white/50">
            <span className="font-semibold text-sky-300">{request.project}</span> · {request.agent && <span className="text-violet-300">{agentPrefix(request.agent)} · </span>}
            {request.title}
            {cutNote}
          </p>
          <p className="truncate font-mono text-[12.5px] text-white/95" title={request.target}>
            {request.target}
          </p>
        </div>
        {actions}
      </div>
      {extraRow}
    </div>
  )
}

// Pergunta do Claude (AskUserQuestion): opções para clicar; fica até responder
// Mede a altura do conteúdo (pergunta inteira + opções) e avisa o notch, que cresce do tamanho certo
interface QuestionPeekProps {
  request: PermissionRequest
  onAnswer: (answers: QuestionAnswers, free?: string[]) => void
  onTerminal: () => void
  onHeight: (height: number) => void
  /** liga "Outra resposta" (texto livre): só com o hook que aceita texto */
  onTyping?: (typing: boolean) => void
  /** responder pelo teclado: `on` = ligado e com o cartão na tela; `armed` = a trava de clique já passou */
  keys: { on: boolean; armed: boolean }
  /** teto da altura do cartão: pergunta que não cabe inteira fica sem teclas */
  cardMax: number
}

// Mede o conteúdo do aviso e avisa o notch (offsetHeight: sem efeito das animações de escala)
function useMeasuredHeight(onHeight: (height: number) => void) {
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = content.current
    if (!el) return
    const report = () => onHeight(el.offsetHeight + PEEK_PADDING_Y)
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [onHeight])
  return content
}

export function QuestionPeek({ request, onAnswer, onTerminal, onHeight, onTyping, keys, cardMax }: QuestionPeekProps) {
  const content = useMeasuredHeight(onHeight)

  return (
    <div className="flex h-full items-start gap-3 pt-3 pr-3 pb-3.5 pl-4" title={request.topic || undefined}>
      <Mascot mood="waiting" size={34} animated={false} className="mt-0.5 shrink-0" />
      <div ref={content} className="min-w-0 flex-1">
        <QuestionForm
          questions={request.questions ?? []}
          onAnswer={onAnswer}
          onTerminal={onTerminal}
          onTyping={canWriteAsk(request) ? onTyping : undefined}
          label={request.project}
          where={request.origin === 'desktop' ? 'app' : 'terminal'}
          keys={canQuestionKeys(request) ? { id: request.id, on: keys.on, armed: keys.armed, maxHeight: cardMax - PEEK_PADDING_Y } : undefined}
        />
      </div>
    </div>
  )
}

// Plano do Claude (ExitPlanMode): o texto para ler e Aprovar / Pedir mudança. Mesma altura medida da pergunta, até o teto do cartão (cardMax)
interface PlanPeekProps {
  request: PermissionRequest & { plan: NonNullable<PermissionRequest['plan']> }
  cardMax: number
  reasonOpen: boolean
  onApprove: () => void
  onRequestChange: (text: string) => void
  onOpenReason: () => void
  onCloseReason: () => void
  onOpenApp: () => void
  onTerminal: () => void
  onTyping: (typing: boolean) => void
  onHeight: (height: number) => void
}

export function PlanPeek({ request, cardMax, reasonOpen, onApprove, onRequestChange, onOpenReason, onCloseReason, onOpenApp, onTerminal, onTyping, onHeight }: PlanPeekProps) {
  const content = useMeasuredHeight(onHeight)
  return (
    <div className="flex h-full items-start gap-3 pt-3 pr-3 pb-3.5 pl-4" title={request.topic || undefined}>
      <Mascot mood="waiting" size={34} animated={false} className="mt-0.5 shrink-0" />
      <div ref={content} className="min-w-0 flex-1">
        <PlanReview
          request={request}
          cardMax={cardMax}
          reasonOpen={reasonOpen}
          onApprove={onApprove}
          onRequestChange={onRequestChange}
          onOpenReason={onOpenReason}
          onCloseReason={onCloseReason}
          onOpenApp={onOpenApp}
          onTerminal={onTerminal}
          onTyping={canWriteAsk(request) ? onTyping : undefined}
        />
      </div>
    </div>
  )
}

// Pergunta (ou plano) do Claude em chamada: sem o texto nem as opções (podem estar na tela compartilhada); "Ver" abre o painel, onde se responde
export function DiscreetQuestionPeek({ request, onOpen, onTerminal }: { request: PermissionRequest; onOpen: () => void; onTerminal: () => void }) {
  const label = discreetLabel(request)
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4" data-discreet="question" onClick={onOpen}>
      <Mascot mood="waiting" size={34} animated={false} className="shrink-0" />
      <div className="min-w-0 flex-1 cursor-pointer" title="Em chamada: a pergunta fica oculta. Clique para ver no painel">
        <p className="truncate text-[11.5px] text-white/50">
          <span className="font-semibold text-sky-300">{label.project}</span> · {request.plan ? 'plano pronto' : 'pergunta'}
        </p>
        <p className="truncate font-mono text-[12.5px] text-white/95">{label.tool}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onOpen()
          }}
          className="flex h-8 items-center gap-1.5 rounded-full bg-white/[0.12] px-3.5 text-[12.5px] font-semibold text-white/90 transition hover:bg-white/[0.2] active:scale-95"
        >
          <Eye size={14} />
          Ver
        </button>
        <button
          type="button"
          title={request.origin === 'desktop' ? 'Responder no Claude Desktop' : 'Responder no terminal'}
          onClick={(event) => {
            event.stopPropagation()
            onTerminal()
          }}
          className="grid size-8 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          {request.origin === 'desktop' ? <AppWindow size={15} /> : <SquareTerminal size={15} />}
        </button>
      </div>
    </div>
  )
}

// Terminou: aparece por alguns segundos com o resumo da resposta; com prompt na fila, mostra o próximo
export function DonePeek({ session, next, onOpen, onUseNext }: { session: ClaudeSession; next?: QueueItem; onOpen: () => void; onUseNext: () => void }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-3 pl-4" onClick={onOpen}>
      <Mascot mood="done" size={32} animated={false} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">
          {session.topic || session.project} <span className="font-normal text-emerald-300">terminou</span>
        </p>
        {next ? (
          <p className="truncate text-[11.5px] text-white/55" title={next.text}>
            <span className="font-semibold text-white/75">Próximo:</span> {next.text}
          </p>
        ) : (
          <p className="truncate text-[11.5px] text-white/55">{session.summary || 'Resposta pronta.'}</p>
        )}
      </div>
      {next && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onUseNext()
          }}
          title="Copia o próximo prompt e abre o VS Code (é só colar e mandar)"
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 text-[12px] font-semibold text-emerald-200 transition hover:bg-emerald-400/30 active:scale-95"
        >
          <ClipboardCopy size={14} />
          Copiar e ir
        </button>
      )}
    </div>
  )
}

// Resumo da partida (ao sair do jogo em tela cheia); clicar dispensa
export function GameSummaryPeek({ summary, onClose }: { summary: GameSummary; onClose: () => void }) {
  const minutes = Math.max(1, Math.round(summary.seconds / 60))
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-5 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
        <Gamepad2 size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">
          {summary.app} <span className="font-normal text-white/50">· {minutes} min</span>
        </p>
        <p className="truncate text-[11.5px] text-white/60 tabular-nums">
          média <b className="font-semibold text-emerald-300">{summary.avg} FPS</b> · 1% low <b className="font-semibold text-white/85">{summary.low}</b>
          {summary.gpuMax !== null && (
            <>
              {' '}
              · GPU máx <b className="font-semibold text-white/85">{summary.gpuMax}°C</b>
            </>
          )}
        </p>
      </div>
    </div>
  )
}

// Foco acabou: dá para emendar mais 5 min; clicar no resto dispensa
export function FocusDonePeek({ minutes, onMore, onClose }: { minutes: number; onMore: () => void; onClose: () => void }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-3 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-amber-400/15 text-amber-300">
        <Timer size={17} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">
        Foco de {minutes} min <span className="font-normal text-amber-300">acabou</span>
      </p>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onMore()
        }}
        className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.1] px-3 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.18] active:scale-95"
      >
        +5 min
      </button>
    </div>
  )
}
// Bateria baixa de um acessório (mouse, fone, controle); clique fecha
export function BatteryPeek({ device, onClose }: { device: Accessory; onClose: () => void }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-4 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-rose-500/15 text-rose-300">
        <AccessoryIcon kind={device.kind} size={16} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">
        {KIND_LABEL[device.kind]} com <span className="text-rose-300">{device.level}% de bateria</span>
        <span className="font-normal text-white/45"> · {device.name}</span>
      </p>
    </div>
  )
}

// O Modo Jogo ligou com VPN ligada (6 s): o ping pode subir. Só rótulos de cliente (FortiClient, OpenVPN), nunca nome de perfil; clique dispensa
export function VpnGamePeek({ notice, onClose }: { notice: VpnNotice; onClose: () => void }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-4 pl-4" onClick={onClose} title="Fechar" role="status" data-vpn-game>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-amber-400/15 text-amber-300">
        <ShieldAlert size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">{VPN_NOTICE_TITLE}</p>
        <p className="truncate text-[11.5px] text-white/60">{vpnNoticeDetail(notice)}</p>
      </div>
    </div>
  )
}
