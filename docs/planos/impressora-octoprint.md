# Impressora 3D (OctoPrint) no notch

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano de 10/12/2026 (planejador, só leitura). Base: `main` em `524851e`. Sessão executora: `note-setup #29`, `PREVIEW_SLOT=42`. Fontes: `CLAUDE.md`, `NOTCH2.md`, `notch2/CONTRATOS.md` (§2, §3, §5, §6, §7, §8.3), `docs/planos/proximas-melhorias.md` §3, `docs/planos/dock-previa-miniaturas-selos.md` (formato) e `.claude/agents/executor.md`. Antes de codar, leia as lições do `CLAUDE.md`: BOM, C# 5, `[math]::Max` com `0.0`, variáveis sem diferença de maiúsculas, fim de linha, ComImport por CLSID e `Get-NetAdapter`. Decisões do Gustavo: "pode dale" (10/12), com as respostas recomendadas da §12.

## Resumo (uma tela)
O módulo **Impressora 3D** (`impressora` ↔ `printer`) consulta o OctoPrint da Ender 3 V3 SE e mostra o estado em **aba Note › Impressora**, uma tela interna igual à do Docker. Ela abre por um botão com um ponto colorido na fileira de atalhos do cartão Sistema. Mostra o estado, a % e o tempo restante, e a temperatura atual e o alvo do bico e da mesa. O botão **Esfriar tudo** só funciona com clique e confirmação.

Os avisos "Aquecida e parada há N min" e "Impressão terminou" usam a central de avisos que já existe (`pushNotice`, com ponto no sino). Fora do Modo Jogo, também aparecem por 15 s na tela com som, como a bateria baixa: um cartão no Modo Notch, ou um trecho ao lado do Neko no Modo Dock. No Modo Jogo vão só para a central.

O host faz HTTP num **C# próprio (`printer.cs`) numa thread de fundo**. Motivo: no .NET Framework o `HttpClient`/`BeginGetResponse` resolve o DNS na thread que chama, e o `octoprint.local` fora de casa travaria a interface. A chave fica só no host. A interface recebe `hasKey: true/false` e nada mais.

| Fase | O que entrega | Host? | Tamanho | Roda junto com |
| :--- | :--- | :--- | :--- | :--- |
| **#29 Impressora** | módulo, card, avisos, Esfriar tudo, servidor falso e testes | sim (2 arquivos novos + poucas linhas em 4 compartilhados) | M/L (~600 host + ~700 interface + testes) | #30 "botão do meio e prévia no Modo Notch" (só interface, conflitos na §8) |
| Linux (depois, não agora) | `linux/printer.js` com o mesmo contrato | sim (Linux) | S/M | — |

## 0. O que existe hoje (conferido no código)
- **HTTP no host:** só a agenda faz HTTP. Em `agenda.ps1:96-104` ela cria um `HttpClient` (timeout de 30 s) e chama `GetByteArrayAsync` **na thread da interface** (`:141`). Um `DispatcherTimer` de 500 ms confere `IsCompleted` (`:179-185`). Não manda cabeçalho próprio nem lê status HTTP, e o DNS fica na thread da interface. Não serve de modelo para o OctoPrint.
- **Módulo com config na máquina:** o `work.ps1` é o padrão a imitar. Tem constantes `$WORK_*` (`:15-33`), estado `$script:work*` (`:35-52`), funções puras testáveis (`:54+`), `Test-WorkOnline` com `NetworkInterface` (`:292`), cópia pela área de transferência no host (`Set-WorkClipboard`, `:713`, porque a janela NOACTIVATE não usa `navigator.clipboard`) e "só manda se mudou" (`$script:workLastJson`).
- **Entrada do host (`notch2.ps1`):** os módulos são carregados com `.` (o último é `work.ps1`, `:187`). A lista de mensagens fica no comentário de `:189-203`. `Invoke-UiMessage` barra mensagem de módulo desligado (`Test-ModuleBlocked`, `:206`) e roteia `work*` por `Invoke-WorkAction` (`:244`). O `ready` (`:208`) chama `Send-Capabilities` e `Sync-NotchModules -Force`. O `Add_Closed` (`:321`) para tudo.
- **Módulos (`modules.ps1`):** `$MODULE_MESSAGES` (`:13-23`), `Set-NotchModule` (o caso `trabalho` em `:117-121` liga a agenda e manda o estado quando a interface está pronta) e `Sync-NotchModules` (`:127-135`). As chaves ficam em `settings-extra.ps1:151-152` (`$MODULE_KEYS`, `$MODULE_UI`; hoje são 12).
- **Capacidades (`capabilities.ps1`):** `$CAPABILITY_DETECTORS` (`:58-79`) e `$MODULE_CAPABILITY` (`:82`). Os detectores rodam **uma vez e ficam em cache** (`:84-95`). O teste conta **20 chaves** (`testes/capacidades-modulos.test.ps1:52`) e falsifica as funções dos módulos (`:33-36`).
- **Som:** `Invoke-NotchSound` (`audio.ps1:117-118`) já fica mudo com o som desligado ou no Modo Jogo.
- **Vigia de arquivo:** `Notch2.FolderWatch(path, filter, subfolders, dispatcher, action)` (`watchers.cs:12`) junta vários avisos em um, ~80 ms depois. `Send-ToUi` serializa com `-Depth 5` (`window.ps1:100-101`).
- **Central de avisos:** `lib/notices.ts`, com `NoticeSource` em `:4` e `pushNotice` em `:54`, guardada no localStorage com no máximo 30. O ponto de "não lido" aparece no sino do painel (`notch.tsx:1046`) e no sino do dock (`dock-bar.tsx:194-197`). `Record<NoticeSource,…>` existe em `notices-view.tsx:12-13` e `day-context.ts:83`, e o `day-context.ts:140` tira só `work` do contexto do Chat.
- **Aviso na tela:** a bateria faz `pushNotice`, som `attention` e mostra o cartão por 12 s (`use-accessories.ts:26-32`). O uso da IA no Modo Jogo **só vai para a central** (`use-usage-alerts.ts:94` e `:108`). A superfície fica em `lib/surface.ts`: `CardKind` (`:8`), `DockNoticeKind` (`:10`), `resolveCard` (`:56-73`, no Modo Dock retorna em `:68` antes de bateria e uso, que viram trecho ao lado do Neko em `resolveDockNotice`, `:75-83`).
- **`notch.tsx`:** `Mode` (`:88`), `SIZES` (`:105-122`), `NO_AUTO_OPEN` (`:125`), `noteRequest` só com `'background'` (`:194`), `surfaceInput` (`:340-363`), cadeia do `dockNotice` (`:385-396`), `useWork` e `useWorkNotices` (`:403-404`), `panelView` → `setNoteRequest` (`:672-679`), `dismissDockNotice` (`:827-836`), cartões de aviso (`:1004-1006`), `<NoteTab …>` (`:1077`), `<DockNotice onOpen>` (`:1123-1131`).
- **Aba Note:** `note-tab.tsx` tem as telas internas (`NoteView`, `:29`), o pedido de abrir tela ligado a `canBackground` (`:37-47`) e o Docker por módulo e capacidade (`:48-57`). O `device-panel.tsx` tem a fileira de atalhos do `SystemCard` (`:363-399`), com até 8 botões no Avell.
- **Ajustes › Módulos:** `settings-modules.tsx` lista `MODULES` sozinho, com linhas de **19 px** e o comentário "as 12 cabem no cartão" (`:9`, `:35`). Os tipos ficam em `settings.ts:110-111` e `:185`, e a lista em `modules.ts:22-115`.
- **Destinos do painel:** `lib/shell.ts`, com `PanelTarget` (`:12`), `NOTHING` (`:32`) e `background` → aba Note (`:46`). `tools/testes/shell.test.mjs:9` compara o `PanelView` inteiro.
- **Linux:** `linux/capabilities.js:27,33` manda `false` explícito para o que só existe no Windows, e `linux/testes/misc.test.js:17` confere a lista.
- **Lint do host:** `testes/host-lint.ps1` confere BOM, parser, ordem de carga e variáveis de topo repetidas entre arquivos. Com `-Base`, a sequência de `Add-Type` tem de ser igual (aqui a diferença é esperada: `printer.cs`).

