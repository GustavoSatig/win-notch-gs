# Neko › Mais vivo

> **Estado (01/01/2027): parcial.** Na main: parte 1 (olhos). **Ajuste de 01/01/2027:** o cartão do Neko não existe mais no painel do PC. Na parte 2, a reação ao clique vale no dock com o painel aberto e no Neko solto. Na parte 5, com "Painel: passar", solta-se pelo menu rápido (botão direito, "Soltar o Neko") ou pelos Ajustes; segurar e arrastar vale no dock e no "Painel: clicar". Planejador, só leitura, base `8ed23e4` (v0.11.0). Frente **Neko mais vivo**, 5 partes (âncoras NV1 a NV5). Slots de prévia **350 a 354** (conferir se estão livres). **[V]** conferido no código ou medido; **[S]** suposição. Se outra fase entrar antes, vale o nome da função, não a linha.
> Caminhos de interface: `notch2/ui/src`. Host: `notch2/host`. Continua `neko-novo.md` e obedece ao `consumo-minimo.md`.
> Do Coucou vem só a ideia. Nome, personagem, ícone e sons do Mochi são reservados. O Neko, as roupas e os gestos são desenhos nossos.

## 1. Objetivo / fora
1. Os olhos seguem o mouse em cima do notch, do dock ou do painel.
2. Ao clique, ele fica bravo. Se insistir, fica tonto.
3. Roupa da época trocando sozinha, com chave para desligar.
4. Solto na tela: sai do notch, fica num canto, lembra o lugar e volta quando o Claude pede algo.
5. Engole o arquivo que você solta no notch ou no dock.

**Fora:** som; voo animado entre o canto e o notch; olhos seguindo o mouse com o Neko solto ou fora da área do notch (exigiria ler o cursor num timer); arquivo solto no Neko da área de trabalho; gestos "de vez em quando" com ele solto; olhos e clique no pendurado e no sentado; Linux e celular.

**Limite duro:** nada em loop, nenhum gancho novo, nenhum timer rodando com o Neko no notch. Solto, só a piscada, que sai do WebView2 e passa para a janela dele.

## 2. Decisões

**Onde cada gesto vale**

| Lugar | Clique | Segurar 250 ms e arrastar |
| :--- | :--- | :--- |
| Dock | com o painel fechado, abre o painel como hoje e não reage; já aberto na mesma janela (clique que hoje não faz nada [V], `openLast`), reage | solta na tela |
| Faixa do notch | como hoje, nunca reage (o painel cobre a faixa) | solta na tela, só com "Painel: clicar" |
| Cartão do Neko no painel (aba Agora) | reage (hoje não faz nada [V]) | solta na tela |
| Solto | reage | arrastar direto muda de lugar; em cima do notch ou do dock, volta |
| Solto, botão direito | volta para o notch | |

- Mexer antes dos 250 ms continua arrastando o notch. No "Painel: passar" o painel abre em 140 ms (`OPEN_DELAY_MS`), por isso ali o Neko se pega pelo cartão do painel.
- **Reação:** os 3 primeiros cliques dão bravo (rosto `limit` do bicho, **na cor do humor de agora**, e a tremida que já existe; 1,2 s). O 4º em 2,5 s dá tonto (olhos em espiral e cambaleio; 2,5 s), e os cliques seguintes são ignorados até acabar. Nunca usa o vermelho nem a marca de raiva: esses dizem "limite do Claude acabou".
- Não reage no Curioso (há pedido esperando), no Modo Jogo nem com Gestos "Nenhum". Troca de humor cancela a reação.
- **Menos movimento no sistema:** o rosto muda, nada se mexe. Os olhos não seguem.

**Épocas** (dia local, inclusive nas pontas)

| Época | Quando | Cabeça | Rosto | Pescoço |
| :--- | :--- | :--- | :--- | :--- |
| Ano-Novo | 30/12 a 02/01 | `chapeu-festa` | | |
| Carnaval | sábado a quarta de Cinzas (47 dias antes da Páscoa é a terça) | | `mascara-carnaval` | |
| Festa junina | 01/06 a 30/06 | `chapeu-palha` | | `lenco-junino` |
| Halloween | 24/10 a 31/10 | `chapeu-bruxa` | | |
| Natal | 01/12 a 26/12 | `gorro-natal` | | |

