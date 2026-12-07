# LOG.md — o que já foi feito e como desfazer

## 01/12/2026
- Wi-Fi caía várias vezes (9 quedas em ~45 min). Causa: driver Intel AX201 antigo (23.150) + economia de energia.
- Atualizado via Intel DSA: Wi-Fi 24.80.0.2, Bluetooth 24.80.0.2, Intel UHD 32.0.101.7092. Quedas pararam.

## 02/12/2026
- BitLocker: chave de recuperação confirmada na conta Microsoft (aka.ms/myrecoverykey).
- Win Key Lock desligado no Avell Custom Control.
- `ajustes-note.ps1` (ponto de restauração "Antes dos ajustes do Claude" criado antes):
  - Inicialização desligada: Steam, Spotify, Notion, Epic, Docker, Teams, Edge, Opera GX Assistant
    → desfazer: Gerenciador de Tarefas → Aplicativos de inicialização → Habilitar
  - Serviços Intel desativados: Telemetry Agent, Collector, System Usage Report, Energy Server
    → desfazer: `Set-Service <nome> -StartupType Automatic`
  - Tarefas da conta antiga (SID …-1001) desativadas (OneDrive x3; SoftLanding falhou por permissão, inofensiva)
  - Firewall: Node, OpenJDK, Docker, dartvm, adb, Opera, Spotify → só perfil Private
    → desfazer: `Set-NetFirewallRule -DisplayName "<nome>" -Profile Any`
  - Wi-Fi: economia de energia desligada (adaptador + plano de energia)
- Bateria: 46.740 → 30.780 mWh (~66%). Valor parado desde jul/2026 → calibrar uma vez.
- Avell: note estava em **Office Mode** (menu da bandeja → Mode Selecting). Turbo para jogar, na tomada.
- Touchpad (Configurações): desliga com mouse; sem "tocar duas vezes e arrastar"; 3 dedos deslizar = Nada; 4 dedos = alternar apps/área de trabalho
  → desfazer: Configurações → Touchpad → Reset
- Notch próprio (PowerShell + WPF) em `notch/` — Electron descartado (SAC bloqueia DLLs). v0.6: abas, mídia, Claude, controles, mini agente
- Hooks do Claude Code instalados (`notch/claude/instalar-hooks.js`); backup: `~/.claude/settings.json.bak-2026-12-02T12-56-51-797Z`
  → desfazer: `node notch/claude/instalar-hooks.js --remover`
- Avell: `scripts/avell-modo.ps1 -Modo Turbo` **funcionando** (UI Automation + clique no quadradinho; Add-Type com P/Invoke passou no SAC)
  → app abre na última tela; "Balance" = "Game Mode" no app
- **Notch 2.0 — Fase 1 (prova de conceito)** em `notch2/`: host PowerShell + WPF + WebView2, interface React + Vite + Tailwind
  - DLLs do WebView2 SDK 1.0.4370.26 baixadas do NuGet por `notch2/host/baixar-webview2.ps1` (confere assinatura Microsoft) → `notch2/host/lib/`
  - Dados do WebView2 em `%LOCALAPPDATA%\gustavo-notch\webview2`, log em `%LOCALAPPDATA%\gustavo-notch\notch2.log`
  - Nada instalado no sistema, nada no registro, não inicia com o Windows
  → desfazer: apagar `notch2/` e `%LOCALAPPDATA%\gustavo-notch\webview2`
- **Notch 2.0 — Fase 2 (módulo Claude Code)**: card do Claude, barra de permissão, aviso de "terminou"
  - `notch/claude/hook.js` reescrito (continua compatível com o v0.6) e hooks reinstalados com PreToolUse e PermissionRequest
    → backup: `~/.claude/settings.json.bak-2026-12-02T14-27-39-499Z` | desfazer só os hooks: `node notch/claude/instalar-hooks.js --remover`
  - Pedidos/respostas de permissão em `%LOCALAPPDATA%\gustavo-notch\claude\pedidos` e `\respostas`; batimento em `notch2.vivo`
  - Notch fechando o terminal: rodar o host por WMI (`Invoke-CimMethod Win32_Process Create`) para não morrer junto
- **Notch 2.0 — Fase 3 (mídia)**: card de mídia no painel e mini capa no notch fechado
  - Só leitura do WinRT de mídia (mesmas chamadas do v0.6) + botões tocar/pausar/próxima/anterior; nada instalado, nada no sistema
  → desfazer: voltar `notch2/` para a versão anterior
- **Notch 2.0 — Fase 4 (controles + sistema)**: aba "Note" com brilho, volume, Wi-Fi, Bluetooth, Modo Jogo, modo Avell, CPU/RAM/GPU/bateria e atalhos
  - `scripts/avell-modo.ps1` passa a gravar o modo aplicado em `%LOCALAPPDATA%\gustavo-notch\avell-modo.txt` (só leitura pelo notch)
  - Nada instalado, nada no registro; as ações usam as mesmas chamadas do Windows que o v0.6
  → desfazer: voltar `notch2/` e `scripts/avell-modo.ps1` para o commit anterior e apagar `avell-modo.txt`
