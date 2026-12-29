// claude.js sem HTTP: lista dos pedidos, resposta por índice, gravação de claude\respostas e o avisador de pedido parado
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const claude = require('../claude');
const { phonePaths } = require('../paths');
const { QUESTIONS, writeRequest } = require('./ajuda');

function env() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-claude-'));
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base } });
  fs.mkdirSync(paths.claudeRequests, { recursive: true });
  return { base, paths, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}
const ctx = (o = {}) => ({ alive: true, gameMode: false, ...o });
const answerFile = (paths, id) => path.join(paths.claudeAnswers, `${id}.json`);

test('listRequests: campos, tipos, sem desk-, ids ruins, velhos, limites de tamanho e ordem', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'sess-1-aaa', { criado: new Date(Date.now() - 5000).toISOString() });
    writeRequest(e.paths, 'sess-1-bbb', { ferramenta: 'AskUserQuestion', titulo: 'Usando AskUserQuestion', alvo: '{}', perguntas: QUESTIONS, criado: new Date(Date.now() - 9000).toISOString() });
    writeRequest(e.paths, 'sess-1-fccc', { ferramenta: 'Fila', tipo: 'fila', titulo: 'Rodar o próximo da fila agora?', alvo: 'prompt da fila', criado: new Date().toISOString() });
    writeRequest(e.paths, 'desk-abc123', { origem: 'desktop' });
    writeRequest(e.paths, 'velho-1', { criado: new Date(Date.now() - 16 * 60e3).toISOString() });
    fs.writeFileSync(path.join(e.paths.claudeRequests, 'a b.json'), '{}');
    fs.writeFileSync(path.join(e.paths.claudeRequests, 'quebrado.json'), '{nao');
    fs.writeFileSync(path.join(e.paths.claudeRequests, 'sem-json.txt'), '{}');
    const list = claude.listRequests(e.paths, ctx());
    assert.deepEqual(list.map((r) => r.id), ['sess-1-bbb', 'sess-1-aaa', 'sess-1-fccc'], 'mais antigo primeiro; desk-, velho, id ruim e arquivo quebrado fora');
    const perm = list[1];
    assert.deepEqual({ ...perm, createdAt: 'x' }, { id: 'sess-1-aaa', project: 'meu-proj', conversation: 'Conversa X', tool: 'Bash', title: 'Rodando comando', target: 'rm -rf SEGREDO-ALVO', kind: 'permission', origin: 'terminal-vscode', createdAt: 'x', answerable: true, danger: '', cut: false });
    assert.equal(list[0].kind, 'question');
    assert.equal(list[0].questions.length, 2);
    assert.deepEqual(list[0].questions[1], { question: 'Quais extras?', header: 'Extras', multiple: true, options: [{ label: 'Docker', description: '' }, { label: 'CI', description: '' }, { label: 'Testes', description: '' }] });
    assert.equal(list[2].kind, 'queue');
    assert.ok(!('questions' in perm));
  } finally {
    e.done();
  }
});

test('listRequests: texto cortado, controle limpo, no máximo 10; notch fechado / Modo Jogo / muito parado = não respondível', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'grande-1', { alvo: `linha1\nlinha2\t${'x'.repeat(900)}`, titulo: 'T'.repeat(500), projeto: 'P'.repeat(200), conversa: 'C'.repeat(400), ferramenta: 'F'.repeat(200), origem: 'o'.repeat(90) });
    const r = claude.listRequests(e.paths, ctx())[0];
    assert.equal(r.target.length, 300);
    assert.ok(!/[\n\t]/.test(r.target));
    assert.deepEqual([r.title.length, r.project.length, r.conversation.length, r.tool.length, r.origin.length], [120, 60, 100, 60, 32]);
    for (let i = 0; i < 14; i++) writeRequest(e.paths, `m-${i}`);
    assert.equal(claude.listRequests(e.paths, ctx()).length, 10);
    assert.ok(claude.listRequests(e.paths, ctx()).every((x) => x.answerable));
    assert.ok(claude.listRequests(e.paths, ctx({ alive: false })).every((x) => !x.answerable));
    assert.ok(claude.listRequests(e.paths, ctx({ gameMode: true })).every((x) => !x.answerable));
    const at = (min) => () => Date.now() + min * 60e3;
    assert.ok(claude.listRequests(e.paths, { now: at(6), alive: true, gameMode: false }).every((x) => x.answerable), 'aos 6 min o hook ainda pode estar esperando (longe do PC ele vai até 9 min): quem dá o fim é ele, ao apagar o arquivo');
    assert.ok(claude.listRequests(e.paths, { now: at(10), alive: true, gameMode: false }).every((x) => !x.answerable), 'passou da espera mais longa do hook (9 min)');
    // `criado` ilegível ou no futuro: vale a data do arquivo
    writeRequest(e.paths, 'futuro-1', { criado: new Date(Date.now() + 3600e3).toISOString() });
    writeRequest(e.paths, 'sem-data-1', { criado: 'ontem' });
    const all = claude.listRequests(e.paths, ctx());
    assert.ok(all.every((x) => Date.parse(x.createdAt) <= Date.now() + 1000));
  } finally {
    e.done();
  }
});

