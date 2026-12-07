# Notch 2.0: contratos

O que a interface, o host e o hook do Claude Code combinam entre si. Serve para quem for escrever outro host (ex.: Linux com Tauri) ou outro produtor dos arquivos (ex.: outra ferramenta de IA).
Os tipos de verdade estão em `ui/src/contracts/`: `messages.ts` (ponte) e `files.ts` (arquivos). Este documento explica o que os tipos não dizem: quem manda, quando, e o que existe só no Windows.

Sumário: 1. Transporte · 2. Mensagens · 3. Arquivos · 4. Pasta de dados · 5. Configuração pt ↔ en · 6. Capacidades · 7. Módulos · 8. Como seria no Linux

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
- A primeira mensagem da interface é `ready`. Só depois dela o host manda o estado inicial (`notchConfig`, `capabilities` e o que cada módulo ligado leu).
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
| `bounds` | U->H | sempre que o tamanho do que está visível muda. O host recorta a janela a esse retângulo (veja a tabela do Linux: região clicável) |
| `panel` | U->H | o painel abriu ou fechou (o host libera ou prende o mouse e a barra) |
| `pointer` | H->U | o mouse entrou ou saiu da janela (o host mede o mouse; a interface não recebe eventos fora da região) |
| `dragStart` / `dragEnd` / `resetPlace` / `barPlace` / `screenMove` | U->H | arrastar o notch, voltar ao centro, encaixar na barra e mudar de tela |
| `placement` | H->U | posição atual: deslocamento, flutuante, subindo, arrastando, encaixado na barra |
| `screens` | H->U | telas disponíveis e a tela do notch |
| `quit` | U->H | Ajustes › Sobre › Sair |

### 2.2 Ajustes e capacidades

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `notchConfig` | U->H pede, H->U entrega | pedido depois do `ready`; entrega também depois de salvar. Conteúdo = ajustes em inglês (seção 5) |
| `notchConfigSave` | U->H | a cada mudança nos Ajustes (manda o conjunto inteiro). O host valida, grava, reaplica (inclusive módulos) e responde com `notchConfig` |
| `gameConfig` / `gameConfigSave` | U->H / H->U | ajustes do Modo Jogo (apps a fechar, etc.) |
| `capabilities` | H->U | depois do `ready`. Veja a seção 6 |
| `about` / `maintenance` | H->U / U->H | tela Sobre: versão, caminhos e ações (reiniciar, abrir pasta, atualizar) |

### 2.3 Claude Code (módulos `claude`, `desktop`, `agents`, `usage`, `queue`)

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `claude` | H->U | quando a pasta de sessões muda: sessões, pedidos pendentes e aviso de limite (a partir dos arquivos da seção 3) |
| `permission` | U->H | clique em Permitir, Negar, Terminal ou (perguntas) Responder com as escolhas. O host grava `respostas/<id>.json` |
| `focus` | U->H | trazer à frente a janela do projeto da sessão |
| `sound` | U->H | tocar um dos sons (`done`, `attention`, `focus`) |
| `agents` | H->U | subagentes por sessão (arquivos de `agentes/`) |
| `usage` | H->U | uso das contas de IA (arquivos de `uso/`) |
| `usageStatus` / `usageInstall` | U->H pede ou age; `usageStatus` H->U responde | estado da status line do Claude e instalar/remover |
| `claudeHealth` / `claudeFix` / `claudeFixResult` / `vscodeTerminal` | U->H pede ou age; H->U responde | confere e conserta a integração (hooks, status line, opção do VS Code) |
| `queue` | U->H pede; H->U entrega | fila de prompts anotados |
| `queueAdd` / `queuePaste` / `queueTarget` / `queueRemove` / `queueUp` / `queueUse` | U->H | editar a fila; `queueUse` copia e foca a sessão |
| `queueSent` | H->U | um item foi entregue a uma sessão pelo hook (Sim na pergunta do fim da vez) |

### 2.4 Mídia, som e rede

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `media` | H->U sessões de mídia; U->H comando (`play`, `pause`, `next`...) | a cada mudança de faixa ou estado |
| `mediaFocus` | U->H | trazer o player à frente |
| `image` | H->U | capa e ícones, em base64, chaveados (`key`) |
| `audio` / `audioWatch` / `audioDefault` / `audioApp` / `volume` / `mute` / `micMute` | H->U estado; U->H comandos | tela de som aberta (vigia) |
| `soundTest` / `micTest` / `micRecord` | U->H pede; H->U `micTest` mostra o nível | testes de alto-falante e microfone |
| `network` / `netWatch` / `wifiConnect` / `wifiScan` / `wifiForget` / `wifiJoin` / `wifiJoinResult` | U->H comandos; H->U estado e resultado | tela de rede aberta (vigia); `wifiJoin` entra em rede nova com senha |

