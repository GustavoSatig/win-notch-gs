import { memo, useContext, useMemo } from 'react'
import { ClosedPill, type ClosedChipsProps, type ItemSlot } from './closed-pill'
import { DockBar } from './dock-bar'
import { CapabilitiesContext } from '../hooks/use-capabilities'
import { ModulesContext } from '../hooks/use-modules'
import { can } from '../lib/capabilities'
import { DOCK_H, DOCK_R, type DockApp, type DockStatus } from '../lib/dock'
import type { AgentRun, SessionAgents } from '../lib/agents'
import type { MediaSession } from '../lib/media'
import { SIZES } from '../lib/notch-modes'
import { NO_LOOK } from '../lib/neko'
import { chipItems, slotsFor, SURFACE_ITEMS, surfacesOf, type ItemSurface } from '../lib/surface-items'
import type { TrayItem } from '../lib/tray'
import type { UsageSource } from '../lib/usage'
import type { NotchSettings } from '../lib/settings'
import type { DockApi } from '../hooks/use-dock'
import type { TrayApi } from '../hooks/use-tray'

// Prévia dos Ajustes › Aparência › O que aparece: o notch em cima e o dock embaixo de uma mini tela, com os MESMOS componentes de verdade (ClosedPill e DockBar),
// dados de exemplo e em escala. Não manda nada ao host (nem recebe cliques: `inert`) e não anima (index.css › .surface-preview)

/** Escala do desenho: o dock completo (~600 px) cabe na largura da página */
const PREVIEW_SCALE = 0.68

