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

// ---------- texto livre (formato 2): `livres` = perguntas cuja resposta é texto ----------
const decisaoDe = (r) => JSON.parse(r.out).hookSpecificOutput.decision;
const Q1 = 'Qual cor?  com  espaços';
const Q2 = 'Quais extras?';

test('texto livre: com `livres` o texto chega inteiro (acento, quebra de linha), sem `livres` é recusado', async () => {
  const amb = ambiente();
  try {
    const texto = 'nenhuma das duas, use ROXO\ne também "ç" ã';
    const ok = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas: { [Q1]: texto, [Q2]: 'X' }, livres: [Q1] }));
    assert.equal(ok.pedido.formato, 2);
    assert.deepEqual(decisaoDe(ok).updatedInput.answers, { [Q1]: texto, [Q2]: 'X' });
    // o mesmo texto SEM `livres` não é rótulo: a pergunta volta ao Claude (sem saída)
    const semLivres = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas: { [Q1]: texto, [Q2]: 'X' } }));
    assert.equal(semLivres.out, '');
  } finally { amb.limpar(); }
});

test('texto livre na múltipla: o texto entra depois das marcadas; as outras perguntas continuam só com rótulo', async () => {
  const amb = ambiente();
  try {
    const resp = { [Q1]: 'Azul', [Q2]: 'X, Z, e mais isto aqui' };
    const ok = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas: resp, livres: [Q2] }));
    assert.deepEqual(decisaoDe(ok).updatedInput.answers, resp);
    // texto numa pergunta que NÃO está em `livres` continua exigindo rótulo
    const errada = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas: { [Q1]: 'texto solto', [Q2]: 'X' }, livres: [Q2] }));
    assert.equal(errada.out, '');
  } finally { amb.limpar(); }
});

test('texto livre: vazio, só espaços, acima de 2000, tipo errado e pergunta que não existe em `livres` são recusados', async () => {
  const amb = ambiente();
  try {
    const casos = [
      { respostas: { [Q1]: '   ', [Q2]: 'X' }, livres: [Q1] },
      { respostas: { [Q1]: 'z'.repeat(2001), [Q2]: 'X' }, livres: [Q1] },
      { respostas: { [Q1]: 'ok', [Q2]: 'X' }, livres: [Q1, 'pergunta inventada'] },
      { respostas: { [Q1]: 'ok', [Q2]: 'X' }, livres: 'Qual cor?' },
      { respostas: { [Q1]: 'ok', [Q2]: 'X' }, livres: [7] },
      { respostas: { [Q1]: 5, [Q2]: 'X' }, livres: [Q1] },
    ];
    for (const caso of casos) {
      const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', ...caso }));
      assert.equal(r.out, '', JSON.stringify(caso).slice(0, 80));
    }
    // 2000 exatos passam
    const limite = 'y'.repeat(2000);
    const ok = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas: { [Q1]: limite, [Q2]: 'X' }, livres: [Q1] }));
    assert.equal(decisaoDe(ok).updatedInput.answers[Q1].length, 2000);
  } finally { amb.limpar(); }
});

test('texto livre: caracteres de controle somem e o texto nunca vai para o hook.log', async () => {
  const amb = ambiente();
  try {
    const segredo = 'SEGREDO-DA-RESPOSTA';
    const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'responder', respostas: { [Q1]: `a\u0000b\t${segredo}`, [Q2]: 'X' }, livres: [Q1] }));
    assert.equal(decisaoDe(r).updatedInput.answers[Q1], `ab\t${segredo}`);
    assert.ok(!fs.readFileSync(path.join(amb.base, 'hook.log'), 'utf8').includes(segredo));
  } finally { amb.limpar(); }
});
