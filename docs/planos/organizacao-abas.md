# Plano: Notch › Organização das abas (só interface)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (16/12/2026), a partir do pente fino (`docs/planos/pente-fino.md` §5). **Só interface:** não muda o host, nenhuma mensagem nova nem o `CONTRATOS.md`. Caminhos relativos a `notch2/ui/`. Executoras em modo leve (sem `npm ci`, build e prévia no worktree); a orquestradora roda tudo na junção.
>
> **Regra de 15/12 continua:** a aba **Controle não perde nada** agora. Docker para Trabalho, juntar Limite e Uso, juntar os botões de atualizar, tirar o "Desconectar" do celular, espelho como padrão e tirar Chat, Foco ou Alt+Tab **ficam fora** desta frente.

## Decisões assumidas (16/12, recomendação do planejador; o Gustavo disse "dale ai")
1. **Neko como página própria** nos Ajustes (dá as 8 páginas; evita aba dentro de aba).
2. **Hora pequena** no canto do cartão "Hoje" (no Modo Notch a hora da faixa some com o painel aberto).
3. **Opções "Humor" do Estilo ficam** (cor da borda, do brilho, "Tom do humor"); o Estilo aponta para Ajustes › Neko para editar as cores.
4. **"Bandeja do Windows" sai do botão Windows** da aba Apps (parte 2). Win+B e a Bandeja da aba Apps continuam.

## 0. O que foi conferido no código (vale para todas as partes)
- **Ordem das abas** só existe em `src/lib/panel-tabs.ts` (`TABS`). A aba padrão é `'now'` por id (`useState<Tab>('now')`, `activeTab`, `openNow`), não por posição. Não há tecla que troque de aba e o config não guarda ordem. O celular tem as abas dele (`phone-logic.ts › NOTE_TABS`): fica de fora.
- **Ids que não mudam:** os das abas (`now`, `queue`, `work`, `device`, `apps`, `chat`), os `PanelTarget` (`shell.ts`) e as páginas usadas por atalhos e links: `'usage'`, `'claude'`, `'modules'`, `'closed'` (link "Chip de uso na faixa") e `'dock'` (Modo). As chaves do config não mudam (`ajustes.test.mjs` confere a lista).
- **O celular reaproveita `ClockCard` e `MascotCard`** (`src/phone/notch-remote.tsx`): `side-cards.tsx` **não pode ser apagado nem mudado**.
- **~30 cenas abrem os Ajustes pelo menu rápido** (botão direito + `clickText('Ajustes')`). Tirar "Ajustes" do menu quebra todas. Isso define a ordem das partes.
- **Testes que leem o código com regex** (cuidado): `abas.test.mjs` (`panel-view.tsx`, `quick-menu.tsx`, `notch.tsx`), `phone.test.mjs`, `touchpad.test.mjs`, `tailscale.test.mjs` (`settings-phone*.tsx`, `settings-view.tsx`), `fino.test.mjs` (`quickMenuWidth`).
- **Medidas:** painel aberto 760 × 310; conteúdo de uma aba ~720 × 242 px; nos Ajustes a página tem ~590 × 242 (coluna de 120 px).
- **Tema:** o notch não tem tema claro (`clampDark`). Onde se diz "claro e escuro", a prévia confere o padrão e mais dois (Minimal e Neon).

## 1. Divisão e ordem

| Parte | Nome | Tam. | Onda |
|---|---|---|---|
| 1 de 5 | Notch › Organização das abas (parte 1 de 5): barra na ordem nova e cartão "Hoje" na Agora | M | 1 |
| 2 de 5 | … (parte 2 de 5): Apps no Modo Dock só com busca e Bandeja | P | 1 |
| 3 de 5 | … (parte 3 de 5): menu rápido enxuto | M | 1 |
| 4 de 5 | … (parte 4 de 5): Ajustes › Aparência | M | 2 |
| 5 de 5 | … (parte 5 de 5): Ajustes › Claude e Celular | M | 2, depois da 4 |

