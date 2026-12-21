// Celular › Ver como está a conexão: parsePeers (tailscale.js), link.js (quem chama, cache, log) e GET /api/link na ponte de verdade com um Tailscale falso.
// Os IPs e nomes das fixtures são falsos; o teste confere que NENHUM aparece na resposta nem no log.
// Rodar: node --test "notch2/phone/testes/link.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parsePeers } = require('../tailscale');
const { createLink, classifyCaller, normalizeIp, isTailnetIp } = require('../link');
const { boot, request, asOwner, bearer, pairDevice, call, fx } = require('./ajuda');

const SENTINELAS = ['100.101.102', 'fd7a:115c', '203.0.113', '198.51.100', 'celular-falso', 'outro-falso', 'SEGREDO', 'segredo', 'Dono@', 'dono@', 'example.com', 'tail1234'];
const semSegredo = (texto, quem) => {
  for (const s of SENTINELAS) assert.ok(!texto.includes(s), `${quem} vazou "${s}"`);
};

// ---------- parsePeers ----------

test('parsePeers: direta, pelo relé, ociosa e sem peers', () => {
  const direto = parsePeers(fx('status-peers-direto.json'));
  assert.equal(direto.selfUserId, 4242);
  assert.deepEqual(direto.peers[0], { ips: ['100.101.102.103', 'fd7a:115c:a1e0::1234:5678'], path: 'direct', region: null, active: true, os: 'android', userId: 4242 });
  assert.equal(direto.peers[1].path, 'idle');
  const rele = parsePeers(fx('status-peers-rele.json'));
  assert.equal(rele.peers[0].path, 'relay');
  assert.equal(rele.peers[0].region, 'sao');
  const ocioso = parsePeers(fx('status-peers-ocioso.json'));
  assert.equal(ocioso.peers[0].path, 'idle');
  assert.equal(ocioso.peers[0].region, null);
  assert.deepEqual(parsePeers(fx('status-peers-sem-peers.json')), { selfUserId: 4242, peers: [] });
});

test('parsePeers: lixo e formato inesperado', () => {
  assert.equal(parsePeers('não é json'), null);
  assert.equal(parsePeers('{}'), null);
  assert.equal(parsePeers(''), null);
  const so = parsePeers(JSON.stringify({ BackendState: 'Running', Peer: { a: null, b: 'x', c: { Relay: 'SAO!!', TailscaleIPs: [1, '100.64.0.1'], UserID: 'x', OS: 7 } } }));
  assert.equal(so.selfUserId, null);
  assert.equal(so.peers.length, 1);
  assert.deepEqual(so.peers[0], { ips: ['100.64.0.1'], path: 'idle', region: null, active: false, os: '', userId: null }, 'relé fora do formato = ocioso; campo de tipo errado vira vazio');
  const maiusculo = parsePeers(JSON.stringify({ BackendState: 'Running', Peer: { c: { Relay: 'SAO' } } }));
  assert.equal(maiusculo.peers[0].region, 'sao');
});

// ---------- IPs ----------

test('isTailnetIp: só 100.64.0.0/10 e fd7a:115c:a1e0::/48', () => {
  assert.equal(isTailnetIp('100.64.0.1'), true);
  assert.equal(isTailnetIp('100.127.255.254'), true);
  assert.equal(isTailnetIp('100.63.0.1'), false);
  assert.equal(isTailnetIp('100.128.0.1'), false);
  assert.equal(isTailnetIp('192.168.0.5'), false);
  assert.equal(isTailnetIp('203.0.113.5'), false);
  assert.equal(isTailnetIp('fd7a:115c:a1e0::1234:5678'), true);
  assert.equal(isTailnetIp('FD7A:115C:A1E0:ab12::1'), true);
  assert.equal(isTailnetIp('fd7a:115c:a1e1::1'), false);
  assert.equal(isTailnetIp('2001:db8::1'), false);
  assert.equal(isTailnetIp('não sou ip'), false);
  assert.equal(isTailnetIp(''), false);
  assert.equal(isTailnetIp(undefined), false);
});

