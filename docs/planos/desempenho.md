# Desempenho › O notch quase não gastar nada (em jogo e no dia a dia)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (20/12/2026, só leitura e medição). Base `main` em `478bd70` (v0.6.0). Frente **Desempenho**, 6 partes (âncoras DS1 a DS6). **[V]** = medido ou conferido no código. **[S]** = suposição ou estimativa. Slots de prévia: **140 e 141**. Sem resposta às perguntas do §5, vale a recomendação.
> Status: aguardando o ok do Gustavo para começar (pedido de planejar em 20/12). Vai rodar no Avell junto com o `celular-conexao.md`: ordem, dependências, medição de base e pedidos prontos em `docs/planos/ondas-celular-desempenho.md`.

## 0. Medição de hoje (ThinkPad, instância aberta, só leitura)
Ryzen 7 7735HS (16 threads), Radeon integrada, escala 125 %. Notch aberto às 20:29 com `-Reabrir`, medido entre 20:49 e 21:05, fechado e parado. Ajustes: Modo Notch, hora **com segundos**, chip CPU/RAM, música, celular e "notch inteiro no celular" ligados, Claude Desktop aberto. Ferramentas: `Get-Process`, `Win32_PerfRawData_PerfProc_Thread` (trocas de contexto), contadores de GPU e leitura dos filhos a cada 0,4 s.

**Fechado, parado [V]** (janelas de 60 a 66 s; "% de 1 núcleo"; trocas/s ≈ quantas vezes acorda):

| Processo | CPU | Trocas/s | RAM WS (privada) |
| :--- | ---: | ---: | ---: |
| host (powershell.exe) | **2,7 a 3,1 %** | **~200** | 154 MB (242) |
| WebView2 GPU | 0,96 % | 92 | 157 MB (174) |
| WebView2 renderer | 0,80 % | 56 | 119 MB (66) |
| WebView2 browser | 0,05 % | 2,6 | 111 MB (28) |
| WebView2 network, storage, crashpad | 0 | ~0 | 33 + 20 + 13 MB |
| ponte do celular (node + conhost) | 0,16 % | 2,4 | 63 + 8 MB |
| **Total** | **~4,8 % de 1 núcleo (~0,3 % da CPU)** | **~355** | **~677 MB** |

- Threads do host [V]: a principal gasta 1,48 % com ~32 trocas/s. Uma criada logo depois do `ready` gasta **0,6 a 1,3 %** com ~91 trocas/s (suspeita: leitura da tela do Claude Desktop pela UI Automation [S]). Outra gasta 0,1 % com ~69 trocas/s (suspeita: espiã da bandeja [S]).
- GPU [V]: 3D em 0,33 % da integrada, só no processo de GPU do WebView2; 37 MB dedicados e 71 MB compartilhados.
- Filhos [V]: o `powershell.exe` do adaptador do Trabalho a cada poucos minutos; o `claude.exe /usage` a cada ~31 min, com 6 a 45 s de duração.
- Em 02/12 eram 0,47 % de um núcleo e ~234 MB: hoje ~10× a CPU e ~3× a RAM [V os números; S a comparação, feita no Avell e com menos recursos].

**Não medido [S]:**
- **Aberto:** o `notch-breathe` roda em loop com o painel aberto (`index.css` l. 85) [V]; no Avell, 240 quadros/s de composição enquanto aberto [S].
- **Modo Jogo:** criar o `modo-jogo.ativo` à mão manda os pedidos de todas as sessões do Claude para o terminal; não foi criado. Pelo código seguem ligados: mídia a cada 3 s, chip a cada 3 s, espelho a 4 Hz, bateria HID a cada 2 min, agenda, impressora, celular a cada 5 s, relógio e FPS a 1 Hz [V].
- **Tela cheia:** o host só esconde a janela (`ShowWindow 0`, `monitors.ps1` l. 184-189); não há `IsVisible`, `TrySuspendAsync` nem `MemoryUsageTargetLevel` [V]. O renderer provavelmente continua com relógio, timers e desenho [S].

