import { OFFLINE_PHONE_TEXT, TAILSCALE_INTENT, TAILSCALE_PHONE_TEXT } from './link-health'

// Faixa de aviso quando nenhum PC responde: sem internet no celular, ou o Tailscale deste aparelho parece desligado (botão para abrir o app, só no Android).
// Quem decide QUANDO mostrar é phoneBanner (link-health.ts, puro); aqui só o desenho (a internet do aparelho vem de use-online.ts).

const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

export function TailscaleBanner({ kind }: { kind: 'offline' | 'tailscale' }) {
  return (
    <div role="status" aria-label={kind === 'offline' ? 'Sem internet' : 'Tailscale do celular'} className="flex flex-col gap-2 rounded-xl bg-amber-300/10 px-3 py-2.5 text-sm text-amber-200">
      <p>{kind === 'offline' ? OFFLINE_PHONE_TEXT : TAILSCALE_PHONE_TEXT}</p>
      {kind === 'tailscale' && isAndroid() && (
        <a href={TAILSCALE_INTENT} className="flex h-10 items-center justify-center rounded-full bg-amber-300/90 px-4 text-sm font-semibold text-black transition active:scale-[0.98]">
          Abrir o Tailscale
        </a>
      )}
    </div>
  )
}
