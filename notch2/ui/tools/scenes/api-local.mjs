// Cena da API local (Conexões › Comandos de fora): a linha "API local (scripts e atalhos)" em Ajustes › Sobre
// (desligada, ligada, o clique grava `api.enabled` e sem a capacidade a linha some). Slot de preview 59.
// Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS } = ctx

  const VIEW = { w: 900, h: 420 }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const settingsFor = (enabled) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, api: { enabled } })

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, w, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1.5 } })).data, 'base64'))

  async function openAbout(enabled, caps) {
    await setView(VIEW)
    await load({ settings: settingsFor(enabled), sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await sleep(200)
    await click(VIEW.w / 2, 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    const nav = await evaluate(`(() => { const b = [...document.querySelectorAll('${NAV}')].find((e) => e.textContent.trim() === 'Sobre'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!nav) return false
    await click(...nav); await sleep(400)
    return true
  }

  // Nada cortado nem perto da borda do notch dentro da página
  async function check(name) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of document.querySelector('[class*="grid-cols-[120px"]').querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        let clipped = false; for (let p = e.parentElement; p && p !== n; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY)) clipped = true }
        if (!clipped && (r.bottom > nb.bottom - 10 || r.right > nb.right - 10 || r.left < nb.left + 10)) out.push('perto da borda: ' + (e.textContent || e.tagName).trim().slice(0, 40));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    console.log(' ', name, r.length ? '\n    ' + r.join('\n    ') : 'ok')
  }

  // A linha da API (linha compacta: a explicação fica no tooltip): existe? está ligada? o rótulo aparece inteiro?
  const row = () =>
    evaluate(`(() => {
      const el = document.querySelector('[data-setting="about.api"]'); if (!el) return null;
      const sw = el.matches('[role="switch"]') ? el : el.querySelector('[role="switch"]');
      const label = [...el.querySelectorAll('span')].find((s) => s.className.includes('truncate'));
      return { on: sw ? sw.getAttribute('aria-checked') === 'true' : null, text: el.innerText.replace(/\\s+/g, ' ').trim(), tip: el.getAttribute('title') ?? '', cut: label ? label.scrollWidth > label.clientWidth + 1 : null };
    })()`)

  // Quanto o cartão da direita passa da altura (0 = tudo à mostra, sem rolar): "Fechar notch" é a última linha e precisa continuar à vista
  const overflow = () => evaluate(`(() => { const c = document.querySelector('[class*="grid-cols-[120px"] > div section.notch-scroll'); return c ? c.scrollHeight - c.clientHeight : null })()`)

  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)

  return {
    'ajustes-sobre-api': async () => {
      console.log('Ajustes › Sobre › API local')
      if (!(await openAbout(false, { api: true }))) return console.log('  página Sobre não achada')
      await shot('api-sobre-desligada', VIEW.w, VIEW.h); await check('desligada'); console.log('  com a linha: sobra para rolar (px):', await overflow())
      const off = await row()
      console.log('  linha à mostra, desligada, rótulo inteiro e tooltip com a explicação:', ok(off && off.on === false && off.cut === false && /API local \(scripts e atalhos\)/.test(off.text) && /Não abre porta de rede/.test(off.tip)), JSON.stringify(off))

      await clickText('API local (scripts e atalhos)'); await sleep(300)
      const saves = await sent('notchConfigSave')
      console.log('  clique grava api.enabled = true:', ok(saves.length > 0 && saves[saves.length - 1].api?.enabled === true), JSON.stringify(saves[saves.length - 1]?.api))

      await load({ settings: settingsFor(true), sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { api: true } })
      await click(VIEW.w / 2, 20, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(500); await clickText('Sobre'); await sleep(400)
      await shot('api-sobre-ligada', VIEW.w, VIEW.h); await check('ligada')
      const on = await row()
      console.log('  ligada: chave acesa:', ok(on && on.on === true))
      await clickText('API local (scripts e atalhos)'); await sleep(300)
      const saves2 = await sent('notchConfigSave')
      console.log('  clique de novo grava api.enabled = false:', ok(saves2.length > 0 && saves2[saves2.length - 1].api?.enabled === false))

      // sem a capacidade (Linux, pasta insegura): a linha não existe
      if (!(await openAbout(false, { api: false }))) return console.log('  página Sobre não achada (sem capacidade)')
      await shot('api-sobre-sem-capacidade', VIEW.w, VIEW.h); await check('sem a capacidade')
      console.log('  sem a capacidade api: linha escondida:', ok((await row()) === null), '| sobra para rolar (px):', await overflow())
      // host antigo (chave ausente vale true): a linha aparece
      if (!(await openAbout(false, {}))) return console.log('  página Sobre não achada (host antigo)')
      console.log('  host antigo (chave ausente): linha à mostra:', ok((await row()) !== null))
      await resetView()
    },
  }
}
