// Cenas do Celular › Área de transferência (texto nos dois sentidos, só por botão): `celular-area-pc` = a tela Note › Celular com [Mandar o texto copiado] nos
// estados lendo, esperando, copiado, venceu e recusado, o ponto do botão, o cartão de 3 s "Texto do celular copiado · N caracteres" (notch, dock e Modo Jogo);
// `celular-area-pwa` = a PWA de verdade (ponte real numa porta aleatória de 127.0.0.1, host falso que lê o para-pc-<id>.json e responde, dados temporários,
// Tailscale falso): a faixa "Texto do PC (N caracteres) [Copiar] [Descartar]", a cópia pela promessa do texto, o campo de "Toque e segure", [Mandar para o PC]
// e o campo de colar. Nada vai ao disco além da pasta temporária; o texto de teste (SEGREDO-AREA) nunca pode aparecer nos arquivos da ponte.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=<n> node tools/preview.mjs <pasta> celular-area-pc,celular-area-pwa.
// Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, shot, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const SECRET = 'SEGREDO-AREA'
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
  const transferMsg = (out, inbox = []) => ({ type: 'phoneTransfer', out, inbox })
  const out = (state, extra = {}) => ({ kind: 'clip', state, ...extra })
  const settingsFor = () => ({ ...SETTINGS, phone: { enabled: true } })
  const line = () => evaluate(`document.querySelector('[data-phone-send-line]')?.innerText?.trim() ?? null`)
  const lineTone = () => evaluate(`document.querySelector('[data-phone-send-line]')?.getAttribute('data-phone-send-line') ?? null`)

  async function openPhoneView() {
    await hoverOpen()
    await clickText('Controle'); await sleep(350)
    const b = await center('[data-phone-open]')
    if (!b) { console.log('  botão do celular não achado na aba Note'); return false }
    await click(...b); await sleep(450)
    return true
  }

  // ---------- ambiente da PWA: ponte real + host falso da área de transferência ----------
  async function startEnv() {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.log('  dist/phone não existe: rode npm run build')
      return null
    }
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-area-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers, paths.area]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const pcHost = { cpu: 17, ram: 52, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: null, jogoOcupado: false, verTela: false, controlarTela: false, telas: 1 }
    const env = { base, paths, received: [], areaMode: 'ok' } // areaMode: ok | mudo (não responde) | falha (responde falhou)
    const writeAtomic = (file, json) => { fs.writeFileSync(file + '.tmp', JSON.stringify(json)); fs.renameSync(file + '.tmp', file) }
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
        // o host falso da área: lê o para-pc-<id>.json, apaga, guarda o texto na memória e responde como o phone-transfer.ps1
        for (const name of fs.readdirSync(paths.area).filter((n) => /^para-pc-[0-9a-f]{16}\.json$/.test(n))) {
          const file = path.join(paths.area, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          if (env.areaMode === 'mudo') continue
          const good = env.areaMode === 'ok'
          if (good) env.received.push(req.text)
          writeAtomic(path.join(paths.area, `resposta-${req.id}.json`), { v: 1, id: req.id, ok: good, erro: good ? null : 'falhou' })
        }
      } catch { /* a próxima volta tenta de novo */ }
    }, 30)
    const port = await freePort()
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
    await bridge.refreshTailscale()
    Object.assign(env, {
      port,
      /** o PC deixa um texto para o celular: o mesmo arquivo que o host escreve (a ponte lê no tick de 1 s) */
      offer(text, id = [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join('')) {
        writeAtomic(path.join(paths.area, 'para-celular.json'), { v: 1, id, text, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 120e3).toISOString() })
        return id
      },
      async connect() {
        await call('Network.enable')
        await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
        await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
        await call('Emulation.setFocusEmulationEnabled', { enabled: true })
        await call('Browser.grantPermissions', { origin: `http://127.0.0.1:${port}`, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] })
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
  const walkFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  const tap = async (label) => {
    const find = `(() => [...document.querySelectorAll('button')].find((e) => e.textContent.replace(/[^\\p{L}\\p{N} ]/gu, '').trim() === ${JSON.stringify(label)} && e.getBoundingClientRect().width))()`
    if (!(await until(async () => evaluate(`!!${find}`), 4000))) { console.log('  botão não achado:', label); return false }
    await evaluate(`${find}.scrollIntoView({ block: 'center' })`); await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  const strip = () => evaluate(`(() => { const s = document.querySelector('[data-clip-strip]'); return s ? { text: s.innerText, field: s.querySelector('textarea')?.value ?? null, selected: s.querySelector('textarea') ? s.querySelector('textarea').selectionStart === 0 && s.querySelector('textarea').selectionEnd === s.querySelector('textarea').value.length : null } : null })()`)

  return {
    // PC: botão na aba Note, tela Celular e os estados do envio, ponto, cartão de 3 s (notch, dock, Modo Jogo, sem repetir)
    'celular-area-pc': async () => {
      console.log('PC: Note › Celular › Mandar o texto copiado')
      await load({ settings: settingsFor(), sessions: [] })
      await host({ type: 'capabilities', ...caps })
      await host(phoneMsg([])); await sleep(250)
      await hoverOpen(); await clickText('Controle'); await sleep(350)
      console.log('  sem aparelho pareado, o botão do celular não aparece:', ok(!(await center('[data-phone-open]'))))
      await host(phoneMsg()); await sleep(300)
      await shot('area-nota-com-botao', 330)
      const b = await center('[data-phone-open]')
      console.log('  com um aparelho, o botão do celular aparece na aba Note:', ok(!!b))
      const widths = await evaluate(`[...document.querySelectorAll('[data-phone-open]')].map((e) => Math.round(e.getBoundingClientRect().width))`)
      console.log('  largura do botão (px de CSS; é uma das 5 colunas da linha das ferramentas):', JSON.stringify(widths))
      console.log('  o botão tem nome ("Celular"):', ok((await evaluate(`document.querySelector('[data-phone-open]')?.textContent.trim()`)) === 'Celular'))
      if (!b) return
      await click(...b); await sleep(450)
      await shot('area-vista-repouso', 330)
      console.log('  tela Celular, em repouso:', ok((await line()) === 'Copie um texto no PC e mande para o celular.' && (await lineTone()) === 'idle'))
      await clickText('Mandar o texto copiado')
      console.log('  o botão manda phoneClipSend (sem conteúdo):', ok((await sent('phoneClipSend')).length === 1 && JSON.stringify(await sent('phoneClipSend')) === '[{"type":"phoneClipSend"}]'))
      await host(transferMsg(out('reading'))); await sleep(250)
      console.log('  lendo o texto copiado (botão apagado):', ok((await line()) === 'Lendo o texto copiado…' && (await evaluate(`[...document.querySelectorAll('[data-phone-send] button')].find((e) => e.textContent.includes('Mandar o texto copiado'))?.disabled`)) === true))
      await host(transferMsg(out('waiting'))); await sleep(250)
      await shot('area-vista-esperando', 330)
      console.log('  esperando o celular:', ok((await line()) === 'Esperando o celular…' && (await lineTone()) === 'busy'))
      await host(transferMsg(out('taken', { by: 'Xiaomi' }))); await sleep(250)
      await shot('area-vista-copiado', 330)
      console.log('  copiado no aparelho:', ok((await line()) === 'Copiado no Xiaomi' && (await lineTone()) === 'ok'))
      await host(transferMsg(out('expired'))); await sleep(250)
      await shot('area-vista-venceu', 330)
      console.log('  venceu (2 min):', ok(/^Venceu \(2 min\)/.test((await line()) ?? '') && (await lineTone()) === 'warn'))
      for (const [reason, text] of [['sensivel', 'O app marcou o texto como senha. Não mandei.'], ['vazio', 'Não há texto copiado no PC.'], ['grande', 'O texto tem mais de 20 000 caracteres. Não mandei.'], ['sem-aparelho', 'Nenhum celular pareado.'], ['desligada', 'O celular está desligado ou a ponte parou.']]) {
        await host(transferMsg(out('refused', { reason }))); await sleep(250)
        if (reason === 'sensivel') await shot('area-vista-recusado', 330)
        console.log(`  recusado (${reason}):`, ok((await line()) === text && (await lineTone()) === 'warn'))
      }
      await sleep(6400)
      console.log('  a recusa sai de cena em ~6 s (volta ao repouso):', ok((await lineTone()) === 'idle'))

      // ponto no botão da aba Note enquanto espera
      await host(transferMsg(out('waiting'))); await sleep(200)
      await clickText('Celular'); await sleep(350)
      console.log('  esperando: ponto no botão do celular:', ok(!!(await center('[data-phone-open] span[aria-label]'))))
      await host(transferMsg(out('taken', { by: 'Xiaomi' }))); await sleep(250)
      console.log('  copiado: sem ponto:', ok(!(await center('[data-phone-open] span[aria-label]'))))

      // cartão de 3 s no notch: o painel fecha, chega um texto do celular
      await ctx.mouse('mouseMoved', 5, VH - 5); await sleep(900)
      const fresh = (id, length, ago = 500) => ({ id, kind: 'clip', at: iso(ago), length })
      await host(transferMsg(out('taken', { by: 'Xiaomi' }), [fresh('aaaaaaaaaaaaaaa1', 123)])); await sleep(500)
      await shot('area-cartao-notch', 110)
      const cardText = () => evaluate(`document.querySelector('[data-phone-clip]')?.innerText?.trim() ?? null`)
      console.log('  cartão no notch (só a contagem, nunca o texto):', ok((await cardText()) === 'Texto do celular copiado · 123 caracteres'))
      const rect = await evaluate(`(() => { const e = document.querySelector('[data-phone-clip]'); const n = e && e.closest('.notch'); if (!n) return null; const r = n.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } })()`)
      console.log('  tamanho do cartão (esperado 380x46):', JSON.stringify(rect), ok(rect && rect.w === 380 && rect.h === 46))
      await sleep(3200)
      console.log('  some sozinho em 3 s:', ok((await cardText()) === null))
      await host(transferMsg(out('taken', { by: 'Xiaomi' }), [fresh('aaaaaaaaaaaaaaa1', 123)])); await sleep(500)
      console.log('  a mesma mensagem de novo não repete o cartão:', ok((await cardText()) === null))
      await host(transferMsg(out('taken', { by: 'Xiaomi' }), [fresh('aaaaaaaaaaaaaaa2', 1), fresh('aaaaaaaaaaaaaaa1', 123)])); await sleep(500)
      console.log('  texto novo ganha cartão (1 caractere no singular):', ok((await cardText()) === 'Texto do celular copiado · 1 caractere'))
      await sleep(3300)
      // caixa velha (a interface reabriu com itens de minutos atrás): sem cartão
      await host(transferMsg(null, [fresh('aaaaaaaaaaaaaaa3', 50, 300e3)])); await sleep(500)
      console.log('  item de 5 min atrás (interface que reabriu) não ganha cartão:', ok((await cardText()) === null))

      // Modo Jogo: sem cartão
      await host({ type: 'game', on: true }); await sleep(300)
      await host(transferMsg(null, [fresh('aaaaaaaaaaaaaaa4', 9)])); await sleep(500)
      console.log('  Modo Jogo: sem cartão:', ok((await cardText()) === null))
      await host({ type: 'game', on: false }); await sleep(300)

      // Modo Dock: o cartão aparece em cima do dock
      await dockLoad({ settings: { ...DOCK_SETTINGS, phone: { enabled: true } }, sessions: SESSIONS })
      await host({ type: 'capabilities', ...caps }); await host(phoneMsg()); await sleep(300)
      await host(transferMsg(null, [fresh('aaaaaaaaaaaaaaa5', 2048)])); await sleep(600)
      await shot('area-cartao-dock', 300)
      console.log('  Modo Dock: cartão com 2048 caracteres:', ok((await cardText()) === 'Texto do celular copiado · 2048 caracteres'))
    },

    // PWA: faixa "Texto do PC", copiar, descartar, campo de "Toque e segure", mandar para o PC, campo de colar, erros
    'celular-area-pwa': async () => {
      console.log('PWA do celular: área de transferência (ponte real em 127.0.0.1 + host falso)')
      const env = await startEnv()
      if (!env) return
      try {
        await env.connect()
        console.log('  sem texto do PC, sem faixa:', ok(!(await strip())))

        // 1. o PC deixa um texto; a faixa aparece com o tamanho, sem o texto
        const text = `${SECRET} linha 1\nlinha 2 ação`
        env.offer(text)
        const shown = await until(async () => /Texto do PC \(\d+ caracteres\)/.test((await strip())?.text ?? ''), 10000)
        await phoneShot('area-pwa-faixa')
        console.log('  faixa "Texto do PC (N caracteres)":', ok(shown), JSON.stringify((await strip())?.text?.split('\n')[0]))
        console.log('  a faixa não mostra o texto:', ok(!(await bodyText()).includes(SECRET)))
        console.log('  botões Copiar e Descartar:', ok(/Copiar/.test((await strip())?.text ?? '') && /Descartar/.test((await strip())?.text ?? '')))

        // 2. Copiar: o texto vai para a área de transferência do celular pela promessa do ClipboardItem
        await tap('Copiar'); await sleep(900)
        const copied = await evaluate(`navigator.clipboard.readText().catch((e) => 'ERRO ' + e.name)`)
        await phoneShot('area-pwa-copiado')
        console.log('  Copiar: "Copiado" na tela e o texto na área de transferência:', ok(/Copiado\./.test((await strip())?.text ?? '') && String(copied).replace(/\r\n/g, '\n') === text), String(copied).replace(/\r\n/g, '\n') === text ? '' : JSON.stringify(copied))
        console.log('  a faixa some depois de copiar (uso único):', ok(await until(async () => !(await strip()), 6000)))
        console.log('  o texto não fica na página nem no armazenamento:', ok(!(await evaluate(`JSON.stringify([localStorage, sessionStorage])`)).includes(SECRET)))

        // 3. Descartar: esconde e não volta
        env.offer(`${SECRET} para descartar`)
        await until(async () => !!(await strip()), 10000)
        await tap('Descartar'); await sleep(400)
        console.log('  Descartar esconde a faixa:', ok(!(await strip())))
        await sleep(3600)
        console.log('  e ela não volta na consulta seguinte:', ok(!(await strip())))

        // 4. o navegador recusa a cópia: o texto vai para o campo de "Toque e segure"
        await evaluate(`window.__write = navigator.clipboard.write.bind(navigator.clipboard); navigator.clipboard.write = () => Promise.reject(new DOMException('recusado', 'NotAllowedError'))`)
        const text2 = `${SECRET} para o campo`
        env.offer(text2)
        await until(async () => !!(await strip())?.text?.includes('Copiar'), 10000)
        await tap('Copiar'); await sleep(900)
        const field = await strip()
        await phoneShot('area-pwa-toque-e-segure')
        console.log('  cópia recusada: campo com o texto já selecionado e a dica:', ok(field?.field === text2 && field?.selected === true && /Toque e segure/.test(field?.text ?? '')))
        await tap('Fechar'); await sleep(300)
        console.log('  Fechar apaga o campo:', ok(!(await strip())))
        await evaluate(`navigator.clipboard.write = window.__write`)

        // 5. ir ao PC: a aba Controle tem a seção
        await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes('Controle')); if (b) b.click() })()`); await sleep(400)
        console.log('  aba Controle: seção "Área de transferência":', ok(/Área de transferência/i.test(await bodyText()) && /Mandar para o PC/.test(await bodyText())))
        await evaluate(`navigator.clipboard.writeText(${JSON.stringify(`${SECRET} do celular\nsegunda linha`)})`)
        await tap('Mandar para o PC'); await sleep(900)
        await phoneShot('area-pwa-mandado')
        console.log('  Mandar para o PC: mensagem de pronto e o texto chegou ao host:', ok(/Mandado: o texto já está na área de transferência do PC\./.test(await bodyText()) && env.received.at(-1) === `${SECRET} do celular\nsegunda linha`))

        // 6. área de transferência vazia: avisa e não manda
        await evaluate(`navigator.clipboard.writeText('   ')`)
        const before = env.received.length
        await tap('Mandar para o PC'); await sleep(700)
        console.log('  área de transferência do celular vazia: avisa e não manda:', ok(/Não há texto para mandar/.test(await bodyText()) && env.received.length === before))

        // 7. o navegador não deixa ler: campo de colar
        await evaluate(`window.__read = navigator.clipboard.readText.bind(navigator.clipboard); navigator.clipboard.readText = () => Promise.reject(new DOMException('recusado', 'NotAllowedError'))`)
        await tap('Mandar para o PC'); await sleep(600)
        await phoneShot('area-pwa-colar')
        console.log('  leitura recusada: campo "Cole aqui" e a dica:', ok(/Cole o texto aqui e toque em Mandar/.test(await bodyText()) && (await evaluate(`!!document.querySelector('textarea[aria-label="Cole aqui o texto para o PC"]')`))))
        console.log('  [Mandar] fica apagado sem texto:', ok((await evaluate(`[...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Mandar')?.disabled`)) === true))
        await evaluate(`(() => { const t = document.querySelector('textarea[aria-label="Cole aqui o texto para o PC"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(`${SECRET} colado`)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`); await sleep(200)
        await tap('Mandar'); await sleep(900)
        console.log('  colar e Mandar: chegou ao host e o campo fechou:', ok(env.received.at(-1) === `${SECRET} colado` && !(await evaluate(`!!document.querySelector('textarea[aria-label="Cole aqui o texto para o PC"]')`))))
        await evaluate(`navigator.clipboard.readText = window.__read`)

        // 8. o host não responde / falha
        await evaluate(`navigator.clipboard.writeText('qualquer coisa')`)
        env.areaMode = 'falha'
        await tap('Mandar para o PC'); await sleep(900)
        console.log('  o PC não conseguiu copiar:', ok(/O PC não conseguiu copiar o texto/.test(await bodyText())))
        env.areaMode = 'mudo'
        await tap('Mandar para o PC')
        console.log('  o PC não responde em 3 s:', ok(await until(async () => /O PC não respondeu/.test(await bodyText()), 8000)))
        await phoneShot('area-pwa-erro')
        env.areaMode = 'ok'

        // 9. nenhum arquivo da ponte guarda o texto
        const leaked = walkFiles(env.base).filter((f) => { try { return fs.readFileSync(f, 'utf8').includes(SECRET) } catch { return false } })
        console.log('  o texto não está em nenhum arquivo da ponte (log, estado, push):', ok(leaked.length === 0), leaked.map((f) => path.relative(env.base, f)).join(', '))
        console.log('  a pasta area\\ ficou vazia:', ok(fs.readdirSync(env.paths.area).length === 0), fs.readdirSync(env.paths.area).join(', '))
      } finally {
        await env.stop()
        fs.rmSync(env.base, { recursive: true, force: true })
      }
    },
  }
}
