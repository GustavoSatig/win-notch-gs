import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { AppWindow, Minus, Plus } from 'lucide-react'
import { useConfirm } from '../hooks/use-confirm'
import { useRemote } from '../hooks/use-remote'
import { CONTROL_GROUPS, dropSlot, isDefaultLayout, moveByStep, moveItem, toggleHidden, type ControlGroupId, type ControlItemId, type ControlLayout } from '../lib/control-layout'
import { isActiveControlDrag, setActiveControlDrag } from '../lib/control-drag'
import { PIN_DRAG_CLICK_GUARD_MS, PIN_DRAG_THRESHOLD } from '../lib/dock'
import type { ButtonApps } from '../lib/button-apps'

// Modo de edição da aba Controle: cada item ganha uma camada-botão (esconde e mostra com o clique, muda de lugar com o arrasto ou as setas) e um selo − ou +.
// Sem animação em loop: só a transição curta ao soltar. Só existe no PC (no celular a aba segue o desenho do PC e não tem lápis)

/** O que as peças da aba Controle precisam para desenhar e editar */
export interface ControlEdit {
  layout: ControlLayout
  /** o modo de edição está ligado */
  editing: boolean
  /** cada mudança já vem pronta para salvar */
  onLayoutChange?: (next: ControlLayout) => void
  /** arrastando: o painel não fecha se o mouse sair */
  onTyping?: (typing: boolean) => void
  /** app que Config., Tarefas e Captura abrem (a escolha do selo "app"); sem isso abrem o padrão */
  buttonApps?: ButtonApps
  /** salva a nova escolha de app (só o PC grava) */
  onButtonAppsChange?: (next: ButtonApps) => void
}

interface EditSlotProps {
  edit: ControlEdit
  group: ControlGroupId
  id: ControlItemId
  /** escondido (só chega assim na edição: fora dela o item nem entra na lista) */
  hidden: boolean
  /** itens do grupo na tela, na ordem (destino do arrasto e das setas) */
  siblings: readonly ControlItemId[]
  /** nome do item nas dicas */
  label: string
  /** aviso extra na dica (o que esconder também tira) */
  note?: string
  /** forma e classes da vaga (arredondamento, divisória) */
  className?: string
  /** onde fica o selo: no canto de cima à direita (padrão) ou no meio da esquerda (números: o valor fica à direita e não pode ser coberto) */
  badge?: 'corner' | 'left'
  /** só nos botões que podem abrir outro app: ganha o selo "app" (canto de baixo à esquerda), que abre a folha de escolha sem esconder o item */
  onPickApp?: () => void
  /** já há um app escolhido (o selo "app" fica aceso) */
  appChosen?: boolean
  children: ReactNode
}

/** Uma vaga da aba Controle. Fora da edição (e no celular) não muda nada: devolve o próprio item */
export function EditSlot(props: EditSlotProps) {
  const remote = useRemote()
  if (!props.edit.editing || remote) return <>{props.children}</>
  return <EditSlotLive {...props} />
}

