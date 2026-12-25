# Central › Organização (aba Note → "Controle" e barra de abas)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

Plano de 15/12/2026 (planejador Opus, esforço alto; base: main `0af6502`). Pedido do Gustavo: "essa central de controle está meio conturbada, meio desorganizada, dava pra deixar mais foda; tanto isso quanto as abas de cima, mais organizada e fácil de usar".

> **Revisão de 15/12 (noite): ninguém sai da tela por enquanto.** O Gustavo decidiu deixar Modo avião, Projetar, Captura de tela e Gerenciador de Tarefas como estavam e tornar a disposição e a ação de cada botão configuráveis mais tarde (`docs/ideias-para-depois.md` §5). **O item 4 e o item 5 da §0 abaixo estão revogados** (ficam só como histórico). O que vale agora:
> - fileira "Conexões" com **Avião, Hotspot, Projetar, Tailscale e VPN** (ordem de `quickPillIds`), 3 colunas, duas fileiras de 30 px: Avião | Hotspot │› | Projetar › e Tailscale | VPN ›;
> - linha "abre no Windows" do cartão Sistema: **Config ↗, Gerenciador ↗, Captura ↗, Bloquear, Avell ↗** (5 células); `toolRows` devolve `taskmgr` e `snip`;
> - o botão Segundo plano continua na linha de telas do notch;
> - a devolução de Avião e Projetar é a **parte 1b** (§6), em sessão separada da parte 2.

## 0. Decisões do Gustavo (15/12, valem sobre o resto)
1. **Direção B** ("Controles | Sistema"), feita em 3 partes.
2. **Aba "Note" vira "Controle"** (mesmo nome do celular). O id interno continua `device`; Win+A, `notch.open`, `shellOpen part=device` e os ids do launcher não mudam.
3. **A aba "Agentes" vira uma tela dentro da "Agora"** (barra fixa, no máximo 6 abas, "Trabalho" sempre com o nome inteiro).
4. ~~**Saem da tela**: Modo avião, Projetar, Captura de tela e Gerenciador de Tarefas.~~ **Revogado em 15/12 (noite): ficam** (ver o aviso no topo). O que está abaixo, até o item 5, é histórico.
   - Só a **interface** sai. Host, contratos e mensagens ficam como estão (nada de limpar o host nesta frente).
   - `> Gerenciador de tarefas` e `> Recortar a tela` **continuam no launcher** (`windows.taskmgr`, `windows.snip`) e no menu rápido.
   - **Modo avião e Projetar não têm comando no launcher**: ficam só pelo Windows (central de ações e Win+P). Se ele sentir falta, a gente cria `> Modo avião` e `> Projetar` depois.
   - O botão **Segundo plano** hoje mora dentro do laço dos atalhos, ao lado do Gerenciador (`device-panel.tsx`, `sc.target === 'taskmgr' && canBackground`). Ele **continua**: tirar o Gerenciador não pode levar o Segundo plano junto.
5. O que sobrou na fileira "Conexões": **Hotspot, Tailscale, VPN** (uma fileira só, 3 colunas). A folga que sobra na esquerda (~50 px) fica livre.

