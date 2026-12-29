// Texto curto do aviso de um pedido do Claude: título e linha prontos (sem caracteres de controle nem quebra de linha) para o service worker
// mostrar no aviso e para o app dar o destino do toque. Os títulos em português são os mesmos de `requestHeading` (ui/src/phone/phone-logic.ts):
// um teste compara as duas tabelas. Só passa por aqui depois do Host, do dono e do Bearer (GET /api/notice); nunca vai a log nem a push.
// Entrada: o pedido como o celular o vê (claude.js toPublic): { kind, tool, title, target, questions, danger, cut }.

const TITLE_MAX = 60;
const LINE_MAX = 140;
const COMMAND_MAX = 90;
const ONLY_PC = ' · Só no PC';
const MORE = ' e mais ';

/** Nome da ferramenta em português (igual ao TOOL_HEADING do app) */
const TOOL_HEADING = {
  Bash: 'Rodar comando',
  PowerShell: 'Rodar comando',
  Edit: 'Editar arquivo',
  MultiEdit: 'Editar arquivo',
  Write: 'Editar arquivo',
  NotebookEdit: 'Editar arquivo',
  Read: 'Ler arquivo',
  Grep: 'Procurar nos arquivos',
  Glob: 'Procurar nos arquivos',
  WebFetch: 'Abrir página',
  WebSearch: 'Pesquisar na web',
  Agent: 'Abrir um agente',
  Task: 'Abrir um agente',
  TodoWrite: 'Atualizar a lista de tarefas',
  AskUserQuestion: 'Pergunta do Claude',
};
/** Ferramentas cujo alvo é um arquivo: a linha leva só o nome dele */
const FILE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Read']);
const COMMAND_TOOLS = new Set(['Bash', 'PowerShell']);
const GENERIC_TITLE = /^Usando /;
/** Título que o hook põe em Bash quando a chamada não traz descrição */
const BASH_DEFAULT_TITLE = 'Rodando comando';
const UUID_SERVER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Uma linha só: controle e quebra viram espaço, espaços repetidos viram um, corta em `max` com reticências */
function oneLine(value, max) {
  const clean = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

const prettyName = (name) => name.replace(/[_-]+/g, ' ').trim();

/** `mcp__<servidor>__<ação>` -> { server, action }; outro nome = null */
function mcpParts(tool) {
  const match = /^mcp__(.+?)__(.+)$/.exec(tool);
  return match ? { server: match[1], action: match[2] } : null;
}

/** Título do pedido e, quando ajuda, um detalhe: o mesmo que `requestHeading` do app */
function heading(view) {
  if (view.kind === 'queue') return { heading: 'Rodar o próximo da fila agora?', detail: '' };
  if (view.kind === 'question') return { heading: 'Pergunta do Claude', detail: '' };
  if (view.kind === 'plan') return { heading: 'Plano pronto. Leia e responda no PC', detail: '' };
  const tool = typeof view.tool === 'string' ? view.tool : '';
  const title = typeof view.title === 'string' ? view.title : '';
  const named = Object.prototype.hasOwnProperty.call(TOOL_HEADING, tool) ? TOOL_HEADING[tool] : '';
  if (named) return { heading: named, detail: COMMAND_TOOLS.has(tool) && title && title !== BASH_DEFAULT_TITLE ? title : '' };
  const mcp = mcpParts(tool);
  if (mcp) {
    const action = prettyName(mcp.action);
    return { heading: UUID_SERVER.test(mcp.server) ? `Conector: ${action}` : `${prettyName(mcp.server)}: ${action}`, detail: '' };
  }
  const own = title && !GENERIC_TITLE.test(title) ? title : '';
  return { heading: own || tool || 'Pedido do Claude', detail: '' };
}

/** Nome do arquivo (último pedaço do caminho, com / ou \) */
function fileName(target) {
  const parts = String(target || '').split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/** Linha do pedido: o que ele quer fazer, em até LINE_MAX caracteres. Perigoso leva " · Só no PC" no fim */
function line(view) {
  const { detail } = heading(view);
  let base = '';
  if (view.kind === 'question') {
    const first = Array.isArray(view.questions) && view.questions[0] ? view.questions[0].question : '';
    base = oneLine(first, LINE_MAX);
  } else if (view.kind === 'queue') {
    base = oneLine(view.target, LINE_MAX);
  } else if (view.kind === 'permission') {
    const tool = typeof view.tool === 'string' ? view.tool : '';
    if (COMMAND_TOOLS.has(tool)) {
      const command = oneLine(view.target, COMMAND_MAX);
      const about = oneLine(detail, 70);
      base = about && command ? `${about}: ${command}` : about || command;
    } else if (FILE_TOOLS.has(tool)) {
      base = oneLine(fileName(view.target), LINE_MAX);
    } else {
      // alvo em JSON (conector, busca...) não diz nada numa linha: só vale texto corrido (um endereço, uma pergunta)
      const target = oneLine(view.target, 100);
      base = target && !/^[{[]/.test(target) ? target : '';
    }
  }
  if (view.kind === 'permission' && view.danger) return `${oneLine(base, LINE_MAX - ONLY_PC.length)}${ONLY_PC}`.trim();
  return oneLine(base, LINE_MAX);
}

/**
 * Título e linha do aviso de um pedido, `total` = quantos pedidos esperam ao todo (este incluso). Com mais de um: o título conta
 * ("3 pedidos esperando") e a linha é a deste pedido seguida de "e mais N".
 */
function noticeText(view, total = 1) {
  const own = line(view);
  if (total > 1) {
    const tail = `${MORE}${total - 1}`;
    return { title: oneLine(`${Math.min(total, 99)} pedidos esperando`, TITLE_MAX), line: `${oneLine(own, LINE_MAX - tail.length)}${tail}`.trim() };
  }
  return { title: oneLine(heading(view).heading, TITLE_MAX), line: own };
}

module.exports = { noticeText, heading, line, oneLine, fileName, TOOL_HEADING, TITLE_MAX, LINE_MAX };
