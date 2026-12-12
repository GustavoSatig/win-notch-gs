# Notch 2.0: contratos

Fase AI: Contratos, módulos e capacidades. O que a interface, o host e o hook do Claude Code combinam entre si. Serve para quem for escrever outro host (ex.: Linux com Tauri) ou outro produtor dos arquivos (ex.: outra ferramenta de IA).
Os tipos de verdade estão em `ui/src/contracts/`: `messages.ts` (ponte) e `files.ts` (arquivos). Este documento explica o que os tipos não dizem: quem manda, quando, e o que existe só no Windows.

**Regra para não envelhecer:** mensagem nova ou arquivo novo = tipo em `contracts/` **e** linha neste documento, no mesmo commit. O compilador força o tipo; só a revisão força este texto.

Sumário: 1. Transporte · 2. Mensagens · 3. Arquivos · 4. Pasta de dados · 5. Configuração pt ↔ en · 6. Capacidades · 7. Módulos · 8. Host Linux

---

## 1. Transporte

A interface nunca fala com o WebView2 direto: usa `ui/src/lib/transport.ts`.

| Transporte | Quando | Enviar (UI -> host) | Receber (host -> UI) |
| :--- | :--- | :--- | :--- |
| `webview2` | `window.chrome.webview` existe (host do Windows) | `window.chrome.webview.postMessage(obj)` | evento `message` do `window.chrome.webview`, objeto em `event.data` |
| `tauri` (contrato, ainda não implementado) | host em Tauri | `invoke('notch_message', { message })` | `listen('notch://host-message', e => e.payload)` |
| `none` | navegador comum (desenvolvimento, preview) | só registra no console em modo dev | nunca recebe |

Regras do transporte, valem para qualquer host:
- Mensagem = um objeto JSON com o campo `type`. Sem resposta direta: toda resposta chega como outra mensagem do host.
- O host entrega as mensagens na ordem em que as gerou e nunca bloqueia a interface esperando resposta dela.
- A primeira mensagem da interface é `ready`. Só depois dela o host manda o estado inicial (`hello`, `winKeyState`, `claude`, `media`, `notchConfig`, `placement`, `screens`, `queue`, `agenda`, `battery`, `capabilities` e o resto; a ordem exata está no tratamento de `ready` em `notch2.ps1`). A tecla Win só é capturada depois do `ready`.
- Mensagem desconhecida é ignorada nos dois lados (permite versões diferentes convivendo).

## 2. Mensagens

Notação: **H->U** = host para interface; **U->H** = interface para host. "Sob demanda" = a interface pediu; "vigia" = o host manda sozinho enquanto a tela correspondente observa (`*Watch`).

### 2.1 Ciclo de vida e janela

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `ready` | U->H | uma vez, quando a interface carregou (ou recarregou). Dispara o estado inicial |
| `hello` | H->U | depois do `ready`: versão do host, do WebView2 e escala (DPI) |
| `ping` / `pong` | U->H / H->U | teste de latência da ponte (tela Sobre) |
| `stats` | U->H, H->U | a interface pede; o host devolve memória do host e do WebView2 |
| `bounds` | U->H | sempre que o tamanho do que está visível muda: `{ x, y, w, h }` em px de CSS, o retângulo que contém tudo. O host recorta a janela a ele (veja a tabela do Linux: região clicável). **Só no Modo Dock** vem também `rects: { x, y, w, h }[]` (1 ou 2: a base, dock ou Neko sentado, e o cartão em cima dela): a área clicável vira a união deles (`SetWindowRgn` com a região combinada) e o host confere o mouse em cada retângulo, então o clique ao lado de um menu estreito atravessa para o app de baixo. Lista vazia, com mais de 4 itens ou com algum inválido: o host usa só o retângulo que contém tudo. No Modo Notch `rects` não vem e nada muda |
| `panel` | U->H | o painel abriu ou fechou (o host libera ou prende o mouse e a barra) |
| `pointer` | H->U | o mouse entrou ou saiu da janela (o host mede o mouse; a interface não recebe eventos fora da região) |
| `dragStart` / `dragEnd` / `resetPlace` / `screenMove` | U->H | arrastar o notch, voltar ao centro e mudar de tela. No Modo Dock a interface não manda `dragStart`/`dragEnd` e o host ignora os três primeiros (o dock fica sempre no centro da base; mudar de tela é `screenMove`). Trocar de modo não tem mensagem própria: vai no `notchConfigSave` (`layout`) |
| `placement` | H->U | posição atual: `{ dx, floating, up, dragging, moved, layout, edgeGap, edge }`. `layout` (`notch` \| `dock`) é o modo em que o host **já pôs a janela**: a interface desenha o dock por ele, não pelo ajuste salvo (evita um dock no topo enquanto a janela ainda não mudou de lugar). No Dock: `floating: true`, `up: true`, `moved: false`, `edgeGap: 6`. `edge` (`bottom` | `top`; ausente = `bottom`) é a borda da tela onde o host pôs o dock: no topo (`dock.borda = topo`) vem `edge: 'top'`, `floating: false`, `up: false`, `edgeGap: 0`, `layout: 'dock'`; fora do Modo Dock é sempre `bottom`. O Linux não manda `edge` |
| `screens` | H->U | telas disponíveis e a tela do notch |
| `quit` | U->H | Ajustes › Sobre › Sair |

### 2.2 Ajustes e capacidades

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `notchConfig` | U->H pede, H->U entrega | pedido depois do `ready`; entrega também depois de salvar. Conteúdo = ajustes em inglês (seção 5) |
| `notchConfigSave` | U->H | a cada mudança nos Ajustes (manda o conjunto inteiro). O host valida, grava, reaplica e responde com `notchConfig`. Trocar `layout` (quadros de Ajustes › Modo ou menu "Virar dock/notch") muda a janela de lugar, aplica a barra do Windows que o modo novo lembra e a reserva (seção 5.2) |
| `gameConfig` / `gameConfigSave` | U->H / H->U | ajustes do Modo Jogo (apps a fechar, etc.) |
| `capabilities` | H->U | depois do `ready`. Veja a seção 6 |
| `about` / `maintenance` | H->U / U->H | tela Sobre: versão, caminhos e ações (reiniciar, abrir pasta, atualizar) |
| `nekoSkins` | U->H pede (ou relê: botão "Recarregar"); H->U entrega, no `ready` e sozinho quando a pasta `neko/` muda (vigia) | bichos e enfeites importados: `{ skins: { file, data }[], accessories: { file, data }[], errors: { file, message }[] }`. O host só confere quantidade, tamanho e se é JSON (com `slot` = enfeite, senão bicho) e regrava o JSON (estrito); a interface valida cada `data` com `parseSkin`/`parseAccessory` (`lib/neko-skin.ts`) e junta aos embutidos (`buildCatalog` em `lib/neko-skins.ts`): `id` de embutido ou repetido fica de fora, com aviso. Nada do arquivo vira HTML: só formas validadas e texto |
| `nekoSkinsFolder` | U->H | Ajustes › Neko › Aparência › "Abrir pasta": cria `neko/`, liga a vigia, manda `nekoSkins` e abre a pasta no gerenciador de arquivos |

### 2.3 Claude Code

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `claude` | H->U | quando a pasta de sessões muda: sessões, pedidos pendentes e aviso de limite (a partir dos arquivos da seção 3). Cada sessão e cada pedido pode trazer `origem` (inclusive `desktop`, a aba Code do app Claude Desktop). Pedidos com id `desk-<hash>` não vêm de hook: o host os grava ao ler a janela do app (UI Automation) |
| `permission` | U->H | clique em Permitir, Negar, Terminal ou (perguntas) Responder com as escolhas. O host grava `respostas/<id>.json` |
| `focus` | U->H | trazer à frente a janela do projeto da sessão. `origin` (opcional, `ClaudeSessionOrigin`) diz de onde a sessão veio: `desktop` traz o app Claude Desktop em vez da janela do VS Code |
| `sound` | U->H | tocar um dos sons (`done`, `attention`, `focus`) |
| `agents` | H->U | subagentes por sessão (arquivos de `agentes/`) |
| `usage` | H->U | uso das contas de IA (arquivos de `uso/`). Cada fonte pode trazer `via`: `cache` (cache do Claude Code, `~/.claude.json`), `desktop` (histórico do Claude Desktop) ou ausente (status line). **Uma fonte por conta do Claude** (até 4): `fonte` = `claude-<chave>`, com `conta` (a chave) e `plano` (rótulo padrão da conta); sem conta legível a fonte é `claude`. Ver "Uso por conta" na seção 3 |
| `usageStatus` / `usageInstall` | U->H pede ou age; `usageStatus` H->U responde | estado da status line do Claude e instalar/remover |
| `claudeHealth` / `claudeFix` / `claudeFixResult` / `vscodeTerminal` | U->H pede ou age; H->U responde | confere e conserta a integração (hooks, status line, opção do VS Code) |
| `queue` | U->H pede; H->U entrega | fila de prompts anotados |
| `queueAdd` / `queuePaste` / `queueTarget` / `queueRemove` / `queueUp` / `queueUse` | U->H | editar a fila; `queueUse` copia e foca a sessão (`origin` opcional, como em `focus`) |
| `queueSent` | H->U | um item foi entregue a uma sessão pelo hook (Sim na pergunta do fim da vez) |

### 2.4 Mídia, som e rede

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `media` | H->U sessões de mídia; U->H comando (`play`, `pause`, `next`...) | a cada mudança de faixa ou estado |
| `mediaFocus` | U->H | trazer o player à frente |
| `image` | H->U | capa e ícones, em base64, chaveados (`key`) |
| `audio` / `audioWatch` / `audioDefault` / `audioApp` / `volume` / `mute` / `micMute` | H->U estado; U->H comandos | tela de som aberta (vigia); `audioDefault`: o host confere o padrão depois de trocar e, se não pegou (ou o Windows deu erro), abre `ms-settings:sound` e reenvia `audio` para desfazer o que a interface já mostrava |
| `audioPeaks` | H->U `{ master: 0-100 \| null, apps: [{ pid, peak 0-100 }] }` | tela de som aberta: a cada 100 ms e só se mudou (silêncio repetido não manda), escala de -60 a 0 dB como o `micTest`; `pid` 0 = sons do sistema, sessões do mesmo app somadas pelo maior pico; para com o `audioWatch` desligado. Sem capacidade: o host Linux nunca manda e a interface só desenha a barra depois do primeiro |
| `soundTest` / `micTest` / `micRecord` | U->H pede; H->U `micTest` mostra o nível | testes de alto-falante e microfone |
| `network` / `netWatch` / `wifiConnect` / `wifiScan` / `wifiForget` / `wifiJoin` / `wifiJoinResult` | U->H comandos; H->U estado e resultado | tela de rede aberta (vigia); `wifiJoin` entra em rede nova com senha |

### 2.5 Máquina (aba Note, painel de aparelho)

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `controls` / `deviceWatch` | H->U / U->H | brilho, volume, rádios (Wi-Fi, Bluetooth), modo de energia, layout de teclado, GPU |
| `brightness` / `radio` / `gameMode` / `avell` / `powerMode` / `kbLayout` / `launch` / `keyboard` / `taskbarKey` | U->H | comandos dos botões do painel. `launch.target` (Windows): `settings`, `taskmgr`, `snip`, `wifi`, `lock` e, para o menu "Windows" da aba Apps, `nightlight` e `access` (telas de `ms-settings:`; `airplane` e `hotspot` continuam na lista do host, mas a interface não manda mais: viraram os botões da fileira `quickAction`). Do menu do ⊞ do dock (botão direito; a interface confirma antes com um segundo clique em 4 s): `sleep` (API do Windows, nunca `rundll32 powrprof.dll`), `restart` (`shutdown /r /t 0`), `shutdown` (`/s /t 0`), `signout` (`/l`), `devmgmt` e `terminal` (`wt.exe`, ou `powershell.exe`). Esses alvos de energia só o menu manda: a API local e o launcher da busca não os têm. No Linux: `systemctl suspend|reboot|poweroff`, `i3-msg exit` / `cinnamon-session-quit`; `devmgmt` não existe. `taskbarKey.key` (a lista é a de `$TASKBAR_SHORTCUTS` e de `TaskbarKey`; chave fora dela é ignorada): `start`, `notifications`, `quick`, `tray`, `desktop`, `search`, `taskview` (Win+Tab), `powerMenu` (Win+X), `project` (Win+P) e `cast` (Win+K) |
| `system` / `miniSystem` | H->U | CPU, RAM, GPU, bateria (painel aberto) e o resumo do notch fechado |
| `game` / `fps` / `gameSummary` | H->U | Modo Jogo ligou ou desligou; FPS do jogo da frente; resumo ao sair do jogo |
| `bluetooth` / `btWatch` / `btLink` | H->U / U->H | aparelhos pareados, conectar e desconectar |
| `quick` / `quickWatch` | H->U / U->H | fileira Avião, Hotspot e Projetar da aba Note (só com a capacidade `quickSettings`; `host/quick-settings.ps1`). `quickWatch { on }`: a fileira está na tela (o host lê a cada 3 s e só manda se mudou). `quick { airplane:{available,on}, hotspot:{available,on,busy,reason,ssid,clients,max}, display:{available,mode,busy} }`; `reason`: `noInternet`, `policy`, `hardware`, `wifiOff`, `failed` ou `null` (por que não dá, ou a última falha por ~12 s); `display.mode`: `internal` (só esta tela), `clone`, `extend`, `external` (só a segunda) ou `null`; `display.available` = 2 telas ou mais ligadas. A senha do hotspot nunca vai em `quick` |
| `quickAction` | U->H | `{ action: 'airplane', on }`, `{ action: 'hotspot', on }` ou `{ action: 'display', mode }` (`on` tem que ser booleano; `mode` só um dos 4 acima, o host recusa o resto e o modo que já é o atual; um pedido de cada tipo por vez). Avião: `IRadioManager` do Windows (todos os rádios de uma vez); Hotspot: WinRT `NetworkOperatorTetheringManager` da conexão com a internet; Projetar: `SetDisplayConfig` (o mesmo do Win+P). Depois de projetar o host reinicia sozinho (as telas mudaram: `StateWatch.DisplayKey`). Responde com `quick` na hora (ocupado) e ao terminar |
| `hotspotPassword` | U->H pede; H->U entrega | `{ type: 'hotspotPassword' }` → `{ type: 'hotspotPassword', value: string \| null }`. Só a pedido ("Mostrar senha" na folha do hotspot); fora do estado, nunca no log, e a interface esconde sozinha em 20 s |
| `battery` | U->H pede; H->U entrega | bateria dos acessórios (mouse, fone, controle) |
| `bgWatch` / `bgStartup` / `bgKill` / `bgRunning` | U->H / H->U | itens de inicialização e apps em segundo plano |
| `dockerCheck` / `dockerInstalled` / `dockerWatch` / `docker` / `dockerAction` / `dockerLogs` / `dockerOpen` / `dockerProject` | U->H comandos; H->U estado | tela Docker aberta (vigia); `dockerInstalled` diz se o `docker` existe |

