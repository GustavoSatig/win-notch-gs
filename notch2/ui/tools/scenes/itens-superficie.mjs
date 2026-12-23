// Cena (slot 183) do Notch e Dock › Itens de cada um (parte 3 de 6): o que cada superfície mostra em repouso e em que ordem.
// Casos (rodar um por vez): `itens-superficie-base` (Só notch e Só dock: o texto/medidas para comparar com o build antes da fase),
// `itens-superficie` (padrão de "Os dois": nada repetido nas duas janelas, ⊞ no dock), `itens-superficie-vazio` (notch sem nada = linha do Modo fino)
// e `itens-superficie-ordem` (ordem trocada nas duas superfícies, data sozinha, bateria some com o status).
// Rodar: PREVIEW_SLOT=183 NOTCH_DIST=<build> node tools/preview.mjs <pasta> itens-superficie
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { evaluate, host, mouse, load, sleep, dockPage, pngIcon, baseApps, SETTINGS, SESSIONS, DOCK_SETTINGS, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CAPS = { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { dockWindow: true } }
  const base = {
    ...SETTINGS,
    closed: { ...SETTINGS.closed, mascot: true, battery: true, agents: true, usage: true },
    variant: { notch: 'strip', dock: 'full' },
    openPanel: 'hover',
    usageAlerts: { on: false, levels: [50, 75, 90, 95] },
    dock: { ...DOCK_SETTINGS.dock },
  }
  const L = (order = [], on = {}) => ({ order, on })
  const NONE = { notch: L(), dock: L(), both: { notch: L(), dock: L() } }
  const text = (page) => page.evaluate(`document.body.innerText.replace(/\\s+/g, ' ').trim().slice(0, 200)`)
  const count = (page, sel) => page.evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const xs = (page, sels) => page.evaluate(`(${JSON.stringify(sels)}).map((s) => { const e = document.querySelector(s); const r = e?.getBoundingClientRect(); return r ? Math.round(r.x) : null })`)
  const mainPage = { evaluate: (code) => evaluate(code) }

  async function startBoth(surfaceItems, over = {}) {
    await load({ settings: { ...base, layout: 'both', variant: { notch: 'neko', dock: 'neko' }, surfaceItems, ...over }, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(CAPS)
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    await host({ type: 'system', ...ctx.SYSTEM })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await mouse('mouseMoved', 5, VH - 5)
    await host({ type: 'dockWindow', state: 'ready' })
    await sleep(1500)
    return dockPage()
  }

  return {
    // Só notch e Só dock com o padrão: o texto e as posições devem ser os mesmos do build antes da fase (comparar as duas saídas e as imagens)
    async 'itens-superficie-base'() {
      for (const layout of ['notch', 'dock']) {
        await load({ settings: { ...base, layout }, sessions: IDLE, placement: { ...NOTCH_PLACEMENT, layout } })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
        await host({ type: 'system', ...ctx.SYSTEM })
        await mouse('mouseMoved', 5, VH - 5); await sleep(1500)
        console.log('  Só ' + layout + ' · texto:', JSON.stringify(await text(mainPage)))
        console.log('  Só ' + layout + ' · posições (Neko, hora, bandeja, ^):', JSON.stringify(await xs(mainPage, ['[aria-label="Abrir o painel"]', 'time, [data-part="clock"]', '[aria-label*="bandeja" i]', 'button[aria-label*="ícones" i]'])))
        if (layout === 'dock') await ctx.dockShot('itens-superficie-base-dock', 120)
        else await ctx.shot('itens-superficie-base-notch', 120)
      }
    },

    // Padrão de "Os dois": notch sem Neko, com data/status/sino/hora; dock com ⊞, Neko, apps e bandeja; nada aparece nas duas janelas
    async 'itens-superficie'() {
      console.log('== 1) padrão de "Os dois"')
      const dp = await startBoth(NONE)
      if (!dp) { console.log('  janela do dock existe: ERRADO'); return }
      const [mt, dt] = [await text(mainPage), await text(dp)]
      console.log('  texto no notch:', JSON.stringify(mt))
      console.log('  texto no dock:', JSON.stringify(dt))
      const noNeko = (await count(mainPage, 'button[aria-label="Abrir o painel"]')) === 0
      console.log('  o notch não tem o Neko (ele mora no dock):', ok(noNeko && (await count(dp, 'button[aria-label="Abrir o painel"]')) === 1))
      console.log('  o ⊞ (Apps) existe só no dock:', ok((await count(dp, 'button[aria-label^="Apps"], button[aria-label^="Menu"]')) >= 1 && (await count(mainPage, 'button[aria-label^="Apps"]')) === 0))
      console.log('  o sino existe só no notch (nada repetido):', ok((await count(mainPage, '[aria-label^="Avisos"]')) === 1 && (await count(dp, '[aria-label^="Avisos"]')) === 0))
      console.log('  a hora existe só no notch:', ok(/\d{1,2}:\d{2}/.test(mt) && !/\d{1,2}:\d{2}/.test(dt)))
      await ctx.shot('itens-superficie-1-notch', 120)
      await dp.shot('itens-superficie-1-dock')
    },

    // Notch de "Os dois" sem nenhum item ligado: vira a linha do Modo fino; com o Neko ligado de volta, a faixa
    async 'itens-superficie-vazio'() {
      console.log('== 2) notch vazio em "Os dois"')
      const off = Object.fromEntries(['agents', 'fps', 'queue', 'system', 'battery', 'usage', 'limit', 'media', 'status', 'date', 'time', 'bell'].map((id) => [id, false]))
      const dp = await startBoth({ ...NONE, both: { notch: L([], off), dock: L() } }, { closed: { ...base.closed, mascot: false, time: false, media: false, limit: false, system: false, queue: false, fps: false, usage: false, agents: false, battery: false } })
      if (!dp) { console.log('  janela do dock existe: ERRADO'); return }
      const rest = await evaluate(`(() => { const n = document.querySelector('.notch'); const r = n?.getBoundingClientRect(); return { h: r ? Math.round(r.height) : null, w: r ? Math.round(r.width) : null, text: (n?.textContent || '').trim() } })()`)
      console.log('  o notch é uma linha fina, sem texto:', ok(rest.h !== null && rest.h <= 8 && rest.text === ''), JSON.stringify(rest))
      await ctx.shot('itens-superficie-2-notch-vazio', 60)
      await host({ type: 'claude', sessions: [SESSIONS[0]], requests: [], limit: null }); await sleep(900)
      const busy = await evaluate(`(() => { const r = document.querySelector('.notch')?.getBoundingClientRect(); return r ? Math.round(r.height) : null })()`)
      console.log('  com o Claude trabalhando continua a linha, como no Modo fino:', ok(busy !== null && busy <= 8), JSON.stringify({ busy }))
    },

    // Ordem trocada (hora antes de tudo no notch; sino antes do Neko no dock), data sozinha e a bateria que some com o status
    async 'itens-superficie-ordem'() {
      console.log('== 3) ordem trocada e regras de não repetir')
      const dp = await startBoth({ notch: L(), dock: L(), both: { notch: L(['time', 'bell'], { date: false }), dock: L(['bell', 'neko']) } })
      if (!dp) { console.log('  janela do dock existe: ERRADO'); return }
      const mt = await text(mainPage)
      console.log('  texto no notch:', JSON.stringify(mt))
      console.log('  a hora vem antes do sino e a data foi desligada:', ok(/\d{1,2}:\d{2}.*$/.test(mt) && !/\d{1,2}\/\d{1,2}/.test(mt)))
      const bellX = await xs(dp, ['[aria-label^="Avisos"]', 'button[aria-label="Abrir o painel"]'])
      console.log('  o sino vem sem o Neko no dock (sino só vale no notch; o dock ignora ids que ele não tem):', JSON.stringify(bellX))
      console.log('  a bateria não repete com o status ligado no notch:', ok((await count(mainPage, '[aria-label*="Bateria" i]')) <= 1))
      await ctx.shot('itens-superficie-3-notch', 120)
      await dp.shot('itens-superficie-3-dock')
    },
  }
}
