# Música › Progresso em onda e capa como disco (parte única)

> **Estado (29/12/2026): parcial.** Na main desde 29/12; falta o notch real e a medição (§7.3). Ver `docs/quadro.md`. Base `main` em `7173ee8`. **[V]** = conferido no código. **[S]** = suposição.
> Caminhos sem prefixo são de `C:\Projetos\Pessoal\note-setup\notch2\ui`. Se outra fase entrar antes, vale o nome da função, não a linha.

Só interface. Nada de host, contrato de mensagens ou config.

## 1. O que existe hoje [V]

| Onde | Como é | Código |
| :--- | :--- | :--- |
| Cartão da Agora | capa 84 px (raio 16), selo do app, onda de 12 px | `src/components/media-card.tsx:77-168` |
| Tela Música | capa 200 px (raio 22), onda de 20 px | `src/components/media-view.tsx:26-109` |
| Notch fechado e dock | capa de 20 px + 4 barrinhas que animam uma vez | `src/components/closed-pill.tsx:272-284` |
| Celular | o mesmo `MediaCard`, com a onda parada e só desenho | `src/phone/notch-remote.tsx:130` |
| Prévia dos Ajustes | onda parada | `src/components/style-preview.tsx:109` |

A onda (`MediaWave`, `src/components/media-parts.tsx:117-233`) já tem clicar, arrastar com balão, setas de 5 s, `role="slider"` e um envio só ao soltar. **Tudo isso fica igual.** O que difere do Setupy: o resto também é ondulado, não há ponto e a capa é quadrada.

## 2. O que muda para o usuário

1. **Onda:** a parte tocada continua ondulando. O resto vira uma **linha reta fina**. Um **ponto** marca a posição.
2. **Capa como disco:** disco escuro com sulcos e reflexo, e a capa redonda no centro. Tocando, só a capa gira, devagar (uma volta em 12 s).
3. O botão de abrir a Música, o selo do app, a troca suave de faixa e o escurecer ao pausar continuam.

### Onde entra e onde não

| Lugar | Onda nova | Disco |
| :--- | :--- | :--- |
| Cartão da Agora (notch ou painel no dock) | sim | sim, 84 px |
| Tela Música | sim | sim, 200 px |
| Celular (Agora espelhada) | sim, parada e sem arrastar, como hoje | sim, parado |
| Prévia em Ajustes › Estilo | sim, vem de graça | não tem capa |
| Notch fechado, dock e pílulas da tela Música | não tem onda | **não**: a 20 px não se vê sulco, e o fechado não pode ganhar movimento |
| "Nada tocando" | não | não: continua o ícone cinza |

### Casos

| Caso | Onda | Capa |
| :--- | :--- | :--- |
| Tocando | anda no nível Fluido; parada no Equilibrado; reta na Economia (como hoje) | gira só no Fluido |
| Pausada | reta, com o ponto | para no ângulo em que está, encolhe e escurece |
| Sem duração (ao vivo, rádio) | inteira acesa, "Ao vivo", **sem ponto e sem linha do resto** | disco |
| Sem capa | normal | disco com o ícone do app no centro, **sem girar** |
| **Capa larga** (vídeo 16:9: lado maior passa de 1,15 do menor) | normal | **fica como hoje**, quadro com a imagem inteira. Disco só para capa quadrada |
| App que não deixa pular (`canSeek` falso) | ponto aparece, mas não arrasta | normal |

## 3. Desenho exato

**Onda** (em `MediaWave`)
- Resto: linha de 2 px (`REST_STROKE`), centrada, `rgba(255,255,255,0.38)`, de `left: p%` até o fim. Fora do recorte da parte acesa. Contraste de pelo menos 3:1 sobre o cartão. Não ondula nem anda.
- A camada ondulada apagada (`dim`, :218) **sai**. A acesa continua, recortada por `clip-path`.
- Ponto: `<div data-part="wave-dot" aria-hidden>`, redondo, 10 px no cartão e 12 px na tela Música (`height >= 14 ? 12 : 10`), na cor da onda (`custom ?? '#FFFFFF'`).
  - Fica **fora** do contêiner com `overflow-hidden`, com `left: p%`, `top: 50%` e `translate(-50%, -50%)`.
  - Passa 5 ou 6 px das pontas da onda: cabe no vão de 8 px até o tempo. Não compensar o `left`, senão o ponto sai de baixo do ponteiro.
  - Arrastando: `scale(1.2)`, sem transição.
  - **Tem de ser `div`:** a cena `musica-responde` lê o primeiro `span` dentro da onda como o balão.
