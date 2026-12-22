# CLAUDE.md — note-setup

Projeto para deixar o notebook do Gustavo redondo: notch de dados, touchpad, controle pelo celular, performance e (depois) taskbar.
O roteiro completo está em `PLAN.md`. O projeto principal agora é o **Notch 2.0** → `NOTCH2.md`. O histórico do que já foi feito fica em `LOG.md`.

> **Não está no Avell A65 do Gustavo?** (ex.: ThinkPad do trabalho) Siga só o `notch2/INSTALAR.md`: instala o Notch 2.0 sem admin e sem mexer no sistema. As fases do `PLAN.md` e a seção "A máquina" abaixo são do Avell; não rode elas em outra máquina. Desenvolver o Notch 2.0 (fases do `NOTCH2.md`) pode em qualquer máquina: no ThinkPad o repo fica em `C:\dev\win-notch-gs` (Lenovo, sem Avell, sem NVIDIA, Smart App Control desligado).

## A máquina
- **Avell A65 ION** (chassi Uniwill) — i9-12900HX, RTX 4060 Laptop, Intel UHD, 32 GB RAM, SSD 512 GB (~110 GB livres)
- **Windows 11 Pro, build 26300 (Insider Experimental)** — usuário `Gustavo Satig`, conta Microsoft, único admin
- Touchpad **Precision** (I2C HID) — gestos nativos e apps de 3 dedos funcionam
- Wi-Fi Intel AX201 (driver 24.80.0.2), Ethernet Realtek 2.5GbE
- Painel do fabricante: **Avell Custom Control** (perfis de energia, ventoinha, Win Key Lock, limite de carga)
- Bateria com ~66% de saúde — note vive na tomada
- Stack dev instalada: Node 24, OpenJDK 17, Docker Desktop, WSL, Android Studio, Git, GitHub CLI, VS Code
- Apps do dia a dia: Opera GX, Discord, Steam, CS2 (FACEIT / Gamers Club), Spotify, Razer Synapse, Notion

## Lições aprendidas (importante)
- **Smart App Control está LIGADO e vai continuar.** Ele bloqueia exe/dll **sem assinatura** (inclusive módulos nativos `.node` do npm).
  - ❌ Electron: bloqueado (ffmpeg.dll, vk_swiftshader.dll, extract-zip nativo). Dynamic Island (Tauri, sem assinatura): bloqueado.
  - ✅ Funciona: PowerShell (scripts .ps1), WPF, WinRT pelo PowerShell, UI Automation, Node.js (exe assinado) rodando JS puro, `Add-Type` com P/Invoke (compila em memória).
  - ✅ WebView2 **confirmado** (02/12): host PowerShell + WPF + DLLs do SDK assinadas → Notch 2.0 em `notch2/`.
  - ✅ Vite 8 (rolldown) e Tailwind 4 (oxide) rodam: os binários nativos deles passaram no SAC.
  - WinRT (mídia etc.) só no **Windows PowerShell 5.1** (`powershell.exe`); no pwsh 7 os tipos WinRT não carregam. Capa de mídia: stream vem como `__ComObject` → chamar `AsStreamForRead` por reflexão.
  - `Add-Type -TypeDefinition` com interop COM (Core Audio) também passa no SAC (compila em memória).
  - `PerformanceCounter` de CPU leva ~5 s para iniciar: no host, usar `GetSystemTimes` (instantâneo).
  - Todo `.ps1` com acento precisa de **BOM UTF-8** (o PowerShell 5.1 lê UTF-8 sem BOM como ANSI).
  - Variáveis do PowerShell **não diferenciam maiúsculas**: `$limit` dentro de função esconde o `$LIMIT` global. Constantes globais em MAIÚSCULAS e locais com nome diferente.
- O Notch 2.0 inicia com o Windows pelo atalho `Notch.lnk` em `shell:startup` (`scripts/iniciar-com-windows.ps1`). O v0.6 (`notch/notch.ps1`) não inicia mais.
  - O "Notch" do Menu Iniciar roda o host com `-Reabrir`: a instância aberta fecha (arquivo `reabrir.pedido`) e a nova abre; travada há 15 s = encerrada à força. É o jeito de trazer o notch de volta quando ele some com o processo vivo.
  - Sempre conferir com `Get-AuthenticodeSignature` antes de depender de qualquer DLL/exe novo.
