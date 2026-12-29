// @ts-check
// Hook do Claude Code para o notch: grava o estado de cada sessão num .json
// e, no PermissionRequest, espera a resposta dada no Notch (Permitir / Negar / Terminal)
// Uso (no ~/.claude/settings.json): node hook.js <Evento>   (o evento também vem no stdin: hook_event_name)
// Entrada: JSON do Claude Code pelo stdin (session_id, cwd, tool_name, tool_input, message, last_assistant_message...)
// Saída: %LOCALAPPDATA%\gustavo-notch\claude\<session_id>.json
//   estado: trabalhando | esperando | pronto   (SessionEnd apaga o arquivo); erro: tipo do erro da API (StopFailure)
// Limite de uso: StopFailure com error=rate_limit grava %LOCALAPPDATA%\gustavo-notch\claude-limite.json
//   { desde, volta (ISO ou null), voltaTexto, detalhe }; apagado quando a API volta a responder (PostToolUse / Stop)
//   projeto, mensagem, resumo, atualizado      (também lidos pelo notch v0.6)
//   origem: painel | terminal-vscode | terminal | sdk | desktop | outro | desconhecido (de CLAUDE_CODE_ENTRYPOINT; claude-desktop = app Claude Desktop)
//   titulo (título da conversa), prompt, inicio, fim, ferramentas, atividade { tipo, texto, arquivo, comando, diff { removido[], adicionado[] } }
// Permissão: grava claude\pedidos\<id>.json (com a origem da sessão) e espera claude\respostas\<id>.json ({ decisao: permitir | negar | terminal })
//   AskUserQuestion: o pedido leva perguntas[] { pergunta, cabecalho, multipla, opcoes[] { rotulo, descricao } }
//   e a resposta { decisao: responder, respostas: { <pergunta>: <rótulo> } } libera a ferramenta já respondida
//   só espera se o Notch estiver aberto (notch2.vivo atualizado nos últimos 15 s) e fora do Modo Jogo;
//   sem resposta = pergunta no terminal
//   Todo pedido leva formato: 2 (aceita motivo ao negar: resposta { decisao: negar, mensagem } e texto livre nas perguntas:
//   { decisao: responder, respostas, livres: [<perguntas cuja resposta é texto>] }; sem a marca a interface não oferece texto)
//   Perigo e "sempre" (pedidos.js, carregado só no PermissionRequest; se faltar ou der erro o pedido segue sem os campos): o pedido leva
//   perigo ({ motivo } = parece perigoso, null = conferido e normal), alvoCortado/alvoInteiro (comando que passou do que o cartão mostra) e
//   sempre (regras em texto para o botão "Sempre"). A resposta { decisao: permitir, sempre: true } grava, SÓ na sessão (destination session),
//   as regras que o próprio hook guardou na memória ao montar o pedido; regra escrita na resposta nunca vale
//   ExitPlanMode: pedido tipo 'plano' com plano { texto, cortado, aprovar }; permitir aprova (devolve o tool_input recebido em updatedInput),
//   negar com mensagem pede mudança; espera até 9 min (os outros pedidos, 5)
// Fila direcionada: no Stop, se o notch deixou claude\<sessao>.proximo, pergunta no notch se roda o próximo item;
//   Sim devolve { decision: block, reason: <prompt> } e o Claude continua com ele (veja proximoDaFila)
// Subagentes: grava %LOCALAPPDATA%\gustavo-notch\agentes\<sessao>\<agentId>.json (fora de claude\, para não virar sessão)
//   estado: rodando | pronto | falhou | interrompido; segue SubagentStart/SubagentStop, o PreToolUse/PostToolUse da ferramenta
//   Agent/Task, o PostToolUse falho e as ferramentas usadas dentro do subagente (veja a seção "subagentes" abaixo)
//   Nesses eventos o hook NUNCA escreve no stdout: qualquer saída no SubagentStop faz o subagente continuar
// Regra: nunca atrapalhar o Claude Code — qualquer erro é engolido
const fs = require('fs');
const path = require('path');

// dados.js define a pasta de dados. Se faltar ou der erro, o hook usa o caminho de sempre: ele roda em toda sessão e nunca pode quebrar
/** @type {() => string} */
let dataDir;
try { dataDir = require('./dados').dataDir; } catch { dataDir = () => path.join(process.env.LOCALAPPDATA || require('os').tmpdir(), 'gustavo-notch'); }

// Formatos dos arquivos gravados: notch2/ui/src/contracts/files.ts (conferidos por npm run check:hooks, em notch2/ui)
/** @typedef {import('../../notch2/ui/src/contracts/files').RawSession} RawSession */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawRequest} RawRequest */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawAnswer} RawAnswer */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawLimit} RawLimit */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawQueueNext} RawQueueNext */
/** @typedef {import('../../notch2/ui/src/contracts/files').RawAgent} RawAgent */

const INICIO = Date.now();
const BASE = dataDir();   // Windows: %LOCALAPPDATA%\gustavo-notch (veja dados.js)
const PASTA = path.join(BASE, 'claude');
const PEDIDOS = path.join(PASTA, 'pedidos');
const RESPOSTAS = path.join(PASTA, 'respostas');
const VIVO = path.join(BASE, 'notch2.vivo');      // o Notch atualiza a cada 5 s
const JOGO = path.join(BASE, 'modo-jogo.ativo');   // existe enquanto o Modo Jogo está ativo (avisos ficam no terminal)
const LIMITE = path.join(BASE, 'claude-limite.json'); // limite de uso da conta atingido (vale para todas as sessões)
const AGENTES = path.join(BASE, 'agentes');       // subagentes: uma pasta por sessão
const AUSENTE = path.join(BASE, 'celular', 'ausente.ativo'); // o host mantém enquanto o Gustavo está sem teclado nem mouse há 2 min (celular ligado)
// NOTCH_ESPERA_MS e NOTCH_ESPERA_AUSENTE_MS (milissegundos) só para testes; sem eles valem os tempos de verdade
const ESPERA_MAX_MS = Number(process.env.NOTCH_ESPERA_MS) || 5 * 60 * 1000;   // tempo máximo esperando o clique no notch
const ESPERA_PLANO_MS = 9 * 60 * 1000;            // plano (ExitPlanMode): ler e decidir leva mais; o limite do hook no Claude Code é 600 s
const ESPERA_AUSENTE_MS = Number(process.env.NOTCH_ESPERA_AUSENTE_MS) || 9 * 60 * 1000;   // longe do PC: ao fim dos 5 min o pedido segue até aqui (abaixo dos 600 s do limite)
const AUSENTE_FRESCO_MS = 30 * 1000;              // marcador sem renovação há mais que isto não vale (o host regrava a data a cada ~10 s)
const FORMATO = 2;                                // o pedido aceita motivo ao negar e texto livre nas perguntas (veja RawRequest.formato)
const PLANO_MAX = 20000;                          // caracteres do plano que vão para o notch; mais que isso = plano cortado (não se aprova pelo notch)
const ALVO_COMANDO_MAX = 220;                     // o que o cartão mostra de um comando (atividade) e de um alvo em JSON/URL (descreverPedido)
const ALVO_OUTRO_MAX = 200;
const ALVO_INTEIRO_MAX = 4000;                    // o texto inteiro do pedido cortado, para o painel (alvoInteiro)
const TEXTO_MAX = 2000;                           // motivo ao negar e resposta de texto livre
// Aprovar o plano pelo notch devolve o tool_input recebido em updatedInput (sondas de 22/12/2026 nas duas origens abaixo).
// Origem fora da lista: o notch só mostra o plano e o botão vira "Abrir para aprovar"
const APROVAR_PLANO = { desktop: true, terminal: true, 'terminal-vscode': true, painel: true };
const LEGADO = { trabalhando: 'UserPromptSubmit', esperando: 'Notification', pronto: 'Stop', fim: 'SessionEnd' }; // argumentos antigos