- **Onda 1 (3 worktrees em paralelo).** Juntar **uma por vez, na ordem 3, 1, 2**. `notch.tsx` é mexido pelas três em trechos separados (parte 3: linhas ~89, 232, 402-404 e 746-768; parte 1: props `mood`, `look`, `nekoHint` do `<PanelView>`, ~889-891; parte 2: uma linha logo depois de `keyOsd={keyOsd}`, ~816). `panel-view.tsx` é mexido pelas partes 1 e 2 em trechos separados (a parte 2 **não mexe na linha do destructuring**). `abas.test.mjs`: a parte 1 mexe nas linhas 17-57, a parte 3 na 124. O `git apply -3` deve juntar sem conflito.
- **Onda 2 (em sequência, partindo da main com a onda 1 já juntada).** A parte 4 usa o `openAjustes` que a parte 3 cria e mexe nas mesmas cenas de Ajustes; a parte 5 mexe nos mesmos `settings-pages.ts`, `settings-index.ts`, `settings-view.tsx` e `ajustes.test.mjs` da parte 4.

Arquivos exclusivos: **parte 1** `panel-tabs.ts`, `lib/today.ts` (novo), `today-card.tsx` (novo), `abas-cabem.mjs`, `abas-topo.mjs`, `agora-hoje.*` (novos). **Parte 2** `apps-tab.tsx`, `lib/apps.ts`, `windows-menu.tsx`, `apps-dock.*` (novos). **Parte 3** `quick-menu.tsx`, `quick-menu-card.tsx`, `notch-modes.ts`, `fino.test.mjs`, `tools/preview.mjs`, `barra-atalhos.mjs`, `menu-rapido.*` (novos) e a troca mecânica nas cenas que abrem os Ajustes. **Partes 4 e 5** `settings-*.tsx`, `settings-pages.ts`, `settings-index.ts`, `ajustes.test.mjs` e as cenas de Ajustes.

## 2. Parte 1 de 5: barra na ordem nova e cartão "Hoje" (M)

**O que muda**
1. `src/lib/panel-tabs.ts`: `TABS` = `now, queue, work, device, apps, chat` (Agora, Fila, Trabalho, Controle, Apps, Chat). Atualizar o comentário do topo. `visibleTabs` não muda.
2. `src/lib/today.ts` (novo, funções puras):
   - `todayHeader(now: Date): string`: data curta, ex.: "Ter, 16 dez".
   - `todayEvent(next: CalendarEvent | null, now: Date, agendaOn: boolean)` → `{ tone: 'live' | 'next' | 'none' | 'off', time, title }`. Textos: "agora · Título"; "14:00 · Título"; "Nada mais na agenda hoje"; "Agenda desligada · ligar em Módulos".
   - `agentsSummary(groups: SessionAgents[])` → `{ total, running } | null`; soma **todas** as sessões (usa `runningCount`), null sem subagente.
3. `src/components/today-card.tsx` (novo): `<section data-part="today" className="card …">`, cartão inteiro clicável (`onClick = onAgenda`, `title="Abrir a agenda"`, padrão do `ClaudeCard`). Três linhas fixas: **(a)** "Hoje" + data e a **hora pequena** (11,5 px, `tabular-nums`) à direita; **(b)** linha do evento com tom (esmeralda "agora", azul "próximo", apagado "nada"); **(c)** à esquerda o uso compacto (até 2 `UsageBar` de 26 px com o % de cada uma, `levelColor`, e o `forecastText` da pior janela, truncado; botão que chama `onUsage`; sem leitura "Uso da IA: sem leitura", também clicável; com o módulo Uso desligado a linha não tem uso) e à direita, **só com subagentes**, o chip violeta "N agentes · M rodando" (estilo do `AgentsLine`) que chama `onAgents`. Botões internos usam `e.stopPropagation()`. Props: `{ now: Date; next: CalendarEvent | null; agendaOn: boolean; usage: UsageSource[] | null; agents: { total: number; running: number } | null; onAgenda; onUsage; onAgents? }`.
4. `src/components/panel-view.tsx`, bloco da Agora (linhas ~214-226): a coluna da direita fica com a Mídia (`flex-1`) e o `<TodayCard>` embaixo, em largura inteira, no lugar do `grid-cols-2` com `ClockCard` e `MascotCard`. Ligações: `onAgenda: active.agenda ? setCalendarOpen(true) : openSettings('modules')`; `onUsage: openSettings('usage')`; `onAgents: setAgentsOpen(true)` (só com `active.agents`); `usage: active.usage ? usageState.sources : null`; `agents: active.agents ? agentsSummary(agentGroups) : null`. Tirar os imports de `ClockCard`/`MascotCard` e de `describeLook`; `claudeUsage` continua (o Chat usa). Interface: `nextEvent: CalendarEvent | null` (tipo de `lib/ical`); remover `mood`, `look`, `nekoHint` da interface e do destructuring.
5. `src/components/notch.tsx`: só remover `mood={mood} look={look} nekoHint={nekoHint}` do `<PanelView>`.

