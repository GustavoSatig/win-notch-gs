// @ts-check
// Conferência dos pedidos de permissão do Claude Code, para o hook (hook.js): "parece perigoso?" e "dá para permitir sempre nesta sessão?".
// Só funções puras, sem disco nem rede. O hook carrega este arquivo SÓ no PermissionRequest e dentro de try/catch:
// se ele faltar ou der erro, o pedido segue sem `perigo` e sem `sempre` (o notch mostra o cartão de sempre).
// É aviso, não proteção: o texto diz "parece". Falso alarme (echo "rm -rf") é aceitável; deixar passar um comando perigoso é o que se evita.
// Tudo linear: a análise corta em PERIGO_MAX_TEXTO caracteres e não usa expressão com retrocesso sobre texto de tamanho livre.

/** Analisa no máximo isto; acima disso o pedido vira "perigoso" (comando longo demais para conferir) */
const PERIGO_MAX_TEXTO = 100000;
/** Palavras maiores que isto são cortadas antes da análise (o que se procura é curto) */
const PALAVRA_MAX = 4096;
/** Quantas palavras depois do programa entram na conferência dele (limita o custo; as opções perigosas vêm perto do programa) */
const ARGS_MAX = 64;
const MOTIVO_LONGO = 'comando longo demais para conferir';

const M = {
  arquivos: 'apaga arquivos',
  git: 'pode perder trabalho do git',
  remoto: 'reescreve o repositório remoto',
  banco: 'apaga dados do banco',
  infra: 'derruba containers ou infra',
  sistema: 'mexe no sistema',
  publica: 'publica para fora',
  codigo: 'roda código que não dá para ler',
  sensivel: 'mexe em arquivo sensível',
};

// ---------- texto -> segmentos -> palavras ----------

/** Caracteres tirados das pontas da palavra: aspas, crases, parênteses, chaves, colchetes, < > $ @ , */
const SOLTAS = new Set([34, 39, 96, 40, 41, 123, 125, 91, 93, 60, 62, 36, 64, 44]);

/** Tira aspas, crases, parênteses e chaves das pontas da palavra (laço simples: sem expressão, sem retrocesso) */
function aparar(palavra) {
  let i = 0;
  let f = palavra.length;
  while (i < f && SOLTAS.has(palavra.charCodeAt(i))) i++;
  while (f > i && SOLTAS.has(palavra.charCodeAt(f - 1))) f--;
  return i === 0 && f === palavra.length ? palavra : palavra.slice(i, f);
}

/** Nome do programa: sem pasta nem .exe, minúsculo (`C:\Windows\System32\shutdown.EXE` -> `shutdown`) */
function nomeDoPrograma(palavra) {
  const baixa = palavra.toLowerCase();
  const corte = Math.max(baixa.lastIndexOf('/'), baixa.lastIndexOf('\\'));
  const nome = corte >= 0 ? baixa.slice(corte + 1) : baixa;
  return nome.endsWith('.exe') ? nome.slice(0, -4) : nome;
}

/** Mesmo que nomeDoPrograma para palavra que já está em minúsculas; o caso comum (sem pasta nem .exe) não aloca nada */
function nomeDeBaixa(baixa) {
  if (baixa.indexOf('/') < 0 && baixa.indexOf('\\') < 0 && !baixa.endsWith('.exe')) return baixa;
  return nomeDoPrograma(baixa);
}

/** A quebra de linha em `i` continua o comando? (crase ou barra invertida logo antes; aceita o \r do CRLF) */
function continua(texto, i) {
  let k = i - 1;
  if (texto.charCodeAt(i) === 10 && k >= 0 && texto.charCodeAt(k) === 13) k--;
  const antes = k >= 0 ? texto.charCodeAt(k) : 0;
  return antes === 96 || antes === 92;
}

/**
 * Percorre o comando segmento a segmento (separadores: ; & | && || e quebra de linha), numa passada só e sem expressão regular.
 * Para cada segmento chama `aoSegmento(palavras, pipe)`: `palavras` = { cru, baixa }[] (a lista e os objetos são REUSADOS no segmento seguinte: não guardar),
 * `pipe` = o segmento vem logo depois de um `|` sozinho (para pegar `curl ... | sh`). Para no primeiro valor verdadeiro do callback e o devolve.
 * Reusar a lista evita milhares de objetos em comando enorme (o coletor de lixo custava mais que a conferência).
 * @template T
 * @param {string} texto
 * @param {(palavras: { cru: string, baixa: string, abre: boolean }[], pipe: boolean) => T | null | undefined | false | ''} aoSegmento
 * @returns {T | null}
 */
