// Cena do Celular › Tela do PC fluida (parte 3): `celular-tela-fluxo` = a PWA de verdade com o visualizador recebendo os quadros em fluxo contínuo (GET /api/screen/stream)
// da ponte real numa porta aleatória de 127.0.0.1, host falso, capturador falso que devolve o desenho tools/testes/fixtures/tela-falsa.jpg, dados temporários e Tailscale falso.
// Confere: quadros chegando como blob:, rodapé "N q/s · X MB nesta sessão", ponte com "fluxo aberto", celular aceso (Wake Lock falso pedido e solto), "Economia de dados"
// (o capturador passa a receber `f 0 960 45` e o ajuste fica em notch.screen.save.v1) e o plano B quando o fluxo não passa ("quadro a quadro" no rodapé e "plano B" no log).
// Nunca captura a tela de ninguém e nada vai ao disco além do arquivo de aviso do host falso.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=129 node tools/preview.mjs <pasta> celular-tela-fluxo. Recebe os ajudantes de tools/preview.mjs.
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
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-tela-fluxo-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    fs.mkdirSync(paths.claude, { recursive: true })
    fs.mkdirSync(paths.apiRequests, { recursive: true })
    fs.mkdirSync(paths.apiAnswers, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: true, controlarTela: false, telas: 2 }
    const received = []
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
          else if (req.acao === 'screen.start') { grant.session = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); grant.until = Date.now() + 300e3; grant.screen = req.valor; writeAuth(); answer.resultado = result() }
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
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, screenOptions: { spawnCapturer, floorMs: 100 } })
    await bridge.refreshTailscale()
    const log = path.join(base, 'falso-pedidos.log')
    const logLines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [])
    return {
      base, paths, received, authFile, port, logLines,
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

  return {
    'celular-tela-fluxo': async () => {
      console.log('PWA do celular: tela do PC em fluxo contínuo (ponte real em 127.0.0.1 + host falso + capturador falso)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        // Wake Lock falso: conta os pedidos e as liberações (o Edge da prévia não acende tela de verdade)
        await evaluate(`(() => { window.__wl = { asked: 0, released: 0 }; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wl.asked += 1; return { release: async () => { window.__wl.released += 1 }, addEventListener() {} } } } }) })()`)

        // 1. abrir: o quadro chega como blob:, o rodapé conta q/s e dados, a ponte registra o fluxo
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        await sleep(2300)
        const v1 = await viewer()
        console.log('  quadro em fluxo (blob:, largura do desenho):', ok(v1 && v1.img === 'blob:' && v1.w === 1600))
        console.log('  rodapé "N q/s · X MB nesta sessão":', ok(/^\d+([,.]\d)? q\/s · \d+([,]\d)? (KB|MB) nesta sessão$/.test(v1?.stats ?? '')), JSON.stringify(v1?.stats))
        console.log('  fluxo contínuo (sem "quadro a quadro" no rodapé):', ok(!/quadro a quadro/.test(v1?.stats ?? '')))
        console.log('  ponte registrou "fluxo aberto":', ok(/tela: fluxo aberto/.test(env.bridgeLog())))
        const asked = await evaluate('window.__wl.asked')
        console.log('  celular aceso: Wake Lock pedido ao abrir:', ok(asked >= 1), `pedidos ${asked}`)
        const n0 = env.frameRequests().length
        await sleep(1500)
        console.log('  vários quadros por segundo (mais de 2 pedidos em 1,5 s):', ok(env.frameRequests().length - n0 >= 3), `${env.frameRequests().length - n0} pedidos`)
        await shot('celular-tela-fluxo-visualizador')

        // 2. Economia de dados: o chip liga, o ajuste fica guardado e a ponte passa a pedir 960×45
        console.log('  chip "Economia de dados" à mostra e desligado:', ok(/Economia de dados/.test(v1.text) && (await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Economia de dados')?.getAttribute('aria-pressed')`)) === 'false'))
        await tap('Economia de dados')
        await until(() => env.frameRequests().some((r) => r === 'f 0 960 45'), 6000)
        console.log('  economia ligada: o capturador recebe 960×45:', ok(env.frameRequests().some((r) => r === 'f 0 960 45')))
        console.log('  ajuste guardado em notch.screen.save.v1:', ok((await evaluate(`localStorage.getItem('notch.screen.save.v1')`)) === '1'))
        await shot('celular-tela-fluxo-economia')
        await tap('Economia de dados')
        console.log('  economia desligada guarda 0:', ok((await evaluate(`localStorage.getItem('notch.screen.save.v1')`)) === '0'))

        // 3. [Parar]: solta o Wake Lock e a ponte fecha o fluxo
        await tap('Parar')
        await until(() => /tela: fluxo fechado/.test(env.bridgeLog()), 4000)
        console.log('  [Parar]: Wake Lock solto:', ok((await evaluate('window.__wl.released')) >= 1))
        console.log('  ponte registrou "fluxo fechado":', ok(/tela: fluxo fechado/.test(env.bridgeLog())))

        // 4. plano B: se a resposta do fluxo não vier como corrente (proxy que troca o tipo), o visualizador cai para o quadro a quadro (o pedido chega à ponte, a página recebe outra coisa)
        await evaluate(`(() => { const real = window.fetch; window.fetch = (url, init) => String(url).includes('/api/screen/stream') ? real(url, init).then((res) => { res.body?.cancel(); return new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }) }) : real(url, init) })()`)
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 10000)
        await sleep(1500)
        const v2 = await viewer()
        console.log('  plano B: o quadro chega mesmo assim:', ok(v2 && v2.img === 'blob:'))
        console.log('  plano B: rodapé diz "quadro a quadro":', ok(/quadro a quadro/.test(v2?.stats ?? '')), JSON.stringify(v2?.stats))
        console.log('  plano B: ponte registrou "plano B (quadro a quadro)":', ok(/tela: plano B \(quadro a quadro\)/.test(env.bridgeLog())))
        await shot('celular-tela-fluxo-plano-b')
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))
        await tap('Parar')
      } finally {
        await env.stop()
      }
    },
  }
}
