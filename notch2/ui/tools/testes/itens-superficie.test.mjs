// Itens de cada superfície (lib/surface-items.ts): o que o notch e o dock mostram em repouso e em que ordem.
// É o espelho da conta do host (settings-extra.ps1 › "Itens de cada superfície"; teste: host/testes/itens-superficie.test.ps1)
// Rodar (em notch2/ui): node --test tools/testes/itens-superficie.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const S = await import('../../src/lib/surface-items.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')

const CLOSED = { ...DEFAULT_SETTINGS.closed, mascot: true, time: true, media: true, limit: true, system: false, queue: true, fps: true, usage: true, agents: true, battery: true }
const DOCK = { ...DEFAULT_SETTINGS.dock, tray: true, status: true, date: true }
const src = (layout, over = {}) => ({ layout, closed: CLOSED, dock: DOCK, surfaceItems: S.DEFAULT_SURFACE_ITEMS, ...over })
const on = (source, surface) => S.itemsFor(source, surface).join(' ')
const items = (over) => S.normalizeSurfaceItems(over)

const CLOSED_KEYS = ['mascot', 'time', 'media', 'limit', 'system', 'queue', 'fps', 'usage', 'agents', 'battery']
const CLOSED_ID = { mascot: 'neko', time: 'time', media: 'media', limit: 'limit', system: 'system', queue: 'queue', fps: 'fps', usage: 'usage', agents: 'agents', battery: 'battery' }

test('padrão de fábrica de cada modo', () => {
  assert.equal(on(src('notch'), 'notch'), 'neko agents fps queue battery usage limit media time')
  assert.equal(on(src('dock'), 'dock'), 'neko apps agents fps queue usage limit media trayIcons tray status date time bell desktop') // sem a bateria: o status já a traz
  assert.equal(on(src('both'), 'notch'), 'agents fps queue usage limit media status date time bell') // idem: com o status no mesmo lugar o chip da bateria não repete
  assert.equal(on(src('both'), 'dock'), 'neko windows apps trayIcons tray')
  // a superfície que o modo não mostra fica vazia
  assert.equal(on(src('notch'), 'dock'), '')
  assert.equal(on(src('dock'), 'notch'), '')
})

test('Só notch e Só dock = o que as chaves de hoje mostram (todas as combinações de closed.* e dock.*)', () => {
  const order = S.DEFAULT_ORDER
  for (let n = 0; n < 1 << CLOSED_KEYS.length; n += 7) {
    for (let d = 0; d < 8; d++) {
      const closed = { ...CLOSED }
      CLOSED_KEYS.forEach((k, i) => (closed[k] = Boolean(n & (1 << i))))
      const dock = { ...DOCK, tray: Boolean(d & 1), status: Boolean(d & 2), date: Boolean(d & 4) }
      // notch de hoje: closed.* na ordem do notch (a bateria some com status... que no notch não existe)
      const notchToday = order.notch.filter((id) => CLOSED_KEYS.some((k) => CLOSED_ID[k] === id && closed[k]))
      assert.equal(on(src('notch', { closed, dock }), 'notch'), notchToday.join(' '))
      // dock de hoje: Neko e apps sempre (⊞ desligado), closed.*, bandeja, status, data junto da hora, sino e área de trabalho
      const showStatus = dock.status
      const dockToday = order.dock.filter((id) => {
        if (id === 'neko' || id === 'apps' || id === 'tray' || id === 'bell' || id === 'desktop') return true
        if (id === 'windows') return false
        if (id === 'trayIcons') return dock.tray
        if (id === 'status') return dock.status
        if (id === 'date') return dock.date && closed.time
        if (id === 'battery') return closed.battery && !showStatus
        return CLOSED_KEYS.some((k) => CLOSED_ID[k] === id && closed[k])
      })
      assert.equal(on(src('dock', { closed, dock }), 'dock'), dockToday.join(' '))
    }
  }
})

test('item com chave própria ignora o `on` guardado (Só notch e Só dock); em Os dois o `on` vale', () => {
  const stored = items({ notch: { on: { time: false, neko: true } }, dock: { on: { time: false, neko: false } }, both: { notch: { on: { time: false } }, dock: { on: { neko: false, windows: false } } } })
  assert.equal(on(src('notch', { surfaceItems: stored }), 'notch'), on(src('notch'), 'notch')) // time e neko seguem closed.*
  assert.ok(on(src('dock', { surfaceItems: stored }), 'dock').split(' ').includes('time'))
  // só o Neko do dock é solto
  assert.ok(!on(src('dock', { surfaceItems: stored }), 'dock').split(' ').includes('neko'))
  assert.ok(!on(src('both', { surfaceItems: stored }), 'notch').split(' ').includes('time'))
  assert.equal(on(src('both', { surfaceItems: stored }), 'dock'), 'apps trayIcons tray')
})

test('itens soltos do Só notch (data, status, sino) ligam por `on`; a bateria some com o status no mesmo lugar', () => {
  const stored = items({ notch: { on: { date: true, status: true, bell: true } } })
  assert.equal(on(src('notch', { surfaceItems: stored }), 'notch'), 'neko agents fps queue usage limit media status date time bell')
})

test('a data do Só dock só aparece junto da hora; em Os dois aparece sozinha', () => {
  const noTime = { ...CLOSED, time: false }
  assert.ok(!on(src('dock', { closed: noTime }), 'dock').split(' ').includes('date'))
  const stored = items({ both: { notch: { on: { time: false } } } })
  assert.ok(on(src('both', { closed: noTime, surfaceItems: stored }), 'notch').split(' ').includes('date'))
})