## 1. Diagnóstico (com números)
- **Medidas:** o painel é 760 × 310 px de CSS nas duas máquinas (`lib/notch-modes.ts` › `open`); P/M/G só mudam o zoom. Corpo útil 720 × 246, em `grid-cols-[1.2fr_1fr]`: cartão esquerdo ~386 px (358 úteis), direito ~322 px (294 úteis), os dois com 226 px úteis de altura.
- **Cartão esquerdo (`device-panel.tsx` › `ControlsCard` + `quick-toggles.tsx`):** 220 de 226 px (97% cheio). Por isso a seção de VPN não coube na tela Rede e as folhas abrem para cima, por fora do cartão.
- **13 controles em 8 formatos:** slider sem botão (Brilho); slider com botão redondo `SlidersHorizontal` (Volume → Som); bloco de 44 px com seta dividida `›` (Wi-Fi, Bluetooth); bloco de 44 px com seta dividida `Settings2` (Modo Jogo); pílula de 28 px só liga/desliga (Avião, Tailscale); pílula com seta dividida `˄` que abre popover (Hotspot); pílula que **parece interruptor mas abre menu** (Projetar nunca acende; VPN acende e não liga nada); segmentado (Energia).
- **Quatro ícones para "mais detalhes"** (›, ⚙, ˄, ≡) e **dois destinos** (tela inteira: Rede, Bluetooth, Som, Modo Jogo; popover: Hotspot, Projetar, VPN, confirmação do Tailscale).
- **Colunas desalinhadas:** blocos em 3 colunas iguais (~114 px); a fileira Avião/Hotspot/Projetar usa `1fr 1.35fr 1.15fr`; Tailscale/VPN usam `col-span-2` + `col-span-1`.
- **Folhas cobrem os sliders:** `POPOVER` abre em `bottom: calc(100% + 6px)`, `z-30`, com 236 px (Hotspot), 170 (Projetar), 250 (VPN), ou a fileira inteira (Tailscale). No print do ThinkPad a folha de VPN cobre o valor do Brilho, o Volume, o Bluetooth e o Modo Jogo.
- **Esc inconsistente:** nas folhas fecha só a folha; nas 8 telas (Som, Rede, Bluetooth, Modo Jogo, Docker, Segundo plano, Impressora, Celular) nenhuma trata Esc, então ele **fecha o notch inteiro** (`use-panel-close.ts`). Cada tela repete o próprio cabeçalho "‹ Nome".
- **Cartão direito (`SystemCard`):** no ThinkPad são 3 linhas de ~16 px espalhadas por `justify-around` em ~184 px (~74% de ar); no Avell, 5 linhas. A fileira de **9 a 10 ícones sem rótulo** (ThinkPad: 9 de ~28 px; Avell: 10 de ~25 px) mistura 1 troca de teclado, 5 que abrem algo no Windows (Configurações, Gerenciador, Captura, Bloquear, app da Avell) e 4 telas do notch (Segundo plano, Docker, Impressora, Celular), na ordem intercalada. Só o `title` diz o que cada um faz.
- **Hierarquia:** o cartão de leitura (CPU/RAM) leva 45% da largura e sobra ar; os controles, mais usados, ficam a 97% da altura. A energia, que mexe em CPU e GPU, fica longe dos números de CPU e GPU.
- **Abas (`lib/panel-tabs.ts`, `panel-view.tsx`, `notch.tsx:390`):** até 7. Com 7, o código corta "Trabalho" para "Trab." (`panel-view.tsx:141`, `tabs.length > 6`). A barra **pula** quando um subagente começa ou termina (a aba Agentes só existe com subagente; Fila, Note e Apps andam ~28 px). "Note" no notch é "Controle" no celular (`phone/phone-logic.ts` › `NOTE_TABS`).

| Aba | O que tem hoje | Quando aparece |
| :--- | :--- | :--- |
| Agora | cartão do Claude (sessões, pedidos, limite, linha "N agentes"), mídia, relógio (abre a Agenda), Neko | sempre |
| Chat | conversa com o Claude com o contexto do dia + coluna "Hoje" | módulo Chat |
| Trabalho | tickets com build, container e status | módulo + config da máquina (ThinkPad) |
| Fila | prompts para mandar ao Claude depois (contador no rótulo) | módulo Fila |
| Note | controles + 8 telas | sempre |
| Apps | busca (`=`, `>`, `/`), fixados, janelas \| Bandeja | módulo Apps |
| Agentes | subagentes por sessão | módulo + só quando existe algum subagente |

- **Atalhos que existem hoje**, todos por id e nunca pelo rótulo: Win e Win+S → `apps`, Win+N → `notices`, **Win+A → `device`**, Win+B → `tray`, Win+Tab → `windows` (`host/winkey.ps1`); API `notch.open` (`apps|notices|device|tray`); comandos `> Fila / Agentes / Agenda / Impressora / Avisos / Ajustes` (`lib/launcher.ts`); bolinha de agentes no notch fechado (`closed-pill.tsx`, alvo `agents`).
- **Tema:** o notch não tem tema claro; os estilos (Padrão, Grafite, Meia-noite, Ameixa, Floresta, Minimal, Neon) são todos escuros. Conferir em **Padrão e Floresta**. Não se cria tema claro.
- **Celular:** a aba Controle do PWA usa o **mesmo `NoteTab`/`DevicePanel`** em uma coluna (`phone/notch-remote.tsx`). Lá `quickSettings`, `tailscale`, `vpn`, `background`, `phone` e `btPair` vêm `off` (`lib/remote.ts` › `REMOTE_CAPS`) e os atalhos ficam só em "Bloquear o note". O que mudar no `DevicePanel` aparece também no celular.

