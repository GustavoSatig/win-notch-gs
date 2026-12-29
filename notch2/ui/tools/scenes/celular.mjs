// Cenas do Celular (parte 1): página Ajustes › Celular (desligado, ligando, pronto, QR, serve faltando, Tailscale parado, aparelhos, sem capacidade)
// e a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, dados temporários, Tailscale falso): pareia pelo #parear, mostra o estado, 401 revogado.
// Slot de preview 65 (parte 1), 66 (parte 2: celular-pedidos), 68 (parte 3: celular-painel) e 69 (parte 4: celular-controle). Dados inventados (maquina.falsa.ts.net, dono@example.com). Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, openAjustes, sleep, iso, load, SETTINGS, SESSIONS } = ctx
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
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { tailscale: false, ...caps } })   // sem a chave do Tailscale: estas cenas são da ponte (a chave tem a cena própria tailscale)
    await sleep(200)
    await openAjustes(); await sleep(500)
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
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true, tailscale: false } })
      await openAjustes(); await sleep(500); await clickText('Celular'); await sleep(400)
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

      await host(msg({ devices: [{ ...dev('0123456789abcdef', 'Xiaomi 2201123G', 1), push: 'on' }, { ...dev('fedcba9876543210', 'Meu celular com um nome bem comprido mesmo', 190), push: 'lost' }, { ...dev('aaaaaaaaaaaaaaaa', 'iPad', 4000), push: 'off' }, dev('bbbbbbbbbbbbbbbb', 'Celular 4', 20), dev('cccccccccccccccc', 'Celular 5', 5)] })); await sleep(300)
      await shot('celular-ajustes-aparelhos', VIEW.w, VIEW.h); await check('5 aparelhos')
      console.log('  avisos de cada aparelho: ligados, perdidos (abra o app) e desligados:', ok(/avisos ligados/.test(await text()) && /avisos perdidos: abra o app no celular/.test(await text()) && /avisos desligados/.test(await text())))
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
      fs.writeFileSync(path.join(paths.claude, 'b.json'), JSON.stringify({ estado: 'trabalhando', projeto: 'meu-projeto', titulo: 'Corrigir o relatório de vendas com um título bem comprido para quebrar' }))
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
        const token = await evaluate(`(JSON.parse(localStorage.getItem('notch.panel.v1') || '{}').notes || [])[0]?.token ?? null`)
        console.log('  token guardado só neste aparelho:', ok(typeof token === 'string' && token.length === 43))
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, 'celular-pwa-estado.png'), Buffer.from(r.data, 'base64')))
        const body = await evaluate('document.body.innerText')
        console.log('  estado: sessões e Notch aberto:', ok(/note-setup/.test(body) && /meu-projeto/.test(body) && /aberto/.test(body)), JSON.stringify(body.slice(0, 60)))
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
        console.log('  revogado: "Conecte de novo pelo QR":', ok(/Conecte de novo pelo QR/.test(await evaluate('document.body.innerText'))), '| token apagado:', ok((await evaluate(`localStorage.getItem('notch.phone.token')`)) === null))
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
        request('s1-perm', { titulo: 'Subir a branch e gerar o build', alvo: 'git push origin claude/celular-parte-2 && npm run build -- --mode production --emptyOutDir --logLevel verbose 2>&1 | tee build.log' })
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
        // nomes em português no lugar dos técnicos: "Rodar comando" (com a descrição do comando embaixo) e "Pergunta do Claude"
        console.log('  títulos em português, sem "Usando AskUserQuestion" nem "Bash":', ok(/Rodar comando/.test(text1) && /Subir a branch e gerar o build/.test(text1) && /Pergunta do Claude/.test(text1) && !/Usando AskUserQuestion/.test(text1) && !/\bBash\b/.test(text1)))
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

        // conector MCP (<servidor>: <ação>) e edição de arquivo; no painel, o card do note ganha "Responder" e abre direto no pedido
        request('s5-mcp', { ferramenta: 'mcp__claude-in-chrome__navigate', titulo: 'Usando claude-in-chrome', alvo: '{"url":"https://example.com"}', criado: new Date().toISOString() })
        request('s5-edit', { ferramenta: 'Edit', titulo: 'Editando phone-logic.ts', alvo: 'phone-logic.ts', criado: new Date().toISOString() })
        await sleep(3500)
        const text3 = await pageText()
        console.log('  conector MCP e edição em português:', ok(/claude in chrome: navigate/.test(text3) && /Editar arquivo/.test(text3) && !/Usando claude-in-chrome/.test(text3)))
        await fullShot('celular-pedidos-conector')
        await clickText('Voltar ao painel'); await sleep(1200)
        const card = await pageText()
        console.log('  card do note: "Claude precisa de você (2)" e botão Responder:', ok(/Claude precisa de você \(2\)/.test(card) && /Responder/.test(card)))
        await fullShot('celular-pedidos-card'); await geometry('card do painel')
        await clickText('Responder'); await sleep(1200)
        const opened = await evaluate(`!!document.querySelector('section[aria-label="Pedidos do Claude"] [class*="ring-emerald-400/70"]')`)
        console.log('  Responder leva ao detalhe, com o pedido destacado:', ok(opened))
        hookDeletes('s5-mcp'); hookDeletes('s5-edit')
        await sleep(3500)
        const semPedidos = !/Claude precisa de você/.test(await pageText())
        await evaluate(`[...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes('Ajustes'))?.click()`); await sleep(400)
        console.log('  sem pedidos: sessões na aba Agora e cartão de avisos na aba Ajustes:', ok(semPedidos && /Avisos neste celular/.test(await pageText())))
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
    // para o roteiro real com a ponte-extra). Cobre: cards, origem fora (cópia do app e último estado visto), detalhe com Conexão, adicionar (formato, rede, repetido), sem Tailscale, remover.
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
      // `let`: a cena "origem fora" para esta ponte (o note onde o app foi aberto, "o Avell desligado") e sobe outra na mesma porta
      let bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100 })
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
      /** Abas do detalhe de um note (barra de baixo): Agora, Controle, Apps, Tela, Energia, Ajustes */
      const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(300) }
      /** Espera o texto da página bater com `test` (a consulta do painel roda a cada 5 s, a de note fora de alcance a cada 15 s) */
      const waitText = async (test, ms) => {
        for (let t = 0; t < ms; t += 500) { if (test.test(await pageText())) return true; await sleep(500) }
        return test.test(await pageText())
      }
      // notes simulados (*.falsa.ts.net): o fetch da página responde por eles; um que não está na tabela = sem resposta
      const TOKEN_B = 'B'.repeat(43)
      const FAKES = {
        'thinkpad.falsa.ts.net': {
          state: { pc: { name: 'THINKPAD' }, notch: { alive: true }, gameMode: true, claude: { sessions: [{ project: 'meu-projeto', state: 'waiting', title: 'Revisar o PR' }, { project: 'blog', state: 'working', title: '' }], requests: [{ id: 'tp-1', project: 'meu-projeto', conversation: 'Revisar o PR', tool: 'Bash', title: 'Rodando comando', target: 'git push origin feature/relatorio', kind: 'permission', origin: 'terminal-vscode', createdAt: new Date(Date.now() - 30e3).toISOString(), answerable: true }] } },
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
        console.log('  primeiro pareamento num endereço novo: dica do outro painel:', ok(/Tem outro painel\? No app antigo: Painel › Levar o painel para outro endereço/.test(await pageText())))
        await fullShot('celular-painel-parear-dica')
        await clickText('Conectar'); await sleep(1500)
        await goTab('Ajustes')
        const t1 = await pageText()
        console.log('  pareou pelo QR e abriu o detalhe do note (Conexão na aba Ajustes):', ok(/‹ Painel/.test(t1) && /Conexão/.test(t1) && /Remover do painel/.test(t1)))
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
        console.log('  cinco cards: ok, fora de alcance, conta diferente, desconectado:', ok(/ThinkPad/.test(list) && /Fora de alcance \(desligado ou sem Tailscale\)|Reconectando…/.test(list) && /Conta do Tailscale diferente/.test(list) && /Conecte de novo/.test(list) && /Casa/.test(list)))
        console.log('  card do note com pedido: "Claude precisa de você" e Modo Jogo:', ok(/Claude precisa de você/.test(list) && /Modo Jogo/.test(list)))
        const calls1 = await fakeCalls()
        console.log('  cada token só no endereço do próprio note:', ok(calls1.length >= 4 && calls1.every((c) => c.auth === `Bearer ${TOKEN_B}`) && calls1.every((c) => /\.falsa\.ts\.net/.test(c.url))))
        await fullShot('celular-painel-lista'); await geometry('lista')

        // 2b. origem fora: a ponte que serve o app (o note onde ele foi instalado) desliga, como o Avell desligado. O app guardou a cópia do
        // service worker e o último estado visto: reabre sem a origem, o card dela diz "Fora de alcance · visto há …", a faixa avisa, os outros
        // notes seguem; ao voltar a ponte (mesma porta, mesmos aparelhos) tudo se atualiza sozinho
        const originLabel = (await evaluate("JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].label")) || ''
        const originId = await evaluate("JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].id")
        const seenRaw = (await evaluate("localStorage.getItem('notch.panel.seen.v1')")) || ''
        console.log('  último estado visto guardado, só com números (sem texto de sessão nem token):', ok(!!JSON.parse(seenRaw || '{}').seen?.[originId] && !/token|title|project|note-setup|Painel de notes/i.test(seenRaw)))
        const cacheInfo = await evaluate(`(async () => { const out = []; for (const name of await caches.keys()) { const c = await caches.open(name); out.push({ name, urls: (await c.keys()).map((r) => new URL(r.url).pathname) }) } return out })()`)
        console.log('  cópia do app guardada (HTML, JS, CSS, ícones, manifesto), sem nada de /api:', ok(cacheInfo.length === 1 && /^notch-shell-[a-f0-9]{12}$/.test(cacheInfo[0].name) && cacheInfo[0].urls.includes('/') && cacheInfo[0].urls.some((u) => /^\/assets\/.*\.js$/.test(u)) && cacheInfo[0].urls.some((u) => /\.css$/.test(u)) && cacheInfo[0].urls.includes('/manifest.webmanifest') && !cacheInfo[0].urls.some((u) => u.startsWith('/api'))), cacheInfo[0]?.name ?? '')
        bridge.stop()
        await sleep(600)
        const down = await waitText(/Sem conexão com/, 12000)
        const listDown = await pageText()
        console.log('  ponte de origem parada: card "Fora de alcance · visto há …" e a faixa "Sem conexão com <origem>":', ok(down && new RegExp(`Fora de alcance · visto (agora|há \\d+ s|há \\d+ min): notch aberto, 1 trabalhando`).test(listDown) && listDown.includes(`Sem conexão com ${originLabel}`) && /cópia guardada/.test(listDown)))
        console.log('  os outros notes seguem normais (ThinkPad ok, Modo Jogo, pedido):', ok(/Claude precisa de você/.test(listDown) && /Modo Jogo/.test(listDown)))
        await fullShot('celular-painel-origem-fora'); await geometry('origem fora')
        // reabrir o app com a origem desligada: o service worker entrega o HTML, o JS e o CSS da cópia
        const navigated = await call('Page.navigate', { url: `http://127.0.0.1:${port}/` })
        await sleep(2500)
        const reopened = await pageText()
        console.log('  app reaberto com a origem desligada (da cópia guardada):', ok(!navigated.errorText && /Adicionar note/.test(reopened) && /ThinkPad/.test(reopened)), navigated.errorText ?? '')
        console.log('  reaberto, o card de origem já mostra o último estado visto:', ok(await waitText(/Fora de alcance · visto há \d+ (s|min): notch aberto/, 8000)))
        console.log('  faixa de novo e os outros notes seguem normais:', ok(/Sem conexão com/.test(await pageText()) && /git push|Claude precisa de você/.test(await pageText())))
        await fullShot('celular-painel-origem-fora-reaberto')
        // a ponte volta: o card e a faixa se atualizam sozinhos (nova tentativa a cada 15 s com a tela visível)
        bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100 })
        await bridge.refreshTailscale()
        const back = await waitText(/^(?![\s\S]*Sem conexão com)[\s\S]*Adicionar note/, 30000)
        console.log('  ponte de volta: a faixa some e o card volta ao estado ao vivo, sozinho:', ok(back && !/Fora de alcance · visto/.test(await pageText()) && /Notch aberto/i.test(await pageText())))
        await fullShot('celular-painel-origem-volta')

        // 3. detalhe de um note de fora: sessões, pedido e Conexão
        await clickText('ThinkPad'); await sleep(1500)
        const t2a = await pageText()
        await goTab('Ajustes')
        const t2 = t2a + '\n' + (await pageText())
        console.log('  detalhe do ThinkPad: pedido, sessões (aba Agora), Conexão (aba Ajustes):', ok(/git push origin feature\/relatorio/.test(t2) && /meu-projeto/.test(t2) && /thinkpad\.falsa\.ts\.net/.test(t2) && /Xiaomi 2201123G/.test(t2)))
        await fullShot('celular-painel-detalhe'); await geometry('detalhe do ThinkPad')
        await goTab('Agora'); await fullShot('celular-painel-detalhe-agora')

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

        // 5b. levar o painel para outro endereço: o link com o pacote cifrado no fragmento e a importação no endereço novo. O endereço novo é uma
        // segunda ponte em outra porta de 127.0.0.1 (outra origem = painel vazio, como abrir o app pelo endereço do ThinkPad). Os notes de
        // *.falsa.ts.net são de outra tailnet que 127.0.0.1 e ficam de fora; o note real não responde de outra origem (CORS só vale na tailnet): entra "sem conferir".
        const port2 = await freePort()
        const base2 = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-painel2-'))
        const paths2 = phonePaths({ env: { NOTCH_DATA_DIR: base2 }, dist })
        fs.mkdirSync(paths2.claudeRequests, { recursive: true })
        fs.writeFileSync(paths2.heartbeat, '')
        const beat2 = setInterval(() => fs.writeFileSync(paths2.heartbeat, ''), 1000)
        const exec2 = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port2}` } } } } }) })
        const bridge2 = await startBridge({ paths: paths2, port: port2, exec: exec2, exe: 'falso', onExit: () => {}, tickMs: 100 })
        await bridge2.refreshTailscale()
        try {
          const realToken = JSON.parse((await evaluate("localStorage.getItem('notch.panel.v1')")) || '{}').notes[0].token
          const listNow = await pageText()
          console.log('  rodapé do painel: "Levar o painel para outro endereço":', ok(/Levar o painel para outro endereço/.test(listNow)))
          await clickText('Levar o painel para outro endereço'); await sleep(600)
          const carryText = await pageText()
          console.log('  tela de levar: destinos do painel, outro endereço, validade de 10 minutos, não enviar a ninguém:', ok(/Levar o painel para outro endereço/.test(carryText) && /ThinkPad/.test(carryText) && /Outro endereço/.test(carryText) && /10 minutos/.test(carryText) && /não envie a ninguém/.test(carryText)))
          await fullShot('celular-painel-levar'); await geometry('levar o painel')
          await clickText('Outro endereço'); await sleep(300)
          await typeInto('maquina.tail1234.ts.net', 'https://outra.rival.ts.net/'); await clickText('Gerar link'); await sleep(300)
          console.log('  destino de outra tailnet recusado em palavras:', ok(/outra tailnet/.test(await pageText())))
          await typeInto('maquina.tail1234.ts.net', `127.0.0.1:${port2}`); await clickText('Gerar link'); await sleep(900)
          const made = await pageText()
          console.log('  link pronto: validade, "Copiar link" e "Abra no Chrome deste celular":', ok(/Link pronto · vale até \d\d:\d\d/.test(made) && /Copiar link/.test(made) && /Abra no Chrome deste celular/.test(made)))
          console.log('  o link não aparece na tela (só se copiar falhar):', ok(!/#painel=/.test(made)))
          await evaluate(`(() => { window.__copied = ''; Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async (t) => { window.__copied = t } }) })()`)
          await clickText('Copiar link'); await sleep(400)
          const copied = (await evaluate('window.__copied')) || ''
          console.log('  copiou o link inteiro: fragmento com pacote e chave, nenhum token em claro:', ok(copied.startsWith(`http://127.0.0.1:${port2}/#painel=`) && /&k=[A-Za-z0-9_-]{43}$/.test(copied) && !copied.includes(realToken) && !copied.includes(TOKEN_B) && /Link copiado/.test(await pageText())))
          await fullShot('celular-painel-link-pronto'); await geometry('link pronto')

          // abre o link no endereço novo: o fragmento sai do endereço na hora, a tela mostra os notes e a conferência de cada um
          await call('Page.navigate', { url: copied })
          await waitText(/Importar 1 note|Nada novo para importar/, 12000)
          const hashAfter = await evaluate('location.hash')
          const imp = await pageText()
          console.log('  link aberto no endereço novo: fragmento limpo do endereço na hora:', ok(hashAfter === '' && /Levar o painel para cá/.test(imp)))
          console.log('  mostra o note real (sem resposta de outra origem: entra sem conferir) e os de outra tailnet ficam de fora:', ok(new RegExp(`127\\.0\\.0\\.1:${port}`).test(imp) && /Sem resposta agora/.test(imp) && /4 notes de outra tailnet ficaram de fora/.test(imp) && /Importar 1 note/.test(imp)))
          console.log('  nada do pacote ficou no armazenamento antes de confirmar:', ok((await evaluate("localStorage.getItem('notch.panel.v1')")) === null))
          await fullShot('celular-painel-importar'); await geometry('importar')
          await clickText('Importar 1 note'); await sleep(1200)
          const done = await pageText()
          const store2 = JSON.parse((await evaluate("localStorage.getItem('notch.panel.v1')")) || '{}')
          console.log('  importou: aviso com os avisos do Claude e o note na lista, com o token certo só neste endereço:', ok(/Importei 1 note/.test(done) && /ligue de novo no detalhe de cada note/.test(done) && store2.notes?.length === 1 && store2.notes[0].host === `127.0.0.1:${port}` && store2.notes[0].token === realToken))
          await fullShot('celular-painel-importado'); await geometry('importado')
          // o mesmo link outra vez (ainda dentro dos 10 minutos): o note já está, nada muda
          // (about:blank antes: o app lê o fragmento só ao abrir, e trocar só o # não recarrega a página)
          await call('Page.navigate', { url: 'about:blank' }); await sleep(300)
          await call('Page.navigate', { url: copied })
          await waitText(/Nada novo para importar|Importar 1 note/, 12000)
          const again = await pageText()
          console.log('  de novo: "Já está neste painel" e nada novo para importar:', ok(/Já está neste painel/.test(again) && /Nada novo para importar/.test(again) && !/Importar \d/.test(again)))
          // link cortado no fim (sem a chave) não vira importação: a página abre o painel normal
          await call('Page.navigate', { url: 'about:blank' }); await sleep(300)
          await call('Page.navigate', { url: copied.replace(/&k=.*$/, '') }); await sleep(1500)
          console.log('  link sem a chave: abre o painel normal, sem importar nada:', ok(!/Levar o painel para cá/.test(await pageText()) && /Adicionar note/.test(await pageText())))
          // chave trocada: o pacote não abre
          const badKey = copied.replace(/&k=.*$/, '&k=' + 'A'.repeat(43))
          await call('Page.navigate', { url: 'about:blank' }); await sleep(300)
          await call('Page.navigate', { url: badKey }); await sleep(1500)
          console.log('  chave errada: "a chave não confere":', ok(/a chave não confere/.test(await pageText())))
        } finally {
          clearInterval(beat2)
          bridge2.stop()
          fs.rmSync(base2, { recursive: true, force: true })
        }
        // volta ao endereço de origem (o painel completo) para os passos seguintes
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/` }); await sleep(2200)

        // 6. remover do painel: note que responde (DELETE e some) e note sem resposta (some só daqui, com aviso)
        await clickText('ThinkPad'); await sleep(1200)
        await goTab('Ajustes')
        await clickText('Remover do painel'); await sleep(300)
        console.log('  note comum (nem o de origem, nem o último): sem aviso de perder pareamentos:', ok(!/Desinstalar o app ou limpar os dados/.test(await pageText())))
        await clickText('Remover'); await sleep(900)
        const t4 = await pageText()
        const deletes = (await fakeCalls()).filter((c) => c.method === 'DELETE')
        console.log('  Remover do painel: DELETE /api/device no note e sai da lista, sem aviso de desconectar no PC:', ok(deletes.length === 1 && deletes[0].url === 'https://thinkpad.falsa.ts.net/api/device' && !/ThinkPad/.test(t4) && !/Desconecte também/.test(t4)))
        await clickText('Casa'); await sleep(800)
        await goTab('Ajustes')
        await clickText('Remover do painel'); await sleep(300)
        await clickText('Remover'); await sleep(1500)
        const t5 = await pageText()
        console.log('  note sem resposta: some daqui e avisa para desconectar nos Ajustes do PC:', ok(/Desconecte também em Ajustes › Celular do PC/.test(t5) && !/^Casa$/m.test(t5)))
        await fullShot('celular-painel-removido')

        // 7. o note real: Remover do painel esvazia o aparelhos.json da ponte
        const label = (await evaluate("JSON.parse(localStorage.getItem('notch.panel.v1')).notes[0].label")) || ''
        await clickText(label); await sleep(1000)
        await goTab('Ajustes')
        await clickText('Remover do painel'); await sleep(300)
        const warn = await pageText()
        console.log('  remover o note de origem: avisa que desinstalar o app apaga os pareamentos e oferece levar o painel:', ok(/Este é o note de onde o app foi aberto/.test(warn) && /Desinstalar o app ou limpar os dados do navegador apaga todos os pareamentos/.test(warn) && /Levar o painel para outro endereço/.test(warn)))
        await fullShot('celular-painel-remover-aviso'); await geometry('remover com aviso')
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

    // Parte 4: controlar o PC. Ponte real em 127.0.0.1 (porta aleatória) e um HOST FALSO que faz o que o api.ps1 faz (lê e apaga o pedido, grava
    // a resposta): estado, mídia, volume com pausa, mudo, Modo Jogo com confirmação, perfil da Avell/energia, bloquear, Modo Jogo ligado,
    // notch fechado, API desligada e a cota do Claude. Nada de Tailscale, nada de notch de verdade, nada muda no PC.
    'celular-controle': async () => {
      console.log('PWA do celular: controlar o PC (ponte real em 127.0.0.1 + host falso)')
      const dist = path.join(HERE, '..', '..', 'dist', 'phone')
      if (!fs.existsSync(path.join(dist, 'index.html'))) return console.log('  dist/phone não existe: rode npm run build')
      const { startBridge } = require('../../../phone/server.js')
      const { phonePaths } = require('../../../phone/paths.js')
      const { sha256, newCode } = require('../../../phone/auth.js')
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-controle-'))
      const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
      fs.mkdirSync(paths.claude, { recursive: true })
      fs.mkdirSync(paths.apiRequests, { recursive: true })
      fs.mkdirSync(paths.apiAnswers, { recursive: true })
      fs.mkdirSync(paths.usage, { recursive: true })
      fs.writeFileSync(paths.heartbeat, '')
      let beating = true
      const beat = setInterval(() => beating && fs.writeFileSync(paths.heartbeat, ''), 1000)
      // cota do Claude como a status line grava
      const soon = (min) => new Date(Date.now() + min * 60e3).toISOString()
      fs.writeFileSync(path.join(paths.usage, 'claude-aaaaaaaaaaaa.json'), JSON.stringify({ versao: 1, fonte: 'claude-aaaaaaaaaaaa', nome: 'Claude', atualizado: new Date().toISOString(), plano: 'Max 20x', conta: 'aaaaaaaaaaaa', janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: soon(130) }, { id: 'semana', rotulo: 'Semana', uso: 78, volta: soon(60 * 50) }] }))
      // host falso: estado do PC que as ações mudam, e o que ele recebeu
      const pcHost = { cpu: 17, ram: 52, bateria: { pct: 81, tomada: true, carregando: true }, volume: 35, mudo: false, microfoneMudo: false, energia: null, avell: { modo: 'Balance', ocupado: false }, jogoOcupado: false }
      const received = []
      const hostMode = { error: null, silent: false }
      const hostTimer = setInterval(() => {
        try {
          for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
            const file = path.join(paths.apiRequests, name)
            const req = JSON.parse(fs.readFileSync(file, 'utf8'))
            fs.rmSync(file, { force: true })
            if (req.acao !== 'state.get') received.push(req)
            if (hostMode.silent) continue
            let answer = { ok: true, erro: null, resultado: null }
            if (hostMode.error) answer = { ok: false, erro: hostMode.error, resultado: null }
            else if (req.acao === 'state.get') answer.resultado = pcHost
            else if (req.acao === 'sound.muteToggle') pcHost.mudo = !pcHost.mudo
            else if (req.acao === 'mic.muteToggle') pcHost.microfoneMudo = !pcHost.microfoneMudo
            else if (req.acao === 'sound.volume') { pcHost.volume = req.valor; pcHost.mudo = false }
            else if (req.acao.startsWith('power.')) pcHost.energia = req.acao.slice(6)
            else if (req.acao.startsWith('avell.')) pcHost.avell.modo = req.acao.slice(6, 7).toUpperCase() + req.acao.slice(7)
            else if (req.acao === 'game.on') fs.writeFileSync(paths.gameFlag, '')
            else if (req.acao === 'game.off') fs.rmSync(paths.gameFlag, { force: true })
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
      const pageText = () => evaluate('document.body.innerText')
      const buttonState = async (label) => {
        await showButton(`[...document.querySelectorAll('button')].find((e) => e.textContent.trim().includes(${JSON.stringify(label)}))`)
        return evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim().includes(${JSON.stringify(label)})); return b ? (b.disabled ? 'desligado' : 'ligado') : 'sem botão' })()`)
      }
      const fullShot = async (name) => {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(250)
        await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')))
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(150)
      }
      const geometry = async (name) => {
        const bad = await evaluate(`(() => { const out = []; for (const e of document.querySelectorAll('button,p,input,span,h1')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push((e.textContent || e.tagName).trim().slice(0, 40)) } if (document.documentElement.scrollWidth > innerWidth + 1) out.push('rolagem lateral'); return [...new Set(out)].slice(0, 6) })()`)
        console.log(' ', name, bad.length ? '\n    ' + bad.join('\n    ') : 'ok')
      }
      const setRange = (v) => evaluate(`(() => { const el = document.querySelector('input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '${v}'); el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      const last = () => received[received.length - 1]
      // Espera uma condição (a tela leva até 3 s para reler o estado) em vez de dormir um tempo fixo
      const until = async (fn, ms = 8000) => {
        const end = Date.now() + ms
        while (Date.now() < end) {
          if (await fn()) return true
          await sleep(120)
        }
        return false
      }
      const textHas = (re) => async () => re.test(await pageText())
      // Toca o botão como o dedo: rola até ele (o celular tem 780 px de altura e o painel é mais alto), acha pelo texto inteiro
      // (sem o ícone do começo ou do fim: "⏯ Play/Pausa" vale "Play/Pausa") e não clica em botão desligado
      const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(250) }
      // O app tem abas embaixo: o botão pode estar em outra aba. Procura na aba aberta e depois nas outras
      const showButton = async (find) => { for (const t of [null, 'Agora', 'Controle', 'Apps', 'Tela', 'Energia']) { if (t) await goTab(t); if (await evaluate(`!!${find}`)) return true } return false }
      const tap = async (label) => {
        const find = `(() => { const clean = (s) => s.replace(/[^\\p{L}\\p{N}/:› ]/gu, '').trim(); return [...document.querySelectorAll('button')].find((e) => clean(e.textContent) === ${JSON.stringify(label)} && e.getBoundingClientRect().width) })()`
        await showButton(find)
        // os botões ficam desligados enquanto um comando está a caminho (poucas centenas de ms): espera até 3 s
        let there = null
        await until(async () => {
          there = await evaluate(`(() => { const b = ${find}; if (!b) return null; b.scrollIntoView({ block: 'center' }); return b.disabled ? 'desligado' : 'ligado' })()`)
          return there === 'ligado' || there === null
        }, 3000)
        if (!there) { console.log('  botão não achado:', label); return false }
        if (there === 'desligado') { console.log('  botão desligado:', label); return false }
        await sleep(200)
        const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        await click(at[0], at[1])
        return true
      }
      try {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        const code = newCode()
        fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
        await sleep(400)
        await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
        await clickText('Conectar')
        await until(textHas(/CPU\s*17%/), 10000)

        // 1. Avell: estado, cota e botões (os títulos das seções saem em MAIÚSCULAS no innerText: texto sem diferenciar caixa)
        const t1 = await pageText()
        console.log('  linha do PC no topo: notch aberto, CPU, RAM e bateria:', ok(/Notch aberto/.test(t1) && /CPU\s*17%/.test(t1) && /RAM\s*52%/.test(t1) && /81% · na tomada, carregando/.test(t1)))
        console.log('  cota do Claude com a volta:', ok(/cota do claude/i.test(t1) && /5 h\s*42% · volta em 2 h/.test(t1) && /Semana\s*78%/.test(t1)))
        const navIcon = (name) => evaluate(`!!document.querySelector('nav[aria-label="Seções do note"] [data-icon="${name}"]')`)
        console.log('  aba Energia com o PC na tomada: ícone de bateria carregando (raio):', ok(await navIcon('charging')))
        await goTab('Controle'); const t1c = await pageText()
        const pressed = async (label) => {
          await showButton(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`)
          return evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})?.getAttribute('aria-pressed') ?? null`)
        }
        console.log('  perfil da Avell (Balance marcado) e não os modos do Windows:', ok(/perfil da avell/i.test(t1c) && !/modo de energia/i.test(t1c) && (await pressed('Balance')) === 'true' && (await pressed('Turbo')) === 'false'))
        await fullShot('celular-controle-avell'); await geometry('avell')

        // 2. mídia, mudo, volume
        let n = received.length
        await tap('Play/Pausa'); await until(() => received.length > n, 3000)
        console.log('  Play/Pausa pede media.playPause com origem celular:', ok(received.length === n + 1 && last().acao === 'media.playPause' && last().origem === 'celular' && last().valor === null))
        await tap('Silenciar som'); await until(textHas(/Som no mudo/), 4000)
        console.log('  Silenciar som vira "Som no mudo" depois de ler o estado:', ok(received.some((r) => r.acao === 'sound.muteToggle') && /Som no mudo/.test(await pageText())))
        await tap('Silenciar microfone'); await until(textHas(/Microfone no mudo/), 4000)
        console.log('  microfone no mudo:', ok(received.some((r) => r.acao === 'mic.muteToggle') && /Microfone no mudo/.test(await pageText())))
        n = received.length
        await setRange(50); await sleep(100); await setRange(60); await sleep(100); await setRange(70)
        await until(() => received.length > n, 4000); await sleep(900) // espera de sobra: nenhum segundo pedido pode aparecer
        console.log('  volume: uma só chamada depois da pausa, com o último valor:', ok(received.length === n + 1 && last().acao === 'sound.volume' && last().valor === 70))
        await until(async () => { const t = await pageText(); return !/Som no mudo/.test(t) && /70%/.test(t) }, 6000)
        console.log('  volume tirou o mudo (como no notch) e a tela leu:', ok(!/Som no mudo/.test(await pageText()) && /70%/.test(await pageText())))

        // 3. Modo Jogo: confirmação
        const n0 = received.length
        await tap('Ligar Modo Jogo'); await until(textHas(/Ligar o Modo Jogo fecha apps/), 2000)
        console.log('  Modo Jogo pergunta antes e ainda não pediu nada:', ok(/Ligar o Modo Jogo fecha apps/.test(await pageText()) && received.length === n0))
        await fullShot('celular-controle-confirmar-jogo')
        await tap('Cancelar'); await sleep(800) // se Cancelar pedisse algo, o pedido apareceria aqui
        console.log('  Cancelar não pede nada:', ok(received.length === n0 && !/fecha apps/.test(await pageText())))
        await tap('Ligar Modo Jogo'); await until(textHas(/fecha apps/), 2000)
        await tap('Ligar'); await until(() => received.length > n0, 4000)
        console.log('  Ligar pede game.on com confirmação (a ponte só passa com confirm):', ok(last().acao === 'game.on' && received.length === n0 + 1))

        // 4. Modo Jogo ligado: só o leve
        await until(textHas(/Modo Jogo ligado: desligar/), 9000)
        const t2 = await pageText()
        console.log('  Modo Jogo ligado: botão de desligar e energia/Avell/bloquear desligados:', ok(/Modo Jogo ligado: desligar/.test(t2) && (await buttonState('Turbo')) === 'desligado' && (await buttonState('Bloquear o PC')) === 'desligado' && (await buttonState('Play/Pausa')) === 'ligado' && (await buttonState('Silenciar som')) === 'ligado'))
        await fullShot('celular-controle-modo-jogo'); await geometry('modo jogo')
        await tap('Modo Jogo ligado: desligar'); await until(textHas(/Ligar Modo Jogo/), 9000)
        console.log('  desligar o Modo Jogo pede game.off e volta:', ok(received.some((r) => r.acao === 'game.off') && /Ligar Modo Jogo/.test(await pageText())))

        // 5. perfil da Avell e bloquear
        await tap('Turbo'); await until(async () => (await pressed('Turbo')) === 'true', 5000)
        console.log('  Turbo pede avell.turbo e fica marcado:', ok(received.some((r) => r.acao === 'avell.turbo') && (await pressed('Turbo')) === 'true' && (await pressed('Balance')) === 'false'))
        n = received.length
        await tap('Bloquear o PC'); await until(() => received.slice(n).some((r) => r.acao === 'windows.lock'), 5000)
        console.log('  Bloquear pede windows.lock:', ok(received.slice(n).filter((r) => r.acao === 'windows.lock').length === 1))   // passar pelas abas até achar o botão pode pedir a lista de apps antes

        // 6. máquina sem Avell: modos de energia do Windows
        pcHost.avell = null; pcHost.energia = 'balanced'; pcHost.bateria = null
        await goTab('Controle')
        await until(textHas(/modo de energia/i), 6000)
        await until(() => navIcon('power'), 6000)
        console.log('  aba Energia sem bateria no PC: ícone de ligar:', ok(await navIcon('power')))
        const t3 = await pageText()
        console.log('  sem Avell: modo de energia do Windows, sem bateria:', ok(/modo de energia/i.test(t3) && /Equilibrado/.test(t3) && (await pressed('Equilibrado')) === 'true' && !/perfil da avell/i.test(t3) && !/Bateria/.test(t3)))
        await tap('Desempenho'); await until(async () => (await pressed('Desempenho')) === 'true', 5000)
        console.log('  Desempenho pede power.performance:', ok(received.some((r) => r.acao === 'power.performance') && (await pressed('Desempenho')) === 'true'))
        await fullShot('celular-controle-energia'); await geometry('energia')

        // 7. erros do host em palavras
        hostMode.error = 'falhou'
        await tap('Próxima'); await until(textHas(/não conseguiu fazer isso agora/), 3000)
        console.log('  erro do host em palavras (não conseguiu agora):', ok(/não conseguiu fazer isso agora/.test(await pageText())))
        hostMode.error = 'desligada'
        await until(textHas(/Ajustes › Sobre › API local/), 6000)
        const t4 = await pageText()
        console.log('  API local desligada: diz onde ligar e desliga os botões:', ok(/Ajustes › Sobre › API local/.test(t4) && (await buttonState('Play/Pausa')) === 'desligado'))
        await fullShot('celular-controle-api-desligada')
        hostMode.error = null

        // 8. notch fechado
        beating = false
        fs.utimesSync(paths.heartbeat, new Date(Date.now() - 20e3), new Date(Date.now() - 20e3))
        await until(textHas(/O notch está fechado no PC/), 8000)
        await goTab('Agora')
        const t5 = await pageText()
        console.log('  notch fechado: aviso e botões desligados; a cota continua:', ok(/O notch está fechado no PC/.test(t5) && (await buttonState('Bloquear o PC')) === 'desligado' && /cota do claude/i.test(t5)))
        await fullShot('celular-controle-fechado')

        // 9. host mudo (a ponte desiste em 1,5 s nesta cena)
        beating = true; fs.writeFileSync(paths.heartbeat, ''); hostMode.silent = true
        await until(textHas(/O notch não respondeu/), 10000)
        console.log('  host que não responde: "não respondeu":', ok(/O notch não respondeu/.test(await pageText())))
        hostMode.silent = false
        const allowed = new Set(['media.playPause', 'media.next', 'media.previous', 'sound.muteToggle', 'sound.volume', 'mic.muteToggle', 'game.on', 'game.off', 'power.efficiency', 'power.balanced', 'power.performance', 'avell.office', 'avell.balance', 'avell.turbo', 'windows.lock', 'apps.list', 'running.list', 'shortcuts.list'])
        const stray = received.filter((r) => !(r.formato === 1 && r.origem === 'celular' && allowed.has(r.acao)))
        console.log('  nada fora da lista foi pedido ao host:', ok(received.length > 0 && stray.length === 0), stray.length ? JSON.stringify([...new Set(stray.map((r) => r.acao))]) : '')
      } finally {
        clearInterval(beat)
        clearInterval(hostTimer)
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      }
    },
  }
}
