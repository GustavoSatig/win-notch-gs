# Botão do meio e prévia das janelas no Modo Notch

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano de 10/12/2026 para a sessão `note-setup #30`, com `PREVIEW_SLOT` 43. Base: `main` com F1, F2, F3 e F5 do Dock. Fontes: `CLAUDE.md`, `NOTCH2.md` (Status 10/12, Dock), `notch2/CONTRATOS.md` §2.6, §6 e §8.8, `docs/planos/proximas-melhorias.md` §4, `docs/planos/dock-previa-miniaturas-selos.md` e `.claude/agents/executor.md`. Feito pelo planejador (Opus, só leitura); decisões do Gustavo: "pode dale" (10/12), com as respostas recomendadas da §9.

## Resumo (uma tela)
O pedido tem duas partes. O código mostra três coisas que mudam o tamanho dele:

1. **O botão do meio no ícone do dock já abre uma nova janela desde a AE/AF** (commit `1a1fedb`, `LOG.md:152`, "meio abre outra"). O caminho existe hoje: `onAuxClick` → `dockLaunch` → `Start-DockApp`, validado no host. Falta só conferir no notch real. **Não precisa de ação nova no host.**
2. **Botão do meio fechando a janela na prévia:** é só interface. A linha e o bloco chamam o mesmo `onClose` do × (`dockWindow close`, que já existe). Entra uma proteção contra fechar duas vezes ("fechando…" por 2,5 s).
3. **"Prévia no Modo Notch (topo)":** no topo fechado não existe ícone de app nenhum. No Modo Notch, o único lugar com apps é a **aba Apps** do painel (Fixados e Janelas abertas). A menor interpretação útil é a **prévia ao parar o mouse num fixado da aba Apps**: o mesmo `DockPeek` em lista, num cartão ao lado da coluna dos fixados, **dentro do painel**. O painel inteiro já é área clicável, então a dificuldade do `SetWindowRgn`/`tight` não aparece: nada muda em `bounds`, `bounds.ts` nem no host.

| Parte | O que entrega | Host? | Linux | Tamanho |
| :--- | :--- | :--- | :--- | :--- |
| **A** Botão do meio | Meio na linha ou no bloco da prévia fecha a janela; o ícone continua abrindo nova janela (já existe) | não | igual, sem mudar nada | S (~60 linhas + testes) |
| **B** Prévia na aba Apps | Parar 0,45 s num fixado com janelas mostra a lista dele; o meio no fixado abre nova janela | não (só liga o `dockWatch` que já existe também no Modo Notch) | igual, sem mudar nada | S/M (~150 linhas + testes) |

A #30 **não toca `notch2/host` nem `notch2/linux`**. Por isso roda junto com a #29 (pela regra, só uma sessão por vez mexe no host).

## 0. O que existe hoje (conferido no código)
- **Meio no ícone do dock:**
  - `dock-bar.tsx:267-272`: `onMouseDown` com `button === 1` faz `preventDefault` (o meio do dock rola: `overflow-x-auto`, linha 157); `onAuxClick` com `button === 1 && app.launchable` chama `actions.launch(key)`.
  - `notch.tsx:801-805`: o `launch` embrulhado marca `peekBlocked` e chama `leaveForApp`, que fecha o cartão.
  - `use-dock.ts:36` manda `{ type: 'dockLaunch', key }`.
- **Host do `dockLaunch`:** `dock.ps1:478-484` (`Start-DockApp`). Só age se a chave estiver em `$script:dockIndex` e o `startId` em `$script:startAppIds` (lista do Iniciar). Abre com `explorer.exe "shell:AppsFolder\<id>"`. Nunca usa caminho vindo da interface. O menu do botão direito tem "Nova janela", desativada sem `launchable` (`dock-app-menu.tsx:76-85`).
- **Linux:** `linux/dock.js:273-279` (`launchApp` só com `.desktop`), `:293-301` (`windowAction`; close = `_NET_CLOSE_WINDOW`, só janelas da última lista) e `:330-331`.
- **Prévia F1/F2:**
  - `dock-peek.tsx`: `PeekRow` (119-130) e `PeekTile` (134-160). × = `CloseButton` (105-117), com `aria-label="Fechar esta janela"`, que a cena `dock-previa-lista` usa como seletor.
  - `notch.tsx:911` liga o `onClose` cru (`dock.actions.window(id, 'close')`, sem `leaveForApp`): o cartão continua aberto.
  - `notch.tsx:382-383` (`peekGone`): sem janelas, o cartão some.
  - O número de linhas vem de `dockPeekRows(n, { h: window.innerHeight })` (`dock-peek.tsx:33`), que é a conta do dock (`lib/dock.ts:161-169`).
