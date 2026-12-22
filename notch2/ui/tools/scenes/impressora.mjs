// Cenas da Impressora 3D (OctoPrint): tela Note › Impressora, botão com ponto, aviso no Notch e no Dock, Modo Jogo e Linux.
// Cada cena roda nas escalas 1,0 e 1,5 e confere que nada sai da caixa. Dados inventados (caminho C:\Users\teste, 100.x.y.z, sem chave).
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const SCALES = [1, 1.5]
  let dsf = 1.5
  const setScale = async (s) => {
    dsf = s
    await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: s, mobile: false })
  }

  // ---------- Dados ----------
  const CONFIG_PATH = 'C:\\Users\\teste\\AppData\\Local\\gustavo-notch\\octoprint.json'
  const TEMPLATE = '{\n  "url": "http://100.x.y.z:5000",\n  "urlReserva": "",\n  "apiKey": "",\n  "nome": "Ender 3 V3 SE",\n  "avisoMin": 15\n}'
  const msg = (o = {}) => ({
    type: 'printer', status: 'ok', name: 'Ender 3 V3 SE', configPath: CONFIG_PATH, template: null, configError: null, hasKey: true, hasFallback: false,
    endpoint: 'primary', netError: null, version: '1.10.2', phase: 'operational', stateText: 'Operational', progress: null, timeLeft: null, printTime: null, file: null,
    tool: { actual: 24.1, target: 0 }, bed: { actual: 23.4, target: 0 }, hotSince: null, hotMinutes: 15, updatedAt: iso(2000), checking: false, action: null, notice: null, ...o,
  })
  const HOT = { tool: { actual: 209.8, target: 210 }, bed: { actual: 59.6, target: 60 }, hotSince: iso(16 * 60_000 + 20_000) }
  const PRINTING = { phase: 'printing', stateText: 'Printing', progress: 63.4, timeLeft: 4980, printTime: 3120, file: 'suporte-de-monitor-com-nome-bem-comprido-v12_final.gcode', tool: { actual: 209.6, target: 210 }, bed: { actual: 60, target: 60 } }
  const notice = (id, o = {}) => ({ id, kind: 'hotIdle', at: iso(1000), paused: false, minutes: 15, printTime: null, tool: 210, bed: 60, ...o })

  // ---------- Montagem ----------
  async function printerLoad({ state = msg(), dock = false, caps = null, game = false, settings = null } = {}) {
    await call('Page.navigate', { url: 'about:blank' }); await sleep(100)
    await load({ sessions: [] }) // abre a origem uma vez para poder gravar
    await evaluate(`localStorage.removeItem('notch.printer.seen'); localStorage.setItem('notch.notices', '[]')`)
    if (dock) await dockLoad({ settings: DOCK_SETTINGS, sessions: SESSIONS })
    else await load({ settings: settings ?? SETTINGS, sessions: SESSIONS })
    if (caps) await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    if (game) await host({ type: 'game', on: true })
    if (state) await host(state)
    await sleep(300)
  }
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
  const center = (sel, index = 0) => evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})][${index}]; if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  async function openPrinter() {
    await hoverOpen()
    await clickText('Controle'); await sleep(350)
    const b = await center('button[title^="Impressora 3D"]')
    if (!b) { console.log('  botão da impressora não achado'); return }
    await click(...b); await sleep(450)
  }

  // Print recortado no cartão/painel (com margem) e conferência: nada fora da caixa
  async function snap(name) {
    const tag = name + '-' + dsf.toFixed(1).replace('.', '_')
    const r = await evaluate(`(() => {
      const n = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); const b = n.getBoundingClientRect();
      const out = [];
      const clipped = (e) => { for (let p = e.parentElement; p && p !== n; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY + s.overflowX)) return true } return false };
      for (const e of n.querySelectorAll('*')) {
        const q = e.getBoundingClientRect(); if (!q.width || !q.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (!clipped(e) && (q.bottom > b.bottom + 0.5 || q.top < b.top - 0.5 || q.right > b.right + 0.5 || q.left < b.left - 0.5)) out.push('fora da caixa: ' + (e.textContent || e.tagName).trim().slice(0, 40));
        else if (!clipped(e) && !e.children.length && e.textContent.trim() && q.bottom > b.bottom - 10) out.push('encostado no fundo: ' + e.textContent.trim().slice(0, 40));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      return { box: { x: b.left, y: b.top, w: Math.round(b.width), h: Math.round(b.height) }, out: [...new Set(out)].slice(0, 12) };
    })()`)
    const m = 16
    const y = Math.max(0, r.box.y - m)
    const clip = { x: Math.max(0, r.box.x - m), y, width: Math.min(VW, r.box.w + 2 * m), height: Math.min(VH - y, r.box.h + 2 * m), scale: 1 }
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip })
    fs.writeFileSync(path.join(OUT, tag + '.png'), Buffer.from(data, 'base64'))
    console.log(tag, `${r.box.w}×${r.box.h}`, r.out.length ? '\n  ' + r.out.join('\n  ') : 'ok')
  }
  // Print da faixa de baixo (Modo Dock)
  async function snapBottom(name, h = 130) {
    const tag = name + '-' + dsf.toFixed(1).replace('.', '_')
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: VH - h, width: VW, height: h, scale: 1 } })
    fs.writeFileSync(path.join(OUT, tag + '.png'), Buffer.from(data, 'base64'))
    console.log(tag, 'ok')
  }
  const each = (fn) => async () => {
    try { for (const s of SCALES) { await setScale(s); await fn() } } finally { await setScale(1.5) }
  }

  return {
    // Sem o arquivo, com JSON inválido, com endereço inválido e com chave faltando: o caminho, o modelo e os botões
    'impressora-configurar': each(async () => {
      await printerLoad({ state: msg({ status: 'unconfigured', hasKey: false, template: TEMPLATE, phase: null, stateText: null, tool: { actual: null, target: null }, bed: { actual: null, target: null }, updatedAt: null }) })
      await openPrinter(); await snap('impressora-configurar')
      await clickText('Copiar modelo'); await sleep(200)
      await clickText('Abrir pasta'); await sleep(200)
      console.log('  printerWatch:', JSON.stringify((await sent('printerWatch')).map((m) => m.on)), '| printerAction:', JSON.stringify(await sent('printerAction')), '| maintenance:', JSON.stringify(await sent('maintenance')))
      for (const e of ['json', 'url', 'key']) {
        await host(msg({ status: 'unconfigured', configError: e, hasKey: e !== 'key', template: TEMPLATE, phase: null, tool: { actual: null, target: null }, bed: { actual: null, target: null }, updatedAt: null })); await sleep(250)
        await snap('impressora-configurar-' + e)
      }
    }),

    // Imprimindo com nome de arquivo longo e acentos, e pausada
    'impressora-imprimindo': each(async () => {
      await printerLoad({ state: msg({ ...PRINTING, name: 'Impressora do ateliê Ação' }) })
      await openPrinter(); await snap('impressora-imprimindo')
      await host(msg({ ...PRINTING, phase: 'paused', stateText: 'Paused', hotSince: iso(16 * 60_000) })); await sleep(250)
      await snap('impressora-pausada')
    }),

    // Aquecida e parada: faixa âmbar, "Esfriar tudo" pede confirmação; Cancelar não manda nada; Esfriar manda UM cool com confirm true
    'impressora-aquecida': each(async () => {
      await printerLoad({ state: msg({ ...HOT }) })
      await openPrinter(); await snap('impressora-aquecida')
      const first = await center('button[title^="Zerar"]'); if (first) { await click(...first); await sleep(250) }
      await snap('impressora-confirmar')
      await clickText('Cancelar'); await sleep(200)
      console.log('  depois de Cancelar, printerAction:', (await sent('printerAction')).length)
      const again = await center('button[title^="Zerar"]'); if (again) { await click(...again); await sleep(250) }
      await clickText('Esfriar'); await sleep(250)
      console.log('  depois de Esfriar, printerAction:', JSON.stringify(await sent('printerAction')))
      await host(msg({ ...HOT, action: { kind: 'cool', state: 'running', error: null, at: iso(500) } })); await sleep(250)
      await snap('impressora-esfriando')
      await host(msg({ action: { kind: 'cool', state: 'ok', error: null, at: iso(500) } })); await sleep(250)
      await snap('impressora-esfriou')
    }),

    // Imprimindo: o botão fica desligado. Erros: chave recusada, sem resposta (com a última leitura), desconectada, conectando
    'impressora-erros': each(async () => {
      await printerLoad({ state: msg({ status: 'auth', phase: null, tool: { actual: null, target: null }, bed: { actual: null, target: null }, updatedAt: null }) })
      await openPrinter(); await snap('impressora-erro-auth')
      await host(msg({ status: 'unreachable', netError: 'dns', ...HOT, updatedAt: iso(5 * 60_000) })); await sleep(250); await snap('impressora-erro-rede-ultima-leitura')
      await host(msg({ status: 'unreachable', netError: 'timeout', phase: null, tool: { actual: null, target: null }, bed: { actual: null, target: null }, updatedAt: null })); await sleep(250); await snap('impressora-erro-rede')
      await host(msg({ status: 'disconnected', phase: null, stateText: null, tool: { actual: null, target: null }, bed: { actual: null, target: null } })); await sleep(250); await snap('impressora-desconectada')
      await host(msg({ status: 'connecting', phase: null, tool: { actual: null, target: null }, bed: { actual: null, target: null }, updatedAt: null })); await sleep(250); await snap('impressora-conectando')
      await host(msg({ ...PRINTING })); await sleep(250)
      console.log('  Esfriar desligado imprimindo?', await evaluate(`!!document.querySelector('button[title^="Não dá para esfriar"][disabled]')`))
    }),

    // Aviso no Modo Notch: cartão de 500×54 com ele, e o "Ver" abre Note › Impressora; o × dispensa
    'impressora-aviso-notch': each(async () => {
      await printerLoad({ state: msg({ ...HOT }) })
      await host(msg({ ...HOT, notice: notice('hotIdle:cena-notch-' + dsf) })); await sleep(500)
      await snap('impressora-aviso-notch')
      await host(msg({ phase: 'operational', notice: notice('finished:cena-notch-' + dsf, { kind: 'finished', printTime: 8040, tool: null, bed: null, minutes: null }) })); await sleep(500)
      await snap('impressora-aviso-pronta')
      await clickText('Ver'); await sleep(500)
      console.log('  depois de Ver, tela da impressora aberta?', await evaluate(`!!document.querySelector('button[title="Consultar o OctoPrint agora"]')`))
    }),

    // Aviso no Modo Dock: trecho ao lado do Neko, clicar abre a impressora
    'impressora-aviso-dock': each(async () => {
      await printerLoad({ dock: true, state: msg({ ...HOT }) })
      await host(msg({ ...HOT, notice: notice('hotIdle:cena-dock-' + dsf) })); await sleep(600)
      await snapBottom('impressora-aviso-dock')
      const t = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => /aquecida e parada/.test(e.textContent) || /aquecida e parada/.test(e.title || '')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      console.log('  trecho do dock achado?', Boolean(t))
      if (t) { await click(...t); await sleep(600); console.log('  depois do clique, tela da impressora aberta?', await evaluate(`!!document.querySelector('button[title="Consultar o OctoPrint agora"]')`)) }
    }),

    // Modo Jogo: nenhum cartão; o aviso vai só para a central
    'impressora-aviso-jogo': each(async () => {
      await printerLoad({ state: msg({ ...HOT }), game: true })
      await host(msg({ ...HOT, notice: notice('hotIdle:cena-jogo-' + dsf) })); await sleep(600)
      console.log('  caixa em jogo:', JSON.stringify(await evaluate(`(() => { const r = document.querySelector('.notch').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })()`)))
      const stored = await evaluate(`localStorage.getItem('notch.notices') ?? ''`)
      console.log('  aviso na central?', /printer/.test(stored))
    }),

    // O botão com ponto na fileira da aba Note (9 botões): âmbar, azul, vermelho e sem configurar (ícone apagado)
    'impressora-botao': each(async () => {
      await printerLoad({ state: msg({ ...HOT }) })
      await hoverOpen(); await clickText('Controle'); await sleep(350)
      await snap('impressora-botao-ambar')
      for (const [name, state] of [['azul', msg({ ...PRINTING })], ['vermelho', msg({ status: 'auth', phase: null })], ['apagado', msg({ status: 'unconfigured', phase: null, hasKey: false, template: TEMPLATE })]]) {
        await host(state); await sleep(250); await snap('impressora-botao-' + name)
      }
    }),

    // Ajustes › Módulos com os 13
    'ajustes-modulos-13': each(async () => {
      await printerLoad({ state: msg() })
      await hoverOpen(); await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Módulos'); await sleep(350)
      await snap('ajustes-modulos-13')
      const rows = await evaluate(`document.querySelectorAll('[data-setting^="modules."]').length`)
      console.log('  linhas de módulo:', rows)
    }),

    // Linux: sem a capacidade printer não há botão e o módulo aparece como indisponível
    'impressora-linux': each(async () => {
      const caps = { avell: false, fps: false, claudeDesktop: false, taskbar: false, appBar: false, startup: false, background: false, winKey: false, micKey: false, tray: false, docker: false, wifiJoin: true, perMonitorDpi: false, bluetooth: true, dock: false, gameMode: false, gpu: false, printer: false }
      await printerLoad({ state: null, caps })
      await hoverOpen(); await clickText('Controle'); await sleep(350)
      console.log('  botão da impressora no Linux?', Boolean(await center('button[title^="Impressora 3D"]')))
      await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Módulos'); await sleep(350)
      await snap('impressora-linux-modulos')
      console.log('  linha do módulo:', JSON.stringify(await evaluate(`(document.querySelector('[data-setting="modules.printer"]')?.textContent ?? '').trim().slice(0, 120)`)))
    }),
  }
}
