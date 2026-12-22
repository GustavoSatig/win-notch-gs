// Tempo do hook: mede milissegundos, então roda sozinho, depois dos outros testes (npm run test:hooks faz as duas partes)
const test = require('node:test');
const assert = require('node:assert/strict');
const { ambiente, evento } = require('../ajuda.js');

test('evento de estado termina rápido (o hook roda em todo evento do Claude Code)', () => {
  const amb = ambiente();
  try {
    evento(amb, 'SessionStart', { session_id: 'rapido' });   // esquenta o disco e o node
    const tempos = [];
    for (let i = 0; i < 8; i++) tempos.push(evento(amb, 'UserPromptSubmit', { session_id: 'rapido', prompt: 'x' }).ms);
    // o melhor tempo: descarta as rodadas que o resto da máquina atrasou (sozinho: ~70 ms)
    const melhor = Math.min(...tempos);
    assert.ok(melhor < 150, `melhor tempo ${melhor} ms (tempos ${tempos.join(', ')})`);
  } finally { amb.limpar(); }
});