## 2. Regra comum (partes 1 e 2)
1. **Três tipos de botão, identificados pela seta:** sem seta = só liga/desliga; com divisória `│›` = o corpo liga/desliga e a seta abre o detalhe; `›` dentro da pílula, sem divisória = a pílula inteira abre (VPN). **Acender sempre quer dizer "está ligado"**, nunca "clicável".
2. Ícone de detalhe **sempre `ChevronRight`**, num segmento de 28 px com `border-l`. Saem `ChevronUp`, `Settings2` e `SlidersHorizontal`.
3. **Dois tamanhos só:** bloco de 44 px (`rounded-2xl`) e pílula de 30 px (`rounded-full`), em **3 colunas iguais** (as colunas se alinham de uma fileira para outra).
4. **As folhas abrem na coluna da direita**, por cima do cartão Sistema, com o `PanelSheet` (‹, título, Esc). Nunca cobrem os sliders nem os botões. Fecham com ‹, Esc, o mesmo botão, outra folha ou tela, ou ao trocar de aba.
5. **Esc nas telas volta para a principal**; o segundo Esc fecha o notch. Com um campo de texto em foco, o campo cuida (`wifi-join-form` já faz isso).

## 3. Direção B (a escolhida)
```
 Agora  Chat  Trabalho  Fila  [Controle]  Apps           sem ▬▬ 44%  🔔  ⚙
┌──────────────────────────────────────────┐ ┌────────────────────────────┐
│ ☀ [Brilho ████████████████████ 100%]     │ │ ENERGIA            Trocando…│
│ 🔊 [Volume ████████████─────── 66%] [›]   │ │ (Eficiência|Equilíbrio|Turbo)│
│                                          │ │ CPU        99% RAM  23,6/31│
│ [📶 Wi-Fi    │›][✱ Bluetooth│›][🎮 Jogo │›]│ │ ██████████──    ████████── │
│ [ SATIG 2.4G ][ Desligado   ][ Desligado ]│ │ GPU 12%·45°  VRAM  2,1/8 GB│
│ CONEXÕES                                  │ │ Bateria 100%⏚  🖱 Mouse 72% │
│ [⌂ Hotspot │›][⛓ Tailscale][🛡 VPN FortiClient ›] │ │ [☑ ][▣ ][🖨•][📱 ][⌨ ]     │
│                                          │ │ 2º plano Docker Impres. Celular ABNT│
│                                          │ │ [⚙ ][🔒 ][⚡ ]              │
│                                          │ │ Config↗ Bloquear Avell↗    │
└──────────────────────────────────────────┘ └────────────────────────────┘
```
- **Esquerda = o que liga e desliga:** sliders, 3 blocos, "Conexões" em uma fileira (Hotspot, Tailscale, VPN). Altura: 62 + 10 + 44 + 10 + 18 + 30 = **174 de 226 px** (sobra ~50 px livres).
- **Direita = Sistema:** Energia/Modo Avell em cima (legenda e "Trocando…"), números em 2 colunas (os acessórios ocupam as células livres), **ferramentas com nome** em grade de 5 colunas: linha 1 = telas do notch + teclado, linha 2 = o que abre no Windows (↗). Altura no Avell ~190 a 215 de 226; no ThinkPad menos.
- **Prós:** cada ícone tem nome; liga/desliga separado de atalhos; energia ao lado de CPU e GPU; folga real na esquerda; nenhum toque a mais. **Contras:** a energia muda de lugar; Avell com 2 ou mais acessórios pode passar de 226 px (o cartão rola só nesse caso); célula de ~55 px aperta "Impressora".
- **Toques (iguais a hoje):** volume de um app, trocar de Wi-Fi, senha do hotspot: 3; Segundo plano, Docker: 2 (agora com nome à vista).

