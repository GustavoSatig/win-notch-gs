import { useEffect, useState } from 'react'
import { CircleCheck, Download, FileText, FolderOpen, Hammer, LoaderCircle, Power, RefreshCw, RotateCw, Search, ShieldCheck, Sparkles, SquareTerminal, TriangleAlert, type LucideIcon } from 'lucide-react'
import { DescribedOption, type SettingsPageProps } from './settings-parts'
import { OptionRow } from './option-row'
import { WhatsNewList } from './whats-new'
import { useAbout } from '../hooks/use-about'
import { clearNewsListWanted, newsListWanted } from '../hooks/use-whats-new'
import { useCan } from '../hooks/use-capabilities'
import { send } from '../lib/bridge'
import type { AboutInfo } from '../lib/about'
import { commitLabel, folderLabel, isPackage, updateRow, type UpdateRow, type UpdateTone } from '../lib/about-update'
import type { SettingId } from '../lib/settings-pages'

function Action({
  id,
  icon: Icon,
  label,
  detail,
  onClick,
  danger = false,
  disabled = false,
  tone = 'neutral',
  spin = false,
}: {
  id: SettingId
  icon: LucideIcon
  label: string
  detail: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  tone?: UpdateTone
  spin?: boolean
}) {
  const labelColor = danger || tone === 'error' ? 'text-rose-300' : tone === 'new' || tone === 'ok' ? 'text-emerald-300' : 'text-white/90'
  const iconColor = danger || tone === 'error' ? 'text-rose-300' : tone === 'new' || tone === 'ok' ? 'text-emerald-300' : tone === 'warn' ? 'text-amber-300/80' : 'text-white/55'
  return (
    <button
      type="button"
      data-setting={id}
      disabled={disabled}
      onClick={onClick}
      title={detail}
      className="flex h-[26px] w-full shrink-0 items-center gap-2.5 rounded-xl px-1.5 text-left transition enabled:hover:bg-white/[0.05] enabled:active:scale-[0.99] disabled:opacity-45"
    >
      <span className={`grid size-[22px] shrink-0 place-items-center ${iconColor}`}>
        <Icon size={15} className={spin ? 'animate-spin' : ''} />
      </span>
      <span className={`shrink-0 text-[12.5px] font-medium ${labelColor}`}>{label}</span>
      <span className={`min-w-0 flex-1 truncate text-[11px] ${tone === 'warn' ? 'text-amber-300/70' : 'text-white/45'}`}>{detail}</span>
    </button>
  )
}

function InfoRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 px-1.5">
      <span className="w-[54px] shrink-0 text-[11px] text-white/45">{label}</span>
      <span title={value} className={`min-w-0 flex-1 truncate text-[11.5px] text-white/85 ${mono ? 'font-mono' : ''}`}>
        {value}
      </span>
    </div>
  )
}

