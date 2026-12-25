# PLAN.md — note-setup

> Só o setup do Avell; o Notch está em [`docs/README.md`](docs/README.md).

**Regra de ouro:** nada deste setup pode tirar FPS. Tudo que roda em segundo plano precisa ser leve **e** fechável pelo Modo Jogo (Fase 6). Medir antes/depois com o overlay do NVIDIA App.

Legenda: [x] feito · [ ] pendente · (G) precisa do Gustavo · (admin) PowerShell como administrador

---

## Fase 0 — Base e limpeza ✅ (feito em 01–02/12/2026)
- [x] Drivers Wi-Fi, Bluetooth e Intel UHD atualizados via Intel DSA (quedas de Wi-Fi resolvidas)
- [x] NVIDIA em dia (621.14)
- [x] Chave do BitLocker confirmada na conta Microsoft (aka.ms/myrecoverykey)
- [x] Win Key Lock desligado no Avell Custom Control
- [x] `ajustes-note.ps1`: inicialização enxuta, telemetria Intel desativada, tarefas da conta antiga desativadas, firewall de dev só em rede privada, Wi-Fi sem economia de energia
- [ ] (G) Ativar **limite de carga** (60–80%) no Avell Custom Control, se existir
- [ ] (G) Calibrar bateria **uma vez**: descarregar até ~5–10% e carregar até 100% sem parar
- [ ] (G) Configurações → Windows Update → Programa Windows Insider → **Parar de obter builds** → sair na próxima versão (26H2)
- [ ] (opcional) Regra de firewall "LINK" (jogo Meccha Chameleon) → `Set-NetFirewallRule -DisplayName "LINK" -Profile Private`

---

## Fase 1 — Touchpad
Objetivo: touchpad gostoso de usar quando estiver sem mouse.

1. [x] Configurações do touchpad (feito pelo Claude em 02/12):
   - Touchpad desliga quando o mouse está conectado
   - "Tocar duas vezes e arrastar" desligado (conflita com o arrastar de 3 dedos)
   - **3 dedos** deslizar: Nada (reservado pro ThreeFingerDrag) · toque com 3 dedos: abrir pesquisa (mantido)
   - **4 dedos** deslizar: alternar apps (←→), visão de tarefas (↑), mostrar área de trabalho (↓)
   - Sensibilidade: média (mantida, evita toque acidental com a palma)
2. [x] ✅ (instalado; confere no `LOG.md` de 02/12: convive com o toque duplo e arrastar, não abre mais com o Windows) Instalar **ThreeFingerDragOnWindows** (arrastar janelas/selecionar texto com 3 dedos, estilo macOS)
   `winget install --id ClémentGrennerat.ThreeFingerDrag -e`
   - Abrir pelo ícone da bandeja → ativar "iniciar com o Windows"
3. [ ] (G) Testar: arrastar janela com 3 dedos, alternar apps com 4 dedos.

---

## Fase 2 — Notch / barra de dados ✅ (superada pelo Notch 2.0; o YASB foi descartado em 02/12)
> **Estado (16/12/2026):** esta fase foi **superada**: o notch próprio (`notch2/`) fez o papel da barra de dados. Os passos de YASB abaixo ficam só como histórico e não serão feitos.
> **Atualização (02/12):** Notch 2.0 (WebView2 + React) em andamento em `notch2/` → ver `NOTCH2.md`. Fase 1 (prova de conceito) ✅, Fase 2 (Claude Code) ✅, Fase 3 (mídia) ✅, Fase 4 (controles + sistema) ✅, Fase 5 (Modo Jogo + iniciar com o Windows) ✅.
> **Decisão (02/12):** Dynamic Island bloqueado pelo **Smart App Control** (ligado, Gustavo mantém). YASB descartado (ele quer notch, não barra).
> **Caminho escolhido: notch próprio** em `notch/notch.ps1` — **PowerShell + WPF** (só componentes assinados pela Microsoft).
> Electron testado e descartado: SAC bloqueia DLLs não assinadas dele (ffmpeg.dll, vk_swiftshader.dll, binding nativo do extract-zip). Código antigo em `notch/_electron-antigo/`.
> Protótipo v0.2: pílula no topo com hora + CPU, expande no hover com CPU/RAM. Rodar: `powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch\notch.ps1`
> ⚠️ ~~Não usar `Add-Type` com código C#~~ **Regra antiga, vale o contrário hoje (16/12):** `Add-Type` compila em memória e passa no Smart App Control; o host do Notch 2.0 depende disso (ver `CLAUDE.md` › Lições aprendidas). O que o SAC barra é exe/dll **sem assinatura gravado em disco**.
> Próximos módulos: GPU/temperatura (`nvidia-smi`), música (controles de mídia do Windows), sessões do Claude Code (hooks → HTTP local 127.0.0.1), botões Modo Jogo/Normal/Turbo.
> v0.6: abas Agora/Controles/Sistema, ícone real do app quando não há capa, brilho/volume/Wi-Fi/Bluetooth/Modo Jogo/Avell, e **mini agente**: aviso automático quando sessão do Claude pede algo (vermelho) ou termina (verde, com resumo da última resposta lido do transcript pelo hook.js).
> Meta de leveza: <1% CPU parado, <150 MB RAM. Fecha no Modo Jogo. (16/12: a meta de RAM do notch hoje é **200 MB**, em `NOTCH2.md`; os 150 MB daqui foram superados, porque o WebView2 sozinho passa disso.)
> ⚠️ Evitar módulos npm nativos (.node sem assinatura podem ser barrados pelo SAC) — preferir chamar ferramentas assinadas (nvidia-smi, powershell).

