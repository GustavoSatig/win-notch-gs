import { Download, FileText, FolderOpen, Hammer, LoaderCircle, Power, RefreshCw, RotateCw, ShieldCheck, SquareTerminal, TriangleAlert, type LucideIcon } from 'lucide-react'
import { DescribedOption, type SettingsPageProps } from './settings-parts'
import { OptionRow } from './option-row'
import { useAbout } from '../hooks/use-about'
import { useCan } from '../hooks/use-capabilities'
import { send } from '../lib/bridge'
import type { AboutInfo } from '../lib/about'
import type { SettingId } from '../lib/settings-pages'

function Action({
  id,
  icon: Icon,
  label,
  detail,
  onClick,
  danger = false,
  disabled = false,
}: {
  id: SettingId
  icon: LucideIcon
  label: string
  detail: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      data-setting={id}
      disabled={disabled}
      onClick={onClick}
      title={detail}
      className="flex h-[26px] w-full shrink-0 items-center gap-2.5 rounded-xl px-1.5 text-left transition enabled:hover:bg-white/[0.05] enabled:active:scale-[0.99] disabled:opacity-45"
    >
      <span className={`grid size-[22px] shrink-0 place-items-center ${danger ? 'text-rose-300' : 'text-white/55'}`}>
        <Icon size={15} />
      </span>
      <span className={`shrink-0 text-[12.5px] font-medium ${danger ? 'text-rose-300' : 'text-white/90'}`}>{label}</span>
      <span className="min-w-0 flex-1 truncate text-[11px] text-white/45">{detail}</span>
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

function pullDetail(about: AboutInfo | null): { text: string; allowed: boolean } {
  const git = about?.git
  if (!git || !git.repo) return { text: 'Esta pasta não é um repositório git', allowed: false }
  if (git.clean === null || git.upstream === null) return { text: 'Conferindo o repositório…', allowed: false }
  if (!git.clean) return { text: 'Há alterações no repositório: não puxo', allowed: false }
  if (!git.upstream) return { text: 'A branch não tem upstream', allowed: false }
  return { text: 'git pull --ff-only e recompila', allowed: true }
}

function watchdogDetail(about: AboutInfo | null): string {
  const w = about?.watchdog
  if (!w) return 'Reabre o notch se ele cair com a barra escondida.'
  if (!w.enabled) return 'Desligado: se o notch cair, a barra volta pela borda da tela.'
  if (w.running) return 'Reabre o notch se ele cair (até 3 vezes em 2 min).'
  if (!w.relevant) return 'Só vigia com a barra escondida.'
  return 'Começa a vigiar quando o notch abrir.'
}

// Ajustes › Sobre: versão do notch, API local e manutenção (atualizar, reiniciar, log, vigia)
export function SettingsAbout({ settings, onChange }: SettingsPageProps) {
  const { about, run } = useAbout()
  const canApi = useCan('api') // host sem a API pronta (pasta insegura, Linux): a chave não existe
  const updating = about?.updating ?? false
  const pull = pullDetail(about)

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[212px_1fr] gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col justify-between gap-1 py-2.5">
        <div data-setting="about.version" className="flex flex-col gap-1">
          <p className="px-1.5 pb-0.5 text-[12.5px] font-semibold text-white/90">Notch 2.0</p>
          <InfoRow label="Versão" value={about?.version ?? '—'} />
          <InfoRow label="WebView2" value={about?.webview || '—'} />
          <InfoRow label="Commit" value={about?.commit ? `${about.commit.slice(0, 7)}${about.branch ? ` · ${about.branch}` : ''}` : 'sem git'} mono />
          <InfoRow label="Interface" value={formatBuilt(about?.builtAt ?? null)} />
          <InfoRow label="Pasta" value={about?.root ?? '—'} />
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
            detail="Deixa programas do PC (atalhos, KDE Connect, a ponte do celular) pedirem ações ao notch por arquivo. Não abre porta de rede."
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
        <Action id="about.update" icon={Hammer} label="Recompilar e reabrir" detail="Refaz a interface e abre de novo" disabled={updating} onClick={() => run('update')} />
        <Action id="about.pull" icon={Download} label="Puxar do GitHub" detail={pull.text} disabled={updating || !pull.allowed} onClick={() => run('pullUpdate')} />
        <Action id="about.restart" icon={RotateCw} label="Reiniciar" detail="Fecha e abre o notch de novo" disabled={updating} onClick={() => run('restart')} />
        <Action id="about.log" icon={FileText} label="Abrir o log" detail="notch2.log no Bloco de Notas" onClick={() => run('openLog')} />
        <Action id="about.data" icon={FolderOpen} label="Pasta de dados" detail="Config, agenda, fixados e fila" onClick={() => run('openData')} />
        <Action id="about.reload" icon={RefreshCw} label="Recarregar interface" detail="Só a tela, sem fechar o programa" onClick={() => window.location.reload()} />
        <Action id="about.quit" icon={Power} label="Fechar notch" detail="Devolve a barra do Windows" onClick={() => send({ type: 'quit' })} danger />
      </section>
    </div>
  )
}
