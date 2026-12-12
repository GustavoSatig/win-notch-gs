import { Eject, HardDrive, Usb } from 'lucide-react'
import { useDrives } from '../hooks/use-drives'
import { DRIVES_AFTER_H, DRIVES_GAP, DRIVES_HEADER_H, DRIVES_ROW_H, driveStateText, driveTitle, formatDriveSize, type DriveEjectState, type DriveItem } from '../lib/system-icons'

// "Unidades removíveis" no topo da lista da bandeja (menu do "^" e Apps › Bandeja): pendrive e cartão SD com o botão Ejetar.
// O Windows pede o mesmo que "Remover hardware com segurança"; a linha mostra Ejetando…, Pode remover ou Em uso por algum app por 5 s.
// Sem unidades (ou sem a capacidade drives) não desenha nada e não ocupa altura (drivesSectionHeight, lib/system-icons.ts)
export function DrivesSection() {
  const drives = useDrives()
  if (drives.items.length === 0) return null
  return (
    <section aria-label="Unidades removíveis" data-drives style={{ marginBottom: DRIVES_AFTER_H }}>
      <div className="flex items-center gap-1.5 px-1.5 text-[10.5px] font-semibold text-white/45" style={{ height: DRIVES_HEADER_H }}>
        <Usb size={12} />
        <span>Unidades removíveis</span>
      </div>
      <div className="flex flex-col" style={{ gap: DRIVES_GAP }}>
        {drives.items.map((item) => (
          <DriveRow key={item.id} item={item} state={drives.state(item)} onEject={() => drives.actions.eject(item.id)} />
        ))}
      </div>
    </section>
  )
}

function DriveRow({ item, state, onEject }: { item: DriveItem; state: DriveEjectState | null; onEject: () => void }) {
  const size = formatDriveSize(item.size)
  return (
    <div data-drive={item.id} title={driveTitle(item)} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-2" style={{ height: DRIVES_ROW_H }}>
      <HardDrive size={14} className="shrink-0 text-white/50" />
      <span className="min-w-0 flex-1 truncate text-[12px] text-white/85">{item.label}</span>
      {size && <span className="shrink-0 text-[10.5px] text-white/40 tabular-nums">{size}</span>}
      {state ? (
        <span role="status" className={`shrink-0 text-[11px] font-medium ${STATE_TONE[state]}`}>
          {driveStateText(state)}
        </span>
      ) : (
        <button
          type="button"
          aria-label={`Ejetar ${item.label}`}
          onClick={onEject}
          className="flex h-6 shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 text-[11px] font-medium text-white/85 transition hover:bg-white/15 hover:text-white active:scale-95"
        >
          <Eject size={12} />
          Ejetar
        </button>
      )}
    </div>
  )
}

const STATE_TONE: Record<DriveEjectState, string> = {
  ejecting: 'text-white/50',
  removable: 'text-emerald-300',
  inUse: 'text-amber-200/90',
  failed: 'text-amber-200/90',
}
