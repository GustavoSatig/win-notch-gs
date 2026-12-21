import { useEffect, useMemo, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { PanelSheet } from './panel-sheet'
import { useApps } from '../hooks/use-apps'
import { useTypingField } from '../hooks/use-typing-field'
import { searchApps } from '../lib/apps'
import { BUTTON_LABEL, defaultAppName, toButtonApp, type ButtonApp, type ButtonTarget, type LaunchOption } from '../lib/button-apps'
import type { Capabilities } from '../lib/capabilities'

// Folha "Abrir com · Captura" (lápis da aba Controle): escolhe o app que o botão abre. Abre na coluna da direita, por cima do cartão Sistema.
// Mostra o padrão do sistema, no Linux os programas conhecidos e a lista do Menu Iniciar (ou dos .desktop) com busca. Clicar escolhe, salva e fecha. Sem animação em loop

const ROW = 'flex h-6 w-full items-center gap-1.5 rounded-md px-1.5 text-left text-[11px] transition hover:bg-white/[0.14] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'
const SECTION = 'px-1.5 pt-1 pb-0.5 text-[10px] text-white/40'
/** Sem busca a lista mostra os primeiros apps em ordem alfabética (a busca acha o resto) */
const LIST_MAX = 120

interface ButtonAppSheetProps {
  target: ButtonTarget
  /** escolha atual; null = padrão do sistema */
  current: ButtonApp | null
  platform: Capabilities['platform']
  /** programas conhecidos que o host achou (só o Linux manda) */
  options: LaunchOption[]
  /** salva a escolha (null = voltar ao padrão); a folha fecha em seguida */
  onPick: (app: ButtonApp | null) => void
  onClose: () => void
  /** campo de texto em uso (segura o painel aberto) */
  onTyping: (typing: boolean) => void
}

export function ButtonAppSheet({ target, current, platform, options, onPick, onClose, onTyping }: ButtonAppSheetProps) {
  const apps = useApps()
  const watch = apps.actions.watch
  useEffect(() => {
    watch(true) // a folha precisa da lista do Menu Iniciar (id e nome)
    return () => watch(false)
  }, [watch])
  const [query, setQuery] = useState('')
  const typing = useTypingField(onTyping)
  const rows = useMemo(() => {
    if (query.trim()) return searchApps(apps.apps, query)
    return [...apps.apps].sort((a, b) => a.name.localeCompare(b.name)).slice(0, LIST_MAX)
  }, [apps.apps, query])
  const reading = apps.apps.length === 0

  const pick = (app: ButtonApp | null) => {
    onPick(app)
    onClose()
  }
  const isCurrent = (kind: ButtonApp['kind'], id: string) => current?.kind === kind && current.id === id

  return (
    <PanelSheet
      title={`Abrir com · ${BUTTON_LABEL[target]}`}
      onClose={onClose}
      footer={platform === 'windows' ? 'Não achou? Crie um atalho do app no Menu Iniciar.' : 'Não achou? Crie um .desktop em ~/.local/share/applications.'}
    >
      <div data-part="button-app-sheet" className="flex flex-col gap-0.5">
        <button type="button" data-app-choice="default" aria-pressed={current === null} onClick={() => pick(null)} className={`${ROW} ${current === null ? 'font-semibold text-white' : 'text-white/75'}`}>
          <span className="min-w-0 flex-1 truncate">Padrão do sistema ({defaultAppName(target, platform)})</span>
          {current === null && <Check size={12} className="shrink-0" />}
        </button>

        {options.length > 0 && (
          <>
            <p className={SECTION}>Programas conhecidos</p>
            {options.map((o) => {
              const app = toButtonApp('known', o.id, o.name)
              if (!app) return null
              const on = isCurrent('known', o.id)
              return (
                <button key={o.id} type="button" data-app-choice={`known:${o.id}`} aria-pressed={on} onClick={() => pick(app)} className={`${ROW} ${on ? 'font-semibold text-white' : 'text-white/75'}`}>
                  <span className="min-w-0 flex-1 truncate">{o.name}</span>
                  {on && <Check size={12} className="shrink-0" />}
                </button>
              )
            })}
          </>
        )}

        <p className={SECTION}>Apps</p>
        <label className="mx-1 mb-0.5 flex h-6 items-center gap-1.5 rounded-lg bg-white/[0.07] px-2 text-white/50 focus-within:bg-white/[0.12]">
          <Search size={12} className="shrink-0" />
          <input
            type="text"
            value={query}
            aria-label="Buscar app"
            placeholder="Buscar app"
            spellCheck={false}
            autoComplete="off"
            onFocus={typing.onFocus}
            onBlur={typing.onBlur}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[11px] text-white outline-none placeholder:text-white/30"
          />
        </label>
        {reading && <p className="px-1.5 text-[11px] text-white/45">Lendo a lista de apps...</p>}
        {!reading && rows.length === 0 && <p className="px-1.5 text-[11px] text-white/45">Nenhum app com esse nome.</p>}
        {rows.map((a) => {
          const app = toButtonApp('app', a.id, a.name)
          if (!app) return null
          const on = isCurrent('app', a.id)
          return (
            <button key={a.id} type="button" data-app-choice={`app:${a.id}`} aria-pressed={on} onClick={() => pick(app)} className={`${ROW} ${on ? 'font-semibold text-white' : 'text-white/75'}`}>
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
              {on && <Check size={12} className="shrink-0" />}
            </button>
          )
        })}
      </div>
    </PanelSheet>
  )
}
