// Cenas do preview: Configurações rápidas › Botões que faltam (fileira Avião, Hotspot e Projetar na aba Note). PREVIEW_SLOT=69.
// O preview não tem host: a cena manda a mensagem quick (e hotspotPassword) e confere o que a interface faz e o que ela manda de volta
// (quickWatch, quickAction, hotspotPassword). Avião ligado e desligado; hotspot com 2 clientes, ocupado, com motivo e com a senha (só a pedido, some ao fechar);
// Projetar com as 4 opções, a atual marcada, "Aplicando…" e com uma tela só; Linux sem a fileira; cabe na altura do painel (com Avell e sem).
// Uso: PREVIEW_SLOT=69 node tools/preview.mjs <pasta> config-rapidas,config-rapidas-uma-tela,config-rapidas-linux
export default function scenes(ctx) {
  const { evaluate, host, click, clickText, shot, sleep, load, hoverOpen, CONTROLS, call } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const press = async (sel) => { const at = await center(sel); if (!at) { console.log('  não achei:', sel); return false } await click(at[0], at[1]); await sleep(350); return true }
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 })
  const WINDOWS_CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: false } }   // a chave do Tailscale tem a cena própria (tailscale)

  const quick = (over = {}) => ({
    type: 'quick',
    airplane: { available: true, on: false, ...over.airplane },
    hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8, ...over.hotspot },
    display: { available: true, mode: 'extend', busy: false, ...over.display },
  })

  // O que a fileira mostra agora: textos, estado aceso, altura, e se algo passa do cartão ou da altura do painel
  const read = () =>
    evaluate(`(() => {
      const row = document.querySelector('[data-part="quick-toggles"]'); if (!row) return null;
      const notch = document.querySelector('.notch').getBoundingClientRect();
      const card = row.closest('section').getBoundingClientRect(); const rr = row.getBoundingClientRect();
      const pills = [...row.querySelectorAll(':scope > button, :scope > div > button:not([aria-label$="detalhes"])')].map((b) => ({ label: b.getAttribute('aria-label'), text: b.textContent.trim(), on: b.className.includes('bg-white/90'), disabled: b.disabled, h: Math.round(b.getBoundingClientRect().height), pressed: b.getAttribute('aria-pressed') }));
      const out = [];
      for (const e of row.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > card.right + 0.5 || r.left < card.left - 0.5) out.push('fora do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 30)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const section = row.closest('section');
      return { pills, rowH: Math.round(rr.height), rowBottom: Math.round(rr.bottom - notch.top), notchH: Math.round(notch.height), overflow: section.scrollHeight > section.clientHeight + 1, cardBottomGap: Math.round(notch.bottom - card.bottom), out };
    })()`)
  // Folha aberta (hotspot ou projetar): inteira dentro do cartão do notch?
  const sheetFit = () =>
    evaluate(`(() => {
      const s = document.querySelector('[data-part="quick-toggles"] [role="dialog"], [data-part="quick-toggles"] [role="menu"]'); if (!s) return null;
      const n = document.querySelector('.notch').getBoundingClientRect(); const r = s.getBoundingClientRect();
      return { top: Math.round(r.top - n.top), left: Math.round(r.left - n.left), right: Math.round(n.right - r.right), w: Math.round(r.width), h: Math.round(r.height), inside: r.top >= n.top && r.left >= n.left && r.right <= n.right && r.bottom <= n.bottom, text: s.textContent.trim().replace(/\\s+/g, ' ') };
    })()`)

  async function openNote(opts = {}) {
    await load()
    await host({ type: 'capabilities', ...(opts.caps ?? WINDOWS_CAPS) })
    await hoverOpen(); await clickText('Note'); await sleep(300)
    if (opts.controls) await host({ type: 'controls', ...opts.controls })
    await sleep(200)
  }

  return {
    // Avião, Hotspot e Projetar: estados, cliques e o que a interface manda ao host
    async 'config-rapidas'() {
      console.log('== Windows, aba Note, com Avell')
      await openNote()
      const watch = await sent('quickWatch')
      console.log('  quickWatch on ao abrir a aba:', JSON.stringify(watch), ok(watch.length === 1 && watch[0].on === true))
      let r = await read()
      console.log('  antes de o host responder: 3 botões travados:', JSON.stringify(r?.pills.map((p) => [p.label, p.disabled])), ok(r && r.pills.length === 3 && r.pills.every((p) => p.disabled)))

      await host(quick()); await sleep(300)
      r = await read()
      console.log('  botões:', JSON.stringify(r.pills.map((p) => p.text)), ok(JSON.stringify(r.pills.map((p) => p.text)) === JSON.stringify(['Modo avião', 'Hotspot', 'Projetar'])))
      console.log('  altura h-7 (28 px):', JSON.stringify(r.pills.map((p) => p.h)), ok(r.pills.every((p) => p.h === 28)))
      console.log('  nada passa do cartão nem do painel:', JSON.stringify({ out: r.out, overflow: r.overflow, gap: r.cardBottomGap }), ok(r.out.length === 0 && !r.overflow && r.cardBottomGap >= 8))
      await shot('config-rapidas-1-desligado', 340)

      // Avião: clique liga (resposta na hora), o host confirma
      await clearSent(); await press('button[aria-label="Modo avião"]')
      const a = await sent('quickAction')
      console.log('  clique no Avião:', JSON.stringify(a), ok(a.length === 1 && a[0].action === 'airplane' && a[0].on === true))
      r = await read(); console.log('  aceso na hora:', ok(r.pills[0].on))
      await host(quick({ airplane: { on: true } })); await sleep(200)
      await shot('config-rapidas-2-aviao-ligado', 340)
      await clearSent(); await press('button[aria-label="Modo avião"]')
      const b = await sent('quickAction')
      console.log('  clique de novo desliga:', JSON.stringify(b), ok(b.length === 1 && b[0].on === false))
      await host(quick()); await sleep(200)
      await host(quick({ airplane: { available: false } })); await sleep(200)
      r = await read(); console.log('  avião sem resposta do Windows: botão desligado:', ok(r.pills[0].disabled))
      await host(quick()); await sleep(200)

      // Hotspot: ligar (ocupado) e ligado com 2 de 8
      await clearSent(); await press('button[aria-label="Hotspot"]')
      const h = await sent('quickAction')
      console.log('  clique no Hotspot:', JSON.stringify(h), ok(h.length === 1 && h[0].action === 'hotspot' && h[0].on === true))
      r = await read(); console.log('  ocupado na hora (botão travado, ícone girando):', ok(r.pills[1].disabled && r.pills[1].on))
      console.log('  ícone girando:', ok(await has('[data-part="quick-toggles"] .animate-spin')))
      await shot('config-rapidas-3-hotspot-ocupado', 340)
      await host(quick({ hotspot: { on: true, clients: 2 } })); await sleep(300)
      r = await read(); console.log('  ligado, 2/8:', JSON.stringify(r.pills[1].text), ok(r.pills[1].on && r.pills[1].text === 'Hotspot2/8'))
      await shot('config-rapidas-4-hotspot-ligado', 340)

      // Folha do hotspot
      await press('button[aria-label="Hotspot: detalhes"]')
      let s = await sheetFit()
      console.log('  folha do hotspot:', JSON.stringify(s), ok(s && s.inside && s.text.includes('NOTE-DO-GUSTAVO') && s.text.includes('2 de 8') && s.text.includes('Mostrar senha')))
      console.log('  senha escondida antes de pedir:', ok(!(await has('[data-part="hotspot-password"]'))))
      await shot('config-rapidas-5-hotspot-folha', 340)
      await clearSent(); await clickText('Mostrar senha', '[role="dialog"] button')
      const pw = await sent('hotspotPassword')
      console.log('  Mostrar senha manda hotspotPassword:', JSON.stringify(pw), ok(pw.length === 1))
      await host({ type: 'hotspotPassword', value: 'senha-de-teste-1234' }); await sleep(300)
      const shown = await evaluate(`document.querySelector('[data-part="hotspot-password"]')?.textContent ?? null`)
      console.log('  senha na tela:', JSON.stringify(shown), ok(shown === 'senha-de-teste-1234'))
      await shot('config-rapidas-6-hotspot-senha', 340)
      await clickText('Ocultar senha', '[role="dialog"] button')
      console.log('  Ocultar tira a senha da tela:', ok(!(await has('[data-part="hotspot-password"]')) && !(await evaluate(`document.body.textContent.includes('senha-de-teste-1234')`))))
      await clickText('Mostrar senha', '[role="dialog"] button'); await host({ type: 'hotspotPassword', value: 'senha-de-teste-1234' }); await sleep(200)
      await key('Escape'); await sleep(300)
      console.log('  Esc fecha a folha e some com a senha:', ok(!(await has('[role="dialog"]')) && !(await evaluate(`document.body.textContent.includes('senha-de-teste-1234')`))))
      console.log('  Esc não fecha o painel:', ok(await has('[data-part="quick-toggles"]')))
      await press('button[aria-label="Hotspot: detalhes"]'); await host({ type: 'hotspotPassword', value: null }); await clickText('Mostrar senha', '[role="dialog"] button'); await host({ type: 'hotspotPassword', value: null }); await sleep(250)
      console.log('  Windows sem senha:', JSON.stringify(await evaluate(`document.querySelector('[data-part="hotspot-password"]')?.textContent ?? null`)))
      // fechar apertando fora
      const outside = await evaluate(`(() => { const r = document.querySelectorAll('section.card')[1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(outside[0], outside[1]); await sleep(250)
      console.log('  apertar fora fecha a folha:', ok(!(await has('[role="dialog"]'))))

      // Desligar pelo botão e pelos motivos
      await clearSent(); await press('button[aria-label="Hotspot"]')
      console.log('  clique no Hotspot ligado desliga:', JSON.stringify((await sent('quickAction')).map((m) => m.on)), ok((await sent('quickAction'))[0]?.on === false))
      for (const [reason, enabled, text] of [['noInternet', false, 'Sem internet'], ['policy', false, 'política'], ['hardware', false, 'placa de rede'], ['wifiOff', true, 'Wi-Fi'], ['failed', true, 'trocar']]) {
        await host(quick({ hotspot: { available: enabled, reason } })); await sleep(250)
        r = await read()
        const title = await evaluate(`document.querySelector('button[aria-label="Hotspot"]').title`)
        console.log('  motivo', reason + ':', 'botão ' + (r.pills[1].disabled ? 'desligado' : 'livre'), '| dica:', JSON.stringify(title), ok(r.pills[1].disabled === !enabled && title.includes(text)))
        await press('button[aria-label="Hotspot: detalhes"]')
        s = await sheetFit()
        console.log('    folha:', ok(s && s.inside && s.text.includes(text)), JSON.stringify(s?.text))
        if (reason === 'noInternet') await shot('config-rapidas-7-hotspot-sem-internet', 340)
        await key('Escape'); await sleep(200)
      }
      await host(quick()); await sleep(200)

      // Projetar: 4 opções, a atual marcada
      await clearSent(); await press('button[aria-label="Projetar"]')
      s = await sheetFit()
      const items = await evaluate(`[...document.querySelectorAll('[role="menuitemradio"]')].map((e) => [e.textContent.trim(), e.getAttribute('aria-checked'), e.disabled])`)
      console.log('  opções do Projetar:', JSON.stringify(items), ok(JSON.stringify(items) === JSON.stringify([['Só esta tela', 'false', false], ['Duplicar', 'false', false], ['Estender', 'true', false], ['Só a segunda', 'false', false]])))
      console.log('  folha dentro do cartão:', JSON.stringify(s), ok(s && s.inside))
      await shot('config-rapidas-8-projetar', 340)
      const pick = await center('[role="menuitemradio"]:nth-of-type(2)')
      await click(pick[0], pick[1]); await sleep(350)
      const d = await sent('quickAction')
      console.log('  Duplicar manda:', JSON.stringify(d), ok(d.length === 1 && d[0].action === 'display' && d[0].mode === 'clone'))
      console.log('  folha fecha ao escolher:', ok(!(await has('[role="menu"]'))))
      r = await read(); console.log('  "Aplicando…" na hora:', JSON.stringify(r.pills[2].text), ok(r.pills[2].text.includes('Aplicando')))
      await shot('config-rapidas-9-projetar-aplicando', 340)
      await host(quick({ display: { mode: 'clone' } })); await sleep(250)
      await press('button[aria-label="Projetar"]')
      const marked = await evaluate(`[...document.querySelectorAll('[role="menuitemradio"]')].filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.textContent.trim())`)
      console.log('  depois de confirmar, Duplicar fica marcada:', JSON.stringify(marked), ok(marked.length === 1 && marked[0] === 'Duplicar'))
      await clearSent(); const same = await center('[role="menuitemradio"]:nth-of-type(2)'); await click(same[0], same[1]); await sleep(300)
      console.log('  escolher o modo que já é o atual não manda nada:', JSON.stringify(await sent('quickAction')), ok((await sent('quickAction')).length === 0))

      // Sair da aba Note: o host para de ler
      await clearSent(); await clickText('Agora'); await sleep(400)
      const off = await sent('quickWatch')
      console.log('  sair da aba manda quickWatch off:', JSON.stringify(off), ok(off.length === 1 && off[0].on === false))
    },

    // Uma tela só: Projetar abre com a explicação e as 4 opções travadas; sem Avell a linha de energia do Windows ocupa o lugar do Modo Avell
    async 'config-rapidas-uma-tela'() {
      console.log('== Uma tela só, sem Avell')
      await openNote({ controls: { ...CONTROLS, avell: null, powerMode: 'balanced' } })
      await host(quick({ display: { available: false, mode: 'internal' } })); await sleep(300)
      const r = await read()
      console.log('  cabe (energia do Windows no lugar do Avell):', JSON.stringify({ out: r.out, overflow: r.overflow, gap: r.cardBottomGap }), ok(r.out.length === 0 && !r.overflow && r.cardBottomGap >= 8))
      await shot('config-rapidas-10-uma-tela', 340)
      await clearSent(); await press('button[aria-label="Projetar"]')
      const s = await sheetFit()
      const items = await evaluate(`[...document.querySelectorAll('[role="menuitemradio"]')].map((e) => e.disabled)`)
      console.log('  folha:', JSON.stringify(s?.text), ok(s && s.inside && s.text.includes('Só uma tela ligada') && items.length === 4 && items.every(Boolean)))
      await shot('config-rapidas-11-uma-tela-folha', 340)
      const first = await center('[role="menuitemradio"]'); await click(first[0], first[1]); await sleep(300)
      console.log('  clique nas opções travadas não manda nada:', ok((await sent('quickAction')).length === 0))
    },

    // Linux (capacidade quickSettings false): sem a fileira e sem quickWatch
    async 'config-rapidas-linux'() {
      console.log('== Linux')
      await openNote({ caps: { platform: 'linux', shell: 'electron', hostVersion: 'preview', caps: { quickSettings: false, avell: false, taskbar: false } }, controls: { ...CONTROLS, avell: null, powerMode: null } })
      console.log('  sem a fileira:', ok(!(await has('[data-part="quick-toggles"]'))))
      console.log('  nenhum quickWatch:', JSON.stringify(await sent('quickWatch')), ok((await sent('quickWatch')).length === 0))
      await shot('config-rapidas-12-linux', 340)
    },
  }
}
