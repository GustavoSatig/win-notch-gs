# Celular › Fechar apps do PC (listar tudo que está aberto e fechar de verdade)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (16/12/2026, só leitura). **[V]** = conferido no código, **[S]** = suposição a confirmar. Caminhos relativos à raiz do repo.
> Pedido do Gustavo (16/12, pelo celular): ver no app do celular tudo que está aberto no PC (janelas, bandeja e segundo plano, apps da Store inclusive), sem duplicata e sem lixo, e fechar um app de verdade, com confirmação. Exemplo dele: o WhatsApp tem que sumir também da bandeja.
> **Status:** aprovado pelo Gustavo em 16/12 ("dale ai") com as recomendações da §4. Slots de prévia: **114** (parte 3), **115** (parte 4), **116** (parte 5); o maior em uso antes era o 113.

| Código | Nome para o Gustavo | Tamanho | Mexe no host? |
| :--- | :--- | :--- | :--- |
| FA1 | Celular › Fechar apps do PC (parte 1 de 5): a lista certa do que está aberto | G | sim |
| FA2 | Celular › Fechar apps do PC (parte 2 de 5): fechar de verdade, até da bandeja | M | sim |
| FA3 | Celular › Fechar apps do PC (parte 3 de 5): tela "Abertos" nova no celular | M | não |
| FA4 | Celular › Fechar apps do PC (parte 4 de 5): aviso no notch do PC | P | não (o host manda a mensagem na FA2) |
| FA5 | Celular › Fechar apps do PC (parte 5 de 5): ícones dos apps no celular | M | sim |

**Ordem:** FA1 → (FA2 ∥ FA3 ∥ FA4) → FA5. FA2 e FA5 mexem no host e rodam uma de cada vez. A FA3 começa depois que a FA1 estiver na main, porque a cena dela usa a ponte de verdade. A FA4 pode rodar a qualquer hora. Juntar na ordem FA1, FA2, FA4, FA3, FA5.

**Fica de fora:** as telas do PC "2º plano" (`BackgroundView`) e o "Fechar" da Bandeja continuam como estão; o agrupamento novo pode ir para lá depois. Também ficam de fora: serviços (sessão 0), apps rodando como administrador (dão "negado", o notch nunca pede admin), fechar vários apps de uma vez, CPU por app, o espelho do notch e o Linux. O host do Linux não tem a API local: lá a aba Apps do celular já mostra "API desligada" e continua assim, sem capacidade nova.

---

## 1. Como é hoje [V]
O celular **já tem** a lista de abertos com Fechar e Forçar (parte 5 do Celular). É por rota HTTP, não pelo espelho: `GET /api/running` → ação `running.list` da API local → `Get-RemoteRunning`. O problema está no que entra na lista e em como ela fecha.

