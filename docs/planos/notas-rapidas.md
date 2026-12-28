# Notch › Notas rápidas (parte única)

> **Estado (28/12/2026): parcial.** Implementado e na main; falta o roteiro no notch real (§7.3) e o teste do Gustavo. Ver `docs/quadro.md`.

> Base: `main` em `36e6c10`. Só leitura: nada foi alterado, buildado nem testado. Nome sugerido do arquivo: `docs/planos/notas-rapidas.md`.
> As linhas citadas são dessa base. Com outra fase juntada antes, vale o nome da função, não o número.

## 1. Objetivo
Anotar algo em segundos sem sair do que está fazendo, e reler depois:
- **Anotar:** na busca, `> nota comprar pão` + Enter. Guarda e fecha o painel.
- **Reler, editar, copiar, apagar:** tela **Notas**, dentro da aba Agora.

Começa vazio, sem nota de exemplo.

**Fora desta fase:** celular, Linux, busca dentro das notas, etiquetas, fixar, formatação, nota com lembrete, exportar, levar em "Levar ajustes" ou Perfis, atalho global, item no notch fechado, módulo ou ajuste novo. Histórico de cópias e widgets na área de trabalho foram recusados: **nada lê a área de transferência**, só há o botão que copia uma nota.

## 2. Decisões

| Onde morar | Avaliação |
| :--- | :--- |
| Aba própria | Não. A barra já está no limite de 6, que `abas.test.mjs` confere |
| Só na busca | Não. Serve para anotar, não para reler nem editar |
| Folha por cima do painel | Não. As folhas são para escolhas curtas; editar texto precisa da área toda |
| **Tela dentro da Agora + linha na busca** | **Sim.** Mesmo molde de Agenda, Agentes e Música; a barra não muda |

1. **Três entradas:** ícone no cabeçalho do cartão "Hoje"; comando `notes.open` ("Notas", também sugerido sem `>`); comando `note.new` ("Nota…", só com `>`), que preenche `>nota `.
2. **Gravação automática, sem botão Salvar:** 500 ms depois da última tecla. Grava na hora ao sair do campo, trocar de nota, sair da tela, e em `visibilitychange` (oculto) ou `pagehide`. O timer mora no store, não no componente, para o painel fechar sem perder nada.
3. **Só fica na lista o que tem texto.** "Nova nota" abre um editor em branco; a nota nasce no primeiro caractere que não seja espaço. Apagar todo o texto de uma nota existente **não** a apaga: a última versão fica no disco e aparece "Vazia não é salva. Use a lixeira para apagar." Ao sair dela, volta o texto salvo.
4. **Lista cheia recusa** e nunca joga fora a mais antiga. Texto longo é recusado e nunca cortado (o campo já tem `maxLength`).
5. **Limites: 100 notas de 3000 caracteres.** O `ConvertFrom-Json` do PowerShell 5.1 tem teto de cerca de 2 milhões de caracteres **[S]**, e um caractere pode virar 6 no JSON (`\u003c`). 100 × 3000 × 6 = 1,8 milhão, abaixo do teto.
6. **Horas são dadas pelo host.** Ordem: última alterada primeiro. A ordem não muda enquanto a pessoa digita; reordena ao sair do campo.
7. **Capacidade `notes`, "só se o host disser":** ausente = não. Host antigo, Linux e celular não mostram ícone, comando nem tela.
8. **Tema:** o notch não tem tema claro próprio (`ui/src/lib/style.ts`: todos os visuais são escuros). "Claro e escuro" aqui é ficar legível sobre área de trabalho clara e escura, inclusive com Vidro. Usar `.card` e `text-white/xx`; nenhuma cor fixa nova.

## 3. Contratos

### 3.1 Mensagens (`ui/src/contracts/messages.ts`, perto das de fila, :96 e :366)

