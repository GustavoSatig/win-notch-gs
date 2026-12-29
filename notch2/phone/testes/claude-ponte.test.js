// Ponte inteira (HTTP real em 127.0.0.1, pasta temporária, Tailscale e servidor de push falsos):
// pedidos no estado, resposta, inscrição de push, aviso de 20 s, sentinelas e o hook.js de verdade lendo a resposta da ponte.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { boot, asOwner, bearer, pairDevice, call, request, writeRequest, QUESTIONS, fakePushServer, fakeDevice, sleep, cleanup } = require('./ajuda');

const HOOK = path.join(__dirname, '..', '..', '..', 'notch', 'claude', 'hook.js');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === 'dist' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

test('estado leva os pedidos; resposta pela ponte; segurança igual às outras rotas', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    writeRequest(env.paths, 'sess-1-aaa');
    writeRequest(env.paths, 'sess-1-bbb', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS });
    writeRequest(env.paths, 'desk-123', { origem: 'desktop' });
    const st = await call(env, token, 'GET', '/api/state');
    assert.equal(st.status, 200);
    assert.deepEqual(st.json.claude.requests.map((r) => [r.id, r.kind, r.answerable]), [['sess-1-aaa', 'permission', true], ['sess-1-bbb', 'question', true]].sort());
    assert.equal(st.json.claude.requests[0].target, 'rm -rf SEGREDO-ALVO', 'o alvo aparece só aqui (Bearer + dono)');
    assert.deepEqual(st.json.claude.sessions, []);

    // sem Bearer, sem dono e Host fora: igual às outras rotas
    const body = JSON.stringify({ id: 'sess-1-aaa', decision: 'allow' });
    assert.equal((await request(env.port, { method: 'POST', url: '/api/claude/answer', headers: asOwner(), body })).status, 401);
    assert.equal((await request(env.port, { method: 'POST', url: '/api/claude/answer', headers: bearer(token), body })).status, 403);
    assert.equal((await request(env.port, { method: 'POST', url: '/api/claude/answer', headers: asOwner(bearer(token)), body, host: 'evil.example.com' })).status, 403);
    assert.equal((await call(env, token, 'GET', '/api/claude/answer')).status, 405);
    assert.equal((await call(env, token, 'POST', '/api/claude/answer', 'x'.repeat(5000))).status, 413);
    assert.equal((await request(env.port, { method: 'POST', url: '/api/claude/answer', headers: asOwner(bearer(token)), body: '{nao' })).status, 400);
    // JSON válido que não é objeto (null, 0, texto): 400 e não 500
    for (const raw of ['null', '0', 'false', '"x"', '[]']) {
      assert.equal((await request(env.port, { method: 'POST', url: '/api/claude/answer', headers: asOwner(bearer(token)), body: raw })).status, 400, raw);
      assert.equal((await request(env.port, { method: 'POST', url: '/api/push/subscribe', headers: asOwner(bearer(token)), body: raw })).status, 400, raw);
    }
    assert.equal(fs.existsSync(env.paths.claudeAnswers), false, 'nada gravado até aqui');

    // permitir e depois pergunta por índice
    assert.deepEqual((await call(env, token, 'POST', '/api/claude/answer', { id: 'sess-1-aaa', decision: 'allow' })).json, { ok: true });
    assert.equal(fs.readFileSync(path.join(env.paths.claudeAnswers, 'sess-1-aaa.json'), 'utf8'), '{"decisao":"permitir"}');
    assert.equal((await call(env, token, 'POST', '/api/claude/answer', { id: 'sess-1-aaa', decision: 'deny' })).status, 409);
    assert.equal((await call(env, token, 'POST', '/api/claude/answer', { id: 'desk-123', decision: 'allow' })).status, 400);
    assert.equal((await call(env, token, 'POST', '/api/claude/answer', { id: 'sess-1-bbb', decision: 'answer', answers: [[1], [0]] })).status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(env.paths.claudeAnswers, 'sess-1-bbb.json'), 'utf8')), { decisao: 'responder', respostas: { 'Qual banco usar?': 'Postgres', 'Quais extras?': 'Docker' } });

    // Modo Jogo: o hook não espera mais, a ponte não aceita
    writeRequest(env.paths, 'sess-1-ccc');
    fs.writeFileSync(env.paths.gameFlag, '');
    const game = await call(env, token, 'POST', '/api/claude/answer', { id: 'sess-1-ccc', decision: 'allow' });
    assert.deepEqual([game.status, game.json.error], [409, 'indisponivel']);
    assert.equal((await call(env, token, 'GET', '/api/state')).json.claude.requests.find((r) => r.id === 'sess-1-ccc').answerable, false);

    // log: só a decisão, nunca id, alvo nem conteúdo
    await sleep(100);
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /respondido pelo celular \(allow\)/);
    for (const secret of ['sess-1', 'SEGREDO', 'rm -rf', 'Postgres']) assert.ok(!log.includes(secret), `log vazou ${secret}`);
    // estado.json do host continua sem pedido, token ou alvo
    const hostState = fs.readFileSync(env.paths.state, 'utf8');
    assert.ok(!hostState.includes('SEGREDO') && !hostState.includes(token));
  } finally {
    cleanup(env);
  }
});

