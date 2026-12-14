import { Bell, Gauge, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { OptionRow } from './option-row'
import { UsageBar } from './usage-chip'
import { SettingsLink, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { UsageDiagnosis } from './usage-diagnosis'
import { useIntegration } from '../hooks/use-integration'
import { useTypingField } from '../hooks/use-typing-field'
import type { UsageApi } from '../hooks/use-usage'
import { revealSetting } from '../lib/reveal-setting'
import type { SettingsPage } from '../lib/settings-pages'
import { USAGE_ACCOUNT_LABEL_MAX, USAGE_ACCOUNTS_MAX, USAGE_LEVELS, type NotchSettings, type UsageLevel } from '../lib/settings'
import { formatAgoShort, TONE_COLOR } from '../lib/integration'
import { loginWarning, REFRESH_LOCK_MS, refreshButton, refreshStatusText, type UsageRefreshState } from '../lib/usage-refresh'
import { forecastColor, forecastText, forecastTitle, formatReturn, isClaudeSource, levelColor, type StatusLineState, type UsageSource, type UsageVia } from '../lib/usage'

const noTyping = () => {}

interface StateView {
  title: string
  detail: string
  color: string
}

// Como a status line do Claude Code está, em palavras
function describeState(status: StatusLineState | null): StateView {
  switch (status?.state) {
    case 'ours':
      return { title: 'Instalada', detail: 'Lê o uso a cada resposta do Claude Code.', color: '#34D399' }
    case 'chained':
      return { title: 'Instalada, junto com a sua anterior', detail: 'Roda a sua de antes e lê o uso por ela.', color: '#34D399' }
    case 'other':
      return { title: 'Você já usa outra status line', detail: status.detail ?? '', color: '#FBBF24' }
    case 'none':
      return { title: 'Não instalada', detail: 'Sem ela o notch não lê o uso do limite.', color: '#A1A1AA' }
    case 'error':
      return { title: 'Não dá para instalar agora', detail: status.detail ?? 'Erro ao ler o settings.json', color: '#F87171' }
    default:
      return { title: 'Verificando…', detail: '', color: '#A1A1AA' }
  }
}

// De onde veio a leitura, em palavras
function viaText(via: UsageVia, ageMs: number): string {
  if (via === 'cache') return `via Claude Code · ${formatAgoShort(ageMs)}`
  if (via === 'desktop') return `via Claude Desktop · ${formatAgoShort(ageMs)}`
  return 'via status line'
}

// "Nome desta conta" no cartão de cada conta do Claude (só com 2 ou mais contas). Campo de texto dos Ajustes (foco pelo useTypingField);
// grava ao sair do campo ou no Enter (Esc desfaz), não a cada tecla. Vazio volta ao nome padrão (o plano ou "Conta N"). Quem usa dá a `key` com o nome salvo:
// o campo recomeça do nome salvo quando ele muda por fora (a configuração chega do host)
function AccountNameField({ source, settings, onChange, onTyping }: { source: UsageSource; settings: NotchSettings; onChange: (next: NotchSettings) => void; onTyping: (typing: boolean) => void }) {
  const key = source.account ?? ''
  const saved = settings.usageAccounts[key] ?? ''
  const [draft, setDraft] = useState(saved)
  const typing = useTypingField(onTyping)
  const undo = useRef(false)

  const commit = () => {
    const label = draft.trim().slice(0, USAGE_ACCOUNT_LABEL_MAX)
    setDraft(label)
    if (label === saved) return
    const next = { ...settings.usageAccounts }
    if (label) {
      if (!(key in next) && Object.keys(next).length >= USAGE_ACCOUNTS_MAX) return
      next[key] = label
    } else delete next[key]
    onChange({ ...settings, usageAccounts: next })
  }

  return (
    <label data-setting="usage.accounts" className="flex h-5 items-center gap-1.5 text-[10.5px] text-white/40" title="Como esta conta aparece no chip, na dica e nos avisos de uso">
      <span className="shrink-0">Nome desta conta</span>
      <input
        type="text"
        value={draft}
        maxLength={USAGE_ACCOUNT_LABEL_MAX}
        placeholder={source.defaultLabel}
        aria-label="Nome desta conta"
        spellCheck={false}
        autoComplete="off"
        onFocus={typing.onFocus}
        onBlur={() => {
          typing.onBlur()
          if (undo.current) {
            undo.current = false
            setDraft(saved)
          } else commit()
        }}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          else if (event.key === 'Escape' && draft !== saved) {
            event.preventDefault()
            event.stopPropagation()
            undo.current = true
            event.currentTarget.blur()
          }
        }}
        className="h-5 min-w-0 flex-1 rounded-md bg-white/[0.07] px-1.5 text-[11px] font-medium text-white outline-none transition placeholder:text-white/30 focus:bg-white/[0.12]"
      />
    </label>
  )
}