- `p` é o `shown` que já existe (arrasto, depois ponto segurado, depois posição real).
- Tela Música: `height` passa de 20 para **14** (`media-view.tsx:92`). Com 20, a crista terminaria solta, longe do ponto.

**Disco** (componente novo)
- Base `#0B0B0E`, contorno interno `rgb(255 255 255 / 0.12)` de 1 px.
- Sulcos: `repeating-radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.045) 0 1px, transparent 1px 3px)`.
- Reflexo: `conic-gradient(from 20deg, transparent 0deg, rgb(255 255 255 / 0.10) 28deg, transparent 60deg, transparent 180deg, rgb(255 255 255 / 0.08) 208deg, transparent 240deg)`.
- Tudo em estilo em linha: o app do celular **não carrega** `index.css` nem `polish.css`. Base, sulcos e reflexo são parados; no disco de verdade a luz também não gira.
- Rótulo (a capa): 64% do disco (54 px em 84, 128 px em 200), `object-cover`, redondo.
- Furo central parado: 5 px em 84 e 10 px em 200, cor da base, anel `rgb(255 255 255 / 0.15)`.
- Selo do app: centro na beirada do disco, `right` e `bottom` = `Math.round(size * 0.146 - seal / 2)` (1 px e 12 px). Sem disco, continua `-right-1 -bottom-1`.
- O escurecer da pausa usa raio 9999 quando é disco.

## 4. Movimento e custo

- **Um relógio só** para onda e disco: 24 passos por segundo (42 ms), num `setInterval` único. Os dois mudam na mesma tarefa, então o disco não pede quadros a mais. Sem `requestAnimationFrame` e sem animação CSS infinita, que daria 240 quadros/s nesta tela.
- O disco muda só `transform: rotate()` de um elemento, com `will-change: transform` **apenas enquanto gira**.

| Situação | O que para |
| :--- | :--- |
| Notch fechado ou painel fechado | tudo: os componentes nem existem |
| Pausa, sem capa, capa larga | o disco (a onda também, na pausa) |
| Modo Jogo | nível vai a Economia: onda reta, disco parado |
| "Menos movimento" do Windows com Movimento em Automático | Economia: idem |
| Movimento Equilibrado | onda ondulada parada, disco parado |
| Tela cheia | o notch some; além disso o relógio não faz nada com `document.hidden` |
| Celular | sempre parado (`useRemote()`) |

**Contexto [S]:** as barras que seguem o som (`LiveBars`) já mantêm a tela compondo enquanto toca, com transições de 100 ms emendadas. O disco deve somar pouco; a medição decide. Não mexer em `LiveBars`.

## 5. Arquivos

**Novos, exclusivos**

| Arquivo | Conteúdo |
| :--- | :--- |
| `src/lib/media-tick.ts` | Puro: `MEDIA_TICK_MS = 42` e `onMediaTick(fn: (seconds: number) => void): () => void`. Liga o `setInterval` no primeiro ouvinte e desliga no último |
| `src/components/vinyl-disc.tsx` | `VinylDisc({ size, spinning, children })` |
| `tools/scenes/musica-disco.mjs` | Cenas da §7.2 |

**Alterados**

| Arquivo | Mudança |
| :--- | :--- |
| `src/lib/media-look.ts` (perto de :40) | `REST_STROKE = 2`, `DISC_LABEL = 0.64`, `DISC_DEG_PER_S = 30`, `isWideCover(w, h)`, `nextDiscAngle(angle, dt)` |
| `src/components/media-parts.tsx` | `MediaArt` (:14) ganha `fit?: 'contain' \| 'cover'` (padrão `contain`); `TrackArt` (:41) ganha `disc?: boolean` (padrão `false`); `MediaWave` (:117) |
| `src/components/media-card.tsx:119` | `disc={!tone.wide}` |
| `src/components/media-view.tsx:84,92` | `disc={!tone.wide}` e `height={14}` |
| `src/hooks/use-cover-tone.ts` | devolve também `wide`; guarda o último resultado |
| `tools/testes/musica.test.mjs:79-90` | o relógio mudou de arquivo |

