import { useEffect, useMemo, useState } from 'react'
import { BedDouble, Briefcase, ChevronDown, ChevronUp, Code, Coffee, Film, Gamepad2, Headphones, House, Minus, Moon, Music, Plus, Sun, Trash2, X, Zap, type LucideIcon } from 'lucide-react'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import type { SettingsPage } from '../lib/settings-pages'
import { useApps } from '../hooks/use-apps'
import { useCan } from '../hooks/use-capabilities'
import { useTypingField } from '../hooks/use-typing-field'
import {
  newShortcutId,
  newStep,
  SHORTCUT_ACTIONS,
  SHORTCUT_ICONS,
  SHORTCUT_MAX,
  SHORTCUT_NAME_MAX,
  SHORTCUT_PROBLEM_TEXT,
  SHORTCUT_STEPS,
  SHORTCUT_STEPS_MAX,
  shortcutProblem,
  stepsProblem,
  stepText,
  type Shortcut,
  type ShortcutIcon,
  type ShortcutStep,
} from '../lib/shortcuts'

// Ajustes › Celular › Atalhos (aba): sequências de ações que viram botões no celular (a aba Controle do app). Lista à esquerda, editor à direita.
// Cada mudança que deixa o atalho válido grava na hora; enquanto ele estiver inválido o editor mostra o motivo e NÃO grava (o host descartaria o item).
// O nome grava ao sair do campo ou no Enter (Esc desfaz). "Abrir app" guarda o AppID do Menu Iniciar; na tela só aparece o nome do app.

const ICON: Record<ShortcutIcon, LucideIcon> = { briefcase: Briefcase, gamepad: Gamepad2, moon: Moon, sun: Sun, music: Music, film: Film, coffee: Coffee, code: Code, headphones: Headphones, zap: Zap, home: House, bed: BedDouble }
const PILL = 'flex h-6 items-center gap-1 rounded-full bg-white/[0.08] px-2.5 text-[11px] font-semibold text-white/85 transition enabled:hover:bg-white/[0.16] enabled:active:scale-[0.97] disabled:opacity-35'
const ICON_BTN = 'grid size-5 shrink-0 place-items-center rounded-full text-white/60 transition enabled:hover:bg-white/[0.14] enabled:hover:text-white disabled:opacity-30'

