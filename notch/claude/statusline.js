// Status line do Claude Code para o notch: mostra modelo, % do limite e contexto e alimenta o Notch 2.0
// Uso (no ~/.claude/settings.json; quem configura é o instalar-statusline.js):
//   "statusLine": { "type": "command", "command": "node \"<repo>/notch/claude/statusline.js\"" }
//   --encadear: roda antes a status line que o Gustavo já tinha (salva em statusline-original.json) e mostra a saída dela
// Entrada: JSON do Claude Code pelo stdin. rate_limits.five_hour / seven_day / spend_limit { used_percentage, resets_at (epoch s) }
//   só aparece em contas Pro/Max/Ultra (ou gateway), depois da primeira resposta da sessão; cada janela pode faltar
// Saída:
//   - linha no terminal: Opus · 5h 42% · sem 18% · ctx 63%
//   - %LOCALAPPDATA%\gustavo-notch\uso\claude-<conta>.json (uso da IA; só regrava se o % mudou ou a cada 10 min)
//       { versao: 1, fonte: "claude-<conta>", nome: "Claude", conta, plano?, atualizado: ISO, janelas: [ { id, rotulo, uso, volta (ISO) } ] }
//     <conta> = 12 primeiros hex do SHA-256 do organizationUuid (oauthAccount do ~/.claude.json), em minúsculas: cada conta tem o seu arquivo.
//     Só o hash vai para o arquivo (nunca UUID, e-mail ou nome). Sem login/organização legível grava uso\claude.json (sem conta), como antes
//   - %LOCALAPPDATA%\gustavo-notch\agentes\<sessao>\sessao.json (modelo, esforço, nome e contexto da sessão)
// Regra: nunca quebrar a status line. Qualquer erro é engolido e a linha sai mesmo assim
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

// dados.js define a pasta de dados. Se faltar ou der erro, usa o caminho de sempre: a status line nunca pode quebrar
/** @type {() => string} */
let dataDir;
try { dataDir = require('./dados').dataDir; } catch { dataDir = () => path.join(process.env.LOCALAPPDATA || require('os').tmpdir(), 'gustavo-notch'); }

// Formatos dos arquivos gravados: notch2/ui/src/contracts/files.ts (conferidos por npm run check:hooks, em notch2/ui)
/** @typedef {import('../../notch2/ui/src/contracts/files').RawUsageFile} RawUsageFile */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawUsageWindow} RawUsageWindow */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawSessionInfo} RawSessionInfo */

const BASE = dataDir();
const USO = path.join(BASE, 'uso', 'claude.json');
const USO_ANTIGO = path.join(BASE, 'claude-uso.json');          // formato antigo (substituído por uso\claude.json)
const AGENTES = path.join(BASE, 'agentes');
const ORIGINAL = path.join(BASE, 'statusline-original.json');   // status line que existia antes (para o --encadear)
const LOG = path.join(BASE, 'statusline.log');                  // uma linha por sessão nova (mostra onde a status line roda)
const CLAUDE_JSON = process.env.NOTCH_CLAUDE_JSON || path.join(os.homedir(), '.claude.json');   // NOTCH_CLAUDE_JSON só nos testes
const CLAUDE_JSON_MAX = 8 * 1024 * 1024;   // ~/.claude.json maior que isso não é lido (a status line não pode demorar)
const REGRAVAR_MS = 10 * 60_000;
const MESMA_JANELA_MS = 120_000;   // voltas com até 2 min de diferença são a mesma janela
const BASH = 'C:/Program Files/Git/bin/bash.exe';   // Git Bash: só existe (e só vale) no Windows
const ENCADEAR_MS = 3000;
const ENCADEAR = process.argv.includes('--encadear');

// chave do Claude Code -> [id, rótulo] da janela
const JANELAS = { five_hour: ['5h', '5 h'], seven_day: ['semana', 'Semana'], spend_limit: ['gasto', 'Gasto'] };

function lerJson(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return null; }
}

function gravarJson(arquivo, obj) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj));
  try { fs.renameSync(tmp, arquivo); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

const ms = (iso) => (iso ? Date.parse(iso) : NaN);

// ---------- uso ----------

// Janelas do payload no formato do notch; o que o Claude Code não mandou fica de fora
function janelasDoPayload(limites) {
  const lista = [];
  for (const [chave, [id, rotulo]] of Object.entries(JANELAS)) {
    const j = limites && limites[chave];
    if (!j || typeof j.used_percentage !== 'number' || !Number.isFinite(j.used_percentage)) continue;
    const volta = Number(j.resets_at) > 0 ? new Date(Number(j.resets_at) * 1000).toISOString() : null;
    lista.push({ id, rotulo, uso: Math.round(j.used_percentage * 10) / 10, volta });
  }
  return lista;
}

// Junta o que já estava gravado com o que esta sessão leu. Na mesma janela a leitura nova vence a gravada
// (uso e volta), senão um reset antecipado com o mesmo resets_at ficaria preso no valor antigo; janela que já recomeçou sai
function juntar(antigas, novas, agora) {
  const porId = new Map();
  for (const j of [...antigas, ...novas]) {
    if (!j || typeof j.id !== 'string' || typeof j.uso !== 'number') continue;
    const volta = ms(j.volta);
    if (Number.isFinite(volta) && volta <= agora) continue;
    const atual = porId.get(j.id);
    if (!atual) { porId.set(j.id, j); continue; }
    const a = ms(atual.volta), b = ms(j.volta);
    if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) > MESMA_JANELA_MS) {
      if (b > a) porId.set(j.id, j);          // outra janela: fica a que volta depois (a mais nova)
    } else {
      porId.set(j.id, j);                     // mesma janela: a leitura nova (vem depois na lista) vence
    }
  }
  const ordem = Object.values(JANELAS).map(([id]) => id);
  return [...porId.values()].sort((x, y) => ordem.indexOf(x.id) - ordem.indexOf(y.id));
}