- A época só preenche encaixe **vazio**. Enfeite escolhido fica, e os indicadores (óculos de trabalho, fone) continuam vencendo.
- Chave "Roupa da época": ligada por padrão. Os 6 enfeites novos também entram no seletor. A escolha salva nunca é alterada.

**Como fazer o Neko solto**

| Forma | Memória | CPU | Veredito |
| :--- | :--- | :--- | :--- |
| **Janela WPF transparente no próprio host, com imagens prontas** | **+1,2 MB; abre em ~55 ms [V]** | **parada ~0%; troca de imagem ~1,5 ms; gesto a 30 passos/s ~2,5% de um núcleo enquanto dura [V]** | **escolhida** |
| Mais um WebView2 (como o dock de "Os dois") | +20 a 40 MB [S] | passa pelo processo de GPU a 240 Hz | pesado; já para de desenhar quando as telas mudam |
| Aumentar a janela do notch | 0 | a mesma | não serve: 900x420 e a região recorta |
| Janela em C# com `UpdateLayeredWindow` | parecida com a WPF [S] | parecida | mais código para o mesmo resultado |

- Medição: processo separado, janela de 72x72 fora da tela, 3 rodadas, por ciclos (TSC de 2,304 GHz suposto). Piscar a cada ~5 s custa ~0,06% de um núcleo.
- O desenho continua na interface: ela transforma o SVG em PNG e manda ao host. Conferido no Edge sem janela, com o brilho dos olhos: 168 px, 1 a 5 ms, 16 KB por imagem [V]. Bichos, enfeites e pacotes valem sem código novo no host.
- Com `AllowsTransparency`, o clique no pixel vazio atravessa. Não precisa de `SetWindowRgn`.
- Nada de DLL nem C# novo: WPF do Windows e o `Notch2.Native` que já existe.

**Regras do solto**
- O Neko está **num lugar só**. Se a janela dele não está na tela, ele aparece no notch.
- Com ele fora, a faixa, o dock e o cartão mostram uma patinha apagada (`PawPrint`) no lugar. No dock ela continua sendo o botão que abre o painel.
- A janela é **destruída**, não só escondida: tela cheia em qualquer tela, Modo Jogo, anti-cheat aberto, `cs2` aberto, tela bloqueada ou apagada.
- **Claude chama** (permissão, pergunta ou plano): inclina por 900 ms e volta para o notch. 1 s depois de não haver mais pedido, vai de novo para o canto. Ao terminar um trabalho, só dá o pulinho no canto.
- Não vale quando o repouso é só o Neko (Notch · Neko, Dock · Neko ou Modo fino no Dock): ele volta, e o botão dos Ajustes fica desligado com o motivo.
- Primeiro lugar: canto de baixo à direita da tela do notch, acima do dock.

## 3. Arquivos e âncoras

### NV1 · Olhos que seguem o mouse (parte 1 de 5), P, interface
- **Novos:** `lib/neko-gaze.ts` (puro), `hooks/use-neko-gaze.ts`, `ui/tools/testes/neko-olhos.test.mjs`, cena `neko-olhos` (350).
- **Altera:** `components/mascot.tsx` (`Face`, linha 199; prop `lively`), `neko.tsx` (repassa `lively`), `closed-pill.tsx:128`, `dock-bar.tsx:426`, `side-cards.tsx` (`MascotCard`).

### NV2 · Clique e engolir arquivo (parte 2 de 5), M, interface, depois da NV1
- **Novos:** `lib/neko-poke.ts` (puro), `hooks/use-neko-poke.ts`, `lib/neko-events.ts`, `components/neko-reactions.tsx` (espirais e boca aberta), `ui/tools/testes/neko-clique.test.mjs`, cena `neko-clique` (351).
- **Altera:** `mascot.tsx`, `hooks/use-neko-gesture.ts` (`GestureName`, `GESTURE_MS`), `lib/neko-gesture-demo.ts` (`DEMO_ORDER`, `DEMO_LABEL`), `styles/neko-gestures.css`, `hooks/use-drop-guard.ts` (`drop`), `n4-gestos.test.mjs` (11 gestos viram 13, 12 animações viram o novo total).

