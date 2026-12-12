'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { buildCapabilities, findOnPath } = require('../capabilities')
const { placementMessage } = require('../placement')
const { createLog } = require('../log')
const { soundFileName, findPlayer, createSound } = require('../sound')

test('capacidades do Linux L3: tudo do Windows como false (inclusive trayMenu, dockThumbs, dockBadges, notifList e dockJump: a chave ausente valeria "sim"); bluetooth, wifiJoin, dock, appBar e gameMode ligados; gpu pelo nvidia-smi', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  assert.equal(c.type, 'capabilities')
  assert.equal(c.platform, 'linux')
  assert.equal(c.shell, 'electron')
  for (const k of ['avell', 'fps', 'claudeDesktop', 'taskbar', 'startup', 'background', 'winKey', 'tray', 'trayMenu', 'drives', 'privacyUse', 'docker', 'work', 'printer', 'phone', 'api', 'btPair', 'dockThumbs', 'windowsView', 'dockBadges', 'notifList', 'dockJump', 'dockTop', 'perMonitorDpi', 'fileSearch', 'gpu']) {
    assert.equal(c.caps[k], false, k)
  }
  for (const k of ['bluetooth', 'wifiJoin', 'dock', 'appBar', 'gameMode']) assert.equal(c.caps[k], true, k)
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: true }).caps.gpu, true)
})

test('nvidia-smi no PATH', () => {
  const D = path.delimiter
  assert.equal(findOnPath('nvidia-smi', ['/usr/bin', '/opt/x'].join(D), (p) => p === path.join('/opt/x', 'nvidia-smi')), true)
  assert.equal(findOnPath('nvidia-smi', '/usr/bin', () => false), false)
  assert.equal(findOnPath('nvidia-smi', undefined, () => true), false)
})

test('placement: formato da interface de hoje (Placement de lib/settings.ts), fixo no topo', () => {
  assert.deepEqual(placementMessage(), { type: 'placement', dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 })
})

test('log: linha com data, uma vez por chave e giro em 1 MB', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-linux-log-'))
  try {
    const file = path.join(dir, 'sub', 'notch-linux.log')
    const log = createLog(file, { maxBytes: 200, now: () => new Date('2026-12-07T10:00:00Z') })
    log('primeira')
    assert.equal(fs.readFileSync(file, 'utf8'), '2026-12-07T10:00:00.000Z primeira\n')
    log.once('k', 'uma vez'); log.once('k', 'uma vez'); log.once('k', 'uma vez')
    assert.equal(fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('uma vez')).length, 1)
    for (let i = 0; i < 20; i++) log('linha comprida '.repeat(5) + i)
    assert.ok(fs.existsSync(file + '.1'), 'deveria ter girado')
    assert.ok(fs.statSync(file).size <= 400)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('log nunca derruba o host (caminho impossível)', () => {
  // a "pasta" do log é um arquivo comum: não dá para criar nem escrever (não usar /proc: o mkdir recursivo do Node trava lá)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-linux-log-'))
  try {
    const arquivo = path.join(dir, 'arquivo-comum')
    fs.writeFileSync(arquivo, 'x')
    const log = createLog(path.join(arquivo, 'sub', 'aqui.log'))
    assert.doesNotThrow(() => log('x'))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('sons: nomes fixos; desconhecido é ignorado', () => {
  assert.equal(soundFileName('done'), 'complete.oga')
  assert.equal(soundFileName('attention'), 'dialog-warning.oga')
  assert.equal(soundFileName('focus'), 'bell.oga')
  for (const k of ['x', '', null, 'constructor', '__proto__', undefined]) assert.equal(soundFileName(k), null)
})

test('sons: player achado no PATH; sem player ou sem arquivo fica mudo', () => {
  const ab = ['/a', '/b'].join(path.delimiter)
  assert.equal(findPlayer(ab, (p) => p === path.join('/b', 'pw-play')), path.join('/b', 'pw-play'))
  assert.equal(findPlayer(ab, (p) => p === path.join('/a', 'paplay') || p === path.join('/b', 'pw-play')), path.join('/a', 'paplay'))
  assert.equal(findPlayer('/a', () => false), null)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-linux-som-'))
  try {
    const logs = []
    const log = Object.assign((m) => logs.push(m), { once: (_k, m) => logs.push(m) })
    const calls = []
    const run = (cmd, args) => { calls.push([cmd, args]); return { on() {}, unref() {} } }
    assert.equal(createSound(log, { dir, pathVar: '', run })('done'), false) // sem player
    assert.equal(logs.length, 1)
    fs.writeFileSync(path.join(dir, 'complete.oga'), 'x')
    const bin = path.join(dir, 'bin'); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'paplay'), '')
    assert.equal(createSound(log, { dir, pathVar: bin, run })('done'), true)
    assert.deepEqual(calls, [[path.join(bin, 'paplay'), [path.join(dir, 'complete.oga')]]])
    assert.equal(createSound(log, { dir, pathVar: bin, run })('attention'), false) // arquivo do som não existe
    assert.equal(createSound(log, { dir, pathVar: bin, run })('lixo'), false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
