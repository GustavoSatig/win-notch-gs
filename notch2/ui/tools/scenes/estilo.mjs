// Cenas do Estilo (fundo, borda e brilho): cada tema na faixa, com o Claude trabalhando, na ilha, no painel, no aviso de permissão,
// no Dock · Completo e no cartão em cima do dock; variante sólida (sem transparência), fundo claro posto à mão,
// brilho cabendo na área clicável e nada animando em loop com o notch parado; Ajustes › Estilo e as 10 páginas dos Ajustes sem corte.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, VH, evaluate, host, mouse, click, clickText, openAjustes, shot, shotBottom, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

  // Temas como a interface os conhece (lib/style.ts › STYLE_PRESETS), no formato da mensagem notchConfig
  const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
  const B = (on, color, width = 1) => ({ on, color, width })
  const G = (on, color, strength) => ({ on, color, strength })
  const THEMES = {
    padrao: side('#191923', '#060609', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    grafite: side('#1F2023', '#0A0A0B', false, B(true, 'neutral'), G(true, 'mood', 'soft')),
    meianoite: side('#141B2E', '#05070D', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    ameixa: side('#22152A', '#0A060D', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    floresta: side('#132219', '#050A07', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    minimal: side('#0B0B0D', null, false, B(false, 'neutral'), G(false, 'mood', 'medium')),
    neon: side('#050507', null, false, B(true, 'mood', 2), G(true, 'mood', 'strong')),
  }
  const style = (s, dock = null) => ({ dockSameAsNotch: !dock, notch: s, dock: dock || s })
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const ISLAND = { dx: 0, floating: true, up: false, dragging: false, moved: true, layout: 'notch' }
  const PERMISSION = { id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }
  const IDLE = [SESSIONS[1]]
  // Extensão do brilho de cada força (igual a GLOW_TABLE): caixa, cartão; a base do dock é por dentro
  const EXTENT = { soft: { box: [4, 14, 24], card: [14, 8, 2] }, medium: { box: [8, 20, 32], card: [20, 14, 8] }, strong: { box: [20, 22, 30], card: [24, 16, 8] } }

  const caps = (extra = {}) => host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: extra })
  const notchLoad = (s, o = {}) => load({ settings: { ...SETTINGS, style: s }, placement: NOTCH_PLACEMENT, ...o })
  const dockOpen = (s, o = {}) => dockLoad({ settings: { ...DOCK_SETTINGS, style: s }, ...o })

  // A peça desenhada (.notch) e o brilho dela cabem na última área clicável mandada ao host?
  async function boundsCheck(label, strength, kind = 'box') {
    await sleep(650)
    const r = await evaluate(`(() => {
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      const pieces = [...document.querySelectorAll('.notch')].map((n) => { const r = n.getBoundingClientRect(); return { part: n.dataset.part || 'box', glow: n.dataset.glow, hidden: n.dataset.hidden, x: r.left, y: r.top, w: r.width, h: r.height } });
      return { b, pieces };
    })()`)
    const rects = r.b?.rects ?? (r.b ? [{ x: r.b.x, y: r.b.y, w: r.b.w, h: r.b.h }] : [])
    const out = []
    for (const p of r.pieces) {
      if (p.hidden === 'true') continue
      const k = p.part === 'base' ? null : p.part === 'card' ? 'card' : kind
      const [top, sideX, bottom] = k && p.glow === 'true' ? EXTENT[strength][k] : [0, 0, 0]
      const need = { x0: p.x - sideX, y0: p.y - top, x1: p.x + p.w + sideX, y1: p.y + p.h + bottom }
      // cortado pela janela (borda da tela) não conta: o brilho só não pode ser cortado pela região
      // tolerância de 2 px embaixo: a ponta do desfoque do Médio (32 numa margem de 30, igual a antes do Estilo)
      const fit = rects.some((q) => need.x0 >= q.x - 0.5 && (need.y0 >= q.y - 0.5 || q.y <= 0) && need.x1 <= q.x + q.w + 0.5 && (need.y1 <= q.y + q.h + 2.5 || q.y + q.h >= VH))
      if (!fit) out.push(`${p.part} ${Math.round(p.w)}x${Math.round(p.h)} brilho ${top}/${sideX}/${bottom} fora de ${JSON.stringify(rects)}`)
    }
    console.log(`  bounds ${label}:`, out.length ? 'PROBLEMA ' + out.join('; ') : 'ok')
  }

  // Animações em loop nas camadas do notch e quadros de requestAnimationFrame em 5 s (parado tem que dar 0)
  async function idleCheck(label) {
    await sleep(1000)
    await evaluate(`window.__raf = 0; if (!window.__rafWrapped) { const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => { window.__raf++; return r(cb) }; window.__rafWrapped = true }`)
    await sleep(5000)
    const r = await evaluate(`(() => {
      const inf = document.getAnimations().filter((a) => a.effect?.getComputedTiming?.().iterations === Infinity);
      const layers = inf.filter((a) => (a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? '').toString().startsWith('notch-'));
      return { infinite: inf.length, layers: layers.length, mascot: inf.length - layers.length, raf: window.__raf };
    })()`)
    console.log(`  animações ${label}: camadas em loop ${r.layers}, mascote em loop ${r.mascot}, rAF em 5 s ${r.raf}`, r.layers === 0 && r.raf === 0 ? 'ok' : 'PROBLEMA')
  }

  const themeScenes = {}
  for (const [id, s] of Object.entries(THEMES)) {
    themeScenes['estilo-' + id] = async () => {
      const st = style(s)
      console.log('tema', id)
      await notchLoad(st, { sessions: IDLE }); await shot(`e-${id}-1-faixa`, 80); await boundsCheck('faixa', s.glow.strength)
      await notchLoad(st); await shot(`e-${id}-2-faixa-trabalhando`, 80)
      await notchLoad(st, { placement: ISLAND }); await sleep(400); await shot(`e-${id}-3-ilha`, 130); await boundsCheck('ilha', s.glow.strength)
      await notchLoad(st); await hoverOpen(); await shot(`e-${id}-4-painel`, 420)
      const breathing = await evaluate(`document.getAnimations().filter((a) => a.effect?.target?.classList?.contains('notch-glow') && a.effect.getComputedTiming().iterations === Infinity).length`)
      console.log(`  painel aberto: brilho respirando ${breathing}`, breathing === (s.glow.on ? 1 : 0) ? 'ok' : 'PROBLEMA')
      await notchLoad(st, { requests: [PERMISSION] }); await shot(`e-${id}-5-permissao`, 150); await boundsCheck('permissão', s.glow.strength)
      await dockOpen(st, { sessions: IDLE }); await shotBottom(`e-${id}-6-dock`, 120); await boundsCheck('dock', s.glow.strength)
      await dockOpen(st, { requests: [PERMISSION] }); await sleep(400); await shotBottom(`e-${id}-7-dock-cartao`, 260); await boundsCheck('cartão', s.glow.strength)
    }
  }

  return {
    ...themeScenes,
    // Sem compositor (Linux): sem brilho nem curvas, borda por dentro
    async 'estilo-solido'() {
      const st = style(THEMES.padrao)
      await notchLoad(st, { sessions: IDLE }); await caps({ transparency: false }); await sleep(400); await shot('e-solido-1-faixa', 80)
      const r = await evaluate(`(() => { const n = document.querySelector('.notch'); return { solid: n.dataset.solid, glow: getComputedStyle(n.querySelector('.notch-glow')).display, shoulder: getComputedStyle(n.querySelector('.notch-shoulder')).display } })()`)
      console.log('  sólido:', JSON.stringify(r), r.solid === 'true' && r.glow === 'none' && r.shoulder === 'none' ? 'ok' : 'PROBLEMA')
      await hoverOpen(); await shot('e-solido-2-painel', 420)
      await dockOpen(st, { sessions: IDLE }); await caps({ transparency: false }); await sleep(400); await shotBottom('e-solido-3-dock', 120)
    },
    // Fundo claro posto à mão no config: a interface escurece (OKLab L <= 0,40)
    async 'estilo-claro'() {
      const st = style(side('#FFFFFF', '#FFFFFF', false, B(true, 'mood'), G(true, 'mood', 'medium')))
      await notchLoad(st, { sessions: IDLE }); await shot('e-claro-1-faixa', 80)
      await hoverOpen(); await shot('e-claro-2-painel', 420)
      console.log('  --bg:', await evaluate(`getComputedStyle(document.querySelector('.notch')).getPropertyValue('--bg')`))
    },
    // Dock com estilo próprio (sem "mesmo estilo"): faixa no Padrão e dock no Neon
    async 'estilo-dock-proprio'() {
      const st = style(THEMES.padrao, THEMES.neon)
      await dockOpen(st, { sessions: IDLE }); await shotBottom('e-proprio-1-dock-neon', 120)
      const v = await evaluate(`getComputedStyle(document.querySelector('[data-part="base"]')).getPropertyValue('--bg')`)
      console.log('  base do dock --bg:', v, v.trim() === '#050507' ? 'ok' : 'PROBLEMA')
      await notchLoad(st, { sessions: IDLE }); await shot('e-proprio-2-faixa-padrao', 80)
    },
    // Nada em loop nas camadas com o notch parado (faixa, dock e Neko), nos temas com brilho
    async 'estilo-animacoes'() {
      for (const id of ['padrao', 'neon', 'minimal']) {
        const st = style(THEMES[id])
        await notchLoad(st, { sessions: IDLE }); await mouse('mouseMoved', 5, VH - 5); await idleCheck(`${id} faixa`)
        await dockOpen(st, { sessions: IDLE }); await mouse('mouseMoved', 5, 5); await idleCheck(`${id} dock`)
        await notchLoad({ ...st }, { sessions: IDLE }); await host({ type: 'notchConfig', ...SETTINGS, style: st, variant: { notch: 'neko', dock: 'full' } }); await sleep(900); await idleCheck(`${id} Neko pendurado`)
      }
    },
    // E3: limite do Claude na linha de baixo da faixa e do dock (42% verde, 80% laranja, 95% vermelho, leitura velha, sem leitura, desligado)
    async 'estilo-limite'() {
      const usage = (pct, ageMs = 60_000) => ({ type: 'usage', sources: pct === null ? [] : [{ fonte: 'claude', nome: 'Claude', atualizado: iso(ageMs), janelas: [{ id: '5h', rotulo: '5 h', uso: pct, volta: new Date(Date.now() + 3_600_000).toISOString() }, { id: 'semana', rotulo: 'semana', uso: 12 }] }] })
      const CASES = [
        ['42', 42, 60_000, '#34D399'],
        ['80', 80, 60_000, '#FB923C'],
        ['95', 95, 60_000, '#F87171'],
        ['velha', 60, 3 * 3_600_000, '#FBBF24'],
        ['sem-leitura', null],
        ['desligado', 42, 60_000, null],
      ]
      const read = (sel) => evaluate(`(() => {
        const l = document.querySelector('${sel} > .notch-limit'); if (!l) return null;
        const f = l.firstElementChild; const lr = l.getBoundingClientRect(); const fr = f.getBoundingClientRect(); const n = l.parentElement.getBoundingClientRect();
        const cs = getComputedStyle(f);
        return { pct: Math.round((fr.width / lr.width) * 100), color: getComputedStyle(l).getPropertyValue('--limit-c').trim(), stale: l.dataset.stale, title: l.title, dashed: cs.backgroundImage.startsWith('repeating'), opacity: cs.opacity, transition: cs.transition, bottom: Math.round(n.bottom - fr.bottom), inset: Math.round(lr.left - n.left) };
      })()`)
      const verdict = (id, pct, color, r) => {
        if (id === 'sem-leitura' || id === 'desligado') return r === null ? 'ok (só o brilho)' : 'PROBLEMA ' + JSON.stringify(r)
        const ok = r && Math.abs(r.pct - pct) <= 1 && r.color.toUpperCase() === color && (r.stale === 'true') === (id === 'velha') && r.dashed === (id === 'velha') && r.bottom === 0
        return (ok ? 'ok ' : 'PROBLEMA ') + JSON.stringify(r)
      }
      for (const [id, pct, age, color] of CASES) {
        const st = { ...style(THEMES.padrao), limitOnEdge: id !== 'desligado' }
        await load({ settings: { ...SETTINGS, style: st, usageAlerts: { on: false, levels: [] } }, placement: NOTCH_PLACEMENT, sessions: IDLE }); // sem o aviso de uso (95% abre a caixa)
        await host(usage(pct, age)); await sleep(500)
        console.log(`  faixa ${id}:`, verdict(id, pct, color, await read('.notch:not([data-part])')))
        await shot(`e-limite-faixa-${id}`, 80)
        await dockOpen(st, { sessions: IDLE }); await host(usage(pct, age)); await sleep(500)
        console.log(`  dock ${id}:`, verdict(id, pct, color, await read('.notch[data-part="base"]')))
        await shotBottom(`e-limite-dock-${id}`, 90)
      }
      // ilha (faixa arrastada): a barra acompanha os cantos
      await notchLoad(style(THEMES.neon), { sessions: IDLE, placement: ISLAND }); await host(usage(80)); await sleep(500)
      console.log('  ilha 80:', verdict('80', 80, '#FB923C', await read('.notch:not([data-part])'))); await shot('e-limite-ilha', 130)
      // sólido (sem compositor): barra sem brilho
      await notchLoad(style(THEMES.padrao), { sessions: IDLE }); await caps({ transparency: false }); await host(usage(42)); await sleep(500)
      console.log('  sólido 42:', verdict('42', 42, '#34D399', await read('.notch:not([data-part])'))); await shot('e-limite-solido', 80)
      // painel aberto: sem barra; nova leitura muda a largura com transição de 300 ms (sem loop)
      await notchLoad(style(THEMES.padrao)); await host(usage(42)); await hoverOpen()
      console.log('  painel aberto sem barra:', (await read('.notch:not([data-part])')) === null ? 'ok' : 'PROBLEMA')
      await notchLoad(style(THEMES.padrao), { sessions: IDLE }); await host(usage(42)); await sleep(400); await host(usage(80)); await sleep(100)
      const mid = await read('.notch:not([data-part])'); await sleep(400); const end = await read('.notch:not([data-part])')
      console.log('  transição 42 -> 80:', mid && end && mid.pct > 42 && mid.pct < 80 && end.pct === 80 && /width 0\.3s/.test(end.transition) ? 'ok' : 'PROBLEMA ' + JSON.stringify({ mid, end }))
      // a dica (title) aparece passando o mouse na linha de baixo
      const hit = await evaluate(`(() => { const l = document.querySelector('.notch:not([data-part]) > .notch-limit').getBoundingClientRect(); const e = document.elementFromPoint(l.left + l.width / 2, l.bottom - 2); return e && e.closest('[title]')?.title })()`)
      console.log('  dica na linha:', hit === 'Claude · 5 h: 80%' ? 'ok' : 'PROBLEMA ' + hit)
      await mouse('mouseMoved', 5, VH - 5); await idleCheck('faixa com limite')
      await dockOpen(style(THEMES.padrao), { sessions: IDLE }); await host(usage(42)); await mouse('mouseMoved', 5, 5); await idleCheck('dock com limite')
    },
    // Ajustes › Estilo: prévia, temas, mesmo estilo no dock, linhas; o que a página manda ao host
    async 'estilo-ajustes'() {
      await openSettings(style(THEMES.padrao))
      await shot('e-ajustes-1-padrao', 420); await pageCheck('Estilo (Padrão)')
      await clickText('Neon'); await sleep(400)
      let st = await lastStyle()
      console.log('  tema Neon:', st?.notch.glow.strength === 'strong' && st?.notch.border.width === 2 && st?.dockSameAsNotch === true ? 'ok' : 'PROBLEMA ' + JSON.stringify(st))
      await host({ type: 'notchConfig', ...SETTINGS, style: st }); await sleep(400); await shot('e-ajustes-2-neon', 420)
      await scrollStyle('[data-setting="style.same"]'); await clickText('Mesmo estilo no dock'); await sleep(300)
      st = await lastStyle()
      console.log('  mesmo estilo desligado (dock começa igual):', st?.dockSameAsNotch === false && JSON.stringify(st.dock) === JSON.stringify(st.notch) ? 'ok' : 'PROBLEMA ' + JSON.stringify(st))
      await host({ type: 'notchConfig', ...SETTINGS, style: st }); await sleep(300)
      await clickText('Dock', 'section button'); await sleep(300); await scrollStyle('[data-setting="style.theme"]'); await clickText('Grafite'); await sleep(300)
      st = await lastStyle()
      console.log('  dock com tema próprio:', st?.dock.border.color === 'neutral' && st?.notch.glow.strength === 'strong' ? 'ok' : 'PROBLEMA ' + JSON.stringify(st))
      await host({ type: 'notchConfig', ...SETTINGS, style: st }); await sleep(400); await shot('e-ajustes-3-dock-proprio', 420); await pageCheck('Estilo (dock próprio)')
      // personalizado: muda a cor de fundo fora de um tema
      await scrollStyle('[data-setting="style.theme"]'); await clickText('Padrão', '[data-setting="style.theme"] button'); await sleep(300); await host({ type: 'notchConfig', ...SETTINGS, style: await lastStyle() }); await sleep(300)
      await evaluate(`document.querySelector('[data-setting="style.background"] button[title="Vinho"]').click()`); await sleep(300)
      st = await lastStyle(); await host({ type: 'notchConfig', ...SETTINGS, style: st }); await sleep(300)
      const custom = await evaluate(`[...document.querySelectorAll('section span')].some((e) => e.textContent.trim() === 'Personalizado')`)
      console.log('  Vinho com degradê = Personalizado:', custom && st?.dock.background.top === '#0D0607' && st?.notch.glow.strength === 'strong' ? 'ok' : 'PROBLEMA ' + JSON.stringify(st?.dock.background))
      await shot('e-ajustes-4-personalizado', 420)
      // sem compositor e fundo claro posto à mão: avisos na página
      await openSettings(style(side('#FFFFFF', null, false, B(true, 'mood'), G(true, 'mood', 'medium'))), ['transparency'])
      await shot('e-ajustes-5-solido-claro', 420); await pageCheck('Estilo (sólido + claro)')
      console.log('  avisos:', await evaluate(`[...document.querySelectorAll('section p, section span')].map((p) => p.textContent).filter((t) => /compositor|escurecida/.test(t)).join(' / ') || 'NENHUM'`))
    },
    // As 9 páginas da coluna (Aparência tem as abas O que aparece, Modo e Estilo; Uso da IA é aba de Claude; Módulos é aba de Geral) cabem (Notch e Dock, com e sem a página Teclado) e a coluna mostra todas.
    // Sem Teclado = sem a tecla Win, sem o aviso de volume e sem o mudo do microfone (a página aparece com qualquer um dos três)
    async 'estilo-paginas'() {
      for (const docked of [false, true]) {
        for (const keys of [true, false]) {
          await openSettings(style(THEMES.padrao), keys ? [] : ['winKey', 'keyOsd', 'micKey'], docked)
          const label = `${docked ? 'Dock' : 'Notch'} ${keys ? 'com' : 'sem'} Teclado`
          const nav = await evaluate(`(() => { const p = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}').getBoundingClientRect(); const b = [...document.querySelectorAll('[class*="grid-cols-[120px"] > nav > button')]; const last = b[b.length - 1].getBoundingClientRect(); return { n: b.length, sobra: Math.round(p.bottom - last.bottom) } })()`)
          console.log(`  ${label}: ${nav.n} páginas na coluna, ${nav.sobra} px de sobra embaixo`, nav.sobra >= 8 ? 'ok' : 'PROBLEMA')
          for (const page of PAGES) {
            if (page === 'Teclado' && !keys) continue
            await clickText(page, NAV); await sleep(250)
            await pageCheck(`${label} › ${page}`, docked)
            // Uso da IA é a aba de Claude (não tem página própria na coluna)
            if (page === 'Claude') { await clickText('Uso da IA'); await sleep(250); await pageCheck(`${label} › Claude › Uso da IA`, docked) }
            // O que aparece, Modo e Estilo são abas de Aparência (não têm página própria na coluna)
            if (page === 'Aparência') for (const tab of ['O que aparece', 'Modo', 'Estilo']) { await clickText(tab, '[data-settings-tab]'); await sleep(250); await pageCheck(`${label} › Aparência › ${tab}`, docked) }
            // Módulos é a aba de Geral (não tem página própria na coluna)
            if (page === 'Geral') { await clickText('Módulos'); await sleep(250); await pageCheck(`${label} › Geral › Módulos`, docked) }
          }
          await shot(`e-paginas-${docked ? 'dock' : 'notch'}-${keys ? 'com' : 'sem'}-teclado`, docked ? VH : 420)
        }
      }
    },
  }

  // Abre os Ajustes (Notch: menu do botão direito; Dock: Neko -> painel -> engrenagem) na página Estilo
  async function openSettings(st, off = [], docked = false) {
    if (docked) {
      await dockOpen(st, { sessions: IDLE })
      if (off.length) { await caps(Object.fromEntries(off.map((k) => [k, false]))); await sleep(200) }
      const n = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await mouse('mouseMoved', n[0], n[1]); await sleep(1000)
      const g = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Ajustes"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (g) { await click(g[0], g[1]); await sleep(500) } else console.log('  engrenagem não achada')
    } else {
      await notchLoad(st, { sessions: IDLE })
      if (off.length) { await caps(Object.fromEntries(off.map((k) => [k, false]))); await sleep(200) }
      await openAjustes(); await sleep(500)
    }
    await clickText('Aparência', NAV); await sleep(300)
    await clickText('Estilo', '[data-settings-tab]'); await sleep(300)
  }
  // A página rola abaixo da prévia: traz a linha para a vista antes de clicar nela
  function scrollStyle(sel) {
    return evaluate(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' })`).then(() => sleep(150))
  }
  async function lastStyle() {
    return (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]?.style ?? null
  }
  // Nada passa do fundo nem das laterais do painel (o clipCheck do preview, no painel certo: no dock, o cartão)
  async function pageCheck(label, docked = false) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of [...n.querySelectorAll('[class*="grid-cols-[120px"] *')]) {
        if (e.closest('.notch') !== n) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (e.closest('[data-item-scroll]')) continue // a lista de fichas de "O que aparece" rola dentro do painel
        if (r.bottom > nb.bottom - 14 && !e.closest('[data-style-scroll]')) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' (' + Math.round(r.bottom - nb.bottom) + 'px)');
        if (r.right > nb.right - 14 || r.left < nb.left + 14) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    console.log(`  ${label}:`, r.length ? 'CORTE ' + r.join(' | ') : 'ok')
  }
}
const PAGES = ['Geral', 'Aparência', 'Neko', 'Dock', 'Teclado', 'Claude', 'Sobre']
const NAV = '[class*="grid-cols-[120px"] > nav > button'
