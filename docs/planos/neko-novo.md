# Neko novo: plano

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

Status: **implementado**: N1 (`note-setup #14`), N2 (`#15`) e N3 (`#16`) em 07/12/2026; N4, gestos (`#17`) e N5, pacotes (`#18`) em 07/12 e 08/12; mais gestos (leva 1) e "Ver os gestos" em 15/12 (`Hub - notch #43`). O acenar saiu como **Mão rápida › Neko acenando (MR4)**, uma vez por dia na primeira aparição (`docs/planos/mao-rapida.md` §5; `lib/neko-greeting.ts`, gesto `wave`, patinha 12×14 com centro em x = 51). O texto abaixo é o plano original e fica como histórico. Base: `main` em `99ef2f6`.

## 1. Como o Neko funciona hoje
**Desenho (SVG inline em React)**
- `notch2/ui/src/components/mascot.tsx` (`Mascot`) desenha num SVG `viewBox 0 0 64 64` com `overflow: visible`: orelhas (path espelhado), corpo (`rect` com `rx 17` e degradê fixo `#5A5488 → #2C2944`), contorno na cor do humor, reflexo, sombra no chão, bochechas (só Feliz e Curioso) e o rosto (`Face`, com `switch` por humor e caminhos fixos), brilho dos olhos com `feGaussianBlur`. Desenho e comportamento estão misturados no mesmo arquivo.
- `components/neko-gear.tsx`: acessórios "indicadores" com coordenadas fixas: `Glasses` (sessão trabalhando), `Headphones` (trabalhando com música), `HandMouse` (computer use), `AngerMark` (Bravo), `SweatDrop` (Cansado).
- `components/neko.tsx` (`Neko`): o `Mascot` com até 3 sombras (cópias esmaecidas, uma por sessão a mais trabalhando); o `paddingLeft` cresce com as sombras.

**Estado (comportamento)**
- `lib/moods.ts`: 7 humores (`idle` De boa, `working` Focado, `waiting` Curioso, `done` Feliz, `sleepy` Com sono, `tired` Cansado, `limit` Bravo), cada um com rótulo e cor.
- `lib/claude.ts` (`moodCandidates`/`moodFor`): prioridade pedido > limite > perto do limite > trabalhando > terminou (3 min) > madrugada (antes das 6h) > idle; humor desligado nos Ajustes é pulado.
- `lib/neko.ts` (`nekoLook`, `describeLook`): `{ glasses, headphones, mouse, shadows, working }` e a dica.
- `lib/neko-style.ts`: `NekoStyleContext` (cor e brilho por humor), `NEKO_SWATCHES` (10 cores), `DEFAULT_NEKO`; a cor do humor também pinta a borda e o brilho do notch (`--mood` em `notch.tsx`).

**Animação e os 240 Hz**
- Loops são CSS em `index.css` (`mascot-float/hop/tilt/breathe/scan/z`) e só rodam com `animated=true`: painel aberto (`MascotCard`) e prévia de 44 px dos Ajustes.
- No notch fechado, dock, pendurado e sentado vai `animated={false}`; só rodam a piscada por JS (`useBlink`, ~150 ms a cada 3,5–7 s) e entradas únicas (`mascot-swap` 260 ms, sombras 300 ms, mola do `motion`). `prefers-reduced-motion` desliga tudo.

**Tamanhos (px de CSS; o host multiplica pela escala da tela: 1,5 no note, 1 no externo, e pelo zoom P/M/G 0,85/1/1,15)**

| Onde | Tamanho | Animado | Arquivo |
| :--- | :--- | :--- | :--- |
| Notch fechado (pílula 148×34) | 24 | não | `closed-pill.tsx` |
| Dock (zona do Neko abre o painel) | 24 | não | `dock-bar.tsx` |
| Dinâmico no topo: pendurado, de cabeça pra baixo (região 30×22) | 26 | só a entrada | `mascot.tsx` `HangingMascot` |
| Dinâmico no dock: sentado (região 30×24) | 26 | só a entrada | `mascot.tsx` `SittingMascot` |
| Painel aberto, card do humor | 34 | sim | `side-cards.tsx` `MascotCard` |
| Ajustes › Neko: faixa dos humores / prévia | 22 / 44 | não / sim | `settings-neko.tsx` |