1. **Só entra app com janela no Alt+Tab.** `notch2/host/remote.ps1:41` (`REMOTE_WINDOWS` = `[Notch2.Apps.Windows]::List`) e `:207-214`. O filtro está em `notch2/host/apps.cs:46-72`: janela visível, sem dona, não ferramenta, não NOACTIVATE, não escondida (cloaked) e com título. Ficam de fora: apps só na bandeja (WhatsApp depois do X, Discord, Steam minimizada), apps de segundo plano e janelas em outra área de trabalho virtual (cloaked).
2. **O bug do WhatsApp.** O "Fechar" (`remote.ps1:217-231`) manda `WM_CLOSE`, o WhatsApp esconde a janela e vai para a bandeja. A lista seguinte não tem mais a janela, então **o cartão some do celular**, o "Forçar" (que só vale de 5 a 120 s depois, `:234-254`) nunca aparece e o app continua rodando.
3. **Junta por caminho do .exe** (`remote.ps1:117-150`): a janela da Steam vem do `steamwebhelper.exe` e aparece como "Steam Client WebHelper", separada do `steam.exe`; o Forçar mata só o auxiliar, que a Steam reabre. O mesmo vale para qualquer app cujo processo filho tem outro .exe.
4. **Nome errado nos apps da Store.** `Get-ExeName` (`notch2/host/apps.ps1:106-115`) usa a descrição do .exe, e no WhatsApp isso dá "WhatsApp.Root" (o comentário em `tray.ps1:162` confirma).
5. **Forçar mata só o mesmo .exe.** `Get-TrayFreshPids` (`tray.ps1:450-461`) não pega os filhos (WebView2 do WhatsApp, auxiliares) nem outros .exe do mesmo pacote.
6. **Apps da Store ficam sem janela.** A janela deles é do `ApplicationFrameHost` (pasta do Windows, escondido por `Test-TrayCloseProtected`, `tray.ps1:110-111`). O processo do app (ex.: `CalculatorApp.exe` em `WindowsApps`) nunca recebe a janela.
7. **Três listas de proteção que não batem:** `$PROTECTED` (`game.ps1:10-15`, Modo Jogo), `$BG_PROTECTED` (`background.ps1:12-21`, 2º plano) e `$TRAY_CLOSE_PROTECTED` (`tray.ps1:32`, bandeja e celular). **Hoje o celular consegue fechar o VS Code e o Windows Terminal**: o Terminal mora em `WindowsApps`, fora da pasta do Windows, e nenhum dos dois está na lista da bandeja. O Docker é protegido no 2º plano e não na bandeja (de propósito, `tray.ps1:104`).
8. **A tela "2º plano" do PC** (`background.cs:375-431`) junta todo processo por .exe: o WebView2 de todos os apps vira um item só, crash handlers e atualizadores viram "apps", e o prefixo `\windowsapps\microsoft.windows` em `background.cs:291-295` esconde também o Bloco de Notas, a Calculadora e o Terminal. Ela e a leitura completa da bandeja (`tray.cs:159-171`) abrem handle em **todo** processo da sessão sem olhar o anti-cheat. Isso é coisa do PC e não muda aqui, mas **não pode ser reaproveitado para o celular**.
9. **Modo Jogo** (`scripts/modo-jogo.ps1:22-35`): `CloseMainWindow` e `Stop-Process` pelo nome do processo. A lista vem de `game.ps1:28-63`, que usa o título da janela como nome dos apps da Store. Isso fica só no PC.
10. **O que já está certo e continua:** id opaco de 12 hex com mapa só na memória (60 s); `Test-RemoteBlocked` (Modo Jogo, tela cheia ou anti-cheat pelo Toolhelp, sem abrir processo); `running.*` com `game:false` na ponte e no host; `running.kill` com `confirm: true` na ponte; log sem id nem nome.

## 2. Desenho

### 2.1 Leitura sem handle e trava do anti-cheat (C#, FA1)
Arquivo novo `notch2/host/running-apps.cs`, namespace `Notch2.RunningApps`, C# 5, entra no `cs-bundle.ps1`.

- `Snapshot.Read(string[] blockNames, string[] skipPatterns, out bool blocked)`:
  1. **Uma** chamada `NtQuerySystemInformation(5)`, sem abrir processo. Campos x64: `CreateTime` 32, `WorkingSetPrivateSize` 8, `ImageName` (comprimento em 56, ponteiro em 64), `UniqueProcessId` 80, `InheritedFromUniqueProcessId` (pai) 88, `SessionId` 100. Os de 8, 32, 80 e 100 já são usados em `background.cs`; **pai e nome [S]**, conferir no teste real contra o Toolhelp.
  2. Algum nome na trava → `blocked = true`, devolve vazio **sem nenhum `OpenProcess`**. Trava: `$ANTICHEATS` (`faceitclient`, `faceitservice`, `GCAC`), `cs2` e `emac*` [S: nome do processo do EMAC desconhecido; um padrão a mais só trava mais].
  3. Só para os processos da sessão do usuário cujo nome **não** casa com `skipPatterns` (`faceit*`, `gcac*`, `emac*`, `vgc*`, `vgtray`, `easyanticheat*`, `beservice*`, `cs2`): `OpenProcess(0x1000)` + `QueryFullProcessImageName`, guardado por `pid:created`, como em `background.cs`. Nesses nomes nunca se abre handle.
  4. Janelas: `EnumWindows` com o filtro do Alt+Tab usando **só `GetWindowTextLength`, nunca `GetWindowText`**. Janela do `ApplicationFrameHost` conta para o pid da filha `Windows.UI.Core.CoreWindow` (`FindWindowEx`/`EnumChildWindows` + `GetClassName`).
  5. Devolve linhas `{ Pid, ParentPid, Created, Name, Path, PrivateBytes, Windows }`.