### 2.6 Agenda, apps, barra e dock

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `agenda` / `agendaAdd` / `agendaEdit` / `agendaRemove` / `agendaRefresh` | U->H pede ou edita; H->U `agenda` entrega | calendários iCal e próximos eventos; atualiza a cada poucos minutos |
| `meetingOpen` | U->H | abrir o link da reunião |
| `appsWatch` / `appList` / `windows` / `appLaunch` / `windowFocus` / `appPin` / `appIcons` | U->H / H->U | aba Apps: lista do Iniciar, fixados, janelas abertas e ícones |
| `dockWatch` / `dock` / `dockStatus` / `dockClick` / `dockLaunch` / `dockWindow` / `dockPin` / `dockPinMove` | U->H / H->U | dock quando o notch vira barra; no Modo Notch o `dockWatch` também liga com a aba Apps aberta (prévia das janelas dos fixados). O botão do meio e o Shift+clique são só da interface: no ícone mandam `dockLaunch`, na linha ou no bloco da prévia o do meio manda `dockWindow` `close`. Arquivo arrastado parado 0,6 s sobre um ícone manda `dockWindow` `focus` da primeira janela. `dockStatus` ganha `kb?: { current: string \| null; layouts: { id, label, name }[] }` (formato de `Get-KeyboardState`; só quando há mais de um layout instalado, senão a chave não vem): a interface mostra o indicador e o clique manda `kbLayout` com o id do próximo layout. A roda do mouse nos ícones de status manda `volume` (passo de 2); o host reenvia o `dockStatus` ~0,5 s depois de um `volume` ou `kbLayout`. `dockPinMove { key, before: string \| null }` (U->H) reordena os fixados arrastando o ícone: o fixado `key` vai para antes do fixado `before` (`null` = depois do último). O host confere as duas chaves na última lista mandada (os dois têm que ser fixados; chave desconhecida, app não fixado ou `before` igual a `key` não muda nada), grava o `apps.json` e responde com `dock` e `appList` (a aba Apps vê a ordem nova). A interface só manda quando a ordem dos fixados muda e mostra a ordem nova na hora, até o `dock` do host chegar (ou ~1,5 s, se ele recusar). Com `dock.openFirst` ligado a faixa continua com os apps com janela antes dos fechados, então a ordem gravada vale dentro de cada grupo |
| `dockThumbs` | U->H | `{ items: { id, x, y, w, h }[] }`: miniaturas ao vivo das janelas na prévia do dock (blocos de 1 a 4 janelas). Cada item é a caixa do espaço da miniatura em **px de CSS** (viewport), `id` = janela da última lista `dock`. `items: []` tira todas. A interface só manda com o cartão da prévia **parado** (fim da animação), `dock.thumbnails` ligado, capacidade `dockThumbs` e fora do Modo Jogo, e manda `[]` **antes** de qualquer mudança (outro app, outro número de janelas, fechar o cartão). No máximo 6 itens. O host confere de novo (dock observando, fora do Modo Jogo e da tela cheia, ids da última lista, caixa inteira dentro da área clicável de `bounds`, no máximo 6) e descarta o que não passar. O DWM desenha a janela ao vivo **por cima** do WebView2 e **não recorta pela região da janela**; por isso o host tira todas as miniaturas antes de qualquer `bounds` que deixe uma fora da região, no `ready`, no `ProcessFailed`, ao fechar, na mudança de escala (DPI), ao entrar em tela cheia e ao ligar o Modo Jogo. Nenhum pixel passa pelo host (nem disco, nem log). Só Windows (`host/dock-thumbs.ps1`/`.cs`); o Linux ignora |
| `dockThumbsShown` | H->U | `{ ids: string[] }`: as janelas com miniatura desenhada agora (a interface esconde o ícone do bloco só dessas; a janela minimizada sem imagem fica com o ícone). Só quando a lista muda; `ids: []` quando o host tira tudo por conta própria |
| `dockJump` | U->H | `{ key: string }`: o menu do botão direito do app `key` (a chave do `dock`) abriu e a interface tem a capacidade `dockJump`. O host lê os **recentes** do app (jump list do Windows, `IApplicationDocumentLists`, `host/jumplist.cs`) e responde com `dockJumpList`. Só no Modo Dock, fora do Modo Jogo e da tela cheia; `key` fora da última lista `dock` não lê nada (responde `items: []`). Pedido novo descarta o anterior |
| `dockJumpList` | H->U | `{ key: string; items: { id: string; name: string; icon: string \| null }[] }`: no máximo **5** recentes do app `key` (mais novos primeiro; pula item sem nome, `\\servidor` e unidade de rede). `id` é opaco (`j<geração>-<n>`) e só vale para `dockJumpOpen` (o host guarda a última lista só na memória, 10 min); `name` é o nome do arquivo ou pasta, **só para a tela** (nunca vai a log, disco ou cache; o `notch2.log` leva só a chave do app e o `hr` do erro); `icon` é a chave `app:jump:<tipo>` (o tipo é a extensão em minúsculas, `pasta` ou `item`, nunca o nome) e o ícone chega depois por `image` (cache em `lib/app-icons`; a interface não pede), ou `null` sem ícone. `items: []` quando não há lista, Modo Jogo, tela cheia, passou de 1,5 s ou deu erro: a seção "Recentes" não aparece. A interface descarta o que não tem `id` e `name` em texto e mostra no máximo as linhas que cabem na janela (`dockJumpFit`, `lib/dock.ts`) |
| `dockJumpOpen` | U->H | `{ key: string; id: string }`: abrir o recente `id` com o próprio app. O host só aceita `key` e `id` da **última** `dockJumpList` que mandou (e com menos de 10 min); a interface nunca manda caminho. Abre pelo link do item, pelo AUMID (app da Loja) ou pelo `.exe` do app, e por último pelo próprio item no shell; falha só vira uma linha genérica com o código no log, sem o nome |
| `dockBadges` | H->U | `{ counts: { [chaveDoApp: string]: number } }`: notificações (toasts) **pendentes na Central de Notificações do Windows** de cada app do dock; a chave é a mesma do `dock` (`aumid:…` / `exe:…`). Só apps com número > 0; `counts: {}` quando acabam (limpou na Central, Modo Jogo, tela cheia, ajuste desligado ou dock fora da tela). O host manda **só quando o mapa muda** e a interface zera no `hello`. Só o **número**: o host lê `HandlerId`, `Type`, `PrimaryId` e `COUNT(*)` do `wpndatabase.db` (só leitura, aberto e fechado a cada leitura) e, para o selo, nunca o conteúdo (`Payload`: só a lista `notifFeed`, abaixo, o lê), a `Tag` nem o `Group`; nada vai para disco e o log só tem números. O número já **desconta** as notificações dispensadas só no notch (`notifHide`). Lê quando o Windows grava no `wpndatabase.db-wal` (debounce de 500 ms, sem polling), quando a lista `dock` muda e quando o ajuste, o Modo Jogo ou a tela cheia mudam. A interface mostra esse número no selo do ícone **só quando o título das janelas não anuncia um** (não soma os dois) e também em app sem janela (fixado fechado, na bandeja); a dica diz "N novas". Só com a capacidade `dockBadges` e `dock.notificacoes` ligado. Apps do banco que o host não consegue ligar a um app do dock ficam de fora (sem selo), a menos que você os associe à mão (`dockNotifMap`, mapa manual abaixo; o mapa vence a heurística) |
| `dockNotifWatch` | U->H | `{ on: boolean }`: a linha "Notificações por app" de Ajustes › Dock (só no layout Dock) ou a folha dela (também no Modo Notch) está na tela. Com `on: true` o host manda `dockNotifList` na hora e pede uma leitura; depois manda só quando a lista muda. Com `on: false`, para. O host zera no `ready`. A interface conta os assinantes (a linha e a folha usam a mesma lista): o primeiro manda `on: true` e o último `on: false` |
| `dockNotifList` | H->U | `{ available: boolean; full: boolean; apps: NotifApp[]; targets: NotifTarget[] }` (tipos em `ui/src/lib/dock-notif-map.ts`). `NotifApp = { id; name; count; state: 'unmatched' \| 'auto' \| 'mapped' \| 'forgotten'; target: string \| null; pinnable?: true }`: `id` é o id do app no banco da Central, `name` o nome legível ou `''` (a interface mostra o id; vem do índice do Iniciar e, sem ele, do `DisplayName` em `HKCU\Software\Classes\AppUserModelId\<id>`, e para id em forma de caminho do nome do `.exe`; até 60 caracteres), `count` o número pendente, `target` a chave do app do dock (`auto` e `mapped`; `mapped` pode apontar para app que não está no dock agora) e `pinnable` marca o `unmatched` que tem app no Menu Iniciar. `apps` = os ids pendentes da última leitura (no máximo **40**) mais as entradas do mapa sem pendência (`count: 0`, no máximo **50**); ordem `unmatched`, `auto`, `mapped`, `forgotten` e, em cada grupo, `count` decrescente e depois nome. Com `available: false` (Modo Jogo, tela cheia, ajuste desligado ou dock fora da tela) só as entradas do mapa, todas com `count: 0`. `NotifTarget = { key; name; icon }`: os apps do dock na ordem, sem as chaves de janela instável (com `\|`); `icon` é a chave `app:*` do `dock`. `full`: o mapa tem 50 entradas. Só o nome e o número: o texto das notificações nunca é lido |
| `dockNotifMap` | U->H | `{ action: 'map' \| 'forget' \| 'reset' \| 'pin'; id: string; key?: string }`. O host valida (nunca confia em valor solto da interface) e, se recusar, só reenvia a `dockNotifList`. `id`: até 256 caracteres, sem caractere de controle; vale se for igual (mesmo caso) a um id que o banco devolveu **numa leitura feita na hora da ação**, ou se já está no mapa (sem diferenciar maiúsculas; o host usa a chave guardada); id novo exige leitura permitida (Modo Jogo, tela cheia, ajuste desligado e dock fora da tela recusam **sem abrir o banco**). `map` (`key` igual a uma chave de `targets` agora) associa o id ao app do dock; `forget` grava `''` (esquecido: sem selo e fora da lista de "sem ícone"); `reset` apaga a entrada (só de id que está no mapa; funciona também em Modo Jogo); `pin` fixa no dock o app do Menu Iniciar dono do id (só id pendente; não mexe no mapa; `Invoke-AppsAction appPin`). Id novo com o mapa cheio é recusado (`full`). Recusa: uma linha de log genérica `Notificações: ajuste do mapa recusado (<motivo>)` (`action`, `id`, `target`, `full` ou `read`; nunca o id nem a chave) e a lista reenviada. Sucesso: grava `notch.dock.notificacoesMapa`, relê na hora (manda `dockBadges` se o selo mudou) e reenvia a lista |
| `notifFeedWatch` | U->H | `{ on: boolean }`: os Avisos (sino) estão abertos e a interface tem a seção "Windows" (capacidade `notifList`). Com `on: true` o host lê a lista na hora e manda `notifFeed`; depois manda só quando a lista muda (o vigia do `-wal` é o do selo; liga se o dock **ou** a lista precisar, nos dois modos). Com `on: false`, para e **esquece** a lista (nada de título ou texto fica no host). A interface conta os assinantes e zera tudo ao fechar os Avisos; o host zera no `ready` |
| `notifFeed` | H->U | `{ available: boolean; reason?: 'off' \| 'game' \| 'fullscreen' \| 'error'; items: NotifFeedItem[]; apps: NotifFeedApp[]; truncated: boolean; hidden: number }` (tipos e validação em `ui/src/lib/notif-feed.ts`, `parseNotifFeed`). `NotifFeedItem = { id: string; app: string; title: string; body: string; at: number \| null }`: `id` = `Notification.Id` (só dígitos), `app` = id do app no banco, `title`/`body` = texto do toast **só para a tela** (título até 120 e corpo até 500 caracteres no host; a interface corta de novo em 200/600), `at` = hora da chegada em ms de época (`null` se o banco não tem). `NotifFeedApp = { id; name; key: string \| null; startId: string \| null; icon: string \| null; count }`: `key` = chave do app no dock (`aumid:…`/`exe:…`; é o que o filtro do selo compara), `startId` = app do Menu Iniciar (para abrir), `icon` = chave `app:*` do ícone (mesma regra do `dock`), `count` = quantas notificações visíveis. `items` = as **100 mais novas** não ocultas, da mais nova para a mais antiga (`truncated: true` quando há mais pendentes que isso; a interface avisa "Mostrando as N mais novas"); notificação oculta sai da lista **sem** ser trocada por outra mais velha. `hidden` = quantas notificações pendentes estão ocultas agora. Com `available: false` (`reason`: `off` = ajuste `dock.notificacoes` desligado ou vigia parado, `game` = Modo Jogo, `fullscreen` = tela cheia, `error` = leitura falhou) `items` e `apps` vêm vazios e **o banco nem é aberto** (menos em `error`, que tenta de novo no próximo evento). Só manda quando a lista muda (a assinatura não contém texto). Só com a capacidade `notifList`; o Linux nunca manda |
| `notifHide` | U->H | `{ action: 'hide'; ids?: string[]; app?: string }` ou `{ action: 'restore' }`. Esconde **só no notch** (nada é apagado nem escrito no `wpndatabase.db`; o toast continua na Central do Windows). `ids`: até 100, só dígitos (`^\d{1,19}$`), conferidos contra os ids pendentes da **última leitura**; `app`: id de app (até 256 caracteres, sem caractere de controle) que a última leitura devolveu, esconde todas as dele; `restore` devolve todas. O host valida tudo (lote ruim inteiro é recusado) e, se recusar, só reenvia o `notifFeed`: uma linha de log fixa `Notificações: pedido de ocultar recusado` (sem motivo e sem valor). Sucesso: o log diz só `Notificações: N ocultas`; grava `notificacoes-ocultas.json` (pasta de dados; **só números** — `Notification.Id`, no máximo **500**, e a cada leitura boa ficam só os que ainda estão pendentes; nenhum id de app, nenhum texto), relê na hora e manda `notifFeed` e `dockBadges` (o selo desconta as ocultas) |
| `notifOpen` | U->H | `{ app: string }`: traz o app da notificação para a frente (a janela do dock, se existir; senão abre pelo Menu Iniciar) e a interface fecha o painel. `app` = id de app que a última leitura devolveu (senão recusado). Não apaga nem marca nada na Central do Windows |
| `dockAttention` | H->U | `{ window, on }`: no Modo Dock com a barra do Windows escondida, um app pediu atenção (pisca). A barra do Windows sobe (o aviso do shell chega junto com a subida; apagar o piscar não a baixa). O host marca o app como piscando no `dock`; a interface mostra o dock até `on: false` (o app veio para a frente ou fechou). `window` é o id da janela |

### 2.7 Tecla Win e bandeja (só Windows)

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `winKeyState` | H->U | estado da captura da tecla Win: `state` = `off` (desligada nos Ajustes) \| `on` \| `paused` \| `error`; `reason` (só em `paused`) = `game` \| `fullscreen` \| `anticheat` \| `noUi` \| `null`. Mandado quando muda e quando a interface carrega |
| `keyOsd` | H->U | só com a capacidade `keyOsd`: o gancho engoliu uma tecla de volume ou mudo e o host já mudou o volume pelo Core Audio. `kind` = `volume` (teclas + e −, passo de 2 pontos igual ao do Windows; tecla segurada junta os passos e manda o resultado final) \| `mute` (tecla de mudo); `value` = volume 0…100 depois da tecla; `muted` = mudo ligado. A interface mostra a barra do notch (cartão `volume`: ícone, barra e número ou "Mudo") por 1,5 s depois da última tecla, no Modo Notch e em cima do dock no Modo Dock; perde só para pedido do Claude, painel, menus, "terminou", reunião e foco. O host também manda `controls` com o volume novo. Pausa (as teclas voltam ao Windows, que mostra o aviso dele): Modo Jogo, tela cheia, anti-cheat aberto, ajuste desligado; se o Core Audio falhar a própria tecla é devolvida ao Windows |
| `shellOpen` | H->U | o host pede para abrir uma parte do notch (`part`: `apps` busca de apps \| `notices` Avisos \| `device` aba Note \| `tray` Apps › Bandeja) ou, com `part: 'slot'`, `index` 1…9: Win+1…9 (Modo Dock, opção `teclaWin.numeros` ligada) pedem o mesmo que o clique na vaga N do dock, na ordem em que a barra mostra (a vaga 1 é o primeiro app; ⊞, Visão de tarefas e os outros botões não contam). Só vale entre as vagas à vista (sem rolar) e o host só pede se a interface contou aquela vaga em `dockSlots`. Win+Alt+N e Win+T não são mapeados |
| `shellAck` | U->H | a interface confirma o `shellOpen` (mesmo `part`; `slot` para Win+1…9). Sem o `shellAck` em 1 s o host devolve a tecla Win ao Windows até a interface voltar |
| `dockSlots` | U->H | `visible` (0…9): quantas vagas de app do dock estão à vista agora (0 = dock fora da tela, interface sem a captura da tecla Win ou barra saindo). A interface manda quando muda e ao montar a barra; o host zera no `ready`. O gancho da tecla Win só engole Win+N se N ≤ `visible` e o Modo Dock está ligado; senão o dígito passa para o Windows. Sem a capacidade `winKey` a interface não manda |
| `trayWatch` | U->H | liga e desliga a leitura da bandeja (`on`): só lê enquanto a interface usa a lista. `full` (ausente = `true`): `true` = lista completa à mostra (menu do "^", Apps › Bandeja): lê tudo a cada 3 s; `false` = só o dock mostra os ícones promovidos: leitura **leve** a cada 5 s (só `IsPromoted`, só os processos desses `.exe`, sem abrir handle nos outros; o registro dos promovidos e a lista de processos são relidos a cada 30 s; entre uma releitura e outra só se confere se os processos já conhecidos continuam vivos, então um app aberto nesse meio tempo aparece em até 30 s). A leitura leve para sozinha com Modo Jogo, app em tela cheia, `dock.bandeja` desligado ou algum anti-cheat rodando (`faceitclient`, `faceitservice`, `GCAC`): nesse caso o host não consulta nenhum processo. A lista só vai à interface quando muda |
| `tray` | H->U | ícones da bandeja do Windows e do "mostrar ícones ocultos": `items` com `id`, `name`, `tooltip`, `icon` (chave de `image`), `open` (`window` \| `launch` \| `url` \| `note` \| `click` \| `none`; `click` = o item tem ícone ao vivo e o host manda o clique esquerdo ao app, como o Windows), `hasWindow`, `promoted`, `menu` (o host tem os dados ao vivo do ícone: o botão direito abre o menu do próprio app) e `close` (o app pode ser fechado por aqui: não é do notch, do Windows nem anti-cheat) (o ícone está à vista na barra do Windows, fora do "^"; basta uma das versões do mesmo `.exe` no registro estar promovida), mais `full` (ausente = `true`): `false` = lista da leitura leve, só com os promovidos. O dock mostra até 6 itens promovidos antes do "^" (os que a largura deixa; ver `dock.bandeja`); clique = `trayOpen`; botão direito = `trayMenu` quando o item tem `menu`, senão `taskbarKey` `tray` (Win+B). Em Apps › Bandeja e no menu do "^" o botão direito abre o minimenu do notch (Menu do app, Abrir, Fechar); o rodapé "Bandeja do Windows" saiu. Host sem os campos novos (antigo): `menu` e `close` ausentes valem falso |
| `trayOpen` | U->H | clique num ícone da bandeja (`id`): o host faz o que o item diz em `open`; só aceita ids da última lista que ele mandou. `mode: 'app'` (ausente = o que o item diz): o "Abrir" do minimenu, que traz o app (janela ou abertura) sem mandar o clique ao ícone; se não há outro jeito de abrir o app, cai no clique do ícone |
| `trayMenu` | U->H | `id`: abre o **menu nativo do app** do item, junto do mouse (o host manda o botão direito ao ícone ao vivo, com a bandeja falsa respondendo a posição do mouse a `Shell_NotifyIconGetRect`). Só ids da última lista e só itens com `menu`; senão só um aviso no log |
| `trayClose` | U->H | `id`: pede ao app que feche (`WM_CLOSE` em todas as janelas de topo dos processos de hoje do `.exe`, como o `taskkill` sem `/F`). O host responde `trayCloseState`. Item sem `close` (protegido) é recusado |
| `trayKill` | U->H | `id`: força o fim do app (`Stop-Process -Force`). Só vale se o último estado desse id foi `stuck` há menos de 60 s e o item tem `close`; fora disso responde `refused` |
| `trayCloseState` | H->U | `id` e `state`: `closing` (pedido mandado, esperando) \| `closed` (todos os processos saíram) \| `stuck` (não fechou em 5 s: a interface oferece "Forçar") \| `refused` (item protegido, fora da lista ou `trayKill` sem `stuck`) \| `denied` (forçar deu acesso negado: precisa de admin). Com anti-cheat rodando o host recusa sem consultar processo |

**Espião da bandeja** (`host/tray-spy.cs`, ajuste `dock.menuBandeja`, padrão ligado). Como o Explorer do Windows 11 não deixa ler a lista de ícones, o notch cria uma janela de classe `Shell_TrayWnd` (por cima, escondida, sem foco) com o filho `TrayNotifyWnd`: o `Shell_NotifyIcon` dos apps acha a primeira `Shell_TrayWnd` na ordem Z e manda `WM_COPYDATA` (`dwData` 1 = ícone, `SHELLTRAYDATA`, assinatura `0x34753423`; 3 = `Shell_NotifyIconGetRect`; 0 = AppBar). O espião lê `hWnd`, `uID`, mensagem de retorno, versão, GUID e dica do ícone e **sempre repassa tudo à bandeja real** (`SendMessageTimeout`, 3 s, devolvendo a resposta dela; sem bandeja real devolve 1), então a bandeja do Windows continua mostrando todos os ícones. `taskbar.cs` ignora toda `Shell_TrayWnd` que não é do processo do Explorer (senão o notch acharia a própria espiã). Um timer de 250 ms põe a janela de volta por cima se outra da mesma classe passar na frente. Esse timer é `WM_TIMER` da própria thread da espiã (nunca da interface). **Vigia por evento:** o aviso de que o Explorer reiniciou (`TaskbarCreated`) chega ao host por `Spy.SetRestartCallback(dispatcher, ação)`, sempre pelo dispatcher; não há timer do PowerShell perguntando de tempos em tempos. Ao ligar, e quando o Explorer reinicia (`TaskbarCreated`), o host manda `TaskbarCreated` só às janelas dos apps (nunca ao Explorer nem ao notch) para eles registrarem os ícones de novo. O clique do app é `SendNotifyMessage(hwnd, mensagem, wParam, lParam)`: versão ≥ 4: `wParam = MAKELONG(x, y)` da tela e `lParam = MAKELONG(msg, uID)`; antes: `wParam = uID`, `lParam = msg`; direito = `WM_RBUTTONDOWN`, `WM_RBUTTONUP` (+ `WM_CONTEXTMENU` com versão ≥ 3); esquerdo = `WM_LBUTTONDOWN`, `WM_LBUTTONUP` (+ `NIN_SELECT` com versão ≥ 3). Antes do clique o host dá a vez ao app (Alt injetado marcado como do notch, `AllowSetForegroundWindow`, `SetForegroundWindow` na janela do app): sem a janela do app na frente o menu dele não fecha com Esc nem com clique fora. `Shell_NotifyIconGetRect` (`dwData` 3, 40 bytes: assinatura, mensagem 1 ou 2, `cbSize` 32, `hWnd`, `uID`, GUID) é respondido pelo próprio espião por 5 s depois de um clique, com a posição do mouse (mensagem 1 = `MAKELONG(esquerda, topo)`, 2 = `MAKELONG(largura, altura)`), para o app abrir o menu no mouse. Nenhum dado de ícone (dica, caminho do `.exe`) vai ao log ou a disco: o log só tem textos fixos e números ("Bandeja: espião ligado, N janelas avisadas"). Fora do espião: nunca injeta DLL nem lê memória de outro processo.

