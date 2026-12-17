// Montagem das cenas do Celular › O notch inteiro no celular (partes com Fila e Agentes): a mesma da `celular-notch-note` (PWA de verdade, ponte real numa
// porta aleatória de 127.0.0.1, host falso que grava os lotes de espelho\<seq>.json, lê interface\<id>.json e atende o state.get, dados temporários,
// Tailscale falso), num lugar só para as duas cenas. Fica FORA de tools/scenes/ porque o preview.mjs carrega todo .mjs dessa pasta como cena.
// Nada vai ao disco além da pasta temporária. Precisa do dist atual (npm run build antes).
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

/**
 * Sobe a ponte e o host falso e pareia o celular da cena (390x780, header do Tailscale falso). Devolve null se o dist/phone não existe.
 * @param ctx ajudantes do tools/preview.mjs
 * @param opts.name prefixo da pasta temporária
 * @param opts.snapshot () => mensagens do host que o lote reset leva (capabilities, notchConfig, claude, ...)
 * @param opts.onInterface (pedido, { batch }) => void: cada interface\<id>.json que o celular mandou (a cena responde como o host faria)
 */
export async function montar(ctx, { name, snapshot, onInterface = () => {} }) {
  const { fs, path, call, evaluate, sleep, clickText, VW, VH } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const dist = path.join(HERE, '..', 'dist', 'phone')
  if (!fs.existsSync(path.join(dist, 'index.html'))) return null
  const { startBridge } = require('../../phone/server.js')
  const { phonePaths } = require('../../phone/paths.js')
  const { sha256, newCode } = require('../../phone/auth.js')
  const base = fs.mkdtempSync(path.join(os.tmpdir(), name + '-'))
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
  for (const dir of [paths.claude, paths.claudeRequests, paths.claudeAnswers, paths.apiRequests, paths.apiAnswers, paths.interface]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(paths.heartbeat, '')
  const host = { beat: true, mirror: true }
  const beat = setInterval(() => { if (host.beat) fs.writeFileSync(paths.heartbeat, '') }, 1000)
  const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, telas: 1 }
  const fromPhone = []
  let seq = 0
  let lastEpoch = null
  const batch = (msgs, reset = false) => {
    const lease = JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8'))
    seq += 1
    const file = String(seq).padStart(12, '0')
    fs.mkdirSync(paths.mirror, { recursive: true })
    fs.writeFileSync(path.join(paths.mirror, file + '.tmp'), JSON.stringify({ v: 1, epoch: lease.epoch, seq, reset, msgs }))
    fs.renameSync(path.join(paths.mirror, file + '.tmp'), path.join(paths.mirror, file + '.json'))
  }
  const hostTimer = setInterval(() => {
    try {
      if (host.mirror && !fs.existsSync(paths.mirrorOn)) fs.writeFileSync(paths.mirrorOn, '')
      if (!host.mirror) { fs.rmSync(paths.mirrorOn, { force: true }); lastEpoch = null }
      if (host.mirror && fs.existsSync(paths.mirrorLease)) {
        const lease = JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8'))
        if (lease.epoch !== lastEpoch) { lastEpoch = lease.epoch; batch(snapshot(), true) }
      }
      for (const file of fs.readdirSync(paths.interface).filter((n) => n.endsWith('.json'))) {
        const full = path.join(paths.interface, file)
        const req = JSON.parse(fs.readFileSync(full, 'utf8'))
        fs.rmSync(full, { force: true })
        fromPhone.push(req)
        onInterface(req, { batch })
      }
      for (const file of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
        const full = path.join(paths.apiRequests, file)
        const req = JSON.parse(fs.readFileSync(full, 'utf8'))
        fs.rmSync(full, { force: true })
        const id = file.slice(0, -5)
        fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ok: true, erro: null, resultado: req.acao === 'state.get' ? pcHost : null }))
        fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
      }
    } catch { /* a próxima volta tenta de novo */ }
  }, 40)
  const port = await freePort()
  const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
  const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
  const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, mirrorHoldMs: 2000 })
  await bridge.refreshTailscale()

  await call('Network.enable')
  await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
  const size = (width, height = 780) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true })
  await size(390)
  const code = newCode()
  fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
  await sleep(400)
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` })
  await sleep(900)
  await clickText('Conectar')

  const bodyText = () => evaluate('document.body.innerText')
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(150)
    }
    return false
  }
  return {
    paths,
    host,
    fromPhone,
    batch,
    size,
    bodyText,
    until,
    /** pedidos que o celular mandou ao host, por tipo (o que a ponte gravou em interface\) */
    sentOf: (type) => fromPhone.filter((m) => m.message?.type === type),
    shot: async (file) => fs.writeFileSync(path.join(ctx.OUT, file + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64')),
    /** POST /api/ui direto, como o app faz (devolve o status HTTP) */
    post: (message, confirm) => evaluate(`(() => { const token = JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].token; return fetch('/api/ui', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(${JSON.stringify(confirm === undefined ? { message } : { message, confirm })}) }).then((r) => r.status) })()`),
    goTab: async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(350) },
    /** botão pelo texto exato (começa com `text` se `prefix`) */
    clickBtn: (text, prefix = false) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => ${prefix ? `e.textContent.trim().startsWith(${JSON.stringify(text)})` : `e.textContent.trim() === ${JSON.stringify(text)}`} && !e.disabled); if (b) b.click(); return Boolean(b) })()`),
    hasBtn: (text, prefix = false) => evaluate(`[...document.querySelectorAll('button')].some((e) => ${prefix ? `e.textContent.trim().startsWith(${JSON.stringify(text)})` : `e.textContent.trim() === ${JSON.stringify(text)}`})`),
    clickTitle: (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.getAttribute('title') ?? '').startsWith(${JSON.stringify(title)})); if (b) b.click(); return Boolean(b) })()`),
    hasTitle: (title) => evaluate(`[...document.querySelectorAll('button')].some((e) => (e.getAttribute('title') ?? '').startsWith(${JSON.stringify(title)}))`),
    overflow: () => evaluate('document.documentElement.scrollWidth > innerWidth + 1'),
    /** nada dentro da caixa .notch-remote passa da largura dela (texto cortado com reticências por um pai com overflow não conta: é de propósito) */
    fits: () => evaluate(`(() => { const box = document.querySelector('.notch-remote'); if (!box) return false; const r = box.getBoundingClientRect(); const out = (b) => b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1); const clipped = (e) => { for (let p = e.parentElement; p && p !== box; p = p.parentElement) { if (getComputedStyle(p).overflowX !== 'visible' && !out(p.getBoundingClientRect())) return true } return false }; return ![...box.querySelectorAll('*')].some((e) => out(e.getBoundingClientRect()) && !clipped(e)) })()`),
    async stop() {
      await call('Network.setExtraHTTPHeaders', { headers: {} })
      await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
      clearInterval(hostTimer)
      clearInterval(beat)
      bridge.stop()
      fs.rmSync(base, { recursive: true, force: true })
    },
  }
}
