# Plano: Visual › Notch mais vivo (e Usos novos)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 22/12/2026, base `main` em `7e26905`. Só leitura: nada foi alterado, buildado nem medido.
> **[V]** = conferido no código. **[S]** = suposição, conferir antes de depender.
> Âncoras: **V1 a V6** (Visual) e **U1 a U3** (Usos). Sessões: `Hub - notch #108` em diante.
> Slots de prévia propostos: **170 a 178**. O maior visto em docs, testes e cenas é o 163. O planejador de "notch e dock juntos" pode escolher a mesma faixa: conferir antes de abrir.
> Caminhos sem prefixo são de `C:\dev\win-notch-gs\notch2\ui\src`; `host/` é `C:\dev\win-notch-gs\notch2\host`.
> Lidos: `CLAUDE.md`, `.claude/agents/executor.md`, `docs/referencia-notchpixel.md`, `docs/retomada.md`, `docs/quadro.md`, `docs/ideias-para-depois.md` e os planos `estilo`, `desempenho`, `organizacao-abas`, `acabamento-final`, `config-rapidas-faltando`, `central-configuravel`. `CONTRATOS.md` só por trechos. **`NOTCH2.md` não foi lido.**

## 0. O que já existe

| Assunto | Hoje | Onde |
|---|---|---|
| Mola | uma só (420/36/0,9), copiada em dois arquivos. Amortecimento ~0,93, ou seja, quase sem balanço visível | `components/notch.tsx:123`, `components/dock-stack.tsx:11` |
| Caixa | anima `width`, `height` e raio (layout por quadro). O conteúdo já nasce no tamanho final | `components/notch.tsx:1005-1067` |
| Troca de conteúdo | opacidade e escala 0,97, em 0,16 s ou 0,22 s | `components/notch.tsx:1041-1057` |
| Tamanho do painel | 760×310 em todas as abas | `lib/notch-modes.ts:34` |
| Troca de aba | sem animação | `components/panel-view.tsx:214-261` |
| Abas | texto, 6 no máximo, `h-6 px-3 text-[12px]` | `components/panel-view.tsx:140-164` |
| Região clicável | cresce antes da animação e encolhe no fim. Margem do brilho: 30 px | `hooks/use-click-area.ts`, `lib/bounds.ts:7` |
| Movimento reduzido | só mascote, dock abrindo e gestos do Neko | `index.css:305` |
| Música, cartão | capa 64, barra com `transition-[width] duration-1000` (anima sem parar com o painel aberto) | `components/media-card.tsx` |
| Música, fechado | só a capa de 20 px | `components/closed-pill.tsx:175-179` |
| Agentes | cartão mostra uma sessão por vez; a tela Agentes lista subagentes, sem resumo no topo | `components/claude-card.tsx`, `components/agents-view.tsx` |
| Estilo | fundo, borda, brilho e 7 temas. Não há cor de destaque para controles | `lib/style.ts`, `components/settings-style.tsx` |
| Medidor de som | pico da saída, 10 leituras/s, só com a tela Som aberta | `host/audio.ps1:55-68`, `host/audio.cs:274` |
| Microfone mudo | `SetMicMute` (todo o sistema), mensagem `micMute`, API `mic.muteToggle`. Sem atalho nem aviso | `host/audio.cs:212-219`, `host/api.ps1:60` |
| Avisos | um por vez; com vários pedidos do Claude aparece só `requests[0]` | `lib/surface.ts`, `components/notch.tsx:757-764` |
| Tempo | foco e reuniões. Não há lembrete | `hooks/use-focus.ts`, `hooks/use-meeting-alerts.ts` |

## 1. Objetivo e o que fica de fora

Fazer o notch parecer uma peça só, viva: uma linguagem de movimento, música bonita, agentes de relance, aparência com mais opções e três usos novos.

**Fora daqui:**
- "Notch e dock ao mesmo tempo" e a tela única "O que aparece" (outro planejador).
- Código, imagem, texto ou marca do NotchPixel. Entra só a ideia.
- Os usos recusados na seção 2.5.

## 2. Decisões

### 2.1 Movimento

1. **Tudo sai de `lib/motion.ts`.** Nenhum componente escreve mola ou duração própria.
2. **O balanço fica só na altura, nunca na largura.** No tamanho G a janela tem ~782 px de CSS e o painel com os ombros já ocupa 780. Uma mola que passasse na largura seria cortada pela janela.
3. **Ao encolher não há balanço.** Passar do ponto cortaria o texto da pílula.
4. **A caixa continua animando `width` e `height`.** `clip-path` ou `scale` deformariam borda, raio e brilho. O custo é contido porque o conteúdo já nasce no tamanho final.
5. **Nada de blur animado** (já engasgou em GPU integrada).
6. **Três níveis:**

| Item | Fluido | Equilibrado | Economia |
|---|---|---|---|
| Crescer, largura e posição | mola 420/40/0,9 | mola 420/36/0,9 (a de hoje) | 0,12 s easeOut |
| Crescer, altura | mola 380/28/0,9 (passa ~2,6 %) | igual à largura | 0,12 s easeOut |
| Encolher, tudo | mola 520/44/0,9 | mola 420/36/0,9 | 0,12 s easeOut |
| Conteúdo entra | 0,20 s, curva `[0.22,1,0.36,1]`, espera 0,06 s, y 6 px, escala 0,98 | 0,16 s, só opacidade | 0,08 s, só opacidade |
| Conteúdo sai | 0,10 s easeIn | 0,10 s | 0,06 s |
| Troca de aba | 0,18 s, x 12 px para o lado da aba | 0,12 s, só opacidade | sem animação |
| Cartões em sequência | 0,035 s entre um e outro | não | não |
| Ponto da aba | mola 500/40/0,8 | 0,12 s | sem animação |
| Pausar (capa) | 0,24 s, escala 0,92 e escurece | 0,16 s | troca seca |
| Onda da música | anda, 24 passos/s | parada | linha reta |

