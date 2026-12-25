# Plano: Avisos e tempo

> **Estado (25/12/2026): parcial.** Vale sobre qualquer status abaixo. Falta a bateria do fone ao conectar (parte 3, travada); a parte 4 não se faz. Ver `docs/quadro.md`.

> Escrito em 24/12/2026, base `main` em `acd4f91` (v0.9.0). **[V]** = conferido no código ou medido. **[S]** = suposição, conferir antes de depender.
> Caminhos sem prefixo são de `notch2/ui/src`; `host/` é `notch2/host`. Prévias: **187 a 190**. Sessões: a partir da próxima livre (a maior que vi foi `#126`, conferir).
> `CONTRATOS.md` foi lido por trechos; `NOTCH2.md` não foi lido.

## 0. Fases e ordem

| Fase | Tam. | Host? | Depende de | Prévia |
|---|---|---|---|---|
| Avisos e tempo › Silêncio por 1 hora (parte 1 de 4): **juntada em 24/12** | M | não | nada | 187 |
| Avisos e tempo › Foco 25/5, timer e Foco do Windows (parte 2 de 4): **juntada em 24/12** | M | sim | parte 1 | 188 |
| Avisos e tempo › Bateria do fone ao conectar (parte 3 de 4) | M | sim | nada | 189 |
| Avisos e tempo › PC acordado com o Claude (parte 4 de 4): **em espera** | P | sim | nada | 190 |

**Arquivos que cada parte muda**
- **Parte 1.** Novos: `lib/quiet.ts`, `lib/quiet-store.ts`, `hooks/use-quiet.ts`, `components/held-peek.tsx`, `components/silence-chip.tsx`. Altera: `lib/{bridge,notices,surface,notch-modes,card-stack,launcher}.ts`, `hooks/{use-limit-back,use-reminders,use-launcher-commands}.ts`, `components/{notch,quick-menu,quick-menu-card,closed-pill,dock-bar,notices-view,panel-view,launcher-results}.tsx`.
- **Parte 2.** Novos: `lib/focus-cycle.ts`, `lib/focus-store.ts`, `components/focus-peek.tsx`, `host/windows-focus.ps1`. Altera: `hooks/{use-focus,use-reminders,use-launcher-commands}.ts`, `lib/{reminders,reminders-store,settings,settings-index,settings-pages,launcher,remote}.ts`, `contracts/messages.ts`, `components/{notch,closed-pill,dock-bar,quick-menu,quick-menu-card,apps-tab,launcher-results,settings-general}.tsx`, `host/{settings,claude,notch2}.ps1`.
- **Parte 3.** Novos: `host/bt-connect.ps1`, `host/winrt/bluetooth-watch.cs`, `host/testes/fone-conectou.test.ps1`. Altera: `host/{modules,notch2}.ps1`, `hooks/use-accessories.ts`, `lib/{accessories,remote}.ts`, `contracts/messages.ts`, `components/{peeks,dock-notice}.tsx`.
- **Parte 4.** Novos: `host/claude-awake.ps1`, `host/power-request.cs`, `host/testes/claude-acordado.test.ps1`. Altera: `host/{claude,cs-bundle,capabilities,settings,notch2,modules}.ps1`, `linux/capabilities.js`, `lib/{settings,settings-index,settings-pages,capabilities,remote}.ts`, `contracts/messages.ts`, `components/settings-claude.tsx`.

**O que roda junto**
- **Onda 1: partes 1 e 3.** Só dividem o `CONTRATOS.md`, em seções diferentes.
- **Onda 2: parte 2 sozinha.** Disputa `notch.tsx` com a 1, e `notch2.ps1`, `messages.ts` e `remote.ts` com a 3.
- A parte 4, se um dia abrir, pode ir com a 1. Nunca com a 2 ou a 3 (host).

**Fora do escopo:** calar os banners do Windows. A API pública só deixa ler o Foco; ligar exige liberação da Microsoft [V, doc do `FocusSessionManager`]. O silêncio vale para o notch, e o texto da tela deve dizer isso.

