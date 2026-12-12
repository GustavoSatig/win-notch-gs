// CORS da parte 3 (puro): sufixo da tailnet, origem permitida, cabeçalhos e CSP
const test = require('node:test');
const assert = require('node:assert/strict');
const { allowedOrigin, corsHeaders, cspFor, preflightHeaders, tailnetSuffix, CSP_BASE } = require('../cors');

const CTX = { dnsName: 'a.tailx.ts.net', port: 47630 };

test('tailnetSuffix: o nome da máquina sem o 1º rótulo; só <tailnet>.ts.net', () => {
  assert.equal(tailnetSuffix('avell.tail1234.ts.net'), 'tail1234.ts.net');
  assert.equal(tailnetSuffix('AVELL.Tail1234.TS.net'), 'tail1234.ts.net');
  // nome fora do formato <máquina>.<tailnet>.ts.net (inclusive mais de um rótulo antes do .ts.net) não libera nada
  for (const bad of [null, undefined, '', 'avell', 'avell.ts.net', 'ts.net', '.tail1234.ts.net', 'avell.tail1234.exemplo.com', 'avell.sub.tail1234.ts.net', 'avell.sub.tail1234.ts.net.mal.com', 'a b.tail1234.ts.net', 'avell.-ruim.ts.net']) {
    assert.equal(tailnetSuffix(bad), null, String(bad));
  }
});

test('allowedOrigin: aceita a mesma tailnet (443 e 8443) e a origem local da ponte', () => {
  assert.equal(allowedOrigin('https://b.tailx.ts.net', CTX), 'https://b.tailx.ts.net');
  assert.equal(allowedOrigin('https://a.tailx.ts.net', CTX), 'https://a.tailx.ts.net', 'a própria');
  assert.equal(allowedOrigin('https://b.tailx.ts.net:8443', CTX), 'https://b.tailx.ts.net:8443');
  assert.equal(allowedOrigin('http://127.0.0.1:47630', CTX), 'http://127.0.0.1:47630');
  assert.equal(allowedOrigin('http://127.0.0.1:47630', { dnsName: null, port: 47630 }), 'http://127.0.0.1:47630', 'local vale sem dnsName');
});

test('allowedOrigin: recusa outro sufixo, http, null, domínio colado, porta fora da lista e formas esquisitas', () => {
  const bad = [
    'https://b.taily.ts.net', // outra tailnet
    'https://b.tailx.ts.net.mal.com',
    'https://b.tailx.ts.net.mal.com:8443',
    'https://evil.com',
    'https://tailx.ts.net', // sem rótulo de máquina
    'https://x.b.tailx.ts.net', // dois rótulos antes do sufixo
    'http://b.tailx.ts.net',
    'http://b.tailx.ts.net:8443',
    'null',
    '',
    'https://b.tailx.ts.net:444',
    'https://b.tailx.ts.net:443',
    'https://b.tailx.ts.net:8444',
    'https://b.tailx.ts.net:80',
    'https://b.tailx.ts.net/',
    'https://b.tailx.ts.net/x',
    'https://user@b.tailx.ts.net',
    'https://B.tailx.ts.net',
    'https://b.tailx.ts.net ',
    'https://b.tailx.ts.net\n',
    'https://b.tailx.ts.net:8443:8443',
    'http://127.0.0.1:47631', // outra porta local
    'http://127.0.0.1',
    'http://localhost:47630',
    'https://127.0.0.1:47630',
    'ftp://b.tailx.ts.net',
    'file://',
  ];
  for (const origin of bad) assert.equal(allowedOrigin(origin, CTX), null, JSON.stringify(origin));
  assert.equal(allowedOrigin(undefined, CTX), null);
  assert.equal(allowedOrigin(null, CTX), null);
  assert.equal(allowedOrigin('https://b.tailx.ts.net'.padEnd(300, 'a'), CTX), null);
  assert.equal(allowedOrigin(['https://b.tailx.ts.net'], CTX), null, 'não é texto');
});

test('allowedOrigin: sem dnsName não há CORS da tailnet', () => {
  assert.equal(allowedOrigin('https://b.tailx.ts.net', { dnsName: null, port: 47630 }), null);
  assert.equal(allowedOrigin('https://b.tailx.ts.net', { dnsName: 'avell.ts.net', port: 47630 }), null);
});

test('cabeçalhos: nunca *, nunca credenciais; preflight só com as regras', () => {
  const c = corsHeaders('https://b.tailx.ts.net');
  assert.deepEqual(c, { 'Access-Control-Allow-Origin': 'https://b.tailx.ts.net', Vary: 'Origin' });
  const p = preflightHeaders('https://b.tailx.ts.net');
  assert.equal(p['Access-Control-Allow-Origin'], 'https://b.tailx.ts.net');
  assert.equal(p['Access-Control-Allow-Methods'], 'GET, POST, DELETE');
  assert.equal(p['Access-Control-Allow-Headers'], 'Authorization, Content-Type');
  assert.equal(p['Access-Control-Max-Age'], '600');
  for (const headers of [c, p]) {
    assert.ok(!Object.values(headers).includes('*'));
    assert.ok(!('Access-Control-Allow-Credentials' in headers));
  }
});

test('CSP: connect-src com o sufixo só quando o nome da máquina é conhecido', () => {
  assert.equal(cspFor(null), CSP_BASE);
  assert.equal(cspFor('avell.ts.net'), CSP_BASE);
  assert.ok(CSP_BASE.includes("default-src 'self'"));
  const csp = cspFor('avell.tail1234.ts.net');
  assert.ok(csp.startsWith(CSP_BASE));
  assert.ok(csp.includes("connect-src 'self' https://*.tail1234.ts.net https://*.tail1234.ts.net:8443"));
  assert.ok(!csp.includes('*.ts.net;') && !/https:\/\/\*\.ts\.net/.test(csp), 'nunca todo o ts.net');
  assert.ok(!/connect-src[^;]*\*(?!\.)/.test(csp), 'sem curinga solto');
});
