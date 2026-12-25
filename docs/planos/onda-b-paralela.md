# Onda B em paralelo: Modos 3 ∥ Estilo (E1→E2→E3) ∥ Neko N1, depois N2 ∥ N3

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Base: `main` com a Modos 2A commitada (hash **B**). As três sessões nascem da `main` em B e conferem o hash antes de começar. Os números de linha são do estado da 2A; se mudarem, valem as **âncoras de texto**.
> Fontes: `docs/refatoracao-modos-notch-dock.md` §5, §7 e §8; `docs/planos/estilo.md`; `docs/planos/neko-novo.md`; `docs/planos/modos-2a-2b.md`; `CLAUDE.md` › Orquestração; `.claude/agents/executor.md`; `notch2/CONTRATOS.md`.

## 0. Base, sessões e o que fica de fora
- Três sessões `note-setup #N` em sequência; a orquestradora diz no chat qual fase cada número pega.
- `PREVIEW_SLOT`: Modos 3 = 31, Estilo = 32, N1 = 33; orquestradora = 30; N2/N3 depois = 34/35. Saída sempre no scratchpad da sessão.
- Fora desta onda: N2, N3, N4 (seção 4); Linux (`notch2/linux/**`); vidro/acrílico. Nenhuma dependência npm nova (`package-lock.json` não muda).
- Exceção à regra "o que toca `notch2\host` é uma sessão por vez" (aprovada pelo Gustavo em 07/12): Estilo e N1 mexem só em funções puras do `settings-extra.ps1`, em regiões separadas; só o Estilo mexe no `settings.ps1`. Nenhuma mexe em módulo, despachante ou tipo C#.

## 1. Matriz de posse de arquivos
Caminhos relativos a `notch2/`.

### 1.1 Exclusivos
| Fase | Arquivos |
| :--- | :--- |
| **Modos 3** | `ui/src/lib/shell.ts` (`PanelTarget`); `components/closed-pill.tsx`, `note-tab.tsx`, `tray-menu.tsx`, `apps-tab.tsx`, `tray-grid.tsx` (só se precisar), `usage-chip.tsx` (só se precisar); nova `ui/tools/scenes/botoes.mjs`; novo `ui/tools/testes/shell.test.mjs` (se criar função pura); em `scenes/ai.mjs` só a linha ~82 e em `scenes/superficie.mjs` só a ~102 (seletor `title === 'Segundo plano'`) |
| **Estilo** | novos `ui/src/lib/style.ts`, `components/surface-layers.tsx`, `components/settings-style.tsx`, `components/style-preview.tsx`, `ui/tools/testes/style.test.mjs`, `ui/tools/scenes/estilo.mjs`, `host/testes/estilo.test.ps1`; e `components/dock-stack.tsx`, `index.css`, `styles/dock.css`, `lib/capabilities.ts`, `components/settings-view.tsx`, `components/settings-parts.tsx` (só se precisar), `host/settings.ps1` |
| **N1** | novos `ui/src/lib/neko-skin.ts`, `lib/neko-skins.ts`, `lib/neko-skins/neko.ts`, `lib/neko-accessories.ts`, `components/neko-shapes.tsx`, `components/neko-skin-provider.tsx`, `components/settings-neko-look.tsx`, `components/neko-species-picker.tsx`, `components/neko-accessory-picker.tsx`, `ui/tools/testes/neko-skin.test.mjs`, `ui/tools/scenes/neko.mjs`, `host/testes/neko.test.ps1`; e `components/mascot.tsx`, `neko-gear.tsx`, `neko.tsx`, `settings-neko.tsx` |

Ninguém mexe: `lib/surface.ts`, `lib/bounds.ts`, `lib/dock.ts`, `lib/usage.ts`, `hooks/*`, `contracts/*.ts`, `side-cards.tsx`, `option-row.tsx`, `quick-menu.tsx`, `dock-notice.tsx`, `tools/preview.mjs`, `tools/testes/ts.mjs`, `scenes/base.mjs`, `dock.mjs`, `modos.mjs`, `linux.mjs`, `ajustes-modo.mjs`, `host/` fora de `settings-extra.ps1`/`settings.ps1`, `notch2/linux/**`. `LOG.md`, `NOTCH2.md`, `CLAUDE.md`, `README.md` e `docs/**` são da orquestradora.