// Relógio do botão: o `now` do hook anda de minuto em minuto, então um aviso a mais na hora em que a espera de 60 s depois da última consulta acaba
function useLockClock(lastTryAt: number | null, now: number): number {
  const [clock, setClock] = useState(now)
  useEffect(() => {
    if (lastTryAt === null) return
    const left = lastTryAt + REFRESH_LOCK_MS - Date.now()
    const timer = window.setTimeout(() => setClock(Date.now()), Math.max(left, 0) + 100)
    return () => window.clearTimeout(timer)
  }, [lastTryAt])
  return Math.max(now, clock)
}

// Consulta do uso ao vivo (só com host que manda usageRefreshState): chave, botão "Atualizar agora", estado em palavras e aviso de login perto de vencer.
// O texto longo fica à vista porque o cartão rola por dentro; a chave é compacta (a explicação também vai na dica)
function RefreshBlock({ refresh, settings, onChange, onRefresh, now }: { refresh: UsageRefreshState; settings: NotchSettings; onChange: (next: NotchSettings) => void; onRefresh: () => void; now: number }) {
  const at = useLockClock(refresh.lastTryAt, now)
  const button = refreshButton(refresh, at)
  const status = refreshStatusText(refresh, at)
  const login = loginWarning(refresh, at)
  return (
    <>
      <OptionRow
        compact
        icon={<RefreshCw size={15} />}
        label="Consultar o uso sozinho"
        settingId="usage.autoRefresh"
        detail="A cada 30 min o notch pede o número ao Claude Code deste PC (não gasta cota). Pausa no Modo Jogo, em tela cheia, com anti-cheat aberto e com bateria fraca."
        on={settings.usageAutoRefresh}
        disabled={false}
        onToggle={() => onChange({ ...settings, usageAutoRefresh: !settings.usageAutoRefresh })}
      />
      <div className="flex items-start gap-2 px-1.5">
        <button
          type="button"
          data-refresh="now"
          disabled={button.disabled}
          title={button.title}
          onClick={onRefresh}
          className="h-6.5 shrink-0 rounded-full bg-emerald-400/20 px-3 text-[12px] font-semibold text-emerald-200 transition enabled:hover:bg-emerald-400/30 enabled:active:scale-95 disabled:opacity-45"
        >
          {button.label}
        </button>
        <p data-refresh="status" data-tone={status.tone} className="min-w-0 flex-1 text-[10.5px] leading-[14px]" style={{ color: TONE_COLOR[status.tone], paddingTop: 5 }}>
          {status.text}
        </p>
      </div>
      <p className="px-1.5 text-[10.5px] leading-snug text-white/40">
        A cada 30 min o notch pede o número ao Claude Code deste PC (não gasta cota), da conta que estiver logada nele. Pausa no Modo Jogo, em tela cheia, com anti-cheat aberto e com bateria fraca.
      </p>
      {login && (
        <p data-refresh="login" className="px-1.5 text-[10.5px] leading-snug" style={{ color: TONE_COLOR.warn }}>
          {login}
        </p>
      )}
    </>
  )
}