Interface → host:
```ts
| { type: 'notes' }                                          // pede a lista
| { type: 'noteSave'; id: string; text: string; seq: number } // cria ou troca (mesmo id = mesma nota)
| { type: 'noteDelete'; id: string; seq: number }
```
Host → interface:
```ts
| { type: 'notes'; ok: boolean; items: NoteItem[] }           // NoteItem = { id, text, created, updated } (ms)
| { type: 'noteResult'; seq: number; id: string; ok: boolean; reason: '' | 'full' | 'long' | 'empty' | 'invalid' | 'io'; updated: number }
```
- `id`: 16 hexadecimais minúsculos, gerado pela interface (`crypto.getRandomValues`). Repetir o mesmo `noteSave` não duplica.
- `updated`: hora da gravação; `0` quando falha ou quando apagou.
- `noteDelete` de id que não existe responde `ok: true`.
- `noteSave` e `noteDelete` respondem **só** com `noteResult`, nunca com a lista: um eco da lista passaria por cima do que está sendo digitado.
- `notes { ok: false, items: [] }` = arquivo preso. A tela mostra "Não deu para ler as notas" e "Tentar de novo", **não** o vazio, e não deixa criar.
- Quando `notes` chega, a nota com texto ainda não gravado mantém o texto local.

### 3.2 Classificação
- `lib/remote.ts`: `notes` e `noteResult` = `'skip'` (junto de :84); `notes`, `noteSave`, `noteDelete` = `'drop'` (junto de :240); `REMOTE_CAPS.notes = 'off'` (junto de :348).
- **Não** pôr em `host/phone-mirror.ps1:15`, `phone/mirror.js:14` nem `phone/relay.js`: são listas do que passa, e ficar fora já segura as notas no PC.
- `noteResult` entra em `$SLEEP_EVENT_TYPES` (`host/sleep.ps1:39`): com a interface dormindo, só a última mensagem de cada tipo é guardada, e duas respostas virariam uma.

### 3.3 Arquivo `<dados>\notas.json`
`<dados>` = `$DATA` (`NOTCH_DATA_DIR` ou `%LOCALAPPDATA%\gustavo-notch`). UTF-8 sem BOM.
```json
{ "v": 1, "notas": [ { "id": "9f2c41d07be8a635", "texto": "comprar pão\nleite", "criado": 1798387200000, "alterado": 1798387260000 } ] }
```
- Horas em número (ms), para o PowerShell não converter data.
- **Gravação atômica**, no molde de `Write-NoteConfigFile` (`host/config.ps1:56-70`): `notas.json.tmp`, `FileStream` + `Flush($true)`, depois `[IO.File]::Replace(tmp, arquivo, [NullString]::Value)`, ou `Move` se ainda não existe, com 5 tentativas de 30 ms. **Sem** a gravação direta do fim daquela função (:69): se a troca falhar, apaga o `.tmp`, mantém o arquivo antigo e responde `io`.
- **Não copiar `host/queue.ps1`** nestes dois pontos: ele grava direto (:19) e descarta os itens antigos.
- Não existe = lista vazia. Preso = não lê nem grava, responde `io`, e **tenta ler de novo no próximo pedido**.
- Ilegível (JSON quebrado, sem `notas`, `v` maior que 1): copiar para `notas.json.ilegivel-<yyyyMMdd-HHmmss>` **antes** de qualquer gravação e seguir vazio. Se a cópia falhar, não grava e responde `io`.
- Item torto dentro de arquivo bom (sem id válido ou sem texto): faz a mesma cópia antes da primeira gravação e segue com os demais.
- A lista em memória só muda **depois** de o disco confirmar.

### 3.4 Privacidade
O texto nunca vai para log, `localStorage`, Avisos, API local, celular nem título de janela. No log do host, só `Notas (<ação>): <nome do tipo da exceção>`: **nunca `$_` nem `$_.Exception.Message`**. Nenhum `console.*` com texto na interface.

## 4. Tela

**Ícone no cartão "Hoje"** (`today-card.tsx`, primeira linha do cartão, antes da hora): `StickyNote` de 12 px, com o número de notas se houver. Área de clique de 20 px **sem aumentar a altura da linha** (margem negativa). `title` "Notas", `data-part="today-notes"`, `stopPropagation` como `UsageLine` faz.

