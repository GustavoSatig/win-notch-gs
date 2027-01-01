import { useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { MODULES, missingReason } from '../lib/modules'
import { can, canDockWindow, type Capabilities } from '../lib/capabilities'
import { layoutChoices, PAGE_DETAIL, PAGE_TITLE, PHONE_MODULES_OUT, type PhoneSettingsPatch, type SettingsPage } from '../lib/remote-settings'
import { USAGE_LEVELS, type LayoutMode, type NotchSettings, type UsageLevel } from '../lib/settings'
import { ConfirmStep } from './confirm-sheet'

// Telas dos ajustes do notch no celular (Ajustes › Notch do PC): linhas grandes (alvo de 44 px ou mais, texto de 14 px ou mais), a linha inteira é o toque.
// Cada tela só mostra o valor (já com o que o celular acabou de pedir) e entrega o que mudou por `change`; quem manda ao PC é remote-settings.tsx


export interface PageProps {
  /** os ajustes como o celular os mostra (o do PC com o pedido por cima) */
  settings: NotchSettings
  /** capacidades de verdade do PC (o espelho do celular esconde várias) */
  caps: Capabilities
  /** Modo Jogo ou tela cheia no PC: nada muda */
  locked: boolean
  change: (patch: PhoneSettingsPatch, options?: { confirm?: boolean }) => void
}

const ROW = 'flex min-h-11 w-full items-center gap-3 rounded-xl bg-white/[0.06] px-3 py-2 text-left text-sm text-white transition active:scale-[0.99] disabled:opacity-40'

/** Linha que abre uma tela */
export function PageRow({ page, onOpen }: { page: SettingsPage; onOpen: (page: SettingsPage) => void }) {
  return (
    <button type="button" onClick={() => onOpen(page)} className={ROW}>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{PAGE_TITLE[page]}</span>
        <span className="block truncate text-xs text-white/45">{PAGE_DETAIL[page]}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-white/40" />
    </button>
  )
}

/** Linha com chave: a linha inteira liga e desliga */
export function ToggleRow({ label, detail, on, disabled, onChange }: { label: string; detail?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className={ROW}>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        {detail && <span className="block text-xs text-white/45">{detail}</span>}
      </span>
      <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${on ? 'bg-emerald-400' : 'bg-white/20'}`}>
        <span className={`h-5 w-5 rounded-full bg-white transition ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

/** Linha com opções lado a lado (uma escolhida) */
export function ChoiceRow<T extends string | number>({ label, value, options, disabled, onChange }: { label: string; value: T; options: { value: T; label: string }[]; disabled?: boolean; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5 rounded-xl bg-white/[0.06] px-3 py-2">
      <span className="text-sm font-semibold text-white">{label}</span>
      <div className="flex gap-1.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={value === o.value}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-2 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40 ${value === o.value ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white/85 ring-1 ring-white/15'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Stack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2">{children}</div>
}

export function GeneralPage({ settings, locked, change }: PageProps) {
  return (
    <Stack>
      <ChoiceRow label="Tamanho do notch" value={settings.size} disabled={locked} options={[{ value: 'P', label: 'Pequeno' }, { value: 'M', label: 'Médio' }, { value: 'G', label: 'Grande' }]} onChange={(size) => change({ size })} />
      <ChoiceRow label="Abrir o painel" value={settings.openPanel} disabled={locked} options={[{ value: 'hover', label: 'Passar o mouse' }, { value: 'click', label: 'Clicar' }]} onChange={(openPanel) => change({ openPanel })} />
      <ChoiceRow label="Timer de foco" value={settings.focusMinutes} disabled={locked} options={[{ value: 25, label: '25 min' }, { value: 50, label: '50 min' }]} onChange={(focusMinutes) => change({ focusMinutes: focusMinutes as 25 | 50 })} />
      {settings.packs.work && <ToggleRow label="Avisar reuniões" detail="10 e 2 minutos antes dos eventos da agenda" on={settings.meetingAlerts} disabled={locked} onChange={(meetingAlerts) => change({ meetingAlerts })} />}
    </Stack>
  )
}

/** Texto da confirmação de cada modo (trocar de modo mexe na barra do Windows do PC) */
const MODE_ASK: Record<LayoutMode, { title: string; text: string; ok: string }> = {
  notch: { title: 'Voltar para o Notch no PC?', text: 'O notch fica no topo da tela e a barra do Windows volta como estava. Para trocar de novo, escolha outro modo aqui.', ok: 'Voltar ao Notch' },
  dock: { title: 'Virar Dock no PC?', text: 'O notch vai para a base da tela e a barra do Windows pode sumir. Para voltar, escolha Notch aqui.', ok: 'Virar Dock' },
  both: { title: 'Usar os dois no PC?', text: 'O notch fica no topo e o dock na base, ao mesmo tempo, e a barra do Windows pode sumir. Para voltar, escolha Notch aqui.', ok: 'Usar os dois' },
}

export function LookPage({ settings, caps, locked, change }: PageProps) {
  const [ask, setAsk] = useState<LayoutMode | null>(null)
  const dockOk = can(caps, 'dock')
  if (ask) {
    const text = MODE_ASK[ask]
    return (
      <ConfirmStep
        title={text.title}
        text={text.text}
        cancel="Cancelar"
        ok={text.ok}
        onCancel={() => setAsk(null)}
        onOk={() => {
          change({ layout: ask }, { confirm: true })
          setAsk(null)
        }}
      />
    )
  }
  // "Os dois" só aparece quando o PC sabe abrir a segunda janela (capacidade dockWindow); se já está ligado, continua na lista
  const layout: LayoutMode = settings.layout
  const modes = layoutChoices(layout, { dock: dockOk, dockWindow: canDockWindow(caps) })
  const notchRest = (
    <ChoiceRow label={layout === 'both' ? 'Notch em repouso' : 'Em repouso'} value={settings.variant.notch} disabled={locked} options={[{ value: 'strip', label: 'Faixa' }, { value: 'neko', label: 'Neko' }]} onChange={(notch) => change({ variant: { ...settings.variant, notch } })} />
  )
  const dockRest = (
    <ChoiceRow label={layout === 'both' ? 'Dock em repouso' : 'Em repouso'} value={settings.variant.dock} disabled={locked} options={[{ value: 'full', label: 'Completo' }, { value: 'neko', label: 'Neko' }]} onChange={(dock) => change({ variant: { ...settings.variant, dock } })} />
  )
  return (
    <Stack>
      <ChoiceRow label="Modo" value={layout} disabled={locked} options={modes} onChange={(value) => value !== layout && setAsk(value)} />
      {layout === 'both' ? (
        <>
          {notchRest}
          {dockRest}
        </>
      ) : layout === 'dock' ? (
        dockRest
      ) : (
        notchRest
      )}
      <ToggleRow label="Modo fino" detail="Em repouso, só uma linha no topo; avisos de baixa prioridade somem" on={settings.thin} disabled={locked} onChange={(thin) => change({ thin })} />
    </Stack>
  )
}

export function ClaudePage({ settings, locked, change }: PageProps) {
  const queueOn = settings.modules.queue
  const alerts = settings.usageAlerts
  const toggleLevel = (level: UsageLevel) => {
    const levels = alerts.levels.includes(level) ? alerts.levels.filter((l) => l !== level) : USAGE_LEVELS.filter((l) => l === level || alerts.levels.includes(l))
    change({ usageAlerts: { on: alerts.on, levels } })
  }
  return (
    <Stack>
      <ToggleRow label="Som do Claude" detail="Quando ele termina, pede algo ou o foco acaba" on={settings.sound} disabled={locked} onChange={(sound) => change({ sound })} />
      <ToggleRow label="Oferecer a fila ao terminar" detail={queueOn ? 'Pergunta se roda o próximo prompt da fila' : 'Ligue o módulo Fila para usar'} on={settings.autoQueue && queueOn} disabled={locked || !queueOn} onChange={(autoQueue) => change({ autoQueue })} />
      <ToggleRow label="Avisos de uso" detail="Avisa quando o uso do Claude chega nos níveis abaixo" on={alerts.on} disabled={locked} onChange={(on) => change({ usageAlerts: { on, levels: alerts.levels } })} />
      <div role="group" aria-label="Níveis do aviso de uso" className="flex gap-1.5 rounded-xl bg-white/[0.06] px-3 py-2">
        {USAGE_LEVELS.map((level) => {
          const picked = alerts.levels.includes(level)
          return (
            <button
              key={level}
              type="button"
              aria-pressed={picked}
              disabled={locked || !alerts.on}
              onClick={() => toggleLevel(level)}
              className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40 ${picked ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white/85 ring-1 ring-white/15'}`}
            >
              {level}%
            </button>
          )
        })}
      </div>
    </Stack>
  )
}

export function ModulesPage({ settings, caps, locked, change }: PageProps) {
  return (
    <Stack>
      {MODULES.filter((m) => !PHONE_MODULES_OUT.includes(m.id)).map((m) => {
        const missing = m.capability !== undefined && !can(caps, m.capability)
        return (
          <ToggleRow
            key={m.id}
            label={m.label}
            detail={missing ? `Indisponível: ${missingReason(m, settings.packs) ?? 'este PC não tem o recurso'}` : m.detail}
            on={settings.modules[m.id] && !missing}
            disabled={locked || missing}
            onChange={(on) => change({ modules: { [m.id]: on } })}
          />
        )
      })}
    </Stack>
  )
}