## 4. Abas do topo
1. **Agentes vira uma tela dentro da Agora**, como a Agenda. Abre: pela linha "N agentes" do cartão do Claude (`claude-card.tsx` › `AgentsLine`, já existe); pela bolinha do notch fechado (`closed-pill.tsx`, alvo `agents`); por `> Agentes`. Tem ‹ e Esc. O `AgentsTab` fica igual, só muda onde é montado.
2. **"Trabalho" sempre com nome inteiro** (sai o "Trab.").
3. **"Note" → "Controle"** (id `device` fica).
4. **Ordem:** Agora · Chat · Trabalho · Fila · Controle · Apps.
5. **Atalhos** (Win+A, Win/Win+S, Win+B, Win+N, Win+Tab, `notch.open`, comandos `>`) usam ids e continuam valendo sem migração. Só muda `panelView('agents')` → `{ tab: 'now', agents: true }`.
6. `data-tab={id}` nos botões da barra (as cenas deixam de depender do rótulo).
7. **Fica de fora** (só se ele pedir): juntar Chat, Fila e Agentes numa aba "Claude".

## 5. Onde entram as VPNs (contrato com a outra frente)
Outra frente (`docs/planos/vpns.md` e o plano da tela de VPNs, em escrita) vai desenhar uma **tela própria de VPNs** com todas as conexões e ligar/desligar.
- A pílula **VPN** fica na grade "Conexões", **3ª coluna** (depois de Hotspot e Tailscale). Mantém `data-part="vpn-toggle"`, `title="VPN: …"` e `label="VPN"`, e acende quando alguma está ligada.
- A pílula inteira abre e **nunca desliga direto**. Leva o `›` dentro, sem divisória.
- **Contrato da interface:** a parte 1 cria a prop `onOpenVpn?: () => void` em `DevicePanel` e `QuickToggles`. Sem a prop, a pílula abre a folha atual (`VpnList` compacta) na coluna da direita. Com a prop, abre a tela de VPNs.
- A fase da tela de VPNs mexe só em `note-tab.tsx` (`NoteView` ganha `'vpn'`, a rota e o `onOpenVpn` passado ao `DevicePanel`), `components/vpn-view.tsx` (novo) e os arquivos de VPN dela. Não mexe na grade nem no `quick-toggles.tsx`, salvo para apagar a folha de VPN quando a tela existir.
- No celular a pílula não existe (`vpn: 'off'`).

## 6. Partes
Ordem: **parte 1 ∥ parte 3** → **parte 2 ∥ tela de VPNs**. Na junção entra a 1 antes da 3. A parte 2 e a tela de VPNs só começam depois da parte 1 juntada (dividem `device-panel.tsx`, `quick-toggles.tsx` e `note-tab.tsx`). Nenhuma mexe no host nem em contratos de mensagem.

### Central › Organização (parte 1 de 3): uma regra só para os botões (M, só interface, `PREVIEW_SLOT=110`)
**Objetivo:** a regra comum da §2 no cartão esquerdo, folhas na coluna da direita, Esc nas telas e a saída de Modo avião e Projetar da tela.
**Fora:** cartão direito (só ganha o "suporte" da folha), mudar a energia de lugar, abas, telas de detalhe por dentro, host.

**Arquivos (exclusivos da parte 1), em `notch2/ui/`:**
- `src/components/device-panel.tsx` (`Tile`/`SplitButton` com `›`, botão do volume com `›`, `DevicePanel` com o suporte da folha e `onOpenVpn`)
- `src/components/quick-toggles.tsx` (`Pill` de 30 px com segmento, `grid-cols-3` sem `col-span`, folhas por portal; **sem Avião e sem Projetar**)
- `src/components/quick-sheets.tsx` (novo: conteúdo das folhas Hotspot, VPN e a confirmação do Tailscale)
- `src/components/note-tab.tsx` (Esc volta)
- `src/hooks/use-esc-back.ts` (novo)
- `src/lib/central.ts` (novo, puro: `quickPillIds({ quick, tailscale, vpn })` devolvendo `hotspot`, `tailscale`, `vpn` na ordem e filtrados pelas capacidades)
- testes: `tools/testes/central.test.mjs` (novo), `config-rapidas.test.mjs`, `tailscale.test.mjs`, `vpn.test.mjs` (as asserções por regex sobre `col-span`, `narrow`, `{canQuick && <QuickToggles />}`, Avião e Projetar deixam de valer: trocar pelas invariantes novas, sem só apagar)
- cenas: `tools/scenes/central.mjs` (nova) e os seletores das folhas em `config-rapidas.mjs`, `vpn.mjs` (`readTs`/`col-span`) e `tailscale.mjs`; tirar as checagens de Avião e Projetar.