- **Notch 2.0 — Fase 5 (Modo Jogo + iniciar com o Windows)**
  - **Notch 2.0 abre com o Windows:** atalho `Notch.lnk` na pasta Inicializar do usuário (`shell:startup`), criado por `scripts/iniciar-com-windows.ps1` (sem admin, sem registro)
    → desfazer: `powershell -ExecutionPolicy Bypass -File .\scripts\iniciar-com-windows.ps1 -Remover`
  - `notch/claude/hook.js`: com Modo Jogo ativo não espera clique no notch (testado com LOCALAPPDATA falso antes)
  - Config do Modo Jogo editável pelo notch (grava `notch-config.json`)
  - Notch some quando um app está em tela cheia e volta quando sai
- **Notch 2.0 — limite do Claude**: hook `StopFailure` adicionado em `~/.claude/settings.json` por `instalar-hooks.js`
  → backup: `~/.claude/settings.json.bak-2026-12-02T16-34-38-907Z` | desfazer só os hooks: `node notch/claude/instalar-hooks.js --remover`
- **Notch 2.0 — perguntas do Claude (AskUserQuestion)** respondidas no notch, com as opções clicáveis
  - Só `notch/claude/hook.js` e `notch2/` mudaram; nenhum hook novo, `settings.json` intacto (testado antes com LOCALAPPDATA falso)
  → desfazer: voltar `notch/claude/hook.js` e `notch2/` para o commit anterior
- Hooks reinstalados para tirar a duplicata (`c:/` e `C:/` no `settings.json`); hook grava log dos pedidos em `%LOCALAPPDATA%\gustavo-notch\hook.log`
  → backup: `~/.claude/settings.json.bak-2026-12-02T16-51-38-975Z` | desfazer só os hooks: `node notch/claude/instalar-hooks.js --remover`
- Notch 2.0: botão direito abre menu rápido em vez de fechar o notch (só `notch2/ui`)
- **Fase 3 (celular)** — instalados pelo winget (ponto de restauração do dia já existia):
  - **Tailscale** 1.104.7 (`Tailscale.Tailscale`): serviço `Tailscale` automático + adaptador "Tailscale" (perfil Private). Binários assinados (Tailscale Inc. / WireGuard LLC)
    → desfazer: `winget uninstall --id Tailscale.Tailscale -e`
  - **KDE Connect** da Microsoft Store (`9N93MRMSXBF0`, assinado pela Store)
    → desfazer: `winget uninstall --id 9N93MRMSXBF0 -e`
  - Firewall: a Store criou regras "KDE Connect" de entrada TCP/UDP 1714–1764 com perfil Any → `scripts/celular-firewall.ps1` (admin) restringiu à **interface Tailscale**. Wi-Fi do prédio (Public) não alcança
    → desfazer: `scripts/celular-firewall.ps1 -Desfazer` (testado). Atualização do KDE Connect pela Store pode recriar as regras: rodar o script de novo
  - O Tailscale cria sozinho a regra `Tailscale-Process` (entrada do `tailscaled.exe`, perfil Any) e a recria a cada início do serviço
    → **exceção aceita pelo Gustavo** à regra do perfil Public: é o WireGuard (criptografado, só aparelhos da conta dele). Alternativa, se mudar de ideia: regra de bloqueio do `tailscaled.exe` só no perfil Public (cai no relay do Tailscale)
  - Tailscale do note: `satig-note` = 100.122.179.65 (mesma conta do celular `poco-x8-pro` e do `octoprint`)
    → atenção: `tailscale login` com o note já logado **desloga** e pede login de novo
  - KDE Connect pareado com o POCO X8 Pro pelo IP do Tailscale
  - Botões do celular: `scripts/celular-comandos.ps1` grava 11 comandos no plugin "Executar comandos" (todos chamam `scripts/celular.ps1 -Acao <ação>`, lista fechada; log em `%LOCALAPPDATA%\gustavo-notch\celular.log`)
    → desfazer: `scripts/celular-comandos.ps1 -Remover`
- **Notch 2.0 — performance**: vigias em C# no lugar dos timers do PowerShell, mídia mais lenta fechado, limpeza de memória do host, WebView2 sem serviços de fundo. RAM ~430 → ~234 MB, CPU do host 0,73 → 0,26% de 1 núcleo (só `notch2/host/notch2.ps1`)
  → desfazer: voltar `notch2/host/notch2.ps1` para o commit anterior
- Notch 2.0: tela de **Ajustes** (tamanho, fixo/dinâmico, ícones do notch fechado), salva na seção `notch` do `notch-config.json` (só `notch2/`)
  → desfazer: apagar a seção `notch` do `notch-config.json` (volta ao padrão) ou voltar `notch2/` para o commit anterior
- Notch 2.0: arrastar o notch (desliza no topo ou vira ilha flutuante), hora com segundos e notch fechado sem vão; posição salva em `notch.posicao` do `notch-config.json` (só `notch2/`)
  → desfazer: botão direito → Voltar pro centro (ou apagar `posicao`), ou voltar `notch2/` para o commit anterior
- Notch 2.0: fila de prompts (aba Fila + "Copiar e ir" no aviso de terminou); fila em `%LOCALAPPDATA%\gustavo-notch\fila.json` (fora do repo; só `notch2/`)
  → desfazer: apagar `fila.json` ou voltar `notch2/` para o commit anterior
- Notch 2.0: FPS por ETW (`notch2/host/fps.cs`, resumo da partida e FPS ao vivo no Modo Jogo), som do Claude, timer de foco, fila no notch fechado e ilha abrindo para cima (só `notch2/`)
  → desfazer: voltar `notch2/` para o commit anterior
