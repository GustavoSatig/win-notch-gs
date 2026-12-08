// Formato dos arquivos que o notch troca com o resto do sistema (hook do Claude Code, status line, instaladores e host).
// Fonte única dos tipos: a interface lê estes tipos e o hook.js / statusline.js os usam por JSDoc (npm run check:hooks).
// Sem imports: este arquivo tem que ser lido por scripts Node sem passar pelo bundler.
// Os nomes dos campos são em português (formato gravado em disco, compatível com versões antigas); a interface traduz.
// Pasta de dados ("<dados>" abaixo): veja notch/claude/dados.js e notch2/CONTRATOS.md.

// ---------- <dados>/claude/<sessao>.json (hook.js grava; host e interface leem) ----------

/** De onde veio a sessão (palpite pela variável CLAUDE_CODE_ENTRYPOINT, que não é documentada); desktop = aba Code do app Claude Desktop */
export type RawSessionOrigin = 'painel' | 'terminal-vscode' | 'terminal' | 'sdk' | 'desktop' | 'outro' | 'desconhecido'

export interface RawActivity {
  tipo: string
  texto: string
  arquivo?: string
  comando?: string
  diff?: { removido: string[]; adicionado: string[] }
}

export interface RawSession {
  id: string
  estado: 'trabalhando' | 'esperando' | 'pronto'
  projeto: string
  cwd?: string
  /** título da conversa (o mesmo da lista do Claude Code) */
  titulo?: string
  /** modelo informado no SessionStart */
  modelo?: string
  mensagem?: string
  resumo?: string
  prompt?: string
  inicio?: string | null
  fim?: string | null
  atualizado: string
  ferramentas?: number
  atividade?: RawActivity | null
  /** tipo do erro da API quando o turno acabou por falha (StopFailure) */
  erro?: string | null
  origem?: RawSessionOrigin
  /** valor cru de CLAUDE_CODE_ENTRYPOINT (só [\w-], até 32 caracteres) */
  entrada?: string
}

// ---------- <dados>/claude/pedidos/<id>.json e respostas/<id>.json ----------

/** Pergunta do AskUserQuestion (só nos pedidos dessa ferramenta) */
export interface RawQuestion {
  pergunta: string
  cabecalho?: string
  multipla?: boolean
  opcoes: { rotulo: string; descricao?: string }[]
}

/** Pedido de permissão (hook.js grava e espera a resposta; apagado ao responder ou depois de 15 min) */
export interface RawRequest {
  id: string
  sessao: string
  projeto: string
  /** título da conversa */
  conversa?: string
  /** origem da sessão que pediu (o hook grava; o pedido lido da janela do Claude Desktop, id desk-<hash>, o host grava com desktop). Texto livre: valor novo não quebra a interface */
  origem?: string
  ferramenta: string
  titulo: string
  alvo: string
  /** tipo do pedido; 'fila' = a sessão terminou e o hook pergunta se roda o próximo item da fila */
  tipo: string
  diff?: { removido: string[]; adicionado: string[] }
  perguntas?: RawQuestion[]
  /** presente quando quem pede é um subagente */
  agente?: { id: string; tipo?: string; descricao?: string }
  criado: string
}

/** Resposta do notch a um pedido (o host grava; o hook apaga depois de ler) */
export interface RawAnswer {
  decisao: 'permitir' | 'negar' | 'terminal' | 'responder'
  /** só com decisao = 'responder': texto da pergunta -> rótulo escolhido (múltipla: rótulos separados por ", ") */
  respostas?: Record<string, string>
}

// ---------- <dados>/claude-limite.json (hook.js grava no StopFailure com rate_limit; apagado quando a API volta) ----------

export interface RawLimit {
  desde: string
  volta: string | null
  voltaTexto?: string
  detalhe?: string
}

// ---------- <dados>/claude/<sessao>.proximo | .perguntando | .enviado (fila direcionada) ----------

/** Item da fila oferecido ao fim de uma sessão: o host grava .proximo, o hook renomeia para .perguntando e depois .enviado */
export interface RawQueueNext {
  id: string
  texto: string
  sessao: string
}

// ---------- <dados>/uso/<fonte>.json (statusline.js e outras fontes gravam; host lê) ----------

export interface RawUsageWindow {
  id: string
  rotulo: string
  /** % usado (0 a 100; o gasto pode passar de 100) */
  uso: number
  /** quando a janela recomeça (ISO) */
  volta?: string | null
}