7. **Quem escolhe o nível:** Modo Jogo sempre dá economia. Depois vale a escolha dele. Sem escolha (automático): economia se o Windows pede menos movimento, senão fluido.
8. **Loop só com o painel aberto.** Fechado, nada anima em repouso.

### 2.2 Layout

9. **Altura por aba** (largura segue 760), sempre limitada pela janela:

| Tela | Altura desejada |
|---|---|
| Agora, Trabalho, Agentes, Música | 310 |
| Controle, Apps, Chat, Ajustes, Agenda, Janelas | 350 |
| Fila e Avisos com até 2 itens | 236 |
| Fila e Avisos com mais itens | 310 |

| Lugar | Teto | M | G |
|---|---|---|---|
| Notch encostado no topo | `view.h - 30` | 350 | 335 |
| Ilha solta | `view.h - gap - 8` | 350 | ~327 |
| Dock | `view.h - 55` | 350 | 310 |

   - **Dock embaixo e ilha que abre para cima usam uma altura só (350, com o teto).** Ali o painel cresce para cima e as abas fugiriam do mouse.
   - Na mesma tela a altura só cresce. Apagar um item da Fila não encolhe o painel sob o mouse.
10. **Abas: só ícone, com ponto embaixo da ativa e o nome num espaço fixo ao lado.**
    - O nome é o da aba ativa e troca na hora para o da aba sob o mouse. Assim nada pula, que era o motivo da decisão de `organizacao-abas.md`.
    - Ícone sem nome nenhum seria pior: "Trabalho", "Controle" e "Fila" não têm desenho óbvio.
    - Ícone com texto em todas não cabe com o chip de uso, lápis, sino, engrenagem e energia.
    - O texto continua disponível como opção (V4).
11. **Música em dois tamanhos:** o cartão da Agora e uma tela "Música" dentro da Agora, como a Agenda e os Agentes.
12. **Fechado:** a capa vai para a esquerda, junto do Neko, com 4 barrinhas ao lado. Nenhum chip ligado por ele é escondido; a escolha do que aparece é da outra frente.

### 2.3 Superfície

13. **Acrílico do Windows: não.** O CSS só desfoca a própria página, e o acrílico do DWM tem problemas para esta janela [S, sem teste]:

| Caminho | O que acontece | Veredito |
|---|---|---|
| Acrílico do DWM ou `SetWindowCompositionAttribute` | pinta o retângulo inteiro da região: a margem de 30 px do brilho vira um bloco, os cantos ficam serrilhados e pisca ao animar. Some com a transparência do Windows desligada. A segunda opção não é documentada | não |
| Janela de composição própria | é outro host de janela, risco alto | não |
| **Papel de parede desfocado e parado** | é a ideia do Mica do Windows 11: mostra as cores do papel de parede, não as janelas de trás. Custo quase zero em repouso | **sim (V6)** |

14. **Cor de destaque** separada da borda e do brilho: `white` (hoje), `mood`, `cover` (cor da capa tocando) ou uma cor fixa.

### 2.4 Equalizador

15. **Fechado: desenho, não medição.** As 4 barras ficam paradas, com alturas que mudam por música. Animam **uma vez**, por 0,9 s, ao começar a tocar, trocar de faixa ou passar o mouse. Medir o som o dia todo custaria ~1 ms a cada 100 ms, perto de 1 % de um núcleo, e a meta do host fechado é 0,7 %.
16. **Aberto: de verdade**, com o pico que já existe, só na Agora ou na Música e tocando (V5). O Core Audio dá **um** nível por leitura, sem graves e agudos; as barras são derivadas dele. O nível é o da saída inteira, então uma chamada também mexe as barras.

### 2.5 Usos novos

> 22/12: o Gustavo confirmou que prateleira, widgets e faixa de jogo ficam fora agora.

| Ideia | Decisão | Motivo |
|---|---|---|
| Mudo global do microfone | **entra (U1)** | reunião no Teams toda semana; o mudo do sistema já existe no host, falta atalho e aviso |
| Lembretes com Soneca | **entra (U2)** | só interface, reaproveita o padrão do foco e o sino |
| Avisos empilhados | **entra (U3)** | ele roda várias sessões do Claude e hoje só vê o primeiro pedido |
| Faixa de jogo com mais números | fora agora | em tela cheia o notch some, e a opção de pausar o FPS com anti-cheat o apaga na FACEIT. É a primeira a voltar se ele jogar com o notch em outro monitor |
| Prateleira de arquivos | fora | arrastar para a pílula já manda ao celular; tirar arquivo para fora do WebView2 exige arrasto pelo host, área nova |
| Letra sincronizada | fora | depende de site externo e conta a música que ele ouve |
| Histórico da área de transferência | fora | guarda senhas e tokens copiados |
| Widgets na área de trabalho | fora | outra janela WebView2, com memória e CPU o dia todo |

## 3. Divisão em partes