**Não pode mudar:** `side-cards.tsx` (o celular usa), `claude-card.tsx`, `AgentsView`, a Agenda, os regex do `abas.test.mjs` sobre `panel-view.tsx` (linhas 82-93) e o `shell.ts`. A tela Agentes fica mais achável pelo chip do "Hoje" (aparece com subagente de qualquer sessão); **não há tela nova**.

**Testes**
- `abas.test.mjs`: ordem esperada `now, queue, work, device, apps, chat`; sem Trabalho: `now, queue, device, apps, chat`; com módulo desligado (linhas 53-56): Chat off → `now, queue, work, device, apps`; Fila off → `now, work, device, apps, chat`; Apps off → `now, queue, work, device, chat`.
- `tools/testes/agora-hoje.test.mjs` (novo): as funções de `today.ts` (os 4 tons, soma de agentes entre sessões, null sem agentes); no código-fonte, `panel-view.tsx` tem `<TodayCard` e não tem `ClockCard` nem `MascotCard`; `side-cards.tsx` ainda exporta os dois; `notch-remote.tsx` ainda importa os dois.

**Cenas**
- `abas-cabem.mjs`: `TABS = ['Agora', 'Fila', 'Controle', 'Apps', 'Chat']`. `abas-topo.mjs`: a linha 83 espera `["now","queue","work","device","apps","chat"]`; o comentário da linha 3 também muda.
- `tools/scenes/agora-hoje.mjs` (nova), M (900×420) e G (782×365), Notch e Dock (no Dock abrir com `button[aria-label="Abrir o painel"]`). Estados: evento futuro, acontecendo, sem evento, Agenda desligada; uso com 2 janelas e sem leitura; com e sem subagentes. Confere: `fitCheck` de `abas-cabem.mjs` (copiar a função) sem CORTE com a Mídia tocando; não existe texto de 24 px de hora nem o cartão do Neko; clicar no "Hoje" abre a Agenda e o Esc volta; a linha do uso abre os Ajustes em Claude › Uso da IA; o chip de agentes abre os Agentes e o Esc volta; tema padrão, Minimal e Neon. PNGs `agora-hoje-{m,g}-{evento,agora,vazio,agenda-off,agentes}.png`.

**Pronto quando** tsc, lint e os testes passam. Na junção: build e prévia de `agora-hoje`, `abas-cabem`, `abas-cabem-cheias` e `abas-topo` sem ERRADO nem CORTE.

## 3. Parte 2 de 5: Apps no Modo Dock (P)