test('resolveAnswers: por índice, rótulo do pedido original sem cortar; múltipla com ", " e escolhas ruins recusadas', () => {
  const raw = { perguntas: QUESTIONS };
  assert.deepEqual(claude.resolveAnswers(raw, [[1], [0, 2]]), { 'Qual banco usar?': 'Postgres', 'Quais extras?': 'Docker, Testes' });
  const long = 'R'.repeat(400);
  const longRaw = { perguntas: [{ pergunta: 'P'.repeat(500), multipla: false, opcoes: [{ rotulo: long }, { rotulo: 'b' }] }] };
  assert.deepEqual(claude.resolveAnswers(longRaw, [[0]]), { ['P'.repeat(500)]: long }, 'pergunta e rótulo saem inteiros do pedido, não do texto cortado do celular');
  for (const bad of [
    null,
    'x',
    [],
    [[0]],
    [[0], [0], [0]],
    [[0, 1], [0]],
    [[2], [0]],
    [[-1], [0]],
    [[1.5], [0]],
    [['0'], [0]],
    [[], [0]],
    [[0], []],
    [[0], [0, 0]],
    [[0], [0, 1, 2, 3]],
    [0, [0]],
    [[0], null],
  ]) assert.equal(claude.resolveAnswers(raw, bad), null, JSON.stringify(bad));
  // múltipla: rótulo com ", " não volta inteiro pelo hook (ele separa por ", ")
  const comma = { perguntas: [{ pergunta: 'Q?', multipla: true, opcoes: [{ rotulo: 'a, b' }, { rotulo: 'c' }] }] };
  assert.equal(claude.resolveAnswers(comma, [[0]]), null);
  assert.deepEqual(claude.resolveAnswers({ perguntas: [{ pergunta: 'Q?', multipla: false, opcoes: [{ rotulo: 'a, b' }] }] }, [[0]]), { 'Q?': 'a, b' }, 'em pergunta simples o ", " é inteiro');
  // rótulo vazio nunca é aceito pelo hook
  assert.equal(claude.resolveAnswers({ perguntas: [{ pergunta: 'Q?', opcoes: [{ rotulo: '' }] }] }, [[0]]), null);
  // mesma pergunta duas vezes: o mapa colidiria
  assert.equal(claude.resolveAnswers({ perguntas: [{ pergunta: 'Q?', opcoes: [{ rotulo: 'a' }] }, { pergunta: 'Q?', opcoes: [{ rotulo: 'a' }] }] }, [[0], [0]]), null);
  assert.equal(claude.resolveAnswers({ perguntas: [null] }, [[0]]), null);
  assert.equal(claude.resolveAnswers({}, [[0]]), null);
});