### NV3 · Roupa da época (parte 3 de 5), M, interface
- **Novos:** `lib/neko-season.ts` (puro), `ui/tools/testes/neko-epoca.test.mjs`, cena `neko-epoca` (352).
- **Altera:** `lib/neko-accessories.ts` (6 enfeites), `components/neko-skin-provider.tsx`, `settings-neko-look.tsx`, `lib/neko-style.ts` (`DEFAULT_NEKO`), `lib/settings.ts` (`NekoSettings`, `RawNotchSettings`, `normalizeNekoLook`), `settings-index.ts`, `settings-pages.ts` (`neko.season`), `lib/remote-settings.ts` (`sanitizePatch`), `n3-enfeites.test.mjs` (6 enfeites viram 12).

### NV4 · Janela do Neko solto (parte 4 de 5), M, só host
- **Novos:** `neko-loose.ps1` (BOM), `testes/neko-solto.test.ps1`.
- **Altera:**
  - `notch2.ps1`: carga depois do `sleep.ps1`; roteador `Invoke-UiMessage`; `Update-ScreenState`, logo depois do `Update-NotchSleep`; `Add_Closed`.
  - `sleep.ps1`: última linha de `Set-SleepSignal`.
  - `settings.ps1`: `Get-NotchSettings`, `ConvertFrom-UiNotchSettings` e `Use-NotchSettings`.
  - `settings-extra.ps1`: `ConvertTo-NekoSettings`, `ConvertFrom-UiNeko`, `ConvertTo-UiNeko`.
  - `phone-settings.ps1:117`, `settings-transfer.ps1` (`$SETTINGS_FILE_NEVER`), `capabilities.ps1`.
  - Testes `neko`, `sono`, `capacidades-modulos`, `celular-ajustes`, `levar-ajustes`; `CONTRATOS.md`.
- Única parte que mexe em `host` e em `CONTRATOS.md`. **Leva também a chave da época**, para a NV3 não encostar no host.

### NV5 · Soltar e chamar de volta (parte 5 de 5), M, interface, depois das outras quatro
- **Novos:** `lib/neko-pick.ts` (puro), `hooks/use-neko-pick.ts`, `hooks/use-neko-loose.ts`, `lib/neko-pose.ts`, `components/neko-pose-source.tsx`, `ui/tools/testes/neko-solto.test.mjs`, cena `neko-solto` (353).
- **Altera:** `mascot.tsx` (prop `pose`), `notch.tsx`, `closed-pill.tsx`, `dock-bar.tsx`, `side-cards.tsx`, `hooks/use-notch-drag.ts` (`cancel`), `contracts/messages.ts`, `lib/capabilities.ts`, `settings-neko-look.tsx`, `settings-index.ts`, `settings-pages.ts`, `piscada.test.mjs` (a expressão do `useBlink`).

**Ordem:** NV1, NV3 e NV4 em paralelo, sem arquivo em comum. NV2 depois da NV1 (as duas mexem em `mascot.tsx`). NV5 por último. **Juntar a NV4 antes da NV3**: sem o host, desligar a época não fica salvo.

## 4. Contratos

**Config**
```json
"neko": { "...": "como hoje", "epoca": true },
"nekoSolto": { "ligado": false, "tela": "<chave>", "telas": { "<chave>": { "x": 0.98, "y": 0.96 } } }
```
- `neko.epoca` ↔ `neko.season`. Não booleano ou ausente = `true`.
- `ConvertFrom-UiNeko($msg, $kept)`: sem `season` na mensagem, mantém o salvo. `settings.ps1:223` e `phone-settings.ps1:117` passam o `$kept`.
- **O celular nunca manda `season`:** `sanitizePatch` tira a chave antes de enviar. Assim a ponte, a lista de chaves do host e um PC desatualizado não recusam o pedido (os três recusam chave desconhecida [V]).
- `nekoSolto` fica fora de `neko`, porque o `ConvertFrom-UiNeko` monta tudo do zero e apagaria. Só o host escreve; passa por `$kept`. Não entra em perfil nem no arquivo de levar ajustes. `x` e `y` vão de 0 a 1 do espaço livre da tela.

