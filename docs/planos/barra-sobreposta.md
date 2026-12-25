# Barra sobreposta: reserva de espaço por variante do Dock

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano de 08/12/2026, base `main` em `658c41c` (v0.5.0). Fontes: `CLAUDE.md`, `NOTCH2.md`, `docs/refatoracao-modos-notch-dock.md` (§3.1 e §10, que deixou "modo barra sobreposto com reserva configurável" fora), `docs/planos/modos-2a-2b.md`, `docs/planos/onda-b-paralela.md` (formato da matriz de arquivos), `notch2/CONTRATOS.md` §5, §6 e §8, `.claude/agents/executor.md`. Antes de codar, leia o `CLAUDE.md` (lições: BOM, C# 5, fim de linha, variáveis sem diferença de maiúsculas).
>
> **Respostas (08/12):** as quatro perguntas da seção 9 seguem a recomendação (o Gustavo pré-aprovou as recomendações desta leva). Sessão executora: `note-setup #20`, em paralelo com a fase Q (`note-setup #21`), com a exceção do host da 3.2.

## 0. O que existe hoje (conferido no código)
- **Config (pt):** `dock.reservar` (bool, padrão `true`) e `dock.esconderBarra` (barra do Windows no Modo Dock). `$DOCK_FLAGS = 'abertos','reservar','status','data'`; `ConvertTo-DockSettings`, `ConvertFrom-UiDock` e `ConvertTo-UiDock` percorrem essa lista (`host/settings-extra.ps1` ~142–192). O `settings.ps1` não lista as chaves do dock, só chama essas funções.
- **Reserva no host:** `Get-DockReservePx` (`host/dock.ps1` ~188–193) só reserva com `variante.dock -eq 'completo'`, `dock.esconderBarra` e `dock.reservar`. A altura é `(40 + 6 + 4) × zoom × escala`. `Sync-DockReserve` roda logo depois do `Sync-TaskbarHidden` (`Use-NotchSettings`) e a cada 2 s. O AppBar (`dock.cs`) é só `ABE_BOTTOM`, com `ABM_QUERYPOS` (o Windows empilha acima de outra barra na mesma borda). `monitors.ps1` devolve à base o que o próprio dock reservou (`bottom = WorkBottom + dockPx`).
- **Interface:** `DockSettings.reserve` (`lib/settings.ts`). Em `settings-mode.tsx`, `reserveOk = variant.dock === 'full' && (!canTaskbar || hideTaskbar.dock)`: o controle fica travado, com motivo, no Dock · Neko e com a barra visível. A descrição do quadro Dock · Neko diz "Não reserva espaço."
- **"Sobreposto" já existe:** o Dock · Neko sempre fica por cima, e o Completo também, com "Reservar espaço" desligado. Em repouso, a região clicável do dock tem 0 px em cima (2A), e o `monitors.cs` não conta janela maximizada como tela cheia (07/12).
- **Linux (L3):** tem dock e reserva (`notch2/linux/reserve.js`, `reserveDip`: Dock + Completo + `dock.reserve !== false`; strut no Cinnamon, `gaps bottom` no i3). Guarda os ajustes **em inglês, do jeito que vêm** (`settings.js`), sem "Esconder a barra" e com a capacidade `appBar` ligada.

## 1. Objetivo e fora de escopo
**Objetivo:** no Modo Dock, cada variante escolhe entre ficar **por cima dos apps** (sem reservar) e **reservar espaço**. O Completo e o Neko guardam cada um a sua escolha. Vale com a barra do Windows visível ou escondida, e o Linux faz igual.

**Fora:** reserva no topo no Modo Notch (2.3); mudar a altura ou o lugar do dock; tirar a reserva no Modo Jogo ou em tela cheia; reserva diferente por monitor; qualquer mudança em `notch.tsx`, `dock-stack.tsx`, `surface.ts`, `bounds.ts`, `dock.cs`, `taskbar.ps1`, `monitors.ps1`, `scripts/vigia.ps1` e `maintenance.ps1`.

## 2. Decisões
### 2.1 Nome e formato da config
| Lado | Completo | Neko |
| :--- | :--- | :--- |
| `config.json` (pt) | `dock.reservar` (bool, padrão `true`, **mesma chave de hoje**) | `dock.reservarNeko` (bool, padrão `false`) |
| Interface (en) | `dock.reserve` | `dock.reserveNeko` |
| Linux (en, guardado como veio) | `dock.reserve` | `dock.reserveNeko` |

- **Por que duas chaves soltas, e não `reservar: { completo, neko }`:** o tipo da chave atual não muda. Com objeto, seria preciso migrar em três lugares (host pt, `normalizeSettings` e `reserveDip`) e o host antigo leria um objeto onde espera booleano. Com chaves soltas, entra uma palavra na `$DOCK_FLAGS` e o resto já funciona (mesmo padrão do `esconderBarra` × `dock.esconderBarra`).
- **Migração:** não precisa de passo próprio. `reservar` continua valendo para o Completo e `reservarNeko` ausente vira `false` (o comportamento de hoje). Nada muda sozinho depois de atualizar. Se o host voltar para uma versão antiga, `reservarNeko` some na próxima gravação, sem efeito.
- **Regra única:** reserva = Modo Dock **e** a chave da variante em uso ligada (`reservarNeko` no Neko, `reservar` no Completo). A altura é a mesma nas duas.

### 2.2 Barra do Windows visível × escondida
A reserva deixa de depender de "Esconder a barra".
- Escondida: como hoje, a faixa fica na base da tela.
- Visível: o `ABM_QUERYPOS` põe a faixa **acima** da barra do Windows. O `monitors.ps1` já calcula `bottom = topo da barra`, então o dock fica acima da barra e as janelas maximizadas param acima do dock. Desligada, o dock fica por cima da parte de baixo das janelas, logo acima da barra.
- Motivo: com a barra visível, o dock por cima cobre a barra de status e a linha de digitação do terminal do VS Code em janela maximizada, que é o que a reserva resolve.
- **Não verificado:** o empilhamento com a barra do Windows 11 (build 26300). É a primeira conferência do teste real (seção 7). Se falhar, volta a regra de hoje: em `Get-DockReservePx`, `-and $settings.dock.esconderBarra`; na interface, controle travado com o motivo "Só com a barra do Windows escondida." (o orquestrador faz direto).

### 2.3 Notch no topo: fora
1. A faixa tem ~200–300 px no centro. Reservar no topo tira 34 × zoom × escala (51 px físicos a 150%) da **largura inteira** da tela, para todas as janelas.
2. O notch arrasta (desliza no topo ou vira ilha): a reserva teria que ligar e desligar com a posição, e as janelas pulariam a cada arrasto.
3. O `AppBar` só sabe a base (`ABE_BOTTOM`): seria C# novo com borda escolhida, troca de borda no `Sync-DockReserve` e o `monitors.ps1` descontando o topo.
4. Linux: a polybar do amigo já fica no topo; `gaps top` ou strut no topo brigam com ela.

Se fizer falta, vira uma fase própria ("Notch · reservar o topo").

### 2.4 Reserva do Dock · Neko
Reserva **a altura do dock** (40 + 6 + 4, igual ao Completo), sempre, mesmo com só o Neko à mostra.
- Nada pula: a área útil não muda quando o dock aparece (mouse no Neko, aviso, Modo Jogo, foco). A regra "Neko nunca reserva (as janelas pulariam)" deixa de valer porque a reserva fica fixa.
- O dock que aparece por cima do Neko nunca cobre as janelas.
- O host só muda a condição: o Neko continua 6 px acima da base, dentro da faixa; a faixa vazia ao lado deixa o clique passar (região em repouso `tight`).

### 2.5 Ocupação da tela
| Situação | Comportamento (sem código novo, só teste) |
| :--- | :--- |
| Tela cheia na tela do notch | A janela some (`ShowWindow 0`) e a reserva fica; app em tela cheia ignora a área útil |
| Janela maximizada sem reserva | Não conta como tela cheia (`IsZoomed`, `monitors.cs`) |
| Modo Jogo | A reserva segue o ajuste; no Dock · Neko o dock aparece (como hoje) por cima ou dentro da faixa reservada |
| Monitor externo / "Outra tela" | A reserva é por monitor: `Sync-DockReserve` devolve na tela antiga e reserva na nova; trocar as telas reinicia o host, que devolve ao fechar e reaplica ao abrir |
| Fechar o notch | `Stop-DockWatch` → `Remove-DockReserve` (como hoje, agora também no Neko) |
| Trocar de variante | Aplica a escolha da variante nova na hora; se uma reserva e a outra não, as janelas maximizadas mudam de tamanho (esperado) |
| Linux, i3 | `gaps bottom` vale em todas as telas e áreas de trabalho (como hoje no Completo) |

### 2.6 Interface (Ajustes › Modo, coluna do Dock)
- **Linha nova: nenhuma.** O "Reservar espaço" (`mode.reserve`) passa a valer para a variante do Dock em uso: liga e desliga `reserve` no Completo e `reserveNeko` no Neko.
- Explicação por variante (até 2 linhas):
  - Completo: "Janelas maximizadas param acima do dock. Desligado: o dock fica por cima."
  - Neko: "Mesmo só com o Neko, janelas param acima do dock. Desligado: o dock fica por cima."
  - Se passar de 2 linhas no print: "Janelas param acima do dock, mesmo só com o Neko."
- Sem estado travado no Windows (2.2). O controle some sem a capacidade `appBar`, como hoje.
- Descrição do quadro Dock · Neko: "Só o Neko sentado na base. Pare o mouse nele para ver o dock inteiro." (sai "Não reserva espaço.").
- **Mini-desenho dos quadros Dock:** com a reserva daquela variante ligada (e `appBar`), aparece uma faixa na base da tela desenhada (`absolute inset-x-0 bottom-0 h-[8px] bg-white/[0.12]`, `data-reserved="true"`), atrás do ponto ou da barra.
- **Busca** (`settings-index.ts`, só a linha `mode.reserve`): rótulo continua "Reservar espaço"; palavras `maximizadas janelas dock area de trabalho barra sobreposta sobreposto sobrepor por cima overlay espaco neko completo fixo dinamico`. O `settings-pages.ts` não muda.

### 2.7 Linux
Paridade completa. Em `reserveDip`: `full ? dock.reserve !== false : dock.reserveNeko === true`. O resto (strut, gaps, janela-fantasma, devolução) já funciona. Sem "Esconder a barra" no Linux, a 2.2 não se aplica.

## 3. Paralelo com a fase Q (chat de IA)
Caminhos relativos a `notch2/`. `PREVIEW_SLOT` desta fase: **36**. Nenhuma dependência npm nova.

### 3.1 Exclusivos desta fase
`ui/src/components/settings-mode.tsx`; `host/dock.ps1` (só `Get-DockReservePx` e a linha 14 do cabeçalho); `host/testes/modos.test.ps1`; `ui/tools/scenes/ajustes-modo.mjs`; novo `ui/tools/testes/barra-sobreposta.test.mjs`; `linux/reserve.js`; `linux/testes/l3-puros.test.js`; `linux/LEIAME.md` (linhas 58 e 75).

### 3.2 Compartilhados: região de cada fase
| Arquivo | Barra sobreposta | Q (o que ela deve respeitar) |
| :--- | :--- | :--- |
| `ui/src/lib/settings.ts` | (a) `interface DockSettings`: comentário do `reserve` e campo `reserveNeko` logo depois; (b) a linha `dock:` do `DEFAULT_SETTINGS` (troca no lugar); (c) no `normalizeSettings`, uma linha `reserveNeko:` logo depois de `reserve: raw.dock?.reserve ...`; (d) `export const dockReserveKey` logo depois de `fullVariant` | campos novos como **últimos** de `NotchSettings`, `DEFAULT_SETTINGS`, `RawNotchSettings` e do `return`; tipos novos num bloco depois de `StyleSettings`; não mexer no bloco do dock nem em `nekoRest`/`fullVariant` |
| `ui/src/lib/settings-index.ts` | só a linha `'mode.reserve'` (troca no lugar) | entradas novas num bloco próprio |
| `host/settings-extra.ps1` | só as linhas de comentário e constantes do dock (~142–147: `$DOCK_FLAGS`, `$DOCK_DEFAULTS`, `$DOCK_FLAG_UI`) e os comentários de `ConvertTo-DockSettings` (~169) e `ConvertFrom-UiDock` (~177) | bloco novo no **fim do arquivo**, depois do bloco Estilo |
| `notch2/CONTRATOS.md` | §5: linha `dock` da tabela (~192); §5.2: linha "Reserva" (~222); §8: frase do `notch` (~338, acrescenta `dock.reserveNeko`) e linha "Reserva" (~403) | seções de mensagens novas e uma linha nova em §5, sem mexer nessas |

Esta fase **não** mexe em: `ui/tools/preview.mjs`, `tools/testes/ts.mjs`, `lib/settings-pages.ts`, `settings-view.tsx`, `lib/bridge.ts`, `host/settings.ps1`, `host/notch2.ps1`. `LOG.md`, `NOTCH2.md`, `CLAUDE.md`, `README.md` e `docs/**` são do orquestrador.

**Regra do host:** esta fase só muda constantes e uma função pura (nenhum módulo carregado, despachante, timer ou tipo C#); por isso roda junto com a Q (mesma exceção da onda B).

**Junção:** quem chegar depois entra com `git apply -3`. Se houver conflito, é na linha do `DEFAULT_SETTINGS`: manter os dois lados.

## 4. Contratos
- **Mensagens:** nenhuma nova. `notchConfig` e `notchConfigSave` ganham `dock.reserveNeko: boolean`.
- **`config.json` (seção `notch`):** `dock.reservarNeko: boolean`, padrão `false`. `dock.reservar` passa a valer só no Dock · Completo. Linha da tabela do `CONTRATOS.md` §5:
  `dock` `{ abertos, reservar, reservarNeko, status, data, esconderBarra }` ↔ `dock` `{ openApps, reserve, reserveNeko, status, date }`: booleanos, padrão ligado menos `reservarNeko` (desligado). `reservar` vale no Dock · Completo e `reservarNeko` no Dock · Neko (desligado = o dock fica por cima dos apps). `esconderBarra` vai para a interface em `hideTaskbar.dock`.
- **§5.2, linha Reserva:** "reserva no Modo Dock quando a variante em uso tem a reserva ligada (`dock.reservar` no Completo, `dock.reservarNeko` no Neko), com a barra do Windows escondida ou visível (acima dela); altura do dock (40 + 6 + 4) nas duas".
- **Linux (§8):** `notch.dock.reserveNeko` passa a ser lido. Linha Reserva: "Modo Dock + 'Reservar espaço' da variante em uso".

## 5. Passos (na ordem)
1. **`host/settings-extra.ps1`** (BOM e LF já existem; usar o Edit):
   - `$DOCK_FLAGS = 'abertos', 'reservar', 'reservarNeko', 'status', 'data'`;
   - `$DOCK_DEFAULTS` ganha `reservarNeko = $false`;
   - `$DOCK_FLAG_UI` ganha `reservarNeko = 'reserveNeko'`;
   - comentário logo acima: `# dock.reservar = reserva de espaço no Dock · Completo; dock.reservarNeko = no Dock · Neko (padrão desligado: o dock fica por cima dos apps)`;
   - comentários de `ConvertTo-DockSettings` e `ConvertFrom-UiDock` com as chaves novas.
2. **`host/dock.ps1`**, `Get-DockReservePx` (variável local com nome que não exista no topo):
   ```powershell
   # Altura reservada na base, em pixels (0 = não reserva): no Modo Dock, quando a variante em uso tem "Reservar espaço" ligado
   # (dock.reservar no Completo, dock.reservarNeko no Neko), com a barra do Windows escondida ou não. A altura é a do dock nas duas
   function Get-DockReservePx($settings, [bool]$dockMode, [double]$zoom, [double]$scale) {
       if (-not $settings -or -not $dockMode) { return 0 }
       $wanted = $(if ($settings.variante.dock -eq 'neko') { $settings.dock.reservarNeko } else { $settings.dock.reservar })
       if (-not $wanted) { return 0 }
       [int][math]::Ceiling(($DOCK_PILL_H + $DOCK_EDGE_GAP + $DOCK_RESERVE_EXTRA) * $zoom * $scale)
   }
   ```
   Linha 14 do cabeçalho: `# - Reserva (AppBar): no Modo Dock, com "Reservar espaço" da variante em uso (Completo e Neko lembram cada um); com a barra do Windows visível, fica acima dela.`
3. **`host/testes/modos.test.ps1`**:
   - §1: chaves do dock `'abertos reservar reservarNeko status data esconderBarra'`.
   - §2: chaves da interface `'date openApps reserve reserveNeko status'`; ida e volta com `reserveNeko: true` (UI → `dock.reservarNeko` gravado `true` → relido `true`); lixo `"reserveNeko":"sim"` vira `false`.
   - §5: tabela da reserva: Completo + reservar (escondida) = 75; Completo + reservar com a barra visível = **75**; Completo com reservar `false` e reservarNeko `true` = 0; Neko sem reservarNeko = 0; Neko com reservarNeko = 75; Neko com reservarNeko `"sim"` = 0; config sem reservarNeko (antiga) no Neko = 0; Modo Notch com tudo ligado = 0; zoom G no Neko = 87.
   - §7 (`-RealConfig`) fica igual.
4. **`ui/src/lib/settings.ts`** (regiões da 3.2):
   - `DockSettings`: `reserve` com o comentário "Dock · Completo: reserva o espaço na base; desligado, o dock fica por cima dos apps" e campo novo `reserveNeko: boolean` ("Dock · Neko: o mesmo, com a altura do dock; padrão desligado");
   - `DEFAULT_SETTINGS.dock = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true }`;
   - no `normalizeSettings`: `reserveNeko: typeof raw.dock?.reserveNeko === 'boolean' ? raw.dock.reserveNeko : d.dock.reserveNeko,`;
   - depois de `fullVariant`:
     ```ts
     /** Chave de "Reservar espaço" da variante do Dock (cada variante lembra a sua) */
     export const dockReserveKey = (v: DockVariant): 'reserve' | 'reserveNeko' => (v === 'neko' ? 'reserveNeko' : 'reserve')
     ```
5. **`ui/src/components/settings-mode.tsx`**:
   - sai `reserveOk` e o seu comentário; `const reserveKey = dockReserveKey(settings.variant.dock)`;
   - "Reservar espaço": `on={dock[reserveKey]}`, `detail` da 2.6 conforme `settings.variant.dock`, sem `disabled` e sem `reason`, e `onToggle={() => setDock(reserveKey === 'reserve' ? { reserve: !dock.reserve } : { reserveNeko: !dock.reserveNeko })}`;
   - texto do quadro Dock · Neko (2.6);
   - `ModeSketch` ganha `reserved: boolean` (faixa da 2.6), passado como `c.layout === 'dock' && canAppBar && dock[dockReserveKey(c.variant)]`.
6. **`ui/src/lib/settings-index.ts`**: só a linha `mode.reserve` (2.6).
7. **`ui/tools/testes/barra-sobreposta.test.mjs`** (novo, no formato do `style.test.mjs`, com `import './ts.mjs'`):
   - `DEFAULT_SETTINGS.dock.reserveNeko === false`;
   - `normalizeSettings({})`, `({ dock: {} })` e `({ dock: { reserveNeko: 'sim' } })` dão `false`;
   - `({ dock: { reserveNeko: true } })` dá `true` e mantém `reserve: true`;
   - `({ dock: { reserve: false } })` dá `reserve: false` e `reserveNeko: false`;
   - config antiga (`display: 'dynamic'`, sem `reserveNeko`) dá `variant.dock: 'neko'` e `reserveNeko: false`;
   - `dockReserveKey('neko') === 'reserveNeko'` e `dockReserveKey('full') === 'reserve'`.
8. **`ui/tools/scenes/ajustes-modo.mjs`**:
   - `base()` com `dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true }`;
   - `ajustes-modo-reserva` reescrita, com um avaliador do `dock` do último `notchConfigSave`:
     - (a) Dock · Neko com `reserveNeko: false`: destravado e desligado; o clique manda `reserveNeko: true` com `reserve` igual;
     - (b) Dock · Completo com a barra visível (`hideTaskbar.dock: false`): destravado e ligado; o clique manda `reserve: false` com `reserveNeko` igual;
     - (c) Dock · Neko com `reserveNeko: true`: o quadro Dock · Neko tem `[data-reserved="true"]` e o Completo também;
     - (d) explicação diferente em (a) e (b).
   - Cena nova `ajustes-modo-sem-appbar` (Dock, caps `appBar: false`): sem `[data-setting="mode.reserve"]` e sem `[data-reserved]`.
   - Cena nova `busca-sobreposta`: `search('am15-busca-sobreposta', 'sobreposta')`; "Reservar espaço" no topo; Enter abre "Modo".
9. **Linux:**
   - `reserve.js`: em `reserveDip`, `const d = n.dock && typeof n.dock === 'object' ? n.dock : {}` e `const on = full ? d.reserve !== false : d.reserveNeko === true`; comentários das linhas 10 e 25.
   - `testes/l3-puros.test.js`: os casos de hoje continuam (Neko sem a chave = 0) e entram: `{ layout: 'dock', variant: { dock: 'neko' }, dock: { reserveNeko: true } }` = 50; `{ layout: 'dock', display: 'dynamic', dock: { reserveNeko: true } }` = 50; `{ ..., dock: { reserveNeko: 'sim' } }` = 0; Completo com `reserve: false` e `reserveNeko: true` = 0; Neko com zoom 1,15 = 58.
   - `LEIAME.md` 58/75: "Com 'Reservar espaço' ligado (Completo e Neko lembram cada um), as janelas maximizadas param acima do dock".
10. **`CONTRATOS.md`**: as linhas da seção 4.

## 6. Testes que o executor roda sozinho (no worktree)
- `cd notch2/ui && npm ci && npm run build && npm run lint`.
- `node --test tools/testes/*.test.mjs` (todos, inclusive o novo).
- PowerShell 5.1 (`powershell.exe -NoProfile -ExecutionPolicy Bypass -File ...`):
  - `notch2\host\testes\modos.test.ps1` (opcional: `-RealConfig <cópia no scratchpad do config.json>`, só lendo a cópia);
  - `capacidades-modulos.test.ps1`, `estilo.test.ps1`, `neko.test.ps1`, `neko-skins.test.ps1` (regressão);
  - `host-lint.ps1 -Base 658c41c`: sequência de `Add-Type` igual, BOM, LF e parser com 0 erros;
  - `host-snapshot.ps1 -Base 658c41c`: só podem mudar o corpo de `Get-DockReservePx`, os valores de `$DOCK_FLAGS`, `$DOCK_DEFAULTS` e `$DOCK_FLAG_UI`, e o `Get-NotchSettings` (dock com `reservarNeko=False`); `$Error` vazio.
- Linux: `cd notch2/linux && ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci && npm run check && npm test`.
- Preview headless: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=36 node tools/preview.mjs <scratchpad>/barra ajustes-modo-*` e `busca-*`, rodando o `ajustes-modo.mjs` inteiro. Abrir os PNGs: explicação em até 2 linhas, faixa do mini-desenho visível, `clipCheck` sem nada passando do fundo.
- Fim de linha: `git ls-files --eol` nos arquivos mexidos, sem converter arquivo inteiro.
- O `config.json` e o `hook.log` reais têm o mesmo hash antes e depois.

## 7. Roteiro no notch real (orquestrador)
1. Avisar o Gustavo (as janelas mudam de tamanho e a barra do Windows aparece e some). Copiar `config.json` para `config.json.bak`. `npm run build` em `notch2/ui`. Reabrir o notch (`-Reabrir` pelo `conhost.exe --headless`).
2. **Sem mudança:** abre como antes (Dock · Completo com reserva). Na primeira gravação, o `config.json` ganha `dock.reservarNeko: false`.
3. **Primeiro, a 2.2:** Ajustes › Modo › desligar "Esconder a barra" no Dock, com a reserva ligada: a barra do Windows volta, o dock fica logo acima dela e uma janela maximizada para acima do dock (print 24 bits). Desligar a reserva: o dock fica por cima da base da janela, acima da barra. Religar "Esconder a barra". **Se o AppBar cair em cima da barra ou a área útil ficar errada:** aplicar o recuo da 2.2 e seguir.
4. **Dock · Completo:** "Reservar espaço" desligado → maximizar o VS Code → o dock cobre a barra de status e um clique 2 px acima do dock cai na janela. Ligado → a janela para acima do dock.
5. **Dock · Neko:** padrão por cima, como hoje. Ligar "Reservar espaço" → a janela maximizada para 75 px físicos acima da base. Parar o mouse no Neko → o dock aparece sem cobrir a janela → sair → Neko; a janela não muda de tamanho. O mini-desenho mostra a faixa.
6. Alternar entre os quadros Completo e Neko: cada um mantém a sua escolha e a área útil segue a variante.
7. Vídeo em tela cheia no navegador: o notch some e volta; a reserva continua.
8. Modo Jogo (criar só `modo-jogo.ativo`): no Dock · Neko o dock aparece, por cima ou dentro da faixa conforme o ajuste. Apagar o arquivo.
9. Monitor externo: "Outra tela" com o Neko reservando → a faixa vai para a outra tela e a tela do note volta inteira → voltar.
10. Fechar o notch (menu) nas duas variantes com reserva → a janela maximizada volta à tela inteira e a barra volta. Reabrir.
11. CPU parado no Dock, 30 s depois de mexer: igual aos ~2,4% de depois da #6.
12. Linux (VM ou máquina do amigo, quando der): Dock · Neko com "Reservar espaço" no i3 (gaps) e no Cinnamon (strut). Fechar devolve.
13. Se algo der errado: restaurar o `.bak` e reabrir.

## 8. Riscos
- **AppBar acima da barra do Windows visível (não verificado no 26300):** se o shell não empilhar, a reserva cai em cima da barra. Coberto pelo passo 3 do teste real e pelo recuo da 2.2.
- **Na troca de "Esconder a barra"** a faixa pode ficar até 2 s no lugar velho, até o `ABN_POSCHANGED` e a conferência de 2 s reaplicarem.
- **Queda do host com a reserva aplicada:** já era risco do Completo e agora vale também para o Neko. Não verificado se o Explorer tira na hora o AppBar de uma janela morta; se aparecer no uso, vira fase própria.
- **Janelas mudam de tamanho ao trocar de variante** quando uma reserva e a outra não: comportamento escolhido; o texto deixa claro que cada variante lembra.
- **Explicação com 3 linhas** empurra a coluna: usar a versão curta (2.6) e o `clipCheck`.
- **PowerShell:** chaves de hashtable não diferenciam maiúsculas (`reservar` e `reservarNeko` são distintas, ok); variável local `$wanted`, sem global com o mesmo nome; `.ps1` com BOM.
- **Junção com a Q:** regiões da 3.2; `git apply -3`.
- **Linux:** strut no Cinnamon só funciona com o monitor encostado na base da tela X; no i3 o `gaps` vale em todas as telas.

## 9. Perguntas (respondidas em 08/12 pela recomendação)
1. **Dock · Neko reservando:** altura do dock inteiro (nada pula, o dock não cobre nada) × só a do Neko. → **Altura do dock.**
2. **"Reservar espaço" com a barra do Windows visível:** passa a valer (dock acima da barra). → **Passa a valer**, com o teste real decidindo; se o Windows não empilhar direito, volta a regra de hoje.
3. **"A barra" é só o dock?** → **Sim**; o Notch no topo continua sempre por cima; reservar o topo vira fase própria se fizer falta.
4. **Rodar junto com a Q mexendo no host:** → **Liberado** (só constantes e uma função pura, em lugares que a Q não toca).

## 10. Depois da junção (orquestrador)
- `NOTCH2.md`: tirar "modo barra sobreposto aos apps (não fazer ainda)" de "Ideias em aberto" e pôr a fase no roteiro.
- `docs/refatoracao-modos-notch-dock.md`: §3.1, linha "Reserva de espaço" ("Dock · Neko: se `dock.reservarNeko`, altura do dock, fixa"; Completo: "se `dock.reservar`", com ou sem a barra conforme a 2.2); §10, tirar "modo barra sobreposto com reserva configurável" do "Fora de escopo".
- `LOG.md`: como desfazer = `git checkout 658c41c --` nos arquivos da 3.1/3.2 e `npm run build`. A chave `dock.reservarNeko` que sobrar no `config.json` é inofensiva.
