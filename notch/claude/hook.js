// Hook do Claude Code para o notch: grava o estado de cada sessão num .json
// e, no PermissionRequest, espera a resposta dada no Notch 2.0 (Permitir / Negar / Terminal)
// Uso (no ~/.claude/settings.json): node hook.js <Evento>   (o evento também vem no stdin: hook_event_name)
// Entrada: JSON do Claude Code pelo stdin (session_id, cwd, tool_name, tool_input, message, last_assistant_message...)
// Saída: %LOCALAPPDATA%\gustavo-notch\claude\<session_id>.json
//   estado: trabalhando | esperando | pronto   (SessionEnd apaga o arquivo); erro: tipo do erro da API (StopFailure)
// Limite de uso: StopFailure com error=rate_limit grava %LOCALAPPDATA%\gustavo-notch\claude-limite.json
//   { desde, volta (ISO ou null), voltaTexto, detalhe }; apagado quando a API volta a responder (PostToolUse / Stop)
//   projeto, mensagem, resumo, atualizado      (também lidos pelo notch v0.6)
//   titulo (título da conversa), prompt, inicio, fim, ferramentas, atividade { tipo, texto, arquivo, comando, diff { removido[], adicionado[] } }
// Permissão: grava claude\pedidos\<id>.json e espera claude\respostas\<id>.json ({ decisao: permitir | negar | terminal })
//   AskUserQuestion: o pedido leva perguntas[] { pergunta, cabecalho, multipla, opcoes[] { rotulo, descricao } }
//   e a resposta { decisao: responder, respostas: { <pergunta>: <rótulo> } } libera a ferramenta já respondida
//   só espera se o Notch 2.0 estiver aberto (notch2.vivo atualizado nos últimos 15 s) e fora do Modo Jogo;
//   sem resposta = pergunta no terminal
// Fila direcionada: no Stop, se o notch deixou claude\<sessao>.proximo, pergunta no notch se roda o próximo item;
//   Sim devolve { decision: block, reason: <prompt> } e o Claude continua com ele (veja proximoDaFila)
// Regra: nunca atrapalhar o Claude Code — qualquer erro é engolido
const fs = require('fs');
const path = require('path');
const os = require('os');

const INICIO = Date.now();
const BASE = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'gustavo-notch');
const PASTA = path.join(BASE, 'claude');
const PEDIDOS = path.join(PASTA, 'pedidos');
const RESPOSTAS = path.join(PASTA, 'respostas');
const VIVO = path.join(BASE, 'notch2.vivo');      // o Notch 2.0 atualiza a cada 5 s
const JOGO = path.join(BASE, 'modo-jogo.ativo');   // existe enquanto o Modo Jogo está ativo (avisos ficam no terminal)
const LIMITE = path.join(BASE, 'claude-limite.json'); // limite de uso da conta atingido (vale para todas as sessões)
const ESPERA_MAX_MS = 5 * 60 * 1000;               // tempo máximo esperando o clique no notch
const LEGADO = { trabalhando: 'UserPromptSubmit', esperando: 'Notification', pronto: 'Stop', fim: 'SessionEnd' }; // argumentos antigos

// Espera sem gastar CPU (o hook é um processo curto, pode bloquear)
function dormir(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function corta(texto, max) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

// Primeiras linhas de um trecho de código, sem a indentação em comum (para o diff do notch)
function linhas(texto, max, largura = 110) {
  const todas = String(texto ?? '').replace(/\t/g, '  ').split(/\r?\n/);
  const usadas = todas.filter((l) => l.trim()).slice(0, max);
  const recuo = Math.min(...usadas.map((l) => l.match(/^ */)[0].length), 99);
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

// Respostas vindas do notch: uma por pergunta, só com rótulos que existem (múltipla = rótulos separados por ", ")
function respostasValidas(respostas, perguntas) {
  if (!respostas || typeof respostas !== 'object') return false;
  return perguntas.every((p) => {
    const r = respostas[p.pergunta];
    if (typeof r !== 'string' || !r) return false;
    const rotulos = p.opcoes.map((o) => o.rotulo);
    return (p.multipla ? r.split(', ') : [r]).every((x) => rotulos.includes(x));
  });
}

function notchAberto() {
  try { return Date.now() - fs.statSync(VIVO).mtimeMs < 15000; } catch { return false; }
}

function emJogo() { return fs.existsSync(JOGO); }

// Marcador de que a sessão andou de verdade (ferramenta terminou, resposta acabou, prompt novo): claude<sessao>.passo
// O pedido de permissão usa para saber que foi respondido no terminal (o estado da sessão não serve:
// o PreToolUse roda em segundo plano e pode gravar "trabalhando" por cima depois do pedido)
const passo = (id) => path.join(PASTA, `${id}.passo`);
function marcarPasso(id) { try { fs.writeFileSync(passo(id), ''); } catch { /* sem marcador */ } }
function andouDesde(id, desde) { try { return fs.statSync(passo(id)).mtimeMs > desde; } catch { return false; } }

// Log curto dos pedidos de permissão (%LOCALAPPDATA%\gustavo-notch\hook.log), recomeça ao passar de 100 KB
const LOG = path.join(BASE, 'hook.log');
function registrar(texto) {
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 100_000) fs.rmSync(LOG, { force: true });
    fs.appendFileSync(LOG, `${new Date().toISOString()} [${process.pid}] ${texto}\n`);
  } catch { /* log nunca atrapalha */ }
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
  gravarJson(pedido, {
    id, sessao: sessao.id, projeto: sessao.projeto, conversa: sessao.titulo || '', ferramenta: dados.tool_name,
    ...descreverPedido(dados.tool_name, entrada), ...(perguntas ? { perguntas } : {}), criado: new Date().toISOString()
  });

  let decisao = '';
  let respostas = null;
  let motivo = 'tempo esgotado';
  const desde = Date.now();
  registrar(`  pedido ${id} criado${perguntas ? ` (${perguntas.length} pergunta(s))` : ''}`);
  try {
    const limite = Date.now() + ESPERA_MAX_MS;
    while (Date.now() < limite) {
      const r = lerJson(resposta);
      if (r) { decisao = r.decisao; respostas = r.respostas; motivo = `notch: ${decisao}`; break; }
      if (!notchAberto() || emJogo()) { motivo = 'notch fechou / modo jogo'; break; }
      // Respondido por fora (terminal): a sessão andou depois do pedido
      if (andouDesde(sessao.id, desde)) { motivo = 'respondido no terminal'; break; }
      dormir(250);
    }
  } finally {
    fs.rmSync(pedido, { force: true });
    fs.rmSync(resposta, { force: true });
    registrar(`  pedido ${id} fim: ${motivo}`);
  }

  // Pergunta respondida no notch: libera a ferramenta já com as respostas (pergunta -> opção escolhida)
  if (decisao === 'responder' && perguntas && respostasValidas(respostas, perguntas)) {
    gravarJson(arquivoSessao, { ...sessao, estado: 'trabalhando', mensagem: '', atualizado: new Date().toISOString() });
    const decision = { behavior: 'allow', updatedInput: { ...entrada, answers: respostas } };
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));
    return;
  }

  if (decisao === 'permitir' || decisao === 'negar') {
    gravarJson(arquivoSessao, { ...sessao, estado: 'trabalhando', mensagem: '', atualizado: new Date().toISOString() });
    const decision = decisao === 'permitir'
      ? { behavior: 'allow' }
      : { behavior: 'deny', message: 'O Gustavo negou pelo notch.' };
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));
  }
  // "terminal" ou sem resposta: sem saída -> o Claude Code pergunta normalmente
}

