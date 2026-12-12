// Mandar link e arquivo do celular para o PC (Compartilhar do Android). A ponte só valida e grava em <dados>\celular\recebidos\; quem
// confere de novo, dá o nome final, move para Downloads\Do celular e mostra o cartão é o host (phone-inbox.ps1).
//   POST /api/inbox/link  { url }                  -> recebidos\<id>.json { v, kind: 'link', id, url, device }
//   POST /api/inbox/start { name, size, type? }    -> { uploadId, max } (vence em 2 min se os bytes não chegarem)
//   POST /api/inbox/<uploadId>  (corpo cru)        -> recebidos\<id>.part + recebidos\<id>.json { v, kind: 'file', id, name, size, device }
// O host responde por recebidos\<id>.res ({ saved, risky, reason? }); a ponte espera até 10 s e apaga.
// Log: só o evento e o motivo. Nunca nome de arquivo, endereço, domínio nem caminho.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 100 * 1024 * 1024;
const MIN_FREE_BYTES = 1024 * 1024 * 1024; // sobrar pelo menos 1 GB livre
const NAME_MAX = 255;
const URL_MAX = 2048;
const START_TTL_MS = 2 * 60 * 1000;
const IDLE_MS = 30 * 1000; // envio sem dados por tanto tempo é cortado
const TOTAL_MS = 15 * 60 * 1000; // e nenhum envio passa disto
const RESULT_WAIT_MS = 10 * 1000;
const RESULT_POLL_MS = 100;
const ORPHAN_MS = 20 * 60 * 1000;
const CONCURRENT_MAX = 3;
const START_RATE_MAX = 20;
const START_RATE_WINDOW_MS = 10 * 60 * 1000;
const LINK_RATE_MAX = 10;
const LINK_RATE_WINDOW_MS = 60 * 1000;
const LINK_WAIT_MAX = 3; // links esperando resposta no PC (o cartão dura 2 min)
const LINK_CARD_MS = 2 * 60 * 1000;
const UPLOAD_ID_RE = /^[0-9a-f]{32}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

/** Endereço aceito: http/https, até 2048, sem usuário e senha, sem controle nem espaço. Devolve o texto normalizado ou null */
function validateLink(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > URL_MAX || /[\u0000- \u007f]/.test(text)) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (!url.hostname) return null;
  return text;
}

/** Nome mandado pelo celular: texto sem controle, 1 a 255 caracteres (o host limpa e dá o nome final) */
function validateName(value) {
  if (typeof value !== 'string' || !value.length || value.length > NAME_MAX || CONTROL_RE.test(value)) return null;
  return value;
}

/**
 * @param {{ paths: { inbox: string, gameFlag: string }, now?: () => number, log?: (m: string) => void, alive: () => boolean, freeBytes?: (dir: string) => number, idleMs?: number, totalMs?: number, resultWaitMs?: number, pollMs?: number }} opts
 */
