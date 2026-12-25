// Celular › Bateria do celular no notch: parseBattery e createBattery (puros) e a rota POST /api/battery numa ponte de verdade
// (porta aleatória, pasta temporária, Tailscale falso). Rodar: node --test "notch2/phone/testes/bateria.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { createBattery, parseBattery } = require('../battery');
const { asOwner, bearer, boot, call, cleanup, pairDevice, request, sleep } = require('./ajuda');

/** O que a ponte gravou no estado.json (espera o ciclo de 40 ms do teste) */
async function readState(env) {
  await sleep(160);
  return JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
}
const post = (env, token, body, extra = {}) => request(env.port, { method: 'POST', url: '/api/battery', headers: asOwner({ ...bearer(token), 'Content-Type': 'application/json', ...extra }), body: typeof body === 'string' ? body : JSON.stringify(body) });

// ---------- battery.js ----------

test('parseBattery: inteiro de 0 a 100 e charging booleano; o resto é recusado', () => {
  assert.deepEqual(parseBattery({ level: 62, charging: true }), { level: 62, charging: true });
  assert.deepEqual(parseBattery({ level: 0, charging: false }), { level: 0, charging: false });
  assert.deepEqual(parseBattery({ level: 100, charging: false }), { level: 100, charging: false });
  assert.deepEqual(parseBattery({ level: 50, charging: true, extra: 'lixo' }), { level: 50, charging: true }, 'campo a mais é ignorado e não volta');
  for (const bad of [null, undefined, 5, 'x', [], {}, { level: 50 }, { charging: true }, { level: -1, charging: true }, { level: 101, charging: true }, { level: 50.5, charging: true }, { level: '50', charging: true }, { level: NaN, charging: true }, { level: Infinity, charging: true }, { level: 50, charging: 'true' }, { level: 50, charging: 1 }, { level: null, charging: false }]) {
    assert.equal(parseBattery(bad), null, JSON.stringify(bad));
  }
});

test('createBattery: guarda por aparelho com a hora da ponte, esquece e poda', () => {
  let t = Date.parse('2026-12-25T14:32:00.000Z');
  const store = createBattery({ now: () => t });
  assert.equal(store.get('a'), null);
  store.set('a', { level: 62, charging: false });
  t += 60_000;
  store.set('b', { level: 10, charging: true });
  assert.deepEqual(store.get('a'), { level: 62, charging: false, at: '2026-12-25T14:32:00.000Z' });
  assert.deepEqual(store.get('b'), { level: 10, charging: true, at: '2026-12-25T14:33:00.000Z' });
  store.set('a', { level: 61, charging: true });
  assert.deepEqual(store.get('a'), { level: 61, charging: true, at: '2026-12-25T14:33:00.000Z' }, 'a nova leitura troca a antiga');
  store.forget('a');
  assert.equal(store.get('a'), null);
  assert.ok(store.get('b'));
  store.set('c', { level: 5, charging: false });
  store.prune(['c']);
  assert.equal(store.get('b'), null);
  assert.ok(store.get('c'));
});

// ---------- POST /api/battery ----------

test('rota: sem Bearer 401, Origin de fora 403, dono errado 403, Host fora da lista 403', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    const body = JSON.stringify({ level: 50, charging: false });
    const noBearer = await request(env.port, { method: 'POST', url: '/api/battery', headers: asOwner({ 'Content-Type': 'application/json' }), body });
    assert.equal(noBearer.status, 401);
    const badToken = await post(env, 'a'.repeat(43), { level: 50, charging: false });
    assert.equal(badToken.status, 401);
    const origin = await post(env, token, { level: 50, charging: false }, { Origin: 'https://evil.com' });
    assert.equal(origin.status, 403);
    assert.deepEqual(origin.json, { error: 'origem' });
    const owner = await request(env.port, { method: 'POST', url: '/api/battery', headers: { 'Tailscale-User-Login': 'outro@example.com', ...bearer(token), 'Content-Type': 'application/json' }, body });
    assert.equal(owner.status, 403);
    assert.deepEqual(owner.json, { error: 'dono' });
    const noOwner = await request(env.port, { method: 'POST', url: '/api/battery', headers: { ...bearer(token), 'Content-Type': 'application/json' }, body });
    assert.equal(noOwner.status, 403);
    const host = await request(env.port, { method: 'POST', url: '/api/battery', host: 'evil.com', headers: asOwner({ ...bearer(token), 'Content-Type': 'application/json' }), body });
    assert.equal(host.status, 403);
    assert.deepEqual(host.json, { error: 'host' });
    const state = await readState(env);
    assert.equal(state.devices[0].battery, undefined, 'nada recusado chegou ao estado');
  } finally {
    await cleanup(env);
  }
});

