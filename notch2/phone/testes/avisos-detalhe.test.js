// Celular › Tocar no aviso abre o lugar certo (parte 2): GET /api/notice (pedido aberto, os três "saiu", ponte reiniciada, sessão que terminou),
// chave `s` da sessão, `r` e `s` no push, a ordem Host → Origin → dono → Bearer da rota e o log sem id nem texto.
// Tudo em pasta temporária, sem push de verdade e sem o LOCALAPPDATA real.
// Rodar: node --test notch2/phone/testes/avisos-detalhe.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const claude = require('../claude');
const { createNotice, sessionKey } = require('../notice');
const { noticeText } = require('../notice-text');
const { boot, call, cleanup, pairDevice, request, asOwner, bearer, sleep, writeRequest, QUESTIONS } = require('./ajuda');

const ago = (ms) => new Date(Date.now() - ms).toISOString();
const writeSession = (paths, id, over = {}) =>
  fs.writeFileSync(path.join(paths.claude, `${id}.json`), JSON.stringify({ estado: 'pronto', projeto: 'meu-proj', titulo: 'Arrumar o login', resumo: 'Troquei o hash da senha.', fim: ago(5 * 60e3), ...over }));
const notice = (env, token, query) => call(env, token, 'GET', `/api/notice${query}`);

test('pedido aberto: título e linha prontos, o cartão do celular e a contagem; nada de controle nem quebra de linha', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    writeRequest(env.paths, 'perm-1-abc', { ferramenta: 'Bash', titulo: 'Compilar a interface', alvo: 'npm run build\nsegunda linha\u0007', projeto: 'meu-proj' });
    const res = await notice(env, token, '?r=perm-1-abc');
    assert.equal(res.status, 200);
    assert.equal(res.json.kind, 'request');
    assert.equal(res.json.state, 'open');
    assert.equal(res.json.n, 1);
    assert.equal(res.json.title, 'Rodar comando');
    assert.equal(res.json.line, 'Compilar a interface: npm run build segunda linha');
    assert.equal(res.json.request.id, 'perm-1-abc');
    assert.equal(res.json.request.kind, 'permission');
    assert.equal(res.json.request.answerable, true);
    assert.ok(!/[\u0000-\u001f]/.test(res.json.title + res.json.line));
    // dois pedidos: o título conta e a linha termina em "e mais 1"
    writeRequest(env.paths, 'perm-2-abc', { ferramenta: 'Edit', alvo: 'C:\\Projetos\\x\\src\\app.ts', titulo: 'Editando arquivo' });
    const two = await notice(env, token, '?r=perm-2-abc');
    assert.equal(two.json.n, 2);
    assert.equal(two.json.title, '2 pedidos esperando');
    assert.equal(two.json.line, 'app.ts e mais 1');
    // pergunta: o texto da pergunta
    writeRequest(env.paths, 'q-1', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS, alvo: '' });
    const ask = await notice(env, token, '?r=q-1');
    assert.equal(ask.json.request.kind, 'question');
    assert.match(ask.json.line, /^Qual banco usar\? e mais 2$/);
  } finally {
    cleanup(env);
  }
});

test('comando perigoso: a linha avisa "Só no PC"; título e linha respeitam o tamanho', () => {
  const view = { kind: 'permission', tool: 'Bash', title: 'Apagar tudo', target: 'rm -rf /'.padEnd(300, 'x'), danger: 'apaga arquivos', cut: false, questions: [] };
  const text = noticeText(view, 1);
  assert.equal(text.title, 'Rodar comando');
  assert.ok(text.line.endsWith(' · Só no PC'));
  assert.ok(text.line.length <= 140);
  const long = noticeText({ ...view, danger: '', tool: 'mcp__a1b2c3d4-0000-1111-2222-333344445555__' + 'x'.repeat(100) }, 1);
  assert.ok(long.title.length <= 60);
});

