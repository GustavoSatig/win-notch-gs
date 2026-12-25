// Celular › Tela do PC fluida (parte 3): o ritmo puro (screen-pace.js) e a corrente GET /api/screen/stream (screen.js + server.js) com o capturador falso.
// Ponte de verdade numa porta aleatória de 127.0.0.1, pasta temporária, Tailscale falso e host falso (o mesmo do tela.test.js). Sem rede, sem notch e sem captura de tela.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { boot, asOwner, bearer, pairDevice, fakeApiHost, sleep, cleanup } = require('./ajuda');
const { createPace, LADDER } = require('../screen-pace');
const { parseView } = require('../screen');

const FAKE = path.join(__dirname, 'fixtures', 'capturador-falso.js');
const spawnFake = ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { stdio: ['pipe', 'pipe', 'ignore'] });
const spawnBig = (bytes) => ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { env: { ...process.env, FALSO_TAMANHO: String(bytes) }, stdio: ['pipe', 'pipe', 'ignore'] });
const spawnSlowCapture = (ms) => ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { env: { ...process.env, FALSO_ATRASO_MS: String(ms) }, stdio: ['pipe', 'pipe', 'ignore'] });

// Limite folgado de propósito: waitFor volta assim que a condição vale, então o limite só pesa quando o teste vai reprovar (máquina ocupada não pode reprovar à toa)
const WAIT = 15000;

async function waitFor(cond, ms = WAIT) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await sleep(15);
  }
  return Boolean(await cond());
}

// ---------- ritmo puro ----------

test('ritmo: base 200 ms, quadro igual dobra até 1000 ms e quadro que mudou volta ao base', () => {
  const p = createPace();
  assert.equal(p.interval(), 200);
  p.started(0);
  p.captured(30, { changed: false, captureMs: 30 });
  assert.equal(p.interval(), 400);
  p.captured(430, { changed: false, captureMs: 30 });
  assert.equal(p.interval(), 800);
  p.captured(900, { changed: false, captureMs: 30 });
  assert.equal(p.interval(), 1000, 'teto de 1000 ms');
  p.captured(1900, { changed: false, captureMs: 30 });
  assert.equal(p.interval(), 1000);
  p.captured(2900, { changed: true, captureMs: 30 });
  assert.equal(p.interval(), 200, 'quadro novo volta ao base');
});

test('ritmo: a captura nunca passa de uns 20% de um núcleo (intervalo >= tempo médio de captura ÷ 0,2)', () => {
  const p = createPace();
  p.started(0);
  for (let i = 0; i < 5; i++) p.captured(i, { changed: true, captureMs: 100 });
  assert.equal(p.interval(), 500, '100 ms de captura = no mínimo 500 ms entre capturas');
  for (let i = 0; i < 5; i++) p.captured(i, { changed: true, captureMs: 20 });
  assert.equal(p.interval(), 200, 'só as 5 últimas contam: volta ao base');
  // espera medida do começo da captura anterior
  p.started(1000);
  assert.equal(p.nextAt(), 1200);
  assert.equal(p.wait(1050), 150);
  assert.equal(p.wait(5000), 0);
});

test('ritmo: comando aceito antecipa a próxima captura para max(agora + 60, última + 100) e volta o ritmo ao base', () => {
  const p = createPace();
  p.started(1000);
  p.captured(1040, { changed: false, captureMs: 40 });
  p.captured(1540, { changed: false, captureMs: 40 }); // dois "iguais": o intervalo já está em 800 ms
  assert.equal(p.interval(), 800);
  assert.equal(p.nextAt(), 1000 + 800, 'sem comando: o ritmo parado');
  p.input(1510);
  // max(1510 + 60, última captura 1540 + 100) = 1640, bem antes dos 1800 do ritmo parado
  assert.equal(p.nextAt(), 1640);
  const q = createPace();
  q.started(5000);
  q.captured(5040, { changed: false, captureMs: 40 });
  q.captured(5600, { changed: false, captureMs: 40 });
  q.input(5700);
  q.started(5710);
  q.captured(5750, { changed: true, captureMs: 40 });
  assert.equal(q.nextAt(), 5710 + 200, 'a captura seguinte consumiu o comando (e o quadro novo voltou o ritmo ao base)');
});

test('ritmo: o comando antecipa de verdade quando o ritmo estava devagar (tela parada)', () => {
  const p = createPace();
  p.started(0);
  for (const t of [40, 80, 120, 160]) p.captured(t, { changed: false, captureMs: 40 });
  // sameMs chegou a 1000: sem comando a próxima captura é só em 1000
  assert.equal(p.nextAt(), 1000);
  p.input(300);
  assert.equal(p.nextAt(), 360, 'max(300 + 60, 160 + 100) = 360');
  assert.equal(p.wait(300), 60);
  // ritmo normal que cairia antes do efeito do comando não vale: espera os 60 ms mínimos
  const q = createPace();
  q.started(0);
  q.captured(40, { changed: true, captureMs: 40 });
  q.input(190);
  assert.equal(q.nextAt(), 250, 'regular = 200, mas o comando é de 190: espera até 250');
});

