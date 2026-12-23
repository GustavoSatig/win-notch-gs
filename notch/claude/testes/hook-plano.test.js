// hook.js: plano (ExitPlanMode) lido e decidido no notch, motivo ao negar, formato 2 e o marcador de "andou" por subagente.
// Tudo numa pasta temporária (ambiente em ajuda.js): nunca toca nos dados reais nem no ~/.claude
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, evento, pedir, responder, sleep } = require('./ajuda');

const SESSAO = { session_id: 'plano123', cwd: 'C:/x/proj' };
const PLANO = '# Criar o ola.txt\n\n1. Escrever **ola** no arquivo\n2. Conferir se existe';
const ENTRADA = { plan: PLANO, planFilePath: 'C:/x/.claude/plans/a.md', chaveNova: { aninhada: [1, 2, 3], x: null } };
const PEDIDO = { ...SESSAO, tool_name: 'ExitPlanMode', tool_input: ENTRADA, permission_mode: 'plan' };
const TERMINAL = { CLAUDE_CODE_ENTRYPOINT: 'cli' };   // origem 'terminal': o notch pode aprovar (sondas de 22/12/2026)
const saida = (r) => JSON.parse(r.out).hookSpecificOutput.decision;

test('plano: o pedido leva o plano, o título, a primeira linha e formato 2', async () => {
  const amb = ambiente();
  try {
    const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'terminal' }), TERMINAL);
    assert.equal(r.pedido.tipo, 'plano');
    assert.equal(r.pedido.ferramenta, 'ExitPlanMode');
    assert.equal(r.pedido.titulo, 'Plano pronto para revisar');
    assert.equal(r.pedido.alvo, 'Criar o ola.txt');
    assert.equal(r.pedido.formato, 2);
    assert.deepEqual(r.pedido.plano, { texto: PLANO, cortado: false, aprovar: true });
    assert.equal(r.out, '', 'terminal = o Claude Code pergunta lá');
  } finally { amb.limpar(); }
});

test('plano: aprovar devolve o tool_input recebido, intacto (inclusive chave desconhecida)', async () => {
  const amb = ambiente();
  try {
    const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'permitir' }), TERMINAL);
    const decisao = saida(r);
    assert.equal(decisao.behavior, 'allow');
    assert.deepEqual(decisao.updatedInput, ENTRADA);
    assert.equal(JSON.stringify(decisao.updatedInput), JSON.stringify(ENTRADA), 'mesma ordem de chaves');
    assert.equal(decisao.updatedPermissions, undefined, 'nunca setMode nem regra: o modo seguinte é do Claude');
    assert.equal(JSON.parse(r.out).hookSpecificOutput.hookEventName, 'PermissionRequest');
  } finally { amb.limpar(); }
});

test('plano: pedir mudança = negar com o texto (acento e quebra de linha seguem)', async () => {
  const amb = ambiente();
  try {
    const texto = 'Acrescente ABACAXI no título,\ne use "ç" e ã.';
    const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'negar', mensagem: texto }), TERMINAL);
    assert.deepEqual(saida(r), { behavior: 'deny', message: `O Gustavo pediu mudanças no plano: ${texto}` });
  } finally { amb.limpar(); }
});

test('plano: pedir mudança sem texto (vazio, só espaços, grande demais, tipo errado) não devolve nada', async () => {
  const amb = ambiente();
  try {
    for (const mensagem of [undefined, '', '   \n ', 'x'.repeat(2001), 42, ['a']]) {
      const resposta = mensagem === undefined ? { decisao: 'negar' } : { decisao: 'negar', mensagem };
      const r = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, resposta), TERMINAL);
      assert.equal(r.out, '', JSON.stringify(mensagem));
    }
  } finally { amb.limpar(); }
});

