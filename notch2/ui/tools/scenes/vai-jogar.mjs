// Cenas do preview: Jogo › Cartão "Vai jogar?" (a FACEIT veio para a frente com o Modo Jogo desligado), PREVIEW_SLOT=152.
// O preview não tem host: a cena manda o que o host mandaria (gameAsk, game, capabilities, gameConfig) e confere o que a interface mostra e manda de volta (gameMode, gameConfigSave).
// vai-jogar-notch: o cartão no notch (M e G, temas Padrão e Floresta e fundo claro): textos com 6, 1 e 0 apps, tamanho, nada cortado, área clicável; o clique manda só
//   `gameMode { on: true }`; o × não manda nada; show false, Modo Jogo ligando e mensagem torta; atrás de um aviso mais forte e na frente de um mais fraco (chip "+N").
// vai-jogar-tempo: 12 s, mouse em cima (segura; ao sair fica ao menos 1,5 s), cartão novo recomeça a contagem.
// vai-jogar-estados: em chamada, silêncio e Modo fino aparece; no Modo Jogo, sem a capacidade gameMode e dentro do Modo Jogo não aparece.
// vai-jogar-dock, vai-jogar-dois: em cima do dock e em "Os dois" (só no notch).
// vai-jogar-ajuste: a linha "Perguntar ao abrir a FACEIT" em Controle › Modo Jogo (coluna da direita sem rolar no M), liga/desliga e salva só com `askFaceit` quando o host mandou.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Uso (em notch2/ui, depois do build): PREVIEW_SLOT=152 node tools/preview.mjs <pasta-saida> vai-jogar-notch,vai-jogar-tempo,vai-jogar-estados,vai-jogar-dock,vai-jogar-dois,vai-jogar-ajuste
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, sleep, load, dockLoad, shotBottom, SETTINGS, SESSIONS, GAMECFG, DOCK_SETTINGS, DOCK_PLACEMENT, baseApps, pngIcon, dockPage } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const side = (color, top, moodTint) => ({ background: { color, top, moodTint }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609', true), floresta: side('#132219', '#050A07', true), claro: side('#FFFFFF', '#FFFFFF', false) }
  const styleOf = (id) => ({ style: { dockSameAsNotch: true, notch: THEMES[id], dock: THEMES[id], limitOnEdge: true } })
  // "Painel: clicar": o cartão não abre o painel sozinho com o mouse em cima
  const CLICK = (themeId, over = {}) => ({ ...SETTINGS, ...styleOf(themeId), openPanel: 'click', ...over })
  const caps = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const CAPS = { gameMode: true }
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v, h = v.h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const sentTypes = async () => [...new Set((await evaluate('window.__sent')).map((m) => m.type))].filter((t) => !['bounds', 'pointer', 'sysIcons'].includes(t))
  const clear = () => evaluate('window.__sent.length = 0')
  const away = (v) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: v.h - 5, button: 'none', buttons: 0 })
  const ask = (apps = 6, show = true) => host({ type: 'gameAsk', show, apps })

  // O cartão na tela: textos, botões, tamanho, se tudo cabe nele e se a área clicável (bounds) o cobre
  const readCard = () =>
    evaluate(`(() => {
      const el = document.querySelector('[data-game-ask]'); if (!el) return null;
      const card = el.closest('.notch'); const nb = card.getBoundingClientRect(); const eb = el.getBoundingClientRect(); const out = [];
      for (const e of el.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > eb.right + 0.5 || r.left < eb.left - 0.5 || r.bottom > eb.bottom + 0.5 || r.top < eb.top - 0.5) out.push('fora do cartão: ' + e.tagName); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      return { title: el.querySelector('p').textContent.trim(), line: el.querySelector('[data-game-ask-line]').textContent.trim(), buttons: [...el.querySelectorAll('button')].map((x) => x.innerText.trim() || x.title),
        w: Math.round(eb.width), h: Math.round(eb.height), out, covers: !!b && b.x <= nb.x + 1 && b.y <= nb.y + 1 && b.x + b.w >= nb.x + nb.width - 1 && b.y + b.h >= nb.y + nb.height - 1, anims: card.getAnimations ? card.getAnimations().length : 0 };
    })()`)
  const buttonAt = (name) =>
    evaluate(`(() => { const b = [...document.querySelectorAll('[data-game-ask] button')].find((x) => (x.innerText.trim() || x.title) === ${JSON.stringify(name)}); if (!b) return null; const r = b.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] })()`)
  const press = async (name) => { const at = await buttonAt(name); if (at) await click(at[0], at[1]); await sleep(200) }

  async function open({ view = VIEWS.M, theme = 'padrao', settings = {}, capMap = CAPS, placement = PLACEMENT } = {}) {
    await setView(view)
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }) // abre a origem para limpar o localStorage que sobrou de outra rodada
    await sleep(700)
    await evaluate(`for (const k of ['notch.quiet.v1', 'notch.notices', 'notch.notices.seen']) localStorage.removeItem(k)`)
    await load({ settings: CLICK(theme, settings), placement, sessions: IDLE })
    await host(caps(capMap)); await sleep(400)
    await away(view)
    await clear()
  }

  // ---------- O cartão no Modo Notch ----------
  async function notchScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    const tag = themeName + '-' + sizeName.toLowerCase()
    console.log('== Modo Notch, ' + sizeName + ', tema ' + themeName)
    await open({ view: v, theme: themeName })

    await ask(6); await sleep(700)
    let r = await readCard()
    console.log('  6 apps:', JSON.stringify({ title: r?.title, line: r?.line, buttons: r?.buttons }), ok(r && r.title === 'Vai jogar?' && r.line === 'O Modo Jogo fecha 6 apps' && r.buttons[0] === 'Ligar Modo Jogo' && r.buttons[1] === 'Fechar'))
    console.log('  tamanho do cartão (460 x 76):', JSON.stringify({ w: r?.w, h: r?.h }), ok(r && r.w >= 450 && r.w <= 461 && r.h >= 74 && r.h <= 77), '| cabe:', ok(r && r.out.length === 0), '| área clicável cobre o cartão:', ok(r && r.covers), '| nada anima em loop:', ok(r && r.anims === 0))
    await shotFull('vai-jogar-6-apps-' + tag, v, 150)

    // O clique liga pelo mesmo pedido do botão do Controle e mais nada
    await clear(); await press('Ligar Modo Jogo')
    const types = await sentTypes(); const mode = await sent('gameMode')
    console.log('  clicar em [Ligar Modo Jogo] manda só gameMode { on: true }:', JSON.stringify(mode), JSON.stringify(types), ok(mode.length === 1 && mode[0].on === true && types.length === 1 && types[0] === 'gameMode'))
    await sleep(300); console.log('  e o cartão fecha:', ok((await readCard()) === null))

    // O × não manda nada
    await ask(6); await sleep(700); await clear(); await press('Fechar'); await sleep(300)
    console.log('  × fecha e não manda nada:', JSON.stringify(await sentTypes()), ok((await sentTypes()).length === 0 && (await readCard()) === null))

    // Textos com 1 e 0 apps
    await ask(1); await sleep(600); r = await readCard()
    console.log('  1 app:', JSON.stringify(r?.line), ok(r && r.line === 'O Modo Jogo fecha 1 app'))
    await ask(0); await sleep(600); r = await readCard()
    console.log('  nada marcado:', JSON.stringify(r?.line), ok(r && r.line === 'Deixa o PC pronto para o jogo'), '| cabe:', ok(r && r.out.length === 0))
    await shotFull('vai-jogar-0-apps-' + tag, v, 150)

    // O host manda show false (começou uma pausa): some na hora
    await ask(0, false); await sleep(400)
    console.log('  gameAsk show false: some na hora:', ok((await readCard()) === null))
    // Mensagem torta: ignorada (não mostra, e não derruba o que está na tela)
    await host({ type: 'gameAsk', show: 'sim', apps: 3 }); await host({ type: 'gameAsk', apps: 3 }); await sleep(400)
    console.log('  mensagem torta (show que não é booleano): ignorada:', ok((await readCard()) === null))
    await ask(3); await sleep(500)
    await host({ type: 'gameAsk', show: 5, apps: 1 }); await sleep(300)
    console.log('  e a torta não mexe no cartão que está na tela:', ok((await readCard())?.line === 'O Modo Jogo fecha 3 apps'))
    // Modo Jogo ligou (pelo botão do Controle, pelo atalho): o cartão sai na hora e não volta
    await host({ type: 'game', on: true }); await sleep(400)
    console.log('  Modo Jogo ligou: o cartão sai na hora:', ok((await readCard()) === null))
    await ask(3); await sleep(500)
    console.log('  e dentro do Modo Jogo nada aparece:', ok((await readCard()) === null))
    await host({ type: 'game', on: false }); await sleep(400)
    await away(v)
  }

  // ---------- A vez do cartão e a pilha ----------
  async function stackScene() {
    const v = VIEWS.M
    console.log('== Pilha com outros avisos')
    await open({ view: v })
    // Um link do celular espera atrás do cartão: o cartão fica na frente com o chip "+1"
    await host({ type: 'phoneInbox', items: [{ id: '00112233445566aa', kind: 'link', state: 'asking', url: 'https://exemplo.com.br/a', host: 'exemplo.com.br', at: Date.now() }] }); await sleep(500)
    await ask(4); await sleep(800)
    let r = await readCard()
    console.log('  na frente do link do celular:', ok(r !== null))
    const chip = await evaluate(`(() => { const t = [...document.querySelectorAll('[title]')].find((e) => /Também esperando/.test(e.title)); return t ? t.title : null })()`)
    console.log('  chip da pilha:', JSON.stringify(chip), ok(chip !== null && /Do celular/.test(chip)))
    await shotFull('vai-jogar-pilha-' + 'padrao-m', v, 150)
    // Um print novo (mais forte) vem na frente e o cartão espera atrás dele
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { ...CAPS, screenshots: true } }); await sleep(300)
    await host({ type: 'screenshot', shot: { id: '0123456789abcdef', at: Date.now(), w: 2560, h: 1600, bytes: 1_258_291, thumb: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' } }); await sleep(800)
    console.log('  print novo vem na frente do cartão:', ok((await readCard()) === null && (await evaluate(`!!document.querySelector('[data-screenshot]')`))))
    await host({ type: 'screenshot', shot: null }); await sleep(600)
    console.log('  apagado o print, o cartão volta:', ok((await readCard()) !== null))
    await ask(4, false); await sleep(300)
    await away(v)
  }

  // ---------- Os 12 s e o mouse em cima ----------
  async function timeScene() {
    const v = VIEWS.M
    console.log('== Tempo: 12 s, mouse em cima, cartão novo')
    await open({ view: v })
    await ask(6); await sleep(11_000)
    console.log('  ainda na tela aos 11 s:', ok((await readCard()) !== null))
    await sleep(1500)
    console.log('  some aos 12 s:', ok((await readCard()) === null))

    // Mouse em cima aos 11,2 s segura além dos 12 s; ao sair fica ao menos 1,5 s
    await ask(6); await sleep(700)
    const at = await evaluate(`(() => { const r = document.querySelector('[data-game-ask]').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] })()`)
    await sleep(10_500)
    await mouse('mouseMoved', at[0], at[1]); await sleep(3500)
    console.log('  mouse em cima: continua aos 14 s:', ok((await readCard()) !== null))
    await away(v); await sleep(900)
    console.log('  saiu: fica ao menos 1,5 s (0,9 s depois ainda na tela):', ok((await readCard()) !== null))
    await sleep(1200)
    console.log('  e some depois disso:', ok((await readCard()) === null))

    // Um cartão novo recomeça a contagem inteira
    await ask(6); await sleep(7000)
    await ask(2); await sleep(7000)
    const r = await readCard()
    console.log('  cartão novo aos 7 s do anterior recomeça os 12 s (aos 14 s do primeiro, ainda na tela):', ok(r !== null && r.line === 'O Modo Jogo fecha 2 apps'))
    await ask(2, false); await away(v)
  }

  // ---------- Silêncio, chamada, Modo fino, Modo Jogo, sem capacidade ----------
  async function stateScene() {
    const v = VIEWS.M
    console.log('== Estados')
    await open({ view: v })
    await host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] }); await sleep(500)
    await ask(6); await sleep(700)
    let r = await readCard()
    console.log('  em chamada: aparece, só com a contagem de apps (sem título de janela):', ok(r && r.line === 'O Modo Jogo fecha 6 apps' && r.out.length === 0))
    await shotFull('vai-jogar-chamada', v, 150)
    await open({ view: v, settings: { thin: true } }); await ask(6); await sleep(700)
    console.log('  Modo fino: aparece no lugar da linha:', ok((await readCard()) !== null)); await shotFull('vai-jogar-fino', v, 150)
    await open({ view: v, capMap: { gameMode: false } }); await ask(6); await sleep(600)
    console.log('  host sem a capacidade gameMode: não aparece:', ok((await readCard()) === null))
    await open({ view: v }); await host({ type: 'game', on: true }); await sleep(400); await ask(6); await sleep(600)
    console.log('  Modo Jogo ligado: não aparece:', ok((await readCard()) === null))
    await resetView()
  }

  // ---------- Dock ----------
  async function dockScene() {
    console.log('== Modo Dock')
    await resetView()
    await dockLoad({ settings: { ...DOCK_SETTINGS, ...styleOf('padrao') }, sessions: IDLE })
    await host(caps(CAPS)); await sleep(400)
    await ask(3); await sleep(800)
    const r = await readCard()
    console.log('  cartão em cima do dock:', JSON.stringify(r && { line: r.line, buttons: r.buttons }), ok(r && r.line === 'O Modo Jogo fecha 3 apps'), '| cabe:', ok(r && r.out.length === 0))
    await shotBottom('vai-jogar-dock', 190)
    await clear(); await press('Ligar Modo Jogo')
    console.log('  no dock o clique manda só gameMode on:', JSON.stringify(await sentTypes()), ok((await sentTypes()).join() === 'gameMode'))
  }

  // ---------- "Os dois" ----------
  async function bothScene() {
    console.log('== "Os dois"')
    await open({ settings: { layout: 'both' }, capMap: { ...CAPS, dockWindow: true } })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await host({ type: 'dockWindow', state: 'ready' }); await sleep(1200)
    const dp = await dockPage()
    await ask(3); await sleep(800)
    const inDock = dp ? await dp.evaluate(`Boolean(document.querySelector('[data-game-ask]'))`) : null
    console.log('  aparece no notch:', ok((await readCard()) !== null), '| e não no dock:', ok(inDock === false))
    await shotFull('vai-jogar-os-dois', VIEWS.M, 150)
    await ask(3, false)
    await resetView()
  }

  // ---------- A linha do ajuste (Controle › Modo Jogo) ----------
  const askRow = () =>
    evaluate(`(() => {
      const w = document.querySelector('[data-part="game-ask"]'); if (!w) return null;
      const b = w.querySelector('[role="switch"]');
      return { text: w.innerText.replace(/\\s+/g, ' ').trim(), on: b.getAttribute('aria-checked') === 'true', state: w.dataset.askState, tip: b.title, truncated: [...w.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') };
    })()`)
  // A coluna da direita inteira: a última linha (o aviso do pé) fica dentro do cartão, sem rolar nem cortar
  const rightColumn = () =>
    evaluate(`(() => {
      const s = document.querySelector('[data-part="game-right"]'); if (!s) return null;
      const sb = s.getBoundingClientRect(); const n = document.querySelector('.notch').getBoundingClientRect(); const last = s.lastElementChild.getBoundingClientRect(); const out = [];
      for (const e of s.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 28)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis' && !e.closest('[data-part="game-ask"]')) out.push('truncado: ' + e.textContent.trim().slice(0, 40)) }
      return { rolls: Math.max(0, s.scrollHeight - s.clientHeight), spare: Math.round(sb.bottom - last.bottom), lastInside: last.bottom <= sb.bottom + 0.5, cardInsideNotch: sb.bottom <= n.bottom - 4, rows: s.querySelectorAll('[role="switch"]').length, crowded: s.dataset.crowded === 'true', out: [...new Set(out)].slice(0, 6) };
    })()`)
  const rowCenter = () => evaluate(`(() => { const b = document.querySelector('[data-part="game-ask"] [role="switch"]'); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)

  async function openGame(v, themeName, config) {
    await setView(v)
    await load({ settings: { ...SETTINGS, ...styleOf(themeName) }, sessions: IDLE })
    await host(caps(CAPS))
    await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700)
    await clickText('Controle')
    await clickText('Configurar o Modo Jogo')
    await host({ type: 'gameConfig', ...GAMECFG, ...config }); await sleep(400)
  }

  async function settingScene(themeName, sizeName) {
    const v = VIEWS[sizeName]
    const tag = themeName + '-' + sizeName.toLowerCase()
    console.log('== Controle › Modo Jogo, linha "Perguntar ao abrir a FACEIT", ' + sizeName + ', tema ' + themeName)
    const HOTKEY = { on: true, taken: false }

    // Ligada, com o atalho e o Avell: são cinco linhas e a coluna não rola
    await openGame(v, themeName, { hotkey: HOTKEY, askFaceit: true, hasAvell: true })
    let row = await askRow()
    console.log('  ligada:', JSON.stringify(row), ok(row && row.on && row.state === 'on' && row.text === 'Perguntar ao abrir a FACEIT' && !row.truncated && /Vai jogar/.test(row.tip)))
    let col = await rightColumn()
    console.log('  coluna da direita (' + col?.rows + ' linhas, sobra ' + col?.spare + ' px): sem rolar e sem cortar a última linha:', JSON.stringify(col), ok(col && col.rows === 5 && col.crowded && col.rolls === 0 && col.lastInside && col.cardInsideNotch && col.out.length === 0))
    await shotFull('vai-jogar-ajuste-ligado-' + tag, v)
    await clear()
    const at = await rowCenter(); await click(at[0], at[1]); await sleep(300)
    let save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  clicar desliga e salva askFaceit=false (com o atalho e os outros campos):', JSON.stringify(save && { askFaceit: save.askFaceit, hotkey: save.hotkey, stopWsl: save.stopWsl, closeApps: save.closeApps }), ok(save && save.askFaceit === false && save.hotkey === true && save.stopWsl === true && save.closeApps.length === 2))
    row = await askRow(); console.log('  a chave mudou na hora:', ok(row && !row.on && row.state === 'off'))
    await shotFull('vai-jogar-ajuste-desligado-' + tag, v)
    const at2 = await rowCenter(); await click(at2[0], at2[1]); await sleep(300)
    save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  clicar de novo liga e salva askFaceit=true:', ok(save && save.askFaceit === true))
    // Outra linha leva o askFaceit salvo junto
    await clear(); await clickText('Desligar o WSL'); await sleep(300)
    save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  outra linha (WSL) leva o askFaceit salvo junto:', ok(save && save.askFaceit === true && save.stopWsl === false))

    // Atalho em conflito: o detalhe âmbar aparece e as cinco linhas seguem (informativo: é o caso mais apertado)
    await openGame(v, themeName, { hotkey: { on: true, taken: true }, askFaceit: true, hasAvell: true })
    col = await rightColumn()
    console.log('  atalho em conflito (informativo, o caso mais apertado):', JSON.stringify(col), col && col.rolls === 0 && col.lastInside ? 'cabe' : 'PASSA: rola ' + col?.rolls + ' px')
    await shotFull('vai-jogar-ajuste-conflito-' + tag, v)

    // Sem Avell (uma linha a menos)
    await openGame(v, themeName, { hotkey: HOTKEY, askFaceit: true, hasAvell: false })
    col = await rightColumn(); console.log('  sem Avell:', JSON.stringify(col), ok(col && col.rolls === 0 && col.lastInside && col.rows === 4))

    // Host sem o atalho mas com o cartão
    await openGame(v, themeName, { hotkey: undefined, askFaceit: false, hasAvell: true })
    row = await askRow(); col = await rightColumn()
    console.log('  só o cartão (sem atalho):', JSON.stringify(row && { on: row.on, state: row.state }), ok(row && !row.on && row.state === 'off' && col && col.rolls === 0 && col.lastInside))

    // Host sem o cartão (Linux, host antigo): sem linha e nada de askFaceit nas mensagens; a coluna volta ao que era
    await openGame(v, themeName, { hotkey: HOTKEY, askFaceit: undefined, hasAvell: true })
    row = await askRow()
    console.log('  host sem o cartão: a linha não existe', ok(row === null))
    await clear(); await clickText('Desligar o WSL'); await sleep(300)
    save = (await sent('gameConfigSave')).slice(-1)[0]
    console.log('  e a mensagem de salvar não leva o campo askFaceit:', JSON.stringify(save && Object.keys(save).sort()), ok(save && !('askFaceit' in save)))
    col = await rightColumn(); console.log('  coluna como era (4 linhas, sem o modo apertado):', JSON.stringify(col), ok(col && col.rows === 4 && !col.crowded && col.rolls === 0 && col.lastInside))
    // askFaceit torto (o PowerShell escreve {} no lugar de null) = sem linha
    await openGame(v, themeName, { hotkey: HOTKEY, askFaceit: {} })
    console.log('  askFaceit {} (PowerShell 5.1): sem linha e sem erro na tela', ok((await askRow()) === null && (await evaluate(`!!document.querySelector('[data-part="game-right"]')`))))
  }

  return {
    'vai-jogar-notch': async () => {
      try {
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G'], ['claro', 'M']]) await notchScene(theme, size)
        await stackScene()
      } finally {
        await resetView()
      }
    },
    'vai-jogar-tempo': async () => {
      try { await timeScene() } finally { await resetView() }
    },
    'vai-jogar-estados': async () => {
      try { await stateScene() } finally { await resetView() }
    },
    'vai-jogar-dock': async () => {
      try { await dockScene() } finally { await resetView() }
    },
    'vai-jogar-dois': async () => {
      try { await bothScene() } finally { await resetView() }
    },
    'vai-jogar-ajuste': async () => {
      try {
        for (const [theme, size] of [['padrao', 'M'], ['floresta', 'G'], ['claro', 'M']]) await settingScene(theme, size)
      } finally {
        await resetView()
      }
    },
  }
}
