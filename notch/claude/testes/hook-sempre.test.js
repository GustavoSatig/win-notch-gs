// hook.js: perigo, "Sempre" (regras só da sessão), comando cortado. Tudo numa pasta temporária (ajuda.js): nunca toca nos dados nem no ~/.claude reais.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CLAUDE, ambiente, pedir, responder } = require('./ajuda');

const SESSAO = { session_id: 'sempre123', cwd: 'C:/x/proj' };
const TERMINAL = { CLAUDE_CODE_ENTRYPOINT: 'cli' };
const saida = (r) => JSON.parse(r.out).hookSpecificOutput.decision;
/** Sugestão real do Bash (sonda 4, 22/12/2026): o destino vem localSettings */
const sugestao = (comando) => [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: comando }], behavior: 'allow', destination: 'localSettings' }];
const bash = (command, extra = {}) => ({ ...SESSAO, tool_name: 'Bash', tool_input: { command }, permission_mode: 'default', permission_suggestions: sugestao(command), ...extra });

async function com(dados, resposta, env = TERMINAL, hook) {
  const amb = ambiente();
  try { return await pedir(amb, 'PermissionRequest', dados, (arq) => responder(amb, arq, resposta), env, true, hook); } finally { amb.limpar(); }
}

test('pedido comum: perigo null (conferido e normal) e o botão Sempre com a regra em texto', async () => {
  const r = await com(bash('npm test'), { decisao: 'terminal' });
  assert.equal(r.pedido.perigo, null);
  assert.deepEqual(r.pedido.sempre, ['Bash(npm test)']);
  assert.equal(r.pedido.alvoCortado, undefined);
  assert.equal(r.pedido.alvoInteiro, undefined);
  assert.equal(r.pedido.formato, 2);
});

test('permitir sem "sempre" não grava regra nenhuma', async () => {
  const r = await com(bash('npm test'), { decisao: 'permitir' });
  assert.deepEqual(saida(r), { behavior: 'allow' });
});

