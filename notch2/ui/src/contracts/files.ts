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
  /** tipo do pedido; 'fila' = a sessão terminou e o hook pergunta se roda o próximo item da fila; 'plano' = ExitPlanMode (veja `plano`) */
  tipo: string
  diff?: { removido: string[]; adicionado: string[] }
  perguntas?: RawQuestion[]
  /** presente quando quem pede é um subagente */
  agente?: { id: string; tipo?: string; descricao?: string }
  /** o hook aceita mensagem ao negar e texto livre nas perguntas (RawAnswer.mensagem e .livres). Sem a marca (hook antigo) a interface não oferece texto: o motivo se perderia calado */
  formato?: 2
  /** tipo 'plano' (ExitPlanMode): o plano em markdown. `aprovar` = aprovar pelo notch funciona (origem conferida e plano inteiro); falso = só ler e "Abrir para aprovar" */
  plano?: { texto: string; cortado: boolean; aprovar: boolean }
  /** `alvo` não mostra tudo (o comando passou de 220 caracteres, o JSON de 200): o notch avisa "Comando cortado · ver inteiro" e o atalho só nega */
  alvoCortado?: boolean
  /** o texto inteiro do que o Claude pede (até 4000 caracteres), só quando `alvoCortado`; vai só para o painel do PC, nunca para o celular */
  alvoInteiro?: string
  /** conferido pelo hook (pedidos.js) no comando inteiro: `{ motivo }` = parece perigoso (cartão vermelho, permitir só segurando); `null` = conferido e normal; ausente = não conferido (hook antigo) */
  perigo?: { motivo: string } | null
  /** regras em texto que o botão "Sempre" grava para a sessão (ex.: ['Bash(npm test)']). Ausente = sem botão. A regra de verdade fica na memória do hook: a resposta só diz `sempre: true` */
  sempre?: string[]
  criado: string
}

