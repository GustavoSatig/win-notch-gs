# Agora › Lista de hoje (3 partes)

> **Estado (29/12/2026): parcial.** As partes 1 (tarefas) e 2 (horário e foco) estão na main desde 29/12; faltam a parte 3 e o notch real (§7). Ver `docs/quadro.md`.

> Base: `main` em `7173ee8`. Só leitura: nada foi alterado, buildado nem testado. Nome sugerido: `C:\Projetos\Pessoal\note-setup\docs\planos\lista-hoje.md`. O `docs.test.mjs` exige a linha Estado e o link do plano no quadro.
> As linhas citadas são dessa base. Depois da #156, vale o nome da função, não o número. Caminhos sem prefixo são de `notch2/ui/src`; `host/` é `notch2/host`.

## 0. Partes

| Parte | Tam. | Host? | Prévia | Entrega sozinha |
| :--- | :--- | :--- | :--- | :--- |
| **Agora › Lista de hoje: tarefas (parte 1 de 3)** | M | sim, o único | 290 | criar, marcar, editar, apagar, subir, contador, virada do dia |
| **Agora › Lista de hoje: horário com aviso e foco (parte 2 de 3)** | M | não | 291 | "14:30" vira aviso; botão de foco em cada tarefa |
| **Agora › Lista de hoje: hábitos com sequência (parte 3 de 3)** | M | não | 292 | hábitos, "5 dias seguidos", botão de repetir |

- Uma de cada vez, nesta ordem, um commit por parte. **A parte 1 só começa com a #156 na main.**
- O arquivo e o host já nascem completos na parte 1, com horário e hábitos. As partes 2 e 3 são só interface, e o formato não muda depois.

## 1. O que muda para o usuário

- **Cartão "Hoje":** ícone de lista com `2/7`, ao lado do ícone das notas. A altura do cartão não muda.
- **Linha do próximo evento:** sem evento (ou com a Agenda desligada) e com tarefa pendente, a linha mostra a próxima tarefa. Clicar nela abre a lista.
- **Tela "Hoje"** dentro da aba Agora, com caixinhas, contador "2 de 7" e um campo para criar.
- **Busca:** `> tarefa comprar pão` ou `> hoje comprar pão` + Enter.
- Começa vazia, sem exemplo. **Nada na área de trabalho.**

### O papel de cada um

| O que | Serve para | Diferença |
| :--- | :--- | :--- |
| **Tarefa** | fazer hoje e riscar | tem caixinha e contador; não feita, segue para o dia seguinte |
| **Hábito** | repetir em dias certos | volta sozinho; tem sequência |
| **Lembrete** | avisar numa hora | some depois de avisar; vai até 7 dias à frente |
| **Nota** | texto para reler | sem caixinha nem hora |
| **Agenda** | compromissos do calendário | só leitura |
| **Fila** | prompts para o Claude | não é tarefa pessoal |
| **Trabalho** | tickets e builds | vem de fora; não mistura |

**Tarefa com horário usa o mesmo aviso do lembrete** (cartão com 5 min, 15 min e Feito), mas **não vira um segundo item** na lista de lembretes. A tarefa é a única fonte: editar, riscar ou apagar muda o aviso junto. "Feito" no cartão risca a tarefa.

## 2. Decisões

1. **Nome no código: `tasks`.** `today` já é do cartão (`lib/today.ts`, `data-part="today"`).
2. **Virada do dia é conta, não evento.** Nada roda à meia-noite. A tela calcula com o dia local de agora:
   - Aparece: tarefa não feita (de qualquer dia) e tarefa feita com `doneDay >= hoje`.
   - Não feita passa para hoje com "de ontem" ou "de 26/12" à direita. O horário velho não aparece nem avisa.
   - Feita fica **no mesmo lugar**, riscada, até o dia virar.
   - Por ser conta, PC desligado, suspenso ou ligado à meia-noite dão o mesmo resultado. O `useClock` (`components/notch.tsx:386`) redesenha na virada do minuto. Depois de suspender, pode atrasar até 1 min.
   - **Fuso:** o dia é gravado como texto local (`2026-12-29`), não como hora. Relógio que voltou: dia maior que hoje conta como hoje, e nada some.