- **Modo Jogo:** pílula e dock mostram um controle verde (`Gamepad2`) no lugar do Neko; em tela cheia o notch some.
- **Avisos** (permissão, terminou, pergunta): o Neko não aparece neles hoje.
- Pendurado e sentado não mostram acessórios. Depois de 450 ms a área clicável encolhe ao tamanho exato (`reportBounds tight`); como o `SetWindowRgn` também recorta o desenho, o que passar da caixa some.

**Config:** `config.json` › `notch.neko` = `{ brilho, humores: { idle..limit: { ligado, cor, brilho } } }`. `notch2/host/settings-extra.ps1` (`ConvertTo-NekoSettings`, `ConvertFrom-UiNeko`, `ConvertTo-UiNeko`, lista fixa `$NEKO_MOODS`): `ConvertFrom-UiNeko` **monta o objeto do zero**, então campo novo não tratado ali é apagado no primeiro salvamento. Interface: `NekoSettings { glow, moods }` em `lib/settings.ts`. O item `closed.mascot` liga e desliga o Neko no fechado. Ids de busca: `neko.glow|moods|color|reset`.

## 2. O que dá pra evoluir (do mais barato ao mais caro)

| # | Opção | Custo | Valor | Observação |
| :--- | :--- | :--- | :--- | :--- |
| A | Separar desenho do comportamento (o Neko atual vira "dado") | médio | alto (base de tudo) | sem mudança visível |
| B | Outros bichos no mesmo estilo (corpo escuro, contorno e olhos na cor do humor) | baixo por bicho, depois do A | alto | raposa, urso/panda, robô, fantasma, pinguim |
| C | Acessórios de enfeite (chapéu, laço, cachecol, óculos escuros), 1 por encaixe | baixo-médio | médio-alto | indicadores atuais seguem automáticos e têm prioridade |
| D | Gestos curtos por evento (pulinho ao terminar, inclinar com "!" ao pedir, tremida no limite) | médio | médio | uma vez só, ≤ 1 s, sem loop: respeita os 240 Hz |
| E | Gestos de vez em quando (olhar pro lado, mexer a orelha) a cada 30–60 s | baixo, depois do D | médio | opcional |
| F | Poses por estado (deitado com sono, braço cruzado com raiva) | alto | médio | corpo alternativo por bicho; dá pra começar só com gestos |
| G | Hora do dia (gorro de dormir de madrugada) | baixo | baixo | hoje a hora já dá o "Com sono" |
| H | Neko no Modo Jogo (headset em vez do controle) | baixo | baixo-médio | o controle verde é mais claro |
| I | Pacotes de skin importáveis (JSON numa pasta) | médio | médio | precisa de validação forte (a ponte WebView2 → host) |
| J | Editor visual de formas | muito alto | baixo | **não recomendado** |
| K | Sprites PNG / GIF / Lottie | alto | baixo | descartado: borra em 24 px, não pinta pela cor do humor, anima em loop |
| L | Neko nos avisos | baixo | baixo | não foi pedido; fora |

**Formato do bicho:** "SVG por dados": lista de formas primitivas em JSON desenhada por um renderizador único. Nada de SVG cru nem `innerHTML`. Bichos embutidos são objetos TS no mesmo formato; pacote importado é o mesmo objeto em `.json`. Pixel art cabe no formato (retângulos + `crisp: true`).

## 3. Arquitetura proposta
### 3.1 Separação
- **Comportamento** (não muda): `moodFor`, `nekoLook`, rosto por humor, `motionClass`, piscada, gestos.
- **Desenho:** `NekoSkin` (dados) + `NekoShapes` (renderizador). O `Mascot` pega a skin de um `NekoSkinContext`; os chamadores (`closed-pill`, `dock-bar`, `side-cards`, `settings-neko`, sombras) não mudam.