- **Fechar no host:** `dock.ps1:499-508`: `Invoke-DockWindow` só aceita ids de `$script:dockWindowIds`, faz `WM_CLOSE` por `PostMessage` e reinicia o debounce de 250 ms. `apps.cs:51`: janela com dono (diálogo "Salvar?") fica fora da lista; se o app perguntar, a janela principal continua na lista.
- **Arrasto no Modo Notch:** só com o botão esquerdo (`notch.tsx:1215`, `event.button !== 0`). O botão do meio não arrasta.
- **Modo Notch não tem prévia nem ícone de app no topo:**
  - `surface.ts:68`: `if (dock) return i.appPeek ? 'appPeek' : null`. No Modo Notch a prévia nunca existe.
  - No Modo Notch o cartão **é a própria caixa**: `mode` = cartão e a faixa sai (`notch.tsx:398`, `1245-1263`). Uma prévia saindo de um ícone na faixa faria o ícone sumir debaixo do mouse.
  - `closed-pill.tsx:89-140`: só chips (agentes, FPS, fila, sistema, uso, limite, mídia), nenhum app.
  - Área clicável do Modo Notch: um retângulo só (`bounds.ts:29`, `islandBounds`). `rects` só existem no Modo Dock (`CONTRATOS.md:378`).
- **Aba Apps:**
  - `apps-tab.tsx:182-213`: Fixados em grade de 4 colunas com rolagem (`notch-scroll overflow-y-auto`, linha 188). Clicar abre o app **sempre** (`launch(p)` → `appLaunch`, linha 194), que já é uma "nova janela" nos apps que aceitam.
  - `:233-252`: Janelas abertas, uma linha por janela (sem agrupar), só com foco (`windowFocus`).
  - Os fixados da aba Apps e do dock são o **mesmo `apps.json`**: `dock.ps1:258-269` usa `Get-PinnedApps`, e `DockApp.pinId` = `PinnedApp.id`. No Linux também (`CONTRATOS.md` §8.8, linha "Fixados").
- **Painel:** 760 × 310 px de CSS nos dois modos (`notch.tsx:121`). A região é a caixa inteira (`notch.tsx:483-492`, `1241`) ou o cartão `panel` no dock. A raiz da aba Apps fica com ~246 px de altura (310 − cabeçalho 48 − `pb-4`).
- **`dockWatch`:**
  - `notch.tsx:365`: `useDock(docked && dockVisible)`. No Modo Notch o host não observa as janelas e `dock.apps` fica parado.
  - `Set-DockWatch` (`dock.ps1:405-422`) funciona em qualquer modo. O status só sai no Modo Dock (`:451`); a atenção, só no Modo Dock (`:373`).
  - O Linux manda `dock` com `dockOn` em qualquer modo (`linux/dock.js:143-159`).
- **Tema:** o notch só tem visual escuro, com as variáveis do Estilo (`--bg-mid` etc., `style.ts:270`). Precedente de camada opaca dentro do painel: `chat-history.tsx:31` (`bg-[color:var(--bg-mid,#0d0d12)]`).

## 1. Objetivo e fora de escopo
**Objetivo:**
- (A) Botão do meio na linha ou no bloco da prévia do dock fecha aquela janela direto, sem a rolagem automática do navegador. O ícone continua abrindo nova janela.
- (B) No painel, aba Apps, parar o mouse num fixado com janelas mostra a prévia em lista (a mesma do dock): clicar traz a janela, × ou meio fecha. O meio no fixado abre nova janela.

