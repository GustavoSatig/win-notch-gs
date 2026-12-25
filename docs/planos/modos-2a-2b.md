# Modos: ondas 2A (superfície) e 2B (Ajustes)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano revisado em 07/12/2026 pelo planejador, com os critérios do Gustavo: fácil de usar, completo sem precisar do Windows, sem flashes nem painéis que reabrem sozinhos. Base: `main` em `bdc1c72` (Onda 1 dos Modos, Linux L1 e a correção do dock da `note-setup #6` commitadas). Especificação: `docs/refatoracao-modos-notch-dock.md` (seções 3 a 9; decisões na 10). Antes de codar, leia o `CLAUDE.md`, o `NOTCH2.md` e o `notch2/CONTRATOS.md`.

## 0. O que já existe (Onda 1 e #6) e o que muda em relação ao doc

**Nomes reais da Onda 1 (usar estes):**
- Interface (`lib/settings.ts`): `Layout = 'notch' | 'dock'`, `NotchVariant = 'neko' | 'strip'`, `DockVariant = 'neko' | 'full'`, `LayoutVariants`, `PerLayout<T>`; `NotchSettings.layout`, `.variant`, `.hideTaskbar: PerLayout<boolean>` (cada modo lembra); `DockSettings { openApps, reserve, status, date }`; `Placement.layout` (verdade do host); `nekoRest(s, layout)`, `fullVariant(layout)`.
- Interface (`notch.tsx`): `docked = placement.layout === 'dock'`, `canLayout`, `idleMode` via `nekoRest`, menu `onLayout`/`docked` (`quick-menu.tsx`).
- Host (config em pt): `modo`, `variante.{notch: neko|faixa, dock: neko|completo}`, `esconderBarra` (raiz da seção) vale no Notch, `dock.esconderBarra` vale no Dock. Regra única da barra: `Test-HideTaskbarFor` (`settings-extra.ps1`), com `ConvertTo-Layout`, `ConvertTo-Variants`, `ConvertFrom-UiLayout`, `ConvertFrom-UiVariants`, `ConvertTo-UiVariants`, `ConvertTo-UiHideTaskbar`, `ConvertFrom-UiHideTaskbar`, `Resolve-LegacyLayout`, `Remove-BarPlaces`, `$BAR_PLACE`, `$HIDE_TASKBAR_DEFAULTS`.
- Host (`placement.ps1`): `Test-DockMode`, `Update-DockMetrics`, `$DOCK_EDGE_GAP = 6`, `$DOCK_PILL_H = 40`; `Send-Placement` manda `layout`.
- Host (`settings.ps1`): `Use-NotchSettings` → `Sync-TaskbarHidden` e depois `Sync-DockReserve`.
- Host (`dock.ps1`): `Get-DockReservePx` = `variante.dock -eq 'completo'` + `dock.esconderBarra` + `dock.reservar`.

**Diferenças em relação ao doc (7.2):**
- `Set-HitRegion`, `$script:hitRect`/`$script:hitCss` e `$pointerTimer` ficam em **`notch2/host/window.ps1`** (desde a AJ). No `notch2.ps1` fica só a rota `'bounds'` (~linha 186).
- O host Linux (`notch2/linux/geometry.js`, `window.js`) **já aceita** `bounds.rects` e, sem compositor, recorta em degraus a partir do retângulo único com as constantes do `notch.tsx` (`GLOW_MARGIN` 30, `SHOULDER` 10). Portanto: **`rects` só no Modo Dock**; no Modo Notch, `bounds` exatamente como hoje, e as constantes não mudam de valor.
- A #6 trocou o foco do dock por `[Notch2.Dock.WindowOps]::Activate` (sem piscar) e protegeu o clique em vão do `DockBar` (`downOnItem`). **A 2A não mexe nisso.**
- A fase "Foco sem piscar" (pergunta 1, sessão própria) troca o `Notch2.Native.FocusWindow` pelo mesmo jeito do `WindowOps.Activate` e roda **antes** da 2A.

## 1. Objetivo e fora de escopo
**2A:** no Modo Dock, duas camadas (base = Neko sentado ou dock; cartão = aviso, menu ou painel 8 px acima do dock), com o dock usável embaixo; região clicável = união de retângulos; Modo Notch sem mudança visível.

**2B:** Ajustes reorganizados (Geral · Modo · Faixa · Teclado · Claude · Neko · Uso da IA · Módulos · Sobre), página Modo com 4 quadros e as opções do modo, busca e textos.

**Fora (as duas):** destinos novos dos chips, hora e `^` (Onda 3); renomear "Segundo plano" para "Bandeja" na aba Apps e no menu do `^` (Onda 3); estilo do brilho/borda (Estilo); Neko novo; ler notificações do Windows (pergunta 4); foco sem piscar fora do dock (fase própria); `notch2/linux/**`.

