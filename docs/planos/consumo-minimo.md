# Desempenho › Notch e dock gastando quase nada

> **Estado (29/12/2026): parcial.** Partes 1 (piscada) e 2 (gestos) na main; a 4 (celular sem tique à toa) também na main, sem ganho visível na medição. Segundos do relógio só na tomada: feito (29/12). A 6 (dormir com a tela bloqueada) na main em 31/12, falta o roteiro real; a impressora não para nesse nível, para não perder o aviso de impressão pronta. As outras esperam os números ou resposta (§7). Base `main` em `6ddcf0d` (v0.10.2). Continua o `desempenho.md` (21/12). Frente **Desempenho**, 6 partes (âncoras CM1 a CM6). **[M]** = medido. **[C]** = o código prova. **[S]** = suposição ou estimativa. Slots de prévia: **310 a 319**. Sem resposta às perguntas do §6, vale a recomendação.
> Caminhos de interface são de `notch2/ui/src`; os de host, de `notch2/host`. Se outra fase entrar antes, vale o nome da função, não a linha.

**Objetivo:** baixar o gasto do notch e do dock parados, sem tirar nada que o Gustavo veja.
**Fora:** Linux; reescrever o host; mexer na reserva do dock (protege o mouse do CS2), na barra do Windows escondida e no sono de jogo e tela cheia, que já existem.

## 1. Medições (Avell, 29/12, 17:38 a 18:05)
Notch aberto às 17:33, "Os dois", Modo fino, segundos ligados, vidro forte, dono longe, na tomada, só a tela do note (2560x1600, 240 Hz), Neko "De boa".

**Métodos**
- **Ciclos:** `CycleTime` do Windows por processo e por thread, série de 25 ms, só leitura. É exato em rajadas curtas. A conversão para % supõe TSC de 2,304 GHz [S]; as proporções não dependem disso.
- **`medir-notch.ps1`:** usa o relógio de 15,6 ms do Windows e deu ~30% a mais que os ciclos. Não misturar as duas escalas.
- **Edge sem cabeça** (dist de 29/12 17:32), cada caso medido duas vezes, salvo os marcados.
- **Host:** funções reais num PowerShell à parte, 12 chamadas com 0,9 s de pausa. Sem a pausa o custo sai 2 a 3 vezes menor que o real.

**Fechado, por ciclos [M]**

| Papel | 90 s | 60 s | 60 s |
| :--- | ---: | ---: | ---: |
| host | 1,06% · 70/s | 1,01% · 61/s | 1,01% · 53/s |
| GPU do WebView2 | 1,41% · 252/s | 1,76% · 314/s | 1,36% · 236/s |
| renderer | 0,94% · 180/s | 1,13% · 218/s | 0,93% · 170/s |
| ponte do celular | 0,28% · 5/s | 0,26% · 5/s | 0,24% · 4/s |
| **Total** | **3,69% · 507/s** | **4,16% · 598/s** | **3,54% · 463/s** |

(% de um núcleo; trocas/s.) O total dá ~0,16% da CPU inteira. Pelo `medir-notch.ps1`: 5,39% e 4,81%.

**De onde vem o desenho (GPU + renderer) [M]**

| Origem | CPU nas 3 rodadas | Trocas/s | Cada vez |
| :--- | :--- | :--- | :--- |
| Piscada | 1,34 · 2,06 · 1,79% | 245 · 384 · 330 | ~80 ms de CPU, ~1.480 trocas |
| Gesto de vez em quando | 0,46 · 0,33 · 0% | 99 · 68 · 0 | ~210 ms, ~4.400 trocas |
| Tique de segundo | 0,41 · 0,38 · 0,35% | 73 · 61 · 58 | ~5 ms, ~80 trocas |
| Resto | 0,12 a 0,15% | 15 a 19 | |

A variação entre rodadas é o sorteio de quantas piscadas e gestos caem na janela.