### (histórico) opções avaliadas
Objetivo: ver CPU, GPU, RAM, temperatura, rede e mídia sempre à vista no topo da tela.

Escolha: **YASB** (Yet Another Status Bar) — config em YAML + CSS, fácil de versionar nesta pasta.
Alternativa forte: **Dynamic Island for Windows** (github.com/HeyyCzer/windows-dynamic-island) — notch com sessões do Claude Code (status, pedidos de permissão, limites do plano), música e monitor de sistema.
⚠️ Projeto pequeno (~16 estrelas). Ele edita `~/.claude/settings.json` (hooks) e pode ler o token em `~/.claude/.credentials.json` → **revisar o código antes de instalar**.
Plano B sem terceiros: YASB + widget de mídia + widget custom lendo um arquivo de status escrito pelos **hooks do Claude Code**.
**Revisão de código feita (02/12, commit de 01/12/2026):**
- Token do Claude só vai para `https://api.anthropic.com/api/oauth/usage` (endpoint do `/usage`), com limite de 1 req/min
- Servidor de hooks escuta só em `127.0.0.1` (não exposto na rede do prédio)
- Tokens próprios (Spotify, GitHub, Google Agenda) ficam no Gerenciador de Credenciais do Windows
- Feito em Tauri (Rust + WebView2): mais leve que Electron
**Recomendação: Dynamic Island**, com os módulos GitHub e Agenda desligados se não usar. Fecha no Modo Jogo.

**Personalizar sem fork:** o app tem **sistema de plugins** (docs/plugins no repo) e **API local** em `http://127.0.0.1:5199`.
- Plugin próprio `gustavo-control` (HTML/JS, pasta `plugins/gustavo-control` aqui): botões **Modo Jogo / Normal / Turbo**
  - Permissão `launch:` só aceita exe em $HOME/$APPDATA/$LOCALAPPDATA/$DOCUMENTS/$PROGRAMFILES ou URI scheme
  - Solução: registrar um URI scheme próprio (ex.: `notesetup:`) que chama os scripts → permissão `launch:notesetup:`
- `modo-jogo.ps1` / `modo-normal.ps1` avisam o notch via `POST /notify` (ex.: "Modo Jogo ativo")
- Fork (GPL-3.0) só se precisar mudar o núcleo do app — uso pessoal é livre; se distribuir, tem que manter GPL e abrir o código

> ✅ Superada pelo Notch 2.0 (16/12): os itens 1 a 7 abaixo não serão feitos.

1. [ ] Confirmar id e instalar: `winget search yasb` → `winget install --id <id> -e`
2. [ ] Ler a documentação oficial (github.com/amnweb/yasb) para os nomes certos de widgets
3. [ ] Criar `configs/yasb/config.yaml` e `configs/yasb/styles.css` nesta pasta
   - Esquerda: workspaces / app ativo
   - Centro: relógio + mídia (Spotify)
   - Direita: CPU %, RAM %, GPU (se houver widget), temperatura, tráfego de rede, Wi-Fi, bateria, volume
   - Visual: tema escuro, cantos arredondados, fonte com ícones (instalar Nerd Font se o widget pedir)
