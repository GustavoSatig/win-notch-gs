// Push: vetor do RFC 8291 (§5), ida e volta com um aparelho independente, VAPID (JWT conferido por crypto.verify, vetor do RFC 8292),
// lista de servidores de push, inscrições e envio contra um servidor de push falso local.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const push = require('../push');
const { fakeDevice, fakePushServer, decryptPush, b64u } = require('./ajuda');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'celular-push-'));

// Exemplo do RFC 8291 §5 / Apêndice A (valores do próprio RFC)
const RFC8291 = {
  plain: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  encrypted:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

test('RFC 8291 §5: o corpo cifrado é idêntico ao do exemplo do RFC', () => {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(RFC8291.asPrivate, 'base64url'));
  assert.equal(b64u(ecdh.getPublicKey()), RFC8291.asPublic, 'a chave pública do servidor sai da privada do exemplo');
  const body = push.encryptPayload(Buffer.from(RFC8291.plain), RFC8291.uaPublic, RFC8291.auth, { ecdh, salt: Buffer.from(RFC8291.salt, 'base64url') });
  assert.equal(b64u(body), RFC8291.encrypted);
  // o aparelho do exemplo decifra o que a ponte fez
  const ua = crypto.createECDH('prime256v1');
  ua.setPrivateKey(Buffer.from(RFC8291.uaPrivate, 'base64url'));
  assert.equal(decryptPush(body, ua, Buffer.from(RFC8291.auth, 'base64url')).text, RFC8291.plain);
});

test('ida e volta: cada envio usa chave efêmera e sal novos; o aparelho independente decifra', () => {
  const dev = fakeDevice();
  const payload = Buffer.from(JSON.stringify({ t: 'claude', n: 2, p: 'projeto ação ç' }));
  const a = push.encryptPayload(payload, dev.subscription.keys.p256dh, dev.subscription.keys.auth);
  const b = push.encryptPayload(payload, dev.subscription.keys.p256dh, dev.subscription.keys.auth);
  assert.notDeepEqual(a, b);
  assert.notDeepEqual(a.subarray(0, 16), b.subarray(0, 16), 'sal diferente');
  const out = dev.decrypt(a);
  assert.equal(out.text, payload.toString());
  assert.equal(out.recordSize, 4096);
  assert.equal(out.idLen, 65);
});

test('encryptPayload recusa chave ruim, ponto fora da curva, segredo curto e payload grande', () => {
  const dev = fakeDevice();
  const ok = Buffer.from('{}');
  assert.throws(() => push.encryptPayload(ok, 'curta', dev.subscription.keys.auth));
  assert.throws(() => push.encryptPayload(ok, dev.subscription.keys.p256dh, 'curto'));
  const offCurve = Buffer.alloc(65, 7);
  offCurve[0] = 4;
  assert.throws(() => push.encryptPayload(ok, b64u(offCurve), dev.subscription.keys.auth));
  assert.throws(() => push.encryptPayload(Buffer.alloc(3000, 65), dev.subscription.keys.p256dh, dev.subscription.keys.auth));
});