### 2.5 Máquina (aba Note, painel de aparelho)

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `controls` / `deviceWatch` | H->U / U->H | brilho, volume, rádios (Wi-Fi, Bluetooth), modo de energia, layout de teclado, GPU |
| `brightness` / `radio` / `gameMode` / `avell` / `powerMode` / `kbLayout` / `launch` / `keyboard` / `taskbarKey` | U->H | comandos dos botões do painel |
| `system` / `miniSystem` | H->U | CPU, RAM, GPU, bateria (painel aberto) e o resumo do notch fechado |
| `game` / `fps` / `gameSummary` | H->U | Modo Jogo ligou ou desligou; FPS do jogo da frente; resumo ao sair do jogo |
| `bluetooth` / `btWatch` / `btLink` | H->U / U->H | aparelhos pareados, conectar e desconectar |
| `battery` | U->H pede; H->U entrega | bateria dos acessórios (mouse, fone, controle) |
| `bgWatch` / `bgStartup` / `bgKill` / `bgRunning` | U->H / H->U | itens de inicialização e apps em segundo plano |
| `dockerCheck` / `dockerInstalled` / `dockerWatch` / `docker` / `dockerAction` / `dockerLogs` / `dockerOpen` / `dockerProject` | U->H comandos; H->U estado | tela Docker aberta (vigia); `dockerInstalled` diz se o `docker` existe |

### 2.6 Agenda, apps, barra e dock

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `agenda` / `agendaAdd` / `agendaEdit` / `agendaRemove` / `agendaRefresh` | U->H pede ou edita; H->U `agenda` entrega | calendários iCal e próximos eventos; atualiza a cada poucos minutos |
| `meetingOpen` | U->H | abrir o link da reunião |
| `appsWatch` / `appList` / `windows` / `appLaunch` / `windowFocus` / `appPin` / `appIcons` | U->H / H->U | aba Apps: lista do Iniciar, fixados, janelas abertas e ícones |
| `dockWatch` / `dock` / `dockStatus` / `dockClick` / `dockLaunch` / `dockWindow` / `dockPin` | U->H / H->U | dock quando o notch vira barra |

## 3. Arquivos

Todos dentro da pasta de dados (seção 4). Formato exato em `ui/src/contracts/files.ts`. Os nomes dos campos são em português porque é o formato gravado em disco; a interface traduz.

| Arquivo | Formato | Quem escreve | Quem lê | Some quando |
| :--- | :--- | :--- | :--- | :--- |
| `claude/<sessao>.json` | `RawSession` | hook (`hook.js`) | host | `SessionEnd` |
| `claude/pedidos/<id>.json` | `RawRequest` | hook (PermissionRequest ou fim da vez com fila) | host (mostra na interface) | o hook apaga ao receber a resposta, ao desistir ou depois de 15 min |
| `claude/respostas/<id>.json` | `RawAnswer` | host (clique do usuário) | hook | o hook apaga depois de ler |
| `claude/<sessao>.passo` | vazio | hook | hook | com a sessão; indica que a sessão andou (resposta dada no terminal) |
| `claude/<sessao>.proximo` | `RawQueueNext` | host (fila) | hook (Stop) | o hook renomeia para `.perguntando`, depois `.enviado` |
| `claude/<sessao>.perguntando` | `RawQueueNext` | hook | host (pode retirar o item) | resposta, desistência ou retirada |
| `claude/<sessao>.enviado` | `RawQueueNext` | hook | host (consome e remove o item da fila) | o host remove ao consumir |
| `claude/<sessao>.cadeia` | vazio | hook | hook | com a sessão; evita reenviar na continuação (`stop_hook_active`) |
| `claude-limite.json` | `RawLimit` | hook (StopFailure com limite) | host | o hook apaga quando a API volta (PostToolUse ou Stop) |
| `uso/<fonte>.json` | `RawUsageFile` | status line (`statusline.js`) e outras fontes | host | nunca (é regravado) |
| `agentes/<sessao>/<agente>.json` | `RawAgent` | hook | host | `SessionEnd` ou 6 h parado |
| `agentes/<sessao>/sessao.json` | `RawSessionInfo` | status line | host | `SessionEnd` |
| `fila.json` | `RawQueueEntry[]` | host | host | nunca |
| `apps.json` | `RawPinnedApp[]` | host | host | nunca |
| `config.json` | seção `notch` (seção 5) e outras | host | host | nunca |
| `barra.json` | `RawTaskbarBackup` | host (Windows) | host | quando a barra do Windows volta a aparecer |
| `instalacao.json` | `RawInstallInfo` | instalador | host (tela Sobre) | nunca |
| `notch2.vivo` | texto: data ISO | host (a cada 5 s) | hook | o host remove ao parar o módulo Claude ou ao fechar. O hook só espera clique se estiver com menos de 15 s |
| `modo-jogo.ativo` | vazio | host | hook, host | quando o Modo Jogo desliga |
| `reabrir.pedido`, `fechado.pedido`, `vigia.desligado` | vazio | instalador, atalhos, vigia | host e vigia | consumidos por quem lê |
| `hook.log`, `notch2.log`, `statusline.log` | texto | hook, host, status line | pessoas | recomeçam quando passam de ~100 KB (hook) |

