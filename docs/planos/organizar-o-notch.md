# Acabamento › Organizar o notch

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, main `8414d11`, só leitura; preview headless no slot 66). Só reorganiza e dá acabamento, sem função nova. Decidido pela recomendação, sem perguntas. **[V]** conferido; **[S]** suposição.

## 1. O que o Gustavo sente primeiro
1. **Tecla de volume sem resposta [V]:** em `lib/surface.ts` o cartão `volume` perde para painel aberto, "terminou", reunião, fila mandada e foco; o volume muda sem barra (e o OSD do Windows também não aparece).
2. **Ajustes › Geral com texto vazando [V]:** "Avisar reuniões" passa da borda depois que o aviso das teclas entrou em Geral.
3. **Bandeja confusa [V]:** em Ajustes › Dock, "Ícones da bandeja" e "Menu dos apps da bandeja" em cartões diferentes; o menu vale também no Modo Notch, mas a página diz "Valem quando o modo for Dock".
4. **Menus sem padrão [V]:** confirmação de 4 s vermelha no menu de Energia × 3 s rosa no menu do app; cabeçalho 26 px × 30 px; "Fechar todas" sozinha numa 3ª linha; o mesmo ícone `Gauge` para "Win+B → Bandeja", "Ícones de status" e Uso da IA.
5. **Sem vaga para o Celular [V]:** a coluna dos Ajustes tem 10 páginas, sem espaço para a 11ª.
6. **Host acordando à toa [V no código, S no custo]:** vigia da espiã da bandeja a cada 2 s (`tray.ps1`); `Get-Process` dos anti-cheats a cada 5 s no aviso das teclas (`osd-keys.ps1`) e de novo na tecla Win (`winkey.ps1`).
7. **`notch.tsx` com 1429 linhas [V]:** quatro estados de menu soltos (`menu`, `appMenuKey`, `trayMenuOpen`, `powerMenuOpen`) fechados à mão em 6 lugares; launcher e painel no mesmo arquivo.

**Sem problema [V]:** fechado não anima em loop; timers da interface dependem do painel ou são lentos; teclado em menu aberto com o mouse não chega (NOACTIVATE), o Esc geral fecha.
**Fica como está:** menu "Windows" da aba Apps e "Menu do Windows" da bandeja sem dados ao vivo (saídas de emergência); nome "Avisos" (a Central vai mexer); chave `avisoTeclas` do `config.json`.

## 2. Árvore de Ajustes (Parte 1) — 10 → 9 páginas, a vaga é do Celular
| Página | Conteúdo |
| :--- | :--- |
| **Geral** (abas **Geral \| Módulos**) | Geral: Tamanho, Painel (Passar/Clicar), Foco, Som do Claude, Avisar reuniões. Módulos: os 13 em **duas colunas** |
| Modo | sem mudança |
| **Dock** | Esquerda "Apps na barra": Apps abertos ("Também os não fixados"), Abertos primeiro ("Desligado: a ordem do arraste"), Miniaturas das janelas, Notificações no selo ("Só o número, nunca o texto"), linha "Notificações por app ›". Direita "Bandeja, status e hora": Ícones da bandeja ("À vista, antes do ^"), **Menu da bandeja** ("Botão direito: menu do app e Fechar. Vale também em Apps › Bandeja"), Ícones de status, Data. Saem os rodapés "Arraste…" e "Win+1…9: em Teclado". No Modo Notch: "Valem no Modo Dock (agora: Notch). O menu da bandeja vale nos dois." |
| Faixa, Estilo | sem mudança |
| **Teclado** | Esquerda "Tecla Win": estado, Ligada/Desligada, Win+1…9 → dock, Pausar com anti-cheat (linhas compactas), rodapé "Win+L, Win+D, Win+E e os outros seguem do Windows. Ctrl+Esc: Iniciar do Windows." Direita "Atalhos": Win+S → Apps, Win+N → Avisos, Win+A → aba Note, Win+B → Bandeja (ícone `Layers`), **Teclas de volume** ("Barra do notch no lugar do aviso do Windows; volta ao Windows no Modo Jogo, em tela cheia e com anti-cheat"). A página aparece com `winKey` **ou** `keyOsd`; as linhas da Win somem sem `winKey` |
| Claude, Neko, Sobre | sem mudança |

## 3. Partes
Partes 1, 2 e 4 rodam em paralelo (arquivos separados; só a 4 é de host). A 3 começa depois de juntar a 2. Recomendado rodar **antes** de "Dock › Recentes no menu dos apps".