| Âncora | Nome para o Gustavo | Tam. | Host? | Depende de | Slot |
|---|---|---|---|---|---|
| V1 | Visual › Movimento novo (parte 1 de 6) | M | não | nada | 170 |
| V2 | Visual › Música nova (parte 2 de 6) | M | não | V1 | 171 |
| V3 | Visual › Abas e agentes de relance (parte 3 de 6) | M | não | V1 | 172 |
| V4 | Visual › Aparência: movimento, abas, destaque e temas (parte 4 de 6) | M | **sim** | V2, V3 | 173 |
| V5 | Visual › Música que responde (parte 5 de 6) | M | **sim** | V2 | 174 |
| V6 | Visual › Vidro fosco (parte 6 de 6) | M | **sim** | V4 | 175 |
| U1 | Usos › Microfone mudo (parte 1 de 3) | M | **sim** | nada | 176 |
| U2 | Usos › Lembretes com Soneca (parte 2 de 3) | M | não | V1 | 177 |
| U3 | Usos › Avisos empilhados (parte 3 de 3) | P | não | V1 | 178 |

**V1 vem primeiro:** aparece toda vez que o notch abre e é só interface.

### Ordem sugerida

1. **V1** sozinha na interface. U1 pode correr junto: só divide `notch.tsx` e `contracts/messages.ts`, em trechos pequenos.
2. **V2** e **V3**. As duas tocam `panel-view.tsx` e `notch.tsx`; em paralelo só com junção uma por vez, V2 antes.
3. **U3** e **U2**, nesta ordem (as duas mexem em `lib/surface.ts`).
4. **V4**, depois **V5**, depois **V6**. Host uma por vez, contando U1 e a outra frente.

### Arquivos

| Parte | Exclusivos (novos, salvo indicação) | Compartilhados |
|---|---|---|
| V1 | `lib/motion.ts`, `hooks/use-motion-level.ts`, `lib/panel-size.ts`, `styles/polish.css` (existe, quase vazio) | `notch.tsx`, `dock-stack.tsx`, `panel-view.tsx`, `index.css` |
| V2 | `components/media-view.tsx`, `components/media-wave.tsx`, `components/media-bars.tsx`, `lib/media-look.ts`, `media-card.tsx` (existe) | `closed-pill.tsx`, `panel-view.tsx`, `notch.tsx`, `lib/shell.ts` |
| V3 | `components/panel-tabs-bar.tsx`, `components/session-strip.tsx`, `lib/session-overview.ts`, `claude-card.tsx`, `agents-view.tsx` (existem) | `panel-view.tsx`, `notch.tsx` |
| V4 | `lib/look.ts`, `settings-style.tsx`, `style-preview.tsx` (existem) | `lib/settings.ts`, `lib/style.ts`, `lib/settings-index.ts`, `host/settings.ps1`, `host/settings-extra.ps1`, `CONTRATOS.md` |
| V5 | `host/media.ps1`, `hooks/use-media-peak.ts` | `host/audio.ps1`, `host/notch2.ps1`, `contracts/messages.ts`, `lib/remote.ts`, `media-wave.tsx`, `media-bars.tsx` |
| V6 | `host/wallpaper.ps1`, `host/wallpaper.cs`, `hooks/use-wallpaper.ts` | `surface-layers.tsx`, `settings-style.tsx`, `lib/look.ts`, `host/notch2.ps1`, `host/settings-extra.ps1` |
| U1 | `host/mic.ps1`, `host/mic-key.cs`, `hooks/use-mic.ts`, `lib/mic.ts`, `components/mic-chip.tsx` | `host/system-icons.ps1`, `host/settings*.ps1`, `lib/launcher.ts`, `lib/settings.ts`, `closed-pill.tsx`, `notch.tsx` |
| U2 | `lib/reminders.ts`, `hooks/use-reminders.ts`, `components/reminder-peek.tsx` | `lib/surface.ts`, `lib/notch-modes.ts`, `lib/launcher.ts`, `lib/notices.ts`, `notices-view.tsx`, `apps-tab.tsx`, `notch.tsx` |
| U3 | `lib/card-stack.ts`, `components/card-stack.tsx` | `lib/surface.ts`, `peeks.tsx`, `notch.tsx` |

**Cruzamento com a frente "notch e dock ao mesmo tempo":** `notch.tsx`, `dock-stack.tsx`, `lib/bounds.ts`, `hooks/use-click-area.ts`, `dock-bar.tsx`, `lib/settings.ts`, `host/settings*.ps1` e os Ajustes.
- **Recomendo juntar a V1 antes dela.** A V1 centraliza a mola e a altura; o contrário obriga a refazer.
- Este plano não edita `use-click-area.ts`, `bounds.ts` nem `dock-bar.tsx`. O dock recebe a música nova pelo `ClosedChips`.
- V4 e a tela "O que aparece" não rodam em paralelo.

## 4. Contratos

### 4.1 Movimento (V1), `lib/motion.ts`

```ts
export type MotionLevel = 'fluid' | 'balanced' | 'economy'
export type MotionChoice = 'auto' | MotionLevel
export function resolveMotion(i: { choice: MotionChoice; systemReduced: boolean; game: boolean }): MotionLevel
export function sizeTransition(level: MotionLevel, dir: 'grow' | 'shrink'): Transition // width, height, raios e left
export const contentIn: Record<MotionLevel, { initial: object; animate: object; transition: Transition }>
export const contentOut: Record<MotionLevel, { exit: object; transition: Transition }>
export const paneIn: Record<MotionLevel, (dir: -1 | 0 | 1) => { initial: object | false; animate: object; transition: Transition }>
export const STAGGER_S: Record<MotionLevel, number>
/** Quanto a mola passa do ponto (0 a 1): usada pelo teste */
export function overshoot(s: { stiffness: number; damping: number; mass: number }): number
```

- `useMotionLevel()` lê um contexto e `document.documentElement.dataset.motion` recebe o nível, para o CSS.
- Na V1 `choice` é sempre `'auto'`; a V4 liga o ajuste.

### 4.2 Altura (V1), `lib/panel-size.ts`