**Base no Avell (21/12, `scripts/medir-notch.ps1`) [V]:** i9-12900HX (24 threads), notch aberto às ~9h35 com `-Reabrir`, cena `fechado` medida às 9h54 por 60 s, ajustes como estão no Avell. JSON fora do repo em `C:\Projetos\Pessoal\notch-medicao\`.

| Papel | CPU (% de 1 núcleo) | Trocas/s | WS MB (privada) |
| :--- | ---: | ---: | ---: |
| host | **1,24** | **175** | 121 (235) |
| WebView2 GPU | 0,75 | 71 | 95 (98) |
| WebView2 renderer | 0,41 | 61 | 117 (60) |
| WebView2 browser, utilitários, crashpad | 0 | ~3 | 125 + 34 + 22 + 13 |
| ponte do celular (node + conhost) | 0,36 | 7 | 54 + 16 |
| **Total (10 processos)** | **2,76** | **316** | **595 (505)** |

GPU 3D 0,11 %, 36 MB dedicados; 270 threads, 5338 handles; nenhum filho novo na janela. **Cenas que dependem do Gustavo** (aberto com o mouse em cima, sem segundos, sem Claude Desktop, sem espelho, tela cheia com vídeo e com CS2, Modo Jogo) ficaram para a rodada de testes com ele; DS2 e DS4 abriram comparando com o `fechado`.

**Depois das partes DS1 a DS6 (21/12, 15h46, cena `fechado-ondas`, 60 s, notch reaberto às 15h44, fora da janela da consulta de uso do Claude) [V]:** total **1,94 % de 1 núcleo** (−30 %), **137 trocas/s** (−57 %), 638 MB WS (452 privada; +43 MB, notch recém-aberto). Host 1,24 % e 90 trocas/s (era 175); WebView2 GPU 0,21 % (era 0,75) e 22 trocas/s (era 71); renderer 0,10 % (era 0,41) e 11 trocas/s (era 61); ponte 0,36 %. GPU 3D 0,02 % (era 0,11), 22 MB dedicados; nenhum filho novo. A medição das 11h30 (`fechado-ds234`, 7,71 %) não vale: a consulta `claude /usage` rodou dentro da janela.

## 1. Onde está o gasto
1. **Ninguém dorme em jogo nem em tela cheia [V].** Pausam só uso ao vivo, Trabalho, notificações, tecla Win, Alt+Tab e aviso das teclas. O WebView2 nunca é avisado de que está escondido.
2. **Leitura da tela do Claude Desktop [V]** (`claude-desktop.cs`): `FindAll` de botões a cada 2,5 s (~50 ms pelo comentário). Para só no Modo Jogo, não em tela cheia. Um cliente UIA lendo um app Chromium também costuma deixar a acessibilidade dele ligada, pesando no próprio Claude Desktop [S].
3. **Espelho do celular [V]** (`phone-mirror.ps1` l. 334 e 359): timer de 250 ms sempre ligado com a opção ativa, mesmo sem celular olhando.
4. **Mídia pelo WinRT a cada 3 s com o notch fechado [V].** Sem sessões, 0,1 ms [V]; com Spotify ou navegador tocando, 5 a 20 ms [S]. Medir no Avell antes de mexer.
5. **`nvidia-smi` como processo novo** a cada 10 s na partida (`fps.ps1` l. 76-83) e a cada 2 s com a aba Controle aberta [V].
6. **Handle no processo do jogo [V no código]:** `Start-GameRun` lê `$proc.MainModule` do app em tela cheia quando "Pausar FPS com anti-cheat" está desligado (o padrão): abre handle no `cs2.exe` com o FACEIT ligado. Efeito no anti-cheat [S], mas vai contra a regra do próprio projeto.
7. **Relógio com segundos:** uma repintura por segundo; processo de GPU ~1 % e renderer ~0,8 % [V o total; S a parte do relógio].
8. **Ainda rodam em jogo [V]:** bateria HID (a cada 2 min), agenda (15 min), impressora (60 s), chip CPU/RAM (3 s), celular (5 s, mais o `estado.json` a cada 10 s).
9. **Já está certo [V]:** o `StateWatch` em C#, os vigias de pasta, os ganchos de teclado soltos em jogo, o Neko parando com Modo Jogo e `document.hidden`; o notch fechado não tem loop.
10. **`TrimMemory`** depois de fechar o painel só tira páginas da RAM (a privada não cai) [V]; vale só no sono profundo.

## 2. Meta e modo sono
**Níveis** (função pura `Get-SleepLevel` no host):

| Nível | Quando | O que acontece |
| :--- | :--- | :--- |
| `awake` | o normal | nada muda |
| `light` (jogo visível) | Modo Jogo com o notch na tela, ou jogo em tela cheia **na outra tela** | o host pausa ou espaça o que não aparece; FPS ao vivo continua; interface sem segundos |
| `hidden` (vídeo) | tela cheia de navegador ou player (`$NOT_GAMES`) na tela do notch | WebView2 com `IsVisible = false`; host pausa mídia e chips |
| `deep` (jogo) | tela cheia na tela do notch **e** (Modo Jogo ligado **ou** o app da frente não está em `$NOT_GAMES`) | o do `hidden` + `TrySuspendAsync`, `MemoryUsageTargetLevel = Low`, mensagens para a interface guardadas (a última de cada tipo) e entregues ao acordar, `TrimMemory` do host 3 s depois |

**Sempre ligado (lista branca, com teste):** `StateWatch` (batimento, tela cheia, anti-cheat); vigias de pasta do Claude com `Update-Claude` e o `$claudeTimer` de 15 s; ponte do celular e `$phoneTimer` (o aviso de permissão continua chegando no celular); API local; **`$dockReserveTimer`** (o conserto do mouse deslocado no CS2 não pode parar); `$screenFsTimer`; espiã da bandeja; FPS da partida (ETW e `$fpsTimer` no `light`).

**Pedido de permissão do Claude:** no `deep` e no `hidden` chega ao celular como hoje; ao sair da tela cheia o estado guardado aparece no notch. No Modo Jogo nada muda (o hook já manda para o terminal).

**Números-alvo:**

| Cena | Hoje | Meta |
| :--- | :--- | :--- |
| Fechado, parado: host | 2,7 a 3,1 %, ~200 trocas/s [V] | **≤ 0,7 %, ≤ 60 trocas/s** |
| Fechado: WebView2 (somado) | ~1,8 %, ~150 trocas/s [V] | **≤ 1,0 % com segundos, ≤ 0,3 % sem** |
| Fechado: tudo somado | ~4,8 %, ~677 MB [V] | **≤ 1,5 % de um núcleo, ≤ 700 MB sem crescer em 8 h** |
| `deep` (jogo em tela cheia) | ≈ fechado + `nvidia-smi` [S] | **host ≤ 0,3 % e ≤ 30 trocas/s; renderer ~0; GPU ≤ 0,1 %; nenhum processo novo (só `nvidia-smi` a cada 30 s até a DS5); RAM ≤ 450 MB [S]** |
| `light` (Modo Jogo, jogo em janela) | ≈ fechado [S] | host ≤ 0,8 %, só o FPS a 1 Hz de extra |
| Acordar | — | desenha em ≤ 1 s, sem reiniciar o host |

## 3. Fases
Ordem do host (uma por vez): **DS1 → DS2 → DS3 → DS5**. Em paralelo: **DS4** (só interface) com a DS2; **DS6** (só Linux) com qualquer uma.

### Desempenho › Medir o notch (parte 1 de 6) (DS1), P, só `scripts/`
**Arquivos (exclusivos):** novos `scripts/medir-notch.ps1` e `scripts/testes/medir-notch.test.ps1`.

**Contrato** (PowerShell 5.1, BOM, **só leitura**, nunca fecha nem reinicia nada):
- Parâmetros: `-Segundos 60`, `-Cena <texto>` (`fechado`, `aberto`, `jogo`, `telacheia-video`, `telacheia-jogo`, `sem-desktop`...), `-Saida <pasta>` (padrão `%TEMP%\notch-medicao`), `-Threads` (as 8 threads do host que mais gastam), `-Comparar <a.json>,<b.json>`.
- Achar o notch: o `powershell.exe` cuja linha de comando casa `-File\s+"?[^"]*\\notch2\.ps1` (a regex do `notch2.ps1` l. 43) e todos os descendentes.
- Papéis: `host`, `webview2-browser`, `webview2-gpu`, `webview2-renderer`, `webview2-utility:<sub>`, `webview2-crashpad` (pelo `--type=`/`--utility-sub-type=`), `ponte` (`node` com `phone\server.js`), `conhost`, `outro`.
- Medidas por papel: CPU em % de um núcleo (delta do `TotalProcessorTime`), trocas/s (duas leituras de `Win32_PerfRawData_PerfProc_Thread` por `IDProcess`), WS e privada em MB, threads, handles, 3D da GPU (média a cada 2 s de `GPUEngine`) e memória da GPU.
- Filhos novos (leitura a cada 0,5 s): só nome do exe e papel (`trabalho`, `uso`, `nvidia-smi`, `outro`). **Nunca grava linha de comando.**
- Estado do notch: `modo-jogo.ativo`, `notch.modo` e `fechado.segundos` do `config.json`, e as linhas do `notch2.log` do período que começam com `Sono:`, `Tela cheia` ou `FPS:`.
- Saída: tabela no console e `medicao-<cena>-<yyyyMMdd-HHmmss>.json` = `{ formato: 1, cena, inicio, segundos, maquina (só o nome da CPU), notch: { modoJogo, modo, segundos }, processos: [ { papel, pid, cpuNucleoPct, trocasPorS, wsMb, privMb, threads, handles, gpu3dPct, gpuDedMb, gpuCompMb } ], total, filhos: [ { hora, nome, papel } ], threadsHost: [ { tid, inicio, cpuNucleoPct, trocasPorS } ], log }`. `-Comparar` imprime antes, depois e a diferença.
- No cabeçalho: a consulta WMI gasta CPU no `WmiPrvSE`, fora do notch.

**Passos:** funções puras (`Get-NotchProcessTree`, `Get-ProcessRole`, `Measure-Delta`, `Compare-Measurement`); coleta; saída; teste com listas falsas (árvore, papéis, comparação, nenhuma linha de comando no JSON).
**Testes da executora:** parser, `medir-notch.test.ps1` e **uma** rodada de `-Segundos 10` contra o notch aberto.
**Rodada de base (orquestradora)**, ThinkPad e Avell, 60 s cada: `fechado`; `aberto`; `sem-segundos`; `sem-desktop`; `sem-espelho`; `telacheia-video` (YouTube em F11); no Avell `telacheia-jogo` (CS2 sem partida FACEIT) e `jogo` (Modo Jogo pelo botão). Números no `LOG.md` e na §0.

### Desempenho › Sono em jogo e tela cheia (parte 2 de 6) (DS2), M, host + interface
**Arquivos:**
- Host: novo `notch2/host/sleep.ps1`; `notch2.ps1` (carrega depois do `api.ps1`, roteia `awake`, lê `wakeAck` no `ready`, para o timer do sono no `Closed`), `window.ps1` (`Send-ToUi`/`Send-ToUiJson` guardam a mensagem enquanto a interface dorme), `monitors.ps1` (`Update-FullscreenHide` chama `Enter-UiHidden`/`Exit-UiHidden` em volta do `ShowWindow` e depois `Update-NotchSleep`), `fps.ps1`.
- Testes: novos `notch2/host/testes/sono.test.ps1` e `notch2/host/testes/fakes/tela-cheia.ps1`.
- Interface: `contracts/messages.ts`, `hooks/use-click-area.ts` (`ready` com `wakeAck: true`), novo `lib/wake.ts` com teste, o ponto que escuta mensagens do host (perto do `use-game`), `lib/remote.ts` (`wake` não espelhado; conferir `notch-remoto.test.mjs` e as listas do `phone/mirror.js` e `host/phone-mirror.ps1`).
- Doc: `CONTRATOS.md` §2.1. Não tocam: `closed-pill.tsx`, `index.css` (DS4), `notch2/linux` (DS6).

**Contratos:** `ready` U->H com `wakeAck?: boolean` (sem ele o host não cobra a resposta); `wake` H->U `{ id }`; `awake` U->H `{ id }` no primeiro `requestAnimationFrame` depois do `wake`. Log só com texto fixo: `Sono: <nível> (<motivo>)` (`modo jogo`, `tela cheia jogo`, `tela cheia video`, `outra tela`), `Sono: WebView2 não suspendeu`, `Sono: sem resposta ao acordar, refazendo`, `Sono: sem resposta de novo, reiniciando`. `NOTCH_SLEEP=0` desliga o sono (diagnóstico).

**Passos:**
1. **`sleep.ps1` puro:** `Get-SleepLevel(gameOn, fullscreen, fsHidden, fsGame)`; tabela `$SLEEP_PAUSE` (MAIÚSCULAS) com timer, ação por nível e ação de acordar:
   - `mediaTimer` (`light` 10 s; `hidden`/`deep` para; ao acordar `Reset-MediaCache` + `Update-Media`);
   - `miniSystemTimer` e `miniPowerTimer` (param no `hidden`/`deep`);
   - `batteryTimer` (para em todos; ao acordar lê se a última tem mais de 2 min);
   - `agendaTimer` (para em todos; ao acordar busca se a última tem mais de 15 min);
   - `printerTimer` (para no `hidden`/`deep`);
   - `phoneMirrorTimer` (para em todos: o espelho já é recusado em jogo e tela cheia);
   - `dockStatusTimer`, `dockFallback` e `trayTimer` (param no `hidden`/`deep`);
   - `gameGpuTimer` (10 s → 30 s em todos);
   - Claude Desktop: `Stop-DesktopQuestions` em todos; ao acordar `Start-DesktopQuestions` só se estava ligado.
   - Lista branca em outra constante, conferida pelo teste.
2. **Entrar/sair:** guarda `IsEnabled` e `Interval`, aplica, loga; ao sair devolve, religa só o que estava ligado (ou que um módulo religou no meio) e roda as ações de acordar. Timer inexistente é pulado sem erro.
3. **`Enter-UiHidden`** (antes do `ShowWindow 0`): `Set-PanelOpen $false`, `$wv.Visibility = 'Hidden'`; no `deep`, `MemoryUsageTargetLevel = 'Low'`, `TrySuspendAsync()` (sem esperar; `IsSuspended` conferido 2 s depois, falha no log), `$script:uiAsleep = $true` e `$trimTimer` depois de 3 s. Tudo em `try/catch`.
4. **`Send-ToUi`/`Send-ToUiJson` com `$script:uiAsleep`:** guarda o objeto num `OrderedDictionary` por `type` (`type|key` no `image`), a última versão vai para o fim, imagens limitadas a 50; `Send-Image` passa pelo mesmo caminho.
5. **`Exit-UiHidden`** (antes do `ShowWindow 4`): `Visibility = 'Visible'`, `MemoryUsageTargetLevel = 'Normal'`, `uiAsleep = $false`; entrega a fila pelo `Send-ToUi` normal; depois do `ShowWindow 4`, `wake` com `id` novo e, com `wakeAck`, timer de 4 s. Sem `awake`: `Hidden` e `Visible` de novo e mais 4 s; sem resposta e fora de tela cheia, reinicia o host como o `displayTimer` (`-Reinicio`).
6. **`fps.ps1`:** `Start-GameRun` marca `$script:fsGame` antes dos `return`; **tira o `MainModule`** (título pelo `ProcessName`, sem handle no jogo); `Test-AnticheatBlock` usa `$script:stateWatch.AnticheatOn` quando existe; `$gameGpuTimer` a 30 s; `Stop-GameRun` zera o `fsGame`.
7. **Ordem:** tela cheia muda → `Start-GameRun`/`Stop-GameRun` → `Update-FullscreenHide` → `Update-NotchSleep`; também ao trocar o `gameOn` e no tique do `$screenFsTimer`. O `gameSummary` fica na fila e sai ao acordar.
8. **Interface:** `lib/wake.ts` responde `awake` no próximo quadro; nada visual.
9. **`CONTRATOS.md` §2.1:** `wake`, `awake`, `wakeAck` e o parágrafo "Sono".

**Testes da executora:** parser, `host-lint`, `cs-bundle`; `sono.test.ps1` (padrão `Import-HostFunctions` + `New-FakeTimer` do `bateria-fechada.test.ps1`): níveis; entrar e sair de cada nível (os desligados continuam desligados); lista branca intocada, **principalmente o `dockReserveTimer`**; fila por tipo, ordem e limite de imagens; no `deep` nenhum `PostWebMessageAsJson` num `core` falso; `wake` sem resposta chama refazer e depois reiniciar (falsos); `NOTCH_SLEEP=0`. Os testes da área: `tela`, `vigia-anticheat`, `celular-espelho`, `bateria-fechada`, `modos`, `miniaturas`. Interface: `tsc`, lint, o teste novo e `notch-remoto.test.mjs`. `host-snapshot.ps1 -Base` vai mudar: rodar com `-Self` e explicar. **Não rodar** o `fakes/tela-cheia.ps1` (abre janela).

**Roteiro real:** `medir-notch.ps1` em cada cena, comparando com a base. YouTube em F11 → `Sono: hidden`, renderer e GPU perto de 0, ponte viva, ao sair desenha em ≤ 1 s. `fakes/tela-cheia.ps1` por 2 min → `Sono: deep`, `IsSuspended` no log; um pedido de permissão chega ao celular e aparece no notch ao sair. Modo Jogo com jogo em janela → `light`, FPS ao vivo. No Avell, partida de CS2: mouse do dock certo, resumo ao sair, nenhum `nvidia-smi` a cada 10 s, "Telas voltaram ao que eram" sem reiniciar.

### Desempenho › Fechado mais leve no dia a dia (parte 3 de 6) (DS3), M, host
**Arquivos:** `host/phone-mirror.ps1`, `host/phone.ps1`, `host/claude-desktop.cs`, `host/claude-desktop.ps1`, `host/device.ps1` (só o `Send-MiniSystem`), `host/testes/celular-espelho.test.ps1`, novo `host/testes/claude-desktop-leve.test.ps1`. Depois da DS2.

**Passos:**
1. Confirmar antes a thread da UI Automation (num `powershell.exe` à parte: `FindAll` de botões na janela real do Claude Desktop, 10 vezes) junto com a cena `sem-desktop`.
2. Espelho: timer de 250 ms só com o marcador vivo; sem celular olhando, um `Notch2.FolderWatch` no marcador (a ponte renova a cada 10 s) acorda o espelho; reserva de 5 s.
3. Claude Desktop (C# 5): pula o `FindAll` com a janela do Claude em primeiro plano; intervalo 2,5 s até 2 min depois de achar um card, senão 6 s; `ThreadCycles()` só para testes. Testar o C# **carregando antes os tipos do host**.
4. Celular: `$phoneTimer` de 5 s → 15 s; `Update-Phone` lê o `estado.json` uma vez por chamada.
5. Chip CPU/RAM: `Send-MiniSystem` só manda se mudou pelo menos 1 ponto.
6. Mídia: fora, salvo se o Avell der mais de 5 ms por leitura com música tocando (aí, parte nova com eventos WinRT em `winrt\`).

**Testes:** parser, `host-lint`, `cs-bundle`, `celular-espelho`, `celular`, `celular-vigias`, o teste novo e o C# compilado depois dos tipos do host.
**Roteiro:** `fechado` com Claude Desktop aberto e celular pareado sem olhar: host ≤ 0,7 % e ≤ 60 trocas/s; pergunta do Cowork com o Claude escondido chega em ≤ 6 s; abrir o app no celular volta o espelho em ≤ 10 s.

### Desempenho › Relógio e brilho baratos (parte 4 de 6) (DS4), P, só interface (junto com a DS2)
**Arquivos (exclusivos):** `ui/src/components/closed-pill.tsx`, `ui/src/index.css`, novo `ui/tools/scenes/desempenho.mjs` (slots 140 e 141) e o teste do relógio que já existir.
**Passos:** `ClosedClock` com largura fixa, `tabular-nums` e `contain: layout paint style`; no Modo Jogo o relógio fechado perde os segundos (o FPS continua); painel aberto sem o loop do `notch-breathe` (parado, ou respira uma vez ao abrir) e outros loops do painel aberto (`mascot-*` com `animated`) trocados por animação de uma vez; cenas `desempenho-relogio` (140) e `desempenho-painel` (141).
**Testes:** `tsc`, lint, `node --test` do que mexeu. **Roteiro:** `fechado` e `aberto` com e sem segundos no Avell: WebView2 ≤ 1,0 % com segundos; GPU cai com o painel aberto e parado.

### Desempenho › GPU sem nvidia-smi (parte 5 de 6) (DS5), M, host, testa só no Avell
**Arquivos:** novo `host/gpu.cs`, `host/device.ps1` (`Update-Gpu`), `host/fps.ps1` (`$gameGpuTimer`), `host/cs-bundle.ps1` (se a lista for explícita), novo `host/testes/gpu.test.ps1`. Depois da DS3.
**Passos:** `gpu.cs` (C# 5) acha o `nvml.dll` (System32, depois `NVIDIA Corporation\NVSMI`), assinatura conferida no PowerShell (NVIDIA, uma vez), carrega pelo caminho completo; `nvmlInit_v2`, `nvmlDeviceGetHandleByIndex_v2`, `GetUtilizationRates`, `GetTemperature`, `GetMemoryInfo`; devolve o `@{ use; temp; memUsed; memTotal }` de hoje. Sem NVML, assinatura ou com erro: `nvidia-smi` como hoje, com linha no log. `$gameGpuTimer` volta a 10 s.
**Testes:** C# compilado depois dos tipos do host; no ThinkPad (sem NVIDIA) o caminho de reserva sem exceção; parser e `host-lint`. **Roteiro (Avell):** números da GPU iguais ao `nvidia-smi` na mão; partida de CS2 sem filho novo; temperatura máxima no resumo.

### Desempenho › Linux dorme junto (parte 6 de 6) (DS6), P, só `notch2/linux`
**Arquivos (exclusivos):** `linux/window.js` (`webContents.setBackgroundThrottling(true)` ao esconder em tela cheia, `false` ao mostrar), `linux/device.js`, `linux/media.js`, `linux/main.js`, `linux/dock.js`, novo `linux/testes/sono.test.js`, uma linha em `CONTRATOS.md` §8.8.
**Passos:** `setSleeping(level)` no ponto que já esconde em tela cheia (`window.js` l. 202) e no Modo Jogo (`game.js`); os timers param e voltam. O Linux não manda `wake` e ignora `wakeAck`.
**Testes:** `node --test` do Linux. **Roteiro:** vídeo em tela cheia na máquina Linux; o `top` do Electron cai e o notch volta a desenhar ao sair.

## 4. Riscos
1. O WebView2 não voltar a desenhar depois de `IsVisible` falso/verdadeiro (como no monitor externo): `wake`/`awake` com refazer e reiniciar.
2. `TrySuspendAsync` devolver `false`: só log; o `IsVisible` falso já corta a maior parte.
3. Timer pausado deixar coisa velha: as ações de acordar releem; teste confere.
4. Módulo religar um timer durante o sono: a saída respeita o estado atual; teste cobre.
5. Juntar mensagens por tipo perder evento que depende de ordem: tipos de "evento" ganham chave própria.
6. Reserva do dock no CS2: lista branca com teste.
7. Anti-cheat: o sono não abre handle em nada e a DS2 **tira** o único handle no jogo; NVML é a biblioteca do próprio `nvidia-smi` [S].
8. Aviso de reunião: no `hidden` pode atrasar até ~1 min depois de 5 min escondido [S]; no `deep` não toca (pergunta 1).
9. `host-snapshot` muda de propósito; `$(if ...)` em tabela continua barrado pelo `host-lint`.
10. Fim de linha: no Avell o working tree é CRLF; usar o Edit tool.

## 5. Perguntas ao Gustavo (sem resposta, vale a recomendação)
1. **Jogo em tela cheia sem Modo Jogo:** aviso e som de reunião deixam de tocar enquanto o jogo está na frente. **Recomendo aceitar.**
2. **Brilho "respirando" com o painel aberto** (240 quadros/s no Avell): **recomendo brilho parado** (ou respirar uma vez ao abrir).
3. **Meta nova no `NOTCH2.md`** no lugar dos "200 MB": a tabela do §2. **Recomendo aceitar.**
4. **Cowork no Claude Desktop:** usa? Se não, desligar Ajustes › Módulos › Claude Desktop zera a leitura da tela do app. **Recomendo deixar ligado com o intervalo adaptativo da DS3.**

Decisão assumida: o sono não ganha chave nos Ajustes (sempre ligado); só `NOTCH_SLEEP=0` para diagnóstico.
