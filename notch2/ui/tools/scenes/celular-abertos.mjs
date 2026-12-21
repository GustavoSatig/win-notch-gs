// Cenas do Celular › Fechar apps do PC (parte 3): a tela "Abertos" nova (Apps › Abertos) no app do celular. PREVIEW_SLOT=114 (qualquer slot livre serve).
//   celular-abertos-secoes      Com janela / Na bandeja / Segundo plano (recolhido, "Mostrar"), contagem e linha de baixo de cada cartão
//   celular-abertos-busca       busca sem acento ("configuracoes", "whats"); o segundo plano abre sozinho quando a busca acha algo lá
//   celular-abertos-fechar      Fechar: 1ª confirmação (botão travado), pedido só com o id, "Fechando…" e "Bloco de Notas fechou."
//   celular-abertos-de-vez      WhatsApp: Fechar → "Continua aberto (foi para a bandeja)" → Fechar de vez → 2ª confirmação travada no começo → "fechado de vez."
//   celular-abertos-so-fechar   Docker Desktop (só fecha pelo menu dele): sem "Fechar de vez" e com o texto do Sair
//   celular-abertos-protegidos  rodapé "N apps protegidos não aparecem (...)"
//   celular-abertos-jogo        Modo Jogo / anti-cheat: aviso novo e nenhum cartão
// PWA de verdade, ponte real numa porta aleatória de 127.0.0.1, host falso que lê as requisições da API e responde com os campos novos de `running.list`.
// Dados inventados (maquina.falsa.ts.net, dono@example.com). Precisa do build da PWA (ui\dist\phone). Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, click, sleep } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const hid = (n) => n.toString(16).padStart(12, 'a')

  /** Uma linha de `running.list` do host (campos em português, como o host manda). `quick` = fecha sozinho; `stubborn` = vai para a bandeja e continua */
  const row = (n, nome, over = {}) => ({ id: hid(n), nome, janelas: 1, fechando: false, forcar: false, onde: 'janela', processos: 1, ramMb: 50, estado: null, soFechar: false, ...over })
  const baseApps = () => [
    row(1, 'Bloco de Notas', { ramMb: 12, scenario: 'quick' }),
    row(2, 'Calculadora', { ramMb: 30 }),
    row(3, 'Configurações', { janelas: 2, processos: 3, ramMb: 320 }),
    row(4, 'Steam', { janelas: 2, processos: 9, ramMb: 410 }),
    row(5, 'Discord', { janelas: 0, onde: 'bandeja', processos: 6, ramMb: 520 }),
    row(6, 'WhatsApp', { janelas: 0, onde: 'bandeja', processos: 4, ramMb: 180, scenario: 'stubborn' }),
    row(7, 'Atualizador de drivers', { janelas: 0, onde: 'fundo', processos: 2, ramMb: 140 }),
    row(8, 'Sincronizador de nuvem', { janelas: 0, onde: 'fundo', processos: 1, ramMb: 90 }),
    row(9, 'Serviço de impressão', { janelas: 0, onde: 'fundo', processos: 1, ramMb: 21 }),
  ]

  /** Ponte de verdade + host falso (estado, lista de abertos, fechar). `opts.running` = linhas do host; `opts.hidden` = protegidos; `opts.game.on` = Modo Jogo */
  async function bootBridge(opts) {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) return null
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-abertos-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers, paths.usage]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const received = []
    const timers = []
    const game = { on: false }
    const pc = { cpu: 17, ram: 52, bateria: { pct: 81, tomada: true, carregando: true }, volume: 35, mudo: false, microfoneMudo: false, energia: null, avell: null, jogoOcupado: false, energiaPendente: null }
    const running = opts.running
    const later = (ms, fn) => timers.push(setTimeout(fn, ms))
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          // running.icon é consulta da própria tela Abertos (ícone de cada cartão): sem resposta de PNG, o cartão fica com a letra inicial
          if (!['state.get', 'apps.list', 'running.list', 'running.icon'].includes(req.acao)) received.push(req)
          const answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = pc
          else if (req.acao === 'apps.list') answer.resultado = { fixados: [], apps: [] }
          else if (req.acao === 'running.icon') { answer.ok = false; answer.erro = game.on ? 'jogo' : 'falhou' }
          else if (req.acao === 'running.list') {
            if (game.on) { answer.ok = false; answer.erro = 'jogo' }
            else answer.resultado = { apps: running.map(({ scenario, ...shown }) => shown), protegidos: opts.hidden ?? 0 }
          } else if (req.acao === 'running.close') {
            const r = running.find((x) => x.id === req.valor)
            if (r) {
              r.fechando = true; r.estado = 'fechando'
              if (r.scenario === 'quick') later(8000, () => { const i = running.indexOf(r); if (i >= 0) running.splice(i, 1) })
              else later(7500, () => { r.estado = 'continua'; r.forcar = true; if (r.onde === 'bandeja' || r.onde === 'janela') { r.janelas = 0; r.onde = 'bandeja' } })
            }
          } else if (req.acao === 'running.kill') { const i = running.findIndex((x) => x.id === req.valor); if (i >= 0) running.splice(i, 1) }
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
      running,
      game,
      stop: async () => {
        clearInterval(beat); clearInterval(hostTimer); timers.forEach(clearTimeout)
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
  const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(250) }
  const btnFind = (label) => `(() => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)} && e.getBoundingClientRect().width))()`
  const showButton = async (find) => { for (const t of [null, 'Agora', 'Controle', 'Apps', 'Tela', 'Energia']) { if (t) await goTab(t); if (await evaluate(`!!${find}`)) return true } return false }
  // Toca o botão como o dedo (rola até ele, não clica em botão desligado)
  const tapAt = async (find, label) => {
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
  const tap = async (label) => { const find = btnFind(label); await showButton(find); return tapAt(find, label) }
  // Botão do cartão de um app ("Fechar" do WhatsApp...)
  const cardFind = (name, label) => `(() => [...document.querySelectorAll('li')].find((l) => l.textContent.includes(${JSON.stringify(name)}))?.querySelector('button') && [...[...document.querySelectorAll('li')].find((l) => l.textContent.includes(${JSON.stringify(name)})).querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)}))()`
  const tapCard = (name, label) => tapAt(cardFind(name, label), `${name} › ${label}`)
  const disabled = async (label) => evaluate(`(() => { const b = ${btnFind(label)}; return b ? b.disabled : null })()`)
  const hasButton = (label) => evaluate(`!!${btnFind(label)}`)
  const setSearch = (v) => evaluate(`(() => { const el = document.querySelector('input[type=search]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const noOverflow = () => evaluate('document.documentElement.scrollWidth <= window.innerWidth')

  /** Sobe a ponte, pareia e abre Apps › Abertos */
  async function openRunning(opts) {
    const b = await bootBridge(opts)
    if (!b) { console.log('  dist/phone não existe: rode npm run build'); return null }
    await click(195, 400)
    if (await evaluate(`!!${btnFind('Conectar')}`)) await tap('Conectar')
    await until(async () => /Notch (aberto|fechado)/.test(await pageText()) && /CPU/.test(await pageText()), 10000)
    await goTab('Apps')
    await tap('Abertos')
    return b
  }
  const withBridge = (title, opts, body) => async () => {
    console.log(title)
    const b = await openRunning(typeof opts === 'function' ? opts() : opts)
    if (!b) return
    try { await body(b) } finally { await b.stop() }
  }

  return {
    'celular-abertos-secoes': withBridge('PWA do celular: Abertos em seções (janela, bandeja, segundo plano recolhido)', () => ({ running: baseApps(), hidden: 6 }), async () => {
      await until(async () => /Com janela \(/.test(await pageText()), 10000)
      const t = await pageText()
      console.log('  contagem "9 apps abertos":', ok(/9 apps abertos/.test(t)))
      console.log('  seções com a contagem de cada uma:', ok(/Com janela \(4\)/.test(t) && /Na bandeja \(2\)/.test(t) && /Segundo plano \(3\)/.test(t)))
      console.log('  cartões: "2 janelas · 320 MB" e "Na bandeja · 4 processos · 180 MB":', ok(/2 janelas · 320 MB/.test(t) && /Na bandeja · 4 processos · 180 MB/.test(t)))
      console.log('  segundo plano recolhido (nenhum app dele na tela) com "Mostrar":', ok(!/Atualizador de drivers/.test(t) && (await hasButton('Mostrar'))))
      console.log('  nome do app vem do host, nunca "WhatsApp.Root":', ok(/WhatsApp/.test(t) && !/Root/.test(t)))
      console.log('  sem rolagem para o lado (390 px):', ok(await noOverflow()))
      await fullShot('celular-abertos-secoes')
      await tap('Mostrar'); await sleep(250)
      const t2 = await pageText()
      console.log('  Mostrar abre o segundo plano ("1 processo · 90 MB") e vira "Ocultar":', ok(/Atualizador de drivers/.test(t2) && /2 processos · 140 MB/.test(t2) && /1 processo · 90 MB/.test(t2) && (await hasButton('Ocultar'))))
      console.log('  segundo plano na ordem do host (memória, maior primeiro):', ok(t2.indexOf('Atualizador de drivers') < t2.indexOf('Sincronizador de nuvem') && t2.indexOf('Sincronizador de nuvem') < t2.indexOf('Serviço de impressão')))
      await fullShot('celular-abertos-secoes-aberto')
      await tap('Ocultar'); await sleep(250)
      console.log('  Ocultar recolhe de novo:', ok(!/Atualizador de drivers/.test(await pageText())))
    }),

    'celular-abertos-busca': withBridge('PWA do celular: busca sem acento em Abertos', () => ({ running: baseApps(), hidden: 6 }), async () => {
      await until(async () => /Com janela \(/.test(await pageText()), 10000)
      await setSearch('configuracoes'); await sleep(300)
      let t = await pageText()
      console.log('  "configuracoes" (sem acento) acha só Configurações:', ok(/Configurações/.test(t) && !/Calculadora/.test(t) && !/WhatsApp/.test(t) && /Com janela \(1\)/.test(t)))
      await fullShot('celular-abertos-busca')
      await setSearch('WHATS'); await sleep(300)
      t = await pageText()
      console.log('  "WHATS" (maiúscula) acha o WhatsApp na bandeja:', ok(/WhatsApp/.test(t) && /Na bandeja \(1\)/.test(t) && !/Com janela/.test(t)))
      await setSearch('driver'); await sleep(300)
      t = await pageText()
      console.log('  busca que acha app do segundo plano abre a seção sozinha:', ok(/Atualizador de drivers/.test(t) && !(await hasButton('Mostrar'))))
      await setSearch('zzz'); await sleep(300)
      console.log('  sem resultado: "Nenhum app com esse nome.":', ok(/Nenhum app com esse nome\./.test(await pageText())))
      await setSearch(''); await sleep(300)
      console.log('  busca limpa: volta tudo e o segundo plano recolhido:', ok(/9 apps abertos/.test(await pageText()) && !/Atualizador de drivers/.test(await pageText())))
    }),

    'celular-abertos-fechar': withBridge('PWA do celular: Fechar um app (1ª confirmação e "Fechando…")', () => ({ running: baseApps(), hidden: 6 }), async (b) => {
      await until(async () => /Bloco de Notas/.test(await pageText()), 10000)
      // tocar no cartão (fora do botão) não pede nada
      const at = await evaluate(`(() => { const p = [...document.querySelectorAll('li p')].find((e) => /Bloco de Notas/.test(e.textContent)); const r = p.getBoundingClientRect(); return [r.x + 20, r.y + r.height / 2] })()`)
      await click(at[0], at[1]); await sleep(300)
      console.log('  tocar no cartão não abre confirmação nem manda nada:', ok(!/Fechar Bloco de Notas\?/.test(await pageText()) && b.received.length === 0))
      await tapCard('Bloco de Notas', 'Fechar'); await sleep(150)
      const t = await pageText()
      console.log('  1ª confirmação com o título e o texto do "pergunta no PC":', ok(/Fechar Bloco de Notas\?/.test(t) && /Pede para o app fechar, como o X da janela\. Se tiver algo sem salvar, o app pergunta no PC\./.test(t)))
      console.log('  botão "Fechar" travado no começo:', ok((await disabled('Fechar')) === true))
      await fullShot('celular-abertos-fechar-confirmar')
      await sleep(500)
      console.log('  depois de ~350 ms destrava:', ok((await disabled('Fechar')) === false))
      await tap('Cancelar'); await sleep(250)
      console.log('  Cancelar volta à lista e nada foi ao PC:', ok(/Com janela \(/.test(await pageText()) && b.received.length === 0))
      await tapCard('Bloco de Notas', 'Fechar'); await sleep(600)
      await tap('Fechar'); await sleep(900)
      const req = b.received.find((r) => r.acao === 'running.close')
      console.log('  running.close só com o id, sem nome:', ok(req && req.valor === hid(1) && !JSON.stringify(req).includes('Bloco')))
      console.log('  "Fechando… pode estar perguntando no PC" no cartão:', ok(await until(async () => /Fechando… pode estar perguntando no PC/.test(await pageText()), 12000)))
      await fullShot('celular-abertos-fechando')
      console.log('  quando o app some da lista: "Bloco de Notas fechou.":', ok(await until(async () => /Bloco de Notas fechou\./.test(await pageText()), 22000)))
      await fullShot('celular-abertos-fechou')
      console.log('  nada além de running.close foi pedido:', ok(b.received.every((r) => r.acao === 'running.close')))
    }),

    'celular-abertos-de-vez': withBridge('PWA do celular: Fechar de vez (WhatsApp que vai para a bandeja)', () => ({ running: baseApps(), hidden: 6 }), async (b) => {
      await until(async () => /WhatsApp/.test(await pageText()), 10000)
      await tapCard('WhatsApp', 'Fechar'); await sleep(600); await tap('Fechar'); await sleep(900)
      console.log('  Fechar manda running.close e o cartão mostra "Fechando…":', ok(b.received.some((r) => r.acao === 'running.close' && r.valor === hid(6)) && (await until(async () => /Fechando…/.test(await pageText()), 12000))))
      console.log('  sem "Fechar de vez" enquanto o pedido é novo:', ok(!(await hasButton('Fechar de vez'))))
      const shown = await until(async () => /Continua aberto \(foi para a bandeja\)/.test(await pageText()) && (await hasButton('Fechar de vez')), 22000)
      console.log('  depois de 5 s: "Continua aberto (foi para a bandeja)" e o botão vermelho "Fechar de vez":', ok(shown))
      await fullShot('celular-abertos-continua')
      if (!shown) return
      console.log('  nenhum running.kill antes da 2ª confirmação:', ok(!b.received.some((r) => r.acao === 'running.kill')))
      await tapCard('WhatsApp', 'Fechar de vez'); await sleep(150)
      const t = await pageText()
      console.log('  2ª confirmação: título e o aviso "O que não foi salvo se perde" com 4 processos:', ok(/Fechar WhatsApp de vez\?/.test(t) && /Encerra todos os processos do app \(4\), inclusive o da bandeja\. O que não foi salvo se perde\./.test(t)))
      console.log('  botão "Fechar de vez" travado no começo:', ok((await disabled('Fechar de vez')) === true))
      await fullShot('celular-abertos-de-vez-confirmar')
      // tocar no botão ainda travado não manda nada
      const at = await evaluate(`(() => { const r = ${btnFind('Fechar de vez')}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(at[0], at[1]); await sleep(200)
      console.log('  toque no botão travado não manda running.kill:', ok(!b.received.some((r) => r.acao === 'running.kill')))
      await sleep(800)
      console.log('  depois de ~700 ms destrava:', ok((await disabled('Fechar de vez')) === false))
      await tap('Fechar de vez'); await sleep(900)
      const kill = b.received.find((r) => r.acao === 'running.kill')
      console.log('  running.kill só com o id (a ponte exigiu o confirm):', ok(kill && kill.valor === hid(6) && !JSON.stringify(kill).includes('WhatsApp')))
      console.log('  quando some da lista: "WhatsApp fechado de vez.":', ok(await until(async () => /WhatsApp fechado de vez\./.test(await pageText()), 12000)))
      await fullShot('celular-abertos-de-vez')
    }),

    'celular-abertos-so-fechar': withBridge('PWA do celular: app que só fecha pelo menu dele (Docker Desktop)', () => ({ running: [...baseApps(), row(10, 'Docker Desktop', { ramMb: 700, processos: 12, soFechar: true, scenario: 'stubborn' })], hidden: 6 }), async (b) => {
      await until(async () => /Docker Desktop/.test(await pageText()), 10000)
      console.log('  o cartão avisa "só fecha pelo menu dele (Sair)":', ok(/Este app só fecha pelo menu dele \(Sair\)\./.test(await pageText())))
      await tapCard('Docker Desktop', 'Fechar'); await sleep(600); await tap('Fechar'); await sleep(900)
      console.log('  Fechar manda running.close:', ok(b.received.some((r) => r.acao === 'running.close' && r.valor === hid(10))))
      const still = await until(async () => /Continua aberto/.test(await pageText()), 22000)
      console.log('  depois de 5 s: "Continua aberto" mas SEM "Fechar de vez" (o botão volta a ser "Fechar"):', ok(still && !(await hasButton('Fechar de vez')) && (await evaluate(`!!${cardFind('Docker Desktop', 'Fechar')}`))))
      console.log('  o texto do Sair continua na tela:', ok(/Este app só fecha pelo menu dele \(Sair\)\./.test(await pageText())))
      await fullShot('celular-abertos-so-fechar')
    }),

    'celular-abertos-protegidos': withBridge('PWA do celular: rodapé dos apps protegidos', () => ({ running: baseApps(), hidden: 12 }), async () => {
      await until(async () => /protegidos/.test(await pageText()), 10000)
      const t = await pageText()
      console.log('  rodapé "12 apps protegidos não aparecem (notch, Windows, terminais, editores, anti-cheat).":', ok(/12 apps protegidos não aparecem \(notch, Windows, terminais, editores, anti-cheat\)\./.test(t)))
      await evaluate('window.scrollTo(0, document.body.scrollHeight)'); await sleep(200)
      await fullShot('celular-abertos-protegidos')
    }),

    'celular-abertos-jogo': withBridge('PWA do celular: Modo Jogo / anti-cheat (o notch não mexe em apps)', () => ({ running: baseApps(), hidden: 6 }), async (b) => {
      await until(async () => /Com janela \(/.test(await pageText()), 10000)
      b.game.on = true
      const warned = await until(async () => /Modo Jogo, jogo em tela cheia ou anti-cheat aberto: o notch não mexe em apps agora\./.test(await pageText()), 12000)
      console.log('  aviso novo do jogo:', ok(warned))
      console.log('  nenhum cartão nem botão de fechar:', ok(!/Com janela \(/.test(await pageText()) && !(await hasButton('Fechar'))))
      await fullShot('celular-abertos-jogo')
      b.game.on = false
      console.log('  desligou: a lista volta:', ok(await until(async () => /Com janela \(/.test(await pageText()), 12000)))
    }),
  }
}