## 2. Lacunas do plano anterior (critérios de 07/12)
1. **Foco fora do dock ainda pisca e mostra a barra do Windows** (`apps.ps1` `windowFocus`, `tray.ps1` `Invoke-TrayOpen`, `claude.ps1` `Set-ProjectFocus`, `claude-desktop.ps1`, `media.ps1`, `queue.ps1` usam `[Notch2.Native]::FocusWindow`). → fase própria antes da 2A (pergunta 1).
2. **Cartão fica por cima do app que o usuário acabou de abrir** (painel aberto em cima do dock, clicar no VS Code: o painel continua por cima). Também cobre o "painel que reabre" (com "Painel: passar", parar de novo no Neko reabre). → **2A:** toda ação do dock que leva a outro app (clique, meio, ações do menu do app, item da Bandeja, canto da área de trabalho) fecha o cartão e bloqueia a abertura por passar o mouse até o mouse sair da região.
3. **Hover entre cartão e dock:** dois blocos de DOM separados disparam `pointerleave` no vão de 8 px (painel fecha e reabre); e com o retângulo único, a área transparente ao lado do menu conta como "dentro" e o painel nunca fecha. → **2A:** um contêiner só com os eventos de entrada/saída e conferência do cursor por retângulo no host.
4. **Clique acidental no cartão que aparece sozinho** (permissão aparece onde fica o terminal do VS Code; o clique cai em "Permitir"). → **2A:** botões de cartão que aparece sozinho só aceitam clique 350 ms depois de aparecer, nos dois modos (invisível).
5. **Trocar o modo com o painel aberto** só fecha pela conferência do mouse do host (0,3–0,5 s). → **2A:** `placement.layout` mudou → `closePanel()`.
6. **Capacidades na página Modo (2B):** sem `dock`, os quadros Dock ficam desativados com motivo; sem `taskbar`, some "Esconder a barra"; sem `appBar`, some "Reservar espaço".
7. **Caminho claro com a barra escondida no Modo Notch:** uma linha no texto da opção (2B).
8. **App pedindo atenção (piscando):** suspeita forte, não testada com outro app: o piscar de qualquer app faz a barra do Windows subir; no Dock · Neko nada avisa. → pergunta 2 (2A, condicional ao teste real).
9. **Clicar no ⊞ não foca a busca** (só a tecla Win foca). → pergunta 3 (2A).
10. **Notificações do Windows** só por Apps › Windows › Notificações. → pergunta 4 (fica para depois).
11. **Cenas do preview que quebram com a 2B** (clicam em "Barra", "Fechado", "Dinâmico"): `base.mjs` (`ajustesAA`, `ajustesDinamico`), `ai.mjs` (`sem-taskbar`), `linux.mjs` (`linuxAjustes`), `modos.mjs` (`modos-ajustes-dock`), `dock.mjs` (`ajustesBarra`). Seção 3 diz quem corrige.

## 3. Ordem, base e conflitos de arquivo
1. **2B** agora (só interface), em paralelo com a Linux L2 e com a fase "Foco sem piscar".
2. **Foco sem piscar** (host) agora, em paralelo com a 2B.
3. **2A** depois do "Foco sem piscar" (host é uma sessão por vez). Base: main com o foco juntado.

| Arquivo | 2A | 2B | Foco sem piscar | L2 |
| :--- | :---: | :---: | :---: | :---: |
| `ui/src/components/notch.tsx` | ✔ | | | |
| `ui/src/components/dock-bar.tsx` | ✔ (callback do canto; ⊞) | | | |
| `ui/src/components/dock-stack.tsx` (novo), `dock-notice.tsx`, `mascot.tsx` | ✔ | | | |
| `ui/src/lib/surface.ts` (novo), `lib/bounds.ts` (novo), `lib/dock.ts` | ✔ | | | |
| `ui/src/contracts/messages.ts` | ✔ (`bounds.rects`, `dockAttention`) | | | |
| `ui/src/styles/dock.css` (e `index.css` só se precisar) | ✔ | | | |
| `host/region.cs` e `host/region.ps1` (novos), `host/window.ps1`, `host/notch2.ps1` (2 linhas), `host/testes/regiao.test.ps1` (novo) | ✔ | | | |
| `host/dock.ps1`, `host/dock.cs` | só pela pergunta 2 | | | |
| `host/native.cs`, `apps.ps1`, `tray.ps1`, `claude.ps1`, `claude-desktop.ps1`, `media.ps1`, `queue.ps1` | | | ✔ | |
| `ui/tools/scenes/superficie.mjs` (novo), `scenes/dock.mjs`, `ui/tools/testes/*.test.mjs` (novos) | ✔ | | | |
| `settings-view.tsx`, `settings-mode.tsx` (novo), `settings-bar.tsx` (apagar), `settings-general.tsx`, `settings-closed.tsx`, `settings-keys.tsx`, `settings-parts.tsx` | | ✔ | | |
| `ui/src/lib/settings-pages.ts`, `lib/settings-index.ts` | | ✔ | | |
| `ui/tools/scenes/ajustes-modo.mjs` (novo); só as linhas de Ajustes em `base.mjs`, `ai.mjs`, `linux.mjs`, `modos.mjs` | | ✔ | | |
| `notch2/CONTRATOS.md` | §2.1 (`bounds`) | §2.2 e §6 | | só §8 |
| `notch2/linux/**` | | | | ✔ |