### 1.2 Compartilhados: região de cada fase
| Arquivo | Modos 3 | Estilo | N1 |
| :--- | :--- | :--- | :--- |
| `ui/src/components/notch.tsx` | linha ~61 (`import type { ShellPart }`, troca no lugar); 1 estado novo logo depois de `const [keyboardHint, ...]` (~170); o `openPart` inteiro e o comentário acima (~561–597); o objeto `chips` (~718–735, troca `onUsageClick`); a linha do `<NoteTab ...>` (~940); a linha do `<ClosedPill ...>` (~1116) | imports novos logo depois de `import { CalendarView } ...` (~18); cálculo do estilo logo depois de `const moodStyle = ...` (~256, pode trocar essa linha); a classe `ring-[#0d0d12]` do sino do painel (~913); props novas do `<DockStack>` depois de `glow={moodStyle.glow}` (~1049); o `motion.div className="notch relative"` do `style` até as 5 camadas `notch-glow`/`shoulder`/`surface`/`border` (~1074–1097) | 1 import logo depois de `import { NekoStyleContext, resolveMoodStyle } ...` (~30); 1 linha que abre `<NekoSkinProvider neko={settings.neko}>` logo depois de `<NekoStyleContext.Provider ...>` (~1040); 1 linha que fecha, logo antes de `</NekoStyleContext.Provider>` (~1124) |
| `ui/src/components/dock-bar.tsx` | comentário do `onTrayMenu` (~44); tipo da prop `onOpenPart` (~39); `export type DockPart` (~55); `label="Segundo plano"` do `^` (~172); a linha `{chips.items.time && <DockClock .../>}` (~185); a função `DockClock` (~310–320) | só a classe `ring-[#0d0d12]` do ponto do sino (~190) | — |
| `ui/src/lib/settings.ts` | — | 1 import em linha nova logo depois da linha 2 (`import { DEFAULT_NEKO } ...`); tipos novos num bloco depois de `export type ModuleSettings` (~96); `style: StyleSettings` como último campo de `NotchSettings`; `style: DEFAULT_STYLE` como último item de `DEFAULT_SETTINGS`; `style: normalizeStyle(raw.style),` como último item do `return` de `normalizeSettings`. Não mexe em `RawNotchSettings` | `import type` em linha nova logo depois da linha 1; tipo `NekoGestures` e campos novos em `NekoSettings` (~50–61); a linha `neko?:` de `RawNotchSettings` (~163); função auxiliar `normalizeNekoLook` logo antes de `export function normalizeSettings`; a linha `neko: { glow: ... }` do `return` (~219) |
| `ui/src/lib/neko-style.ts` | — | só `resolveMoodStyle` (~29–32), com 3º parâmetro opcional `generalGlow?: boolean` (padrão `neko.glow`) | só `DEFAULT_NEKO` (~9–12) e imports de tipo |
| `ui/src/lib/settings-pages.ts` | — | linha 1 (ícone `Palette`); linha 4 (`SettingsPage` ganha `'style'`); `SETTING_PAGES`: linha nova logo depois da de `closed`; `SETTING_IDS`: bloco `// Estilo` logo depois de `'closed.agents',` | `SETTING_IDS`: logo depois de `'neko.reset',`, nesta ordem: `'neko.species'`, `'neko.gestures'`, `'neko.accessories'` |
| `ui/src/lib/settings-index.ts` | — (palavras da Bandeja já são da 2B) | entradas `style.*` num bloco logo depois de `'closed.agents'` | as 3 entradas logo depois de `'neko.reset'`, mesma ordem, todas com `soon: true` |
| `host/settings-extra.ps1` | — | bloco novo `# ---------- Estilo ----------` no **fim do arquivo**, depois de `Remove-BarPlaces`, com as constantes `$STYLE_*` dentro | só o bloco do Neko (`ConvertTo-NekoMood` … `ConvertTo-UiNeko`, ~69–114); constantes novas (`$NEKO_SLOTS`, `$NEKO_SLOT_UI`, `$NEKO_GESTURES`) logo antes de `ConvertTo-NekoMood`. Não mexe na linha 6 (`$NEKO_MOODS`) |
| `notch2/CONTRATOS.md` | §2.7: só a linha do `shellOpen` (`tray` = Bandeja) | §5: linha nova depois de `posicao, telas, tela`; §6: linha `transparency` depois da linha `tray` | §5: só a linha `neko` |

