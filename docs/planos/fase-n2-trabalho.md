# Fase N2a: ambientes do trabalho

> **Estado (25/12/2026): parcial.** Vale sobre qualquer status abaixo. A lista de tickets depende de um comando fora do repositório. Ver `docs/quadro.md`.

Base: `main` **depois que a Q2 entrar** (hoje `fdfddbb` + Q2). Fontes: `CLAUDE.md` (lições e Orquestração), `NOTCH2.md` › N, `notch2/CONTRATOS.md`, `docs/planos/fase-q-chat.md` (regiões da Q2), `.claude/agents/executor.md` e um levantamento privado, que fica fora do repositório.

> **Respostas (08/12):** as perguntas da seção 9 seguem a recomendação (o Gustavo pré-aprovou as recomendações desta leva; muda se ele pedir). Executor: `note-setup #24`, depois que a Q2 (#22) entrar na `main`. A N2b espera o comando de lista do serviço do trabalho entrar na versão instalada.

> **Regra de privacidade.** O repositório é público. Aqui entra só o módulo genérico **Trabalho**: o host lê os repositórios de uma pasta da máquina e roda um **adaptador configurado só na máquina** (`%LOCALAPPDATA%\gustavo-notch\trabalho\`), que devolve um JSON neutro. O notch não sabe que serviço está por trás. Testes, cenas e fixtures usam só dados inventados: ids `feat1000NN`, `fix1000NN`, `hot1000NN` e URLs `https://exemplo.invalid/...`.

Cinco pontos em que o plano decide além do roteiro:
1. **Aba própria "Trabalho"**, e não uma tela dentro da aba Note (2.1).
2. **Uma chamada do adaptador por ticket**, uma de cada vez, com teto de 30 s cada. Uma chamada única para todos os tickets estouraria o teto com 8 tickets.
3. **"No workspace agora" vira uma contagem** ("no workspace · 6 repos"). Todo ticket achado pela pasta já está checado em algum repositório, então uma marca sim/não não diria nada.
4. **`podeMarcar` vem desligado por padrão** no código. Escrever no serviço exige ligar a chave no config da máquina.
5. **O host não grava nada** em `trabalho\`: só lê o config e roda o adaptador. O estado vive na memória; reiniciar o notch faz uma leitura nova.

## 0. Objetivo e o que fica de fora

- **N2a:** acompanhar os tickets do trabalho pelo notch:
  - quais tickets: as branches do padrão (`feat|fix|hot<número>`) lidas dos repositórios do workspace, mais os fixados no config;
  - o que mostra por ticket: fase do build, estado do container, quantos repositórios têm a branch, links;
  - ações: abrir e copiar link, "Atualizar agora" e marcar status (só → `EM_HOMOLOGACAO` e → `CONCLUIDO`, dois cliques, um ticket por vez);
  - aviso na central de avisos (fase O) quando um build termina, com sucesso ou falha.
- **N2b (outra fase):** lista dos tickets em que o Gustavo é responsável, com título e status, quando o serviço do trabalho ganhar o comando de lista. O contrato desta fase já tem `titulo`, `status` e o comando `listar` (reservado: o host da N2a nunca chama).
- **Fora:**
  - disparar, subir, parar, cancelar ou reconstruir build ou container; criar, vincular ou arquivar ticket; trocar o workspace de ticket;
  - logs e arquivos do container; consultas a banco; ambientes por time;
  - login automático (o notch só mostra o aviso e copia o comando);
  - indicador no notch fechado (só um ponto na aba);
  - botão de fixar ou ocultar ticket (edita-se o config à mão);
  - persistir o estado; o host do Linux (capacidade desligada, 2.9).

## 1. O que a fase usa (estado da `main` com a Q2)

- **Host:**
  - `docker.ps1`: padrão de leitura em segundo plano com `$dockerPoll`/`$dockerTimer`, ação só sobre itens da última lista, URL conferida de novo no host;
  - `agenda.ps1`: `$agendaPoll` de 500 ms ligado só enquanto há tarefa;
  - `chat.ps1` (Q2): processo com saída redirecionada, sondagem por `DispatcherTimer` e `taskkill /T /F` no cancelamento;
  - `git-head.ps1` › `Resolve-GitDir` (`.git` como pasta ou como arquivo `gitdir:` de worktree), carregado pelo `maintenance.ps1`;
  - `monitors.ps1` › `$script:notchFsHidden`; `notch2.ps1` › `$script:gameOn`.
- **Módulos e capacidades:**
  - `modules.ps1` (`$MODULE_MESSAGES`, `Set-NotchModule`, `Test-ModuleOn`);
  - `capabilities.ps1` (`$CAPABILITY_DETECTORS`, `$MODULE_CAPABILITY`);
  - `settings-extra.ps1` (`$MODULE_KEYS`, `$MODULE_UI`);
  - chave de capacidade ausente vale `true`.
- **Interface:**
  - `lib/notices.ts` (`pushNotice`, `NoticeSource`), `components/notices-view.tsx` (ícone e cor por origem), `lib/day-context.ts` (`SOURCE_TEXT`);
  - `hooks/use-agent-notices.ts`: avisos por transição, com a primeira leitura servindo só de referência;
  - `components/notch.tsx` (`Tab`, `TABS`, `TAB_MODULE`, filtro de abas e cadeia de renderização), `lib/modules.ts`, `lib/settings.ts`, `lib/capabilities.ts`, `settings-pages.ts`, `settings-index.ts`.

## 2. Decisões

### 2.1 Lugar na interface: aba "Trabalho" (recomendado)
- **Aba própria, entre Chat e Fila:** Agora · Chat · **Trabalho** · Fila · Note · Apps · Agentes.
  - Só aparece com o módulo ativo, ou seja, ligado e com a capacidade `work`, e com `work.configured`.
- **Por que não dentro da aba Note** (como o Docker):
  - a Note é a máquina; isto é o trabalho do dia;
  - lá ficaria a dois cliques, atrás de um botão que não mostra estado;
  - a lista precisa da largura do painel (links e botões por linha).
- **Por que não só um chip:** não cabem as ações.
- **No rótulo da aba,** um ponto fixo, sem animação:
  - âmbar se algum build está rodando;
  - vermelho se falta login.
- **No notch fechado:** nada (regra dos 240 Hz). O fim do build vai para a central de avisos.

### 2.2 Nomes
- **Módulo:** config `modulos.trabalho` ↔ interface `modules.work`, padrão ligado.
  - Rótulo "Trabalho". Detalhe: "Tickets do trabalho: build, container e status".
  - Ícone `Briefcase` (lucide).
- **Capacidade:** `work`, verdadeira quando existem `trabalho\config.json` **e** `trabalho\adaptador.ps1` na pasta de dados.
  - Sem ela o módulo fica "Indisponível: sem configuração do trabalho neste computador", igual ao Docker. Não aparece aba, nada roda, nenhuma linha no log.
  - A capacidade é detectada uma vez: criar o config pede "Reiniciar" (Ajustes › Sobre).
- **Código:** funções e variáveis com `Work` (`Start-WorkSchedule`, `$WORK_*`), arquivos `work.ps1`, `work.ts`, `work-tab.tsx`. Pasta e chaves gravadas em português (`trabalho\`, `fixados`, `podeMarcar`).

### 2.3 Como o host roda o adaptador (sem travar a janela)
- **Sem C# novo.** O mesmo padrão do `agendaPoll` e do runner da Q2:
  - `System.Diagnostics.ProcessStartInfo` com `$PS51`;
  - argumentos `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "<trabalho\adaptador.ps1>" <comando> <id> [<status>]`;
  - `UseShellExecute = $false`, `CreateNoWindow = $true`;
  - stdout e stderr redirecionados, com `StandardOutputEncoding`/`StandardErrorEncoding` = UTF-8 sem BOM;
  - `WorkingDirectory` = `trabalho\`; depois de iniciar, `PriorityClass = BelowNormal` (com `try`).
- **Leitura assíncrona.** `StandardOutput.ReadToEndAsync()` e `StandardError.ReadToEndAsync()` guardados em `$script:workRun`. Um `$workPoll` (`DispatcherTimer` de 250 ms, ligado só com processo rodando) chama `Step-WorkRunner`:
  - processo saiu e stdout completo → `Complete-WorkRun`;
  - saiu, mas o stdout não fecha em 2 s (um neto segurando o pipe) → mata a árvore e conta como erro;
  - passou de `$WORK_TIMEOUT_MS` (30 000) → `Stop-WorkProcess`: `taskkill.exe /PID <pid> /T /F` por `ProcessStartInfo` com `CreateNoWindow`, e `Kill()` se falhar. O item fica com `error: timeout`.
- **Linha de comando sem texto livre.** Nenhum texto do usuário vai para a linha de comando:
  - `id` casa com `^[A-Za-z0-9._-]{1,64}$`;
  - `status` vem da lista fixa `$WORK_MARKS = 'EM_HOMOLOGACAO','CONCLUIDO'`;
  - o caminho do adaptador é sempre `trabalho\adaptador.ps1`, com nome fixo e entre aspas.
- **Um processo por vez.** Fila `$script:workQueue`: as ações (`marcar`) entram na frente, as consultas atrás. Nunca roda em paralelo.
- **Nada síncrono na thread da janela**: nem `WaitForExit()` sem tempo, nem `ReadToEnd()`. A única espera curta é o `taskkill` do estouro de tempo (até 2 s, raro).

### 2.4 Quais tickets
- **Varredura do workspace** (`Find-WorkTickets`, função pura, recebe pasta, padrão, fixados e ocultos):
  - olha só as subpastas diretas de `workspace`, até 200;
  - em cada uma, `Resolve-GitDir`; lê o `HEAD` e, se for `ref: refs/heads/<nome>` e `<nome>` casar com `padrao`, conta o repositório para aquele id. HEAD solto, `main` e pasta sem `.git` ficam de fora;
  - só `[IO.Directory]`/`[IO.File]`, sem rodar o `git`.
- **Fixados** (`fixados` do config) entram mesmo fora do workspace (`repos: 0`). **Ocultos** (`ocultos`) saem.
- **Ordem:** mais repositórios primeiro, depois fixados, depois id. **Teto:** `$WORK_MAX_ITEMS = 12`.
- **`NAO_EXISTE`** (o serviço não conhece o ticket): o item some da lista e só volta a ser consultado depois de `$WORK_HIDE_MIN = 60` minutos.
- **Tempo:** a varredura roda no começo de cada ciclo parado, no "Atualizar agora" e quando a aba aparece com dados velhos. O executor mede com 64 pastas; meta < 50 ms. Se passar, anota na entrega.

### 2.5 Ritmo e pausas
- **Por ticket** (`nextAt`):
  - depois de uma consulta com `fim: false` (rodando) → +`andamento` (padrão 30 s);
  - com `fim: true` → +`parado` (padrão 300 s);
  - consulta com erro mantém o ritmo do estado anterior.
- **Timer.** `$workTimer` (`DispatcherTimer`) reagendado para o `nextAt` mais próximo, entre 5 e 300 s. A cada tique: confere a pausa, varre o workspace se for a hora, põe na fila os vencidos e liga o runner. A primeira rodada acontece 20 s depois de o módulo ligar (`$WORK_FIRST_S`).
- **Aba apareceu** (`workWatch on`): itens com leitura de mais de 60 s (`$WORK_STALE_S`) vencem agora. É o "na hora em que abre o painel", sem rodar a cada passada do mouse.
- **"Atualizar agora"** (`workRefresh`): varre de novo e vence todos. Também vale com a pausa de Modo Jogo ou tela cheia, porque foi pedido na hora.
- **Pausa** (`Get-WorkPauseReason`, testável; as funções de lado de fora são trocáveis no teste):
  - `game`: `$script:gameOn`;
  - `fullscreen`: `$script:notchFsHidden`;
  - `locked`: `Test-WorkLocked`, existe processo `LogonUI` (barato; **não verificado** que some ao desbloquear: o orquestrador confere com Win+L);
  - `offline`: `Test-WorkOnline` = `NetworkInterface.GetIsNetworkAvailable()`, sem `Get-NetAdapter`.
  - Pausado: nada entra na fila, o timer volta em 60 s e `work.paused` diz o motivo. O que já está rodando termina.
- **Sem rede de verdade.** O `GetIsNetworkAvailable` fica verdadeiro com adaptador virtual (WSL e Hyper-V). Então o erro `SEM_REDE` do adaptador também pausa (`offline`) até o próximo ciclo parado, sem consultar os outros tickets.

### 2.6 Erros
| Do adaptador (`erro.codigo`) | O que o host faz |
| :--- | :--- |
| `NAO_EXISTE` | esconde o item por 60 min (log uma vez) |
| `SEM_LOGIN` | `work.error = { code: 'login', message, help }`, esvazia a fila do ciclo e tenta de novo no próximo ciclo parado. **Não roda login.** A aba mostra a faixa "Sem login no serviço do trabalho" e o botão "Copiar comando" (`help`) |
| `SEM_REDE` | `paused: 'offline'` (2.5) |
| `CONFLITO` (só em `marcar`) | `action.error = 'conflict'` ("Alguém salvou no meio: tente de novo") |
| `TEMPO`, `ERRO`, saída sem JSON ou com `formato` ≠ 1, processo estourou o tempo | o item fica com os dados anteriores e `error: 'timeout' \| 'adapter'`. Log de até 200 caracteres do stderr, sem URL |
| `workspace` configurado e ausente | `work.error = { code: 'config' }`; os fixados continuam |

### 2.7 Ações
- **Abrir link** (`workOpen { id, url }`): só se `url` for **exatamente** um dos `links` daquele item na última leitura, `http`/`https`, sem usuário na URL. Abre com `Start-Process`. Log sem URL.
- **Copiar** (`workCopy`):
  - `{ id, url }`: mesma conferência;
  - `{ help: true }`: o `help` do erro de login.
  - O host copia com `[System.Windows.Clipboard]::SetText`, pela função `Set-WorkClipboard`, trocável no teste.
- **Atualizar agora** (`workRefresh`).
- **Marcar status** (`workMark { id, status }`):
  - só com `podeMarcar: true` no config;
  - só com `status` em `$WORK_MARKS` **e** `marcar:<status>` em `acoes` do item;
  - sem outra ação rodando.
  - Recusado: `action = { state: 'error', error: 'refused' | 'busy' }`, sem processo.
  - Aceito: `action.state = 'running'`, depois `ok`, com `previous` e `status`, ou `error`. O status devolvido fica guardado na memória (`$script:workKnownStatus`) e vai em `item.status` enquanto o adaptador não trouxer status (N2a).
  - Log: `Trabalho: <id> marcado <ANTERIOR> -> <NOVO>` ou a falha.
  - **Na interface:** dois botões pequenos por linha, "Homologação" e "Concluído". Some o que for igual ao status já conhecido; sem `canMark` ou sem `acoes`, nenhum.
  - Primeiro clique: o botão vira "Confirmar?" (âmbar) por 4 s. Segundo clique: envia.
  - Enquanto há `action` rodando, os botões de todas as linhas ficam desativados.
  - Resultado numa linha no topo da aba ("feat100001: Em andamento → Em homologação"), que some em 10 s (timer só com a aba visível).

### 2.8 Aviso quando o build termina
- **Hook `useWorkNotices(items, on)`** no nível do `notch.tsx`, no padrão do `use-agent-notices`:
  - a primeira lista só serve de referência;
  - o aviso sai quando um item passa de `phase: 'running'` para `ok`, `failed` ou `error`.
- **Formato do aviso:**
  - `source: 'work'`, `id: work:<id>:<agora>`;
  - título `<id> · pronto` / `<id> · falhou` / `<id> · erro`;
  - texto = `phaseText`, mais " · no ar" se `container: 'up'`;
  - cor verde (pronto) ou vermelha; prioridade `high` na falha e no erro;
  - `actions: []`, sem URL.
- **`NoticeSource`** ganha `'work'`: ícone `Briefcase` e cor `#93C5FD` em `notices-view.tsx`, `SOURCE_TEXT.work = 'Trabalho'` em `day-context.ts`.
- **Contexto do Chat:** os avisos `work` ficam **fora** do contexto (`buildDayContext` filtra `source !== 'work'`) até o Gustavo dizer o contrário (pergunta 2).

### 2.9 Linux
- Capacidade `work: false` explícita em `notch2/linux/capabilities.js`. É obrigatório: chave ausente vale `true`.
- O host Linux já ignora mensagens desconhecidas, e a interface não manda `work*` com o módulo inativo.
- Motivo: o workspace e o login do serviço ficam só no ThinkPad (Windows). Portar depois, se precisar, é um `work.js` com `child_process.spawn` e o mesmo contrato.

## 3. Contratos

### 3.1 Arquivos na máquina (pasta de dados, nunca no repositório)
`trabalho\config.json`, escrito pela pessoa e lido pelo host e pelo adaptador:
```json
{ "workspace": "C:\\pasta\\com\\os\\repositorios",
  "padrao": "^(feat|fix|hot)\\d+$",
  "fixados": ["feat100004"],
  "ocultos": [],
  "podeMarcar": false,
  "intervalos": { "andamento": 30, "parado": 300 } }
```
- `workspace`: `null` ou ausente = só os fixados.
- `padrao`: regex de até 200 caracteres; inválida = o padrão acima. O id é a branch inteira.
- `fixados`/`ocultos`: ids válidos, até 12 cada.
- `podeMarcar`: padrão `false`.
- `intervalos.andamento` entre 15 e 300 s; `intervalos.parado` entre 60 e 3600 s.
- **Outras chaves são do adaptador**: o host ignora.
- JSON ilegível = módulo com `error: config` e nada roda.

`trabalho\adaptador.ps1`: escrito pela pessoa, executado pelo host (2.3). Nome fixo.

### 3.2 Adaptador: comandos e saída (formato 1)
| Comando | Quando | Devolve |
| :--- | :--- | :--- |
| `status <id>` | consulta de um ticket (N2a) | `itens` com 1 item (o mesmo `id`) ou `erro` |
| `marcar <id> <STATUS>` | ação confirmada pelo usuário | `resultado` ou `erro` |
| `listar` | **reservado para a N2b** (tickets do usuário) | `itens` com vários; o host da N2a nunca chama |

**Saída:** um objeto JSON no stdout, em UTF-8, numa linha.
- O host aceita BOM e linhas de ruído antes: usa a última linha que começa com `{`.
- Até 256 KB. O código de saída do processo é ignorado.
```json
{ "formato": 1, "atualizadoEm": "2026-12-08T10:00:00", "erro": null, "resultado": null,
  "itens": [ { "id": "feat100001", "titulo": null, "status": null,
               "fase": "andamento", "faseTexto": "Compilando 3/5", "container": "nenhum", "fim": false,
               "links": [ { "rotulo": "Build", "url": "https://exemplo.invalid/build/1" } ],
               "acoes": ["marcar:EM_HOMOLOGACAO", "marcar:CONCLUIDO"] } ] }
```

**Campos:**
- `fase`: `andamento | ok | falha | erro | nenhum` (outro valor = `nenhum`).
- `container`: `no_ar | fora | fora_da_rede | nenhum` (outro valor = `nenhum`).
- `fim`: a fase não muda mais.
- `titulo` ≤ 120, `faseTexto` ≤ 120, `rotulo` ≤ 24 caracteres.
- `status`: casa com `^[A-Z_]{1,32}$` ou vira `null`. Na N2a vem `null`.
- `links`: até 4, `http(s)` absoluto, ≤ 2048, sem usuário; o resto é descartado.
- `acoes`: só `marcar:EM_HOMOLOGACAO` e `marcar:CONCLUIDO`.
- Caracteres de controle saem de todo texto. O campo `atual` do levantamento não existe: quem conta os repositórios é o host.

**Erro:** `{ "codigo": "NAO_EXISTE|SEM_LOGIN|SEM_REDE|CONFLITO|TEMPO|ERRO", "mensagem": "≤ 200", "ajuda": "≤ 300 ou null" }`.

**`resultado`** (só `marcar`): `{ "id", "statusAnterior", "status" }`.

O adaptador tem de responder antes de 30 s; o recomendado é ele mesmo desistir em 25 s com `TEMPO`.

### 3.3 Mensagens
| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `work` | H->U | no `Sync-NotchModules` (ready, ligar e desligar o módulo) e a cada mudança: item consultado, pausa, erro, ação. Só manda se o conteúdo mudou (comparação do JSON) |
| `workWatch` | U->H | `{ on }`: a aba Trabalho apareceu ou sumiu. Com `on`, os itens com leitura de mais de 60 s vencem |
| `workRefresh` | U->H | botão Atualizar |
| `workOpen` | U->H | `{ id, url }` |
| `workCopy` | U->H | `{ id, url }` ou `{ help: true }` |
| `workMark` | U->H | `{ id, status }` |

Todas as `work*` vindas da interface pertencem ao módulo `trabalho` (`$MODULE_MESSAGES`): com o módulo desligado, são ignoradas.

### 3.4 Tipos da interface (`lib/work.ts`; mensagens em `contracts/messages.ts`, arquivos em `contracts/files.ts` como `RawWorkConfig` e `RawWorkOutput`)
```ts
export type WorkPhase = 'running' | 'ok' | 'failed' | 'error' | 'none'      // andamento | ok | falha | erro | nenhum
export type WorkContainer = 'up' | 'down' | 'offNetwork' | 'none'          // no_ar | fora | fora_da_rede | nenhum
export type WorkMark = 'EM_HOMOLOGACAO' | 'CONCLUIDO'
export type WorkPause = 'game' | 'fullscreen' | 'locked' | 'offline'
export interface WorkLink { label: string; url: string }
export interface WorkItem {
  id: string; title: string | null; status: string | null
  phase: WorkPhase; phaseText: string; container: WorkContainer; done: boolean
  links: WorkLink[]; marks: WorkMark[]
  repos: number          // repositórios do workspace com esta branch (0 = só fixado)
  pinned: boolean
  checkedAt: string | null   // ISO da última consulta que deu certo
  error: 'timeout' | 'adapter' | null   // a última consulta falhou (os dados são os de antes)
}
export interface WorkState {
  configured: boolean
  items: WorkItem[]
  checking: string | null    // id em consulta agora
  updatedAt: string | null
  paused: WorkPause | null
  error: { code: 'login' | 'config'; message: string; help: string | null } | null
  canMark: boolean
  action: { id: string; status: WorkMark; state: 'running' | 'ok' | 'error'; previous: string | null
            error: 'busy' | 'refused' | 'conflict' | 'login' | 'timeout' | 'failed' | null; at: string } | null
}
```

`lib/work.ts` também tem funções puras:
- `parseWorkMessage`: defensiva, listas sempre arrays e enum desconhecido vira `none`;
- `finishedItems(prev, next)`: as transições de 2.8;
- `markOptions(item, canMark)`;
- `phaseLabel`, `containerLabel`, `statusLabel`, `pauseLabel`, em português:
  - fases: rodando, pronto, falhou, erro, sem build;
  - container: no ar, fora do ar, fora da rede (o chip some com `none`);
  - status: A fazer, Em andamento, Em homologação, Concluído (outro valor aparece cru).

### 3.5 Módulo e capacidade
- `settings-extra.ps1`: `$MODULE_KEYS` + `'trabalho'`; `$MODULE_UI.trabalho = 'work'`.
- `capabilities.ps1`:
  - `Test-WorkConfigured`: `$DATA` vazio = `$false`; senão os dois `File.Exists`;
  - detector `work = { Test-WorkConfigured }`;
  - `$MODULE_CAPABILITY.trabalho = 'work'`.
- `Set-NotchModule 'trabalho'`:
  - ligado → `Start-WorkSchedule` e, com `$script:uiReady`, `Send-Work`;
  - desligado → `Stop-Work` (para os timers, mata a árvore do processo, limpa a fila) e `Send-Work`, com `configured: false`, se a interface estiver pronta.
- `Closed` da janela: `Stop-Work`.

## 4. Arquivos e regiões compartilhadas com a Q2

**Cria:**
- `notch2/host/work.ps1` (BOM UTF-8):
  - constantes `$WORK_FOLDER`, `$WORK_CONFIG`, `$WORK_ADAPTER`, `$WORK_TIMEOUT_MS` (`NOTCH_WORK_TIMEOUT_MS` só em teste), `$WORK_MAX_ITEMS`, `$WORK_HIDE_MIN`, `$WORK_STALE_S`, `$WORK_FIRST_S`, `$WORK_PAUSE_S`, `$WORK_OUTPUT_MAX`, `$WORK_MARKS`;
  - variáveis locais **com outro nome**: `$WORK_FOLDER` e `$workFolder` são a mesma variável no PowerShell;
  - funções `Read-WorkConfig`, `Find-WorkTickets`, `ConvertFrom-WorkOutput` (valida e traduz pt → en), `Get-WorkPauseReason`, `Test-WorkLocked`, `Test-WorkOnline`, `Get-WorkNextDelay`, `Invoke-WorkTick`, `Start-WorkRun`, `Step-WorkRunner`, `Complete-WorkRun`, `Stop-WorkProcess`, `Start-WorkSchedule`, `Stop-Work`, `Send-Work`, `Set-WorkClipboard`, `Open-WorkLink`, `Request-WorkMark`, `Invoke-WorkAction`;
  - timers `$workTimer` e `$workPoll`.
- `notch2/host/testes/trabalho.test.ps1`.
- `notch2/host/testes/fakes/trabalho-falso.ps1` (BOM; a pasta `fakes/` é da Q2, o arquivo é novo).
- `notch2/ui/src/lib/work.ts`, `hooks/use-work.ts`, `hooks/use-work-notices.ts`, `components/work-tab.tsx` (e `components/work-row.tsx` se a aba passar de ~250 linhas).
- `notch2/ui/tools/testes/work.test.mjs`, `notch2/ui/tools/scenes/trabalho.mjs` (prefixo `trabalho-`, `PREVIEW_SLOT=43`).

**Altera (só a região indicada; não reordenar imports, não formatar, Edit tool, fim de linha do arquivo):**
| Arquivo | Região da N2a | O que a Q2 mexeu ali perto |
| :--- | :--- | :--- |
| `host/notch2.ps1` | 1 linha `. (Join-Path $PSScriptRoot 'work.ps1')` **logo depois de `maintenance.ps1`** (`Resolve-GitDir` já existe; nada de exceção no `host-lint`); 1 linha no `switch` (`{ $_ -in 'workWatch','workRefresh','workOpen','workCopy','workMark' } { Invoke-WorkAction $msg }`); `Stop-Work` no fim da 1ª linha do `Add_Closed`; o comentário da lista de mensagens. **Não mexe no `ready`** (o `Sync-NotchModules -Force` manda o `work`) | dot-source do `chat.ps1` depois de `agents.ps1`, linha no despachante, `Stop-ChatTurn`/`$chatPoll.Stop()` na mesma linha do `Closed`, mesmo comentário |
| `host/modules.ps1` | linha `workWatch = 'trabalho'; ...` no fim de `$MODULE_MESSAGES`; caso `'trabalho'` no fim do `switch` de `Set-NotchModule`; comentário do cabeçalho | linha `chat*` → `ia` e o caso `'ia'` |
| `host/capabilities.ps1` | `Test-WorkConfigured` antes de `$CAPABILITY_DETECTORS`; `work` como última chave; `trabalho = 'work'` em `$MODULE_CAPABILITY` | detector `aiChat` e `ia = 'aiChat'` (mesma linha da hashtable) |
| `host/settings-extra.ps1` | `$MODULE_KEYS` e `$MODULE_UI` (as mesmas duas linhas) | `'ia'` nas mesmas linhas |
| `host/testes/capacidades-modulos.test.ps1` | 17 → 18 capacidades; funções falsas `Start-WorkSchedule`, `Stop-Work`, `Send-Work`; módulo `trabalho` desligado ignora `workMark` e chama `Stop-Work` | 16 → 17, casos do `ia` |
| `ui/src/components/notch.tsx` | `Tab` ganha `'work'`; `TABS` ganha `{ id: 'work', label: 'Trabalho' }` depois de `chat`; `TAB_MODULE.work = 'work'`; no filtro de abas, `&& (t.id !== 'work' \|\| work.configured)`; ponto no rótulo ao lado da contagem da Fila; `useWork(active.work)` e `useWorkNotices(...)` junto dos outros hooks; 1 linha `activeTab === 'work' ? <WorkTab .../>` antes de `activeTab === 'queue'` | `TAB_MODULE.chat`, `useChat`, ponto da aba Chat, linha do `ChatTab` |
| `ui/src/lib/settings.ts`, `lib/modules.ts`, `lib/capabilities.ts`, `lib/settings-pages.ts`, `lib/settings-index.ts` | `'work'` depois de `'chat'` em cada lista; entrada do módulo com `capability: 'work'` e `missing: 'sem configuração do trabalho neste computador'`; `ALL_MODULES_ON.work`; índice `'modules.work'` ("Módulo Trabalho", palavras "tickets build container") | `'chat'` / `'aiChat'` nas mesmas listas |
| `ui/src/contracts/messages.ts`, `contracts/files.ts` | tipos da 3.3/3.4 depois dos do chat | tipos do chat |
| `ui/src/lib/notices.ts`, `components/notices-view.tsx`, `lib/day-context.ts` | `'work'` em `NoticeSource`, `ICONS`, `SOURCE_COLOR`, `SOURCE_TEXT`; filtro `source !== 'work'` em `buildDayContext` | a Q2 não muda; a Q1 criou o `day-context.ts` |
| `linux/capabilities.js` | `work: false` junto de `docker: false` | `aiChat` |
| `notch2/CONTRATOS.md` | §2.9 nova "Trabalho" (tabela 3.3 + regras 2.3–2.7); §3 duas linhas (`trabalho/config.json`, `trabalho/adaptador.ps1`, com os formatos da 3.1/3.2); §5 `modulos` (12 chaves, `trabalho` ↔ `work`); §6 linha `work`; §7 linha `trabalho`; §8.3 `work` entre as falsas | §2.8 Chat, linhas do chat |

**Ordem:** a N2a só começa com a Q2 na `main`, porque as duas mexem em `notch2.ps1`, `modules.ps1`, `capabilities.ps1` e `settings-extra.ps1`, nas mesmas linhas. A regra "o que toca `notch2\host` é uma sessão por vez" vale.

## 5. Passos (nesta ordem)
1. Tipos (`contracts/`, `lib/work.ts`) e `work.test.mjs`.
2. `trabalho-falso.ps1` (comportamento na seção 6).
3. `work.ps1`, só as partes puras (`Read-WorkConfig`, `Find-WorkTickets`, `ConvertFrom-WorkOutput`, `Get-WorkNextDelay`, `Get-WorkPauseReason`) e a parte pura do `trabalho.test.ps1`.
4. Runner, fila e agenda (`Start/Step/Complete-WorkRun`, `Stop-WorkProcess`, `Invoke-WorkTick`) e testes com o falso (processos de verdade).
5. Ações (`Open-WorkLink`, `Set-WorkClipboard`, `Request-WorkMark`) e testes.
6. Ligações no host (capacidade, módulo, despachante, `Closed`), `capacidades-modulos.test.ps1`, `host-lint.ps1`.
7. Interface: `use-work`, `use-work-notices`, `work-tab`, `notch.tsx`, módulo nos Ajustes, avisos.
8. `linux/capabilities.js`.
9. `CONTRATOS.md`.
10. Cenas, tudo de novo e a conferência de privacidade: `git diff` sem nenhuma URL fora de `exemplo.invalid`, nenhum id fora de `(feat|fix|hot)1000\d\d` e nenhum caminho de máquina.

**Layout da aba** (painel 760×310; área de ~720×250):
- **Cabeçalho:** "Trabalho"; subtítulo "atualizado há 2 min" ou o motivo da pausa; à direita, "Atualizar" (`RotateCw`, gira só com `checking` e a aba visível).
- **Faixas quando houver:** login, com "Copiar comando"; config; resultado da ação.
- **Lista com rolagem**, uma linha por ticket, de ~40 px:
  - à esquerda: id (e `title` quando existir) e "no workspace · N repos" ou "fixado";
  - no meio: o chip da fase (âmbar, verde, vermelho, cinza) com o `phaseText` cortado (`title` com o texto inteiro) e o chip do container;
  - à direita: um botão por link ("Container ↗", "Build ↗"), "Copiar" (copia o primeiro link) e os botões de status (2.7);
  - item com `error`: "última consulta falhou" em cinza.
- **Vazio:** "Nenhum ticket acompanhado: nenhuma branch do padrão no workspace e nenhum fixado."

## 6. Testes do executor (no worktree)

**Sempre:**
- `npm ci && npm run build && npm run lint` e `node --test tools/testes/*.test.mjs` em `notch2/ui`;
- parser e BOM de todo `.ps1` mexido;
- `powershell.exe -NoProfile -File notch2\host\testes\host-lint.ps1`;
- a suíte do Linux (`node --test` em `notch2/linux/testes`), porque o `capabilities.js` muda;
- os testes da Q2 continuam passando (`chat.test.ps1`, `chat-*.test.mjs`).

**Adaptador falso** (`trabalho-falso.ps1`, BOM). Guarda o estado numa pasta passada por `NOTCH_WORK_FAKE_DIR` (contador por id e `inicio/fim` de cada execução, para conferir que nunca roda em paralelo). Comportamento por id:
- `feat100001`: `andamento` ("Compilando 1/3", `fim: false`) nas 2 primeiras chamadas; depois `ok`, `no_ar`, links Container e Build;
- `fix100002`: `falha`, "Falhou em modulo-a", link "Build com falha";
- `hot100003`: `nenhum` (sem build);
- `feat100004`: `ok` com `faseTexto` "ação çã ü 😀" (acento ida e volta);
- `feat100009`: erro `NAO_EXISTE`;
- `feat100666`: `Start-Sleep 120` (estouro de tempo);
- `feat100777`: imprime texto que não é JSON;
- `feat100555`: em `marcar`, erro `CONFLITO`;
- `NOTCH_WORK_FAKE_LOGIN=1`: tudo `SEM_LOGIN` com `ajuda` "comando-de-login-falso";
- `NOTCH_WORK_FAKE_OFFLINE=1`: tudo `SEM_REDE`;
- `marcar <id> <S>`: `resultado { statusAnterior: 'EM_ANDAMENTO' (ou o último marcado), status: S }`;
- imprime uma linha de ruído antes do JSON e começa o stdout com BOM (o host tem de aguentar).

**`trabalho.test.ps1`** (`NOTCH_DATA_DIR` e workspace temporários; `Send-ToUi`, `Write-NotchLog`, `Start-Process` do link e `Set-WorkClipboard` trocados por funções que só registram; tipos do WPF carregados, timers nunca disparam: o teste chama `Invoke-WorkTick` e `Step-WorkRunner` em laço de 100 ms):
- **Config:** sem arquivo → `$null`; JSON quebrado → `config` e log; padrões; limites de `intervalos`; `padrao` inválido → padrão; ids inválidos em `fixados` saem; mais de 12 cortados.
- **Workspace falso:**
  - `a/.git/HEAD` e `b/.git/HEAD` com `feat100001` → `repos: 2`;
  - `c/.git` arquivo `gitdir:` apontando para outra pasta com `HEAD` `fix100002` (worktree);
  - `d` em `main`, `e` com HEAD solto e `f` sem `.git` ficam de fora;
  - `ocultos` tira; fixado fora do workspace entra com `repos: 0`;
  - ordem e teto de 12; pasta inexistente → `error: config` com os fixados rodando;
  - tempo da varredura com 64 pastas anotado.
- **Saída do adaptador** (`ConvertFrom-WorkOutput`, sem processo): `javascript:` e `file:` recusados; URL com usuário recusada; 6 links → 4; texto de 500 → 120; `\u0000` e `\u001b` somem; `fase` desconhecida → `none`; `acoes` estranhas saem; `formato: 2` → erro; BOM e ruído antes do JSON aceitos; `id` diferente do pedido → erro.
- **Runner com o falso:**
  - `feat100001` vai de `running` para `ok` e os `work` mandados mostram a sequência;
  - `nextAt` de 30 s rodando e de 300 s parado (`Get-WorkNextDelay`);
  - `feat100009` some e não roda de novo no tique seguinte;
  - login → `error.code = 'login'`, `help` preenchido e os outros da fila não rodam;
  - offline → `paused: 'offline'`;
  - `feat100666` com `NOTCH_WORK_TIMEOUT_MS=3000` → `error: timeout` e **nenhum `powershell.exe` com o caminho do falso na linha de comando** (por `Get-CimInstance Win32_Process`);
  - `feat100777` → `error: adapter`;
  - o acento chega igual;
  - três itens na fila nunca se sobrepõem (arquivos de `inicio/fim`).
- **Pausas:** `$script:gameOn`, `$script:notchFsHidden`, `Test-WorkLocked` e `Test-WorkOnline` trocados → nada entra na fila e `paused` certo; `workRefresh` roda mesmo com `game`.
- **Ações:**
  - `workMark` com `podeMarcar: false` → `refused` sem processo; `A_FAZER` → `refused`;
  - certo → `ok`, `previous`, e `item.status` atualizado; `feat100555` → `conflict`;
  - segundo `workMark` durante o primeiro → `busy`;
  - `workOpen` com URL fora dos `links` → recusado, sem `Start-Process`; `workCopy { help: true }` copia o `help`.
- **Módulo:** desligar no meio de uma consulta mata o processo e esvazia a fila.
- **Log:** nenhuma linha do `notch2.log` temporário contém `http`.

**`capacidades-modulos.test.ps1`:** 18 chaves; `work` com detector falso; `Test-WorkConfigured` real com `$DATA` temporário (sem arquivos = falso; com os dois = verdadeiro); `trabalho` desligado → `Test-ModuleBlocked 'workMark'` verdadeiro e `Stop-Work` chamado.

**`work.test.mjs`:**
- `parseWorkMessage` com lixo (`items` não-array, fase desconhecida);
- `finishedItems`: running→ok avisa; running→failed avisa; ok→ok não; item novo já `ok` não; item que some não;
- `markOptions`: esconde o status atual e fica vazio sem `canMark`;
- os rótulos.

**Cenas** (escalas 1,0 e 1,5; abrir os PNGs e conferir que nada sai da caixa de 760×310):
- `trabalho-lista`: 4 itens (rodando, pronto no ar, falhou, sem build);
- `trabalho-cheio`: 12 itens, com rolagem;
- `trabalho-vazio`;
- `trabalho-login`;
- `trabalho-pausado`: Modo Jogo;
- `trabalho-confirmar`: botão em "Confirmar?";
- `trabalho-acao-ok`;
- `trabalho-erro-item`;
- `trabalho-dock`: Modo Dock, painel para cima;
- `trabalho-abas`: as 7 abas mais o chip de uso cabem no cabeçalho;
- `trabalho-sem-capacidade`: `work: false`, nenhuma aba;
- `avisos-trabalho`: central com um aviso `work`;
- `ajustes-modulos-trabalho`: disponível e indisponível.

No preview, a aba Trabalho visível manda `workWatch on` e sair dela manda `off`. No fechado, `document.getAnimations()` sem animação infinita.

## 7. Roteiro no notch real (orquestrador)
Juntar, buildar e reiniciar o host. Prints com `CopyFromScreen` em 24 bits. Antes de colar qualquer coisa na `main`, rodar no patch a busca pelos termos privados (lista no anexo privado).

1. **Sem config (ThinkPad e Avell):**
   - Ajustes › Módulos mostra "Trabalho · Indisponível";
   - sem aba;
   - `notch2.log` sem nenhuma linha "Trabalho";
   - nenhum `powershell.exe` filho novo.
2. **Com o falso na pasta real** (copiar `trabalho-falso.ps1` como `trabalho\adaptador.ps1`, config com um workspace temporário e `podeMarcar: true`), depois Reiniciar:
   - a aba aparece e os itens chegam em ~20 s;
   - `feat100001` vira pronto e o aviso chega na central (sino com número);
   - abrir link e copiar;
   - "Confirmar?" e marcar;
   - **nenhuma janela de terminal pisca**.
   - Ao final, apagar a pasta `trabalho\` e reiniciar.
3. **Com o adaptador real** (anexo privado):
   - rodar o adaptador à mão com um ticket conhecido e conferir o JSON;
   - Reiniciar e conferir os tickets do workspace com a contagem de repositórios;
   - os que não existem somem;
   - container no ar ou fora conforme a rede ou VPN;
   - "fora da rede" fora da VPN sem ficar "rodando" para sempre;
   - abrir o container e o build; copiar a URL; Atualizar.
4. **Marcar de verdade, só com o Gustavo:** primeiro num ticket que **já está** no status escolhido (passa pelo caminho inteiro sem gravar nada); depois, se ele quiser, uma transição real. Conferir a linha no log e o resultado na aba.
5. **Build real:** quando o Gustavo disparar um build por fora, a aba mostra "rodando" (ponto âmbar), consultas a cada ~30 s e o aviso ao terminar.
6. **Pausas:**
   - Win+L por 2 min: nenhuma consulta no período (horários no log e processos);
   - `modo-jogo.ativo`;
   - vídeo em tela cheia;
   - Wi-Fi desligado: `paused: offline`.
7. **CPU:** 10 min parado com os tickets reais, medindo a CPU do host mais os `powershell.exe` filhos. Anotar o número no `NOTCH2.md`.
8. **Módulo desligado nos Ajustes:** a aba some e o processo em andamento morre. Religar: volta em ~20 s.

## 8. Riscos
- **CPU:** cada consulta abre dois `powershell.exe` (o adaptador e a ferramenta que ele chama). Com 8 tickets parados são ~1,6 consultas por minuto, perto de 1% de um núcleo em média (estimativa, não medido). Mitigação:
  - `ocultos` no config;
  - `NAO_EXISTE` escondido por 60 min;
  - prioridade `BelowNormal`;
  - na N2b, um `listar` único.
  - O passo 7 do roteiro mede.
- **Tela bloqueada pelo `LogonUI`:** não verificado. Se o processo continuar vivo depois de desbloquear, a fase fica sempre pausada (o roteiro pega). Plano B: `OpenInputDesktop`, mas é P/Invoke novo em `native.cs`, arquivo compartilhado.
- **`GetIsNetworkAvailable`** fica sempre verdadeiro com adaptador virtual. Coberto pelo `SEM_REDE` do adaptador.
- **Neto segurando o pipe:** o `ReadToEndAsync` só termina quando o último processo com o handle sai. Coberto pela espera de 2 s depois da saída e pelo `taskkill /T`.
- **Janela de terminal piscando:** com o Windows Terminal como padrão, só o `CreateNoWindow` sem `ShellExecute` evita. Conferir no roteiro.
- **Formato do serviço muda:** o adaptador quebra, o host mostra `error: adapter` por item e loga o código. Nada trava.
- **Marcar status:** escreve num sistema de terceiros. O efeito fora dele não foi confirmado. Por isso: dois cliques, `podeMarcar` desligado no código, uma ação por vez e o teste começando por um status igual ao atual.
- **Privacidade:** o maior risco é um executor copiar uma saída real para fixture ou cena. Regra: só dados inventados (passo 10) e a busca do orquestrador antes de juntar. O log do notch fica só na máquina e não guarda URL.
- **Capacidade detectada uma vez:** criar o config pede Reiniciar (documentado na §2.9 do `CONTRATOS.md`).
- **PowerShell 5.1:**
  - variáveis sem diferença de maiúsculas;
  - `ConvertTo-Json` de lista com 1 item (`@()` e `-InputObject`);
  - `"$var:"` dentro de aspas vira variável com escopo: usar `"${var}:"`;
  - BOM em todo `.ps1` com acento;
  - `[math]::Max(0, x)` com fração (usar `0.0`).
- **Cabeçalho das abas:** com 7 abas e o chip de uso pode faltar largura. A cena `trabalho-abas` confere; se não couber, o rótulo vira "Trab." (decisão do executor, anotada na entrega).

## 9. Perguntas (só o Gustavo responde; recomendação em negrito)
1. **Lugar da aba:** **aba própria "Trabalho", entre Chat e Fila** (alternativa: tela dentro da aba Note, atrás de um botão, como o Docker).
2. **Avisos do trabalho no contexto do Chat** (o texto vai para a Anthropic junto com a pergunta): **fora** por padrão. Incluir, se a empresa permitir, é trocar um filtro.
3. **Tickets antigos do workspace** (na N2a não se sabe quais já estão concluídos): **mostrar todos e esconder à mão pela lista `ocultos` do config até a N2b**, que filtra os concluídos pelo status (alternativa: botão "Ocultar" na linha, que grava o config pelo notch).