- Permissão do FPS: `scripts/fps-permissao.ps1` (admin) coloca o usuário no grupo "Usuários de log de desempenho" (S-1-5-32-559) e cria ponto de restauração; vale depois de sair e entrar no Windows
  → desfazer: `scripts/fps-permissao.ps1 -Desfazer` (admin)
- Notch 2.0: revisão de layout (Ajustes em linhas alinhadas e sem passar do fundo do painel, explicação do Fixo/Dinâmico sem corte, listas que rolam terminam em degradê) e atalho **Notch** no Menu Iniciar para reabrir depois de fechar pelo ⏻ (`scripts/iniciar-com-windows.ps1`)
  → desfazer: `scripts/iniciar-com-windows.ps1 -Remover` (tira os dois atalhos) ou voltar `notch2/` para o commit anterior
- `scripts/fps-permissao.ps1` corrigido: o PowerShell 5.1 não aceitava o SID como membro do grupo (passa o SID em texto), e o script agora só diz "adicionado"/"ponto criado" quando deu certo
- Notch 2.0: no modo Dinâmico, com o Claude parado, o tracinho virou o mascote pequenininho pendurado de cabeça para baixo; só ele recebe o mouse (o resto do topo fica livre para clicar) e abre com o mouse parado ~0,3 s em cima (só `notch2/`)
- Modo Jogo: opção "Pausar FPS com anti-cheat" (`modoJogo.pausarFpsComAnticheat` no `notch-config.json`, desligada por padrão): com FACEIT AC (`faceitclient`/`faceitservice`) ou Gamers Club AC (`GCAC`) aberto, o notch não abre a sessão de FPS. `GCAC` entrou na lista de apps nunca fechados
  → desfazer: desligar a opção na config do Modo Jogo ou voltar `notch2/` para o commit anterior
- Touchpad: "Tocar duas vezes e arrastar" **religado** (convive com o arrastar de 3 dedos do ThreeFingerDrag); aplicado ao vivo por `SystemParametersInfo` (SPI_SETTOUCHPADPARAMETERS) e no registro (`PrecisionTouchPad\TapAndDrag`)
  → desfazer: Configurações → Bluetooth e dispositivos → Touchpad → Toques → desmarcar "Tocar duas vezes e arrastar"
- Bandeja: ícones de Tailscale, KDE Connect, ThreeFingerDrag, NVIDIA e Avell movidos para a setinha ^ (continuam rodando; `IsPromoted = 0` em `HKCU\Control Panel\NotifyIconSettings`)
  → desfazer: Configurações → Personalização → Barra de tarefas → Outros ícones da bandeja do sistema → ligar
- `scripts/bandeja-intel.ps1` (admin): Intel Graphics Software fora da inicialização (`StartupApproved\Run32`) e serviços do Intel DSA em Manual; cria ponto de restauração
  → desfazer: `scripts/bandeja-intel.ps1 -Desfazer` (admin)
- Notch 2.0: monitor externo. Ao mudar as telas (monitor ligado/desligado, arranjo, resolução) a janela do WebView2 parava de desenhar e a escala ficava velha; agora o host percebe (StateWatch) e se reinicia sozinho em ~3 s (`-Reinicio` espera a instância anterior fechar). Posição salva passou a ser fração da tela (vale em qualquer monitor; a antiga, em pixels, é ignorada e o notch volta ao centro). Também: card do Claude não passa mais do fundo com diff comprido, ícones de Nerd Font somem dos textos do Claude, limite acabado no Dinâmico mostra o mascote pendurado (cansado) e coluna dos Ajustes mais larga (só `notch2/`)
  → desfazer: voltar `notch2/` para o commit anterior
- Notch 2.0: tela **Som** (aba Note → botão ao lado do volume). Troca a saída (fone, caixa, monitor) e o microfone padrão com um clique, mudo do microfone e volume/mudo de cada app com som. Core Audio direto em `notch2/host/audio.cs` (troca do padrão pela `IPolicyConfig`, a mesma que o Windows usa); só lê com a tela aberta (só `notch2/`)
  → desfazer: voltar `notch2/` para o commit anterior (trocar a saída pelo notch é o mesmo que trocar em Configurações → Som)
- Notch 2.0: tela Som corrigida (ficava em "Lendo…": o `audio.cs` criava o enumerador de áudio pela classe COM e o host já tinha outra classe com o mesmo id; agora cria pelo CLSID)
- Notch 2.0: sessões do Claude com nome melhor: título da conversa (o mesmo da lista do Claude Code) + projeto = pasta onde o Claude foi aberto (não muda com `cd`; o clique no card volta a achar a janela do VS Code). Aviso de pergunta mostra a pergunta inteira, descrições em 2 linhas e mede a própria altura (`notch/claude/hook.js` e `notch2/`)
  → desfazer: voltar `notch/claude/hook.js` e `notch2/` para o commit anterior
