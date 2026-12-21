// Ritmo da corrente de quadros da tela (CONTRATOS §9, GET /api/screen/stream). Puro: não captura, não dorme e não abre nada; quem chama (screen.js) diz o que
// aconteceu e pergunta "quanto falta para a próxima captura" e "com que lado e qualidade".
// - Base 200 ms entre capturas (máximo 5 quadros por segundo). Quadro igual ao anterior (SAME) dobra o intervalo, até 1000 ms; quadro que mudou volta ao base.
// - O intervalo nunca é menor que (tempo médio de captura ÷ 0,2): a captura ocupa no máximo uns 20% de um núcleo, só com alguém vendo.
// - Depois de um comando de controle que o capturador aceitou (OKAY) a próxima captura vem logo: max(agora + 60, última + 100) (o ritmo volta ao base quando o quadro mudar).
// - Envio lento (a rede não esvazia o quadro em 2 s) desce a escada 1280×55 → 960×45 → 720×35; depois de 10 envios rápidos sobe um degrau.
// - Economia de dados: teto de 960×45 e no mínimo 333 ms entre capturas.
// O relógio vem de fora (`now` em ms), então os testes não esperam nada.

/** Escada de lado maior e qualidade JPEG, do melhor para o mais leve */
const LADDER = [
  { side: 1280, quality: 55 },
  { side: 960, quality: 45 },
  { side: 720, quality: 35 },
];
const BASE_MS = 200;
const SAME_MAX_MS = 1000;
/** Parte de um núcleo que a captura pode ocupar (0,2 = 20%) */
const CPU_SHARE = 0.2;
const SAVE_MIN_MS = 333;
/** Depois de um comando aceito: espera mínima desde o comando e desde a última captura */
const INPUT_AFTER_MS = 60;
const INPUT_GAP_MS = 100;
/** Envio que passa disto desce um degrau */
const SLOW_SEND_MS = 2000;
const FAST_TO_RISE = 10;
/** Quantas capturas entram na média do tempo de captura */
const CAPTURE_WINDOW = 5;

/**
 * @param {{ baseMs?: number, sameMaxMs?: number, cpuShare?: number, saveMinMs?: number, inputAfterMs?: number, inputGapMs?: number, slowSendMs?: number, fastToRise?: number, save?: boolean }} [options]
 * Só os testes trocam os números (o relógio é o `now` que se passa a cada pergunta).
 */
function createPace(options = {}) {
  const baseMs = options.baseMs ?? BASE_MS;
  const sameMaxMs = options.sameMaxMs ?? SAME_MAX_MS;
  const cpuShare = options.cpuShare ?? CPU_SHARE;
  const saveMinMs = options.saveMinMs ?? SAVE_MIN_MS;
  const inputAfterMs = options.inputAfterMs ?? INPUT_AFTER_MS;
  const inputGapMs = options.inputGapMs ?? INPUT_GAP_MS;
  const slowSendMs = options.slowSendMs ?? SLOW_SEND_MS;
  const fastToRise = options.fastToRise ?? FAST_TO_RISE;
  let save = Boolean(options.save);
  let step = 0; // degrau da escada
  let fast = 0; // envios rápidos seguidos
  let sameMs = baseMs; // intervalo por causa dos quadros iguais
  /** @type {number[]} */
  let captures = [];
  let lastStart = -Infinity;
  let lastEnd = -Infinity;
  /** hora do primeiro comando aceito desde a última captura (null = nenhum) */
  let inputAt = /** @type {number | null} */ (null);

  /** Degrau em uso: a economia de dados nunca fica acima de 960×45 */
  const effective = () => Math.max(step, save ? 1 : 0);
  const avgCapture = () => (captures.length ? captures.reduce((a, b) => a + b, 0) / captures.length : 0);

  return {
    /** Lado e qualidade para o próximo pedido ao capturador */
    params() {
      const i = effective();
      return { side: LADDER[i].side, quality: LADDER[i].quality };
    },
    /** Liga ou desliga a economia de dados (vale já no próximo quadro) */
    setSave(value) {
      save = Boolean(value);
    },
    get save() {
      return save;
    },
    /** Intervalo atual entre o começo de duas capturas (ms) */
    interval() {
      return Math.max(sameMs, save ? saveMinMs : 0, avgCapture() / cpuShare);
    },
    /** A captura começou (pedido mandado ao capturador) */
    started(now) {
      lastStart = now;
      inputAt = null; // o comando que pediu esta captura já foi atendido
    },
    /**
     * A captura terminou. `changed`: veio quadro novo (false = igual ou PC bloqueado). `captureMs`: do pedido à resposta.
     */
    captured(now, { changed, captureMs }) {
      lastEnd = now;
      captures.push(Math.max(0, captureMs));
      if (captures.length > CAPTURE_WINDOW) captures = captures.slice(-CAPTURE_WINDOW);
      sameMs = changed ? baseMs : Math.min(sameMaxMs, sameMs * 2);
    },
    /** O quadro saiu para a rede em `sendMs` ms (da escrita até o sistema aceitar) */
    sent(sendMs) {
      if (sendMs > slowSendMs) {
        fast = 0;
        step = Math.min(LADDER.length - 1, effective() + 1);
        return;
      }
      fast++;
      if (fast >= fastToRise) {
        fast = 0;
        step = Math.max(0, effective() - 1);
      }
    },
    /** O capturador aceitou um comando de controle: a próxima captura sai logo (só o primeiro comando desde a última captura conta) */
    input(now) {
      if (inputAt === null) inputAt = now;
    },
    /** Hora (ms) da próxima captura */
    nextAt() {
      const regular = lastStart + this.interval();
      if (inputAt === null) return regular;
      const afterInput = Math.max(inputAt + inputAfterMs, lastEnd + inputGapMs);
      // o ritmo normal só vale se vier depois do mínimo de espera pelo efeito do comando (senão a captura pegaria a tela de antes)
      return regular >= inputAt + inputAfterMs ? Math.min(regular, afterInput) : afterInput;
    },
    /** Quanto falta para a próxima captura (0 = já pode) */
    wait(now) {
      return Math.max(0, this.nextAt() - now);
    },
  };
}

module.exports = { createPace, LADDER, BASE_MS, SAME_MAX_MS, CPU_SHARE, SAVE_MIN_MS, INPUT_AFTER_MS, INPUT_GAP_MS, SLOW_SEND_MS, FAST_TO_RISE };