## 1. Silêncio por 1 hora (parte 1 de 4)

**Hoje [V]**
- "Quieto" está espalhado: `inCallNow` (`notch.tsx:219-229`), `quiet()` só para fino e chamada (`surface.ts:93`) e `game`/`inCall` passados a cada hook.
- O som sai de 9 pontos, e o do fim do foco toca até em chamada (`notch.tsx:239`).
- "Terminou" não vai para o sino: em chamada ele se perde.

**Fonte única** (`lib/quiet.ts`, pura; `lib/quiet-store.ts` guarda e avisa)
```ts
type QuietReason = 'game' | 'call' | 'manual' | 'focus' | 'windows' // ordem = qual motivo a tela mostra
interface ManualQuiet { since: number; until: number | null }       // null = até eu desligar
interface QuietState {
  reasons: QuietReason[]; reason: QuietReason | null; until: number | null
  muted: boolean    // nenhum som
  hush: boolean     // avisos de baixa prioridade não aparecem
  discreet: boolean // esconde o texto do pedido (só em chamada)
}
quietState(inputs: { game; call; focus; windows: boolean }, manual: ManualQuiet | null, now: number): QuietState
```

| Motivo | muted | hush | discreet |
|---|---|---|---|
| `game` | sim | não (as regras próprias do jogo ficam como estão) | não |
| `call` | sim | sim | sim |
| `manual`, `focus`, `windows` | sim | sim | não |

Vários motivos ao mesmo tempo: vale a união das colunas. O Modo fino não entra, porque é aparência e continua com som.

**O que atravessa o silêncio, sempre sem som**
- Pedido e pergunta do Claude, inteiros.
- Reunião (10 e 2 min) e lembrete, porque ele mesmo marcou.
- Fim do foco e do timer.
- O que é ação dele: volume, menus, painel, energia, tela vista, coisas do celular.

**O que fica retido no sino:** terminou, fila mandada, bateria baixa, uso, limite voltou, resumo da partida, impressora, subagentes e trabalho.

**Passos**
1. `lib/quiet.ts` e testes. `lib/quiet-store.ts`: `getQuiet()`, `setQuietInputs()`, `startManual(minutes | null)`, `stopManual()`, `subscribe`. Guarda `{ manual, heldSince }` em `notch.quiet.v1`; JSON torto = nada. Não importa `bridge.ts`, para não fechar um ciclo.
2. **Um lugar só para o som:** `send()` do `lib/bridge.ts` descarta `{ type: 'sound' }` com `getQuiet().muted`. Tirar os `if (!inCall)` do som em `notch.tsx`, `use-limit-back.ts` e `use-reminders.ts`. Não mexer em `use-accessories.ts` (é da parte 3).
3. **Um lugar só para o retido:** `pushNotice()` marca `held: true` quando `hush` ou `game`. Exceções: `reminder` e `vpn` nunca; `meeting` só no jogo. Fontes novas em `NoticeSource`: `claude` (terminou, fila mandada) e `game` (resumo), com ícone e cor em `notices-view.tsx`.
4. `hooks/use-quiet.ts`: recebe `{ game, call, focus }` (nesta fase, `focus` = o timer que já existe). Um `setTimeout` até o fim, limitado a 60 s por volta; confere de novo no `wake` e no `visibilitychange`.
5. `showDone` em `notch.tsx`: com `hush` ou `game`, grava o "terminou" no sino, com o tópico ou o projeto. O mesmo para fila mandada e resumo.
6. `surface.ts`: trocar o campo `inCall` por `quiet: boolean` (= `hush`). `use-ask-keys` e os cartões do pedido passam a receber `discreet`.
7. **Cartão ao sair** (`held`): quando some o último motivo e passam 3 s (o microfone pisca), conta os avisos com `held` desde `heldSince` e ainda não vistos. Zero = nada. Senão, por 20 s: "4 avisos no silêncio · NotchAPI terminou", com **[Ver]**, que abre os Avisos.
   - `CardKind` e `Mode` `held`, 520×54, em `SELF_CARDS`, `NO_AUTO_OPEN`, `CLEAR` e `CARD_LABEL`.
   - Prioridade logo abaixo de `focus`. No Modo fino não aparece (fica no sino).