**O que muda**
1. `src/lib/apps.ts`: `appsBody({ docked, searching, canTray })` → `'results' | 'notch' | 'dockTray' | 'dockHint'`.
2. `src/components/apps-tab.tsx`, prop nova `docked?: boolean`:
   - **No Dock e sem busca:** um cartão só, em largura inteira. Com `canTray`: título "Bandeja" com a contagem e o `TrayGrid` (mesmos textos de vazio e de "Lendo a bandeja…"). Sem `canTray` (Linux, host antigo): "Busque um app acima. Os fixados e as janelas abertas ficam no dock." Não aparecem "Fixados", "Janelas abertas" nem as `PaneTab`; `pane` e `onPane` são ignorados.
   - `useTray`: `'full'` no Dock com `canTray` e sem busca.
   - O efeito `actions.watch(true)` sai cedo com `if (docked) return` e ganha `docked` nas dependências (o host não lê as janelas à toa).
   - Ícones no Dock: só os dos resultados. O alfinete nos resultados muda o `title` no Dock: "Fixar no dock" e "Tirar do dock" (é o mesmo `apps.json` do dock).
   - O botão `WindowsMenu` e a busca continuam.
3. `src/components/windows-menu.tsx`: **sai o item "Bandeja do Windows"** (decisão 4). Conferir com `grep` testes e cenas que o citam e ajustar só o necessário.
4. `panel-view.tsx`: `docked: boolean` entra na interface logo depois de `dockApps: DockApp[]`; a linha do `<AppsTab>` recebe `docked={p.docked}`. **Não mexer na linha do destructuring** (a parte 1 muda ela).
5. `notch.tsx`: `<PanelView docked={docked}` numa linha logo depois de `keyOsd={keyOsd}`.

**Não pode mudar:** o Modo Notch fica idêntico (fixados, prévia, Janelas abertas | Bandeja); o launcher (`=`, `>`, `/`); o Esc que limpa a busca.

**Testes:** `tools/testes/apps-dock.test.mjs` (novo): matriz de `appsBody`; no código-fonte, o `if (docked) return` junto do `actions.watch` e o texto "Fixar no dock"; `windows-menu.tsx` sem "Bandeja do Windows".

**Cena:** `tools/scenes/apps-dock.mjs` (nova), Dock, M e G (dados da bandeja: copiar a mensagem `tray` de `dock-bandeja.mjs`). Confere: sem "Fixados" nem "Janelas abertas"; a grade da Bandeja aparece; "calc" mostra os resultados e o alfinete "Fixar no dock"; o Esc limpa a busca; com `caps: { tray: false }` aparece o texto; `shellOpen` com `part: 'tray'` no Dock abre a Bandeja; no Modo Notch ainda aparecem "Fixados" e "Janelas abertas"; `fitCheck` sem CORTE.

**Pronto quando** tsc, lint e o teste passam. Na junção: prévia de `apps-dock` e de `dock-bandeja`.

## 4. Parte 3 de 5: menu rápido enxuto (M, por causa das cenas)

**O que muda**
1. `src/components/quick-menu.tsx`: saem os itens Controle, Ajustes e Gerenciador; saem as props `onNote`, `onSettings`, `onTaskmgr`, `taskmgrCompact` e os ícones `SlidersHorizontal`, `Settings2`, `Activity`. Ordem final: Modo Jogo, Foco, [Outra tela], [Voltar pro centro], [Virar dock/notch], Modo fino (só ícone), Fechar (só ícone).
2. `src/components/quick-menu-card.tsx`: remover `onNote`, `onSettings`, `taskmgrItem`, `taskmgrCompact`, `onTaskmgr`.
3. `src/lib/notch-modes.ts`: `SIZES.menu.w` 522 → **326** (522 − ~96 do "Controle" − 88 do "Ajustes" − 2 espaços de 6); `MENU_MOVED_W` 682 → **486** (326 + 160); apagar `MENU_TASKMGR_W` e `MENU_NARROW_VIEW`; `quickMenuWidth({ multipleScreens, moved, canLayout })` sem `taskmgrItem` e sem `compact`.
4. `notch.tsx`: tirar `MENU_NARROW_VIEW` do import (~89); apagar `canTaskbar` (~232); apagar as linhas ~402-403 e ajustar a ~404; tirar `onNote`, `onSettings`, `taskmgrItem`, `taskmgrCompact` do `<QuickMenuCard>`.
5. `tools/preview.mjs`: novo ajudante `openAjustes()` no `ctx`: lê o `innerWidth`; se existir `button[aria-label="Abrir o painel"]` (dock) clica nele, senão passa o mouse em `(innerWidth/2, 12)` e depois `(innerWidth/2, 60)`; se depois de 700 ms ainda não houver `header button[aria-label="Ajustes"]`, clica em `(innerWidth/2, 12)` (caso "Painel: clicar"); por fim clica na engrenagem.
6. **Cenas:** trocar todo "botão direito + `clickText('Ajustes')`" por `await openAjustes()` (`grep -n "clickText('Ajustes'" tools/scenes/*.mjs`: ~30 ocorrências em ~26 arquivos: ajustes-arrumar, ajustes-cabe, ajustes-modo(-topo), api-local, atalhos (`openPage`), base, os celular*, os dock-*, estilo, modos, n2 a n5, neko, notch-fino, organizar-ajustes, tailscale, tecla-win-numeros, uso-*). Em `base.mjs › ajustes`: manter o print `07-menu`, depois um botão direito de novo para fechar o menu e então `openAjustes`. Em `barra-atalhos.mjs` (linhas ~162-171 e ~230): o Gerenciador **não** está mais no menu; conferir que ele está ausente, remover o teste do clique e manter a conferência de que o menu cabe.