### 1.3 Onde os planos de origem ficaram velhos
**Modos 3:** `settings-index.ts` (palavras) e `settings-keys.tsx` já foram feitos pela 2B: saem da onda 3. O chip de uso na variante `pill` (`usage-chip.tsx` ~68–80) não tem clique hoje (o doc dizia "como hoje"). O `DockBar` da 2A já tem `onOpenPart('apps', { keyboard: true })` no ⊞ e `onDesktop`: a onda 3 não mexe nisso nem em `leaveForApp`/`dockActions`. O nome "Segundo plano" também está no `title` do `^` e em duas cenas.
**Estilo:** base `58de7d7` velha; `surface.ts`, `bounds.ts`, `dock-stack.tsx`, `bounds.rects` agora são os da 2A. No dock as camadas ficam no `Piece` interno do `dock-stack.tsx` (base e cartão, com `data-part`, sem ombros, `data-hidden` no Neko sentado). `Capabilities.shell` já aceita `'electron'`. O Linux esconde `.notch-glow` em `notch2/linux/opaque.css`: as classes `notch-*` têm que continuar. Brilho de cartão em cima do dock: só 8 px embaixo (`DOCK_CARD_GAP`); a sombra de hoje desce ~20 px e pintaria o topo do dock (dedução do CSS). Tirar `neko.glow` e mexer em `settings-neko.tsx` conflitam com a N1 e quebram o build: vão para depois da junção (seção 6). A página Estilo é a 10ª da coluna: pela conta, ~14 px passam do fundo e "Sobre" é cortado (sem render).
**N1:** base `99ef2f6` velha; o preview é `notch2/ui/tools/preview.mjs` com cenas em `tools/scenes/*.mjs`. Cenas no formato dos modos: `neko-pendurado` → `variant: { notch: 'neko', dock: 'full' }`; `neko-sentado` → `DOCK_SETTINGS` com `variant.dock: 'neko'` e `DOCK_PLACEMENT`. "Restaurar tudo" vira "Restaurar humores" (só `moods`, não mexe no `glow`) na aba Humores e "Padrão" (bicho, enfeites, gestos) na aba Aparência. Ids `neko.species`, `neko.accessories`, `neko.gestures` entram com `soon: true`.

## 2. Regras de convivência
1. Mexa só na sua região da 1.2. Código novo em linha nova na âncora; entre a sua mudança e a de outra fase fica pelo menos uma linha intacta.
2. Não reordene imports, não rode formatador, não reindente blocos (nem o JSX dentro dos providers do `notch.tsx`).
3. Não renomeie nem mova identificadores existentes em arquivo compartilhado. Função nova em arquivo novo sempre que der.
4. Fim de linha do arquivo (`git ls-files --eol`), Edit tool, nada de troca por script.
5. Mantenha nos `.notch` os atributos `className="notch ..."`, `data-part`, `data-hidden`, `data-open`, `data-floating`, `data-glow`. Camada visual nova com classe `notch-*` (ex.: `notch-limit`).
6. Cena nova em arquivo próprio, nomes prefixados (`botoes-*`, `estilo-*`, `neko-*`): o `preview.mjs` junta tudo com `Object.assign`.
7. Na entrega, liste para cada arquivo compartilhado o trecho mexido (arquivo e âncora).

Específicas:
- `notch.tsx`: Estilo não toca 1041–1048 nem 1098–1123; Modos 3 não toca o cabeçalho do painel (~878–928) nem os props do `<DockBar>` (~974–1018), salvo a linha `onOpenPart` se o tipo mudar; N1 não toca o corpo da função.
- `dock-bar.tsx`: Modos 3 não reflui o bloco do sino (186–192).
- `settings.ts`: linhas 1 e 2 não mudam; N1 só `import type`; normalização do Estilo em `lib/style.ts` (`normalizeStyle(raw: unknown)`).
- `neko-style.ts`: `resolveMoodStyle` continua aceitando 2 argumentos.
- `settings-pages.ts`/`settings-index.ts`: `neko.glow` fica até a junção.
- `settings-extra.ps1`: constantes globais com nomes distintos (o `host-lint` recusa duplicado sem diferenciar maiúsculas). O `scripts/vigia.ps1` carrega este arquivo: teste de carga sozinho obrigatório.
- `CONTRATOS.md`: Modos 3 não mexe na linha `tray` da §6.

