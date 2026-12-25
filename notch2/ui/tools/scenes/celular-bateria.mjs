// Cena do Celular › Bateria do celular no notch (parte 1 de 1). Slot de prévia: 273. ESCRITA SEM RODAR em modo leve: a orquestradora roda na junção.
// Aba Controle, cartão Sistema: a célula "Celular" ("62% · 14:32", raio quando carrega) ao lado das dos acessórios, normal até 30 min, esmaecida de 30 min a 24 h,
// sem a célula com mais de 24 h, sem leitura ou sem aparelho; com 0 e 2 acessórios (o cartão rola por dentro com 2 ou mais). A leitura mais nova entre dois aparelhos vence.
// Ajustes › Celular: a linha de cada aparelho com "visto agora · 62% às 14:32", "carregando" e "62% há 2 dias"; um aparelho sem leitura fica só com o "visto".
// Rodar com o dist atual (npm run build antes), em notch2/ui: PREVIEW_SLOT=273 node tools/preview.mjs <pasta> celular-bateria
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { evaluate, host, clickText, openAjustes, hoverOpen, shot, sleep, iso, load, SETTINGS } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const MIN = 60_000
  const DEVICE = (id, name, extra = {}) => ({ id, name, createdAt: iso(3 * 86400e3), seenAt: iso(5_000), ...extra })
  const reading = (level, charging, agoMs) => ({ level, charging, at: iso(agoMs) })
  const phoneMsg = (devices) => ({ type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices, mirrorViewers: 0 } })
  const pad = (n) => String(n).padStart(2, '0')
  const clock = (agoMs) => { const d = new Date(Date.now() - agoMs); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
  const ACCESSORIES = [
    { id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 25, charging: false, hasBattery: true },
    { id: 'dev:headset', name: 'Headset USB', kind: 'headset', level: 78, charging: true, hasBattery: true },
  ]
  const settings = () => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, phone: { enabled: true } })

  /** Texto, opacidade e se cabe/rola da célula do celular e do cartão Sistema */
  const cell = () =>
    evaluate(`(() => {
      const c = document.querySelector('[data-part="phone-battery"]')
      const sec = document.querySelector('[data-part="stats"]')?.closest('section')
      const card = sec ? { rola: sec.scrollHeight > sec.clientHeight + 1, overflow: getComputedStyle(sec).overflowY } : null
      if (!c) return { found: false, card }
      const r = c.getBoundingClientRect(), s = sec.getBoundingClientRect()
      return { found: true, text: c.textContent.trim(), title: c.getAttribute('title'), opacity: getComputedStyle(c).opacity, charging: !!c.querySelector('svg.text-emerald-300'), dentroDaLargura: r.left >= s.left - 0.5 && r.right <= s.right + 0.5, card }
    })()`)

  const openControl = async () => {
    await hoverOpen()
    await clickText('Controle')
    await sleep(500)
  }

  return {
    'celular-bateria': async () => {
      console.log('Notch: célula "Celular" no cartão Sistema (aba Controle) e a linha dos aparelhos em Ajustes › Celular')
      await load({ settings: settings(), sessions: [], placement: { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 } })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } })

      // 1. normal: leitura de 3 min atrás, sem carregar
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, false, 3 * MIN) })]))
      await openControl()
      let c = await cell()
      console.log('  leitura recente: célula "62% · hora" sem esmaecer:', ok(c.found && c.text === `Celular62% · ${clock(3 * MIN)}` && c.opacity === '1'), JSON.stringify(c.text))
      console.log('  dica com nome, nível, hora e "atualiza com o app aberto":', ok(c.found && c.title === `Celular: Pixel · 62% · lido às ${clock(3 * MIN)} · atualiza com o app aberto`), JSON.stringify(c.title))
      console.log('  sem raio quando não carrega e cabe na largura do cartão:', ok(c.found && !c.charging && c.dentroDaLargura))
      await shot('celular-bateria-normal', 110)

      // 2. carregando
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, true, 2 * MIN) })])); await sleep(400)
      c = await cell()
      console.log('  carregando: raio e dica com "carregando":', ok(c.found && c.charging && /carregando/.test(c.title)))
      await shot('celular-bateria-carregando', 110)

      // 3. bateria baixa (vermelho, igual aos acessórios abaixo de 15%)
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(9, false, 2 * MIN) })])); await sleep(400)
      c = await cell()
      console.log('  baixa (9%): célula presente:', ok(c.found && /^Celular9%/.test(c.text)))
      await shot('celular-bateria-baixa', 110)

      // 4. esmaecida: de 30 min a 24 h
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, false, 31 * MIN) })])); await sleep(400)
      c = await cell()
      console.log('  31 min: esmaecida (opacidade menor que 1):', ok(c.found && Number(c.opacity) < 1), c.opacity)
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, false, 29 * MIN) })])); await sleep(400)
      console.log('  29 min: normal:', ok(Number((await cell()).opacity) === 1))
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, false, 5 * 3600e3) })])); await sleep(400)
      c = await cell()
      console.log('  5 h: esmaecida, com a hora de 5 h atrás:', ok(c.found && Number(c.opacity) < 1 && c.text.endsWith(clock(5 * 3600e3))))
      await shot('celular-bateria-esmaecida', 110)

      // 5. some: mais de 24 h, sem leitura, sem aparelho
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, false, 25 * 3600e3) })])); await sleep(400)
      console.log('  25 h: a célula some:', ok(!(await cell()).found))
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel')])); await sleep(400)
      console.log('  aparelho sem leitura (iPhone, Firefox, app antigo): sem célula:', ok(!(await cell()).found))
      await host(phoneMsg([])); await sleep(400)
      console.log('  sem celular pareado: sem célula:', ok(!(await cell()).found))
      await shot('celular-bateria-sem', 110)

      // 6. dois aparelhos: a leitura mais nova vence (mesmo a de nível menor)
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(80, false, 20 * MIN) }), DEVICE('fedcba9876543210', 'Xiaomi', { battery: reading(41, false, 4 * MIN) })])); await sleep(400)
      c = await cell()
      console.log('  dois aparelhos: vence o Xiaomi (leitura de 4 min):', ok(c.found && /^Celular41%/.test(c.text) && /Xiaomi/.test(c.title)))

      // 7. com 0 e com 2 acessórios (o cartão rola por dentro com 2 ou mais, e a célula nova não corta nada)
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, false, 3 * MIN) })]))
      await host({ type: 'battery', devices: [] }); await sleep(400)
      c = await cell()
      console.log('  0 acessórios: célula presente; cartão cabe ou rola por dentro:', ok(c.found && (!c.card.rola || c.card.overflow === 'auto')), JSON.stringify(c.card))
      await shot('celular-bateria-0-acessorios', 110)
      await host({ type: 'battery', devices: ACCESSORIES }); await sleep(500)
      c = await cell()
      console.log('  2 acessórios: célula presente; o cartão rola por dentro (sem cortar):', ok(c.found && (!c.card.rola || c.card.overflow === 'auto')), JSON.stringify(c.card))
      await shot('celular-bateria-2-acessorios', 110)

      // 8. Ajustes › Celular: uma linha por aparelho
      await host({ type: 'battery', devices: [] })
      await host(phoneMsg([DEVICE('0123456789abcdef', 'Pixel', { battery: reading(62, true, 3 * MIN) }), DEVICE('fedcba9876543210', 'Xiaomi', { battery: reading(41, false, 50 * 3600e3) }), DEVICE('00112233445566aa', 'Tablet')]))
      await openAjustes(); await sleep(500)
      await clickText('Celular', '[class*="grid-cols-[120px"] > nav > button'); await sleep(500)
      const lines = await evaluate(`[...document.querySelectorAll('[data-setting="phone.devices"] li')].map((li) => li.querySelector('p:nth-of-type(2)')?.textContent.trim())`)
      console.log('  Ajustes: aparelho com leitura recente e carregando:', ok(lines[0] === `visto agora · 62% às ${clock(3 * MIN)} · carregando`), JSON.stringify(lines[0]))
      console.log('  Ajustes: leitura de 2 dias atrás:', ok(/^visto agora · 41% há 2 dias$/.test(lines[1] ?? '')), JSON.stringify(lines[1]))
      console.log('  Ajustes: aparelho sem leitura fica só com o "visto":', ok(lines[2] === 'visto agora'), JSON.stringify(lines[2]))
      await shot('celular-bateria-ajustes', 110)
    },
  }
}