8. **Ligar e desligar:**
   - Menu rápido: item só ícone (`BellOff`), 1 clique = 1 hora, de novo = desliga. `quickMenuWidth` ganha 38 px.
   - Cabeçalho dos Avisos: "Silêncio 1 h"; ligado, "até 15:40 · Até eu desligar · Desligar".
   - Busca: `quiet.hour`, `quiet.hold` e `quiet.off` (este só com silêncio manual). `LauncherContext` ganha `manualQuiet`.
9. **Chip na pílula e no dock** (`silence-chip.tsx`, ao lado do `FocusCountdown`): `BellOff` e "42 min", pelo relógio de minuto; sem prazo, só o ícone. Só para `manual` e `windows`. Clicar abre os Avisos. O sino do painel vira `BellOff` com qualquer motivo.

**Contratos:** nenhuma mensagem nova e nenhum config. Documentar no `CONTRATOS.md` §2.3 que `sound` pode não ser mandado.

**Por ambiente**
- Modo Jogo e sono: o prazo corre; ao voltar, confere e mostra o cartão.
- "Os dois": store único; cartão e chip só no notch (`noFixed`).
- Celular: não aparece, e o push de permissão continua. O push de "terminou" do Modo fino também continua, por ser outro canal.
- Linux: funciona inteiro, menos o motivo `call` (`privacyUse: false`).

**Testes**
- Novo `silencio.test.mjs`: tabela de motivos, união, prazo vencido, JSON torto, contagem do retido, exceções.
- Atualizar os que usam `inCall` na superfície: `surface`, `avisos-pilha`, `lembretes`, `superficie-dupla`, `dock-esperto`, `microfone`; e a largura do menu em `fino.test.mjs:147-150`. `atalho-pedido` só se a assinatura mudar.
- `npx tsc -b --noEmit`, `npm run lint`.

**Prévia 187, `silencio.mjs`:** chip com prazo e sem prazo; pedido inteiro e nenhum `sound` mandado; "terminou" escondido e no sino; cartão ao sair com 1 e com 4; menu rápido em P, M e G. Repetir `chamada-discreta`, `avisos-pilha`, `menu-rapido` e `notch-fino`.

**Riscos**
- Silêncio esquecido com Neko ou Modo fino, onde não há chip: só o sino e o menu mostram. Aceito.
- Mudar `inCall` pode soltar o texto do pedido em chamada: a cena `chamada-discreta` é obrigatória.

**Só no notch real:** som de verdade calado, entrar e sair de uma call, reiniciar o notch no meio do silêncio.

## 2. Foco 25/5, timer e Foco do Windows (parte 2 de 4)

**Hoje [V]**
- `use-focus.ts` guarda `{ end, minutes }` em `notch.focus`. Se o notch reabre depois do fim, o foco some calado (`loadFocus`).
- Não confere no `wake`. A duração só aceita 25 ou 50 (`host/settings.ps1:13`).

**Decisões**
- **Timer livre = lembrete com contagem.** `Reminder` ganha `timer?: { minutes }`. Guardar, acordar, cartão com 5/15/Feito, sino e Modo Jogo já vêm prontos. Roda junto com o foco.
- É contagem regressiva, mínimo de 1 min. Contar para cima fica de fora.
- **Ciclo:** o foco acaba, a pausa começa sozinha e o silêncio sai. A pausa acaba e **o próximo foco espera um clique**, para não rodar sem ninguém na mesa.
- Silêncio só no foco, não na pausa.
- **Foco do Windows:** ler `FocusSessionManager.IsFocusActive` (API pública, sem admin). Medido aqui: carrega em 5 ms, lê em 0,7 ms [V].
- **Não** usar o "Não incomodar" (`NotificationMode`, que também dá para ler): quem o deixa sempre ligado teria o notch mudo para sempre.