**Capacidade:** `nekoLoose` (função carregada). Na interface entra em `ONLY_IF_SAID`: ausente = não existe.

**Mensagens**

| Tipo | Sentido | Campos |
| :--- | :--- | :--- |
| `nekoLoose` | U→H | `{ action: 'drag' }` (botão ainda apertado: o host segue o cursor) · `'loose'` (último lugar) · `'home'` · `{ action: 'call', on }` |
| `nekoPose` | U→H | `{ blink, poses: { open, blink, angry, dizzy } }`, cada uma `data:image/png;base64,…` de 192x192 |
| `nekoReact` | U→H | `{ pose: 'angry' \| 'dizzy' \| null, gesture: 'hop' \| 'tilt' \| 'shake' \| 'dizzy' \| null, ms }` |
| `nekoLoose` | H→U | `{ loose, shown }`, no `ready` e quando muda |
| `nekoPoked` | H→U | `{}`: clicaram no Neko solto; quem decide a reação é a interface |

- O host confere: ação e gesto em lista fechada, prefixo do PNG, até 200 KB por imagem, lado até 512 px, `ms` de 0 a 3000. Guarda as últimas poses na memória e as reusa ao recriar a janela. Nada disso vai para o log nem para o celular (o espelho só leva tipos da lista dele [V]).

**Funções puras**
- `gazeOffset(dx, dy, max): [x, y]`: 8 direções e centro; centro a menos de 14 px do bicho. Máximo 3 x 2 unidades; com óculos 2,2 x 1,5; em pixel art, passos de 2.
- `createPoke(clock)`: `poke(): 'angry' | 'dizzy' | null` e `reset()`.
- `easterDate(ano)`, `seasonFor(date): Season | null`, `withSeason(choice, season)`.
- `createPick(timers)`: `down(x, y)`, `move(x, y): 'none' | 'cancel' | 'drag'`, `up()`. 250 ms parado (até 6 px) pega; depois disso, 8 px soltam.

## 5. Passos

**NV1**
1. Os olhos entram num `<g className="neko-gaze">` em volta de `.mascot-eyes` e de `.mascot-scan`. Valem De boa, Focado e Curioso; os outros rostos têm olho fechado.
2. O hook escreve o atributo `transform` direto no elemento, **sem estado do React**, procurando `.neko-gaze` a cada escrita (a troca de humor remonta o grupo).
3. `onSurfaceEvent('pointermove')` passivo. Só age se o evento é do mesmo documento do Neko. No máximo uma escrita a cada 50 ms (pelo `timeStamp`) e só quando a direção muda.
4. Sem movimento por 1,5 s, volta ao centro, com um único `setTimeout` que se encerra. Resolve também a saída do mouse que o WebView2 às vezes perde.
5. Desliga com janela escondida, menos movimento, Modo Jogo, arrasto ou Gestos "Nenhum".
6. `lively` só na faixa, no dock e no cartão do painel. Nunca nas prévias nem nas listas de bichos.

**NV2**
1. Dois gestos novos no CSS, uma vez só, até 1 s, `transform` e `opacity`, nomes `neko-*` (o `playStepped` já os leva a 30 passos/s): `dizzy` (cambaleio para os dois lados, com a amplitude do `sway`) e `gulp` (abre a boca, engole, amassa).
2. `onClick` no SVG com `lively`, **sem** `stopPropagation` nem `preventDefault`. Só conta se `svg.ownerDocument.querySelector('.notch[data-open="true"]')` já existia no clique.
3. A reação troca o rosto e usa a classe do gesto no lugar da de `motionClass`; no fim, volta. Precisa do próprio `playStepped`, porque o cartão do painel usa `animated` e ali o `useNekoGesture` não age.
4. Espirais e boca são desenhadas a partir de `anchors.eyes` e servem nos 5 bichos e nos importados.
5. Engolir: depois do `sendFiles`, `emitNekoEvent('gulp', documento)`. Só o Neko daquela janela toca, pelo `start()` normal (respeita as pausas). Arquivo recusado não toca. O realce "Soltar para mandar ao celular" fica igual.
6. "Ver os gestos" passa a 13.

