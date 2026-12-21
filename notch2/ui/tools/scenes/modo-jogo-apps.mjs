// Cenas do preview: Jogo › Modo Jogo abre apps ao ligar (parte 2 de 2: a tela "Abrir ao ligar"), PREVIEW_SLOT=156.
// A engrenagem do Modo Jogo ganha duas abas no cartão da esquerda ("Fechar ao jogar · N" e "Abrir ao ligar · N"); a aba nova tem a lista na ordem,
// sugestões de um clique (Steam, FACEIT, CS2), a escolha pela lista do Iniciar (sem campo de busca, sem anti-cheat) e os avisos do pé.
// O preview não tem host: a cena manda o gameConfig (com openApps, openBlocked e canOpenApps) e o appList, e confere o que a interface mostra e manda de volta (gameConfigSave).
// Estados: vazio, lista, cs2, escolher, faltando, cheio, linux (sem abas) e fechar (a aba de hoje igual), em M e G, tema Padrão e Floresta, e fundo claro (a interface escurece).
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Uso: PREVIEW_SLOT=156 node tools/preview.mjs <pasta> modo-jogo-apps
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, sleep, load, SETTINGS, SESSIONS, GAMECFG, pngIcon } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
  const B = (on, color, width = 1) => ({ on, color, width })
  const G = (on, color, strength) => ({ on, color, strength })
  const style = (s) => ({ dockSameAsNotch: true, notch: s, dock: s, limitOnEdge: true })
  const STYLES = {
    padrao: style(side('#191923', '#060609', true, B(true, 'mood'), G(true, 'mood', 'medium'))),
    floresta: style(side('#132219', '#050A07', true, B(true, 'mood'), G(true, 'mood', 'medium'))),
    claro: style(side('#FFFFFF', '#FFFFFF', false, B(true, 'mood'), G(true, 'mood', 'medium'))),
  }
  // [tamanho, tema]: M e G em Padrão e Floresta, e o fundo claro posto à mão (a interface escurece) em M
  const COMBOS = [['M', 'padrao'], ['G', 'padrao'], ['M', 'floresta'], ['G', 'floresta'], ['M', 'claro']]

  // Apps do Iniciar inventados (os AppIDs são os do Avell); o anti-cheat vem na lista e o host o marca em openBlocked
  const STEAM_ID = '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\Steam\\steam.exe'
  const FACEIT_ID = 'com.faceit.desktop'
  const FACEIT_AC_ID = '{6D809377-6AF0-444B-8957-A3773F02200E}\\FACEIT AC\\faceitclient.exe'
  const GC_AC_ID = '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\Gamers Club Anti-Cheat\\GCAC.exe'
  const CS2_ID = 'steam://rungameid/730'
  const START = [
    { id: 'com.squirrel.Discord.Discord', name: 'Discord', icon: 'app:vscode' },
    { id: FACEIT_AC_ID, name: 'FACEIT AC', icon: 'app:calc' },
    { id: STEAM_ID, name: 'Steam', icon: 'app:studio' },
    { id: GC_AC_ID, name: 'Gamers Club Anti-Cheat', icon: 'app:calc' },
    { id: FACEIT_ID, name: 'FACEIT', icon: 'app:beamng' },
    { id: CS2_ID, name: 'Counter-Strike 2', icon: 'app:spot' },
    { id: 'Spotify', name: 'Spotify', icon: 'app:spot' },
    { id: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', name: 'Calculadora', icon: 'app:calc' },
    { id: 'OperaGX', name: 'Opera GX', icon: 'app:claude' },
    { id: 'Notion', name: 'Notion', icon: 'app:explorer' },
    { id: 'Obsidian', name: 'Obsidian', icon: 'app:claude' },
  ]
  const BLOCKED = [FACEIT_AC_ID, GC_AC_ID]
  const item = (id, name, missing = false) => ({ id, name, missing })
  const STEAM = item(STEAM_ID, 'Steam')
  const FACEIT = item(FACEIT_ID, 'FACEIT')
  const CS2 = item(CS2_ID, 'Counter-Strike 2')
  const cfg = (openApps, over = {}) => ({ ...GAMECFG, canOpenApps: true, openApps, openBlocked: BLOCKED, hasAvell: true, ...over })

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const clear = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const lastSave = async () => (await sent('gameConfigSave')).slice(-1)[0] ?? null
  const text = () => evaluate(`document.querySelector('[data-part="game-left"]')?.innerText ?? ''`)
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const names = (sel) => evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`)
  const rowNames = () => evaluate(`[...document.querySelectorAll('[data-part="game-open-row"]')].map((r) => r.dataset.id)`)
  const tabs = () => evaluate(`[...document.querySelectorAll('[role="tab"]')].map((b) => b.textContent.trim() + (b.getAttribute('aria-selected') === 'true' ? '*' : ''))`)
  // Aperta o botão de `sel` cujo texto (ou aria-label) é `label`
  async function press(sel, label) {
    const at = await evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${label === undefined ? 'true' : `e.textContent.trim() === ${JSON.stringify(label)} || e.getAttribute('aria-label') === ${JSON.stringify(label)}`}); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.disabled] })()`)
    if (!at) { console.log('  não achei:', sel, label ?? ''); return false }
    await click(at[0], at[1]); await sleep(300)
    return !at[2]
  }
  // Botão de linha (Subir, Descer, Tirar da lista) da linha do app `id`
  async function pressRow(id, aria) {
    const at = await evaluate(`(() => { const li = [...document.querySelectorAll('[data-part="game-open-row"]')].find((r) => r.dataset.id === ${JSON.stringify(id)}); const b = li && li.querySelector('button[aria-label=${JSON.stringify(aria)}]'); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.disabled] })()`)
    if (!at) { console.log('  não achei o botão', aria, 'da linha', id); return false }
    await click(at[0], at[1]); await sleep(300)
    return !at[2]
  }
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(300)
  }

  // Abre Controle › engrenagem do Modo Jogo no tamanho e tema pedidos, com o gameConfig que o host mandaria
  async function openGame(v, themeName, config) {
    await setView(v)
    await load({ settings: { ...SETTINGS, style: STYLES[themeName] }, sessions: [SESSIONS[1]] })
    await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(700)
    await clickText('Controle')
    await clickText('Configurar o Modo Jogo')
    await host({ type: 'gameConfig', ...config }); await sleep(300)
  }
  // O host responde ao appsWatch com a lista do Iniciar e os ícones: aqui a cena manda na hora que a aba abre
  async function openTab() {
    await clickText('Abrir ao ligar')
    await host({ type: 'appList', apps: START, pinned: [] })
    for (const a of ['vscode', 'calc', 'studio', 'beamng', 'spot', 'claude', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(350)
  }
  // Nada passou do cartão nem do painel, sem texto cortado e a lista ainda tem espaço para rolar
  async function cuts(label) {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="game-left"]'); if (!card) return ['sem cartão'];
      const cr = card.getBoundingClientRect(); const n = document.querySelector('.notch').getBoundingClientRect(); const out = [];
      for (const e of card.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (e.closest('.notch-scroll')) { if (r.right > cr.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 28)) }
        else if (r.bottom > cr.bottom + 0.5 || r.right > cr.right + 0.5 || r.left < cr.left - 0.5) out.push('fora do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 28));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
      }
      if (cr.bottom > n.bottom - 4) out.push('cartão passa do fundo do notch: ' + Math.round(cr.bottom - n.bottom));
      const sc = card.querySelector('.notch-scroll'); if (sc && sc.clientHeight < 60) out.push('lista espremida: ' + Math.round(sc.clientHeight) + ' px');
      return [...new Set(out)].slice(0, 8);
    })()`)
    console.log('  cortes (' + label + '):', r.length ? '\n    ' + r.join('\n    ') : 'nenhum', ok(r.length === 0))
  }

  // Cada estado confere o que aparece e o que sai para o host; tudo no mesmo tamanho e tema
  const STATES = {
    // Nada escolhido: abas, sugestões Steam, FACEIT e CS2, botão Escolher, sem anti-cheat e sem o aviso do CS2
    async vazio(v, tag) {
      await openGame(v, tag.theme, cfg([]))
      console.log('  abas na primeira aba (Fechar ao jogar · 2 marcados + 1 em segundo plano = 3):', JSON.stringify(await tabs()), ok((await tabs()).join('|') === 'Fechar ao jogar· 3*|Abrir ao ligar· 0'))
      await clear(); await openTab()
      const w = await sent('appsWatch')
      console.log('  appsWatch ligado ao abrir a aba:', JSON.stringify(w.map((m) => m.on)), ok(w.length === 1 && w[0].on === true))
      console.log('  trocar de aba não salva nada:', ok((await sent('gameConfigSave')).length === 0))
      console.log('  abas com "Abrir ao ligar" marcada:', JSON.stringify(await tabs()), ok((await tabs()).join('|') === 'Fechar ao jogar· 3|Abrir ao ligar· 0*'))
      const t = await text()
      console.log('  texto de lista vazia:', ok(t.includes('Nenhum app para abrir')), '| sem linhas:', ok((await count('[data-part="game-open-row"]')) === 0))
      const s = await names('[data-part="game-open-suggest"]')
      console.log('  sugestões Steam, FACEIT e CS2 (com + na frente):', JSON.stringify(s), ok(s.join('|') === 'Steam|FACEIT|Counter-Strike 2'))
      console.log('  botão "Escolher outro app":', ok(await has('[data-part="game-open-pick"]')))
      console.log('  sem anti-cheat na tela:', ok(!/FACEIT AC|Anti-Cheat/.test(await evaluate('document.body.innerText'))))
      console.log('  aviso do pé (ordem, Turbo, já aberto, anti-cheat):', ok(t.includes('Abre na ordem, depois do Turbo') && t.includes('O que já estiver aberto fica como está') && t.includes('Anti-cheat não entra')), '| sem aviso do CS2:', ok(!t.includes('sem o anti-cheat da FACEIT')))
      await cuts(tag.name); await shotFull('modo-jogo-abrir-vazio-' + tag.name, v)
    },

    // Steam e FACEIT na lista: ordem, ícones, sobe/desce/tira e o que vai ao host
    async lista(v, tag) {
      await openGame(v, tag.theme, cfg([STEAM, FACEIT]))
      await openTab()
      console.log('  abas:', JSON.stringify(await tabs()), ok((await tabs()).join('|') === 'Fechar ao jogar· 3|Abrir ao ligar· 2*'))
      console.log('  linhas na ordem Steam, FACEIT:', JSON.stringify(await rowNames()), ok((await rowNames()).join('|') === [STEAM_ID, FACEIT_ID].join('|')))
      console.log('  ícones do Iniciar nas linhas:', ok((await count('[data-part="game-open-row"] img')) === 2))
      console.log('  só o CS2 sobra nas sugestões:', JSON.stringify(await names('[data-part="game-open-suggest"]')), ok((await names('[data-part="game-open-suggest"]')).join() === 'Counter-Strike 2'))
      const up = await evaluate(`[...document.querySelectorAll('[data-part="game-open-row"]')].map((r) => [r.querySelector('button[aria-label="Subir"]').disabled, r.querySelector('button[aria-label="Descer"]').disabled].join())`)
      console.log('  1ª linha sem Subir e última sem Descer:', JSON.stringify(up), ok(up.join('|') === 'true,false|false,true'))
      await cuts(tag.name); await shotFull('modo-jogo-abrir-lista-' + tag.name, v)
      await clear()
      await pressRow(STEAM_ID, 'Descer')
      let save = await lastSave()
      console.log('  descer a Steam manda a ordem nova e guarda o resto da config:', JSON.stringify(save && { openApps: save.openApps.length, first: save.openApps[0] === FACEIT_ID, rest: [save.closeApps, save.killApps, save.stopWsl, save.avellTurbo, save.anticheatPause] }),
        ok(save && save.openApps.join('|') === [FACEIT_ID, STEAM_ID].join('|') && save.closeApps.join() === 'Code,WhatsApp' && save.killApps.join() === 'Docker Desktop' && save.stopWsl === true && save.avellTurbo === true && save.anticheatPause === false))
      console.log('  a tela já mostra a ordem nova:', ok((await rowNames()).join('|') === [FACEIT_ID, STEAM_ID].join('|')))
      await pressRow(FACEIT_ID, 'Tirar da lista')
      save = await lastSave()
      console.log('  tirar a FACEIT:', JSON.stringify(save?.openApps), ok(save && save.openApps.join() === STEAM_ID), '| abas:', JSON.stringify(await tabs()), ok((await tabs())[1] === 'Abrir ao ligar· 1*'))
      console.log('  as sugestões voltam com a FACEIT:', JSON.stringify(await names('[data-part="game-open-suggest"]')), ok((await names('[data-part="game-open-suggest"]')).join() === 'FACEIT,Counter-Strike 2'))
    },

    // CS2 na lista: aviso discreto; clicar numa sugestão manda o AppID e todos os campos
    async cs2(v, tag) {
      await openGame(v, tag.theme, cfg([STEAM, CS2]))
      await openTab()
      const t = await text()
      console.log('  aviso do CS2 junto do aviso de sempre:', ok(t.includes('Abrir o CS2 por aqui joga sem o anti-cheat da FACEIT.') && t.includes('Anti-cheat não entra')))
      console.log('  sem o CS2 nas sugestões (já está):', JSON.stringify(await names('[data-part="game-open-suggest"]')), ok((await names('[data-part="game-open-suggest"]')).join() === 'FACEIT'))
      await cuts(tag.name); await shotFull('modo-jogo-abrir-cs2-' + tag.name, v)
      await pressRow(CS2_ID, 'Tirar da lista')
      console.log('  tirar o CS2 tira o aviso:', ok(!(await text()).includes('sem o anti-cheat da FACEIT')))
      await clear()
      await press('[data-part="game-open-suggest"]', 'FACEIT')
      const save = await lastSave()
      console.log('  clicar em "+ FACEIT" manda openApps com o AppID, ao fim da lista:', JSON.stringify(save?.openApps), ok(save && save.openApps.join('|') === [STEAM_ID, FACEIT_ID].join('|') && save.type === 'gameConfigSave'))
      console.log('  a mensagem leva só os campos conhecidos:', JSON.stringify(Object.keys(save ?? {}).sort()), ok(Object.keys(save ?? {}).sort().join() === 'anticheatPause,avellTurbo,closeApps,killApps,openApps,stopWsl,type'))
    },

    // Escolher outro app: lista do Iniciar sem busca e sem anti-cheat; Esc volta para a lista e depois para o Controle
    async escolher(v, tag) {
      await openGame(v, tag.theme, cfg([STEAM]))
      await openTab()
      await press('[data-part="game-open-pick"]')
      console.log('  a escolha abriu e a lista de linhas saiu:', ok((await has('[data-part="game-open-picker"]')) && !(await has('[data-part="game-open"]'))))
      const opts = await names('[data-part="game-open-option"]')
      console.log('  opções A-Z, sem a Steam (já está) e sem anti-cheat:', JSON.stringify(opts), ok(opts.join('|') === 'Calculadora|Counter-Strike 2|Discord|FACEIT|Notion|Obsidian|Opera GX|Spotify'))
      console.log('  sem "FACEIT AC" nem "Gamers Club Anti-Cheat":', ok(!opts.some((n) => /FACEIT AC|Anti-Cheat/.test(n))))
      console.log('  sem campo de busca:', ok((await count('[data-part="game-left"] input')) === 0))
      await cuts(tag.name); await shotFull('modo-jogo-abrir-escolher-' + tag.name, v)
      await clear(); await esc()
      console.log('  Esc fecha só a escolha (continua na config do Modo Jogo, com a lista):', ok(!(await has('[data-part="game-open-picker"]')) && (await has('[data-part="game-open"]')) && (await has('[data-part="game-left"]'))), '| nada salvo:', ok((await sent('gameConfigSave')).length === 0))
      await press('[data-part="game-open-pick"]')
      await clear()
      await press('[data-part="game-open-option"]', 'Discord')
      const save = await lastSave()
      console.log('  clicar no card inteiro de "Discord" adiciona e volta para a lista:', JSON.stringify(save?.openApps), ok(save && save.openApps.join('|') === [STEAM_ID, 'com.squirrel.Discord.Discord'].join('|') && (await has('[data-part="game-open"]')) && !(await has('[data-part="game-open-picker"]'))))
      await esc()
      console.log('  2º Esc volta da config do Modo Jogo para o Controle:', ok(!(await has('[data-part="game-left"]'))))
    },

    // App que sumiu do Iniciar: aparece com o aviso, não ganha ícone e dá para tirar
    async faltando(v, tag) {
      await openGame(v, tag.theme, cfg([STEAM, item('{ABCD}\\Sumiu\\sumiu.exe', 'App que sumiu', true)]))
      await openTab()
      const t = await text()
      console.log('  "não está no Iniciar" só na linha que sumiu:', ok((t.match(/não está no Iniciar/g) || []).length === 1), '| nome mantido:', ok(t.includes('App que sumiu')))
      console.log('  continua com os dois botões de ordem e o de tirar:', ok((await count('[data-part="game-open-row"] button')) === 6))
      await cuts(tag.name); await shotFull('modo-jogo-abrir-faltando-' + tag.name, v)
      await clear(); await pressRow('{ABCD}\\Sumiu\\sumiu.exe', 'Tirar da lista')
      console.log('  tirar o que sumiu:', JSON.stringify((await lastSave())?.openApps), ok((await lastSave())?.openApps?.join() === STEAM_ID))
    },

    // 6 apps: a escolha e as sugestões ficam desativadas com o aviso "Até 6 apps"
    async cheio(v, tag) {
      const six = [STEAM, FACEIT, item('com.squirrel.Discord.Discord', 'Discord'), item('Spotify', 'Spotify'), item('Notion', 'Notion'), item('Obsidian', 'Obsidian')]
      await openGame(v, tag.theme, cfg(six))
      await openTab()
      console.log('  seis linhas:', ok((await count('[data-part="game-open-row"]')) === 6), '| aviso "Até 6 apps":', ok((await text()).includes('Até 6 apps')))
      const dis = await evaluate(`document.querySelector('[data-part="game-open-pick"]').disabled`)
      console.log('  "Escolher outro app" desativado:', ok(dis === true))
      await clear(); await press('[data-part="game-open-pick"]')
      console.log('  clicar nele não abre a escolha:', ok(!(await has('[data-part="game-open-picker"]'))))
      console.log('  abas com 6:', JSON.stringify(await tabs()), ok((await tabs())[1] === 'Abrir ao ligar· 6*'))
      await cuts(tag.name); await shotFull('modo-jogo-abrir-cheio-' + tag.name, v)
      await pressRow('Notion', 'Tirar da lista')
      console.log('  tirar um reativa o botão:', ok((await evaluate(`document.querySelector('[data-part="game-open-pick"]').disabled`)) === false && !(await text()).includes('Até 6 apps')))
    },

    // Linux (e host sem a função): sem abas, o cartão de sempre
    async linux(v, tag) {
      await openGame(v, tag.theme, { ...GAMECFG, hasAvell: false })
      console.log('  sem abas:', ok((await count('[role="tab"]')) === 0), '| cabeçalho de sempre:', ok((await text()).startsWith('Fechar ao jogar') && /marcados?|nenhum/.test(await text())))
      console.log('  sem a lista, sem o aviso do pé:', ok(!(await has('[data-part="game-open"]')) && !(await has('[data-part="game-open-notes"]'))))
      await cuts(tag.name); await shotFull('modo-jogo-linux-' + tag.name, v)
      await clear(); await clickText('Visual Studio Code'); await sleep(200)
      const save = await lastSave()
      console.log('  salvar sem canOpenApps não leva openApps:', JSON.stringify(Object.keys(save ?? {}).sort()), ok(save && !('openApps' in save)))
      // host com os campos tortos: tudo vira vazio e a tela abre
      await host({ type: 'gameConfig', ...GAMECFG, canOpenApps: 'true', openApps: {}, openBlocked: {} }); await sleep(250)
      console.log('  canOpenApps em texto ou campos {}: continua sem abas:', ok((await count('[role="tab"]')) === 0))
    },

    // A aba de hoje, igual: mesmas linhas, mesmo comportamento, e o save agora leva openApps
    async fechar(v, tag) {
      await openGame(v, tag.theme, cfg([STEAM]))
      const rows = await count('[data-part="game-left"] [role="switch"]')
      console.log('  aba "Fechar ao jogar" primeiro, com as 6 linhas de hoje:', rows, ok(rows === 6 && (await tabs())[0].endsWith('*')))
      console.log('  nada do "Abrir ao ligar" na tela:', ok(!(await has('[data-part="game-open"]')) && !(await has('[data-part="game-open-notes"]'))))
      await cuts(tag.name); await shotFull('modo-jogo-fechar-' + tag.name, v)
      await clear(); await clickText('Discord'); await sleep(200)
      let save = await lastSave()
      console.log('  marcar o Discord:', JSON.stringify(save?.closeApps), ok(save && save.closeApps.join() === 'Code,WhatsApp,Discord'), '| leva openApps (Steam):', ok(save && save.openApps?.join() === STEAM_ID))
      await clickText('Avell em Turbo'); await sleep(200)
      save = await lastSave()
      console.log('  desligar o Turbo:', ok(save && save.avellTurbo === false && save.openApps?.join() === STEAM_ID && save.closeApps.includes('Discord')))
      // a lista de abrir sobrevive a uma resposta do host sem o campo (host antigo no meio do caminho)
      await clickText('Abrir ao ligar'); await sleep(200)
      console.log('  a aba "Abrir ao ligar" ainda tem a Steam depois dos saves:', ok((await rowNames()).join() === STEAM_ID))
    },
  }

  const runAll = async (only) => {
    try {
      for (const [size, theme] of COMBOS) {
        const tag = { name: theme + '-' + size.toLowerCase(), theme }
        console.log('== tamanho ' + size + ' (fundo ' + theme + ')')
        for (const [name, fn] of Object.entries(STATES)) {
          if (only && !only.includes(name)) continue
          console.log(' -- ' + name)
          await fn(VIEWS[size], tag)
        }
      }
    } finally { await resetView() }
  }

  return {
    // Todos os estados, em M e G, tema Padrão e Floresta, e fundo claro
    async 'modo-jogo-apps'() { await runAll() },
    // Um só tamanho e tema, para conferir rápido: modo-jogo-apps-rapido
    async 'modo-jogo-apps-rapido'() {
      try {
        const tag = { name: 'padrao-m', theme: 'padrao' }
        for (const [name, fn] of Object.entries(STATES)) { console.log(' -- ' + name); await fn(VIEWS.M, tag) }
      } finally { await resetView() }
    },
  }
}