```ts
export type PanelPane = Tab | 'settings' | 'notices' | 'calendar' | 'agents' | 'windows' | 'media'
export type PanelPlace = 'top' | 'island' | 'dock'
export function panelHeight(i: { pane: PanelPane; items: number; place: PanelPlace; growsUp: boolean; gap: number; view: View }): number
```

### 4.3 Config `visual` ↔ `look` (V4 cria, V6 completa)

| `config.json` › `notch` › `visual` | `notchConfig` › `look` | Valores | Padrão |
|---|---|---|---|
| `movimento` | `motion` | `auto`, `fluido`↔`fluid`, `equilibrado`↔`balanced`, `economia`↔`economy` | `auto` |
| `abas` | `tabs` | `icones`↔`icons`, `texto`↔`text` | `icones` |
| `destaque` | `accent` | `branco`↔`white`, `humor`↔`mood`, `capa`↔`cover` ou `#RRGGBB` | `branco` |
| `vidro` (V6) | `glass` | `nao`↔`off`, `suave`↔`soft`, `forte`↔`strong` | `nao` |

- Mensagem sem `look` mantém o salvo (`Save-NotchSettings` monta tudo do zero e apagaria a chave).
- Valor inválido vira o padrão.
- `look` **não** entra no `SETTINGS_KEEP` do celular (`phone/mirror.js:28`): lá vale o padrão.

### 4.4 Mensagens novas

| Mensagem | Sentido | Forma | Fase |
|---|---|---|---|
| `media` | U→H | ganha `action: 'seek'` com `position` em segundos | V5 |
| `MediaSession.canSeek` | H→U | `boolean`; ausente = `false` | V5 |
| `peakWatch` | U→H | `{ on: boolean }` | V5 |
| `mediaPeak` | H→U | `{ level: 0-100 \| null }`, a cada 100 ms, só se mudou | V5 |
| `wallpaperWatch` | U→H | `{ on: boolean }` | V6 |
| `wallpaper` | H→U | `{ image: string \| null, w, h, x, y }`, em px de CSS: tamanho da tela e canto da janela do notch dentro dela | V6 |
| `micToggle` | U→H | `{}` | U1 |
| `micState` | H→U | `{ muted: boolean \| null, source: 'key' \| 'command' \| 'system' }`; `null` = sem microfone | U1 |

- `lib/remote.ts` exige classificar cada uma: H→U `skip`, U→H `drop`.
- **`seek` não vai para o celular.** `phone/relay.js:13` e `host/phone-mirror.ps1:225` ficam como estão e já o recusam.
- Em tabela do PowerShell, calcular o `null` antes numa variável iniciada com `$x = $null` (regra do `host-lint`).

### 4.5 Config do microfone (U1)

`microfone { atalho: 'nenhum' | 'ctrlAltM' | 'pause' }` ↔ `mic { hotkey: 'off' | 'ctrlAltM' | 'pause' }`. Padrão `ctrlAltM`.

### 4.6 Lembretes (U2), só `localStorage`

Chave `notch.reminders.v1`: `{ id, text, at, createdAt, snoozed }[]`, até 30 itens, no máximo 7 dias à frente.

## 5. V1: Movimento novo (parte 1 de 6)

**Passos**
1. Criar `lib/motion.ts` com a tabela da 2.1 e `hooks/use-motion-level.ts` (`matchMedia('(prefers-reduced-motion: reduce)')`, com ouvinte). Prover em `notch.tsx`.
2. Criar `lib/panel-size.ts`. Em `notch.tsx`, no `size` (l.433), `mode === 'open'` passa a usar `{ ...SIZES.open, h }`. `SIZES.open` continua 310 (`bounds.test.mjs` usa o valor).
3. `pane` sai de uma função única, na ordem que `panel-view.tsx` usa hoje: janelas, avisos, ajustes, chat, trabalho, fila, apps, controle, agenda, agentes, agora. O painel e a altura usam a mesma função.
4. Altura que só cresce: guardar `{ pane, h }` e usar `max(h guardado, h novo)` enquanto o painel está aberto e a tela é a mesma. Fechar ou trocar de tela zera.
5. Trocar as duas constantes `spring` por `sizeTransition(level, dir)`. A direção compara a altura nova com a anterior, em estado derivado no render (não ler `ref` no render: o lint barra).
6. Arrasto do notch segue com `duration: 0`.
7. Conteúdo: `contentIn` e `contentOut` nos dois `AnimatePresence`. `transform-origin` em cima no notch; embaixo no dock de baixo e na ilha que abre para cima. É isso que faz o aviso nascer da pílula.
8. Troca de aba: `motion.div` com `key={pane}` em volta do conteúdo, **só com entrada**. Animar a saída deixaria duas telas montadas e as vigias (`deviceWatch`, `workWatch`) ligariam e desligariam fora de ordem. O contêiner precisa de `flex min-h-0 flex-1 flex-col`.
9. Direção do deslize: índice novo contra o antigo em `visibleTabs`. Avisos, Ajustes e Janelas: só opacidade.
10. Sequência da Agora em `polish.css`: animação CSS de 0,2 s, uma vez, sob `:root[data-motion='fluid']`, nos 3 cartões.
11. Conferir que `onAnimationComplete` ainda chama `settleIsland` e `settleDock` nos três níveis.

**Testes da executora**
- `tools/testes/movimento.test.mjs`: `resolveMotion` (8 combinações); `overshoot` da largura e do encolher < 0,5 %; o da altura entre 1 % e 4 % e, em 350 px, menor que os 30 px de margem; nenhum `stiffness:` fora de `lib/motion.ts`.
- `tools/testes/painel-altura.test.mjs`: cada tela em M (900×420) e G (782×365), nos três lugares; nunca passa do teto; `growsUp` dá a mesma altura em todas as telas.
- Rodar também `bounds`, `abas`, `agora-hoje`, `controle-editavel`, `central-botoes`, `power-menu`, `dock-topo` e `area`.
- `tsc` e lint.