**Não tocar:** `closed-pill.tsx`, `style-preview.tsx`, `polish.css`, `index.css`, `phone.css`, `use-swipe-track.ts`, `use-media-peak.ts`, host, Linux, ponte.

**#156 e fase dos temas:** nenhum arquivo em comum. `panel-view.tsx:200,214` só usa `MediaView` e `MediaCard`, e as props deles não mudam.

## 6. Passos

1. **`media-look.ts`.**
   - `isWideCover(w, h)`: `false` se algum lado não for maior que zero; senão `Math.max(w, h) / Math.min(w, h) > 1.15`.
   - `nextDiscAngle(angle, dt)`: `dt` limitado entre 0 e 0,2 s, resultado em módulo 360. O limite evita um salto depois de o relógio parar.
2. **`media-tick.ts`.** Cada passo sai cedo com `typeof document !== 'undefined' && document.hidden`. O valor entregue é `performance.now() / 1000`, lido uma vez e igual para todos os ouvintes. Usar `setInterval`/`clearInterval` globais, para o teste no Node.
3. **`MediaWave`.**
   - Trocar o `setInterval` do efeito (:132-145) por `onMediaTick`, com a mesma conta (`WAVE_SPEED` 36). Com `moving` falso, a posição volta a 0, como hoje. Tirar `WAVE_TICK_MS`.
   - Tirar a camada `dim` e o ref dela. Pôr a linha do resto e o ponto, os dois só com `shown !== null`.
   - Não mexer nos eventos, no `aria-*`, no `data-no-drag`, no balão nem na altura clicável (`height + 12`).
4. **`use-cover-tone.ts`.**
   - `wide = isWideCover(img.naturalWidth, img.naturalHeight)`, calculado no mesmo `onload`. Sem capa ou antes de carregar, `false`.
   - Guardar o último `{ src, accent, wide }` numa variável do módulo e usá-la como estado inicial, para a capa larga não piscar como disco ao reabrir o painel. A conferência `tone.src === src` continua.
5. **`vinyl-disc.tsx`.**
   - Camadas da §3 e `data-part="vinyl"`. O rótulo é um `div` com `data-part="vinyl-label"`, recortado em círculo, que recebe `children`.
   - Ângulo e último instante em `useRef`. Com `spinning`, assinar `onMediaTick` e escrever `transform` pelo ref, sem render do React. Ao parar, zerar só o último instante: o ângulo fica.
   - Não pôr `transform` no `style` do React, senão um render apagaria o ângulo.
6. **`TrackArt`.**
   - `const spinning = disc && Boolean(cover) && media.playing && level === 'fluid' && !remote`.
   - Com `disc`, a capa antiga e a nova ficam **dentro do mesmo rótulo giratório**, com o fade `.art-in` de hoje. O disco não recomeça a cada faixa e a capa que sai não endireita de repente.
   - Dentro do disco: `MediaArt` do tamanho do rótulo, `radius={9999}`, `fit="cover"`. O ícone do app, quando não há capa, continua inteiro.
   - `.art-pause` continua por fora, do tamanho `size`: as cenas medem por ela.
   - Sem `disc`, o desenho de hoje, sem diferença.
7. **Cartão e tela Música**, depois testes e cenas.

## 7. Testes

### 7.1 A executora roda
Em `notch2/ui`: `npx tsc -b --noEmit`, `npm run lint` e `node --test tools/testes/musica.test.mjs tools/testes/aparencia.test.mjs tools/testes/superficie-dupla.test.mjs tools/testes/notch-remoto.test.mjs`.

