// hook.js: StopFailure com limite de uso grava claude-limite.json (com o horário quando dá para ler); Stop apaga
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, evento, lerJson } = require('./ajuda');

const SESSAO = { session_id: 'limite-teste', cwd: 'C:/x/webshop' };

test('limite de uso: volta, texto do horário e erro na sessão', () => {
  const amb = ambiente();
  try {
    const arquivoLimite = path.join(amb.base, 'claude-limite.json');
    const horaLocal = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
    // [mensagem, volta esperada (ms) ou null, texto esperado]
    const casos = [
      ["You've hit your limit · resets 5pm (America/Sao_Paulo)", horaLocal(17, 0), ''],
      ['Usage limit reached · resets at 17:30', horaLocal(17, 30), ''],
      ['spend limit reached · resets Aug 8', null, 'Aug 8'],
      ['Request rejected (429)', null, ''],
    ];
    for (const [mensagem, volta, texto] of casos) {
      evento(amb, 'UserPromptSubmit', { ...SESSAO, prompt: 'oi' });
      const r = evento(amb, 'StopFailure', { ...SESSAO, error: 'rate_limit', last_assistant_message: mensagem });
      assert.equal(r.out, '', 'nada no stdout');
      const limite = lerJson(arquivoLimite);
      const sessao = lerJson(path.join(amb.claude, 'limite-teste.json'));
      assert.equal(sessao.estado, 'pronto', mensagem);
      assert.equal(sessao.erro, 'rate_limit', mensagem);
      assert.equal(limite.voltaTexto, texto, mensagem);
      if (volta === null) assert.equal(limite.volta, null, mensagem);
      else {
        // "5pm" e "17:30" são do dia (ou do dia seguinte, se já passou): só conferimos hora e minuto
        const v = new Date(limite.volta);
        const esperado = new Date(volta);
        assert.deepEqual([v.getHours(), v.getMinutes()], [esperado.getHours(), esperado.getMinutes()], mensagem);
      }
    }

    evento(amb, 'StopFailure', { ...SESSAO, error: 'overloaded', error_details: 'Overloaded' });
    assert.equal(lerJson(path.join(amb.claude, 'limite-teste.json')).resumo, 'Erro da API (overloaded). Overloaded');

    evento(amb, 'Stop', { ...SESSAO, last_assistant_message: 'feito' });
    assert.equal(fs.existsSync(arquivoLimite), false, 'o Stop apaga o aviso de limite');
    assert.equal(lerJson(path.join(amb.claude, 'limite-teste.json')).erro, null);
  } finally { amb.limpar(); }
});