function EditSlotLive({ edit, group, id, hidden, siblings, label, note, className = '', badge = 'corner', onPickApp, appChosen, children }: EditSlotProps) {
  const spec = CONTROL_GROUPS[group]
  const slot = useRef<HTMLDivElement>(null)
  const press = useRef<{ pointer: number; x: number; y: number; started: boolean; cancelled: boolean; rects: DOMRect[]; els: HTMLElement[] } | null>(null)
  const ignoreClick = useRef(false)
  const clickTimer = useRef<number | undefined>(undefined)
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null)
  const dragging = drag !== null
  // O que o arrasto precisa de `edit` sem ficar velho dentro dos ouvintes
  const latest = useRef(edit)
  useEffect(() => {
    latest.current = edit
  })

  useEffect(() => () => window.clearTimeout(clickTimer.current), [])

  const endDrag = useCallback(() => {
    press.current?.els.forEach((el) => el.removeAttribute('data-drop'))
    setDrag(null)
    latest.current.onTyping?.(false)
    setActiveControlDrag(null)
  }, [])
  // Esc no meio do arrasto (o painel chama pela lib): o item volta e a soltura seguinte não faz nada
  const cancel = useCallback(() => {
    if (press.current) press.current.cancelled = true
    endDrag()
  }, [endDrag])
  // Sair da edição no meio do arrasto: solta o painel
  useEffect(
    () => () => {
      if (press.current?.started) {
        latest.current.onTyping?.(false)
        if (isActiveControlDrag(cancel)) setActiveControlDrag(null)
      }
    },
    [cancel],
  )

  const swallowClick = () => {
    ignoreClick.current = true
    window.clearTimeout(clickTimer.current)
    clickTimer.current = window.setTimeout(() => (ignoreClick.current = false), PIN_DRAG_CLICK_GUARD_MS)
  }
  const mark = (target: number) => {
    press.current?.els.forEach((el, i) => (i === target ? el.setAttribute('data-drop', 'true') : el.removeAttribute('data-drop')))
  }
  const targetAt = (p: { rects: DOMRect[] }, x: number, y: number) => {
    const at = dropSlot(p.rects, x, y)
    return at === siblings.indexOf(id) ? -1 : at
  }

  const finish = (event: PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const p = press.current
    if (!p || p.pointer !== event.pointerId) return
    press.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (p.started) {
      swallowClick()
      if (p.cancelled) return
      const at = commit ? targetAt(p, event.clientX, event.clientY) : -1
      endDrag()
      if (at >= 0) {
        const from = siblings.indexOf(id)
        const before = at > from ? (siblings[at + 1] ?? null) : siblings[at]
        edit.onLayoutChange?.(moveItem(edit.layout, group, id, before))
      }
      return
    }
    // soltou fora do botão (a captura faria o clique cair nele): não é clique
    const r = event.currentTarget.getBoundingClientRect()
    if (!commit || event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) swallowClick()
  }

  const onKey = (event: KeyboardEvent) => {
    if (!spec.reorder || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    event.stopPropagation()
    const next = moveByStep(edit.layout, group, id, event.key === 'ArrowLeft' ? -1 : 1, siblings)
    if (next === edit.layout) return
    edit.onLayoutChange?.(next)
    // mudar de lugar no DOM tira o foco do botão: devolve
    window.setTimeout(() => document.querySelector<HTMLElement>(`[data-edit-item="${id}"]`)?.focus(), 0)
  }

  const action = hidden ? 'Mostrar' : 'Esconder'
  const hint = spec.reorder ? 'arraste ou use ← → para mudar de lugar' : null
  return (
    <div
      ref={slot}
      data-edit-slot={group}
      data-edit-hidden={hidden || undefined}
      className={`relative grid min-w-0 ${className} ${hidden ? 'outline-1 -outline-offset-1 outline-dashed outline-white/45' : ''} data-[drop=true]:ring-2 data-[drop=true]:ring-white/50 ${dragging ? 'z-20' : ''}`}
      style={{
        translate: drag ? `${drag.dx}px ${drag.dy}px` : undefined,
        scale: dragging ? '1.04' : undefined,
        transition: dragging ? 'none' : 'translate 120ms ease-out',
      }}
    >
      <div inert className={`grid min-w-0 ${hidden ? 'opacity-35' : ''}`}>
        {children}
      </div>
      <button
        type="button"
        data-edit-item={id}
        aria-label={`${action} ${label}`}
        aria-pressed={!hidden}
        title={`${action} ${label}${hint ? ` · ${hint}` : ''}${note ? ` · ${note}` : ''}`}
        onPointerDown={(event) => {
          if (!spec.reorder || event.button !== 0 || !slot.current) return
          const els = [...document.querySelectorAll<HTMLElement>(`[data-edit-slot="${group}"]`)]
          press.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, started: false, cancelled: false, rects: els.map((el) => el.getBoundingClientRect()), els }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const p = press.current
          if (!p || p.pointer !== event.pointerId || p.cancelled) return
          const dx = event.clientX - p.x
          const dy = event.clientY - p.y
          if (!p.started) {
            if (Math.hypot(dx, dy) < PIN_DRAG_THRESHOLD) return
            p.started = true
            setActiveControlDrag(cancel)
            edit.onTyping?.(true)
          }
          setDrag({ dx, dy })
          mark(targetAt(p, event.clientX, event.clientY))
        }}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
        onClick={() => {
          if (ignoreClick.current) {
            ignoreClick.current = false // o clique que sobra de um arrasto não esconde nada
            return
          }
          edit.onLayoutChange?.(toggleHidden(edit.layout, id))
        }}
        onKeyDown={onKey}
        className="absolute inset-0 z-10 cursor-pointer touch-none rounded-[inherit] focus-visible:ring-1 focus-visible:ring-white/60 focus-visible:outline-none"
      />
      <span aria-hidden className={`pointer-events-none absolute z-10 grid size-[14px] place-items-center rounded-full bg-neutral-100 text-neutral-900 shadow ${badge === 'left' ? 'top-1/2 -left-[5px] -translate-y-1/2' : '-top-[3px] -right-[3px]'}`}>
        {hidden ? <Plus size={10} strokeWidth={3} /> : <Minus size={10} strokeWidth={3} />}
      </span>
      {onPickApp && !hidden && (
        <button
          type="button"
          data-edit-app={id}
          aria-label={`Escolher o app que ${label} abre`}
          title="Escolher o app que abre"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onPickApp()
          }}
          className={`absolute -bottom-[3px] -left-[3px] z-20 grid size-[14px] place-items-center rounded-full shadow focus-visible:ring-1 focus-visible:ring-white/60 focus-visible:outline-none ${appChosen ? 'bg-sky-300 text-neutral-900' : 'bg-neutral-100 text-neutral-900'}`}
        >
          <AppWindow size={9} strokeWidth={2.6} />
        </button>
      )}
    </div>
  )
}

interface EditHintProps {
  layout: ControlLayout
  /** volta ao padrão (apaga a chave do arquivo) */
  onReset: () => void
}

/** Cabeçalho do painel na edição: a dica e, se o desenho não é o padrão, "Padrão" (dois cliques em 4 s) */
export function EditHint({ layout, onReset }: EditHintProps) {
  const confirm = useConfirm()
  const custom = !isDefaultLayout(layout)
  return (
    <span data-part="control-edit-hint" className="mr-2 flex min-w-0 items-center gap-2">
      <span className="truncate text-[11px] text-white/50">Clique esconde · arraste muda de lugar · ▢ troca o app</span>
      {custom && (
        <button
          type="button"
          data-part="control-reset"
          title="Voltar ao desenho de fábrica da aba Controle"
          onClick={() => {
            if (confirm.press('control-reset')) onReset()
          }}
          onMouseLeave={() => confirm.cancelIf('control-reset')}
          className={`h-6 shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition ${confirm.armedId ? 'bg-red-500/25 text-red-200' : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.14] hover:text-white'}`}
        >
          {confirm.armedId ? 'Voltar ao padrão?' : 'Padrão'}
        </button>
      )}
    </span>
  )
}