test('VAPID: JWT ES256 confere com crypto.verify (P1363), aud/exp/sub e chave pública X9.62', () => {
  const dir = tmp();
  try {
    const vapid = push.loadOrCreateVapid(path.join(dir, 'vapid.json'));
    assert.equal(Buffer.from(vapid.publicKey, 'base64url').length, 65);
    assert.equal(Buffer.from(vapid.publicKey, 'base64url')[0], 4);
    const now = Date.UTC(2026, 11, 11, 12, 0, 0);
    const jwt = push.vapidJwt(vapid, 'https://fcm.googleapis.com', now);
    const [head, claims, sig] = jwt.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { typ: 'JWT', alg: 'ES256' });
    const c = JSON.parse(Buffer.from(claims, 'base64url'));
    assert.equal(c.aud, 'https://fcm.googleapis.com');
    assert.equal(c.sub, push.VAPID_SUBJECT);
    assert.ok(c.exp > now / 1000 && c.exp - now / 1000 <= 24 * 3600, 'exp dentro de 24 h');
    assert.equal(Buffer.from(sig, 'base64url').length, 64, 'assinatura r||s de 64 bytes');
    const pub = Buffer.from(vapid.publicKey, 'base64url');
    const publicKey = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
    assert.equal(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), true);
    assert.equal(crypto.verify('sha256', Buffer.from(`${head}.${claims}x`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), false, 'adulterado não passa');
    // a chave não troca entre execuções
    const again = push.loadOrCreateVapid(path.join(dir, 'vapid.json'));
    assert.equal(again.publicKey, vapid.publicKey);
    assert.equal(again.created, false);
    assert.equal(vapid.created, true);
    // arquivo estragado: cria outra em vez de quebrar
    fs.writeFileSync(path.join(dir, 'vapid.json'), '{"v":1,"jwk":{"kty":"EC"}}');
    const fresh = push.loadOrCreateVapid(path.join(dir, 'vapid.json'));
    assert.equal(fresh.created, true);
    assert.notEqual(fresh.publicKey, vapid.publicKey);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('RFC 8292 §2.4: o JWT do exemplo confere com a chave do exemplo e o formato da chave é o da ponte', () => {
  const jwt =
    'eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0.i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA';
  const jwk = { kty: 'EC', crv: 'P-256', x: 'DUfHPKLVFQzVvnCPGyfucbECzPDa7rWbXriLcysAjEc', y: 'F6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs' };
  const [head, claims, sig] = jwt.split('.');
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  assert.equal(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), true);
  assert.equal(push.publicKeyOf(jwk), 'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs');
});

test('servidores de push aceitos: só os da lista, https, porta padrão, sem usuário/fragmento', () => {
  const good = [
    'https://fcm.googleapis.com/fcm/send/abc:def',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/QAbc',
    'https://eu.push.apple.com/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ];
  for (const u of good) assert.ok(push.parseEndpoint(u), u);
  const bad = [
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://user:senha@fcm.googleapis.com/x',
    'https://fcm.googleapis.com/x#frag',
    'https://evil.example.com/fcm',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evilfcm.googleapis.com/x',
    'https://push.apple.com/x',
    'https://notify.windows.com/x',
    'https://apple.com.push.evil.com/x',
    'https://127.0.0.1/x',
    'https://localhost/x',
    'https://[::1]/x',
    'https://fcm.googleapis.com/ x',
    'javascript:alert(1)',
    'ftp://fcm.googleapis.com/x',
    '',
    null,
    42,
    `https://fcm.googleapis.com/${'a'.repeat(1100)}`,
  ];
  for (const u of bad) assert.equal(push.parseEndpoint(u), null, String(u).slice(0, 60));
});

test('parseSubscription: formato do PushSubscription.toJSON(); chave fora da curva ou segredo curto = recusado', () => {
  const dev = fakeDevice();
  const sub = push.parseSubscription(dev.subscription);
  assert.deepEqual(sub, { endpoint: dev.subscription.endpoint, p256dh: dev.subscription.keys.p256dh, auth: dev.subscription.keys.auth });
  assert.ok(push.parseSubscription({ ...dev.subscription, expirationTime: null }), 'campo a mais é ignorado');
  const offCurve = Buffer.alloc(65, 9);
  offCurve[0] = 4;
  for (const bad of [
    null,
    'x',
    {},
    { endpoint: dev.subscription.endpoint },
    { endpoint: dev.subscription.endpoint, keys: {} },
    { endpoint: dev.subscription.endpoint, keys: { p256dh: dev.subscription.keys.p256dh, auth: 'curto' } },
    { endpoint: dev.subscription.endpoint, keys: { p256dh: b64u(offCurve), auth: dev.subscription.keys.auth } },
    { endpoint: 'https://evil.example.com/x', keys: dev.subscription.keys },
    { endpoint: dev.subscription.endpoint, keys: { p256dh: dev.subscription.keys.p256dh + '=', auth: dev.subscription.keys.auth } },
  ]) assert.equal(push.parseSubscription(bad), null);
});

test('inscrições: uma por aparelho, mesmo endereço em outro aparelho troca, máximo 5, poda, arquivo atômico e relido', () => {
  const dir = tmp();
  const file = path.join(dir, 'push.json');
  try {
    const store = push.createPushStore({ file });
    const subs = Array.from({ length: 7 }, (_, i) => push.parseSubscription(fakeDevice(`ep-${i}`).subscription));
    const ids = Array.from({ length: 7 }, (_, i) => String(i).repeat(16));
    for (let i = 0; i < 7; i++) assert.equal(store.set(ids[i], subs[i]), true);
    assert.equal(store.list().length, 5, 'até 5');
    assert.deepEqual(store.list().map((s) => s.deviceId), ids.slice(2));
    assert.equal(store.set('../x', subs[0]), false, 'id de aparelho inválido');
    // o mesmo aparelho troca a inscrição
    store.set(ids[6], subs[0]);
    assert.equal(store.list().filter((s) => s.deviceId === ids[6]).length, 1);
    // o mesmo endereço em outro aparelho: só o último fica
    store.set(ids[5], subs[0]);
    assert.equal(store.list().filter((s) => s.endpoint === subs[0].endpoint).length, 1);
    assert.equal(store.list().find((s) => s.endpoint === subs[0].endpoint).deviceId, ids[5]);
    // relê do disco
    const reread = push.createPushStore({ file });
    assert.deepEqual(reread.list(), store.list());
    // poda por aparelho desconectado
    const before = store.list().length;
    assert.equal(store.prune([ids[5]]), before - 1, 'a poda diz quantas saíram');
    assert.deepEqual(store.list().map((s) => s.deviceId), [ids[5]]);
    assert.equal(store.remove(ids[5]), true);
    assert.equal(store.remove(ids[5]), false);
    // arquivo com lixo: ignora o que não vale
    fs.writeFileSync(file, JSON.stringify({ v: 1, subs: [{ deviceId: 'x', endpoint: 'https://evil.example.com/x', p256dh: 'a', auth: 'b' }, null, 'lixo'] }));
    assert.deepEqual(push.createPushStore({ file }).list(), []);
    fs.writeFileSync(file, 'não é json');
    assert.deepEqual(push.createPushStore({ file }).list(), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('envio ao servidor de push falso: cabeçalhos, JWT do servidor certo, corpo decifrável; 404/410 apaga; 5xx repete', async () => {
  const dir = tmp();
  const server = await fakePushServer(201);
  try {
    const vapid = push.loadOrCreateVapid(path.join(dir, 'vapid.json'));
    const store = push.createPushStore({ file: path.join(dir, 'push.json') });
    const dev = fakeDevice('ENDPOINT-SENTINELA-XYZ');
    const sub = push.parseSubscription(dev.subscription);
    store.set('0123456789abcdef', sub);
    const logs = [];
    const pusher = push.createPusher({ vapid, store, transport: server.transport, log: (m) => logs.push(m), retryDelaysMs: [5, 5] });

    const first = await pusher.send(store.list()[0], { t: 'claude', n: 1, p: 'proj' });
    assert.equal(first.ok, true);
    assert.equal(server.received.length, 1);
    const got = server.received[0];
    assert.equal(got.url, '/fcm/send/ENDPOINT-SENTINELA-XYZ');
    assert.equal(got.headers['content-encoding'], 'aes128gcm');
    assert.equal(got.headers['content-type'], 'application/octet-stream');
    assert.equal(got.headers.ttl, '180');
    assert.equal(got.headers.urgency, 'high');
    const m = /^vapid t=([\w-]+\.[\w-]+\.[\w-]+), k=([\w-]+)$/.exec(got.headers.authorization);
    assert.ok(m, 'Authorization: vapid t=<jwt>, k=<chave>');
    assert.equal(m[2], vapid.publicKey);
    const [h, c, s] = m[1].split('.');
    const pub = Buffer.from(vapid.publicKey, 'base64url');
    const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
    assert.equal(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')), true);
    assert.equal(JSON.parse(Buffer.from(c, 'base64url')).aud, 'https://fcm.googleapis.com', 'aud = origem do servidor de push');
    assert.deepEqual(JSON.parse(dev.decrypt(got.body).text), { t: 'claude', n: 1, p: 'proj' });

    // 5xx: tenta de novo e acaba aceitando
    const flaky = await fakePushServer((n) => (n < 3 ? 503 : 201));
    const flakyPusher = push.createPusher({ vapid, store, transport: flaky.transport, log: (m) => logs.push(m), retryDelaysMs: [5, 5] });
    const retried = await flakyPusher.send(store.list()[0], { t: 'claude', n: 1, p: '' });
    assert.equal(retried.ok, true);
    assert.equal(flaky.received.length, 3);
    // sempre 500: para depois das tentativas e não apaga a inscrição
    const dead = await fakePushServer(500);
    const deadResult = await push.createPusher({ vapid, store, transport: dead.transport, log: (m) => logs.push(m), retryDelaysMs: [5, 5] }).send(store.list()[0], {});
    assert.equal(deadResult.ok, false);
    assert.equal(dead.received.length, 3);
    assert.equal(store.list().length, 1);
    // 410: apaga na hora e não repete
    const gone = await fakePushServer(410);
    const goneResult = await push.createPusher({ vapid, store, transport: gone.transport, log: (m) => logs.push(m), retryDelaysMs: [5, 5] }).send(store.list()[0], {});
    assert.equal(goneResult.gone, true);
    assert.equal(gone.received.length, 1);
    assert.equal(store.list().length, 0);
    // 403/400: não repete e não apaga
    store.set('0123456789abcdef', sub);
    const denied = await fakePushServer(403);
    const deniedResult = await push.createPusher({ vapid, store, transport: denied.transport, log: (m) => logs.push(m), retryDelaysMs: [5, 5] }).send(store.list()[0], {});
    assert.equal(deniedResult.ok, false);
    assert.equal(denied.received.length, 1);
    assert.equal(store.list().length, 1);
    // erro de rede: repete e nunca vaza o endereço no log
    const failing = push.createPusher({ vapid, store, transport: async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND fcm.googleapis.com'), { code: 'ENOTFOUND' }); }, log: (m) => logs.push(m), retryDelaysMs: [1, 1] });
    assert.equal((await failing.send(store.list()[0], {})).ok, false);
    for (const line of logs) for (const secret of ['SENTINELA', 'fcm.googleapis', vapid.publicKey, dev.subscription.keys.p256dh, dev.subscription.keys.auth, 'vapid t=']) assert.ok(!line.includes(secret), `log vazou ${secret}: ${line}`);
    flaky.close();
    dead.close();
    gone.close();
    denied.close();
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
