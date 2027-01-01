// Cenas de Acabamento › Organizar o notch › Ajustes enxutos (parte 1). PREVIEW_SLOT=66.
// Módulos vira aba de Geral (coluna de 9 páginas, a vaga é do Celular), o aviso das teclas de volume vai para Teclado ("Teclas de volume"),
// a bandeja junta num cartão no Dock ("Bandeja e comportamento"; ícones, status e data foram para Aparência › O que aparece). Só interface: nenhuma chave do config.json muda.
// Cenas: organizar-ajustes-geral (Geral e Módulos, coluna, salvamento, busca, card "Módulo desligado"), organizar-ajustes-teclado (combinações de capacidade e salvamento),
// organizar-ajustes-dock (cartões, linhas, aviso do Modo Notch, rodapés velhos fora). M e G, temas Padrão e Floresta.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, hoverOpen, sleep, load, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const PAGE = '[class*="grid-cols-[120px"] > div'

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { browserTabs: true, ...map } })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
  const B = (on, color, width = 1) => ({ on, color, width })
  const G = (on, color, strength) => ({ on, color, strength })
  const THEMES = {
    padrao: side('#191923', '#060609', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    floresta: side('#132219', '#050A07', true, B(true, 'mood'), G(true, 'mood', 'medium')),
  }
  const styleOf = (id) => (id === 'padrao' ? {} : { style: { dockSameAsNotch: true, notch: THEMES[id], dock: THEMES[id] } })
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
  const IDLE = [SESSIONS[1]]
  const DOCK_ALL = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: false, openFirst: true, tray: true, trayMenu: true, edge: 'bottom', browserTabs: true }
  const WIN_KEY = { enabled: false, search: true, notices: true, quick: true, tray: true, digits: true, tasks: true, altTab: false, pauseAnticheat: true }
  const layoutOf = (docked, themeId, over = {}) => ({
    ...SETTINGS, layout: docked ? 'dock' : 'notch', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false },
    keyOsd: true, winKey: WIN_KEY, ...styleOf(themeId), ...over, dock: { ...DOCK_ALL, ...(over.dock || {}) },
  })

  // Abre os Ajustes pelo menu do botão direito (notch ou dock) e vai para a página da coluna (ou fica em Geral)
  async function openAt(v, settings, capsMap = {}, page = null) {
    const docked = settings.layout === 'dock'
    await setView(v)
    await load({ settings, sessions: IDLE, placement: docked ? DOCK_PLACEMENT : NOTCH_PLACEMENT })
    await host(capsMsg(capsMap)); await sleep(200)
    await openAjustes(); await sleep(500)
    if (page) { await clickText(page, NAV); await sleep(300) }
  }
  const panelOf = (docked) => (docked ? '[data-part="card"]' : '.notch')
  const navOf = (docked) =>
    evaluate(`(() => {
      const b = [...document.querySelectorAll('${NAV}')];
      const p = document.querySelector('${panelOf(docked)}').getBoundingClientRect(); const last = b[b.length - 1].getBoundingClientRect();
      return { labels: b.map((e) => e.textContent.trim()), current: b.filter((e) => e.getAttribute('aria-current') === 'page').map((e) => e.textContent.trim()), sobra: Math.round(p.bottom - last.bottom) };
    })()`)
  const tabsOf = () =>
    evaluate(`(() => {
      const t = [...document.querySelectorAll('${PAGE} [aria-pressed]')].filter((b) => ['Geral', 'Módulos'].includes(b.textContent.trim()));
      return { tabs: t.map((b) => b.textContent.trim()), pressed: t.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()), h: t[0] ? Math.round(t[0].parentElement.getBoundingClientRect().height) : null };
    })()`)
  const rowsOf = (prefix) => evaluate(`[...document.querySelectorAll('${PAGE} [data-setting^="${prefix}"]')].map((e) => e.dataset.setting)`)
  const cardLabels = () => evaluate(`[...document.querySelectorAll('${PAGE} section.card')].map((s) => s.getAttribute('aria-label'))`)
  const pageText = () => evaluate(`document.querySelector('${PAGE}').innerText.replace(/\\s+/g, ' ').trim()`)
  const centerOf = (id) => evaluate(`(() => { const e = document.querySelector('[data-setting="${id}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  // Centro do botão da linha (DescribedOption põe o data-setting numa caixa que inclui a explicação; o clique vale só no botão)
  const buttonOf = (id) => evaluate(`(() => { const e = document.querySelector('[data-setting="${id}"]'); const b = e && (e.matches('button') ? e : e.querySelector('button')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sentOf = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const lastSave = async () => (await sentOf('notchConfigSave')).slice(-1)[0] ?? null

  // Nada passa do fundo nem das laterais do painel, nenhum cartão rola, nenhum texto cortado com reticências e nenhuma linha passa do cartão dela
  async function pageCheck(label, docked) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('${panelOf(docked)}'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of [...n.querySelectorAll('[class*="grid-cols-[120px"] *')]) {
        if (e.closest('.notch') !== n && !${docked}) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom - 14) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' (' + Math.round(r.bottom - nb.bottom) + 'px)');
        if (r.right > nb.right - 14 || r.left < nb.left + 14) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      for (const sec of n.querySelectorAll('[class*="grid-cols-[120px"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('cartão rola: ' + (sec.getAttribute('aria-label') || '') + ' ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          if (e.closest('.notch-scroll')) continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 2) out.push('passa do cartão (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        }
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    await sleep(900)
    const loops = await evaluate(`document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && !(a.effect.target && a.effect.target.closest('.notch-glow'))).length`)
    console.log(`  ${label}:`, r.length ? 'CORTE ' + r.join(' | ') : 'ok', '| animação em loop:', ok(loops === 0))
  }

  async function searchFor(text) {
    const input = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
    await click(input[0], input[1]); await sleep(150)
    await call('Input.insertText', { text }); await sleep(300)
    return evaluate(`[...document.querySelectorAll('${PAGE} section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim())`)
  }
  const pressEnter = async () => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await sleep(900)
  }
  const spyAnimate = () => evaluate(`(() => { const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)

  const COMBOS = [['M', 'padrao'], ['G', 'padrao'], ['M', 'floresta'], ['G', 'floresta']]

  return {
    // Geral (sem o aviso das teclas) e Geral › Módulos (13 em duas colunas); a coluna fica com 9 páginas e a vaga do Celular; a busca e o card "Módulo desligado" levam à aba certa
    async 'organizar-ajustes-geral'() {
      try {
        for (const [sizeName, themeId] of COMBOS) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Geral e Módulos, tamanho ' + sizeName + ', tema ' + themeId)
          const settings = layoutOf(false, themeId)
          await openAt(v, settings)
          const nav = await navOf(false)
          console.log('  coluna:', nav.labels.join(' | '), ok(nav.labels.length === 8 && !nav.labels.includes('Atalhos') && !nav.labels.includes('Módulos') && !nav.labels.includes('Uso da IA') && nav.current.join() === 'Geral'), '| sobra', nav.sobra, 'px (a vaga do Celular cabe se ≥ 29)', ok(nav.sobra >= 29))
          let tabs = await tabsOf(); const rows = await rowsOf('general.')
          console.log('  abas:', JSON.stringify(tabs), ok(same(tabs.tabs, ['Geral', 'Módulos']) && same(tabs.pressed, ['Geral']) && tabs.h === 26))
          console.log('  linhas de Geral:', rows.join(' '), ok(same(rows, ['general.size', 'general.openPanel', 'general.packs', 'general.focus', 'general.meetings', 'general.windowsFocus'])), '| sem o aviso das teclas:', ok(!(await centerOf('general.keyOsd')) && !(await centerOf('keys.volume'))))
          await shotFull('organizar-geral-' + tag + '-1', v); await pageCheck('Geral (' + tag + ')', false)

          // aba Módulos: 13 linhas em duas colunas (6 + 7, as abas ocupam a primeira vaga da esquerda), coluna acesa continua Geral
          await clickText('Módulos'); await sleep(300)
          tabs = await tabsOf(); const nav2 = await navOf(false)
          const mods = await rowsOf('modules.')
          const cols = await evaluate(`(() => { const xs = {}; for (const e of document.querySelectorAll('${PAGE} [data-setting^="modules."]')) { const x = Math.round(e.getBoundingClientRect().x); xs[x] = (xs[x] || 0) + 1 } return Object.values(xs) })()`)
          console.log('  Módulos: aba', JSON.stringify(tabs.pressed), 'coluna acesa', nav2.current.join(), ok(same(tabs.pressed, ['Módulos']) && nav2.current.join() === 'Geral'), '| 13 linhas', ok(mods.length === 13), '| duas colunas', JSON.stringify(cols), ok(cols.length === 2 && cols[0] === 6 && cols[1] === 7))
          await shotFull('organizar-geral-' + tag + '-2-modulos', v); await pageCheck('Geral › Módulos (' + tag + ')', false)

          // clicar numa linha salva só o módulo dela (mesmo conjunto de chaves)
          if (themeId === 'padrao') {
            await evaluate('window.__sent.length = 0')
            await click(...(await centerOf('modules.docker'))); await sleep(300)
            const save = await lastSave()
            const gotKeys = save ? Object.keys(save).filter((k) => k !== 'type').sort() : []
            console.log('  clicar em Docker salva modules.docker:', JSON.stringify(save?.modules?.docker), ok(save && save.modules.docker === false && Object.keys(save.modules).every((k) => k === 'docker' || save.modules[k] === (settings.modules?.[k] ?? true))), '| chaves salvas', ok(gotKeys.includes('modules') && gotKeys.includes('keyOsd') && gotKeys.includes('winKey')))
            // clicar na aba Geral volta; clicar em "Geral" na coluna estando em Módulos remonta na aba Geral
            await clickText('Geral', '[class*="grid-cols-[120px"] > div section.card [aria-pressed]'); await sleep(250)
            console.log('  aba Geral volta:', JSON.stringify((await tabsOf()).pressed), ok(same((await tabsOf()).pressed, ['Geral'])))
            await clickText('Módulos'); await sleep(250)
            await clickText('Geral', NAV); await sleep(300)
            console.log('  coluna Geral com a aba Módulos aberta:', JSON.stringify((await tabsOf()).pressed), ok(same((await tabsOf()).pressed, ['Geral'])))

            // a busca: "docker" abre Geral › Módulos e acende a linha; "volume" abre Teclado e acende "Teclas de volume"
            await spyAnimate()
            let r = await searchFor('docker')
            await pressEnter()
            let n = await navOf(false); let t = await tabsOf(); let anims = await evaluate('window.__anims')
            console.log('  busca "docker":', JSON.stringify(r.slice(0, 2)), '→ coluna', n.current.join(), 'aba', t.pressed.join(), 'acendeu', JSON.stringify(anims), ok(n.current.join() === 'Geral' && same(t.pressed, ['Módulos']) && same(anims, ['modules.docker'])))
            await openAt(v, settings)
            await spyAnimate()
            r = await searchFor('volume')
            console.log('  busca "volume":', JSON.stringify(r.slice(0, 2)), ok(r[0] && r[0].startsWith('Teclas de volume')))
            await pressEnter()
            n = await navOf(false); anims = await evaluate('window.__anims')
            console.log('  Enter:', 'coluna', n.current.join(), 'acendeu', JSON.stringify(anims), ok(n.current.join() === 'Teclado' && same(anims, ['keys.volume'])))
            await shotFull('organizar-geral-' + tag + '-3-busca-volume', v)
          }
        }

        // Módulo desligado: o card do Agora leva a Geral › Módulos (a coluna acende Geral, a aba é Módulos)
        await setView(VIEWS.M)
        const modules = { claude: false, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: false, usage: false, queue: false, chat: true, work: true, printer: true }
        await load({ settings: layoutOf(false, 'padrao', { modules }), sessions: [], queue: [], placement: NOTCH_PLACEMENT })
        await host(capsMsg()); await host({ type: 'claude', sessions: [], requests: [], limit: null }); await sleep(300)
        await hoverOpen()
        await clickText('Módulo Claude Code'); await sleep(500)
        const n = await navOf(false); const t = await tabsOf()
        console.log('  card "Módulo desligado": coluna', n.current.join(), 'aba', t.pressed.join(), ok(n.current.join() === 'Geral' && same(t.pressed, ['Módulos'])))
        await shotFull('organizar-geral-card-modulo-desligado', VIEWS.M)
      } finally { await resetView() }
    },

    // Teclado: a página aparece com a tecla Win OU com o aviso de volume; "Teclas de volume" salva só keyOsd; as linhas da Win somem sem winKey
    async 'organizar-ajustes-teclado'() {
      try {
        for (const [sizeName, themeId] of COMBOS) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Teclado, tamanho ' + sizeName + ', tema ' + themeId)
          const settings = layoutOf(false, themeId)
          await openAt(v, settings, {}, 'Teclado')
          const cards = await cardLabels(); const rows = await rowsOf('keys.')
          console.log('  cartões:', JSON.stringify(cards), ok(same(cards, ['Tecla Win', 'Teclas do notch'])), '| linhas:', rows.join(' '), ok(same(rows, ['keys.state', 'keys.enabled', 'keys.tasks', 'keys.altTab', 'keys.digits', 'keys.anticheat', 'keys.search', 'keys.notices', 'keys.quick', 'keys.tray', 'keys.volume', 'keys.mic'])))
          const text = await pageText()
          console.log('  rodapé novo:', ok(text.includes('Win+L, Win+D, Win+E e os outros seguem do Windows. Ctrl+Esc: Iniciar do Windows.')), '| volume sem aviso do Windows em Geral', ok(/Teclas de volume/.test(text)))
          await shotFull('organizar-teclado-' + tag + '-1', v); await pageCheck('Teclado (' + tag + ')', false)
          if (themeId === 'padrao') {
            // "Teclas de volume" salva keyOsd, sem mexer na winKey
            await evaluate('window.__sent.length = 0')
            await click(...(await buttonOf('keys.volume'))); await sleep(300)
            let save = await lastSave()
            console.log('  clicar em Teclas de volume:', 'keyOsd =', JSON.stringify(save?.keyOsd), ok(save && save.keyOsd === false && same(save.winKey, settings.winKey)))
            // o clique de cima já deixou keyOsd desligado: o salvamento da linha da Win não pode religar nem mexer nele
            const keyOsdBefore = save?.keyOsd
            await evaluate('window.__sent.length = 0')
            await click(...(await centerOf('keys.anticheat'))); await sleep(300)
            save = await lastSave()
            console.log('  clicar em Pausar com anti-cheat:', 'pauseAnticheat =', JSON.stringify(save?.winKey?.pauseAnticheat), 'keyOsd =', JSON.stringify(save?.keyOsd), ok(save && save.winKey.pauseAnticheat === false && save.keyOsd === keyOsdBefore))
          }
        }
        // Só o aviso de volume (sem a captura da Win): a página existe, só com "Teclas de volume"
        const v = VIEWS.M
        await openAt(v, layoutOf(false, 'padrao'), { winKey: false }, 'Teclado')
        let cards = await cardLabels(); let rows = await rowsOf('keys.'); let nav = await navOf(false)
        console.log('  só keyOsd:', 'coluna', nav.labels.length, 'páginas', ok(nav.labels.includes('Teclado')), '| cartões', JSON.stringify(cards), '| linhas', rows.join(' '), ok(same(rows, ['keys.volume', 'keys.mic']) && same(cards, ['Teclas do notch'])))
        await shotFull('organizar-teclado-so-volume', v); await pageCheck('Teclado só com o aviso de volume', false)
        // Só a Win (sem o aviso de volume): sem a linha de volume
        await openAt(v, layoutOf(false, 'padrao'), { keyOsd: false }, 'Teclado')
        rows = await rowsOf('keys.')
        console.log('  só winKey:', rows.join(' '), ok(rows.length === 11 && !rows.includes('keys.volume') && rows.includes('keys.mic')))
        await shotFull('organizar-teclado-so-win', v); await pageCheck('Teclado só com a tecla Win', false)
        // Sem as duas capacidades: a página some (como no Linux)
        await openAt(v, layoutOf(false, 'padrao'), { winKey: false, keyOsd: false, micKey: false })
        nav = await navOf(false)
        console.log('  sem as duas:', nav.labels.join(' | '), ok(nav.labels.length === 7 && !nav.labels.includes('Teclado')))
        await shotFull('organizar-teclado-nenhuma', v)
        // sem Apps/bandeja: as linhas Win+S e Win+B somem, o rodapé muda e o volume fica
        await openAt(v, layoutOf(false, 'padrao', { modules: { claude: true, claudeDesktop: true, media: true, agenda: true, apps: false, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true, printer: true } }), {}, 'Teclado')
        rows = await rowsOf('keys.'); const text = await pageText()
        console.log('  módulo Apps desligado:', rows.join(' '), ok(!rows.includes('keys.search') && !rows.includes('keys.tray') && rows.includes('keys.volume')), '| rodapé', ok(/Módulo Apps desligado/.test(text)))
        await shotFull('organizar-teclado-sem-apps', v); await pageCheck('Teclado sem o módulo Apps', false)
      } finally { await resetView() }
    },

    // Dock: cartões "Apps na barra" e "Bandeja e comportamento" ("Menu da bandeja", "Esconder sozinho" e "Ícones que crescem"), aviso do Só notch (e o menu vale nos dois), sem os rodapés velhos
    async 'organizar-ajustes-dock'() {
      try {
        for (const [sizeName, themeId] of COMBOS) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          for (const docked of [true, false]) {
            const mode = docked ? 'Dock' : 'Notch'
            console.log('== Dock no modo ' + mode + ', tamanho ' + sizeName + ', tema ' + themeId)
            const settings = layoutOf(docked, themeId)
            await openAt(v, settings, {}, 'Dock')
            const cards = await cardLabels(); const rows = await rowsOf('dock.'); const text = await pageText()
            console.log('  cartões:', JSON.stringify(cards), ok(same(cards, ['Apps na barra', 'Bandeja e comportamento'])), '| linhas:', rows.join(' '), ok(same(rows, ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.notifications', 'dock.trayMenu', 'dock.autoHide', 'dock.magnify'])))
            const where = await evaluate(`(() => { const menu = document.querySelector('[data-setting="dock.trayMenu"]'); const sec = (e) => e.closest('section').getAttribute('aria-label'); return [!!document.querySelector('[data-setting="dock.tray"]'), sec(menu)] })()`)
            console.log('  Ícones da bandeja saíram da página (estão em O que aparece) e o Menu da bandeja fica no cartão novo:', JSON.stringify(where), ok(where[0] === false && where[1] === 'Bandeja e comportamento'))
            const menuText = await evaluate(`document.querySelector('[data-setting="dock.trayMenu"]').innerText.replace(/\\s+/g, ' ').trim()`)
            console.log('  Menu da bandeja:', JSON.stringify(menuText), ok(menuText === 'Menu da bandeja Botão direito: menu do app e Fechar. Vale em Apps › Bandeja'))
            const notice = await evaluate(`document.querySelector('[data-dock-notice]')?.textContent.trim() ?? null`)
            console.log('  aviso:', JSON.stringify(notice), docked ? ok(notice === null) : ok(notice === 'Valem com o dock na tela (agora: Só notch). O menu da bandeja vale nos dois.'))
            console.log('  rodapés velhos fora:', ok(!/Arraste um fixado/.test(text) && !/Win\+1…9: em Teclado/.test(text)), '| detalhes novos:', ok(text.includes('Desligado: a ordem do arraste')))
            await shotFull('organizar-dock-' + mode.toLowerCase() + '-' + tag + '-1', v); await pageCheck('Dock no ' + mode + ' (' + tag + ')', docked)
            if (themeId === 'padrao') {
              // "Menu da bandeja" desligado salva dock.trayMenu = false e só ele
              await evaluate('window.__sent.length = 0')
              await click(...(await centerOf('dock.trayMenu'))); await sleep(300)
              const save = await lastSave()
              console.log('  clicar em Menu da bandeja: trayMenu =', JSON.stringify(save?.dock?.trayMenu), ok(save && save.dock.trayMenu === false && save.dock.tray === true && save.dock.status === true))
              // com o selo ligado, a linha "Notificações por app" fica logo abaixo do selo, no cartão da esquerda
              await openAt(v, layoutOf(docked, themeId, { dock: { notifications: true } }), {}, 'Dock')
              const r2 = await rowsOf('dock.'); const where2 = await evaluate(`document.querySelector('[data-setting="dock.notifApps"]')?.closest('section')?.getAttribute('aria-label') ?? null`)
              console.log('  selo ligado:', r2.join(' '), ok(same(r2, ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.notifications', 'dock.notifApps', 'dock.trayMenu', 'dock.autoHide', 'dock.magnify']) && where2 === 'Apps na barra'))
              await shotFull('organizar-dock-' + mode.toLowerCase() + '-' + tag + '-2-selo', v); await pageCheck('Dock no ' + mode + ' com o selo ligado (' + tag + ')', docked)
              // sem a capacidade trayMenu o menu não "ligou neste Windows": a explicação troca
              await openAt(v, layoutOf(docked, themeId), { trayMenu: false }, 'Dock')
              const menu2 = await evaluate(`document.querySelector('[data-setting="dock.trayMenu"]').innerText.replace(/\\s+/g, ' ').trim()`)
              console.log('  sem a capacidade trayMenu:', JSON.stringify(menu2), ok(menu2 === 'Menu da bandeja Não ligou neste Windows'))
              await shotFull('organizar-dock-' + mode.toLowerCase() + '-' + tag + '-3-sem-menu', v); await pageCheck('Dock no ' + mode + ' sem o menu da bandeja (' + tag + ')', docked)
            }
          }
        }
        // sem a capacidade tray (ex.: Linux): a linha do menu da bandeja some e sobram as de comportamento
        const v = VIEWS.M
        await openAt(v, layoutOf(true, 'padrao'), { tray: false }, 'Dock')
        const rows = await rowsOf('dock.')
        console.log('  sem tray:', rows.join(' '), ok(same(rows, ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.notifications', 'dock.autoHide', 'dock.magnify'])))
        await shotFull('organizar-dock-sem-tray', v); await pageCheck('Dock sem a bandeja', true)
        // busca: "menu da bandeja" cai na linha nova
        await openAt(v, layoutOf(true, 'padrao'))
        await spyAnimate()
        const res = await searchFor('menu da bandeja')
        await pressEnter()
        const n = await navOf(true); const anims = await evaluate('window.__anims')
        console.log('  busca "menu da bandeja":', JSON.stringify(res.slice(0, 2)), '→ coluna', n.current.join(), 'acendeu', JSON.stringify(anims), ok(n.current.join() === 'Dock' && same(anims, ['dock.trayMenu'])))
      } finally { await resetView() }
    },
  }
}