- Notch 2.0: **teste de som e microfone** na tela Som (botão "Testar som e microfone"): tom de teste na esquerda e depois na direita, medidor do microfone ao vivo e "Gravar 3 s e ouvir"; avisa se o som ou o microfone está mudo. O microfone só fica aberto com o teste na tela (no máximo 1 min) (`notch2/host/audio.cs`, `notch2/`)
- Notch 2.0: tela **Rede** (aba Note → seta no botão do Wi-Fi): cabo (velocidade do link, IP, aviso quando o link fica abaixo do que a placa aguenta), Wi-Fi (sinal, faixa, velocidade, IP, liga/desliga), Tailscale, ping da internet (1.1.1.1) e do roteador, e redes Wi-Fi por perto: salva conecta com um clique (`netsh wlan connect`, só nome da lista do Windows), nova abre a lista do Windows. Placas pelo .NET (o `Get-NetAdapter` trava aqui); só lê com a tela aberta. Botão do Wi-Fi mostra "Off · no cabo" (só `notch2/`)
- Notch 2.0: **idioma do teclado** na aba Note (primeiro botão dos atalhos): mostra US ou ABNT e troca com um clique na janela em primeiro plano (mesmo efeito do Win+Espaço; só os layouts já instalados) (só `notch2/`)
- Notch 2.0: **Agenda** (aba Agora → clique no relógio): mês com feriados nacionais em vermelho e pontinho nos dias com evento, eventos do dia escolhido e o próximo evento de hoje no relógio. Lê o Google Agenda pelo "Endereço secreto no formato iCal" (só leitura), baixa a cada 15 min. O link e a última cópia ficam só em `%LOCALAPPDATA%\gustavo-notch\agenda.json` e `agenda.ics` (fora do repo; o link não vai para a interface nem para o log) (só `notch2/`)
  → desfazer: botão de desconectar na Agenda (apaga os dois arquivos) ou voltar `notch2/` para o commit anterior; para cortar o acesso de vez, no Google Agenda → "Redefinir" o endereço secreto
- Notch 2.0: aba **Apps**: busca nos apps do Menu Iniciar (também os da Store; Enter abre, setas escolhem, alfinete fixa), apps fixados com o ícone de verdade e janelas abertas (clique traz para frente). Só abre apps da lista do Iniciar e só foca janelas da lista mostrada; fixados em `%LOCALAPPDATA%\gustavo-notch\apps.json` (fora do repo; começa vazio) (`notch2/host/apps.cs`, `notch2/`)
  → desfazer: apagar `apps.json` ou voltar `notch2/` para o commit anterior
- Notch 2.0: **bateria dos acessórios** (mouse Razer Viper Ultimate, fone Razer Barracuda X 2.4, controle GameSir Nova 2 Lite pelo receptor): chips com % e raio de carregando na aba Note e aviso no notch quando um fica abaixo de 15% (uma vez; volta a valer depois de carregar). Lida pelo HID a cada 2 min, em segundo plano, só com pedidos de leitura (protocolos do OpenRazer, do HaloBattery e do WirelessBattery); nada instalado, convive com o Razer Synapse (`notch2/host/battery.cs`, `notch2/`)
  → desfazer: voltar `notch2/` para o commit anterior
- Notch 2.0 **portável** (para outros notes, ex.: ThinkPad do trabalho): sem o app da Avell, a aba Note mostra o modo de energia do Windows (Eficiência / Equilíbrio / Turbo, o mesmo de Configurações → Energia, pela `powrprof`) e some com o atalho da Avell e o "Avell em Turbo"; sem `nvidia-smi`, somem GPU/VRAM. `modo-jogo.ps1` e `modo-normal.ps1` só chamam a Avell e o ThreeFingerDrag se estiverem instalados
- Config do notch saiu do repositório: `notch-config.json` → `%LOCALAPPDATA%\gustavo-notch\config.json` (copiada sozinha na primeira vez; o arquivo da raiz ficou só local, fora do git)
  → desfazer: voltar `notch2/` e `scripts/` para o commit anterior (o host volta a ler o `notch-config.json` da raiz, que continua aqui)
- `scripts/instalar-notch.ps1` (sem admin): confere os requisitos (PowerShell sem restrição, GPO, Add-Type, WPF, WebView2, Node, Smart App Control), baixa as DLLs do WebView2, builda a interface, instala os hooks do Claude, cria os atalhos e abre o notch. `-Verificar` só confere. Guia para outra máquina: `notch2/INSTALAR.md`
  → desfazer: `scripts/iniciar-com-windows.ps1 -Remover` e `node notch/claude/instalar-hooks.js --remover`
- ThreeFingerDrag não abre mais com o Windows (tarefa de inicialização da Store desligada, `State = 1` = "desligado pelo usuário") e o `modo-normal.ps1` não reabre mais ele ao sair do Modo Jogo. Continua instalado
  → desfazer: Configurações → Apps → Inicialização → ligar ThreeFingerDrag (e voltar o `modo-normal.ps1` para o commit anterior)
- Notch 2.0, **Fase I (barra de tarefas)**: opção "Esconder a barra do Windows" nos Ajustes (desligada por padrão). Ligada, o notch põe a barra em "ocultar automaticamente" (libera a área da tela) e cobre a tirinha de cada barra com uma faixa invisível de 4 px (a barra não sobe com o mouse na borda); some em tela cheia. Estado original salvo em `%LOCALAPPDATA%\gustavo-notch\barra.json`. Também: "Colocar como barra" no menu do botão direito e botões Iniciar / Notificações / Configurações rápidas na aba Apps (`notch2/host/taskbar.cs`, `taskbar.ps1`)
  → desfazer: desligar a opção ou fechar o notch (a barra volta ao estado original). Se o notch cair, a barra fica em "ocultar automaticamente" até ele abrir de novo; manual: Configurações → Personalização → Barra de tarefas → desmarcar "Ocultar automaticamente"
