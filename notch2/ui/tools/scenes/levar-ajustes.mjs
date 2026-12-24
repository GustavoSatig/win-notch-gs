// Cenas do preview: Perfis › Levar para outro PC: a tela (parte 5 de 5). PREVIEW_SLOT=214. Ajustes › Aparência › Perfis › "Levar seus ajustes para outro PC".
// O preview não tem host: a cena responde com `settingsTransfer`, como host/settings-transfer.ps1.
// Casos: `levar-salvar` (folha, botões travados durante a caixa, arquivo salvo com o que ficou fora, caixa fechada sem escolher), `levar-previa` (curta e longa em P, M e G,
// só avisos, marcar e desmarcar, "mais N", ligar o perfil, aplicar), `levar-erros` (erro na folha, ocupado em cima da prévia, Modo Jogo), `levar-voltar` (um clique no Pronto,
// dois em outra abertura), `levar-abre` (a prévia chega com o painel fechado e ele abre na página certa; Esc desiste) e `levar-sem` (host sem a capacidade)
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=214 node tools/preview.mjs <pasta-saida> levar-salvar,levar-previa,levar-erros,levar-voltar,levar-abre,levar-sem
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const VIEWS = { P: { w: 700, h: 400 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const TAB = '[data-settings-pane] [data-settings-tab]'
  const SHEET = '[data-settings-pane] [data-panel-sheet]'
  const FILE = 'notch-ajustes-2026-12-24.json'
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => setView({ w: ctx.VW, h: ctx.VH })
  const shotFull = async (name, v = VIEWS.M) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))

  // ---------- o host de mentira ----------
  const tell = async (over = {}) => { await host({ type: 'settingsTransfer', state: 'idle', token: null, file: null, version: null, groups: [], skipped: [], profile: null, undo: false, error: null, ...over }); await sleep(300) }
  const block = (id, label, changes, on = changes.length > 0 && id !== 'modoJogo') => ({ id, label, changes, on })
  const SHORT = [block('aparencia', 'Aparência', ['Perfil novo: Casa', 'Perfil trocado: Trabalho']), block('geral', 'Geral', ['Foco: 25 → 50']), block('teclado', 'Teclado', [])]
  const LONG_TEXT = 'Atalho novo: ' + 'palavra comprida '.repeat(4).trim()
  const LONG = [
    ...SHORT, block('central', 'Central', ['Controle: mudou']), block('atalhos', 'Atalhos', Array.from({ length: 9 }, (_, i) => `Atalho novo: ${i + 1}`).concat(LONG_TEXT, 'x'.repeat(80))),
    block('apps', 'Apps fixados', ['Entra: Spotify']), block('modoJogo', 'Modo Jogo', ['Fechar: entra Spotify', 'Fechar: entra Discord', 'Encerrar: entra OneDrive', 'Encerrar: entra Teams', 'Desligar o WSL: não → sim', 'Abrir: entra Steam', 'Abrir: entra FACEIT', 'Fechar: sai Notion']),
  ]
  const SKIPPED = [{ what: 'Turbo da Avell', why: 'só existe no Avell' }, { what: 'Atalho Minha pasta', why: 'tem um caminho ou nome pessoal deste PC' }]
  const preview = (token, groups = SHORT, over = {}) => tell({ state: 'preview', token, file: FILE, version: '0.9.0', groups, profile: 'Casa', ...over })

  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  async function start(v = VIEWS.M, size = 'M', caps = { profiles: true, settingsTransfer: true }) {
    await setView(v)
    await load({ settings: { ...SETTINGS, size, profile: '' }, sessions: [SESSIONS[1]], placement: PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await host({ type: 'profiles', active: '', changed: false, max: 8, error: null, items: [] }); await sleep(200)
  }
  /** Ajustes › Aparência › Perfis; com `sheet`, abre a folha */
  async function open({ v, size, sheet = true, state = {} } = {}) {
    await start(v, size); await openAjustes(); await sleep(500)
    await clickText('Aparência', NAV_BTN); await clickText('Perfis', TAB)
    await tell(state)
    if (sheet) await clickText('Levar seus ajustes', '[data-setting="profiles.transfer"] button')
    await clearSent()
  }
  const button = (text) => clickText(text, `${SHEET} button`)
  const text = () => evaluate(`document.querySelector('${SHEET}')?.innerText.replace(/\\s+/g, ' ').trim() ?? ''`)
  const off = (label) => evaluate(`[...document.querySelectorAll('${SHEET} button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(label)}))?.disabled ?? null`)
  const checks = () => evaluate(`[...document.querySelectorAll('${SHEET} [data-group]')].filter((e) => e.querySelector('[role="checkbox"]').getAttribute('aria-checked') === 'true').map((e) => e.dataset.group).join()`)
  const toggle = async (id, index = 0) => { await evaluate(`document.querySelectorAll('${SHEET} [data-group="${id}"] [role="checkbox"]')[${index}].click()`); await sleep(150) }
  const pressedTab = () => evaluate(`[...document.querySelectorAll('${TAB}')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()).join()`)
  const escape = async () => {
    for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(350)
  }
  // A folha cobre o cartão inteiro, nada passa dos lados e os botões do rodapé ficam à vista
  const fit = () => evaluate(`(() => {
    const sheet = document.querySelector('${SHEET}'); const s = sheet.getBoundingClientRect(); const c = sheet.closest('section').getBoundingClientRect(); const bad = [];
    if (Math.abs(s.top - c.top) > 2 || Math.abs(s.bottom - c.bottom) > 2 || Math.abs(s.width - c.width) > 2) bad.push('folha menor que o cartão');
    for (const e of sheet.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > s.right + 1 || r.left < s.left - 1)) bad.push(e.tagName + ' ' + e.textContent.slice(0, 20)) }
    for (const b of sheet.querySelectorAll('button')) if (b.scrollWidth > b.clientWidth + 1) bad.push('botão ' + b.textContent.slice(0, 20));
    for (const b of sheet.querySelectorAll('button')) if (/^(Cancelar|Aplicar)$/.test(b.textContent.trim())) { const r = b.getBoundingClientRect(); if (r.bottom > s.bottom || r.top < s.top) bad.push('rodapé fora: ' + b.textContent) }
    const top = document.elementFromPoint(s.left + s.width / 2, s.top + 8); if (!sheet.contains(top)) bad.push('topo da folha coberto');
    return bad;
  })()`)

  return {
    async 'levar-salvar'() {
      for (const size of ['P', 'M', 'G']) {
        await open({ v: VIEWS[size], size })
        const bad = await fit(); console.log(`== ${size}: folha inteira`, ok(bad.length === 0), JSON.stringify(bad))
        await shotFull(`levar-salvar-${size}`, VIEWS[size])
      }
      await open()
      console.log('== 1) o que não vai no arquivo está dito', ok(/Não leva senhas, celular, contas nem agenda/.test(await text())))
      await button('Salvar')
      console.log('== 2) pedido e botões travados', ok((await sent('settingsExport')).length === 1 && (await off('Salvar')) === true && (await off('Abrir')) === true && /janela do Windows/.test(await text())))
      await shotFull('levar-salvar-esperando')
      await tell({ state: 'saved', file: FILE, version: '0.9.0', skipped: SKIPPED })
      console.log('== 3) salvo, com o que ficou fora', ok(/Arquivo salvo/.test(await text()) && /Não foi para o arquivo/.test(await text()) && /Minha pasta/.test(await text()) && (await off('Salvar')) === false))
      await shotFull('levar-salvo')
      await button('Abrir'); await tell()
      console.log('== 4) caixa fechada sem escolher destrava', ok((await off('Abrir')) === false && !/janela do Windows/.test(await text())))
      await resetView()
    },

    async 'levar-previa'() {
      for (const size of ['P', 'M', 'G']) for (const [name, groups] of [['curta', SHORT], ['longa', LONG]]) {
        await open({ v: VIEWS[size], size }); await preview('a'.repeat(32), groups, { skipped: SKIPPED })
        const bad = await fit(); console.log(`== ${size} · ${name}`, ok(bad.length === 0), JSON.stringify(bad))
        await shotFull(`levar-previa-${size}-${name}`, VIEWS[size])
      }
      await open(); await preview('b'.repeat(32), LONG)
      console.log('== 1) Modo Jogo e bloco sem mudança desmarcados:', await checks(), ok((await checks()) === 'aparencia,geral,central,atalhos,apps'))
      console.log('  o aviso do Modo Jogo:', ok(/fecha programas sozinho/.test(await text())))
      console.log('== 2) corta em 6 e abre o resto', ok(/mais 5/.test(await text()) && /mais 2/.test(await text())))
      await clickText('mais 2', `${SHEET} [data-group="modoJogo"] button`); console.log('  aberto:', ok(/Fechar: sai Notion/.test(await text())))
      await evaluate(`document.querySelector('${SHEET} [data-group="modoJogo"]').scrollIntoView({ block: 'end' })`); await sleep(150); await shotFull('levar-previa-jogo')
      console.log('== 3) aplicar com o perfil ligado e sem os atalhos')
      await toggle('aparencia', 1); await toggle('atalhos'); await button('Aplicar')
      const m = (await sent('settingsImportApply')).at(-1)
      console.log('  pedido:', JSON.stringify(m), ok(m?.token === 'b'.repeat(32) && m.turnOn === true && m.groups.join() === 'aparencia,geral,central,apps'))
      console.log('  travado:', ok((await off('Aplicar')) === true && (await off('Cancelar')) === true && /Aplicando/.test(await text())))
      await preview('b'.repeat(32), LONG); console.log('  a prévia repetida no meio não destrava:', ok((await off('Aplicar')) === true))
      await tell({ state: 'done', file: FILE, version: '0.9.0', skipped: SKIPPED, undo: true })
      console.log('  pronto:', ok(/Pronto/.test(await text()) && /Voltar como era/.test(await text()) && /Ficou de fora/.test(await text()))); await shotFull('levar-pronto')
      console.log('== 4) sem a Aparência não dá para ligar o perfil; sem nada marcado não aplica')
      await preview('c'.repeat(32)); await toggle('aparencia')
      console.log('  caixa do perfil travada:', ok(await evaluate(`document.querySelectorAll('${SHEET} [data-group="aparencia"] [role="checkbox"]')[1].disabled`)))
      await toggle('geral'); console.log('  Aplicar travado:', ok((await off('Aplicar')) === true))
      console.log('== 5) só avisos'); await preview('d'.repeat(32), [], { skipped: SKIPPED, profile: null })
      console.log('  texto:', ok(/Nada deste arquivo serve/.test(await text()) && (await off('Aplicar')) === true)); await shotFull('levar-so-avisos')
      await resetView()
    },

    async 'levar-erros'() {
      await open(); await button('Abrir'); await tell({ state: 'error', error: 'format', file: 'foto<b>.json' })
      console.log('== 1) erro na folha, com o nome como texto puro', ok(/não é um arquivo de ajustes/.test(await text()) && /foto<b>\.json/.test(await text()) && (await off('Abrir')) === false)); await shotFull('levar-erro')
      await preview('e'.repeat(32)); await button('Aplicar'); await tell({ state: 'error', error: 'busy' })
      console.log('== 2) ocupado: o motivo em cima da prévia', ok(/tela cheia/.test(await text()) && (await off('Aplicar')) === false)); await shotFull('levar-ocupado')
      await host({ type: 'game', on: true }); await sleep(300)
      console.log('== 3) Modo Jogo trava Aplicar e deixa Cancelar', ok((await off('Aplicar')) === true && (await off('Cancelar')) === false))
      await button('Cancelar'); console.log('  Salvar e Abrir travados:', ok((await sent('settingsImportCancel')).length === 1 && (await off('Salvar')) === true && (await off('Abrir')) === true)); await shotFull('levar-jogo')
      await host({ type: 'game', on: false }); await resetView()
    },

    async 'levar-voltar'() {
      await open({ state: { state: 'done', file: FILE, version: '0.9.0', undo: true } })
      await button('Voltar como era')
      console.log('== 1) no Pronto: um clique', ok((await sent('settingsImportUndo')).length === 1 && /Voltando/.test(await text())))
      await tell({ state: 'undone' }); console.log('  voltou:', ok(/Voltou como era/.test(await text()) && !/Desfazer a última/.test(await text()))); await shotFull('levar-voltou')
      await open({ state: { undo: true } })
      console.log('== 2) em outra abertura: dois cliques'); await shotFull('levar-voltar-depois')
      await button('Voltar como era'); console.log('  o 1º só arma:', ok((await sent('settingsImportUndo')).length === 0)); await shotFull('levar-voltar-armado')
      await button('Voltar como era'); console.log('  o 2º volta:', ok((await sent('settingsImportUndo')).length === 1))
      await resetView()
    },

    async 'levar-abre'() {
      await start(); await clearSent()
      await preview('f'.repeat(32)); await sleep(900)
      console.log('== 1) painel fechado: abre em Perfis, com a prévia', ok((await pressedTab()) === 'Perfis' && /O que muda neste PC/.test(await text())), '| pediu o estado:', ok((await sent('settingsTransfer')).length > 0))
      await shotFull('levar-abre')
      await toggle('geral'); await preview('f'.repeat(32)); console.log('== 2) a resposta ao pedido da página guarda as escolhas:', ok((await checks()) === 'aparencia'))
      await escape(); console.log('== 3) Esc desiste e fica na folha', ok((await sent('settingsImportCancel')).length === 1 && /Salvar num arquivo/.test(await text())))
      await preview('f'.repeat(32)); console.log('  resposta atrasada não traz de volta:', ok(!/O que muda/.test(await text())))
      await escape(); console.log('  o 2º Esc fecha só a folha:', ok((await text()) === '' && (await pressedTab()) === 'Perfis'))
      await resetView()
    },

    async 'levar-sem'() {
      await start(VIEWS.M, 'M', { profiles: true }); await openAjustes(); await sleep(500)
      await clickText('Aparência', NAV_BTN); await clickText('Perfis', TAB)
      console.log('  sem a capacidade a linha não existe:', ok(!(await evaluate(`!!document.querySelector('[data-setting="profiles.transfer"]')`)) && (await pressedTab()) === 'Perfis'))
      await resetView()
    },
  }
}