// Fila direcionada: o Notch 2.0 (dono da fila) grava claude\<sessao>.proximo ({ id, texto }) com o próximo prompt da sessão.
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
  gravarJson(pedido, {
    id: pedidoId, sessao: id, projeto: sessao.projeto, conversa: sessao.titulo || '', ferramenta: 'Fila', tipo: 'fila',
    titulo: 'Rodar o próximo da fila agora?', alvo: corta(item.texto, 600), criado: new Date().toISOString()
  });

  let sim = false;
  let motivo = 'tempo esgotado';
  try {
    const limite = Date.now() + FILA_ESPERA_MS;
    while (Date.now() < limite) {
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

function processar(dados) {
  const evento = dados.hook_event_name || LEGADO[process.argv[2]] || process.argv[2] || 'Stop';
  const id = String(dados.session_id || 'sem-id').replace(/[^\w-]/g, '');
  const arquivo = path.join(PASTA, `${id}.json`);
  fs.mkdirSync(PASTA, { recursive: true });

  if (evento === 'SessionEnd') { fs.rmSync(arquivo, { force: true }); fs.rmSync(passo(id), { force: true }); return; }
  if (['PostToolUse', 'Stop', 'StopFailure', 'UserPromptSubmit'].includes(evento)) marcarPasso(id);

  const atual = lerJson(arquivo) || {};
  // PreToolUse roda em segundo plano: se chegou atrasado, não sobrescreve algo mais novo
  if (evento === 'PreToolUse' && atual.atualizado && Date.parse(atual.atualizado) > INICIO) return;

  const agora = new Date().toISOString();
  const s = {
    estado: 'pronto', mensagem: '', resumo: '', prompt: '', ferramentas: 0, atividade: null,
    ...atual,
    id,
    projeto: dados.cwd ? path.basename(pastaDoProjeto(dados.cwd)) : atual.projeto || '',
    cwd: dados.cwd || atual.cwd || '',
    atualizado: agora
  };
  // Título: relido quando o prompt chega ou a resposta acaba (o PreToolUse, que roda toda hora, só lê se ainda não tem)
  if (dados.transcript_path && (evento !== 'PreToolUse' || !atual.titulo)) s.titulo = tituloDaConversa(dados.transcript_path) || atual.titulo || '';

  switch (evento) {
    case 'SessionStart':
      if (dados.source === 'compact') return;   // compactação no meio do trabalho: não muda o estado
      Object.assign(s, { estado: 'pronto', mensagem: '', resumo: '', prompt: '', ferramentas: 0, atividade: null });
      break;
    case 'UserPromptSubmit':
      Object.assign(s, { estado: 'trabalhando', prompt: corta(String(dados.prompt ?? '').replace(TAGS, ' '), 160), inicio: agora, fim: null, ferramentas: 0, mensagem: '', resumo: '', erro: null, atividade: { tipo: 'pensar', texto: 'Pensando…' } });
      break;
    case 'PreToolUse':
      Object.assign(s, { estado: 'trabalhando', mensagem: '', ferramentas: (atual.ferramentas || 0) + 1, atividade: atividade(dados.tool_name, dados.tool_input || {}) });
      break;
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
      if (limite) gravarJson(LIMITE, { desde: agora, ...horarioDeVolta(texto), detalhe: corta(texto, 200) });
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
  let dados = {};
  try { dados = JSON.parse(entrada || '{}'); } catch { /* entrada inválida */ }
  try { processar(dados); } catch { /* nunca atrapalha o Claude Code */ }
});
