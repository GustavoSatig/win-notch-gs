# Dock: selo de notificação para os apps que não casaram

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano de 10/12/2026 para a sessão **`note-setup #31`** (`PREVIEW_SLOT=44`). **A #31 só começa depois que a #29 (OctoPrint) estiver juntada na main.** Escrito em cima da `main` em `bc85787`. O executor relê, na main já com a #29, os trechos citados (os números de linha vão mudar). Fontes: `CLAUDE.md`, `NOTCH2.md` (Status de 10/12 › F5), `notch2/CONTRATOS.md` §2.6, §5, §6 e §8.7, `docs/planos/proximas-melhorias.md` §2 e `docs/planos/dock-previa-miniaturas-selos.md` §7. Antes de codar, leia as lições do `CLAUDE.md`: BOM, C# 5, fim de linha CRLF no working tree, variáveis sem diferença de maiúsculas e locais com nome único. Decisões do Gustavo: "pode dale" (10/12), com as respostas recomendadas da §9.

## Resumo (uma tela)
O pedido tem duas partes. (a) Um mapa manual **id do banco → app do dock**, que vence a heurística. (b) Em Ajustes › Modo, a lista dos apps com notificação que não casaram, com "Associar a…" e "Esquecer". O que o código mostrou muda o desenho em quatro pontos:
1. **O mapa some no primeiro salvamento dos Ajustes se nada for feito.** O `Save-NotchSettings` monta o `dock` do zero com `ConvertFrom-UiDock`, que só conhece as 7 chaves liga/desliga. O mapa entra em `notch.dock.notificacoesMapa`, mas é **só do host**: ele lê o mapa no `Get-NotchSettings`, guarda no salvamento (como já faz com `posicao`) e nunca manda no `notchConfig`.
2. **Nada muda no SQL nem no `notifications.cs`.** O nome legível do app vem do que o host já tem: o índice do Iniciar (`Get-DockStartIndex` com `$script:startAppIds`). Como reserva, lê o `DisplayName` em `HKCU\Software\Classes\AppUserModelId\<id>`. Sem nome, a interface mostra o id. Nenhuma coluna nova do banco, e o teste do SQL fica igual.
3. **Mensagem própria, pedida pela tela**, no padrão do `useAbout`. A interface manda `dockNotifWatch {on}` enquanto a linha de Ajustes está na tela, e o host responde com `dockNotifList`. O `dockBadges` não muda, e nada novo trafega com o Ajustes fechado.
4. **App fechado na bandeja e sem ícone fixado não tem alvo.** O mapa só aponta para apps que estão no dock. A lista mostra esse app com a dica "fixe ou abra o app". Um botão "Fixar no dock" entra como passo 13 (resposta 3 da §9: sim).

| | O que entrega | Host? | Tamanho |
| :--- | :--- | :--- | :--- |
| #31 | Mapa manual no `config.json` + lista "Notificações por app" (chip na linha "Notificações no selo", folha com associar / esquecer / trocar / desfazer) | sim: `notifications.ps1`, poucas linhas em `settings-extra.ps1`, `settings.ps1` e `notch2.ps1` | S/M (~250 linhas no host + ~350 na interface + testes) |