test('push: inscrição validada, chave pública, um aviso em 20 s só com payload { t, n, p, id }, 410 apaga, desconectar apaga', async () => {
  const fake = await fakePushServer(201);
  const env = await boot({ pushTransport: fake.transport });
  try {
    const { token, deviceId } = await pairDevice(env);
    const key = await call(env, token, 'GET', '/api/push/key');
    assert.equal(key.status, 200);
    assert.equal(Buffer.from(key.json.key, 'base64url').length, 65);
    assert.equal((await request(env.port, { url: '/api/push/key', headers: asOwner() })).status, 401);
    assert.equal((await request(env.port, { url: '/api/push/key' })).status, 403);

    // inscrição ruim: servidor fora da lista, corpo vazio, JSON ruim
    const dev = fakeDevice();
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', { ...dev.subscription, endpoint: 'https://evil.example.com/x' })).status, 400);
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', {})).status, 400);
    assert.equal((await request(env.port, { method: 'POST', url: '/api/push/subscribe', headers: asOwner(bearer(token)), body: '[' })).status, 400);
    assert.equal((await call(env, token, 'GET', '/api/push/subscribe')).status, 405);
    assert.equal(fs.existsSync(env.paths.push), false);
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', dev.subscription)).status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(env.paths.push, 'utf8')).subs.map((s) => s.deviceId), [deviceId]);

    // pedido parado: nada antes de 20 s (aqui 250 ms), depois um aviso
    writeRequest(env.paths, 'sess-1-aaa', { alvo: 'SEGREDO-ALVO', titulo: 'SEGREDO-TITULO', conversa: 'SEGREDO-CONVERSA', ferramenta: 'Bash', projeto: 'meu-proj' });
    await sleep(120);
    assert.equal(fake.received.length, 0, 'ainda não passou o prazo');
    await sleep(600);
    assert.equal(fake.received.length, 1);
    await sleep(300);
    assert.equal(fake.received.length, 1, 'um por pedido');
    const got = fake.received[0];
    const plain = dev.decrypt(got.body).text;
    assert.deepEqual(JSON.parse(plain), { t: 'claude', n: 1, p: 'meu-proj', id: 'sess-1-aaa', r: 'sess-1-aaa' });
    assert.ok(!plain.includes('SEGREDO') && !plain.includes('Bash'), 'payload nunca leva ferramenta, alvo, título nem conversa');
    assert.equal(got.origHost, 'fcm.googleapis.com');
    assert.match(got.headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);

    // respondido antes do prazo: nenhum aviso
    writeRequest(env.paths, 'sess-1-bbb');
    await call(env, token, 'POST', '/api/claude/answer', { id: 'sess-1-bbb', decision: 'allow' });
    fs.rmSync(path.join(env.paths.claudeRequests, 'sess-1-bbb.json')); // o hook apaga o pedido ao ler a resposta
    await sleep(500);
    assert.equal(fake.received.length, 1);

    // Modo Jogo: sem push mesmo parado
    fs.writeFileSync(env.paths.gameFlag, '');
    writeRequest(env.paths, 'sess-1-ccc');
    await sleep(600);
    assert.equal(fake.received.length, 1, 'Modo Jogo');
    fs.rmSync(env.paths.gameFlag);
    fs.rmSync(path.join(env.paths.claudeRequests, 'sess-1-ccc.json'));

    // sentinelas: endereço de push, chave privada VAPID e token só onde devem estar
    const vapidFile = JSON.parse(fs.readFileSync(env.paths.vapid, 'utf8'));
    await sleep(100);
    for (const file of walk(env.base)) {
      const text = fs.readFileSync(file, 'utf8');
      const name = path.basename(file);
      if (name !== 'push.json') assert.ok(!text.includes('ENDPOINT-SENTINELA'), `endereço de push vazou em ${name}`);
      if (name !== 'vapid.json') assert.ok(!text.includes(vapidFile.jwk.d), `chave privada VAPID vazou em ${name}`);
      if (name !== 'aparelhos.json') assert.ok(!text.includes(token), `token vazou em ${name}`);
      if (name === 'ponte.log') assert.ok(!text.includes('SEGREDO') && !text.includes(dev.subscription.keys.auth), 'log limpo');
    }
    const pushState = (await call(env, token, 'GET', '/api/state')).text;
    assert.ok(!pushState.includes(vapidFile.jwk.d) && !pushState.includes('ENDPOINT-SENTINELA'));

    // remover a inscrição do aparelho
    assert.equal((await call(env, token, 'DELETE', '/api/push/subscribe')).status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(env.paths.push, 'utf8')).subs, []);
    await call(env, token, 'POST', '/api/push/subscribe', dev.subscription);
    // Desconectar o aparelho leva a inscrição junto
    fs.writeFileSync(path.join(env.paths.requests, 'f1.json'), JSON.stringify({ action: 'forget', id: deviceId }));
    await sleep(250);
    assert.deepEqual(JSON.parse(fs.readFileSync(env.paths.push, 'utf8')).subs, []);
  } finally {
    cleanup(env);
    fake.close();
  }
});