Regras para quem produz esses arquivos (o hook roda em toda sessão do Claude Code):
- Nunca escrever no stdout, a não ser a decisão que o Claude Code espera (PermissionRequest e Stop).
- Gravar JSON inteiro de uma vez (arquivo temporário + renomear, ou escrita única) e tolerar leitura de arquivo incompleto do outro lado.
- Erro nunca derruba a sessão: qualquer falha é engolida.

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
| `exibicao` | `display` | `fixo` ↔ `fixed`, `dinamico` ↔ `dynamic` |
| `fechado.<item>` | `closed.<item>` | `mascote` ↔ `mascot`, `hora` ↔ `time`, `segundos` ↔ `seconds`, `musica` ↔ `media`, `limite` ↔ `limit`, `sistema` ↔ `system`, `fila` ↔ `queue`, `fps`, `uso` ↔ `usage`, `agentes` ↔ `agents` |
| `som` | `sound` | booleano |
| `foco` | `focusMinutes` | 25 ou 50 |
| `esconderBarra` | `hideTaskbar` | booleano |
| `desktopClique` | `desktopClick` | booleano |
| `reunioes` | `meetingAlerts` | booleano |
| `filaAuto` | `autoQueue` | booleano |
| `avisosUso` `{ ligado, niveis }` | `usageAlerts` `{ on, levels }` | níveis entre 50, 75, 90, 95 |
| `neko` `{ brilho, humores.<humor>: { ligado, cor, brilho } }` | `neko` `{ glow, moods.<humor>: { on, color, glow } }` | humores: `idle`, `working`, `waiting`, `done`, `sleepy`, `tired`, `limit` |
| `abrirPainel` | `openPanel` | `passar` ↔ `hover`, `clicar` ↔ `click` |
| `dock` `{ apps, abertos, reservar, status, data, onde }` | `dock` `{ apps, openApps, reserve, status, date, where }` | `onde`: `barra` ↔ `bar`, `sempre` ↔ `always` |
| `modulos` | `modules` | 10 chaves (seção 7) |
| `posicao`, `telas`, `tela` | (mensagem `placement`) | só o host grava; posição em fração da tela (0 a 1) |

## 6. Capacidades

Mensagem `capabilities` (H->U), mandada depois do `ready`:

```json
{ "type": "capabilities", "platform": "windows", "shell": "wpf-webview2", "hostVersion": "...", "caps": { "docker": true, "avell": false } }
```

- `platform`: `windows` | `linux` | `macos`. `shell`: `wpf-webview2` | `tauri`.
- **Chave ausente em `caps` vale "sim"**: um host antigo, ou um detector que falhou, deixa tudo disponível. Só `false` esconde.
- Cada detector é barato e roda uma vez, sem travar a interface: sem WMI, sem `Get-NetAdapter` e sem processo externo no caminho da inicialização.
- O host usa a mesma tabela (`capabilities.ps1`, `Test-Capability`); os testes passam detectores falsos.

| Chave | O que significa | Efeito na interface |
| :--- | :--- | :--- |
| `avell` | painel do fabricante (Avell Custom Control) | some o seletor de modo Avell; sobra o modo de energia do sistema |
| `gpu` | `nvidia-smi` disponível | somem as linhas da GPU |
| `docker` | o `docker` existe | some a entrada do Docker e o módulo fica "Indisponível" |
| `bluetooth` | há rádio Bluetooth | some o bloco do Bluetooth no painel do aparelho |
| `fps` | pode ler FPS (permissão de eventos do sistema) | o item de FPS do notch fechado fica indisponível |
| `claudeDesktop` | o app Claude Desktop está instalado | o módulo Claude Desktop fica indisponível |
| `taskbar` | dá para esconder e reservar a barra do sistema | somem os botões da barra na aba Apps e a seção da barra em Ajustes › Barra |
| `dock` | dock própria (janelas e apps abertos) | some a seção do dock |
| `appBar` | reservar espaço de tela (zona exclusiva) | some "reservar espaço" |
| `startup` | listar itens de inicialização | some a lista |
| `background` | listar e encerrar apps em segundo plano | some o botão Segundo plano |
| `gameMode` | scripts do Modo Jogo | some o item do menu rápido |
| `wifiJoin` | entrar em rede nova com senha | some o formulário de rede nova |
| `perMonitorDpi` | escala por monitor | informativo (o host ajusta o zoom) |