test('pedido que saiu: respondido pelo celular (phone), no PC antes do prazo (other) e no prazo do hook (expired)', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    // phone: respondido por esta ponte; vale mesmo antes de o hook apagar o arquivo
    writeRequest(env.paths, 'perm-phone', {});
    assert.equal((await call(env, token, 'POST', '/api/claude/answer', { id: 'perm-phone', decision: 'allow' })).status, 200);
    assert.deepEqual((await notice(env, token, '?r=perm-phone')).json, { kind: 'request', state: 'gone', how: 'phone' });
    fs.rmSync(path.join(env.paths.claudeRequests, 'perm-phone.json')); // o hook apaga ao ler a resposta
    await sleep(120);
    assert.equal((await notice(env, token, '?r=perm-phone')).json.how, 'phone');
    // other: sumiu logo (respondido no PC)
    writeRequest(env.paths, 'perm-pc', {});
    await sleep(120); // a ponte vê o pedido aberto
    fs.rmSync(path.join(env.paths.claudeRequests, 'perm-pc.json'));
    await sleep(120);
    assert.deepEqual((await notice(env, token, '?r=perm-pc')).json, { kind: 'request', state: 'gone', how: 'other' });
    // expired: o hook desistiu aos 5 min (a ponte viu o pedido aberto até ali e ele sumiu no prazo): ninguém respondeu
    writeRequest(env.paths, 'perm-old', { criado: ago(5 * 60e3 - 100) });
    await sleep(120);
    fs.rmSync(path.join(env.paths.claudeRequests, 'perm-old.json'));
    await sleep(120);
    assert.deepEqual((await notice(env, token, '?r=perm-old')).json, { kind: 'request', state: 'gone', how: 'expired' });
    // longe do PC o hook segura o pedido até 9 min: visto aberto aos 6 min e sumido aos 7 = respondido (other); só no prazo longo vira expired
    writeRequest(env.paths, 'perm-longe', { criado: ago(6 * 60e3) });
    await sleep(120);
    fs.rmSync(path.join(env.paths.claudeRequests, 'perm-longe.json'));
    await sleep(120);
    assert.deepEqual((await notice(env, token, '?r=perm-longe')).json, { kind: 'request', state: 'gone', how: 'other' });
    writeRequest(env.paths, 'perm-longe-fim', { criado: ago(9 * 60e3 - 100) });
    await sleep(120);
    fs.rmSync(path.join(env.paths.claudeRequests, 'perm-longe-fim.json'));
    await sleep(120);
    assert.deepEqual((await notice(env, token, '?r=perm-longe-fim')).json, { kind: 'request', state: 'gone', how: 'expired' });
    // nunca existiu (ou ponte reiniciada, sem memória): other
    assert.deepEqual((await notice(env, token, '?r=nunca-vi')).json, { kind: 'request', state: 'gone', how: 'other' });
  } finally {
    cleanup(env);
  }
});

test('memória: 30 min e no máximo 50 itens; sem memória (ponte reiniciada) o pedido que saiu vale "other"', () => {
  let clock = 1_000_000;
  const pending = [];
  const n = createNotice({ paths: { claude: '/nao-existe' }, now: () => clock, listPending: () => pending });
  n.markAnswered('a-1');
  assert.equal(n.request('a-1').how, 'phone');
  clock += 31 * 60e3;
  n.markAnswered('b-1');
  assert.equal(n.request('a-1').how, 'other', 'passou de 30 min: a memória esqueceu');
  for (let i = 0; i < 60; i++) n.markAnswered(`m-${i}`);
  assert.equal(n.request('m-0').how, 'other', 'só os 50 mais novos ficam');
  assert.equal(n.request('m-59').how, 'phone');
  const fresh = createNotice({ paths: { claude: '/nao-existe' }, now: () => clock, listPending: () => pending });
  assert.equal(fresh.request('m-59').how, 'other', 'ponte nova, sem memória');
  assert.equal(fresh.markAnswered(123), undefined, 'id fora do formato é ignorado');
});

