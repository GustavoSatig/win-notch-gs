import { useCallback, useEffect, useRef, useState } from 'react'
import { AVELL_LABEL, batteryText, CONTROL_ERROR_TEXT, clampVolume, POWER_LABEL, PROBLEM_TEXT, resetsInText, TAILSCALE_DOWN_DONE, TAILSCALE_DOWN_WARNING, usageTone, type PcBattery, type ActionBody, type AvellMode, type PcData, type UsageAccount } from './control-logic'
import { fetchPc, sendAction, type NoteTarget } from './phone-api'
import { BTN, BTN_ON, Section } from './control-parts'
import { PcApps } from './apps'
import { ClipSend } from './clipboard'
import { PcPower } from './power'
import { PcScreen } from './screen'
import { PcShortcuts } from './shortcuts'
import { PcTouchpad } from './touchpad'
import type { NoteTab } from './phone-logic'

// "Controlar o PC" no detalhe de um note, dividido em abas: linha compacta no topo (CPU · RAM · bateria) e, por aba,
//   Agora: mídia e cota do Claude · Controle: som, Modo Jogo, energia ou perfil da Avell, área de transferência (mandar o texto do celular ao PC), Tailscale · Apps · Tela · Energia (bloquear, suspender, reiniciar, desligar, sair).
// A aba Ajustes é do NoteDetail. O celular só escolhe um comando da lista da ponte; quem faz é o notch do PC (API local).
// Um componente só: o estado e a consulta de 3 s ficam vivos ao trocar de aba (o volume em ajuste não se perde).

const POLL_MS = 3000
const AFTER_ACTION_MS = 600
const VOLUME_DEBOUNCE_MS = 350

const BAR_TONE = { ok: 'bg-emerald-400', warn: 'bg-amber-400', high: 'bg-rose-400' } as const