Quem **não** pode ser fechado pelo "Fechar" (`Test-TrayCloseProtected`): `notch*`, `powershell*`, `pwsh*`, `explorer`, `msedgewebview2`, os anti-cheats (`$ANTICHEATS`, `faceit*`, `gcac*`, `emac*`, `vgc*`, `easyanticheat*`, `beservice*`), qualquer `.exe` dentro de `%WINDIR%` e os processos do próprio notch e do WebView2 dele. O Docker Desktop não é protegido de propósito (o Gustavo quer fechar); para o Docker e VPNs "Sair" no menu do app é mais limpo que o `WM_CLOSE` (a dica do "Fechar" avisa). O Claude Desktop também não é protegido: fechar por aqui encerra as sessões dele.

Marcador de teste: com `tecla-win-teste.ativo` na pasta de dados (seção 3) o gancho de teclado aceita teclas simuladas; nunca existe no uso normal. Nenhuma tecla digitada vai para log, arquivo ou interface.

### 2.8 Chat de IA (aba Chat)

O host roda o Claude Code (`claude -p`) uma vez por pergunta e repassa a resposta ao vivo. Windows: `host/chat.ps1`; Linux: `linux/chat.js` (mesmos argumentos, arquivos e mensagens). Tipos em `ui/src/lib/chat.ts` (`ChatState`) e `contracts/messages.ts`.

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `chat` | U->H | a aba Chat apareceu ou recarregou: pede o estado |
| `chatState` | H->U | resposta ao `chat` e a cada mudança (turno começou ou acabou, nova, abriu, apagou, pedido recusado): `available`, `conversation` (`null` = conversa nova vazia), `list` (até 30, a mais nova primeiro), `running` (`{ turn, startedAt, lines }`: o turno até agora, para reabrir a aba no meio), `error` (`{ kind, at }`, pedido recusado antes de rodar) e `apiKeySource` |
| `chatSend` | U->H | `{ text, context, contextHash, model }`. Recusa com `error.kind`: `busy` (já rodando), `empty`, `tooLong` (> 8000), `missing` (sem o `claude`), `failed` (modelo fora de `haiku`/`sonnet`/`opus`) |
| `chatStream` | H->U | `{ turn, lines }`: linhas cruas do stream-json desde o último tique (50 ms); a interface monta o texto (`lib/chat-stream.ts`) |
| `chatCancel` | U->H | Parar: encerra o processo (árvore inteira) e grava a resposta com `erro: cancelled` |
| `chatNew` / `chatOpen` / `chatDelete` | U->H | `chatNew` sem campos; `chatOpen` e `chatDelete` com `{ id }` (uuid). Com resposta rodando, `chatNew` e `chatOpen` de outra conversa são recusados (`busy`) |
| `chatCopy` | U->H | `{ id, index }`: o host copia o texto daquela mensagem para a área de transferência |

Todas as `chat*` vindas da interface são do módulo `ia` (seção 7). **Host antigo:** sem `chatState` 2 s depois do `chat`, a aba mostra "Este notch ainda não tem o chat (atualize ou reinicie)".

Argumentos (nunca levam texto do usuário; a pergunta vai pela entrada padrão, UTF-8 sem BOM):

```
-p --output-format stream-json --verbose --include-partial-messages
--safe-mode --strict-mcp-config --disable-slash-commands
--tools "" --permission-mode dontAsk --permission-prompts none
--model <haiku|sonnet|opus> --effort <low (haiku, sonnet) | medium (opus)>
--system-prompt "<texto fixo>"
--session-id <uuid novo> (até a 1ª resposta certa) | --resume <uuid> (as seguintes)
```

- **Entrada padrão:** `(agora: ter 08/12/2026 14:05)`, depois o bloco `<contexto_do_notch>…</contexto_do_notch>` (só quando o `contextHash` difere do `contextoHash` da conversa) e o texto. Contexto até 6000 caracteres, texto até 8000; caracteres de controle saem (menos `\n` e `\t`) e as marcações `contexto_do_notch` escritas dentro do texto também. A interface tira a linha "Hoje: …" do contexto antes de mandar (a hora vai na linha `agora:`), então o hash só muda quando os dados do dia mudam.
- **Ambiente do processo:** `NOTCH_CHAT=1` (o hook sai sem gravar nada, seção 3), sem `CLAUDECODE`, `CLAUDE_PROJECT_DIR` e `CLAUDE_CODE_*`; pasta de trabalho `chat/pasta` (vazia); prioridade abaixo do normal. `--safe-mode` desliga hooks, plugins, MCP e skills; `--tools ""` tira todas as ferramentas (o contexto traz texto de terceiros).
- **Tempo:** sem linha nova por 90 s ou 240 s no total = `timeout` (`NOTCH_CHAT_IDLE_S` e `NOTCH_CHAT_MAX_S` mudam isso nos testes). Linha acima de 1 MB é descartada e registrada. Depois do `result`, o processo tem 5 s para sair.
- **Erros** (`erro` da resposta): `login` (não logado, 401/403), `limit` (limite de uso, 429), `version` (opção desconhecida: `claude` antigo), `timeout`, `cancelled`, `failed` (o resto). O log registra só `Chat: ok|erro <tipo>, N s, modelo, tokens, código` e até 200 caracteres do stderr com chaves mascaradas; nunca o texto da pergunta ou da resposta.
- **Transcrições do Claude Code:** o `--resume` precisa delas, então ficam em `~/.claude/projects/<pasta chat/pasta codificada>/`. "Apagar" no histórico apaga só o arquivo do notch; para apagar as transcrições: `claude purge "<pasta de dados>\chat\pasta"`.
- Variáveis só de teste: `NOTCH_CHAT_EXE` e `NOTCH_CHAT_EXE_ARGS` (o `claude` falso de `host/testes/fakes/claude-falso.js`).

### 2.9 Trabalho (aba Trabalho)

O host acompanha os tickets do trabalho (branches do workspace e fixados) rodando um **adaptador da máquina** (`trabalho\adaptador.ps1`, seção 3), que fala com o serviço do trabalho e devolve build, container, links e ações. O repositório só tem o módulo genérico (`host/work.ps1`) e um adaptador falso de teste (`host/testes/fakes/trabalho-falso.ps1`); o adaptador de verdade fica só na máquina. Só Windows (no Linux `work: false`, seção 8.3). Tipos em `ui/src/lib/work.ts` (`WorkState`) e `contracts/messages.ts`.

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `work` | H->U | no `Sync-NotchModules` (ready, ligar e desligar o módulo) e a cada mudança: item consultado, pausa, erro, ação. Só manda se o conteúdo mudou (comparação do JSON). Campos: `configured`, `items` (até 12), `checking` (id em consulta), `updatedAt`, `paused` (`game` \| `fullscreen` \| `locked` \| `offline` \| `null`), `error` (`{ code: login \| config, message, help }`), `canMark`, `action` (`{ id, status, state: running \| ok \| error, previous, error, at }`) |
| `workWatch` | U->H | `{ on }`: a aba Trabalho apareceu ou sumiu. Com `on`, os itens com leitura de mais de 60 s vencem na hora |
| `workRefresh` | U->H | botão Atualizar: varre o workspace de novo e vence todos (vale até com a pausa de Modo Jogo ou tela cheia) |
| `workOpen` | U->H | `{ id, url }`: abre no navegador só se `url` for exatamente um dos `links` do item na última leitura (`http`/`https`, sem usuário). Log sem URL |
| `workCopy` | U->H | `{ id, url }` (mesma conferência) ou `{ help: true }` (o `help` do erro de login) |
| `workMark` | U->H | `{ id, status }`: só com `podeMarcar: true`, `status` em `EM_HOMOLOGACAO`/`CONCLUIDO` e `marcar:<status>` nas `acoes` do item, sem outra ação rodando. Recusa: `action = { state: 'error', error: 'refused' \| 'busy' }`, sem processo |

Todas as `work*` vindas da interface são do módulo `trabalho` (seção 7).

- **Processo:** `powershell.exe` (5.1) com `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "<trabalho\adaptador.ps1>" status <id>` ou `marcar <id> <STATUS>`, sem janela, stdout e stderr em UTF-8, pasta de trabalho `trabalho\`, prioridade abaixo do normal, leitura assíncrona (timer de 250 ms só com processo rodando). **Um processo por vez:** as marcações entram na frente da fila, as consultas atrás. Nenhum texto do usuário vai para a linha de comando (`id` casa com `^[A-Za-z0-9._-]{1,64}$`, `status` vem da lista fixa).
- **Tempo:** 60 s por execução (`NOTCH_WORK_TIMEOUT_MS` só em teste); estourou = `taskkill /T /F` na árvore e o item fica com `error: timeout`. Saiu, mas o stdout não fechou em 2 s = mata a árvore e conta como erro.
- **Quais tickets:** subpastas diretas de `workspace` (até 200) com `HEAD` em `ref: refs/heads/<nome>` e `<nome>` casando com `padrao` (sem rodar o `git`; `.git` arquivo de worktree vale); mais os `fixados`, menos os `ocultos`. Ordem: mais repositórios, depois fixados, depois id; até 12.
- **Ritmo:** depois de uma consulta com `fim: false` → `intervalos.andamento` (30 s); com `fim: true` → `intervalos.parado` (300 s); erro mantém o ritmo. Primeira rodada 20 s depois de o módulo ligar.
- **Pausa** (nada entra na fila; o timer volta em 60 s): Modo Jogo, tela cheia, tela bloqueada (processo `LogonUI`), sem rede (`GetIsNetworkAvailable`) e o erro `SEM_REDE` do adaptador (até o próximo ciclo parado).
- **Erros do adaptador:** `NAO_EXISTE` esconde o item por 60 min; `SEM_LOGIN` vira `error.code: login` (a fila do ciclo esvazia, o host **não** roda login, a aba oferece "Copiar comando" com o `help`); `CONFLITO` (só `marcar`) vira `action.error: conflict`; `TEMPO`, `ERRO`, saída sem JSON ou `formato` ≠ 1 deixam o item com os dados anteriores e `error: adapter`. Log de até 200 caracteres do stderr, com URLs trocadas por `<endereço>`. `workspace` configurado e ausente = `error.code: config` (os fixados continuam).
- **Fim de build:** a interface avisa na central (`source: 'work'`) quando um item passa de `running` para `ok`, `failed` ou `error`. Esses avisos ficam fora do contexto do Chat (2.8).

### 2.10 Impressora 3D (Note › Impressora)

O host consulta o OctoPrint da impressora (REST, só leitura) e avisa quando ela fica **aquecida e parada** ou quando uma impressão **termina**. A única ação que muda a impressora é "Esfriar tudo". Só Windows (no Linux `printer: false`, seção 8.3). Código em `host/printer.cs` (HTTP) e `host/printer.ps1` (estado, ritmo, avisos); tipos em `ui/src/lib/printer.ts` (`PrinterState`) e `contracts/messages.ts`.

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `printer` | H->U | no `Sync-NotchModules` (ready, ligar o módulo) e a cada mudança; só manda se o JSON mudou. Campos: `status` (`off` \| `unconfigured` \| `connecting` \| `ok` \| `disconnected` \| `auth` \| `unreachable`), `name`, `configPath`, `template` (só sem config), `configError` (`json` \| `url` \| `key` \| `tooBig` \| `null`), `hasKey`, `hasFallback`, `endpoint` (`primary` \| `fallback`), `netError`, `version`, `phase` (`operational` \| `printing` \| `paused` \| `error` \| `other` \| `null`), `stateText`, `progress`, `timeLeft`, `printTime`, `file`, `tool`/`bed` `{ actual, target }`, `hotSince`, `hotMinutes`, `updatedAt`, `checking`, `action` (`{ kind: 'cool', state: running \| ok \| error, error, at }`), `notice` (`{ id, kind: hotIdle \| finished, at, paused, minutes, printTime, tool, bed }`) |
| `printerWatch` | U->H | `{ on }`: a tela Note › Impressora abriu ou fechou. Com `on` e a impressora respondendo, o host lê a cada 5 s (e já na hora) |
| `printerAction` | U->H | `{ action: 'cool', confirm: true }` (confirmação literal, senão recusa), `{ action: 'refresh' }` (lê agora) ou `{ action: 'copyTemplate' }` (copia o modelo do `octoprint.json` para a área de transferência) |

Todas as `printer*` vindas da interface são do módulo `impressora` (seção 7).

- **Chave de API:** fica só no host. A interface recebe `hasKey`, nunca o valor; a chave não vai para log, mensagem, erro nem saída de teste. A leitura do arquivo apaga do `$Error` o texto de erro do `ConvertFrom-Json` (ele traz um trecho do arquivo). Chave inválida (`^[A-Za-z0-9_-]{16,128}$`) ou com o texto de exemplo `COLE_…` = `configError: key`.
- **Chamadas** (`Notch2.Printer.Http`, thread de fundo, `HttpWebRequest` síncrono; o DNS não trava a interface): `GET /api/version` (só se a versão ainda não é conhecida), `GET /api/printer?exclude=sd` e `GET /api/job`, com o cabeçalho `X-Api-Key`. Sem proxy, sem seguir redirecionamento, 3 s por chamada (`NOTCH_PRINTER_TIMEOUT_MS` só em teste), corpo até 256 KB. Falhou, 401/403, redirecionamento ou corpo grande demais = o resto da rodada é pulado. `409` em `/api/printer` = `disconnected`; `401/403` = `auth`; rede = `unreachable` com `netError` (`offline` \| `timeout` \| `dns` \| `refused` \| `tls` \| `redirect` \| `badResponse` \| `tooLarge` \| `network`). Nunca volta texto de exceção. Uma rodada por vez; ela passa de `timeout × chamadas + 1 s` = abandonada. `urlReserva` é tentada uma vez por rodada (2 s depois), alternando com a principal.
- **Esfriar:** só `POST /api/printer/tool` `{"command":"target","targets":{"tool0":0}}` e `POST /api/printer/bed` `{"command":"target","target":0}` (corpos fixos). Recusa (`action.error`): `refused` (sem `confirm: true`), `busy`, `offline`, `printing` (nunca esfria imprimindo). Não há GCODE livre nem iniciar/pausar/cancelar impressão.
- **Ritmo:** 60 s; 5 s com a tela aberta (e status `ok`, `disconnected` ou `connecting`); primeira leitura 5 s depois de o módulo ligar; arquivo novo ou mudado (`FolderWatch` no `octoprint.json`) vale na hora. O Modo Jogo **não** pausa a leitura.
- **Avisos:** "aquecida e parada" = algum alvo > 0 sem imprimir por `avisoMin` minutos seguidos → um `notice` `hotIdle` por episódio (`id` `hotIdle:<hotSince>`; sem resposta não encerra o episódio, `409` zera). `printing`/`paused` → `operational` com progresso ≥ 99,5% → `notice` `finished`. O `notice` fica em toda mensagem até ser trocado; a interface lembra os últimos 20 `id` vistos (`localStorage` `notch.printer.seen`), então recarregar não repete. A interface mostra o cartão por 15 s (Modo Notch) ou o trecho ao lado do Neko (Modo Dock) e guarda na central (`source: 'printer'`); no Modo Jogo só a central (o cartão aparece ao sair, se o aviso ainda vale: até 10 min).

### 2.11 Celular (Ajustes › Celular)

O host abre a **ponte do celular** (`notch2/phone/server.js`, Node, só em `127.0.0.1:47630`) quando `celular.ligado`; o celular chega pelo `tailscale serve` (HTTPS só na tailnet, nunca Funnel). Host e ponte só conversam por **arquivos** (seção 3); a ponte HTTP está na seção 9. Só Windows (`phone: false` no Linux, seção 8.3). O recurso não é módulo (seção 7): o interruptor é `celular.ligado` (seção 5), desligado por padrão.

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `phone` | H->U | no `ready`, ao ligar/desligar e a cada mudança (só manda se o JSON mudou). `{ available, reason?, state }`. `available: false` traz `reason`: `off` (desligado), `node` (sem Node.js ou sem `ui\dist\phone`), `starting` (ponte abrindo), `error` (a ponte caiu 3 vezes, saiu com código 3 por porta ocupada ou o `estado.json` traz `error`). Com `available: true`, `state` = `{ tailscale: 'ok'\|'missing'\|'stopped'\|'error', serve: 'ok'\|'missing', url, pairing: { url, expiresAt }\|null, devices: [{ id, name, createdAt, seenAt }] }`. `url` = `https://<máquina>.<tailnet>.ts.net` (null sem Tailscale ok). Nunca leva token nem hash |
| `phoneWatch` | U->H | `{ on }`: a página Ajustes › Celular abriu ou fechou. Com `on: false` o host cancela o pareamento aberto (o QR não fica de pé) |
| `phonePair` | U->H | `{ action: 'start' }` (só com Tailscale e serve ok e `url`): o host gera o código e grava o pedido `pair-start`; o QR volta em `state.pairing` (`url` = `<url>/#parear=<código>`, `expiresAt` em 5 min). `{ action: 'cancel' }` descarta |
| `phoneForget` | U->H | `{ id }` (`^[a-f0-9]{16}$`): Desconectar o aparelho (revoga o token) |

