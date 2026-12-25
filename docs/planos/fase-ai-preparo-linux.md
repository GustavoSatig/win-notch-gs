# Fase AI: contratos, módulos e capacidades (antes chamada "preparo pro Linux")

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

Status: **implementado (07/12/2026**: AI-1 na sessão `note-setup #2` e AI-2 na `#3`; ver `LOG.md`). O texto abaixo é o plano original e fica como histórico. Base: `main` em `99ef2f6`. O trabalho parcial está salvo no remoto: branch `origin/feature/ai`, commit WIP `ad68771` sobre a base `6425366`. O plano do host Linux (Electron, X11) está em `docs/planos/fase-linux.md`: lá o shell é `electron`, não `tauri`.

## 1. O que é e por que existe
Hoje o Notch 2.0 tem três partes:
- **host**: PowerShell com janela WPF, só existe no Windows. Lê o sistema (mídia, som, Wi-Fi, barra, dock) e desenha a janela;
- **interface**: React dentro do WebView2. Em tese não depende do Windows;
- **hook do Claude Code** (`notch/claude/*.js`): Node puro, roda em qualquer sistema.

A fase AI **não porta nada para o Linux**. Ela arruma o código para que, se um dia existir um host Linux (Tauri + WebKitGTK + layer-shell), a interface e o hook sirvam sem reescrever:
1. **Transporte:** a interface deixa de falar direto com o WebView2 e passa por uma camada fina (`transport.ts`). Outro host troca só ela.
2. **Contratos escritos:** mensagens host ↔ interface e arquivos que o hook grava passam a ter tipos num lugar só e um documento (`CONTRATOS.md`).
3. **Capacidades:** o host diz à interface o que existe nesta máquina (Avell, NVIDIA, Docker, barra do Windows, dock, tecla Win, bandeja...); a interface esconde o resto.
4. **Módulos:** Ajustes › Módulos liga e desliga partes inteiras (Claude, mídia, agenda...). Desligado = o host para de ler aquilo. Hoje a página só diz "Módulos ainda não disponíveis".
5. **Pasta de dados única e testes do hook no repositório.**

**Vale mesmo sem Linux:** os itens 3, 4 e 5 servem no Windows agora (página Módulos de verdade, ThinkPad esconde o que não tem, testes de regressão do `hook.js` — que roda em toda sessão do Claude — no repo, e o bug do `NOTCH_DATA_DIR` deixado pela AC corrigido). A parte só de Linux é pequena: `transport.ts`, os ramos Linux/macOS do `dataDir()` e a tabela "como seria no Linux".

## 2. O que já existe no worktree parcial
`tsc` e `eslint` passam na base `6425366`. Todo o trabalho está **sem commit** (24 arquivos alterados, 13 novos).

| Item | Arquivos no worktree | Situação |
| :--- | :--- | :--- |
| Transporte | `notch2/ui/src/lib/transport.ts` (webview2, none, contrato Tauri em comentário); `bridge.ts` reduzido a `send`/`onHostMessage` | pronto |
| Contratos | `src/contracts/messages.ts`, `contracts/files.ts`; `claude.ts`, `usage.ts`, `agents.ts` reexportam os tipos | pronto, **desatualizado** em relação à main |
| Documento | `notch2/CONTRATOS.md` (247 linhas) | pronto, desatualizado |
| Tipos no hook | `// @ts-check` + JSDoc em `hook.js` e `statusline.js`; `notch/claude/jsconfig.json`, `tipos-node.d.ts`; scripts `check:hooks` e `test:hooks` | pronto |
| Pasta de dados | `notch/claude/dados.js` (`dataDir()`), usado em `hook.js`, `statusline.js`, `instalar-statusline.js` | pronto |
| Capacidades | `capabilities.ps1` com 14 detectores, cache e detectores falsos para teste | pronto |
| Módulos (host) | `notch2/host/modules.ps1` (`Test-ModuleOn`, `Test-ModuleBlocked`, `Set-NotchModule`, `Sync-NotchModules`, mapa mensagem → módulo); guardas em `Update-Media`, `Update-Claude`, `Start-BatteryRead`, `agenda.ps1`, `docker.ps1`, `queue-dispatch.ps1`; `StateWatch.BeatOn` | pronto |
| Módulos (UI) | `lib/modules.ts`, `hooks/use-modules.ts`, `components/module-off-card.tsx`, `settings-modules.tsx`; filtros em `notch.tsx`, `device-panel.tsx`, `note-tab.tsx`, `quick-menu.tsx`, `apps-tab.tsx`, `settings-bar.tsx`, `settings-claude.tsx`, `settings-closed.tsx` | pronto |
| Ferramentas | `notch2/ui/tools/preview.mjs` + `tools/scenes/{base,dock,ai}.mjs`; `notch/claude/testes/*.test.js` (9 + `ajuda.js`); `notch2/host/testes/capacidades-modulos.test.ps1` | pronto |

