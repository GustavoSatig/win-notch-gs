// @ts-check
'use strict'
// Números do sistema para a aba Note (mensagem system) e o chip do notch fechado (miniSystem):
//   CPU:      /proc/stat (diferença entre duas leituras)
//   RAM:      /proc/meminfo (MemTotal - MemAvailable)
//   bateria:  UPower, DisplayDevice (a bateria "somada" que o painel do sistema mostra) + OnBattery
//   GPU:      nvidia-smi, só se existir e só se a placa NVIDIA não estiver dormindo (runtime_status = suspended):
//             chamar o nvidia-smi acorda a dGPU em PRIME on-demand e gasta bateria
// E a bateria dos acessórios sem fio (mensagem battery: mouse, teclado, fone, controle), também pelo UPower.

const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')

const UPOWER = 'org.freedesktop.UPower'
const UPOWER_PATH = '/org/freedesktop/UPower'
const DISPLAY_DEVICE = '/org/freedesktop/UPower/devices/DisplayDevice'
const DEVICE_IFACE = 'org.freedesktop.UPower.Device'
const PCI_DIR = '/sys/bus/pci/devices'
const NVIDIA_VENDOR = '0x10de'
// Tipos do UPower (UpDeviceKind) que viram acessório na interface
const ACCESSORY_KIND = /** @type {Record<number, 'mouse' | 'keyboard' | 'headset' | 'controller'>} */ ({ 5: 'mouse', 6: 'keyboard', 12: 'controller', 17: 'headset', 19: 'headset' })
// Estados do UPower: 1 carregando, 2 descarregando, 3 vazia, 4 cheia, 5 esperando carga, 6 esperando descarga
const CHARGING = 1
const FULL = 4

/** Linha "cpu" do /proc/stat -> { idle, total } @param {string} text */
function parseCpuTimes(text) {
  const line = String(text).split('\n').find((l) => l.startsWith('cpu '))
  if (!line) return null
  const nums = line.trim().split(/\s+/).slice(1).map(Number)
  if (nums.length < 4 || nums.some((n) => !Number.isFinite(n))) return null
  // user nice system idle iowait irq softirq steal (guest já está dentro de user)
  const idle = nums[3] + (nums[4] || 0)
  const total = nums.slice(0, 8).reduce((a, b) => a + b, 0)
  return { idle, total }
}

/** % de CPU entre duas leituras @param {{ idle: number, total: number } | null} prev @param {{ idle: number, total: number } | null} cur */
function cpuPercent(prev, cur) {
  if (!prev || !cur) return 0
  const total = cur.total - prev.total
  const idle = cur.idle - prev.idle
  return total > 0 ? Math.max(0, Math.min(100, Math.round((100 * (total - idle)) / total))) : 0
}

/** /proc/meminfo -> bytes usados e totais @param {string} text */
function parseMeminfo(text) {
  /** @type {Record<string, number>} */
  const kb = {}
  for (const line of String(text).split('\n')) {
    const m = /^(\w+):\s+(\d+)\s*kB/.exec(line)
    if (m) kb[m[1]] = Number(m[2])
  }
  if (!kb.MemTotal) return null
  const available = kb.MemAvailable ?? (kb.MemFree || 0) + (kb.Cached || 0) + (kb.Buffers || 0)
  return { used: (kb.MemTotal - available) * 1024, total: kb.MemTotal * 1024 }
}

/** @param {number} bytes */
const gb = (bytes) => Math.round((bytes / 1024 ** 3) * 10) / 10

/**
 * Bateria do note (DisplayDevice do UPower) no formato da interface; null sem bateria.
 * @param {Record<string, any> | null} display @param {boolean | undefined} onBattery
 */
function batteryFrom(display, onBattery) {
  if (!display || !display.IsPresent || display.Type !== 2) return null // 2 = bateria
  const pct = Math.round(Number(display.Percentage))
  if (!Number.isFinite(pct)) return null
  const charging = display.State === CHARGING
  return { pct: Math.max(0, Math.min(100, pct)), plugged: onBattery === undefined ? charging || display.State === FULL : !onBattery, charging }
}

/**
 * Acessório do UPower no formato da interface; null se não for acessório.
 * @param {string} objectPath @param {Record<string, any>} d
 */
function accessoryFrom(objectPath, d) {
  const kind = ACCESSORY_KIND[Number(d.Type)]
  if (!kind || d.IsPresent === false) return null
  // PowerSupply é falso em todo periférico (só diz se alimenta o note): não serve para saber se há bateria
  const hasBattery = Number.isFinite(Number(d.Percentage)) && (Number(d.Percentage) > 0 || d.State === CHARGING)
  return {
    id: `upower:${objectPath.split('/').pop()}`,
    name: String(d.Model || d.NativePath || 'Acessório'),
    kind,
    level: hasBattery ? Math.round(Number(d.Percentage)) : null,
    charging: d.State === CHARGING,
    hasBattery,
  }
}