// Ajustes › Claude › Uso da IA (aba): status line do Claude Code (de onde vem a leitura), consulta sozinha do uso e avisos por nível
export function SettingsUsage({
  settings,
  onChange,
  usage,
  onNavigate,
  onTyping = noTyping,
}: SettingsPageProps & { usage: UsageApi; onNavigate: (page: SettingsPage) => void; onTyping?: (typing: boolean) => void }) {
  const { sources, status, install, refresh, refreshNow, now } = usage
  // Com 2 ou mais contas do Claude, cada cartão dela ganha o campo "Nome desta conta"
  const manyAccounts = sources.filter((s) => isClaudeSource(s.id)).length >= 2
  // Saúde da integração: só serve para explicar por que não há leitura
  const { health } = useIntegration()
  const view = describeState(status)
  const installed = status?.state === 'ours' || status?.state === 'chained'
  const canInstall = status?.state === 'none' || status?.state === 'other'
  const alerts = settings.usageAlerts

  const toggleLevel = (level: UsageLevel) => {
    const levels = alerts.levels.includes(level) ? alerts.levels.filter((l) => l !== level) : USAGE_LEVELS.filter((l) => l === level || alerts.levels.includes(l))
    onChange({ ...settings, usageAlerts: { ...alerts, levels } })
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-2.5">
        <div className="flex h-6.5 items-center px-1.5">
          <SettingsTabs page="usage" onNavigate={onNavigate} />
        </div>
        <div data-setting="usage.statusLine" title="Status line do Claude Code" className="flex items-center gap-2.5 px-1.5">
          <span className="size-2 shrink-0 rounded-full" style={{ background: view.color }} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-medium text-white/90">{view.title}</p>
            {view.detail && (
              <p className="truncate text-[10.5px] text-white/40" title={view.detail}>
                {view.detail}
              </p>
            )}
          </div>
          {(installed || canInstall) && (
            <button
              type="button"
              onClick={() => install(installed)}
              className={`h-6.5 shrink-0 rounded-full px-3 text-[12px] font-semibold transition active:scale-95 ${
                installed ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14]' : 'bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/30'
              }`}
            >
              {installed ? 'Remover' : 'Instalar'}
            </button>
          )}
        </div>
        <p className="px-1.5 text-[10.5px] leading-snug text-white/40">
          O instalador guarda um backup do settings.json antes de mudar.
          {status?.state === 'other' && ' A sua status line continua aparecendo.'}
        </p>
        {refresh ? (
          <RefreshBlock refresh={refresh} settings={settings} onChange={onChange} onRefresh={refreshNow} now={now} />
        ) : (
          <p className="px-1.5 text-[10.5px] leading-snug text-white/40">
            O uso também vem do cache do Claude Code (~/.claude.json, vale para o Desktop, o VS Code e o terminal), que só atualiza quando ele consulta o uso,
            e do histórico do Claude Desktop, que só atualiza com o menu da bandeja do Claude aberto nas últimas 24 h. Sem leitura nova há 1 h, o chip fica
            esmaecido.
          </p>
        )}
        <div className="mt-auto">
          <SettingsLink
            icon={<Gauge size={15} />}
            label="Chip de uso na faixa"
            detail={settings.closed.usage ? 'Ligado' : 'Desligado'}
            onOpen={() => {
              onNavigate('closed')
              revealSetting('closed.usage')
            }}
          />
        </div>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-2.5">
        <p className="px-1.5 text-[11.5px] font-semibold text-white/60">Avisos</p>
        <OptionRow
          compact
          icon={<Bell size={15} />}
          label="Avisar quando o uso subir"
          settingId="usage.alerts"
          detail="Aviso na central e, a partir de 90%, também na tela com som (nada na tela no Modo Jogo)"
          on={alerts.on}
          disabled={false}
          onToggle={() => onChange({ ...settings, usageAlerts: { ...alerts, on: !alerts.on } })}
        />
        <div data-setting="usage.levels" className={`flex items-center gap-1 px-1.5 ${alerts.on ? '' : 'opacity-45'}`}>
          <span className="mr-1 text-[11.5px] text-white/50">Níveis</span>
          {USAGE_LEVELS.map((level) => {
            const on = alerts.levels.includes(level)
            return (
              <button
                key={level}
                type="button"
                disabled={!alerts.on}
                aria-pressed={on}
                onClick={() => toggleLevel(level)}
                className={`h-6 rounded-full px-3 text-[12px] font-semibold tabular-nums transition enabled:active:scale-95 ${
                  on ? 'bg-white/[0.16] text-white' : 'bg-white/[0.05] text-white/45 enabled:hover:text-white/80'
                }`}
              >
                {level}%
              </button>
            )
          })}
        </div>
        <p className="px-1.5 text-[10.5px] leading-snug text-white/40">50% e 75% só na central; 90% e 95% também na tela, com som.</p>

        <p className="mt-1 px-1.5 text-[11.5px] font-semibold text-white/60">Leituras</p>
        <div data-setting="usage.readings" className="notch-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-1.5">
          {sources.length === 0 && <UsageDiagnosis health={health} onInstall={() => install(false)} onOpenClaude={() => onNavigate('claude')} />}
          {sources.map((s) => (
            <div key={s.id} className={s.stale ? 'opacity-45' : ''}>
              <p className="text-[11.5px] font-medium leading-[15px] text-white/80">
                {s.name}
                {s.stale && <span className="font-normal text-white/50"> · pode estar desatualizado</span>}
              </p>
              <p className="text-[10.5px] leading-[14px] text-white/40">{viaText(s.via, now - s.updatedAt)}</p>
              {manyAccounts && s.account && isClaudeSource(s.id) && <AccountNameField key={s.account + ':' + (settings.usageAccounts[s.account] ?? '')} source={s} settings={settings} onChange={onChange} onTyping={onTyping} />}
              {s.windows.map((w) => {
                const back = formatReturn(w.resetsAt, now)
                const forecast = forecastText(w, now)
                const forecastTint = forecastColor(w, now)
                return (
                  <div key={w.id}>
                    <div className="flex items-center gap-2 text-[11px] leading-4 tabular-nums">
                      <span className="w-14 shrink-0 text-white/55">{w.label}</span>
                      <UsageBar percent={w.percent} width={70} />
                      <span className="w-9 text-right font-semibold" style={{ color: levelColor(w.percent) }}>
                        {w.percent}%
                      </span>
                      {back && <span className="truncate text-white/40">volta {back}</span>}
                    </div>
                    {forecast && (
                      <p
                        data-forecast={w.forecast?.state}
                        className="truncate text-[10.5px] leading-3 text-white/40"
                        style={forecastTint ? { color: forecastTint } : undefined}
                        title={forecastTitle(w, now)}
                      >
                        {forecast}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