- Notch 2.0, **Fase J (segundo plano)**: tela "Segundo plano" (aba Note → botão de lista ao lado do Gerenciador de Tarefas). "Abre com o Windows": Run e pasta Inicializar do usuário e apps da Store ligam/desligam pelo mesmo valor do Gerenciador de Tarefas (`StartupApproved`, `State` da Store); HKLM, Inicializar de todos e serviços aparecem só para leitura ("precisa de admin"); o Notch não desliga. "Rodando agora": RAM privada e CPU por app, Encerrar com confirmação (pede para fechar e força depois de 4 s); ferramentas de dev, anti-cheats, Steam/Discord/Spotify e o notch protegidos (`notch2/host/background.cs`, `background.ps1`)
  → desfazer: religar pela própria tela ou em Configurações → Apps → Inicialização; voltar `notch2/` para o commit anterior
- Notch 2.0, **Fase N1 (Bluetooth e Docker)**: tela Bluetooth (aba Note → seta no botão Bluetooth) com os aparelhos pareados, conectado ou não, tipo e bateria; fone/caixa conecta e desconecta com um clique sem admin (`IKsControl` do áudio Bluetooth, o mesmo pedido das Configurações), os outros abrem Configurações → Bluetooth. Tela Docker (atalho na aba Note, só com `docker.exe`): containers (start/stop/restart, clique abre `http://localhost:<porta>`, ícones Abrir e Logs no Windows Terminal) e imagens; "Docker parado" com botão para abrir o Docker Desktop. Leituras só com a tela aberta e com tempo máximo (`notch2/host/bluetooth.cs`, `bluetooth.ps1`, `docker.cs`, `docker.ps1`)
  → desfazer: voltar `notch2/` para o commit anterior
- Notch 2.0, **Fase K (perguntas do Claude Desktop)**: as sessões do app Claude Desktop rodam numa VM Linux e não disparam os hooks; o host lê os cartões de pergunta do app pela UI Automation (opções com a classe `epitaxy-answer-option`) e grava o pedido em `%LOCALAPPDATA%\gustavo-notch\claude\pedidos\desk-<hash>.json`, que aparece no notch como as perguntas do Claude Code. Opção "Responder no app" nos Ajustes (desligada por padrão): ligada, a opção escolhida no notch é clicada no app; desligada, só abre o app (`notch2/host/claude-desktop.cs`, `claude-desktop.ps1`)
  → desfazer: desligar a opção ou voltar `notch2/` para o commit anterior
- Notch 2.0, **Fase O (agendas e avisos)**: várias agendas (até 8, Google, Outlook, iCloud...) pelo link iCal secreto, cada uma com nome e cor, gerenciadas na tela da agenda (adicionar testa o link antes de salvar, editar, remover). Links e cópias só em `%LOCALAPPDATA%\gustavo-notch\agenda.json` e `agenda-<id>.ics`, nunca na interface nem no log; o formato antigo (um link só) migra sozinho. Aviso de reunião 10 e 2 min antes dos eventos com hora, com "Entrar na call" (só Meet, Teams e Zoom), opção "Avisar reuniões" nos Ajustes (ligada por padrão). Central de avisos no sino (reunião e bateria baixa); no Modo Jogo o aviso só entra na lista (`notch2/host/agenda.ps1`)
  → desfazer: desligar "Avisar reuniões" ou voltar `notch2/` para o commit anterior (o `agenda.ics` antigo continua na pasta)
- Notch 2.0, **Fase L (fila por sessão)**: a aba Fila agrupa os itens por sessão aberta do Claude Code mais "Qualquer sessão" (com uma sessão só aberta, os de "qualquer" valem para ela); cada item pode mudar de destino. Quando a sessão termina e tem item dela, o hook `Stop` pergunta no notch "<sessão> terminou. Rodar o próximo da fila agora?": Sim continua o Claude com o texto do item; Não, 90 s sem resposta, notch fechado ou Modo Jogo param normal e o item fica. Opção "Oferecer a fila quando a sessão termina" nos Ajustes (ligada por padrão). Arquivos por sessão em `%LOCALAPPDATA%\gustavo-notch\claude\<sessao>.proximo` / `.perguntando` / `.enviado` (`notch/claude/hook.js`, `notch2/host/queue-dispatch.ps1`). Ajustes reorganizados: as opções do Claude ficaram no card da direita
  → desfazer: desligar a opção nos Ajustes ou voltar `notch/claude/hook.js` e `notch2/` para o commit anterior (não precisa reinstalar os hooks)
- Notch 2.0, **Fase P (multi-monitor)**: o notch vai para qualquer tela (arrastando ou pelo menu do botão direito → "Outra tela"/"Próxima tela"), com a posição salva por tela em `config.json` (`notch.tela` e `notch.telas`, chave pelo EDID do monitor). Tela escolhida desconectada: cai na principal sem perder a escolha e volta quando ela reconecta. Esconder em tela cheia olha só a tela do notch. "Colocar como barra" vale na tela atual. Corrigido o `ConvertTo-NoteJson` com dicionário de uma chave só (`notch2/host/monitors.cs`, `monitors.ps1`)
  → desfazer: menu → "Voltar pro centro" (volta para a principal) ou voltar `notch2/` para o commit anterior
