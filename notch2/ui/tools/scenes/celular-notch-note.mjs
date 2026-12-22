// Cena do Celular › O notch inteiro no celular (parte 2): a aba Controle do app do celular = a aba Note do notch (controles, sistema, Som, Bluetooth, Docker e Impressora).
// Mesma montagem da `celular-notch` (parte 1): PWA de verdade, ponte real numa porta aleatória de 127.0.0.1, host falso que grava os lotes de espelho\<seq>.json,
// lê interface\<id>.json e lê o espelho.ativo (watches), dados temporários, Tailscale falso. Nada vai ao disco além da pasta temporária.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=77 node tools/preview.mjs <pasta> celular-notch-note.
// Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, click, clickText, sleep, load, SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const shot = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const bodyText = () => evaluate('document.body.innerText')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(150)
    }
    return false
  }
  const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
  // capacidades que o celular mantém (REMOTE_CAPS = 'keep'); as outras o celular zera sozinho
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true, docker: true, bluetooth: true, gameMode: true, printer: true, gpu: true, avell: false } }
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: false, mirror: true }, ...over })

  // ---------- o que o host falso espelha na aba Note ----------
  const CONTROLS = { type: 'controls', brightness: 60, volume: 35, muted: false, micMuted: false, wifi: { available: true, on: true, name: {} }, bluetooth: { available: true, on: true }, gameMode: { on: false, busy: false }, avell: null, powerMode: 'balanced', keyboard: null }
  const SYSTEM = { type: 'system', cpu: 17, ramUsed: 16.4, ramTotal: 31.7, gpu: { use: 8, temp: 48, memUsed: 900, memTotal: 8188 }, hasGpu: true, battery: { pct: 80, plugged: true, charging: false } }
  const AUDIO = {
    type: 'audio',
    outputs: [{ id: 'render:a', name: 'Alto-falantes (Realtek(R) Audio)', default: false }, { id: 'render:b', name: 'Monitor (HDMI Audio)', default: false }, { id: 'render:c', name: 'Alto-falantes (Headset USB)', default: true }],
    inputs: [{ id: 'capture:d', name: 'Microfone (Headset USB)', default: true }, { id: 'capture:e', name: 'Microfone (Realtek(R) Audio)', default: false }],
    mic: { volume: 83, muted: false },
    apps: [
      { pid: 1, name: 'Spotify', volume: 70, muted: false, system: false, icon: null },
      { pid: 2, name: 'Discord', volume: 100, muted: true, system: false, icon: null },
      { pid: 3, name: 'Counter-Strike 2 com um nome comprido demais', volume: 45, muted: false, system: false, icon: null },
      { pid: 0, name: 'Sons do sistema', volume: 100, muted: false, system: true, icon: null },
    ],
  }
  const BLUETOOTH = {
    type: 'bluetooth',
    radio: { available: true, on: true },
    devices: [
      { id: 'bt:001122334455', name: 'Fone Exemplo Pro', kind: 'headset', connected: false, level: null, le: false, canConnect: true, busy: null },
      { id: 'bt:00112233aabb', name: 'Mouse Exemplo', kind: 'mouse', connected: true, level: 64, le: true, canConnect: false, busy: null },
    ],
  }
  const container = (n, over = {}) => ({ id: `abcdef0123${String(n).padStart(2, '0')}`, name: `servico-${n}`, image: `imagem/servico:${n}`, state: n % 3 === 0 ? 'exited' : 'running', status: n % 3 === 0 ? 'Exited (0) 2 days ago' : 'Up 3 hours', ports: '0.0.0.0:5432->5432/tcp', created: '2 weeks ago', project: n < 5 ? 'meu-app' : null, ...over })
  const DOCKER = {
    type: 'docker', installed: true, running: true, timedOut: false, error: null, loading: false, version: '27.3.1', desktop: true,
    containers: Array.from({ length: 9 }, (_, i) => container(i + 1)),
    images: [{ id: 'sha256:aaaaaaaaaaaa', repository: 'postgres', tag: '16', size: '432MB', created: '2 weeks ago' }],
    busy: [],
  }
  const PRINTER = {
    type: 'printer', status: 'ok', name: 'Ender 3 V3 SE', configPath: '', template: null, configError: null, hasKey: true, hasFallback: false,
    endpoint: 'primary', netError: null, version: '1.10.2', phase: 'operational', stateText: 'Operational', progress: null, timeLeft: null, printTime: null, file: null,
    tool: { actual: 209.8, target: 210 }, bed: { actual: 59.6, target: 60 }, hotSince: iso(16 * 60_000), hotMinutes: 15, updatedAt: iso(2000), checking: false, action: null, notice: null,
  }
  const BATTERY = { type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 72, charging: false, hasBattery: true }] }

  return {
    'celular-notch-note': async () => {
      console.log('PWA do celular: a aba Note do notch (ponte real em 127.0.0.1 + host falso com controles, som, Bluetooth, Docker e impressora)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-notch-note-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      for (const dir of [paths.claude, paths.claudeRequests, paths.claudeAnswers, paths.apiRequests, paths.apiAnswers, paths.interface]) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, telas: 1 }
      const fromPhone = []
      let seq = 0
      let lastEpoch = null
      const batch = (msgs, reset) => {
        const lease = JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8'))
        seq += 1
        const name = String(seq).padStart(12, '0')
        fs.mkdirSync(paths.mirror, { recursive: true })
        fs.writeFileSync(path.join(paths.mirror, name + '.tmp'), JSON.stringify({ v: 1, epoch: lease.epoch, seq, reset, msgs }))
        fs.renameSync(path.join(paths.mirror, name + '.tmp'), path.join(paths.mirror, name + '.json'))
      }
      const snapshot = () => [
        { type: 'capabilities', ...caps },
        { type: 'notchConfig', ...settingsFor() },
        { type: 'claude', sessions: [], requests: [], limit: null },
        { type: 'media', sessions: [] },
        { type: 'game', on: false },
        CONTROLS, SYSTEM, BATTERY, { type: 'dockerInstalled', installed: true },
      ]
      // O host de verdade só manda audio, bluetooth, docker e printer quando o vigia está ligado (espelho.ativo › watches): a cena faz o mesmo
      const answered = new Set()
      const watches = () => (fs.existsSync(paths.mirrorLease) ? JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8')).watches ?? [] : [])
      const FEEDS = { audioWatch: AUDIO, btWatch: BLUETOOTH, dockerWatch: DOCKER, printerWatch: PRINTER }
      const hostTimer = setInterval(() => {
        try {
          if (!fs.existsSync(paths.mirrorOn)) fs.writeFileSync(paths.mirrorOn, '')
          if (fs.existsSync(paths.mirrorLease)) {
            const lease = JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8'))
            if (lease.epoch !== lastEpoch) { lastEpoch = lease.epoch; answered.clear(); batch(snapshot(), true) }
            const live = new Set(lease.watches ?? [])
            for (const [name, feed] of Object.entries(FEEDS)) {
              if (live.has(name) && !answered.has(name)) { answered.add(name); batch([feed], false) }
              if (!live.has(name)) answered.delete(name)
            }
          }
          for (const name of fs.readdirSync(paths.interface).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.interface, name)
            fromPhone.push(JSON.parse(fs.readFileSync(file, 'utf8')))
            fs.rmSync(file, { force: true })
          }
          for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.apiRequests, name)
            const req = JSON.parse(fs.readFileSync(file, 'utf8'))
            fs.rmSync(file, { force: true })
            const id = name.slice(0, -5)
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

      const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(350) }
      const clickBtn = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(text)} && !e.disabled); if (b) b.click(); return Boolean(b) })()`)
      const clickTitle = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.getAttribute('title') ?? '').startsWith(${JSON.stringify(title)})); if (b) b.click(); return Boolean(b) })()`)
      const clickExactTitle = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.getAttribute('title') ?? '') === ${JSON.stringify(title)}); if (b) b.click(); return Boolean(b) })()`)
      const hasTitle = (title) => evaluate(`[...document.querySelectorAll('button')].some((e) => (e.getAttribute('title') ?? '').startsWith(${JSON.stringify(title)}))`)
      const centerOf = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return [r.x + r.width * 0.7, r.y + r.height / 2] })()`)
      const back = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('.notch-remote button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); if (b) b.click(); return Boolean(b) })()`)
      const overflow = () => evaluate('document.documentElement.scrollWidth > innerWidth + 1')
      // a tela da aba Note cabe na largura e na altura que o app dá a ela; o que sobra rola dentro (nunca para fora da caixa)
      const fits = () => evaluate(`(() => { const box = document.querySelector('.notch-remote'); if (!box) return false; const r = box.getBoundingClientRect(); const wide = [...box.querySelectorAll('*')].some((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1) }); return r.height <= innerHeight && !wide })()`)
      const scrolls = () => evaluate(`[...document.querySelectorAll('.notch-remote .notch-scroll, .notch-remote .card-scroll')].some((e) => e.scrollHeight > e.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY))`)
      const sentOf = (type) => fromPhone.filter((m) => m.message?.type === type)
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')

        // 1. Controle = a aba Note do notch: controles, sistema, atalho de bloquear; Som/Modo Jogo/energia do app ficam só no notch espelhado; área de transferência e Tailscale continuam
        await until(async () => /Modo Jogo/.test(await bodyText()), 12000)
        await goTab('Controle')
        await until(() => hasTitle('Som: saída'), 8000)
        const t1 = await bodyText()
        console.log('  Note espelhado: Wi-Fi, Bluetooth, Modo Jogo e as barras de brilho e volume:', ok(/Wi-Fi/.test(t1) && /Bluetooth/.test(t1) && /Modo Jogo/.test(t1) && (await centerOf('[role=slider][aria-label=Volume]')) !== null && (await centerOf('[role=slider][aria-label=Brilho]')) !== null))
        // O host (PowerShell 5.1) escreve {} no lugar do nome quando o Wi-Fi está ligado sem rede (note no cabo): a tela não pode quebrar e o bloco diz "Ligado"
        console.log('  Wi-Fi ligado sem rede (name {} do host): a tela não quebra e o bloco diz Ligado:', ok(!/Esta tela quebrou/.test(t1) && /Wi-Fi\s*Ligado/.test(t1.replace(/\n/g, ' '))))
        console.log('  sistema do PC (CPU, RAM, bateria) e o mouse com 72%:', ok(/CPU/.test(t1) && /RAM/.test(t1) && /72%/.test(t1)))
        console.log('  fora do que o celular pode: sem "Rede", sem "Configurar o Modo Jogo", sem Segundo plano, sem Modo avião:', ok(!(await hasTitle('Rede:')) && !(await hasTitle('Configurar o Modo Jogo')) && !(await hasTitle('Segundo plano')) && !/Modo avião/.test(t1)))
        console.log('  atalhos: só Bloquear o note (nada de Configurações, Gerenciador, captura):', ok((await hasTitle('Bloquear o note')) && !(await hasTitle('Configurações')) && !(await hasTitle('Gerenciador de Tarefas')) && !(await hasTitle('Captura de tela'))))
        // Ferramentas com nome (parte 2 da Central): só Docker e Impressora na linha das telas, só Bloquear na do Windows; nada de 2º plano, Celular, teclado, Config. nem Avell
        const tools = await evaluate(`({ notch: [...document.querySelectorAll('[data-part="tools-notch"] > button')].map((b) => b.textContent.trim()), windows: [...document.querySelectorAll('[data-part="tools-windows"] > button')].map((b) => b.textContent.trim()) })`)
        console.log('  ferramentas com nome no celular:', JSON.stringify(tools), ok(JSON.stringify(tools.notch) === JSON.stringify(['Docker', 'Impressora']) && JSON.stringify(tools.windows) === JSON.stringify(['Bloquear'])))
        // Aba Controle editável: o celular segue o layout do PC (escondidos somem), sem o lápis; voltar ao padrão traz tudo de volta
        const toolsNames = () => evaluate(`({ notch: [...document.querySelectorAll('[data-part="tools-notch"] > button')].map((b) => b.textContent.trim()), windows: [...document.querySelectorAll('[data-part="tools-windows"] > button')].map((b) => b.textContent.trim()) })`)
        batch([{ type: 'notchConfig', ...settingsFor({ control: { order: {}, hidden: ['docker', 'lock'] } }) }], false)
        const hid = await until(async () => JSON.stringify((await toolsNames()).notch) === JSON.stringify(['Impressora']), 5000)
        const hidTools = await toolsNames()
        console.log('  layout do PC no celular (Docker e Bloquear escondidos):', JSON.stringify(hidTools), ok(hid && hidTools.windows.length === 0))
        console.log('  celular sem o lápis de editar e sem botão de edição:', ok(!(await evaluate(`!!document.querySelector('[data-part="control-edit"], [data-edit-item]')`))))
        batch([{ type: 'notchConfig', ...settingsFor() }], false)
        console.log('  layout padrão volta Docker e Bloquear:', ok(await until(async () => { const t = await toolsNames(); return t.notch.includes('Docker') && t.windows.includes('Bloquear') }, 5000)))
        // Central › App de cada botão: o celular nunca escolhe nem vê o app (buttonApps fora do espelho); sem selo "app" e a dica dos botões não muda
        batch([{ type: 'notchConfig', ...settingsFor({ buttonApps: { snip: { kind: 'app', id: 'x\\y.exe', name: 'ShareX' } } }) }], false)
        await sleep(600)
        console.log('  botoes-celular: buttonApps não chega ao celular (sem selo "app", sem título do app):', ok(!(await evaluate(`!!document.querySelector('[data-edit-app]')`)) && !/ShareX/.test(await bodyText())))
        batch([{ type: 'notchConfig', ...settingsFor() }], false)
        // Central › Blocos largos (tamanho-celular): o celular segue os tamanhos do PC (control.sizes vai junto com o control), sem alça nem lápis;
        // o largo só vale se couber (com os 3 blocos à mostra o Wi-Fi largo volta a normal na tela do celular também)
        const tileSpans = () => evaluate(`[...document.querySelectorAll('[data-part="tiles"] [data-cell]')].map((c) => c.getAttribute('data-span'))`)
        batch([{ type: 'notchConfig', ...settingsFor({ control: { order: {}, hidden: ['gameMode'], sizes: { wifi: 2 } } }) }], false)
        const wideOk = await until(async () => JSON.stringify(await tileSpans()) === JSON.stringify(['2', '1']), 5000)
        console.log('  tamanho-celular: Modo Jogo escondido e Wi-Fi largo no PC: o celular desenha o Wi-Fi com 2 colunas:', ok(wideOk), JSON.stringify(await tileSpans()))
        console.log('  tamanho-celular: sem alça de tamanho nem camada de edição no celular:', ok(!(await evaluate(`!!document.querySelector('[data-edit-size], [data-edit-item], [data-edit-square]')`))))
        batch([{ type: 'notchConfig', ...settingsFor({ control: { order: {}, hidden: [], sizes: { wifi: 2 } } }) }], false)
        const backOk = await until(async () => JSON.stringify(await tileSpans()) === JSON.stringify(['1', '1', '1']), 5000)
        console.log('  tamanho-celular: com os 3 blocos à mostra o largo não cabe e volta a normal na tela:', ok(backOk), JSON.stringify(await tileSpans()))
        await shot('celular-note-tamanho')
        batch([{ type: 'notchConfig', ...settingsFor() }], false)
        console.log('  no celular a legenda "Conexões" não aparece (sem pílulas):', ok(!/Conexões/.test(t1)))
        console.log('  Wi-Fi ligado não desliga pelo celular (botão desativado):', ok(await evaluate(`[...document.querySelectorAll('button')].find((e) => (e.getAttribute('title') ?? '').startsWith('Wi-Fi:'))?.disabled === true`)))
        console.log('  duplicados do app saem: sem "Perfil da Avell", sem "Modo de energia" do app; ficam Área de transferência e Tailscale:', ok(!/Perfil da Avell|Modo de energia/.test(t1) && /Área de transferência/i.test(t1) && /Tailscale/i.test(t1)))
        console.log('  cabe na largura e na altura, sem rolagem lateral:', ok((await fits()) && !(await overflow())))
        console.log('  deviceWatch chegou ao espelho.ativo (watches):', ok(await until(() => watches().includes('deviceWatch'), 4000)))
        await shot('celular-note-controle')

        // 2. barras: brilho e volume pelo toque (relay), sem passar de 100
        const [vx, vy] = await centerOf('[role=slider][aria-label=Volume]')
        await click(vx, vy); await sleep(500)
        const [bx, by] = await centerOf('[role=slider][aria-label=Brilho]')
        await click(bx, by); await sleep(500)
        const vol = sentOf('volume').at(-1)?.message
        const bri = sentOf('brightness').at(-1)?.message
        console.log('  volume pelo toque chega ao host (0 a 100):', ok(vol && vol.value >= 0 && vol.value <= 100 && Number.isInteger(vol.value)))
        console.log('  brilho pelo toque chega ao host:', ok(bri && bri.value >= 0 && bri.value <= 100))

        // 3. Modo Jogo: pede confirmação na tela; cancelar não manda nada; ligar manda gameMode on com confirm
        await clickTitle('Modo Jogo:'); await sleep(350)
        console.log('  tocar em Modo Jogo abre a confirmação (nada saiu ainda):', ok(/Ligar o Modo Jogo\?/.test(await bodyText()) && sentOf('gameMode').length === 0))
        await clickBtn('Cancelar'); await sleep(300)
        console.log('  cancelar volta à aba Note sem mandar nada:', ok(!/Ligar o Modo Jogo\?/.test(await bodyText()) && sentOf('gameMode').length === 0))
        await clickTitle('Modo Jogo:'); await sleep(1000)
        await shot('celular-note-confirma-jogo')
        await clickBtn('Ligar'); await sleep(600)
        const game = sentOf('gameMode').at(-1)
        console.log('  confirmar manda gameMode on com confirm true:', ok(game && game.message.on === true && game.confirm === true))

        // 4. Som: vigia de áudio, lista em uma coluna que rola por dentro, sem teste de microfone, trocar a saída e o volume de um app
        await clickTitle('Som: saída'); await sleep(500)
        await until(async () => /Spotify/.test(await bodyText()), 6000)
        const t2 = await bodyText()
        console.log('  Som: saídas, microfones e apps; audioWatch segurado no espelho:', ok(/Headset USB/.test(t2) && /Spotify/.test(t2) && watches().includes('audioWatch')))
        console.log('  Som: sem "Testar som e microfone" (é coisa do PC):', ok(!/Testar som e microfone/.test(t2)))
        console.log('  Som: cabe e a lista longa rola por dentro:', ok((await fits()) && !(await overflow())), '(rola por dentro só se passar:', (await scrolls()), ')')
        await shot('celular-note-som')
        await clickTitle('Usar Monitor'); await sleep(500)
        console.log('  trocar a saída manda audioDefault:', ok(sentOf('audioDefault').some((m) => m.message.id === 'render:b')))
        const [ax, ay] = await centerOf('[role=slider][aria-label=Spotify]')
        await click(ax, ay); await sleep(500)
        console.log('  volume do Spotify manda audioApp (pid 1):', ok(sentOf('audioApp').some((m) => m.message.pid === 1 && Number.isInteger(m.message.volume))))
        await back('Som'); await sleep(500)
        console.log('  voltar da tela Som solta o audioWatch:', ok(await until(() => !watches().includes('audioWatch'), 4000)))

        // 5. Bluetooth: aparelhos, bateria, conectar o fone; o mouse (só pelo Windows) não tem ação; sem o botão de Configurações
        await clickTitle('Bluetooth: aparelhos'); await sleep(500)
        await until(async () => /Fone Exemplo Pro/.test(await bodyText()), 6000)
        const t3 = await bodyText()
        console.log('  Bluetooth: fone e mouse (64%); btWatch segurado:', ok(/Fone Exemplo Pro/.test(t3) && /Mouse Exemplo/.test(t3) && /64%/.test(t3) && watches().includes('btWatch')))
        console.log('  Bluetooth: sem o botão de Configurações do Windows:', ok(!/Configurações/.test(t3)))
        console.log('  Bluetooth: cabe e não passa da largura:', ok((await fits()) && !(await overflow())))
        await shot('celular-note-bluetooth')
        await clickTitle('Fone Exemplo Pro: clique para conectar'); await sleep(500)
        console.log('  conectar o fone manda btLink (id bt:...):', ok(sentOf('btLink').some((m) => m.message.id === 'bt:001122334455' && m.message.on === true)))
        await back('Bluetooth'); await sleep(400)

        // 6. Docker: containers em uma coluna que rola, sem os botões do Docker Desktop, reiniciar manda dockerAction
        await clickTitle('Docker: containers'); await sleep(500)
        await until(async () => /servico-1/.test(await bodyText()), 6000)
        const t4 = await bodyText()
        console.log('  Docker: containers e dockerWatch segurado:', ok(/servico-1/.test(t4) && watches().includes('dockerWatch')))
        console.log('  Docker: sem os botões do Docker Desktop e sem Logs:', ok(!/Docker Desktop/.test(t4) && !/Logs/.test(t4)))
        console.log('  Docker: 9 containers cabem (rolam por dentro) sem passar da largura:', ok((await fits()) && !(await overflow())), 'rola:', ok(await scrolls()))
        await shot('celular-note-docker')
        await clickExactTitle('Reiniciar'); await sleep(500)
        console.log('  Reiniciar manda dockerAction com o id do container (12 hex):', ok(sentOf('dockerAction').some((m) => /^[0-9a-f]{12}$/.test(m.message.id) && m.message.action === 'restart')))
        await back('Docker'); await sleep(400)

        // 7. Impressora: leitura, esfriar com a confirmação da tela (confirm no pedido), sem copiar modelo nem abrir pasta
        await clickTitle('Impressora 3D'); await sleep(500)
        await until(async () => /Ender 3 V3 SE/.test(await bodyText()), 6000)
        const t5 = await bodyText()
        console.log('  Impressora: estado, temperaturas e printerWatch segurado:', ok(/Ender 3 V3 SE/.test(t5) && /Temperaturas/i.test(t5) && watches().includes('printerWatch')))
        console.log('  Impressora: cabe e fica em uma coluna:', ok((await fits()) && !(await overflow())))
        await shot('celular-note-impressora')
        await clickBtn('Esfriar tudo'); await sleep(400)
        console.log('  Esfriar pede confirmação (nada saiu ainda):', ok(/Zerar o alvo do bico e da mesa\?/.test(await bodyText()) && sentOf('printerAction').filter((m) => m.message.action === 'cool').length === 0))
        await clickBtn('Esfriar'); await sleep(600)
        const cool = sentOf('printerAction').find((m) => m.message.action === 'cool')
        console.log('  confirmar manda printerAction cool com confirm true:', ok(cool && cool.confirm === true && cool.message.confirm === true))
        await back('Impressora'); await sleep(400)

        // 8. sair da aba solta todos os vigias; voltar liga de novo só os da tela principal
        await goTab('Ajustes')
        console.log('  trocar para Ajustes solta todos os vigias (espelho.ativo › watches vazio):', ok(await until(() => watches().length === 0, 5000)))
        await goTab('Controle')
        console.log('  voltar a Controle liga só o deviceWatch:', ok(await until(() => watches().join(',') === 'deviceWatch', 5000)))

        // 9. Modo Jogo ligado no PC: a ponte deixa passar só o leve; o resto dá 409 e nada vai para o host
        fs.writeFileSync(paths.gameFlag, '')
        const post = (message, confirm) => evaluate(`(() => { const token = JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].token; return fetch('/api/ui', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(${JSON.stringify(confirm === undefined ? { message } : { message, confirm })}) }).then((r) => r.status) })()`)
        console.log('  no Modo Jogo: volume 202, brilho 409, ligar Wi-Fi 409, bloquear 409:', ok((await post({ type: 'volume', value: 20 })) === 202 && (await post({ type: 'brightness', value: 20 })) === 409 && (await post({ type: 'radio', kind: 'wifi', on: true })) === 409 && (await post({ type: 'launch', target: 'lock' })) === 409))
        console.log('  no Modo Jogo o vigia é aceito (o host ignora e volta a valer depois):', ok((await post({ type: 'btWatch', on: true })) === 202))
        await post({ type: 'btWatch', on: false })
        fs.rmSync(paths.gameFlag, { force: true })
        console.log('  ligar o Modo Jogo sem confirm no pedido: 400:', ok((await post({ type: 'gameMode', on: true })) === 400))
        console.log('  desligar o Wi-Fi pelo pedido direto: 400:', ok((await post({ type: 'radio', kind: 'wifi', on: false })) === 400))
        console.log('  sem rolagem lateral no fim:', ok(!(await overflow())))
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