// Chave da conta: 12 primeiros hex do SHA-256 do organizationUuid em minúsculas (null se não parecer um UUID). O host (C#) calcula a mesma
function chaveDaConta(organizationUuid) {
  const org = typeof organizationUuid === 'string' ? organizationUuid.trim().toLowerCase() : '';
  if (!/^[0-9a-f-]{16,64}$/.test(org)) return null;
  return crypto.createHash('sha256').update(org).digest('hex').slice(0, 12);
}

// Nome do plano (planDisplayName) como rótulo curto; vazio se não for um nome simples (e-mail e afins nunca passam)
function nomeDoPlano(valor) {
  const nome = typeof valor === 'string' ? valor.trim() : '';
  return /^[\p{L}\p{N}][\p{L}\p{N} .+-]{0,23}$/u.test(nome) ? nome : '';
}

// Conta que está logada no Claude Code, lida do oauthAccount do ~/.claude.json: { chave, plano } ou null (sem login, arquivo ilegível ou grande demais).
// Só organizationUuid e planDisplayName são usados; o resto (e-mail, nome) nunca vai para o notch. Nunca lança: a status line não pode quebrar
function lerConta() {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      if (fs.statSync(CLAUDE_JSON).size > CLAUDE_JSON_MAX) return null;
      const conta = (JSON.parse(fs.readFileSync(CLAUDE_JSON, 'utf8')) || {}).oauthAccount;
      const chave = conta && typeof conta === 'object' ? chaveDaConta(conta.organizationUuid) : null;
      return chave ? { chave, plano: nomeDoPlano(conta.planDisplayName) } : null;
    } catch (e) {
      if (e && e.code === 'ENOENT') return null;
      // o Claude Code pode estar gravando o arquivo agora: espera um instante e tenta mais uma vez
      if (tentativa === 0) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8); } catch { /* sem espera */ } }
    }
  }
  return null;
}

function gravarUso(limites, agora) {
  const novas = janelasDoPayload(limites);
  if (!novas.length) return;
  const conta = lerConta();
  const fonte = conta ? `claude-${conta.chave}` : 'claude';
  const arquivoUso = conta ? path.join(BASE, 'uso', `${fonte}.json`) : USO;
  if (conta) fs.rmSync(USO, { force: true });   // o uso\claude.json de antes da separação por conta (podia misturar contas)
  const atual = lerJson(arquivoUso);
  const antigas = atual && Array.isArray(atual.janelas) ? atual.janelas : [];
  const janelas = juntar(antigas, novas, agora);
  if (!janelas.length) return;
  const resumo = (lista) => JSON.stringify((lista || []).map((j) => [j.id, j.uso, j.volta]));
  const plano = conta && conta.plano ? conta.plano : undefined;
  const igual = atual && resumo(atual.janelas) === resumo(janelas) && atual.plano === plano;
  if (igual && agora - ms(atual.atualizado) < REGRAVAR_MS) return;
  /** @type {RawUsageFile} */
  const arquivo = { versao: 1, fonte, nome: 'Claude', atualizado: new Date(agora).toISOString(), janelas };
  if (conta) arquivo.conta = conta.chave;
  if (plano) arquivo.plano = plano;
  gravarJson(arquivoUso, arquivo);
  fs.rmSync(USO_ANTIGO, { force: true });
}

// ---------- sessão ----------

// Família do modelo para o selo (Opus, Sonnet, Haiku, Fable); outro modelo fica com o nome que o Claude Code deu
function familia(modelo) {
  const id = String((modelo && modelo.id) || '').toLowerCase();
  for (const nome of ['opus', 'sonnet', 'haiku', 'fable']) if (id.includes(nome)) return nome[0].toUpperCase() + nome.slice(1);
  const nome = String((modelo && modelo.display_name) || '').trim();
  return nome ? nome.split(/\s+/)[0] : '';
}

const seguro = (x) => String(x ?? '').replace(/[^\w-]/g, '');

