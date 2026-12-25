# Notificações › Central dentro do notch (T3 revista)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). `PREVIEW_SLOT=60`, tamanho G (~C# 150, host 250, interface 350, testes 450 linhas). Decisão do Gustavo (11/12): pode ler título e texto **só para a tela** (nada em log, arquivo, disco ou rede). Perguntas (§9) respondidas pela recomendação. **Fila do host:** medidor de áudio → recentes no menu (jump list) → comandos de fora (API local) → esta. Só começa depois de juntar a AR3 e o medidor de áudio.

## 1. Objetivo / fora
- **Objetivo:** nos Avisos, seção "Windows (N)" com os toasts pendentes: ícone e nome do app (casados como o selo: heurística + `notificacoesMapa`), título, texto e hora. Clique no selo do dock abre a lista filtrada pelo app. "Dispensar" só esconde no notch; nada é escrito no `wpndatabase.db`.
- **Fora:** imagens do toast (só o ícone do app); botões, resposta rápida e `launch`; apagar da Central do Windows; `Type` ≠ `toast`; desligar os banners do Windows; Linux.

## 2. Arquivos (a partir de `notch2/`)
- **Novos:** `host/notification-feed.cs` (`Notch2.Notifications.Feed`, P/Invoke próprio do `winsqlite3`; o `notifications.cs` continua sem `Payload`/`column_blob`), `host/notification-feed.ps1`, `host/testes/notificacoes-lista.test.ps1`, `ui/src/lib/notif-feed.ts`, `ui/src/hooks/use-notif-feed.ts`, `ui/src/components/notif-feed-view.tsx`, `ui/tools/testes/notif-feed.test.mjs`, `ui/tools/scenes/avisos-windows.mjs`.
- **Alterados:** `host/notifications.ps1` (contagem menos ocultas; vigia liga também com a lista na tela), `host/notifications.cs` (só consulta nova sem `Payload`), `host/cs-bundle.ps1`, `host/capabilities.ps1`, `host/notch2.ps1` (carregar e despachar), `host/testes/notificacoes.test.ps1`, `host/testes/capacidades-modulos.test.ps1`, `ui/src/contracts/messages.ts`, `ui/src/lib/capabilities.ts`, `ui/src/components/notices-view.tsx`, `dock-bar.tsx`, `dock-app-menu.tsx`, `notch.tsx`, `settings-dock.tsx` (só o texto da linha), `linux/capabilities.js`, `linux/testes/misc.test.js`, `CONTRATOS.md` (§2.6, §3/§4, §6, §8.3, §8.7).

## 3. Contratos
- **U→H `notifFeedWatch { on }`:** seção Windows na tela. `Payload` só é lido com `on: true`; com `false` o host apaga os itens da memória. A interface conta assinantes; o host zera no `ready`.
- **H→U `notifFeed`:** `{ available; reason?: 'off'|'game'|'fullscreen'|'error'; items: NotifItem[]; apps: NotifFeedApp[]; truncated }`.
  - `NotifItem = { id: string; app: string; title: string; body: string; at: number | null }` (`id` = `Notification.Id`, `app` = `PrimaryId`, `at` ms epoch).
  - `NotifFeedApp = { id; name; key: string | null; startId: string | null; count }` (`key` = chave do dock, estado `auto` ou `mapped`; `null` se esquecido ou sem casar).
  - Só quando muda; `available: false` → `items: []`.