## 3. Ordem de junção
Cada fase entra quando fica pronta; se várias estiverem prontas, **Modos 3 → N1 → Estilo E1 → E2 → ajuste pós-junção (seção 6) → E3**. O executor do Estilo entrega um patch por onda: ao fim de cada onda, `git add -A && git write-tree` (T1, T2, T3; sem commit); patch = `git diff --binary T(n-1) Tn`, T0 = árvore de B; `e1.patch`, `e2.patch`, `e3.patch`.
Em cada junção: patch do worktree → `git apply -3` na `main` (índice igual ao working tree: commitar cada junção antes da próxima) → conflito = juntar os dois lados → build, lint, testes, preview `PREVIEW_SLOT=30`, notch real → commit local.

## 4. N2 ∥ N3
Começam **assim que a N1 entrar na `main`**, sem esperar Estilo nem Modos 3. Antes não: o formato da skin só fica provado no aceite pixel a pixel da N1, e a N2/N3 precisa do renderizador para ver o que desenha.
Contrato: tipo de `neko-novo.md` §3.2 como a N1 deixar em `lib/neko-skin.ts`; âncoras `eyes [32,37]`, `head [32,12]`, `neck [32,52]`, `hand [53.5,55.5]`; `BUILTIN_SKINS` só da N2 (uma linha por bicho); `NEKO_ACCESSORIES` só da N3; cada seletor exclusivo da sua fase; a N2 tira o `soon` de `neko.species`, a N3 o de `neko.accessories`; nenhuma mexe em `settings-neko.tsx`, `mascot.tsx` nem `host/`.

## 5. Pedido de cada executor
Comum: regras do `executor.md`, base B conferida, seção 2 deste plano, sem editar `docs/**`. Testes: `npm ci && npm run build && npm run lint` em `notch2/ui`; `node --test tools/testes/*.test.mjs`; parser PS 5.1 em todo `.ps1` mexido (BOM, mesmo fim de linha); `config.json` e `hook.log` reais intactos. Preview: `NOTCH_DIST=<worktree>\notch2\ui\dist PREVIEW_SLOT=<slot> node tools/preview.mjs <scratch>\<saida> <cenas>`; no Dock usar `[data-part]`. Base de comparação: `git archive B notch2/ui | tar -x -C <scratch>\base-ui` + build. Print que falha por tempo: rodar de novo. Notch real só a orquestradora.

### 5.1 Modos 3 (slot 31)
Objetivo: tabela da seção 5 do doc de Modos (destinos de chips, hora e `^`) e o nome "Bandeja". Fora: host, Ajustes, `settings.ts`, linha `tray` da §6, palavras do índice.
1. `lib/shell.ts`: `export type PanelTarget = ShellPart | 'now' | 'queue' | 'agents' | 'calendar' | 'background' | { settings: SettingsPage }` (`import type`); comentário do `tray` = "Bandeja".
2. `note-tab.tsx`: prop `request?: { view: 'background'; key: number }`; pedido novo abre Segundo plano; sem `useCan('background')` fica na principal.
3. `notch.tsx`: `openPart(target: PanelTarget, opts)` mantém o caminho de teclado (só `ShellPart`); `now`/`queue`/`agents` → `setTab`; `calendar` → `setTab('now')` + `setCalendarOpen(true)` depois do `setCalendarOpen(false)` existente (sem Agenda: `openSettings('modules')`); `background` → `setTab('device')` + estado `noteRequest` com `key` nova; `{ settings: p }` → `openSettings(p)`; todos terminam em `openPanel()`. `chips`: `onUsageClick` → `onOpen: (t) => openPart(t)`. `<NoteTab request={noteRequest}>`. `<ClosedPill ... clickable={settings.openPanel === 'click'}>`.
4. `closed-pill.tsx`: `onOpen?: (t: PanelTarget) => void`; com `onOpen` cada chip vira botão (`ChipButton`): agentes → `agents`; fila → `queue`; CPU/RAM → `background`; uso → `{ settings: 'usage' }`; limite → `now`; capa da música → `now`; foco e FPS sem clique. Na faixa só com `clickable` ("Painel: clicar"); com "passar" continuam `span` e o arrasto pelos chips funciona. No dock, `ClosedChips docked` recebe `onOpen` sempre.
5. `dock-bar.tsx`: `DockPart` = `PanelTarget` (ou subconjunto); hora vira botão `data-dock-item` → `onOpenPart('calendar')` com a data por extenso na dica; `^` com `label="Bandeja"`.
6. "Bandeja": `tray-menu.tsx` (título), `apps-tab.tsx`, `tray-grid.tsx` (só textos do `^`/Apps). "Segundo plano" fica só na Note.
7. Cenas: `ai.mjs:82` e `superficie.mjs:102` → `'Bandeja'`; nova `scenes/botoes.mjs`.
8. `CONTRATOS.md` §2.7: texto da linha `shellOpen`.
Testes: cenas `botoes-*` conferindo `window.__sent` e a tela — Dock · Completo com todos os chips (agentes, fila, sistema, uso, limite, música, FPS no Modo Jogo), clique em cada um, na hora e no `^`; faixa com "clicar" (igual); faixa com "passar" (chips não são botão, arrastar manda `dragStart`); Agenda desligada → Ajustes › Módulos; `background: false` → Note principal; `shellOpen` nas 4 partes igual ao `dist` da base; `apps` duas vezes pelo teclado fecha; menu do `^` e Apps mostram "Bandeja". Rodar também `superficie.mjs`, `ai.mjs`, `base.mjs`.

