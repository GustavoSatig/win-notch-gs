// Cenas do preview: Painel › Controle compacto (a aba Controle abre na altura do que está à mostra; grupos juntos em cima; conexão única como bloco).
// O preview não tem host: a cena manda controls, system, quick, vpn e tailscale e mede o que a interface desenha. Zooms P (1000 x 440), M (900 x 420) e G (782 x 365).
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=300 NOTCH_DIST=<dist> node tools/preview.mjs <pasta-saida> controle-compacto,controle-compacto-dock,controle-compacto-tudo,controle-compacto-edicao,controle-compacto-mouse,controle-compacto-selo,controle-compacto-solo
export default function scenes(ctx) {
  const { fs, path, OUT, VW, call, evaluate, host, mouse, click, clickText, sleep, load, SETTINGS, CONTROLS, SYSTEM, SESSIONS } = ctx
  const VIEWS = { P: { w: 1000, h: 440 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const STYLE = { dockSameAsNotch: true, notch: side('#191923', '#060609'), dock: side('#191923', '#060609') }
  const IDLE = [SESSIONS[1]]
  const WIN_CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true, avell: true, gpu: true, bluetooth: true, gameMode: true, background: true, docker: true, printer: true, phone: true } }
  const FULL_CONTROLS = { ...CONTROLS, wifi: { available: true, on: true, name: 'Casa 5G' }, powerMode: 'balanced' }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const VPN = { type: 'vpn', available: true, reason: null, items: [{ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'off', control: 'none', error: null }] }
  const TAILSCALE = { type: 'tailscale', available: true, state: 'stopped', reason: null }
  const ACCESSORY = { type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 72, charging: false, hasBattery: true }] }

  // O caso do Gustavo: Telas, Windows, Modo avião, Hotspot e Projetar escondidos
  const TELAS = ['background', 'docker', 'printer', 'phone', 'keyboard']
  const WINDOWS = ['settings', 'taskmgr', 'snip', 'lock', 'avell']
  const GUSTAVO = { order: {}, hidden: [...TELAS, ...WINDOWS, 'airplane', 'hotspot', 'display'], sizes: {} }
  const control = (hidden) => ({ order: {}, hidden, sizes: {} })

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, v) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const c = await center(sel)
    if (!c) { console.log('  não achado:', sel); return false }
    await click(c[0], c[1]); await sleep(450)
    return true
  }
  // Esc de verdade (CDP): window.dispatchEvent fecharia o notch todo
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { Escape: 27 }[k] ?? 0 })
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const lib = async () => ({ ...(await import('../../src/lib/control-size.ts')), ...(await import('../../src/lib/panel-size.ts')) })

  // Altura do painel e, de cada cartão, a altura, os vãos entre os grupos, o espaço que sobra embaixo e se rola.
  // Os grupos de cada coluna são os filhos diretos do cartão que aparecem na tela
  const measure = () =>
    evaluate(`(() => {
      const n = (document.querySelector('[data-part="panel-root"]') ?? document.querySelector('.notch')).getBoundingClientRect(); // o painel (no dock o .notch é a barra)
      const cards = [...document.querySelectorAll('.notch section.card')].slice(0, 2).map((s) => {
        const c = s.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(s).paddingBottom);
        const groups = [...s.children].filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== 'none');
        const rects = groups.map((e) => e.getBoundingClientRect());
        const gaps = rects.slice(1).map((r, i) => Math.round((r.top - rects[i].bottom) * 10) / 10);
        const last = rects.at(-1);
        return { h: Math.round(c.height * 10) / 10, gaps, trailing: last ? Math.round((c.bottom - pad - last.bottom) * 10) / 10 : null, top: last ? Math.round((rects[0].top - c.top - parseFloat(getComputedStyle(s).paddingTop)) * 10) / 10 : null, scrolls: s.scrollHeight > s.clientHeight + 1, parts: groups.map((e) => e.getAttribute('data-part') || e.tagName.toLowerCase()) };
      });
      const h = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null };
      return { panel: Math.round(n.height * 10) / 10, cards, tile: h('[data-part="tiles"] [data-cell] button'), pill: h('[data-part="quick-toggles"] [data-part$="-toggle"] > button'), stat: h('[data-part="stats"] > *') };
    })()`)
  const fit = () =>
    evaluate(`(() => {
      const n = (document.querySelector('[data-part="panel-root"]') ?? document.querySelector('.notch')).getBoundingClientRect(); const out = [];
      for (const section of document.querySelectorAll('.notch section.card')) {
        if (section.scrollHeight > section.clientHeight + 1 && !section.className.includes('card-scroll')) out.push('o cartão rola: ' + section.scrollHeight + ' > ' + section.clientHeight);
        for (const e of section.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > n.bottom - 4 && !e.className.toString().includes('absolute')) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 30));
        }
      }
      return [...new Set(out)].slice(0, 8)
    })()`)

  async function openControl({ v = VIEWS.M, ctl, accessories = false, settings = {}, placement = NOTCH_PLACEMENT, controls = FULL_CONTROLS } = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, style: STYLE, layout: 'notch', ...(ctl ? { control: ctl } : {}), ...settings }, placement, sessions: IDLE })
    await host({ type: 'capabilities', ...WIN_CAPS })
    if (settings.layout === 'dock') { await clickText('Abrir o painel'); await sleep(700) }
    else { await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700) }
    await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...controls })
    await host({ type: 'system', ...SYSTEM })
    await host(quick); await host(VPN); await host(TAILSCALE)
    if (accessories) await host(ACCESSORY)
    await sleep(900)
  }
  const dockSettings = { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true, edge: 'bottom' } }
  const close = (a, b, tol) => Math.abs(a - b) <= tol

  // Os vãos padrão: esquerda 6 (com Conexões), direita 4. Nenhum vão entre grupos passa disso
  const GAP = { left: 6, right: 4 }

  return {
    // O caso do Gustavo, painel que abre para baixo (notch no topo): altura do conteúdo, grupos juntos, sem corte nem rolagem
    async 'controle-compacto'() {
      const { controlPanelHeight, controlInnerHeight, panelCeiling, leftHeight, rightHeight } = await lib()
      const content = { sliders: 2, tileRows: 1, pillRows: 1, canQuick: true, power: true, statCells: 5, screens: false, windows: false }
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        console.log(`== Caso do Gustavo, notch no topo, zoom ${size}`)
        await openControl({ v, ctl: GUSTAVO })
        const m = await measure()
        const want = Math.min(controlPanelHeight(content), panelCeiling({ place: 'top', gap: 30, view: v }))
        console.log('  cartões:', m.cards.map((c) => c.h).join('/'), '| altura do painel =', m.panel, '(esperada', want + ')', ok(close(m.panel, want, 1.5)), '| conteúdo', controlInnerHeight(content), `(esq ${leftHeight(content)}, dir ${rightHeight(content)})`)
        console.log('  esquerda:', JSON.stringify(m.cards[0].parts), 'vãos', JSON.stringify(m.cards[0].gaps), 'sobra embaixo', m.cards[0].trailing, ok(m.cards[0].gaps.every((g) => g <= GAP.left + 0.5) && m.cards[0].trailing <= 2 && m.cards[0].top <= 1))
        console.log('  direita :', JSON.stringify(m.cards[1].parts), 'vãos', JSON.stringify(m.cards[1].gaps), 'sobra embaixo', m.cards[1].trailing, ok(m.cards[1].gaps.every((g) => g <= GAP.right + 0.5) && m.cards[1].top <= 1))
        console.log('  blocos 44 px e pílulas 30 px (na altura do conteúdo não crescem):', m.tile, m.pill, ok(close(m.tile, 44, 1) && close(m.pill, 30, 1)))
        console.log('  cabe: nada corta, nada rola:', JSON.stringify(await fit()), ok((await fit()).length === 0 && m.cards.every((c) => !c.scrolls)))
        console.log('  Conexões (Tailscale e VPN) continua como grupo, com o título:', ok((await has('[data-part="connections-group"]')) && (await has('[data-part="tailscale-toggle"]'))))
        await shot(`controle-compacto-${size}`, v)
      }
      await resetView()
    },

    // O mesmo caso com o dock embaixo (cresce para cima): 350 px; a sobra vai para os itens e o resto fica no fim, nunca no meio
    async 'controle-compacto-dock'() {
      const { panelCeiling } = await lib()
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        console.log(`== Caso do Gustavo, dock embaixo, zoom ${size}`)
        await openControl({ v, ctl: GUSTAVO, settings: dockSettings, placement: DOCK_PLACEMENT })
        const m = await measure()
        const want = Math.min(350, panelCeiling({ place: 'dock', gap: 6, view: v }))
        console.log('  altura do painel =', m.panel, '(esperada', want + ')', ok(close(m.panel, want, 1.5)))
        console.log('  vãos entre grupos (esq/dir) não passam do padrão:', JSON.stringify([m.cards[0].gaps, m.cards[1].gaps]), ok(m.cards[0].gaps.every((g) => g <= GAP.left + 0.5) && m.cards[1].gaps.every((g) => g <= GAP.right + 0.5)))
        console.log('  sobra só no fim (esq/dir):', m.cards[0].trailing, m.cards[1].trailing, ok(m.cards[0].trailing >= -0.5 && m.cards[1].trailing >= -0.5 && m.cards[0].top <= 1 && m.cards[1].top <= 1))
        console.log('  itens cresceram dentro dos limites (bloco 44-64, pílula 30-40, número 19-34):', m.tile, m.pill, m.stat, ok(m.tile >= 43.5 && m.tile <= 64.5 && m.pill >= 29.5 && m.pill <= 40.5 && m.stat >= 18.5 && m.stat <= 34.5))
        console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`controle-compacto-dock-${size}`, v)
      }
      await resetView()
    },

    // Tudo à mostra: 350 px (o teto da janela G), sem corte; igual a hoje
    async 'controle-compacto-tudo'() {
      const { panelCeiling } = await lib()
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        console.log(`== Tudo à mostra, notch no topo, zoom ${size}`)
        await openControl({ v, accessories: size === 'M' })
        const m = await measure()
        const want = Math.min(350, panelCeiling({ place: 'top', gap: 30, view: v }))
        console.log('  cartões:', m.cards.map((c) => c.h).join('/'), '| altura do painel =', m.panel, '(esperada', want + ')', ok(close(m.panel, want, 1.5)))
        console.log('  vãos (esq/dir):', JSON.stringify([m.cards[0].gaps, m.cards[1].gaps]), ok(m.cards[0].gaps.every((g) => g <= GAP.left + 0.5) && m.cards[1].gaps.every((g) => g <= GAP.right + 0.5)))
        console.log('  cabe (o cartão da direita pode rolar só no G, como hoje):', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`controle-compacto-tudo-${size}`, v)
      }
      await resetView()
    },

    // Lápis: altura cheia na edição e de volta ao conteúdo ao sair; folha do Hotspot e tela Som: a altura vai e volta
    async 'controle-compacto-edicao'() {
      const { controlPanelHeight, panelCeiling } = await lib()
      const v = VIEWS.M
      const ceil = panelCeiling({ place: 'top', gap: 30, view: v })
      // Só Telas e Windows escondidos: a coluna da esquerda (200) manda e o Hotspot está à mostra
      const ctl = control([...TELAS, ...WINDOWS])
      const content = { sliders: 2, tileRows: 1, pillRows: 2, canQuick: true, power: true, statCells: 5, screens: false, windows: false }
      const want = Math.min(controlPanelHeight(content), ceil)
      console.log('== Edição, folha e tela interna, notch M')
      await openControl({ v, ctl })
      let m = await measure()
      console.log('  fechado, na altura do conteúdo:', m.panel, '(esperada', want + ')', ok(close(m.panel, want, 1.5)))
      await shot('controle-compacto-edicao-1-conteudo', v)
      await press('[data-part="control-edit"]')
      m = await measure()
      console.log('  editando: altura cheia', m.panel, ok(close(m.panel, Math.min(350, ceil), 1.5)), '| os escondidos aparecem:', ok((await evaluate(`document.querySelectorAll('[data-edit-hidden]').length`)) >= 5))
      await shot('controle-compacto-edicao-2-editando', v)
      await press('[data-part="control-edit"]')
      await mouse('mouseMoved', v.w / 2, 40); await sleep(900)
      m = await measure()
      console.log('  saiu da edição: volta ao conteúdo', m.panel, ok(close(m.panel, want, 1.5)), '| painel aberto:', ok(await has('.notch section.card')))
      // Folha do Hotspot (na coluna da direita): pede a altura cheia e solta ao fechar
      await press('[data-part="hotspot-toggle"] button[aria-label="Hotspot: detalhes"]')
      await sleep(600)
      m = await measure()
      console.log('  folha do Hotspot aberta: altura cheia', m.panel, ok(close(m.panel, Math.min(350, ceil), 1.5) && (await has('[data-part="sheet-host"] *'))))
      await shot('controle-compacto-edicao-3-folha', v)
      await evaluate(`document.querySelector('[data-part="sheet-host"] button')?.click()`) // ‹ da folha
      await mouse('mouseMoved', v.w / 2, 40); await sleep(900)
      m = await measure()
      console.log('  folha fechada: volta ao conteúdo', m.panel, ok(close(m.panel, want, 1.5)))
      // Tela Som
      await press('button[title^="Som:"]'); await sleep(700)
      m = await measure()
      console.log('  tela Som: altura cheia', m.panel, ok(close(m.panel, Math.min(350, ceil), 1.5)))
      await shot('controle-compacto-edicao-4-som', v)
      await clickText('Som') // o "‹ Som" do alto da tela volta
      await mouse('mouseMoved', v.w / 2, 40); await sleep(900)
      m = await measure()
      console.log('  voltou do Som: de novo o conteúdo', m.panel, ok(close(m.panel, want, 1.5)))
      await resetView()
    },

    // O painel não fecha sozinho ao encolher com o mouse embaixo: segura a altura até o mouse subir, o painel fechar ou a tela trocar
    async 'controle-compacto-mouse'() {
      const { controlPanelHeight, panelCeiling } = await lib()
      const v = VIEWS.M
      const ceil = panelCeiling({ place: 'top', gap: 30, view: v })
      const content = { sliders: 2, tileRows: 1, pillRows: 1, canQuick: true, power: true, statCells: 5, screens: false, windows: false }
      const short = Math.min(controlPanelHeight(content), ceil)
      console.log('== Encolher com o mouse em cima, notch M (conteúdo', short, ')')
      await openControl({ v, ctl: GUSTAVO })
      await press('[data-part="control-edit"]')
      await sleep(500)
      let m = await measure()
      console.log('  editando: altura cheia', m.panel)
      // O mouse fica embaixo do painel (abaixo da altura do conteúdo), onde o painel NÃO existiria depois de encolher; sai da edição pelo Esc (sem mexer o mouse)
      const low = Math.min(350, ceil) - 14
      await mouse('mouseMoved', v.w / 2 + 120, low); await sleep(300)
      await key('Escape'); await sleep(1500)
      m = await measure()
      console.log('  mouse embaixo + Esc: saiu da edição, o painel continua aberto e NÃO encolheu', m.panel, ok((await has('section.card')) && close(m.panel, Math.min(350, ceil), 1.5) && !(await has('[data-edit-item]'))))
      await shot('controle-compacto-mouse-1-embaixo', v)
      // O mouse sobe para dentro da altura nova e a aba é reaberta (troca de tela): encolhe
      await mouse('mouseMoved', v.w / 2, 40); await sleep(300)
      await clickText('Agora'); await sleep(500)
      await clickText('Controle'); await sleep(900)
      m = await measure()
      console.log('  trocou de tela e voltou: o painel encolheu até o conteúdo', m.panel, ok(close(m.panel, short, 1.5)))
      // Mouse no alto: sair da edição encolhe na hora
      await press('[data-part="control-edit"]'); await sleep(500)
      await press('[data-part="control-edit"]'); await mouse('mouseMoved', v.w / 2, 40); await sleep(1000)
      m = await measure()
      console.log('  mouse em cima: sair da edição encolhe na hora', m.panel, ok(close(m.panel, short, 1.5)))
      await shot('controle-compacto-mouse-2-encolheu', v)
      await resetView()
    },

    // Selo "−" dos números: espaço só dele, sem encostar no ícone
    async 'controle-compacto-selo'() {
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        console.log(`== Selo − dos números, zoom ${size}`)
        await openControl({ v, accessories: true })
        await press('[data-part="control-edit"]')
        const r = await evaluate(`(() => [...document.querySelectorAll('[data-edit-slot="stats"]')].map((slot) => {
          const badge = slot.querySelector('span[aria-hidden]').getBoundingClientRect();
          const inert = slot.querySelector('[inert]');
          const icon = inert.querySelector('svg')?.getBoundingClientRect();
          const label = [...inert.querySelectorAll('span')].find((s) => s.textContent.trim() && !s.children.length);
          const text = label ? label.getBoundingClientRect() : null;
          const value = inert.querySelector('.ml-auto'); const vr = value ? value.getBoundingClientRect() : null;
          const hit = (a, b) => a && b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
          const cs = slot.getBoundingClientRect();
          return { id: slot.querySelector('[data-edit-item]').getAttribute('data-edit-item'), overlapIcon: hit(badge, icon), overlapName: hit(badge, text), overlapValue: hit(badge, vr), valueTruncated: vr ? value.scrollWidth > value.clientWidth + 1 : false, iconWholeInSlot: icon ? icon.left >= cs.left && icon.right <= cs.right : false, gap: icon ? Math.round((icon.left - badge.right) * 10) / 10 : null };
        }))()`)
        console.log('  selo sem encostar no ícone, no nome nem no valor:', JSON.stringify(r.map((x) => x.id + ':' + x.gap)), ok(r.length >= 5 && r.every((x) => !x.overlapIcon && !x.overlapName && !x.overlapValue && !x.valueTruncated && x.iconWholeInSlot && x.gap >= 1)))
        console.log('  cabe:', JSON.stringify(await fit()), ok((await fit()).length === 0))
        await shot(`controle-compacto-selo-${size}`, v)
      }
      await resetView()
    },

    // Uma conexão só à mostra: vira bloco da grade (2 x 2 com 3 blocos), liga e desliga, e a seta abre o que abria
    async 'controle-compacto-solo'() {
      const { controlPanelHeight, panelCeiling } = await lib()
      const v = VIEWS.M
      const ceil = panelCeiling({ place: 'top', gap: 30, view: v })
      const only = (id) => control([...TELAS, ...WINDOWS, ...['airplane', 'hotspot', 'display', 'tailscale', 'vpn'].filter((x) => x !== id)])
      console.log('== Conexão única, notch M')
      // Tailscale: liga e desliga
      await openControl({ v, ctl: only('tailscale') })
      let m = await measure()
      const want = Math.min(controlPanelHeight({ sliders: 2, tileRows: 2, pillRows: 0, canQuick: true, power: true, statCells: 5, screens: false, windows: false }), ceil)
      const titles = await evaluate(`[...document.querySelectorAll('[data-part="group-title"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim())`)
      console.log('  Tailscale sozinha: sobe para os blocos (2 x 2), o título "Conexões" some:', JSON.stringify(titles), ok((await has('[data-part="tiles"][data-solo-grid] [data-part="tailscale-toggle"]')) && !titles.includes('Conexões') && !(await has('[data-part="connections-group"]'))))
      console.log('  altura =', m.panel, '(esperada', want + ')', ok(close(m.panel, want, 1.5)), '| vãos esq', JSON.stringify(m.cards[0].gaps), 'sobra', m.cards[0].trailing)
      const dims = await evaluate(`(() => { const t = document.querySelector('[data-part="tiles"]'); const cells = [...t.querySelectorAll('[data-cell]')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] }); return cells })()`)
      console.log('  4 blocos (2 colunas, 2 fileiras):', JSON.stringify(dims), ok(dims.length === 4 && dims[0][0] === dims[2][0] && dims[1][0] === dims[3][0] && dims[0][1] === dims[1][1] && dims[2][1] === dims[3][1] && dims[2][1] > dims[0][1] && dims[0][2] === dims[1][2]))
      await shot('controle-compacto-solo-1-tailscale', v)
      await clearSent(); await press('[data-part="tailscale-toggle"] > button')
      const set = await sent('tailscaleSet')
      console.log('  clicar no bloco liga o Tailscale:', JSON.stringify(set), ok(set.length === 1 && set[0].on === true))
      // Hotspot: o corpo liga, a seta abre a folha
      await openControl({ v, ctl: only('hotspot') })
      await shot('controle-compacto-solo-2-hotspot', v)
      await clearSent(); await press('[data-part="hotspot-toggle"] > button:first-child')
      const act = await sent('quickAction')
      console.log('  Hotspot: o corpo liga:', JSON.stringify(act), ok(act.length === 1 && act[0].action === 'hotspot' && act[0].on === true))
      await press('[data-part="hotspot-toggle"] button[aria-label="Hotspot: detalhes"]'); await sleep(500)
      m = await measure()
      console.log('  Hotspot: a seta abre a folha na coluna da direita e o painel fica cheio:', m.panel, ok((await evaluate(`document.querySelector('[data-part="sheet-host"]').textContent.includes('Zona Wi-Fi')`)) && close(m.panel, Math.min(350, ceil), 1.5)))
      await shot('controle-compacto-solo-3-folha', v)
      // Com 1 ou 2 blocos à mostra: uma fileira só
      await openControl({ v, ctl: control([...TELAS, ...WINDOWS, 'airplane', 'display', 'tailscale', 'vpn', 'bluetooth', 'gameMode']) })
      const row = await evaluate(`[...document.querySelectorAll('[data-part="tiles"] [data-cell]')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)] })`)
      console.log('  Wi-Fi + Hotspot: 2 blocos na mesma fileira:', JSON.stringify(row), ok(row.length === 2 && row[0][0] === row[1][0]))
      await shot('controle-compacto-solo-4-dois-blocos', v)
      // Duas conexões: o grupo continua separado, com o título
      await openControl({ v, ctl: control([...TELAS, ...WINDOWS, 'airplane', 'display', 'vpn']) })
      console.log('  Hotspot + Tailscale: o grupo "Conexões" continua:', ok((await has('[data-part="connections-group"]')) && !(await has('[data-solo-grid]'))))
      // Na edição o grupo volta
      await openControl({ v, ctl: only('tailscale') })
      await press('[data-part="control-edit"]')
      console.log('  na edição a conexão volta para "Conexões" e os escondidos aparecem:', ok((await has('[data-part="connections-group"]')) && (await evaluate(`document.querySelectorAll('[data-edit-slot="connections"]').length`)) === 5))
      await shot('controle-compacto-solo-5-edicao', v)
      await resetView()
    },
  }
}