**Não pode mudar:** o clique direito continua alternando o menu (`menus.toggleQuick`); o clique no vazio do menu não abre o painel (`'menu'` está em `NO_AUTO_OPEN`); "Virar dock" continua mandando `notchConfigSave`; o Gerenciador continua no menu do ⊞, na Controle (linha "Windows ↗") e no launcher.

**Testes**
- `fino.test.mjs` (38 = ícone do Modo fino; 120 = largura de "Virar dock" e de "Outra tela"): base 326 + 38; fora do centro (`moved`) 486 + 38; com `canLayout` + 120; 2 telas 326 + 120 + 38, mais 38 por ícone.
- `abas.test.mjs`, linha ~124: trocar por "`quick-menu.tsx` não tem `label="Controle"`, `label="Ajustes"` nem `label="Gerenciador"`".
- `tools/testes/menu-rapido.test.mjs` (novo): ordem dos itens no código-fonte, as larguras e que `notch.tsx` não tem mais `taskmgrItem`.

**Cena:** `tools/scenes/menu-rapido.mjs` (nova): Notch e Dock; 1 e 2 telas (mensagem de telas como em `energia-menu`/`modos`); `moved` true e false; M e G; Linux sem `gameMode`. Confere: `aria-label` na ordem; cada botão dentro do cartão; sobra no máximo 24 px de cada lado; nenhum rótulo cortado (`scrollWidth <= clientWidth`); clique no vazio não abre o painel; novo botão direito fecha e o Esc fecha.

**Pronto quando** tsc, lint e os testes passam. Na junção: a prévia **completa** sem nenhum "botão não achado: Ajustes", e `menu-rapido`, `barra-atalhos` e `modos` sem ERRADO.

## 5. Parte 4 de 5: Ajustes › Aparência (M)

**Estrutura** (Neko como página própria, decisão 1):
```
SETTINGS_PAGES: general · modules(parent general) · mode{label 'Aparência', icon Palette, tabLabel 'Modo'} ·
closed{label 'Indicadores', parent 'mode'} · style{parent 'mode', icon Paintbrush} · neko · dock · keys ·
claude · usage(parent claude) · phone · shortcuts · about
```
Nesta parte a coluna tem 9 itens (Geral, Aparência, Neko, Dock, Teclado, Claude, Celular, Atalhos, Sobre); a parte 5 tira o Atalhos e chega a 8.

