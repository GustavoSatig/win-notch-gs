# Plano: Mão rápida

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 24/12/2026, base `main` em `acd4f91` (v0.9.0). Só leitura: nada foi alterado, buildado nem medido.
> **[V]** = conferido no código. **[S]** = suposição, conferir antes de depender.
> Âncoras: **MR1 a MR5**. Sessões: `Hub - notch #127` em diante. Slots de prévia: **190, 195, 196, 197 e 198** (191 a 194 já são de outras cenas [V]).
> Caminhos sem prefixo são de `C:\dev\win-notch-gs\notch2\ui\src`; `host/` é `C:\dev\win-notch-gs\notch2\host`.
> Lidos: `CLAUDE.md`, `executor.md`, `docs/planos/notch-mais-vivo.md`, `docs/planos/neko-novo.md`. Só por trechos: `CONTRATOS.md`, `claude-cartao.md`, `docs/quadro.md`, `LOG.md`. `NOTCH2.md` não foi lido inteiro.

## 1. Fases

| Âncora | Nome | Tam. | Host? | Depende de | Slot |
|---|---|---|---|---|---|
| MR1 | Mão rápida › Roda do mouse no volume (parte 1 de 5): **juntada em 24/12** | M | **sim** | nada | 190 |
| MR2 | Mão rápida › Dois dedos trocam a música (parte 2 de 5): **juntada em 24/12** | P | não | nada | 195 |
| MR3 | Mão rápida › Responder pergunta pelo teclado (parte 3 de 5): **juntada em 24/12** | M | **sim** | MR1 juntada | 196 |
| MR4 | Mão rápida › Neko acenando (parte 4 de 5): **juntada em 24/12** | P | não | nada | 197 |
| MR5 | Mão rápida › O que mudou (parte 5 de 5): **juntada em 24/12** | M | não | MR4 juntada | 198 |

| Âncora | Arquivos novos | Arquivos que altera |
|---|---|---|
| MR1 | `lib/wheel-volume.ts`, `hooks/use-wheel-volume.ts`, `host/testes/roda-volume.test.ps1` | `notch.tsx`, `notch-surface.tsx`, `panel-view.tsx`, `closed-pill.tsx`, `status-icons.tsx`, `settings-general.tsx`, `use-key-osd.ts`, `lib/key-osd.ts`, `lib/settings.ts`, `settings-pages.ts`, `settings-index.ts`, `lib/capabilities.ts`, `lib/remote.ts`, `contracts/messages.ts`, `host/device.ps1`, `host/notch2.ps1`, `host/settings.ps1`, `host/capabilities.ps1`, `linux/capabilities.js`, `CONTRATOS.md` |
| MR2 | `lib/swipe.ts`, `hooks/use-swipe-track.ts` | `media-card.tsx`, `media-view.tsx` |
| MR3 | `lib/ask-keys-channel.ts`, `hooks/use-card-settled.ts`, `hooks/use-question-keys.ts` | `lib/ask-keys.ts`, `use-ask-keys.ts`, `question-form.tsx`, `peeks.tsx`, `notch.tsx`, `settings-keys.tsx`, `contracts/messages.ts`, `host/ask-keys.ps1`, `host/mic-key.cs`, `CONTRATOS.md` |
| MR4 | `lib/neko-greeting.ts` | `use-neko-gesture.ts`, `neko-gesture-demo.ts`, `mascot.tsx`, `styles/neko-gestures.css` |
| MR5 | `data/novidades.json`, `lib/whats-new.ts`, `hooks/use-whats-new.ts`, `components/whats-new.tsx`, `scripts/notas-release.mjs` | `notch.tsx`, `lib/surface.ts`, `surface-owner.ts`, `card-stack.ts`, `notch-modes.ts`, `lib/notices.ts`, `notices-view.tsx`, `settings-about.tsx`, `settings-pages.ts`, `settings-index.ts`, `docs/release-notas-modelo.md`, `.github/workflows/release-ui.yml`, `CONTRATOS.md` |

