import { useEffect, useState } from 'react'
import { ChevronDown, Gamepad2, LifeBuoy, Monitor, Wifi } from 'lucide-react'
import { OptionRow } from './option-row'
import { Field } from './settings-parts'
import { useEscBack } from '../hooks/use-esc-back'
import { askProfileAuto, saveProfileAuto, useProfileAuto } from '../hooks/use-profile-auto'
import { useCan } from '../hooks/use-capabilities'
import { hasCondition, monitorOptions, networkOptions, profileAutoStatus, whenChoice, whenSummary, type WhenOption } from '../lib/profile-auto'
import { PROFILE_ICONS, type ProfileAutoState, type ProfileItem, type ProfilesState, type ProfileWhenChoice } from '../lib/profile-set'

const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'

export interface SettingsProfileAutoProps {
  profiles: ProfilesState
}

// Perfis › Trocar sozinho: em que situação cada perfil liga sem ninguém pedir. Quem decide e troca é o host (host/profiles-auto.ps1).
// A página só monta isto com a capacidade profilesAuto e com algum perfil criado
export function SettingsProfileAuto({ profiles }: SettingsProfileAutoProps) {
  const auto = useProfileAuto()
  const [open, setOpen] = useState<string | null>(null)
  useEscBack(open !== null, () => setOpen(null))
  // ligar ou apagar um perfil muda o motivo e o que segura: pede de novo
  const signature = `${profiles.active}|${profiles.items.map((p) => p.id).join()}`
  useEffect(() => askProfileAuto(), [signature])

  const used = profiles.items.some((p) => hasCondition(p.when))
  const status = used ? profileAutoStatus(auto) : ''
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2 px-1">
        <h3 className="shrink-0 text-[12px] font-semibold text-white/80">Trocar sozinho</h3>
        <p data-auto-status role="status" title={status || undefined} className="min-w-0 flex-1 truncate text-right text-[11px] text-white/50">
          {status}
        </p>
      </div>
      {!used && <p className="px-1 text-[11px] leading-snug text-white/50">Escolha quando cada perfil liga sem você pedir. Ligar um perfil na mão vale até a situação mudar.</p>}
      <ul aria-label="Quando cada perfil liga sozinho" className="flex flex-col gap-1">
        {profiles.items.map((item) => (
          <AutoRow key={item.id} item={item} auto={auto} open={open === item.id} onToggle={() => setOpen(open === item.id ? null : item.id)} />
        ))}
      </ul>
    </div>
  )
}

function AutoRow({ item, auto, open, onToggle }: { item: ProfileItem; auto: ProfileAutoState; open: boolean; onToggle: () => void }) {
  const Icon = PROFILE_ICONS[item.icon].icon
  const summary = whenSummary(item)
  return (
    <li data-profile-auto={item.id} className="rounded-xl bg-white/[0.04] px-2 py-0.5">
      <button type="button" aria-expanded={open} aria-label={`Quando ligar o perfil ${item.name}: ${summary}`} onClick={onToggle} className={`flex h-7 w-full items-center gap-2 rounded-lg text-left ${FOCUS}`}>
        <Icon size={14} className="shrink-0 text-white/65" />
        <span className="max-w-[45%] shrink-0 truncate text-[12.5px] font-semibold text-white/90">{item.name}</span>
        <span title={summary} className="min-w-0 flex-1 truncate text-right text-[11px] text-white/50">
          {summary}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-white/40 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <AutoSheet item={item} auto={auto} />}
    </li>
  )
}

// A folha das condições: cada mudança grava na hora
function AutoSheet({ item, auto }: { item: ProfileItem; auto: ProfileAutoState }) {
  const { when } = item
  const canGame = useCan('gameMode') // sem o Modo Jogo (ou com o pacote Jogos desligado) a condição some; o valor salvo fica e volta ao religar
  const change = (next: Partial<ProfileWhenChoice>) => saveProfileAuto(item.id, { ...whenChoice(when), ...next }, item.fallback)
  const many = Number(when.game) + Number(when.monitor !== null) + Number(when.network !== null) > 1
  return (
    <div data-auto-sheet className="flex flex-col gap-1 pt-0.5 pb-1.5">
      {canGame && <OptionRow compact icon={<Gamepad2 size={14} />} label="Modo Jogo ligado" detail="Liga este perfil enquanto o Modo Jogo estiver ligado" on={when.game} disabled={false} onToggle={() => change({ game: !when.game })} />}
      <Field icon={<Monitor size={14} />} label="Monitor">
        <Choices label="Monitor" away="desligado" options={monitorOptions(when, auto)} onPick={(monitor) => change({ monitor })} />
      </Field>
      <Field icon={<Wifi size={14} />} label="Rede">
        <Choices label="Rede" away="fora dela" options={networkOptions(when, auto)} onPick={(network) => change({ network })} />
      </Field>
      {auto.networks.length === 0 && <p className="pl-[42px] text-[11px] leading-snug text-white/50">Sem rede agora. Para escolher uma, conecte nela primeiro.</p>}
      {many && <p className="pl-[42px] text-[11px] leading-snug text-white/50">Só liga quando tudo que está marcado vale ao mesmo tempo.</p>}
      <OptionRow
        compact
        icon={<LifeBuoy size={14} />}
        label="Usar quando nada casar"
        detail={item.fallback ? 'Sempre há um: para tirar daqui, marque em outro perfil' : 'Liga este perfil quando nenhuma condição de nenhum perfil vale'}
        on={item.fallback}
        disabled={item.fallback}
        onToggle={() => saveProfileAuto(item.id, whenChoice(when), true)}
      />
    </div>
  )
}

function Choices<T extends string | null>({ label, away, options, onPick }: { label: string; away: string; options: WhenOption<T>[]; onPick: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => {
        const text = o.away ? `${o.label} (${away})` : o.label
        return (
          <button
            key={o.value ?? ''}
            type="button"
            role="radio"
            aria-checked={o.on}
            title={text}
            onClick={() => {
              if (!o.on) onPick(o.value)
            }}
            className={`h-6 max-w-full truncate rounded-full px-2.5 text-[11.5px] font-semibold transition ${FOCUS} ${o.on ? 'bg-white/[0.18] text-white' : 'bg-white/[0.05] text-white/55 hover:text-white/85'}`}
          >
            {text}
          </button>
        )
      })}
    </div>
  )
}