**Cenas (slot 170), rodadas na junção:** `tools/scenes/movimento.mjs`
- Quadros a 0, 60, 120, 200 e 400 ms da abertura e do fechamento.
- As 6 abas em M e G, nada cortado, `clipCheck` limpo.
- Um pedido do Claude nascendo da pílula.
- Com `prefers-reduced-motion` ligado.
- Dock embaixo: a posição das abas é a mesma em todas.
- 2 s depois de fechar, `document.getAnimations()` sem nenhuma em `running`.

## 6. V2: Música nova (parte 2 de 6)

**Medidas do cartão na Agora (~283×140 px)**
- Capa 84×84, raio 16, com selo do app de 22 px no canto de baixo à direita.
- À direita da capa: título 13,5 px em até 2 linhas, artista 11,5 px, e os botões 28 / 34 / 28.
- Embaixo: tempo, onda de 12 px, duração.
- Se a cena mostrar rolagem ou corte, a capa cai para 72. O cartão "Hoje" não perde nada.

**Medidas da tela Música (720×242)**
- Capa 200×200, raio 22. Título 20 px, artista 14 px, onda de 20 px, botões 44 / 56 / 44.
- Várias mídias: fileira de pílulas com ícone e nome no topo.
- `‹ Música` e Esc voltam para a Agora, como em `agents-view.tsx`.

**Passos**
1. `lib/media-look.ts`, puro: `trackSeed(title, artist)`, `barHeights(seed, n)` entre 0,35 e 1, `wavePath(width, height, wavelength)` e `pickAccent(pixels)` (cor mais viva, com luminosidade mínima de 0,7 para ler no escuro).
2. Capa lida num canvas 8×8, que é `data:` e não suja o canvas. Desenhada esticada atrás do cartão, com opacidade 0,28, já sai borrada **sem filtro**.
3. `media-wave.tsx`: SVG com `vector-effect: non-scaling-stroke`, traço de 3 px, recortado em `clip-path: inset()` até o progresso, que atualiza 1x por segundo **sem transição**.
4. A onda anda por `setInterval` de 42 ms mudando `transform` por `ref`, sem render do React, só com tocando + painel aberto + nível fluido. Não usar animação CSS com `steps()`: o Chromium pode continuar produzindo quadro a 240 Hz [S].
5. Pausar: a onda abaixa e dá lugar à linha reta em 0,24 s; a capa vai a 0,92 e escurece.
6. Trocar de faixa: capa nova por cima, 0,28 s, e o texto entra com y 6 px. Chave `title|artist`: o host reenvia a mídia com `positionAt` novo e isso não pode animar.
7. `media-bars.tsx`: 4 barras de 3 px, 4 a 14 px de altura. Classe `play-once` com `animation-iteration-count: 1` e 0,9 s.
8. `closed-pill.tsx`: capa e barras saem do fim dos chips e vão para depois do Neko. No dock ficam onde estão.
9. Abrir a tela: botão no canto da capa ("Abrir a Música") e o clique na capa do fechado. `lib/shell.ts` ganha o destino `'media'`; `PanelView` e `NOTHING` ganham `media: boolean`. Clicar no cartão continua abrindo o app.
10. **Celular:** `MediaCard` é usado em `phone/notch-remote.tsx`. Com `useRemote()`: sem botão de expandir, onda parada, e cabe em 360 px.

**Testes:** `tools/testes/musica.test.mjs` (sementes iguais dão barras iguais; `wavePath` fecha o período; `pickAccent` com capa preta, branca e colorida; nenhuma animação `infinite` nos arquivos novos), mais `shell`, `desempenho-relogio`, `icones-sistema`, `phone`, `envio-arquivo` e `notch-remoto`.

**Cenas (slot 171), `musica.mjs`:** tocando, pausada, sem capa, título longo, ao vivo sem duração, duas mídias, tela Música em M e G, fechado com e sem música, celular em 360 px.

## 7. V3: Abas e agentes de relance (parte 3 de 6)

**Abas** (`panel-tabs-bar.tsx`)
- Células de 38×28, ícone de 16 px. Largura fixa: 6 × 38 = 228 px.
- Ícones do lucide: Agora `Sparkles`, Fila `ListOrdered`, Trabalho `Briefcase`, Controle `SlidersHorizontal`, Apps `LayoutGrid`, Chat `MessageCircle`.
- Ponto de 4 px embaixo da ativa, deslizando com `layoutId`.
- Nome em 12 px num espaço fixo de 72 px à direita. Mostra a aba sob o mouse ou a ativa.
- Contagem da Fila e pontos de Trabalho e Chat viram selo no canto do ícone.
- Manter `data-tab`, `title` e `aria-label` com o nome: as cenas clicam por eles, e `abas.test.mjs` lê `panel-view.tsx` por expressão regular (ajustar o teste ao arquivo novo).

