import { ClipboardCheck } from 'lucide-react'
import { clipCardText } from '../lib/phone-transfer'
import type { PhoneTransferInboxItem } from '../contracts/messages'

// Aviso de 3 s (340x46): o texto que o celular mandou já está na área de transferência do PC. Só conta quantos caracteres; o conteúdo nunca aparece.
// Sem botões (não pega o mouse): some sozinho
export function PhoneClipCard({ item }: { item: PhoneTransferInboxItem }) {
  return (
    <div className="flex h-full items-center gap-2.5 px-4" data-phone-clip={item.id}>
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
        <ClipboardCheck size={15} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">{clipCardText(item)}</p>
    </div>
  )
}
