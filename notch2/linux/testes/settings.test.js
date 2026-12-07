'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const s = require('../settings')

function temp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-linux-cfg-'))
  return { dir, file: path.join(dir, 'config.json'), done: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

test('config ausente, vazio ou com lixo: tudo no padrão', () => {
  const t = temp()
  try {
    assert.deepEqual(s.readConfig(t.file), {})
    fs.writeFileSync(t.file, '')
    assert.deepEqual(s.readConfig(t.file), {})
    fs.writeFileSync(t.file, '{ não é json')
    assert.deepEqual(s.readConfig(t.file), {})
    fs.writeFileSync(t.file, '[1,2]')
    assert.deepEqual(s.readConfig(t.file), {})
    assert.deepEqual(s.notchSettings({}), {})
    assert.deepEqual(s.linuxSettings({}), { gpu: 'auto', offsetY: 0 })
    assert.equal(s.zoomOf({}), 1)
    assert.equal(s.moduleEnabled({}, 'claude'), true)
  } finally { t.done() }
})

test('ida e volta: o que a interface manda é gravado e devolvido igual (sem o type)', () => {
  const t = temp()
  try {
    const msg = { type: 'notchConfigSave', size: 'G', display: 'dynamic', closed: { mascot: true }, neko: { glow: false, moods: {} }, modules: { claude: true, media: false }, extra: { x: 1 } }
    const saved = s.saveNotchSettings(t.file, msg)
    assert.equal(saved.type, undefined)
    const again = s.notchSettings(s.readConfig(t.file))
    assert.deepEqual(again, { size: 'G', display: 'dynamic', closed: { mascot: true }, neko: { glow: false, moods: {} }, modules: { claude: true, media: false }, extra: { x: 1 } })
    assert.equal(s.zoomOf(again), 1.15)
    assert.equal(s.moduleEnabled(again, 'media'), false)
    assert.equal(s.moduleEnabled(again, 'claude'), true)
  } finally { t.done() }
})

test('gravar os ajustes preserva a chave linux e as outras chaves do config', () => {
  const t = temp()
  try {
    fs.writeFileSync(t.file, JSON.stringify({ linux: { gpu: 'off', offsetY: 32 }, outra: { a: 1 }, notch: { size: 'P' } }))
    s.saveNotchSettings(t.file, { type: 'notchConfigSave', size: 'M' })
    const cfg = s.readConfig(t.file)
    assert.deepEqual(cfg.linux, { gpu: 'off', offsetY: 32 })
    assert.deepEqual(cfg.outra, { a: 1 })
    assert.equal(cfg.notch.size, 'M')
    assert.deepEqual(s.linuxSettings(cfg), { gpu: 'off', offsetY: 32 })
    // não sobra arquivo temporário
    assert.deepEqual(fs.readdirSync(t.dir).filter((n) => n.endsWith('.tmp')), [])
  } finally { t.done() }
})

test('size inválido é descartado; lixo e tamanho absurdo são recusados', () => {
  const t = temp()
  try {
    assert.equal(s.sanitizeNotch({ type: 'x', size: 'XL', sound: true }).size, undefined)
    assert.equal(s.sanitizeNotch({ type: 'x', size: 'XL', sound: true }).sound, true)
    assert.equal(s.sanitizeNotch(null), null)
    assert.equal(s.sanitizeNotch([1]), null)
    assert.equal(s.sanitizeNotch({ big: 'x'.repeat(70000) }), null)
    assert.equal(s.saveNotchSettings(t.file, { big: 'x'.repeat(70000) }), null)
    assert.equal(fs.existsSync(t.file), false)
  } finally { t.done() }
})

test('chave linux: gpu só off ou auto; offsetY limitado', () => {
  assert.deepEqual(s.linuxSettings({ linux: { gpu: 'qualquer', offsetY: 9999 } }), { gpu: 'auto', offsetY: 400 })
  assert.deepEqual(s.linuxSettings({ linux: 'lixo' }), { gpu: 'auto', offsetY: 0 })
})