Ninguém mexe em `ui/tools/preview.mjs` (ajudante novo fica no próprio arquivo de cenas). A L2 não mexe em `notch2/ui/**`. A frase "a interface de hoje ainda não manda `rects`" (CONTRATOS §8.1) e o 7.2 do doc de Modos são corrigidos pelo orquestrador ao juntar a 2A.

## 4. Contratos
**Muda (2A): `bounds` (U->H)**
```ts
| { type: 'bounds'; x: number; y: number; w: number; h: number; rects?: { x: number; y: number; w: number; h: number }[] }
```
`x,y,w,h` = retângulo que contém tudo (compatível); `rects` = união, px de CSS. A interface **só manda `rects` no Modo Dock**, sempre 1 ou 2 itens (base, e cartão se houver). O host aceita no máximo 4; lista inválida, vazia ou com mais de 4 → usa `x,y,w,h`. O host Windows confere o cursor em cada retângulo (o Linux já faz).

**Novo (2A, só se a pergunta 2 se confirmar no teste real): `dockAttention` (H->U)** `{ type: 'dockAttention'; key: string; on: boolean }` (seção 10).

**Não muda:** `placement`, `notchConfig`/`notchConfigSave` (formato da Onda 1), `shellOpen`/`shellAck`, `dockClick`/`dockLaunch`/`dockWindow`/`dockPin`, `config.json`.

## 5. Onda 2A: superfície
### 5.1 Passos (na ordem)
1. **`lib/surface.ts`** (puro; só `import type`, para rodar no `node --test`):
   ```ts
   export type RestKind = 'neko' | 'strip' | 'dock'
   export type CardKind = 'permission' | 'question' | 'done' | 'meeting' | 'sent' | 'focus' | 'battery' | 'usage' | 'summary' | 'menu' | 'appMenu' | 'trayMenu' | 'panel'
   export type DockNoticeKind = 'done' | 'sent' | 'battery' | 'usage' | 'summary'
   export interface SurfaceInput {
     layout: Layout; variant: LayoutVariants; floating: boolean; dragging: boolean
     game: boolean; focusRunning: boolean; claudeActive: boolean; dockPeek: boolean
     open: boolean; menu: boolean; appMenu: boolean; trayMenu: boolean
     request: 'none' | 'permission' | 'question'; done: 'none' | 'plain' | 'next'
     meeting: boolean; sent: boolean; focusDone: boolean; battery: boolean; usage: boolean; summary: boolean
   }
   export function resolveSurface(i: SurfaceInput): { rest: RestKind; card: CardKind | null; dockNotice: DockNoticeKind | null; dockVisible: boolean }
   ```
   - `card` segue **a mesma ordem do `const mode` de hoje** (`notch.tsx` ~linha 333): `menu`/`appMenu`/`trayMenu` (só sem `request`) → `panel` → (`!game`) `question`/`permission` → `done` (fora `dock && plain`) → `meeting` → `sent` (`!game`, só Notch) → `focus` → `battery`/`usage`/`summary` (só Notch).
   - `dockNotice` (só Dock): `done plain` (`!game`) → `sent` (`!game`) → `battery` → `usage` → `summary`. Pode coexistir com um cartão.
   - `rest`: Notch → `'neko'` se `variant.notch === 'neko' && !game && !focusRunning && !claudeActive && !floating && !dragging`, senão `'strip'`; Dock → `dockVisible ? 'dock' : 'neko'`.
   - `dockVisible = layout === 'dock' && (variant.dock === 'full' || card !== null || dockNotice !== null || game || focusRunning || dockPeek)`.
