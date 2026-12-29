// Arquivo da ponte (aparelhos.json, push.json) que abre sem erro mas tem conteúdo inválido (JSON quebrado, formato que não é o nosso).
// Enquanto isso a lista fica "não confiável": nada é gravado nem podado por cima. Se o MESMO conteúdo inválido se repete por 60 s, a ponte guarda
// uma cópia em <arquivo>.ilegivel e recomeça vazia (sem isso a ponte ficaria travada para sempre). Erro ao ler (arquivo preso) NÃO entra aqui:
// só espera e tenta de novo. O log leva só o evento: nunca o conteúdo do arquivo.
const crypto = require('crypto');
const fs = require('fs');

const UNREADABLE_WAIT_MS = 60 * 1000;

/**
 * @param {{ file: string, label: string, now?: () => number, log?: (msg: string) => void, waitMs?: number }} opcoes `label` = como o log chama a lista ("lista de aparelhos")
 */
function createUnreadableWatch({ file, label, now = Date.now, log = () => {}, waitMs = UNREADABLE_WAIT_MS }) {
  let digest = '';
  let since = 0;
  /** Conteúdo (resumo) que já foi copiado: não copia nem registra de novo */
  let copied = '';
  return {
    /** Leu bem (ou o arquivo não existe): esquece o que vinha contando */
    ok() {
      digest = '';
      copied = '';
      since = 0;
    },
    /**
     * O arquivo abriu sem erro mas o conteúdo (`text`) é inválido. true = o mesmo conteúdo já dura `waitMs` e a cópia .ilegivel está feita:
     * a lista pode recomeçar vazia. false = ainda esperando (ou a cópia não saiu: tenta de novo na próxima).
     */
    invalid(text) {
      const d = crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
      const t = now();
      if (d !== digest) {
        digest = d;
        since = t;
        return false;
      }
      if (copied === d) return true;
      if (t - since < waitMs) return false;
      try {
        fs.copyFileSync(file, `${file}.ilegivel`);
      } catch {
        return false;
      }
      copied = d;
      log(`${label} ilegível por 60 s: guardei uma cópia em .ilegivel e recomecei vazia`);
      return true;
    },
  };
}

module.exports = { createUnreadableWatch, UNREADABLE_WAIT_MS };