- Notch 2.0: o **"Notch" do Menu Iniciar reabre** o notch que sumiu com o processo vivo (host com `-Reabrir`: a instância aberta fecha pelo arquivo `%LOCALAPPDATA%\gustavo-notch\reabrir.pedido`; travada há 15 s é encerrada à força). O instalador reabre do mesmo jeito em vez de matar o processo; o atalho de inicialização com o Windows continua igual (`notch2/host/notch2.ps1`, `scripts/iniciar-com-windows.ps1`, `scripts/instalar-notch.ps1`)
  → desfazer: voltar esses três arquivos para o commit anterior e rodar `scripts/iniciar-com-windows.ps1` (recria o atalho sem `-Reabrir`)
- Notch 2.0, **Fase M (mascote Neko)**: o mascote se chama Neko. Óculos com sessão trabalhando, fone com sessão trabalhando e música, sombras atrás = sessões trabalhando em paralelo, mouse na mão quando a sessão usa computer use ou navegador (atividade "computador" no `hook.js`), cansado com 80% ou mais do limite e bravo quando o limite acaba (antes era "Cansado"). Status line opcional `notch/claude/statusline.js` (grava `claude-uso.json`), **não instalada**: sem ela o cansado não aparece
  → desfazer: voltar `notch/claude/hook.js` e `notch2/` para o commit anterior
- Notch 2.0, **escala por tela**: o host passou a ser Per-Monitor V2 (SetProcessDpiAwarenessContext antes do WPF + switch DoNotScaleForDpiChanges=false). Antes, numa tela com escala diferente da do sistema, o Windows esticava a janela: notch borrado, borda branca no brilho ao trocar de tela e, no ThinkPad, notch sumindo (com Outra tela ou com a barra escondida). Agora cada tela usa o próprio espaço de DIPs (monitors.ps1) e a janela refaz área clicável e posição no DpiChanged
  → desfazer: voltar notch2/host/notch2.ps1 e monitors.ps1 para o commit anterior
- Notch 2.0, **Fase U (hook dos subagentes)**: o hook.js grava a árvore sessão → subagentes em %LOCALAPPDATA%\gustavo-notch\agentes\<sessao>\<agentId>.json (tipo, descrição, modelo, esforço, segundo plano, estado, ferramentas, atividade, resumo, erro). Eventos novos SubagentStart, SubagentStop e PostToolUseFailure (Agent/Task) no instalar-hooks.js, todos async e sem escrever no stdout; pedido de permissão de dentro de subagente leva o agente. **Falta rodar node notch/claude/instalar-hooks.js** para os eventos novos chegarem
  → desfazer: node notch/claude/instalar-hooks.js --remover e reinstalar com o arquivo anterior, ou voltar notch/claude/ para o commit anterior
- Notch 2.0, **Fase R (Ajustes em abas)**: Ajustes viraram abas Geral · Fechado · Claude · Neko · Uso da IA; config ganhou fechado.uso, fechado.agentes, avisosUso (padrão 50/75/90/95) e neko (brilho e humores), validados em notch2/host/settings-extra.ps1. Encaixes vazios para as fases S (uso da IA), T (Neko) e V (agentes): usage.ps1, agents.ps1 e os componentes/hooks da interface
  → desfazer: voltar notch2/ para o commit anterior (as chaves novas no config.json são ignoradas)
- Notch 2.0, **Fase T (Neko personalizado)**: Ajustes › Neko com brilho em volta do notch (geral), e por humor: ligar/desligar (De boa é sempre ligado; desligado, o Neko cai no próximo humor), cor da paleta de 10 e brilho Geral/Ligado/Desligado. Testado no notch real (cor rosa no Focado e volta ao padrão)
  → desfazer: Restaurar tudo na própria tela ou voltar notch2/ para o commit anterior
- Notch 2.0, **Fase V (agentes no notch)**: aba Agentes com a árvore sessão → subagentes (descrição, tipo, 2º plano, modelo, esforço, atividade ou resumo, tempo, estado), chip no notch fechado com uma bolinha por agente na cor do modelo, linha "↳ N agentes" no card do Claude, prefixo do agente nos pedidos de permissão e avisos na central (agente falhou; todos terminaram). Host em notch2/host/agents.ps1 (vigia por evento, junta rajadas em 400 ms, limpa arquivos velhos). Testado no notch real com a própria onda de executores
  → desfazer: desligar "Agentes" em Ajustes › Fechado ou voltar notch2/ para o commit anterior
- Notch 2.0, **Fase S (uso da IA)**: status line notch/claude/statusline.js grava %LOCALAPPDATA%\gustavo-notch\uso\claude.json (janelas 5 h, semana e gasto, formato aberto para outras IAs) e agentes\<sessao>\sessao.json (modelo, esforço, contexto). Chip no notch fechado com 2 barrinhas e %, uso no cabeçalho do painel, avisos configuráveis (padrão 50/75/90/95; 90+ na tela com som, fora do Modo Jogo) e Ajustes › Uso da IA com Instalar/Remover (notch/claude/instalar-statusline.js, com backup e encadeando uma status line que já exista). **Instalada** em ~/.claude/settings.json (04/12). No painel do VS Code a status line não roda (testado): o uso vem das sessões no terminal
  → desfazer: node notch/claude/instalar-statusline.js --remover (ou o botão Remover nos Ajustes)
