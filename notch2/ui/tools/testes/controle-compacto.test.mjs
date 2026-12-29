// Painel › Controle compacto (lib/control-size.ts): altura do painel pelo que está à mostra, conexão única que sobe para os blocos e número ímpar.
// Rodar (em notch2/ui): node --test tools/testes/controle-compacto.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const s = await import('../../src/lib/control-size.ts')
const { panelHeight, panelCeiling } = await import('../../src/lib/panel-size.ts')

const read = (rel) => fs.readFileSync(new URL(`../../src/${rel}`, import.meta.url), 'utf8')

// Tudo à mostra no Windows com Avell e GPU: 2 sliders, 1 fileira de blocos, 2 fileiras de pílulas; energia, 5 números (GPU e VRAM), Telas e Windows
const ALL = { sliders: 2, tileRows: 1, pillRows: 2, canQuick: true, power: true, statCells: 5, screens: true, windows: true }
// O caso do Gustavo: Telas, Windows, Modo avião, Hotspot e Projetar escondidos (sobram Tailscale e VPN, uma fileira de pílulas)
const GUSTAVO = { ...ALL, pillRows: 1, screens: false, windows: false }

test('medidas das colunas: sliders 62, blocos 44, Conexões 14 + 30 por fileira; energia 46, números 19 por fileira, ferramentas 46', () => {
  assert.deepEqual(s.leftGroups(ALL), [62, 44, 82])
  assert.deepEqual(s.rightGroups(ALL), [46, 65, 46, 46])
  assert.deepEqual(s.leftGroups(GUSTAVO), [62, 44, 44])
  assert.deepEqual(s.rightGroups(GUSTAVO), [46, 65])
})

test('altura das colunas: grupos juntos com o vão de cada coluna (esquerda 6 com Conexões, 8 sem; direita 4)', () => {
  assert.equal(s.leftHeight(ALL), 62 + 44 + 82 + 2 * 6)
  assert.equal(s.leftHeight({ ...ALL, canQuick: false, pillRows: 0 }), 62 + 44 + 8)
  assert.equal(s.rightHeight(ALL), 46 + 65 + 46 + 46 + 3 * 4)
  assert.equal(s.leftHeight({ sliders: 0, tileRows: 0, pillRows: 0, canQuick: true }), 0)
})

test('tudo à mostra = 350 (como sempre; esconder qualquer coisa já compacta)', () => {
  assert.equal(s.controlInnerHeight(ALL), 215)
  assert.equal(s.controlPanelHeight(ALL), 350)
  assert.equal(s.FULL_CONTENT, s.rightHeight(ALL))
  // mais células (acessórios, celular): passa do cheio, continua 350
  assert.equal(s.controlPanelHeight({ ...ALL, statCells: 9 }), 350)
})

test('o caso do Gustavo: a altura é a da coluna mais alta (a da esquerda, 162) e o painel encolhe', () => {
  assert.equal(s.leftHeight(GUSTAVO), 162)
  assert.equal(s.rightHeight(GUSTAVO), 46 + 65 + 4)
  assert.equal(s.controlInnerHeight(GUSTAVO), 162)
  assert.equal(s.controlPanelHeight(GUSTAVO), 350 - 262 + 162)
  assert.ok(s.controlPanelHeight(GUSTAVO) < 350)
})

test('uma ferramenta a menos ou uma fileira a menos: cada coisa tirada encurta o painel, sem pular', () => {
  const heights = [ALL, { ...ALL, windows: false }, { ...ALL, windows: false, screens: false }, GUSTAVO, { ...GUSTAVO, sliders: 1 }].map(s.controlPanelHeight)
  for (let i = 1; i < heights.length; i++) assert.ok(heights[i] <= heights[i - 1], heights.join(','))
  assert.equal(s.controlPanelHeight({ ...ALL, windows: false }), 350 - 262 + 200, 'a coluna da esquerda (200) passa a mandar')
})