function percorrer(texto, aoSegmento) {
  /** @type {{ cru: string, baixa: string, abre: boolean }[]} */
  const palavras = [];
  /** @type {{ cru: string, baixa: string, abre: boolean }[]} */
  const reserva = [];
  let pipe = false;
  let ini = -1;
  let abre = false;   // a próxima palavra vem logo depois de `{`, `(` ou crase: ali começa outro programa (bloco do PowerShell, $(...), função)
  const n = texto.length;
  const fecharPalavra = (fim) => {
    if (ini < 0) return;
    const cru = aparar(texto.slice(ini, Math.min(fim, ini + PALAVRA_MAX)));
    ini = -1;
    if (!cru) return;
    let p = reserva[palavras.length];
    if (!p) { p = { cru: '', baixa: '', abre: false }; reserva.push(p); }
    p.cru = cru;
    p.baixa = cru.toLowerCase();
    p.abre = abre;
    abre = false;
    palavras.push(p);
  };
  for (let i = 0; i < n; i++) {
    const c = texto.charCodeAt(i);
    if ((c === 10 || c === 13) && continua(texto, i)) {   // linha continuada: ` (PowerShell) ou \ (bash) no fim
      fecharPalavra(i);
    } else if (c === 59 || c === 38 || c === 124 || c === 10 || c === 13) {   // ; & | \n \r
      fecharPalavra(i);
      if (palavras.length) {
        const achado = aoSegmento(palavras, pipe);
        if (achado) return achado;
        palavras.length = 0;
      }
      abre = false;
      pipe = c === 124 && texto.charCodeAt(i + 1) !== 124;
      if ((c === 124 || c === 38) && texto.charCodeAt(i + 1) === c) i++;   // || e &&
    } else if (c === 123 || c === 40 || c === 96) {   // { ( e crase
      fecharPalavra(i);
      abre = true;
    } else if (c <= 32 || c === 160 || c === 125 || c === 41) {   // espaço, } e )
      fecharPalavra(i);
    } else if (ini < 0) {
      ini = i;
    }
  }
  fecharPalavra(n);
  return palavras.length ? aoSegmento(palavras, pipe) || null : null;
}

/** Palavras que só passam o comando adiante: o programa de verdade vem depois delas */
const LANCADORES = new Set(['npx', 'pnpx', 'bunx', 'sudo', 'doas', 'env', 'time', 'nohup', 'nice', 'ionice', 'command', 'builtin', 'exec', 'eval', 'xargs', 'call', 'start', 'start-process', 'saps', 'then', 'do', 'else', 'if', 'while', 'until', '!', 'timeout', 'stdbuf', 'setsid']);
/** Opção que passa o comando adiante (`bash -c "..."`, `cmd /c ...`, `powershell -Command ...`, `find -exec ...`) */
const OPCAO_LANCA = new Set(['-c', '-lc', '-ic', '/c', '/k', '-command', '-exec', '-execdir', '-ok']);

/** `VAR=valor` antes do programa (o regex só roda quando há um = nas primeiras posições) */
function atribuicao(palavra) {
  const igual = palavra.indexOf('=');
  return igual > 0 && igual < 64 && /^\w+$/.test(palavra.slice(0, igual));
}

/**
 * Onde um programa começa no segmento: a primeira palavra e a que vem depois de um lançador (sudo, xargs, bash -c...).
 * Devolve os índices; as opções (-x) e atribuições (VAR=1) entre o lançador e o programa são puladas.
 * @param {{ cru: string, baixa: string, abre: boolean }[]} palavras @param {number[]} achadas lista que recebe os índices (reusada pelo chamador)
 */
function cabecas(palavras, achadas) {
  achadas.length = 0;
  let espera = true;
  for (let i = 0; i < palavras.length; i++) {
    const { cru, baixa } = palavras[i];
    if (OPCAO_LANCA.has(baixa)) { espera = true; continue; }
    if (palavras[i].abre) espera = true;
    if (!espera) continue;
    if (cru.startsWith('-') || atribuicao(cru)) continue;
    achadas.push(i);
    if (!LANCADORES.has(nomeDeBaixa(baixa))) espera = false;
  }
  return achadas;
}