**NV3**
1. Datas e Páscoa em funções puras; a data vem de fora.
2. Os 6 enfeites no formato de sempre: caixa 2..62, traço de 1,2 ou mais, legíveis em 24 px.
3. O provider usa `useClock(60_000)` e memoriza pelo id da época. Os filhos só redesenham quando a época muda.
4. Em Aparência: chave "Roupa da época", com "Agora: Natal, até 26/12" quando houver. O "Padrão" volta a ligada.

**NV4**
1. Puras: `ConvertTo-NekoLoose`, `Get-NekoLoosePlace` (fração ↔ pixels, presa à área útil e acima do dock), `Test-NekoLooseAllowed`, `Test-NekoPose`, `Get-NekoGestureFrame($name, $t)`.
2. `Sync-NekoLoose` decide tudo: solto, sem chamada, com poses e permitido = cria ou mantém; senão destrói. Manda `nekoLoose` só quando muda. É chamado nos três pontos da §3 e no `ready`.
3. Permitido = interface pronta e nenhum de: `$script:gameOn`, `$script:fullscreen`, `$script:screenLocked`, `$script:displayOff`, `stateWatch.AnticheatOn`, `stateWatch.GameExeOn`.
4. Janela de 78 DIPs vezes o zoom P/M/G, imagem de 70. Sem foco, fora do Alt+Tab (`0x08000080`), por cima das outras. **Não** usar `Set-NotchWindowStyle`, feita para janela sem `AllowsTransparency`.
5. Arrastar: timer de 15 ms só com o botão apertado, no molde do `$dragTimer`, lendo `Cursor()` e `PrimaryButtonDown()`. Trocar de tela pelo `Displays.At`. Soltar dentro dos `hitRects` do notch ou do dock = voltar.
6. Piscar: um timer de 3,5 a 7 s com a janela na tela e `blink` verdadeiro; 150 ms fechado. Gesto: timer de 33 ms que para sozinho em até 1 s. **Nada de Storyboard** (animaria a 240 Hz).
7. Destruir a janela para todos os timers dela. `Stop-NekoLoose` no fechamento do notch.

**NV5**
1. Apertar no Neko cancela a abertura pendente do painel. Ao pegar, `drag.cancel()`. Ao passar 8 px, fecha o painel e manda `drag`. O clique que sobra é engolido, como em `use-notch-drag.ts`.
2. `pose` no `Mascot`: congela (sem piscada, sem gesto) e põe em linha o `transform-origin` e o `transform-box` dos olhos, que hoje vêm do CSS e sumiriam na imagem.
3. `neko-pose-source.tsx` só existe com o Neko solto. Desenha as 4 poses num bloco escondido, com `viewBox="-8 -8 80 80"`, serializa, passa pelo canvas e manda quando o visual muda (humor, bicho, enfeites, cor, indicadores).
4. Troca de humor: reusar `eventGesture`; `hop2` vira `hop`, e o que não está na lista do host não é mandado. Com menos movimento, `gesture: null`.
5. `call` segue haver pedido do Claude pendente.
6. Ajustes › Neko › Aparência: linha "Na área de trabalho", com "Soltar" ou "Voltar para o notch" e uma frase que explica segurar, arrastar e botão direito.

## 6. Testes da executora
- **Interface:** `tsc`, lint, `node --test` do teste novo mais `n3-enfeites`, `n4-gestos`, `gestos-passos`, `piscada`, `neko-skin`, `envio-arquivo`, `ajustes`, `notch-remoto`.
- **NV1:** 8 direções, passos do pixel art, 1.000 movimentos na mesma direção = 1 escrita, nenhum temporizador depois de 1,5 s, evento de outra janela ignorado.
- **NV2:** 3 cliques bravo, 4º tonto, espera zera; painel fechado não conta; no Curioso não reage; amplitudes dentro da caixa em todo bicho, humor e enfeite.
- **NV3:** pontas de cada época, virada do ano, Carnaval de 2027 a 2030, enfeite escolhido fica, pedido do celular sem `season`.
- **NV4:** parser, BOM, `host-lint`, `neko-solto`, `neko`, `sono`, `capacidades-modulos`, `celular-ajustes`, `levar-ajustes`, `perfis`. Janela por fábrica trocável: **nenhuma janela na tela**. Cobrir cada motivo de sumir, a volta, poses ruins, tela desconectada, ida e volta do `nekoSolto`.
- **NV5:** pega, cancela e solta; `call` liga e desliga; patinha; capacidade ausente = nada muda.
- **Cenas (a orquestradora roda):** os 5 bichos em 24 e 34 px, escalas 1, 1,275 e 1,5.