const SAMPLE_STATUS: DockStatus = { net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
const SAMPLE_MEDIA: MediaSession = { id: 'preview', app: 'Música', title: 'Música de exemplo', artist: 'Artista', playing: true, canPrev: true, canNext: true, position: 40, duration: 200, positionAt: 0, cover: null, icon: null }
const SAMPLE_USAGE: UsageSource[] = [
  {
    id: 'claude',
    name: 'Claude',
    via: 'cache',
    updatedAt: 0,
    stale: false,
    windows: [
      { id: 'five_hour', label: '5 h', percent: 42, exact: 42, resetsAt: null },
      { id: 'seven_day', label: 'Semana', percent: 18, exact: 18, resetsAt: null },
    ],
  },
]
const SAMPLE_AGENT: AgentRun = {
  id: 'a1', sessionId: 's1', type: 'exemplo', description: 'Agente de exemplo', prompt: '', model: 'sonnet', modelFamily: 'sonnet', effort: '', background: false,
  state: 'running', startedAt: 0, finishedAt: null, durationMs: null, tools: 0, activity: '', summary: '', error: '',
}
const SAMPLE_AGENTS: SessionAgents[] = [{ sessionId: 's1', info: null, agents: [SAMPLE_AGENT, { ...SAMPLE_AGENT, id: 'a2', description: 'Outro agente' }] }]

const app = (key: string, name: string, flags: Partial<DockApp> = {}): DockApp => ({ key, name, icon: null, pinned: true, pinId: key, launchable: true, windows: [], ...flags })
const win = (id: string) => ({ id, title: id, minimized: false, flashing: false })
const SAMPLE_APPS: DockApp[] = [
  app('exe:explorer', 'Explorador de Arquivos', { windows: [win('w1')] }),
  app('exe:browser', 'Navegador', { windows: [win('w2')] }),
  app('exe:code', 'Editor de código', { windows: [win('w3')] }),
  app('exe:chat', 'Conversas'),
  app('exe:music', 'Música'),
]
const SAMPLE_TRAY: TrayItem[] = []

const NOOP = () => {}
const NOOP_ACTIONS = { click: NOOP, launch: NOOP, window: NOOP, pin: NOOP, move: NOOP, jumpOpen: NOOP } as unknown as DockApi['actions']
const SAMPLE_DOCK: DockApi = { apps: SAMPLE_APPS, foreground: 'exe:browser', status: SAMPLE_STATUS, badges: new Map(), launching: {}, actions: NOOP_ACTIONS }
const NOOP_TRAY_ACTIONS = { open: NOOP, menu: NOOP, windows: NOOP } as unknown as TrayApi['actions']
const NO_IMAGES: ReadonlyMap<string, string> = new Map()

/** Os itens da superfície na ordem, já sem os de módulo desligado ou capacidade que falta (é o que o notch de verdade faz) */
function useLiveSlots(settings: NotchSettings, surface: ItemSurface): ItemSlot[] {
  const active = useContext(ModulesContext)
  const capabilities = useContext(CapabilitiesContext)
  const source = { layout: settings.layout, closed: settings.closed, dock: settings.dock, surfaceItems: settings.surfaceItems }
  return slotsFor(source, surface).map(({ id, on }) => {
    const def = SURFACE_ITEMS[id]
    return { id, on: on && (!def.module || active[def.module]) && (!def.caps || can(capabilities, def.caps)) }
  })
}

function chipsFor(settings: NotchSettings, slots: ItemSlot[]): ClosedChipsProps {
  const shown = slots.filter((s) => s.on).map((s) => s.id)
  return {
    slots,
    items: chipItems(shown, settings.closed),
    limit: null,
    limitLabel: 'limite',
    playing: SAMPLE_MEDIA,
    images: NO_IMAGES,
    system: { cpu: 23, ram: 41 },
    power: { pct: 64, plugged: false, charging: false },
    fps: 144,
    queueCount: 2,
    usage: SAMPLE_USAGE,
    agents: SAMPLE_AGENTS,
    focus: null,
  }
}

function NotchPreview({ settings }: { settings: NotchSettings }) {
  const slots = useLiveSlots(settings, 'notch')
  const chips = chipsFor(settings, slots)
  // Sem nenhum item ligado o notch de verdade vira a linha do Modo fino
  const empty = !slots.some((s) => s.on)
  if (empty) return <div data-preview-notch="thin" className="mx-auto rounded-b-[3px] bg-white/30" style={{ width: SIZES.thin.w, height: SIZES.thin.h }} />
  return (
    <div data-preview-notch className="mx-auto w-max min-w-[120px] overflow-hidden rounded-b-[15px] bg-[#0d0d12] ring-1 ring-white/10" style={{ height: SIZES.closed.h }}>
      <ClosedPill {...chips} preview mood="idle" look={NO_LOOK} nekoHint="" game={false} onWidth={NOOP} status={SAMPLE_STATUS} unread={1} onOpenPart={NOOP} />
    </div>
  )
}

function DockPreview({ settings }: { settings: NotchSettings }) {
  const slots = useLiveSlots(settings, 'dock')
  const chips = { ...chipsFor(settings, slots), docked: true }
  return (
    <div data-preview-dock className="mx-auto w-max overflow-hidden bg-[#0d0d12] ring-1 ring-white/10" style={{ height: DOCK_H, borderRadius: DOCK_R }}>
      <DockBar
        preview
        noFixed
        dock={SAMPLE_DOCK}
        options={settings.dock}
        chips={chips}
        mood="idle"
        look={NO_LOOK}
        nekoHint=""
        game={false}
        hoverOpen={false}
        onWidth={NOOP}
        onOpen={NOOP}
        onOpenPart={NOOP}
        onAppMenu={NOOP}
        onAppHover={NOOP}
        onTrayMenu={NOOP}
        trayOpen={false}
        trayIcons={SAMPLE_TRAY}
        trayActions={NOOP_TRAY_ACTIONS}
        unread={1}
        appsModule
      />
    </div>
  )
}

// A mini tela. `inert`: nada nela recebe clique nem foco. As capacidades que fazem o dock mandar mensagens (tecla Win, unidades, selos, miniaturas) ficam desligadas só aqui dentro
export const SurfacePreview = memo(function SurfacePreview({ settings }: { settings: NotchSettings }) {
  const capabilities = useContext(CapabilitiesContext)
  const quiet = useMemo(() => ({ ...capabilities, caps: { ...capabilities.caps, winKey: false, drives: false, dockBadges: false, dockThumbs: false } }), [capabilities])
  const surfaces = surfacesOf(settings.layout)
  return (
    <CapabilitiesContext.Provider value={quiet}>
      <div
        data-surface-preview
        aria-hidden="true"
        inert
        className={`surface-preview relative w-full shrink-0 overflow-hidden rounded-xl bg-white/[0.04] ring-1 ring-white/10 ${surfaces.length > 1 ? 'h-[84px]' : 'h-[52px]'}`}
      >
        {surfaces.includes('notch') && (
          <div className="absolute inset-x-0 top-0 flex justify-center">
            <div className="origin-top" style={{ transform: `scale(${PREVIEW_SCALE})` }}>
              <NotchPreview settings={settings} />
            </div>
          </div>
        )}
        {surfaces.includes('dock') && (
          <div className="absolute inset-x-0 bottom-1.5 flex justify-center">
            <div className="origin-bottom" style={{ transform: `scale(${PREVIEW_SCALE})` }}>
              <DockPreview settings={settings} />
            </div>
          </div>
        )}
      </div>
    </CapabilitiesContext.Provider>
  )
})