test('Sempre: grava a regra só da sessão, com objeto novo (nunca a sugestão crua nem o destino dela)', async () => {
  const r = await com(bash('npm test'), { decisao: 'permitir', sempre: true });
  assert.deepEqual(saida(r), { behavior: 'allow', updatedPermissions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test' }], behavior: 'allow', destination: 'session' }] });
  assert.equal(JSON.stringify(r.out).includes('localSettings'), false);
});

test('Sempre: regra escrita no arquivo de resposta é ignorada (só vale a que o hook guardou)', async () => {
  const injetada = [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'rm -rf *' }, { toolName: 'Bash' }], behavior: 'allow', destination: 'userSettings' }];
  const r = await com(bash('npm test'), { decisao: 'permitir', sempre: true, regras: injetada, updatedPermissions: injetada, rules: injetada, sugestoes: injetada });
  const dec = saida(r);
  assert.deepEqual(dec.updatedPermissions, [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test' }], behavior: 'allow', destination: 'session' }]);
  assert.equal(r.out.includes('rm -rf'), false);
  // sem regra guardada (comando perigoso) a resposta com regra injetada só permite desta vez
  const p = await com(bash('rm -rf build'), { decisao: 'permitir', sempre: true, regras: injetada, updatedPermissions: injetada });
  assert.deepEqual(saida(p), { behavior: 'allow' });
});

test('Sempre: só o `true` literal vale', async () => {
  for (const sempre of ['true', 1, 'sim', { a: 1 }, [true], null, false]) {
    const r = await com(bash('npm test'), { decisao: 'permitir', sempre });
    assert.deepEqual(saida(r), { behavior: 'allow' }, JSON.stringify(sempre));
  }
});

test('Sempre com negar, terminal ou responder não faz nada', async () => {
  const n = await com(bash('npm test'), { decisao: 'negar', sempre: true });
  assert.deepEqual(saida(n), { behavior: 'deny', message: 'O Gustavo negou pelo notch.' });
  const t = await com(bash('npm test'), { decisao: 'terminal', sempre: true });
  assert.equal(t.out, '');
});

test('comando perigoso: perigo com o motivo, sem botão Sempre, e permitir (segurado no notch) só permite desta vez', async () => {
  const r = await com(bash('git reset --hard origin/main'), { decisao: 'permitir', sempre: true });
  assert.deepEqual(r.pedido.perigo, { motivo: 'pode perder trabalho do git' });
  assert.equal(r.pedido.sempre, undefined);
  assert.deepEqual(saida(r), { behavior: 'allow' });
});

test('perigo depois do caractere 220: o cartão corta, o hook confere o comando inteiro e guarda o texto inteiro', async () => {
  const comprido = `echo ${'a'.repeat(300)} && rm -rf /`;
  const r = await com(bash(comprido), { decisao: 'terminal' });
  assert.deepEqual(r.pedido.perigo, { motivo: 'apaga arquivos' });
  assert.equal(r.pedido.alvoCortado, true);
  assert.equal(r.pedido.alvoInteiro, comprido);
  assert.ok(r.pedido.alvo.length <= 220 && r.pedido.alvo.endsWith('…'));
});

test('comando cortado e normal: alvoCortado e alvoInteiro (até 4000 caracteres, com as quebras de linha)', async () => {
  const longo = `echo um\n${'ls -la # comentario longo\n'.repeat(12)}`;
  const r = await com(bash(longo), { decisao: 'terminal' });
  assert.equal(r.pedido.perigo, null);
  assert.equal(r.pedido.alvoCortado, true);
  assert.equal(r.pedido.alvoInteiro, longo.trim());
  const enorme = await com(bash(`echo ${'b'.repeat(6000)}`), { decisao: 'terminal' });
  assert.equal(enorme.pedido.alvoInteiro.length, 4000);
  const curto = await com(bash('echo ' + 'c'.repeat(200)), { decisao: 'terminal' });
  assert.equal(curto.pedido.alvoCortado, undefined, '205 caracteres cabem no cartão');
});

test('arquivo: Edit em arquivo sensível é perigoso e Edit normal não; sem alvo cortado em arquivo', async () => {
  const edit = (file_path) => ({ ...SESSAO, tool_name: 'Edit', tool_input: { file_path, old_string: 'a', new_string: 'b' }, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  const a = await com(edit('C:/x/.claude/settings.json'), { decisao: 'terminal' });
  assert.deepEqual(a.pedido.perigo, { motivo: 'mexe em arquivo sensível' });
  const b = await com(edit('C:/x/src/app.ts'), { decisao: 'terminal' });
  assert.equal(b.pedido.perigo, null);
  assert.equal(b.pedido.sempre, undefined, 'a única sugestão é setMode: sem botão');
  assert.equal(b.pedido.alvoCortado, undefined);
});

test('MCP: sem conteúdo na regra aparece como o nome da ferramenta; nome de remoção não tem botão', async () => {
  const mcp = (tool) => ({ ...SESSAO, tool_name: tool, tool_input: { x: 1 }, permission_suggestions: [{ type: 'addRules', rules: [{ toolName: tool }], behavior: 'allow', destination: 'localSettings' }] });
  const a = await com(mcp('mcp__chrome__tabs_context'), { decisao: 'permitir', sempre: true });
  assert.deepEqual(a.pedido.sempre, ['mcp__chrome__tabs_context']);
  assert.deepEqual(saida(a).updatedPermissions[0].rules, [{ toolName: 'mcp__chrome__tabs_context' }]);
  const b = await com(mcp('mcp__x__discard_kept_worktree'), { decisao: 'terminal' });
  assert.equal(b.pedido.sempre, undefined);
  assert.equal(b.pedido.perigo, null, 'MCP nunca fica vermelho pelo nome');
});

test('plano e pergunta: sem perigo, sem sempre', async () => {
  const plano = await com({ ...SESSAO, tool_name: 'ExitPlanMode', tool_input: { plan: '# P\n1. x' }, permission_suggestions: sugestao('x') }, { decisao: 'terminal' });
  assert.equal(plano.pedido.perigo, undefined);
  assert.equal(plano.pedido.sempre, undefined);
  const pergunta = await com({ ...SESSAO, tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Q?', header: 'h', multiSelect: false, options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }] }, permission_suggestions: sugestao('x') }, { decisao: 'terminal' });
  assert.equal(pergunta.pedido.perigo, undefined);
  assert.equal(pergunta.pedido.sempre, undefined);
});

/** Cópia do hook numa pasta temporária, com o pedidos.js que o teste quiser (ou sem ele) */
function hookCopiado(pedidos) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-hook-'));
  for (const nome of ['hook.js', 'dados.js']) fs.copyFileSync(path.join(CLAUDE, nome), path.join(pasta, nome));
  if (pedidos !== undefined) fs.writeFileSync(path.join(pasta, 'pedidos.js'), pedidos);
  return { arquivo: path.join(pasta, 'hook.js'), limpar: () => fs.rmSync(pasta, { recursive: true, force: true }) };
}

test('pedidos.js ausente, com erro de sintaxe ou que lança: o pedido segue como antes, sem perigo nem sempre, e permitir funciona', async () => {
  const casos = { ausente: undefined, sintaxe: 'module.exports = {', lanca: "throw new Error('quebrou');", semFuncao: 'module.exports = {};', perigoLanca: "module.exports = { perigo() { throw new Error('x'); }, regrasSempre() { return null; }, textoDaRegra() { return ''; } };" };
  for (const [nome, codigo] of Object.entries(casos)) {
    const h = hookCopiado(codigo);
    try {
      const r = await com(bash('git reset --hard'), { decisao: 'permitir', sempre: true }, TERMINAL, h.arquivo);
      assert.equal(r.pedido.perigo, undefined, nome);
      assert.equal(r.pedido.sempre, undefined, nome);
      assert.equal(r.pedido.formato, 2, nome);
      assert.deepEqual(saida(r), { behavior: 'allow' }, nome);
    } finally { h.limpar(); }
  }
});

test('regrasSempre que lança não derruba o perigo', async () => {
  const h = hookCopiado("const p = require(require('path').join(process.env.PEDIDOS_REAL)); module.exports = { ...p, regrasSempre() { throw new Error('x'); } };");
  try {
    const r = await com(bash('git reset --hard'), { decisao: 'terminal' }, { ...TERMINAL, PEDIDOS_REAL: path.join(CLAUDE, 'pedidos.js') }, h.arquivo);
    assert.deepEqual(r.pedido.perigo, { motivo: 'pode perder trabalho do git' });
    assert.equal(r.pedido.sempre, undefined);
  } finally { h.limpar(); }
});

test('o log do hook diz o motivo do perigo e que a regra foi gravada, nunca o comando', async () => {
  const amb = ambiente();
  try {
    await pedir(amb, 'PermissionRequest', bash('psql -c "DELETE FROM clientes_segredo"'), (arq) => responder(amb, arq, { decisao: 'permitir' }), TERMINAL);
    await pedir(amb, 'PermissionRequest', bash('npm run teste-segredo'), (arq) => responder(amb, arq, { decisao: 'permitir', sempre: true }), TERMINAL);
    const log = fs.readFileSync(path.join(amb.base, 'hook.log'), 'utf8');
    assert.match(log, /perigo: apaga dados do banco/);
    assert.match(log, /sempre: regra gravada só nesta sessão/);
    assert.equal(log.includes('segredo'), false);
  } finally { amb.limpar(); }
});
