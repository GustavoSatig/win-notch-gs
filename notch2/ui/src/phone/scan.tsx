import { useEffect, useRef, useState } from 'react'
import { pair } from './phone-api'
import { ERROR_TEXT, guessDeviceName, LINK_ERROR_TEXT, parsePairLink, type ApiErrorKind } from './phone-logic'
import { CARRY_HINT } from './panel-carry'
import { MAX_NOTES, MAX_NOTES_TEXT } from './panel-store'

// Adicionar um note ao painel: ler o QR do notch dele (câmera, quando o navegador tem BarcodeDetector) ou colar o link do QR.
// O QR é o consentimento: nada é descoberto sozinho. O código do QR só vale uma vez e 5 minutos, e só é trocado com o endereço do próprio QR.

const BUTTON = 'h-12 w-full rounded-full text-base font-semibold transition active:scale-[0.98] disabled:opacity-50'
const CARD = 'rounded-2xl bg-white/[0.06] p-4'
const FIELD = 'h-11 w-full rounded-xl bg-black/40 px-3 text-base text-white outline-none ring-1 ring-white/15 focus:ring-emerald-400/60'

export interface PairedNote {
  host: string
  token: string
  pcName: string
  deviceId: string
  deviceName: string
}

/** Troca o código do QR pelo token deste aparelho no note `host` (o nome do aparelho aparece na lista de Ajustes › Celular do PC) */
export function PairScreen({ host, code, carryHint, onDone, onCancel }: { host: string; code: string; carryHint: boolean; onDone: (note: PairedNote) => void; onCancel: () => void }) {
  const [name, setName] = useState(() => guessDeviceName(navigator.userAgent))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiErrorKind | null>(null)
  const connect = async () => {
    setBusy(true)
    setError(null)
    const deviceName = name.trim() || 'Celular'
    const result = await pair(host, code, deviceName)
    setBusy(false)
    if (result.ok) onDone({ host, token: result.data.token, pcName: result.data.pcName, deviceId: result.data.deviceId, deviceName })
    else setError(result.error)
  }
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-5">
      <h1 className="text-xl font-semibold">Conectar ao notch</h1>
      <p className="break-all text-xs text-white/45">{host}</p>
      {carryHint && <p className="text-sm text-white/60">{CARRY_HINT}</p>}
      <div className={CARD}>
        <label className="flex flex-col gap-2 text-sm text-white/70">
          Nome deste aparelho
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={FIELD} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {ERROR_TEXT[error]}
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => void connect()} className={`${BUTTON} bg-emerald-400 text-black`}>
        {busy ? 'Conectando…' : 'Conectar'}
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className="text-center text-sm text-white/55 underline decoration-white/25 underline-offset-4 disabled:opacity-40">
        Cancelar
      </button>
    </div>
  )
}

// ---------- câmera ----------

interface DetectedCode {
  rawValue: string
}
interface QrDetector {
  detect: (source: HTMLVideoElement) => Promise<DetectedCode[]>
}
type QrDetectorCtor = new (options: { formats: string[] }) => QrDetector

const detectorCtor = (): QrDetectorCtor | null => (typeof window !== 'undefined' ? ((window as unknown as { BarcodeDetector?: QrDetectorCtor }).BarcodeDetector ?? null) : null)

/** O navegador lê QR pela câmera? (BarcodeDetector é do Chrome/Android; no resto fica o link colado) */
const canScan = (): boolean => detectorCtor() !== null && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

