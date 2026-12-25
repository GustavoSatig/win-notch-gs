> **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
<!-- fim do cabeçalho -->

# NOTCH2.md — especificação do Notch 2.0

## Objetivo
Um notch estilo Dynamic Island no topo da tela, **moderno, fluido e bonito**, que funciona como **central de controle do note**
e mostra o que importa: Claude Code, música, sistema, jogos. Leve o bastante para nunca atrapalhar FPS.

## Notch antigo (v0.6, `notch/notch.ps1`)
PowerShell + WPF. Funciona: pílula no topo, abas Agora/Controles/Sistema, mídia (várias sessões), sessões do Claude Code via hooks,
mini agente (aviso quando Claude termina/pede algo), brilho, volume, Wi-Fi, Bluetooth, modos da Avell, Modo Jogo, CPU/RAM/GPU/bateria.
Limites: visual travado (WPF em PowerShell), código num arquivo só de ~700 linhas, capa de álbum não carrega (ver notch.log).
**Usar como referência de funcionalidade e das chamadas de sistema que já funcionam** (WinRT de mídia, rádios, brilho, nvidia-smi, Avell).

## Arquitetura proposta
- **Janela:** PowerShell + WPF host transparente, sempre no topo, sem foco, cliques atravessam áreas vazias
- **Interface:** **WebView2** (SDK `Microsoft.Web.WebView2` do NuGet — conferir assinatura das DLLs) carregando um app **React + Vite** buildado (arquivos estáticos)
  - fundo transparente no WebView2 (`DefaultBackgroundColor` transparente)
  - animações (ex.: framer-motion), blur/vidro, gradientes
- **Ponte sistema ↔ interface:** PowerShell expõe ações (mídia, brilho, Avell, Claude, etc.) via `postMessage`/`WebMessageReceived` em JSON
- **Módulos (plugins):** cada integração numa pasta, com `manifest` + código; liga/desliga na tela de configurações
- **Configuração:** `%LOCALAPPDATA%\gustavo-notch\config.json` (antes `notch-config.json` na raiz) + aba de configurações no próprio notch
- **Leveza:** meta < 1% CPU parado, < 200 MB RAM (**200 MB é a meta atual**; os 150 MB do `PLAN.md` foram superados; medido em 02/12: ~234 MB de working set, host + WebView2, então a meta de RAM segue "a rever" abaixo); nada atualiza com o notch fechado além do necessário; pausa total no Modo Jogo

## Módulos desejados (prioridade)
1. **Claude Code** — sessões, estado, resumo, aviso (mini agente), idealmente aprovar/negar permissão pelo notch
2. **Mídia** — Spotify + navegador (Kick/YouTube), capa, controles; ícone do app quando não há capa (nada de letra)
3. **Controles do note** — modos Avell (Office/Game/Turbo), brilho, volume, Wi-Fi, Bluetooth, Modo Jogo
4. **Sistema** — CPU, RAM, GPU, temperatura, bateria
5. **Configurações** — o que fechar no Modo Jogo, módulos ligados, aparência
6. Futuro: GitHub (`gh`), FACEIT/CS2, Discord, agenda, timer/pomodoro, clipboard, notas rápidas, celular (KDE Connect)

## Visual
- Gustavo quer: "pica e moderno", cor **não tão preta**, **borda bonita**, notch **pequeno e calmo** fechado, status rápido (música, Claude)
- **Referência principal: TwoCode** (twocode.nl, vídeo em `Downloads\robo-demo.mp4`), "Dynamic Island" para Windows com mascote:
  - Fechado: pílula preta mínima colada no topo, só o mascote; **brilho da borda na cor do estado** (laranja trabalhando, verde pronto, azul parado)
  - Pedido de permissão: a pílula vira barra larga `Allow: git push origin main?` com botões Allow/Deny
  - Aberto: barra de ícones + grade de cards: card grande do Claude (projeto, ação atual, **diff ao vivo**, "Done" + resumo, 1/2 sessões), cards de Spotify, timer de foco, relógio, configurações
  - Mascote com humores (feliz, curioso, focado, piscando, sono, tonto) que reage ao estado
  - ⚠️ O mascote deles (Robo) é personagem deles → o nosso é **próprio** (bichinho escuro com orelhas, olhos e contorno na cor do humor)
- Também citado: NotchiDex (gato em pixel art no notch) — "notchpixel" não foi achado, confirmar link com o Gustavo

## Status (02/12/2026) — Fase 1 (prova de conceito) ✅
`notch2/`: host `host/notch2.ps1` (PowerShell + WPF + WebView2) + interface `ui/` (React 19 + Vite 8 + Tailwind 4 + Motion).
- SAC deixou rodar: DLLs do WebView2 SDK assinadas pela Microsoft; binários nativos do Vite 8 (rolldown) e Tailwind 4 (oxide) também
- Transparência por pixel: `DwmEnableBlurBehindWindow` com região vazia + `AllowsTransparency=False` (AllowsTransparency quebra o WebView2)
- Cliques atravessam: `SetWindowRgn` com o retângulo que a interface informa (`bounds`); cresce antes de abrir, encolhe no fim da animação
- Ponte JSON: `ready/hello`, `ping/pong` (~25 ms), `stats`, `panel`, `quit`
- Medido parado (fechado): **CPU 0,12%** do note; RAM ~160 MB host + ~280 MB WebView2 (working set). Meta de 200 MB não é realista com WebView2 → rever meta (a meta atual segue 200 MB; a do `PLAN.md`, 150 MB, foi superada)
- Tela é **240 Hz**: animação em loop = 240 quadros/s. Regra: fechado não anima em loop (piscada do mascote é JS, ~150 ms)

## Status (02/12/2026) — Fase 2 (módulo Claude Code) ✅ (falta o Gustavo testar com sessão real)
- `notch/claude/hook.js` reescrito (compatível com o v0.6): grava atividade atual (arquivo, comando, **diff do Edit/Write**), prompt, início/fim do turno; escrita atômica (.tmp + rename)
- Hooks instalados por `instalar-hooks.js`: SessionStart, UserPromptSubmit, **PreToolUse (async)**, PostToolUse, **PermissionRequest (timeout 600 s)**, Notification (ignora `idle_prompt`), Stop (usa `last_assistant_message`), SessionEnd
- **Permitir/Negar pelo notch:** hook grava `claude/pedidos/<id>.json` e espera `claude/respostas/<id>.json` (até 5 min)
  - Só espera se o Notch 2.0 estiver aberto (`%LOCALAPPDATA%\gustavo-notch\notch2.vivo`, batimento a cada 5 s); senão segue o fluxo normal
  - Botão "terminal" ou sessão andando por fora (respondeu no terminal) = hook sai sem decidir → Claude pergunta normalmente
  - Testado de ponta a ponta: clique → host → hook → `{"decision":{"behavior":"allow"}}`
- Interface: fechado (mascote + hora, brilho na cor do estado) | **barra de permissão** (aparece sozinha) | **aviso "terminou"** (7 s, com resumo) | painel aberto (card do Claude com diff ao vivo, várias sessões 1/2, relógio, mascote)
- Clique no card do Claude = traz a janela do VS Code do projeto para frente
- WebView2 às vezes perde o "mouse saiu" quando o cursor sai rápido → host confere o cursor a cada 150 ms com o painel aberto
- Parado: CPU **0,02%**; leitura dos arquivos dos hooks a cada 400 ms só compara nome + data (lê só quando muda)
- ⚠️ A doc não diz se o diálogo do terminal aparece enquanto o hook `PermissionRequest` espera → confirmar no teste real

## Status (02/12/2026) — Fase 3 (mídia) ✅ (testado pelo Gustavo)
- Host lê as sessões de mídia do Windows (WinRT) a cada 1,5 s e só manda para a interface quando algo muda (até 3 sessões, tocando primeiro)
- Capa: lida por reflexão (`AsStreamForRead`), porque no PowerShell 5.1 o stream chega como `__ComObject` cru (era o bug de capa do v0.6)
- Sem capa → ícone do app (extraído do exe em 256 px); sem nenhum dos dois → ícone de música. Imagens vão uma vez só, por chave
- Painel: card de mídia com capa inteira (sem cortar), título em até 2 linhas, artista · app, barra de progresso (ou "Ao vivo / sem tempo"), anterior/tocar/próxima, "1/2" para trocar de mídia
- Clique no card = traz o app para frente (Spotify na bandeja abre pelo `spotify:`)
- Fechado com algo tocando: mini capa/ícone ao lado da hora (pílula 176 px)
- Parado: CPU **0,04%** com live do Opera GX tocando
- Medir CPU: esperar uns 30 s depois de abrir/passar o mouse (senão entra a inicialização/animação na conta); para ver o que o renderer faz, `--remote-debugging-port` só em localhost + `Performance.getMetrics` via CDP

## Status (02/12/2026) — Fase 4 (controles + sistema) ✅ (testado pelo Gustavo)
- Painel aberto com abas: **Agora** (Claude, mídia, relógio, mascote) | **Note** (controles e sistema). Avisos do Claude sempre abrem na aba Agora
- Controles: brilho e volume em barras de arrastar (clique, arrasto, rodinha ou setas; ícone do volume = mudo), Wi-Fi (mostra a rede), Bluetooth, Modo Jogo, modo Avell (Office / Balance / Turbo)
- Sistema: CPU, RAM, GPU (uso + temperatura), VRAM, bateria (na tomada / carregando) + atalhos (Avell, Configurações, Gerenciador de Tarefas, Captura, Bloquear)
- Host só lê com a aba Note na tela (mensagem `deviceWatch`), a cada 2 s; brilho e nome do Wi-Fi a cada 6 s (são lentos: ~150 ms)
- Volume pelo **Core Audio** (Add-Type em memória): valor real e mudo, sem o aviso do Windows na tela (o v0.6 usava teclas de mídia)
- CPU por `GetSystemTimes` (o contador de desempenho do v0.6 leva **5,4 s** para iniciar e travaria a janela); RAM e bateria também por P/Invoke
- `nvidia-smi` roda sem travar: dispara numa leitura e lê o resultado na seguinte
- Modo Avell e Modo Jogo rodam os scripts de `scripts/` (o app da Avell abre por uns segundos para trocar); `avell-modo.ps1` agora grava o modo atual em `%LOCALAPPDATA%\gustavo-notch\avell-modo.txt`
- Atalhos e scripts: a interface só manda nomes; o host confere numa lista fixa (nada de comando livre)
- Parado (fechado): CPU **0,01%**, nenhum `nvidia-smi` sobrando