function UsageCard({ accounts, now }: { accounts: UsageAccount[]; now: number }) {
  if (accounts.length === 0) return null
  return (
    <Section title="Cota do Claude">
      {accounts.map((account, i) => (
        <div key={`${account.plan}-${i}`} className="flex flex-col gap-2">
          {accounts.length > 1 && <p className="text-xs text-white/50">{account.plan || `Conta ${i + 1}`}</p>}
          {account.windows.map((w) => {
            const back = resetsInText(w.resetsAt, now)
            return (
              <div key={w.id} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-white/60">{w.label}</span>
                  <span className="text-white/85">
                    {Math.round(w.used)}%{back ? ` · volta em ${back}` : ''}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="presentation">
                  <div className={`h-full rounded-full ${BAR_TONE[usageTone(w.used)]}`} style={{ width: `${w.used}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </Section>
  )
}

const CARD = 'flex flex-col gap-4 rounded-2xl bg-white/[0.06] p-4'

/** Linha compacta do estado do PC: notch aberto/fechado, Modo Jogo, CPU · RAM · bateria */
function PcLine({ alive, gameMode, pc }: { alive: boolean; gameMode: boolean; pc: PcData['pc'] | null }) {
  const parts = pc ? [`CPU ${pc.cpu ?? '—'}%`, `RAM ${pc.ram ?? '—'}%`, ...(pc.battery ? [`bateria ${batteryText(pc.battery)}`] : [])] : []
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/[0.06] px-4 py-2.5 text-xs text-white/70" aria-label="Estado do PC">
      <span className={alive ? 'font-semibold text-emerald-300' : 'text-white/45'}>● Notch {alive ? 'aberto' : 'fechado'}</span>
      {gameMode && <span className="font-semibold text-amber-300">Modo Jogo</span>}
      {parts.length > 0 && <span className="tabular-nums">{parts.join(' · ')}</span>}
    </div>
  )
}

export function PcControl({ note, pcName, gameMode, notchAlive, tab, mirrored, onRevoked, onBattery }: { note: NoteTarget; pcName: string; gameMode: boolean; notchAlive: boolean; tab: NoteTab; mirrored: boolean; onRevoked: () => void; onBattery?: (battery: PcBattery | null) => void }) {
  const { host, token } = note
  const [data, setData] = useState<PcData | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirmGame, setConfirmGame] = useState(false)
  const [confirmTailscale, setConfirmTailscale] = useState(false)
  const [draft, setDraft] = useState<number | null>(null)
  const alive = useRef(true)
  const volumeTimer = useRef<number | undefined>(undefined)
  // a barra de abas (fora daqui) desenha o ícone de Energia com a bateria do PC
  const battery = data?.pc?.battery ?? null
  useEffect(() => {
    onBattery?.(battery)
  }, [battery?.pct, battery?.plugged, battery?.charging, onBattery]) // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    const result = await fetchPc({ host, token })
    if (!alive.current) return
    setNow(Date.now())
    if (result.ok) setData(result.data)
    else if (result.error === 'revoked') onRevoked()
  }, [host, token, onRevoked])

  // Consulta a cada 3 s, só com a tela visível (a ponte guarda 2 s: abrir várias telas não pesa no PC)
  useEffect(() => {
    alive.current = true
    let timer: number | undefined
    const stop = () => window.clearInterval(timer)
    const start = () => {
      stop()
      void refresh()
      timer = window.setInterval(() => void refresh(), POLL_MS)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : stop())
    document.addEventListener('visibilitychange', onVisible)
    onVisible()
    return () => {
      alive.current = false
      stop()
      window.clearTimeout(volumeTimer.current)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  // Manda um comando; o resultado vira uma frase curta e, no sucesso, o estado é relido logo depois
  const run = useCallback(
    async (key: string, body: ActionBody, done: string) => {
      setBusy(key)
      setNotice(null)
      const result = await sendAction({ host, token }, body)
      if (!alive.current) return
      setBusy(null)
      if (result.ok) {
        setNotice({ ok: true, text: done })
        window.setTimeout(() => alive.current && void refresh(), AFTER_ACTION_MS)
      } else {
        if (result.error === 'revoked') onRevoked()
        setNotice({ ok: false, text: CONTROL_ERROR_TEXT[result.error] })
      }
      return result.ok
    },
    [host, token, refresh, onRevoked],
  )

  // Volume: o controle mostra o que a pessoa escolheu e só manda depois de uma pausa (o limite da ponte é de 8 comandos em 10 s)
  const changeVolume = (value: number) => {
    const v = clampVolume(value)
    setDraft(v)
    window.clearTimeout(volumeTimer.current)
    volumeTimer.current = window.setTimeout(() => {
      void run('volume', { action: 'sound.volume', value: v }, `Volume em ${v}%`).then(() => window.setTimeout(() => alive.current && setDraft(null), AFTER_ACTION_MS + 400))
    }, VOLUME_DEBOUNCE_MS)
  }

  const pc = data?.pc ?? null
  const problem = data?.problem ?? null
  const locked = busy !== null
  const volume = draft ?? pc?.volume ?? 0
  const avell = pc?.avell ?? null
  // Modo Jogo ligado: o notch só aceita mídia, volume, mudo e desligar o Modo Jogo
  const heavyOff = gameMode || problem !== null

  const ready = data !== null
  return (
    <div className="flex flex-col gap-3">
      <PcLine alive={notchAlive} gameMode={gameMode} pc={pc} />
      {problem && (
        <p role="status" className="text-sm text-amber-300">
          {PROBLEM_TEXT[problem]}
        </p>
      )}
      {!ready && <p className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/45">Carregando…</p>}
      {ready && tab === 'now' && (
        <>
          {/* com o notch espelhado a mídia já está nele (com capa); sem ele, só os três botões */}
          {!mirrored && (
            <div className={CARD}>
              <Section title="Mídia">
                <div className="flex gap-2">
                  <button type="button" disabled={locked || problem !== null} onClick={() => void run('prev', { action: 'media.previous' }, 'Faixa anterior')} className={BTN}>
                    ⏮ Anterior
                  </button>
                  <button type="button" disabled={locked || problem !== null} onClick={() => void run('play', { action: 'media.playPause' }, 'Play/pausa enviado')} className={BTN}>
                    ⏯ Play/Pausa
                  </button>
                  <button type="button" disabled={locked || problem !== null} onClick={() => void run('next', { action: 'media.next' }, 'Próxima faixa')} className={BTN}>
                    Próxima ⏭
                  </button>
                </div>
              </Section>
            </div>
          )}
          {data.accounts.length > 0 && (
            <div className={CARD}>
              <UsageCard accounts={data.accounts} now={now} />
            </div>
          )}
        </>
      )}
      {ready && tab === 'control' && (
        <div className={CARD}>
          <PcShortcuts note={note} progress={pc?.shortcut ?? null} disabled={problem !== null} onRevoked={onRevoked} onStarted={() => window.setTimeout(() => alive.current && void refresh(), AFTER_ACTION_MS)} />
          {/* Com o notch espelhado, Som, Modo Jogo e energia já estão na aba Note dele (acima): aqui ficam só os atalhos, a área de transferência e o Tailscale */}
          {!mirrored && (
            <>
          <Section title="Som">
            <label className="flex items-center gap-3 text-sm text-white/70">
              <span className="w-14 shrink-0">Volume</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={volume}
                disabled={problem !== null}
                onChange={(e) => changeVolume(Number(e.target.value))}
                aria-label="Volume do PC"
                className="h-11 min-w-0 flex-1 accent-emerald-400 disabled:opacity-40"
              />
              <span className="w-10 shrink-0 text-right tabular-nums text-white/85">{draft !== null || pc?.volume != null ? `${volume}%` : '—'}</span>
            </label>
            <div className="flex gap-2">
              <button type="button" disabled={locked || problem !== null} aria-pressed={pc?.muted === true} onClick={() => void run('mute', { action: 'sound.muteToggle' }, pc?.muted ? 'Som ligado' : 'Som no mudo')} className={pc?.muted ? BTN_ON : BTN}>
                {pc?.muted ? 'Som no mudo' : 'Silenciar som'}
              </button>
              {(pc === null || pc.micMuted !== null) && (
                <button type="button" disabled={locked || problem !== null} aria-pressed={pc?.micMuted === true} onClick={() => void run('mic', { action: 'mic.muteToggle' }, pc?.micMuted ? 'Microfone ligado' : 'Microfone no mudo')} className={pc?.micMuted ? BTN_ON : BTN}>
                  {pc?.micMuted ? 'Microfone no mudo' : 'Silenciar microfone'}
                </button>
              )}
            </div>
          </Section>

          <Section title="Modo Jogo">
            {confirmGame ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-amber-200">Ligar o Modo Jogo fecha apps e muda o PC para jogar. Ligar mesmo?</p>
                <div className="flex gap-2">
                  <button type="button" disabled={locked} onClick={() => setConfirmGame(false)} className={BTN}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setConfirmGame(false)
                      void run('game', { action: 'game.on', confirm: true }, 'Modo Jogo ligando…')
                    }}
                    className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-amber-400 px-2 text-sm font-semibold text-black transition active:scale-[0.97] disabled:opacity-40"
                  >
                    Ligar
                  </button>
                </div>
              </div>
            ) : gameMode ? (
              <div className="flex gap-2">
                <button type="button" disabled={locked || problem !== null || pc?.gameBusy === true} onClick={() => void run('game', { action: 'game.off' }, 'Modo Jogo desligando…')} className={BTN_ON}>
                  {pc?.gameBusy ? 'Trabalhando…' : 'Modo Jogo ligado: desligar'}
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button type="button" disabled={locked || problem !== null || pc?.gameBusy === true} onClick={() => setConfirmGame(true)} className={BTN}>
                  {pc?.gameBusy ? 'Trabalhando…' : 'Ligar Modo Jogo'}
                </button>
              </div>
            )}
          </Section>

          <Section title={avell ? 'Perfil da Avell' : 'Modo de energia'}>
            {avell ? (
              <div className="flex gap-2">
                {(Object.keys(AVELL_LABEL) as AvellMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={locked || heavyOff || avell.busy}
                    aria-pressed={avell.mode === mode}
                    onClick={() => void run(`avell-${mode}`, { action: `avell.${mode.toLowerCase()}` as ActionBody['action'] }, `Avell: ${AVELL_LABEL[mode]}`)}
                    className={avell.mode === mode ? BTN_ON : BTN}
                  >
                    {AVELL_LABEL[mode]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex gap-2">
                {(Object.keys(POWER_LABEL) as (keyof typeof POWER_LABEL)[]).map((mode) => (
                  <button key={mode} type="button" disabled={locked || heavyOff} aria-pressed={pc?.powerMode === mode} onClick={() => void run(`power-${mode}`, { action: `power.${mode}` }, `Energia: ${POWER_LABEL[mode]}`)} className={pc?.powerMode === mode ? BTN_ON : BTN}>
                    {POWER_LABEL[mode]}
                  </button>
                ))}
              </div>
            )}
            {gameMode && <p className="text-xs text-white/45">No Modo Jogo a energia fica como está.</p>}
            {avell?.busy && <p className="text-xs text-white/45">Trocando o perfil…</p>}
          </Section>
            </>
          )}

          <Section title="Área de transferência">
            <ClipSend note={note} disabled={problem !== null} onRevoked={onRevoked} />
          </Section>

          <Section title="Tailscale">
            {confirmTailscale ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-amber-200">{TAILSCALE_DOWN_WARNING}</p>
                <div className="flex gap-2">
                  <button type="button" disabled={locked} onClick={() => setConfirmTailscale(false)} className={BTN}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setConfirmTailscale(false)
                      void run('tailscale', { action: 'tailscale.down', confirm: true }, TAILSCALE_DOWN_DONE)
                    }}
                    className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-amber-400 px-2 text-sm font-semibold text-black transition active:scale-[0.97] disabled:opacity-40"
                  >
                    Desconectar
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button type="button" disabled={locked || heavyOff} onClick={() => setConfirmTailscale(true)} className={BTN}>
                  Desconectar este note
                </button>
              </div>
            )}
            <p className="text-xs text-white/45">Para ligar de novo, use o notch no PC (Ajustes › Celular ou a fileira da aba Controle).</p>
          </Section>
        </div>
      )}
      {ready && tab === 'apps' && (
        <div className={CARD}>
          <PcApps note={note} gameMode={gameMode} disabled={problem !== null} onRevoked={onRevoked} />

        </div>
      )}
      {ready && tab === 'screen' && (
        <div className={CARD}>
          <PcScreen note={note} info={pc?.screen ?? null} gameMode={gameMode} blocked={problem !== null} onRevoked={onRevoked} />
          <PcTouchpad note={note} enabled={pc?.touchpad === true} volume={pc?.volume ?? null} gameMode={gameMode} blocked={problem !== null} onRevoked={onRevoked} />

        </div>
      )}
      {ready && tab === 'power' && (
        <div className={CARD}>
          <PcPower note={note} pcName={pcName} gameMode={gameMode} problem={problem !== null} pending={pc?.pendingPower ?? null} onChanged={() => void refresh()} onRevoked={onRevoked} />
        </div>
      )}
      {notice && !problem && (
        <p role="status" className={`text-sm ${notice.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {notice.text}
        </p>
      )}
    </div>
  )
}