### 5.2 Estilo: E1, E2, E3 num executor (slot 32)
Objetivo: `estilo.md` §3, com:
- Não mexer em `settings-neko.tsx` nem tirar `neko.glow`; entregar no relatório o texto exato do ajuste pós-junção (seção 6).
- `resolveMoodStyle(mood, neko, generalGlow?)`; no `notch.tsx`, brilho do notch e do dock pelo `glow.on` de `surfaceFor(style, 'notch' | 'dock')`.
- Host: `settings-extra.ps1` só bloco novo no fim; `settings.ps1`: em `Get-NotchSettings` calcular o neko numa variável local antes do hashtable (a migração lê `brilho`); `estilo` no Get, `style` no Send, `estilo` no Save.
- `SurfaceLayers kind='box' | 'dockBase' | 'card'` no lugar das 5 camadas do `notch.tsx` e do miolo do `Piece` do `dock-stack.tsx`; mantém classes `notch-*` e `data-*`; ombros só em `box`; Neko pendurado/sentado sem estilo.
- Brilho do `card` em cima do dock: extensão para baixo ≤ `DOCK_CARD_GAP` (8 px), conferido no teste da `GLOW_TABLE`.
- Coluna de 10 páginas: linha de 22 → 20 px (ou sem `gap-px`) no `settings-view.tsx`, `clipCheck` nas 10 páginas, Notch e Dock, com e sem Teclado.
- `transparency` em `lib/capabilities.ts` (Windows não manda = `true`; Linux depois).
- E3: `notch.tsx` passa `usageState.sources` ao `SurfaceLayers` (nas regiões do Estilo); cálculo (`worstWindow`, idade) em `lib/style.ts` ou arquivo novo, nunca em `lib/usage.ts`; camada `notch-limit` só na faixa (caixa fechada) e na base do dock.
- Patches por onda (seção 3).
Testes: `estilo.md` §6 e mais — `style.test.mjs` (extensão embaixo do cartão ≤ 8, zero na base do dock); `host/testes/estilo.test.ps1` (migração, lixo, ida e volta, Save simulado sem perder `estilo` nem `neko`); `modos.test.ps1`, `capacidades-modulos.test.ps1`, `host-lint.ps1`, `host-snapshot.ps1 -Base B` (só mudam o novo e `Get/Send/Save-NotchSettings`); carga do `settings-extra.ps1` sozinho num `powershell.exe` limpo; cenas `estilo-*` (7 temas × faixa, faixa com Claude trabalhando, ilha, painel, permissão, Dock · Completo, cartão em cima do dock; `transparency:false`; fundo `#FFFFFF` à mão; 10 páginas com `clipCheck`; E3 com uso 42/80/95%, leitura velha e sem leitura); tema Padrão contra a base ≤ 4 por canal; `bounds` cobrindo o brilho; `getAnimations()` infinito = 0 e `requestAnimationFrame` em 5 s = 0 no fechado, dock e Neko.