## 0. O que existe hoje (conferido no código)
- **Leitura:** `notifications.cs:33` `CountSql` = `SELECT h.PrimaryId, COUNT(*) … WHERE n.Type = 'toast' GROUP BY h.PrimaryId`. `CountByApp` (`:121`) abre só leitura, lê e fecha. `Banned` (`:68`) recusa `payload`, `tag` e `group` (fora `GROUP BY`). Esquema conferido: só `Notification.HandlerId/Type` e `NotificationHandler.RecordId/PrimaryId`. **Não há coluna de nome de exibição no que é lido.**
- **Casamento:** `notifications.ps1:55` `Resolve-NotificationApp`: AUMID igual → mesmo pacote (`…!`) → `.exe` como pedaço do id → nome do app dentro do id. `ConvertTo-DockBadgeCounts($pairs, $apps, $stats)` (`:89`) soma ids que caem no mesmo app e preenche `stats.pending/matched`. `Get-NotificationDockApps` (`:108`) monta `{ key; name; aumids; exes }` a partir de `$script:dockApps`, `$script:dockIndex`, `Get-DockStartIndex` e `$script:dockAumids`.
- **Ciclo:** `Update-NotificationBadges` (`:145`) só roda com `$script:notifOn`. Em Modo Jogo, tela cheia, ajuste desligado ou dock fora da tela, chama `Clear-NotificationBadges`. A mensagem só sai quando a assinatura muda. O log é `"Notificações: N apps com pendentes, M casaram com o dock"` (`:154`). Liga e desliga em `Set-DockWatch` (`dock.ps1:405`). `Update-Dock` chama `Request-NotificationRead` quando a lista muda (`dock.ps1:309`).
- **Quando há leitura:** só com o dock na tela. No Modo Dock com o painel aberto, `dockVisible = … || card !== null` (`ui/src/lib/surface.ts:93`), então **com os Ajustes abertos no Modo Dock o vigia está ligado**. No Modo Notch não há leitura, e a coluna do Dock em Ajustes › Modo nem aparece (`settings-mode.tsx:103`).
- **Chaves do dock** (`dock.ps1:131-176`): `exe:<caminho minúsculo>` (app comum); `aumid:<AUMID>` (app da Store ou fixado sem .exe); `exe:<exe>|<hwnd>` (janela do ApplicationFrameHost sem AUMID: **instável**, muda a cada janela); nomes do Iniciar em `$script:startAppIds` (id → nome, `apps.ps1:14`).
- **Ids reais deste PC** (F4 §7, nunca abra o banco do Gustavo): `5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App` (AUMID da Store); `OperaSoftware.OperaGXWebBrowser.1781542159` e `Spotify.desktop.client` (id escolhido pelo app); Claude Desktop (casou pelo pacote) e "Captura de tela" (não casou: é o "1 de 2" do log); o toast de teste da F4 usou um AUMID em forma de caminho, `{1AC14E77-…}\WindowsPowerShell\v1.0\powershell.exe`, **com barras invertidas**. Os três formatos precisam funcionar. Com as heurísticas atuais, WhatsApp, Opera e Spotify **devem casar quando estão no dock**. O buraco real é o app que **não está no dock**.
- **Config:** `Get-NotchSettings` (`settings.ps1:20`) faz `$dock = ConvertTo-DockSettings $cfg.dock` (só `$DOCK_FLAGS` + `esconderBarra`, `settings-extra.ps1:148-178`). `Save-NotchSettings` (`settings.ps1:144`) faz `dock = ConvertFrom-UiDock $msg` e **descarta qualquer outra chave**. A `posicao` é guardada à mão (`:127` e `:148`). `Save-NotchSection` (`monitors.ps1:123`) grava `$script:notchSettings` inteiro com `ConvertTo-NoteJson` (`config.ps1:17`). O `modos.test.ps1:132` confere as chaves do `dock` limpo exatamente.
- **Interface:** `useDockBadges` fica dentro de `useDock`, que nunca desmonta. `appBadge` (`lib/dock-badge.ts:22`): o número do título tem prioridade e nunca soma com o dos toasts. A coluna do Dock em Ajustes › Modo já tem 7 linhas e está no limite (comentário em `settings-mode.tsx:136`). **Não há modal genérico no notch.** As camadas por cima existentes são `TargetMenu` (`queue-target.tsx:37`, `absolute inset-0 z-10`, Esc em captura com `stopImmediatePropagation`) e `ChatHistory` (`chat-history.tsx:31`, fundo `var(--bg-mid)`). O notch **não tem tema claro**: todos os temas do Estilo são escuros (`lib/style.ts:28-48`). Os ícones vêm de `useAppIcons`/`requestAppIcons` (`lib/app-icons.ts`). O padrão "pede ao montar, o host responde" é o de `hooks/use-about.ts`.
- **Linux:** `linux/capabilities.js:27` tem `dockBadges: false`, então a linha "Notificações no selo" não aparece lá.

## 1. Objetivo e fora de escopo
**Objetivo:** cada app com notificação pendente na Central aparece no ícone certo do dock. Quando a heurística não acha, o Gustavo associa à mão ou manda esquecer, sem editar arquivo.

**Fora:** selo na bandeja ("^") ou nos itens da bandeja; associar a app que não está no dock (lista do Iniciar); mudar o SQL, o `notifications.cs` ou a capacidade `dockBadges`; mudar `dock-bar.tsx`, `dock-badge.ts`, `use-dock-badges.ts`, `dock.ps1` e `linux/`; refazer `TargetMenu`/`ChatHistory` em cima do componente novo.

## 2. Comportamento
| Situação | O que acontece |
| :--- | :--- |
| Modo Dock, Ajustes › Modo, capacidade `dockBadges` e "Notificações no selo" ligado | Na mesma linha do interruptor, à direita, aparece um chip: "**N sem ícone**" (âmbar) se há app pendente sem ícone; senão "**Apps**" (neutro) se há algo para mostrar; senão nada. **Não acrescenta linha** à coluna |
| Clicar no chip | Abre a folha "Notificações por app" por cima da página Modo inteira |
| Grupo "Sem ícone no dock" | Nome (ou id), id em cinza embaixo, número pendente. Botões **"Associar a…"** e **"Esquecer"**. Dica no fim do grupo: "Para aparecer, o app precisa estar no dock: fixe ele (aba Apps) ou abra o app." Se o id tem app no Menu Iniciar, também **"Fixar no dock"** (passo 13) |
| Grupo "No dock" | Casou sozinho: "→ Nome do app · automático" e o botão "Trocar…" |
| Grupo "Ajustados por você" | Associado: "→ Nome do app" (ou "→ app fora do dock agora") com "Trocar…" e "Desfazer". Esquecido: "esquecido" com "Desfazer". Aparece mesmo sem notificação pendente (número 0, sem pílula) |
| "Associar a…" / "Trocar…" | A folha troca para a lista dos apps do dock (ícone + nome, ✓ no atual) com botão Voltar. Clicar num app associa e volta para a lista |
| "Esquecer" | O id para de aparecer em "Sem ícone" e nunca vira selo (as notificações continuam na Central) |
| "Desfazer" | Apaga a entrada do mapa e o id volta para a heurística |
| Selo no dock | Mapa > heurística. Associado a app que não está no dock = sem selo (não cai na heurística). Vários ids no mesmo app somam. **O número do título continua com prioridade e nunca soma** (`appBadge` não muda) |
| Esc | Na escolha do app, volta para a lista; na lista, fecha a folha. Não fecha o notch. X e Voltar fazem o mesmo com o mouse |
| Modo Jogo / leitura pausada | A folha diz "Leitura pausada agora (Modo Jogo ou dock fora da tela). O que você ajustou continua valendo." e mostra só "Ajustados por você", com "Desfazer" (o "Trocar…" fica escondido) |
| Mapa cheio (50) | "Associar a…" e "Esquecer" de app novo ficam desligados, com a dica "Limite de 50 ajustes: desfaça algum." "Trocar…" e "Desfazer" continuam |
| "Notificações no selo" desligado | Sem chip; folha aberta fecha |
| Modo Notch | A coluna do Dock não existe, e nada muda |
| Linux | `dockBadges` falso: sem linha e sem chip, nada novo |

