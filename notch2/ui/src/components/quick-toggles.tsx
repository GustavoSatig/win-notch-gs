import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, LoaderCircle, MonitorUp, Network, Plane, Router, Shield, ShieldCheck } from 'lucide-react'
import { PanelSheet } from './panel-sheet'
import { EditSlot, SizedGroup, type ControlEdit } from './control-edit'
import { DisplaySheetBody, HotspotSheetBody, TailscaleSheetBody } from './quick-sheets'
import { useQuickSettings } from '../hooks/use-quick-settings'
import { useCan } from '../hooks/use-capabilities'
import { useTailscale } from '../hooks/use-tailscale'
import { useVpn } from '../hooks/use-vpn'
import { useScreenShare } from '../hooks/use-screen-share'
import { quickPillIds } from '../lib/central'
import { arrangeGroup, type ControlItemId } from '../lib/control-layout'
import { activeVpnCount, maskNames, vpnPillDetail } from '../lib/vpn'
import { DISPLAY_SHORT, DISPLAY_UNAVAILABLE, hotspotInline, hotspotReasonText } from '../lib/quick-settings'

// Anel de foco do teclado
const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'
const REVEAL_MS = 20000 // a senha do hotspot some da tela sozinha

type Sheet = 'hotspot' | 'display' | null

// Nome de cada pílula nas dicas da edição
const PILL_NAME: Record<string, string> = { airplane: 'Modo avião', hotspot: 'Hotspot', display: 'Projetar', tailscale: 'Tailscale', vpn: 'VPN' }

// O que sobra de uma pílula escondida na edição: só o ícone, num quadradinho da altura da pílula
const PILL_SQUARE: Record<string, ReactNode> = { airplane: <Plane size={14} />, hotspot: <Router size={14} />, display: <MonitorUp size={14} />, tailscale: <Network size={14} />, vpn: <Shield size={14} /> }

interface QuickTogglesProps {
  /** desenho salvo (o que fica escondido e a ordem) e o modo de edição */
  edit: ControlEdit
  /** coluna da direita do painel (o DevicePanel cria): as folhas abrem lá, por cima do cartão Sistema, sem cobrir os controles. Sem ela (celular) nenhuma folha abre */
  sheetHost: HTMLElement | null
  /** a pílula VPN abre a tela de VPNs (a pílula inteira abre; nunca liga nem desliga nada). Sem ela (celular) a pílula não aparece */
  onOpenVpn?: () => void
}