**Contratos (interface):** `DevicePanel` e `QuickToggles` ganham `onOpenVpn?: () => void`; `QuickToggles` ganha `sheetHost: HTMLElement | null`. Mensagens ao host: nenhuma nova. `quickWatch`, `tailscaleWatch` e `vpnWatch` continuam como hoje.

**Passos:**
1. `lib/central.ts` com a ordem das pílulas (Hotspot, Tailscale, VPN), filtrada pelas capacidades.
2. Tirar a pílula de **Modo avião** e a de **Projetar** (e a folha/menu de Projetar) do `QuickToggles`. Conferir com `grep` o que mais usa `DISPLAY_MODES`, o estado do avião e as mensagens correspondentes; **o que for do host e dos contratos fica**; código de interface que ficar sem uso sai, e a entrega lista o que ficou sem uso no host.
3. `Pill`: h-7,5 (30 px), `rounded-full`, prop `detail` opcional e `onDetail` opcional (segmento de 28 px com `border-l` e `ChevronRight`). O corpo é o 1º `button` filho do invólucro `data-part`; as cenas usam `> button`. A VPN usa `opensSheet`: `›` dentro, sem `aria-pressed`, com `aria-haspopup`/`aria-expanded`.
4. Grade `grid-cols-3 gap-2`, igual à dos blocos. Saem o `1fr 1.35fr 1.15fr` e os `col-span`.
5. `DevicePanel` (só no PC, `!remote`): a coluna da direita vira `relative`, com um `div` suporte `absolute inset-0 z-20` vazio por cima do `SystemCard`. `QuickToggles` desenha a folha nele com `createPortal`, envolvida pelo `PanelSheet` (título "Zona Wi-Fi", "VPNs" ou "Desligar o Tailscale").
   - Manter `role="dialog"` + `aria-label="Hotspot"`/`"VPNs"`, `role="alertdialog"` no Tailscale e `data-part="hotspot-password"`.
   - Sai o fechamento por clique fora (o portal não está dentro do `rootRef`). Fecha com ‹, Esc (o `PanelSheet` já trata), o mesmo botão, outra folha, ou ao desmontar.
   - A senha do hotspot continua com `REVEAL_MS` e `clearPassword` ao fechar.
6. Blocos: Wi-Fi, Bluetooth e Modo Jogo com o mesmo `SplitButton` `›`. O `title` "Configurar o Modo Jogo" fica. O botão ao lado do volume vira `›` com o mesmo `title` "Som: saída, microfone e apps".
7. `use-esc-back.ts`: `keydown` em captura. Se o foco está em `input`, `textarea`, `select` ou `[contenteditable]`, não faz nada; senão `stopImmediatePropagation` e `onBack`. `NoteTab` usa o hook quando `view !== 'main'`. Mesmo padrão do `PanelSheet`.
8. Prop `onOpenVpn`: se vier, a pílula VPN chama ela; senão abre a folha "VPNs".
9. Textos preservados (as cenas e o celular dependem deles): `title` "Wi-Fi: …", "Bluetooth: aparelhos pareados e bateria", "Rede: cabo, Wi-Fi, ping e Tailscale", "Som: saída, microfone e apps", "Configurar o Modo Jogo", "Modo Jogo: …"; os `data-part` `quick-toggles`, `tailscale-toggle` e `vpn-toggle`.

**Testes que o executor roda:** `npx tsc -b --noEmit`, `npm run lint`, `node --test tools/testes/*.test.mjs` (hoje 767; estimo ~775, com +8 em `central.test.mjs`: ordem e filtro das pílulas por capacidade; grade sem `col-span`; `ChevronUp`, `Settings2` e `SlidersHorizontal` fora do `device-panel` e das pílulas; `createPortal` + `PanelSheet` em `quick-toggles`; `useEscBack` no `note-tab`; `title` preservados; Avião e Projetar fora da tela).

**Prévia (orquestradora, na junção), M e G, temas Padrão e Floresta:** cenas existentes `note`, `modoJogo`, `config-rapidas`, `config-rapidas-uma-tela`, `config-rapidas-linux`, `tailscale-rapidas`, `vpn-pilula`, `vpn-folha`, `vpn-vazio`, `abas-cabem-telas`, `abas-cabem`, `celular-notch-note`, `linuxNote`; cenas novas: `central-folhas` (cada folha abre na coluna da direita e o retângulo do slider de Brilho e o do bloco Wi-Fi **não** cruzam o da folha), `central-esc` (na tela Rede, Esc volta e o notch continua aberto; o 2º Esc fecha; com o campo de senha em foco, Esc volta só para a lista), `central-grade` (as bordas x das 3 colunas são iguais nas fileiras de blocos e de pílulas, ±1 px).

