// Caminhos da ponte do celular: tudo dentro da pasta de dados do notch (a mesma regra do hook: NOTCH_DATA_DIR vence)
//   <dados>\celular\pedidos\<id>.json   host -> ponte (parear, cancelar, esquecer aparelho)
//   <dados>\celular\estado.json         ponte -> host (sem token, sem hash, sem código de pareamento)
//   <dados>\celular\aparelhos.json      só a ponte (hash SHA-256 dos tokens)
//   <dados>\celular\ponte.log           log curto (~100 KB)
//   <dados>\celular\parar.pedido        o host pede para a ponte sair
//   <dados>\celular\vapid.json          chave VAPID do push (só a ponte; a privada nunca sai daqui)
//   <dados>\celular\push.json           inscrições de push, uma por aparelho (só a ponte)
//   <dados>\celular\espelho.ligado    host: ajuste "Notch inteiro no celular" ligado (vazio); espelho.ativo e espelho\: ver mirror.js
//   <dados>\celular\fino.ativo        host: Modo fino ligado com a ponte de pé (vazio). Só com ele a ponte manda o push "Claude terminou" ({ t: 'done', p }): claude.js
//   <dados>\celular\ausente.ativo     host: sem teclado nem mouse há 2 min, com a ponte de pé (vazio; o host regrava a data a cada ~10 s). Com ele o push do pedido sai em 3 s e o hook segura o pedido até 9 min: claude.js, notch/claude/hook.js
//   <dados>\celular\interface\<id>.json  ponte -> host: o que o celular fez no notch espelhado (relay.js)
//   <dados>\celular\area\               área de transferência (só texto): para-celular.json (host -> ponte), para-pc-<id>.json (ponte -> host) e resposta-<id>.json (host -> ponte): ver transfer.js
//   <dados>\celular\recebidos\<id>.json|.part|.res  link e arquivo mandados pelo celular (inbox.js): a ponte grava .part e .json, o host move e responde com .res
//   <dados>\celular\envios\<id>.json|cancelar-<id>.json  arquivo do PC para o celular (outbox.js): o host grava o pedido (caminho, nome, tamanho, data) e a ponte lê, guarda na memória e apaga
//   <dados>\claude\pedidos\<id>.json    pedidos de permissão do Claude (o hook grava; a ponte só lê)
//   <dados>\claude\respostas\<id>.json  resposta ao pedido (a ponte grava como o host; o hook lê e apaga)
//   <dados>\api\pedidos\<id>.json       pedido de ação ao notch (API local, CONTRATOS §3.1): a ponte grava, o host lê e apaga
//   <dados>\api\respostas\<id>.json     resposta do host (a ponte lê e apaga)
//   <dados>\uso\claude*.json            cota do Claude gravada pela status line (a ponte só lê)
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
    vapid: path.join(dir, 'vapid.json'),
    push: path.join(dir, 'push.json'),
    thinOn: path.join(dir, 'fino.ativo'),
    awayOn: path.join(dir, 'ausente.ativo'),
    mirrorOn: path.join(dir, 'espelho.ligado'),
    mirrorLease: path.join(dir, 'espelho.ativo'),
    mirror: path.join(dir, 'espelho'),
    interface: path.join(dir, 'interface'),
    area: path.join(dir, 'area'),
    inbox: path.join(dir, 'recebidos'),
    outbox: path.join(dir, 'envios'),
    heartbeat: path.join(base, 'notch2.vivo'),
    gameFlag: path.join(base, 'modo-jogo.ativo'),
    claude: path.join(base, 'claude'),
    claudeRequests: path.join(base, 'claude', 'pedidos'),
    claudeAnswers: path.join(base, 'claude', 'respostas'),
    apiRequests: path.join(base, 'api', 'pedidos'),
    apiAnswers: path.join(base, 'api', 'respostas'),
    usage: path.join(base, 'uso'),
    dist: opcoes.dist || path.join(__dirname, '..', 'ui', 'dist', 'phone'),
  };
}

module.exports = { PORT, phonePaths };