3. **A lista inteira é gravada de uma vez.** Diferente das notas, que gravam uma por uma. São poucos itens, e isso resolve ordem, marcar e hábito com uma mensagem só. Repetir a gravação não duplica.
4. **Grava na hora de cada ação**, sem espera de 500 ms. Uma gravação por vez; o que mudar no meio vai na seguinte.
5. **Limites:** 50 tarefas à vista, 20 hábitos, 120 letras cada. Lista cheia recusa, nunca joga fora.
6. **Reordenar:** seta "Subir", como na Fila, e Alt+↑/↓ com a linha em edição. Sem arrastar.
7. **Editar:** clicar no texto vira campo na própria linha. Enter ou sair do campo salva; Esc desiste. Texto vazio volta ao anterior.
8. **Apagar:** lixeira com dois cliques (`useConfirm`).
9. **Altura:** `TALL` (350), como as Notas.
10. **Capacidade `tasks`, só se o host disser.** Host antigo, Linux e celular não mostram nada. Sem módulo nem ajuste novo.
11. **`host/tasks.ps1` copia o molde do `notes.ps1`; não extrair função comum.** As notas ainda esperam o teste no notch real.

**Fora:** cartão na área de trabalho, arrastar, agendar para outro dia, subtarefas, etiquetas, prioridade, histórico ou gráfico, aviso de hábito, tarefa no notch fechado, no chat da IA, na API local, no celular, no Linux, em Perfis ou em "Levar ajustes", e sincronizar os dois PCs.

## 3. Contratos (parte 1)

### 3.1 Mensagens (`contracts/messages.ts`, junto das notas, :98 e :377)

```ts
// lib/tasks.ts
interface TaskItem {
  id: string        // 16 hexadecimais minúsculos (newNoteId de lib/notes.ts)
  text: string      // 1 a 120, aparado, uma linha
  day: string       // 'AAAA-MM-DD' local
  time: string      // 'HH:MM' ou ''
  alertAt: number   // ms do próximo aviso; 0 = nenhum
  doneDay: string   // 'AAAA-MM-DD' ou '' = não feita
}
interface HabitItem {
  id: string; text: string
  days: number        // máscara 1 a 127; bit 0 = domingo (getDay)
  last: string        // último dia marcado, ou ''
  streak: number      // sequência até `last`
  prevLast: string; prevStreak: number   // só para desmarcar hoje
}
// interface → host
| { type: 'tasks' }
| { type: 'tasksSave'; seq: number; tasks: TaskItem[]; habits: HabitItem[] }
// host → interface
| { type: 'tasks'; ok: boolean; tasks: TaskItem[]; habits: HabitItem[] }
| { type: 'tasksResult'; seq: number; ok: boolean; reason: '' | 'invalid' | 'io' }
```
- Vazio é sempre `''` ou `0`, nunca `null` (evita o `{}` do PowerShell 5.1).
- `tasks { ok: false }` = arquivo preso. A tela mostra "Não deu para ler a lista", nunca o vazio, e não deixa criar nem gravar.
- `tasksSave` responde só com `tasksResult`.
- `tasksResult` **não** entra em `$SLEEP_EVENT_TYPES`: com uma gravação por vez, só a última resposta importa.

### 3.2 Celular
- `lib/remote.ts`: `tasks` e `tasksResult` = `'skip'` (:87); `tasks` e `tasksSave` = `'drop'` (:253); `REMOTE_CAPS.tasks = 'off'` (:360).
- Não pôr em `phone-mirror.ps1`, `mirror.js` nem `relay.js`.

