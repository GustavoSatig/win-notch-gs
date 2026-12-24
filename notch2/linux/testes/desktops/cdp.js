'use strict'
// Fala com a página do notch pela porta de depuração do Electron (protocolo do DevTools), só em 127.0.0.1.
// Usa o fetch e o WebSocket do próprio Node (22 ou mais novo). Quem usa: casos.js.

const CALL_MS = 10000

/** A página do notch na lista /json (o dock de "Os dois" é about:blank e não conta) @param {any[]} targets */
const pickPage = (targets) => (Array.isArray(targets) ? targets : []).find((t) => t && t.type === 'page' && String(t.url).startsWith('notch://app/')) || null

/**
 * Cliente mínimo: call(método, parâmetros) e evaluate(expressão). Resposta com erro ou conexão fechada rejeita a chamada.
 * @param {string} url webSocketDebuggerUrl @param {typeof WebSocket} [Socket] só o teste troca
 */
async function connect(url, Socket = WebSocket) {
  const ws = new Socket(url)
  let next = 0
  /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void, timer: NodeJS.Timeout }>} */
  const waiting = new Map()

  ws.onmessage = (event) => {
    const msg = JSON.parse(String(event.data))
    const w = msg.id ? waiting.get(msg.id) : undefined
    if (!w) return
    waiting.delete(msg.id)
    clearTimeout(w.timer)
    if (msg.error) w.reject(new Error(`DevTools: ${msg.error.message}`)); else w.resolve(msg.result)
  }
  ws.onclose = () => {
    for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error('DevTools: conexão fechada')) }
    waiting.clear()
  }
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error(`DevTools: não conectou em ${url}`)) })

  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`DevTools: ${method} sem resposta em ${CALL_MS / 1000} s`)) }, CALL_MS)
    waiting.set(id, { resolve, reject, timer })
    ws.send(JSON.stringify({ id, method, params }))
  })

  /** Roda a expressão na página e devolve o valor; exceção na página vira erro aqui @param {string} expression */
  async function evaluate(expression) {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(`página: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`)
    return r.result.value
  }

  return { call, evaluate, close: () => ws.close() }
}

/** Espera a página do notch aparecer e conecta nela @param {number} port @param {number} timeoutMs */
async function connectPage(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      const page = pickPage(await (await fetch(`http://127.0.0.1:${port}/json`)).json())
      if (page) return await connect(page.webSocketDebuggerUrl)
    } catch { /* a porta ainda não abriu */ }
    if (Date.now() > deadline) throw new Error(`a página do notch não apareceu na porta ${port} em ${timeoutMs / 1000} s`)
    await new Promise((r) => setTimeout(r, 150))
  }
}

module.exports = { pickPage, connect, connectPage }
