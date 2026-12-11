import { useEffect, useState, type ReactNode } from 'react'
import { BellDot, Check, ListChecks, Pin } from 'lucide-react'
import { PanelSheet } from './panel-sheet'
import { SettingsLink } from './settings-parts'
import { useDockNotifList } from '../hooks/use-dock-notif-list'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { badgeLabel } from '../lib/dock-badge'
import { notifAppLabel, notifChipLabel, notifChipUrgent, notifTargetName, type NotifApp, type NotifList } from '../lib/dock-notif-map'

const TRAIL = 'Ajustes › Dock'
const FULL_HINT = 'Limite de 50 ajustes: desfaça algum.'
const SECONDARY = 'h-6 shrink-0 rounded-lg bg-white/[0.06] px-2 text-[11px] text-white/80 transition enabled:hover:bg-white/[0.12] disabled:opacity-40'

// Pílula da linha: "N sem ícone" (âmbar) quando há app pendente sem ícone, "Apps" (neutro) quando há algo para mostrar.
// Só existe com o layout Dock: é ela que assina a lista do host (com o dock fora da tela não há o que ler)
function NotifAppsPill() {
  const { list } = useDockNotifList()
  const label = notifChipLabel(list)
  if (!label) return null
  const urgent = notifChipUrgent(list)
  return (
    <span
      data-notif-chip
      className={`h-[18px] shrink-0 rounded-full px-2 text-[10.5px] leading-[18px] font-medium whitespace-nowrap ${urgent ? 'bg-amber-300/15 text-amber-200' : 'bg-white/[0.06] text-white/60'}`}
    >
      {label}
    </span>
  )
}

// Linha-atalho "Notificações por app ›" (abaixo de "Notificações no selo"): abre a folha. watch = layout Dock (só ele assina a lista)
export function NotifAppsLink({ onOpen, watch }: { onOpen: () => void; watch: boolean }) {
  return <SettingsLink icon={<ListChecks size={15} />} label="Notificações por app" detail="Ícone do selo por app" settingId="dock.notifApps" badge={watch ? <NotifAppsPill /> : undefined} onOpen={onOpen} />
}