- **Código de pareamento:** 128 bits aleatórios (base64url, 22 caracteres), 5 min, uso único. Fica **só na memória do host** e no QR; a ponte recebe apenas o SHA-256 dele (`pair-start`). Nunca vai para arquivo, log ou `estado.json`. `pairing.url` só existe com `phoneWatch` ligado. O host descarta o código quando vence, quando um aparelho entra (a lista de `devices` cresce), em `cancel` e ao fechar a página.
- **Ritmo:** timer de 5 s só com `celular.ligado` + `FolderWatch` no `estado.json`. `estado.json` mais velho que 25 s = ponte sem resposta (`starting`). Ponte que cai é reaberta depois de 30 s, até 3 quedas seguidas; saída com código 3 (porta ocupada) não reabre.
- **Processo:** `ProcessStartInfo` (`node.exe` de `Find-NodeExe`, `CreateNoWindow`, `NOTCH_DATA_DIR` = a pasta de dados do host, `--parent <pid do host>`). Desligar (ou fechar o notch) grava `celular\parar.pedido` e espera 1,5 s antes de encerrar o processo. A ponte também sai sozinha se o pai morrer ou o `notch2.vivo` ficar velho por 30 s.
- **Log do host:** só eventos ("ponte iniciada", "a ponte saiu (código N)"); nunca código, token nem endereço.

## 3. Arquivos

Todos dentro da pasta de dados (seção 4). Formato exato em `ui/src/contracts/files.ts`. Os nomes dos campos são em português porque é o formato gravado em disco; a interface traduz.

| Arquivo | Formato | Quem escreve | Quem lê | Some quando |
| :--- | :--- | :--- | :--- | :--- |
| `claude/<sessao>.json` | `RawSession` (`origem` e `entrada` vêm de `CLAUDE_CODE_ENTRYPOINT`: `claude-desktop` = `origem: desktop`) | hook (`hook.js`) | host | `SessionEnd` |
| `claude/pedidos/<id>.json` | `RawRequest` (`origem` = a da sessão que pediu) | hook (PermissionRequest ou fim da vez com fila) | host (mostra na interface) | o hook apaga ao receber a resposta, ao desistir ou depois de 15 min |
| `claude/pedidos/desk-<hash>.json` | `RawRequest` com `origem: desktop` | host (lê a pergunta da janela do app Claude Desktop) | host (mostra na interface) | o host apaga quando o card some do app; a interface esconde o que é espelho de pergunta que o hook já mostrou |
| `claude/respostas/<id>.json` | `RawAnswer` | host (clique do usuário) ou **ponte do celular** (seção 9; grava como o host, só se o arquivo ainda não existe: quem responde primeiro vale) | hook | o hook apaga depois de ler |
| `claude/<sessao>.passo` | vazio | hook | hook | com a sessão; indica que a sessão andou (resposta dada no terminal) |
| `claude/<sessao>.proximo` | `RawQueueNext` | host (fila) | hook (Stop) | o hook renomeia para `.perguntando`, depois `.enviado` |
| `claude/<sessao>.perguntando` | `RawQueueNext` | hook | host (pode retirar o item) | resposta, desistência ou retirada |
| `claude/<sessao>.enviado` | `RawQueueNext` | hook | host (consome e remove o item da fila) | o host remove ao consumir |
| `claude/<sessao>.cadeia` | vazio | hook | hook | com a sessão; evita reenviar na continuação (`stop_hook_active`) |
| `claude-limite.json` | `RawLimit` | hook (StopFailure com limite) | host | o hook apaga quando a API volta (PostToolUse ou Stop) |
| `uso/<fonte>.json` | `RawUsageFile` (`via` ausente = status line); a status line grava `uso/claude-<chave>.json` (um por conta, com `conta` e `plano`) e só cai em `uso/claude.json` quando não lê a conta | status line (`statusline.js`) e outras fontes | host | nunca (é regravado; o `claude.json` antigo some quando a conta é lida) |
| `neko/*.json` | bicho `NekoSkin` (`{ "format": 1, "id": ... }`) ou enfeite `NekoAccessory` (`{ "format": 1, "slot": ... }`), formato em `ui/src/lib/neko-skin.ts`; até 32 arquivos (ordem de nome) de até 64 KB, o resto vira aviso | a pessoa (copiado de amigos; exemplo em `notch2/exemplos/neko/`) | host (vira `nekoSkins`); a interface valida | nunca (a pessoa apaga) |
| `~/.claude.json` (`cachedUsageUtilization`) e `Claude-Data\<pasta>\plan-usage-history.json` | formatos do Claude Code e do Claude Desktop (só leitura, não são do notch) | Claude Code, Claude Desktop | host (vira `usage` com `via` = `cache` ou `desktop`; vale a leitura mais nova **de cada conta** entre as três, ver "Uso por conta") | - |
| `agentes/<sessao>/<agente>.json` | `RawAgent` | hook | host | `SessionEnd` ou 6 h parado |
| `agentes/<sessao>/sessao.json` | `RawSessionInfo` | status line | host | `SessionEnd` |
| `fila.json` | `RawQueueEntry[]` | host | host | nunca |
| `apps.json` | `RawPinnedApp[]` | host | host | nunca |
| `config.json` | seção `notch` (seção 5) e outras | host | host; o vigia (`scripts/vigia.ps1`) só lê a barra do modo atual (`Test-HideTaskbarFor`) | nunca |
| `barra.json` | `RawTaskbarBackup` | host (Windows) | host e vigia (existir = barra escondida) | quando a barra do Windows volta a aparecer |
| `instalacao.json` | `RawInstallInfo` | instalador | host (tela Sobre) | nunca |
| `notch2.vivo` | texto: data ISO | host (a cada 5 s) | hook | o host remove ao fechar. O hook só espera clique se estiver com menos de 15 s |
| `modo-jogo.ativo` | vazio | host | hook, host | quando o Modo Jogo desliga |
| `tecla-win-teste.ativo` | vazio | teste (nunca o uso normal) | host (gancho da tecla Win) | quando o teste acaba; com ele, o gancho aceita teclas simuladas |
| `reabrir.pedido`, `fechado.pedido`, `vigia.desligado` | vazio | instalador, atalhos, vigia | host e vigia | consumidos por quem lê |
| `chat/conversas/<uuid>.json` | `RawChatConversation` (`formato: 1`, `id`, `sessao` = id do Claude Code, `titulo`, `criada`, `atualizada`, `modelo`, `contextoHash`, `mensagens` com `papel` `voce`/`claude`, `texto`, `em`, `erro`, `tokens` `{ entrada, saida, cacheLida, cacheCriada }`, `duracaoMs`, `modelo`); até 200 mensagens e 1 MB; id só no formato uuid, arquivo ilegível vai para o log e é ignorado | host (chat, seção 2.8) | host | a pessoa apaga no histórico; passou de 30 conversas, a mais velha sai |
| `chat/estado.json` | `RawChatCurrent` `{ atual: uuid \| null }` (conversa aberta) | host | host (reinício) | nunca |
| `chat/pasta/` | pasta vazia: pasta de trabalho do `claude -p` (as transcrições dele ficam em `~/.claude/projects/`, seção 2.8) | host | Claude Code | nunca |
| `octoprint.json` | `RawOctoprintConfig`: `url` (`http`/`https`, até 200 caracteres, sem usuário, `?` nem `#`), `urlReserva` (opcional, mesma regra), `apiKey` (Application Key do OctoPrint, `^[A-Za-z0-9_-]{16,128}$`), `nome` (até 30, padrão `Impressora 3D`), `avisoMin` (1–240, padrão 15). Até 4 KB; ausente = `unconfigured`, ilegível = `configError`. A interface nunca recebe este arquivo | a pessoa | host (seção 2.10) | nunca (fica só na máquina, nunca no repositório) |
| `trabalho/config.json` | `RawWorkConfig`: `workspace` (pasta com os repositórios; `null` ou ausente = só os fixados), `padrao` (regex até 200 caracteres; inválida = `^(feat\|fix\|hot)\d+$`; o id é a branch inteira), `fixados` e `ocultos` (ids válidos, até 12 cada), `podeMarcar` (padrão `false`), `intervalos` `{ andamento: 15–300 (30), parado: 60–3600 (300) }`. Outras chaves são do adaptador. JSON ilegível = `error: config` e nada roda | a pessoa | host e adaptador | nunca (fica só na máquina, nunca no repositório) |
| `trabalho/adaptador.ps1` | script da máquina (nome fixo). `status <id>` e `marcar <id> <STATUS>` (`listar` reservado). Saída: um JSON `RawWorkOutput` numa linha do stdout, UTF-8, até 256 KB (BOM e linhas antes aceitos: vale a última que começa com `{`; código de saída ignorado): `{ formato: 1, atualizadoEm, erro: { codigo: NAO_EXISTE\|SEM_LOGIN\|SEM_REDE\|CONFLITO\|TEMPO\|ERRO, mensagem ≤ 200, ajuda ≤ 300 } \| null, resultado: { id, statusAnterior, status } \| null, itens: [{ id, titulo ≤ 120, status (^[A-Z_]{1,32}$ ou null), fase: andamento\|ok\|falha\|erro\|nenhum, faseTexto ≤ 120, container: no_ar\|fora\|fora_da_rede\|nenhum, fim, links: até 4 { rotulo ≤ 24, url http(s) ≤ 2048 sem usuário }, acoes: marcar:EM_HOMOLOGACAO\|marcar:CONCLUIDO }] }`. Valor fora da lista vira `nenhum`; caracteres de controle saem. Tem de responder antes de 60 s (recomendado: desistir em 50 s com `TEMPO`) | a pessoa | host (seção 2.9) | nunca |
| `hook.log`, `notch2.log`, `statusline.log` | texto | hook, host, status line | pessoas | recomeçam quando passam de ~100 KB (hook) |
| `celular\pedidos\<id>.json` | JSON | host | ponte | pedidos do host à ponte (`^[\w-]{1,64}\.json$`, até 4 KB, gravados por `.tmp` + rename; a ponte apaga depois de aplicar): `{ action: 'pair-start', codeHash (SHA-256 hex do código), expiresAt (ms) }`, `{ action: 'pair-cancel' }`, `{ action: 'forget', id }` |
| `celular\estado.json` | JSON | ponte | host | `{ v: 1, pid, startedAt, updatedAt, error: null\|'porta', tailscale, serve, url, pairing: { expiresAt }\|null, devices: [{ id, name, createdAt, seenAt }] }`. **Sem token, sem hash, sem código.** Gravado quando muda e a cada 10 s; só depois da primeira leitura do Tailscale |
| `celular\aparelhos.json` | JSON | ponte | só a ponte | `{ v: 1, devices: [{ id, name, hash (SHA-256 do token), createdAt, seenAt }] }` (até 5; gravação atômica) |
| `celular\vapid.json` | JSON | ponte | só a ponte | `{ v: 1, jwk: { kty: 'EC', crv: 'P-256', x, y, d } }`: chave VAPID do push, criada na primeira vez; **a chave privada (`d`) nunca sai daqui** |
| `celular\push.json` | JSON | ponte | só a ponte | `{ v: 1, subs: [{ deviceId, endpoint, p256dh, auth, createdAt }] }`: uma inscrição de push por aparelho (até 5; gravação atômica). O endereço do push é um segredo: não vai para `estado.json`, log nem resposta da API |
| `celular\ponte.log`, `celular\parar.pedido` | texto / vazio | ponte, host | pessoas, ponte | log (~100 KB, sem segredos) e pedido de saída |
| `api\pedidos\<id>.json` | `RawApiRequest` `{ formato: 1, acao, valor, origem }` (seção 3.1; `<id>` = `^[a-z0-9-]{8,64}$`; até 2 KB; gravado como `<id>.tmp` e renomeado) | outro programa da máquina (atalho, KDE Connect, ponte do celular, `notch-acao.cmd`) | host | o host apaga **na hora** ao ler (o pedido roda uma vez só); pedido que ficou na pasta com o notch fechado é apagado ao abrir |
| `api\respostas\<id>.json` | `RawApiAnswer` `{ formato: 1, id, ok, erro, resultado }` (seção 3.1) | host | quem pediu | quem lê apaga; o host apaga as de mais de 60 s a cada leitura e esvazia a pasta ao abrir e ao fechar (poupa as de menos de 5 s) |

Regras para quem produz esses arquivos (o hook roda em toda sessão do Claude Code):
- Nunca escrever no stdout, a não ser a decisão que o Claude Code espera (PermissionRequest e Stop).
- Com `NOTCH_CHAT=1` (o chat do notch, seção 2.8) o hook sai na hora sem gravar nem escrever nada: a conversa do chat não é sessão do notch.
- Gravar JSON inteiro de uma vez (arquivo temporário + renomear, ou escrita única) e tolerar leitura de arquivo incompleto do outro lado.
- Erro nunca derruba a sessão: qualquer falha é engolida.

### 3.1 API local (comandos de fora)

Outros programas desta máquina (atalhos, KDE Connect, a ponte do celular) pedem **uma ação** ao notch pondo um arquivo na pasta de dados. **Não abre porta, pipe nem regra de firewall**: a fronteira é a mesma de `claude\respostas` (quem escreve na pasta do usuário). Só Windows (`host/api.ps1`); o host Linux manda a capacidade `api: false`. Tipos em `ui/src/contracts/files.ts` (`RawApiRequest`, `RawApiAnswer`, `ApiError`).

**Fluxo.** O cliente grava `api\pedidos\<id>.json` (como `<id>.tmp` e renomeia), espera `api\respostas\<id>.json`, lê e apaga. O host (vigia de pasta + volta de 250 ms) lê, **apaga o pedido na hora** e grava a resposta inteira de uma vez (`.tmp` + renomear). Cliente pronto: `notch2\api\notch-acao.cmd -Acao <acao> [-Valor <valor>] [-Origem <quem>] [-Esperar <s>]` (PowerShell 5.1; imprime `ok`, `ok <versao>` no `ping` ou o motivo; saída 0 = feito, 1 = o notch recusou ou não respondeu, 2 = notch fechado ou API sem pasta).

**Pedido** (`RawApiRequest`, até 2 KB, UTF-8 com ou sem BOM):

```json
{ "formato": 1, "acao": "notch.open", "valor": "apps", "origem": "kdeconnect" }
```

- `acao`: id da lista abaixo, **diferencia maiúsculas**; fora da lista = `acao`. `valor`: só o `notch.open` leva (`apps`, `notices`, `device`, `tray`); nas outras vai `null` ou fica de fora, e qualquer outro valor = `valor`.
- `origem`: quem pediu (`^[a-z0-9-]{1,24}$`); só vai para o log; fora do padrão vale `?`. Texto que veio de fora nunca é repetido no log nem na resposta.

**Resposta** (`RawApiAnswer`): `{ formato: 1, id, ok, erro, resultado }`. `erro` é `null` com `ok: true`; `resultado` só existe no `ping` (`{ versao }`), nas outras ações é `null`.

| `erro` | Quando |
| :--- | :--- |
| `desligada` | a chave "API local" de Ajustes › Sobre está desligada (padrão) |
| `acao` | JSON ilegível, `formato` diferente de 1, mais de 2 KB, arquivo que é atalho/link, ou ação fora da lista |
| `valor` | valor fora da lista da ação (ou valor numa ação que não leva) |
| `limite` | mais de 10 pedidos em 10 s (a recusa não conta: a enxurrada não prolonga o bloqueio) |
| `velho` | o arquivo tem mais de 30 s (o notch estava parado ou fechado; nunca roda tarde) |
| `jogo` | Modo Jogo ligado e a ação não é das leves; ou `notch.open` com um app em tela cheia (o notch está escondido) |
| `modulo` | módulo desligado ou recurso que a máquina não tem (`notch.open apps`/`tray` com o módulo Apps desligado; `media.*` com o módulo Mídia desligado; `avell.*` fora do Avell; o que o `Test-ModuleBlocked` recusa) |
| `falhou` | a ação não deu para fazer agora (interface ainda carregando, nenhuma sessão de mídia aberta, sem microfone, Modo Jogo ou perfil Avell em andamento, ou erro ao executar) |

Pedido com id fora do padrão é apagado e vai só para o log, **sem resposta** (não há nome seguro para ela).

**Lista branca** (ids em inglês; cada ação vira a mensagem da interface que o host já entende, por `Invoke-UiMessage`, então valem os mesmos bloqueios de módulo):

| Ação | Valor | Faz | No Modo Jogo |
| :--- | :--- | :--- | :--- |
| `ping` | - | responde `ok` com `resultado.versao` | passa |
| `notch.open` | `apps` \| `notices` \| `device` \| `tray` | abre o notch no painel (Apps com a busca em foco, Avisos, aba Note, bandeja de Apps); mensagem `shellOpen` para a interface | `jogo` |
| `notch.reopen` | - | reinicia o notch (`maintenance restart`); a resposta é gravada **antes** de reiniciar | `jogo` |
| `game.on` / `game.off` / `game.toggle` | - | liga/desliga o Modo Jogo (`gameMode`). `game.off` fora do Modo Jogo responde `ok` sem fazer nada | `game.on` = `jogo`; as outras passam |
| `media.playPause` / `media.next` / `media.previous` | - | mídia (`media` com a sessão que está tocando; senão a primeira) | passam |
| `sound.muteToggle` / `mic.muteToggle` | - | inverte o mudo da saída / do microfone padrão (`mute` / `micMute`) | passam |
| `power.efficiency` / `power.balanced` / `power.performance` | - | modo de energia do Windows (`powerMode`) | `jogo` |
| `avell.office` / `avell.balance` / `avell.turbo` | - | perfil do Avell Custom Control (`avell`) | `jogo` |
| `windows.lock` | - | bloqueia o Windows (`launch` `lock`) | `jogo` |

Fora da lista de propósito: desligar, suspender, fechar o notch, abrir programa, digitar, qualquer coisa que leve texto livre ou caminho. Ação nova entra aqui e em `$API_ACTIONS` (`api.ps1`) juntas.

