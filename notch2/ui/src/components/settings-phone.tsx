import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Network, Smartphone, Unplug } from 'lucide-react'
import { Switch } from './option-row'
import { PhoneQr } from './phone-qr'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useCan } from '../hooks/use-capabilities'
import { usePhone } from '../hooks/use-phone'
import { useTailscale } from '../hooks/use-tailscale'
import { TAILSCALE_PHONE_WARNING } from '../lib/tailscale'
import { canPair, devicePushLine, deviceSeenLine, formatCountdown, NO_TAILSCALE_HINT, pairingSecondsLeft, phoneStatusText, SERVE_COMMAND } from '../lib/phone'
import type { SettingsPage } from '../lib/settings-pages'

const TONE = { ok: 'text-emerald-300', warn: 'text-amber-300', bad: 'text-rose-300', idle: 'text-white/45' } as const

// Ajustes › Celular (aba Conexão): liga a ponte, mostra o estado do Tailscale e do serve, o QR de pareamento e os aparelhos conectados.
// Abas no topo do cartão da esquerda: Conexão | Tela | Atalhos (ver a tela, touchpad e espelho ficam na aba Tela)
export function SettingsPhone({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const enabled = settings.phone.enabled
  const { info, startPair, cancelPair, forget } = usePhone()
  const [now, setNow] = useState(() => Date.now())
  const [copied, setCopied] = useState(false)
  const pairRef = useRef<HTMLDivElement>(null)
  const status = phoneStatusText(info, enabled)
  const state = info.state
  const pairing = state?.pairing ?? null
  const left = pairing ? pairingSecondsLeft(pairing.expiresAt, now) : 0
  const ready = enabled && canPair(info)
  const pairingOn = pairing !== null
  const needServe = enabled && !!state && state.tailscale === 'ok' && state.serve === 'missing'
  const noTailscale = enabled && !!state && state.tailscale === 'missing'
  const canPhone = useCan('phone') // sem node ou sem a interface do celular, sobra só a chave do Tailscale
  const canTailscale = useCan('tailscale')

  // o QR nasce no fim da coluna, que rola: traz ele (e o [Cancelar]) para a vista assim que o pareamento começa
  useEffect(() => {
    if (pairingOn && ready) pairRef.current?.scrollIntoView({ block: 'nearest' })
  }, [pairingOn, ready])

  useEffect(() => {
    if (!pairing) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [pairing])

  const copy = () => {
    void navigator.clipboard?.writeText(SERVE_COMMAND).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 2000)
      },
      () => {},
    )
  }

  if (!canPhone) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-3">
        <section className="card flex min-w-0 flex-col gap-2 py-2.5">{canTailscale && <TailscaleRow />}</section>
      </div>
    )
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.1fr] gap-3">
      <section className="card notch-scroll flex min-h-0 min-w-0 flex-col justify-between gap-2 overflow-y-auto py-2.5">
        <div className="flex shrink-0 flex-col gap-1.5 px-1.5">
          <div className="flex items-center">
            <SettingsTabs page="phone" onNavigate={onNavigate} />
          </div>
          <div className="flex items-center gap-2">
            <span className={`grid size-[26px] shrink-0 place-items-center rounded-full ${enabled && status.tone === 'ok' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.07] text-white/60'}`}>
              <Smartphone size={15} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-semibold text-white/90">Celular (pelo Tailscale)</p>
              <p data-setting="phone.status" className={`text-[10.5px] leading-snug ${TONE[status.tone]}`}>
                {status.text}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            data-setting="phone.enabled"
            onClick={() => onChange({ ...settings, phone: { ...settings.phone, enabled: !enabled } })}
            className={`flex h-9 w-full items-center justify-between rounded-full px-4 text-[12.5px] font-semibold transition active:scale-[0.98] ${
              enabled ? 'bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/30' : 'bg-white/[0.09] text-white/90 hover:bg-white/[0.16]'
            }`}
          >
            {enabled ? 'Ligado' : 'Desligado'}
            <Switch on={enabled} />
          </button>
        </div>

        <div ref={pairRef} data-setting="phone.pair" className="flex shrink-0 scroll-mb-4 flex-col gap-1.5 px-1.5">
          {pairing && ready ? (
            <div className="flex items-center gap-2.5">
              <PhoneQr text={pairing.url} size={112} />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-[11px] leading-snug text-white/70">Abra a câmera do celular (com o Tailscale ligado) e leia o QR.</p>
                <p className="text-[11px] tabular-nums text-white/50">{left > 0 ? `Vale por mais ${formatCountdown(left)}` : 'Venceu'}</p>
                <button type="button" onClick={cancelPair} className="h-7 w-fit rounded-full bg-white/[0.09] px-3 text-[11.5px] font-semibold text-white/85 transition hover:bg-white/[0.16]">
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={!ready}
              onClick={startPair}
              className="h-8 w-full rounded-full bg-white/[0.12] text-[12px] font-semibold text-white transition enabled:hover:bg-white/[0.2] enabled:active:scale-[0.98] disabled:opacity-40"
            >
              Conectar celular
            </button>
          )}
        </div>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col gap-2 py-2.5">
        {canTailscale && <TailscaleRow />}
        {noTailscale ? (
          <div data-setting="phone.no-tailscale" className="flex flex-col gap-1.5 px-1.5">
            <p className="text-[12px] font-semibold text-white/90">PC sem Tailscale</p>
            <p className="text-[11px] leading-snug text-white/60">{NO_TAILSCALE_HINT}</p>
          </div>
        ) : needServe ? (
          <div className="flex flex-col gap-1.5 px-1.5">
            <p className="text-[12px] font-semibold text-amber-200">Publicar a ponte na tailnet</p>
            <p className="text-[11px] leading-snug text-white/60">Rode uma vez no PowerShell como administrador (só a tailnet vê; nunca Funnel):</p>
            <code className="block select-all break-all rounded-lg bg-black/30 px-2 py-1.5 text-[10.5px] leading-snug text-white/80">{SERVE_COMMAND}</code>
            <button type="button" onClick={copy} className="flex h-7 w-fit items-center gap-1.5 rounded-full bg-white/[0.09] px-3 text-[11.5px] font-semibold text-white/85 transition hover:bg-white/[0.16]">
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copiado' : 'Copiar comando'}
            </button>
          </div>
        ) : (
          <div data-setting="phone.devices" className="flex min-h-0 flex-1 flex-col gap-1 px-1.5">
            <p className="text-[12px] font-semibold text-white/90">Aparelhos conectados</p>
            {state && state.devices.length > 0 ? (
              <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
                {state.devices.map((d) => {
                  const push = devicePushLine(d)
                  return (
                    <li key={d.id} className="flex items-center gap-2 rounded-xl bg-white/[0.05] px-2.5 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-white/90">{d.name}</p>
                        <p className="truncate text-[10.5px] text-white/45">{deviceSeenLine(d, now)}</p>
                        {push && (
                          <p data-setting="phone.device.push" data-push={d.push} className={`text-[10.5px] leading-snug ${TONE[push.tone]}`}>
                            {push.text}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => forget(d.id)}
                        title="Desconectar este aparelho"
                        className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-white/[0.08] px-2.5 text-[11px] font-semibold text-white/80 transition hover:bg-rose-400/25 hover:text-rose-100"
                      >
                        <Unplug size={12} />
                        Desconectar
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-[11px] leading-snug text-white/50">{enabled ? 'Nenhum aparelho ainda. Use "Conectar celular" e leia o QR.' : 'Ligue para conectar o celular.'}</p>
            )}
            <p className="mt-auto text-[10.5px] leading-snug text-white/40">Até 5 aparelhos. O celular só vê o PC, o notch e as sessões do Claude (somente leitura).</p>
          </div>
        )}
      </section>
    </div>
  )
}

// "Tailscale nesta máquina": liga e desliga sem abrir o app e sem admin. Desligar com o celular ligado pede confirmação
function TailscaleRow() {
  const { view, confirming, press, confirm, cancel } = useTailscale()
  return (
    <div data-setting="phone.tailscale" className="flex flex-col gap-1.5 px-1.5">
      <div className="flex items-center gap-2">
        <span className={`grid size-[26px] shrink-0 place-items-center rounded-full ${view.on && view.tone === 'ok' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.07] text-white/60'}`}>
          <Network size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-white/90">Tailscale nesta máquina</p>
          <p data-setting="phone.tailscale.status" className={`text-[10.5px] leading-snug ${TONE[view.tone]}`}>
            {view.label}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={view.on}
          aria-label="Tailscale nesta máquina"
          disabled={view.next === null}
          onClick={confirming ? cancel : press}
          className={`flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-[12px] font-semibold transition active:scale-[0.98] disabled:opacity-45 ${
            view.on ? 'bg-emerald-400/20 text-emerald-200 enabled:hover:bg-emerald-400/30' : 'bg-white/[0.09] text-white/90 enabled:hover:bg-white/[0.16]'
          }`}
        >
          {view.busy ? 'Aguarde…' : view.on ? 'Ligado' : 'Desligado'}
          <Switch on={view.on} />
        </button>
      </div>
      <p className="text-[10.5px] leading-snug text-white/45">{view.hint}</p>
      {confirming && (
        <div role="alertdialog" aria-label="Desligar o Tailscale" className="flex flex-col gap-1.5 rounded-xl bg-rose-400/10 px-2.5 py-2">
          <p className="text-[11.5px] leading-snug text-rose-100">{TAILSCALE_PHONE_WARNING}</p>
          <div className="flex gap-1.5">
            <button type="button" onClick={cancel} className="h-7 rounded-full bg-white/[0.1] px-3 text-[11.5px] font-semibold text-white/85 transition hover:bg-white/[0.18]">
              Cancelar
            </button>
            <button type="button" onClick={confirm} className="h-7 rounded-full bg-rose-400/80 px-3 text-[11.5px] font-semibold text-black transition hover:bg-rose-300">
              Desligar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
