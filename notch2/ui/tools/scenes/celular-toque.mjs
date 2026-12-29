// Cena do Celular › Tocar no aviso abre o lugar certo (parte 2 de 7): a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso, dados temporários,
// Tailscale falso, sem push nenhum). Confere o destino do toque: o pedido no topo e destacado (por endereço `#pedido=` e pela mensagem do service worker com o detalhe
// já aberto), os três "já saiu" (respondido aqui, no PC, passou do prazo), o pedido que nunca existiu, e a folha da sessão que terminou (`#sessao=`) com a linha do Remote Control.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=306 node tools/preview.mjs <pasta> celular-toque.
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR em modo leve: a orquestradora roda na junção.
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
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-toque-'))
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
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, pushRetryDelaysMs: [] })
    await bridge.refreshTailscale()
    const writeRequest = (id, extra = {}) => fs.writeFileSync(path.join(paths.claudeRequests, id + '.json'), JSON.stringify({ id, sessao: 'sess-1', projeto: 'meu-proj', conversa: 'Arrumar o login', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Compilar a interface', alvo: 'npm run build', tipo: 'comando', criado: new Date().toISOString(), ...extra }))
    const dropRequest = (id) => fs.rmSync(path.join(paths.claudeRequests, id + '.json'), { force: true })
    return {
      base, paths, port, bridge, sessionKey, writeRequest, dropRequest,
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': LOGIN } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setFocusEmulationEnabled', { enabled: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
      },
      /** Abre a página do zero com o endereço do toque (a consulta de parâmetro força carregar de novo) */
      async open(hash) {
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/?t=${Date.now()}${hash}` })
        await sleep(1800)
      },
      /** O que o service worker faz com o app aberto: manda a mensagem do toque à página */
      async message(data) {
        await evaluate(`navigator.serviceWorker && navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: ${JSON.stringify(data)} }))`)
        await sleep(600)
      },
      async stop() {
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
    'celular-toque': async () => {
      console.log('Celular: tocar no aviso abre o lugar certo (PWA + ponte reais, sem push)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()

        // ---------- pedido aberto: no topo e destacado ----------
        console.log('toque num aviso de pedido (app fechado: endereço #pedido=<id>)')
        env.writeRequest('perm-1-abc')
        env.writeRequest('perm-2-abc', { ferramenta: 'Edit', alvo: 'C:\\x\\src\\app.ts', titulo: 'Editando arquivo', criado: new Date(Date.now() + 1000).toISOString() })
        await env.open('#pedido=perm-1-abc')
        console.log('  o cartão do pedido do aviso aparece:', ok(await until(async () => has('Compilar a interface'))))
        const top = await evaluate(`(() => { const s = document.querySelector('section[aria-label="Pedido do aviso"]'); const r = s && s.getBoundingClientRect(); return r ? Math.round(r.top) : -1 })()`)
        console.log('  fica no topo da página (acima do resto):', ok(top >= 0 && top < 260))
        console.log('  o outro pedido espera abaixo, sem repetir o do aviso:', ok((await evaluate(`document.body.innerText.split('npm run build').length - 1`)) === 1 && (await has('app.ts'))))
        await phoneShot('toque-pedido')

        // ---------- detalhe já aberto: o toque novo troca o foco ----------
        console.log('toque com o detalhe já aberto (mensagem do service worker)')
        await clickText('Ajustes')
        await sleep(400)
        await env.message({ t: 'pedido', r: 'perm-2-abc' })
        console.log('  volta à aba Agora com o outro pedido no topo:', ok((await until(async () => (await evaluate(`document.querySelector('section[aria-label="Pedido do aviso"]')?.innerText || ''`)).includes('app.ts'))) && !(await has('Avisos neste celular'))))
        await phoneShot('toque-detalhe-aberto')

        // ---------- já saiu ----------
        console.log('toque num aviso de pedido que já saiu')
        env.dropRequest('perm-2-abc')
        await sleep(500)
        await env.message({ t: 'pedido', r: 'perm-2-abc' })
        console.log('  respondido no PC: "Já foi respondido no PC.":', ok(await until(async () => has('Já foi respondido no PC.'))))
        await phoneShot('toque-ja-respondido-no-pc')
        await clickText('Fechar')
        console.log('  "Fechar" tira a frase:', ok(await until(async () => !(await has('Já foi respondido no PC.')))))
        await env.message({ t: 'pedido', r: 'perm-1-abc' })
        await until(async () => has('Permitir'))
        await clickText('Permitir')
        console.log('  respondido aqui: "Você já respondeu isso pelo celular.":', ok(await until(async () => has('Você já respondeu isso pelo celular.'))))
        env.dropRequest('perm-1-abc')
        env.writeRequest('perm-old', { criado: ago(10 * 60e3) })
        await sleep(400)
        env.dropRequest('perm-old')
        await sleep(400)
        await env.message({ t: 'pedido', r: 'perm-old' })
        console.log('  passou do prazo: "O Claude parou de esperar aqui…":', ok(await until(async () => has('O Claude parou de esperar aqui.'))))
        await env.message({ t: 'pedido', r: 'nunca-existiu' })
        console.log('  pedido que a ponte nunca viu: ainda diz algo claro:', ok(await until(async () => has('Já foi respondido no PC.'))))
        await phoneShot('toque-parou-de-esperar')

        // ---------- sessão que terminou ----------
        console.log('toque num aviso de "terminou"')
        const fim = Date.now() - 4 * 60e3
        fs.writeFileSync(path.join(env.paths.claude, 'sess-9.json'), JSON.stringify({ estado: 'pronto', projeto: 'meu-proj', titulo: 'Arrumar o login', resumo: 'Troquei o hash da senha e ajustei os testes.', fim: new Date(fim).toISOString() }))
        const s = env.sessionKey('sess-9', fim)
        await env.open(`#sessao=${s}`)
        console.log('  folha da sessão: projeto, título, "Terminou há 4 min" e o resumo:', ok(await until(async () => (await has('meu-proj · Arrumar o login')) && (await has('Terminou há 4 min')) && (await has('Troquei o hash da senha')))))
        console.log('  diz como continuar: app do Claude (Remote Control):', ok(await has('app do Claude (Remote Control)')))
        await phoneShot('toque-sessao')
        await env.message({ t: 'done', s: '0'.repeat(16) })
        console.log('  sessão que não existe mais: "Essa sessão não está mais no notch.":', ok(await until(async () => has('Essa sessão não está mais no notch.'))))
        await env.message({ t: 'done' })
        console.log('  aviso sem destino: abre a aba Agora com a lista de sessões:', ok(await until(async () => !(await has('Claude precisa de você')) && !(await has('Essa sessão não está mais no notch.')))))

        // ---------- log ----------
        const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : ''
        console.log('ponte.log sem id, projeto nem texto:', ok(!log.includes('perm-') && !log.includes('meu-proj') && !log.includes('Troquei') && !log.includes(s) && log.includes('aviso consultado')))
      } finally {
        await env.stop()
      }
    },
  }
}
