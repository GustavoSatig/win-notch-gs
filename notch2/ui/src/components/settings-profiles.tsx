import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Ellipsis, Plus, Trash2, Undo2, X } from 'lucide-react'
import { Segmented, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { SettingsProfileAuto } from './settings-profile-auto'
import { SettingsTransfer, SettingsTransferSheet } from './settings-transfer'
import { useCan } from '../hooks/use-capabilities'
import { useConfirm } from '../hooks/use-confirm'
import { useEscBack } from '../hooks/use-esc-back'
import { applyProfile, askProfiles, createProfile, deleteProfile, renameProfile, restoreProfile, undoProfile, useProfiles } from '../hooks/use-profiles'
import { useTypingField } from '../hooks/use-typing-field'
import { confirmLabel, MENU_DANGER } from '../lib/menu-confirm'
import { cleanProfileName, DEFAULT_PROFILE_ICON, NAME_USED_TEXT, PROFILE_ERROR_TEXT, PROFILE_ICON_IDS, PROFILE_ICONS, PROFILE_LAYOUT_LABEL, PROFILE_NAME_MAX, profileNamed, type ProfileIcon, type ProfileItem, type ProfilesState } from '../lib/profile-set'
import { TEMPLATE_LABEL, templateSettings, withProfileOf, type TemplateId } from '../lib/profiles'
import type { SettingsPage } from '../lib/settings-pages'
import type { NotchSettings } from '../lib/settings'

const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'
const PILL_SHAPE = `flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition enabled:active:scale-[0.97] disabled:opacity-35 ${FOCUS}`
const PILL_TONE = 'bg-white/[0.08] text-white/85 enabled:hover:bg-white/[0.16]'
const PILL = `${PILL_SHAPE} ${PILL_TONE}`
const ICON_SHAPE = `grid size-6 shrink-0 place-items-center rounded-full transition ${FOCUS}`
const ICON_BTN = `${ICON_SHAPE} text-white/55 hover:bg-white/[0.14] hover:text-white`
const FIELD = 'h-6 min-w-0 flex-1 rounded-lg bg-white/[0.07] px-2 text-[12px] font-semibold text-white outline-none transition placeholder:font-medium placeholder:text-white/30 focus:bg-white/[0.12]'

/** De onde o perfil novo parte */
type Source = 'now' | TemplateId
const SOURCES: { id: Source; label: string }[] = [
  { id: 'now', label: 'Como está agora' },
  { id: 'minimal', label: TEMPLATE_LABEL.minimal },
  { id: 'default', label: TEMPLATE_LABEL.default },
]

// Ajustes › Aparência › Perfis: a lista dos perfis salvos (ligar, voltar como estava, renomear, ícone, apagar) e o Novo perfil.
// O perfil ligado são os ajustes de agora: mexer em qualquer ajuste dele já vale, sem salvar aqui. Só existe com a capacidade profiles
export function SettingsProfiles({ settings, onChange, onNavigate, onTyping }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void; onTyping: (typing: boolean) => void }) {
  const { profiles, undo } = useProfiles()
  const canAuto = useCan('profilesAuto')
  const canTransfer = useCan('settingsTransfer')
  // Um de cada vez: o perfil com o ⋯ aberto ou o formulário do novo
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const close = () => {
    setEditing(null)
    setCreating(false)
  }
  useEscBack(editing !== null || creating, close)
  useEffect(() => askProfiles(), []) // a lista de agora, sem o erro de um pedido antigo

  const runUndo = () => {
    const before = undoProfile()
    if (before) onChange(withProfileOf(settings, before)) // só o que é do perfil: um ajuste global mudado nesses 10 s fica
  }

  return (
    <section aria-label="Perfis" className="card relative flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 py-2.5">
      <div className="flex shrink-0 items-center gap-2 px-1.5">
        <SettingsTabs page="profiles" onNavigate={onNavigate} />
        <span className="flex-1" />
        {undo && (
          <button type="button" data-undo onClick={runUndo} title={undo.kind === 'apply' ? 'Ligar de novo o perfil de antes' : 'Desfazer o "Voltar como estava"'} className={`flex h-6 shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 text-[12px] font-semibold text-emerald-200 transition hover:bg-emerald-400/25 ${FOCUS}`}>
            <Undo2 size={12} />
            Desfazer
          </button>
        )}
      </div>

      <div data-profiles-scroll className="notch-nav notch-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto px-1.5">
        {profiles.error && (
          <p role="alert" className="shrink-0 px-1 text-[11px] leading-snug text-amber-300">
            {PROFILE_ERROR_TEXT[profiles.error]}
          </p>
        )}
        <ul data-setting="profiles.list" aria-label="Perfis salvos" className="flex shrink-0 flex-col gap-1">
          {profiles.items.length === 0 && <li className="px-1 text-[11.5px] leading-snug text-white/50">Um perfil guarda o modo, os itens, o estilo, o Neko e o som, e troca tudo com um clique. Ao criar o primeiro, o jeito de agora também fica guardado, como "Principal".</li>}
          {profiles.items.map((item) => (
            <ProfileRow
              key={item.id}
              item={item}
              profiles={profiles}
              open={editing === item.id}
              onOpen={(open) => {
                close()
                if (open) setEditing(item.id)
              }}
              onRestore={() => restoreProfile(settings)}
              onTyping={onTyping}
            />
          ))}
        </ul>

        <div data-setting="profiles.new" className="shrink-0">
          {creating ? (
            <NewProfile profiles={profiles} settings={settings} onClose={close} onTyping={onTyping} />
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={profiles.items.length >= profiles.max}
                onClick={() => {
                  close()
                  setCreating(true)
                }}
                className={PILL}
              >
                <Plus size={12} />
                Novo perfil
              </button>
              {profiles.items.length >= profiles.max && <span className="text-[11px] text-white/45">Máximo de {profiles.max} perfis.</span>}
            </div>
          )}
        </div>

        {canAuto && profiles.items.length > 0 && (
          <div data-setting="profiles.auto" className="shrink-0">
            <SettingsProfileAuto profiles={profiles} />
          </div>
        )}
        {canTransfer && (
          <div data-setting="profiles.transfer" className="shrink-0">
            <SettingsTransfer />
          </div>
        )}
      </div>
      {canTransfer && <SettingsTransferSheet />}
    </section>
  )
}

