// Cenas do preview: Configurações rápidas › Modo avião, Hotspot e Projetar na fileira "Conexões" da aba Controle. PREVIEW_SLOT=69.
// O preview não tem host: a cena manda a mensagem quick (e hotspotPassword) e confere o que a interface faz e o que ela manda de volta
// (quickWatch, quickAction, hotspotPassword). Avião ligado e desligado; hotspot desligado, ocupado, ligado com 2 clientes, com motivo e com a senha (só a pedido, some ao fechar);
// as folhas (Hotspot e Projetar) abrem na coluna da direita (PanelSheet) e fecham com ‹, Esc, a mesma seta e outra folha; Projetar com as 4 opções, a atual marcada, "Aplicando…" e com uma tela só; Linux sem a fileira; cabe na altura do painel (com Avell e sem).
// Uso: PREVIEW_SLOT=69 node tools/preview.mjs <pasta> config-rapidas,config-rapidas-uma-tela,config-rapidas-linux
export default function scenes(ctx) {
  const { evaluate, host, click, clickText, shot, sleep, load, hoverOpen, CONTROLS, call } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const press = async (sel) => { const at = await center(sel); if (!at) { console.log('  não achei:', sel); return false } await click(at[0], at[1]); await sleep(350); return true }
  // Esc de verdade (CDP): window.dispatchEvent fecharia o notch todo
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 })
  const WINDOWS_CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: false } }   // Tailscale e VPN têm cenas próprias (tailscale, vpn)

  // O host ainda manda Modo avião e Projetar na mensagem quick (o contrato não mudou): a tela só ignora
  const quick = (over = {}) => ({
    type: 'quick',
    airplane: { available: true, on: false, ...over.airplane },
    hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8, ...over.hotspot },
    display: { available: true, mode: 'extend', busy: false, ...over.display },
  })

  // O que a fileira mostra agora: pílulas (texto, aceso, altura), e se algo passa do cartão ou da altura do painel
  const read = () =>
    evaluate(`(() => {
      const row = document.querySelector('[data-part="quick-toggles"]'); if (!row) return null;
      const notch = document.querySelector('.notch').getBoundingClientRect();
      const card = row.closest('section').getBoundingClientRect(); const rr = row.getBoundingClientRect();
      const pills = [...row.querySelectorAll(':scope > [data-part] > button:first-of-type')].map((b) => ({ label: b.getAttribute('aria-label'), text: b.textContent.trim(), on: b.className.includes('bg-white/90'), disabled: b.disabled, h: Math.round(b.getBoundingClientRect().height), pressed: b.getAttribute('aria-pressed') }));
      const out = [];
      for (const e of row.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > card.right + 0.5 || r.left < card.left - 0.5) out.push('fora do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 30)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const section = row.closest('section');
      return { pills, rowH: Math.round(rr.height), rowBottom: Math.round(rr.bottom - notch.top), notchH: Math.round(notch.height), overflow: section.scrollHeight > section.clientHeight + 1, cardBottomGap: Math.round(notch.bottom - card.bottom), out };
    })()`)
  // Folha aberta: está na coluna da direita (o suporte do DevicePanel) e inteira dentro do cartão do notch?
  const sheetFit = () =>
    evaluate(`(() => {
      const host = document.querySelector('[data-part="sheet-host"]'); const sheet = host?.querySelector('[data-panel-sheet]'); if (!sheet) return null;
      const s = sheet.querySelector('[role="dialog"], [role="alertdialog"]');
      const n = document.querySelector('.notch').getBoundingClientRect(); const h = host.getBoundingClientRect(); const r = sheet.getBoundingClientRect();
      return { top: Math.round(r.top - n.top), left: Math.round(r.left - n.left), right: Math.round(n.right - r.right), w: Math.round(r.width), h: Math.round(r.height), inHost: r.left >= h.left - 0.5 && r.right <= h.right + 0.5 && r.top >= h.top - 0.5 && r.bottom <= h.bottom + 0.5, inside: r.top >= n.top && r.left >= n.left && r.right <= n.right && r.bottom <= n.bottom, title: sheet.querySelector('p')?.textContent.trim() ?? null, text: (s ?? sheet).textContent.trim().replace(/\\s+/g, ' ') };
    })()`)

  async function openNote(opts = {}) {
    await load()
    await host({ type: 'capabilities', ...(opts.caps ?? WINDOWS_CAPS) })
    await hoverOpen(); await clickText('Controle'); await sleep(300)
    if (opts.controls) await host({ type: 'controls', ...opts.controls })
    await sleep(200)
  }

  return {
    // Hotspot: estados, cliques e o que a interface manda ao host; a folha na coluna da direita; Avião e Projetar fora
    async 'config-rapidas'() {
      console.log('== Windows, aba Note, com Avell')
      await openNote()
      const watch = await sent('quickWatch')
      console.log('  quickWatch on ao abrir a aba:', JSON.stringify(watch), ok(watch.length === 1 && watch[0].on === true))
      let r = await read()
      console.log('  antes de o host responder: 3 botões travados:', JSON.stringify(r?.pills.map((p) => [p.label, p.disabled])), ok(r && r.pills.length === 3 && r.pills.every((p) => p.disabled)))

      await host(quick()); await sleep(300)
      r = await read()
      console.log('  botões (Projetar mostra o modo atual):', JSON.stringify(r.pills.map((p) => p.text)), ok(JSON.stringify(r.pills.map((p) => p.text)) === JSON.stringify(['Modo avião', 'Hotspot', 'ProjetarEstender'])))
      console.log('  Projetar abre a folha (aria-haspopup menu, sem aria-pressed) e Modo avião só liga e desliga:', JSON.stringify(r.pills.map((p) => p.pressed)), ok(r.pills[0].pressed === 'false' && r.pills[2].pressed === null && (await evaluate(`document.querySelector('button[aria-label="Projetar"]').getAttribute('aria-haspopup')`)) === 'menu'))
      console.log('  altura da pílula 30 px:', JSON.stringify(r.pills.map((p) => p.h)), ok(r.pills.every((p) => p.h === 30)))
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

      // Folha do hotspot: na coluna da direita
      await press('button[aria-label="Hotspot: detalhes"]')
      let s = await sheetFit()
      console.log('  folha do hotspot:', JSON.stringify(s), ok(s && s.inside && s.inHost && s.title === 'Zona Wi-Fi' && s.text.includes('NOTE-DO-GUSTAVO') && s.text.includes('2 de 8') && s.text.includes('Mostrar senha')))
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
      // fechar pelo ‹ da folha e pela mesma seta (apertar fora não fecha mais: a folha não cobre nada que se queira apertar)
      await press('[data-part="sheet-host"] button[aria-label="Voltar"]')
      console.log('  ‹ fecha a folha:', ok(!(await has('[data-panel-sheet]'))))
      await press('button[aria-label="Hotspot: detalhes"]')
      console.log('  a seta abre de novo:', ok(await has('[data-panel-sheet]')))
      await press('button[aria-label="Hotspot: detalhes"]')
      console.log('  a mesma seta fecha:', ok(!(await has('[data-panel-sheet]'))))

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
        console.log('    folha:', ok(s && s.inside && s.inHost && s.text.includes(text)), JSON.stringify(s?.text))
        if (reason === 'noInternet') await shot('config-rapidas-7-hotspot-sem-internet', 340)
        await key('Escape'); await sleep(200)
      }
      await host(quick()); await sleep(200)

      // Projetar: a folha abre na coluna da direita, 4 opções, a atual marcada
      await clearSent(); await press('button[aria-label="Projetar"]')
      s = await sheetFit()
      const items = await evaluate(`[...document.querySelectorAll('[role="menuitemradio"]')].map((e) => [e.textContent.trim(), e.getAttribute('aria-checked'), e.disabled])`)
      console.log('  opções do Projetar:', JSON.stringify(items), ok(JSON.stringify(items) === JSON.stringify([['Só esta tela', 'false', false], ['Duplicar', 'false', false], ['Estender', 'true', false], ['Só a segunda', 'false', false]])))
      console.log('  folha na coluna da direita, com o título Projetar:', JSON.stringify(s), ok(s && s.inside && s.inHost && s.title === 'Projetar'))
      await shot('config-rapidas-8-projetar', 340)
      const pick = await center('[role="menuitemradio"]:nth-of-type(2)')
      await click(pick[0], pick[1]); await sleep(350)
      const d = await sent('quickAction')
      console.log('  Duplicar manda:', JSON.stringify(d), ok(d.length === 1 && d[0].action === 'display' && d[0].mode === 'clone'))
      console.log('  folha fecha ao escolher:', ok(!(await has('[role="menu"]'))))
      r = await read(); console.log('  "Aplicando…" na hora:', JSON.stringify(r.pills[2].text), ok(r.pills[2].text.includes('Aplicando')))
      await shot('config-rapidas-9-projetar-aplicando', 340)
      await host(quick({ display: { mode: 'clone' } })); await sleep(250)
      r = await read(); console.log('  depois de confirmar, a pílula mostra o modo:', JSON.stringify(r.pills[2].text), ok(r.pills[2].text === 'ProjetarDuplicar' && r.out.length === 0))
      await press('button[aria-label="Projetar"]')
      const marked = await evaluate(`[...document.querySelectorAll('[role="menuitemradio"]')].filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.textContent.trim())`)
      console.log('  Duplicar fica marcada:', JSON.stringify(marked), ok(marked.length === 1 && marked[0] === 'Duplicar'))
      await clearSent(); const same = await center('[role="menuitemradio"]:nth-of-type(2)'); await click(same[0], same[1]); await sleep(300)
      console.log('  escolher o modo que já é o atual não manda nada:', ok((await sent('quickAction')).length === 0))
      await press('[data-part="sheet-host"] button[aria-label="Voltar"]')
      console.log('  ‹ fecha a folha do Projetar:', ok(!(await has('[data-panel-sheet]'))))

      // Sair da aba Note: o host para de ler
      await clearSent(); await clickText('Agora'); await sleep(400)
      const off = await sent('quickWatch')
      console.log('  sair da aba manda quickWatch off:', JSON.stringify(off), ok(off.length === 1 && off[0].on === false))
    },

    // Uma tela só e sem Avell: a energia do Windows ocupa o lugar do Modo Avell, agora no topo do cartão Sistema (à direita); a esquerda só tem o que liga e desliga e tudo continua cabendo. Projetar abre com a explicação e as 4 opções travadas
    async 'config-rapidas-uma-tela'() {
      console.log('== Uma tela só, sem Avell (energia do Windows no lugar do Modo Avell, no cartão Sistema)')
      await openNote({ controls: { ...CONTROLS, avell: null, powerMode: 'balanced' } })
      await host(quick({ hotspot: { on: true, clients: 1 }, display: { available: false, mode: 'internal' } })); await sleep(300)
      const r = await read()
      console.log('  cabe:', JSON.stringify({ out: r.out, overflow: r.overflow, gap: r.cardBottomGap }), ok(r.out.length === 0 && !r.overflow && r.cardBottomGap >= 8))
      await shot('config-rapidas-10-sem-avell', 340)
      const where = await evaluate(`(() => { const left = document.querySelector('[data-part="quick-toggles"]').closest('section'); const p = document.querySelector('[data-part="power"]'); return { leftHasPower: !!left.querySelector('[data-part="power"]'), power: p ? p.textContent.trim() : null, legend: left.innerText.includes('Conexões') } })()`)
      console.log('  energia no cartão Sistema e não na esquerda; legenda "Conexões" na esquerda:', JSON.stringify(where), ok(!where.leftHasPower && !!where.power && where.power.startsWith('Energia') && where.legend))
      await press('button[aria-label="Hotspot: detalhes"]')
      const s = await sheetFit()
      console.log('  folha na coluna da direita:', JSON.stringify(s?.text), ok(s && s.inside && s.inHost))
      await press('[data-part="sheet-host"] button[aria-label="Voltar"]')
      await clearSent(); await press('button[aria-label="Projetar"]')
      const s2 = await sheetFit()
      const dis = await evaluate(`[...document.querySelectorAll('[role="menuitemradio"]')].map((e) => e.disabled)`)
      console.log('  Projetar com uma tela só:', JSON.stringify(s2?.text), ok(s2 && s2.inside && s2.inHost && s2.text.includes('Só uma tela ligada') && dis.length === 4 && dis.every(Boolean)))
      await shot('config-rapidas-12-uma-tela-folha', 340)
      const first = await center('[role="menuitemradio"]'); await click(first[0], first[1]); await sleep(300)
      console.log('  clique nas opções travadas não manda nada:', ok((await sent('quickAction')).length === 0))
      await shot('config-rapidas-11-sem-avell-folha', 340)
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
