// Cena do Celular › Aviso some quando já foi respondido (parte 6 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários,
// Tailscale falso) com permissão, PushManager e service worker SUBSTITUÍDOS por um falso injetado antes da página e uma bandeja de avisos de mentira (`window.__tray`,
// montada a partir do sessionStorage `__traycfg`; o que foi fechado fica em `window.__closed`): nenhum push de verdade, nada fora da pasta temporária.
// O sw.js de verdade e o push "clear" são cobertos pelos testes (celular-some.test.mjs e avisos-some.test.js); aqui se confere o lado da página: com o app aberto, o aviso de um
// pedido que saiu (respondido no PC) é fechado a cada resumo, o de um pedido ainda aberto NÃO, o aviso novo demais NÃO, texto do PC e "terminou" ficam, e abrir a folha de uma
// sessão fecha o aviso dela.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=303 node tools/preview.mjs <pasta> celular-some.
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR em modo leve: a orquestradora roda na junção.
import { createRequire } from 'node:module'
import crypto from 'node:crypto'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

/**
 * Roda NA PÁGINA (vai como texto para `Page.addScriptToEvaluateOnNewDocument`): troca permissão, PushManager e service worker por um falso.
 * O estado fica no sessionStorage (`__pushstub`: sub, permission, level, asked, n, key) para sobreviver ao recarregar; a cena muda por lá.
 */
function pushStub(keys) {
  const KEY = '__pushstub'
  const cur = () => {
    let saved = {}
    try { saved = JSON.parse(sessionStorage.getItem(KEY)) || {} } catch { /* estado novo */ }
    return { sub: false, permission: 'granted', level: 2, asked: 0, n: 0, key: '', ...saved }
  }
  const put = (patch) => sessionStorage.setItem(KEY, JSON.stringify({ ...cur(), ...patch }))
  put({})
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const unb64 = (text) => {
    const pad = text.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out.buffer
  }
  Object.defineProperty(Notification, 'permission', { get: () => cur().permission, configurable: true })
  Notification.requestPermission = async () => {
    put({ asked: cur().asked + 1 })
    return cur().permission === 'granted' ? 'granted' : 'denied'
  }
  const make = () => {
    const s = cur()
    return {
      endpoint: 'https://fcm.googleapis.com/fcm/send/CENA' + s.n,
      options: { applicationServerKey: s.key ? unb64(s.key) : null },
      toJSON() { return { endpoint: this.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } },
      unsubscribe: async () => { put({ sub: false }); return true },
    }
  }
  const pushManager = {
    getSubscription: async () => (cur().sub ? make() : null),
    subscribe: async (opts) => { put({ sub: true, n: cur().n + 1, key: b64(opts.applicationServerKey) }); return make() },
  }
  const reg = {
    scope: location.origin + '/',
    pushManager,
    active: { postMessage(data, ports) { if (data && data.t === 'level') ports[0].postMessage({ level: cur().level }) } },
    update: async () => {},
    unregister: async () => true,
  }
  // bandeja de mentira: cada item de __traycfg vira { data, timestamp, close }; o que o app fecha vai para window.__closed (pelo nome)
  let cfg = []
  try { cfg = JSON.parse(sessionStorage.getItem('__traycfg')) || [] } catch { /* sem bandeja */ }
  window.__closed = []
  window.__tray = cfg.map((item) => ({ data: item.data, timestamp: Date.now() - item.age, close() { window.__closed.push(item.name) } }))
  reg.getNotifications = async () => window.__tray.filter((n) => !window.__closed.includes(n.__name || ''))
  window.__tray.forEach((n, i) => { n.__name = cfg[i].name })
  navigator.serviceWorker.getRegistration = async () => reg
  navigator.serviceWorker.getRegistrations = async () => [reg]
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg), configurable: true })
}

