// dataDir(): a pasta de dados de cada sistema. No Windows tem que ser exatamente %LOCALAPPDATA%\gustavo-notch (como sempre foi)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { dataDir } = require('../dados');

test('NOTCH_DATA_DIR vale do jeito que está, em qualquer sistema', () => {
  for (const platform of ['win32', 'darwin', 'linux']) {
    assert.equal(dataDir({ env: { NOTCH_DATA_DIR: 'X:/qualquer/pasta', LOCALAPPDATA: 'C:/L' }, platform }), 'X:/qualquer/pasta');
  }
});

test('Windows: LOCALAPPDATA\\gustavo-notch', () => {
  const r = dataDir({ env: { LOCALAPPDATA: 'C:\\Users\\fulano\\AppData\\Local' }, platform: 'win32', tmp: 'C:\\tmp' });
  assert.equal(r, path.join('C:\\Users\\fulano\\AppData\\Local', 'gustavo-notch'));
});

test('Windows sem LOCALAPPDATA: pasta temporária do sistema', () => {
  assert.equal(dataDir({ env: {}, platform: 'win32', tmp: 'T' }), path.join('T', 'gustavo-notch'));
});

test('macOS: Application Support', () => {
  assert.equal(dataDir({ env: {}, platform: 'darwin', home: '/Users/f' }), path.join('/Users/f', 'Library', 'Application Support', 'gustavo-notch'));
});

test('Linux: XDG_STATE_HOME ou ~/.local/state', () => {
  assert.equal(dataDir({ env: { XDG_STATE_HOME: '/s' }, platform: 'linux', home: '/home/f' }), path.join('/s', 'gustavo-notch'));
  assert.equal(dataDir({ env: {}, platform: 'linux', home: '/home/f' }), path.join('/home/f', '.local', 'state', 'gustavo-notch'));
});

test('sem opções usa o ambiente real do processo (e não escreve nada)', () => {
  assert.equal(typeof dataDir(), 'string');
});