Texto fixo no rodapé da folha: "Só o nome do app e o número. O texto das notificações nunca é lido."

## 3. Contratos novos (`notch2/CONTRATOS.md`)
### 3.1 §2.6, três linhas depois de `dockBadges`
| Mensagem | Direção | Formato |
| :--- | :--- | :--- |
| `dockNotifWatch` | U->H | `{ on: boolean }`: a linha "Notificações no selo" (com o chip ou a folha) está na tela. Com `on: true` o host manda `dockNotifList` na hora e pede uma leitura; depois manda só quando a lista muda. Com `on: false`, para. O host zera no `ready` |
| `dockNotifList` | H->U | `{ available: boolean; full: boolean; apps: NotifApp[]; targets: NotifTarget[] }`. Ver 3.2 |
| `dockNotifMap` | U->H | `{ action: 'map' \| 'forget' \| 'reset' \| 'pin'; id: string; key?: string }` (`pin` só com o passo 13). O host valida e, se recusar, só reenvia a lista |

### 3.2 Tipos (`ui/src/lib/dock-notif-map.ts`)
```ts
type NotifAppState = 'unmatched' | 'auto' | 'mapped' | 'forgotten'
interface NotifApp { id: string; name: string; count: number; state: NotifAppState; target: string | null; pinnable?: boolean }
interface NotifTarget { key: string; name: string; icon: string | null }
```
**`apps`:**
- Os ids pendentes da última leitura: `unmatched` (`target: null`); `auto` (`target` = chave do dock); `mapped` (`target` = chave salva, que pode não estar em `targets`: a interface mostra "fora do dock agora"); `forgotten` (`target: null`).
- Mais as entradas do mapa sem pendência, com `count: 0`.
- `name` = nome legível ou `''`; a interface mostra o id.
- Ordem: `unmatched`, `auto`, `mapped`, `forgotten`. Dentro de cada grupo, `count` decrescente e depois nome sem diferenciar maiúsculas.
- Limites: no máximo **40** ids pendentes e **50** entradas do mapa.
- Com `available: false`, só as entradas do mapa, todas com `count: 0`.

**`targets`:** os apps de `$script:dockApps` na ordem do dock, **sem as chaves com `|`**. `icon` = chave `app:*` do `dock`. **`full`:** o mapa tem 50 entradas.

### 3.3 Validação do `dockNotifMap` (host, nunca valor solto da interface)
- **`id`:** válido se igual (ordinal, mesmo caso) a um id que o banco devolveu **numa leitura feita na hora da ação**, ou se for uma chave que já está no mapa (comparação sem diferenciar maiúsculas; o host usa a chave guardada). Id que não está no mapa exige leitura permitida: em Modo Jogo, tela cheia, ajuste desligado ou sem vigia, é recusado sem abrir o banco. Até 256 caracteres, nenhum caractere de controle e nunca vazio.
- **`map`:** `key` tem que ser igual (ordinal) a uma chave de `targets` naquele momento. Id novo com o mapa cheio é recusado (motivo `full`).
- **`forget`:** grava `''`. A regra do id e do limite é a mesma.
- **`reset`:** só para id que está no mapa.
- **Recusa:** uma linha de log genérica `"Notificações: ajuste do mapa recusado (<motivo>)"`, com motivo em `action | id | target | full | read`, sem id nem chave; mais `dockNotifList` reenviado. Nada é salvo.
- **Sucesso:** grava em `$script:notchSettings.dock.notificacoesMapa` e chama `Save-NotchSection`. Relê na hora (`Update-NotificationBadges`), o que manda `dockBadges` se o selo mudou, e reenvia `dockNotifList`. Log `"Notificações: ajuste do mapa salvo"`.

### 3.4 §5 (config): linha nova logo abaixo da linha `dock`
| `dock.notificacoesMapa` `{ "<id do banco>": "<chave do app do dock>" \| "" }` | — (só do host; nunca vai no `notchConfig`) |

