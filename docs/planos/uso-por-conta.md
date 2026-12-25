# Claude › Uso separado por conta

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). Base: `main` em `4f917ff`. M (~350 linhas + testes), `PREVIEW_SLOT=61`. Mexe no host: **fim da fila do host** (medidor de áudio → recentes no menu → API local → central de notificações → esta) e **depois de juntar a Claude › Previsão da cota**. Perguntas (fim) respondidas pela recomendação.

## Verificado (sem token, sem imprimir valores)
- Entrada da status line: sem conta, org ou e-mail (documentação oficial).
- `~/.claude.json` › `oauthAccount` (ThinkPad): `accountUuid`, `organizationUuid`, `planDisplayName` ("Ultra"), `organizationType`… **`organizationName` contém e-mail**; `displayName`/`fullName` são pessoais: nenhum vira rótulo.
- `cachedUsageUtilization` **não existe** no ThinkPad: a conta tem que ser lida mesmo sem o cache.
- Desktop: amostras `t`, `org`, `u{fh,sd}`; o `org` (UUID) **é igual ao `oauthAccount.organizationUuid`**; o nome da pasta não é a conta.
- Regra: **chave da conta = org**.

## Objetivo / fora
- Cada conta vira fonte própria `claude-<chave>`; Desktop e CLI na mesma conta = uma linha. Com 2+ contas: "Claude · <rótulo>". E-mail nunca aparece.
- **Fora:** gráfico por conta, troca de conta pelo notch, `CLAUDE_CONFIG_DIR` no host, avisos novos.

## Contratos
- **Chave:** 12 primeiros hex do SHA-256 de `organizationUuid` minúsculo. O UUID cru nunca vai para arquivos do notch. `statusline.js` (Node `crypto`) e C# (`SHA256`) dão a mesma chave (vetor fixo testado nos dois).
- **`RawUsageFile`** (`contracts/files.ts`, `CONTRATOS.md`): `conta?: string` (`^[0-9a-f]{12}$`), `plano?: string` (até 24, de `planDisplayName`); `fonte` = `claude-<chave>`. `claude.json` sem conta continua válido.
- **Status line:** com chave grava `uso/claude-<chave>.json` (com `conta` e `plano`) e apaga o `uso/claude.json` antigo; sem chave grava `claude.json` como hoje.
- **Host, por chave:** status line `claude-<k>.json`; cache com a chave da org do `oauthAccount` atual (descarte por `accountUuid` diferente continua); Desktop com a última amostra **de cada `org`**, lendo todas as subpastas (até 4); `claude.json` antigo conta como da chave atual. Em cada chave vale o `atualizado` mais novo (desempate de hoje); a `volta` herdada do Desktop só da **mesma chave**. Saída `{fonte:"claude-<k>", nome:"Claude", conta, plano?, via?, ...}`; até 4 contas, mais novas primeiro, sem tirar vaga das outras fontes.
- **Mensagens:** `usage` igual (só campos novos).
- **Ajustes:** `usageAccounts: Record<string,string>` (chave → rótulo até 24, máx. 8); Linux persiste também.
- **Nome:** 1 conta: "Claude"; 2+: "Claude · " + rótulo do Gustavo, senão o `plano` se for único entre as visíveis, senão "Conta N" (N pela ordem fixa da chave).
- **`isClaudeSource(id)`** = `id === 'claude' || id.startsWith('claude-')`, usado na ordenação, `neko.ts` e `edge-limit.ts`. Neko e faixa usam a conta com a leitura mais nova.
- **Previsão:** amostras já são `source|window`; com id fixo por conta sai por conta sem mudança. Por isso o id é `claude-<k>` **mesmo com uma conta só**.

## Arquivos (exclusivos)
- `notch/claude/statusline.js`, `notch/claude/testes/statusline.test.js`.
- `notch2/host/claude-usage-cache.cs` (conta separada do cache, chave, Desktop por org, `Merge` por chave), `notch2/host/usage.ps1`, `notch2/host/integration.ps1` (saúde lê o `uso\claude*.json` mais novo), falso em `notch2/host/testes/capacidades-modulos.test.ps1` (se a assinatura mudar), novo `notch2/host/testes/uso-contas.test.ps1`.
- `notch2/linux/usage.js`, `notch2/linux/diagnostico.js` (mesma regra, sem Desktop), `notch2/linux/testes/claude-l2.test.js`.
- UI: `contracts/files.ts`, `lib/usage.ts`, `lib/neko.ts`, `lib/edge-limit.ts`, `lib/settings.ts`, `lib/settings-index.ts`, `components/settings-usage.tsx`; novos `tools/testes/uso-contas.test.mjs`, `tools/scenes/uso-contas.mjs` (prefixo `uso-contas-`).
- `notch2/CONTRATOS.md`.