test('plano de 30.000 caracteres: vai cortado em 20.000, não se aprova pelo notch, mas se pede mudança', async () => {
  const amb = ambiente();
  try {
    const grande = `# Plano enorme\n${'linha do plano com acentuação\n'.repeat(1100)}`;
    assert.ok(grande.length > 30000);
    const dados = { ...PEDIDO, tool_input: { plan: grande } };
    const a = await pedir(amb, 'PermissionRequest', dados, (arq) => responder(amb, arq, { decisao: 'permitir' }), TERMINAL);
    assert.equal(a.pedido.plano.cortado, true);
    assert.equal(a.pedido.plano.aprovar, false);
    assert.equal(a.pedido.plano.texto.length, 20000);
    assert.ok(grande.startsWith(a.pedido.plano.texto));
    assert.equal(a.out, '', 'permitir num plano cortado não aprova (o Claude pergunta no terminal)');
    const b = await pedir(amb, 'PermissionRequest', dados, (arq) => responder(amb, arq, { decisao: 'negar', mensagem: 'enxugue' }), TERMINAL);
    assert.equal(saida(b).behavior, 'deny');
  } finally { amb.limpar(); }
});

test('plano sem `plan` na entrada: texto vazio e aprovar false (não se aprova às cegas)', async () => {
  const amb = ambiente();
  try {
    const dados = { ...PEDIDO, tool_input: { planFilePath: 'x.md' } };
    const r = await pedir(amb, 'PermissionRequest', dados, (arq) => responder(amb, arq, { decisao: 'permitir' }), TERMINAL);
    assert.deepEqual(r.pedido.plano, { texto: '', cortado: false, aprovar: false });
    assert.equal(r.pedido.alvo, '');
    assert.equal(r.out, '');
  } finally { amb.limpar(); }
});

test('plano em origem não conferida (aprovar false): só leitura; terminal e pedir mudança seguem valendo', async () => {
  const amb = ambiente();
  try {
    const env = { CLAUDE_CODE_ENTRYPOINT: 'algo-novo' };   // origem 'outro'
    const a = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'permitir' }), env);
    assert.equal(a.pedido.plano.aprovar, false);
    assert.equal(a.pedido.plano.texto, PLANO);
    assert.equal(a.out, '');
    const b = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'negar', mensagem: 'mude' }), env);
    assert.equal(saida(b).message, 'O Gustavo pediu mudanças no plano: mude');
    const c = await pedir(amb, 'PermissionRequest', PEDIDO, (arq) => responder(amb, arq, { decisao: 'permitir' }), { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' });
    assert.equal(c.pedido.plano.aprovar, true, 'Desktop também (sonda 2.1.354)');
    assert.deepEqual(saida(c).updatedInput, ENTRADA);
  } finally { amb.limpar(); }
});

test('NOTCH_CHAT=1 e notch fechado: nenhum pedido, nenhuma saída', async () => {
  const amb = ambiente();
  try {
    const r = evento(amb, 'PermissionRequest', PEDIDO, { NOTCH_CHAT: '1' });
    assert.equal(r.out, '');
    const s = evento(amb, 'PermissionRequest', PEDIDO, TERMINAL);   // sem batimento: notch fechado
    assert.equal(s.out, '');
    const pasta = path.join(amb.claude, 'pedidos');
    assert.equal(fs.existsSync(pasta) ? fs.readdirSync(pasta).length : 0, 0);
  } finally { amb.limpar(); }
});

test('ExitPlanMode vira atividade "planejar" na sessão', () => {
  const amb = ambiente();
  try {
    evento(amb, 'UserPromptSubmit', { ...SESSAO, prompt: 'oi' });
    evento(amb, 'PreToolUse', { ...SESSAO, tool_name: 'ExitPlanMode', tool_input: ENTRADA });
    const s = JSON.parse(fs.readFileSync(path.join(amb.claude, 'plano123.json'), 'utf8'));
    assert.deepEqual([s.atividade.tipo, s.atividade.texto], ['planejar', 'Plano pronto para revisar']);
  } finally { amb.limpar(); }
});

test('motivo ao negar: permissão comum leva o texto; sem texto ou texto inválido fica a mensagem de sempre', async () => {
  const amb = ambiente();
  try {
    const bash = { ...SESSAO, tool_name: 'Bash', tool_input: { command: 'git push' } };
    const a = await pedir(amb, 'PermissionRequest', bash, (arq) => responder(amb, arq, { decisao: 'negar', mensagem: 'não agora\ncom linha' }));
    assert.equal(a.pedido.formato, 2);
    assert.deepEqual(saida(a), { behavior: 'deny', message: 'O Gustavo negou pelo notch e disse: não agora\ncom linha' });
    for (const mensagem of [undefined, '   ', 'y'.repeat(2001), 7]) {
      const resposta = mensagem === undefined ? { decisao: 'negar' } : { decisao: 'negar', mensagem };
      const r = await pedir(amb, 'PermissionRequest', bash, (arq) => responder(amb, arq, resposta));
      assert.deepEqual(saida(r), { behavior: 'deny', message: 'O Gustavo negou pelo notch.' }, JSON.stringify(mensagem));
    }
    // mensagem num permitir não vira nada: o permitir segue simples
    const p = await pedir(amb, 'PermissionRequest', bash, (arq) => responder(amb, arq, { decisao: 'permitir', mensagem: 'x' }));
    assert.deepEqual(saida(p), { behavior: 'allow' });
  } finally { amb.limpar(); }
});