**Edge sem cabeça [M]** (piscada acelerada para uma a cada 3,65 s; serve para comparar, não como valor do notch)

| Caso | GPU + renderer, rodadas 1 e 2 |
| :--- | :--- |
| Olho sempre aberto | 0,50 · 0,16% |
| **Piscada de hoje (70 ms)** | **2,14 · 1,84%** |
| **Piscada sem transição** | **0,41 · 0,47%** |
| Piscada com `steps(2)` | 1,43 · 1,25% (não resolve: o navegador segue acordando a cada quadro) |
| Gesto a cada 3 s, como hoje | 12,6 · 11,8% |
| **O mesmo gesto a ~30 passos/s** | **4,3 · 3,5%** |
| Dock sem segundos → com segundos | 0,17 → 0,73% · 0,16 → 1,01% |
| Agora aberta, tocando, 24 passos/s | 12,3 · 12,2% (e 12,3 · 12,4 em outra rodada) |
| Agora aberta, tocando, 12 passos/s | 7,4 · 7,3% |
| Agora aberta, tocando, movimento Equilibrado | 0,85% (uma medida) |
| Agora aberta, pausada | 0,82 · 0,07% |
| Só a onda · só o disco | 11,6 e 11,3% · 9,7 e 10,0% |

O custo da música é o quadro em si, 24 vezes por segundo: tirar só a onda ou só o disco quase não ajuda.

**Host, thread principal: 0,66 a 0,70% [M]**

| Grupo | Medido no notch | O que roda nele |
| :--- | :--- | :--- |
| 5 s | **15,5 a 17,1 ms por volta = 0,31 a 0,34%** | espelho do celular 4,7 ms · status do dock 2,9 ms · ausência 2,2 ms (+2,6 ms a cada 10 s) · bandeja ~1 ms · leitura do `estado.json` 4,0 ms a cada ~10 s |
| 2 s | ~3 ms = 0,15% | reserva do dock e barra escondida |
| 3 s | ~3 ms = 0,08 a 0,12% | chip CPU/RAM 1,3 ms · mídia sem sessão 0,4 ms |
| 15 s | ~17 ms = 0,11 a 0,12% | Claude, fila, uso, Foco do Windows |

Os grupos se sobrepõem nas fases: não somar. As outras threads juntas gastam ~0,3%; os blocos de 5 a 7 ms combinam com a leitura do Claude Desktop a cada 6 s [S].

**`$phoneTimer` de 15 s para 5 s [M + conta]:** cada passo custa 2,2 ms. O extra é ~0,03% de um núcleo, mais ~0,03% renovando o marcador enquanto o dono está longe. Pouco, e a CM4 zera.

**Memória do host: 362 MB privados, ~150 MB na RAM [M]**
- Heap .NET: 86 MB em uso, 133 MB reservados pelo processo.
- Num processo à parte: PowerShell vazio 52 MB, com WPF 70 MB, com os 82 scripts do host só analisados (1,4 MB de texto) **166 MB**.
- O resto (~190 MB) é código compilado, dois WebView2, UI Automation, WinRT e imagens [S].

**Não medido, precisa do dono:** painel aberto com o mouse e tela Música no notch real; prévia do dock (a miniatura é do DWM, o Edge não reproduz); tela bloqueada ou apagada; bateria; crescimento de memória em 8 h.

**Depois das partes 1 e 2 (29/12, 18h25, notch real, 2 rodadas de 90 s, por ciclos) [M]:** GPU + renderer de 2,5 a 2,7% para **1,25%** de um núcleo e de ~410 para **~212 trocas/s**; total de ~4,0% para **~2,8%**. Uma terceira rodada do antes foi descartada (host e desenho triplicaram juntos). Um Claude trabalhando nas duas medições.

