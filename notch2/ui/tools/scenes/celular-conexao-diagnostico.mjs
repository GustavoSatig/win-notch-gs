// Cena do Celular › Ver como está a conexão (parte 2 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários, Tailscale
// falso que a cena troca entre "pelo relé" e "direta") com o selo do detalhe e a folha "Conexão": selo âmbar "Pelo relé (São Paulo) · N ms", selo verde "Direta · N ms",
// a lista de conferência (celular online, Tailscale, caminho e tempo, notch, API local, ver a tela), API local desligada em vermelho, sem internet no celular.
// Nada vai ao disco além da pasta temporária; IP, nome de aparelho e login nunca podem aparecer na resposta, na tela nem no ponte.log.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=130 node tools/preview.mjs <pasta> celular-conexao-diagnostico. Recebe os ajudantes de tools/preview.mjs.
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
  const PHONE_IP = '100.101.102.103'
  const PHONE_NAME = 'celular-falso'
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
  const seal = () => evaluate(`document.querySelector('button[aria-haspopup="dialog"]')?.innerText.trim() ?? null`)
  const sealClass = () => evaluate(`document.querySelector('button[aria-haspopup="dialog"]')?.className ?? ''`)
  const sheetText = () => evaluate(`document.querySelector('[role="dialog"]')?.innerText ?? ''`)

  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-diagnostico-'))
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
    const tail = { way: 'rele' } // rele | direto: como o celular falso chega ao PC no `tailscale status --json` falso
    const status = () => JSON.stringify({
      BackendState: 'Running',
      Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' },
      User: { 1: { LoginName: LOGIN } },
      Peer: { k1: { HostName: PHONE_NAME, OS: 'android', UserID: 1, TailscaleIPs: [PHONE_IP], Active: true, Online: true, CurAddr: tail.way === 'direto' ? '203.0.113.5:41641' : '', Relay: 'sao' } },
    })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status() : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, linkCacheMs: 100 })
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
    'celular-conexao-diagnostico': async () => {
      console.log('Celular: ver como está a conexão (PWA + ponte reais)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()

        // ---------- selo, pelo relé ----------
        console.log('selo no detalhe: pelo relé')
        const rele = await until(async () => /^Pelo relé \(São Paulo\) · \d+ ms$/.test((await seal()) ?? ''), 10000)
        console.log('  selo "Pelo relé (São Paulo) · N ms":', ok(rele))
        console.log('  selo âmbar:', ok((await sealClass()).includes('text-amber-200')))
        await phoneShot('diagnostico-selo-rele')

        // ---------- folha ----------
        await evaluate(`document.querySelector('button[aria-haspopup="dialog"]')?.click()`)
        const opened = await until(async () => (await sheetText()).includes('Conferência') || (await sheetText()).includes('Celular online'), 6000)
        console.log('folha "Conexão" com a lista de conferência')
        console.log('  abre ao tocar no selo:', ok(opened && (await sheetText()).startsWith('Conexão')))
        const text = await sheetText()
        console.log('  seis itens (celular, Tailscale, caminho, notch, API local, tela):', ok(['Celular online', 'Tailscale do celular', 'Caminho e tempo', 'Notch aberto', 'API local', 'Ver e controlar a tela'].every((t) => text.includes(t))))
        console.log('  caminho pelo relé com a dica do 4G:', ok(text.includes('Pelo relé (São Paulo)') && text.includes('Normal no 4G. No mesmo Wi-Fi costuma ficar direta.')))
        console.log('  notch e API local ok, tela disponível:', ok(text.includes('Aberto') && text.includes('Ligada') && text.includes('Disponível')))
        console.log('  itens: 4 ok, 1 atenção (relé):', ok((await evaluate(`[...document.querySelectorAll('[role="dialog"] li')].map((li) => li.dataset.status).join(',')`)) === 'ok,ok,warn,ok,ok,ok'))
        await phoneShot('diagnostico-folha-rele')

        // ---------- direta ----------
        env.tail.way = 'direto'
        await clickText('Conferir de novo')
        const direct = await until(async () => /Direta · \d+ ms/.test(await sheetText()), 8000)
        console.log('direta: depois de "Conferir de novo"')
        console.log('  caminho "Direta · N ms", sem dica de relé:', ok(direct && !(await sheetText()).includes('Normal no 4G')))
        console.log('  todos os itens ok:', ok((await evaluate(`[...document.querySelectorAll('[role="dialog"] li')].map((li) => li.dataset.status).join(',')`)) === 'ok,ok,ok,ok,ok,ok'))
        await phoneShot('diagnostico-folha-direta')
        await clickText('Fechar')
        console.log('  fecha pelo botão "Fechar":', ok(await until(async () => (await sheetText()) === '', 3000)))
        console.log('  selo verde "Direta · N ms":', ok((await until(async () => /^Direta · \d+ ms$/.test((await seal()) ?? ''), 4000)) && (await sealClass()).includes('text-emerald-300')))
        await phoneShot('diagnostico-selo-direta')

        // ---------- API local desligada ----------
        console.log('API local desligada (pasta api\\pedidos some)')
        fs.rmSync(env.paths.apiRequests, { recursive: true, force: true })
        await evaluate(`document.querySelector('button[aria-haspopup="dialog"]')?.click()`)
        const off = await until(async () => (await sheetText()).includes('Desligada'), 8000)
        console.log('  API local "Desligada" em vermelho, com o caminho no PC:', ok(off && (await sheetText()).includes('Ajustes › Sobre › API local') && (await evaluate(`[...document.querySelectorAll('[role="dialog"] li')].map((li) => li.dataset.status).join(',')`)) === 'ok,ok,ok,ok,bad,bad'))
        console.log('  "Ver e controlar a tela" indisponível:', ok((await sheetText()).includes('Indisponível')))
        await phoneShot('diagnostico-folha-api-desligada')
        fs.mkdirSync(env.paths.apiRequests, { recursive: true })

        // ---------- sem internet no celular ----------
        console.log('sem internet no celular')
        await network({ offline: true })
        await clickText('Conferir de novo')
        const noNet = await until(async () => (await sheetText()).includes('Sem internet'), 12000)
        console.log('  "Sem internet" com a dica de ligar o Wi-Fi, sem culpar o Tailscale:', ok(noNet && (await sheetText()).includes('Ligue o Wi-Fi ou os dados móveis do celular.') && !(await sheetText()).includes('Nenhum PC respondeu')))
        await phoneShot('diagnostico-folha-sem-internet')
        await network({})
        await clickText('Fechar')

        // ---------- nada vaza ----------
        console.log('IP, nome de aparelho e login')
        const screen = await bodyText()
        const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : ''
        console.log('  nenhum na tela:', ok(![PHONE_IP, PHONE_NAME, LOGIN, '203.0.113', 'maquina.falsa'].some((s) => screen.includes(s))))
        console.log('  ponte.log tem "link: caminho por …" e nenhum deles:', ok(/link: caminho por (heuristica|xff|nenhum)/.test(log) && ![PHONE_IP, PHONE_NAME, LOGIN, 'example.com', '203.0.113', 'maquina.falsa'].some((s) => log.includes(s))))
      } finally {
        await env.stop()
      }
    },
  }
}