**Roteiro no notch real (orquestradora):** Hotspot (ligar pelo corpo, abrir a folha pela `›`, ver que Brilho e Volume continuam à mostra, Mostrar senha e conferir que some em 20 s); VPN abre a lista na direita; Tailscale com o celular ligado (a confirmação aparece na direita); em Rede, Som e Bluetooth, Esc volta e o 2º Esc fecha; nos dois notes (ThinkPad sem Avell e Avell com Modo Avell).

### Central › Organização (parte 1b): devolver Modo avião e Projetar (P/M, só interface, `PREVIEW_SLOT=113`, depois da parte 1)
**Objetivo:** desfazer só a saída de Modo avião e Projetar da fileira "Conexões" (a parte 1 os tirou), já dentro da regra nova (pílulas de 30 px em 3 colunas, folhas na coluna da direita).
**Fora:** o cartão Sistema (parte 2, outra sessão em `device-panel.tsx`), abas, host e contratos (nada mudou lá).

**Arquivos:** `src/components/quick-toggles.tsx`, `src/components/quick-sheets.tsx` (folha do Projetar), `src/hooks/use-quick-settings.ts` (volta `setAirplane` e `project`), `src/lib/quick-settings.ts` (voltam `withAirplane`, `withDisplayBusy`, `displayLabel`, `DISPLAY_UNAVAILABLE`; `DISPLAY_MODES` volta com os rótulos), `src/lib/central.ts` (só `quickPillIds`: ordem `airplane, hotspot, display, tailscale, vpn`), testes e cenas que a parte 1 trocou (`config-rapidas`, `tailscale`, `vpn`, `central`). O código de antes da parte 1 está em `git show 5e256d4:<arquivo>`: use como ponto de partida, adaptando à pílula e à folha novas.

**Passos:**
1. `quickPillIds` devolve `airplane`, `hotspot`, `display`, `tailscale`, `vpn`, cada um só com o que a máquina tem (`quickSettings` para os três primeiros, como antes).
2. **Modo avião:** pílula só liga/desliga, sem seta, como antes (estado `quick.airplane`, ocupado enquanto muda).
3. **Projetar:** pílula com `›` dentro (a pílula inteira abre, nunca acende), a folha **"Projetar"** abre na coluna da direita pelo `PanelSheet` (`role="menu"`, os modos de `DISPLAY_MODES`, com o atual marcado, ocupado e indisponível como antes); o detalhe da pílula mostra o modo atual.
4. A grade fica `grid-cols-3`: Avião | Hotspot │› | Projetar › na 1ª fileira e Tailscale | VPN › na 2ª. Altura do cartão esquerdo: ~212 de 226 px, conferir que nada passa do cartão.
5. Recolocar nos testes e nas cenas o que a parte 1 tirou (Avião, Projetar, "uma tela só" na cena `config-rapidas-uma-tela`), adaptado às invariantes novas; sem apagar checagem.
6. Cenas novas ou ajustadas em `central.mjs` (`central-grade`: as bordas das 3 colunas iguais nas duas fileiras de pílulas; `central-folhas`: a folha do Projetar abre na direita sem cruzar o slider de Brilho nem o bloco Wi-Fi).

**Testes que o executor roda:** `npx tsc -b --noEmit`, `npm run lint`, `node --test tools/testes/*.test.mjs`.

### Central › Organização (parte 2 de 3): cartão Sistema com nome em tudo (M, só interface, `PREVIEW_SLOT=111`, depois da parte 1)
**Objetivo:** o cartão direito da B (energia em cima, números em 2 colunas, ferramentas com nome) e a legenda "Conexões" na esquerda.
**Fora:** abrir telas novas, mudar o que cada ferramenta faz, clique em CPU/RAM.

**Arquivos (`notch2/ui/`):** `src/components/device-panel.tsx` (`SystemCard`, `Segmented` mudando de cartão, `Stat` em célula, grade de ferramentas), `src/components/accessories.tsx` (variante `cell` compacta), `src/lib/central.ts` (`toolRows(...)`), `tools/testes/central.test.mjs`, `tools/scenes/central.mjs`.

