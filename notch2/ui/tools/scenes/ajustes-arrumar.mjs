// Cenas da arrumação dos Ajustes (AR1, AR2 e AR3): Uso da IA vira aba de Claude, o chip de uso fica só em O que aparece (aba de Aparência), a busca não leva a linha ausente,
// o dock ganha a página Dock e Modo (hoje Aparência › Modo) fica enxuto (ajustes-dock, ajustes-dock-notch, ajustes-dock-linux, ajustes-modo-enxuto).
// Organizar o notch, parte 1: Módulos vira aba de Geral (coluna de 9 páginas, a vaga é do Celular) e a página Dock ganha os cartões "Apps na barra" e "Bandeja, status e hora".
// AR3: a linha "Notificações por app ›" abre a folha com caminho e Voltar (ajustes-dock, dock-notif-mapa) e a folha também abre no Modo Notch (ajustes-dock-folha-notch).
// Conferem a coluna (10 páginas com Dock, sobra ≥ 8 px), as abas, o atalho "Chip de uso na faixa ›", o chip do cabeçalho e a busca por capacidade e por
// linha fora da tela. Em M e G, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import { createRequire } from 'node:module'
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, hoverOpen, sleep, load, iso, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { browserTabs: true, ...map } })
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

  // Abre os Ajustes pela engrenagem do painel
  async function openSettingsView(v, settings, capsMap = {}) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(capsMsg(capsMap)); await sleep(200)
    await host({ type: 'usage', sources: USAGE })
    await host(HEALTH)
    await openAjustes(); await sleep(500)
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

  // ---- AR2: página Dock e Modo enxuto ----
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  // Temas como a interface os conhece (lib/style.ts › STYLE_PRESETS)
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
  const styleOf = (id) => (id === 'padrao' ? {} : { style: { dockSameAsNotch: true, notch: THEMES[id], dock: THEMES[id] } })
  // As 14 chaves do dock que a interface guarda, todas explícitas (o que a página mexe não pode mudar as outras)
  const DOCK_ALL = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: false, openFirst: true, tray: true, trayMenu: true, edge: 'bottom', autoHide: false, magnify: false, browserTabs: true }
  const SETTINGS_KEYS = ['api', 'askKeys', 'autoQueue', 'buttonApps', 'closed', 'control', 'desktopClick', 'dock', 'focusBreak', 'focusMinutes', 'hideTaskbar', 'keyOsd', 'layout', 'look', 'meetingAlerts', 'mic', 'modules', 'neko', 'openPanel', 'packs', 'phone', 'quiet', 'screenshotCard', 'shortcuts', 'size', 'sound', 'style', 'surfaceItems', 'thin', 'usageAccounts', 'usageAlerts', 'usageAutoRefresh', 'variant', 'wheelVolume', 'winKey']
  const dockLayout = (over = {}, themeId = 'padrao') => ({
    ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, ...styleOf(themeId), ...over, dock: { ...DOCK_ALL, ...(over.dock || {}) },
  })
  const notchLayout = (over = {}, themeId = 'padrao') => dockLayout({ ...over, layout: 'notch', variant: { notch: 'strip', dock: 'full' } }, themeId)
  const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  // Abre os Ajustes (menu do botão direito do notch ou do dock) e vai para a página da coluna
  async function openAt(v, settings, capsMap = {}, page = 'Dock') {
    const docked = settings.layout === 'dock'
    await setView(v)
    await load({ settings, sessions: IDLE, placement: docked ? DOCK_PLACEMENT : NOTCH_PLACEMENT })
    await host(capsMsg(capsMap)); await sleep(200)
    await openAjustes(); await sleep(500)
    if (page) { await clickText(page, NAV_BTN); await sleep(300) }
    // Aparência abre em "O que aparece"; as cenas do Modo precisam da aba Modo
    if (page === 'Aparência') { await clickText('Modo', '[data-settings-tab]'); await sleep(300) }
  }
  // A coluna: rótulos, página acesa e sobra embaixo (o painel é o .notch no Notch e o cartão no Dock)
  const navOf = (docked) =>
    evaluate(`(() => {
      const b = [...document.querySelectorAll('${NAV_BTN}')];
      const p = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}').getBoundingClientRect(); const last = b[b.length - 1].getBoundingClientRect();
      return { labels: b.map((e) => e.textContent.trim()), current: b.filter((e) => e.getAttribute('aria-current') === 'page').map((e) => e.textContent.trim()), sobra: Math.round(p.bottom - last.bottom) };
    })()`)
  // Mesma conferência do pageCheck, no painel certo (no Dock, o cartão)
  async function pageCheckIn(label, docked) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}'); const nb = n.getBoundingClientRect(); const out = [];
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
    await sleep(1000)
    const loops = await evaluate(`document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && !(a.effect.target && a.effect.target.closest('.notch-glow'))).map((a) => (a.effect.target && (a.effect.target.className.toString().slice(0, 50) || a.effect.target.tagName)) + ' ' + (a.animationName || a.constructor.name))`)
    // folga entre o último texto do cartão e a borda dele (o plano pede ~40 px no cartão mais cheio)
    const slack = await evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] section.card')].map((s) => { const sb = s.getBoundingClientRect(); const last = [...s.querySelectorAll('button, p')].reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0); return (s.getAttribute('aria-label') || s.textContent.trim().slice(0, 12)) + ':' + Math.round(sb.bottom - last) })`)
    console.log(`  ${label}:`, r.length ? 'CORTE ' + r.join(' | ') : 'ok', '| animação em loop:', ok(loops.length === 0), loops.length ? JSON.stringify(loops) : '', '| folga nos cartões', JSON.stringify(slack))
  }
  const centerOf = (id) => evaluate(`(() => { const e = document.querySelector('[data-setting="${id}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sentOf = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const dockRows = () => evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] > div [data-setting^="dock."]')].map((e) => e.dataset.setting)`)
  const modeRows = () => evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] > div [data-setting^="mode."]')].map((e) => e.dataset.setting)`)
  const cardLabels = () => evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] section.card')].map((s) => s.getAttribute('aria-label'))`)
  const pageText = () => evaluate(`document.querySelector('[class*="grid-cols-[120px"] > div').innerText.replace(/\\s+/g, ' ').trim()`)

  // Cada linha da página manda notchConfigSave só com o campo dela mudado em `dock`; as outras chaves e o conjunto de chaves ficam iguais
  async function checkToggles(settings, ids) {
    const bad = []
    let ref = null
    for (const id of ids) {
      const key = id.slice('dock.'.length)
      await host({ type: 'notchConfig', ...settings }); await sleep(250)
      await evaluate('window.__sent.length = 0')
      const c = await centerOf(id)
      if (!c) { bad.push(id + ': linha não achada'); continue }
      await click(c[0], c[1]); await sleep(250)
      const saves = await sentOf('notchConfigSave')
      const save = saves[0]
      if (saves.length !== 1) { bad.push(id + ': ' + saves.length + ' saves'); continue }
      if (!same(sortKeys(save.dock), sortKeys({ ...settings.dock, [key]: !settings.dock[key] }))) bad.push(id + ': dock ' + JSON.stringify(save.dock))
      if (!same(Object.keys(save).filter((k) => k !== 'type').sort(), SETTINGS_KEYS)) bad.push(id + ': chaves ' + Object.keys(save).sort().join())
      const rest = JSON.stringify({ ...save, dock: null })
      if (ref && rest !== ref) bad.push(id + ': outra parte mudou')
      ref = ref ?? rest
      if (save.layout !== settings.layout) bad.push(id + ': layout mudou')
    }
    console.log('  chaves da página (cada uma salva só o campo dela, mesmo conjunto de chaves):', bad.length ? 'ERRADO ' + bad.join(' | ') : 'ok', '(' + ids.length + ' linhas)')
  }
  // As linhas da página Dock na ordem da tela: cartão "Apps na barra" (Windows, com as capacidades) e cartão "Bandeja e comportamento"
  const DOCK_ROWS_ORDER = ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.notifications', 'dock.trayMenu', 'dock.autoHide', 'dock.magnify']
  const DOCK_ROWS_ORDER_ON = ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.notifications', 'dock.notifApps', 'dock.trayMenu', 'dock.autoHide', 'dock.magnify']
  const DOCK_IDS = ['dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.browserTabs', 'dock.trayMenu', 'dock.notifications', 'dock.autoHide', 'dock.magnify']
  const NOTIF_LIST = {
    type: 'dockNotifList', available: true, full: false,
    apps: [
      { id: 'Zap.Desktop', name: 'WhatsApp', count: 3, state: 'unmatched', target: null },
      { id: 'Discord.App', name: 'Discord', count: 2, state: 'unmatched', target: null },
      { id: 'Spotify.desktop.client', name: 'Spotify', count: 1, state: 'unmatched', target: null },
    ],
    targets: [{ key: 'aumid:claude', name: 'Claude', icon: 'app:claude' }],
  }

  async function claudeUso(sizeName, themed) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase()
    console.log('== tamanho ' + sizeName + (themed ? ' (tema Floresta)' : ' (tema Padrão)'))
    await openSettingsView(v, settingsFor(themed))

    // Coluna com 8 páginas, sem "Uso da IA", "Módulos", "Faixa" e "Estilo" (abas de Claude, de Geral e de Aparência)
    let nav = await navState()
    console.log('  coluna:', nav.labels.join(' | '), ok(nav.labels.length === 8 && nav.labels[3] === 'Dock' && nav.labels[1] === 'Aparência' && !nav.labels.includes('Atalhos') && !nav.labels.includes('Uso da IA') && !nav.labels.includes('Módulos') && !nav.labels.includes('Faixa') && !nav.labels.includes('Estilo')), '| sobra', nav.sobra, 'px', ok(nav.sobra >= 30))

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

    // "Chip de uso na faixa ›" leva a Aparência › O que aparece e acende closed.usage (uma vez, sem loop)
    await evaluate('window.__sent.length = 0')
    await evaluate(`(() => { const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)
    await clickText('Chip de uso na faixa'); await sleep(700)
    nav = await navState()
    const anims = await evaluate('window.__anims')
    console.log('  atalho do chip: página', nav.current.join(), '| acendeu', JSON.stringify(anims), ok(nav.current.join() === 'Aparência' && anims.includes('closed.usage')))
    const row = await evaluate(`!!document.querySelector('[data-setting="closed.usage"]') && document.querySelector('[data-settings-tab="items"]')?.getAttribute('aria-pressed') === 'true'`)
    console.log('  linha closed.usage em O que aparece:', ok(row), '| nada salvo ao navegar:', ok((await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').length`)) === 0))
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
      const DOCK_ROWS = { miniaturas: 'Miniaturas das janelas', selo: 'Notificações do Windows', bandeja: 'Ícones da bandeja' }
      try {
        // Com tudo disponível as linhas aparecem
        await openSettingsView(v, settingsFor(false, { layout: 'dock', variant: { notch: 'strip', dock: 'full' } }))
        for (const [q, label] of Object.entries(DOCK_ROWS)) {
          const r = await typeQuery(q)
          console.log(`  "${q}" com tudo disponível:`, ok(r.some((t) => t.startsWith(label))))
          await clear()
        }
        // Sem as capacidades: as linhas não são resultado (a de Win+B some junto com "tray")
        await openSettingsView(v, settingsFor(false, { layout: 'dock', variant: { notch: 'strip', dock: 'full' } }), { dockThumbs: false, dockBadges: false, tray: false })
        for (const [q, label] of Object.entries(DOCK_ROWS)) {
          const r = await typeQuery(q)
          console.log(`  "${q}" sem a capacidade:`, JSON.stringify(r), ok(!r.some((t) => t.startsWith(label)) && !r.some((t) => t.startsWith('Win+B'))))
          if (q === 'bandeja') await shotFull('ajustes-busca-caps-sem-bandeja', v)
          await clear()
        }
        // Modo Notch: "no topo" abre Aparência › Modo e acende os quadros (a linha do topo não está na tela)
        await openSettingsView(v, settingsFor(false))
        await evaluate(`(() => { const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)
        const r = await typeQuery('no topo')
        console.log('  "no topo" no Modo Notch:', JSON.stringify(r.slice(0, 3)), ok(r.some((t) => t.startsWith('Dock: embaixo ou no topo'))))
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        await sleep(900)
        const nav = await navState(); const anims = await evaluate('window.__anims')
        console.log('  Enter: página', nav.current.join(), '| acendeu', JSON.stringify(anims), ok(nav.current.join() === 'Aparência' && anims.length === 1 && anims[0] === 'mode.layout'))
        await shotFull('ajustes-busca-caps-no-topo-notch', v)
      } finally { await resetView() }
    },

    // Página Dock com o layout Dock: coluna de 10 páginas, dois cartões com explicação à vista, cada chave salva só o campo dela.
    // M nos 7 temas, G em Padrão e Floresta. Com o selo ligado e a lista do host, o chip "3 sem ícone" fica na linha do rótulo
    async 'ajustes-dock'() {
      try {
        const combos = [...Object.keys(THEMES).map((t) => ['M', t]), ['G', 'padrao'], ['G', 'floresta']]
        for (const [sizeName, themeId] of combos) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Dock, tamanho ' + sizeName + ', tema ' + themeId)
          const settings = dockLayout({}, themeId)
          await openAt(v, settings)
          const nav = await navOf(true)
          const rows = await dockRows(); const cards = await cardLabels()
          console.log('  coluna:', nav.labels.join(' | '), ok(nav.labels.length === 8 && nav.labels[3] === 'Dock' && nav.labels[1] === 'Aparência' && nav.current.join() === 'Dock'), '| sobra', nav.sobra, 'px', ok(nav.sobra >= 30))
          console.log('  cartões:', JSON.stringify(cards), ok(same(cards, ['Apps na barra', 'Bandeja e comportamento'])), '| linhas:', rows.join(' '), ok(same(rows, DOCK_ROWS_ORDER)))
          const notice = await evaluate(`!!document.querySelector('[data-dock-notice]')`)
          console.log('  sem aviso no layout Dock:', ok(!notice))
          await shotFull('ajustes-dock-' + tag + '-1', v); await pageCheckIn('Dock (' + tag + ')', true)
          // cada linha mostra a explicação (não compacta): o detalhe está na tela
          const detail = await evaluate(`[...document.querySelectorAll('[data-setting^="dock."]')].map((e) => (e.dataset.setting === 'dock.browserTabs' ? e.querySelectorAll('span.block').length === 1 && e.title === 'Opera GX: na prévia, só na tela' : e.querySelectorAll('span.block').length === 2 && !e.title))`)
          console.log('  explicação à vista nas 8 linhas (a das abas do navegador no tooltip: linha compacta, o cartão não tem folga):', ok(detail.length === 8 && detail.every(Boolean)))
          if (themeId === 'padrao' || themeId === 'floresta') {
            await checkToggles(settings, DOCK_IDS)
            // selo ligado + lista do host: a linha "Notificações por app ›" fica logo abaixo do selo, com a pílula âmbar antes da seta
            const on = dockLayout({ dock: { notifications: true } }, themeId)
            await openAt(v, on)
            const rowsOn = await dockRows()
            console.log('  linhas com o selo ligado:', rowsOn.join(' '), ok(same(rowsOn, DOCK_ROWS_ORDER_ON)))
            await host(NOTIF_LIST); await sleep(300)
            const pill = await evaluate(`(() => { const row = document.querySelector('[data-setting="dock.notifApps"]'); const c = row && row.querySelector('[data-notif-chip]'); if (!c) return null; const cr = c.getBoundingClientRect(); const rr = row.getBoundingClientRect(); const sel = document.querySelector('[data-setting="dock.notifications"]').getBoundingClientRect(); const det = row.querySelectorAll('span.block')[1]; const dr = (() => { const g = document.createRange(); g.selectNodeContents(det); return g.getBoundingClientRect() })(); const chev = row.lastElementChild.getBoundingClientRect(); const cs = getComputedStyle(c); return { text: c.textContent.trim(), h: Math.round(cr.height), amber: c.className.includes('amber'), apartaDoTexto: Math.round(cr.left - dr.right), apartaDaSeta: Math.round(chev.left - cr.right), abaixoDoSelo: Math.round(rr.top - sel.bottom), detalheCortado: det.scrollWidth > det.clientWidth + 1 } })()`)
            console.log('  pílula:', JSON.stringify(pill), ok(pill && pill.text === '3 sem ícone' && pill.amber && pill.h <= 18 && pill.apartaDoTexto >= 4 && pill.apartaDaSeta >= 4 && pill.abaixoDoSelo >= -1 && pill.abaixoDoSelo <= 6 && !pill.detalheCortado))
            await shotFull('ajustes-dock-' + tag + '-2-linha', v); await pageCheckIn('Dock com a linha Notificações por app (' + tag + ')', true)
            // a folha abre pela linha e fecha com Esc, sem sair dos Ajustes
            await click(...(await centerOf('dock.notifApps'))); await sleep(400)
            const trail = await evaluate(`document.querySelector('[data-panel-sheet] p')?.textContent ?? null`)
            await shotFull('ajustes-dock-' + tag + '-3-folha', v)
            await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300)
            console.log('  folha pela linha:', JSON.stringify(trail), ok(trail === 'Ajustes › Dock'), '| Esc fecha a folha e fica na página:', ok(!(await evaluate(`!!document.querySelector('[data-panel-sheet]')`)) && (await navOf(true)).current.join() === 'Dock'))
          }
        }
      } finally { await resetView() }
    },

    // Página Dock com o layout Notch: aviso no topo, as chaves salvam do mesmo jeito e nenhum dockNotifWatch sai (o dock não está na tela)
    async 'ajustes-dock-notch'() {
      try {
        for (const [sizeName, themeId] of [['M', 'padrao'], ['G', 'padrao'], ['M', 'floresta'], ['G', 'floresta']]) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Dock com layout Notch, tamanho ' + sizeName + ', tema ' + themeId)
          const settings = notchLayout({}, themeId)
          await openAt(v, settings)
          const nav = await navOf(false)
          const notice = await evaluate(`document.querySelector('[data-dock-notice]')?.textContent.trim() ?? null`)
          console.log('  aviso:', JSON.stringify(notice), ok(notice === 'Valem com o dock na tela (agora: Só notch). O menu da bandeja vale nos dois.'))
          console.log('  coluna:', nav.labels.length, 'páginas, acesa', nav.current.join(), ok(nav.labels.length === 8 && nav.current.join() === 'Dock'), '| sobra', nav.sobra, 'px', ok(nav.sobra >= 30))
          console.log('  linhas:', (await dockRows()).join(' '), ok(same(await dockRows(), DOCK_ROWS_ORDER)))
          await shotFull('ajustes-dock-notch-' + tag + '-1', v); await pageCheckIn('Dock no Notch (' + tag + ')', false)
          await checkToggles(settings, DOCK_IDS)
          // selo ligado com o layout Notch: a linha aparece, sem pílula e sem pedido ao host
          const on = notchLayout({ dock: { notifications: true } }, themeId)
          await openAt(v, on)
          await host(NOTIF_LIST); await sleep(300)
          const watch = await sentOf('dockNotifWatch')
          console.log('  selo ligado no Notch: linha', ok(!!(await centerOf('dock.notifApps'))), '| sem pílula', ok(!(await evaluate(`!!document.querySelector('[data-notif-chip]')`))), '| dockNotifWatch', JSON.stringify(watch.map((m) => m.on)), ok(watch.length === 0))
          await shotFull('ajustes-dock-notch-' + tag + '-2-selo', v); await pageCheckIn('Dock no Notch, selo ligado (' + tag + ')', false)
          // o selo desligado: nenhum dockNotifWatch desde a abertura
          await openAt(v, settings)
          console.log('  selo desligado: dockNotifWatch', JSON.stringify((await sentOf('dockNotifWatch')).map((m) => m.on)), ok((await sentOf('dockNotifWatch')).length === 0))
        }
      } finally { await resetView() }
    },

    // Linux (capacidades reais de linux/capabilities.js): a página Dock fica com 4 linhas e nada de Windows; Modo sem Embaixo/No topo
    async 'ajustes-dock-linux'() {
      try {
        const require = createRequire(import.meta.url)
        const { buildCapabilities } = require('../../../linux/capabilities.js')
        const real = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
        const WIN_WORDS = /windows|avell|modo jogo|\bfps\b|tecla win|\bwin\b|segundo plano|iniciar|bandeja|barra de tarefas|docker|powershell|webview/i
        for (const [sizeName, themeId] of [['M', 'padrao'], ['G', 'padrao'], ['M', 'floresta'], ['G', 'floresta']]) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Dock no Linux, tamanho ' + sizeName + ', tema ' + themeId)
          const settings = dockLayout({}, themeId)
          await setView(v)
          await load({ settings, sessions: IDLE, placement: DOCK_PLACEMENT })
          await host({ type: 'capabilities', platform: real.platform, shell: real.shell, hostVersion: real.hostVersion, caps: real.caps }); await sleep(250)
          await openAjustes(); await sleep(500)
          const nav = await navOf(true)
          console.log('  coluna:', nav.labels.join(' | '), ok(nav.labels.includes('Dock') && !nav.labels.includes('Teclado') && nav.labels.length === 6), '| sobra', nav.sobra, 'px', ok(nav.sobra >= 30))
          await clickText('Dock', NAV_BTN); await sleep(300)
          const rows = await dockRows(); const text = await pageText()
          console.log('  linhas:', rows.join(' '), ok(same(rows, ['dock.openApps', 'dock.openFirst', 'dock.autoHide', 'dock.magnify'])))
          console.log('  palavras de Windows na página:', WIN_WORDS.test(text) ? 'ERRADO ' + text.match(WIN_WORDS)[0] : 'nenhuma', '| sem rodapé velho:', ok(!/Arraste um fixado/.test(text)))
          await shotFull('ajustes-dock-linux-' + tag + '-1', v); await pageCheckIn('Dock no Linux (' + tag + ')', true)
          await checkToggles(settings, ['dock.openApps', 'dock.openFirst', 'dock.autoHide', 'dock.magnify'])
          await clickText('Aparência', NAV_BTN); await sleep(300)
          await clickText('Modo', '[data-settings-tab]'); await sleep(300)
          const mode = await modeRows(); const mtext = await pageText()
          console.log('  Modo:', mode.join(' '), ok(same(mode, ['mode.layout', 'mode.reserve'])), '| atalho', ok(/Apps, ícones e selo do dock/.test(mtext)), '| sem Embaixo/No topo', ok(!/No topo/.test(mtext)), '| sem palavras de Windows (fora a descrição do quadro Dock · Completo, que cita a bandeja)', ok(!WIN_WORDS.test(mtext.replace(/Dock inteiro na base: apps, bandeja, status, hora e avisos\./, ''))))
          await shotFull('ajustes-dock-linux-' + tag + '-2-modo', v); await pageCheckIn('Modo no Linux (' + tag + ')', true)
        }
      } finally { await resetView() }
    },

    // Modo enxuto: quadros, barra do Windows, Reservar espaço (explicação à vista) e o atalho para a página Dock; capacidades appBar e dock
    async 'ajustes-modo-enxuto'() {
      try {
        const REST = (text) => ({ short: /Apps, ícones e selo do dock/.test(text), opts: /Opções do dock/.test(text) })
        for (const [sizeName, themeId] of [['M', 'padrao'], ['G', 'padrao'], ['M', 'floresta'], ['G', 'floresta']]) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Modo enxuto, tamanho ' + sizeName + ', tema ' + themeId)
          // Dock: Esconder a barra, Embaixo/No topo, Reservar espaço com texto e o atalho; nenhuma linha dock.*
          await openAt(v, dockLayout({}, themeId), {}, 'Aparência')
          let mode = await modeRows(); let text = await pageText(); let docks = await dockRows()
          const reserve = await evaluate(`(() => { const e = document.querySelector('[data-setting="mode.reserve"]'); const p = e && e.querySelector('p'); return p ? { text: p.textContent, h: Math.round(p.getBoundingClientRect().height), btn: e.querySelector('button').getAttribute('title') } : null })()`)
          console.log('  Dock: linhas', mode.join(' '), ok(same(mode, ['mode.layout', 'mode.dockEdge', 'mode.hideTaskbar', 'mode.reserve'])), '| sem dock.*', ok(docks.length === 0), '| atalho', ok(REST(text).short && !REST(text).opts))
          console.log('  Reservar espaço à vista:', JSON.stringify(reserve), ok(reserve && reserve.text.length > 20 && reserve.h > 0))
          await shotFull('ajustes-modo-enxuto-' + tag + '-1-dock', v); await pageCheckIn('Modo no Dock (' + tag + ')', true)
          await clickText('Apps, ícones e selo do dock'); await sleep(400)
          let nav = await navOf(true)
          console.log('  atalho leva à página Dock:', nav.current.join(), ok(nav.current.join() === 'Dock' && same(await dockRows(), DOCK_ROWS_ORDER)))
          // Notch: Esconder a barra, Modo fino, dica de arrastar e "Opções do dock ›" (com o topo no detalhe)
          await openAt(v, notchLayout({}, themeId), {}, 'Aparência')
          mode = await modeRows(); text = await pageText(); docks = await dockRows()
          console.log('  Notch: linhas', mode.join(' '), ok(same(mode, ['mode.layout', 'mode.hideTaskbar'])), '| sem dock.*', ok(docks.length === 0), '| atalho com o topo', ok(text.includes('Apps, selo e dock no topo')), '| atalho', ok(REST(text).opts && !REST(text).short), '| sem a dica velha', ok(!text.includes('No Modo Dock aparecem aqui')))
          await shotFull('ajustes-modo-enxuto-' + tag + '-2-notch', v); await pageCheckIn('Modo no Notch (' + tag + ')', false)
          await clickText('Opções do dock'); await sleep(400)
          nav = await navOf(false)
          console.log('  atalho leva à página Dock:', nav.current.join(), ok(nav.current.join() === 'Dock'))
          if (themeId === 'padrao') {
            // sem appBar: a reserva some, o atalho continua
            await openAt(v, dockLayout({}, themeId), { appBar: false }, 'Aparência')
            mode = await modeRows(); text = await pageText()
            console.log('  sem appBar:', mode.join(' '), ok(!mode.includes('mode.reserve') && REST(text).short))
            await shotFull('ajustes-modo-enxuto-' + tag + '-3-sem-appbar', v); await pageCheckIn('Modo sem appBar (' + tag + ')', true)
            // sem dock: a página some da coluna e o atalho do Notch também
            await openAt(v, notchLayout({}, themeId), { dock: false }, 'Aparência')
            nav = await navOf(false); text = await pageText()
            console.log('  sem dock: coluna', nav.labels.join(' | '), ok(!nav.labels.includes('Dock') && nav.labels.length === 7), '| sem atalho', ok(!REST(text).opts && !REST(text).short), '| sobra', nav.sobra, 'px', ok(nav.sobra >= 30))
            await shotFull('ajustes-modo-enxuto-' + tag + '-4-sem-dock', v); await pageCheckIn('Modo sem dock (' + tag + ')', false)
          }
        }
      } finally { await resetView() }
    },

    // Folha "Notificações por app" com o layout Notch: a página não pede a lista ao host; a folha pede ao abrir e para ao fechar;
    // sem leitura (available: false) só aparecem os ajustados, com o texto novo e Desfazer; abrir e fechar 3 vezes não deixa o vigia preso
    async 'ajustes-dock-folha-notch'() {
      try {
        const MAPPED = [
          { id: 'Spotify.desktop.client', name: 'Spotify', count: 0, state: 'mapped', target: 'aumid:claude' },
          { id: 'Windows.SystemToast.Updates', name: 'Atualizações', count: 0, state: 'forgotten', target: null },
        ]
        const PAUSED = { type: 'dockNotifList', available: false, full: false, apps: MAPPED, targets: [{ key: 'aumid:claude', name: 'Claude', icon: 'app:claude' }] }
        const watchOf = async () => (await sentOf('dockNotifWatch')).map((m) => m.on)
        const esc = async () => { await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300) }
        for (const [sizeName, themeId] of [['M', 'padrao'], ['G', 'padrao'], ['M', 'floresta']]) {
          const v = VIEWS[sizeName]; const tag = themeId + '-' + sizeName.toLowerCase()
          console.log('== Folha no Modo Notch, tamanho ' + sizeName + ', tema ' + themeId)
          await openAt(v, notchLayout({ dock: { notifications: true } }, themeId))
          console.log('  linha na página e nenhum dockNotifWatch ao abrir:', ok(!!(await centerOf('dock.notifApps')) && (await watchOf()).length === 0), JSON.stringify(await watchOf()))
          await shotFull('ajustes-dock-folha-notch-' + tag + '-1-linha', v); await pageCheckIn('Dock no Notch com a linha (' + tag + ')', false)
          await click(...(await centerOf('dock.notifApps'))); await sleep(400)
          console.log('  abrir a linha manda [true]:', JSON.stringify(await watchOf()), ok(same(await watchOf(), [true])))
          await host(PAUSED); await sleep(300)
          const rows = await evaluate(`[...document.querySelectorAll('[data-notif-row]')].map((li) => li.getAttribute('data-notif-row'))`)
          const warn = await evaluate(`document.querySelector('[data-notif-sheet="list"] p')?.textContent ?? null`)
          const btns = await evaluate(`[...document.querySelectorAll('[data-notif-row] button')].map((b) => b.textContent.trim()).filter((t) => t === 'Desfazer' || t.startsWith('Trocar'))`)
          const trail = await evaluate(`document.querySelector('[data-panel-sheet] p')?.textContent ?? null`)
          console.log('  só os ajustados:', rows.join(','), ok(same(rows, ['mapped', 'forgotten'])), '| Desfazer', JSON.stringify(btns), ok(btns.filter((t) => t === 'Desfazer').length === 2))
          console.log('  texto:', JSON.stringify(warn), ok(warn === 'Sem leitura agora (Modo Notch, Modo Jogo ou dock fora da tela). O que você ajustou continua valendo.'), '| caminho', JSON.stringify(trail), ok(trail === 'Ajustes › Dock'))
          await shotFull('ajustes-dock-folha-notch-' + tag + '-2-folha', v)
          const sheetOk = await evaluate(`(() => { const c = document.querySelector('.notch').getBoundingClientRect(); const s = document.querySelector('[data-panel-sheet]').getBoundingClientRect(); const out = []; if (s.left < c.left || s.right > c.right || s.bottom > c.bottom) out.push('folha passa do painel'); for (const e of document.querySelectorAll('[data-panel-sheet] li, [data-panel-sheet] button, [data-panel-sheet] p')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > s.right + 0.5 || r.left < s.left - 0.5)) out.push('lateral: ' + e.textContent.trim().slice(0, 25)) } return out })()`)
          console.log('  folha dentro do painel:', sheetOk.length ? 'ERRADO ' + sheetOk.join(' | ') : 'ok')
          await evaluate('window.__sent.length = 0')
          await click(...(await evaluate(`(() => { const r = document.querySelector('[data-panel-sheet] button[aria-label^="Voltar"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))); await sleep(350)
          console.log('  ‹ fecha a folha e manda false:', JSON.stringify(await watchOf()), ok(same(await watchOf(), [false]) && !(await evaluate(`!!document.querySelector('[data-panel-sheet]')`))))
          // abrir e fechar 3 vezes (Esc, ‹ e coluna): o vigia termina desligado
          await evaluate('window.__sent.length = 0')
          for (let i = 0; i < 3; i++) {
            await click(...(await centerOf('dock.notifApps'))); await sleep(250)
            if (i === 0) await esc()
            else if (i === 1) await click(...(await evaluate(`(() => { const r = document.querySelector('[data-panel-sheet] button[aria-label^="Voltar"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)))
            else await clickText('Dock', NAV_BTN)
            await sleep(300)
          }
          const w3 = await watchOf()
          console.log('  abrir/fechar 3 vezes:', JSON.stringify(w3), ok(same(w3, [true, false, true, false, true, false])))
          if (themeId === 'padrao' && sizeName === 'M') {
            // selo desligado: a linha some e a busca por "associar" cai na linha do selo
            await openAt(v, notchLayout({}, themeId))
            console.log('  selo desligado: sem linha', ok(!(await centerOf('dock.notifApps'))))
          }
        }
      } finally { await resetView() }
    },
  }
}