**Regras do host.**
- Até 20 arquivos por volta, do mais velho para o mais novo; o resto fica para a volta seguinte.
- Ao abrir e ao fechar o notch as duas pastas são esvaziadas (pedido feito com o notch fechado nunca roda depois); respostas com menos de 5 s ficam (a do `notch.reopen` chega a quem pediu).
- **Pasta segura.** Ao ligar, o host confere a ACL de `api\`, `api\pedidos` e `api\respostas`: se Todos, Usuários ou Usuários Autenticados tiverem qualquer direito de escrita, a API **não liga** (o vigia não sobe, a capacidade `api` fica falsa, o cliente sai com 2) e o `notch2.log` diz qual pasta e por quê. Nada é aberto nem alterado no sistema.
- Log em `notch2.log`: uma linha por pedido, `API: <acao>[=<valor>] (<origem>) ok` ou `... recusado <erro>`.
- Com a capacidade `api` falsa ou a chave desligada a página não mostra a linha; a conferência de pasta insegura é a única razão de a chave ligada não ter efeito.

### Uso por conta (`uso/claude-<chave>.json`)

O uso do Claude (janelas de 5 h e da semana) é separado por conta, não misturado numa fonte só.
- **Chave da conta** = 12 primeiros caracteres hexadecimais do SHA-256 do `organizationUuid` em minúsculas (`~/.claude.json` › `oauthAccount`). O UUID, o e-mail e o nome da organização **nunca** vão para arquivo, log ou mensagem: só a chave. Vetores de teste: `00000000-0000-4000-8000-000000000001` → `11e594f48195`; `aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb` → `642c62760aa5`. A mesma conta sai igual em `statusline.js`, `linux/usage.js` e `claude-usage-cache.cs`.
- `RawUsageFile` ganha `conta?` (a chave, `^[0-9a-f]{12}$`) e `plano?` (rótulo da conta, de `planDisplayName`: até 24 letras, números, espaço e `.+-`; fora disso é descartado). `fonte` = `claude-<chave>`; sem conta legível, `claude`.
- Status line (`statusline.js`): grava `uso/claude-<chave>.json` e apaga o `uso/claude.json` antigo. Sem conta legível (arquivo ausente, corrompido, maior que 8 MB, sem `oauthAccount.organizationUuid` válido) grava `uso/claude.json` como antes. `NOTCH_CLAUDE_JSON` troca o caminho do `.claude.json` (só nos testes).
- Host (`usage.ps1` + `claude-usage-cache.cs`; o Linux em `linux/usage.js`): junta por chave o arquivo da status line, o cache do Claude Code (só a conta atual; descartado se o `accountUuid` do cache não é o do `oauthAccount`) e o histórico do Claude Desktop (última amostra de cada `org`; até 4 pastas e 4 contas). Vale a leitura mais nova de cada conta (empate: status line, cache, Desktop); o `volta` do Desktop só é herdado de leitura da mesma conta; o `uso/claude.json` antigo conta como a conta atual. Até 4 contas do Claude e mais 8 outras fontes por mensagem `usage`.
- Interface (`lib/usage.ts`): uma conta = "Claude"; duas ou mais = "Claude · <nome>" (nome dado em `usageAccounts[chave]`, senão o plano se for único entre as contas, senão "Conta N" pela ordem da chave). Neko e barra da borda usam a conta de leitura mais nova; o chip mostra a pior janela de todas as contas; previsão e avisos seguem a fonte (`claude-<chave>`).

## 4. Pasta de dados

`dataDir()` em `notch/claude/dados.js` é a única definição. O hook, a status line e os instaladores a usam; o host faz a mesma regra.

| Situação | Pasta |
| :--- | :--- |
| `NOTCH_DATA_DIR` definida | exatamente essa pasta (testes e instalações portáteis) |
| Windows | `%LOCALAPPDATA%\gustavo-notch` (sem `LOCALAPPDATA`: a pasta temporária do sistema) |
| macOS | `~/Library/Application Support/gustavo-notch` |
| Linux | `$XDG_STATE_HOME/gustavo-notch`, ou `~/.local/state/gustavo-notch` |

No Windows o caminho é o mesmo de sempre: nada muda para quem já usa.

## 5. Configuração pt ↔ en

O `config.json` guarda em português (seção `notch`); a interface fala inglês. O host converte nos dois sentidos (`Get-NotchSettings` / `Save-NotchSettings` / `Send-NotchSettings` e `settings-extra.ps1`). Valor inválido ou chave que falta = padrão; chave desconhecida é descartada.

| Config (pt) | Interface (en) | Valores |
| :--- | :--- | :--- |
| `tamanho` | `size` | `P` / `M` / `G` |
| `modo` | `layout` | `notch` (topo ou ilha) \| `dock` (base da tela); padrão `notch` |
| `variante` `{ notch, dock }` | `variant` `{ notch, dock }` | o que aparece em repouso. `notch`: `neko` ↔ `neko`, `faixa` ↔ `strip` (padrão); `dock`: `neko` ↔ `neko`, `completo` ↔ `full` (padrão) |
| `fechado.<item>` | `closed.<item>` | `mascote` ↔ `mascot`, `hora` ↔ `time`, `segundos` ↔ `seconds`, `musica` ↔ `media`, `limite` ↔ `limit`, `sistema` ↔ `system`, `fila` ↔ `queue`, `fps`, `uso` ↔ `usage`, `agentes` ↔ `agents` |
| `som` | `sound` | booleano |
| `avisoTeclas` | `keyOsd` | booleano, padrão ligado (a chave ausente vale ligado). Aviso do notch nas teclas de volume e mudo no lugar do aviso do Windows (linha "Teclas de volume" em Ajustes › Teclado); só tem efeito com a capacidade `keyOsd`. Brilho fica fora (a tecla não passa pelo gancho) |
| `foco` | `focusMinutes` | 25 ou 50 |
| `esconderBarra` e `dock.esconderBarra` | `hideTaskbar` `{ notch, dock }` | barra do Windows escondida **por modo** (seção 5.2): `esconderBarra` (raiz da seção) vale no Modo Notch, padrão `false`; `dock.esconderBarra` vale no Modo Dock, padrão `true` |
| `desktopClique` | `desktopClick` | booleano |
| `reunioes` | `meetingAlerts` | booleano |
| `filaAuto` | `autoQueue` | booleano |
| `avisosUso` `{ ligado, niveis }` | `usageAlerts` `{ on, levels }` | níveis entre 50, 75, 90, 95 |
| `contasUso` `{ <chave>: nome }` | `usageAccounts` `{ <chave>: label }` | nome que a pessoa deu a cada conta do Claude (Ajustes › Claude › Uso da IA, só com 2 ou mais contas); chave = `^[0-9a-f]{12}$`, nome de até 24 letras sem caracteres de controle, até 8 contas; ausente no `notchConfigSave` = o host mantém o salvo; o host Linux repassa como está |
| `neko` `{ brilho, humores.<humor>: { ligado, cor, brilho }, bicho, acessorios: { cabeca, rosto, pescoco }, gestos }` | `neko` `{ glow, moods.<humor>: { on, color, glow }, species, accessories: { head, face, neck }, gestures }` | humores: `idle`, `working`, `waiting`, `done`, `sleepy`, `tired`, `limit` (`idle` sempre ligado). `bicho` e cada enfeite: id `^[a-z0-9-]{1,32}$` (diferencia maiúsculas), senão `neko` / `null`; o host não confere se existe, a interface cai no Neko. `gestos`: `nenhum` ↔ `none`, `eventos` ↔ `events` (padrão), `todos` ↔ `all` |
| `abrirPainel` | `openPanel` | `passar` ↔ `hover`, `clicar` ↔ `click` |
| `dock` `{ abertos, reservar, reservarNeko, status, data, miniaturas, notificacoes, abertosPrimeiro, bandeja, menuBandeja, esconderBarra, borda }` | `dock` `{ openApps, reserve, reserveNeko, status, date, thumbnails, notifications, openFirst, tray, trayMenu, edge }` | `borda` ↔ `edge`: `base` (padrão) | `topo` ↔ `bottom` | `top` (só a grafia exata; qualquer outro valor vale `base`; só com a capacidade `dockTop`; no Modo Notch é ignorada). Os demais são booleanos, padrão ligado menos `reservarNeko` (desligado). `miniaturas` ↔ `thumbnails` = miniaturas ao vivo das janelas na prévia do dock (só com a capacidade `dockThumbs`; valor que não é booleano vale o padrão, ligado). `abertosPrimeiro` ↔ `openFirst` = "Abertos primeiro": apps com janela aberta vêm antes dos fechados na faixa (padrão ligado, como sempre foi); desligado, os fixados ficam parados na ordem do `apps.json` (a ordem que o arrasto grava); valor que não é booleano vale o padrão, ligado. `bandeja` ↔ `tray` = ícones promovidos da bandeja do Windows à vista no dock, antes do "^" (só com a capacidade `tray`; "Ícones da bandeja" em Ajustes › Dock; padrão desligado desde 11/12: os apps ficam todos no "^" do notch (custo medido da leitura leve: ≈ +0,05% de um núcleo com nenhum promovido rodando e ≈ +0,14% com 6, abaixo do limite de 0,3%); valor que não é booleano vale o padrão; a leitura só roda com o dock à mostra, fora do Modo Jogo e da tela cheia). `menuBandeja` ↔ `trayMenu` = menu do próprio app e "Fechar" nos ícones da bandeja (só com a capacidade `tray`; "Menu da bandeja" em Ajustes › Dock; padrão ligado; valor que não é booleano vale o padrão; desligado, o host destrói o espião da bandeja e a capacidade `trayMenu` vira falsa). `notificacoes` ↔ `notifications` = número de notificações pendentes de cada app no selo do ícone (só com a capacidade `dockBadges`; "Notificações do Windows" (selo e, com a capacidade `notifList`, a lista com título e texto nos Avisos, só na tela) em Ajustes › Dock; valor que não é booleano vale o padrão, ligado). `reservar` vale no Dock · Completo e `reservarNeko` no Dock · Neko (desligado = o dock fica por cima dos apps). `esconderBarra` vai para a interface em `hideTaskbar.dock`. Na interface, `abertos`, `abertosPrimeiro`, `miniaturas` e `notificacoes` ficam no cartão "Apps na barra" e `bandeja`, `menuBandeja`, `status` e `data` no cartão "Bandeja, status e hora", os dois na página Ajustes › Dock (que também aparece com o layout Notch, onde só `menuBandeja` vale: o espião da bandeja não depende do modo); `reservar`, `reservarNeko` e `borda`, em Ajustes › Modo. Só muda a tela: as chaves são as mesmas |
| `dock.notificacoesMapa` `{ "<id do banco>": "<chave do app do dock>" \| "" }` | — (só do host; nunca vai no `notchConfig`) | mapa manual de "Notificações por app" (Ajustes › Dock): id do app no banco da Central -> chave do app do dock (`exe:…` ou `aumid:…`); `""` = esquecido (sem selo e fora da lista de "sem ícone"). Chave: até 256 caracteres, sem caractere de controle; ids iguais sem diferenciar maiúsculas ficam com o primeiro. Valor: `""` ou texto que começa com `exe:` ou `aumid:`, até 1024 caracteres, sem `\|`; inválido é descartado. Máximo de 50 entradas (as primeiras do arquivo). Ausente quando vazio. Vence a heurística de casamento; associado a app que não está no dock agora = sem selo (não cai na heurística). Salvar os Ajustes pela interface **mantém** o mapa. Fica só no `config.json` da pasta de dados, nunca no repositório |
| `teclaWin` `{ ligado, pesquisar, avisos, controles, bandeja, numeros, pausarAnticheat }` | `winKey` `{ enabled, search, notices, quick, tray, digits, pauseAnticheat }` | booleanos; padrão: tecla desligada e os atalhos ligados. `numeros`/`digits` (Win+1…9 abrem as vagas do dock) só vale com a tecla ligada e no Modo Dock; com Modo Jogo, tela cheia ou anti-cheat aberto (opção `pausarAnticheat`) o gancho inteiro é solto e nada é mapeado. O anti-cheat é conferido pela vigia em C# (`Notch2.StateWatch.AnticheatOn`, a cada 5 s, mesma lista de `$ANTICHEATS`), que só chama o host quando muda (`Update-ScreenState` → `Sync-WinKey`/`Sync-KeyOsd`); o aviso das teclas de volume usa o mesmo valor |
| `celular` { ligado } | `phone` { enabled } | ponte do celular (seção 2.11); booleano, padrão **desligado**; valor que não é booleano = padrão |
| `api` { ligada } | `api` { enabled } | API local (seção 3.1; "API local (scripts e atalhos)" em Ajustes › Sobre); booleano, padrão **desligado**; valor que não é booleano = padrão. Só tem efeito com a capacidade `api`; ligada, a pasta `api\` ainda precisa passar na conferência de permissões |
| `modulos` | `modules` | 13 chaves: `claude`, `desktop` ↔ `claudeDesktop`, `midia` ↔ `media`, `agenda`, `apps`, `acessorios` ↔ `accessories`, `docker`, `agentes` ↔ `agents`, `uso` ↔ `usage`, `fila` ↔ `queue`, `ia` ↔ `chat`, `trabalho` ↔ `work`, `impressora` ↔ `printer`; padrão ligado (o efeito de desligar está na seção 7) |
| `posicao`, `telas`, `tela` | (mensagem `placement`) | só o host grava; posição em fração da tela (0 a 1). `posicao`/`telas` só valem no Modo Notch (o Dock vai sempre para o centro da base); `tela` vale nos dois |
| `estilo` `{ dockIgual, notch, dock, limiteNaBorda }`; cada lado `{ fundo: { cor, topo, humor }, borda: { ligada, cor, largura }, brilho: { ligado, cor, forca } }` | `style` `{ dockSameAsNotch, notch, dock, limitOnEdge }`; cada lado `{ background: { color, top, moodTint }, border: { on, color, width }, glow: { on, color, strength } }` | cores `#RRGGBB`; `fundo.topo` `null` = fundo sólido; `borda.cor` também `humor` ↔ `mood` e `neutra` ↔ `neutral`; `brilho.cor` também `humor` ↔ `mood`; `largura` 1 ou 2; `forca` `suave` ↔ `soft`, `medio` ↔ `medium`, `forte` ↔ `strong`; `dockIgual` padrão `true`; `limiteNaBorda` (padrão `true`): a linha de baixo da faixa fechada e da base do dock mostra o limite do Claude (janela de 5 h; sem ela, a da semana). Padrão: `#191923`/`#060609` com tom do humor, borda e brilho médio do humor (o visual de antes). Sem `estilo` (config antiga): Padrão nos dois lados com `brilho.ligado = neko.brilho`; o `neko.brilho` fica guardado e não é mais desenhado. Interface sem `style` no `notchConfigSave`: o host mantém o estilo salvo |

Saíram com os modos: `exibicao` (virou `variante`), `dock.apps` e `dock.onde` (viraram `modo`). A próxima gravação da seção os descarta.

### 5.1 Migração (só quando a seção não tem `modo`)

Função pura `Resolve-LegacyLayout` (`settings-extra.ps1`), aplicada na leitura (`Get-NotchSettings`); o formato novo vai para o disco na próxima vez que a seção for gravada. Seção que já tem `modo` não migra (valor inválido vira o padrão).

| Config antiga | Resultado |
| :--- | :--- |
| `dock.apps: true` e (`posicao` ou alguma entrada de `telas` igual a `{ x 0.5, y 1, flutuante true }`, ou `dock.onde: "sempre"`) | `modo: "dock"`; as entradas iguais à posição barra saem de `posicao` e `telas` (`Remove-BarPlaces`) |
| Qualquer outro caso | `modo: "notch"` (a posição barra sem `dock.apps` continua como ilha) |
| `exibicao: "dinamico"` | `variante: { notch: "neko", dock: "neko" }` |
| `exibicao` fixo ou ausente | `variante: { notch: "faixa", dock: "completo" }` |
| `esconderBarra` (booleano antigo, valia para tudo) | vai para o modo em uso (`esconderBarra` no Notch ou `dock.esconderBarra` no Dock); o outro modo fica no padrão |
| `dock.abertos/reservar/status/data` | mantidos |

Exemplo: barra + `dock.apps` + `esconderBarra: true` + `reservar: true` vira **Dock · Completo** com a barra do Windows escondida no Dock e visível no Notch. Voltar para um host de antes dos modos abre o notch no topo, fixo, com a barra do Modo Notch.

### 5.2 Barra do Windows por modo

Cada modo lembra se esconde a barra do Windows. A regra é uma só, `Test-HideTaskbarFor` (`settings-extra.ps1`, função pura, aceita a seção crua do `config.json` ou a limpa do host): com `modo: "dock"` vale `dock.esconderBarra`; com `modo: "notch"`, `esconderBarra`; sem `modo` (config antiga), o `esconderBarra` antigo. Quem usa:

| Quem | Onde | O que faz |
| :--- | :--- | :--- |
| Host | `Sync-TaskbarHidden` (`taskbar.ps1`), chamado por `Use-NotchSettings` | esconde ou devolve a barra; trocar de modo aplica a escolha do modo novo (e devolve o que sobrou de uma queda se o modo novo não esconde) |
| Reserva | `Get-DockReservePx` (`dock.ps1`), `Sync-DockReserve` logo depois do `Sync-TaskbarHidden` | reserva no Modo Dock quando a variante em uso tem a reserva ligada (`dock.reservar` no Completo, `dock.reservarNeko` no Neko), com a barra do Windows escondida ou visível (acima dela); altura do dock nas duas: na base (40 + 6 + 4) × zoom × escala (75 px a 150%, M); no topo `dock.borda = topo` (40 + 0 + 4) × zoom × escala (66 px), `ABE_TOP`. Mudar a borda devolve a reserva e reaplica na outra; a assinatura da reserva leva tela, altura e borda. Tela cheia e jogo minimizado (`fsParked`) devolvem o espaço nas duas bordas. No topo o `monitors.ps1` não conta a reserva na base da área útil |
| Manutenção | `Sync-Watchdog` e `watchdog.relevant` do `about` (`maintenance.ps1`) | liga o vigia só se o modo atual esconde a barra |
| Vigia | `Test-BarraEscondida` (`scripts/vigia.ps1`, carrega o `settings-extra.ps1`) | `barra.json` existe = escondida; senão a escolha do modo atual. Sem a barra escondida, encerra |

O vigia e a manutenção nunca escondem a barra: só o host esconde, e o fechamento do notch (`Restore-Taskbar`) e o próximo início (`barra.json`) devolvem.

## 6. Capacidades

O host diz à interface o que existe **nesta máquina**; a interface esconde o resto. Mensagem `capabilities` (H->U, depois do `ready`, antes de `Sync-NotchModules`):

```json
{ "type": "capabilities", "platform": "windows", "shell": "wpf-webview2", "hostVersion": "…",
  "caps": { "avell": true, "gpu": true, "docker": true, "bluetooth": true, "fps": false, "claudeDesktop": true,
            "taskbar": true, "dock": true, "appBar": true, "dockTop": true, "startup": true, "background": true,
            "gameMode": true, "wifiJoin": true, "perMonitorDpi": true, "winKey": true, "keyOsd": true, "tray": true,
            "trayMenu": true } }
```

Regras de qualquer host:
- **Chave ausente vale `true`** (um host antigo, ou um detector que deu erro, não esconde nada). Um valor `false` explícito esconde.
- Detectores baratos, rodados **uma vez** e guardados (sem WMI, `Get-NetAdapter`, `Get-PnpDeviceProperty` nem processo externo). Detector que dá erro não entra em `caps` e vai para o log.
- No Windows ficam em `host/capabilities.ps1` (`$CAPABILITY_DETECTORS`); o teste passa detectores falsos (`Get-HostCapabilities -Detectors`). Os tipos estão em `ui/src/lib/capabilities.ts` (`Capability`).

