// Cena do Celular › Conexão que não cai à toa (parte 1 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários,
// Tailscale falso que o teste liga e desliga) nos estados de conexão: ok · reconectando (detalhe e card, o que já estava na tela fica esmaecido) · notch reiniciando
// (503 "iniciando": o Tailscale lê "parado" por um instante) · conexão lenta (latência de 1,8 s emulada) · fora de alcance com a faixa "o Tailscale deste celular
// pode estar desligado" e o botão do Android. Nada vai ao disco além da pasta temporária; o login do dono nunca pode aparecer no ponte.log.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=128 node tools/preview.mjs <pasta> celular-conexao-estados.
// Recebe os ajudantes de tools/preview.mjs.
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
  const network = (over) => call('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, ...over })

  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-conexao-'))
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
    const tail = { status: 'ok' } // ok | parado: o que o `tailscale status --json` falso responde agora
    const running = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: LOGIN } } })
    const stopped = JSON.stringify({ BackendState: 'Stopped' })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? (tail.status === 'ok' ? running : stopped) : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
    await bridge.refreshTailscale()
    return {
      base, paths, port, bridge, tail,
      async connect() {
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
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
      },
      async stop() {
        await network({})
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setUserAgentOverride', { userAgent: '' })
        await call('Emulation.setFocusEmulationEnabled', { enabled: false })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
      },
    }
  }

  return {
    'celular-conexao-estados': async () => {
      console.log('Celular: conexão que não cai à toa (PWA + ponte reais)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()

        // ---------- detalhe do note ----------
        console.log('detalhe: conectado, sem faixa nenhuma')
        console.log('  mostra o PC e nenhum aviso de conexão:', ok((await has('CPU')) && !(await has('Reconectando')) && !(await has('Conexão lenta'))))
        await phoneShot('conexao-detalhe-ok')
        await network({ offline: true })
        const detailRetry = await until(async () => has('Reconectando…'), 9000)
        console.log('  sem rede: faixa "Reconectando…" (1ª falha) sem apagar o PC:', ok(detailRetry && (await has('CPU'))))
        console.log('  não diz "Conta do Tailscale diferente":', ok(!(await has('Conta do Tailscale diferente')) && !(await has('não é a dona'))))
        await phoneShot('conexao-detalhe-reconectando')
        await network({})
        console.log('  a rede volta: some o aviso sozinho:', ok(await until(async () => !(await has('Reconectando…')), 8000)))

        // ---------- painel ----------
        await evaluate(`document.querySelector('[aria-label="Voltar ao painel"]')?.click()`); await sleep(600)
        console.log('painel: card do note')
        console.log('  card com o notch aberto:', ok(await until(async () => has('Notch aberto') || (await bodyText()).toLowerCase().includes('notch aberto'), 6000)))
        await phoneShot('conexao-card-ok')

        await network({ offline: true })
        const cardRetry = await until(async () => has('Reconectando…'), 9000)
        console.log('  sem rede: "Reconectando…" com o que já se via esmaecido:', ok(cardRetry && (await evaluate(`!!document.querySelector('ul[aria-label="Notes"] .opacity-50')`))))
        console.log('  sem internet no celular: faixa própria, sem culpar o Tailscale:', ok((await has('Sem internet no celular')) && !(await has('Nenhum PC responde'))))
        await phoneShot('conexao-card-reconectando')
        console.log('  depois de 12 s ou 3 falhas: Fora de alcance:', ok(await until(async () => has('Fora de alcance'), 16000)))
        await network({})
        console.log('  a internet volta e o card tenta na hora:', ok(await until(async () => (await bodyText()).toLowerCase().includes('notch aberto'), 6000)))

        // notch reiniciando: a ponte ainda não sabe quem é o dono
        env.tail.status = 'parado'
        await env.bridge.refreshTailscale()
        const starting = await until(async () => has('O PC está ligado, mas o notch está fechado ou reiniciando'), 14000)
        console.log('  ponte iniciando (503): "O PC está ligado, mas o notch está fechado ou reiniciando":', ok(starting))
        console.log('  nem "Conta do Tailscale diferente" nem "Fora de alcance":', ok(!(await has('Conta do Tailscale diferente')) && !(await has('Fora de alcance'))))
        await phoneShot('conexao-card-reiniciando')
        env.tail.status = 'ok'
        await env.bridge.refreshTailscale()
        console.log('  a ponte volta: o card volta ao normal:', ok(await until(async () => (await bodyText()).toLowerCase().includes('notch aberto'), 10000)))

        // conexão lenta: 1,8 s de latência em cada consulta; a página recarrega para zerar as medidas
        await network({ latency: 1800 })
        await call('Page.reload', {}); await sleep(1500)
        const slow = await until(async () => has('Conexão lenta'), 40000)
        console.log('  latência de 1,8 s: "Conexão lenta" no card:', ok(slow))
        await phoneShot('conexao-card-lenta')
        await network({})

        // fora de alcance de verdade: a ponte fecha; com internet no celular o aviso aponta para o Tailscale dele
        await call('Page.reload', {}); await sleep(1500)
        await until(async () => (await bodyText()).toLowerCase().includes('notch aberto'), 10000)
        env.bridge.stop()
        const banner = await until(async () => has('Nenhum PC responde. O Tailscale deste celular pode estar desligado.'), 30000)
        console.log('  nenhum PC responde, com internet: faixa do Tailscale do celular:', ok(banner))
        console.log('  botão "Abrir o Tailscale" (Android) com o endereço do app:', ok(await evaluate(`document.querySelector('a[href="intent://#Intent;package=com.tailscale.ipn;end"]')?.textContent.trim() === 'Abrir o Tailscale'`)))
        console.log('  o card segue com "Fora de alcance" e o último que se viu:', ok((await has('Fora de alcance')) && (await has('visto'))))
        await phoneShot('conexao-faixa-tailscale')

        // o login do dono nunca vai ao log
        const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : ''
        console.log('  ponte.log sem o login do dono:', ok(!log.includes(LOGIN) && !log.includes('example.com')))
      } finally {
        await env.stop()
      }
    },
  }
}
