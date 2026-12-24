// Cenas do preview: telas gerais (notch fechado, abas, Ajustes, mídia, rede, agenda, apps, bateria). Cada cena monta o estado da interface com o host falso e tira os prints.
// Recebe os ajudantes de tools/preview.mjs (host, load, shot, clickText...) e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, VW, VH, call, evaluate, host, mouse, click, clickText, openAjustes, shot, shotBottom, sleep, iso, load, hoverOpen, clipCheck, dockCheck, dockLoad, dockShot,
    SETTINGS, SESSIONS, MEDIA, CONTROLS, SYSTEM, GAMECFG, QUEUE, DOCK_SETTINGS, DOCK_PLACEMENT, pngIcon, W, dApp, baseApps, manyApps } = ctx
  return {
  async fechado() { await load(); await shot('01-fechado', 80) },
  async agora() { await load(); await hoverOpen(); await shot('02-agora') },
  async fila() { await load(); await hoverOpen(); await clickText('Fila'); await shot('03-fila') },
  async filaVazia() { await load({ queue: [] }); await hoverOpen(); await clickText('Fila'); await shot('04-fila-vazia') },
  async note() {
    await load(); await hoverOpen(); await clickText('Controle'); await sleep(300); await shot('05-note')
    // Cartão Sistema: energia em cima, ferramentas com nome (Tarefas e Captura ficam na linha do Windows)
    const t = await evaluate(`[...document.querySelectorAll('[data-part="tools"] button')].map((b) => b.textContent.trim())`)
    console.log('  ferramentas com nome:', JSON.stringify(t), t.includes('Config.') && t.includes('Bloquear') && t.includes('2º plano') && t.includes('Tarefas') && t.includes('Captura') ? 'ok' : 'ERRADO')
  },
  async modoJogo() { await load(); await hoverOpen(); await clickText('Controle'); await clickText('Configurar o Modo Jogo'); await host({ type: 'gameConfig', ...GAMECFG }); await sleep(400); await shot('06-modo-jogo') },
  async ajustes() { await load(); await click(VW / 2, 15, 'right'); await sleep(500); await shot('07-menu', 120); await click(VW / 2, 15, 'right'); await sleep(500); await openAjustes(); await sleep(500); await shot('08-ajustes') },
  async ajustesDinamico() { await load({ settings: { ...SETTINGS, display: 'dynamic' } }); await openAjustes(); await sleep(500); await clickText('Aparência'); await sleep(300); await shot('09-ajustes-dinamico') },
  async menuMovido() { await load({ placement: { dx: 0, floating: true, up: false, dragging: false, moved: true } }); await click(VW / 2, 50, 'right'); await sleep(500); await shot('10-menu-movido', 140) },
  async permissao() {
    await load({ requests: [{ id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }] })
    await shot('11-permissao', 120)
  },
  async pergunta() {
    await load({ requests: [{ id: 'r2', sessao: 's1', projeto: 'note-setup', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: '', tipo: 'pergunta', criado: iso(1000), perguntas: [{ pergunta: 'Como você quer o layout da tela de Ajustes?', cabecalho: 'Layout', opcoes: [{ rotulo: 'Painel mais alto', descricao: 'Cabe tudo sem rolar' }, { rotulo: 'Mais compacto', descricao: 'Menos espaço entre os itens' }, { rotulo: 'Com rolagem' }] }] }] })
    await shot('12-pergunta', 240)
  },
  async terminou() {
    const working = SESSIONS.map((s) => (s.id === 's1' ? s : s))
    await load({ sessions: working })
    await host({ type: 'claude', sessions: [{ ...SESSIONS[0], estado: 'pronto', resumo: 'Revisei o layout de todas as telas e corrigi os cortes', fim: iso(0), atualizado: iso(0) }, SESSIONS[1]], requests: [], limit: null })
    await sleep(700); await shot('13-terminou-com-fila', 120)
  },
  async foco() { await load({ focus: { end: Date.now() + 25 * 60_000, minutes: 25 } }); await shot('14-foco-rodando', 80) },
  async focoAcabou() { await load({ focus: { end: Date.now() + 1500, minutes: 25 } }); await sleep(2000); await shot('15-foco-acabou', 120) },
  async resumo() { await load(); await host({ type: 'game', on: true }); await host({ type: 'gameSummary', app: 'Counter-Strike 2', seconds: 2710, avg: 287, low: 141, gpuMax: 74 }); await sleep(700); await shot('16-resumo', 120) },
  async jogoFps() { await load(); await host({ type: 'game', on: true }); await host({ type: 'fps', fps: 240 }); await sleep(600); await shot('17-jogo-fps', 80) },
  async pendurado() {
    const idle = [SESSIONS[1]]
    await load({ settings: { ...SETTINGS, display: 'dynamic' }, sessions: idle })
    await sleep(900)
    await shot('19-pendurado', 60)
    console.log('  bounds:', JSON.stringify(await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-2)`)))
    await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 235, g: 236, b: 240, a: 1 } })
    await sleep(200); await shot('20-pendurado-claro', 60)
    await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 40, g: 44, b: 52, a: 1 } })
    await mouse('mouseMoved', VW / 2, 8); await sleep(150); await shot('21-hover-rapido', 60)
    await sleep(800); await shot('22-hover-abriu', 400)
  },
  async diffLongo() {
    const lines = (n, s) => Array.from({ length: n }, (_, i) => `${s} linha ${i + 1} de um diff bem comprido pra ver o corte no fim do card`)
    const s = { ...SESSIONS[0], prompt: ' usuario@maquina  ~  powershell -ExecutionPolicy Bypass', atividade: { tipo: 'editar', texto: 'Editando index.css', arquivo: 'index.css', diff: { removido: lines(5, '-'), adicionado: lines(6, '+') } } }
    await load({ sessions: [s] }); await hoverOpen(); await shot('23-diff-longo')
  },
  async limitePendurado() {
    await load({ settings: { ...SETTINGS, display: 'dynamic' }, sessions: [SESSIONS[1]] })
    await host({ type: 'claude', sessions: [SESSIONS[1]], requests: [], limit: { desde: iso(60000), volta: new Date(Date.now() + 2 * 3600e3).toISOString() } })
    await sleep(900); await shot('24-limite-pendurado', 60)
  },
  async ajustesP() { await load(); await openAjustes(); await sleep(500); await shot('25-ajustes') },
  async som() {
    await load(); await hoverOpen(); await clickText('Controle'); await sleep(300); await clickText('Som: saída, microfone e apps'); await sleep(200)
    await host({
      type: 'audio',
      outputs: [
        { id: 'a', name: 'Alto-falantes (Realtek(R) Audio)', default: false },
        { id: 'b', name: 'Monitor (HDMI Audio)', default: false },
        { id: 'c', name: 'Alto-falantes (Headset USB)', default: true },
      ],
      inputs: [
        { id: 'd', name: 'Microfone (Headset USB)', default: true },
        { id: 'e', name: 'Microfone (Realtek(R) Audio)', default: false },
      ],
      mic: { volume: 83, muted: false },
      apps: [
        { pid: 1, name: 'Spotify', volume: 70, muted: false, system: false, icon: null },
        { pid: 2, name: 'Discord', volume: 100, muted: true, system: false, icon: null },
        { pid: 3, name: 'Counter-Strike 2 com um nome comprido demais', volume: 45, muted: false, system: false, icon: null },
        { pid: 0, name: 'Sons do sistema', volume: 100, muted: false, system: true, icon: null },
      ],
    })
    await sleep(400); await shot('26-som')
    await clickText('Ligado'); await sleep(300); await shot('27-som-mic-mudo')
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /audio|mic/i.test(m.type))))
  },
  async perguntaLonga() {
    await load({ requests: [{ id: 'r3', sessao: 's1', projeto: 'note-setup', conversa: 'Notch 2.0 e referências visuais', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: '', tipo: 'pergunta', criado: iso(1000), perguntas: [{ pergunta: 'F1 (Som) is ready and the notch has already been restarted with it. Test it: Note → the slider button next to Volume. Try switching to the monitor/Realtek and back to the headset, muting the mic and changing an app\'s volume (e.g. Spotify). Did it work, and should I commit and go on to F2 (Rede)?', cabecalho: 'F1 Som', opcoes: [{ rotulo: 'Funcionou, commita e segue', descricao: "Commit 'Adiciona tela de som no notch' (no prefix, notch-config.json left out), push, and I start F2" }, { rotulo: 'Commita sem push e segue', descricao: 'Local commit only; I push at the end of phase F' }, { rotulo: 'Deu problema', descricao: "Tell me what broke (in Other) and I'll fix it before committing" }] }] }] })
    await sleep(900); await shot('28-pergunta-longa', 300)
  },
  async somTeste() {
    await scenes.som()
    await clickText('Testar som e microfone'); await sleep(300)
    await host({ type: 'micTest', on: true, level: 62, recording: false, playing: false, error: null })
    await clickText('Tocar som'); await sleep(150); await shot('29-som-teste')
    await host({ type: 'controls', brightness: 70, volume: 40, muted: true, wifi: { available: true, on: false, name: null }, bluetooth: { available: true, on: false }, gameMode: { on: false, busy: false }, avell: { mode: 'Balance', busy: false } })
    await host({ type: 'audio', outputs: [{ id: 'c', name: 'Alto-falantes (Headset USB)', default: true }], inputs: [{ id: 'd', name: 'Microfone (Headset USB)', default: true }], mic: { volume: 83, muted: true }, apps: [] })
    await host({ type: 'micTest', on: true, level: 0, recording: true, playing: false, error: null })
    await sleep(400); await shot('30-som-teste-mudo')
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /Test|micRecord|sound/i.test(m.type))))
  },
  async rede() {
    await load(); await hoverOpen(); await clickText('Controle'); await sleep(300); await clickText('Rede: cabo, Wi-Fi, ping e Tailscale'); await sleep(200)
    const base = { cable: { connected: true, ip: '192.168.1.93', speed: 100, name: 'Controlador Ethernet' }, tailscale: { installed: true, connected: false, ip: null }, ping: { internet: 3, router: 2 }, saved: ['Rede A', 'Casa 5G', 'Casa 2.4G', 'Celular', 'Vizinho_5G', 'Escritorio 5G', 'Cafe'] }
    await host({ type: 'network', ...base, wifi: { available: true, on: false, connected: false, ssid: null, signal: null, band: null, ip: null, speed: null }, nearby: [] })
    await sleep(400); await shot('31-rede-cabo')
    await host({ type: 'network', ...base, cable: { connected: false, ip: null, speed: null, name: 'Controlador Ethernet' }, tailscale: { installed: true, connected: true, ip: '100.101.7.12' }, ping: { internet: 48, router: 4 },
      wifi: { available: true, on: true, connected: true, ssid: 'Casa 5G', signal: 86, band: '5 GHz', ip: '192.168.1.94', speed: 866 },
      nearby: [{ ssid: 'Casa 5G', signal: 86, saved: true }, { ssid: 'Casa 2.4G', signal: 80, saved: true }, { ssid: 'Vizinho_Wifi', signal: 52, saved: false }, { ssid: 'Vizinho_5G', signal: 30, saved: true }, { ssid: 'NET_2G_FAMILIA', signal: 18, saved: false }] })
    await sleep(300); await clickText('Casa 2.4G'); await sleep(300); await shot('32-rede-wifi')
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /net|wifi/i.test(m.type))))
  },
  async agenda() {
    const p = (n) => String(n).padStart(2, '0')
    const t = new Date(); const ymd = (d) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
    const day = (n) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + n)
    const h = (t.getHours() + 1) % 24
    const ev = (uid, sum, start, end, extra = []) => ['BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:' + sum, 'DTSTART;TZID=America/Sao_Paulo:' + start, 'DTEND;TZID=America/Sao_Paulo:' + end, ...extra, 'END:VEVENT']
    const ics = ['BEGIN:VCALENDAR',
      ...ev('a', 'Daily do time', ymd(day(-20)) + 'T093000', ymd(day(-20)) + 'T094500', ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR']),
      ...ev('b', 'Reunião com cliente\\, proposta Exemplo', ymd(t) + 'T' + p(h) + '0000', ymd(t) + 'T' + p(h) + '4500', ['LOCATION:Google Meet']),
      ...ev('c', 'Academia', ymd(t) + 'T190000', ymd(t) + 'T200000'),
      'BEGIN:VEVENT', 'UID:d', 'SUMMARY:Aniversário da mãe', 'DTSTART;VALUE=DATE:' + ymd(day(3)), 'DTEND;VALUE=DATE:' + ymd(day(4)), 'END:VEVENT',
      ...ev('e', 'Dentista', ymd(day(6)) + 'T140000', ymd(day(6)) + 'T150000'),
      'END:VCALENDAR'].join(String.fromCharCode(13, 10))
    await load(); await hoverOpen()
    await host({ type: 'agenda', configured: false, ics: null, fetchedAt: null, loading: false, error: null })
    await clickText('Abrir a agenda'); await sleep(400); await shot('33-agenda-sem-link')
    await host({ type: 'agenda', configured: false, ics: null, fetchedAt: null, loading: false, error: 'invalid' })
    await sleep(200); await shot('34-agenda-link-invalido')
    await host({ type: 'agenda', configured: true, ics, fetchedAt: new Date(Date.now() - 4 * 60_000).toISOString(), loading: false, error: null })
    await sleep(300); await shot('35-agenda')
    await clickText(String(day(3).getDate())); await sleep(200); await shot('36-agenda-outro-dia')
    await clickText('Agenda'); await sleep(300); await shot('37-agora-proximo-evento')
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /agenda/i.test(m.type))))
  },
  async apps() {
    const png = pngIcon
    const A = (id, name, icon) => ({ id, name, icon: 'app:' + id, _png: icon })
    const list = [A('calc', 'Calculator', 'calc'), A('claude', 'Claude', 'claude'), A('studio', 'Android Studio', 'studio'), A('vscode', 'Visual Studio Code', 'vscode'), A('explorer', 'File Explorer', 'explorer'), A('beam', 'BeamNG.drive', 'beamng'), A('cfg', 'Configurações', null), A('spot', 'Spotify', null), A('steam', 'Steam', null), A('vlc', 'VLC media player', null)]
    await load(); await hoverOpen(); await clickText('Apps'); await sleep(300)
    await shot('38-apps-vazio')
    await host({ type: 'appList', apps: list.map(({ _png, ...a }) => a), pinned: [list[1], list[3], list[0], list[4], list[2]].map(({ _png, ...a }) => ({ ...a, missing: false })).concat([{ id: 'old', name: 'App antigo', icon: 'app:old', missing: true }]) })
    await host({ type: 'windows', windows: [
      { id: '1', title: 'Notch 2.0 e referências visuais - note-setup - Visual Studio Code', app: 'Visual Studio Code', icon: 'app:vscode' },
      { id: '2', title: 'Google Agenda - Configurações da agenda - Navegador', app: 'Navegador', icon: null },
      { id: '3', title: 'Local Disk (C:) - File Explorer', app: 'Windows Explorer', icon: 'app:explorer' },
      { id: '4', title: 'Calculator', app: 'Calculator', icon: 'app:calc' },
      { id: '5', title: 'Android Studio', app: 'Android Studio', icon: 'app:studio' } ] })
    for (const a of list) if (a._png) await host({ type: 'image', key: a.icon, data: png(a._png) })
    await sleep(400); await shot('39-apps')
    await clickText('', 'input[placeholder^="Buscar app"]'); await sleep(200)
    await call('Input.insertText', { text: 'vs' }); await sleep(300); await shot('40-apps-busca')
    await call('Input.insertText', { text: 'zzz' }); await sleep(300); await shot('41-apps-busca-vazia')
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /app|window|keyboard/i.test(m.type))))
  },
  async bateria() {
    const devs = [
      { id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 25, charging: false, hasBattery: true },
      { id: 'dev:headset', name: 'Headset USB', kind: 'headset', level: 78, charging: true, hasBattery: true },
      { id: 'dev:controller', name: 'Controle sem fio', kind: 'controller', level: 32, charging: false, hasBattery: true },
    ]
    await load(); await host({ type: 'battery', devices: devs }); await hoverOpen(); await clickText('Controle'); await sleep(400); await shot('42-note-bateria')
    // Acessórios nas células livres da grade de números do cartão Sistema (um por célula, 21 px); 3 acessórios no Avell passam dos 226 px e o cartão rola
    const acc = await evaluate(`[...document.querySelectorAll('[data-part="accessory"]')].map((e) => e.textContent.trim())`)
    const card = await evaluate(`(() => { const s = document.querySelector('[data-part="stats"]').closest('section'); return { rola: s.scrollHeight > s.clientHeight + 1, auto: getComputedStyle(s).overflowY } })()`)
    console.log('  acessórios (células):', JSON.stringify(acc), acc.length === 3 && acc.every((t) => /%/.test(t)) ? 'ok' : 'ERRADO', '| cartão Sistema rola por dentro com 3:', JSON.stringify(card), card.rola ? (card.auto === 'auto' ? 'ok (rola)' : 'ERRADO (corta)') : 'ok (cabe)')
    await host({ type: 'battery', devices: devs.map((d) => (d.kind === 'controller' ? { ...d, level: 12 } : d)) })
    await sleep(300); await shot('43-note-controle-baixo')
    await load(); await host({ type: 'battery', devices: devs.map((d) => (d.kind === 'mouse' ? { ...d, level: 9 } : d)) }); await sleep(700); await shot('44-aviso-bateria', 120)
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /battery|sound/i.test(m.type))))
  },
  async semAvell() {
    await load(); await hoverOpen(); await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...CONTROLS, avell: null, powerMode: 'balanced' })
    await host({ type: 'system', ...SYSTEM, gpu: null, hasGpu: false })
    await sleep(300); await shot('g1-note-sem-avell')
    // Sem Avell e sem GPU: energia do Windows no topo do cartão Sistema, sem o botão Avell e sem GPU/VRAM
    const sa = await evaluate(`(() => { const p = document.querySelector('[data-part="power"]'); const t = [...document.querySelectorAll('[data-part="tools"] button')].map((b) => b.textContent.trim()); const st = [...document.querySelectorAll('[data-part="stats"] > div')].map((e) => e.textContent.trim()); return { power: p ? p.textContent.trim() : null, avellBtn: t.includes('Avell'), stats: st } })()`)
    console.log('  sem Avell:', JSON.stringify(sa), sa.power && sa.power.startsWith('Energia') && !sa.avellBtn && !sa.stats.some((x) => /GPU|VRAM/.test(x)) ? 'ok' : 'ERRADO')
    await clickText('Turbo'); await sleep(300); await shot('g2-turbo')
    console.log('sent', JSON.stringify(await evaluate('window.__sent && window.__sent.filter(m => m.type === "powerMode")')))
    await clickText('Configurar o Modo Jogo'); await host({ type: 'gameConfig', ...GAMECFG, hasAvell: false }); await sleep(400); await shot('g3-modo-jogo')
  },
  async ajustesAA() {
    const clip = async () => {
      const r = await evaluate(`(() => {
        const n = document.querySelector('.notch'); if (!n) return ['sem notch'];
        const nb = n.getBoundingClientRect(); const out = [];
        for (const e of n.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (e.className.toString().includes('notch-') && !e.className.toString().includes('notch-scroll')) continue;
          const cs = getComputedStyle(e);
          if (cs.opacity === '0') continue;
          if (r.right > nb.right - 14 || r.left < nb.left + 14) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' ' + Math.round(r.left - nb.left) + '..' + Math.round(r.right - nb.left));
          if (cs.overflow !== 'visible' && !e.className.toString().includes('notch-scroll') && (e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2) && e.tagName !== 'BUTTON' && !cs.textOverflow.includes('ellipsis')) out.push('conteúdo cortado em <' + e.tagName + '> ' + (e.className.toString().slice(0, 40)) + ' (' + e.scrollWidth + 'x' + e.scrollHeight + ' em ' + e.clientWidth + 'x' + e.clientHeight + ')');
        }
        return [...new Set(out)].slice(0, 12);
      })()`)
      console.log('   cortes:', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
    }
    await load(); await hoverOpen(); await clickText('Ajustes (salvos na hora)'); await sleep(300)
    const pages = [['Geral', 'a1-geral'], ['Aparência', 'a2-modo'], ['Claude', 'a4-claude'], ['Neko', 'a5-neko'], ['Sobre', 'a8-sobre']]
    for (const [label, name] of pages) {
      await clickText(label); await sleep(250); await shot(name, 330); await clip()
      // Uso da IA é a aba de Claude
      if (label === 'Claude') { await clickText('Uso da IA'); await sleep(250); await shot('a6-uso', 330); await clip() }
      // Módulos é a aba de Geral
      if (label === 'Geral') { await clickText('Módulos'); await sleep(250); await shot('a7-modulos', 330); await clip() }
      // O que aparece (a antiga Faixa) é a aba de Aparência
      if (label === 'Aparência') { await clickText('O que aparece', '[data-settings-tab]'); await sleep(250); await shot('a3-faixa', 330); await clip() }
    }
  },
  async cabecalho() { await load(); await hoverOpen(); await shot('b1-cabecalho', 90); await clickText('Ajustes (salvos na hora)'); await sleep(300); await shot('b2-cabecalho-ajustes', 90) },
  async menuAA() {
    await load(); await click(VW / 2, 15, 'right'); await sleep(500); await shot('c1-menu', 100)
    console.log('  menu: conteúdo', await evaluate(`(() => { const c = document.querySelector('.notch .absolute.inset-0 .flex.h-full'); const k = [...c.children]; return Math.round(k.reduce((a, e) => a + e.getBoundingClientRect().width, 0) + (k.length - 1) * 6) + ' de ' + Math.round(c.clientWidth - 24) })()`))
    await load({ placement: { dx: 0, floating: true, up: false, dragging: false, moved: true } }); await click(VW / 2, 50, 'right'); await sleep(500); await shot('c2-menu-movido', 140)
    console.log('  menu movido: conteúdo', await evaluate(`(() => { const c = document.querySelector('.notch .absolute.inset-0 .flex.h-full'); const k = [...c.children]; return Math.round(k.reduce((a, e) => a + e.getBoundingClientRect().width, 0) + (k.length - 1) * 6) + ' de ' + Math.round(c.clientWidth - 24) })()`))
  },
  async abrirClique() {
    await load({ settings: { ...SETTINGS, openPanel: 'click' } })
    await mouse('mouseMoved', VW / 2, 12); await sleep(250); await mouse('mouseMoved', VW / 2, 20); await sleep(700)
    console.log('  passar o mouse abriu?', await evaluate(`!!document.querySelector('.notch[data-open="true"]')`))
    await click(VW / 2 - 40, 17); await sleep(700)
    console.log('  clicar abriu?', await evaluate(`!!document.querySelector('.notch[data-open="true"]')`))
    await shot('e1-aberto-por-clique', 330)
    await load({ settings: { ...SETTINGS, openPanel: 'hover' } })
    await hoverOpen()
    console.log('  hover (padrão) abriu?', await evaluate(`!!document.querySelector('.notch[data-open="true"]')`))
  },
  async configNova() {
    await load({ settings: { ...SETTINGS, openPanel: 'click', dock: { apps: true, where: 'always' }, modules: { docker: false } } }); await click(VW / 2 - 40, 17); await sleep(700); await clickText('Ajustes (salvos na hora)'); await sleep(300)
    const sent0 = await evaluate('window.__sent.length')
    await clickText('Passar'); await sleep(300)
    console.log('  salvo:', JSON.stringify((await evaluate('window.__sent')).filter((m) => m.type === 'notchConfigSave').slice(-1).map((m) => ({ openPanel: m.openPanel, dock: m.dock, modules: m.modules })))), sent0
  },
  // ---------- Fase AF: dock ----------
  async fechadoTopo() { await load(); await shot('f14-fechado-topo', 80) },
  async agoraVazio() {
    await load({ sessions: [] })
    await host({ type: 'image', key: 'media:spotify', data: pngIcon('claude') })
    await host({ type: 'media', sessions: [] })
    await hoverOpen(); await shot('ah-agora-vazio')
    await clickText('Já está aberto?'); await sleep(500); await shot('ah-agora-vazio-clique')
  },
  async focoTeclado() {
    await load(); await hoverOpen(); await clickText('Controle'); await sleep(300)
    await evaluate(`document.activeElement && document.activeElement.blur()`)
    for (let i = 0; i < 9; i++) { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await sleep(120); if (i === 4 || i === 6 || i === 8) await shot('ah-foco-' + i) }
  },
  async midiaVazia() {
    await load()
    await host({ type: 'image', key: 'media:spotify', data: pngIcon('claude') })
    await host({ type: 'media', sessions: [{ ...MEDIA[0], icon: 'media:spotify' }] })
    await hoverOpen(); await sleep(300)
    await host({ type: 'media', sessions: [] }); await sleep(500); await shot('ah-midia-vazia')
  },
  async ilha() { await load({ placement: { dx: -200, floating: true, up: false, dragging: false, moved: true } }); await shot('18-ilha', 120) },
  }
}
