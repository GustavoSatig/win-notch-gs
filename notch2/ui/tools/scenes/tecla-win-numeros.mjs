// Cenas do preview: Win+1…9 abrem o app N do dock (T6). O host manda shellOpen { part: 'slot', index }; a interface confirma com shellAck 'slot' e
// faz o mesmo que o clique na vaga N (dockClick), na ordem que aparece e só entre as vagas à vista. Também confere a contagem dockSlots que o
// host usa para deixar passar o dígito sem vaga, e Ajustes › Teclado com a opção nova (M e G, tema Padrão e Floresta, sem cortar).
// O preview não tem host: a cena confere o que a interface manda. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS, DOCK_SETTINGS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST, limitOnEdge: true }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const shotEdge = async (name, v, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none', buttons: 0 })
  // Apps das vagas, na ordem do DOM (chave de cada botão da faixa do meio)
  const slotKeys = () =>
    evaluate(`(() => { const mid = [...document.querySelectorAll('.notch div')].find((d) => d.style.width && d.className.includes('overflow-x-auto')); return mid ? [...mid.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')) : [] })()`)

  const slotCenter = (n) =>
    evaluate(`(() => { const mid = [...document.querySelectorAll('.notch div')].find((d) => d.style.width && d.className.includes('overflow-x-auto')); const b = mid && mid.querySelectorAll('button')[${n - 1}]; if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)

  async function loadDock(v, { themed = false, capsMap = null, apps = baseApps() } = {}) {
    await setView(v)
    const settings = { ...DOCK_SETTINGS, ...(themed ? { style: forestStyle } : {}) }
    await load({ settings, placement: BASE_PLACEMENT, sessions: IDLE })
    if (capsMap) await host(caps(capsMap))
    await host({ type: 'dock', apps, foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(900)
    await away(v); await sleep(300)
  }

  // Nada passa da borda do cartão: a coluna não rola nem corta texto
  const settingsClip = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
      for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 2) out.push('passa da coluna (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
        }
        if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão: ' + Math.round(sb.bottom - card.bottom));
      }
      return [...new Set(out)].slice(0, 10);
    })()`)
    console.log('  cortes (' + name + '):', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
    return r
  }
  const digitsRow = () =>
    evaluate(`(() => { const row = document.querySelector('[data-setting="keys.digits"]'); if (!row) return null; const sw = row.matches('[role="switch"]') ? row : row.querySelector('[role="switch"], button'); return { text: row.textContent.trim().slice(0, 80), on: sw ? sw.getAttribute('aria-checked') : null } })()`)

  async function runSize(sizeName, themed) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase()
    console.log('== tamanho ' + sizeName + (themed ? ' (Floresta)' : ' (Padrão)'))
    await clearSent()
    await loadDock(v, { themed })
    const keys = await slotKeys()
    const counts = await sent('dockSlots')
    const visible = counts.length ? counts[counts.length - 1].visible : null
    console.log('  vagas no DOM:', keys.length, '| dockSlots mandado:', JSON.stringify(counts.map((m) => m.visible)), ok(visible === Math.min(9, keys.length) || (visible > 0 && visible <= keys.length)))
    await shotEdge('numeros-' + tag + '-1-dock', v, 110)

    // Win+2: a 2ª vaga (o ⊞ e a Visão de tarefas não contam)
    await clearSent()
    await host({ type: 'shellOpen', part: 'slot', index: 2 }); await sleep(400)
    const ack = await sent('shellAck'); const clicks = await sent('dockClick')
    // O clique do mouse na 2ª vaga (na ordem do DOM) tem de dar a mesma chave
    await clearSent()
    const p2 = await slotCenter(2)
    await click(p2[0], p2[1]); await sleep(400)
    const mouse2 = await sent('dockClick')
    console.log('  Win+2 = clique do mouse na 2ª vaga:', JSON.stringify(clicks.map((m) => m.key)), JSON.stringify(mouse2.map((m) => m.key)), ok(clicks.length === 1 && mouse2.length === 1 && clicks[0].key === mouse2[0].key))
    console.log('  shellOpen slot 2 → shellAck:', JSON.stringify(ack), ok(ack.length === 1 && ack[0].part === 'slot'), '| dockClick:', JSON.stringify(clicks), ok(clicks.length === 1))

    // Win+1: o primeiro app, não o botão ⊞
    await clearSent()
    await host({ type: 'shellOpen', part: 'slot', index: 1 }); await sleep(300)
    const c1 = await sent('dockClick'); const t1 = await sent('taskbarKey')
    console.log('  shellOpen slot 1 → dockClick:', JSON.stringify(c1), ok(c1.length === 1), '| taskbarKey/⊞:', t1.length, ok(t1.length === 0))

    // Vaga fora da conta (0, 10, ou além das vagas à vista): confirma mas não clica
    await clearSent()
    await host({ type: 'shellOpen', part: 'slot', index: 10 }); await sleep(200)
    await host({ type: 'shellOpen', part: 'slot', index: 0 }); await sleep(200)
    console.log('  slot 10 e slot 0 → dockClick:', (await sent('dockClick')).length, ok((await sent('dockClick')).length === 0), '| shellAck:', (await sent('shellAck')).length, '(esperado 2: nunca deixa o host sem resposta)')

    // As partes de sempre seguem iguais: shellOpen apps ainda abre e confirma
    await clearSent()
    await host({ type: 'shellOpen', part: 'apps' }); await sleep(500)
    const apps = await sent('shellAck')
    console.log('  shellOpen apps → shellAck:', JSON.stringify(apps), ok(apps.length === 1 && apps[0].part === 'apps'))

    // Ajustes › Teclado com a linha nova
    await away(v); await sleep(300)
    await setView(v)
    await load({ settings: { ...DOCK_SETTINGS, ...(themed ? { style: forestStyle } : {}) }, placement: BASE_PLACEMENT, sessions: IDLE })
    await host(caps({})); await sleep(200)
    await click(v.w / 2, v.h - 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Teclado'); await sleep(400)
    const row = await digitsRow()
    console.log('  Ajustes › Teclado, linha Win+1…9:', JSON.stringify(row), ok(row && /Win\+1…9/.test(row.text)))
    await settingsClip('Teclado ' + tag)
    await shotFull('numeros-' + tag + '-2-ajustes-teclado', v)
    // clicar na linha desliga e manda a config com digits false
    await clearSent()
    await click(...(await evaluate(`(() => { const el = document.querySelector('[data-setting="keys.digits"]'); const b = el.matches('button') ? el : el.querySelector('button'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))); await sleep(400)
    const save = (await sent('notchConfigSave')).slice(-1)[0]
    console.log('  clicar na linha: winKey.digits =', JSON.stringify(save?.winKey?.digits), ok(save?.winKey?.digits === false))
  }

  return {
    // Win+1…9 e a linha dos Ajustes: M e G, Padrão e Floresta
    async 'tecla-win-numeros'() {
      try {
        for (const themed of [false, true]) for (const size of ['M', 'G']) await runSize(size, themed)
      } finally { await resetView() }
    },

    // Sem a capacidade winKey (Linux): a interface não conta vagas, não responde slot e a linha não aparece
    async 'tecla-win-numeros-sem-winkey'() {
      try {
        const v = VIEWS.M
        await clearSent()
        await loadDock(v, { capsMap: { winKey: false } })
        console.log('  dockSlots mandado sem winKey:', JSON.stringify((await sent('dockSlots')).map((m) => m.visible)), '(esperado vazio ou só zeros antes das capacidades)')
        await clearSent()
        await host({ type: 'dock', apps: baseApps(), foreground: null }); await sleep(300)
        console.log('  nova lista do host → dockSlots:', (await sent('dockSlots')).length, ok((await sent('dockSlots')).length === 0))
        await shotEdge('numeros-sem-winkey-1-dock', v, 110)
      } finally { await resetView() }
    },

    // Dock em Neko (só o Neko sentado): sem a barra à mostra não há vagas
    async 'tecla-win-numeros-neko'() {
      try {
        const v = VIEWS.M
        await setView(v)
        await clearSent()
        await load({ settings: { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' } }, placement: BASE_PLACEMENT, sessions: IDLE })
        await host({ type: 'dock', apps: baseApps(), foreground: null }); await sleep(500)
        const last = (await sent('dockSlots')).slice(-1)[0]
        console.log('  Dock · Neko em repouso → última contagem:', JSON.stringify(last ?? null), '(esperado nenhuma ou 0)', ok(!last || last.visible === 0))
        await clearSent()
        await host({ type: 'shellOpen', part: 'slot', index: 1 }); await sleep(300)
        console.log('  shellOpen slot 1 sem a barra à mostra → dockClick:', (await sent('dockClick')).length, ok((await sent('dockClick')).length === 0), '| shellAck:', (await sent('shellAck')).length)
      } finally { await resetView() }
    },
  }
}