// Fileira "Conexões" da aba Controle, em 3 colunas iguais (as mesmas dos blocos de cima): Modo avião, Hotspot (nome da rede, conectados, senha) e Projetar na 1ª fileira; Tailscale e VPN na 2ª.
// Só entra com a capacidade quickSettings (Windows); o host lê o estado enquanto ela está na tela.
// Pílula sem seta = só liga/desliga (Modo avião, Tailscale). Com divisória `│›` = o corpo liga/desliga e a seta abre o detalhe (Hotspot). `›` dentro, sem divisória = a pílula inteira abre (Projetar, VPN)
export function QuickToggles({ edit, sheetHost, onOpenVpn }: QuickTogglesProps) {
  const { state, password, setAirplane, setHotspot, project, requestPassword, clearPassword } = useQuickSettings()
  const [sheet, setSheet] = useState<Sheet>(null)
  const [revealed, setRevealed] = useState(false)
  const canTailscale = useCan('tailscale') // sem o tailscale.exe a chave não aparece
  const canVpn = useCan('vpn')
  const { info: vpnRaw } = useVpn(canVpn) // o host só lê as placas enquanto esta fileira (ou a tela de VPNs) está na tela
  const { share } = useScreenShare()
  const vpnInfo = share.on ? maskNames(vpnRaw) : vpnRaw // com o celular vendo a tela, a pílula não diz o nome da conexão
  const vpnItems = vpnInfo.items
  const showVpn = canVpn && Boolean(onOpenVpn) && vpnInfo.available && vpnItems.length > 0 // sem nenhuma VPN na máquina a pílula não aparece
  const ids = quickPillIds({ quick: true, tailscale: canTailscale, vpn: showVpn }) // este componente só monta com quickSettings

  // O desenho salvo manda na ordem e no que fica escondido; o que a máquina não tem (`ids`) continua sumindo, também na edição
  const pills = arrangeGroup('connections', ids, edit.layout, edit.editing)
  const order = pills.map((p) => p.id)

  const closeSheet = useCallback(() => {
    setSheet(null)
    setRevealed(false)
    clearPassword()
  }, [clearPassword])

  // Entrou na edição com uma folha aberta: ela fecha (na edição o clique é de esconder, não abre nada)
  if (edit.editing && sheet !== null) closeSheet()

  // Senha à mostra: esconde sozinha depois de um tempo
  useEffect(() => {
    if (!revealed) return
    const timer = window.setTimeout(() => {
      setRevealed(false)
      clearPassword()
    }, REVEAL_MS)
    return () => window.clearTimeout(timer)
  }, [revealed, clearPassword])

  const toggleSheet = (which: Exclude<Sheet, null>) => {
    if (sheet === which) closeSheet()
    else {
      setRevealed(false)
      clearPassword()
      setSheet(which)
    }
  }
  const togglePassword = () => {
    if (revealed) {
      setRevealed(false)
      clearPassword()
    } else {
      setRevealed(true)
      requestPassword()
    }
  }

  const hotspot = state?.hotspot
  const display = state?.display
  const displayDetail = display?.busy ? 'Aplicando…' : display?.mode && display.available ? DISPLAY_SHORT[display.mode] : ''

  const pill = (id: ControlItemId) => {
    if (id === 'airplane') {
      return (
        <Pill
          part="airplane-toggle"
          on={Boolean(state?.airplane.on)}
          disabled={!state?.airplane.available}
          icon={<Plane size={14} />}
          label="Modo avião"
          title={state ? `Modo avião: ${state.airplane.on ? 'ligado' : 'desligado'}` : 'Modo avião'}
          onClick={() => state && setAirplane(!state.airplane.on)}
        />
      )
    }
    if (id === 'display') {
      return (
        <Pill
          part="display-toggle"
          on={false}
          disabled={!display}
          busy={display?.busy}
          icon={<MonitorUp size={14} />}
          label="Projetar"
          detail={displayDetail}
          title={display ? (display.available ? 'Projetar a tela' : `Projetar: ${DISPLAY_UNAVAILABLE}`) : 'Projetar a tela'}
          opensSheet
          popup="menu"
          expanded={sheet === 'display'}
          onClick={() => toggleSheet('display')}
        />
      )
    }
    if (id === 'hotspot') {
      return (
        <Pill
          part="hotspot-toggle"
          on={Boolean(hotspot?.on)}
          disabled={!hotspot?.available || hotspot.busy}
          busy={hotspot?.busy}
          icon={<Router size={14} />}
          label="Hotspot"
          detail={hotspot ? hotspotInline(hotspot) : ''}
          title={hotspot ? `Hotspot: ${hotspot.reason ? hotspotReasonText(hotspot.reason) : hotspot.on ? 'ligado' : 'desligado'}` : 'Hotspot'}
          onClick={() => hotspot && setHotspot(!hotspot.on)}
          onDetail={() => toggleSheet('hotspot')}
          detailLabel="Hotspot: detalhes"
          detailTitle="Hotspot: rede, conectados e senha"
          detailOpen={sheet === 'hotspot'}
        />
      )
    }
    if (id === 'tailscale') return <TailscalePill editing={edit.editing} sheetHost={sheetHost} otherSheet={sheet !== null} onAsk={closeSheet} />
    const active = activeVpnCount(vpnItems) > 0
    return (
      <Pill
        part="vpn-toggle"
        on={active}
        busy={vpnItems.some((i) => i.state === 'connecting')}
        icon={active ? <ShieldCheck size={14} /> : <Shield size={14} />}
        label="VPN"
        detail={vpnPillDetail(vpnItems, vpnInfo.connections)}
        title={`VPN: ${vpnPillDetail(vpnItems, vpnInfo.connections)}`}
        opensScreen
        onClick={() => {
          closeSheet()
          onOpenVpn?.()
        }}
      />
    )
  }

  if (!pills.length) return null // tudo escondido: nem a fileira nem o título "Conexões" (o DevicePanel esconde a caixa sem ela)

  return (
    <>
      {/* Até 2 fileiras de 3 colunas; uma pílula pode ficar larga (2 colunas) e a fileira incompleta mantém as colunas alinhadas com a de cima. Sem nada largo, o desenho de sempre */}
      <SizedGroup
        group="connections"
        items={pills}
        layout={edit.layout}
        part="quick-toggles"
        render={({ id, hidden }) => (
          <EditSlot edit={edit} group="connections" id={id} hidden={hidden} siblings={order} label={PILL_NAME[id]} className="rounded-full" squareIcon={PILL_SQUARE[id]}>
            {pill(id)}
          </EditSlot>
        )}
      />

      {/* Folhas na coluna da direita (por cima do cartão Sistema): ‹, Esc, o mesmo botão ou outra folha fecham */}
      {sheetHost && sheet === 'hotspot' && hotspot &&
        createPortal(
          <PanelSheet title="Zona Wi-Fi" onClose={closeSheet}>
            <HotspotSheetBody hotspot={hotspot} revealed={revealed} password={password} onTogglePassword={togglePassword} onToggle={() => setHotspot(!hotspot.on)} />
          </PanelSheet>,
          sheetHost,
        )}
      {sheetHost && sheet === 'display' && display &&
        createPortal(
          <PanelSheet title="Projetar" onClose={closeSheet}>
            <DisplaySheetBody
              display={display}
              onPick={(mode) => {
                closeSheet()
                project(mode)
              }}
            />
          </PanelSheet>,
          sheetHost,
        )}
    </>
  )
}

