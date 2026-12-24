import { useState, type ReactNode } from 'react'
import { ArrowRightLeft, Check, FileDown, FolderOpen, LoaderCircle, Undo2 } from 'lucide-react'
import { PanelSheet } from './panel-sheet'
import { SettingsLink } from './settings-parts'
import { useConfirm } from '../hooks/use-confirm'
import { useQuietState } from '../hooks/use-quiet'
import { applyImport, cancelImport, closeTransfer, exportSettings, openTransfer, pickSettingsFile, togglePicked, toggleTurnOn, undoImport, useSettingsTransfer, useTransferPage } from '../hooks/use-settings-transfer'
import { confirmLabel, MENU_DANGER } from '../lib/menu-confirm'
import { applyRequest, canTurnOn, CHANGES_SHOWN, GAME_GROUP, hasProfileOffer, transferErrorText, type SettingsTransferState, type TransferGroup, type TransferJob, type TransferView } from '../lib/transfer'

const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'
const PILL_SHAPE = `flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition enabled:active:scale-[0.97] disabled:opacity-35 ${FOCUS}`
const PILL = `${PILL_SHAPE} bg-white/[0.08] text-white/85 enabled:hover:bg-white/[0.16]`
const PILL_MAIN = `${PILL_SHAPE} bg-white text-black enabled:hover:bg-white/85`
const CARD = 'rounded-xl bg-white/[0.04] px-2 py-1.5'
const NOTE = 'text-[11px] leading-snug'

const JOB_TEXT: Record<TransferJob, string> = {
  export: 'Escolha onde salvar na janela do Windows…',
  pick: 'Escolha o arquivo na janela do Windows. Ler leva uns segundos…',
  apply: 'Aplicando…',
  undo: 'Voltando como era…',
}

const changesLabel = (count: number) => (count === 0 ? 'nada muda' : count === 1 ? '1 mudança' : `${count} mudanças`)

// Perfis › Levar seus ajustes para outro PC: a linha na lista. A página só monta isto com a capacidade settingsTransfer
export function SettingsTransfer() {
  useTransferPage()
  const { job } = useSettingsTransfer()
  return (
    <SettingsLink
      icon={<ArrowRightLeft size={15} />}
      label="Levar seus ajustes para outro PC"
      detail="Salvar num arquivo ou abrir o de outro PC"
      badge={job ? <LoaderCircle size={13} className="shrink-0 animate-spin text-white/45" /> : undefined}
      onOpen={openTransfer}
    />
  )
}

// A folha. Fica fora da área que rola da página: a máscara dela cortaria a folha
export function SettingsTransferSheet() {
  const view = useSettingsTransfer()
  const game = useQuietState().reasons.includes('game')
  if (!view.open) return null
  const locked = view.job !== null || game
  if (view.transfer.state === 'preview') return <PreviewSheet key={view.transfer.token} view={view} game={game} />
  return (
    <PanelSheet trail="Aparência › Perfis" title="Levar seus ajustes para outro PC" backTo="Perfis" onClose={closeTransfer}>
      <div data-transfer="home" className="flex flex-col gap-1.5">
        <TransferStatus job={view.job} game={game} />
        <Result transfer={view.transfer} locked={locked} />
        <Action icon={<FileDown size={15} />} title="Salvar num arquivo" text="Não leva senhas, celular, contas nem agenda.">
          <button type="button" disabled={locked} onClick={exportSettings} className={PILL}>
            Salvar
          </button>
        </Action>
        <Action icon={<FolderOpen size={15} />} title="Abrir um arquivo" text="Mostra o que muda antes de aplicar.">
          <button type="button" disabled={locked} onClick={pickSettingsFile} className={PILL}>
            Abrir
          </button>
        </Action>
        {view.transfer.undo && view.transfer.state !== 'done' && <LaterUndo locked={locked} />}
      </div>
    </PanelSheet>
  )
}