// Uma linha por sessão nova: tempo, sessão, versão do Claude Code e pasta (confere se a status line roda no painel do VS Code)
function registrarPrimeira(dados, sessao) {
  try {
    let linhas = [];
    try { linhas = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean); } catch { /* ainda não existe */ }
    linhas.push([new Date().toISOString(), sessao, dados.version || '?', dados.workspace?.project_dir || dados.cwd || ''].join('\t'));
    fs.mkdirSync(BASE, { recursive: true });
    fs.writeFileSync(LOG, linhas.slice(-40).join('\n') + '\n');
  } catch { /* só diagnóstico */ }
}

// Grava a info da sessão só quando modelo, esforço ou nome mudam, ou o contexto anda 5 pontos
function gravarSessao(dados) {
  const sessao = seguro(dados.session_id);
  if (!sessao) return;
  const arquivo = path.join(AGENTES, sessao, 'sessao.json');
  const pct = dados.context_window && dados.context_window.used_percentage;
  /** @type {RawSessionInfo} */
  const info = {
    versao: 1,
    sessao,
    nome: String(dados.session_name || ''),
    modelo: familia(dados.model),
    modeloId: String((dados.model && dados.model.id) || ''),
    esforco: (dados.effort && dados.effort.level) || null,
    contexto: typeof pct === 'number' && Number.isFinite(pct) ? Math.round(pct) : null,
    atualizado: new Date().toISOString(),
  };
  const atual = lerJson(arquivo);
  if (atual) {
    const balde = (c) => (typeof c === 'number' ? Math.floor(c / 5) : null);
    const igual = atual.nome === info.nome && atual.modelo === info.modelo && atual.modeloId === info.modeloId
      && atual.esforco === info.esforco && balde(atual.contexto) === balde(info.contexto);
    if (igual) return;
  } else {
    registrarPrimeira(dados, sessao);
  }
  gravarJson(arquivo, info);
}

// ---------- linha ----------

function linha(dados) {
  const partes = [familia(dados.model) || (dados.model && dados.model.display_name) || 'Claude'];
  const l = dados.rate_limits || {};
  const pct = (j) => (j && typeof j.used_percentage === 'number' ? `${Math.round(j.used_percentage)}%` : null);
  if (pct(l.five_hour)) partes.push(`5h ${pct(l.five_hour)}`);
  if (pct(l.seven_day)) partes.push(`sem ${pct(l.seven_day)}`);
  if (pct(l.spend_limit)) partes.push(`gasto ${pct(l.spend_limit)}`);
  const ctx = dados.context_window && dados.context_window.used_percentage;
  if (typeof ctx === 'number' && Number.isFinite(ctx)) partes.push(`ctx ${Math.round(ctx)}%`);
  return partes.join(' · ');
}

// Roda a status line original com a mesma entrada e entrega o que ela imprimiu ('' se falhar ou passar de 3 s).
// Passou do tempo: mata o processo e os filhos (no Windows o filho segura o pipe e o spawnSync esperaria ele acabar)
function rodarOriginal(entrada) {
  return new Promise((resolve) => {
    const original = lerJson(ORIGINAL);
    const comando = original && typeof original.command === 'string' ? original.command : '';
    if (!comando) return resolve('');
    const [exe, args] = process.platform === 'win32' && fs.existsSync(BASH)
      ? [BASH, ['-c', comando]]
      : process.platform === 'win32'
        ? ['powershell.exe', ['-NoProfile', '-Command', comando]]
        : ['sh', ['-c', comando]];
    let saida = '';
    let acabou = false;
    let limite = null;
    const fim = (texto) => { if (!acabou) { acabou = true; clearTimeout(limite); resolve(texto); } };
    let filho;
    try { filho = spawn(exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return resolve(''); }
    limite = setTimeout(() => {
      try {
        if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(filho.pid), '/T', '/F'], { windowsHide: true, timeout: 2000 });
        else filho.kill('SIGKILL');
      } catch { /* já saiu */ }
      fim('');
    }, ENCADEAR_MS);
    filho.stdout.setEncoding('utf8');
    filho.stdout.on('data', (parte) => (saida += parte));
    filho.on('error', () => fim(''));
    filho.on('close', (codigo) => fim(codigo === 0 && saida.trim() ? saida : ''));
    filho.stdin.on('error', () => { /* o original não leu a entrada */ });
    filho.stdin.end(entrada);
  });
}

let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (parte) => (entrada += parte));
process.stdin.on('end', async () => {
  let dados = {};
  try { dados = JSON.parse(entrada || '{}') || {}; } catch { /* entrada inválida */ }
  const agora = Date.now();
  try { if (dados.rate_limits) gravarUso(dados.rate_limits, agora); } catch { /* o uso é só para o notch */ }
  try { gravarSessao(dados); } catch { /* idem */ }
  let texto = '';
  if (ENCADEAR) { try { texto = await rodarOriginal(entrada); } catch { /* cai na nossa linha */ } }
  if (!texto) { try { texto = linha(dados); } catch { texto = 'Claude'; } }
  process.stdout.write(texto, () => process.exit(0));
});