## Status (02/12/2026) — Fase 5 (Modo Jogo + iniciar com o Windows) ✅ (falta o Gustavo testar)
- **Config do Modo Jogo no notch:** engrenagem no botão "Modo Jogo" (aba Note) → lista dos apps abertos com ícone e chave "fechar ao jogar"
  - Apps com janela vão para `fecharApps` (fecha educadamente); Docker, OneDrive, Teams, Epic e Opera Assistant (sem janela) vão para `encerrarSegundoPlano`
  - Apps já marcados aparecem mesmo fechados ("não está aberto"); chaves "Avell em Turbo" e "Desligar o WSL"
  - Protegidos nem aparecem (Steam, CS2, Discord, FACEIT, Gamers Club, anti-cheats, Spotify, Razer, NVIDIA, Avell, Windows, terminais); o host confere os nomes antes de gravar
  - Salva na hora em `config.json` (indentação de 2 espaços, mantém outras seções)
- **Durante o Modo Jogo:** sem barra de permissão e sem aviso de "terminou"; notch fechado mostra um controle verde no lugar do mascote
  - `hook.js` não espera clique no notch com `modo-jogo.ativo` presente → o pedido fica no terminal
- **Tela cheia (jogo, vídeo):** o notch some (`SHQueryUserNotificationState`, checado a cada 1 s) e volta quando sai da tela cheia
- **Inicia com o Windows:** `scripts/iniciar-com-windows.ps1` agora cria o atalho `Notch.lnk` (pasta Inicializar) para o Notch 2.0; `-Remover` desfaz
- Scripts do host com BOM UTF-8 (o PowerShell 5.1 lê UTF-8 sem BOM como ANSI e estraga os acentos)

## Status (02/12/2026) — Limite do Claude no notch ✅ (falta acontecer de verdade para confirmar o texto)
- Hook novo **`StopFailure`** (o Claude Code dispara no lugar do `Stop` quando um erro da API encerra o turno)
  - `error: "rate_limit"` → grava `%LOCALAPPDATA%\gustavo-notch\claude-limite.json` com o horário de volta tirado do aviso ("resets 5pm" → 17:00; "resets Aug 8" fica como texto)
  - Outros erros (overloaded, server_error…) só fecham o turno da sessão com "Erro da API (…)" (antes ela ficava "trabalhando" até sumir)
  - O arquivo some sozinho quando a API volta a responder (`PostToolUse` / `Stop` de qualquer sessão) ou quando passa do horário (sem horário: 5 h)
- Notch fechado: mascote **Cansado** (vermelho) + chip ⏳ com o horário de volta ("17h", "amanhã 9h"); painel: faixa "Limite de uso acabou · volta às 17h" no card do Claude
- Prompt mostrado no card sem as tags que o Claude Code põe (ex.: `<pasted_content>`)

## Status (02/12/2026) — Perguntas do Claude no notch ✅ (confirmado numa pergunta real)
- Quando o Claude usa o **AskUserQuestion**, o notch mostra a pergunta com as opções para clicar (uma pergunta por vez; múltipla escolha tem "Enviar"). No painel aberto aparece no card do Claude, em chips
- O hook manda `perguntas[]` no pedido; o notch responde `{ decisao: responder, respostas: { <pergunta>: <rótulo> } }` e o hook libera a ferramenta com `updatedInput.answers` (múltipla: rótulos separados por ", ")
- Resposta que não bate com as opções do pedido é ignorada → a pergunta continua no terminal. Botão de terminal (⌨) devolve só aquela pergunta para o terminal
- Em **modo auto** o Claude Code aprova as ferramentas sozinho: não chega pedido de permissão no notch (nada a ver com o botão de terminal). A pergunta (AskUserQuestion) chega mesmo assim
- Corrigido: o pedido morria em 250 ms porque o `PreToolUse` (roda em segundo plano) gravava "trabalhando" depois dele e o hook achava que já tinham respondido no terminal. Agora o hook olha o marcador `claude\<sessao>.passo`, que só PostToolUse / Stop / StopFailure / prompt novo atualizam
- Hooks estavam duplicados no `settings.json` (`c:/` e `C:/`): o instalador agora compara o caminho sem diferenciar maiúsculas
- Log dos pedidos de permissão em `%LOCALAPPDATA%\gustavo-notch\hook.log` (recomeça ao passar de 100 KB)

## Status (02/12/2026) — Menu do botão direito ✅
- Botão direito (mouse ou touchpad) **não fecha mais** o notch: abre um menu rápido com Modo Jogo (liga/desliga), Note (painel na aba Note), Recarregar e Fechar notch
- Menu some com Esc, saindo com o mouse ou com outro clique direito; pedido/pergunta do Claude tem prioridade sobre ele

## Como rodar
```powershell
cd notch2\ui; npm install; npm run build                                   # interface -> ui\dist
powershell -ExecutionPolicy Bypass -File notch2\host\baixar-webview2.ps1    # só na 1ª vez (DLLs -> host\lib)
conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch2\host\notch2.ps1   # sem janela de terminal
```
Desenvolvimento com recarga ao vivo: `npm run dev` em `notch2\ui` + host com `-Dev` (e `-DevTools` para inspecionar).

## Status (02/12/2026) — A. Performance ✅
| Parado, fechado | Antes | Depois |
| :--- | :--- | :--- |
| CPU (host + WebView2) | 0,83% de 1 núcleo (0,04% da CPU) | 0,47% de 1 núcleo (0,02% da CPU) |
| CPU só do host | 0,73% | 0,26% |
| RAM (working set) | ~430 MB (host 214 + WebView2 215) | ~234 MB (host 64 + WebView2 170) |
- O custo do host era **acordar o PowerShell** (~1 ms por tique, ~5 tiques/s), não o trabalho em si
- Vigias em C# (`Notch2.FolderWatch` e `Notch2.StateWatch`, compilados em memória): o Windows avisa quando `claude\` ou o aviso de limite mudam; uma thread de fundo confere tela cheia (janela maximizada não conta) e Modo Jogo a cada 1 s e grava o batimento a cada 5 s. O PowerShell só é chamado quando algo muda (`Dispatcher.BeginInvoke`). Releitura de segurança do Claude a cada 15 s
- Mídia a cada 3 s com o notch fechado (1,5 s aberto)
- Host devolve memória ao Windows (GC + `SetProcessWorkingSetSize`) 3 s depois de fechar o painel
- WebView2 sem atualização de componentes, rede de fundo, sync, extensões, tradutor e autofill

## Status (02/12/2026) — B. Ajustes ✅
- Botão direito → **Ajustes**: cada mudança salva na hora na seção `notch` do `config.json` (sem a seção = padrão: Médio, Fixo, tudo ligado menos CPU/RAM)
- **Tamanho** Pequeno/Médio/Grande (85/100/115%): zoom do WebView2 + janela e área clicável escaladas junto
- **Exibição**: Fixo (sempre visível) ou Dinâmico (vira um tracinho quando o Claude está parado, sem Modo Jogo e sem limite; volta ao passar o mouse)
- **Notch fechado mostra**: mascote, hora, capa da música, aviso de limite e chip de CPU/RAM (leitura a cada 3 s, só quando ligado). A largura do notch fechado acompanha o que está ligado

## Status (02/12/2026) — C. Mover e arrastar ✅
- Apertar e arrastar o notch (em qualquer parte que não seja botão/controle; menos de 6 px é clique): o host segue o cursor até soltar o botão
- Perto do topo (< 60 DIPs) desliza grudado na borda; mais para baixo vira **ilha flutuante** (cantos redondos em volta, sem as curvas do topo)
- Solto no topo perto do centro volta a ser "centralizado"; senão a posição fica em `notch.posicao` do `config.json`
- Botão direito → **Voltar pro centro** (só aparece quando o notch saiu do centro)
- Perto da borda da tela a janela para e o notch anda dentro dela: o painel aberto continua inteiro na tela
- Ilha na metade de baixo da tela abre o painel **para cima** (notch no pé da janela): dá para pôr a ilha em qualquer altura
- Junto: hora com **segundos** (item "Segundos na hora"; só o relógio redesenha a cada segundo) e notch fechado do tamanho exato do conteúdo (sem o vão no meio)

## Status (02/12/2026) — D. Fila de prompts ✅
- Aba **Fila** no painel: digita o prompt (Enter adiciona, Shift+Enter quebra linha) ou **Colar** o que estiver copiado; subir e tirar da fila
- Clicar num item copia o texto, tira da fila e traz o VS Code da sessão mais recente para frente (é só Ctrl+V e Enter)
- Quando o Claude termina e tem prompt na fila, o aviso mostra **Próximo: …** com o botão **Copiar e ir** (copia e foca o VS Code daquela sessão); o aviso fica 20 s e passar o mouse não abre o painel por cima dele
- Fila salva só nesta máquina: `%LOCALAPPDATA%\gustavo-notch\fila.json` (fora do repositório)
- Teclado: a janela do notch só pega o foco enquanto o campo está ativo (tira o NOACTIVATE e volta ao sair); Esc fecha e devolve o foco ao app de antes; digitando, o painel não fecha quando o mouse sai

