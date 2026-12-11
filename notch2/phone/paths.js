// Caminhos da ponte do celular: tudo dentro da pasta de dados do notch (a mesma regra do hook: NOTCH_DATA_DIR vence)
//   <dados>\celular\pedidos\<id>.json   host -> ponte (parear, cancelar, esquecer aparelho)
//   <dados>\celular\estado.json         ponte -> host (sem token, sem hash, sem código de pareamento)
//   <dados>\celular\aparelhos.json      só a ponte (hash SHA-256 dos tokens)
//   <dados>\celular\ponte.log           log curto (~100 KB)
//   <dados>\celular\parar.pedido        o host pede para a ponte sair
const path = require('path');
const { dataDir } = require('../../notch/claude/dados.js');

/** Porta fixa da ponte: só 127.0.0.1; o celular chega pelo `tailscale serve` */
const PORT = 47630;

/**
 * @param {{ env?: Record<string, string | undefined>, platform?: string, home?: string, tmp?: string, dist?: string }} [opcoes] só os testes trocam
 */
function phonePaths(opcoes = {}) {
  const base = dataDir(opcoes);
  const dir = path.join(base, 'celular');
  return {
    base,
    dir,
    requests: path.join(dir, 'pedidos'),
    state: path.join(dir, 'estado.json'),
    devices: path.join(dir, 'aparelhos.json'),
    log: path.join(dir, 'ponte.log'),
    stop: path.join(dir, 'parar.pedido'),
    heartbeat: path.join(base, 'notch2.vivo'),
    gameFlag: path.join(base, 'modo-jogo.ativo'),
    claude: path.join(base, 'claude'),
    dist: opcoes.dist || path.join(__dirname, '..', 'ui', 'dist', 'phone'),
  };
}

module.exports = { PORT, phonePaths };