**Agentes**
```ts
// lib/session-overview.ts
export type SessionNeed = 'needs' | 'working' | 'done'
export interface SessionRow { id: string; project: string; topic: string; need: SessionNeed; context: number | null; line: string }
export function sessionOverview(sessions: ClaudeSession[], requests: PermissionRequest[], groups: SessionAgents[]): { needs: number; working: number; done: number; rows: SessionRow[] }
```
1. Precisa de você = sessão com pedido aberto **ou** em `waiting`. Ordem: precisa, trabalhando, terminou.
2. Tela Agentes: no topo, `1 precisa de você · 2 trabalhando · 1 terminou`, com as cores de `STATE_COLOR`. Contagem zero não aparece. O singular e o plural são testados.
3. Embaixo, uma linha por sessão: anel de 18 px com a % de contexto na cor do estado (parado), projeto, assunto e o que está fazendo. Clicar foca a janela. A lista de subagentes continua abaixo.
4. `ClaudeCard`: com mais de uma sessão, as setas viram uma fileira de bolinhas coloridas (até 8, depois `+N`), clicáveis, com o projeto na dica.
5. **A sessão escolhida é guardada por id, não por posição.** Hoje é posição, e a lista muda de ordem sozinha.
6. Celular: alvo de toque de 32 px nas bolinhas.

**Testes:** `agentes-resumo.test.mjs`, mais `abas`, `agora-hoje`, `phone`, `notch-remoto`.
**Cenas (slot 172), `abas-icones.mjs`:** 6 abas com todos os selos, mouse em cada aba, 0, 1, 3 e 9 sessões. Rodar também `abas-cabem`, `abas-cabem-cheias`, `abas-topo` e `celular-notch-agentes`.

## 8. V4: Aparência (parte 4 de 6), toca o host

1. **Host:** `ConvertTo-VisualSettings`, `ConvertFrom-UiVisual $msg $current` e `ConvertTo-UiVisual` em `settings-extra.ps1`, no molde das funções de Estilo. Chamar em `Get-`, `Send-` e `Save-NotchSettings`.
2. **Interface:** `lib/look.ts` (tipos, padrão, `normalizeLook`) e o campo `look` em `lib/settings.ts`.
3. Cor de destaque: variáveis `--accent` e `--accent-ink` (texto legível sobre ela) no elemento raiz. Usam: onda e botão de tocar, ponto da aba, trilho dos controles deslizantes e interruptores. Vermelho, âmbar e verde de estado **não** mudam.
4. Página Aparência:
   - prévia fixa no topo, 96 px, com seletor **Fechado / Aberto**;
   - blocos na ordem: Temas, Destaque, Movimento, Abas, Fundo, Borda, Brilho;
   - Movimento e Abas são escolhas de uma linha. Se o Windows pede menos movimento e a escolha é automática, avisar: "O Windows está pedindo menos movimento".
5. Quatro temas novos, com destaque próprio: **Aurora** (fundo `#0B1416`, destaque `#5EEAD4`), **Brasa** (`#17100C`, `#FDBA74`), **Lilás** (`#14101C`, `#C4B5FD`) e **Gelo** (`#0E1319`, `#7DD3FC`). Os 7 atuais ficam iguais, com destaque branco.
6. Aplicar um tema muda Estilo e destaque; nunca movimento, abas nem vidro.
7. Atualizar a busca dos Ajustes (`lib/settings-index.ts`) e `CONTRATOS.md` §5.

**Testes:** `visual.test.ps1` (padrão, inválido, sem a chave, ida e volta, mensagem sem `look` mantém), `aparencia.test.mjs` (contraste mínimo de 4,5 entre `--accent-ink` e `--accent` em todas as amostras), `style`, `ajustes`, `notch-remoto`; parser, `host-lint.ps1`, `cs-bundle.test.ps1`.
**Cenas (slot 173), `aparencia.mjs`:** a página em M e G, prévia nos dois estados, cada tema novo, abas em texto.

## 9. V5: Música que responde (parte 5 de 6), toca o host

1. `host/media.ps1`: `canSeek = [bool]$pb.Controls.IsPlaybackPositionEnabled`; ação `seek` com `TryChangePlaybackPositionAsync([long]($s * 10000000))` [S: confirmar com Spotify e navegador]. Limitar entre 0 e a duração e recusar valor que não é número.
2. Depois do `seek`, reler a mídia em 300 ms para confirmar.
3. Na interface, a onda vira `role="slider"` com `data-no-drag` (senão o notch arrasta): tempo no balão ao arrastar, um só envio ao soltar, setas do teclado de 5 s. Sem `canSeek`, fica como na V2.
4. Medidor: `peakWatch` liga um timer próprio de 100 ms no `audio.ps1`. **Não** usar `audioWatch`, que também relê todos os aparelhos a cada 1,5 s. Criar em `Meters` uma leitura só do geral, sem listar sessões.
5. Os dois medidores dividem os objetos de `Meters`: `Reset()` só quando nenhum dos dois está ligado.
6. O timer entra em `$SLEEP_PAUSE` (`sleep.ps1`) com `light`, `hidden` e `deep` = `'stop'`. A volta não religa sozinha; a interface pede de novo.
7. A interface manda `peakWatch` só com painel aberto, Agora ou Música à vista, tocando e nível fluido. Desliga ao desmontar, e o host desliga também quando recebe `panel { open: false }`.
8. As barras interpolam por CSS em 100 ms, com `transform: scaleY`.

**Testes:** `musica-host.test.ps1` (sessão falsa: limites, sem `canSeek`, valor inválido; `Reset` com os dois medidores), o teste do sono, `musica.test.mjs` ampliado, C# carregado num `powershell.exe` separado depois dos tipos do host.
**Cenas (slot 174):** arrastando, sem `canSeek`, níveis 0, 40 e 100.

## 10. V6: Vidro fosco (parte 6 de 6), toca o host