// ---------- regras ----------

/** `-rf`, `-fr`, `-R`, `--recursive`, `-Recurse`, `-Rec`: recursivo (no PowerShell a opção pode vir abreviada) */
function opcaoRecursiva(p) {
  const c = p.cru;
  if (c.startsWith('--')) return p.baixa === '--recursive';
  if (!c.startsWith('-')) return false;
  if (c.length <= 4) return /^-[a-z]*r[a-z]*$/i.test(c);   // -r, -rf, -fr, -Rfv: letras soltas do rm
  return 'recurse'.startsWith(p.baixa.slice(1));            // -Rec, -Recur, -Recurse
}

const APAGAM = new Set(['rm', 'ri', 'rd', 'rmdir', 'del', 'erase', 'remove-item']);
const REPOS_PERIGO = new Set(['push', 'reset', 'clean', 'checkout', 'restore', 'branch', 'stash', 'worktree', 'rebase']);

/** Acha o subcomando: as palavras que não são opção (`git -C x -c y=z reset` -> reset) */
function subcomandos(args, max = 3) {
  const lista = [];
  for (let i = 0; i < args.length && lista.length < max; i++) {
    const c = args[i].cru;
    if (c === '-C' || c === '-c' || c === '--git-dir' || c === '--work-tree' || c === '--namespace') { i++; continue; }
    if (c.startsWith('-')) continue;
    lista.push(args[i].baixa);
  }
  return lista;
}

const tem = (args, ...nomes) => args.some((p) => nomes.includes(p.baixa));
const temCru = (args, ...nomes) => args.some((p) => nomes.includes(p.cru));
/** Opção curta com a letra dentro (`-fd`, `-fdx`, `-f`), mas não opção longa */
const curtaComLetra = (args, letra) => args.some((p) => /^-[a-z]+$/i.test(p.cru) && p.cru.slice(1).includes(letra));

/**
 * Um programa e o que vem depois dele: devolve o motivo ou null.
 * @param {string} prog nome do programa já normalizado @param {{ cru: string, baixa: string, abre: boolean }[]} args palavras depois dele no segmento
 */
function conferirPrograma(prog, args) {
  // apaga arquivos
  if (APAGAM.has(prog) && (args.some(opcaoRecursiva) || (prog !== 'rm' && tem(args, '/s')))) return M.arquivos;
  if (prog === 'find' && tem(args, '-delete')) return M.arquivos;
  if (prog === 'robocopy' && tem(args, '/mir', '/purge')) return M.arquivos;
  if (prog === 'rimraf') return M.arquivos;

  // git
  if (prog === 'git') {
    const [sub, sub2] = subcomandos(args, 2);
    if (sub === 'reset' && tem(args, '--hard')) return M.git;
    if (sub === 'clean' && (curtaComLetra(args, 'f') || tem(args, '--force'))) return M.git;
    if (sub === 'checkout' && (tem(args, '.', '-f', '--force'))) return M.git;
    if (sub === 'restore' && !(tem(args, '--staged') || temCru(args, '-S'))) return M.git;
    if (sub === 'branch' && (temCru(args, '-D') || (tem(args, '--delete', '-d') && tem(args, '--force', '-f')))) return M.git;
    if (sub === 'stash' && (sub2 === 'drop' || sub2 === 'clear')) return M.git;
    if (sub === 'worktree' && sub2 === 'remove' && (tem(args, '--force', '-f') || curtaComLetra(args, 'f'))) return M.git;
    if (sub === 'filter-branch' || sub === 'filter-repo') return M.git;
    if (sub === 'push') {
      const forca = args.some((p) => {
        const c = p.cru;
        if (c.startsWith('--')) return /^--(force|force-with-lease|force-if-includes|mirror|delete|prune)(=.*)?$/i.test(c);
        if (c.startsWith('-')) return /^-[a-z]+$/.test(c) && (c.includes('f') || c.includes('d'));   // -f, -fu, -d (= --delete)
        return (c.startsWith('+') && c.length > 1) || (c.startsWith(':') && c.length > 1);
      });
      if (forca) return M.remoto;
    }
    return null;
  }

  // banco já é tratado no texto inteiro (veja bancoPerigoso)

  // containers e infra
  if (prog === 'docker' || prog === 'podman' || prog === 'docker-compose') {
    const [a, b] = subcomandos(args, 2);
    if (prog !== 'docker-compose') {
      if (a === 'system' && b === 'prune') return M.infra;
      if (a === 'volume' && (b === 'rm' || b === 'remove' || b === 'prune')) return M.infra;
      if (a === 'compose' && b === 'down' && (tem(args, '--volumes') || curtaComLetra(args, 'v'))) return M.infra;
    } else if (a === 'down' && (tem(args, '--volumes') || curtaComLetra(args, 'v'))) return M.infra;
    return null;
  }
  if (prog === 'kubectl' && subcomandos(args, 1)[0] === 'delete') return M.infra;
  if ((prog === 'terraform' || prog === 'tofu') && subcomandos(args, 1)[0] === 'destroy') return M.infra;

  // mexe no sistema
  if (prog === 'format' && args.some((p) => /^[a-z]:$/i.test(p.cru))) return M.sistema;
  if (['diskpart', 'clear-disk', 'format-volume', 'remove-partition', 'bcdedit', 'shutdown', 'stop-computer', 'restart-computer', 'reboot', 'poweroff', 'halt', 'sudo', 'doas'].includes(prog)) return M.sistema;
  if (prog.startsWith('mkfs')) return M.sistema;
  if (prog === 'dd' && args.some((p) => p.baixa.startsWith('of='))) return M.sistema;
  if (prog === 'reg' && tem(args, 'delete')) return M.sistema;
  if (prog === 'vssadmin' && tem(args, 'delete')) return M.sistema;

  // publica para fora
  if ((prog === 'npm' || prog === 'pnpm' || prog === 'yarn' || prog === 'cargo' || prog === 'twine') && subcomandos(args, 1)[0] === 'publish') return M.publica;
  if (prog === 'gh') {
    const [a, b] = subcomandos(args, 2);
    if ((a === 'release' || a === 'repo') && b === 'delete') return M.publica;
  }

  // código que não dá para ler
  if ((prog === 'powershell' || prog === 'pwsh') && args.some((p) => /^-e(nc(odedcommand)?|c)$/i.test(p.cru))) return M.codigo;
  if ((prog === 'iex' || prog === 'invoke-expression') && args.some((p) => BAIXAM.has(nomeDeBaixa(p.baixa)))) return M.codigo;
  return null;
}