**Tela Notas** (`data-notes-view`), altura `TALL` (350), largura útil dos 760 px do painel:
- Topo: `‹ Notas`, a contagem e "Nova nota". Esc volta com `useEscBack`.
- Esquerda (cerca de 38%): lista com `notch-scroll`. Cada linha é um botão inteiro clicável: primeira linha com texto como título (`truncate`) e a hora (`14:32`, `ontem`, `12/12`).
- Direita: `textarea` que ocupa a altura toda, rolagem por dentro, `resize-none`, `maxLength` 3000. Rodapé de uma linha: estado à esquerda; copiar e lixeira (dois cliques, `useConfirm`) à direita.
- Estado: nada em repouso; "Salvando…" só se passar de 400 ms; "Salvo" por 1,5 s; "Não salvou. Tentando de novo…"; "Não deu para salvar. Copie o texto para não perder." O contador aparece a partir de 2700 caracteres.
- Ao abrir: a mais recente selecionada, **sem focar** o campo. "Nova nota" foca.
- Vazio: "Nenhuma nota. Escreva aqui, ou digite > nota na busca." com "Nova nota".
- Com 100 notas, "Nova nota" fica desligado, com a dica "Já são 100: apague alguma".

**Teclado e foco:** `useTypingField(setTyping)` no `textarea`, igual ao `chat-composer.tsx`. Ele já trata o NOACTIVATE, os 200 ms e a janela do dock. Não criar outro caminho.
- Enter = linha nova.
- Esc no campo: grava, `blur()` e `stopPropagation()`; o painel continua aberto. Outro Esc volta à Agora, e outro fecha.
- Depois do primeiro Esc o host devolve o foco ao app anterior. Se o painel foi aberto pelo mouse, o segundo Esc vai para esse app. É assim em todo campo do notch; não mudar.

**Linha na busca** (`NoteRow`, `data-note-row`, molde `ReminderRow`):
- `>nota` sem texto: dica "Ex.: > nota comprar pão".
- Com texto: "Anotar: comprar pão", com "Enter guarda".
- Enter: a linha trava em "Guardando…"; com `ok`, limpa a busca e fecha (`setQuery('')` + `onDone()`).
- Falha ou 2 s sem resposta: o texto **fica no campo** e a linha mostra o motivo. Enter de novo usa o **mesmo id**, para não duplicar se a primeira gravação tiver dado certo. O id só muda após sucesso ou com o campo vazio.
- Textos: `full` "Já são 100 notas: apague alguma em Notas"; `long` "Passou de 3000 caracteres"; demais "Não deu para guardar. Tente de novo".

## 5. Arquivos

**Novos, exclusivos desta fase**

| Arquivo | Conteúdo |
| :--- | :--- |
| `notch2/host/notes.ps1` | Leitura, gravação e as três respostas. Cabeçalho "Usa / Expõe / Mensagens / Na carga", BOM |
| `notch2/host/testes/notas.test.ps1` | Testes do host, BOM |
| `notch2/ui/src/lib/notes.ts` | Puro: limites, `noteArgs`, título, hora, ordem, validação da lista, textos dos motivos |
| `notch2/ui/src/lib/notes-store.ts` | Store (memória, ouvintes, espera, confirmação), com `send` e relógio injetáveis |
| `notch2/ui/src/hooks/use-notes.ts` | `useSyncExternalStore`, pedido inicial, gravação ao ocultar |
| `notch2/ui/src/components/notes-view.tsx` | A tela |
| `notch2/ui/tools/testes/notas.test.mjs`, `notch2/ui/tools/scenes/notas.mjs` | Testes e cenas |

**Compartilhados.** As outras duas fases em paralelo podem tocar nos marcados com `*`. Acrescentar linhas; não reordenar nem reformatar.