/** Resposta do notch a um pedido (o host grava; o hook apaga depois de ler) */
export interface RawAnswer {
  decisao: 'permitir' | 'negar' | 'terminal' | 'responder'
  /** só com decisao = 'responder': texto da pergunta -> rótulo escolhido (múltipla: rótulos separados por ", ") */
  respostas?: Record<string, string>
  /** só com decisao = 'responder': perguntas cuja resposta (em `respostas`) é texto livre de 1 a 2000 caracteres, em vez de rótulo. Só com `formato: 2` no pedido */
  livres?: string[]
  /** só com decisao = 'negar': motivo (até 2000 caracteres); em plano é o que mudar. Só com `formato: 2` no pedido */
  mensagem?: string
  /** só com decisao = 'permitir': liga o "Sempre" (o hook grava, só nesta sessão, as regras que ele mesmo guardou ao montar o pedido). Só `true` literal; regra escrita aqui é ignorada */
  sempre?: true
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
  /** igual ao nome do arquivo (^[a-z0-9-]{1,32}$); o Claude com conta conhecida é `claude-<conta>` */
  fonte: string
  nome: string
  atualizado: string
  janelas: RawUsageWindow[]
  /** de onde o host leu: 'cache' = cache do Claude Code (~/.claude.json); 'desktop' = histórico do Claude Desktop; sem o campo = status line (statusline.js) */
  via?: 'cache' | 'desktop'
  /** só no Claude: chave da conta = 12 primeiros hex do SHA-256 do organizationUuid em minúsculas (^[0-9a-f]{12}$). Nunca o UUID, e-mail ou nome */
  conta?: string
  /** só no Claude: nome do plano (planDisplayName, até 24 caracteres), usado como rótulo padrão da conta */
  plano?: string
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

/** <dados>/notas.json: notas rápidas (só neste PC; horas em ms Unix; a interface nunca lê direto) */
export interface RawNote {
  /** 16 hexadecimais minúsculos, gerado pela interface */
  id: string
  texto: string
  criado: number
  alterado: number
}
export interface RawNotesFile {
  v: 1
  notas: RawNote[]
}

/** <dados>/tarefas.json: tarefas e hábitos da lista de hoje (só neste PC; dias como texto local 'AAAA-MM-DD'; a interface nunca lê direto) */
export interface RawTask {
  /** 16 hexadecimais minúsculos, gerado pela interface */
  id: string
  texto: string
  dia: string
  /** 'HH:MM' ou '' */
  hora: string
  /** ms Unix do próximo aviso; 0 = nenhum */
  avisarEm: number
  /** dia em que foi feita, ou '' */
  feitaDia: string
}
export interface RawHabit {
  id: string
  texto: string
  /** máscara 1 a 127; bit 0 = domingo */
  dias: number
  ultimo: string
  seguidos: number
  antesUltimo: string
  antesSeguidos: number
}
export interface RawTasksFile {
  v: 1
  tarefas: RawTask[]
  /** ausente vale vazio */
  habitos?: RawHabit[]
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

/** <dados>/instalacao.json: gravado por scripts/notch.ps1 ao instalar ou atualizar (contrato: CONTRATOS.md §10.6) */
export interface RawInstallInfo {
  versao: string
  commit: string | null
  quando: string
  raiz: string
  node: string | null
  claude: { hooks: string; statusline: string }
  /** clone (pasta do git) ou pacote (instalado por scripts/instalar.ps1); ausente = arquivo antigo, clone */
  tipo?: 'clone' | 'pacote'
  /** tag da release (pacote) */
  tag?: string | null
  /** pasta da instalação (pacote; null no clone) */
  pasta?: string | null
  /** nome da pasta da versão ativa em versoes\ (pacote) */
  versaoPasta?: string | null
  /** nome da pasta da versão que estava ativa, guardada para voltar (pacote) */
  anterior?: string | null
  /** de onde vem o Node da integração com o Claude Code */
  nodeOrigem?: 'sistema' | 'portatil' | 'recusado' | 'sem' | null
  /** sha256 do notch-windows.zip instalado */
  pacoteSha256?: string | null
  /** escolhas da janela de instalação, lembradas nas atualizações pelo Sobre; null = nunca escolheu; ausente = arquivo antigo */
  opcoes?: {
    /** abrir junto com o Windows (atalho da pasta Inicializar) */
    iniciar: boolean | null
    /** mostrar o Claude Code no notch (hooks, status line e Node portátil) */
    claude: boolean | null
  }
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

// ---------- <dados>/chat/ (aba Chat; só o host lê e grava; a interface recebe em inglês pelo chatState) ----------
// chat/conversas/<uuid>.json: uma conversa (até 30; a mais velha sai). chat/estado.json: qual está aberta. chat/pasta/: pasta de trabalho do claude -p, vazia.

/** Tokens de uma resposta (usage da API) */
export interface RawChatTokens {
  entrada: number
  saida: number
  cacheLida: number
  cacheCriada: number
}

/** Uma mensagem: papel voce (pergunta) ou claude (resposta; com erro, texto vazio) */
export interface RawChatMessage {
  papel: 'voce' | 'claude'
  texto: string
  /** ISO */
  em: string
  /** busy | empty | tooLong | missing | login | limit | timeout | cancelled | failed | version; null = deu certo */
  erro: string | null
  tokens: RawChatTokens | null
  duracaoMs: number | null
  /** modelo que respondeu (do init do claude -p) */
  modelo: string | null
}

/** chat/conversas/<uuid>.json (até 200 mensagens e 1 MB: as mais velhas saem) */
export interface RawChatConversation {
  formato: 1
  id: string
  /** sessão do Claude Code (--session-id na 1ª pergunta, --resume nas seguintes) */
  sessao: string
  /** até 60 letras da 1ª pergunta */
  titulo: string
  criada: string
  atualizada: string
  modelo: 'haiku' | 'sonnet' | 'opus'
  /** hash (FNV-1a, 8 dígitos hex) do último contexto do dia que foi junto numa resposta que deu certo */
  contextoHash: string | null
  mensagens: RawChatMessage[]
}

/** chat/estado.json */
export interface RawChatCurrent {
  atual: string | null
}

// ---------- <dados>/trabalho/ (aba Trabalho; escritos pela pessoa, só nesta máquina; o host só lê e nunca grava aqui) ----------
// trabalho/config.json: o que acompanhar. trabalho/adaptador.ps1: o script que fala com o serviço do trabalho (nome fixo).
// O host roda: powershell -File adaptador.ps1 status <id> | marcar <id> <STATUS> (listar: reservado para a N2b) e lê um JSON no stdout.

/** trabalho/config.json. Outras chaves são do adaptador (o host ignora) */
export interface RawWorkConfig {
  /** pasta com os repositórios (só as subpastas diretas); null ou ausente = só os fixados */
  workspace?: string | null
  /** regex da branch (até 200 caracteres; inválida = o padrão). O id é a branch inteira. Padrão: ^(feat|fix|hot)\d+$ */
  padrao?: string
  /** ids acompanhados mesmo fora do workspace (até 12) */
  fixados?: string[]
  /** ids que nunca aparecem (até 12) */
  ocultos?: string[]
  /** liga os botões de status (padrão false) */
  podeMarcar?: boolean
  /** segundos: andamento 15-300 (padrão 30), parado 60-3600 (padrão 300) */
  intervalos?: { andamento?: number; parado?: number }
}

/** Um ticket na saída do adaptador */
export interface RawWorkItem {
  id: string
  /** até 120 caracteres (N2b) */
  titulo: string | null
  /** ^[A-Z_]{1,32}$ ou null (na N2a vem null) */
  status: string | null
  /** outro valor = nenhum */
  fase: 'andamento' | 'ok' | 'falha' | 'erro' | 'nenhum'
  /** até 120 caracteres */
  faseTexto: string
  /** outro valor = nenhum */
  container: 'no_ar' | 'fora' | 'fora_da_rede' | 'nenhum'
  /** a fase não muda mais */
  fim: boolean
  /** até 4; http(s) absoluto, até 2048, sem usuário; rotulo até 24 */
  links: { rotulo: string; url: string }[]
  /** só marcar:EM_HOMOLOGACAO e marcar:CONCLUIDO */
  acoes: string[]
}

/** Saída do adaptador (formato 1): um objeto JSON numa linha do stdout, em UTF-8, até 256 KB.
 *  O host aceita BOM e linhas de ruído antes (usa a última linha que começa com "{"); o código de saída é ignorado */
export interface RawWorkOutput {
  formato: 1
  atualizadoEm: string
  erro: { codigo: 'NAO_EXISTE' | 'SEM_LOGIN' | 'SEM_REDE' | 'CONFLITO' | 'TEMPO' | 'ERRO'; mensagem: string; ajuda: string | null } | null
  /** só em marcar */
  resultado: { id: string; statusAnterior: string | null; status: string } | null
  /** status: 1 item com o mesmo id */
  itens: RawWorkItem[]
}

// ---------- <dados>/octoprint.json (módulo Impressora 3D; escrito pela pessoa, só nesta máquina; o host só lê) ----------
/** octoprint.json. Fica só no host: a interface nunca recebe este arquivo (só hasKey na mensagem printer). Outras chaves são ignoradas; até 4 KB; aceita BOM */
export interface RawPrinterConfig {
  /** http/https absoluto, sem usuário, ? nem #, até 200. Recomendado: o IP do Tailscale (a chave não passa aberta pela rede do prédio) */
  url: string
  /** endereço alternativo (opcional, mesmas regras); o host tenta nele quando o principal não responde */
  urlReserva?: string
  /** chave de API (Application Key do OctoPrint): 16 a 128 letras, números, _ ou - */
  apiKey: string
  /** até 30 caracteres (padrão "Impressora 3D") */
  nome?: string
  /** avisar "aquecida e parada" depois de quantos minutos: 1 a 240 (padrão 15) */
  avisoMin?: number
}

// ---------- <dados>/celular/ (ponte do celular, parte 1; só nesta máquina) ----------
/** celular/pedidos/<id>.json: do host para a ponte (arquivo temporário + rename; até 4 KB; a ponte apaga depois de aplicar). O código de pareamento nunca vai aqui: só o SHA-256 dele */
export type RawPhoneRequest =
  | { action: 'pair-start'; codeHash: string; expiresAt: number }
  | { action: 'pair-cancel' }
  | { action: 'forget'; id: string }

/** celular/estado.json: da ponte para o host. Sem token, sem hash, sem código. Gravado quando muda e a cada 10 s */
export interface RawPhoneState {
  v: 1
  pid: number
  startedAt: string
  updatedAt: string
  error: null | 'porta'
  tailscale: 'ok' | 'missing' | 'stopped' | 'error'
  serve: 'ok' | 'missing'
  url: string | null
  pairing: { expiresAt: string } | null
  /** `battery` só existe no aparelho que já mandou uma leitura (memória da ponte; some quando ela reinicia). `at` é a hora da ponte, em ISO */
  /** `push` = o aviso do aparelho: 'on' (inscrito), 'lost' (o servidor de push encerrou a inscrição) ou 'off' (sem inscrição); ausente = ponte antiga ou lista de avisos ilegível agora */
  devices: { id: string; name: string; createdAt: string; seenAt: string; battery?: { level: number; charging: boolean; at: string }; push?: 'on' | 'lost' | 'off' }[]
}

/** celular/aparelhos.json: só a ponte lê e grava. hash = SHA-256 (hex) do token do aparelho; até 5 */
export interface RawPhoneDevices {
  v: 1
  devices: { id: string; name: string; hash: string; createdAt: string; seenAt: string }[]
}

/** celular/vapid.json: só a ponte. Chave VAPID do push em JWK (a privada, `d`, nunca sai daqui nem vai para log ou resposta) */
export interface RawPhoneVapid {
  v: 1
  jwk: { kty: 'EC'; crv: 'P-256'; x: string; y: string; d: string }
}

/** celular/push.json: só a ponte. Uma inscrição de push por aparelho (até 5). O endereço é segredo: nunca em estado.json, log ou resposta da API */
export interface RawPhonePush {
  v: 1
  subs: { deviceId: string; endpoint: string; p256dh: string; auth: string; createdAt: string }[]
}

/**
 * Pedido de permissão como o celular vê (GET /api/state, claude.requests; a ponte lê claude/pedidos e nunca devolve o JSON cru).
 * Sem os pedidos desk-<hash>. A resposta do celular vai por índice de opção e a ponte grava o RawAnswer em claude/respostas.
 */
export interface PhoneRequestView {
  id: string
  project: string
  conversation: string
  tool: string
  title: string
  target: string
  kind: 'permission' | 'question' | 'queue'
  questions?: { question: string; header: string; multiple: boolean; options: { label: string; description: string }[] }[]
  origin: string
  createdAt: string
  answerable: boolean
}

// ---------- <dados>/api/ (API local: comandos de fora por arquivo; só nesta máquina) ----------
/** api/pedidos/<id>.json: pedido de UMA ação ao notch por outro programa (atalho, KDE Connect, ponte do celular). `<id>` = `^[a-z0-9-]{8,64}$`;
 *  gravado como `<id>.tmp` e renomeado; até 2 KB; o host lê e apaga na hora. Lista branca de ações e valores em CONTRATOS.md §3.1 */
export interface RawApiRequest {
  formato: 1
  /** ex.: `ping`, `notch.open`, `media.playPause`, `state.get`, `sound.volume` (diferencia maiúsculas) */
  acao: string
  /** `notch.open` leva texto (`apps`, `notices`, `device`, `tray`); `sound.volume` leva um número inteiro de 0 a 100; `apps.launch`, `running.close` e `running.kill` levam o id de app (`^[0-9a-f]{12}\z`, de um `apps.list`/`running.list` anterior); `notice.show` leva o objeto `RawApiNotice`; nas outras vai `null` ou fica de fora */
  valor?: string | number | RawApiNotice | null
  /** quem pediu (`^[a-z0-9-]{1,24}$`); vai para o log do notch e, no `notice.show`, para a primeira linha do aviso ("Script · npm"). Fora do padrão vale `?` */
  origem?: string
}

/** `valor` do `notice.show`: aviso vindo de script. Texto puro (o host limpa quebra de linha, controle e caractere invisível); chave a mais ou tamanho maior = `valor` */
export interface RawApiNotice {
  /** 1 a 60 caracteres */
  titulo: string
  /** até 160 caracteres */
  texto?: string | null
  /** padrão `info` */
  tipo?: 'info' | 'ok' | 'erro' | null
}

/** Motivo de um pedido recusado: desligada = chave desligada em Ajustes › Sobre · acao = formato, tamanho ou ação desconhecida · valor = valor fora da lista · limite = mais de 10 pedidos em 10 s (ou mais de 6 avisos em 1 min) ·
 *  velho = pedido com mais de 30 s · jogo = Modo Jogo (ou tela cheia, no notch.open) não deixa esta ação · modulo = módulo desligado ou máquina sem o recurso · falhou = a ação não deu para fazer agora ·
 *  ocupado = já há uma contagem de energia em andamento · negado = forçar um app que roda como administrador */
export type ApiError = 'desligada' | 'acao' | 'valor' | 'limite' | 'velho' | 'jogo' | 'modulo' | 'falhou' | 'ocupado' | 'negado'

/** `resultado` do `state.get`: leitura rápida do PC (campo que a máquina não tem vem `null`; `avell` só no Avell; `energia` só fora do Avell) */
export interface RawApiState {
  cpu: number | null
  ram: number | null
  bateria: { pct: number; tomada: boolean; carregando: boolean } | null
  volume: number | null
  mudo: boolean | null
  microfoneMudo: boolean | null
  energia: 'efficiency' | 'balanced' | 'performance' | 'custom' | null
  avell: { modo: 'Office' | 'Balance' | 'Turbo' | null; ocupado: boolean } | null
  jogoOcupado: boolean
  /** o PC pode ligar o Modo Jogo (capacidade `gameMode`; falsa com o pacote Jogos desligado). Ausente (host antigo) = pode */
  podeJogar?: boolean
  /** contagem de 15 s de energia pedida pelo celular em andamento (`ate` em ISO UTC); `null` = nenhuma */
  energiaPendente?: { acao: 'sleep' | 'restart' | 'shutdown' | 'signout'; ate: string } | null
}

/** `resultado` do `apps.list`: apps do Menu Iniciar (até 500) e os fixados (até 24, ids de `apps`). `id` = 12 hex opacos (hash do AUMID ou do exe); nome até 60 caracteres, nunca caminho */
export interface RawApiApps {
  fixados: string[]
  apps: { id: string; nome: string }[]
}

/** `resultado` do `running.list`: apps abertos com janela (até 40). `fechando` = o pedido de fechar já foi mandado e o app segue aberto; `forcar` = passou o tempo de espera (5 s): o `running.kill` vale */
export interface RawApiRunning {
  apps: { id: string; nome: string; janelas: number; fechando: boolean; forcar: boolean }[]
}

/** api/respostas/<id>.json: do host para quem pediu (gravado inteiro de uma vez; apagado por quem lê ou em até 60 s) */
export interface RawApiAnswer {
  formato: 1
  id: string
  ok: boolean
  erro: ApiError | null
  /** `ping`: a versão do notch · `state.get`: o estado do PC · `apps.list` e `running.list`: as listas · as outras ações: `null` */
  resultado: { versao: string } | RawApiState | RawApiApps | RawApiRunning | null
}
