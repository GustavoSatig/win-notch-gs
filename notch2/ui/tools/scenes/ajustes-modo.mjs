// Cenas da Onda 2B dos Modos: Ajustes › Aparência › Modo (4 quadros, barra do Windows, reservar espaço e o atalho para a página Dock), Geral sem Exibição, Indicadores, Teclado e a busca.
// Conferem o que a interface manda ao host (notchConfigSave com layout e variant; hideTaskbar não muda) e que nada passa do fundo.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, VH, call, evaluate, host, click, clickText, openAjustes, shot, sleep, load, clipCheck, SETTINGS, SESSIONS } = ctx

  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const IDLE = [SESSIONS[1]]
  // hideTaskbar diferente nos dois modos: dá para ver que trocar o quadro não mexe nele
  const HIDE = { notch: true, dock: false }
  const base = (layout, variant, over = {}) => ({ ...SETTINGS, layout, variant, hideTaskbar: HIDE, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true }, ...over })
  const caps = (off = []) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: Object.fromEntries(off.map((k) => [k, false])) })

  // Abre os Ajustes pelo menu do botão direito (funciona também com o Neko pendurado) e a página pedida
  const openSettings = async (settings, page, off = null) => {
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    if (off) { await host(caps(off)); await sleep(200) }
    await openAjustes(); await sleep(500)
    if (page) { await clickText(page); await sleep(300) }
    // Aparência abre em "O que aparece"; estas cenas são da aba Modo
    if (page === 'Aparência') { await clickText('Modo', '[data-settings-tab]'); await sleep(300) }
  }
  const lastSave = async () => {
    const m = (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]
    return m ? { layout: m.layout, variant: m.variant, hideTaskbar: m.hideTaskbar } : null
  }
  const saves = () => evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').length`)
  // Quadro marcado e o que a coluna da direita mostra
  const modeState = () =>
    evaluate(`(() => {
      const tiles = [...document.querySelectorAll('[data-setting="mode.layout"] button')];
      return {
        selected: tiles.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()),
        disabled: tiles.filter((b) => b.disabled).map((b) => b.textContent.trim() + ' (' + b.title + ')'),
        options: [...document.querySelectorAll('[data-setting^="mode."]')].map((e) => e.dataset.setting).filter((s) => s !== 'mode.layout'),
      };
    })()`)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  // Clica num quadro, confere o notchConfigSave e devolve ao host (que responde com notchConfig)
  const pickTile = async (name, from, label, want) => {
    await openSettings(from, 'Aparência')
    await evaluate('window.__sent.length = 0')
    await clickText(label); await sleep(300)
    const save = await lastSave()
    const ok = save && save.layout === want.layout && save.variant[want.layout] === want.variant && same(save.hideTaskbar, HIDE)
    console.log('  salvou:', JSON.stringify(save), ok ? 'ok' : 'ERRADO')
    if (save) { await host({ type: 'notchConfig', ...from, layout: save.layout, variant: save.variant, hideTaskbar: save.hideTaskbar }); await sleep(400) }
    console.log('  página:', JSON.stringify(await modeState()))
    await shot(name, 330); await clipCheck()
  }

  // Busca: digita, mostra os resultados, Enter abre o primeiro (página e linha)
  const search = async (name, text) => {
    await openSettings(base('notch', { notch: 'strip', dock: 'full' }))
    const r = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
    await click(r[0], r[1]); await sleep(150)
    await call('Input.insertText', { text }); await sleep(300)
    const results = await evaluate(`[...document.querySelectorAll('section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 6)`)
    console.log('  resultados:', JSON.stringify(results))
    await shot(name, 330); await clipCheck()
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(400)
    const page = await evaluate(`document.querySelector('nav [aria-current="page"]')?.textContent.trim() ?? null`)
    console.log('  Enter abriu:', page)
  }

  return {
    // Os 4 quadros: cada um salva layout + variant do modo e não mexe em hideTaskbar
    async 'ajustes-modo-notch-neko'() {
      await pickTile('am1-notch-neko', base('notch', { notch: 'strip', dock: 'full' }), 'Notch · Neko', { layout: 'notch', variant: 'neko' })
    },
    async 'ajustes-modo-notch-faixa'() {
      await pickTile('am2-notch-faixa', base('notch', { notch: 'neko', dock: 'full' }), 'Notch · Faixa', { layout: 'notch', variant: 'strip' })
    },
    async 'ajustes-modo-dock-neko'() {
      await pickTile('am3-dock-neko', base('notch', { notch: 'strip', dock: 'full' }), 'Dock · Neko', { layout: 'dock', variant: 'neko' })
    },
    async 'ajustes-modo-dock-completo'() {
      await pickTile('am4-dock-completo', base('notch', { notch: 'strip', dock: 'neko' }), 'Dock · Completo', { layout: 'dock', variant: 'full' })
    },

    // "Reservar espaço" por variante do Dock: nunca travado; no Neko liga reserveNeko, no Completo liga reserve (com a barra visível também).
    // O mini-desenho dos quadros Dock mostra a faixa reservada da variante
    async 'ajustes-modo-reserva'() {
      const reserve = () =>
        evaluate(`(() => { const e = document.querySelector('[data-setting="mode.reserve"]'); if (!e) return null; return { disabled: e.querySelector('button').disabled, on: e.querySelector('button').getAttribute('aria-checked'), text: e.querySelector('p').textContent } })()`)
      const lastDock = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]?.dock ?? null
      const reservedTiles = () =>
        evaluate(`[...document.querySelectorAll('[data-setting="mode.layout"] button')].filter((b) => b.querySelector('[data-reserved="true"]')).map((b) => b.textContent.trim())`)
      const cases = [
        // [nome, ajustes, chave que o clique muda, valor esperado depois do clique, chave que não pode mudar]
        ['am5a-reserva-dock-neko', base('dock', { notch: 'strip', dock: 'neko' }, { hideTaskbar: { notch: false, dock: true } }), 'reserveNeko', true, 'reserve'],
        ['am5b-reserva-barra-visivel', base('dock', { notch: 'strip', dock: 'full' }, { hideTaskbar: { notch: false, dock: false } }), 'reserve', false, 'reserveNeko'],
        ['am5c-reserva-neko-ligada', base('dock', { notch: 'strip', dock: 'neko' }, { hideTaskbar: { notch: false, dock: true }, dock: { openApps: true, reserve: true, reserveNeko: true, status: true, date: true } }), null, null, null],
      ]
      const texts = []
      for (const [name, settings, key, want, keep] of cases) {
        await openSettings(settings, 'Aparência')
        const r = await reserve()
        texts.push(r?.text)
        const tiles = await reservedTiles()
        console.log(' ', name, JSON.stringify(r), 'faixa nos quadros:', JSON.stringify(tiles))
        if (r?.disabled) console.log('    ERRADO: controle travado')
        if (key) {
          await evaluate('window.__sent.length = 0')
          await clickText('Reservar espaço'); await sleep(250)
          const d = await lastDock()
          const ok = d && d[key] === want && d[keep] === settings.dock[keep]
          console.log('    clique mandou:', JSON.stringify(d), ok ? 'ok' : 'ERRADO')
        } else {
          const ok = tiles.includes('Dock · Neko') && tiles.includes('Dock · Completo')
          console.log('    faixa no Neko e no Completo:', ok ? 'ok' : 'ERRADO')
        }
        await shot(name, 330); await clipCheck()
      }
      console.log('  explicação diferente no Neko e no Completo:', texts[0] && texts[1] && texts[0] !== texts[1] ? 'ok' : 'ERRADO')
    },

    // Sem AppBar (Dock sem reserva possível): sem "Reservar espaço" e sem faixa nos quadros
    async 'ajustes-modo-sem-appbar'() {
      await openSettings(base('dock', { notch: 'strip', dock: 'full' }, { dock: { openApps: true, reserve: true, reserveNeko: true, status: true, date: true } }), 'Aparência', ['appBar'])
      const r = await evaluate(`({ reserve: !!document.querySelector('[data-setting="mode.reserve"]'), reserved: document.querySelectorAll('[data-reserved]').length })`)
      console.log('  sem appBar:', JSON.stringify(r), !r.reserve && r.reserved === 0 ? 'ok' : 'ERRADO')
      await shot('am5d-sem-appbar', 330); await clipCheck()
    },

    // Sem dock, sem barra do Windows e sem AppBar (tipo Linux): só os quadros Notch, sem "Esconder a barra"
    async 'ajustes-modo-sem-dock'() {
      await openSettings(base('notch', { notch: 'strip', dock: 'full' }), 'Aparência', ['dock', 'taskbar', 'appBar'])
      console.log('  página:', JSON.stringify(await modeState()))
      const before = await saves()
      await clickText('Dock · Completo'); await sleep(250)
      console.log('  clique no quadro Dock salvou?', (await saves()) > before)
      await shot('am6-sem-dock', 330); await clipCheck()
    },

    // Geral sem Exibição e sem o aviso das teclas de volume (foi para Teclado), com as abas Geral | Módulos; O que aparece (aba de Aparência) com o título novo e a nota; Teclado com "Win+B → Bandeja" e "Teclas de volume"
    async 'ajustes-geral'() {
      await openSettings(base('notch', { notch: 'strip', dock: 'full' }), 'Geral')
      console.log('  tem Exibição?', await evaluate(`!!document.querySelector('[data-setting="general.display"]') || document.body.innerText.includes('Exibição')`))
      console.log('  sem o aviso das teclas de volume em Geral:', await evaluate(`!document.querySelector('[data-setting="general.keyOsd"]') && !document.querySelector('[data-setting="keys.volume"]') ? 'ok' : 'ERRADO'`))
      console.log('  abas:', await evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] > div section.card [aria-pressed]')].map((b) => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' | ')`))
      await shot('am7-geral', 330); await clipCheck()
    },
    async 'ajustes-faixa'() {
      await openSettings(base('notch', { notch: 'strip', dock: 'full' }), 'Aparência')
      await clickText('O que aparece', '[data-settings-tab]'); await sleep(300)
      console.log('  título:', await evaluate(`document.querySelector('section.card p')?.textContent`))
      await shot('am8-faixa', 330); await clipCheck()
    },
    async 'ajustes-teclado'() {
      await openSettings(base('notch', { notch: 'strip', dock: 'full' }), 'Teclado')
      console.log('  Win+B:', await evaluate(`document.querySelector('[data-setting="keys.tray"]')?.textContent ?? null`))
      console.log('  Teclas de volume:', await evaluate(`document.querySelector('[data-setting="keys.volume"]')?.textContent ?? null`))
      await shot('am9-teclado', 330); await clipCheck()
    },

    async 'busca-barra'() { await search('am10-busca-barra', 'barra') },
    async 'busca-dinamico'() { await search('am11-busca-dinamico', 'dinamico') },
    async 'busca-faixa'() { await search('am12-busca-faixa', 'faixa') },
    async 'busca-dock'() { await search('am13-busca-dock', 'dock') },
    async 'busca-sobreposta'() { await search('am15-busca-sobreposta', 'sobreposta') },

    // As 9 páginas da coluna (Aparência tem as abas O que aparece, Modo e Estilo; Uso da IA é aba de Claude, Módulos é aba de Geral), nos dois modos salvos (a página Modo muda com o modo), sem nada passando do fundo
    async 'ajustes-9-paginas'() {
      const pages = [['Geral', 'geral'], ['Aparência', 'modo'], ['Neko', 'neko'], ['Dock', 'dock'], ['Teclado', 'teclado'], ['Claude', 'claude'], ['Sobre', 'sobre']]
      for (const [layout, settings] of [['notch', base('notch', { notch: 'neko', dock: 'full' })], ['dock', base('dock', { notch: 'strip', dock: 'full' })]]) {
        await openSettings(settings)
        for (const [label, file] of pages) {
          if (layout === 'dock' && label !== 'Aparência' && label !== 'Dock') continue
          await clickText(label, '[class*="grid-cols-[120px"] > nav > button'); await sleep(250)
          await shot(`am14-${layout}-${file}`, 330); await clipCheck()
          // O que aparece e Estilo são abas de Aparência
          if (label === 'Aparência') for (const [tab, file2] of [['O que aparece', 'faixa'], ['Estilo', 'estilo']]) { await clickText(tab, '[data-settings-tab]'); await sleep(250); await shot(`am14-${layout}-${file2}`, 330); await clipCheck() }
          // Uso da IA é a aba de Claude
          if (label === 'Claude') { await clickText('Uso da IA'); await sleep(250); await shot(`am14-${layout}-uso`, 330); await clipCheck() }
          // Módulos é a aba de Geral
          if (label === 'Geral') { await clickText('Módulos'); await sleep(250); await shot(`am14-${layout}-modulos`, 330); await clipCheck() }
        }
      }
      console.log('  altura da janela:', VH)
    },
  }
}
