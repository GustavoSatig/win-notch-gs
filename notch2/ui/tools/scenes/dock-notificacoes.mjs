// Cenas do preview: selo de notificações pendentes por app no dock (F5): mensagem dockBadges do host, selo em app com janela, sem janela,
// com título e toast juntos, "99+", e Ajustes › Dock › "Notificações no selo". Recebe os ajudantes de tools/preview.mjs.
// O preview não tem host: a cena manda o dockBadges que o host mandaria. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, shotBottom, sleep, load, dockLoad, DOCK_SETTINGS, SETTINGS, SESSIONS, W, dApp, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sentOf = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const save = (name, data) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  const shotView = async (name, v, h) => save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data)
  // Recorte ampliado em volta do dock, para ver o selo de perto
  const shotDock = async (name) => {
    const r = await evaluate(`(() => { const b = document.querySelector('.notch').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })()`)
    save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 2.4 } })).data)
  }
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const badges = (counts) => host({ type: 'dockBadges', counts })

  // Selos: dentro da vaga e da faixa dos apps (o anel de 2 px também), legíveis (14 px de altura) e sem cobrir o indicador de baixo.
  // expected: { pills: quantos selos com número, dots: pontos âmbar sem número, texts: [[nome do app, texto do selo]] }
  const badgeCheck = async (name, expected) => {
    const r = await evaluate(`(() => {
      const out = []; const found = [];
      for (const slot of document.querySelectorAll('button[data-dock-item][aria-label*=" · "]')) {
        const pill = [...slot.querySelectorAll('span')].find((s) => /^(\\d{1,2}\\+?)$/.test(s.textContent.trim()) && s.className.includes('rounded-full') && s.className.includes('ring-2'));
        if (!pill) continue;
        const label = slot.getAttribute('aria-label');
        const s = slot.getBoundingClientRect(); const p = pill.getBoundingClientRect();
        const wrap = slot.parentElement.getBoundingClientRect();
        const ring = 2;
        found.push({ label, text: pill.textContent.trim(), size: Math.round(p.width) + 'x' + Math.round(p.height), color: pill.className.includes('amber') ? 'âmbar' : 'rosa' });
        if (p.top - ring < Math.max(s.top, wrap.top) - 0.01) out.push('anel passa do topo: ' + label);
        if (p.right + ring > Math.min(s.right, wrap.right) + 0.01) out.push('anel passa da direita: ' + label);
        if (p.left < s.left) out.push('selo passa da esquerda da vaga: ' + label);
        const ind = [...slot.querySelectorAll('span')].find((e) => e.className.includes('bottom-[1.5px]'));
        if (ind && p.bottom + ring > ind.getBoundingClientRect().top) out.push('selo encosta no indicador: ' + label);
        if (p.height > 14.5) out.push('selo mais alto que 14 px: ' + label);
        if (pill.scrollWidth > pill.clientWidth + 1) out.push('texto do selo cortado: ' + label);
      }
      const dots = [...document.querySelectorAll('button[data-dock-item] > span.bg-amber-300')].filter((e) => e.className.includes('size-[5px]')).length;
      return { found, out, dots };
    })()`)
    const want = expected.texts || []
    const textsOk = want.every(([app, text]) => r.found.some((f) => f.label.startsWith(app) && f.text === text))
    const bad = r.out.length || r.found.length !== expected.pills || r.dots !== expected.dots || !textsOk
    console.log(name, bad ? 'PROBLEMA' : 'ok', 'selos:', r.found.length, '(esperado ' + expected.pills + ') | pontos âmbar:', r.dots, '(esperado ' + expected.dots + ')', textsOk ? '' : '| TEXTO DIFERENTE do esperado ' + JSON.stringify(want))
    for (const f of r.found) console.log('   ' + f.label + ' = ' + f.text + ' (' + f.size + ', ' + f.color + ')')
    if (r.out.length) console.log('  ', r.out.join('\n   '))
  }

  const win = (id, title, o) => W(id, title, o)
  // Claude (janela sem número), VS Code (número no título e toast), Calculator (fixado, sem janela), Explorer (toast alto), Android Studio (piscando), Navegador (nada)
  const apps = () => baseApps().map((a) => {
    if (a.key === 'aumid:claude') return { ...a, windows: [win('w1', 'Claude')] }
    if (a.key === 'aumid:vscode') return { ...a, windows: [win('w2', '(12) dock-bar.tsx - note-setup - Visual Studio Code'), win('w3', 'LOG.md - note-setup - Visual Studio Code', { minimized: true })] }
    if (a.key === 'aumid:explorer') return { ...a, windows: [win('w4', 'Local Disk (C:)')] }
    if (a.key === 'aumid:studio') return { ...a, windows: [win('w5', 'Android Studio', { flashing: true })] }
    return a
  })
  const COUNTS = { 'aumid:claude': 3, 'aumid:vscode': 5, 'aumid:calc': 7, 'aumid:explorer': 150, 'aumid:studio': 4 }
  const withSettings = (patch) => ({ ...DOCK_SETTINGS, dock: { ...DOCK_SETTINGS.dock, ...patch } })

  return {
    // O dock com os selos de notificação: com janela, sem janela, título e toast juntos, 99+, piscando; some ao acabar; respeita ajuste e capacidade
    async 'dock-notificacoes'() {
      for (const [size, view] of Object.entries(VIEWS)) {
        await setView(view)
        try {
          const lower = size.toLowerCase()
          await dockLoad({ apps: apps() })
          await host(caps({ dockBadges: true })); await sleep(200)
          await badges(COUNTS); await sleep(500)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          await shotView('dock-notificacoes-' + lower, view, 90)
          await shotDock('dock-notificacoes-' + lower + '-zoom')
          // Claude 3 (toast, janela sem número), VS Code 12 (o título vence os 5 toasts, nunca 17), Calculator 7 (sem janela), Explorer 99+, Android Studio 4 âmbar (piscando)
          await badgeCheck('dock-notificacoes ' + size, { pills: 5, dots: 0, texts: [['Claude', '3'], ['Visual Studio Code', '12'], ['Calculator', '7'], ['File Explorer', '99+'], ['Android Studio', '4']] })
          await ctx.dockCheck('dock-notificacoes ' + size)
          console.log('   dicas:', JSON.stringify(await evaluate(`[...document.querySelectorAll('button[data-dock-item][aria-label*=" · "]')].map((b) => b.getAttribute('aria-label'))`)))
          console.log('   dica nativa do app sem janela (Calculator):', JSON.stringify(await evaluate(`document.querySelector('button[aria-label^="Calculator"]').title`)))
          // número de toasts mudando ao vivo e acabando
          await badges({ ...COUNTS, 'aumid:calc': 8 }); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (Calculator 8)', { pills: 5, dots: 0, texts: [['Calculator', '8']] })
          await badges({}); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (acabaram: só o título do VS Code)', { pills: 1, dots: 1, texts: [['Visual Studio Code', '12']] })
          // mensagem mal formada: ignorada (o que estava na tela continua)
          await badges(COUNTS); await sleep(300)
          await host({ type: 'dockBadges', counts: 'lixo' }); await host({ type: 'dockBadges', counts: [1, 2] }); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (mensagem mal formada ignorada)', { pills: 5, dots: 0, texts: [['Calculator', '7']] })
          // chave que não é de nenhum app e valores inválidos: sem selo novo
          await badges({ 'aumid:nao-existe': 9, 'aumid:calc': -2, 'aumid:claude': 0, 'aumid:explorer': 'x' }); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (chaves e valores inválidos)', { pills: 1, dots: 1, texts: [['Visual Studio Code', '12']] })
          // hello (interface recarregada): zera
          await badges(COUNTS); await sleep(200)
          await host({ type: 'hello', version: 'preview', webview: '1', dpi: 1.5 }); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (hello zera)', { pills: 1, dots: 1, texts: [['Visual Studio Code', '12']] })
          // ajuste desligado: a interface não mostra os toasts mesmo que o host mande (o do título continua)
          await dockLoad({ settings: withSettings({ notifications: false }), apps: apps() })
          await host(caps({ dockBadges: true })); await badges(COUNTS); await sleep(400)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (ajuste desligado)', { pills: 1, dots: 1, texts: [['Visual Studio Code', '12']] })
          // capacidade falsa (Linux): idem
          await dockLoad({ apps: apps() })
          await host(caps({ dockBadges: false })); await badges(COUNTS); await sleep(400)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          await badgeCheck('dock-notificacoes ' + size + ' (capacidade falsa)', { pills: 1, dots: 1, texts: [['Visual Studio Code', '12']] })
        } finally { await resetView() }
      }
    },

    // Ajustes › Dock (Dock): "Notificações no selo", só com a capacidade, e a coluna do Dock sem cortes junto das miniaturas
    async 'dock-notificacoes-ajustes'() {
      const dockSettings = (notifications) => ({ ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications } })
      const placement = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
      const open = async (settings, map) => {
        await load({ settings, sessions: [SESSIONS[1]], placement })
        await host(caps(map)); await sleep(200)
        await click(VW / 2, VH - 20, 'right'); await sleep(500)
        await clickText('Ajustes'); await sleep(500)
        await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(300)
      }
      const option = () => evaluate(`(() => { const e = document.querySelector('[data-setting="dock.notifications"]'); if (!e) return null; return { text: e.textContent.replace(/\\s+/g, ' ').trim(), on: e.getAttribute('aria-checked'), tooltip: e.title } })()`)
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
          const rows = [...document.querySelectorAll('[data-setting^="dock."]')].map((e) => e.getBoundingClientRect().bottom);
          return { out: [...new Set(out)].slice(0, 10), card: { h: Math.round(card.height), bottom: Math.round(card.bottom) }, ultimaLinha: rows.length ? Math.round(Math.max(...rows)) : null };
        })()`)
        console.log('  cortes (' + name + '):', r.out.length ? '\n    ' + r.out.join('\n    ') : 'nenhum', JSON.stringify({ cartao: r.card, bordaDaUltimaLinha: r.ultimaLinha }))
      }
      const rowsOf = () => evaluate(`[...document.querySelectorAll('[data-part="card"] section[aria-label="Ícones e selo"]')].slice(-1)[0].querySelectorAll('[data-setting]').length`)
      // ligado, com miniaturas e notificações juntas (a coluna mais cheia)
      await open(dockSettings(true), { dockThumbs: true, dockBadges: true })
      console.log('  com a capacidade, ligado:', JSON.stringify(await option()), '| linhas no cartão "Ícones e selo":', await rowsOf())
      await shotBottom('dock-notificacoes-ajustes-ligado', VH); await settingsClip('ligado')
      // clicar no interruptor manda o notchConfigSave com notifications invertido e o resto igual
      await evaluate('window.__sent.length = 0')
      const pos = await center('[data-setting="dock.notifications"]')
      await click(pos[0], pos[1]); await sleep(300)
      const saved = (await sentOf('notchConfigSave')).slice(-1)[0]
      console.log('  clique:', JSON.stringify(saved ? { notifications: saved.dock.notifications, thumbnails: saved.dock.thumbnails, openApps: saved.dock.openApps, layout: saved.layout } : null), '(esperado notifications false, thumbnails true)')
      // desligado
      await open(dockSettings(false), { dockThumbs: true, dockBadges: true })
      console.log('  desligado:', JSON.stringify(await option()))
      await shotBottom('dock-notificacoes-ajustes-desligado', VH); await settingsClip('desligado')
      // sem a capacidade (Linux): a linha não existe
      await open(dockSettings(true), { dockThumbs: false, dockBadges: false })
      console.log('  sem a capacidade:', JSON.stringify(await option()), '(esperado null)')
      await shotBottom('dock-notificacoes-ajustes-sem-capacidade', VH); await settingsClip('sem a capacidade')
      // host antigo (sem a chave): chave ausente vale "sim", a linha aparece
      await open(dockSettings(true), {})
      console.log('  host antigo (sem a chave):', JSON.stringify(await option()), '(esperado a linha)')
      // a busca dos Ajustes acha a linha
      await open(dockSettings(true), { dockThumbs: true, dockBadges: true })
      const r = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
      await click(r[0], r[1]); await sleep(150)
      await call('Input.insertText', { text: 'notificacoes' }); await sleep(300)
      console.log('  busca "notificacoes":', JSON.stringify(await evaluate(`[...document.querySelectorAll('section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 4)`)))
    },
  }
}
