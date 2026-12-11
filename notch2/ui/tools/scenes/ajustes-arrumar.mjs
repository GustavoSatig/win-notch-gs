// Cenas da arrumação dos Ajustes (AR1): Uso da IA vira aba de Claude, o chip de uso fica só em Faixa e a busca não leva a linha ausente.
// Conferem a coluna (9 páginas, sobra ≥ 8 px), as abas, o atalho "Chip de uso na faixa ›", o chip do cabeçalho e a busca por capacidade e por
// linha fora da tela. Em M e G, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, hoverOpen, sleep, load, iso, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const IDLE = [SESSIONS[1]]
  const USAGE = [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: iso(1000), janelas: [
    { id: '5h', rotulo: '5 h', uso: 42, volta: new Date(Date.now() + 3 * 3600e3).toISOString() },
    { id: 'semana', rotulo: 'semana', uso: 18, volta: new Date(Date.now() + 4 * 86400e3).toISOString() },
  ] }]
  // Saúde com o pior caso de largura no cartão de Integração: o botão Corrigir aparece ao lado das abas
  const HEALTH = {
    type: 'claudeHealth', node: { found: true, path: 'C:\\node.exe' },
    hooks: { state: 'none', missing: [], wrongPath: [], duplicated: [], outdated: [] },
    statusLine: { state: 'none', pathOk: false, projectOverrides: [] }, vscodeTerminal: 'off', lastHookAt: null, lastStatusLineAt: null,
    sessions: [{ id: 's1', project: 'note-setup', origin: 'vscode', statusLine: true, updatedAt: Date.now() }],
  }
  const settingsFor = (themed, over = {}) => ({
    ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, hideTaskbar: { notch: true, dock: false },
    dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true }, ...(themed ? { style: forestStyle } : {}), ...over,
  })

  // Abre os Ajustes pelo menu do botão direito do notch
  async function openAjustes(v, settings, capsMap = {}) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(capsMsg(capsMap)); await sleep(200)
    await host({ type: 'usage', sources: USAGE })
    await host(HEALTH)
    await click(v.w / 2, 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
  }
  const navState = () =>
    evaluate(`(() => {
      const b = [...document.querySelectorAll('${NAV}')];
      const p = document.querySelector('.notch').getBoundingClientRect(); const last = b[b.length - 1].getBoundingClientRect();
      return { labels: b.map((e) => e.textContent.trim()), current: b.filter((e) => e.getAttribute('aria-current') === 'page').map((e) => e.textContent.trim()), sobra: Math.round(p.bottom - last.bottom) };
    })()`)
  // Abas da página aberta (botões com aria-pressed dentro do cartão da direita)
  const tabsState = () =>
    evaluate(`(() => {
      const tabs = [...document.querySelectorAll('[class*="grid-cols-[120px"] > div section.card [aria-pressed]')].filter((b) => ['Integração', 'Uso da IA'].includes(b.textContent.trim()));
      return { tabs: tabs.map((b) => b.textContent.trim()), pressed: tabs.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()), h: tabs[0] ? Math.round(tabs[0].parentElement.getBoundingClientRect().height) : null };
    })()`)
  // Nada passa do fundo nem das laterais, nenhum cartão rola (fora as listas), nenhum texto cortado, sem animação em loop
  async function pageCheck(label) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of [...n.querySelectorAll('[class*="grid-cols-[120px"] *')]) {
        if (e.closest('.notch') !== n) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom - 14) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' (' + Math.round(r.bottom - nb.bottom) + 'px)');
        if (r.right > nb.right - 14 || r.left < nb.left + 14) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      for (const sec of n.querySelectorAll('[class*="grid-cols-[120px"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('cartão rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          if (e.closest('.notch-scroll')) continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 2) out.push('passa do cartão (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        }
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    await sleep(1000)
    // o brilho do notch (.notch-glow) respira de propósito e não é da página
    const loops = await evaluate(`document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && !(a.effect.target && a.effect.target.closest('.notch-glow'))).map((a) => (a.effect.target && (a.effect.target.className.toString().slice(0, 50) || a.effect.target.tagName)) + ' ' + (a.animationName || a.constructor.name))`)
    console.log(`  ${label}:`, r.length ? 'CORTE ' + r.join(' | ') : 'ok', '| animação em loop:', ok(loops.length === 0), loops.length ? JSON.stringify(loops) : '')
  }

  async function claudeUso(sizeName, themed) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase()
    console.log('== tamanho ' + sizeName + (themed ? ' (tema Floresta)' : ' (tema Padrão)'))
    await openAjustes(v, settingsFor(themed))

    // Coluna com 9 páginas, sem "Uso da IA"
    let nav = await navState()
    console.log('  coluna:', nav.labels.join(' | '), ok(nav.labels.length === 9 && !nav.labels.includes('Uso da IA')), '| sobra', nav.sobra, 'px', ok(nav.sobra >= 8))

    // Claude: abas Integração | Uso da IA, Integração marcada
    await clickText('Claude', NAV); await sleep(300)
    await host(HEALTH); await sleep(200) // o host responde depois da página abrir
    let tabs = await tabsState()
    console.log('  Claude, abas:', JSON.stringify(tabs), ok(tabs.tabs.join('|') === 'Integração|Uso da IA' && tabs.pressed.join() === 'Integração' && tabs.h === 26))
    await shotFull('ajustes-claude-' + tag + '-1-integracao', v); await pageCheck('Claude › Integração')

    // Aba Uso da IA: Claude continua aceso na coluna
    await clickText('Uso da IA'); await sleep(300)
    nav = await navState(); tabs = await tabsState()
    console.log('  aba Uso da IA:', JSON.stringify(tabs), 'coluna acesa:', nav.current.join(), ok(nav.current.join() === 'Claude' && tabs.pressed.join() === 'Uso da IA'))
    await shotFull('ajustes-claude-' + tag + '-2-uso', v); await pageCheck('Claude › Uso da IA')

    // "Chip de uso na faixa ›" leva à Faixa e acende closed.usage (uma vez, sem loop)
    await evaluate('window.__sent.length = 0')
    await evaluate(`(() => { const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)
    await clickText('Chip de uso na faixa'); await sleep(700)
    nav = await navState()
    const anims = await evaluate('window.__anims')
    console.log('  atalho do chip: página', nav.current.join(), '| acendeu', JSON.stringify(anims), ok(nav.current.join() === 'Faixa' && anims.includes('closed.usage')))
    const row = await evaluate(`!!document.querySelector('[data-setting="closed.usage"]')`)
    console.log('  linha closed.usage na Faixa:', ok(row), '| nada salvo ao navegar:', ok((await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').length`)) === 0))
    await shotFull('ajustes-claude-' + tag + '-3-faixa', v)

    // Clicar em "Claude" na coluna (aba Uso da IA aberta) remonta: volta à Integração; clicar de novo na aberta também
    await clickText('Claude', NAV); await sleep(250)
    await clickText('Uso da IA'); await sleep(250)
    await clickText('Claude', NAV); await sleep(300)
    tabs = await tabsState()
    console.log('  coluna Claude com a aba Uso aberta:', JSON.stringify(tabs.pressed), ok(tabs.pressed.join() === 'Integração'))
  }

  return {
    // Coluna com 9 páginas, abas de Claude, atalho do chip e remontagem pela coluna; M e G, Padrão e Floresta
    async 'ajustes-claude-uso'() {
      try {
        for (const themed of [false, true]) for (const size of ['M', 'G']) await claudeUso(size, themed)
      } finally { await resetView() }
    },

    // O chip de uso do cabeçalho abre Claude na aba Uso da IA
    async 'ajustes-chip-uso'() {
      await load({ settings: { ...SETTINGS, closed: { ...SETTINGS.closed, usage: true } }, sessions: IDLE, placement: NOTCH_PLACEMENT })
      await host(capsMsg()); await host({ type: 'usage', sources: USAGE }); await host(HEALTH); await sleep(300)
      await hoverOpen()
      const c = await evaluate(`(() => { const b = document.querySelector('header button[title$="Clique para abrir os Ajustes"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (!c) { console.log('  chip do cabeçalho não achado: ERRADO'); return }
      await click(c[0], c[1]); await sleep(800)
      const nav = await navState(); const tabs = await tabsState()
      console.log('  chip do cabeçalho: coluna', nav.current.join(), '| aba', tabs.pressed.join(), ok(nav.current.join() === 'Claude' && tabs.pressed.join() === 'Uso da IA'))
      await ctx.shot('ajustes-chip-uso', 420)
      await pageCheck('Claude › Uso da IA (pelo chip)')
    },

    // Busca: linha que depende de capacidade ausente não vira resultado; opção do dock no Modo Notch acende os quadros
    async 'ajustes-busca-caps'() {
      const v = VIEWS.M
      const typeQuery = async (text) => {
        const input = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
        await click(input[0], input[1]); await sleep(150)
        await call('Input.insertText', { text }); await sleep(300)
        return evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim())`)
      }
      const clear = async () => { await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); i.focus(); })()`); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(200) }
      const DOCK_ROWS = { miniaturas: 'Miniaturas das janelas', selo: 'Notificações no selo', bandeja: 'Ícones da bandeja' }
      try {
        // Com tudo disponível as linhas aparecem
        await openAjustes(v, settingsFor(false, { layout: 'dock', variant: { notch: 'strip', dock: 'full' } }))
        for (const [q, label] of Object.entries(DOCK_ROWS)) {
          const r = await typeQuery(q)
          console.log(`  "${q}" com tudo disponível:`, ok(r.some((t) => t.startsWith(label))))
          await clear()
        }
        // Sem as capacidades: as linhas não são resultado (a de Win+B some junto com "tray")
        await openAjustes(v, settingsFor(false, { layout: 'dock', variant: { notch: 'strip', dock: 'full' } }), { dockThumbs: false, dockBadges: false, tray: false })
        for (const [q, label] of Object.entries(DOCK_ROWS)) {
          const r = await typeQuery(q)
          console.log(`  "${q}" sem a capacidade:`, JSON.stringify(r), ok(!r.some((t) => t.startsWith(label)) && !r.some((t) => t.startsWith('Win+B'))))
          if (q === 'bandeja') await shotFull('ajustes-busca-caps-sem-bandeja', v)
          await clear()
        }
        // Modo Notch: "no topo" abre Modo e acende os quadros (a linha do topo não está na tela)
        await openAjustes(v, settingsFor(false))
        await evaluate(`(() => { const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)
        const r = await typeQuery('no topo')
        console.log('  "no topo" no Modo Notch:', JSON.stringify(r.slice(0, 3)), ok(r.some((t) => t.startsWith('Dock: embaixo ou no topo'))))
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        await sleep(900)
        const nav = await navState(); const anims = await evaluate('window.__anims')
        console.log('  Enter: página', nav.current.join(), '| acendeu', JSON.stringify(anims), ok(nav.current.join() === 'Modo' && anims.length === 1 && anims[0] === 'mode.layout'))
        await shotFull('ajustes-busca-caps-no-topo-notch', v)
      } finally { await resetView() }
    },
  }
}