**Ao mesmo tempo, sem disputar arquivo:** MR1, MR2 e MR4. Depois MR3 e, por último, MR5.
- MR3 e MR5 disputam `notch.tsx` e `CONTRATOS.md` em trechos separados. Se houver pressa, rodam juntas e a MR3 entra primeiro.
- MR5 fica por último também porque leva o texto das outras quatro.

**Fora:** gancho de mouse ou teclado, gesto na faixa fechada para trocar música, roda para brilho, atalhos no Linux, buscar notas pela rede.

## 2. MR1: Roda do mouse no volume

**Hoje**
- O painel abre 140 ms depois de o mouse chegar, no modo "Passar", que é o padrão [V] (`notch.tsx:142`, `lib/settings.ts:258`). A roda só na faixa fechada quase nunca valeria nesse modo.
- A barra `volume` já existe, por cima do cabeçalho com o painel aberto [V] (`panel-view.tsx:216`).
- `nextVolume` anda 2 pontos por evento, sem olhar o tamanho do giro [V] (`lib/dock.ts:245`). No touchpad são dezenas de eventos por gesto.

**Decisões**
1. **Vem ligada.** Desliga em Ajustes › Geral › "Roda do mouse no volume" (há espaço na coluna da direita; a página Teclado está cheia).
2. **Onde vale:** na faixa fechada, na própria barra `volume` aberta pela roda, e nos **52 px de cima do painel** (o cabeçalho, onde nada rola [V]). Assim funciona nos dois jeitos de abrir.
3. **Toque sem querer:** o gesto precisa **começar** em cima do notch. Roda nos primeiros 250 ms depois de o mouse chegar é ignorada, e cada giro ignorado recomeça os 250 ms. Quem vinha rolando a página não mexe no som.
4. **Só roda de mouse, touchpad não.** No touchpad o sentido "natural" ficaria invertido e a inércia continuaria mudando o som. Critério: `wheelDeltaY` diferente de zero e múltiplo de 120, que não depende do zoom P/M/G [S]. Mouse de rolagem contínua conta como touchpad e é ignorado.
5. Ctrl, Shift, Alt ou botão apertado: ignorado (cobre o arrasto do notch).

| Situação | O que acontece |
|---|---|
| Modo fino e Neko pendurado | a linha e o Neko não respondem; com o painel aberto, o cabeçalho responde |
| Modo Jogo | não vale (a barra já não aparece em jogo [V]) |
| Tela cheia, sono | o notch está escondido, não há evento |
| Cartão na tela (pedido, aviso) | não vale; só a barra `volume` |
| Só dock e dock de "Os dois" | igual a hoje: ícones de status. No resto do dock a roda segue fechando a prévia das janelas [V] |
| Em chamada | vale |
| Celular | não aparece (`drop`) |
| Linux | não aparece (capacidade `volumeStep: false`); os ícones de status seguem como hoje |

**Contratos**
- `volumeStep` (U→H): `{ steps }`, inteiro de -5 a 5, sem zero; cada passo vale 2 pontos.
- `keyOsd` (H→U) ganha `source?: 'wheel'`; ausente = tecla.
- Capacidade `volumeStep`: ausente = **não** (molde de `canAskKeys`). No celular, `off`.
- Config: `notch › rodaVolume` (booleano, padrão `true`) ↔ `wheelVolume`. Mensagem sem o campo mantém o salvo. Não vai para o celular.

**Passos**
1. `lib/wheel-volume.ts`, puro, com relógio injetado: `wheelNotches(event)`, `createWheelGate(clock)` (`enter()`, `accept()`) e o acumulador que junta giros por 50 ms.
2. `use-wheel-volume.ts` devolve `onEnter` e `onWheel`. O primeiro giro válido cancela a abertura pendente do painel (`openTimer`).
3. `NotchSurface` ganha `onWheel`; `PanelView` confere a distância até o topo do painel antes de aceitar.
4. No `ClosedPill` com o recurso ativo, `StatusIcons` recebe `ownWheel={false}`, senão o volume anda em dobro. Desligado, no dock ou no Linux, fica como hoje.
5. Barra aberta pela roda: largura `max(300, largura da faixa)`. Sem isso a faixa larga encolhe para 300 px e o mouse sai de cima no meio do gesto.
6. Host, em `Invoke-DeviceAction`: validar `steps`, ler, somar, limitar de 0 a 100, gravar, tirar do mudo (igual às teclas [V] `osd-keys.cs:119`), **reler** e mandar `keyOsd`. Depois `Request-DockStatusSafe`. Não chamar `Send-Controls` a cada giro.
7. `notch2.ps1:369`: incluir `volumeStep` na lista do `Invoke-DeviceAction`.

