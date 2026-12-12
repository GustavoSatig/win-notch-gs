// CORS da ponte do celular (parte 3: painel com vários notes).
// A PWA é aberta no endereço de UM note (o do Avell) e chama os outros notes por fetch cross-origin. Só vale para a MESMA tailnet:
// o sufixo vem do nome da máquina (dnsName sem o 1º rótulo); sem dnsName não há CORS (só a origem local de teste).
// Nunca `*`, nunca Allow-Credentials (a autenticação é o Bearer, sem cookie).

/** Portas extras que o `tailscale serve` pode usar além da 443 (o 2º note do mesmo PC, nos testes reais) */
const EXTRA_PORTS = [8443];
const SUFFIX_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\.ts\.net$/;
const LABEL_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

/**
 * Sufixo da tailnet = nome da máquina sem o 1º rótulo ("avell.tail1234.ts.net" -> "tail1234.ts.net").
 * Só vale `<tailnet>.ts.net`: nada de "ts.net" sozinho (liberaria todas as tailnets do mundo).
 * @param {string | null | undefined} dnsName
 * @returns {string | null}
 */
function tailnetSuffix(dnsName) {
  const name = String(dnsName || '').toLowerCase();
  const dot = name.indexOf('.');
  if (dot < 1) return null;
  if (!LABEL_RE.test(name.slice(0, dot))) return null;
  const suffix = name.slice(dot + 1);
  return SUFFIX_RE.test(suffix) ? suffix : null;
}

/**
 * A origem do pedido é permitida? Devolve a origem (a mesma que veio) ou null.
 * Vale: https://<rótulo>.<sufixo>[:8443] da mesma tailnet, e a local de teste http://127.0.0.1:<porta da ponte>.
 * Recusa: http://, "null", outro sufixo (inclusive "<sufixo>.mal.com"), outra porta, caixa alta, caminho, usuário.
 * @param {string | null | undefined} origin cabeçalho Origin
 * @param {{ dnsName: string | null, port: number }} ctx
 * @returns {string | null}
 */
function allowedOrigin(origin, { dnsName, port }) {
  if (typeof origin !== 'string' || origin.length === 0 || origin.length > 200) return null;
  if (origin === `http://127.0.0.1:${port}`) return origin;
  const suffix = tailnetSuffix(dnsName);
  if (!suffix) return null;
  const match = /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?)\.([a-z0-9.-]+\.ts\.net)(?::(\d{1,5}))?$/.exec(origin);
  if (!match || match[3] !== suffix) return null;
  if (match[4] !== undefined && !EXTRA_PORTS.includes(Number(match[4]))) return null;
  return origin;
}

/** Cabeçalhos CORS de uma resposta a origem permitida */
function corsHeaders(origin) {
  return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
}

/** Cabeçalhos da resposta ao preflight (OPTIONS) de origem permitida: sem dado nenhum, só as regras */
function preflightHeaders(origin) {
  return {
    ...corsHeaders(origin),
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
  };
}

// img-src com blob: é para o quadro da tela do PC (a PWA transforma o JPEG numa URL local; nada de servidor de imagem de fora)
const CSP_BASE = "default-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Content-Security-Policy: com o sufixo da tailnet, `connect-src` libera os outros notes (https, 443 e 8443); sem ele, só a própria origem */
function cspFor(dnsName) {
  const suffix = tailnetSuffix(dnsName);
  if (!suffix) return CSP_BASE;
  return `${CSP_BASE}; connect-src 'self' https://*.${suffix} https://*.${suffix}:8443`;
}

module.exports = { tailnetSuffix, allowedOrigin, corsHeaders, preflightHeaders, cspFor, CSP_BASE, EXTRA_PORTS };
