// Cenas do preview: Central › Aba Controle editável (lápis do cabeçalho: esconder, mostrar e mudar a ordem dos itens). PREVIEW_SLOT=127.
// O preview não tem host: a cena manda controls, system, quick, vpn e tailscale e confere o que a interface desenha e o que ela manda de volta (notchConfigSave).
// Notch M e G, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=127 NOTCH_DIST=<dist> node tools/preview.mjs <pasta-saida> controle-padrao,controle-editar,controle-arrastar,controle-salvo,controle-maquinas,controle-modos,controle-esc,controle-carregando
// A cena do celular (`controle-celular`) fica na celular-notch-note.mjs (ponte e PWA de verdade): PREVIEW_SLOT=127 node tools/preview.mjs <pasta> celular-notch-note
export default function scenes(ctx) {
  const { fs, path, OUT, VW, call, evaluate, host, mouse, click, clickText, sleep, load, SETTINGS, CONTROLS, SYSTEM, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }
  const IDLE = [SESSIONS[1]]
  // Tudo disponível: Avell, GPU, Bluetooth, Modo Jogo, Tailscale, VPN, Docker, celular, impressora
  const WIN_CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true, avell: true, gpu: true, bluetooth: true, gameMode: true, background: true, docker: true, printer: true, phone: true } }
  // ThinkPad: sem Avell, sem GPU da NVIDIA
  const THINKPAD_CAPS = { ...WIN_CAPS, caps: { ...WIN_CAPS.caps, avell: false, gpu: false } }
  const LINUX_CAPS = { platform: 'linux', shell: 'electron', hostVersion: 'preview', caps: { quickSettings: false, avell: false, gpu: false, tailscale: false, vpn: false, gameMode: false, background: false, bluetooth: true } }
  const FULL_CONTROLS = { ...CONTROLS, wifi: { available: true, on: true, name: 'Casa 5G' }, powerMode: 'balanced' }
  const NO_AVELL_CONTROLS = { ...FULL_CONTROLS, avell: null }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const VPN = { type: 'vpn', available: true, reason: null, items: [{ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'off', control: 'none', error: null }] }
  const TAILSCALE = { type: 'tailscale', available: true, state: 'stopped', reason: null }
  const ACCESSORY = { type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 72, charging: false, hasBattery: true }] }

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const c = await center(sel)
    if (!c) { console.log('  não achado:', sel); return false }
    await click(c[0], c[1]); await sleep(350)
    return true
  }
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  // Esc de verdade (CDP): window.dispatchEvent fecharia o notch todo
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { Escape: 27, ArrowLeft: 37, ArrowRight: 39 }[k] ?? 0 })
  const lastSave = async () => (await sent('notchConfigSave')).at(-1)

  // O que a aba mostra agora (sem a camada de edição): a ordem de cada grupo e o que há na tela
  const layout = () =>
    evaluate(`(() => {
      const plain = (s) => [...document.querySelectorAll(s)].filter((b) => !b.hasAttribute('data-edit-item'))
      const first = (e) => (e.querySelector('span span') ?? e).textContent.trim()
      return {
        sliders: plain('[data-part="sliders"] [role=slider]').map((e) => e.getAttribute('aria-label')),
        tiles: plain('[data-part="tiles"] button').filter((b) => b.className.includes('h-[44px]')).map((b) => first(b)),
        connections: [...document.querySelectorAll('[data-part="quick-toggles"] [data-part]')].map((e) => e.getAttribute('data-part').replace('-toggle', '')),
        power: document.querySelector('[data-part="power"] p')?.textContent.trim() ?? null,
        stats: [...document.querySelectorAll('[data-part="stats"] > *')].map((e) => e.textContent.trim().slice(0, 8)),
        screens: plain('[data-part="tools-notch"] button').map((b) => b.textContent.trim()),
        windows: plain('[data-part="tools-windows"] button').map((b) => b.textContent.trim()),
        titles: [...document.querySelectorAll('[data-part="group-title"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()),
        tileSpans: [...document.querySelectorAll('[data-part="tiles"] [data-cell]')].map((c) => c.getAttribute('data-span')),
      }
    })()`)
  const editIds = () => evaluate(`[...document.querySelectorAll('[data-edit-item]')].map((b) => b.getAttribute('data-edit-item'))`)
  // Lado do quadradinho de um item escondido (Blocos e Conexões na edição): [largura, altura] em px
  const squareSize = (id) => evaluate(`(() => { const s = document.querySelector('[data-edit-square] [data-edit-item="${id}"]')?.closest('[data-edit-slot]'); if (!s) return null; const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })()`)
  const editSlots = (group) => evaluate(`[...document.querySelectorAll('[data-edit-slot=${JSON.stringify(group)}]')].map((e) => e.querySelector('[data-edit-item]').getAttribute('data-edit-item'))`)
  // Nada passa do cartão nem do painel e nenhum texto ficou truncado
  const fit = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch').getBoundingClientRect(); const out = [];
      for (const section of document.querySelectorAll('.notch section.card')) {
        const c = section.getBoundingClientRect();
        if (section.scrollHeight > section.clientHeight + 1 && !section.className.includes('card-scroll')) out.push('o cartão rola: ' + section.scrollHeight + ' > ' + section.clientHeight);
        for (const e of section.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > n.bottom - 4 && !e.className.toString().includes('absolute')) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 30));
          if (e.hasAttribute('data-edit-item') && (r.right > c.right + 8 || r.left < c.left - 8)) out.push('selo fora do cartão: ' + e.getAttribute('data-edit-item'));
        }
      }
      return [...new Set(out)].slice(0, 8)
    })()`)
  // Animações em loop que a edição acrescentou (o brilho `notch-breathe` do notch já existia antes do lápis): nenhuma
  let loopBase = []
  const loopNames = () => evaluate(`document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
  const loops = async () => (await loopNames()).filter((n) => !loopBase.includes(n))

  // `drop`: tipos de mensagem que o host falso NÃO manda no carregamento (o `load` do preview sempre manda controls e system): simula a janela antes da 1ª leitura
  async function openControl({ v = VIEWS.M, theme = 'padrao', control, caps = WIN_CAPS, controls = FULL_CONTROLS, system = SYSTEM, accessories = false, settings = {}, placement = NOTCH_PLACEMENT, before, drop = null } = {}) {
    await setView(v)
    const st = { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }
    const guard = drop ? (await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const orig = window.__host; const drop = new Set(${JSON.stringify(drop)}); window.__host = (m) => { if (window.__dropOn !== false && drop.has(m?.type)) return; return orig(m) } })()` })).identifier : null
    await load({ settings: { ...SETTINGS, style: st, layout: 'notch', ...(control ? { control } : {}), ...settings }, placement, sessions: IDLE })
    if (guard) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: guard })
    await host({ type: 'capabilities', ...caps })
    if (before) await before()
    if (settings.thin) { await mouse('mouseMoved', v.w / 2, 2); await sleep(900) } // Modo fino: o mouse parado na linha abre o painel
    else if (settings.layout === 'dock') { await clickText('Abrir o painel'); await sleep(700) }
    else { await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700) }
    await clickText('Controle'); await sleep(300)
    if (controls) await host({ type: 'controls', ...controls })
    if (system) await host({ type: 'system', ...system })
    await host(quick); await host(VPN); await host(TAILSCALE)
    if (accessories) await host(ACCESSORY)
    await sleep(350)
  }
  const edit = async () => {
    if (!(await has('[data-edit-item]'))) loopBase = await loopNames() // o que já girava antes de ligar o lápis
    return press('[data-part="control-edit"]')
  }
  const DEFAULT = {
    sliders: ['Brilho', 'Volume'],
    tiles: ['Wi-Fi', 'Bluetooth', 'Modo Jogo'],
    connections: ['airplane', 'hotspot', 'display', 'tailscale', 'vpn'],
    screens: ['2º plano', 'Docker', 'ABNT'].filter(Boolean),
    windows: ['Config.', 'Tarefas', 'Captura', 'Bloquear', 'Avell'],
  }
  const IDS_ALL = ['brightness', 'volume', 'wifi', 'bluetooth', 'gameMode', 'airplane', 'hotspot', 'display', 'tailscale', 'vpn', 'power', 'cpu', 'ram', 'gpu', 'gpu', 'battery', 'background', 'printer', 'keyboard', 'settings', 'taskmgr', 'snip', 'lock', 'avell']

  return {
    // Sem a chave `control` a aba é a de hoje; o lápis só aparece na aba Controle (e a edição não existe fora dela)
    async 'controle-padrao'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Controle sem control, notch ${size}, tema ${theme}`)
        await openControl({ v, theme })
        const l = await layout()
        console.log('  sliders, blocos, conexões e ferramentas na ordem de sempre:', JSON.stringify({ s: l.sliders, t: l.tiles, c: l.connections, w: l.windows }), ok(same(l.sliders, DEFAULT.sliders) && same(l.tiles, DEFAULT.tiles) && same(l.connections, DEFAULT.connections) && same(l.windows, DEFAULT.windows)))
        console.log('  telas do notch (2º plano, Impressora, teclado):', JSON.stringify(l.screens), ok(l.screens[0] === '2º plano' && l.screens.includes('Impressora')))
        console.log('  energia "Modo Avell" e os 3 blocos com 1 coluna cada:', JSON.stringify(l.power), JSON.stringify(l.tileSpans), ok(l.power === 'Modo Avell' && same(l.tileSpans, ['1', '1', '1'])))
        console.log('  títulos dos grupos (Conexões, Modo Avell, Telas, Windows ↗):', JSON.stringify(l.titles), ok(l.titles.includes('Conexões') && l.titles.includes('Telas') && l.titles.some((t) => t.startsWith('Windows'))))
        console.log('  lápis na aba Controle (aria-pressed false), sem camada de edição:', ok((await has('[data-part="control-edit"][aria-pressed="false"]')) && (await count('[data-edit-item]')) === 0))
        console.log('  o chip de uso do cabeçalho continua no lugar e a dica não existe:', ok(!(await has('[data-part="control-edit-hint"]'))))
        console.log('  cabe: nada corta, nada trunca:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`controle-padrao-${size}-${theme}`, v)
        await clickText('Agora'); await sleep(300)
        console.log('  nas outras abas o lápis some:', ok(!(await has('[data-part="control-edit"]'))))
        await clickText('Controle'); await sleep(300)
        console.log('  de volta à Controle o lápis volta:', ok(await has('[data-part="control-edit"]')))
      }
      await resetView()
    },

    // Lápis → todo item disponível ganha [data-edit-item]; clicar não aciona a função; esconde, salva, e "Concluir" tira o escondido
    async 'controle-editar'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Editar, notch ${size}, tema ${theme}`)
        await openControl({ v, theme, accessories: true })
        await edit()
        const ids = await editIds()
        console.log('  edição ligada: lápis aceso, dica no cabeçalho e um botão por item:', ok((await has('[data-part="control-edit"][aria-pressed="true"]')) && (await has('[data-part="control-edit-hint"]'))), ids.length)
        console.log('  itens editáveis (GPU e VRAM contam 2):', JSON.stringify(ids), ok(same([...new Set(ids)].sort(), [...new Set(IDS_ALL)].sort())))
        console.log('  sem "Padrão" enquanto nada mudou:', ok(!(await has('[data-part="control-reset"]'))))
        console.log('  cabe na edição (selos dentro do cartão, nada cortado):', JSON.stringify(await fit()), ok((await fit()).length === 0))
        console.log('  nada em loop:', JSON.stringify(await loops()), ok((await loops()).length === 0))
        await shot(`controle-editar-${size}-${theme}-1-editando`, v)
        // Clicar no Wi-Fi NÃO liga nem desliga: nenhuma mensagem radio; esconde e salva
        await clearSent()
        await press('[data-edit-item="wifi"]')
        const radio = await sent('radio')
        const save = await lastSave()
        console.log('  clique no Wi-Fi não manda radio:', ok(radio.length === 0))
        console.log('  salva control.hidden = [wifi]:', JSON.stringify(save?.control), ok(save && same(save.control.hidden, ['wifi']) && same(save.control.order, {})))
        console.log('  o Wi-Fi fica apagado no lugar (tracejado) e o selo vira +:', ok(await has('[data-edit-slot="tiles"][data-edit-hidden]')))
        console.log('  o Wi-Fi escondido vira um quadradinho de 44 px (0 colunas) e os outros dois blocos dividem a fileira:', JSON.stringify({ spans: (await layout()).tileSpans, quadrado: await squareSize('wifi') }), ok(same((await layout()).tileSpans, ['0', '1', '1']) && same(await squareSize('wifi'), [44, 44])))
        console.log('  agora aparece "Padrão":', ok(await has('[data-part="control-reset"]')))
        await shot(`controle-editar-${size}-${theme}-2-escondido`, v)
        // Esconde também Brilho, Projetar e Captura; mostra o Wi-Fi de novo e esconde de novo
        await press('[data-edit-item="brightness"]'); await press('[data-edit-item="display"]'); await press('[data-edit-item="snip"]')
        console.log('  esconde Brilho, Projetar e Captura (salvos):', JSON.stringify((await lastSave())?.control.hidden), ok(same([...(await lastSave()).control.hidden].sort(), ['brightness', 'display', 'snip', 'wifi'])))
        await edit() // Concluir
        const l = await layout()
        console.log('  Concluir: edição desligada, sem camada de edição:', ok((await count('[data-edit-item]')) === 0 && (await has('[data-part="control-edit"][aria-pressed="false"]'))))
        console.log('  Wi-Fi, Brilho, Projetar e Captura sumiram:', JSON.stringify({ s: l.sliders, t: l.tiles, c: l.connections, w: l.windows }), ok(same(l.sliders, ['Volume']) && same(l.tiles, ['Bluetooth', 'Modo Jogo']) && !l.connections.includes('display') && !l.windows.includes('Captura')))
        console.log('  os 2 blocos que sobram dividem a fileira (1 coluna cada, mesma largura):', JSON.stringify(l.tileSpans), ok(same(l.tileSpans, ['1', '1'])))
        console.log('  cabe depois de esconder:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`controle-editar-${size}-${theme}-3-concluido`, v)
        // O que foi escondido continua escondido ao reabrir (o host devolve o notchConfig com control)
        const control = (await lastSave()).control
        await host({ type: 'notchConfig', ...SETTINGS, style: { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }, control }); await sleep(300)
        console.log('  depois do notchConfig do host o desenho continua:', ok(same((await layout()).tiles, ['Bluetooth', 'Modo Jogo'])))
        // "Padrão": 2 cliques em 4 s apagam tudo
        await edit()
        await press('[data-part="control-reset"]')
        console.log('  1º clique em "Padrão" só arma ("Voltar ao padrão?"):', ok((await evaluate(`document.querySelector('[data-part="control-reset"]')?.textContent.trim()`)) === 'Voltar ao padrão?'))
        await clearSent(); await press('[data-part="control-reset"]')
        const reset = await lastSave()
        console.log('  2º clique volta ao padrão e salva control vazio:', JSON.stringify(reset?.control), ok(reset && same(reset.control, { order: {}, hidden: [], sizes: {} })))
        await edit(); await sleep(200)
        console.log('  tudo de volta:', ok(same((await layout()).tiles, DEFAULT.tiles) && same((await layout()).sliders, DEFAULT.sliders)))
      }
      await resetView()
    },

    // Arrastar muda a ordem dentro do grupo; o teclado move uma casa; soltar fora cancela
    async 'controle-arrastar'() {
      console.log('== Arrastar, notch M')
      const v = VIEWS.M
      await openControl({ v })
      await edit()
      const drag = async (fromSel, toSel, { drop = true, steps = 8 } = {}) => {
        const a = await center(fromSel)
        const b = typeof toSel === 'string' ? await center(toSel) : toSel
        await mouse('mouseMoved', a[0], a[1]); await sleep(60)
        await mouse('mousePressed', a[0], a[1], 'left', 1); await sleep(60)
        for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps, 'left'); await sleep(25) }
        await sleep(80)
        const mid = await evaluate(`(() => { const e = document.querySelector('[data-edit-slot][style*="translate:"]'); return { moving: !!e, drop: [...document.querySelectorAll('[data-edit-slot][data-drop]')].map((s) => s.querySelector('[data-edit-item]').getAttribute('data-edit-item')) } })()`)
        if (drop) await mouse('mouseReleased', b[0], b[1], 'left', 1)
        await sleep(350)
        return mid
      }
      // Tailscale para a 1ª vaga de Conexões
      await clearSent()
      const first = await center('[data-edit-item="airplane"]')
      const mid = await drag('[data-edit-item="tailscale"]', [first[0] - 10, first[1]])
      console.log('  durante o arrasto o item segue o mouse e a vaga de destino fica marcada:', JSON.stringify(mid), ok(mid.moving && same(mid.drop, ['airplane'])))
      await shot('controle-arrastar-1-meio', v)
      let save = await lastSave()
      console.log('  Tailscale vira o 1º de Conexões:', JSON.stringify(save?.control.order), ok(save?.control.order.connections?.[0] === 'tailscale'))
      console.log('  o painel não ficou preso (onTyping solto):', ok(!(await has('[data-edit-slot][style*="scale:"]'))))
      console.log('  ordem na tela:', JSON.stringify(await editSlots('connections')), ok(same(await editSlots('connections'), ['tailscale', 'airplane', 'hotspot', 'display', 'vpn'])))
      // Bloquear para a 1ª vaga de Windows
      const win = await center('[data-edit-item="settings"]')
      await drag('[data-edit-item="lock"]', [win[0] - 8, win[1]])
      save = await lastSave()
      console.log('  Bloquear vira o 1º de Windows:', JSON.stringify(save?.control.order.windows), ok(save?.control.order.windows?.[0] === 'lock'))
      // O arrasto não esconde nada (o clique que sobra é engolido)
      console.log('  arrastar não esconde: nada escondido:', JSON.stringify(save?.control.hidden), ok(save && save.control.hidden.length === 0))
      // Soltar fora do grupo cancela
      await clearSent()
      const orderBefore = await editSlots('windows')
      await drag('[data-edit-item="taskmgr"]', [400, 300])
      console.log('  soltar fora do grupo não muda nada:', JSON.stringify({ salvou: (await sent('notchConfigSave')).length, ordem: await editSlots('windows') }), ok((await sent('notchConfigSave')).length === 0 && same(await editSlots('windows'), orderBefore)))
      // Seta para a esquerda no teclado: uma casa
      await clearSent()
      await evaluate(`document.querySelector('[data-edit-item="vpn"]').focus()`)
      await key('ArrowLeft'); await sleep(300)
      console.log('  ← move o VPN uma casa para a esquerda:', JSON.stringify(await editSlots('connections')), ok(same(await editSlots('connections'), ['tailscale', 'airplane', 'hotspot', 'vpn', 'display'])))
      console.log('  e o foco volta para o botão:', ok((await evaluate(`document.activeElement?.getAttribute('data-edit-item')`)) === 'vpn'))
      await key('ArrowRight'); await sleep(300)
      console.log('  → devolve:', ok(same(await editSlots('connections'), ['tailscale', 'airplane', 'hotspot', 'display', 'vpn'])))
      // Esc no meio do arrasto cancela só o arrasto
      await clearSent()
      const tool = await center('[data-edit-item="snip"]')
      const dest = await center('[data-edit-item="settings"]')
      await mouse('mouseMoved', tool[0], tool[1]); await mouse('mousePressed', tool[0], tool[1], 'left', 1)
      for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', tool[0] + ((dest[0] - tool[0]) * i) / 6, tool[1], 'left'); await sleep(25) }
      await key('Escape'); await sleep(200)
      await mouse('mouseReleased', dest[0], dest[1], 'left', 1); await sleep(300)
      console.log('  Esc no arrasto cancela: nada salvo, continua editando:', JSON.stringify({ salvou: (await sent('notchConfigSave')).length }), ok((await sent('notchConfigSave')).length === 0 && (await has('[data-part="control-edit"][aria-pressed="true"]'))))
      await shot('controle-arrastar-2-depois', v)
      console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
      await resetView()
    },

    // O que veio salvo: respeita o válido, ignora o resto (id desconhecido, Avell num ThinkPad), título do grupo some quando tudo dele está escondido
    async 'controle-salvo'() {
      console.log('== Salvo, notch M')
      const v = VIEWS.M
      const control = {
        order: { connections: ['vpn', 'tailscale', 'hotspot', 'display', 'airplane'], windows: ['lock', 'avell', 'settings', 'taskmgr', 'snip'], inventado: ['x'], tiles: ['gameMode', 'wifi', 'nada'] },
        hidden: ['brightness', 'snip', 'desconhecido', 'display'],
      }
      await openControl({ v, control, caps: THINKPAD_CAPS, controls: NO_AVELL_CONTROLS })
      let l = await layout()
      console.log('  ordem salva (Conexões e Windows), sem Avell e sem o escondido:', JSON.stringify({ c: l.connections, w: l.windows }), ok(same(l.connections, ['vpn', 'tailscale', 'hotspot', 'airplane']) && same(l.windows, ['Bloquear', 'Config.', 'Tarefas'])))
      console.log('  Blocos na ordem salva, sem id inventado:', JSON.stringify(l.tiles), ok(same(l.tiles, ['Modo Jogo', 'Wi-Fi', 'Bluetooth'])))
      console.log('  Bluetooth entra depois do Wi-Fi (posição padrão relativa) e o id inventado sumiu:', ok(!JSON.stringify(l).includes('nada')))
      console.log('  Brilho escondido:', JSON.stringify(l.sliders), ok(same(l.sliders, ['Volume'])))
      console.log('  ThinkPad: "Energia" e sem GPU:', JSON.stringify(l.power), ok(l.power === 'Energia' && !l.stats.some((s) => s.startsWith('GPU'))))
      await shot('controle-salvo-1-ordem', v)
      await edit()
      console.log('  na edição o escondido aparece apagado e o Avell continua fora:', ok(((await editIds()).includes('brightness')) && !(await editIds()).includes('avell') && (await editIds()).includes('snip')))
      console.log('  "Padrão" aparece (o desenho não é o padrão):', ok(await has('[data-part="control-reset"]')))
      await shot('controle-salvo-2-editando', v)
      await edit()
      // Telas inteira escondida: o título "Telas" some
      const all = { order: {}, hidden: ['background', 'docker', 'printer', 'phone', 'keyboard'] }
      await openControl({ v, control: all })
      l = await layout()
      console.log('  grupo "Telas" todo escondido: sem título e sem botões:', JSON.stringify({ titles: l.titles, screens: l.screens }), ok(!l.titles.includes('Telas') && l.screens.length === 0))
      // Cartão da esquerda todo escondido: aviso
      const left = { order: {}, hidden: ['brightness', 'volume', 'wifi', 'bluetooth', 'gameMode', 'airplane', 'hotspot', 'display', 'tailscale', 'vpn'] }
      await openControl({ v, control: left })
      l = await layout()
      const msg = await evaluate(`(() => { const p = document.querySelector('[data-part="empty"]'); return p && getComputedStyle(p).display !== 'none' ? p.textContent.trim() : null })()`)
      console.log('  cartão da esquerda vazio: sem título "Conexões" e o aviso do lápis:', JSON.stringify({ titles: l.titles, msg }), ok(!l.titles.includes('Conexões') && msg === 'Nada à mostra aqui. Use o lápis para mostrar'))
      await shot('controle-salvo-3-esquerda-vazia', v)
      await edit()
      console.log('  na edição tudo volta (apagado) e o aviso some:', ok(((await editIds()).includes('wifi')) && (await evaluate(`(() => { const p = document.querySelector('[data-part="empty"]'); return !p || getComputedStyle(p).display === 'none' })()`))))
      await resetView()
    },

    // ThinkPad (sem Avell e sem GPU) e Linux (sem quickSettings e sem energia): na edição só aparece o que existe
    async 'controle-maquinas'() {
      const v = VIEWS.M
      console.log('== ThinkPad (sem Avell, sem GPU)')
      await openControl({ v, caps: THINKPAD_CAPS, controls: NO_AVELL_CONTROLS })
      await edit()
      let ids = await editIds()
      console.log('  sem avell, gpu nem o botão Avell:', JSON.stringify(ids), ok(!ids.includes('avell') && !ids.includes('gpu') && ids.includes('power')))
      console.log('  energia do Windows:', ok((await layout()).power === 'Energia'))
      await shot('controle-maquinas-1-thinkpad', v)
      console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
      console.log('== Linux (sem quickSettings, sem energia)')
      await openControl({ v, caps: LINUX_CAPS, controls: { ...NO_AVELL_CONTROLS, powerMode: null } })
      await edit()
      ids = await editIds()
      console.log('  sem Conexões e sem energia:', JSON.stringify(ids), ok(!ids.some((i) => ['airplane', 'hotspot', 'display', 'tailscale', 'vpn', 'power', 'gameMode'].includes(i))))
      console.log('  título "Conexões" não aparece:', ok(!(await layout()).titles.includes('Conexões')))
      await shot('controle-maquinas-2-linux', v)
      console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
      await resetView()
    },

    // Modo Dock e Modo fino: o lápis funciona, nada corta, nada gira em loop
    async 'controle-modos'() {
      for (const [name, v, opts] of [
        ['dock', VIEWS.M, { settings: { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true, edge: 'bottom' } }, placement: DOCK_PLACEMENT }],
        ['fino', VIEWS.M, { settings: { thin: true } }],
        ['G', VIEWS.G, { theme: 'floresta' }],
      ]) {
        console.log(`== Controle em ${name}`)
        await openControl({ v, ...opts, before: name === 'dock' ? async () => { await host({ type: 'dock', apps: ctx.baseApps(), foreground: null }); await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }) } : undefined })
        console.log('  lápis presente:', ok(await has('[data-part="control-edit"]')))
        await edit()
        console.log('  editando: botões por item e nada cortado:', (await count('[data-edit-item]')), JSON.stringify(await fit()), ok((await count('[data-edit-item]')) >= 20 && (await fit()).length === 0))
        console.log('  nenhuma animação em loop (document.getAnimations):', JSON.stringify(await loops()), ok((await loops()).length === 0))
        await shot(`controle-modos-${name}`, v)
        await press('[data-edit-item="snip"]'); await edit()
        console.log('  esconder e concluir funciona:', ok(!(await layout()).windows.includes('Captura')))
      }
      await resetView()
    },

    // Esc: o 1º sai da edição e o notch fica aberto; o 2º fecha; trocar de aba sai
    async 'controle-esc'() {
      console.log('== Esc e trocar de aba')
      const v = VIEWS.M
      await openControl({ v })
      await edit()
      await key('Escape'); await sleep(300)
      console.log('  1º Esc sai da edição e o notch continua aberto:', ok(!(await has('[data-edit-item]')) && (await has('[data-part="control-edit"]'))))
      await key('Escape'); await sleep(600)
      console.log('  2º Esc fecha o notch:', ok(!(await has('[data-part="control-edit"]'))))
      await openControl({ v })
      await edit()
      await clickText('Agora'); await sleep(300)
      await clickText('Controle'); await sleep(300)
      console.log('  trocar de aba sai da edição:', ok(!(await has('[data-edit-item]')) && (await has('[data-part="control-edit"][aria-pressed="false"]'))))
      await edit()
      await press('header button[aria-label="Ajustes"]'); await sleep(300)
      console.log('  abrir Ajustes sai da edição e o lápis some:', ok(!(await has('[data-part="control-edit"]'))))
      await press('header button[aria-label="Ajustes"]'); await sleep(300)
      console.log('  voltar mostra a Controle sem edição:', ok(!(await has('[data-edit-item]'))))
      // Tela interna (Som) volta para a principal ao ligar o lápis
      await press('button[title="Som: saída, microfone e apps"]'); await sleep(300)
      console.log('  entrou na tela Som:', ok(!(await has('[data-part="tiles"]'))))
      await edit(); await sleep(300)
      console.log('  lápis na tela Som leva à tela principal já editando:', ok((await has('[data-part="tiles"]')) && (await count('[data-edit-item]')) > 0))
      await resetView()
    },

    // Antes do 1º `controls`: "Energia" (nunca "Modo Avell") com caps.avell falso, blocos "Lendo…", sliders "…"; depois os valores de verdade
    async 'controle-carregando'() {
      console.log('== Antes da 1ª leitura do host (ThinkPad)')
      const v = VIEWS.M
      await openControl({ v, caps: THINKPAD_CAPS, controls: null, system: null, drop: ['controls', 'system'] })
      const text = () => evaluate(`document.querySelector('.notch').innerText.replace(/\\s+/g, ' ')`)
      let t = await text()
      console.log('  "Energia" e nunca "Modo Avell":', ok(/Energia/.test(t) && !/Modo Avell/.test(t)))
      console.log('  energia desativada (botões travados):', ok(await evaluate(`[...document.querySelectorAll('[data-part="power"] button')].every((b) => b.disabled)`)))
      console.log('  blocos dizem "Lendo…" (3):', ok((t.match(/Lendo…/g) ?? []).length >= 3), (t.match(/Lendo…/g) ?? []).length)
      console.log('  sliders mostram "…" e nunca "n/d":', ok((await evaluate(`[...document.querySelectorAll('[role=slider]')].map((s) => s.textContent)`)).every((x) => x.includes('…')) && !/n\/d/.test(t)))
      console.log('  "Desligado" não aparece nos blocos antes da leitura:', ok(!/Wi-Fi\s*Desligado|Bluetooth\s*Desligado/.test(t)))
      await shot('controle-carregando-1-antes', v)
      await evaluate('window.__dropOn = false') // agora o host "responde"
      await host({ type: 'controls', ...NO_AVELL_CONTROLS }); await host({ type: 'system', ...SYSTEM }); await sleep(400)
      t = await text()
      console.log('  depois: valores de verdade (Wi-Fi com o nome da rede, sem "Lendo…"):', ok(/Casa 5G/.test(t) && !/Lendo…/.test(t) && !/…\s*%/.test(t)))
      console.log('  depois: sliders com porcentagem e energia ativa:', ok((await evaluate(`[...document.querySelectorAll('[role=slider]')].map((s) => s.textContent)`)).every((x) => /%/.test(x)) && (await evaluate(`[...document.querySelectorAll('[data-part="power"] button')].every((b) => !b.disabled)`))))
      await shot('controle-carregando-2-depois', v)
      console.log('== Note com a Avell, antes da leitura')
      await openControl({ v, controls: null, system: null, drop: ['controls', 'system'] })
      t = await text()
      console.log('  com a capacidade avell, "Modo Avell" desde o início:', ok(/Modo Avell/.test(t)))
      await resetView()
    },
  }
}