test('texto de controle some do motivo (menos quebra de linha e tab) e nada do texto vai para o hook.log', async () => {
  const amb = ambiente();
  try {
    const segredo = 'SEGREDO-DO-MOTIVO';
    const bash = { ...SESSAO, tool_name: 'Bash', tool_input: { command: 'ls' } };
    const r = await pedir(amb, 'PermissionRequest', bash, (arq) => responder(amb, arq, { decisao: 'negar', mensagem: `a\u0000b\u0007c\td\r\ne ${segredo}` }));
    assert.equal(saida(r).message, `O Gustavo negou pelo notch e disse: abc\td\ne ${segredo}`);
    const log = fs.readFileSync(path.join(amb.base, 'hook.log'), 'utf8');
    assert.ok(!log.includes(segredo), 'o texto digitado nunca vai para o log');
  } finally { amb.limpar(); }
});

test('subagente: o PostToolUse de OUTRO subagente não derruba o pedido; o do próprio derruba', async () => {
  const amb = ambiente();
  try {
    const dados = { ...SESSAO, tool_name: 'Bash', tool_input: { command: 'ls' }, agent_id: 'meuagente1', agent_type: 'Explore' };
    // 1) outro subagente anda 1 s depois do pedido; 2 s depois o notch responde: a resposta vale
    const a = await pedir(amb, 'PermissionRequest', dados, (arq) => {
      setTimeout(() => evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Read', agent_id: 'outroagente2', agent_type: 'Explore' }), 700);
      setTimeout(() => responder(amb, arq, { decisao: 'permitir' }), 2200);
    });
    assert.equal(saida(a).behavior, 'allow', 'PostToolUse de outro subagente não derruba');
    // 2) a sessão principal anda (PostToolUse sem agent_id): o pedido do subagente também não cai (o marcador dele é só dele)
    await sleep(20);
    const b = await pedir(amb, 'PermissionRequest', dados, (arq) => {
      setTimeout(() => evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Read' }), 700);
      setTimeout(() => responder(amb, arq, { decisao: 'negar' }), 2200);
    });
    assert.equal(saida(b).behavior, 'deny', 'a sessão principal andar também não derruba o pedido de um subagente');
    // 3) o próprio subagente anda (respondeu no terminal): o pedido cai sem saída
    await sleep(20);
    const c = await pedir(amb, 'PermissionRequest', dados, () => {
      setTimeout(() => evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Bash', agent_id: 'meuagente1', agent_type: 'Explore' }), 700);
    });
    assert.equal(c.out, '');
    assert.ok(c.ms < 4500, `caiu logo depois do PostToolUse do próprio subagente (${c.ms} ms)`);
  } finally { amb.limpar(); }
});

test('sessão principal: o PostToolUse de um subagente não derruba o pedido dela; o dela derruba', async () => {
  const amb = ambiente();
  try {
    const dados = { ...SESSAO, tool_name: 'Bash', tool_input: { command: 'ls' } };
    const a = await pedir(amb, 'PermissionRequest', dados, (arq) => {
      setTimeout(() => evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Read', agent_id: 'bgagente3', agent_type: 'Explore' }), 700);
      setTimeout(() => responder(amb, arq, { decisao: 'permitir' }), 2200);
    });
    assert.equal(saida(a).behavior, 'allow', 'subagente em segundo plano trabalhando não derruba o pedido do principal');
    await sleep(20);
    const b = await pedir(amb, 'PermissionRequest', dados, () => {
      setTimeout(() => evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Bash' }), 700);
    });
    assert.equal(b.out, '');
  } finally { amb.limpar(); }
});