**Fora:**
- Mini-dock com ícones no topo fechado (seria fase à parte: ícones na faixa, região com dois retângulos no Modo Notch e cartão que não substitui a caixa).
- Miniaturas na aba Apps (só lista).
- Meio fechando janela na lista "Janelas abertas" (precisaria de `windowClose` no host).
- Meio nas linhas do menu do botão direito (que tem confirmação).
- Abrir pelo `.exe` app sem entrada no Iniciar.
- Qualquer arquivo em `notch2/host`, `notch2/linux`, `messages.ts`, `capabilities.ts`, `settings*`, `surface.ts`, `bounds.ts`, `dock-stack.tsx`, `dock-bar.tsx` e `preview.mjs`.
- Zerar o `dockSig` quando a interface recarrega (problema antigo, ver riscos).

## 2. Comportamento

### 2.1 Parte A, prévia do dock
| Situação | O que acontece |
| :--- | :--- |
| Meio no ícone de app com `launchable` | `dockLaunch` (como hoje): o Windows abre o app de novo. App de instância única (Discord, Spotify, Steam, WhatsApp, Claude, Configurações) só traz a janela dele, igual à barra do Windows. O host não sabe e não responde |
| Meio no ícone sem `launchable` | Nada (como hoje). O menu do app mostra "Nova janela" desativada com o motivo |
| Meio numa linha (lista) ou num bloco (cabeçalho ou espaço da miniatura) | `dockWindow { id, action: 'close' }`. O cartão **continua**. A linha fica "fechando…" (esmaecida, × escondido) até o `dock` tirar a janela, ou por no máximo **2,5 s** (`PEEK_CLOSE_GUARD_MS`). Depois disso volta ao normal: o app perguntou "Salvar?" ou a janela é de administrador (UIPI) |
| Meio ou × de novo na mesma linha "fechando…" | Ignorado (não manda um segundo `WM_CLOSE`) |
| Última janela do app fechou | O cartão some (`peekGone`, já existe) |
| Miniatura ao vivo por cima do bloco | O DWM não pega o mouse, então o meio chega no botão do bloco. Sem janela, o `slotIds` muda e as miniaturas saem antes (F2) |
| Clique normal, Esc, roda, botão direito | Como hoje |

### 2.2 Parte B, aba Apps (Modo Notch e também o painel do Modo Dock, mesmo código)
| Situação | O que acontece |
| :--- | :--- |
| Mouse parado 450 ms (`PEEK_OPEN_MS`) num fixado com janelas | Cartão de 320 px (`DOCK_MENU_W`) logo à direita da coluna Fixados (por cima de "Janelas abertas"), com o topo na altura do ícone e preso dentro da aba |
| Outro fixado com janelas, com o cartão aberto | Troca em 80 ms (`PEEK_SWITCH_MS`) |
| Fixado sem janela ou "não está mais instalado" | Sem cartão |
| Saiu do ícone | Fecha em 300 ms (`PEEK_LEAVE_MS`), a não ser que entre no cartão (o vão é de 12 px) |
| Clique numa linha | `dockWindow focus` e fecha o painel (`onDone`) |
| × ou meio na linha | Fecha a janela, com a mesma regra "fechando…" da 2.1; cartão e painel continuam |
| Clique no fixado | Abre o app (como hoje, `appLaunch`) |
| Meio no fixado | O mesmo que o clique, com `preventDefault` no `mousedown` (a grade rola, então sem isso liga a rolagem automática) |
| Rolar a grade, digitar na busca, trocar de aba ou fechar o painel | O cartão some |
| Esc | Fecha o painel (como hoje) |
| Dica nativa `title` do fixado | Só em fixado **sem** janela (como o dock), para não ficar por cima do cartão |
| Sem capacidade `dock` ou módulo Apps desligado | Sem cartão, e o `dockWatch` não liga no Modo Notch |
| Muitas janelas | Até 6 linhas + "e mais N janelas" (cabe em ~246 px: 238). Altura menor (dica de teclado na tela) tira linhas, com piso de 3 |
| Dados ainda não chegaram (o primeiro `dock` depois de abrir a aba leva ≥ 250 ms) | O cartão aparece sozinho quando os dados chegam, se o mouse ainda estiver no ícone (o estado guarda o fixado sob o mouse, e as janelas são lidas na renderização) |
| Traço "aberto" embaixo do fixado que tem janela (como o dock) | Sim (resposta 2 da §9): uma linha no `apps-tab.tsx` com `dockIndicator`, para o Gustavo saber quais fixados têm prévia |

