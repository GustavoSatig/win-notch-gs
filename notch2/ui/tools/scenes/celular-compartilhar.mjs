// Cenas do Celular › Mandar link e arquivo (parte 1): `notch-celular-recebido` = o cartão "Abrir link do celular?" e o "Chegou do celular" no notch e no dock
// (mensagem phoneInbox do host); `celular-compartilhar` = a PWA de verdade com a tela "Mandar para qual note?" (ponte real numa porta aleatória de 127.0.0.1,
// host falso que responde recebidos\<id>.res como o phone-inbox.ps1, Tailscale falso, dados temporários): escolher o note, progresso, erro de Modo Jogo e fim.
// Nunca abre link no PC, nem grava fora da pasta temporária.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=<n> node tools/preview.mjs <pasta> notch-celular-recebido,celular-compartilhar. Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, sleep, load, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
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
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true }, ...over })
  const link = (o = {}) => ({ id: 'aaaaaaaaaaaaaaaa', kind: 'link', at: Date.now(), host: 'www.youtube.com', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', state: 'asking', ...o })
  const file = (o = {}) => ({ id: 'cccccccccccccccc', kind: 'file', at: Date.now(), name: 'foto.jpg', size: 2200000, risky: false, state: 'saved', ...o })

  return {
    'notch-celular-recebido': async () => {
      console.log('Notch: o que o celular mandou (link e arquivo)')
      await load({ settings: settingsFor({ openPanel: 'click' }), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await sleep(300)

      await host({ type: 'phoneInbox', items: [link()] }); await sleep(700)
      await shot('notch-celular-link', { x: 0, y: 0, width: VW, height: 120 })
      const card = await bodyText()
      console.log('  cartão do link (pergunta, domínio e endereço):', ok(/Abrir link do celular\?/.test(card) && /www\.youtube\.com/.test(card)))
      console.log('  [Abrir] [Copiar] [Ignorar]:', ok(/Abrir/.test(card) && /Copiar/.test(card) && /Ignorar/.test(card)))
      await sleep(500) // os botões só respondem depois de ~350 ms
      await clickText('Abrir'); await sleep(250)
      const acts = await sent('phoneInboxAct')
      console.log('  [Abrir] manda phoneInboxAct open com o id:', ok(acts.some((m) => m.action === 'open' && m.id === 'aaaaaaaaaaaaaaaa')))
      await host({ type: 'phoneInbox', items: [link({ state: 'opened' })] }); await sleep(500)
      console.log('  o host respondeu: o cartão some:', ok(!/Abrir link do celular\?/.test(await bodyText())))

      await host({ type: 'phoneInbox', items: [link({ state: 'opened' }), file({ state: 'receiving' })] }); await sleep(400)
      console.log('  arquivo ainda chegando: sem cartão:', ok(!/Chegou do celular/.test(await bodyText())))
      await host({ type: 'phoneInbox', items: [link({ state: 'opened' }), file()] }); await sleep(700)
      await shot('notch-celular-arquivo', { x: 0, y: 0, width: VW, height: 120 })
      const fileCard = await bodyText()
      console.log('  cartão do arquivo (nome e tamanho, [Abrir] e [Mostrar na pasta]):', ok(/Chegou do celular: foto\.jpg/.test(fileCard) && /2,1 MB/.test(fileCard) && /Mostrar na pasta/.test(fileCard)))
      await sleep(5400)
      console.log('  some sozinho em 5 s:', ok(!/Chegou do celular/.test(await bodyText())))

      await host({ type: 'phoneInbox', items: [file({ id: 'dddddddddddddddd', name: 'instalador.exe', risky: true })] }); await sleep(700)
      await shot('notch-celular-programa', { x: 0, y: 0, width: VW, height: 120 })
      const risky = await bodyText()
      console.log('  programa: guardado sem abrir, só [Mostrar na pasta]:', ok(/guardado sem abrir/.test(risky) && /Mostrar na pasta/.test(risky) && !/\bAbrir\b/.test(risky.replace(/guardado sem abrir/, ''))))
      await host({ type: 'phoneInbox', items: [] }); await sleep(300)

      // Modo Dock: o mesmo cartão em cima do dock
      await dockLoad({ settings: DOCK_SETTINGS, sessions: SESSIONS })
      await host({ type: 'capabilities', ...caps }); await sleep(300)
      await host({ type: 'phoneInbox', items: [link({ id: 'bbbbbbbbbbbbbbbb' })] }); await sleep(700)
      await shot('notch-celular-link-dock')
      console.log('  Modo Dock: cartão do link:', ok(/Abrir link do celular\?/.test(await bodyText())))
    },

    'celular-compartilhar': async () => {
      console.log('PWA do celular: Compartilhar -> "Mandar para qual note?" (ponte real + host falso)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-compartilhar-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      fs.mkdirSync(paths.claude, { recursive: true })
      fs.mkdirSync(paths.apiRequests, { recursive: true })
      fs.mkdirSync(paths.apiAnswers, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      const received = []
      // host falso: o state.get da API e as respostas dos arquivos (.res), como o phone-inbox.ps1
      const hostTimer = setInterval(() => {
        try {
          for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.apiRequests, name)
            const req = JSON.parse(fs.readFileSync(file, 'utf8'))
            fs.rmSync(file, { force: true })
            const id = name.slice(0, -5)
            fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ok: true, erro: null, resultado: req.acao === 'state.get' ? { cpu: 10, ram: 40, volume: 30, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, controlarTela: false, telas: 1 } : null }))
            fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
          }
          for (const name of fs.readdirSync(paths.inbox).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.inbox, name)
            const data = JSON.parse(fs.readFileSync(file, 'utf8'))
            fs.rmSync(file, { force: true })
            received.push({ kind: data.kind, name: data.name, size: data.size })
            if (data.kind === 'file') fs.writeFileSync(path.join(paths.inbox, data.id + '.res'), JSON.stringify({ saved: true, risky: /\.(exe|bat|apk)$/.test(data.name) && !/\.apk$/.test(data.name) }))
          }
        } catch { /* a próxima volta tenta de novo */ }
      }, 30)
      const port = await freePort()
      const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
      const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
      await bridge.refreshTailscale()
      const seed = (record) => evaluate(`(async () => {
        const db = await new Promise((res, rej) => { const r = indexedDB.open('notch-share', 1); r.onupgradeneeded = () => r.result.createObjectStore('pending'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
        await new Promise((res) => { const tx = db.transaction('pending', 'readwrite'); tx.objectStore('pending').put(${record}, 'one'); tx.oncomplete = res })
        db.close()
      })()`)
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*10%/.test(await bodyText()), 10000)

        // 1. link compartilhado (dentro do text, como o Android manda): tela de escolha com o endereço e o note
        await seed(`{ at: Date.now(), title: 'Vídeo', text: 'Vídeo\\nhttps://youtu.be/abc123', url: '', files: [] }`)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#compartilhar` }); await sleep(1200)
        const chooser = await until(async () => /Mandar para qual note\?/.test(await bodyText()) && /youtu\.be\/abc123/.test(await bodyText()), 8000)
        console.log('  tela "Mandar para qual note?" com o link:', ok(chooser))
        await until(async () => (await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.includes('maquina') || b.textContent.includes('127.0.0.1'))`)), 8000)
        await shot('celular-compartilhar-escolha')
        // 2. escolher o note: o PC recebe o link (cartão) e a tela diz que foi
        await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => /maquina|127\\.0\\.0\\.1|Notch|PC/i.test(e.textContent) && !/Cancelar/.test(e.textContent)); if (b) b.click() })()`)
        await until(async () => /Enviado/.test(await bodyText()), 8000)
        await shot('celular-compartilhar-link-enviado')
        console.log('  link chegou ao host e a tela diz "Enviado":', ok(received.some((r) => r.kind === 'link') && /Enviado/.test(await bodyText())))

        // 3. arquivo: progresso e fim
        await seed(`{ at: Date.now(), title: '', text: '', url: '', files: [new File([new Uint8Array(300000)], 'foto.jpg', { type: 'image/jpeg' })] }`)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#compartilhar` }); await sleep(1200)
        await until(async () => /foto\.jpg/.test(await bodyText()), 8000)
        await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => /maquina|127\\.0\\.0\\.1|Notch|PC/i.test(e.textContent) && !/Cancelar/.test(e.textContent)); if (b) b.click() })()`)
        await until(async () => /Enviado/.test(await bodyText()), 10000)
        await shot('celular-compartilhar-arquivo-enviado')
        console.log('  arquivo chegou ao host e a tela diz onde ficou:', ok(received.some((r) => r.kind === 'file' && r.name === 'foto.jpg') && /Downloads/.test(await bodyText())))

        // 4. Modo Jogo: erro em palavras e "Tentar de novo"
        fs.writeFileSync(paths.gameFlag, '')
        await seed(`{ at: Date.now(), title: '', text: 'https://exemplo.com/x', url: '', files: [] }`)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#compartilhar` }); await sleep(1200)
        await until(async () => /exemplo\.com/.test(await bodyText()), 8000)
        await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => /maquina|127\\.0\\.0\\.1|Notch|PC/i.test(e.textContent) && !/Cancelar/.test(e.textContent)); if (b) b.click() })()`)
        await until(async () => /O PC está em jogo/.test(await bodyText()), 8000)
        await shot('celular-compartilhar-jogo')
        console.log('  Modo Jogo: "O PC está em jogo. Mande depois.":', ok(/O PC está em jogo/.test(await bodyText())))
        fs.rmSync(paths.gameFlag, { force: true })

        // 5. sem service worker: a ponte devolve 303 para #compartilhar=erro e a tela explica
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#compartilhar=erro` }); await sleep(1000)
        await shot('celular-compartilhar-sem-app')
        console.log('  sem service worker: aviso para abrir o app uma vez:', ok(/Abra o app Notch uma vez/.test(await bodyText())))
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
