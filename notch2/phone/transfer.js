// Área de transferência entre o PC e o celular (CONTRATOS §9, "Área de transferência"). Só texto, só por botão, nunca automático.
//   PC -> celular: o host grava celular\area\para-celular.json; a ponte lê no tick, guarda SÓ NA MEMÓRIA (2 min, uso único), apaga o arquivo e manda
//     o push { t: 'clip' } (nunca o texto). O celular consulta GET /api/clipboard (só id e tamanho) e pega com POST /api/clipboard/take.
//   celular -> PC: POST /api/clipboard { text } vira celular\area\para-pc-<id>.json; o host põe na área de transferência do Windows e responde com
//     resposta-<id>.json; a ponte espera até 3 s.
// O texto nunca vai a log, a estado.json nem a push. Arquivo de passagem vive menos de 1 s e é apagado por quem lê; a pasta é esvaziada ao abrir e ao fechar.
// A ponte não decide nada do sistema: quem mexe na área de transferência é o host (phone-transfer.ps1).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('./auth');

/** Tamanho máximo do texto, em unidades UTF-16 (o `length` do JavaScript e do .NET) */
const TEXT_MAX = 20000;
/** Corpo máximo de POST /api/clipboard (as outras rotas ficam em 4 KB): 20 000 caracteres de 3 bytes cabem com folga */
const BODY_MAX_CLIPBOARD = 96 * 1024;
/** Quanto tempo o texto do PC espera o celular pegar */
const ITEM_TTL_MS = 2 * 60 * 1000;
const NAME_MAX = 40;
/** Quanto a ponte espera a resposta do host ao texto vindo do celular */
const ANSWER_WAIT_MS = 3000;
const POLL_MS = 100;
/** Limite do celular -> PC: 10 envios em 1 min (recusar não conta) */
const RATE_MAX = 10;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_IN_FLIGHT = 2;
/** Por quanto tempo o estado "levado" ou "venceu" fica em estado.json (o host lê na hora e guarda o que viu) */
const OUT_KEEP_MS = 60 * 1000;
const ID_RE = /^[0-9a-f]{16}$/;
const OUT_FILE = 'para-celular.json';
/** Os arquivos desta fase na pasta: o final, o temporário do host (`.tmp`) e o da ponte (`.json.<pid>.tmp`, do writeJsonAtomic) */
const OWN_FILE_RE = /^(para-celular|para-pc-[0-9a-f]{16}|resposta-[0-9a-f]{16})\.(json(\.(\d+\.)?tmp)?|tmp)$/;
const ANSWER_ERRORS = ['fechado', 'falhou'];

const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isDir = (dir) => {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
};

/**
 * Texto aceito: string, sem NUL, `\r\n` vira `\n`, não vazio (só espaço também é vazio) e até TEXT_MAX caracteres.
 * @param {unknown} value
 * @returns {{ ok: true, text: string } | { ok: false, error: 'texto' }}
 */
function validateText(value) {
  if (typeof value !== 'string' || value.includes('\u0000')) return { ok: false, error: 'texto' };
  const text = value.replace(/\r\n/g, '\n');
  if (text.trim().length === 0 || text.length > TEXT_MAX) return { ok: false, error: 'texto' };
  return { ok: true, text };
}

/** Nome do aparelho para o host: sem caracteres de controle, espaços juntos, até NAME_MAX */
function cleanDevice(value) {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s{2,}/g, ' ').trim() : '';
  return text.length > NAME_MAX ? text.slice(0, NAME_MAX).trimEnd() : text;
}

/** Lê um arquivo de passagem do host: arquivo comum (nunca link), até BODY_MAX_CLIPBOARD + folga; apaga sempre. null = não existe, link, grande ou ilegível */
function takeFile(file) {
  let text = null;
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile() && !stat.isSymbolicLink() && stat.size <= BODY_MAX_CLIPBOARD + 4096) text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // fica para o próximo tick
  }
  return text;
}

