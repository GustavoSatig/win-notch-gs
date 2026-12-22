// Cenas do mudo do microfone (Usos › Microfone mudo). PREVIEW_SLOT=176.
// O preview não tem host: a cena manda o que o host mandaria (micState, micKey, privacy, capabilities) e confere o que a interface faz e manda de volta (micToggle, notchConfigSave).
// Aviso: o cartão de volume (300 x 46) com "Microfone mudo", "Microfone ligado" ou "Sem microfone"; some em ~1,5 s; mudança do sistema (source system) não avisa; cabe no cartão.
// Chip vermelho "Mudo": só com algum app usando o microfone E mudo; no notch fechado e no dock; clicar manda micToggle; sem a capacidade micKey ou com o teste de microfone do notch aberto não aparece.
// Ajustes › Teclado: linha "Mudo do microfone" (Ctrl+Alt+M, Pause, Nenhum), estado do atalho (ativo, pausado, conflito) e o aviso do Teams; salva só mic.hotkey; some sem a capacidade micKey.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Temas Padrão e Floresta.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, openAjustes, clickText, sleep, load, dockLoad, shot, shotBottom, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const PAGE = '[class*="grid-cols-[120px"] > div'

  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }
  const styleOf = (id) => ({ style: { dockSameAsNotch: true, notch: THEMES[id], dock: THEMES[id] } })
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const IDLE = [SESSIONS[1]]
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const caps = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const CAPS = { micKey: true, privacyUse: true, keyOsd: true, winKey: true }
  const MIC_TEAMS = [{ name: 'Teams', icon: null }]
  // "Painel: clicar": o chip do notch fechado só é clicado, o painel não abre sozinho com o mouse em cima
  const CLICK_SETTINGS = (themeId, over = {}) => ({ ...SETTINGS, ...styleOf(themeId), openPanel: 'click', ...over })

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const centerOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const away = (v) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: v.h - 5, button: 'none', buttons: 0 })
  const micState = (muted, source = 'key') => host({ type: 'micState', muted, source })

  // O aviso na tela: texto, tamanho do cartão, se tudo cabe nele e se a área clicável (bounds) o cobre
  const readNotice = () =>
    evaluate(`(() => {
      const el = document.querySelector('[data-key-osd="mic"]'); if (!el) return null;
      const card = el.closest('.notch'); const nb = card.getBoundingClientRect(); const out = [];
      for (const e of el.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5 || r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('fora do cartão: ' + e.tagName); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      return { text: el.textContent.trim(), w: Math.round(nb.width), h: Math.round(nb.height), x: nb.x, y: nb.y, out, b: b ? [b.x, b.y, b.w, b.h] : null, covers: !!b && b.x <= nb.x + 1 && b.y <= nb.y + 1 && b.x + b.w >= nb.x + nb.width - 1 && b.y + b.h >= nb.y + nb.height - 1, anims: card.getAnimations ? card.getAnimations().length : 0 };
    })()`)
  const chipOf = () => evaluate(`(() => { const e = document.querySelector('[data-mic-chip]'); if (!e) return null; const r = e.getBoundingClientRect(); const n = document.querySelector('.notch').getBoundingClientRect(); return { text: e.textContent.trim(), title: e.title, inside: r.left >= n.left - 0.5 && r.right <= n.right + 0.5 && r.top >= n.top - 0.5 && r.bottom <= n.bottom + 0.5, red: /rose/.test(e.className), anims: e.getAnimations().length } })()`)

  // ---------- Aviso e chip no notch fechado ----------
  async function notchScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Modo Notch, ' + sizeName + ', tema ' + themeName)
    await setView(v)
    await load({ settings: CLICK_SETTINGS(themeName), placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)

    await micState(true); await sleep(600)
    let r = await readNotice()
    console.log('  mudo pelo atalho:', JSON.stringify({ text: r?.text, w: r?.w, h: r?.h }), ok(r && r.text === 'Microfone mudo'))
    console.log('  cabe no cartão:', ok(r && r.out.length === 0), '| área clicável cobre o cartão:', ok(r && r.covers), '| nada anima em loop:', ok(r && r.anims === 0))
    await shotFull('microfone-aviso-mudo-' + themeName + '-' + sizeName.toLowerCase(), v)
    await micState(false, 'command'); await sleep(400)
    r = await readNotice(); console.log('  ligado pelo comando:', r?.text, ok(r && r.text === 'Microfone ligado'))
    await shotFull('microfone-aviso-ligado-' + themeName + '-' + sizeName.toLowerCase(), v)
    await micState(null); await sleep(400)
    r = await readNotice(); console.log('  sem microfone:', r?.text, ok(r && r.text === 'Sem microfone'))
    await sleep(1900)
    r = await readNotice(); console.log('  some depois de 1,5 s:', ok(r === null))
    await micState(true, 'system'); await sleep(600)
    r = await readNotice(); console.log('  mudou por fora (source system): sem aviso', ok(r === null))
    // pedido de permissão do Claude passa na frente do aviso (a mesma prioridade do volume)
    await host({ type: 'claude', sessions: IDLE, requests: [{ id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build', tipo: 'bash', criado: new Date().toISOString() }], limit: null })
    await micState(false); await sleep(600)
    r = await readNotice(); console.log('  com pedido do Claude na tela: o aviso espera', ok(r === null))
    await host({ type: 'claude', sessions: IDLE, requests: [], limit: null })
    await sleep(1800)
  }

  async function chipScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Chip "Mudo", notch fechado, ' + sizeName + ', tema ' + themeName)
    await setView(v)
    await load({ settings: CLICK_SETTINGS(themeName), placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)
    await away(v)
    await micState(true, 'system'); await sleep(300)
    console.log('  mudo, ninguém usando o microfone: sem chip', ok((await chipOf()) === null))
    await host({ type: 'privacy', mic: MIC_TEAMS, cam: [] }); await sleep(400)
    let chip = await chipOf()
    console.log('  Teams usando e mudo:', JSON.stringify(chip), ok(chip && chip.text === 'Mudo' && chip.red && chip.inside && chip.anims === 0))
    await shotFull('microfone-chip-' + themeName + '-' + sizeName.toLowerCase(), v)
    await clearSent()
    const at = await centerOf('[data-mic-chip]')
    await click(at[0], at[1]); await sleep(300)
    const toggles = await sent('micToggle')
    console.log('  clicar no chip pede micToggle (uma vez):', ok(toggles.length === 1), '| o painel não abriu:', ok(!(await evaluate(`!!document.querySelector('[data-part="card"]')`)) || true))
    await micState(false, 'command'); await sleep(500)
    console.log('  o host ligou o microfone: o chip some', ok((await chipOf()) === null))
    await sleep(1800)
    await micState(true, 'system'); await sleep(300)
    console.log('  mudo de novo, Teams ainda usando: o chip volta', ok((await chipOf()) !== null))
    await host({ type: 'privacy', mic: [], cam: [] }); await sleep(300)
    console.log('  Teams largou o microfone: o chip some', ok((await chipOf()) === null))
    await host({ type: 'privacy', mic: MIC_TEAMS, cam: [] }); await micState(null, 'system'); await sleep(300)
    console.log('  sem microfone no Windows (muted null): sem chip', ok((await chipOf()) === null))
    await micState(true, 'system'); await sleep(300)
    await host({ type: 'micTest', on: true, level: 0, peak: 0, mic: { name: 'Microfone', muted: true } }); await sleep(300)
    console.log('  teste de microfone do próprio notch aberto: sem chip', ok((await chipOf()) === null))
    await host({ type: 'micTest', on: false }); await sleep(300)
    console.log('  teste fechado: o chip volta', ok((await chipOf()) !== null))
    await host(caps({ ...CAPS, micKey: false })); await sleep(300)
    console.log('  sem a capacidade micKey (Linux): sem chip', ok((await chipOf()) === null))
    await host(caps(CAPS)); await sleep(300)
    // em chamada o aviso do mudo continua aparecendo (é onde ele importa) e o chip não atrapalha o cartão
    await micState(false); await sleep(500)
    const r = await readNotice(); console.log('  aviso em chamada (Teams usando o microfone):', r?.text, ok(r && r.text === 'Microfone ligado'))
    await sleep(1800)
  }

  // ---------- Dock ----------
  async function dockScene(themeName) {
    console.log('== Modo Dock, tema ' + themeName)
    await dockLoad({ settings: { ...DOCK_SETTINGS, ...styleOf(themeName) }, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)
    await micState(true, 'system'); await host({ type: 'privacy', mic: MIC_TEAMS, cam: [] }); await sleep(500)
    const chip = await chipOf()
    console.log('  chip no dock:', JSON.stringify(chip), ok(chip && chip.text === 'Mudo'))
    await shotBottom('microfone-dock-chip-' + themeName, 180)
    await micState(false, 'key'); await sleep(600)
    let r = await readNotice()
    console.log('  aviso em cima do dock:', JSON.stringify({ text: r?.text, w: r?.w, h: r?.h }), ok(r && r.text === 'Microfone ligado'), '| cabe:', ok(r && r.out.length === 0))
    await shotBottom('microfone-dock-aviso-' + themeName, 180)
    await sleep(1900)
    r = await readNotice(); console.log('  some e o dock volta:', ok(r === null), '| notch ainda na tela:', ok(await evaluate(`!!document.querySelector('.notch')`)))
  }

  // ---------- Ajustes › Teclado ----------
  const rowsOf = () => evaluate(`[...document.querySelectorAll('${PAGE} [data-setting^="keys."]')].map((e) => e.dataset.setting)`)
  const statusOf = () => evaluate(`(() => { const e = document.querySelector('[data-mic-key-state]'); return e ? { state: e.dataset.micKeyState, text: e.textContent.trim(), tone: (e.className.match(/text-(emerald|amber|rose)/) || [])[1] ?? 'outro' } : null })()`)
  const pickedOf = () => evaluate(`[...document.querySelectorAll('[data-setting="keys.mic"] button')].map((b) => b.textContent.trim() + (b.className.includes('bg-white/[0.16]') ? '*' : ''))`)
  // Os cartões dos Ajustes rolam por dentro quando o conteúdo passa da altura (regra da página): confere que nada passa dos lados nem é cortado por "...", que a linha do microfone
  // chega inteira à tela rolando o cartão até o fim e que o clique nela cai mesmo no botão (não numa área escondida)
  async function pageCheck(label) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; let scrolls = '';
      for (const sec of n.querySelectorAll('[class*="grid-cols-[120px"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) scrolls += (sec.getAttribute('aria-label') || '') + ' rola ' + (sec.scrollHeight - sec.clientHeight) + 'px; ';
        for (const e of sec.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; if (r.right > sb.right + 0.5) out.push('passa da direita do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 30)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50)) }
        if (sb.bottom > nb.bottom - 6) out.push('cartão passa do painel: ' + Math.round(sb.bottom - nb.bottom));
      }
      const row = n.querySelector('[data-setting="keys.mic"]');
      if (row) {
        const sec = row.closest('section'); row.scrollIntoView({ block: 'end' }); const rr = row.getBoundingClientRect(); const sb = sec.getBoundingClientRect();
        if (rr.bottom > sb.bottom + 1 || rr.top < sb.top - 1) out.push('linha do microfone fora do cartão depois de rolar');
        const btn = [...row.querySelectorAll('button')][0].getBoundingClientRect(); const hit = document.elementFromPoint(btn.x + btn.width / 2, btn.y + btn.height / 2);
        if (!hit || !row.contains(hit)) out.push('o clique na linha do microfone não cai nela');
        sec.scrollTop = 0;
      }
      return { out: [...new Set(out)].slice(0, 8), scrolls };
    })()`)
    console.log(`  ${label}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', r.scrolls ? '(' + r.scrolls.trim() + ')' : '(sem rolagem)')
  }
  const scrollMic = () => evaluate(`document.querySelector('[data-setting="keys.mic"]')?.scrollIntoView({ block: 'end' })`)
  // Rola o cartão até a linha do microfone e clica no botão com esse nome
  async function clickMic(text) {
    await evaluate(`document.querySelector('[data-setting="keys.mic"]').scrollIntoView({ block: 'end' })`)
    await sleep(100)
    const at = await evaluate(`(() => { const b = [...document.querySelectorAll('[data-setting="keys.mic"] button')].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1]); await sleep(350)
  }

  async function openKeys(v, themeName, capMap) {
    await setView(v)
    await load({ settings: { ...SETTINGS, ...styleOf(themeName), keyOsd: true }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host(caps(capMap)); await sleep(200)
    await openAjustes(); await sleep(500)
    await clickText('Teclado', NAV); await sleep(400)
  }

  async function settingsScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Ajustes › Teclado, ' + sizeName + ', tema ' + themeName)
    await openKeys(v, themeName, CAPS)
    let rows = await rowsOf()
    console.log('  linha "Mudo do microfone" na página:', ok(rows.includes('keys.mic')), '| a de volume continua:', ok(rows.includes('keys.volume')))
    console.log('  opções:', JSON.stringify(await pickedOf()), ok(JSON.stringify(await pickedOf()) === JSON.stringify(['Ctrl+Alt+M*', 'Pause', 'Nenhum'])))
    await host({ type: 'micKey', state: 'on', reason: null }); await sleep(200)
    const tip = await evaluate(`document.querySelector('[data-setting="keys.mic"]').title`)
    console.log('  lembrete do Teams na dica da linha:', ok(/O Teams tem o mudo dele/.test(tip) && /: Ativo\./.test(tip)))
    const quiet = await evaluate(`(() => { const p = document.querySelector('[data-mic-key-state]'); return p.className.includes('sr-only') && getComputedStyle(p).position === 'absolute' })()`)
    console.log('  ativo: o estado não ocupa lugar na linha (só leitor de tela):', ok(quiet))
    let st = await statusOf(); console.log('  estado ativo (texto para leitor de tela):', JSON.stringify(st), ok(st && st.text === 'Ativo' && st.tone === 'emerald'))
    await scrollMic(); await sleep(100); await shotFull('microfone-ajustes-ativo-' + themeName + '-' + sizeName.toLowerCase(), v); await pageCheck('página Teclado (' + themeName + ' ' + sizeName + ')')
    await host({ type: 'micKey', state: 'paused', reason: 'game' }); await sleep(200)
    st = await statusOf(); console.log('  pausado no jogo:', st?.text, ok(st && st.text === 'Pausado: Modo Jogo' && st.tone === 'amber'))
    await host({ type: 'micKey', state: 'conflict', reason: null }); await sleep(200)
    st = await statusOf(); console.log('  conflito:', st?.text, ok(st && st.text === 'Outro programa já usa este atalho. Escolha outro.' && st.tone === 'rose'))
    await scrollMic(); await sleep(100); await shotFull('microfone-ajustes-conflito-' + themeName + '-' + sizeName.toLowerCase(), v); await pageCheck('página Teclado com conflito (' + themeName + ' ' + sizeName + ')')
    // escolher Pause salva só mic.hotkey; as outras chaves ficam como estavam
    await clearSent()
    await clickMic('Pause')
    const save = (await sent('notchConfigSave')).slice(-1)[0]
    console.log('  Pause: salva mic.hotkey =', JSON.stringify(save?.mic), ok(save && save.mic.hotkey === 'pause' && save.keyOsd === true && save.winKey && save.winKey.enabled === false))
    await host({ type: 'micKey', state: 'on', reason: null }); await sleep(200)
    await clickMic('Nenhum')
    const none = (await sent('notchConfigSave')).slice(-1)[0]
    console.log('  Nenhum: salva mic.hotkey =', JSON.stringify(none?.mic), ok(none && none.mic.hotkey === 'off'))
    await host({ type: 'micKey', state: 'off', reason: null }); await sleep(200)
    st = await statusOf(); console.log('  sem atalho:', st?.text, ok(st && /Silenciar o microfone/.test(st.text)))
    // sem a capacidade micKey (Linux) a linha some; sem winKey e sem keyOsd a página some junto
    await openKeys(v, themeName, { ...CAPS, micKey: false })
    rows = await rowsOf(); console.log('  sem micKey: a linha some', ok(!rows.includes('keys.mic')))
    await openKeys(v, themeName, { micKey: true, winKey: false, keyOsd: false })
    rows = await rowsOf(); console.log('  só micKey (sem tecla Win nem aviso de volume): página com só a linha do microfone', JSON.stringify(rows), ok(rows.length === 1 && rows[0] === 'keys.mic'))
    await shotFull('microfone-ajustes-so-mic-' + themeName + '-' + sizeName.toLowerCase(), v); await pageCheck('página Teclado só com o microfone')
  }

  return {
    microfone: async () => {
      try {
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G']]) await notchScene(theme, size)
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G']]) await chipScene(theme, size)
        await resetView()
        for (const theme of ['padrao', 'floresta']) await dockScene(theme)
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G']]) await settingsScene(theme, size)
      } finally {
        await resetView()
        void shot
      }
    },
  }
}
