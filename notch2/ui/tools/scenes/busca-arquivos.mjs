// Cenas do preview: Busca › Arquivos no notch (aba Apps). O prefixo "/" procura arquivos e pastas no índice do Windows; sem prefixo, a última linha oferece "Procurar nos arquivos".
// O preview não tem host: cada cena responde `fileSearch` com um `fileResults` inventado (o seq vem da pergunta) e confere o que a interface mostra e manda.
// Rodar: node tools/preview.mjs <saida> busca-arquivos,busca-arquivos-estados,busca-arquivos-sugestao,busca-arquivos-programas,busca-arquivos-linux,busca-arquivos-privacidade
// Nenhum arquivo é aberto de verdade e nenhum nome é real.
export default function scenes(ctx) {
  const { call, evaluate, host, clickText, shot, sleep, load, hoverOpen, pngIcon, CONTROLS } = ctx

  const SEARCH = 'input[placeholder^="Buscar app"]'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const caps = (map, platform = 'windows') => ({ type: 'capabilities', platform, shell: platform === 'linux' ? 'electron' : 'wpf-webview2', hostVersion: 'preview', caps: map })
  // O que o host Linux manda em `capabilities` (igual a notch2/linux/capabilities.js)
  const LINUX_CAPS = { avell: false, fps: false, claudeDesktop: false, taskbar: false, appBar: true, dockTop: false, dockThumbs: false, dockBadges: false, startup: false, background: false, winKey: false, micKey: false, tray: false, docker: false, work: false, printer: false, wifiJoin: true, perMonitorDpi: false, bluetooth: true, dock: true, gameMode: true, gpu: false, aiChat: true, fileSearch: false }

  const A = (id, name, icon) => ({ id, name, icon: 'app:' + id, _png: icon })
  const APPS = [A('calc', 'Calculator', 'calc'), A('claude', 'Claude', 'claude'), A('vscode', 'Visual Studio Code', 'vscode'), A('explorer', 'File Explorer', 'explorer'), A('cfg', 'Configurações', null)]
  const strip = ({ _png, ...a }) => a

  const MIN = 60 * 1000
  const HOUR = 60 * MIN
  const DAY = 24 * HOUR
  // Há quanto tempo foi o meio-dia de N dias atrás (a data relativa conta dias de calendário: "ontem" e "há 5 dias" não dependem da hora em que a cena roda)
  const noon = (days) => () => {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    d.setDate(d.getDate() - days)
    return Date.now() - d.getTime()
  }
  // Arquivos inventados: [nome, pasta (com ~), tipo, há quanto tempo mudou (ms, ou função que devolve ms; null = sem data)]
  const item = (name, folder, kind, ago) => ({ name, folder, kind, ago })
  const DOCS = [
    item('relatorio-final.pdf', '~\\Downloads', 'document', 12 * MIN),
    item('Relatório mensal.docx', '~\\Documentos\\Trabalho', 'document', 2 * HOUR),
    item('relatorio-vendas.xlsx', '~\\Documentos', 'document', noon(1)),
    item('Relatórios', '~\\Documentos', 'folder', noon(5)),
    item('relat-reuniao.mp4', '~\\Vídeos', 'video', 9 * DAY),
    item('relat-podcast.mp3', '~\\Músicas', 'music', 20 * DAY),
    item('relatorio-capa.png', '~\\Imagens', 'picture', 200 * DAY),
    item('relat.zip', '~\\Downloads', 'archive', 400 * DAY),
    item('relat-antigo.txt', '~\\Documentos\\Arquivo morto com um nome de pasta bem comprido para testar o corte do texto', 'document', null),
    item('relatorio-gerar-muito-comprido-para-testar-o-corte-do-nome-do-arquivo-na-linha.docx', '~\\Documentos', 'document', 3 * DAY),
  ]
  const PROGRAMS = [
    item('relatorio.ps1', '~\\scripts', 'code', 3 * DAY),
    item('instalar-relat.exe', '~\\Downloads', 'other', 1 * DAY),
    item('relat.lnk', '~\\Desktop', 'other', 40 * DAY),
    item('limpar-relat.bat', '~\\scripts', 'code', 6 * HOUR),
    item('Relatório mensal.docx', '~\\Documentos\\Trabalho', 'document', 2 * HOUR),
  ]

  async function feedApps() {
    await host({ type: 'appList', apps: APPS.map(strip), pinned: [APPS[1], APPS[2], APPS[0]].map((a) => ({ ...strip(a), missing: false })) })
    await host({ type: 'windows', windows: [{ id: '1', title: 'notch.tsx - note-setup - Visual Studio Code', app: 'Visual Studio Code', icon: 'app:vscode' }] })
    for (const a of APPS) if (a._png) await host({ type: 'image', key: a.icon, data: pngIcon(a._png) })
    await sleep(200)
  }

  // Abre a aba Apps pelo teclado (tecla Win: busca focada) ou pelo clique
  async function openApps({ keyboard = true, platform = 'windows', capMap = null } = {}) {
    await load()
    if (platform === 'linux') await host(caps(LINUX_CAPS, 'linux'))
    else if (capMap) await host(caps(capMap))
    await host({ type: 'controls', ...CONTROLS })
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
  // Digita no campo (troca o que havia) e espera a pergunta ao host (200 ms depois da última tecla) sair
  const type = async (text, wait = 450) => {
    await focusSearch()
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).select()`)
    await call('Input.insertText', { text })
    await sleep(wait)
  }
  const press = async (key, vk, modifiers = 0) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: vk, modifiers })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk, modifiers })
    await sleep(250)
  }
  const ENTER = () => press('Enter', 13)
  const CTRL_ENTER = () => press('Enter', 13, 2)
  const DOWN = () => press('ArrowDown', 40)
  const ESC = () => press('Escape', 27)

  // A última pergunta de verdade (texto não vazio) e o que o host receberia: o texto sem a "/"
  const asks = async () => (await sent('fileSearch')).filter((m) => m.text !== '')
  const lastAsk = async () => (await asks()).slice(-1)[0]
  // O host falso responde à última pergunta (ou a um seq dado). `items` ganham os ids no formato do host: f<seq>-<n>
  const reply = async (state, items = [], seq) => {
    const ask = seq === undefined ? await lastAsk() : { seq }
    if (!ask) return null
    const now = Date.now()
    await host({ type: 'fileResults', seq: ask.seq, state, items: items.slice(0, 12).map((it, n) => ({ id: `f${ask.seq}-${n}`, name: it.name, folder: it.folder, kind: it.kind, modified: it.ago === null ? null : now - (typeof it.ago === 'function' ? it.ago() : it.ago) })) })
    await sleep(300)
    return ask
  }

  // Partes da lista e linhas (▶ = a escolhida); a linha da sugestão sai à parte
  const snap = () =>
    evaluate(`(() => {
      const box = document.querySelector('section.card .notch-scroll'); if (!box) return null;
      const sections = [...box.querySelectorAll('p')].filter((p) => /^(Apps|Conta|Comandos do notch|Arquivos)$/.test(p.textContent.trim())).map((p) => p.textContent.trim());
      const rows = [...box.querySelectorAll('div.rounded-xl:not([data-files-suggest])')].map((d) => ({ text: d.innerText.replace(/\\s+/g, ' ').trim(), active: d.className.includes('bg-white/[0.09]'), dim: d.className.includes('opacity-45'), title: d.querySelector('button')?.title ?? '' }));
      const status = [...box.querySelectorAll('p[aria-live]')].map((p) => p.textContent.trim());
      const empty = [...box.querySelectorAll('p')].map((p) => p.textContent.trim()).filter((t) => /^Nenhum/.test(t));
      const suggest = box.querySelector('[data-files-suggest]');
      return { sections, rows, status, empty, suggest: suggest ? suggest.innerText.replace(/\\s+/g, ' ').trim() : null, suggestActive: suggest ? suggest.className.includes('bg-white/[0.09]') : false };
    })()`)
  const show = async (label) => {
    const s = await snap()
    if (!s) return console.log('  ' + label + ': sem lista (painel fechado?)')
    console.log('  ' + label + ': partes', JSON.stringify(s.sections), s.status.length ? '| ' + s.status[0] : '', s.empty.length ? '| ' + s.empty[0] : '')
    for (const r of s.rows) console.log('     ' + (r.active ? '▶ ' : '  ') + (r.dim ? '(esmaecida) ' : '') + r.text)
    if (s.suggest) console.log('     ' + (s.suggestActive ? '▶ ' : '  ') + s.suggest)
    return s
  }
  const panelOpen = () => evaluate(`Boolean(document.querySelector(${JSON.stringify(SEARCH)}))`)
  const fieldValue = () => evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.value ?? null`)
  // Só `fileSearch` e `fileOpen` podem falar do que foi digitado; o texto buscado não pode estar em nenhuma outra mensagem
  const leaks = async (needles) => {
    const others = (await evaluate('window.__sent')).filter((m) => m.type !== 'fileSearch')
    const all = JSON.stringify(others)
    return needles.filter((n) => all.includes(n))
  }
  // Abre o painel, digita "/relat" e responde com a lista dada
  async function searchRelat(items = DOCS, text = '/relat') {
    await type(text)
    await reply('ok', items)
  }

  return {
    // Prefixo "/": pergunta ao host, mostra a lista (parte "Arquivos"), Enter abre, Ctrl+Enter mostra na pasta
    async 'busca-arquivos'() {
      await openApps()
      await type('/')
      const warm = await sent('fileSearch')
      console.log('  "/" sozinho: só esquenta a conexão (fileSearch com texto vazio):', JSON.stringify(warm.map((m) => m.text)), ok(warm.length === 1 && warm[0].text === ''), '| aviso "Digite o nome…":', ok((await snap()).status[0] === 'Digite o nome de um arquivo ou pasta.'))
      await shot('busca-arq-1-vazio', 250)
      await type('/r')
      console.log('  1 letra: nada perguntado ao host:', ok((await asks()).length === 0), '| "Digite pelo menos 2 letras.":', ok((await snap()).status[0] === 'Digite pelo menos 2 letras.'))
      await type('/relat')
      const ask = await lastAsk()
      console.log('  "/relat" → pergunta ao host:', JSON.stringify(ask), ok(ask && ask.text === 'relat' && Number.isInteger(ask.seq)), '| enquanto espera: "Procurando…":', ok((await snap()).status[0] === 'Procurando…'))
      await shot('busca-arq-2-procurando', 250)
      await reply('ok', DOCS)
      const s = await show('"/relat"')
      console.log('  parte "Arquivos", 10 linhas, a primeira escolhida:', ok(JSON.stringify(s.sections) === '["Arquivos"]' && s.rows.length === 10 && s.rows[0].active))
      console.log('  nome, pasta e data relativa na linha:', ok(/relatorio-final\.pdf ~\\Downloads há 12 min/.test(s.rows[0].text) && /Relatório mensal\.docx ~\\Documentos\\Trabalho (há \d+ h|há \d+ min|ontem)/.test(s.rows[1].text) && /ontem/.test(s.rows[2].text) && /há 5 dias/.test(s.rows[3].text)))
      console.log('  sem data (null): a linha não mostra data:', ok(s.rows[8].text.endsWith('para testar o corte do texto')))
      console.log('  a sugestão "Procurar nos arquivos" não aparece dentro do prefixo:', ok(s.suggest === null))
      await shot('busca-arq-3-resultados', 440)
      // setas andam pela lista e voltam ao topo
      await DOWN(); await DOWN()
      const moved = await snap()
      console.log('  ↓ ↓: terceira linha escolhida:', ok(moved.rows[2].active))
      // Enter abre (só manda o id do último resultado) e fecha o painel
      await clearSent()
      await ENTER()
      const open = await sent('fileOpen')
      console.log('  Enter → fileOpen:', JSON.stringify(open), ok(open.length === 1 && open[0].action === 'open' && open[0].id === `f${ask.seq}-2`), '| painel fechou e a busca foi limpa:', ok(!(await panelOpen())))
      const cancel = (await sent('fileSearch')).slice(-1)[0]
      console.log('  ao sair do prefixo manda o cancelamento (texto vazio) depois do fileOpen:', JSON.stringify(cancel), ok(cancel && cancel.text === ''))
      // Ctrl+Enter: mostrar na pasta
      await openApps()
      await searchRelat()
      const ask2 = await lastAsk()
      await DOWN()
      await clearSent()
      await CTRL_ENTER()
      const rev = await sent('fileOpen')
      console.log('  Ctrl+Enter → fileOpen reveal:', JSON.stringify(rev), ok(rev.length === 1 && rev[0].action === 'reveal' && rev[0].id === `f${ask2.seq}-1`))
      // Clique no botão "Mostrar na pasta" e clique na linha (abre)
      await openApps()
      await searchRelat()
      await clearSent()
      await clickText('Mostrar na pasta (Ctrl+Enter)')
      const rev2 = await sent('fileOpen')
      console.log('  botão "Mostrar na pasta" → reveal:', JSON.stringify(rev2.map((m) => m.action)), ok(rev2.length === 1 && rev2[0].action === 'reveal'))
      await openApps()
      await searchRelat()
      await clearSent()
      await clickText('', 'button[title*="Relatório mensal.docx"]')
      const open2 = await sent('fileOpen')
      console.log('  clique na linha → open:', JSON.stringify(open2.map((m) => m.action)), ok(open2.length === 1 && open2[0].action === 'open'))
      // Esc limpa a busca e mantém o painel; o prefixo sai e cancela
      await openApps()
      await searchRelat()
      await clearSent()
      await ESC()
      const esc = await sent('fileSearch')
      console.log('  Esc limpa e mantém o painel:', ok((await panelOpen()) && (await fieldValue()) === ''), '| cancelou a busca:', JSON.stringify(esc.map((m) => m.text)), ok(esc.length === 1 && esc[0].text === ''))
    },

    // Estados: nada achado, serviço desligado, erro, sem resposta (8 s), resposta velha descartada e lista esmaecida enquanto o texto novo espera
    async 'busca-arquivos-estados'() {
      await openApps()
      await type('/zzzz')
      await reply('empty')
      console.log('  nada achado:', JSON.stringify((await snap()).status), ok((await snap()).status[0] === 'Nenhum arquivo ou pasta com esse nome nas pastas que o Windows indexa.'))
      await shot('busca-arq-4-vazio', 200)
      await type('/relat')
      await reply('unavailable')
      console.log('  serviço Windows Search parado:', JSON.stringify((await snap()).status), ok((await snap()).status[0] === 'A busca do Windows está desligada (serviço Windows Search).'))
      await shot('busca-arq-5-indisponivel', 200)
      await type('/relatorio')
      await reply('error')
      console.log('  erro na consulta:', JSON.stringify((await snap()).status), ok((await snap()).status[0] === 'Não deu para buscar agora.'))
      await shot('busca-arq-6-erro', 200)
      console.log('  Enter sem lista não faz nada (nem fecha o painel):', await (async () => { await clearSent(); await ENTER(); return ok((await sent('fileOpen')).length === 0 && (await panelOpen())) })())

      // Texto novo enquanto a lista velha ainda está à mostra: esmaecida e sem abrir nada
      await type('/relat')
      await reply('ok', DOCS)
      const firstSeq = (await lastAsk()).seq
      await type('/relatorio', 450)
      const stale = await show('"/relatorio" esperando')
      console.log('  lista do texto anterior esmaecida:', ok(stale.rows.length === 10 && stale.rows.every((r) => r.dim)))
      await shot('busca-arq-7-esmaecida', 440)
      const newSeq = (await lastAsk()).seq // antes de limpar as mensagens: a resposta nova precisa do número da última pergunta
      await clearSent()
      await ENTER()
      console.log('  Enter na lista esmaecida não abre nada:', ok((await sent('fileOpen')).length === 0 && (await panelOpen())))
      // A resposta velha (seq da primeira pergunta) é descartada; a nova troca a lista
      await reply('ok', [item('so-um-resultado.txt', '~\\Documentos', 'document', 1 * MIN)], firstSeq)
      const old = await snap()
      console.log('  resposta de uma pergunta velha é ignorada:', ok(old.rows.length === 10 && old.rows.every((r) => r.dim)))
      await reply('ok', [item('relatorio-novo.docx', '~\\Documentos', 'document', 1 * MIN)], newSeq)
      const fresh = await show('resposta nova')
      console.log('  resposta nova vira a lista (sem esmaecer):', ok(fresh.rows.length === 1 && !fresh.rows[0].dim && /relatorio-novo\.docx/.test(fresh.rows[0].text)))
      // Um texto que não continua o outro não mostra a lista velha
      await type('/outracoisa', 450)
      const other = await snap()
      console.log('  texto sem relação: nenhuma lista velha, só "Procurando…":', ok(other.rows.length === 0 && other.status[0] === 'Procurando…'))
      // Host que não responde: depois de 8 s o aviso de erro
      await type('/semresposta', 450)
      await sleep(8200)
      console.log('  sem resposta em 8 s:', JSON.stringify((await snap()).status), ok((await snap()).status[0] === 'Não deu para buscar agora.'))
    },

    // Sem prefixo: a última linha da lista oferece procurar nos arquivos; o texto só vai ao host depois que a pessoa escolhe
    async 'busca-arquivos-sugestao'() {
      await openApps()
      await type('r')
      console.log('  1 letra: sem sugestão:', ok((await snap()).suggest === null))
      await type('vs')
      const s = await show('"vs"')
      console.log('  1 app + a sugestão por último:', ok(s.rows.length === 1 && s.suggest === 'Procurar “vs” nos arquivos /'))
      await type('zzz')
      const none = await show('"zzz"')
      console.log('  nada achado: a mensagem de apps e a sugestão juntas:', ok(none.empty[0] === 'Nenhum app com esse nome.' && none.suggest === 'Procurar “zzz” nos arquivos /'))
      await shot('busca-arq-8-sugestao', 250)
      console.log('  a sugestão não manda nada ao host:', ok((await sent('fileSearch')).length === 0), JSON.stringify(await sent('fileSearch')))
      // Enter escolhe a sugestão: o campo vira "/zzz" e aí a pergunta sai
      await ENTER()
      console.log('  Enter troca o campo para "/zzz":', JSON.stringify(await fieldValue()), ok((await fieldValue()) === '/zzz'))
      await sleep(350)
      const ask = await lastAsk()
      console.log('  e só agora o texto vai ao host:', JSON.stringify(ask), ok(ask && ask.text === 'zzz'))
      await reply('empty')
      await shot('busca-arq-9-sugestao-escolhida', 200)
      // Com apps: setas passam dos apps e comandos para a sugestão; clique também funciona
      await type('mo')
      const mo = await snap()
      await clearSent()
      const total = mo.rows.length
      for (let i = 0; i < total; i++) await DOWN()
      console.log('  ↓ até depois do último app/comando: a sugestão fica escolhida:', ok((await snap()).suggestActive))
      await clickText('Procurar “mo” nos arquivos')
      console.log('  clique na sugestão troca o campo:', JSON.stringify(await fieldValue()), ok((await fieldValue()) === '/mo'))
      // Prefixos "=" e ">" não oferecem a sugestão
      await type('= 2+2')
      console.log('  "=" sem sugestão:', ok((await snap()).suggest === null))
      await type('> jogo')
      console.log('  ">" sem sugestão:', ok((await snap()).suggest === null))
    },

    // Programas e scripts: a linha só mostra na pasta (Enter, clique e Ctrl+Enter mandam reveal); arquivo comum abre
    async 'busca-arquivos-programas'() {
      await openApps()
      await searchRelat(PROGRAMS)
      const ask = await lastAsk()
      const s = await show('programas e scripts')
      console.log('  5 linhas:', ok(s.rows.length === 5), '| dica no título das linhas de programa:', ok(s.rows.slice(0, 4).every((r) => /só são mostrados na pasta/.test(r.title)) && !/só são mostrados/.test(s.rows[4].title)))
      await shot('busca-arq-10-programas', 330)
      await clearSent()
      await ENTER() // .ps1 escolhido
      const e = await sent('fileOpen')
      console.log('  Enter em .ps1 → reveal (nunca open):', JSON.stringify(e), ok(e.length === 1 && e[0].action === 'reveal' && e[0].id === `f${ask.seq}-0`))
      await openApps()
      await searchRelat(PROGRAMS)
      const ask2 = await lastAsk()
      await clearSent()
      await clickText('', 'button[title^="~\\\\Downloads\\\\instalar-relat.exe"]')
      const c = await sent('fileOpen')
      console.log('  clique na linha do .exe → reveal:', JSON.stringify(c), ok(c.length === 1 && c[0].action === 'reveal' && c[0].id === `f${ask2.seq}-1`))
      await openApps()
      await searchRelat(PROGRAMS)
      await DOWN(); await DOWN(); await DOWN(); await DOWN() // o .docx comum
      await clearSent()
      await ENTER()
      const d = await sent('fileOpen')
      console.log('  Enter no .docx → open:', JSON.stringify(d.map((m) => m.action)), ok(d.length === 1 && d[0].action === 'open'))
    },

    // Linux: sem o índice do Windows, a "/" é texto comum da busca de apps e nada de arquivo aparece
    async 'busca-arquivos-linux'() {
      await openApps({ keyboard: false, platform: 'linux' })
      const placeholder = await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.placeholder`)
      console.log('  placeholder sem "/ arquivo":', JSON.stringify(placeholder), ok(placeholder === 'Buscar app, = conta, > comando'))
      await type('vs')
      const s = await show('Linux "vs"')
      console.log('  sem a sugestão "Procurar nos arquivos":', ok(s.suggest === null && s.rows.length === 1))
      await type('/relat')
      const r = await show('Linux "/relat"')
      console.log('  "/relat" é texto de app: "Nenhum app com esse nome." e nada de arquivo:', ok(r.empty[0] === 'Nenhum app com esse nome.' && r.status.length === 0 && r.suggest === null))
      await shot('busca-arq-11-linux', 250)
      console.log('  nenhum fileSearch mandado:', JSON.stringify(await sent('fileSearch')), ok((await sent('fileSearch')).length === 0))
    },

    // Privacidade: o texto digitado só sai depois da "/" (e só em `fileSearch`); nenhuma outra mensagem o leva
    async 'busca-arquivos-privacidade'() {
      const SECRET = 'zqxsentinela'
      await openApps()
      await type(SECRET)
      console.log('  sem prefixo: nenhuma mensagem leva o texto:', JSON.stringify(await leaks([SECRET])), ok((await evaluate('JSON.stringify(window.__sent)')).includes(SECRET) === false))
      await type('/' + SECRET)
      const ask = await lastAsk()
      console.log('  com "/": só `fileSearch` leva o texto (sem a barra):', JSON.stringify(ask), ok(ask && ask.text === SECRET))
      console.log('  nenhuma outra mensagem leva o texto:', JSON.stringify(await leaks([SECRET])), ok((await leaks([SECRET])).length === 0))
      await reply('ok', [item(SECRET + '.txt', '~\\Documentos', 'document', 1 * MIN)])
      await clearSent()
      await ENTER()
      const open = await sent('fileOpen')
      console.log('  fileOpen leva só o id (nunca o nome nem o caminho):', JSON.stringify(open), ok(open.length === 1 && Object.keys(open[0]).sort().join() === 'action,id,type' && !JSON.stringify(open[0]).includes(SECRET)))
      // Tirar a "/" do começo sai do prefixo e cancela
      await openApps()
      await type('/' + SECRET)
      await reply('ok', [item(SECRET + '.txt', '~\\Documentos', 'document', 1 * MIN)])
      await clearSent()
      await type(SECRET) // o mesmo texto sem a barra
      const after = await sent('fileSearch')
      console.log('  apagar a "/" cancela (texto vazio) e não pergunta de novo:', JSON.stringify(after.map((m) => m.text)), ok(after.length >= 1 && after.every((m) => m.text === '')))
      // Fechar o painel com Esc: o cancelamento sai e nada fica de lista
      await type('/' + SECRET)
      await clearSent()
      await ESC()
      await ESC()
      await sleep(800)
      console.log('  Esc, Esc: painel fechado e cancelamento mandado:', ok(!(await panelOpen())), JSON.stringify((await sent('fileSearch')).map((m) => m.text)))
    },
  }
}
