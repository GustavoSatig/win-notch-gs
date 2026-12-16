// Cenas dos atalhos do celular (Celular › Atalhos). Escrita sem rodar: a orquestradora roda com PREVIEW_SLOT=85.
//   ajustes-atalhos     Ajustes › Atalhos: lista e editor (nome, ícone, passos, aviso de regra) nas capacidades ligadas e a página escondida sem elas
//   celular-atalhos     PWA: botões dos atalhos, confirmação do Modo Jogo, andamento "passo N de M" e o erro de "ocupado" (ponte real + host falso)
//   notch-atalho-cartao notch: cartão "Atalho do celular: <nome>" nos dois modos
// Dados inventados. A cena do celular precisa do build da PWA (ui\dist\phone). Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

  const SHORTCUTS = [
    { id: 'aaaa1111', name: 'Modo trabalho', icon: 'briefcase', steps: [{ action: 'sound.volume', value: 20 }, { action: 'app.open', value: 'AppIdFalso1' }, { action: 'wait', value: 2 }, { action: 'power.balanced', value: null }] },
    { id: 'bbbb2222', name: 'Hora de jogar', icon: 'gamepad', steps: [{ action: 'avell.turbo', value: null }, { action: 'game.on', value: null }] },
    { id: 'cccc3333', name: 'Sair de casa', icon: 'moon', steps: [{ action: 'sound.volume', value: 0 }, { action: 'windows.lock', value: null }] },
  ]

  const VIEW = { w: 900, h: 460 }
  const NOTCH = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const shot = async (name, w, h, y = 0) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y, width: w, height: h, scale: 1.5 } })).data, 'base64'))
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
  const NAV = '[class*="grid-cols-[120px"] > nav > button'

  // ---- PWA: ponte de verdade + host falso (state.get, shortcuts.list, shortcut.run) ----
  async function bootBridge() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) return null
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-atalhos-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers, paths.usage]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const received = []
    const pc = { cpu: 17, ram: 52, bateria: { pct: 81, tomada: true, carregando: true }, volume: 35, mudo: false, microfoneMudo: false, energia: null, avell: null, jogoOcupado: false, energiaPendente: null, atalho: null }
    let run = null // { id, passo, total, fim }
    const timers = []
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          if (!['state.get', 'shortcuts.list'].includes(req.acao)) received.push(req)
          let answer = { ok: true, erro: null, resultado: null }
          if (req.acao === 'state.get') answer.resultado = { ...pc, atalho: run ? { id: run.id, passo: run.passo, total: run.total, erro: null, fim: !!run.fim } : null }
          else if (req.acao === 'shortcuts.list') answer.resultado = { atalhos: SHORTCUTS.map((s) => ({ id: s.id, nome: s.name, icone: s.icon, confirmar: s.steps.some((p) => p.action === 'game.on' || p.action === 'windows.lock') })) }
          else if (req.acao === 'shortcut.run') {
            if (run && !run.fim) answer = { ok: false, erro: 'ocupado', resultado: null }
            else {
              const s = SHORTCUTS.find((x) => x.id === req.valor)
              run = { id: s.id, passo: 1, total: s.steps.length, fim: false }
              for (let i = 2; i <= s.steps.length; i++) timers.push(setTimeout(() => { run.passo = i }, (i - 1) * 2500))
              timers.push(setTimeout(() => { run.fim = true }, s.steps.length * 2500))
              timers.push(setTimeout(() => { run = null }, s.steps.length * 2500 + 5000))
            }
          }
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
      // outro aparelho começou um atalho: o host passa a responder "ocupado"
      busyNow: () => { timers.forEach(clearTimeout); timers.length = 0; run = { id: 'externo', passo: 1, total: 4, fim: false } },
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
  const tapText = async (label) => {
    const find = `(() => [...document.querySelectorAll('button')].find((e) => e.textContent.includes(${JSON.stringify(label)}) && e.getBoundingClientRect().width && !e.disabled))()`
    await evaluate(`(${find})?.scrollIntoView({ block: 'center' })`); await sleep(250)
    const at = await evaluate(`(() => { const b = ${find}; if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!at) { console.log('  botão não achado ou desligado:', label); return false }
    await click(at[0], at[1]); return true
  }

  const settingsWith = (shortcuts) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, shortcuts })
  const openPage = async (label) => {
    await openAjustes(); await sleep(500)
    const nav = await evaluate(`(() => { const b = [...document.querySelectorAll('${NAV}')].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!nav) return false
    await click(...nav); await sleep(400)
    return true
  }

  return {
    'ajustes-atalhos': async () => {
      console.log('Ajustes › Celular › Atalhos')
      await call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
      try {
        await load({ settings: settingsWith(SHORTCUTS), sessions: [SESSIONS[1]], placement: NOTCH })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { shortcuts: true, phone: true } })
        await sleep(300)
        const found = await openPage('Celular')
        console.log('  página "Celular" na navegação (Atalhos é aba dela, não item da coluna):', ok(found && !(await evaluate(`[...document.querySelectorAll('${NAV}')].some((e) => e.textContent.trim() === 'Atalhos')`))))
        if (!found) return
        await evaluate(`document.querySelector('[data-settings-pane] [data-settings-tab="shortcuts"]')?.click()`); await sleep(400)
        console.log('  aba Atalhos ao lado de Conexão e Tela:', ok((await evaluate(`[...document.querySelectorAll('[data-settings-pane] [data-settings-tab]')].map((b) => b.textContent.trim()).join()`)) === 'Conexão,Tela,Atalhos'))
        const t = await evaluate('document.querySelector(\'[class*="grid-cols-[120px"]\').innerText')
        console.log('  lista com os 3 atalhos:', ok(/Modo trabalho/.test(t) && /Hora de jogar/.test(t) && /Sair de casa/.test(t)))
        await shot('atalhos-ajustes-lista', VIEW.w, VIEW.h)
        await clickText('Hora de jogar'); await sleep(300)
        const t2 = await evaluate('document.querySelector(\'[class*="grid-cols-[120px"]\').innerText')
        console.log('  editor mostra os passos (Avell e Modo Jogo):', ok(/Modo Jogo/i.test(t2)))
        await shot('atalhos-ajustes-editor', VIEW.w, VIEW.h)
        await clickText('Passo'); await sleep(300)
        await shot('atalhos-ajustes-passo', VIEW.w, VIEW.h)
        // sem a capacidade a página some
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { shortcuts: false, phone: true } }); await sleep(300)
        await clickText('Celular', NAV); await sleep(300)
        const hidden = await evaluate(`![...document.querySelectorAll('[data-settings-pane] [data-settings-tab]')].some((e) => e.dataset.settingsTab === 'shortcuts')`)
        console.log('  sem a capacidade "shortcuts" a aba Atalhos some:', ok(hidden))
        const saves = await sent('notchConfigSave')
        console.log('  gravações enviadas (só com atalho válido):', saves.length)
      } finally {
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
      }
    },

    'celular-atalhos': async () => {
      console.log('PWA do celular: atalhos (botões, confirmação, andamento, ocupado)')
      const b = await bootBridge()
      if (!b) return console.log('  dist/phone não existe: rode npm run build')
      try {
        await click(195, 400)
        if (await evaluate(`[...document.querySelectorAll('button')].some((e) => e.textContent.trim() === 'Conectar')`)) await tapText('Conectar')
        // os atalhos moram na aba Controle do note
        await until(async () => evaluate(`[...document.querySelectorAll('nav[aria-label="Seções do note"] button')].some((e) => e.textContent.includes('Controle'))`), 10000)
        await evaluate(`[...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes('Controle'))?.click()`); await sleep(400)
        await until(async () => /Atalhos/.test(await pageText()) && /Modo trabalho/.test(await pageText()), 10000)
        const t1 = await pageText()
        console.log('  seção "Atalhos" com os 3 botões:', ok(/Modo trabalho/.test(t1) && /Hora de jogar/.test(t1) && /Sair de casa/.test(t1)))
        await fullShot('celular-atalhos-botoes')
        // atalho comum: roda direto e mostra o andamento
        await tapText('Modo trabalho'); await sleep(600)
        console.log('  tocar manda shortcut.run só com o id:', ok(b.received.some((r) => r.acao === 'shortcut.run' && r.valor === 'aaaa1111' && !JSON.stringify(r).includes('trabalho'))))
        await until(async () => /passo 2 de 4/.test(await pageText()), 9000)
        console.log('  andamento "passo 2 de 4":', ok(/passo 2 de 4/.test(await pageText())))
        await fullShot('celular-atalhos-andamento')
        // com um atalho rodando, os outros botões ficam desligados
        console.log('  durante o andamento os outros botões ficam desligados:', ok(await evaluate(`[...document.querySelectorAll('button')].filter((e) => e.textContent.includes('Sair de casa')).every((e) => e.disabled)`)))
        await until(async () => !/passo \d de 4/.test(await pageText()), 16000)
        console.log('  depois de terminar o andamento some:', ok(!/passo \d de 4/.test(await pageText())))
        // atalho com bloqueio do Windows pede confirmação; se outro aparelho já estiver rodando um atalho, o PC responde "ocupado"
        await tapText('Sair de casa'); await sleep(300)
        const confirmShown = /Rodar/.test(await pageText())
        console.log('  atalho com bloqueio do Windows pede confirmação:', ok(confirmShown))
        if (confirmShown) {
          await fullShot('celular-atalhos-confirmar')
          b.busyNow()
          await sleep(1200)
          await tapText('Rodar'); await sleep(900)
          console.log('  durante outro atalho o PC diz que está ocupado:', ok(/Outro atalho já está rodando/.test(await pageText())))
          await fullShot('celular-atalhos-ocupado')
        }
        const allowed = new Set(['shortcut.run'])
        console.log('  o host só recebeu shortcut.run:', ok(b.received.every((r) => allowed.has(r.acao))))
      } finally {
        await b.stop()
      }
    },

    'notch-atalho-cartao': async () => {
      console.log('Notch: cartão do atalho rodando pelo celular')
      await call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
      try {
        // Modo Notch
        await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' } }, sessions: [SESSIONS[1]], placement: NOTCH })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { shortcuts: true } })
        await sleep(300)
        await host({ type: 'shortcutRun', name: 'Modo trabalho', total: 4 }); await sleep(500)
        const t = await evaluate(`document.querySelector('[data-shortcut-run]')?.innerText ?? null`)
        console.log('  cartão com "Atalho do celular" e o nome:', ok(/Atalho do celular/.test(t ?? '') && /Modo trabalho/.test(t ?? '')), JSON.stringify(t))
        await shot('atalhos-cartao-notch', VIEW.w, 90)
        await sleep(3600)
        console.log('  some sozinho depois de 3 s:', ok((await evaluate(`!!document.querySelector('[data-shortcut-run]')`)) === false))
        // Modo Dock
        await load({ settings: { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' } }, sessions: [SESSIONS[1]], placement: DOCK })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { shortcuts: true } })
        await sleep(300)
        await host({ type: 'shortcutRun', name: 'Modo trabalho', total: 4 }); await sleep(500)
        console.log('  no Dock o cartão também aparece:', ok(!!(await evaluate(`!!document.querySelector('[data-shortcut-run]')`))))
        await shot('atalhos-cartao-dock', VIEW.w, 110, VIEW.h - 110)
      } finally {
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
      }
    },
  }
}