- Avell: `scripts/avell-modo.ps1 -Modo Office|Balance|Turbo` funciona (UI Automation + clique no quadradinho). "Balance" = "Game Mode" no app. App abre na última tela visitada.
- Hooks do Claude Code instalados via `notch/claude/instalar-hooks.js` → `notch/claude/hook.js` grava estado em `%LOCALAPPDATA%\gustavo-notch\claude\<sessao>.json`. Testado e funcionando (aviso "terminou" com resumo).
- Rede do apto atual é compartilhada do prédio: perfil Público, nada de abrir porta.
- Tela do note é **2560x1600 a 240 Hz, escala 150%**. Animação CSS em loop = 240 quadros/s → notch fechado não anima em loop.
- Print de tela para conferir UI: `CopyFromScreen` em bitmap **24 bits** (em 32 bits vem alfa lixo e aparecem "contornos brancos" falsos).
- Build Insider: encostar o mouse no topo central da tela abre um seletor de janelas do Windows (não é do notch).
- Processos abertos pelo terminal do Claude morrem quando o Gustavo fecha os terminais. Para deixar o notch rodando: `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '...' }`.
- Com o **Windows Terminal como terminal padrão**, `powershell -WindowStyle Hidden` pode abrir janela do terminal. PowerShell sem janela: `conhost.exe --headless powershell.exe ...` (conhost é assinado; sai junto com o filho, `HasExited` continua valendo). Usado no atalho, no instalador, no reinício do host e nos scripts do Modo Jogo.
- `notch/claude/hook.js` roda em **toda** sessão do Claude Code (inclusive esta): mudou o hook → testar antes com eventos simulados numa pasta temporária (`LOCALAPPDATA` trocado).
- Em **modo auto**, ferramenta aprovada sozinha não gera `PermissionRequest` (não chega no notch); AskUserQuestion gera sempre e se responde pelo `updatedInput.answers`.
- FPS (`notch2/host/fps.cs`): sessão ETW precisa de admin ou do grupo "Usuários de log de desempenho" (`scripts/fps-permissao.ps1`). `Add-Type` do PowerShell 5.1 compila **C# 5** (sem `?.`, `$""`, `out var`). Para testar sem jogo: janela WPF animada em primeiro plano (WPF apresenta pelo D3D9 no próprio processo); navegador/Electron/WebView2 apresentam pelo processo de GPU, não pelo da janela. Testar o Modo Jogo sem fechar apps: criar só o arquivo `modo-jogo.ativo`
- Notch é NOACTIVATE (nunca pega foco). Para digitar nele: tirar o NOACTIVATE + `FocusWindow` + `$wv.Focus()` e, na interface, desligar o teclado só se o foco não voltar em ~200 ms (ativar a janela faz o campo perder e ganhar foco). Em teste com SendKeys, conferir antes que o foreground é a janela `Notch 2.0` (o título do VS Code também contém "Notch 2.0")
- Área clicável do notch = região da janela (`SetWindowRgn`), que também **recorta o desenho**: não dá para deixar algo visível e sem clique; para liberar o topo, encolher a região ao tamanho exato do que aparece (`reportBounds` com `tight`)
- Anti-cheats instalados: FACEIT AC (driver `FACEIT_AC.sys` carrega no boot; processos `faceitclient`/`faceitservice` só com o AC ligado) e Gamers Club AC (`GCAC.exe`, drivers EMAC). Em tela cheia o notch já some (ShowWindow 0); o FPS é só leitura de eventos ETW, sem injetar nada no jogo
- Monitor externo: quando as telas mudam com o notch aberto, a janela do WebView2 para de desenhar (processo vivo, janela "visível", nada na tela). O host reinicia sozinho (`StateWatch.DisplayKey` + `-Reinicio`). Posição do notch salva em fração da tela (0 a 1). Escala de DPI vem da tela principal (com o externo de principal: 1)
- C# novo no host (`Add-Type`): duas classes `[ComImport]` com o mesmo CLSID no mesmo processo quebram (`new` devolve a classe da outra e o cast falha). Criar pelo CLSID (`Activator.CreateInstance(Type.GetTypeFromCLSID(...))`) e **testar carregando antes os tipos do host**, não só o arquivo novo sozinho
- `Get-NetAdapter` trava por minutos nesta máquina (Hyper-V): no host, usar `System.Net.NetworkInformation.NetworkInterface`
- PowerShell 5.1: **`$(if (...) { ... })` sem valor (ou com `$null`) dentro de uma tabela `@{}` vira `{}` no `ConvertTo-Json`, não `null`** (derrubou a aba Controle do celular em 16/12: `wifi.name = {}`). Em mensagem para a interface: calcular antes numa variável `$null` e pôr a variável na tabela. A interface também se defende (`normalizeControls` em `lib/device.ts`). O mesmo vale para `$x = if (...) { ... }` sem `else` cujo `$x` entra direto na tabela (a variável guarda um "vazio" que também sai `{}`): começar com `$x = $null`. Desde 17/12 o `host-lint` (checagem 10, pela AST) barra os dois casos em qualquer tabela do host (`chave = $(if ...)` ou variável de `if` sem `else`); `$x = $(if ...)` solto, fora de tabela, continua inofensivo
- PowerShell 5.1: `[math]::Max(0, 0.196)` devolve **0** (escolhe a versão de inteiros). Com fração, usar `0.0`
- `powershell.exe` (5.1) aberto a partir do pwsh 7 herda o `PSModulePath` do 7 e não carrega os módulos dele (ex.: `Get-ExecutionPolicy`). O `Notch.cmd` limpa a variável antes de chamar
- Fim de linha: o repo guarda tudo em **LF** (sem `.gitattributes`). No Avell (`core.autocrlf=true`) o working tree é **CRLF**; no ThinkPad (`input`) é LF. Siga o fim de linha que o arquivo já tem e nunca converta um arquivo inteiro. Troca de texto por script (`node -e` com `\n`, `sed`) num arquivo CRLF pode não achar nada e **falhar calada**: usar o Edit tool, ou conferir com `git ls-files --eol` e ver se trocou mesmo
- Dock: app da Store pode não dar AUMID à janela (ex.: Claude Desktop) → casa pelo pacote no caminho `WindowsApps\<Nome>_…__<editor>`. App que abre a janela por processo auxiliar (Steam/`steamwebhelper.exe`) → casa pelo `.exe` do processo pai
- Claude Desktop (aba Code) roda **local** e dispara os hooks (`entrada=claude-desktop`); só a status line não roda. A VM é só do Cowork. O limite de uso vem do cache `~/.claude.json` → `cachedUsageUtilization` (chave interna, só leitura, sem token). No ThinkPad (11/12) essa chave não existe: lá o uso vem da status line do notch (`uso\claude.json`) e do `Claude-Data\<pasta>\plan-usage-history.json` do Desktop, que grava raramente e só a semana (`sd`, sem `fh` desde 27/11). O notch junta tudo numa fonte só (a leitura mais nova vence), sem separar contas. Nunca ler `Claude-Data...config.json` (tem token)
- Uso do Claude ao vivo (14/12): `claude.exe -p /usage --output-format json --no-session-persistence --safe-mode --strict-mcp-config --tools "" --model haiku` roda o `/usage` **local** (`num_turns 0`, custo 0, não gasta cota) e regrava `~/.claude.json` › `cachedUsageUtilization` (no máximo 1x por minuto). `--safe-mode` desliga os hooks do notch. **`claude usage` sem `-p` vira prompt e gasta cota; no Git Bash o `/usage` vira caminho de pasta (`C:/Program Files/Git/usage`) e também vira prompt**: testar pelo PowerShell ou com `MSYS_NO_PATHCONV=1`. O host faz isso sozinho (`host/usage-refresh.ps1`, plano `docs/planos/claude-uso-ao-vivo.md`). O login do `claude` do Avell vence entre 19 e 22/12/2026 (`claude auth login`).
- Orquestração multiagente: ver a seção "Orquestração" abaixo. Não começar fase que o Gustavo não pediu na hora
- `projeto` da sessão do Claude = pasta onde o Claude Code foi aberto (`CLAUDE_PROJECT_DIR`, igual ao título da janela do VS Code, que o foco procura); `titulo` = `ai-title`/`custom-title` do fim do transcript
- O hook de permissão **não pode** usar o estado da sessão para saber se já foi respondido: o `PreToolUse` (async) grava "trabalhando" depois. Usa o marcador `claude\<sessao>.passo`. Log dos pedidos: `%LOCALAPPDATA%\gustavo-notch\hook.log`.