- `Snapshot.TrayExes()`: conjunto dos `ExecutablePath` de `HKCU\Control Panel\NotifyIconSettings`, resolvidos com `Notch2.Tray.Registry.ResolveExe` e **sem ler as fotos**; cache de 30 s.
- `Snapshot.TerminateChecked(int pid, long created)` (FA2): `OpenProcess(PROCESS_TERMINATE | 0x1000)`, confere `GetProcessTimes` = `created` (pid reaproveitado = não mata) e `TerminateProcess`. Devolve 0 ok, 5 negado, 1 sumiu ou outro.

### 2.2 Agrupar por app (PowerShell puro e testável; arquivo novo `notch2/host/remote-apps.ps1`, com BOM)
`ConvertTo-RemoteAppGroups $rows $trayExes $trayLivePids $startApps $selfPids $protection`:
1. **Sistema:** caminho na pasta do Windows ou pacote do sistema (`\windowsapps\microsoftwindows.`, `\windowsapps\microsoft.windows.` **com ponto**, `microsoft.widgetsplatformruntime`, `microsoft.startexperiencesapp`, `\common files\microsoft shared\`, Defender) nunca aparece e corta a cadeia de pais.
2. **Filho entra no grupo do pai** (pai na foto, `pai.Created < filho.Created`, pai não é sistema, transitivo), se:
   - os dois são do **mesmo pacote** (`WindowsApps\<Nome>_…__<editor>`); ou
   - o filho é um **auxiliar compartilhado** (`msedgewebview2`, `*crashpad*`, `CefSharp.BrowserSubprocess`); ou
   - o filho está **na mesma pasta de instalação** do pai. A pasta de instalação é o 1º nível depois de `Program Files*`, `%LOCALAPPDATA%`, `%LOCALAPPDATA%\Programs` ou `%APPDATA%`; com pasta de fabricante (`Microsoft`, `Google`, `NVIDIA Corporation`, `Razer`, `JetBrains`, `Intel`, `Common Files`) é o 2º nível. Fora dessas bases, é a pasta do .exe.
   - Caminho de jogo (`$REMOTE_GAME_PATHS`) **nunca** entra em grupo: vira grupo escondido.
3. **Auxiliar compartilhado nunca vira app sozinho.** Sem grupo visível para entrar, fica escondido. Exemplo: o WebView2 do próprio notch, filho do `powershell.exe`.
4. **Chave do grupo:** `pkg:<nome>_<editor>` (Store) ou `exe:<caminho do .exe raiz em minúsculas>`. Instâncias com a mesma chave se juntam. **Id** = `Get-RemoteId 'run' <chave>`: no caso do .exe é igual ao id de hoje.
5. **Nome:** Store: o do Menu Iniciar (`Find-TrayStartApp`); senão `Get-ExeName` (já tira " Internet Browser" e " Host"); senão o nome do arquivo. **Nunca dica da bandeja** (pode ter "3 mensagens"), título ou caminho.
6. **Onde está:** `janela` = algum processo do grupo tem janela; senão `bandeja` = com a espiã ligada, um ícone ao vivo com pid do grupo (`Get-TrayLive`, exato), sem espiã o .exe está em `TrayExes`; senão `fundo`.
7. **Escondidos:** grupo com membro protegido (ver 2.3), com pid do próprio notch (`Get-RemoteSelfPids`), de sistema ou de jogo. `protegidos` = quantos foram escondidos **pela lista** (sem contar sistema e auxiliares).
8. **Ordem e limite:** janela (A–Z), bandeja (A–Z), fundo (por RAM, da maior para a menor). Até **80** itens (`$REMOTE_RUNNING_MAX`, também na ponte e na interface); o que passa do limite sai do fim.
9. **O exemplo do WhatsApp:** `WhatsApp.Root.exe` (pacote `5319275A.WhatsAppDesktop`) com os WebView2 filhos vira **uma linha "WhatsApp"**, `bandeja`, N processos. A Steam com o `steamwebhelper` vira uma linha "Steam". O Discord com `Update.exe` e `Discord.exe` vira uma linha.

### 2.3 Lista de proteção (arquivo de config do host, FA1)
Arquivo novo `notch2/host/protected-apps.json`, versionado. Lido na carga; o nome do .exe é comparado sem extensão e sem diferenciar maiúsculas, com `-like`. **Arquivo ilegível = lista mínima embutida** (notch, explorer, anti-cheats, terminais) **e uma linha no log**, nunca "nada protegido". Formato:
```json
{ "versao": 1,
  "protegidos": [ { "padrao": "notch*", "motivo": "o próprio notch" }, … ],
  "pacotes":    [ { "padrao": "Microsoft.WindowsTerminal*", "motivo": "terminal" }, … ],
  "soFechar":   [ { "padrao": "Docker Desktop", "motivo": "matar deixa a VM do WSL pendurada; o jeito limpo é Sair" } ] }
```
O que entra e por quê (todas as decisões da §4 foram aceitas como recomendadas):

| Grupo | O que entra | Por quê |
| :--- | :--- | :--- |
| Notch | `notch*`, `powershell*`, `pwsh`, `conhost`, mais os pids próprios (host, WebView2, ponte) | não se derrubar |
| Windows | `explorer`, `ApplicationFrameHost` e a regra da pasta do Windows e dos pacotes do sistema | quebra a sessão |
| Anti-cheat e jogo | `faceit*`, `gcac*`, `emac*`, `vgc*`, `vgtray`, `easyanticheat*`, `beservice*`, `cs2` e os caminhos de jogo | regra do anti-cheat |
| Trabalho aberto | `Code`, `Code - Insiders`, `Antigravity`, `idea64`, `studio64`, `WindowsTerminal`, `OpenConsole`, `wt`, `mintty`, `bash`, `sh`, `cmd`, `claude*`, `node`, `java`, `javaw`, `python*`, `wsl*`, `vmmem*`, `vmwp`, `com.docker.*`, `docker`, `git`, `git-*`, `gh`, `ssh*`, `gpg-agent`, `adb`, `emulator*`, `qemu-system-*`; pacotes `Microsoft.WindowsTerminal*` e `Claude*` | o celular não vê "Salvar?" nem o terminal; fechar o Terminal ou o Claude mata as sessões do Claude Code |
| Conexões | `tailscale*`, `Forti*`, `openvpn*` | derrubam o acesso do celular ou a VPN da empresa (ThinkPad) |
| Hardware | `ControlCenter*` (e o pacote `ControlCenter3*`), `Razer*`, `nvidia*`, `NVDisplay*`, `nvcontainer`, `RtkAud*` | perfil de ventoinha, RGB e som; voltam no boot de qualquer jeito |

`soFechar` = só "Fechar", sem "Fechar de vez".

### 2.4 Fechar (FA2)
- **`running.close` (Fechar):**
  1. confere: id da última lista (≤ 60 s) → `Test-RemoteBlocked` → foto nova (com a trava) → reagrupa → acha a chave;
  2. sem processo → `ok` (já fechou); protegido de novo → `falhou`;
  3. `PostClose` (`tray.cs:303`, `WM_CLOSE` em todas as janelas de topo, também as escondidas) de **todos** os pids do grupo;
  4. grava `remoteClosing[id] = @{ key; at; name }` e manda `Send-ToUi phoneAppClose { name, step:'close' }`.
- **`running.kill` (Fechar de vez):**
  1. só com `remoteClosing[id]` entre 5 e 120 s e fora de `soFechar`; senão `falhou`;
  2. `Test-RemoteBlocked` → foto nova → membros do grupo, **pacote inteiro + filhos**;
  3. `TerminateChecked(pid, created)` em cada um; algum negado → `negado`;
  4. grava `remoteKilled[id] = @{ at; denied }` e manda `phoneAppClose { step:'kill' }`.
- **Estado de cada item na lista** (função pura):
  - morto há ≤ 15 s e o grupo voltou com processo criado depois → `voltou`;
  - morto e com processo antigo vivo → `negado` (se negado) ou `continua`;
  - pedido de fechar há menos de 5 s → `fechando`; há 5 s ou mais → `continua`.
- Grupo sumiu = registro apagado. O celular conclui "fechou" quando o id some da lista (2.6).
- **App da Store:** fecha o pacote pelos processos da pasta do pacote mais os filhos. `IPackageDebugSettings.TerminateAllProcesses` fica **fora** [S]: precisaria de sonda e a pasta do pacote já resolve. Tarefas de fundo em `backgroundTaskHost.exe` (System32) não são tocadas.
- **No PC:** um cartão de 3 s no mesmo lugar do cartão de atalho, "Celular pediu para fechar WhatsApp" ou "Celular fechou WhatsApp de vez" (FA4). O "Salvar?" do app aparece normal no PC.
- **Log** (sem nome, sem id): `API: running.close (celular) ok` (já existe) e `Celular: fechar app (N processos)` / `Celular: fechar de vez (N processos, negado)`.

### 2.5 Contratos
**Host → ponte, `running.list` `resultado`** (os campos de hoje continuam, para a PWA velha servida por outro PC):
```
{ apps: [{ id, nome, janelas (0..999), fechando, forcar,
           onde: 'janela'|'bandeja'|'fundo', processos (1..999), ramMb (0..999999 inteiro),
           estado: null|'fechando'|'continua'|'negado'|'voltou', soFechar: bool }],
  protegidos: 0..999 }
```
`fechando` = estado ≠ null; `forcar` = estado ∈ {continua, negado}, a partir de 5 s, e `soFechar` falso.

**Ponte → celular, `GET /api/running`:**
```
{ apps: [{ id, name, windows, closing, canForce,
           where: 'window'|'tray'|'background', processes, ramMb: number|null,
           state: null|'closing'|'stillOpen'|'denied'|'reopened', closeOnly }],
  hidden, problem }
```
Valor fora da regra: campo cai no padrão (`where` → `'background'`, `state` → null). `windows` passa a aceitar 0. `RUNNING_MAX` vai a 80 em `phone/actions.js` e `ui/src/phone/apps-logic.ts`.

**`running.close` / `running.kill`:** mesmo id, mesmos erros (`jogo`, `falhou`, `negado`). Só a semântica muda (grupo inteiro). **Nenhuma ação nova na FA1 a FA4.**

**Host → interface do PC (FA2 manda, FA4 mostra):** `{ type: 'phoneAppClose'; name: string (≤ 40); step: 'close'|'kill' }`. Em `MIRROR_KIND` (`ui/src/lib/remote.ts`) fica **`skip`**. `mirror.js` e `phone-mirror.ps1` só listam os tipos que vão ao celular: não mudam.

**FA5 (ícones):** ação nova `running.icon` em `$API_ACTIONS` (`quiet`, `game:false`, `pattern` de 12 hex). O host devolve `{ png: base64 }` (32 px, ≤ 24 KB) só para id da última lista: Store por `shell:AppsFolder\<AUMID>`, senão o .exe, com `[Notch2.Apps.Icons]::Pixels`. Rota da ponte `GET /api/running/icon?id=<12hex>` → `image/png`, 404 fora da lista, cache LRU de 100. Passa pela cadeia Host → Origin → dono → Bearer. Na PWA, `fetch` com `Authorization` e blob URL (o `<img src>` não manda o token).

**Docs:** `notch2/CONTRATOS.md` §2 (tabela H→U: `phoneAppClose`), §3.1 (`running.*`, `running.icon`), §9 (`GET /api/running`, rota do ícone).

### 2.6 Tela no celular (FA3)
Fica na aba **Apps** (barra de baixo) › "Abertos", trocando o `RunningTab` de `ui/src/phone/apps.tsx` por um componente novo, `ui/src/phone/running-list.tsx`.
- **Topo:** busca sem acento (reusa `searchKey`); "23 apps abertos"; aviso de problema com texto novo para `jogo`: "Modo Jogo, jogo em tela cheia ou anti-cheat aberto: o notch não mexe em apps agora."
- **Seções:** "Com janela (n)"; "Na bandeja (n)"; "Segundo plano (n)", **recolhida** com "Mostrar"; rodapé "N apps protegidos não aparecem (notch, Windows, terminais, editores, anti-cheat)."
- **Cartão por app:** nome; linha de baixo "2 janelas · 320 MB", "Na bandeja · 4 processos · 180 MB" ou o estado: "Fechando… pode estar perguntando no PC"; "Continua aberto (foi para a bandeja)"; "Sem permissão: roda como administrador"; "Abriu de novo sozinho". Tocar no cartão **não** fecha nada: ação destrutiva só no botão.
- **Botões:**
  - **Fechar**: confirmação 1, `ConfirmStep`, `armMs` 350. Título "Fechar WhatsApp?", texto "Pede para o app fechar, como o X da janela. Se tiver algo sem salvar, o app pergunta no PC."
  - Depois de 5 s, se continuar: **Fechar de vez** (vermelho): confirmação 2, `ConfirmStep`, `ARM_MS`. Título "Fechar WhatsApp de vez?", texto "Encerra todos os processos do app (4), inclusive o da bandeja. **O que não foi salvo se perde.**" Botão "Fechar de vez".
  - `closeOnly`: sem "Fechar de vez" e o texto "Este app só fecha pelo menu dele (Sair)."
- **Depois de pedir:** a tela guarda `{ id, name, step }`. Na lista seguinte, sem o id: "WhatsApp fechou." ou "WhatsApp fechado de vez.". Com `reopened`: aviso. Esquece depois de 2 min. A consulta continua a cada 4 s, só com a aba à vista.

## 3. Partes

### FA1 — a lista certa do que está aberto — G (host + ponte)
- **Novos:**
  - `notch2/host/running-apps.cs`: `Snapshot.Read`, `TrayExes`;
  - `notch2/host/remote-apps.ps1` (BOM): `ConvertTo-RemoteAppGroups`, `Read-ProtectedApps`, `Get-RemoteRunning` nova;
  - `notch2/host/protected-apps.json`;
  - `notch2/host/testes/celular-abertos.test.ps1`;
  - `notch2/host/testes/celular-abertos-real.test.ps1`: só leitura, pula com anti-cheat ou `cs2`, imprime só contagens e mostra nomes só com `-Mostrar`.
- **Alterados:**
  - `notch2/host/remote.ps1`: `running.list` usa a nova; `REMOTE_SNAPSHOT` trocável nos testes; `$REMOTE_RUNNING_MAX` 80;
  - `notch2/host/cs-bundle.ps1`: entra `running-apps.cs`, e o módulo usa `if ($script:csBundled -notcontains 'running-apps.cs')`;
  - `notch2/host/notch2.ps1`: carrega `remote-apps.ps1` logo depois do `remote.ps1`;
  - `notch2/host/testes/remoto.test.ps1`: ajusta para o leitor novo;
  - `notch2/phone/actions.js` (`normalizeRunning`, `RUNNING_MAX`) e `notch2/phone/testes/acoes.test.js`;
  - `notch2/CONTRATOS.md` §3.1 e §9.
- **Testes:**
  - **Host com linhas falsas:** Steam + `steamwebhelper` = 1; WhatsApp + WebView2 (2 níveis) = 1 "WhatsApp" na bandeja; Discord `Update` + `app-1.x` = 1; jogo em `steamapps\common` escondido e fora da Steam; `faceit.exe` escondido sem leitura de caminho; trava (`faceitclient`, `GCAC`, `cs2`) = `jogo` **sem nenhuma chamada de caminho**; VS Code, Terminal (pacote) e `node` escondidos e contados em `protegidos`; WebView2 do notch escondido; pid reaproveitado (pai mais novo que o filho) não junta; pasta do Windows corta a cadeia; Bloco de Notas e Calculadora aparecem (prefixo com ponto); janela do `ApplicationFrameHost` atribuída ao app; ordem; limite de 80; arquivo de proteção ilegível = lista mínima e log; **nenhum nome de app nos logs** (sentinela "AppSecreto").
  - **Real (só leitura):** pai e nome do NtQuery batem com o Toolhelp em ≥ 99% dos pids; mediana de 10 leituras < 50 ms; compila **carregando antes os tipos do host** (bundle inteiro), por causa da lição do `ComImport`.
  - `api.test.ps1`, `cs-bundle.test.ps1`, `host-lint.ps1`, parser dos `.ps1`.
  - **Ponte:** `npm run test:phone` (campos novos, valor inválido cai no padrão, `windows` 0, 80 itens, `hidden` limitado).
- **Riscos:** deslocamentos do NtQuery [S]; tempo no despachante (a ponte já cacheia 2 s); pasta de instalação agrupando errado (a sonda real no Avell e no ThinkPad mostra); nome do processo do EMAC [S].

### FA2 — fechar de verdade, até da bandeja — M (host)
- **Alterados:** `running-apps.cs` (`TerminateChecked`); `remote-apps.ps1` (`Close-RemoteAppGroup`, `Stop-RemoteAppGroup`, estado de cada item, `phoneAppClose`); `remote.ps1` (`running.close` e `running.kill` apontam para as novas); `CONTRATOS.md` §2 e §3.1.
- **Novo:** `notch2/host/testes/celular-fechar.test.ps1`. Fechador, matador e foto falsos; nenhum processo real.
- **Testes:** Fechar manda `WM_CLOSE` a todos os pids do grupo (Steam + auxiliar); protegido conferido de novo = `falhou`; trava = `jogo` sem foto; já fechado = `ok`; matar antes de 5 s ou depois de 120 s = `falhou`; `soFechar` = `falhou`; matar passa pid e `created` de pacote + filhos; pid reaproveitado é pulado; negado → `negado` e estado `negado`; processo novo depois → `voltou`; grupo sumiu apaga o registro; `phoneAppClose` com o nome; o log sem o nome.
- **Riscos:** `WM_CLOSE` em janela escondida pode abrir "Sair?" no PC (igual ao `taskkill` sem `/F`); matar o WhatsApp no meio de uma gravação (por isso o texto da 2ª confirmação); apps que reabrem sozinhos por serviço (estado `voltou`).

### FA3 — tela "Abertos" nova no celular — M (só a PWA)
- **Novos:** `notch2/ui/src/phone/running-list.tsx`; `notch2/ui/tools/testes/celular-abertos.test.mjs`; `notch2/ui/tools/scenes/celular-abertos.mjs` (**PREVIEW_SLOT=114**).
- **Alterados:** `notch2/ui/src/phone/apps.tsx` (usa o componente novo), `apps-logic.ts` (`parseRunning` com os campos novos, `groupRunning`, `filterRunning`, `closeOutcome`, textos), `tools/scenes/celular-apps-energia.mjs` (ajustar a cena `celular-apps` se quebrar).
- **Testes:** `parseRunning` (campos, padrões, `windows` 0); seções e ordem; busca sem acento; `closeOutcome` (sumiu = fechou, `reopened`, expira); textos das duas confirmações; `closeOnly` sem o botão.
- **Cenas (ponte de verdade + host falso):** `celular-abertos-secoes`, `celular-abertos-busca`, `celular-abertos-fechar` (1ª confirmação e "Fechando…"), `celular-abertos-de-vez` (botão depois de "continua" e a 2ª confirmação travada no começo), `celular-abertos-so-fechar`, `celular-abertos-protegidos` (rodapé), `celular-abertos-jogo`. Tudo sem ERRADO.
- **Riscos:** lista de 80 no celular pequeno (o segundo plano recolhido ajuda).

### FA4 — aviso no notch do PC — P (só interface)
- **Alterados:** `notch2/ui/src/contracts/messages.ts` (`phoneAppClose`); `notch2/ui/src/lib/remote.ts` (`phoneAppClose: 'skip'`); hook novo `notch2/ui/src/hooks/use-phone-app-close.ts` (3 s, nome ≤ 40); `notch2/ui/src/components/shortcut-card.tsx` (texto "Celular pediu para fechar X" / "Celular fechou X de vez"); `notch2/ui/src/components/notch.tsx`: uma linha, `shortcutCard: Boolean(shortcutRun || appClose)`; reusa o lugar `shortcut`, sem modo novo; `CONTRATOS.md` §2.
- **Novos:** `tools/testes/celular-fechou.test.mjs` e a cena `tools/scenes/notch-celular-fechou.mjs` (**PREVIEW_SLOT=115**): `notch-celular-fechou` nos modos Notch, Dock e fino.
- **Testes:** `notch-remoto.test.mjs` continua passando.
- **Risco:** conflito em `notch.tsx` e `messages.ts` na junção (manter os dois lados).

### FA5 — ícones dos apps no celular — M (host + ponte + PWA)
- **Alterados:** `notch2/host/api.ps1` (`running.icon`) e `remote-apps.ps1`; `notch2/phone/actions.js` e `server.js` (rota e cache); `phone/testes/acoes.test.js` e `servidor.test.js`; `ui/src/phone/phone-api.ts` e `running-list.tsx`; cena `celular-abertos-icones` (**PREVIEW_SLOT=116**); `CONTRATOS.md`.
- **Testes:** só id da última lista; tamanho máximo; Store pelo AUMID; 401 sem token, 404 fora da lista, `content-type`; a PWA usa o token e cai na letra do nome se o ícone faltar.
- **Risco:** tráfego (cache por id dos dois lados; o id é estável).

**Arquivos de cada parte (o que pode conflitar):** `CONTRATOS.md` (todas), `actions.js` (FA1 e FA5), `remote-apps.ps1` (FA1, FA2 e FA5), `apps-logic.ts` e `running-list.tsx` (FA3 e FA5), `notch.tsx`, `messages.ts` e `remote.ts` (só FA4).

**Testes de cada executora (modo leve, `node_modules` por junção):** parser + `*.test.ps1` do host no `powershell.exe` 5.1; `npm run test:phone`; `tsc --noEmit`, `npm run lint` e os `node --test` de `tools/testes`. Build e prévia ficam com a orquestradora, com o slot da parte. Conferir o fim de linha com `git ls-files --eol` (seguir o do arquivo) e BOM nos `.ps1` novos.

**LOG.md (na junção):** "Celular › Fechar apps do PC: lista por app (janela, bandeja e segundo plano) e fechar de vez pelo celular → desfazer: reverter o commit da fase. Não muda nada do Windows (só lê processos e fecha apps quando pedido); `protected-apps.json` volta junto."

## 4. Decisões do Gustavo (16/12: aceitou todas as recomendações)
1. VS Code, Windows Terminal e Claude nunca fecham pelo celular: **protegidos**.
2. Utilitários de hardware (Avell Control Center, Razer Synapse, NVIDIA, Realtek): **protegidos**.
3. Docker Desktop: **só "Fechar", sem "Fechar de vez"**.
4. "Segundo plano" (apps sem janela e sem ícone na bandeja): **aparece, recolhido**.
5. Cartão no notch do PC quando o celular fecha algo (parte 4): **sim**, 3 s.
6. Ícones na lista do celular (parte 5): **sim, por último**.
7. FortiClient, OpenVPN e Tailscale: **protegidos**.

## 5. Roteiro no notch real (Gustavo, sem jogo aberto)
**Antes:** `git pull`, `cd notch2\ui; npm ci; npm run build`, reabrir o Notch (Menu Iniciar › "Notch"). API local ligada (Ajustes › Sobre), celular pareado, Modo Jogo desligado.
1. Abrir o WhatsApp e fechar no X (fica na bandeja). No celular, Apps › Abertos: **uma** linha "WhatsApp" em "Na bandeja" (não "WhatsApp.Root").
2. Abrir a Steam: uma linha "Steam" com N processos, sem "Steam Client WebHelper" separado.
3. Bloco de Notas com texto sem salvar → **Fechar** no celular: no PC aparecem o cartão "Celular pediu para fechar Bloco de Notas" e o "Salvar?"; no celular, "Fechando…"; Cancelar no PC → depois de 5 s, "Continua aberto" + **Fechar de vez**. Não apertar: fechar pelo PC.
4. **WhatsApp:** Fechar → 5 s → "Continua aberto (foi para a bandeja)" → **Fechar de vez** → 2ª confirmação com "o que não foi salvo se perde" (botão travado no começo) → some da lista e da bandeja. No Gerenciador de Tarefas, nada de `WhatsApp.Root` nem dos WebView2 dele. Abrir o WhatsApp de novo: abre normal.
5. VS Code, Windows Terminal e Claude **não** aparecem; rodapé "N apps protegidos".
6. Busca "whats" e "configuracoes" sem acento.
7. Abrir "Segundo plano" e conferir que não tem lixo (WebView2 solto, crashpad, atualizador). Mandar o nome de qualquer linha estranha.
8. Ligar o Modo Jogo: a lista mostra o aviso e nada fecha. Desligar: a lista volta.
9. (Opcional, sem abrir o CS2) Ligar só o anti-cheat pelo app da FACEIT: a lista diz que não dá. Desligar.
10. ThinkPad: passos 1, 5, 6 e 7 com Teams; FortiClient e OpenVPN não aparecem.
11. `notch2.log`: só `API: running.close (celular) ok` e `Celular: fechar de vez (N processos)`, **sem nome de app**.
