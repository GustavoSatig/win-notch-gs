import type { ReactNode } from 'react'
import { usageColor } from '../lib/device'

// Peças do cartão Sistema (aba Controle): as medidas ficam aqui, num lugar só.
// Gap único de 4 px (`gap-1`) entre colunas, fileiras e grupos; ícones de 14 px; título de grupo de 14 px (10 px de letra + 2 px de respiro)

/** Tamanho de todos os ícones do cartão Sistema (números, energia, ferramentas, acessórios) */
export const SYSTEM_ICON = 14

/** O único espaçamento do cartão Sistema: entre as 2 colunas dos números, entre as fileiras, entre as 5 colunas das ferramentas e entre os grupos */
export const GAP = 'gap-1'

/** Título de grupo ("Modo Avell", "Telas", "Windows ↗", "Conexões"): sempre este estilo. `busy` só acende o texto ("Trocando…"); `warn` pinta de âmbar (aviso curto no lugar do título) */
export function GroupTitle({ children, busy = false, warn = false }: { children: ReactNode; busy?: boolean; warn?: boolean }) {
  return (
    <p data-part="group-title" className={`mb-0.5 truncate text-[10px] leading-3 ${warn ? 'text-amber-300' : busy ? 'text-white/70' : 'text-white/40'}`}>
      {children}
    </p>
  )
}

interface StatCellProps {
  icon: ReactNode
  /** nome, à esquerda (11,5 px, uma linha) */
  label: string
  /** valor, à direita (11,5 px, tabular) */
  value: ReactNode
  /** 0 a 100: largura da barra de 3 px; sem valor a barra fica vazia */
  pct?: number
  /** cor da barra; o padrão acompanha o uso (verde, amarelo, vermelho) */
  color?: string
  title?: string
  /** valor em vermelho (bateria baixa) */
  low?: boolean
  /** `data-part` da célula (as cenas e os testes procuram por ele) */
  part?: string
  /** esmaecida: o dado é velho (bateria do celular lida há mais de 30 min) */
  dim?: boolean
}

// Célula de número do sistema, a mesma para CPU, RAM, GPU, VRAM, Bateria e acessórios: ícone e nome à esquerda, valor à direita (15 px) e barra fina embaixo (1 + 3 px) = 19 px.
// Na 2ª coluna (célula par da grade) entra uma divisória de 1 px e 8 px de respiro, para o valor da 1ª coluna não encostar no ícone da 2ª.
// A célula sozinha na última linha (grade ímpar) ocupa as duas colunas, sem a divisória: isso é da grade de números (device-panel.tsx)
export function StatCell({ icon, label, value, pct, color, title, low = false, part, dim = false }: StatCellProps) {
  const width = pct === undefined ? 0 : Math.max(2, Math.min(100, pct))
  return (
    // Centrada na altura da célula: a linha dos números cresce com a sobra (19 a 34 px), o conteúdo fica no meio
    <div data-part={part} title={title} className={`flex min-w-0 flex-col justify-center even:border-l even:border-white/[0.07] even:pl-2 ${dim ? 'opacity-50' : ''}`}>
      <div className="flex items-center gap-1 text-[11.5px] leading-[15px]">
        <span className="shrink-0 text-white/45">{icon}</span>
        <span className="min-w-0 truncate font-medium text-white/70">{label}</span>
        <span className={`ml-auto flex shrink-0 items-center gap-0.5 pl-1 font-medium tabular-nums ${low ? 'text-rose-300' : 'text-white/80'}`}>{value}</span>
      </div>
      <div className="mt-px h-[3px] overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${width}%`, background: color ?? (pct === undefined ? 'transparent' : usageColor(pct)) }}
        />
      </div>
    </div>
  )
}
