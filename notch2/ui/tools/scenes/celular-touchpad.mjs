// Cenas do Celular › Touchpad e teclado. `notch-controle-celular` = chip "Controle pelo celular" e cartão com [Parar] (mensagem inputShare) e o ajuste
// "Usar o celular como touchpad e teclado"; `celular-touchpad` = a PWA de verdade com o touchpad (ponte real numa porta aleatória de 127.0.0.1, host falso que
// grava o entrada.ativa, injetor falso que só anota a linha em falso-toque.log, dados temporários, Tailscale falso): toque, segurar, dois dedos, teclado e teclas.
// Nunca mexe no mouse nem no teclado do PC (o injetor falso não injeta) e nada vai ao disco além do arquivo de aviso do host falso.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=<n> node tools/preview.mjs <pasta> notch-controle-celular,celular-touchpad.
// Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const FAKE_INJECTOR = path.join(HERE, '..', '..', '..', 'phone', 'testes', 'fixtures', 'injetor-falso.js')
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
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: false, mirror: false, control: false, touchpad: true }, ...over })
  const input = (o = {}) => ({ type: 'inputShare', on: true, until: Date.now() + 591e3, ...o })

  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cena-toque-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    fs.mkdirSync(paths.claude, { recursive: true })
    fs.mkdirSync(paths.apiRequests, { recursive: true })
    fs.mkdirSync(paths.apiAnswers, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, controlarTela: false, touchpad: true, telas: 1 }
    const received = []
    const grant = { session: null, until: 0 }
    const authFile = path.join(paths.dir, 'entrada.ativa')
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          if (req.acao !== 'state.get') received.push(req)
          const answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = pcHost
          else if (req.acao === 'input.start') {
            grant.session = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join('')
            grant.until = Date.now() + 600e3
            fs.mkdirSync(paths.dir, { recursive: true })
            fs.writeFileSync(authFile, JSON.stringify({ v: 1, sessao: grant.session, inicio: new Date().toISOString(), ate: new Date(grant.until).toISOString(), modo: 'touchpad' }))
            answer.resultado = { sessao: grant.session, ate: new Date(grant.until).toISOString() }
          } else if (req.acao === 'input.stop') fs.rmSync(authFile, { force: true })
          const id = name.slice(0, -5)
          fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ...answer }))
          fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
        }
      } catch { /* a próxima volta tenta de novo */ }
    }, 30)
    const port = await freePort()
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const spawnInjector = ({ session, dataDir }) => spawn(process.execPath, [FAKE_INJECTOR, '-Sessao', session, '-Dados', dataDir], { stdio: ['pipe', 'pipe', 'ignore'] })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, inputOptions: { spawnInjector } })
    await bridge.refreshTailscale()
    const log = path.join(base, 'falso-toque.log')
    return {
      base, pcHost, received, authFile,
      /** linhas que o injetor falso recebeu (m/c/d/u/w/h/t/k), sem o prefixo */
      cmds: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('cmd ')).map((l) => l.slice(4)) : []),
      setMode: (mode) => fs.writeFileSync(path.join(base, 'falso-toque.txt'), mode),
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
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
  }
  const tap = async (label) => {
    const find = `(() => { const clean = (s) => s.replace(/[^\\p{L}\\p{N}/:›× ().]/gu, '').trim(); return [...document.querySelectorAll('button')].find((e) => (clean(e.textContent) === ${JSON.stringify(label)} || e.getAttribute('aria-label') === ${JSON.stringify(label)}) && e.getBoundingClientRect().width) })()`
    const there = await until(async () => evaluate(`!!${find}`), 4000)
    if (!there) { console.log('  botão não achado:', label); return false }
    await evaluate(`${find}.scrollIntoView({ block: 'center' })`); await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  const touch = (type, points) => call('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })) })
  const padCenter = () => evaluate(`(() => { const e = document.querySelector('[role="application"]'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)

  return {
    // Notch: sem aviso -> inputShare on (cartão, chip "Controle pelo celular") -> clicar no chip reabre -> [Parar] manda inputShareStop -> host encerra e some
    'notch-controle-celular': async () => {
      console.log('Notch: aviso "Controle pelo celular"')
      await load({ settings: settingsFor({ openPanel: 'click' }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      console.log('  sem sessão, sem chip:', ok(!/Controle pelo celular/.test(await bodyText())))
      await host(input()); await sleep(700)
      await shot('notch-controle-celular-cartao', { x: 0, y: 0, width: VW, height: 120 })
      const card = await bodyText()
      console.log('  cartão ao começar (aviso, "Touchpad e teclado", tempo e [Parar]):', ok(/O celular está controlando o PC/.test(card) && /Touchpad e teclado/.test(card) && /9:\d\d|10:00/.test(card) && /Parar/.test(card)))
      await sleep(6600)
      await shot('notch-controle-celular-chip', { x: 0, y: 0, width: VW, height: 120 })
      const chipText = await bodyText()
      console.log('  depois de 6 s o cartão fecha e o chip fica:', ok(!/O celular está controlando o PC/.test(chipText) && /Controle pelo celular/.test(chipText)))
      const chip = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Controle pelo celular"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (chip) { await click(...chip); await sleep(500) }
      console.log('  clicar no chip reabre o cartão:', ok(chip && /O celular está controlando o PC/.test(await bodyText())))
      await clickText('Parar'); await sleep(250)
      console.log('  [Parar] manda inputShareStop (e screenShareStop, que o host ignora):', ok((await sent('inputShareStop')).length >= 1))
      await host({ type: 'inputShare', on: false }); await sleep(500)
      console.log('  o host encerrou: chip e cartão somem:', ok(!/Controle pelo celular|O celular está controlando o PC/.test(await bodyText())))
      // tela vista junto: vale o aviso da tela
      await host({ type: 'screenShare', on: true, until: Date.now() + 271e3, screen: 0 }); await host(input()); await sleep(700)
      const both = await bodyText() // o cartão da tela ("O celular está vendo a tela") aparece nos primeiros 6 s; depois, o chip "Tela vista"
      console.log('  tela e touchpad juntos: o aviso da tela vale:', ok(/O celular está vendo a tela|Tela vista/.test(both) && !/O celular está controlando o PC/.test(both)))
      await host({ type: 'screenShare', on: false }); await sleep(400)
      console.log('  sobrou só o touchpad:', ok(/O celular está controlando o PC|Controle pelo celular/.test(await bodyText())))
      await host({ type: 'inputShare', on: false }); await sleep(300)

      // Ajuste
      await load({ settings: settingsFor({ phone: { enabled: true, screen: false, mirror: false, control: false, touchpad: false } }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps })
      await host({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [] } })
      await openAjustes(); await sleep(500)
      await clickText('Celular'); await sleep(400); await goTab('phoneRemote')
      await shot('ajustes-celular-toque')
      console.log('  Ajustes › Celular tem "Usar o celular como touchpad e teclado":', ok(/Usar o celular como touchpad e teclado/.test(await bodyText())))
      await evaluate(`document.querySelector('[data-setting="phone.touchpad"]').click()`); await sleep(300)
      console.log('  clicar liga (e não apaga o interruptor do celular):', ok((await evaluate(`document.querySelector('[data-setting="phone.touchpad"]')?.getAttribute('aria-checked')`)) === 'true' && (await bridgeOn()) === 'true'))
    },

    // PWA de verdade: aba Tela > "Usar como touchpad"; toque curto = clique, segurar = arrastar, dois dedos = rolar, teclado, teclas, Alt+F4 pede confirmação, Parar
    'celular-touchpad': async () => {
      console.log('Celular: touchpad e teclado')
      const env = await startEnv()
      if (!env) return
      try {
        await load({ settings: settingsFor(), sessions: [], placement: NOTCH_PLACEMENT })
        await env.connect()
        console.log('  botão "Usar como touchpad" na aba Tela:', ok(await until(async () => /Usar como touchpad/.test(await bodyText()), 6000)))
        await shot('celular-touchpad-inicio')
        await tap('Usar como touchpad')
        console.log('  sessão aberta (pad visível com o tempo):', ok(await until(async () => (await padCenter()) !== null && /Touchpad · \d/i.test(await bodyText()), 6000)))
        console.log('  o host recebeu input.start:', ok(env.received.some((r) => r.acao === 'input.start')))
        console.log('  entrada.ativa gravado pelo host falso:', ok(fs.existsSync(env.authFile)))
        await shot('celular-touchpad-aberto')

        const c = await padCenter()
        // um dedo arrastando = movimento relativo
        await touch('touchStart', [{ x: c.x - 40, y: c.y }]); await sleep(40)
        for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: c.x - 40 + i * 10, y: c.y }]); await sleep(30) }
        await touch('touchEnd', []); await sleep(300)
        const moves = env.cmds().filter((l) => l.startsWith('m '))
        console.log('  um dedo move o ponteiro (linhas m com dx > 0):', ok(moves.length > 0 && moves.every((l) => Number(l.split(' ')[1]) > 0)))
        // toque curto = clique
        await touch('touchStart', [{ x: c.x, y: c.y }]); await sleep(60); await touch('touchEnd', []); await sleep(300)
        console.log('  toque curto = clique esquerdo:', ok(env.cmds().includes('c l')))
        // dois dedos tocando = botão direito
        await touch('touchStart', [{ x: c.x - 25, y: c.y }, { x: c.x + 25, y: c.y }]); await sleep(60); await touch('touchEnd', []); await sleep(300)
        console.log('  toque com dois dedos = botão direito:', ok(env.cmds().includes('c r')))
        // segurar = arrastar (d l ... u l)
        await touch('touchStart', [{ x: c.x, y: c.y }]); await sleep(600)
        for (let i = 1; i <= 4; i++) { await touch('touchMove', [{ x: c.x + i * 15, y: c.y }]); await sleep(30) }
        await touch('touchEnd', []); await sleep(300)
        const all = env.cmds()
        console.log('  segurar e arrastar = d l, movimento, u l:', ok(all.includes('d l') && all.includes('u l') && all.indexOf('d l') < all.indexOf('u l')))
        // dois dedos descendo = roda
        const at = (k) => [{ x: c.x - 20, y: c.y - 30 + k * 10 }, { x: c.x + 20, y: c.y - 30 + k * 10 }]
        await touch('touchStart', at(0)); await sleep(40)
        for (let k = 1; k <= 6; k++) { await touch('touchMove', at(k)); await sleep(60) }
        await touch('touchEnd', []); await sleep(300)
        console.log('  dois dedos descendo rolam (linha w):', ok(env.cmds().some((l) => l.startsWith('w '))))

        // teclas, teclado e mídia
        await tap('Enter'); await tap('Esc'); await sleep(250)
        console.log('  teclas Enter e Esc:', ok(env.cmds().includes('k enter') && env.cmds().includes('k esc')))
        await tap('Alt mais F4, fechar a janela'); await sleep(250)
        console.log('  Alt+F4 pede confirmação (nada foi enviado ainda):', ok(!env.cmds().includes('k alt+f4') && /Confirmar/.test(await bodyText())))
        await tap('Confirmar'); await sleep(300)
        console.log('  segundo toque envia Alt+F4:', ok(env.cmds().includes('k alt+f4')))
        await tap('Teclado'); await sleep(300)
        await evaluate(`(() => { const i = document.querySelector('input[aria-label="Digitar no PC"]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length) })()`)
        await call('Input.insertText', { text: 'oi' }); await sleep(400)
        const text = env.cmds().find((l) => l.startsWith('t '))
        console.log('  digitar "oi" vira uma linha t:', ok(text && Buffer.from(text.slice(2), 'base64').toString() === 'oi'))
        await shot('celular-touchpad-teclado')
        await tap('Tocar ou pausar'); await sleep(500)
        console.log('  mídia usa a ação da ponte (media.playPause), não tecla:', ok(env.received.some((r) => r.acao === 'media.playPause')))

        // recusa do injetor: mouse do PC mexeu -> a sessão acaba e o botão volta
        env.setMode('fisico')
        await tap('Clique'); await sleep(600)
        console.log('  mouse do PC mexeu: aviso e o botão para continuar:', ok(/mouse ou no teclado do PC/.test(await bodyText()) || /Continuar|Usar como touchpad/.test(await bodyText())))
        await shot('celular-touchpad-cortado')
        env.setMode('ok')
        console.log('  nenhum clique de verdade no PC (injetor falso só anotou):', ok(env.cmds().length > 0))
      } finally {
        await env.stop()
      }
    },
  }
}
