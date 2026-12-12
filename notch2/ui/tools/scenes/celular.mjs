// Cenas do Celular (parte 1): página Ajustes › Celular (desligado, ligando, pronto, QR, serve faltando, Tailscale parado, aparelhos, sem capacidade)
// e a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, dados temporários, Tailscale falso): pareia pelo #parear, mostra o estado, 401 revogado.
// Slot de preview 65 (parte 1), 66 (parte 2: celular-pedidos) e 68 (parte 3: celular-painel). Dados inventados (maquina.falsa.ts.net, dono@example.com). Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, sleep, iso, load, SETTINGS, SESSIONS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const VIEW = { w: 900, h: 420 }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const PAIR_URL = 'https://maquina.falsa.ts.net/#parear=Xk3pQ9vLz2mN8rTdA5bYcw'
  const dev = (id, name, minAgo) => ({ id, name, createdAt: iso(86400e3), seenAt: iso(minAgo * 60e3) })
  const msg = (state, o = {}) => ({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [], ...state }, ...o })
  const OFF = { type: 'phone', available: false, reason: 'off', state: null }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, w, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1.5 } })).data, 'base64'))
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const settingsFor = (enabled) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled } })

  async function openPhone(enabled, caps = {}) {
    await setView(VIEW)
    await load({ settings: settingsFor(enabled), sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await sleep(200)
    await click(VIEW.w / 2, 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    const nav = await evaluate(`(() => { const b = [...document.querySelectorAll('${NAV}')].find((e) => e.textContent.trim() === 'Celular'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!nav) return false
    await click(...nav); await sleep(400)
    return true
  }
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
  async function check(name) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of document.querySelector('[class*="grid-cols-[120px"]').querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        let clipped = false; for (let p = e.parentElement; p && p !== n; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY)) clipped = true }
        if (!clipped && (r.bottom > nb.bottom - 10 || r.right > nb.right - 10 || r.left < nb.left + 10)) out.push('perto da borda: ' + (e.textContent || e.tagName).trim().slice(0, 40));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    console.log(' ', name, r.length ? '\n    ' + r.join('\n    ') : 'ok')
  }
  const text = () => evaluate(`document.querySelector('[class*="grid-cols-[120px"] > div').innerText`)

  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

  return {
    'ajustes-celular': async () => {
      console.log('Ajustes › Celular')
      if (!(await openPhone(false, { phone: true }))) return console.log('  página Celular não achada')
      await host(OFF); await sleep(250)
      await shot('celular-ajustes-desligado', VIEW.w, VIEW.h); await check('desligado')
      console.log('  watch ligado ao abrir:', ok((await sent('phoneWatch')).some((m) => m.on === true)))

      await load({ settings: settingsFor(true), sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } })
      await click(VIEW.w / 2, 20, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(500); await clickText('Celular'); await sleep(400)
      await host({ type: 'phone', available: false, reason: 'starting', state: null }); await sleep(250)
      await shot('celular-ajustes-ligando', VIEW.w, VIEW.h); await check('ligando')

      await host(msg({})); await sleep(250)
      await shot('celular-ajustes-pronto', VIEW.w, VIEW.h); await check('pronto')
      const t1 = await text()
      console.log('  pronto: frase e botão:', ok(/Pronto: o celular chega pelo Tailscale/.test(t1) && /Conectar celular/.test(t1)))
      await clickText('Conectar celular'); await sleep(250)
      console.log('  Conectar celular manda phonePair start:', ok((await sent('phonePair')).some((m) => m.action === 'start')))

      await host(msg({ pairing: { url: PAIR_URL, expiresAt: new Date(Date.now() + 4 * 60e3 + 7e3).toISOString() } })); await sleep(400)
      await shot('celular-ajustes-qr', VIEW.w, VIEW.h); await check('QR')
      const qr = await evaluate(`(() => { const s = document.querySelector('svg[aria-label^="QR"]'); if (!s) return null; const r = s.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), paths: s.querySelectorAll('path').length } })()`)
      console.log('  QR na tela:', JSON.stringify(qr), ok(qr && qr.w >= 100 && qr.w === qr.h))
      console.log('  contagem:', ok(/Vale por mais [34]:\d\d/.test(await text())))
      await clickText('Cancelar'); await sleep(200)
      console.log('  Cancelar manda phonePair cancel:', ok((await sent('phonePair')).some((m) => m.action === 'cancel')))

      await host(msg({ serve: 'missing' })); await sleep(300)
      await shot('celular-ajustes-serve', VIEW.w, VIEW.h); await check('serve faltando')
      const cmd = await evaluate(`document.querySelector('code')?.innerText ?? ''`)
      console.log('  serve faltando: comando à mostra, sem Funnel:', ok(/serve --bg --https=443 http:\/\/127\.0\.0\.1:47630/.test(cmd) && !/funnel/i.test(cmd)))

      await host(msg({ tailscale: 'stopped', serve: 'missing' })); await sleep(250)
      await shot('celular-ajustes-parado', VIEW.w, VIEW.h); await check('Tailscale parado')
      console.log('  Tailscale parado: sem QR:', ok(/Tailscale desligado/.test(await text())))

      await host(msg({ tailscale: 'missing', serve: 'missing' })); await sleep(250)
      await shot('celular-ajustes-sem-tailscale', VIEW.w, VIEW.h); await check('sem Tailscale')
      console.log('  sem Tailscale: texto do painel ("fora da rede", não instalar na empresa):', ok(/fora da rede/.test(await text()) && /não instale o Tailscale/.test(await text())))

      await host(msg({ devices: [dev('0123456789abcdef', 'Xiaomi 2201123G', 1), dev('fedcba9876543210', 'Meu celular com um nome bem comprido mesmo', 190), dev('aaaaaaaaaaaaaaaa', 'iPad', 4000), dev('bbbbbbbbbbbbbbbb', 'Celular 4', 20), dev('cccccccccccccccc', 'Celular 5', 5)] })); await sleep(300)
      await shot('celular-ajustes-aparelhos', VIEW.w, VIEW.h); await check('5 aparelhos')
      await clickText('Desconectar'); await sleep(200)
      console.log('  Desconectar manda phoneForget com o id:', ok((await sent('phoneForget')).some((m) => m.id === '0123456789abcdef')))

      await host({ type: 'phone', available: false, reason: 'node', state: null }); await sleep(250)
      await shot('celular-ajustes-sem-node', VIEW.w, VIEW.h); await check('sem node')
      await host({ type: 'phone', available: false, reason: 'error', state: null }); await sleep(250)
      console.log('  erro da ponte em palavras:', ok(/porta 47630/.test(await text())))

      // sem a capacidade: a página some da coluna
      await openPhone(false, { phone: false })
      const labels = await evaluate(`[...document.querySelectorAll('${NAV}')].map((e) => e.textContent.trim())`)
      console.log('  sem a capacidade phone: página escondida:', ok(!labels.includes('Celular')), labels.join(','))
      await resetView()
    },

    'celular-pwa': async () => {
      console.log('PWA do celular (ponte real em 127.0.0.1, porta aleatória)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-pwa-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      fs.mkdirSync(paths.claude, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      fs.writeFileSync(path.join(paths.claude, 'a.json'), JSON.stringify({ estado: 'esperando', projeto: 'note-setup', titulo: 'Plano do celular' }))
      fs.writeFileSync(path.join(paths.claude, 'b.json'), JSON.stringify({ estado: 'trabalhando', projeto: 'systextil-hub', titulo: 'Corrigir o relatório de vendas com um título bem comprido para quebrar' }))
      fs.writeFileSync(path.join(paths.claude, 'c.json'), JSON.stringify({ estado: 'pronto', projeto: 'blog', titulo: '' }))
      const port = await freePort()
      const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
      const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100 })
      await bridge.refreshTailscale()
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } }) // o que o tailscale serve poria
        const phone = { width: 390, height: 780 }
        await call('Emulation.setDeviceMetricsOverride', { ...phone, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.mkdirSync(paths.requests, { recursive: true })
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/` })
        await sleep(800)
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pwa-sem-codigo.png'), Buffer.from(r.data, 'base64')))
        console.log('  sem código: pede o QR:', ok(/QR/.test(await evaluate('document.body.innerText'))))

        await call('Page.navigate', { url: 'about:blank' }); await sleep(200)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` })
        await sleep(900)
        const url1 = await evaluate('location.href')
        console.log('  código fora do endereço depois de abrir:', ok(!url1.includes(code) && !url1.includes('parear')))
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pwa-parear.png'), Buffer.from(r.data, 'base64')))
        await clickText('Conectar'); await sleep(1500)
        const token = await evaluate(`localStorage.getItem('notch.phone.token')`)
        console.log('  token guardado só neste aparelho:', ok(typeof token === 'string' && token.length === 43))
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pwa-estado.png'), Buffer.from(r.data, 'base64')))
        const body = await evaluate('document.body.innerText')
        console.log('  estado: sessões e Notch aberto:', ok(/note-setup/.test(body) && /systextil-hub/.test(body) && /aberto/.test(body)), JSON.stringify(body.slice(0, 60)))
        const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        console.log('  sem rolagem lateral:', ok(!overflow))

        // código reaproveitado
        await evaluate(`localStorage.removeItem('notch.phone.token')`)
        await call('Page.navigate', { url: 'about:blank' }); await sleep(200)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(700)
        await clickText('Conectar'); await sleep(900)
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pwa-codigo-usado.png'), Buffer.from(r.data, 'base64')))
        console.log('  código usado recusado em palavras:', ok(/vencido ou já usado/.test(await evaluate('document.body.innerText'))))

        // revogado: o aparelho some da ponte e a próxima consulta pede o QR de novo
        await evaluate(`localStorage.setItem('notch.phone.token', ${JSON.stringify(token)})`)
        const id = JSON.parse(fs.readFileSync(paths.devices, 'utf8')).devices[0].id
        fs.writeFileSync(path.join(paths.requests, 'f.json'), JSON.stringify({ action: 'forget', id }))
        await sleep(400)
        await call('Page.navigate', { url: 'about:blank' }); await sleep(200)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/` }); await sleep(1200)
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pwa-revogado.png'), Buffer.from(r.data, 'base64')))
        console.log('  revogado: "Conecte de novo pelo QR":', ok(/Conecte de novo pelo QR do notch/.test(await evaluate('document.body.innerText'))), '| token apagado:', ok((await evaluate(`localStorage.getItem('notch.phone.token')`)) === null))
        const manifest = await evaluate(`fetch('./manifest.webmanifest').then((r) => r.json()).then((j) => j.display + ' ' + j.icons.length)`)
        console.log('  manifest instalável:', manifest)
      } finally {
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      }
    },

    // Parte 2: pedidos do Claude na PWA (ponte real, hook simulado): Permitir, Negar, pergunta com opções, fila, terminal, sem resposta no PC
    'celular-pedidos': async () => {
      console.log('PWA do celular: pedidos do Claude (ponte real em 127.0.0.1, porta aleatória)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-pedidos-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      fs.mkdirSync(paths.claudeRequests, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      const port = await freePort()
      const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
      const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100 })
      await bridge.refreshTailscale()
      const request = (id, extra) => fs.writeFileSync(path.join(paths.claudeRequests, id + '.json'), JSON.stringify({ id, sessao: 's1', projeto: 'note-setup', conversa: 'Plano do celular', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'git push origin claude/celular-parte-2', tipo: 'comando', criado: new Date(Date.now() - 25e3).toISOString(), ...extra }))
      const answer = (id) => { try { return JSON.parse(fs.readFileSync(path.join(paths.claudeAnswers, id + '.json'), 'utf8')) } catch { return null } }
      const hookDeletes = (id) => { fs.rmSync(path.join(paths.claudeRequests, id + '.json'), { force: true }); fs.rmSync(path.join(paths.claudeAnswers, id + '.json'), { force: true }) }
      const pageText = () => evaluate('document.body.innerText')
      const pickOption = async (label) => {
        const at = await evaluate(`(() => { const b = [...document.querySelectorAll('[role="radio"],[role="checkbox"]')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        if (!at) return console.log('  opção não achada:', label)
        await click(...at); await sleep(150)
      }
      const fullShot = async (name) => {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(250)
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')))
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(150)
      }
      const geometry = async (name) => {
        const bad = await evaluate(`(() => { const out = []; for (const e of document.querySelectorAll('button,pre,p,legend,span')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push((e.textContent || e.tagName).trim().slice(0, 40)) } if (document.documentElement.scrollWidth > innerWidth + 1) out.push('rolagem lateral'); return [...new Set(out)].slice(0, 6) })()`)
        console.log(' ', name, bad.length ? '\n    ' + bad.join('\n    ') : 'ok')
      }
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        fs.writeFileSync(path.join(paths.claude, 'a.json'), JSON.stringify({ estado: 'esperando', projeto: 'note-setup', titulo: 'Plano do celular' }))
        request('s1-perm', { alvo: 'git push origin claude/celular-parte-2 && npm run build -- --mode production --emptyOutDir --logLevel verbose 2>&1 | tee build.log' })
        request('s1-perg', { ferramenta: 'AskUserQuestion', titulo: 'Usando AskUserQuestion', alvo: '{}', criado: new Date(Date.now() - 12e3).toISOString(), perguntas: [
          { pergunta: 'Qual banco usar nos testes?', cabecalho: 'Banco', multipla: false, opcoes: [{ rotulo: 'Oracle', descricao: 'o mesmo da produção, mais lento' }, { rotulo: 'Postgres', descricao: 'sobe rápido em container' }] },
          { pergunta: 'Quais extras ligar?', cabecalho: 'Extras', multipla: true, opcoes: [{ rotulo: 'Docker', descricao: '' }, { rotulo: 'CI', descricao: 'GitHub Actions' }, { rotulo: 'Cobertura', descricao: '' }] },
        ] })
        request('s1-fila', { ferramenta: 'Fila', tipo: 'fila', titulo: 'Rodar o próximo da fila agora?', alvo: 'Agora faz a parte 3: controlar o PC pelo celular', criado: new Date(Date.now() - 5e3).toISOString() })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar'); await sleep(1500)
        const text1 = await pageText()
        console.log('  três pedidos no topo, com o alvo:', ok(/Claude precisa de você \(3\)/.test(text1) && /git push origin/.test(text1) && /Qual banco usar/.test(text1) && /Rodar o próximo da fila/.test(text1)))
        await fullShot('celular-pedidos-lista'); await geometry('lista')

        await clickText('Permitir'); await sleep(900)
        console.log('  Permitir grava permitir:', ok(JSON.stringify(answer('s1-perm')) === '{"decisao":"permitir"}'))
        console.log('  cartão some na hora:', ok(!/git push origin/.test(await pageText())))
        hookDeletes('s1-perm')

        await pickOption('Postgres'); await pickOption('Docker'); await pickOption('Cobertura')
        await fullShot('celular-pedidos-pergunta'); await geometry('pergunta')
        await clickText('Responder'); await sleep(900)
        const a = answer('s1-perg')
        console.log('  pergunta vai por índice e volta com o texto do pedido:', ok(a && a.decisao === 'responder' && a.respostas['Qual banco usar nos testes?'] === 'Postgres' && a.respostas['Quais extras ligar?'] === 'Docker, Cobertura'), JSON.stringify(a))
        hookDeletes('s1-perg')

        await clickText('Agora não'); await sleep(900)
        console.log('  fila: Agora não grava negar:', ok(JSON.stringify(answer('s1-fila')) === '{"decisao":"negar"}'))
        hookDeletes('s1-fila')

        request('s2-term', { alvo: 'rm -rf node_modules', criado: new Date().toISOString() })
        await sleep(3500)
        await fullShot('celular-pedidos-permissao')
        await clickText('Responder no terminal'); await sleep(900)
        console.log('  Responder no terminal grava terminal:', ok(JSON.stringify(answer('s2-term')) === '{"decisao":"terminal"}'))
        hookDeletes('s2-term')

        request('s3-jogo', { alvo: 'echo oi', criado: new Date().toISOString() })
        fs.writeFileSync(paths.gameFlag, '')
        await sleep(3500)
        const t2 = await pageText()
        console.log('  Modo Jogo: sem botões, "Responda no PC":', ok(/Responda no PC/.test(t2) && !/Permitir/.test(t2)))
        await fullShot('celular-pedidos-modo-jogo')
        fs.rmSync(paths.gameFlag, { force: true })
        hookDeletes('s3-jogo')

        // alguém respondeu antes (notch): a ponte devolve 409 e o cartão some na leitura seguinte
        request('s4-corrida', { alvo: 'echo corrida', criado: new Date().toISOString() })
        await sleep(3500)
        fs.writeFileSync(path.join(paths.claudeAnswers, 's4-corrida.json'), '{"decisao":"negar"}')
        await clickText('Permitir'); await sleep(900)
        console.log('  respondido antes no notch: aviso em palavras:', ok(/Esse pedido já foi respondido ou terminou/.test(await pageText()) && JSON.stringify(answer('s4-corrida')) === '{"decisao":"negar"}'), '(a resposta do notch não é sobrescrita)')
        hookDeletes('s4-corrida')
        await sleep(3500)
        console.log('  sem pedidos: cartão de avisos e sessões:', ok(!/Claude precisa de você/.test(await pageText()) && /Avisos neste celular/.test(await pageText())))
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pedidos-vazio.png'), Buffer.from(r.data, 'base64')))
      } finally {
        clearInterval(beat)
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      }
    },

    // Parte 3: painel de todos os notes. Um note real (ponte em 127.0.0.1, a origem da PWA) e os outros simulados por um fetch falso no
    // navegador (o CSP da ponte só libera *.<tailnet>.ts.net, então dois 127.0.0.1 não conversam: a conversa real entre dois notes fica
    // para o roteiro real com a ponte-extra). Cobre: cards, detalhe com Conexão, adicionar (formato, rede, repetido), sem Tailscale, remover.
    'celular-painel': async () => {
      console.log('PWA do celular: painel de notes (1 ponte real + notes simulados)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-painel-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      fs.mkdirSync(paths.claudeRequests, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
      const port = await freePort()
      const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'avell.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
      const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
      const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100 })
      await bridge.refreshTailscale()
      const pageText = () => evaluate('document.body.innerText')
      const fullShot = async (name) => {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(250)
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')))
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(150)
      }
      const geometry = async (name) => {
        const bad = await evaluate(`(() => { const out = []; for (const e of document.querySelectorAll('button,pre,p,input,span,h1')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push((e.textContent || e.tagName).trim().slice(0, 40)) } if (document.documentElement.scrollWidth > innerWidth + 1) out.push('rolagem lateral'); return [...new Set(out)].slice(0, 6) })()`)
        console.log(' ', name, bad.length ? '\n    ' + bad.join('\n    ') : 'ok')
      }
      const typeInto = async (placeholder, value) => {
        await evaluate(`(() => { const all = [...document.querySelectorAll('input')]; const i = ${JSON.stringify(placeholder)} === '@last' ? all[all.length - 1] : all.find((e) => e.placeholder.includes(${JSON.stringify(placeholder)})) || all[0]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
        await sleep(150)
      }
      const fakeCalls = async () => (await evaluate('window.__fakeCalls || []')) ?? []
      // notes simulados (*.falsa.ts.net): o fetch da página responde por eles; um que não está na tabela = sem resposta
      const TOKEN_B = 'B'.repeat(43)
      const FAKES = {
        'thinkpad.falsa.ts.net': {
          state: { pc: { name: 'THINKPAD' }, notch: { alive: true }, gameMode: true, claude: { sessions: [{ project: 'systextil-hub', state: 'waiting', title: 'Revisar o PR' }, { project: 'blog', state: 'working', title: '' }], requests: [{ id: 'tp-1', project: 'systextil-hub', conversation: 'Revisar o PR', tool: 'Bash', title: 'Rodando comando', target: 'git push origin feature/relatorio', kind: 'permission', origin: 'terminal-vscode', createdAt: new Date(Date.now() - 30e3).toISOString(), answerable: true }] } },
          deviceStatus: 204,
        },
        'casa.falsa.ts.net': null,
        'visita.falsa.ts.net': { status: 403, json: { error: 'dono' } },
        'velho.falsa.ts.net': { status: 401, json: { error: 'token' } },
      }
      const script = `(() => {
        const fakes = ${JSON.stringify(FAKES)};
        const real = window.fetch.bind(window);
        window.fetch = (input, init = {}) => {
          const u = new URL(typeof input === 'string' ? input : input.url);
          if (!u.hostname.endsWith('.falsa.ts.net')) return real(input, init);
          window.__fakeCalls = window.__fakeCalls || [];
          window.__fakeCalls.push({ url: u.href, method: init.method || 'GET', auth: (init.headers || {}).Authorization || '' });
          const f = fakes[u.host];
          if (!f) return Promise.reject(new TypeError('Failed to fetch'));
          if ((init.method || 'GET') === 'DELETE') return Promise.resolve(new Response(null, { status: f.deviceStatus ?? 204 }));
          if (u.pathname === '/api/state') return Promise.resolve(f.state ? new Response(JSON.stringify(f.state), { status: 200 }) : new Response(JSON.stringify(f.json || {}), { status: f.status }));
          return Promise.resolve(new Response('{}', { status: 404 }));
        };
      })()`
      const installed = await call('Page.addScriptToEvaluateOnNewDocument', { source: script })
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        fs.writeFileSync(path.join(paths.claude, 'a.json'), JSON.stringify({ estado: 'trabalhando', projeto: 'note-setup', titulo: 'Painel de notes' }))
        // 1. o note real: parea pelo QR e cai no detalhe dele
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar'); await sleep(1500)
        const t1 = await pageText()
        console.log('  pareou pelo QR e abriu o detalhe do note:', ok(/‹ Painel/.test(t1) && /Conexão/.test(t1) && /Remover do painel/.test(t1)))
        const store1 = JSON.parse((await evaluate("localStorage.getItem('notch.panel.v1')")) || '{}')
        console.log('  note guardado com token só neste aparelho:', ok(store1.notes?.length === 1 && store1.notes[0].host === `127.0.0.1:${port}` && store1.notes[0].token.length === 43 && (await evaluate("localStorage.getItem('notch.phone.token')")) === null))
        await fullShot('celular-painel-detalhe-real'); await geometry('detalhe do note real')

        // 2. os outros notes entram na lista (gravados direto, como se tivessem sido adicionados) e a página recarrega
        const stamp = new Date().toISOString()
        const extra = (id, host, label) => ({ id, kind: 'tailnet', host, label, pcName: label.toUpperCase(), token: TOKEN_B, deviceId: '0123456789abcdef', deviceName: 'Xiaomi 2201123G', addedAt: stamp })
        store1.notes.push(extra('aaaa0002', 'thinkpad.falsa.ts.net', 'ThinkPad'), extra('aaaa0003', 'casa.falsa.ts.net', 'Casa'), extra('aaaa0004', 'visita.falsa.ts.net', 'Visita'), extra('aaaa0005', 'velho.falsa.ts.net', 'Desktop velho'))
        await evaluate(`localStorage.setItem('notch.panel.v1', ${JSON.stringify(JSON.stringify(store1))})`)
        fs.writeFileSync(path.join(paths.claudeRequests, 's1-perm.json'), JSON.stringify({ id: 's1-perm', sessao: 's1', projeto: 'note-setup', conversa: 'Painel de notes', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm run build', tipo: 'comando', criado: new Date().toISOString() }))
        await call('Page.navigate', { url: 'about:blank' }); await sleep(200)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/` }); await sleep(2200)
        const list = await pageText()
        console.log('  cinco cards: ok, fora de alcance, conta diferente, desconectado:', ok(/ThinkPad/.test(list) && /Fora de alcance \(desligado ou sem Tailscale\)/.test(list) && /Conta do Tailscale diferente/.test(list) && /Conecte de novo/.test(list) && /Casa/.test(list)))
        console.log('  card do note com pedido: "Claude precisa de você" e Modo Jogo:', ok(/Claude precisa de você/.test(list) && /Modo Jogo/.test(list)))
        const calls1 = await fakeCalls()
        console.log('  cada token só no endereço do próprio note:', ok(calls1.length >= 4 && calls1.every((c) => c.auth === `Bearer ${TOKEN_B}`) && calls1.every((c) => /\.falsa\.ts\.net/.test(c.url))))
        await fullShot('celular-painel-lista'); await geometry('lista')

        // 3. detalhe de um note de fora: sessões, pedido e Conexão
        await clickText('ThinkPad'); await sleep(1500)
        const t2 = await pageText()
        console.log('  detalhe do ThinkPad: pedido, sessões, Conexão:', ok(/git push origin feature\/relatorio/.test(t2) && /systextil-hub/.test(t2) && /thinkpad\.falsa\.ts\.net/.test(t2) && /Xiaomi 2201123G/.test(t2)))
        await fullShot('celular-painel-detalhe'); await geometry('detalhe do ThinkPad')

        // 4. adicionar: formato, outra tailnet, note que já existe
        await clickText('‹ Painel'); await sleep(500)
        await clickText('Adicionar note'); await sleep(500)
        await typeInto('parear', 'qualquer coisa'); await clickText('Continuar')
        console.log('  link fora do formato em palavras:', ok(/não é de um QR do notch/.test(await pageText())))
        await typeInto('parear', 'https://outra.rival.ts.net/#parear=Xk3pQ9vLz2mN8rTdA5bYcw'); await clickText('Continuar')
        console.log('  outra tailnet recusada:', ok(/outra tailnet/.test(await pageText())))
        await typeInto('parear', `http://127.0.0.1:${port}/#parear=Xk3pQ9vLz2mN8rTdA5bYcw`); await clickText('Continuar')
        console.log('  note que já está no painel: "Conectar de novo":', ok(/já está no painel/.test(await pageText()) && /Conectar de novo/.test(await pageText())))
        await fullShot('celular-painel-adicionar'); await geometry('adicionar')

        // 5. note sem Tailscale (PC da empresa)
        await typeInto('@last', 'ThinkPad da empresa')
        await clickText('Adicionar sem Tailscale'); await sleep(900)
        const t3 = await pageText()
        console.log('  note sem Tailscale entra no painel como fora da rede:', ok(/ThinkPad da empresa/.test(t3) && /Sem Tailscale \(PC da empresa\)/.test(t3)))
        await clickText('ThinkPad da empresa'); await sleep(500)
        await fullShot('celular-painel-sem-tailscale'); await geometry('detalhe sem Tailscale')
        console.log('  detalhe sem conexão (sem Conexão, sem avisos):', ok(/não instale o Tailscale/.test(await pageText()) && !/Conexão/.test(await pageText())))
        await clickText('Remover do painel'); await sleep(600)
        console.log('  remover o note sem Tailscale: só local, sem chamada:', ok(!/ThinkPad da empresa/.test(await pageText()) && (await fakeCalls()).every((c) => c.method !== 'DELETE')))

        // 6. remover do painel: note que responde (DELETE e some) e note sem resposta (some só daqui, com aviso)
        await clickText('ThinkPad'); await sleep(1200)
        await clickText('Remover do painel'); await sleep(300)
        await clickText('Remover'); await sleep(900)
        const t4 = await pageText()
        const deletes = (await fakeCalls()).filter((c) => c.method === 'DELETE')
        console.log('  Remover do painel: DELETE /api/device no note e sai da lista, sem aviso de desconectar no PC:', ok(deletes.length === 1 && deletes[0].url === 'https://thinkpad.falsa.ts.net/api/device' && !/ThinkPad/.test(t4) && !/Desconecte também/.test(t4)))
        await clickText('Casa'); await sleep(800)
        await clickText('Remover do painel'); await sleep(300)
        await clickText('Remover'); await sleep(1500)
        const t5 = await pageText()
        console.log('  note sem resposta: some daqui e avisa para desconectar nos Ajustes do PC:', ok(/Desconecte também em Ajustes › Celular do PC/.test(t5) && !/^Casa$/m.test(t5)))
        await fullShot('celular-painel-removido')

        // 7. o note real: Remover do painel esvazia o aparelhos.json da ponte
        const label = (await evaluate("JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].label")) || ''
        await clickText(label); await sleep(1000)
        await clickText('Remover do painel'); await sleep(300)
        await clickText('Remover'); await sleep(1200)
        const devices = JSON.parse(fs.readFileSync(paths.devices, 'utf8')).devices
        console.log('  Remover do painel no note real: aparelho sai do aparelhos.json:', ok(devices.length === 0))
      } finally {
        clearInterval(beat)
        await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: installed.identifier })
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      }
    },
  }
}