| Chave | Detector no Windows | O que a interface faz sem ela |
| :--- | :--- | :--- |
| `avell` | app Avell Custom Control instalado (`$HAS_AVELL`) | some o atalho e o modo de energia do Avell (aba Note) |
| `gpu` | `nvidia-smi` achado (`$NVIDIA_SMI`) | some o cartão da GPU |
| `docker` | `docker.exe` na pasta do Docker Desktop ou no PATH | o módulo Docker fica "Indisponível" (seção 7) |
| `bluetooth` | rádio Bluetooth (ou adaptador no registro) | some o botão Bluetooth do cartão de controles (aba Note) |
| `fps` | admin ou grupo "Usuários de log de desempenho" e `Notch2.FpsMeter` compilado | o chip de FPS fica desligado e travado (Ajustes › Faixa) |
| `claudeDesktop` | pasta do app Claude Desktop (Store ou instalador antigo) | o módulo Claude Desktop fica "Indisponível" |
| `taskbar` | tipo `Notch2.Taskbar.Bars` carregado | some "Esconder a barra do Windows" (Ajustes › Modo, nos dois modos), o menu "Windows" da aba Apps e, no Dock, o botão direito no ⊞ (Win+X), o botão Visão de tarefas e o "Gerenciador" do menu rápido |
| `dock` | tipo `Notch2.Dock.Identity` carregado | os quadros Dock · Neko e Dock · Completo de Ajustes › Modo ficam desativados ("Indisponível neste computador"), some a página Ajustes › Dock (e o atalho "Apps, ícones e selo do dock ›" / "Opções do dock ›" em Modo) e some o "Virar dock" do menu rápido ("Virar notch" aparece sempre no Dock) |
| `appBar` | tipo `Notch2.Dock.AppBar` carregado | some "Reservar espaço" (Ajustes › Modo, no Dock) |
| `dockTop` | tipos `Notch2.Dock.Identity` e `Notch2.Dock.AppBar` carregados | some a linha "Dock: Embaixo · No topo" (Ajustes › Modo) |
| `dockThumbs` | tipo `Notch2.DockThumbs.Live` carregado e composição do DWM ligada (`DwmIsCompositionEnabled`) | some "Miniaturas das janelas" (Ajustes › Dock) e a prévia do dock fica sempre em lista. O host Linux manda `false` explícito |
| `dockBadges` | tipo `Notch2.Notifications.Db` carregado, `%LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db` existe e o esquema confere (`PRAGMA table_info`: `Notification.HandlerId`/`Type` e `NotificationHandler.RecordId`/`PrimaryId`). Se o esquema mudou numa build do Windows, fica `false` e o host registra uma linha só | some "Notificações do Windows" (Ajustes › Dock) e o selo só usa o número do título; sem ela, também não há a lista "Notificações por app" nem o mapa manual. O host Linux manda `false` explícito |
| `notifList` | `dockBadges` verdadeira, tipo `Notch2.Notifications.Feed` carregado e a tabela `Notification` do `wpndatabase.db` tem as colunas `Id`, `HandlerId`, `Type`, `ArrivalTime` e `Payload` (`PRAGMA table_info`). Se faltar coluna, fica `false` e o host registra uma linha só | some o seletor Notch \| Windows dos Avisos, o selo do dock deixa de ser botão e o menu do app perde o botão "Notificações (N)"; o selo continua só com o número. O host Linux manda `false` explícito (chave ausente valeria "sim") |
| `dockJump` | tipo `Notch2.JumpList.Reader` carregado (`jumplist.cs`) | some a seção "Recentes" do menu do botão direito dos apps do dock. Chave ausente vale "sim": num host antigo a interface pede e nada responde, então a seção nunca aparece. O host Linux manda `false` explícito |
| `startup` | tipo `Notch2.Background.Startup` carregado | reservada: a lista de inicialização do Segundo plano ainda não filtra por ela |
| `background` | tipo `Notch2.Background.Running` carregado | some o botão de apps em segundo plano ao lado do Gerenciador de Tarefas (aba Note) |
| `gameMode` | `scripts\modo-jogo.ps1` existe | some o Modo Jogo (menu rápido e botão da aba Note) |
| `quickSettings` | tipos `Notch2.Quick.Airplane` e `Notch2.Quick.Display` carregados (`quick-settings.cs`) | some a fileira Avião, Hotspot e Projetar da aba Note (e a interface não manda `quickWatch`). Linux: sempre `false` |
| `wifiJoin` | wlanapi respondendo (`Notch2.Wifi.Wlan`) | reservada: a rede nova com senha ainda não filtra por ela |
| `perMonitorDpi` | processo "Per-Monitor V2" | reservada (informativa) |
| `winKey` | tipo `Notch2.WinKey.Hook` carregado | somem as linhas da tecla Win em Ajustes › Teclado (e na busca); a página só some se faltar também `keyOsd` |
| `keyOsd` | tipo `Notch2.KeyOsd.Hook` carregado (`osd-keys.cs`) | some a linha "Teclas de volume" em Ajustes › Teclado (e na busca); a página só some se faltar também `winKey`; Linux: sempre `false` |
| `tray` | tipo `Notch2.Tray.Registry` carregado | some a aba "Bandeja" em Apps, o botão "^" e os ícones promovidos do dock (`dock.bandeja`, Ajustes › Dock) e o Win+B em Ajustes › Teclado. No Linux é sempre falso: o dock de lá não tem bandeja |
| `trayMenu` | o espião da bandeja (`Notch2.TraySpy.Spy`) está rodando e o `FindWindow("Shell_TrayWnd")` devolve a janela dele (`Update-TrayMenuCapability` refaz a capacidade e manda `capabilities` de novo quando o espião liga ou desliga) | itens sem `menu`: some "Menu do app" do minimenu e o botão direito do dock volta a abrir a bandeja do Windows (Win+B); "Fechar" continua. Desligado pelo ajuste `dock.menuBandeja`, a capacidade é falsa. No Linux é sempre falso |
| `aiChat` | `Find-ClaudeCli` acha o `claude.exe` (`~\.local\bin`, `%LOCALAPPDATA%\Microsoft\WinGet\Links` ou `PATH`; sem processo externo) | o módulo Chat de IA fica "Indisponível" e some a aba Chat |
| `work` | `trabalho\config.json` e `trabalho\adaptador.ps1` existem na pasta de dados (`Test-WorkConfigured`) | o módulo Trabalho fica "Indisponível" e some a aba Trabalho |
| `printer` | o tipo `Notch2.Printer.Http` existe (o `printer.cs` compilou; não depende do `octoprint.json`: sem ele a tela Impressora ensina a configurar) | o módulo Impressora 3D fica "Indisponível" e some o botão da aba Note |
| `phone` | `Find-NodeExe` acha o `node.exe` e existem `phone\server.js` e `ui\dist\phone\index.html` (`Test-PhoneAvailable`; não vê o Tailscale: ele aparece no estado da página) | some a página Ajustes › Celular (e as linhas dela na busca) e a ponte não abre |
| `api` | `Start-Api` (`api.ps1`) subiu o vigia de `api\pedidos` (`Notch2.FolderWatch`) e as pastas `api\`, `pedidos` e `respostas` passaram na conferência de permissões (`Test-ApiAvailable`: ninguém de Todos, Usuários ou Usuários Autenticados com escrita). Roda uma vez, quando o host sobe | some a linha "API local (scripts e atalhos)" em Ajustes › Sobre (e na busca) e nenhum pedido é lido. No Linux é sempre falso |
| `transparency` | o Windows não manda (= `true`); o host Linux manda `false` sem compositor | variante sólida (`data-solid`): sem brilho e sem as curvas do topo, borda por dentro |

## 7. Módulos

Módulos são partes inteiras do notch que Ajustes › Geral › Módulos (aba de Geral) liga e desliga (config `modulos` ↔ `modules`, seção 5). **Módulo ligado = ligado nos Ajustes E com a capacidade de que depende** (se depender de alguma). Sem a capacidade o módulo aparece "Indisponível" e não dá para ligar. Tudo ligado = o comportamento de antes dos módulos.

A regra é uma só nos dois lados: `host/modules.ps1` (`Test-ModuleOn`) e `ui/src/lib/modules.ts` (`activeModules`). Desligado, o host para o vigia ou o timer, **para de ler os arquivos** e manda um estado vazio; a interface esconde a tela. Mudança nos Ajustes vale na hora (`Sync-NotchModules`, só mexe no que mudou) e sobrevive ao reinício (o `Loaded` reaplica).

| Config (pt) | UI (en) | Depende de | Desligar faz |
| :--- | :--- | :--- | :--- |
| `claude` | `claude` | — | para os vigias da pasta `claude\`; `Update-Claude` sai cedo; **para o batimento e apaga `notch2.vivo`** (o hook volta a perguntar no terminal); manda `claude` vazio. **Não** para o `$claudeTimer` (ele também chama `Update-Usage` e `Update-QueueDispatch`, que têm guarda própria). A fila também para: ela precisa de `claude` |
| `desktop` | `claudeDesktop` | `claudeDesktop` | `Stop-DesktopQuestions` (o uso pelo histórico do Desktop é do módulo `uso`) |
| `midia` | `media` | — | para `$mediaTimer`; manda `media` vazia; some o card e a capa no chip |
| `agenda` | `agenda` | — | para o timer e o download; some o próximo evento do relógio e o aviso de reunião |
| `apps` | `apps` | — | para `$appsTimer`; some a aba Apps. **Regra D4:** a Win sozinha, Win+S e Win+B voltam para o Windows (o gancho deixa de mapeá-las: `Decider.MapWin`, `MapS`, `MapB`; Win+N e Win+A seguem no notch; sem eles ligados a captura sai) e o ⊞ do dock abre o Iniciar do Windows (`taskbarKey: start`) |
| `acessorios` | `accessories` | — | para a leitura da bateria e o vigia Bluetooth; manda `battery` vazia |
| `docker` | `docker` | `docker` | `Stop-DockerWatch`; manda `dockerInstalled: false` |
| `agentes` | `agents` | — | `Stop-AgentsWatch`; manda `agents` vazio |
| `uso` | `usage` | — | `Stop-UsageWatch`; a leitura do cache do Claude Code (`~/.claude.json`) e do histórico do Desktop sai cedo; manda `usage` vazio |
| `fila` | `queue` | — | `Stop-QueueDispatch`; some a aba Fila e o chip |
| `ia` | `chat` | `aiChat` | `Stop-ChatTurn -Reason module` (a resposta em andamento para e fica gravada como `cancelled`); as mensagens `chat*` são ignoradas; some a aba Chat |
| `impressora` | `printer` | `printer` | `Stop-Printer` (para os timers, abandona a rodada em andamento, esvazia o estado e o aviso); as mensagens `printer*` são ignoradas; manda `printer` com `status: off`; some o botão e a tela Impressora |
| `trabalho` | `work` | `work` | `Stop-Work` (para os timers, mata a árvore do adaptador rodando e esvazia a fila); as mensagens `work*` são ignoradas; manda `work` com `configured: false`; some a aba Trabalho |

**Mensagens da interface de um módulo desligado são ignoradas** (`Test-ModuleBlocked`, lista fixa `$MODULE_MESSAGES` em `modules.ps1`; vale antes do `switch` de `Invoke-UiMessage`). Ficam de fora de propósito: `appIcons` (o dock também usa), `claudeHealth`/`claudeFix`/`vscodeTerminal` (a tela Claude corrige a integração mesmo com o módulo desligado), `permission`/`focus` (só chegam com pedido na tela) e `trayWatch`/`trayOpen`/`trayMenu`/`trayClose`/`trayKill`/`shellAck` (a bandeja e o ack são da capacidade, não de módulo).

Ordem no host (importa): no `ready` a interface recebe `hello`, depois `winKeyState`/`Sync-WinKey` (com `$script:uiReady` já verdadeiro), os estados de sempre, **`capabilities` e só então `Sync-NotchModules -Force`**. No `Loaded` da janela: `Start-ClaudeWatchers`, os timers e, no fim, `$script:modulesReady = $true` e `Sync-NotchModules -Force`. Antes de `modulesReady` o Sync não faz nada (a carga acontece do jeito de sempre).

Um host novo (Linux) implementa os mesmos 13 módulos com o que tiver (MPRIS no lugar de mídia, `.desktop` no lugar do Iniciar etc.); o que não tiver deve responder `false` na capacidade correspondente, não esconder o módulo por conta própria.

## 8. Host Linux (Electron, i3 em X11)

Implementado nas fases Linux L1, L2 e L3 em `notch2/linux/` (plano: `docs/planos/fase-linux.md`). Roda a mesma `ui/dist` numa janela do Electron e fala o mesmo contrato de mensagens e arquivos; a interface só ganhou o adaptador de transporte `electron`. Alvo: Linux Mint com **i3** (X11); o Cinnamon abre a janela, mas não é critério de aceite. Wayland não é suportado (o `notch.sh` força `--ozone-platform=x11`). Instalação e uso: `notch2/linux/LEIAME.md`.

O que já existe: L1 (esqueleto) entrega janela, foco, capacidades, `config.json`, Claude Code (sessões, pedidos de permissão, resposta, som, foco no VS Code) e os ajustes. L2 entrega mídia, aba Note (volume, brilho, Wi-Fi, Bluetooth, CPU/RAM/GPU, bateria, acessórios, atalhos), as telas de Som, Rede e Bluetooth, fila (`queue`), uso (`usage`) e agentes (8.6). L3 entrega Modo Dock com reserva de espaço, aba Apps, arrastar/ilha/outra tela, tela cheia e Modo Jogo simples (8.8). Agenda, Docker, bandeja e layout de teclado ficam fora: o host ignora essas mensagens (uma linha no log por tipo).

### 8.1 Transporte `electron`

| Transporte | Quando | Enviar (UI -> host) | Receber (host -> UI) |
| :--- | :--- | :--- | :--- |
| `electron` | `window.notchHost` existe (host Linux) | `window.notchHost.send(obj)` -> `ipcRenderer.send('notch:ui', obj)` | `window.notchHost.subscribe(fn)`; o host manda por `webContents.send('notch:host', obj)` |

- A ponte é só o `preload.js` (`contextIsolation`, `sandbox`, sem `nodeIntegration`). Mensagem = objeto JSON com `type` (mesmas regras da seção 1).
- A página é servida pelo protocolo próprio `notch://app/` (lê `ui/dist`; variável `NOTCH_DIST` troca a pasta). O host só aceita mensagem vinda de uma página `notch://app/` (ou do Vite, com `--dev`). Navegação e `window.open` para fora são bloqueados; pedido de permissão do navegador é negado.
- Mensagens tratadas (U->H): `ready`, `bounds`, `ping`, `stats`, `panel`, `keyboard`, `permission`, `focus`, `sound`, `notchConfig`, `notchConfigSave`, `maintenance` (`about`, `restart`, `openLog`, `openData`) e `quit` (L1); `media`, `mediaFocus`, `deviceWatch`, `brightness`, `volume`, `mute`, `radio`, `launch`, `audioWatch`, `audioDefault`, `audioApp`, `micMute`, `soundTest`, `netWatch`, `wifiScan`, `wifiJoin`, `wifiForget`, `wifiConnect`, `btWatch`, `btLink`, `battery`, `queueAdd`, `queuePaste`, `queueTarget`, `queueRemove`, `queueUp`, `queueUse`, `usageStatus` e `usageInstall` (L2); `nekoSkins` e `nekoSkinsFolder` (N5, `neko-skins.js`, mesmo contrato e limites do Windows, `fs.watch` na pasta); `dragStart`, `dragEnd`, `resetPlace`, `screenMove`, `dockWatch`, `dockClick`, `dockLaunch`, `dockWindow`, `dockPin`, `appsWatch`, `appIcons`, `appLaunch`, `windowFocus`, `appPin`, `gameMode`, `gameConfig` e `gameConfigSave` (L3). Outras são ignoradas.
- No `ready` o host manda: `hello`, `capabilities`, `notchConfig`, `placement`, `screens`, `game`, o estado do `claude` e, conforme os módulos ligados, `media`, `queue`, `usage`, `agents` e `accessories`, e por fim `nekoSkins`. Os ícones já mandados (`image` com chave `app:`) são esquecidos: a interface pede de novo.
- Módulo desligado nos Ajustes (`notch.modules.<id> = false`): o host para a fonte (sem sinal, sem leitura) e ignora as mensagens dele: `media` (mídia), `accessories` (`battery`, `btWatch`, `btLink`), `queue` (fila; também desliga com `claude`), `usage`, `agents` e `apps` (`appsWatch`, `appLaunch`, `windowFocus`, `appPin`; o dock e o `appIcons` continuam).
- `bounds` aceita, além de `x, y, w, h` (px de CSS), a lista opcional `rects: { x, y, w, h }[]`: se vier, ela substitui o retângulo único (várias áreas clicáveis). A interface manda `rects` só no Modo Dock (veja 2.1).
- Regra do host Linux para `rects` (igual à do Windows): de 1 a 4 itens, todos com os 4 números finitos, viram o SHAPE (um retângulo por item); lista vazia, com mais de 4 ou com algum inválido = só o retângulo `x, y, w, h`.

### 8.2 Janela, foco e área clicável

| Parte | Windows | Linux (i3) |
| :--- | :--- | :--- |
| Janela | WPF + WebView2, `NOACTIVATE` | `BrowserWindow` sem moldura, 900×420 DIPs × zoom (P 0,85 / M 1 / G 1,15), `type: 'notification'`; WM_CLASS `notch-linux` |
| Posição | topo da tela escolhida, arrastável, ilha; Modo Dock na base | igual (L3, veja 8.8): topo central da tela escolhida ou da **principal** (`bounds` da tela, não a área de trabalho: o notch fica **por cima da polybar/i3bar**). `config.json` › `linux.offsetY` desce o notch colado no topo (veja 8.4) |
| Área clicável | `SetWindowRgn` | `win.setShape(retângulos)` (extensão SHAPE do X); fora dos retângulos o clique cai na janela de baixo (a barra continua clicável) |
| Todas as áreas de trabalho | janela do shell | i3: `sticky enable`, `border none`, `move absolute position X Y` por IPC (`[id=<xid>]`); outros WMs: `type: 'dock'` + `setVisibleOnAllWorkspaces` |
| Foco | `NOACTIVATE` nunca pega foco | `WM_HINTS.input = False`. O i3 foca a janela clicada mesmo assim (o Chromium não anuncia `WM_TAKE_FOCUS`), então há uma **guarda**: se `_NET_ACTIVE_WINDOW` virar o notch fora do modo teclado, o host devolve o foco à última janela ativa (ClientMessage com origem 2) |
| Modo teclado (`keyboard`) | tira o `NOACTIVATE` e foca | liga `input = True` e ativa a janela; ao desligar volta o foco para a janela de antes |
| Mouse saiu | evento do WebView2 | com o painel aberto o host confere o cursor a cada 150 ms e manda `pointer { inside: false }` (o SHAPE esconde a saída do mouse do Chromium) |
| Tela cheia | o notch some | o notch some (`hide`) com a janela ativa em `_NET_WM_STATE_FULLSCREEN` na tela dele; maximizada não conta (veja 8.8) |

