# Celular › Apps, energia e tela pelo celular · Conexões › Tailscale pelo notch

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (12/12/2026, só leitura). **[V]** = conferido no código; **[S]** = suposição a confirmar. Decidido pela recomendação, sem perguntas. Slots de preview: **73** (A), **74** (B), **75** (C).
> **Ordem (pedido do Gustavo): C → A → B, uma de cada vez.** As três mexem no host e dividem `host/api.ps1`, `host/notch2.ps1`, `phone/actions.js`, `phone/server.js`, `CONTRATOS.md`, `ui/src/contracts/messages.ts` e `files.ts`. A e B dividem `lib/surface.ts` e `components/notch.tsx`; B e C dividem `components/settings-phone.tsx`. A A **usa** funções do `tray.ps1` (`Test-TrayCloseProtected`, `Get-TrayFreshPids`, `Get-TraySelfPids`) sem editá-lo.

| Fase | Nome para o Gustavo | Tamanho |
| :--- | :--- | :--- |
| C | Conexões › Ligar e desligar o Tailscale pelo notch | M (pequena) |
| A | Celular › Apps e energia pelo celular (parte 5 de 7) | G |
| B | Celular › Ver a tela do PC (parte 6 de 7; o KDE Connect passa a ser a 7) | G |

## 0. O que já existe [V]
- **API local** (`host/api.ps1`): pedidos por arquivo em `api\pedidos`, lista branca `$API_ACTIONS`, ações `quiet` (fora do limitador e do log), 10 pedidos em 10 s, filtro do Modo Jogo, tipos de plano `self` / `shell` / `ui`. Recusa desligar e suspender de propósito (§3.1 "Fora da lista"), o que a fase A muda.
- **Ponte** (`phone/actions.js`): espelha a lista branca, 8 ações em 10 s, `confirm` só em `game.on`/`game.toggle`; `/api/pc` com cache de 2 s.
- **Energia** (`device.ps1`): `Get-PowerCommand`, `Invoke-PowerAction` (suspender pela API; `shutdown /r|/s /t 0` sem `/f`; `/l`), executores trocáveis `$script:POWER_RUNNER` / `$script:SLEEP_RUNNER`. `energia.test.ps1` nunca desliga de verdade.
- **Apps:** `Update-StartApps` (`Get-StartApps`, ~0,5 s), `Get-PinnedApps` (`apps.json`), abrir por `explorer.exe shell:AppsFolder\<id>` (`appLaunch`), janelas por `[Notch2.Apps.Windows]::List($PID)` (abre `PROCESS_QUERY_LIMITED_INFORMATION` no processo de toda janela visível).
- **Fechar/forçar da bandeja** (`tray.ps1`): `PostClose` (WM_CLOSE), "stuck", `Stop-Process -Force`. `Get-TrayFreshPids` usa o Toolhelp com a lista de bloqueio dos anti-cheats (com um rodando, não abre handle). `Test-TrayCloseProtected` protege notch, PowerShell, Explorer, Claude, WebView2, `faceit*`, `gcac*`, `emac*`, `vgc*`, `easyanticheat*`, `beservice*`, `$ANTICHEATS`, a pasta do Windows e os pids do notch.
- **Notch:** cartões saem de `resolveCard` (`lib/surface.ts`); `PrivacyChip` na pílula fechada e no dock.

---

## Fase C — Conexões › Ligar e desligar o Tailscale pelo notch — M

**Objetivo:** chave no notch que liga e desliga o Tailscale **como o usuário, sem admin**, e mostra o estado: Ajustes › Celular (linha "Tailscale nesta máquina") e fileira de Configurações rápidas da aba Note (botão "Tailscale"). Só aparece se o `tailscale.exe` existir. No celular, só **"Desconectar este note"**, com confirmação.

**Fora:** exit node, rotas, `--advertise-*`, `--accept-routes`, Funnel, `serve`, firewall, `--reset`, login (com `NeedsLogin` o notch só orienta a entrar uma vez pelo app do Tailscale), instalar o Tailscale.