export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, clickText, sleep } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const LOGIN = 'dono@example.com'
  const bodyText = () => evaluate('document.body.innerText')
  const has = async (text) => (await bodyText()).includes(text)
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(120)
    }
    return false
  }
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const phoneShot = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const stubState = () => evaluate(`JSON.parse(sessionStorage.getItem('__pushstub') || '{}')`)
  const setStub = (patch) => evaluate(`sessionStorage.setItem('__pushstub', JSON.stringify({ ...JSON.parse(sessionStorage.getItem('__pushstub') || '{}'), ...${JSON.stringify(patch)} }))`)
  const wantPushSaved = () => evaluate(`JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].wantPush`)

  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const { sessionKey } = require('../../../phone/notice.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-some-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers]) fs.mkdirSync(dir, { recursive: true })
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
    // servidor de push falso: `fake.status` é o que o "Google" responde; `sent` guarda só o caminho do que chegou
    const fake = { status: 201 }
    const sent = []
    const pushTransport = async (url) => { sent.push(url.pathname); return { status: fake.status } }
    const skew = { v: 0 } // relógio da ponte adiantado para passar do "1 teste a cada 10 s"
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, pushTransport, pushRetryDelaysMs: [], now: () => Date.now() + skew.v })
    await bridge.refreshTailscale()
    const ecdh = crypto.createECDH('prime256v1')
    ecdh.generateKeys()
    const keys = { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') }
    let scriptId = null
    return {
      base, paths, port, bridge, fake, sent, skew, sessionKey,
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': LOGIN } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setFocusEmulationEnabled', { enabled: true })
        scriptId = (await call('Page.addScriptToEvaluateOnNewDocument', { source: `(${pushStub.toString()})(${JSON.stringify(keys)})` })).identifier
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
      },
      /** Abre o note (se a página recarregou na lista) e vai para a aba Ajustes */
      async openSettings() {
        if (!(await evaluate(`!!document.querySelector('nav[aria-label="Seções do note"]')`))) {
          await until(async () => evaluate(`!!document.querySelector('ul[aria-label="Notes"] li button')`), 8000)
          await evaluate(`document.querySelector('ul[aria-label="Notes"] li button')?.click()`)
          await sleep(700)
        }
        await evaluate(`[...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((b) => b.textContent.includes('Ajustes'))?.click()`)
        await sleep(500)
      },
      /** Abre o note da lista do painel (a aba Agora) */
      async openNote() {
        if (!(await evaluate("!!document.querySelector('nav[aria-label=\"Seções do note\"]')"))) {
          await until(async () => evaluate("!!document.querySelector('ul[aria-label=\"Notes\"] li button')"), 8000)
          await evaluate("document.querySelector('ul[aria-label=\"Notes\"] li button')?.click()")
          await sleep(700)
        }
      },
      async reload() {
        await call('Page.reload', {})
        await sleep(1800)
      },
      async stop() {
        if (scriptId) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId }).catch(() => {})
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setFocusEmulationEnabled', { enabled: false })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
      },
    }
  }

  const writeRequest = (env, id, extra = {}) => fs.writeFileSync(path.join(env.paths.claudeRequests, id + '.json'), JSON.stringify({ id, sessao: 'sess-1', projeto: 'meu-proj', conversa: 'Conversa', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Compilar a interface', alvo: 'npm run build', tipo: 'comando', criado: new Date().toISOString(), ...extra }))
  const closed = () => evaluate('window.__closed.slice()')
  const setTray = (items) => evaluate("sessionStorage.setItem('__traycfg', " + JSON.stringify(JSON.stringify(items)) + ")")

  return {
    'celular-some': async () => {
      console.log('Celular: o aviso da bandeja some quando o pedido já foi respondido (PWA + ponte reais, bandeja de mentira)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        fs.mkdirSync(env.paths.claudeRequests, { recursive: true })
        // bandeja: o aviso do pedido (já com 30 s), um aviso de pedido que já saiu mas é novo demais, texto do PC e um "terminou"
        const doneAt = Date.now() - 60000 // a chave e o arquivo da sessão usam o mesmo fim
        const key = env.sessionKey('sess-9', doneAt)
        await setTray([
          { name: 'pedido', age: 30000, data: { id: 'perm-1', r: 'perm-1' } },
          { name: 'novo', age: -600000, data: { id: 'perm-gone', r: 'perm-gone' } }, // hora no futuro: fica "novo demais" (menos de 5 s) durante a cena toda
          { name: 'texto', age: 30000, data: { kind: 'clip' } },
          { name: 'terminou', age: 30000, data: { kind: 'done', s: key } },
        ])
        writeRequest(env, 'perm-1')
        await env.reload()
        await env.openNote()
        console.log('pedido aberto: o aviso fica')
        console.log('  o app mostra o pedido (botão Permitir):', ok(await until(async () => has('Permitir'))))
        await sleep(1500)
        await phoneShot('some-pedido-aberto')
        console.log('  nada foi fechado:', ok((await closed()).length === 0))

        console.log('respondido no PC: a cada resumo o aviso do pedido que saiu é fechado')
        fs.rmSync(path.join(env.paths.claudeRequests, 'perm-1.json'))
        console.log('  o pedido some da tela:', ok(await until(async () => !(await has('Permitir')), 12000)))
        console.log('  o aviso do pedido foi fechado:', ok(await until(async () => (await closed()).includes('pedido'), 8000)))
        const after = await closed()
        console.log('  o aviso novo demais (menos de 5 s), o texto do PC e o "terminou" ficaram:', ok(!after.includes('novo') && !after.includes('texto') && !after.includes('terminou')))
        await phoneShot('some-respondido')

        console.log('folha da sessão: abrir fecha o aviso dela')
        fs.writeFileSync(path.join(env.paths.claude, 'sess-9.json'), JSON.stringify({ estado: 'pronto', projeto: 'meu-proj', titulo: 'Arrumar o login', resumo: 'Troquei o hash da senha.', fim: new Date(doneAt).toISOString() }))
        const target = 'http://127.0.0.1:' + env.port + '/#nota=' + (await evaluate("JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].id")) + '&sessao=' + key
        await call('Page.navigate', { url: 'about:blank' }); await sleep(300) // só o # mudando não recarrega a página
        await call('Page.navigate', { url: target }); await sleep(900)
        console.log('  a folha da sessão abriu:', ok(await until(async () => has('Arrumar o login'), 10000)))
        console.log('  o aviso de "terminou" dessa sessão foi fechado:', ok(await until(async () => (await closed()).includes('terminou'), 6000)))
        await phoneShot('some-sessao')

        const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : ''
        console.log('ponte.log sem login, id do pedido nem endereço de push:', ok(!log.includes(LOGIN) && !log.includes('perm-1') && !log.includes('CENA') && !log.includes('fcm.googleapis')))
      } finally {
        await env.stop()
      }
    },
  }
}
