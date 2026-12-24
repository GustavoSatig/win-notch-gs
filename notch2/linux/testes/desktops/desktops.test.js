'use strict'
// Testes da bateria dos desktops que rodam sem container: node --test notch2/linux/testes/desktops/desktops.test.js
// (o `npm test` do Linux só olha testes/*.test.js). A bateria em si é o rodar.ps1.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const rules = require('./regras')
const { pickPage, connect } = require('./cdp')
const { strutPartial } = require('../../reserve')

const read = (/** @type {string} */ name) => fs.readFileSync(path.join(__dirname, name), 'utf8')
const expected = JSON.parse(read('esperado.json'))
const pass = (id) => ({ id, ok: true })
const fail = (id) => ({ id, ok: false, detail: 'x' })

test('esperado.json: só WMs, conferências e rodadas que existem, sempre com motivo', () => {
  for (const group of ['falhas', 'naoSeAplica']) {
    for (const [wm, marks] of Object.entries(expected[group])) {
      assert.ok(wm === '*' || rules.ROUNDS[wm], `${group}: WM ${wm}`)
      for (const [id, mark] of Object.entries(marks)) {
        assert.ok(rules.CHECKS[id], `${wm}: ${id}`)
        assert.ok(mark.motivo, `${wm} ${id} sem motivo`)
        if (mark.parte !== undefined) assert.ok([1, 3, 4].includes(mark.parte), `${wm} ${id}: parte ${mark.parte}`)
        if (mark.rodada) assert.ok((wm === '*' ? Object.values(rules.ROUNDS).flat() : rules.ROUNDS[wm]).includes(mark.rodada))
      }
    }
  }
})

test('casos.js tem os 10 casos do plano e faz todas as conferências da tabela', () => {
  const source = read('casos.js')
  assert.deepEqual(rules.parseCases(''), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  for (const n of rules.parseCases('')) assert.match(source, new RegExp(`async ${n}\\(report\\)`))
  for (const id of Object.keys(rules.CHECKS)) assert.ok(source.includes(`('${id}'`), id)
})

test('parseCases: escolhe, ignora espaço e recusa número que não existe', () => {
  assert.deepEqual(rules.parseCases('8, 3'), [3, 8])
  assert.throws(() => rules.parseCases('3,11'), /caso desconhecido: 11/)
  assert.throws(() => rules.parseCases('x'), /caso desconhecido/)
})

test('judge: falha sem marca é erro, com marca é conhecida, marcada que passa pede para tirar', () => {
  const marks = { falhas: { kwin: { '6.volta': { parte: 3, motivo: 'm' } } }, naoSeAplica: { i3: { '7.minimiza': { motivo: 'não minimiza' } } } }
  const verdict = (results, wm) => rules.judge(results, marks, wm, 'nativo').map((j) => j.verdict)
  assert.deepEqual(verdict([pass('6.volta'), fail('6.volta')], 'marco'), ['ok', 'erro'])
  assert.deepEqual(verdict([pass('6.volta'), fail('6.volta')], 'kwin'), ['desatualizada', 'conhecida'])
  assert.deepEqual(verdict([pass('7.minimiza'), fail('7.minimiza')], 'i3'), ['fora', 'fora'])
  assert.deepEqual(verdict([{ ...fail('6.volta'), skipped: true }], 'kwin'), ['erro']) // o caso parou antes: a marca não desculpa
})

test('marcas: a do WM vale antes da "*", e "rodada" limita', () => {
  const marks = { falhas: { '*': { '1.tipo': { parte: 3, motivo: 'geral' } }, i3: { '1.tipo': { motivo: 'do i3', rodada: 'picom' } } } }
  assert.equal(rules.markOf(marks, 'falhas', 'i3', 'picom', '1.tipo')?.motivo, 'do i3')
  assert.equal(rules.markOf(marks, 'falhas', 'i3', 'sem', '1.tipo')?.motivo, 'geral')
  assert.equal(rules.markOf(marks, 'falhas', 'marco', 'nativo', '1.lugar'), null)
  assert.equal(rules.markOf(marks, 'naoSeAplica', 'i3', 'sem', '1.tipo'), null)
})

test('código de saída e linhas', () => {
  const code = (...v) => rules.exitCode(v.map((verdict) => ({ verdict })))
  assert.equal(code('ok', 'conhecida', 'fora'), 0)
  assert.equal(code('ok', 'desatualizada'), 3)
  assert.equal(code('desatualizada', 'erro'), 1)
  const marks = { falhas: { kwin: { '6.area-depois': { parte: 3, motivo: 'm' } } } }
  const [known, stale] = rules.judge([fail('6.area-depois'), pass('6.area-depois')], marks, 'kwin', 'nativo')
  assert.match(rules.line(known), /FALHOU\* .*esperado, parte 3/)
  assert.match(rules.line(stale), /tire a marca/)
  assert.match(rules.line(rules.judge([fail('1.lugar')], expected, 'i3', 'sem')[0]), /^ {2}FALHOU {3}1\.lugar .*\[x\]$/)
})

test('xterm: conta só o aperto do botão 1 e separa o texto do mouse', () => {
  const bytes = 'a\x1b[<0;300;20M\x1b[<0;300;20mb\x1b[<2;5;5M\x1b[<0;1;1M'
  assert.equal(rules.terminalClicks(bytes), 2)
  assert.equal(rules.terminalText(bytes), 'ab')
})

test('diagnóstico: só vale o Plank na lista de outros docks', () => {
  assert.equal(rules.reportsPlank('  outros docks: plank; painéis: topo 0 px'), true)
  assert.equal(rules.reportsPlank('  outros docks: nenhum; painéis: plank'), false)
  assert.equal(rules.reportsPlank('  outros docks: nenhum\n  plank'), false)
})

test('retângulos e painel de mentira (strut na mesma ordem do reserve.js)', () => {
  assert.equal(rules.intersects({ x: 0, y: 0, width: 10, height: 40 }, { x: 0, y: 40, width: 10, height: 5 }), false) // só encostam
  assert.equal(rules.intersects({ x: 0, y: 0, width: 10, height: 41 }, { x: 0, y: 40, width: 10, height: 5 }), true)
  assert.deepEqual(rules.boxOf([{ x: 5, y: 0, width: 10, height: 10 }, { x: 0, y: 10, width: 5, height: 4 }]), { x: 0, y: 0, width: 15, height: 14 })
  const screen = { width: 1920, height: 1080 }
  const base = rules.panelSpec('base', 40, screen)
  assert.deepEqual(base.rect, { x: 0, y: 1040, width: 1920, height: 40 })
  assert.deepEqual(base.strut, strutPartial(40, { x: 0, y: 0, ...screen }, screen))
  assert.deepEqual(rules.panelSpec('topo', 40, screen).strut, [0, 0, 40, 0, 0, 0, 0, 0, 0, 1919, 0, 0])
})

/** WebSocket de mentira: responde conforme `reply(mensagem)`; null = fecha a conexão */
function fakeSocket(reply) {
  return class {
    constructor() { setTimeout(() => this.onopen(), 0) }
    send(text) {
      const r = reply(JSON.parse(text))
      setTimeout(() => (r ? this.onmessage({ data: JSON.stringify(r) }) : this.onclose()), 0)
    }
    close() {}
  }
}

test('cdp: acha a página do notch, devolve o valor e não engole erro', async () => {
  const page = { type: 'page', url: 'notch://app/' }
  assert.equal(pickPage([{ type: 'page', url: 'about:blank' }, { type: 'worker', url: 'notch://app/' }, page]), page)
  assert.equal(pickPage(/** @type {any} */ (null)), null)

  const ok = await connect('ws://x', /** @type {any} */ (fakeSocket((m) => ({ id: m.id, result: { result: { value: m.params.expression } } }))))
  assert.deepEqual(await Promise.all([ok.evaluate('a'), ok.evaluate('b')]), ['a', 'b'])
  const threw = await connect('ws://x', /** @type {any} */ (fakeSocket((m) => ({ id: m.id, result: { result: {}, exceptionDetails: { text: 'quebrou' } } }))))
  await assert.rejects(threw.evaluate('x'), /página: quebrou/)
  const refused = await connect('ws://x', /** @type {any} */ (fakeSocket((m) => ({ id: m.id, error: { message: 'método' } }))))
  await assert.rejects(refused.call('Nada'), /DevTools: método/)
  const closed = await connect('ws://x', /** @type {any} */ (fakeSocket(() => null)))
  await assert.rejects(closed.call('Nada'), /conexão fechada/)
})

test('entrada.sh: --no-sandbox só no container e display próprio', () => {
  const sh = read('entrada.sh')
  assert.match(sh, /if \[ -f \/\.dockerenv \]; then\n {2}NOTCH_SEM_SANDBOX=1\n/)
  assert.equal((sh.match(/NOTCH_SEM_SANDBOX=1/g) || []).length, 1)
  assert.match(read('casos.js'), /NOTCH_SEM_SANDBOX === '1' \? \['--no-sandbox'\] : \[\]/)
  assert.match(sh, /case "\$N" in 9\[0-9\]\)/) // nunca o :0 da máquina ou do WSLg
  for (const [wm, rounds] of Object.entries(rules.ROUNDS)) for (const r of rounds) assert.ok(sh.includes(`${wm}:${r}`), `${wm}:${r}`)
})

