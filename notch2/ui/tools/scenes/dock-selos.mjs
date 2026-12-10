// Cenas do preview: selos de não lidos no dock (número no título da janela) e na prévia. Recebe os ajudantes de tools/preview.mjs.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365 (zoom 1,15). O preview padrão tem 1000 x 440, então a cena
// troca o tamanho antes de carregar e devolve o padrão no fim.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, mouse, sleep, dockLoad, W, dApp, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const save = (name, data) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  const shotView = async (name, v, h) => save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data)
  // Recorte ampliado em volta do dock (as vagas dos apps), para ver o selo de perto
  const shotDock = async (name) => {
    const r = await evaluate(`(() => { const b = document.querySelector('.notch').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })()`)
    save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 2.4 } })).data)
  }

  // Selos: dentro da vaga e da faixa dos apps (o anel de 2 px também), sem cobrir o ícone inteiro nem o indicador de baixo
  const badgeCheck = async (name, expected) => {
    const r = await evaluate(`(() => {
      const out = []; const found = [];
      for (const slot of document.querySelectorAll('button[data-dock-item][aria-label*=" · "]')) {
        const pill = [...slot.querySelectorAll('span')].find((s) => /^(\\d{1,2}\\+?)$/.test(s.textContent.trim()) && s.className.includes('rounded-full') && s.className.includes('ring-2'));
        if (!pill) continue;
        const s = slot.getBoundingClientRect(); const p = pill.getBoundingClientRect();
        const wrap = slot.parentElement.getBoundingClientRect();
        const ring = 2;
        found.push(slot.getAttribute('aria-label') + ' = ' + pill.textContent.trim() + ' (' + Math.round(p.width) + 'x' + Math.round(p.height) + ', ' + (pill.className.includes('amber') ? 'âmbar' : 'rosa') + ')');
        if (p.top - ring < Math.max(s.top, wrap.top) - 0.01) out.push('anel passa do topo: ' + slot.getAttribute('aria-label'));
        if (p.right + ring > Math.min(s.right, wrap.right) + 0.01) out.push('anel passa da direita: ' + slot.getAttribute('aria-label'));
        if (p.left < s.left) out.push('selo passa da esquerda da vaga: ' + slot.getAttribute('aria-label'));
        const ind = [...slot.querySelectorAll('span')].find((e) => e.className.includes('bottom-[1.5px]'));
        if (ind && p.bottom + ring > ind.getBoundingClientRect().top) out.push('selo encosta no indicador: ' + slot.getAttribute('aria-label'));
        if (p.height > 14.5) out.push('selo mais alto que 14 px: ' + slot.getAttribute('aria-label'));
      }
      const dots = [...document.querySelectorAll('button[data-dock-item] > span.bg-amber-300')].filter((e) => e.className.includes('size-[5px]')).length;
      return { found, out, dots };
    })()`)
    const bad = r.out.length || r.found.length !== expected.pills || r.dots !== expected.dots
    console.log(name, bad ? 'PROBLEMA' : 'ok', 'selos:', r.found.length, '(esperado ' + expected.pills + ') | pontos âmbar:', r.dots, '(esperado ' + expected.dots + ')')
    for (const f of r.found) console.log('   ' + f)
    if (r.out.length) console.log('  ', r.out.join('\n   '))
  }

  // O cartão dentro da janela e da região clicável; conteúdo a pelo menos 6 px da borda; títulos cortados com "…" (esperado nos longos)
  const peekCheck = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]'); if (!card) return { none: true };
      const cb = card.getBoundingClientRect(); const out = []; const cuts = [];
      for (const e of card.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.width >= cb.width - 1) continue;
        if (r.bottom > cb.bottom - 6 || r.top < cb.top + 6) out.push('vertical (a menos de 6 px da borda): ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (r.right > cb.right - 6 || r.left < cb.left + 6) out.push('lateral (a menos de 6 px da borda): ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') cuts.push(e.textContent.trim().slice(0, 40));
      }
      const pills = [...card.querySelectorAll('span')].filter((s) => s.className.includes('rounded-full') && s.className.includes('font-bold') && /^\\d{1,2}\\+?$/.test(s.textContent.trim()));
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      const reg = b && b.rects && b.rects[1];
      const inRegion = reg ? cb.left >= reg.x - 0.5 && cb.right <= reg.x + reg.w + 0.5 && cb.top >= reg.y - 0.5 && cb.bottom <= reg.y + reg.h + 0.5 : null;
      return { card: { w: Math.round(cb.width), h: Math.round(cb.height) }, inView: cb.left >= 0 && cb.right <= innerWidth && cb.top >= 0, inRegion,
        pills: pills.map((p) => p.textContent.trim()), out: [...new Set(out)].slice(0, 10), cuts: [...new Set(cuts)].slice(0, 10) };
    })()`)
    if (r.none) { console.log(name, 'SEM CARTÃO'); return }
    const bad = r.out.length || !r.inView || r.inRegion === false
    console.log(name, bad ? 'PROBLEMA' : 'ok', JSON.stringify({ card: r.card, inView: r.inView, inRegion: r.inRegion }), '| selos no cartão:', JSON.stringify(r.pills))
    if (r.out.length) console.log('  corte no cartão:', r.out.join(' | '))
    console.log('  títulos truncados com "…" (esperado nos longos):', r.cuts.length ? r.cuts.join(' | ') : 'nenhum')
  }

  const win = (id, title, o) => W(id, title, o)
  // 1 dígito (Claude), 2 dígitos (VS Code), 99+ (Explorer), piscando com número (Android Studio), piscando sem número (Navegador), sem selo (Calculator)
  const appsWithBadges = () => baseApps().map((a) => {
    if (a.key === 'aumid:claude') return { ...a, windows: [win('w1', '(3) Claude')] }
    if (a.key === 'aumid:vscode') return { ...a, windows: [win('w2', '(12) dock-bar.tsx - note-setup - Visual Studio Code'), win('w3', 'LOG.md - note-setup - Visual Studio Code', { minimized: true })] }
    if (a.key === 'aumid:explorer') return { ...a, windows: [win('w4', '(150) Local Disk (C:)')] }
    if (a.key === 'aumid:studio') return { ...a, windows: [win('w5', '(7) Android Studio', { flashing: true })] }
    if (a.key.startsWith('exe:')) return { ...a, windows: [win('w6', 'Agenda - Navegador', { flashing: true })] }
    return a
  })
  // App do prévia: janelas com e sem número, uma piscando com número e uma minimizada
  const peekApp = () => dApp('aumid:discord', 'Discord', 'claude', { pinned: true, pinId: 'd', windows: [
    win('d1', '(3) Discord | #geral'), win('d2', '(120) Discord | amigos', { flashing: true }), win('d3', 'Discord | Configurações', { minimized: true }), win('d4', 'foto (2).png - Fotos'),
  ] })

  return {
    async 'dock-selos'() {
      for (const [size, view] of Object.entries(VIEWS)) {
        await setView(view)
        try {
          await dockLoad({ apps: appsWithBadges() })
          await mouse('mouseMoved', 5, 5); await sleep(300)
          await shotView('dock-selos-' + size.toLowerCase(), view, 90)
          await shotDock('dock-selos-' + size.toLowerCase() + '-zoom')
          await badgeCheck('dock-selos ' + size, { pills: 4, dots: 1 })
          await ctx.dockCheck('dock-selos ' + size)
          console.log('   dicas:', JSON.stringify(await evaluate(`[...document.querySelectorAll('button[data-dock-item][aria-label*=" · "]')].map((b) => b.getAttribute('aria-label'))`)))
          // selo mudando ao vivo: lê o título e o selo some
          await ctx.host({ type: 'dock', apps: baseApps(), foreground: null }); await sleep(500)
          await badgeCheck('dock-selos ' + size + ' (sem números)', { pills: 0, dots: 0 })
          // prévia com selo no título (lista)
          await dockLoad({ apps: [peekApp(), ...baseApps().slice(0, 3)] })
          await mouse('mouseMoved', 5, 5); await sleep(300)
          const pos = await center('button[aria-label^="Discord"]')
          await mouse('mouseMoved', pos[0], 400); await sleep(60)
          await mouse('mouseMoved', pos[0], pos[1]); await sleep(1300)
          await shotView('dock-selos-previa-lista-' + size.toLowerCase(), view, 300)
          await peekCheck('dock-selos prévia lista ' + size)
          await badgeCheck('dock-selos ' + size + ' (com a prévia aberta)', { pills: 1, dots: 0 })
          // prévia em blocos (com miniatura): só o desenho
          await evaluate('window.__peekThumbs = true')
          await mouse('mouseMoved', 5, 5); await sleep(400)
          await mouse('mouseMoved', pos[0], 400); await sleep(60)
          await mouse('mouseMoved', pos[0], pos[1]); await sleep(1300)
          await shotView('dock-selos-previa-blocos-' + size.toLowerCase(), view, 300)
          await peekCheck('dock-selos prévia blocos ' + size)
        } finally { await resetView() }
      }
    },
  }
}
