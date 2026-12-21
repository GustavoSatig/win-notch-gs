// Resumo do note numa consulta só (GET /api/summary?since=<etag>): estado, números do PC, texto e arquivo que o PC deixou, tudo junto.
// A consulta segura até `holdMs` (20 s) enquanto nada muda; pedido do Claude, texto, arquivo, notch aberto/fechado e Modo Jogo voltam na hora
// (conferidos a cada `checkMs`, só enquanto há alguém esperando). Os números do PC (CPU, RAM, bateria, volume) são lidos no máximo a cada `pcEveryMs` (5 s):
// uma mudança só neles também acorda a consulta, mas nunca antes disso. Cada formato é o da rota de hoje (/api/state, /api/pc, /api/clipboard, /api/outbox),
// que continuam valendo para a PWA com ponte antiga. Uma consulta por aparelho (a segunda volta 429). Nada do resumo vai ao log.
const crypto = require('crypto');

const HOLD_MS = 20 * 1000;
const CHECK_MS = 500;
const PC_EVERY_MS = 5 * 1000;
/** Consultas abertas na ponte inteira (o espelho tem o mesmo teto) */
const OPEN_MAX = 10;
const ETAG_RE = /^[0-9a-f]{16}$/;

/**
 * @param {{ now?: () => number, readState: () => any, peekClip: () => any, listOutbox: () => any, pcState: () => Promise<any>, holdMs?: number, checkMs?: number, pcEveryMs?: number }} opcoes
 * `readState` lê o estado do notch e das sessões (state.js), `peekClip` e `listOutbox` vêm da área de transferência e do outbox, `pcState` é o `/api/pc` (já com cache de 2 s no host).
 */
function createSummary({ now = Date.now, readState, peekClip, listOutbox, pcState, holdMs = HOLD_MS, checkMs = CHECK_MS, pcEveryMs = PC_EVERY_MS }) {
  /** Estado, texto e arquivo lidos há pouco: vários aparelhos esperando leem uma vez só por batida */
  /** @type {{ at: number, value: { state: any, clipboard: any, outbox: any } } | null} */
  let eventsCache = null;
  /** Último número do PC lido ({ at, value }) e a leitura em andamento */
  /** @type {{ at: number, value: any } | null} */
  let pcCache = null;
  /** @type {Promise<void> | null} */
  let pcPending = null;
  /** @type {Map<string, number>} aparelho -> consultas abertas */
  const open = new Map();
  /** @type {Set<() => void>} */
  const waiters = new Set();
  let closed = false;

  function readEvents() {
    const t = now();
    if (eventsCache && t >= eventsCache.at && t - eventsCache.at < checkMs / 2) return eventsCache.value;
    let clipboard = null;
    let outbox = { items: [] };
    try {
      clipboard = peekClip() || null;
    } catch {
      // sem a área de transferência: segue sem ela
    }
    try {
      outbox = listOutbox() || { items: [] };
    } catch {
      // sem a lista de arquivos: segue vazia
    }
    const value = { state: readState(), clipboard, outbox };
    eventsCache = { at: t, value };
    return value;
  }

  /** Lê os números do PC se a última leitura tem `pcEveryMs` ou mais (ou nunca houve); quem chega junto espera a mesma leitura */
  async function refreshPc() {
    const t = now();
    if (pcCache && t >= pcCache.at && t - pcCache.at < pcEveryMs) return;
    if (!pcPending) {
      pcPending = (async () => {
        let value;
        try {
          value = await pcState();
        } catch {
          value = { pc: null, problem: 'host', claude: { accounts: [] } };
        }
        pcCache = { at: now(), value };
      })().finally(() => {
        pcPending = null;
      });
    }
    await pcPending;
  }

  async function build() {
    await refreshPc();
    const events = readEvents();
    const pc = pcCache ? pcCache.value : { pc: null, problem: 'host', claude: { accounts: [] } };
    const body = { state: events.state, pc, clipboard: events.clipboard, outbox: events.outbox };
    const etag = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16);
    return { etag, ...body };
  }

  const wake = () => {
    for (const w of [...waiters]) w();
  };

  return {
    /**
     * GET /api/summary?since=<etag>. Sem `since` (ou com um que já mudou) responde na hora; com o etag igual segura até holdMs e responde de qualquer jeito.
     * Devolve null quando este aparelho já tem uma consulta aberta ou a ponte tem consultas demais (o chamador responde 429).
     * @param {string} deviceId @param {{ since?: string }} query @param {{ onAbort?: (fn: () => void) => void }} [conn]
     */
    async poll(deviceId, query = {}, conn = {}) {
      if (closed) return null;
      if ((open.get(deviceId) || 0) >= 1) return null;
      let total = 0;
      for (const n of open.values()) total += n;
      if (total >= OPEN_MAX) return null;
      open.set(deviceId, 1);
      try {
        const since = typeof query.since === 'string' && ETAG_RE.test(query.since) ? query.since : null;
        let snap = await build();
        if (!since || snap.etag !== since) return snap;
        const until = now() + holdMs;
        let aborted = false;
        conn.onAbort?.(() => {
          aborted = true;
          wake();
        });
        while (!aborted && !closed && now() < until) {
          await new Promise((resolve) => {
            const done = () => {
              clearTimeout(timer);
              waiters.delete(done);
              resolve(undefined);
            };
            const timer = setTimeout(done, Math.max(1, Math.min(checkMs, until - now())));
            waiters.add(done);
          });
          if (aborted || closed) break;
          snap = await build();
          if (snap.etag !== since) return snap;
        }
        return snap;
      } finally {
        open.delete(deviceId);
      }
    },
    /** Quantos aparelhos esperam agora (teste) */
    waiting: () => open.size,
    /** Ponte encerrando: solta quem espera */
    shutdown() {
      closed = true;
      wake();
    },
  };
}

module.exports = { createSummary, HOLD_MS, CHECK_MS, PC_EVERY_MS, OPEN_MAX };
