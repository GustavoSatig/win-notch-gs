// Notch › Modo fino, lado da ponte: push "Claude terminou" ({ t: 'done', p }) só com o marcador celular\fino.ativo, um por sessão a cada 60 s,
// sem resumo nem texto da sessão, fora do Modo Jogo e só com o notch vivo
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const claude = require('../claude');
const { phonePaths } = require('../paths');

function env() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-fino-'));
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base } });
  fs.mkdirSync(paths.claudeRequests, { recursive: true });
  fs.mkdirSync(path.dirname(paths.thinOn), { recursive: true });
  return { base, paths, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}

let stamp = 0;

/** Arquivo de sessão como o hook grava (claude\<id>.json); `texto` leva um valor que nunca pode aparecer num push */
function writeSession(paths, id, over = {}) {
  const data = { estado: 'pronto', projeto: 'meu-proj', titulo: 'SEGREDO-TITULO', resumo: 'SEGREDO-RESUMO', prompt: 'SEGREDO-PROMPT', conversa: 'SEGREDO-CONVERSA', fim: new Date().toISOString(), ...over };
  const file = path.join(paths.claude, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify(data));
  // data de modificação sempre nova (o disco pode ter só 15 ms de resolução): a ponte só relê o arquivo que mudou
  stamp += 5;
  fs.utimesSync(file, new Date(Date.now() + stamp), new Date(Date.now() + stamp));
}

/** Notificador com relógio, notch vivo e Modo Jogo trocáveis; `subs` = aparelhos inscritos */
function build(e) {
  const state = { clock: Date.now(), alive: true, game: false, subs: [1], calls: [], logs: [] };
  const pusher = { broadcast: async (payload, opts) => (state.calls.push({ payload, opts }), 1) };
  const store = { list: () => state.subs };
  const notifier = claude.createClaudeNotifier({
    paths: e.paths,
    pusher: /** @type {any} */ (pusher),
    store: /** @type {any} */ (store),
    isAlive: () => state.alive,
    isGameMode: () => state.game,
    now: () => state.clock,
    log: (m) => state.logs.push(m),
  });
  const tick = async () => (notifier.tick(), notifier.idle());
  const iso = () => new Date(state.clock).toISOString();
  return { state, tick, iso };
}

const on = (e) => fs.writeFileSync(e.paths.thinOn, '');
const off = (e) => fs.rmSync(e.paths.thinOn, { force: true });

test('sem o marcador fino.ativo não há push de "terminou"', async () => {
  const e = env();
  try {
    const b = build(e);
    await b.tick();
    writeSession(e.paths, 'sess-1', { fim: b.iso() });
    await b.tick();
    writeSession(e.paths, 'sess-1', { fim: new Date(b.state.clock + 1000).toISOString() });
    b.state.clock += 2000;
    await b.tick();
    assert.equal(b.state.calls.length, 0);
  } finally {
    e.done();
  }
});

test('com o fino: a primeira volta só anota o passado; "terminou" novo vira { t: "done", p } e mais nada', async () => {
  const e = env();
  try {
    const b = build(e);
    writeSession(e.paths, 'sess-1', { fim: new Date(b.state.clock - 5000).toISOString(), projeto: 'ja-acabou' });
    on(e);
    await b.tick();
    assert.equal(b.state.calls.length, 0, 'o que já tinha acabado antes de ligar não avisa');
    await b.tick();
    assert.equal(b.state.calls.length, 0);
    // a sessão volta a trabalhar e termina de novo (fim novo): avisa
    writeSession(e.paths, 'sess-1', { estado: 'trabalhando', fim: undefined, projeto: 'ja-acabou' });
    await b.tick();
    b.state.clock += 10e3;
    writeSession(e.paths, 'sess-1', { projeto: 'ja-acabou', fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 1);
    assert.deepEqual({ ...b.state.calls[0].payload, s: undefined }, { t: 'done', p: 'ja-acabou', s: undefined });
    assert.match(b.state.calls[0].payload.s, /^[0-9a-f]{16}$/, 's = 16 hex opacos da sessão');
    assert.deepEqual(Object.keys(b.state.calls[0].payload).sort(), ['p', 's', 't'], 'só o tipo, o projeto e a chave opaca da sessão');
    assert.ok(!JSON.stringify(b.state.calls[0]).includes('SEGREDO'), 'nunca resumo, título, prompt nem conversa');
    await b.tick();
    await b.tick();
    assert.equal(b.state.calls.length, 1, 'o mesmo fim não avisa duas vezes');
  } finally {
    e.done();
  }
});

test('o nome do projeto sai cortado em 40 caracteres e limpo; arquivos que não são de sessão não contam', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick(); // primeira volta: nada
    writeSession(e.paths, 'sess-2', { projeto: `${'P'.repeat(80)}\nlinha`, fim: b.iso() });
    // fora do formato: pedido, resposta, arquivo de estado qualquer e id ruim
    fs.writeFileSync(path.join(e.paths.claude, 'a b.json'), JSON.stringify({ estado: 'pronto', projeto: 'ruim', fim: b.iso() }));
    fs.writeFileSync(path.join(e.paths.claude, 'sem-json.txt'), 'x');
    fs.writeFileSync(path.join(e.paths.claude, 'quebrado.json'), '{nao');
    fs.writeFileSync(path.join(e.paths.claude, 'ocupado.json'), JSON.stringify({ estado: 'trabalhando', projeto: 'trabalhando', fim: b.iso() }));
    fs.writeFileSync(path.join(e.paths.claudeRequests, 'perm-1.json'), JSON.stringify({ estado: 'pronto', projeto: 'pedido', fim: b.iso() }));
    await b.tick();
    assert.equal(b.state.calls.length, 1);
    const { p } = b.state.calls[0].payload;
    assert.equal(p.length, 40);
    assert.ok(!/[\n\t]/.test(p));
    assert.ok(p.startsWith('PPPP'));
  } finally {
    e.done();
  }
});