**O que falta**
1. Juntar com a main atual (7 commits novos desde a base: tecla Win, bandeja, Segundo plano, menu Windows, dock sem navegação do Windows, sessões do Claude Desktop, uso pelo cache e pelo histórico do Desktop).
2. Pôr nos contratos o que a main criou: mensagens `shellOpen`, `winKeyState`, `tray`, `shellAck`, `trayWatch`, `trayOpen`; `origin` em `focus` e `queueUse`; arquivos: `RawSession.origem` (com `desktop`) e `entrada`, `RawRequest.origem`, `RawUsageFile.via` (`cache` | `desktop`); config `teclaWin` ↔ `winKey`.
3. Capacidades novas: `winKey` e `tray`.
4. Integrar módulos com a main:
   - a main pôs `Update-Usage` dentro do `$claudeTimer`; o parcial **para** esse timer quando o módulo Claude desliga e o uso pelo cache para junto;
   - a main já criou `Test-UsageModuleOn` (duplica `Test-ModuleOn 'uso'`);
   - a main já declara `$script:uiReady`; o `modules.ps1` declara de novo;
   - com o módulo Apps desligado, tecla Win, ⊞ do dock e Win+B abrem uma aba que some.
5. Inconsistência: `transport.ts` diz `listen('notch://message')` e o `CONTRATOS.md` diz `notch://host-message`.
6. Nunca foi testado no notch real; os testes `node --test` e o preview não têm registro de execução.

**Reaproveitar ou refazer:** **reaproveitar** (bom, segue as regras do projeto, passa em tipos e lint).

**Conflitos esperados na junção**

| Arquivo | O que acontece |
| :--- | :--- |
| `bridge.ts` | a main somou tipos que o parcial tirou dali → mover para `contracts/messages.ts` à mão |
| `claude.ts` | a main somou `origem`/`entrada` e `originFromRaw` → campos vão para `contracts/files.ts`, lógica fica |
| `usage.ts` | a main somou `via` → vai para `files.ts` |
| `hook.js` | a main somou `origem` nos pedidos e `desktop` → mescla simples, manter as typedefs |
| `notch2.ps1` | linhas do `ready`, `Closed`, `ProcessFailed` e carga dos módulos → refazer à mão |
| `notch.tsx` | a main mudou ~166 linhas → reaplicar ~8 trechos do parcial à mão |
| `apps-tab.tsx` | a main **apagou** `TaskbarButtons` → descartar esse trecho; aplicar capacidades na grade da bandeja e no menu Windows |
| `settings-bar.tsx`, `settings-view.tsx`, `settings-index.ts` | pequenos; mesclar |

## 3. Escopo, arquivos e contratos
Duas entregas, cada uma com um commit e um teste:
- **AI-1, base sem mudança visível:** transporte, contratos, pasta de dados, tipos no hook, testes e preview no repo.
- **AI-2, módulos e capacidades:** muda o que aparece na tela.

### 3.1 AI-1: arquivos
| Arquivo | Novo/alterado |
| :--- | :--- |
| `notch2/ui/src/lib/transport.ts` | novo |
| `notch2/ui/src/contracts/messages.ts`, `files.ts` | novo (atualizado com a main) |
| `notch2/ui/src/lib/bridge.ts` | só importa os tipos e usa `detectTransport()` |
| `lib/claude.ts`, `usage.ts`, `agents.ts` | tipos `Raw*` reexportados de `contracts/files.ts` |
| `lib/shell.ts`, `tray.ts`, `winkey.ts`, `integration.ts` | só se precisar mover tipos (de preferência `messages.ts` importa deles) |
| `notch/claude/dados.js`, `jsconfig.json`, `tipos-node.d.ts` | novo |
| `notch/claude/hook.js`, `statusline.js`, `instalar-statusline.js` | `dataDir()` + typedefs |
| `notch/claude/testes/*.test.js`, `ajuda.js` | novo (+ caso `claude-desktop` em `hook-origem.test.js`) |
| `notch2/ui/tools/preview.mjs`, `tools/scenes/base.mjs`, `dock.mjs` | novo |
| `notch2/ui/package.json` | `check:hooks`, `test:hooks` |
| `notch2/CONTRATOS.md` | novo (seções 1 a 5 e 8; a 6 e a 7 dizem "preenchidas na AI-2") |