## 1. Objetivo e fora de escopo
**Objetivo:** ver no notch se a impressora está pronta, imprimindo, pausada, com erro ou desconectada, com %, tempo restante e temperaturas. Ser avisado quando ela fica aquecida sem imprimir por mais de 15 min e quando a impressão termina. Poder esfriar tudo com um clique confirmado.

**Fora:** câmera; iniciar, pausar, retomar ou cancelar impressão; GCODE livre e qualquer comando além de `target` com 0; aviso de erro ou impressão cancelada (a tela mostra, mas sem aviso); chip com % no notch fechado; várias impressoras; HTTPS com certificado próprio (a validação continua ligada, e certificado inválido dá erro `tls`); host Linux (só `printer: false`); mexer em `agenda.ps1`, `work.ps1`, `dock*` e `surface` além do indicado.

## 2. Comportamento
| Situação | O que acontece |
| :--- | :--- |
| Sem `octoprint.json` | Nenhuma chamada de rede. Note › Impressora mostra **"Configurar a impressora"**: caminho do arquivo, modelo, "Copiar modelo" e "Abrir pasta". O botão da aba Note fica cinza |
| Arquivo com JSON inválido, `url` inválida ou sem `apiKey` | Mesma tela, com o motivo ("O arquivo não é JSON válido", "O endereço não vale…", "Falta a chave…"). Nada de rede. O conteúdo do arquivo nunca aparece |
| Arquivo criado ou alterado | O host relê em ~1 s (`FolderWatch`), zera o estado e consulta. Mostra "Conectando ao OctoPrint…" |
| Leitura ok | Estado em português (Pronta, Imprimindo, Pausada, Erro…; o texto original do OctoPrint fica na dica), % e "falta 1 h 02 min" (imprimindo ou pausada), arquivo, bico `209,8° → 210°`, mesa `59,9° → 60°`, "Atualizado há N s" e a versão do OctoPrint |
| 403 ou 401 | "Chave recusada (403). Confira a apiKey no arquivo." Continua tentando a cada 60 s, mesmo com a tela aberta. Ao corrigir o arquivo, relê na hora |
| 409 em `/api/printer` | "Impressora desligada ou sem conexão com o OctoPrint" (o OctoPrint respondeu) |
| Sem resposta | "Sem resposta do OctoPrint" com o motivo: não respondeu em 3 s, nome não encontrado (fora de casa?), conexão recusada, redirecionou (não sigo), resposta que não parece do OctoPrint, sem rede. Mostra a última leitura boa |
| Endereço principal falha e há `urlReserva` | A próxima leitura (2 s depois) vai pela reserva. Fica no endereço que respondeu por último. Uma linha de log por troca |
| Alvo do bico ou da mesa > 0, sem imprimir (Pronta, Erro, outro ou **Pausada**), por ≥ `avisoMin` (padrão 15) | Aviso **uma vez por episódio**: "Ender 3 V3 SE aquecida e parada há 15 min" (pausada: "pausada e aquecida"), texto "bico 210° · mesa 60°". Faixa âmbar na tela com os minutos ao vivo |
| Fim do episódio | Os dois alvos em 0, começou a imprimir, ou 409 (impressora desligada). Sem resposta **não** encerra o episódio |
| Imprimindo ou pausada → Pronta com % ≥ 99,5 | Aviso "Ender 3 V3 SE: impressão terminou", texto "em 2 h 14 min". Cancelada (% < 99,5): sem aviso |
| Aviso fora do Modo Jogo | Central + som (`attention` para aquecida, `done` para terminou) + cartão de 15 s no Modo Notch ou trecho ao lado do Neko no Dock. "Ver" abre Note › Impressora e × dispensa. **Sem botão de esfriar no aviso** |
| Aviso no Modo Jogo | Só central (o ponto no sino). Ao sair do jogo, se a impressora ainda estiver aquecida e parada, o cartão aparece uma vez |
| Interface recarregada ou reiniciada | O host guarda o último aviso (`notice.id`). A interface lembra os ids vistos (localStorage) e não repete. Host reiniciado com a impressora quente: novo episódio, aviso depois de mais 15 min |
| Esfriar tudo | Clique → linha de confirmação "Zerar o alvo do bico e da mesa?" [Esfriar] [Cancelar], que se cancela sozinha em 6 s. Na pausada, avisa "a impressão pausada pode estragar". Imprimindo: botão desligado ("Não dá para esfriar imprimindo") e o host recusa. Os dois alvos já em 0: desligado. Depois: "Esfriando…" → "Alvos zerados" e releitura na hora |
| Tela aberta | Consulta a cada 5 s (estados ok, desconectada ou conectando). Senão, a cada 60 s |
| Modo Jogo e tela cheia | Continua a cada 60 s (só leitura, thread de fundo). A justificativa está na §3.4 |
| Módulo desligado em Ajustes › Módulos | Para timers e vigia, abandona a leitura em andamento, manda `printer` com `status: 'off'`, ignora `printer*` e some o botão |
| Linux | Capacidade `printer: false`: módulo "Indisponível" e nenhum botão |

## 3. Decisões (com o código)

### 3.1 Onde o card mora: aba Note › Impressora
- **Aba nova (não):** já são 7 abas (`notch.tsx:93-101`) e com todas o rótulo fica abreviado ("Trab.", na cena `trabalho.mjs`). A impressora é um aparelho, não um fluxo de trabalho.
- **Aba Agora (não):** o layout dela fica dentro do `notch.tsx` (`:1081+`), justo o arquivo que a sessão paralela mexe.
- **Ajustes (não):** é estado ao vivo, não configuração.
- **Note › Impressora (sim):** igual ao Docker, que também é aparelho e tela interna (`note-tab.tsx:29,57`). Fica em `note-tab.tsx` e `device-panel.tsx`, que a sessão do dock não toca. A entrada é um botão `Printer` na fileira de atalhos (`device-panel.tsx:388-398`, ao lado do Docker), com ponto colorido: âmbar = aquecida e parada; azul = imprimindo; vermelho = erro ou chave recusada; sem ponto = pronta; ícone apagado = falta configurar. O botão aparece sempre que o módulo está ligado, inclusive sem arquivo, porque é o caminho até "Configurar".