/**
 * @param {{ paths: { area: string }, now?: () => number, log?: (msg: string) => void, isAlive: () => boolean, push?: { pusher: { broadcast: (payload: object, options?: object) => Promise<number> }, store: { list: () => unknown[] } } | null, waitMs?: number, pollMs?: number, sleep?: (ms: number) => Promise<void>, newId?: () => string, ttlMs?: number }} opcoes
 * `waitMs`, `pollMs`, `sleep`, `newId` e `ttlMs` só os testes trocam.
 */
function createTransfer({ paths, now = Date.now, log = () => {}, isAlive, push = null, waitMs = ANSWER_WAIT_MS, pollMs = POLL_MS, sleep = sleepReal, newId = () => crypto.randomBytes(8).toString('hex'), ttlMs = ITEM_TTL_MS }) {
  /** O texto que o PC mandou e espera o celular: { id, text, createdAt, expiresAt } (ms). Só na memória */
  let item = null;
  /** O que estado.json mostra: { id, state: 'waiting' | 'taken' | 'expired', by, at } */
  let out = null;
  /** @type {number[]} */
  const stamps = [];
  let inFlight = 0;
  /** @type {Set<Promise<unknown>>} */
  const jobs = new Set();

  const expire = () => {
    if (item && now() >= item.expiresAt) {
      out = { id: item.id, state: 'expired', by: null, at: now() };
      item = null;
    }
    if (out && out.state !== 'waiting' && now() - out.at > OUT_KEEP_MS) out = null;
  };

  /** Esvazia a subpasta: só os nomes que esta fase usa, só arquivo comum (nunca entra em pasta nem segue link) */
  function clearFolder() {
    try {
      for (const name of fs.readdirSync(paths.area)) {
        if (!OWN_FILE_RE.test(name)) continue;
        try {
          fs.rmSync(path.join(paths.area, name), { force: true });
        } catch {
          // segue
        }
      }
    } catch {
      // sem a pasta: o host não ligou a área
    }
  }

  /** Lê o texto que o host deixou (para-celular.json), guarda na memória e avisa o celular por push (sem conteúdo) */
  function ingest() {
    if (!isDir(paths.area)) return;
    const text = takeFile(path.join(paths.area, OUT_FILE));
    if (text === null) return;
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      return log('área: arquivo do host ilegível: ignorado');
    }
    const checked = raw && typeof raw === 'object' ? validateText(raw.text) : { ok: false };
    const created = Date.parse(raw && raw.createdAt);
    const expires = Date.parse(raw && raw.expiresAt);
    const t = now();
    if (!raw || raw.v !== 1 || typeof raw.id !== 'string' || !ID_RE.test(raw.id) || !checked.ok || !(expires > t)) return log('área: arquivo do host recusado');
    item = { id: raw.id, text: checked.text, createdAt: Number.isFinite(created) && created <= t ? created : t, expiresAt: Math.min(expires, t + ttlMs) };
    out = { id: item.id, state: 'waiting', by: null, at: t };
    const devices = push ? push.store.list().length : 0;
    if (devices === 0) return log('área: texto do PC guardado (sem aviso: nenhum aparelho inscrito)');
    const job = push.pusher
      .broadcast({ t: 'clip' }, { ttl: Math.ceil(ttlMs / 1000), urgency: 'high' })
      .then((count) => log(`área: texto do PC guardado, aviso enviado a ${count} aparelho(s)`))
      .catch(() => log('área: aviso do texto do PC falhou'))
      .finally(() => jobs.delete(job));
    jobs.add(job);
  }

  return {
    /** Chamada a cada tick da ponte (1 s): vence o prazo e lê o que o host deixou */
    tick() {
      expire();
      ingest();
    },

    /** GET /api/clipboard -> { id, length, createdAt } ou null (nada esperando). Nunca o texto */
    peek() {
      expire();
      return item ? { id: item.id, length: item.text.length, createdAt: new Date(item.createdAt).toISOString() } : null;
    },

    /**
     * POST /api/clipboard/take { id } -> { status: 200, body: { text } } e apaga (uso único), ou { status: 410, body: { error: 'sumiu' } }
     * @param {unknown} body @param {{ name: string }} device
     */
    take(body, device) {
      expire();
      const id = body && typeof body === 'object' ? /** @type {Record<string, unknown>} */ (body).id : undefined;
      if (typeof id !== 'string' || !ID_RE.test(id)) return { status: 400, body: { error: 'pedido' } };
      if (!item || item.id !== id) return { status: 410, body: { error: 'sumiu' } };
      const text = item.text;
      out = { id: item.id, state: 'taken', by: cleanDevice(device && device.name) || 'Celular', at: now() };
      item = null;
      log('área: levada pelo celular');
      return { status: 200, body: { text } };
    },

    /**
     * POST /api/clipboard { text } (celular -> PC). Devolve { status, body }:
     * 400 texto · 409 fechado | desligada | falhou · 429 limite · 504 sem-resposta · 200 { ok: true }
     * @param {unknown} body @param {{ name: string }} device
     */
    async receive(body, device) {
      const checked = validateText(body && typeof body === 'object' ? /** @type {Record<string, unknown>} */ (body).text : undefined);
      if (!checked.ok) return { status: 400, body: { error: 'texto' } };
      if (!isAlive()) return { status: 409, body: { error: 'fechado' } };
      if (!isDir(paths.area)) return { status: 409, body: { error: 'desligada' } };
      const t = now();
      while (stamps.length && stamps[0] <= t - RATE_WINDOW_MS) stamps.shift();
      if (stamps.length >= RATE_MAX || inFlight >= MAX_IN_FLIGHT) return { status: 429, body: { error: 'limite' } };
      stamps.push(t);
      inFlight++;
      const id = newId();
      const file = path.join(paths.area, `para-pc-${id}.json`);
      const answerFile = path.join(paths.area, `resposta-${id}.json`);
      try {
        try {
          writeJsonAtomic(file, { v: 1, id, text: checked.text, device: cleanDevice(device && device.name) || 'Celular' });
        } catch {
          return { status: 409, body: { error: 'desligada' } };
        }
        const tries = Math.max(1, Math.ceil(waitMs / pollMs));
        for (let i = 0; i <= tries; i++) {
          const answerText = takeFile(answerFile);
          if (answerText !== null) {
            let answer = null;
            try {
              answer = JSON.parse(answerText);
            } catch {
              // resposta ilegível: tratada como falha
            }
            if (!answer || answer.v !== 1 || answer.id !== id || typeof answer.ok !== 'boolean') return { status: 409, body: { error: 'falhou' } };
            if (answer.ok) {
              log('área: recebida do celular');
              return { status: 200, body: { ok: true } };
            }
            return { status: 409, body: { error: ANSWER_ERRORS.includes(answer.erro) ? answer.erro : 'falhou' } };
          }
          if (i < tries) await sleep(pollMs);
        }
        fs.rmSync(file, { force: true }); // sem resposta: o pedido não deve rodar depois
        log('área: o host não respondeu');
        return { status: 504, body: { error: 'sem-resposta' } };
      } finally {
        inFlight--;
        try {
          fs.rmSync(answerFile, { force: true });
        } catch {
          // segue
        }
      }
    },

    /** O que entra em estado.json (`transfer.out`): sem texto, só id, estado e o nome do aparelho que levou */
    state() {
      expire();
      return out ? { id: out.id, kind: 'clip', state: out.state, by: out.by } : null;
    },

    /** Ao abrir e ao fechar a ponte: tira da pasta o que sobrou (o texto na memória some junto com o processo) */
    clearFolder,
    shutdown() {
      item = null;
      out = null;
      clearFolder();
    },
    /** Espera os avisos em andamento (teste) */
    async idle() {
      await Promise.all([...jobs]);
    },
  };
}

module.exports = { createTransfer, validateText, cleanDevice, TEXT_MAX, BODY_MAX_CLIPBOARD, ITEM_TTL_MS, ANSWER_WAIT_MS, RATE_MAX, RATE_WINDOW_MS, OUT_KEEP_MS };
