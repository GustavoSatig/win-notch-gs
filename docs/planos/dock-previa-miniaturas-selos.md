# Dock: prévia das janelas, miniaturas e selos por app

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano de 10/12/2026, **rascunho aguardando as respostas do Gustavo (§13)**. Base: `main` em `eafcc6c` (v0.5.1) **mais o diff ainda não commitado** em `notch2/host/dock.ps1` (agrupamento da Steam: `Select-DockPin`/`Find-DockStartId`, e `Sync-DockReserve` sem reserva em tela cheia) e em `notch2/host/notch2.ps1` (reinício adiado com as telas mudando em tela cheia). **Commitar esse diff antes de abrir qualquer worktree da F2**, senão o `git apply -3` entra em conflito (a F1 e a F3 só mexem na interface e não são afetadas). Fontes: `CLAUDE.md`, `NOTCH2.md`, `notch2/CONTRATOS.md` §2.6, §5, §6 e §8, `docs/planos/barra-sobreposta.md` (formato), `.claude/agents/executor.md`. Antes de codar, leia as lições do `CLAUDE.md` (BOM, C# 5, fim de linha, variáveis sem diferença de maiúsculas, ComImport por CLSID).
>
> Feito pelo planejador (Opus, só leitura) e conferido pelo orquestrador em 10/12: lista de janelas sem as de outras áreas de trabalho virtuais (`DWMWA_CLOAKED` em `apps.cs`), `use-media.ts` guarda toda `image` sem chave `app:`, `resolveCard` com `if (dock) return null`, constantes do dock em `settings-extra.ps1`, `wpndatabase.db` (1 MB) e `winsqlite3.dll`/`dwmapi.dll` (assinatura Valid).

## Resumo (uma tela)
O pedido: no Modo Dock, parar o mouse num app com janelas mostra as janelas dele (miniatura quando der), e cada app mostra um selo de notificação. O plano muda três coisas em relação à ideia inicial:
1. **A (prévia ao parar o mouse) não precisa de host nem de mensagem nova.** A mensagem `dock` já traz as janelas de cada app (`id`, `title`, `minimized`, `flashing`), e as ações `dockWindow focus|close` já existem (`Invoke-DockWindow` → `Notch2.Native.FocusWindow`). A F1 é só interface e funciona no Linux sem mexer nele.
2. **C nível 2 (número no título) também é só interface.** O título novo já chega: o evento 6 do shell cai em `Receive-DockEvent`, depois em `Update-Dock`, e a assinatura inclui o título. É uma função pura em TS.
3. **B: miniatura ao vivo do DWM, não foto com `PrintWindow`, mas só se passar num teste de 1 h (S0) antes da F2.** Motivos na §3. Se o S0 falhar, a F2 sai com `PrintWindow` (§5.2b).

| Fase | O que entrega | Host? | Tamanho | Roda junto com |
| :--- | :--- | :--- | :--- | :--- |
| **F1** Prévia com lista | Cartão acima do app: janelas (título, minimizada, piscando, ×); clicar traz a janela para a frente | não | M (~350 linhas + testes) | F4 (spike) |
| **S0** Teste do DWM (orquestrador) | Decide se a F2 usa DWM ao vivo ou foto com `PrintWindow` | só script no scratchpad | ~1 h | F1 |
| **F2** Miniaturas | Miniaturas no cartão, interruptor em Ajustes › Modo, capacidade `dockThumbs` | sim (arquivos novos + poucas linhas em `notch2.ps1`/`window.ps1`) | L | F3 |
| **F3** Selos por título | Número `(N)` no ícone e na janela do cartão; o piscar continua como hoje | não | S | F2 |
| **F4** Spike das notificações reais | Decisão go/no-go para uma F5 (não implementa) | não (scripts no scratchpad) | S, 1–2 h com o Gustavo | qualquer uma |
| F5 (só se a F4 der go e o Gustavo pedir) | Contagem de toasts por app no dock | sim | M | nenhuma com host |

Ordem: **F1 → (F2 ∥ F3)**. A F4 pode rodar a qualquer hora (não mexe no repo e precisa do Gustavo presente). `PREVIEW_SLOT`: F1 = 37, F2 = 38, F3 = 39. As próximas sessões seriam `note-setup #25` em diante.

## 0. O que existe hoje (conferido no código)
- **Lista de janelas:** `Notch2.Apps.Windows.List` (`host/apps.cs`) filtra as janelas `DWMWA_CLOAKED`. Por isso **janelas de outra área de trabalho virtual já não aparecem**, igual à barra do Windows. Também tira as do próprio processo, as NOACTIVATE e as TOOLWINDOW. `Get-DockWindowList` (`dock.ps1` ~219) acrescenta AUMID, pai e `minimized` (`IsIconic`).
- **Agrupamento e envio:** `ConvertTo-DockApps` (~131, função pura) e `Update-Dock` (~281). A assinatura inclui `id, title, minimized, flashing`, e o envio é `Send-ToUi @{ type='dock'; apps; foreground }`. `foreground` é a **chave do app**, não o id da janela.
- **Eventos:** `Receive-DockEvent` (~352): 0x8006 = piscando (`$script:dockFlash`, e `dockAttention` com a barra escondida); 4/0x8004/2 tiram a marca; 6 com título diferente → debounce de 250 ms → `Update-Dock`. Só observa com `$script:dockOn` (o `dockWatch` da interface).
- **Ações:** `Invoke-DockWindow` só age em ids de `$script:dockWindowIds` e em `$DOCK_ACTIONS = focus, minimize, close`; `close` é `WM_CLOSE` (`WindowOps.Close`, `PostMessage`).
- **Imagens:** `Send-Image` (`window.ps1` ~142) manda `{type:'image', key, data}`. **Atenção:** `use-media.ts` guarda **toda** `image` cuja chave não começa com `app:`. Miniatura mandada por `image` ficaria acumulada no mapa da mídia, então precisa de mensagem própria (só vale na variante `PrintWindow`). `$script:imageCache` marca "já mandada uma vez", o que não serve para foto que muda.
- **Captura:** nenhum código hoje (`PrintWindow`, `DwmRegisterThumbnail`, `GraphicsCapture`, `BitBlt`: nada).
- **Cartão no Modo Dock:** `DockStack`/`CardBox` (`dock-stack.tsx`) e `dockBounds` (`lib/bounds.ts`). A região cresce antes da animação, fica exata no fim (`settleDock`), e o vão de 8 px faz parte da caixa do cartão. Os menus abrem centrados no ícone (`appMenuX` → `cx`). `resolveCard` (`lib/surface.ts`) decide o cartão; no Modo Dock, `if (dock) return null` vem depois de `focusDone`.
- **Janela:** 900 × 420 DIPs (`$WINDOW_W/H`). Em px de CSS: M 900 × 420, G (zoom 1,15) 782 × 365, P 1058 × 494. Altura máxima do cartão = `view.h − 6 − 40 − 8 − 30` = **336 (M), 281 (G)**. Largura máxima = `view.w − 60` = **840 (M), 722 (G)**.
- **Escala:** CSS × `zoomFactor` = DIPs; DIPs × `$script:scale` = px físicos (`Set-HitRegion`). `DpiChanged` atualiza `$script:scale`.
- **Sistema (só existência, assinatura e tamanho):** `wpndatabase.db` existe (1 MB) com `-wal` (74 KB) e `-shm` (32 KB), ou seja, modo WAL. `System32\winsqlite3.dll` 3.53.4 e `dwmapi.dll` 10.0.26100.8875 têm assinatura **Valid** da Microsoft Windows.

## 1. Objetivo e fora de escopo
**Objetivo:** no Modo Dock, parar o mouse num app com janelas mostra as janelas dele (com miniatura quando der). Cada app mostra um selo com o número de não lidos que o título dele informa. Além disso, um experimento responde se dá para ler as notificações reais do Windows por app.

**Fora:** abas do navegador (§9); selo por toast (F5, só depois do spike e se o Gustavo pedir); prévia no Modo Notch (topo); botão do meio fechando janela; mudar o menu do botão direito (`dock-app-menu.tsx` continua igual); mudar `dock.ps1`, `dock.cs`, `apps.cs`, `monitors.*`, `taskbar.*` e `placement.ps1`.

## 2. F1: prévia com lista (só interface)
### 2.1 Comportamento
| Situação | O que acontece |
| :--- | :--- |
| Mouse para num app com ≥ 1 janela | Depois de **450 ms** (`PEEK_OPEN_MS`) o cartão abre acima do ícone (`cx` = centro do ícone, preso à janela pela `cardCenter`) |
| Cartão aberto, mouse passa para outro app com janelas | Troca em **80 ms** (`PEEK_SWITCH_MS`), sem fechar |
| App sem janela (fixado fechado) | Sem cartão; fica a dica nativa `title` (`dockAppTitle`) |
| Mouse sai do ícone | Fecha em **300 ms** (`PEEK_LEAVE_MS`), a não ser que entre no cartão ou em outro app com janelas. O vão de 8 px leva < 300 ms para atravessar |
| Mouse sai do dock inteiro | `handleLeave` → `closePanel` em 320 ms (já existe); `closePanel` também zera a prévia |
| Clique no ícone | Ação de hoje (`dockActions.click` → `leaveForApp` fecha o cartão). O mesmo app não reabre a prévia até o mouse sair do ícone (`peekBlocked = key`), como no Windows |
| Clique numa janela do cartão | `dockActions.window(id, 'focus')`: `FocusWindow`, sem piscar; o cartão fecha |
| × na janela | `dock.actions.window(id, 'close')` **sem** `leaveForApp` (o cartão continua). A lista se atualiza pelo `dock`; sem janelas, o cartão fecha |
| Botão direito | Abre o menu do app (`appMenu` tem prioridade e a prévia fecha) |
| Roda do mouse no dock | Fecha a prévia |
| Minimizada | Linha esmaecida com "minimizada" em `text-white/40` |
| Piscando | Ponto âmbar na linha (como no menu) |
| Painel, menu rápido, menu do app/"^" ou pedido do Claude na tela | Sem prévia (a prévia é o cartão de menor prioridade) |
| Modo Jogo | Prévia em lista (sem miniatura na F2) |
| Tela cheia | O notch já some (`ShowWindow 0`); nada |
| Dock · Neko | Com o dock à mostra (mouse no Neko), igual. `dockVisible` fica `true` enquanto houver cartão |
| Esc | `closePanel` (já existe) |
| Vários monitores / P, M, G | O tamanho do cartão é calculado pela `view` atual (§2.3). A região vem do `dockBounds`, que já está pronto |
| Linux | Funciona igual (mesma mensagem `dock`; no i3 `minimized` é sempre falso) |

### 2.2 Formato do cartão
- **Lista** (F1 sempre; na F2, sem miniatura ou com 5 janelas ou mais): largura 320 (`DOCK_MENU_W`). Cabeçalho de 30 px (ícone, nome, "N janelas"), linhas de 28 px com no máximo **6**, e "e mais N janelas" em 16 px. Linha = ponto (âmbar piscando / `white/20` minimizada / `white/60` normal) + título truncado + × (aparece no hover da linha).
- **Blocos lado a lado** (F2, de 1 a 4 janelas): bloco de 168 px (cabeçalho de 24 com ícone, título e ×, mais miniatura de 168 × 105 com `object-fit` "contain" e cantos de 8). Largura do cartão = `16 + n×168 + (n−1)×8` (4 blocos = 712 ≤ 722 em G). Altura = 149.
- `PeekTitle` (subcomponente usado nas duas formas) é **o único lugar onde a F3 mexe** no `dock-peek.tsx`.
- Modelo de item: `PeekItem { kind: 'window'; id; title; minimized; flashing }` vindo de `dockPeekItems(app)`. O `kind` deixa espaço para abas depois (§9).

### 2.3 Arquivos e passos (na ordem)
1. **`ui/src/lib/dock.ts`** (no fim do arquivo):
   - constantes `PEEK_OPEN_MS = 450`, `PEEK_SWITCH_MS = 80`, `PEEK_LEAVE_MS = 300`, `PEEK_MAX_ROWS = 6`, `PEEK_ROW_H = 28`, `PEEK_TILE_W = 168`, `PEEK_THUMB_H = 105`, `PEEK_MAX_TILES = 4`;
   - `export type PeekItem` e `dockPeekItems(app: DockApp): PeekItem[]` (ordem do host: a mais recente primeiro);
   - `dockPeekLayout(app, thumbs: boolean): 'list' | 'tiles'` (`tiles` só com `thumbs && 1 ≤ n ≤ 4`);
   - `dockPeekSize(app, thumbs, view): { w, h }`. Com a fórmula da §2.2, as linhas caem para `floor((view.h − 84 − 16 − 30 − 20) / 28)` se a altura passar do máximo, com piso de 3.
2. **`ui/src/lib/surface.ts`**:
   - `CardKind` ganha `'appPeek'` e `SurfaceInput` ganha `appPeek: boolean` (comentário "Modo Dock: mouse parado num app com janelas");
   - no `resolveCard`, troca `if (dock) return null` por `if (dock) return i.appPeek ? 'appPeek' : null`. Com isso menus, painel, pedido, terminou, reunião e foco ganham da prévia. No Modo Notch nunca há prévia.
3. **`ui/src/components/dock-peek.tsx`** (novo): `DockPeek({ app, icons, thumbs, onFocus, onClose, onPointerEnter, onPointerLeave })`, com `PeekTitle`, lista e blocos. Na F1 `thumbs = false`, e os blocos ficam prontos com o ícone grande como marcador (testáveis no preview com `thumbs = true`). Textos: "minimizada", "e mais N janelas", "Fechar esta janela".
4. **`ui/src/components/dock-bar.tsx`**:
   - `DockBarProps` ganha `onAppHover: (key: string | null, x: number) => void`;
   - no `DockSlot`, `onPointerEnter` chama `onAppHover(app.key, centro)`, `onPointerLeave` chama `onAppHover(null, 0)`, e o `title` só aparece em app **sem** janela (o `aria-label` fica);
   - no `onWheel` do meio, `onAppHover(null, 0)`.
5. **`ui/src/components/notch.tsx`**:
   - estado `peek: { key, x } | null`, `peekTimer` e `peekBlocked`;
   - `Mode` e `SIZES` ganham `appPeek: { w: 320, h: 150, r: 22 }`, e `NO_AUTO_OPEN` ganha `'appPeek'`;
   - `surfaceInput.appPeek = docked && Boolean(peekApp && peekApp.windows.length)`;
   - `size` para `appPeek` = `dockPeekSize`; `placeDx` e `dockCard.cx` também com `peek.x`;
   - `closePanel` e `openPanel` zeram `peek`, e `dockActions.click/launch` marcam `peekBlocked`;
   - `cardContent` mostra `<DockPeek …/>`; o `onAppHover` aplica os tempos da §2.1.
6. **Testes:**
   - `ui/tools/testes/surface.test.mjs`: casos `appPeek` (só no dock; perde para `appMenu`, `panel`, `question`, `done` e `meeting`; Modo Jogo com pedido mostra a prévia; Notch dá `null`; no Neko `dockVisible` fica `true`);
   - novo `ui/tools/testes/dock-peek.test.mjs` (`import './ts.mjs'`): `dockPeekSize` com 1–10 janelas, nas views M, G e P, listas e blocos, nunca acima do máximo; 5 janelas com `thumbs` dão lista; `dockPeekItems` mantém a ordem e as marcas;
   - nova cena `ui/tools/scenes/dock-previa.mjs`: `dock-previa-lista` (3 janelas, uma minimizada, uma piscando), `dock-previa-muitas` (9), `dock-previa-neko`, `dock-previa-zoom-g`, `dock-previa-blocos` (com `thumbs = true` forçado na cena). Todas com `clipCheck`.

## 3. Miniatura: DWM ao vivo × `PrintWindow` (decisão)
| | DWM (`DwmRegisterThumbnail`) | `PrintWindow(PW_RENDERFULLCONTENT)` |
| :--- | :--- | :--- |
| Privacidade | **Nenhum pixel passa pelo processo** (o DWM compõe direto); nada em memória, disco ou log | Bitmap no host (~16 MB por foto a 2560×1600) e JPEG em data URL no WebView2 |
| Janela minimizada | Provavelmente a última imagem, como na barra do Windows (**não verificado**: S0) | Não dá foto: ícone ou última foto guardada |
| Chromium/Electron (Opera, VS Code, Discord, Spotify, Steam) | Funciona (é o que a barra usa) | Funciona com `PW_RENDERFULLCONTENT`, mas força o app a redesenhar (50–200 ms) |
| UWP / ApplicationFrameHost | Funciona (barra) | Costuma sair preta ou só a moldura |
| App travado | Não trava | Pode travar a chamada: thread de fundo e `IsHungAppWindow` |
| CPU/memória | Quase zero no host; custo na GPU do `dwm.exe` só com o cartão aberto | Captura, redução e codificação por janela no hover |
| Encaixe na interface | Retângulo quadrado **por cima** do WebView2: nada de HTML por cima, nem cantos arredondados na imagem; só aparece com o cartão parado | HTML puro (cantos, borda, × por cima) |
| Riscos de integração | **Airspace** com o WebView2 (HwndHost), recorte pelo `SetWindowRgn`, posição em px físicos sincronizada com a animação | Imagem preta sem aviso (DRM, jogos D3D, proteção de captura) |

**Recomendação: DWM ao vivo, se o S0 passar.** Ganha em privacidade (restrição mais forte do Gustavo), em janela minimizada, em UWP e em custo. A fragilidade é a integração visual, e ela se testa em 1 h com janelas próprias. No DWM o × e o título ficam no cabeçalho do bloco, fora da imagem, o que já é o desenho da §2.2.

### 3.1 S0, teste do DWM (orquestrador, antes da F2; o executor não pode abrir janelas)
Script `s0-dwm.ps1` no scratchpad do orquestrador, rodado com `powershell.exe` 5.1 depois de avisar o Gustavo ("duas janelas de teste por ~30 s, não clique nelas"):
1. `SetProcessDpiAwarenessContext(-4)`; carregar WPF e as DLLs de `notch2\host\lib`.
2. **Fonte:** janela WPF própria de 640×400, "S0 fonte", com um retângulo que troca de cor a cada 500 ms (DispatcherTimer) e o texto "FONTE".
3. **Destino** imitando o host: `WindowStyle None`, `Topmost`, fundo transparente, WebView2 com `NavigateToString` (cartão escuro e um `div` de 168×105), `DwmEnableBlurBehindWindow` igual ao `window.ps1`, NOACTIVATE e `SetWindowRgn` com dois retângulos (base e cartão). Atrás dele, uma janela própria cinza e opaca, para nenhum pixel do Gustavo entrar na amostra.
4. Registrar duas miniaturas: uma no `div` e outra metade fora da região.
5. **Medir por amostra de pixels (sem salvar print):** (a) o centro do `div` tem a cor da fonte? Se não tiver, repetir com o `div` transparente no CSS, para saber se a miniatura fica por baixo do WebView2; (b) o ponto fora da região está sem miniatura?; (c) com a fonte minimizada, depois de 1 s, o `div` mostra a última cor?; (d) `DwmUnregisterThumbnail` some em ≤ 1 quadro?; (e) tamanho certo a 150% (e no AOC a 100%, se estiver ligado); (f) tempo de Register + Update.
6. **Go:** (a) numa das duas formas, (d) e (e). (b) é desejável; sem (b), a F2 limpa as miniaturas antes de qualquer mudança de região (já previsto). (c) decide a janela minimizada: sem (c), o ícone. **No-go:** (a) falha nas duas formas ou (e) erra o tamanho → F2 na variante `PrintWindow`.
7. Registrar o resultado no pedido da F2 (variante e forma do (a)).

**Resultado do S0 (10/12/2026, rodado pela orquestradora com janelas próprias): GO para o DWM ao vivo.**
- (a) A miniatura aparece **por cima** do WebView2, com HTML opaco e com HTML transparente atrás. Passou em 100% (AOC) e em 150% (tela do note).
- (e) Posição e tamanho exatos em px físicos nas duas escalas (fonte 480×300 DIPs → 480×300 px a 100% e 720×450 px a 150%; bordas conferidas a 4 px).
- (d) Desregistrar some em até ~20 ms (100%).
- (c) Fonte minimizada mostrou a última imagem (100%). A 150% a leitura veio inconclusiva (a janela cinza de teste subiu por cima ao minimizar; a rodada seguinte saiu preta porque a captura da tela veio vazia): **conferir no notch real**.
- (b) **A miniatura NÃO é recortada pelo `SetWindowRgn`**: aparece fora da região. A regra da §5.1 passa a ser obrigatória (retângulos só dentro de `$script:hitRects` e tirar tudo antes de qualquer `bounds` que mude a região).
- (f) Register + Update: ~17 ms na primeira, < 1 ms nas seguintes.
- O `DwmQueryThumbnailSourceSize` de janela minimizada real pode devolver tamanho 0: não desenhar, deixar o ícone.

## 4. Contratos novos
| Fase | Mensagem / arquivo | Formato |
| :--- | :--- | :--- |
| F1 | nenhuma | usa `dock` e `dockWindow` |
| F2 (DWM) | U→H `dockThumbs` | `{ items: { id: string; x: number; y: number; w: number; h: number }[] }`: retângulo do espaço da miniatura em px de CSS (viewport). `items: []` = tirar todas. Mandado só com o cartão parado, miniaturas ligadas, capacidade `dockThumbs` e fora do Modo Jogo. No máximo 6 itens |
| F2 (DWM) | H→U `dockThumbsShown` | `{ ids: string[] }`: as janelas com miniatura desenhada agora (a interface esconde o ícone dessas). O host manda `ids: []` quando tira tudo por conta própria |
| F2 (PrintWindow) | U→H `dockThumbs` `{ ids: string[] }`; H→U `dockThumb` `{ id: string; data: string \| null }` | JPEG em data URL; `null` = sem foto (minimizada, preta, travada, falhou). **Nunca** pela mensagem `image` |
| F2 | `config.json` | `dock.miniaturas` (bool, padrão `true`) ↔ `dock.thumbnails`. Linha do §5: `dock` `{ abertos, miniaturas, reservar, reservarNeko, status, data, esconderBarra }` ↔ `{ openApps, thumbnails, reserve, reserveNeko, status, date }` |
| F2 | capacidade `dockThumbs` | Windows: tipo `Notch2.DockThumbs.Live` (ou `.Photo`) carregado e composição do DWM ligada. Linux: `false` explícito (chave ausente vale "sim"). Sem ela, some o interruptor e o cartão nunca usa blocos |
| F3 | nenhuma | função pura sobre `title` |

Compatibilidade: o host Linux ignora `dockThumbs` ("outras são ignoradas", §8.1) e manda `dockThumbs: false`. Um host Linux antigo (sem a chave) recebe `dockThumbs` e ignora, e o bloco fica com o ícone, o que é uma degradação aceitável. Um host Windows antigo com interface nova faz o mesmo.

## 5. F2: miniaturas
### 5.1 Regras (as duas variantes)
- Só com cartão `appPeek` parado, `dock.miniaturas`, a capacidade e `!game`. O host confere de novo: `$script:dockOn`, `-not $script:gameOn`, `-not $script:fullscreen`, ids em `$script:dockWindowIds`, retângulo dentro de `$script:hitRects` e no máximo 6.
- Nada em disco e nada em log: o log só diz "Miniatura: falhou" com o `.exe`, sem o título.
- A interface manda `items: []` (ou para de pedir) **antes** de qualquer mudança: troca de app, número de janelas, fechar o cartão. Só volta a mandar no `onSettled` seguinte.
- O host limpa tudo em: `ready`, `ProcessFailed` do WebView2, `Closed`, `DpiChanged`, tela cheia entrando, Modo Jogo ligando, e `bounds` com algum retângulo de miniatura fora da região nova.

### 5.2a Variante DWM (recomendada)
1. **`host/dock-thumbs.cs`** (novo, C# 5, namespace `Notch2.DockThumbs`, sem COM):
   - `static class Live` com P/Invoke de `DwmRegisterThumbnail`, `DwmUnregisterThumbnail`, `DwmUpdateThumbnailProperties`, `DwmQueryThumbnailSourceSize`, `DwmIsCompositionEnabled` e `IsWindow`;
   - struct `Props { int Flags; Rect Dest; Rect Src; byte Opacity; [MarshalAs(UnmanagedType.Bool)] bool Visible; [MarshalAs(UnmanagedType.Bool)] bool ClientOnly; }` com `Flags = 0x1|0x4|0x8|0x10`, `Opacity = 255`, `ClientOnly = false`;
   - `Dictionary<long, IntPtr>` com as registradas;
   - `public static string[] Show(IntPtr dest, long[] ids, int[] ltrb)`: tira as que saíram, registra as novas, atualiza `Dest` com `Fit` e devolve os ids desenhados;
   - `public static void Clear()` e `public static bool CompositionOn()`;
   - `public static int[] Fit(int srcW, int srcH, int l, int t, int r, int b)`: pura, mantém a proporção, centraliza ("fit" sem cortar); fonte 0×0 devolve `null`.
2. **`host/dock-thumbs.ps1`** (novo, BOM; cabeçalho "Usa/Expõe/Mensagens" como os outros):
   - `try { Add-Type -TypeDefinition (...'dock-thumbs.cs') } catch { Write-NotchLog "Miniaturas (compilar): $_" }`;
   - `$DOCK_THUMBS_MAX = 6` e `$script:dockThumbIds = @()`;
   - `Test-DockThumbsAllowed($settings, [bool]$dockOn, [bool]$game, [bool]$fullscreen)`: pura;
   - `ConvertTo-DockThumbRects($items, $known, [double]$scale, [double]$zoom, $regionRects, [int]$cap)`: pura; CSS × zoom × escala, `[int]`; descarta id desconhecido, valor que não é número, w/h ≤ 0, retângulo fora de todos os `$regionRects` e o que passar de `$cap`; devolve `@(@{ id; l; t; r; b })`;
   - `Set-DockThumbs($msg)`, `Clear-DockThumbs` e `Test-DockThumbsInRegion` (limpa se algum retângulo saiu da região). Manda `dockThumbsShown` só quando a lista muda. Locais com nomes que não existem no topo (ex.: `$thumbCap`, `$wantIds`).
3. **`host/notch2.ps1`** (só o mínimo):
   - carregar `dock-thumbs.ps1` logo depois de `dock.ps1`;
   - no `switch`, `'dockThumbs' { Set-DockThumbs $msg }`;
   - no `'bounds'`, depois do `Set-HitRegion`, `Test-DockThumbsInRegion`;
   - `Clear-DockThumbs` no `ready`, no `add_ProcessFailed`, no `Add_Closed`, e no `Update-ScreenState` quando `$fs` vira `$true` e quando `$on` (Modo Jogo) vira `$true`;
   - `dockThumbs` na lista de mensagens do comentário.
4. **`host/window.ps1`**: no `Add_DpiChanged`, `Clear-DockThumbs` (uma linha).
5. **`host/capabilities.ps1`**: detector `dockThumbs = { [bool]('Notch2.DockThumbs.Live' -as [type]) -and [Notch2.DockThumbs.Live]::CompositionOn() }`.
6. **`host/settings-extra.ps1`** (só as constantes do dock):
   - `$DOCK_FLAGS` ganha `'miniaturas'`;
   - `$DOCK_DEFAULTS.miniaturas = $true` e `$DOCK_FLAG_UI.miniaturas = 'thumbnails'`;
   - comentário "dock.miniaturas = miniaturas das janelas na prévia do dock (só na memória)".
7. **Interface:**
   - `contracts/messages.ts`: as duas mensagens; `lib/capabilities.ts`: `'dockThumbs'`;
   - `lib/settings.ts`: `DockSettings.thumbnails`, padrão `true`, `normalizeSettings` com `typeof === 'boolean'`;
   - `settings-mode.tsx`: `DescribedOption` "Miniaturas das janelas", detalhe "Ao parar o mouse num app. Ficam só na memória.", `settingId="mode.thumbnails"`, só com `can('dockThumbs')`;
   - `settings-index.ts`: `mode.thumbnails` (palavras: `previa preview hover janelas abertas foto imagem dock barra privacidade`);
   - novo `hooks/use-dock-thumbs.ts`: `shown: ReadonlySet<string>`, `report(items)`, zera no `hello` e manda `[]` ao desmontar;
   - `dock-peek.tsx`, só a região dos blocos: `[data-thumb-slot=id]` com o ícone por baixo (some quando `shown.has(id)`). Com `settled`, mede `getBoundingClientRect` e chama `report`; na limpeza, `report([])`;
   - `notch.tsx`: estado `peekSettled`, que fica `false` quando o app ou o tamanho da prévia muda e `true` no `onSettled` do `DockStack`. O `onSettled` vira `() => { settleDock(); markPeekSettled() }`.
8. **Linux:** `linux/capabilities.js` com `dockThumbs: false` e o teste de capacidades do Linux atualizado.
9. **`CONTRATOS.md`:** §2.6 (duas linhas), §5 (linha `dock`), §6 (capacidade), §8.3 (`dockThumbs` falsa).

### 5.2b Variante `PrintWindow` (só se o S0 der no-go)
- `dock-thumbs.cs`: `Photo.CaptureAsync(long hwnd, int maxW, int maxH)` numa thread de fundo, como `StartAppTargetsAsync`. Pula `IsIconic` e `IsHungAppWindow`; usa `DWMWA_EXTENDED_FRAME_BOUNDS` (9), recusa área acima de 3840×2400, faz `PrintWindow(h, hdc, 2)` e `StretchBlt` HALFTONE para no máximo 336×210. Devolve BGRA.
- `Test-Blank`: 64 amostras quase iguais = preta → `null`.
- No PowerShell, JPEG com qualidade 80 pelo `JpegBitmapEncoder`, como o `Send-AppIcons`.
- Poll de 100 ms com limite de 600 ms; quem estourou fica 60 s "sem foto".
- Cache de memória `id → @{ at; data }` com TTL de 8 s e no máximo 8; no máximo 1 foto por janela a cada 2 s; pedidos durante uma captura se juntam.
- A interface guarda as fotos num `Map` só da prévia aberta, limpo ao fechar e no `hello`. Contrato da §4.

### 5.3 Testes da F2 (executor)
- Novo `host/testes/miniaturas.test.ps1`, no padrão do `modos.test.ps1` (`Import-HostFunctions`):
  - `ConvertTo-DockThumbRects`: escala 1,5 × zoom 1,15; id desconhecido; NaN; w = 0; retângulo fora da região; 7 itens viram 6;
  - `Test-DockThumbsAllowed` com tabela;
  - `Fit` (DWM) ou `Test-Blank` (PrintWindow) num `powershell.exe` separado, **carregando antes `native.cs`, `apps.cs` e `dock.cs`** e só depois `dock-thumbs.cs`.
- `modos.test.ps1` §1 e §2: chaves com `miniaturas`/`thumbnails`, ida e volta, lixo `"sim"` vira `true` (padrão). Mais `capacidades-modulos.test.ps1` (detector novo).
- UI: `normalizeSettings` (padrão `true`, lixo, `false`) num `dock-miniaturas.test.mjs`. Cena `ui/tools/scenes/dock-miniaturas.mjs`: blocos com `dockThumbsShown` falso escondendo o ícone; Ajustes › Modo com o interruptor e com `clipCheck`, porque a coluna do Dock já tem 5 linhas. Se cortar, encurtar os detalhes para uma linha.
- `host-lint.ps1 -Base <commit base>`: a sequência de `Add-Type` ganha `dock-thumbs.cs` (diferença esperada); BOM, fim de linha e parser com 0 erros. `host-snapshot.ps1 -Base`: só mudam as funções e variáveis novas, `$DOCK_*`, o `Get-NotchSettings` (`miniaturas=True`), as linhas do `notch2.ps1`/`window.ps1` e o tipo novo.
- Linux: `npm run check && npm test`.

## 6. F3: selos por título (só interface)
1. **`ui/src/lib/dock-badge.ts`** (novo, puro):
   - `titleCount(title): number | null`. Regra 1: `^\((\d{1,4})\+?\)\s+` (Discord, WhatsApp Web, YouTube, Teams). Regra 2: `\b(Caixa de entrada|Inbox) \((\d{1,5})\)` (Gmail/Outlook web). Zero dá `null`. Nada fora disso (`foto (2).png` e `Sem título (1)` ficam sem selo).
   - `appBadge(app): { count: number | null; flashing: boolean }`: soma das janelas; mostra "99+" acima de 99.
2. **`dock-bar.tsx`**, `DockSlot`: pílula `absolute top-[1px] right-[1px] h-[14px] min-w-[14px] rounded-full px-[3px] text-[9px] font-bold ring-2 ring-[color:var(--bg-mid,#0d0d12)]`. Fundo `bg-rose-500 text-white`; piscando, `bg-amber-300 text-black`. Piscando sem número continua o ponto âmbar de hoje.
3. **`lib/dock.ts`**, `dockAppTitle`: "Discord · 3 novas · 1 janela".
4. **`dock-peek.tsx`**, só o `PeekTitle`: pílula pequena com `titleCount(w.title)`.
5. **Testes:** novo `ui/tools/testes/dock-badge.test.mjs` (`(3) Discord`=3, `(12+) X`=12, `(0) X`=null, `Caixa de entrada (5) - a@b - Gmail`=5, `Inbox (1)`=1, `foto (2).png - Fotos`=null, `Discord`=null, `(1) foto.png`=1 (falso positivo aceito e documentado), soma e "99+"). Cena `ui/tools/scenes/dock-selos.mjs`.
- Limite conhecido: app que fecha para a bandeja (Discord, WhatsApp) não tem janela visível e fica sem selo; no navegador só conta a **aba ativa**. Os dois ficam para a F5.

## 7. F4: spike das notificações reais
**Não mexe no repo.** Quem escreve os scripts: uma sessão executora ou o orquestrador. O que roda sem o Gustavo é só (S4.0) e (S4.2-w). O resto roda **com o Gustavo na frente**.

- **S4.0 (já feito, só leitura):** `wpndatabase.db` existe em WAL; `winsqlite3.dll` 3.53.4 é assinada.
- **S4.1 API oficial sem pacote:** no PowerShell 5.1, carregar `[Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType=WindowsRuntime]` e chamar só `::Current.GetAccessStatus()`, que **não pede nada**. Anotar a exceção ou o status.
  - **Só se o Gustavo aprovar:** `RequestAccessAsync()` numa thread STA com Dispatcher. Pode aparecer um diálogo do Windows pedindo acesso às notificações. Se der `Allowed`, `GetNotificationsAsync(Toast)` e imprimir **só** `Count` e `AppInfo.AppUserModelId`, nunca o texto. Para desfazer: Configurações › Privacidade › Notificações.
  - Esperado (não verificado): falha sem identidade de pacote. Dar identidade com pacote esparso exige certificado confiável ou admin: no-go.
- **S4.2-w (sem o Gustavo):** wrapper C# para `winsqlite3` (`sqlite3_open_v2` com `SQLITE_OPEN_READONLY`, `busy_timeout` de 50 ms, `prepare_v2`, `step`, `column_int64`/`text`, `finalize`, `close_v2`, `errmsg`), testado só num banco **criado pelo próprio script** no scratchpad, em WAL, com as tabelas de exemplo.
- **S4.2 no banco real (com o Gustavo), só metadados:**
  - (a) `sqlite_master` e `PRAGMA table_info(Notification|NotificationHandler)`: só nomes de tabelas e colunas;
  - (b) mostrar 1 toast de teste próprio pelo AUMID do PowerShell (`{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe`, texto "Teste do notch") e contar `COUNT(*)` desse AUMID com `Type='toast'`. Tem que subir em ≤ 2 s; limpar (o Gustavo no × da Central ou `ToastNotificationManager.History.Clear(aumid)`) e descer em ≤ 2 s;
  - (c) 50 vezes abrir + consultar + fechar: mediana ≤ 15 ms e p95 ≤ 50 ms;
  - (d) `FileSystemWatcher` em `wpndatabase.db-wal`: aviso em ≤ 1 s depois do toast; contar quantos avisos chegam em 5 min de uso normal (só o número);
  - (e) 5 min a 1 consulta/s com 3 toasts de teste: todos aparecem, a Central abre normal e nenhum "database is locked" persiste;
  - (f) **com a aprovação do Gustavo**, para 3–5 apps que ele escolher (Discord, WhatsApp, Opera...): só "AUMID encontrado no Iniciar: sim/não". Nada gravado, nada no log, nenhum texto de notificação;
  - (g) `ArrivalTime` do toast de teste comparado com a hora atual, para saber o formato (FILETIME?) e permitir "não vistos desde o último foco".
- **Go para a F5:** S4.1 `Allowed` **ou** S4.2 (a), (b), (c), (e) e ≥ 2 apps em (f). **No-go:** falha em (a), (b) ou (e); aí ficam os níveis 1 e 2.
- **O que o Gustavo aprova:** ver 3–4 toasts de teste; deixar ler a contagem por app (sem texto); e, se quiser, o diálogo de permissão da S4.1. Nada é instalado, nada pede admin e nada muda no sistema.
- **F5 (só um esboço):** `notifications.ps1`/`.cs`; `FolderWatch` no `-wal` com debounce de 500 ms; contagem por AUMID com `ArrivalTime` > último foco do app; mapa AUMID → chave do dock por `New-DockStartIndex`/`Get-DockPinKey`; mensagem `dockBadges { counts }`; esquema conferido na partida (capacidade `false` se mudou numa build Insider). A interface mostra o número do título quando houver, senão o dos toasts.

**Resultado da F4 (10/12/2026, feito pela orquestradora com o Gustavo na frente, só números e identificadores, nunca texto): GO para a F5, pela leitura direta do banco.**
- **S4.1 API oficial:** `UserNotificationListener.GetAccessStatus()` devolveu `Allowed` no PowerShell 5.1, sem diálogo. `GetNotificationsAsync(Toast)` funciona (~60 ms por chamada, vê o toast em ~116 ms), mas carrega o conteúdo em memória: fica como reserva.
- **S4.2 banco `wpndatabase.db`:** `winsqlite3.dll` (assinada, 3.53.4) abre só leitura em < 1 ms. Esquema: `Notification` (`Order`, `Id`, `HandlerId`, `Type`, `Payload`, `ArrivalTime`, …) e `NotificationHandler` (`RecordId`, `PrimaryId` = AUMID, `HandlerType`). **A F5 nunca seleciona `Payload`.** `Notification` só tem o que está pendente na Central: ao limpar, a contagem do app cai.
- (b) toast de teste sobe no banco em 31 ms e desce em 3 ms ao limpar; (c) leitura abrir+consultar+fechar: mediana 1,3 ms, p95 1,8 ms (50x); (d) `FileSystemWatcher` no `-wal` avisa em 29 ms (3 avisos em 60 s com 3 toasts); (e) 60 s a 1 consulta/s com 3 toasts: 60 leituras, 0 erros de trava, os 3 toasts vistos, limpeza total no fim.
- (g) `ArrivalTime` dos toasts reais é FILETIME; o do toast local de teste veio 49, então a F5 deve usar o `Id` (cresce sempre) como marca de "novo desde o último foco".
- (f) Identificadores que o dock precisa casar: WhatsApp `5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App` (AUMID de app da Store), Opera GX `OperaSoftware.OperaGXWebBrowser.1781542159` e Spotify `Spotify.desktop.client` (apps de desktop, id escolhido pelo app). Discord ainda não tem handler (nunca mandou toast do Windows nesta máquina). Hoje na Central: Claude (Desktop) 4 e Captura de tela 1.
- **Desenho da F5:** `FolderWatch` no `-wal` (nada de polling), debounce de 500 ms, uma leitura de ~1 ms por aviso (`SELECT h.PrimaryId, COUNT(*), MAX(n.Id) … WHERE Type='toast' GROUP BY`), mapa AUMID → chave do dock pelo AUMID da janela ou do atalho do Iniciar, esquema conferido na partida (capacidade `false` e API como reserva se mudar), mensagem `dockBadges { counts }`. Selo do número do título tem prioridade; sem número, o dos toasts.

## 8. Matriz de posse de arquivos
Caminhos relativos a `notch2/`.

| Arquivo | F1 | F2 | F3 |
| :--- | :--- | :--- | :--- |
| `ui/src/components/dock-peek.tsx` | cria | só a região dos blocos e o `data-thumb-slot` | só `PeekTitle` |
| `ui/src/lib/dock.ts` | constantes e funções `peek*` no fim | constantes de bloco no fim (se faltar alguma) | só `dockAppTitle` |
| `ui/src/components/dock-bar.tsx` | `DockSlot` (hover e título), props | — | `DockSlot` (selo) → **F3 depois da F1** |
| `ui/src/components/notch.tsx` | prévia | só `peekSettled` e a prop `thumbs` | — |
| `ui/src/lib/surface.ts`, `testes/surface.test.mjs` | sim | — | — |
| `ui/src/lib/settings.ts`, `settings-mode.tsx`, `settings-index.ts`, `lib/capabilities.ts`, `contracts/messages.ts`, `hooks/use-dock-thumbs.ts` | — | sim | — |
| `ui/src/lib/dock-badge.ts`, `testes/dock-badge.test.mjs`, `scenes/dock-selos.mjs` | — | — | sim |
| `host/dock-thumbs.*`, `host/notch2.ps1`, `host/window.ps1`, `host/capabilities.ps1`, `host/settings-extra.ps1`, `host/testes/*` | — | sim (**única fase com host**) | — |
| `linux/capabilities.js` e o teste | — | sim | — |
| `CONTRATOS.md` | — | sim | — |

F2 ∥ F3: as regiões não se cruzam. Quem chegar depois entra com `git apply -3`, e um eventual conflito fica no fim do `lib/dock.ts` (manter os dois). `LOG.md`, `NOTCH2.md`, `CLAUDE.md` e `docs/**` são do orquestrador. Nenhuma fase mexe em `dock.ps1`, `dock.cs`, `apps.*`, `dock-app-menu.tsx`, `dock-stack.tsx` nem `bounds.ts`.

## 9. D: abas do Opera GX (fora desta leva)
Há dois caminhos:
- **Extensão:** o Opera aceita extensões do Chrome. Uma extensão não empacotada usaria `chrome.tabs`, mais um host de *native messaging* registrado no HKCU (sem admin), rodando `node.exe` ou `powershell.exe`, que são assinados. Ela daria título, favicon, som tocando e "ir para a aba". O custo é M–L: canal novo e aviso de "modo desenvolvedor" no Opera.
- **UI Automation** na faixa de abas: mais barato, mas frágil com a interface própria do GX e lento (100–500 ms por leitura).

O que A/B já deixam pronto: o item da prévia tem `kind` (`'window'`, depois `'tab'`), e a lista vem de `dockPeekItems`. Nenhum contrato de abas agora.

## 10. Testes do executor (todas as fases, no worktree)
- `cd notch2/ui && npm ci && npm run build && npm run lint`; `node --test tools/testes/*.test.mjs`.
- Host (F2): parser de todo `.ps1` mexido; `miniaturas.test.ps1`, `modos.test.ps1`, `capacidades-modulos.test.ps1`, `estilo.test.ps1` e `regiao.test.ps1`; `host-lint.ps1 -Base`; `host-snapshot.ps1 -Base`; C# compilado num 5.1 separado depois dos tipos do host.
- Linux (F2): `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci && npm run check && npm test`.
- Preview: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=<37|38|39> node tools/preview.mjs <scratchpad>/<fase> dock-previa-*` (ou `dock-miniaturas-*`, `dock-selos-*`, `ajustes-modo-*`). Abrir os PNGs e conferir nada cortado e o cartão dentro da região em M e G.
- `git ls-files --eol` nos arquivos mexidos; `config.json` e `hook.log` reais com o mesmo hash antes e depois.

## 11. Roteiro no notch real
**Orquestrador:** aviso antes do teste visual; `config.json.bak`; `npm run build`; reabrir pelo `conhost.exe --headless … -Reabrir`. Nos prints de 24 bits, usar janelas de teste (Bloco de Notas com "teste", Explorador numa pasta vazia), nunca conteúdo do Gustavo.

**Gustavo, em ordem:**
1. **F1:** pare o mouse no VS Code com 2 janelas: o cartão aparece em ~½ s. Passe para o Opera: troca sem fechar. Clique numa janela: ela vem para a frente sem a barra do Windows subir. × numa janela do Bloco de Notas: fecha (ele pergunta se não salvou) e o cartão continua. Saia: o cartão some. Faça o mesmo no Dock · Neko, em tamanho G e com o dock no AOC.
2. **F2:** abra um vídeo no Opera e pare no ícone: miniatura ao vivo. Minimize uma janela: última imagem ou ícone. Ajustes › Modo › desligar "Miniaturas das janelas": só lista. Modo Jogo (`modo-jogo.ativo`): lista sem miniatura. Cartão aberto 30 s: CPU do host e do `dwm.exe` sem salto. Parado: os ~2,4% de sempre.
3. **F3:** mensagem não lida no Discord: número no ícone e na janela do cartão. Leia: some. WhatsApp Web na aba ativa do Opera: número no Opera.
4. **F4 (spike):** 3–4 toasts "Teste do notch" e as aprovações da §7.

Se algo der errado: `config.json.bak` e reabrir.

## 12. Riscos reais e como detectar
- **Airspace do DWM com o WebView2:** coberto pelo S0 (amostra de pixels); no-go leva ao `PrintWindow`.
- **Miniatura fora do lugar durante a animação:** só aparece no `onSettled` e sai antes de qualquer troca; `Test-DockThumbsInRegion` no `bounds`. Para detectar: passar rápido por vários ícones e ver se sobra retângulo solto.
- **Preto (DRM, vídeo protegido, jogo D3D, janela com proteção de captura):** no DWM não dá para detectar (não há pixels), e a barra do Windows faz igual. No `PrintWindow`, o `Test-Blank` troca pelo ícone. Para detectar: Netflix/Prime no navegador.
- **UWP/ApplicationFrameHost:** DWM ok; `PrintWindow` costuma sair preto (cai no `Test-Blank`). Para detectar: Configurações ou Fotos abertos.
- **Janela de administrador:** a miniatura do DWM provavelmente funciona (não verificado), mas o × (`WM_CLOSE` por `PostMessage`) é barrado pelo UIPI sem aviso. É assim hoje no menu também. Para detectar: Gerenciador de Tarefas como admin. Avisar no log seria uma mudança em `dock.ps1`, fora daqui.
- **Outra área de trabalho virtual:** já fora da lista (`DWMWA_CLOAKED`). Para detectar: janela na área 2 não aparece.
- **App travado:** DWM não trava. No `PrintWindow`, thread de fundo, `IsHungAppWindow` e o limite de 600 ms.
- **Memória:** DWM ~0 no host. `PrintWindow`: ~16 MB passageiros por foto e ~40 KB por JPEG. Medir pelo `stats` antes e depois de 20 hovers (≤ +30 MB, e volta depois da limpeza).
- **Prévia que atrapalha ao passar o mouse:** 450 ms de espera e bloqueio depois do clique; ajustar o número no teste real.
- **Selo falso:** regex conservadora com testes; `(1) foto.png` é o caso aceito.
- **Esquema do `wpndatabase` mudar numa build Insider:** a F5 confere o esquema na partida e se desliga.
- **Coluna de Ajustes › Modo cortada com a 6ª linha:** `clipCheck`.
- **Base suja:** diff não commitado em `dock.ps1`/`notch2.ps1` (topo do plano).
- **PowerShell:** locais com nome que não exista no topo; `[math]::Max` com `0.0`; BOM nos `.ps1` novos.

**Não verificado:** a ordem de desenho do DWM sobre o WebView2 (HwndHost); a miniatura de janela minimizada; DWM e `PrintWindow` em janela de admin; o `UserNotificationListener` sem pacote nesta build; o esquema e a leitura do `wpndatabase` em WAL na 26300. Tudo isso está coberto pelo S0 e pela F4.

## 13. Perguntas ao Gustavo (recomendação em negrito)
1. Formato do cartão com miniatura: blocos lado a lado (estilo Windows, até 4; com 5 ou mais vira lista) × uma linha por janela com miniatura pequena → **lado a lado**.
2. Miniaturas ligadas por padrão? → **Sim**, com interruptor em Ajustes › Modo (coluna do Dock); no Modo Jogo sempre sem.
3. Ao vivo (DWM) × foto no hover (`PrintWindow`) → **ao vivo, se o S0 passar**; senão foto.
4. Abrir a prévia: parar o mouse × clicar → **parar 0,45 s**, valendo mesmo com "Abrir painel: clicar" (a prévia não é o painel).
5. O × do cartão fecha direto ou pede confirmação? → **Direto, como no Windows** (o app pergunta se tiver algo sem salvar); o menu do botão direito continua com confirmação.
6. Selo por título em quais apps? → **Todos com "(N)" no começo do título, mais "Caixa de entrada (N)"**, inclusive o navegador (aba ativa).
7. Apps que ficam na bandeja sem janela (Discord, WhatsApp) ficam sem selo até a F5 → **ok, esperar o spike**.
8. Spike F4: libera os toasts de teste e a leitura da contagem por app (sem texto)? O diálogo de permissão do Windows é opcional → **sim para os toasts e a contagem; o diálogo só se quiser**.
9. Linux ganha a prévia (lista, sem miniatura e com o selo por título)? → **Sim**, sai de graça (mesma mensagem `dock`).
