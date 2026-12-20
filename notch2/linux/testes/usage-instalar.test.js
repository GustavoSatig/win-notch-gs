'use strict'
// "Instalar status line" do host Linux (usage.js): o instalador do notch/claude recebe a raiz estável e o lançador notch-node.
// Nada de processo de verdade: o spawn é falso e todas as pastas são temporárias.
const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { notchPaths } = require('../paths')
const u = require('../usage')

function montar(root) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-usage-inst-'))
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-usage-home-'))
  const chamadas = []
  const spawnImpl = (cmd, args, opcoes) => {
    chamadas.push({ cmd, args, env: opcoes.env })
    const filho = new EventEmitter()
    setImmediate(() => filho.emit('exit', 0))
    return filho
  }
  const sent = []
  const usage = u.createUsage({ paths: notchPaths(data), send: (m) => sent.push(m), log: () => {}, nodeExe: () => '/usr/bin/node', claudeJson: path.join(home, '.claude.json'), claudeSettings: path.join(home, 'settings.json'), root, spawnImpl })
  return { usage, chamadas, sent, limpar: () => { usage.stop(); fs.rmSync(data, { recursive: true, force: true }); fs.rmSync(home, { recursive: true, force: true }) } }
}

test('usageInstall sem NOTCH_APP_DIR: usa a raiz do host e o notch-node dela', async () => {
  const antes = process.env.NOTCH_APP_DIR
  delete process.env.NOTCH_APP_DIR
  const m = montar('/opt/clone')
  try {
    m.usage.handle({ type: 'usageInstall' })
    assert.equal(m.chamadas.length, 1)
    const c = m.chamadas[0]
    assert.equal(c.cmd, '/usr/bin/node')
    assert.deepEqual(c.args, [path.join('/opt/clone', 'notch', 'claude', 'instalar-statusline.js')])
    assert.equal(c.env.NOTCH_APP_DIR, '/opt/clone')
    assert.equal(c.env.NOTCH_NODE_CMD, path.join('/opt/clone', 'notch', 'claude', 'notch-node'))
    assert.equal(c.env.ELECTRON_RUN_AS_NODE, '1')
  } finally { m.limpar(); if (antes !== undefined) process.env.NOTCH_APP_DIR = antes }
})

test('usageInstall com NOTCH_APP_DIR (a ligação "atual"): grava o caminho estável, não o da versão', async () => {
  const antes = process.env.NOTCH_APP_DIR
  process.env.NOTCH_APP_DIR = '/home/x/.local/share/gustavo-notch/atual'
  const m = montar('/home/x/.local/share/gustavo-notch/v0.7.0')
  try {
    m.usage.handle({ type: 'usageInstall', remove: true })
    const c = m.chamadas[0]
    assert.deepEqual(c.args, [path.join('/home/x/.local/share/gustavo-notch/v0.7.0', 'notch', 'claude', 'instalar-statusline.js'), '--remover'])
    assert.equal(c.env.NOTCH_APP_DIR, '/home/x/.local/share/gustavo-notch/atual')
    assert.equal(c.env.NOTCH_NODE_CMD, path.join('/home/x/.local/share/gustavo-notch/atual', 'notch', 'claude', 'notch-node'))
  } finally { m.limpar(); if (antes === undefined) delete process.env.NOTCH_APP_DIR; else process.env.NOTCH_APP_DIR = antes }
})