### 3.3 Arquivo `%LOCALAPPDATA%\gustavo-notch\tarefas.json`
UTF-8 sem BOM.
```json
{ "v": 1,
  "tarefas": [ { "id": "9f2c41d07be8a635", "texto": "ligar para o dentista", "dia": "2026-12-29", "hora": "14:30", "avisarEm": 1798565400000, "feitaDia": "" } ],
  "habitos": [ { "id": "1b2c41d07be8a635", "texto": "beber água", "dias": 127, "ultimo": "2026-12-28", "seguidos": 5, "antesUltimo": "2026-12-27", "antesSeguidos": 4 } ] }
```
- Ordem do array = ordem da tela.
- Mesma proteção do `notes.ps1`:
  - gravação por `.tmp`, `Flush($true)` e `File.Replace`, com 5 tentativas de 30 ms;
  - arquivo ilegível, `v` diferente de 1 ou item torto = cópia `tarefas.json.ilegivel-<data>` antes da primeira gravação;
  - sem conseguir copiar, não grava e responde `io`;
  - a memória só muda depois do disco.
- Não existe = vazio, e ler não cria o arquivo. `habitos` ausente = vazio, sem ser torto.
- O host valida formato e limites, sem conta de data. Item inválido numa gravação recusa tudo com `invalid`.
- Limite do host: **100 tarefas** (50 à vista mais as feitas de ontem) e 20 hábitos.
- Quem poda é a interface, a cada gravação (`pruneTasks`): saem as feitas com `doneDay` anterior a ontem. Passou de 100, saem as feitas mais antigas.

### 3.4 Privacidade
- O texto nunca vai ao log, `localStorage`, Avisos (sino), chat, API, celular nem título de janela.
- Log do host: só `Tarefas (<ação>): <tipo da exceção>`. Nunca `$_` nem `Exception.Message`.
- Nada de `console.*` nos arquivos novos.

## 4. Parte 1: tarefas

### 4.1 Tela (`components/tasks-view.tsx`, `data-tasks-view`, `data-part="tasks-view"`)
- **Topo:** `‹ Hoje`, a data (`todayHeader`), "2 de 7" e, à direita, o estado: "Não salvou. Tentando de novo…" ou "Não deu para salvar" com [Tentar de novo]. Gravando ou salvo: nada.
- **Campo** embaixo do topo: "Nova tarefa…", `maxLength` 120. Enter cria no fim, limpa e continua no campo. Não foca sozinho ao abrir.
- **Lista** com `notch-scroll`, linhas de 30 px:
  - caixinha de 16 px com área de clique de 28 px, `role="checkbox"`, `aria-checked`;
  - texto com `truncate`; feita: riscado e `text-white/40`;
  - à direita: "de ontem" em `text-amber-200/70`;
  - com o mouse ou o foco na linha: Subir e lixeira, em espaço já reservado, para o texto não pular.
- **Vazia:** "Nada para hoje. Escreva aqui em cima, ou digite > tarefa na busca."
- **Cheia:** campo desligado, "Já são 50: conclua ou apague alguma".
- **Falha ao ler e carregando:** como em `notes-view.tsx:129-140`.
- **Teclado:** um `useTypingField(onTyping)` para todos os campos. Esc no campo: `stopPropagation()` e `blur()`; na edição, desiste antes. `useEscBack(true, onBack)`.
- Só `.card` e `text-white/xx`. Sem animação em loop.

### 4.2 Cartão "Hoje" (`components/today-card.tsx`)
- Prop opcional `tasks?: { done; total; next: string | null; onOpen }`.
- `TasksButton`: molde do `NotesButton` (:419), ícone `ListTodo` de 12 px, `data-part="today-tasks"`, antes das notas. Zero tarefas: só o ícone. Todas feitas: `text-emerald-300`.
- Linha do evento: se `event.tone` for `none` ou `off` e houver `next`, vira botão `data-part="today-next-task"` com "Falta: comprar pão". Mesma altura (16 px), com `stopPropagation`.

