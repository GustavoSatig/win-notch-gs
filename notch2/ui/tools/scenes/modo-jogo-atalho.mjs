// Cenas do preview: Jogo › Atalho de teclado do Modo Jogo (Ctrl+Alt+J, dois apertos), PREVIEW_SLOT=272.
// O preview não tem host: a cena manda o que o host mandaria (gameKey, gameConfig, capabilities) e confere o que a interface mostra e manda de volta (gameConfigSave).
// Aviso: o cartão de volume (300 x 46) com "Aperte de novo para ligar o Modo Jogo" + "Ctrl+Alt+J · fecha até N apps" (5 s) e "Ligando o Modo Jogo…" (1,5 s);
// com o painel aberto, a faixa de 260 x 30 com "De novo liga o Modo Jogo"; no dock; no Modo fino; a roda do mouse em cima do cartão não mexe no volume.
// Linha do ajuste em Controle › Modo Jogo (coluna da direita): "Ligar com Ctrl+Alt+J" ligada, em conflito (âmbar) e ausente (host sem o atalho); salva só com `hotkey` quando o host mandou.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Temas Padrão e Floresta.
// Uso (em notch2/ui, depois do build): PREVIEW_SLOT=272 node tools/preview.mjs <pasta-saida> modo-jogo-atalho
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, sleep, load, dockLoad, shotBottom, SETTINGS, SESSIONS, GAMECFG, DOCK_SETTINGS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }
  const styleOf = (id) => ({ style: { dockSameAsNotch: true, notch: THEMES[id], dock: THEMES[id] } })
  // "Painel: clicar": o aviso do notch fechado não abre o painel sozinho com o mouse em cima
  const CLICK = (themeId, over = {}) => ({ ...SETTINGS, ...styleOf(themeId), openPanel: 'click', wheelVolume: true, ...over })
  const caps = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const CAPS = { keyOsd: true, volumeStep: true, gameMode: true }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clear = () => evaluate('window.__sent.length = 0')
  const away = (v) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: v.h - 5, button: 'none', buttons: 0 })
  const gameKey = (phase, apps) => host({ type: 'gameKey', phase, apps })

  // O aviso do atalho na tela: textos das duas linhas, tamanho do cartão, se tudo cabe nele e se a área clicável (bounds) o cobre
  const readCard = () =>
    evaluate(`(() => {
      const el = document.querySelector('[data-key-osd="game"]'); if (!el) return null;
      const card = el.closest('.notch'); const nb = card.getBoundingClientRect(); const eb = el.getBoundingClientRect(); const out = [];
      for (const e of el.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > eb.right + 0.5 || r.left < eb.left - 0.5 || r.bottom > eb.bottom + 0.5 || r.top < eb.top - 0.5) out.push('fora do cartão: ' + e.tagName); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const lines = [...el.querySelectorAll('span.block')].map((s) => s.textContent.trim());
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      return { lines, phase: el.dataset.keyOsdPhase, overlay: el.hasAttribute('data-key-osd-overlay'), w: Math.round(eb.width), h: Math.round(eb.height), out, covers: !!b && b.x <= nb.x + 1 && b.y <= nb.y + 1 && b.x + b.w >= nb.x + nb.width - 1 && b.y + b.h >= nb.y + nb.height - 1, anims: card.getAnimations ? card.getAnimations().length : 0 };
    })()`)
  const volumeSteps = () => evaluate(`window.__sent.filter((m) => m.type === 'volumeStep').length`)

  // ---------- O cartão no Modo Notch ----------
  async function notchScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Modo Notch, ' + sizeName + ', tema ' + themeName)
    await setView(v)
    await load({ settings: CLICK(themeName), placement: PLACEMENT, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)
    const tag = themeName + '-' + sizeName.toLowerCase()

    await gameKey('ask', 6); await sleep(500)
    let r = await readCard()
    console.log('  1º aperto, 6 apps:', JSON.stringify(r?.lines), ok(r && r.lines[0] === 'Aperte de novo para ligar o Modo Jogo' && r.lines[1] === 'Ctrl+Alt+J · fecha até 6 apps'))
    console.log('  cartão do volume (300 x 46):', JSON.stringify({ w: r?.w, h: r?.h }), ok(r && r.w >= 290 && r.w <= 301 && r.h >= 44 && r.h <= 47), '| cabe:', ok(r && r.out.length === 0), '| área clicável cobre o cartão:', ok(r && r.covers), '| nada anima em loop:', ok(r && r.anims === 0))
    await shotFull('modo-jogo-atalho-pergunta-' + tag, v)
    await sleep(1800)
    r = await readCard(); console.log('  ainda na tela depois de 2,3 s (fica 5 s, não 1,5):', ok(r !== null))
    // a roda em cima do cartão não é volume
    await clear()
    const at = await evaluate(`(() => { const r = document.querySelector('.notch').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] })()`)
    await evaluate(`(() => { const e = document.elementFromPoint(${at[0]}, ${at[1]}); e && e.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, wheelDeltaY: 120, clientX: ${at[0]}, clientY: ${at[1]}, bubbles: true, cancelable: true })) })()`)
    await sleep(500)
    console.log('  a roda do mouse em cima do cartão não manda volumeStep:', await volumeSteps(), ok((await volumeSteps()) === 0))
    await sleep(2300)
    r = await readCard(); console.log('  some depois de 5 s:', ok(r === null))

    await gameKey('ask', 1); await sleep(500)
    r = await readCard(); console.log('  1 app:', JSON.stringify(r?.lines), ok(r && r.lines[1] === 'Ctrl+Alt+J · fecha 1 app'))
    await gameKey('ask', 0); await sleep(500)
    r = await readCard(); console.log('  nada marcado para fechar:', JSON.stringify(r?.lines), ok(r && r.lines.length === 2 && r.lines[1] === 'Ctrl+Alt+J'))
    await shotFull('modo-jogo-atalho-pergunta-sem-apps-' + tag, v)

    await gameKey('start', 6); await sleep(500)
    r = await readCard()
    console.log('  2º aperto (troca o aviso):', JSON.stringify(r?.lines), r?.phase, ok(r && r.phase === 'start' && r.lines.length === 1 && r.lines[0] === 'Ligando o Modo Jogo…'))
    console.log('  cabe:', ok(r && r.out.length === 0), '| área clicável cobre o cartão:', ok(r && r.covers))
    await shotFull('modo-jogo-atalho-ligando-' + tag, v)
    await sleep(1600)
    r = await readCard(); console.log('  "Ligando…" some em 1,5 s:', ok(r === null))

    await gameKey('cancel', 3); await sleep(400)
    r = await readCard(); console.log('  fase que esta versão não conhece: sem aviso', ok(r === null))
    await gameKey('ask', 3); await sleep(300)
    await host({ type: 'game', on: true }); await sleep(500)
    r = await readCard(); console.log('  Modo Jogo ligou: o aviso sai na hora', ok(r === null))
    await host({ type: 'game', on: false }); await sleep(400)
    await away(v)
  }

  // ---------- Painel aberto: a faixa de 260 x 30 ----------
  async function panelScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Painel aberto, ' + sizeName + ', tema ' + themeName)
    await setView(v)
    await load({ settings: CLICK(themeName, { openPanel: 'hover' }), placement: PLACEMENT, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)
    await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(800)
    await gameKey('ask', 6); await sleep(500)
    const r = await readCard()
    console.log('  faixa do painel:', JSON.stringify({ lines: r?.lines, w: r?.w, h: r?.h, overlay: r?.overlay }), ok(r && r.overlay && r.lines.length === 1 && r.lines[0] === 'De novo liga o Modo Jogo' && r.w >= 255 && r.w <= 261 && r.h >= 29 && r.h <= 31))
    console.log('  cabe na faixa:', ok(r && r.out.length === 0))
    await shotFull('modo-jogo-atalho-painel-' + themeName + '-' + sizeName.toLowerCase(), v)
    await gameKey('start', 6); await sleep(400)
    const s = await readCard(); console.log('  2º aperto na faixa:', JSON.stringify(s?.lines), ok(s && s.lines[0] === 'Ligando o Modo Jogo…'))
    await away(v)
  }

  // ---------- Dock ----------
  async function dockScene(themeName) {
    console.log('== Modo Dock, tema ' + themeName)
    await resetView()
    await dockLoad({ settings: { ...DOCK_SETTINGS, ...styleOf(themeName) }, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)
    await gameKey('ask', 3); await sleep(600)
    let r = await readCard()
    console.log('  aviso em cima do dock:', JSON.stringify(r?.lines), ok(r && r.lines[0] === 'Aperte de novo para ligar o Modo Jogo' && r.lines[1] === 'Ctrl+Alt+J · fecha até 3 apps'), '| cabe:', ok(r && r.out.length === 0))
    await shotBottom('modo-jogo-atalho-dock-' + themeName, 180)
    await sleep(5200)
    r = await readCard(); console.log('  some e o dock volta:', ok(r === null), '| notch ainda na tela:', ok(await evaluate(`!!document.querySelector('.notch')`)))
  }

  // ---------- Modo fino ----------
  async function thinScene() {
    console.log('== Modo fino')
    await resetView()
    await load({ settings: { ...CLICK('padrao'), thin: true }, placement: PLACEMENT, sessions: IDLE })
    await host(caps(CAPS)); await sleep(500)
    console.log('  repouso: a linha fina', ok(await evaluate(`!!document.querySelector('[data-part="thin-line"]')`)))
    await gameKey('ask', 3); await sleep(600)
    let r = await readCard()
    console.log('  o aviso aparece no lugar da linha:', JSON.stringify(r?.lines), ok(r && r.lines[0] === 'Aperte de novo para ligar o Modo Jogo'), '| cabe:', ok(r && r.out.length === 0))
    await shotBottom('modo-jogo-atalho-fino', 120).catch(() => {})
    await sleep(5200)
    r = await readCard(); console.log('  some e a linha fina volta:', ok(r === null && (await evaluate(`!!document.querySelector('[data-part="thin-line"]')`))))
  }

  // ---------- A linha do ajuste (Controle › Modo Jogo) ----------
  const hotkeyRow = () =>
    evaluate(`(() => {
      const w = document.querySelector('[data-part="game-hotkey"]'); if (!w) return null;
      const b = w.querySelector('[role="switch"]'); const detail = w.querySelectorAll('button > span')[1]?.querySelectorAll('span')[1];
      return { text: w.innerText.replace(/\\s+/g, ' ').trim(), on: b.getAttribute('aria-checked') === 'true', state: w.dataset.hotkeyState, amber: !!detail && /amber/.test(detail.className), truncated: [...w.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') };
    })()`)
  // A coluna da direita inteira: a última linha (o aviso do pé) fica dentro do cartão, sem rolar nem cortar
  const rightColumn = () =>
    evaluate(`(() => {
      const s = document.querySelector('[data-part="game-right"]'); if (!s) return null;
      const sb = s.getBoundingClientRect(); const n = document.querySelector('.notch').getBoundingClientRect(); const last = s.lastElementChild.getBoundingClientRect(); const out = [];
      for (const e of s.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 28)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40)) }
      return { rolls: Math.max(0, s.scrollHeight - s.clientHeight), lastInside: last.bottom <= sb.bottom + 0.5, cardInsideNotch: sb.bottom <= n.bottom - 4, rows: s.querySelectorAll('[role="switch"]').length, out: [...new Set(out)].slice(0, 6) };
    })()`)

  async function openGame(v, themeName, config) {
    await setView(v)
    await load({ settings: { ...SETTINGS, ...styleOf(themeName) }, sessions: IDLE })
    await host(caps(CAPS))
    await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700)
    await clickText('Controle')
    await clickText('Configurar o Modo Jogo')
    await host({ type: 'gameConfig', ...GAMECFG, ...config }); await sleep(400)
  }
  const rowCenter = () => evaluate(`(() => { const b = document.querySelector('[data-part="game-hotkey"] [role="switch"]'); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)

  async function settingScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    const tag = themeName + '-' + sizeName.toLowerCase()
    console.log('== Controle › Modo Jogo, linha do atalho, ' + sizeName + ', tema ' + themeName)

    // Ligado, sem conflito
    await openGame(v, themeName, { hotkey: { on: true, taken: false }, hasAvell: true })
    let row = await hotkeyRow()
    console.log('  ligada:', JSON.stringify(row), ok(row && row.on && row.state === 'on' && !row.amber && row.text === 'Ligar com Ctrl+Alt+J Aperte duas vezes para confirmar' && !row.truncated))
    let col = await rightColumn()
    console.log('  coluna da direita (' + col?.rows + ' linhas): sem rolar e sem cortar a última linha:', JSON.stringify(col), ok(col && col.rolls === 0 && col.lastInside && col.cardInsideNotch && col.out.length === 0))
    await shotFull('modo-jogo-atalho-ajuste-ligado-' + tag, v)
    await clear()
    const at = await rowCenter(); await click(at[0], at[1]); await sleep(300)
    let save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  clicar desliga e salva hotkey=false (e os outros campos):', JSON.stringify(save && { hotkey: save.hotkey, stopWsl: save.stopWsl, closeApps: save.closeApps }), ok(save && save.hotkey === false && save.stopWsl === true && save.closeApps.length === 2))
    row = await hotkeyRow(); console.log('  a chave mudou na hora:', ok(row && !row.on && row.state === 'off'))
    await shotFull('modo-jogo-atalho-ajuste-desligado-' + tag, v)
    const at2 = await rowCenter(); await click(at2[0], at2[1]); await sleep(300)
    save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  clicar de novo liga e salva hotkey=true:', ok(save && save.hotkey === true))

    // Outro programa já usa a combinação
    await openGame(v, themeName, { hotkey: { on: true, taken: true }, hasAvell: true })
    row = await hotkeyRow()
    console.log('  em conflito:', JSON.stringify(row), ok(row && row.on && row.state === 'taken' && row.amber && row.text === 'Ligar com Ctrl+Alt+J Outro programa já usa Ctrl+Alt+J' && !row.truncated))
    col = await rightColumn(); console.log('  coluna sem cortar:', ok(col && col.rolls === 0 && col.lastInside && col.out.length === 0))
    await shotFull('modo-jogo-atalho-ajuste-conflito-' + tag, v)

    // Host sem o atalho (Linux, host antigo): sem linha e nada de hotkey nas mensagens
    await openGame(v, themeName, { hotkey: undefined, hasAvell: true })
    row = await hotkeyRow()
    console.log('  host sem o atalho: a linha não existe', ok(row === null))
    await clear()
    await clickText('Desligar o WSL'); await sleep(300)
    save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  e a mensagem de salvar não leva o campo hotkey:', JSON.stringify(save && Object.keys(save).sort()), ok(save && !('hotkey' in save)))
    col = await rightColumn(); console.log('  coluna da direita sem a linha cabe:', ok(col && col.rolls === 0 && col.lastInside))

    // Sem Avell (a coluna fica mais curta): a linha continua inteira
    await openGame(v, themeName, { hotkey: { on: true, taken: true }, hasAvell: false })
    col = await rightColumn(); console.log('  sem Avell:', JSON.stringify(col), ok(col && col.rolls === 0 && col.lastInside && col.rows === 3))
    // hotkey torto (o PowerShell escreve {} no lugar de null) = sem linha
    await openGame(v, themeName, { hotkey: {} })
    console.log('  hotkey {} (PowerShell 5.1): sem linha e sem erro na tela', ok((await hotkeyRow()) === null && (await evaluate(`!!document.querySelector('[data-part="game-right"]')`))))
  }

  return {
    'modo-jogo-atalho': async () => {
      try {
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G']]) await notchScene(theme, size)
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G']]) await panelScene(theme, size)
        for (const theme of ['padrao', 'floresta']) await dockScene(theme)
        await thinScene()
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G']]) await settingScene(theme, size)
      } finally {
        await resetView()
      }
    },
  }
}
