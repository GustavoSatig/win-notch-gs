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

test('statusline: na mesma janela a leitura nova vence a gravada (reset antecipado com o mesmo resets_at)', () => {
  const amb = ambiente();
  try {
    const agora = Math.floor(Date.now() / 1000);
    const volta = agora + 86400;
    const arquivo = path.join(amb.base, 'uso', 'claude.json');
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    const gravado = { versao: 1, fonte: 'claude', nome: 'Claude', atualizado: new Date().toISOString(), janelas: [{ id: 'semana', rotulo: 'Semana', uso: 97, volta: new Date(volta * 1000).toISOString() }] };
    fs.writeFileSync(arquivo, JSON.stringify(gravado));
    const entrada = { session_id: 'sessao-reset', rate_limits: { seven_day: { used_percentage: 0, resets_at: volta } } };
    const r = spawnSync(process.execPath, [path.join(CLAUDE, 'statusline.js')], { input: JSON.stringify(entrada), env: amb.env, encoding: 'utf8' });
    assert.equal(r.status, 0);
    const uso = lerJson(arquivo);
    assert.deepEqual(uso.janelas.map((j) => [j.id, j.uso]), [['semana', 0]]);
  } finally { amb.limpar(); }
});

// ---------- uso separado por conta ----------

const ORG_A = '00000000-0000-4000-8000-000000000001'; // chave 11e594f48195 (o mesmo vetor está em notch2/host/testes/uso-contas.test.ps1)
const ORG_B = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb'; // chave 642c62760aa5
const CHAVE_A = '11e594f48195';
const CHAVE_B = '642c62760aa5';
const EMAIL = 'fulano.secreto@example.com';

// ~/.claude.json de teste: a conta logada (com e-mail e nome, que nunca podem aparecer nos arquivos do notch) e lixo grande no meio
function gravarClaudeJson(amb, org, plano = 'Ultra') {
  const conta = { accountUuid: 'bbbbbbbb-2222-4333-8444-cccccccccccc', organizationUuid: org, planDisplayName: plano, organizationName: `${EMAIL}'s Organization`, emailAddress: EMAIL, displayName: 'Fulano Secreto' };
  fs.writeFileSync(path.join(amb.local, '.claude.json'), JSON.stringify({ projects: { 'C:/x': { a: 1 }, 'c:/x': { a: 2 } }, oauthAccount: conta }));
}

function rodarStatusline(amb, entrada = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const dados = { session_id: 'sessao-conta', rate_limits: { five_hour: { used_percentage: 30, resets_at: agora + 3600 }, seven_day: { used_percentage: 10, resets_at: agora + 86400 } }, ...entrada };
  const r = spawnSync(process.execPath, [path.join(CLAUDE, 'statusline.js')], { input: JSON.stringify(dados), env: amb.env, encoding: 'utf8' });
  assert.equal(r.status, 0);
  return r;
}

// Texto de todos os arquivos gravados na pasta de dados (para provar que UUID, e-mail e nome não vazam)
function textoDaPasta(dir) {
  let texto = '';
  for (const nome of fs.readdirSync(dir, { withFileTypes: true })) {
    const caminho = path.join(dir, nome.name);
    texto += nome.isDirectory() ? textoDaPasta(caminho) : `${nome.name}\n${fs.readFileSync(caminho, 'utf8')}\n`;
  }
  return texto;
}

test('statusline com conta: grava claude-<chave>.json com conta e plano, apaga o claude.json antigo e não vaza UUID, e-mail nem nome', () => {
  const amb = ambiente();
  try {
    gravarClaudeJson(amb, ORG_A);
    const antigo = path.join(amb.base, 'uso', 'claude.json');
    fs.mkdirSync(path.dirname(antigo), { recursive: true });
    fs.writeFileSync(antigo, JSON.stringify({ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: new Date().toISOString(), janelas: [{ id: '5h', rotulo: '5 h', uso: 99, volta: null }] }));
    rodarStatusline(amb);
    assert.equal(fs.existsSync(antigo), false, 'o claude.json de antes da separação sai');
    const uso = lerJson(path.join(amb.base, 'uso', `claude-${CHAVE_A}.json`));
    assert.equal(uso.fonte, `claude-${CHAVE_A}`);
    assert.equal(uso.nome, 'Claude');
    assert.equal(uso.conta, CHAVE_A);
    assert.equal(uso.plano, 'Ultra');
    assert.deepEqual(uso.janelas.map((j) => [j.id, j.uso]), [['5h', 30], ['semana', 10]], 'o 99% do arquivo antigo não entra');
    const tudo = textoDaPasta(amb.base);
    for (const proibido of [ORG_A, EMAIL, 'Fulano', 'bbbbbbbb-2222']) assert.equal(tudo.includes(proibido), false, `vazou ${proibido}`);
  } finally { amb.limpar(); }
});