### 4.3 Busca
- `lib/tasks.ts`: `taskArgs` usa `argsAfter` com `/^\s*(tarefa|hoje)(?=\s|$)/` e devolve `null` sem texto depois. Assim `>tarefa` sozinho ainda lista os comandos, inclusive "Gerenciador de tarefas".
- `lib/launcher.ts` (:48, :52, :143, :147), **antes** dos `system.*`, os dois com `needs: 'tasks'`:
  - `tasks.open`: "Lista de hoje", dica "Abre as tarefas na aba Agora", palavras `tarefas, hoje, lista, afazeres, pendencias, todo`;
  - `task.new`: "Tarefa…", dica "Ex.: > tarefa comprar pão (Enter guarda e fecha)", `prefixOnly`.
- `TaskRow` (`data-task-row`, molde `NoteRow`): "Para hoje: comprar pão", com "Enter guarda".
- Falha: o texto fica, a linha diz o motivo e Enter repete com o **mesmo id**. A tarefa já fica na lista em memória e o store segue tentando; nada se perde.

### 4.4 Arquivos
**Novos:** `host/tasks.ps1` (BOM), `host/testes/tarefas.test.ps1` (BOM), `lib/tasks.ts`, `lib/tasks-store.ts`, `hooks/use-tasks.ts`, `components/tasks-view.tsx`, `tools/testes/tarefas.test.mjs`, `tools/scenes/tarefas.mjs`.

**Alterados.** `*` = a #156 também mexe; só acrescentar linhas, sem reformatar.

| Arquivo | Mudança |
| :--- | :--- |
| `host/notch2.ps1:209,260,399` | Carga depois do `notes.ps1`; comentário; `'tasks' { Send-Tasks }` e `'tasksSave' { Save-Tasks $msg }` |
| `host/capabilities.ps1:113` | `tasks = { [bool]$TASKS_READY }` |
| `host/testes/capacidades-modulos.test.ps1:55` | Contagem **51 → 52** e um `Check` como o das notas (:69) |
| `linux/capabilities.js:74`, `linux/testes/config-rapidas.test.js:39` | `tasks: false` e o teste |
| `contracts/messages.ts`, `contracts/files.ts:204`, `lib/remote.ts` | §3 |
| `lib/capabilities.ts:54,70` | `'tasks'` em `Capability` e em `ONLY_IF_SAID` |
| `lib/launcher.ts`, `components/launcher-results.tsx:21,25,141`, `hooks/use-launcher-commands.ts:54` | §4.3 |
| `components/apps-tab.tsx` | Ao lado de cada ponto das notas: :57, :74, :109-113, :138-140, :157, :290, :294, :324, :355, :448 |
| `lib/shell.ts:12,15,34,45,65`, `lib/last-pane.ts:10,29,37` | `'tasks'` ao lado de `'notes'` |
| `lib/panel-size.ts:4,27,54,62` * | `'tasks'` em `PanelPane`, em `wanted` (TALL) e em `currentPane`, **depois** de `notes` |
| `components/notch.tsx` * | :197, :240, :296, :304, :315, :334, :467, :626, :660, :873, :915, :941, :1328 |
| `components/panel-view.tsx` * | Props (:76), `quickTask` na `AppsTab` (:192), `case 'tasks'` (:201), `TodayCard` (:228), `setTasksOpen(false)` no `onPick` (:254) |
| `components/today-card.tsx` | §4.2 |
| `tools/testes/{abas,shell,last-pane,painel-altura}.test.mjs` | Campo `tasks: false` nas bases e `PANES`; os padrões de `abas.test.mjs` que leem `setNotesOpen(false)` seguido de outra linha, e o do `currentPane` (:95) |
| `notch2/CONTRATOS.md:96,418,790` | Mensagens, arquivo, capacidade |

**Não tocar:** `device-panel.tsx`, `quick-toggles.tsx`, `control-edit.tsx`, `system-cells.tsx`, `note-tab.tsx`, `media-card.tsx`, `notes*`, `settings-transfer.ps1`, `sleep.ps1`, `day-context.ts`, `novidades.json`, `LOG.md`, `quadro.md`, `feito.md`.

