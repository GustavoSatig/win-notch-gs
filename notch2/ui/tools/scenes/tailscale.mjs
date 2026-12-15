// Cenas do preview: Conexões › Ligar e desligar o Tailscale pelo notch. PREVIEW_SLOT=75.
// O preview não tem host: a cena manda a mensagem tailscale (e quick/phone) e confere o que a interface mostra e o que ela manda de volta
// (tailscaleWatch, tailscaleSet). Chave na fileira da aba Note (Conectado, Desconectado, Entrar pelo app, Outro usuário, Conectando, Aguarde),
// confirmação ao desligar com o celular ligado (folha "Desligar o Tailscale" na coluna da direita, por cima do cartão Sistema; Esc, ‹ e Cancelar fecham),
// e a linha "Tailscale nesta máquina" em Ajustes › Celular (com a ponte e sem ela).
// Uso: PREVIEW_SLOT=75 node tools/preview.mjs <pasta> tailscale-rapidas,tailscale-ajustes
export default function scenes(ctx) {
  const { evaluate, host, click, clickText, shot, sleep, load, hoverOpen, CONTROLS, call, SETTINGS } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const press = async (sel) => { const at = await center(sel); if (!at) { console.log('  não achei:', sel); return false } await click(at[0], at[1]); await sleep(300); return true }
  const CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, phone: true } }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const ts = (state, reason = null) => ({ type: 'tailscale', available: true, state, reason })
  const PHONE_ON = { type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [] } }
  const PHONE_OFF = { type: 'phone', available: false, reason: 'off', state: null }

  // A linha da chave na aba Note: texto, aceso, travado, altura e se algo passa do cartão
  const readRow = () =>
    evaluate(`(() => {
      const row = document.querySelector('[data-part="tailscale-toggle"]'); if (!row) return null;
      const b = row.querySelector(':scope > button'); const card = row.closest('section').getBoundingClientRect(); const out = [];
      for (const e of row.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > card.right + 0.5 || r.left < card.left - 0.5) out.push('fora do cartão: ' + (e.textContent || e.tagName).trim().slice(0, 30)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      return { text: b.textContent.trim(), on: b.className.includes('bg-white/90'), disabled: b.disabled, h: Math.round(b.getBoundingClientRect().height), title: b.title, out };
    })()`)

  async function openNote(phoneMessage) {
    await load()
    await host({ type: 'capabilities', ...CAPS })
    await host(phoneMessage)
    await hoverOpen(); await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...CONTROLS })
    await host(quick)
    await sleep(250)
  }

  return {
    // Fileira da aba Note
    async 'tailscale-rapidas'() {
      console.log('== Windows, aba Note, celular desligado')
      await openNote(PHONE_OFF)
      const watch = await sent('tailscaleWatch')
      console.log('  tailscaleWatch on ao abrir a aba:', JSON.stringify(watch), ok(watch.length === 1 && watch[0].on === true))
      console.log('  sem estado do host: chave travada:', ok((await readRow())?.disabled === true))

      await host(ts('stopped')); await sleep(250)
      let r = await readRow()
      console.log('  desconectado:', JSON.stringify([r.text, r.on, r.disabled, r.h]), ok(r.text === 'TailscaleDesconectado' && !r.on && !r.disabled && r.h === 30))
      await shot('tailscale-1-desconectado', 340)
      await clearSent(); await press('[data-part="tailscale-toggle"] > button')
      const on = await sent('tailscaleSet')
      console.log('  clique liga:', JSON.stringify(on), ok(on.length === 1 && on[0].on === true))

      await host(ts('busy')); await sleep(250)
      r = await readRow()
      console.log('  aguarde: travada e girando:', ok(r.disabled && (await has('[data-part="tailscale-toggle"] .animate-spin'))), JSON.stringify(r.text))
      await host(ts('starting')); await sleep(250)
      console.log('  conectando: travada:', ok((await readRow()).disabled))

      await host(ts('running')); await sleep(250)
      r = await readRow()
      console.log('  conectado:', JSON.stringify([r.text, r.on, r.disabled]), ok(r.text === 'TailscaleConectado' && r.on && !r.disabled))
      console.log('  nada passa do cartão:', JSON.stringify(r.out), ok(r.out.length === 0))
      await shot('tailscale-2-conectado', 340)
      await clearSent(); await press('[data-part="tailscale-toggle"] > button')
      const off = await sent('tailscaleSet')
      console.log('  celular desligado: clique desliga direto:', JSON.stringify(off), ok(off.length === 1 && off[0].on === false && !(await has('[role="alertdialog"]'))))

      console.log('== celular ligado: desligar pede confirmação')
      await host(PHONE_ON); await host(ts('running')); await sleep(250)
      await clearSent(); await press('[data-part="tailscale-toggle"] > button')
      console.log('  aviso na tela:', ok((await has('[role="alertdialog"]')) && (await evaluate(`document.querySelector('[role="alertdialog"]').textContent.includes('O celular deixa de alcançar este PC')`)) && (await sent('tailscaleSet')).length === 0))
      console.log('  a confirmação é uma folha na coluna da direita, com o título da folha:', ok((await has('[data-part="sheet-host"] [data-panel-sheet] [role="alertdialog"]')) && (await evaluate(`document.querySelector('[data-panel-sheet] p')?.textContent.trim() === 'Desligar o Tailscale'`))))
      await shot('tailscale-3-confirmar', 340)
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(250)
      console.log('  Esc fecha só a confirmação (o painel continua e nada é mandado):', ok(!(await has('[role="alertdialog"]')) && (await has('[data-part="tailscale-toggle"]')) && (await sent('tailscaleSet')).length === 0))
      await press('[data-part="tailscale-toggle"] > button')
      await clickText('Cancelar', '[role="alertdialog"] button'); await sleep(250)
      console.log('  Cancelar fecha e não manda nada:', ok(!(await has('[role="alertdialog"]')) && (await sent('tailscaleSet')).length === 0))
      await press('[data-part="tailscale-toggle"] > button')
      await clickText('Desligar', '[role="alertdialog"] button'); await sleep(250)
      const confirmed = await sent('tailscaleSet')
      console.log('  Desligar manda tailscaleSet off:', JSON.stringify(confirmed), ok(confirmed.length === 1 && confirmed[0].on === false))
      await press('[data-part="tailscale-toggle"] > button')
      await host(ts('stopped')); await sleep(250)
      console.log('  o estado mudou: a confirmação some:', ok(!(await has('[role="alertdialog"]'))))

      console.log('== sem login e outro usuário')
      await host(ts('needsLogin')); await sleep(250)
      r = await readRow(); console.log('  entrar pelo app: travada, com a dica:', JSON.stringify([r.text, r.disabled]), ok(r.disabled && /Entrar pelo app/.test(r.text) && /abra o app do Tailscale/.test(r.title)))
      await shot('tailscale-4-entrar-pelo-app', 340)
      await host(ts('stopped', 'otherUser')); await sleep(250)
      r = await readRow(); console.log('  outro usuário:', JSON.stringify([r.text, r.disabled]), ok(r.disabled && /Outro usuário/.test(r.text) && /Outro usuário do Windows controla o Tailscale/.test(r.title)))
      await shot('tailscale-5-outro-usuario', 340)
      await host(ts('error', 'timeout')); await sleep(250)
      r = await readRow(); console.log('  erro por tempo: dá para tentar de novo:', JSON.stringify([r.text, r.disabled]), ok(!r.disabled))

      console.log('== sem tailscale.exe (capacidade falsa): sem a chave')
      await host({ type: 'capabilities', ...CAPS, caps: { ...CAPS.caps, tailscale: false } }); await sleep(250)
      console.log('  chave some:', ok(!(await has('[data-part="tailscale-toggle"]'))))
      await sleep(100)
      const watchOff = await sent('tailscaleWatch')
      console.log('  watch desligado quando a chave sai:', JSON.stringify(watchOff.map((m) => m.on)), ok(watchOff[watchOff.length - 1]?.on === false))
    },

    // Ajustes › Celular: a linha "Tailscale nesta máquina"
    async 'tailscale-ajustes'() {
      const openPage = async (caps) => {
        await load({ settings: { ...SETTINGS, phone: { enabled: false } } })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
        await sleep(200)
        await click(450, 20, 'right'); await sleep(500)
        await clickText('Ajustes'); await sleep(500)
        await clickText('Celular'); await sleep(400)
      }
      const rowText = () => evaluate(`document.querySelector('[data-setting="phone.tailscale"]')?.innerText ?? null`)
      console.log('== com a ponte do celular')
      await openPage({ phone: true, tailscale: true })
      await host(PHONE_OFF); await host(ts('running')); await sleep(300)
      console.log('  linha visível e conectado:', ok(/Tailscale nesta máquina/.test((await rowText()) ?? '') && /Conectado/.test((await rowText()) ?? '')))
      await shot('tailscale-6-ajustes-conectado', 420)
      await clearSent(); await press('[data-setting="phone.tailscale"] button[role="switch"]')
      const a = await sent('tailscaleSet')
      console.log('  chave desliga direto com o celular desligado:', JSON.stringify(a), ok(a.length === 1 && a[0].on === false))
      await host(PHONE_ON); await host(ts('running')); await sleep(250)
      await clearSent(); await press('[data-setting="phone.tailscale"] button[role="switch"]')
      console.log('  com o celular ligado: confirma antes:', ok((await has('[role="alertdialog"]')) && (await sent('tailscaleSet')).length === 0))
      await shot('tailscale-7-ajustes-confirmar', 420)
      await host(ts('needsLogin')); await sleep(250)
      console.log('  sem login: orienta a entrar pelo app:', ok(/abra o app do Tailscale/.test((await rowText()) ?? '')))

      console.log('== sem a ponte (sem node): só a chave do Tailscale')
      await openPage({ phone: false, tailscale: true })
      await host(ts('stopped')); await sleep(300)
      console.log('  página Celular continua e mostra a linha:', ok(/Tailscale nesta máquina/.test((await rowText()) ?? '')), ok(!(await evaluate(`document.body.innerText.includes('Conectar celular')`))))
      await shot('tailscale-8-ajustes-sem-ponte', 420)

      console.log('== sem nenhum dos dois: a página Celular some')
      await load({ settings: { ...SETTINGS, phone: { enabled: false } } })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: false, tailscale: false } })
      await click(450, 20, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(500)
      console.log('  sem entrada Celular na coluna:', ok(!(await evaluate(`[...document.querySelectorAll('nav button')].some((b) => b.textContent.trim() === 'Celular')`))))
      void call
    },
  }
}