### 3.2 Formato (`notch2/ui/src/lib/neko-skin.ts`)
Sem nada em tempo de execução que dependa de outro arquivo: só `import type`, sem `enum`/`namespace` (testável com `node` direto).
```ts
export const SKIN_FORMAT = 1
export type Paint = 'body' | 'mood' | 'ink' | 'light' | 'dark' | 'blush' | 'none' | string // ou #RRGGBB
export type SkinPart = 'ears' | 'body' | 'tail' | 'eyes' | 'mouth' | 'extra'
export interface SkinShape {
  el: 'path' | 'rect' | 'circle' | 'ellipse'
  d?: string; x?: number; y?: number; w?: number; h?: number; r?: number
  rx?: number; ry?: number; cx?: number; cy?: number
  fill?: Paint; stroke?: Paint; sw?: number; opacity?: number; strokeOpacity?: number
  cap?: 'round'; join?: 'round'
  rotate?: [number, number, number]   // graus, cx, cy
  mirror?: boolean                     // desenha também espelhado em x = 32
  part?: SkinPart                      // grupo que os gestos podem mexer
}
export interface SkinFace { eyes: SkinShape[]; rest?: SkinShape[] } // eyes recebe piscada e "scan"
export type AccessorySlot = 'head' | 'face' | 'neck'
export interface NekoSkin {
  format: 1
  id: string            // ^[a-z0-9-]{1,32}$
  name: string          // texto do seletor (pt)
  author?: string
  gradient: [string, string]
  body: SkinShape[]
  cheeks?: SkinShape[]
  faces?: Partial<Record<Mood, SkinFace>>
  anchors: { eyes: [number, number]; head: [number, number]; neck: [number, number]; hand: [number, number] }
  crisp?: boolean
}
export interface NekoAccessory { id: string; name: string; slot: AccessorySlot; shapes: SkinShape[] }
export function parseSkin(raw: unknown): { skin: NekoSkin | null; errors: string[] }
export function parseAccessory(raw: unknown): { accessory: NekoAccessory | null; errors: string[] }
```
**Regras do `parseSkin`:** `format === 1`; até 120 formas; coordenadas e caixas em **2..62**; `d` só com comandos SVG e números (`^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$`, até 2000 caracteres); `Paint` só tokens ou `#RRGGBB`; `sw` 0,5–4; `opacity` 0–1; campo desconhecido ignorado; erro = skin recusada, com mensagem em pt.
**Tokens de cor:** `body` = degradê do bicho; `mood` = cor do humor; `ink` `#17151F`; `light` `#ECEAF8`; `blush` = cor do humor a 22%; `dark` `#2C2944`.

### 3.3 Registro
- `lib/neko-skins.ts`: `BUILTIN_SKINS`, `DEFAULT_SKIN_ID = 'neko'`, `resolveSkin(id, imported)` (desconhecido → `neko`), `NekoSkinContext` `{ skin, accessories }`.
- `lib/neko-accessories.ts`: `NEKO_ACCESSORIES` (vazio na N1), `resolveAccessories(choice, list)`; **o indicador vence**: com `glasses` o enfeite de `face` some; com `headphones` o de `head` some.
- Indicadores (`neko-gear.tsx`) continuam em código e passam a ser posicionados por `translate(âncora do bicho − âncora do Neko)`.

### 3.4 Migração
`lib/neko-skins/neko.ts` reproduz o `Mascot` de hoje **pixel a pixel** (orelhas espelhadas, corpo, reflexo, bochechas, 7 rostos; âncoras `eyes [32,37]`, `head [32,12]`, `neck [32,52]`, `hand [53.5,55.5]`). O `Face` em JSX sai do `mascot.tsx`; ficam no código a sombra no chão, o filtro de brilho, os `zzz` e as classes de animação.