test('Dockerfile: usuário comum e só os package*.json no contexto', () => {
  assert.match(read('Dockerfile'), /\nUSER node\n/)
  assert.deepEqual(read('Dockerfile.dockerignore').split(/\r?\n/).filter((l) => l && !l.startsWith('#')), ['*', '!package.json', '!package-lock.json'])
})

test('rodar.ps1 -Simular: um container por WM e rodada, com todos os limites', { skip: process.platform !== 'win32' }, () => {
  // sem o PSModulePath herdado: aberto a partir do pwsh 7, o PowerShell 5.1 não acharia os módulos dele
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'))
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'rodar.ps1'), '-Construir', '-Wm', 'todos', '-Casos', '6,8', '-Simular'], { encoding: 'utf8', env, windowsHide: true })
  assert.equal(r.status, 0, r.stderr)
  const lines = r.stdout.split(/\r?\n/).filter((l) => l.startsWith('docker '))
  const runs = lines.filter((l) => l.startsWith('docker run '))
  assert.equal(lines.length - runs.length, 1)
  assert.match(lines[0], /^docker build .*-t notch-desktops /)
  const wanted = Object.entries(rules.ROUNDS).flatMap(([wm, rounds]) => rounds.map((x) => `${wm} ${x}`))
  assert.deepEqual(runs.map((l) => l.split(' ').slice(-2).join(' ')), wanted)
  for (const l of runs) {
    for (const flag of ['--rm', '--init', '--cpus 2', '--memory 2g', '--network none', '--cap-drop ALL', 'target=/repo,readonly', 'NOTCH_CASOS=6,8']) assert.ok(l.includes(flag), `${flag} em ${l}`)
    assert.ok(!/DISPLAY|X11-unix|WAYLAND|--privileged/.test(l), l)
  }
})