## Passos
1. C# (C# 5, testado com os tipos do host carregados antes): `Scan` devolve `oauthAccount` mesmo sem cache; `AccountKey(orgUuid)`; `Build` grava `conta`/`plano` e sobe `CurrentKey`/`CurrentPlan`; Desktop: `Parse` guarda a última amostra por org, `Read` devolve lista (um JSON por chave), `FindFile` → `FindFiles`; `MergeByAccount(...)`.
2. `usage.ps1`: separar `claude.json`/`claude-*.json`; assinatura com as amostras do Desktop por chave; vigia em todas as pastas do Desktop.
3. `statusline.js`: lê só `oauthAccount` do `~/.claude.json`, só quando chega `rate_limits`; até 20 ms; engole erros (não pode quebrar a status line). **Roda em toda sessão do Claude Code: testar só com HOME/LOCALAPPDATA trocados.**
4. Linux `usage.js` igual, sem Desktop.
5. UI: `isClaudeSource`, nome por conta, campo "Nome desta conta" em cada cartão Claude da aba Uso da IA (só com 2+ contas, com o campo de texto que os Ajustes já usam, por causa do foco); entrada na busca dos Ajustes.
6. `CONTRATOS.md`.

## Testes da executora
- Host: `powershell -File notch2/host/testes/uso-contas.test.ps1` com `NOTCH_CLAUDE_JSON` e `NOTCH_CLAUDE_DATA_DIR` em pastas temporárias e UUIDs falsos: mesma org Desktop+CLI = 1 fonte; orgs diferentes = 2; sem `cachedUsageUtilization` com `oauthAccount` = chave sai; `claude.json` antigo vai para a chave atual; Desktop com 2 orgs no mesmo arquivo e em 2 subpastas; `volta` não herdada de outra conta; limite de 4; nenhum UUID cru ou e-mail na saída (regex). Mais `host-lint.ps1`, `cs-bundle.test.ps1`, `capacidades-modulos.test.ps1`.
- Node: `node notch/claude/testes/statusline.test.js` (LOCALAPPDATA e HOME trocados): grava `claude-<k>.json` e apaga o antigo; sem login grava `claude.json`; `.claude.json` corrompido não quebra; chave igual à do C#.
- Linux: testes de `notch2/linux/testes`.
- UI: `npm ci`, `npm run build`, `npm run lint`, `node tools/testes/uso-contas.test.mjs`, `uso-previsao.test.mjs`.
- Preview `PREVIEW_SLOT=61`, `uso-contas-*`: 1 conta; 2 com plano diferente; 2 com o mesmo plano ("Conta 1/2"); rótulo do Gustavo; conta antiga esmaecida; previsão por conta.

## Roteiro no notch real (orquestradora)
1. CLI e Desktop na mesma conta: uma linha, o número para de pular.
2. Desktop numa conta e CLI noutra: duas linhas, cada uma com seu % (conferir no claude.ai de cada conta).
3. Nomear uma conta nos Ajustes: aparece no chip, na dica e no aviso.
4. `hook.log` e `notch.log` sem e-mail ou UUID; conferir a pasta `uso\`.
5. Gustavo testa.

## Riscos
- `/login` no meio da sessão: uma leitura pode cair na conta errada até a próxima resposta.
- Desktop grava pouco (no ThinkPad só a semana): a linha dele pode ficar esmaecida (correto, mas visível).
- Não verificado: se a aba Code do Desktop usa o mesmo `~/.claude.json`; `CLAUDE_CONFIG_DIR`; duas pessoas da mesma org Team (não é o caso).
- Ids mudam uma vez (`claude` → `claude-<k>`): avisos já dados podem repetir uma vez e as amostras da previsão recomeçam.

## Perguntas (respondidas pela recomendação)
1. Neko e faixa com 2 contas: **a conta usada agora** (leitura mais nova).
2. Rótulo padrão: **nome do plano**, "Conta N" no empate, editável nos Ajustes.
3. Furar a fila do host: **não**, fica no fim (com uma conta só o número já é estável).
