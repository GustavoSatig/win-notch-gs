// hook.js: sessão do começo ao fim, pedidos de permissão (permitir, negar, terminal, respondido no terminal), Modo Jogo e pasta de dados
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { ambiente, evento, pedir, responder, lerJson } = require('./ajuda');

const SESSAO = { session_id: 'abc', cwd: 'C:\\x\\meu-proj' };
const BASH = { tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
const permissao = { ...SESSAO, ...BASH };

test('aviso de tarefa em segundo plano não vira a mensagem da pessoa: a sessão trabalha e o prompt antigo fica', () => {
  const amb = ambiente();
  try {
    const arquivo = path.join(amb.claude, 'abc.json');
    evento(amb, 'UserPromptSubmit', { ...SESSAO, prompt: 'termina tudo aí' });
    evento(amb, 'Stop', { ...SESSAO, last_assistant_message: 'Rodando em segundo plano.' });
    evento(amb, 'UserPromptSubmit', { ...SESSAO, prompt: '<task-notification>\n<task-id>b9x</task-id>\n<tool-use-id>toolu_01</tool-use-id>\n<status>completed</status>\n</task-notification>' });
    let s = lerJson(arquivo);
    assert.equal(s.estado, 'trabalhando');
    assert.equal(s.prompt, 'termina tudo aí');
    // texto da pessoa que só cita a tag no meio continua sendo dela
    evento(amb, 'UserPromptSubmit', { ...SESSAO, prompt: 'o que é <task-notification>?' });
    s = lerJson(arquivo);
    assert.match(s.prompt, /^o que é/);
  } finally {
    amb.limpar();
  }
});

test('sessão: começo, edição, comando, fim da vez e SessionEnd', () => {
  const amb = ambiente();
  try {
    const ev = (nome, dados) => evento(amb, nome, { ...SESSAO, ...dados });
    for (const [nome, dados] of [
      ['SessionStart', { source: 'startup' }],
      ['UserPromptSubmit', { prompt: 'arruma o checkout por favor' }],
      ['PreToolUse', { tool_name: 'Edit', tool_input: { file_path: 'C:\\x\\meu-proj\\src\\checkout.ts', old_string: '    const total = 0\n    return total', new_string: '    const total = sum(items)\n    return total' } }],
    ]) assert.equal(ev(nome, dados).out, '', `${nome} não escreve no stdout`);
    const arquivo = path.join(amb.claude, 'abc.json');
    let s = lerJson(arquivo);
    assert.equal(s.estado, 'trabalhando');
    assert.equal(s.projeto, 'meu-proj');
    assert.equal(s.prompt, 'arruma o checkout por favor');
    assert.equal(s.ferramentas, 1);
    assert.equal(s.atividade.tipo, 'editar');
    assert.equal(s.atividade.arquivo, 'checkout.ts');
    assert.deepEqual(s.atividade.diff, { removido: ['const total = 0', 'return total'], adicionado: ['const total = sum(items)', 'return total'] });

    ev('Notification', { notification_type: 'idle_prompt', message: 'x' });
    ev('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'npm test', description: 'Roda os testes' } });
    s = lerJson(arquivo);
    assert.equal(s.estado, 'trabalhando', 'idle_prompt não muda o estado');
    assert.equal(s.ferramentas, 2);
    assert.deepEqual([s.atividade.tipo, s.atividade.texto, s.atividade.comando], ['comando', 'Roda os testes', 'npm test']);

    assert.equal(ev('Stop', { last_assistant_message: 'Checkout do Stripe no ar. 40 testes passando.' }).out, '');
    s = lerJson(arquivo);
    assert.equal(s.estado, 'pronto');
    assert.equal(s.resumo, 'Checkout do Stripe no ar. 40 testes passando.');
    assert.equal(s.atividade, null);

    ev('SessionEnd', {});
    assert.equal(fs.existsSync(arquivo), false, 'SessionEnd apaga o arquivo da sessão');
  } finally { amb.limpar(); }
});

test('permissão sem notch aberto: não escreve nada e não cria pedido', () => {
  const amb = ambiente();
  try {
    const r = evento(amb, 'PermissionRequest', permissao);
    assert.equal(r.out, '');
    assert.equal(r.status, 0);
    assert.equal(fs.existsSync(path.join(amb.claude, 'pedidos')) ? fs.readdirSync(path.join(amb.claude, 'pedidos')).length : 0, 0);
  } finally { amb.limpar(); }
});

test('permissão com o notch: permitir, negar e terminal', async () => {
  const amb = ambiente();
  try {
    amb.vivo();
    const casos = [
      ['permitir', (saida) => assert.equal(JSON.parse(saida).hookSpecificOutput.decision.behavior, 'allow')],
      ['negar', (saida) => assert.equal(JSON.parse(saida).hookSpecificOutput.decision.behavior, 'deny')],
      ['terminal', (saida) => assert.equal(saida, '', 'terminal = o Claude Code pergunta lá')],
    ];
    for (const [decisao, confere] of casos) {
      const r = await pedir(amb, 'PermissionRequest', permissao, (arq) => responder(amb, arq, { decisao }));
      assert.equal(r.pedido.ferramenta, 'Bash');
      assert.equal(r.pedido.alvo, 'git push origin main');
      assert.equal(r.pedido.tipo, 'comando');
      confere(r.out);
    }
    for (const pasta of ['pedidos', 'respostas']) assert.deepEqual(fs.readdirSync(path.join(amb.claude, pasta)), [], `sobras em ${pasta}`);
  } finally { amb.limpar(); }
});

test('permissão respondida no terminal: o hook desiste sem escrever nada', async () => {
  const amb = ambiente();
  try {
    amb.vivo();
    // O hook só desiste quando a sessão anda (PostToolUse grava o marcador .passo): o terminal respondeu e a ferramenta rodou
    const r = await pedir(amb, 'PermissionRequest', permissao, () => {
      evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Bash' });
    });
    assert.equal(r.out, '');
    for (const pasta of ['pedidos', 'respostas']) assert.deepEqual(fs.readdirSync(path.join(amb.claude, pasta)), []);
  } finally { amb.limpar(); }
});

test('notch que fecha no meio do pedido: o hook desiste sem escrever nada', async () => {
  const amb = ambiente();
  try {
    amb.vivo();
    const velho = new Date(Date.now() - 60000);
    const r = await pedir(amb, 'PermissionRequest', permissao, () => fs.utimesSync(path.join(amb.base, 'notch2.vivo'), velho, velho), {}, false);
    assert.equal(r.out, '');
    for (const pasta of ['pedidos', 'respostas']) assert.deepEqual(fs.readdirSync(path.join(amb.claude, pasta)), []);
  } finally { amb.limpar(); }
});

test('Modo Jogo: o hook sai na hora, sem pedido; sem o Modo Jogo, pergunta ao notch', async () => {
  const amb = ambiente();
  try {
    amb.vivo();
    fs.writeFileSync(path.join(amb.base, 'modo-jogo.ativo'), 'x');
    const a = evento(amb, 'PermissionRequest', permissao);
    assert.equal(a.out, '');
    assert.equal(fs.existsSync(path.join(amb.claude, 'pedidos')) ? fs.readdirSync(path.join(amb.claude, 'pedidos')).length : 0, 0);
    fs.rmSync(path.join(amb.base, 'modo-jogo.ativo'));
    const b = await pedir(amb, 'PermissionRequest', permissao, (arq) => responder(amb, arq, { decisao: 'permitir' }));
    assert.equal(JSON.parse(b.out).hookSpecificOutput.decision.behavior, 'allow');
  } finally { amb.limpar(); }
});

test('pasta de dados: sem NOTCH_DATA_DIR o Windows usa %LOCALAPPDATA%\\gustavo-notch', { skip: process.platform !== 'win32' }, () => {
  const amb = ambiente();
  try {
    const env = { ...amb.env };
    delete env.NOTCH_DATA_DIR;
    const r = require('child_process').spawnSync(process.execPath, [require('./ajuda').HOOK, 'UserPromptSubmit'], {
      input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'win1', cwd: 'C:/x/proj', prompt: 'oi' }), env, encoding: 'utf8',
    });
    assert.equal(r.stdout, '');
    assert.equal(fs.existsSync(path.join(amb.local, 'gustavo-notch', 'claude', 'win1.json')), true);
  } finally { amb.limpar(); }
});

test('NOTCH_DATA_DIR move a pasta de dados inteira', () => {
  const amb = ambiente();
  const outra = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-outra-'));
  try {
    const r = evento(amb, 'UserPromptSubmit', { ...SESSAO, prompt: 'oi' }, { NOTCH_DATA_DIR: outra });
    assert.equal(r.out, '');
    assert.equal(fs.existsSync(path.join(outra, 'claude', 'abc.json')), true);
    assert.equal(fs.existsSync(path.join(amb.claude, 'abc.json')), false);
  } finally { amb.limpar(); fs.rmSync(outra, { recursive: true, force: true }); }
});