test('answerRequest: grava claude\\respostas exatamente como o host (permitir, negar, terminal, responder)', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'p-allow');
    writeRequest(e.paths, 'p-deny');
    writeRequest(e.paths, 'p-term');
    writeRequest(e.paths, 'q-1', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS });
    writeRequest(e.paths, 'q-2', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS });
    writeRequest(e.paths, 'f-1', { ferramenta: 'Fila', tipo: 'fila' });
    writeRequest(e.paths, 'f-2', { ferramenta: 'Fila', tipo: 'fila' });
    const a = (body) => claude.answerRequest(e.paths, body, ctx());
    const read = (id) => fs.readFileSync(answerFile(e.paths, id), 'utf8');
    assert.deepEqual(a({ id: 'p-allow', decision: 'allow' }), { status: 200, body: { ok: true }, decision: 'allow' });
    assert.equal(read('p-allow'), '{"decisao":"permitir"}');
    assert.equal(a({ id: 'p-deny', decision: 'deny' }).status, 200);
    assert.equal(read('p-deny'), '{"decisao":"negar"}');
    assert.equal(a({ id: 'p-term', decision: 'terminal' }).status, 200);
    assert.equal(read('p-term'), '{"decisao":"terminal"}');
    assert.equal(a({ id: 'q-1', decision: 'answer', answers: [[0], [1, 2]] }).status, 200);
    assert.deepEqual(JSON.parse(read('q-1')), { decisao: 'responder', respostas: { 'Qual banco usar?': 'Oracle', 'Quais extras?': 'CI, Testes' } });
    assert.equal(a({ id: 'q-2', decision: 'terminal' }).status, 200);
    assert.equal(a({ id: 'f-1', decision: 'allow' }).status, 200);
    assert.equal(read('f-1'), '{"decisao":"permitir"}', 'fila: Sim = permitir');
    assert.equal(a({ id: 'f-2', decision: 'deny' }).status, 200);
    assert.equal(read('f-2'), '{"decisao":"negar"}', 'fila: Não = negar');
    assert.deepEqual(fs.readdirSync(e.paths.claudeAnswers).filter((n) => !n.endsWith('.json')), [], 'sem arquivo temporário sobrando');
  } finally {
    e.done();
  }
});

test('answerRequest: recusas (400), sumiu/respondido (409), notch fechado ou Modo Jogo (409) e nada gravado', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'p-1');
    writeRequest(e.paths, 'q-1', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS });
    writeRequest(e.paths, 'f-1', { ferramenta: 'Fila', tipo: 'fila' });
    writeRequest(e.paths, 'desk-9f8e');
    writeRequest(e.paths, 'velho-1', { criado: new Date(Date.now() - 16 * 60e3).toISOString() });
    const a = (body, c = ctx()) => claude.answerRequest(e.paths, body, c);
    const cases = [
      [{ id: '../claude/x', decision: 'allow' }, 400, 'pedido'],
      [{ id: 'a/b', decision: 'allow' }, 400, 'pedido'],
      [{ id: 'a\\b', decision: 'allow' }, 400, 'pedido'],
      [{ id: 'x'.repeat(65), decision: 'allow' }, 400, 'pedido'],
      [{ id: '', decision: 'allow' }, 400, 'pedido'],
      [{ id: 42, decision: 'allow' }, 400, 'pedido'],
      [{ id: 'desk-9f8e', decision: 'allow' }, 400, 'pedido'],
      [null, 400, 'pedido'],
      [{ id: 'p-1' }, 400, 'decisao'],
      [{ id: 'p-1', decision: 'permitir' }, 400, 'decisao'],
      [{ id: 'p-1', decision: '__proto__' }, 400, 'decisao'],
      [{ id: 'p-1', decision: 'answer', answers: [[0]] }, 400, 'decisao'],
      [{ id: 'q-1', decision: 'allow' }, 400, 'decisao'],
      [{ id: 'q-1', decision: 'deny' }, 400, 'decisao'],
      [{ id: 'q-1', decision: 'answer' }, 400, 'resposta'],
      [{ id: 'q-1', decision: 'answer', answers: [[0]] }, 400, 'resposta'],
      [{ id: 'q-1', decision: 'answer', answers: [[5], [0]] }, 400, 'resposta'],
      [{ id: 'q-1', decision: 'answer', answers: { 'Qual banco usar?': 'Oracle' } }, 400, 'resposta'],
      [{ id: 'f-1', decision: 'terminal' }, 400, 'decisao'],
      [{ id: 'f-1', decision: 'answer', answers: [[0]] }, 400, 'decisao'],
      [{ id: 'nao-existe', decision: 'allow' }, 409, 'sumiu'],
      [{ id: 'velho-1', decision: 'allow' }, 409, 'sumiu'],
    ];
    for (const [body, status, error] of cases) {
      const r = a(body);
      assert.deepEqual([r.status, r.body.error], [status, error], JSON.stringify(body));
    }
    assert.equal(fs.existsSync(e.paths.claudeAnswers) ? fs.readdirSync(e.paths.claudeAnswers).length : 0, 0, 'nenhuma resposta gravada nas recusas');
    // notch fechado / Modo Jogo: o hook já não espera
    assert.deepEqual(a({ id: 'p-1', decision: 'allow' }, ctx({ alive: false })).body, { error: 'indisponivel' });
    assert.deepEqual(a({ id: 'p-1', decision: 'allow' }, ctx({ gameMode: true })).body, { error: 'indisponivel' });
    assert.equal(fs.existsSync(answerFile(e.paths, 'p-1')), false);
    // primeira resposta vale; a segunda (outro aparelho, ou o notch antes) = sumiu, sem mexer no arquivo
    assert.equal(a({ id: 'p-1', decision: 'allow' }).status, 200);
    const second = a({ id: 'p-1', decision: 'deny' });
    assert.deepEqual([second.status, second.body.error], [409, 'sumiu']);
    assert.equal(fs.readFileSync(answerFile(e.paths, 'p-1'), 'utf8'), '{"decisao":"permitir"}');
    // o pedido não é tocado pela ponte (o hook é quem apaga)
    assert.equal(fs.existsSync(path.join(e.paths.claudeRequests, 'p-1.json')), true);
  } finally {
    e.done();
  }
});