1. `wallpaper.cs`: `IDesktopWallpaper` criado **pelo CLSID** (`C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD`), para pegar o arquivo da tela em que o notch está. Reserva: `HKCU\Control Panel\Desktop\WallPaper`.
2. Decodificar com `DecodePixelWidth = 64`, gravar JPEG na memória e mandar por `Send-Image` com a chave `wallpaper:<caminho+data>`. São poucos KB, nada vai para disco.
3. Sem arquivo (cor sólida, papel de parede animado de terceiros): `image: null`, e a interface usa o fundo do Estilo.
4. **Sem timer.** Reler ao ligar o `wallpaperWatch`, quando a tela muda, quando o notch muda de lugar e ao abrir o painel, no máximo 1x por minuto.
5. Interface: uma camada no `SurfaceLayers`, do tamanho da tela, ancorada no centro do notch (a caixa cresce para os dois lados, então a imagem não escorrega). Esticar 64 px já desfoca; **nenhum `filter` nem `backdrop-filter`**. Mais saturação, se precisar, é feita uma vez no canvas.
6. Por cima, a cor de fundo do Estilo com opacidade **0,86** (suave) ou **0,78** (forte). Abaixo de 0,78 um papel de parede branco clareia demais o fundo e o texto branco perde contraste.
7. Ajuste "Vidro: Não / Suave / Forte" e o tema **Vidro**, única exceção que liga o vidro. Texto de apoio: "Mostra as cores do papel de parede, não as janelas de trás".
8. Fora do Windows o ajuste não aparece (capacidade nova `wallpaper`; no celular, `off`).

**Testes:** `vidro.test.ps1` (arquivo ausente, caminho com acento, limite de 1 por minuto), `vidro.test.mjs` (contraste com papel de parede branco, posição ancorada).
**Cenas (slot 175), `vidro.mjs`:** papel de parede claro, escuro e colorido; fechado, aberto e dock.

## 11. U1: Microfone mudo (parte 1 de 3), toca o host

**O que faz:** Ctrl+Alt+M liga e desliga o microfone do sistema inteiro, com aviso do notch. Com o microfone em uso e mudo, a pílula mostra um chip vermelho "Mudo" clicável.

1. `mic-key.cs`: `RegisterHotKey` numa janela de mensagens própria, no molde de `dock.cs`, com `MOD_NOREPEAT`. **Não é gancho de teclado:** o Windows só avisa esta combinação.
2. Mesmo assim, soltar o atalho no Modo Jogo, na tela cheia e com anti-cheat aberto, usando as condições de `Get-KeyOsdPause`. Em tela cheia o notch some, e mudar o microfone sem aviso é perigoso.
3. Combinação já usada por outro programa: registrar no log e mostrar nos Ajustes "Outro programa já usa este atalho".
4. `Set-MicToggle` lê, inverte, **relê** e manda `micState`. Se a releitura não bater, o aviso mostra o estado real.
5. O estado também é lido no ciclo de 5 s que já existe quando algum app usa o microfone (`$privacyTimer`, `system-icons.ps1`). Sem uso, nenhuma leitura e nenhum timer novo.
6. Aviso: reaproveita o cartão `volume` (300×46), com "Microfone mudo" ou "Microfone ligado". Como o `keyOsd` atual, aparece também em chamada.
7. Comando `mic.mute` no launcher: "Silenciar o microfone" / "Ligar o microfone".
8. **O notch nunca liga o microfone sozinho**, nem ao fechar. Microfone aberto sem querer numa reunião é pior que mudo esquecido, e o chip avisa.
9. Ajuste do atalho na página de teclas.

**"Falando mudo" depende de uma sonda curta da orquestradora, antes da fase:** com o Teams em chamada, ler `IAudioMeterInformation` do microfone padrão a cada 200 ms por 10 s, falando com o som ligado e depois mudo.
- Se o pico no mudo continuar maior que ~5 (escala 0 a 100): acrescentar "Você está falando com o microfone mudo" após 1 s de voz, no máximo 1x a cada 30 s, lendo só com microfone em uso **e** mudo.
- Se vier zero: essa parte fica fora. **Não** abrir uma captura própria: acenderia o indicador de privacidade e gravaria som.

**Testes:** `microfone.test.ps1` (registro falso: jogo, tela cheia, anti-cheat, conflito; releitura diferente; sem microfone), `microfone.test.mjs`, `launcher`, `notch-remoto`, `cs-bundle.test.ps1`. A executora **não** muda o microfone real.
**Cenas (slot 176), `microfone.mjs`:** aviso nos dois estados, chip no notch e no dock, Ajustes com conflito.

## 12. U2: Lembretes com Soneca (parte 2 de 3)

1. `lib/reminders.ts`, puro: `parseReminder(text, now)` aceita `15m`, `15 min`, `1h`, `1h30`, `14:30`, `14h30` e `amanhã 9:00`, seguidos do texto. Hora que já passou hoje vai para amanhã.
2. No launcher, `> lembrar 15m revisar o PR` mostra "Lembrar às 15:40: revisar o PR" e Enter cria. Entrada incompleta mostra um exemplo.
3. `use-reminders.ts`: um `setTimeout` só, para o mais próximo. Conferir também ao receber `wake` e quando a janela volta a ficar visível, porque o WebView2 suspenso em jogo não dispara timer.
4. Cartão `reminder`, 520×54, raio 22: texto, **5 min**, **15 min**, **Feito**. Fica 60 s; sem resposta, vai para o sino.
5. `surface.ts`: logo abaixo de `meeting`. Entra em `SELF_CARDS` e em `NO_AUTO_OPEN`. Não some no Modo fino.
6. **Em chamada mostra só "Lembrete", sem o texto**, porque a tela pode estar compartilhada. E sem som.
7. Modo Jogo: não aparece; entra no sino e o cartão aparece ao sair do jogo.
8. Sino: bloco "Lembretes" no topo, com hora e Cancelar. `NoticeSource` ganha `'reminder'`.