/** Programas que baixam texto da rede: despejados num shell ou no iex, o código não dá para ler antes */
const BAIXAM = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod']);
/** Quem recebe o que veio da rede pelo pipe */
const EXECUTAM = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'iex', 'invoke-expression', 'python', 'python3', 'node', 'perl', 'ruby', 'pwsh', 'powershell']);

/** Programas que conferirPrograma sabe olhar (mais mkfs*): os outros nem entram na conferência */
const PROGRAMAS = new Set([...APAGAM, 'find', 'robocopy', 'rimraf', 'git', 'docker', 'podman', 'docker-compose', 'kubectl', 'terraform', 'tofu', 'format', 'diskpart', 'clear-disk', 'format-volume', 'remove-partition', 'bcdedit', 'shutdown', 'stop-computer', 'restart-computer', 'reboot', 'poweroff', 'halt', 'sudo', 'doas', 'dd', 'reg', 'vssadmin', 'npm', 'pnpm', 'yarn', 'cargo', 'twine', 'gh', 'powershell', 'pwsh', 'iex', 'invoke-expression']);

/** Nomes que, se nem aparecem no texto, dispensam a análise por segmento (inclui os que baixam da rede e o mkfs*) */
const PISTAS = [...PROGRAMAS, 'curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod', 'mkfs'];

