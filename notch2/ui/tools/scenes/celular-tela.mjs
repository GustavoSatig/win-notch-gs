// Cenas do Celular (parte 6): ver a tela do PC. `notch-tela-vista` = chip vermelho e cartão com [Parar] no notch e no dock; `ajustes-celular-tela` = o ajuste
// "Deixar o celular ver a tela"; `celular-tela` = a PWA de verdade com o visualizador (ponte real numa porta aleatória de 127.0.0.1, host falso, capturador
// falso que devolve o desenho tools/testes/fixtures/tela-falsa.jpg, dados temporários, Tailscale falso). Nunca captura a tela de ninguém e nada vai ao disco
// além do arquivo de aviso do host falso. Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=<n> node tools/preview.mjs <pasta> notch-tela-vista,ajustes-celular-tela,celular-tela.
// Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, sleep, load, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const FAKE_JPEG = path.join(HERE, '..', 'testes', 'fixtures', 'tela-falsa.jpg')
  const FAKE_CAPTURER = path.join(HERE, '..', '..', '..', 'phone', 'testes', 'fixtures', 'capturador-falso.js')
  const shot = async (name, clip) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1.5 } } : {}) })).data, 'base64'))
  const bodyText = () => evaluate('document.body.innerText')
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
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: true }, ...over })
  const share = (o = {}) => ({ type: 'screenShare', on: true, until: Date.now() + 271e3, screen: 0, ...o })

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

    // Ajustes › Celular: o botão do ajuste (com a ponte ligada e desligada)
    'ajustes-celular-tela': async () => {
      console.log('Ajustes › Celular › Deixar o celular ver a tela')
      await load({ settings: settingsFor({ phone: { enabled: true, screen: false } }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps })
      await host({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [] } })
      await sleep(250)
      await click(VW / 2, 20, 'right'); await sleep(500)
      await clickText('Ajustes'); await sleep(500)
      await clickText('Celular'); await sleep(400)
      await shot('ajustes-celular-tela-desligado')
      const t = await bodyText()
      console.log('  linha do ajuste com a explicação:', ok(/Deixar o celular ver a tela/.test(t) && /Nada é gravado/.test(t)))
      const state = () => evaluate(`document.querySelector('[data-setting="phone.screen"]')?.getAttribute('aria-checked') ?? null`)
      console.log('  desligado por padrão:', ok((await state()) === 'false'))
      await evaluate(`document.querySelector('[data-setting="phone.screen"]').click()`); await sleep(300)
      console.log('  clicar liga (e não apaga o interruptor do celular):', ok((await state()) === 'true' && (await evaluate(`document.querySelector('[data-setting="phone.enabled"]')?.getAttribute('aria-checked')`)) === 'true'))
      await shot('ajustes-celular-tela-ligado')
    },

    // PWA: botão "Ver a tela" só com o ajuste do PC; visualizador, zoom, telas, bloqueio, encerrada no PC e [Parar]
    'celular-tela': async () => {
      console.log('PWA do celular: ver a tela (ponte real em 127.0.0.1 + host falso + capturador falso)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-tela-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      fs.mkdirSync(paths.claude, { recursive: true })
      fs.mkdirSync(paths.apiRequests, { recursive: true })
      fs.mkdirSync(paths.apiAnswers, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      // host falso: estado do PC com o ajuste da tela e 2 telas; screen.* grava e apaga o tela.ativa como o screen-share.ps1
      const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: true, telas: 2 }
      const received = []
      const grant = { session: null, until: 0, screen: 0 }
      const authFile = path.join(paths.dir, 'tela.ativa')
      const writeAuth = () => { fs.mkdirSync(paths.dir, { recursive: true }); fs.writeFileSync(authFile, JSON.stringify({ v: 1, sessao: grant.session, tela: grant.screen, inicio: new Date().toISOString(), ate: new Date(grant.until).toISOString() })) }
      const hostTimer = setInterval(() => {
        try {
          for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.apiRequests, name)
            const req = JSON.parse(fs.readFileSync(file, 'utf8'))
            fs.rmSync(file, { force: true })
            if (req.acao !== 'state.get') received.push(req)
            let answer = { ok: true, erro: null, resultado: null }
            if (req.acao === 'state.get') answer.resultado = pcHost
            else if (req.acao === 'screen.start') { grant.session = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); grant.until = Date.now() + 300e3; grant.screen = req.valor; writeAuth(); answer.resultado = { sessao: grant.session, ate: new Date(grant.until).toISOString(), telas: 2, tela: grant.screen } }
            else if (req.acao === 'screen.switch') { grant.screen = req.valor; writeAuth(); answer.resultado = { sessao: grant.session, ate: new Date(grant.until).toISOString(), telas: 2, tela: grant.screen } }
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
      const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(250) }
      const tap = async (label) => {
        const find = `(() => { const clean = (s) => s.replace(/[^\\p{L}\\p{N}/:›× ().]/gu, '').trim(); return [...document.querySelectorAll('button')].find((e) => clean(e.textContent) === ${JSON.stringify(label)} && e.getBoundingClientRect().width) })()`
        const there = await until(async () => evaluate(`!!${find}`), 4000)
        if (!there) { console.log('  botão não achado:', label); return false }
        await evaluate(`${find}.scrollIntoView({ block: 'center' })`); await sleep(200)
        const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        await click(at[0], at[1])
        return true
      }
      const viewer = () => evaluate(`(() => { const d = document.querySelector('[role="dialog"]'); const img = d && d.querySelector('img'); return d ? { img: img ? img.src.slice(0, 5) : null, w: img ? img.naturalWidth : 0, text: d.innerText } : null })()`)
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
        await goTab('Tela') // "Ver a tela" mora na aba Tela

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
        console.log('  tela.ativa criado pelo host (o aviso do notch):', ok(fs.existsSync(authFile)))
        console.log('  visualizador com a imagem (blob:, largura do desenho) e o tempo que falta:', ok(v1 && v1.img === 'blob:' && v1.w === 1600 && /Falta [45]:\d\d/.test(v1.text)), JSON.stringify(v1 && { img: v1.img, w: v1.w }))
        await shot('celular-tela-visualizador')

        // 3. zoom e telas
        await tap('2×'); await sleep(300)
        const scaled = await evaluate(`getComputedStyle(document.querySelector('[role="dialog"] img').parentElement).transform`)
        console.log('  zoom 2× aplica scale(2):', ok(/matrix\(2, 0, 0, 2/.test(scaled)), scaled)
        await shot('celular-tela-zoom')
        await tap('1×')
        console.log('  chips de tela (2 telas):', ok(/Tela 1 \(principal\)/.test((await viewer()).text) && /Tela 2/.test((await viewer()).text)))
        await tap('Tela 2'); await until(() => received.some((r) => r.acao === 'screen.switch' && r.valor === 1), 4000)
        console.log('  trocar de tela pede screen.switch (tela 2):', ok(received.some((r) => r.acao === 'screen.switch' && r.valor === 1)))

        // 4. PC bloqueado: o capturador diz LOCK e a tela mostra o aviso por cima do último quadro
        fs.writeFileSync(path.join(base, 'falso-modo.txt'), 'bloqueado')
        await until(async () => /PC bloqueado/.test((await viewer())?.text ?? ''), 6000)
        console.log('  PC bloqueado em palavras:', ok(/PC bloqueado/.test((await viewer())?.text ?? '')))
        await shot('celular-tela-bloqueado')
        fs.writeFileSync(path.join(base, 'falso-modo.txt'), 'jpeg')
        await until(async () => !/PC bloqueado/.test((await viewer())?.text ?? ''), 6000)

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
        const log = path.join(base, 'falso-pedidos.log')
        const countFrames = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('pedido ')).length : 0)
        const hidden0 = countFrames(); await sleep(2000)
        console.log('  aba escondida: nenhum quadro pedido:', ok(countFrames() === hidden0))
        await evaluate(`Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange'))`)
        await until(() => countFrames() > hidden0, 4000)
        console.log('  voltou a ficar visível: pede de novo:', ok(countFrames() > hidden0))
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))
        await tap('Parar')

        // 8. nada de imagem no disco da ponte
        const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
        console.log('  nenhuma imagem gravada na pasta de dados da ponte:', ok(!walk(base).some((f) => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f))))
      } finally {
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      }
    },
  }
}