**Com a parte 4 (29/12, 19h15, 3 rodadas de 90 s) [M]:** total 3,7 / 3,1 / 2,6% de um núcleo; host 1,18 / 1,53 / 1,06% (antes da parte 4: 1,12 e 1,37%). O ganho estimado de ~0,15 ponto **não apareceu**: some na variação entre rodadas. Nenhum Claude trabalhando nesta medição, um trabalhando na anterior. O `ausente.ativo` foi renovado a cada ~10 s.

## 2. Causas
1. **Piscada [C + M].** `components/mascot.tsx`, `useBlink`: espera 3,5 a 7 s, fecha, 150 ms depois abre. `index.css`, `.mascot-eyes { transition: transform 70ms }`: cada lado gera ~17 quadros a 240 Hz, com filtro de brilho no rosto. Conferido pelos horários: pares separados por 150 ms, intervalos todos entre 3,65 e 7,15 s.
2. **Depende do humor [C].** Em `Face`, o "Focado" não usa `.mascot-eyes`: o olho não muda e nada é desenhado. Medir com o Claude trabalhando esconde a causa.
3. **Gestos [C + M].** `hooks/use-neko-gesture.ts`, `IDLE_MIN_MS`: um a cada 30 a 60 s, ~1 s a 240 quadros/s. **Com música tocando o balanço vem a cada 8 a 12 s** (`SWAY_MIN_MS`): ~2% de um núcleo só nele, com tudo fechado [S, conta sobre o custo medido].
4. **Relógio [C].** `useClock(1000)` no dock: um desenho por segundo.
5. **Música [C].** `lib/media-tick.ts`: 24 passos/s, só com o painel aberto. Fechado, nenhum ouvinte.
6. **Reserva do espelho do celular [C].** `phone-mirror.ps1`, `$PHONE_MIRROR_IDLE_S = 5`: relê tudo a cada 5 s sem ninguém olhando, embora um vigia de pasta já avise na hora.
7. **Tela bloqueada ou apagada [C].** O host não escuta nenhum dos dois: tudo segue igual. O sono só conhece jogo e tela cheia.
8. **Bateria [C].** Nenhuma regra muda na bateria.

**Descartados:** loop de CSS no mascote fechado (todos usam `animated={false}`), `requestAnimationFrame` contínuo, música, vidro e temas parados, mensagens do host (não antecedem as rajadas).

## 3. Metas (% de um núcleo, por ciclos; mesmo humor "De boa")

| Cena | Hoje | Meta |
| :--- | :--- | :--- |
| Fechado, GPU + renderer | 2,3 a 2,9% · 406 a 532/s | **≤ 1,0% · ≤ 160/s** |
| Fechado, host | 1,0% · 53 a 70/s | **≤ 0,8% · ≤ 50/s** |
| Fechado, total | 3,5 a 4,2% · 463 a 598/s | **≤ 2,2% · ≤ 220/s** (sem segundos: ≤ 1,8%) |
| Fechado, com música | não medido | ≤ 1 ponto acima do fechado |
| Agora tocando | ~12% no Edge | igual a 24 passos; ~7% a 12 |
| Tela bloqueada (CM6) | igual a fechado [C] | GPU + renderer ~0; host ≤ 0,7% [S] |
| Memória privada do host | 362 MB | ≤ 330 MB [S], sem crescer mais de 20 MB em 8 h |

Pelo `medir-notch.ps1` antigo, ~2,2% equivale a ~2,9%.

## 4. Fases, por ganho e risco
**Ordem:** CM1 → CM2 (as duas mexem em `mascot.tsx`, uma de cada vez). **CM3** roda em paralelo com qualquer uma. **Host, uma por vez:** CM4 → CM5 → CM6; podem correr em paralelo com CM1 e CM2. Só CM1, CM2 e CM3 já entregam quase todo o ganho.