**Testes:** `lembretes.test.mjs` (todos os formatos, virada do dia, vencido durante o sono, limite de 30, JSON estragado), `surface`, `central`, `launcher`.
**Cenas (slot 177), `lembretes.mjs`:** criando, cartão, em chamada, bloco no sino.

## 13. U3: Avisos empilhados (parte 3 de 3)

1. `lib/card-stack.ts`: `pendingCards(input)` repete a regra de `resolveCard` tirando o cartão do topo até não sobrar nenhum. Painel, menus e volume não contam. Sem mudar a prioridade de hoje.
2. Com mais de um pedido do Claude, o cartão ganha `‹ 1 de 3 ›`. **O escolhido é guardado por id.**
3. Trocar de pedido rearma a trava de 350 ms (`armKey`, `notch.tsx:496`), para um clique não aprovar o pedido errado.
4. No Modo Notch, até 2 bordas de 5 px aparecem embaixo do cartão, recuadas 12 e 24 px. Cabem na margem de 30 px, sem mexer em `bounds.ts`. No dock, só o contador.
5. Sobrando avisos de outro tipo: chip `+2`, com os nomes na dica.
6. Ao responder, o próximo sobe em 0,16 s.

**Testes:** `avisos-pilha.test.mjs` (ordem, chamada, Modo fino, Modo Jogo, pedido respondido no terminal enquanto está escolhido), `surface`, `chamada`.
**Cenas (slot 178), `avisos-pilha.mjs`:** 3 permissões, permissão e pergunta juntas, reunião com bateria, dock.

## 14. Desempenho: o que medir na junção

Com `scripts/medir-notch.ps1`, no Avell, 60 s por cena, comparando com `fechado-ondas` (21/12: 1,94 % no total, 137 trocas/s).

| Cena | Depois de | Limite |
|---|---|---|
| Fechado, com música tocando | V1, V2 | sem piora acima de 0,1 ponto |
| Agora aberta, com música tocando | V2 | não passar do valor medido antes da V2 (a barra atual já anima sem parar) |
| Agora aberta, com medidor | V5 | host até +1,5 ponto; zero ao fechar |
| Fechado, com vidro | V6 | sem piora acima de 0,1 ponto |

Se a V2 passar do limite, a onda cai para 12 passos/s; se ainda passar, fica parada. Medir a "Agora aberta" **antes** de juntar a V2: esse número não existe hoje.

## 15. Roteiro no notch real (orquestradora)

1. **V1:** abrir e fechar 10 vezes, em P, M e G; passar pelas 6 abas; soltar como ilha em cima e embaixo; repetir no dock em cima e embaixo. Conferir: nada cortado, o painel não fecha sozinho ao trocar de aba e o clique passa para a janela de trás ao lado do notch.
2. **V1:** desligar os efeitos de animação do Windows, conferir o nível econômico e religar.
3. **V2 e V5:** Spotify e vídeo no navegador: pausar, trocar de faixa, arrastar o tempo. Abrir a tela Som junto com a Agora e fechar.
4. **V3:** duas ou mais sessões do Claude, uma pedindo permissão.
5. **V4:** mudar tudo, reiniciar o notch e conferir que ficou. Salvar um ajuste pelo celular e conferir que `visual` continua no `config.json`.
6. **V6:** papel de parede claro e escuro, monitor externo.
7. **U1:** chamada de teste no Teams. Abrir o CS2 e conferir que o atalho foi solto.
8. **U2:** lembrete de 1 min, um que vence com o notch escondido, e a Soneca.
9. **U3:** três sessões pedindo permissão; aprovar a segunda e conferir que foi a certa.

## 16. Riscos

| Risco | O que segura |
|---|---|
| Janela corta o balanço | balanço só na altura, com teto por lugar e teste numérico |
| Painel encolhe e o mouse fica fora: fecha sozinho | no topo as abas não se movem; no dock e na ilha para cima a altura é fixa |
| Altura maior esconde a borda no G | teto por lugar, cenas em G |
| Miniaturas da visão de tarefas medidas no meio da animação | o conteúdo nasce no tamanho final; conferir a cena `janelas` |
| Onda a 24 passos/s custa mais que o esperado na GPU integrada | medição da seção 14, com queda definida |
| Atalho do microfone já usado | opção `Pause` ou nenhum, com aviso nos Ajustes |
| Microfone mudo esquecido | chip vermelho sempre que estiver em uso e mudo |
| Teams com botão próprio de mudo, independente do sistema | explicar no Ajuste: os dois precisam estar ligados para ouvirem |
| Conflito com "notch e dock juntos" | V1 antes; V4 nunca junto com "O que aparece" |

**Para desfazer:** cada fase é um commit. `visual` e `microfone` são chaves novas; apagar do `config.json` volta ao padrão. Nada muda no Windows, fora o mudo do microfone, que é ação dele.

## 17. Perguntas para o Gustavo (já assumidas, não travam)

1. **Abas só com ícone e o nome ao lado?** Muda a decisão das abas com texto. Assumido: **sim**, com a opção de voltar ao texto.
2. **O vidro mostra as cores do papel de parede, não as janelas de trás. Serve?** Assumido: **sim**, desligado por padrão.
3. **Ctrl+Alt+M para o microfone?** Assumido: **sim**, com `Pause` como alternativa.

## 18. O que só o Gustavo testa

- Se o movimento agrada no Avell, a 240 Hz.
- Uma reunião de verdade no Teams com o mudo do notch.
- CS2 com a FACEIT aberta: o notch some, o atalho solta e nada reclama.
