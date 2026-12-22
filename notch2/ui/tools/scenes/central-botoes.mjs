// Cenas do preview: Central › App de cada botão (parte 2 de 3: escolher o app no lápis da aba Controle). PREVIEW_SLOT=161.
// O preview não tem host: a cena manda controls, system, quick, vpn, tailscale e appList e confere o que a interface desenha e o que ela manda de volta (notchConfigSave).
// Notch M e G, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=161 NOTCH_DIST=<dist> node tools/preview.mjs <pasta-saida> botoes-selo,botoes-escolher,botoes-padrao,botoes-linux,botoes-aviso,botoes-esc
// A prova do celular (`botoes-celular`) fica dentro da `celular-notch-note` (ponte e PWA de verdade): PREVIEW_SLOT=161 node tools/preview.mjs <pasta> celular-notch-note
export default function scenes(ctx) {
  const { fs, path, OUT, VW, call, evaluate, host, mouse, click, clickText, sleep, load, SETTINGS, CONTROLS, SYSTEM, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }
  const IDLE = [SESSIONS[1]]
  const WIN_CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true, avell: true, gpu: true, bluetooth: true, gameMode: true, background: true, docker: true, printer: true, phone: true } }
  const LINUX_CAPS = { platform: 'linux', shell: 'electron', hostVersion: 'preview', caps: { quickSettings: false, avell: false, gpu: false, tailscale: false, vpn: false, gameMode: false, background: false, bluetooth: true } }
  const FULL_CONTROLS = { ...CONTROLS, wifi: { available: true, on: true, name: 'Casa 5G' }, powerMode: 'balanced' }
  const NO_AVELL_CONTROLS = { ...FULL_CONTROLS, avell: null, powerMode: 'balanced' }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const VPN = { type: 'vpn', available: true, reason: null, items: [{ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'off', control: 'none', error: null }] }
  const TAILSCALE = { type: 'tailscale', available: true, state: 'stopped', reason: null }
  // Lista do Menu Iniciar do preview (nomes inventados; o ShareX é o exemplo do plano)
  const SHARE = { kind: 'app', id: '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\ShareX\\ShareX.exe', name: 'ShareX' }
  const APPS = [
    { id: 'aumid:calc', name: 'Calculadora', icon: 'app:calc' },
    { id: SHARE.id, name: 'ShareX', icon: 'app:sharex' },
    { id: 'aumid:snip', name: 'Ferramenta de Captura', icon: 'app:snip' },
    { id: 'aumid:code', name: 'Visual Studio Code', icon: 'app:code' },
    { id: 'aumid:monitor', name: 'Monitor de Recursos', icon: 'app:monitor' },
    { id: 'aumid:processhacker', name: 'Process Explorer (com um nome bem comprido para testar o corte do texto na folha)', icon: 'app:ph' },
    { id: 'aumid:terminal', name: 'Terminal', icon: 'app:term' },
    { id: 'aumid:paint', name: 'Paint', icon: 'app:paint' },
  ]

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const text = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? null`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const c = await center(sel)
    if (!c) { console.log('  não achado:', sel); return false }
    await click(c[0], c[1]); await sleep(350)
    return true
  }
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const lastSave = async () => (await sent('notchConfigSave')).at(-1)
  // Esc de verdade (CDP): window.dispatchEvent fecharia o notch todo
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { Escape: 27 }[k] ?? 0 })
  const SHEET = '[data-part="sheet-host"] [data-panel-sheet]'
  const sheetTitle = () => evaluate(`document.querySelector(${JSON.stringify(SHEET)})?.querySelector('p.font-semibold')?.textContent.trim() ?? null`)
  const windowsTitle = () => text('[data-part="tools-windows-group"] [data-part="group-title"]')
  // Animações em loop que a folha ou o selo acrescentaram (o brilho `notch-breathe` do notch já existia): nenhuma
  let loopBase = []
  const loopNames = () => evaluate(`document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
  const loops = async () => (await loopNames()).filter((n) => !loopBase.includes(n))
  // Nada passa do painel nem da largura e a folha não cobre os controles da esquerda
  const sheetFit = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch').getBoundingClientRect(); const s = document.querySelector(${JSON.stringify(SHEET)}); const out = [];
      if (!s) return ['sem folha'];
      const r = s.getBoundingClientRect();
      if (r.bottom > n.bottom - 4 || r.right > n.right + 1 || r.top < n.top) out.push('folha fora do painel');
      const tiles = document.querySelector('[data-part="tiles"]')?.getBoundingClientRect();
      if (tiles && r.left < tiles.right - 1) out.push('a folha cobre os controles da esquerda');
      for (const e of s.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.push('passa da lateral: ' + e.textContent.trim().slice(0, 30)) }
      return [...new Set(out)].slice(0, 6)
    })()`)

  async function openControl({ v = VIEWS.M, theme = 'padrao', caps = WIN_CAPS, controls = FULL_CONTROLS, settings = {}, before } = {}) {
    await setView(v)
    const st = { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }
    await load({ settings: { ...SETTINGS, style: st, layout: 'notch', ...settings }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', ...caps })
    if (before) await before()
    await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700)
    await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...controls }); await host({ type: 'system', ...SYSTEM })
    await host(quick); await host(VPN); await host(TAILSCALE)
    await host({ type: 'appList', apps: APPS, pinned: [] })
    await sleep(350)
  }
  const edit = async () => {
    if (!(await has('[data-edit-item]'))) loopBase = await loopNames()
    return press('[data-part="control-edit"]')
  }
  // Escreve no campo de busca da folha (o teclado do notch é do host: aqui o texto entra pelo CDP)
  const typeSearch = async (value) => {
    await press('input[aria-label="Buscar app"]')
    await call('Input.insertText', { text: value }); await sleep(350)
  }
  // Abre a folha do botão e responde ao `appsWatch` como o host faz (a lista do Menu Iniciar só chega depois do pedido)
  const openSheet = async (target, { list = true } = {}) => {
    await press(`[data-edit-app="${target}"]`)
    if (list) { await host({ type: 'appList', apps: APPS, pinned: [] }); await sleep(300) }
  }
  const rows = () => evaluate(`[...document.querySelectorAll(${JSON.stringify(SHEET)} + ' [data-app-choice]')].map((b) => b.getAttribute('data-app-choice'))`)

  return {
    // Selo "app" só nos 3 botões que aceitam outro app; sem escolha apagado, com escolha aceso; a dica diz o app; cabe
    async 'botoes-selo'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Selo app, notch ${size}, tema ${theme}`)
        await openControl({ v, theme })
        console.log('  fora da edição não há selo nem camada:', ok((await count('[data-edit-app]')) === 0 && (await count('[data-edit-item]')) === 0))
        await edit()
        const ids = await evaluate(`[...document.querySelectorAll('[data-edit-app]')].map((b) => b.getAttribute('data-edit-app'))`)
        console.log('  edição: selo só em Config., Tarefas e Captura (nada em Bloquear, Avell, Telas, sliders):', JSON.stringify(ids), ok(same([...ids].sort(), ['settings', 'snip', 'taskmgr'])))
        const badge = await evaluate(`(() => { const b = document.querySelector('[data-edit-app="snip"]'); const s = b.closest('[data-edit-slot]').getBoundingClientRect(); const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), baixo: r.bottom > s.bottom - 14, esquerda: r.left < s.left + 14, title: b.title, aria: b.getAttribute('aria-label') } })()`)
        console.log('  selo de 14 px no canto de baixo à esquerda, com title:', JSON.stringify(badge), ok(badge.w === 14 && badge.h === 14 && badge.baixo && badge.esquerda && badge.title === 'Escolher o app que abre'))
        console.log('  a dica do cabeçalho fala do selo:', ok((await text('[data-part="control-edit-hint"]'))?.includes('▢ troca o app')))
        console.log('  sem escolha o selo é claro e os botões têm a dica de sempre:', ok((await evaluate(`document.querySelector('[data-edit-app="snip"]').className.includes('bg-neutral-100')`)) && (await has('[data-edit-slot="windows"] [title="Captura de tela"]'))))
        console.log('  clicar no selo não esconde nem salva nada:', await (async () => { await clearSent(); await press('[data-edit-app="taskmgr"]'); const bad = (await sent('notchConfigSave')).length > 0 || (await has('[data-edit-slot][data-edit-hidden]')); return ok(!bad) })())
        await key('Escape'); await sleep(250) // fecha a folha que o clique abriu
        console.log('  cabe e nada gira em loop:', JSON.stringify(await loops()), ok((await loops()).length === 0))
        await shot(`botoes-selo-${size}-${theme}-1-padrao`, v)
        // Com escolha salva: selo aceso e dica "Captura de tela · ShareX"
        await openControl({ v, theme, settings: { buttonApps: { snip: SHARE } } })
        await edit()
        console.log('  com ShareX escolhido o selo da Captura fica aceso e os outros não:', ok((await evaluate(`document.querySelector('[data-edit-app="snip"]').className.includes('bg-sky-300')`)) && (await evaluate(`document.querySelector('[data-edit-app="taskmgr"]').className.includes('bg-neutral-100')`))))
        console.log('  a dica do botão diz o app:', ok(await has('[data-edit-slot="windows"] [title="Captura de tela · ShareX"]')))
        await shot(`botoes-selo-${size}-${theme}-2-escolhido`, v)
        await edit()
        console.log('  fora da edição a dica continua com o app:', ok(await has('[data-part="tools-windows"] [title="Captura de tela · ShareX"]')))
      }
      await resetView()
    },

    // Selo → folha na coluna da direita → buscar "sha" → ShareX → salva buttonApps.snip e fecha
    async 'botoes-escolher'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Escolher o app, notch ${size}, tema ${theme}`)
        await openControl({ v, theme })
        await edit()
        await openSheet('snip', { list: false })
        console.log('  a folha abre na coluna da direita com o título "Abrir com · Captura":', JSON.stringify(await sheetTitle()), ok((await sheetTitle()) === 'Abrir com · Captura'))
        console.log('  a folha não cobre os controles e cabe no painel:', JSON.stringify(await sheetFit()), ok((await sheetFit()).length === 0))
        console.log('  antes da lista chegar a folha diz "Lendo a lista de apps...":', ok(await evaluate(`document.querySelector(${JSON.stringify(SHEET)}).textContent.includes('Lendo a lista de apps')`)))
        await host({ type: 'appList', apps: APPS, pinned: [] }); await sleep(300)
        const r0 = await rows()
        console.log('  1ª linha "Padrão do sistema (Captura de Tela)" já marcada; sem "Programas conhecidos" no Windows:', ok(r0[0] === 'default' && (await text(`${SHEET} [data-app-choice="default"]`)) === 'Padrão do sistema (Captura de Tela)' && (await has(`${SHEET} [data-app-choice="default"][aria-pressed="true"]`)) && !(await evaluate(`document.querySelector(${JSON.stringify(SHEET)}).textContent.includes('Programas conhecidos')`))))
        console.log('  a lista mostra os apps do Menu Iniciar em ordem alfabética:', JSON.stringify(r0.slice(1, 4)), ok(r0.length === 1 + APPS.length && r0[1] === 'app:aumid:calc'))
        console.log('  rodapé com a dica do Menu Iniciar:', ok((await evaluate(`document.querySelector(${JSON.stringify(SHEET)}).textContent.includes('Crie um atalho do app no Menu Iniciar')`))))
        console.log('  nada em loop e sem animação infinita na folha:', JSON.stringify(await loops()), ok((await loops()).length === 0))
        await shot(`botoes-escolher-${size}-${theme}-1-folha`, v)
        await typeSearch('sha')
        const found = await rows()
        console.log('  busca "sha": só o ShareX (além do Padrão):', JSON.stringify(found), ok(same(found, ['default', 'app:' + SHARE.id])))
        console.log('  o campo avisou o host que digita (teclado ligado):', ok((await sent('keyboard')).some((m) => m.on === true)))
        await shot(`botoes-escolher-${size}-${theme}-2-busca`, v)
        await clearSent()
        await press(`${SHEET} [data-app-choice="app:${SHARE.id.replace(/\\/g, '\\\\')}"]`)
        const save = await lastSave()
        console.log('  salva notchConfigSave com buttonApps.snip = ShareX:', JSON.stringify(save?.buttonApps), ok(save && same(save.buttonApps, { snip: SHARE })))
        console.log('  não mexe no desenho (control igual):', JSON.stringify(save?.control), ok(save && same(save.control, { order: {}, hidden: [], sizes: {} })))
        console.log('  a folha fecha sozinha e a edição continua:', ok(!(await has(SHEET)) && (await has('[data-part="control-edit"][aria-pressed="true"]'))))
        console.log('  o selo da Captura acende e a dica diz ShareX:', ok((await evaluate(`document.querySelector('[data-edit-app="snip"]').className.includes('bg-sky-300')`)) && (await has('[data-edit-slot="windows"] [title="Captura de tela · ShareX"]'))))
        console.log('  teclado solto depois de fechar:', ok(await (async () => { await sleep(400); const k = await sent('keyboard'); return k.at(-1)?.on === false })()))
        await shot(`botoes-escolher-${size}-${theme}-3-escolhido`, v)
        // Escolher outro app em outro botão mantém o anterior; trocar o mesmo botão troca
        await openSheet('taskmgr')
        console.log('  título "Abrir com · Tarefas":', ok((await sheetTitle()) === 'Abrir com · Tarefas'))
        await clearSent()
        await press(`${SHEET} [data-app-choice="app:aumid:monitor"]`)
        const s2 = await lastSave()
        console.log('  Tarefas = Monitor de Recursos e a Captura continua ShareX:', JSON.stringify(s2?.buttonApps), ok(s2 && s2.buttonApps.snip?.name === 'ShareX' && s2.buttonApps.taskmgr?.id === 'aumid:monitor' && s2.buttonApps.taskmgr.kind === 'app'))
        // O host devolve o notchConfig com o buttonApps: continua escolhido ao reabrir a folha
        await host({ type: 'notchConfig', ...SETTINGS, style: { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }, buttonApps: s2.buttonApps }); await sleep(300)
        await openSheet('snip')
        console.log('  reabrir a folha da Captura: ShareX em negrito e marcado:', ok(await has(`${SHEET} [data-app-choice][aria-pressed="true"].font-semibold`) && (await text(`${SHEET} [aria-pressed="true"]`)) === 'ShareX'))
        await key('Escape'); await sleep(300)
        await resetView()
      }
    },

    // "Padrão do sistema" tira a escolha; o "Padrão" do desenho NÃO apaga a escolha de app
    async 'botoes-padrao'() {
      console.log('== Voltar ao padrão')
      const v = VIEWS.M
      await openControl({ v, settings: { buttonApps: { snip: SHARE, settings: { kind: 'app', id: 'aumid:terminal', name: 'Terminal' } }, control: { order: {}, hidden: ['brightness'] } } })
      await edit()
      await openSheet('snip')
      console.log('  com ShareX escolhido a linha do ShareX está marcada e o Padrão não:', ok((await text(`${SHEET} [aria-pressed="true"]`)) === 'ShareX' && !(await has(`${SHEET} [data-app-choice="default"][aria-pressed="true"]`))))
      await shot('botoes-padrao-1-escolhido', v)
      await clearSent()
      await press(`${SHEET} [data-app-choice="default"]`)
      const save = await lastSave()
      console.log('  "Padrão do sistema" tira só a Captura:', JSON.stringify(save?.buttonApps), ok(save && same(Object.keys(save.buttonApps), ['settings']) && save.buttonApps.settings.name === 'Terminal'))
      console.log('  mantém o desenho (Brilho escondido):', JSON.stringify(save?.control), ok(save && same(save.control.hidden, ['brightness'])))
      console.log('  a folha fechou e o selo apagou:', ok(!(await has(SHEET)) && (await evaluate(`document.querySelector('[data-edit-app="snip"]').className.includes('bg-neutral-100')`))))
      // "Padrão" do desenho: apaga o desenho, mas a escolha de app fica (o host devolve igual)
      await host({ type: 'notchConfig', ...SETTINGS, style: { dockSameAsNotch: true, notch: THEMES.padrao, dock: THEMES.padrao }, control: save.control, buttonApps: save.buttonApps }); await sleep(300)
      await press('[data-part="control-reset"]'); await clearSent(); await press('[data-part="control-reset"]')
      const reset = await lastSave()
      console.log('  "Padrão" do desenho zera o control e NÃO apaga a escolha do Terminal:', JSON.stringify({ c: reset?.control, b: reset?.buttonApps }), ok(reset && same(reset.control, { order: {}, hidden: [], sizes: {} }) && reset.buttonApps.settings?.name === 'Terminal'))
      await resetView()
    },

    // Linux: "Programas conhecidos" (launchOptions) + a lista dos .desktop; escolher Flameshot salva kind 'known'
    async 'botoes-linux'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Linux, notch ${size}, tema ${theme}`)
        await openControl({ v, theme, caps: LINUX_CAPS, controls: { ...NO_AVELL_CONTROLS, powerMode: null }, before: async () => host({ type: 'launchOptions', options: { snip: [{ id: 'flameshot', name: 'Flameshot' }, { id: 'ksnip', name: 'ksnip' }], taskmgr: [{ id: 'plasma-systemmonitor', name: 'Monitor do Sistema' }] } }) })
        console.log('  o grupo diz "Sistema ↗":', JSON.stringify(await windowsTitle()), ok((await windowsTitle()) === 'Sistema ↗'))
        await edit()
        await openSheet('snip')
        console.log('  1ª linha "Padrão do sistema (Automático (o 1º que existir))":', JSON.stringify(await text(`${SHEET} [data-app-choice="default"]`)), ok((await text(`${SHEET} [data-app-choice="default"]`)) === 'Padrão do sistema (Automático (o 1º que existir))'))
        const r = await rows()
        console.log('  "Programas conhecidos" com Flameshot e ksnip antes da lista:', JSON.stringify(r.slice(0, 4)), ok(same(r.slice(0, 3), ['default', 'known:flameshot', 'known:ksnip'])))
        console.log('  rodapé com o .desktop:', ok(await evaluate(`document.querySelector(${JSON.stringify(SHEET)}).textContent.includes('~/.local/share/applications')`)))
        console.log('  cabe:', JSON.stringify(await sheetFit()), ok((await sheetFit()).length === 0))
        await shot(`botoes-linux-${size}-${theme}-1-folha`, v)
        await clearSent()
        await press(`${SHEET} [data-app-choice="known:flameshot"]`)
        const save = await lastSave()
        console.log('  salva kind "known" com id flameshot:', JSON.stringify(save?.buttonApps), ok(save && same(save.buttonApps, { snip: { kind: 'known', id: 'flameshot', name: 'Flameshot' } })))
        // Tarefas só tem 1 programa conhecido; Config. nenhum (sem a seção)
        await openSheet('settings')
        console.log('  Config. sem programas conhecidos: sem a seção:', ok(!(await evaluate(`document.querySelector(${JSON.stringify(SHEET)}).textContent.includes('Programas conhecidos')`))))
        await key('Escape'); await sleep(250)
        // Host antigo (sem launchOptions): a folha abre só com o padrão e a lista
        await openControl({ v, theme, caps: LINUX_CAPS, controls: { ...NO_AVELL_CONTROLS, powerMode: null } })
        await edit(); await openSheet('snip')
        console.log('  sem launchOptions (host antigo) abre sem a seção e sem erro:', ok((await sheetTitle()) === 'Abrir com · Captura' && !(await evaluate(`document.querySelector(${JSON.stringify(SHEET)}).textContent.includes('Programas conhecidos')`))))
      }
      await resetView()
    },

    // launchResult: o título do grupo vira aviso âmbar por 5 s; só aparece na aba Controle; resposta inválida não faz nada
    async 'botoes-aviso'() {
      console.log('== Aviso "app não achado"')
      const v = VIEWS.M
      await openControl({ v, settings: { buttonApps: { snip: SHARE } } })
      console.log('  título de sempre:', JSON.stringify(await windowsTitle()), ok((await windowsTitle()) === 'Windows ↗'))
      await host({ type: 'launchResult', target: 'lock', ok: false, reason: 'failed', app: null, fallback: true }); await sleep(300)
      console.log('  alvo que não é dos 3 botões não avisa:', ok((await windowsTitle()) === 'Windows ↗'))
      await host({ type: 'launchResult', target: 'snip', ok: false, reason: 'missing', app: 'ShareX', fallback: true }); await sleep(300)
      const warn = await evaluate(`(() => { const p = document.querySelector('[data-part="tools-windows-group"] [data-part="group-title"]'); return { t: p.textContent.trim(), amber: p.className.includes('text-amber-300'), cut: p.scrollWidth > p.clientWidth + 1 } })()`)
      console.log('  o título vira o aviso em âmbar:', JSON.stringify(warn), ok(warn.t === 'ShareX não foi achado · abri o padrão' && warn.amber))
      console.log('  o aviso cabe no grupo (sem corte):', ok(!warn.cut))
      console.log('  nada em loop:', JSON.stringify(await loops()), ok((await loops()).length === 0))
      await shot('botoes-aviso-1-aviso', v)
      await sleep(5200)
      const back = await evaluate(`(() => { const p = document.querySelector('[data-part="tools-windows-group"] [data-part="group-title"]'); return { t: p.textContent.trim(), amber: p.className.includes('text-amber-300') } })()`)
      console.log('  depois de 5 s volta a "Windows ↗":', JSON.stringify(back), ok(back.t === 'Windows ↗' && !back.amber))
      await host({ type: 'launchResult', target: 'taskmgr', ok: false, reason: 'failed', app: 'Monitor', fallback: false }); await sleep(300)
      console.log('  falha sem padrão (fallback false):', JSON.stringify(await windowsTitle()), ok((await windowsTitle()) === 'Monitor não abriu'))
      await sleep(5200)
      await resetView()
    },

    // Esc: o 1º fecha a folha (a edição fica), o 2º sai da edição, o 3º fecha o notch; sair da edição fecha a folha; campo de busca com Esc também fecha
    async 'botoes-esc'() {
      console.log('== Esc e sair da edição')
      const v = VIEWS.M
      await openControl({ v })
      await edit()
      await openSheet('snip')
      await key('Escape'); await sleep(300)
      console.log('  1º Esc fecha a folha e a edição continua:', ok(!(await has(SHEET)) && (await has('[data-part="control-edit"][aria-pressed="true"]')) && (await has('[data-edit-item]'))))
      await openSheet('snip')
      await press('input[aria-label="Buscar app"]')
      await key('Escape'); await sleep(300)
      console.log('  com o campo de busca em foco o Esc também fecha só a folha:', ok(!(await has(SHEET)) && (await has('[data-part="control-edit"][aria-pressed="true"]'))))
      await key('Escape'); await sleep(300)
      console.log('  2º Esc sai da edição (notch aberto):', ok(!(await has('[data-edit-item]')) && (await has('[data-part="control-edit"]'))))
      await key('Escape'); await sleep(600)
      console.log('  3º Esc fecha o notch:', ok(!(await has('[data-part="control-edit"]'))))
      await openControl({ v })
      await edit()
      await openSheet('settings')
      await edit() // Concluir com a folha aberta
      console.log('  Concluir a edição fecha a folha:', ok(!(await has(SHEET)) && !(await has('[data-edit-item]'))))
      await edit(); await openSheet('settings')
      await clickText('Agora'); await sleep(300)
      await clickText('Controle'); await sleep(300)
      console.log('  trocar de aba também:', ok(!(await has(SHEET)) && !(await has('[data-edit-item]'))))
      await edit(); await openSheet('snip')
      await press(`${SHEET} button[aria-label^="Voltar"]`)
      console.log('  o ‹ da folha fecha só a folha:', ok(!(await has(SHEET)) && (await has('[data-edit-item]'))))
      await resetView()
    },
  }
}