- **U→H `notifHide { action: 'hide'|'restore'; ids?; app? }`:** ids só dígitos, presentes na última leitura, até 100 por mensagem; `app` presente na última leitura; `restore` devolve todas. Depois relê e manda `notifFeed` e `dockBadges`.
- **U→H `notifOpen { app }`:** com janela no dock, foca; senão abre pelo Iniciar (`Find-NotificationStartId` → `appLaunch`); sem achar, nada.
- **`dockBadges`:** pendentes **menos ocultas**.
- **Arquivo `%LOCALAPPDATA%\gustavo-notch\notificacoes-ocultas.json`:** `[123, 456]`, só números, até 500; a cada leitura boa fica só o que ainda está pendente. Nenhum id de app, nenhum texto.
- **Capacidade `notifList`:** exige `dockBadges` e `PRAGMA` com `Notification.Id`, `ArrivalTime`, `Payload`. Linux manda `false` explícito.
- **Ajuste:** sem chave nova; `dock.notificacoes` liga selo e lista; a linha vira "Notificações do Windows (selo e lista)".
- **Limites:** 100 itens mais novos (`ORDER BY n.Id DESC LIMIT 100`, `truncated`); `Payload` > 32 KB não é lido; título até 120 caracteres, texto até 500 (até 4 `<text>` juntados com `\n`); caracteres de controle removidos.

## 4. Ler o `Payload` (em C#, nunca como string no PowerShell)
- `sqlite3_column_blob`/`bytes`; decodificar por BOM UTF-8, UTF-16 (BOM ou zeros alternados) ou UTF-8. **Não verificado** que é XML UTF-8: passo 1 do roteiro.
- `XmlReader` com `DtdProcessing.Prohibit`, `XmlResolver = null`, `MaxCharactersInDocument = 65536`.
- Binding `template="ToastGeneric"`, senão o primeiro. Todos os `<text>` descendentes na ordem (cobre `group/subgroup` e `ToastText0x`); descartar `placement="attribution"`, vazios e `^\{\w+\}$`. Título = primeiro texto; corpo = o resto.
- Qualquer exceção → `title = ""`, `body = ""`, **sem mensagem**; a interface mostra "Notificação sem texto".
- `ArrivalTime` FILETIME plausível (> 1,2e17) → epoch; senão `at` = hora em que o host viu o `Id` pela primeira vez (só memória).
- **Gates:** só lê com `notifFeedWatch on`, `dock.notificacoes`, `notifList`, fora do Modo Jogo e da tela cheia (nesses o banco nem abre; `available: false` com `reason`). Vale nos dois modos (o selo continua só no Modo Dock). O vigia do `-wal` liga se o dock **ou** a lista precisar.
- **Sensível:** o texto só aparece com o painel aberto, nunca na pílula ou no dock. React escapa (proibido `dangerouslySetInnerHTML`); links não clicáveis.

## 5. Passos
1. `notification-feed.cs`: `Parse(byte[])`; `Read(path, max)` com SQL fixo `SELECT n.Id, h.PrimaryId, n.ArrivalTime, n.Payload … WHERE n.Type='toast' ORDER BY n.Id DESC LIMIT ?`, só leitura; C# 5. No `notifications.cs`, `PendingIds` (`SELECT n.Id, h.PrimaryId`, sem `Payload`). Registrar no `cs-bundle`.
2. `notification-feed.ps1`: puras `ConvertTo-NotificationFeed`, `Set-NotificationHidden`, `Test-NotificationFeedAllowed`; `Update-NotificationFeed`, `Invoke-NotificationFeedAction`; arquivo de ocultas. **Log só com texto fixo e números** (proibido `$_` e variável de texto no `Write-NotchLog`).
3. `notifications.ps1`: contagem por `PendingIds` menos ocultas; vigia compartilhado, o debounce chama as duas leituras.
4. Capacidade, despacho no `notch2.ps1`, Linux `notifList: false`.
5. Interface: `lib/notif-feed.ts` (pura: valida, filtra pela chave do dock, agrupa por app, mais novos primeiro, `whenLabel` vem para cá); `use-notif-feed` (estado **só em memória**, nada de `localStorage`); `notif-feed-view` (grupo com ícone, nome, número e "Dispensar todas"; linha com título em 1 linha, corpo em 2 linhas com texto inteiro no `title`, hora, "×" no hover; clique manda `notifOpen`; rodapé "Mostrar ocultas"). Ícone pelo `key` (dock) ou `startId` (cache de ícones dos Apps), senão a letra; conferir se o cache dos Apps existe no Modo Notch.
6. `notices-view.tsx`: alternância "Notch | Windows N" (só com `notifList`); `notch.tsx`: `noticesTab` e `noticesFilter`; `dock-bar.tsx`: selo clicável com `toasts > 0` (`stopPropagation` no `pointerdown` e no `click`), abre Avisos › Windows filtrado; `dock-app-menu.tsx`: item "Notificações (N)".
7. `CONTRATOS.md` e cena com textos falsos.