- Notch 2.0, **Fase AA (base da usabilidade)**: Ajustes com coluna lateral de 8 páginas e engrenagem no cabeçalho; o ⏻ saiu do cabeçalho (fica no menu e em Sobre) e "Recarregar" foi para Sobre. Opção "Painel: passar o mouse / clicar". Config nova `notch.abrirPainel`, `notch.dock` e `notch.modulos` (validadas em `notch2/host/settings-extra.ps1`); a pasta de dados aceita `NOTCH_DATA_DIR`. Encaixes vazios para dock, integração, Wi-Fi, manutenção e capacidades (`notch2/host/dock.ps1`, `integration.ps1`, `wifi.ps1`, `maintenance.ps1`, `capabilities.ps1`)
  → desfazer: voltar `notch2/` para o commit anterior (as chaves novas no config.json são ignoradas)
- Notch 2.0, **Fases AE + AF (notch como barra)**: Ajustes › Barra › "Usar o notch como barra" esconde a barra do Windows e vira o notch num dock na base: Neko (abre o painel), Iniciar, apps fixados e abertos agrupados por app (clique foca/minimiza/alterna, meio abre outra, direito abre menu com janelas, nova janela, fixar e fechar), chips, ^ da bandeja, status (rede, som, bateria; clique = Win+A), hora e data, sino (Win+N) e canto de Win+D. Reserva 50 px na base (AppBar) com exibição Fixo: maximizadas param acima do dock. Exibição dinâmica = só o Neko sentado; mouse em cima mostra o dock. Avisos simples viram trecho dentro do dock. Janelas por evento do shell (SHELLHOOK), sem varredura (`notch2/host/dock.cs`, `dock.ps1`). **Ligado no Avell em 04/12**
  → desfazer: Ajustes › Barra › "Voltar para a barra do Windows" (ou fechar o notch: barra e espaço voltam)
- Notch 2.0, **Fase AB (saúde do Claude)**: sem leitura de uso, o notch mostra "Uso: sem leitura" (e um medidor apagado na pílula) que leva a Ajustes › Uso da IA com o motivo (status line não instalada, sessões só no painel do VS Code, projeto com status line própria...). Ajustes › Claude ganhou o card Integração: hooks (N de 12), status line, última atividade, sessões com a origem provável (painel, terminal, terminal do VS Code) e Corrigir com confirmação e backup; bloco "Status line no painel" com Copiar ajuste e Ligar para mim (`claudeCode.useTerminal` no settings do VS Code, com backup). O hook grava `origem` e `entrada` da sessão; instaladores ganharam `--verificar` (`notch/claude/vscode-terminal.js`, `notch2/host/integration.ps1`)
  → desfazer: voltar `notch/claude/` e `notch2/` para o commit anterior; o ajuste do VS Code volta com `node notch/claude/vscode-terminal.js --desligar`
- Notch 2.0, **Fase AG (Wi-Fi completo e Docker por projeto)**: a tela Rede usa a API do Wi-Fi do Windows (wlanapi, sem admin; netsh de reserva): Buscar agora, cadeado nas protegidas, conectar rede nova com senha digitada no notch (a senha vai direto ao Windows, nunca para log ou disco; senha errada apaga só o perfil criado), rede aberta, rede oculta, Esquecer com confirmação, aviso quando a Localização do Windows bloqueia a busca; rede corporativa abre a lista do Windows. Docker agrupa containers pelo projeto do compose com iniciar/parar/reiniciar o projeto inteiro (`notch2/host/wifi.cs`, `wifi.ps1`, `docker.ps1`). Não testado com Wi-Fi real (rádio desligado no Avell)
  → desfazer: voltar `notch2/` para o commit anterior (redes conectadas pelo notch ficam nas redes conhecidas do Windows)
- Notch 2.0, dock: janela aberta por processo auxiliar (ex.: `steamwebhelper.exe` da Steam) cai no app do processo pai, em vez de virar um ícone separado. Pais da pasta do Windows (Explorer) não contam (`notch2/host/dock.cs` ParentPath, `dock.ps1`). Testado com a Steam
  → desfazer: voltar `notch2/host/dock.cs` e `dock.ps1` para o commit anterior
- Notch 2.0, **Fase AH (polimento)**: blocos Wi-Fi, Bluetooth e Modo Jogo da aba Note com a metade direita (›) que abre o detalhe, separada do liga/desliga; textos de ajuda maiores e mais claros; anel de foco no teclado; card do Claude sem sessão com link para Ajustes › Claude › Integração; card de mídia vazio com o último app
  → desfazer: voltar `notch2/ui` para o commit anterior
- Notch 2.0, **Fase AD (busca nos Ajustes)**: campo Buscar no topo da coluna dos Ajustes (sem acento e sem maiúsculas; "wifi" lembra que a rede fica em Note › Rede); clicar num resultado abre a página, rola e acende a linha uma vez; Enter abre o primeiro, Esc limpa. Ajustes › Neko com faixa horizontal de humores. Índice em `notch2/ui/src/lib/settings-index.ts` (ajuste novo = entrada nova)
  → desfazer: voltar `notch2/ui` para o commit anterior
