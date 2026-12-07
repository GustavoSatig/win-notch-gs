// hook.js: subagentes (SubagentStart/Stop, ferramenta Agent, falha, SessionEnd, limpeza) e o instalador de hooks, sempre em pasta temporária
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { HOOK, CLAUDE } = require('./ajuda');
const INSTALAR = path.join(CLAUDE, 'instalar-hooks.js');
// O ambiente do hook aponta para a pasta temporária (LOCALAPPDATA e NOTCH_DATA_DIR); a pasta de dados é <dir>/gustavo-notch
const envDe = (dir) => ({ ...process.env, LOCALAPPDATA: dir, NOTCH_DATA_DIR: path.join(dir, 'gustavo-notch') });
const RAIZ = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-u-'));
let n = 0;
test.after(() => fs.rmSync(RAIZ, { recursive: true, force: true }));

function novoAmbiente() {
  const dir = path.join(RAIZ, `amb${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
const SESSAO = 'sessao-u-1';
const pastaAg = (dir, s = SESSAO) => path.join(dir, 'gustavo-notch', 'agentes', s);
const lerAg = (dir, id, s = SESSAO) => JSON.parse(fs.readFileSync(path.join(pastaAg(dir, s), `${id}.json`), 'utf8'));
const lerSessao = (dir, s = SESSAO) => JSON.parse(fs.readFileSync(path.join(dir, 'gustavo-notch', 'claude', `${s}.json`), 'utf8'));
const existeAg = (dir, id, s = SESSAO) => fs.existsSync(path.join(pastaAg(dir, s), `${id}.json`));

// Transcript falso com meta.json ao lado
function transcript(dir, s = SESSAO) {
  const t = path.join(dir, 'proj', `${s}.jsonl`);
  fs.mkdirSync(path.join(dir, 'proj', s, 'subagents'), { recursive: true });
  fs.writeFileSync(t, '');
  return t;
}
function meta(dir, id, obj, s = SESSAO) {
  fs.writeFileSync(path.join(dir, 'proj', s, 'subagents', `agent-${id}.meta.json`), JSON.stringify(obj));
}

function evento(dir, nome, dados) {
  const entrada = JSON.stringify({ hook_event_name: nome, session_id: SESSAO, cwd: 'C:/x/proj', transcript_path: path.join(dir, 'proj', `${SESSAO}.jsonl`), ...dados });
  const r = spawnSync(process.execPath, [HOOK, nome], { input: entrada, env: envDe(dir), encoding: 'utf8' });
  const novo = ['SubagentStart', 'SubagentStop', 'PostToolUseFailure'].includes(nome) || dados.tool_name === 'Agent' || dados.agent_id;
  if (novo && (r.stdout || '') !== '') throw new Error(`stdout não vazio em ${nome}: ${r.stdout}`);
  if (r.status !== 0) throw new Error(`exit ${r.status} em ${nome}`);
  return r;
}

const teste = (nome, fn) => test(nome, fn);
function igual(a, b, msg) { assert.deepEqual(a, b, msg); }
function ok(c, msg) { assert.ok(c, msg); }

const lancar = (dir, tuid, tipo, desc, extra = {}) => evento(dir, 'PreToolUse', { tool_name: 'Agent', tool_use_id: tuid, tool_input: { subagent_type: tipo, description: desc, prompt: `prompt de ${desc} `.repeat(40), ...extra } });
const iniciar = (dir, id, tipo) => evento(dir, 'SubagentStart', { agent_id: id, agent_type: tipo });

// 1. Sequência completa (com meta)
teste('1 sequência completa', () => {
  const d = novoAmbiente(); transcript(d);
  evento(d, 'UserPromptSubmit', { prompt: 'oi' });
  lancar(d, 'toolu_A1', 'Plan', 'Planejar a fase');
  meta(d, 'aaaa1111', { agentType: 'Plan', description: 'Planejar a fase', toolUseId: 'toolu_A1', model: 'claude-opus-5-5', effort: 'high', requestShape: 'foreground' });
  iniciar(d, 'aaaa1111', 'Plan');
  let a = lerAg(d, 'aaaa1111');
  igual([a.estado, a.tipo, a.descricao, a.modelo, a.esforco, a.segundoPlano, a.toolUseId], ['rodando', 'Plan', 'Planejar a fase', 'claude-opus-5-5', 'high', false, 'toolu_A1'], 'após start');
  ok(a.prompt.length > 0 && a.prompt.length <= 300, 'prompt 300');
  evento(d, 'PreToolUse', { agent_id: 'aaaa1111', agent_type: 'Plan', tool_name: 'Read', tool_use_id: 't1', tool_input: { file_path: 'C:/x/hook.js' } });
  evento(d, 'PreToolUse', { agent_id: 'aaaa1111', agent_type: 'Plan', tool_name: 'Grep', tool_use_id: 't2', tool_input: { pattern: 'foo' } });
  a = lerAg(d, 'aaaa1111');
  igual([a.ferramentas, a.atividade.tipo, a.atividade.texto], [2, 'buscar', 'Procurando foo'], 'ferramentas');
  const sess = lerSessao(d);
  igual(sess.atividade.texto, 'Planejar a fase: Procurando foo', 'prefixo da sessão');
  evento(d, 'PreToolUse', { agent_id: 'aaaa1111', agent_type: 'Plan', tool_name: 'SubagentHandback', tool_use_id: 't3', tool_input: { message: 'Relatório final do plano' } });
  a = lerAg(d, 'aaaa1111');
  igual(a.resumo, 'Relatório final do plano', 'handback'); igual(a.ferramentas, 2, 'handback não conta');
  evento(d, 'SubagentStop', { agent_id: 'aaaa1111', agent_type: 'Plan', last_assistant_message: 'texto qualquer final', stop_hook_active: false });
  a = lerAg(d, 'aaaa1111');
  igual([a.estado, a.resumo], ['pronto', 'Relatório final do plano'], 'após stop'); ok(a.fim && a.duracaoMs >= 0, 'fim/duração');
  evento(d, 'PostToolUse', { tool_name: 'Agent', tool_use_id: 'toolu_A1', tool_input: { subagent_type: 'Plan', description: 'Planejar a fase' }, tool_response: { status: 'completed', agentId: 'aaaa1111', resolvedModel: 'claude-opus-5-5', totalToolUseCount: 7, totalDurationMs: 4321, content: [{ type: 'text', text: 'x' }] } });
  a = lerAg(d, 'aaaa1111');
  igual([a.estado, a.ferramentas, a.duracaoMs, a.modelo], ['pronto', 7, 4321, 'claude-opus-5-5'], 'após PostToolUse');
  // estado da sessão não foi quebrado
  igual(lerSessao(d).estado, 'trabalhando', 'sessão');
  ok(!fs.readdirSync(pastaAg(d)).some((x) => x.endsWith('.pend')), 'sem .pend sobrando');
});

// 2. SubagentStart antes do PreToolUse(Agent), sem meta
teste('2 start antes do PreToolUse', () => {
  const d = novoAmbiente(); transcript(d);
  iniciar(d, 'bbbb2222', 'Explore');
  let a = lerAg(d, 'bbbb2222'); igual([a.toolUseId, a.descricao], [null, ''], 'sem par ainda');
  lancar(d, 'toolu_B1', 'Explore', 'Explorar o repo', { run_in_background: true, model: 'haiku' });
  a = lerAg(d, 'bbbb2222');
  igual([a.toolUseId, a.descricao, a.segundoPlano, a.modelo], ['toolu_B1', 'Explorar o repo', true, 'haiku'], 'pareado');
  ok(a.prompt.startsWith('prompt de Explorar'), 'prompt');
});

// 3. Três pares simultâneos (Plan, Plan, Explore), vários rounds, ordem aleatória, com e sem meta
function paralelo(comandos) {
  return Promise.all(comandos.map(([dir, nome, dados]) => new Promise((res) => {
    const entrada = JSON.stringify({ hook_event_name: nome, session_id: SESSAO, cwd: 'C:/x/proj', transcript_path: path.join(dir, 'proj', `${SESSAO}.jsonl`), ...dados });
    const p = spawn(process.execPath, [HOOK, nome], { env: envDe(dir) });
    let out = ''; p.stdout.on('data', (c) => (out += c));
    p.on('close', (code) => res({ code, out }));
    p.stdin.end(entrada);
  })));
}
async function simultaneo(comMeta, rounds) {
  for (let r = 0; r < rounds; r++) {
    const d = novoAmbiente(); transcript(d);
    const defs = [['aaa1', 'toolu_P1', 'Plan', 'Plano um'], ['aaa2', 'toolu_P2', 'Plan', 'Plano dois'], ['aaa3', 'toolu_E1', 'Explore', 'Explorar']];
    const cmds = [];
    for (const [id, tu, tipo, desc] of defs) {
      if (comMeta) meta(d, id, { agentType: tipo, description: desc, toolUseId: tu, model: 'sonnet', requestShape: 'background' });
      cmds.push([d, 'PreToolUse', { tool_name: 'Agent', tool_use_id: tu, tool_input: { subagent_type: tipo, description: desc, prompt: 'p ' + desc } }]);
      cmds.push([d, 'SubagentStart', { agent_id: id, agent_type: tipo }]);
    }
    cmds.sort(() => Math.random() - 0.5);
    const out = await paralelo(cmds);
    if (out.some((x) => x.code !== 0 || x.out !== '')) throw new Error('saída/exit inesperado');
    const arqs = fs.readdirSync(pastaAg(d));
    const jsons = arqs.filter((x) => x.endsWith('.json'));
    igual(jsons.length, 3, 'três arquivos');
    const tus = []; const descs = [];
    for (const j of jsons) { const a = JSON.parse(fs.readFileSync(path.join(pastaAg(d), j), 'utf8')); tus.push(a.toolUseId); descs.push(a.descricao); ok(a.estado === 'rodando', 'rodando'); ok(a.prompt, 'prompt ' + a.id + ' round ' + r); }
    igual(new Set(tus).size, 3, `toolUseIds distintos (round ${r}): ${tus}`);
    igual(new Set(descs).size, 3, `descrições distintas (round ${r}): ${descs}`);
    // tipo coerente com o lançamento
    for (const j of jsons) { const a = JSON.parse(fs.readFileSync(path.join(pastaAg(d), j), 'utf8')); const def = defs.find((x) => x[1] === a.toolUseId); igual(a.tipo, def[2], `tipo do ${a.toolUseId}`); }
    if (!comMeta) ok(!arqs.some((x) => x.endsWith('.pend')), 'pend sobrando: ' + arqs);
  }
}

// 4. Meta falso (inexistente, lixo, sem campos)
teste('4 meta falso/ausente', () => {
  const d = novoAmbiente(); transcript(d);
  iniciar(d, 'cccc4441', 'general-purpose'); // sem meta
  let a = lerAg(d, 'cccc4441'); igual(a.estado, 'rodando', 'sem meta cria mesmo assim');
  fs.writeFileSync(path.join(d, 'proj', SESSAO, 'subagents', 'agent-cccc4442.meta.json'), '{lixo');
  iniciar(d, 'cccc4442', 'Plan'); igual(lerAg(d, 'cccc4442').estado, 'rodando', 'meta inválida');
  meta(d, 'cccc4443', { agentType: 'Plan', requestShape: 'background' });
  iniciar(d, 'cccc4443', 'Plan'); a = lerAg(d, 'cccc4443'); igual([a.segundoPlano, a.descricao], [true, ''], 'meta parcial');
  // transcript_path ausente
  evento(d, 'SubagentStart', { agent_id: 'cccc4444', agent_type: 'Plan', transcript_path: undefined });
  igual(lerAg(d, 'cccc4444').estado, 'rodando', 'sem transcript_path');
  // meta chega só no stop
  meta(d, 'cccc4441', { agentType: 'general-purpose', description: 'tardia' });
  evento(d, 'SubagentStop', { agent_id: 'cccc4441', agent_type: 'general-purpose', last_assistant_message: 'ok' });
  igual(lerAg(d, 'cccc4441').descricao, 'tardia', 'meta no stop');
});

// 5. Segundo plano: async_launched -> Stop da sessão (continua rodando) -> SubagentStop
teste('5 segundo plano', () => {
  const d = novoAmbiente(); transcript(d);
  lancar(d, 'toolu_S1', 'general-purpose', 'Tarefa longa', { run_in_background: true });
  meta(d, 'dddd5551', { agentType: 'general-purpose', description: 'Tarefa longa', toolUseId: 'toolu_S1', model: 'claude-opus-5-5', requestShape: 'background' });
  iniciar(d, 'dddd5551', 'general-purpose');
  evento(d, 'PostToolUse', { tool_name: 'Agent', tool_use_id: 'toolu_S1', tool_input: { subagent_type: 'general-purpose', run_in_background: true }, tool_response: { status: 'async_launched', agentId: 'dddd5551', description: 'Tarefa longa', outputFile: 'x', resolvedModel: 'claude-opus-5-5' } });
  let a = lerAg(d, 'dddd5551'); igual([a.estado, a.segundoPlano], ['rodando', true], 'async');
  evento(d, 'Stop', { last_assistant_message: 'fim do turno' });
  a = lerAg(d, 'dddd5551'); igual(a.estado, 'rodando', 'Stop não mexe no 2º plano');
  evento(d, 'SubagentStop', { agent_id: 'dddd5551', agent_type: 'general-purpose', last_assistant_message: 'feito' });
  a = lerAg(d, 'dddd5551'); igual([a.estado, a.resumo], ['pronto', 'feito'], 'pronto');
  igual(lerSessao(d).estado, 'pronto', 'sessão pronta pelo Stop');
});

// 6. Failure -> falhou / interrompido (e API Error no stop)
teste('6 falha e interrupção', () => {
  const d = novoAmbiente(); transcript(d);
  lancar(d, 'toolu_F1', 'Plan', 'Vai falhar');
  meta(d, 'eeee6661', { agentType: 'Plan', description: 'Vai falhar', toolUseId: 'toolu_F1', requestShape: 'foreground' });
  iniciar(d, 'eeee6661', 'Plan');
  evento(d, 'PostToolUseFailure', { tool_name: 'Agent', tool_use_id: 'toolu_F1', error: 'Deu ruim\nsegunda linha', is_interrupt: false, duration_ms: 900, tool_input: {} });
  let a = lerAg(d, 'eeee6661'); igual([a.estado, a.erro, a.duracaoMs], ['falhou', 'Deu ruim', 900], 'falhou'); ok(a.fim, 'fim');
  lancar(d, 'toolu_F2', 'Plan', 'Vai ser abortado');
  meta(d, 'eeee6662', { agentType: 'Plan', description: 'Vai ser abortado', toolUseId: 'toolu_F2', requestShape: 'foreground' });
  iniciar(d, 'eeee6662', 'Plan');
  evento(d, 'PostToolUseFailure', { tool_name: 'Agent', tool_use_id: 'toolu_F2', error: 'abortado', is_interrupt: true, tool_input: {} });
  igual(lerAg(d, 'eeee6662').estado, 'interrompido', 'interrompido');
  // falha antes de começar: só o .pend
  lancar(d, 'toolu_F3', 'Explore', 'Nunca começou');
  evento(d, 'PostToolUseFailure', { tool_name: 'Agent', tool_use_id: 'toolu_F3', error: 'x', is_interrupt: false, tool_input: {} });
  igual(lerAg(d, 'toolu_F3').estado, 'falhou', 'falha sem start');
  // falha de outra ferramenta: ignora
  evento(d, 'PostToolUseFailure', { tool_name: 'Bash', tool_use_id: 'toolu_B', error: 'x', tool_input: {} });
  // API Error no stop
  iniciar(d, 'eeee6663', 'Plan');
  evento(d, 'SubagentStop', { agent_id: 'eeee6663', agent_type: 'Plan', last_assistant_message: 'API Error: 529 overloaded' });
  a = lerAg(d, 'eeee6663'); igual(a.estado, 'falhou', 'API Error'); ok(a.erro.startsWith('API Error'), 'erro');
});

// 7. Stop da sessão com primeiro plano rodando -> interrompido
teste('7 stop com primeiro plano rodando', () => {
  const d = novoAmbiente(); transcript(d);
  meta(d, 'ffff7771', { agentType: 'Plan', description: 'fg', toolUseId: 'toolu_G1', requestShape: 'foreground' });
  iniciar(d, 'ffff7771', 'Plan');
  meta(d, 'ffff7772', { agentType: 'Plan', description: 'bg', toolUseId: 'toolu_G2', requestShape: 'background' });
  iniciar(d, 'ffff7772', 'Plan');
  evento(d, 'Stop', {});
  const a = lerAg(d, 'ffff7771'); igual(a.estado, 'interrompido', 'fg'); ok(a.fim, 'fim');
  igual(lerAg(d, 'ffff7772').estado, 'rodando', 'bg segue');
});

// 8. SubagentStop/Start com agent_type '' sem start: nada
teste('8 agente interno ignorado', () => {
  const d = novoAmbiente(); transcript(d);
  evento(d, 'SubagentStop', { agent_id: 'gggg8881', agent_type: '', last_assistant_message: 'x' });
  evento(d, 'SubagentStart', { agent_id: 'gggg8882', agent_type: '' });
  evento(d, 'SubagentStop', { agent_id: 'gggg8883', agent_type: 'Plan', last_assistant_message: 'x' }); // com tipo mas sem start
  ok(!fs.existsSync(pastaAg(d)) || fs.readdirSync(pastaAg(d)).length === 0, 'nada criado');
});

// 9. SessionEnd apaga
teste('9 SessionEnd apaga a pasta', () => {
  const d = novoAmbiente(); transcript(d);
  iniciar(d, 'hhhh9991', 'Plan');
  ok(fs.existsSync(pastaAg(d)), 'criou');
  evento(d, 'SessionEnd', {});
  ok(!fs.existsSync(pastaAg(d)), 'apagou');
});

// 10. Entrada lixo
teste('10 entrada lixo', () => {
  const d = novoAmbiente();
  for (const lixo of ['', 'não é json', '{"hook_event_name":"SubagentStop"}', '{"hook_event_name":"SubagentStart","agent_id":123,"agent_type":{}}',
    '{"hook_event_name":"PostToolUse","tool_name":"Agent","tool_response":"{{{"}', '{"hook_event_name":"PostToolUse","tool_name":"Agent","tool_response":[1,2]}',
    '{"hook_event_name":"PostToolUseFailure","tool_name":"Agent"}', '{"hook_event_name":"PreToolUse","tool_name":"Agent","agent_id":"../../x"}', 'null', '[]']) {
    const r = spawnSync(process.execPath, [HOOK, 'SubagentStop'], { input: lixo, env: { ...process.env, LOCALAPPDATA: d }, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`exit ${r.status} para ${lixo}`);
    if (r.stdout) throw new Error(`stdout para ${lixo}: ${r.stdout}`);
  }
});

// 11b. Pedido de permissão de dentro de subagente + SessionStart com modelo
async function permissao() {
  const d = novoAmbiente(); transcript(d);
  const base = path.join(d, 'gustavo-notch'); fs.mkdirSync(path.join(base, 'claude'), { recursive: true });
  fs.writeFileSync(path.join(base, 'notch2.vivo'), 'x');
  evento(d, 'SessionStart', { source: 'startup', model: 'claude-opus-5-5' });
  igual(lerSessao(d).modelo, 'claude-opus-5-5', 'modelo na sessão');
  meta(d, 'iiii1111', { agentType: 'Plan', description: 'Plano com permissão', toolUseId: 'toolu_Q1', requestShape: 'foreground' });
  iniciar(d, 'iiii1111', 'Plan');
  const entrada = JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: SESSAO, cwd: 'C:/x/proj', agent_id: 'iiii1111', agent_type: 'Plan', tool_name: 'Bash', tool_input: { command: 'ls' } });
  const p = spawn(process.execPath, [HOOK, 'PermissionRequest'], { env: { ...process.env, LOCALAPPDATA: d } });
  let out = ''; p.stdout.on('data', (c) => (out += c));
  p.stdin.end(entrada);
  const pedidos = path.join(base, 'claude', 'pedidos');
  let ped = null;
  for (let i = 0; i < 60 && !ped; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try { const f = fs.readdirSync(pedidos).find((x) => x.endsWith('.json')); if (f) ped = JSON.parse(fs.readFileSync(path.join(pedidos, f), 'utf8')); } catch { /* ainda */ }
  }
  if (!ped) { p.kill(); throw new Error('pedido não criado'); }
  igual(ped.agente, { id: 'iiii1111', tipo: 'Plan', descricao: 'Plano com permissão' }, 'agente no pedido');
  fs.mkdirSync(path.join(base, 'claude', 'respostas'), { recursive: true });
  fs.writeFileSync(path.join(base, 'claude', 'respostas', `${ped.id}.json`), JSON.stringify({ decisao: 'permitir' }));
  await new Promise((r) => p.on('close', r));
  ok(out.includes('"behavior":"allow"'), 'saída do permitir: ' + out);
  // pedido do agente principal não leva "agente"
  const p2 = spawn(process.execPath, [HOOK, 'PermissionRequest'], { env: { ...process.env, LOCALAPPDATA: d } });
  p2.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: SESSAO, cwd: 'C:/x/proj', tool_name: 'Bash', tool_input: { command: 'ls' } }));
  let ped2 = null;
  for (let i = 0; i < 60 && !ped2; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try { const f = fs.readdirSync(pedidos).find((x) => x.endsWith('.json')); if (f) ped2 = JSON.parse(fs.readFileSync(path.join(pedidos, f), 'utf8')); } catch { /* ainda */ }
  }
  if (!ped2) { p2.kill(); throw new Error('pedido 2 não criado'); }
  ok(!('agente' in ped2), 'principal sem agente');
  fs.writeFileSync(path.join(base, 'claude', 'respostas', `${ped2.id}.json`), JSON.stringify({ decisao: 'terminal' }));
  await new Promise((r) => p2.on('close', r));
}

// 11c. Limpeza no UserPromptSubmit
teste('9b limpeza no prompt', () => {
  const d = novoAmbiente(); transcript(d);
  iniciar(d, 'jjjj1111', 'Plan');
  evento(d, 'SubagentStop', { agent_id: 'jjjj1111', agent_type: 'Plan', last_assistant_message: 'ok' });
  const velho = lerAg(d, 'jjjj1111'); velho.fim = new Date(Date.now() - 3 * 3600e3).toISOString();
  fs.writeFileSync(path.join(pastaAg(d), 'jjjj1111.json'), JSON.stringify(velho));
  iniciar(d, 'jjjj2222', 'Plan');
  fs.writeFileSync(path.join(pastaAg(d), 'sessao.json'), '{"versao":1}');
  fs.writeFileSync(path.join(pastaAg(d), 'lancar-velho.pend'), '{}'); fs.utimesSync(path.join(pastaAg(d), 'lancar-velho.pend'), new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
  fs.writeFileSync(path.join(pastaAg(d), 'lancar-novo.usado'), '{}');
  evento(d, 'UserPromptSubmit', { prompt: 'x' });
  ok(!existeAg(d, 'jjjj1111'), 'terminado velho apagado'); ok(existeAg(d, 'jjjj2222'), 'rodando fica');
  ok(fs.existsSync(path.join(pastaAg(d), 'sessao.json')), 'sessao.json fica');
  ok(!fs.existsSync(path.join(pastaAg(d), 'lancar-velho.pend')), '.pend velho some'); ok(fs.existsSync(path.join(pastaAg(d), 'lancar-novo.usado')), '.usado novo fica');
});

// 14. Instalador
teste('14 instalador', () => {
  const arq = path.join(RAIZ, 'settings-14.json');
  const terceiro = { hooks: { SubagentStop: [{ matcher: 'Plan', hooks: [{ type: 'command', command: 'echo terceiro' }] }], PostToolUseFailure: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo outro' }] }] }, statusLine: { type: 'command', command: 'x' } };
  fs.writeFileSync(arq, JSON.stringify(terceiro));
  const rodar = (...a) => spawnSync(process.execPath, [INSTALAR, ...a], { env: { ...process.env, NOTCH_CLAUDE_SETTINGS: arq }, encoding: 'utf8' });
  let r = rodar(); igual(r.status, 0, 'exit');
  let c = JSON.parse(fs.readFileSync(arq, 'utf8'));
  const nosso = (g) => g.hooks.some((h) => h.command.split('\\').join('/').toLowerCase().includes('notch/claude/hook.js'));
  for (const ev of ['SubagentStart', 'SubagentStop', 'PostToolUseFailure']) ok((c.hooks[ev] || []).some(nosso), `${ev} instalado`);
  igual(c.hooks.SubagentStart[0].hooks[0].async, true, 'start async'); igual(c.hooks.SubagentStop.find(nosso).hooks[0].async, true, 'stop async');
  const f = c.hooks.PostToolUseFailure.find(nosso); igual([f.matcher, f.hooks[0].async], ['Agent|Task', true], 'failure');
  ok(c.hooks.SubagentStop.some((g) => g.hooks[0].command === 'echo terceiro'), 'terceiro stop'); ok(c.hooks.PostToolUseFailure.some((g) => g.hooks[0].command === 'echo outro'), 'terceiro failure');
  const antes = JSON.stringify(c);
  r = rodar(); c = JSON.parse(fs.readFileSync(arq, 'utf8')); igual(JSON.stringify(c), antes, 'idempotente');
  igual(c.hooks.SubagentStart.length, 1, 'sem duplicar');
  r = rodar('--remover'); c = JSON.parse(fs.readFileSync(arq, 'utf8'));
  igual(JSON.stringify(c.hooks), JSON.stringify(terceiro.hooks), '--remover mantém terceiros'); igual(c.statusLine, terceiro.statusLine, 'statusLine');
  ok(!('SubagentStart' in c.hooks), 'start removido');
  ok(fs.readdirSync(RAIZ).some((x) => x.startsWith('settings-14.json.bak-')), 'backup');
  // json inválido
  fs.writeFileSync(arq, '{ruim'); r = rodar(); igual(r.status, 1, 'inválido exit 1'); igual(fs.readFileSync(arq, 'utf8'), '{ruim', 'inalterado');
  // arquivo novo em pasta que não existe
  const novo = path.join(RAIZ, 'sub', 'novo.json'); r = spawnSync(process.execPath, [INSTALAR], { env: { ...process.env, NOTCH_CLAUDE_SETTINGS: novo }, encoding: 'utf8' });
  igual(r.status, 0, 'cria novo'); ok(Object.keys(JSON.parse(fs.readFileSync(novo, 'utf8')).hooks).length >= 12, '12 eventos');
});

teste('3a 3 pares simultâneos (com meta, 15 rodadas)', () => simultaneo(true, 15));
teste('3b 3 pares simultâneos (sem meta, 15 rodadas)', () => simultaneo(false, 15));
teste('11 permissão de subagente + modelo na sessão', permissao);
