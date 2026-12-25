# Previsão da cota do Claude

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). Base: `main` em `01d2eb2`. Sessão: `Hub - notch #3`, `PREVIEW_SLOT=56`, P (~180 linhas + testes), só interface. Perguntas (fim) respondidas pela recomendação ("pode dale", 11/12).

A hora do reset já chega à interface (`UsageWindow.resetsAt`, `formatReturn` em `lib/usage.ts`). Falta só a previsão.

## Objetivo / fora
- **Objetivo:** em cada janela (5 h e semana), em quanto tempo a cota acaba no ritmo atual e a que horas, ou que dura até voltar, junto com a hora do reset.
- **Onde:** Ajustes › Claude › Uso da IA › "Leituras"; dica do chip de uso (cabeçalho do painel e faixa).
- **Fora:** mudar o host; histórico em disco; série do `plan-usage-history.json` do Desktop; previsão da janela "Gasto"; avisos novos.
- **Linux:** igual (mesmo formato de `usage`).

## Arquivos (exclusivos desta fase)
- Novo `notch2/ui/src/lib/usage-forecast.ts` (funções puras).
- `notch2/ui/src/lib/usage.ts`: `UsageWindow` ganha `exact: number` (sem arredondar; o cache vem com 0,1) e `forecast?: UsageForecast | null`; `usageTooltip` ganha a linha da previsão.
- `notch2/ui/src/hooks/use-usage.ts`: amostras em memória e preenchimento do `forecast`.
- `notch2/ui/src/components/settings-usage.tsx`: uma linha embaixo de cada janela.
- Novos: `tools/testes/uso-previsao.test.mjs`, `tools/scenes/uso-previsao.mjs` (prefixo `uso-previsao-`).
- **Não mexe:** `notch.tsx`, `usage-chip.tsx`, `CONTRATOS.md`, host.

## Contratos
- Nenhuma mensagem nova; `usage` igual.
- **Amostra:** `{ source, window, at, pct, resetsAt }`, com `at` = `updatedAt` da leitura (o `fetchedAtMs` do cache), não a hora da chegada; `pct` = `exact`.
- Em memória, num módulo da interface (o `useUsage` pode estar montado mais de uma vez). Chave sem duplicata `source|window|at`; até 60 por janela; janela recomeçou (`resetsAt` mudou ou o % caiu) → apaga as amostras dela. Se perde no reinício do host (o plano de reserva cobre).
- **`UsageForecast`:** `state: 'runsOut' | 'lasts' | 'exhausted' | 'measuring'`; `at: number | null`; `basis: 'recent' | 'window'`.

## Cálculo (`forecastWindow(w, samples, now)`)
- Duração: `5h` = 5 h, `semana` = 7 d; outra janela ou sem `resetsAt` → `null`. `start = resetsAt - duração`.
- `exact >= 100` → `exhausted`.
- **Ritmo recente (preferido):** amostras nos últimos 60 min (5 h) ou 24 h (semana), cobrindo pelo menos 15 min / 3 h, última com menos de 30 min / 6 h de idade; ritmo = Δ%/Δt; Δ% ≤ 0 → ritmo 0 (dura até voltar).
- **Reserva (`basis: 'window'`):** `exact / (now - start)`, só com pelo menos 10 min (5 h) ou 6 h (semana) passados; senão `measuring`.
- `fim = now + (100 - exact) / ritmo`; `fim >= resetsAt` → `lasts`; senão `runsOut` com `at = fim`.
- Textos: "No ritmo atual acaba em ~1 h 20 (às 15:40)" · "No ritmo atual dura até voltar" · "Esgotado · volta às 17:00" · "Medindo o ritmo…".
- Dica (`title`): diz se o ritmo é "da última hora" ou "desde o início da janela". Cor `levelColor` em `runsOut`.

## Passos
1. `usage-forecast.ts` e o teste unitário primeiro.
2. `exact` em `parseUsageSources` (o `percent` continua arredondado).
3. Gravar amostras e preencher `forecast` no `useMemo` do `useUsage` (o tick de 60 s que já existe recalcula o texto).
4. Linha em `settings-usage.tsx` (`truncate` com `title`, 10,5 px, `text-white/40`) e linha na `usageTooltip`.

## Testes da executora
- `notch2/ui`: `npm ci`, `npm run build`, `npm run lint`, `node tools/testes/uso-previsao.test.mjs`.
- Casos: 40% com 2 h passadas e 3 h restantes → dura até voltar (borda exata); acaba antes; ritmo recente vence o da janela; recente parado → 0; última amostra velha cai no ritmo da janela; `measuring` no começo; 100% → `exhausted`; sem `resetsAt` e janela "Gasto" → `null`; reset apaga amostras; duplicatas ignoradas; limite de 60; semana.
- Preview: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=56 node tools/preview.mjs <scratchpad>/uso uso-previsao-*`. Cenas: os 4 estados na aba Uso da IA (mandando 2+ `usage` com `atualizado` diferentes) e o `title` do chip lido por `evaluate`. Conferir que a linha cabe no cartão sem empurrar a lista.

## Roteiro no notch real (orquestradora)
1. Com o Claude Code em uso, Ajustes › Claude › Uso da IA mostra a previsão e a hora de volta.
2. Comparar % e reset com a página de uso do claude.ai.
3. Depois de ~30 min de uso, a dica do chip mostra "ritmo da última hora".
4. Reiniciar o notch: volta para "desde o início da janela" sem erro.
5. Gustavo testa.

## Riscos
- O cache só atualiza quando o Claude Code consulta o uso (no máximo 1×/min): poucas amostras com pouca atividade; a reserva cobre.
- Ritmo médio da janela engana com uso concentrado no começo: a dica diz a base usada.
- Começo da janela de 5 h = `resetsAt - 5 h` depende de o `resets_at` ser o fim real da janela (não verificado fora do formato do cache).

## Perguntas (respondidas pela recomendação)
1. Previsão também na dica do chip: **sim**.
2. Ritmo híbrido (última hora, com o da janela de reserva): **sim**.
3. Histórico em disco: **não por agora**.