### 3.2 AI-2: arquivos
| Arquivo | Novo/alterado |
| :--- | :--- |
| `notch2/host/modules.ps1` | novo (BOM) |
| `notch2/host/testes/capacidades-modulos.test.ps1` | novo |
| `notch2/host/capabilities.ps1` | detectores + `winKey` e `tray` |
| `notch2/host/notch2.ps1` | carga do `modules.ps1`, `Test-ModuleBlocked` no `Invoke-UiMessage`, `ready`, `Loaded`, guardas, `BeatOn` no `StateWatch`, `Sync-NotchModules` no `Use-NotchSettings` |
| `notch2/host/usage.ps1` | `Test-UsageModuleOn` chama `Test-ModuleOn 'uso'` (mantém o nome) |
| `agenda.ps1`, `docker.ps1`, `queue-dispatch.ps1` | guardas de uma linha |
| `notch2/host/winkey.ps1` | só a regra do módulo Apps (D4) |
| `ui/src/lib/capabilities.ts` | `Capability` ganha `winKey`, `tray` |
| `lib/modules.ts`, `hooks/use-modules.ts`, `components/module-off-card.tsx` | novo |
| `notch.tsx`, `device-panel.tsx`, `note-tab.tsx`, `quick-menu.tsx`, `apps-tab.tsx`, `dock-bar.tsx` (⊞), `settings-bar.tsx`, `settings-claude.tsx`, `settings-closed.tsx`, `settings-modules.tsx`, `settings-view.tsx`, `settings-keys.tsx`, `lib/settings-pages.ts`, `lib/settings-index.ts` | filtros |
| `notch2/ui/tools/scenes/ai.mjs` | novo |
| `notch2/CONTRATOS.md` | seções 6 e 7 |

### 3.3 Contratos
**Transporte** (`transport.ts`):
```ts
export interface Transport {
  kind: 'webview2' | 'tauri' | 'none'
  send(message: UiMessage): void
  subscribe(listener: (message: HostMessage) => void): () => void
}
export function detectTransport(): Transport   // chrome.webview → webview2; senão none
```
Tauri fica só em comentário, com um nome só: interface → host `invoke('notch_message', { message })`; host → interface `listen('notch://host-message', e => e.payload)`; detecção `'__TAURI_INTERNALS__' in window`.
Regras de qualquer host: mensagem = objeto JSON com `type`; mensagem desconhecida é ignorada nos dois lados; a primeira mensagem da interface é `ready` (o estado inicial vai depois); nada é síncrono.

**Mensagens novas da main que entram em `messages.ts`:** host → interface `shellOpen {part}`, `winKeyState {state, reason}`, `tray {items}`; interface → host `shellAck {part}`, `trayWatch {on}`, `trayOpen {id}`; `focus` e `queueUse` ganham `origin?`.

**Arquivos (`files.ts`):** `RawSession.origem?` (painel|terminal-vscode|terminal|sdk|desktop|outro|desconhecido, tipado como `string` para tolerar valores novos) e `entrada?`; `RawRequest.origem?`; `RawUsageFile.via?` ('cache'|'desktop', ausente = status line); demais já no parcial (sessões, pedidos/respostas, `claude-limite.json`, `uso/*.json`, `agentes/*`, `fila.json`, `.proximo`, `barra.json`, `instalacao.json`).

**Pasta de dados** (`dados.js` e mesma regra no host): `NOTCH_DATA_DIR` se existir; Windows `%LOCALAPPDATA%\gustavo-notch` (ou pasta temporária sem `LOCALAPPDATA`); macOS `~/Library/Application Support/gustavo-notch`; Linux `$XDG_STATE_HOME/gustavo-notch` ou `~/.local/state/gustavo-notch`. No Windows o caminho é idêntico ao de hoje.

**Capacidades** (mensagem `capabilities`):
```json
{ "type":"capabilities", "platform":"windows", "shell":"wpf-webview2", "hostVersion":"…",
  "caps": { "avell":true, "gpu":true, "docker":true, "bluetooth":true, "fps":false, "claudeDesktop":true,
            "taskbar":true, "dock":true, "appBar":true, "startup":true, "background":true,
            "gameMode":true, "wifiJoin":true, "perMonitorDpi":true, "winKey":true, "tray":true } }
```
Chave ausente vale `true`; detector que dá erro não entra e vai para o log. Detectores baratos, rodados uma vez (sem WMI, `Get-NetAdapter`, `Get-PnpDeviceProperty` nem processo externo). `winKey` = tipo do `winkey.cs` carregado; `tray` = tipo do `tray.cs` carregado. Efeito: sem `winKey` some a página Teclado; sem `tray` some a grade da bandeja em Apps; sem `taskbar`+`dock`, Barra mostra "Barra indisponível".