**O que muda**
1. `settings-pages.ts`: a ordem acima; `pageTabs(page, hidden = [])` filtra páginas escondidas e devolve `[]` quando sobra uma só; nova `withHiddenChildren(hidden)` (mãe escondida esconde as filhas); comentário "// Faixa" → "// Indicadores". **Nenhum id de página ou de ajuste muda.**
2. `settings-parts.tsx`: `SettingsHiddenContext` (contexto com `SettingsPage[]`) que o `SettingsTabs` lê; os botões das abas ganham `data-settings-tab={tab.id}`.
3. `settings-view.tsx`: provê o contexto com `withHiddenChildren(hidden)` e usa o mesmo `hidden` na busca e no `firstResult`; passa `onNavigate` para `SettingsClosed` e `SettingsStyle`; comentário "11 páginas" → "8".
4. Páginas:
   - `settings-mode.tsx`: `<SettingsTabs page="mode">` no topo do **cartão da direita**, nos dois ramos (no da esquerda os quadros já ocupam a altura). "chips que você escolher em Faixa" → "… em Indicadores".
   - `settings-closed.tsx`: a linha "A faixa e o dock mostram" vira as abas com o texto curto "o que a faixa e o dock mostram" ao lado (`truncate`). A altura não muda.
   - `settings-style.tsx`: primeira linha = abas + espaço + "Personalizado" e "Padrão" (saem da linha "Mesmo estilo"); a linha "Mesmo estilo no dock + Notch/Dock" ganha à direita a chave "Limite do Claude na borda" (`data-setting="style.limit"` igual) e a linha própria dela sai; a nota (dock ou cor escurecida) só aparece quando existe, numa linha de 14 px; sem nota, mostrar "Cores dos humores: Ajustes › Neko" (decisão 3); se não couber em 242 px o cartão rola por dentro (`notch-scroll overflow-y-auto`).
   - `settings-neko.tsx`: "Ajustes › Estilo" → "Ajustes › Aparência › Estilo".
   - `settings-keys.tsx`: `aria-label="Atalhos"` → `"Teclas do notch"` (sem título visível: o cartão já está cheio).
5. `settings-index.ts`: incluir `faixa` nas palavras-chave dos `closed.*` e `modo` nos `mode.*` que ainda não têm (`dockEdge`, `hideTaskbar`, `reserve`); páginas e ids iguais.

**Testes (`ajustes.test.mjs`)**: coluna `['general','mode','neko','dock','keys','claude','phone','shortcuts','about']` e `mode` com o rótulo "Aparência"; `navPages(['dock']).slice(0,3)` = `['general','mode','neko']`; `navOwner('closed')` e `navOwner('style')` = `'mode'`; `pageTabs('style')` = `['mode','closed','style']` com `tabLabel` "Modo"; páginas sem abas `['dock','keys','neko','about']`; `pageTabs` com `hidden` e `withHiddenChildren`; busca: "faixa" acha os `closed.*`, `firstResult('modo')` = `mode.layout`, `firstResult('cor do humor')` = `neko.color`, "estilo" acha os `style.*`.

**Cenas:** `ajustes-cabe.mjs` passa também por cada `[data-settings-tab]` de cada página da coluna (a conferência "menu não rola" continua). Trocar os cliques de coluna `clickText('Faixa' | 'Modo' | 'Estilo', NAV)` por "Aparência" + a aba (`grep -n "clickText('\(Faixa\|Modo\|Estilo\)'" tools/scenes/*.mjs`: organizar-ajustes, estilo, ajustes-modo, ajustes-modo-topo, modos, base `ajustesDinamico`, notch-fino, ajustes-arrumar, uso-ao-vivo e outras). Nova `ajustes-aparencia.mjs`, M e G, Notch e Dock: os 9 itens da coluna em ordem; Aparência com 3 abas, cada uma sem CORTE; a busca "faixa" acende Aparência, aperta a aba Indicadores e acende a linha; "modo fino" leva a `closed.thin`; o link "Chip de uso na faixa" (em Uso da IA) cai em Indicadores; Esc fecha como antes.

**Pronto quando** testes ok; na junção `ajustes-cabe`, `organizar-ajustes`, `estilo`, `ajustes-modo*`, `ajustes-aparencia` e `n4-ajustes` sem ERRADO nem CORTE.