### Decisões
1. **Sem admin [S, teste 1].** O `tailscaled` é serviço; a CLI fala com ele pela LocalAPI. O usuário dono do perfil faz `up`/`down` sem elevação (mesmo caminho do ícone da bandeja). Outro usuário do Windows recebe "already in use by another user" → o notch mostra "Outro usuário do Windows controla o Tailscale".
2. **Ligar = `tailscale.exe set --accept-dns=false` e depois `tailscale.exe up` sem flags.** `up` com flag revalida todas as preferências e falha se houver outra fora do padrão [S]; `up` sem flags só reconecta. `--accept-dns=false` preserva o DNS da máquina (VPNs da empresa e de clientes no ThinkPad). No Avell isso também desliga o MagicDNS do lado do PC: a ponte e o celular não precisam; nomes `*.ts.net` digitados no Avell deixam de resolver (registrado).
3. **Desligar = `tailscale.exe down`** (fica gravado entre reinícios).
4. **Estado só pelo `BackendState` de `status --json`:** `Running`→`running`, `Stopped`→`stopped`, `NeedsLogin`/`NeedsMachineAuth`→`needsLogin`, `Starting`→`starting`, resto→`error`. O resto do JSON (IPs, e-mail, nomes) é descartado na hora: nunca na tela, log ou arquivo. Saída de erro só comparada com padrões fixos.
5. **O celular não liga:** com o Tailscale desligado o PC sai da tailnet, o endereço `.ts.net` some e nenhum pedido chega (sem porta aberta, regra 4). Texto no celular: "Para ligar de novo, use o notch no PC (Ajustes › Celular ou a fileira da aba Note)."
6. **No celular a resposta vem antes:** o host grava a resposta (`answerFirst`) e roda o `down` 1,5 s depois.
7. **Aviso no PC:** desligar com `celular.ligado` pede confirmação: "O celular deixa de alcançar este PC até você ligar de novo aqui."
8. **Risco registrado uma vez:** `celular.md` §0 decidiu não instalar Tailscale em máquina da empresa; o Gustavo decidiu instalar no ThinkPad em 12/12 (política da empresa e faixa 100.64.0.0/10 x VPN corporativa ficam por conta dele). A fase não instala nada.

### Arquivos
- **Novos:** `notch2/host/tailscale.ps1` (BOM), `host/testes/tailscale.test.ps1` (fixtures de status com IPs e e-mails falsos), `ui/src/lib/tailscale.ts` (textos, puro), `ui/src/hooks/use-tailscale.ts`, `ui/tools/testes/tailscale.test.mjs`, `ui/tools/scenes/tailscale.mjs`.
- **Alterados:** `host/notch2.ps1` (carrega; `tailscaleWatch`, `tailscaleSet`; para o timer no `Closed`), `host/capabilities.ps1` (`tailscale`), `host/api.ps1` (`tailscale.down`), `host/phone.ps1` (pedido `tailscale-refresh` à ponte); `phone/server.js` (`processRequests` aceita `tailscale-refresh` → `refreshTailscale()` na hora), `phone/actions.js` (`tailscale.down`, `confirm`), testes da ponte; `ui/src/contracts/messages.ts`, `lib/capabilities.ts`, `components/settings-phone.tsx` (linha visível com a capacidade `tailscale` mesmo sem `phone`; conferir `settings-pages.ts`), `components/quick-toggles.tsx`, `ui/src/phone/panel-app.tsx` (em "Conexão": "Desconectar este note do Tailscale"), `control-logic.ts`; `notch2/linux/capabilities.js` (`tailscale: false`); `CONTRATOS.md` §2.11, §3, §3.1, §6, §9.