// O que está acontecendo, ou por que os botões estão desligados
function TransferStatus({ job, game }: { job: TransferJob | null; game: boolean }) {
  if (job)
    return (
      <p role="status" className={`flex items-center gap-1.5 px-1 text-white/70 ${NOTE}`}>
        <LoaderCircle size={12} className="shrink-0 animate-spin" />
        {JOB_TEXT[job]}
      </p>
    )
  return game ? <p className={`px-1 text-amber-200/70 ${NOTE}`}>Com o Modo Jogo ligado isto fica parado.</p> : null
}

function Action({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <div className={`flex items-center gap-2.5 ${CARD}`}>
      <span className="grid size-[22px] shrink-0 place-items-center text-white/55">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-medium text-white/90">{title}</p>
        <p className={`text-white/50 ${NOTE}`}>{text}</p>
      </div>
      {children}
    </div>
  )
}

// O resultado do último pedido (o host o repete por até 10 min, para quem reabre o painel)
function Result({ transfer, locked }: { transfer: SettingsTransferState; locked: boolean }) {
  const { state, file, skipped, undo, error } = transfer
  if (state === 'error')
    return (
      <div role="alert" data-transfer-result="error" className={CARD}>
        <p className={`text-amber-300 ${NOTE}`}>{transferErrorText(error ?? '')}</p>
        {file && <p className={`truncate text-white/45 ${NOTE}`}>{file}</p>}
      </div>
    )
  if (state !== 'saved' && state !== 'done' && state !== 'undone') return null
  const title = state === 'saved' ? 'Arquivo salvo' : state === 'done' ? 'Pronto: ajustes aplicados' : 'Voltou como era antes de abrir o arquivo'
  return (
    <div role="status" data-transfer-result={state} className={`flex flex-col gap-1 ${CARD}`}>
      <div className="flex items-center gap-2">
        <Check size={14} className="shrink-0 text-emerald-300" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-emerald-200">{title}</p>
          {file && <p className={`truncate text-white/50 ${NOTE}`}>{file}</p>}
        </div>
        {state === 'done' && undo && (
          <button type="button" disabled={locked} onClick={undoImport} className={PILL}>
            <Undo2 size={12} />
            Voltar como era
          </button>
        )}
      </div>
      <Skipped items={skipped} title={state === 'saved' ? 'Não foi para o arquivo' : 'Ficou de fora'} />
    </div>
  )
}

// Em outra abertura do painel já pode haver mudanças feitas depois da importação, e voltar passa por cima delas: dois cliques
function LaterUndo({ locked }: { locked: boolean }) {
  const { armedId, press, cancelIf } = useConfirm()
  const armed = armedId === 'undo'
  return (
    <Action icon={<Undo2 size={15} />} title="Desfazer a última importação" text="Os blocos importados voltam ao que eram antes; o que você mudou neles depois se perde.">
      <button type="button" disabled={locked} onClick={() => press('undo') && undoImport()} onMouseLeave={() => cancelIf('undo')} className={armed ? `${PILL_SHAPE} ${MENU_DANGER}` : PILL}>
        {armed ? confirmLabel('Voltar como era') : 'Voltar como era'}
      </button>
    </Action>
  )
}

function Skipped({ items, title }: { items: SettingsTransferState['skipped']; title: string }) {
  if (items.length === 0) return null
  return (
    <div data-transfer-skipped className={NOTE}>
      <p className="font-semibold text-white/60">{title}</p>
      <ul>
        {items.map(({ what, why }, i) => (
          <li key={i} className="break-words text-white/50">
            <span className="text-white/75">{what}</span>
            {why && `: ${why}`}
          </li>
        ))}
      </ul>
    </div>
  )
}