4. [ ] Apontar o YASB para os arquivos desta pasta (link simbólico ou cópia para a pasta de config dele)
5. [ ] Ligar "iniciar com o Windows"
6. [ ] Dentro do jogo: overlay do **NVIDIA App** (Alt+R) para FPS/temperatura — não usar a barra no CS
7. [ ] (G) Ajustar visual até ficar do gosto dele

⚠️ YASB roda em Python/Qt: medir CPU/RAM dele parado (meta: <1% CPU, <150 MB). Fecha no Modo Jogo.
⚠️ Se na Fase 5 o Gustavo escolher **Seelen UI**, ele já tem barra própria e substitui o YASB.

---

## Fase 3 — Controle pelo celular
Objetivo: abrir apps, controlar mídia, mouse/teclado e mandar arquivos do celular — inclusive fora de casa — sem expor o note na rede do prédio.

1. [x] Celular: **Android** → KDE Connect completo (app na Play Store / F-Droid)
2. [x] Instalar **Tailscale**: `winget install --id Tailscale.Tailscale -e` → [x] (G) login no note e no celular com a mesma conta
3. [x] Instalar **KDE Connect**: versão da Microsoft Store (`9N93MRMSXBF0`, assinada → passa no SAC)
4. [x] Firewall: regras de entrada que a Store criou (Any) restritas à **interface do Tailscale** por `scripts/celular-firewall.ps1` (sem regra nova)
   ```powershell
   # Libera o KDE Connect apenas pela rede privada do Tailscale (vizinhos do prédio não alcançam)
   New-NetFirewallRule -DisplayName "KDE Connect (Tailscale)" -Direction Inbound -Protocol TCP -LocalPort 1714-1764 -InterfaceAlias "Tailscale" -Action Allow
   New-NetFirewallRule -DisplayName "KDE Connect (Tailscale) UDP" -Direction Inbound -Protocol UDP -LocalPort 1714-1764 -InterfaceAlias "Tailscale" -Action Allow
   ```
   Se o KDE Connect criar regras próprias no perfil Public durante a instalação → mudar para Private.
5. [x] Parear o celular pelo **IP do Tailscale** do note (`100.x`, em `tailscale ip -4`) em "Adicionar dispositivo por IP"
6. [x] Criar **comandos remotos** no KDE Connect (plugin "Executar comandos") com `scripts/celular-comandos.ps1`, todos pelo `scripts/celular.ps1 -Acao <ação>` (lista fechada; log em `%LOCALAPPDATA%\gustavo-notch\celular.log`):
   `powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "<pasta do repo>\scripts\celular.ps1" -Acao <ação>`
   ações: discord, opera, spotify, steam, code, bloquear, dormir, modo-jogo, modo-normal, desligar (60 s), cancelar-desligar
   - Abrir Discord, Opera GX, Spotify, Steam, VS Code
   - Bloquear tela: `rundll32.exe user32.dll,LockWorkStation`
   - Suspender / desligar (com confirmação)
   - Volume/mídia já vêm prontos no plugin de multimídia
7. [x] (G) Testar do celular no 4G (fora do Wi-Fi) para confirmar que funciona por fora — **funcionou (02/12)**

---

## Fase 4 — Performance (fazer em casa, no cabo)
1. [ ] **WSL/Docker**: limitar RAM do WSL com `configs/.wslconfig` (copiar para `%USERPROFILE%\.wslconfig`) → `wsl --shutdown`
2. [ ] **Avell Custom Control**: perfil "Desempenho/Turbo" na tomada para jogar, "Equilibrado" no dia a dia
3. [ ] **GPU dedicada**: Configurações → Sistema → Tela → Gráficos → `cs2.exe` → Alto desempenho (RTX 4060)
4. [ ] **Modo de Jogo** ligado; **Agendamento de GPU acelerado por hardware** ligado
5. [ ] **NVIDIA App**: CS2 com configuração manual (sem "otimizar" automático), Low Latency ligado
6. [ ] **Discord**: desligar overlay in-game; se tiver engasgo, desligar aceleração por hardware
7. [ ] **Opera GX**: GX Control → limitador de RAM/CPU ativado durante jogo
8. [ ] **VS Code**: desativar extensões pesadas por workspace
9. [ ] (G) Testar CS2: FPS médio e 1% low antes/depois (overlay do NVIDIA App)

