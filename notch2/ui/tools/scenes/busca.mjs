// Cenas do preview: Busca › Launcher no notch (aba Apps). Sem prefixo busca apps (e até 3 comandos depois); "=" faz conta; ">" lista os comandos do notch.
// O preview não tem host: cada cena confere o que a interface mostra e o que ela manda (nenhuma mensagem nova; o texto digitado nunca sai).
// Rodar: node tools/preview.mjs <saida> busca-apps,busca-apps-comandos,busca-conta,busca-comandos,busca-linux  (mais apps e apps-previa como regressão)
export default function scenes(ctx) {
  const { call, evaluate, host, clickText, shot, sleep, load, hoverOpen, pngIcon, CONTROLS } = ctx

  const SEARCH = 'input[placeholder^="Buscar app"]'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  // Mensagens de rotina da aba (ligar a leitura, pedir ícones, teclado): fora da conta de "o que o comando mandou"
  const QUIET = ['deviceWatch', 'keyboard', 'panel', 'shellAck', 'bounds', 'appsWatch', 'dockWatch', 'appIcons', 'icons', 'sysIcons']
  const caps = (map, platform = 'windows') => ({ type: 'capabilities', platform, shell: platform === 'linux' ? 'electron' : 'wpf-webview2', hostVersion: 'preview', caps: map })
  // O que o host Linux manda em `capabilities` (igual a notch2/linux/capabilities.js)
  const LINUX_CAPS = { avell: false, fps: false, claudeDesktop: false, taskbar: false, appBar: true, dockTop: false, dockThumbs: false, dockBadges: false, startup: false, background: false, winKey: false, micKey: false, tray: false, docker: false, work: false, printer: false, wifiJoin: true, perMonitorDpi: false, bluetooth: true, dock: true, gameMode: true, gpu: false, aiChat: true, fileSearch: false }

  const A = (id, name, icon) => ({ id, name, icon: 'app:' + id, _png: icon })
  const APPS = [A('calc', 'Calculator', 'calc'), A('claude', 'Claude', 'claude'), A('studio', 'Android Studio', 'studio'), A('vscode', 'Visual Studio Code', 'vscode'), A('explorer', 'File Explorer', 'explorer'), A('beam', 'BeamNG.drive', 'beamng'), A('cfg', 'Configurações', null), A('spot', 'Spotify', 'spot'), A('steam', 'Steam', null), A('vlc', 'VLC media player', null), A('mon', 'Monitor de Recursos', null), A('mov', 'Movies & TV', null)]
  const strip = ({ _png, ...a }) => a

  async function feedApps() {
    await host({ type: 'appList', apps: APPS.map(strip), pinned: [APPS[1], APPS[3], APPS[0]].map((a) => ({ ...strip(a), missing: false })) })
    await host({ type: 'windows', windows: [{ id: '1', title: 'notch.tsx - note-setup - Visual Studio Code', app: 'Visual Studio Code', icon: 'app:vscode' }] })
    for (const a of APPS) if (a._png) await host({ type: 'image', key: a.icon, data: pngIcon(a._png) })
    await sleep(200)
  }

  // Abre a aba Apps: pelo teclado (tecla Win: busca focada e dica de teclas) ou pelo clique
  async function openApps({ keyboard = false, platform = 'windows', capMap = null, controls = CONTROLS } = {}) {
    await load()
    if (platform === 'linux') await host(caps(LINUX_CAPS, 'linux'))
    else if (capMap) await host(caps(capMap))
    await host({ type: 'controls', ...controls })
    if (keyboard) {
      await host({ type: 'shellOpen', part: 'apps' })
      await sleep(700)
    } else {
      await hoverOpen()
      await clickText('Apps')
      await sleep(350)
    }
    await feedApps()
    await clearSent()
  }
  const focusSearch = async () => {
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.focus()`)
    await sleep(120)
  }
  const type = async (text) => {
    await focusSearch()
    await evaluate(`(() => { const i = document.querySelector(${JSON.stringify(SEARCH)}); i.select() })()`)
    await call('Input.insertText', { text })
    await sleep(350)
  }
  const press = async (key, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk })
    await sleep(250)
  }
  const ENTER = () => press('Enter', 13)
  const DOWN = () => press('ArrowDown', 40)
  const ESC = () => press('Escape', 27)

  // Títulos das partes e linhas da lista (▶ = a escolhida)
  const snap = () =>
    evaluate(`(() => {
      const box = document.querySelector('section.card .notch-scroll'); if (!box) return null;
      const sections = [...box.querySelectorAll('p')].filter((p) => /^(Apps|Conta|Comandos do notch)$/.test(p.textContent.trim())).map((p) => p.textContent.trim());
      const rows = [...box.querySelectorAll('div.rounded-xl:not([data-files-suggest])')].map((d) => ({ text: d.innerText.replace(/\\s+/g, ' ').trim(), active: d.className.includes('bg-white/[0.09]') }));
      const empty = [...box.querySelectorAll('p')].map((p) => p.textContent.trim()).filter((t) => /^Nenhum/.test(t));
      const suggest = box.querySelector('[data-files-suggest]');
      return { sections, rows, empty, suggest: suggest ? suggest.innerText.replace(/\\s+/g, ' ').trim() : null };
    })()`)
  const show = async (label) => {
    const s = await snap()
    if (!s) return console.log('  ' + label + ': sem lista (painel fechado?)')
    console.log('  ' + label + ': partes', JSON.stringify(s.sections), s.empty.length ? '| ' + s.empty[0] : '')
    for (const r of s.rows) console.log('     ' + (r.active ? '▶ ' : '  ') + r.text)
    return s
  }
  const panelOpen = () => evaluate(`Boolean(document.querySelector(${JSON.stringify(SEARCH)}))`)
  const tabNow = () => evaluate(`(() => { const on = [...document.querySelectorAll('nav button')].find((b) => b.getAttribute('aria-current') === 'true'); return on ? on.getAttribute('aria-label') : null })()`)
  // Nada do que foi digitado sai da interface: nenhuma mensagem ao host leva o texto da busca
  const leaks = async (needles) => {
    const all = JSON.stringify(await evaluate('window.__sent'))
    return needles.filter((n) => all.includes(n))
  }
  // Troca a área de transferência por espiões para ver o que a interface tenta copiar (caminho moderno e plano B)
  const spyClipboard = (mode) =>
    evaluate(`(() => {
      window.__copied = [];
      const mode = ${JSON.stringify(mode)};
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: mode === 'modern' ? { writeText: (t) => { window.__copied.push('writeText:' + t); return Promise.resolve() } } : { writeText: () => Promise.reject(new Error('negado')) } });
      document.execCommand = (c) => { if (c === 'copy') { window.__copied.push('execCommand:' + document.activeElement.value); return mode !== 'both-fail' } return false };
      return true;
    })()`)

  return {
    // Sem prefixo e sem comando que case: só apps, igual era (regressão visual); aberto pelo teclado, com a dica nova
    async 'busca-apps'() {
      await openApps({ keyboard: true })
      const placeholder = await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.placeholder`)
      const hint = await evaluate(`[...document.querySelectorAll('p')].map((p) => p.textContent).find((t) => t.startsWith('Enter abre'))`)
      console.log('  placeholder:', JSON.stringify(placeholder), ok(placeholder === 'Buscar app, = conta, > comando, / arquivo'))
      console.log('  dica de teclas:', JSON.stringify(hint), ok(/= conta · > comandos · \/ arquivos/.test(hint ?? '')))
      console.log('  busca focada pelo teclado?', await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(SEARCH)})`))
      await type('vs')
      const s = await show('"vs"')
      console.log('  só apps, sem título de parte:', ok(s.rows.length === 1 && s.sections.length === 0 && /Visual Studio Code/.test(s.rows[0].text)))
      console.log('  última linha oferece procurar nos arquivos:', JSON.stringify(s.suggest), ok(s.suggest === 'Procurar “vs” nos arquivos /'))
      await shot('busca-1-apps', 330)
      await type('zzz')
      const none = await show('"zzz"')
      console.log('  nada: mensagem de app:', ok(none.empty[0] === 'Nenhum app com esse nome.'))
      await shot('busca-2-apps-vazio', 200)
      // Esc limpa a busca (e não fecha); outro Esc fecha o painel
      await ESC()
      console.log('  Esc com texto limpa e mantém o painel:', ok((await panelOpen()) && (await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).value`)) === ''))
      await ESC()
      await sleep(800)
      console.log('  Esc sem texto fecha o painel:', ok(!(await panelOpen())))
    },

    // Sem prefixo, 2+ letras: os apps primeiro e até 3 comandos depois, em "Comandos do notch"; setas e Enter andam pela lista inteira
    async 'busca-apps-comandos'() {
      await openApps({ keyboard: true })
      await type('m')
      const one = await snap()
      console.log('  1 letra ("m"): nenhum comando sugerido:', ok(one.sections.length === 0))
      await type('mo')
      const s = await show('"mo"')
      console.log('  apps antes dos comandos, partes Apps + Comandos do notch:', ok(JSON.stringify(s.sections) === '["Apps","Comandos do notch"]'), '| até 3 comandos:', ok(s.rows.length - 2 <= 3 && s.rows.length > 2))
      await shot('busca-3-apps-comandos', 330)
      // setas passam dos apps para os comandos e voltam ao começo
      const total = s.rows.length
      for (let i = 0; i < total - 1; i++) await DOWN()
      const last = await snap()
      // a linha escolhida pelas setas fica à vista dentro da lista (a lista rola sozinha)
      const visible = await evaluate(`(() => { const box = document.querySelector('section.card .notch-scroll'); const row = [...box.querySelectorAll('div.rounded-xl')].find((d) => d.className.includes('bg-white/[0.09]')); const b = box.getBoundingClientRect(), r = row.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 })()`)
      console.log('  ↓ até o fim: a última linha está escolhida:', ok(last.rows[total - 1].active), '| e à vista na lista:', ok(visible), '| ↓ depois dos comandos vem a linha "Procurar nos arquivos":', ok((await (async () => { await DOWN(); return (await evaluate(`document.querySelector('[data-files-suggest]')?.className.includes('bg-white/[0.09]')`)) === true })())), '| ↓ mais uma volta ao topo:', ok((await (async () => { await DOWN(); return (await snap()).rows[0].active })())))
      await evaluate(`window.__sent.length = 0`)
      await DOWN() // 2ª linha
      await show('2ª linha escolhida')
      await shot('busca-4-seta-no-comando', 330)
      // Enter num comando executa e fecha; texto digitado nunca vai ao host
      await type('lmj')
      const initials = await snap()
      console.log('  iniciais "lmj" achou Ligar Modo Jogo:', ok(initials.rows.some((r) => /Ligar Modo Jogo/.test(r.text))))
      await clearSent()
      await ENTER()
      const g = await sent('gameMode')
      console.log('  Enter em "Ligar Modo Jogo" → gameMode:', JSON.stringify(g), ok(g.length === 1 && g[0].on === true), '| painel fechou:', ok(!(await panelOpen())))
      console.log('  texto da busca vazou para o host?', JSON.stringify(await leaks(['lmj', 'mo'])), '(esperado [])')
    },

    // "=": conta (resultado grande, Enter copia, erros e dica) e o texto malicioso
    async 'busca-conta'() {
      await openApps({ keyboard: true })
      await type('= 2,5*4')
      const s = await show('= 2,5*4')
      console.log('  parte "Conta" com 10:', ok(JSON.stringify(s.sections) === '["Conta"]' && /^10\b/.test(s.rows[0].text)), '| Enter copia à mostra:', ok(/Enter copia/.test(s.rows[0].text)))
      await shot('busca-5-conta', 200)
      // Enter copia (caminho moderno) e mostra "Copiado" por 1 s
      await spyClipboard('modern')
      await ENTER()
      console.log('  Enter copia:', JSON.stringify(await evaluate('window.__copied')), ok((await evaluate('window.__copied'))[0] === 'writeText:10'), '| aparece "Copiado":', ok(/Copiado/.test((await snap()).rows[0].text)), '| painel continua aberto:', ok(await panelOpen()))
      await shot('busca-6-conta-copiado', 200)
      await sleep(1250)
      console.log('  1 s depois o "Copiado" some:', ok(!/Copiado/.test((await snap()).rows[0].text)))
      // A área de transferência recusa: plano B (comando de copiar da página)
      await type('= 1234,5+0,25')
      await spyClipboard('exec')
      await ENTER()
      console.log('  plano B (execCommand):', JSON.stringify(await evaluate('window.__copied')), ok((await evaluate('window.__copied'))[0] === 'execCommand:1.234,75'), '| "Copiado":', ok(/Copiado/.test((await snap()).rows[0].text)))
      // Nada copia: "Não deu para copiar"
      await sleep(1250)
      await spyClipboard('both-fail')
      await ENTER()
      console.log('  nada copia:', ok(/Não deu para copiar/.test((await snap()).rows[0].text)))
      await shot('busca-7-conta-falhou', 200)
      // A copia de verdade do navegador (sem espiões; só informa o resultado)
      await load(); await host({ type: 'controls', ...CONTROLS }); await hoverOpen(); await clickText('Apps'); await sleep(300); await feedApps()
      await type('= 7*6')
      await ENTER()
      console.log('  sem espiões (Edge headless):', (await snap()).rows[0].text)
      await sleep(1200)

      // Incompleta, vazia, inválida, divisão por zero, texto malicioso
      for (const [text, expected] of [['=', 'ex.: = 12*3,5'], ['= 2+', 'ex.: = 12*3,5'], ['= 2 3', 'Não entendi essa conta'], ['= 1/0', 'Não dá para dividir por zero'], ['= constructor', 'Não entendi essa conta'], ['= alert(1)', 'Não entendi essa conta'], ['= 2^3^2', '512'], ['= 200*10%', '20'], ['= (1+2)*-3', '-9']]) {
        await type(text)
        const r = (await snap()).rows[0].text
        console.log('  "' + text + '" →', JSON.stringify(r), ok(r.startsWith(expected)))
        if (text === '= 2+') await shot('busca-8-conta-incompleta', 200)
        if (text === '= 1/0') await shot('busca-9-conta-zero', 200)
        if (text === '= alert(1)') await shot('busca-10-conta-invalida', 200)
      }
      // Enter na conta inválida não copia nada nem fecha
      await type('= 1/0')
      await spyClipboard('modern')
      await ENTER()
      console.log('  Enter em conta com erro: copiou?', JSON.stringify(await evaluate('window.__copied')), '(esperado []) | painel aberto:', ok(await panelOpen()))
      console.log('  texto da conta vazou para o host?', JSON.stringify(await leaks(['2,5*4', '1234', '1/0', 'constructor', 'alert'])), '(esperado [])')
    },

    // ">": todos os comandos, filtro, Enter executa com as ações que já existem
    async 'busca-comandos'() {
      await openApps({ keyboard: true })
      await type('>')
      const all = await show('">"')
      console.log('  lista inteira, parte única:', ok(JSON.stringify(all.sections) === '["Comandos do notch"]' && all.rows.length >= 15), '(' + all.rows.length + ' comandos)')
      console.log('  controles pedidos ao host com texto na busca (deviceWatch on):', JSON.stringify(await sent('deviceWatch')), ok((await sent('deviceWatch')).some((m) => m.on === true)))
      await shot('busca-11-comandos-todos', 400)
      // rolar até o fim da lista: nada cortado
      await evaluate(`document.querySelector('section.card .notch-scroll').scrollTop = 99999`); await sleep(200)
      await shot('busca-12-comandos-fim', 400)
      await type('> jogo')
      const jogo = await show('"> jogo"')
      console.log('  filtro "jogo":', ok(jogo.rows.length === 1 && /Ligar Modo Jogo/.test(jogo.rows[0].text)))
      await shot('busca-13-comandos-jogo', 200)
      await type('> zzzz')
      console.log('  nada:', ok((await snap()).empty[0] === 'Nenhum comando com esse nome.'))

      // Cada comando manda só o que o botão equivalente já mandava
      const run = async (text, check, label) => {
        // painel aberto de antes: Esc limpa a busca e Esc fecha (outro Win o fecharia pelo "alterna")
        while (await panelOpen()) { await ESC(); await sleep(700) }
        await clearSent()
        await host({ type: 'shellOpen', part: 'apps' }); await sleep(600)
        await type(text)
        await ENTER()
        const msgs = (await evaluate('window.__sent')).filter((m) => !QUIET.includes(m.type))
        console.log('  ' + (label ?? text) + ' →', JSON.stringify(msgs), ok(check(msgs)))
        return msgs
      }
      await run('> jogo', (m) => m.length === 1 && m[0].type === 'gameMode' && m[0].on === true, 'Ligar Modo Jogo')
      await host({ type: 'game', on: true }); await sleep(300)
      await run('> jogo', (m) => m.length === 1 && m[0].type === 'gameMode' && m[0].on === false, 'Desligar Modo Jogo (com o Modo Jogo ligado)')
      await host({ type: 'game', on: false }); await sleep(200)
      await run('> reiniciar', (m) => m.length === 1 && m[0].type === 'maintenance' && m[0].action === 'restart')
      await run('> turbo', (m) => m.length === 1 && m[0].type === 'avell' && m[0].mode === 'Turbo')
      await run('> avell office', (m) => m.length === 1 && m[0].type === 'avell' && m[0].mode === 'Office')
      await run('> bloquear', (m) => m.length === 1 && m[0].type === 'launch' && m[0].target === 'lock')
      await run('> gerenciador', (m) => m.length === 1 && m[0].type === 'launch' && m[0].target === 'taskmgr')
      await run('> recortar', (m) => m.length === 1 && m[0].type === 'launch' && m[0].target === 'snip')
      await run('> configuracoes do sistema', (m) => m.length === 1 && m[0].type === 'launch' && m[0].target === 'settings')
      await run('> silenciar o som', (m) => m.length === 1 && m[0].type === 'mute' && m[0].on === true)
      const dock = await run('> dock', (m) => m.length === 1 && m[0].type === 'notchConfigSave' && m[0].layout === 'dock', 'Virar dock')
      void dock
      // abrem outra parte do notch: o painel continua aberto na aba certa
      while (await panelOpen()) { await ESC(); await sleep(700) }
      await clearSent(); await host({ type: 'shellOpen', part: 'apps' }); await sleep(500)
      await type('> fila'); await ENTER(); await sleep(300)
      console.log('  > fila → aba:', JSON.stringify(await tabNow()), ok(/^Fila/.test((await tabNow()) ?? '')))
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(500)
      await type('> avisos'); await ENTER(); await sleep(300)
      console.log('  > avisos → central de Avisos aberta:', ok(await evaluate(`document.body.innerText.includes('Avisos')`)))
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(500)
      await type('> ajustes'); await ENTER(); await sleep(400)
      console.log('  > ajustes → Ajustes abertos (coluna de páginas):', ok(await evaluate(`document.body.innerText.includes('Módulos')`)))
      console.log('  texto da busca vazou para o host?', JSON.stringify(await leaks(['> jogo', 'jogo', 'reiniciar', 'turbo', 'bloquear', 'zzzz'])), '(esperado [])')
    },

    // Energia e mudo: dependem dos controles que o host manda; sem Avell o modo de energia aparece
    async 'busca-comandos-energia'() {
      const NOAVELL = { ...CONTROLS, avell: null, powerMode: 'balanced', muted: false }
      await openApps({ keyboard: true, capMap: { avell: false }, controls: NOAVELL })
      await type('> energia')
      const e = await show('"> energia"')
      console.log('  3 modos de energia:', ok(e.rows.length === 3))
      await shot('busca-14-energia', 200)
      await clearSent()
      await ENTER()
      const p = await sent('powerMode')
      console.log('  Enter em Energia: Eficiência → powerMode:', JSON.stringify(p), ok(p.length === 1 && p[0].mode === 'efficiency'))
      // sem a leitura do modo de energia (powerMode null) os comandos somem; sem Avell também não aparece nada de Avell
      await openApps({ keyboard: true, capMap: { avell: false }, controls: { ...NOAVELL, powerMode: null } })
      await type('> energia')
      console.log('  sem modo de energia no host: nenhum comando:', ok((await snap()).rows.length === 0))
      await type('> avell')
      console.log('  sem Avell: nenhum comando Avell:', ok((await snap()).rows.length === 0))
      // mudo: o rótulo muda depois que os controles dizem que está mudo
      await openApps({ keyboard: true, controls: { ...CONTROLS, muted: true } })
      await type('> som')
      console.log('  mudo ligado:', JSON.stringify((await snap()).rows.map((r) => r.text)), ok(/Reativar o som/.test((await snap()).rows[0]?.text ?? '')))
      await clearSent()
      await ENTER()
      console.log('  Enter → mute:', JSON.stringify(await sent('mute')), ok((await sent('mute'))[0]?.on === false))
    },

    // Linux: a mesma lista, filtrada pelas capacidades do host Linux (sem Avell nem barra do Windows)
    async 'busca-linux'() {
      await openApps({ keyboard: false, platform: 'linux', controls: { ...CONTROLS, avell: null, powerMode: null } })
      await type('>')
      const s = await show('Linux ">"')
      const texts = s.rows.map((r) => r.text).join(' | ')
      console.log('  sem Avell:', ok(!/Avell/.test(texts)), '| sem modo de energia:', ok(!/Energia/.test(texts)), '| com Modo Jogo, dock, bloquear, gerenciador, recortar, configurações:', ok(/Modo Jogo/.test(texts) && /Virar dock/.test(texts) && /Bloquear/.test(texts) && /Gerenciador/.test(texts) && /Recortar/.test(texts) && /Configurações do sistema/.test(texts)))
      await shot('busca-15-linux-comandos', 400)
      await type('mo')
      await show('Linux "mo"')
      await shot('busca-16-linux-apps-comandos', 330)
      await clearSent()
      await type('> bloquear')
      await ENTER()
      console.log('  Linux: bloquear → launch lock:', JSON.stringify(await sent('launch')), ok((await sent('launch'))[0]?.target === 'lock'))
    },
  }
}
