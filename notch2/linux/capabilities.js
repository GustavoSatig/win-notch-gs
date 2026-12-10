// @ts-check
'use strict'
const path = require('node:path')
// O que este host sabe fazer. Chave ausente vale "sim" para a interface, então tudo que o Linux não faz vai como false.
// L2: bluetooth (BlueZ) e wifiJoin (NetworkManager). L3: dock (Modo Dock), appBar (reservar espaço na base) e gameMode (só o arquivo).
// Q2: aiChat (claude no PATH ou em ~/.local/bin; chat.js).
// N2a: work (módulo Trabalho) fica false: chave ausente valeria "sim".
// F2 do dock: dockThumbs (miniatura ao vivo das janelas pelo DWM) fica false: a prévia em lista continua; chave ausente valeria "sim".

/**
 * @param {{ version: string, hasNvidiaSmi: boolean, hasClaude?: boolean }} options
 */
function buildCapabilities({ version, hasNvidiaSmi, hasClaude = false }) {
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
      appBar: true,
      dockThumbs: false, // miniaturas ao vivo das janelas na prévia do dock: só no Windows (DWM); no Linux a prévia é em lista
      startup: false,
      background: false,
      winKey: false,
      tray: false,
      docker: false,
      work: false, // módulo Trabalho: só no Windows (host/work.ps1)
      wifiJoin: true,
      perMonitorDpi: false,
      bluetooth: true,
      dock: true,
      gameMode: true,
      gpu: hasNvidiaSmi,
      aiChat: hasClaude,
    },
  }
}

/** Há nvidia-smi em algum lugar do PATH? @param {string | undefined} pathVar @param {(p: string) => boolean} exists */
function findOnPath(name, pathVar, exists) {
  return String(pathVar || '').split(path.delimiter).filter(Boolean).some((dir) => exists(path.join(dir, name)))
}

module.exports = { buildCapabilities, findOnPath }