**Em `musica.test.mjs`:**
- `isWideCover`: 300×300, 300×270, 1280×720, 720×1280, 0×0.
- `nextDiscAngle`: 1 passo de 42 ms; volta completa; `dt` de 5 s anda no máximo 6°; `dt` negativo não anda.
- `onMediaTick` com relógio falso do `node:test`: dois ouvintes, um `setInterval` só; os dois recebem o mesmo valor; sair o último desliga; entrar de novo religa.
- "Nada anima em loop": incluir `vinyl-disc.tsx` e `media-tick.ts` na lista sem `infinite` e sem `requestAnimationFrame`. `42`, `clearInterval` e `document.hidden` passam a ser procurados em `media-tick.ts`.
- `spinning` exige `media.playing`, `level === 'fluid'` e `!remote` (por texto, como a onda em :92).
- `closed-pill.tsx` não usa `VinylDisc` nem `TrackArt`.
- Os testes atuais de seek, slider e celular continuam **sem mudança**.

### 7.2 Cenas (a executora escreve, a orquestradora roda; slot 281)
Molde: `musica.mjs`. Em M (900×420) e G (782×365):
- `musica-disco`: tocando, pausada, sem capa, ao vivo, capa 16:9, título longo e duas mídias. Conferir: `[data-part="vinyl"]` existe em todos menos no 16:9; `.art-pause` continua 84 (77 em pausa) e 200; nada cortado; ponto e linha existem, menos no ao vivo.
- `musica-disco-gira`: no Fluido o `transform` do rótulo muda em 400 ms; pausada, Equilibrado, Economia e sem capa não muda; trocar de faixa não zera o ângulo; painel fechado, 2 s depois, `document.getAnimations()` sem nada rodando.
- `musica-disco-ponto`: em 0%, 50% e 100% o centro do ponto bate com a posição (±1 px) e o ponto não encosta nos números; arrastando, segue o ponteiro.
- `musica-disco-temas`: uma foto no tema Minimal (fundo quase igual ao disco) e outra com destaque fixo.

Rodar também, sem mudar o que esperam: `musica`, `musica-responde-*`, `dois-dedos`, `aparencia-*`, `celular-notch`, `superficie-dupla`. Se uma falhar, conferir antes se já falhava na build limpa.

### 7.3 Notch real (orquestradora)
1. Spotify e navegador (YouTube e YouTube Music): disco nas quadradas, quadro inteiro nas largas.
2. **[S]** Conferir se a capa do Spotify vem com a faixa "Spotify" embaixo. Se vier, o centro do disco sai deslocado: anotar e decidir depois, não corrigir nesta fase.
3. Clicar, arrastar e usar as setas na onda; dois dedos na capa; botão de abrir a Música.
4. "Os dois": painel aberto no notch e depois no dock.
5. Modo Jogo, Movimento em cada nível, "menos movimento" do Windows, tela cheia.
6. Celular: disco e onda parados.
7. **Custo**, mesma música, painel aberto com o mouse em cima, 30 s cada, versão antiga e nova alternadas, duas vezes:
   `powershell -ExecutionPolicy Bypass -File scripts\medir-notch.ps1 -Cena musica-antes -Segundos 30` e depois `-Cena musica-depois`; comparar com `-Comparar`.
   - Tocando: no máximo **+1 ponto** de um núcleo no total e **+1 ponto** de GPU 3D.
   - Pausada e fechado: iguais, dentro da variação entre as rodadas.
   - Passou do limite: `spinning` vira `false` fixo e o disco fica parado. Onda e desenho ficam.

## 8. Riscos

| Risco | Tratamento |
| :--- | :--- |
| Capa redonda corta os cantos | É o desenho que ele escolheu; vídeos não são cortados. Pergunta 1 |
| Serrilhado nos sulcos com escala de 150% | Linhas de 1 px bem fracas; conferir na foto em M e G |
| Disco sumir em fundo quase preto | Contorno e reflexo; cena no Minimal |
| Ponto parecer arrastável onde não dá | Sem cursor de mão e sem foco, como hoje |

## 9. Fora
Disco no notch fechado ou no dock, braço de toca-discos, ligar e desligar o disco nos Ajustes, letra da música, girar o disco com o mouse, arrastar pelo celular, mexer nas barras do som.

**Desfazer:** reverter o commit; nada foi salvo em config.