Sem `taskbar` e sem `dock`, Ajustes › Barra mostra "Barra indisponível" no lugar das seções.

## 7. Módulos

Ajustes › Módulos liga e desliga partes inteiras. Uma parte está **ligada** quando o módulo está ligado nos Ajustes **e** a capacidade de que depende (se houver) existe nesta máquina. Tudo ligado = o comportamento de antes dos módulos.

| Módulo (config / interface) | O que desligar faz no host | Capacidade |
| :--- | :--- | :--- |
| `claude` / `claude` | para o timer e os vigias das sessões e do limite, para o batimento `notch2.vivo` (o hook volta a perguntar no terminal), esvazia o estado | - |
| `desktop` / `claudeDesktop` | para de olhar a janela do app Claude Desktop | `claudeDesktop` |
| `midia` / `media` | para o timer de mídia, esvazia as sessões de mídia | - |
| `agenda` / `agenda` | para o timer e o download dos calendários | - |
| `apps` / `apps` | para o vigia de apps e janelas; some a aba Apps | - |
| `acessorios` / `accessories` | para a leitura de bateria e o vigia de Bluetooth | - |
| `docker` / `docker` | para o vigia do Docker; some a tela | `docker` |
| `agentes` / `agents` | para o vigia dos subagentes | - |
| `uso` / `usage` | para o vigia do uso da IA | - |
| `fila` / `queue` | para de oferecer a fila no fim da vez | - |

O host ignora mensagens da interface que pertencem a um módulo desligado (`Test-ModuleBlocked`); a interface também esconde as telas, então nada fica pendurado.

## 8. Como seria no Linux

Só planejamento: nada disto está implementado. A ideia é um host em Tauri (Rust) que fala o mesmo contrato de mensagens e arquivos; a interface não muda.

| Parte | No Windows hoje | No Linux |
| :--- | :--- | :--- |
| Janela e área clicável | WPF + WebView2; `SetWindowRgn` recorta a janela ao retângulo do `bounds` | janela com layer-shell (wlr-layer-shell); a **região de entrada** (input region) é o retângulo do `bounds`; fora dele o clique passa para a janela de baixo |
| Reservar espaço (barra) | AppBar (`SHAppBarMessage`) | **zona exclusiva** do layer-shell |
| Esconder a barra do sistema | AppBar da barra do Windows | não existe como função do notch; capacidade `taskbar` = falso |
| Mídia | SMTC (GlobalSystemMediaTransportControls) | MPRIS (D-Bus `org.mpris.MediaPlayer2.*`) |
| Som (volume, dispositivos, por app) | Core Audio | PipeWire, via `wpctl` ou a API do PipeWire |
| Rede e Wi-Fi | wlanapi e `NetworkInterface` | NetworkManager por D-Bus |
| Bluetooth | rádio e pareados do Windows | BlueZ por D-Bus |
| Janelas e dock | `EnumWindows`, foco por API do Windows | IPC do compositor (Hyprland `hyprctl`, Sway `swaymsg`); sem compositor suportado, capacidade `dock` = falso |
| Apps do Iniciar | pastas do Menu Iniciar | arquivos `.desktop` |
| Modo Jogo, FPS | scripts e eventos ETW | `gamemode` e, se der, MangoHud; senão `gameMode` e `fps` = falso |
| Brilho | WMI/DDC | `brightnessctl` ou o D-Bus do logind |
| Docker | `docker.exe` | `docker` (mesma CLI) |
| Pasta de dados | `%LOCALAPPDATA%\gustavo-notch` | `$XDG_STATE_HOME/gustavo-notch` (`dataDir()`) |
| Início com o sistema | atalho em `shell:startup` | arquivo `.desktop` em `~/.config/autostart` ou unidade do systemd de usuário |
| Anti-cheat de terceiros (detecção) | processos de anti-cheat de jogos competitivos do Windows | não existem: o notch não precisa tratar |
| Claude Code | hooks e status line via Node | idêntico (o hook e a status line já funcionam em qualquer sistema pelo `dataDir()`) |

O host novo só precisa: (1) implementar o transporte `tauri` (seção 1), (2) mandar `capabilities` com `platform: "linux"` e `false` para o que não existir, (3) ler e escrever os arquivos da seção 3 na pasta de `dataDir()`.