test('avisador: um push por pedido depois de 20 s, só com notch aberto e fora do Modo Jogo; payload só { t, n, p }', async () => {
  const e = env();
  try {
    const calls = [];
    let clock = Date.now();
    let alive = true;
    let game = false;
    let subs = [1];
    const pusher = { broadcast: async (p) => (calls.push(p), 1) };
    const store = { list: () => subs };
    const notifier = claude.createClaudeNotifier({ paths: e.paths, pusher: /** @type {any} */ (pusher), store: /** @type {any} */ (store), isAlive: () => alive, isGameMode: () => game, now: () => clock });
    const tick = async () => (notifier.tick(), notifier.idle());
    writeRequest(e.paths, 'p-1', { projeto: 'P'.repeat(80), alvo: 'SEGREDO-ALVO', titulo: 'SEGREDO-TITULO', conversa: 'SEGREDO-CONVERSA', ferramenta: 'SEGREDO-FERRAMENTA', criado: new Date(clock).toISOString() });
    await tick();
    assert.equal(calls.length, 0, 'ainda não passou de 20 s');
    clock += 19e3;
    await tick();
    assert.equal(calls.length, 0);
    clock += 2e3;
    game = true;
    await tick();
    assert.equal(calls.length, 0, 'Modo Jogo: sem push');
    game = false;
    alive = false;
    await tick();
    assert.equal(calls.length, 0, 'notch fechado: sem push');
    alive = true;
    await tick();
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { t: 'claude', n: 1, p: 'P'.repeat(40), id: 'p-1', r: 'p-1' }, 'um pedido de permissão só: leva o id opaco, para Permitir/Negar na notificação');
    assert.ok(!JSON.stringify(calls[0]).includes('SEGREDO'));
    await tick();
    await tick();
    assert.equal(calls.length, 1, 'um por pedido');
    // segundo pedido: push próprio, com a contagem dos dois esperando
    writeRequest(e.paths, 'p-2', { projeto: 'outro', criado: new Date(clock - 25e3).toISOString() });
    await tick();
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], { t: 'claude', n: 2, p: 'outro', r: 'p-1' }, 'mais de um pedido esperando: sem id, a notificação só abre o app');
    // a fila e a pergunta: fila não avisa; pergunta avisa
    writeRequest(e.paths, 'f-1', { ferramenta: 'Fila', tipo: 'fila', criado: new Date(clock - 25e3).toISOString() });
    await tick();
    assert.equal(calls.length, 2, 'fila ("rodar o próximo?") não vira push');
    writeRequest(e.paths, 'q-1', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS, criado: new Date(clock - 25e3).toISOString() });
    await tick();
    assert.equal(calls.length, 3);
    // sem aparelho inscrito não gasta nada; e o pedido não fica "marcado": quando o aparelho entra, avisa
    fs.rmSync(path.join(e.paths.claudeRequests, 'q-1.json'));
    writeRequest(e.paths, 'p-3', { criado: new Date(clock - 30e3).toISOString() });
    subs = [];
    await tick();
    assert.equal(calls.length, 3);
    subs = [1];
    await tick();
    assert.equal(calls.length, 4);
  } finally {
    e.done();
  }
});

