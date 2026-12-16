// Organização das abas, parte 5 de 5: Ajustes › Claude e Celular.
// Confere, em M e G, no Notch e no Dock: a coluna de 8 itens; Claude cabe com o "Som do Claude" (claude.sound) e a busca "som do claude" cai nele; o botão "Remover"
// na linha "Status line" da Integração; o link "Status line do Claude Code" do Uso da IA leva à Integração e acende a linha; Celular com as abas Conexão | Tela | Atalhos
// (cada uma sem corte); a busca "touchpad" abre a aba Tela; só com o Tailscale a página Celular não tem abas; sem a capacidade shortcuts a aba Atalhos some.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const TAB = '[data-settings-pane] [data-settings-tab]'
  const COLUMN = ['Geral', 'Aparência', 'Neko', 'Dock', 'Teclado', 'Claude', 'Celular', 'Sobre']
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
  const DOCK_ALL = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: false, openFirst: true, tray: true, trayMenu: true, edge: 'bottom' }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)

  // Saúde do Claude Code com a status line do notch instalada (a linha da Integração mostra "Remover") e uma leitura de uso
  const HEALTH = {
    type: 'claudeHealth', node: { found: true, path: 'C:\\node.exe' },
    hooks: { state: 'ok', missing: [], wrongPath: [], duplicated: [], outdated: [] },
    statusLine: { state: 'ours', pathOk: true, projectOverrides: [] }, vscodeTerminal: 'off', lastHookAt: Date.now() - 60e3, lastStatusLineAt: Date.now() - 120e3,
    sessions: [{ id: 's1', project: 'note-setup', origin: 'vscode', statusLine: true, updatedAt: Date.now() }],
  }
  const USAGE = [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: new Date(Date.now() - 1000).toISOString(), janelas: [
    { id: '5h', rotulo: '5 h', uso: 42, volta: new Date(Date.now() + 3 * 3600e3).toISOString() },
    { id: 'semana', rotulo: 'semana', uso: 18, volta: new Date(Date.now() + 4 * 86400e3).toISOString() },
  ] }]
  const PHONE = { type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [], mirrorViewers: 0 } }

  async function openAt(v, docked, caps = {}) {
    const settings = {
      ...SETTINGS,
      layout: docked ? 'dock' : 'notch',
      variant: { notch: 'strip', dock: 'full' },
      hideTaskbar: { notch: true, dock: false },
      dock: DOCK_ALL,
      phone: { ...SETTINGS.phone, enabled: true },
    }
    await setView(v)
    await load({ settings, sessions: [SESSIONS[1]], placement: docked ? DOCK_PLACEMENT : NOTCH_PLACEMENT })
    await host(capsMsg(caps)); await sleep(200)
    await host({ type: 'usage', sources: USAGE })
    await host({ type: 'usageStatus', state: 'ours' })
    await host(HEALTH)
    await host(PHONE)
    await openAjustes(); await sleep(600)
  }

  // Nada passa do fundo nem das laterais do painel; o cartão não passa de si mesmo fora de uma área que rola; texto cortado (reticências)
  const fitCheck = (docked) =>
    evaluate(`(() => {
      const n = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}'); const nb = n.getBoundingClientRect(); const out = [];
      const pane = n.querySelector('[data-settings-pane]'); const limit = nb.bottom - 14;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.tagName).trim().slice(0, 28);
      for (const e of pane.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-glow')) continue;
        if (scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + label(e));
      }
      for (const sec of pane.querySelectorAll('section.card')) {
        const sb = sec.getBoundingClientRect();
        for (const e of sec.querySelectorAll('*')) {
          if (scrollerOf(e) && sec.contains(scrollerOf(e))) continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom + 1) out.push('passa do cartão (' + Math.round(r.bottom - sb.bottom) + 'px): ' + label(e));
        }
      }
      // cartão que rolou por dentro (era para caber sem rolar): conta como aviso
      const rolam = [...pane.querySelectorAll('section.card')].filter((e) => e.scrollHeight > e.clientHeight + 1).length;
      return { out: [...new Set(out)].slice(0, 6), rolam };
    })()`)

  const columnState = () =>
    evaluate(`(() => { const b = [...document.querySelectorAll('${NAV_BTN}')]; return { labels: b.map((e) => e.textContent.trim()), current: b.filter((e) => e.getAttribute('aria-current') === 'page').map((e) => e.textContent.trim()) } })()`)
  const tabsState = () =>
    evaluate(`(() => { const t = [...document.querySelectorAll('${TAB}')]; return { ids: t.map((b) => b.dataset.settingsTab), labels: t.map((b) => b.textContent.trim()), pressed: t.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.settingsTab) } })()`)
  const clickTab = async (id) => { await evaluate(`document.querySelector('${TAB}[data-settings-tab="${id}"]').click()`); await sleep(400) }
  // Acompanha as animações de "acender a linha" (a busca e os links usam a mesma)
  const watchAnims = () => evaluate(`(() => { if (window.__anims) { window.__anims.length = 0; return } const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)
  const typeQuery = async (text) => {
    const r = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
    await click(r[0], r[1]); await sleep(150)
    await call('Input.insertText', { text }); await sleep(300)
  }
  const key = async (k, code, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk })
  }
  const rowInfo = (id) =>
    evaluate(`(() => { const e = document.querySelector('[data-setting="${id}"]'); if (!e) return null; const sec = e.closest('section.card'); const r = e.getBoundingClientRect(); const s = sec.getBoundingClientRect(); return { dentro: r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5, checked: e.getAttribute('aria-checked'), text: e.innerText } })()`)

  async function claudeEcelular(sizeName, docked) {
    const v = VIEWS[sizeName]; const where = docked ? 'Dock' : 'Notch'; const tag = `${where.toLowerCase()}-${sizeName.toLowerCase()}`
    console.log(`== ${where}, tamanho ${sizeName}`)
    await openAt(v, docked)

    // 1. a coluna: 8 itens, sem Atalhos
    let col = await columnState()
    console.log('  coluna:', col.labels.join(' | '), ok(JSON.stringify(col.labels) === JSON.stringify(COLUMN)))

    // 2. Claude: cabe com o som, o "Remover" está na linha da status line
    await clickText('Claude', NAV_BTN); await sleep(300)
    await host(HEALTH); await sleep(300) // o host responde depois da página abrir
    let r = await fitCheck(docked)
    console.log('  Claude (Integração):', r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| cartões que rolam por dentro:', r.rolam, ok(r.out.length === 0 && r.rolam === 0))
    let sound = await rowInfo('claude.sound')
    console.log('  Som do Claude na página Claude, dentro do cartão:', ok(sound && sound.dentro && /Som do Claude/.test(sound.text)))
    const before = (await sent('notchConfigSave')).length
    await evaluate(`document.querySelector('[data-setting="claude.sound"]').click()`); await sleep(300)
    console.log('  clicar no som grava a configuração:', ok((await sent('notchConfigSave')).length > before))
    const statusRow = await evaluate(`(() => { const row = document.querySelector('[data-setting="claude.statusLine"]'); const b = row?.querySelector('button'); return b ? { text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), dentro: b.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.5 } : null })()`)
    console.log('  linha "Status line" com o botão:', JSON.stringify(statusRow), ok(statusRow && statusRow.text === 'Remover' && statusRow.h <= 19 && statusRow.dentro))
    await shotFull(`ajustes-claude-celular-${tag}-claude`, v)
    await clickText('Remover'); await sleep(250)
    console.log('  Remover manda usageInstall remove:', ok((await sent('usageInstall')).some((m) => m.remove === true)))

    // 3. aba Uso da IA: a linha da status line é um link para a Integração e acende a linha de lá
    await clickTab('usage')
    const link = await evaluate(`(() => { const e = document.querySelector('[data-setting="usage.statusLine"]'); return e ? { tag: e.tagName, text: e.innerText.replace(/\\s+/g, ' ') } : null })()`)
    console.log('  Uso da IA: status line vira link:', JSON.stringify(link), ok(link && link.tag === 'BUTTON' && /Status line do Claude Code/.test(link.text)))
    console.log('  Uso da IA: sem botão Instalar/Remover:', ok(!(await evaluate(`[...document.querySelectorAll('[data-settings-pane] button')].some((b) => ['Instalar', 'Remover'].includes(b.textContent.trim()))`))))
    r = await fitCheck(docked)
    console.log('  Uso da IA:', r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok')
    await watchAnims()
    await clickText('Status line do Claude Code'); await sleep(800)
    col = await columnState(); let tabs = await tabsState(); let anims = await evaluate('window.__anims')
    console.log('  link leva à Integração:', col.current.join(), '| aba', tabs.pressed.join(), '| acendeu', JSON.stringify(anims), ok(col.current.join() === 'Claude' && tabs.pressed.join() === 'claude' && anims.includes('claude.statusLine')))

    // 4. busca "som do claude" cai em Claude e acende o som; Geral não tem mais o som
    await clickText('Geral', NAV_BTN); await sleep(300)
    console.log('  Geral sem o som:', ok(!(await evaluate(`!!document.querySelector('[data-setting="general.sound"]') || /Som do Claude/.test(document.querySelector('[data-settings-pane]').innerText)`))))
    await watchAnims()
    await typeQuery('som do claude')
    await key('Enter', 'Enter', 13); await sleep(900)
    col = await columnState(); anims = await evaluate('window.__anims')
    console.log('  busca "som do claude":', col.current.join(), '| acendeu', JSON.stringify(anims), ok(col.current.join() === 'Claude' && anims.includes('claude.sound')))

    // 5. Celular: 3 abas (Conexão | Tela | Atalhos), Conexão marcada, cada uma sem corte
    await clickText('Celular', NAV_BTN); await sleep(400)
    tabs = await tabsState()
    console.log('  Celular, abas:', tabs.labels.join(' | '), '| marcada', tabs.pressed.join(), ok(tabs.ids.join() === 'phone,phoneRemote,shortcuts' && tabs.labels.join() === 'Conexão,Tela,Atalhos' && tabs.pressed.join() === 'phone'))
    for (const id of tabs.ids) {
      await clickTab(id)
      r = await fitCheck(docked); col = await columnState(); tabs = await tabsState()
      console.log(`  aba ${id}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| cartões que rolam por dentro:', r.rolam, '| coluna acesa:', col.current.join(), ok(col.current.join() === 'Celular' && tabs.pressed.join() === id))
      await shotFull(`ajustes-claude-celular-${tag}-celular-${id}`, v)
    }
    // a aba Tela tem as quatro linhas, todas dentro do cartão e sem cortar o pior caso (ver e controlar a tela ligados)
    await clickTab('phoneRemote')
    for (const id of ['phone.screen', 'phone.control', 'phone.touchpad', 'phone.mirror']) {
      const row = await rowInfo(id)
      console.log(`  Tela › ${id}:`, ok(row && row.dentro))
    }
    await evaluate(`document.querySelector('[data-setting="phone.screen"]').click()`); await sleep(300)
    await evaluate(`document.querySelector('[data-setting="phone.control"]')?.click()`); await sleep(300)
    r = await fitCheck(docked)
    console.log('  Tela com ver e controlar ligados (pior caso de texto):', r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| cartões que rolam por dentro:', r.rolam)
    await shotFull(`ajustes-claude-celular-${tag}-celular-tela-ligada`, v)

    // 6. busca "touchpad" abre a aba Tela de Celular e acende a linha
    await clickText('Geral', NAV_BTN); await sleep(300)
    await watchAnims()
    await typeQuery('touchpad')
    await key('Enter', 'Enter', 13); await sleep(900)
    col = await columnState(); tabs = await tabsState(); anims = await evaluate('window.__anims')
    console.log('  busca "touchpad":', col.current.join(), '| aba', tabs.pressed.join(), '| acendeu', JSON.stringify(anims), ok(col.current.join() === 'Celular' && tabs.pressed.join() === 'phoneRemote' && anims.includes('phone.touchpad')))

    // 7. Esc fecha os Ajustes como antes
    await key('Escape', 'Escape', 27); await sleep(600)
    console.log('  Esc fecha os Ajustes:', ok(await evaluate(`!document.querySelector('[data-settings-pane]')`)))

    // 8. só com o Tailscale (sem a ponte): a página Celular não tem abas; Atalhos some junto
    await openAt(v, docked, { phone: false, tailscale: true })
    await clickText('Celular', NAV_BTN); await sleep(400)
    tabs = await tabsState()
    console.log('  só Tailscale: Celular sem abas:', ok(tabs.ids.length === 0 && (await evaluate(`!!document.querySelector('[data-setting="phone.tailscale"]')`))))
    r = await fitCheck(docked)
    console.log('  só Tailscale:', r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok')

    // 9. sem a capacidade shortcuts: a aba Atalhos some, Conexão e Tela ficam
    await openAt(v, docked, { shortcuts: false })
    await clickText('Celular', NAV_BTN); await sleep(400)
    tabs = await tabsState()
    console.log('  sem shortcuts:', tabs.labels.join(' | '), ok(tabs.labels.join() === 'Conexão,Tela'))
  }

  return {
    async 'ajustes-claude-celular'() {
      try {
        for (const [size, docked] of [['M', false], ['G', false], ['M', true], ['G', true]]) await claudeEcelular(size, docked)
      } finally {
        await resetView()
      }
    },
  }
}
