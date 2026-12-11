import { Info, Search, X } from 'lucide-react'
import { useMemo } from 'react'
import { searchSettings, type SettingEntry } from '../lib/settings-index'
import type { Capability } from '../lib/capabilities'
import { SETTINGS_PAGES, type SettingsPage } from '../lib/settings-pages'
import { useTypingField } from '../hooks/use-typing-field'

const noTyping = () => {}

interface SettingsSearchProps {
  value: string
  onChange: (value: string) => void
  /** Enter abre o primeiro resultado */
  onSubmit: () => void
  /** segura o painel aberto enquanto digita */
  onTyping?: (typing: boolean) => void
}

// Campo de busca do topo da coluna lateral dos Ajustes; Esc limpa
export function SettingsSearch({ value, onChange, onSubmit, onTyping = noTyping }: SettingsSearchProps) {
  const typing = useTypingField(onTyping)

  return (
    <label className="flex h-[26px] shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.07] px-2 text-white/50 transition focus-within:bg-white/[0.12] focus-within:text-white/80">
      <Search size={13} className="shrink-0" />
      <input
        type="text"
        value={value}
        placeholder="Buscar"
        aria-label="Buscar nos ajustes"
        spellCheck={false}
        autoComplete="off"
        onFocus={typing.onFocus}
        onBlur={typing.onBlur}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onSubmit()
          // com texto, Esc só limpa a busca (sem fechar o painel); vazio, segue para o painel
          else if (event.key === 'Escape' && value) {
            event.preventDefault()
            event.stopPropagation()
            onChange('')
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-[12px] font-medium text-white outline-none placeholder:text-white/35"
      />
      {value && (
        <button type="button" aria-label="Limpar a busca" onMouseDown={(event) => event.preventDefault()} onClick={() => onChange('')} className="shrink-0 text-white/45 transition hover:text-white">
          <X size={12} />
        </button>
      )}
    </label>
  )
}

const pageOf = (entry: SettingEntry) => SETTINGS_PAGES.find((p) => p.id === entry.page)

// Resultados da busca: ocupam o lugar da página; cada linha é "Rótulo · Página"
export function SettingsSearchResults({
  query,
  onPick,
  hidden,
  can,
}: {
  query: string
  onPick: (entry: SettingEntry) => void
  hidden?: SettingsPage[]
  /** o host tem esta capacidade? (a linha que depende de capacidade ausente não entra) */
  can?: (capability: Capability) => boolean
}) {
  const { entries, hints } = useMemo(() => searchSettings(query, hidden, can), [query, hidden, can])

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col gap-1 py-2.5">
      <p className="px-1.5 text-[11.5px] font-semibold text-white/60">
        {entries.length === 0 ? 'Nada encontrado' : `${entries.length} ${entries.length === 1 ? 'resultado' : 'resultados'}`} para “{query.trim()}”
      </p>
      <div className="notch-scroll grid min-h-0 flex-1 grid-cols-2 content-start gap-x-3 gap-y-0.5 overflow-y-auto">
        {entries.map((entry) => {
          const page = pageOf(entry)
          const Icon = page?.icon
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => onPick(entry)}
              className="flex h-8 min-w-0 items-center gap-2 rounded-xl px-1.5 text-left transition hover:bg-white/[0.07] active:scale-[0.99]"
            >
              <span className="grid size-[22px] shrink-0 place-items-center text-white/55">{Icon && <Icon size={15} />}</span>
              <span className="truncate text-[12.5px] font-medium text-white/90">{entry.label}</span>
              <span className="shrink-0 text-[11px] text-white/40">· {page?.label}</span>
            </button>
          )
        })}
        {hints.map((hint) => (
          <p key={hint.text} className="col-span-2 flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/60">
            <Info size={14} className="shrink-0 text-white/45" />
            {hint.text}
          </p>
        ))}
        {entries.length === 0 && hints.length === 0 && <p className="col-span-2 px-1.5 text-[11.5px] leading-snug text-white/50">Tente outra palavra: tamanho, barra, neko, uso, som…</p>}
      </div>
    </section>
  )
}