Sem compositor (picom desligado) a janela é **opaca**: sem transparência, o brilho do notch e os cantos viram preto. O host detecta o compositor pelo dono da seleção `_NET_WM_CM_S0` e, sem ele: fundo preto, injeta `opaque.css` (esconde `.notch-glow`) e recorta o SHAPE em degraus seguindo o notch (margem do brilho 30 px, ombro 10 px, cantos de raio 16; margem e ombro em `ui/src/lib/bounds.ts`, raio em `ui/src/components/notch.tsx`). Os degraus só valem no Modo Notch colado no topo; na ilha e no Modo Dock o recorte sem compositor são os retângulos do `bounds` (cantos pretos). Com compositor (ex.: `picom`), a janela é transparente e o recorte é o retângulo do `bounds` (ou os `rects`). Para o picom não pôr sombra na janela: `shadow-exclude = "class_g = 'notch-linux'"` e `fade-exclude` igual.

### 8.3 Capacidades e `placement`

`capabilities` com `platform: "linux"`, `shell: "electron"`, `hostVersion` (o do `package.json` do host) e as chaves: verdadeiras `bluetooth` e `wifiJoin` (L2), `dock`, `appBar` e `gameMode` (L3), `gpu` (se `nvidia-smi` está no `PATH`) e `aiChat` (se o `claude` está no `PATH` ou em `~/.local/bin`; Q2); falsas `avell`, `fps`, `claudeDesktop`, `quickSettings` (fileira Avião, Hotspot e Projetar: só Windows), `keyOsd` (aviso das teclas de volume, só Windows), `dockTop` (dock no topo, só Windows por enquanto; chave ausente valeria "sim"), `dockJump` (recentes do app no menu do dock: jump list do Windows; chave ausente valeria "sim"), `taskbar`, `startup`, `background`, `winKey`, `tray`, `trayMenu` (menu e Fechar na bandeja), `docker`, `work` (módulo Trabalho, só Windows; N2a), `printer` (módulo Impressora 3D, só Windows por enquanto), `dockThumbs` (miniaturas ao vivo do dock, só Windows), `dockBadges` (notificações por app no selo do dock, só Windows), `notifList` (lista das notificações do Windows nos Avisos, só Windows), `perMonitorDpi`. `claudeDesktop: false` só esconde o módulo do Claude Desktop (UI Automation); sessões que chegam pelo hook com `origem: desktop` aparecem normalmente.

`placement` no formato que a interface lê (`Placement` em `ui/src/lib/settings.ts`), montado numa função só (`placementMessage` em `placement.js`) e mandado quando muda: `dx` (px de CSS), `floating`, `up`, `dragging`, `moved` (só no Modo Notch, com posição salva na tela atual), `layout` (`notch` ou `dock`, a verdade do host) e `edgeGap` (30 no Modo Notch, 6 no Modo Dock). `edge` não é mandado (ausente = `bottom`: o topo fica fora no Linux, onde ficaria a polybar do i3). Parado no centro do topo: `{ dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }`.

Limitação conhecida: a interface ainda mostra controles que só existem no Windows mesmo com a capacidade falsa (Modo Avell, "Segundo plano", a aba Teclado com a tecla Win, textos "do Windows", "WebView2" na tela Sobre) e, na aba Note do Linux, a linha "Energia" (`powerMode: null`), o chip de layout de teclado (`keyboard: null`), o botão "Testar som e microfone" (o host só toca o teste de som; microfone não existe no Linux) e os links "Windows"/"Configurações do Windows" das telas de Rede e Bluetooth (no Linux abrem `nm-connection-editor` e `blueman-manager`). Esconder isso é da interface, não do host.

### 8.4 `config.json` no Linux

O arquivo fica na pasta de dados (seção 4: `$XDG_STATE_HOME/gustavo-notch` ou `~/.local/state/gustavo-notch`; `NOTCH_DATA_DIR` vence). Duas chaves de topo, as duas tolerantes a valor inválido (volta ao padrão):

| Chave | Quem escreve | Conteúdo |
| :--- | :--- | :--- |
| `notch` | a interface (`notchConfigSave`) | os ajustes em inglês, guardados e devolvidos como vieram (no máximo 64 KB). O host só lê `size` (tamanho P/M/G), `modules.*` (o que liga cada fonte; `modules.claude` também liga o batimento do Claude), `closed.system` (CPU/RAM no notch fechado), `autoQueue` (despacho automático da fila) e, na L3, `layout` (Modo Notch ou Dock), `variant.dock`, `display`, `dock.reserve` e `dock.reserveNeko` (reserva de espaço no Completo e no Neko), `dock.status` (status no dock) e `dock.openApps` (apps abertos no dock). A conversão pt ↔ en da seção 5 é do host do Windows; no Linux não há conversão |
| `linux` | o usuário, à mão (`gpu`, `offsetY`); o host (`screen`, `places`) | `{ "gpu": "auto" \| "off", "offsetY": número, "screen": chave, "places": { chave: { x, y, floating } } }` |

- `linux.offsetY`: inteiro entre -100 e 400, padrão **0**. Soma ao topo da tela principal, para quem usa uma barra no topo e quer o notch abaixo dela (ou acima, com valor negativo). Vale só para o host Linux; o padrão 0 deixa o notch por cima da barra.
- `linux.gpu`: `"off"` chama `app.disableHardwareAcceleration()` (para driver de vídeo com problema). Padrão `"auto"`.
- `linux.screen` e `linux.places` (L3, gravados pelo host ao soltar o arraste, "Voltar pro centro" e "Outra tela"): chave da tela (`id` do `screen` do Electron, em texto) e posição do notch por tela em fração da tela (`x` do centro e `y` do topo do notch, de 0 a 1; `floating` = ilha). Sem posição = centro do topo. Valor inválido é ignorado. Gravar não mexe em `gpu`/`offsetY` nem nas outras chaves.
- Mudar o arquivo à mão exige reabrir o notch (`notch.sh --reabrir`).

### 8.5 Claude Code, pasta de dados e instância

- O host faz o papel do `notch2.ps1` para o hook: lê `claude/<sessao>.json` (sessões, no máximo 6 h) e `claude/pedidos/` (pedidos de permissão, no máximo 15 min) com `fs.watch` + releitura a cada 15 s, e grava a resposta atomicamente em `claude/respostas/<id>.json` (`permitir`, `negar`, `terminal`, `responder`). O batimento é o arquivo `notch2.vivo`, tocado a cada 5 s; o hook só faz pergunta ao notch se ele estiver com menos de 15 s. Ao fechar, o host apaga o `notch2.vivo`.
- Foco no projeto (`focus`): lista as janelas por `_NET_CLIENT_LIST` e ativa a do **VS Code** cujo título contém o nome do projeto (mesma regra do Windows). Sem VS Code aberto, nada acontece.
- Som: `paplay`/`pw-play` com os sons do freedesktop, se existirem; sem eles, silêncio.
- Uma instância por vez (`requestSingleInstanceLock`). `notch.sh --reabrir` pede para a instância aberta se reiniciar (ou a encerra à força depois de 15 s) e abre a nova; é o que o atalho do menu de aplicativos usa. O pid fica em `notch-linux.pid` e o log em `notch-linux.log` (rotação em 1 MB), na pasta de dados. No i3 ≥ 4.22, `i3-gaps.json` (`{ "base": px }`) guarda o vão da base de antes da reserva até ele ser devolvido (8.8).

### 8.6 Sistema, mídia e Claude completo (L2)

Mesmos formatos de mensagem do Windows (`ui/src/lib/media.ts`, `device.ts`, `sound.ts`, `network.ts`, `bluetooth.ts`, `contracts/messages.ts`). Tudo pelo D-Bus (`@particle/dbus-next`, JS puro; o barramento de sistema respeita `DBUS_SYSTEM_BUS_ADDRESS`) ou por programa sem root.

| Parte | Fonte no Linux | Quando lê |
| :--- | :--- | :--- |
| Mídia (`media`, `image`) | MPRIS no barramento da sessão (`org.mpris.MediaPlayer2.*`, menos `playerctld`); até 3 players, o que toca primeiro. Capa `file://` lida direto, `https://` baixada (5 s, 2 MB) e mandada uma vez por `image` (chave `cover:<id>\|<título>\|<artista>`); sem capa: `icon: null`. `mediaFocus` usa `Raise` do MPRIS, senão ativa a janela pelo `WM_CLASS` | `NameOwnerChanged`, `PropertiesChanged` e `Seeked`; posição a cada 1,5 s só com o painel aberto |
| Volume, saídas, apps (`controls`, `audio`) | `pactl -f json` (`list sinks\|sources\|sink-inputs`, `set-*`); sem `pactl`, `wpctl` (`status`, `get-volume`, `set-*`) | `pactl subscribe` só com `audioWatch` (com `wpctl`, releitura a cada 1,5 s); `soundTest` toca os sons do freedesktop; teste de microfone não existe |
| Brilho | `/sys/class/backlight/<placa>` (firmware > platform > raw); grava pelo logind `SetBrightness` em `/org/freedesktop/login1/session/auto`, senão `brightnessctl`. Sem placa: `null` | com `deviceWatch` (a cada 2 s) |
| CPU, RAM, GPU, bateria (`stats`, `controls`) | `/proc/stat` (diferença), `/proc/meminfo` (`MemAvailable`), UPower `DisplayDevice` + `OnBattery`; `nvidia-smi` só se a placa não estiver `suspended` em `runtime_status` | com `deviceWatch`; `closed.system` liga a leitura de CPU/RAM a cada 3 s com o notch fechado |
| Acessórios (`accessories`) | UPower `EnumerateDevices` (mouse, teclado, fone, controle) | a cada 2 min e no `battery` |
| Wi-Fi e cabo (`controls`, `network`) | NetworkManager: `GetDevices`, `WirelessEnabled`, ponto de acesso ativo, `Wired.Speed`, `RequestScan`, `ActivateConnection` (rede salva), `AddAndActivateConnection` (senha; WPA2 ou WPA3 conforme o AP; oculta), `Delete` (`wifiForget`). Entrar espera a conexão ativar por até 15 s; falhou, apaga só a conexão que criou. A senha não vai para log nem mensagem. Ping pelo `ping`; Tailscale pela interface `tailscale0` | com `netWatch` (a cada 3 s; listas a cada 5 leituras); `scanError` sempre `null` |
| Bluetooth (`controls`, `bluetooth`) | BlueZ: `Adapter1.Powered` (rádio travado: `rfkill unblock bluetooth` e tenta de novo), `Device1` pareados, `Battery1.Percentage` (só conectado), `Connect`/`Disconnect` em qualquer tipo (`canConnect: true`); id `bt:<mac em minúsculas>` | sinais do BlueZ só com `btWatch` |
| Atalhos (`launch`) | lista fixa por WM em `launch.js` (Configurações, monitor do sistema, print, bloquear; Wi-Fi e Bluetooth abrem `nm-connection-editor`/`blueman-manager`). Programa ausente só gera log | no clique |
| Fila (`queue`) | `fila.json` e o protocolo `.proximo`/`.perguntando`/`.enviado` da seção 3, portado de `queue-dispatch.ps1`; `.proximo` gravado sem sobrescrever um existente; `.perguntando` parado há 150 s é apagado | `fs.watch` na pasta `claude/` (sessões e `.enviado`); o `fila.json` só o host grava |
| Uso (`usage`) | `~/.claude.json` › `cachedUsageUtilization` (varredura do texto, só essa chave; nunca o resto do arquivo) junto com os `uso/claude*.json` (um por conta; mesma separação por conta da seção 3); `usageInstall` roda `notch/claude/instalar-statusline.js` com o Node do `PATH` (senão o do Electron) | `fs.watch` (1 s de espera) |
| Chat de IA (`chat`, `chatSend`, `chatStream`, `chatCancel`, `chatNew`, `chatOpen`, `chatDelete`, `chatCopy`, `chatState`) | `linux/chat.js`: os mesmos argumentos, arquivos e regras da seção 2.8; `spawn` com `detached` (grupo próprio) + `readline`; Parar = `SIGTERM` no grupo e `SIGKILL` 3 s depois; copiar pelo `clipboard` do Electron. Módulo `chat` desligado ou fechar o host encerram o turno | só durante a resposta: as linhas juntadas a cada 50 ms |
| Agentes (`agents`) | `agentes/<sessao>/*.json` do hook (12 sessões, 40 agentes cada, 64 KB por arquivo; limpa os de mais de 6 h) | `fs.watch` recursivo (400 ms de espera) |

`controls` no Linux manda `gameMode: { on, busy: false }` (`on` = existe `modo-jogo.ativo`, L3), `avell: null`, `powerMode: null` e `keyboard: null`.

Com o notch fechado (e `closed.system` desligado) nada roda em ciclo além do batimento do Claude: medido no WSL (Xvfb + i3, serviços falsos), 0,5 a 0,6% de um núcleo somando todos os processos do Electron, sem nenhuma chamada ao `pactl` nem processo filho sobrando.

Variáveis só de teste: `NOTCH_BACKLIGHT_DIR`, `NOTCH_CLAUDE_JSON`, `NOTCH_CLAUDE_SETTINGS`. Serviços falsos em `notch2/linux/testes/fakes/` (veja o `LEIAME.md`).

### 8.7 O que o Linux ainda não faz (planejado)

| Parte | No Windows hoje | Plano para o Linux |
| :--- | :--- | :--- |
| Modo Jogo (fechar apps, Turbo), FPS | scripts e ETW | só o arquivo `modo-jogo.ativo` (L3, 8.8); o resto e o FPS não |
| Aviso de app piscando com a barra escondida (`dockAttention`) | barra do Windows | não existe (não há barra para esconder); o piscar aparece no `dock` como `flashing` |
| Miniaturas ao vivo na prévia do dock (`dockThumbs`) | DWM (`DwmRegisterThumbnail`) por cima do WebView2 | não: a prévia das janelas é só em lista; `dockThumbs: false` (a mensagem `dockThumbs` é ignorada) |
| Notificações pendentes por app no selo do dock (`dockBadges`) | banco da Central de Notificações (`wpndatabase.db`, só o número) | não: o selo vem só do número no título e sem o mapa manual; `dockBadges: false` (a opção "Notificações do Windows", a linha e a folha "Notificações por app" somem; `dockNotifWatch` e `dockNotifMap` são ignorados) |
| Lista das notificações do Windows nos Avisos (`notifList`) | banco da Central de Notificações (`wpndatabase.db`, `Payload` lido só com os Avisos abertos, texto só para a tela) | não: `notifList: false` (a seção "Windows" dos Avisos não existe; `notifFeedWatch`, `notifHide` e `notifOpen` são ignorados) |
| Recentes no menu dos apps do dock (`dockJump`) | jump list do Windows (`IApplicationDocumentLists`, COM do shell, `host/jumplist.cs`), até 5 itens com nome e ícone | não: `dockJump: false` (a seção "Recentes" não aparece; `dockJump` e `dockJumpOpen` são ignoradas) |
| Impressora 3D (OctoPrint) | `host/printer.cs` + `printer.ps1` (`HttpWebRequest` em thread de fundo) | mesma leitura REST em Node (`http`, mesmas regras de chave, tempo e limite); `printer: false` até lá |
| Medidor de pico na tela Som (`audioPeaks`) | `Meters` em `audio.cs` (`IAudioMeterInformation`), 10 leituras por segundo só com a tela aberta | não: o `pactl` não dá pico (seria um `parec` por app); o host não manda `audioPeaks` e a barra não aparece |
| Tecla Win | gancho global | `bindsym` do i3 chamando o notch; sem isso `winKey` = falso |
| Bandeja | `NotifyIconSettings` | StatusNotifierItem |
| Agenda, Docker, layout de teclado | Graph/ICS, Docker Desktop, `HKL` | fora do escopo atual |
| Anti-cheat | FACEIT, Gamers Club | não existem no Linux: o notch não trata |
| Início com o sistema | atalho em `shell:startup` | `~/.config/autostart/gustavo-notch.desktop` (já feito pelo `instalar.sh`) ou `exec` no config do i3 |

### 8.8 Dock, janelas, tela cheia e Modo Jogo (L3)

Mesmos formatos de mensagem do Windows (`ui/src/lib/dock.ts`, `apps.ts`, `screens.ts`, `device.ts`, `settings.ts`). Tudo por evento do X (PropertyNotify) ou do i3; timer só durante o arrasto e no status do dock visível.