## Regras
1. **Não desinstalar nada sem perguntar.** O Gustavo pediu explicitamente para não remover apps. Prefira desligar/desativar.
2. **Tudo reversível.** Antes de mexer em sistema: `Checkpoint-Computer`. Anote em `LOG.md` o que mudou e como desfazer.
3. **Instalar só via `winget install --id <id> -e`.** Confirme o id com `winget search` antes. Nada de instalador baixado de site aleatório.
4. **Firewall:** o note às vezes fica em rede compartilhada de prédio (perfil Público). **Nunca liberar porta de entrada no perfil Public.** Regras novas: perfil Private, ou restritas à interface do Tailscale.
5. **Comandos de admin:** avise antes, um bloco por vez, e explique em 1 linha o que faz.
6. **Comentários em scripts/configs:** objetivos, diretos e simples, em português — o que faz, o que significa, variáveis usadas. Sem histórico, sem "de onde veio".
7. Performance de jogo (CS2) só se testa **em casa, no cabo**. Fora de casa, não mexa em nada de rede para jogo.
8. Ao terminar cada fase: marque no `PLAN.md`, registre no `LOG.md` e peça para o Gustavo testar.

## Orquestração (padrão das sessões neste projeto)
Modelos do notch (decidido em 11/12, ajustado em 21/12 e 22/12): **orquestradora Opus, esforço médio · planejador Opus, esforço alto (high) · executoras Sonnet (`claude-sonnet-5-5`), esforço alto (high) · buscas e pesquisas simples (subagente) Sonnet, esforço médio**. Vale só para este repo: o orquestrador do Systextil Hub (outro repo, mesmo notebook) segue a configuração dele, tudo Opus. Uma máquina pode trocar os modelos deste repo num `CLAUDE.local.md` da raiz (fora do git).
- A sessão principal é a **orquestradora**: conversa com o Gustavo, decide junto, junta e testa; não implementa fase sozinha (só ajuste de poucas linhas).
- **Planejar/pensar** = agente `planejador` (`.claude/agents/planejador.md`, só lê), como subagente da orquestradora. Plano aprovado vai para `docs/planos/`.
- **Executar** = uma **sessão** por fase (aba Code do Claude Desktop, `start_session` com o `model` da máquina). Se o esforço da executora for maior que o da orquestradora: abrir com o pedido "responda só aguardando", depois `set_session_effort` e mandar "comece" (o esforço novo só vale no turno seguinte), com as regras do `.claude/agents/executor.md`.
  - Nome: **`Hub - notch #N`**, só isso, sem descrição depois. Numeração recomeçou em #1 em 11/12 (antes: `note-setup #1` a `#39`). A orquestradora diz no chat e no `NOTCH2.md` qual fase cada #N pegou.
  - Worktree e branch: o app cria (`.claude/worktrees/<nome>`, branch `claude/<nome>`). O executor só mexe lá.
  - Executora em modelo mais barato que trava duas vezes na mesma fase ou cai no filtro de segurança: reabrir a fase com Opus, esforço alto.
  - Sessões que mexem nos mesmos arquivos rodam uma de cada vez; o que toca `notch2\host` é uma por vez. **Exceção (12/12):** quando o Gustavo pede para aproveitar o limite, abrem-se várias executoras em paralelo e a orquestradora junta **uma por vez**, resolvendo conflitos mantendo os dois lados. Não há mais parada nos 85% de uso. **Limite (22/12): no máximo 4 executoras e 4 planejadores ativos ao mesmo tempo.**
  - **Retomar em outra máquina ou sessão:** ler `docs/retomada.md` (estado, o que está rodando, ordem do que vem, decisões, ritual das executoras e da junção).