2. **`lib/bounds.ts`** (puro): move `notchCenter` e o cálculo do `reportBounds` de hoje, recebendo `view: { w, h }` no lugar de `window.inner*`.
   - `islandBounds(w, h, dx, floating, up, edge, tight, view)` = **mesmo** número de hoje.
   - Novo `dockBounds({ base, card, dx, tight, view })` → `{ box, rects }`. Px de CSS, janela de 420 de altura:
     - base dock: `{ x: cx - w/2 - 12, y: H - 6 - 40, w: w + 24, h: 46 }` (0 em cima, 6 embaixo);
     - Neko sentado em `tight`: `{ x: cx - 15, y: H - 6 - 24, w: 30, h: 24 }` (como hoje);
     - cartão: base em `H - 6 - 40 - 8`; `{ x: ccx - cw/2 - 30, y: topo - 30, w: cw + 60, h: ch + 30 + 8 }` (encosta no dock, sem vão); `ccx` = centro da janela, ou o centro do ícone (`appMenuX`) nos menus de app e do `^`, preso para caber em `[0, view.w]`;
     - todo retângulo é cortado à janela.
   - Constantes em `lib/dock.ts`: `DOCK_H` 40, `DOCK_R` 18, `DOCK_BASE_GAP` 6, `DOCK_CARD_GAP` 8, `DOCK_SIDE_HIT` 12, `DOCK_QUESTION_MAX_H` 320. Saem do `notch.tsx` `DOCK_H`, `DOCK_R` e `DOCK_HIDDEN`.
3. **`components/dock-stack.tsx`**: um contêiner só (fixo na base, largura da janela) com `onPointerEnter`/`onPointerLeave`/`onContextMenu`, cobrindo cartão, vão de 8 px e base.
   - Cartão: `AnimatePresence`, opacidade + `y 8→0` + escala 0,97→1, 220 ms, origem embaixo no centro; tamanho por spring 420/36.
   - Base: Neko sentado ou `DockBar`; Neko → dock por opacidade + escala 0,97→1 em 160 ms.
   - Cada peça é um `.notch` com `data-part="base"` ou `"card"`, `data-floating="true"`, `data-glow` e `--mood`; o cartão do painel leva `data-open="true"` (brilho "respira" só aí).
   - Conteúdo do cartão vem do `notch.tsx` por `renderCard(kind)`; `onAnimationComplete` da base e do cartão avisam o `notch.tsx` para encolher a região.
4. **`notch.tsx`**:
   - Montar `SurfaceInput` com os estados de hoje e trocar `const mode`, `idleMode` e `dockNotice` por `resolveSurface`.
   - Modo Notch: a caixa única de hoje com `mode = card ?? (rest === 'neko' ? 'hidden' : 'closed')` (`panel` → `'open'`); chaves de `SIZES` e `data-hidden` iguais: nada muda no CSS nem na tela.
   - Modo Dock: `DockStack`.
   - Extrair `renderCard(kind)` com o JSX de hoje (peeks, `QuickMenu`, `DockAppMenu`, `TrayMenu`, painel), usado nas duas pontas, sem duplicar.
   - Pergunta com teto `DOCK_QUESTION_MAX_H` no Dock (360 no Notch, como hoje). `useDock(layout === 'dock' && dockVisible)`.
   - Região: Notch → `send({ type: 'bounds', ...islandBounds(...) })` exatamente como hoje (cresce antes, encolhe no fim, `tight` 450 ms no Neko pendurado); Dock → `send({ type: 'bounds', ...box, rects })`, antes da animação a união do tamanho anterior com o novo, no fim o exato; Neko sentado `tight` depois de `HIDDEN_TIGHT_MS`.
   - **Lacuna 2:** embrulhar `dock.actions` (`click`, `launch`, `window`) e as ações de `TrayMenu`/`DockAppMenu` para chamar `closePanel()` antes da ação e ligar `suppressHoverOpen.current = true`; `handleLeave` desliga a trava; `openFromDock` vindo do tempo de espera do Neko (300 ms) respeita a trava; clique direto no Neko abre sempre. Status, ⊞ e sino abrem destinos do painel: não fecham.
   - **Lacuna 4:** cartão que aparece sozinho (`permission`, `question`, `done` com próximo, `meeting`, `focus`) fica com `pointer-events: none` nos primeiros `CARD_ARM_MS = 350` ms, nos dois modos.
   - **Lacuna 5:** `useEffect` em `placement.layout` → `closePanel()` quando muda (não na primeira carga).
   - No Dock, a interface não manda `dragStart` (como hoje).
