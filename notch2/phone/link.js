// Como o celular chega neste PC (direto ou pelo relé do Tailscale): GET /api/link. Lê `tailscale status --json` (cache de 10 s, uma leitura de cada vez) e acha
// o celular que está chamando: pelo `X-Forwarded-For` do `tailscale serve` (se ele mandar; só vale um IP da tailnet) ou, sem ele, pelo único aparelho celular ativo
// do mesmo usuário do dono. Duas ou nenhuma candidata = 'unknown'. IP, nome de aparelho e login ficam só na memória: nunca vão à resposta nem ao log.
const net = require('net');
const { defaultExec, parsePeers } = require('./tailscale');

const CACHE_MS = 10000;

/** Endereço em forma comparável (minúsculas, sem colchetes nem zona; IPv6 com os 8 grupos) ou null se não for IP */
function normalizeIp(text) {
  let ip = String(text || '').trim().toLowerCase();
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  ip = ip.replace(/%.*$/, '');
  const kind = net.isIP(ip);
  if (kind === 4) return ip;
  if (kind !== 6) return null;
  const [head, tail = null] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  if (tail === null) return left.map((g) => g.padStart(4, '0')).join(':');
  const fill = Array(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...fill, ...right].map((g) => g.padStart(4, '0')).join(':');
}

/** 100.64.0.0/10 (IPv4 do Tailscale) ou fd7a:115c:a1e0::/48 (IPv6 do Tailscale) */
function isTailnetIp(text) {
  const ip = normalizeIp(text);
  if (!ip) return false;
  if (ip.includes(':')) return ip.startsWith('fd7a:115c:a1e0:');
  const [a, b] = ip.split('.').map(Number);
  return a === 100 && b >= 64 && b <= 127;
}

/**
 * Qual aparelho está chamando.
 * @param {NonNullable<ReturnType<typeof parsePeers>>} status
 * @param {string} forwardedFor cabeçalho `X-Forwarded-For` (pode vir vazio)
 * @returns {{ path: 'direct' | 'relay' | 'unknown', region: string | null, via: 'xff' | 'heuristica' | 'nenhum' }}
 */
function classifyCaller(status, forwardedFor) {
  const unknown = { path: 'unknown', region: null, via: 'nenhum' };
  const give = (peer, via) => (peer.path === 'idle' ? unknown : { path: peer.path, region: peer.region, via });
  const first = normalizeIp(String(forwardedFor || '').split(',')[0]);
  if (first && isTailnetIp(first)) {
    const peer = status.peers.find((p) => p.ips.some((ip) => normalizeIp(ip) === first));
    if (peer) return give(peer, 'xff');
  }
  const phones = status.peers.filter((p) => p.active && p.userId !== null && p.userId === status.selfUserId && (p.os === 'android' || p.os === 'ios'));
  return phones.length === 1 ? give(phones[0], 'heuristica') : unknown;
}

/**
 * @param {{ exe: string | null, exec?: (file: string, args: string[]) => Promise<{ stdout: string }>, now?: () => number, log?: (msg: string) => void, cacheMs?: number }} opcoes
 */
function createLink({ exe, exec = defaultExec, now = Date.now, log = () => {}, cacheMs = CACHE_MS }) {
  let cached = null; // { at, status }
  let reading = null;
  const logged = new Set();

  function read() {
    if (cached && now() - cached.at < cacheMs) return Promise.resolve(cached.status);
    if (reading) return reading;
    reading = (async () => {
      let status = null;
      if (exe) {
        try {
          status = parsePeers((await exec(exe, ['status', '--json'])).stdout);
        } catch {
          status = null;
        }
      }
      cached = { at: now(), status };
      return status;
    })().finally(() => {
      reading = null;
    });
    return reading;
  }

  return {
    /** { path, region } do aparelho que chamou; nunca rejeita */
    async lookup(forwardedFor) {
      const status = await read();
      const found = status ? classifyCaller(status, forwardedFor) : { path: 'unknown', region: null, via: 'nenhum' };
      if (!logged.has(found.via)) {
        logged.add(found.via);
        log(`link: caminho por ${found.via}`);
      }
      return { path: found.path, region: found.region };
    },
  };
}

module.exports = { createLink, classifyCaller, normalizeIp, isTailnetIp, CACHE_MS };
