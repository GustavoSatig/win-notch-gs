// Cenas do uso ao vivo: Ajustes › Claude › Uso da IA com a consulta sozinha (chave "Consultar o uso sozinho", botão "Atualizar agora", linha de estado e aviso
// de login perto de vencer). Em M e G, tema Padrão. A mensagem `usageRefreshState` é a do host (CONTRATOS.md §2.3); as horas são relativas a "agora".
// Confere que o bloco cabe: nada passa do fundo do painel nem dos lados, e o que não cabe no cartão rola por dentro dele (convenção de 14/12).
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS } = ctx
  const MIN = 60_000, H = 3_600_000, D = 86_400_000
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const SETTINGS_NOTCH = {
    ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, hideTaskbar: { notch: true, dock: false },
    dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true },
  }
  const KEY = '11e594f48195'

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = () => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })

  // Uma leitura de uso do Claude, como o host manda (um arquivo, uma conta)
  const reading = () => ({
    versao: 1, fonte: `claude-${KEY}`, nome: 'Claude', conta: KEY, plano: 'Max 5x', via: 'cache', atualizado: new Date(Date.now() - 2 * MIN).toISOString(),
    janelas: [
      { id: '5h', rotulo: '5 h', uso: 38, volta: new Date(Date.now() + 3 * H).toISOString() },
      { id: 'semana', rotulo: 'Semana', uso: 12, volta: new Date(Date.now() + 4 * D).toISOString() },
    ],
  })
  // Estado da consulta como o host manda (o que não for dito fica null)
  const refreshMsg = (over = {}) => ({
    type: 'usageRefreshState', available: true, auto: true, state: 'waiting', reason: null, error: null,
    lastOkAt: null, lastTryAt: null, nextAt: null, loginEndsAt: null, ...over,
  })

  // Abre Ajustes › Claude › Uso da IA. state = o que o host manda (null = host sem a mensagem, como o Linux ou um host velho)
  async function openUso(v, state, settings = SETTINGS_NOTCH) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(capsMsg()); await sleep(200)
    await host({ type: 'usage', sources: [reading()] }); await sleep(150)
    if (state) { await host(state); await sleep(150) }
    await click(v.w / 2, 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Claude', NAV); await sleep(300)
    await clickText('Uso da IA'); await sleep(400)
  }

  // O bloco como está na tela: chave, botão (rótulo e se está travado), linha de estado (texto e tom) e aviso de login
  const readBlock = () =>
    evaluate(`(() => {
      const t = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : null);
      const sw = document.querySelector('[data-setting="usage.autoRefresh"]');
      const btn = document.querySelector('[data-refresh="now"]');
      const st = document.querySelector('[data-refresh="status"]');
      const login = document.querySelector('[data-refresh="login"]');
      return { switchOn: sw ? sw.getAttribute('aria-checked') === 'true' : null, button: btn ? t(btn) : null, disabled: btn ? btn.disabled : null, title: btn ? btn.title : null,
        status: t(st), tone: st ? st.dataset.tone : null, login: t(login), hasBlock: !!sw };
    })()`)

  // Nada passa do fundo do painel nem dos lados fora de uma área que rola; o cartão da esquerda rola por dentro (e o bloco novo fica alcançável)
  const fitCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      const pane = n.querySelector('[data-settings-pane]') || n; const limit = nb.bottom - 14;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.tagName).trim().slice(0, 28);
      for (const e of pane.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-glow') || scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
      }
      const cards = [...pane.querySelectorAll('section.card')];
      const rolam = cards.filter((s) => s.scrollHeight > s.clientHeight + 1).length;
      return { out: [...new Set(out)].slice(0, 6), cartoesQueRolam: rolam, cartoes: cards.length };
    })()`)

  // Rola o cartão da esquerda até o fim e confere que o botão e a linha de estado ficam inteiros dentro do cartão
  const reachBlock = () =>
    evaluate(`(() => {
      const btn = document.querySelector('[data-refresh="now"]'); if (!btn) return { reach: false };
      const sec = btn.closest('section.card'); btn.scrollIntoView({ block: 'nearest' });
      const sb = sec.getBoundingClientRect(); const rs = [btn, document.querySelector('[data-refresh="status"]')].map((e) => e.getBoundingClientRect());
      return { reach: rs.every((r) => r.top >= sb.top - 0.5 && r.bottom <= sb.bottom + 0.5 && r.left >= sb.left - 0.5 && r.right <= sb.right + 0.5) };
    })()`)

  const report = async (name, v, expect) => {
    const b = await readBlock()
    console.log('  bloco:', JSON.stringify(b))
    for (const [what, cond] of Object.entries(expect(b))) console.log(`  ${what}:`, ok(cond))
    const fit = await fitCheck()
    console.log('  cortes:', fit.out.length ? 'CORTE ' + fit.out.join(' | ') : 'ok', '| cartões que rolam por dentro:', fit.cartoesQueRolam, 'de', fit.cartoes)
    if (b.hasBlock) {
      // sem o bloco (host sem a mensagem) não há botão nem estado para alcançar
      const reach = await reachBlock()
      console.log('  botão e estado inteiros dentro do cartão (depois de rolar até eles):', ok(reach.reach !== false))
    }
    await sleep(200)
    await shotFull(name, v)
  }
  const sizes = async (title, name, state, expect, settings) => {
    try {
      for (const size of ['M', 'G']) {
        const v = VIEWS[size]
        console.log(`== ${title} (${size})`)
        await openUso(v, state(), settings)
        await report(`uso-ao-vivo-${name}-${size.toLowerCase()}`, v, expect)
      }
    } finally { await resetView() }
  }
  const ago = (ms) => Date.now() - ms
  const inn = (ms) => Date.now() + ms

  return {
    // Tudo certo: consultou há 12 min, a próxima às HH:mm (a hora de verdade muda, só o formato vale)
    async 'uso-ao-vivo-ok'() {
      await sizes('consulta ok', 'ok', () => refreshMsg({ lastOkAt: ago(12 * MIN), lastTryAt: ago(12 * MIN), nextAt: inn(18 * MIN) }), (b) => ({
        'chave ligada e botão livre': b.switchOn === true && b.button === 'Atualizar agora' && b.disabled === false,
        'estado "Última consulta há 12 min · próxima às HH:mm" em verde': /^Última consulta há 12 min · próxima às \d\d:\d\d$/.test(b.status ?? '') && b.tone === 'good',
        'sem aviso de login': b.login === null,
      }))
    },

    // Antes da primeira consulta (3 min depois de abrir o notch)
    async 'uso-ao-vivo-primeira'() {
      await sizes('primeira consulta', 'primeira', () => refreshMsg({ reason: 'starting', nextAt: inn(3 * MIN) }), (b) => ({
        'estado "Primeira consulta às HH:mm"': /^Primeira consulta às \d\d:\d\d$/.test(b.status ?? '') && b.tone === 'idle',
        'botão livre': b.disabled === false,
      }))
    },

    // Consultando agora: botão "Consultando…" travado
    async 'uso-ao-vivo-consultando'() {
      await sizes('consultando', 'consultando', () => refreshMsg({ state: 'running', lastOkAt: ago(30 * MIN), lastTryAt: ago(1000) }), (b) => ({
        'botão "Consultando…" travado': b.button === 'Consultando…' && b.disabled === true,
        'estado "Consultando o Claude Code…"': b.status === 'Consultando o Claude Code…',
      }))
    },

    // Modo Jogo: pausada em amarelo, botão travado com a dica
    async 'uso-ao-vivo-pausa'() {
      await sizes('pausada no Modo Jogo', 'pausa', () => refreshMsg({ state: 'paused', reason: 'game', lastOkAt: ago(20 * MIN), lastTryAt: ago(20 * MIN) }), (b) => ({
        'estado "Pausada: Modo Jogo" em amarelo': b.status === 'Pausada: Modo Jogo' && b.tone === 'warn',
        'botão travado com a dica do Modo Jogo': b.disabled === true && /Modo Jogo/.test(b.title ?? ''),
      }))
    },

    // Login do Claude Code fora: erro em vermelho, o botão deixa tentar de novo
    async 'uso-ao-vivo-login'() {
      await sizes('erro de login', 'login', () => refreshMsg({ state: 'error', error: 'login', lastTryAt: ago(5 * MIN), nextAt: inn(6 * H) }), (b) => ({
        'estado em vermelho com a frase fixa': /não está logado/.test(b.status ?? '') && b.tone === 'bad',
        'botão livre (depois de logar, dá para tentar)': b.disabled === false,
      }))
    },

    // Login vence em 3 dias: aviso amarelo embaixo; o bloco continua cabendo
    async 'uso-ao-vivo-vence'() {
      await sizes('login vence em 3 dias', 'vence', () => refreshMsg({ lastOkAt: ago(8 * MIN), lastTryAt: ago(8 * MIN), nextAt: inn(22 * MIN), loginEndsAt: inn(3 * D - 2 * H) }), (b) => ({
        'aviso "Login do Claude Code vence em 3 dias (rode claude auth login)"': b.login === 'Login do Claude Code vence em 3 dias (rode claude auth login)',
        'estado normal em verde': b.tone === 'good',
      }))
    },

    // Consulta sozinha desligada no Ajustes: chave apagada e o estado não promete próxima; o botão continua
    async 'uso-ao-vivo-desligada'() {
      await sizes('consulta sozinha desligada', 'desligada', () => refreshMsg({ auto: false, state: 'idle', lastOkAt: ago(40 * MIN), lastTryAt: ago(40 * MIN) }), (b) => ({
        'chave desligada': b.switchOn === false,
        'estado "… · consulta sozinha desligada"': /Última consulta há 40 min · consulta sozinha desligada/.test(b.status ?? ''),
        'botão livre': b.disabled === false,
      }), { ...SETTINGS_NOTCH, usageAutoRefresh: false })
    },

    // Erros que não deixam tentar: gastou cota (spent) e assinatura ruim: botão travado
    async 'uso-ao-vivo-travado'() {
      await sizes('gastou cota', 'travado', () => refreshMsg({ state: 'error', error: 'spent', lastTryAt: ago(10 * MIN) }), (b) => ({
        'estado em vermelho: "chamou o modelo"': /chamou o modelo/.test(b.status ?? '') && b.tone === 'bad',
        'botão travado': b.disabled === true,
      }))
    },

    // Host sem a mensagem (Linux, host velho): o bloco novo some e fica o parágrafo de antes
    async 'uso-ao-vivo-sem-host'() {
      await sizes('host sem usageRefreshState', 'sem-host', () => null, (b) => ({
        'sem chave, sem botão, sem estado': b.hasBlock === false && b.button === null && b.status === null,
      }))
    },

    // Clique no botão e na chave: o notch manda `usageRefresh` e `notchConfigSave` com usageAutoRefresh
    async 'uso-ao-vivo-cliques'() {
      const v = VIEWS.M
      try {
        console.log('== cliques (M)')
        await openUso(v, refreshMsg({ lastOkAt: ago(12 * MIN), lastTryAt: ago(12 * MIN), nextAt: inn(18 * MIN) }))
        const at = (sel) => evaluate(`(() => { const e = document.querySelector('${sel}'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        const sent = (type) => evaluate(`window.__sent.filter((x) => x.type === '${type}')`)
        const [bx, by] = await at('[data-refresh="now"]')
        await click(bx, by); await sleep(300)
        const refreshes = await sent('usageRefresh')
        console.log('  botão manda { type: "usageRefresh" } uma vez:', ok(refreshes.length === 1 && Object.keys(refreshes[0]).join() === 'type'))
        const [sx, sy] = await at('[data-setting="usage.autoRefresh"]')
        await click(sx, sy); await sleep(400)
        const saved = (await sent('notchConfigSave')).pop()
        console.log('  chave manda notchConfigSave com usageAutoRefresh false:', ok(!!saved && saved.usageAutoRefresh === false), JSON.stringify(saved?.usageAutoRefresh))
        const b = await readBlock()
        console.log('  chave apagada na tela:', ok(b.switchOn === false))
        await shotFull('uso-ao-vivo-cliques-m', v)
        // o host responde com o estado novo (auto false): a linha de estado muda
        await host(refreshMsg({ auto: false, state: 'idle', lastOkAt: ago(12 * MIN), lastTryAt: ago(10 * 1000) })); await sleep(300)
        const after = await readBlock()
        console.log('  depois da resposta do host:', JSON.stringify(after.status), after.disabled === true ? '(botão travado 60 s pela última tentativa)' : '', ok(/consulta sozinha desligada/.test(after.status ?? '') && after.disabled === true))
      } finally { await resetView() }
    },
  }
}