### Desempenho › Piscada sem transição (parte 1 de 6) (CM1), P, só interface
**Ganho esperado:** ~1,1 a 1,7 ponto e 200 a 330 trocas/s. **O que se perde de ver:** os olhos fecham e abrem direto, sem a passagem de 70 ms; a piscada continua, com os mesmos 150 ms.
**Arquivos:** `index.css`, `components/mascot.tsx`, novo `ui/tools/testes/piscada.test.mjs`.
1. Tirar a `transition` de `.mascot-eyes` e comentar o motivo (cada transição vira quadros a 240 Hz; `steps()` não resolve).
2. `useBlink` só com humor que pisca: `!ghost && mood !== 'working'`.
3. Teste: `.mascot-eyes` sem `transition` nem `animation`; a condição do `useBlink`.

**Testes:** `npm run build`, `npm run lint`, `node --test` de `piscada`, `desempenho-relogio`, `n2-bichos`, `n3-enfeites`, `n4-gestos`; cenas `neko` e `desempenho-relogio` (slot 310).
**Medir:** antes e depois, 3 rodadas de 120 s, Neko "De boa".
**Desfazer:** devolver a linha da transição.

### Desempenho › Gestos do Neko a 30 passos por segundo (parte 2 de 6) (CM2), M, só interface
**Ganho esperado:** um terço do custo de cada gesto: ~0,3 ponto parado e ~1,4 com música [S]. **O que se perde de ver:** o gesto anda a 30 quadros/s em vez de 240, num bicho de 24 px que se move até 2 px. Quase invisível; o Gustavo confere no "Ver os gestos".
**Arquivos:** novo `lib/step-animation.ts`, `hooks/use-neko-gesture.ts`, `components/mascot.tsx` só se faltar a referência do SVG, novo `ui/tools/testes/gestos-passos.test.mjs`. **`styles/neko-gestures.css` não muda** (os testes conferem as durações por ele).
**Contrato:** `playStepped(root: Element, stepMs = 33): () => void`. Pega `root.getAnimations({ subtree: true })` cujo `animationName` começa com `neko-`, pausa todas e, num só `setInterval`, escreve `currentTime = min(tempo passado, fim)`. Devolve a função que para. Sem `getAnimations`, não faz nada e o CSS toca como hoje.
1. Escrever a função com relógio e temporizador trocáveis no teste.
2. No hook, um `useLayoutEffect` que chama `playStepped(target.current)` quando o gesto muda e limpa na saída. O `endTimer` continua tirando a classe.
3. O tempo vem de `performance.now()`, não da contagem de passos: atraso não estica o gesto. Os atrasos dos "Z" do cochilo já entram no `currentTime`.
4. Vale no documento do dock ("Os dois"): usar o elemento, nunca `document`.

**Testes:** build, lint; o teste novo (pausa só `neko-*`, chega ao fim, limpa ao trocar de gesto, sem API não quebra); `n4-gestos`; cena `n4-gestos` (slot 311).
**Medir:** fechado sem e com música, 3 x 120 s.
**Desfazer:** remover o `useLayoutEffect`.

### Desempenho › Medidor que não engana (parte 3 de 6) (CM3), P, só `scripts/`
Evita repetir a comparação errada de 21/12. Nada muda para o usuário.
**Arquivos (exclusivos):** `scripts/medir-notch.ps1`, `scripts/testes/medir-notch.test.ps1`.
1. Campo novo `cpuCiclosPct` por processo e no total (`NtQuerySystemInformation`, `CycleTime`; sem abrir handle em processo nenhum). O TSC é calibrado na hora; o campo antigo fica.
2. Campo `contexto`: `{ tocando, claudeTrabalhando, ausente }`: se há mídia tocando (só o estado), **quantas** sessões estão em `trabalhando` (só a contagem) e se existe `celular\ausente.ativo`. Nunca título, projeto ou texto.
3. `-Repetir <n>` (padrão 1): mostra mediana, mínimo e máximo.
4. `-Comparar` avisa quando o contexto, o `notch.modo` ou os segundos diferem.
5. `formato` vira 2; o `-Comparar` continua lendo o 1.

**Testes:** parser, `medir-notch.test.ps1` com listas falsas e JSON antigo, uma rodada de 10 s no notch aberto.
**Desfazer:** voltar o arquivo.