A fase da música só divide com esta a coluna da aba Agora. O cartão "Hoje" não muda de altura, então a área da mídia fica igual.

### 4.5 Passos
1. **`host/tasks.ps1`.** Cabeçalho no padrão da casa. Nomes `$TASKS_*` e `$script:tasks*` (o lint barra nome repetido). Funções: `Read-TasksFile`, `Initialize-Tasks`, `Backup-TasksFile`, `Write-TasksFile`, `Send-Tasks`, `Save-Tasks $msg`.
   - `$msg.tasks` e `$msg.habits` têm de ser `-is [array]`; senão, `invalid`. Não usar `@($msg.tasks)`: com `$null` vira um item.
   - Id repetido entre tarefas e hábitos = `invalid`. Padrões com `-cmatch` e `\z`: id `^[0-9a-f]{16}\z`, dia `^\d{4}-\d{2}-\d{2}\z`, hora `^([01]\d|2[0-3]):[0-5]\d\z`.
   - Números: recusar texto; `avisarEm` cabe em `[int64]`.
   - Nenhum `if` dentro de `@{}`; listas calculadas antes, com `@(...)`.
2. Ligações do host, capacidade, contagem, Linux.
3. Contratos e listas da interface; o `tsc` acusa o que faltar.
4. **`lib/tasks.ts`** (puro): limites, `dayKey(ms)` (hora local), `dayDiff(a, b)` com `Date.UTC` nas partes, `cleanTaskText` (junta espaços, tira quebras, apara), `visibleTasks`, `dayCount`, `carriedLabel`, `pruneTasks`, `nextTask`, `parseTasksMessage`, `taskArgs`, textos dos motivos.
5. **`lib/tasks-store.ts`**, com `send`, `now`, `after`, `cancel` e `newId` injetáveis. Ações: `load`, `add`, `toggle`, `edit`, `remove`, `up`, `quickAdd(id, text, done)`, `retry`, `flushNow`.
   - Cada ação muda a memória, marca `dirty` e chama `pump()`. `pump` só envia se não houver gravação no ar.
   - Resposta com `seq` antigo é ignorada. Sem resposta em 2 s = falha.
   - `io` ou sem resposta: repete em 5 s, até 3 vezes; ação nova zera a conta. `invalid`: falha na hora, sem repetir.
   - Lista do host que chega com mudança local pendente é ignorada.
   - Sem lista carregada, ou com falha de leitura, nenhuma ação grava.
   - `toggle` põe `doneDay` = hoje ou `''`. `up` troca com a tarefa **visível** de cima.
   - Preserva `habits`, `time` e `alertAt` como vieram.
6. **`hooks/use-tasks.ts`**, molde do `use-notes.ts`: store no módulo, nada sem a capacidade, `flushNow` no `visibilitychange` oculto e no `onSurfaceEvent('pagehide')`.
7. **`notch.tsx`**: `tasksOpen` e `tasksShown`, sempre logo depois do equivalente das notas. `rememberPane()` e `openPanel(` continuam com a mesma contagem (o `last-pane.test.mjs` confere).
8. Tela, cartão, busca, `CONTRATOS.md`, testes e cenas.

### 4.6 Testes puros e de host
**`tarefas.test.mjs`:**
- dia local às 23:59 e 00:00; virada de ano; dia maior que hoje;
- não feita passa e vira "de ontem"; feita some no dia seguinte; dez dias com o PC desligado;
- contador, poda, limite de 50, 120 letras;
- `taskArgs`: `tarefa x`, `hoje x`, `Tarefa x`; `tarefas`, `tarefa` e `hojeou` não casam;
- store: uma gravação por vez, mudança no meio, `seq` antigo, 3 repetições, `quickAdd` repetido com o mesmo id, `ok: false` não vira vazio nem grava, hábitos preservados;
- `skip`, `drop` e `off`; tipos fora dos três arquivos do celular; capacidade ausente = sem comando e sem pedido;
- limites iguais nos dois lados; sem `localStorage`, `console.` ou `pushNotice` nos arquivos novos.

