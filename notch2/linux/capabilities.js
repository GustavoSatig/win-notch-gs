// @ts-check
'use strict'
const path = require('node:path')
// O que este host sabe fazer. Chave ausente vale "sim" para a interface, então tudo que o Linux não faz vai como false.
// L2: bluetooth (BlueZ) e wifiJoin (NetworkManager). L3 (fora do escopo atual) ligaria dock, appBar e gameMode.

/**
 * @param {{ version: string, hasNvidiaSmi: boolean }} options
 */
function buildCapabilities({ version, hasNvidiaSmi }) {
  return {
    type: 'capabilities',
    platform: 'linux',
    shell: 'electron',
    hostVersion: version,
    caps: {
      avell: false,
      fps: false,
      claudeDesktop: false,
      taskbar: false,
      appBar: false,
      startup: false,
      background: false,
      winKey: false,
      tray: false,
      docker: false,
      wifiJoin: true,
      perMonitorDpi: false,
      bluetooth: true,
      dock: false,
      gameMode: false,
      gpu: hasNvidiaSmi,
    },
  }
}

/** Há nvidia-smi em algum lugar do PATH? @param {string | undefined} pathVar @param {(p: string) => boolean} exists */
function findOnPath(name, pathVar, exists) {
  return String(pathVar || '').split(path.delimiter).filter(Boolean).some((dir) => exists(path.join(dir, name)))
}

module.exports = { buildCapabilities, findOnPath }