function createInbox({ paths, now = Date.now, log = () => {}, alive, freeBytes, idleMs = IDLE_MS, totalMs = TOTAL_MS, resultWaitMs = RESULT_WAIT_MS, pollMs = RESULT_POLL_MS }) {
  /** @type {Map<string, { device: string, name: string, size: number, at: number, running: boolean }>} */
  const starts = new Map();
  /** @type {Map<string, number[]>} */
  const startHits = new Map();
  /** @type {Map<string, number[]>} */
  const linkHits = new Map();
  /** @type {Set<() => void>} */
  const aborts = new Set();

  const free = freeBytes || ((dir) => {
    try {
      const s = fs.statfsSync(dir);
      return Number(s.bavail) * Number(s.bsize);
    } catch {
      return Infinity; // sem como medir: quem decide é o host na hora de mover
    }
  });
  const game = () => fs.existsSync(paths.gameFlag);
  const reply = (status, body) => ({ status, body });

  function limited(map, key, max, windowMs) {
    const t = now();
    const list = (map.get(key) || []).filter((at) => t - at < windowMs);
    if (list.length >= max) {
      map.set(key, list);
      return true;
    }
    list.push(t);
    map.set(key, list);
    return false;
  }

  function ensureDir() {
    fs.mkdirSync(paths.inbox, { recursive: true });
  }

  function writeJson(id, data) {
    const tmp = path.join(paths.inbox, `${id}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, path.join(paths.inbox, `${id}.json`));
  }

  function removeQuiet(file) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // fica para a varredura
    }
  }

  return {
    /** POST /api/inbox/link { url } */
    link(device, data) {
      const url = validateLink(data && data.url);
      if (!url) return { ...reply(400, { error: 'url' }), event: 'link recusado (url)' };
      if (!alive()) return { ...reply(409, { error: 'fechado' }), event: 'link recusado (fechado)' };
      if (game()) return { ...reply(409, { error: 'jogo' }), event: 'link recusado (jogo)' };
      const t = now();
      const waiting = (linkHits.get('all') || []).filter((at) => t - at < LINK_CARD_MS);
      if (waiting.length >= LINK_WAIT_MAX) return { ...reply(409, { error: 'ocupado' }), event: 'link recusado (ocupado)' };
      if (limited(linkHits, device.id, LINK_RATE_MAX, LINK_RATE_WINDOW_MS)) return { ...reply(429, { error: 'limite' }), event: 'link recusado (limite)' };
      try {
        ensureDir();
        const id = crypto.randomBytes(8).toString('hex');
        writeJson(id, { v: 1, kind: 'link', id, url, device: device.id });
      } catch {
        return { ...reply(500, { error: 'interno' }), event: 'link falhou (disco)' };
      }
      linkHits.set('all', [...waiting, t]);
      return { ...reply(202, { shown: true }), event: 'link recebido' };
    },

    /** POST /api/inbox/start { name, size, type? } */
    start(device, data) {
      const name = validateName(data && data.name);
      const size = data && data.size;
      if (!name) return { ...reply(400, { error: 'nome' }), event: 'envio recusado (nome)' };
      if (!Number.isSafeInteger(size) || size < 0) return { ...reply(400, { error: 'tamanho' }), event: 'envio recusado (tamanho)' };
      if (size > MAX_BYTES) return { ...reply(413, { error: 'grande' }), event: 'envio recusado (grande)' };
      if (!alive()) return { ...reply(409, { error: 'fechado' }), event: 'envio recusado (fechado)' };
      if (game()) return { ...reply(409, { error: 'jogo' }), event: 'envio recusado (jogo)' };
      this.sweep();
      if ([...starts.values()].length >= CONCURRENT_MAX) return { ...reply(429, { error: 'limite' }), event: 'envio recusado (muitos ao mesmo tempo)' };
      if (limited(startHits, device.id, START_RATE_MAX, START_RATE_WINDOW_MS)) return { ...reply(429, { error: 'limite' }), event: 'envio recusado (limite)' };
      try {
        ensureDir();
      } catch {
        return { ...reply(500, { error: 'interno' }), event: 'envio falhou (disco)' };
      }
      if (free(paths.inbox) - size < MIN_FREE_BYTES) return { ...reply(409, { error: 'espaco' }), event: 'envio recusado (espaço)' };
      const uploadId = crypto.randomBytes(16).toString('hex');
      starts.set(uploadId, { device: device.id, name, size, at: now(), running: false });
      return { ...reply(200, { uploadId, max: MAX_BYTES }), event: 'envio aberto' };
    },

    /**
     * POST /api/inbox/<uploadId>: grava o corpo cru em recebidos\<id>.part e espera o host (até 10 s).
     * @param {import('http').IncomingMessage} req
     */
    upload(device, uploadId, req) {
      return new Promise((resolve) => {
        const entry = UPLOAD_ID_RE.test(uploadId) ? starts.get(uploadId) : undefined;
        const finish = (status, body, event) => resolve({ status, body, event });
        if (!entry || entry.device !== device.id || entry.running || now() - entry.at > START_TTL_MS) {
          req.resume();
          return finish(404, { error: 'envio' }, 'envio recusado (id)');
        }
        if (!alive()) return (req.resume(), starts.delete(uploadId), finish(409, { error: 'fechado' }, 'envio recusado (fechado)'));
        if (game()) return (req.resume(), starts.delete(uploadId), finish(409, { error: 'jogo' }, 'envio recusado (jogo)'));
        const declared = req.headers['content-length'];
        if (declared === undefined || !/^\d+$/.test(String(declared)) || Number(declared) !== entry.size) {
          req.resume();
          starts.delete(uploadId);
          return finish(400, { error: 'tamanho' }, 'envio recusado (tamanho)');
        }
        entry.running = true;
        const id = uploadId;
        const part = path.join(paths.inbox, `${id}.part`);
        let out;
        try {
          out = fs.createWriteStream(part, { fd: fs.openSync(part, 'wx') }); // wx: nunca sobrescreve (o erro sai já, não no meio do envio)
        } catch {
          starts.delete(uploadId);
          req.resume();
          return finish(500, { error: 'interno' }, 'envio falhou (disco)');
        }
        let received = 0;
        let done = false;
        let idleTimer = null;
        const totalTimer = setTimeout(() => fail(408, 'tempo', 'envio cortado (tempo total)'), totalMs);
        const abort = () => fail(499, 'cancelado', 'envio cancelado');
        aborts.add(abort);
        const armIdle = () => {
          clearTimeout(idleTimer);
          idleTimer = setTimeout(() => fail(408, 'tempo', 'envio cortado (sem dados)'), idleMs);
        };
        function cleanup() {
          clearTimeout(idleTimer);
          clearTimeout(totalTimer);
          aborts.delete(abort);
          starts.delete(uploadId);
        }
        function fail(status, error, event) {
          if (done) return;
          done = true;
          cleanup();
          req.unpipe();
          out.destroy();
          removeQuiet(part);
          req.resume();
          finish(status, { error }, event);
        }
        armIdle();
        req.on('data', (chunk) => {
          if (done) return;
          armIdle();
          received += chunk.length;
          if (received > entry.size) return fail(400, 'tamanho', 'envio cortado (passou do tamanho)');
          if (!out.write(chunk)) {
            req.pause();
            out.once('drain', () => req.resume());
          }
        });
        req.on('aborted', () => fail(499, 'cancelado', 'envio cancelado (celular)'));
        req.on('error', () => fail(499, 'cancelado', 'envio cancelado (celular)'));
        out.on('error', () => fail(500, 'interno', 'envio falhou (disco)'));
        req.on('end', () => {
          if (done) return;
          if (received !== entry.size) return fail(400, 'tamanho', 'envio recusado (tamanho menor)');
          out.end(() => {
            if (done) return;
            done = true;
            cleanup();
            try {
              writeJson(id, { v: 1, kind: 'file', id, name: entry.name, size: entry.size, device: device.id });
            } catch {
              removeQuiet(part);
              return finish(500, { error: 'interno' }, 'envio falhou (disco)');
            }
            const resFile = path.join(paths.inbox, `${id}.res`);
            const deadline = now() + resultWaitMs;
            const poll = () => {
              let result = null;
              try {
                result = JSON.parse(fs.readFileSync(resFile, 'utf8'));
              } catch {
                // ainda não
              }
              if (result && typeof result === 'object') {
                removeQuiet(resFile);
                if (result.saved === true) return finish(200, { saved: true, risky: result.risky === true }, 'arquivo recebido');
                return finish(409, { saved: false, error: typeof result.reason === 'string' && /^[a-z-]{1,20}$/.test(result.reason) ? result.reason : 'falhou' }, 'arquivo recusado pelo PC');
              }
              if (now() >= deadline) return finish(202, { saved: false }, 'arquivo sem resposta do PC');
              setTimeout(poll, pollMs).unref?.();
            };
            poll();
          });
        });
      });
    },

    /** Apaga envio vencido e .part/.res órfão (mais de 20 min) */
    sweep() {
      const t = now();
      for (const [id, entry] of starts) if (!entry.running && t - entry.at > START_TTL_MS) starts.delete(id);
      let names = [];
      try {
        names = fs.readdirSync(paths.inbox);
      } catch {
        return;
      }
      for (const name of names) {
        if (!/\.(part|res|tmp)$/.test(name)) continue;
        const id = name.replace(/\.[a-z]+$/, '');
        if (starts.get(id) && starts.get(id).running) continue;
        const file = path.join(paths.inbox, name);
        try {
          if (Date.now() - fs.statSync(file).mtimeMs > ORPHAN_MS) fs.rmSync(file, { force: true });
        } catch {
          // já era
        }
      }
    },

    /** Esvazia a pasta (ao abrir e ao fechar a ponte) */
    clear() {
      try {
        for (const name of fs.readdirSync(paths.inbox)) removeQuiet(path.join(paths.inbox, name));
      } catch {
        // pasta ainda não existe
      }
    },

    /** Corta os envios em andamento (a ponte vai sair) */
    shutdown() {
      for (const abort of [...aborts]) abort();
      this.clear();
    },
  };
}

module.exports = { createInbox, validateLink, validateName, MAX_BYTES, MIN_FREE_BYTES, LINK_WAIT_MAX, UPLOAD_ID_RE };