**Atenção:** o `lib/notices.ts` grava os avisos do notch no `localStorage` (disco). A lista do Windows **não pode** entrar nele.

## 6. Testes da executora
- `notificacoes-lista.test.ps1` com banco **sintético** em pasta temporária e `LOCALAPPDATA` trocado, em `powershell.exe` separado com os tipos do host carregados antes:
  - `Parse`: ToastGeneric, atribuição, `ToastText02`, group/subgroup, marcadores, XML malformado, XXE (`<!DOCTYPE … SYSTEM "file:///…">` não lê o arquivo), > 32 KB, UTF-16, controles, cortes;
  - leitura: limite 100, ordem, só `toast`; hash do banco igual depois;
  - ocultar: validação de ids e app, `restore`, limpeza do que saiu, contagem menos ocultas; arquivo casando `^\[[\d,\s]*\]$`;
  - gates: com contador falso de abertura, Modo Jogo, tela cheia e ajuste desligado não abrem o banco.
- **Varredura de privacidade:** sentinela `ZQX-SENTINELA-91` em título, texto, atribuição e payload quebrado; fluxo completo com `Write-NotchLog` num log temporário e falhas forçadas (banco travado, `Send-ToUi` lançando); varrer **todos os arquivos** da pasta temporária e os logs: zero ocorrências. Checagem estática do `notification-feed.ps1`: todo `Write-NotchLog` só com literal ou variável numérica permitida.
- `notificacoes.test.ps1` e `capacidades-modulos.test.ps1` atualizados.
- `notif-feed.test.mjs`: funções puras + checagem estática dos 3 arquivos novos da interface sem `localStorage`, `sessionStorage`, `indexedDB`, `console.`, `fetch(`.
- `npm run build`, lint, `tsc`, `node --test` do Linux, preview `avisos-windows` (slot 60): lista, filtro, vazio, pausado, ocultas.

## 7. Roteiro no notch real (orquestradora)
1. Toast próprio pelo AUMID do PowerShell (título "Teste do notch", texto "Linha 2 ZQX-SENTINELA-91"): aparece em Avisos › Windows em até 1 s com título e texto certos (confirma a codificação); num app mapeado: selo, clique abre a lista filtrada.
2. Dispensar: some do notch, selo baixa, continua no Win+N; `-Reabrir`: continua oculto.
3. Limpar na Central: some do notch e sai do arquivo de ocultas.
4. `modo-jogo.ativo`: "pausado", banco não lido (log só números).
5. `Select-String` da sentinela em `%LOCALAPPDATA%\gustavo-notch\` (log, json, Local Storage do WebView2): zero.
6. Gustavo confere WhatsApp, Opera GX e Claude.

## 8. Riscos
- Codificação/formato do `Payload` diferente (não verificado): pego no passo 1 do roteiro; ajuste no `Parse`.
- Insider muda o esquema: `notifList: false`, o selo continua.
- Compartilhar a tela com o painel aberto expõe o texto (pergunta 1).
- Dump de memória do WebView2/host pode conter o texto: fora do controle; aceito.
- Conflitos: `messages.ts` (áudio), `CONTRATOS.md` e `settings-dock.tsx` (AR3), `notch.tsx`.
- **Linux:** `notifList: false` agora; no futuro `dunstctl history` se o daemon for dunst (não verificado no Mint+i3 do amigo); `dbus-monitor` só como reserva.

## 9. Perguntas (respondidas pela recomendação)
1. Botão "olho" para esconder o texto ao compartilhar a tela: **não agora**.
2. Posição na fila: **depois da API local**.
3. Desligar os banners do Windows: **deixar** até usar a lista por uns dias.