test('push: servidor de push diz 410 = inscrição apagada e sem novo envio', async () => {
  const fake = await fakePushServer(410);
  const env = await boot({ pushTransport: fake.transport });
  try {
    const { token } = await pairDevice(env);
    const dev = fakeDevice();
    await call(env, token, 'POST', '/api/push/subscribe', dev.subscription);
    writeRequest(env.paths, 'sess-1-aaa');
    await sleep(900);
    assert.equal(fake.received.length, 1);
    assert.deepEqual(JSON.parse(fs.readFileSync(env.paths.push, 'utf8')).subs, [], '410 apagou a inscrição');
    writeRequest(env.paths, 'sess-1-bbb');
    await sleep(700);
    assert.equal(fake.received.length, 1, 'sem inscrição não há envio');
  } finally {
    cleanup(env);
    fake.close();
  }
});

test('hook.js de verdade: Permitir, Negar, Terminal e pergunta respondidos pela ponte chegam ao Claude Code do jeito certo', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    const keepAlive = setInterval(() => fs.writeFileSync(env.paths.heartbeat, ''), 500);
    keepAlive.unref();
    const runHook = (session, tool, input) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [HOOK, 'PermissionRequest'], { env: { ...process.env, NOTCH_DATA_DIR: env.base, LOCALAPPDATA: path.dirname(env.base) } });
        let out = '';
        child.stdout.on('data', (d) => (out += d));
        child.on('close', () => resolve(out));
        child.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: session, cwd: 'C:/x/proj', tool_name: tool, tool_input: input }));
      });
    /** Espera o pedido do hook aparecer no estado da ponte e responde por ela */
    async function respond(session, body) {
      for (let i = 0; i < 60; i++) {
        const st = await call(env, token, 'GET', '/api/state');
        const found = st.json.claude.requests.find((r) => r.id.startsWith(session.slice(0, 8)));
        if (found) {
          const res = await call(env, token, 'POST', '/api/claude/answer', { id: found.id, ...body });
          return { found, res };
        }
        await sleep(100);
      }
      throw new Error('pedido não apareceu');
    }
    const out = {};
    // Permitir
    let hook = runHook('hook-allow-1', 'Bash', { command: 'ls -la', description: 'lista' });
    let r = await respond('hook-allow-1', { decision: 'allow' });
    assert.equal(r.res.status, 200);
    assert.equal(r.found.kind, 'permission');
    assert.equal(r.found.target, 'ls -la');
    assert.equal(r.found.project, 'proj');
    out.allow = JSON.parse(await hook);
    assert.deepEqual(out.allow, { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
    // Negar
    hook = runHook('hook-deny-2', 'Bash', { command: 'rm -rf /' });
    r = await respond('hook-deny-2', { decision: 'deny' });
    assert.equal(r.res.status, 200);
    out.deny = JSON.parse(await hook);
    assert.equal(out.deny.hookSpecificOutput.decision.behavior, 'deny');
    // Terminal: o hook não escreve nada e o Claude Code pergunta no terminal
    hook = runHook('hook-term-3', 'Bash', { command: 'echo oi' });
    r = await respond('hook-term-3', { decision: 'terminal' });
    assert.equal(r.res.status, 200);
    assert.equal(await hook, '');
    // Pergunta (AskUserQuestion) respondida por índice: libera a ferramenta já com as respostas
    const questions = [
      { question: 'Qual banco usar?', header: 'Banco', multiSelect: false, options: [{ label: 'Oracle', description: 'o de sempre' }, { label: 'Postgres', description: 'outro' }] },
      { question: 'Quais extras?', header: 'Extras', multiSelect: true, options: [{ label: 'Docker', description: '' }, { label: 'CI', description: '' }] },
    ];
    hook = runHook('hook-ask-4', 'AskUserQuestion', { questions });
    r = await respond('hook-ask-4', { decision: 'answer', answers: [[1], [0, 1]] });
    assert.equal(r.found.kind, 'question');
    assert.equal(r.res.status, 200);
    const asked = JSON.parse(await hook);
    assert.equal(asked.hookSpecificOutput.decision.behavior, 'allow');
    assert.deepEqual(asked.hookSpecificOutput.decision.updatedInput.answers, { 'Qual banco usar?': 'Postgres', 'Quais extras?': 'Docker, CI' });
    // o hook apagou o pedido e a resposta ao terminar
    await sleep(100);
    assert.deepEqual(fs.readdirSync(env.paths.claudeRequests), []);
    assert.deepEqual(fs.readdirSync(env.paths.claudeAnswers), []);
    clearInterval(keepAlive);
  } finally {
    cleanup(env);
  }
});