### Parte 1 de 4 — Ajustes enxutos (P/M, só interface, `PREVIEW_SLOT=66`)
- **Objetivo:** a árvore da §2. **Fora:** chaves do `config.json`, host, a página do Celular.
- **Arquivos:** `ui/src/components/settings-general.tsx`, `settings-keys.tsx`, `settings-dock.tsx`, `settings-modules.tsx`, `settings-view.tsx`, `ui/src/lib/settings-pages.ts`, `settings-index.ts`, `ui/tools/testes/ajustes.test.mjs`, cena nova `ui/tools/scenes/organizar-ajustes.mjs`, `notch2/CONTRATOS.md` (só em que página fica cada chave: `avisoTeclas` e `dock`).
- **Contratos:** nenhuma mensagem nova. Busca: `general.keyOsd` → `keys.volume`. `modules` ganha `parent: 'general'`; `general` ganha `tabLabel: 'Geral'`.
- **Passos:** (1) Módulos como aba de Geral e troca do id em `settings-pages.ts`; (2) `settings-index.ts`; (3) `settings-view.tsx`: Teclado escondido só sem `winKey` e sem `keyOsd`; `openSettings('modules')` continua pelo `navOwner`; (4) Geral sem o aviso das teclas; (5) Teclado e Dock conforme §2; (6) Módulos em duas colunas; (7) teste dos Ajustes (ordem dos ids, páginas visíveis, busca "volume" → `keys.volume`, Módulos como aba); (8) `CONTRATOS.md`.
- **Testes:** `npm ci`, build, lint, `node --test tools/testes/*.test.mjs`; preview `ajustes-geral`, `ajustes-dock`, `ajustes-dock-notch`, `ajustes-teclado`, `modulos`, `ajustes-busca-caps`, `ajustes-9-paginas` e a cena nova, M e G; abrir os PNGs: nenhum texto passa da borda.
- **Roteiro real:** cada página nos três tamanhos; buscar "volume" → Teclado; card "Módulo desligado" → Geral › Módulos; desligar "Menu da bandeja" → botão direito volta ao menu do Windows.

### Parte 2 de 4 — Menus e avisos no mesmo padrão (M, só interface, `PREVIEW_SLOT=67`)
- **Objetivo:** barra de volume sempre aparece (menos com pedido do Claude e menus); menus com mesmo cabeçalho, altura de linha e confirmação; cabeçalho do painel mais limpo. **Fora:** teclado nos menus, itens novos, aba Apps.
- **Arquivos:** `ui/src/lib/surface.ts`, `ui/tools/testes/surface.test.mjs`; novos `ui/src/components/menu-parts.tsx` (`MenuHeader` 30 px, `MenuRow` 28 px, perigo único `bg-red-500/25 text-red-200`) e `ui/src/hooks/use-confirm.ts` (2º clique, `CONFIRM_MS = 4000`); `power-menu.tsx`, `dock-app-menu.tsx`, `tray-menu.tsx`, `tray-grid.tsx`, `usage-chip.tsx`, `key-osd.tsx` (variante `overlay`); `ui/src/lib/power-menu.ts`; testes `power-menu.test.mjs`, `tray-menu.test.mjs`; **um trecho só** em `notch.tsx` (o `KeyOsd` `overlay` no bloco do painel).
- **Passos:** (1) `surface.ts`: menus > painel > pergunta/permissão > **volume** > terminou > reunião > fila mandada > foco > prévia > bateria/uso/resumo/impressora; testes: volume vence terminou/reunião/foco, perde para pedido, menu e painel. (2) Painel aberto + volume: faixa `overlay` de 1,5 s no topo do painel (absoluta, 260×30, `pointer-events: none`). (3) `menu-parts` + `use-confirm` nos três menus; rótulo "<Ação>? Clique de novo"; sair do item, Esc ou prazo cancela. (4) Menu do app: três colunas quando há "Fechar"; "Fechar todas" na mesma linha. (5) `usage-chip` sem leitura: só o medidor apagado com dica (sai "Uso: sem leitura").
- **Testes:** os da Parte 1 + preview `energia-menu`, `bandeja-menu`, `bandeja-menu-acoes`, `dockMenuApp`, `dockMenuAppSem`, `aviso-teclas`, `cabecalho` e cena nova `menus-padrao.mjs` (três menus lado a lado; volume com "terminou" e com o painel aberto).
- **Roteiro real:** volume com "terminou" na tela → barra; com painel aberto → faixa; Reiniciar pelo ⊞ e fechar app pelo menu e pela Bandeja → mesma confirmação; Esc cancela.

