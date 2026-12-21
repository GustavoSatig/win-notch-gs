// Cena do Celular › Zoom nítido na tela (parte 4): `celular-tela-zoom` = a PWA de verdade com o visualizador da tela do PC pedindo à ponte só o pedaço à vista quando o zoom passa de 1,5×
// (POST /api/screen/view), a ponte real numa porta aleatória de 127.0.0.1, host falso, capturador falso (devolve o desenho tools/testes/fixtures/tela-falsa.jpg também como JPGR) e dados temporários.
// Confere: sem zoom nada de recorte; pinça de 1× a 3× -> o capturador recebe `f 0 1280 55 x y w h` e o pedaço aparece por cima, no lugar certo e na mesma transformação; arrastar a imagem pede outro
// pedaço; [Ajustar] volta ao quadro inteiro e o pedaço some; a cada alguns segundos sai o quadro inteiro pequeno (`f 0 640 40`) por baixo do recorte. Nunca captura a tela de ninguém.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=131 node tools/preview.mjs <pasta> celular-tela-zoom. Recebe os ajudantes de tools/preview.mjs.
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
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-tela-zoom-'))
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
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, screenOptions: { spawnCapturer, floorMs: 100, baseEveryMs: 1500 } })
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

  const rectOf = (selector) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } })()`)
  const zoomNow = async () => Number(await evaluate(`document.querySelector('[data-screen-box]')?.getAttribute('data-zoom') ?? '0'`))
  const sharpOn = () => evaluate(`document.querySelector('[data-screen-box]')?.getAttribute('data-sharp') === 'on'`)
  /** pedidos com recorte (oito campos: f tela lado qualidade x y w h) que o capturador recebeu */
  const regionRequests = (env) => env.frameRequests().filter((r) => r.split(' ').length === 8)
  let touchWarned = false
  const touch = async (type, points) => {
    const r = await call('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })) })
    if (r?.message && !touchWarned) { touchWarned = true; console.log('  [toque recusado pelo navegador]', r.message) }
    return r
  }
  const pinch = async (cx, cy, from, to, steps = 16) => {
    const at = (d) => [{ x: cx - d / 2, y: cy }, { x: cx + d / 2, y: cy }]
    await touch('touchStart', at(from)); await sleep(40)
    for (let i = 1; i <= steps; i++) { await touch('touchMove', at(from + ((to - from) * i) / steps)); await sleep(25) }
    await touch('touchEnd', [])
  }
  const dragOne = async (x, y, dx, dy, steps = 8) => {
    await touch('touchStart', [{ x, y }]); await sleep(40)
    for (let i = 1; i <= steps; i++) { await touch('touchMove', [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }]); await sleep(25) }
    await touch('touchEnd', [])
  }

  return {
    'celular-tela-zoom': async () => {
      console.log('PWA do celular: zoom nítido (ponte real em 127.0.0.1 + host falso + capturador falso)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        await sleep(1200)
        const box = await rectOf('[data-screen-box]')
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2

        // 1. sem zoom: o quadro inteiro, nada de recorte
        console.log('  1× : nenhum pedido com recorte e nenhum pedaço na tela:', ok(regionRequests(env).length === 0 && !(await sharpOn())))
        await shot('celular-tela-zoom-inteiro')

        // 2. pinça até 3×: depois de 250 ms parado o pedido sai com o recorte e o pedaço nítido aparece por cima do quadro
        await pinch(cx, cy, 60, 240); await sleep(300)
        const z = await zoomNow()
        console.log('  pinça: zoom passou de 1,5× (' + z.toFixed(2) + '×):', ok(z >= 1.5))
        await until(async () => regionRequests(env).length > 0 && (await sharpOn()), 6000)
        const first = regionRequests(env)[0]
        console.log('  o capturador recebeu um recorte (f 0 1280 55 x y w h):', ok(/^f 0 1280 55 \d+ \d+ \d+ \d+$/.test(first ?? '')), first)
        const parts = (first ?? '').split(' ').map(Number)
        console.log('  o recorte é só o que está à vista (menos que a tela toda na largura; na altura o quadro 16:9 cabe inteiro numa caixa de celular em pé):', ok(parts[6] > 0 && parts[6] < 10000 && parts[7] > 0 && parts[7] <= 10000), `w ${parts[6]} h ${parts[7]}`)
        console.log('  pedaço nítido na tela (data-sharp=on):', ok(await sharpOn()))
        const geo = await evaluate(`(() => { const img = document.querySelector('[data-sharp-region]'); const base = document.querySelector('[role="dialog"] img[alt="Tela do PC"]'); if (!img || !base) return null; const a = img.getBoundingClientRect(); const b = base.getBoundingClientRect(); return { inside: a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1, w: img.naturalWidth, ratio: a.width / b.width } })()`)
        console.log('  o pedaço fica dentro do quadro de baixo, na mesma transformação:', ok(geo && geo.inside), JSON.stringify(geo))
        console.log('  o pedaço tem o tamanho pedido (fração da largura do quadro):', ok(geo && Math.abs(geo.ratio - parts[6] / 10000) < 0.02))
        await shot('celular-tela-zoom-nitido')

        // 3. arrastar a imagem: com o pedaço que sobrou da margem pode não pedir; arrastando muito pede outro e o pedaço segue na tela
        const before = regionRequests(env).length
        await dragOne(cx, cy, -Math.round(box.width * 0.45), -Math.round(box.height * 0.2)); await sleep(300)
        await until(() => regionRequests(env).length > before, 6000)
        console.log('  arrastar muito pede outro recorte:', ok(regionRequests(env).length > before))
        console.log('  o pedaço continua na tela depois do arrasto:', ok(await sharpOn()))
        await shot('celular-tela-zoom-arrastado')

        // 4. por baixo do recorte o quadro inteiro pequeno sai de tempos em tempos
        await until(() => env.frameRequests().some((r) => r === 'f 0 640 40'), 6000)
        console.log('  o quadro inteiro pequeno (f 0 640 40) sai por baixo do recorte:', ok(env.frameRequests().some((r) => r === 'f 0 640 40')))

        // 5. [Ajustar]: volta a 1×, o pedido volta ao quadro inteiro e o pedaço some
        const fit = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Ajustar à tela"]'); if (!b) return null; b.scrollIntoView({ inline: 'center', block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        console.log("  [Ajustar] achado e à vista:", ok(fit && fit[0] > 0 && fit[0] < 390), JSON.stringify(fit))
        await sleep(300)
        const fit2 = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Ajustar à tela"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        if (fit2) await click(fit2[0], fit2[1])
        await sleep(300)
        await until(async () => !(await sharpOn()), 6000)
        console.log('  [Ajustar]: o pedaço some (data-sharp=off):', ok(!(await sharpOn())))
        await sleep(1200)
        const tail = env.frameRequests().slice(-3)
        console.log('  e os pedidos voltam ao quadro inteiro (f 0 1280 55):', ok(tail.every((r) => r === 'f 0 1280 55' || r === 'f 0 640 40')), JSON.stringify(tail))
        await shot('celular-tela-zoom-voltou')
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))
        await tap('Parar')
      } finally {
        await env.stop()
      }
    },
  }
}