test('hook.js de verdade: comando perigoso pelo celular só aceita Negar (Permitir = 400 so-no-pc e o hook segue esperando); comando cortado pode ser permitido', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    const keepAlive = setInterval(() => fs.writeFileSync(env.paths.heartbeat, ''), 500);
    keepAlive.unref();
    const runHook = (session, input) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [HOOK, 'PermissionRequest'], { env: { ...process.env, NOTCH_DATA_DIR: env.base, LOCALAPPDATA: path.dirname(env.base) } });
        let out = '';
        child.stdout.on('data', (d) => (out += d));
        child.on('close', () => resolve(out));
        child.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: session, cwd: 'C:/x/proj', tool_name: 'Bash', tool_input: input }));
      });
    const find = async (session) => {
      for (let i = 0; i < 60; i++) {
        const st = await call(env, token, 'GET', '/api/state');
        const found = st.json.claude.requests.find((r) => r.id.startsWith(session.slice(0, 8)));
        if (found) return found;
        await sleep(100);
      }
      throw new Error('pedido não apareceu');
    };
    // perigoso: Permitir recusado, o hook continua esperando, Negar chega
    let hook = runHook('perigo-aaa-1', { command: 'git reset --hard origin/main' });
    let found = await find('perigo-aaa-1');
    assert.equal(found.danger, 'pode perder trabalho do git');
    assert.equal(found.cut, false);
    let res = await call(env, token, 'POST', '/api/claude/answer', { id: found.id, decision: 'allow' });
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'so-no-pc');
    assert.equal(fs.existsSync(path.join(env.paths.claudeAnswers, `${found.id}.json`)), false, 'nada foi gravado: o hook segue esperando');
    res = await call(env, token, 'POST', '/api/claude/answer', { id: found.id, decision: 'deny' });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(await hook).hookSpecificOutput.decision.behavior, 'deny');
    // comando normal e cortado: o celular pode permitir; o hook devolve só o allow (nada de regra)
    const comprido = `echo ${'a'.repeat(260)}`;
    hook = runHook('cortado-bb-2', { command: comprido });
    found = await find('cortado-bb-2');
    assert.equal(found.danger, '');
    assert.equal(found.cut, true);
    assert.ok(!JSON.stringify(found).includes('alvoInteiro'), 'a ponte não manda o comando inteiro');
    res = await call(env, token, 'POST', '/api/claude/answer', { id: found.id, decision: 'allow', always: true });
    assert.equal(res.status, 200);
    assert.deepEqual(JSON.parse(await hook), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
    clearInterval(keepAlive);
  } finally {
    cleanup(env);
  }
});
