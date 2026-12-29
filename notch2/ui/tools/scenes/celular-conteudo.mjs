// Cena do Celular › Aviso que diz o que é (parte 3 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários, Tailscale falso)
// com permissão, PushManager e service worker SUBSTITUÍDOS por um falso injetado antes da página (o Edge sem cabeça não fala com o servidor de push do Google) e uma
// bandeja de avisos de mentira (`window.__tray`): nenhum push de verdade, nada fora da pasta temporária. O sw.js de verdade é coberto pelos testes (celular-conteudo.test.mjs);
// aqui se confere o lado da página: o interruptor "Mostrar o conteúdo nos avisos" (guardado no painel e no registro do service worker, sobrevive a recarregar), a faixa do
// aviso com o app aberto (aparece com o texto, some em 6 s, tocar leva ao pedido ou à sessão, o aviso silencioso da bandeja fecha) e que o texto não vai parar no aparelho nem no log.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=307 node tools/preview.mjs <pasta> celular-conteudo.
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR em modo leve: a orquestradora roda na junção.
import { createRequire } from 'node:module'
import crypto from 'node:crypto'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

/**
 * Roda NA PÁGINA (vai como texto para `Page.addScriptToEvaluateOnNewDocument`): troca permissão, PushManager e service worker por um falso.
 * Também finge a bandeja de avisos (`window.__tray`, de { data, close() }) e `getRegistrations`. O estado fica no sessionStorage (`__pushstub`: sub, permission, level, asked, n, key) para sobreviver ao recarregar; a cena muda por lá.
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
  reg.getNotifications = async () => window.__tray || []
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
    const ago = (ms) => new Date(Date.now() - ms).toISOString()
  const panelNote = () => evaluate(`JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0]`)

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
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-conteudo-'))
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
      base, paths, port, bridge, fake, sent, sessionKey,
      writeRequest: (id, extra = {}) => fs.writeFileSync(path.join(paths.claudeRequests, id + '.json'), JSON.stringify({ id, sessao: 'sess-1', projeto: 'meu-proj', conversa: 'Arrumar o login', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Compilar a interface', alvo: 'npm run build', tipo: 'comando', criado: new Date().toISOString(), ...extra })),
      /** O que o service worker faz com o app aberto: manda a mensagem da faixa (ou do toque) à página */
      async message(data) {
        await evaluate(`navigator.serviceWorker && navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: ${JSON.stringify(data)} }))`)
        await sleep(500)
      },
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
      /** Abre a lista do painel e entra no note (a página recarregou) */
      async openNote() {
        await until(async () => evaluate(`!!document.querySelector('ul[aria-label="Notes"] li button') || !!document.querySelector('nav[aria-label="Seções do note"]')`), 8000)
        if (!(await evaluate(`!!document.querySelector('nav[aria-label="Seções do note"]')`))) {
          await evaluate(`document.querySelector('ul[aria-label="Notes"] li button')?.click()`)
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

  return {
    'celular-conteudo': async () => {
      console.log('Celular: aviso que diz o que é (PWA + ponte reais, service worker e push falsos)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        await env.openNote()
        await evaluate(`[...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((b) => b.textContent.includes('Ajustes'))?.click()`)
        await sleep(500)

        // ---------- interruptor ----------
        console.log('Ajustes › Avisos: "Mostrar o conteúdo nos avisos"')
        const switchState = () => evaluate(`document.querySelector('[data-notice-text]')?.getAttribute('aria-checked') ?? 'sem'`)
        console.log('  o interruptor aparece (com os avisos desligados também) e começa ligado:', ok((await until(async () => has('Mostrar o conteúdo nos avisos'))) && (await switchState()) === 'true'))
        console.log('  a nota diz que com a tela bloqueada quem decide é o Android:', ok(await has('Com a tela bloqueada, quem decide se o texto aparece é o Android.')))
        await phoneShot('conteudo-ajuste-ligado')
        await evaluate(`document.querySelector('[data-notice-text]').click()`)
        await sleep(500)
        console.log('  desligou: o painel guardou noticeText = false:', ok((await switchState()) === 'false' && (await panelNote()).noticeText === false))
        const swRecord = () => evaluate(`new Promise((resolve) => { const open = indexedDB.open('notch-phone', 1); open.onsuccess = () => { const all = open.result.transaction('notes', 'readonly').objectStore('notes').getAll(); all.onsuccess = () => { open.result.close(); resolve(all.result[0] || null) } } })`)
        console.log('  o registro que o service worker lê também diz noticeText = false (sem o token na tela):', ok((await swRecord())?.noticeText === false))
        await phoneShot('conteudo-ajuste-desligado')
        await env.reload()
        await env.openNote()
        await evaluate(`[...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((b) => b.textContent.includes('Ajustes'))?.click()`)
        await sleep(600)
        console.log('  depois de recarregar continua desligado:', ok((await until(async () => has('Mostrar o conteúdo nos avisos'))) && (await switchState()) === 'false'))
        await evaluate(`document.querySelector('[data-notice-text]').click()`)
        await sleep(500)
        console.log('  religou: noticeText = true:', ok((await switchState()) === 'true' && (await panelNote()).noticeText === true && (await swRecord())?.noticeText === true))

        // ---------- faixa do aviso com o app aberto ----------
        console.log('app aberto: a faixa do aviso')
        env.writeRequest('perm-1-abc')
        await evaluate(`window.__tray = [{ data: { id: 'perm-1-abc', r: 'perm-1-abc' }, close() { window.__closed = (window.__closed || 0) + 1 } }, { data: { kind: 'done', s: '${'1'.repeat(16)}' }, close() { window.__closedOther = (window.__closedOther || 0) + 1 } }]; window.__closed = 0; window.__closedOther = 0`)
        await env.message({ t: 'notice', kind: 'request', r: 'perm-1-abc', title: 'Rodar comando', line: 'Compilar a interface: npm run build' })
        const banner = () => evaluate(`document.querySelector('[data-notice-banner]')?.innerText || ''`)
        console.log('  a faixa aparece com o nome do note, o que é e a linha:', ok((await until(async () => (await banner()).includes('Rodar comando'))) && (await banner()).includes('Compilar a interface: npm run build') && (await banner()).includes('Avell') || (await banner()).includes('·')))
        await phoneShot('conteudo-faixa-pedido')
        await sleep(2400)
        console.log('  2 s depois o aviso silencioso do pedido saiu da bandeja (o de outra sessão ficou):', ok((await evaluate('window.__closed')) === 1 && (await evaluate('window.__closedOther')) === 0))
        console.log('  a faixa continua na tela até os 6 s:', ok((await banner()) !== ''))
        await sleep(4400)
        console.log('  passados os 6 s ela some sozinha:', ok((await banner()) === ''))

        console.log('  tocar na faixa leva ao pedido, no topo e destacado:')
        await env.message({ t: 'notice', kind: 'request', r: 'perm-1-abc', title: 'Rodar comando', line: 'Compilar a interface: npm run build' })
        await until(async () => (await banner()) !== '')
        await evaluate(`document.querySelector('[data-notice-banner]').click()`)
        console.log('    o cartão do pedido aparece e a faixa some:', ok((await until(async () => evaluate(`!!document.querySelector('section[aria-label="Pedido do aviso"]')`))) && (await has('Compilar a interface')) && (await banner()) === ''))
        await phoneShot('conteudo-faixa-toque-pedido')

        console.log('  aviso de "terminou": a faixa leva à folha da sessão')
        const fim = Date.now() - 3 * 60e3
        fs.writeFileSync(path.join(env.paths.claude, 'sess-9.json'), JSON.stringify({ estado: 'pronto', projeto: 'meu-proj', titulo: 'Arrumar o login', resumo: 'Troquei o hash da senha e ajustei os testes.', fim: new Date(fim).toISOString() }))
        const s = env.sessionKey('sess-9', fim)
        await env.message({ t: 'notice', kind: 'session', s, title: 'Claude terminou', line: 'Arrumar o login\nTroquei o hash da senha e ajustei os testes.' })
        console.log('    a faixa mostra o título e o resumo em duas linhas:', ok((await until(async () => (await banner()).includes('Claude terminou'))) && (await banner()).includes('Troquei o hash da senha')))
        await phoneShot('conteudo-faixa-terminou')
        await evaluate(`document.querySelector('[data-notice-banner]').click()`)
        console.log('    tocar abre a folha da sessão (título, "Terminou há 3 min" e o resumo):', ok(await until(async () => (await has('Arrumar o login')) && (await has('Terminou há 3 min')) && (await has('Troquei o hash da senha')))))

        console.log('  mensagem estranha: nada na tela')
        for (const bad of [{ t: 'notice', kind: 'request', title: '' }, { t: 'notice', kind: 'outro', title: 'x' }, { t: 'notice', note: 'zzzzzzzz', kind: 'request', title: 'Outro note' }, 'texto']) await env.message(bad)
        console.log('    nenhuma faixa apareceu (nem de note que não está no painel):', ok((await banner()) === ''))

        // ---------- o texto não vai parar no aparelho nem no log ----------
        const stored = await evaluate(`(async () => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + JSON.stringify(await new Promise((resolve) => { const open = indexedDB.open('notch-phone', 1); open.onsuccess = () => { const all = open.result.transaction('notes', 'readonly').objectStore('notes').getAll(); all.onsuccess = () => { open.result.close(); resolve(all.result) } } })))()`)
        console.log('texto do aviso fora do localStorage, do sessionStorage e do IndexedDB:', ok(!stored.includes('npm run build') && !stored.includes('Troquei o hash') && !stored.includes('Rodar comando')))
        const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : ''
        console.log('ponte.log sem id, projeto nem texto:', ok(!log.includes('perm-1') && !log.includes('meu-proj') && !log.includes('Troquei') && !log.includes('npm run build')))
      } finally {
        await env.stop()
      }
    },
  }
}
