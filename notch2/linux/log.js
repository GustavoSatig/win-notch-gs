// @ts-check
'use strict'
// Log do host: uma linha por evento, com data. Gira em 1 MB (o arquivo velho vira .1). Nunca derruba o host.

const fs = require('node:fs')

const MAX_BYTES = 1024 * 1024

/**
 * @param {string} file
 * @param {{ maxBytes?: number, now?: () => Date }} [options]
 */
function createLog(file, { maxBytes = MAX_BYTES, now = () => new Date() } = {}) {
  /** @type {Set<string>} */
  const seen = new Set()

  /** @param {string} message */
  function log(message) {
    try {
      try {
        if (fs.statSync(file).size > maxBytes) fs.renameSync(file, file + '.1')
      } catch {}
      fs.mkdirSync(require('node:path').dirname(file), { recursive: true })
      fs.appendFileSync(file, `${now().toISOString()} ${message}\n`)
    } catch {}
  }

  /** Registra só a primeira vez que a chave aparece (mensagem desconhecida, por exemplo) @param {string} key @param {string} message */
  log.once = (key, message) => {
    if (seen.has(key)) return
    seen.add(key)
    log(message)
  }
  return log
}

module.exports = { createLog }