export function SettingsShortcuts({ settings, onChange, onNavigate, onTyping }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void; onTyping: (typing: boolean) => void }) {
  const list = settings.shortcuts
  const [selected, setSelected] = useState<string | null>(list[0]?.id ?? null)
  const current = list.find((s) => s.id === selected) ?? null
  const apps = useApps()
  const watch = apps.actions.watch
  useEffect(() => {
    watch(true) // o editor precisa da lista do Menu Iniciar (nome e AppID)
    return () => watch(false)
  }, [watch])

  const save = (next: Shortcut[]) => onChange({ ...settings, shortcuts: next })
  const add = () => {
    if (list.length >= SHORTCUT_MAX) return
    const id = newShortcutId(list.map((s) => s.id))
    save([...list, { id, name: 'Novo atalho', icon: 'zap', steps: [newStep('sound.volume')] }])
    setSelected(id)
  }
  const remove = (id: string) => {
    const next = list.filter((s) => s.id !== id)
    save(next)
    setSelected(next[0]?.id ?? null)
  }

  return (
    <div data-setting="shortcuts.list" className="grid min-h-0 flex-1 grid-cols-[190px_1fr] gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-2.5">
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1.5">
          {list.length === 0 && <li className="px-1 text-[11px] leading-snug text-white/50">Nenhum atalho ainda. Crie um para ter um botão no celular.</li>}
          {list.map((s) => {
            const Icon = ICON[s.icon]
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSelected(s.id)}
                  aria-current={selected === s.id ? 'true' : undefined}
                  className={`flex h-8 w-full items-center gap-2 rounded-xl px-2.5 text-left text-[12px] font-semibold transition ${selected === s.id ? 'bg-white/[0.16] text-white' : 'bg-white/[0.05] text-white/70 hover:bg-white/[0.1]'}`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="shrink-0 text-[10.5px] font-medium text-white/40">{s.steps.length}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="px-1.5">
          <button type="button" onClick={add} disabled={list.length >= SHORTCUT_MAX} className={`${PILL} h-8 w-full justify-center bg-white/[0.12] text-[12px]`}>
            <Plus size={13} />
            Novo atalho
          </button>
          {list.length >= SHORTCUT_MAX && <p className="pt-1 text-[10.5px] text-white/45">Máximo de {SHORTCUT_MAX} atalhos.</p>}
        </div>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col gap-2 py-2.5">
        {/* abas Conexão | Tela | Atalhos: no cartão da esquerda (190 px) não cabem, então ficam aqui */}
        <div className="flex items-center px-1.5">
          <SettingsTabs page="shortcuts" onNavigate={onNavigate} />
        </div>
        {current ? (
          <ShortcutEditor key={current.id} shortcut={current} list={list} onSave={save} onRemove={() => remove(current.id)} apps={apps.apps} onTyping={onTyping} />
        ) : (
          <p className="px-3 text-[11.5px] leading-snug text-white/50">
            Um atalho é uma sequência de passos (perfil da Avell, volume, abrir apps, Modo Jogo...). Cada atalho vira um botão grande na aba Controle do celular. Nada roda sozinho: só quando você toca no botão.
          </p>
        )}
      </section>
    </div>
  )
}

function ShortcutEditor({ shortcut, list, onSave, onRemove, apps, onTyping }: { shortcut: Shortcut; list: Shortcut[]; onSave: (next: Shortcut[]) => void; onRemove: () => void; apps: { id: string; name: string }[]; onTyping: (typing: boolean) => void }) {
  const [draft, setDraft] = useState<Shortcut>(shortcut)
  const [nameDraft, setNameDraft] = useState(shortcut.name)
  const [adding, setAdding] = useState(false)
  const [pickApp, setPickApp] = useState<number | null>(null)
  const typing = useTypingField(onTyping)
  const canGame = useCan('gameMode') // sem ela, ligar e desligar o Modo Jogo não são oferecidos (o passo que já existe fica)
  const problem = shortcutProblem(draft)
  const names = useMemo(() => new Map(apps.map((a) => [a.id, a.name])), [apps])

  // grava o rascunho se ele vale; senão só mostra o motivo
  const update = (next: Shortcut) => {
    setDraft(next)
    if (!shortcutProblem(next)) onSave(list.map((s) => (s.id === next.id ? next : s)))
  }
  const setSteps = (steps: ShortcutStep[]) => update({ ...draft, steps })
  const patchStep = (i: number, patch: Partial<ShortcutStep>) => setSteps(draft.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  const move = (i: number, by: -1 | 1) => {
    const steps = [...draft.steps]
    ;[steps[i], steps[i + by]] = [steps[i + by], steps[i]]
    setSteps(steps)
  }
  const commitName = () => {
    const name = nameDraft.replace(/\s{2,}/g, ' ').trim().slice(0, SHORTCUT_NAME_MAX)
    setNameDraft(name || draft.name)
    if (name && name !== draft.name) update({ ...draft, name })
  }
  const stepsError = stepsProblem(draft.steps)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-2.5">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={nameDraft}
          maxLength={SHORTCUT_NAME_MAX}
          aria-label="Nome do atalho"
          spellCheck={false}
          autoComplete="off"
          onFocus={typing.onFocus}
          onBlur={() => {
            typing.onBlur()
            commitName()
          }}
          onChange={(e) => setNameDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape' && nameDraft !== draft.name) {
              e.preventDefault()
              e.stopPropagation()
              setNameDraft(draft.name)
            }
          }}
          className="h-7 min-w-0 flex-1 rounded-lg bg-white/[0.07] px-2 text-[12.5px] font-semibold text-white outline-none transition placeholder:text-white/30 focus:bg-white/[0.12]"
        />
        <button type="button" onClick={onRemove} title="Apagar este atalho" aria-label="Apagar este atalho" className={`${ICON_BTN} size-7 hover:text-rose-300`}>
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Ícone">
        {SHORTCUT_ICONS.map((icon) => {
          const Icon = ICON[icon]
          return (
            <button key={icon} type="button" role="radio" aria-checked={draft.icon === icon} aria-label={icon} onClick={() => update({ ...draft, icon })} className={`grid size-6 place-items-center rounded-full transition ${draft.icon === icon ? 'bg-white text-black' : 'bg-white/[0.07] text-white/65 hover:bg-white/[0.16]'}`}>
              <Icon size={13} />
            </button>
          )
        })}
      </div>

      <ol className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {draft.steps.map((step, i) => {
          const spec = SHORTCUT_STEPS[step.action]
          return (
            <li key={i} className="rounded-xl bg-white/[0.05] px-2 py-1">
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 shrink-0 text-center text-[10.5px] tabular-nums text-white/40">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90">{stepText(step, typeof step.value === 'string' ? names.get(step.value) : undefined)}</span>
                {spec.kind === 'range' && (
                  <>
                    <button type="button" aria-label="Diminuir" className={ICON_BTN} onClick={() => patchStep(i, { value: stepValue(step, step.action === 'wait' ? -1 : -5) })}>
                      <Minus size={12} />
                    </button>
                    <button type="button" aria-label="Aumentar" className={ICON_BTN} onClick={() => patchStep(i, { value: stepValue(step, step.action === 'wait' ? 1 : 5) })}>
                      <Plus size={12} />
                    </button>
                  </>
                )}
                {spec.kind === 'app' && (
                  <button type="button" className={PILL} onClick={() => setPickApp(pickApp === i ? null : i)}>
                    Escolher
                  </button>
                )}
                <button type="button" aria-label="Subir" disabled={i === 0} className={ICON_BTN} onClick={() => move(i, -1)}>
                  <ChevronUp size={13} />
                </button>
                <button type="button" aria-label="Descer" disabled={i === draft.steps.length - 1} className={ICON_BTN} onClick={() => move(i, 1)}>
                  <ChevronDown size={13} />
                </button>
                <button type="button" aria-label="Tirar o passo" className={`${ICON_BTN} hover:text-rose-300`} onClick={() => setSteps(draft.steps.filter((_, j) => j !== i))}>
                  <X size={13} />
                </button>
              </div>
              {pickApp === i && (
                <ul className="mt-1 flex max-h-24 flex-col gap-px overflow-y-auto rounded-lg bg-black/25 p-1">
                  {apps.length === 0 && <li className="px-1.5 text-[11px] text-white/45">Lendo o Menu Iniciar...</li>}
                  {apps.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => {
                          patchStep(i, { value: a.id })
                          setPickApp(null)
                        }}
                        className={`h-5 w-full truncate rounded-md px-1.5 text-left text-[11px] transition hover:bg-white/[0.14] ${step.value === a.id ? 'font-semibold text-white' : 'text-white/75'}`}
                      >
                        {a.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>

      {adding ? (
        <div className="flex flex-wrap gap-1">
          {SHORTCUT_ACTIONS.filter((action) => canGame || (action !== 'game.on' && action !== 'game.off')).map((action) => {
            const why = stepsProblem([...draft.steps, newStep(action)].map(withAppPlaceholder)) // "Abrir app" ainda sem app conta como escolhido: aqui só vale a ordem dos passos
            return (
              <button
                key={action}
                type="button"
                disabled={why !== null}
                title={why ? SHORTCUT_PROBLEM_TEXT[why] : undefined}
                onClick={() => {
                  setAdding(false)
                  setSteps([...draft.steps, newStep(action)])
                }}
                className={PILL}
              >
                {SHORTCUT_STEPS[action].label}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setAdding(true)} disabled={draft.steps.length >= SHORTCUT_STEPS_MAX} className={PILL}>
            <Plus size={12} />
            Passo
          </button>
          <span className="text-[10.5px] text-white/40">
            {draft.steps.length} de {SHORTCUT_STEPS_MAX}
          </span>
        </div>
      )}
      {(problem || stepsError) && (
        <p role="alert" className="text-[10.5px] leading-snug text-amber-300">
          Não salvo: {problem === 'nome' ? 'o nome precisa ter de 1 a 24 letras.' : problem === 'id' || problem === 'icone' ? 'atalho inválido.' : SHORTCUT_PROBLEM_TEXT[stepsError ?? (problem as keyof typeof SHORTCUT_PROBLEM_TEXT)]}
          {draft.steps.some((s) => s.action === 'app.open' && s.value === '') && ' Escolha o app do passo "Abrir app".'}
        </p>
      )}
    </div>
  )
}

const withAppPlaceholder = (s: ShortcutStep): ShortcutStep => (s.action === 'app.open' && s.value === '' ? { ...s, value: 'x' } : s)

/** Valor do passo depois de somar `delta`, dentro do intervalo da ação */
function stepValue(step: ShortcutStep, delta: number): number {
  const [min, max] = SHORTCUT_STEPS[step.action].range as [number, number]
  return Math.max(min, Math.min(max, (typeof step.value === 'number' ? step.value : min) + delta))
}