Regras: `""` = esquecido. Chave: até 256 caracteres, sem caractere de controle; ids iguais sem diferenciar maiúsculas ficam com o primeiro. Valor: `""` ou texto que começa com `exe:` ou `aumid:`, até 1024 caracteres, sem `|`; inválido é descartado. Máximo de 50 entradas (as primeiras do arquivo). Ausente quando vazio. Salvar os Ajustes pela interface **mantém** o mapa. Fica só no `config.json` da pasta de dados, nunca no repositório.

### 3.5 Resto
**§6:** nenhuma capacidade nova; acrescentar à linha `dockBadges` "sem ela, sem a lista 'Notificações por app'". **§8.7:** acrescentar à linha das notificações "e sem o mapa manual". **Compatibilidade:** interface nova com host antigo manda `dockNotifWatch` e não recebe nada (o `switch` ignora), então o chip não aparece; host novo com interface antiga nunca recebe `dockNotifWatch`; Linux: a linha não existe.

## 4. Passos (na ordem)
### Host
1. **`host/settings-extra.ps1`**, no bloco do dock, logo depois de `ConvertTo-UiDock`: `$NOTIF_MAP_MAX = 50` (a **única** definição: o `host-lint` regra 4 barra a mesma variável de topo em dois arquivos); comentário "dock.notificacoesMapa = id do app no banco da Central -> chave do app do dock ('' = esquecido); só do host, não vai para a interface"; `ConvertTo-NotificationMap($raw)`, pura (aceita PSCustomObject vindo do JSON ou IDictionary; qualquer outra coisa vira mapa vazio; aplica as regras da §3.4; deduplica com um `@{}` auxiliar sem diferenciar maiúsculas; corta em `$NOTIF_MAP_MAX`; devolve `[ordered]@{}`); `Test-NotificationMapValue($value)`, pura.
2. **`host/settings.ps1`**: em `Get-NotchSettings`, logo depois de `$dock = ConvertTo-DockSettings $cfg.dock`, ler `$notifMapRead = ConvertTo-NotificationMap (Get-ExtraProp $cfg.dock 'notificacoesMapa')` e `if ($notifMapRead.Count) { $dock.notificacoesMapa = $notifMapRead }` (sem mapa, as chaves do `dock` ficam as mesmas e o `modos.test.ps1:132` não muda). Em `Save-NotchSettings`, perto de `$place`, `$keptNotifMap = $script:notchSettings.dock.notificacoesMapa` (comentário "o mapa não vem da interface: mantém o salvo") e, depois de montar, `if ($keptNotifMap -and $keptNotifMap.Count) { $script:notchSettings.dock.notificacoesMapa = $keptNotifMap }`.
3. **`host/notifications.ps1`**: cabeçalho "Usa/Expõe/Mensagens" atualizado. Constantes e estado: `$NOTIF_LIST_PENDING_MAX = 40`, `$NOTIF_MAP_ACTIONS = 'map', 'forget', 'reset'` (mais `'pin'` no passo 13), `$NOTIF_NAME_MAX = 60`, `$NOTIF_ID_MAX = 256`; `$script:notifRows = @()`, `$script:notifListOn = $false`, `$script:notifListSig = ''`, `$script:notifNames = @{}` (cache só do nome do registro).
4. **`ConvertTo-DockBadgeCounts($pairs, $apps, $stats = $null, $manual = $null)`**: parâmetro novo no fim (as chamadas e os testes antigos continuam valendo). Para cada par com `total > 0`: se `$manual` contém o id (sem diferenciar maiúsculas): valor `''` vira `forgotten`, sem selo; valor que é chave de algum app em `$apps` vira `mapped` com selo (conta em `matched`); valor que não está em `$apps` vira `mapped` **sem selo e sem heurística**. Senão, a heurística de hoje decide entre `auto` e `unmatched`. `$stats.rows` = `@(@{ id; total; state; target })`, além de `pending`/`matched`. A linha do log **não muda**.
5. **Funções puras novas:**
   - `Get-NotificationAppName([string]$id, $idx, $startNames, [string]$registryName)`. Ordem: (1) `$idx.byAumid[$id.ToLowerInvariant()]` → nome em `$startNames`; (2) id com `!`: primeiro `byAumid` que começa com `"família!"` → nome; (3) `$registryName`; (4) id em forma de caminho (`\`) → `[IO.Path]::GetFileNameWithoutExtension`; (5) `''`. Cortado em `$NOTIF_NAME_MAX`.
   - `ConvertTo-NotificationList($rows, $manual, $targets, $names, [bool]$available, [int]$pendingMax, [int]$mapMax)` devolve `@{ available; full; apps = @(...); targets = @(...) }` como na §3.2. `$targets` já vem sem as chaves com `|`.
   - `Set-NotificationMapEntry($manual, [string]$action, [string]$id, [string]$key, $pendingIds, $targetKeys, [int]$cap)` devolve `@{ ok; map; reason }`. Pura: copia o mapa e aplica a §3.3, sem ler nem salvar.
6. **Funções com efeito:**
   - `Get-NotificationRegistryName([string]$id)`: pula id vazio, com `\` ou `/`, maior que 200 caracteres ou com caractere de controle. Lê **só** o valor `DisplayName` de `HKCU\Software\Classes\AppUserModelId\<id>` (`[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey`, fechar no `finally`). Ignora texto que começa com `@` ou `ms-resource:`. Guarda em `$script:notifNames` e devolve `''` se não houver.
   - `Get-NotificationMap`: `$script:notchSettings.dock.notificacoesMapa` ou `[ordered]@{}`. `Get-NotificationTargets`: `@{ key; name; icon }` de `$script:dockApps`, sem `|`.
   - `Send-NotificationList([switch]$Force)`: só com `$script:notifListOn`; `available = $script:notifOn -and (Test-NotificationsAllowed …)`; nomes só para os ids da lista (Start + registro em cache); manda `dockNotifList` quando a assinatura muda, ou sempre com `-Force`. Arrays sempre com `@(...)`, para o JSON sair `[]` ou `[{…}]`.
   - `Reset-NotificationList`: `notifListOn = $false` e assinatura vazia.
   - `Invoke-NotificationMapAction($msg)`: `dockNotifWatch` liga ou desliga (com `on`, chama `Send-NotificationList -Force` e `Request-NotificationRead`); `dockNotifMap`: se o id não está no mapa e a leitura é permitida, faz uma leitura nova (`Read-NotificationCounts`, em `try`; falha dá motivo `read`). Depois chama `Set-NotificationMapEntry`; com sucesso, grava (mapa vazio = `Remove('notificacoesMapa')`), chama `Save-NotchSection`, `Update-NotificationBadges` e `Send-NotificationList -Force`. Logs da §3.3.
   - Locais com nomes únicos: `$wantId`, `$wantKey`, `$dbId`, `$mapNow`, `$targetKeys`, `$listMsg`.
7. **`Update-NotificationBadges`:** passa `Get-NotificationMap` como 4º argumento; guarda `$script:notifRows = @($stats.rows)`; no fim (inclusive quando a assinatura dos selos não mudou: mover o `return` para depois), chama `Send-NotificationList`; no ramo "não permitido", depois do `Clear-NotificationBadges`, também chama `Send-NotificationList` (a lista vai com `available: false`).
8. **`host/notch2.ps1`** (o mínimo): no comentário das mensagens, `dockNotifWatch | dockNotifMap` (e `dockNotifList` na linha de "para a interface"); no `switch`, ao lado de `'dockThumbs'`: `{ $_ -in 'dockNotifWatch', 'dockNotifMap' } { Invoke-NotificationMapAction $msg }`; no `'ready'`, `Reset-NotificationList;` logo depois de `Clear-NotificationBadges;`.

### Interface
9. **`ui/src/lib/dock-notif-map.ts`** (novo, puro): os tipos da §3.2; `parseNotifList(msg): NotifList | null` (exige arrays; filtra itens inválidos: id e chave não vazios, até 300 caracteres; `count` inteiro ≥ 0; `state` conhecido; `target` texto ou null; `icon` texto ou null; corta `apps` em 100 e `targets` em 60; mensagem mal formada dá `null` e é ignorada); `notifChipLabel(list): string | null` ("N sem ícone" / "Apps" / null); `notifAppLabel(app)` (`name || id`) e `notifTargetName(list, key)` (`null` = fora do dock); `createNotifWatch(send)`: contador de assinantes (o primeiro manda `{on:true}` e o último `{on:false}`), porque o chip e a folha usam a lista ao mesmo tempo.
10. **`ui/src/hooks/use-dock-notif-list.ts`** (novo): estado no módulo (`useSyncExternalStore`, como o `app-icons.ts`) com o último `dockNotifList`, zerado no `hello`; assina pelo `createNotifWatch` ao montar; devolve `{ list, map(id, key), forget(id), reset(id) }`, que mandam `dockNotifMap`.
11. **`ui/src/contracts/messages.ts`**: `dockNotifList` em `HostMessage`, ao lado de `dockBadges`; `dockNotifWatch` e `dockNotifMap` em `UiMessage`, ao lado de `dockThumbs`. Cada um com comentário de uma linha.
12. **Componentes:**
    - **`ui/src/components/panel-sheet.tsx`** (novo, genérico e reutilizável): `PanelSheet({ title, subtitle?, onClose, onBack?, children, footer? })`. Visual: `absolute inset-0 z-20 flex flex-col rounded-[inherit] bg-[color:var(--bg-mid,#0d0d12)] px-3 py-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]`. Cabeçalho com Voltar (`ChevronLeft`, só com `onBack`), título `text-[12.5px] font-semibold text-white/85`, subtítulo `text-[10.5px] text-white/45` e X "Fechar (Esc)". Corpo `notch-scroll min-h-0 flex-1 overflow-y-auto`. Esc em captura com `stopImmediatePropagation` (como o `TargetMenu`): `onBack ?? onClose`. **Antes de criar, veja se a #29 já trouxe um componente genérico de camada ou confirmação em `ui/src/components`** (o "Esfriar tudo" precisa de confirmação). Se servir (camada por cima, Esc, X), use o dela.
    - **`ui/src/components/dock-notif-sheet.tsx`** (novo): `DockNotifSheet({ onClose })`. Usa `useDockNotifList`, `useAppIcons` e `requestAppIcons(targets.map(t => t.icon))`. Passo `list | pick(id)`. Linha: um `button` principal com ícone (do alvo, se houver; senão `BellDot` em `white/40`), nome truncado (`title` com o nome inteiro), id em `text-[10px] text-white/35 font-mono` (só se o nome existe e é diferente) e pílula do número (`bg-rose-500 text-white`, `badgeLabel`, `title` "N notificações pendentes"). O clique abre a escolha (Associar ou Trocar). Botões secundários `h-6 rounded-lg px-2 text-[11px] bg-white/[0.06] hover:bg-white/[0.12]`. Atributos para o preview: `data-notif-sheet`, `data-notif-row=<state>` e `data-notif-pick=<chave>`. Textos da §2.
    - **`ui/src/components/settings-mode.tsx`**: a raiz ganha `relative`; a linha `mode.notifications` vira `<div className="flex items-center gap-1"><div className="min-w-0 flex-1"><OptionRow …/></div>{dock.notifications && <NotifAppsChip onOpen=… />}</div>`. O chip é um subcomponente no mesmo arquivo ou no `dock-notif-sheet.tsx`: `h-[18px] rounded-full px-2 text-[10.5px] font-medium`, âmbar (`bg-amber-300/15 text-amber-200`) com "sem ícone" e neutro (`bg-white/[0.06] text-white/60`) com "Apps"; `data-notif-chip`; `title` "Apps com notificação: escolher o ícone do dock". A folha é renderizada só com `canBadges && dock.notifications && sheetOpen`.
    - **`ui/src/lib/settings-index.ts`**: só acrescentar palavras à entrada `mode.notifications` (`associar sem icone casou mapa esquecer spotify opera`).

### Fixar no dock e documentação
13. **"Fixar no dock"** numa linha `unmatched` cujo id tem app no Iniciar (resposta 3 da §9: sim). Contrato: `NotifApp.pinnable: boolean` e `dockNotifMap action: 'pin'`. O host acha o `startId` pelo id do banco (o mesmo caminho de `Get-NotificationAppName` 1 e 2), confere com `$script:startAppIds` e chama `Invoke-AppsAction ([pscustomobject]@{ type = 'appPin'; id; on = $true })`. Teste na tabela do `Set-NotificationMapEntry` ou numa função pura própria.
14. **`CONTRATOS.md`**: §2.6, §5, §6 e §8.7, como na §3.

## 5. Arquivos e pontos da #29
**Exclusivos da #31 (a #29 não deve mexer):** `host/notifications.ps1` e `host/testes/notificacoes.test.ps1`; `ui/src/components/settings-mode.tsx`; os arquivos novos `lib/dock-notif-map.ts`, `hooks/use-dock-notif-list.ts`, `components/dock-notif-sheet.tsx` e `components/panel-sheet.tsx` (este último, só se a #29 não trouxer um genérico); `tools/testes/dock-notif-mapa.test.mjs` e `tools/scenes/dock-notif-mapa.mjs`.

**A #31 não toca:** `notifications.cs`, `dock.ps1`, `dock-bar.tsx`, `dock-badge.ts`, `use-dock-badges.ts`, `capabilities.ps1`, `lib/capabilities.ts`, `linux/*`, `modos.test.ps1`, `capacidades-modulos.test.ps1`, `settings-view.tsx`, `notch.tsx`.

**Pontos que a #29 também toca** (o executor da #31 trabalha em cima do que ela deixou, mantendo as duas coisas):
| Arquivo | O que a #29 deve ter feito | Onde a #31 entra |
| :--- | :--- | :--- |
| `host/notch2.ps1` | mensagens da impressora no comentário e no `switch`; provavelmente algo no `'ready'` | linha nova ao lado de `'dockThumbs'`; `Reset-NotificationList;` depois de `Clear-NotificationBadges;` no `ready`; comentário das mensagens |
| `host/settings-extra.ps1` | `impressora` em `$MODULE_KEYS`/`$MODULE_UI` e, talvez, conversor dos ajustes da impressora | `$NOTIF_MAP_MAX` + duas funções **no bloco do dock**, depois de `ConvertTo-UiDock` |
| `host/settings.ps1` | talvez seção da impressora em Get/Save/Send | 2 linhas no Get (depois de `$dock = …`) e 2 no Save (junto de `$place`) |
| `ui/src/contracts/messages.ts` | mensagens `printer*` | 1 linha em `HostMessage` (ao lado de `dockBadges`) e 2 em `UiMessage` (ao lado de `dockThumbs`) |
| `ui/src/lib/settings-index.ts` / `settings-pages.ts` | entradas da impressora | só as palavras de `mode.notifications` |
| `CONTRATOS.md` | §2.x, §6 e §7 da impressora | §2.6, §5, §6 (linha `dockBadges`) e §8.7 |
| componente de camada/confirmação ("Esfriar tudo") | se a #29 criou um genérico | reaproveitar no lugar de `panel-sheet.tsx` |

`LOG.md`, `NOTCH2.md`, `CLAUDE.md` e `docs/**` são do orquestrador.

## 6. Testes do executor (no worktree)
**Host:** `notificacoes.test.ps1` estendido, sem abrir o banco real. Ponha `$NOTIF_MAP_MAX = 50` junto das outras constantes do teste e importe as funções novas pelo `Import-HostFunctions`.
- **§2b mapa no casamento:** mapa vence o AUMID (id do WhatsApp mapeado para o Spotify); mapa para chave fora de `$apps` = sem selo e `mapped` (não cai na heurística); `''` = `forgotten`, sem selo; id do mapa sem diferenciar maiúsculas; dois ids no mesmo app somam; mapa + heurística no mesmo app somam; `stats.rows` com os 4 estados e o alvo; chamada antiga com 3 argumentos dá o mesmo resultado de hoje.
- **`ConvertTo-NotificationMap`:** JSON (PSCustomObject) e hashtable; id vazio, id longo, caractere de controle, valor que não é texto, valor com `|`, valor sem `exe:`/`aumid:` e valor longo são descartados; `''` fica; ids iguais sem diferenciar maiúsculas ficam com o primeiro; 51 entradas viram 50; texto, lista ou número viram mapa vazio.
- **`Set-NotificationMapEntry` (tabela):** `map` de id pendente ok; id desconhecido dá `id`; o mesmo id com outro caso que o banco dá `id`; chave fora dos alvos dá `target`; chave com `|` dá `target`; `forget` grava `''`; `reset` de entrada existente (outro caso) ok; `reset` de entrada inexistente dá `id`; mapa cheio com id novo dá `full`, com id existente ok; ação desconhecida dá `action`; id que só está no mapa (sem pendência) aceita `map` e `forget`.
- **`ConvertTo-NotificationList`:** ordem dos grupos e dentro deles; 45 pendentes viram 40; entradas do mapa sem pendência com 0; `available` falso só com o mapa; `full`; alvos sem `|`.
- **`Get-NotificationAppName`:** Iniciar exato, família `!`, nome do registro (falso), id em caminho dá `powershell`, sem nada dá `''`, corte em 60.
- **`Invoke-NotificationMapAction`** com `Read-NotificationCounts`, `Save-NotchSection`, `Send-ToUi` e `Get-NotificationRegistryName` falsos: `watch on` manda a lista na hora, mesmo sem mudança; com `watch off` os `Update-NotificationBadges` seguintes não mandam lista; `map` grava em `notchSettings.dock.notificacoesMapa`, salva 1 vez, manda `dockBadges` com a chave nova e reenvia a lista; recusa: não salva, uma linha de log genérica sem id, lista reenviada; Modo Jogo: id novo é recusado **sem ler** (`reads = 0`), e `reset` funciona; `Reset-NotificationList` desliga; `ConvertTo-Json -Compress -Depth 5` da mensagem com 0 e com 1 app sai `"apps":[]` e `"apps":[{`.
- **§7 persistência** (no fim do arquivo): dot-source de `settings-extra.ps1` + `settings.ps1` com os falsos do `estilo.test.ps1` (`Add-NotchScreens`, `Use-NotchSettings` e `Update-QueueDispatch` sem efeito; `Save-NotchSection` captura `ConvertTo-NoteJson` → `ConvertFrom-Json`; `Read-NoteConfig` falso). O `Get-NotchSettings` lê o mapa. O `Save-NotchSettings` com uma mensagem da interface (sem mapa) **mantém** o mapa. Config sem mapa: o `dock` fica sem a chave (as mesmas 8 do `modos.test.ps1:132`). O `ConvertTo-UiDock` não tem o mapa. Ida e volta pelo JSON com ids que têm `!`, `{}`, `\` (o id do PowerShell) e valor `''`.
- **§4 privacidade:** a regex do log passa a barrar também `wantId|wantKey|dbId|manual|target|rows|mapNow`; os testes do SQL continuam iguais (o `notifications.cs` não muda); nova checagem: o `notifications.ps1` só lê o valor `DisplayName` do registro.
- **Rodar também:** `modos.test.ps1`, `estilo.test.ps1`, `neko.test.ps1` e `capacidades-modulos.test.ps1`.
- **Lint:** `host-lint.ps1 -Base <commit da main com a #29>`: sem `Add-Type` novo, parser, BOM, sem variável de topo duplicada, ordem de carga. `host-snapshot.ps1 -Base`: só funções e variáveis novas e as linhas do `notch2.ps1`/`settings.ps1`.
- **Fim de linha e dados reais:** `git ls-files --eol` nos arquivos mexidos; `config.json` e `notch2.log` reais com o mesmo hash antes e depois.

**Interface:** `cd notch2/ui && npm ci && npm run build && npm run lint`, depois `node --test tools/testes/*.test.mjs`. Novo `dock-notif-mapa.test.mjs` (`import './ts.mjs'`): `parseNotifList` com mensagem válida, lixo, estado desconhecido, `count` negativo ou fracionário, id vazio, corte de 100/60 e `target` não texto; `notifChipLabel`; `createNotifWatch` com 2 assinantes: 1 `on`, 1 `off` só no último.

**Preview** (`NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=44 node tools/preview.mjs <pasta-temporária>/n31 dock-notif-mapa dock-notificacoes-ajustes ajustes-modo-dock-completo`). Cena nova `tools/scenes/dock-notif-mapa.mjs`, imitando a `dock-notificacoes-ajustes`: confere que o `__sent` tem `dockNotifWatch on` e depois injeta `dockNotifList`; chip "2 sem ícone" na coluna, sem corte (o mesmo `settingsClip`), em M e G; folha com os 4 estados, mais "fora do dock agora" e um nome vazio (mostra o id); escolha do app: clicar em `data-notif-pick` manda `dockNotifMap {action:'map', id, key}`; Esc volta, Esc de novo fecha, e o notch continua aberto; `available: false` e `full: true`; tema Padrão e Floresta; ao fechar o Ajustes, sai `dockNotifWatch off`. Abra os PNGs: nada cortado, texto legível nos dois temas, folha dentro do cartão.

**Medir ids reais:** não precisa. Se o executor quiser conferir a forma, só `[Notch2.Notifications.Db]::CountByApp` imprimindo id e número no console. Nada em arquivo, log ou repositório.

## 7. Roteiro no notch real (orquestrador, com o Gustavo)
**Preparo:** avisar ("vou reabrir o notch, ~10 s"), `config.json.bak`, `npm run build`, reabrir pelo `conhost.exe --headless … -Reabrir`.
1. Modo Dock › Ajustes › Modo: o chip aparece ("N sem ícone" ou "Apps"). Abrir: "Captura de tela" (se ainda pendente) em "Sem ícone", e o Claude em "No dock · automático".
2. **WhatsApp** fechado na bandeja e não fixado: receber uma mensagem. Aparece em "Sem ícone" com o número e a dica. Fixar pela aba Apps (ou pelo botão "Fixar no dock"): passa para "No dock" e o selo aparece no ícone.
3. **Spotify** (toast de troca de música, se estiver ligado no app) e **Opera GX** (notificação de algum site): conferir em qual grupo caem e se o selo vai para o ícone certo. Anotar só "casou: sim/não".
4. "Associar a…" na "Captura de tela" → Explorador: o selo vai para o Explorador, e `notch.dock.notificacoesMapa` aparece no `config.json`. Mudar outro ajuste (Data): **o mapa continua no arquivo**. Reabrir o notch: continua associado. "Desfazer": volta.
5. "Esquecer" na "Captura de tela": sai da lista e não há selo. "Desfazer".
6. `modo-jogo.ativo` com a folha aberta: "Leitura pausada"; "Desfazer" funciona e "Associar" some. Apagar o arquivo.
7. Título com número (WhatsApp Web na aba ativa do Opera) + toast do Opera: o selo mostra o número do título, não a soma.
8. Esc pelo teclado (com o notch focado) volta e depois fecha a folha, sem fechar o painel.
9. Privacidade e desempenho: `Select-String` no `notch2.log` pelos ids vistos dá **0 linhas**; CPU parado nos ~2,4% de sempre.

Se der problema: voltar o `config.json.bak` e reabrir.

## 8. Riscos e como detectar
- **Mapa apagado ao salvar os Ajustes:** coberto pelo `Save-NotchSettings`, pelo teste da §7 e pelo passo 4 do roteiro.
- **`ConvertFrom-Json` do 5.1 recusa chaves iguais sem diferenciar maiúsculas e o `Read-NoteConfig` devolve `$null`** (todos os ajustes voltariam ao padrão e seriam regravados): o mapa em memória nunca tem duplicata sem diferenciar maiúsculas (dedupe na leitura e na ação, com teste). Nunca escrever o mapa por outro caminho.
- **Chave do dock instável:** caminho com versão (ex.: `discord\app-1.0.9\…`) muda numa atualização, e a entrada fica "fora do dock agora" até ser trocada. Chave com `|` nunca vira alvo.
- **Nome não encontrado:** mostra o id. O `DisplayName` do registro não foi verificado para Spotify/Opera; o roteiro mostra.
- **Coluna do Dock cortada:** o chip fica na mesma linha; `settingsClip` em M e G.
- **Chip e folha com o mesmo vigia:** o contador do `createNotifWatch`, com teste.
- **Esc sem foco:** o notch é NOACTIVATE, então o Esc só chega com o teclado ligado. X e Voltar resolvem pelo mouse.
- **PowerShell:** locais com nome único (lição do `$limit`); `@(...)` em toda lista que vai para o JSON; os `.ps1` já têm BOM: editar com o Edit tool sem converter o fim de linha; `[math]::Max` com `0.0` se precisar.
- **Esquema do banco mudar numa Insider:** como hoje (capacidade falsa, sem linha nem chip).

## 9. Perguntas (respostas recomendadas, já adotadas)
1. "Esquecer" num app sem ícone → **parar de listar e nunca dar selo**. Desfazer a associação é o botão separado "Desfazer".
2. Mostrar também os apps que casaram sozinhos ("No dock · automático", com "Trocar…") para corrigir casamento errado → **sim**.
3. Botão "Fixar no dock" na linha do app sem ícone que está no Menu Iniciar (resolve o WhatsApp na bandeja com 1 clique) → **sim, como passo 13** (~40 linhas a mais).
4. Limite de 50 ajustes no mapa → **ok**.
