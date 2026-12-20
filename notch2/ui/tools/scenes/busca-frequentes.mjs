// Cena do preview: Busca › Os apps que você mais abre primeiro (retoque 4). PREVIEW_SLOT=124.
// O histórico (localStorage notch.launchHistory.v1, só AppID + n + last) só desempata dentro da MESMA nota de texto: nunca põe na frente um app que casa pior.
// Sem histórico a ordem é a de sempre; com histórico, os mais abertos sobem entre os de mesma nota; abrir pela busca conta uma abertura; nada novo vai ao host.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=124 node tools/preview.mjs <pasta-saida> busca-frequentes
export default function scenes(ctx) {
  const { VH, call, evaluate, host, mouse, clickText, shot, sleep, load, hoverOpen, pngIcon, CONTROLS } = ctx

  const SEARCH = 'input[placeholder^="Buscar app"]'
  const KEY = 'notch.launchHistory.v1'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')

  const A = (id, name, icon) => ({ id, name, icon: 'app:' + id, _png: icon })
  // Começam com "s" (nota 4): Steam, Slack, Spotify, Sticky Notes. Palavra com "s" (nota 3): Remote Sync, Visual Studio Code. Só contém "s" (nota 1): Notes, Configurações
  const APPS = [A('steam', 'Steam', null), A('slack', 'Slack', null), A('spotify', 'Spotify', 'spot'), A('sticky', 'Sticky Notes', null), A('sync', 'Remote Sync', null), A('vscode', 'Visual Studio Code', 'vscode'), A('notes', 'Notes', null), A('cfg', 'Configurações', null), A('calc', 'Calculator', 'calc'), A('claude', 'Claude', 'claude')]
  const strip = ({ _png, ...a }) => a
  const ORDER = (...names) => JSON.stringify(names)

  async function feedApps() {
    await host({ type: 'appList', apps: APPS.map(strip), pinned: [APPS[9], APPS[5], APPS[8]].map((a) => ({ ...strip(a), missing: false })) })
    for (const a of APPS) if (a._png) await host({ type: 'image', key: a.icon, data: pngIcon(a._png) })
    await sleep(200)
  }
  /** Abre o painel e a aba Apps (o mouse sai antes, para o hover abrir de novo); tenta até 3 vezes */
  async function gotoApps() {
    for (let i = 0; i < 3; i++) {
      await mouse('mouseMoved', 5, VH - 5)
      await sleep(500)
      await hoverOpen()
      await sleep(300)
      await clickText('Apps')
      await sleep(350)
      if (await panelOpen()) break
    }
    await feedApps()
    await clearSent()
  }
  /** Carrega o notch, guarda o histórico (ou apaga) e abre a aba Apps */
  async function openApps(history) {
    await load()
    await evaluate(history ? `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(history))})` : `localStorage.removeItem(${JSON.stringify(KEY)})`)
    await host({ type: 'controls', ...CONTROLS })
    await gotoApps()
  }
  const type = async (text) => {
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.focus()`)
    await sleep(120)
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).select()`)
    await call('Input.insertText', { text })
    await sleep(350)
  }
  const press = async (key, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk })
    await sleep(300)
  }
  // Os apps da lista, na ordem da tela (▶ = a linha escolhida)
  const names = () => evaluate(`[...document.querySelectorAll('section.card .notch-scroll button[title^="Abrir "]')].map((b) => b.title.slice(6))`)
  const stored = () => evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) ?? 'null')`)
  const panelOpen = () => evaluate(`Boolean(document.querySelector(${JSON.stringify(SEARCH)}))`)

  return {
    async 'busca-frequentes'() {
      // 1) Sem histórico: a ordem de sempre (nota; nome mais curto; alfabética)
      await openApps(null)
      await type('s')
      const plain = await names()
      console.log('  sem histórico, "s":', JSON.stringify(plain))
      console.log('  ordem de sempre (curtos primeiro):', ok(JSON.stringify(plain.slice(0, 4)) === ORDER('Slack', 'Steam', 'Spotify', 'Sticky Notes')))
      await shot('busca-frequentes-1-sem-historico', 330)

      // 2) Com histórico: Spotify (5) e Sticky Notes (3) sobem entre os de nota 4; Remote Sync (40) e Notes (99) NÃO passam de quem casa melhor
      await openApps([{ id: 'spotify', n: 5, last: 1000 }, { id: 'sticky', n: 3, last: 900 }, { id: 'sync', n: 40, last: 1100 }, { id: 'notes', n: 99, last: 1200 }])
      await type('s')
      const used = await names()
      console.log('  com histórico, "s":', JSON.stringify(used))
      console.log('  mais abertos sobem dentro da mesma nota:', ok(JSON.stringify(used.slice(0, 4)) === ORDER('Spotify', 'Sticky Notes', 'Slack', 'Steam')))
      console.log('  quem casa pior fica atrás, mesmo muito aberto (Remote Sync 40x, Notes 99x):', ok(used.indexOf('Remote Sync') > used.indexOf('Steam') && used.indexOf('Notes') > used.indexOf('Remote Sync') && used.indexOf('Notes') > used.indexOf('Visual Studio Code')))
      await shot('busca-frequentes-2-com-historico', 330)
      await type('st')
      console.log('  texto mais específico ("st"): só quem casa, o usado desempata e o Notes (99x) não entra:', ok(JSON.stringify(await names()) === ORDER('Sticky Notes', 'Steam', 'Visual Studio Code')), JSON.stringify(await names()))

      // 3) Abrir pela busca (Enter na 4ª linha de "s", o Steam) conta uma abertura, só com o AppID, e manda só o `launch` de sempre
      await type('s')
      await press('ArrowDown', 40)
      await press('ArrowDown', 40)
      await press('ArrowDown', 40)
      await clearSent()
      await press('Enter', 13)
      const launches = await sent('appLaunch')
      console.log('  Enter abre o Steam (appLaunch com o AppID):', JSON.stringify(launches), ok(launches.length === 1 && launches[0].id === 'steam'))
      const all = JSON.stringify(await evaluate('window.__sent'))
      console.log('  nenhuma mensagem leva o histórico nem o texto digitado:', ok(!/launchHistory|"n":|"last":/.test(all)))
      const after = await stored()
      const steam = after?.find((e) => e.id === 'steam')
      console.log('  histórico guardado:', JSON.stringify(after))
      console.log('  Steam entrou com n=1, só id, n e last:', ok(steam && steam.n === 1 && JSON.stringify(Object.keys(steam).sort()) === '["id","last","n"]'), '| Spotify continua com 5:', ok(after.find((e) => e.id === 'spotify')?.n === 5))
      console.log('  painel fechou ao abrir:', ok(!(await panelOpen())))

      // 4) A abertura aparece na próxima busca: Steam (1) passa o Slack (0) e fica atrás de Sticky Notes (3)
      await gotoApps()
      await type('s')
      const next = await names()
      console.log('  depois de abrir o Steam, "s":', JSON.stringify(next))
      console.log('  Steam sobe para depois dos mais abertos e antes do Slack:', ok(JSON.stringify(next.slice(0, 4)) === ORDER('Spotify', 'Sticky Notes', 'Steam', 'Slack')))
      await shot('busca-frequentes-3-depois-de-abrir', 330)

      // 5) Armazenamento com lixo não derruba a busca
      await load()
      await evaluate(`localStorage.setItem(${JSON.stringify(KEY)}, '{ isto não é json')`)
      await host({ type: 'controls', ...CONTROLS })
      await gotoApps()
      await type('s')
      console.log('  histórico corrompido: busca segue na ordem de sempre:', ok(JSON.stringify((await names()).slice(0, 4)) === ORDER('Slack', 'Steam', 'Spotify', 'Sticky Notes')))

      // 6) Fixados: abrir um fixado também conta (é o mesmo `launch` da aba), sem busca
      await openApps(null)
      await clearSent()
      await clickText('Calculator')
      await sleep(300)
      const pinnedStored = await stored()
      console.log('  abrir um fixado conta uma abertura:', JSON.stringify(pinnedStored), ok(pinnedStored?.length === 1 && pinnedStored[0].id === 'calc' && pinnedStored[0].n === 1))
    },
  }
}