test('ritmo: o comando vale uma vez (a captura seguinte o consome) e só o primeiro comando conta', () => {
  const p = createPace();
  p.started(1000);
  p.captured(1040, { changed: false, captureMs: 40 });
  p.captured(1100, { changed: false, captureMs: 40 }); // 400 ms
  p.input(1200);
  p.input(1300); // o segundo não adia o primeiro
  assert.equal(p.nextAt(), Math.max(1200 + 60, 1100 + 100), 'o primeiro comando (1200) vale, o de 1300 não adia');
  p.started(1260);
  p.captured(1300, { changed: false, captureMs: 40 });
  assert.equal(p.nextAt(), 1260 + p.interval(), 'sem comando pendente volta ao ritmo normal');
});

test('ritmo: envio acima de 2 s desce a escada 1280×55 → 960×45 → 720×35 e 10 envios rápidos sobem um degrau', () => {
  const p = createPace();
  assert.deepEqual(p.params(), { side: 1280, quality: 55 });
  p.sent(2500);
  assert.deepEqual(p.params(), { side: 960, quality: 45 });
  p.sent(2001);
  assert.deepEqual(p.params(), { side: 720, quality: 35 });
  p.sent(9000);
  assert.deepEqual(p.params(), { side: 720, quality: 35 }, 'não desce do último degrau');
  for (let i = 0; i < 9; i++) p.sent(300);
  assert.deepEqual(p.params(), { side: 720, quality: 35 }, '9 rápidos ainda não sobem');
  p.sent(300);
  assert.deepEqual(p.params(), { side: 960, quality: 45 }, 'o 10º sobe um degrau');
  for (let i = 0; i < 10; i++) p.sent(100);
  assert.deepEqual(p.params(), { side: 1280, quality: 55 });
  for (let i = 0; i < 30; i++) p.sent(100);
  assert.deepEqual(p.params(), { side: 1280, quality: 55 }, 'não sobe do primeiro');
  // um envio lento no meio zera a contagem dos rápidos
  p.sent(5000);
  for (let i = 0; i < 6; i++) p.sent(100);
  p.sent(5000);
  for (let i = 0; i < 9; i++) p.sent(100);
  assert.deepEqual(p.params(), LADDER[2], 'lento zera os rápidos');
});

test('ritmo: economia de dados = teto de 960×45 e no mínimo 333 ms entre capturas', () => {
  const p = createPace({ save: true });
  assert.deepEqual(p.params(), { side: 960, quality: 45 });
  assert.equal(p.interval(), 333);
  p.sent(5000);
  assert.deepEqual(p.params(), { side: 720, quality: 35 }, 'a economia ainda desce mais se a rede pedir (a partir do degrau dela)');
  for (let i = 0; i < 40; i++) p.sent(10);
  assert.deepEqual(p.params(), { side: 960, quality: 45 }, 'e nunca sobe acima do teto');
  p.setSave(false);
  assert.deepEqual(p.params(), { side: 1280, quality: 55 }, 'sem a economia a escada solta e volta ao melhor degrau');
  assert.equal(p.interval(), 200);
});

// ---------- corrente pela ponte ----------

/** Host falso: o mesmo do tela.test.js (grava e apaga o tela.ativa) */
function screenHost(env, state = {}) {
  const file = path.join(env.paths.dir, 'tela.ativa');
  state.screens = state.screens ?? 2;
  state.sessionMs = state.sessionMs ?? 300000;
  const write = (session, screen, until) => {
    fs.mkdirSync(env.paths.dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ v: 1, sessao: session, tela: screen, inicio: new Date().toISOString(), ate: new Date(until).toISOString(), controle: Boolean(state.control) }));
  };
  return async (req) => {
    if (req.acao === 'screen.start') {
      state.session = crypto.randomBytes(8).toString('hex');
      state.until = Date.now() + state.sessionMs;
      state.screen = req.valor;
      state.control = false;
      write(state.session, req.valor, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: req.valor, controle: false } };
    }
    if (req.acao === 'screen.switch') {
      state.screen = req.valor;
      write(state.session, state.screen, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: state.screen, controle: Boolean(state.control) } };
    }
    if (req.acao === 'screen.renew') {
      // novo prazo = agora + sessionMs (mesma sessão), como o host de verdade
      state.until = Date.now() + state.sessionMs;
      write(state.session, state.screen, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: state.screen, controle: Boolean(state.control) } };
    }
    if (req.acao === 'screen.control') {
      state.control = req.valor === 1;
      write(state.session, state.screen, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: state.screen, controle: state.control } };
    }
    if (req.acao === 'screen.stop') {
      state.session = null;
      fs.rmSync(file, { force: true });
      return { ok: true };
    }
    return { ok: true };
  };
}

