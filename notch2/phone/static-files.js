// Arquivos do app (a build da PWA em ui\dist\phone) entregues ao celular: o `serveStatic` da ponte confere o caminho (lista branca, travessia) e
// entrega o envio a este módulo. Aqui só se decide COMO mandar o que já foi aprovado:
//   - compressão: brotli (qualidade 5) ou gzip, conforme o `Accept-Encoding`, só em texto (html, js, css, json, manifesto, svg) acima de 1 KB.
//     Cada arquivo é comprimido UMA vez (async, fora do laço principal) e fica em memória, com teto de bytes; arquivo que mudou (data ou tamanho) comprime de novo.
//     Parada, a ponte não gasta nada: sem temporizador, sem leitura antecipada; nada é comprimido antes de alguém pedir. PNG e o que é pequeno vão como está.
//   - `ETag` (de data e tamanho, sem ler o arquivo) e 304 em `If-None-Match`: o celular confere em vez de baixar de novo.
//   - `Cache-Control`: `assets/<nome>-<hash>.<ext>` (o nome leva o hash do conteúdo) = `public, max-age=31536000, immutable`; o resto (HTML, manifesto,
//     sw.js, ícones) = `no-cache` (guarda, mas confere a cada uso). `Vary: Accept-Encoding` em tudo que pode ir comprimido.
// Os cabeçalhos de segurança e o CSP entram antes, em `res.setHeader` (server.js), e continuam em toda resposta, inclusive 304.
const fs = require('fs');
const zlib = require('zlib');

/** Extensões de texto que valem comprimir */
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg']);
/** Abaixo disto a compressão não compensa */
const MIN_BYTES = 1024;
/** Arquivo maior que isto nunca é comprimido em memória (vai direto do disco) */
const MAX_FILE_BYTES = 8 * 1024 * 1024;
/** Teto do que fica comprimido em memória (a build inteira comprimida tem ~0,3 MB) */
const CACHE_MAX_BYTES = 16 * 1024 * 1024;
const BROTLI_QUALITY = 5;
const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';
/** `/assets/phone-Dd1vk3x1.js`: nome com o hash de 8 caracteres do conteúdo (Vite); o que não tem hash nunca é "immutable" */
const HASHED_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/;

/** Um arquivo com hash no nome nunca muda de conteúdo: o celular pode guardar para sempre */
const cacheControlFor = (rel) => (HASHED_RE.test(rel) ? IMMUTABLE : REVALIDATE);

/**
 * Codificação a usar segundo o `Accept-Encoding`: 'br', 'gzip' ou null. Respeita `;q=0` (recusa) e prefere brotli quando empata.
 * @param {string | undefined} header
 */
function pickEncoding(header) {
  if (!header) return null;
  /** @type {Record<string, number>} */
  const q = {};
  for (const part of String(header).split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (!name) continue;
    let weight = 1;
    for (const p of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/.exec(p);
      if (m) weight = Number(m[1]);
    }
    q[name.trim()] = Number.isFinite(weight) ? weight : 0;
  }
  const br = q.br ?? 0;
  const gz = q.gzip ?? q['x-gzip'] ?? 0;
  if (br > 0 && br >= gz) return 'br';
  if (gz > 0) return 'gzip';
  return null;
}