- **Como falar das fases com o Gustavo** (pedido dele em 11/12): nada de código solto (AR3, T5, F2...). Sempre **Frente › Fase (parte X de Y)**, com nomes em português simples. Ex.: "Ajustes › Notificações por app (parte 3 de 3)", "Dock › Recentes no menu dos apps". Os códigos ficam só dentro dos planos, como âncora, e quando aparecem vão entre parênteses depois do nome. O quadro vivo do que está em andamento é `docs/quadro.md`: atualizar a cada sessão aberta, juntada ou testada.
- **Economia de tokens:**
  - Fase P (pequena) com plano já escrito vai direto para a executora; planejador só para fase M/G, área nova ou pesquisa.
  - O pedido da executora é curto: aponta a seção do plano (`docs/planos/<x>.md` §N) e o `executor.md`, sem recontar o plano.
  - Na junção a orquestradora lê o `git diff --stat`, os testes e a entrega da executora; abre só os trechos de risco (host, C#, contratos), não o diff inteiro.
  - Testes no notch real se juntam: várias fases testadas numa rodada só com o Gustavo.
- O orquestrador junta (no worktree `git add -A && git diff --cached --binary > x.patch`; na main `git apply -3`), builda, testa no notch real, atualiza `LOG.md` e `NOTCH2.md`, pede o teste ao Gustavo e **commita local, um commit por fase**. Ajuste pequeno (poucas linhas) o orquestrador faz direto.
- **Commit e push:** este repo tem autor local `Gustavo Satig <83300910+GustavoSatig@users.noreply.github.com>` (no ThinkPad o e-mail global e o `gh` são da conta do trabalho). Push liberado desde 07/12: no ThinkPad o `origin` é `git@github-pessoal:GustavoSatig/win-notch-gs.git` (alias SSH próprio da conta pessoal, só deste clone; o `github.com` normal e o `gh` continuam na conta do trabalho).
- **Nunca começar uma fase que o Gustavo não pediu agora**, mesmo que esteja no plano. Roteiro e perguntas pendentes: `NOTCH2.md` › "Roteiro e perguntas pendentes".
- Plano das fases AA–AJ e ponto de retomada antigos: cérebro (só no Avell), `projetos/notch-plano-aa-aj.md` e `sessoes/2026-12-05-notch-retomada.md`.

## Como executar
Siga `PLAN.md` fase por fase, na ordem. Antes de cada fase, mostre o que vai fazer e espere o ok.
Scripts prontos ficam em `scripts/`, configs em `configs/`.
Rodar script: `powershell -ExecutionPolicy Bypass -File .\scripts\<nome>.ps1`
