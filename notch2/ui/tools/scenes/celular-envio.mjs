// Cenas do Celular › Mandar link e arquivo (parte 2 de 2): do PC para o celular. `celular-envio-pc` = arrastar um arquivo para a pílula e para o dock (realce
// "Soltar para mandar ao celular", só com a ponte de pé e aparelho pareado; sem realce sem aparelho, com a ponte parada, no Modo Jogo e com texto arrastado),
// soltar manda phoneSendFile com o arquivo em AdditionalObjects, e a tela Note › Celular com a linha "Arquivo do PC para o celular" ([Mandar arquivo…], esperando
// com [Cancelar], baixando, baixado, venceu, cancelado e as recusas) cabendo na altura e rolando por dentro; `celular-envio-pwa` = a PWA de verdade (ponte real numa
// porta aleatória de 127.0.0.1, host falso que escreve envios\<id>.json como o phone-transfer.ps1, Tailscale falso, dados temporários): a faixa "Arquivo do PC:
// nome (tamanho) [Baixar] [Descartar]", o download com progresso (o arquivo sai idêntico), uso único, Modo Jogo, arquivo mudado e cancelado no PC.
// Nada vai ao disco além da pasta temporária; o nome de teste (SEGREDO-NOME) nunca pode aparecer no log nem no estado da ponte.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=86 node tools/preview.mjs <pasta> celular-envio-pc,celular-envio-pwa. Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import crypto from 'node:crypto'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, shot, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const SECRET_NAME = 'SEGREDO-NOME'
  const DEVICE_ID = '0123456789abcdef'
  const bodyText = () => evaluate('document.body.innerText')
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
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
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } }
  const phoneMsg = (devices = [{ id: DEVICE_ID, name: 'Xiaomi', createdAt: iso(86400e3), seenAt: iso(2000) }]) => ({
    type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices, mirrorViewers: 0 },
  })
  const bridgeDown = { type: 'phone', available: false, reason: 'error', state: null }
  const transferMsg = (out, inbox = []) => ({ type: 'phoneTransfer', out, inbox })
  const fileOut = (state, extra = {}) => ({ kind: 'file', state, name: 'relatorio-final.pdf', size: 1_572_864, ...extra })
  const settingsFor = () => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, phone: { enabled: true } })
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const fileLine = () => evaluate(`document.querySelector('[data-phone-send-file-line]')?.innerText?.trim() ?? null`)
  const fileTone = () => evaluate(`document.querySelector('[data-phone-send-file-line]')?.getAttribute('data-phone-send-file-line') ?? null`)
  const hintShown = () => evaluate(`!!document.querySelector('[data-file-drop-hint]')`)
  // Arrasto sintético: um DataTransfer com um arquivo (ou só texto) despachado em cima de `target`; devolve o dropEffect que a interface escolheu
  const drag = (type, { files = true, target = '[data-file-drop]', leaving = false } = {}) =>
    evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(target)}); if (!el) return null
      const dt = new DataTransfer()
      if (${files}) dt.items.add(new File(['conteudo'], 'relatorio-final.pdf', { type: 'application/pdf' })); else dt.setData('text/plain', 'so texto')
      let chosen = 'none'; Object.defineProperty(dt, 'dropEffect', { get: () => chosen, set: (v) => { chosen = v }, configurable: true })
      const ev = new DragEvent(${JSON.stringify(type)}, { bubbles: true, cancelable: true, dataTransfer: dt, relatedTarget: ${leaving ? 'null' : 'el'} })
      el.dispatchEvent(ev)
      return ev.dataTransfer.dropEffect
    })()`)
  const dropped = async () => ({ msgs: (await sent('phoneSendFile')).length, files: (await evaluate('window.__sentFiles')) ?? [] })

  async function openPhoneView() {
    await hoverOpen()
    await clickText('Controle'); await sleep(350)
    const b = await center('[data-phone-open]')
    if (!b) { console.log('  botão do celular não achado na aba Note'); return false }
    await click(...b); await sleep(450)
    return true
  }

  // ---------- ambiente da PWA: ponte real + host falso do envio de arquivo ----------
  const walkFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-envio-'))
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-envio-arquivos-')) // fora da pasta de dados, como o arquivo de um usuário
    const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-envio-baixados-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers, paths.outbox]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, controlarTela: false, telas: 1 }
    const env = { base, work, downloads, paths }
    const hostTimer = setInterval(() => {
      try {
        // o host falso das ações: só state.get (o que o PcControl lê)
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
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
    await bridge.refreshTailscale()
    const writeAtomic = (file, json) => { fs.writeFileSync(file + '.tmp', JSON.stringify(json)); fs.renameSync(file + '.tmp', file) }
    Object.assign(env, {
      port,
      /** cria um arquivo de teste (bytes conhecidos) e devolve o caminho e o hash */
      makeFile(name, bytes) {
        const data = crypto.randomBytes(bytes)
        const file = path.join(work, name)
        fs.writeFileSync(file, data)
        return { file, hash: crypto.createHash('sha256').update(data).digest('hex') }
      },
      /** o host deixa um arquivo para o celular: o mesmo envios\<id>.json que o phone-transfer.ps1 escreve (a ponte lê no tick de 1 s) */
      offer(file, id = crypto.randomBytes(16).toString('hex')) {
        const st = fs.statSync(file)
        writeAtomic(path.join(paths.outbox, id + '.json'), { v: 1, id, path: file, name: path.basename(file), size: st.size, mtimeMs: Math.round(st.mtimeMs), expiresAt: new Date(Date.now() + 600e3).toISOString() })
        return id
      },
      cancel(id) { writeAtomic(path.join(paths.outbox, `cancelar-${id}.json`), { v: 1 }) },
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setFocusEmulationEnabled', { enabled: true })
        // o download do <a download> cai numa pasta temporária (sem janela de "salvar como")
        await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: false })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
      },
      async stop() {
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setFocusEmulationEnabled', { enabled: false })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
      },
    })
    return env
  }
  const tap = async (label) => {
    const find = `(() => [...document.querySelectorAll('button')].find((e) => e.textContent.replace(/[^\\p{L}\\p{N} ]/gu, '').trim() === ${JSON.stringify(label)} && e.getBoundingClientRect().width))()`
    if (!(await until(async () => evaluate(`!!${find}`), 4000))) { console.log('  botão não achado:', label); return false }
    await evaluate(`${find}.scrollIntoView({ block: 'center' })`); await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  const strip = () => evaluate(`(() => { const s = document.querySelector('[data-file-strip]'); return s ? { text: s.innerText, items: s.querySelectorAll('[data-file-item]').length } : null })()`)
  const downloaded = (env, name) => { const f = path.join(env.downloads, name); return fs.existsSync(f) ? fs.readFileSync(f) : null }
  const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

  return {
    // PC: arrastar para a pílula e o dock, e a tela Note › Celular com a linha do arquivo
    'celular-envio-pc': async () => {
      console.log('PC: arrastar arquivo para a pílula e o dock; Note › Celular › Mandar arquivo…')
      await load({ settings: settingsFor(), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps })
      await host(phoneMsg()); await sleep(300)

      // 1. a pílula aceita arquivo: realce, cursor "copiar" e soltar manda phoneSendFile com o arquivo
      console.log('  a pílula tem a área de soltar (data-file-drop):', ok(!!(await center('[data-file-drop]'))))
      console.log('  sem arrasto, sem realce:', ok(!(await hintShown())))
      const effect = await drag('dragover')
      await sleep(200)
      await shot('envio-pilula-realce', 110)
      console.log('  arquivo em cima: cursor "copiar" e realce:', ok(effect === 'copy' && (await hintShown())))
      console.log('  texto do realce:', ok(/Soltar para mandar ao celular/.test(await bodyText())))
      const rect = await evaluate(`(() => { const e = document.querySelector('[data-file-drop]'); const h = document.querySelector('[data-file-drop-hint]'); if (!e || !h) return null; const a = e.getBoundingClientRect(); const b = h.getBoundingClientRect(); return { w: Math.round(a.width), hw: Math.round(b.width), h: Math.round(a.height), hh: Math.round(b.height) } })()`)
      console.log('  o realce cobre a pílula sem mudar o tamanho dela:', JSON.stringify(rect), ok(rect && rect.w === rect.hw && rect.h === rect.hh))
      await drag('dragleave', { leaving: true }); await sleep(150)
      console.log('  saiu da janela: o realce some:', ok(!(await hintShown())))
      await drag('dragover', { files: false }); await sleep(150)
      console.log('  só texto arrastado: sem realce e cursor "não pode":', ok(!(await hintShown())))
      const dropEffect = await drag('dragover', { files: true }); await sleep(100)
      await drag('drop'); await sleep(250)
      const after = await dropped()
      console.log('  soltar manda phoneSendFile (sem caminho) com o arquivo em AdditionalObjects:', ok(after.msgs === 1 && JSON.stringify(await sent('phoneSendFile')) === '[{"type":"phoneSendFile"}]' && after.files.join() === 'relatorio-final.pdf' && dropEffect === 'copy'))
      console.log('  e o realce some depois de soltar:', ok(!(await hintShown())))

      // 2. sem aparelho, ponte parada e Modo Jogo: nada de realce nem de envio
      await host(phoneMsg([])); await sleep(250)
      const noDevice = await drag('dragover'); await sleep(150)
      await drag('drop'); await sleep(200)
      console.log('  sem aparelho pareado: sem realce, cursor "não pode" e nada enviado:', ok(noDevice === 'none' && !(await hintShown()) && (await dropped()).msgs === 1))
      await host(bridgeDown); await sleep(250)
      const down = await drag('dragover'); await sleep(150)
      await drag('drop'); await sleep(200)
      console.log('  ponte parada: sem realce e nada enviado:', ok(down === 'none' && !(await hintShown()) && (await dropped()).msgs === 1))
      await host(phoneMsg()); await sleep(250)
      await host({ type: 'game', on: true }); await sleep(350)
      const game = await drag('dragover'); await sleep(150)
      await drag('drop'); await sleep(200)
      console.log('  Modo Jogo: sem realce e nada enviado:', ok(!(await hintShown()) && (game === 'none' || game === null) && (await dropped()).msgs === 1))
      await host({ type: 'game', on: false }); await sleep(350)

      // 3. Modo Dock: o realce cobre o dock
      await dockLoad({ settings: { ...DOCK_SETTINGS, phone: { enabled: true } }, sessions: SESSIONS })
      await host({ type: 'capabilities', ...caps }); await host(phoneMsg()); await sleep(300)
      const dockEffect = await drag('dragover'); await sleep(250)
      await shot('envio-dock-realce', 300)
      console.log('  Modo Dock: arquivo em cima do dock tem realce:', ok(dockEffect === 'copy' && (await hintShown())))
      await drag('drop'); await sleep(250)
      const dockDrop = await dropped()
      console.log('  Modo Dock: soltar manda phoneSendFile (a página foi recarregada: conta de novo do zero):', ok(dockDrop.msgs === 1 && dockDrop.files.join() === 'relatorio-final.pdf'))

      // 4. a tela Note › Celular: a linha do arquivo
      await load({ settings: settingsFor(), sessions: [], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', ...caps }); await host(phoneMsg()); await sleep(300)
      if (!(await openPhoneView())) return
      await shot('envio-vista-repouso', 330)
      console.log('  linha do arquivo em repouso:', ok((await fileLine()) === 'Arraste um arquivo para a pílula ou escolha um aqui.' && (await fileTone()) === 'idle'))
      console.log('  botão [Mandar arquivo…] no lugar:', ok(!!(await center('[data-phone-send-pick]')) && !(await center('[data-phone-send-cancel]'))))
      await click(...(await center('[data-phone-send-pick]'))); await sleep(250)
      console.log('  o botão manda phoneSendPick (sem conteúdo):', ok(JSON.stringify(await sent('phoneSendPick')) === '[{"type":"phoneSendPick"}]'))
      await host(transferMsg(fileOut('waiting'))); await sleep(250)
      await shot('envio-vista-esperando', 330)
      console.log('  esperando o celular baixar (nome e tamanho, [Cancelar] no lugar do botão):', ok((await fileLine()) === 'Esperando o celular baixar relatorio-final.pdf (1,5 MB)' && (await fileTone()) === 'busy' && !!(await center('[data-phone-send-cancel]')) && !(await center('[data-phone-send-pick]'))))
      console.log('  a linha do texto não mexe (continua em repouso):', ok((await evaluate(`document.querySelector('[data-phone-send-line]')?.getAttribute('data-phone-send-line')`)) === 'idle'))
      await click(...(await center('[data-phone-send-cancel]'))); await sleep(250)
      console.log('  [Cancelar] manda phoneSendCancel:', ok(JSON.stringify(await sent('phoneSendCancel')) === '[{"type":"phoneSendCancel"}]'))
      await host(transferMsg(fileOut('downloading', { by: 'Xiaomi' }))); await sleep(250)
      await shot('envio-vista-baixando', 330)
      console.log('  baixando:', ok((await fileLine()) === 'Xiaomi está baixando relatorio-final.pdf (1,5 MB)' && !!(await center('[data-phone-send-cancel]'))))
      await host(transferMsg(fileOut('taken', { by: 'Xiaomi' }))); await sleep(250)
      await shot('envio-vista-baixado', 330)
      console.log('  baixado no aparelho:', ok((await fileLine()) === 'Xiaomi baixou relatorio-final.pdf (1,5 MB)' && (await fileTone()) === 'ok' && !!(await center('[data-phone-send-pick]'))))
      await host(transferMsg(fileOut('expired'))); await sleep(250)
      console.log('  venceu (10 min):', ok(/^Venceu \(10 min\)/.test((await fileLine()) ?? '') && (await fileTone()) === 'warn'))
      await host(transferMsg(fileOut('canceled'))); await sleep(250)
      console.log('  cancelado:', ok((await fileLine()) === 'Cancelado. O link foi apagado.' && (await fileTone()) === 'warn'))
      for (const [reason, text] of [['grande', 'O arquivo passa de 100 MB. Não mandei.'], ['pasta', 'Isso é uma pasta. Só arquivos.'], ['link', 'Atalho ou arquivo só na nuvem. Não mandei.'], ['protegido', 'Arquivo do próprio notch ou da pasta .ssh. Não mandei.'], ['sem-leitura', 'Não consegui ler o arquivo. Não mandei.'], ['ocupado', 'Já há um arquivo esperando o celular.'], ['sem-aparelho', 'Nenhum celular pareado.'], ['desligada', 'O celular está desligado ou a ponte parou.']]) {
        await host(transferMsg(fileOut('refused', { reason, name: '', size: 0 }))); await sleep(250)
        if (reason === 'protegido') await shot('envio-vista-recusado', 330)
        console.log(`  recusado (${reason}):`, ok((await fileLine()) === text && (await fileTone()) === 'warn'))
      }
      await sleep(6400)
      console.log('  a recusa sai de cena em ~6 s (volta ao repouso):', ok((await fileTone()) === 'idle'))

      // 5. cabe e rola por dentro: a altura do cartão não cresce e o que passar rola
      const fit = await evaluate(`(() => { const s = document.querySelector('[data-phone-send] section.card'); const n = document.querySelector('.notch'); if (!s || !n) return null; const a = s.getBoundingClientRect(); const b = n.getBoundingClientRect(); return { scroll: s.scrollHeight, client: s.clientHeight, overflowY: getComputedStyle(s).overflowY, insideNotch: a.bottom <= b.bottom + 0.5 && a.top >= b.top - 0.5 } })()`)
      console.log('  o cartão cabe no painel e tem rolagem por dentro (overflow-y auto):', JSON.stringify(fit), ok(fit && fit.insideNotch && fit.overflowY === 'auto'))
      // viewport baixo: o que passar rola dentro do cartão, sem estourar o painel
      await evaluate(`(() => { const s = document.querySelector('[data-phone-send] section.card'); s.style.maxHeight = '120px' })()`); await sleep(250)
      const small = await evaluate(`(() => { const s = document.querySelector('[data-phone-send] section.card'); const before = s.scrollTop; s.scrollTop = s.scrollHeight; return { rola: s.scrollHeight > s.clientHeight, andou: s.scrollTop > before, topoAlcancavel: (s.scrollTop = 0, s.scrollTop === 0) } })()`)
      await shot('envio-vista-rolando', 330)
      console.log('  com pouca altura o cartão rola por dentro e o topo continua alcançável:', JSON.stringify(small), ok(small && small.rola && small.andou && small.topoAlcancavel))

      // 6. ponto no botão da aba Note enquanto espera
      await host(transferMsg(fileOut('waiting'))); await sleep(200)
      await clickText('Celular'); await sleep(350)
      console.log('  arquivo esperando: ponto no botão do celular:', ok(!!(await center('[data-phone-open] span[aria-label]'))))
      await host(transferMsg(fileOut('taken', { by: 'Xiaomi' }))); await sleep(250)
      console.log('  baixado: sem ponto:', ok(!(await center('[data-phone-open] span[aria-label]'))))
    },

    // PWA: faixa "Arquivo do PC", baixar com progresso, uso único, Modo Jogo, arquivo mudado e cancelado no PC
    'celular-envio-pwa': async () => {
      console.log('PWA do celular: arquivo do PC (ponte real em 127.0.0.1 + host falso)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        console.log('  sem arquivo do PC, sem faixa:', ok(!(await strip())))

        // 1. o PC deixa um arquivo: a faixa mostra nome e tamanho, sem o caminho
        const a = env.makeFile(`relatorio-${SECRET_NAME}.pdf`, 3 * 1024 * 1024)
        env.offer(a.file)
        const shown = await until(async () => /Arquivo do PC: relatorio-SEGREDO-NOME\.pdf \(3 MB\)/.test((await strip())?.text ?? ''), 10000)
        await phoneShot('envio-pwa-faixa')
        console.log('  faixa "Arquivo do PC: nome (tamanho)":', ok(shown), JSON.stringify((await strip())?.text?.split('\n')[0]))
        console.log('  a faixa não mostra a pasta do arquivo:', ok(!(await bodyText()).includes(env.work) && !(await bodyText()).includes('notch-envio-arquivos')))
        console.log('  botões Baixar e Descartar:', ok(/Baixar/.test((await strip())?.text ?? '') && /Descartar/.test((await strip())?.text ?? '')))

        // 2. Baixar: progresso, o arquivo sai idêntico e a faixa diz onde procurar
        await tap('Baixar')
        const saw = await until(async () => /Baixando…/.test((await strip())?.text ?? '') || /Baixado:/.test((await strip())?.text ?? ''), 8000)
        const ready = await until(async () => /Baixado: /.test((await strip())?.text ?? ''), 15000)
        await sleep(600)
        await phoneShot('envio-pwa-baixado')
        const got = downloaded(env, path.basename(a.file))
        console.log('  o download começa (progresso) e termina com a mensagem de pronto:', ok(saw && ready))
        console.log('  o arquivo baixado é idêntico (mesmo hash):', ok(got && sha(got) === a.hash), got ? '' : '(nenhum arquivo na pasta de downloads de teste)')
        console.log('  a faixa some depois (uso único, o link morreu):', ok(await until(async () => !(await strip()), 9000)))

        // 3. Descartar: esconde e não volta
        const b = env.makeFile('para-descartar.bin', 200 * 1024)
        env.offer(b.file)
        await until(async () => !!(await strip()), 10000)
        await tap('Descartar'); await sleep(400)
        console.log('  Descartar esconde a faixa:', ok(!(await strip())))
        await sleep(3600)
        console.log('  e ela não volta na consulta seguinte:', ok(!(await strip())))

        // 4. Modo Jogo: erro em palavras (o link continua valendo)
        const c = env.makeFile('no-jogo.bin', 200 * 1024)
        env.offer(c.file)
        await until(async () => /no-jogo\.bin/.test((await strip())?.text ?? ''), 10000)
        fs.writeFileSync(env.paths.gameFlag, '')
        await tap('Baixar'); await sleep(900)
        await phoneShot('envio-pwa-jogo')
        console.log('  Modo Jogo: "O PC está no Modo Jogo":', ok(/O PC está no Modo Jogo/.test(await bodyText())))
        fs.rmSync(env.paths.gameFlag, { force: true })

        // 5. o arquivo mudou no PC depois de mandado: erro e a faixa some
        fs.appendFileSync(c.file, 'mais um pouco') // muda o tamanho
        await tap('Baixar'); await sleep(900)
        await phoneShot('envio-pwa-mudou')
        console.log('  arquivo mudado no PC: "O arquivo mudou no PC" e a faixa some:', ok(/O arquivo mudou no PC/.test(await bodyText())))
        await sleep(300)

        // 6. cancelado no notch: a faixa some sozinha
        const d = env.makeFile('vai-cancelar.bin', 200 * 1024)
        const idD = env.offer(d.file)
        await until(async () => /vai-cancelar\.bin/.test((await strip())?.text ?? ''), 10000)
        env.cancel(idD)
        const gone = await until(async () => { const s = await strip(); return !s || (s.items === 0 && !/vai-cancelar/.test(s.text)) }, 9000)
        console.log('  cancelado no PC: a faixa some na consulta seguinte:', ok(gone), gone ? '' : JSON.stringify(await strip()))

        // 7. nenhum arquivo da ponte guarda o nome nem o caminho
        const leaked = walkFiles(env.base).filter((f) => { try { return /SEGREDO-NOME|notch-envio-arquivos/.test(fs.readFileSync(f, 'utf8')) } catch { return false } })
        console.log('  o nome e a pasta do arquivo não estão em nenhum arquivo da ponte (log, estado, push):', ok(leaked.length === 0), leaked.map((f) => path.relative(env.base, f)).join(', '))
        console.log('  a pasta envios\\ ficou vazia:', ok(fs.readdirSync(env.paths.outbox).length === 0), fs.readdirSync(env.paths.outbox).join(', '))
      } finally {
        await env.stop()
        for (const dir of [env.base, env.work, env.downloads]) fs.rmSync(dir, { recursive: true, force: true })
      }
    },
  }
}
