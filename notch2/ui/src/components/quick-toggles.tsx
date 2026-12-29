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
import type { ArrangedItem, ControlItemId } from '../lib/control-layout'
import { GROW } from '../lib/control-size'
import { useReportContent } from '../hooks/use-control-height'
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
  /** as pílulas à mostra (`useConnectionPills`, em hooks/use-connection-pills.ts) */
  pills: ArrangedItem[]
  /** `row` = o grupo "Conexões" (fileiras de pílulas); `tile` = a única conexão à mostra, que sobe para a grade dos blocos e é desenhada como bloco (mesma ação, seta, folha e confirmação) */
  variant?: 'row' | 'tile'
  /** coluna da direita do painel (o DevicePanel cria): as folhas abrem lá, por cima do cartão Sistema, sem cobrir os controles. Sem ela (celular) nenhuma folha abre */
  sheetHost: HTMLElement | null
  /** a pílula VPN abre a tela de VPNs (a pílula inteira abre; nunca liga nem desliga nada). Sem ela (celular) a pílula não aparece */
  onOpenVpn?: () => void
}

// Fileira "Conexões" da aba Controle, em 3 colunas iguais (as mesmas dos blocos de cima): Modo avião, Hotspot (nome da rede, conectados, senha) e Projetar na 1ª fileira; Tailscale e VPN na 2ª.
// Só entra com a capacidade quickSettings (Windows); o host lê o estado enquanto ela está na tela.
// Pílula sem seta = só liga/desliga (Modo avião, Tailscale). Com divisória `│›` = o corpo liga/desliga e a seta abre o detalhe (Hotspot). `›` dentro, sem divisória = a pílula inteira abre (Projetar, VPN)
export function QuickToggles({ edit, pills, variant = 'row', sheetHost, onOpenVpn }: QuickTogglesProps) {
  const tile = variant === 'tile'
  const iconSize = tile ? 16 : 14
  const { state, password, setAirplane, setHotspot, project, requestPassword, clearPassword } = useQuickSettings()
  const [sheet, setSheet] = useState<Sheet>(null)
  const [revealed, setRevealed] = useState(false)
  const canVpn = useCan('vpn')
  const { info: vpnRaw } = useVpn(canVpn)
  const { share } = useScreenShare()
  const vpnInfo = share.on ? maskNames(vpnRaw) : vpnRaw // com o celular vendo a tela, a pílula não diz o nome da conexão
  const vpnItems = vpnInfo.items
  const order = pills.map((p) => p.id)

  const closeSheet = useCallback(() => {
    setSheet(null)
    setRevealed(false)
    clearPassword()
  }, [clearPassword])

  // Entrou na edição com uma folha aberta: ela fecha (na edição o clique é de esconder, não abre nada)
  if (edit.editing && sheet !== null) closeSheet()
  // Folha aberta na coluna da direita: o painel fica na altura cheia (a folha foi desenhada para ela)
  useReportContent('sheet', sheetHost && sheet !== null ? null : undefined)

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
          tile={tile}
          on={Boolean(state?.airplane.on)}
          disabled={!state?.airplane.available}
          icon={<Plane size={iconSize} />}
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
          tile={tile}
          on={false}
          disabled={!display}
          busy={display?.busy}
          icon={<MonitorUp size={iconSize} />}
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
          tile={tile}
          on={Boolean(hotspot?.on)}
          disabled={!hotspot?.available || hotspot.busy}
          busy={hotspot?.busy}
          icon={<Router size={iconSize} />}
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
    if (id === 'tailscale') return <TailscalePill editing={edit.editing} sheetHost={sheetHost} otherSheet={sheet !== null} onAsk={closeSheet} tile={tile} />
    const active = activeVpnCount(vpnItems) > 0
    return (
      <Pill
        part="vpn-toggle"
        tile={tile}
        on={active}
        busy={vpnItems.some((i) => i.state === 'connecting')}
        icon={active ? <ShieldCheck size={iconSize} /> : <Shield size={iconSize} />}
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

  // Folhas na coluna
  const sheets = (
    <>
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

  // A única conexão à mostra, já como bloco da grade (o ControlsCard põe este componente numa vaga da grade)
  if (tile) {
    return (
      <>
        {pill(pills[0].id)}
        {sheets}
      </>
    )
  }

  return (
    <>
      {/* Até 2 fileiras de 3 colunas; uma pílula pode ficar larga (2 colunas) e a fileira incompleta mantém as colunas alinhadas com a de cima. Sem nada largo, o desenho de sempre */}
      <SizedGroup
        group="connections"
        items={pills}
        layout={edit.layout}
        part="quick-toggles"
        grow={GROW.pill}
        render={({ id, hidden }) => (
          <EditSlot edit={edit} group="connections" id={id} hidden={hidden} siblings={order} label={PILL_NAME[id]} className="rounded-full" squareIcon={PILL_SQUARE[id]}>
            {pill(id)}
          </EditSlot>
        )}
      />
      {sheets}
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
  /** desenhada como bloco (a única conexão que subiu para a grade) */
  tile: boolean
}

// Liga e desliga o Tailscale sem abrir o app (sem admin). Desligar com o celular ligado nos Ajustes pede confirmação, numa folha na coluna da direita
function TailscalePill({ editing, sheetHost, otherSheet, onAsk, tile }: TailscalePillProps) {
  const { view, confirming, press, confirm, cancel } = useTailscale()
  // Confirmação aberta na coluna da direita: o painel fica na altura cheia
  useReportContent('tailscale-sheet', sheetHost && confirming && !otherSheet ? null : undefined)
  // Outra folha abriu por cima: a confirmação sai (ela ficaria escondida embaixo)
  useEffect(() => {
    if ((otherSheet || editing) && confirming) cancel()
  }, [otherSheet, editing, confirming, cancel])
  return (
    <>
      <Pill
        part="tailscale-toggle"
        tile={tile}
        on={view.on}
        busy={view.busy}
        disabled={view.next === null}
        icon={<Network size={tile ? 16 : 14} />}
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
  /** desenhada como bloco (44 px, cantos de 16, seta de 16 px) em vez de pílula: é a única conexão à mostra, que subiu para a grade dos blocos */
  tile?: boolean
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

// Pílula de 30 px (rounded-full; cresce com a sobra até 40), a mesma largura de coluna dos blocos de cima. Acesa (branca) = está ligado, nunca "clicável".
// Como bloco (`tile`): as medidas do Tile do cartão de cima (44 px, cresce até 64), com a mesma ação, seta, folha e confirmação.
// O detalhe (conectados, estado, nome da VPN) vai numa 2ª linha pequena: a coluna tem ~114 px e numa linha só ele sumia
function Pill({ part, tile = false, on, disabled, busy, icon, label, detail, title, onClick, onDetail, detailLabel, detailTitle, detailOpen, opensSheet, opensScreen, popup = 'dialog', expanded }: PillProps) {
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
        className={`flex min-w-0 items-center text-left tracking-tight transition disabled:cursor-default disabled:opacity-45 ${FOCUS} ${
          tile ? `min-h-[44px] gap-1 rounded-2xl pl-1.5 ${onDetail ? 'pr-7' : 'pr-2'}` : `min-h-[30px] gap-1.5 rounded-full pl-2.5 ${onDetail ? 'pr-9' : 'pr-2.5'}`
        } ${
          on ? 'bg-white/90 text-black enabled:hover:bg-white' : 'bg-white/[0.06] text-white/80 enabled:hover:bg-white/[0.11]'
        }`}
      >
        <span className="shrink-0">{busy ? <LoaderCircle size={14} className="animate-spin" /> : icon}</span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[11.5px] font-semibold ${tile ? 'leading-tight' : 'leading-[13px]'}`}>{label}</span>
          {detail && <span className={`block truncate font-normal tabular-nums ${tile ? 'text-[11px] leading-tight' : 'text-[10px] leading-[11px]'} ${on ? (tile ? 'text-black/65' : 'text-black/60') : 'text-white/50'}`}>{detail}</span>}
        </span>
        {(opensSheet || opensScreen) && <ChevronRight size={tile ? 16 : 14} className={`shrink-0 ${on ? 'text-black/55' : 'text-white/50'}`} />}
      </button>
      {onDetail && (
        <button
          type="button"
          aria-label={detailLabel}
          aria-expanded={detailOpen}
          title={detailTitle}
          onClick={onDetail}
          className={`absolute inset-y-0 right-0 grid w-7 place-items-center border-l transition ${tile ? 'rounded-r-2xl' : 'rounded-r-full'} ${FOCUS} ${
            on
              ? `border-black/10 text-black/55 hover:bg-white hover:text-black ${detailOpen ? 'bg-white text-black' : ''}`
              : `border-white/10 text-white/55 hover:bg-white/[0.14] hover:text-white ${detailOpen ? 'bg-white/[0.14] text-white' : ''}`
          }`}
        >
          <ChevronRight size={tile ? 16 : 14} />
        </button>
      )}
    </div>
  )
}