export interface RawUsageFile {
  versao: number
  /** igual ao nome do arquivo (^[a-z0-9-]{1,32}$) */
  fonte: string
  nome: string
  atualizado: string
  janelas: RawUsageWindow[]
  /** de onde o host leu: 'cache' = cache do Claude Code (~/.claude.json); 'desktop' = histórico do Claude Desktop; sem o campo = status line (statusline.js) */
  via?: 'cache' | 'desktop'
}

// ---------- <dados>/agentes/<sessao>/<agente>.json e sessao.json ----------

export type RawAgentState = 'rodando' | 'pronto' | 'falhou' | 'interrompido'

/** Um subagente (hook.js grava; apagado no SessionEnd ou depois de 6 h parado) */
export interface RawAgent {
  versao: number
  id: string
  sessao: string
  tipo: string
  descricao: string
  prompt: string
  toolUseId?: string | null
  modelo?: string | null
  esforco?: string | null
  segundoPlano: boolean
  estado: RawAgentState
  inicio?: string | null
  fim?: string | null
  ferramentas: number
  atividade?: { tipo: string; texto: string } | null
  resumo: string
  erro?: string | null
  duracaoMs?: number | null
  atualizado: string
}

/** Informações da sessão principal (statusline.js grava em agentes/<sessao>/sessao.json) */
export interface RawSessionInfo {
  versao: number
  sessao: string
  nome: string
  /** família do modelo ("Opus") */
  modelo: string
  modeloId: string
  esforco: string | null
  /** % do contexto usado; null quando não se sabe */
  contexto: number | null
  atualizado: string
}

/** Uma pasta de sessão em agentes/ como o host entrega à interface */
export interface RawAgentGroup {
  id: string
  info: RawSessionInfo | null
  agents: RawAgent[]
}

// ---------- arquivos só do host (a interface nunca os lê direto; ficam aqui para documentar) ----------

/** <dados>/fila.json: prompts anotados no notch */
export interface RawQueueEntry {
  id: string
  texto: string
  criado: string
  /** sessão de destino; vazio = qualquer sessão */
  sessao: string
}

/** <dados>/apps.json: apps fixados na aba Apps e no dock */
export interface RawPinnedApp {
  id: string
  name: string
}

/** <dados>/barra.json: estado da barra do Windows antes de o notch escondê-la (existe só enquanto ela está escondida) */
export interface RawTaskbarBackup {
  /** ABM_GETSTATE do Windows */
  estado: number
  desde: string
  pid: number
}

/** <dados>/instalacao.json: gravado por scripts/notch.ps1 ao instalar ou atualizar */
export interface RawInstallInfo {
  versao: string
  commit: string | null
  quando: string
  raiz: string
  node: string | null
  claude: { hooks: string; statusline: string }
}

/** notch2/ui/dist/.notch-build.json: o que gerou o dist atual (o instalador só recompila se algo mudou) */
export interface RawBuildInfo {
  srcHash: string
  lockHash: string
  commit: string | null
  quando: string
}

// ---------- <dados>/neko/*.json (a pessoa copia; host lê e a interface valida) ----------
// Um arquivo = um bicho ({ "format": 1, "id": ... }) ou um enfeite ({ "format": 1, "slot": ... }); formato em ui/src/lib/neko-skin.ts.
// Até 32 arquivos (em ordem de nome) de até 64 KB. Exemplo em notch2/exemplos/neko/.

/** Um arquivo da pasta neko/ como o host leu: data ainda não validado (parseSkin/parseAccessory) */
export interface RawNekoPackFile {
  /** nome do arquivo (sem a pasta) */
  file: string
  data: unknown
}

/** Arquivo recusado ou com aviso (host: grande demais, JSON quebrado; interface: formato inválido, id repetido) */
export interface RawNekoPackError {
  file: string
  message: string
}

/** Marcadores sem conteúdo (só a existência importa) */
export type MarkerFile =
  | 'notch2.vivo' // batimento do host a cada 5 s (conteúdo: data ISO); o hook só espera clique se estiver recente (< 15 s)
  | 'modo-jogo.ativo' // existe enquanto o Modo Jogo está ligado
  | 'reabrir.pedido' // outra instância pede para a aberta fechar
  | 'fechado.pedido' // o notch foi fechado de propósito (o vigia não reabre)
  | 'vigia.desligado' // o vigia foi desligado nos Ajustes
  | 'tecla-win-teste.ativo' // só em teste: ao ligar o gancho da tecla Win, o host aceita teclas simuladas (nunca existe no uso normal)
