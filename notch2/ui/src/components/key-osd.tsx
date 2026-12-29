import { Gamepad2, Mic, MicOff, Volume1, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { gameKeyText, osdFill, osdIcon, osdLabel, type KeyOsdIcon, type KeyOsdInfo } from '../lib/key-osd'
import { micNoticeText } from '../lib/mic'

const ICONS: Record<KeyOsdIcon, LucideIcon> = { muted: VolumeX, off: VolumeX, low: Volume1, high: Volume2 }

// Aviso das teclas de volume e mudo: ícone, barra e número (ou "Mudo"). Só a barra anima, e só enquanto o número muda (sem animação em loop)
// Com `overlay` (painel aberto): uma faixa de 260 x 30 no topo do painel, por cima do cabeçalho, sem pegar o mouse
// Mudo do microfone (kind mic): ícone do microfone e o texto "Microfone mudo" / "Microfone ligado", no mesmo cartão
// Atalho do Modo Jogo (kind game): ícone do controle e duas linhas ("Aperte de novo para ligar o Modo Jogo" + "Ctrl+Alt+J · fecha até N apps"); na faixa do painel, uma linha só
export function KeyOsd({ info, overlay = false }: { info: KeyOsdInfo; overlay?: boolean }) {
  const frame = overlay ? 'pointer-events-none absolute top-1 left-1/2 z-30 flex h-[30px] w-[260px] -translate-x-1/2 items-center gap-2.5 rounded-full bg-[color:var(--bg-mid,#121219)] px-3.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12),0_4px_14px_rgb(0_0_0/0.5)]' : 'flex h-full items-center gap-3 px-5'
  if (info.kind === 'game' && info.game) {
    const text = gameKeyText(info.game, overlay)
    return (
      <div className={frame} data-key-osd="game" data-key-osd-phase={info.game.phase} data-key-osd-overlay={overlay ? '' : undefined}>
        <Gamepad2 size={overlay ? 15 : 18} className="shrink-0 text-white/90" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] leading-[15px] font-semibold text-white">{text.title}</span>
          {text.detail && <span className="block truncate text-[10.5px] leading-[13px] text-white/50">{text.detail}</span>}
        </span>
      </div>
    )
  }
  if (info.kind === 'mic') {
    const Glyph = info.muted && !info.noMic ? MicOff : Mic
    return (
      <div className={frame} data-key-osd="mic" data-key-osd-overlay={overlay ? '' : undefined}>
        <Glyph size={overlay ? 15 : 18} className={info.muted ? 'shrink-0 text-rose-300' : 'shrink-0 text-white/90'} />
        <span className={`min-w-0 flex-1 truncate text-[12.5px] font-semibold ${info.muted ? 'text-rose-300' : 'text-white'}`}>{micNoticeText(info.noMic ? null : info.muted)}</span>
      </div>
    )
  }
  const Icon = ICONS[osdIcon(info)]
  const muted = info.muted
  return (
    <div className={frame} data-key-osd={info.kind} data-key-osd-overlay={overlay ? '' : undefined}>
      <Icon size={overlay ? 15 : 18} className={muted ? 'shrink-0 text-rose-300' : 'shrink-0 text-white/90'} />
      <div className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.16]">
        <div className="h-full rounded-full bg-white transition-[width] duration-100 ease-out" style={{ width: `${osdFill(info)}%` }} />
      </div>
      <span className={`${overlay ? 'w-[38px]' : 'w-[42px]'} shrink-0 text-right text-[12.5px] font-semibold tabular-nums ${muted ? 'text-rose-300' : 'text-white'}`}>{osdLabel(info)}</span>
    </div>
  )
}