### Parte 3 de 4 — Desmontar o `notch.tsx` (M, só interface, `PREVIEW_SLOT=68`, depois da Parte 2)
- **Objetivo:** `notch.tsx` abaixo de ~1000 linhas **sem mudar comportamento**. **Fora:** visual, prioridade, texto.
- **Arquivos:** `ui/src/components/notch.tsx`; novos `ui/src/lib/menus.ts` (redutor puro), `ui/src/hooks/use-card-menus.ts`, `use-dock-peek.ts`, `use-launcher-commands.ts`, `ui/src/components/panel-view.tsx`; teste `ui/tools/testes/menus.test.mjs`; `docs/refatoracao-modos-notch-dock.md` (coluna "Onde").
- **Passos (um por vez, build a cada um):** (1) estado único `openMenu: { kind: 'quick' | 'app' | 'tray' | 'power'; x?; key? } | null`, `SurfaceInput` com os mesmos booleanos derivados; abrir um fecha os outros pelo redutor; saem os 6 resets manuais. (2) Prévia do dock → `use-dock-peek`. (3) `launcherContext` + `runLauncherCommand` → `use-launcher-commands`. (4) Bloco `card === 'panel'` → `panel-view.tsx`.
- **Testes:** `menus.test.mjs` (abrir um fecha os outros; `closePanel` zera; pedido do Claude não apaga o menu guardado); os de sempre + `surface.test`; preview **da main e do worktree** (`fechado`, `agora`, `ajustes`, `dockMenuApp`, `energia-menu`, `bandeja-menu`, `dock-previa-lista`, `busca-comandos`, `superficie-*`): PNGs iguais, diferença só com motivo escrito.
- **Roteiro real:** abrir/fechar por mouse e Win, os quatro menus, prévia de janelas, `>` e `=`, trocar Notch ↔ Dock com menu aberto.

### Parte 4 de 4 — Host parado mais leve (M, host)
- **Objetivo:** tirar os três despertares periódicos do PowerShell com o notch parado. **Fora:** mídia (3 s), releitura do Claude (15 s), lógica de pausa.
- **Arquivos:** `notch2/host/watchers.cs`, `osd-keys.ps1`, `winkey.ps1`, `tray-spy.cs`, `tray.ps1`, testes `aviso-teclas.test.ps1`, `tecla-win-numeros.test.ps1`, `bandeja-menu.test.ps1`, `CONTRATOS.md` (parágrafo da espiã: "vigia por evento").
- **Passos:** (1) anti-cheat numa vigia só: a thread do `StateWatch` olha os anti-cheats a cada 5 s com `Process.GetProcessesByName` no C# e só chama `Dispatcher.BeginInvoke` quando muda; `Sync-KeyOsd` e `Sync-WinKey` leem a propriedade nova; saem `keyOsdWatch` e `winKeyWatch`. C# 5. (2) Espiã: ao receber `TaskbarCreated`, callback pelo dispatcher (padrão do `FolderWatch`); sai o `traySpyWatch` de 2 s. (3) Conferir em que thread roda o timer de 250 ms da espiã [S]; se for da interface, trocar.
- **Testes:** parser de todo `.ps1` mexido; os três testes acima + `cs-bundle`, `capacidades-modulos`, `host-lint`, `host-snapshot`; C# compilado em `powershell.exe` separado **depois dos tipos do host**; processo falso (nome injetado) dispara o callback só na mudança.
- **Roteiro real:** CPU do host e do WebView2 60 s parado e fechado, antes/depois, Notch e Dock; processo com nome de anti-cheat (teste): Win e aviso das teclas pausam e voltam em ≤ 5 s; `Stop-Process explorer`: ícones da bandeja voltam.

## 4. Riscos
- Ajustes apertados (~240 px): toda linha movida com print em M e G.
- Parte 3 mexe em temporizadores sensíveis (foco, prévia, hover): rede = preview antes/depois + roteiro real. Recentes e Central refazem poucos trechos no `notch.tsx`.
- Volume por cima de "terminou" encobre "Usar próximo" por 1,5 s (aceitável).
- Parte 4: callback do C# para o PowerShell sempre pelo dispatcher.
- Fim de linha: seguir o do arquivo, usar o Edit tool.