test('normalizeIp: colchetes, zona, caixa e IPv6 abreviado', () => {
  assert.equal(normalizeIp('[fd7a:115c:a1e0::1]'), 'fd7a:115c:a1e0:0000:0000:0000:0000:0001');
  assert.equal(normalizeIp('FD7A:115C:A1E0:0:0:0:0:1'), normalizeIp('fd7a:115c:a1e0::1'));
  assert.equal(normalizeIp(' 100.64.0.9 '), '100.64.0.9');
  assert.equal(normalizeIp('fe80::1%eth0'), 'fe80:0000:0000:0000:0000:0000:0000:0001');
  assert.equal(normalizeIp('999.1.1.1'), null);
});

// ---------- classifyCaller ----------

const status = (nome) => parsePeers(fx(nome));

test('classifyCaller: X-Forwarded-For válido acha o celular certo (IPv4 ou IPv6, vários valores no cabeçalho)', () => {
  const rele = status('status-peers-rele.json');
  assert.deepEqual(classifyCaller(rele, '100.101.102.103'), { path: 'relay', region: 'sao', via: 'xff' });
  assert.deepEqual(classifyCaller(rele, 'fd7a:115c:a1e0::1234:5678'), { path: 'relay', region: 'sao', via: 'xff' });
  assert.deepEqual(classifyCaller(rele, '100.101.102.103, 100.101.102.104'), { path: 'relay', region: 'sao', via: 'xff' });
  const direto = status('status-peers-direto.json');
  assert.deepEqual(classifyCaller(direto, '100.101.102.103'), { path: 'direct', region: null, via: 'xff' });
});

test('classifyCaller: XFF inválido, de fora da tailnet ou de IP que não é peer cai na heurística (ou unknown)', () => {
  const rele = status('status-peers-rele.json');
  const heuristica = { path: 'relay', region: 'sao', via: 'heuristica' };
  assert.deepEqual(classifyCaller(rele, '203.0.113.5'), heuristica, 'IP de fora da tailnet é ignorado');
  assert.deepEqual(classifyCaller(rele, 'lixo'), heuristica);
  assert.deepEqual(classifyCaller(rele, '100.101.102.200'), heuristica, 'IP da tailnet que não é peer');
  assert.deepEqual(classifyCaller(rele, ''), heuristica);
  assert.deepEqual(classifyCaller(rele, undefined), heuristica);
});

test('classifyCaller: sem XFF só vale um único celular ativo do mesmo usuário do dono', () => {
  assert.deepEqual(classifyCaller(status('status-peers-direto.json'), ''), { path: 'direct', region: null, via: 'heuristica' });
  assert.deepEqual(classifyCaller(status('status-peers-dois-celulares.json'), ''), { path: 'unknown', region: null, via: 'nenhum' }, 'dois celulares ativos = não sei qual');
  assert.deepEqual(classifyCaller(status('status-peers-ocioso.json'), ''), { path: 'unknown', region: null, via: 'nenhum' }, 'celular sem tráfego não é candidato');
  assert.deepEqual(classifyCaller(status('status-peers-sem-peers.json'), ''), { path: 'unknown', region: null, via: 'nenhum' });
  const dois = status('status-peers-dois-celulares.json');
  assert.deepEqual(classifyCaller(dois, '100.101.102.105'), { path: 'direct', region: null, via: 'xff' }, 'com XFF os dois celulares se separam');
  const outroDono = status('status-peers-rele.json');
  outroDono.peers[0].userId = 999;
  assert.equal(classifyCaller(outroDono, '').path, 'unknown', 'celular de outro usuário não vale pela heurística');
  const notebook = status('status-peers-rele.json');
  notebook.peers[0].os = 'windows';
  assert.equal(classifyCaller(notebook, '').path, 'unknown', 'só android e ios');
  assert.equal(classifyCaller(status('status-peers-ocioso.json'), '100.101.102.103').path, 'unknown', 'peer achado pelo XFF mas sem caminho = unknown');
});

// ---------- createLink: cache, uma leitura por vez, log ----------