| Arquivo | Mudança |
| :--- | :--- |
| `host/notch2.ps1` * | Carga depois de :206; comentário das mensagens (:256); três casos depois de :386 |
| `host/sleep.ps1:39` * | `'noteResult'` |
| `host/capabilities.ps1:110` * | `notes = { [bool]$NOTES_READY }` |
| `host/testes/capacidades-modulos.test.ps1:55` * | Contagem 48 → 49, **mais as chaves das outras fases já juntadas** |
| `linux/capabilities.js:73` * | `notes: false` |
| `linux/testes/config-rapidas.test.js` * | Teste no molde do de perfis (:29) |
| `ui/src/contracts/messages.ts` *, `ui/src/lib/remote.ts` * | §3.1 e §3.2 |
| `ui/src/contracts/files.ts:195` | `RawNote`, `RawNotesFile` |
| `ui/src/lib/capabilities.ts:52,67` * | `'notes'` em `Capability` e em `ONLY_IF_SAID` |
| `ui/src/lib/launcher.ts:47-50,140-143` * | Os dois ids e comandos, `needs: 'notes'`; **antes** dos `system.*`, que um teste exige no fim |
| `ui/src/components/launcher-results.tsx:20-23` * | Ícones (tabela exaustiva) e `NoteRow` |
| `ui/src/components/apps-tab.tsx` * | :70 `Row`; :118-130 `noteText` e `typedRow`; :142 linhas; :277 `'note.new': '>nota '`; :295 `createNote`; :319 `run`; :397 desenho |
| `ui/src/hooks/use-launcher-commands.ts:52` * | `case 'notes.open'` → `openPart('notes')` |
| `ui/src/lib/shell.ts:12,15,32,43,61` * | `'notes'` em `PanelTarget`; `notes: boolean` em `PanelView` e `NOTHING`; caso `{ tab: 'now', notes: true }` |
| `ui/src/lib/panel-size.ts:4,53-61` | `'notes'` em `PanelPane`, em `wanted` (TALL) e em `currentPane`, depois de `media` |
| `ui/src/lib/last-pane.ts:10,28,36` | `'notes'` em `LastSheet`, `PaneView` e `snapshotPane` |
| `ui/src/components/notch.tsx` * | §6, passo 5 |
| `ui/src/components/panel-view.tsx:69,189,207` * | Props, `case 'notes'`, limpar no `onPick` das abas, ícone no `TodayCard` |
| `ui/src/components/today-card.tsx` | Ícone, com props opcionais |
| `ui/tools/testes/shell.test.mjs`, `last-pane.test.mjs`, `painel-altura.test.mjs` | Campo `notes: false` nas bases; casos novos; `PANES` e a lista dos 350 |
| `ui/tools/preview.mjs` * | Só se o host falso não deixar a cena responder a `noteSave` |
| `notch2/CONTRATOS.md` * | Mensagens após a fila (:96); arquivo após `fila.json` (:411); capacidade em §6; Linux em §8.7 |

**Não tocar:** `dock-peek.tsx`, `dock.ps1`, `windows-view.ps1`, `modules.ps1`, `settings-transfer.ps1`, `reminders*.ts`, `novidades.json` (a 0.10.2 já saiu; o item entra na próxima versão, pela orquestradora). `LOG.md`, `NOTCH2.md`, `quadro.md` e `feito.md` também são da orquestradora.

**Junção:** os conflitos esperados são a contagem de capacidades, `notch.tsx`, `messages.ts` e `remote.ts`. Manter os dois lados. Na contagem, usar o número que o teste mostrar com todas as fases dentro, depois de conferir que cada chave nova é esperada.

## 6. Passos

1. **Host, `notes.ps1`.** Constantes `$NOTES_FILE`, `$NOTES_MAX = 100`, `$NOTE_TEXT_MAX = 3000`, `$NOTES_READY = $true`; estado só em `$script:`. Funções: `Read-NotesFile` (`ok | missing | broken | locked`), `Write-NotesFile`, `Get-NotesList`, `Send-Notes`, `Save-Note $id $text $seq`, `Remove-Note $id $seq`.
   - Id com `-cmatch '^[0-9a-f]{16}\z'` (`$` aceitaria uma quebra no fim).
   - Ordem das recusas: `invalid`, `empty` (só espaços), `long` (`$text.Length`), `full` (só id novo), `io`. O texto é gravado como veio, sem aparar.
   - `items = @(...)` sempre, para uma nota só não sair como objeto. Calcular `reason` e `updated` antes da tabela: nada de `if` dentro de `@{}`.
   - Montar o JSON com `ConvertTo-NoteJson` (`config.ps1:31`) ou `ConvertTo-Json -Depth 5`; o que valer é a ida e volta do teste.
   - Conferir que nenhuma variável de topo repete nome de outro arquivo (o lint barra; maiúsculas não contam).