// "2026-12-05T01:09:44" (hora local, sem fuso) -> "05/12 01:09"
function formatBuilt(iso: string | null): string {
  if (!iso) return 'sem registro'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

// Ícone da linha de atualizar: o spinner enquanto procura, o visto quando está em dia, o aviso no erro
function updateIcon(row: UpdateRow, pack: boolean, about: AboutInfo | null): LucideIcon {
  if (row.busy) return LoaderCircle
  if (!pack) return row.action === 'update' ? Hammer : Download
  switch (about?.update?.state) {
    case 'current':
      return CircleCheck
    case 'error':
      return TriangleAlert
    case 'available':
      return Download
    default:
      return Search
  }
}

function watchdogDetail(about: AboutInfo | null): string {
  const w = about?.watchdog
  if (!w) return 'Reabre o notch se ele cair com a barra escondida.'
  if (!w.enabled) return 'Desligado: se o notch cair, a barra volta pela borda da tela.'
  if (w.running) return 'Reabre o notch se ele cair (até 3 vezes em 2 min).'
  if (!w.relevant) return 'Só vigia com a barra escondida.'
  return 'Começa a vigiar quando o notch abrir.'
}

// Ajustes › Sobre: versão do notch, o que mudou (a lista abre no lugar da página), API local e manutenção (atualizar, reiniciar, log, vigia)
export function SettingsAbout({ settings, onChange }: SettingsPageProps) {
  const { about, run } = useAbout()
  const canApi = useCan('api') // host sem a API pronta (pasta insegura, Linux): a chave não existe
  const updating = about?.updating ?? false
  const pack = isPackage(about)
  const row = updateRow(about)
  // o cartão "Notch atualizado" e o sino abrem a página já na lista
  const [newsOpen, setNewsOpen] = useState(newsListWanted)
  useEffect(clearNewsListWanted, [])

  if (newsOpen) return <WhatsNewList onBack={() => setNewsOpen(false)} />

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[212px_1fr] gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col justify-between gap-1 py-2.5">
        <div data-setting="about.version" className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 px-1.5 pb-0.5">
            <p className="text-[12.5px] font-semibold text-white/90">Notch 2.0</p>
            <button
              type="button"
              data-setting="about.news"
              onClick={() => setNewsOpen(true)}
              className="flex h-5 shrink-0 items-center gap-1 rounded-full bg-white/[0.08] px-2 text-[11px] font-semibold text-white/80 transition hover:bg-white/[0.14] hover:text-white"
            >
              <Sparkles size={11} />
              O que mudou
            </button>
          </div>
          <InfoRow label="Versão" value={about?.version ?? '—'} />
          <InfoRow label="WebView2" value={about?.webview || '—'} />
          <InfoRow label="Commit" value={commitLabel(about)} mono />
          <InfoRow label="Interface" value={formatBuilt(about?.builtAt ?? null)} />
          <InfoRow label="Pasta" value={folderLabel(about)} />
        </div>
        <DescribedOption
          icon={<ShieldCheck size={15} />}
          label="Vigia"
          detail={watchdogDetail(about)}
          settingId="about.watchdog"
          on={about?.watchdog?.enabled ?? true}
          onToggle={() => run(about?.watchdog?.enabled === false ? 'watchdogOn' : 'watchdogOff')}
        />
      </section>

      <section className="card notch-scroll flex min-h-0 min-w-0 flex-col gap-0.5 overflow-y-auto py-2.5">
        {canApi && (
          <OptionRow
            compact
            icon={<SquareTerminal size={15} />}
            label="API local (scripts e atalhos)"
            detail="Deixa programas do PC (atalhos, KDE Connect, a ponte do celular) pedirem ações ao notch e mostrarem avisos, por arquivo. Não abre porta de rede."
            settingId="about.api"
            on={settings.api.enabled}
            disabled={false}
            onToggle={() => onChange({ ...settings, api: { enabled: !settings.api.enabled } })}
          />
        )}
        {updating && (
          <p className="flex items-center gap-2 px-1.5 pb-1 text-[11.5px] text-emerald-300">
            <LoaderCircle size={13} className="animate-spin" />
            Atualizando… o notch reabre sozinho
          </p>
        )}
        {!updating && about?.updateError && (
          <p className="flex items-center gap-2 px-1.5 pb-1 text-[11px] text-rose-300" title={about.updateError}>
            <TriangleAlert size={13} className="shrink-0" />
            <span className="min-w-0 truncate">Atualização falhou: {about.updateError}</span>
          </p>
        )}
        <Action
          id={pack ? 'about.checkUpdate' : 'about.update'}
          icon={updateIcon(row, pack, about)}
          label={row.label}
          detail={row.detail}
          tone={row.tone}
          spin={row.busy}
          disabled={row.disabled}
          onClick={() => row.action && run(row.action)}
        />
        <Action id="about.restart" icon={RotateCw} label="Reiniciar" detail="Fecha e abre o notch de novo" disabled={updating} onClick={() => run('restart')} />
        <Action id="about.log" icon={FileText} label="Abrir o log" detail="notch2.log no Bloco de Notas" onClick={() => run('openLog')} />
        <Action id="about.data" icon={FolderOpen} label="Pasta de dados" detail="Config, agenda, fixados e fila" onClick={() => run('openData')} />
        <Action id="about.reload" icon={RefreshCw} label="Recarregar interface" detail="Só a tela, sem fechar o programa" onClick={() => window.location.reload()} />
        <Action id="about.quit" icon={Power} label="Fechar notch" detail="Devolve a barra do Windows" onClick={() => send({ type: 'quit' })} danger />
      </section>
    </div>
  )
}
