# Busca › Launcher no notch

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026). `PREVIEW_SLOT=58`, M (~400 linhas de interface + testes). **Só interface**: roda em paralelo com as fases em andamento. Juntar antes de abrir "Dock › Recentes no menu" (as duas mexem no `notch.tsx`). Perguntas (fim) respondidas pela recomendação.

**A busca de apps já existe:** a tecla Win manda `shellOpen apps`, a aba Apps abre com o campo focado e o teclado ligado; setas e Enter funcionam. Esta fase só estende essa busca.

## Objetivo / fora
- A busca da aba Apps vira launcher estilo Flow: **sem prefixo** apps do Iniciar (`appList`, do `Update-StartApps`); **`=`** conta; **`>`** comandos do notch.
- Abre pela tecla Win (já existe) e pelo clique no campo.
- **Fora:** arquivos, web, plugins, histórico/ordem por uso, conversão de unidades; atalho global novo; mudança no host (nenhuma mensagem nova).

## Arquivos (exclusivos)
- Novos: `ui/src/lib/launcher.ts` (`parseLauncherQuery`, `LAUNCHER_COMMANDS`, `searchCommands`), `ui/src/lib/calc.ts`, `ui/src/components/launcher-results.tsx`, `ui/tools/testes/launcher.test.mjs`, `ui/tools/scenes/busca.mjs`.
- Alterados: `ui/src/lib/apps.ts` (exporta `normalize` e `score`), `ui/src/components/apps-tab.tsx` (campo, lista combinada, setas), `ui/src/components/notch.tsx` (só `runLauncherCommand(id)` e a prop `onCommand`, com os callbacks que já existem).

## Regras
- **Busca:** `parseLauncherQuery(q)`: `=` → `{ kind: 'calc' }`, `>` → `{ kind: 'commands' }`, resto → `{ kind: 'apps' }`. Sem prefixo e com 2+ letras, até 3 comandos aparecem **depois** dos apps, em "Comandos do notch". `>` sozinho lista todos os disponíveis.
- **Conta (`calc.ts`):** parser próprio (descida recursiva), **nunca** `eval`/`Function`. Aceita `,` ou `.` decimal (sem separador de milhar), `+ - * x × / ÷ ^`, `%` depois do número (`200*10%`), parênteses, menos unário. Resultado com `Intl.NumberFormat('pt-BR', { maximumFractionDigits: 10 })`. Incompleta: dica "ex.: = 12*3,5"; divisão por zero: "Não dá para dividir por zero". Enter copia (`navigator.clipboard.writeText`) e mostra "Copiado" 1 s; falha: "Não deu para copiar".
- **Comandos (`LAUNCHER_COMMANDS`):** `{ id, label, hint, keywords, needs?: Capability, module?, when?(ctx) }`, `ctx = { caps, modules, game, layout, powerAvailable }`.

| id | Ação (já existe) | Condição |
| :--- | :--- | :--- |
| `game.toggle` | `gameMode` | `gameMode`; rótulo "Ligar/Desligar Modo Jogo" |
| `layout.dock` / `layout.notch` | a função do "Virar dock/notch" do menu rápido | capacidade `dock`; mostra só o outro modo (em "Os dois" viram "Só o dock" e "Só o notch") |
| `layout.both` | "Notch e dock juntos" (modo "Os dois") | capacidade `dockWindow`; some quando já está em "Os dois" |
| `notch.reopen` | `maintenance restart` | — |
| `printer.open`, `queue.open`, `agents.open`, `calendar.open`, `notices.open`, `settings.open` | `openPart` / `panelView` | módulo ou capacidade correspondente |
| `power.efficiency` / `balanced` / `performance` | `powerMode` | `controls.powerMode` ≠ `null` |
| `avell.office` / `balance` / `turbo` | `avell` | `avell` |
| `windows.lock`, `windows.taskmgr`, `windows.snip`, `windows.settings` | `launch` | — (Linux tem equivalentes no `launch.js`) |
| `sound.mute` | `mute` | — |

- **Tela:** placeholder "Buscar app, = conta, > comando"; seções "Apps", "Conta", "Comandos do notch"; setas e Enter andam pela lista inteira; Esc igual; linha de dica ganha "= conta · > comandos".
- **Privacidade:** o texto digitado nunca vai ao host; só o comando escolhido ou o `appLaunch`.
- **Linux:** igual (lista dos `.desktop`), comandos filtrados por capacidade, sem capacidade nova.

## Passos
1. `calc.ts` + testes. 2. `launcher.ts` + testes. 3. `launcher-results.tsx`. 4. Juntar no `apps-tab.tsx`. 5. Runner no `notch.tsx`. 6. Cena de preview.

## Testes da executora
- `npm ci`, `npm run build`, `npm run lint`, `node --test tools/testes/*.test.mjs`.
- Conta: precedência, `^` à direita, `%`, vírgula, menos unário, erro, divisão por zero, texto malicioso (`constructor`, `alert(1)`) recusado.
- Prefixos: os três casos. Comandos: filtro com o conjunto Linux (sem Avell, sem `taskbar`), rótulo do Modo Jogo, `layout` só o outro modo.
- Preview `PREVIEW_SLOT=58`, cenas `busca-*`: só apps, apps + comandos, `=` válido e inválido, `>` vazio, Linux; mais `apps` e `apps-previa` como regressão.

## Roteiro no notch real
Win, "code", Enter abre · `= 2,5*4` Enter dá 10 e cola certo no Bloco de Notas · `> jogo` testado com `modo-jogo.ativo` (sem fechar apps) · `> dock` e `> notch` · `> reiniciar` volta sozinho · Esc fecha e devolve o foco.

## Riscos
- `navigator.clipboard` no WebView2 [S]: se falhar, copiar pelo host como o `chatCopy`.
- `apps-tab.tsx` cresce: lista separada em `launcher-results.tsx`.

## Perguntas (respondidas pela recomendação)
1. Atalho global além da Win: **não por enquanto** (a API local cobre scripts e KDE).
2. Comandos junto com os apps sem prefixo: **sim, até 3, depois dos apps**.
