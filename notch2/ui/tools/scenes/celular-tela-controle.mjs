// Cena do Celular › Controle da tela mais rápido (parte 5): `celular-tela-controle-rapido` = a PWA de verdade com o modo Controlar e o modo Touchpad, a ponte real numa porta
// aleatória de 127.0.0.1, host falso, capturador falso que só ANOTA as linhas de controle (nada é clicado nem digitado no PC; o capturador de verdade nunca roda aqui) e dados temporários.
// Confere: a fileira de teclas e combinações (Ctrl+C vira `k ctrl+c`, Alt+Tab, "Mais teclas", Alt+F4 pede um segundo toque), o modo Touchpad (ponteiro desenhado anda o que o dedo anda,
// o PC recebe o último movimento, toque clica onde o ponteiro está, dois dedos tocando = botão direito, dois dedos andando = rolagem sem ponto), os comandos juntados em lote (bem menos
// pedidos que movimentos) e o modo guardado só neste aparelho. O nome é `-rapido` porque `celular-tela-controle` já é a cena do modo Controlar da parte 7 (celular-tela.mjs).
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=132 node tools/preview.mjs <pasta> celular-tela-controle-rapido. Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, click, clickText, sleep } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const FAKE_JPEG = path.join(HERE, '..', 'testes', 'fixtures', 'tela-falsa.jpg')
  const FAKE_CAPTURER = path.join(HERE, '..', '..', '..', 'phone', 'testes', 'fixtures', 'capturador-falso.js')
  const shot = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const bodyText = () => evaluate('document.body.innerText')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await fn()) return true
      await sleep(120)
    }
    return false
  }

  /** Ponte real + host falso (responde como o screen-share.ps1, com screen.control) + capturador falso que só anota as linhas de controle */
  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-tela-controle-rapido-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    fs.mkdirSync(paths.claude, { recursive: true })
    fs.mkdirSync(paths.apiRequests, { recursive: true })
    fs.mkdirSync(paths.apiAnswers, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: true, controlarTela: true, telas: 2 }
    const grant = { session: null, until: 0, screen: 0, control: false }
    const authFile = path.join(paths.dir, 'tela.ativa')
    const writeAuth = () => { fs.mkdirSync(paths.dir, { recursive: true }); fs.writeFileSync(authFile, JSON.stringify({ v: 1, sessao: grant.session, tela: grant.screen, inicio: new Date().toISOString(), ate: new Date(grant.until).toISOString(), controle: grant.control })) }
    const result = () => ({ sessao: grant.session, ate: new Date(grant.until).toISOString(), telas: 2, tela: grant.screen, controle: grant.control })
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          const answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = pcHost
          else if (req.acao === 'screen.start') { grant.session = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); grant.until = Date.now() + 300e3; grant.screen = req.valor; grant.control = false; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.switch') { grant.screen = req.valor; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.control') { grant.control = req.valor === 1; writeAuth(); answer.resultado = result() }
          else if (req.acao === 'screen.stop') fs.rmSync(authFile, { force: true })
          const id = name.slice(0, -5)
          fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ...answer }))
          fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
        }
      } catch { /* a próxima volta tenta de novo */ }
    }, 30)
    const port = await freePort()
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const spawnCapturer = ({ session, dataDir }) => spawn(process.execPath, [FAKE_CAPTURER, '-Sessao', session, '-Dados', dataDir], { env: { ...process.env, FALSO_JPEG: FAKE_JPEG }, stdio: ['pipe', 'pipe', 'ignore'] })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500, screenOptions: { spawnCapturer, floorMs: 100 } })
    await bridge.refreshTailscale()
    const log = path.join(base, 'falso-pedidos.log')
    const logLines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [])
    return {
      base, authFile, port,
      /** linhas de controle que o capturador falso recebeu (m/c/w/t/k), sem o prefixo */
      lines: () => logLines().filter((l) => l.startsWith('controle ')).map((l) => l.slice(9)),
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        // toque ligado antes de abrir a página (ligar numa página já aberta não vale até recarregar)
        await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(async () => /CPU\s*17%/.test(await bodyText()), 10000)
        await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes('Tela')); if (b) b.click() })()`); await sleep(250)
      },
      async stop() {
        await call('Emulation.setTouchEmulationEnabled', { enabled: false })
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        clearInterval(hostTimer)
        clearInterval(beat)
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      },
    }
  }

  /** Clica no botão pelo texto (sem os símbolos); rola até ele, se preciso */
  const tap = async (label) => {
    const find = `(() => { const clean = (s) => s.replace(/[^\\p{L}\\p{N}/:›×+ ().?]/gu, '').trim(); return [...document.querySelectorAll('button')].find((e) => clean(e.textContent) === ${JSON.stringify(label)} && e.getBoundingClientRect().width) })()`
    const there = await until(async () => evaluate(`!!${find}`), 4000)
    if (!there) { console.log('  botão não achado:', label); return false }
    await evaluate(`${find}.scrollIntoView({ block: 'center', inline: 'center' })`); await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  /** Botão da fileira de teclas pelo nome para leitor de tela (aria-label) */
  const pressKey = async (aria) => {
    const at = await evaluate(`(() => { const b = document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(aria)}]'); if (!b) return null; b.scrollIntoView({ block: 'nearest', inline: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!at) { console.log('  tecla não achada:', aria); return false }
    await sleep(120)
    const again = await evaluate(`(() => { const r = document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(aria)}]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(again[0], again[1])
    return true
  }
  const viewer = () => evaluate(`(() => { const d = document.querySelector('[role="dialog"]'); const img = d && d.querySelector('img'); return d ? { img: img ? img.src.slice(0, 5) : null, text: d.innerText, control: d.getAttribute('data-control') } : null })()`)
  const rectOf = (selector) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } })()`)
  const pressed = (label) => evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})?.getAttribute('aria-pressed') ?? null`)
  const pointer = () => evaluate(`(() => { const p = document.querySelector('[data-pad-pointer]'); if (!p) return null; const r = p.getBoundingClientRect(); return { left: r.left, top: r.top } })()`)
  /** quantos pedidos POST /api/screen/input a página já fez (o navegador lista cada fetch) */
  const inputRequests = () => evaluate(`performance.getEntriesByType('resource').filter((e) => e.name.includes('/api/screen/input')).length`)
  const frac = (line) => { const m = /^m (\d+) (\d+)$/.exec(line ?? ''); return m ? { x: Number(m[1]) / 10000, y: Number(m[2]) / 10000 } : null }

  let touchWarned = false
  const touch = async (type, points) => {
    const r = await call('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })) })
    if (r?.message && !touchWarned) { touchWarned = true; console.log('  [toque recusado pelo navegador]', r.message) }
    return r
  }
  const tapAt = async (x, y, hold = 60) => { await touch('touchStart', [{ x, y }]); await sleep(hold); await touch('touchEnd', []) }
  const twoFingerTap = async (x, y, hold = 80) => { await touch('touchStart', [{ x: x - 20, y }, { x: x + 20, y }]); await sleep(hold); await touch('touchEnd', []) }
  const dragOne = async (x, y, dx, dy, steps = 12, gap = 8) => {
    await touch('touchStart', [{ x, y }]); await sleep(40)
    for (let i = 1; i <= steps; i++) { await touch('touchMove', [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }]); await sleep(gap) }
    await touch('touchEnd', [])
  }
  const twoFingerDrag = async (cx, cy, dy, steps = 8) => {
    const at = (k) => [{ x: cx - 20, y: cy + (dy * k) / steps }, { x: cx + 20, y: cy + (dy * k) / steps }]
    await touch('touchStart', at(0)); await sleep(40)
    for (let k = 1; k <= steps; k++) { await touch('touchMove', at(k)); await sleep(90) }
    await touch('touchEnd', [])
  }

  return {
    'celular-tela-controle-rapido': async () => {
      console.log('PWA do celular: controle da tela mais rápido (ponte real + host falso + capturador falso que só anota; nada é clicado nem digitado no PC)')
      const env = await startEnv()
      if (!env) return
      const lines = () => env.lines()
      /** espera chegar pelo menos `n` linhas novas além das `before` e devolve as novas */
      const newLines = async (before, n = 1, ms = 3000) => {
        await until(() => lines().length >= before + n, ms)
        return lines().slice(before)
      }
      try {
        await env.connect()
        await evaluate(`window.__errs = []; window.addEventListener('error', (e) => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)))`)
        await tap('Ver a tela')
        await until(async () => (await viewer())?.img === 'blob:', 8000)
        await sleep(1200)
        await tap('Controlar')
        await until(async () => (await viewer())?.control === 'on', 5000)
        console.log('  Controlar ligado (anel vermelho):', ok((await viewer())?.control === 'on'))
        const box = await rectOf('[data-screen-box]')
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2

        // 1. modos: nasce no toque direto, com os dois chips à vista
        console.log('  "Toque direto" marcado e "Touchpad" não, ao abrir:', ok((await pressed('Toque direto')) === 'true' && (await pressed('Touchpad')) === 'false'))
        console.log('  nenhum ponteiro desenhado no toque direto:', ok((await pointer()) === null))
        await shot('celular-tela-controle-rapido-direto')

        // 2. fileira de teclas e combinações
        await tap('Teclado')
        await until(async () => (await evaluate(`document.activeElement?.getAttribute('aria-label')`)) === 'Digitar no PC', 3000)
        const aria = await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)`)
        console.log('  fileira: Esc Tab setas Delete / Ctrl+C Ctrl+V Ctrl+Z Ctrl+A Alt+Tab:', ok(['Esc', 'Tab', 'Seta para a esquerda', 'Seta para cima', 'Seta para baixo', 'Seta para a direita', 'Delete'].every((a) => aria.includes(a)) && [/Control mais C/, /Control mais V/, /Control mais Z/, /Control mais A/, /Alt mais Tab/].every((re) => aria.some((a) => re.test(a)))))
        await shot('celular-tela-controle-rapido-teclas')
        let n = lines().length
        await pressKey('Control mais C, copiar')
        let got = await newLines(n, 1)
        console.log('  Ctrl+C manda `k ctrl+c` (um comando só):', ok(got.length === 1 && got[0] === 'k ctrl+c'), got.join(' | '))
        n = lines().length
        await pressKey('Alt mais Tab, trocar de janela')
        got = await newLines(n, 1)
        console.log('  Alt+Tab manda `k alt+tab`:', ok(got[0] === 'k alt+tab'), got.join(' | '))
        n = lines().length
        await pressKey('Delete')
        got = await newLines(n, 1)
        console.log('  Del manda `k delete`:', ok(got[0] === 'k delete'), got.join(' | '))
        // "Mais teclas": o resto da lista, e Alt+F4 pede confirmação
        await tap('Mais teclas')
        await sleep(250)
        const more = await evaluate(`[...document.querySelectorAll('[data-key-row="more"] button')].map((b) => b.getAttribute('aria-label'))`)
        console.log('  "Mais teclas" abre Enter, Apagar, Home, End, Alt+F4, Ctrl+W...:', ok(['Enter', 'Apagar (Backspace)', 'Home', 'End', 'F5, atualizar', 'Alt mais F4, fechar a janela', 'Control mais W, fechar a aba'].every((a) => more.includes(a))), `${more.length} teclas`)
        await shot('celular-tela-controle-rapido-mais-teclas')
        n = lines().length
        await pressKey('Alt mais F4, fechar a janela')
        await sleep(500)
        console.log('  Alt+F4: o primeiro toque só pede "Confirmar?" e nada vai ao PC:', ok(lines().length === n && /Confirmar\?/.test((await viewer())?.text ?? '')))
        await shot('celular-tela-controle-rapido-confirmar')
        await pressKey('Alt mais F4, fechar a janela')
        got = await newLines(n, 1)
        console.log('  o segundo toque manda `k alt+f4`:', ok(got[0] === 'k alt+f4'), got.join(' | '))
        n = lines().length
        await pressKey('Control mais W, fechar a aba'); await sleep(400)
        console.log('  Ctrl+W também pede confirmação (nada foi ao PC):', ok(lines().length === n))
        await sleep(3300) // a confirmação some sozinha em 3 s
        console.log('  sem o segundo toque a confirmação some e nada é mandado:', ok(lines().length === n && !/Confirmar\?/.test((await viewer())?.text ?? '')))
        await tap('Teclado'); await sleep(300)

        // 3. modo Touchpad
        await tap('Touchpad')
        await sleep(400)
        console.log('  "Touchpad" marcado:', ok((await pressed('Touchpad')) === 'true' && (await pressed('Toque direto')) === 'false'))
        console.log('  o modo fica guardado só neste aparelho (notch.screen.mode.v1 = pad):', ok((await evaluate(`localStorage.getItem('notch.screen.mode.v1')`)) === 'pad'))
        const p0 = await pointer()
        console.log('  ponteiro desenhado na tela (ponta da seta):', ok(!!p0), JSON.stringify(p0))
        await shot('celular-tela-controle-rapido-touchpad')
        const img = await rectOf('[role="dialog"] img')
        // 3a. um dedo andando 100 px: o ponteiro desenhado anda 100 px NA HORA e o PC recebe só movimentos absolutos
        n = lines().length
        const reqBefore = await inputRequests()
        const steps = 24
        await dragOne(cx - 60, cy, 100, 0, steps, 8)
        const p1 = await pointer()
        console.log('  o ponteiro desenhado andou o que o dedo andou (~100 px) e não saiu do lugar na vertical:', ok(p0 && p1 && Math.abs(p1.left - p0.left - 100) <= 8 && Math.abs(p1.top - p0.top) <= 3), `dx ${p1 && p0 ? (p1.left - p0.left).toFixed(1) : '?'}`)
        got = await newLines(n, 1, 4000)
        await sleep(300)
        got = lines().slice(n)
        const moves = got.filter((l) => l.startsWith('m '))
        console.log('  o PC só recebeu movimentos (nenhum clique) e o último bate com o ponteiro desenhado:', ok(got.length > 0 && moves.length === got.length && Math.abs(frac(got.at(-1)).x - (p1.left - img.left) / img.width) <= 0.02), got.slice(-2).join(' | '))
        const reqs = (await inputRequests()) - reqBefore
        console.log(`  ${steps} movimentos viraram ${reqs} pedidos (juntados a cada 40 ms; um por movimento seria ${steps}):`, ok(reqs >= 1 && reqs < steps * 0.7), `${reqs} pedidos`)
        console.log('  entre dois cliques vale o último movimento: bem menos linhas `m` que movimentos:', ok(moves.length <= Math.ceil(steps * 0.7)), `${moves.length} linhas m`)
        // 3b. toque = clique onde o ponteiro está (sem ponto: o ponteiro do PC já foi levado até aqui)
        n = lines().length
        await tapAt(cx + 80, cy + 120)
        got = await newLines(n, 1)
        console.log('  um toque clica com o botão esquerdo, sem mover o ponteiro de novo (só `c l`):', ok(got.length === 1 && got[0] === 'c l'), got.join(' | '))
        console.log('  marca do clique desenhada no ponteiro:', ok((await evaluate(`document.querySelectorAll('.tap-ripple').length`)) >= 1))
        // 3c. dois dedos que tocam e soltam = botão direito
        n = lines().length
        await twoFingerTap(cx, cy + 40)
        got = await newLines(n, 1)
        console.log('  dois dedos tocando = clique direito (`c r`):', ok(got.length === 1 && got[0] === 'c r'), got.join(' | '))
        // 3d. dois dedos andando = rolagem, sem ponto no comando (rola onde o ponteiro do PC está)
        n = lines().length
        await twoFingerDrag(cx, cy - 40, 90)
        await sleep(400)
        got = lines().slice(n)
        const wheels = got.filter((l) => l.startsWith('w ')).map((l) => Number(l.slice(2)))
        console.log('  dois dedos descendo rolam (roda positiva, vários comandos) e sem linha `m` antes:', ok(wheels.length >= 2 && wheels.every((w) => w > 0) && !got.some((l) => l.startsWith('m '))), got.join(' | '))
        // 3e. segurar não faz nada no touchpad
        n = lines().length
        await tapAt(cx, cy, 800)
        await sleep(400)
        console.log('  segurar o dedo parado no touchpad não vira botão direito nem clica:', ok(lines().slice(n).length === 0), lines().slice(n).join(' | '))
        await shot('celular-tela-controle-rapido-touchpad-clicou')

        // 3f. com zoom a imagem acompanha o ponteiro
        const pinch = async (from, to, steps = 14) => {
          const at = (d) => [{ x: cx - d / 2, y: cy }, { x: cx + d / 2, y: cy }]
          await touch('touchStart', at(from)); await sleep(40)
          for (let i = 1; i <= steps; i++) { await touch('touchMove', at(from + ((to - from) * i) / steps)); await sleep(25) }
          await touch('touchEnd', [])
        }
        await pinch(60, 220); await sleep(500)
        const zoom = Number(await evaluate(`document.querySelector('[data-screen-box]')?.getAttribute('data-zoom') ?? '0'`))
        console.log('  pinça funciona com o touchpad ligado:', ok(zoom >= 1.5), `${zoom.toFixed(2)}×`)
        await dragOne(cx - 100, cy, 260, 0, 20, 12)
        await sleep(400)
        const pz = await pointer()
        const nbox = await rectOf('[data-screen-box]')
        console.log('  com zoom, mover o ponteiro até a borda leva a imagem junto (o ponteiro continua à vista):', ok(pz && pz.left >= nbox.left - 2 && pz.left <= nbox.left + nbox.width + 2 && pz.top >= nbox.top - 2 && pz.top <= nbox.top + nbox.height + 2), JSON.stringify(pz))
        await shot('celular-tela-controle-rapido-zoom')
        await evaluate(`[...document.querySelectorAll('button')].find((b) => /^Ajustar/.test(b.textContent))?.click()`); await sleep(300)

        // 4. volta ao toque direto: o toque leva o ponto junto de novo e o ponteiro desenhado some
        await tap('Toque direto')
        await sleep(300)
        console.log('  de volta ao "Toque direto": o ponteiro desenhado some e o modo guardado volta:', ok((await pointer()) === null && (await evaluate(`localStorage.getItem('notch.screen.mode.v1')`)) === 'direct'))
        const img2 = await rectOf('[role="dialog"] img')
        n = lines().length
        await tapAt(img2.left + img2.width * 0.25, img2.top + img2.height * 0.75)
        got = await newLines(n, 2)
        console.log('  toque direto manda mover e clicar (`m x y` e `c l`) como antes:', ok(!!frac(got[0]) && got[1] === 'c l'), got.join(' | '))
        console.log('  só o modo foi guardado no aparelho (nada de texto nem quadro):', ok(!(await evaluate(`JSON.stringify(localStorage)`)).includes('ctrl')))

        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))
        const errs = await evaluate('window.__errs')
        console.log('  nenhum erro na página durante a cena:', ok(Array.isArray(errs) && errs.length === 0), JSON.stringify(errs))
        await tap('Parar')
      } finally {
        await env.stop()
      }
    },
  }
}