**Contrato puro:** `toolRows({ remote, hasAvell, canAvell, canBackground, docker, printer, phone, keyboard }) → { notch: ToolId[]; windows: ToolId[] }`.
- `notch` = `background`, `docker`, `printer`, `phone`, `keyboard`.
- `windows` = `settings`, `lock`, `avell` (**sem** `taskmgr` e `snip`, decisão do Gustavo).
- No celular: `notch` = `docker`, `printer`; `windows` = `lock`.
- A mesma filtragem de hoje, só reordenada e sem os dois que saíram. **O Segundo plano continua** (`canBackground`).

**Passos:**
1. `toolRows` e os testes: ordem; celular só com Bloquear, Docker e Impressora; Avell só com `hasAvell && canAvell`; teclado fora do celular e sem layouts; Segundo plano só com `background`; `taskmgr` e `snip` nunca aparecem.
2. Grade de ferramentas: `grid-cols-5`, célula com 36 px de altura (ícone de 15 px e rótulo de 10 px embaixo, `truncate`). Rótulos: "2º plano", "Docker", "Impressora", "Celular", o layout do teclado ("ABNT"/"US"), "Config. ↗", "Bloquear", "Avell ↗". Os `title` atuais ficam iguais, assim como os pontos da impressora e do celular e o `data-phone-open`.
3. `Segmented` sai do `ControlsCard` e vai para o topo do `SystemCard`. A legenda ("Energia" / "Modo Avell") e o "Trocando…" ficam numa linha de 14 px acima. A regra de quando aparece fica a mesma (`hasPower || powerMode !== null`; Avell com `canAvell`).
4. Números: `grid-cols-2 gap-x-3 gap-y-2`. A célula tem uma linha (ícone, nome, valor) e uma barra de 3 px. Bateria mostra "100%" com ícone de tomada ou raio; o "na tomada" vai para o `title`. Os acessórios ocupam as células livres com `AccessoryRow` `cell`. Sai o `justify-around`.
5. Esquerda: legenda "Conexões" (10 px, `text-white/40`) acima das pílulas, só quando há alguma. No celular não aparece.
6. Se no Avell com 2 ou mais acessórios a altura passar de 226 px, o cartão rola (`card-scroll` já existe). Registrar o caso na entrega.
7. **Variante A** (só se o Gustavo mudar de ideia): energia na esquerda; na direita, números em 1 coluna e duas fileiras de ícones com coluna de rótulo. Mesmos arquivos, mesmo `toolRows`.

**Testes:** tsc, lint, `node --test` com +7 de `toolRows`. A cena `central.mjs` ganha `central-avell` (avell, gpu, docker, impressora, celular, 2 acessórios: nada passa do cartão sem rolagem e os rótulos não cortam no PNG), `central-thinkpad` (sem avell, sem gpu) e `central-minimo` (Linux: sem energia e sem pílulas).
**Prévia (orquestradora), M e G:** as da parte 1 + `ai` (`sem-docker`, `sem-avell`), `impressora`, `celular-area-pc`, `celular-envio-pc`, `celular-notch-note` (390 px: coluna única; Docker, Impressora e Bloquear com nome), `som-medidor`, `parear-bluetooth`, `42-note-bateria`, `g1-note-sem-avell`.
**Roteiro real:** Avell: Office, Balance e Turbo pelo segmentado novo, com "Trocando…"; cada ferramenta abre o mesmo destino de hoje (as com ↗ abrem no Windows); os pontos da impressora e do celular aparecem; celular (aba Controle): cabe e só mostra Bloquear, Docker e Impressora.

### Central › Organização (parte 3 de 3): abas do topo (P/M, só interface, `PREVIEW_SLOT=112`, roda junto com a parte 1)
**Objetivo:** a §4.
**Fora:** conteúdo de Chat, Fila, Claude e Agentes; Ajustes (só os textos citados abaixo); Neko.