**Contratos**
```ts
// lib/focus-cycle.ts (pura), guardado em notch.focus.v2; lê o notch.focus antigo uma vez
interface FocusState { phase: 'work' | 'break'; start: number; end: number; minutes: number; breakMinutes: number }
stepFocus(state, now): { state: FocusState | null; event: null | 'workDone' | 'breakDone' | 'workLate' }
```
- `workLate` = passou mais de 2 min do fim (dormiu ou o notch estava fechado): não inicia a pausa, mostra "Foco de 25 min acabou às 14:05" e grava no sino.
- H→U `windowsFocus { on: boolean }`: no `ready` e quando muda. Em `remote.ts`: `skip`.
- Config: `foco` ↔ `focusMinutes`, inteiro de 5 a 120 (padrão 25). `focoPausa` ↔ `focusBreak`, 1 a 30 (padrão 5). `silencio { focoWindows }` ↔ `quiet { windowsFocus }`, booleano, padrão ligado. Campo ausente na mensagem = mantém o salvo.
- O celular continua mudando só 25 ou 50: `$FOCUS_MINUTES` e o `relay.js` ficam, e a faixa nova usa outra função. O tipo `FocusMinutes` vira `number`; conferir `phone/remote-settings-pages.tsx:85` no `tsc`.

**Passos**
1. `focus-cycle.ts`, `focus-store.ts` (desenho do `reminders-store.ts`) e `use-focus.ts` por cima. Conferir no `wake`, no `visibilitychange` e a cada 60 s no máximo.
2. `MAX_TIMER_MS` do `use-reminders.ts` cai para 60 s: depois do sono do PC o `setTimeout` pode atrasar [S].
3. `reminders.ts`: campo `timer` (conferido no `loadReminders`) e `timerArgs()` para `> timer 10m macarrão` (texto opcional, vira "Timer de 10 min"). Tirar `timer` das palavras de `reminder.new`.
4. Busca: `> foco`, `> foco 50`, `> foco 50/10` e `> foco parar`, com a linha de prévia igual à do lembrete.
5. Pílula e dock: `FocusCountdown` com cor própria na pausa; `TimerCountdown` do timer mais próximo. Só esses componentes redesenham, 1 vez por segundo, sem animação CSS. `focusRunning` passa a valer com foco **ou** timer.
6. `focus-peek.tsx` no lugar do `FocusDonePeek`:
   - fim do foco: "Pausa de 5 min começou" · [+5 min de foco] [Parar];
   - fim da pausa: [Começar foco] [Parar].
7. `use-quiet`: `focus` = fase `work`; `windows` = mensagem do host **e** ajuste ligado.
8. Ajustes › Geral: dois passos (− 25 + foco, − 5 + pausa) e a linha "Silenciar durante o Foco do Windows".
9. Host: `windows-focus.ps1` com `Sync-WindowsFocus`, chamado no `ready` e no `$claudeTimer` de 15 s, que nunca para [V]. Sem timer novo e só manda se mudou. Sem o tipo WinRT, fica quieto e registra uma vez no log.

**Por ambiente**
- Modo Jogo: conta e não toca; o aviso vai também ao sino.
- Sono: `workLate`. Reinício do notch: continua de onde estava.
- "Os dois": contagem só no notch. Celular: não aparece.
- Linux: foco e timer funcionam; o Foco do Windows nunca chega e a linha some com `platform === 'linux'`.

**Testes**
- `foco-ciclo.test.mjs`: fim, atraso, migração, estado torto. `lembretes.test.mjs`: timer, texto vazio, JSON antigo.
- Host: faixa de `foco` e `focoPausa`, campo ausente, `Sync-WindowsFocus` com leitor falso. `celular-ajustes.test.ps1` tem de continuar recusando `focusMinutes: 30`.
- Parser dos `.ps1` mexidos, `host-lint.ps1`, `cs-bundle.test.ps1`, `tsc` e lint.