test('avisador: o id do pedido só vai quando há UM pedido de permissão; pergunta, fila e mais de um pedido saem sem id e sem texto', async () => {
  const e = env();
  try {
    const calls = [];
    const clock = Date.now();
    const pusher = { broadcast: async (p) => (calls.push(p), 1) };
    const notifier = claude.createClaudeNotifier({ paths: e.paths, pusher: /** @type {any} */ (pusher), store: /** @type {any} */ ({ list: () => [1] }), isAlive: () => true, isGameMode: () => false, now: () => clock });
    const tick = async () => (notifier.tick(), notifier.idle());
    const old = () => new Date(clock - 25e3).toISOString();
    // uma pergunta sozinha: avisa, mas sem id (responder uma pergunta exige o app)
    writeRequest(e.paths, 'q-1', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS, projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(calls, [{ t: 'claude', n: 1, p: 'proj', r: 'q-1' }]);
    fs.rmSync(path.join(e.paths.claudeRequests, 'q-1.json'));
    await tick(); // o pedido sumiu: o avisador esquece dele
    // uma permissão sozinha: com id
    writeRequest(e.paths, 'perm-1-abc', { ferramenta: 'Bash', alvo: 'SEGREDO-ALVO', titulo: 'SEGREDO-TITULO', conversa: 'SEGREDO-CONVERSA', projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(calls[1], { t: 'claude', n: 1, p: 'proj', id: 'perm-1-abc', r: 'perm-1-abc' });
    assert.deepEqual(Object.keys(calls[1]).sort(), ['id', 'n', 'p', 'r', 't']);
    assert.ok(!JSON.stringify(calls[1]).includes('SEGREDO') && !JSON.stringify(calls[1]).includes('Bash'));
    // a fila não conta como pedido esperando (não trava o Claude): a permissão continua sozinha
    fs.rmSync(path.join(e.paths.claudeRequests, 'perm-1-abc.json'));
    await tick();
    writeRequest(e.paths, 'fila-1', { ferramenta: 'Fila', tipo: 'fila', criado: old() });
    writeRequest(e.paths, 'perm-2-abc', { projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(calls[2], { t: 'claude', n: 1, p: 'proj', id: 'perm-2-abc', r: 'perm-2-abc' });
    // uma permissão com uma pergunta junto: n = 2 e nenhum id (cada push do par sai sem id)
    writeRequest(e.paths, 'q-2', { ferramenta: 'AskUserQuestion', perguntas: QUESTIONS, projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(calls[3], { t: 'claude', n: 2, p: 'proj', r: 'q-2' }, 'r = o pedido mais recente, de qualquer tipo');
    assert.equal(calls.length, 4);
  } finally {
    e.done();
  }
});

// ---------- plano (ExitPlanMode, CC1): o celular só vê o aviso e só manda "terminal" ----------
const PLANO = { ferramenta: 'ExitPlanMode', tipo: 'plano', titulo: 'Plano pronto para revisar', alvo: 'Criar o ola.txt SEGREDO-PRIMEIRA-LINHA', formato: 2, plano: { texto: '# Plano SEGREDO-DO-PLANO\n1. fazer', cortado: false, aprovar: true } };

test('plano: aparece como kind plan, sem o texto do plano e sem a primeira linha; tem o mesmo prazo longo (9 min) que a permissão comum', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'sess-1-plano', { ...PLANO, criado: new Date(Date.now() - 7 * 60e3).toISOString() });   // 7 min: já passou dos 5 min de quando ele está no PC
    writeRequest(e.paths, 'sess-1-perm', { criado: new Date(Date.now() - 7 * 60e3).toISOString() });
    writeRequest(e.paths, 'sess-1-velho', { criado: new Date(Date.now() - 10 * 60e3).toISOString() });
    const list = claude.listRequests(e.paths, ctx());
    const plano = list.find((r) => r.id === 'sess-1-plano');
    const perm = list.find((r) => r.id === 'sess-1-perm');
    assert.equal(plano.kind, 'plan');
    assert.equal(plano.target, '', 'a primeira linha do plano não sai');
    assert.equal(plano.answerable, true, 'plano espera 9 min');
    assert.equal(perm.answerable, true, 'permissão comum: 5 min no PC, até 9 min longe dele; o hook apaga o arquivo quando desiste');
    assert.equal(list.find((r) => r.id === 'sess-1-velho').answerable, false, 'passou dos 9 min');
    assert.ok(!JSON.stringify(list).includes('SEGREDO-DO-PLANO') && !JSON.stringify(list).includes('SEGREDO-PRIMEIRA-LINHA'));
    assert.ok(!('questions' in plano));
    // pedido de plano grande (20.000 caracteres) cabe no limite de leitura
    writeRequest(e.paths, 'sess-1-grande', { ...PLANO, plano: { texto: 'ç'.repeat(20000), cortado: false, aprovar: true } });
    assert.ok(claude.listRequests(e.paths, ctx()).some((r) => r.id === 'sess-1-grande'));
  } finally {
    e.done();
  }
});

test('plano: só "terminal" é aceito; allow, deny e answer são recusados com 400 e nada é gravado (o app do celular pode estar velho)', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'sess-1-plano', PLANO);
    for (const decision of ['allow', 'deny', 'answer']) {
      const r = claude.answerRequest(e.paths, { id: 'sess-1-plano', decision, answers: [[0]] }, ctx());
      assert.deepEqual([r.status, r.body], [400, { error: 'decisao' }], decision);
    }
    assert.equal(fs.existsSync(answerFile(e.paths, 'sess-1-plano')), false);
    const ok = claude.answerRequest(e.paths, { id: 'sess-1-plano', decision: 'terminal' }, ctx());
    assert.equal(ok.status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(answerFile(e.paths, 'sess-1-plano'), 'utf8')), { decisao: 'terminal' });
  } finally {
    e.done();
  }
});