**`tarefas.test.ps1`** (molde `notas.test.ps1`, pasta temporária, nunca o `LOCALAPPDATA` real):
- ler não cria; ida e volta com acento, emoji, aspas e `<>&'`; uma tarefa só sai como lista; listas vazias saem `[]`;
- cada campo inválido recusa tudo e o disco fica intacto; 100 passa, 101 não; 20 hábitos passam, 21 não;
- `habitos` ausente; quebrado = cópia idêntica antes de gravar; preso = `io`, e depois de solto grava; `.tmp` abandonado;
- sentinela `SEGREDO` nunca no log.

**Rodar em `notch2/ui`:** `npx tsc -b --noEmit`, `npm run lint` e `node --test` de `tarefas`, `notas`, `abas`, `shell`, `last-pane`, `painel-altura`, `agora-hoje`, `launcher`, `lembretes` e `notch-remoto`. **Host:** parser, `tarefas`, `notas`, `capacidades-modulos` e `sono` (`.test.ps1`), `host-lint.ps1`, `cs-bundle.test.ps1`. **Linux:** `config-rapidas.test.js`.

### 4.7 Cenas (`tarefas.mjs`, `PREVIEW_SLOT=290`)
Molde `notas.mjs`, em M e G. A executora escreve; a orquestradora roda.
- `tarefas-vazia`; `tarefas-lista` (7 tarefas, 2 feitas, uma de ontem; marcar manda um `tasksSave`); `tarefas-cheia` (50, com rolagem);
- `tarefas-editar` (Enter, Esc, vazio, Alt+↑); `tarefas-busca` (sucesso, falha, segundo Enter com o mesmo id);
- `tarefas-cartao` (0, 2/7 e 7/7; mesma altura; linha com e sem evento; o clique não abre a Agenda);
- `tarefas-falha`; `tarefas-dois` (painel no dock, `surface: 'dock'`).
- `clipCheck` em todas; uma foto em fundo claro e outra em escuro. Repetir `agora-hoje`, `notas-*` e `abas-*`.

## 5. Parte 2: horário com aviso e foco

### 5.1 Horário
- Vale **no começo** do texto, na tela e na busca: `14:30 ligar`, `9:00 ligar`, `14h30 ligar`, `14h ligar`. `2h estudar` continua texto.
- `parseTask(input)` em `lib/tasks.ts` devolve `{ text, time }`. Só a hora: "Falta o que fazer".
- Aparece à direita da linha, com `AlarmClock` de 10 px se ainda vai avisar. A edição abre com `14:30 ligar`, e tirar a hora tira o aviso.
- Hora que já passou hoje: guarda a hora, sem aviso. A linha da busca diz "já passou: sem aviso". Não pula para amanhã, ao contrário do `> lembrar`.
- Dar hora a uma tarefa "de ontem" muda o `day` dela para hoje.
- A lista não se reordena pela hora. A linha do cartão "Hoje" mostra a próxima com hora à frente; senão, a primeira pendente.

### 5.2 Aviso
- `alertAt` = ms de hoje na hora marcada, se for futuro; senão `0`. Marcar como feita zera; desmarcar recalcula.
- `lib/reminders.ts`: `Reminder` ganha `task?: true`; `cardText` discreto devolve "Tarefa".
- `ReminderSource { get, subscribe, owns, snooze, done, expire }`, implementado em `use-tasks.ts`. Os ids levam o prefixo `task:`. `get()` devolve a mesma referência enquanto nada muda.
- `useReminders(game, source)`: junta as duas listas **só dentro do hook** e manda cada ação para a dona. O bloco "Lembretes" do sino continua só com lembretes.
- Só avisa se `dayKey(alertAt)` for hoje. PC suspenso na hora: o cartão aparece ao voltar, no mesmo dia. No dia seguinte: nenhum cartão, só "de ontem".
- 5 e 15 min mudam só o `alertAt`; a hora mostrada fica. Sem resposta em 60 s: `alertAt = 0` e vai ao sino **sem o texto**: "Tarefa das 14:30", "Veja na lista de hoje".
- Jogo, chamada, silêncio e tela cheia: igual ao lembrete, porque é o mesmo caminho.