| Parte | No Linux | Quando |
| :--- | :--- | :--- |
| Lugar (`placement`, `dragStart`, `dragEnd`, `resetPlace`) | contas do `placement.ps1` portadas (`drag.js`): o notch desliza no topo ou vira ilha (solto a 60 DIPs ou mais do topo), o centro fica a 90 × zoom da borda e o `dx` diz quanto o notch anda dentro da janela; soltar a menos de 24 DIPs do centro do topo volta a "centralizado". No i3 a janela anda pelo IPC (`move absolute position`, um pedido por vez); nos outros, `setPosition` | arrasto: cursor do Electron a cada 16 ms e o botão pelo `QueryPointer` do X (soltou fora da janela também termina) |
| Modo Dock | `notch.layout = 'dock'`: janela no centro da base da tela (base útil + o que a própria reserva tirou), `placement.layout = 'dock'` e `edgeGap: 6`; não arrasta e "Voltar pro centro" não faz nada | ao mudar o ajuste, o tamanho, a tela ou a área útil |
| Telas (`screens`, `screenMove`) | `screen.getAllDisplays()` da esquerda para a direita; chave = `id` do Electron; nome "Tela do note" (interna), o `label` ou "Tela N"; `scale` = `scaleFactor` × 100. Tela escolhida desconectada: vai para a principal (a escolha fica gravada) | `display-added`, `display-removed` e `display-metrics-changed` (300 ms de espera): reposiciona, refaz a reserva e a tela cheia. Diferente do Windows, o host não reinicia |
| Dock (`dock`, `dockClick`, `dockLaunch`, `dockWindow`, `dockPin`, `dockPinMove`) | janelas por `_NET_CLIENT_LIST_STACKING` (a da frente primeiro), sem o notch, docks, avisos, `SKIP_TASKBAR` e diálogos filhos; agrupadas pelo `.desktop` (`StartupWMClass`, id ou executável casando com o `WM_CLASS`) ou, sem `.desktop`, pela classe. Chave: `desktop:<id do .desktop>` ou `class:<classe>`. `minimized` = `_NET_WM_STATE_HIDDEN` (no i3 sempre falso); `flashing` = urgência do `WM_HINTS` ou `DEMANDS_ATTENTION`. Clique: a mesma regra do Windows (abre, foca a mais recente, minimiza a da frente com uma janela, alterna com várias); minimizar = `WM_CHANGE_STATE` Iconic (o i3 não minimiza: lá só foca); fechar = `_NET_CLOSE_WINDOW`; focar = `_NET_ACTIVE_WINDOW` fonte 2. Só age em janela da última lista. `dockPinMove { key, before }` (2.6): reordena o `apps.json` (`movePin` em `dock.js`, a mesma regra do `Move-PinnedApp` do Windows) só com chaves de fixados da última lista, e responde com `dock` e `appList` | `dockWatch`: eventos do root (`_NET_CLIENT_LIST`, `_STACKING`, `_NET_ACTIVE_WINDOW`) e de cada janela listada (título, estado, dicas, ícone), juntados em 250 ms |
| Status do dock (`dockStatus`) | rede (cabo > Wi-Fi > nenhuma) do NetworkManager, volume do `pactl`/`wpctl`, bateria do UPower | a cada 5 s, só com o dock visível no Modo Dock e `dock.status` ligado. Sem `kb` (nada de indicador de teclado no Linux); a roda do mouse manda `volume` como no Windows |
| Aba Apps (`appsWatch`, `appList`, `windows`, `appLaunch`, `windowFocus`, `appPin`) | apps = `.desktop` de `$XDG_DATA_HOME/applications`, `$XDG_DATA_DIRS/*/applications` e flatpak (o primeiro id ganha; fora `NoDisplay`, `Hidden`, `OnlyShowIn`/`NotShowIn` do desktop atual); nome `Name[pt_BR]` > `Name[pt]` > `Name`; abrir = `gtk-launch <id>` (sem ele, o `Exec` sem os códigos `%f/%u...`, sem shell); só ids da lista | lista relida a cada 10 min ou quando uma pasta `applications` muda |
| Fixados | `apps.json` na pasta de dados, `[{ id, name }]` com o id do `.desktop` (mesmo arquivo para o dock e a aba Apps; até 24). App sem `.desktop` não fixa | na hora |
| Ícones (`appIcons` -> `image`) | chaves `app:desktop:<id>` (tema `hicolor`, tamanho perto de 64, depois `scalable` e `pixmaps`; PNG ou SVG até 512 KB, data URL) e `app:class:<classe>` (`_NET_WM_ICON` da janela: ARGB não pré-multiplicado -> BGRA pré-multiplicado -> `nativeImage.createFromBitmap` -> PNG). Sem ícone no tema, o da janela | uma vez cada; esquecidos no `ready` |
| Reserva (Modo Dock + "Reservar espaço" da variante em uso; `appBar`) | altura = (40 + 6 + 4) × zoom × escala, em pixels. i3 ≥ 4.22: `gaps bottom all set <antes + px>` (todas as áreas e telas), reaplicado no evento `workspace` `init`, e de volta ao valor de antes ao sair do Modo Dock ou fechar (`i3-gaps.json` guarda o valor de antes até devolver; se o notch cair, a próxima abertura devolve). i3 < 4.22: janela InputOnly do tipo DOCK com `_NET_WM_STRUT_PARTIAL` na base da tela. Outros WMs: `_NET_WM_STRUT_PARTIAL` na janela do notch, só se a tela encosta na base da tela X. "Esconder a barra" não existe no Linux e não entra na conta | só quando muda (ajuste, tamanho, tela); 800 ms depois reposiciona o notch |
| Tela cheia | `_NET_ACTIVE_WINDOW` (evento do root) + `_NET_WM_STATE` da ativa (evento da própria janela: F11 sem trocar de janela). Some se tem `FULLSCREEN` e o centro dela está na tela do notch; `MAXIMIZED_*` não conta. Some = `pointer {inside:false}` + `hide()`; volta com `showInactive()` (no i3: `sticky`, `border none` e posição de novo). O notch ativo (modo teclado) não muda nada | por evento |
| Modo Jogo (`gameMode`, `game`, `gameConfig`) | só o arquivo `modo-jogo.ativo` na pasta de dados (criado atômico, apagado ao desligar); `game {on}` e `controls.gameMode.on` seguem o arquivo, inclusive criado ou apagado por fora. `gameConfig` responde `{ closeApps: [], killApps: [], stopWsl: false, avellTurbo: false, anticheatPause: false, apps: [], hasAvell: false }` e `gameConfigSave` não grava nada | `fs.watch` da pasta (filtrando o nome) + conferência a cada 15 s |

Ao fechar, o host devolve a reserva (espera no máximo 1,5 s) antes de sair.

Para escrever **outro** host (ex.: Tauri, Wayland com layer-shell): (1) implementar o transporte (seção 1), (2) mandar `capabilities` com `false` para o que não existir, (3) ler e escrever os arquivos da seção 3 na pasta de `dataDir()`. Wayland não deixa capturar tecla global nem listar janelas sem o IPC do compositor, e o GNOME não implementa `wlr-layer-shell`.

## 9. Ponte do celular (HTTP)

`notch2/phone/server.js` (Node, JS puro; roda no `node.exe` assinado). Escuta **só em `127.0.0.1:47630`** (porta ocupada: `erro: 'porta'` no `estado.json` e saída com código 3). O celular chega pelo `tailscale serve --bg --https=443 http://127.0.0.1:47630` (HTTPS válido só na tailnet; **nunca Funnel**). Nenhuma regra de firewall e nada no perfil Público.

**Toda rota `/api`**, nesta ordem: (1) `Host` na lista (`*.ts.net` com porta opcional, ou `127.0.0.1:<porta>`), senão **403**; (2) cabeçalho `Origin`, **se vier** (o painel de notes chama outros notes por fetch cross-origin): só origem da mesma tailnet (veja "CORS"), senão **403** `{ error: 'origem' }`; `OPTIONS` (preflight) acaba aqui, com **204** sem corpo; (3) cabeçalho `Tailscale-User-Login` igual ao dono (login de `tailscale status --json`, relido a cada 60 s), senão **403** `{ error: 'dono' }`; sem dono identificado a API fica fechada; pedido local direto não traz o cabeçalho e é recusado; (4) `Authorization: Bearer <token>` (sem cookie, sem CSRF), senão **401**. `GET /api/health` e `POST /api/pair` não pedem o Bearer. Os estáticos pedem só o `Host`.

| Rota | Resposta |
| :--- | :--- |
| `GET /` e estáticos | arquivos de `ui\dist\phone` (lista branca por extensão; `..`, `%2e%2e`, `\`, `:` e byte nulo = 404; desconhecido = 404; `index.html` na raiz) |
| `GET /api/health` | `{ ok: true }` |
| `POST /api/pair` `{ code, name }` | `{ token, deviceId, pcName }`. **401** código errado, vencido ou já usado; **429** mais de 5 tentativas por minuto (acertando ou errando); **409** 5 aparelhos já pareados; **413** corpo > 4 KB; **400** JSON ruim. `name` até 40 caracteres, limpo |
| `GET /api/state` | `{ pc: { name }, notch: { alive }, gameMode, claude: { sessions: [{ project, state: 'working'\|'waiting'\|'done', title }], requests: [PhoneRequest] } }`. `alive` = `notch2.vivo` com menos de 15 s. `sessions` nunca leva mensagem, prompt nem caminho. `requests` leva o alvo (veja abaixo) |
| `POST /api/claude/answer` `{ id, decision, answers? }` | `{ ok: true }` e grava `claude\respostas\<id>.json` (seção 3). **400** `pedido` (id fora de `^[\w-]{1,64}$` ou `desk-…`), `decisao` (fora da lista do tipo), `resposta` (índices ruins); **409** `sumiu` (o pedido não existe mais, é velho ou já tem resposta) e `indisponivel` (notch fechado, Modo Jogo ou o hook já parou de esperar: mais de 5,5 min); **413**/**400** corpo grande/JSON ruim |
| `GET /api/push/key` | `{ key }` chave pública VAPID (65 bytes X9.62 em base64url: o `applicationServerKey`) |
| `POST /api/push/subscribe` | corpo `PushSubscription.toJSON()` (`{ endpoint, keys: { p256dh, auth } }`) → `{ ok: true }`; **400** `inscricao` se o endereço não é `https` (porta padrão, sem usuário/fragmento, até 1024 caracteres) em `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com` ou `*.notify.windows.com`, ou se as chaves não são P-256 (65 bytes) e segredo de 16 bytes. Uma inscrição por aparelho; o mesmo endereço em outro aparelho troca |
| `DELETE /api/push/subscribe` | `{ ok: true }`; tira a inscrição do aparelho do Bearer |
| `DELETE /api/device` | **204** sem corpo: o aparelho do Bearer se revoga sozinho (`auth.forget`) e leva a inscrição de push; depois disso o mesmo token dá **401**. É o "Remover do painel" do celular; só mexe no próprio aparelho |
| `OPTIONS /api/*` | **204** sem corpo e sem dado (qualquer rota `/api`, existente ou não): `Access-Control-Allow-Origin: <origem>`, `Allow-Methods: GET, POST, DELETE`, `Allow-Headers: Authorization, Content-Type`, `Max-Age: 600`, `Vary: Origin`. Sem `Origin` ou com origem fora da lista: **403** `origem`. Vem depois da checagem de `Host` e antes da do dono |

- **Pedidos do Claude (`PhoneRequest`, `claude.requests`):** `{ id, project ≤ 60, conversation ≤ 100, tool ≤ 60, title ≤ 120, target ≤ 300, kind: 'permission'\|'question'\|'queue', questions?: [{ question ≤ 300, header ≤ 40, multiple, options: [{ label ≤ 200, description ≤ 200 }] }] (só em `question`; até 4 perguntas e 12 opções), origin ≤ 32, createdAt (ISO), answerable }`. Vêm de `claude\pedidos\*.json` (do mais antigo ao mais novo, até 10, no máximo 15 min); **pedidos `desk-<hash>` (janela do Claude Desktop) não entram**. `queue` = "rodar o próximo da fila?" (`tipo: 'fila'`). `answerable` = notch aberto, fora do Modo Jogo e pedido com menos de 5,5 min (o hook espera 5 min). O `target` é o mesmo texto que o notch mostra (aprovar sem ver o que o Claude vai fazer não tem sentido); só sai depois de Host + dono + Bearer.
- **Respostas:** `decision` por tipo: `permission` → `allow`/`deny`/`terminal`; `question` → `answer`/`terminal`; `queue` → `allow` (Sim)/`deny` (Não). Gravado como o host: `allow`=`permitir`, `deny`=`negar`, `terminal`=`terminal`, `answer`=`responder`. **O celular nunca manda texto de resposta:** `answers` é uma lista com **os índices das opções escolhidas** por pergunta (`[[1], [0, 2]]`; pergunta simples exatamente um, múltipla um ou mais, sem repetir); a ponte tira pergunta e rótulo do pedido original (o hook compara os dois exatos, sem cortar). Múltipla com rótulo que tem `, ` dentro é recusada (o hook separa por `, `). Escrita com `wx`: o primeiro a responder vale.
- **Push (Web Push, `node:crypto` + `https`):** VAPID ES256 (RFC 8292, JWT com `aud` = origem do servidor de push, validade de 12 h, `sub` genérico `mailto:notch@example.com`; nunca e-mail nem nome de ninguém) e payload `aes128gcm` (RFC 8291; conferido com o vetor do próprio RFC). Cabeçalhos: `Authorization: vapid t=<jwt>, k=<chave>`, `Content-Encoding: aes128gcm`, `TTL: 180`, `Urgency: high`. **Quando:** pedido de permissão ou pergunta (não a fila) pendente há **20 s** com o notch aberto e fora do Modo Jogo, **um push por pedido**, a todas as inscrições; tenta de novo (5 s e 20 s) em erro de rede, 429 e 5xx; **404/410 apaga a inscrição**. **Payload: só `{ t: 'claude', n, p }`** (`n` = quantos pedidos esperam, `p` = projeto até 40 caracteres): nunca ferramenta, alvo, título nem conversa. O service worker mostra "Claude precisa de você" e o toque abre `./#pedido`, que lista os pedidos com Permitir/Negar. Aparelho desconectado leva a inscrição junto. Em Linux/ThinkPad sem Tailscale o recurso nem sobe.
- **Token:** 256 bits; a ponte guarda só o SHA-256 (`aparelhos.json`), comparação em tempo constante. Até 5 aparelhos; `forget` revoga na hora.
- **CORS (parte 3, `notch2/phone/cors.js`):** a PWA fica instalada no note onde foi aberta (o do Avell) e fala com os outros por `fetch` cross-origin + Bearer. **Sufixo da tailnet** = `dnsName` sem o 1º rótulo (`avell.tail1234.ts.net` → `tail1234.ts.net`; só vale `<tailnet>.ts.net`, nunca `ts.net` sozinho; sem `dnsName` não há CORS). **Origem permitida:** `https://<máquina>.<sufixo>` (443) ou `https://<máquina>.<sufixo>:8443` (um rótulo antes do sufixo, minúsculas, sem caminho nem usuário), mais a local de teste `http://127.0.0.1:<porta da ponte>`. Recusadas com **403** `origem`: `http://`, `null`, outra tailnet, `<sufixo>.mal.com`, outra porta (444, 443 explícita), caixa alta. Origem permitida: `Access-Control-Allow-Origin: <a mesma origem>` e `Vary: Origin` em **toda** resposta da `/api`, erros inclusos (o painel precisa ler o 401 e o 403 `dono`); **nunca `*`**, nunca `Allow-Credentials` (sem cookie). Sem `Origin` (mesma origem, curl) não há cabeçalho de CORS. O token de um note não vale em outro (cada ponte tem os seus aparelhos).
- **Cabeçalhos em toda resposta:** `Content-Security-Policy: default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` e, **só com o nome da máquina conhecido**, `; connect-src 'self' https://*.<sufixo> https://*.<sufixo>:8443` (é o que deixa a página chamar os outros notes; sem isso, só a própria origem), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin` (vale para `no-cors`; `fetch` com CORS não é barrado por ele [S]); `/api` com `Cache-Control: no-store`.
- **Vigia:** a ponte sai se o pai (`--parent <pid>`) morre, se o `notch2.vivo` fica mais velho que 30 s (sem o arquivo, 30 s a partir da partida) ou se existe `celular\parar.pedido`. Ao sair apaga o `estado.json`.
- **Tailscale (CLI por `execFile`, sem shell):** `tailscale status --json` (`BackendState` `Running` → ok; `Self.DNSName`; login de `User[Self.UserID].LoginName`) e `tailscale serve status --json` (serve ok se aponta para `127.0.0.1:47630`). Formato do JSON é suposição: resposta fora do formato = `error`. Relê a cada 60 s.
- **Log (`celular\ponte.log`, ~100 KB):** só eventos e códigos de status. Nunca código de pareamento, token, hash, conteúdo nem id de pedido do Claude (só "respondido pelo celular (allow)"), endereço de push, chave VAPID nem o nome da tailnet (o primeiro `Host` recebido é registrado só pelo formato: `local`, `igual ao da máquina`, `ts.net diferente do da máquina` ou `fora da lista`).
- **PWA** (`ui\dist\phone`, build `vite.phone.config.ts`): vira o **painel de todos os notes** (parte 3). Pareia pelo fragmento `#parear=<código>` (tirado do endereço com `replaceState` no primeiro render) e guarda cada note no `localStorage` `notch.panel.v1`; **401** → o card diz "Conecte de novo pelo QR do notch".
  - **`notch.panel.v1`:** `{ v: 1, notes: [{ id, kind: 'tailnet', host, label, pcName, token, deviceId, deviceName, addedAt } | { id, kind: 'offline', label, addedAt }] }`; `id` = `^[a-z0-9]{6,16}$`; até **8** notes, um por `host` (`<máquina>.<tailnet>.ts.net[:8443]` ou `127.0.0.1:<porta>` nos testes locais); item fora do formato é descartado, JSON quebrado = lista vazia. O token de cada note é só dele. Migração: `notch.phone.token`/`notch.phone.pc` (parte 1) viram o note do endereço aberto e somem.
  - **Chamadas:** todas por `phone-api.ts`; `noteUrl(host, '/api/...')` só monta endereço de note e caminho `^/api/…`; `fetch` com `credentials: 'omit'`, `redirect: 'error'`, `referrerPolicy: 'no-referrer'` e 4 s; o token de um note só vai no cabeçalho de chamadas ao endereço dele. O painel consulta todos os notes em paralelo a cada **5 s** (lista) com a tela visível; o detalhe, a cada 3 s.
  - **Adicionar note:** pelo QR do notch de cada PC (câmera com `BarcodeDetector`, quando existe [S], ou colando o link). `parsePairLink` só aceita `https://<máquina>.<mesma tailnet>[:8443]/#parear=<código>` (erros `formato`, `rede` = outra tailnet, `repetido` = já está no painel: "Conectar de novo"). Sem descoberta automática: o QR é o consentimento. **Note sem Tailscale** (PC da empresa): cartão `offline`, sem conexão, sem token, sem chamada.
  - **Estados do card:** `ok`, `network` ("Fora de alcance (desligado ou sem Tailscale)"), `revoked`, `owner` ("Conta do Tailscale diferente"), `offline` ("Sem Tailscale (PC da empresa)"), `error` (a ponte respondeu com erro). **Remover do painel:** `DELETE /api/device` no note; sem resposta, o note sai só do celular e o painel avisa "Desconecte também em Ajustes › Celular do PC".
  - **Endereço:** `#nota=<id>`, `#nota=<id>&pedido`, `#nota=<id>&pedido=<pid>`; `#pedido[=<pid>]` sozinho = o note do painel (o do endereço aberto).
  - **Push por note:** o note do painel usa o service worker da raiz; os outros usam o mesmo `sw.js` registrado com o escopo `./n/<id>/` (nenhuma página mora ali; o escopo separa as inscrições e o `sw.js` tira o id dele) e `subscribe` com a chave VAPID do note. Payload igual (`{ t, n, p }`), `tag` `claude-<id>`, o toque abre `/#nota=<id>&pedido`. Mesma regra de segurança do push da parte 2.
- **Teste real com dois notes:** `notch2/phone/testes/ponte-extra.js` sobe uma 2ª ponte em `127.0.0.1:47631` (pasta temporária, batimento, QR num `.html` temporário); o `serve` do 2º note usa a porta 8443 (`tailscale serve --bg --https=8443 http://127.0.0.1:47631`; desfazer: `--https=8443 off`).
