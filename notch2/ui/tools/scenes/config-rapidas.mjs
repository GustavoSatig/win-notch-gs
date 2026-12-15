// Cenas do preview: Configurações rápidas › Hotspot na fileira "Conexões" da aba Note. PREVIEW_SLOT=69.
// O preview não tem host: a cena manda a mensagem quick (e hotspotPassword) e confere o que a interface faz e o que ela manda de volta
// (quickWatch, quickAction, hotspotPassword). Hotspot desligado, ocupado, ligado com 2 clientes, com motivo e com a senha (só a pedido, some ao fechar);
// a folha abre na coluna da direita (PanelSheet) e fecha com ‹, Esc, a mesma seta e outra folha; Modo avião e Projetar não existem mais na tela; Linux sem a fileira; cabe na altura do painel (com Avell e sem).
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
      console.log('  antes de o host responder: o Hotspot fica travado:', JSON.stringify(r?.pills.map((p) => [p.label, p.disabled])), ok(r && r.pills.length === 1 && r.pills[0].disabled))

      await host(quick()); await sleep(300)
      r = await read()
      console.log('  só o Hotspot (sem Tailscale nem VPN):', JSON.stringify(r.pills.map((p) => p.text)), ok(JSON.stringify(r.pills.map((p) => p.text)) === JSON.stringify(['Hotspot'])))
      console.log('  Modo avião e Projetar não existem mais:', ok(!(await has('button[aria-label="Modo avião"]')) && !(await has('button[aria-label="Projetar"]')) && !(await evaluate(`document.body.innerText.includes('Projetar') || document.body.innerText.includes('Modo avião')`))))
      console.log('  altura da pílula 30 px:', JSON.stringify(r.pills.map((p) => p.h)), ok(r.pills.every((p) => p.h === 30)))
      console.log('  nada passa do cartão nem do painel:', JSON.stringify({ out: r.out, overflow: r.overflow, gap: r.cardBottomGap }), ok(r.out.length === 0 && !r.overflow && r.cardBottomGap >= 8))
      await shot('config-rapidas-1-desligado', 340)

      // Hotspot: ligar (ocupado) e ligado com 2 de 8
      await clearSent(); await press('button[aria-label="Hotspot"]')
      const h = await sent('quickAction')
      console.log('  clique no Hotspot:', JSON.stringify(h), ok(h.length === 1 && h[0].action === 'hotspot' && h[0].on === true))
      r = await read(); console.log('  ocupado na hora (botão travado, ícone girando):', ok(r.pills[0].disabled && r.pills[0].on))
      console.log('  ícone girando:', ok(await has('[data-part="quick-toggles"] .animate-spin')))
      await shot('config-rapidas-3-hotspot-ocupado', 340)
      await host(quick({ hotspot: { on: true, clients: 2 } })); await sleep(300)
      r = await read(); console.log('  ligado, 2/8:', JSON.stringify(r.pills[0].text), ok(r.pills[0].on && r.pills[0].text === 'Hotspot2/8'))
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
        console.log('  motivo', reason + ':', 'botão ' + (r.pills[0].disabled ? 'desligado' : 'livre'), '| dica:', JSON.stringify(title), ok(r.pills[0].disabled === !enabled && title.includes(text)))
        await press('button[aria-label="Hotspot: detalhes"]')
        s = await sheetFit()
        console.log('    folha:', ok(s && s.inside && s.inHost && s.text.includes(text)), JSON.stringify(s?.text))
        if (reason === 'noInternet') await shot('config-rapidas-7-hotspot-sem-internet', 340)
        await key('Escape'); await sleep(200)
      }
      await host(quick()); await sleep(200)

      // O avião e a projeção continuam na mensagem do host, mas a tela ignora: nada muda na fileira nem no que é mandado
      await clearSent()
      await host(quick({ airplane: { on: true }, display: { available: false, mode: 'internal' } })); await sleep(250)
      r = await read()
      console.log('  avião ligado e uma tela só no host: a fileira não muda:', JSON.stringify(r.pills.map((p) => p.text)), ok(r.pills.length === 1 && (await sent('quickAction')).length === 0))

      // Sair da aba Note: o host para de ler
      await clearSent(); await clickText('Agora'); await sleep(400)
      const off = await sent('quickWatch')
      console.log('  sair da aba manda quickWatch off:', JSON.stringify(off), ok(off.length === 1 && off[0].on === false))
    },

    // Sem Avell: a linha de energia do Windows ocupa o lugar do Modo Avell e tudo continua cabendo
    async 'config-rapidas-uma-tela'() {
      console.log('== Sem Avell (energia do Windows no lugar do Modo Avell)')
      await openNote({ controls: { ...CONTROLS, avell: null, powerMode: 'balanced' } })
      await host(quick({ hotspot: { on: true, clients: 1 } })); await sleep(300)
      const r = await read()
      console.log('  cabe:', JSON.stringify({ out: r.out, overflow: r.overflow, gap: r.cardBottomGap }), ok(r.out.length === 0 && !r.overflow && r.cardBottomGap >= 8))
      await shot('config-rapidas-10-sem-avell', 340)
      await press('button[aria-label="Hotspot: detalhes"]')
      const s = await sheetFit()
      console.log('  folha na coluna da direita:', JSON.stringify(s?.text), ok(s && s.inside && s.inHost))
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