test('coluna vazia: a outra manda; as duas vazias dão a altura mínima de 236', () => {
  const none = { sliders: 0, tileRows: 0, pillRows: 0, canQuick: true, power: false, statCells: 0, screens: false, windows: false }
  assert.equal(s.controlPanelHeight(none), 236)
  assert.equal(s.controlPanelHeight({ ...none, sliders: 2 }), 236)
  assert.equal(s.controlInnerHeight({ ...none, power: true }), 46)
  assert.equal(s.controlPanelHeight({ ...none, sliders: 2, tileRows: 1, pillRows: 2 }), 350 - 262 + 200)
  assert.equal(s.heightForInner(0), 236)
  assert.equal(s.heightForInner(148), 236)
  assert.equal(s.heightForInner(149), 237)
})

test('a altura nunca passa de 350 nem fica abaixo de 236, para qualquer conteúdo', () => {
  for (let sliders = 0; sliders <= 2; sliders++)
    for (let tileRows = 0; tileRows <= 2; tileRows++)
      for (let pillRows = 0; pillRows <= 2; pillRows++)
        for (const statCells of [0, 1, 2, 5, 6, 9])
          for (const power of [false, true])
            for (const tools of [false, true]) {
              const h = s.controlPanelHeight({ sliders, tileRows, pillRows, canQuick: pillRows > 0, power, statCells, screens: tools, windows: tools })
              assert.ok(h >= 236 && h <= 350, String(h))
            }
})

test('panelHeight: o Controle que abre para baixo usa o conteúdo; com growsUp ignora; as outras telas não mudam', () => {
  const view = { w: 900, h: 420 }
  const base = { items: 0, place: 'top', gap: 30, view }
  const content = s.controlPanelHeight(GUSTAVO)
  assert.equal(panelHeight({ ...base, pane: 'device', growsUp: false, content }), content)
  assert.equal(panelHeight({ ...base, pane: 'device', growsUp: true, content }), 350, 'dock embaixo: sempre cheio')
  assert.equal(panelHeight({ ...base, place: 'island', pane: 'device', growsUp: true, content }), 350)
  assert.equal(panelHeight({ ...base, pane: 'device', growsUp: false, content: null }), 350, 'null = cheia (edição, tela interna, folha)')
  assert.equal(panelHeight({ ...base, pane: 'device', growsUp: false }), 350, 'sem o valor também')
  for (const pane of ['now', 'chat', 'apps', 'settings', 'windows']) {
    assert.equal(panelHeight({ ...base, pane, growsUp: false, content: 236 }), panelHeight({ ...base, pane, growsUp: false }), pane)
  }
})

test('panelHeight: o teto da janela vale também para o conteúdo (janela G: 335 no topo, 310 no dock de cima)', () => {
  const G = { w: 782, h: 365 }
  for (const place of ['top', 'island', 'dock']) {
    const ceil = panelCeiling({ place, gap: 30, view: G })
    assert.equal(panelHeight({ pane: 'device', items: 0, place, growsUp: false, gap: 30, view: G, content: 350 }), Math.min(350, ceil), place)
    assert.equal(panelHeight({ pane: 'device', items: 0, place, growsUp: false, gap: 30, view: G, content: 286 }), Math.min(286, ceil), place)
  }
})

test('conexão única: sobe para os blocos só no PC, fora da edição, com 1 a 3 blocos; duas ou mais ficam no grupo', () => {
  const solo = (o) => s.soloConnection({ remote: false, editing: false, tiles: 3, pills: 1, ...o })
  assert.equal(solo({}), true)
  assert.equal(solo({ tiles: 1 }), true)
  assert.equal(solo({ tiles: 2 }), true)
  assert.equal(solo({ tiles: 0 }), false, 'sem nenhum bloco ela fica como pílula')
  assert.equal(solo({ tiles: 4 }), false)
  assert.equal(solo({ pills: 0 }), false)
  assert.equal(solo({ pills: 2 }), false)
  assert.equal(solo({ pills: 5 }), false)
  assert.equal(solo({ editing: true }), false, 'na edição o grupo volta')
  assert.equal(solo({ remote: true }), false, 'no celular nada muda')
})