### Desempenho › Celular sem tique à toa (parte 4 de 6) (CM4), M, host
**Ganho esperado:** ~0,15 ponto. **Nada muda de ver.** O aviso de "longe do PC" fica até mais rápido (1 s em vez de 5 s).
**Arquivos:** `phone-mirror.ps1`, `phone.ps1`, `watchers.cs`, `notch2.ps1` (só passar o caminho do marcador à vigia), testes `celular-espelho`, `celular`, `vigia-anticheat`, `CONTRATOS.md` se citar os 5 s.
1. `$PHONE_MIRROR_IDLE_S` de 5 para 30. Quem acorda na hora é o vigia do `espelho.ativo`. O teste que confere "5 s" passa a conferir 30.
2. `StateWatch` (já acorda a cada 1 s, fora da thread da janela) lê o tempo sem entrada (`GetLastInputInfo`) e expõe `Away`, com `AwayAfterS = 120`. Só chama o host quando `Away` muda.
3. O host continua criando e apagando o `ausente.ativo`, com a conferência de permissão da pasta. Só depois de criar, entrega o caminho à vigia, que renova a data a cada 10 s enquanto `Away`. Ao apagar, esvazia o caminho antes.
4. `$phoneTimer` volta a 15 s só com o `Update-Phone`.
5. Conferir a corrida "apagou e renovou": `SetLastWriteTime` em arquivo inexistente não pode recriá-lo.

