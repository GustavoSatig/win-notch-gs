// Cena do Celular › Sessão da tela mais longa (parte 6): `celular-tela-renovar` = a PWA de verdade com o visualizador da tela do PC, a ponte real numa porta aleatória de 127.0.0.1, host falso
// (screen.renew regrava o prazo da MESMA sessão), capturador falso e dados temporários. A sessão do host falso abre com 40 s para o aviso dos 30 s aparecer logo.
// Confere: nos últimos 30 s aparece "Acaba em 0:xx  [Continuar +5 min]"; tocar renova sem fechar a imagem nem abrir outro capturador (mesma sessão, mesmo processo) e o aviso some;
// o host recusar (limite) mostra o aviso na tela e a sessão segue; a imagem nunca pisca (o <img> continua o mesmo). Nunca captura a tela de ninguém.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=133 node tools/preview.mjs <pasta> celular-tela-renovar. Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, click, clickText, sleep } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const FAKE_JPEG = path.join(HERE, '..', 'testes', 'fixtures', 'tela-falsa.jpg')
  const FAKE_CAPTURER = path.join(HERE, '..', '..', '..', 'phone', 'testes', 'fixtures', 'capturador-falso.js')
  const shot = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const bodyText = () => evaluate('document.body.innerText')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(120)
    }
    return false
  }

  /** Ponte real + host falso (responde como o screen-share.ps1: screen.start/stop gravam e apagam o tela.ativa) + capturador falso */
  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-tela-renovar-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    fs.mkdirSync(paths.claude, { recursive: true })
    fs.mkdirSync(paths.apiRequests, { recursive: true })
    fs.mkdirSync(paths.apiAnswers, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: true, controlarTela: false, telas: 2 }
    const received = []
    const START_MS = 40e3 // sessão curta só para a cena: o aviso dos 30 s aparece logo
    let refuseRenew = null
    const grant = { session: null, until: 0, screen: 0 }
    const authFile = path.join(paths.dir, 'tela.ativa')
    const writeAuth = () => { fs.mkdirSync(paths.dir, { recursive: true }); fs.writeFileSync(authFile, JSON.stringify({ v: 1, sessao: grant.session, tela: grant.screen, inicio: new Date().toISOString(), ate: new Date(grant.until).toISOString(), controle: false })) }
    const result = () => ({ sessao: grant.session, ate: new Date(grant.until).toISOString(), telas: 2, tela: grant.screen, controle: false })
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          if (req.acao !== 'state.get') received.push(req)
          const answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = pcHost
          else if (req.acao === 'screen.start') { grant.session = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); grant.until = Date.now() + START_MS; grant.screen = req.valor; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.renew') { if (!grant.session) { answer.ok = false; answer.erro = 'falhou' } else if (refuseRenew) { answer.ok = false; answer.erro = refuseRenew } else { grant.until = Date.now() + 300e3; writeAuth(); answer.resultado = result() } }
          else if (req.acao === 'screen.switch') { grant.screen = req.valor; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.stop') fs.rmSync(authFile, { force: true })
          const id = name.slice(0, -5)
          fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ...answer }))
          fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
        }
      } catch { /* a próxima volta tenta de novo */ }
    }, 30)
    const port = await freePort()
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const spawnCapturer = ({ session, dataDir }) => spawn(process.execPath, [FAKE_CAPTURER, '-Sessao', session, '-Dados', dataDir], { env: { ...process.env, FALSO_JPEG: FAKE_JPEG }, stdio: ['pipe', 'pipe', 'ignore'] })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, screenOptions: { spawnCapturer, floorMs: 100, baseEveryMs: 1500 } })
    await bridge.refreshTailscale()
    const log = path.join(base, 'falso-pedidos.log')
    const logLines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [])
    return {
      base, paths, received, setRefuse: (e) => { refuseRenew = e }, authFile, port, logLines,
      /** linhas `pedido f ...` que o capturador falso recebeu */
      frameRequests: () => logLines().filter((l) => l.startsWith('pedido ')).map((l) => l.slice(7)),
      bridgeLog: () => (fs.existsSync(paths.log) ? fs.readFileSync(paths.log, 'utf8') : ''),
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
        // "Ver a tela" mora na aba Tela
        await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes('Tela')); if (b) b.click() })()`); await sleep(250)
      },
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
  /** Clica no botão pelo texto (sem os símbolos); rola até ele, se preciso */
  const tap = async (label) => {
    const find = `(() => { const clean = (s) => s.replace(/[^\\p{L}\\p{N}/:›× ().]/gu, '').trim(); return [...document.querySelectorAll('button')].find((e) => clean(e.textContent) === ${JSON.stringify(label)} && e.getBoundingClientRect().width) })()`
    const there = await until(async () => evaluate(`!!${find}`), 4000)
    if (!there) { console.log('  botão não achado:', label); return false }
    await evaluate(`${find}.scrollIntoView({ block: 'center' })`); await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  const viewer = () => evaluate(`(() => { const d = document.querySelector('[role="dialog"]'); const img = d && d.querySelector('img'); return d ? { img: img ? img.src.slice(0, 5) : null, w: img ? img.naturalWidth : 0, text: d.innerText, stats: d.querySelector('[data-screen-stats]')?.textContent ?? '' } : null })()`)
  const rectOf = (selector) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } })()`)

  const renewBox = () => evaluate(`(() => { const e = document.querySelector('[data-screen-renew]'); return e ? { text: e.innerText.replace(/\\s+/g, ' ').trim() } : null })()`)
  const leftText = () => evaluate(`(() => { const d = document.querySelector('[role="dialog"]'); const m = d && /(Falta|Acaba em) (\\d+:\\d+)/.exec(d.innerText); return m ? m[2] : null })()`)

  return {
    'celular-tela-renovar': async () => {
      console.log('PWA do celular: continuar a sessão da tela (ponte real em 127.0.0.1 + host falso + capturador falso)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        await sleep(800)
        const pids0 = env.logLines().length
        console.log('  no começo da sessão não há aviso de renovar:', ok((await renewBox()) === null))
        await shot('celular-tela-renovar-inicio')

        // 1. nos últimos 30 s aparece o aviso com o botão
        const shown = await until(async () => (await renewBox()) !== null, 20000)
        const box = await renewBox()
        console.log('  nos últimos 30 s o aviso aparece:', ok(shown), JSON.stringify(box))
        console.log('  o texto tem o tempo e o botão "Continuar +5 min":', ok(box && /Acaba em 0:\d\d/.test(box.text) && box.text.includes('Continuar +5 min')))
        const imgBefore = await evaluate(`document.querySelector('[role="dialog"] img[alt="Tela do PC"]') ? 'img' : null`)
        await evaluate(`window.__img0 = document.querySelector('[role="dialog"] img[alt="Tela do PC"]')`)
        await shot('celular-tela-renovar-aviso')

        // 2. host recusa (limite de sessões): o aviso fica, a sessão segue e a imagem não some
        env.setRefuse('limite')
        await tap('Continuar 5 min')
        await until(async () => env.received.some((r) => r.acao === 'screen.renew'), 4000)
        await sleep(500)
        console.log('  recusa do host (limite): a sessão continua aberta com a imagem:', ok((await viewer())?.img === 'blob:' && imgBefore === 'img'))
        console.log('  e o botão continua lá para tentar de novo:', ok((await renewBox()) !== null))
        await shot('celular-tela-renovar-recusa')

        // 3. host aceita: renova sem fechar nem reabrir
        env.setRefuse(null)
        const startsBefore = env.received.filter((r) => r.acao === 'screen.start').length
        await tap('Continuar 5 min')
        await until(async () => (await renewBox()) === null, 6000)
        const left = await leftText()
        console.log('  renovou: o aviso some e o tempo passa de 4 min:', ok((await renewBox()) === null && left && Number(left.split(':')[0]) >= 4), String(left))
        console.log('  nenhuma sessão nova foi aberta (só um screen.start):', ok(env.received.filter((r) => r.acao === 'screen.start').length === startsBefore && startsBefore === 1))
        console.log('  pedidos ao host: ' + env.received.map((r) => r.acao).join(', '))
        const same = await evaluate(`window.__img0 === document.querySelector('[role="dialog"] img[alt="Tela do PC"]')`)
        console.log('  a imagem é o mesmo elemento (não fechou nem remontou) e continua com quadro:', ok(same && (await viewer())?.img === 'blob:'))
        await sleep(1500)
        const starts = env.frameRequests().length
        console.log('  o capturador continua pedindo quadros (mesmo processo):', ok(starts > pids0))
        await shot('celular-tela-renovar-depois')
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))
        await tap('Parar')
      } finally {
        await env.stop()
      }
    },
  }
}
