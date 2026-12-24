// Cenas do preview: Perfis › A tela e a busca (parte 2 de 5). PREVIEW_SLOT=210. Ajustes › Aparência › Perfis e "> perfil" na aba Apps.
// O preview não tem host: `answer` faz o papel dele (liga, cria, renomeia, apaga, volta) e responde com `profiles` e `notchConfig`, como host/profiles.ps1.
// Casos: `perfis-lista` (0, 1 e 8 perfis em P, M e G, as quatro abas e nada cortado), `perfis-criar` (os três modelos, nome repetido, modelo que já existe, limite),
// `perfis-editar` (renomear, Esc, ícone, apagar em dois cliques), `perfis-trocar` (ligar, Desfazer, "mudado" e voltar), `perfis-busca` (> perfil trabalho com Enter)
// e `perfis-sem` (host sem a capacidade: telas como antes).
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=210 node tools/preview.mjs <pasta-saida> perfis-lista,perfis-criar,perfis-editar,perfis-trocar,perfis-busca,perfis-sem
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const VIEWS = { P: { w: 700, h: 400 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const TAB = '[data-settings-pane] [data-settings-tab]'
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const NEW_NAME = 'input[aria-label="Nome do perfil novo"]'
  const EDIT_NAME = 'input[aria-label="Nome do perfil"]'
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => setView({ w: ctx.VW, h: ctx.VH })
  const shotFull = async (name, v = VIEWS.M) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))

  // ---------- o host de mentira ----------
  const NEVER = { game: false, monitor: null, network: null }
  const item = (id, name, icon = 'star', layout = 'notch') => ({ id, name, icon, layout, fallback: false, when: NEVER })
  const TWO = [item('p1', 'Casa', 'home', 'both'), item('p2', 'Trabalho', 'briefcase', 'dock')]
  // nomes de 24 letras: o pior caso da linha
  const EIGHT = [...TWO, item('p3', 'Jogo no monitor da sala!', 'gamepad'), item('p4', 'Noite', 'moon'), item('p5', 'Monitor', 'monitor', 'both'), item('p6', 'Reunião na mesa grande 2', 'star', 'both'), item('p7', 'Mínimo'), item('p8', 'Padrão')]
  let settings = SETTINGS
  let state = { active: '', changed: false, max: 8, error: null, items: [] }
  const tell = async (over = {}) => {
    state = { ...state, ...over }
    await host({ type: 'profiles', ...state })
    settings = { ...settings, profile: state.active }
    await host({ type: 'notchConfig', ...settings }); await sleep(300)
  }
  const caps = (map) => host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  /** Responde ao último pedido de perfil e devolve ele */
  async function answer() {
    const m = (await evaluate(`window.__sent.filter((m) => /^profile(Apply|Create|Rename|Delete|Restore)$/.test(m.type))`)).at(-1) ?? null
    await clearSent()
    if (!m) return null
    if (m.type === 'profileApply') await tell({ active: m.id, changed: false, error: null })
    if (m.type === 'profileCreate') {
      const before = state.items.length ? state.items : [item('p1', 'Principal')]
      const id = `p${before.length + 1}`
      await tell({ active: id, changed: false, error: null, items: [...before, item(id, m.name, m.icon, m.settings?.layout ?? 'notch')] })
    }
    if (m.type === 'profileRename') await tell({ error: null, items: state.items.map((p) => (p.id === m.id ? { ...p, name: m.name, icon: m.icon } : p)) })
    if (m.type === 'profileDelete') { const items = state.items.filter((p) => p.id !== m.id); await tell({ error: null, items, active: m.id === state.active ? (items[0]?.id ?? '') : state.active }) }
    if (m.type === 'profileRestore') await tell({ changed: false, error: null })
    return m
  }

  // Abre Ajustes › Aparência › Perfis
  async function open(items, v = VIEWS.M, size = 'M', over = {}) {
    await setView(v)
    settings = { ...SETTINGS, size, profile: items[0]?.id ?? '' }
    state = { active: items[0]?.id ?? '', changed: false, max: 8, error: null, items, ...over }
    await load({ settings, sessions: [SESSIONS[1]], placement: PLACEMENT })
    await caps({ dockWindow: true, profiles: true }); await tell()
    await openAjustes(); await sleep(500)
    await clickText('Aparência', NAV_BTN); await sleep(400)
    await clickText('Perfis', TAB); await sleep(400)
    await clearSent()
  }
  const rows = () => evaluate(`[...document.querySelectorAll('[data-profile]')].map((e) => ({ id: e.dataset.profile, on: 'active' in e.dataset, text: e.innerText.replace(/\\s+/g, ' ').trim() }))`)
  const alerts = () => evaluate(`[...document.querySelectorAll('[data-settings-pane] [role="alert"]')].map((e) => e.textContent.trim())`)
  const hasUndo = () => evaluate(`!!document.querySelector('[data-settings-pane] [data-undo]')`)
  const enabled = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('[data-setting="profiles.new"] button')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)})); return b ? !b.disabled : null })()`)
  const key = async (name, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: vk }); await sleep(350)
  }
  const write = async (selector, text) => {
    await evaluate(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select() })()`); await sleep(120)
    await call('Input.insertText', { text }); await sleep(250)
  }
  const openRow = (name) => clickText(`Nome, ícone e apagar: ${name}`, '[data-profile] button')

  // Abas inteiras, nada passando dos lados e nenhuma linha com botão cortado
  const fit = () =>
    evaluate(`(() => {
      const pane = document.querySelector('[data-settings-pane]'); const sec = pane.querySelector('section.card').getBoundingClientRect(); const sc = pane.querySelector('[data-profiles-scroll]');
      const tabs = [...pane.querySelectorAll('[data-settings-tab]')];
      const bad = [];
      for (const b of tabs) { const r = b.getBoundingClientRect(); if (r.right > sec.right || r.left < sec.left || b.scrollWidth > b.clientWidth + 1 || r.height > 32) bad.push('aba ' + b.textContent) }
      for (const e of pane.querySelectorAll('[data-profiles-scroll] *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > sec.right + 1 || r.left < sec.left - 1)) bad.push(e.tagName + ' ' + e.textContent.slice(0, 20)) }
      for (const e of pane.querySelectorAll('[data-profile] button, [data-setting="profiles.new"] button')) if (e.scrollWidth > e.clientWidth + 1) bad.push('botão ' + e.textContent.slice(0, 20))
      return { tabs: tabs.map((b) => b.textContent.trim()), bad, side: sc.scrollWidth > sc.clientWidth + 1, rolls: sc.scrollHeight > sc.clientHeight + 1, h: sc.clientHeight };
    })()`)

  return {
    async 'perfis-lista'() {
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        for (const [name, items] of [['0', []], ['1', TWO.slice(0, 1)], ['8', EIGHT]]) {
          console.log(`== ${size} · ${name} perfil(is)`)
          await open(items, v, size, { changed: items.length > 0 })
          const f = await fit()
          console.log('  abas:', f.tabs.join(' | '), ok(f.tabs.join() === 'O que aparece,Modo,Estilo,Perfis'))
          console.log('  nada cortado:', ok(f.bad.length === 0 && !f.side), JSON.stringify(f))
          const list = await rows()
          console.log('  linhas:', JSON.stringify(list.map((r) => r.text)), ok(list.length === items.length && list.filter((r) => r.on).length === (items.length ? 1 : 0)))
          if (items.length) console.log('  o ligado diz "mudado" e volta:', ok(/Ligado · mudado Voltar como estava/.test(list[0].text)))
          if (name === '8') console.log('  Novo perfil travado no limite:', ok((await enabled('Novo perfil')) === false))
          await shotFull(`perfis-lista-${size}-${name}`, v)
          if (name === '8') { await openRow('Jogo no monitor da sala!'); await sleep(200); const e = await fit(); console.log('  com o ⋯ aberto:', ok(e.bad.length === 0 && !e.side), JSON.stringify(e.bad)); await shotFull(`perfis-lista-${size}-editar`, v) }
          else { await clickText('Novo perfil', '[data-setting="profiles.new"] button'); await sleep(200); const e = await fit(); console.log('  com o formulário aberto:', ok(e.bad.length === 0 && !e.side), JSON.stringify(e.bad)); await shotFull(`perfis-lista-${size}-${name}-novo`, v) }
        }
      }
      await resetView()
    },

    async 'perfis-criar'() {
      await open([])
      console.log('== 1) como está agora: sem settings no pedido; o de antes vira Principal')
      await clickText('Novo perfil', '[data-setting="profiles.new"] button')
      console.log('  sem nome não cria:', ok((await enabled('Criar')) === false))
      await write(NEW_NAME, 'Casa')
      await evaluate(`document.querySelector('[data-setting="profiles.new"] [role="radio"][aria-label="Casa"]').click()`); await sleep(150)
      await clickText('Criar e ligar', '[data-setting="profiles.new"] button')
      let m = await answer()
      console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileCreate' && m.name === 'Casa' && m.icon === 'home' && !('settings' in m)))
      console.log('  lista:', JSON.stringify(await rows()), ok((await rows()).map((r) => r.on).join() === 'false,true'))
      for (const [label, check] of [['Mínimo', (s) => s.layout === 'notch' && s.closed.mascot && s.closed.time && !s.closed.media], ['Padrão', (s) => s.size === 'M' && s.closed.media === true]]) {
        console.log(`== modelo ${label}: nome do modelo e os ajustes inteiros`)
        await clickText('Novo perfil', '[data-setting="profiles.new"] button')
        await clickText(label, '[data-setting="profiles.new"] button')
        await clickText('Criar e ligar', '[data-setting="profiles.new"] button')
        m = await answer()
        console.log('  pedido:', JSON.stringify({ name: m?.name, layout: m?.settings?.layout }), ok(m?.type === 'profileCreate' && m.name === label && !!m.settings && check(m.settings)))
      }
      console.log('== modelo que já existe: liga esse em vez de criar outro')
      await clickText('Novo perfil', '[data-setting="profiles.new"] button')
      await clickText('Mínimo', '[data-setting="profiles.new"] button')
      await shotFull('perfis-criar-existe')
      await clickText('Ligar o Mínimo', '[data-setting="profiles.new"] button')
      m = await answer()
      console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileApply'))
      console.log('== nome repetido (sem diferenciar maiúsculas)')
      await clickText('Novo perfil', '[data-setting="profiles.new"] button')
      await write(NEW_NAME, 'cASA')
      console.log('  aviso:', JSON.stringify(await alerts()), ok((await alerts()).some((t) => /Já existe/.test(t)) && (await enabled('Criar')) === false))
      await shotFull('perfis-criar-repetido')
      await key('Enter', 13)
      console.log('  Enter não cria:', ok((await sent('profileCreate')).length === 0))
      await key('Escape', 27)
      console.log('  Esc fecha só o formulário:', ok(await evaluate(`!document.querySelector('${NEW_NAME}') && !!document.querySelector('[data-settings-pane]')`)))
      console.log('== erro do host em texto')
      await tell({ error: 'limit' })
      console.log('  aviso:', JSON.stringify(await alerts()), ok((await alerts()).length === 1))
      await resetView()
    },

    async 'perfis-editar'() {
      await open(TWO)
      console.log('== 1) renomear com Enter')
      await openRow('Trabalho')
      await write(EDIT_NAME, 'Escritório'); await key('Enter', 13)
      let m = await answer()
      console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileRename' && m.id === 'p2' && m.name === 'Escritório' && m.icon === 'briefcase'))
      await shotFull('perfis-editar')
      console.log('== 2) nome repetido não é enviado')
      await write(EDIT_NAME, 'casa'); console.log('  aviso:', JSON.stringify(await alerts()), ok((await alerts()).length === 1))
      await key('Enter', 13); console.log('  nada enviado:', ok((await sent('profileRename')).length === 0))
      console.log('== 3) Esc desiste e o notch continua aberto')
      await write(EDIT_NAME, 'Outro'); await key('Escape', 27)
      console.log('  nada enviado e painel aberto:', ok((await sent('profileRename')).length === 0 && (await evaluate(`!document.querySelector('${EDIT_NAME}') && !!document.querySelector('[data-settings-pane]')`))))
      console.log('== 4) ícone na hora')
      await openRow('Escritório')
      await evaluate(`document.querySelector('[data-profile="p2"] [role="radio"][aria-label="Monitor"]').click()`); await sleep(200)
      m = await answer(); console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileRename' && m.icon === 'monitor' && m.name === 'Escritório'))
      console.log('== 5) apagar em dois cliques')
      await clickText('Apagar', '[data-profile="p2"] button'); console.log('  1º clique só arma:', ok((await sent('profileDelete')).length === 0))
      await shotFull('perfis-editar-apagar')
      await evaluate(`[...document.querySelectorAll('[data-profile="p2"] button')].at(-1).click()`); await sleep(250)
      m = await answer(); console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileDelete' && m.id === 'p2' && (await rows()).length === 1))
      await resetView()
    },

    async 'perfis-trocar'() {
      await open(TWO)
      console.log('== 1) ligar e desfazer')
      await clickText('Ligar o perfil Trabalho', '[data-profile] button')
      let m = await answer()
      console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileApply' && m.id === 'p2'), '| Desfazer:', ok(await hasUndo()))
      await shotFull('perfis-trocar-desfazer')
      await clickText('Desfazer', '[data-undo]'); m = await answer()
      console.log('  Desfazer liga o de antes e some:', JSON.stringify(m), ok(m?.type === 'profileApply' && m.id === 'p1' && !(await hasUndo())))
      console.log('== 2) o Desfazer some quando outro perfil entra (troca sozinha)')
      await clickText('Ligar o perfil Trabalho', '[data-profile] button'); await answer()
      await tell({ active: 'p1' }); console.log('  some:', ok(!(await hasUndo())))
      console.log('== 3) mudado e voltar como estava, com desfazer pelos ajustes')
      settings = { ...settings, size: 'G' }; await tell({ changed: true })
      console.log('  linha:', JSON.stringify((await rows())[0].text), ok(/mudado/.test((await rows())[0].text)))
      await clickText('Voltar como estava', '[data-profile] button')
      settings = { ...settings, size: 'M' }; m = await answer()
      console.log('  pedido:', JSON.stringify(m), ok(m?.type === 'profileRestore' && !/mudado/.test((await rows())[0].text) && (await hasUndo())))
      await clickText('Desfazer', '[data-undo]')
      const save = (await sent('notchConfigSave')).at(-1)
      console.log('  Desfazer salva os ajustes de antes, com o id do perfil:', JSON.stringify({ size: save?.size, profile: save?.profile }), ok(save?.size === 'G' && save.profile === 'p1'))
      console.log('== 4) o Desfazer some em 10 s')
      await clickText('Ligar o perfil Trabalho', '[data-profile] button'); await answer(); await sleep(10_300)
      console.log('  some:', ok(!(await hasUndo())))
      await resetView()
    },

    async 'perfis-busca'() {
      const SEARCH = 'input[placeholder^="Buscar app"]'
      const openApps = async (map) => {
        settings = { ...SETTINGS, profile: 'p1' }; state = { active: 'p1', changed: false, max: 8, error: null, items: TWO }
        await load({ settings, sessions: [SESSIONS[1]], placement: PLACEMENT }); await caps(map); await tell()
        await host({ type: 'shellOpen', part: 'apps' }); await sleep(700); await clearSent()
      }
      const list = () => evaluate(`[...document.querySelectorAll('section.card .notch-scroll div.rounded-xl')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`)
      await openApps({ profiles: true })
      await write(SEARCH, '> perfil'); let found = await list()
      console.log('  "> perfil":', JSON.stringify(found), ok(found.some((t) => /Perfil: Trabalho/.test(t)) && !found.some((t) => /Perfil: Casa/.test(t)) && found.some((t) => /Perfis do notch/.test(t))))
      await write(SEARCH, '> perfil trabalho'); await shotFull('perfis-busca'); await key('Enter', 13)
      const m = await answer(); console.log('  Enter liga:', JSON.stringify(m), ok(m?.type === 'profileApply' && m.id === 'p2'))
      await openApps({ profiles: true })
      await write(SEARCH, 'trabalho'); found = await list()
      console.log('  sem ">" não sugere perfil:', JSON.stringify(found), ok(!found.some((t) => /Perfil: /.test(t))))
      await write(SEARCH, '> perfis do notch'); await key('Enter', 13); await sleep(500)
      const pressed = await evaluate(`[...document.querySelectorAll('${TAB}')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()).join()`)
      console.log('  "Perfis do notch" abre a aba:', pressed, ok(pressed === 'Perfis'))
      await openApps({})
      await write(SEARCH, '> perfil trabalho'); found = await list()
      console.log('  sem a capacidade não há perfil na busca:', JSON.stringify(found), ok(!found.some((t) => /Perfil: |Perfis do notch/.test(t))))
    },

    async 'perfis-sem'() {
      await setView(VIEWS.M); await load({ settings: SETTINGS, sessions: [SESSIONS[1]], placement: PLACEMENT }); await caps({ dockWindow: true }); await sleep(200)
      await openAjustes(); await sleep(400); await clickText('Aparência', NAV_BTN); await sleep(400)
      const s = await evaluate(`({ tabs: [...document.querySelectorAll('${TAB}')].map((b) => b.textContent.trim()).join(), buttons: [...document.querySelectorAll('[data-setting="items.profile"] button')].map((b) => b.textContent.trim()) })`)
      console.log('  abas e botões como antes:', JSON.stringify(s), ok(s.tabs === 'O que aparece,Modo,Estilo' && s.buttons.includes('Mínimo') && s.buttons.includes('Padrão') && !s.buttons.includes('Perfis')))
      const r = await evaluate(`(() => { const b = document.querySelector('input[aria-label="Buscar nos ajustes"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
      await click(r[0], r[1]); await sleep(150); await call('Input.insertText', { text: 'perfis do notch' }); await sleep(300)
      console.log('  a busca dos Ajustes não mostra a aba:', ok(!(await evaluate(`document.querySelector('[data-settings-pane]').innerText.includes('Perfis do notch')`))))
      await shotFull('perfis-sem'); await resetView()
    },
  }
}