// Linha de um app: ícone do dock (ou sino), nome, o que acontece com ele e o número pendente; os botões ficam ao lado
function AppRow({ app, list, icons, children, onOpen }: { app: NotifApp; list: NotifList; icons: ReadonlyMap<string, string>; children?: ReactNode; onOpen?: () => void }) {
  const label = notifAppLabel(app)
  const targetName = notifTargetName(list, app.target)
  const targetIcon = list.targets.find((t) => t.key === app.target)?.icon
  const icon = targetIcon ? icons.get(targetIcon) : undefined
  let detail: ReactNode = null
  if (app.state === 'auto') detail = `→ ${targetName ?? 'app do dock'} · automático`
  else if (app.state === 'mapped') detail = targetName ? `→ ${targetName}` : '→ app fora do dock agora'
  else if (app.state === 'forgotten') detail = 'esquecido'
  else if (app.name) detail = <span className="font-mono text-white/35">{app.id}</span>
  const body = (
    <>
      <span className="grid size-6 shrink-0 place-items-center">
        {icon ? <img src={icon} alt="" className="size-5 object-contain" draggable={false} /> : <BellDot size={15} className="text-white/40" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-medium text-white/90">{label}</span>
        {detail && <span className="block truncate text-[10px] text-white/45">{detail}</span>}
      </span>
      {app.count > 0 && (
        <span
          title={`${app.count} ${app.count === 1 ? 'notificação pendente' : 'notificações pendentes'}`}
          className="grid h-[16px] min-w-[16px] shrink-0 place-items-center rounded-full bg-rose-500 px-1 text-[10px] leading-none font-bold text-white tabular-nums"
        >
          {badgeLabel(app.count)}
        </span>
      )}
    </>
  )
  const title = app.name && app.name !== app.id ? `${app.name}\n${app.id}` : app.id
  return (
    <li data-notif-row={app.state} className="flex items-center gap-1.5 rounded-xl px-1 py-[3px] transition hover:bg-white/[0.04]">
      {onOpen ? (
        <button type="button" title={title} onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none">
          {body}
        </button>
      ) : (
        <div title={title} className="flex min-w-0 flex-1 items-center gap-2">
          {body}
        </div>
      )}
      {children}
    </li>
  )
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-1.5">
    <h3 className="px-1 pb-0.5 text-[10.5px] font-semibold tracking-wide text-white/40 uppercase">{title}</h3>
    <ul className="space-y-px">{children}</ul>
  </section>
)

// Folha "Notificações por app": quem tem notificação pendente, a quem o selo vai e o ajuste manual (associar, esquecer, trocar, desfazer, fixar)
export function DockNotifSheet({ onClose }: { onClose: () => void }) {
  const { list, map, forget, reset, pin } = useDockNotifList()
  const icons = useAppIcons()
  const [picking, setPicking] = useState<string | null>(null) // id do app que escolhe o alvo (passo "escolher o app")

  const targetIcons = list?.targets.map((t) => t.icon).join('|') ?? ''
  useEffect(() => {
    requestAppIcons(list?.targets.map((t) => t.icon) ?? [])
    // só quando a lista de ícones muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIcons])

  const footer = 'Só o nome do app e o número. O texto das notificações nunca é lido.'
  const subtitle = 'Em qual ícone do dock cada app mostra o selo'
  if (!list) {
    return (
      <PanelSheet title="Notificações por app" subtitle={subtitle} trail={TRAIL} backTo="Dock" onClose={onClose} footer={footer}>
        <p className="px-1 py-2 text-[11px] text-white/40">Carregando…</p>
      </PanelSheet>
    )
  }

  const picked = picking === null ? null : list.apps.find((a) => a.id === picking)
  if (picked) {
    const trade = picked.state === 'mapped' || picked.state === 'auto'
    return (
      <PanelSheet title={trade ? 'Trocar o ícone do selo' : 'Associar a…'} subtitle={notifAppLabel(picked)} onClose={onClose} onBack={() => setPicking(null)} footer={footer}>
        <ul className="space-y-px" data-notif-sheet="pick">
          {list.targets.map((t) => {
            const current = t.key === picked.target
            const icon = t.icon ? icons.get(t.icon) : undefined
            return (
              <li key={t.key}>
                <button
                  type="button"
                  data-notif-pick={t.key}
                  onClick={() => {
                    map(picked.id, t.key)
                    setPicking(null)
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-1.5 py-[3px] text-left transition hover:bg-white/[0.07] ${current ? 'bg-white/[0.06]' : ''}`}
                >
                  <span className="grid size-6 shrink-0 place-items-center">{icon ? <img src={icon} alt="" className="size-5 object-contain" draggable={false} /> : <BellDot size={15} className="text-white/35" />}</span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90">{t.name || t.key}</span>
                  {current && <Check size={14} className="shrink-0 text-emerald-300" />}
                </button>
              </li>
            )
          })}
          {list.targets.length === 0 && <li className="px-2 py-2 text-[11px] text-white/40">Nenhum app no dock agora.</li>}
        </ul>
      </PanelSheet>
    )
  }

  // Sem leitura (Modo Jogo, tela cheia, dock fora da tela): só o que você ajustou, com "Desfazer"
  const unmatched = list.available ? list.apps.filter((a) => a.state === 'unmatched') : []
  const auto = list.available ? list.apps.filter((a) => a.state === 'auto') : []
  const adjusted = list.apps.filter((a) => a.state === 'mapped' || a.state === 'forgotten')
  const canChange = list.available
  return (
    <PanelSheet title="Notificações por app" subtitle={subtitle} trail={TRAIL} backTo="Dock" onClose={onClose} footer={footer}>
      <div data-notif-sheet="list" data-notif-available={list.available}>
        {!list.available && <p className="px-1 pb-1.5 text-[11px] leading-snug text-amber-200/80">Sem leitura agora (Modo Notch, Modo Jogo ou dock fora da tela). O que você ajustou continua valendo.</p>}
        {unmatched.length > 0 && (
          <Group title="Sem ícone no dock">
            {unmatched.map((app) => (
              <AppRow key={app.id} app={app} list={list} icons={icons} onOpen={list.full ? undefined : () => setPicking(app.id)}>
                {app.pinnable && (
                  <button type="button" title="Fixa o app no dock" onClick={() => pin(app.id)} className={`${SECONDARY} flex items-center gap-1`}>
                    <Pin size={11} />
                    Fixar no dock
                  </button>
                )}
                <button type="button" disabled={list.full} title={list.full ? FULL_HINT : undefined} onClick={() => setPicking(app.id)} className={SECONDARY}>
                  Associar a…
                </button>
                <button type="button" disabled={list.full} title={list.full ? FULL_HINT : 'Para de listar e nunca mostra selo desse app'} onClick={() => forget(app.id)} className={SECONDARY}>
                  Esquecer
                </button>
              </AppRow>
            ))}
            <li className="px-1.5 pt-0.5 pb-1 text-[10.5px] leading-snug text-white/40">Para aparecer, o app precisa estar no dock: fixe ele (aba Apps) ou abra o app.</li>
          </Group>
        )}
        {auto.length > 0 && (
          <Group title="No dock">
            {auto.map((app) => (
              <AppRow key={app.id} app={app} list={list} icons={icons} onOpen={list.full ? undefined : () => setPicking(app.id)}>
                {/* trocar o casamento automático cria um ajuste novo: com o mapa cheio não cabe */}
                <button type="button" disabled={list.full} title={list.full ? FULL_HINT : undefined} onClick={() => setPicking(app.id)} className={SECONDARY}>
                  Trocar…
                </button>
              </AppRow>
            ))}
          </Group>
        )}
        {adjusted.length > 0 && (
          <Group title="Ajustados por você">
            {adjusted.map((app) => (
              <AppRow key={app.id} app={app} list={list} icons={icons} onOpen={canChange && app.state === 'mapped' ? () => setPicking(app.id) : undefined}>
                {canChange && app.state === 'mapped' && (
                  <button type="button" onClick={() => setPicking(app.id)} className={SECONDARY}>
                    Trocar…
                  </button>
                )}
                <button type="button" onClick={() => reset(app.id)} className={SECONDARY}>
                  Desfazer
                </button>
              </AppRow>
            ))}
          </Group>
        )}
        {unmatched.length + auto.length + adjusted.length === 0 && <p className="px-1 py-2 text-[11px] text-white/40">Nenhum app com notificação agora.</p>}
      </div>
    </PanelSheet>
  )
}
