// Pareamento e tokens dos aparelhos.
// - O host gera o código de pareamento (128 bits, 5 min, uso único) e entrega à ponte só o SHA-256 dele (pedido pair-start):
//   o código em si nunca passa por arquivo nem por log.
// - O celular troca o código por um token de 256 bits; aqui só fica o SHA-256 do token (aparelhos.json). Até 5 aparelhos.
// - Gravação atômica (arquivo temporário + rename).
const crypto = require('crypto');
const fs = require('fs');
const { createUnreadableWatch } = require('./ilegivel');

const MAX_DEVICES = 5;
const PAIR_TTL_MS = 5 * 60 * 1000;
const PAIR_ATTEMPTS = 5; // tentativas por janela
const PAIR_WINDOW_MS = 60 * 1000;
const SEEN_EVERY_MS = 60 * 1000; // "visto por último" só grava de minuto em minuto
const NAME_MAX = 40;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const ID_RE = /^[a-f0-9]{16}$/;

/** @param {string} text */
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
/** Código de pareamento: 128 bits (o host faz o mesmo no PowerShell) */
const newCode = () => crypto.randomBytes(16).toString('base64url');
/** Token do aparelho: 256 bits */
const newToken = () => crypto.randomBytes(32).toString('base64url');
const newDeviceId = () => crypto.randomBytes(8).toString('hex');

/** Compara dois hex de mesmo tamanho sem vazar o ponto da diferença */
function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** Nome do aparelho: sem caracteres de controle, até 40 caracteres; vazio vira "Celular" */
function cleanName(raw) {
  const text = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return text.slice(0, NAME_MAX) || 'Celular';
}

/** Grava o JSON por arquivo temporário + rename (leitor nunca vê o arquivo pela metade); tenta de novo se o Windows segurar o destino */
function writeJsonAtomic(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (erro) {
      last = erro;
    }
  }
  try {
    fs.rmSync(tmp, { force: true });
  } catch {
    // já era
  }
  throw last;
}

/**
 * @typedef {{ id: string, name: string, hash: string, createdAt: string, seenAt: string }} Device
 * @param {{ file: string, now?: () => number }} opcoes
 */