/** Saída do nvidia-smi (csv sem cabeçalho) @param {string} out */
function parseNvidiaSmi(out) {
  const v = String(out).trim().split('\n')[0].split(/,\s*/)
  if (v.length < 4) return null
  const [use, temp, memUsed, memTotal] = v.map(Number)
  if (![use, temp, memUsed, memTotal].every(Number.isFinite)) return null
  return { use, temp: Math.round(temp), memUsed, memTotal }
}

/** Pasta PCI da placa NVIDIA de vídeo (vendor 0x10de, classe 0x03xxxx) ou null @param {string} [dir] */
function findNvidiaPci(dir = PCI_DIR) {
  let names = []
  try { names = fs.readdirSync(dir) } catch { return null }
  for (const n of names) {
    try {
      const vendor = fs.readFileSync(path.join(dir, n, 'vendor'), 'utf8').trim()
      const cls = fs.readFileSync(path.join(dir, n, 'class'), 'utf8').trim()
      if (vendor === NVIDIA_VENDOR && cls.startsWith('0x03')) return path.join(dir, n)
    } catch {}
  }
  return null
}

/** A dGPU está dormindo? (ler o nvidia-smi a acordaria) @param {string | null} pciDir */
function gpuSleeping(pciDir) {
  if (!pciDir) return false
  try { return fs.readFileSync(path.join(pciDir, 'power', 'runtime_status'), 'utf8').trim() === 'suspended' } catch { return false }
}

/**
 * @param {{ bus: import('./dbus').Bus, log: (m: string) => void, nvidiaSmi: string | null, procDir?: string, pciDir?: string }} deps
 */
function createSystem({ bus, log, nvidiaSmi, procDir = '/proc', pciDir = PCI_DIR }) {
  /** @type {{ idle: number, total: number } | null} */
  let lastCpu = null
  /** @type {{ use: number, temp: number, memUsed: number, memTotal: number } | null} */
  let gpu = null
  let gpuRunning = false
  /** @type {string | null | undefined} */
  let nvidiaDir

  function readCpu() {
    try {
      const cur = parseCpuTimes(fs.readFileSync(path.join(procDir, 'stat'), 'utf8'))
      const pct = cpuPercent(lastCpu, cur)
      lastCpu = cur
      return pct
    } catch { return 0 }
  }

  function readMemory() {
    try { return parseMeminfo(fs.readFileSync(path.join(procDir, 'meminfo'), 'utf8')) } catch { return null }
  }

  async function readBattery() {
    const [display, onBattery] = await Promise.all([bus.getAll(UPOWER, DISPLAY_DEVICE, DEVICE_IFACE), bus.getProp(UPOWER, UPOWER_PATH, UPOWER, 'OnBattery')])
    return batteryFrom(display, typeof onBattery === 'boolean' ? onBattery : undefined)
  }

  /** Dispara o nvidia-smi (o resultado vale para a próxima leitura; a 1ª espera) */
  function updateGpu() {
    if (!nvidiaSmi || gpuRunning) return Promise.resolve()
    if (nvidiaDir === undefined) nvidiaDir = findNvidiaPci(pciDir)
    if (gpuSleeping(nvidiaDir)) { gpu = null; return Promise.resolve() }
    gpuRunning = true
    return new Promise((resolve) => {
      execFile(nvidiaSmi, ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'], { timeout: 3000 }, (err, out) => {
        gpuRunning = false
        gpu = err ? null : parseNvidiaSmi(String(out))
        resolve(undefined)
      })
    })
  }

  /** Mensagem system (aba Note) @param {{ waitGpu?: boolean }} [o] */
  async function stats({ waitGpu = false } = {}) {
    const gpuDone = updateGpu()
    if (waitGpu) await gpuDone
    const mem = readMemory()
    return {
      type: 'system',
      cpu: readCpu(),
      ramUsed: mem ? gb(mem.used) : 0,
      ramTotal: mem ? gb(mem.total) : 0,
      gpu,
      hasGpu: Boolean(nvidiaSmi),
      battery: await readBattery().catch(() => null),
    }
  }

  /** Mensagem miniSystem (chip do notch fechado) */
  function mini() {
    const mem = readMemory()
    return { type: 'miniSystem', cpu: readCpu(), ram: mem && mem.total ? Math.round((100 * mem.used) / mem.total) : 0 }
  }

  /** Marca o ponto de partida da CPU (a 1ª leitura de verdade sai certa) */
  function primeCpu() { readCpu() }

  /** Acessórios com bateria (mensagem battery) */
  async function accessories() {
    const r = await bus.call({ destination: UPOWER, path: UPOWER_PATH, interface: UPOWER, member: 'EnumerateDevices' })
    const paths = r && Array.isArray(r[0]) ? /** @type {string[]} */ (r[0]) : []
    const out = []
    for (const p of paths) {
      const d = await bus.getAll(UPOWER, p, DEVICE_IFACE)
      const a = d ? accessoryFrom(p, d) : null
      if (a) out.push(a)
    }
    return { type: 'battery', devices: out }
  }

  return { stats, mini, primeCpu, accessories, readBattery }
}

module.exports = { createSystem, parseCpuTimes, cpuPercent, parseMeminfo, batteryFrom, accessoryFrom, parseNvidiaSmi, findNvidiaPci, gpuSleeping }