**Módulos** (config pt / interface en / capacidade):

| pt | en | depende de | desligar faz |
| :--- | :--- | :--- | :--- |
| `claude` | `claude` | — | para os vigias da pasta `claude\`, `Update-Claude` sai cedo, **para o batimento e apaga `notch2.vivo`** (o hook volta a perguntar no terminal), manda estado vazio. **Não** para o `$claudeTimer` (ele também chama `Update-Usage` e `Update-QueueDispatch`, que têm guardas próprias) |
| `desktop` | `claudeDesktop` | `claudeDesktop` | `Stop-DesktopQuestions` (o uso pelo histórico do Desktop fica no módulo `uso`) |
| `midia` | `media` | — | para `$mediaTimer`, manda mídia vazia |
| `agenda` | `agenda` | — | para timer e download |
| `apps` | `apps` | — | para `$appsTimer`; some a aba Apps (ver D4) |
| `acessorios` | `accessories` | — | para bateria e vigia Bluetooth |
| `docker` | `docker` | `docker` | `Stop-DockerWatch`, `dockerInstalled:false` |
| `agentes` | `agents` | — | `Stop-AgentsWatch` |
| `uso` | `usage` | — | `Stop-UsageWatch`; `Update-Usage` (cache) sai cedo |
| `fila` | `queue` | — | `Stop-QueueDispatch` |

Ligado = ligado nos Ajustes **e** com a capacidade. Mensagem da interface de módulo desligado é ignorada por `Test-ModuleBlocked` (lista fixa `$MODULE_MESSAGES`; `trayWatch`/`trayOpen`/`shellAck` não entram). Tudo ligado = comportamento idêntico ao de hoje.

## 4. Ondas e critérios de aceite
**Onda 0 (orquestrador)**
1. ✅ Feito em 07/12: o WIP foi commitado e enviado como `origin/feature/ai` (`ad68771` = `<WIP>`, base `6425366`). Em outra máquina: `git fetch origin`.
2. A sessão `note-setup #N` da AI-1 nasce da main atual (worktree do app). A branch `feature/ai` fica no remoto até a AI-2 entrar.
3. O worktree antigo do Avell (`note-setup-worktrees\ai`) só pode ser apagado depois que a AI-2 entrar.

**Onda 1: AI-1 (1 executor, worktree `ai-v2`)**
1. Arquivos só novos: `git checkout <WIP> -- <arquivo>` para cada novo da lista 3.1.
2. Arquivos alterados: `git diff 6425366 <WIP> -- <arquivo> | git apply -3`, resolvendo conflitos sem commitar.
3. Atualizar `messages.ts` e `files.ts` com o que a main criou (3.3).
4. `dados.js` à prova de falha no hook: `require('./dados')` dentro de try, com o caminho antigo de reserva (um erro ali quebraria o hook em toda sessão).
5. Unificar o nome do evento Tauri.
6. `CONTRATOS.md` seções 1 a 5 e 8 com as mensagens e arquivos da main (tecla Win, bandeja, `via`, `origem: desktop`, `teclaWin` ↔ `winKey`, `tecla-win-teste.ativo` como marcador de teste).
7. Testes (seção 5).

**Aceite AI-1:** build, lint, `check:hooks`, `test:hooks` e parser verdes; notch real sem mudança visível; `hook.js` grava no mesmo `%LOCALAPPDATA%\gustavo-notch` e a permissão pelo notch funciona; nenhum outro arquivo importa `window.chrome.webview` fora do `transport.ts` (grep).