interface RowProps {
  item: ProfileItem
  profiles: ProfilesState
  /** o ⋯ está aberto */
  open: boolean
  onOpen: (open: boolean) => void
  onRestore: () => void
  onTyping: (typing: boolean) => void
}

function ProfileRow({ item, profiles, open, onOpen, onRestore, onTyping }: RowProps) {
  const on = item.id === profiles.active
  const changed = on && profiles.changed
  const Icon = PROFILE_ICONS[item.icon].icon
  return (
    <li data-profile={item.id} data-active={on || undefined} className={`rounded-xl px-2 py-0.5 ${on ? 'bg-white/[0.1]' : 'bg-white/[0.04]'}`}>
      <div className="flex h-7 items-center gap-2">
        <Icon size={14} className="shrink-0 text-white/65" />
        <span className="min-w-0 truncate text-[12.5px] font-semibold text-white/90">{item.name}</span>
        <span className="shrink-0 text-[11px] text-white/45">{PROFILE_LAYOUT_LABEL[item.layout]}</span>
        <span className="flex-1" />
        {on && <span className="shrink-0 text-[11px] font-semibold text-emerald-300/90">{changed ? 'Ligado · mudado' : 'Ligado'}</span>}
        {changed && (
          <button type="button" onClick={onRestore} title="Volta os ajustes para como estavam quando este perfil foi ligado" className={PILL}>
            Voltar como estava
          </button>
        )}
        {!on && (
          <button type="button" onClick={() => applyProfile(item.id)} aria-label={`Ligar o perfil ${item.name}`} className={PILL}>
            Ligar
          </button>
        )}
        <button type="button" aria-expanded={open} aria-label={`Nome, ícone e apagar: ${item.name}`} title="Nome, ícone e apagar" onClick={() => onOpen(!open)} className={open ? `${ICON_SHAPE} bg-white/[0.14] text-white` : ICON_BTN}>
          <Ellipsis size={14} />
        </button>
      </div>
      {open && <ProfileEditor item={item} profiles={profiles} onClose={() => onOpen(false)} onTyping={onTyping} />}
    </li>
  )
}