## 7. Como medir o gasto
Três rodadas de 120 s, na tomada, mesmo humor "De boa", sem música, notch aberto há 5 min. Comparar só números do mesmo método: o `medir-notch.ps1` dá ~30% a mais que os ciclos do `consumo-minimo.md` §1. Diferença abaixo de 0,3 ponto é oscilação.

| Cena | Aceite |
| :--- | :--- |
| Antes, na `main` | base do dia (~2,7% por ciclos) |
| Tudo junto, Neko no notch, mouse longe | igual à base; meta geral continua 2,2% |
| Neko solto e parado | igual à base ou menor; host até +5 MB |
| Mouse passeando no dock por 60 s | até 3 pontos acima da mesma cena antes [S]; volta à base em 2 s |
| Solto com a tela bloqueada | janela não existe; igual ao sono de hoje |

No fechado, `requestAnimationFrame` e animações infinitas continuam em zero (a cena `n4-gestos` já confere). Passou do aceite, a parte não entra.

## 8. Roteiro real (orquestradora, avisando o Gustavo antes)
1. Passear o mouse no dock e no painel: olhos acompanham e voltam ao centro.
2. Dock: clicar no Neko abre o painel na hora. Com ele aberto, 1 clique bravo, 4 rápidos tonto.
3. Soltar um arquivo na faixa e no dock: engole e o envio ao celular segue normal.
4. Desligar e ligar a época; reiniciar o notch e conferir que ficou salvo.
5. Segurar e arrastar para fora; mudar de lugar; botão direito; soltar em cima do notch; reiniciar e ver se lembra.
6. Pedido de permissão com ele solto: volta, e depois de responder vai para o canto.
7. Vídeo em F11, Modo Jogo ligado pelo botão, só com ele presente, Win+L: some e volta sem roubar o foco.
8. Monitor externo a 100%, ligar e desligar; "Os dois"; tamanhos P, M e G.
9. Com a FACEIT e o anti-cheat abertos: a janela não existe (só olhar a lista de janelas do próprio notch).

## 9. Riscos
1. **Anti-cheat e janela por cima:** por isso destruir, não esconder. O anti-cheat é lido a cada 5 s, então a janela pode ficar até 5 s depois de ele abrir.
2. **Escopo do PowerShell:** um tique de timer enxerga variáveis de quem está rodando. Na medição, um `$a` local trocou a imagem por um número. Usar `$script:` com nomes próprios.
3. **`{}` no JSON do 5.1:** calcular antes os campos nulos (`host-lint`, checagem 10).
4. **Duas escalas de tela:** posição sempre em pixels pela escala da tela de destino. Conferir o redimensionamento da janela transparente ao trocar de tela [S].
5. **Arrasto que começa no WebView2:** o `pointerup` pode não chegar. O estado limpa também com a mensagem `nekoLoose`.
6. **Legibilidade em 24 px:** olho anda ~1 px e espiral pequena vira mancha. Se não ler, tonto vira dois anéis.
7. **Cor:** bravo do clique não pode parecer "limite acabou". Conferir nos 7 humores.
8. **Pacote importado** com id igual a um enfeite novo passa a ser recusado, com o aviso de sempre.

## 10. Perguntas ao Gustavo
Sem resposta, vale a recomendação.
1. **Solto fica por cima das janelas ou só no fundo da área de trabalho?** Recomendo por cima: no fundo, qualquer janela maximizada o esconde.
2. **Roupa da época ligada de fábrica?** Recomendo sim, com a chave em Ajustes › Neko › Aparência.