**Prévia 188, `foco.mjs`:** foco, pausa, timer, foco com timer, os dois cartões, Ajustes › Geral cabendo em P, chip do Foco do Windows. Repetir `lembretes` e `ajustes-cabe`.

**Risco:** largura da pílula mudando a cada segundo. Usar `tabular-nums` e conferir que a caixa só muda quando o número perde uma casa.

**Só no notch real:** suspender com foco rodando; ligar o Foco pelo Windows (até 15 s para o chip) [S: o valor acompanha ao vivo].

## 3. Bateria do fone ao conectar (parte 3 de 4)

**Hoje [V]**
- `battery.ps1` lê a cada 2 min. `battery.cs` já dá nome, tipo, nível e `bt:<mac>` dos pareados (`PairedAsync`).
- `winrt/bluetooth-pair.cs` já usa `DeviceWatcher`, compilado em memória.
- Sonda aqui: compilar levou 174 ms; o vigia listou os 4 pareados em 250 ms. **Nenhuma conexão real foi observada.**

**Decisões**
- Cartão só para **fone e controle**. Mouse e teclado BLE dormem e reconectam o tempo todo, então só atualizam a lista.
- Mesmo aparelho: no máximo 1 cartão a cada 10 min.
- É informação passageira: sem som e nunca vai para o sino.
- Reusa o cartão `battery`, então `surface.ts` e `notch.tsx` não mudam e o silêncio já o esconde.

**Contrato:** H→U `accessoryConnected { id, name, kind: 'headset' | 'controller', level: number | null, at }`. Em `remote.ts`: `skip`. A interface ignora se `at` tem mais de 15 s.