**Onda 2: AI-2 (1 executor, worktree novo a partir da main com a AI-1 já junta)**
1. Trazer arquivos novos e trechos de host da lista 3.2 do `<WIP>` do mesmo jeito.
2. `notch2.ps1`: `modules.ps1` carregado depois de `tray.ps1` e `capabilities.ps1`; `$script:uiReady` declarado **só** onde a main já declara; linha do `ready`: manter `$script:uiReady = $true; Send-WinKeyState -Force; Sync-WinKey` no começo e trocar `Start-DesktopQuestions; Start-UsageWatch; Start-AgentsWatch` por `Send-Capabilities; Sync-NotchModules -Force`; `Loaded`: `Start-ClaudeWatchers` + `$script:modulesReady = $true; Sync-NotchModules -Force`.
3. `Set-NotchModule 'claude'`: não parar nem religar o `$claudeTimer`.
4. `usage.ps1`: `Test-UsageModuleOn` vira `Test-ModuleOn 'uso'`.
5. Capacidades `winKey` e `tray` (host + `lib/capabilities.ts`) e filtros: página Teclado, grade da bandeja, menu Windows.
6. Regra do módulo Apps (D4).
7. Interface: reaplicar os trechos do parcial em `notch.tsx` sobre a versão nova; `apps-tab.tsx` sem `TaskbarButtons`.
8. `CONTRATOS.md` seções 6 e 7; `scenes/ai.mjs` com cenas da tecla Win e da bandeja sem capacidade.
9. Testes.

**Aceite AI-2:** com tudo ligado nada muda; desligar Docker tira a entrada e o leitor; desligar Claude faz a permissão ir para o terminal; religar volta sem reiniciar; o estado sobrevive ao reinício; CPU parado igual ao de antes (~0,02%).

