// Cenas do Celular (partes 6 e 7): ver e controlar a tela do PC. `notch-tela-vista` = chip vermelho e cartão com [Parar] no notch e no dock;
// `notch-tela-controlada` = o mesmo aviso com o celular controlando ("Tela controlada", vermelho mais forte); `ajustes-celular-tela` = os ajustes "Deixar o
// celular ver a tela" e "... controlar a tela"; `celular-tela` = a PWA de verdade com o visualizador (ponte real numa porta aleatória de 127.0.0.1, host falso,
// capturador falso que devolve o desenho tools/testes/fixtures/tela-falsa.jpg, dados temporários, Tailscale falso); `celular-tela-controle` = a mesma PWA com o modo
// Controlar: pinça, arrasto, toque, segurar, rolagem de dois dedos (toques de verdade pelo CDP), teclado e os avisos de pausa, controle cortado e anti-cheat.
// Nunca captura a tela de ninguém, não clica nem digita no PC (o capturador falso só anota a linha) e nada vai ao disco além do arquivo de aviso do host falso.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=<n> node tools/preview.mjs <pasta> notch-tela-vista,notch-tela-controlada,ajustes-celular-tela,celular-tela,celular-tela-controle.
// Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, openAjustes, sleep, load, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const FAKE_JPEG = path.join(HERE, '..', 'testes', 'fixtures', 'tela-falsa.jpg')
  const FAKE_CAPTURER = path.join(HERE, '..', '..', '..', 'phone', 'testes', 'fixtures', 'capturador-falso.js')
  const shot = async (name, clip) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1.5 } } : {}) })).data, 'base64'))
  const bodyText = () => evaluate('document.body.innerText')
  // Celular tem abas Conexão | Tela | Atalhos: o ajuste desta cena fica na aba Tela; o interruptor do celular (phone.enabled) fica na Conexão
  const goTab = async (id) => { await evaluate(`document.querySelector('[data-settings-pane] [data-settings-tab="${id}"]')?.click()`); await sleep(350) }
  const bridgeOn = async () => { await goTab('phone'); const v = await evaluate(`document.querySelector('[data-setting="phone.enabled"]')?.getAttribute('aria-checked')`); await goTab('phoneRemote'); return v }
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(120)
    }
    return false
  }
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } }
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: true, control: false }, ...over })
  const share = (o = {}) => ({ type: 'screenShare', on: true, until: Date.now() + 271e3, screen: 0, ...o })

  // ---------- ambiente da PWA: ponte real + host falso + capturador falso ----------
  // O host falso responde como o screen-share.ps1: screen.start/switch/control/stop gravam e apagam o tela.ativa (com `controle`). `pcHost` é o state.get.
  async function startEnv(prefix) {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    fs.mkdirSync(paths.claude, { recursive: true })
    fs.mkdirSync(paths.apiRequests, { recursive: true })
    fs.mkdirSync(paths.apiAnswers, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: true, controlarTela: false, telas: 2 }
    const received = []
    const grant = { session: null, until: 0, screen: 0, control: false }
    const authFile = path.join(paths.dir, 'tela.ativa')
    const writeAuth = () => { fs.mkdirSync(paths.dir, { recursive: true }); fs.writeFileSync(authFile, JSON.stringify({ v: 1, sessao: grant.session, tela: grant.screen, inicio: new Date().toISOString(), ate: new Date(grant.until).toISOString(), controle: grant.control })) }
    const result = () => ({ sessao: grant.session, ate: new Date(grant.until).toISOString(), telas: 2, tela: grant.screen, controle: grant.control })
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          if (req.acao !== 'state.get') received.push(req)
          let answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = pcHost
          else if (req.acao === 'screen.start') { grant.session = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); grant.until = Date.now() + 300e3; grant.screen = req.valor; grant.control = false; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.switch') { grant.screen = req.valor; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.control') {
            if (req.valor === 1 && !pcHost.controlarTela) answer = { ok: false, erro: 'controle', resultado: null }
            else { grant.control = req.valor === 1; writeAuth(); answer.resultado = result() }
          }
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
    const env = {
      base, paths, pcHost, received, grant, authFile, port,
      logLines,
      /** linhas de controle que o capturador falso recebeu (m/c/w/t/k), sem o prefixo */
      inputLines: () => logLines().filter((l) => l.startsWith('controle ')).map((l) => l.slice(9)),
      frameCount: () => logLines().filter((l) => l.startsWith('pedido ')).length,
      setInputMode: (mode) => fs.writeFileSync(path.join(base, 'falso-controle.txt'), mode),
      setFrameMode: (mode) => fs.writeFileSync(path.join(base, 'falso-modo.txt'), mode),
      /** pareia o celular de mentira e abre o controle do note */
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        // toque ligado antes de abrir a página: ligar de novo numa página já aberta (depois de desligar na cena anterior) não vale até recarregar
        await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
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
        await call('Emulation.setTouchEmulationEnabled', { enabled: false })
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      },
    }
    return env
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
  const viewer = () => evaluate(`(() => { const d = document.querySelector('[role="dialog"]'); const img = d && d.querySelector('img'); return d ? { img: img ? img.src.slice(0, 5) : null, w: img ? img.naturalWidth : 0, text: d.innerText, control: d.getAttribute('data-control') } : null })()`)
  const rectOf = (selector) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } })()`)
  const zoomNow = async () => Number(await evaluate(`document.querySelector('[data-screen-box]')?.getAttribute('data-zoom') ?? '0'`))
  const walkFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]))

  // Toques de verdade (um e dois dedos) pelo CDP: viram eventos de ponteiro do tipo "touch" na página, como no celular
  let touchWarned = false
  const touch = async (type, points) => {
    const r = await call('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })) })
    if (r?.message && !touchWarned) { touchWarned = true; console.log('  [toque recusado pelo navegador]', r.message) }
    return r
  }
  const tapAt = async (x, y, hold = 60) => { await touch('touchStart', [{ x, y }]); await sleep(hold); await touch('touchEnd', []) }
  const dragOne = async (x, y, dx, dy, steps = 8) => {
    await touch('touchStart', [{ x, y }]); await sleep(40)
    for (let i = 1; i <= steps; i++) { await touch('touchMove', [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }]); await sleep(25) }
    await touch('touchEnd', [])
  }
  /** pinça simétrica em volta de (cx, cy): a distância vai de `from` a `to` */
  const pinch = async (cx, cy, from, to, steps = 16) => {
    const at = (d) => [{ x: cx - d / 2, y: cy }, { x: cx + d / 2, y: cy }]
    await touch('touchStart', at(from)); await sleep(40)
    for (let i = 1; i <= steps; i++) { await touch('touchMove', at(from + ((to - from) * i) / steps)); await sleep(25) }
    await touch('touchEnd', [])
  }
  /** dois dedos juntos (40 px entre eles) descendo (dy > 0) ou subindo (dy < 0), um passo a cada 90 ms */
  const twoFingerDrag = async (cx, cy, dy, steps = 8) => {
    const at = (k) => [{ x: cx - 20, y: cy + (dy * k) / steps }, { x: cx + 20, y: cy + (dy * k) / steps }]
    await touch('touchStart', at(0)); await sleep(40)
    for (let k = 1; k <= steps; k++) { await touch('touchMove', at(k)); await sleep(90) }
    await touch('touchEnd', [])
  }

  return {
    // Notch: Neko em repouso -> chip e cartão ao começar -> chip sozinho -> clicar no chip reabre -> [Parar] manda screenShareStop -> some
    'notch-tela-vista': async () => {
      console.log('Notch: aviso "Tela vista"')
      await load({ settings: settingsFor({ openPanel: 'click' }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      await shot('notch-tela-vista-repouso', { x: 0, y: 0, width: VW, height: 120 })
      console.log('  Neko em repouso, sem chip:', ok(!/Tela vista/.test(await bodyText())))

      await host(share()); await sleep(700)
      await shot('notch-tela-vista-cartao', { x: 0, y: 0, width: VW, height: 120 })
      const card = await bodyText()
      console.log('  cartão ao começar (aviso, tela e tempo):', ok(/O celular está vendo a tela/.test(card) && /Tela principal/.test(card) && /4:\d\d|5:00/.test(card)))
      console.log('  [Parar] à mostra:', ok(/Parar/.test(card)))

      await sleep(6600)
      await shot('notch-tela-vista-chip', { x: 0, y: 0, width: VW, height: 120 })
      const chipText = await bodyText()
      console.log('  depois de 6 s o cartão fecha e o chip vermelho fica:', ok(!/O celular está vendo a tela/.test(chipText) && /Tela vista/.test(chipText)))
      console.log('  Neko saiu do repouso (a faixa do notch mostra o chip):', ok(/Tela vista/.test(chipText)))

      // clicar no chip reabre o cartão
      const chip = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Tela vista"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (chip) { await click(...chip); await sleep(500) }
      console.log('  clicar no chip reabre o cartão:', ok(chip && /O celular está vendo a tela/.test(await bodyText())))

      // trocar de tela dentro da sessão não reabre o cartão; sessão nova ("Continuar vendo") reabre
      await sleep(6600)
      const until0 = Date.now() + 200e3
      await host(share({ until: until0, screen: 1 })); await sleep(600)
      console.log('  Tela 2 na mesma sessão... (nova sessão com outro prazo abre o cartão de novo):', ok(/Tela 2/.test(await bodyText())))
      await shot('notch-tela-vista-tela2', { x: 0, y: 0, width: VW, height: 120 })

      // [Parar]
      await clickText('Parar'); await sleep(250)
      console.log('  [Parar] manda screenShareStop:', ok((await sent('screenShareStop')).length >= 1))
      await host({ type: 'screenShare', on: false }); await sleep(500)
      console.log('  o host encerrou: chip e cartão somem:', ok(!/Tela vista|O celular está vendo/.test(await bodyText())))

      // Modo Dock: o dock fica à mostra com o chip
      await dockLoad({ settings: DOCK_SETTINGS, sessions: SESSIONS })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      await host(share()); await sleep(700)
      await shot('notch-tela-vista-dock')
      console.log('  Dock: cartão ao começar:', ok(/O celular está vendo a tela/.test(await bodyText())))
      await sleep(6600)
      console.log('  Dock: chip fica ao lado dos chips:', ok(/Tela vista/.test(await bodyText())))
      await host({ type: 'screenShare', on: false }); await sleep(400)

      // Passar o mouse abre o painel (o padrão) antes de o chip ser clicável: o [Parar] tem que estar no cabeçalho do painel
      await load({ settings: settingsFor(), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      await host(share()); await sleep(7400)
      await click(VW / 2, 20); await sleep(700)
      const stopBtn = 'button[aria-label^="Parar: o celular"]'
      console.log('  Passar o mouse (padrão): o painel abre com "Parar tela" no cabeçalho:', ok(await evaluate(`!!document.querySelector('${stopBtn}')`)))
      await shot('notch-tela-vista-painel', { x: 0, y: 0, width: VW, height: 150 })
      await evaluate(`document.querySelector('${stopBtn}').click()`); await sleep(250)
      console.log('  "Parar tela" do painel manda screenShareStop:', ok((await sent('screenShareStop')).length >= 1))
      await host({ type: 'screenShare', on: false }); await sleep(400)
      console.log('  o host encerrou: o botão some do painel:', ok(!(await evaluate(`!!document.querySelector('${stopBtn}')`))))
    },

    // Notch: o aviso com o celular controlando. Só vendo -> liga o controle (o cartão reabre, o chip fica "Tela controlada") -> desliga (não reabre) -> [Parar]
    'notch-tela-controlada': async () => {
      console.log('Notch: aviso "Tela controlada"')
      const on = { phone: { enabled: true, screen: true, control: true } }
      await load({ settings: settingsFor({ openPanel: 'click', ...on }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      const end = Date.now() + 271e3
      await host(share({ until: end })); await sleep(700)
      console.log('  sessão só vendo: cartão "vendo a tela" e nenhuma menção a controle:', ok(/O celular está vendo a tela/.test(await bodyText()) && !/controlando|Tela controlada/.test(await bodyText())))
      await sleep(6600)
      console.log('  cartão fechou e o chip é "Tela vista":', ok(!/O celular está vendo a tela/.test(await bodyText()) && /Tela vista/.test(await bodyText())))

      // o celular liga o controle: mesma sessão, cartão reabre sozinho e o chip fica mais forte
      await host(share({ until: end, control: true })); await sleep(700)
      await shot('notch-tela-controlada-cartao', { x: 0, y: 0, width: VW, height: 120 })
      const card = await bodyText()
      console.log('  cartão "O celular está controlando a tela" com a tela, o tempo e o [Parar]:', ok(/O celular está controlando a tela/.test(card) && /Tela principal/.test(card) && /4:\d\d|5:00/.test(card) && /Parar/.test(card)))
      await sleep(6600)
      await shot('notch-tela-controlada-chip', { x: 0, y: 0, width: VW, height: 120 })
      const chipText = await bodyText()
      console.log('  depois de 6 s o cartão fecha e o chip "Tela controlada" fica:', ok(!/O celular está controlando a tela/.test(chipText) && /Tela controlada/.test(chipText) && !/Tela vista/.test(chipText)))
      const chip = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Tela controlada"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (chip) { await click(...chip); await sleep(500) }
      console.log('  clicar no chip reabre o cartão de controle:', ok(chip && /O celular está controlando a tela/.test(await bodyText())))
      await sleep(6600)

      // o celular desliga o controle (mesma sessão): volta a "Tela vista" e o cartão não reabre
      await host(share({ until: end, control: false })); await sleep(600)
      const back = await bodyText()
      console.log('  controle desligado: chip volta a "Tela vista" e o cartão não reabre:', ok(/Tela vista/.test(back) && !/Tela controlada|O celular está (vendo|controlando) a tela/.test(back)))

      // liga de novo e [Parar] do cartão corta a sessão toda (vista e controle)
      await host(share({ until: end, control: true })); await sleep(700)
      await clickText('Parar'); await sleep(250)
      console.log('  [Parar] manda screenShareStop:', ok((await sent('screenShareStop')).length >= 1))
      await host({ type: 'screenShare', on: false }); await sleep(500)
      console.log('  o host encerrou: chip e cartão somem:', ok(!/Tela vista|Tela controlada|O celular está/.test(await bodyText())))

      // Modo Dock
      await dockLoad({ settings: { ...DOCK_SETTINGS, ...on }, sessions: SESSIONS })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      await host(share({ control: true })); await sleep(700)
      await shot('notch-tela-controlada-dock')
      console.log('  Dock: cartão ao começar:', ok(/O celular está controlando a tela/.test(await bodyText())))
      await sleep(6600)
      console.log('  Dock: chip "Tela controlada" ao lado dos outros:', ok(/Tela controlada/.test(await bodyText())))
      await host({ type: 'screenShare', on: false }); await sleep(400)

      // Passar o mouse (o padrão) abre o painel antes de o chip ser clicável: o [Parar] do cabeçalho diz que é controle
      await load({ settings: settingsFor(on), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      await host(share({ control: true })); await sleep(7400)
      await click(VW / 2, 20); await sleep(700)
      const stopBtn = 'button[aria-label="Parar: o celular está controlando a tela"]'
      console.log('  painel aberto: "Parar tela" diz que o celular está controlando:', ok(await evaluate(`!!document.querySelector('${stopBtn}')`)))
      await shot('notch-tela-controlada-painel', { x: 0, y: 0, width: VW, height: 150 })
      await evaluate(`document.querySelector('${stopBtn}').click()`); await sleep(250)
      console.log('  "Parar tela" do painel manda screenShareStop:', ok((await sent('screenShareStop')).length >= 1))
      await host({ type: 'screenShare', on: false }); await sleep(400)
    },

    // Ajustes › Celular: o botão do ajuste (com a ponte ligada e desligada)
    'ajustes-celular-tela': async () => {
      console.log('Ajustes › Celular › Deixar o celular ver a tela')
      await load({ settings: settingsFor({ phone: { enabled: true, screen: false } }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps })
      await host({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [] } })
      await sleep(250)
      await openAjustes(); await sleep(500)
      await clickText('Celular'); await sleep(400); await goTab('phoneRemote')
      await shot('ajustes-celular-tela-desligado')
      const t = await bodyText()
      console.log('  linha do ajuste com a explicação:', ok(/Deixar o celular ver a tela/.test(t) && /Nada é gravado/.test(t)))
      const state = () => evaluate(`document.querySelector('[data-setting="phone.screen"]')?.getAttribute('aria-checked') ?? null`)
      console.log('  desligado por padrão:', ok((await state()) === 'false'))
      await evaluate(`document.querySelector('[data-setting="phone.screen"]').click()`); await sleep(300)
      console.log('  clicar liga (e não apaga o interruptor do celular):', ok((await state()) === 'true' && (await bridgeOn()) === 'true'))
      await shot('ajustes-celular-tela-ligado')

      // "controlar a tela": só vale com ver a tela ligado; começa desligado; um não zera o outro
      const ctl = () => evaluate(`document.querySelector('[data-setting="phone.control"]')?.getAttribute('aria-checked') ?? null`)
      const ctlOff = () => evaluate(`document.querySelector('[data-setting="phone.control"]')?.disabled ?? null`)
      console.log('  linha "Deixar o celular controlar a tela" com o aviso do Esc e do mouse:', ok(/Deixar o celular controlar a tela/.test(await bodyText()) && /Esc ou mexer no mouse do PC/.test(await bodyText())))
      console.log('  desligado por padrão e liberado porque "ver a tela" está ligado:', ok((await ctl()) === 'false' && (await ctlOff()) === false))
      await evaluate(`document.querySelector('[data-setting="phone.control"]').click()`); await sleep(300)
      console.log('  clicar liga o controle sem apagar o ver a tela:', ok((await ctl()) === 'true' && (await state()) === 'true'))
      await shot('ajustes-celular-tela-controle-ligado')
      await evaluate(`document.querySelector('[data-setting="phone.screen"]').click()`); await sleep(300)
      console.log('  desligar "ver a tela" apaga o botão do controle (precisa do ver):', ok((await state()) === 'false' && (await ctlOff()) === true))
      await shot('ajustes-celular-tela-controle-sem-ver')
    },

    // PWA: botão "Ver a tela" só com o ajuste do PC; visualizador, pinça, telas, bloqueio, encerrada no PC e [Parar]
    'celular-tela': async () => {
      console.log('PWA do celular: ver a tela (ponte real em 127.0.0.1 + host falso + capturador falso)')
      const env = await startEnv('celular-tela-')
      if (!env) return
      const { pcHost, received, authFile, base } = env
      try {
        await env.connect()

        // 1. o botão só aparece com o ajuste ligado no PC
        console.log('  botão "Ver a tela" com o ajuste ligado:', ok(/Ver a tela/.test(await bodyText()) && /dados móveis/.test(await bodyText())))
        pcHost.verTela = false
        await until(async () => !/Ver a tela/.test(await bodyText()), 8000)
        console.log('  ajuste desligado no PC: o botão some:', ok(!/Ver a tela/.test(await bodyText())))
        pcHost.verTela = true
        await until(async () => /Ver a tela/.test(await bodyText()), 8000)
        await shot('celular-tela-botao')

        // 2. abrir: o host recebe screen.start, o arquivo de aviso nasce, o quadro chega como blob:
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        const v1 = await viewer()
        console.log('  start pedido ao host (tela 0, origem celular):', ok(received.some((r) => r.acao === 'screen.start' && r.valor === 0 && r.origem === 'celular')))
        console.log('  tela.ativa criado pelo host (o aviso do notch), sem controle:', ok(fs.existsSync(authFile) && JSON.parse(fs.readFileSync(authFile, 'utf8')).controle === false))
        console.log('  visualizador com a imagem (blob:, largura do desenho) e o tempo que falta:', ok(v1 && v1.img === 'blob:' && v1.w === 1600 && /Falta [45]:\d\d/.test(v1.text)), JSON.stringify(v1 && { img: v1.img, w: v1.w }))
        console.log('  sem os botões 1×/2×/3× (agora é pinça):', ok(!/\b[123]×/.test(v1.text.replace(/Falta.*/, ''))))
        await shot('celular-tela-visualizador')

        // 3. pinça de dois dedos (eventos de ponteiro "touch" montados na página, sem o toque do CDP: depois de uma pinça
        //    no visualizador o navegador de teste deixa de entregar toques à cena seguinte; os toques de verdade
        //    ficam na cena celular-tela-controle); "Ajustar" volta a 1×
        await evaluate(`(async () => {
          const box = document.querySelector('[data-screen-box]'); const r = box.getBoundingClientRect()
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2
          const ev = (type, id, x, y) => box.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true, cancelable: true, clientX: x, clientY: y }))
          const at = (d) => [[1, cx - d / 2, cy], [2, cx + d / 2, cy]]
          for (const [id, x, y] of at(60)) ev('pointerdown', id, x, y)
          for (let i = 1; i <= 16; i++) { for (const [id, x, y] of at(60 + (180 * i) / 16)) ev('pointermove', id, x, y); await new Promise((ok) => setTimeout(ok, 25)) }
          for (const [id, x, y] of at(240)) ev('pointerup', id, x, y)
        })()`)
        await sleep(300)
        const z = await zoomNow()
        console.log('  pinça abre o zoom (de 1× a 4×):', ok(z > 1.5 && z <= 4.01), `zoom ${z}`)
        console.log('  chip "Ajustar · N×" aparece com zoom:', ok(/Ajustar · \d,\d×/.test((await viewer()).text)))
        await shot('celular-tela-zoom')
        await evaluate(`[...document.querySelectorAll('button')].find((b) => /^Ajustar/.test(b.textContent))?.click()`)
        await sleep(300)
        console.log('  Ajustar volta a 1×:', ok((await zoomNow()) === 1))
        console.log('  chips de tela (2 telas):', ok(/Tela 1 \(principal\)/.test((await viewer()).text) && /Tela 2/.test((await viewer()).text)))
        await tap('Tela 2'); await until(() => received.some((r) => r.acao === 'screen.switch' && r.valor === 1), 4000)
        console.log('  trocar de tela pede screen.switch (tela 2):', ok(received.some((r) => r.acao === 'screen.switch' && r.valor === 1)))

        // 4. PC bloqueado: o capturador diz LOCK e a tela mostra o aviso por cima do último quadro
        env.setFrameMode('bloqueado')
        await until(async () => /PC bloqueado/.test((await viewer())?.text ?? ''), 6000)
        console.log('  PC bloqueado em palavras:', ok(/PC bloqueado/.test((await viewer())?.text ?? '')))
        await shot('celular-tela-bloqueado')
        env.setFrameMode('jpeg')
        await until(async () => !/PC bloqueado/.test((await viewer())?.text ?? ''), 6000)

        // 4b. Tela cheia deitada: o chip pede tela cheia ao navegador (e trava na horizontal quando ele deixa); com ela as barras flutuam e podem sumir; sair devolve tudo
        const canFs = await evaluate('document.fullscreenEnabled === true')
        console.log('  chip "Tela cheia deitada" só existe se o navegador deixa:', ok(canFs === /Tela cheia deitada/.test((await viewer()).text)))
        if (canFs) {
          // o Edge da prévia nega tela cheia de verdade ("Permissions check failed"): a cena troca a API por uma falsa, então o que se testa é o fluxo do app (pedir, travar na horizontal, mostrar as barras, sair e destravar)
          await evaluate(`(() => { let cur = null; Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => cur }); Element.prototype.requestFullscreen = function () { cur = this; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve() }; document.exitFullscreen = () => { cur = null; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve() }; window.__lock = null; window.__unlocks = 0; screen.orientation.lock = (o) => { window.__lock = o; return Promise.resolve() }; screen.orientation.unlock = () => { window.__unlocks += 1 } })()`)
          await tap('Tela cheia deitada')
          const inFs = await until(async () => (await evaluate(`document.querySelector('[role="dialog"]')?.getAttribute('data-immersive')`)) === 'on', 4000)
          console.log('  tela cheia deitada: o visualizador entra em tela cheia:', ok(inFs && (await evaluate(`document.fullscreenElement === document.querySelector('[role="dialog"]')`))))
          console.log('  tela cheia deitada: trava o celular na horizontal:', ok((await evaluate('window.__lock')) === 'landscape'))
          const t = (await viewer()).text
          console.log('  em tela cheia: [Parar], "Sair da tela cheia" e "Ocultar barras" à mostra:', ok(/Parar/.test(t) && /Sair da tela cheia/.test(t) && /Ocultar barras/.test(t)))
          await tap('Ocultar barras')
          const hidden = await until(async () => /^Barras$/m.test((await viewer()).text) && !/Sair da tela cheia/.test((await viewer()).text), 3000)
          console.log('  Ocultar barras: sobra só o botão "Barras":', ok(hidden))
          await tap('Barras')
          await tap('Sair da tela cheia')
          const out = await until(async () => (await evaluate(`document.querySelector('[role="dialog"]')?.getAttribute('data-immersive')`)) === 'off' && (await evaluate('document.fullscreenElement === null')), 4000)
          console.log('  Sair da tela cheia: volta ao visualizador normal e destrava a orientação:', ok(out && /Tela cheia deitada/.test((await viewer()).text) && (await evaluate('window.__unlocks')) >= 1))
        }

        // 5. [Parar] do celular: screen.stop e o aviso do PC some (o host falso apaga o arquivo)
        const n = received.length
        await tap('Parar'); await until(() => received.slice(n).some((r) => r.acao === 'screen.stop'), 4000)
        console.log('  [Parar] pede screen.stop e fecha o visualizador:', ok(received.slice(n).some((r) => r.acao === 'screen.stop') && (await viewer()) === null))
        console.log('  tela.ativa apagado:', ok(!fs.existsSync(authFile)))

        // 6. cortada no PC (o host apaga o arquivo): "Encerrada no PC." e [Continuar vendo]
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        fs.rmSync(authFile, { force: true })
        await until(async () => (await viewer()) === null, 8000)
        const t = await bodyText()
        console.log('  cortada no PC: "Encerrada no PC." e botão para continuar:', ok(/Encerrada no PC\./.test(t) && /Continuar vendo/.test(t)))
        await shot('celular-tela-encerrada')

        // 7. aba escondida para de pedir quadros
        await tap('Continuar vendo')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        await evaluate(`Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'))`)
        await sleep(1200)
        const hidden0 = env.frameCount(); await sleep(2000)
        console.log('  aba escondida: nenhum quadro pedido:', ok(env.frameCount() === hidden0))
        await evaluate(`Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange'))`)
        await until(() => env.frameCount() > hidden0, 4000)
        console.log('  voltou a ficar visível: pede de novo:', ok(env.frameCount() > hidden0))
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))
        await tap('Parar')

        // 8. nada de imagem no disco da ponte
        console.log('  nenhuma imagem gravada na pasta de dados da ponte:', ok(!walkFiles(base).some((f) => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f))))
      } finally {
        await env.stop()
      }
    },

    // PWA: o modo Controlar. Chave desligada ao abrir; com o ajuste desligado no PC fica apagada; toque, segurar, rolagem, pinça, teclado e os avisos
    'celular-tela-controle': async () => {
      console.log('PWA do celular: controlar a tela (ponte real + host falso + capturador falso que só anota as linhas; nada é clicado nem digitado no PC)')
      const env = await startEnv('celular-tela-controle-')
      if (!env) return
      const { pcHost, received, authFile, base } = env
      const lines = () => env.inputLines()
      /** espera chegar pelo menos `n` linhas de controle novas além das `before` e devolve as novas */
      const newLines = async (before, n = 1, ms = 3000) => {
        await until(() => lines().length >= before + n, ms)
        return lines().slice(before)
      }
      const frac = (line) => { const m = /^m (\d+) (\d+)$/.exec(line); return m ? { x: Number(m[1]) / 10000, y: Number(m[2]) / 10000 } : null }
      const near = (a, b, tol = 0.012) => a && b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol
      /** onde o ponto (px, py) cai no quadro, medido no próprio desenho (a imagem já com o zoom e o deslocamento): confere a conta do pointToFrame por outro caminho */
      const expectAt = async (px, py) => { const r = await rectOf('[role="dialog"] img'); return { x: (px - r.left) / r.width, y: (py - r.top) / r.height } }
      try {
        await env.connect()
        // erros da página (um erro de renderização derrubaria o visualizador inteiro): a cena lista no fim
        await evaluate(`window.__errs = []; window.addEventListener('error', (e) => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)))`)

        // 1. com "controlar a tela" desligado no PC: dica na tela e a chave aparece apagada no visualizador
        pcHost.controlarTela = false
        await until(async () => /Ligue "Deixar o celular controlar a tela"|ligue "Deixar o celular controlar a tela"/.test(await bodyText()), 8000)
        console.log('  ajuste desligado no PC: dica de onde ligar:', ok(/ligue "Deixar o celular controlar a tela" em Ajustes › Celular/.test(await bodyText())))
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        const off = await viewer()
        console.log('  chave "Controlar" apagada, com o motivo, e sem teclado:', ok(/Controlar \(desligado no PC\)/.test(off.text) && !/Teclado/.test(off.text) && off.control === 'off'))
        const disabled = await evaluate(`document.querySelector('[role="switch"]')?.disabled`)
        console.log('  a chave está desabilitada:', ok(disabled === true))
        await shot('celular-tela-controle-desligado-no-pc')
        await tap('Parar'); await sleep(400)

        // 2. com o ajuste ligado: abre sempre só vendo (chave desligada, anel normal, sem Teclado)
        pcHost.controlarTela = true
        await until(async () => /Dentro da tela, ligue "Controlar"/.test(await bodyText()), 8000)
        console.log('  ajuste ligado no PC: dica do botão Controlar e do Esc:', ok(/o Esc ou o mouse do PC cortam o controle na hora/.test(await bodyText())))
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        let v = await viewer()
        const sw = () => evaluate(`document.querySelector('[role="switch"]')?.getAttribute('aria-checked')`)
        console.log('  nasce desligado: chave desmarcada, sem "Controlando", sem Teclado:', ok((await sw()) === 'false' && v.control === 'off' && !/Controlando|Teclado/.test(v.text)))
        console.log('  tela.ativa sem controle:', ok(JSON.parse(fs.readFileSync(authFile, 'utf8')).controle === false))

        // 3. pinça, arrasto de um dedo e dois toques (com o controle desligado nada vai ao PC)
        const box = await rectOf('[data-screen-box]')
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2
        const img0 = await rectOf('[role="dialog"] img')
        const underBefore = await expectAt(cx, cy)
        await pinch(cx, cy, 60, 240); await sleep(300)
        const z = await zoomNow()
        const underAfter = await expectAt(cx, cy)
        console.log('  pinça: zoom de 1× a 4× e o ponto sob os dedos fica no lugar:', ok(z > 1.5 && z <= 4.01 && Math.abs(underAfter.x - underBefore.x) < 0.02), `zoom ${z} · ${underBefore.x.toFixed(3)} -> ${underAfter.x.toFixed(3)}`)
        const img1 = await rectOf('[role="dialog"] img')
        console.log('  a imagem ficou maior (mesma proporção):', ok(img1.width > img0.width * 1.4 && Math.abs(img1.width / img1.height - img0.width / img0.height) < 0.01))
        await shot('celular-tela-controle-pinca')
        await dragOne(cx, cy, 30, 0); await sleep(250)
        const img2 = await rectOf('[role="dialog"] img')
        console.log('  um dedo com zoom arrasta a imagem (30 px):', ok(Math.abs(img2.left - img1.left - 30) <= 3), `${(img2.left - img1.left).toFixed(1)} px`)
        await dragOne(cx, cy, 2000, 0); await sleep(250)
        const edge = await rectOf('[role="dialog"] img')
        console.log('  arrastar demais para na borda (nunca mostra o fundo):', ok(edge.left <= box.left + 0.5))
        const before0 = lines().length
        await tapAt(cx, cy); await sleep(400)
        console.log('  com o controle desligado, tocar não manda nada ao PC:', ok(lines().length === before0))
        await evaluate(`[...document.querySelectorAll('button')].find((b) => /^Ajustar/.test(b.textContent))?.click()`); await sleep(300)
        console.log('  Ajustar volta a 1×:', ok((await zoomNow()) === 1))
        await tapAt(cx, cy, 40); await sleep(90); await tapAt(cx, cy, 40); await sleep(450)
        console.log('  dois toques rápidos (controle desligado) alternam para 2,5×:', ok(Math.abs((await zoomNow()) - 2.5) < 0.05), `zoom ${await zoomNow()}`)
        await tapAt(cx, cy, 40); await sleep(90); await tapAt(cx, cy, 40); await sleep(450)
        console.log('  e dois toques de novo voltam a 1×:', ok((await zoomNow()) === 1))
        console.log('  nenhum comando foi ao PC durante a pinça, o arrasto e os toques:', ok(lines().length === before0))

        // 4. liga o controle: o host recebe screen.control, o arquivo ganha controle: true, aparecem o anel vermelho, "Controlando" e o Teclado
        await tap('Controlar')
        await until(() => received.some((r) => r.acao === 'screen.control' && r.valor === 1), 4000)
        await until(async () => (await sw()) === 'true', 4000)
        v = await viewer()
        console.log('  chave pede screen.control (ligar) e fica marcada:', ok(received.some((r) => r.acao === 'screen.control' && r.valor === 1 && r.origem === 'celular') && (await sw()) === 'true'))
        console.log('  tela.ativa passa a dizer controle: true:', ok(JSON.parse(fs.readFileSync(authFile, 'utf8')).controle === true))
        console.log('  anel vermelho, "Controlando o PC" e botão Teclado:', ok(v.control === 'on' && /Controlando o PC/.test(v.text) && /Teclado/.test(v.text)))
        await shot('celular-tela-controle-ligado')

        // 5. toque = clique esquerdo no ponto certo; o ponto é conferido contra o desenho (sem zoom e com zoom)
        let img = await rectOf('[role="dialog"] img')
        let px = img.left + img.width * 0.25
        let py = img.top + img.height * 0.75
        let n = lines().length
        await tapAt(px, py)
        let got = await newLines(n, 2)
        let want = await expectAt(px, py)
        console.log('  toque (sem zoom) manda mover e clicar com esquerdo:', ok(near(frac(got[0]), want) && got[1] === 'c l'), `${got.join(' | ')} · esperado ${(want.x * 10000).toFixed(0)} ${(want.y * 10000).toFixed(0)}`)
        console.log('  marca de clique desenhada no toque:', ok((await evaluate(`document.querySelectorAll('.tap-ripple').length`)) >= 1))
        await shot('celular-tela-controle-toque')
        // faixa preta: tocar fora do desenho não clica
        n = lines().length
        const blackY = box.top + 8
        await tapAt(cx, blackY); await sleep(500)
        console.log('  tocar na faixa preta (fora do desenho) não clica:', ok(lines().length === n && img.top - box.top > 20))

        await pinch(cx, cy, 60, 240); await sleep(300)
        img = await rectOf('[role="dialog"] img')
        const zoomedIn = await zoomNow()
        px = Math.min(Math.max(img.left + img.width * 0.6, box.left + 20), box.left + box.width - 20)
        py = Math.min(Math.max(img.top + img.height * 0.4, box.top + 20), box.top + box.height - 20)
        want = await expectAt(px, py)
        n = lines().length
        await tapAt(px, py)
        got = await newLines(n, 2)
        console.log(`  toque com zoom ${zoomedIn.toFixed(2)}× cai no ponto certo do quadro:`, ok(near(frac(got[0]), want) && got[1] === 'c l'), `${got.join(' | ')} · esperado ${(want.x * 10000).toFixed(0)} ${(want.y * 10000).toFixed(0)}`)
        // arrastar com zoom move a imagem e o toque seguinte acompanha
        await dragOne(cx, cy, -60, -20); await sleep(250)
        img = await rectOf('[role="dialog"] img')
        px = Math.min(Math.max(img.left + img.width * 0.5, box.left + 20), box.left + box.width - 20)
        py = Math.min(Math.max(img.top + img.height * 0.5, box.top + 20), box.top + box.height - 20)
        want = await expectAt(px, py)
        n = lines().length
        await tapAt(px, py)
        got = await newLines(n, 2)
        console.log('  depois de arrastar a imagem, o toque ainda cai no ponto certo:', ok(near(frac(got[0]), want)), `${got[0]} · esperado ${(want.x * 10000).toFixed(0)} ${(want.y * 10000).toFixed(0)}`)
        await evaluate(`[...document.querySelectorAll('button')].find((b) => /^Ajustar/.test(b.textContent))?.click()`); await sleep(300)

        // 6. segurar 0,5 s = clique direito; dois toques seguidos = dois cliques (o Windows entende duplo)
        img = await rectOf('[role="dialog"] img')
        px = img.left + img.width * 0.5
        py = img.top + img.height * 0.5
        n = lines().length
        await tapAt(px, py, 800)
        got = await newLines(n, 2)
        console.log('  segurar 0,5 s manda clique direito (e só ele):', ok(frac(got[0]) && got[1] === 'c r'), got.join(' | '))
        await sleep(500)
        console.log('  soltar depois do clique direito não manda mais nada:', ok(lines().length === n + 2))
        n = lines().length
        await tapAt(px, py, 40); await sleep(90); await tapAt(px, py, 40)
        got = await newLines(n, 4)
        console.log('  dois toques seguidos = dois cliques esquerdos:', ok(got.filter((l) => l === 'c l').length === 2), got.join(' | '))

        // 7. rolagem de dois dedos: descendo os dedos o conteúdo sobe (roda positiva), e vice-versa; a posição vai só na primeira
        n = lines().length
        await twoFingerDrag(px, py - 40, 90)
        got = await newLines(n, 3)
        await sleep(300)
        got = lines().slice(n)
        const wheels = got.filter((l) => l.startsWith('w ')).map((l) => Number(l.slice(2)))
        console.log('  dois dedos descendo: roda positiva, vários comandos, e a posição só no primeiro:', ok(wheels.length >= 3 && wheels.every((w) => w > 0) && got[0].startsWith('m ') && got.filter((l) => l.startsWith('m ')).length === 1), got.join(' | '))
        n = lines().length
        await twoFingerDrag(px, py - 40, -90)
        await sleep(300)
        got = lines().slice(n)
        const up = got.filter((l) => l.startsWith('w ')).map((l) => Number(l.slice(2)))
        console.log('  dois dedos subindo: roda negativa:', ok(up.length >= 3 && up.every((w) => w < 0)), got.join(' | '))
        console.log('  a rolagem não mexeu no zoom nem na imagem:', ok((await zoomNow()) === 1))
        // pinça continua valendo com o controle ligado
        await pinch(cx, cy, 60, 220); await sleep(300)
        console.log('  pinça funciona com o controle ligado:', ok((await zoomNow()) > 1.5))
        await evaluate(`[...document.querySelectorAll('button')].find((b) => /^Ajustar/.test(b.textContent))?.click()`); await sleep(300)

        // 8. teclado: texto em Unicode, Apagar, Enter e as teclas especiais
        await tap('Teclado')
        await until(async () => (await evaluate(`document.activeElement?.getAttribute('aria-label')`)) === 'Digitar no PC', 3000)
        console.log('  botão Teclado põe o foco no campo (o celular abre o teclado):', ok((await evaluate(`document.activeElement?.getAttribute('aria-label')`)) === 'Digitar no PC'))
        const keys = await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)`)
        // desde a parte 5 a fileira tem Esc, Tab, setas e Del / Ctrl+C, Ctrl+V, Ctrl+Z, Ctrl+A, Alt+Tab; o resto (Enter, Apagar, Win...) fica em "Mais teclas"
        console.log('  a fileira de teclas está na tela:', ok(['Tab', 'Esc', 'Seta para a esquerda', 'Seta para cima', 'Seta para baixo', 'Seta para a direita', 'Delete'].every((a) => keys.includes(a)) && keys.some((a) => /Control mais C/.test(a)) && keys.some((a) => /Alt mais Tab/.test(a))))
        await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Mais teclas')?.click()`); await sleep(250)
        const moreKeys = await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)`)
        console.log('  "Mais teclas" abre Enter, Apagar e Win:', ok(['Enter', 'Apagar (Backspace)', 'Tecla Windows'].every((a) => moreKeys.includes(a))))
        await shot('celular-tela-controle-teclado')
        n = lines().length
        await call('Input.insertText', { text: 'Olá, mundo ✓' })
        got = await newLines(n, 1)
        const text = got[0]?.startsWith('t ') ? Buffer.from(got[0].slice(2), 'base64').toString('utf8') : null
        console.log('  texto vai como Unicode (acento e símbolo):', ok(text === 'Olá, mundo ✓'), JSON.stringify(text))
        n = lines().length
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
        got = await newLines(n, 1)
        console.log('  Apagar do teclado do celular vira Backspace no PC:', ok(got[0] === 'k backspace'), got.join(' | '))
        n = lines().length
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        got = await newLines(n, 1)
        console.log('  Enter do teclado vira Enter no PC:', ok(got[0] === 'k enter'), got.join(' | '))
        for (const [label, line] of [['Tab', 'k tab'], ['Esc', 'k esc'], ['Seta para a esquerda', 'k left'], ['Seta para cima', 'k up'], ['Seta para baixo', 'k down'], ['Seta para a direita', 'k right'], ['Tecla Windows', 'k win'], ['Apagar (Backspace)', 'k backspace']]) {
          n = lines().length
          await evaluate(`document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(label)}]').click()`)
          got = await newLines(n, 1)
          console.log(`  tecla ${label}:`, ok(got[0] === line), got.join(' | '))
        }
        console.log('  o campo continua com o foco (o teclado do celular não fecha ao tocar nas teclas):', ok((await evaluate(`document.activeElement?.getAttribute('aria-label')`)) === 'Digitar no PC'))
        // o texto digitado não fica em nenhum lugar da página nem do disco da ponte (só o campo, que o celular esvazia ao fechar o teclado)
        console.log('  o texto digitado não foi guardado no armazenamento da página:', ok(!(await evaluate(`JSON.stringify([localStorage, sessionStorage]).includes('mundo')`))))
        await tap('Teclado'); await sleep(300)
        console.log('  fechar o Teclado tira o campo:', ok(!(await evaluate(`!!document.querySelector('input[aria-label="Digitar no PC"]')`))))

        // 9. avisos: pausa (mexeu no PC), limite de ritmo, controle cortado no PC, anti-cheat
        env.setInputMode('pausado')
        n = lines().length
        await tapAt(px, py); await newLines(n, 1)
        await until(async () => /mexeu no mouse ou no teclado do PC/.test((await viewer())?.text ?? ''), 3000)
        console.log('  PC mexido pelo dono: aviso de pausa em palavras:', ok(/mexeu no mouse ou no teclado do PC/.test((await viewer())?.text ?? '')))
        await shot('celular-tela-controle-pausa')
        n = lines().length
        await tapAt(px, py); await sleep(600)
        console.log('  durante a pausa o celular nem manda comando:', ok(lines().length === n))
        env.setInputMode('ok'); await sleep(2700)
        n = lines().length
        await tapAt(px, py)
        got = await newLines(n, 2)
        console.log('  passada a pausa, volta a clicar:', ok(got[1] === 'c l'))

        env.setInputMode('limite')
        n = lines().length
        await tapAt(px, py); await newLines(n, 1)
        await until(async () => /no máximo 30 comandos por segundo/.test((await viewer())?.text ?? ''), 3000)
        console.log('  limite de ritmo: aviso "Devagar" e a sessão continua:', ok(/no máximo 30 comandos por segundo/.test((await viewer())?.text ?? '') && (await viewer())?.control === 'on'))
        env.setInputMode('ok'); await sleep(300)

        env.setInputMode('travado')
        n = lines().length
        await tapAt(px, py); await newLines(n, 1)
        await until(async () => /PC bloqueado\./.test((await viewer())?.text ?? ''), 3000)
        console.log('  PC bloqueado ou tela segura: aviso e nenhum clique:', ok(/PC bloqueado\./.test((await viewer())?.text ?? '')))
        env.setInputMode('ok'); await sleep(300)

        // o PC cortou o controle (ajuste desligado lá): a visão continua e a chave desliga sozinha
        env.setInputMode('nega-controle')
        n = lines().length
        await tapAt(px, py); await newLines(n, 1)
        await until(async () => (await viewer())?.control === 'off', 4000)
        v = await viewer()
        console.log('  controle cortado no PC: chave desliga, sem Teclado, e o visualizador continua:', ok(v && v.control === 'off' && (await sw()) === 'false' && !/Teclado|Controlando/.test(v.text) && v.img === 'blob:'))
        console.log('  com a explicação de onde religar:', ok(/Deixar o celular controlar a tela/.test(v.text)))
        await shot('celular-tela-controle-cortado')
        env.setInputMode('ok')

        // religar pela chave: o host aceita de novo e o controle volta
        await tap('Controlar')
        await until(async () => (await sw()) === 'true', 4000)
        console.log('  religar pela chave funciona:', ok((await sw()) === 'true' && (await viewer())?.control === 'on'))
        // desligar pela chave: screen.control 0, teclado some, tocar não manda nada
        await tap('Controlar')
        await until(async () => (await sw()) === 'false', 4000)
        n = lines().length
        await tapAt(px, py); await sleep(500)
        console.log('  desligar pela chave: pede screen.control (0) e o toque não manda nada:', ok(received.some((r) => r.acao === 'screen.control' && r.valor === 0) && lines().length === n))
        console.log('  tela.ativa volta a controle: false:', ok(JSON.parse(fs.readFileSync(authFile, 'utf8')).controle === false))

        // anti-cheat que abre no meio: o capturador recusa e a visão acaba (nunca injeta com FACEIT ou GCAC)
        await tap('Controlar')
        await until(async () => (await sw()) === 'true', 4000)
        env.setInputMode('nega-anticheat')
        n = lines().length
        await tapAt(px, py); await newLines(n, 1)
        await until(async () => (await viewer()) === null, 5000)
        console.log('  anti-cheat abriu no meio: o visualizador fecha e explica:', ok((await viewer()) === null && /anti-cheat/.test(await bodyText())))
        await shot('celular-tela-controle-anticheat')
        env.setInputMode('ok')

        // 10. a ponte nunca pôs o texto digitado em disco; nenhuma imagem também
        console.log('  nenhuma imagem gravada e o texto digitado fora do disco da ponte:', ok(!walkFiles(base).some((f) => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f) || (!/falso-pedidos\.log$/.test(f) && fs.readFileSync(f).toString('latin1').includes('Olá, mundo')))))
        console.log('  sem rolagem lateral:', ok(!(await evaluate('document.documentElement.scrollWidth > innerWidth + 1'))))
        const errs = await evaluate('window.__errs')
        console.log('  nenhum erro na página durante a cena:', ok(Array.isArray(errs) && errs.length === 0), JSON.stringify(errs))
      } finally {
        await env.stop()
      }
    },
  }
}
