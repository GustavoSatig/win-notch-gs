// Resumo do note numa consulta só (GET /api/summary?since=<etag>&c=<id da página>): estado, números do PC, texto e arquivo que o PC deixou, tudo junto.
// A consulta segura até `holdMs` (20 s) enquanto nada muda; pedido do Claude, texto, arquivo, notch aberto/fechado e Modo Jogo voltam na hora
// (conferidos a cada `checkMs`, só enquanto há alguém esperando). Os números do PC (CPU, RAM, bateria, volume) são lidos no máximo a cada `pcEveryMs` (5 s):
// uma mudança só neles também acorda a consulta, mas nunca antes disso. Cada formato é o da rota de hoje (/api/state, /api/pc, /api/clipboard, /api/outbox),
// que continuam valendo para a PWA com ponte antiga. Nada do resumo vai ao log.
// Sem `since` (1ª consulta, volta do segundo plano) responde NA HORA com o último número do PC que a ponte já tem (ou `pc: null`): esperar o host custava até 5 s.
// O número novo chega na consulta seguinte, que já sai com etag e volta assim que o host responder.
// Quantas consultas um aparelho pode ter abertas: sem `c` (app antigo), uma (a segunda volta 429). Com `c` (8 hex, o id da página):
// a mesma página troca a consulta antiga pela nova (a antiga termina com 204) e páginas diferentes convivem, até 2 por aparelho.
// Nenhum temporizador fica vivo sem ninguém esperando, nem depois de `shutdown()`.
const crypto = require('crypto');

const HOLD_MS = 20 * 1000;
const CHECK_MS = 500;
const PC_EVERY_MS = 5 * 1000;
/** Número do PC mais velho que isto não vai na resposta rápida (melhor `pc: null` do que bateria de um minuto atrás) */
const PC_STALE_MS = 60 * 1000;
/** Consultas abertas na ponte inteira (o espelho tem o mesmo teto) */
const OPEN_MAX = 10;
/** Consultas abertas de um aparelho com `c` diferentes */
const PER_DEVICE_MAX = 2;
const ETAG_RE = /^[0-9a-f]{16}$/;
const PAGE_RE = /^[0-9a-f]{8}$/;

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
  /** @type {Map<string, Set<{ c: string | null, replaced: boolean, aborted: boolean, release: () => void }>>} aparelho -> consultas abertas */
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

  /**
   * Monta o resumo. `fast` = não espera o host: dispara a leitura dos números do PC em segundo plano e responde com o último dado
   * (ou `pc: null` se não há nenhum, ou se é velho demais)
   */
  async function build(fast) {
    if (fast) void refreshPc().catch(() => {});
    else await refreshPc();
    const events = readEvents();
    let pc = pcCache ? pcCache.value : { pc: null, problem: 'host', claude: { accounts: [] } };
    if (fast && (!pcCache || now() - pcCache.at > PC_STALE_MS)) pc = null;
    const body = { state: events.state, pc, clipboard: events.clipboard, outbox: events.outbox };
    const etag = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16);
    return { etag, ...body };
  }

  const wake = () => {
    for (const w of [...waiters]) w();
  };

  /** Quantas consultas há abertas na ponte inteira */
  const total = () => {
    let n = 0;
    for (const list of open.values()) n += list.size;
    return n;
  };

  /**
   * Aceita uma consulta nova. Mesma página (`c` igual) troca a antiga; sem `c` só uma por aparelho; com `c` até PER_DEVICE_MAX.
   * null = recusada (o chamador responde 429)
   */
  function admit(deviceId, c) {
    let list = open.get(deviceId);
    if (!list) {
      list = new Set();
      open.set(deviceId, list);
    }
    if (c) {
      for (const old of [...list]) {
        if (old.c !== c) continue;
        old.replaced = true;
        list.delete(old);
        old.release();
      }
    }
    if (list.size >= (c ? PER_DEVICE_MAX : 1) || total() >= OPEN_MAX) {
      if (list.size === 0) open.delete(deviceId);
      return null;
    }
    const entry = { c, replaced: false, aborted: false, release: () => {} };
    list.add(entry);
    return entry;
  }

  function leave(deviceId, entry) {
    const list = open.get(deviceId);
    if (!list) return;
    list.delete(entry);
    if (list.size === 0) open.delete(deviceId);
  }

  /** Espera `ms` ou até alguém acordar (mudança, troca da consulta, conexão que caiu, ponte encerrando); o temporizador morre junto */
  function sleepFor(entry, ms) {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        waiters.delete(done);
        entry.release = () => {};
        resolve(undefined);
      };
      const timer = setTimeout(done, Math.max(1, ms));
      waiters.add(done);
      entry.release = done;
    });
  }

  return {
    /**
     * GET /api/summary?since=<etag>&c=<id>. Sem `since` (ou com um que já mudou) responde na hora; com o etag igual segura até holdMs e responde de qualquer jeito.
     * Devolve null quando o aparelho já tem consultas demais ou a ponte tem demais (o chamador responde 429) e `{ replaced: true }` quando uma consulta
     * mais nova da mesma página tomou o lugar desta (o chamador responde 204).
     * @param {string} deviceId @param {{ since?: string, c?: string }} query @param {{ onAbort?: (fn: () => void) => void }} [conn]
     */
    async poll(deviceId, query = {}, conn = {}) {
      if (closed) return null;
      const c = typeof query.c === 'string' && PAGE_RE.test(query.c) ? query.c : null;
      const entry = admit(deviceId, c);
      if (!entry) return null;
      try {
        // registrado já na entrada: a conexão que cai durante a leitura também solta a consulta
        conn.onAbort?.(() => {
          entry.aborted = true;
          entry.release();
        });
        const since = typeof query.since === 'string' && ETAG_RE.test(query.since) ? query.since : null;
        let snap = await build(!since);
        if (entry.replaced) return { replaced: true };
        if (!since || snap.etag !== since || entry.aborted) return snap;
        const until = now() + holdMs;
        while (!entry.aborted && !entry.replaced && !closed && now() < until) {
          await sleepFor(entry, Math.min(checkMs, until - now()));
          if (entry.aborted || entry.replaced || closed) break;
          snap = await build(false);
          if (snap.etag !== since) return snap;
        }
        return entry.replaced ? { replaced: true } : snap;
      } finally {
        leave(deviceId, entry);
      }
    },
    /** Quantos aparelhos esperam agora (teste) */
    waiting: () => open.size,
    /** Quantos temporizadores de espera estão vivos (teste: tem de ser 0 sem ninguém esperando) */
    timers: () => waiters.size,
    /** Ponte encerrando: solta quem espera */
    shutdown() {
      closed = true;
      wake();
    },
  };
}

module.exports = { createSummary, HOLD_MS, CHECK_MS, PC_EVERY_MS, PC_STALE_MS, OPEN_MAX, PER_DEVICE_MAX };
