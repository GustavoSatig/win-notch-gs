# Plano: Claude › Cartão que resolve mais

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 22/12/2026, base `main` em `5db720c`. Só leitura: nada foi alterado, buildado nem sondado.
> **[V]** = conferido no código, no log ou na documentação oficial. **[S]** = suposição, conferir antes de depender.
> Âncoras: **CC1 a CC4**. Slots de prévia: **191 a 194** (o maior reservado hoje é o 188).
> Caminhos sem prefixo são de `notch2/ui/src`; `host/` é `notch2/host`; `hook.js` é `notch/claude/hook.js`.
> Lidos: `CLAUDE.md`, `.claude/agents/executor.md`, `docs/quadro.md`, `docs/retomada.md`, `docs/pesquisa-ferramentas-22-12.md`, os planos `notch-mais-vivo` e `notch-e-dock-juntos`. `CONTRATOS.md` e `NOTCH2.md` só por trechos. Do Claude Code: hooks, permissions, permission-modes e user-input do Agent SDK.

## 0. O que já existe

| Assunto | Hoje | Onde |
|---|---|---|
| Pedido | o hook grava `pedidos\<id>.json`, espera até 5 min e lê `respostas\<id>.json` a cada 250 ms | `hook.js:267-325` |
| Plano (`ExitPlanMode`) | sem tratamento: vira permissão comum, com JSON cortado em 200 caracteres | `hook.js:212-218` |
| Permitir | manda só `{ behavior: 'allow' }`. **Para plano isso é ignorado** desde a 2.1.199 | `hook.js:317-323` |
| Negar | mensagem fixa: "O Gustavo negou pelo notch." | `hook.js:321` |
| Pergunta | só aceita rótulos existentes | `hook.js:234-242` |
| Comando no cartão | cortado em 220 caracteres, sem avisar | `hook.js:188` |
| Resposta do host | 4 decisões; o resto é ignorado | `host/claude.ps1:57-70`, `host/notch2.ps1:273`, `linux/claude.js:146` |
| Cartões | permissão 660×62; pergunta com altura medida, teto 360 (320 no dock) | `components/peeks.tsx`, `lib/notch-modes.ts:6-12`, `lib/dock.ts:71` |
| Painel | corpo do pedido dentro do cartão do Claude | `components/claude-card.tsx` (`Body`) |
| Vários pedidos | só `requests[0]` | `components/notch.tsx:312,332,466,768-776` |
| Trava de clique | 350 ms, rearma quando o id muda | `components/notch.tsx:113,508-515` |
| Campo de texto | molde pronto, com foco e devolução do foco | `hooks/use-typing-field.ts`, `host/window.ps1:168-184` |
| Texto formatado | `ChatAnswerText`: markdown simples, sem HTML nem link | `components/chat-message.tsx` |
| Limite acabou | o hook grava `claude-limite.json`; nada avisa a volta | `hook.js:832-847`, `lib/claude.ts` (`parseLimit`) |
| Celular | permitir, negar, terminal e opção por índice; nunca texto | `phone/claude.js:138-181`, `phone/requests.tsx`, `phone-public/sw.js` |
| Espelho no celular | corta textos em 400 e não filtra campos novos do pedido | `phone/mirror.js:74-80` |
| Atalho global | `mic-key.cs`, uma classe por atalho; **fora da main**, na sessão #110 | `.claude/worktrees/zen-mclaren-31e0e8/notch2/host/` |