**Testes:** `roda-volume.test.mjs` (gesto que vem de fora, 249 e 250 ms, touchpad, teclas, soma de giros, limite de 5); `roda-volume.test.ps1` com áudio falso (limites, mudo, `steps` inválido, falha do Core Audio). Rodar também `aviso-teclas`, `barra-atalhos`, `ajustes`, `notch-remoto`, `phone`, `celular-ajustes.test.ps1` (incluir a chave em `$OUTSIDE`), `modos.test.ps1`, `host-lint.ps1`, `cs-bundle.test.ps1` e os testes do Linux.
**Cenas (190), `roda-volume.mjs`:** faixa larga e estreita, cabeçalho do painel, giro cedo demais, Modo fino, Modo Jogo, "Os dois", ajuste desligado. Usar `new WheelEvent('wheel', { deltaY, wheelDeltaY: ±120, bubbles: true })`: a roda do CDP com 100 px não dá múltiplo de 120 [S].
**Riscos:** som alto de repente (até 10 pontos por mensagem, 20 mensagens por segundo); roda sem querer no topo do navegador maximizado (regra dos 250 ms e o ajuste).
**Só no notch real:** o valor de `wheelDeltaY` do mouse dele; rolar uma página e subir o mouse até o notch sem parar; "Passar" e "Clicar"; faixa bem larga.

## 3. MR2: Dois dedos trocam a música

**`deltaX` chega sem foco?**
- A roda vertical já é usada no notch sem foco, nos ícones e nas barras [V no código].
- O gesto lateral nunca foi usado na interface do PC [V]. Pelo Windows ele vai para a janela sob o cursor, então deve chegar [S].
- A navegação por gesto do WebView2 já está desligada nas duas janelas [V] (`notch2.ps1:389`, `dock-window.ps1:193`), então não há disputa com "voltar".
- **Dá para seguir sem sonda:** se não chegar, nada acontece e nada quebra. Nesse caso a fase sai; não há plano B com gancho.

**Decisões**
1. Vale no cartão da Agora e na tela Música, sobre o cartão inteiro. Sem ajuste para desligar.
2. Dedos para a esquerda (`deltaX > 0`) = próxima; para a direita = anterior. Segue a direção de rolagem do Windows.
3. **Uma troca por gesto:** soma o `deltaX`; ao passar de 60 px, com o lateral 1,5 vez maior que o vertical, troca e trava até 180 ms sem nenhum evento. A inércia fica dentro da trava.
4. Shift+roda é ignorado. A inclinação lateral da roda de alguns mouses também troca, uma vez por toque.
5. **Onda e arrasto do notch:** os dois usam ponteiro com botão apertado [V] (`media-parts.tsx`, `use-notch-drag.ts`). Com `event.buttons !== 0` o gesto é ignorado.
6. Respeita `canNext` e `canPrev`. Em vários apps "anterior" volta ao começo da faixa: é do app.

**Passos**
1. `lib/swipe.ts`: `createSwipe(clock)` com `push({ dx, dy, buttons, shift })`, que devolve `'next' | 'prev' | null`.
2. `use-swipe-track.ts` guarda o estado em `ref` e só o usa dentro do evento. Devolve `undefined` com `useRemote()`.
3. `onWheel` na `<section>` do `MediaCard` e do `MediaView`, com a ação `media` que já existe.
4. Dica dos botões: "Próxima (dois dedos para a esquerda)" e "Anterior (dois dedos para a direita)"; no celular, o texto atual.