### 3.2 Como o aviso aparece: central + cartão curto
A central sozinha não basta: no Modo Notch fechado não existe ponto de não lido (só no sino do painel e do dock), e o aviso de "aquecida" é de segurança. O plano copia o padrão da bateria (`use-accessories.ts`) com as regras do uso da IA para o Modo Jogo (`use-usage-alerts.ts:94`).

O cartão novo `printer` entra em `surface.ts` como **o de menor prioridade entre os avisos**: linha logo antes do `return null` final de `resolveCard`, e o mesmo em `resolveDockNotice`. Com isso, no Modo Dock ele vira trecho ao lado do Neko, como bateria, uso e resumo. A linha fica longe da linha `if (dock) …` (`:68`), que a sessão paralela deve mudar.

O cartão não tem ação que mude a impressora. Cartão que aparece sozinho leva clique acidental (por isso existe o `CARD_ARM_MS`), então o "Esfriar" fica só na tela, com confirmação. `'printer'` entra no `NO_AUTO_OPEN`: tem botão, então passar o mouse não abre o painel por cima.

### 3.3 HTTP sem travar no PowerShell 5.1 com SAC
- `Invoke-RestMethod` bloqueia a thread da interface: descartado.
- `HttpClient.SendAsync` do .NET Framework vai pelo `HttpWebRequest.BeginGetResponse`, que **resolve o DNS (e o proxy) de forma síncrona na thread que chama**. Com `octoprint.local` fora de casa, o mDNS/LLMNR leva segundos, e um `HttpWebRequest` pode levar até 15 s só no DNS (o `Timeout` não cobre o DNS). A agenda só não sofre porque o Google resolve rápido.
- **Decisão:** um `printer.cs` (C# 5, `Add-Type` em memória, que passa no SAC, como os outros `.cs`).
  - Uma thread de fundo própria (`Task` com `LongRunning`) faz as chamadas em sequência com `HttpWebRequest` síncrono: `Timeout` e `ReadWriteTimeout` de 3000 ms, `Proxy = null` (sem atraso de WPAD), `AllowAutoRedirect = false` (a chave nunca vai para outro endereço), `ServicePoint.Expect100Continue = false` e corpo lido até 256 KB.
  - O PowerShell só confere `IsCompleted` num `DispatcherTimer` de 200 ms, que fica ligado **só com leitura em andamento** (como o `agendaPoll`).
  - Vigia: passou de `3000 × chamadas + 1000` ms, a leitura vale como `timeout` e `Job.Abort()` é chamado. **Nunca mais de uma leitura viva:** se a abandonada ainda não terminou (DNS preso), o ciclo seguinte é pulado.
  - O C# **nunca** devolve texto de exceção, só o tipo do erro (`dns`, `refused`, `timeout`, `tls`, `redirect`, `tooLarge`, `network`). A mensagem do `WebException` pode trazer endereço e o log não leva nada disso.
  - Nada de `async`/`await`, nem `?.`, `$""`, `out var` ou `nameof` (C# 5).
- **Por chamada:** 3 s (`NOTCH_PRINTER_TIMEOUT_MS`, só para teste, de 200 a 10000).

### 3.4 Cadência e estado do aviso no host
- **Timer `$printerTimer`:** 60 s. Com `printerWatch on` e estado `ok`, `disconnected` ou `connecting`: 5 s. Chave recusada, sem resposta e sem configuração ficam em 60 s mesmo com a tela aberta (o `FolderWatch` cobre a correção do arquivo). Primeira leitura 5 s depois de o módulo ligar. `printerAction refresh` ignora pedido com leitura em andamento ou feita há menos de 2 s.
- **Rodada:** `GET /api/printer?exclude=sd` + `GET /api/job`. Antes vem um `GET /api/version` quando a versão é desconhecida (primeira leitura, troca de arquivo, depois de erro). O C# para a sequência na primeira sem resposta, em 401/403 e em redirecionamento.
- **Modo Jogo e tela cheia não pausam.** É uma requisição pequena na LAN por minuto, numa thread de fundo: o custo no PowerShell é um tique a cada 60 s. O valor do aviso é maior justamente jogando (esquecer a mesa quente). Os avisos nesse período ficam só na central e o som já fica mudo (`audio.ps1:118`). Isso difere do `work.ps1`, que pausa, e está documentado.
- **Estado do aviso no host** (`$script:printerTracker`, só na memória): campos `hotSince` (UTC da primeira leitura quente e parada), `hotNotified` e `lastPhase` (só muda com leitura ok). Função pura `Step-PrinterTracker($tracker, $read, [datetime]$now, [int]$hotMinutes)`, que devolve `@{ tracker; notice }`. O `notice` fica no estado e vai em toda mensagem `printer` até ser trocado, com id estável `hotIdle:<hotSince ISO>` ou `finished:<at ISO>`. A interface guarda os últimos 20 ids vistos em `localStorage['notch.printer.seen']` e o cartão só aparece se o aviso tiver menos de 10 min. Resultado: o aviso não se repete a cada leitura nem ao recarregar a interface, e funciona com o painel fechado, porque é o host que decide.

### 3.5 Módulo, capacidade e interruptor
- **O interruptor em Ajustes é o 13º módulo**, `impressora` ↔ `printer`, padrão ligado. Assim ele herda o que os módulos já resolvem: `Test-ModuleBlocked`, `Sync-NotchModules` no `ready` e ao mudar, a linha na página Módulos e a busca. Ligado e sem arquivo = sem rede (§2).
- **Capacidade `printer`:** Windows: tipo `Notch2.Printer.Http` carregado. **Não** depende do arquivo: os detectores rodam uma vez e ficam em cache (`capabilities.ps1:84-95`), então criar o arquivo depois não mudaria nada sem reiniciar, e o "Configurar" precisa existir justamente sem o arquivo. Linux: `false` explícito. `$MODULE_CAPABILITY.impressora = 'printer'`.

### 3.6 Segurança da chave
- **Leitura:** o host lê `octoprint.json` (máx. 4 KB) e guarda a chave só em `$script:printerConfig.key`.
- **Envio:** `Send-Printer` monta a mensagem **campo a campo** a partir de uma lista fixa, nunca a partir do objeto de config. A interface recebe `hasKey`.
- **Log:** só status, tipo de erro, código HTTP, ms, "endereço principal/reserva" e a fase em inglês do enum. Nunca a URL, o nome do arquivo impresso, o corpo da resposta ou mensagem de exceção.
- **Chave e modelo:** placeholder (`COLE_…`) não vale como chave: o modelo usa `"apiKey": ""`. O IP real do Tailscale **não entra no repositório**: o modelo usa `100.x.y.z`.
- **Ações:** só `cool` muda a impressora, e precisa de `confirm: true` literal. Os corpos são fixos no host: tool `{"command":"target","targets":{"tool0":0}}` e bed `{"command":"target","target":0}`.

## 4. Contratos novos (`notch2/CONTRATOS.md` e `ui/src/contracts/`)
| Item | Onde | Formato |
| :--- | :--- | :--- |
| `printer` H->U | §2.10 nova "Impressora 3D (OctoPrint)" | `({ type: 'printer' } & PrinterState)`. Mandada pelo `Sync-NotchModules` (ready, ligar e desligar) e a cada mudança, **só se o JSON mudou** |
| `printerWatch` U->H | §2.10 | `{ on: boolean }`: a tela Note › Impressora apareceu ou sumiu. Com `on`, leitura de mais de 5 s vence na hora |
| `printerAction` U->H | §2.10 | `{ action: 'cool'; confirm: true }` \| `{ action: 'refresh' }` \| `{ action: 'copyTemplate' }`. Fora da lista (`-cin`): ignorada. `cool` sem `confirm === true`, sem `status: 'ok'`, com outra ação rodando ou imprimindo: `action.state = 'error'` com `refused` / `busy` / `printing` / `offline` e **nenhuma requisição**. "Abrir pasta" usa o `maintenance { action: 'openData' }` que já existe |
| `octoprint.json` | §3 (linha nova) + `contracts/files.ts` `RawPrinterConfig` | escrito só pela pessoa; host lê; nunca no repositório (detalhe abaixo) |
| `modulos.impressora` ↔ `modules.printer` | §5 (12 → **13 chaves**) e §7 (linha nova) | booleano, padrão ligado. Desligar: `Stop-Printer`, manda `printer` com `status: 'off'`, ignora `printerWatch`/`printerAction`, some o botão e a tela |
| capacidade `printer` | §6 (linha nova), §8.3 | Windows: tipo `Notch2.Printer.Http`. Sem ela: módulo "Indisponível". Linux: `false` |
| `NoticeSource` `'printer'` | `lib/notices.ts` (localStorage) | entra no contexto do Chat como "Impressora" (sem nome de arquivo, então não tem dado sensível) |

```ts
// ui/src/lib/printer.ts (tipos re-exportados no messages.ts)
export type PrinterStatus = 'off' | 'unconfigured' | 'connecting' | 'ok' | 'disconnected' | 'auth' | 'unreachable'
export type PrinterConfigError = 'json' | 'url' | 'key' | 'tooBig' | null      // null com 'unconfigured' = arquivo não existe
export type PrinterNetError = 'offline' | 'timeout' | 'dns' | 'refused' | 'tls' | 'redirect' | 'badResponse' | 'tooLarge' | 'network' | null
export type PrinterPhase = 'operational' | 'printing' | 'paused' | 'error' | 'other'
export interface PrinterTemp { actual: number | null; target: number | null }   // °C, 1 casa, finito entre -50 e 500
export interface PrinterNotice { id: string; kind: 'hotIdle' | 'finished'; at: string; paused: boolean; minutes: number | null; printTime: number | null; tool: number | null; bed: number | null }
export interface PrinterAction { kind: 'cool'; state: 'running' | 'ok' | 'error'; error: 'refused' | 'busy' | 'printing' | 'offline' | 'auth' | 'timeout' | 'network' | 'failed' | null; at: string }
export interface PrinterState {
  status: PrinterStatus; name: string; configPath: string; template: string | null /* só em unconfigured */
  configError: PrinterConfigError; hasKey: boolean; hasFallback: boolean; endpoint: 'primary' | 'fallback' | null
  netError: PrinterNetError; version: string | null /* até 40 */
  phase: PrinterPhase | null; stateText: string | null /* até 80, sem controle */
  progress: number | null /* 0–100 */; timeLeft: number | null /* s */; printTime: number | null /* s */; file: string | null /* até 80; nunca no log */
  tool: PrinterTemp; bed: PrinterTemp; hotSince: string | null; hotMinutes: number
  updatedAt: string | null; checking: boolean; action: PrinterAction | null; notice: PrinterNotice | null
}
```

**Fases:** `error` ou (`closedOrError` e não `operational`) → `error`; `pausing`/`paused` → `paused`; `printing`/`cancelling`/`finishing` → `printing`; `operational`/`ready` → `operational`; o resto → `other`.

**`octoprint.json`** (`%LOCALAPPDATA%\gustavo-notch\octoprint.json`; com `NOTCH_DATA_DIR`, nessa pasta). Modelo que o host guarda (`$PRINTER_TEMPLATE`) e manda em `template`:
```json
{
  "url": "http://octoprint.local:5000",
  "urlReserva": "http://100.x.y.z:5000",
  "apiKey": "",
  "nome": "Ender 3 V3 SE",
  "avisoMin": 15
}
```
- **`url`** (obrigatório) e **`urlReserva`** (opcional): `http`/`https` absoluto, host presente, sem usuário na URL, sem `?` e sem `#`, até 200. O caminho é permitido (proxy) e a barra final sai. Qualquer um inválido dá `configError: 'url'`.
- **`apiKey`:** depois do `Trim`, `^[A-Za-z0-9_-]{16,128}$`. Vazio ou inválido dá `'key'` (e `hasKey: false`).
- **`nome`:** até 30, sem caracteres de controle. Padrão "Impressora 3D".
- **`avisoMin`:** inteiro de 1 a 240 (fora do intervalo fica encostado no limite). Padrão 15.
- Arquivo acima de 4 KB: `'tooBig'`. JSON ilegível: `'json'`. Outras chaves são ignoradas. Aceita BOM.

## 5. Host: arquivos e passos (na ordem)
1. **`host/printer.cs`** (novo, C# 5, namespace `Notch2.Printer`, sem COM):
   ```csharp
   public sealed class Call  { public string Method; public string Path; public string Body; }
   public sealed class Reply { public int Status; public string Body; public string Error; public long Ms; } // Status 0 = sem resposta; Error: null|timeout|dns|refused|tls|redirect|tooLarge|network|skipped
   public sealed class Job   { public Task<Reply[]> Task; public DateTime StartedUtc; public void Abort(); }   // Abort: aborta a requisição corrente
   public static class Http  { public const int MaxBytes = 262144;
       public static Job Start(string baseUrl, string apiKey, Call[] calls, int timeoutMs); }
   ```
   - Mapa do `WebExceptionStatus`: `NameResolutionFailure` → `dns`; `ConnectFailure` → `refused`; `Timeout`/`RequestCanceled` → `timeout`; `TrustFailure`/`SecureChannelFailure` → `tls`; `ProtocolError` → `Status` e corpo (até o teto); o resto → `network`.
   - 3xx → `Error = "redirect"`. Corpo acima do teto → `tooLarge`.
   - Depois de uma sem resposta, 401, 403 ou `redirect`, as chamadas seguintes ficam `skipped`.
   - `catch` geral: a `Task` nunca falha.
2. **`host/printer.ps1`** (novo, **BOM**, cabeçalho "Usa / Expõe / Mensagens" como o `work.ps1`; carregado **depois do `work.ps1`**):
   - `try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'printer.cs'))) } catch { Write-NotchLog "Impressora (compilar): $($_.Exception.GetType().Name)" }`;
   - constantes `$PRINTER_CONFIG`, `$PRINTER_TEMPLATE`, `$PRINTER_TIMEOUT_MS`, `$PRINTER_SLOW_S = 60`, `$PRINTER_FAST_S = 5`, `$PRINTER_FIRST_S = 5`, `$PRINTER_FINISH_MIN = 99.5`, `$PRINTER_FRESH_MIN = 10`, `$PRINTER_ACTIONS = 'cool','refresh','copyTemplate'`, `$PRINTER_COOL_CALLS`;
   - estado `$script:printer*`: `Config`, `ConfigStamp`, `Job`, `JobKind` (`read`/`cool`), `CoolPending`, `Watched`, `State`, `Tracker`, `LastJson`, `LogKey`, `Version`, `Endpoint`, `FlipDone`, `Watch`. **Locais com nomes que não existem no topo** (ex.: `$cfgRaw`, `$replyList`, `$nowUtc`);
   - **puras:** `ConvertTo-PrinterUrl`, `Test-PrinterKey`, `Read-PrinterConfig([string]$path)` (devolve `@{ state = missing|invalid|ok; error; urls; key; name; hotMinutes }`), `Get-PrinterNumber($v, $min, $max)` (só `ValueType` finito, sem bool, arredonda 1 casa; nunca manda NaN, que quebra o `ConvertTo-Json`), `ConvertTo-PrinterText($v, $max)`, `Get-PrinterPhase($flags)`, `ConvertFrom-PrinterReplies($replies, [bool]$withVersion)` (devolve `@{ status; netError; version; phase; stateText; tool; bed; progress; timeLeft; printTime; file }`; JSON inválido dá `badResponse`), `Step-PrinterTracker` (§3.4) e `Get-PrinterInterval($status, [bool]$watched)`;
   - **ciclo:** `Start-PrinterRead` sai cedo se o módulo estiver desligado, a config não estiver ok, houver job vivo ou estiver sem rede; neste último caso marca `unreachable/offline`. `Step-PrinterPoll` tem o vigia de tempo e chama `Complete-PrinterRead` ou `Complete-PrinterCool`. `Complete-PrinterRead` aplica a reserva (vira o endpoint uma vez por rodada e agenda 2 s), o tracker, o log por mudança (`Write-PrinterLog` compara `$script:printerLogKey` = status|netError|endpoint|phase) e `Send-Printer`. `Invoke-PrinterTick` e `Update-PrinterConfig` (pelo `FolderWatch` e pelo tique: compara a data de gravação);
   - **mensagem:** `Send-Printer([switch]$Force)` faz a montagem campo a campo e só manda se o JSON mudou;
   - **ações:** `Invoke-PrinterAction($msg)` trata `printerWatch` e `printerAction` com a validação da §4. `cool` com leitura em andamento vira `CoolPending` e sai quando ela termina. `copyTemplate` usa `[System.Windows.Clipboard]::SetText` com `try` e log só do tipo da exceção;
   - **vida:** `Start-PrinterSchedule` (cria `$printerTimer`, `$printerPoll` e o `FolderWatch($DATA,'octoprint.json')` se faltar, zera `Watched`, agenda a primeira leitura e lê a config) e `Stop-Printer` (para os timers, `Dispose` do vigia, `Job.Abort()`, zera estado e tracker);
   - **log** (uma linha por mudança): "Impressora: conectada (OctoPrint 2.0.1, endereço principal)", "Impressora: sem resposta (dns, endereço principal)", "Impressora: chave recusada (403)", "Impressora: impressora desligada ou sem conexão (409)", "Impressora: printing → operational", "Impressora: aviso aquecida e parada (15 min)", "Impressora: esfriar tudo ok (204/204)" / "falhou (409/skipped)", "Impressora: config inválida (url)", "Impressora: usando o endereço reserva".
3. **`host/notch2.ps1`** (só o mínimo): `. (Join-Path $PSScriptRoot 'printer.ps1')   # Impressora 3D: OctoPrint (estado, avisos, esfriar)` depois do `work.ps1`; no `switch`: `{ $_ -in 'printerWatch', 'printerAction' } { Invoke-PrinterAction $msg }`; `printerWatch | printerAction` no comentário de mensagens; `Stop-Printer` no `Add_Closed`. O `ready` não muda: o `Sync-NotchModules -Force` já chama o `Set-NotchModule`.
4. **`host/modules.ps1`**: `printerWatch = 'impressora'; printerAction = 'impressora'` no `$MODULE_MESSAGES`. Caso `'impressora' { if ($on) { Start-PrinterSchedule; if ($script:uiReady) { Send-Printer -Force } } else { Stop-Printer; if ($script:uiReady) { Send-Printer -Force } } }`. Comentário do cabeçalho com "impressora".
5. **`host/capabilities.ps1`**: `printer = { [bool]('Notch2.Printer.Http' -as [type]) }` e `$MODULE_CAPABILITY` com `impressora = 'printer'`.
6. **`host/settings-extra.ps1`**: `'impressora'` no fim de `$MODULE_KEYS` e `impressora = 'printer'` no `$MODULE_UI`.
7. **`host/testes/fakes/octoprint-falso.js`** (novo, Node puro): escuta em `127.0.0.1:0` e imprime `{"port":N}` na primeira linha; chave esperada `OCTO_FALSO_CHAVE`, padrão `CHAVE-FALSA-TESTE-0123456789abcdef` (sem chave ou com chave errada: 403); **cenários** (`POST /__falso/cenario {cenario}`): `operational`, `hot-idle` (210/60), `printing` (42,5%, 3720 s, arquivo com acento), `paused`, `finished` (100%, 8040 s, alvos 0), `error`, `off` (409 em `/api/printer`, `/api/job` com "Offline"), `slow` (atraso de 2 s), `bad-json` (HTML), `huge` (300 KB), `redirect` (302), `auth-401`; `POST /api/printer/tool|bed` com o corpo exato → 204 e zera o alvo (outro corpo → 400; outro POST → 404); `GET /__falso/registro` devolve `[{ method, path, keyOk, body }]`, **nunca o valor do cabeçalho**; `POST /__falso/limpar`.
8. **`host/testes/impressora.test.ps1`** (novo, BOM, padrão do `trabalho.test.ps1`): `$DATA` temporário, `Send-ToUi`/`Write-NotchLog` falsos, `NOTCH_PRINTER_TIMEOUT_MS=800`; o servidor falso sobe com o `node` do PATH (sem Node: falha com mensagem clara) e é encerrado no `finally`; o laço `Wait-Printer` chama `Step-PrinterPoll` (o timer não roda sem dispatcher); casos na §9.
9. **`host/testes/capacidades-modulos.test.ps1`**: 20 → **21** chaves; `Start-PrinterSchedule`, `Stop-Printer` e `Send-Printer` na lista de falsas (`:33-36`); módulo `impressora` (lista, `printer`, capacidade); mensagens bloqueadas com o módulo desligado; ida e volta `modulos.impressora` ↔ `modules.printer`; sync `-Force`; a lista da `:197` ganha `'impressora'`.
10. **`CONTRATOS.md`**: §2.10 (as 3 mensagens, cadência, regras da chave, erros), §3 (`octoprint.json`), §5 (13 chaves), §6 (`printer`), §7 (linha `impressora`), §8.3 (`printer` falsa) e §8.7 (linha "Impressora 3D: plano no Linux").

## 6. Interface: arquivos e passos
1. **`ui/src/lib/printer.ts`** (novo, puro): tipos da §4 e `EMPTY_PRINTER` (`status: 'off'`); `parsePrinterMessage(raw)`, defensivo (lixo vira `EMPTY`, status desconhecido vira `unreachable` e número inválido vira `null`); rótulos `phaseLabel(phase, stateText)` (Pronta / Imprimindo / Pausada / Erro / Desconectada / Pausando / Cancelando / Finalizando, senão o texto), `formatDuration(s)` ("1 h 02 min", "12 min", "menos de 1 min") e `formatTemp(t)` ("209,8° → 210°", "–"); estado `hotMinutes(hotSince, now)`, `printerDot(state)` (`{ color, label }` ou `null`) e `canCool(state)` (ok, fase ≠ printing, algum alvo > 0); textos `netErrorText`, `configErrorText`, `noticeTitle(notice, name)` e `noticeText(notice)`; avisos `shouldPeek(notice, nowMs, game)` (com menos de 10 min e fora do jogo) e `rememberSeen(ids, id)` (últimos 20).
2. **`ui/src/hooks/use-printer.ts`** (novo; no nível do `notch.tsx`, como `useAccessories`): assinatura `usePrinter(enabled, game)`; estado pela mensagem `printer`; efeito do `notice`: id novo → `rememberSeen` + `pushNotice({ source: 'printer', priority: hotIdle ? 'high' : 'normal', color: hotIdle ? '#FCD34D' : '#4ADE80' })`. Fora do jogo e recente: `send({ type: 'sound', kind: hotIdle ? 'attention' : 'done' })` e `alert` por 15 s. No jogo: `pending`, que ao sair do jogo aparece se ainda valer (quente: `hotSince !== null`; terminou: recente). Ações: `watch(on)`, `refresh()`, `cool()` (manda `{ action: 'cool', confirm: true }`), `copyTemplate()` e `openFolder()` (`maintenance openData`). Devolve `{ state: enabled ? state : EMPTY_PRINTER, alert: enabled && !game ? alert : null, dismiss, actions }`.
3. **`ui/src/components/printer-view.tsx`** (novo, tela Note › Impressora): cabeçalho "‹ Impressora", subtítulo (nome · OctoPrint x.y · endereço) e botão Atualizar; telas de estado (§2), como o `Notice` do Docker; ok: dois cartões (Estado | Temperaturas), faixa âmbar de aquecida, linha de confirmação do Esfriar (cancela em 6 s; some ao desmontar) e "Atualizado há N s" (`useNow(1000)` só com a tela aberta); Configurar: caminho em `font-mono` com `break-all`, modelo num `<pre>` rolável e os botões Copiar modelo e Abrir pasta; `useEffect` manda `printerWatch on` ao montar e `off` ao desmontar.
4. **`ui/src/components/printer-peek.tsx`** (novo): `PrinterPeek({ notice, name, onOpen, onClose })`, com `Flame` âmbar ou `CircleCheck` verde, título truncado, temperaturas, [Ver] e ×.
5. **Arquivos compartilhados, só o mínimo:**
   - **contratos e tipos:** `contracts/messages.ts`: `printer`, `printerWatch` e `printerAction`; `contracts/files.ts`: `RawPrinterConfig`, com comentário "a interface nunca recebe este arquivo"; `lib/capabilities.ts`: `'printer'`; `lib/settings.ts`: `ModuleId`, `MODULE_IDS` e o padrão `printer: true`.
   - **módulos e busca:** `lib/modules.ts`: entrada `{ id: 'printer', label: 'Impressora 3D', icon: Printer, detail: 'OctoPrint: estado, temperaturas e avisos', off: 'Desligado: o notch para de consultar o OctoPrint; somem a tela Impressora e os avisos.', capability: 'printer', missing: 'só no Windows por enquanto' }` e `ALL_MODULES_ON.printer`; `lib/settings-index.ts`: `modules.printer`, palavras `impressora 3d octoprint ender temperatura bico mesa ligar desligar`.
   - **avisos e Chat:** `lib/notices.ts`: `'printer'` no `NoticeSource`; `notices-view.tsx`: ícone `Printer` e cor `#FDBA74`; `day-context.ts`: `printer: 'Impressora'`.
   - **painel:** `lib/shell.ts`: `PanelTarget` com `'printer'`, `PanelView.printer: boolean`, `NOTHING.printer = false` e `case 'printer': { ...NOTHING, tab: 'device', printer: true }`; `lib/surface.ts`: `CardKind` e `DockNoticeKind` com `'printer'`, `SurfaceInput.printer` e as duas linhas no fim (§3.2); `dock-notice.tsx`: `{ kind: 'printer'; notice; name }` e o `case` com `Flame`/`CircleCheck`.
   - **`notch.tsx`:** `Mode` com `'printer'`, `SIZES.printer = { w: 500, h: 54, r: 22 }` e `'printer'` no `NO_AUTO_OPEN`; `noteRequest` com `'background' | 'printer'`; `const printer = usePrinter(active.printer, game)` perto do `useWork`; `surfaceInput.printer: Boolean(printer.alert)` depois de `summary`; a cadeia do `dockNotice` ganha `printer` antes do `: null`; `dismissDockNotice` ganha o `printer` antes do `else clearSummary()`; `DockNotice onOpen` vai para `openPart('printer')`; cartão `{card === 'printer' && printer.alert && <PrinterPeek …/>}` depois do `summary`; `if (view.printer) setNoteRequest(…'printer'…)`; `<NoteTab … printer={printer} />`.
   - **aba Note:** `note-tab.tsx`: `NoteView` com `'printer'`, prop `printer`, a regra do pedido por tela (`background` → `canBackground`, `printer` → `useModule('printer')`) e `<PrinterView printer={printer} onBack={back} />`; `device-panel.tsx`: `onOpenPrinter?` e `printerDot?` no `SystemCard`, e o botão `Printer` com ponto depois do Docker.
6. **Ajustes › Módulos com 13 linhas:** se a cena mostrar corte, `h-[19px]` vira `h-[17px]` (13 × 17 = 221 px, menos que os 228 px das 12 de hoje) e o comentário da `:9` é atualizado.

## 7. Linux
- **Agora:** `linux/capabilities.js` ganha `printer: false` (com comentário) e `linux/testes/misc.test.js:17` ganha `'printer'`. O host Linux ignora `printerWatch`/`printerAction` (a interface nem manda, porque o módulo fica indisponível). Nada mais.
- **Depois** (só quando pedirem): `linux/printer.js` com `http.request` e `AbortSignal.timeout(3000)` (no Node o DNS é assíncrono); mesma regra do tracker portada, mesmo `octoprint.json` na pasta de `dataDir()`; `printer: true` e testes com o mesmo `octoprint-falso.js`; `.local` precisa do `nss-mdns`.

## 8. Posse de arquivos e conflitos com a sessão paralela (#30)
**Só desta fase:**
- host: `host/printer.*`, `host/testes/impressora.test.ps1`, `host/testes/fakes/octoprint-falso.js`, `host/modules.ps1`, `host/capabilities.ps1`, `host/settings-extra.ps1` (só `$MODULE_*`), `host/notch2.ps1`, `host/testes/capacidades-modulos.test.ps1`;
- interface: `lib/printer.ts`, `hooks/use-printer.ts`, `printer-view.tsx`, `printer-peek.tsx`, `note-tab.tsx`, `device-panel.tsx`, `lib/shell.ts` com o `shell.test.mjs`, `lib/notices.ts`, `notices-view.tsx`, `day-context.ts`, `lib/modules.ts`, `lib/settings.ts`, `settings-index.ts`, `lib/capabilities.ts`, `contracts/*`;
- Linux: `linux/capabilities.js` e `misc.test.js`;
- `CONTRATOS.md`;
- testes novos: `tools/testes/printer.test.mjs` e `tools/scenes/impressora.mjs`.

**Conflito provável com a #30** (botão do meio e prévia no Modo Notch; só interface do dock): `lib/surface.ts`, `tools/testes/surface.test.mjs` e `components/notch.tsx`. Talvez `dock-notice.tsx`, se a outra mexer em avisos do dock (improvável). A #30 (no plano dela, `docs/planos/botao-do-meio-previa-notch.md`) só toca dois trechos do `notch.tsx` (linhas ~364-365 e ~1073, a chamada do `useDock` e o `<AppsTab …>`) e **não toca `surface.ts`**.
- **Regra para juntar:** junte primeiro a sessão do dock (menor), depois esta com `git apply -3`. Em conflito, mantenha as duas, com a ordem final `… summary → printer → null` no `surface.ts`. No `notch.tsx` as regiões são outras (a prévia no `useDock`/`AppsTab` × `usePrinter`/cartão/`noteRequest`). Se houver conflito, mantenha as duas inserções.
- O `notch2/host` é desta fase: nenhuma outra sessão com host em paralelo (a #31 só começa depois que esta estiver na main).

`LOG.md`, `NOTCH2.md`, `CLAUDE.md` e `docs/**` são do orquestrador.

## 9. Testes do executor (no worktree; nunca a impressora real)
- **Proibido:** abrir, ler, listar ou criar o `octoprint.json` real; chamar `octoprint.local` ou o IP do Tailscale. Tudo com `$DATA`/`NOTCH_DATA_DIR` temporário e o servidor falso em `127.0.0.1`.
- **Interface:** `cd notch2/ui && npm ci && npm run build && npm run lint && node --test tools/testes/*.test.mjs`. Novo `printer.test.mjs`: `parsePrinterMessage` (lixo, NaN, status desconhecido); `phaseLabel`, `formatDuration` (0, 59, 60, 3720, null) e `formatTemp`; `canCool` (imprimindo falso, pausada verdadeiro, alvos 0 falso, desconectada falso); `printerDot`; `shouldPeek` (11 min falso, jogo falso); `rememberSeen` (21 vira 20); `noticeTitle` pausada; `normalizeSettings` com `modules.printer` (padrão `true`, lixo, `false`); `buildDayContext` com aviso `printer`. E atualizar `surface.test.mjs` (notch → `'printer'`; perde para battery, usage, summary, meeting, done, permission e painel; dock → `dockNotice 'printer'` e `card null`) e `shell.test.mjs` (`NOTHING.printer` e `panelView('printer')`).
- **Host:** `powershell.exe -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\impressora.test.ps1`.
  - **Config e URL:** sem arquivo, BOM, JSON ruim, 5 KB; URL sem esquema, `user:pass@`, `?x`, `ftp://`, com caminho e barra final; chave vazia, curta, com espaço ou `COLE_…` no lugar; `nome` com 40, `avisoMin` 0/999/"x".
  - **Leituras:** `Get-PrinterPhase` com tabela de flags; `ConvertFrom-PrinterReplies`: 200/409/403/401/redirect/badResponse/tooLarge, temperatura NaN, `tool0` ausente, `stateText` com `\u001b`.
  - **Tracker:** 14 min sem aviso; 15 min com aviso; 16 min sem repetir; esfriar zera; novo episódio com id novo; sem resposta mantém `hotSince`; 409 zera; pausada quente avisa com `paused`; printing → operational a 100% dá `finished`; a 37% não avisa; primeira leitura a 100% não avisa.
  - **Integração com o falso:** leituras (operational, printing com %, tempo e arquivo, off → `disconnected`, chave errada → `auth` sem `/api/printer` no registro, `slow` → `timeout` em ≤ 2,5 s sem empilhar job, `redirect` sem seguir, `huge` → `tooLarge`); reserva (`url` em `127.0.0.1:1` + `urlReserva` = falso → `endpoint: 'fallback'` e uma linha de log); esfriar (cool com os dois corpos exatos no registro e `action ok`; cool imprimindo → `printing` e **zero POST**; cool sem `confirm` → `refused` e zero POST; `action: 'gcode'` → ignorada e zero requisições); sem rede (sem arquivo, 3 ciclos com **0 requisições**; módulo desligado → `Stop-Printer` e 0 requisições); log (5 ciclos `slow` dão **uma** linha de "sem resposta").
  - **Vazamento:** todas as mensagens mandadas (JSON), o `notch2.log` de teste, `$Error` e a saída: **nenhuma janela de 6 caracteres da chave falsa** aparece. A mensagem só tem `hasKey: true`. Nenhuma mensagem tem `apiKey`, `key` ou `X-Api-Key`.
- **Outros do host:** `capacidades-modulos.test.ps1`, `modos.test.ps1`, `trabalho.test.ps1`, `estilo.test.ps1` e `regiao.test.ps1` passando. Parser de todo `.ps1` mexido. `host-lint.ps1 -Base <commit atual da main>`: só a diferença esperada na sequência de `Add-Type` (`printer.cs`); BOM e fim de linha sem mistura. `host-snapshot.ps1 -Base`: só mudam as funções e variáveis `*Printer*`, `$MODULE_*`, `$CAPABILITY_DETECTORS`, o `Get-NotchSettings` (`impressora=True`) e as linhas do `notch2.ps1`.
- **C# no 5.1 separado:** carregar antes `native.cs` (`-Namespace Notch2 -Name Native -MemberDefinition`), `watchers.cs`, `apps.cs`, `dock.cs` e `notifications.cs`, depois `printer.cs`. Uma chamada ao falso de dentro dessa sessão.
- **Linux:** `node --test testes/misc.test.js` em `notch2/linux` (as suítes do `x11` falham neste Windows, como já se sabe).
- **Preview:** `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=42 node tools/preview.mjs <pasta-temporária>/impressora impressora-*` em M e G, escalas 1 e 1,5, com `clipCheck` e dados inventados (caminho `C:\Users\teste\…`, `100.x.y.z`): `impressora-configurar` (sem arquivo e com `configError` url/key); `impressora-imprimindo` (nome longo com acento); `impressora-aquecida` → `impressora-confirmar` → clique em Esfriar (`window.__sent` tem **um** `printerAction` `{ action: 'cool', confirm: true }`; Cancelar: nenhum); `impressora-erros` (auth, unreachable/dns, disconnected, connecting); `impressora-aviso-notch`, `impressora-aviso-dock` e `impressora-aviso-jogo` (sem cartão, aviso na central); `impressora-botao` (fileira de atalhos com 9 botões e ponto); `ajustes-modulos-13` (sem corte); `impressora-linux` (capacidade falsa: sem botão, módulo "Indisponível"). Abrir os PNGs e conferir.
- **Fim de linha e arquivos reais:** `git ls-files --eol` nos arquivos mexidos. `config.json`, `notch2.log` e `hook.log` reais com o mesmo hash antes e depois.

## 10. Roteiro no notch real (orquestrador + Gustavo)
**Orquestrador:** avisar antes ("o painel abre na aba Note por ~1 min"), `config.json.bak`, `npm run build` e reabrir pelo `conhost.exe --headless … -Reabrir`. **Nunca abrir, ler ou mostrar o `octoprint.json`, nem pedir a chave no chat.** Para conferir o arquivo, só `Test-Path`. Log: `Select-String notch2.log -Pattern 'Impressora:'`.

**Gustavo, em ordem:**
1. Note › Impressora sem arquivo: aparece "Configurar" e o log não tem linha de rede.
2. No OctoPrint, criar uma **Application Key** "notch" (Configurações › Application Keys). Ela é revogável sem mexer no resto. "Copiar modelo" no notch, colar no Bloco de Notas, preencher e salvar em `%LOCALAPPDATA%\gustavo-notch\octoprint.json`. Em ~1 s aparece o estado real, e o log mostra "conectada (OctoPrint 2.0.1…)".
3. Impressora desligada (com o OctoPrint ligado): "Impressora desligada ou sem conexão".
4. `"avisoMin": 1` no arquivo, pré-aquecer PLA e não imprimir: em 1–2 min, cartão + som + central. Ver → Note › Impressora com a faixa âmbar. **Esfriar tudo** → Confirmar: os alvos zeram no OctoPrint e a faixa some em ≤ 5 s. Voltar `avisoMin` para 15.
5. Trocar um caractere da chave: "Chave recusada" em ~1 s. Desfazer.
6. `url` apontando para um nome inexistente (`http://nao-existe.local:5000`) + `urlReserva` = Tailscale: passa a "endereço reserva". Enquanto isso, arrastar e abrir o notch para conferir que **nada trava**. Desfazer.
7. Modo Jogo (`modo-jogo.ativo`) com a impressora aquecida e parada: só o ponto no sino, sem som. Apagar o arquivo: o cartão aparece.
8. Próxima impressão real: "Impressão terminou" com a duração.
9. Para conferir que a chave não está no log, o próprio Gustavo roda o comando abaixo, que imprime só `True` ou `False`: `$k=(Get-Content "$env:LOCALAPPDATA\gustavo-notch\octoprint.json" -Raw|ConvertFrom-Json).apiKey; [bool](Select-String "$env:LOCALAPPDATA\gustavo-notch\notch2.log" -SimpleMatch $k.Substring(0,8))`
10. CPU parado com o módulo ligado igual ao de antes (~2,4% no Dock). Com a tela aberta 1 min, sem salto.

Se algo der errado: desligar o módulo em Ajustes › Módulos ou apagar o `octoprint.json` (sem rede na hora), e usar o `config.json.bak`.

## 11. Riscos reais e como detectar
- **Chave em texto aberto na rede:** o OctoPrint fala `http`. No `octoprint.local` de uma rede compartilhada (prédio), qualquer aparelho pode responder ao mDNS com esse nome e receber a chave. Mitigação: sem redirecionamento, chave só para a URL configurada e **recomendação de usar só o IP do Tailscale** (WireGuard: cifrado e com par autenticado; em casa o Tailscale liga direto pela LAN). Pergunta 6.
- **DNS do `.local` lento ou travado (até 15 s):** thread de fundo, vigia, uma leitura por vez e reserva. Para detectar: passo 6 do roteiro (interface sem travar).
- **OctoPrint 2.0.1 com campos diferentes (não verificado):** leitura defensiva (campo ausente vira `null`, `badResponse` sem quebrar), versão no log e campos conferidos no passo 2.
- **401 × 403 e flags novos (`finishing`):** os dois viram `auth`; flag desconhecido vira `other` com o texto original.
- **Reinício do host com a impressora quente:** o aviso volta depois de mais `avisoMin`. Aceito e documentado.
- **Ajustes › Módulos com 13 linhas:** cena `ajustes-modulos-13`, com 17 px de reserva (§6.6).
- **Fileira de atalhos com 9 botões:** cena `impressora-botao`. Se ficar apertada, o botão do Docker e o da impressora dividem um espaço (decisão no preview).
- **Conflito no `surface.ts`/`notch.tsx`** com a #30: regra da §8.
- **PowerShell:** locais com nome igual ao das variáveis de topo; NaN no `ConvertTo-Json`; `[math]::Max` com `0.0`; BOM no `.ps1` novo; `-Depth 5` (a mensagem tem 3 níveis).
- **HTTPS com certificado próprio:** vira `tls` (sem desligar a validação).

## 12. Perguntas (respostas recomendadas, já adotadas)
1. Onde fica o card? → **Note › Impressora**, botão com ponto na fileira de atalhos (sem aba nova).
2. Como avisa? → **Central + som + cartão de 15 s (trecho ao lado do Neko no Dock)**. No Modo Jogo, só a central, e o cartão aparece ao sair se ainda valer.
3. "Pausada e quente" conta como parada? → **Sim**, com o texto "pausada e aquecida".
4. Repetir o aviso de aquecida? → **Uma vez por episódio** (de novo só se esfriar e esquentar, ou reiniciar o notch).
5. Esfriar com a impressão pausada? → **Pode, com aviso na confirmação**. Imprimindo, o host recusa.
6. Endereço → **só o IP do Tailscale em `url`** (a chave nunca passa aberta na rede). `octoprint.local` como `urlReserva` só se você aceitar o risco em rede de prédio.
7. Consultar durante o Modo Jogo? → **Sim, a cada 60 s**, só leitura e em thread de fundo.
8. Módulo ligado por padrão (inclusive no ThinkPad)? → **Sim**: sem arquivo não faz rede. Desligue lá se o botão incomodar.
9. % da impressão no notch fechado? → **Não nesta versão.**
10. Aviso de erro ou impressão cancelada? → **Fora desta fase** (a tela mostra o estado).
11. Linux? → **`printer: false` agora**; o `printer.js` fica para quando você pedir.