test('rota: corpo bom = 204 e o estado.json leva battery { level, charging, at }; leitura nova troca a velha', async () => {
  const env = await boot();
  try {
    const { token, deviceId } = await pairDevice(env);
    assert.equal((await readState(env)).devices[0].battery, undefined, 'sem leitura a chave não existe');
    const ok = await post(env, token, { level: 62, charging: false });
    assert.equal(ok.status, 204);
    assert.equal(ok.text, '');
    let state = await readState(env);
    assert.equal(state.devices.length, 1);
    assert.equal(state.devices[0].id, deviceId);
    assert.equal(state.devices[0].battery.level, 62);
    assert.equal(state.devices[0].battery.charging, false);
    assert.ok(Math.abs(Date.parse(state.devices[0].battery.at) - Date.now()) < 5000, 'a hora é a da ponte');
    assert.deepEqual(Object.keys(state.devices[0].battery).sort(), ['at', 'charging', 'level']);
    assert.equal((await post(env, token, { level: 61, charging: true })).status, 204);
    state = await readState(env);
    assert.equal(state.devices[0].battery.level, 61);
    assert.equal(state.devices[0].battery.charging, true);
  } finally {
    await cleanup(env);
  }
});

test('rota: nível -1, 101, 50.5, texto e charging ausente = 400 "pedido"; JSON ruim 400 "json"; corpo grande 413; outro método 405', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    for (const bad of [{ level: -1, charging: true }, { level: 101, charging: true }, { level: 50.5, charging: true }, { level: '50', charging: true }, { level: 50 }, { level: 50, charging: 'sim' }, {}, [], null]) {
      const r = await post(env, token, bad);
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.deepEqual(r.json, { error: 'pedido' }, JSON.stringify(bad));
    }
    const json = await post(env, token, '{nao e json');
    assert.equal(json.status, 400);
    assert.deepEqual(json.json, { error: 'json' });
    const big = await post(env, token, JSON.stringify({ level: 50, charging: true, lixo: 'x'.repeat(5000) }));
    assert.equal(big.status, 413);
    const get = await call(env, token, 'GET', '/api/battery');
    assert.equal(get.status, 405);
    assert.equal(get.headers.allow, 'POST');
    assert.equal((await call(env, token, 'DELETE', '/api/battery')).status, 405);
    assert.equal((await readState(env)).devices[0].battery, undefined, 'nenhum pedido ruim guardou algo');
  } finally {
    await cleanup(env);
  }
});

test('rota: dois aparelhos não se misturam; o aparelho vem do Bearer, nunca do corpo', async () => {
  const env = await boot();
  try {
    const a = await pairDevice(env, 'Xiaomi');
    const b = await pairDevice(env, 'Pixel');
    assert.equal((await post(env, a.token, { level: 80, charging: false, deviceId: b.deviceId, id: b.deviceId })).status, 204);
    assert.equal((await post(env, b.token, { level: 15, charging: true })).status, 204);
    const state = await readState(env);
    const byId = Object.fromEntries(state.devices.map((d) => [d.id, d]));
    assert.equal(byId[a.deviceId].battery.level, 80);
    assert.equal(byId[a.deviceId].battery.charging, false);
    assert.equal(byId[b.deviceId].battery.level, 15);
    assert.equal(byId[b.deviceId].battery.charging, true);
  } finally {
    await cleanup(env);
  }
});

test('rota: "Remover do painel" apaga a leitura; repareado não herda o valor do aparelho antigo', async () => {
  const env = await boot();
  try {
    const first = await pairDevice(env, 'Xiaomi');
    assert.equal((await post(env, first.token, { level: 44, charging: false })).status, 204);
    assert.ok(env.bridge.battery.get(first.deviceId));
    const removed = await call(env, first.token, 'DELETE', '/api/device');
    assert.equal(removed.status, 204);
    assert.equal(env.bridge.battery.get(first.deviceId), null, 'a ponte esqueceu a leitura');
    assert.equal((await post(env, first.token, { level: 44, charging: false })).status, 401, 'token revogado');
    const second = await pairDevice(env, 'Xiaomi');
    const state = await readState(env);
    assert.equal(state.devices.length, 1);
    assert.equal(state.devices[0].id, second.deviceId);
    assert.equal(state.devices[0].battery, undefined);
  } finally {
    await cleanup(env);
  }
});

test('rota: nenhuma linha no log com o valor, a chave ou o nome da rota', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    await post(env, token, { level: 62, charging: true });
    await post(env, token, { level: 999, charging: true });
    await post(env, token, '{ruim');
    await call(env, token, 'GET', '/api/battery');
    await sleep(100);
    const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : '';
    assert.ok(log.length > 0, 'o log existe (a ponte subiu)');
    assert.ok(!/bater|batter|charging|level|62|999/i.test(log.replace(/\d{4}-\d{2}-\d{2}[T ][\d:.,Z+-]+/g, '')), `log sem a leitura: ${log}`);
  } finally {
    await cleanup(env);
  }
});