**Passos**
0. **Antes de escrever o resto**, a orquestradora roda com o Gustavo uma sonda de 2 min: ligar e desligar o fone e ver se `Updated` traz `IsConnected`. Se não trouxer, a fase para e volta ao planejador.
1. `winrt/bluetooth-watch.cs` (C# 5): vigia de pareados com `IsConnected`, `IsPaired`, `DeviceAddress` e `ContainerId`.
   - O filtro **precisa** ter `OR System.Devices.Aep.Bluetooth.IssueInquiry:=False`, como o `GetDeviceSelectorFromPairingState` devolve [V]. Sem isso o Windows pode ficar procurando aparelhos e atrapalhar o áudio e o Wi-Fi.
   - Como o filtro com `OR` pode trazer não pareados, conferir `IsPaired` no código.
   - O que chega antes do `EnumerationCompleted` é a base e não avisa. Depois, só falso → verdadeiro avisa.
   - Entrega pelo `Dispatcher.BeginInvoke`, como o `FolderWatch` (referência extra: WindowsBase).
2. `bt-connect.ps1`: compila 5 s depois do `ready`, só com o módulo `acessorios` ligado e rádio presente. Ao conectar, lê `PairedAsync` em 2,5 s; sem nível, de novo em 4 e 8 s (3 leituras e acabou). Casa pelo endereço e, se falhar, pelo `ContainerId`.
3. Não manda com Modo Jogo, tela cheia ou interface dormindo. Vigia que parou sozinho: tenta em 60 s, até 5 vezes.
4. `modules.ps1` liga e desliga com `acessorios`; o fechamento do host para o vigia.
5. `use-accessories.ts`: o alerta ganha `reason: 'low' | 'connected'`, 6 s na tela. Nível abaixo de 15% mostra só o cartão de bateria baixa.
6. `BatteryPeek` e `dock-notice.tsx`: "Fone conectado · 80%" em verde; sem nível, só "Fone conectado".
7. Log sem nome nem endereço.

**Por ambiente**
- Modo Jogo e tela cheia: não aparece. Volta do sono do PC: um cartão se o fone reconectar.
- "Os dois": só no notch. Celular e Linux: não aparece.
- Anti-cheat: não abre handle de nenhum processo.

**Testes:** `fone-conectou.test.ps1` com vigia falso (base não avisa, trava de 10 min, 3 leituras, tipos, Modo Jogo) e compilação real num `powershell.exe` separado, **depois dos tipos do host**. `node --test` do alerta. Parser, `host-lint`, `cs-bundle.test.ps1`, `tsc` e lint.

**Prévia 189, `fone-conectou.mjs`:** com nível, sem nível, nível baixo, trecho no dock, mensagem velha ignorada.

**Riscos**
- **Fone por receptor USB 2.4 GHz (Razer) não é Bluetooth:** não há evento e ele fica de fora.
- O nível logo ao conectar pode ser o da última vez [S].

**Só no notch real:** ligar o fone, tirar e pôr na caixa, desligar o Bluetooth e ligar de novo.

## 4. PC acordado com o Claude (parte 4 de 4): em espera

**Recomendação: não abrir agora.** Com as regras pedidas, ela não muda nada nas duas máquinas:
- Na tomada, "Suspender depois de" já é **nunca** no ThinkPad (medido hoje) e no Avell (`docs/planos/celular-suspender.md` §1).
- Na bateria o pedido seria solto. E mesmo segurando, em Modern Standby o Windows derruba o pedido 5 min depois do tempo de suspensão [V, doc do `PowerSetRequest`].
- Tampa, botão e "Suspender" passam por cima do pedido [V, mesma doc].

**Abrir só se** ele puser suspensão por tempo na tomada. Nesse caso:

1. `power-request.cs`: `Acquire(reason)` e `Release()`, idempotentes, com `PowerCreateRequest` + `PowerRequestSystemRequired`; a tela pode apagar. Preferir ao `SetThreadExecutionState`: não depende da thread e mostra o motivo no `powercfg /requests`. Sonda: o estado do sistema foi de `0x0` a `0x1` e voltou, sem admin [V].
2. `claude-awake.ps1`, `Test-ClaudeAwakeWanted` (pura). Segura com ajuste e módulo Claude ligados, na tomada, e alguma sessão:
   - `trabalhando` com `atualizado` há menos de 30 min (o mesmo corte da interface, `lib/claude.ts:99`); ou
   - `esperando` há menos de 10 min.
3. **Sessão presa:** se o Claude fecha sem `SessionEnd`, ou um subagente mexe no estado depois do `Stop`, a sessão fica em `trabalhando`. O corte de 30 min solta. Teto de 8 h seguidas, zerado quando nada trabalha.
4. `Update-Claude` guarda `id`, `estado` e `atualizado` ao ler. A conferência roda no fim dele e no `$claudeTimer` de 15 s. Soltar no fechamento; se o host cair, o Windows solta sozinho.
5. Contrato: `claudeAwake { state: 'off' | 'idle' | 'on' | 'battery' | 'limit' }`. Config `pcAcordado` ↔ `keepAwake`, padrão ligado. Capacidade `keepAwake`, em que chave ausente vale "não"; Linux `false`. Em `remote.ts`: `skip`.
6. Linha em Ajustes › Claude: "Não suspender enquanto o Claude trabalha", com o estado de agora.

**Por ambiente:** Modo Jogo e sono do notch não mudam nada; "Os dois" igual; celular e Linux não aparecem.
**Testes:** `claude-acordado.test.ps1` (tomada, bateria, presa, teto, módulo desligado) e um `Acquire`/`Release` real. **Prévia 190:** a linha nos cinco estados.
**Só no notch real:** suspensão em 2 min na tomada, com aviso antes e valor original devolvido.

## 5. Teste no notch real (uma rodada, com a orquestradora)
1. Menu rápido › silêncio; o Claude termina: nada aparece. Desligar: cartão com a contagem.
2. Pedido de permissão no silêncio: aparece inteiro e sem som.
3. Entrar e sair de uma call; ligar e desligar o Modo Jogo.
4. `> foco 5/1` até o fim da pausa; `> timer 1m chá` junto.
5. Reiniciar o notch e suspender o PC com foco rodando.
6. Ligar o fone Bluetooth.
7. Repetir 1, 4 e 6 em "Os dois" e no dock.

## 6. Perguntas para o Gustavo
Nenhuma.