**Arquivos (exclusivos da parte 3; não mexer em comentários "aba Note" de outros arquivos, para não conflitar), em `notch2/ui/`:**
- `src/lib/panel-tabs.ts` (sai `agents` de `TABS`, `device` → "Controle", `visibleTabs({ active, workConfigured })` puro)
- `src/lib/shell.ts` (`PanelView` ganha `agents: boolean`; `'agents'` → `{ tab: 'now', agents: true }`; `PanelTab` sem `agents`)
- `src/components/panel-view.tsx` (`agentsOpen` como o `calendarOpen`, `data-tab`, sai o "Trab.")
- `src/components/notch.tsx` (estado `agentsOpen`, `tabs = visibleTabs(...)`, `openPart` liga `agentsOpen`, `onAgents` do `ClaudeCard`, volta para Agora se os agentes somem)
- textos visíveis: `lib/launcher.ts` (dicas "Abre os Agentes na aba Agora", "Abre a Impressora na aba Controle"), `lib/modules.ts` (Docker e Agentes), `lib/settings-index.ts` ("Wi-Fi e rede ficam em Controle › Rede"), `lib/dock.ts:200`, `components/settings-keys.tsx` ("Win+A → aba Controle"), `components/settings-mode.tsx`, `components/quick-menu.tsx` (item "Controle"), `components/closed-pill.tsx` ("Subagentes: ver os agentes"), `phone/control-logic.ts` (texto do Tailscale "fileira da aba Controle")
- testes: `shell.test.mjs`, `tailscale.test.mjs:102`, `abas.test.mjs` (novo), `launcher.test.mjs` (se cobrir as dicas)
- cenas: trocar `clickText('Note')` por `clickText('Controle')` nas 13 que usam (`abas-cabem`, `ai`, `base`, `botoes`, `celular-area`, `celular-envio`, `config-rapidas`, `impressora`, `linux`, `parear-bluetooth`, `som-medidor`, `tailscale`, `vpn`). Só essa linha: na junção depois da parte 1, o conflito é de uma linha. Ajustar também `TABS` em `abas-cabem.mjs`.
- `notch2/CONTRATOS.md`: só o texto "`device` aba Note" → "aba Controle" na linha do `shellOpen`.

**Contrato:** sem mensagem nova. `shellOpen part=device`, `notch.open`, Win+A e os ids do launcher continuam iguais.
**Testes:** `abas.test.mjs`: no máximo 6 abas; a ordem; Trabalho só configurado; nunca `agents`; módulos desligados tiram a aba. `shell.test`: `agents` → Agora + agentes. Cena nova `abas-topo`: com e sem subagentes as posições x das abas são iguais; "Trabalho" com nome inteiro e o chip de uso no lugar; a linha "N agentes" abre a tela, ‹ e Esc voltam; bolinha do notch fechado → Agora com os agentes; `> Agentes` faz o mesmo.
**Roteiro real:** Win+A abre "Controle"; subagente rodando: a barra não pula e a bolinha do fechado leva aos agentes; ThinkPad com Trabalho: 6 abas, nome inteiro.

## 7. Riscos
- **Altura no Avell (parte 2):** até ~215 de 226 px; com 2 ou mais acessórios o cartão rola. As cenas `central-avell` e `abas-cabem` em G cobrem.
- **Testes que leem o código por regex** (`config-rapidas`, `tailscale`, `vpn`) quebram de propósito: trocar pelas invariantes novas, sem só apagar.
- **Portal e Esc:** três ouvintes em captura (`PanelSheet`, `useEscBack` e o dos campos). Testar Esc com campo em foco (senha do Wi-Fi, parear Bluetooth) e sem foco. O notch é NOACTIVATE: Esc só chega com o painel aberto pelo teclado ou com foco num campo. As cenas mandam o Esc por CDP (`Input.dispatchKeyEvent`), nunca por `window.dispatchEvent` (fecharia o notch todo).
- **Celular:** `DevicePanel` é o mesmo. O suporte da folha só existe com `!remote`. `celular-notch-note` depende dos `title`, que não mudam.
- **Conflito com a tela de VPNs:** dividem `note-tab.tsx` e `quick-toggles.tsx`; por isso a VPN só depois da parte 1 juntada, usando o `onOpenVpn`.
- **Memória muscular:** a energia muda de lugar (parte 2) e o nome da aba muda.
- **240 Hz:** nenhuma animação em loop nova. A folha abre sem animação; o único giro é o `LoaderCircle` de "ocupado" que já existe.
- **Código sem uso depois de tirar Avião e Projetar:** o host e os contratos continuam com as mensagens (nada se apaga lá agora). Registrar na entrega o que ficou sem uso, para uma limpeza futura só se o Gustavo pedir.