2. **Ligações do host:** carga, casos, sono, capacidade, contagem, Linux.
3. **Contrato e listas da interface:** mensagens, arquivos, `remote.ts`, `capabilities.ts`. O `tsc` acusa o que faltar.
4. **`notes.ts` e `notes-store.ts`.**
   - `noteArgs`: `nota` ou `anotar` seguido de espaço ou fim; "notas" **não** casa. `argsAfter` (`reminders.ts:138`) é privada: passar a exportá-la, sem mudar mais nada ali.
   - Uma gravação em voo por nota. Se o texto mudou enquanto isso, grava de novo após a resposta. Resposta com `seq` antigo é ignorada.
   - 2 s sem resposta = falha. Em `io` ou sem resposta: repete em 5 s, até 3 vezes; tecla nova recomeça a conta. O texto fica na memória o tempo todo.
   - Apagar cancela a espera e as repetições daquela nota (senão ela voltaria). Só sai da lista com `ok`.
   - Pedir a lista só com a capacidade ligada e fora do celular.
5. **`notch.tsx`, sempre ao lado do equivalente da Música:**
   - Estado `notesOpen` (:193); `notesShown = notesOpen && can(capabilities, 'notes')`, com o mesmo ajuste de :613.
   - `setNotesOpen(false)` em `openSettings` (:291), `closePanel` (:309) e `closeSide` (:327).
   - Campo `notes` em `rememberPane`, no ref `shown` (declaração e efeito) e em `currentPane` (:645).
   - `openLast` (:857): volta se `want.sheet === 'notes'` e a capacidade existe; incluir nas dependências. `openPart` (:898): `setNotesOpen(view.notes)`.
   - Props no `<PanelView>` (:1304).
   - `last-pane.test.mjs` lê este arquivo por regex: `rememberPane()` aparece exatamente 3 vezes, seguido direto de `setOpen(false)`; `openPanel(` aparece 3 vezes. Não mexer nisso.
6. **Tela, ícone e linha da busca** (§4).
7. **`CONTRATOS.md`, testes e cenas.**

## 7. Testes

### 7.1 A executora roda
Em `notch2/ui`: `npx tsc -b --noEmit`, `npm run lint` e
`node --test tools/testes/notas.test.mjs tools/testes/shell.test.mjs tools/testes/last-pane.test.mjs tools/testes/painel-altura.test.mjs tools/testes/abas.test.mjs tools/testes/launcher.test.mjs tools/testes/lembretes.test.mjs tools/testes/perfis.test.mjs tools/testes/notch-remoto.test.mjs`.
No host: parser dos `.ps1` tocados, `notas.test.ps1`, `capacidades-modulos.test.ps1`, `sono.test.ps1`, `host-lint.ps1`, `cs-bundle.test.ps1`. No Linux: `config-rapidas.test.js` e `misc.test.js`.

**`notas.test.ps1`** (pasta temporária em `NOTCH_DATA_DIR`, `Send-ToUi` e `Write-NotchLog` falsos, no molde de `prints.test.ps1`; nunca o `LOCALAPPDATA` de verdade):
- sem arquivo: lista vazia, e **ler não cria o arquivo**;
- criar, editar (`criado` não muda, `alterado` muda), apagar, apagar inexistente;
- uma nota só sai como lista; `noteResult` tem todos os campos e nenhum vira `{}`;
- ida e volta com acento, emoji, aspas, `<>&'`, tabulação e quebra de linha, recarregando do disco;
- 3000 passa e 3001 recusa; a 101ª recusa, mas editar uma das 100 passa; vazio e só espaços; id curto, maiúsculo e com `\n` no fim;
- pior caso: 100 notas de 3000 `<`, gravar e reler (confere o **[S]** do §2.5);
- arquivo quebrado: cópia `.ilegivel-*` idêntica byte a byte antes da primeira gravação; um segundo estrago não apaga a primeira cópia;
- arquivo preso (`FileShare.None`): `io`, disco intacto; depois de solto, grava e as notas antigas continuam lá;
- `.tmp` abandonado não atrapalha;
- sentinela `SEGREDO` em nota, erro e arquivo quebrado: nunca no log.

**`notas.test.mjs`:** `noteArgs` (`nota`, `Nota x`, `anotar x`, `notas`, `notavel`); título e hora; espera de 500 ms com relógio falso; gravação imediata; uma em voo por vez; `seq` antigo ignorado; repetição com o mesmo id; apagar com gravação pendente não ressuscita; `notes` não passa por cima de texto pendente; `ok: false` não vira lista vazia; esvaziar não manda `noteSave`; capacidade ausente = sem comando e sem pedido; `skip`, `drop` e `off`; os tipos fora de `phone-mirror.ps1`, `mirror.js` e `relay.js`; nenhum `localStorage` ou `console.` nos arquivos novos.