## 5. Testes
**O executor roda sozinho**
- `notch2/ui`: `npm ci`, `npm run build`, `npm run lint`, `npm run check:hooks`, `npm run test:hooks`.
- Parser PowerShell 5.1 em todo `.ps1` mexido; BOM UTF-8 nos `.ps1` novos.
- `powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\capacidades-modulos.test.ps1` → código 0; atualizar para `winKey`/`tray`, para `claude` desligado sem parar o `$claudeTimer` e para `uso` desligado bloqueando o cache.
- Testes do hook com `LOCALAPPDATA` e `NOTCH_DATA_DIR` temporários; antes e depois, conferir que data de `%LOCALAPPDATA%\gustavo-notch\hook.log` e da pasta `claude\` reais **não mudou**. Incluir `CLAUDE_CODE_ENTRYPOINT=claude-desktop`, `dados.js` ausente (hook grava no caminho antigo), stdout vazio, menos de 150 ms.
- `dados.test.js`: Windows com e sem `LOCALAPPDATA`, macOS, Linux com e sem `XDG_STATE_HOME`, `NOTCH_DATA_DIR`.
- C# alterado (`StateWatch.BeatOn`): compilar num `powershell.exe` separado **depois** dos tipos do host (`apps.cs`, `taskbar.cs`, `audio.cs`, `winkey.cs`, `tray.cs`…). Só C# 5.
- Preview headless (`PREVIEW_SLOT=22`, `EDGE_PROFILE` próprio): AI-1 cenas `base` iguais às de hoje; AI-2 `sem-docker`, `sem-avell`, `sem-taskbar`, `sem-winkey`, `sem-tray`, `modulos`, `sem-claude`, `sem-midia`, `apps-desligado`, mais `fechado` e `agora` com tudo ligado (iguais).
- Proibido: reiniciar o notch real, mexer no `~/.claude` real, instalar Rust/Tauri.

**Roteiro no notch real (orquestrador)**
- AI-1: reabrir o notch e passar por todas as abas e páginas dos Ajustes; prompt numa sessão do Claude e o card atualiza; permissão respondida pelo notch; `hook.log` sem erro novo; sessão no terminal atualiza `uso\claude.json`.
- AI-2: Ajustes › Módulos mostra os 10 ("Indisponível" onde falta a capacidade); desligar Mídia com Spotify tocando → card "módulo desligado" e capa some da pílula; desligar Claude → `notch2.vivo` some e o pedido aparece só no terminal (religar: volta); desligar Docker → entrada some da aba Note; Fila e Agentes → abas somem; Uso → chip some e o cache para (log); Apps → aba some e tecla Win, ⊞ e Win+B seguem a D4; Acessórios → chips somem; reiniciar com algo desligado continua desligado; ligar tudo igual a antes; Modo Jogo ligado com o Claude desligado; CPU parado depois de 30 s; ThinkPad sem Avell, NVIDIA e Docker não mostra os itens correspondentes.

## 6. Riscos
- **`hook.js` roda em toda sessão:** o `require` novo no topo quebra tudo se falhar → try com reserva, regressão completa antes de juntar, `hook.js` e `dados.js` aplicados juntos na main.
- **Conflitos na junção**, principalmente `notch.tsx` e a linha do `ready`. A ordem do `ready` importa: `uiReady` antes de `Sync-WinKey`, `capabilities` antes de `Sync-NotchModules`.
- **Módulo Claude desligado parando o cache do uso:** resolvido mantendo o `$claudeTimer` vivo.
- **Regra duplicada:** `Test-UsageModuleOn` vs `Test-ModuleOn`; `$script:uiReady` declarado duas vezes.
- **Módulo Apps desligado** deixa tecla Win e ⊞ apontando para uma aba que não existe (D4).
- **`CONTRATOS.md` envelhecer:** os tipos forçam o `messages.ts`, o `.md` não. Regra: mensagem ou arquivo novo = linha no `CONTRATOS.md`.
- **Fim de linha:** arquivos do parcial em LF, repo com `autocrlf=true`; troca de texto por script pode falhar calada.
- **AJ** (dividir o `notch2.ps1`) mexe nos mesmos blocos: fazer depois da AI, nunca em paralelo.
- **Linux real é mais difícil do que a tabela sugere:** o GNOME não implementa `wlr-layer-shell` (KDE, Hyprland e Sway sim); Wayland não deixa capturar tecla global nem listar janelas sem o IPC do compositor; WebKitGTK desenha diferente do Chromium; FACEIT e Gamers Club não rodam no Linux. A AI só documenta isso, não promete paridade.

## 7. Decisões em aberto (com recomendação)
- **D1. Vale fazer agora?** Recomendo AI-1 + AI-2 quando você quiser mexer em Módulos, independente de Linux (ganho real no Windows). Opções: (a) AI-1 + AI-2; (b) só AI-1 (zero mudança visível, só segurança); (c) arquivar: no mínimo o commit WIP local da onda 0 antes de apagar o worktree.
- **D2. Renomear a fase** para "Contratos, módulos e capacidades" (o "Linux" confunde); Linux vira só a seção 8 do `CONTRATOS.md`. Recomendo sim.
- **D3. Módulo Claude desligado = hook volta para o terminal** (apaga `notch2.vivo`). Recomendo sim.
- **D4. Módulo Apps desligado:** a aba Apps some e tecla Win, Win+S e Win+B **voltam para o Windows** (o host não captura); o ⊞ do dock abre o Iniciar do Windows. Alternativa: Apps desligado só esconde busca e fixados e mantém a aba.
- **D5. Uso pelo histórico do Claude Desktop pertence ao módulo `uso`**, não ao `desktop`. Recomendo sim.
- **D6. Capacidades novas `winKey` e `tray`.** Dock, tecla Win e bandeja **não** viram módulos (já têm chaves próprias). Recomendo sim.
- **D7. Apagar o worktree `ai` antigo** depois que a AI-2 entrar, mantendo a branch com o WIP por um tempo. Recomendo sim.

## 8. Fora de escopo
Qualquer host Linux ou macOS de verdade (instalar Rust/Tauri — o Smart App Control bloqueia exe sem assinatura —, WebKitGTK, layer-shell, MPRIS, PipeWire); mudar o formato das mensagens ou dos arquivos (só documentar e tipar) ou renomear a pasta de dados; dividir o `notch2.ps1` (é a AJ); módulos novos além dos 10; mudar o comportamento com tudo ligado; testar CS2, FPS ou rede de jogo.

## 9. Perguntas para o Gustavo
**Respondidas em 07/12:** Linux de verdade = Mint + i3 (X11, plano em `fase-linux.md`); fazer AI-1 e depois AI-2; Apps desligado → tecla Win e ⊞ voltam para o Windows (D4); D2, D3, D5, D6 e D7 aceitas como recomendado.
**Depois da AJ:** os trechos do `notch2.ps1` citados na AI-2 agora ficam nos módulos (`window.ps1`, `settings.ps1`, `claude.ps1`…) e o `StateWatch` no `watchers.cs`. Aplicar cada trecho do `<WIP>` no arquivo onde a função mora hoje e conferir com `host-lint.ps1`.

1. Você pensa em usar Linux de verdade (em qual máquina, e com GNOME, KDE ou Hyprland)? Ou a fase vale só pelo ganho no Windows (página Módulos, ThinkPad, testes do hook)?
2. Fazer agora: (a) as duas partes, (b) só a base sem mudança visível, (c) arquivar o trabalho parcial e deixar pra depois?
3. Com o módulo Apps desligado, a tecla Win e o ⊞ voltam a abrir o Iniciar do Windows (recomendado), ou Apps desligado só esconde a busca e os fixados?
