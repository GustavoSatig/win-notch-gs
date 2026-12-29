'use strict'
// Configurações rápidas (Avião, Hotspot e Projetar) são só do Windows: no Linux a capacidade vai como false (chave ausente valeria "sim")
// e o host nunca recebe quickWatch porque a interface não monta a fileira.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildCapabilities } = require('../capabilities')

test('Linux: quickSettings fica false (a fileira Avião, Hotspot e Projetar não aparece)', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  assert.equal(c.caps.quickSettings, false)
  assert.ok(Object.prototype.hasOwnProperty.call(c.caps, 'quickSettings'), 'a chave existe: ausente valeria "sim"')
})

test('Linux: o host não trata as 3 mensagens da fileira (caem no "ignorada" do default)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  for (const type of ['quickWatch', 'quickAction', 'hotspotPassword']) assert.equal(main.includes(`'${type}'`), false, type)
})

test('Linux: screenshots (print vira cartão) fica false explícito e o host não trata as mensagens do print', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  assert.equal(c.caps.screenshots, false)
  assert.ok(Object.prototype.hasOwnProperty.call(c.caps, 'screenshots'), 'a chave existe')
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  for (const type of ['screenshot', 'screenshotAct', 'screenshotResult']) assert.equal(main.includes(`'${type}'`), false, type)
})

test('Linux: as capacidades dos perfis ficam false explícitas e o host não trata as mensagens', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  for (const cap of ['profiles', 'profilesAuto', 'settingsTransfer']) {
    assert.ok(Object.prototype.hasOwnProperty.call(c.caps, cap), `a chave ${cap} existe`)
    assert.equal(c.caps[cap], false, cap)
  }
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  for (const type of ['profiles', 'profileApply', 'profileCreate', 'profileAuto', 'settingsExport', 'settingsImportPick']) assert.equal(main.includes(`'${type}'`), false, type)
})

test('Linux: a capacidade notes fica false explícita e o host não trata as mensagens das notas', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  assert.ok(Object.prototype.hasOwnProperty.call(c.caps, 'notes'), 'a chave notes existe')
  assert.equal(c.caps.notes, false)
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  for (const type of ['notes', 'noteSave', 'noteDelete', 'noteResult']) assert.equal(main.includes(`'${type}'`), false, type)
})

test('Linux: a capacidade tasks fica false explícita e o host não trata as mensagens da lista de hoje', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  assert.ok(Object.prototype.hasOwnProperty.call(c.caps, 'tasks'), 'a chave tasks existe')
  assert.equal(c.caps.tasks, false)
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  for (const type of ['tasks', 'tasksSave', 'tasksResult']) assert.equal(main.includes(`'${type}'`), false, type)
})

test('Linux: a capacidade virtualDesktops fica false explícita e o host não trata as mensagens das áreas de trabalho', () => {
  const c = buildCapabilities({ version: '0.1.0', hasNvidiaSmi: false })
  assert.ok(Object.prototype.hasOwnProperty.call(c.caps, 'virtualDesktops'), 'a chave virtualDesktops existe')
  assert.equal(c.caps.virtualDesktops, false)
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  for (const type of ['virtualDesktops', 'virtualDesktopStep']) assert.equal(main.includes(`'${type}'`), false, type)
})
