// statusline.js: mostra a linha no terminal e grava o uso e a sessão na pasta de dados (temporária)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { CLAUDE, ambiente, lerJson } = require('./ajuda');

test('statusline: linha no terminal, uso e informações da sessão na pasta de dados', () => {
  const amb = ambiente();
  try {
    const agora = Math.floor(Date.now() / 1000);
    const entrada = {
      session_id: 'sessao-sl',
      model: { id: 'claude-opus-5-5', display_name: 'Opus 5.5' },
      context_window: { used_percentage: 63 },
      rate_limits: { five_hour: { used_percentage: 42, resets_at: agora + 3600 }, seven_day: { used_percentage: 18, resets_at: agora + 86400 } },
    };
    const r = spawnSync(process.execPath, [path.join(CLAUDE, 'statusline.js')], { input: JSON.stringify(entrada), env: amb.env, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /5h 42%/);
    assert.match(r.stdout, /ctx 63%/);
    const uso = lerJson(path.join(amb.base, 'uso', 'claude.json'));
    assert.equal(uso.fonte, 'claude');
    assert.deepEqual(uso.janelas.map((j) => [j.id, j.uso]), [['5h', 42], ['semana', 18]]);
    const info = lerJson(path.join(amb.base, 'agentes', 'sessao-sl', 'sessao.json'));
    assert.equal(info.sessao, 'sessao-sl');
    assert.equal(info.contexto, 63);
  } finally { amb.limpar(); }
});

test('statusline: entrada inválida não quebra (sai com 0) e não cria nada fora da pasta de dados', () => {
  const amb = ambiente();
  try {
    const r = spawnSync(process.execPath, [path.join(CLAUDE, 'statusline.js')], { input: '{lixo', env: amb.env, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.equal(fs.existsSync(path.join(amb.base, 'uso', 'claude.json')), false);
  } finally { amb.limpar(); }
});
