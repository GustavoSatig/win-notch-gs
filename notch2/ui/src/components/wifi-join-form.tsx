import { useState, type KeyboardEvent } from 'react'
import { ChevronLeft, Eye, EyeOff, LoaderCircle, Lock, TriangleAlert, Wifi } from 'lucide-react'
import { useTypingField } from '../hooks/use-typing-field'
import { passwordProblem, SECURITY_LABEL, ssidValid, type JoinRequest, type JoinSecurity, type NearbyNetwork } from '../lib/network'

interface WifiJoinFormProps {
  /** rede da lista; null = rede oculta (pede o nome e a segurança) */
  network: NearbyNetwork | null
  /** entrando na rede agora */
  busy: boolean
  /** texto do último erro (já em português) */
  error: string | null
  onTyping: (typing: boolean) => void
  onSubmit: (request: JoinRequest) => void
  onBack: () => void
}

const SECURITIES: JoinSecurity[] = ['wpa2', 'wpa3', 'open']

// Formulário dentro do card de redes: senha (com olho para mostrar) e Conectar; rede oculta também pede o nome e a segurança
export function WifiJoinForm({ network, busy, error, onTyping, onSubmit, onBack }: WifiJoinFormProps) {
  const hidden = !network
  const [ssid, setSsid] = useState(network?.ssid ?? '')
  const [security, setSecurity] = useState<JoinSecurity>(network && network.security !== 'other' && network.security !== 'enterprise' ? network.security : 'wpa2')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const typing = useTypingField(onTyping)

  const needsPassword = security !== 'open'
  const problem = needsPassword ? passwordProblem(security, password) : null
  const showProblem = needsPassword && password.length > 0 && problem
  const valid = ssidValid(ssid) && !problem && (!needsPassword || password.length > 0)
  const submit = () => {
    if (!valid || busy) return
    onSubmit({ ssid, security, hidden, ...(needsPassword ? { password } : {}) })
  }
  // Esc sai do campo e volta para a lista (não fecha o painel)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onBack()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      submit()
    }
  }
  const field =
    'h-7 min-w-0 flex-1 [&::-ms-reveal]:hidden rounded-lg bg-white/[0.06] px-2.5 text-[12px] text-white/90 outline-none placeholder:text-white/30 focus:bg-white/[0.09] focus:ring-1 focus:ring-white/20 disabled:opacity-60'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      <div className="flex h-5 items-center gap-1 px-0.5">
        <button type="button" onClick={onBack} title="Voltar para a lista" className="grid size-5 shrink-0 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white">
          <ChevronLeft size={14} />
        </button>
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-white/85">{hidden ? 'Rede oculta' : network.ssid}</span>
        {network && (
          <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-white/45">
            {network.security !== 'open' && <Lock size={10.5} />}
            {SECURITY_LABEL[network.security]}
          </span>
        )}
      </div>

      <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1.5">
        {hidden && (
          <>
            <div className="flex items-center px-0.5">
              <input
                value={ssid}
                onChange={(event) => setSsid(event.target.value)}
                onFocus={typing.onFocus}
                onBlur={typing.onBlur}
                onKeyDown={onKeyDown}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
                placeholder="Nome da rede (SSID)"
                aria-label="Nome da rede"
                className={field}
              />
            </div>
            <div className="flex gap-1 px-0.5" role="radiogroup" aria-label="Segurança da rede">
              {SECURITIES.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={security === option}
                  disabled={busy}
                  onClick={() => setSecurity(option)}
                  className={`h-6 flex-1 rounded-full text-[11px] font-semibold transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none ${
                    security === option ? 'bg-white/90 text-black' : 'bg-white/[0.06] text-white/60 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {SECURITY_LABEL[option]}
                </button>
              ))}
            </div>
          </>
        )}

        {needsPassword ? (
          <div className="flex items-center gap-1 px-0.5">
            <input
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onFocus={typing.onFocus}
              onBlur={typing.onBlur}
              onKeyDown={onKeyDown}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              placeholder="Senha da rede"
              aria-label="Senha da rede"
              className={field}
            />
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()} // o campo continua com o foco (o teclado do notch não desliga)
              onClick={() => setShow((on) => !on)}
              title={show ? 'Esconder a senha' : 'Mostrar a senha'}
              aria-pressed={show}
              className="grid size-7 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              {show ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        ) : (
          <p className="flex gap-1.5 px-1 text-[11px] leading-snug text-amber-200/90">
            <TriangleAlert size={12} className="mt-px shrink-0" />
            Rede aberta, sem senha: o que você enviar nela pode ser visto por outras pessoas por perto.
          </p>
        )}

        {showProblem ? (
          <p className="px-1 text-[10.5px] text-amber-200/90">{problem}</p>
        ) : needsPassword ? (
          <p className="px-1 text-[10.5px] text-white/40">8 a 63 caracteres. Vai direto ao Windows, o notch não guarda.</p>
        ) : null}

        {error && (
          <p className="flex gap-1.5 rounded-lg bg-rose-500/15 px-2 py-1.5 text-[11px] leading-snug text-rose-200" role="alert">
            <TriangleAlert size={12} className="mt-px shrink-0" />
            {error}
          </p>
        )}

        <div className="mt-auto flex items-center gap-2 px-0.5">
          <button
            type="button"
            onClick={submit}
            disabled={!valid || busy}
            className="flex h-7 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95 disabled:opacity-50 disabled:hover:bg-white/90 disabled:active:scale-100"
          >
            {busy ? <LoaderCircle size={13} className="animate-spin" /> : <Wifi size={13} />}
            {busy ? 'Conectando…' : 'Conectar'}
          </button>
          <button type="button" onClick={onBack} disabled={busy} className="h-7 rounded-full px-3 text-[12px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white disabled:opacity-40">
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}