test('ordem: completa o que falta no lugar padrão, ignora id repetido, de outra superfície ou lixo', () => {
  assert.equal(S.mergeItemOrder('notch', undefined).join(' '), S.DEFAULT_ORDER.notch.join(' '))
  const swapped = S.mergeItemOrder('notch', ['time', 'neko'])
  assert.equal(swapped[0], 'neko') // o Neko é sempre o primeiro, mesmo com outra ordem guardada
  const own = S.mergeItemOrder('notch', ['usage', 'limit', 'neko', 'media', 'agents'])
  assert.ok(own[0] === 'neko' && own.indexOf('usage') < own.indexOf('media') && own.indexOf('media') < own.indexOf('agents')) // o resto da ordem guardada vale
  assert.equal(S.mergeItemOrder('notch', ['time', 'time', 'windows', 'x']).length, S.DEFAULT_ORDER.notch.length)
  for (const surface of ['notch', 'dock']) assert.deepEqual([...S.mergeItemOrder(surface, ['bell', 'neko']).sort()], [...S.DEFAULT_ORDER[surface]].sort())
  // o item que falta entra logo depois do vizinho anterior que já está na lista
  const merged = S.mergeItemOrder('notch', ['media', 'neko'])
  assert.equal(merged.indexOf('agents'), merged.indexOf('neko') + 1)
})

test('o Neko não sai do começo: arrastar ele não muda nada e quem é solto antes dele fica logo depois', () => {
  for (const surface of ['notch', 'dock']) {
    const source = src(surface)
    assert.equal(S.moveItem(source, surface, 'neko', null), source.surfaceItems)
    const order = S.mergeItemOrder(surface, S.moveItem(source, surface, 'time', 'neko')[surface].order)
    assert.deepEqual(order.slice(0, 2), ['neko', 'time'])
  }
})

test('moveItem e setItem guardam só o que foge do padrão; resetItems volta ao padrão', () => {
  const source = src('both')
  const moved = S.moveItem(source, 'notch', 'time', 'agents')
  assert.equal(S.itemsFor({ ...source, surfaceItems: moved }, 'notch')[0], 'time')
  assert.equal(S.moveItem(source, 'notch', 'time', 'time'), source.surfaceItems)
  // soltar no mesmo lugar não grava nada
  assert.equal(S.moveItem(source, 'notch', 'agents', 'fps'), source.surfaceItems)
  // data em Os dois: padrão ligado; desligar guarda `false`, ligar de novo apaga
  const off = S.setItem(source, 'notch', 'date', false)
  assert.deepEqual(off.both.notch.on, { date: false })
  assert.ok(!on({ ...source, surfaceItems: off }, 'notch').split(' ').includes('date'))
  assert.equal(S.isDefaultItems(S.setItem({ ...source, surfaceItems: off }, 'notch', 'date', true)), true)
  // item com chave própria: não grava
  assert.equal(S.setItem(src('notch'), 'notch', 'time', false), S.DEFAULT_SURFACE_ITEMS)
  // item que a superfície não tem
  assert.equal(S.setItem(source, 'notch', 'apps', true), source.surfaceItems)
  assert.equal(S.isDefaultItems(S.resetItems(moved, 'both', 'notch')), true)
  assert.equal(S.resetItems(moved), S.DEFAULT_SURFACE_ITEMS)
  // reset de um modo não mexe nos outros
  const two = S.setItem(src('both', { surfaceItems: S.moveItem(src('dock'), 'dock', 'bell', 'neko') }), 'notch', 'date', false)
  const reset = S.resetItems(two, 'both')
  assert.deepEqual(reset.dock.order.slice(0, 2), ['neko', 'bell'])
  assert.equal(reset.both.notch.order.length + Object.keys(reset.both.notch.on).length, 0)
})

test('normalizeSurfaceItems: lixo vira o padrão; ids de outra superfície e `on` não booleano caem', () => {
  assert.equal(S.normalizeSurfaceItems(undefined), S.DEFAULT_SURFACE_ITEMS)
  assert.equal(S.normalizeSurfaceItems('x'), S.DEFAULT_SURFACE_ITEMS)
  assert.equal(S.normalizeSurfaceItems({ notch: 3, dock: [], both: 7 }), S.DEFAULT_SURFACE_ITEMS)
  const n = S.normalizeSurfaceItems({ notch: { order: ['time', 'time', 'apps', 'zzz', 'neko'], on: { date: true, apps: true, bell: 'sim' } } })
  assert.deepEqual(n.notch.order, ['time', 'neko'])
  assert.deepEqual(n.notch.on, { date: true })
})

test('settings: a mensagem do host sem surfaceItems vira o padrão; dock.autoHide/magnify só valem com true', () => {
  const s = normalizeSettings({})
  assert.equal(S.isDefaultItems(s.surfaceItems), true)
  assert.equal(s.dock.autoHide, false)
  assert.equal(s.dock.magnify, false)
  const t = normalizeSettings({ dock: { autoHide: true, magnify: 'sim' }, surfaceItems: { both: { notch: { order: ['time'] } } } })
  assert.equal(t.dock.autoHide, true)
  assert.equal(t.dock.magnify, false)
  assert.deepEqual(t.surfaceItems.both.notch.order, ['time'])
})

test('chipItems: os ids ligados viram o ClosedItems dos chips (segundos vêm da base)', () => {
  const c = S.chipItems(['neko', 'time', 'media'], { ...CLOSED, seconds: true })
  assert.deepEqual([c.mascot, c.time, c.media, c.limit, c.system, c.queue, c.fps, c.usage, c.agents, c.battery, c.seconds], [true, true, true, false, false, false, false, false, false, false, true])
})
