// Cenas do preview: Central › Organização (parte 1 de 3: uma regra só para os botões, e a 1b que devolve Modo avião e Projetar). PREVIEW_SLOT=110.
// O preview não tem host: as cenas mandam as mensagens (capabilities, controls, quick, tailscale, vpn, phone, network) e conferem o que a interface faz.
//  - central-folhas: cada folha (Hotspot, Projetar, VPN, confirmação do Tailscale) abre na coluna da direita e nunca cruza o slider de Brilho, o de Volume nem os blocos; só uma folha por vez.
//  - central-esc: nas telas Rede, Som e Bluetooth o Esc volta para a principal e o notch continua aberto; o 2º Esc fecha; com o campo de senha em foco o Esc volta só para a lista.
//  - central-grade: as 3 colunas dos blocos e as das pílulas (Avião, Hotspot, Projetar / Tailscale, VPN) têm as mesmas bordas (±1 px).
// Esc sempre por CDP (Input.dispatchKeyEvent): window.dispatchEvent fecharia o notch todo. Cada cena roda em M e G.
// Uso: PREVIEW_SLOT=110 node tools/preview.mjs <pasta> central-folhas,central-esc,central-grade
//
// Parte 2 de 3 (cartão Sistema com nome em tudo), PREVIEW_SLOT=111:
//  - central-avell: Avell com GPU, Docker, Impressora, Celular e 0 a 3 acessórios. Ferramentas com nome nas duas linhas, energia ("Modo Avell", "Trocando…") no topo, números em 2 colunas,
//    legenda "Conexões" na esquerda, linha do Windows com Config., Tarefas (Gerenciador), Captura, Bloquear e Avell (5 colunas, alinhadas às da linha das telas); registra de quantos acessórios o cartão passa dos 226 px e rola (card-scroll); nenhum rótulo truncado; cada ferramenta faz o que fazia.
//  - central-thinkpad: sem Avell e sem GPU (energia do Windows, só CPU, RAM e Bateria, sem a ferramenta Avell).
//  - central-minimo: Linux (sem energia, sem pílulas, sem legenda "Conexões"; a linha das telas do notch some).
// Uso: PREVIEW_SLOT=111 node tools/preview.mjs <pasta> central-avell,central-thinkpad,central-minimo
export default function scenes(ctx) {
  const { call, evaluate, host, click, clickText, shot, sleep, load, hoverOpen, CONTROLS, SETTINGS } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => { const at = await center(sel); if (!at) { console.log('  não achei:', sel); return false } await click(at[0], at[1]); await sleep(350); return true }
  const key = async (k) => { const code = k === 'Escape' ? 27 : 0; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); await sleep(350) }
  // retângulo [esq, topo, dir, base] de um elemento (ou null)
  const box = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })()`)
  const cross = (a, b) => Boolean(a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])

  const CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true, phone: true } }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: true, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 2, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const ts = (state) => ({ type: 'tailscale', available: true, state, reason: null })
  const PHONE_ON = { type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [] } }
  const VPNS = { type: 'vpn', available: true, reason: null, items: [{ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'on', control: 'none', error: null }, { id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'off', control: 'none', error: null, profiles: 7 }] }
  const NET = {
    type: 'network',
    cable: { connected: true, ip: '192.168.1.93', speed: 1000, name: 'Controlador Ethernet' },
    tailscale: { installed: true, connected: true, ip: '100.101.7.12' },
    ping: { internet: 12, router: 2 },
    saved: ['Casa 5G'],
    wifi: { available: true, on: true, connected: true, ssid: 'Casa 5G', signal: 86, band: '5 GHz', ip: '192.168.1.94', speed: 866 },
    nearby: [
      { ssid: 'Casa 5G', signal: 86, saved: true, security: 'wpa2', connectable: true },
      { ssid: 'Vizinho_Wifi', signal: 52, saved: false, security: 'wpa2', connectable: true },
    ],
  }

  // Abre a aba da central ("Note" hoje, "Controle" depois da parte 3 das abas: acha a que existir) com tudo ligado, no tamanho pedido
  async function openControl(size) {
    await load({ settings: { ...SETTINGS, size } })
    await host({ type: 'capabilities', ...CAPS })
    await hoverOpen()
    const tab = await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith('Controle')) ? 'Controle' : 'Note'`)
    await clickText(tab); await sleep(300)
    await host({ type: 'controls', ...CONTROLS })
    await host(quick); await host(ts('running')); await host(PHONE_ON); await host(VPNS)
    await sleep(350)
  }

  // ---------- Parte 2: dados e auxiliares do cartão Sistema ----------
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const SYSTEM_GPU = { type: 'system', ...ctx.SYSTEM, hasGpu: true }
  const SYSTEM_NO_GPU = { type: 'system', ...ctx.SYSTEM, gpu: null, hasGpu: false }
  const ago = (ms) => new Date(Date.now() - ms).toISOString()
  const PHONE_PAIRED = { type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [{ id: 'a1b2c3d4e5f60718', name: 'Xiaomi', createdAt: ago(86400e3), seenAt: ago(2000) }], mirrorViewers: 0 } }
  const PHONE_WAITING = { type: 'phoneTransfer', out: { kind: 'clip', state: 'waiting' }, inbox: [] }
  const PHONE_IDLE = { type: 'phoneTransfer', out: { kind: 'clip', state: 'taken', by: 'Xiaomi' }, inbox: [] }
  const PRINTER = {
    type: 'printer', status: 'ok', name: 'Ender 3 V3 SE', configPath: 'C:\\Users\\teste\\AppData\\Local\\gustavo-notch\\octoprint.json', template: null, configError: null, hasKey: true, hasFallback: false,
    endpoint: 'primary', netError: null, version: '1.10.2', phase: 'printing', stateText: 'Printing', progress: 63.4, timeLeft: 4980, printTime: 3120, file: 'peca.gcode',
    tool: { actual: 209.6, target: 210 }, bed: { actual: 60, target: 60 }, hotSince: null, hotMinutes: 15, updatedAt: ago(2000), checking: false, action: null, notice: null,
  }
  // Acessórios sem fio (a mensagem `battery` traz hasBattery)
  const ACCESSORIES = [
    { id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 72, charging: false, hasBattery: true },
    { id: 'dev:headset', name: 'Headset USB', kind: 'headset', level: 78, charging: true, hasBattery: true },
    { id: 'dev:controller', name: 'Controle sem fio', kind: 'controller', level: 40, charging: false, hasBattery: true },
  ]

  // Abre a aba Controle com a máquina descrita: capacidades, controles, números, Docker, celular pareado (ou não) e acessórios. `windowsOnly: false` não manda Hotspot, Tailscale nem VPN
  async function openSystem({ size, caps = CAPS, controls, system, devices = [], phone = true, docker = true, windowsOnly = true }) {
    await load({ settings: { ...SETTINGS, size, phone: { enabled: true } } })
    await host({ type: 'capabilities', ...caps })
    await hoverOpen()
    await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...controls })
    await host(system)
    await host({ type: 'dockerInstalled', installed: docker })
    await host(phone ? PHONE_PAIRED : PHONE_ON)
    await host({ type: 'battery', devices })
    if (windowsOnly) { await host(quick); await host(ts('running')); await host(VPNS) }
    await sleep(400)
  }

  // O que o cartão Sistema mostra: títulos e rótulos das duas linhas de ferramentas, energia, números, acessórios, altura (natural x útil), rótulo truncado e as MEDIDAS (gaps, células, ícones, alinhamento, folga das bordas)
  const readSystem = () =>
    evaluate(`(() => {
      const tools = document.querySelector('[data-part="tools"]'); if (!tools) return null
      const sec = tools.closest('section'); const sb = sec.getBoundingClientRect()
      const R = (e) => e.getBoundingClientRect()
      const r1 = (n) => Math.round(n * 10) / 10
      const range = (list) => (list.length ? [r1(Math.min(...list)), r1(Math.max(...list))] : null)
      const spread = (list) => (list.length ? r1(Math.max(...list) - Math.min(...list)) : 0)
      const labels = (part) => [...document.querySelectorAll('[data-part="' + part + '"] > button')].map((b) => b.textContent.trim())
      const lefts = (part) => [...document.querySelectorAll('[data-part="' + part + '"] > button')].map((b) => R(b).left)
      const cut = []
      for (const e of sec.querySelectorAll('*')) { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') cut.push((e.textContent || '').trim().slice(0, 24)) }
      const kids = [...sec.children]
      const natural = kids.reduce((a, e) => a + R(e).height, 0) + 4 * (kids.length - 1)
      const usable = sec.clientHeight - 20
      const fits = natural <= usable + 1 && sec.scrollHeight <= sec.clientHeight + 1
      const scrolls = !fits && ['auto', 'scroll'].includes(getComputedStyle(sec).overflowY)
      const cells = [...sec.querySelectorAll('[data-part="stats"] > div')]
      const plain = cells.filter((e) => !e.matches('[data-part="accessory"]'))
      const power = sec.querySelector('[data-part="power"]')
      const a = lefts('tools-notch'), b = lefts('tools-windows')
      const left = [...document.querySelectorAll('section.card')].find((s) => s !== sec && s.querySelector('[role="slider"]'))
      const top = (sel) => { const e = sec.querySelector(sel); return e ? R(e).top : null }
      const toolBtns = [...sec.querySelectorAll('[data-part="tools-notch"] > button, [data-part="tools-windows"] > button')]
      const col = (i) => cells.filter((c, k) => k % 2 === i && R(c).width < 1.5 * R(cells[0]).width)
      const labelOf = (c) => R(c.firstElementChild.children[1]).left
      const valueOf = (c) => R(c.firstElementChild.children[2]).right
      const grid = (part) => { const g = sec.querySelector('[data-part="' + part + '"]'); return g ? [...g.children] : [] }
      const gapX = (els) => (els.length > 1 ? r1(R(els[1]).left - R(els[0]).right) : null)
      const groups = [...sec.querySelectorAll('[data-part="power"], [data-part="stats"], [data-part="tools-notch-group"], [data-part="tools-windows-group"]')]
      const groupGaps = groups.slice(1).map((g, i) => r1(R(g).top - R(groups[i]).bottom))
      const all = [...sec.querySelectorAll('*')].map(R).filter((x) => x.width > 0 && x.height > 0)
      const titles = [...sec.querySelectorAll('[data-part="group-title"]')]
      return {
        notch: labels('tools-notch'), windows: labels('tools-windows'),
        power: power ? power.textContent.trim() : '', powerDisabled: power ? [...power.querySelectorAll('button')].every((x) => x.disabled) : false,
        stats: plain.map((e) => e.textContent.trim()), statCols: new Set(plain.map((e) => Math.round(R(e).left))).size,
        batteryTitle: plain.find((e) => e.textContent.trim().startsWith('Bateria'))?.getAttribute('title') ?? null,
        accessories: sec.querySelectorAll('[data-part="accessory"]').length,
        natural: Math.round(natural), usable, fits, scrolls, cut,
        toolCols: a.every((x, i) => b[i] === undefined || Math.abs(x - b[i]) <= 1),
        toolsAtBottom: R(tools).bottom <= sb.bottom - 10 + 2,
        tops: { power: top('[data-part="power"]'), stats: top('[data-part="stats"]'), tools: top('[data-part="tools"]') },
        leftText: left ? left.innerText : '',
        // medidas para conferir na prévia
        m: {
          cardW: r1(sb.width), cardInnerW: r1(sb.width - 28), cardInnerH: usable,
          statW: range(cells.map((e) => R(e).width)), statH: range(cells.map((e) => R(e).height)),
          toolW: range(toolBtns.map((e) => R(e).width)), toolH: range(toolBtns.map((e) => R(e).height)),
          gapStatCol: gapX(cells), gapStatRow: cells.length > 2 ? r1(R(cells[2]).top - R(cells[0]).bottom) : null,
          gapToolCol: [gapX(grid('tools-notch')), gapX(grid('tools-windows'))],
          groupGaps,
          icons: [...new Set([...sec.querySelectorAll('svg')].map((s) => Math.round(R(s).width)))],
          titles: titles.map((t) => ({ text: t.textContent.trim(), size: getComputedStyle(t).fontSize, h: Math.round(R(t).height), color: getComputedStyle(t).color })),
          toolLabelSize: [...new Set(toolBtns.map((x) => getComputedStyle(x.querySelector('span.truncate')).fontSize))],
          alignL: spread(col(0).map(labelOf)) + spread(col(1).map(labelOf)),
          alignR: spread(col(0).map(valueOf)) + spread(col(1).map(valueOf)),
          inset: { left: r1(Math.min(...all.map((x) => x.left)) - sb.left), right: r1(sb.right - Math.max(...all.map((x) => x.right))), top: r1(Math.min(...all.filter((x) => x.top >= sb.top).map((x) => x.top)) - sb.top), bottom: r1(sb.bottom - Math.max(...all.filter((x) => x.bottom <= sb.bottom + 0.5).map((x) => x.bottom))) },
        },
      }
    })()`)

  // Acabamento do cartão Sistema: as medidas que a orquestradora confere na prévia (gap único de 4 px, células iguais, ícones de 14 px, títulos no mesmo estilo, alinhamento e folga das bordas)
  function checkMeasures(r, titles) {
    const m = r.m
    const same = (range) => Boolean(range) && range[1] - range[0] <= 0.6
    const near = (x, v) => x !== null && Math.abs(x - v) <= 0.6
    console.log('  medidas:', JSON.stringify(m))
    console.log('  células de número iguais em altura (19 a 34 px; a última, se sozinha, ocupa as duas colunas):', JSON.stringify({ w: m.statW, h: m.statH }), ok(same(m.statH) && m.statH[0] >= 18.5 && m.statH[0] <= 34.5 && (same(m.statW) || m.statW[1] <= 2 * m.statW[0] + 6)))
    console.log('  botões de ferramenta iguais (largura e altura 32 px):', JSON.stringify({ w: m.toolW, h: m.toolH }), ok(r.notch.length + r.windows.length === 0 || (same(m.toolW) && same(m.toolH) && near(m.toolH[0], 32))))
    const g = m.groupGaps
    const fixed = []
    if (r.power !== '') fixed.push(g[0])
    if (r.notch.length > 0) fixed.push(g[g.length - 1])
    console.log('  gap único de 4 px (colunas dos números, fileiras, colunas das ferramentas e entre grupos; só o que vem antes das ferramentas absorve a folga):', JSON.stringify({ colNum: m.gapStatCol, linhaNum: m.gapStatRow, colTools: m.gapToolCol, grupos: g }),
      ok(near(m.gapStatCol, 4) && (m.gapStatRow === null || near(m.gapStatRow, 4)) && m.gapToolCol.every((x) => x === null || near(x, 4)) && fixed.every((x) => near(x, 4)) && g.every((x) => x >= 3.4)))
    console.log('  ícones todos de 14 px:', JSON.stringify(m.icons), ok(m.icons.length === 1 && m.icons[0] === 14))
    console.log('  títulos de grupo no mesmo estilo (10 px, 12 px de linha):', JSON.stringify(m.titles.map((t) => t.text)), ok(JSON.stringify(m.titles.map((t) => t.text)) === JSON.stringify(titles) && new Set(m.titles.map((t) => t.size + '/' + t.h + '/' + t.color)).size === 1 && m.titles[0].size === '10px'))
    console.log('  nome das ferramentas em 10 px, sem cortar:', JSON.stringify(m.toolLabelSize), ok(m.toolLabelSize.length <= 1 && (m.toolLabelSize[0] ?? '10px') === '10px' && r.cut.length === 0))
    console.log('  rótulos à esquerda e valores à direita alinhados em cada coluna (soma das diferenças ≤ 1 px):', JSON.stringify({ rotulos: m.alignL, valores: m.alignR }), ok(m.alignL <= 1 && m.alignR <= 1))
    console.log('  nada colado na borda do cartão (esq/dir ≥ 14 px, topo/base ≥ 10 px):', JSON.stringify(m.inset), ok(m.inset.left >= 13.5 && m.inset.right >= 13.5 && m.inset.top >= 9.5 && (r.scrolls || m.inset.bottom >= 9.5)))
  }

  // As caixas dos controles da esquerda que uma folha nunca pode cobrir
  const LEFT = {
    brilho: '[role="slider"][aria-label="Brilho"]',
    volume: '[role="slider"][aria-label="Volume"]',
    wifi: 'button[title^="Wi-Fi:"]',
    bluetooth: 'button[title^="Bluetooth:"]:not([title*="aparelhos"])',
    jogo: 'button[title^="Modo Jogo:"]',
    pilulas: '[data-part="quick-toggles"]',
  }
  // Folha aberta: está no suporte da coluna da direita, dentro do notch, e não cruza nenhum controle da esquerda
  async function checkSheet(label, title) {
    const sheet = await box('[data-panel-sheet]')
    const hostBox = await box('[data-part="sheet-host"]')
    const notch = await box('.notch')
    const leftCard = await evaluate(`document.querySelector('[data-part="quick-toggles"]').closest('section').getBoundingClientRect().right`)
    const crossed = []
    for (const [name, sel] of Object.entries(LEFT)) { if (cross(sheet, await box(sel))) crossed.push(name) }
    const inHost = sheet && hostBox && sheet[0] >= hostBox[0] - 1 && sheet[2] <= hostBox[2] + 1 && sheet[1] >= hostBox[1] - 1 && sheet[3] <= hostBox[3] + 1
    const inside = sheet && notch && sheet[0] >= notch[0] && sheet[2] <= notch[2] && sheet[1] >= notch[1] && sheet[3] <= notch[3]
    const heading = await evaluate(`document.querySelector('[data-panel-sheet] p')?.textContent.trim() ?? null`)
    console.log(`  ${label}: folha ${sheet ? Math.round(sheet[2] - sheet[0]) + 'x' + Math.round(sheet[3] - sheet[1]) : 'não abriu'}, título ${JSON.stringify(heading)}`,
      '| na coluna da direita:', ok(inHost), '| à direita do cartão de controles:', ok(sheet && sheet[0] >= leftCard - 1), '| dentro do notch:', ok(inside), '| cruza algum controle:', JSON.stringify(crossed), ok(crossed.length === 0), '| título certo:', ok(heading === title))
  }

  return {
    // Cada folha abre na coluna da direita, sem cobrir sliders nem blocos; uma folha por vez
    async 'central-folhas'() {
      for (const size of ['M', 'G']) {
        console.log(`== folhas (${size})`)
        await openControl(size)
        console.log('  suporte da folha existe e está vazio (não pega o mouse):', ok((await has('[data-part="sheet-host"]')) && (await count('[data-panel-sheet]')) === 0 && (await evaluate(`getComputedStyle(document.querySelector('[data-part="sheet-host"]')).pointerEvents === 'none'`))))

        await press('button[aria-label="Hotspot: detalhes"]')
        await checkSheet('Hotspot', 'Zona Wi-Fi')
        await shot(`central-1-hotspot-${size}`, 340)
        console.log('  Hotspot aberto: o corpo do botão liga/desliga e a seta fica marcada:', await evaluate(`document.querySelector('button[aria-label="Hotspot: detalhes"]').getAttribute('aria-expanded')`) === 'true' ? 'ok' : 'ERRADO')

        // Projetar: a lista de modos troca a folha do Hotspot, na mesma coluna
        await press('[data-part="display-toggle"] > button')
        console.log('  Projetar fecha a do Hotspot (só uma folha):', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="menu"][aria-label="Projetar"]')) && !(await has('[role="dialog"][aria-label="Hotspot"]'))))
        await checkSheet('Projetar', 'Projetar')
        await shot(`central-1b-projetar-${size}`, 340)

        // outra folha: a primeira fecha
        await press('[data-part="vpn-toggle"] > button')
        console.log('  VPN fecha a do Projetar (só uma folha):', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="dialog"][aria-label="VPNs"]')) && !(await has('[role="dialog"][aria-label="Hotspot"]'))))
        await checkSheet('VPN', 'VPNs')
        await shot(`central-2-vpn-${size}`, 340)

        await press('[data-part="tailscale-toggle"] > button')
        console.log('  Tailscale (celular ligado) troca a folha pela confirmação:', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="alertdialog"]')) && !(await has('[role="dialog"][aria-label="VPNs"]'))))
        await checkSheet('Tailscale', 'Desligar o Tailscale')
        await shot(`central-3-tailscale-${size}`, 340)

        await press('button[aria-label="Hotspot: detalhes"]')
        console.log('  abrir o Hotspot com a confirmação aberta: a confirmação sai:', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="dialog"][aria-label="Hotspot"]')) && !(await has('[role="alertdialog"]'))))

        // fechar: Esc (só a folha), ‹ e a mesma seta
        await key('Escape')
        console.log('  Esc fecha só a folha, o notch continua aberto:', ok(!(await has('[data-panel-sheet]')) && (await has('[data-part="quick-toggles"]'))))
        await press('button[aria-label="Hotspot: detalhes"]'); await press('[data-part="sheet-host"] button[aria-label="Voltar"]')
        console.log('  ‹ fecha a folha:', ok(!(await has('[data-panel-sheet]'))))
        await press('[data-part="vpn-toggle"] > button'); await press('[data-part="vpn-toggle"] > button')
        console.log('  apertar a pílula VPN de novo fecha:', ok(!(await has('[data-panel-sheet]'))))

        // a folha não fecha a coluna da direita para sempre: com ela fechada, o cartão Sistema responde ao mouse
        const sys = await evaluate(`(() => { const e = document.querySelector('[data-part="sheet-host"]'); const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && !e.contains(t) })()`)
        console.log('  sem folha, o clique chega no cartão Sistema:', ok(sys))

        // trocar de aba fecha a folha
        await press('button[aria-label="Hotspot: detalhes"]')
        await clickText('Agora'); await sleep(350)
        await clickText(await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith('Controle')) ? 'Controle' : 'Note'`)); await sleep(350)
        console.log('  trocar de aba fecha a folha:', ok(!(await has('[data-panel-sheet]'))))
      }
    },

    // Esc nas telas de detalhe: volta para a principal; o 2º Esc fecha o notch; com o campo em foco o campo cuida
    async 'central-esc'() {
      for (const size of ['M', 'G']) {
        console.log(`== Esc nas telas (${size})`)
        await openControl(size)
        const telas = [
          ['Rede', 'button[title="Rede: cabo, Wi-Fi, ping e Tailscale"]'],
          ['Som', 'button[title="Som: saída, microfone e apps"]'],
          ['Bluetooth', 'button[title="Bluetooth: aparelhos pareados e bateria"]'],
          ['Modo Jogo', 'button[title="Configurar o Modo Jogo"]'],
        ]
        for (const [nome, sel] of telas) {
          await press(sel)
          if (nome === 'Rede') await host(NET)
          const dentro = !(await has('[data-part="quick-toggles"]'))
          await key('Escape')
          console.log(`  ${nome}: abriu a tela (${ok(dentro)}); Esc volta para a principal e o notch continua aberto:`, ok(await has('[data-part="quick-toggles"]')))
          if (nome === 'Rede') await shot(`central-4-esc-rede-${size}`, 340)
        }

        // o 2º Esc (já na principal) fecha o notch
        await press(telas[0][1]); await host(NET)
        await key('Escape'); await key('Escape'); await sleep(500)
        console.log('  Rede: Esc, Esc de novo: volta e depois fecha o notch:', ok(!(await has('[data-part="quick-toggles"]'))), '| altura do notch agora:', await evaluate(`Math.round(document.querySelector('.notch')?.getBoundingClientRect().height ?? 0)`))

        // campo de senha em foco: o Esc é do campo (volta só para a lista da Rede)
        await openControl(size)
        await press(telas[0][1]); await host(NET)
        await press('button[title^="Vizinho_Wifi"]')
        const formAberto = await has('input[aria-label="Senha da rede"]')
        await press('input[aria-label="Senha da rede"]')
        const focado = await evaluate(`document.activeElement?.getAttribute('aria-label') === 'Senha da rede'`)
        await key('Escape')
        console.log('  campo de senha em foco:', ok(formAberto && focado), '| Esc volta só para a lista (continua na Rede, sem o formulário):', ok(!(await has('input[aria-label="Senha da rede"]')) && !(await has('[data-part="quick-toggles"]')) && (await has('button[title="Buscar redes agora"]'))))
        await key('Escape')
        console.log('  sem o campo, o próximo Esc volta para a principal:', ok(await has('[data-part="quick-toggles"]')))
      }
    },

    // As 3 colunas dos blocos e as das pílulas têm as mesmas bordas
    async 'central-grade'() {
      for (const size of ['M', 'G']) {
        console.log(`== grade (${size})`)
        await openControl(size)
        const tiles = await evaluate(`['button[title^="Wi-Fi:"]', 'button[title="Bluetooth: Desligado"], button[title="Bluetooth: Ligado"]', 'button[title^="Modo Jogo:"]'].map((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.height)] })`)
        const pills = await evaluate(`[...document.querySelectorAll('[data-part="quick-toggles"] > [data-part]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.part, Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.height), Math.round(r.top)] })`)
        console.log('  blocos (esq, dir, altura):', JSON.stringify(tiles))
        console.log('  pílulas (parte, esq, dir, altura):', JSON.stringify(pills))
        // 1ª fileira: Avião, Hotspot e Projetar sob os 3 blocos; 2ª fileira: Tailscale e VPN nas 2 primeiras colunas
        const col = [0, 1, 2, 0, 1]
        const lined = tiles.length === 3 && pills.length === 5 && tiles.every(Boolean) && pills.every((p, i) => Math.abs(tiles[col[i]][0] - p[1]) <= 1 && Math.abs(tiles[col[i]][1] - p[2]) <= 1)
        console.log('  bordas x iguais nas 2 fileiras (±1 px):', ok(lined))
        console.log('  duas alturas só: blocos 44 px e pílulas 30 px:', ok(tiles.every((t) => t && t[2] >= 44 && t[2] <= 64) && pills.every((p) => p[3] >= 30 && p[3] <= 40)))
        console.log('  ordem Avião, Hotspot, Projetar / Tailscale, VPN:', ok(pills.map((p) => p[0]).join() === 'airplane-toggle,hotspot-toggle,display-toggle,tailscale-toggle,vpn-toggle'))
        console.log('  duas fileiras: 3 pílulas em cima, 2 embaixo, com o mesmo espaço de uma para a outra:', ok(pills[0][4] === pills[1][4] && pills[1][4] === pills[2][4] && pills[3][4] === pills[4][4] && pills[3][4] - pills[0][4] === 38))
        const card = await evaluate(`(() => { const s = document.querySelector('[data-part="quick-toggles"]').closest('section'); return { overflow: s.scrollHeight > s.clientHeight + 1 } })()`)
        console.log('  o cartão de controles não rola:', ok(!card.overflow))
        await shot(`central-5-grade-${size}`, 340)
      }
    },

    // ---------- Parte 2: cartão Sistema com nome em tudo (PREVIEW_SLOT=111) ----------

    // Avell com GPU, Docker, Impressora, Celular e de 0 a 3 acessórios: energia em cima, números em 2 colunas, ferramentas com nome.
    // Registra a partir de quantos acessórios o cartão passa dos 226 px e rola (card-scroll); nunca pode cortar sem rolagem nem truncar rótulo
    async 'central-avell'() {
      for (const size of ['M', 'G']) {
        console.log(`== cartão Sistema, Avell (${size})`)
        await openSystem({ size, controls: CONTROLS, system: SYSTEM_GPU })
        await host({ type: 'printer', ...PRINTER }); await sleep(300)
        const r0 = await readSystem()
        console.log('  ferramentas do notch:', JSON.stringify(r0.notch), ok(JSON.stringify(r0.notch) === JSON.stringify(['2º plano', 'Docker', 'Impressora', 'Celular', 'US'])))
        console.log('  ferramentas do Windows:', JSON.stringify(r0.windows), ok(JSON.stringify(r0.windows) === JSON.stringify(['Config.', 'Tarefas', 'Captura', 'Bloquear', 'Avell']) && r0.windows.length === r0.notch.length))
        console.log('  energia (legenda e modos) no topo, depois os números, depois as ferramentas:', JSON.stringify(r0.power), ok(r0.power.startsWith('Modo Avell') && r0.power.includes('Office') && r0.power.includes('Balance') && r0.power.includes('Turbo') && r0.tops.power < r0.tops.stats && r0.tops.stats < r0.tops.tools))
        console.log('  números: CPU, RAM, GPU, VRAM, Bateria em 2 colunas:', JSON.stringify(r0.stats), ok(r0.stats.length === 5 && /^CPU/.test(r0.stats[0]) && /^Bateria/.test(r0.stats[4]) && r0.statCols === 2))
        console.log('  "Bateria" mostra só o %, o resto fica no title:', ok(/^Bateria80%$/.test(r0.stats[4]) && /na tomada/.test(r0.batteryTitle ?? '')))
        console.log('  esquerda: legenda "Conexões" e sem energia:', ok(r0.leftText.includes('Conexões') && !/Modo Avell|Energia/.test(r0.leftText)))
        checkMeasures(r0, ['Modo Avell', 'Telas', 'Windows ↗'])
        console.log('  Gerenciador de Tarefas e Captura de tela na linha do Windows, com os title de antes:', ok((await has('[data-part="tools-windows"] > button[title="Gerenciador de Tarefas"]')) && (await has('[data-part="tools-windows"] > button[title="Captura de tela"]'))))
        console.log('  colunas das duas linhas de ferramentas alinhadas (±1 px):', ok(r0.toolCols))
        console.log('  pontos: impressora (imprimindo)', ok(await has('button[title^="Impressora 3D"] span[aria-label]')))
        await host(PHONE_WAITING); await sleep(250)
        console.log('  pontos: celular (esperando o celular pegar o texto)', ok(await has('[data-phone-open] span[aria-label]')))
        await host(PHONE_IDLE); await sleep(250)
        console.log('  pontos: celular sem ponto depois de pegar', ok(!(await has('[data-phone-open] span[aria-label]'))))

        // de 0 a 3 acessórios: em que ponto o cartão passa de 226 px
        for (const n of [0, 1, 2, 3]) {
          await host({ type: 'battery', devices: ACCESSORIES.slice(0, n) }); await sleep(300)
          const r = await readSystem()
          console.log(`  ${n} acessório(s): conteúdo ${r.natural} px de ${r.usable} px úteis, ${r.fits ? 'cabe' : 'passa e ' + (r.scrolls ? 'ROLA por dentro (card-scroll)' : 'CORTA sem rolagem')}`,
            '| células de acessório:', r.accessories, ok(r.accessories === n), '| rótulos cortados:', JSON.stringify(r.cut), ok(r.cut.length === 0), '| nada cortado sem rolagem:', ok(r.fits || r.scrolls))
          if (n === 1 || n === 3) await shot(`central-6-avell-${n}acc-${size}`, 340)
        }

        // Daqui em diante com 1 acessório (o cartão cabe): com o cartão rolando, os botões de baixo ficariam escondidos do clique
        await host({ type: 'battery', devices: ACCESSORIES.slice(0, 1) }); await sleep(300)

        // "Trocando…" no lugar da legenda enquanto o app da Avell troca o modo
        await host({ type: 'controls', ...CONTROLS, avell: { mode: 'Balance', busy: true } }); await sleep(300)
        const busy = await readSystem()
        console.log('  Trocando…:', JSON.stringify(busy.power), ok(busy.power.startsWith('Trocando…') && busy.powerDisabled))
        await host({ type: 'controls', ...CONTROLS }); await sleep(300)
        await clearSent(); await clickText('Office')
        console.log('  Office manda o modo ao host:', JSON.stringify((await sent('avell')).map((m) => m.mode)), ok((await sent('avell')).length === 1 && (await sent('avell'))[0].mode === 'Office'))

        // cada ferramenta faz o mesmo de antes: as do Windows mandam launch; o teclado troca o layout; as do notch abrem a tela e o Esc volta
        await clearSent()
        for (const label of ['Config.', 'Tarefas', 'Captura', 'Bloquear', 'Avell']) await clickText(label)
        console.log('  Config., Tarefas, Captura, Bloquear e Avell mandam launch settings, taskmgr, snip, lock, avell:', JSON.stringify((await sent('launch')).map((m) => m.target)), ok(JSON.stringify((await sent('launch')).map((m) => m.target)) === JSON.stringify(['settings', 'taskmgr', 'snip', 'lock', 'avell'])))
        await clearSent(); await clickText('US')
        console.log('  teclado troca para o próximo layout (ABNT):', JSON.stringify(await sent('kbLayout')), ok((await sent('kbLayout')).length === 1 && (await sent('kbLayout'))[0].id === '4160416'))
        for (const [label, title] of [['2º plano', 'Segundo plano'], ['Docker', 'Docker'], ['Impressora', 'Impressora'], ['Celular', 'Celular']]) {
          await clickText(label); await sleep(300)
          const opened = !(await has('[data-part="tools"]'))
          await key('Escape')
          console.log(`  ${label} abre a tela (${title}) e o Esc volta para o cartão:`, ok(opened && (await has('[data-part="tools"]'))))
        }
      }
    },

    // ThinkPad: sem Avell nem GPU. Energia do Windows no topo, só CPU, RAM e Bateria, ferramentas sem Avell
    async 'central-thinkpad'() {
      for (const size of ['M', 'G']) {
        console.log(`== cartão Sistema, ThinkPad (${size})`)
        const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { avell: false, gpu: false, quickSettings: true, tailscale: true, vpn: true, phone: false } }
        await openSystem({ size, caps, controls: { ...CONTROLS, avell: null, powerMode: 'balanced' }, system: SYSTEM_NO_GPU, devices: ACCESSORIES.slice(0, 1), phone: false })
        const r = await readSystem()
        console.log('  energia do Windows no topo:', JSON.stringify(r.power), ok(r.power.startsWith('Energia') && r.power.includes('Eficiência') && r.power.includes('Equilíbrio') && r.power.includes('Turbo') && r.tops.power < r.tops.stats))
        console.log('  números: só CPU, RAM e Bateria (sem GPU nem VRAM):', JSON.stringify(r.stats), ok(r.stats.length === 3 && !r.stats.some((t) => /GPU|VRAM/.test(t))))
        console.log('  1 acessório na célula livre (ao lado da Bateria):', ok(r.accessories === 1))
        console.log('  ferramentas do notch (sem Celular):', JSON.stringify(r.notch), ok(JSON.stringify(r.notch) === JSON.stringify(['2º plano', 'Docker', 'Impressora', 'US'])))
        console.log('  ferramentas do Windows (sem Avell):', JSON.stringify(r.windows), ok(JSON.stringify(r.windows) === JSON.stringify(['Config.', 'Tarefas', 'Captura', 'Bloquear'])))
        checkMeasures(r, ['Energia', 'Telas', 'Windows ↗'])
        console.log('  cabe sem rolar e sem rótulo cortado:', ok(r.fits && r.cut.length === 0), JSON.stringify({ natural: r.natural, usable: r.usable }))
        console.log('  esquerda: legenda "Conexões" e sem energia:', ok(r.leftText.includes('Conexões') && !/Energia/.test(r.leftText)))
        await shot(`central-7-thinkpad-${size}`, 340)
        await clearSent(); await clickText('Turbo')
        console.log('  Turbo manda powerMode performance:', JSON.stringify((await sent('powerMode')).map((m) => m.mode)), ok((await sent('powerMode'))[0]?.mode === 'performance'))
      }
    },

    // Mínimo (Linux): sem energia, sem pílulas e sem a legenda "Conexões"; só CPU, RAM e Bateria e as ferramentas que existem
    async 'central-minimo'() {
      for (const size of ['M', 'G']) {
        console.log(`== cartão Sistema, mínimo / Linux (${size})`)
        const caps = { platform: 'linux', shell: 'electron', hostVersion: 'preview', caps: { avell: false, gpu: false, quickSettings: false, tailscale: false, vpn: false, phone: false, docker: false, background: false, printer: false, taskbar: false } }
        await openSystem({ size, caps, controls: { ...CONTROLS, avell: null, powerMode: null, keyboard: null }, system: SYSTEM_NO_GPU, devices: [], phone: false, docker: false, windowsOnly: false })
        const r = await readSystem()
        console.log('  sem energia:', ok(!(await has('[data-part="power"]'))))
        console.log('  sem pílulas e sem a legenda "Conexões":', ok(!(await has('[data-part="quick-toggles"]')) && !(await evaluate(`document.body.innerText.includes('Conexões')`))))
        console.log('  números: CPU, RAM e Bateria:', JSON.stringify(r.stats), ok(r.stats.length === 3))
        console.log('  nenhuma ferramenta do notch (linha some) e só Config., Tarefas, Captura e Bloquear no grupo "Sistema ↗" (Linux):', JSON.stringify({ notch: r.notch, windows: r.windows }), ok(r.notch.length === 0 && !(await has('[data-part="tools-notch"]')) && JSON.stringify(r.windows) === JSON.stringify(['Config.', 'Tarefas', 'Captura', 'Bloquear'])))
        checkMeasures(r, ['Sistema ↗'])
        console.log('  cabe e as ferramentas ficam logo abaixo dos números (sem vão até o fundo, sem passar do cartão):', ok(r.fits && r.cut.length === 0 && r.toolsAtBottom), JSON.stringify({ natural: r.natural, usable: r.usable }))
        await shot(`central-8-minimo-${size}`, 340)
      }
    },
  }
}
