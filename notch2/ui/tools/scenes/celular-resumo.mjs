// Cena do Celular › App mais leve e direto (parte 7 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários) com o resumo numa consulta só.
// Confere: o detalhe usa GET /api/summary (nenhuma das quatro rotas de 3 s) · parado, quase não há consulta · pedido do Claude aparece em < 1,5 s · tela escondida = nenhuma consulta ·
// ponte sem a rota (404) cai nas quatro rotas · app instalado (display-mode standalone, emulado) reabre direto no note e "‹ Painel" leva à lista · Permitir vibra (navigator.vibrate falso).
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=134 node tools/preview.mjs <pasta> celular-resumo. Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, clickText, sleep } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const LOGIN = 'dono@example.com'
  const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; POCO X8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
  const bodyText = () => evaluate('document.body.innerText')
  const has = async (text) => (await bodyText()).includes(text)
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(100)
    }
    return false
  }
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const phoneShot = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const setHidden = (hidden) => evaluate(`(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${hidden ? 'hidden' : 'visible'}' }); document.dispatchEvent(new Event('visibilitychange')) })()`)

  return {
    'celular-resumo': async () => {
      console.log('Celular: app mais leve e direto (PWA + ponte reais)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-resumo-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      for (const dir of [paths.claude, paths.claudeRequests, paths.apiRequests, paths.apiAnswers]) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, controlarTela: false, telas: 1 }
      const hostTimer = setInterval(() => {
        try {
          for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.apiRequests, name)
            const req = JSON.parse(fs.readFileSync(file, 'utf8'))
            fs.rmSync(file, { force: true })
            const id = name.slice(0, -5)
            fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ok: true, erro: null, resultado: req.acao === 'state.get' ? pcHost : null }))
            fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
          }
        } catch { /* a próxima volta tenta de novo */ }
      }, 30)
      const port = await freePort()
      const running = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: LOGIN } } })
      const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? running : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
      await bridge.refreshTailscale()
      // conta as consultas por rota na ponte
      const hits = {}
      bridge.server.on('request', (req) => { const p = String(req.url).split('?')[0]; hits[p] = (hits[p] || 0) + 1 })
      const count = (...routes) => routes.reduce((n, r) => n + (hits[r] || 0), 0)
      const OLD = ['/api/state', '/api/pc', '/api/clipboard', '/api/outbox']
      let installed = null
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': LOGIN } })
        await call('Emulation.setUserAgentOverride', { userAgent: ANDROID_UA })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setFocusEmulationEnabled', { enabled: true })
        // app instalado: o Edge headless não emula display-mode, então o matchMedia da página diz "standalone" por conta própria
        installed = await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode:\\s*standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : real(q)) })()` })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        console.log('detalhe: uma consulta só')
        console.log('  mostra o PC (CPU 17%) vindo do resumo:', ok(await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)))
        await phoneShot('resumo-detalhe')
        console.log('  nenhuma das quatro rotas de 3 s foi usada:', ok(count(...OLD) === 0), JSON.stringify(hits))
        const before = count('/api/summary')
        await sleep(6000)
        const idle = count('/api/summary') - before
        console.log('  parado por 6 s: no máximo 1 consulta nova (ela fica aberta):', ok(idle <= 1), idle)

        console.log('pedido do Claude')
        fs.writeFileSync(path.join(paths.claudeRequests, 'r-resumo.json'), JSON.stringify({ id: 'r-resumo', sessao: 's1', projeto: 'note-setup', conversa: 'Resumo', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm run build', tipo: 'comando', criado: new Date().toISOString() }))
        const t0 = Date.now()
        const seen = await until(async () => has('Claude precisa de você'), 5000)
        console.log('  aparece em menos de 1,5 s:', ok(seen && Date.now() - t0 < 1500), `${Date.now() - t0} ms`)
        await phoneShot('resumo-pedido')
        await evaluate('window.__vib = []; navigator.vibrate = (n) => (window.__vib.push(n), true)')
        await clickText('Permitir'); await sleep(500)
        console.log('  Permitir vibra 10 ms:', ok((await evaluate('JSON.stringify(window.__vib)')) === '[10]'))

        console.log('tela escondida')
        await setHidden(true); await sleep(800)
        const h0 = count('/api/summary')
        await sleep(3000)
        console.log('  nenhuma consulta nova com a tela escondida:', ok(count('/api/summary') === h0))
        await setHidden(false)
        console.log('  ao voltar consulta na hora:', ok(await until(async () => count('/api/summary') > h0, 3000)))

        console.log('abrir direto (app instalado)')
        await call('Page.reload', {}); await sleep(1500)
        console.log('  display-mode standalone emulado:', ok(await evaluate("matchMedia('(display-mode: standalone)').matches")))
        console.log('  reabre direto no note (sem a lista):', ok((await has('‹ Painel')) && !(await has('Adicionar note'))))
        await clickText('‹ Painel'); await sleep(500)
        console.log('  "‹ Painel" leva à lista:', ok(await has('Adicionar note')))
        await phoneShot('resumo-lista')

        console.log('ponte antiga (sem /api/summary)')
        await evaluate(`(() => { const real = window.fetch.bind(window); window.fetch = (u, i) => (String(u).includes('/api/summary') ? Promise.resolve(new Response('{}', { status: 404 })) : real(u, i)) })()`)
        await evaluate(`document.querySelector('ul[aria-label="Notes"] button')?.click()`); await sleep(1500)
        const legacy = await until(async () => count('/api/pc') > 0 && /CPU\s*17%/.test(await bodyText()), 8000)
        console.log('  cai nas quatro rotas e segue mostrando o PC:', ok(legacy), JSON.stringify(hits))
        const log = fs.existsSync(paths.log) ? fs.readFileSync(paths.log, 'utf8') : ''
        console.log('  ponte.log sem o login do dono:', ok(!log.includes(LOGIN)))
      } finally {
        if (installed) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: installed.identifier })
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setUserAgentOverride', { userAgent: '' })
        await call('Emulation.setFocusEmulationEnabled', { enabled: false })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      }
    },
  }
}