### Contratos
- **Capacidade `tailscale`:** `tailscale.exe` no PATH ou em `C:\Program Files\Tailscale\tailscale.exe` (regra do `findExe` de `tailscale.js`).
- **Mensagens:** U→H `tailscaleWatch { on }` (lê a cada 5 s; depois de uma ação, a cada 1 s por até 10 s); U→H `tailscaleSet { on: boolean }`; H→U `tailscale { available, state: 'running'|'stopped'|'needsLogin'|'starting'|'error'|'busy', reason: 'otherUser'|'timeout'|'failed'|null }`, só quando muda.
- **Execução:** `ProcessStartInfo` com `CreateNoWindow`, sem shell, argumentos de lista fixa (`status --json`, `set --accept-dns=false`, `up`, `down`). Um comando por vez; 20 s de limite (encerra só a CLI). Com `needsLogin` não roda `up`.
- **API:** `tailscale.down` (sem valor, `jogo` no Modo Jogo, `answerFirst`); na ponte `confirm: true`.
- **Log:** `Tailscale: ligar (notch)`, `Tailscale: desligar (celular)`, `Tailscale: estado running`, `Tailscale: up recusado (flags)`. Nunca a saída da CLI.

### Testes da executora
- Parser, `host-lint`, BOM.
- `tailscale.test.ps1` com runner falso: argumentos exatamente os da lista; varredura do arquivo sem `exit-node`, `advertise`, `funnel`, `serve`, `reset`, `accept-routes`; os estados; `otherUser`; tempo esgotado; um comando por vez; **sentinela**: IP, e-mail e nome das fixtures nunca no `Send-ToUi` nem no log; sem exe = capacidade falsa.
- Com Tailscale instalado, só `status --json` de verdade (nunca `up`/`down` em teste).
- `node --test` da ponte (`tailscale-refresh`, `confirm`); interface: tsc, lint, `tailscale.test.mjs`; cena `tailscale` (Conectado, Desconectado, Entrar pelo app, Outro usuário; botão na fileira).

### Roteiro real
Avell e ThinkPad (terminal sem elevação): desligar/ligar pela chave sem UAC; `tailscale status` confere; card do celular vai a "Fora de alcance" e volta; "Desconectar este note" no celular → notch mostra Desconectado; `tailscale debug prefs` com `CorpDNS: false` [S]; log limpo.

### Riscos
Permissão da LocalAPI para não-admin [S]; `up` sem flags [S]; MagicDNS desligado no Avell; política da empresa no ThinkPad.

---

## Fase A — Celular › Apps e energia pelo celular (parte 5 de 7) — G

**Objetivo:** abrir no PC um app do Menu Iniciar ou dos fixados; ver os apps abertos (com janela), fechar e, se não fechar, forçar; Suspender, Reiniciar, Desligar e Sair da conta com **três confirmações seguidas** no celular e, no PC, aviso no notch com **15 s** de contagem e **Cancelar**. Bloquear continua e vai para a mesma seção.

**Fora:** ícones dos apps no celular (só a inicial); apps da Store dentro do `ApplicationFrameHost`; acordar o PC; fechar uma janela específica; Linux.