## Status (02/12/2026) — E. FPS ✅ (falta a partida real de CS2, em casa)
- `notch2/host/fps.cs`: medidor por eventos do Windows (ETW, sessão `GustavoNotchFps`), compilado em memória; conta os `Present` do DXGI (DirectX 10/11/12) e do D3D9 do processo alvo. Jogo em Vulkan/OpenGL puro não aparece
- Permissão: `scripts/fps-permissao.ps1` (admin, uma vez) põe o usuário no grupo "Usuários de log de desempenho"; vale depois de sair e entrar no Windows. Sem ela o host só registra "FPS: sem permissão" no log
- **Resumo da partida**: entrou em tela cheia com um app que não é navegador/player → mede; ao sair (partida ≥ 60 s) o notch mostra média, 1% low e temperatura máxima da GPU (nvidia-smi a cada 10 s)
- **FPS ao vivo** no notch fechado só no Modo Jogo com o jogo em janela (item "FPS" dos Ajustes). Em tela cheia o notch continua escondido: nada por cima do jogo (não atrapalha o independent flip)
- A sessão de eventos só fica aberta quando precisa (tela cheia ou Modo Jogo com FPS ligado)

## Status (02/12/2026) — Extras ✅
- **Som do Claude** (Ajustes): som do Windows quando o Claude termina, pede permissão/pergunta ou o foco acaba; mudo no Modo Jogo
- **Fila no notch fechado**: número de prompts na fila (item "Fila")
- **Timer de foco**: botão direito → Foco 25/50 min (duração nos Ajustes); contagem em amarelo no notch fechado; ao acabar, aviso com "+5 min" e som. Sobrevive a "Recarregar"
- Menu do botão direito: Recarregar e Fechar viraram só ícone; avisos com botão (foco, resumo, "Copiar e ir") não abrem o painel ao passar o mouse

## Status (02/12/2026) — F. Central do note ✅ (F4 falta o Gustavo testar)
- **F1 Som** ✅: aba Note → botão ao lado do volume. Saídas e microfones (padrão com ✓, clique troca para todos os usos), mudo do microfone, volume geral e volume/mudo por app com o ícone do app (sons do sistema por último). `notch2/host/audio.cs` (Core Audio + `IPolicyConfig`), leitura a cada 1,5 s só com a tela aberta
- **F2 Rede** ✅: aba Note → seta no botão do Wi-Fi. Cabo (velocidade do link e aviso de link lento), Wi-Fi, Tailscale, ping da internet e do roteador, redes salvas com um clique (`netsh wlan connect`)
- **F3 Teclado e Agenda** ✅: botão US/ABNT nos atalhos da aba Note; agenda ao clicar no relógio da aba Agora (Google Agenda pelo link iCal secreto em `%LOCALAPPDATA%`, feriados nacionais, próximo evento no relógio)
- **F4 Aba Apps** ✅: busca nos apps do Menu Iniciar (`Get-StartApps`, Enter abre por `shell:AppsFolder`), fixados (`%LOCALAPPDATA%gustavo-notchapps.json`) e janelas abertas (clique traz para frente). Ícones reais pelo `IShellItemImageFactory` (`notch2/host/apps.cs`)

## Status (02/12/2026) — H. Bateria dos acessórios ✅ (falta o Gustavo testar)
- Aba Note: um chip por acessório sem fio ligado (ícone, barrinha, %, raio quando carrega; vermelho abaixo de 15%). Aviso no notch com som quando algum fica baixo
- `notch2/host/battery.cs` lê pelo HID em segundo plano (a cada 2 min; aba Note aberta lê de novo se tiver mais de 30 s), só pedidos de leitura:
  - Razer mouse/teclado: relatório de 90 bytes do OpenRazer (classe 0x07, 0x80 nível 0-255, 0x84 carregando)
  - Razer fone (Barracuda X 2.4 `0550`, BlackShark V2 Pro `0555/0556`): protocolo "PA" (report 0x02, 0xE1 acorda, 0x21 nível 0-100, 0x2A carregando)
  - GameSir Nova (receptor `1098`, cabo `100F`): report 00 01 01 na interface FF7A, byte 18 da resposta = nível (0xFF = carregando). Controle desligado: o receptor vira `2106` e sai da lista
  - **Bluetooth (qualquer marca)**: nível que o Windows já guarda (propriedade `{104EA319-…} 2`, o mesmo de Configurações → Bluetooth), lido do aparelho conectado (`{83DA6326-…} 15`) ou de um filho dele (Hands-Free, serviço GATT). Nada é enviado ao aparelho. Tipo pela classe do aparelho (áudio = fone; periférico = mouse/teclado) ou pelos serviços. Sem "carregando" (o Windows não informa). Testado no ThinkPad com REDMI Buds 8 Lite
  - **Mouse USB sem leitura de bateria** (receptor 2.4 GHz genérico, ex.: `3839:6856` "2.4G Wireless Receiver", ou mouse com fio): chip "conectado", sem barrinha (`hasBattery: false`). Só coleção mouse (1/2) com pai USB (`CM_Get_Parent`): touchpad I2C e TrackPoint ficam de fora. "Conectado" = receptor no USB (ele não diz se o mouse está ligado). Sumiu = some na hora (sem a leitura extra de folga)
- Aparelho que falha uma leitura (mouse parado dormindo) fica com o último valor por mais uma; depois some

## Status (02/12/2026) — G. Portável ✅ (falta instalar no ThinkPad)
- `scripts/instalar-notch.ps1` instala tudo sem admin (com `-Verificar` só confere); guia em `notch2/INSTALAR.md`
- O que não existe na máquina some: app da Avell → modo de energia do Windows; sem NVIDIA → sem GPU/VRAM; acessórios só aparecem se conectados
- Config em `%LOCALAPPDATA%\gustavo-notch\config.json` (fora do repo); máquina nova começa limpa
- ✅ Tela nos Ajustes para ligar/desligar módulos (Claude, agenda, apps, acessórios): feita como **Ajustes › Módulos** na AI-2 (07/12, `note-setup #3`; 10 módulos)

## Status (03/12/2026) — Sem terminal e abertura mais leve ✅ (falta o Gustavo sentir no ThinkPad)
- **Sem janela de terminal:** tudo que abre PowerShell (atalho de inicialização/Menu Iniciar, instalador, reinício por troca de monitor, scripts do Modo Jogo) passa pelo `conhost.exe --headless`. Com o Windows Terminal como terminal padrão, o `-WindowStyle Hidden` sozinho pode abrir a janela dele
- **Abertura do painel** (medido no ThinkPad, Ryzen 7735HS com GPU integrada): host responde em 1–3 ms e a thread da interface fica em 60 qps; o custo era de desenho:
  - WebView2 fica sempre em memória **Normal** (o nível Low com o notch fechado descartava o que já estava desenhado; a abertura seguinte redesenhava tudo)
  - Conteúdo entra só com opacidade + escala (sem `filter: blur` animado, que a GPU integrada recalculava a cada quadro)
  - Painel aberto nasce no tamanho final, centrado: a caixa cresce por cima dele sem refazer o layout dos cards a cada quadro
  - Primeira abertura depois de iniciar ainda monta o painel (~40 ms); as seguintes ~10 ms
- Bateria do mouse genérico 2.4 GHz (`3839:6856`): o layout de relatórios parece o do protocolo Sinowealth (libratbag), mas o comando de leitura `0x01` não teve eco → protocolo não confirmado, sem nível de bateria; aparece como "conectado" (seção H)

## Status (04/12/2026) — I. Notch no lugar da barra ✅ (commitado sem o Gustavo testar; roteiro de teste abaixo)
- Esconder a barra: `ABM_SETSTATE` com ocultar automaticamente + faixa topmost/NOACTIVATE de 4 px lógicos por barra (principal e do monitor externo). `ShowWindow(SW_HIDE)` na barra é ignorado no build 26300
- Original em `barra.json` antes de mudar; restaura ao desligar, ao fechar e no próximo início se sobrou de uma queda. Explorer reiniciado (`TaskbarCreated`) reaplica; timer de 2 s reafirma o topmost
- Win abre o Iniciar e a barra aparece junto (some depois); Win+N e Win+A funcionam sem ela
- Teste: ligar → mouse na borda (não sobe) → Win/Win+N/Win+A e os 3 botões da aba Apps → "Colocar como barra" → vídeo em tela cheia (faixas somem) → desligar (volta) → ligar e fechar o notch (volta)

## Status (04/12/2026) — J. Segundo plano e inicialização ✅ (commitado sem o Gustavo testar)
- Leitura só com a tela aberta (timer de 3 s; CPU por duas amostras via `NtQuerySystemInformation` em segundo plano)
- Bandeja (ícones perto do relógio): só dá para listar abrindo o "^" e o menu do botão direito não sai pela UI Automation → não implementado
- Teste: abrir a tela → desligar e religar um item (ex.: Steam) e conferir em Configurações → Apps → Inicialização → Encerrar a Calculadora → conferir escudo em VS Code, Node, Discord

## Status (04/12/2026) — N1. Bluetooth e Docker ✅ (commitado sem o Gustavo testar)
- Bluetooth: pareados vêm do `battery.cs` (uma varredura só, também usada nos acessórios); bateria só com o aparelho conectado (o Windows apaga ao desconectar)
- Conectar/desconectar: só aparelho de som (`KSPROPERTY_ONESHOT_RECONNECT/DISCONNECT`, sem documentação pública); mouse/teclado/controle não têm API sem admin
- Docker: `docker` CLI com tempo máximo (trava com o engine parado); URL só `localhost`/`127.0.0.1` com porta publicada pelo próprio container, validada de novo no host
- Teste: ligar o Bluetooth → tela Bluetooth → conectar/desconectar um fone → abrir o Docker Desktop → tela Docker → abrir um container web e os logs