## 6. Parte 5 de 5: Ajustes › Claude e Celular (M)

**O que muda**
1. `settings-pages.ts`: nova página `'phoneRemote'` (`label 'Tela'`, `icon MonitorSmartphone`, `parent 'phone'`); `phone` com `tabLabel 'Conexão'`; `shortcuts` com `parent 'phone'` (ordem: phone, phoneRemote, shortcuts); o id `'general.sound'` vira **`'claude.sound'`** e vai para o bloco Claude (esse id não é guardado em lugar nenhum, só no DOM e no índice). Coluna final com 8 itens: Geral, Aparência, Neko, Dock, Teclado, Claude, Celular, Sobre.
2. `settings-index.ts`: `'claude.sound'` na página `claude`; `phone.screen`, `phone.control`, `phone.touchpad` e `phone.mirror` na página `phoneRemote`, **sem `fallback`** (as linhas sempre aparecem, no máximo apagadas; o teste exige fallback na mesma página); `usage.statusLine` fica (é fallback de `usage.autoRefresh`).
3. `settings-view.tsx`: `phoneRemote` escondida sem `useCan('phone')`; renderiza `<SettingsPhoneRemote>`; passa `onNavigate` para Celular, Atalhos e Tela e `usage` para `SettingsClaude`; manter literalmente `useCan('phone') || canTailscale` (o teste do Tailscale confere o texto).
4. **Celular:** `settings-phone.tsx` (aba Conexão): tirar `SettingsPhoneScreen`, `Touchpad` e `Mirror` e pôr `<SettingsTabs page="phone">` no topo do cartão da esquerda; manter `useCan('tailscale')`, `!canPhone` e `phone: { ...settings.phone, enabled: !enabled }` (os testes conferem). Novo `settings-phone-remote.tsx` (`SettingsPhoneRemote`, aba Tela) com dois cartões: à esquerda as abas + `SettingsPhoneScreen` (ver e controlar a tela); à direita `SettingsPhoneTouchpad` e `SettingsPhoneMirror` com o `viewers` vindo do `usePhone()`. Os arquivos dos três blocos não mudam (os testes leem o conteúdo). `settings-shortcuts.tsx`: abas no topo do cartão da esquerda (190 px); se não couberem, no da direita.
5. **Claude:** `settings-general.tsx`: sai "Som do Claude". `settings-claude.tsx`: "Som do Claude" entra como `OptionRow compact` (`settingId="claude.sound"`) no grupo de baixo, antes de "Responder no Claude Desktop" e "Oferecer a fila". `integration-card.tsx`: `StatusRow` ganha `action?: ReactNode`; a linha "Status line" recebe o botão Instalar/Remover (`usage.install`, pequeno, `h-[18px]`). `settings-usage.tsx`: o bloco da status line (linhas ~194-219) vira `SettingsLink` com `data-setting="usage.statusLine"`, "Status line do Claude Code", `detail = view.title`, que leva a Claude e acende `claude.statusLine` (o "Remover" não se perde); o `UsageDiagnosis` continua com o instalar dele.

**Não pode mudar:** o `phoneWatch` manda `on`/`off` ao montar e desmontar a Conexão (trocar para Tela cancela o QR aberto, igual a sair da página hoje); os textos do celular que dizem "Ajustes › Celular" continuam valendo; `TAILSCALE_PHONE_WARNING` e a chave do Tailscale ficam na Conexão.

**Testes:** `ajustes.test.mjs`: coluna com 8 itens; `pageTabs('phone')` = `['phone','phoneRemote','shortcuts']` com `tabLabel` "Conexão"; com `hidden ['shortcuts']` = `['phone','phoneRemote']`; com `['phoneRemote','shortcuts']` = `[]`; `withHiddenChildren(['phone'])` esconde as duas filhas; a lista de `general.*` sem o som; `firstResult('som do claude')` = `claude.sound`. `phone.test.mjs`, `touchpad.test.mjs` e `tailscale.test.mjs` devem passar sem mudança (se quebrar, ajustar só o caminho da página). `uso-ao-vivo.test.mjs`: o fallback continua `usage.statusLine`.

