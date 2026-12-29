// Cena do Celular › App volta e responde na hora (parte 5 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários) com a abertura
// e a volta do segundo plano. Confere: com o host mudo o app abre e mostra as abas e o esqueleto em menos de 1,5 s (antes esperava o host até 5 s), o número do PC chega quando o
// host responde, toda consulta leva o mesmo `c` (8 hex) da página, voltar do segundo plano não leva 429, a folha Conexão mostra "Tempos desta abertura" com os quatro tempos,
// e o espelho lembrado (sim/não) começa junto com o resumo. Nada vai ao disco além da pasta temporária; nada do resumo nem o `c` vai ao ponte.log.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=304 node tools/preview.mjs <pasta> celular-rapido. Recebe os ajudantes de tools/preview.mjs.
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
  const sheetText = () => evaluate(`document.querySelector('[role="dialog"]')?.innerText ?? ''`)
  const timingRow = (id) => evaluate(`document.querySelector('[role="dialog"] [data-timing="${id}"] span:last-child')?.innerText ?? null`)
  /** Consultas do resumo e do espelho que a página fez (Resource Timing): URL e status */
  const apiCalls = (route) => evaluate(`performance.getEntriesByType('resource').filter((e) => e.name.includes('${route}')).map((e) => ({ url: e.name, status: e.responseStatus, start: Math.round(e.startTime), end: Math.round(e.responseEnd) }))`)

  return {
    'celular-rapido': async () => {
      console.log('Celular: app volta e responde na hora (PWA + ponte reais)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-rapido-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers]) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, controlarTela: false, telas: 1 }
      const host = { mute: true } // mudo: o host falso não responde ao `state.get` (como um host travado)
      const hostTimer = setInterval(() => {
        if (host.mute) return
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
      // actionWaitMs padrão (5 s): é a espera que a 1ª consulta antiga fazia com o host mudo
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, linkCacheMs: 100 })
      await bridge.refreshTailscale()
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': LOGIN } })
        await call('Emulation.setUserAgentOverride', { userAgent: ANDROID_UA })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setFocusEmulationEnabled', { enabled: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')

        // ---------- abertura com o host mudo ----------
        console.log('abertura com o host mudo')
        const t0 = Date.now()
        const tabs = await until(async () => (await bodyText()).includes('Agora') && (await bodyText()).includes('Controle'), 3000)
        console.log('  abas na tela em menos de 1,5 s (antes esperava o host até 5 s):', ok(tabs && Date.now() - t0 < 1500), `${Date.now() - t0} ms`)
        console.log('  o estado do Claude e do notch aparece sem esperar o host (só o cartão do PC espera):', ok(/Notch aberto/.test(await bodyText()) && !/CPU\s*17%/.test(await bodyText())))
        await phoneShot('rapido-host-mudo')
        host.mute = false
        console.log('  o host responde: o número do PC chega (CPU 17%):', ok(await until(async () => /CPU\s*17%/.test(await bodyText()), 12000)))
        await phoneShot('rapido-host-respondeu')

        // ---------- `c` e 429 ----------
        console.log('id da página (c)')
        const summary = await apiCalls('/api/summary')
        const ids = new Set(summary.map((e) => new URL(e.url).searchParams.get('c')))
        console.log('  toda consulta do resumo leva o mesmo c de 8 hex:', ok(summary.length > 0 && ids.size === 1 && /^[0-9a-f]{8}$/.test([...ids][0] ?? '')), summary.length)
        console.log('  nenhuma consulta levou 429:', ok(summary.every((e) => e.status !== 429)))

        // ---------- volta do segundo plano ----------
        console.log('volta do segundo plano')
        await setHidden(true); await sleep(1500)
        const before = (await apiCalls('/api/summary')).length
        await setHidden(false)
        console.log('  voltou: consulta nova na hora, sem 429:', ok(await until(async () => (await apiCalls('/api/summary')).length > before, 3000)))
        await sleep(800)
        console.log('  nenhuma das consultas dá 429:', ok((await apiCalls('/api/summary')).every((e) => e.status !== 429)))

        // ---------- Tempos desta abertura ----------
        console.log('folha Conexão › Tempos desta abertura')
        await evaluate(`document.querySelector('button[aria-haspopup="dialog"]')?.click()`)
        console.log('  abre:', ok(await until(async () => (await sheetText()).includes('Tempos desta abertura'), 4000)))
        const labels = ['App pronto', '1º resumo do PC', '1º lote do espelho', 'Última volta do segundo plano']
        const sheet = await sheetText()
        console.log('  as quatro linhas:', ok(labels.every((l) => sheet.includes(l))))
        const rows = { ready: await timingRow('ready'), summary: await timingRow('summary'), mirror: await timingRow('mirror'), resume: await timingRow('resume') }
        console.log('  app pronto, 1º resumo e volta com tempo; espelho "—" (desligado no PC):', ok(/\d/.test(rows.ready) && /\d/.test(rows.summary) && /\d/.test(rows.resume) && rows.mirror === '—'), JSON.stringify(rows))
        await phoneShot('rapido-tempos')
        await clickText('Fechar')

        // ---------- espelho lembrado ----------
        console.log('espelho lembrado (sim/não)')
        const noteId = await evaluate(`JSON.parse(localStorage.getItem('notch.panel.v1')).notes?.[0]?.id ?? null`)
        console.log('  note do painel achado:', ok(typeof noteId === 'string'))
        await evaluate(`localStorage.setItem('notch.panel.mirror.v1', JSON.stringify({ v: 1, on: [${JSON.stringify(noteId)}] }))`)
        await call('Page.reload', {}); await sleep(1500)
        await until(async () => (await bodyText()).includes('Adicionar note'), 6000)
        await evaluate(`document.querySelector('ul[aria-label="Notes"] button')?.click()`)
        await until(async () => (await bodyText()).includes('‹ Painel'), 6000)
        await sleep(600)
        const mirror = await apiCalls('/api/mirror')
        const sum = await apiCalls('/api/summary')
        console.log('  o espelho pediu junto com o resumo, sem esperar a resposta dele:', ok(mirror.length > 0 && sum.length > 0 && Math.abs(mirror[0].start - sum[0].start) < 300), JSON.stringify({ mirror: mirror[0]?.start, summary: sum[0]?.start }))
        console.log('  o espelho também leva o mesmo c:', ok(mirror.length > 0 && /^[0-9a-f]{8}$/.test(new URL(mirror[0].url).searchParams.get('c') ?? '')))
        console.log('  como o PC diz que o espelho está desligado, a marca é apagada:', ok(await until(async () => (await evaluate(`localStorage.getItem('notch.panel.mirror.v1')`)) === null, 5000)))

        // ---------- nada vaza ----------
        console.log('log da ponte')
        const log = fs.existsSync(paths.log) ? fs.readFileSync(paths.log, 'utf8') : ''
        console.log('  sem o c, sem rota de resumo, sem nome do PC falso:', ok(!/summary|mirror\?|[?&]c=|maquina\.falsa/.test(log)))
      } finally {
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setUserAgentOverride', { userAgent: '' })
        await call('Emulation.setFocusEmulationEnabled', { enabled: false })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
      }
    },
  }
}