test('statusline com conta: a organização em maiúsculas dá a mesma chave e duas contas ficam em arquivos separados', () => {
  const amb = ambiente();
  try {
    gravarClaudeJson(amb, ORG_A.toUpperCase());
    rodarStatusline(amb, { rate_limits: { five_hour: { used_percentage: 11, resets_at: Math.floor(Date.now() / 1000) + 3600 } } });
    gravarClaudeJson(amb, ORG_B, 'Max 5x');
    rodarStatusline(amb, { rate_limits: { five_hour: { used_percentage: 77, resets_at: Math.floor(Date.now() / 1000) + 3600 } } });
    const a = lerJson(path.join(amb.base, 'uso', `claude-${CHAVE_A}.json`));
    const b = lerJson(path.join(amb.base, 'uso', `claude-${CHAVE_B}.json`));
    assert.deepEqual(a.janelas.map((j) => j.uso), [11]);
    assert.deepEqual(b.janelas.map((j) => j.uso), [77]);
    assert.equal(b.plano, 'Max 5x');
    assert.equal(fs.existsSync(path.join(amb.base, 'uso', 'claude.json')), false);
  } finally { amb.limpar(); }
});

test('statusline sem conta legível (sem arquivo, corrompido, sem oauthAccount, organização inválida ou grande demais): grava claude.json como antes', () => {
  const casos = {
    'sem arquivo': null,
    corrompido: '{"oauthAccount": {"organizationUuid": "' + ORG_A,
    'sem oauthAccount': JSON.stringify({ projects: {} }),
    'organização inválida': JSON.stringify({ oauthAccount: { organizationUuid: 'isto nao e um uuid', planDisplayName: 'Pro' } }),
    'grande demais': JSON.stringify({ lixo: 'x'.repeat(8 * 1024 * 1024 + 16), oauthAccount: { organizationUuid: ORG_A } }),
    'organização não é texto': JSON.stringify({ oauthAccount: { organizationUuid: 42 } }),
  };
  for (const [nome, conteudo] of Object.entries(casos)) {
    const amb = ambiente();
    try {
      if (conteudo !== null) fs.writeFileSync(path.join(amb.local, '.claude.json'), conteudo);
      rodarStatusline(amb);
      const uso = lerJson(path.join(amb.base, 'uso', 'claude.json'));
      assert.equal(uso.fonte, 'claude', nome);
      assert.equal(uso.conta, undefined, nome);
      assert.equal(uso.plano, undefined, nome);
      assert.equal(fs.readdirSync(path.join(amb.base, 'uso')).length, 1, nome);
    } finally { amb.limpar(); }
  }
});

test('statusline: plano que parece e-mail ou texto longo não vira rótulo (a conta continua valendo)', () => {
  for (const plano of [EMAIL, 'x'.repeat(40), '', 42, null]) {
    const amb = ambiente();
    try {
      gravarClaudeJson(amb, ORG_A, plano);
      rodarStatusline(amb);
      const uso = lerJson(path.join(amb.base, 'uso', `claude-${CHAVE_A}.json`));
      assert.equal(uso.conta, CHAVE_A);
      assert.equal(uso.plano, undefined);
      assert.equal(textoDaPasta(amb.base).includes(EMAIL), false);
    } finally { amb.limpar(); }
  }
});

test('statusline com conta: leitura repetida sem mudança não regrava o arquivo (e mudar o plano regrava)', () => {
  const amb = ambiente();
  try {
    gravarClaudeJson(amb, ORG_A);
    const entrada = { rate_limits: { five_hour: { used_percentage: 30, resets_at: 4102444800 } } };
    rodarStatusline(amb, entrada);
    const arquivo = path.join(amb.base, 'uso', `claude-${CHAVE_A}.json`);
    const antes = lerJson(arquivo);
    rodarStatusline(amb, entrada);
    assert.equal(lerJson(arquivo).atualizado, antes.atualizado);
    gravarClaudeJson(amb, ORG_A, 'Max 20x');
    rodarStatusline(amb, entrada);
    assert.equal(lerJson(arquivo).plano, 'Max 20x');
  } finally { amb.limpar(); }
});