interface TailscalePillProps {
  /** modo de edição: a confirmação aberta fecha */
  editing: boolean
  sheetHost: HTMLElement | null
  /** outra folha (Hotspot ou Projetar) está aberta */
  otherSheet: boolean
  /** a chave foi apertada: fecha a outra folha */
  onAsk: () => void
}

// Liga e desliga o Tailscale sem abrir o app (sem admin). Desligar com o celular ligado nos Ajustes pede confirmação, numa folha na coluna da direita
function TailscalePill({ editing, sheetHost, otherSheet, onAsk }: TailscalePillProps) {
  const { view, confirming, press, confirm, cancel } = useTailscale()
  // Outra folha abriu por cima: a confirmação sai (ela ficaria escondida embaixo)
  useEffect(() => {
    if ((otherSheet || editing) && confirming) cancel()
  }, [otherSheet, editing, confirming, cancel])
  return (
    <>
      <Pill
        part="tailscale-toggle"
        on={view.on}
        busy={view.busy}
        disabled={view.next === null}
        icon={<Network size={14} />}
        label="Tailscale"
        detail={view.label}
        title={`Tailscale: ${view.hint}`}
        onClick={() => {
          if (confirming) cancel()
          else {
            onAsk()
            press()
          }
        }}
      />
      {sheetHost && confirming && !otherSheet &&
        createPortal(
          <PanelSheet title="Desligar o Tailscale" onClose={cancel}>
            <TailscaleSheetBody onCancel={cancel} onConfirm={confirm} />
          </PanelSheet>,
          sheetHost,
        )}
    </>
  )
}

interface PillProps {
  /** data-part do invólucro: o corpo da pílula é o 1º `button` dentro dele */
  part: string
  on: boolean
  disabled?: boolean
  busy?: boolean
  icon: ReactNode
  label: string
  detail?: string
  title: string
  onClick: () => void
  /** segmento `›` (28 px, com divisória) que abre o detalhe: o corpo só liga e desliga */
  onDetail?: () => void
  detailLabel?: string
  detailTitle?: string
  detailOpen?: boolean
  /** a pílula inteira abre uma folha (Projetar): `›` dentro, sem divisória, nunca liga nem desliga direto, sem aria-pressed */
  opensSheet?: boolean
  /** a pílula inteira abre uma tela (VPN): `›` dentro, sem divisória, nunca liga nem desliga, sem aria-pressed nem aria-haspopup */
  opensScreen?: boolean
  /** o que a folha é, para leitores de tela: lista de opções (Projetar) ou caixa de diálogo (padrão) */
  popup?: 'menu' | 'dialog'
  expanded?: boolean
}

// Pílula de 30 px (rounded-full), a mesma largura de coluna dos blocos de cima. Acesa (branca) = está ligado, nunca "clicável".
// O detalhe (conectados, estado, nome da VPN) vai numa 2ª linha pequena: a coluna tem ~114 px e numa linha só ele sumia
function Pill({ part, on, disabled, busy, icon, label, detail, title, onClick, onDetail, detailLabel, detailTitle, detailOpen, opensSheet, opensScreen, popup = 'dialog', expanded }: PillProps) {
  return (
    <div className="relative grid min-w-0" data-part={part}>
      <button
        type="button"
        disabled={disabled}
        title={title}
        aria-label={label}
        aria-pressed={opensSheet || opensScreen ? undefined : on}
        aria-haspopup={opensSheet ? popup : undefined}
        aria-expanded={opensSheet ? expanded : undefined}
        onClick={onClick}
        className={`flex h-[30px] min-w-0 items-center gap-1.5 rounded-full pl-2.5 text-left tracking-tight transition disabled:cursor-default disabled:opacity-45 ${FOCUS} ${onDetail ? 'pr-9' : 'pr-2.5'} ${
          on ? 'bg-white/90 text-black enabled:hover:bg-white' : 'bg-white/[0.06] text-white/80 enabled:hover:bg-white/[0.11]'
        }`}
      >
        <span className="shrink-0">{busy ? <LoaderCircle size={14} className="animate-spin" /> : icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11.5px] leading-[13px] font-semibold">{label}</span>
          {detail && <span className={`block truncate text-[10px] leading-[11px] font-normal tabular-nums ${on ? 'text-black/60' : 'text-white/50'}`}>{detail}</span>}
        </span>
        {(opensSheet || opensScreen) && <ChevronRight size={14} className={`shrink-0 ${on ? 'text-black/55' : 'text-white/50'}`} />}
      </button>
      {onDetail && (
        <button
          type="button"
          aria-label={detailLabel}
          aria-expanded={detailOpen}
          title={detailTitle}
          onClick={onDetail}
          className={`absolute inset-y-0 right-0 grid w-7 place-items-center rounded-r-full border-l transition ${FOCUS} ${
            on
              ? `border-black/10 text-black/55 hover:bg-white hover:text-black ${detailOpen ? 'bg-white text-black' : ''}`
              : `border-white/10 text-white/55 hover:bg-white/[0.14] hover:text-white ${detailOpen ? 'bg-white/[0.14] text-white' : ''}`
          }`}
        >
          <ChevronRight size={14} />
        </button>
      )}
    </div>
  )
}