### 5.3 Foco
- Botão `Timer` na linha: `startFocus(focusMinutes, focusBreak, undefined, id)`, com as durações dos Ajustes. O painel fica aberto. Se havia outro foco, este toma o lugar.
- `FocusState` ganha `task?: string`, **só o id**, conferido em `loadFocus`; torto ou ausente = sem tarefa. "+5 min" e "Começar foco" mantêm a tarefa.
- A linha em foco mostra o `FocusCountdown` que já existe, e o botão vira "Parar".
- O fim do foco não risca nada. O texto da tarefa não entra no cartão do foco.

### 5.4 Arquivos e testes
- **Altera:** `lib/{tasks,tasks-store,reminders,focus-cycle,focus-store}.ts`, `hooks/{use-tasks,use-reminders}.ts`, `components/{tasks-view,reminder-peek,today-card,launcher-results,apps-tab,panel-view,notch}.tsx`, `CONTRATOS.md`.
- **Padrões de teste que mudam:** `lembretes.test.mjs:337` (o trecho `bell(...)` seguido de `removeReminder(id)`) e `foco-ciclo.test.mjs:130` (`startFocus` do cartão). O hook continua com **um** `setTimeout(check`.
- **Puros:** cada formato de hora; hora passada; aviso com jogo, sono no mesmo dia e no dia seguinte; soneca atravessando a meia-noite; Feito risca; lembrete e tarefa na mesma hora; foco antigo sem `task`; sino sem o texto.
- **Cenas (`tarefas-hora.mjs`, slot 291):** linha com hora, cartão do aviso, cartão em chamada, foco na linha. Repetir `lembretes-*`, `foco`, `silencio` e `avisos-pilha`.

## 6. Parte 3: hábitos

### 6.1 Regras (puras, em `lib/habits.ts`)
- `isDue(h, day)`: o dia da semana está na máscara. `prevDue(h, day)`: o dia previsto anterior.
- `streakNow`: `last >= hoje` → `streak`; `last >= prevDue(hoje)` → `streak` (hoje ainda dá tempo); senão `0`.
- `mark(h, day)`: guarda o estado em `prev*`; soma 1 se `last >= prevDue(h, day)`, senão recomeça em 1.
- `unmark`: volta aos `prev*`; só vale para a marca de hoje.
- **Dia não previsto não quebra a sequência.** Dia previsto sem marca quebra, **mesmo com o PC desligado**.
- **"Fiz ontem"** (`lateDay`): se só o último dia previsto ficou sem marca, foi há no máximo 3 dias e havia sequência viva, aparece "fiz ontem" (ou "fiz sexta"). Clicar chama `mark` naquele dia. Some ao marcar hoje.
- Texto: "1 dia", "5 dias seguidos"; se não for todo dia, "5 vezes seguidas"; zero, nada.
- Mudar os dias não zera: a conta usa a máscara de agora.

### 6.2 Tela
- Duas colunas (`1.5fr 1fr`): tarefas e **Hábitos**, com o campo "Novo hábito…". Vazio: "Nenhum hábito. Escreva um, ou use o botão de repetir numa tarefa."
- Linha com duas alturas de texto: nome e, embaixo, sequência e dias ("5 dias seguidos · seg a sex").
- Os de hoje primeiro. Os outros ficam apagados, sem caixinha.
- Clicar no nome edita e abre sete botões `D S T Q Q S S`, com no mínimo um ligado. Hábito novo nasce em todo dia.
- Com o mouse: foco e lixeira. Sem horário e sem aviso.
- **Botão de repetir na tarefa** (`Repeat`): move para Hábitos, todo dia, já com os dias abertos. Dica: "Repetir (vira hábito, sem horário)". Feita hoje: nasce marcada, com 1. Desligado com 20 hábitos.
- Busca: `> habito beber água` (com ou sem acento), comando `habit.new`.
- **Contador:** tarefas mais hábitos previstos para hoje, igual no cartão e na tela.

