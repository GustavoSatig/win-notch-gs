import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, BatteryWarning, CircleDot, LayoutGrid, Monitor, Power, Settings, SlidersHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'
import { batteryText, powerTabIcon, type PcBattery, type PowerTabIcon } from './control-logic'
import { NOTE_TABS, sessionLine, type NoteTab, type PhoneSession, type SessionState } from './phone-logic'

// Barra de abas fixa embaixo (detalhe de um note) e o card "Claude" da aba Agora: uma linha por sessão

// Ícones desenhados (SVG): os símbolos de texto (⏻ e outros) não existem na fonte de muitos celulares e saíam como quadradinho
const ICON_PROPS = { size: 22, strokeWidth: 2, 'aria-hidden': true } as const
const TAB_ICON: Record<Exclude<NoteTab, 'power'>, ReactNode> = {
  now: <CircleDot {...ICON_PROPS} />,
  control: <SlidersHorizontal {...ICON_PROPS} />,
  apps: <LayoutGrid {...ICON_PROPS} />,
  screen: <Monitor {...ICON_PROPS} />,
  settings: <Settings {...ICON_PROPS} />,
}
const POWER_ICON: Record<PowerTabIcon, ReactNode> = {
  power: <Power {...ICON_PROPS} />,
  charging: <BatteryCharging {...ICON_PROPS} />,
  full: <BatteryFull {...ICON_PROPS} />,
  medium: <BatteryMedium {...ICON_PROPS} />,
  low: <BatteryLow {...ICON_PROPS} />,
  critical: <BatteryWarning {...ICON_PROPS} />,
}
/** Cor do ícone de energia fora da aba aberta: verde na tomada, âmbar com pouca bateria, vermelho quase sem */
const POWER_TONE: Partial<Record<PowerTabIcon, string>> = { charging: 'text-emerald-300/80', low: 'text-amber-300', critical: 'text-rose-400' }

const DOT: Record<SessionState, string> = { working: 'bg-sky-400', waiting: 'bg-amber-400', done: 'bg-emerald-400' }

export function TabBar({ tab, onChange, badge, battery = null }: { tab: NoteTab; onChange: (tab: NoteTab) => void; badge?: Partial<Record<NoteTab, boolean>>; battery?: PcBattery | null }) {
  const powerIcon = powerTabIcon(battery)
  return (
    <nav aria-label="Seções do note" className="fixed inset-x-0 bottom-0 z-10 border-t border-white/10 bg-[#0b0b10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-sm">
        {NOTE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? 'page' : undefined}
            aria-label={t.id === 'power' && battery ? `${t.label}, bateria ${batteryText(battery)}` : undefined}
            onClick={() => onChange(t.id)}
            className={`relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition active:scale-[0.96] ${tab === t.id ? 'text-emerald-300' : (t.id === 'power' && POWER_TONE[powerIcon]) || 'text-white/50'}`}
          >
            <span aria-hidden="true" data-icon={t.id === 'power' ? powerIcon : t.id} className="flex h-[22px] items-center">
              {t.id === 'power' ? POWER_ICON[powerIcon] : TAB_ICON[t.id]}
            </span>
            <span className="truncate">{t.label}</span>
            {badge?.[t.id] && <span className="absolute right-1/4 top-2 size-2 rounded-full bg-amber-400" />}
          </button>
        ))}
      </div>
    </nav>
  )
}

export function ClaudeSessions({ sessions, now }: { sessions: readonly PhoneSession[]; now: number }) {
  return (
    <div className="rounded-2xl bg-white/[0.06] p-4">
      <p className="mb-2 text-sm font-semibold text-white/80">Claude</p>
      {sessions.length === 0 ? (
        <p className="text-sm text-white/45">Nenhuma sessão aberta.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {sessions.map((s, i) => {
            const line = sessionLine(s, now)
            return (
              <li key={`${s.project}-${i}`} className="flex items-start gap-2.5">
                <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${DOT[s.state]}`} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{line.name}</p>
                  <p className={`truncate text-xs ${s.state === 'waiting' ? 'text-amber-300' : 'text-white/50'}`}>{line.detail}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