### Decisões
1. **Ids opacos:** `id` = 12 primeiros hex do SHA-256 de `app|<AUMID>` ou `run|<caminho do .exe em minúsculas>`. Mapa id → alvo da última lista só na memória do host.
2. **Abertos = processos com janela do Alt+Tab, agrupados por `.exe`.** Nunca aparecem nem fecham: o que `Test-TrayCloseProtected` protege (com `selfPids` = `Get-TraySelfPids` + pid da ponte `$script:phoneProc.Id`), caminho vazio, pasta do Windows, `cs2.exe`, caminhos com `\steamapps\common\`, `\Epic Games\`, `\Riot Games\`, `\EA Games\`, `\Ubisoft Game Launcher\games\`. Título da janela **não** vai ao celular (nome + nº de janelas).
3. **Modo Jogo, tela cheia ou anti-cheat rodando = `jogo` antes de enumerar** (nunca abre handle no jogo). Anti-cheat pelo Toolhelp com a lista de bloqueio, sem handle.
4. **Forçar** só para id com "Fechar" pedido há **5 a 120 s** e ainda vivo. Acesso negado = erro `negado`.
5. **Energia com contagem no host:** só com `uiReady`, fora do Modo Jogo e da tela cheia (sem aviso visível, não executa); um pendente por vez (`ocupado`); limitador de **3 em 10 min** (`limite`; Cancelar não conta). Cancela por: Cancelar no notch, `pc.cancel`, notch fechando, `ProcessFailed`, tela cheia ou Modo Jogo ligando. PC bloqueado não cancela (aceito).
6. **Três confirmações só no celular;** o servidor exige `confirm: true` em `pc.*` e `running.kill`; a proteção real é a contagem de 15 s. Cada tela arma o botão **700 ms** depois de aparecer.
7. **Ações novas valem para qualquer cliente da API** (mesmos filtros e contagem); o texto "Fora da lista de propósito" da §3.1 muda.

### Arquivos
- **Novos:** `notch2/host/remote.ps1` (BOM), `host/testes/remoto.test.ps1`; `ui/src/phone/apps.tsx` (`PcApps`), `apps-logic.ts`, `power.tsx` (`PcPower`), `power-confirm.ts`, `confirm-sheet.tsx`; `ui/src/hooks/use-remote-power.ts`; `ui/src/components/remote-power-card.tsx`; `ui/tools/scenes/celular-apps-energia.mjs`.
- **Alterados:** `host/api.ps1`, `host/testes/api.test.ps1`, `host/notch2.ps1` (carrega `remote.ps1` antes de `api.ps1`; `remotePowerCancel`; `Stop-RemotePower` no `Closed` e no `ProcessFailed`; cancela em `Update-ScreenState` com tela cheia ou Modo Jogo; `Send-RemotePower` no `ready`), `host/device.ps1` (`Invoke-PowerAction([string]$action, [string]$from = 'menu')`, só para o log); `phone/actions.js`, `phone/server.js` (`/api/apps`, `/api/running`), `phone/testes/acoes.test.js`, `servidor.test.js`; `ui/src/phone/control.tsx` (monta `PcApps`/`PcPower`, tira o Bloquear daqui), `control-logic.ts`, `phone-api.ts`; `ui/src/lib/surface.ts`, `components/notch.tsx`, `contracts/messages.ts`, `contracts/files.ts`; `tools/testes/surface.test.mjs`, `phone.test.mjs`, `api-local.test.mjs`; `CONTRATOS.md` §2.5, §3, §3.1, §9.

### Contratos
**API local (§3.1)**, campo novo `pattern` (valor texto que casa com a regex, `-cmatch`):

| Ação | Valor | Modo Jogo | Observação |
| :--- | :--- | :--- | :--- |
| `apps.list` | - | `jogo` | `quiet`; `resultado` = `{ fixados: [id], apps: [{ id, nome }] }` (≤ 500, por nome pt-BR, `nome` ≤ 60 sem controle; `fixados` na ordem do `apps.json`, ≤ 24) |
| `apps.launch` | `^[0-9a-f]{12}$` | `jogo` | id do Iniciar (refaz o mapa se faltar) → `appLaunch` (módulo Apps desligado = `modulo`) |
| `running.list` | - | `jogo` | `quiet`; `{ apps: [{ id, nome, janelas, fechando, forcar }] }` (≤ 40) |
| `running.close` | `^[0-9a-f]{12}$` | `jogo` | id da última `running.list` (≤ 60 s); `Get-TrayFreshPids` → `PostClose` → grava o fechamento |
| `running.kill` | `^[0-9a-f]{12}$` | `jogo` | só com fechamento de 5 a 120 s e vivo; senão `falhou`; acesso negado = `negado` |
| `pc.sleep` / `pc.restart` / `pc.shutdown` / `pc.signout` | - | `jogo` | contagem de 15 s; `falhou` sem `uiReady`; `jogo` em tela cheia; `ocupado`; `limite` acima de 3 em 10 min |
| `pc.cancel` | - | passa | cancela (sem pendente = `ok`) |

- Erros novos `ocupado` e `negado`. Tipo de plano novo `host`: `ConvertTo-ApiMessage` → `@{ ok; kind = 'host' }`; `run = { Invoke-RemoteAction $acao $valor }` (`switch` fixo em `remote.ps1`, devolve `@{ ok; erro; resultado }`). Nenhum nome de função vem do pedido.
- `state.get` ganha `energiaPendente: { acao, ate: ISO } | null`.
- Log: `API: pc.shutdown (celular) ok`, `Energia: shutdown (celular)`. Nunca id, nome de app ou caminho; listas não logam.

**Ponte (§9):** `ACTIONS` ganha `apps.launch`, `running.close`, `running.kill` (`confirm`), `pc.sleep|restart|shutdown|signout` (`confirm`), `pc.cancel`; `validateAction` aceita `value` texto com `pattern`; `HOST_ERRORS` ganha `ocupado: [409]`, `negado: [409]`; resposta do host > 256 KB = `host`. `GET /api/apps` (sempre 200, `{ pinned, apps: [{ id, name }], problem }`, cache 30 s) e `GET /api/running` (sempre 200, `{ apps: [{ id, name, windows, closing, canForce }], problem }`, cache 2 s; ação apaga os caches). `/api/pc` ganha `pendingPower: { action, until } | null`. Campos conferidos (id fora da regex sai, nome limpo e cortado). Log só o id da ação, nunca o `value`.

**Notch (§2.5):** H→U `remotePower { action: 'sleep'|'restart'|'shutdown'|'signout' | null, until?: number, origin?: 'celular' }`; U→H `remotePowerCancel {}`. Cartão `remotePower` com **maior prioridade** em `resolveCard` (o painel volta depois), fora de `SELF_CARDS`.

### Passos
1. `remote.ps1` puro: `Get-RemoteId`, `ConvertTo-RemoteAppList`, `ConvertTo-RemoteRunningList`, `Test-RemoteHidden`, `Test-RemoteKillAllowed`, limitador de energia, leituras trocáveis (`$script:REMOTE_WINDOWS`, `$script:REMOTE_ANTICHEAT`).
2. Fechar, forçar e contagem (`DispatcherTimer` de 250 ms só enquanto há contagem; `Start-`/`Stop-`/`Send-RemotePower`).
3. `api.ps1`: `pattern`, tipo `host`, ações, `energiaPendente`, erros.
4. `notch2.ps1` e `device.ps1`.
5. Ponte: `actions.js` e rotas.
6. PWA — **Apps** com abas "Abrir" (fixados em chips, busca sem acento, lista) e "Abertos" (consulta a cada 4 s só com a aba visível; "Fechar" com confirmação "Fechar X? Se houver algo sem salvar, o app pode perguntar no PC"; "Fechando…"; com `canForce`, "Forçar" com confirmação "O que não foi salvo se perde"). **Energia:** Bloquear + 4 botões; três telas com botão armado em 700 ms; com `pendingPower`, faixa "Desligando em N s" com Cancelar. Textos (Desligar; os outros trocam o verbo): (1) "Desligar o PC?" / "O que não foi salvo nos apps pode se perder." [Cancelar] [Continuar]; (2) "Tem certeza?" / "No PC aparece um aviso de 15 s com Cancelar antes." [Cancelar] [Tenho certeza]; (3) "Última confirmação" / "Desligar <nome do PC> agora?" [Cancelar] [Desligar]. Abaixo de Suspender e Desligar: "Para ligar ou acordar de novo, só no PC."
7. Cartão do notch: ícone, "Desligando em 12 s · pedido pelo celular", [Cancelar]; número muda 1×/s (texto, sem animação em loop); Modos Notch e Dock.
8. `CONTRATOS.md`.

### Testes da executora
- Parser, `host-lint`, BOM.
- `remoto.test.ps1` (runners falsos, nenhum `shutdown.exe` real): ids estáveis; listas a partir de dados falsos; exclusões (notch, powershell, explorer, msedgewebview2, claude, `faceit*`, `GCAC`, `EMAC*`, `cs2`, `steamapps\common`, pasta do Windows, pid da ponte, caminho vazio); `jogo` com Modo Jogo, tela cheia e anti-cheat **sem chamar** o leitor de janelas; forçar sem fechamento, cedo e tarde; contagem com relógio falso (executa em 15 s; cancela por UI, `pc.cancel`, `Closed`, tela cheia, Modo Jogo); `ocupado`; limitador.
- `api.test.ps1`: `pattern`, listas `quiet`, Modo Jogo, `resultado` inteiro. `energia.test.ps1` continua passando.
- Ponte: `validateAction` com `pattern`/`confirm`; listas iguais ao `$API_ACTIONS` (`quiet` fora da lista do celular); normalização; caches; `pendingPower`; erros; resposta grande; valor nunca no log.
- Interface: tsc, lint, `phone.test.mjs` (3 telas, busca sem acento, parse), `surface.test.mjs` (prioridade), `api-local.test.mjs`. Cenas: `celular-apps`, `celular-energia-confirmacao`, `celular-energia-pendente`, `notch-energia-remota` (respondedor falso em `api\respostas`, como `celular-controle`).

### Roteiro real
- Qualquer máquina (`notch2\api\notch-acao.cmd`): `-Acao pc.restart` → cartão de 15 s, Cancelar no notch; de novo e `-Acao pc.cancel`; com `modo-jogo.ativo` → `jogo`; vídeo em F11 durante a contagem → cancela. Só deixar correr até o fim o Suspender, com o Gustavo junto.
- Com o celular: abrir o Bloco de Notas pela lista e por fixado; Abertos → Fechar com texto sem salvar → "Salvar?" no PC → "Forçar" em 5 s; lista sem explorer/powershell/notch/node; `notepad.exe` copiado como `GCAC.exe` → `jogo`; energia com as 3 telas → Cancelar no celular. Logs sem ids nem nomes.

### Riscos
WM_CLOSE abre "Salvar?" que o celular não vê (texto avisa); `shutdown` sem `/f` pode parar em "este app está impedindo" (de propósito); Suspender em Modern Standby [S]; `Get-StartApps` lento na 1ª lista; `Get-TrayFreshPids` mudar de assinatura no Acabamento parte 4.

---

## Fase B — Celular › Ver a tela do PC (parte 6 de 7) — G

**Objetivo:** pelo celular, **só ver** a tela do PC; liga só com toque no celular; aviso no notch o tempo todo com botão para cortar; desliga sozinha; nunca grava imagem; desligada no Modo Jogo, em tela cheia e com anti-cheat rodando; só pela tailnet com o Bearer.

**Fora:** mouse e teclado, som, gravação, mais de um celular ao mesmo tempo, Linux.

### Decisões
1. **Captura por GDI** (`StretchBlt` `HALFTONE` + `CAPTUREBLT` para DIB **24 bits**, `GetCursorInfo`/`DrawIconEx` para o ponteiro), C# 5 por `Add-Type` (passa no SAC). Windows.Graphics.Capture descartado (interop D3D11 à mão em C# 5, borda amarela); fica como plano B se o GDI der preto [S].
2. **Processo à parte:** `notch2/phone/tela.ps1` + `tela.cs` (PowerShell 5.1), aberto pela ponte com `spawn('powershell.exe', …, { windowsHide: true, stdio: ['pipe','pipe','ignore'] })`; quadros pelo stdout. **Nada no disco.** Pipe nomeado descartado.
3. **Quem autoriza é o host:** grava `celular\tela.ativa`; a ponte só abre o capturador com o arquivo válido; o capturador confere a cada quadro; para cortar, o host apaga.
4. **Um JPEG por quadro, por consulta** (`GET /api/screen/frame` com `fetch` + Bearer → `blob` → `URL.createObjectURL`); igual ao anterior = **204**. MJPEG descartado.
5. **2 quadros/s:** o celular pede o próximo 500 ms depois de mostrar; a ponte nunca captura com menos de 300 ms.
6. **Lado maior 1600 px**, JPEG qualidade 55 (~35–45 ms/quadro [S, medir]); acima de 5% de um núcleo no Avell, cair para 1280.
7. **5 min por sessão;** "Continuar vendo" = sessão nova com aviso novo. 15 s sem pedido de quadro → encerra. Recarregar a PWA nunca religa.
8. **Tela principal por padrão;** com mais de uma, chips "Tela 1 (principal)", "Tela 2"….
9. **Ajuste novo desligado por padrão:** Ajustes › Celular › "Deixar o celular ver a tela" (`celular.verTela` ↔ `phone.screen`).
10. **Desligada com anti-cheat rodando** (FACEIT, GCAC), não só no Modo Jogo. PC bloqueado = "PC bloqueado", sem quadros.
11. **Aviso:** chip vermelho "Tela vista" (olho) ao lado do `PrivacyChip`, na pílula e no dock; nas variantes Neko em repouso, tira do repouso como o `attention`. No começo, cartão `screenView` ("O celular está vendo a tela · 4:31 · [Parar]") por 6 s; clicar no chip reabre.

### Arquivos
- **Novos:** `host/screen-share.ps1` (BOM), `host/testes/tela.test.ps1`; `phone/screen.js`, `phone/tela.ps1` (BOM), `phone/tela.cs`, `phone/testes/tela.test.js`, `phone/testes/fixtures/capturador-falso.js`; `ui/src/phone/screen.tsx` (`PcScreen`), `screen-logic.ts`; `ui/src/hooks/use-screen-share.ts`, `components/screen-view-chip.tsx`, `components/screen-view-card.tsx`; `ui/tools/scenes/celular-tela.mjs`; fixture `ui/tools/testes/fixtures/tela-falsa.jpg` (desenho gerado, nunca print real).
- **Alterados:** `host/api.ps1`, `host/notch2.ps1` (carrega; `screenShareStop`; `Stop-ScreenShare` no `Closed`, `ProcessFailed`, tela cheia, Modo Jogo; `Send-ScreenShare` no `ready`), `host/settings-extra.ps1`; `phone/server.js` (rotas `/api/screen/*`; CSP `img-src 'self' data: blob:`), `phone/actions.js`, `phone/cors.js` se o CSP morar lá; PWA `control.tsx`, `phone-api.ts`, `control-logic.ts`; `lib/surface.ts`, `components/closed-pill.tsx`, `components/notch.tsx`, `components/settings-phone.tsx`, `lib/settings.ts`, `contracts/messages.ts`, `files.ts`; `surface.test.mjs`, `phone.test.mjs`; `CONTRATOS.md` §2.11, §3, §3.1, §5, §9.

### Contratos
- **API:** `screen.start` (inteiro 0–3; `jogo`; confere ajuste → senão `modulo`, `uiReady`, tela cheia, Modo Jogo, anti-cheat por `Get-Process -Name $ANTICHEATS`, tela existente, ≤ 6 sessões em 10 min; `resultado` = `{ sessao, ate, telas, tela }`); `screen.switch` (mantém o `ate`); `screen.stop` (passa no Modo Jogo); `state.get` ganha `telas` e `verTela`.
- **`celular\tela.ativa`** (só o host escreve, `.tmp` + renomear): `{ v: 1, sessao: <16 hex>, tela, inicio, ate }`; apagado no fim por qualquer motivo. A pasta nunca tem imagem.
- **Capturador:** `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File phone\tela.ps1 -Sessao <hex> -Dados <pasta> -Pai <pid>`; primeira linha `SetProcessDpiAwarenessContext(-4)`; telas por `EnumDisplayMonitors` + `GetMonitorInfo`. stdin `f <tela> <lado> <qualidade>` / `q`; stdout etiqueta ASCII de 4 bytes (`JPEG`/`SAME`/`LOCK`/`STOP`/`ERRO`) + tamanho 4 bytes big-endian + dados. "Igual" = FNV de amostra (1 byte a cada 64). Bloqueado = `OpenInputDesktop` ≠ `Default` ou `BitBlt` falhou. Sai com fim do stdin, `q`, `tela.ativa` sumida/de outra sessão/vencida, `modo-jogo.ativo`, pai morto, 10 min de vida.
- **Ponte (Bearer, §9):** `POST /api/screen/start { screen? }` → 200 `{ until, screens, screen }`; 409 `jogo`, `tela-desligada`, `fechado`, `desligada`, `ocupada` (presa ao `deviceId`); 429. `POST /api/screen/switch`, `POST /api/screen/stop`. `GET /api/screen/frame` → 200 `image/jpeg` (`no-store`), 204, 409 `parada`/`bloqueada`; um quadro em andamento por vez. Só o último quadro na memória. Log sem bytes.
- **Notch:** H→U `screenShare { on, until?, screen? }`; U→H `screenShareStop {}`; `SurfaceInput.screenView` mantém pílula/dock à mostra; cartão `screenView` de baixa prioridade.

### Passos
1. `tela.cs` e `tela.ps1` (sozinhos, com teste real). 2. `screen-share.ps1` (estado, `tela.ativa`, timer de 1 s; anti-cheat a cada 5 s). 3. `api.ps1` e `notch2.ps1`. 4. `screen.js` e rotas. 5. PWA: "Ver a tela" só com `verTela` ("usa dados móveis"); visualizador em tela cheia com zoom 1×/2×/3× e arrastar, tempo restante, chips de tela, [Parar]; aba escondida para de pedir quadros. 6. Chip, cartão e ajuste. 7. `CONTRATOS.md`.

### Testes da executora
- Parser, `host-lint`, BOM; C# compila num `powershell.exe` 5.1 separado; nenhum `[ComImport]` repete CLSID do host.
- `tela.test.ps1` (relógio e leitores falsos): recusas, `tela.ativa` inteiro e só ele na pasta, cancelamentos, `switch` mantém prazo.
- **Capturador real** numa pasta temporária: `f 0 1600 55` → JPEG `FFD8` com lado ≤ 1600; apagar `tela.ativa` → `STOP` e sai; `modo-jogo.ativo` → `STOP`; fechar stdin encerra em < 2 s; nenhum arquivo novo na pasta nem no `%TEMP%`; imprimir ms por quadro.
- `node --test` com capturador falso: autorização pelo arquivo, ociosidade, um aparelho, 200/204/409, piso de 300 ms, `kill` no fim, CSP `blob:`, sem Bearer = 401/403, bytes nunca no log.
- Interface: tsc, lint, `phone.test.mjs`, `surface.test.mjs`. Cenas `celular-tela` e `notch-tela-vista`.

### Roteiro real (com o celular; capturador e aviso em qualquer máquina)
Ligar o ajuste e "Ver a tela" pelo 4G (chip e cartão no PC); [Parar] no PC → "Encerrada no PC"; 5 min encerra; Win+L → "PC bloqueado"; F11 e `modo-jogo.ativo` cortam; monitor externo = Tela 2; fechar a PWA → chip some em 15 s; CPU < 5% de um núcleo; nenhuma janela pisca [S `windowsHide`]; nenhum `*.jpg|png|bmp` novo em `%LOCALAPPDATA%\gustavo-notch` e `%TEMP%`; logs limpos.

### Riscos
`windowsHide` com Windows Terminal padrão [S]; GDI preto em conteúdo protegido/GPU [S]; DPI do capturador; custo do `HALFTONE` [S]; dados no 4G; tudo da tela vai ao celular (mitigado por aviso, 5 min, bloqueio); capturador órfão (sai sozinho por 6 motivos).

---

## Docs a atualizar na junção
`CONTRATOS.md` (cada fase), `docs/planos/celular.md` (renumeração: A = 5, B = 6, KDE = 7 de 7), `docs/quadro.md`, `NOTCH2.md`, `LOG.md`.