### 6.3 Arquivos e testes
- **Novos:** `lib/habits.ts`, `components/habits-column.tsx`, `tools/testes/habitos.test.mjs`, `tools/scenes/habitos.mjs`.
- **Altera:** `lib/{tasks,tasks-store,launcher}.ts`, `components/{tasks-view,apps-tab,launcher-results,notch,panel-view}.tsx`, `CONTRATOS.md`.
- **Puros:** todo dia; seg a sex na segunda; só quarta; marcar e desmarcar; PC desligado 1, 2 e 10 dias; "fiz ontem" e "fiz sexta"; ano bissexto; relógio para trás; mudança dos dias; conversão; contador.
- **Cenas (slot 292):** vazio, 5 hábitos, 20 com rolagem, dias abertos, "fiz ontem", em M e G. Repetir `tarefas-*`.

## 7. Notch real (orquestradora)
Antes de cada `SendKeys`, conferir que a janela da frente é a do notch. Usar texto inventado e apagar no fim.
1. Primeira abertura: vazia, e `tarefas.json` não existe.
2. `> tarefa` + texto + Enter: fecha; está na tela, no arquivo e no `0/1` do cartão.
3. Marcar, editar, subir e apagar; encerrar o processo do notch de teste pelo id; reabrir: tudo igual.
4. Com o notch fechado, mudar `dia` e `feitaDia` no arquivo para ontem e reabrir: a pendente vem "de ontem" e a feita some. **Não mexer no relógio do Windows.**
5. Painel no dock, em "Os dois": digitar e marcar. Tamanhos M e G; papel claro e escuro, com Vidro.
6. Parte 2: tarefa para 2 min à frente; soneca; Feito risca; deixar passar 60 s e ver o sino sem o texto; repetir com o Modo Jogo ligado pelo Gustavo (nunca criar `modo-jogo.ativo` na mão).
7. Parte 3: pelo arquivo, pôr `ultimo` em ontem e em anteontem e conferir a sequência e o "fiz ontem".
8. Procurar o texto no `notch2.log`: nada. Celular ligado: nada lá.

**Para o Gustavo:** criar três tarefas, uma com horário; riscar uma; deixar uma sem fazer e olhar no dia seguinte.

## 8. Riscos

| Risco | Tratamento |
| :--- | :--- |
| Um defeito gravar a lista vazia por cima, já que vai inteira | Nenhuma ação sem lista carregada; testes de `ok: false` e de arquivo preso |
| `notch.tsx`, `panel-view.tsx` e `panel-size.ts` disputados com a #156 | Começar depois dela; só acrescentar linhas |
| Testes que leem o código por padrão de texto | Listados em §4.4 e §5.4; atualizar o padrão, não apagar o teste |
| Aviso duplicado entre lembrete e tarefa | Uma fonte por item, um hook só, prefixo `task:` |
| Virada do dia atrasar depois de suspender | Até 1 min; o clique usa a hora real |
| Dois PCs | Cada um tem a sua lista e a sua sequência; dizer ao Gustavo |
| Texto legível no disco | Igual às notas: não é lugar para senha |

**Desfazer:** reverter o commit da parte. O arquivo fica e volta a valer. Sem a parte 3, os hábitos continuam guardados. Sem a parte 1, ninguém o lê.

## 9. Perguntas para o Gustavo
Nenhuma trava; o plano já assume a recomendação.
1. **O que você não fizer hoje passa sozinho para amanhã, com "de ontem" do lado?** Recomendo sim. A outra opção é sumir na virada do dia.
2. **Se você esquecer de marcar um hábito, quer um "fiz ontem" para não perder a sequência?** Recomendo sim, porque com o PC desligado não dá para marcar. A outra opção é zerar sempre.