- Notch 2.0, **Fase AC (instalador de um passo)**: `Notch.cmd` na raiz (dois cliques, sem admin) com menu Instalar ou atualizar / Verificar / Devolver a barra / Desinstalar (`scripts/notch.ps1`); só refaz o que mudou (npm ci pelo hash do lock, build pelo hash do código), pergunta antes de mexer no Claude, cria 4 atalhos (Inicializar, Notch, Notch - manutenção, Notch - devolver a barra). Sem Node, baixa a interface pronta da última release do GitHub (Action `release-ui.yml` anexa `notch-ui-dist.zip` + sha256). Ajustes › Sobre com versão, commit, Recompilar e reabrir, Puxar do GitHub e atualizar, log e pasta de dados. **Vigia** (`scripts/vigia.ps1`): com a barra escondida, reabre o notch se ele cair (até 3 vezes em 2 min, depois devolve a barra); fechar pelo menu não reabre. Instalado no Avell em 05/12 e vigia testado (host morto → reaberto)
  → desfazer: `Notch.cmd` opção 4 (Desinstalar) ou Ajustes › Sobre › Vigia desligado; os atalhos antigos voltam com `scripts/iniciar-com-windows.ps1` do commit anterior
- Steam (fora do notch, 05/12): Steam Link do celular Xiaomi pareado em Steam › Configurações › Remote Play
  → desfazer: Steam › Configurações › Remote Play › Esquecer no dispositivo
- Notch 2.0, **Fases AK + AL (tecla Win)**: base de contratos (`shellOpen`/`shellAck`/`winKeyState`, config `teclaWin`) e gancho de teclado de baixo nível (`notch2/host/winkey.cs`/`winkey.ps1`): Win sozinho abre a aba Apps com a busca focada, sem abrir o Iniciar; Win+S/N/A/B abrem Apps/Avisos/aba Note/Segundo plano; Win+L, D, E, V etc. seguem do Windows; Ctrl+Esc abre o Iniciar. Vem desligada (Ajustes › Teclado); pausa com Modo Jogo, tela cheia e anti-cheat aberto; se a interface não responde, o Win volta ao Windows
  → desfazer: Ajustes › Teclado › desligar a chave (solta o gancho na hora); ou voltar `notch2/` para o commit anterior
- Notch 2.0, **Fase AM (Segundo plano)**: o `^` do dock abre a lista dos apps com ícone na bandeja (registro `NotifyIconSettings` ∩ processos rodando, `notch2/host/tray.cs`/`tray.ps1`), abas "Janelas abertas | Segundo plano" na aba Apps, menu "Windows ▾" (Iniciar, Notificações, Configurações rápidas, Bandeja do Windows), canto do dock mostra a área de trabalho por `ToggleDesktop`, ponto âmbar de avisos no sino
  → desfazer: voltar `notch2/` para o commit anterior
- Notch 2.0, dock: apps abertos aparecem primeiro e o que não cabe rola para os lados com a roda do mouse (o "+N" saiu)
  → desfazer: voltar `notch2/ui/src/components/dock-bar.tsx` e `lib/dock.ts` para o commit anterior
- Notch 2.0, **Uso pelo cache do Claude Code**: o limite (5 h e semana) vem também de `~/.claude.json` → `cachedUsageUtilization` (só leitura, `notch2/host/claude-usage-cache.cs`), então aparece no Claude Desktop, VS Code e terminal sem status line; Ajustes › Uso da IA mostra "via Claude Code · há X min"
  → desfazer: voltar `notch2/` para o commit anterior (a status line segue como fonte)
- Notch 2.0, **Sessões do Claude Desktop**: `hook.js` passa a gravar `origem=desktop` quando `CLAUDE_CODE_ENTRYPOINT=claude-desktop` (e o pedido leva a `origem`); o card mostra "Claude Desktop" com ícone de janela; clicar no card, "Responder no Claude Desktop" e a fila "Copiar e ir" trazem o Desktop à frente (`FindWindowNow` em `claude-desktop.cs`); o card lido pela tela (`desk-…`) some quando espelha uma pergunta do hook ou uma mandada "responder no app" há menos de 10 min
  → desfazer: voltar `notch/claude/hook.js` e `notch2/` para o commit anterior
- Notch 2.0, **Uso pelo histórico do Claude Desktop**: segunda fonte do limite do Claude em `Claude-Data*plan-usage-history.json` (só leitura, só esse arquivo; só %, sem horário de volta, que vem do cache se ainda for futuro); vence a leitura mais nova entre status line, cache e Desktop; o Desktop só atualiza o arquivo com o menu da bandeja do Claude aberto nas últimas 24 h
  → desfazer: voltar `notch2/host/claude-usage-cache.cs`, `usage.ps1` e `notch2/ui` (usage) para o commit anterior
- ThinkPad (07/12), notch atualizado para a main `58de7d7`: interface recompilada (`npm ci` + build), atalhos "Notch - manutenção" e "Notch - devolver a barra" criados, `instalacao.json` gravado, 3 hooks dos subagentes instalados (SubagentStart, SubagentStop, PostToolUseFailure; backup `~/.claude/settings.json.bak-2026-12-07T17-07-52-234Z`) e host reaberto. Status line não instalada. Repo com autor local `GustavoSatig` (noreply) só neste clone
  → desfazer: `node notch/claude/instalar-hooks.js --remover` e reinstalar, ou restaurar o backup; `git config --local --unset user.email` e `--unset user.name`
- Notch 2.0, correção: com o notch como barra em exibição Dinâmica (barra do Windows escondida e sem reserva), uma janela maximizada cobria a tela inteira e o notch se escondia como se fosse tela cheia. Agora janela maximizada não conta como tela cheia na hora de esconder o notch (`notch2/host/monitors.cs`, `ForegroundCovers` com `IsZoomed`). Testado no ThinkPad com o Claude Desktop maximizado
  → desfazer: voltar `notch2/host/monitors.cs` para o commit anterior
