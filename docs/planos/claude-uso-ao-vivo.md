# Claude › Uso ao vivo (parte 1 de 1)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (14/12/2026, base `main` em `540864f`), conferido pela orquestradora. Tamanho **M** (~300 linhas de host, ~150 de interface e os testes). Vai para **uma executora** (Sonnet, xhigh). Mexe em `notch2\host`, então roda sozinha em relação a outras fases do host.
> **Status: implementado (14/12/2026**, sessão `Hub - notch #38`; ver `LOG.md`, entrada "Claude › Uso ao vivo"). O texto abaixo é o plano original e fica como histórico.
> **Mudança da orquestradora em relação ao relatório do planejador:** a busca do `claude.exe` fica **separada** (função própria em `usage-refresh.ps1`) e o `chat.ps1` **não muda**. O relatório propunha ampliar o `Find-ClaudeCli`, o que faria a aba Chat aparecer no Avell sem ele ter pedido.

## 0. Resposta direta: dá para fazer, e está testado

Comando que funciona (Claude Code 2.1.334, instalado pelo npm, no Avell):

```
claude.exe -p /usage --output-format json --no-session-persistence --safe-mode --strict-mcp-config --tools "" --model haiku
```

- O `/usage` tem uma versão **local** que roda sem abrir o modo interativo (no binário: `type:"local", name:"usage", supportsNonInteractive`). Não chama o modelo.
- **Não gasta cota.** A saída traz `num_turns: 0`, `duration_api_ms: 0`, `total_cost_usd: 0`, `modelUsage: {}` e `local_command: "usage"`. Conferido de novo pela orquestradora (14/12, 10:06): 5 h 33 %, semana 5 %, custo 0.
- **Atualiza o cache que o notch já lê:** regrava `~/.claude.json` › `cachedUsageUtilization` (`fetchedAtMs`, % exato, `resets_at` em ISO). O `notch2.log` registrou na hora `Uso: cache do Claude Code de HH:mm`. A vigia atual (`FolderWatch` no `~/.claude.json` + `ClaudeUsageCache`) já leva o número à interface: **não precisa de leitor novo**.
- O Claude Code limita essa gravação a **uma por minuto** (segunda consulta 17 s depois não regravou; 72 s depois regravou).
- Custo medido no host (PowerShell 5.1, `ProcessStartInfo` sem janela, entrada vazia): **2,45 s** e **243 MB** de pico, que somem na saída.
- **Assinatura:** `...\npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe` = `Valid`, `CN="Anthropic, PBC"` (o `Get-AuthenticodeSignature` leva ~2 s: o arquivo tem 419 MB). Os `claude.cmd` e `claude.ps1` do npm **não** são assinados e não servem.
- **Hook do notch:** com `--safe-mode` os hooks não rodam (testado com `NOTCH_DATA_DIR` temporário: 0 itens). Sem `--safe-mode`, `SessionStart` e `SessionEnd` rodam. Por isso vão **as duas proteções**: `--safe-mode` e `NOTCH_CHAT=1`, que o `hook.js` já ignora. **O hook não muda.**
- `--no-session-persistence` não deixa transcrição (fica só uma pasta vazia em `~/.claude/projects/`, sem entrada nova no `~/.claude.json`). `DISABLE_AUTOUPDATER=1` não atrapalha.
- **Não usar** `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`: com ele, 64 s depois da gravação anterior o cache não foi regravado (resultado inconclusivo, melhor evitar).

Saída de exemplo (campo `result`):
```
You are currently using your subscription to power your Claude Code usage
Current session: 22% used · resets Dec 14, 1pm (America/Sao_Paulo)
Current week (all models): 3% used · resets Dec 20, 8pm (America/Sao_Paulo)
```
O JSON também traz `credential_expires_at` (só uma data). **O login do `claude` do Avell vence entre 19 e 22/12**: depois disso a consulta falha com erro de login até `claude auth login`.

**Armadilhas já pagas (valem para a executora):**
- `claude usage` (sem `-p`, saída redirecionada) **vira prompt e gasta cota** (o planejador rodou por engano: uma sessão Opus de 37 s).
- No **Git Bash**, `/usage` é convertido em caminho de pasta (`C:/Program Files/Git/usage`) e o comando também vira prompt (custou ~US$ 0,0009 na tentativa da orquestradora). Testar pelo **PowerShell** ou com `MSYS_NO_PATHCONV=1`. No host (`ProcessStartInfo`) não existe esse problema.
- A executora **não** roda o `claude` de verdade (só o falso dos testes).

