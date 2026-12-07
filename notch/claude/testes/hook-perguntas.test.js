// hook.js: AskUserQuestion respondida no notch (updatedInput.answers) e a corrida entre o pedido e o PreToolUse atrasado
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, evento, pedir, responder, sleep } = require('./ajuda');

const SESSAO = { session_id: 'teste123abc', cwd: 'C:/x/proj' };
const ENTRADA = {
  questions: [
    { question: 'Qual cor?  com  espaços', header: 'Cor', multiSelect: false, options: [{ label: 'Azul', description: 'a' }, { label: 'Verde', description: 'v' }] },
    { question: 'Quais extras?', header: 'Extras', multiSelect: true, options: [{ label: 'X', description: '' }, { label: 'Y' }, { label: 'Z' }] },
  ],
};
const PEDIDO = { ...SESSAO, tool_name: 'AskUserQuestion', tool_input: ENTRADA };

test('pergunta: o pedido leva as perguntas e a resposta válida volta em updatedInput.answers', async () => {
  const amb = ambiente();
  try {
    const respostas = { 'Qual cor?  com  espaços': 'Verde', 'Quais extras?': 'X, Z' };
    const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas }));
    assert.deepEqual(r.pedido.perguntas, [
      { pergunta: 'Qual cor?  com  espaços', cabecalho: 'Cor', multipla: false, opcoes: [{ rotulo: 'Azul', descricao: 'a' }, { rotulo: 'Verde', descricao: 'v' }] },
      { pergunta: 'Quais extras?', cabecalho: 'Extras', multipla: true, opcoes: [{ rotulo: 'X', descricao: '' }, { rotulo: 'Y', descricao: '' }, { rotulo: 'Z', descricao: '' }] },
    ]);
    const decisao = JSON.parse(r.out).hookSpecificOutput.decision;
    assert.equal(decisao.behavior, 'allow');
    assert.deepEqual(decisao.updatedInput.answers, respostas);
    assert.deepEqual(decisao.updatedInput.questions.map((q) => q.question), ENTRADA.questions.map((q) => q.question));
  } finally { amb.limpar(); }
});

test('pergunta: rótulo inventado, pergunta faltando ou "terminal" não escrevem nada (a pergunta vai para o terminal)', async () => {
  const amb = ambiente();
  try {
    const casos = [
      { decisao: 'responder', respostas: { 'Qual cor?  com  espaços': 'Roxo', 'Quais extras?': 'X' } },
      { decisao: 'responder', respostas: { 'Qual cor?  com  espaços': 'Azul' } },
      { decisao: 'terminal' },
    ];
    for (const resposta of casos) {
      const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, resposta));
      assert.equal(r.out, '', JSON.stringify(resposta));
    }
  } finally { amb.limpar(); }
});

test('corrida: PreToolUse atrasado não derruba o pedido; o PostToolUse (respondeu no terminal) derruba', async () => {
  const amb = ambiente();
  try {
    const sess = { session_id: 'corrida1', cwd: 'C:/x/proj' };
    const q = { questions: [{ question: 'Ok?', header: 'T', multiSelect: false, options: [{ label: 'Sim' }, { label: 'Não' }] }] };
    const dados = { ...sess, tool_name: 'AskUserQuestion', tool_input: q, permission_mode: 'auto' };
    evento(amb, 'UserPromptSubmit', { ...sess, prompt: 'oi' });

    // O PreToolUse chega depois do pedido; 1,5 s depois acontece a ação do teste
    const comAtraso = (acao) => pedir(amb, 'PermissionRequest', dados, () => {
      setTimeout(() => {
        evento(amb, 'PreToolUse', { ...sess, tool_name: 'AskUserQuestion', tool_input: q });
        setTimeout(acao, 1500);
      }, 300);
    });

    const a = await comAtraso(() => {
      const arq = fs.readdirSync(path.join(amb.claude, 'pedidos')).find((f) => f.endsWith('.json'));
      responder(amb, arq, { decisao: 'responder', respostas: { 'Ok?': 'Não' } });
    });
    assert.deepEqual(JSON.parse(a.out).hookSpecificOutput.decision.updatedInput.answers, { 'Ok?': 'Não' });

    await sleep(20);
    const b = await comAtraso(() => evento(amb, 'PostToolUse', { ...sess, tool_name: 'AskUserQuestion' }));
    assert.equal(b.out, '');
  } finally { amb.limpar(); }
});
