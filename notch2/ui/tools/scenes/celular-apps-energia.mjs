// Cenas do Celular (parte 5): apps e energia pelo celular. PREVIEW_SLOT=71 (qualquer slot livre serve).
//   celular-apps                  PWA (ponte real em 127.0.0.1 + host falso): abrir (fixados, busca sem acento), abertos, fechar com confirmação, fechar de vez
//   celular-energia-confirmacao   PWA: Desligar com as 3 confirmações (botão travado no começo), cancelar no meio e pedido enviado com confirm
//   celular-energia-pendente      PWA: banner "Desligando em N s" com Cancelar enquanto o PC conta (pendingPower) e Cancelar manda pc.cancel
//   notch-energia-remota          notch: cartão "Desligando em N s · pedido pelo celular" com Cancelar, nos dois modos e por cima do painel aberto
// Dados inventados (maquina.falsa.ts.net, dono@example.com). Precisa do build da PWA (ui\dist\phone) nas três primeiras. Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, sleep, load, SETTINGS, SESSIONS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

  const ID = { notas: 'aaaaaaaaaaaa', calc: 'bbbbbbbbbbbb', config: 'cccccccccccc', som: 'dddddddddddd', chrome: 'eeeeeeeeeeee' }
  const APPS = {
    fixados: [ID.notas, ID.calc],
    apps: [{ id: ID.notas, nome: 'Bloco de Notas' }, { id: ID.calc, nome: 'Calculadora' }, { id: ID.config, nome: 'Configurações' }, { id: ID.som, nome: 'Painel de Configuração do Som' }, { id: ID.chrome, nome: 'Navegador' }],
  }

  /** Ponte de verdade + host falso (apps, abertos, energia). Devolve o que o host recebeu e o que ele deve responder */
  async function bootBridge() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) return null
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-apps-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers, paths.usage]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const received = []
    const pc = { cpu: 17, ram: 52, bateria: { pct: 81, tomada: true, carregando: true }, volume: 35, mudo: false, microfoneMudo: false, energia: null, avell: null, jogoOcupado: false, energiaPendente: null }
    // abertos: o Bloco de Notas com "Salvar?" aberto no PC (fecha e não fecha), a Calculadora normal
    const running = [{ id: ID.notas, nome: 'Bloco de Notas', janelas: 1, fechando: false, forcar: false, onde: 'janela', processos: 1, ramMb: 12, estado: null, soFechar: false }, { id: ID.calc, nome: 'Calculadora', janelas: 1, fechando: false, forcar: false, onde: 'janela', processos: 1, ramMb: 30, estado: null, soFechar: false }]
    let pendingTimer = null
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          if (!['state.get', 'apps.list', 'running.list'].includes(req.acao)) received.push(req)
          let answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = pc
          else if (req.acao === 'apps.list') answer.resultado = APPS
          else if (req.acao === 'running.list') answer.resultado = { apps: running, protegidos: 0 }
          else if (req.acao === 'running.close') { const r = running.find((x) => x.id === req.valor); if (r) { r.fechando = true; r.estado = 'fechando'; setTimeout(() => { r.forcar = true; r.estado = 'continua' }, 5000) } }
          else if (req.acao === 'running.kill') { const i = running.findIndex((x) => x.id === req.valor); if (i >= 0) running.splice(i, 1) }
          else if (/^pc\.(sleep|restart|shutdown|signout)$/.test(req.acao)) {
            pc.energiaPendente = { acao: req.acao.slice(3), ate: new Date(Date.now() + 15000).toISOString() }
            clearTimeout(pendingTimer)
            pendingTimer = setTimeout(() => { pc.energiaPendente = null }, 15000)
          } else if (req.acao === 'pc.cancel') { pc.energiaPendente = null; clearTimeout(pendingTimer) }
          const id = name.slice(0, -5)
          fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ...answer }))
          fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
        }
      } catch { /* a próxima volta tenta de novo */ }
    }, 30)
    const port = await freePort()
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
    await bridge.refreshTailscale()
    await call('Network.enable')
    await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
    const code = newCode()
    fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
    await sleep(400)
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
    return {
      received,
      pc,
      stop: async () => {
        clearInterval(beat); clearInterval(hostTimer); clearTimeout(pendingTimer)
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      },
    }
  }

  const pageText = () => evaluate('document.body.innerText')
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { if (await fn()) return true; await sleep(120) }
    return false
  }
  const fullShot = async (name) => {
    const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(250)
    await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')))
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(150)
  }
  // Toca o botão como o dedo (rola até ele, não clica em botão desligado). `exact`: texto inteiro do botão
  const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(250) }
  // O app tem abas embaixo: o botão pode estar em outra aba. Procura na aba aberta e depois nas outras
  const showButton = async (find) => { for (const t of [null, 'Agora', 'Controle', 'Apps', 'Tela', 'Energia']) { if (t) await goTab(t); if (await evaluate(`!!${find}`)) return true } return false }
  const tap = async (label) => {
    const find = `(() => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)} && e.getBoundingClientRect().width))()`
    await showButton(find)
    let state = null
    await until(async () => {
      state = await evaluate(`(() => { const b = ${find}; if (!b) return null; b.scrollIntoView({ block: 'center' }); return b.disabled ? 'desligado' : 'ligado' })()`)
      return state === 'ligado' || state === null
    }, 3000)
    if (state !== 'ligado') { console.log('  botão', state ?? 'não achado', ':', label); return false }
    await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  const disabled = async (label) => { await showButton(`[...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`); return evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); return b ? b.disabled : null })()`) }
  const setSearch = (v) => evaluate(`(() => { const el = document.querySelector('input[type=search]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  async function pair() {
    const b = await bootBridge()
    if (!b) { console.log('  dist/phone não existe: rode npm run build'); return null }
    await click(195, 400) // fora de qualquer botão: só garante o foco da página
    const connect = await evaluate(`[...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Conectar') ? 1 : 0`)
    if (connect) await tap('Conectar')
    await until(async () => /Notch (aberto|fechado)/.test(await pageText()) && /CPU/.test(await pageText()), 10000)
    return b
  }

  return {
    'celular-apps': async () => {
      console.log('PWA do celular: apps (abrir, abertos, fechar e forçar)')
      const b = await pair()
      if (!b) return
      try {
        await goTab('Apps')
        await until(async () => /Bloco de Notas/.test(await pageText()), 6000)
        const t1 = await pageText()
        console.log('  fixados na tela (Bloco de Notas, Calculadora) e lista com 5 apps:', ok(/Bloco de Notas/.test(t1) && /Calculadora/.test(t1) && /Navegador/.test(t1)))
        await fullShot('celular-apps-abrir')
        await setSearch('configura'); await sleep(250)
        const t2 = await pageText()
        console.log('  busca sem acento: "configura" acha Configurações e o painel de som:', ok(/Configurações/.test(t2) && /Configuração do Som/.test(t2) && !/Navegador/.test(t2)))
        await setSearch('')
        await tap('Calculadora'); await sleep(900)
        console.log('  tocar em Calculadora manda apps.launch só com o id:', ok(b.received.some((r) => r.acao === 'apps.launch' && r.valor === ID.calc && r.origem === 'celular')))
        await tap('Abertos'); await until(async () => /Bloco de Notas/.test(await pageText()) && /1 janela/.test(await pageText()), 6000)
        await fullShot('celular-apps-abertos')
        // fechar: confirmação com o aviso do "Salvar?" e o botão travado no começo
        const row = `[...document.querySelectorAll('li')].find((l) => /Bloco de Notas/.test(l.textContent))?.querySelector('button')`
        await evaluate(`(${row})?.scrollIntoView({ block: 'center' })`); await sleep(200)
        const at = await evaluate(`(() => { const r = (${row}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        await click(at[0], at[1]); await sleep(150)
        console.log('  Fechar pede confirmação ("o app pergunta no PC"), botão travado no começo:', ok(/o app pergunta no PC/.test(await pageText()) && (await disabled('Fechar')) === true))
        await fullShot('celular-apps-fechar-confirmar')
        await sleep(500)
        await tap('Fechar'); await sleep(900)
        console.log('  Fechar manda running.close com o id e sem nome:', ok(b.received.some((r) => r.acao === 'running.close' && r.valor === ID.notas && !JSON.stringify(r).includes('Bloco'))))
        await until(async () => /Fechando/.test(await pageText()), 8000)
        await fullShot('celular-apps-fechando')
        // 5 s depois o "Fechar de vez" aparece (o host falso libera a flag `forcar`)
        const forceShown = await until(async () => /Fechar de vez/.test(await pageText()), 14000)
        console.log('  depois de 5 s aparece "Fechar de vez":', ok(forceShown))
        if (forceShown) {
          await tap('Fechar de vez'); await sleep(150)
          console.log('  Fechar de vez pede outra confirmação ("se perde"):', ok(/se perde/.test(await pageText())))
          await fullShot('celular-apps-forcar-confirmar')
          await sleep(900)
          await tap('Fechar de vez'); await sleep(900)
          const kill = b.received.find((r) => r.acao === 'running.kill')
          console.log('  fechar de vez manda running.kill com o id (a ponte exigiu confirm):', ok(kill && kill.valor === ID.notas))
        }
        const allowed = new Set(['apps.launch', 'running.close', 'running.kill', 'running.icon']) // running.icon: a tela Abertos pede o ícone de cada app
        console.log('  nada fora da lista foi pedido ao host:', ok(b.received.every((r) => r.formato === 1 && r.origem === 'celular' && allowed.has(r.acao))))
      } finally {
        await b.stop()
      }
    },

    'celular-energia-confirmacao': async () => {
      console.log('PWA do celular: energia com 3 confirmações')
      const b = await pair()
      if (!b) return
      try {
        await goTab('Energia')
        await until(async () => /Desligar/.test(await pageText()), 10000)
        await fullShot('celular-energia-botoes')
        console.log('  nota "só no PC" sob os botões:', ok(/Para ligar ou acordar de novo, só no PC/.test(await pageText())))
        await tap('Desligar'); await sleep(150)
        let t = await pageText()
        console.log('  1/3 "Desligar o PC?" com Continuar travado no começo:', ok(/Confirmação 1 de 3/.test(t) && /Desligar o PC\?/.test(t) && (await disabled('Continuar')) === true))
        await fullShot('celular-energia-1')
        await sleep(800)
        console.log('  1/3: depois de 700 ms o botão destrava:', ok((await disabled('Continuar')) === false))
        await tap('Continuar'); await sleep(200)
        t = await pageText()
        console.log('  2/3 "Tem certeza?" e a frase dos 15 s:', ok(/Confirmação 2 de 3/.test(t) && /Tem certeza\?/.test(t) && /aviso de 15 s com Cancelar/.test(t) && (await disabled('Tenho certeza')) === true))
        await fullShot('celular-energia-2')
        await tap('Cancelar'); await sleep(200)
        console.log('  Cancelar no meio volta aos botões e nada vai ao PC:', ok(/Para ligar ou acordar/.test(await pageText()) && !b.received.some((r) => r.acao.startsWith('pc.'))))
        await tap('Reiniciar'); await sleep(900); await tap('Continuar'); await sleep(900); await tap('Tenho certeza'); await sleep(200)
        t = await pageText()
        console.log('  3/3 "Última confirmação" com o nome do PC:', ok(/Confirmação 3 de 3/.test(t) && /Última confirmação/.test(t) && /Reiniciar .+ agora\?/.test(t)))
        await fullShot('celular-energia-3')
        await sleep(800)
        await tap('Reiniciar'); await sleep(900)
        const req = b.received.find((r) => r.acao === 'pc.restart')
        console.log('  confirmado: o host recebe pc.restart sem valor, origem celular:', ok(req && req.valor === null && req.origem === 'celular'))
        console.log('  frase depois do pedido (contagem de 15 s no PC):', ok(/no PC aparece a contagem de 15 s/.test(await pageText())))
        await tap('Cancelar'); await sleep(900)
      } finally {
        await b.stop()
      }
    },

    'celular-energia-pendente': async () => {
      console.log('PWA do celular: banner da contagem de energia')
      const b = await pair()
      if (!b) return
      try {
        await goTab('Energia')
        await until(async () => /Desligar/.test(await pageText()), 10000)
        // pedido feito de fora (outro celular ou atalho): o banner aparece sozinho na leitura do estado
        b.pc.energiaPendente = { acao: 'shutdown', ate: new Date(Date.now() + 14000).toISOString() }
        console.log('  banner aparece ("Desligando em N s"):', ok(await until(async () => /Desligando em \d+ s/.test(await pageText()), 8000)))
        await fullShot('celular-energia-pendente')
        console.log('  com contagem em andamento os 4 botões de energia ficam desligados:', ok((await disabled('Desligar')) === true || (await evaluate(`!![...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Desligar')`)) === false))
        const n1 = (await pageText()).match(/Desligando em (\d+) s/)?.[1]
        await sleep(2200)
        const n2 = (await pageText()).match(/Desligando em (\d+) s/)?.[1]
        console.log('  o número anda (de 1 em 1 s):', ok(n1 && n2 && Number(n2) < Number(n1)), n1, '->', n2)
        await tap('Cancelar'); await sleep(900)
        console.log('  Cancelar manda pc.cancel e o banner some:', ok(b.received.some((r) => r.acao === 'pc.cancel') && (await until(async () => !/Desligando em/.test(await pageText()), 6000))))
      } finally {
        await b.stop()
      }
    },

    'notch-energia-remota': async () => {
      console.log('Notch: cartão da contagem de energia pedida pelo celular')
      const VIEW = { w: 900, h: 420 }
      const NOTCH = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
      const DOCK = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
      const shot = async (name, w, h, fromBottom = false) =>
        fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: fromBottom ? VIEW.h - h : 0, width: w, height: h, scale: 1.5 } })).data, 'base64'))
      const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
      const cardText = () => evaluate(`document.querySelector('[data-remote-power]')?.innerText ?? null`)
      await call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
      try {
        // Modo Notch
        await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' } }, sessions: [SESSIONS[1]], placement: NOTCH })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
        await sleep(300)
        await host({ type: 'remotePower', action: 'shutdown', until: Date.now() + 12000, origin: 'celular' }); await sleep(500)
        const t = await cardText()
        console.log('  cartão: "Desligando em N s" e "pedido pelo celular":', ok(/Desligando em (1[0-2]|9) s/.test(t ?? '') && /pedido pelo celular/.test(t ?? '')), JSON.stringify(t))
        await shot('notch-energia-remota-notch', VIEW.w, 90)
        await sleep(2200)
        const t2 = await cardText()
        console.log('  o número anda de 1 em 1 s:', ok(t && t2 && t2 !== t), JSON.stringify(t2))
        // por cima do painel aberto
        await click(VIEW.w / 2, 18); await sleep(500)
        await host({ type: 'remotePower', action: 'restart', until: Date.now() + 9000, origin: 'celular' }); await sleep(500)
        console.log('  cartão vence o painel aberto:', ok(/Reiniciando em/.test((await cardText()) ?? '')))
        await shot('notch-energia-remota-painel', VIEW.w, 130)
        // Cancelar
        const at = await evaluate(`(() => { const b = [...document.querySelectorAll('[data-remote-power] button')].find((e) => /Cancelar/.test(e.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        if (at) { await click(at[0], at[1]); await sleep(300) }
        console.log('  Cancelar manda remotePowerCancel:', ok((await sent('remotePowerCancel')).length >= 1))
        await host({ type: 'remotePower', action: null }); await sleep(500)
        console.log('  action nulo: o cartão some:', ok((await cardText()) === null))
        // lixo do host: nunca cartão
        await host({ type: 'remotePower', action: 'format', until: Date.now() + 9000 }); await sleep(300)
        console.log('  ação desconhecida não vira cartão:', ok((await cardText()) === null))
        await host({ type: 'remotePower', action: 'sleep', until: Date.now() + 9000 }); await sleep(300)
        await host({ type: 'remotePower', action: 'sleep', until: Date.now() - 20000 }); await sleep(2600)
        console.log('  contagem que já passou (host calado) some sozinha depois da folga:', ok((await cardText()) === null))

        // Modo Dock (embaixo)
        await load({ settings: { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' } }, sessions: [SESSIONS[1]], placement: DOCK })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
        await sleep(500)
        await host({ type: 'remotePower', action: 'signout', until: Date.now() + 11000, origin: 'celular' }); await sleep(600)
        console.log('  Modo Dock: cartão aparece sobre o dock:', ok(/Saindo da conta em/.test((await cardText()) ?? '')))
        await shot('notch-energia-remota-dock', VIEW.w, 150, true)
        await host({ type: 'remotePower', action: null }); await sleep(300)
      } finally {
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
      }
    },
  }
}