// A prévia: o que cada bloco muda, com caixa de marcar. Aplicar fica no rodapé, sempre à vista
function PreviewSheet({ view, game }: { view: TransferView; game: boolean }) {
  const { transfer, job, picked, turnOn } = view
  const locked = job !== null || game
  const ready = applyRequest(view).groups.length > 0
  const from = [transfer.file, transfer.version && `notch ${transfer.version}`].filter(Boolean).join(' · ')
  return (
    <PanelSheet
      trail="Perfis › Levar para outro PC"
      title="O que muda neste PC"
      subtitle={from || undefined}
      onClose={closeTransfer}
      onBack={job ? closeTransfer : cancelImport} // aplicando já não dá para desistir: só fecha a folha
      footer={
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{transfer.error !== null && !locked ? <p role="alert" className={`text-amber-300 ${NOTE}`}>{transferErrorText(transfer.error)}</p> : <TransferStatus job={job} game={game} />}</div>
          <button type="button" disabled={job !== null} onClick={cancelImport} className={PILL}>
            Cancelar
          </button>
          <button type="button" disabled={locked || !ready} onClick={applyImport} className={PILL_MAIN}>
            Aplicar
          </button>
        </div>
      }
    >
      <div data-transfer="preview" className="flex flex-col gap-1.5">
        {transfer.groups.length === 0 && <p className={`px-1 text-white/50 ${NOTE}`}>Nada deste arquivo serve neste PC.</p>}
        <ul aria-label="Blocos do arquivo" className="flex flex-col gap-1">
          {transfer.groups.map((group) => (
            <GroupRow key={group.id} group={group} on={picked.includes(group.id)} locked={locked}>
              {hasProfileOffer(transfer, group.id) && (
                <CheckLine on={turnOn && canTurnOn(view)} disabled={locked || !canTurnOn(view)} onToggle={toggleTurnOn}>
                  <span className="min-w-0 truncate text-[11.5px] font-medium text-white/80">Ligar o perfil {transfer.profile} agora</span>
                </CheckLine>
              )}
            </GroupRow>
          ))}
        </ul>
        {transfer.skipped.length > 0 && (
          <div className={CARD}>
            <Skipped items={transfer.skipped} title="Fica de fora" />
          </div>
        )}
      </div>
    </PanelSheet>
  )
}

function GroupRow({ group, on, locked, children }: { group: TransferGroup; on: boolean; locked: boolean; children: ReactNode }) {
  const [all, setAll] = useState(false)
  const { id, label, changes } = group
  const more = changes.length - CHANGES_SHOWN
  return (
    <li data-group={id} className={CARD}>
      <CheckLine on={on} disabled={locked || changes.length === 0} onToggle={() => togglePicked(id)}>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white/90">{label}</span>
        <span className="shrink-0 text-[11px] text-white/45">{changesLabel(changes.length)}</span>
      </CheckLine>
      <div className="pl-[22px]">
        {id === GAME_GROUP && changes.length > 0 && <p className={`text-amber-200/80 ${NOTE}`}>O Modo Jogo fecha programas sozinho ao ligar. Confira a lista antes de marcar.</p>}
        {changes.length > 0 && (
          <ul className={`text-white/60 ${NOTE}`}>
            {(all ? changes : changes.slice(0, CHANGES_SHOWN)).map((text, i) => (
              <li key={i} className="break-words">
                {text}
              </li>
            ))}
          </ul>
        )}
        {more > 0 && (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`rounded text-[11px] font-semibold text-white/75 hover:text-white ${FOCUS}`}>
            {all ? 'mostrar menos' : `mais ${more}`}
          </button>
        )}
        {children}
      </div>
    </li>
  )
}

// Linha com caixa de marcar (a linha inteira é clicável)
function CheckLine({ on, disabled, onToggle, children }: { on: boolean; disabled: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={onToggle} className={`flex w-full items-center gap-2 rounded-lg py-0.5 text-left transition enabled:hover:bg-white/[0.05] disabled:opacity-50 ${FOCUS}`}>
      <span className={`grid size-3.5 shrink-0 place-items-center rounded-[4px] ${on ? 'bg-white text-black' : 'bg-white/[0.12]'}`}>{on && <Check size={11} strokeWidth={3} />}</span>
      {children}
    </button>
  )
}