5. **`dock-bar.tsx`** (mínimo, por cima do que a #6 deixou; o `downOnItem` fica): prop `onDesktop?: () => void` chamada pelo canto antes do `pressKey('desktop')`; o ⊞ chama `onOpenPart('apps')` com `{ keyboard: true }`, repassado ao `openPart` (pergunta 3: o painel fica aberto até Esc, clique fora ou ⊞ de novo, como o Iniciar).
6. **`mascot.tsx`** (`SittingMascot` sem posição própria se o `DockStack` posicionar), **`dock-notice.tsx`** (só se precisar da largura), **`styles/dock.css`** (cartão e base).
7. **Host:**
   - `host/region.cs` (C# 5, namespace `Notch2.Region`, classe `Rgn`): `IntPtr Union(int[] ltrb)` (`CreateRectRgn` do primeiro, `CombineRgn(rgn, rgn, tmp, 2)` + `DeleteObject(tmp)` dos outros; `IntPtr.Zero` se vazio); `bool Contains(IntPtr rgn, int x, int y)` (`PtInRegion`); `int[] Box(IntPtr rgn)` (`GetRgnBox`); `void Delete(IntPtr rgn)`.
   - `host/region.ps1` (BOM UTF-8): `try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'region.cs'))) } catch { Write-NotchLog "Região (compilar): $_" }`; função pura `ConvertTo-HitRects` (retângulo que contém tudo, `@($msg.rects)`, escala × zoom, `$WINDOW_W`/`$WINDOW_H`) → lista de `@(l,t,r,b)` em px físicos (`,` para não desembrulhar). Regras: número de verdade, `w`/`h` > 0, cortado à janela, no máximo 4; senão só o retângulo que contém tudo.
   - `host/notch2.ps1`: `. (Join-Path $PSScriptRoot 'region.ps1')` logo antes do `window.ps1`; `'bounds' { Set-HitRegion $msg.x $msg.y $msg.w $msg.h $msg.rects }`.
   - `host/window.ps1`: `Set-HitRegion([double]$x, [double]$y, [double]$w, [double]$h, $rects = $null)` guarda `$script:hitCss` e `$script:hitCssRects` (o `DpiChanged` refaz com os dois); `$script:hitRects = ConvertTo-HitRects ...` e `$script:hitRect` = o que contém tudo (px); com `Notch2.Region.Rgn` e mais de 1 retângulo usa `Union`, senão `CreateRectRgn` como hoje; se `SetWindowRgn` falhar, `Rgn::Delete`. `$pointerTimer`: "dentro" = `CursorInside` em algum item de `$script:hitRects`. Variáveis novas só no `window.ps1` (o `host-lint` confere nomes repetidos sem diferenciar maiúsculas).
   - **Pergunta 2 (condicional):** antes de codar, testar no notch real se um app piscando (ex.: `FlashWindowEx` de uma janela de teste em segundo plano) faz a barra escondida subir no Modo Dock. Se sim: no Modo Dock com a barra escondida o host deixa ligado só o aviso do shell (sem ler a lista), apaga o piscar (`WindowOps.StopFlash`) e manda `dockAttention`; o ponto âmbar aparece no ícone e, no Dock · Neko, o dock aparece enquanto um app pede atenção. No Modo Notch fica como o Windows faz. Se não se confirmar: não faz e registra no relatório.
8. **`CONTRATOS.md` §2.1:** `bounds` com `rects` (só no Dock) e conferência do cursor por retângulo; `dockAttention` se entrar.
9. **Cenas e testes** (seção 7).

### 5.2 Aceite da 2A
- Dock · Completo: painel, menu rápido, permissão, pergunta, menu de app e menu do `^` aparecem **em cima** do dock, com o dock inteiro embaixo; clicar num app com o painel aberto traz o app e **fecha o cartão**; parado no dock depois disso o painel não reabre; sair e voltar ao Neko reabre.
- Ao lado de um menu estreito, o clique atravessa para a janela de baixo.
- Em repouso nada clicável acima do dock: com janela maximizada e reserva, clicar 2 px acima do dock cai na janela.
- Dock · Neko: Neko → (320 ms) dock → Neko do dock → painel; ao sair, o painel fecha e o Neko volta 1,5 s depois; qualquer cartão faz o dock aparecer; Modo Jogo e foco mostram o dock; Claude trabalhando não.
- Passar do cartão para o dock (e de volta) não fecha nem pisca o painel.
- Botões de um cartão que acabou de aparecer só respondem depois de 350 ms.
- Trocar o modo com o painel aberto fecha o painel na hora.
- Clicar no ⊞ abre Apps com a busca focada.
- Modo Notch: os mesmos `bounds` de antes, mensagem por mensagem, nas cenas do `base.mjs`, e os mesmos prints.

## 6. Onda 2B: Ajustes
### 6.1 Passos (na ordem)
1. **`lib/settings-pages.ts`**: `SettingsPage` `'bar'` vira `'mode'`; ordem `general`, `mode` (rótulo "Modo", ícone `PanelBottom`), `closed` (rótulo "Faixa"), `keys`, `claude`, `neko`, `usage`, `modules`, `about`. `SETTING_IDS`: saem `general.display` e `bar.*`; entram `mode.layout`, `mode.hideTaskbar`, `mode.reserve`, `mode.openApps`, `mode.status`, `mode.date`.
2. **`lib/settings-index.ts`**: `mode.layout` "Modo do notch", palavras `barra dock taskbar dinamico fixo exibicao neko pendurado sentado faixa completo base topo modo notch`; `mode.hideTaskbar` "Esconder a barra do Windows" (palavras de hoje); `mode.reserve`, `mode.openApps`, `mode.status`, `mode.date` (as de `bar.*` + `dock`); `closed.*` com a página "Faixa" ("Neko no notch fechado" vira "Neko na faixa"; palavras ganham `fechado chips dock`); `keys.tray` "Win+B: bandeja" (ganha `segundo plano`).
3. **`components/settings-parts.tsx`**: `DescribedOption` ganha `disabled?: boolean` (repassa ao `OptionRow`) e `reason?: string` (desativado, mostra o motivo no lugar do `detail`).
4. **`components/settings-mode.tsx`** (novo; apaga `settings-bar.tsx`), grade de 2 colunas que cabe em ~590×250:
   - Esquerda, card "Modo": 4 quadros 2×2 (`data-setting="mode.layout"`), cada um com mini-desenho em CSS (tela 44×28; ponto = Neko ou barra, no topo ou na base) e o nome. Selecionado = `settings.layout === L && settings.variant[L] === V` (`bg-white/[0.14]` + anel esmeralda). Clique: `onChange({ ...settings, layout: L, variant: { ...settings.variant, [L]: V } })`, sem mexer em `hideTaskbar`. Sem `dock` (`useCan('dock')`): os 2 quadros Dock desativados, título "Indisponível neste computador". Embaixo, a descrição do selecionado (textos da 6.4 do doc) + "A tela muda de lugar na hora."
   - Direita, opções do modo atual (`settings.layout`):
     - Notch: "Esconder a barra do Windows" (`mode.hideTaskbar`, liga/desliga `hideTaskbar.notch`, só com `taskbar`), detalhe "Com o notch aberto a barra some e o espaço volta para os apps; ao fechar o notch, ela volta. Sem ela: apps abertos e bandeja no painel › Apps; rede, som e bateria na aba Note."; texto "Arraste o notch para mudar de lugar. Botão direito › Voltar pro centro."
     - Dock: "Esconder a barra do Windows" (`hideTaskbar.dock`, só com `taskbar`); "Reservar espaço" (`mode.reserve`, só com `appBar`; desativado se `variant.dock !== 'full' || !hideTaskbar.dock`, motivo "Só no Dock · Completo com a barra do Windows escondida."); "Apps abertos" (`mode.openApps`); "Ícones de status" (`mode.status`, "Rede, som e bateria (clique abre a aba Note)."); "Data" (`mode.date`, "Dia e data embaixo da hora.").
5. **`settings-general.tsx`**: sai a Exibição (e `fullVariant`/`nekoRest`). Esquerda: Tamanho, Painel, Foco; direita: Som do Claude, Avisar reuniões. Painel: "Passar: abre ao parar o mouse no notch (no dock, no Neko). Clicar: só abre com um clique."
6. **`settings-closed.tsx`**: título "A faixa e o dock mostram"; mesmos 10 itens e ids; nota "No dock o Neko fica sempre: é o botão do painel. Data e ícones de status ficam em Modo."
7. **`settings-keys.tsx`**: "Win+B → Bandeja", detalhe "Abre os ícones da bandeja."
8. **`settings-view.tsx`**: importar `SettingsMode`; rota `page === 'mode'`.
9. **`CONTRATOS.md`**: §2.2 "Ajustes › Barra" → "Ajustes › Modo"; §6, textos de `taskbar`, `dock`, `appBar` e `fps` com Modo e Faixa (`taskbar`: some "Esconder a barra"; `dock`: quadros Dock desativados e some o "Virar dock" do menu; `appBar`: some "Reservar espaço").
10. **Cenas:** `scenes/ajustes-modo.mjs` (nova); trocar "Barra" por "Modo" e "Fechado" por "Faixa" nas linhas de Ajustes de `base.mjs`, `ai.mjs`, `linux.mjs` e `modos.mjs`; em `ajustesDinamico` (`base.mjs`) e `modos-ajustes-dock` (`modos.mjs`), trocar o clique em "Dinâmico" pelo quadro Neko. **Não** mexer em `dock.mjs` (a 2A tira a `ajustesBarra`).

### 6.2 Aceite da 2B
- Os 4 quadros salvam `layout` + `variant` e mostram o selecionado, sem mexer em `hideTaskbar`.
- As opções da direita mudam com o modo; "Reservar espaço" desativado com motivo no Dock · Neko e com a barra do Dock visível.
- Com `dock: false` e `taskbar: false` (cena tipo Linux): só os quadros Notch funcionam e não aparece "Esconder a barra".
- A busca por "barra", "dock", "dinamico", "fixo" e "faixa" leva a Modo ou Faixa.
- A Exibição sumiu do Geral; "Win+B → Bandeja".
- Nada passa do fundo nas 9 páginas.
- Funciona com o host da Onda 1, sem a 2A.

## 7. Testes que o executor roda sozinho (no worktree)
**As duas:** `cd notch2/ui && npm ci && npm run build && npm run lint`; fim de linha igual ao do arquivo (`git ls-files --eol`; usar o Edit, nunca troca por script); conferir que `%LOCALAPPDATA%\gustavo-notch\config.json` e `hook.log` reais não mudaram.

**2A:**
- `node --test tools/testes/*.test.mjs` (Node 24 remove os tipos de `.ts`; se não rodar, registrar e cobrir pelas cenas): `surface.test.mjs` (≥ 15 casos de prioridade: cada cartão contra request, game, menu; `done plain` × `next` no Dock; Dock · Neko com/sem `dockPeek`, foco, jogo, Claude trabalhando; ilha mostra a faixa); `bounds.test.mjs` (`islandBounds` igual ao `reportBounds` antigo em 6 casos; `dockBounds` com 0 em cima, 12 nas laterais, 6 embaixo, cartão encostando, corte na janela).
- Host (PowerShell 5.1): parser de todo `.ps1` mexido; `testes/host-lint.ps1` (sequência de `Add-Type` ganha o `region.cs`: diferença esperada); `testes/host-snapshot.ps1 -Base <base>` (só podem mudar `Set-HitRegion`, o tick do `$pointerTimer`, `ConvertTo-HitRects`, as variáveis novas e o tipo `Notch2.Region.Rgn`; `$Error` e `notch2.log` sem "Região (compilar)"); `modos.test.ps1` e `capacidades-modulos.test.ps1`.
- `testes/regiao.test.ps1` (novo): carrega `native.cs` e os `.cs` do host (`apps`, `taskbar`, `dock` com `WindowsBase`, `monitors`, `watchers`, `system`) **antes** do `region.ps1`; tabela do `ConvertTo-HitRects` (válido, 1 item, 5 itens, `NaN`, negativo, fora da janela, escala 1,5 × zoom 1,15); `Union` de dois retângulos: `Box` = o que contém tudo; `Contains` verdadeiro dentro de cada um e falso no vão ao lado do menu.
- Preview headless (`NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=23 node tools/preview.mjs <scratchpad>/2a <cenas>`):
  - `scenes/superficie.mjs`: 4 variantes × (repouso, painel, permissão, pergunta longa, menu de app, menu do `^`, trecho de aviso, Modo Jogo), conferindo `bounds.rects` (quantidade, 0 em cima do dock, cartão encostado) e as peças por `[data-part]`; mais: clicar num app com o painel aberto (chega `dockClick` e `[data-part=card]` some); parar 700 ms no Neko do dock depois do clique (não reabre); sair e voltar (reabre); permissão chegando e clique em "Permitir" em 100 ms (não manda `permission`) e em 500 ms (manda); `placement` com `layout` trocado e painel aberto (fecha); mouse saindo do cartão pelo vão de 8 px até o dock (continua aberto); ⊞ abre Apps com a busca focada.
  - `scenes/dock.mjs`: trocar `querySelector('.notch')` por `[data-part]` onde precisar e apagar `ajustesBarra`.
  - Regressão do Notch: `git archive <base> notch2/ui | tar -x -C <scratchpad>/base-ui` → `npm ci && npm run build` lá; rodar as cenas do `base.mjs` nos dois `dist` e comparar as listas de `bounds` de `window.__sent` (iguais); abrir os PNGs (nada cortado).

**2B:** preview (`PREVIEW_SLOT=24`), `scenes/ajustes-modo.mjs`: `ajustes-modo-<notch-neko|notch-faixa|dock-neko|dock-completo>` (clicar no quadro, conferir o `notchConfigSave` com `layout`, `variant` e `hideTaskbar` igual, e o print); `ajustes-modo-reserva` (desativado com motivo); `ajustes-modo-sem-dock` (`capabilities` com `dock: false, taskbar: false, appBar: false`); `ajustes-geral` (sem Exibição), `ajustes-faixa`, `ajustes-teclado`; `busca-barra`, `busca-dinamico`, `busca-faixa`, `busca-dock`; `ajustes-9-paginas` com `clipCheck` em cada página. Rodar também `modos.mjs`, `ai.mjs` (`sem-taskbar`) e `linux.mjs` (`linuxAjustes`) depois da troca de rótulos: nenhum "botão não achado".

## 8. Roteiro no notch real (orquestrador)
1. Avisar o Gustavo (a tela muda; a barra do Windows some e volta). Copiar `config.json` para `config.json.bak`. `npm run build` em `notch2/ui`.
2. **2B** (só a interface, Ajustes › Sobre › Recarregar): Modo › os 4 quadros (a janela muda de lugar, o painel fecha, a barra segue a escolha de cada modo); "Reservar espaço" desativado no Dock · Neko e com a barra do Dock visível; busca por "barra" e "dinamico"; Teclado mostra "Win+B → Bandeja".
3. **2A** (host novo, reabrir com `Invoke-CimMethod Win32_Process Create` + `conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch2\host\notch2.ps1 -Reabrir`):
   - Dock · Completo + janela maximizada: clicar 2 px acima do dock cai na janela.
   - Neko do dock → painel em cima do dock; clicar no VS Code no dock: ele vem, o painel fecha, nada pisca, a barra do Windows não aparece; parar no Neko de novo só depois de sair reabre.
   - Botão direito num app → menu em cima do ícone; clicar ao lado do menu cai na janela de baixo.
   - `^` → menu da Bandeja; clicar num item com janela minimizada não pisca.
   - Pergunta real (AskUserQuestion numa sessão de teste): cartão em cima do dock, clique logo que aparece não responde, responder funciona.
   - Dock · Neko: Neko → dock → painel → sair → 1,5 s → Neko.
   - `modo-jogo.ativo`: o dock aparece com o controle; apagar o arquivo.
   - Modo Notch: faixa, painel, menu e aviso iguais aos de antes (print em bitmap de **24 bits** antes e depois).
   - Vídeo em tela cheia: a janela some e volta. "Outra tela" com o monitor externo nos dois modos: região certa.
   - App piscando no Modo Dock com a barra escondida (pergunta 2).
   - CPU parado no Dock, 30 s depois de mexer: não pode subir em relação aos ~2,4% de depois da #6.
4. Se der errado: restaurar o `.bak` e reabrir.

## 9. Riscos
- **`SetWindowRgn` recorta o desenho:** cartão e brilho têm que caber nos retângulos; a região cresce antes da animação e encolhe só no fim; com 0 em cima do dock, uns 8 px do brilho acima do dock ficam cortados (aceito: a fase Estilo leva o brilho do dock para dentro).
- **Conferência do cursor no host** tem que ser por retângulo; só com o retângulo que contém tudo, o painel do dock nunca fecha.
- **Dois `.notch` na tela no Modo Dock:** cenas e scripts com `querySelector('.notch')` pegam a peça errada; usar `[data-part]`. O `opaque.css` do Linux esconde `.notch-glow` de todos (ok).
- **Linux:** `rects` no Modo Notch quebraria o recorte em degraus sem compositor: `rects` só no Dock e constantes iguais.
- **Notch sem mudança:** a refatoração do `reportBounds` e do `const mode` pode mudar um número sem ninguém ver: a comparação dos `bounds` entre os dois `dist` é obrigatória.
- **240 Hz:** nada em loop com o painel fechado; só opacidade e transform; sem `filter: blur` animado; o brilho "respira" só no cartão do painel.
- **NOACTIVATE:** o cartão nunca pega foco; teclado só pelo caminho de hoje (`keyboard` + `FocusWindow`, que desliga se o foco não voltar em ~200 ms).
- **Janela de 420:** pergunta com teto de 320 no Dock.
- **PowerShell 5.1:** C# 5; `.ps1` com BOM; `[math]::Max(0, x)` com fração devolve inteiro (usar `0.0`); variáveis sem diferença de maiúsculas; lista de 1 item desembrulha (`@(...)` e `,`).
- **C# novo:** testar depois dos tipos do host; se `region.cs` não compilar, o host usa o retângulo único (dock funciona, mas o clique ao lado do menu não atravessa).
- **Fim de linha:** repo em LF; troca por script pode falhar calada.

## 10. Perguntas para o Gustavo
**Respondidas em 07/12** (Gustavo: "faz tudo", seguir as recomendações):
1. **Foco sem piscar no resto do notch:** sim, fase pequena de host (`note-setup #9`) antes da 2A, em paralelo com a 2B: `Notch2.Native.FocusWindow` passa a usar o jeito do `WindowOps.Activate`, e todos os cliques (aba Apps, Bandeja, card do Claude, Fila "Copiar e ir", mídia, Claude Desktop) param de piscar.
2. **App pedindo atenção com a barra escondida:** sim, dentro da 2A, só se o teste real confirmar que o piscar faz a barra subir (detalhe no passo 7 da 5.1).
3. **Clicar no ⊞ foca a busca:** sim, na 2A.
4. **Notificações do Windows no sino:** não agora (fase própria se fizer falta).
5. **Modo Notch com a barra escondida sem indicadores:** aceito; o texto do Ajustes › Modo diz onde fica cada coisa.