### 7.2 Cenas (a executora escreve, a orquestradora roda)
`notas.mjs`, no molde de `agora-hoje.mjs` (M 900×420 e G 782×365, com `setView`) e `lembretes.mjs` (digitação). Usar um `PREVIEW_SLOT` livre, por exemplo 280. O texto de exemplo existe só na cena.
- `notas-vazia`: sem exemplo; clicar em "Nova nota" foca o campo e manda `keyboard { on: true }`.
- `notas-lista`: lista e editor; editar manda **um** `noteSave`; copiar; lixeira em dois cliques.
- `notas-cheia`: 100 notas e texto de 3000, com rolagem por dentro.
- `notas-busca`: dica, Enter com sucesso (fecha) e com falha (texto fica, segundo Enter com o mesmo id).
- `notas-hoje`: ícone com 0, 3 e 100; o cartão tem a **mesma altura** de antes; clicar no ícone não abre a Agenda.
- `notas-esc`: campo → tela → Agora → fechado, um passo por Esc.
- `notas-dois` ("Os dois"): painel no dock, com `surface: 'dock'` no `keyboard`.
- Em todas: `clipCheck` em M e G, e uma foto sobre fundo claro e outra sobre fundo escuro.
- Rodar também `agora-hoje`, `lembretes-*` e `abas-*`, que não podem mudar.

### 7.3 Notch real (orquestradora)
Antes de cada `SendKeys`, conferir que a janela da frente é a `Notch 2.0`; o título do VS Code também contém esse texto. Usar texto inventado e apagar as notas de teste no fim.
1. Abrir pela primeira vez: vazio, e `notas.json` não existe.
2. `> nota` + texto + Enter: fecha, e a nota está na tela Notas e no arquivo.
3. Escrever na tela, esperar 1 s e encerrar **o processo do notch de teste** à força, pelo id; reabrir: o texto está lá.
4. Digitar com o mouse fora do painel: não fecha. Esc: grava, sai do campo e o foco volta ao app anterior.
5. Fechar com a tela Notas aberta e reabrir em até 5 min: volta nela.
6. "Os dois", com o painel no dock: digitar e gravar.
7. Tamanhos M e G; papel de parede claro e escuro, com Vidro.
8. Fechar o notch, esperar a interface dormir, abrir: a lista está certa.
9. Procurar um trecho do texto em `notch2.log`: nenhuma ocorrência. Com o celular ligado, nenhuma nota nem ícone lá.

**Para o Gustavo:** anotar uma coisa pela busca, achar na tela Notas, editar, apagar.

## 8. Linux
De graça, só a interface pronta e escondida. Falta o lado do host (`linux/notes.js`, com o mesmo arquivo e mensagens; `linux/queue.js` já tem um gravador atômico para servir de base). Nesta fase: `notes: false`, explícito.

## 9. Riscos

| Risco | Tratamento |
| :--- | :--- |
| Queda de energia ou encerramento à força no meio da digitação | Perde no máximo cerca de meio segundo de texto; o arquivo nunca fica pela metade |
| Conflito com as fases em paralelo | §5: só acrescentar linhas; juntar uma por vez |
| Ícone aumentar o cartão "Hoje" e cortar a Agora no G | Altura fixa da linha; a cena compara a altura |
| Resposta perdida duplicar a nota | Id gerado na interface e reaproveitado |
| Texto legível no disco | Igual à `fila.json`. Vale dizer ao Gustavo: não é lugar para senha |
| Celular com "ver a tela" ligado | Mostra o que estiver aberto no PC, inclusive as notas. Já é assim com tudo |
| Desinstalar respondendo "sim" a apagar os dados | Leva as notas junto; a pergunta já existe, com padrão "não" |

## 10. Desfazer
Reverter o commit. `notas.json` fica na pasta de dados sem ninguém ler, e volta a valer se a função voltar.

## 11. Perguntas para o Gustavo
Nenhuma que trave. Padrões adotados: as notas ficam só neste PC e não entram em "Levar ajustes"; o limite é de 100 notas de 3000 caracteres.
