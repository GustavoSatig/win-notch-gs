// hook.js: campos origem e entrada da sessão, vindos de CLAUDE_CODE_ENTRYPOINT e TERM_PROGRAM
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, evento, lerJson } = require('./ajuda');

const casos = [
  { nome: 'painel', ep: 'claude-vscode', tp: undefined, origem: 'painel', entrada: 'claude-vscode' },
  { nome: 'cli puro', ep: 'cli', tp: undefined, origem: 'terminal', entrada: 'cli' },
  { nome: 'cli no vscode', ep: 'cli', tp: 'vscode', origem: 'terminal-vscode', entrada: 'cli' },
  { nome: 'cli em outro terminal', ep: 'cli', tp: 'WindowsTerminal', origem: 'terminal', entrada: 'cli' },
  { nome: 'sdk-ts', ep: 'sdk-ts', tp: undefined, origem: 'sdk', entrada: 'sdk-ts' },
  { nome: 'sdk-py', ep: 'sdk-py', tp: undefined, origem: 'sdk', entrada: 'sdk-py' },
  { nome: 'app Claude Desktop (aba Code)', ep: 'claude-desktop', tp: undefined, origem: 'desktop', entrada: 'claude-desktop' },
  { nome: 'app Claude Desktop com sufixo', ep: 'claude-desktop-code', tp: 'vscode', origem: 'desktop', entrada: 'claude-desktop-code' },
  { nome: 'valor estranho', ep: 'mcp', tp: undefined, origem: 'outro', entrada: 'mcp' },
  { nome: 'vazio', ep: '', tp: undefined, origem: 'desconhecido', entrada: '' },
  { nome: 'sem variável', ep: undefined, tp: undefined, origem: 'desconhecido', entrada: '' },
  { nome: 'lixo (só [\\w-], 32 caracteres)', ep: 'a b/c<d>' + 'x'.repeat(60), tp: undefined, origem: 'outro', entrada: ('abcd' + 'x'.repeat(60)).slice(0, 32) },
];

for (const c of casos) {
  test(`origem: ${c.nome}`, () => {
    const amb = ambiente();
    try {
      const env = {};
      if (c.ep !== undefined) env.CLAUDE_CODE_ENTRYPOINT = c.ep;
      if (c.tp !== undefined) env.TERM_PROGRAM = c.tp;
      for (const nome of ['SessionStart', 'UserPromptSubmit', 'Stop']) {
        const r = evento(amb, nome, { session_id: 's1', prompt: 'oi' }, env);
        assert.equal(r.out, '', `${nome}: stdout vazio`);
      }
      const s = lerJson(path.join(amb.claude, 's1.json'));
      assert.deepEqual([s.origem, s.entrada], [c.origem, c.entrada]);
    } finally { amb.limpar(); }
  });
}

test('origem: sessão antiga sem o campo recebe a origem no próximo evento', () => {
  const amb = ambiente();
  try {
    fs.writeFileSync(path.join(amb.claude, 's2.json'), JSON.stringify({ id: 's2', estado: 'pronto', projeto: 'velho' }));
    evento(amb, 'UserPromptSubmit', { session_id: 's2', cwd: 'C:/x/velho', prompt: 'a' }, { CLAUDE_CODE_ENTRYPOINT: 'cli' });
    const s = lerJson(path.join(amb.claude, 's2.json'));
    assert.equal(s.origem, 'terminal');
    assert.equal(s.estado, 'trabalhando');
  } finally { amb.limpar(); }
});