test('plano: o aviso de push de um plano não leva id (só abre o app) e nunca o texto', async () => {
  const e = env();
  try {
    writeRequest(e.paths, 'sess-1-plano', { ...PLANO, criado: new Date(Date.now() - 60e3).toISOString() });
    const sent = [];
    const notifier = claude.createClaudeNotifier({
      paths: e.paths,
      pusher: { broadcast: async (payload) => { sent.push(payload); return 1; } },
      store: { list: () => [{ deviceId: 'd' }] },
      isAlive: () => true,
      isGameMode: () => false,
    });
    notifier.tick();
    await notifier.idle();
    assert.equal(sent.length, 1);
    assert.deepEqual(Object.keys(sent[0]).sort(), ['n', 'p', 'r', 't'], 'sem id (só o r, opaco)');
    assert.ok(!JSON.stringify(sent).includes('SEGREDO'));
  } finally {
    e.done();
  }
});

// ---------- comando perigoso e comando cortado (CC3): o celular só pode negar ----------
const PERIGOSO = { alvo: 'git reset --hard SEGREDO-ALVO', perigo: { motivo: 'pode perder trabalho do git' }, formato: 2, sempre: undefined };

test('perigo: o pedido perigoso aparece com danger (o motivo) e nunca o comando inteiro nem as regras do Sempre', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'perig-1', { ...PERIGOSO, alvoCortado: true, alvoInteiro: 'SEGREDO-INTEIRO'.repeat(10), sempre: ['Bash(SEGREDO-REGRA)'] });
    writeRequest(e.paths, 'normal-1', { perigo: null, sempre: ['Bash(npm test)'] });
    writeRequest(e.paths, 'cortado-1', { perigo: null, alvoCortado: true, alvoInteiro: 'SEGREDO-INTEIRO' });
    writeRequest(e.paths, 'velho-1', {});
    const list = claude.listRequests(e.paths, ctx());
    const por = (id) => list.find((r) => r.id === id);
    assert.equal(por('perig-1').danger, 'pode perder trabalho do git');
    assert.equal(por('perig-1').cut, true);
    assert.equal(por('normal-1').danger, '', 'null = conferido e normal');
    assert.equal(por('normal-1').cut, false);
    assert.equal(por('cortado-1').cut, true);
    assert.equal(por('cortado-1').danger, '');
    assert.equal(por('velho-1').danger, '', 'hook antigo (sem perigo): como antes');
    assert.ok(!JSON.stringify(list).includes('SEGREDO-INTEIRO') && !JSON.stringify(list).includes('SEGREDO-REGRA') && !JSON.stringify(list).includes('Bash(npm test)'));
    writeRequest(e.paths, 'perig-2', { ...PERIGOSO, perigo: {} });
    assert.equal(claude.listRequests(e.paths, ctx()).find((r) => r.id === 'perig-2').danger, 'parece perigoso', 'perigo sem motivo ainda é perigo');
  } finally {
    e.done();
  }
});