## 3. Arquivos e passos (na ordem)
Caminhos relativos a `notch2/`. Siga o fim de linha de cada arquivo e use o Edit tool (o working tree do Avell é CRLF).

1. **`ui/src/lib/dock.ts`** (exclusivo; só o bloco da prévia e o fim do arquivo):
   - `export const PEEK_CLOSE_GUARD_MS = 2500`.
   - `peekListFit`, e `dockPeekRows`/`dockPeekSize` passam a usá-la **sem mudar nenhum resultado** (os testes atuais guardam isso):
     ```ts
     /** Lista da prévia dentro de uma altura máxima: até 6 linhas, menos se não couber (piso de 3); h = altura do cartão */
     export function peekListFit(count: number, maxH: number): { rows: number; h: number }
     ```
   - Função pura (medidas em px relativos à raiz da aba Apps; 12 = vão entre as colunas). `left = clamp(colRight + 12, 0, rootW − DOCK_MENU_W)`; `top = clamp(tileTop − 8, 0, rootH − h)`, nunca negativo:
     ```ts
     /** Prévia na aba Apps: ao lado da coluna dos fixados, na altura do ícone, sem passar da aba */
     export function appsPeekPlace(p: { tileTop: number; colRight: number; rootW: number; rootH: number; h: number }): { left: number; top: number }
     ```
2. **`ui/src/components/dock-peek.tsx`** (exclusivo):
   - Prop opcional `rows?: number` (padrão: a conta de hoje com `window.innerHeight`).
   - Estado `closing: ReadonlySet<string>` com um temporizador por id (`PEEK_CLOSE_GUARD_MS`), limpo ao desmontar. A função interna `close(id)` ignora id em `closing` e chama `onClose`. O × e o meio passam por ela.
   - Ajudante dos eventos do botão do meio (comentário em português: "botão do meio fecha a janela; cancela o mousedown do meio para o navegador não ligar a rolagem automática"):
     - `onMouseDown`: `if (e.button === 1) e.preventDefault()`;
     - `onAuxClick`: `if (e.button !== 1) return; e.preventDefault(); e.stopPropagation(); close(id)`.
     - Aplicado na `div` da `PeekRow` e na `div` raiz do `PeekTile`. O `auxclick` sobe do botão de foco e do ×.
   - Linha ou bloco em `closing`: `data-closing`, título `opacity-50`, rótulo "fechando…" no lugar de "minimizada" e × escondido.
   - `CloseButton`: `title="Fechar esta janela (ou botão do meio)"`. O **`aria-label` não muda** (a cena da F1 usa ele).
3. **`ui/src/components/apps-tab.tsx`** (exclusivo):
   - Props novas: `dockApps: DockApp[]` e `onDockWindow: (id: string, action: DockWindowAction) => void`.
   - `useMemo` com o mapa `pinId → DockApp` (só `pinned`).
   - Raiz com `relative` e `ref`; `ref` também na `section` Fixados.
   - Estado `hover: { id; left; top } | null`, medido no `onPointerEnter` do fixado (`getBoundingClientRect` da raiz, da coluna e do ícone, mais `appsPeekPlace`), e `peekOpen`, por temporizadores com os tempos do §2.2. Ler ref só em evento ou efeito, **nunca na renderização** (regra do lint de hooks).
   - Renderização: cartão só com `!searching && peekOpen && hover && app.windows.length`. Contêiner `absolute z-20 overflow-hidden rounded-[18px] bg-[color:var(--bg-mid,#0d0d12)] ring-1 ring-white/10 shadow-[0_10px_30px_rgb(0_0_0/0.5)]` com `data-apps-peek` (sem classe `notch-*`, que o `clipCheck` pula), `left/top/width: DOCK_MENU_W/height: h` vindos de `peekListFit(n, rootH)`.
   - Dentro do contêiner, `<DockPeek app icons={icons} thumbs={false} settled={false} thumbsShown={EMPTY} onThumbs={noop} rows={fit.rows} onFocus={(id) => { onDockWindow(id, 'focus'); onDone() }} onClose={(id) => onDockWindow(id, 'close')} onPointerEnter/Leave />`. `EMPTY` e `noop` ficam fora do componente, estáveis.
   - Fixado: `title` só sem janela; `onMouseDown` do meio com `preventDefault`; `onAuxClick` do meio chama `launch(p)` se `!p.missing`. `onScroll` da grade fecha o cartão.
   - Traço "aberto" nos fixados com janela (`dockIndicator`).