**Outros modos:** funciona igual em Só notch, Só dock e "Os dois", porque é dentro do painel. Celular: não aparece. Linux: usa a mesma mensagem `media`; sem prova em máquina real. Modo Jogo e sono: sem painel, sem gesto. Nenhum timer nem animação nova.

**Testes:** `dois-dedos.test.mjs` (um gesto longo troca uma vez, inércia de 1 s, dois gestos separados, diagonal, Shift, botão apertado, sem próxima); mais `musica` e `phone`.
**Cenas (195), `dois-dedos.mjs`:** cartão e tela Música, gesto sobre a onda, arrastando a onda, sem próxima, celular.
**Só no notch real:** a orquestradora prova a entrega sem foco com `mouse_event(MOUSEEVENTF_HWHEEL)` e outra janela na frente. O touchpad de verdade é com o Gustavo (Avell e ThinkPad).

## 4. MR3: Responder pergunta pelo teclado

**AltGr no ABNT2: atrapalha.** O Windows entrega AltGr como Ctrl+Alt. Com o atalho registrado, AltGr+2 não digitaria ² e ainda **responderia a pergunta**. O que fazer:
1. Na chegada da tecla, dentro do `WndProc` (C#), ler `GetAsyncKeyState` dos dois Alts. **Só vale com o Alt esquerdo apertado e o direito solto.** Na dúvida (mensagem atrasada, janela de administrador na frente), ignora. Não é gancho: lê duas teclas naquele instante.
2. Se foi o Alt direito, o host **solta os números até aquele pedido sair da tela**. O primeiro AltGr+2 se perde; o segundo já digita ².
3. A dica diz "Ctrl+Alt da esquerda + número".

**Decisões**
1. Mesmo ajuste dos atalhos do cartão (`atalhoPedido`), que já vem ligado. Muda só o texto.
2. Números até a quantidade de opções, no máximo **6** (a grade do cartão vai até 6 [V]). Da 7ª em diante, só clique.
3. **Escolha única:** a opção acende por 250 ms e responde.
4. **Várias escolhas:** o número marca e desmarca; **Ctrl+Alt+Enter** envia, só com algo marcado.
5. **Várias perguntas no pedido:** os números valem para a que está na tela. Passar para a seguinte recomeça a espera.
6. **Pilha de pedidos:** vale só o escolhido em `use-ask-pick.ts`. Trocar muda o id e recomeça tudo, como hoje.
7. **Trava contra resposta sem ler:** cartão parado há 1,5 s (`ASK_KEYS_SETTLE_MS`), trava de clique de 350 ms já vencida, pergunta **inteira à vista** (sem rolagem e dentro do teto) e "Outra resposta" fechada.
8. Não vale: em chamada (o cartão esconde o texto [V]), plano, fila, pergunta lida da janela do Claude Desktop (`desk-`), pergunta dentro do painel.
9. Ctrl+Alt+Backspace não vale em pergunta.

**Contratos**

| Mensagem | Mudança |
|---|---|
| `askKeys` (U→H) | ganha `options?`, inteiro de 0 a 6. Maior que 0 = pergunta: registra os números, **não** registra o negar, e `allow` passa a significar "pode enviar". Ausente ou 0 = igual a hoje |
| `askKey` (H→U) | `action` ganha `'option'`, com `option` de 1 a 6. O enviar continua `'allow'` |
| `askKeysState` (H→U) | `reason` ganha `altgr` (com `paused`) e `options` (com `conflict`) |

**Passos**
1. **Um remetente só.** Hoje o `useAskKeys` manda `id: null` quando o cartão vira pergunta [V] e soltaria os números. `lib/ask-keys-channel.ts` guarda dois donos (`permission`, `question`), junta no mesmo ciclo (`queueMicrotask`) e só envia se mudou.
2. Tirar a espera de 1,5 s do `use-ask-keys.ts` para `use-card-settled.ts`; a chave da pergunta é `id|passo`.
3. `use-question-keys.ts`, chamado pelo `QuestionForm` só quando recebe `keys` (vindo do `QuestionPeek`, com `on` e `armed`). O painel não passa `keys`.
4. Reconferir no aperto: mesmo id, passo, opção existente e trava. O timer dos 250 ms morre com o cartão ou a troca de passo.
5. Selo discreto com o número em cada opção, só com o host em `on` ou no conflito da outra tecla. Sem o selo, a tecla não vale.
6. `mic-key.cs`: nomes `ctrlAlt1` a `ctrlAlt6` no `Spec` (fora de `Names`), função pura `AltSide(left, right)` e o campo lido no `WM_HOTKEY`. C# 5.
7. `ask-keys.ps1`: até 6 registros a mais, cada um com seu conflito. Criar os blocos com um `switch` de literais: `GetNewClosure()` troca o escopo de `$script:`.
8. O bloqueio de 400 ms para aperto repetido passa a valer por tecla.
9. Pausas iguais às de hoje (jogo, tela cheia, anti-cheat, interface não pronta) [V] (`Get-AskKeysPause`). Pedido que sumiu do disco solta tudo.

**Outros modos:** em "Os dois" o cartão é sempre do notch [V]; em Só dock vale em cima do dock. Celular: `drop` e `skip`, como hoje. Linux: não aparece. Sono: acordar recomeça a espera.

**Testes:** ampliar `atalho-pedido.test.mjs` (canal com dois donos, passo novo, múltipla, 7 opções, pergunta cortada, pilha) e `atalho-pedido.test.ps1` (número certo de registros, sem negar em pergunta, AltGr solta até o id mudar, conflito em um número, troca permissão ↔ pergunta). Mais `avisos-pilha`, `claude-cartao`, `microfone.test.ps1`, `cs-bundle.test.ps1` e `host-lint.ps1`; C# carregado num `powershell.exe` separado depois dos tipos do host.
**Cenas (196), `pergunta-teclado.mjs`:** 2, 3, 4 e 7 opções; múltipla; 3 perguntas; pilha com permissão e pergunta; em chamada; conflito; AltGr; notch e dock. Rodar também `claude-atalho-*` e `avisos-pilha-*`.
**Riscos:** Word e Google Docs usam Ctrl+Alt+1, 2, 3 para títulos: com pergunta na tela a tecla vai para o Claude (o ajuste desliga). Seis janelas de mensagem a mais, só enquanto há pergunta.
**Só no notch real:** pergunta de verdade do Claude Code; AltGr+2 duas vezes no Bloco de Notas; CS2 com a FACEIT aberta. Teste por script: usar `VK_LMENU` explícito, porque o `SendKeys` manda o Alt genérico.

## 5. MR4: Neko acenando

**Quando:** na **primeira vez do dia** em que ele aparece: o notch abriu, a janela voltou à vista ou ele mexeu no notch. O dia vira às 5 h. Também junto do cartão "O que mudou" (MR5). Vale em "Só nos eventos" e "Também de vez em quando"; em "Nenhum", não.

**Desenho**
- Patinha própria, só durante o gesto (molde do `WaitMark` em `mascot.tsx`): cápsula de 12×14 com centro em x = 51, de y 20 a 34 (ao lado da cabeça; mais baixa tapa o olho direito), na cor do corpo e contorno na cor do humor.
- Gira ±14° em torno do pé, duas idas e voltas, entrando e saindo por opacidade. **900 ms, uma vez.**
- No Neko retrô (pixel art) o giro serrilha: a patinha anda 2 unidades para os lados.
- Com o mouse na pata (`look.mouse`), não acena. Com o fone, a patinha fica por cima.
- Cabe na caixa 2..62 e anda até 2 px em 24 e 26 px (conta feita à mão; o teste confirma).

**Passos**
1. `lib/neko-greeting.ts`, puro: `greetingDue(savedDay, now)` e `nextGreetingAt(now)`. Chave `notch.neko.greeting` no `localStorage`.
2. `use-neko-gesture.ts`: gesto `wave`. Guardar em memória só o próximo horário: `pointermove` não lê o disco.
3. Reaproveitar a espera do espreguiçar (até 30 s por hora livre). Se os dois vencem juntos, o aceno ganha e cancela o espreguiçar.
4. Gravar o dia **quando acena**, não quando vence. Em "Os dois", só um Neko acena.
5. CSS com variáveis de graus e de deslocamento; incluir no bloco de menos movimento.
6. Entrar em `DEMO_ORDER` depois do pulinho duplo, com o nome "Acenar" (passa a 11 gestos).

**Outros modos:** Modo Jogo, janela escondida, menos movimento, arrasto e painel aberto pausam, como os outros gestos [V]. Pendurado e sentado: acena também. Celular: não aparece (lá o Neko já usa a animação do painel). Linux: igual.

**Testes:** ampliar `n4-gestos.test.mjs` (o teste conta 11 animações, passa a 12; caixa e deslocamento nos 5 bichos; virada às 5 h; aceno contra espreguiçar; uma vez por dia) e `neko-skin`.
**Cenas (197), em `n4-gestos.mjs`:** `n7-acenar` nos 5 bichos (quadros a 0, 200, 450 e 700 ms), pendurado, sentado e com fone; `n6-ver-gestos` com 11.
**Risco:** em 24 px a patinha tem uns 4 px de largura e pode não ler como aceno. Se a imagem não convencer, aumentar para 12 de largura e trazer o centro para x = 51.
**Só no notch real:** se o aceno é percebido e simpático.

## 6. MR5: O que mudou

**Fonte única:** `notch2/ui/src/data/novidades.json`, importado pela interface. O build o põe dentro do `dist`, que já vai nos pacotes do Windows e do Linux [V], então **`scripts/pacote-conteudo.json` não muda**.

```json
{ "formato": 1, "versoes": [ { "versao": "0.9.0", "data": "2026-12-24", "itens": [
  { "grupo": "Notch e dock", "texto": "Os dois: notch no topo e dock na base, sem repetir nada", "onde": "Ajustes › Aparência" },
  { "grupo": "Notch e dock", "texto": "O que aparece: escolha item por item o que fica em cada lugar", "onde": "Ajustes › Aparência" },
  { "grupo": "Visual", "texto": "Movimento novo, cinco temas, cor de destaque e abas em ícone ou texto", "onde": "Ajustes › Aparência" },
  { "grupo": "Visual", "texto": "Vidro fosco com as cores do papel de parede (vem desligado)", "onde": "Ajustes › Aparência", "so": "windows" },
  { "grupo": "Visual", "texto": "Música com tela própria: arraste a onda para pular na faixa" },
  { "grupo": "Claude", "texto": "Leia, aprove ou peça mudança no plano; ao negar um pedido, escreva o motivo" },
  { "grupo": "Claude", "texto": "Botão Sempre, aviso em comando perigoso e pilha de pedidos" },
  { "grupo": "Claude", "texto": "Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega", "onde": "Ajustes › Teclado", "so": "windows" },
  { "grupo": "Dia a dia", "texto": "Lembretes: digite > lembrar 15m revisar o PR na busca da aba Apps" },
  { "grupo": "Dia a dia", "texto": "Ctrl+Alt+M liga e desliga o mudo do microfone", "onde": "Ajustes › Teclado", "so": "windows" },
  { "grupo": "Dia a dia", "texto": "VPNs, app de cada botão da aba Controle e Modo Jogo que abre apps" } ] } ] }
```

- `so` é `windows` ou `linux`; ausente = os dois. Até 12 itens por versão e 140 caracteres por texto.
- A executora acrescenta a versão seguinte (`0.10.0`) com as MR1 a MR4. Versão maior que a instalada **não aparece**, então dá para escrever antes da release.

**Quando mostra**
1. Compara `hostVersion` (já vem em `capabilities` [V]) com `notch.news.seen` no `localStorage`, que fica em `$DATA\webview2` e sobrevive à atualização [V].
2. Sem a chave: se já existe outra chave `notch.*` ou `notch-*` guardada, é atualização e mostra só a versão atual; senão é instalação nova, grava calado. Ler isso ao carregar, antes de qualquer gravação.
3. Pulou versões: o cartão conta tudo o que é mais novo que a última vista.
4. Espera 6 s depois de abrir e um momento livre: fora de jogo, chamada, Modo fino, arrasto, painel e outros cartões. Sem prazo; se não der hoje, tenta na próxima abertura.
5. Grava como visto **ao aparecer**, junto com um aviso no sino (`NoticeSource` `news`; clicar abre a tela). Fica 30 s.

**Cartão:** tipo novo `news`, 520×54, "Notch atualizado para a 0.10.0 · 5 novidades", com [Ver] e [×]. É o de **menor prioridade** nos dois modos; em "Os dois", no notch. Some em chamada e no Modo fino.
**Tela:** botão "O que mudou" no alto de Ajustes › Sobre abre a lista no lugar da página (‹ e Esc voltam): versões da mais nova para a mais velha, por grupo, com o "onde" em cinza.

**Passos**
1. `lib/whats-new.ts`, puro, recebe os dados por parâmetro: `parseNews`, `compareVersions`, `newsSince(seen, current, platform)`, `firstRun(keys)`.
2. `use-whats-new.ts`: gatilho, gravação e a loja pequena que faz o Sobre abrir direto na lista.
3. Ligar `news` em `surface.ts` (também em `quiet` e `SELF_CARDS`), `surface-owner.ts`, `card-stack.ts` (`CLEAR` e `CARD_LABEL`) e `notch-modes.ts` (`Mode`, `SIZES`, `NO_AUTO_OPEN`).
4. Ao mostrar, `playGesture('wave')`, só se Gestos não for "Nenhum".
5. `scripts/notas-release.mjs <versao>`: junta o modelo e o JSON e imprime o corpo, com grupos em negrito e "(só no Windows)" onde couber. Só Node, sem dependência. O modelo troca a linha de exemplo por `<!-- novidades -->` e explica o comando.
6. Workflow, job `versao`: falhar se a tag não tem itens no JSON. **Só se o arquivo existir**, porque refazer uma tag antiga usa o código dela.

**Outros modos:** celular: não aparece. Linux: igual, com os itens dele. Nada em loop; um `setTimeout` e as mudanças de estado que já existem.

**Testes:** `novidades.test.mjs` (a versão do `package.json` tem itens; limites de tamanho; 0.10.0 maior que 0.9.0; versão futura escondida; instalação nova calada; pulo de versões; jogo e chamada adiam; uma vez por versão; o script gera as linhas de instalar que o workflow procura). Atualizar `superficie-dupla` e `surface`, que listam os tipos de cartão; rodar `avisos-pilha`, `central`, `sobre-atualizar` e `ajustes`.
**Cenas (198), `o-que-mudou.mjs`:** cartão no notch, no dock e em "Os dois"; em chamada e em jogo (não aparece); lista em M e G; item no sino; instalação nova.
**Riscos:** esquecer de escrever as novidades (teste e workflow barram); nota de release editada à mão fica diferente do notch (gerar sempre pelo script).
**Só no notch real:** atualizar de verdade pelo Sobre, da 0.9.0 para a próxima. O cartão aparece uma vez e não volta ao reiniciar.

## 7. Rodada única no notch real (orquestradora)

1. Dados separados (`NOTCH_DATA_DIR`), em Só notch, Só dock e Os dois: roda, dois dedos, pergunta falsa em `claude\pedidos`, cartão de novidades.
2. Medir o fechado com `scripts/medir-notch.ps1` antes e depois: sem piora acima de 0,1 ponto.
3. Com o Gustavo: mouse dele, touchpad com Spotify e navegador, uma pergunta real do Claude, CS2 com a FACEIT aberta.

**Para desfazer:** um commit por fase. `rodaVolume` é chave nova; apagar volta ao padrão. As outras gravam só no `localStorage`. Nada muda no Windows além do volume.

## 8. Perguntas para o Gustavo

Nenhuma trava. Assumido: roda ligada por padrão e só com mouse; números com o Alt da esquerda; aceno uma vez por dia; cartão de novidades por 30 s.