// Espera sem gastar CPU (o hook é um processo curto, pode bloquear)
function dormir(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function corta(texto, max) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

// Texto vindo de fora (plano, motivo, resposta livre): tira caracteres de controle (menos quebra de linha e tab), troca CRLF por LF e apara.
// Com max, corta nele (sem deixar meio par de surrogates); sem tipo texto devolve ''. Nunca vai para o log
function textoLimpo(valor, max = Infinity) {
  if (typeof valor !== 'string') return '';
  const t = valor.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  return /[\ud800-\udbff]$/.test(corte) ? corte.slice(0, -1) : corte;
}

// Primeiras linhas de um trecho de código, sem a indentação em comum (para o diff do notch)
function linhas(texto, max, largura = 110) {
  const todas = String(texto ?? '').replace(/\t/g, '  ').split(/\r?\n/);
  const usadas = todas.filter((l) => l.trim()).slice(0, max);
  const recuo = Math.min(...usadas.map((l) => (l.match(/^ */) || [''])[0].length), 99);
  return usadas.map((l) => {
    const s = l.slice(recuo).trimEnd();
    return s.length > largura ? s.slice(0, largura - 1) + '…' : s;
  });
}

function lerJson(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return null; }
}

// Grava num .tmp e renomeia: quem lê nunca pega o arquivo pela metade
function gravarJson(arquivo, obj) {
  const tmp = `${arquivo}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj));
  for (let i = 0; i < 6; i++) {
    try { fs.renameSync(tmp, arquivo); return; } catch { dormir(25); }
  }
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(arquivo, JSON.stringify(obj));
}

// Último texto do Claude no transcript (.jsonl), para quando o Stop não traz last_assistant_message
function ultimaResposta(arquivo) {
  try {
    const tamanho = fs.statSync(arquivo).size;
    const ler = Math.min(tamanho, 200000);
    const buf = Buffer.alloc(ler);
    const fd = fs.openSync(arquivo, 'r');
    fs.readSync(fd, buf, 0, ler, tamanho - ler);
    fs.closeSync(fd);
    for (const l of buf.toString('utf8').split('\n').reverse()) {
      let item;
      try { item = JSON.parse(l); } catch { continue; }
      if (item.type !== 'assistant') continue;
      const partes = (item.message && item.message.content) || [];
      const texto = (Array.isArray(partes) ? partes : [partes]).filter((p) => p && p.type === 'text').map((p) => p.text).join(' ');
      if (texto.trim()) return texto;
    }
  } catch { /* sem transcript: sem resumo */ }
  return '';
}

// Quando o limite volta, pelo texto do aviso: "resets 5pm" / "resets at 17:30" -> horário (hoje ou amanhã);
// outro formato ("resets Aug 8") vai como texto
function horarioDeVolta(texto, agora = new Date()) {
  const t = String(texto || '');
  const hora = t.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (hora) {
    let h = Number(hora[1]);
    const min = Number(hora[2] || 0);
    const ampm = (hora[3] || '').toLowerCase();
    if (ampm === 'pm' && h < 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    if (h <= 23 && min <= 59) {
      const d = new Date(agora);
      d.setHours(h, min, 0, 0);
      if (d <= agora) d.setDate(d.getDate() + 1);
      return { volta: d.toISOString(), voltaTexto: '' };
    }
  }
  const outro = t.match(/resets?\s+([^·\n.(]{1,24})/i);
  return { volta: null, voltaTexto: outro ? outro[1].trim() : '' };
}

// Pasta do projeto: onde o Claude Code foi aberto (a mesma do título da janela do VS Code); um cd no meio da sessão não muda.
// Sem a variável CLAUDE_PROJECT_DIR: raiz do repositório git da pasta atual
function pastaDoProjeto(cwd) {
  if (process.env.CLAUDE_PROJECT_DIR) return process.env.CLAUDE_PROJECT_DIR;
  for (let dir = cwd; dir; ) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const acima = path.dirname(dir);
    if (acima === dir) break;
    dir = acima;
  }
  return cwd;
}

// Título da conversa, o mesmo da lista de conversas do Claude Code: o renomeado à mão ou o gerado (ai-title).
// O Claude Code repete essas linhas ao longo do transcript, então o fim do arquivo basta
function tituloDaConversa(arquivo) {
  try {
    const tamanho = fs.statSync(arquivo).size;
    const ler = Math.min(tamanho, 300000);
    const buf = Buffer.alloc(ler);
    const fd = fs.openSync(arquivo, 'r');
    fs.readSync(fd, buf, 0, ler, tamanho - ler);
    fs.closeSync(fd);
    const texto = buf.toString('utf8');
    const ultimo = (re) => { let m, achado = ''; while ((m = re.exec(texto))) achado = m[1]; return achado; };
    const titulo = ultimo(/"type":"custom-title","customTitle":"((?:[^"\\]|\\.)*)"/g) || ultimo(/"type":"ai-title","aiTitle":"((?:[^"\\]|\\.)*)"/g);
    return titulo ? JSON.parse(`"${titulo}"`) : '';
  } catch { return ''; }
}

const nomeArquivo = (p) => (p ? path.basename(String(p)) : '');

// Tags que o Claude Code põe no prompt (ex.: <pasted_content id="...">): somem do texto mostrado no notch
const TAGS = /<\/?[a-z][\w-]*(?:\s[^>]*)?>/gi;

// Aviso automático do Claude Code (tarefa em segundo plano acabou): também chega como prompt, mas ninguém digitou
const AVISO_AUTOMATICO = /^\s*<task-notification>/i;

// Ferramentas de computer use e de navegador (mcp__computer-use__*, mcp__remote-devices__computer_*, Claude_Browser, Claude in Chrome)
// viram atividade "computador": o Neko aparece com o mouse na mão
const USA_COMPUTADOR = /(^|__)computer(?=$|_|-use)|claude_browser|claude-in-chrome/i;
const USA_NAVEGADOR = /claude_browser|claude-in-chrome/i;

// O que a ferramenta está fazendo, em português, para o card do notch
function atividade(ferramenta, e) {
  if (USA_COMPUTADOR.test(String(ferramenta || ''))) {
    return { tipo: 'computador', texto: USA_NAVEGADOR.test(String(ferramenta)) ? 'Usando o navegador' : 'Usando o computador' };
  }
  switch (ferramenta) {
    case 'Edit':
      return { tipo: 'editar', texto: `Editando ${nomeArquivo(e.file_path)}`, arquivo: nomeArquivo(e.file_path), diff: { removido: linhas(e.old_string, 4), adicionado: linhas(e.new_string, 4) } };
    case 'MultiEdit': {
      const primeira = (e.edits || [])[0] || {};
      return { tipo: 'editar', texto: `Editando ${nomeArquivo(e.file_path)}`, arquivo: nomeArquivo(e.file_path), diff: { removido: linhas(primeira.old_string, 4), adicionado: linhas(primeira.new_string, 4) } };
    }
    case 'Write':
      return { tipo: 'escrever', texto: `Criando ${nomeArquivo(e.file_path)}`, arquivo: nomeArquivo(e.file_path), diff: { removido: [], adicionado: linhas(e.content, 6) } };
    case 'NotebookEdit':
      return { tipo: 'editar', texto: `Editando ${nomeArquivo(e.notebook_path)}`, arquivo: nomeArquivo(e.notebook_path) };
    case 'Bash':
    case 'PowerShell':
      return { tipo: 'comando', texto: e.description ? corta(e.description, 80) : 'Rodando comando', comando: corta(e.command, 220) };
    case 'Read':
      return { tipo: 'ler', texto: `Lendo ${nomeArquivo(e.file_path)}`, arquivo: nomeArquivo(e.file_path) };
    case 'Grep':
    case 'Glob':
      return { tipo: 'buscar', texto: `Procurando ${corta(e.pattern, 50)}` };
    case 'WebFetch': {
      let site = '';
      try { site = new URL(e.url).hostname; } catch { site = corta(e.url, 50); }
      return { tipo: 'web', texto: `Abrindo ${site}` };
    }
    case 'WebSearch':
      return { tipo: 'web', texto: `Pesquisando ${corta(e.query, 50)}` };
    case 'Agent':
    case 'Task':
      return { tipo: 'agente', texto: `Agente: ${corta(e.description, 60)}` };
    case 'TodoWrite':
      return { tipo: 'planejar', texto: 'Atualizando a lista de tarefas' };
    case 'ExitPlanMode':
      return { tipo: 'planejar', texto: 'Plano pronto para revisar' };
    default:
      return { tipo: 'outro', texto: `Usando ${String(ferramenta || '').startsWith('mcp__') ? String(ferramenta).split('__')[1] : ferramenta}` };
  }
}

// Texto do pedido de permissão (o que o Claude quer fazer)
function descreverPedido(ferramenta, e) {
  const a = atividade(ferramenta, e);
  if (a.comando) return { titulo: a.texto, alvo: a.comando, tipo: a.tipo };
  if (a.arquivo) return { titulo: a.texto, alvo: a.arquivo, tipo: a.tipo, diff: a.diff };
  if (ferramenta === 'WebFetch') return { titulo: a.texto, alvo: corta(e.url, 200), tipo: a.tipo };
  return { titulo: a.texto, alvo: corta(JSON.stringify(e), 200), tipo: a.tipo };
}

// O texto inteiro do que o pedido mostra cortado em `alvo`: o comando (Bash/PowerShell), a URL ou o JSON da entrada. Arquivo e plano não cortam.
// { cortado, inteiro }: inteiro só vem quando cortado, com as quebras de linha e até ALVO_INTEIRO_MAX caracteres
function alvoInteiroDe(ferramenta, e) {
  const a = atividade(ferramenta, e);
  let texto = '';
  let max = ALVO_OUTRO_MAX;
  if (a.comando) { texto = String(e.command ?? ''); max = ALVO_COMANDO_MAX; }
  else if (a.arquivo) return { cortado: false, inteiro: '' };
  else if (ferramenta === 'WebFetch') texto = String(e.url ?? '');
  else texto = JSON.stringify(e) || '';
  const cortado = texto.replace(/\s+/g, ' ').trim().length > max;
  return { cortado, inteiro: cortado ? textoLimpo(texto, ALVO_INTEIRO_MAX) : '' };
}

// AskUserQuestion: perguntas e opções que o notch mostra para clicar
// pergunta e rótulo vão sem cortar: são as chaves/valores exatos da resposta (answers)
function lerPerguntas(e) {
  if (!Array.isArray(e.questions) || !e.questions.length) return null;
  const lista = e.questions.slice(0, 4).map((q) => ({
    pergunta: String(q.question ?? ''),
    cabecalho: corta(q.header, 40),
    multipla: Boolean(q.multiSelect),
    opcoes: (Array.isArray(q.options) ? q.options : []).map((o) => ({ rotulo: String(o.label ?? ''), descricao: corta(o.description, 200) }))
  }));
  return lista.every((p) => p.pergunta && p.opcoes.length) ? lista : null;
}

// Respostas vindas do notch: uma por pergunta, só com rótulos que existem (múltipla = rótulos separados por ", ").
// `livres` = perguntas cuja resposta é texto livre (1 a TEXTO_MAX caracteres, qualquer conteúdo): na múltipla o texto vem depois das opções marcadas.
// Devolve o mapa pergunta -> resposta já limpo (o texto livre sem controles) ou null se algo não bate
function respostasConferidas(respostas, perguntas, livres) {
  if (!respostas || typeof respostas !== 'object' || Array.isArray(respostas)) return null;
  if (livres !== undefined && (!Array.isArray(livres) || livres.some((l) => typeof l !== 'string' || !perguntas.some((p) => p.pergunta === l)))) return null;
  const textoLivre = new Set(livres || []);
  /** @type {Record<string, string>} */
  const saida = {};
  for (const p of perguntas) {
    const r = respostas[p.pergunta];
    if (typeof r !== 'string' || !r) return null;
    if (textoLivre.has(p.pergunta)) {
      if (r.length > TEXTO_MAX) return null;
      const limpo = textoLimpo(r, TEXTO_MAX);
      if (!limpo) return null;
      saida[p.pergunta] = limpo;
      continue;
    }
    const rotulos = p.opcoes.map((o) => o.rotulo);
    if (!(p.multipla ? r.split(', ') : [r]).every((x) => rotulos.includes(x))) return null;
    saida[p.pergunta] = r;
  }
  return saida;
}

// ExitPlanMode: o plano (markdown) que o notch mostra. Não lê o arquivo do plano. Sem `plan` na entrada: texto vazio e aprovar false.
// aprovar = origem em que a sonda mostrou que devolver o tool_input aprova; plano cortado nunca se aprova pelo notch
function lerPlano(entrada, origem) {
  const limpo = textoLimpo(entrada && entrada.plan);
  const cortado = limpo.length > PLANO_MAX;
  const texto = cortado ? textoLimpo(limpo, PLANO_MAX) : limpo;
  const linha = texto.split('\n').map((l) => l.replace(/^[\s#>*-]+/, '').trim()).find(Boolean) || '';
  return { plano: { texto, cortado, aprovar: Boolean(texto) && !cortado && APROVAR_PLANO[origem] === true }, alvo: corta(linha, 200) };
}

function notchAberto() {
  try { return Date.now() - fs.statSync(VIVO).mtimeMs < 15000; } catch { return false; }
}

function emJogo() { return fs.existsSync(JOGO); }

// O Gustavo está longe do PC? Marcador celular\ausente.ativo com a data renovada nos últimos 30 s. Qualquer erro (não existe, pasta sumiu, data estranha) = não: tudo como sempre
function ausenteAgora() {
  try {
    const arquivo = fs.statSync(AUSENTE);
    if (!arquivo.isFile()) return false;
    const idade = Date.now() - arquivo.mtimeMs;
    return idade >= -5000 && idade <= AUSENTE_FRESCO_MS;
  } catch { return false; }
}

// Marcador de que a sessão andou de verdade (ferramenta terminou, resposta acabou, prompt novo): claude<sessao>.passo
// O pedido de permissão usa para saber que foi respondido no terminal (o estado da sessão não serve:
// o PreToolUse roda em segundo plano e pode gravar "trabalhando" por cima depois do pedido)
const passo = (id) => path.join(PASTA, `${id}.passo`);
function marcarPasso(id) { try { fs.writeFileSync(passo(id), ''); } catch { /* sem marcador */ } }
function andouDesde(id, desde) { try { return fs.statSync(passo(id)).mtimeMs > desde; } catch { return false; } }
// Subagente: marcador próprio (agentes\<sessao>\<agente>.passo). O PostToolUse de um subagente (inclusive em segundo plano) não mexe no
// marcador da sessão: senão derrubava o pedido aberto de outro agente (ou do principal), que só olha o marcador de quem pediu
const passoAgente = (sessao, agente) => path.join(AGENTES, String(sessao).replace(/[^\w-]/g, '') || 'sem-id', `${String(agente).replace(/[^\w-]/g, '')}.passo`);
function marcarPassoAgente(sessao, agente) {
  try { fs.mkdirSync(path.dirname(passoAgente(sessao, agente)), { recursive: true }); fs.writeFileSync(passoAgente(sessao, agente), ''); } catch { /* sem marcador */ }
}
function andouAgenteDesde(sessao, agente, desde) { try { return fs.statSync(passoAgente(sessao, agente)).mtimeMs > desde; } catch { return false; } }

// Log curto dos pedidos de permissão (%LOCALAPPDATA%\gustavo-notch\hook.log), recomeça ao passar de 100 KB
const LOG = path.join(BASE, 'hook.log');
function registrar(texto) {
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 100_000) fs.rmSync(LOG, { force: true });
    fs.appendFileSync(LOG, `${new Date().toISOString()} [${process.pid}] ${texto}\n`);
  } catch { /* log nunca atrapalha */ }
}

// Confere o pedido em pedidos.js (carregado só aqui). { perigo, regras, textos } ou null se o arquivo faltar ou quebrar:
// o pedido segue como antes, sem perigo e sem "Sempre". A falha do "Sempre" não tira o perigo e vice-versa
function conferirPedido(dados, entrada) {
  try {
    const conferencia = require('./pedidos');
    const perigo = conferencia.perigo(dados.tool_name, entrada);
    let regras = null;
    try { regras = conferencia.regrasSempre(dados.permission_suggestions, dados.tool_name, entrada, perigo); } catch { registrar('  pedidos.js: regrasSempre falhou'); }
    return { perigo, regras, textos: regras ? regras.map(conferencia.textoDaRegra) : null };
  } catch (erro) {
    registrar(`  pedidos.js indisponível: ${erro && erro.message ? String(erro.message).slice(0, 80) : 'erro'}`);
    return null;
  }
}

// PermissionRequest: cria o pedido e espera o clique no notch
function pedirPermissao(dados, arquivoSessao, sessao) {
  registrar(`PermissionRequest ${dados.tool_name} (modo ${dados.permission_mode || '?'})`);
  if (!notchAberto() || emJogo()) { registrar(`  ignorado: ${emJogo() ? 'modo jogo' : 'notch fechado'}`); return; }
  const id = `${sessao.id.slice(0, 8)}-${Date.now().toString(36)}`;
  const pedido = path.join(PEDIDOS, `${id}.json`);
  const resposta = path.join(RESPOSTAS, `${id}.json`);
  fs.mkdirSync(PEDIDOS, { recursive: true });
  fs.mkdirSync(RESPOSTAS, { recursive: true });
  const entrada = dados.tool_input || {};
  const perguntas = dados.tool_name === 'AskUserQuestion' ? lerPerguntas(entrada) : null;
  const ehPlano = dados.tool_name === 'ExitPlanMode';
  const lido = ehPlano ? lerPlano(entrada, sessao.origem || '') : null;
  let agentePedido = null;
  try { agentePedido = agenteDoPedido(dados, sessao.id); } catch { /* sem dados do subagente */ }
  // Perigo, regras do "Sempre" e comando cortado: só em pedido comum (plano e pergunta não têm). Qualquer falha = pedido sem esses campos
  const analise = !perguntas && !ehPlano ? conferirPedido(dados, entrada) : null;
  let cortado = false;
  let inteiro = '';
  if (!perguntas && !ehPlano) { try { ({ cortado, inteiro } = alvoInteiroDe(dados.tool_name, entrada)); } catch { /* sem aviso de corte */ } }
  /** @type {RawRequest} */
  const dadosPedido = {
    id, sessao: sessao.id, projeto: sessao.projeto, conversa: sessao.titulo || '', origem: sessao.origem || '', ferramenta: dados.tool_name,
    ...descreverPedido(dados.tool_name, entrada), ...(perguntas ? { perguntas } : {}),
    ...(lido ? { tipo: 'plano', alvo: lido.alvo, plano: lido.plano } : {}),
    ...(analise ? { perigo: analise.perigo } : {}), ...(analise && analise.textos ? { sempre: analise.textos } : {}),
    ...(cortado ? { alvoCortado: true, alvoInteiro: inteiro } : {}),
    ...(agentePedido ? { agente: agentePedido } : {}), formato: FORMATO, criado: new Date().toISOString()
  };
  gravarJson(pedido, dadosPedido);

  let decisao = '';
  /** @type {RawAnswer | null} */
  let r = null;
  let motivo = 'tempo esgotado';
  const desde = Date.now();
  const agenteId = dados.agent_id ? idAgente(dados.agent_id) : '';
  registrar(`  pedido ${id} criado${perguntas ? ` (${perguntas.length} pergunta(s))` : ''}${ehPlano ? ' (plano)' : ''}${analise && analise.perigo ? ` (perigo: ${analise.perigo.motivo})` : ''}${analise && analise.textos ? ' (sempre)' : ''}`);
  try {
    let limite = Date.now() + (ehPlano ? ESPERA_PLANO_MS : ESPERA_MAX_MS);
    let estendido = ehPlano;   // o plano já espera o prazo longo
    for (;;) {
      if (Date.now() >= limite) {
        // fim dos 5 min: com o Gustavo longe do PC (celular\ausente.ativo) o pedido segue até 9 min, para dar tempo de responder pelo celular.
        // Uma vez estendido, vai até o fim mesmo que ele volte a mexer no PC: o cartão do notch não some na cara dele; responder em qualquer lugar encerra a espera
        if (!estendido && ausenteAgora()) {
          estendido = true;
          limite = desde + ESPERA_AUSENTE_MS;
          registrar('  longe do PC: espera estendida');
          if (Date.now() >= limite) break;
        } else break;
      }
      const lida = lerJson(resposta);
      if (lida) { r = lida; decisao = lida.decisao; motivo = `notch: ${decisao}`; break; }
      if (!notchAberto() || emJogo()) { motivo = 'notch fechou / modo jogo'; break; }
      // Respondido por fora (terminal): quem pediu andou depois do pedido (o subagente tem marcador próprio)
      if (agenteId ? andouAgenteDesde(sessao.id, agenteId, desde) : andouDesde(sessao.id, desde)) { motivo = 'respondido no terminal'; break; }
      dormir(250);
    }
  } finally {
    fs.rmSync(pedido, { force: true });
    fs.rmSync(resposta, { force: true });
    registrar(`  pedido ${id} fim: ${motivo}`);
  }

  const saida = (decision) => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));
  const trabalhando = () => gravarJson(arquivoSessao, { ...sessao, estado: 'trabalhando', mensagem: '', atualizado: new Date().toISOString() });

  // Pergunta respondida no notch: libera a ferramenta já com as respostas (pergunta -> opção escolhida ou texto livre)
  if (decisao === 'responder' && perguntas && r) {
    const conferidas = respostasConferidas(r.respostas, perguntas, r.livres);
    if (conferidas) {
      trabalhando();
      saida({ behavior: 'allow', updatedInput: { ...entrada, answers: conferidas } });
      return;
    }
  }

  if (decisao === 'permitir') {
    // Plano: só se o notch podia aprovar (origem conhecida, plano inteiro); e devolve o tool_input recebido, intacto
    if (ehPlano && !(lido && lido.plano.aprovar)) { registrar('  plano: aprovação recusada (origem ou plano cortado)'); return; }
    trabalhando();
    // "Sempre": só com as regras que o hook guardou (analise.regras); sem elas, permite só desta vez. Destino sempre `session` (nada vai para arquivo)
    if (r && r.sempre === true && analise && analise.regras) {
      saida({ behavior: 'allow', updatedPermissions: [{ type: 'addRules', rules: analise.regras.map((x) => ({ ...x })), behavior: 'allow', destination: 'session' }] });
      registrar('  sempre: regra gravada só nesta sessão');
    } else saida(ehPlano ? { behavior: 'allow', updatedInput: entrada } : { behavior: 'allow' });
  } else if (decisao === 'negar') {
    // Motivo (opcional; no plano é o pedido de mudança): 1 a TEXTO_MAX caracteres
    const texto = r && typeof r.mensagem === 'string' && r.mensagem.length <= TEXTO_MAX ? textoLimpo(r.mensagem, TEXTO_MAX) : '';
    if (ehPlano && !texto) return;   // pedir mudança sem dizer qual: nada a devolver ao Claude
    trabalhando();
    saida({ behavior: 'deny', message: texto ? (ehPlano ? `O Gustavo pediu mudanças no plano: ${texto}` : `O Gustavo negou pelo notch e disse: ${texto}`) : 'O Gustavo negou pelo notch.' });
  }
  // "terminal" ou sem resposta: sem saída -> o Claude Code pergunta normalmente
}

// Fila direcionada: o Notch (dono da fila) grava claude\<sessao>.proximo ({ id, texto }) com o próximo prompt da sessão.
// No Stop, o hook reivindica com rename atômico (.proximo -> .perguntando), pergunta no notch
// ("Rodar o próximo da fila agora?", pedido em claude\pedidos como o PermissionRequest) e espera até FILA_ESPERA_MS:
//   Sim: .perguntando -> .enviado e devolve { decision: 'block', reason: <texto do item> } (o Claude continua com ele);
//   Não, sem resposta, notch fechou ou Modo Jogo: .perguntando -> .proximo (o item continua na fila) e a sessão para normal.
// O host vê o .enviado, tira o item da fila e prepara o próximo; se ele retirar o .perguntando (item usado/removido), não envia.
// Não pergunta com o notch fechado ou no Modo Jogo. Cada parada pergunta uma vez só.
// stop_hook_active (Claude já continuando por causa de um Stop hook): só emenda se a continuação foi da fila
// (marcador claude\<sessao>.cadeia); continuação de outro Stop hook não é misturada com a fila
const cadeia = (id) => path.join(PASTA, `${id}.cadeia`);
// Tempo máximo esperando o Sim/Não (o timeout do Stop no Claude Code é 600 s; NOTCH_FILA_ESPERA_MS só para testes)
const FILA_ESPERA_MS = Number(process.env.NOTCH_FILA_ESPERA_MS) || 90 * 1000;

function proximoDaFila(dados, id, sessao, arquivoSessao) {
  if (dados.stop_hook_active) {
    if (!fs.existsSync(cadeia(id))) return null;
  } else {
    fs.rmSync(cadeia(id), { force: true });
  }
  const proximo = path.join(PASTA, `${id}.proximo`);
  const perguntando = path.join(PASTA, `${id}.perguntando`);
  if (!fs.existsSync(proximo) || !notchAberto() || emJogo() || fs.existsSync(perguntando)) return null;
  try { fs.renameSync(proximo, perguntando); } catch { return null; }   // o host retirou ou outro Stop levou
  try { const agora = new Date(); fs.utimesSync(perguntando, agora, agora); } catch { /* idade serve só para o host achar pergunta abandonada */ }
  /** @type {RawQueueNext | null} */
  const item = lerJson(perguntando);
  if (!item || typeof item.texto !== 'string' || !item.texto.trim()) {
    fs.rmSync(perguntando, { force: true });   // inválido: o host grava de novo
    return null;
  }

  // Pedido para o notch (mesma pasta e formato dos pedidos de permissão); resposta: permitir = Sim, negar = Não
  const pedidoId = `${id.slice(0, 8)}-f${Date.now().toString(36)}`;
  const pedido = path.join(PEDIDOS, `${pedidoId}.json`);
  const resposta = path.join(RESPOSTAS, `${pedidoId}.json`);
  fs.mkdirSync(PEDIDOS, { recursive: true });
  fs.mkdirSync(RESPOSTAS, { recursive: true });
  try { gravarJson(arquivoSessao, { ...sessao, estado: 'esperando', mensagem: 'Rodar o próximo da fila?', atividade: null }); } catch { /* estado é só para o notch */ }
  /** @type {RawRequest} */
  const pedidoFila = {
    id: pedidoId, sessao: id, projeto: sessao.projeto, conversa: sessao.titulo || '', origem: sessao.origem || '', ferramenta: 'Fila', tipo: 'fila',
    titulo: 'Rodar o próximo da fila agora?', alvo: corta(item.texto, 600), criado: new Date().toISOString()
  };
  gravarJson(pedido, pedidoFila);

  let sim = false;
  let motivo = 'tempo esgotado';
  try {
    const limite = Date.now() + FILA_ESPERA_MS;
    while (Date.now() < limite) {
      /** @type {RawAnswer | null} */
      const r = lerJson(resposta);
      if (r) { sim = r.decisao === 'permitir'; motivo = sim ? 'sim' : 'não'; break; }
      if (!notchAberto() || emJogo()) { motivo = 'notch fechou / modo jogo'; break; }
      if (!fs.existsSync(perguntando)) { motivo = 'item retirado pelo notch'; break; }
      dormir(250);
    }
  } finally {
    fs.rmSync(pedido, { force: true });
    fs.rmSync(resposta, { force: true });
  }

  if (sim) {
    try { fs.renameSync(perguntando, path.join(PASTA, `${id}.enviado`)); } catch { sim = false; motivo = 'item retirado pelo notch'; }
  } else if (fs.existsSync(perguntando)) {
    // Volta para a fila; se o host já gravou outro .proximo, o dele vale
    try { if (fs.existsSync(proximo)) fs.rmSync(perguntando, { force: true }); else fs.renameSync(perguntando, proximo); } catch { /* host refaz */ }
  }
  registrar(`Stop: fila ${item.id} para ${id.slice(0, 8)}: ${motivo}`);
  if (!sim) return null;
  try { fs.writeFileSync(cadeia(id), ''); } catch { /* sem marcador: não emenda o seguinte */ }
  return item;
}

// ---------- subagentes ----------
// Pasta agentes\<sessao>\: <agentId>.json (um por subagente), lancar-<toolUseId>.pend/.usado (dados do lançamento, internos)
// e sessao.json (de outra parte, não mexer). Tudo gravado com gravarJson (atômico) e, no read-modify-write, com trava por arquivo.
// Nenhuma função desta seção escreve no stdout.
const PAREAR_MS = 120 * 1000;          // janela para casar o lançamento (PreToolUse) com o subagente que começou
const seguro = (x) => String(x ?? '').replace(/[^\w-]/g, '');
const idAgente = (x) => seguro(String(x ?? '').replace(/^agent-/, ''));
const pastaAgentes = (sessao) => path.join(AGENTES, seguro(sessao) || 'sem-id');
const arquivoAgente = (sessao, id) => path.join(pastaAgentes(sessao), `${id}.json`);
const arquivoPend = (sessao, toolUseId) => path.join(pastaAgentes(sessao), `lancar-${toolUseId}.pend`);
const arquivoUsado = (sessao, toolUseId) => path.join(pastaAgentes(sessao), `lancar-${toolUseId}.usado`);
const idCurto = (id) => String(id).slice(0, 4) + '…';

// Trava simples por criação de pasta (atômica): evita dois hooks regravando o mesmo subagente ao mesmo tempo.
// Trava velha (> 2 s, hook que morreu) é derrubada; sem conseguir em ~300 ms segue sem trava.
function comTrava(alvo, fn) {
  const trava = alvo.replace(/\.json$/, '') + '.lock';
  let tenho = false;
  for (let i = 0; i < 30 && !tenho; i++) {
    try { fs.mkdirSync(trava); tenho = true; } catch {
      try { if (Date.now() - fs.statSync(trava).mtimeMs > 2000) fs.rmdirSync(trava); } catch { /* outro hook soltou */ }
      if (!tenho) dormir(10);
    }
  }
  try { return fn(); } finally { if (tenho) { try { fs.rmdirSync(trava); } catch { /* já solta */ } } }
}

/** @returns {RawAgent} */
function agenteNovo(sessao, id, tipo) {
  const agora = new Date().toISOString();
  return {
    versao: 1, id, sessao: seguro(sessao), tipo: tipo || 'general-purpose', descricao: '', prompt: '', toolUseId: null,
    modelo: null, esforco: null, segundoPlano: false, estado: 'rodando', inicio: agora, fim: null, ferramentas: 0,
    atividade: null, resumo: '', erro: null, duracaoMs: null, atualizado: agora
  };
}

// Lê, muda (fn(agente, jaExistia); retornar false cancela) e grava um subagente; criarTipo cria o arquivo se não existir
function atualizarAgente(sessao, id, fn, criarTipo) {
  if (!id) return null;
  fs.mkdirSync(pastaAgentes(sessao), { recursive: true });
  const arquivo = arquivoAgente(sessao, id);
  return comTrava(arquivo, () => {
    const atual = lerJson(arquivo);
    if (!atual && criarTipo === undefined) return null;
    const a = atual || agenteNovo(sessao, id, criarTipo);
    if (fn(a, Boolean(atual)) === false) return null;
    a.atualizado = new Date().toISOString();
    gravarJson(arquivo, a);
    return a;
  });
}

function listarAgentes(sessao) {
  const lista = [];
  let nomes = [];
  try { nomes = fs.readdirSync(pastaAgentes(sessao)); } catch { return lista; }
  for (const nome of nomes) {
    if (!nome.endsWith('.json') || nome === 'sessao.json') continue;
    const a = lerJson(path.join(pastaAgentes(sessao), nome));
    if (a && a.id) lista.push(a);
  }
  return lista;
}

// meta.json que o Claude Code grava ao lado do transcript (não documentado: se faltar, segue só com o documentado)
function lerMeta(dados, id, tentativas) {
  if (!dados.transcript_path || !id) return null;
  const arquivo = path.join(path.dirname(dados.transcript_path), path.basename(dados.transcript_path, '.jsonl'), 'subagents', `agent-${id}.meta.json`);
  for (let i = 0; i < tentativas; i++) {
    const meta = lerJson(arquivo);
    if (meta && typeof meta === 'object') return meta;
    if (i < tentativas - 1) dormir(30);
  }
  return null;
}

function lerPend(sessao, toolUseId) {
  if (!toolUseId) return null;
  return lerJson(arquivoPend(sessao, toolUseId)) || lerJson(arquivoUsado(sessao, toolUseId));
}

// Reivindica um arquivo com rename atômico (quem consegue renomear é o dono)
function reivindicar(origem, destino) {
  try { fs.renameSync(origem, destino); return true; } catch { return false; }
}

// Copia o que o lançamento (.pend) sabe para o subagente; o que a meta já trouxe não é trocado
function aplicarPend(a, pend) {
  if (!pend) return;
  a.toolUseId = a.toolUseId || pend.toolUseId;
  if (!a.descricao) a.descricao = pend.descricao || '';
  if (!a.prompt) a.prompt = pend.prompt || '';
  if (!a.modelo && pend.modelo) a.modelo = pend.modelo;
  if (pend.segundoPlano) a.segundoPlano = true;
}

const recente = (iso, ms) => { const t = Date.parse(iso); return Number.isFinite(t) && Date.now() - t < ms; };

// Subagente que começou e ainda não foi casado com um lançamento: reivindica o .pend mais antigo do mesmo tipo
function casarComLancamento(sessao, a) {
  let nomes = [];
  try { nomes = fs.readdirSync(pastaAgentes(sessao)).filter((n) => n.endsWith('.pend')); } catch { return false; }
  const pends = nomes.map((n) => ({ n, p: lerJson(path.join(pastaAgentes(sessao), n)) }))
    .filter((x) => x.p && x.p.tipo === a.tipo && recente(x.p.criado, PAREAR_MS))
    .sort((x, y) => Date.parse(x.p.criado) - Date.parse(y.p.criado));
  for (const { p } of pends) {
    if (!reivindicar(arquivoPend(sessao, p.toolUseId), arquivoUsado(sessao, p.toolUseId))) continue;
    aplicarPend(a, p);
    return true;
  }
  return false;
}

// Casar lançamento e início do subagente: tudo na mesma trava da sessão, então quem chega segundo sempre vê o primeiro
const travaPareamento = (sessao) => path.join(pastaAgentes(sessao), 'pareamento');

// PreToolUse da ferramenta Agent/Task (no agente principal): guarda o lançamento e casa com o subagente que já começou
function lancarAgente(dados, sessao) {
  const e = dados.tool_input || {};
  const toolUseId = seguro(dados.tool_use_id);
  if (!toolUseId) return;
  fs.mkdirSync(pastaAgentes(sessao), { recursive: true });
  const pend = {
    toolUseId, tipo: String(e.subagent_type || 'general-purpose'), descricao: corta(e.description, 120), prompt: corta(e.prompt, 300),
    modelo: e.model || null, segundoPlano: Boolean(e.run_in_background), criado: new Date().toISOString()
  };
  comTrava(travaPareamento(sessao), () => {
    gravarJson(arquivoPend(sessao, toolUseId), pend);
    // Primeiro o subagente que já veio com este toolUseId (meta); depois o mais antigo do mesmo tipo ainda sem par
    const candidatos = listarAgentes(sessao)
      .filter((a) => a.toolUseId === toolUseId || (!a.toolUseId && a.tipo === pend.tipo && recente(a.inicio, PAREAR_MS)))
      .sort((x, y) => (x.toolUseId === toolUseId ? 0 : 1) - (y.toolUseId === toolUseId ? 0 : 1) || Date.parse(x.inicio) - Date.parse(y.inicio));
    for (const c of candidatos) {
      const feito = atualizarAgente(sessao, c.id, (a) => {
        if (a.toolUseId && a.toolUseId !== toolUseId) return false;
        aplicarPend(a, pend);
      });
      if (feito) {
        reivindicar(arquivoPend(sessao, toolUseId), arquivoUsado(sessao, toolUseId));
        registrar(`Agent lançado ${idCurto(c.id)} ${pend.tipo} (pareado)`);
        return;
      }
    }
    registrar(`Agent lançado ${toolUseId.slice(0, 10)}… ${pend.tipo} (aguardando início)`);   // o SubagentStart busca o .pend
  });
}

function iniciarAgente(dados, sessao) {
  const id = idAgente(dados.agent_id);
  const tipo = String(dados.agent_type || '');
  if (!id || !tipo) return;   // subagente interno do Claude Code: não aparece
  const meta = lerMeta(dados, id, 3);
  let como = 'sem par';
  fs.mkdirSync(pastaAgentes(sessao), { recursive: true });
  comTrava(travaPareamento(sessao), () => atualizarAgente(sessao, id, (a, existia) => {
    // Retomada: o mesmo subagente volta a rodar
    Object.assign(a, { estado: 'rodando', fim: null, duracaoMs: null, erro: null });
    if (!existia) a.inicio = new Date().toISOString();
    if (meta) {
      como = 'meta';
      a.descricao = corta(meta.description, 120) || a.descricao;
      a.toolUseId = seguro(meta.toolUseId) || a.toolUseId;
      a.modelo = meta.model || meta.pickedEffortModel || a.modelo;
      a.esforco = meta.effort || a.esforco;
      a.segundoPlano = meta.requestShape === 'background' || a.segundoPlano;
      const pend = lerPend(sessao, a.toolUseId);
      if (pend) { aplicarPend(a, pend); reivindicar(arquivoPend(sessao, pend.toolUseId), arquivoUsado(sessao, pend.toolUseId)); }
    } else if (a.toolUseId) {
      como = 'pareado';
    } else if (casarComLancamento(sessao, a)) {
      como = 'pareado';
    }
  }, tipo));
  registrar(`SubagentStart ${idCurto(id)} ${tipo} (${como})`);
}

const textoDe = (c) => (Array.isArray(c) ? c.filter((p) => p && p.type === 'text').map((p) => p.text).join(' ') : String(c ?? ''));

function pararAgente(dados, sessao) {
  const id = idAgente(dados.agent_id);
  if (!id || !dados.agent_type) return;
  const mensagem = String(dados.last_assistant_message || '');
  const falhou = /^API Error/.test(mensagem.trim());
  const feito = atualizarAgente(sessao, id, (a) => {
    const agora = Date.now();
    a.estado = falhou ? 'falhou' : 'pronto';
    a.fim = new Date(agora).toISOString();
    a.atividade = null;
    a.resumo = a.resumo || corta(mensagem, 220);
    if (falhou) a.erro = corta(mensagem, 160);
    if (a.duracaoMs == null && Date.parse(a.inicio)) a.duracaoMs = Math.max(0, agora - Date.parse(a.inicio));
    if (!a.descricao) {
      const meta = lerMeta(dados, id, 1);
      if (meta) a.descricao = corta(meta.description, 120);
    }
  });
  registrar(`SubagentStop ${idCurto(id)} ${dados.agent_type} (${feito ? (falhou ? 'falhou' : 'pronto') : 'sem arquivo'})`);
}

// PreToolUse dentro de um subagente: conta a ferramenta, mostra a atividade e guarda o relatório do SubagentHandback.
// Devolve o subagente (para o card da sessão mostrar "descrição: atividade") ou null
function ferramentaDoAgente(dados, sessao) {
  const id = idAgente(dados.agent_id);
  if (!id) return null;
  const ferramenta = dados.tool_name;
  const entrada = dados.tool_input || {};
  return atualizarAgente(sessao, id, (a) => {
    if (a.estado !== 'rodando') return false;
    if (ferramenta === 'SubagentHandback') { a.resumo = corta(entrada.message, 220); return; }
    a.ferramentas = (a.ferramentas || 0) + 1;
    // PreToolUse roda em segundo plano: se chegou atrasado e o arquivo já é mais novo, só conta
    if (!(a.atualizado && Date.parse(a.atualizado) > INICIO)) {
      const at = atividade(ferramenta, entrada);
      a.atividade = { tipo: at.tipo, texto: at.texto };
    }
  });
}

// PostToolUse da ferramenta Agent/Task: resposta traz o agentId, o modelo e (em primeiro plano) o balanço final
function agenteTerminou(dados, sessao) {
  let r = dados.tool_response;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = null; } }
  if (!r || typeof r !== 'object' || Array.isArray(r)) return;
  const id = idAgente(r.agentId);
  if (!id) return;
  const e = dados.tool_input || {};
  const toolUseId = seguro(dados.tool_use_id);
  const pend = lerPend(sessao, toolUseId);
  const tipo = (pend && pend.tipo) || e.subagent_type || 'general-purpose';
  const feito = atualizarAgente(sessao, id, (a, existia) => {
    if (!a.toolUseId && toolUseId) a.toolUseId = toolUseId;
    if (!a.descricao) a.descricao = corta((pend && pend.descricao) || r.description || e.description, 120);
    if (!a.prompt) a.prompt = corta((pend && pend.prompt) || r.prompt || e.prompt, 300);
    if (r.resolvedModel) a.modelo = r.resolvedModel;
    if (r.status === 'async_launched') a.segundoPlano = true;
    else if (e.run_in_background) a.segundoPlano = true;
    if (r.status === 'completed') {
      const duracao = Number(r.totalDurationMs);
      if (!existia && duracao > 0) a.inicio = new Date(Date.now() - duracao).toISOString();
      if (a.estado === 'rodando') {
        a.estado = 'pronto';
        a.fim = a.fim || new Date().toISOString();
        a.atividade = null;
      }
      if (Number.isFinite(Number(r.totalToolUseCount))) a.ferramentas = Number(r.totalToolUseCount);
      if (duracao >= 0) a.duracaoMs = duracao;
      if (!a.resumo) a.resumo = corta(textoDe(r.content), 220);
    }
  }, tipo);
  if (feito) registrar(`Agent terminou ${idCurto(id)} ${tipo} (${r.status || '?'})`);
}

// PostToolUseFailure da ferramenta Agent/Task: o subagente falhou (ou foi abortado)
function agenteFalhou(dados, sessao) {
  const toolUseId = seguro(dados.tool_use_id);
  if (!toolUseId) return;
  const pend = lerPend(sessao, toolUseId);
  const achado = listarAgentes(sessao).find((a) => a.toolUseId === toolUseId);
  if (!achado && !pend) return;
  const id = achado ? achado.id : toolUseId;   // falhou antes de começar: o id do lançamento serve
  const interrompido = Boolean(dados.is_interrupt);
  const feito = atualizarAgente(sessao, id, (a, existia) => {
    if (existia && a.estado !== 'rodando') return false;
    if (!existia) aplicarPend(a, pend);
    a.estado = interrompido ? 'interrompido' : 'falhou';
    a.fim = new Date().toISOString();
    a.atividade = null;
    a.erro = corta(String(dados.error || '').split(/\r?\n/)[0], 160) || null;
    if (Number.isFinite(Number(dados.duration_ms))) a.duracaoMs = Number(dados.duration_ms);
  }, pend ? pend.tipo : 'general-purpose');
  if (feito) registrar(`Agent falhou ${idCurto(id)} (${interrompido ? 'interrompido' : 'falhou'})`);
}

// Stop da sessão: subagente em primeiro plano que ainda consta como rodando foi interrompido (os em segundo plano seguem)
function fecharAgentesDaSessao(sessao) {
  for (const a of listarAgentes(sessao)) {
    if (a.estado !== 'rodando' || a.segundoPlano) continue;
    atualizarAgente(sessao, a.id, (x) => {
      if (x.estado !== 'rodando' || x.segundoPlano) return false;
      x.estado = 'interrompido';
      x.fim = new Date().toISOString();
      x.atividade = null;
    });
  }
}

// Novo prompt: apaga subagentes terminados há mais de 2 h e lançamentos soltos (.pend/.usado) com mais de 10 min
function limparAgentes(sessao) {
  const pasta = pastaAgentes(sessao);
  let nomes = [];
  try { nomes = fs.readdirSync(pasta); } catch { return; }
  for (const nome of nomes) {
    const arquivo = path.join(pasta, nome);
    try {
      if (nome.endsWith('.pend') || nome.endsWith('.usado') || nome.endsWith('.lock') || nome.endsWith('.tmp') || nome.endsWith('.passo')) {
        if (Date.now() - fs.statSync(arquivo).mtimeMs > 10 * 60 * 1000) fs.rmSync(arquivo, { recursive: true, force: true });
      } else if (nome.endsWith('.json') && nome !== 'sessao.json') {
        const a = lerJson(arquivo);
        if (a && a.estado !== 'rodando' && a.fim && Date.now() - Date.parse(a.fim) > 2 * 3600 * 1000) fs.rmSync(arquivo, { force: true });
      }
    } catch { /* arquivo sumiu no meio */ }
  }
}

// Quem pede a permissão, quando é um subagente (aparece no pedido do notch)
function agenteDoPedido(dados, sessao) {
  const id = idAgente(dados.agent_id);
  if (!id) return null;
  const a = lerJson(arquivoAgente(sessao, id));
  return { id, tipo: (a && a.tipo) || String(dados.agent_type || ''), descricao: (a && a.descricao) || '' };
}

// Eventos de subagente: tudo em try/catch próprio, nunca escreve no stdout.
// Devolve o subagente de uma ferramenta usada dentro dele (para o prefixo da atividade da sessão)
function tratarAgentes(evento, dados, sessao) {
  const ehAgente = dados.tool_name === 'Agent' || dados.tool_name === 'Task';
  try {
    switch (evento) {
      case 'SubagentStart': iniciarAgente(dados, sessao); break;
      case 'SubagentStop': pararAgente(dados, sessao); break;
      case 'PostToolUseFailure': if (ehAgente) agenteFalhou(dados, sessao); break;
      case 'PostToolUse': if (ehAgente) agenteTerminou(dados, sessao); break;
      case 'PreToolUse':
        if (dados.agent_id) return ferramentaDoAgente(dados, sessao);
        if (ehAgente) lancarAgente(dados, sessao);
        break;
      case 'Stop': fecharAgentesDaSessao(sessao); break;
      case 'UserPromptSubmit': limparAgentes(sessao); break;
      case 'SessionEnd': fs.rmSync(pastaAgentes(sessao), { recursive: true, force: true }); break;
      default: break;
    }
  } catch (erro) { registrar(`agentes (${evento}): ${erro && erro.message}`); }
  return null;
}

// De onde veio a sessão (palpite: CLAUDE_CODE_ENTRYPOINT não é documentado): painel | terminal-vscode | terminal | sdk | desktop | outro | desconhecido
function origemDaSessao() {
  const bruto = String(process.env.CLAUDE_CODE_ENTRYPOINT || '').replace(/[^\w-]/g, '').slice(0, 32);
  let origem = 'desconhecido';
  if (bruto === 'claude-vscode') origem = 'painel';
  else if (bruto === 'cli') origem = process.env.TERM_PROGRAM === 'vscode' ? 'terminal-vscode' : 'terminal';
  else if (bruto.startsWith('claude-desktop')) origem = 'desktop';
  else if (bruto.startsWith('sdk')) origem = 'sdk';
  else if (bruto) origem = 'outro';
  return { origem, entrada: bruto };
}

function processar(dados) {
  const evento = dados.hook_event_name || LEGADO[process.argv[2]] || process.argv[2] || 'Stop';
  const id = String(dados.session_id || 'sem-id').replace(/[^\w-]/g, '');
  const arquivo = path.join(PASTA, `${id}.json`);
  fs.mkdirSync(PASTA, { recursive: true });

  if (evento === 'SessionEnd') { fs.rmSync(arquivo, { force: true }); fs.rmSync(passo(id), { force: true }); tratarAgentes(evento, dados, id); return; }
  // Marcador de "andou": o do subagente (PostToolUse com agent_id) é só dele; o da sessão não muda por causa dele
  if (dados.agent_id && evento === 'PostToolUse') marcarPassoAgente(id, idAgente(dados.agent_id));
  else if (['PostToolUse', 'Stop', 'StopFailure', 'UserPromptSubmit'].includes(evento)) marcarPasso(id);

  // Subagentes: antes do retorno antecipado do PreToolUse atrasado; os 3 eventos novos não mexem no estado da sessão
  const agente = tratarAgentes(evento, dados, id);
  if (['SubagentStart', 'SubagentStop', 'PostToolUseFailure'].includes(evento)) return;

  const atual = lerJson(arquivo) || {};
  // PreToolUse roda em segundo plano: se chegou atrasado, não sobrescreve algo mais novo
  if (evento === 'PreToolUse' && atual.atualizado && Date.parse(atual.atualizado) > INICIO) return;

  const agora = new Date().toISOString();
  /** @type {RawSession} */
  const s = {
    estado: 'pronto', mensagem: '', resumo: '', prompt: '', ferramentas: 0, atividade: null,
    ...atual,
    id,
    projeto: dados.cwd ? path.basename(pastaDoProjeto(dados.cwd)) : atual.projeto || '',
    cwd: dados.cwd || atual.cwd || '',
    ...origemDaSessao(),
    atualizado: agora
  };
  // Título: relido quando o prompt chega ou a resposta acaba (o PreToolUse, que roda toda hora, só lê se ainda não tem)
  if (dados.transcript_path && (evento !== 'PreToolUse' || !atual.titulo)) s.titulo = tituloDaConversa(dados.transcript_path) || atual.titulo || '';

  switch (evento) {
    case 'SessionStart':
      if (dados.source === 'compact') return;   // compactação no meio do trabalho: não muda o estado
      if (typeof dados.model === 'string' && dados.model) s.modelo = dados.model;
      Object.assign(s, { estado: 'pronto', mensagem: '', resumo: '', prompt: '', ferramentas: 0, atividade: null });
      break;
    case 'UserPromptSubmit':
      // Aviso automático: a sessão volta a trabalhar, e o card segue com a última mensagem da pessoa
      if (!AVISO_AUTOMATICO.test(String(dados.prompt ?? ''))) s.prompt = corta(String(dados.prompt ?? '').replace(TAGS, ' '), 160);
      Object.assign(s, { estado: 'trabalhando', inicio: agora, fim: null, ferramentas: 0, mensagem: '', resumo: '', erro: null, atividade: { tipo: 'pensar', texto: 'Pensando…' } });
      break;
    case 'PreToolUse': {
      const feito = atividade(dados.tool_name, dados.tool_input || {});
      // Ferramenta usada dentro de um subagente: o card da sessão mostra "descrição: o que ele faz"
      if (agente) feito.texto = `${agente.descricao || agente.tipo}: ${feito.texto}`;
      Object.assign(s, { estado: 'trabalhando', mensagem: '', ferramentas: (atual.ferramentas || 0) + 1, atividade: feito });
      break;
    }
    case 'PostToolUse':
      Object.assign(s, { estado: 'trabalhando', mensagem: '' });
      fs.rmSync(LIMITE, { force: true });   // a API respondeu: limite não está mais valendo
      break;
    case 'Notification': {
      // Só os avisos em que o Claude espera você; idle_prompt (parado há 60 s) e afins não mudam nada
      const tipo = dados.notification_type || '';
      const esperando = ['', 'permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog', 'agent_needs_input'];
      if (!esperando.includes(tipo)) return;
      Object.assign(s, { estado: 'esperando', mensagem: corta(dados.message, 160) });
      break;
    }
    case 'PermissionRequest':
      Object.assign(s, { estado: 'esperando', mensagem: `Quer permissão: ${descreverPedido(dados.tool_name, dados.tool_input || {}).titulo}` });
      break;
    case 'Stop': {
      fs.rmSync(LIMITE, { force: true });
      let item = null;
      try { item = proximoDaFila(dados, id, s, arquivo); } catch { item = null; }
      s.atualizado = new Date().toISOString();   // a pergunta pode ter levado até FILA_ESPERA_MS
      if (item) {
        // Bloqueia a parada primeiro (o prompt já saiu da fila); o estado da sessão vem depois
        process.stdout.write(JSON.stringify({ decision: 'block', reason: item.texto }));
        Object.assign(s, {
          estado: 'trabalhando', mensagem: '', resumo: '', fim: null, inicio: s.atualizado, ferramentas: 0, erro: null,
          prompt: corta(String(item.texto).replace(TAGS, ' '), 160), atividade: { tipo: 'pensar', texto: 'Pensando…' }
        });
        try { gravarJson(arquivo, s); } catch { /* estado é só para o notch */ }
        return;
      }
      Object.assign(s, {
        estado: 'pronto', mensagem: '', fim: s.atualizado, atividade: null,
        resumo: corta(dados.last_assistant_message || (dados.transcript_path ? ultimaResposta(dados.transcript_path) : ''), 220), erro: null
      });
      break;
    }
    case 'StopFailure': {
      // Turno acabou por erro da API (no lugar do Stop). rate_limit = acabou o limite de uso
      const erro = String(dados.error || 'unknown');
      const texto = [dados.error_details, dados.last_assistant_message].filter(Boolean).join(' ');
      const limite = erro === 'rate_limit';
      Object.assign(s, {
        estado: 'pronto', mensagem: '', fim: agora, atividade: null, erro,
        resumo: corta(limite ? `Limite de uso atingido. ${texto}` : `Erro da API (${erro}). ${texto}`, 220)
      });
      if (limite) {
        /** @type {RawLimit} */
        const aviso = { desde: agora, ...horarioDeVolta(texto), detalhe: corta(texto, 200) };
        gravarJson(LIMITE, aviso);
      }
      break;
    }
    default:
      return;
  }

  gravarJson(arquivo, s);
  if (evento === 'PermissionRequest') pedirPermissao(dados, arquivo, s);
}

let entrada = '';
process.stdin.on('data', (parte) => (entrada += parte));
process.stdin.on('end', () => {
  // Chat do notch (claude -p com NOTCH_CHAT=1): não é sessão do notch; descarta a entrada sem gravar nem escrever nada
  if (process.env.NOTCH_CHAT === '1') return;
  let dados = {};
  try { dados = JSON.parse(entrada || '{}'); } catch { /* entrada inválida */ }
  try { processar(dados); } catch { /* nunca atrapalha o Claude Code */ }
});