4. **`ui/src/components/notch.tsx`** (dividido com a #29; dois trechos e nada mais):
   - Linhas 364-365: o comentário ganha "…ou, no Modo Notch, com a aba Apps aberta (prévia dos fixados)", e a chamada vira
     `useDock(docked ? resolveSurface(surfaceInput).dockVisible : canDock && active.apps && open && tab === 'apps' && !settingsOpen && !noticesOpen)`.
     O `useDock` continua sendo o **único dono do `dockWatch`**. A `AppsTab` não pode mandar `dockWatch` (ao desmontar ela desligaria a observação do dock no Modo Dock).
   - Linha 1073: `<AppsTab … dockApps={dock.apps} onDockWindow={dock.actions.window} />`. Usar as ações cruas: o foco fecha o painel pelo `onDone`, e o fechamento deixa o painel aberto.
5. **`ui/tools/testes/dock-peek.test.mjs`** (exclusivo; acrescentar no fim):
   - `peekListFit` (246 → 6 linhas com n ≥ 6, e `h` = 238 com "e mais"; piso de 3; `h ≤ maxH` acima do piso);
   - `dockPeekRows` igual a `peekListFit(n, view.h − 84).rows` em P, M e G;
   - `appsPeekPlace` (preso em cima, embaixo e na lateral, nunca negativo);
   - `PEEK_CLOSE_GUARD_MS === 2500`.
6. **`ui/tools/scenes/botao-do-meio.mjs`** (novo, exclusivo; ajudante local `middle(x, y)` com `call('Input.dispatchMouseEvent', { …, button: 'middle', buttons: 4 })`, porque o `mouse` do `preview.mjs` passa `buttons: 2` fora do esquerdo e o `preview.mjs` não deve ser mexido). Ouvinte `window.__mid` com `addEventListener('mousedown', e => e.button === 1 && __mid.push(e.defaultPrevented))` para provar que não há rolagem automática.
   - `dock-meio`:
     1. Meio no ícone do VS Code → `dockLaunch` e `__mid` verdadeiro.
     2. Meio no "Navegador" (`launchable: false`) → nada.
     3. Prévia aberta, meio na linha `LOG.md` → `dockWindow close v2`, cartão continua, `[data-closing]` presente.
     4. Segundo meio na mesma linha → nenhum `dockWindow` novo.
     5. `dock` sem `v2` → linha some.
     6. `dock` sem janelas → cartão some.
     7. Clique esquerdo na linha → `focus` e cartão fecha (regressão).
     8. Blocos (`capabilities { dockThumbs: true }`): meio no `[data-thumb-slot]` → `close`.
     - PNG `dock-meio-fechando` (M) e `dock-meio-blocos`.
   - `apps-previa` (Modo Notch, `load()` + `hoverOpen()` + `clickText('Apps')`):
     - `appList` com fixados de ids `v`, `c`, `k`, `e`, `s` (casam com o `pinId` do `baseApps()`) e um `missing`; `windows`; ícones; `dock` com `baseApps()` (VS Code com 3 janelas, e com 9 numa segunda etapa).
     - Conferir: antes da aba Apps, nenhum `dockWatch on:true`; com a aba aberta, `dockWatch on:true`; ao fechar o painel (mouse para fora), `on:false`.
     - Parar no VS Code → `[data-apps-peek]` dentro do `.notch` e da raiz da aba. Calculator (sem janela) → nada. Linha → `dockWindow focus` e painel fecha. Meio na linha → `close` e o cartão fica. Meio no fixado → `appLaunch` e `__mid` verdadeiro. Digitar na busca → cartão some.
     - 9 janelas → no máximo 6 linhas e "e mais 3 janelas". `clipCheck`.
     - `capabilities { dock: false }` → sem cartão e sem `dockWatch`.
     - PNGs: `apps-previa`, `apps-previa-muitas`.
   - `apps-previa-dock`: `dockLoad`, depois o botão `Apps: buscar e fixados`, depois parar num fixado. O cartão fica dentro de `[data-part="card"]` (o retângulo do painel em `bounds.rects`). PNG pelo `shotBottom`.
7. **`CONTRATOS.md`**, linha 107 (§2.6), sem mensagem nova. O texto "dock quando o notch vira barra" vira: "dock quando o notch vira barra; no Modo Notch o `dockWatch` também liga com a aba Apps aberta (prévia das janelas dos fixados). O botão do meio é só da interface: no ícone manda `dockLaunch`, na linha ou no bloco da prévia manda `dockWindow` `close`".

## 4. Contratos
| Mensagem / arquivo | Mudança |
| :--- | :--- |
| `dockWatch` (U->H) | Mesmo formato. **Quando** muda: no Modo Notch também liga com o painel aberto na aba Apps (com capacidade `dock` e módulo Apps ligados). Windows e Linux já atendem em qualquer modo; o status do dock continua só no Modo Dock |
| `dockLaunch`, `dockWindow` | Sem mudança (validados no host contra a última lista e a lista do Iniciar) |
| `appLaunch` | Sem mudança (meio no fixado = clique) |
| Capacidades, config, arquivos | Nenhuma |

## 5. Posse de arquivos e colisões com a #29 (impressora OctoPrint)
| Arquivo | #30 | #29 (provável) | Colisão |
| :--- | :--- | :--- | :--- |
| `ui/src/components/notch.tsx` | linhas 364-365 e 1073 | imports, hook novo, `surfaceInput` (~340-363), `cardContent` (~899-1006), `NoteTab` (~1077), talvez `Mode`/`SIZES` | **média**: o trecho 1 fica a 1-2 linhas do fim do `surfaceInput`, e o 2 a 4 linhas do `NoteTab`. Quem entrar depois usa `git apply -3`; se der conflito, são 2 trechos de 1-3 linhas, refeitos à mão |
| `CONTRATOS.md` | linha 107 | linhas novas em §2.x, §6 e §7 | baixa |
| `dock-peek.tsx`, `apps-tab.tsx`, `lib/dock.ts`, `testes/dock-peek.test.mjs`, `scenes/botao-do-meio.mjs` | sim | — | nenhuma (exclusivos da #30) |
| `notch2.ps1`, `host/*`, `messages.ts`, `capabilities*`, `settings*`, `preview.mjs`, `linux/*` | não toca | toca | nenhuma |

A ordem de junção é livre. `LOG.md`, `NOTCH2.md`, `CLAUDE.md` e `docs/**` são do orquestrador.

## 6. Testes do executor (no worktree)
- `cd notch2/ui && npm ci && npm run build && npm run lint`.
- `node --test tools/testes/*.test.mjs`: os 155 de hoje mais os novos, todos passando.
- Preview: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=43 node tools/preview.mjs <scratchpad>/n30 dock-meio apps-previa apps-previa-dock dock-previa-lista dock-previa-blocos dock-previa-zoom-g apps`. Os quatro últimos são regressão. Abrir os PNGs e conferir: nada cortado, o cartão da aba Apps dentro do painel e sem cobrir os fixados, "fechando…" legível.
- `git diff --stat`: nada em `notch2/host`, `notch2/linux`, `messages.ts`, `capabilities.ts`, `settings*` nem `preview.mjs`.
- `git ls-files --eol` nos arquivos mexidos (sem converter arquivo inteiro).
- Não abrir o notch real nem janelas na tela do Gustavo.

## 7. Roteiro no notch real (orquestrador)
**Preparação:**
- Avisar o Gustavo antes: "vou abrir 3 Blocos de Notas, uma Calculadora e um Explorador numa pasta vazia, e o notch vai mudar para o Modo Notch por uns 5 min".
- Backup de `config.json` e de `%LOCALAPPDATA%\gustavo-notch\apps.json` (`.bak`); `npm run build`; reabrir com `conhost.exe --headless … -Reabrir`.
- **Só fechar janelas de teste abertas de propósito.** Um dos Blocos de Notas com o texto "teste" sem salvar.

**Passos:**
1. **Dock, ícone:** meio no Bloco de Notas (nova janela; anotar se abre janela ou aba), na Calculadora (nova instância), num app de instância única já aberto (só traz a janela). Em nenhum caso aparece o cursor de rolagem automática. Testar com o mouse da Razer (o Synapse pode ter trocado o botão do meio) e com o toque de 3 dedos do touchpad, se estiver configurado como meio.
2. **Prévia do dock:** meio na linha de um Bloco de Notas vazio fecha na hora e o cartão continua; meio no Bloco de Notas com "teste" mostra "Salvar?", a linha fica "fechando…" ~2,5 s e volta (responder "Não salvar"); com miniaturas, meio na miniatura fecha sem retângulo do DWM sobrando; fechar a última janela: o cartão some.
3. **Modo Notch** (menu rápido › "Virar notch"; fixar o Bloco de Notas temporariamente pela busca da aba Apps): painel › Apps, parar no Bloco de Notas mostra o cartão à direita; clique numa linha traz a janela e fecha o painel; meio numa linha fecha e o painel fica; meio no fixado abre nova janela; Esc fecha tudo; painel aberto na aba Apps por 30 s: CPU do host pelo `stats` (esperado: perto do parado); fechar o painel desliga a observação (nenhum aviso novo de janela no log).
4. **Arrumação:** fechar as janelas de teste, desafixar, voltar ao Modo Dock, restaurar os `.bak` se algo mudou, reabrir.

**Linux:** sem mudança no host. Fica "não verificado num Linux real" (o amigo pode testar a aba Apps no i3).

## 8. Riscos e como detectar
- **O botão do meio não chega ao WebView2** (janela NOACTIVATE), **ou o Razer Synapse/touchpad remapeou o botão:** a parte A inteira depende disso, e o meio no ícone nunca foi confirmado pelo Gustavo. Passo 1 do roteiro real.
- **`auxclick` do botão direito:** os handlers filtram `button === 1`. A cena confere que o botão direito continua abrindo o menu.
- **Segundo `WM_CLOSE` com o "Salvar?" aberto poderia abrir outro diálogo:** a proteção de 2,5 s cobre.
- **Janela de administrador:** `WM_CLOSE` barrado pelo UIPI sem aviso (já é assim no ×). A linha volta ao normal depois de 2,5 s.
- **Custo de ligar o `dockWatch` no Modo Notch com a aba Apps aberta:** liga os avisos do shell, a leitura da lista, a leitura das notificações e, na primeira vez desde que o host abriu, a leitura dos alvos do Iniciar em segundo plano (o primeiro cartão pode demorar alguns segundos). Medir pelo `stats` no passo 3.
- **Interface recarregada com o host vivo** (`ProcessFailed`): `$script:dockSig` não é zerado no `ready` (`dock.ps1:38`, `:305`), então `dock` só chega no próximo evento de janela. Antigo e vale também para o dock. Fica para uma fase com host (1 linha em `Set-DockWatch`).
- **Colisão com a #29 em `notch.tsx`:** §5.
- **Cartão por cima de "Janelas abertas"** esconde a lista enquanto está aberto. É de propósito (sai em 300 ms); ajustar no teste se incomodar.

## 9. Perguntas já respondidas pela recomendação
1. "Prévia no Modo Notch" = cartão ao parar o mouse num **fixado da aba Apps**, já que no topo fechado não há ícone de app? → **Sim.** O mini-dock com ícones na faixa do topo fica como fase à parte (no Modo Notch o cartão substitui a caixa e a região tem um retângulo só).
2. Traço de "aberto" embaixo dos fixados com janela na aba Apps, igual ao dock? → **Sim** (entra no passo 3).
3. Botão do meio na lista "Janelas abertas" da aba Apps fechando a janela → **Não nesta fase** (precisa de `windowClose` no host, e a #29 está no host).
4. App sem entrada no Menu Iniciar (`launchable` falso): botão do meio continua sem fazer nada → **Sim, manter** (abrir pelo `.exe` arrisca relançar processo auxiliar ou jogo e quebra a regra "só apps do Iniciar").
5. Fechar pelo botão do meio sem confirmação → **Direto**, como o × da prévia e a barra do Windows (o app pergunta se tiver algo sem salvar).
