// Cena (slot 181) do Notch e Dock › As duas janelas (parte 1 de 6): modo "Os dois" (layout 'both'): a faixa do notch na página principal e o dock
// numa segunda janela (popup aberto por window.open('', 'notch-dock')). Casos: as duas superfícies, a área clicável de cada uma (bounds com e sem
// `surface`), o clique no dock, o Neko do dock abrindo o painel no notch, recarga da página, troca de modo (Só notch, Só dock, Os dois), sem
// capacidade e sem janela do host (nada abre; nunca esconder a barra do Windows: só depois do dockWindowOpened).
// Rodar: PREVIEW_SLOT=181 node tools/preview.mjs <pasta> janela-dupla (precisa do build: NOTCH_DIST aponta para ele)
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { evaluate, host, mouse, click, load, sleep, dockPage, pngIcon, baseApps, SETTINGS, SESSIONS, DOCK_SETTINGS, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CAPS = (dockWindow) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: dockWindow ? { dockWindow: true } : {} })
  const settings = (layout) => ({
    ...SETTINGS,
    layout,
    variant: { notch: layout === 'both' ? 'neko' : 'strip', dock: layout === 'both' ? 'neko' : 'full' }, // em "Os dois" as variantes salvas não valem (faixa e dock completo)
    openPanel: 'hover',
    usageAlerts: { on: false, levels: [50, 75, 90, 95] },
    dock: { ...DOCK_SETTINGS.dock },
  })
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')

  async function start(layout, { dockWindow = true, ready = true } = {}) {
    await load({ settings: settings(layout), sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(CAPS(dockWindow))
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await mouse('mouseMoved', 5, VH - 5)
    if (ready) await host({ type: 'dockWindow', state: 'ready' })
    await sleep(900)
  }

  // O que a página principal tem: um .notch (a faixa) e, nela, nada do dock
  const mainProbe = () =>
    evaluate(`(() => ({
      notches: document.querySelectorAll('.notch').length,
      dockBase: document.querySelectorAll('[data-part="base"]').length,
      open: document.querySelector('.notch')?.getAttribute('data-open') === 'true',
      strip: Boolean(document.querySelector('.notch [aria-label="Abrir o painel"]')) === false,
    }))()`)
  // O que a janela do dock tem: a base do dock, os ícones, o CSS aplicado, o fundo transparente
  const dockProbe = (dp) =>
    dp.evaluate(`(() => {
      const base = document.querySelector('.notch[data-part="base"]');
      const r = base?.getBoundingClientRect();
      const root = document.getElementById('root');
      return {
        bases: document.querySelectorAll('.notch[data-part="base"]').length,
        apps: document.querySelectorAll('button[aria-label^="Claude"], button[aria-label^="Visual Studio"], button[aria-label^="Calculator"]').length,
        w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0,
        bottomGap: r ? Math.round(innerHeight - r.bottom) : null, centered: r ? Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 2 : false,
        css: r ? getComputedStyle(base).backgroundColor !== 'rgba(0, 0, 0, 0)' || getComputedStyle(base).borderRadius !== '0px' : false,
        bodyBg: getComputedStyle(document.body).backgroundColor, rootH: root ? Math.round(root.getBoundingClientRect().height) : 0,
        doctype: document.compatMode, lang: document.documentElement.lang, motion: document.documentElement.dataset.motion ?? null,
        sheets: document.styleSheets.length, head: [...document.head.children].map((e) => e.tagName).join(','),
      };
    })()`)

  return {
    async 'janela-dupla'() {
      // 1) "Os dois" com a capacidade e o host pedindo: abre a janela, responde ok e desenha o dock lá
      console.log('== 1) Os dois: faixa na página principal, dock na segunda janela')
      await start('both')
      const mp = await mainProbe()
      console.log('  principal: uma caixa (a faixa), sem dock:', ok(mp.notches === 1 && mp.dockBase === 0), JSON.stringify(mp))
      const opened = await sent('dockWindowOpened')
      console.log('  dockWindowOpened ok:true (uma vez ou mais, nenhum false):', ok(opened.length >= 1 && opened.every((m) => m.ok === true)), JSON.stringify(opened))
      let dp = await dockPage()
      console.log('  janela do dock existe:', ok(Boolean(dp)))
      if (!dp) return
      await sleep(900) // a largura do dock anima até o tamanho final
      let d = await dockProbe(dp)
      console.log('  dock: uma base, com apps, CSS aplicado, centrado e encostado embaixo:', ok(d.bases === 1 && d.apps >= 2 && d.css && d.centered && d.bottomGap >= 0 && d.bottomGap <= 8), JSON.stringify(d))
      console.log('  fundo transparente e #root com altura (a folha de estilo carregou):', ok(d.bodyBg === 'rgba(0, 0, 0, 0)' && d.rootH > 300))
      console.log('  documento em modo padrão (<!doctype>):', ok(d.doctype === 'CSS1Compat'), d.doctype)
      await dp.shot('janela-dupla-1-dock')
      await ctx.shot('janela-dupla-1-notch', 90)

      // 2) Área clicável de cada janela: a principal sem `surface`; a do dock com `surface: 'dock'` e retângulos
      console.log('== 2) áreas clicáveis')
      const bounds = await sent('bounds')
      const mainB = bounds.filter((b) => !b.surface)
      const dockB = bounds.filter((b) => b.surface === 'dock')
      console.log('  bounds da principal (sem surface), sem rects:', ok(mainB.length >= 1 && mainB.every((b) => !b.rects)), mainB.length)
      const lastDock = dockB[dockB.length - 1]
      console.log('  bounds do dock (surface dock), com rects na base da janela:', ok(Boolean(lastDock) && Array.isArray(lastDock.rects) && lastDock.rects.length >= 1 && lastDock.y + lastDock.h === 420), JSON.stringify(lastDock))
      console.log('  nenhum bounds com surface "notch" (a principal nunca manda):', ok(!bounds.some((b) => b.surface === 'notch')))

      // 3) Clicar num app do dock manda dockClick (o dock funciona na segunda janela)
      console.log('== 3) clique no dock')
      await clearSent()
      const pos = await dp.evaluate(`(() => { const b = document.querySelector('button[aria-label^="Calculator"]'); const r = b?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null })()`)
      if (pos) { await dp.click(pos[0], pos[1]); await sleep(500) }
      const clicks = [...(await sent('dockClick')), ...(await sent('dockLaunch'))]
      console.log('  clicar no app manda dockClick ou dockLaunch:', ok(Boolean(pos) && clicks.length >= 1), JSON.stringify(clicks))

      // 4) O Neko do dock abre o painel NO DOCK (a janela em que se clicou; desde a parte 2)
      console.log('== 4) o Neko do dock abre o painel no dock')
      const neko = await dp.evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); const r = b?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null })()`)
      if (neko) { await dp.click(neko[0], neko[1]); await sleep(900) }
      const mo = await mainProbe()
      console.log('  painel aberto na janela do dock (um cartão aberto), a principal sem painel:', ok(Boolean(neko) && !mo.open && (await dp.evaluate(`document.querySelectorAll('.notch[data-part="card"][data-open="true"]').length`)) === 1), JSON.stringify(mo))
      d = await dockProbe(dp)
      console.log('  e o dock continua lá, com uma base só:', ok(d.bases === 1))
      await dp.shot('janela-dupla-4-painel')
      await mouse('mouseMoved', 5, VH - 5); await dp.mouse('mouseMoved', 5, 5); await sleep(800)

      // 5) Recarregar a página: a janela do dock continua aberta (nome fixo); o host manda ready de novo e tudo volta sem duplicar
      console.log('== 5) recarga da página')
      await start('both')
      const dp2 = await dockPage()
      d = dp2 ? await dockProbe(dp2) : null
      console.log('  a mesma janela é reencontrada, com uma base só (sem sobras da página anterior):', ok(Boolean(dp2) && dp2.id === dp.id && d.bases === 1), JSON.stringify(d))
      console.log('  dockWindowOpened ok de novo:', ok((await sent('dockWindowOpened')).some((m) => m.ok === true)))
      dp = dp2

      // 6) Trocar de modo: Só notch (o host manda off), depois Só dock, depois Os dois outra vez
      console.log('== 6) troca de modo')
      await host({ type: 'notchConfig', ...settings('notch') })
      await host({ type: 'dockWindow', state: 'off' })
      await sleep(600)
      d = await dockProbe(dp)
      console.log('  Só notch: a janela do dock fica sem nada desenhado:', ok(d.bases === 0), JSON.stringify({ bases: d.bases }))
      console.log('  Só notch: a principal continua com a faixa, uma caixa:', ok((await mainProbe()).notches === 1))
      await clearSent()
      await host({ type: 'notchConfig', ...settings('both') })
      await host({ type: 'dockWindow', state: 'ready' })
      await sleep(900)
      d = await dockProbe(dp)
      console.log('  Os dois de novo: o dock volta, uma base só:', ok(d.bases === 1), JSON.stringify({ bases: d.bases }))
      console.log('  e responde dockWindowOpened ok:', ok((await sent('dockWindowOpened')).some((m) => m.ok === true)))

      // 7) Só notch e Só dock com a capacidade ligada: a segunda janela nem é pedida, e nenhuma área sai com surface
      for (const layout of ['notch', 'dock']) {
        console.log(`== 7) Só ${layout}: nada de segunda janela`)
        const placement = layout === 'dock' ? { ...ctx.DOCK_PLACEMENT } : NOTCH_PLACEMENT
        await load({ settings: settings(layout), sessions: IDLE, placement })
        await host(CAPS(true))
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        await sleep(800)
        const b = await sent('bounds')
        console.log('  nenhum dockWindowOpened e nenhum bounds com surface:', ok((await sent('dockWindowOpened')).length === 0 && !b.some((m) => m.surface)), b.length)
        console.log('  uma caixa só na página principal:', ok((await mainProbe()).notches === 1))
        console.log('  ready (a única mensagem de partida) sem surface e sem dockWindowOpened:', ok((await sent('ready')).length >= 1))
      }

      // 8) Sem a capacidade (host antigo, Linux): "Os dois" salvo não abre nada e o dock não aparece
      console.log('== 8) sem a capacidade dockWindow')
      await start('both', { dockWindow: false })
      console.log('  nenhuma resposta dockWindowOpened e nenhum bounds do dock:', ok((await sent('dockWindowOpened')).length === 0 && !(await sent('bounds')).some((m) => m.surface === 'dock')))
      console.log('  a página principal desenha só a faixa:', ok((await mainProbe()).notches === 1))

      // 9) O host pede a janela mas o modo não é "Os dois": ignora (nada de portal)
      console.log('== 9) ready fora de "Os dois"')
      await start('notch', { ready: true })
      console.log('  sem dockWindowOpened:', ok((await sent('dockWindowOpened')).length === 0))
    },
  }
}
