// Log da ponte: uma linha por evento, ~100 KB no máximo (passou disso, guarda só a metade final).
// Regra: nunca escrever código de pareamento, token, hash, conteúdo de pedido do Claude nem o nome da tailnet.
// Só tipo de evento, códigos de status e contagens.
const fs = require('fs');

const MAX_BYTES = 100 * 1024;

/**
 * @param {string} file
 * @param {{ max?: number, now?: () => Date }} [opcoes]
 */
function createLog(file, opcoes = {}) {
  const max = opcoes.max || MAX_BYTES;
  const now = opcoes.now || (() => new Date());
  /** @param {string} msg */
  function write(msg) {
    try {
      const linha = `${now().toISOString()} ${String(msg).replace(/[\r\n]+/g, ' ').slice(0, 300)}\n`;
      fs.appendFileSync(file, linha);
      if (fs.statSync(file).size > max) {
        const texto = fs.readFileSync(file, 'utf8');
        const metade = texto.slice(Math.floor(texto.length / 2));
        const inicio = metade.indexOf('\n');
        fs.writeFileSync(file, inicio >= 0 ? metade.slice(inicio + 1) : metade);
      }
    } catch {
      // log é só diagnóstico: nunca derruba a ponte
    }
  }
  return write;
}

module.exports = { createLog, MAX_BYTES };
