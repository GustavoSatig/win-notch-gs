import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadOutbox, fetchOutbox, type NoteTarget } from './phone-api'
import { BTN, BTN_ON } from './control-parts'
import { DOWNLOAD_ERROR_TEXT, DOWNLOADED_MS, downloadedText, fileTitle, progressPercent, visibleFiles, type DownloadErrorKind, type OutboxFile } from './download-logic'

// Arquivo do PC no celular: a faixa "Arquivo do PC: relatorio.pdf (1,5 MB) [Baixar] [Descartar]" no topo do note, em qualquer aba.
// Só aparece quando o PC deixou um arquivo (arrastou para a pílula ou escolheu em Note › Celular). [Baixar] pega o arquivo na ponte (uso único)
// e o entrega ao navegador como download. O arquivo fica só na memória desta página até virar o download: nada vai para armazenamento nem log.

const POLL_MS = 3000

/** Entrega o arquivo ao navegador (<a download> com o endereço do blob) e solta a memória logo depois */
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function FileStrip({ note, onRevoked }: { note: NoteTarget; onRevoked: () => void }) {
  const { host, token } = note
  const [files, setFiles] = useState<OutboxFile[]>([])
  const [current, setCurrent] = useState<{ id: string; received: number; total: number } | null>(null) // o que está baixando agora
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const dismissed = useRef<Set<string>>(new Set()) // só nesta página: o "Descartar" esconde o aviso; o link vence sozinho no PC (10 min)
  const alive = useRef(true)
  const downloading = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    const result = await fetchOutbox({ host, token })
    if (!alive.current || downloading.current) return
    if (result.ok) setFiles(visibleFiles(result.data, dismissed.current))
    else if (result.error === 'revoked') onRevoked()
  }, [host, token, onRevoked])

  // Consulta a cada 3 s, só com a tela visível; ao voltar para a tela, e quando o aviso (push) leva o toque até aqui, consulta na hora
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
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { t?: unknown } | null)?.t === 'arquivo') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    navigator.serviceWorker?.addEventListener('message', onMessage)
    onVisible()
    return () => {
      alive.current = false
      stop()
      downloading.current?.abort()
      document.removeEventListener('visibilitychange', onVisible)
      navigator.serviceWorker?.removeEventListener('message', onMessage)
    }
  }, [refresh])

  // "Baixado" some sozinho
  useEffect(() => {
    if (!message?.ok) return
    const timer = window.setTimeout(() => alive.current && setMessage(null), DOWNLOADED_MS)
    return () => window.clearTimeout(timer)
  }, [message])

  const drop = (file: OutboxFile) => {
    dismissed.current.add(file.id)
    setFiles((list) => list.filter((f) => f.id !== file.id))
  }

  const fail = (error: DownloadErrorKind, file: OutboxFile) => {
    if (error === 'revoked') onRevoked()
    if (error === 'gone' || error === 'changed') drop(file) // sem link (venceu, baixado, cancelado ou mudou): some da faixa; o resto deixa tentar de novo
    setMessage({ ok: false, text: DOWNLOAD_ERROR_TEXT[error] })
  }

  const download = async (file: OutboxFile) => {
    if (downloading.current) return
    const abort = new AbortController()
    downloading.current = abort
    setMessage(null)
    setCurrent({ id: file.id, received: 0, total: file.size })
    const result = await downloadOutbox({ host, token }, file.id, (received, total) => alive.current && setCurrent({ id: file.id, received, total: total || file.size }), abort.signal)
    downloading.current = null
    if (!alive.current) return
    setCurrent(null)
    if (result.ok) {
      saveBlob(result.blob, file.name)
      drop(file)
      setMessage({ ok: true, text: downloadedText(file.name) })
    } else if (!abort.signal.aborted) {
      fail(result.error, file)
    }
  }

  const cancel = () => downloading.current?.abort()

  if (files.length === 0 && !message && !current) return null
  return (
    <section aria-label="Arquivo do PC" className="flex flex-col gap-3 rounded-2xl bg-emerald-400/10 p-4 ring-1 ring-emerald-400/30" data-file-strip>
      {files.map((file) => {
        const mine = current?.id === file.id
        const percent = mine ? progressPercent(current.received, current.total) : null
        return (
          <div key={file.id} className="flex flex-col gap-2" data-file-item>
            <p className="min-w-0 text-sm font-semibold break-words text-emerald-200">Arquivo do PC: {fileTitle(file)}</p>
            {mine ? (
              <>
                <progress max={100} value={percent ?? undefined} aria-label="Progresso do download" className="h-2 w-full overflow-hidden rounded-full accent-emerald-400" />
                <p className="text-xs text-white/60">{percent === null ? 'Baixando…' : `Baixando… ${percent}%`}</p>
                <button type="button" onClick={cancel} className={BTN}>
                  Cancelar
                </button>
              </>
            ) : (
              <div className="flex gap-2">
                <button type="button" disabled={current !== null} onClick={() => void download(file)} className={BTN_ON}>
                  Baixar
                </button>
                <button type="button" disabled={current !== null} onClick={() => drop(file)} className={BTN}>
                  Descartar
                </button>
              </div>
            )}
          </div>
        )
      })}
      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {message.text}
        </p>
      )}
    </section>
  )
}
