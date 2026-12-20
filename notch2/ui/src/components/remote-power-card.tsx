import { useEffect, useState } from 'react'
import { Power, X } from 'lucide-react'
import { remotePowerSubtitle, remotePowerTitle, type RemotePowerAction, type RemotePowerOrigin } from '../lib/remote-power'

/** Depois de aparecer, "Agora" só aceita clique depois disso: o segundo clique de um duplo clique no menu não executa a energia sem querer */
const NOW_ARM_MS = 700

interface Props {
  action: RemotePowerAction
  seconds: number
  /** quem pediu: o "Agora" só existe na contagem do notch (a do celular só tem Cancelar) */
  origin: RemotePowerOrigin
  onCancel: () => void
  onNow: () => void
}

// Contagem de energia (460x54): "Desligando em 9 s", a linha de baixo (celular: "pedido pelo celular"; notch: "Salve o que estiver aberto") e os botões.
// Pedida pelo celular: só Cancelar. Pedida pelo menu do notch: Agora (secundário) e Cancelar (branco, principal).
// O número muda de 1 em 1 s (sem animação em loop: o notch fica parado entre os números). O host é quem executa quando chega a zero
export function RemotePowerCard({ action, seconds, origin, onCancel, onNow }: Props) {
  const [nowReady, setNowReady] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setNowReady(true), NOW_ARM_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4" role="alert" data-remote-power={action} data-power-origin={origin}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-rose-400/15 text-rose-300">
        <Power size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white tabular-nums">{remotePowerTitle(action, seconds)}</p>
        <p className="truncate text-[11.5px] text-white/55">{remotePowerSubtitle(origin, action)}</p>
      </div>
      {origin === 'notch' && (
        <button
          type="button"
          data-power-now
          disabled={!nowReady}
          onClick={onNow}
          className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.12] px-3.5 text-[12px] font-semibold text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-60"
        >
          Agora
        </button>
      )}
      <button
        type="button"
        data-power-cancel
        onClick={onCancel}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-[12px] font-semibold text-black transition hover:bg-white/85 active:scale-95"
      >
        <X size={13} />
        Cancelar
      </button>
    </div>
  )
}