function ScanCamera({ onText, onCancel }: { onText: (text: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  // o leitor roda uma vez só; o que ele chama fica sempre o mais novo (senão a câmera reiniciaria a cada tela redesenhada)
  const textRef = useRef(onText)
  useEffect(() => {
    textRef.current = onText
  })
  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: number | undefined
    let alive = true
    void (async () => {
      try {
        const Detector = detectorCtor()
        if (!Detector) throw new Error('sem leitor')
        const detector = new Detector({ formats: ['qr_code'] })
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (!alive || !video.current) return stream.getTracks().forEach((t) => t.stop())
        video.current.srcObject = stream
        await video.current.play()
        timer = window.setInterval(() => {
          if (!video.current) return
          void detector
            .detect(video.current)
            .then((codes) => {
              if (alive && codes[0]?.rawValue) {
                alive = false
                textRef.current(codes[0].rawValue)
              }
            })
            .catch(() => {})
        }, 300)
      } catch {
        if (alive) setError('Não consegui abrir a câmera. Libere a câmera para este site ou cole o link do QR.')
      }
    })()
    return () => {
      alive = false
      window.clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return (
    <div className={`${CARD} flex flex-col gap-3`}>
      {error ? (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      ) : (
        <video ref={video} muted playsInline className="aspect-square w-full rounded-xl bg-black object-cover" />
      )}
      <button type="button" onClick={onCancel} className={`${BUTTON} bg-white/10 text-white/85 ring-1 ring-white/15`}>
        Fechar a câmera
      </button>
    </div>
  )
}

// ---------- adicionar ----------

export function AddNote({
  panelHost,
  knownHosts,
  noteCount,
  onLink,
  onOffline,
  onCancel,
}: {
  panelHost: string
  knownHosts: readonly string[]
  noteCount: number
  onLink: (host: string, code: string, repeated: boolean) => void
  onOffline: (label: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState('')
  const [error, setError] = useState<'formato' | 'rede' | null>(null)
  const [repeated, setRepeated] = useState<{ host: string; code: string } | null>(null)
  const [camera, setCamera] = useState(false)
  const [offlineLabel, setOfflineLabel] = useState('ThinkPad')
  const full = noteCount >= MAX_NOTES

  const submit = (raw: string) => {
    setError(null)
    setRepeated(null)
    const result = parsePairLink(raw, panelHost, knownHosts)
    if (result.ok) onLink(result.host, result.code, false)
    else if (result.error === 'repetido') setRepeated({ host: result.host, code: result.code })
    else setError(result.error)
  }
  // a câmera lê um QR e cai no mesmo caminho do link colado
  const fromCamera = (raw: string) => {
    setCamera(false)
    setText(raw)
    submit(raw)
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-4 p-5">
      <h1 className="text-xl font-semibold">Adicionar note</h1>
      {full ? (
        <p className="text-sm text-amber-300">{MAX_NOTES_TEXT}</p>
      ) : (
        <>
          <p className="text-sm text-white/65">No notch do outro PC, abra Ajustes › Celular, toque em &quot;Conectar celular&quot; e leia o QR aqui (ou cole o link dele).</p>
          {camera ? (
            <ScanCamera onText={fromCamera} onCancel={() => setCamera(false)} />
          ) : (
            canScan() && (
              <button type="button" onClick={() => setCamera(true)} className={`${BUTTON} bg-emerald-400 text-black`}>
                Ler o QR com a câmera
              </button>
            )
          )}
          <div className={`${CARD} flex flex-col gap-3`}>
            <label className="flex flex-col gap-2 text-sm text-white/70">
              Link do QR
              <input value={text} onChange={(e) => setText(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://…ts.net/#parear=…" className={FIELD} />
            </label>
            <button type="button" disabled={!text.trim()} onClick={() => submit(text)} className={`${BUTTON} bg-white/10 text-white/90 ring-1 ring-white/15`}>
              Continuar
            </button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-rose-300">
              {LINK_ERROR_TEXT[error]}
            </p>
          )}
          {repeated && (
            <div role="alert" className={`${CARD} flex flex-col gap-3`}>
              <p className="text-sm text-amber-200">{LINK_ERROR_TEXT.repetido}</p>
              <button type="button" onClick={() => onLink(repeated.host, repeated.code, true)} className={`${BUTTON} bg-emerald-400 text-black`}>
                Conectar de novo
              </button>
            </div>
          )}
        </>
      )}
      <div className={`${CARD} flex flex-col gap-3`}>
        <p className="text-sm font-semibold text-white/80">PC sem Tailscale (da empresa)</p>
        <p className="text-sm text-white/55">Entra no painel só como lembrete: &quot;fora da rede&quot;, sem conexão. Em PC da empresa, não instale o Tailscale.</p>
        <label className="flex flex-col gap-2 text-sm text-white/70">
          Nome
          <input value={offlineLabel} onChange={(e) => setOfflineLabel(e.target.value)} maxLength={40} className={FIELD} />
        </label>
        <button type="button" disabled={full} onClick={() => onOffline(offlineLabel)} className={`${BUTTON} bg-white/10 text-white/90 ring-1 ring-white/15`}>
          Adicionar sem Tailscale
        </button>
      </div>
      <button type="button" onClick={onCancel} className="text-center text-sm text-white/55 underline decoration-white/25 underline-offset-4">
        Voltar ao painel
      </button>
    </div>
  )
}