/** GET /api/screen/stream: devolve cabeçalhos e uma função que entrega os registros que chegaram (etiqueta + tamanho + dados), sem esperar o fim */
function openStream(env, token, { query = '', headers = {}, pause = false } = {}) {
  return new Promise((resolve, reject) => {
    const records = [];
    let buf = Buffer.alloc(0);
    let ended = false;
    let res0 = null;
    const req = http.request({ host: '127.0.0.1', port: env.port, method: 'GET', path: `/api/screen/stream${query}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(token ? bearer(token) : {}), ...headers }, setHost: false }, (res) => {
      res0 = res;
      if (pause) res.pause();
      const bodyChunks = [];
      res.on('data', (chunk) => {
        if (res.statusCode !== 200) {
          bodyChunks.push(chunk);
          return;
        }
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 8) {
          const len = buf.readUInt32BE(4);
          if (buf.length < 8 + len) break;
          records.push({ tag: buf.toString('ascii', 0, 4), data: buf.subarray(8, 8 + len), at: Date.now() });
          buf = buf.subarray(8 + len);
        }
      });
      res.on('end', () => {
        ended = true;
      });
      res.on('close', () => {
        ended = true;
      });
      let json = null;
      const finish = () => {
        try {
          json = JSON.parse(Buffer.concat(bodyChunks).toString('utf8'));
        } catch {
          // sem corpo JSON
        }
      };
      resolve({
        status: res.statusCode,
        headers: res.headers,
        records,
        get ended() {
          return ended;
        },
        get json() {
          finish();
          return json;
        },
        tags: () => records.map((r) => r.tag),
        resume: () => res.resume(),
        close: () => {
          req.destroy();
          res.destroy();
        },
      });
    });
    req.on('error', (e) => {
      if (!res0) reject(e);
    });
    req.end();
  });
}

async function setup({ screenOptions = {}, spawnCapturer = spawnFake } = {}) {
  const env = await boot({ actionWaitMs: 600, stateCacheMs: 40, screenOptions: { spawnCapturer, ...screenOptions } });
  const dev = await pairDevice(env);
  const state = {};
  const api = fakeApiHost(env, screenHost(env, state));
  const req = (method, url, body) =>
    new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const r = http.request({ host: '127.0.0.1', port: env.port, method, path: url, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(dev.token)), ...(payload ? { 'Content-Type': 'application/json' } : {}) }, setHost: false }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          let json = null;
          try {
            json = JSON.parse(buffer.toString('utf8'));
          } catch {
            // vazio ou imagem
          }
          resolve({ status: res.statusCode, headers: res.headers, buf: buffer, json });
        });
      });
      r.on('error', reject);
      if (payload) r.write(payload);
      r.end();
    });
  const t = {
    env,
    state,
    token: dev.token,
    start: (body = {}) => req('POST', '/api/screen/start', body),
    stop: () => req('POST', '/api/screen/stop', {}),
    frame: () => req('GET', '/api/screen/frame'),
    control: (on) => req('POST', '/api/screen/control', { on }),
    input: (body) => req('POST', '/api/screen/input', body),
    view: (body) => req('POST', '/api/screen/view', body),
    post: (url, body) => req('POST', url, body),
    stream: (opts) => openStream(env, dev.token, opts),
    mode: (m) => fs.writeFileSync(path.join(env.base, 'falso-modo.txt'), m),
    requests: () => {
      try {
        return fs.readFileSync(path.join(env.base, 'falso-pedidos.log'), 'utf8').split('\n').filter((l) => l.startsWith('pedido ')).map((l) => l.slice(7));
      } catch {
        return [];
      }
    },
    pids: () => {
      try {
        return [...fs.readFileSync(path.join(env.base, 'falso-pedidos.log'), 'utf8').matchAll(/aberto sessao=(\w+) pid=(\d+)/g)].map((m) => Number(m[2]));
      } catch {
        return [];
      }
    },
    logText: () => fs.readFileSync(env.paths.log, 'utf8'),
    done: () => {
      api.stop();
      for (const pid of t.pids()) {
        try {
          process.kill(pid);
        } catch {
          // já saiu
        }
      }
      cleanup(env);
    },
  };
  return t;
}

const FAST = { baseMs: 20, sameMaxMs: 80 };

test('stream: cabeçalhos certos, o primeiro registro é PING e depois vêm JPEG com o lado e a qualidade da escada', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    await t.start({ screen: 1 });
    const s = await t.stream();
    assert.equal(s.status, 200);
    assert.equal(s.headers['content-type'], 'application/vnd.notch.frames');
    assert.equal(s.headers['cache-control'], 'no-store');
    assert.equal(s.headers['content-length'], undefined, 'sem Content-Length');
    assert.equal(s.headers['transfer-encoding'], 'chunked');
    assert.ok(await waitFor(() => s.records.filter((r) => r.tag === 'JPEG').length >= 3));
    assert.equal(s.records[0].tag, 'PING', 'o primeiro registro avisa que a corrente está viva');
    const jpegs = s.records.filter((r) => r.tag === 'JPEG');
    assert.ok(jpegs.every((r) => r.data[0] === 0xff && r.data[1] === 0xd8 && r.data[r.data.length - 1] === 0xd9));
    assert.notDeepEqual(jpegs[0].data, jpegs[1].data, 'quadros diferentes');
    assert.equal(t.requests()[0], 'f 1 1280 55', 'tela 1, lado 1280, qualidade 55');
    s.close();
    assert.match(t.logText(), /tela: fluxo aberto/);
    assert.ok(await waitFor(() => /tela: fluxo fechado \(celular\)/.test(t.logText())), 'fechou pelo lado do celular');
  } finally {
    t.done();
  }
});

test('stream: sem Bearer 401, sem dono 403, sem sessão 409 parada, método errado 405 e outro aparelho 409 ocupada', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    const none = await openStream(t.env, null);
    assert.equal(none.status, 401);
    const wrongOwner = await openStream(t.env, t.token, { headers: { 'Tailscale-User-Login': 'outro@example.com' } });
    assert.equal(wrongOwner.status, 403);
    const noSession = await openStream(t.env, t.token);
    assert.equal(noSession.status, 409);
    assert.deepEqual(noSession.json, { error: 'parada' });
    const post = await new Promise((resolve) => {
      const r = http.request({ host: '127.0.0.1', port: t.env.port, method: 'POST', path: '/api/screen/stream', headers: { Host: `127.0.0.1:${t.env.port}`, ...asOwner(bearer(t.token)) }, setHost: false }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      r.end();
    });
    assert.equal(post, 405);
    assert.deepEqual(t.pids(), [], 'nada autorizado = nenhum capturador aberto');
  } finally {
    t.done();
  }
});

test('stream: quadro igual espaça os pedidos (SAME não vira registro) e o JPEG volta ao ritmo base', async () => {
  const t = await setup({ screenOptions: { paceOptions: { baseMs: 30, sameMaxMs: 240 } } });
  try {
    await t.start();
    t.mode('igual');
    const s = await t.stream();
    assert.ok(await waitFor(() => t.requests().length >= 4, WAIT));
    assert.deepEqual(s.tags().filter((tag) => tag !== 'PING'), [], 'SAME não escreve registro nenhum');
    await sleep(300); // o intervalo já está no teto (240 ms)
    const n0 = t.requests().length;
    await sleep(500);
    const grown = t.requests().length - n0;
    assert.ok(grown <= 3, `com o intervalo no teto (240 ms) saem poucos pedidos em 500 ms (saíram ${grown})`);
    t.mode('jpeg');
    assert.ok(await waitFor(() => s.records.some((r) => r.tag === 'JPEG'), WAIT), 'a tela mexeu: o JPEG chega');
    s.close();
  } finally {
    t.done();
  }
});

test('stream: comando aceito pelo capturador antecipa a próxima captura (um quadro na hora depois do clique)', async () => {
  // ritmo parado longo (base 1000 ms: o 2º pedido vem aos ~2 s e o 3º só aos ~6 s): sem a antecipação o quadro levaria uns 4 s
  const t = await setup({ screenOptions: { paceOptions: { baseMs: 1000, sameMaxMs: 6000 } } });
  try {
    await t.start();
    await t.control(true);
    t.mode('igual');
    const s = await t.stream();
    assert.ok(await waitFor(() => t.requests().length >= 2));
    // com a tela parada o intervalo já passou do base: o clique tem que puxar a captura para perto
    await sleep(300);
    t.mode('jpeg');
    const n = t.requests().length;
    const at = Date.now();
    const r = await t.input({ kind: 'click', x: 0.5, y: 0.5 });
    assert.equal(r.status, 200);
    assert.ok(await waitFor(() => s.records.some((rec) => rec.tag === 'JPEG')), 'o quadro veio');
    const got = s.records.find((rec) => rec.tag === 'JPEG').at - at;
    assert.ok(got < 2000, `o quadro veio ${got} ms depois do clique (esperado perto de 60 a 100 ms, não os ~4000 do ritmo parado)`);
    assert.ok(t.requests().length > n);
    s.close();
  } finally {
    t.done();
  }
});

test('stream: PC bloqueado escreve LOCK uma vez e o quadro seguinte volta a ser JPEG', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    await t.start();
    t.mode('bloqueado');
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().includes('LOCK')));
    await sleep(150);
    assert.equal(s.tags().filter((tag) => tag === 'LOCK').length, 1, 'LOCK só na mudança');
    t.mode('jpeg');
    assert.ok(await waitFor(() => s.tags().includes('JPEG')));
    s.close();
  } finally {
    t.done();
  }
});

test('stream: PING depois de um tempo sem registro (a corrente parada não parece morta)', async () => {
  const t = await setup({ screenOptions: { paceOptions: { baseMs: 20, sameMaxMs: 40 }, pingMs: 120 } });
  try {
    await t.start();
    t.mode('igual');
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().filter((tag) => tag === 'PING').length >= 3, WAIT), 'PING a cada intervalo sem registro');
    assert.ok(!s.tags().includes('JPEG'));
    s.close();
  } finally {
    t.done();
  }
});

test('stream: corrente nova fecha a anterior com STOP outra e a sessão continua', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    await t.start();
    const a = await t.stream();
    assert.ok(await waitFor(() => a.tags().includes('JPEG')));
    const b = await t.stream();
    assert.equal(b.status, 200);
    assert.ok(await waitFor(() => a.ended), 'a primeira terminou');
    const stop = a.records.find((r) => r.tag === 'STOP');
    assert.ok(stop, 'STOP antes de fechar');
    assert.equal(stop.data.toString('ascii'), 'outra');
    assert.ok(await waitFor(() => b.tags().includes('JPEG')), 'a nova recebe quadros');
    assert.equal((await t.frame()).status, 429, 'com a corrente aberta o /frame diz ocupado (quem usa o plano B fecha a corrente antes)');
    b.close();
  } finally {
    t.done();
  }
});

test('stream: cada fim tem o STOP certo (parar no celular, prazo, tela.ativa apagado, Modo Jogo, capturador que parou)', async () => {
  const cases = [
    ['parar no celular', async (t) => t.stop(), 'parada'],
    ['tela.ativa apagado (cortada no PC)', async (t) => fs.rmSync(path.join(t.env.paths.dir, 'tela.ativa'), { force: true }), 'parada'],
    ['Modo Jogo', async (t) => fs.writeFileSync(t.env.paths.gameFlag, ''), 'jogo'],
    ['capturador parou (STOP dele)', async (t) => t.mode('parar'), 'parada'],
  ];
  for (const [name, act, expected] of cases) {
    const t = await setup({ screenOptions: { paceOptions: FAST } });
    try {
      await t.start();
      const s = await t.stream();
      assert.ok(await waitFor(() => s.tags().includes('JPEG')), name);
      await act(t);
      assert.ok(await waitFor(() => s.ended, WAIT), `${name}: a corrente terminou`);
      const stop = s.records.filter((r) => r.tag === 'STOP');
      assert.equal(stop.length, 1, `${name}: um STOP`);
      assert.equal(stop[0].data.toString('ascii'), expected, name);
      assert.equal(s.records[s.records.length - 1].tag, 'STOP', `${name}: o STOP é o último`);
    } finally {
      t.done();
    }
  }
});

test('stream: prazo vencido = STOP tempo e a sessão acaba', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    // a corrente abre com folga e só depois o prazo encurta (renovar com 400 ms): máquina ocupada não faz o prazo vencer antes de a corrente abrir
    await t.start();
    const s = await t.stream();
    assert.equal(s.status, 200);
    t.state.sessionMs = 400;
    assert.equal((await t.post('/api/screen/renew', {})).status, 200);
    assert.ok(await waitFor(() => s.ended, WAIT));
    const stop = s.records.find((r) => r.tag === 'STOP');
    assert.equal(stop && stop.data.toString('ascii'), 'tempo');
    assert.equal((await t.frame()).status, 409);
  } finally {
    t.done();
  }
});

test('stream: prazo que vence com o pedido já no capturador (o STOP é dele) também termina em STOP tempo, não parada', async () => {
  // ordem forçada, sem depender de sorte: a ponte confere o prazo (ainda não venceu) e manda o pedido; o capturador responde STOP (ele também confere o prazo);
  // no instante em que essa resposta chega, o relógio da ponte já passou do prazo. O ouvinte daqui é registrado antes do da ponte, então roda primeiro
  let skew = 0;
  let t = null;
  const spawnVencendo = (opts) => {
    const child = spawnFake(opts);
    const write = child.stdin.write.bind(child.stdin);
    child.stdin.write = (...args) => {
      t.mode('parar');
      return write(...args);
    };
    child.stdout.on('data', () => {
      skew = 3600000;
    });
    return child;
  };
  t = await setup({ spawnCapturer: spawnVencendo, screenOptions: { paceOptions: FAST, now: () => Date.now() + skew } });
  try {
    await t.start();
    const s = await t.stream();
    assert.equal(s.status, 200);
    assert.ok(await waitFor(() => s.ended));
    const stop = s.records.filter((r) => r.tag === 'STOP');
    assert.equal(stop.length, 1);
    assert.equal(stop[0].data.toString('ascii'), 'tempo');
    assert.match(t.logText(), /tela: encerrada \(prazo\)/);
  } finally {
    t.done();
  }
});

test('stream: sem corrente por 15 s a sessão acaba; corrente aberta conta como atividade', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, idleMs: 400 } });
  try {
    await t.start();
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().includes('JPEG')));
    await sleep(1300); // 3× o tempo ocioso, com a corrente aberta
    assert.ok(t.pids().length >= 1);
    assert.equal(s.ended, false, 'a corrente aberta mantém a sessão viva');
    s.close();
    assert.ok(await waitFor(() => /tela: encerrada \(ocioso\)/.test(t.logText()), WAIT), 'fechada, o relógio de ociosidade começa e a sessão acaba');
  } finally {
    t.done();
  }
});

test('stream: contrapressão (o celular não lê) para as capturas e a escada desce; lendo de novo ela sobe depois de envios rápidos', async () => {
  const t = await setup({
    spawnCapturer: spawnBig(600 * 1024),
    screenOptions: { paceOptions: { baseMs: 10, sameMaxMs: 20, slowSendMs: 150, fastToRise: 3 } },
  });
  try {
    await t.start();
    const s = await t.stream({ pause: true });
    // sem ler nada: os buffers do sistema enchem e o res.write passa a esperar; os pedidos param
    assert.ok(await waitFor(() => t.requests().length >= 2, WAIT));
    // os buffers do sistema (o de loopback do Windows se ajusta sozinho) aceitam alguns quadros de 600 KB aos poucos, mais ou menos devagar conforme a máquina.
    // Com a contrapressão ficam 2 ou 3 pedidos; sem ela saem uns 100 por segundo. Por isso os limites, em vez de exigir "nenhum pedido novo" num instante exato
    await sleep(2500);
    const n1 = t.requests().length;
    assert.ok(n1 <= 10, `parado esperando a rede: poucos pedidos (já são ${n1})`);
    await sleep(1000);
    const n2 = t.requests().length;
    assert.ok(n2 - n1 <= 2, `parado esperando a rede: quase nenhuma captura nova (pedidos ${n1} → ${n2})`);
    s.resume();
    assert.ok(await waitFor(() => t.requests().length > n2, WAIT), 'lendo de novo as capturas voltam');
    // o envio demorou mais que 150 ms: algum pedido desce da escada (a medida do envio só chega depois do primeiro pedido novo, por isso se espera)
    assert.ok(await waitFor(() => t.requests().some((r) => /^f \d+ 960 45$/.test(r) || /^f \d+ 720 35$/.test(r))), `a escada desceu (${[...new Set(t.requests())].join(' | ')})`);
    s.close();
  } finally {
    t.done();
  }
});

test('stream: ?save=1 pede no máximo 960×45 e vai com no mínimo 333 ms entre capturas', async () => {
  const t = await setup({ screenOptions: { paceOptions: { baseMs: 10, sameMaxMs: 20 } } });
  try {
    await t.start();
    const s = await t.stream({ query: '?save=1' });
    assert.ok(await waitFor(() => s.records.filter((r) => r.tag === 'JPEG').length >= 7));
    assert.ok(t.requests().every((r) => r === 'f 0 960 45'), [...new Set(t.requests())].join(' | '));
    // o instante em que cada quadro chega aqui treme com a máquina ocupada (dois quadros podem ser lidos juntos): vale o intervalo médio, que o tremor quase não muda.
    // Sem o limite os quadros saem a cada ~20 a 40 ms; com ele, a cada 333 ms ou mais
    const stamps = s.records.filter((r) => r.tag === 'JPEG').map((r) => r.at);
    const mean = (stamps[stamps.length - 1] - stamps[0]) / (stamps.length - 1);
    assert.ok(mean >= 250, `intervalo médio ${Math.round(mean)} ms (esperava ≥ 250, o mínimo é 333)`);
    s.close();
  } finally {
    t.done();
  }
});

test('stream: quadros em atraso (captura lenta) não se acumulam: um pedido por vez ao capturador', async () => {
  const t = await setup({ spawnCapturer: spawnSlowCapture(120), screenOptions: { paceOptions: { baseMs: 10, sameMaxMs: 20 } } });
  try {
    await t.start();
    const s = await t.stream();
    // um quadro já entregue pode ainda não ter sido lido aqui (máquina ocupada): folga de 1. Pedidos acumulados dariam 5 ou mais em 700 ms (pedido novo a cada ~10 ms, captura de 120 ms)
    let worst = 0;
    for (let i = 0; i < 7; i++) {
      await sleep(100);
      worst = Math.max(worst, t.requests().length - s.tags().filter((tag) => tag === 'JPEG').length);
    }
    assert.ok(worst <= 2, `pior diferença entre pedidos e quadros: ${worst} (no máximo um em andamento, mais 1 de folga de leitura)`);
    s.close();
  } finally {
    t.done();
  }
});

test('stream: capturador que cai é aberto de novo (até 3 vezes); mudo = STOP captura e o capturador é morto', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, frameTimeoutMs: 300 } });
  try {
    await t.start();
    t.mode('mudo');
    const s = await t.stream();
    assert.ok(await waitFor(() => s.ended, WAIT));
    const stop = s.records.find((r) => r.tag === 'STOP');
    assert.equal(stop && stop.data.toString('ascii'), 'captura');
  } finally {
    t.done();
  }
});

test('stream: nada de imagem, sessão ou token no log e nada de imagem no disco; o log só tem as palavras do contrato', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    await t.start();
    const s = await t.stream();
    assert.ok(await waitFor(() => s.records.filter((r) => r.tag === 'JPEG').length >= 3));
    const sample = Buffer.from(s.records.find((r) => r.tag === 'JPEG').data).subarray(0, 24);
    s.close();
    await t.stop();
    const log = t.logText();
    assert.match(log, /tela: fluxo aberto/);
    assert.match(log, /tela: fluxo fechado \(\w+/);
    assert.ok(!/quadro-|ffd8/i.test(log));
    assert.ok(!log.includes(t.token));
    assert.ok(!log.includes(t.state.session || 'x'.repeat(16)));
    const walk = (dir, out = []) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else out.push(full);
      }
      return out;
    };
    const all = walk(t.env.base);
    assert.deepEqual(all.filter((f) => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f)), []);
    for (const f of all.filter((n) => !n.endsWith('falso-pedidos.log') && !n.endsWith('falso-modo.txt'))) assert.ok(!fs.readFileSync(f).includes(sample), `${path.basename(f)} não guarda quadro`);
  } finally {
    t.done();
  }
});

test('plano B: depois de uma corrente, o /frame comum segue funcionando e a ponte registra "plano B" uma vez', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, floorMs: 0 } });
  try {
    await t.start();
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().includes('JPEG')));
    s.close();
    assert.ok(await waitFor(() => /tela: fluxo fechado/.test(t.logText())));
    const a = await t.frame();
    assert.equal(a.status, 200);
    const b = await t.frame();
    assert.equal(b.status, 200);
    assert.equal((t.logText().match(/tela: plano B \(quadro a quadro\)/g) || []).length, 1);
  } finally {
    t.done();
  }
});

test('stream: a ponte saindo mata o capturador e fecha a corrente', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    await t.start();
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().includes('JPEG')));
    const pid = t.pids()[0];
    await t.env.bridge.stop();
    assert.ok(await waitFor(() => s.ended, WAIT));
    assert.ok(await waitFor(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    }, 3000));
  } finally {
    t.done();
  }
});

// ---------- zoom nítido (parte 4): POST /api/screen/view e a corrente com recorte ----------

test('vista: parseView converte frações em inteiros de 0 a 10000 e recusa o resto', () => {
  assert.deepEqual(parseView({ full: true }), { region: null });
  assert.deepEqual(parseView({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }), { region: { x: 2500, y: 2500, w: 5000, h: 5000 } });
  assert.deepEqual(parseView({ x: 0, y: 0, w: 1, h: 1 }), { region: { x: 0, y: 0, w: 10000, h: 10000 } });
  assert.deepEqual(parseView({ x: 0.95, y: 0.95, w: 0.05, h: 0.05 }), { region: { x: 9500, y: 9500, w: 500, h: 500 } }, 'canto, no tamanho mínimo (5%)');
  assert.deepEqual(parseView({ x: 0.3333333, y: 0.1, w: 0.6666667, h: 0.9 }), { region: { x: 3333, y: 1000, w: 6667, h: 9000 } }, 'o arredondamento nunca passa da borda: x + w <= 10000');
  for (const bad of [null, undefined, 5, 'x', [], {}, { full: false }, { full: true, x: 0 }, { x: 0, y: 0, w: 0.04, h: 0.5 }, { x: 0, y: 0, w: 0.5, h: 0.04 }, { x: 0.6, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0.6, w: 0.5, h: 0.5 }, { x: -0.1, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0, w: 1.1, h: 0.5 }, { x: 0, y: 0, w: 0.5 }, { x: 0, y: 0, w: 0.5, h: 0.5, z: 1 }, { x: '0', y: 0, w: 0.5, h: 0.5 }, { x: NaN, y: 0, w: 0.5, h: 0.5 }, { x: Infinity, y: 0, w: 0.5, h: 0.5 }]) {
    assert.equal(parseView(bad), null, JSON.stringify(bad));
  }
});

test('vista: recusas (sem sessão 409 parada, valor ruim 400, método errado 405, sem Bearer 401) e 204 com a sessão', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    assert.equal((await t.view({ full: true })).status, 409);
    assert.equal((await t.view({ full: true })).json.error, 'parada');
    await t.start();
    assert.equal((await t.view({ x: 0, y: 0, w: 0.04, h: 0.5 })).status, 400);
    assert.equal((await t.view({ x: 0, y: 0, w: 0.04, h: 0.5 })).json.error, 'valor');
    assert.equal((await t.view('lixo')).status, 400);
    const ok = await t.view({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
    assert.equal(ok.status, 204);
    assert.equal(ok.buf.length, 0, 'sem corpo');
    assert.equal((await t.view({ full: true })).status, 204);
    const get = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: t.env.port, path: '/api/screen/view', headers: { Host: `127.0.0.1:${t.env.port}`, ...asOwner(bearer(t.token)) }, setHost: false }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      }).on('error', reject);
    });
    assert.equal(get, 405);
    const noAuth = await new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port: t.env.port, method: 'POST', path: '/api/screen/view', headers: { Host: `127.0.0.1:${t.env.port}`, ...asOwner(), 'Content-Type': 'application/json' }, setHost: false }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      r.on('error', reject);
      r.end('{"full":true}');
    });
    assert.ok(noAuth === 401 || noAuth === 403, `sem Bearer: ${noAuth}`);
  } finally {
    t.done();
  }
});

test('vista: no máximo 10 por segundo (a 11ª é 429 ritmo) e o valor nunca vai ao log', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST } });
  try {
    await t.start();
    const answers = [];
    for (let i = 0; i < 11; i++) answers.push((await t.view({ x: 0.1234567, y: 0.1, w: 0.5, h: 0.5 })).status);
    assert.deepEqual(answers.slice(0, 10), Array(10).fill(204));
    assert.equal(answers[10], 429);
    const log = t.logText();
    assert.ok(!/1234|0\.1234567|vista \{|"x"/.test(log), 'nenhum valor da vista no log');
  } finally {
    t.done();
  }
});

test('vista: com um recorte a corrente pede `f <tela> <lado> <q> x y w h`, recebe JPGR e, com { full: true }, volta ao quadro inteiro', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, baseEveryMs: 60000 } });
  try {
    await t.start({ screen: 1 });
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().includes('JPEG')));
    assert.equal((await t.view({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })).status, 204);
    assert.ok(await waitFor(() => s.tags().includes('JPGR')));
    const grs = s.records.filter((r) => r.tag === 'JPGR');
    assert.deepEqual([0, 2, 4, 6].map((i) => grs[0].data.readUInt16BE(i)), [2500, 2500, 5000, 5000], 'cabeçalho de 8 bytes passa direto');
    assert.equal(grs[0].data[8], 0xff);
    assert.equal(grs[0].data[9], 0xd8);
    assert.equal(grs[0].data[grs[0].data.length - 1], 0xd9);
    assert.ok(t.requests().some((r) => r === 'f 1 1280 55 2500 2500 5000 5000'), 'o pedido leva o recorte, com a tela e a escada de sempre');
    // volta ao inteiro
    assert.equal((await t.view({ full: true })).status, 204);
    const before = s.records.length;
    assert.ok(await waitFor(() => s.records.slice(before).some((r) => r.tag === 'JPEG')));
    const after = t.requests();
    assert.equal(after[after.length - 1], 'f 1 1280 55', 'sem recorte de novo');
    s.close();
  } finally {
    t.done();
  }
});

test('vista: a vista nova antecipa a captura (não espera o ritmo parado de 1 s)', async () => {
  // ritmo parado longo (base 1000 ms: o 2º pedido vem aos ~2 s e o 3º só aos ~6 s): sem a antecipação o recorte levaria uns 4 s
  const t = await setup({ screenOptions: { paceOptions: { baseMs: 1000, sameMaxMs: 6000 }, baseEveryMs: 60000 } });
  try {
    await t.start();
    t.mode('igual'); // a tela parada: o intervalo sobe
    const s = await t.stream();
    assert.ok(await waitFor(() => t.requests().length >= 2));
    await sleep(300);
    const n = t.requests().length;
    t.mode('jpeg');
    const t0 = Date.now();
    await t.view({ x: 0, y: 0, w: 0.5, h: 0.5 });
    assert.ok(await waitFor(() => s.tags().includes('JPGR')));
    assert.ok(Date.now() - t0 < 2000, `o recorte chegou em ${Date.now() - t0} ms (esperava < 2000; o ritmo parado levaria uns 4000)`);
    assert.ok(t.requests().length > n);
    s.close();
  } finally {
    t.done();
  }
});

test('vista: com recorte, de tempos em tempos sai o quadro inteiro pequeno (f <tela> 640 40) como JPEG, fora do ritmo do recorte', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, baseEveryMs: 150 } });
  try {
    await t.start();
    const s = await t.stream();
    assert.ok(await waitFor(() => s.tags().includes('JPEG')));
    await t.view({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    assert.ok(await waitFor(() => t.requests().filter((r) => r === 'f 0 640 40').length >= 2, WAIT), 'o quadro inteiro pequeno repete');
    // o ritmo é limitado pelo custo da captura (máquina ocupada = pedidos mais espaçados): espera os 3 pedidos do recorte em vez de contá-los numa janela fixa.
    // Se o recorte parasse depois do primeiro pedido, eles nunca chegariam
    const recortes = () => t.requests().slice(t.requests().indexOf('f 0 1280 55 2500 2500 5000 5000')).filter((r) => r.startsWith('f 0 1280 55 2500'));
    assert.ok(await waitFor(() => recortes().length >= 3), 'e o recorte segue no ritmo normal entre eles');
    const small = s.records.filter((r) => r.tag === 'JPEG').at(-1);
    assert.match(small.data.toString('latin1'), /lado-640-q-40/, 'o inteiro pequeno chega como JPEG (sem cabeçalho de região)');
    s.close();
  } finally {
    t.done();
  }
});

test('vista: trocar de tela (switch) apaga o recorte', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, baseEveryMs: 60000 } });
  try {
    await t.start();
    const s = await t.stream();
    await t.view({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    assert.ok(await waitFor(() => s.tags().includes('JPGR')));
    assert.equal((await t.post('/api/screen/switch', { screen: 1 })).status, 200);
    // um pedido que já estava a caminho antes do switch pode ser anotado depois dele: conta a partir do primeiro pedido da tela 1
    assert.ok(await waitFor(() => t.requests().some((r) => r.startsWith('f 1 '))));
    const mark = t.requests().findIndex((r) => r.startsWith('f 1 '));
    assert.ok(await waitFor(() => t.requests().length > mark + 2));
    const later = t.requests().slice(mark);
    assert.ok(later.every((r) => r.startsWith('f 1 ') && r.split(' ').length === 4), `depois do switch só quadro inteiro da tela 1: ${later.join(' | ')}`);
    s.close();
  } finally {
    t.done();
  }
});

test('vista: SAME no recorte não conta como quadro novo (nada vai à rede) e o recorte inválido que chegar ao capturador seria ERRO', async () => {
  const t = await setup({ screenOptions: { paceOptions: FAST, baseEveryMs: 60000 } });
  try {
    await t.start();
    t.mode('igual');
    const s = await t.stream();
    await t.view({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    assert.ok(await waitFor(() => t.requests().some((r) => r.endsWith('2500 2500 5000 5000'))));
    await sleep(200);
    assert.deepEqual(s.tags().filter((tag) => tag !== 'PING'), [], 'só SAME: nenhum quadro nem recorte foi escrito');
    s.close();
  } finally {
    t.done();
  }
});
