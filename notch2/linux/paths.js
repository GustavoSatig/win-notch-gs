// @ts-check
'use strict'
// Caminhos do host Linux. A pasta de dados é a mesma regra do hook do Claude (notch/claude/dados.js):
// $NOTCH_DATA_DIR, ou $XDG_STATE_HOME/gustavo-notch, ou ~/.local/state/gustavo-notch.

const path = require('node:path')
const { dataDir } = require('../../notch/claude/dados.js')

/**
 * @param {string} [data] pasta de dados (padrão: dataDir())
 */
function notchPaths(data = dataDir()) {
  const claude = path.join(data, 'claude')
  return {
    data,
    claude,
    requests: path.join(claude, 'pedidos'),
    answers: path.join(claude, 'respostas'),
    limit: path.join(data, 'claude-limite.json'),
    heartbeat: path.join(data, 'notch2.vivo'),
    config: path.join(data, 'config.json'),
    gameFlag: path.join(data, 'modo-jogo.ativo'),
    log: path.join(data, 'notch-linux.log'),
    pid: path.join(data, 'notch-linux.pid'),
    userData: path.join(data, 'electron'),
  }
}

module.exports = { notchPaths }