test('grade dos blocos com a conexão: até 3 numa fileira, 4 viram 2 x 2', () => {
  assert.deepEqual(s.blockGrid(2), { cols: 2, rows: 1 })
  assert.deepEqual(s.blockGrid(3), { cols: 3, rows: 1 })
  assert.deepEqual(s.blockGrid(4), { cols: 2, rows: 2 })
  assert.deepEqual(s.blockGrid(0), { cols: 1, rows: 0 })
})

test('número sozinho na última linha: quantidade ímpar (acessórios e celular contam)', () => {
  assert.equal(s.soloStat(5), true)
  assert.equal(s.soloStat(4), false)
  assert.equal(s.soloStat(1), true)
  assert.equal(s.soloStat(0), false)
  assert.equal(s.soloStat(7), true)
})

test('fonte: as medidas estão num lugar só e o CSS cresce com a sobra (blocos 44-64, pílulas 30-40, números 19-34)', () => {
  assert.deepEqual(s.GROW, { tile: { min: 44, max: 64 }, pill: { min: 30, max: 40 }, stat: { min: 19, max: 34 } })
  const panel = read('components/device-panel.tsx')
  assert.equal(panel.includes('justify-between'), false, 'as colunas empilham a partir do topo')
  assert.equal(panel.includes('mt-auto'), false)
  assert.match(panel, /grow=\{GROW\.tile\}/)
  assert.match(read('components/quick-toggles.tsx'), /grow=\{GROW\.pill\}/)
  assert.match(panel, /statGrowStyle/)
  // quem decide a altura é a função pura, não o DOM
  for (const f of ['components/device-panel.tsx', 'components/note-tab.tsx', 'lib/control-size.ts']) assert.equal(/getBoundingClientRect|offsetHeight|ResizeObserver/.test(read(f)), false, f)
})

test('fonte: a altura sobe pelo DevicePanel > NoteTab > PanelView > notch; tela interna, edição e folha pedem a cheia', () => {
  assert.match(read('components/note-tab.tsx'), /onContentHeight\?\.\(null\)/)
  assert.match(read('components/note-tab.tsx'), /onContentHeight=\{remote \? undefined : onContentHeight\}/)
  assert.match(read('components/panel-view.tsx'), /onContentHeight=\{p\.onContentHeight\}/)
  const notch = read('components/notch.tsx')
  assert.match(notch, /onContentHeight=\{setContentH\}/)
  assert.match(notch, /content: contentH/)
  assert.match(read('components/device-panel.tsx'), /report\('edit', editing \? null : undefined\)/)
  assert.match(read('components/quick-toggles.tsx'), /useReportContent\('sheet', sheetHost && sheet !== null \? null : undefined\)/)
  assert.match(read('components/quick-toggles.tsx'), /useReportContent\('tailscale-sheet'/)
})

test('fonte: o painel só encolhe se o mouse continuar dentro (senão segura até fechar ou trocar de tela) e o evento vem do onSurfaceEvent', () => {
  const notch = read('components/notch.tsx')
  assert.match(notch, /onSurfaceEvent\('pointermove'/)
  assert.equal(/window\.addEventListener\('pointermove'/.test(notch), false)
  assert.match(notch, /pointerIn\.current && rel !== null && rel > wantedH - PANEL_SHRINK_MARGIN/)
  assert.match(notch, /const shrinkable = panelShown && pane === 'device' && !panelGrowsUp/)
})

test('fonte: o selo "−" dos números tem espaço só dele, à esquerda (o ícone não é coberto)', () => {
  const edit = read('components/control-edit.tsx')
  assert.match(edit, /badge === 'left' \? 'pl-\[18px\]' : ''/)
  assert.match(edit, /badge === 'left' \? 'top-1\/2 left-\[2px\] -translate-y-1\/2'/)
})
