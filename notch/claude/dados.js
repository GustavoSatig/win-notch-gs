// Pasta de dados do notch: um lugar só para o hook, a status line e os instaladores (o host do Windows usa a mesma regra)
//   NOTCH_DATA_DIR (se existir)  -> essa pasta, do jeito que está (testes e instalações portáteis)
//   Windows                      -> %LOCALAPPDATA%\gustavo-notch
//   macOS                        -> ~/Library/Application Support/gustavo-notch
//   Linux                        -> $XDG_STATE_HOME/gustavo-notch ou ~/.local/state/gustavo-notch
// Sem LOCALAPPDATA no Windows cai na pasta temporária do sistema (como sempre foi)
// Nunca escreve no stdout: o hook roda em toda sessão do Claude Code
const os = require('os');
const path = require('path');

const NOME = 'gustavo-notch';

/**
 * @param {{ env?: Record<string, string | undefined>, platform?: string, home?: string, tmp?: string }} [opcoes] só os testes trocam
 * @returns {string} caminho absoluto da pasta de dados
 */
function dataDir(opcoes = {}) {
  const env = opcoes.env || process.env;
  const plataforma = opcoes.platform || process.platform;
  const home = opcoes.home || os.homedir();
  const tmp = opcoes.tmp || os.tmpdir();
  if (env.NOTCH_DATA_DIR) return env.NOTCH_DATA_DIR;
  if (plataforma === 'win32') return path.join(env.LOCALAPPDATA || tmp, NOME);
  if (plataforma === 'darwin') return path.join(home, 'Library', 'Application Support', NOME);
  return path.join(env.XDG_STATE_HOME || path.join(home, '.local', 'state'), NOME);
}

module.exports = { dataDir };
