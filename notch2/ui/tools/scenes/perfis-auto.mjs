// Cenas do preview: Perfis › Trocar sozinho (parte 3 de 5). PREVIEW_SLOT=212. A folha das condições em Ajustes › Aparência › Perfis.
// O preview não tem host: `answer` guarda as condições e responde com `profiles` e `profileAutoState`, como host/profiles-auto.ps1.
// Casos: `perfis-auto-folha` (abrir em P, M e G com nomes compridos, marcar cada condição, nada cortado), `perfis-auto-sem-rede` (sem rede agora e com os guardados desligados),
// `perfis-auto-segurando` (motivo atual, "painel aberto" e código desconhecido) e `perfis-auto-sem` (host sem a capacidade: a página como antes).
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=212 node tools/preview.mjs <pasta-saida> perfis-auto-folha,perfis-auto-sem-rede,perfis-auto-segurando,perfis-auto-sem
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const VIEWS = { P: { w: 700, h: 400 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const TAB = '[data-settings-pane] [data-settings-tab]'
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const SHEET = '[data-auto-sheet] button'
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => setView({ w: ctx.VW, h: ctx.VH })
  const shotFull = async (name, v = VIEWS.M) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))

  // ---------- o host de mentira ----------
  const NEVER = { game: false, monitor: null, network: null }
  const item = (id, name, icon, over = {}) => ({ id, name, icon, layout: 'notch', fallback: false, when: NEVER, ...over })
  const ITEMS = [item('p1', 'Casa', 'home', { fallback: true }), item('p2', 'Reunião na mesa grande 2', 'briefcase'), item('p3', 'Jogo', 'gamepad')]
  const MONITORS = [{ key: 'DELL|1', name: 'Dell' }, { key: 'LG|2', name: 'LG UltraWide 34 polegadas da mesa grande' }]
  const NETWORKS = [{ id: 'aaaa', name: 'Rede da casa com nome bem comprido 5 GHz' }]
  let state = null
  let auto = null
  const tell = async (over = {}) => {
    state = { ...state, ...over }
    await host({ type: 'profiles', ...state })
    await host({ type: 'profileAutoState', ...auto }); await sleep(250)
  }
  const last = async (type) => (await evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)).at(-1) ?? null
  const clearSent = () => evaluate('window.__sent.length = 0')
  /** Guarda o último pedido de condições e devolve ele */
  async function answer() {
    const m = await last('profileAuto')
    await clearSent()
    if (!m) return null
    const target = (key, list, idKey) => { const hit = list.find((e) => e[idKey] === key); return hit ? { key: hit[idKey], name: hit.name } : null }
    await tell({
      items: state.items.map((p) => {
        const fallback = m.fallback ? p.id === m.id : p.fallback
        if (p.id !== m.id) return { ...p, fallback }
        const monitor = m.when.monitor === null || m.when.monitor === 'any' ? m.when.monitor : (target(m.when.monitor, auto.monitors, 'key') ?? p.when.monitor)
        const network = m.when.network === null ? null : (target(m.when.network, auto.networks, 'id') ?? p.when.network)
        return { ...p, fallback, when: { game: m.when.game, monitor, network } }
      }),
    })
    return m
  }
  // Abre Ajustes › Aparência › Perfis
  async function open({ v = VIEWS.M, size = 'M', items = ITEMS, over = {}, can = true } = {}) {
    await setView(v)
    state = { active: 'p1', changed: false, max: 8, error: null, items }
    auto = { monitors: MONITORS, networks: NETWORKS, reason: null, holding: null, ...over }
    await load({ settings: { ...SETTINGS, size, profile: 'p1' }, sessions: [SESSIONS[1]], placement: PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { dockWindow: true, profiles: true, ...(can ? { profilesAuto: true } : {}) } })
    await tell()
    await openAjustes(); await sleep(500)
    await clickText('Aparência', NAV_BTN); await sleep(400)
    await clearSent()
    await clickText('Perfis', TAB); await sleep(400)
  }
  const openRow = async (id) => {
    await evaluate(`(() => { const b = document.querySelector('[data-profile-auto="${id}"] > button'); b.scrollIntoView({ block: 'start' }); b.click() })()`); await sleep(300)
    await evaluate(`document.querySelector('[data-profile-auto="${id}"]').scrollIntoView({ block: 'nearest' })`); await sleep(150)
  }
  const status = () => evaluate(`document.querySelector('[data-auto-status]')?.textContent.trim() ?? null`)
  const summaries = () => evaluate(`[...document.querySelectorAll('[data-profile-auto] > button')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`)
  const marked = () => evaluate(`[...document.querySelectorAll('[data-auto-sheet] [role="radio"][aria-checked="true"]')].map((e) => e.textContent.trim())`)
  // Nada passando dos lados da página
  const fit = () =>
    evaluate(`(() => {
      const sec = document.querySelector('[data-settings-pane] section.card').getBoundingClientRect(); const sc = document.querySelector('[data-profiles-scroll]');
      const bad = [...sc.querySelectorAll('[data-setting="profiles.auto"] *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > sec.right + 1 || r.left < sec.left - 1) }).map((e) => e.tagName + ' ' + e.textContent.slice(0, 24));
      return { bad, side: sc.scrollWidth > sc.clientWidth + 1 };
    })()`)

  return {
    async 'perfis-auto-folha'() {
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        await open({ v, size })
        await openRow('p2')
        const f = await fit()
        console.log(`== ${size}: nada cortado:`, ok(f.bad.length === 0 && !f.side), JSON.stringify(f))
        await shotFull(`perfis-auto-folha-${size}`, v)
      }
      await open()
      console.log('== pede o estado ao abrir:', ok((await last('profileAutoAsk')) !== null))
      console.log('  sem condição não diz o motivo:', ok((await status()) === ''))
      await openRow('p2'); await clearSent()
      await clickText('Qualquer externo', SHEET); let m = await answer()
      console.log('  monitor externo:', JSON.stringify(m), ok(m?.id === 'p2' && m.when.monitor === 'any' && m.when.network === null && !m.when.game && m.fallback === false))
      await clickText(NETWORKS[0].name, SHEET); m = await answer()
      console.log('  rede de agora, mantendo o monitor:', JSON.stringify(m?.when), ok(m?.when.network === 'aaaa' && m.when.monitor === 'any'))
      await clickText('Dell', SHEET); m = await answer()
      console.log('  este monitor; a rede guardada vai como keep:', JSON.stringify(m?.when), ok(m?.when.monitor === 'DELL|1' && m.when.network === 'keep'))
      await clickText('Modo Jogo ligado', SHEET); m = await answer()
      console.log('  Modo Jogo:', JSON.stringify(m?.when), ok(m?.when.game === true))
      console.log('  marcados:', JSON.stringify(await marked()), ok((await marked()).join() === `Dell,${NETWORKS[0].name}`))
      await clickText('Usar quando nada casar', SHEET); m = await answer()
      console.log('  quando nada casar:', JSON.stringify(m), ok(m?.fallback === true))
      console.log('  resumos:', JSON.stringify(await summaries()))
      await shotFull('perfis-auto-folha-marcada')
      await resetView()
    },

    async 'perfis-auto-sem-rede'() {
      const saved = { game: false, monitor: { key: 'TV|9', name: 'TV da sala' }, network: { key: 'zzzz', name: 'Escritório' } }
      await open({ over: { monitors: [], networks: [] }, items: [ITEMS[0], { ...ITEMS[1], when: saved }, ITEMS[2]] })
      await openRow('p2')
      console.log('== guardados e desligados continuam marcados:', JSON.stringify(await marked()), ok((await marked()).join() === 'TV da sala (desligado),Escritório (fora dela)'))
      console.log('  explica como escolher uma rede:', ok(await evaluate(`document.querySelector('[data-auto-sheet]').innerText.includes('Sem rede agora')`)))
      await clearSent(); await clickText('Modo Jogo ligado', SHEET); const m = await answer()
      console.log('  mexer em outra condição não perde os guardados:', JSON.stringify(m?.when), ok(m?.when.monitor === 'TV|9' && m.when.network === 'keep'))
      await shotFull('perfis-auto-sem-rede')
      await resetView()
    },

    async 'perfis-auto-segurando'() {
      const items = [ITEMS[0], { ...ITEMS[1], when: { ...NEVER, monitor: 'any' } }, ITEMS[2]]
      await open({ items, over: { holding: 'panel' } })
      await evaluate(`document.querySelector('[data-auto-status]').scrollIntoView({ block: 'start' })`); await sleep(150)
      console.log('== segurando:', await status(), ok((await status()) === 'Esperando para trocar: painel aberto'))
      await shotFull('perfis-auto-segurando')
      auto = { ...auto, holding: null, reason: 'monitor' }; await tell({ active: 'p2' })
      console.log('  trocou:', await status(), ok((await status()) === 'Ligado sozinho: monitor externo'))
      auto = { ...auto, reason: 'manual' }; await tell({ active: 'p3' })
      console.log('  na mão:', await status(), ok((await status()) === 'Ligado por você'))
      auto = { ...auto, reason: null, holding: 'novidade' }; await tell()
      console.log('  código desconhecido:', await status(), ok((await status()) === 'Esperando para trocar'))
      await resetView()
    },

    async 'perfis-auto-sem'() {
      await open({ can: false })
      console.log('== sem a capacidade: nem a seção nem o pedido:', ok(await evaluate(`!document.querySelector('[data-setting="profiles.auto"]')`)), ok((await last('profileAutoAsk')) === null))
      await shotFull('perfis-auto-sem')
      await resetView()
    },
  }
}