Nada de "otimizadores" de RAM, debloaters agressivos ou tweaks de registro sem explicação.

---

## Fase 6 — Modo Jogo + Turbo da Avell
Objetivo: um botão (atalho de teclado e/ou celular) que deixa o note 100% pro jogo, e outro que volta ao normal.

Scripts: `scripts/modo-jogo.ps1` (aceita `-Simular`) e `scripts/modo-normal.ps1` — botão "Modo Jogo" no notch (aba Controles)
- **Regra (Gustavo):** fecha tudo, **menos** Steam, Discord, FACEIT, Gamers Club, anti-cheats, o jogo, Spotify, Razer, NVIDIA, Avell, Windows, terminais e o notch
- Apps com janela: `CloseMainWindow()` (fecha educadamente, app pergunta se tiver algo não salvo) · Docker/Notion/Teams/ThreeFingerDrag: encerrados · `wsl --shutdown`
- Marcador `%LOCALAPPDATA%\gustavo-notch\modo-jogo.ativo` → notch para de atualizar e mostra 🎮
- ⚠️ Troca de modo de energia via `Add-Type` (P/Invoke) **removida** (histórico; hoje `Add-Type` em memória passa no SAC e o notch usa isso)
- Modo Jogo: fecha YASB, ThreeFingerDrag, Docker, Notion, Teams · `wsl --shutdown` · Windows em **Melhor desempenho**
- Modo Normal: volta energia para Equilibrado e reabre a barra e o gesto

1. [ ] Completar a lista de processos em `modo-jogo.ps1` com o nome real dos executáveis depois das fases 1–3 (`Get-Process`)
2. [ ] Preencher os caminhos em `modo-normal.ps1`
3. [x] ✅ **Turbo da Avell** (feito: `scripts/avell-modo.ps1`, no notch e no celular) — investigar nesta ordem, parar no primeiro que funcionar:
   a. (G) Atalho físico: procurar tecla/Fn de modo de desempenho no teclado (ícone de velocímetro/ventoinha) ou botão perto do power
   b. Testar se o Avell Custom Control reage ao modo de energia do Windows (trocar o slider e ver se o perfil da Avell muda junto)
   c. Automação da interface do Avell Custom Control (UI Automation via PowerShell) para clicar em "Turbo" — último recurso, pode quebrar com update do app
   ✅ **Implementado (a calibrar):** `scripts/avell-modo.ps1 -Modo Office|Balance|Turbo` via UI Automation (assinada). `-Listar` salva os elementos em `avell-elementos.txt` para calibrar os nomes. Modo Jogo → Turbo, Modo Normal → Balance; chips no notch (aba Controles).
   d. **Menu da bandeja da Avell** (ícone na bandeja → Mode Selecting → Office / Balance / Turbo / Custom): automatizar esse menu é mais estável que a janela do app
   ⚠️ **Nunca** usar ferramentas que escrevem direto no EC/BIOS (controle de ventoinha de terceiros) — risco de travar hardware
4. [x] ✅ Gatilhos (feitos em parte, 16/12: botão Modo Jogo no notch e no celular existem; o atalho de teclado pelo PowerToys e a detecção automática do `cs2.exe` **não** foram feitos e não estão no quadro) (escolher com o Gustavo):
   - Atalho de teclado via **PowerToys → Keyboard Manager → Atalho → Executar programa** (ex.: Ctrl+Alt+J = modo jogo, Ctrl+Alt+N = normal)
   - Botões no **KDE Connect** (Fase 3) → acionar do celular
   - (opcional) Automático: tarefa que detecta `cs2.exe` abrindo e roda o modo jogo
5. [ ] (G) Teste em casa, no cabo: CS2 com e sem Modo Jogo, comparar FPS médio e 1% low

---

## Fase 5 — Barra de tarefas mais bonita (depois) — **obsoleta (16/12)**: o dock e a barra do próprio notch substituíram o Windhawk e o Seelen UI (`docs/historico/referencias-ferramentas.md` os deixa de fora)
- [ ] (G) Escolher: **Windhawk** (mods pontuais, ex. Taskbar Styler — mantém o Windows) ou **Seelen UI** (troca tudo: dock + barra + menu; substitui o YASB)
- [ ] Atenção: build Insider pode quebrar mods de taskbar após updates — preferir o que for fácil de desligar
