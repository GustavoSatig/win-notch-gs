> **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
<!-- fim do cabeçalho -->

> **Histórico, concluído (marcado em 16/12/2026).** Este arquivo é só registro: o estado atual está em `docs/retomada.md` e `docs/quadro.md`. Não use como ponto de retomada.

# Retomada das fases em andamento (WIP de 12/12/2026, 17:47): CONCLUÍDA em 12/12

> **Concluída.** As cinco fases foram juntadas na main em 12/12 (Atalhos `af4b799`, Touchpad `5926987`, Área de transferência `1792127`, Mandar link e arquivo `284fef9`, Visão de tarefas `23d7edf`). Este arquivo fica só como histórico; as branches `wip/*` seguem no GitHub até o Gustavo decidir apagar.

Cinco fases do plano `docs/planos/celular-extras.md` rodaram em paralelo no ThinkPad e foram salvas em branches `wip/*` no GitHub antes de o limite renovar. **Nenhuma está na main.** Antes de tudo, leia `docs/retomada.md`.

| Ordem | Branch | Fase (seção do plano) | Estado |
| :--- | :--- | :--- | :--- |
| 1 | `wip/atalhos` | Celular › Atalhos (AS) | Implementada; testes unitários ok (UI 613, ponte 137, host). Cenas `ajustes-atalhos`, `celular-atalhos`, `notch-atalho-cartao` escritas e **nunca rodadas**. |
| 2 | `wip/touchpad` | Celular › Touchpad e teclado (TP) | Implementada; testes ok (UI 612, ponte 141, `entrada-real` só moveu o cursor). Injetor próprio `phone/entrada.cs` (cópia enxuta do `tela.cs`: limpar depois). Cenas `notch-controle-celular`, `celular-touchpad` **nunca rodadas**. `capturador-real.test.ps1` falhou em "resto do Add-Type no %TEMP%": conferir se já falhava na main. |
| 3 | `wip/area-de-transferencia` | Celular › Área de transferência (AT) | Implementada (a sessão terminou e empurrou a versão final, `af34ed3`); testes ok (UI 619, ponte 142, host) e cenas prontas. [S] no celular real: `ClipboardItem` com promessa, gerenciador de senhas, Win+V, prompt do `readText`. |
| 4 | `wip/mandar-do-celular` | Celular › Mandar link e arquivo, parte 1 (EV1) | Implementada; testes ok (UI 613, ponte 143, `recebidos.test.ps1`). Texto pelo Compartilhar depende do `POST /api/clipboard` da AT; a lista "Chegou do celular" mora no `phone-send-card.tsx` da AT. Cenas `notch-celular-recebido`, `celular-compartilhar` **nunca rodadas**. |
| 5 | `wip/visao-de-tarefas` | Janelas › Visão de tarefas, parte 1 (JV1) | Implementada; testes ok (UI 615, `janelas.test.ps1`) e cenas `janelas*` rodadas ok. Win+Tab entra no gancho que já existe (`winkey.cs`). Testes do Linux falharam no worktree sem `node_modules`: rodar de novo na main. |

Todas as branches saíram da main em `00135c2` ou `17c48ce` (antes delas não há outra fase pendente). Elas se tocam em `server.js`, `actions.js`, `api.ps1`, `CONTRATOS.md`, `settings*`, `messages.ts`, `phone-app.tsx`, `note-tabs.tsx` e nos testes de contagem (`api.test.ps1`, `acoes.test.js`, `capacidades-modulos.test.ps1`): **conflito certo**, resolver mantendo os dois lados e somando as contagens.

## Como juntar (uma por vez, na ordem da tabela)
1. `git fetch origin` e `git diff main...origin/wip/<fase> --binary > x.patch`; na main `git apply -3 x.patch` e resolver os conflitos.
2. `cd notch2\ui; npm run build; npm run lint; node --test tools/testes/*.test.mjs`; `notch2\phone` e `notch2\linux`: `node --test testes/*.test.js`; host: todos os `notch2\host\testes\*.test.ps1` + `host-lint.ps1`.
3. Prévias da fase: `PREVIEW_SLOT=7 node tools/preview.mjs <pasta> <cenas>`, mais `celular-controle`, `celular-painel` e `celular-tela` por garantia. ERRADO de cena (seletor, aba) se corrige na cena; ERRADO de comportamento, no código.
4. `LOG.md`, commit "Frente › Fase", push, apagar a branch `wip/*` no GitHub, reabrir o Notch.
5. Só no fim: pedir ao Gustavo o teste real no celular.

## Prompt para o orquestrador do Avell
> Leia `docs/retomada.md` e `docs/retomada-wip.md`. Há 5 fases em branches `wip/*` no GitHub, nenhuma na main. Termine cada uma na ordem da tabela rode todos os testes e as cenas de preview, junte na main uma por vez, com um commit por fase, `LOG.md` atualizado e push. Siga o `CLAUDE.md` (sem perguntas, segurança do celular, anti-cheat). Pode abrir executoras em paralelo para terminar as fases, mas a junção é sua, uma de cada vez.