test('sessão: `s` é o mesmo para a mesma sessão e `fim`, muda com o fim; a rota devolve o resumo do arquivo da sessão', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    const fim = Date.now() - 5 * 60e3;
    assert.equal(sessionKey('sess-1', fim), sessionKey('sess-1', fim));
    assert.notEqual(sessionKey('sess-1', fim), sessionKey('sess-1', fim + 1000));
    assert.notEqual(sessionKey('sess-1', fim), sessionKey('sess-2', fim));
    assert.match(sessionKey('sess-1', fim), /^[0-9a-f]{16}$/);
    writeSession(env.paths, 'sess-1', { fim: new Date(fim).toISOString(), resumo: 'Resumo\ncom quebra' });
    const s = sessionKey('sess-1', fim);
    const res = await notice(env, token, `?s=${s}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { kind: 'session', state: 'open', project: 'meu-proj', title: 'Arrumar o login', summary: 'Resumo com quebra', endedAt: new Date(fim).toISOString(), error: false, working: false });
    // terminou com erro
    writeSession(env.paths, 'sess-err', { fim: new Date(fim).toISOString(), erro: 'rate_limit', resumo: 'Limite de uso atingido.' });
    assert.equal((await notice(env, token, `?s=${sessionKey('sess-err', fim)}`)).json.error, true);
    // a sessão terminou de novo (fim novo): a ponte lembra do aviso velho e mostra o resumo de agora; sem a memória, a chave velha não casa com nenhuma sessão atual
    writeSession(env.paths, 'sess-1', { fim: new Date(fim + 60e3).toISOString(), resumo: 'Segundo turno' });
    const again = (await notice(env, token, `?s=${s}`)).json;
    assert.equal(again.state, 'open');
    assert.equal(again.summary, 'Segundo turno');
    assert.equal(again.endedAt, new Date(fim + 60e3).toISOString());
    assert.deepEqual(createNotice({ paths: env.paths, listPending: () => [] }).session(s), { kind: 'session', state: 'gone' });
    // sessão que não existe
    assert.deepEqual((await notice(env, token, `?s=${'0'.repeat(16)}`)).json, { kind: 'session', state: 'gone' });
    // trabalhando de novo (o push lembrava dela): ainda abre, dizendo que voltou a trabalhar
    const notifierSide = createNotice({ paths: env.paths, listPending: () => [] });
    notifierSide.rememberSession(s, 'sess-1', fim);
    writeSession(env.paths, 'sess-1', { estado: 'trabalhando', fim: null, resumo: '' });
    const back = notifierSide.session(s);
    assert.equal(back.state, 'open');
    assert.equal(back.working, true);
    assert.equal(back.endedAt, null);
    // arquivo da sessão sumiu
    fs.rmSync(path.join(env.paths.claude, 'sess-1.json'));
    assert.deepEqual(notifierSide.session(s), { kind: 'session', state: 'gone' });
  } finally {
    cleanup(env);
  }
});

test('push: `r` é o pedido mais recente (de qualquer tipo) e `s` bate com a sessão; o texto nunca vai no push', async () => {
  const env = await boot();
  try {
    const calls = [];
    const pusher = { broadcast: async (payload) => (calls.push(payload), 1) };
    let clock = Date.now();
    const n = createNotice({ paths: env.paths, now: () => clock, listPending: () => [] });
    const notifier = claude.createClaudeNotifier({ paths: env.paths, pusher, store: { list: () => [1] }, isAlive: () => true, isGameMode: () => false, now: () => clock, notice: n });
    const tick = async () => (notifier.tick(), notifier.idle());
    writeRequest(env.paths, 'p-velho', { criado: new Date(clock - 40e3).toISOString(), alvo: 'SEGREDO-ALVO' });
    writeRequest(env.paths, 'q-novo', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS, criado: new Date(clock - 25e3).toISOString() });
    await tick();
    assert.ok(calls.length >= 1);
    for (const payload of calls) assert.equal(payload.r, 'q-novo');
    assert.ok(!JSON.stringify(calls).includes('SEGREDO'));
    // "terminou" (Modo fino): s opaco, e a memória leva dela à sessão
    fs.mkdirSync(path.dirname(env.paths.thinOn), { recursive: true });
    fs.writeFileSync(env.paths.thinOn, '');
    await tick(); // arma o Modo fino
    clock += 1000;
    const fim = clock;
    writeSession(env.paths, 'sess-9', { fim: new Date(fim).toISOString(), titulo: 'SEGREDO-TITULO', resumo: 'SEGREDO-RESUMO' });
    await tick();
    const done = calls.find((p) => p.t === 'done');
    assert.ok(done);
    assert.equal(done.s, sessionKey('sess-9', fim));
    assert.deepEqual(Object.keys(done).sort(), ['p', 's', 't']);
    assert.ok(!JSON.stringify(done).includes('SEGREDO'));
    const open = n.session(done.s);
    assert.equal(open.state, 'open');
    assert.equal(open.title, 'SEGREDO-TITULO');
  } finally {
    cleanup(env);
  }
});

test('rota: 400 sem pedido, com os dois, repetido ou fora do formato; 405; 404 em ponte sem a rota não se aplica aqui', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    for (const query of ['', '?', '?r=', '?r=a&s=0123456789abcdef', '?r=a&r=b', '?s=0123456789abcdef&s=0123456789abcdef', '?r=../x', `?r=${'a'.repeat(65)}`, '?r=a%20b', '?s=XYZ', '?s=0123456789ABCDEF', '?s=0123456789abcde', '?x=1']) {
      const res = await notice(env, token, query);
      assert.equal(res.status, 400, query);
      assert.deepEqual(res.json, { error: 'pedido' }, query);
    }
    assert.equal((await call(env, token, 'POST', '/api/notice?r=a-1')).status, 405);
  } finally {
    cleanup(env);
  }
});

test('rota: Host → Origin → dono → Bearer, CORS só da mesma tailnet e preflight sem dado', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    writeRequest(env.paths, 'perm-1', {});
    const url = '/api/notice?r=perm-1';
    assert.equal((await request(env.port, { url, headers: asOwner(), host: 'evil.example.com' })).status, 403, 'Host de fora');
    assert.deepEqual((await request(env.port, { url, headers: { ...asOwner(bearer(token)), Origin: 'https://evil.example.com' } })).json, { error: 'origem' });
    assert.deepEqual((await request(env.port, { url, headers: bearer(token) })).json, { error: 'dono' }, 'sem o dono do Tailscale');
    assert.equal((await request(env.port, { url, headers: { 'Tailscale-User-Login': 'outro@example.com', ...bearer(token) } })).status, 403);
    assert.equal((await request(env.port, { url, headers: asOwner() })).status, 401, 'sem Bearer');
    assert.equal((await request(env.port, { url, headers: asOwner(bearer('X'.repeat(30))) })).status, 401, 'token errado');
    const good = await request(env.port, { url, headers: { ...asOwner(bearer(token)), Origin: 'https://avell.tail1234.ts.net' } });
    assert.equal(good.status, 200);
    assert.equal(good.headers['access-control-allow-origin'], 'https://avell.tail1234.ts.net');
    assert.equal(good.headers['cache-control'], 'no-store');
    const preflight = await request(env.port, { method: 'OPTIONS', url, headers: { Origin: 'https://avell.tail1234.ts.net', 'Access-Control-Request-Method': 'GET' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.text, '');
  } finally {
    cleanup(env);
  }
});

test('log: a consulta do aviso nunca leva id, projeto, título nem texto', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    writeRequest(env.paths, 'perm-SEGREDO-ID', { projeto: 'projeto-secreto', titulo: 'SEGREDO-TITULO', alvo: 'SEGREDO-ALVO' });
    const fim = Date.now() - 60e3;
    writeSession(env.paths, 'sess-SEGREDO', { fim: new Date(fim).toISOString(), projeto: 'projeto-secreto', titulo: 'SEGREDO-TITULO', resumo: 'SEGREDO-RESUMO' });
    await notice(env, token, '?r=perm-SEGREDO-ID');
    await notice(env, token, `?s=${sessionKey('sess-SEGREDO', fim)}`);
    await call(env, token, 'POST', '/api/claude/answer', { id: 'perm-SEGREDO-ID', decision: 'deny' });
    await notice(env, token, '?r=perm-SEGREDO-ID');
    await sleep(100);
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /aviso consultado/);
    for (const secret of ['SEGREDO', 'projeto-secreto', sessionKey('sess-SEGREDO', fim), 'Bearer', token]) assert.ok(!log.includes(secret), `o log não pode levar ${secret}`);
  } finally {
    cleanup(env);
  }
});