test('createLink: lê 1 vez e guarda 10 s; leituras juntas viram uma; quebrada = unknown e relê depois do prazo', async () => {
  let reads = 0;
  let text = fx('status-peers-rele.json');
  let t = 1000;
  const exec = async (_e, args) => {
    assert.deepEqual(args, ['status', '--json']);
    reads++;
    await new Promise((r) => setTimeout(r, 10));
    return { stdout: text };
  };
  const logs = [];
  const link = createLink({ exe: 'ts', exec, now: () => t, log: (m) => logs.push(m) });
  const [a, b, c] = await Promise.all([link.lookup(''), link.lookup('100.101.102.103'), link.lookup('')]);
  assert.equal(reads, 1, 'três pedidos juntos = uma leitura');
  assert.deepEqual([a, b, c], [{ path: 'relay', region: 'sao' }, { path: 'relay', region: 'sao' }, { path: 'relay', region: 'sao' }]);
  t += 9000;
  await link.lookup('');
  assert.equal(reads, 1, 'dentro de 10 s usa o guardado');
  t += 2000;
  text = fx('status-peers-direto.json');
  assert.deepEqual(await link.lookup(''), { path: 'direct', region: null });
  assert.equal(reads, 2);
  t += 11000;
  text = 'lixo';
  assert.deepEqual(await link.lookup(''), { path: 'unknown', region: null });
  assert.deepEqual(await link.lookup(''), { path: 'unknown', region: null });
  assert.equal(reads, 3, 'a falha também fica guardada pelo prazo');
  assert.deepEqual([...logs].sort(), ['link: caminho por heuristica', 'link: caminho por nenhum', 'link: caminho por xff'], 'uma linha por jeito de achar');
  semSegredo(logs.join('\n'), 'log');
});

test('createLink: sem exe, CLI que falha ou sem Tailscale = unknown, nunca rejeita', async () => {
  assert.deepEqual(await createLink({ exe: null }).lookup(''), { path: 'unknown', region: null });
  const quebrada = createLink({ exe: 'ts', exec: async () => { throw new Error('boom 100.101.102.103'); } });
  assert.deepEqual(await quebrada.lookup('100.101.102.103'), { path: 'unknown', region: null });
});

// ---------- GET /api/link na ponte de verdade ----------

test('GET /api/link: sem Bearer 401, com Bearer o caminho e as conferências; nada de IP, nome ou login', async () => {
  const env = await boot({ statusJson: fx('status-peers-rele.json') });
  try {
    const sem = await request(env.port, { url: '/api/link', headers: asOwner() });
    assert.equal(sem.status, 401);
    assert.deepEqual(sem.json, { error: 'token' });
    const { token } = await pairDevice(env);

    // notch fechado, sem API, sem espelho
    let res = await call(env, token, 'GET', '/api/link');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { path: 'relay', region: 'sao', checks: { notch: true, api: false, mirror: false } }, 'o heartbeat do boot deixa o notch vivo');

    // com X-Forwarded-For do celular certo (só pela ponte local, o serve manda o dele)
    res = await request(env.port, { url: '/api/link', headers: asOwner({ ...bearer(token), 'X-Forwarded-For': '100.101.102.103' }) });
    assert.equal(res.json.path, 'relay');

    // API local e espelho ligados
    fs.mkdirSync(env.paths.apiRequests, { recursive: true });
    fs.writeFileSync(env.paths.mirrorOn, '');
    res = await call(env, token, 'GET', '/api/link');
    assert.deepEqual(res.json.checks, { notch: true, api: true, mirror: true });

    // notch fechado
    fs.rmSync(env.paths.heartbeat, { force: true });
    res = await call(env, token, 'GET', '/api/link');
    assert.equal(res.json.checks.notch, false);

    // método errado
    res = await call(env, token, 'POST', '/api/link', {});
    assert.equal(res.status, 405);

    semSegredo(JSON.stringify(res.json), 'resposta');
    const todas = [];
    for (const h of [{}, { 'X-Forwarded-For': '100.101.102.103' }]) todas.push((await request(env.port, { url: '/api/link', headers: asOwner({ ...bearer(token), ...h }) })).text);
    semSegredo(todas.join('\n'), 'resposta');
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /link: caminho por (xff|heuristica)/);
    semSegredo(log, 'ponte.log');
  } finally {
    env.bridge.stop();
  }
});

test('GET /api/link: Tailscale com a CLI quebrada responde 200 unknown (não derruba a rota)', async () => {
  const env = await boot({ statusJson: fx('status-ok.json') }); // status-ok não traz Peer: sem peers
  try {
    const { token } = await pairDevice(env);
    const res = await call(env, token, 'GET', '/api/link');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.path, 'unknown');
    assert.equal(res.json.region, null);
  } finally {
    env.bridge.stop();
  }
});