function createAuth({ file, now = Date.now, log = () => {}, unreadableWaitMs }) {
  /** @type {Device[]} */
  let devices = [];
  /** A lista veio do disco sem erro (ou o arquivo não existe)? Sem isso nada é gravado nem podado com base nela */
  let trusted = false;
  /** @type {{ codeHash: string, expiresAt: number } | null} */
  let pending = null;
  /** @type {number[]} */
  let attempts = [];
  const iso = (ms) => new Date(ms).toISOString();

  const watch = createUnreadableWatch({ file, label: 'lista de aparelhos', now, log, waitMs: unreadableWaitMs });
  /** Conteúdo do último arquivo que abriu sem erro mas era inválido (null = leu bem, ou nem abriu: arquivo preso só espera) */
  let invalidText = null;

  /** Lê aparelhos.json. Sem o arquivo = lista vazia (ainda não pareou ninguém); outro erro (arquivo preso) ou conteúdo inválido = null: lista não confiável */
  function load() {
    invalidText = null;
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (erro) {
      return erro && erro.code === 'ENOENT' ? [] : null;
    }
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      invalidText = text;
      return null;
    }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.devices)) {
      invalidText = text;
      return null;
    }
    return raw.devices
      .filter((d) => d && ID_RE.test(String(d.id)) && HASH_RE.test(String(d.hash)))
      .slice(0, MAX_DEVICES)
      .map((d) => ({ id: d.id, name: cleanName(d.name), hash: d.hash, createdAt: String(d.createdAt || ''), seenAt: String(d.seenAt || d.createdAt || '') }));
  }
  /** Tenta ler de novo enquanto a lista não é confiável; quem já leu bem não relê (a memória é a verdade). true = pode gravar e podar com base na lista */
  function ready() {
    if (trusted) return true;
    const loaded = load();
    if (loaded) {
      watch.ok();
      devices = loaded;
      trusted = true;
    } else if (invalidText !== null && watch.invalid(invalidText)) {
      // o mesmo conteúdo inválido por 60 s: a cópia ficou em aparelhos.json.ilegivel e a lista recomeça vazia (quem estava pareado precisa parear de novo)
      devices = [];
      try {
        save();
        trusted = true;
      } catch {
        // não deu para gravar agora: tenta de novo no próximo tick
      }
    }
    return trusted;
  }
  function save() {
    writeJsonAtomic(file, { v: 1, devices });
  }
  ready();

  return {
    /** Abre um pareamento (substitui o anterior). expiresAt é limitado a 5 min a partir de agora */
    startPairing(codeHash, expiresAt) {
      if (typeof codeHash !== 'string' || !HASH_RE.test(codeHash)) return false;
      const limit = now() + PAIR_TTL_MS;
      const wanted = Number(expiresAt);
      pending = { codeHash, expiresAt: Number.isFinite(wanted) ? Math.min(wanted, limit) : limit };
      return true;
    },
    cancelPairing() {
      pending = null;
    },
    /** @returns {{ expiresAt: number } | null} pareamento aberto (vencido some aqui) */
    pairing() {
      if (pending && pending.expiresAt <= now()) pending = null;
      return pending ? { expiresAt: pending.expiresAt } : null;
    },
    /**
     * Troca o código por um token. Gasta uma das 5 tentativas por minuto, acertando ou errando.
     * @returns {{ ok: true, token: string, deviceId: string } | { ok: false, error: 'rate' | 'codigo' | 'limite' | 'ocupado' }}
     */
    pair(code, name) {
      const t = now();
      attempts = attempts.filter((x) => t - x < PAIR_WINDOW_MS);
      if (attempts.length >= PAIR_ATTEMPTS) return { ok: false, error: 'rate' };
      attempts.push(t);
      const open = this.pairing();
      if (!open || typeof code !== 'string' || code.length < 8 || code.length > 100 || !pending || !sameHash(sha256(code), pending.codeHash)) {
        return { ok: false, error: 'codigo' };
      }
      if (!ready()) return { ok: false, error: 'ocupado' }; // aparelhos.json ilegível agora: não grava por cima
      if (devices.length >= MAX_DEVICES) return { ok: false, error: 'limite' };
      pending = null; // uso único
      const token = newToken();
      const device = { id: newDeviceId(), name: cleanName(name), hash: sha256(token), createdAt: iso(t), seenAt: iso(t) };
      devices.push(device);
      save();
      return { ok: true, token, deviceId: device.id };
    },
    /** Confere o token do cabeçalho Authorization; devolve o aparelho ou null (revogado, errado, mal formado) */
    check(token) {
      if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
      const hash = sha256(token);
      let found = null;
      for (const d of devices) if (sameHash(d.hash, hash)) found = d;
      if (found && now() - (Date.parse(found.seenAt) || 0) >= SEEN_EVERY_MS) {
        found.seenAt = iso(now());
        try {
          save();
        } catch {
          // sem gravar o "visto": o aparelho continua valendo
        }
      }
      return found ? { id: found.id, name: found.name } : null;
    },
    /** Revoga o aparelho */
    forget(id) {
      if (typeof id !== 'string' || !ID_RE.test(id) || !ready()) return false;
      const before = devices.length;
      devices = devices.filter((d) => d.id !== id);
      if (devices.length === before) return false;
      save();
      return true;
    },
    /** A lista de aparelhos é confiável (leu o arquivo sem erro)? Tenta ler de novo se ainda não era. Falso = não podar nada com base em `list()` */
    ready,
    /** Lista para o host: sem hash */
    list() {
      return devices.map((d) => ({ id: d.id, name: d.name, createdAt: d.createdAt, seenAt: d.seenAt }));
    },
  };
}

module.exports = { createAuth, sha256, newCode, newToken, cleanName, writeJsonAtomic, MAX_DEVICES, PAIR_TTL_MS, PAIR_ATTEMPTS, PAIR_WINDOW_MS, NAME_MAX };