**Cenas:** em `celular.mjs`, `celular-tela.mjs`, `celular-touchpad.mjs` e `celular-notch.mjs`, depois de Celular clicar na aba "Tela" antes de procurar as chaves; em `atalhos.mjs › openPage('Atalhos')`: Celular e depois a aba Atalhos; em `organizar-ajustes.mjs` (~128): Geral sem `general.sound`; nas `uso-*.mjs`: a linha da status line agora é link. Nova `ajustes-claude-celular.mjs`: Claude cabe com o som; "Remover" na Integração; o link do Uso leva à Integração; Celular com e sem ponte (só Tailscale: sem abas); sem `shortcuts` a aba Atalhos some; a busca "touchpad" abre a aba Tela; M, G, Notch e Dock.

## 7. Riscos
- **Config guardado:** nenhuma chave muda. Nas partes 4 e 5 o teste das chaves (`ajustes.test.mjs`, ~138-142) continua igual.
- **Links diretos e busca:** os ids de página antigos valem; só nasce `phoneRemote`. O único id de ajuste renomeado (`general.sound` → `claude.sound`) não é usado fora dos Ajustes. A busca passa a esconder as filhas de mães escondidas (`withHiddenChildren`).
- **Altura das páginas:** o Estilo tem ~5 px de folga hoje; sem a prévia a executora não vê: regra de rolar dentro do cartão.
- **Menu rápido:** as larguras 326/486 são estimativa; a cena `menu-rapido` mede e a orquestradora ajusta poucos px na junção.
- **Cenas:** a parte 3 mexe em ~30 cenas sem rodar; o ajudante cobre Notch, Dock e "Painel: clicar". A primeira prévia completa na junção é a prova.
- **Celular e PWA:** `side-cards.tsx`, `NoteTab` e o espelho não mudam.
- **Linux:** mesma interface. Sem `tray` as Apps no Dock mostram o texto; sem `phone` o Celular e as filhas somem; sem `gameMode` o menu fica mais curto. A cena `linux` entra na prévia da junção.
- **`CONTRATOS.md`:** nada muda; alguns textos descritivos ("Ajustes › Modo", "Ajustes › Fechado", "Ajustes › Celular › 'Deixar o celular ver a tela'") ficam um pouco velhos: ajuste só de texto numa faxina, fora destas fases.
- **Nenhuma parte precisa mexer no host.**

## 8. Junção (orquestradora) e teste no notch real
**Junção:** ler o `git diff --stat`; abrir só os trechos de `notch.tsx`, `panel-view.tsx`, `notch-modes.ts`, `settings-pages.ts` e `settings-view.tsx`; conferir com `git ls-files --eol` que nenhum arquivo foi convertido inteiro; rodar tsc, lint, `node --test tools/testes/*.test.mjs`, `npm run build` e a prévia (completa depois da parte 3; nas outras, as cenas de cada seção).

**Roteiro do Gustavo** (uma rodada depois da onda 1 e outra depois da onda 2):
1. A barra mostra Agora, Fila, (Trabalho), Controle, Apps, Chat, e a Agora continua sendo a primeira ao abrir.
2. Na Agora: Mídia em cima e o "Hoje" embaixo. Clicar abre a Agenda e o Esc volta. A linha do uso abre os Ajustes. Com subagente rodando, o chip abre os Agentes.
3. No Modo Dock a aba Apps tem só a busca e a Bandeja; fixar um app aparece no dock. No Modo Notch nada muda.
4. O menu rápido no Notch e no Dock, com o AOC ligado ("Outra tela"): nada cortado, sem sobra larga. A engrenagem e o Win+A continuam abrindo.
5. Ajustes: 8 itens na coluna; Aparência com as abas Modo, Indicadores e Estilo; Celular com Conexão, Tela e Atalhos; Claude com o Som; a busca por "faixa", "som" e "touchpad" leva ao lugar certo.