/** `If-None-Match` casa com o ETag? (comparação fraca: tira o `W/`; `*` casa com qualquer um) */
function etagMatches(header, etag) {
  if (!header) return false;
  const want = etag.replace(/^W\//, '');
  return String(header)
    .split(',')
    .some((tag) => {
      const t = tag.trim().replace(/^W\//, '');
      return t === '*' || t === want;
    });
}

/**
 * @param {{ maxBytes?: number, minBytes?: number }} [opcoes] os testes trocam os tetos
 */
function createStaticFiles({ maxBytes = CACHE_MAX_BYTES, minBytes = MIN_BYTES } = {}) {
  /** @type {Map<string, { stamp: string, bytes: number, promise: Promise<Buffer>, buffer: Buffer | null }>} arquivo|codificação -> comprimido (mais velho primeiro) */
  const cache = new Map();
  let cachedBytes = 0;
  let compressions = 0;

  function evict() {
    while (cachedBytes > maxBytes && cache.size > 0) {
      const [key, entry] = cache.entries().next().value;
      cache.delete(key);
      cachedBytes -= entry.bytes;
    }
  }

  /** Corpo comprimido do arquivo (uma compressão por arquivo+versão; quem chega junto espera a mesma) */
  function compressed(file, stat, encoding) {
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    const key = `${file}|${encoding}`;
    const hit = cache.get(key);
    if (hit && hit.stamp === stamp) {
      cache.delete(key); // vira o mais novo
      cache.set(key, hit);
      return hit.promise;
    }
    if (hit) {
      cache.delete(key); // o arquivo mudou: a versão velha sai agora
      cachedBytes -= hit.bytes;
    }
    const entry = { stamp, bytes: 0, buffer: /** @type {Buffer | null} */ (null), promise: /** @type {any} */ (null) };
    entry.promise = new Promise((resolve, reject) => {
      fs.readFile(file, (err, raw) => {
        if (err) return reject(err);
        const done = (error, out) => (error ? reject(error) : resolve(out));
        compressions += 1;
        if (encoding === 'br') zlib.brotliCompress(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }, done);
        else zlib.gzip(raw, { level: 9 }, done);
      });
    }).then(
      (out) => {
        // o arquivo trocou durante a leitura: serve o que saiu, mas não guarda
        let same = false;
        try {
          const now = fs.statSync(file);
          same = `${now.mtimeMs}:${now.size}` === stamp;
        } catch {
          // sumiu
        }
        if (same && cache.get(key) === entry) {
          entry.buffer = out;
          entry.bytes = out.length;
          cachedBytes += out.length;
          evict();
        } else if (cache.get(key) === entry) cache.delete(key);
        return out;
      },
      (error) => {
        if (cache.get(key) === entry) cache.delete(key);
        throw error;
      },
    );
    cache.set(key, entry);
    return entry.promise;
  }

  return {
    /**
     * Manda o arquivo (GET ou HEAD). `rel` = caminho do pedido ('/assets/x.js'), `ext` com ponto e minúsculo, `type` = Content-Type.
     * @param {import('http').IncomingMessage} req @param {import('http').ServerResponse} res
     * @param {{ file: string, stat: import('fs').Stats, rel: string, ext: string, type: string }} info
     */
    send(req, res, { file, stat, rel, ext, type }) {
      const head = req.method === 'HEAD';
      const canCompress = COMPRESSIBLE.has(ext) && stat.size >= minBytes && stat.size <= MAX_FILE_BYTES;
      const encoding = canCompress ? pickEncoding(/** @type {string | undefined} */ (req.headers['accept-encoding'])) : null;
      const etag = `"${Math.floor(stat.mtimeMs).toString(16)}-${stat.size.toString(16)}${encoding ? `-${encoding}` : ''}"`;
      /** @type {Record<string, string | number>} */
      const headers = { 'Content-Type': type, 'Cache-Control': cacheControlFor(rel), ETag: etag };
      if (COMPRESSIBLE.has(ext)) headers.Vary = 'Accept-Encoding';
      if (etagMatches(/** @type {string | undefined} */ (req.headers['if-none-match']), etag)) {
        res.writeHead(304, headers);
        return res.end();
      }
      if (!encoding) {
        res.writeHead(200, { ...headers, 'Content-Length': stat.size });
        if (head) return res.end();
        fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
        return;
      }
      compressed(file, stat, encoding).then(
        (body) => {
          if (res.destroyed) return;
          res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': body.length });
          res.end(head ? undefined : body);
        },
        () => res.destroy(),
      );
    },
    /** Quantos bytes comprimidos estão guardados (teste) */
    bytes: () => cachedBytes,
    /** Quantas compressões já rodaram (teste: uma por arquivo e versão) */
    compressions: () => compressions,
  };
}

module.exports = { createStaticFiles, pickEncoding, etagMatches, cacheControlFor, COMPRESSIBLE, MIN_BYTES, CACHE_MAX_BYTES };
