const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { findExe, readTailscale, parseStatus, parseServe } = require('../tailscale');

const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const fake = (map) => async (_exe, args) => {
  const key = args.join(' ');
  if (!(key in map)) throw Object.assign(new Error('x'), { code: 1 });
  const v = map[key];
  if (v instanceof Error) throw v;
  return { stdout: v };
};

test('parseStatus: Running com dono e nome da máquina', () => {
  const s = parseStatus(fx('status-ok.json'));
  assert.deepEqual(s, { backend: 'Running', dnsName: 'avell.tail1234.ts.net', owner: 'dono@example.com' });
  assert.equal(parseStatus('não é json'), null);
  assert.equal(parseStatus('{}'), null);
});

test('parseServe só aceita a porta da ponte', () => {
  assert.equal(parseServe(fx('serve-ok.json'), 47630), true);
  assert.equal(parseServe(fx('serve-outro.json'), 47630), false);
  assert.equal(parseServe('{}', 47630), false);
  assert.equal(parseServe('lixo', 47630), false);
});

test('readTailscale: ok, serve faltando, parado, ausente, erro', async () => {
  const ok = await readTailscale({ exe: 'ts', port: 47630, exec: fake({ 'status --json': fx('status-ok.json'), 'serve status --json': fx('serve-ok.json') }) });
  assert.deepEqual(ok, { tailscale: 'ok', serve: 'ok', dnsName: 'avell.tail1234.ts.net', owner: 'dono@example.com' });
  const noServe = await readTailscale({ exe: 'ts', port: 47630, exec: fake({ 'status --json': fx('status-ok.json') }) });
  assert.equal(noServe.serve, 'missing');
  assert.equal(noServe.tailscale, 'ok');
  const stopped = await readTailscale({ exe: 'ts', port: 47630, exec: fake({ 'status --json': fx('status-stopped.json') }) });
  assert.equal(stopped.tailscale, 'stopped');
  assert.equal(stopped.owner, null);
  assert.equal((await readTailscale({ exe: null, port: 47630 })).tailscale, 'missing');
  const enoent = await readTailscale({ exe: 'ts', port: 47630, exec: fake({ 'status --json': Object.assign(new Error('x'), { code: 'ENOENT' }) }) });
  assert.equal(enoent.tailscale, 'missing');
  const bad = await readTailscale({ exe: 'ts', port: 47630, exec: fake({ 'status --json': 'lixo' }) });
  assert.equal(bad.tailscale, 'error');
});

test('findExe: PATH e pasta padrão', () => {
  const exists = (f) => f === path.join('C:\\x', 'tailscale.exe');
  assert.equal(findExe({ env: { PATH: 'C:\\a;C:\\x' }, platform: 'win32', exists }), path.join('C:\\x', 'tailscale.exe'));
  assert.equal(findExe({ env: { PATH: '' }, platform: 'win32', exists: (f) => f.startsWith('C:\\Program Files\\Tailscale') }), 'C:\\Program Files\\Tailscale\\tailscale.exe');
  assert.equal(findExe({ env: { PATH: '' }, platform: 'win32', exists: () => false }), null);
});
