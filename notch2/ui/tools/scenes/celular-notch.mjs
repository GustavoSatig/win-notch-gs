// Cenas do Celular › O notch inteiro no celular (parte 1): `ajustes-celular-notch` = o ajuste "Notch inteiro no celular" (aviso do que vai ao celular);
// `celular-notch` = a PWA de verdade com a aba Agora espelhando o notch (ponte real numa porta aleatória de 127.0.0.1, host falso que grava os lotes de
// espelho\<seq>.json e lê interface\<id>.json como o host de verdade, dados temporários, Tailscale falso). Nada vai ao disco além da pasta temporária.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=76 node tools/preview.mjs <pasta> ajustes-celular-notch,celular-notch.
// Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  // capa de 1 pixel: a ponte só aceita data:image/png ou jpeg em base64
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const shot = async (name, clip) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1.5 } } : {}) })).data, 'base64'))
  const bodyText = () => evaluate('document.body.innerText')
  // Celular tem abas Conexão | Tela | Atalhos: o ajuste desta cena fica na aba Tela; o interruptor do celular (phone.enabled) fica na Conexão
  const goTab = async (id) => { await evaluate(`document.querySelector('[data-settings-pane] [data-settings-tab="${id}"]')?.click()`); await sleep(350) }
  const bridgeOn = async () => { await goTab('phone'); const v = await evaluate(`document.querySelector('[data-setting="phone.enabled"]')?.getAttribute('aria-checked')`); await goTab('phoneRemote'); return v }
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(150)
    }
    return false
  }
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } }
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: false, mirror: false }, ...over })

  return {
    // Ajustes › Celular › "Notch inteiro no celular": desligado por padrão, aviso do que vai ao celular, liga sem apagar os outros interruptores
    'ajustes-celular-notch': async () => {
      console.log('Ajustes › Celular › Notch inteiro no celular')
      await load({ settings: settingsFor(), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps })
      await host({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [], mirrorViewers: 0 } })
      await sleep(250)
      await openAjustes(); await sleep(500)
      await clickText('Celular'); await sleep(400); await goTab('phoneRemote')
      await shot('ajustes-celular-notch-desligado')
      const t = await bodyText()
      console.log('  linha do ajuste com o aviso (prompts, resumos e diffs vão ao celular):', ok(/Notch inteiro no celular/.test(t) && /prompts, resumos e diffs/.test(t)))
      const state = () => evaluate(`document.querySelector('[data-setting="phone.mirror"]')?.getAttribute('aria-checked') ?? null`)
      console.log('  desligado por padrão:', ok((await state()) === 'false'))
      await evaluate(`document.querySelector('[data-setting="phone.mirror"]').click()`); await sleep(300)
      console.log('  clicar liga (e não apaga o interruptor do celular):', ok((await state()) === 'true' && (await bridgeOn()) === 'true'))
      await host({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [], mirrorViewers: 1 } }); await sleep(300)
      console.log('  quantos celulares estão com o notch aberto (1) e o aviso da empresa:', ok(/1 celular com o notch aberto/.test(await bodyText()) && /empresa/.test(await bodyText())))
      await shot('ajustes-celular-notch-ligado')
    },

    // PWA: aba Agora = notch espelhado (cartão do Claude, mídia, relógio), Permitir pelo cartão, mídia pelo relay, notch fechado, ajuste desligado, troca de aba
    'celular-notch': async () => {
      console.log('PWA do celular: o notch inteiro (ponte real em 127.0.0.1 + host falso que grava os lotes do espelho)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-notch-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      for (const dir of [paths.claude, paths.claudeRequests, paths.claudeAnswers, paths.apiRequests, paths.apiAnswers, paths.interface]) fs.mkdirSync(dir, { recursive: true })
      let beatOn = true
      const beat = setInterval(() => { if (beatOn) fs.writeFileSync(paths.heartbeat, '') }, 1000)
      fs.writeFileSync(paths.heartbeat, '')
      // host falso: o estado do PC (state.get), o marcador espelho.ligado do ajuste, o lote inteiro a cada época nova e a fila interface\ (o que o celular pede)
      const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, telas: 1 }
      const mirrorSetting = { on: true }
      const fromPhone = []
      let seq = 0
      let lastEpoch = null
      const sessions = [{ id: 's1', estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch inteiro no celular', mensagem: 'Revisando o espelho', inicio: new Date(Date.now() - 120e3).toISOString(), atualizado: new Date().toISOString(), ferramentas: 14, atividade: { tipo: 'editar', texto: 'Editando settings-view.tsx', arquivo: 'settings-view.tsx' } }]
      const media = [{ id: 'm1', app: 'Spotify', title: 'Uma música com nome bem comprido pra testar', artist: 'Artista', playing: true, canPrev: true, canNext: true, position: 42, duration: 210, positionAt: Date.now(), cover: 'media:m1', icon: null }]
      const request = { id: 'n-perm', sessao: 's1', projeto: 'note-setup', conversa: 'Notch inteiro no celular', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm run build', tipo: 'comando', criado: new Date().toISOString() }
      const batch = (msgs, reset) => {
        const lease = JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8'))
        seq += 1
        const name = String(seq).padStart(12, '0')
        fs.mkdirSync(paths.mirror, { recursive: true })
        fs.writeFileSync(path.join(paths.mirror, name + '.tmp'), JSON.stringify({ v: 1, epoch: lease.epoch, seq, reset, msgs }))
        fs.renameSync(path.join(paths.mirror, name + '.tmp'), path.join(paths.mirror, name + '.json'))
      }
      const claudeMsg = (requests) => ({ type: 'claude', sessions, requests, limit: null })
      const snapshot = (requests = []) => [
        { type: 'capabilities', ...caps },
        { type: 'notchConfig', ...settingsFor({ phone: { enabled: true, screen: false, mirror: true } }) },
        claudeMsg(requests),
        { type: 'media', sessions: media },
        { type: 'image', key: 'media:m1', data: PNG },
        { type: 'game', on: false },
      ]
      const hostTimer = setInterval(() => {
        try {
          if (mirrorSetting.on && !fs.existsSync(paths.mirrorOn)) fs.writeFileSync(paths.mirrorOn, '')
          if (!mirrorSetting.on) { fs.rmSync(paths.mirrorOn, { force: true }); lastEpoch = null }
          if (mirrorSetting.on && fs.existsSync(paths.mirrorLease)) {
            const lease = JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8'))
            if (lease.epoch !== lastEpoch) { lastEpoch = lease.epoch; batch(snapshot(fs.existsSync(path.join(paths.claudeRequests, request.id + '.json')) ? [request] : []), true) }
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
      fs.writeFileSync(path.join(paths.claude, 's1.json'), JSON.stringify({ estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch inteiro no celular', atualizado: new Date().toISOString(), atividade: { tipo: 'editar' } }))
      const port = await freePort()
      const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
      const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, mirrorHoldMs: 2000 })
      await bridge.refreshTailscale()
      const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(300) }
      const fullShot = async (name) => {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(250)
        await shot(name)
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(150)
      }
      const overflow = () => evaluate('document.documentElement.scrollWidth > innerWidth + 1')
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')

        // 1. Agora = o notch espelhado: cartão do Claude com o projeto, a mídia e a capa; a linha CPU · RAM do PC fica no topo
        await until(async () => /Uma música com nome/.test(await bodyText()), 12000)
        const t1 = await bodyText()
        console.log('  aba Agora espelha o notch: cartão do Claude (projeto) e mídia (título):', ok(/note-setup/.test(t1) && /Uma música com nome/.test(t1)))
        console.log('  linha compacta do PC no topo (CPU e RAM):', ok(/CPU\s*17%/.test(t1) && /RAM\s*52%/.test(t1)))
        console.log('  sem o aviso "Conectando ao notch…" depois do primeiro lote:', ok(!/Conectando ao notch/.test(t1)))
        const cover = await evaluate(`[...document.querySelectorAll('img')].some((i) => i.src.startsWith('data:image/png') && i.naturalWidth > 0)`)
        console.log('  capa da mídia chegou pelo espelho (data:image/png):', ok(cover))
        console.log('  barra de abas embaixo (Agora, Controle, Apps, Tela, Energia, Ajustes):', ok(['Agora', 'Controle', 'Apps', 'Tela', 'Energia', 'Ajustes'].every((l) => t1.includes(l))))
        await fullShot('celular-notch-agora'); console.log('  sem rolagem lateral:', ok(!(await overflow())))
        // os cartões vêm do notch: o .card precisa ficar ACIMA do reset do Tailwind (ordem das camadas no phone.css), senão perdem padding, canto e fundo
        console.log('  cartões com padding e canto arredondado:', ok(await evaluate(`(() => { const cs = [...document.querySelectorAll('.card')]; return cs.length >= 3 && cs.every((c) => { const s = getComputedStyle(c); return parseFloat(s.paddingLeft) >= 10 && parseFloat(s.borderTopLeftRadius) >= 12 }) })()`)))
        const lease = fs.existsSync(paths.mirrorLease) ? JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8')) : null
        console.log('  espelho.ativo criado pela ponte com a época e 1 aparelho:', ok(lease && /^[0-9a-f]{16}$/.test(lease.epoch) && lease.devices === 1))

        // 2. mídia: o botão ⏭ vira POST /api/ui -> interface\<id>.json -> o host recebe { type: 'media', id, action }
        await evaluate(`document.querySelector('button[title="Próxima"]')?.click()`)
        await until(() => fromPhone.some((m) => m.message?.type === 'media'), 4000)
        const media1 = fromPhone.find((m) => m.message?.type === 'media')
        console.log('  Próxima pelo celular chega ao host (media, id m1, next):', ok(media1 && media1.message.id === 'm1' && media1.message.action === 'next' && media1.v === 1))

        // 3. pedido do Claude: aparece no cartão pelo espelho; Permitir sai por /api/claude/answer (nunca pelo relay)
        fs.writeFileSync(path.join(paths.claudeRequests, request.id + '.json'), JSON.stringify(request))
        batch([claudeMsg([request])], false)
        await until(async () => /npm run build/.test(await bodyText()), 6000)
        console.log('  pedido do Claude no cartão (alvo e Permitir):', ok(/npm run build/.test(await bodyText()) && /Permitir/.test(await bodyText())))
        await fullShot('celular-notch-pedido')
        const before = fromPhone.length
        await clickText('Permitir'); await sleep(900)
        const answerFile = path.join(paths.claudeAnswers, request.id + '.json')
        console.log('  Permitir grava permitir na pasta de respostas do hook:', ok(fs.existsSync(answerFile) && JSON.stringify(JSON.parse(fs.readFileSync(answerFile, 'utf8'))) === '{"decisao":"permitir"}'))
        console.log('  nada de permission no relay (interface\\ não recebeu):', ok(fromPhone.length === before))
        console.log('  cartão do pedido some na hora:', ok(!/npm run build/.test(await bodyText())))
        fs.rmSync(answerFile, { force: true }); fs.rmSync(path.join(paths.claudeRequests, request.id + '.json'), { force: true })
        batch([claudeMsg([])], false)

        // 4. trocar de aba não derruba o espelho: Ajustes mostra a conexão; voltar a Agora não passa por "Conectando"
        await goTab('Ajustes')
        console.log('  aba Ajustes: conexão e avisos (e nada do cartão do Claude):', ok(/Conexão/.test(await bodyText()) && !/Uma música com nome/.test(await bodyText())))
        await goTab('Agora')
        console.log('  de volta em Agora o notch continua lá:', ok(/Uma música com nome/.test(await bodyText()) && !/Conectando ao notch/.test(await bodyText())))

        // 5. o notch fecha no PC (sem batimento): a faixa avisa e o último estado fica visível
        beatOn = false
        await until(async () => /Notch fechado no PC/.test(await bodyText()), 30000)
        console.log('  notch fechado no PC: faixa "Notch fechado no PC.":', ok(/Notch fechado no PC/.test(await bodyText())))
        await shot('celular-notch-fechado')
        beatOn = true; fs.writeFileSync(paths.heartbeat, '')
        await until(async () => !/Notch fechado no PC/.test(await bodyText()), 12000)
        console.log('  o notch voltou: a faixa some:', ok(!/Notch fechado no PC/.test(await bodyText())))

        // 6. o ajuste é desligado no PC: o marcador some e o celular mostra o motivo
        mirrorSetting.on = false
        await until(async () => /Desligado no PC/.test(await bodyText()), 12000)
        console.log('  ajuste desligado no PC: "Desligado no PC" (e o caminho nos Ajustes):', ok(/Desligado no PC/.test(await bodyText()) && /Ajustes › Celular/.test(await bodyText())))
        await shot('celular-notch-desligado')
        const post = await evaluate(`(() => { const token = JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].token; return fetch('/api/ui', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ message: { type: 'media', id: 'm1', action: 'next' } }) }).then((r) => r.status) })()`)
        console.log('  POST /api/ui com o ajuste desligado dá 409 (relay fechado):', ok(post === 409))

        // 7. volta a ligar: o espelho recarrega o notch inteiro (época nova, reset)
        mirrorSetting.on = true
        await until(async () => !/Desligado no PC/.test(await bodyText()) && /note-setup/.test(await bodyText()), 15000)
        console.log('  ligou de novo: o notch volta a aparecer:', ok(/note-setup/.test(await bodyText()) && !/Desligado no PC/.test(await bodyText())))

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