**Testes:** parser, `host-lint`, `cs-bundle` (C# 5, carregando antes os tipos do host), `celular`, `celular-espelho`, `celular-vigias`, `vigia-anticheat`, `sono`.
**Roteiro real:** 2 minutos longe → aviso no celular em 3 s; mexer o mouse → marcador some; abrir o app no celular → espelho em até 10 s.
**Medir:** grupo de 5 s da thread principal, de ~16 ms para ~8 ms por volta.
**Desfazer:** voltar os dois números e o passo no `$phoneTimer`.

### Desempenho › Dock avisado só quando muda (parte 5 de 6) (CM5), M, host
**Ganho esperado:** ~0,06 ponto de CPU e 20 a 50 MB no host [S]. Pequeno: fazer só se a CM4 não bastar. **Nada muda de ver.**
**Arquivos:** novo `status-watch.cs`, `dock.ps1`, `cs-bundle.ps1`, `window.ps1`, novo `testes/status-dock.test.ps1`.
1. Thread de fundo lê volume, mudo, bateria, layout e aviso de rede a cada 5 s, compara a assinatura e só chama `Send-DockStatus` quando muda. Reserva de 60 s. `$dockStatusTimer` continua sendo o que o sono liga e desliga.
2. `TrimMemory` uma vez, 60 s depois do `ready`, com o painel fechado. Hoje só roda depois de fechar o painel. **Medir antes e depois: se a privada não cair 20 MB, tirar.**

**Testes:** parser, `host-lint`, `cs-bundle`, `sono`, `icones-sistema`, `roda-volume`, o teste novo.
**Roteiro real:** volume por outro app aparece em até 5 s; tirar da tomada; ligar VPN.
**Desfazer:** religar o tique antigo.

### Desempenho › Dormir com a tela bloqueada ou apagada (parte 6 de 6) (CM6), M, host
Depende da pergunta 3. **Nada muda de ver:** só vale quando a tela não mostra o notch.
**Por que não usar "2 minutos sem mexer":** é o caso de quem lê ou vê um vídeo em janela. O dock está à vista e o relógio pararia errado. O `ausente.ativo` **não** serve para dormir.
**Arquivos:** novo `session-watch.cs`, `sleep.ps1`, `notch2.ps1`, `cs-bundle.ps1`, `testes/sono.test.ps1`, `CONTRATOS.md` (Sono).
**Contrato:** nível novo `away`, abaixo de `hidden` e `deep`. Motivos no log: `tela bloqueada`, `tela apagada`. Sinais: `WTSRegisterSessionNotification` e `GUID_CONSOLE_DISPLAY_STATE`, numa janela de mensagens própria.
1. `away` esconde o WebView2 (`Enter-UiHidden $false`), sem suspender e sem `ShowWindow 0`.
2. Param: mídia, chips, status do dock, bandeja, impressora, leitura do Claude Desktop.
3. **Nunca param:** ponte, avisos do Claude, `$phoneTimer`, **espelho do celular e mídia com alguém olhando no celular**. É justamente longe do PC que ele usa o celular: coluna própria na tabela, com teste.
4. Voltar: espera de 1 s para juntar sinais, `Exit-UiHidden` + `Start-UiWake` (o `wake`/`awake` já refaz e reinicia se não desenhar).

**Testes:** `sono` (entrar, sair, `away` → `deep`, celular olhando), `host-lint`, `cs-bundle`, `celular-espelho`.
**Roteiro real, com o dono:** Win+L por 2 min e voltar (desenha em até 1 s); responder um pedido pelo celular com o PC bloqueado; notch inteiro no celular com o PC bloqueado; com o monitor externo ligado.
**Desfazer:** `NOTCH_SLEEP=0` para diagnóstico; reverter o commit.

## 5. Como medir cada fase
- 3 rodadas de 120 s antes e 3 depois, mediana, com o notch aberto há pelo menos 5 min.
- **Mesmo humor do Neko.** Se o Claude estiver trabalhando, a medição da piscada não vale.
- Mesmo modo, segundos, energia e telas; sem música, salvo na cena de música; fora da consulta `claude /usage`; máquina folgada.
- Comparar ciclos com ciclos. Diferença menor que 0,3 ponto no total é oscilação.
- **Rodada com o dono (5 min):** Agora tocando, tela Música, prévia do dock parada, painel aberto e parado, 60 s cada.

## 6. Riscos
1. A piscada seca pode parecer dura num Neko grande (Ajustes, 44 px). Se incomodar, um passo intermediário por JS custa mais um desenho por lado, não 17.
2. `getAnimations` roda depois de a classe entrar: precisa ser no `useLayoutEffect`, senão os primeiros quadros saem a 240.
3. Espelho a 30 s: se o vigia de pasta falhar, o celular espera até 30 s. O notch já depende desse vigia hoje.
4. O WebView2 pode não voltar a desenhar depois de escondido, como já aconteceu com monitor externo. Por isso a CM6 é a última.
5. Na CM6, lembrete e aviso de reunião podem atrasar até ~1 min com a tela bloqueada [S].
6. C# novo: testar com os tipos do host já carregados (CLSID repetido quebra).

**Não mexer:** `$dockReserveTimer` e a barra escondida (2 s), tiques de 15 s do Claude, e a memória dos scripts analisados (só cairia com menos código no host).

## 7. Perguntas ao Gustavo
1. **Segundos no relógio do dock:** custam ~0,4 ponto, o maior gasto que sobra. Manter, tirar, ou tirar só na bateria? **Recomendo manter na tomada e tirar na bateria** (fase pequena à parte, se ele topar).
2. **Onda e disco com o painel aberto:** ~12% de um núcleo enquanto a Agora está aberta tocando; a 12 passos/s cai para ~7%, mas o disco grande anda aos saltinhos. **Recomendo deixar em 24** (só gasta com o painel aberto) e conferir no notch real. Quem quiser gastar menos já tem Movimento › Equilibrado (~1%).
3. **Você bloqueia a tela (Win+L) quando sai?** Na tomada o Windows está configurado para nunca apagar a tela. Se ele também não bloqueia, a CM6 quase nunca vale. **Recomendo fazer a CM6 só se ele bloquear.**
4. **Ordem:** **recomendo** CM1, CM2 e CM3 agora, medir, depois CM4. CM5 e CM6 só se os números pedirem.
