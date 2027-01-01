// Cena do preview: Tipo do note (pacotes Jogos e Trabalho). PREVIEW_SLOT=330.
// Ajustes › Geral em M (900 x 420) e G (782 x 365), com o sistema claro e escuro (o notch só tem tema escuro: as duas têm de sair iguais) e os quatro estados
// dos pacotes: nada cortado nem rolando, "Uso do note" inteiro, pílulas marcadas certas e "Avisar reuniões" só com Trabalho ligado.
// Clicar numa pílula salva só `packs`. Com as capacidades falsas somem o bloco do Modo Jogo, a VPN, o Docker, a aba Trabalho e o cartão de reunião;
// com o Modo Jogo ligado por fora (pacote desligado) fica o botão de sair. O preview não tem host: a cena manda `capabilities` falsas junto com o `notchConfig`.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, hoverOpen, sleep, load, iso, SETTINGS, SESSIONS, CONTROLS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const STATES = [
    { name: 'os-dois', packs: { games: true, work: true } },
    { name: 'so-trabalho', packs: { games: false, work: true } },
    { name: 'so-jogos', packs: { games: true, work: false } },
    { name: 'nenhum', packs: { games: false, work: false } },
  ]
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const setScheme = (scheme) => call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))

  // O que o host diria com aquele pacote desligado (as capacidades dele falsas); as que só valem quando ditas vão ligadas para o cartão de Geral ficar cheio
  const capsFor = (packs) => ({
    type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview',
    caps: {
      quickSettings: true, tailscale: true, screenshots: true, volumeStep: true,
      gameMode: packs.games, fps: packs.games, docker: packs.work, work: packs.work, vpn: packs.work,
    },
  })
  const settingsFor = (size, packs, over = {}) => ({ ...SETTINGS, layout: 'notch', size, variant: { notch: 'strip', dock: 'full' }, packs, ...over })

  async function open(size, packs, over) {
    const v = VIEWS[size]
    await setView(v)
    await load({ settings: settingsFor(size, packs, over), sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
    await host(capsFor(packs)); await sleep(200)
    return v
  }

  const geralState = () =>
    evaluate(`(() => {
      const pane = document.querySelector('[data-settings-pane]'); if (!pane) return null
      const cards = [...pane.querySelectorAll('section.card')]
      return {
        rows: [...pane.querySelectorAll('[data-setting^="general."]')].map((e) => e.dataset.setting),
        pills: [...pane.querySelectorAll('[data-setting="general.packs"] [role="switch"]')].map((b) => [b.textContent.trim(), b.getAttribute('aria-checked'), b.title.length > 0]),
        over: cards.map((c) => c.scrollHeight - c.clientHeight),
        cut: [...pane.querySelectorAll('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()),
        label: (() => { const s = pane.querySelector('[data-setting="general.packs"] > span:nth-child(2)'); return s ? [s.textContent, s.scrollWidth <= s.clientWidth + 1] : null })(),
      }
    })()`)
  const rowsFor = (packs) => ['general.size', 'general.openPanel', 'general.packs', 'general.focus', ...(packs.work ? ['general.meetings'] : []), 'general.screenshots', 'general.wheelVolume', 'general.windowsFocus']

  // algum botão do notch cujo texto, dica ou nome casa com a expressão (as abas podem ser só ícone)
  const notchHas = (re) => evaluate(`[...document.querySelectorAll('.notch button')].some((b) => [b.textContent, b.title, b.getAttribute('aria-label')].some((t) => ${re}.test((t || '').trim())))`)
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const vpnMsg = { type: 'vpn', available: true, reason: null, items: [{ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'off', control: 'none', error: null, profiles: 2 }], connections: [] }
  const quickMsg = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DE-EXEMPLO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const workMsg = { type: 'work', configured: true, items: [], checking: null, updatedAt: iso(60_000), paused: null, error: null, canMark: true, action: null }

  // Abre a aba Controle com o que o host mandaria (inclusive VPN, Docker e Trabalho: quem esconde são as capacidades)
  async function openControls(size, packs, controls = CONTROLS) {
    await open(size, packs)
    await hoverOpen(); await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...controls })
    await host(quickMsg)
    await host({ type: 'tailscale', available: true, state: 'stopped', reason: null })
    await host(vpnMsg)
    await host({ type: 'dockerInstalled', installed: true })
    await host(workMsg)
    await sleep(500)
  }

  const run = (fn) => async () => { try { await fn() } finally { await setScheme('dark'); await resetView() } }

  return {
    'tipo-do-note-geral': run(async () => {
      for (const size of ['M', 'G']) {
        for (const scheme of ['dark', 'light']) {
          await setScheme(scheme)
          for (const state of STATES) {
            const v = await open(size, state.packs)
            await openAjustes(); await sleep(500)
            const s = await geralState()
            const tag = `${size} ${scheme} ${state.name}`
            console.log(`== Geral ${tag}`)
            console.log('  linhas:', ok(s && same(s.rows, rowsFor(state.packs))), s && s.rows.join(' '))
            console.log('  pílulas:', ok(s && same(s.pills, [['Jogos', String(state.packs.games), true], ['Trabalho', String(state.packs.work), true]])), JSON.stringify(s && s.pills))
            console.log('  cabe sem rolar:', ok(s && s.over.every((n) => n <= 1)), JSON.stringify(s && s.over), '| nada cortado:', ok(s && !s.cut.length), s && s.cut.join(','), '| "Uso do note" inteiro:', ok(s && s.label && s.label[0] === 'Uso do note' && s.label[1]))
            await shotFull(`tipo-do-note-geral-${size.toLowerCase()}-${scheme}-${state.name}`, v)
          }
        }
      }
    }),

    'tipo-do-note-salvar': run(async () => {
      await open('M', { games: true, work: true })
      await openAjustes(); await sleep(500)
      const saved = []
      for (const label of ['Jogos', 'Trabalho', 'Jogos']) {
        await evaluate('window.__sent.length = 0')
        await clickText(label, '[data-setting="general.packs"] [role="switch"]')
        const all = await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave')`)
        saved.push(all.length === 1 ? all[0] : null)
      }
      const rest = saved.map((m) => m && JSON.stringify({ ...m, packs: null }))
      console.log('== Clicar nas pílulas salva só os pacotes')
      console.log('  um save por clique:', ok(saved.every(Boolean)))
      console.log('  pacotes em ordem:', ok(same(saved.map((m) => m && m.packs), [{ games: false, work: true }, { games: false, work: false }, { games: true, work: false }])), JSON.stringify(saved.map((m) => m && m.packs)))
      console.log('  o resto não muda (módulos inclusive):', ok(rest.every((r) => r && r === rest[0])))
    }),

    'tipo-do-note-some': run(async () => {
      console.log('== Aba Controle, menu rápido e reunião')
      for (const packs of [{ games: true, work: true }, { games: false, work: false }]) {
        const on = packs.games
        await openControls('M', packs)
        const tiles = await evaluate(`document.querySelector('[data-part="tiles"]')?.innerText ?? ''`)
        console.log(`  pacotes ${on ? 'ligados' : 'desligados'}:`)
        console.log('    bloco do Modo Jogo:', ok(/Modo Jogo/.test(tiles) === on), '| VPN:', ok((await has('[data-part="vpn-toggle"]')) === on), '| Docker:', ok((await notchHas('/Docker/')) === on), '| aba Trabalho:', ok((await notchHas('/^Trabalho/')) === on))
        await shotFull(`tipo-do-note-controle-${on ? 'ligado' : 'desligado'}`, VIEWS.M)

        await open('M', packs)
        await click(VIEWS.M.w / 2, 15, 'right'); await sleep(700)
        console.log('    Modo Jogo no menu rápido:', ok((await has('.notch button[aria-label^="Modo Jogo"]')) === on))
      }

      console.log('== Modo Jogo ligado por fora, com o pacote Jogos desligado: dá para sair')
      const off = { games: false, work: true }
      await openControls('M', off, { ...CONTROLS, gameMode: { on: true, busy: false } })
      const tiles = await evaluate(`document.querySelector('[data-part="tiles"]')?.innerText ?? ''`)
      console.log('  bloco na aba Controle:', ok(/Modo Jogo/.test(tiles) && /Ativo/.test(tiles)), '| sem o botão de configurar:', ok(!(await has('button[title="Configurar o Modo Jogo"]'))))
      await open('M', off)
      await host({ type: 'game', on: true }); await sleep(300)
      await click(VIEWS.M.w / 2, 15, 'right'); await sleep(700)
      console.log('  item no menu rápido:', ok(await has('.notch button[aria-label="Modo Jogo ligado"]')))

      // Reunião em 8 min: com Trabalho ligado o cartão aparece; desligado, não (mesmo com "Avisar reuniões" salvo ligado)
      const pad = (n) => String(n).padStart(2, '0')
      const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
      const meetingShows = async (packs, tries) => {
        await open('M', packs, { meetingAlerts: true })
        const start = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 8 * 60_000)
        const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:tipo', 'SUMMARY:Reunião com cliente', 'DTSTART:' + stamp(start), 'DTEND:' + stamp(new Date(start.getTime() + 45 * 60_000)), 'LOCATION:Google Meet', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
        await host({ type: 'agenda', calendars: [{ id: 'c1', name: 'Trabalho', color: 'sky', ics, fetchedAt: iso(60_000), loading: false, error: null }], adding: false, addResult: null, max: 5 })
        for (let i = 1; i <= tries; i += 1) {
          await sleep(1000)
          if (await evaluate(`/Reunião com cliente/.test(document.querySelector('.notch')?.innerText ?? '')`)) return i
        }
        return 0
      }
      const seen = await meetingShows({ games: true, work: true }, 24)
      console.log('  cartão de reunião com Trabalho ligado:', ok(seen > 0), seen ? `${seen}s` : '')
      console.log('  sem cartão com Trabalho desligado:', ok((await meetingShows({ games: true, work: false }, seen + 4)) === 0))
    }),
  }
}