// O ⋯ do perfil: nome (grava no Enter ou ao sair do campo; Esc desiste), ícone (na hora) e apagar (dois cliques)
function ProfileEditor({ item, profiles, onClose, onTyping }: { item: ProfileItem; profiles: ProfilesState; onClose: () => void; onTyping: (typing: boolean) => void }) {
  const typing = useTypingField(onTyping)
  const { armedId, press, cancelIf } = useConfirm()
  const [draft, setDraft] = useState(item.name)
  const dropped = useRef(false) // Esc: o campo sai da tela sem gravar
  const name = cleanProfileName(draft)
  const used = profileNamed(profiles.items, name, item.id) !== null
  const goodName = name && !used ? name : item.name
  const commit = () => {
    if (dropped.current || used) return
    setDraft(goodName)
    if (goodName !== item.name) renameProfile(item.id, goodName, item.icon)
  }
  const last = profiles.items.length === 1
  return (
    <div className="flex flex-col gap-1 pt-0.5 pb-1.5 pl-[22px]">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          maxLength={PROFILE_NAME_MAX}
          aria-label="Nome do perfil"
          spellCheck={false}
          autoComplete="off"
          onFocus={typing.onFocus}
          onBlur={() => {
            typing.onBlur()
            commit()
          }}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            else if (event.key === 'Escape') {
              dropped.current = true
              swallow(event)
              onClose()
            }
          }}
          className={FIELD}
        />
        <IconPicker value={item.icon} onPick={(icon) => renameProfile(item.id, goodName, icon)} />
        <button
          type="button"
          onClick={() => {
            if (press('delete')) {
              dropped.current = true
              deleteProfile(item.id)
              onClose()
            }
          }}
          onMouseLeave={() => cancelIf('delete')}
          title={last ? 'É o último: os ajustes de agora ficam como estão' : item.id === profiles.active ? 'Ao apagar o ligado, outro perfil é ligado no lugar' : undefined}
          className={`${PILL_SHAPE} ${armedId === 'delete' ? MENU_DANGER : PILL_TONE}`}
        >
          <Trash2 size={12} />
          {armedId === 'delete' ? confirmLabel('Apagar') : 'Apagar'}
        </button>
      </div>
      {used && (
        <p role="alert" className="text-[11px] leading-snug text-amber-300">
          {NAME_USED_TEXT}
        </p>
      )}
    </div>
  )
}

// Perfil novo: nome, ícone e de onde ele parte. Mínimo e Padrão já trazem o nome; se já há um perfil com ele, o botão liga esse em vez de criar outro
function NewProfile({ profiles, settings, onClose, onTyping }: { profiles: ProfilesState; settings: NotchSettings; onClose: () => void; onTyping: (typing: boolean) => void }) {
  const typing = useTypingField(onTyping)
  const [draft, setDraft] = useState('')
  const [icon, setIcon] = useState<ProfileIcon>(DEFAULT_PROFILE_ICON)
  const [source, setSource] = useState<Source>('now')
  const template = source === 'now' ? null : TEMPLATE_LABEL[source]
  const name = cleanProfileName(draft) || (template ?? '')
  const same = name ? profileNamed(profiles.items, name) : null
  const existing = same && template && name.toLowerCase() === template.toLowerCase() ? same : null
  const isOn = existing?.id === profiles.active
  const ready = existing ? !isOn : name !== '' && !same
  const submit = () => {
    if (!ready) return
    if (existing) applyProfile(existing.id)
    else createProfile(name, icon, source === 'now' ? undefined : templateSettings(source, settings))
    onClose()
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-white/[0.04] px-2 py-1.5">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          maxLength={PROFILE_NAME_MAX}
          aria-label="Nome do perfil novo"
          placeholder={template ?? 'Nome (ex.: Trabalho)'}
          spellCheck={false}
          autoComplete="off"
          onFocus={typing.onFocus}
          onBlur={typing.onBlur}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit()
            else if (event.key === 'Escape') {
              swallow(event)
              onClose()
            }
          }}
          className={FIELD}
        />
        <IconPicker value={icon} onPick={setIcon} />
        <button type="button" disabled={!ready} onClick={submit} className={PILL}>
          {existing ? (isOn ? 'Já ligado' : `Ligar o ${existing.name}`) : 'Criar e ligar'}
        </button>
        <button type="button" onClick={onClose} title="Desistir" aria-label="Desistir do perfil novo" className={ICON_BTN}>
          <X size={13} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-[11px] font-medium text-white/50">A partir de</span>
        <Segmented options={SOURCES} value={source} onChange={setSource} fit />
      </div>
      {same && !existing && (
        <p role="alert" className="text-[11px] leading-snug text-amber-300">
          {NAME_USED_TEXT}
        </p>
      )}
    </div>
  )
}

function IconPicker({ value, onPick }: { value: ProfileIcon; onPick: (icon: ProfileIcon) => void }) {
  return (
    <div className="flex shrink-0 gap-0.5" role="radiogroup" aria-label="Ícone">
      {PROFILE_ICON_IDS.map((id) => {
        const { label, icon: Icon } = PROFILE_ICONS[id]
        return (
          <button key={id} type="button" role="radio" aria-checked={value === id} aria-label={label} title={label} onClick={() => onPick(id)} className={`grid size-6 place-items-center rounded-full transition ${FOCUS} ${value === id ? 'bg-white text-black' : 'text-white/60 hover:bg-white/[0.14]'}`}>
            <Icon size={13} />
          </button>
        )
      })}
    </div>
  )
}

// O Esc do campo fecha só o formulário, não o notch
function swallow(event: KeyboardEvent) {
  event.preventDefault()
  event.stopPropagation()
}