test('perigo: Permitir é recusado com 400 so-no-pc e nada é gravado; Negar e terminal passam', () => {
  const e = env();
  try {
    writeRequest(e.paths, 'perig-1', PERIGOSO);
    const r = claude.answerRequest(e.paths, { id: 'perig-1', decision: 'allow' }, ctx());
    assert.deepEqual([r.status, r.body.error, r.body.message], [400, 'so-no-pc', 'Este pedido só pode ser permitido no PC']);
    assert.equal(fs.existsSync(answerFile(e.paths, 'perig-1')), false, 'nada gravado');
    // "sempre" pelo celular não existe: o corpo é ignorado e Permitir segue recusado
    assert.equal(claude.answerRequest(e.paths, { id: 'perig-1', decision: 'allow', always: true, sempre: true }, ctx()).status, 400);
    assert.equal(claude.answerRequest(e.paths, { id: 'perig-1', decision: 'deny' }, ctx()).status, 200);
    assert.equal(fs.readFileSync(answerFile(e.paths, 'perig-1'), 'utf8'), '{"decisao":"negar"}');
    writeRequest(e.paths, 'perig-2', PERIGOSO);
    assert.equal(claude.answerRequest(e.paths, { id: 'perig-2', decision: 'terminal' }, ctx()).status, 200);
    assert.equal(fs.readFileSync(answerFile(e.paths, 'perig-2'), 'utf8'), '{"decisao":"terminal"}');
    // comando cortado e normal: o celular pode permitir (o app avisa)
    writeRequest(e.paths, 'cort-1', { perigo: null, alvoCortado: true });
    assert.equal(claude.answerRequest(e.paths, { id: 'cort-1', decision: 'allow' }, ctx()).status, 200);
    assert.equal(fs.readFileSync(answerFile(e.paths, 'cort-1'), 'utf8'), '{"decisao":"permitir"}', 'o arquivo de resposta nunca leva sempre');
  } finally {
    e.done();
  }
});

test('perigo: o aviso de push de um pedido perigoso ou cortado não leva id (a notificação só abre o app)', async () => {
  const e = env();
  try {
    const sent = [];
    const clock = Date.now();
    const notifier = claude.createClaudeNotifier({ paths: e.paths, pusher: /** @type {any} */ ({ broadcast: async (p) => (sent.push(p), 1) }), store: /** @type {any} */ ({ list: () => [{ deviceId: 'd' }] }), isAlive: () => true, isGameMode: () => false, now: () => clock });
    const tick = async () => (notifier.tick(), notifier.idle());
    const old = () => new Date(clock - 25e3).toISOString();
    writeRequest(e.paths, 'perig-1', { ...PERIGOSO, projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(sent[0], { t: 'claude', n: 1, p: 'proj', r: 'perig-1' });
    fs.rmSync(path.join(e.paths.claudeRequests, 'perig-1.json'));
    await tick();
    writeRequest(e.paths, 'cort-1', { perigo: null, alvoCortado: true, projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(sent[1], { t: 'claude', n: 1, p: 'proj', r: 'cort-1' });
    fs.rmSync(path.join(e.paths.claudeRequests, 'cort-1.json'));
    await tick();
    writeRequest(e.paths, 'normal-1', { perigo: null, projeto: 'proj', criado: old() });
    await tick();
    assert.deepEqual(sent[2], { t: 'claude', n: 1, p: 'proj', id: 'normal-1', r: 'normal-1' }, 'pedido normal: com id, como sempre');
    assert.ok(!JSON.stringify(sent).includes('SEGREDO') && !JSON.stringify(sent).includes('reset'));
  } finally {
    e.done();
  }
});
