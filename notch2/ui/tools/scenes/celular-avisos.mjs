// Cena do Celular › Avisos que não se perdem (parte 1 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários,
// Tailscale falso) com o PushManager e o service worker SUBSTITUÍDOS por um falso injetado antes da página (o Edge sem cabeça não fala com o servidor de push do
// Google) e um servidor de push falso na ponte (`pushTransport`): nenhum push de verdade, nada fora da pasta temporária.
// Confere no Ajustes › Avisos neste celular: ligar (nível do service worker na inscrição, wantPush guardado) · Mandar um aviso de teste (enviado, 1 a cada 10 s,
// o Google encerrou = liga de novo, app antigo = nível 1) · Desligar não é desfeito ao abrir · sem permissão não pede · o log nunca leva endereço, token nem id.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=303 node tools/preview.mjs <pasta> celular-avisos.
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
  navigator.serviceWorker.getRegistration = async () => reg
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
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-avisos-'))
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
      base, paths, port, bridge, fake, sent, skew,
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
    'celular-avisos': async () => {
      console.log('Celular: avisos que não se perdem (PWA + ponte reais, PushManager e servidor de push falsos)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        await env.openSettings()

        // ---------- ligar ----------
        console.log('cartão: avisos desligados, depois ligados')
        console.log('  mostra "Ativar avisos" e nada de teste:', ok((await until(async () => has('Ativar avisos'))) && !(await has('Mandar um aviso de teste'))))
        await phoneShot('avisos-desligado')
        await clickText('Ativar avisos')
        console.log('  ligou: "Avisos ligados neste celular" e o botão de teste:', ok((await until(async () => has('Avisos ligados neste celular'))) && (await has('Mandar um aviso de teste'))))
        const subs = env.bridge.pushStore.list()
        console.log('  a ponte guardou a inscrição com o nível 2 do service worker:', ok(subs.length === 1 && subs[0].v === 2))
        console.log('  o painel guardou wantPush = true:', ok((await wantPushSaved()) === true))
        console.log('  ainda sem entrega: "Nenhum aviso entregue ainda.":', ok(await until(async () => has('Nenhum aviso entregue ainda.'))))
        await phoneShot('avisos-ligado')

        // ---------- aviso de teste ----------
        console.log('teste: enviado, de novo logo em seguida, e o Google encerrando')
        await clickText('Mandar um aviso de teste')
        console.log('  "Mandei. Deve chegar em alguns segundos.":', ok(await until(async () => has('Mandei. Deve chegar em alguns segundos.'))))
        console.log('  o servidor de push falso recebeu um envio:', ok(env.sent.length === 1))
        console.log('  a última entrega aparece: "há instantes":', ok(await until(async () => has('Última entrega há instantes.'))))
        await phoneShot('avisos-teste-enviado')
        await clickText('Mandar um aviso de teste')
        console.log('  de novo em seguida: "Espere uns segundos…" e nada novo no servidor de push:', ok((await until(async () => has('Espere uns segundos para testar de novo.'))) && env.sent.length === 1))
        env.skew.v += 11000
        env.fake.status = 410
        await clickText('Mandar um aviso de teste')
        console.log('  o Google encerrou: liga de novo e avisa:', ok(await until(async () => has('Liguei os avisos de novo. Toque em testar outra vez.'), 12000)))
        const relinked = env.bridge.pushStore.list()
        console.log('  a ponte tem a inscrição nova (a perdida saiu):', ok(relinked.length === 1 && (await stubState()).n >= 2 && relinked[0].endpoint.includes('CENA' + (await stubState()).n)))
        await phoneShot('avisos-reinscrito')
        env.fake.status = 201

        // ---------- Desligar não é desfeito ao abrir ----------
        console.log('desligar: ao abrir o app de novo, continua desligado')
        await clickText('Desligar avisos')
        console.log('  desligou: volta "Ativar avisos" e a ponte ficou sem inscrição:', ok((await until(async () => has('Ativar avisos'))) && env.bridge.pushStore.list().length === 0))
        console.log('  o painel guardou wantPush = false:', ok((await wantPushSaved()) === false))
        await env.reload()
        await sleep(2500) // a sincronização ao abrir roda 1,2 s depois
        await env.openSettings()
        console.log('  depois de abrir de novo: nada foi religado:', ok((await has('Ativar avisos')) && env.bridge.pushStore.list().length === 0 && (await stubState()).sub === false))

        // ---------- sem permissão: nunca pede ----------
        console.log('sem permissão: a sincronização ao abrir não pede nada')
        await evaluate(`(() => { const p = JSON.parse(localStorage.getItem('notch.panel.v1')); p.notes[0].wantPush = true; localStorage.setItem('notch.panel.v1', JSON.stringify(p)) })()`)
        await setStub({ permission: 'default', asked: 0 })
        await env.reload()
        await sleep(2500)
        const stub = await stubState()
        console.log('  quer avisos mas a permissão não está concedida: não pediu, não inscreveu:', ok(stub.asked === 0 && stub.sub === false && env.bridge.pushStore.list().length === 0))

        // ---------- app antigo (service worker de nível 1) ----------
        console.log('app antigo: o teste manda "Feche e abra o app uma vez"')
        await setStub({ permission: 'granted', level: 1 })
        await env.reload()
        await sleep(2500) // com wantPush e permissão, a sincronização recria a inscrição (nível 1)
        await env.openSettings()
        console.log('  a inscrição voltou sozinha (quer avisos e a permissão já está dada), com nível 1:', ok((await until(async () => env.bridge.pushStore.list().length === 1, 6000)) && env.bridge.pushStore.list()[0].v === 1))
        await env.openSettings()
        await clickText('Mandar um aviso de teste')
        console.log('  "Feche e abra o app uma vez para testar.":', ok(await until(async () => has('Feche e abra o app uma vez para testar.'))))
        await phoneShot('avisos-app-antigo')

        // ---------- nada sensível no log ----------
        const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : ''
        console.log('ponte.log sem login, endereço de push nem token:', ok(!log.includes(LOGIN) && !log.includes('CENA') && !log.includes('fcm.googleapis') && !log.includes('example.com')))
        console.log('  registra o evento do teste e a inscrição encerrada:', ok(log.includes('aviso de teste enviado') && log.includes('inscrição encerrada pelo servidor (410)')))
      } finally {
        await env.stop()
      }
    },
  }
}