/** SQL no texto inteiro: DROP, TRUNCATE e DELETE FROM sem WHERE (por instrução, separadas por `;`) */
function bancoPerigoso(texto) {
  if (/\bdrop\s+(?:table|database|schema|view|index|user|role|trigger|procedure|function|sequence|tablespace|column|materialized)\b/i.test(texto)) return true;
  if (/\btruncate\s+table\b/i.test(texto)) return true;
  if (!/delete\s+from|truncate/i.test(texto)) return false;   // só então vale separar as instruções
  for (const instrucao of texto.split(';')) {
    if (/\btruncate\s+[\w."`[\]]+\s*$/i.test(instrucao.length > 400 ? instrucao.slice(0, 400) : instrucao)) return true;
    if (/\bdelete\s+from\b/i.test(instrucao) && !/\bwhere\b/i.test(instrucao)) return true;
  }
  return false;
}

/** Caminhos que o Edit/Write não deve tocar sem você ver: com / no lugar de \, minúsculo */
function caminhoSensivel(caminho) {
  const c = String(caminho || '').replace(/\\/g, '/').toLowerCase();
  if (!c) return false;
  if (/(^|\/)\.claude\/settings[^/]*\.json$/.test(c)) return true;
  if (/(^|\/)\.git\//.test(c) || /(^|\/)\.ssh\//.test(c)) return true;
  const base = c.slice(c.lastIndexOf('/') + 1);
  if (base.startsWith('.env')) return true;
  if (/\/(start menu|menu iniciar)\/programs?\/(startup|inicializar)\//.test(c) || /\/menu iniciar\/programas\/inicializar\//.test(c)) return true;
  if (/\/windows\/(system32|syswow64)\//.test(c)) return true;
  return false;
}

const FERRAMENTAS_DE_ARQUIVO = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const FERRAMENTAS_DE_COMANDO = new Set(['Bash', 'PowerShell']);

/** Caminho do arquivo que a ferramenta mexe */
const caminhoDe = (entrada) => String((entrada && (entrada.file_path || entrada.notebook_path)) || '');

/** Texto do comando (só Bash e PowerShell) */
const comandoDe = (entrada) => (entrada && typeof entrada.command === 'string' ? entrada.command : '');

/**
 * O pedido parece perigoso? Devolve { motivo } ou null (conferido e normal). Vale o texto inteiro do comando, sem diferenciar maiúsculas;
 * MCP nunca fica vermelho pelo nome. Texto acima de PERIGO_MAX_TEXTO: analisa o começo e, se nada for achado, marca como longo demais.
 * @param {string} ferramenta @param {any} entrada tool_input
 * @returns {{ motivo: string } | null}
 */
function perigo(ferramenta, entrada) {
  if (FERRAMENTAS_DE_ARQUIVO.has(ferramenta)) return caminhoSensivel(caminhoDe(entrada)) ? { motivo: M.sensivel } : null;
  if (!FERRAMENTAS_DE_COMANDO.has(ferramenta)) return null;
  const completo = comandoDe(entrada);
  const longo = completo.length > PERIGO_MAX_TEXTO;
  const texto = longo ? completo.slice(0, PERIGO_MAX_TEXTO) : completo;

  /** @type {number[]} */
  const heads = [];
  let veioDaRede = false;   // o segmento de antes do pipe baixou algo da rede
  let sobSudo = '';
  // Pré-filtro: texto que não tem nem o nome de um programa vigiado dispensa a análise por segmento (comando enorme e sem nada de interessante é o caso lento)
  const baixo = texto.toLowerCase();
  const achado = PISTAS.some((pista) => baixo.includes(pista)) ? percorrer(texto, (palavras, pipe) => {
    cabecas(palavras, heads);
    // `curl ... | sh`: o que sai de um download entra num shell
    if (pipe && veioDaRede && heads.some((i) => EXECUTAM.has(nomeDeBaixa(palavras[i].baixa)))) return M.codigo;
    veioDaRede = palavras.some((p) => BAIXAM.has(nomeDeBaixa(p.baixa)));
    for (const i of heads) {
      const prog = nomeDeBaixa(palavras[i].baixa);
      if (!PROGRAMAS.has(prog) && !prog.startsWith('mkfs')) continue;   // nenhuma regra olha este programa
      const motivo = conferirPrograma(prog, palavras.slice(i + 1, i + 1 + ARGS_MAX));
      if (!motivo) continue;
      if (prog === 'sudo' || prog === 'doas') { sobSudo = sobSudo || motivo; continue; }   // o que vem depois do sudo diz mais (sudo rm -rf = apaga arquivos)
      return motivo;
    }
    return null;
  }) : null;
  if (achado) return { motivo: achado };
  if (sobSudo) return { motivo: sobSudo };
  if (/\]::delete\s*\(/i.test(texto)) return { motivo: M.arquivos };   // [IO.Directory]::Delete(...) e parecidos
  if (bancoPerigoso(texto)) return { motivo: M.banco };
  return longo ? { motivo: MOTIVO_LONGO } : null;
}

// ---------- "sempre permitir nesta sessão" ----------

const REGRAS_MAX = 4;
const CONTEUDO_MAX = 300;
const NOME_RE = /^[\w-]{1,128}$/;
/** Ferramentas que nunca recebem regra sem conteúdo (a regra liberaria tudo o que elas fazem) */
const SEM_CONTEUDO_SO_MCP = /^(mcp__|WebSearch$)/;
const INTERPRETES = new Set(['node', 'python', 'python3', 'npx', 'bash', 'sh', 'cmd', 'pwsh', 'powershell', 'rm', 'del', 'remove-item', 'curl', 'ssh', 'docker', 'kubectl', 'terraform', 'gh']);
const MCP_PERIGOSO = /delete|remove|discard|destroy|send/i;

/** Texto da regra como o Claude Code escreve: `Bash(npm test)`, `mcp__x__y` */
function textoDaRegra(regra) {
  return regra.ruleContent === undefined ? regra.toolName : `${regra.toolName}(${regra.ruleContent})`;
}

/**
 * A regra com `*` é larga demais? (Bash e PowerShell: pelo menos duas palavras antes do `*`, e nada de interpretador ou comando que apaga/publica)
 * @param {string} conteudo
 */
function larga(conteudo) {
  const estrela = conteudo.indexOf('*');
  if (estrela < 0) return false;
  if (estrela !== conteudo.length - 1) return true;          // `*` só no fim
  const prefixo = conteudo.slice(0, estrela).replace(/:\s*$/, '').trim();
  const palavras = prefixo.split(/\s+/).filter(Boolean);
  if (palavras.length < 2) return true;
  if (INTERPRETES.has(nomeDoPrograma(palavras[0]))) return true;
  if (nomeDoPrograma(palavras[0]) === 'git' && palavras.some((p) => REPOS_PERIGO.has(p.toLowerCase()))) return true;
  return false;
}

/**
 * As regras que o botão "Sempre" pode gravar, a partir das `permission_suggestions` do Claude Code. Só `addRules` com `behavior: 'allow'` entra;
 * qualquer outra sugestão (setMode, addDirectories...) é ignorada, nunca repassada. Uma regra recusada derruba todas (sem botão).
 * O destino não é lido: o hook sempre grava em `session`. Devolve objetos novos { toolName, ruleContent? } ou null (sem botão).
 * @param {unknown} sugestoes @param {string} ferramenta @param {any} entrada @param {{ motivo: string } | null | undefined} perigoDoPedido
 * @returns {{ toolName: string, ruleContent?: string }[] | null}
 */
function regrasSempre(sugestoes, ferramenta, entrada, perigoDoPedido) {
  if (perigoDoPedido) return null;
  if (typeof ferramenta !== 'string' || !NOME_RE.test(ferramenta)) return null;
  if (ferramenta === 'ExitPlanMode' || ferramenta === 'AskUserQuestion') return null;
  if (FERRAMENTAS_DE_ARQUIVO.has(ferramenta) && caminhoSensivel(caminhoDe(entrada))) return null;
  if (ferramenta.startsWith('mcp__') && MCP_PERIGOSO.test(ferramenta)) return null;
  if (!Array.isArray(sugestoes)) return null;

  /** @type {{ toolName: string, ruleContent?: string }[]} */
  const regras = [];
  for (const sugestao of sugestoes) {
    if (!sugestao || typeof sugestao !== 'object' || sugestao.type !== 'addRules' || sugestao.behavior !== 'allow' || !Array.isArray(sugestao.rules)) continue;
    for (const r of sugestao.rules) {
      if (!r || typeof r !== 'object' || r.toolName !== ferramenta) return null;
      const conteudo = r.ruleContent;
      if (conteudo === undefined || conteudo === null) {
        if (!SEM_CONTEUDO_SO_MCP.test(ferramenta)) return null;
        regras.push({ toolName: ferramenta });
      } else {
        if (typeof conteudo !== 'string' || !conteudo.trim() || conteudo.length > CONTEUDO_MAX || /[\u0000-\u001f\u007f-\u009f]/.test(conteudo)) return null;
        if (FERRAMENTAS_DE_COMANDO.has(ferramenta) ? larga(conteudo) : !/[\p{L}\p{N}]/u.test(conteudo)) return null;
        regras.push({ toolName: ferramenta, ruleContent: conteudo });
      }
      if (regras.length > REGRAS_MAX) return null;
    }
  }
  return regras.length ? regras : null;
}

module.exports = { perigo, regrasSempre, textoDaRegra, caminhoSensivel, PERIGO_MAX_TEXTO, MOTIVO_LONGO };
