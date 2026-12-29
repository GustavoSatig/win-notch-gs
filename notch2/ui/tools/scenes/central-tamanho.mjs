// Cenas do preview: Central › Blocos largos (parte 3 de 3: aumentar e diminuir Blocos e Conexões no lápis da aba Controle). PREVIEW_SLOT=162.
// O preview não tem host: a cena manda controls, system, quick, vpn e tailscale e confere o que a interface desenha e o que ela manda de volta (notchConfigSave).
// Notch M e G, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=162 NOTCH_DIST=<dist> node tools/preview.mjs <pasta-saida> tamanho-padrao,tamanho-largo,tamanho-sem-espaco,tamanho-conexoes,tamanho-estouro,tamanho-edicao,tamanho-modos
// A prova do celular (`tamanho-celular`) fica dentro da `celular-notch-note` (ponte e PWA de verdade): PREVIEW_SLOT=162 node tools/preview.mjs <pasta> celular-notch-note
// Regressão: a cena `controle-editavel` (PREVIEW_SLOT=163) mudou de propósito só no que o quadradinho do escondido trocou (tileSpans no lugar de grid-cols-N).
export default function scenes(ctx) {
  const { fs, path, OUT, VW, call, evaluate, host, mouse, click, clickText, sleep, load, SETTINGS, CONTROLS, SYSTEM, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }
  const IDLE = [SESSIONS[1]]
  const WIN_CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true, avell: true, gpu: true, bluetooth: true, gameMode: true, background: true, docker: true, printer: true, phone: true } }
  const FULL_CONTROLS = { ...CONTROLS, wifi: { available: true, on: true, name: 'Casa 5G' }, powerMode: 'balanced' }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const VPN = { type: 'vpn', available: true, reason: null, items: [{ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'off', control: 'none', error: null }] }
  const TAILSCALE = { type: 'tailscale', available: true, state: 'stopped', reason: null }

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const attr = (sel, name) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(name)}) ?? null`)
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
  // Tecla de verdade (CDP), com Shift quando pedido (modifiers: 8)
  const key = (k, shift = false) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { Escape: 27, ArrowLeft: 37, ArrowRight: 39 }[k] ?? 0, modifiers: shift ? 8 : 0 })

  // Retângulos (arredondados em 0,1 px) das vagas de um grupo, na ordem do DOM, mais a fileira de cada uma (a posição vertical)
  const cells = (part) =>
    evaluate(`[...document.querySelectorAll('[data-part="${part}"] [data-cell]')].map((c) => { const r = c.getBoundingClientRect(); return { id: c.getAttribute('data-cell'), span: Number(c.getAttribute('data-span')), x: r.x, y: r.y, w: r.width, h: r.height } })`)
  const box = (part) => evaluate(`(() => { const r = document.querySelector('[data-part="${part}"]')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null })()`)
  // Altura do cartão da esquerda (o que "nunca pode passar da altura de hoje")
  const cardHeight = () => evaluate(`document.querySelector('[data-part="tiles"]')?.closest('section')?.getBoundingClientRect().height ?? null`)
  const noMouse = () => mouse('mouseMoved', 5, 5)
  const editIds = () => evaluate(`[...document.querySelectorAll('[data-edit-item]')].map((b) => b.getAttribute('data-edit-item'))`)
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
          if ((e.hasAttribute('data-edit-item') || e.hasAttribute('data-edit-size')) && (r.right > c.right + 8 || r.left < c.left - 8)) out.push('selo fora do cartão: ' + (e.getAttribute('data-edit-item') ?? e.getAttribute('data-edit-size')));
        }
      }
      return [...new Set(out)].slice(0, 8)
    })()`)
  // Animações em loop que a edição acrescentou (o brilho `notch-breathe` do notch já existia): nenhuma
  let loopBase = []
  const loopNames = () => evaluate(`document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
  const loops = async () => (await loopNames()).filter((n) => !loopBase.includes(n))

  async function openControl({ v = VIEWS.M, theme = 'padrao', control, caps = WIN_CAPS, controls = FULL_CONTROLS, settings = {}, placement = NOTCH_PLACEMENT, before } = {}) {
    await setView(v)
    const st = { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }
    await load({ settings: { ...SETTINGS, style: st, layout: 'notch', ...(control ? { control } : {}), ...settings }, placement, sessions: IDLE })
    await host({ type: 'capabilities', ...caps })
    if (before) await before()
    if (settings.thin) { await mouse('mouseMoved', v.w / 2, 2); await sleep(900) }
    else if (settings.layout === 'dock') { await clickText('Abrir o painel'); await sleep(700) }
    else { await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700) }
    await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...controls }); await host({ type: 'system', ...SYSTEM })
    await host(quick); await host(VPN); await host(TAILSCALE)
    await sleep(350)
  }
  const edit = async () => {
    if (!(await has('[data-edit-item]'))) loopBase = await loopNames()
    return press('[data-part="control-edit"]')
  }
  // O host devolve o desenho salvo (notchConfig com control): como no notch de verdade
  const echo = async (control, theme = 'padrao') => { await host({ type: 'notchConfig', ...SETTINGS, style: { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }, control }); await sleep(300) }

  // 3 colunas iguais como a grade de antes: (largura - 2 vãos de 8 px) / 3
  const third = (w) => (w - 16) / 3

  return {
    // Sem `sizes` a tela é a de hoje: blocos e pílulas nas mesmas larguras de coluna (±1 px), mesmas alturas (44 e 30), mesmo vão (8)
    async 'tamanho-padrao'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Sem sizes, notch ${size}, tema ${theme}`)
        await openControl({ v, theme })
        const tb = await box('tiles'); const t = await cells('tiles'); const c = await cells('quick-toggles'); const cb = await box('quick-toggles')
        console.log('  3 blocos, cada um com 1/3 da largura (±1 px) e 44 a 64 px de altura (cresce com a sobra do painel de 350):', JSON.stringify(t.map((x) => [x.id, Math.round(x.w), Math.round(x.h)])), ok(t.length === 3 && t.every((x) => near(x.w, third(tb.w)) && x.h >= 43.5 && x.h <= 64.5 && x.span === 1)))
        console.log('  vão de 8 px entre os blocos:', ok(near(t[1].x - (t[0].x + t[0].w), 8) && near(t[2].x - (t[1].x + t[1].w), 8)))
        console.log('  5 pílulas: 3 na 1ª fileira e 2 na 2ª, na mesma largura de coluna dos blocos (±1 px), 30 a 40 px de altura:', JSON.stringify(c.map((x) => [Math.round(x.x - cb.x), Math.round(x.y - cb.y), Math.round(x.w)])), ok(c.length === 5 && c.every((x) => near(x.w, third(cb.w)) && x.h >= 29.5 && x.h <= 40.5)))
        console.log('  as pílulas da 2ª fileira ficam nas colunas 1 e 2 (alinhadas com a de cima):', ok(near(c[3].x, c[0].x) && near(c[4].x, c[1].x) && c[3].y - c[0].y >= 37.5))
        console.log('  a coluna das pílulas é a mesma dos blocos:', ok(near(c[0].x, t[0].x) && near(c[0].w, t[0].w)))
        console.log('  nada de edição fora do lápis:', ok((await count('[data-edit-size]')) === 0 && (await count('[data-edit-square]')) === 0))
        // 2 blocos (Modo Jogo escondido) dividem a fileira como as 2 colunas de antes
        await openControl({ v, theme, control: { order: {}, hidden: ['gameMode'], sizes: {} } })
        const two = await cells('tiles'); const tb2 = await box('tiles')
        console.log('  2 blocos: metade da largura cada (±1 px):', JSON.stringify(two.map((x) => Math.round(x.w))), ok(two.length === 2 && two.every((x) => near(x.w, (tb2.w - 8) / 2))))
        console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`tamanho-padrao-${size}-${theme}`, v)
      }
      await resetView()
    },

    // Wi-Fi largo com o Modo Jogo escondido: 2 de 3 colunas; mesmo conteúdo; a metade da seta continua abrindo a tela Rede; o Padrão do desenho apaga
    async 'tamanho-largo'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Wi-Fi largo, notch ${size}, tema ${theme}`)
        await openControl({ v, theme, control: { order: {}, hidden: ['gameMode'], sizes: { wifi: 2 } } })
        const t = await cells('tiles'); const tb = await box('tiles')
        console.log('  Wi-Fi com o dobro da largura do Bluetooth (2 colunas contra 1):', JSON.stringify(t.map((x) => [x.id, x.span, Math.round(x.w)])), ok(t.length === 2 && t[0].span === 2 && near(t[0].w, 2 * t[1].w, 2) && near(t[0].w + t[1].w + 8, tb.w)))
        console.log('  a altura continua entre 44 e 64 px:', ok(t.every((x) => x.h >= 43.5 && x.h <= 64.5)))
        const text = await evaluate(`document.querySelector('[data-part="tiles"] [data-cell="wifi"]').innerText.replace(/\\s+/g, ' ').trim()`)
        console.log('  mesmo conteúdo do Wi-Fi (nome da rede):', JSON.stringify(text), ok(/Wi-Fi/.test(text) && /Casa 5G/.test(text)))
        console.log('  a metade da seta (Rede) continua dentro do bloco largo, à direita:', ok(await evaluate(`(() => { const s = document.querySelector('[data-part="tiles"] [data-cell="wifi"] button[title^="Rede:"]'); const c = document.querySelector('[data-part="tiles"] [data-cell="wifi"]'); if (!s || !c) return false; const a = s.getBoundingClientRect(); const b = c.getBoundingClientRect(); return Math.abs(a.right - b.right) < 1.5 && a.left > b.left + b.width / 2 })()`)))
        console.log('  cabe e nenhum texto truncado:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`tamanho-largo-${size}-${theme}`, v)
        // clicar no corpo do Wi-Fi largo liga e desliga o Wi-Fi como sempre (fora da edição)
        await clearSent()
        const c = await center('[data-part="tiles"] [data-cell="wifi"] button[title^="Wi-Fi:"]')
        await click(c[0], c[1]); await sleep(300)
        console.log('  clicar no corpo do bloco largo manda o rádio (como o bloco normal):', ok((await sent('radio')).length === 1))
      }
      await resetView()
    },

    // Sem espaço: com os 3 blocos a alça fica apagada e diz por quê; esconder um item libera; o clique alterna; Shift + setas
    async 'tamanho-sem-espaco'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Sem espaço, notch ${size}, tema ${theme}`)
        await openControl({ v, theme })
        await edit()
        console.log('  alça (↔) em cada bloco e cada pílula, nenhuma nos outros grupos:', JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-edit-size]')].map((b) => b.getAttribute('data-edit-size'))`)), ok(same(await evaluate(`[...document.querySelectorAll('[data-edit-size]')].map((b) => b.getAttribute('data-edit-size'))`), ['wifi', 'bluetooth', 'gameMode', 'airplane', 'hotspot', 'display', 'tailscale', 'vpn'])))
        console.log('  com os 3 blocos a alça do Wi-Fi está apagada e diz "Sem espaço nesta fileira":', ok((await attr('[data-edit-size="wifi"]', 'aria-disabled')) === 'true' && /Sem espaço nesta fileira: esconda um item para aumentar/.test((await attr('[data-edit-size="wifi"]', 'title')) ?? '')))
        await clearSent(); await press('[data-edit-size="wifi"]')
        console.log('  clicar na alça apagada não salva nada e não esconde o item:', ok((await sent('notchConfigSave')).length === 0 && (await count('[data-edit-hidden]')) === 0))
        console.log('  a alça fica no canto de baixo à direita e o selo − no de cima à direita (sem se cobrirem):', ok(await evaluate(`(() => { const s = document.querySelector('[data-edit-slot="tiles"]'); const h = s.querySelector('[data-edit-size]').getBoundingClientRect(); const sr = s.getBoundingClientRect(); return Math.abs(h.right - sr.right) < 5 && Math.abs(h.bottom - sr.bottom) < 5 })()`)))
        await shot(`tamanho-sem-espaco-${size}-${theme}-1-apagada`, v)
        // esconder o Modo Jogo libera o Wi-Fi
        await press('[data-edit-item="gameMode"]')
        console.log('  esconder o Modo Jogo acende a alça do Wi-Fi:', ok((await attr('[data-edit-size="wifi"]', 'aria-disabled')) === 'false'))
        await clearSent(); await press('[data-edit-size="wifi"]')
        let save = await lastSave()
        console.log('  clicar na alça alarga o Wi-Fi e salva control.sizes = { wifi: 2 }:', JSON.stringify(save?.control), ok(save && same(save.control.sizes, { wifi: 2 }) && same(save.control.hidden, ['gameMode'])))
        console.log('  alça acesa (aria-pressed) e o Wi-Fi com 2 colunas na tela:', ok((await attr('[data-edit-size="wifi"]', 'aria-pressed')) === 'true' && (await attr('[data-part="tiles"] [data-cell="wifi"]', 'data-span')) === '2'))
        await shot(`tamanho-sem-espaco-${size}-${theme}-2-largo`, v)
        // o Bluetooth não pode ficar largo junto (2 + 2 > 3)
        console.log('  com o Wi-Fi largo a alça do Bluetooth está apagada:', ok((await attr('[data-edit-size="bluetooth"]', 'aria-disabled')) === 'true'))
        await clearSent(); await press('[data-edit-size="wifi"]')
        save = await lastSave()
        console.log('  clicar de novo volta a normal e salva sizes vazio:', JSON.stringify(save?.control.sizes), ok(save && same(save.control.sizes, {})))
        // Shift + → aumenta, Shift + ← diminui (foco no botão do item)
        await clearSent()
        await evaluate(`document.querySelector('[data-edit-item="wifi"]').focus()`)
        await key('ArrowRight', true); await sleep(300)
        save = await lastSave()
        console.log('  Shift + → aumenta o Wi-Fi:', JSON.stringify(save?.control.sizes), ok(save && same(save.control.sizes, { wifi: 2 })))
        console.log('  e a seta sozinha (sem Shift) continua só mudando de lugar, sem mexer no tamanho:', await (async () => { await clearSent(); await key('ArrowRight'); await sleep(300); const s2 = await lastSave(); return ok(s2 && same(s2.control.sizes, { wifi: 2 }) && same(s2.control.order.tiles?.slice(0, 2), ['bluetooth', 'wifi'])) })())
        await evaluate(`document.querySelector('[data-edit-item="wifi"]').focus()`)
        await clearSent(); await key('ArrowLeft', true); await sleep(300)
        save = await lastSave()
        console.log('  Shift + ← diminui:', JSON.stringify(save?.control.sizes), ok(save && same(save.control.sizes, {})))
        console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
      }
      await resetView()
    },

    // Conexões: a altura do cartão não muda; o largo ocupa 2 colunas e a fileira incompleta mantém as colunas alinhadas; no máximo 6 vagas
    async 'tamanho-conexoes'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Conexões largas, notch ${size}, tema ${theme}`)
        await openControl({ v, theme })
        const h0 = await cardHeight()
        await openControl({ v, theme, control: { order: {}, hidden: [], sizes: { hotspot: 2 } } })
        const c = await cells('quick-toggles'); const cb = await box('quick-toggles')
        const col = third(cb.w)
        console.log('  Hotspot largo: 2 colunas (2 × coluna + vão) e a pílula ao lado na mesma fileira:', JSON.stringify(c.map((x) => [x.id, x.span, Math.round(x.w)])), ok(c[1].span === 2 && near(c[1].w, 2 * col + 8) && near(c[0].y, c[1].y) && near(c[0].w, col)))
        console.log('  fileiras: Modo avião e Hotspot; depois Projetar, Tailscale e VPN:', ok(near(c[2].y, c[3].y) && near(c[3].y, c[4].y) && c[2].y > c[0].y + 20))
        console.log('  a altura do cartão não mudou (mesma de sem larguras):', JSON.stringify([h0, await cardHeight()]), ok(near(h0, await cardHeight())))
        console.log('  nenhuma pílula passou de 40 px de altura:', ok(c.every((x) => x.h >= 29.5 && x.h <= 40.5)))
        await shot(`tamanho-conexoes-${size}-${theme}-1-largo`, v)
        // 2 largos (7 colunas em 6 vagas): o último volta a normal na tela
        await openControl({ v, theme, control: { order: {}, hidden: [], sizes: { airplane: 2, vpn: 2 } } })
        const d = await cells('quick-toggles')
        console.log('  dois largos que passam das 6 vagas: o último (VPN) volta a normal:', JSON.stringify(d.map((x) => [x.id, x.span])), ok(d[0].span === 2 && d.find((x) => x.id === 'vpn').span === 1))
        console.log('  e a altura continua a mesma:', ok(near(await cardHeight(), h0)))
        // fileira incompleta: Tailscale largo sozinho na 2ª fileira com a VPN escondida? (fica na coluna 1, sem esticar até o fim)
        await openControl({ v, theme, control: { order: {}, hidden: ['vpn'], sizes: { tailscale: 2 } } })
        const e = await cells('quick-toggles'); const eb = await box('quick-toggles')
        console.log('  Tailscale largo sozinho na 2ª fileira: começa na coluna 1 e ocupa só 2 colunas (não estica até o fim):', JSON.stringify(e.map((x) => [x.id, Math.round(x.x - eb.x), Math.round(x.w)])), ok(near(e[3].x, e[0].x) && near(e[3].w, 2 * third(eb.w) + 8)))
        await shot(`tamanho-conexoes-${size}-${theme}-2-incompleta`, v)
        // na edição: alça da pílula, sem espaço quando já há um largo
        await openControl({ v, theme, control: { order: {}, hidden: [], sizes: { hotspot: 2 } } })
        await edit()
        console.log('  na edição o Hotspot largo tem a alça acesa e a VPN, sem espaço, a alça apagada:', ok((await attr('[data-edit-size="hotspot"]', 'aria-pressed')) === 'true' && (await attr('[data-edit-size="vpn"]', 'aria-disabled')) === 'true'))
        console.log('  a altura do cartão na edição também é a mesma:', JSON.stringify([h0, await cardHeight()]), ok(near(h0, await cardHeight())))
        console.log('  cabe na edição:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`tamanho-conexoes-${size}-${theme}-3-edicao`, v)
      }
      await resetView()
    },

    // Mostrar um item que estoura: o largo volta a normal e isso é salvo; mudar de lugar também encaixa
    async 'tamanho-estouro'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Estouro, notch ${size}, tema ${theme}`)
        await openControl({ v, theme, control: { order: {}, hidden: ['gameMode'], sizes: { wifi: 2 } } })
        await edit()
        console.log('  começa com o Wi-Fi largo e o Modo Jogo como quadradinho:', ok((await attr('[data-part="tiles"] [data-cell="wifi"]', 'data-span')) === '2' && (await has('[data-edit-square] [data-edit-item="gameMode"]'))))
        await clearSent(); await press('[data-edit-item="gameMode"]') // mostrar o Modo Jogo: 2 + 1 + 1 = 4 colunas
        const save = await lastSave()
        console.log('  mostrar o Modo Jogo: o Wi-Fi volta a normal e o que se salva já vem encaixado:', JSON.stringify(save?.control), ok(save && same(save.control.sizes, {}) && same(save.control.hidden, [])))
        const t = await cells('tiles'); const tb = await box('tiles')
        console.log('  3 blocos iguais de novo:', JSON.stringify(t.map((x) => Math.round(x.w))), ok(t.length === 3 && t.every((x) => near(x.w, third(tb.w)))))
        console.log('  a alça do Wi-Fi está apagada de novo (sem espaço):', ok((await attr('[data-edit-size="wifi"]', 'aria-disabled')) === 'true'))
        await shot(`tamanho-estouro-${size}-${theme}-1-volta`, v)
        // a volta (escondeu outra vez): o Wi-Fi não ressuscita largo
        await press('[data-edit-item="gameMode"]')
        console.log('  esconder de novo não traz o largo de volta:', ok((await attr('[data-part="tiles"] [data-cell="wifi"]', 'data-span')) === '1' && same((await lastSave())?.control.sizes, {})))
        // item que estava largo e escondido: guarda o tamanho, mas ao mostrar só vale se couber
        await openControl({ v, theme, control: { order: {}, hidden: ['wifi', 'gameMode'], sizes: { wifi: 2 } } })
        console.log('  Wi-Fi e Modo Jogo escondidos: o Bluetooth sozinho ocupa a fileira:', ok(same((await cells('tiles')).map((x) => x.id), ['bluetooth'])))
      }
      await resetView()
    },

    // O quadradinho do escondido (Blocos e Conexões): ícone, tracejado, 35 %, selo +, 0 colunas; "Padrão" apaga os tamanhos junto
    async 'tamanho-edicao'() {
      for (const [size, theme] of [['M', 'padrao'], ['G', 'floresta']]) {
        const v = VIEWS[size]
        console.log(`== Edição com escondido e largo, notch ${size}, tema ${theme}`)
        await openControl({ v, theme, control: { order: {}, hidden: ['gameMode', 'display'], sizes: { wifi: 2 } } })
        await edit()
        const ids = await editIds()
        console.log('  todos os itens ainda editáveis (o escondido também):', ok(ids.includes('gameMode') && ids.includes('display') && ids.includes('wifi')))
        const sq = await evaluate(`[...document.querySelectorAll('[data-edit-square]')].map((s) => { const r = s.getBoundingClientRect(); return { id: s.querySelector('[data-edit-item]').getAttribute('data-edit-item'), w: Math.round(r.width), h: Math.round(r.height), dashed: getComputedStyle(s).outlineStyle, op: Number(getComputedStyle(s.firstElementChild).opacity) } })`)
        console.log('  quadradinhos: Modo Jogo 44 × 44 e Projetar 30 × 30, tracejados e a 35 %:', JSON.stringify(sq), ok(same(sq.map((s) => [s.id, s.w, s.h]), [['gameMode', 44, 44], ['display', 30, 30]]) && sq.every((s) => s.dashed === 'dashed' && near(s.op, 0.35, 0.02))))
        console.log('  quadradinho sem texto (só o ícone):', ok(await evaluate(`[...document.querySelectorAll('[data-edit-square]')].every((s) => s.firstElementChild.textContent.trim() === '' && !!s.firstElementChild.querySelector('svg'))`)))
        console.log('  o escondido não tem alça nem selo "app" e tem o selo + (clicável):', ok((await count('[data-edit-square] [data-edit-size]')) === 0 && (await count('[data-edit-square] [data-edit-app]')) === 0 && (await attr('[data-edit-item="gameMode"]', 'aria-pressed')) === 'false'))
        console.log('  a alça do Wi-Fi está acesa e o selo "app" das ferramentas do Windows continua onde estava (canto de baixo à esquerda):', ok((await attr('[data-edit-size="wifi"]', 'aria-pressed')) === 'true' && (await has('[data-edit-app="settings"]'))))
        const widths = await cells('tiles')
        console.log('  Blocos: Wi-Fi 2 colunas + Bluetooth 1 + quadradinho de 44 px:', JSON.stringify(widths.map((x) => [x.id, x.span, Math.round(x.w)])), ok(widths.length === 3 && widths[0].span === 2 && widths[2].span === 0 && near(widths[2].w, 44) && widths[0].w > widths[1].w))
        console.log('  cabe (selos dentro do cartão, nada cortado):', JSON.stringify(await fit()), ok((await fit()).length === 0))
        console.log('  nada em loop:', JSON.stringify(await loops()), ok((await loops()).length === 0))
        await shot(`tamanho-edicao-${size}-${theme}-1`, v)
        // arrastar o quadradinho muda a ordem como qualquer item
        await clearSent()
        const a = await center('[data-edit-item="gameMode"]'); const b = await center('[data-edit-item="wifi"]')
        await mouse('mouseMoved', a[0], a[1]); await sleep(60); await mouse('mousePressed', a[0], a[1], 'left', 1); await sleep(60)
        for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', a[0] + ((b[0] - 40 - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8, 'left'); await sleep(25) }
        await mouse('mouseReleased', b[0] - 40, b[1], 'left', 1); await sleep(350)
        const dragged = await lastSave()
        console.log('  arrastar o quadradinho do Modo Jogo para antes do Wi-Fi muda a ordem e mantém o escondido:', JSON.stringify(dragged?.control), ok(dragged && dragged.control.order.tiles?.[0] === 'gameMode' && dragged.control.hidden.includes('gameMode')))
        await shot(`tamanho-edicao-${size}-${theme}-2-arrastado`, v)
        // "Padrão" apaga tudo, os tamanhos também
        await press('[data-part="control-reset"]'); await clearSent(); await press('[data-part="control-reset"]')
        const reset = await lastSave()
        console.log('  "Padrão" volta ao desenho de fábrica, sem tamanhos:', JSON.stringify(reset?.control), ok(reset && same(reset.control, { order: {}, hidden: [], sizes: {} })))
        await echo(reset.control, theme)
        console.log('  tudo de volta nas larguras de hoje:', ok((await cells('tiles')).every((x) => x.span === 1) && (await count('[data-edit-square]')) === 0))
        // o que veio salvo continua depois do notchConfig do host
        await echo({ order: {}, hidden: ['gameMode'], sizes: { wifi: 2 } }, theme)
        console.log('  depois do notchConfig do host o desenho com largo continua:', ok((await attr('[data-part="tiles"] [data-cell="wifi"]', 'data-span')) === '2'))
      }
      await resetView()
    },

    // Dock, Modo fino e G: o largo cabe, nada corta, nada gira em loop; a altura é a mesma
    async 'tamanho-modos'() {
      for (const [name, v, opts] of [
        ['dock', VIEWS.M, { settings: { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true, edge: 'bottom' } }, placement: DOCK_PLACEMENT }],
        ['fino', VIEWS.M, { settings: { thin: true } }],
        ['G', VIEWS.G, { theme: 'floresta' }],
      ]) {
        console.log(`== Tamanho em ${name}`)
        const prep = name === 'dock' ? async () => { await host({ type: 'dock', apps: ctx.baseApps(), foreground: null }); await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }) } : undefined
        await openControl({ v, ...opts, before: prep })
        const h0 = await cardHeight()
        await openControl({ v, ...opts, control: { order: {}, hidden: ['gameMode'], sizes: { wifi: 2, hotspot: 2 } }, before: prep })
        const t = await cells('tiles'); const c = await cells('quick-toggles')
        console.log('  Wi-Fi e Hotspot largos:', JSON.stringify([t.map((x) => x.span), c.map((x) => x.span)]), ok(t[0].span === 2 && c[1].span === 2))
        console.log('  a altura do cartão não muda e nada corta:', JSON.stringify([h0, await cardHeight(), await fit()]), ok(near(h0, await cardHeight()) && (await fit()).length === 0))
        await edit()
        console.log('  editando: alças e quadradinho, nada cortado:', JSON.stringify(await fit()), ok((await count('[data-edit-size]')) === 7 && (await count('[data-edit-square]')) === 1 && (await fit()).length === 0))
        console.log('  nenhuma animação em loop:', JSON.stringify(await loops()), ok((await loops()).length === 0))
        await shot(`tamanho-modos-${name}`, v)
        await noMouse()
      }
      await resetView()
    },
  }
}
