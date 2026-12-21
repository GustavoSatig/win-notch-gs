import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useCapabilities } from '../hooks/use-capabilities'
import { useGameMode } from '../hooks/use-game'
import { NOT_ARRIVED_TEXT, useRemoteSettingsSave } from '../hooks/use-remote-settings-save'
import { PAGES, PAGE_TITLE, type SettingsPage } from '../lib/remote-settings'
import { ChoiceRow, ClaudePage, GeneralPage, LookPage, ModulesPage, PageRow, type PageProps } from './remote-settings-pages'
import { ClosedPage, NekoPage, StylePage } from './remote-settings-look'

// Ajustes do notch pelo celular (aba Ajustes › "Notch do PC"): manda só as chaves que mudaram (notchConfigPatch, juntando rajadas em 400 ms), mostra o
// valor novo na hora e confere se o PC confirmou (chegou um notchConfig novo). Sem confirmação em 5 s o valor volta e aparece o aviso.

const PAGE_VIEW: Record<SettingsPage, (props: PageProps) => React.ReactElement> = { general: GeneralPage, look: LookPage, closed: ClosedPage, style: StylePage, neko: NekoPage, claude: ClaudePage, modules: ModulesPage }

/** Bloco "Notch do PC": as sete linhas e, por cima delas, a tela aberta ("‹ Notch do PC" volta) */
export function RemoteSettings() {
  const { shown, change, failed } = useRemoteSettingsSave()
  const caps = useCapabilities()
  const locked = useGameMode()
  const [page, setPage] = useState<SettingsPage | null>(null)
  const View = page ? PAGE_VIEW[page] : null
  return (
    <section aria-label="Notch do PC" className="notch-remote flex flex-col gap-2">
      {page ? (
        <button type="button" onClick={() => setPage(null)} className="flex h-9 w-fit items-center gap-0.5 rounded-full pr-3 pl-1 text-sm font-semibold text-white/80 transition hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none">
          <ChevronLeft size={18} />
          Notch do PC
          <span className="pl-1 text-white/45">· {PAGE_TITLE[page]}</span>
        </button>
      ) : (
        <h2 className="text-sm font-semibold text-white/70">Notch do PC</h2>
      )}
      {locked && (
        <p role="status" className="rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
          Modo Jogo no PC: os ajustes voltam quando ele desligar.
        </p>
      )}
      {failed && (
        <p role="status" className="rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
          {NOT_ARRIVED_TEXT}
        </p>
      )}
      {View ? <View settings={shown} caps={caps} locked={locked} change={change} /> : PAGES.map((p) => <PageRow key={p} page={p} onOpen={setPage} />)}
    </section>
  )
}

/** Atalho da aba Agora: o notch do PC em Normal ou Fino (mesma chave dos Ajustes › Aparência) */
export function ThinRow() {
  const { shown, change } = useRemoteSettingsSave()
  const locked = useGameMode()
  return <ChoiceRow label="Notch do PC" value={shown.thin ? 'thin' : 'normal'} disabled={locked} options={[{ value: 'normal', label: 'Normal' }, { value: 'thin', label: 'Fino' }]} onChange={(v) => change({ thin: v === 'thin' })} />
}