### 3.5 Config (contrato)
Em `config.json` › `notch.neko`, chaves novas em pt (faltando = padrão):
```json
"neko": { "brilho": true, "humores": { "...": "igual hoje" },
  "bicho": "neko", "acessorios": { "cabeca": null, "rosto": null, "pescoco": null }, "gestos": "eventos" }
```
- `bicho`: `^[a-z0-9-]{1,32}$`, senão `"neko"` (o host não confere se existe; a interface cai no `neko`). `acessorios.*`: mesmo formato ou `null`. `gestos`: `"nenhum" | "eventos" | "todos"`.
- Interface (`lib/settings.ts`): `NekoGestures = 'none'|'events'|'all'`; `NekoSettings { glow, moods, species, accessories: Record<AccessorySlot, string|null>, gestures }`.
- `settings-extra.ps1` traduz `bicho↔species`, `acessorios.{cabeca,rosto,pescoco}↔accessories.{head,face,neck}`, `gestos↔gestures`. **`ConvertFrom-UiNeko` precisa carregar os três**, senão salvar apaga.
- Mensagens (só na N5): host → UI `{ type:'nekoSkins', skins: unknown[], accessories: unknown[], errors: {file,message}[] }` (a interface valida com `parseSkin`/`parseAccessory`); UI → host `{ type:'nekoSkins' }` (pedir/recarregar) e `{ type:'nekoSkinsFolder' }` (cria `$DATA\neko\` e abre no Explorer). Pasta `$DATA\neko\*.json` (`NOTCH_DATA_DIR` vale), até 32 arquivos de até 64 KB; um arquivo é um bicho (`{"format":1,"id":...}`) ou um acessório (`{"format":1,"slot":...}`).

## 4. Ondas, arquivos e critérios de aceite
Ordem: **N1 → (N2 ∥ N3) → N4 → N5**; só as que o Gustavo pedir. A branch `feature/ai` (não juntada) também mexe em contratos e `settings-extra.ps1`.

### N1: Neko em dados (base, sozinha)
**Cria:** `lib/neko-skin.ts`; `lib/neko-skins.ts`; `lib/neko-skins/neko.ts`; `lib/neko-accessories.ts` (catálogo vazio, `resolveAccessories`, regra de conflito); `components/neko-shapes.tsx` (renderizador); `components/settings-neko-look.tsx` (aba "Aparência"); `components/neko-species-picker.tsx` e `neko-accessory-picker.tsx` (devolvem `null` enquanto o catálogo só tem o Neko ou está vazio).
**Altera:** `mascot.tsx` (desenha pela skin e pelos enfeites, aceita `part`); `neko-gear.tsx` (posição por âncora); `notch.tsx` (só o provider `NekoSkinContext`, 1–3 linhas); `lib/settings.ts` (tipos, `DEFAULT`, `RawNotchSettings`, `normalizeSettings`); `lib/neko-style.ts` (`DEFAULT_NEKO`); `settings-neko.tsx` (`Segmented` "Humores | Aparência"; "Restaurar tudo" restaura só humores e brilho); `settings-pages.ts` e `settings-index.ts` (ids `neko.species`, `neko.accessories`, `neko.gestures`); `host/settings-extra.ps1` (`bicho`, `acessorios`, `gestos`).
**Aceite:** PNGs antes/depois **iguais byte a byte** nos 7 humores no fechado (+ zoom ×4), indicadores (óculos, fone, mouse, sombras 1–3, gota, raiva), pendurado, sentado, card do painel e Ajustes › Neko; config antiga sem as chaves → padrões; salvar pela interface mantém `bicho` e `acessorios`; lixo no config (`"bicho": "../x"`, `"acessorios": 5`) → padrão sem erro.

### N2: Bichos novos (paralela à N3)
Exclusivos: `lib/neko-skins/<id>.ts` (um por bicho) e `neko-species-picker.tsx`; compartilhado: 1 linha por bicho em `BUILTIN_SKINS`. Seletor: grade de cartões (cartão inteiro clicável) com o bicho em 34 px no humor escolhido, o nome e a prévia em 24 px "como fica fechado"; Esc sai.
**Aceite:** cada bicho legível em 22/24/26 (de cabeça pra baixo)/34/44 nas escalas 1,0, 1,275 e 1,5; 7 humores distintos em 24 px; óculos nos olhos, fone nas laterais, mouse na pata; nada cortado no pendurado nem no sentado; `parseSkin` com 0 erros.

### N3: Acessórios de enfeite (paralela à N2)
Exclusivos: conteúdo de `lib/neko-accessories.ts` e `neko-accessory-picker.tsx`. Seletor: 3 linhas (Cabeça, Rosto, Pescoço) com chips; "Nenhum" primeiro.
**Aceite:** cada enfeite encaixa em todos os bichos embutidos; o indicador esconde o enfeite do mesmo encaixe; nada passa da caixa 2..62; as sombras aparecem sem enfeite.

### N4: Gestos (depois de N2/N3)
**Cria:** `hooks/use-neko-gesture.ts` (gatilho na troca de humor: `done` pulinho, `waiting` inclinar + "!", `limit` tremida, `working` óculos descem; temporizador JS de 30–60 s para "de vez em quando" quando `gestures === 'all'`; pausa com `document.hidden`, Modo Jogo, `prefers-reduced-motion`, painel aberto e arrasto) e `styles/neko-gestures.css` (**uma iteração só**, ≤ 1 s, `transform`/`opacity`).
**Altera:** `mascot.tsx` (classe no grupo `part`); `main.tsx` (1 import); se quiser a opção H, `closed-pill.tsx` e `dock-bar.tsx`. Ajustes: "Gestos: Nenhum · Só nos eventos · Também de vez em quando".
**Aceite:** com notch fechado/dock/dinâmico, `document.getAnimations()` sem animação infinita; contador de `requestAnimationFrame` em 0 por 5 s entre gestos; gesto ≤ 1 s; no pendurado e no sentado amplitude ≤ 2 px (ou só olhos e orelhas).

### N5: Pacotes importáveis (opcional)
**Cria:** `host/neko-skins.ps1` (BOM; lê `$DATA\neko\*.json` com limite de tamanho; `ConvertFrom-Json` em try/catch; `FolderWatch` como em `usage.ps1`; `Send-NekoSkins`); `hooks/use-neko-skins.ts`.
**Altera:** `notch2.ps1` (dot-source, 2 linhas no dispatcher, pedido no `ready`, `Dispose` do watcher no `Closed`); os dois pickers (etiqueta "Importado", lista de erros, botões "Abrir pasta" e "Recarregar").
**Aceite:** com pasta temporária (`NOTCH_DATA_DIR`) JSON válido aparece e inválido mostra o erro sem quebrar; arquivo de 1 MB ignorado com aviso; `id` repetido com embutido: vale o embutido com aviso; `<script>` ou `onload` em `d` recusados pelo regex.

### N6 · Mais gestos (leva 1)
Quatro gestos novos (espreguiçar, cochilo, balanço, pulinho duplo) no mesmo molde do N4 (uma vez só, ≤ 900 ms, só `transform` e `opacity`, nada em loop no CSS, nada sai da caixa 2..62 nem passa de 2 px; mesmas pausas: janela escondida, "menos movimento", Modo Jogo, arrasto e painel aberto; vale nos 5 bichos e nos 6 enfeites). Fora de escopo: acenar (pata nova, leva 2), poses de corpo inteiro e qualquer mudança no host.

| Gesto | Quando | Grupo | Como |
| :--- | :--- | :--- | :--- |
| `stretch` Espreguiçar (800 ms) | o Gustavo voltou ao note (abaixo) | "Também de vez em quando" | agacha (o amassar do pulinho) e estica para cima, mais alto e mais fino, a partir do chão; `fitGesture` calcula `stretch` pelo bicho e pelo enfeite |
| `snooze` Cochilo (900 ms) | entrar no humor "Com sono" (de madrugada) | "Só nos eventos" e acima | 3 "Z" desenhados dentro do viewBox (canto de cima à direita), um depois do outro (150 ms), sobem 2 e somem em `opacity`; valem também no pendurado (o Z girado meia-volta continua um Z) |
| `sway` Balançar (900 ms) | fone à vista (Claude trabalhando com música), a cada 8 a 12 s | "Também de vez em quando" | skew a partir do chão para um lado e para o outro (até 5°, reduzido para caber); timer em JS, para quando a música ou o trabalho param |
| `hop2` Pulinho duplo (900 ms) | Feliz depois de um trabalho de 2 min ou mais | "Só nos eventos" e acima | dois pulinhos com a mesma amplitude do simples; o simples continua nos trabalhos curtos |

- **Espreguiçar, gatilho** (`lib/neko-presence.ts`, relógio injetável): janela escondida (tela cheia) ou Modo Jogo ligado por `STRETCH_AWAY_MS` = 10 min e que volta; ou nenhuma interação com o notch (mouse, clique, tecla) por `STRETCH_IDLE_MS` = 30 min e a primeira que vier. O espreguiçar "devido" espera uma hora livre (painel fechado, sem arrasto) por até `STRETCH_WAIT_MS` = 30 s; só um Neko faz. Só com "Também de vez em quando".
- **Pulinho duplo, limite:** `LONG_WORK_MS` = 2 min, do pedido (`inicio` do hook, que recomeça a cada pedido) ao fim. `lib/claude.ts` › `finishedWorkMs` lê a sessão pronta mais recente (a mesma regra do humor Feliz, 3 min) e `notch.tsx` passa o valor num contexto (`NekoWorkContext`); sem horário de início = pulinho simples.
- **Balançar:** o `Mascot` só conhece `look.headphones` (Claude trabalhando **e** música), então é esse o gatilho; música sozinha, sem sessão trabalhando, não balança.
- **Padrão dos gestos passou para "Também de vez em quando"** (`DEFAULT_NEKO` e `normalizeNekoLook`); quem escolheu "Nenhum" ou "Só nos eventos" mantém. **Atenção:** o host (`settings-extra.ps1` › `ConvertTo-NekoSettings`) devolve `'eventos'` quando não há valor e a interface recebe sempre um valor explícito; enquanto o host não trocar esse padrão para `'todos'`, quem nunca mexeu continua com "Só nos eventos" (e `ConvertFrom-UiNeko` grava `gestos: eventos` no primeiro salvamento).
- **O piscar já existia e fica como está** (`useBlink` em `mascot.tsx`: a cada 3,5–7 s, em JS, não respeita as pausas). Um gesto de piscar no sorteio de 30–60 s seria redundante e invisível ao lado dele, por isso a leva 1 ficou com 4 gestos novos (espreguiçar, cochilo, balanço e pulinho duplo) e o "de vez em quando" continua com olhar e orelhas.
- **Ver os gestos** (Ajustes › Neko › Aparência › Gestos, `components/neko-gestures-demo.tsx`): botão que toca os 11 gestos em sequência (pulinho, pulinho duplo, acenar, inclinar com "!", tremer, óculos, olhar, orelhas, espreguiçar, cochilo, balanço), cada um começando 1,5 s depois que o anterior acaba (~23 s no total), com a linha "Agora: <nome> (N de M)" e o botão virando "Parar". Termina sozinho e para ao clicar em Parar, trocar de aba ou de página, fechar os Ajustes ou trocar de bicho. Toca num Neko de prévia ao lado do botão (32 px; o bicho e os enfeites escolhidos, com os óculos de trabalho no rosto durante o teste) e nos Nekos reais à vista: no Modo Notch a pílula não está na tela com o painel aberto (só a prévia toca); no Dock a barra fica e o Neko dela toca junto (conferir no notch real). `lib/neko-gesture-demo.ts` guarda o canal (`subscribeGesturePlay` / `playGesture`), a ordem, os nomes e as esperas; o hook assina e decide por `demoAccepts`. Ignora a escolha de Gestos (toca até em "Nenhum") e o painel aberto (só o Neko de prévia; os outros Nekos do painel, como a lista de bichos e a faixa de humores, ficam parados); valem menos movimento no sistema, Modo Jogo, janela escondida e arrasto (o botão avisa e não começa). Pula óculos sem óculos e orelhas sem pivô, e o "N de M" conta só os que tocam. Sem loop de CSS e sem `requestAnimationFrame`.
- **Testes:** `tools/testes/n4-gestos.test.mjs` (gatilhos, esperas, presença, duração do trabalho, amplitude em todo bicho × humor × enfeites, geometria dos "Z", CSS) e `neko-skin.test.mjs` (padrão). **Cenas** (`tools/scenes/n4-gestos.mjs`): `n6-espreguicar`, `n6-cochilo`, `n6-balanco`, `n6-pulinho-duplo`, `n6-quadros`, `n6-ver-gestos` (prefixo `n6-`).

## 5. Testes
**O executor roda sozinho:** `npm ci && npm run build && npm run lint` em `notch2/ui`; parser em todo `.ps1` mexido (BOM conferido); ida e volta da config num `.ps1` de rascunho com dot-source de `settings-extra.ps1` (sem `neko`; `bicho` inválido; `acessorios` lixo; UI→pt→UI preservando `species`, `accessories`, `gestures`; `idle` sempre ligado); validador `node teste-skin.mjs` importando `lib/neko-skin.ts` e `lib/neko-skins/*.ts` direto (todos os embutidos passam; os ruins falham: fora da caixa, `d` com letra estranha, cor inválida, 500 formas, `format: 2`).
**Preview headless (Edge, host simulado):** cenas `neko-galeria` (cada bicho × 7 humores no fechado, com zoom), `neko-indicadores`, `neko-pendurado` (`display:'dynamic'`), `neko-sentado` (`bar:true` + `dock.apps:true`), `neko-jogo` (`{type:'game', on:true}`), `ajustes-neko-humores`, `ajustes-neko-aparencia`, `neko-quadros`; escalas `PREVIEW_DSF` 1, 1.275 e 1.5; abrir os PNGs (nada cortado, rosto distinguível em 24 px, painel 1000×440). **N1:** guardar PNGs da base antes de mexer e comparar bytes depois (para a piscada não cair no print: `Math.random = () => 0.999` e tirar os prints antes de ~7 s). **Medição de quadros (240 Hz):** no fechado, depois de 1 s, `document.getAnimations()` rodando com `iterations === Infinity` deve ser 0, e `requestAnimationFrame` contado por 5 s deve dar 0 chamadas fora de gesto; repetir no pendurado, no sentado e no dock.
*(Os scripts de preview base — `preview-ad.mjs`, `preview-fase-m.mjs`, `preview-fase-t.mjs` — moram num scratchpad temporário de outra sessão e podem sumir: ver a pergunta 13.)*

**Roteiro no notch real (orquestrador):** juntar, buildar, reiniciar o host; print com `CopyFromScreen` em 24 bits; humores (sessão trabalhando → óculos; Spotify → fone; 2–3 sessões → sombras; computer use → mouse; `claude-uso.json` com 85% → Cansado; `claude-limite.json` → Bravo; pedido de permissão → Curioso) em cada bicho e enfeite nos zooms P/M/G; dinâmico no topo (pendurado) e no dock (sentado); monitor externo a 100% ("Outra tela"); Modo Jogo sem fechar apps (criar `modo-jogo.ativo`); Gerenciador de Tarefas: GPU e CPU do `msedgewebview2` com o notch fechado antes e depois ≈ iguais; salvar Ajustes e reabrir o host mantém bicho e enfeites; N5: JSON na pasta `neko` aparece sem reiniciar, JSON quebrado mostra erro sem derrubar o notch.

## 6. Riscos
- **240 Hz:** qualquer `infinite` no fechado vira 240 quadros/s (classes de gesto só com `animation-iteration-count: 1` e teste de quadros obrigatório); o `feGaussianBlur` por cópia pesa com mais formas (sombras seguem sem filtro); o `motion` com mola usa rAF (só nas entradas).
- **`SetWindowRgn` recorta o desenho:** pendurado 30×22 e sentado 30×24; fechado tem 34 px com `overflow-hidden`; orelha alta, rabo, chapéu ou gesto que pula some pela metade → caixa segura 2..62, amplitude ≤ 2 px no dinâmico e print do pendurado e do sentado em toda onda.
- **24 px:** no externo são 24 px físicos e no P a 1,5 ~31; traço < 1 px some → rosto no mesmo lugar, "olho na cor do humor", enfeites grossos (`sw` ≥ 1,2).
- **Sombras:** a largura da pílula cresce com elas; bicho mais largo empurra a hora → manter a silhueta na mesma largura útil.
- **Modo Jogo:** nenhum gesto e nenhum timer rodando; em tela cheia o notch some; FPS e anti-cheat não são afetados.
- **Pacote importado = entrada não confiável:** a interface tem a ponte `postMessage` para o host (que mata processos, abre apps) → nunca `innerHTML`/`dangerouslySetInnerHTML`; nada de SVG cru, `href`, `style`, `filter` nem fonte vindos do arquivo; validação no host (tamanho) e na interface (formato).
- **Config apagada:** `ConvertFrom-UiNeko` monta do zero; esquecer um campo apaga a escolha → teste de ida e volta cobre.
- **Preview fora do repo** e **conflito com `feature/ai`** (contratos, `settings-extra.ps1`).

## 7. Perguntas para o Gustavo (com recomendação)
**Respondidas em 07/12:** 1 = N1 + N2 + N3, gestos depois; 2 = **raposa, urso/panda, robozinho e um gato em pixel art ("Neko retrô")**; 3 = "Neko" fixo; 4 = os 6 enfeites, fixos; 5 = o indicador vence; 6 = gestos "só nos eventos", "de vez em quando" opcional e desligado; 7 = sem poses; 8 = Modo Jogo com o controle verde; 9 = sem editor; 10 = pacotes (N5) depois; 11 = separar "Restaurar humores" e "Padrão"; 12 = cor fixa por bicho; 13 = resolvida pela AI-1 (preview em `notch2/ui/tools/`).
**Pixel art:** o "Neko retrô" é um bicho da N2 como os outros, desenhado numa grade de pixels com as formas que o formato da skin já aceita (se faltar retângulo, o planejador da N2 decide); o validador da skin e o aceite da N2 (legível em 22–44 px nas três escalas) valem igual.

1. Por onde começar: bichos novos ou mais vida no Neko atual? **N1 + N2 + N3** (bichos e enfeites), gestos depois.
2. Quais bichos? **Raposa, urso/panda e robozinho**, no mesmo estilo. Algum em pixel art?
3. Nome: "Neko" fixo para qualquer bicho, com o nome do bicho só no seletor? Recomendo "Neko" fixo.
4. Enfeites: recomendo 6, 1 por encaixe: **gorro, boné, coroa** (cabeça), **óculos escuros** (rosto), **laço, cachecol** (pescoço). Fixos ou mudando com a hora? Recomendo fixos.
5. Indicador × enfeite no mesmo lugar: **o indicador vence** enquanto ativo.
6. Gestos no fechado: padrão **"Só nos eventos"**; "de vez em quando" opcional e desligado.
7. Poses de verdade (deitado etc.): recomendo **não** por enquanto, só gestos.
8. Modo Jogo: manter o controle verde ou Neko de headset? Recomendo manter o controle.
9. Editor: basta escolher bicho e enfeites nos Ajustes + pacotes JSON? Recomendo **sem editor de formas**.
10. Pacotes importáveis (N5): agora? Recomendo **depois**, a não ser que queira trocar bichos com o ThinkPad ou os sócios.
11. "Restaurar tudo": separar em "Restaurar humores" (aba Humores) e "Padrão" (aba Aparência)? Recomendo separar.
12. Cor do corpo: fixa por bicho (contraste com o notch preto) ou escolhível? Recomendo fixa.
13. Levar o preview headless para `notch2/ui/scripts/` numa tarefa separada? Recomendo sim.

## 8. Fora de escopo
Editor visual de formas, desenho livre e importação de SVG cru; sprites PNG/GIF, Lottie e qualquer animação em loop no fechado, no dock ou no dinâmico; Neko nos avisos e seguindo o mouse; sons; loja ou download de skins pela internet; mudar a lógica dos humores (`moodFor`) ou dos indicadores (`nekoLook`) e humores novos; Linux (`feature/ai`) e divisão do `notch2.ps1` (AJ); documentação do formato para terceiros (só se pedir a N5).