## Status (04/12/2026) — K. Perguntas do Claude Desktop ✅ (commitado sem o Gustavo testar)
- Leitura por UI Automation só com o app aberto; sem mexer no app (a VM é só do Cowork; a aba Code roda local e dispara os hooks)
- Teste: no Claude Desktop, pedir algo que gere pergunta com opções → conferir o cartão no notch → responder com "Responder no app" desligado (abre o app) e ligado (clica a opção)

## Status (04/12/2026) — O. Agendas e avisos ✅ (commitado sem o Gustavo testar)
- Bloco AGENDA saiu do `notch2.ps1` para `agenda.ps1`; o "colar link" antigo virou o gerenciador de agendas
- Avisos guardados no localStorage do WebView2 (sobrevivem ao reinício); formato pronto para e-mail depois
- Teste: conferir que a agenda antiga migrou → adicionar uma segunda (Outlook ou outra Google) → criar evento com link do Meet daqui a 11 min → aviso aos 10 e aos 2 → "Entrar na call" → repetir no Modo Jogo (só o sino)

## Status (04/12/2026) — L. Fila direcionada por sessão ✅ (commitado sem o Gustavo testar)
- Pergunta pelo mesmo caminho do PermissionRequest (`pedidos`/`respostas`); item reservado com rename atômico, nunca oferecido duas vezes
- Durante a pergunta o terminal daquela sessão fica parado até a resposta ou 90 s (`FILA_ESPERA_MS` no hook)
- Teste: duas sessões A e B → itens nas seções → A termina → Sim (continua com o item) → Não no próximo (para) → deixar sem resposta (90 s) → fechar B (itens viram "qualquer" e vão para A) → Modo Jogo ou opção desligada (não pergunta)

## Status (04/12/2026) — P. Multi-monitor ✅ (commitado sem o Gustavo testar; notch vertical nas laterais fica para outra fase)
- Host continua "System DPI aware": na tela de escala diferente da principal o Windows estica a janela (pode ficar meio borrado). Nitidez por monitor exigiria WPF/WebView2 "por monitor"
- Notch vertical: falta eixo lateral no `Move-NotchTo`, variante vertical do notch fechado e dos avisos e `SetWindowRgn` na vertical
- Teste: menu → "Outra tela" (vai para o note) → arrastar de volta ao AOC → cada tela guarda o lugar → "Colocar como barra" no note → vídeo em tela cheia no AOC (notch no note continua) → desconectar/reconectar o AOC

## Status (04/12/2026) — Reabrir pelo Menu Iniciar ✅ (testado no ThinkPad)
- **Problema (ThinkPad + LG FULL HD acima do note):** o notch sumiu sem troca de tela. Processo e WebView2 vivos, sem falha nem dump, janela visível, topmost e com região, mas nada desenhado. Estava no LG (escala 100%, principal 125%) desde "Outra tela". **Causa não encontrada**
- O "Notch" do Menu Iniciar não ajudava: o host via o mutex ocupado e saía
- **Agora:** host com `-Reabrir` grava `%LOCALAPPDATA%\gustavo-notch\reabrir.pedido`; a instância aberta vigia esse arquivo (`FolderWatch`) e fecha pelo caminho normal (devolve a barra, para o FPS). Sem resposta em 15 s: encerra à força e segue pelo mutex abandonado
  - Menu Iniciar e instalador usam `-Reabrir`; o atalho de inicialização com o Windows não (aberto = não faz nada)
- Testado: instância travada (força em 15 s, ~27 s até aparecer), instância normal (fecha na hora, ~10 s), notch fechado (só abre, ~8 s), atalho de inicialização com o notch aberto (não mexe)
- Se voltar a sumir: anotar o horário e a tela; ver no `notch2.log` se houve "Telas mudaram" ou "Processo do WebView2 falhou" antes

## Status (04/12/2026) — M. Mascote Neko ✅ (commitado sem o Gustavo testar)
- Sem animação em loop: acessórios entram uma vez (260 ms), sombras deslizam (300 ms)
- Limite acabou agora é "Bravo"; "Cansado" = perto do limite (status line com `rate_limits`, conta Pro/Max)
- Teste: sessão trabalhando (óculos) → com Spotify (fone) → 2–3 sessões (sombras) → computer use (mouse) → `claude-uso.json` à mão com 85% (cansado) → `claude-limite.json` à mão (bravo)

## Status (04/12/2026) — Escala por tela ✅ (testado no Avell: note 150% + AOC 100%)
- Host Per-Monitor V2: notch nítido nas duas telas; "Outra tela" ida e volta sem borda branca (ajusta a posição em menos de 1 s); barra escondida com o notch na tela do note: notch continua visível
- Falta conferir no ThinkPad (LG 100% + note 125%), onde o notch sumia

## Status (04/12/2026) — R a V: Ajustes em abas, Neko, uso da IA e agentes ✅ (orquestrador + planejador Opus + executores Sonnet)
- R: Ajustes em abas (Geral · Fechado · Claude · Neko · Uso da IA). T: humores, cores e brilho do Neko (testado no notch real)
- U + V: hook registra os subagentes (hooks novos instalados em 04/12) e a aba Agentes mostra a árvore; testado com a própria onda de executores
- S: status line instalada; **no painel do VS Code ela não roda** (sem leitura). No painel o uso só chega com uma sessão no terminal. Sem outra fonte documentada (doc: statusline, vs-code, monitoring, hooks)
- Plano completo e Linux (Tauri + WebKitGTK + layer-shell; FACEIT/Gamers Club não rodam no Linux): no relatório do planejador; sugestões pendentes: saúde da integração do Claude, alerta de contexto do orquestrador, portabilidade, resumo da onda