**O que a documentação confirma [V]**
- `PermissionRequest` recebe `tool_name`, `tool_input` e, às vezes, `permission_suggestions`.
- A resposta aceita `updatedInput` e `updatedPermissions` (só no permitir), `message` e `interrupt` (só no negar).
- **`ExitPlanMode` e `AskUserQuestion` só aceitam o permitir com `updatedInput`.** É a causa dos relatos de "allow ignorado". No [issue 74256](https://github.com/anthropics/claude-code/issues/74256), devolver o `tool_input` recebido resolveu nas versões 2.1.238 e 2.1.258, e o negar com mensagem sempre funcionou.
- `ExitPlanMode` traz `plan` (markdown) e `planFilePath`. Dois planos reais dele, no VS Code (2.1.309), tinham 7.079 e 9.014 caracteres.
- Texto livre em `answers[pergunta]` está documentado para o Agent SDK, não para o hook. **[S]** no hook.
- `addRules` com destino `session` não grava em arquivo nenhum.
- O Claude Desktop ignora `setMode` vindo de hook.
- Remoção de caminho crítico (ex.: a raiz do projeto): em modo auto o Claude pode ignorar o permitir do hook e perguntar de novo.

**Nesta máquina [V]:** `claude` do terminal 2.1.334, o do Desktop 2.1.354. Os 16 pedidos do `hook.log` atual são todos de ferramentas MCP do Desktop, em modo auto.

## 1. Objetivo e o que fica de fora

O cartão do Claude passa a resolver o pedido inteiro: ler e aprovar plano, explicar o que mudar, parar de repetir pergunta, avisar perigo e responder pelo teclado.

**Fica de fora**
- Aprovar plano, "sempre permitir", permitir comando perigoso ou escrever texto **pelo celular**.
- Editar o plano no notch; escolher o modo depois de aprovar.
- "Sempre permitir" gravado no projeto ou no usuário (continua no Claude).
- Interromper o Claude ao negar (`interrupt`).
- Push de "o limite voltou".
- Texto livre nas perguntas lidas da janela do Desktop (`desk-…`), que não passam pelo hook.

## 2. Decisões

### Plano
1. **Aprovar devolve o `tool_input` recebido, intacto**, em `updatedInput`. Nunca `setMode`: o modo seguinte é o que o Claude escolher (a sonda 1 mostra qual).
2. **Pedir mudança** = negar com o texto. O texto é obrigatório; sem ele, "Responder no app" ou "no terminal".
3. O plano aparece com `ChatAnswerText`, até 20.000 caracteres. **Plano cortado não pode ser aprovado no notch.**
4. O plano espera **9 min** (o limite do hook é 600 s); os outros pedidos continuam em 5.
5. O cartão usa o tipo `question` que já existe. **Nenhum `CardKind` novo**, então `notch-e-dock-juntos` não precisa mudar.

### Escrever
6. O campo nunca pega foco sozinho: ele clica e aí o teclado liga, pelo `useTypingField`. Enter manda, Shift+Enter quebra linha, Esc fecha.
7. Limite de 2.000 caracteres, sem caracteres de controle. O texto nunca vai para log e some com o arquivo de resposta.
8. O hook marca o pedido com `formato: 2`. **Sem essa marca, a interface não oferece texto**: com hook antigo o motivo se perderia calado.

### Sempre permitir
9. O hook guarda a sugestão **na memória dele**. A resposta diz só `sempre: true`; regra escrita no arquivo de resposta é ignorada. Assim ninguém injeta regra por ali.
10. Entra só `addRules` com `behavior: 'allow'`. O destino é sempre trocado por `session`.
11. O botão só aparece se **todas** as regras passarem na §4.3. Uma recusada esconde o botão.
12. São dois cliques: "Sempre" abre a linha "Nesta sessão, não perguntar mais: `Bash(npm test)`", com **Confirmar** e **Voltar**.

### Perigo
13. Quem decide é o hook, no comando **inteiro**, antes do corte.
14. Cartão vermelho, motivo escrito e **segurar 1,2 s** para permitir. Soltar, sair do botão ou trocar de pedido zera.
15. É aviso, não proteção: o texto diz "Parece perigoso".
16. Em chamada o comando fica oculto, então o perigoso mostra só "Ver" e "Negar".

### Atalho
17. **Ctrl+Alt+Enter** permite e **Ctrl+Alt+Backspace** nega. Não usam letra porque Ctrl+Alt é o mesmo que AltGr no Windows.
18. O host só registra a tecla e avisa. **Quem decide é a interface**, que confere de novo o que está na tela.
19. Ligado por padrão, com opção de desligar em Ajustes › Teclado.

### Limite
20. O aviso sai pelo **relógio**, não pelo sumiço do `claude-limite.json`. O hook apaga esse arquivo em qualquer `PostToolUse` (`hook.js:798`), mesmo com o limite ainda valendo.
21. Usa o cartão de uso que já existe.

### Quem pode aprovar o quê

| Pedido | Notch | Atalho | Celular (app) | Notificação do celular |
|---|---|---|---|---|
| Permissão comum, texto inteiro à vista | sim | sim | sim | sim |
| Permissão com comando cortado | sim | só negar | sim, com aviso | não |
| Comando perigoso | segurando | só negar | **só negar** | não |
| Sempre permitir | sim | não | não | não |
| Plano | sim | não | não (só "Responder no terminal") | não |
| Pergunta por opção | sim | não | sim | não |
| Texto livre | sim | não | não | não |

A ponte é quem recusa, porque o app do celular pode estar com cópia antiga.

## 3. Divisão em partes

| Âncora | Nome para o Gustavo | Itens | Tam. | Host? | Depende de | Slot |
|---|---|---|---|---|---|---|
| CC1 | Claude › Ler o plano e escrever ao Claude (parte 1 de 4) | 1 e 5 | **G** | sim, uma função | sondas 1 a 3; #109 e #110 juntadas | 191 |
| CC2 | Claude › O limite voltou (parte 2 de 4) | 2 | P | não | nada | 192 |
| CC3 | Claude › Sempre permitir e comando perigoso (parte 3 de 4) | 3 e 4 | M | sim, a mesma função | CC1; sonda 4 | 193 |
| CC4 | Claude › Atalho para permitir e negar (parte 4 de 4) | 6 | M | **sim** | CC3; #110 juntada | 194 |

### Ordem
1. **CC2** pode abrir já. Muda só três pontos pequenos no `notch.tsx`.
2. **CC1**, depois **CC3**, depois **CC4**: dividem hook, host e cartões.

### Encaixe com o que está planejado

| Outra fase | Regra |
|---|---|
| Notch e Dock parte 1 (#109, rodando) | CC1 só depois: ela mexe em `notch.tsx`, `use-typing-field.ts`, `messages.ts` e `remote.ts` |
| Notch e Dock parte 2 (tira o desenho do `notch.tsx`) | nunca junto com CC1, CC3 ou CC4 |
| Microfone mudo (#110, rodando) | CC4 usa o `mic-key.cs` dela |
| Agentes de relance (visual, parte 3) | nunca junto com CC1 ou CC3: dividem `claude-card.tsx` |
| Avisos empilhados | CC1 cria `currentAsk(requests)`. Aquela fase troca só essa função. Trocar de pedido muda o id e rearma as travas |

### Arquivos

| Parte | Novos | Alterados |
|---|---|---|
| CC1 | `lib/ask.ts`, `components/plan-review.tsx`, `components/ask-text.tsx`, `components/request-body.tsx`, `hooks/use-ask-extra.ts`, `notch/claude/testes/hook-plano.test.js`, `host/testes/resposta-claude.test.ps1`, `tools/testes/claude-cartao.test.mjs`, `tools/scenes/claude-plano.mjs` | `hook.js`, `host/claude.ps1`, `host/notch2.ps1` (1 linha), `linux/claude.js`, `linux/main.js` (1 linha), `phone/claude.js`, `phone/mirror.js`, `contracts/files.ts`, `contracts/messages.ts`, `lib/claude.ts`, `hooks/use-answers.ts`, `peeks.tsx`, `question-form.tsx`, `permission-actions.tsx`, `claude-card.tsx`, `notch.tsx`, `panel-view.tsx`, `phone/requests.tsx`, `phone/phone-logic.ts`, `phone/notch-remote.tsx`, `CONTRATOS.md` §2.3, §3 e §9 |
| CC2 | `lib/limit-back.ts`, `hooks/use-limit-back.ts`, `tools/testes/limite-voltou.test.mjs`, `tools/scenes/limite-voltou.mjs` | `lib/usage.ts`, `lib/claude.ts`, `usage-peek.tsx`, `dock-notice.tsx`, `notch.tsx` |
| CC3 | `notch/claude/pedidos.js`, `components/hold-button.tsx`, `notch/claude/testes/pedidos.test.js`, `notch/claude/testes/hook-sempre.test.js`, `tools/scenes/claude-perigo.mjs` | `hook.js`, `jsconfig.json`, os hosts, a ponte e os cartões da CC1 |
| CC4 | `host/ask-keys.ps1`, `host/testes/atalho-pedido.test.ps1`, `hooks/use-ask-keys.ts`, `tools/testes/atalho-pedido.test.mjs`, `tools/scenes/claude-atalho.mjs` | `host/mic-key.cs`, `host/notch2.ps1`, `host/claude.ps1`, `host/settings*.ps1`, `host/capabilities.ps1`, `linux/capabilities.js`, `lib/settings.ts`, `lib/capabilities.ts`, `lib/settings-index.ts`, `lib/remote.ts`, `messages.ts`, `settings-keys.tsx`, `notch.tsx`, `CONTRATOS.md` §2.3, §5 e §6 |

O pacote da release leva a pasta `notch/claude` inteira [V], então `pedidos.js` vai junto.

## 4. Contratos

### 4.1 Arquivos (`contracts/files.ts`)

```ts
// RawRequest ganha (tudo opcional: hook antigo não manda)
formato?: 2                                    // aceita mensagem e texto livre na resposta (CC1)
plano?: { texto: string; cortado: boolean; aprovar: boolean }   // com tipo 'plano' (CC1)
alvoCortado?: boolean                          // `alvo` não mostra tudo (CC3)
alvoInteiro?: string                           // até 4000 caracteres, só quando cortado (CC3)
perigo?: { motivo: string } | null             // null = conferido e normal; ausente = não conferido (CC3)
sempre?: string[]                              // regras em texto, ex.: ['Bash(npm test)'] (CC3)

// RawAnswer ganha
mensagem?: string    // só com 'negar'
livres?: string[]    // só com 'responder': perguntas cuja resposta é texto livre
sempre?: true        // só com 'permitir'
```

### 4.2 Mensagens

| Mensagem | Sentido | Forma | Parte |
|---|---|---|---|
| `permission` negar | U→H | ganha `message?: string` | CC1 |
| `permission` responder | U→H | ganha `free?: string[]` | CC1 |
| `permission` permitir | U→H | ganha `always?: true` | CC3 |
| `askKeys` | U→H | `{ id: string \| null, allow: boolean }`; `null` solta tudo; `allow: false` registra só o negar | CC4 |
| `askKey` | H→U | `{ id, action: 'allow' \| 'deny' }` | CC4 |
| `askKeysState` | H→U | `{ state: 'off' \| 'idle' \| 'on' \| 'paused' \| 'conflict', reason: string \| null }` | CC4 |

- Em `lib/remote.ts`: `askKeys` = `drop`; `askKey` e `askKeysState` = `skip`. `permission` já é `drop`.
- Config da CC4: `notch › atalhoPedido` (booleano, padrão `true`) ↔ `askKeys`. Mensagem sem o campo mantém o salvo. Não vai para o celular.
- Capacidade nova `askKeys`; no Linux, `false`. Ausência também conta como `false`.

### 4.3 Saída do hook

| Resposta | `decision` |
|---|---|
| Aprovar plano | `{ behavior: 'allow', updatedInput: <tool_input recebido> }` |
| Pedir mudança | `{ behavior: 'deny', message: 'O Gustavo pediu mudanças no plano: <texto>' }` |
| Negar com motivo | `{ behavior: 'deny', message: 'O Gustavo negou pelo notch e disse: <texto>' }` |
| Negar sem motivo | como hoje |
| Texto livre | `updatedInput.answers[pergunta] = <texto>` |
| Sempre | `{ behavior: 'allow', updatedPermissions: [{ type: 'addRules', rules, behavior: 'allow', destination: 'session' }] }` |

**Regra aceita no "sempre"** (senão, sem botão):
- `toolName` igual ao da ferramenta pedida e no formato `^[\w-]{1,128}$`; `ruleContent` ausente ou texto de até 300 caracteres sem controle; no máximo 4 regras.
- Regra **sem conteúdo** só para `mcp__…` e `WebSearch`. Nunca para Bash, PowerShell, Edit, Write, NotebookEdit, Read, WebFetch ou Agent.
- Regra **com `*`** em Bash ou PowerShell: pelo menos duas palavras antes do `*`. Recusar interpretadores (`node`, `python`, `npx`, `bash`, `sh`, `cmd`, `pwsh`, `powershell`), `rm`, `del`, `Remove-Item`, `curl`, `ssh`, `docker`, `kubectl`, `terraform`, `gh` e `git` com `push`, `reset`, `clean`, `checkout`, `restore`, `branch`, `stash`, `worktree` ou `rebase`.
- Nunca com `perigo`, em plano, em pergunta, em arquivo sensível, nem em MCP cujo nome tenha `delete`, `remove`, `discard`, `destroy` ou `send`.
- O hook monta objetos novos com `toolName` e `ruleContent`; nunca repassa a sugestão crua.

### 4.4 Compatibilidade

| Combinação | O que acontece |
|---|---|
| Hook antigo, notch novo | sem `formato`: cartão igual ao de hoje, sem texto, sem "sempre", sem atalho |
| Hook novo, notch antigo | plano vira cartão simples com o título; Permitir aprova; o resto como hoje |
| Host antigo descarta `livres` | o hook não reconhece o rótulo e a pergunta volta ao Claude |
| App do celular antigo, ponte nova | não mostra o plano; Permitir em perigoso é recusado com 400 |
| `pedidos.js` ausente ou com erro | o hook segue sem `perigo` nem `sempre` |

## 5. Sondas (orquestradora, antes da CC1)

**Custo:** Haiku, sessões curtas. Estimo menos de 1 % da janela de 5 h no total [S]; ler `/usage` antes e depois. Nada muda no `~/.claude`.

**Montagem**, numa pasta temporária vazia fora do repo:
- `hook.js` da sonda: grava cada evento num log (nome, ferramenta, modo, `permission_suggestions` e, no `PostToolUse`, a `tool_response`). No `PermissionRequest`, responde conforme a tabela.
- `sonda.json`: `PermissionRequest` e `PostToolUse` com matcher `*` apontando para ele.
- Um script Node que abre o Claude, manda uma mensagem de usuário em stream-json, deixa a entrada aberta, registra os `control_request` e **nunca responde**. Assim só o hook pode aprovar.

```
claude -p --input-format stream-json --output-format stream-json --verbose
  --permission-prompt-tool stdio --permission-mode plan --model haiku
  --setting-sources project --settings sonda.json --strict-mcp-config --no-session-persistence
```

- `--setting-sources project` deixa o hook instalado de fora. Tirar do ambiente `CLAUDECODE` e `CLAUDE_CODE_*`, como o chat faz.
- `stdio` é o que o Agent SDK usa por dentro [S]. Se o comando recusar, fazer as sondas 1 a 4 direto no Desktop, como na 5.
- Sem resposta em 60 s, encerrar: falhou.

| # | O que testa | Passa se | Se falhar |
|---|---|---|---|
| 1 | Aprovar plano: pedir um plano para criar `ola.txt` e devolver `allow` + `updatedInput` | chega `PostToolUse` de `ExitPlanMode` em até 10 s. Anotar o `permission_mode` seguinte | `aprovar: false`: o cartão mostra o plano e o botão vira **"Abrir para aprovar"** (solta o pedido e foca a janela). Pedir mudança continua |
| 2 | Pedir mudança: no primeiro plano, `deny` com "acrescente ABACAXI no título" | vem um segundo `ExitPlanMode` com a palavra | tirar o botão e deixar só "Abrir para responder" |
| 3 | Texto livre: `AskUserQuestion` respondida com "nenhuma das duas, use ROXO" | a `tool_response` e a resposta do Claude trazem ROXO | plano B: `deny` com "O Gustavo respondeu: …". Testar na mesma rodada |
| 4 | Sempre: pedir duas vezes o mesmo comando que exige permissão, com `--permission-mode manual`, e devolver a sugestão com destino `session` | o segundo não gera `PermissionRequest` e `.claude/settings.local.json` não existe. Guardar o JSON real das sugestões como fixture | CC3 sai sem o "sempre" |
| 5 | Sondas 1, 3 e 4 no **Claude Desktop** | igual às anteriores | `aprovar: false` só para `origem: desktop`; "sempre" escondido nessa origem |

**Sonda 5:** sessão do Desktop aberta na pasta temporária, com os mesmos hooks no `.claude/settings.json` dela e `"env": { "NOTCH_CHAT": "1" }`, que deve calar o hook instalado só naquela sessão [S: conferir que o `hook.log` não cresce]. Pedir também uma ação MCP e anotar se vem sugestão: é o caso mais comum dele.

A sonda 4 pode esperar a CC3. As 1, 2, 3 e 5 travam a CC1.

### Resultado (22/12/2026, orquestradora)

Rodadas com o `claude` do terminal (2.1.334) e com o executável do Desktop (2.1.354), os dois pela linha de comando, Haiku. **As quatro passaram nos dois.**

| # | Resultado |
|---|---|
| 1 | `allow` + `updatedInput` aprova o plano em menos de 1 s, mesmo com o pedido também aberto no terminal. O modo seguinte foi `default`: o Claude pede permissão de novo para gravar |
| 2 | `deny` com texto: o Claude refez o plano com a palavra pedida e apresentou outra vez |
| 3 | Texto livre em `answers` chega inteiro ao Claude. O plano B não é necessário |
| 4 | Com a regra em `session`, o segundo comando igual não pediu nada e nenhum `settings.local.json` foi criado |

- **`aprovar: true` nas duas origens.** Falta confirmar na janela do Desktop (sonda 5) e com ferramenta MCP: entra no roteiro da CC1 no notch real, e não trava a fase.
- Sugestão real do Bash (fixture): `[{"type":"addRules","rules":[{"toolName":"Bash","ruleContent":"node -e \"console.log(1)\""}],"behavior":"allow","destination":"localSettings"}]`. O destino vem `localSettings`: trocar por `session` é obrigatório.
- Para Write, a única sugestão foi `[{"type":"setMode","mode":"acceptEdits","destination":"session"}]`: nesses pedidos o "Sempre" não aparece.

## 6. CC1: Ler o plano e escrever ao Claude (parte 1 de 4)

**Ele vê:** o plano formatado, com **Aprovar** e **Pedir mudança**. No Negar, um lápis abre "Diga o motivo". Nas perguntas, "Outra resposta" abre um campo.

**Hook**
1. `atividade`: caso `ExitPlanMode` = `{ tipo: 'planejar', texto: 'Plano pronto para revisar' }`.
2. `pedirPermissao`: com `ExitPlanMode`, gravar `tipo: 'plano'`, `titulo`, `alvo` (primeira linha com texto, até 200) e `plano`. Sem `plan` na entrada: texto vazio e `aprovar: false`. **Não ler o arquivo do plano.**
3. `aprovar` sai de uma constante por origem, preenchida com o resultado das sondas.
4. Todo pedido ganha `formato: 2`, menos o da fila.
5. Espera de 9 min só para plano.
6. `respostasValidas` ganha `livres`: nessas perguntas aceita texto de 1 a 2.000 caracteres; nas outras, só rótulo.
7. Função única `textoLimpo(valor, max)`: tira controles, menos quebra de linha e tab.
8. **Conserto junto:** hoje qualquer `PostToolUse` da sessão derruba o pedido aberto, inclusive o de um subagente em segundo plano (`hook.js:756` e `:300`, por leitura). Com 9 min de espera isso pesa. O evento com `agent_id` passa a marcar `agentes\<sessao>\<agente>.passo`, e o pedido olha só o marcador de quem pediu.
9. Falha em qualquer passo: sem saída, e o Claude pergunta normalmente.

**Host, Linux e ponte**
10. `Send-PermissionAnswer $id $decision $choices $msg`: aceitar `message` só com `negar` e `free` só com `responder`. Validar tipo e tamanho. `livres` como `[string[]]`, com teste de um item só (o PowerShell 5.1 estraga listas de 1). Nada do texto no log.
11. `linux/claude.js` › `answer`: igual.
12. `phone/claude.js`: `kind: 'plan'`; `ALLOWED.plan = ['terminal']`. **Tem de entrar nesta parte:** hoje a ponte trata plano como permissão e deixaria aprovar sem ler [V].
13. `phone/mirror.js`: tirar `plano` do pedido espelhado.
14. App do celular: cartão "Plano pronto. Leia e responda no PC", com "Responder no terminal". No espelho, sem campos de texto.

**Interface**
15. `lib/ask.ts`: `currentAsk(requests)`, `askKind(request)` (`permission`, `question`, `plan`, `queue`) e `permissionHeight(...)`. Trocar os `requests[0]` do `notch.tsx` por uma constante `ask`.
16. `request` da superfície: plano conta como `'question'`.
17. `plan-review.tsx`: cabeçalho com projeto e conversa, texto rolando, botões fixos embaixo. Altura medida como em `QuestionPeek`. Com o campo aberto, o texto encolhe e os botões não saem do lugar.
18. `use-ask-extra.ts`: guarda `{ id, kind: 'reason' }`. Só vale para o id da tela; pedido que some fecha o campo e desliga o teclado.
19. Cartão de permissão com campo aberto: 62 → 112 px.
20. `question-form.tsx`: "Outra resposta" depois das opções. Em pergunta múltipla, o texto entra no fim, depois das marcadas.
21. `request-body.tsx`: tira de `claude-card.tsx` o corpo do pedido, sem mudar o desenho, e acrescenta o plano.
22. Em chamada: "projeto · plano pronto" com **Ver**. Texto e campos só no painel.
23. Aprovar respeita a trava de 350 ms. Plano cortado: só "Abrir para aprovar", com a explicação.

**Testes da executora**
- `hook-plano.test.js`, em pasta temporária: aprovar devolve o `tool_input` idêntico, inclusive chave desconhecida; pedir mudança com acento e quebra de linha; sem texto; plano de 30.000 caracteres; sem `plan`; `aprovar: false`; `NOTCH_CHAT=1`; notch fechado.
- `hook-perguntas.test.js`: texto livre com e sem `livres`, múltipla, acima do limite.
- `PostToolUse` de outro subagente não derruba o pedido; o do próprio derruba.
- `resposta-claude.test.ps1`: as quatro decisões, tipos errados, um item em `livres`, texto fora do log.
- `claude.test.js` da ponte e do Linux, `espelho.test.js`, `claude-cartao.test.mjs`, `surface`, `chamada`, `phone`, `notch-remoto`.
- `npm run check:hooks`, `test:hooks` (com o limite de 150 ms), `tsc`, lint, parser, `host-lint.ps1`.

**Cenas (slot 191), `claude-plano.mjs`:** plano curto, de 9.000 caracteres e cortado, em M e G, no notch e no dock; pedir mudança; motivo ao negar; outra resposta simples e múltipla; em chamada; pedido sem `formato`; painel; celular em 360 px. Rodar também `chamada-discreta`, `base` e `superficie`.

## 7. CC2: O limite voltou (parte 2 de 4)

**Ele vê:** "O limite do Claude voltou", com som, por 60 s. Também entra no sino.

```ts
// lib/limit-back.ts, puro
export interface PendingLimit { since: number; until: number }
export function limitUntil(limit: ClaudeLimit, windows: { percent: number; resetsAt: number | null }[], now: number): number | null
export function stepLimitBack(p: PendingLimit | null, i: { limit: ClaudeLimit | null; until: number | null; workedAt: number | null; stillFull: boolean; now: number }): { pending: PendingLimit | null; fire: boolean }
```

1. Ao ver um limite, guardar em `localStorage` (`notch.limitBack.v1`). Sobrevive ao reinício do notch.
2. Horário da volta: `limit.until`; senão o texto semanal ("Mon 12:00am"), que o hook hoje não converte; senão a janela de uso em 99 % ou mais. Se outra janela também acabou e volta depois, vale a mais tarde.
3. **Sem horário conhecido, não avisa.** Melhor calar que errar.
4. Dispara 60 s depois do horário. Se o uso, lido depois da volta, ainda marca cheio, espera até 10 min.
5. Cancela calado se uma sessão terminou **sem erro** mais de 2 min depois do limite. Exceção: limite de um modelo só ("Opus limit"), porque os outros continuam funcionando.
6. Mais de 12 h depois: descarta.
7. Usa o relógio de 30 s de `useClaude`; nenhum timer novo. O sono do WebView2 só atrasa o aviso.
8. Modo Jogo: só o sino. Em chamada: sem som e sem cartão. Modo fino: som e sino.
9. Segue o ajuste "Avisos de uso". `UsageAlert` ganha `back?: true`; os dois lugares que desenham trocam o texto.
10. `ClaudeSession` ganha `failed`, vindo de `erro`. O gancho roda só no notch do PC.

**Testes:** `limite-voltou.test.mjs` (hora de hoje, amanhã, dia da semana, só pelo uso, sem horário, duas janelas, arquivo apagado antes da hora, sessão que terminou bem, limite só do Opus, reinício no meio, 12 h, um disparo só), `surface`, `central`, `uso-previsao`.
**Cenas (slot 192), `limite-voltou.mjs`:** cartão, trecho no dock, sino, Modo Jogo.

## 8. CC3: Sempre permitir e comando perigoso (parte 3 de 4)

**`notch/claude/pedidos.js`**, puro, carregado **só** no `PermissionRequest` e dentro de `try/catch`: `perigo(ferramenta, entrada)` e `regrasSempre(sugestoes, ferramenta, entrada, perigo)`.

| Motivo mostrado | Pega |
|---|---|
| apaga arquivos | `rm` recursivo, `rmdir /s`, `rd /s`, `del /s`, `Remove-Item -Recurse` e apelidos, `find -delete`, `robocopy /mir` ou `/purge`, `rimraf` |
| pode perder trabalho do git | `reset --hard`, `clean -f`, `checkout -- .`, `restore` sem `--staged`, `branch -D`, `stash drop` ou `clear`, `worktree remove --force`, `filter-branch`, `filter-repo` |
| reescreve o repositório remoto | `push` com `-f`, `--force`, `--force-with-lease`, `--mirror`, `--delete`, `+ref` ou `:ref` |
| apaga dados do banco | `DROP`, `TRUNCATE`, `DELETE FROM` sem `WHERE` |
| derruba containers ou infra | `docker system prune`, `volume rm` ou `prune`, `compose down -v`, `kubectl delete`, `terraform destroy` |
| mexe no sistema | `format`, `diskpart`, `Clear-Disk`, `mkfs`, `dd of=`, `reg delete`, `bcdedit`, `vssadmin delete`, `shutdown`, `sudo` |
| publica para fora | `npm publish`, `gh release delete`, `gh repo delete` |
| roda código que não dá para ler | download direto para o shell (`curl … \| sh`, `irm … \| iex`), `-EncodedCommand` |
| mexe em arquivo sensível | Edit ou Write em `.claude/settings*.json`, `.git/`, `.ssh/`, `.env*`, pasta Inicializar, `System32` |

- Vale o texto inteiro, sem diferenciar maiúsculas. Falso alarme (`echo "rm -rf"`) é aceitável.
- MCP nunca fica vermelho pelo nome: `discard_kept_worktree` é rotina dele e viraria ruído.
- As expressões precisam ser lineares; testar com 100.000 caracteres em menos de 20 ms. Acima disso, analisar os primeiros 100.000 e marcar como perigoso ("comando longo demais para conferir").

**Passos**
1. Hook: gravar `perigo`, `sempre`, `alvoCortado` e `alvoInteiro`. Com `sempre: true` na resposta, usar as regras guardadas em memória; sem regras guardadas, permitir só desta vez.
2. Host e Linux: `always` só com `permitir` e só `true` literal.
3. `hold-button.tsx`: 1,2 s com barra enchendo, uma animação por toque, sem loop. Mouse, toque e Espaço/Enter segurados. `key` com o id do pedido.
4. Cartão perigoso: borda e texto vermelhos, comando em até 3 linhas com rolagem, 114 px (era 104: os botões encostavam na borda). Botões "Segure para permitir", Negar, lápis e terminal. Vale também no painel.
5. Comando cortado: "Comando cortado · ver inteiro", que abre o painel com `alvoInteiro`.
6. "Sempre" usa a mesma segunda linha do motivo.
7. Ponte: `view.danger` (motivo) e `view.cut`. Permitir com `danger` = 400 `so-no-pc`, com o texto "Este pedido só pode ser permitido no PC". O push não leva `id` com `danger` ou `cut`: a notificação só abre o app.
8. Espelho: manter `perigo`; tirar `sempre` e `alvoInteiro`. No celular, o cartão perigoso tem só Negar e "Responder no terminal".

**Testes:** `pedidos.test.js` (cada linha da tabela com um caso que pega e um que não pega, comando encadeado, perigo depois do caractere 220, sugestão real da sonda 4, `setMode`, `addDirectories`, mistura, regra larga); `hook-sempre.test.js` (regra no arquivo de resposta é ignorada; destino sempre `session`; `pedidos.js` ausente); ponte (permitir perigoso recusado, push sem id, app antigo); host; tempo do hook.
**Cenas (slot 193), `claude-perigo.mjs`:** perigoso no notch, dock e painel; segurando em 0, 50 e 100 %; soltar no meio; trocar de pedido segurando; linha do "sempre"; cortado; em chamada; celular.

## 9. CC4: Atalho para permitir e negar (parte 4 de 4)

**Ele vê:** com o cartão na tela, Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega. A dica dos botões mostra as teclas.

**Interface (`use-ask-keys.ts`)**
1. Manda `askKeys` com o id só quando **tudo** é verdade: cartão `permission` na tela, painel fechado, fora de chamada, nenhum campo ou linha extra aberta, pedido do hook (`formato: 2`), nem fila nem `desk-`.
2. `allow: true` só com `perigo === null`, sem `alvoCortado`, e **1.500 ms** com o cartão parado na tela. Antes disso, `allow: false`.
3. Trocar de pedido, voltar do sono ou o cartão ser coberto (Alt+Tab, volume) rearma os 1.500 ms.
4. Ao receber `askKey`, conferir de novo id, cartão e trava. Não bateu: ignorar.

**Host (`ask-keys.ps1`)**
5. `mic-key.cs`: acrescentar `ctrlAltEnter` e `ctrlAltBackspace` em `Spec.TryParse`, **sem** pôr em `Names`, que são as opções do microfone. Cada atalho já tem a sua janela [V no worktree; reler depois da junção].
6. `Sync-AskKeys`: registra só com ajuste ligado, id presente, interface pronta, fora do Modo Jogo, da tela cheia e sem anti-cheat. São as mesmas condições de `Get-MicKeyPause`.
7. Chamar nos pontos do `Sync-MicKey` e no `Update-Claude`. Se `pedidos\<id>.json` sumiu, soltar na hora, mesmo sem a interface pedir.
8. Soltar em `ProcessFailed`, no fechamento e no `ready`.
9. Combinação ocupada: `conflict`, com "Outro programa já usa este atalho" nos Ajustes. Uma tecla ocupada não impede a outra.
10. O log diz ligado, solto e motivo; nunca o pedido.

**Testes:** `atalho-pedido.test.ps1` com registro falso (jogo, tela cheia, anti-cheat, conflito em uma só, pedido que some, `allow` mudando, id inválido, fechamento); `microfone.test.ps1` inteiro; `atalho-pedido.test.mjs` (tabela verdade do passo 1, trava, troca de pedido, `askKey` atrasado); `cs-bundle.test.ps1`; C# carregado depois dos tipos do host. A executora não registra atalho de verdade.
**Cenas (slot 194), `claude-atalho.mjs`:** dica nos botões, perigoso só com negar, Ajustes ligado e em conflito.

## 10. Roteiro no notch real (orquestradora)

**Atenção:** no ThinkPad os hooks apontam para a v0.8.0 instalada, não para o clone [V]. Abrir a main pelo `Notch.cmd` **não** testa o hook novo. Dois jeitos:
- **Terminal, sem mexer em nada:** numa pasta de teste, `claude --setting-sources project --settings teste.json`, com os hooks de `teste.json` apontando para o `hook.js` do clone.
- **Desktop:** instalar a release com a frente, ou rodar `instalar-hooks.js` do clone (faz backup) e voltar depois rodando o instalador da pasta instalada.

1. **CC1:** pedir um plano; pedir mudança; aprovar; conferir que o Claude seguiu e em qual modo. Deixar um plano aberto com um subagente trabalhando: o cartão fica. Digitar com o VS Code em foco: o foco volta para ele. Responder no Claude com o cartão aberto: o cartão some.
2. **CC1:** negar com motivo e ver o Claude citar o motivo. Responder pergunta com texto livre.
3. **CC2:** com o notch aberto, gravar um `claude-limite.json` com volta em 2 min e apagá-lo depois de 1 min: o aviso sai mesmo assim. Antes, conferir que não existe um de verdade.
4. **CC3:** `git reset --hard` num repositório de teste: vermelho, segurar, soltar antes. "Sempre" num comando simples, repetir na mesma sessão e em outra: a outra pergunta de novo.
5. **CC4:** apertar logo que o cartão aparece (não vale) e depois de 2 s (vale). Abrir vídeo em tela cheia: atalho solto.
6. **Celular:** perigoso só com Negar; plano com aviso; notificação sem botões nos dois.
7. **No Avell:** CS2 com FACEIT; o log diz que o atalho foi solto.

## 11. Riscos

| Risco | O que segura |
|---|---|
| Uma versão nova do Claude Code volta a ignorar o permitir do plano | `aprovar` é uma constante no hook; o Claude continua mostrando a pergunta dele |
| Hook quebra e atrapalha toda sessão | `try/catch`, sem saída em erro, `pedidos.js` só no pedido, teste de 150 ms |
| "Sempre" abre mais do que parece | regra escrita, só da sessão, lista de recusas, montada no hook |
| Lista de perigo não cobre tudo | o texto diz "parece"; o cartão normal não promete que é seguro |
| Aprovar sem ler pelo atalho | texto inteiro à vista, 1,5 s, id conferido duas vezes, nunca em perigoso |
| Ctrl+Alt+Enter usado por outro app | registrado só com o cartão na tela; pode ser desligado |
| Em modo auto o Claude ignora o permitir de remoção crítica | ele pergunta de novo; nada roda sozinho |
| MCP que sempre exige a pessoa continua perguntando depois do "sempre" | documentado para as marcadas com `requiresUserInteraction`; a sonda 5 mostra se as do Desktop são assim |
| `/plan` em barra lateral (terminal em tela cheia, 2.1.346 ou mais nova) não usa `ExitPlanMode` | fora do alcance; o plano aparece só lá. Não mudar o matcher para forçar |
| CC1 é grande | executora que travar duas vezes reabre com Opus, esforço alto |

**Para desfazer:** cada parte é um commit. `atalhoPedido` é chave nova; apagar volta ao padrão. As regras de sessão somem com a sessão. Nada muda no Windows nem no `~/.claude`.

## 12. Decisões assumidas para o Gustavo (não travam)

1. **Plano pelo celular?** Assumido: só avisa; ler e aprovar é no PC. O texto é longo e aprovar libera o Claude para editar.
2. **"Sempre permitir" vale só na sessão?** Assumido: sim. Para valer sempre, continua no próprio Claude.
3. **Teclas Ctrl+Alt+Enter e Ctrl+Alt+Backspace, ligadas por padrão?** Assumido: sim.
4. **Comando perigoso nunca é permitido pelo celular?** Assumido: sim; de lá só dá para negar.