### 5.3 N1 (slot 33)
Objetivo: `neko-novo.md` §4 N1, com:
- `components/neko-skin-provider.tsx` (`NekoSkinProvider({ neko, children })`, `useMemo` sobre `species`/`accessories`) dá valor ao `NekoSkinContext` de `lib/neko-skins.ts`; no `notch.tsx` só 3 linhas.
- `settings.ts` conforme a 1.2 (`species?`, `accessories?`, `gestures?` como `unknown` em `RawNotchSettings`; `neko:` do `return` = `{ glow: ..., moods, ...normalizeNekoLook(raw.neko) }`; sem import de valor).
- `neko-style.ts`: só `DEFAULT_NEKO`.
- `settings-neko.tsx`: `Segmented` "Humores | Aparência"; Humores com "Restaurar humores" (só `moods`); Aparência com "Padrão" (bicho, enfeites, gestos); a linha "Brilho em volta do notch" continua e tem que caber (~590×250).
- Ids `neko.species`, `neko.gestures`, `neko.accessories` com `soon: true`.
- Host: só o bloco do Neko do `settings-extra.ps1` (`bicho`, `acessorios.{cabeca,rosto,pescoco}`, `gestos`, nas três funções). Nada no `settings.ps1`.
- Cenas no formato dos modos (`neko-pendurado`, `neko-sentado`, `neko-dock`).
Testes: `neko-novo.md` §5 e mais — `neko-skin.test.mjs` (embutidos passam; fora da caixa, letra estranha no `d`, cor inválida, 500 formas, `format: 2` recusados); `host/testes/neko.test.ps1` (sem `neko`, `bicho: "../x"`, `acessorios: 5`, UI→pt→UI preservando, `idle` sempre ligado, `brilho` preservado) + `modos`, `capacidades-modulos`, `host-lint`, `host-snapshot -Base B` e carga do `settings-extra.ps1` sozinho; PNGs antes/depois **iguais byte a byte** contra a base (`Math.random = () => 0.999`, print antes de ~7 s): 7 humores no fechado (zoom ×4), indicadores, pendurado, sentado, Neko no dock, card do painel, Ajustes › Neko; `clipCheck` nas duas abas; contagem de quadros a 240 Hz.

### 5.4 Orquestradora a cada junção
Build, lint, `node --test tools/testes/*.test.mjs`, todos os `host/testes/*.test.ps1`, `host-lint.ps1`, `host-snapshot.ps1 -Base B`; preview de todas as cenas com slot 30. Depois de N1 + Estilo: ida e volta combinada no PS 5.1 (`estilo` + `bicho` + `acessorios` + `gestos` + `neko.brilho`).
Notch real: `.bak` do `config.json`, build, reabrir. Modos 3: cada chip, hora e `^` na faixa com "clicar" e no dock; Win e Win+B iguais. N1: prints 24 bits antes/depois iguais; humores e indicadores; pendurado e sentado; P/M/G; salvar e reabrir mantém `bicho`/`acessorios`; CPU parado igual. Estilo: Padrão igual; `estilo` na primeira gravação e `neko.brilho` continua; temas em faixa, ilha, avisos, menu, painel, Dock · Completo, cartão em cima do dock; Forte sem corte; maximizada com clique acima do dock; tela cheia, `modo-jogo.ativo`, "Outra tela"; E3 com uso real; painel 10×.

## 6. Ajustes pós-junção (orquestradora)
1. Depois de N1 e E2 na `main`: `settings-neko.tsx` troca "Brilho em volta do notch" por "Brilho geral fica em Ajustes › Estilo" e a mini-pílula usa `SurfaceLayers` (trecho entregue pelo Estilo); sai `'neko.glow'` de `settings-pages.ts` e de `settings-index.ts` (palavras `luz cor borda glow` vão para `style.glow`).
2. Depois do Modos 3: `CONTRATOS.md` §6 linha `tray` → "Bandeja"; comentário do Win+B em `settings.ts` (~85) → "Bandeja"; onda 3 marcada como feita no doc de Modos.
3. Corrigir em `estilo.md` e `neko-novo.md` o que a 1.3 aponta; `NOTCH2.md` e `LOG.md`.

## 7. Riscos
Conferido: três fases no `notch.tsx` com âncoras separadas por 1 a 5 linhas; tirar `neko.glow` antes quebra o build; `Save-NotchSettings` monta a seção do zero (testes de ida e volta cobrem); `vigia.ps1` carrega `settings-extra.ps1`; `git apply -3` exige índice igual ao working tree.
Suspeita: 3-way junta mudanças separadas por uma linha intacta (não testado com estes patches); transbordo de ~14 px na coluna; brilho do cartão pintando o dock; prints falhando por tempo com três Edge headless; byte a byte estável entre builds.