**Alternativas comparadas (recomendada: a 1):**
1. **`claude -p /usage`**: não gasta cota, não toca em token, não abre rede nova pelo notch, reaproveita cache e vigia. ✅
2. `/usage` interativo escondido: precisa de pseudo-terminal (ConPTY) e teclas, frágil. ❌
3. "Forçar o cache": é exatamente o que a 1 faz.
4. Chamada mínima ao modelo (haiku) para ler o rate limit: gasta cota, e o `rate_limits` só chega na status line do modo interativo. ❌
5. Outros arquivos do Claude Desktop: o `plan-usage-history.json` já é lido; o `config.json` tem token (proibido). ❌
6. HTTP direto no endpoint de uso: precisa do token (proibido). ❌

## 1. Objetivo e o que fica de fora
- **Objetivo:** o host pede o número ao `claude` deste PC sozinho, a cada 30 min no mínimo, com recuo se falhar. Chave liga/desliga e botão "Atualizar agora" em Ajustes › Claude › Uso da IA. O número chega pelo caminho que já existe (cache → `usage` com `via: cache`).
- **Fora:** interpretar o texto do `/usage` como reserva (frágil, e o cache já é exato); usar o `claude.exe` que vem dentro do Claude Desktop; host Linux; pausa por inatividade do mouse e do teclado (exigiria C# novo); mudar o `hook.js`; **mudar o `chat.ps1` ou ligar a aba Chat no Avell**; tela nova no celular (o `usage` já vai pelo espelho); ler ou gravar qualquer token.

## 2. Arquivos
**Novos (exclusivos da fase):**
- `notch2/host/usage-refresh.ps1` (**com BOM UTF-8**), inclui a busca própria do `claude.exe` (`Find-ClaudeUsageCli`)
- `notch2/host/testes/uso-ao-vivo.test.ps1`
- `notch2/host/testes/fakes/claude-uso-falso.js`
- `notch2/ui/src/lib/usage-refresh.ts`
- `notch2/ui/tools/testes/uso-ao-vivo.test.mjs`
- `notch2/ui/tools/scenes/uso-ao-vivo.mjs` (prefixo `uso-ao-vivo-`, `PREVIEW_SLOT=93`; a orquestradora confere se está livre)

**Alterados:**
- `notch2/host/usage.ps1`: `Start-UsageWatch` e `Stop-UsageWatch` chamam a agenda nova; `Invoke-UsageAction 'usageStatus'` também manda `usageRefreshState`.
- `notch2/host/notch2.ps1`: dot-source de `usage-refresh.ps1` (depois de `chat.ps1`); rota `'usageRefresh'` → `Invoke-UsageRefreshAction`.
- `notch2/host/modules.ps1`: `$MODULE_MESSAGES` ganha `usageRefresh = 'uso'`.
- `notch2/host/settings.ps1`: chave `usoAoVivo` nos três pontos (ler, mandar à interface, salvar).
- `notch2/ui/src/contracts/messages.ts`, `lib/remote.ts`, `lib/settings.ts`, `hooks/use-usage.ts`, `components/settings-usage.tsx`.
- O índice da busca dos Ajustes, onde `usage.alerts` está registrado.
- Opcional, recomendado: `lib/usage-forecast.ts` (`'5h'.fresh` de 30 para 40 min).
- `notch2/CONTRATOS.md` (§2.3, §3, §5, §7).
- **Não mexer:** `chat.ps1`, `hook.js`.

## 3. Contratos
**Interface → host:** `{ type: 'usageRefresh' }` = "Atualizar agora" (módulo `uso`; no espelho do celular é `drop`). O estado é pedido pelo `usageStatus` que a interface já manda ao montar.

**Host → interface** (`remote.ts`: `skip`):
```ts
{ type: 'usageRefreshState',
  available: boolean,          // claude.exe achado e com assinatura da Anthropic (em teste: NOTCH_CHAT_EXE)
  auto: boolean,               // ajuste ligado
  state: 'idle' | 'running' | 'paused' | 'waiting' | 'error',
  reason: null | 'game' | 'fullscreen' | 'anticheat' | 'battery' | 'fresh' | 'starting',
  error: null | 'missing' | 'signature' | 'login' | 'version' | 'spent' | 'timeout' | 'failed',
  lastOkAt: number | null, lastTryAt: number | null, nextAt: number | null,   // ms
  loginEndsAt: number | null } // credential_expires_at (só a data; nunca vai ao log)
```
Mandado só quando muda, mais a resposta ao `usageStatus`. Host antigo ou Linux: a mensagem nunca chega e a interface **esconde** o bloco.

**Config:** `usoAoVivo` (booleano, padrão `true`) ↔ `usageAutoRefresh`. Valor inválido = `true`.

**Processo filho:**
- Argumentos fixos, os da §0, sem nada vindo do usuário, montados com `ConvertTo-ChatArg` (`--tools ""` precisa das aspas).
- Pasta de trabalho: `<dados>\uso-consulta\` (vazia, fora de `uso\`).
- Ambiente: `NOTCH_CHAT=1` e `DISABLE_AUTOUPDATER=1`. Tirar `CLAUDECODE`, `CLAUDE_PROJECT_DIR` e `CLAUDE_CODE_*` **menos** `CLAUDE_CODE_OAUTH_TOKEN` (quem usa `setup-token` precisa dele). O host só olha os **nomes** das variáveis, nunca o valor.
- Prioridade `BelowNormal`. `UseShellExecute=$false`, `CreateNoWindow=$true`, as três saídas redirecionadas e a entrada fechada na hora.
- **Não precisa de `conhost --headless`:** é um exe direto com `CREATE_NO_WINDOW`, o mesmo esquema do chat e do `Start-NodeTool`, que já rodam sem janela no Avell.

**Resultado:** vale a última linha de stdout que começa com `{` (stdout limitado a 256 KB).
- `ok`: `type=result`, `subtype=success`, `is_error=false`, `local_command=usage`, `num_turns=0` e `total_cost_usd` 0 ou ausente.
- `spent`: `num_turns>0` ou custo maior que 0.
- `version`: sem `local_command`, ou "unknown option".
- `login`: texto de login, 401 ou 403 (mesmas regras de `Get-ChatErrorKind`).
- `failed`: o resto. `timeout`: passou de 45 s.

## 4. Passos (na ordem)
1. **Busca do `claude.exe` própria (`Find-ClaudeUsageCli`, em `usage-refresh.ps1`).** Primeiro chama o `Find-ClaudeCli` que já existe (o nativo continua vencendo). Se não achar, procura `<pasta do PATH>\node_modules\@anthropic-ai\claude-code\bin\claude.exe` e `%APPDATA%\npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe`. **Não altera** o `Find-ClaudeCli` nem a capacidade `aiChat`: a aba Chat continua como está (hoje o Avell não a mostra porque o PATH só tem os `claude.cmd`/`.ps1` do npm).
2. **`usage-refresh.ps1`, funções puras primeiro:** `Get-UsageRefreshArgs`, `Get-UsageRefreshOutcome($exitCode, $out, $err, $timedOut)`, `Get-UsageRefreshGate($ctx)` → `@{ run; state; reason; nextAt }`, `Get-UsageRefreshDelayMin($failures, $error, $onBattery)`.
3. **Constantes** em MAIÚSCULAS com prefixo `USAGE_REFRESH_`:
   - a cada **30 min** na tomada; **60 min** na bateria; não consulta com bateria **abaixo de 20 %** fora da tomada;
   - primeira consulta **3 min** depois de abrir;
   - prazo **45 s** (`NOTCH_USAGE_REFRESH_TIMEOUT_S` só em teste); espera mínima do manual **60 s**;
   - recuo 30 → 60 → 120 → **240 min** no máximo; `login` tenta de novo em **6 h**;
   - `version`, `spent` e `signature` param a automática até o `claude.exe` mudar (caminho, data ou tamanho); `missing` procura de novo a cada 6 h e no manual.
   - Relógio, energia, anti-cheat e assinatura em scriptblocks `$script:USAGE_REFRESH_*` que os testes trocam, como em `screen-share.ps1`. `$script:usageRefreshSync` roda na hora (testes).
4. **Assinatura**, uma vez por versão do exe (cache por caminho + data + tamanho, só em memória). Rodar em runspace (`[powershell]::Create().AddCommand('Get-AuthenticodeSignature')…BeginInvoke()`) para não travar a tela por 2 s. Exigir `Valid` e o assinante `Anthropic, PBC`. Com `NOTCH_CHAT_EXE` (só teste) não confere. Uma linha no log por versão.
5. **Agenda** (`DispatcherTimer` de 60 s) e **acompanhamento** (300 ms, ligado só durante a consulta ou a assinatura). Regras:

| Situação | Automática | "Atualizar agora" | Por quê |
| :--- | :--- | :--- | :--- |
| Modo Jogo (`$script:gameOn`) | pula; se começar no meio, mata pelo PID | recusa | 243 MB e CPU no meio da partida, e ninguém olha o número |
| Tela cheia (`$script:fullscreen`) | pula; mata se começar no meio | — (o notch some) | igual |
| Anti-cheat (`$script:stateWatch.AnticheatOn`, FACEIT/GC) | pula; mata se começar no meio | recusa | regra do projeto: com anti-cheat, nada de processo novo nem rede a mais |
| Bateria | 60 min; abaixo de 20 % fora da tomada, pula | permite | custo pequeno, e no ThinkPad a bateria é o normal |
| `claude` já em uso | **não pula** | — | é quando o número anda; a regra da leitura recente já evita consulta dobrada |
| Leitura da conta logada com menos de 30 min (status line ou cache, de `$script:usageKnown` + `LastFetchedAtMs`) | adia até completar 30 min (`fresh`) | permite | consulta à toa |
| Módulo Uso desligado | não roda | recusa | — |
| Ajuste desligado | não roda | **permite** | o botão é pedido explícito |
| Sem interface pronta (`uiReady`) | não roda | — | — |

6. **`Start-UsageRefresh [-Manual]`:** uma consulta por vez. Grava `lastTryAt`, abre o processo, `ReadToEndAsync` na saída e no erro. `Step-UsageRefresh` confere o fim, o prazo e o jogo/tela cheia/anti-cheat. O encerramento é **pelo PID** com `taskkill /PID <id> /T /F`, reaproveitando `Stop-ChatProcess`. Nunca pelo nome.
7. **`Complete-UsageRefresh`:** classifica o resultado, ajusta `failures`/`nextAt`, guarda `loginEndsAt`. Chama `Update-Usage -Force` por segurança, caso a vigia perca o evento. Manda o estado. Se deu `ok` e o `LastFetchedAtMs` não avançou nem está a menos de 60 s, uma linha só no log (`cache igual`): não é erro.
8. **Log** (`Write-NotchLog`, sem conteúdo): `Uso ao vivo: ok em 2,4 s (cache atualizado|cache igual)`; `Uso ao vivo: erro <tipo>, código N, próxima em X min`; `Uso ao vivo: pausada (<motivo>)` (só quando muda); `Uso ao vivo: claude em <caminho>, assinatura <status>`. **Nunca** o stdout, o stderr nem o `loginEndsAt`.
9. **Ligar no host:** dot-source; rota `usageRefresh`; `Start-UsageRefreshSchedule` no fim de `Start-UsageWatch` e `Stop-UsageRefreshSchedule` em `Stop-UsageWatch` (cobre módulo desligado e janela fechando; mata o processo se estiver rodando); `$MODULE_MESSAGES`; `usoAoVivo` em `settings.ps1`; ao salvar, `Sync-UsageRefresh` reavalia e manda o estado.
10. **Interface:** tipos em `messages.ts` e entradas em `remote.ts` (o mapa é exaustivo: o `tsc` acusa se faltar). `usageAutoRefresh` em `settings.ts` (padrão `true`, normaliza). `lib/usage-refresh.ts` com funções puras: `parseUsageRefreshState` e `refreshStatusText(state, now)`. `useUsage` guarda o estado e expõe `refreshNow()`.
11. **`settings-usage.tsx`, cartão da esquerda.** Troca o parágrafo longo de hoje (linhas 161–165) por:
    - `OptionRow` "Consultar o uso sozinho" (`data-setting="usage.autoRefresh"`), com o detalhe "A cada 30 min o notch pede o número ao Claude Code deste PC (não gasta cota). Pausa no Modo Jogo, em tela cheia, com anti-cheat aberto e com bateria fraca."
    - Botão "Atualizar agora" ("Consultando…" e desabilitado durante a consulta e por 60 s depois).
    - Linha de estado: "Última consulta há 12 min · próxima às 10:42" / "Pausada: Modo Jogo" (ou "tela cheia", "anti-cheat aberto", "bateria abaixo de 20%").
    - Erros: `login` "O Claude Code deste PC não está logado (rode claude no terminal e entre)"; `missing` "Claude Code não encontrado neste PC"; `signature` "O claude.exe achado não tem a assinatura da Anthropic"; `version` "Este Claude Code não consulta o uso sem abrir (atualize)"; `spent` "A consulta chamou o modelo e foi desligada por segurança"; `timeout`/`failed` "Falhou; tenta de novo às HH:mm".
    - "Consulta a conta logada no Claude Code deste PC" (importante no ThinkPad).
    - Com `loginEndsAt` a menos de 7 dias: "Login do Claude Code vence em X dias (rode claude auth login)".
    - Legível no tema claro e no escuro; **cabe e rola por dentro do cartão** (regra de 14/12: nada passa do fundo do painel).
12. **Opcional, recomendado:** `usage-forecast.ts` `'5h'.fresh` de 30 para **40 min**, ajustando o teste. Com consulta a cada 30 min, a previsão não cai para "desde o início da janela" no minuto antes da próxima.
13. **`CONTRATOS.md`:** §2.3 as duas mensagens; §3 na linha do `~/.claude.json`, "o host pode pedir ao `claude -p /usage` que regrave"; §5 `usoAoVivo`; §7 `usageRefresh` → `uso`; seção curta "Uso ao vivo" com argumentos, ambiente, regras da §4.5 e log.

## 5. Testes que a executora roda sozinha
- **`uso-ao-vivo.test.ps1`** (PowerShell 5.1). Usa `NOTCH_DATA_DIR` e `NOTCH_CLAUDE_JSON` temporários, `NOTCH_CHAT_EXE=node` e `NOTCH_CHAT_EXE_ARGS=claude-uso-falso.js`. O falso tem os modos `FAKE_USO_MODO=ok|login|travar|modelo|versao|naojson` e grava argv, cwd e as variáveis em `FAKE_CLAUDE_LOG`; o modo `ok` regrava o `.claude.json` falso com `cachedUsageUtilization`. Casos:
  - argumentos exatos;
  - tabela do gate (todas as linhas da §4.5, recuo, 6 h do login, parada em `version`/`spent`);
  - classificação dos resultados;
  - `ok` chega ao `Update-Usage` com `via: cache` e `atualizado` novo;
  - o falso viu `NOTCH_CHAT=1`, `DISABLE_AUTOUPDATER=1`, sem `CLAUDECODE` e com `CLAUDE_CODE_OAUTH_TOKEN` mantido;
  - `cwd` = `uso-consulta`;
  - `travar` com prazo de 2 s: o processo morre **e um processo node sentinela continua vivo**;
  - sentinela de texto no `result` e no stderr **não** aparece no `notch2.log`;
  - `Find-ClaudeUsageCli` com PATH falso (nativo vence o npm; acha o npm; o `Find-ClaudeCli` **continua sem achar o npm**, ou seja, `aiChat` não muda);
  - assinatura com o verificador trocado (`Valid` + Anthropic ok; `NotSigned` ou outro assinante → `signature`).
- **Host:** continuam passando `chat.test.ps1`, `uso-contas.test.ps1`, `capacidades-modulos.test.ps1` e `cs-bundle.test.ps1` (sem C# novo). Também `host-lint.ps1` e o parser de todos os `.ps1`. Conferir o BOM do arquivo novo e o fim de linha com `git ls-files --eol`. O `host-snapshot.ps1` não se aplica (a fase muda o host de propósito).
- **Interface (`notch2/ui`):** `npm run build`, `npm run lint`, `node --test tools/testes/*.test.mjs` (incluindo `uso-ao-vivo`, `uso-previsao` e `uso-contas`) e `npm run test:hooks`.
- **Prévia** `PREVIEW_SLOT=93` sem "ERRADO". Cenas: ok, consultando, pausada no Modo Jogo, erro de login, login vence em 3 dias, host sem a mensagem (bloco some), tudo em M e G.
- A executora **não** roda o `claude` de verdade nem mexe no notch real.

## 6. Roteiro no notch real (orquestradora)
1. Juntar, buildar, reabrir com `-Reabrir`. **A aba Chat não pode ter mudado no Avell.**
2. Ajustes › Claude › Uso da IA: bloco visível, chave ligada. "Atualizar agora" → em ~3 s, "via Claude Code · agora" com os mesmos % do `/usage` do terminal. Uma linha `Uso ao vivo: ok` no log.
3. Durante a consulta: nada no Agora, nenhum aviso "terminou", nenhuma linha nova no `hook.log`, nenhuma janela de terminal piscando. No Gerenciador de Tarefas, `claude.exe` aparece por ~3 s em "Abaixo do normal" e some.
4. Criar `modo-jogo.ativo` → "Pausada: Modo Jogo" e o botão recusa. Apagar → volta.
5. Vídeo em tela cheia por mais de 1 min com a consulta vencida → nenhuma consulta no log.
6. Anti-cheat: só se o Gustavo abrir o FACEIT. O resto está coberto pelos testes.
7. Deixar rodando o dia: linhas `ok` a cada 30 min ou mais, e a previsão da cota com "ritmo da última hora".
8. Cota: conferir o uso antes e depois de 3 cliques em "Atualizar agora". Nenhuma variação vinda das consultas.
9. Avell, entre 19 e 22/12: aparece "Login do Claude Code vence em X dias"; depois do vencimento, erro `login`; `claude auth login` → "Atualizar agora" volta a funcionar.
10. ThinkPad: acha o `claude.exe` nativo e a consulta funciona com a conta da empresa; o `cachedUsageUtilization`, que lá não existia, passa a existir; na bateria, consulta a cada 60 min. Se a versão de lá for antiga: erro `version`, sem gastar cota.

## 7. Riscos
- **Comportamento interno, sem documentação:** o `/usage` local no `-p`, a chave `cachedUsageUtilization` e o `credential_expires_at`. Uma versão nova pode mudar isso. Proteções: conferir `local_command` e `num_turns`/custo, e parar com `version`/`spent`. Se quebrar, o notch volta a ser o de hoje.
- **Pior caso de cota:** uma versão futura mandar `/usage` ao modelo. Seria uma única chamada haiku sem ferramentas, e a automática desliga sozinha (`spent`).
- **Login do Avell vence entre 19 e 22/12:** as consultas falham até o `claude auth login`. O notch avisa.
- **Endpoint de uso com 429:** pode responder 429 se consultado demais. O mínimo de 30 min, os 60 s do manual e o recuo cobrem.
- **Previsão:** sem o passo 12, a previsão da janela de 5 h pode oscilar por ~1 min antes de cada consulta.
- **ThinkPad:** se só o Claude Desktop estiver logado e o `claude` do terminal não, dá erro `login` com instrução. Não usar o `claude.exe` embutido no Desktop. A conta consultada é a que estiver logada lá (a da empresa).

## 8. Perguntas ao Gustavo (regra de 12/12: sem resposta, vale a recomendação)
1. Ajuste ligado por padrão? **Sim, nos dois PCs.** Não gasta cota; no ThinkPad consulta a conta da empresa que estiver logada lá.
2. Intervalo? **30 min na tomada, 60 min na bateria, sem consulta abaixo de 20 %.**
3. Aba Chat no Avell? **Não muda** (busca separada). Só liga se ele pedir (uma fase à parte).
4. Aviso de login vencendo? **Sim, só nos últimos 7 dias.** O login do Avell vence entre 19 e 22/12 (`claude auth login`).

## 9. Lições para o `CLAUDE.md` (a orquestradora registra ao juntar)
- `claude -p /usage --output-format json` roda o `/usage` local (`num_turns 0`, não gasta cota) e regrava o `cachedUsageUtilization`, no máximo 1 vez por minuto.
- `claude usage` (sem `-p`, com a saída redirecionada) vira **prompt e gasta cota**; no Git Bash, `/usage` vira caminho de pasta (usar PowerShell ou `MSYS_NO_PATHCONV=1`).
- `--safe-mode` desliga os hooks do notch.