## Status (04/12/2026) — AA a AJ: usabilidade, notch como barra, instalador e preparo pro Linux (em andamento)
- Ondas: AA (base) → AE/AF (dock), AB (saúde do Claude + uso sem leitura), AG (Wi-Fi completo + Docker por compose), AC (`Notch.cmd` instalar/atualizar/desinstalar + vigia + interface no Releases), AD (busca nos Ajustes), AH (polimento) → AI (Linux: transporte, contratos, capacidades, módulos) → AJ (host em camadas)
- Decisões: barra liga por 1 clique e reserva espaço; dinâmico na base = só o Neko; liberado ligar `claudeCode.useTerminal`, `git pull` pelo Sobre, senha de Wi-Fi no notch e vigia
- AA ✅: Ajustes com coluna lateral (Geral · Barra · Fechado · Claude · Neko · Uso da IA · Módulos · Sobre), engrenagem no cabeçalho (⏻ foi pro menu e Sobre), opção "Painel: passar/clicar", config `abrirPainel`/`dock`/`modulos`, contratos e encaixes das fases seguintes, `NOTCH_DATA_DIR`
- AE + AF ✅: dock na base testado no Avell (reserva de 50 px, menu do app). Falta o Gustavo: abrir/fechar apps, clique foca/minimiza, tela cheia, Modo Jogo, dinâmico (só o Neko), Outra tela, fechar o notch devolve a barra
- AB ✅: "Uso: sem leitura" + diagnóstico e card Integração (testado: diagnóstico "sessões no painel"). Falta o Gustavo: Copiar ajuste / Ligar para mim e abrir `claude` no terminal integrado pra ver o chip com barras
- AG ✅ (sem teste real: Wi-Fi do Avell desligado). Falta o Gustavo: Buscar, hotspot do celular com senha certa e errada, Esquecer, Localização desligada, compose de 2 containers
- Dock agrupa janela de processo auxiliar no app do pai (Steam/steamwebhelper), testado
- AH ✅: polimento (blocos da aba Note com ›, ajuda legível, foco visível, card do Claude e de mídia vazios)
- AD ✅: busca nos Ajustes (testada no Avell com "barra")
- AC ✅: `Notch.cmd` instalado no Avell (4 atalhos) e vigia testado. Falta: ThinkPad (clonar → Notch.cmd → 1) e publicar a 1ª release pra testar a interface pronta sem Node
- Dock sem a navegação do Windows (05/12, esperando teste, não commitado): ⊞ abre a aba Apps, status abre a aba Note, sino abre os avisos do notch; apps da Store sem AUMID na janela (ex.: Claude) casam pelo pacote do caminho
- AK+AL ✅ (tecla Win, testada, vem desligada em Ajustes › Teclado), AM ✅ (Segundo plano, canto da área de trabalho, menu Windows), dock com abertos primeiro e rolagem, uso pelo cache do Claude Code (`~/.claude.json`, vale pro Desktop). O Claude Desktop (aba Code) roda local e dispara os hooks; só a status line não roda. A VM é só do Cowork
- Sessões do Claude Desktop ✅: origem `desktop` (rótulo e ícone), foco no app pelo card/pergunta/fila, espelho `desk-…` escondido (comparação por rótulos; se o texto da tela não bater, duplica como antes)
- Uso pelo histórico do Claude Desktop ✅ (complemento; testado: "via Claude Desktop · há X min")
- AI (contratos, módulos e capacidades): **AI-1** ✅ 07/12 (sessão `note-setup #2`): `notch2/CONTRATOS.md`, `ui/src/contracts/` (`messages.ts`, `files.ts`), `lib/transport.ts` (único lugar que fala com o WebView2), `notch/claude/dados.js` (pasta de dados por sistema, `NOTCH_DATA_DIR` vence), testes do hook (`npm run check:hooks` e `test:hooks`, 65) e preview headless em `notch2/ui/tools/`. **AI-2** ✅ 07/12 (sessão `note-setup #3`): Ajustes › Módulos com 10 módulos (`modules.ps1`), capacidades `winKey` e `tray`, módulo desligado para o vigia/timer e a interface esconde as telas; Apps desligado → Win, Win+S, Win+B e ⊞ voltam para o Windows (`Decider.MapWin`); Claude desligado → `notch2.vivo` some (`StateWatch.BeatOn`) e o pedido vai para o terminal. Teste: `notch2/host/testes/capacidades-modulos.test.ps1`.
- **CPU no modo Dock (resolvido pela #6, 07/12: ~2,4% parado com Dock e reserva; histórico abaixo):** com Dock e reserva ligados, o host fica em ~13% de um núcleo no ThinkPad, constante (~120 ms por segundo na thread da interface), com o host de antes e de depois da AI-2. No modo notch eram ~2,6%. Medido: `Get-DockStatus` ~181 ms a cada 5 s e `Update-Dock` ~157 ms mesmo sem mudança (`New-DockStartIndex` refeito toda vez); o resto (~9%) sem causa achada. Vai na sessão `note-setup #6`, junto com o clique no app minimizado que pisca e mostra a barra do Windows e o painel que reabre por cima de tudo. AJ (dividir o `notch2.ps1`): ✅ 07/12 (sessão `note-setup #1`): entrada de 301 linhas + 14 módulos + `native.cs`/`watchers.cs`/`system.cs`; `host-lint.ps1` e `host-snapshot.ps1` em `notch2/host/testes/`. Ordem das próximas: "Roteiro e perguntas pendentes" abaixo
- Ideias em aberto (04/12; **todas feitas, conferido em 16/12**): ✅ Neko novo (N1 a N5, 07 e 08/12); ✅ tecla Win abrir a aba Apps (tecla Win do notch, desligada por padrão; Apps desligado devolve a Win ao Windows); ✅ destino do `^` da bandeja e do canto da área de trabalho (AM e "Bandeja › Menu e fechar app"); ✅ 1ª release `v0.5.0` (08/12) e `v0.5.1` (10/12)
- Retomada detalhada (privada): nota `sessoes/2026-12-05-notch-retomada.md` no cérebro

## Status (10/12/2026) — Dock: prévia das janelas, miniaturas e selos por app (em andamento)
Plano completo: `docs/planos/dock-previa-miniaturas-selos.md` (formato do cartão, contratos, testes e perguntas já respondidas pelas recomendações).
- **F1 prévia das janelas** ✅ (sessão `note-setup #25`, `c090d81`): cartão com a lista de janelas ao parar o mouse 0,45 s num app do dock; clicar traz a janela, × fecha direto. Só interface
- **F3 selos por número no título** ✅ (sessão `note-setup #26`, `c9197ef`): `(3) Discord` e `Caixa de entrada (5)` viram selo no ícone e na prévia. Só interface. Falta: app na bandeja sem janela (Discord, WhatsApp fechados) e só a aba ativa do navegador
- **S0 teste do DWM** ✅: go para miniatura ao vivo do DWM (aparece por cima do WebView2, exata em 100% e 150%); **não é recortada pela região da janela**, então sai antes de qualquer mudança de região. Falta conferir a janela minimizada a 150% no notch real
- **F2 miniaturas ao vivo** ✅ (sessão `note-setup #27`, `cee0d4d`, commitada antes de o Gustavo testar com janelas reais): blocos lado a lado de 1 a 4 janelas, interruptor em Ajustes › Modo, capacidade `dockThumbs` (falsa no Linux), nada em disco nem em log
- **F4 teste das notificações reais do Windows** ✅ (feito pela orquestradora com o Gustavo na frente, só números): **go para a F5**. Dá para ler os toasts pendentes por app direto do `wpndatabase.db` (só leitura, sem tocar no `Payload`): leitura de ~1,3 ms, aviso do `FileSystemWatcher` em ~29 ms, 0 travas em 60 s. A API `UserNotificationListener` também está `Allowed` (reserva). Resultados completos no plano, §7
- **F5 selo com a contagem de toasts por app** ✅ (sessão `note-setup #28`): o host lê só a contagem de toasts pendentes de cada app no `wpndatabase.db` (só leitura, abre e fecha a cada leitura, nunca seleciona `Payload`/`Tag`/`Group`, o SQL é barrado por teste) e manda `dockBadges`; o selo aparece também em app **sem janela** (fixado fechado). O número do título tem prioridade (nunca soma os dois). Interruptor "Notificações no selo" em Ajustes › Modo (padrão ligado), capacidade `dockBadges` (falsa no Linux e se o esquema do banco mudar). Conferido no dock real: o Claude Desktop mostrou o selo com a contagem da Central. Falta: WhatsApp, Spotify e Opera GX (o casamento do id com o app é por heurística), app fechado na bandeja que não está fixado (não tem ícone), e o Discord (nunca mandou toast do Windows neste PC)
- **Botão do meio e prévia na aba Apps** ✅ (sessão `note-setup #30`, só interface): botão do meio fecha a janela pela prévia do dock; parar o mouse num fixado da aba Apps abre a prévia das janelas dele (Modo Notch). **Falta o teste no notch real** (botão do meio no WebView2 sem foco, "Salvar?" aberto).
- **Impressora 3D (OctoPrint)** ✅ (sessão `note-setup #29`): módulo que lê o estado da Ender 3 V3 SE pelo OctoPrint (aba Note › Impressora), avisa "aquecida e parada" e "terminou", e tem "Esfriar tudo" com confirmação. A chave fica só no `octoprint.json` do Gustavo. **Falta o teste real com a chave dele.**
- **Abertura mais rápida** ✅: os 21 `.cs` dos módulos compilam numa chamada só (`host/cs-bundle.ps1`): o host abre em ~6,5 s em vez de ~10,5 s; e uma tarefa agendada de logon (`iniciar-com-windows.ps1 -Tarefa`, 3 s depois do login) abre o notch ~10 s antes da pasta Inicializar. Falta medir num login de verdade.
- **Barra no topo, interface (T1a)** ✅ (sessão `note-setup #31`, só interface): o Dock sabe desenhar colado no topo com `placement.edge = 'top'`; ainda não aparece (o host não manda a borda). Falta a T1b (host, reserva no topo e Ajustes). Plano: `docs/planos/barra-completa-no-notch.md`.
- **Selo de notificação: mapa manual** ✅ (sessão `note-setup #32`): Ajustes › Modo › "Notificações no selo" ganhou o chip "N sem ícone" e a folha "Notificações por app" (associar a um app do dock, esquecer, trocar, desfazer, fixar no dock). Falta o teste no notch real (`docs/planos/selo-notificacao-mapa-manual.md` §7).
- **Barra no topo, host e Ajustes (T1b)** ✅ (sessão `note-setup #33`): Ajustes › Modo › Dock › "No topo" põe o dock colado em cima, com reserva de 66 px (`ABE_TOP`) e a barra do Windows escondida pela mesma chave. Falta o teste no notch real (roteiro em `docs/planos/barra-completa-no-notch.md` §3.2) e o F0 do seletor de janelas do Insider no topo.
- **Barra completa, botões e atalhos (T2)** ✅ (sessão `note-setup #34`): botão direito no ⊞ (Win+X), Visão de tarefas, Shift+clique, roda no volume, indicador de teclado, arquivo arrastado sobre o ícone, Gerenciador no menu rápido e os atalhos novos no menu Windows. Falta o teste no notch real (roteiro em `docs/planos/barra-completa-no-notch.md` §3.3).
- **Reordenar os fixados arrastando (T4)** ✅ (sessão `note-setup #35`): arrastar um fixado no dock muda a ordem no `apps.json`; nova opção Ajustes › Modo › "Abertos primeiro" (padrão ligado). Falta o teste no notch real (roteiro em `docs/planos/barra-completa-no-notch.md` §3.5).
- **Win+1…9 abrem o app N do dock (T6)** ✅ (sessão `note-setup #36`): só com a tecla Win do notch ligada, no Modo Dock e com a opção ligada (Ajustes › Teclado). Falta o teste no notch real (roteiro em `docs/planos/barra-completa-no-notch.md` §3.7, incluindo conferir que com FACEIT/Gamers Club aberto nada é mapeado).
- **Ícones da bandeja à vista no dock (T7)** ✅ (sessão `note-setup #37`): promovidos antes do ^ (até 6), clique abre o app, botão direito abre a bandeja do Windows; opção Ajustes › Modo › "Ícones da bandeja" (ligada; custo medido +0,14% de um núcleo no pior caso). Falta o teste no notch real (roteiro em `docs/planos/barra-completa-no-notch.md` §3.8).
- **Arrumar os Ajustes, AR1** ✅ (sessão `note-setup #38`, só interface): Uso da IA virou aba de Claude, o chip de uso só liga em Faixa e a busca não leva mais a linha ausente. Próximas: AR2 (página Dock) e AR3 (folha com caminho e volta), cada uma só com o ok do Gustavo (`docs/planos/arrumar-ajustes.md`). Falta o teste no notch real.
- **Arrumar os Ajustes, AR2** ✅ (sessão `note-setup #39`, só interface): página Dock nova com as linhas do dock e Modo só com o "onde" (quadros, Embaixo/No topo, barra do Windows, Reservar espaço). Falta a AR3 (folha "Notificações por app" com caminho e Voltar, linha fixa no lugar do chip), só com o ok do Gustavo, e o teste no notch real.
- **Ajustes › Notificações por app (parte 3 de 3, AR3)** ✅ (sessão `Hub - notch #1`, só interface): folha com caminho e Voltar, linha fixa no lugar do chip, busca leva à linha nova. Arrumação dos Ajustes completa. Falta o teste no notch real.
- **Claude › Previsão da cota** ✅ (sessão `Hub - notch #3`, só interface): "no ritmo atual acaba às…" ou "dura até voltar" em cada janela, nos Ajustes e na dica do chip. Falta o teste no notch real.
- **Som › Medidor por app** ✅ (sessão `Hub - notch #2`): barrinha de pico por app e no volume geral na tela Som; troca de saída conferida (se não pegar, abre a página de som do Windows). Custo ~1,5–1,9% de um núcleo só com a tela aberta. Falta o teste no notch real (CPU e troca fone/caixa no Avell).
- **Busca › Launcher no notch** ✅ (sessão `Hub - notch #4`, só interface): tecla Win + digitar abre app, `=` faz conta, `>` roda comando do notch. Falta o teste no notch real.
- **Bandeja › Menu e fechar app** ✅ (sessão `Hub - notch #5`): botão direito no app da bandeja abre o menu do próprio app, Abrir e Fechar/Forçar, tudo no notch. Falta o teste no notch real.
- **Energia › Menu do ⊞** ✅ (`Hub - notch #6`) e **Som › Aviso das teclas** ✅ (`Hub - notch #7`): botão direito no ⊞ com energia e atalhos; barra do notch no lugar do OSD de volume. Falta o teste no notch real.
- **Energia › Desligar pelo notch (partes 1, 2 e 3 de 3)** ✅ (#62 host do Windows, #63 menus da interface, #64 Linux; 20/12, plano `docs/planos/acabamento-final.md` §4): o ⏻ do botão direito e o do cabeçalho do painel abrem "Desligar e mais" (Bloquear, Suspender, Hibernar, Reiniciar…, Desligar…, Sair da conta…, Fechar o notch); Reiniciar, Desligar e Sair com contagem de 10 s, Agora e Cancelar; no ThinkPad (sem S3) Suspender apaga a tela. Falta o teste no notch real (roteiro §7).
- **Acabamento › Retoques 1, 2 e 3** ✅ (#67, #68, #69; 20/12, plano `docs/planos/acabamento-final.md` §5): o dock pula duas vezes ao abrir um app fechado; limite acabado dentro do chip de uso (ampulheta e "volta 17h"); em chamada os avisos do Claude ficam discretos e sem som. **Instalador › partes 1 e 2 de 7** ✅ (#65, #66; plano `docs/planos/instalador.md`): a próxima release já sai com o pacote do Windows e o do Linux, e os hooks aceitam a raiz fixa do pacote. Falta o teste no notch real.
- **Instalador › partes 3 a 7 de 7** ✅ (#70, #71, #74, #75, #76; 20/12): Windows e Linux com um comando, sem clonar; "Notch 2.0" em Configurações › Aplicativos com Desinstalar; Node portátil oficial só quando falta Node; Ajustes › Sobre com um botão "Atualizar" (no pacote, confere a cada 6 h). **Retoques 4, 5 e 6** ✅ (#72, #73, #76): busca com os apps mais abertos primeiro, chip de bateria fora da tomada, Sobre com um botão só. **Central › Aba Controle editável** ✅ (#77, plano `docs/planos/controle-editavel.md`): lápis, esconder e mostrar, arrastar para ordenar, "Padrão"; a aba não abre mais com cara de vazia. **v0.7.0 publicada em 20/12**, a primeira com o comando de instalar. Falta o teste no notch real.
- **Feitas em 21/12 (v0.8.0), falta testar com o Gustavo:** Celular › Conexão mais firme e app melhor (`docs/planos/celular-conexao.md`, 7 partes) e Desempenho › O notch quase não gastar nada (`docs/planos/desempenho.md`, 6 partes). Testes pendentes em `docs/quadro.md`.
- **Feitas em 22/12 (na main, fora de release), falta testar com o Gustavo:** Jogo › Modo Jogo abre apps ao ligar (2 partes, #99 e #102), Central › App de cada botão e Blocos largos (3 partes, #100, #103 e #104) e Instalador › Janela de instalação partes 1 e 2 de 3 (#105 e #106; plano `docs/planos/instalador-janela.md`). Falta a parte 3 (#107).
- **Central de notificações no sino** ✅ (#8), **Celular › pareamento por QR** ✅ (#9, teste real no Avell), **Celular › Claude no celular com aviso** ✅ (#17, teste real no Avell), **Acabamento › Ajustes enxutos, Menus no mesmo padrão, Host mais leve** ✅ (#10, #11, #12). Falta o teste no notch real. ✅ O acabamento está completo: Desmontar o `notch.tsx` (parte 3 de 4) saiu em 12/12 (`Hub - notch #13`) e o "Host mais leve" (parte 4 de 4) é a #12 acima.
- Fora desta leva: abas do navegador (extensão do Opera ou UI Automation) — **segue fora, "não por ora"**. A prévia no Modo Notch e o botão do meio fechando janela ✅ saíram logo depois (`note-setup #30`, 10/12)

## Status (12/12/2026) — Celular, Tailscale e extras (juntado; testes reais só os marcados)
Ponto de retomada completo: `docs/retomada.md`. Plano do celular: `docs/planos/celular.md` (partes renumeradas: apps e energia = 5, ver a tela = 6, controlar a tela e KDE Connect = 7).
- **Decisões do Gustavo em 16/12/2026 (faxina dos docs):** o **KDE Connect (parte 7) está arquivado** e o **Wake-on-LAN (WL1 e WL2) está arquivado**; do "alcançar o note suspenso" fica só a parte 1 (ajuste de plano de energia, sem código), se ele sentir falta. O conteúdo dos planos fica como histórico. **Decidido em 16/12 (pente-fino §9, item 9):** Tailscale no ThinkPad **só de vez em quando, pela chave do notch** (o Gustavo: "nem sempre vou estar com o tailscale ligado no thinkpad"); vale o que diz a `docs/retomada.md` §4, e o `celular.md` e o `celular-suspender.md` foram alinhados. Detalhe de cada junção: `LOG.md`.
- **Celular partes 1 e 2** ✅ (testadas no Avell): ponte e pareamento por QR; Claude no celular com aviso. Depois: avisos com o nome do PC e Permitir/Negar na notificação (#27, falta testar no Android).
- **Celular › Painel de todos os notes (parte 3)** ✅ e **Controlar o PC (parte 4)** ✅ (falta o teste no Android).
- **Conexões › Tailscale pelo notch** ✅ (#24): chave na aba Note e nos Ajustes, sem admin, `--accept-dns=false`, sem exit node e sem subnet; no celular só "Desconectar este note". Falta testar no Avell e no ThinkPad.
- **Conexões › VPNs (parte 1 de 4: ver o FortiClient e o OpenVPN)** ✅ (#44, 15/12): pílula "VPN" na aba Note e folha com uma linha por cliente (FortiClient, OpenVPN, outros), só leitura, pelas placas de rede e só com a pílula na tela; OpenVPN mostra "N perfis". Plano: `docs/planos/vpns.md` (a §11 prevalece). A tela Rede ficou sem seção de VPN (o cartão está cheio). Falta testar no ThinkPad. Partes 2 a 4 (liga/desliga o OpenVPN e abre o FortiClient; aviso no Modo Jogo, cadeado no dock e celular; Linux) só quando ele pedir.
- **Dock › Espaço devolvido já no Modo Jogo e com anti-cheat aberto** (15/12, correção do mouse deslocado no CS2 aberto pela FACEIT): o espaço de 50 px do dock sai antes de o jogo trocar a resolução (`Test-DockReserveHeld` em `dock.ps1`). Subido antes do teste real; falta o Gustavo abrir o CS pela FACEIT com o notch aberto e conferir o mouse (se der de novo, `scripts/diag-clique-jogo.ps1`).
- **Central › Organização (partes 1, 1b, 2 e 3 de 3)** ✅ (#45, orquestradora, #47 e #46, 15/12): aba Note virou **Controle**; fileira "Conexões" (Modo avião, Hotspot, Projetar / Tailscale, VPN) em 3 colunas com a mesma regra de seta; folhas abrem na coluna da direita sem cobrir os sliders; Esc volta nas telas; Modo avião e Projetar saíram na parte 1 e **voltaram na parte 1b** (nada sai da tela por enquanto); Agentes virou tela dentro da Agora e a barra ficou fixa em até 6 abas. Cartão Sistema (parte 2): energia no topo ("Modo Avell"/"Energia"), números em 2 colunas e ferramentas com nome em 2 linhas de até 5 botões (Telas e "Windows ↗"). Plano: `docs/planos/central-organizacao.md` (a tela de VPNs fica em `docs/planos/vpns-tela.md`). Falta o Gustavo ver no notch real.
- **Celular › Apps e energia (parte 5)** ✅ (#25), **Ver a tela do PC (parte 6)** ✅ (#26), **Abrir com o note desligado** ✅ (#28), **Nunca perder os notes do painel** ✅ (#29, inclui o volume do ThinkPad, [S] até reiniciar o notch), **O notch inteiro no celular (parte 1 de 4)** ✅ (#30: atividade do Claude, app em abas, espelho com ajuste desligado) e **Controlar a tela (parte 7, só mouse e teclado; o KDE Connect, também "parte 7", foi arquivado em 16/12)** ✅ (#31). Falta o teste no Android de todos.
- **Celular › Atalhos** ✅, **Touchpad e teclado** ✅, **Área de transferência** ✅, **Mandar link e arquivo (parte 1 de 2: do celular para o PC)** ✅ e **Janelas › Visão de tarefas (parte 1 de 2)** ✅ (executoras #32 a #36 em paralelo, juntadas na main **uma por vez** em 12/12, um commit por fase: Atalhos, Touchpad, Área de transferência, Mandar do celular e Visão de tarefas; detalhe no `LOG.md`; planos em `docs/planos/celular-extras.md`). Falta o teste no Android e no notch real (Win+Tab). `#37` = a documentação de retomada. As branches `wip/*` seguem no GitHub.
- **Depois:** ✅ EV2 (Mandar do PC para o celular), JV2 (Alt+Tab), NI2 (aba Controle e som) e Modo fino (MF) já foram feitos em 14/12. O que falta e a ordem estão em **`docs/quadro.md` › "Próximas"** (a única fonte do roteiro); **NI3 (Fila e Agentes) foi juntada em 17/12 (#61)**. Faltam: NI4, VPNs, Central configurável e os itens novos. KDE Connect e Wake-on-LAN foram **arquivados em 16/12**.

## Roteiro: notch como barra de tarefas e central dos agentes (03/12/2026)
Ordem combinada; cada fase: mostra o plano, implementa, Gustavo testa, um commit.

**I. Notch no lugar da barra de tarefas**
- Barra do Windows some **só enquanto o notch está aberto** (fechou ou caiu, ela volta); devolve o espaço da tela aos apps; monitor externo junto
- Posição "barra": ilha centralizada na base, alguns px acima da borda, abre para cima
- Botões para Iniciar, notificações (Win+N) e configurações rápidas (Win+A)
- Aceite: dá para trabalhar um dia sem a barra do Windows; fechar o notch traz a barra de volta na hora

**J. Segundo plano e inicialização**
- Lista do que abre com o Windows (Run do usuário, pasta Inicializar, apps da Store, serviços que não são da Microsoft) e do que está rodando, com RAM/CPU
- Sem admin: ligar/desligar a inicialização e encerrar agora; o resto aparece só para leitura ("precisa de admin")
- Investigar os ícones da bandeja (Tailscale, Discord...) pela acessibilidade da barra escondida
- Aceite: tirar um app do boot pelo notch e conferir em Configurações → Apps → Inicialização

**K. Perguntas do Claude que não chegam no notch**
- Reproduzir no app desktop do Claude e ver no `hook.log` se os hooks rodam; se não, ler a pergunta e os botões pela acessibilidade da janela
- Pergunta escrita como texto (sem AskUserQuestion): mostrar a partir do `Stop`
- Aceite: a pergunta aparece no notch e responder por lá funciona sem focar a janela

**L. Fila direcionada**
- Cada item com sessão de destino (qualquer uma ou uma específica)
- Quando a sessão vai parar, o hook `Stop` devolve o próximo item dela e o Claude continua sozinho; sessão já parada continua com "Copiar e ir"
- Aceite: sessão A emenda o item dela; sessão B não é afetada

**M. Mascote**
- Nome (opções: Byte, Cache, Neko, Pixel, Kern)
- Óculos trabalhando; fone com agente rodando + música; sombras = sessões em paralelo; cansado perto do limite e bravo quando acaba; mouse na mão quando um agente usa o computador (pelo nome da ferramenta no hook)
- Conferir se a status line do Claude Code informa o % do limite

**N. Bluetooth, Docker e ambientes do trabalho**
- Bluetooth: pareados/conectados e bateria do Windows (também resolve mouse genérico com Bluetooth); conectar/desconectar se der sem admin
- Docker: containers e imagens pelo `docker` (start/stop/restart, logs num terminal), só com a tela aberta
- Ambientes do trabalho: configuração só na máquina (`%LOCALAPPDATA%`), nada no repositório
- Bateria de mouse genérico 2.4 GHz: depende do modelo

**O. Agenda dupla, alertas e central de avisos**
- Várias agendas com nome e cor; agenda da empresa conforme o serviço (Google iCal, Outlook publicado ou Outlook instalado)
- Aviso 10 e 2 min antes com "Entrar na call" (só links de Meet, Teams e Zoom)
- Central de avisos única (origem, prioridade, ações), pronta para e-mails depois

**P. Multi-monitor completo**
- Notch em qualquer monitor e canto, salvo por monitor; escala de cada tela; bordas laterais (notch vertical) por último

**Q. Base do chat de IA**
- Espaço na interface + "contexto do dia" (agenda + avisos); chat depois, pelo `claude -p`

## Orquestração multiagente (03/12/2026)
(Processo em vigor desde 07/12: `CLAUDE.md` › "Orquestração".) A sessão principal é o **orquestrador**: divide as fases em ondas, solta um agente por fase num **worktree** próprio, junta o resultado na `main`, testa no notch real e pede o teste do Gustavo. Agentes **não** commitam, não reiniciam o notch real e não mexem no sistema.

**Ondas** (fases da mesma onda mexem em partes diferentes e rodam juntas)
| Onda | Fases | Por que juntas | Depende de |
| :--- | :--- | :--- | :--- |
| 1 | I (barra), J (segundo plano), L (fila direcionada), N1 (Bluetooth + Docker) | módulos novos, arquivos próprios | — |
| 2 | M (mascote), P (multi-monitor) | M usa o hook da L; P usa a posição da I | onda 1 |
| 3 | K (perguntas do Claude **desktop**), O (várias agendas, qualquer serviço) | respondido em 03/12 | — |
| depois | N2 (ambientes do trabalho: é um app do trabalho; Gustavo anota como funciona) | falta a descrição | Gustavo |
| 4 | Q (base do chat) | usa a central de avisos da O | O |

**Regras para cada agente**
- Ler `CLAUDE.md` (lições: SAC, PowerShell 5.1, BOM UTF-8, C# 5, ComImport por CLSID, `Get-NetAdapter` trava) e este arquivo
- Código novo em arquivo próprio: host em `notch2/host/<modulo>.cs` + `notch2/host/<modulo>.ps1` (carregado com `.` pelo `notch2.ps1`), interface em `components/`, `hooks/`, `lib/` novos. No `notch2.ps1`, `notch.tsx`, `bridge.ts` e `device.ts` só o mínimo (carregar o módulo, rotear mensagens, ligar no `ready`/`Closed`)
- Não editar `LOG.md`, `NOTCH2.md`, `CLAUDE.md`, `README.md` (o orquestrador escreve na integração)
- Testes no worktree: `npm ci` + `npm run build` + `npm run lint` em `notch2/ui`; sintaxe do host com o parser; C# novo testado num PowerShell 5.1 separado com os tipos do host carregados antes; preview headless com `NOTCH_DIST` e `PREVIEW_SLOT` próprios; `hook.js` testado com `LOCALAPPDATA` trocado
- Nada que mexa na tela ou no sistema de verdade (esconder barra, inicialização, Bluetooth, containers): só leitura ou simulação; o teste real é do orquestrador depois de juntar
- Entrega: lista de arquivos, o que testou e o que ficou para o teste real

## Roteiro e perguntas pendentes (07/12/2026)
Alvos: Windows (como hoje) e **Linux Mint (Cinnamon) + i3wm**, os dois em X11. Cada fase é uma sessão `Hub - notch #N` (até 10/12: `note-setup #1` a `#39`) (processo no `CLAUDE.md` › "Orquestração"); primeiro uma fase por vez, depois ondas em paralelo. Só começa a fase que o Gustavo pedir na hora.

| Passo | Fase | Plano | Junto com |
| :--- | :--- | :--- | :--- |
| 1 | AJ: host em camadas (#1) ✅ 07/12, testada pelo Gustavo | `docs/planos/fase-aj-host-em-camadas.md` | — |
| 2 | AI-1 (contratos, transporte, testes do hook) (#2) ✅ 07/12, testada pelo Gustavo → AI-2 (capacidades, Módulos) (#3) ✅ 07/12, testada pelo Gustavo | `docs/planos/fase-ai-preparo-linux.md` | — |
| 3 | Linux L1 (esqueleto Electron) (#4) ∥ Modos onda 1 (#5) → Dock: clique, foco e CPU (#6) → Foco sem piscar (#9): juntadas na main em 07/12, esperando o teste do Gustavo (L1 também na máquina do amigo) | `docs/planos/fase-linux.md`, `docs/refatoracao-modos-notch-dock.md` | — |
| 4 | Modos 2A (#10) ∥ Modos 2B (#8) ∥ Linux L2 (#7): juntadas na main em 07/12, esperando o teste do Gustavo | `docs/planos/modos-2a-2b.md`, `docs/planos/fase-linux.md` | — |
| 5 | Linux L3 (#11) ∥ **onda B**: Modos onda 3 (#12) ∥ Estilo E1→E2→E3 (#13) ∥ Neko N1 (#14): juntadas na main em 07/12, esperando o teste do Gustavo (L3 também num Linux de verdade) | `docs/planos/onda-b-paralela.md`, `docs/planos/estilo.md`, `docs/planos/neko-novo.md` | — |
| 6 | Neko N2 (bichos) (#15) ∥ N3 (enfeites) (#16): juntadas na main em 07/12, esperando o teste do Gustavo | `docs/planos/neko-novo.md` | — |
| 7 | Neko N4 (gestos) (#17) ∥ N5 (pacotes) (#18): juntadas na main em 08/12, esperando o teste do Gustavo | `docs/planos/neko-novo.md` | — |
| 8 | Conectar a conta pessoal do GitHub e dar push ✅ 07/12 (alias SSH `github-pessoal` no ThinkPad) | — | — |
| 9 | Release v0.5.0 ✅ publicada em 08/12 (a v0.5.1 em 10/12 e a v0.6.0 em 18/12) | `docs/planos/release-v0-5-0.md` | — |
| 10 | Barra sobreposta (#20) ∥ Q1, aba Chat e contexto do dia (#21): juntadas na main em 08/12 → Q2, chat pelo `claude -p` (#22): juntada em 08/12; as três esperando o teste do Gustavo | `docs/planos/barra-sobreposta.md`, `docs/planos/fase-q-chat.md` | — |
| 11 | N2, ambientes do trabalho: levantamento (#19) e respostas ✅ 08/12; comando de lista no serviço do trabalho (#23, PR aberto, fora deste repo) → N2a, aba Trabalho (#24): juntada em 08/12, esperando o teste do Gustavo → N2b (quando o comando estiver instalado) | `docs/planos/fase-n2-trabalho.md` | — |
| 12 | Celular e Conexões (a numeração das sessões `Hub - notch` recomeçou em #1 em 11/12; abaixo vale a de 12/12): Tailscale pelo notch (#24), Apps e energia (#25), Ver a tela (#26), Avisos do Claude (#27), Abrir com o note desligado (#28), Nunca perder os notes (#29), Notch inteiro parte 1 + abas e atividade (#30), Controlar a tela (#31): ✅ juntadas em 12/12, esperando o teste no Android | `docs/planos/celular.md`, `celular-mais-controles.md`, `celular-notch-inteiro.md` | — |
| 13 | Atalhos (#35, AS), Touchpad e teclado (#36, TP), Área de transferência (#32, AT), Mandar do celular para o PC (#33, EV1) e Visão de tarefas (#34, JV1): ✅ juntadas em 12/12, uma por vez, esperando o teste no celular e no notch real | `docs/planos/celular-extras.md` | — |
| 14 | ✅ Mandar do PC para o celular (EV2), Alt+Tab (JV2), Notch inteiro parte 2 (NI2) e Modo fino (MF): juntados em 14/12. **O que vem depois (NI4, VPNs, Central configurável e os itens novos) está só em `docs/quadro.md` › "Próximas"**; KDE Connect e Wake-on-LAN estão arquivados (16/12) | `docs/planos/celular-extras.md`, `celular-notch-inteiro.md` | — |

Avulsos: bug Modo Jogo + CS2 e FPS em partida real (só no Avell, em casa, no cabo); bateria do mouse 2.4 GHz (falta marca/modelo). Ideias para depois (doc única organizada, Central configurável, Modo Jogo abre apps; KDE Connect e app Android já resolvidos ou arquivados): `docs/ideias-para-depois.md`.
Janela maximizada com a barra escondida não conta mais como tela cheia: nem para esconder o notch (`monitors.cs`) nem no `StateWatch` (`watchers.cs`), corrigido em 07/12.

**Perguntas pendentes** (recomendação em negrito; respondidas quando a fase chegar)
- **Celular** (12/12): nenhuma aberta. Por decisão do Gustavo, **sem perguntas: assume-se a recomendação** (`docs/retomada.md` §4). Valem: sem APK (PWA); ver e controlar a tela e o espelho com ajustes próprios desligados; Tailscale no ThinkPad só de vez em quando, `--accept-dns=false`, sem exit node e sem subnet (decidido em 16/12: nem sempre ligado, ele liga quando precisa); a parada nos 85% de uso foi removida; executoras em paralelo quando ele pede.
- **Ainda dele (não são perguntas para travar fase):** ~~medir/testar WL1 em casa~~ (Wake-on-LAN arquivado em 16/12); se quer o spacedesk (recomendação: não); ligar o espelho no ThinkPad sabendo que sessões do Claude da empresa vão ao celular pessoal.
- **AI** (plano §9): ✅ respondidas em 07/12: AI-1 + AI-2; Apps desligado → tecla Win e ⊞ voltam para o Windows; demais recomendações aceitas.
- **Linux** (plano §9): 07/12: usuário é um amigo do Gustavo no i3wm; só VM por enquanto; picom e WSL sim; ambiente dele (Mint 22.3 + i3, polybar no topo, Claude Desktop) no plano › 8b → escopo L1 + L2, alvo i3, sem dock; 4 perguntas ainda com ele. Recomendações originais:
  1. Máquina: **VM Hyper-V com Mint para desenvolver**, dual boot no Avell para o dia a dia.
  2. `picom` no i3: **sim**.
  3. Notch e `i3bar`/painel do Cinnamon: **conviver** na 1ª versão.
  4. Escopo: **L1 + L2**, L3 depois.
  5. Pacotes de teste no WSL (Xvfb, i3, xdotool): **sim**.
- **Estilo** (plano §9): ✅ respondidas em 07/12, todas como recomendado + tema Neon. Recomendações originais:
  1. Vidro: **não**.
  2. Notch e dock: **mesmo estilo por padrão**, com opção de separar.
  3. Cor do brilho e da borda: **humor por padrão**.
  4. Temas: **Padrão, Grafite, Meia-noite, Ameixa, Floresta, Minimal** (Neon?).
  5. Fundo claro: **não**.
  6. Cor do fundo: **paleta de 10 tons escuros**.
  7. Brilho na base do dock: **por dentro**.
  8. Chave geral do brilho: **sai do Neko e vai para Estilo**.
- **Modos** (doc §10): ✅ respondidas em 07/12, todas como recomendado menos a 4 (cada modo lembra se esconde a barra do Windows).
- **Neko** (plano §7): ✅ respondidas em 07/12, todas como recomendado + um gato em pixel art ("Neko retrô") entre os bichos.
- **Release** (plano §10, 6 perguntas): nos próprios docs.

## Próximos passos
- **Clique deslocado no CS2 (resolvido em 11/12 para o alt-tab; falta uma partida completa):** a reserva do dock voltava enquanto o CS2 estava só minimizado e a janela voltava maior que a tela (ver `LOG.md`). Resolvido pelo `StateWatch.Parked`; ainda não conferido numa partida inteira (compra, Alt+Enter, trocar de mapa) nem com o Alt+Enter para janela, que pode reiniciar o notch com as telas mudadas. Gravador para investigar de novo: `scripts/diag-clique-jogo.ps1`.
- **Bug Modo Jogo + CS2 (02/12, histórico):** no CS, o primeiro clique dentro do jogo fez ele sair (perder o foco/minimizar) e vieram problemas estranhos; fechar o notch normalizou. Suspeitas: janela do notch (ou aviso) pegando foco/ficando por cima da tela cheia
- Testar o FPS numa partida real de CS2 (em casa, no cabo) e conferir que o resumo aparece ao sair

### Pendentes do Linux (10/12/2026, relatados pelo Gustavo; nenhum começado, só vira fase quando ele pedir)
1. **Bug: o ponteiro pula de monitor ao clicar na engrenagem** ✅ corrigido em 10/12 (`notch2/linux/pointer.js`: o notch recoloca o ponteiro onde estava ao devolver o foco; falta o amigo testar no i3 com dois monitores) (amigo no i3, notebook + monitor externo). Com o notch na tela do notebook, clicar na engrenagem leva o mouse para o meio do outro monitor; depois de jogar o notch para o outro monitor, o mouse foi para o meio da tela do notebook.
   - Causa provável (pelo código, não confirmada): em `notch2/linux/window.js` › `watchFocus`, o i3 foca o notch ao clicar e o notch devolve o foco à `lastActive` (janela de outro app, no outro monitor) por `_NET_ACTIVE_WINDOW`; o `mouse_warping` padrão do i3 (`output`) leva o ponteiro ao centro do monitor dessa janela. Bate com os dois relatos.
   - Contorno sem código: `mouse_warping none` no `~/.config/i3/config` e recarregar o i3 (`mod+Shift+r`). Para confirmar: `grep mouse_warping ~/.config/i3/config` (sem a linha, vale o padrão `output`).
   - Correções possíveis: (a) guardar a posição do ponteiro antes de devolver o foco e recolocá-lo depois com `WarpPointer` do X11; (b) ver se o i3 aceita `mouse_warping none` como comando pelo IPC e desligar só durante a devolução do foco.
2. **Funcionar em outros desktops, não só no i3.** Outro amigo personalizava o Linux com o Plank (dock) e ficou feio; o Modo Dock do notch seria a troca.
   - Hoje `notch2/linux/wm/detect.js` só separa `i3`, `cinnamon` e `other`; nada disso foi testado numa máquina real.
   - Falta saber: distro, desktop ou WM dele (GNOME, Xfce, KDE, Openbox, elementary...) e se a sessão é X11. Ubuntu, Fedora e KDE saem em Wayland por padrão e o notch só funciona em X11 (teria que entrar em "Ubuntu on Xorg" ou "Plasma (X11)").
   - Plank e o Modo Dock do notch são dois docks na base, um por cima do outro. Ideia: avisar nos Ajustes quando o Plank estiver rodando e orientar a fechá-lo e tirá-lo do início automático.
   - Trabalho provável: reconhecer mais WMs no `detect.js` (mutter em X11, xfwm4, kwin, openbox, gala), conferir em cada um a janela tipo dock, a tela cheia e a reserva de espaço (`_NET_WM_STRUT_PARTIAL`), testando numa VM de cada.
3. **Atualizar sem perder a configuração:** funciona (config, apps fixados, fila e conversas ficam em `~/.local/state/gustavo-notch/`, fora da pasta do programa). ✅ 10/12: o passo a passo de atualização e a instalação sem `git` (por tarball) estão no `LEIAME.md` do Linux.

### Pendentes do ThinkPad (03/12/2026)
- **Bateria do mouse 2.4 GHz genérico** (receptor `3839:6856`, "2.4G Wireless Receiver", fabricante desconhecido): hoje só aparece "conectado"
  - Falta: marca e modelo do mouse (etiqueta embaixo ou caixa) e se tem app do fabricante → procurar o protocolo dele
  - Já testado: relatórios de leitura vêm zerados; feature `05` (6 bytes) + `06` (520 bytes) parece Sinowealth, mas o `0x01` (identificação) não teve eco
  - Não mandar comandos sem documentação ao firmware (risco de estragar a config do mouse); nunca `0x75` (DFU) nem comandos de escrita
- ✅ **Segundo monitor** (feito em 04/12: "Outra tela", arrastar de uma tela para a outra, posição salva por tela e escala de DPI por monitor; ver P. Multi-monitor e "Escala por tela" acima). O texto original: o notch ficava só na tela principal do Windows (`PrimaryScreenWidth`)
  - Falta só conferir no ThinkPad (LG 100% + note 125%), como anotado em "Escala por tela"
- **Conferir no uso real** se a abertura do painel ficou fluida no ThinkPad (Ryzen com GPU integrada)
