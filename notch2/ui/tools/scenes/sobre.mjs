// Cenas de Ajustes › Sobre (Instalador, parte 7: atualizar pelo notch; absorve o retoque "Atualizar num botão só"). Slot de preview 126.
// Casos: pacote em dia, com versão nova, com erro, procurando e sem conferência; clone (limpo, sujo, conferindo, sem git, atualizando);
// Linux (pacote com versão nova, clone sem o campo git); a linha da busca; nada cortado e "Recompilar e reabrir" / "Puxar do GitHub" fora.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx

  const VIEW = { w: 900, h: 420 }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const WIN_CAPS = { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} }
  const LINUX_CAPS = { type: 'capabilities', platform: 'linux', shell: 'electron', hostVersion: 'preview', caps: { api: false } }
  const SHA = 'abc1234def5678abc1234def5678abc1234def56'
  const settings = { ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VIEW.w, height: VIEW.h, scale: 1.5 } })).data, 'base64'))

  // A resposta do host a `maintenance about` (Windows, pacote ou clone)
  const BASE = { type: 'about', version: '0.7.0', webview: '131.0.2903.112', builtAt: '2026-12-20T11:30:00', dataDir: 'C:\\Users\\voce\\AppData\\Local\\gustavo-notch', updating: false, updateError: null, watchdog: { enabled: true, running: false, relevant: false } }
  const PKG_DIR = 'C:\\Users\\voce\\AppData\\Local\\Programs\\Notch'
  const pack = (update, extra = {}) => ({
    ...BASE, commit: SHA, branch: null, root: PKG_DIR + '\\atual', git: { repo: false, clean: null, upstream: null },
    install: { kind: 'package', dir: PKG_DIR, tag: 'v0.7.0' }, update: { state: 'idle', latest: null, checkedAt: null, error: null, ...update }, ...extra,
  })
  const clone = (git, extra = {}) => ({ ...BASE, commit: SHA, branch: 'main', root: 'C:\\dev\\win-notch-gs', install: { kind: 'clone', dir: null, tag: null }, git, ...extra })
  // O que o host Linux manda: pacote com `install`/`update`; clone sem o campo `git`
  const linuxPack = (update, extra = {}) => ({
    ...BASE, webview: '', commit: SHA, root: '/home/voce/.local/share/gustavo-notch/atual', dataDir: '/home/voce/.local/state/gustavo-notch', builtAt: null, watchdog: undefined,
    install: { kind: 'package', dir: '/home/voce/.local/share/gustavo-notch', tag: 'v0.7.0' }, update: { state: 'idle', latest: null, checkedAt: null, error: null, ...update }, ...extra,
  })
  const linuxClone = () => ({ ...BASE, webview: '', commit: null, root: '/home/voce/note-setup', dataDir: '/home/voce/.local/state/gustavo-notch', builtAt: null, watchdog: undefined, install: { kind: 'clone', dir: null, tag: null }, update: { state: 'idle', latest: null, checkedAt: null, error: null } })

  async function openAbout(about, caps = WIN_CAPS) {
    await setView(VIEW)
    await load({ settings, sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
    await host(caps)
    await sleep(200)
    await openAjustes(); await sleep(500)
    const nav = await evaluate(`(() => { const b = [...document.querySelectorAll('${NAV}')].find((e) => e.textContent.trim() === 'Sobre'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!nav) return false
    await click(...nav); await sleep(400)
    await evaluate('window.__sent.length = 0')
    await host(about)
    await sleep(300)
    return true
  }

  // Nada cortado nem perto da borda do notch dentro da página (o cartão da direita rola, o resto não pode cortar)
  async function check(name) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of document.querySelector('[class*="grid-cols-[120px"]').querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        let clipped = false; for (let p = e.parentElement; p && p !== n; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY)) clipped = true }
        if (!clipped && (r.bottom > nb.bottom - 10 || r.right > nb.right - 10 || r.left < nb.left + 10)) out.push('perto da borda: ' + (e.textContent || e.tagName).trim().slice(0, 40));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis' && !e.title && !e.closest('[data-setting="about.checkUpdate"], [data-setting="about.update"]')) out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    console.log(' ', name, r.length ? '\n    ' + r.join('\n    ') : 'sem cortes')
  }

  // A linha de atualizar (checkUpdate no pacote, update no clone): texto, rótulo inteiro, desligada? cor? ícone girando?
  const updateRow = () =>
    evaluate(`(() => {
      const el = document.querySelector('[data-setting="about.checkUpdate"], [data-setting="about.update"]'); if (!el) return null;
      const spans = [...el.querySelectorAll('span')];
      const label = spans[1], detail = spans[2];
      return {
        id: el.getAttribute('data-setting'), label: label?.textContent.trim() ?? '', detail: detail?.textContent.trim() ?? '', disabled: el.disabled,
        labelCut: label ? label.scrollWidth > label.clientWidth + 1 : null, detailCut: detail ? detail.scrollWidth > detail.clientWidth + 1 : null,
        color: label ? getComputedStyle(label).color : null, spin: Boolean(el.querySelector('svg.animate-spin')),
      };
    })()`)
  // Texto da página inteira, para conferir o que sumiu
  const pageText = () => evaluate(`document.querySelector('[class*="grid-cols-[120px"]').innerText.replace(/\\s+/g, ' ')`)
  const infoValue = (label) =>
    evaluate(`(() => { const r = [...document.querySelectorAll('[class*="grid-cols-[120px"] .px-1\\\\.5')].find((e) => e.firstElementChild && e.firstElementChild.textContent.trim() === ${JSON.stringify(label)}); return r ? r.children[1].textContent.trim() : null })()`)
  const sentMaint = async () => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === 'maintenance').map((m) => m.action)
  const clock = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const noOld = (text) => !/Recompilar e reabrir/.test(text) && !/Puxar do GitHub/.test(text)

  return {
    // Pacote em dia: "Atualizado · conferido às HH:MM"; clicar procura de novo (a página mostra "Procurando…" na hora)
    async 'sobre-pacote-atualizado'() {
      console.log('Ajustes › Sobre › pacote em dia')
      const at = new Date(Date.now() - 20 * 60 * 1000).toISOString()
      if (!(await openAbout(pack({ state: 'current', latest: '0.7.0', checkedAt: at })))) return console.log('  página Sobre não achada')
      await shot('sobre-pacote-atualizado'); await check('pacote em dia')
      const r = await updateRow(); const text = await pageText()
      console.log('  linha "Atualizado · conferido às ' + clock(at) + '":', ok(r && r.id === 'about.checkUpdate' && r.label === 'Atualizado · conferido às ' + clock(at) && !r.disabled && !r.labelCut), JSON.stringify(r))
      console.log('  sem "Recompilar e reabrir" nem "Puxar do GitHub":', ok(noOld(text)))
      console.log('  Commit "abc1234 · v0.7.0":', ok((await infoValue('Commit')) === 'abc1234 · v0.7.0'), '| Pasta é a da instalação:', ok((await infoValue('Pasta')) === PKG_DIR), '| Versão 0.7.0:', ok((await infoValue('Versão')) === '0.7.0'))
      console.log('  dica: verde (em dia):', ok(r && /^rgb\((\d+), (\d+), (\d+)\)|^oklch|^color/.test(r.color) && r.color !== 'rgb(255, 255, 255)'), r?.color)
      await clickText('Atualizado'); await sleep(200)
      const r2 = await updateRow()
      console.log('  clique manda checkUpdate:', ok((await sentMaint()).join() === 'checkUpdate'), (await sentMaint()).join())
      console.log('  na hora: "Procurando…" com spinner e sem clique:', ok(r2 && r2.label === 'Procurando…' && r2.spin && r2.disabled), JSON.stringify(r2))
      await shot('sobre-pacote-procurando')
      await host(pack({ state: 'current', latest: '0.7.0', checkedAt: new Date().toISOString() }))
      await sleep(250)
      const r3 = await updateRow()
      console.log('  o host responde: volta para "Atualizado · conferido às ...":', ok(r3 && /^Atualizado · conferido às \d\d:\d\d$/.test(r3.label) && !r3.spin), r3?.label)
      await resetView()
    },

    // Pacote com versão nova: "Atualizar para 0.7.1"; clicar manda installUpdate e trava; falha volta com o motivo
    async 'sobre-pacote-versao-nova'() {
      console.log('Ajustes › Sobre › pacote com versão nova')
      if (!(await openAbout(pack({ state: 'available', latest: '0.7.1', checkedAt: new Date().toISOString() })))) return console.log('  página Sobre não achada')
      await shot('sobre-pacote-versao-nova'); await check('pacote com versão nova')
      const r = await updateRow()
      console.log('  linha "Atualizar para 0.7.1" com a explicação, verde e sem corte:', ok(r && r.label === 'Atualizar para 0.7.1' && /baixa do GitHub, confere e reabre/.test(r.detail) && !r.disabled && !r.labelCut && !r.detailCut), JSON.stringify(r))
      await clickText('Atualizar para 0.7.1'); await sleep(250)
      const r2 = await updateRow(); const text = await pageText()
      console.log('  clique manda installUpdate:', ok((await sentMaint()).join() === 'installUpdate'), (await sentMaint()).join())
      console.log('  na hora: aviso "Atualizando… o notch reabre sozinho" e a linha trava:', ok(/Atualizando… o notch reabre sozinho/.test(text) && r2 && r2.disabled), JSON.stringify(r2))
      await shot('sobre-pacote-atualizando')
      // o instalador falhou: o aviso some, o motivo aparece e a versão nova continua oferecida
      await host(pack({ state: 'available', latest: '0.7.1', checkedAt: new Date().toISOString() }, { updateError: 'O sha256 do pacote baixado nao bate com o da release: arquivo descartado, nada foi instalado.' }))
      await sleep(250)
      const text2 = await pageText(); const r3 = await updateRow()
      console.log('  falha: "Atualização falhou: ..." e a linha libera de novo:', ok(/Atualização falhou: O sha256/.test(text2) && !/Atualizando…/.test(text2) && r3 && !r3.disabled && r3.label === 'Atualizar para 0.7.1'), r3?.label)
      await shot('sobre-pacote-falhou'); await check('depois da falha')
      await resetView()
    },

    // Pacote: erro da conferência (clicar tenta de novo), procurando e ainda sem conferência
    async 'sobre-pacote-erro'() {
      console.log('Ajustes › Sobre › pacote: erro, procurando, sem conferência')
      if (!(await openAbout(pack({ state: 'error', latest: null, checkedAt: new Date().toISOString(), error: 'Nao consegui falar com o GitHub (https://api.github.com/repos/GustavoSatig/win-notch-gs/releases/latest): sem rede' })))) return console.log('  página Sobre não achada')
      await shot('sobre-pacote-erro'); await check('pacote com erro')
      const r = await updateRow()
      console.log('  linha "Não consegui falar com o GitHub" em vermelho, clicável:', ok(r && r.label === 'Não consegui falar com o GitHub' && !r.disabled && !r.labelCut && /rgb\(25[0-5], 1[0-9]{2}|oklch|color\(/.test(r.color) === true), JSON.stringify(r))
      console.log('  a explicação começa por "tentar de novo" e traz o motivo (cortado com reticências, cheio na dica):', ok(r && /^tentar de novo · Nao consegui/.test(r.detail)))
      await clickText('Não consegui falar com o GitHub'); await sleep(250)
      console.log('  clique manda checkUpdate e mostra "Procurando…":', ok((await sentMaint()).join() === 'checkUpdate' && (await updateRow())?.label === 'Procurando…'))
      await host(pack({ state: 'checking' })); await sleep(250)
      const r2 = await updateRow()
      console.log('  procurando (do host): spinner, sem clique:', ok(r2 && r2.label === 'Procurando…' && r2.spin && r2.disabled))
      await shot('sobre-pacote-procurando-host')
      await host(pack({ state: 'idle' })); await sleep(250)
      const r3 = await updateRow()
      console.log('  sem conferência: "Procurar versão nova":', ok(r3 && r3.label === 'Procurar versão nova' && !r3.disabled), r3?.label)
      await shot('sobre-pacote-sem-conferencia')
      await resetView()
    },

    // Clone: um botão "Atualizar" no lugar de "Recompilar e reabrir" e "Puxar do GitHub"
    async 'sobre-clone'() {
      console.log('Ajustes › Sobre › clone')
      if (!(await openAbout(clone({ repo: true, clean: true, upstream: true })))) return console.log('  página Sobre não achada')
      await shot('sobre-clone'); await check('clone limpo')
      const r = await updateRow(); const text = await pageText()
      console.log('  repositório limpo: "Atualizar" puxa e recompila:', ok(r && r.id === 'about.update' && r.label === 'Atualizar' && /Puxa do GitHub \(git pull\) e recompila/.test(r.detail) && !r.disabled && !r.detailCut), JSON.stringify(r))
      console.log('  sem "Recompilar e reabrir" nem "Puxar do GitHub":', ok(noOld(text)), '| Commit "abc1234 · main":', ok((await infoValue('Commit')) === 'abc1234 · main'), '| Pasta é o repositório:', ok((await infoValue('Pasta')) === 'C:\\dev\\win-notch-gs'))
      await clickText('Atualizar'); await sleep(250)
      console.log('  clique manda pullUpdate:', ok((await sentMaint()).join() === 'pullUpdate'), (await sentMaint()).join(), '| na hora: aviso "Atualizando…":', ok(/Atualizando… o notch reabre sozinho/.test(await pageText())))
      await host(clone({ repo: true, clean: true, upstream: true })); await sleep(200)

      // com mudanças locais: só recompila
      await host(clone({ repo: true, clean: false, upstream: true })); await sleep(250)
      const dirty = await updateRow()
      console.log('  mudanças locais: "Só recompila: há mudanças locais" (âmbar):', ok(dirty && dirty.detail === 'Só recompila: há mudanças locais' && !dirty.disabled), JSON.stringify(dirty))
      await shot('sobre-clone-sujo')
      await evaluate('window.__sent.length = 0')
      await clickText('Atualizar'); await sleep(250)
      console.log('  clique manda update (não pullUpdate):', ok((await sentMaint()).join() === 'update'), (await sentMaint()).join())

      // git ainda sendo conferido, e sem git
      await host(clone({ repo: true, clean: null, upstream: null })); await sleep(250)
      const wait = await updateRow()
      console.log('  conferindo o repositório: desligado:', ok(wait && wait.disabled && /Conferindo o repositório/.test(wait.detail)), JSON.stringify(wait?.detail))
      await host(clone({ repo: false, clean: null, upstream: null }, { commit: null, branch: null })); await sleep(250)
      const nogit = await updateRow()
      console.log('  sem git: desligado e explica o pacote:', ok(nogit && nogit.disabled && /comando de instalação do pacote/.test(nogit.detail)), JSON.stringify(nogit?.detail), '| Commit "sem git":', ok((await infoValue('Commit')) === 'sem git'))
      await shot('sobre-clone-sem-git'); await check('clone sem git')
      // host antigo (sem install nem update): vale como clone
      const old = clone({ repo: true, clean: true, upstream: true }); delete old.install
      await host(old); await sleep(250)
      const oldRow = await updateRow()
      console.log('  host antigo (sem `install`): igual a clone:', ok(oldRow && oldRow.id === 'about.update' && oldRow.label === 'Atualizar' && !oldRow.disabled))
      // atualizando
      await host(clone({ repo: true, clean: true, upstream: true }, { updating: true })); await sleep(250)
      const busy = await updateRow()
      console.log('  atualizando: botão travado:', ok(busy && busy.disabled))
      await resetView()
    },

    // Linux: pacote com versão nova e clone (sem o campo git: o botão explica o pacote)
    async 'sobre-linux'() {
      console.log('Ajustes › Sobre › Linux')
      if (!(await openAbout(linuxPack({ state: 'available', latest: '0.7.1', checkedAt: new Date().toISOString() }), LINUX_CAPS))) return console.log('  página Sobre não achada')
      await shot('sobre-linux-pacote-nova'); await check('Linux, pacote com versão nova')
      const r = await updateRow(); const text = await pageText()
      console.log('  pacote: "Atualizar para 0.7.1":', ok(r && r.id === 'about.checkUpdate' && r.label === 'Atualizar para 0.7.1' && !r.disabled), JSON.stringify(r?.label), '| sem "Recompilar e reabrir" nem "Puxar":', ok(noOld(text)))
      console.log('  Pasta é a da instalação do Linux:', ok((await infoValue('Pasta')) === '/home/voce/.local/share/gustavo-notch'), '| Commit com a release:', ok((await infoValue('Commit')) === 'abc1234 · v0.7.0'))
      await clickText('Atualizar para 0.7.1'); await sleep(250)
      console.log('  clique manda installUpdate:', ok((await sentMaint()).join() === 'installUpdate'))
      await host(linuxPack({ state: 'current', latest: '0.7.0', checkedAt: new Date().toISOString() }, { updating: false })); await sleep(250)
      await shot('sobre-linux-pacote-atualizado')
      console.log('  em dia: "Atualizado · conferido às ...":', ok(/^Atualizado · conferido às \d\d:\d\d$/.test((await updateRow())?.label ?? '')))
      // clone no Linux: o host não manda `git`; o botão explica o pacote e não faz nada
      await host(linuxClone()); await sleep(250)
      const c = await updateRow()
      console.log('  clone: "Atualizar" desligado, explica o pacote:', ok(c && c.id === 'about.update' && c.disabled && /comando de instalação do pacote/.test(c.detail)), JSON.stringify(c?.detail), '| Commit "sem git":', ok((await infoValue('Commit')) === 'sem git'))
      await shot('sobre-linux-clone'); await check('Linux, clone')
      await resetView()
    },
  }
}