test('no máximo um push por sessão a cada 60 s; sessões diferentes não se seguram', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick();
    const finish = (id, project) => writeSession(e.paths, id, { projeto: project, fim: b.iso() });
    finish('sess-a', 'a');
    await b.tick();
    assert.equal(b.state.calls.length, 1);
    // a mesma sessão acaba de novo 20 s depois: segurado
    b.state.clock += 20e3;
    finish('sess-a', 'a');
    await b.tick();
    assert.equal(b.state.calls.length, 1, 'menos de 60 s da última');
    // outra sessão no mesmo instante: avisa
    finish('sess-b', 'b');
    await b.tick();
    assert.equal(b.state.calls.length, 2);
    assert.deepEqual({ ...b.state.calls[1].payload, s: undefined }, { t: 'done', p: 'b', s: undefined });
    // 60 s depois da primeira, a sessão a avisa de novo (fim novo)
    b.state.clock += 41e3;
    finish('sess-a', 'a');
    await b.tick();
    assert.equal(b.state.calls.length, 3);
  } finally {
    e.done();
  }
});

test('sem push com o Modo Jogo, com o notch fechado ou sem aparelho inscrito; o aviso perdido nessas horas não volta depois', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick();
    b.state.game = true;
    writeSession(e.paths, 'sess-1', { fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 0, 'Modo Jogo: sem push');
    b.state.game = false;
    b.state.alive = false;
    b.state.clock += 1000;
    writeSession(e.paths, 'sess-2', { fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 0, 'notch fechado: sem push');
    b.state.alive = true;
    b.state.subs = [];
    b.state.clock += 1000;
    writeSession(e.paths, 'sess-3', { fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 0, 'sem aparelho inscrito: sem push');
    b.state.subs = [1];
    await b.tick();
    assert.equal(b.state.calls.length, 0, 'o que acabou naquelas horas já passou: não avisa tarde');
    // e o próximo, normal, avisa
    b.state.clock += 1000;
    writeSession(e.paths, 'sess-1', { fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 1);
  } finally {
    e.done();
  }
});

test('"terminou" velho demais (relógio torto ou arquivo parado) não vira push', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick();
    writeSession(e.paths, 'sess-1', { fim: new Date(b.state.clock - 10 * 60e3).toISOString() });
    await b.tick();
    writeSession(e.paths, 'sess-2', { fim: new Date(b.state.clock + 30 * 60e3).toISOString() });
    await b.tick();
    assert.equal(b.state.calls.length, 0);
  } finally {
    e.done();
  }
});

test('apagar o marcador zera tudo: ao ligar de novo, o que já tinha acabado não avisa', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick();
    writeSession(e.paths, 'sess-1', { fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 1);
    off(e);
    b.state.clock += 1000;
    writeSession(e.paths, 'sess-1', { fim: b.iso() });
    await b.tick();
    assert.equal(b.state.calls.length, 1, 'fino desligado: sem push');
    on(e);
    b.state.clock += 70e3;
    await b.tick();
    assert.equal(b.state.calls.length, 1, 'religou: a primeira volta só anota o passado');
  } finally {
    e.done();
  }
});

test('o log do push de "terminou" não leva o nome do projeto nem texto da sessão', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick();
    writeSession(e.paths, 'sess-1', { projeto: 'projeto-secreto', fim: b.iso() });
    await b.tick();
    await b.tick();
    assert.equal(b.state.calls.length, 1);
    assert.ok(b.state.logs.length > 0);
    assert.ok(!b.state.logs.join('\n').includes('projeto-secreto'));
    assert.ok(!b.state.logs.join('\n').includes('SEGREDO'));
  } finally {
    e.done();
  }
});

test('o push de "terminou" não atrapalha o dos pedidos parados (um não depende do outro)', async () => {
  const e = env();
  try {
    const b = build(e);
    on(e);
    await b.tick();
    const { writeRequest } = require('./ajuda');
    writeRequest(e.paths, 'p-1', { projeto: 'proj', criado: new Date(b.state.clock - 25e3).toISOString() });
    writeSession(e.paths, 'sess-1', { projeto: 'proj', fim: b.iso() });
    await b.tick();
    const payloads = b.state.calls.map((c) => c.payload);
    assert.deepEqual({ ...payloads.find((p) => p.t === 'done'), s: undefined }, { t: 'done', p: 'proj', s: undefined });
    assert.deepEqual(payloads.find((p) => p.t === 'claude'), { t: 'claude', n: 1, p: 'proj', id: 'p-1', r: 'p-1' });
  } finally {
    e.done();
  }
});
