// Cenas do preview: miniaturas ao vivo das janelas na prévia do dock (F2). Recebe os ajudantes de tools/preview.mjs.
// O preview não tem host nem DWM: a cena confere o que a interface PEDE (dockThumbs) e responde com o dockThumbsShown que o host mandaria.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365 (zoom 1,15).
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, shotBottom, sleep, load, dockLoad, DOCK_SETTINGS, SETTINGS, SESSIONS, W, dApp, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const hasCard = () => evaluate(`!!document.querySelector('[data-part="card"]')`)
  const sentOf = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const thumbMsgs = async () => (await sentOf('dockThumbs')).map((m) => m.items.length)
  const shotView = async (name, v, h) => {
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  }
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const reply = (ids) => host({ type: 'dockThumbsShown', ids })
  const slots = () =>
    evaluate(`[...document.querySelectorAll('[data-thumb-slot]')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.thumbSlot, x: r.x, y: r.y, w: r.width, h: r.height, icon: !!e.querySelector('img') } })`)
  // Caixas pedidas = caixas na tela, dentro do cartão e da última região mandada ao host
  const checkAsked = async (name) => {
    const msgs = await sentOf('dockThumbs')
    const last = msgs[msgs.length - 1]
    const dom = await slots()
    const card = await evaluate(`(() => { const r = document.querySelector('[data-part="card"]').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } })()`)
    const region = await evaluate(`(() => { const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0]; return b && b.rects ? b.rects : null })()`)
    const same = last && last.items.length === dom.length && last.items.every((it, i) => it.id === dom[i].id && Math.abs(it.x - dom[i].x) < 0.01 && Math.abs(it.y - dom[i].y) < 0.01 && Math.abs(it.w - dom[i].w) < 0.01 && Math.abs(it.h - dom[i].h) < 0.01)
    const inCard = last && last.items.every((it) => it.x >= card.l && it.y >= card.t && it.x + it.w <= card.r && it.y + it.h <= card.b)
    const inRegion = last && region && last.items.every((it) => region.some((r) => it.x >= r.x - 0.01 && it.y >= r.y - 0.01 && it.x + it.w <= r.x + r.w + 0.01 && it.y + it.h <= r.y + r.h + 0.01))
    const sizes = last ? [...new Set(last.items.map((it) => Math.round(it.w) + 'x' + Math.round(it.h)))] : []
    console.log(name, last && same && inCard && inRegion ? 'ok' : 'PROBLEMA', JSON.stringify({ pedidas: last ? last.items.length : null, iguaisAoDom: !!same, dentroDoCartao: !!inCard, dentroDaRegiao: !!inRegion, tamanhos: sizes }))
  }

  const win = (id, title, o) => W(id, title, o)
  const vscode = (windows) => dApp('aumid:vscode', 'Visual Studio Code', 'vscode', { pinned: true, pinId: 'v', windows })
  const appsWith = (windows) => baseApps().map((a) => (a.key === 'aumid:vscode' ? vscode(windows) : a))
  const three = [win('t1', 'dock-bar.tsx - note-setup', { flashing: true }), win('t2', 'LOG.md - note-setup', { minimized: true }), win('t3', 'notch.tsx - note-setup')]

  async function hoverIcon(label, wait = 1000) {
    await mouse('mouseMoved', 5, 5); await sleep(300)
    const pos = await center(`button[aria-label^="${label}"]`)
    await mouse('mouseMoved', pos[0], 400); await sleep(60)
    await mouse('mouseMoved', pos[0], pos[1]); await sleep(wait)
    return pos
  }

  return {
    // O que a interface pede ao host, e quando: só com o cartão parado, [] antes de qualquer mudança; o ícone some só onde o host desenhou
    async 'dock-miniaturas-ao-vivo'() {
      await setView(VIEWS.M)
      try {
        await dockLoad({ apps: appsWith(three) })
        await host(caps({ dockThumbs: true })); await sleep(200)
        await mouse('mouseMoved', 5, 5); await sleep(300)
        const pos = await center('button[aria-label^="Visual Studio Code"]')
        await mouse('mouseMoved', pos[0], 400); await sleep(60)
        await mouse('mouseMoved', pos[0], pos[1])
        // espera o cartão aparecer e confere que ainda não pediu nada (a animação ainda corre)
        let early = null
        for (let i = 0; i < 60 && early === null; i++) { await sleep(20); if (await hasCard()) early = await thumbMsgs() }
        console.log('  cartão apareceu; pedidos de miniatura nesse instante:', JSON.stringify(early), '(esperado [])')
        await sleep(1000)
        console.log('  cartão parado; pedidos:', JSON.stringify(await thumbMsgs()), '(esperado [3])')
        await checkAsked('  caixas pedidas')
        await shotView('dock-miniaturas-antes-do-host', VIEWS.M, 300)
        // o host desenhou duas (a minimizada sem imagem fica com o ícone e o rótulo)
        await reply(['t1', 't3'])
        await sleep(300)
        console.log('  ícones nos blocos depois do aviso:', JSON.stringify((await slots()).map((s) => s.id + ':' + (s.icon ? 'ícone' : 'vazio'))), '(esperado t1 vazio, t2 ícone, t3 vazio)')
        await shotView('dock-miniaturas-com-host', VIEWS.M, 300)
        // troca de app: sai [] antes e o app novo só pede depois de parar
        const claude = await center('button[aria-label^="Claude"]')
        await evaluate('window.__sent.length = 0')
        await mouse('mouseMoved', claude[0], claude[1]); await sleep(300)
        console.log('  troca de app: mensagens logo depois de passar para o Claude:', JSON.stringify(await thumbMsgs()), '(esperado [0]: tirou as do VS Code; nada novo ainda)')
        console.log('  ícone voltou (aviso local) nos blocos?', JSON.stringify((await slots()).map((s) => s.id + ':' + (s.icon ? 'ícone' : 'vazio'))))
        await sleep(1100)
        console.log('  Claude parado: mensagens', JSON.stringify(await thumbMsgs()), '(esperado [0,1]: 1 janela, 1 caixa)')
        await checkAsked('  caixas do Claude')
        // mais janelas no mesmo app: sai [] e volta com o número novo
        await evaluate('window.__sent.length = 0')
        await host({ type: 'dock', apps: appsWith(three).map((a) => (a.key === 'aumid:claude' ? { ...a, windows: [win('c1', 'Claude'), win('c2', 'Claude - outra conversa')] } : a)), foreground: null })
        await sleep(1200)
        console.log('  janela nova no Claude: mensagens', JSON.stringify(await thumbMsgs()), '(esperado terminar em 2 caixas, com [] antes)')
        await checkAsked('  caixas depois da janela nova')
        // sai do dock: cartão fecha e a última mensagem é []
        await evaluate('window.__sent.length = 0')
        await mouse('mouseMoved', 300, 100); await sleep(1600)
        const left = await thumbMsgs()
        console.log('  saiu do dock: cartão?', await hasCard(), '| mensagens', JSON.stringify(left), '| última vazia?', left.length > 0 && left[left.length - 1] === 0)
      } finally { await resetView() }
    },

    // Sem miniatura: ajuste desligado, capacidade falsa e Modo Jogo. Em todos, lista e nenhum pedido ao host
    async 'dock-miniaturas-desligadas'() {
      await setView(VIEWS.M)
      try {
        const off = { ...DOCK_SETTINGS, dock: { ...DOCK_SETTINGS.dock, thumbnails: false } }
        const cases = [
          ['ajuste desligado', { settings: off, caps: { dockThumbs: true } }],
          ['capacidade falsa (Linux ou host sem DWM)', { settings: DOCK_SETTINGS, caps: { dockThumbs: false } }],
          ['host antigo (sem a chave dockThumbs)', { settings: DOCK_SETTINGS, caps: {}, expectTiles: true }],
          ['Modo Jogo', { settings: DOCK_SETTINGS, caps: { dockThumbs: true }, game: true }],
        ]
        for (const [name, c] of cases) {
          await dockLoad({ settings: c.settings, apps: appsWith(three) })
          await host(caps(c.caps))
          if (c.game) await host({ type: 'game', on: true })
          await sleep(200)
          await evaluate('window.__sent.length = 0')
          await hoverIcon('Visual Studio Code', 1500)
          const tiles = (await slots()).length
          const asked = (await thumbMsgs()).filter((n) => n > 0).length
          const want = c.expectTiles ? 'blocos e pedido' : 'lista e nenhum pedido'
          const ok = c.expectTiles ? tiles === 3 && asked === 1 : tiles === 0 && asked === 0
          console.log(' ', name + ':', ok ? 'ok' : 'PROBLEMA', JSON.stringify({ blocos: tiles, pedidosComCaixa: asked }), '(esperado ' + want + ')')
          if (c.game) await shotView('dock-miniaturas-modo-jogo', VIEWS.M, 300)
        }
      } finally { await resetView() }
    },

    // Ajustes › Dock (Dock): o interruptor "Miniaturas das janelas", só com a capacidade, e a coluna do Dock sem cortes
    async 'dock-miniaturas-ajustes'() {
      const dockSettings = (thumbnails) => ({ ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails } })
      const placement = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
      const open = async (settings, map) => {
        await load({ settings, sessions: [SESSIONS[1]], placement })
        await host(caps(map)); await sleep(200)
        await click(VW / 2, VH - 20, 'right'); await sleep(500)
        await clickText('Ajustes'); await sleep(500)
        await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(300)
      }
      const option = () => evaluate(`(() => { const e = document.querySelector('[data-setting="dock.thumbnails"]'); if (!e) return null; return { text: e.textContent.replace(/\\s+/g, ' ').trim(), on: e.getAttribute('aria-checked'), tooltip: e.title } })()`)
      // No Modo Dock o painel é o cartão (data-part=card): nada pode passar da borda dele, nem a coluna do Dock rolar ou cortar texto
      const settingsClip = async (name) => {
        const r = await evaluate(`(() => {
          const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
          for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
            const sb = sec.getBoundingClientRect();
            if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + (sec.getAttribute('aria-label') || sec.textContent.trim().slice(0, 20)) + ' ' + sec.scrollHeight + ' > ' + sec.clientHeight);
            for (const e of sec.querySelectorAll('*')) {
              const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
              if (r.bottom > sb.bottom - 4) out.push('passa da coluna (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
              if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
            }
            if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão: ' + Math.round(sb.bottom - card.bottom));
          }
          const rows = document.querySelector('[data-setting="dock.thumbnails"]'); const rb = rows ? rows.getBoundingClientRect() : null;
          return { out: [...new Set(out)].slice(0, 10), card: { h: Math.round(card.height), bottom: Math.round(card.bottom) }, ultimaLinha: rb ? Math.round(rb.bottom) : null };
        })()`)
        console.log('  cortes (' + name + '):', r.out.length ? '\n    ' + r.out.join('\n    ') : 'nenhum', JSON.stringify({ cartao: r.card, bordaDaUltimaLinha: r.ultimaLinha }))
      }
      // ligado
      await open(dockSettings(true), { dockThumbs: true })
      console.log('  com a capacidade, ligado:', JSON.stringify(await option()))
      await shotBottom('dock-miniaturas-ajustes-ligado', VH); await settingsClip('ligado')
      // clicar no interruptor manda o notchConfigSave com thumbnails invertido
      await evaluate('window.__sent.length = 0')
      const pos = await center('[data-setting="dock.thumbnails"]')
      await click(pos[0], pos[1]); await sleep(300)
      const save = (await sentOf('notchConfigSave')).slice(-1)[0]
      console.log('  clique:', JSON.stringify(save ? { thumbnails: save.dock.thumbnails, openApps: save.dock.openApps, layout: save.layout } : null), '(esperado thumbnails false)')
      // desligado
      await open(dockSettings(false), { dockThumbs: true })
      console.log('  desligado:', JSON.stringify(await option()))
      await shotBottom('dock-miniaturas-ajustes-desligado', VH); await settingsClip('desligado')
      // sem a capacidade (Linux): a linha não existe
      await open(dockSettings(true), { dockThumbs: false })
      console.log('  sem a capacidade:', JSON.stringify(await option()), '(esperado null)')
      await shotBottom('dock-miniaturas-ajustes-sem-capacidade', VH); await settingsClip('sem a capacidade')
      // a busca dos Ajustes acha a linha
      await open(dockSettings(true), { dockThumbs: true })
      const r = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
      await click(r[0], r[1]); await sleep(150)
      await call('Input.insertText', { text: 'miniatura' }); await sleep(300)
      console.log('  busca "miniatura":', JSON.stringify(await evaluate(`[...document.querySelectorAll('section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 4)`)))
    },
  }
}
