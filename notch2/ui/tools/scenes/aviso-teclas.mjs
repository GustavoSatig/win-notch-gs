// Cenas do aviso das teclas de volume e mudo (Som e brilho › Aviso próprio das teclas). PREVIEW_SLOT=64.
// O preview não tem host: a cena manda a mensagem keyOsd e confere o que a interface faz: barra com ícone, número ou "Mudo", cabendo no cartão;
// some depois de ~1,5 s; tecla repetida reinicia o tempo; área clicável (bounds) cobre o cartão; nada anima em loop com o aviso parado.
// Modo Notch (faixa fechada) e Modo Dock (cartão em cima do dock); temas Padrão e Floresta; volume 40, 100, 0 e mudo.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VH, evaluate, host, shot, shotBottom, sleep, load, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

  const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
  const THEMES = {
    padrao: side('#191923', '#060609', true, { on: true, color: 'mood', width: 1 }, { on: true, color: 'mood', strength: 'medium' }),
    floresta: side('#132219', '#050A07', true, { on: true, color: 'mood', width: 1 }, { on: true, color: 'mood', strength: 'medium' }),
  }
  const style = (s) => ({ dockSameAsNotch: true, notch: s, dock: s })
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const IDLE = [SESSIONS[1]]
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const osd = (kind, value, muted = false) => host({ type: 'keyOsd', kind, value, muted })
  const read = () =>
    evaluate(`(() => {
      const el = document.querySelector('[data-key-osd]'); if (!el) return null;
      const card = el.closest('.notch'); const nb = card.getBoundingClientRect(); const er = el.getBoundingClientRect();
      const text = el.querySelector('span:last-child'); const fill = el.querySelector('.rounded-full > .rounded-full');
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      const out = [];
      for (const e of el.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5 || r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('fora do cartão: ' + e.tagName) }
      return { kind: el.dataset.keyOsd, text: text.textContent.trim(), fill: fill ? fill.style.width : null, w: Math.round(nb.width), h: Math.round(nb.height), x: nb.x, y: nb.y, out, b: b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null, anims: card.getAnimations ? card.getAnimations().length : 0 };
    })()`)
  const covers = (r) => Boolean(r.b) && r.b.x <= r.x + 1 && r.b.y <= r.y + 1 && r.b.x + r.b.w >= r.x + r.w - 1 && r.b.y + r.b.h >= r.y + r.h - 1

  async function notchScene(themeName) {
    console.log('== Modo Notch, tema ' + themeName)
    await load({ settings: { ...SETTINGS, style: style(THEMES[themeName]) }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { keyOsd: true } })
    await sleep(500)
    await osd('volume', 40); await sleep(600)
    let r = await read()
    console.log('  volume 40:', JSON.stringify({ text: r?.text, fill: r?.fill, w: r?.w, h: r?.h }), ok(r && r.text === '40' && r.fill === '40%' && r.kind === 'volume'))
    console.log('  cabe no cartão:', ok(r && r.out.length === 0), '| área clicável cobre o cartão:', ok(r && covers(r)))
    await shot('aviso-teclas-notch-' + themeName + '-40', 100)
    await osd('volume', 100); await sleep(400)
    r = await read(); console.log('  volume 100:', r?.text, r?.fill, ok(r && r.text === '100' && r.fill === '100%'))
    await shot('aviso-teclas-notch-' + themeName + '-100', 100)
    await osd('volume', 0); await sleep(400)
    r = await read(); console.log('  volume 0:', r?.text, r?.fill, ok(r && r.text === '0' && r.fill === '0%'))
    await osd('mute', 40, true); await sleep(400)
    r = await read(); console.log('  mudo:', r?.kind, r?.text, r?.fill, ok(r && r.kind === 'mute' && r.text === 'Mudo' && r.fill === '0%'))
    await shot('aviso-teclas-notch-' + themeName + '-mudo', 100)
    // some sozinho ~1,5 s depois da última tecla
    await sleep(1900)
    r = await read(); console.log('  some depois de 1,5 s:', ok(r === null))
    // tecla segurada: mensagens a cada 400 ms mantêm o aviso; depois some
    for (let i = 0; i < 5; i++) { await osd('volume', 40 + i * 2); await sleep(400) }
    r = await read(); console.log('  tecla segurada por 2 s: ainda na tela', ok(r !== null), r?.text)
    await sleep(1900)
    r = await read(); console.log('  e some depois de soltar:', ok(r === null))
    // nada anima em loop com o aviso parado
    await osd('volume', 60); await sleep(900)
    r = await read(); console.log('  animações em andamento com o aviso parado:', r?.anims, ok(r && r.anims === 0))
    // pedido de permissão do Claude tem prioridade (o aviso espera)
    await host({ type: 'claude', sessions: IDLE, requests: [{ id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build', tipo: 'bash', criado: new Date().toISOString() }], limit: null })
    await osd('volume', 70); await sleep(600)
    r = await read(); console.log('  com pedido de permissão na tela: o aviso não toma o lugar', ok(r === null))
    await host({ type: 'claude', sessions: IDLE, requests: [], limit: null })
  }

  async function dockScene(themeName) {
    console.log('== Modo Dock, tema ' + themeName)
    await dockLoad({ settings: { ...DOCK_SETTINGS, style: style(THEMES[themeName]) }, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { keyOsd: true } })
    await sleep(400)
    await osd('volume', 40); await sleep(700)
    let r = await read()
    console.log('  volume 40 em cima do dock:', JSON.stringify({ text: r?.text, w: r?.w, h: r?.h, y: r ? Math.round(r.y) : null }), ok(r && r.text === '40'))
    console.log('  cabe no cartão:', ok(r && r.out.length === 0))
    await shotBottom('aviso-teclas-dock-' + themeName + '-40', 180)
    await osd('mute', 40, true); await sleep(500)
    r = await read(); console.log('  mudo:', r?.text, ok(r && r.text === 'Mudo'))
    await shotBottom('aviso-teclas-dock-' + themeName + '-mudo', 180)
    await sleep(1900)
    r = await read(); console.log('  some e o dock volta:', ok(r === null), '| notch ainda na tela:', ok(await evaluate(`!!document.querySelector('.notch')`)))
  }

  return {
    'aviso-teclas': async () => {
      for (const t of ['padrao', 'floresta']) await notchScene(t)
      for (const t of ['padrao', 'floresta']) await dockScene(t)
    },
    'aviso-teclas-ajustes': async () => {
      // Ajustes › Teclado: a linha "Teclas de volume" só existe com a capacidade keyOsd
      await load({ settings: SETTINGS, placement: NOTCH_PLACEMENT, sessions: IDLE })
      for (const withCap of [true, false]) {
        await host({ type: 'capabilities', platform: withCap ? 'windows' : 'linux', shell: 'wpf-webview2', hostVersion: 'preview', caps: { keyOsd: withCap } })
        await sleep(300)
        const has = await evaluate(`!!document.querySelector('[data-setting="keys.volume"]')`)
        console.log('  capacidade keyOsd ' + withCap + ': linha nos Ajustes (se a página estiver aberta)', has)
      }
      void VH
    },
  }
}
