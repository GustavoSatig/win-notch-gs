# Jogo › Modo Jogo abre Steam e FACEIT ao ligar (plano)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (21/12/2026, Opus, só leitura), sobre a `main` em `23f6ea8`. Código de âncora: **MJ** (MJ1 = parte 1, MJ2 = parte 2). Para falar com o Gustavo: "Jogo › Modo Jogo abre apps ao ligar (parte X de 2)".
> Origem: `docs/ideias-para-depois.md` §6 e a ideia "Modo Jogo abrir apps". Só Windows. Linux, celular (a config) e API local ficam de fora.
> **[V]** = conferido no código ou no Avell; **[S]** = suposição a conferir.
> Perguntas do §10: valem as recomendações (o Gustavo aprovou seguir pela recomendação dos planos em 21/12).

## 1. O que foi investigado (só leitura)

**Como o Modo Jogo liga hoje**
- [V] Todas as entradas chegam ao mesmo lugar: botão do notch (`device-panel.tsx`), menu rápido (`quick-menu-card.tsx`), launcher (`use-launcher-commands.ts`), celular (`phone-mirror.ps1`, `gameMode` com confirmação), API local e Atalhos (`api.ps1` › `game.on` vira a mensagem `gameMode`). Todas mandam `{ type: 'gameMode', on }` para `Invoke-DeviceAction` (`notch2/host/device.ps1`, ~l. 427). Esse trecho roda `Start-NoteScript 'modo-jogo.ps1'` (conhost headless + PS 5.1) e guarda o processo em `$script:gameProc`. Enquanto ele roda, `controls.gameMode.busy = true`.
- [V] `scripts/modo-jogo.ps1` lê `%LOCALAPPDATA%\gustavo-notch\config.json › modoJogo` e faz, nesta ordem: (1) fecha `fecharApps`, (2) encerra `encerrarSegundoPlano`, (3) desliga o WSL, (4) cria `modo-jogo.ativo` e (5) põe a Avell em Turbo pelo `avell-modo.ps1`, chamado **síncrono** com UI Automation e clique por coordenada. Já existe o `-Simular`, que só escreve o que faria e não cria a marca.
- [V] `scripts/modo-normal.ps1` apaga a marca e volta a Avell para Balance. Não reabre nada.
- [V] A config é editada na **engrenagem do botão Modo Jogo** (aba Controle › `SplitButton` "Configurar o Modo Jogo" › `ui/src/components/game-config.tsx`), não nos Ajustes. Host: `notch2/host/game.ps1` (`Send-GameConfig` e `Save-GameConfig`). **`Save-GameConfig` regrava a seção `modoJogo` inteira**: um campo novo que não estiver no `[ordered]@{}` dele some no próximo salvamento.
- [V] O celular não vê essa tela: `remote.ts` tem `gameConfig: 'drop'` e `gameConfigSave: 'drop'`.
- [V] No Linux (`notch2/linux/game.js`), `gameConfig` devolve uma forma fixa (listas vazias, `hasAvell: false`) e `gameConfigSave` não grava nada.

**Como o notch abre apps**
- [V] Aba Apps, dock, celular e Atalhos (`app.open`) abrem **só AppID da lista do Iniciar** (`Get-StartApps`, guardada em `$script:startAppIds` pelo `Update-StartApps` em `apps.ps1`), com `explorer.exe "shell:AppsFolder\<AppID>"` (`Invoke-AppsAction appLaunch`, `$script:REMOTE_LAUNCHER`).
- [V] Para saber o .exe de um app do Iniciar existe `[Notch2.Dock.Identity]::StartAppTarget(id)` (`dock.cs`, ~3 ms, devolve `[exe em minúsculas, AUMID]`). O `dock.cs` está no `cs-bundle`.
- [V] AppIDs no Avell (`Get-StartApps`):
  - `Steam` = `{7C5A40EF-…}\Steam\steam.exe`
  - `FACEIT` = `com.faceit.desktop` (atalho → `%LOCALAPPDATA%\FACEIT\FACEIT-launcher.exe`, assinado pela ESL Gaming; o app de verdade é `app-1.0.0.7544\FACEIT.exe`)
  - **`FACEIT AC` = `{6D809377-…}\FACEIT AC\faceitclient.exe` (o anti-cheat)**
  - `Gamers Club Anti-Cheat` = `{7C5A40EF-…}\Gamers Club Anti-Cheat\GCAC.exe`
  - `Counter-Strike 2` = `steam://rungameid/730`
- [V] O serviço `FACEITService` fica parado, em Manual. Os Atalhos não deixam `app.open` depois de `game.on` (`afterGame = $false`).
- [V] Regra do celular: os nomes `faceit*`, `gcac*`, `emac*` etc. **nunca recebem OpenProcess** (`$REMOTE_SKIP_NAMES` em `remote-apps.ps1`). `Get-Process -Name` só enumera e não abre handle. Ler `.Path` abre.
- [S] O processo do app da FACEIT aberto se chama `FACEIT` (vem de `FACEIT.exe`). Conferir no teste real.
- [S] Rodar `steam.exe` com a Steam já aberta traz a janela da Steam para frente. Rodar o launcher da FACEIT com ela aberta só foca a janela (app Electron de instância única). Por isso vale pular o que já está aberto.

## 2. Decisões

1. **Quem abre é o `scripts/modo-jogo.ps1`, num passo 6 novo, depois do Turbo da Avell.** O Turbo clica por coordenada no app da Avell, e um app abrindo antes roubaria a frente e estragaria o clique. Como todas as entradas passam pelo script, a lista vale para o botão, o menu, o launcher, o celular, a API e os Atalhos sem mexer em cada uma. Criar só o `modo-jogo.ativo` à mão (o jeito de testar) **não abre nada**.
2. **O host valida ao salvar e o script valida de novo ao rodar.** Só entram AppIDs da lista do Iniciar e nunca um anti-cheat. Nada de caminho solto: o script confere cada AppID contra o `Get-StartApps` na hora. Se o `Get-StartApps` falhar, não abre nada e loga.
3. **"Só se não estiver aberto"**: o host calcula ao salvar os **nomes de processo** de cada app (`processos`). O script pula o app se algum desses nomes estiver rodando, só por `Get-Process -Name`, sem abrir handle. Lista vazia (app da Store, `steam://`) = abre sempre (a ativação só foca).
4. **Anti-cheat nunca entra** (o anti-cheat só liga pelo app da FACEIT). A lista de bloqueio fica no host e no script, com teste que confere as duas iguais pela AST. Nada de iniciar serviço ou driver.
5. **Até 6 apps**, abertos na ordem da lista, com 1,5 s entre um e outro.
6. **Config nasce vazia** ("sistema novo nasce limpo"). A tela mostra **sugestões de um clique**: Steam, FACEIT e CS2, se estiverem no Iniciar.
7. **CS2 pode entrar**, com aviso: "Abrir o CS2 por aqui joga sem o anti-cheat da FACEIT; para FACEIT, abra pelo app dela."
8. **A tela fica na engrenagem do Modo Jogo**. O cartão "Fechar ao jogar" ganha duas abas: "Fechar ao jogar" e "Abrir ao ligar".
9. **Modo Normal não fecha o que foi aberto.**
10. **Fora desta fase:** Linux (a seção some sem `canOpenApps`), editar a lista pelo celular, Central configurável, Atalhos com `app.open` depois de `game.on`, e qualquer ação no CS2 ou no anti-cheat.

## 3. Divisão

| Parte | Tamanho | Toca o host? | O que entrega |
|---|---|---|---|
| **MJ1 › parte 1 de 2: host e script** | M | **Sim** (`game.ps1`) | Config `abrirApps`, validação ao salvar, `gameConfig` com os campos novos, passo 6 no `modo-jogo.ps1` com log |
| **MJ2 › parte 2 de 2: tela "Abrir ao ligar"** | P/M | Não | Abas no cartão, escolha pelo Iniciar, sugestões, avisos, prévia |

- Os arquivos das duas são **exclusivos** (§5 e §6). Podem rodar **em paralelo** com o contrato do §4 fixo. Juntar **MJ1 antes de MJ2**.
- O `CONTRATOS.md` é só da MJ1.
- A MJ1 é de host: uma fase de host por vez.

## 4. Contratos (para o `CONTRATOS.md`)

### Config (`config.json › modoJogo`, campo novo)
```json
"abrirApps": [
  { "id": "{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\Steam\\steam.exe", "nome": "Steam", "processos": ["steam"] },
  { "id": "com.faceit.desktop", "nome": "FACEIT", "processos": ["faceit-launcher", "faceit"] }
]
```
- `id`: AppID do Iniciar, 1 a 300 caracteres, sem caractere de controle. `nome`: o do Iniciar, até 64. `processos`: 0 a 4 nomes, cada um `^[\w .\-]{1,64}$`, em minúsculas e sem `.exe`. Até 6 itens, sem repetir `id`.
- Campo ausente = lista vazia. O `modo-jogo.ps1` aceita só esse formato; item torto sai calado (uma linha no log).

### Host → interface (`gameConfig`, campos novos)
```
openApps:     { id: string; name: string; missing: boolean }[]   // missing = sumiu do Iniciar (mostra "não está no Iniciar"; não abre)
openBlocked:  string[]   // AppIDs do Iniciar que são anti-cheat (a interface não oferece)
canOpenApps:  boolean    // true no Windows com o script do Modo Jogo; ausente/false = a seção não aparece (Linux)
```

### Interface → host (`gameConfigSave`, campo novo)
```
openApps?: string[]   // AppIDs na ordem
```
- `openApps` ausente: o host **mantém** a lista salva.
- Para cada id: (a) texto válido; (b) não bloqueado; (c) está no Iniciar **ou** já estava salvo. Sem repetir, até 6. Os `processos` são recalculados só para ids novos.

### Bloqueio de anti-cheat (`$GAME_OPEN_BLOCK`, igual no host e no script)
- Nomes de processo / folha do AppID (sem `.exe`, `*` vale): `faceitclient`, `faceitservice`, `gcac*`, `emac*`, `vgc*`, `vgtray`, `easyanticheat*`, `beservice*`, `battleye*`.
- Nomes do Iniciar (`-like`, sem diferenciar maiúsculas): `*anti-cheat*`, `*anticheat*`, `faceit ac`.
- **Não** bloquear `faceit*`: isso pegaria o app da FACEIT.

### Log
- `%LOCALAPPDATA%\gustavo-notch\modo-jogo.log`, últimas 200 linhas.
- Linhas: "Modo Jogo: abriu Steam", "Modo Jogo: FACEIT já aberto", "Modo Jogo: <nome> fora do Iniciar", "Modo Jogo: <nome> bloqueado (anti-cheat)", "Modo Jogo: lista do Iniciar não leu, nada aberto". Nunca o caminho.

### Linha da tabela §2 do `CONTRATOS.md`
Atualizar `gameConfig` / `gameConfigSave` ("ajustes do Modo Jogo: apps a fechar e a abrir ao ligar"). Na linha do Linux: "`openApps`/`canOpenApps` ausentes = sem a seção".

## 5. MJ1 › parte 1 de 2: host e script

| Arquivo | Muda |
|---|---|
| `notch2/host/game.ps1` | `$GAME_OPEN_MAX = 6`, `$GAME_OPEN_ID_PATTERN`, `$GAME_OPEN_BLOCK`, `$GAME_OPEN_BLOCK_NAMES`, `$script:GAME_TARGET_READER` (trocável nos testes), `Test-GameOpenBlocked`, `Get-GameOpenProcesses`, `ConvertTo-GameOpenList` (pura); `Send-GameConfig` com `openApps`/`openBlocked`/`canOpenApps`; `Save-GameConfig` grava `abrirApps`; cabeçalho Usa/Expõe |
| `scripts/modo-jogo.ps1` | passo 6 "abrir ao ligar", `$GAME_OPEN_BLOCK` igual, `Get-GameOpenPlan` (pura), `$OPEN_APP` (scriptblock), log, comentário do topo |
| `notch2/host/testes/modo-jogo-apps.test.ps1` (novo, BOM) | testes do host |
| `scripts/testes/modo-jogo.test.ps1` (novo, BOM) | testes do script |
| `notch2/CONTRATOS.md` | §4 acima |

**Passos**
1. `Get-GameOpenProcesses($id)`:
   - Lê `& $script:GAME_TARGET_READER $id`; o padrão é `[Notch2.Dock.Identity]::StartAppTarget($id)`, em `try`; se falhar, devolve `@()`.
   - Do .exe pega o nome sem extensão. Se o nome terminar em `-launcher`, `_launcher`, ` launcher` ou `launcher`, acrescenta também a versão sem o sufixo (`faceit-launcher` → `faceit`).
   - Devolve `@()` se o .exe for genérico (`update`, `explorer`, `cmd`, `powershell`, `rundll32`, `msiexec`, `squirrel`) ou estiver na pasta do Windows, e para AppID `steam://…` ou sem .exe.
2. `Test-GameOpenBlocked($id, $name, $processes)`: confere a folha do AppID (depois do último `\`, sem `.exe`), os `processos` e o nome do Iniciar contra as duas listas.
3. `ConvertTo-GameOpenList($ids, $saved, $startIds, [scriptblock]$procReader)` é pura e aplica as regras do §4. Itens `[ordered]@{ id; nome; processos = @(...) }`. Usar `@()` sempre: lista de 1 item não pode virar escalar no JSON.
4. `Save-GameConfig`: chama `Update-StartApps`; `$open = $null`; se `$msg.openApps` vier, usa `ConvertTo-GameOpenList`, senão mantém a lista salva; põe `abrirApps = @($open)` no `[ordered]@{}` da seção, junto dos campos que já existem. Regra do `host-lint`: variável calculada antes, nada de `$(if …)` dentro da tabela.
5. `Send-GameConfig`: `openApps` a partir de `abrirApps`, com `missing = -not $script:startAppIds.ContainsKey(id)`; `openBlocked` = ids do `$script:startApps` que `Test-GameOpenBlocked` pega (só folha e nome, **sem** chamar o leitor de alvo para os ~200 apps); `canOpenApps = [bool]($SCRIPTS -and (Test-Path (Join-Path $SCRIPTS 'modo-jogo.ps1')))`; chamar `Update-StartApps` antes.
6. `modo-jogo.ps1`, passo 6, **depois** do passo 5 (Avell):
   - Lê `@($config.abrirApps)`. Vazio = não faz nada (nem `Get-StartApps`).
   - `$startIds` vem de `Get-StartApps` (em `try`; se falhar, loga e pula o passo).
   - `$running` = nomes de `Get-Process` em minúsculas (sem `.Path`).
   - `Get-GameOpenPlan($items, $startIds, $running)` devolve, por item, `open`, `skip-running`, `skip-missing`, `skip-blocked` ou `skip-invalid`.
   - Para cada `open`, chama `& $OPEN_APP $id` (= `Start-Process explorer.exe "\"shell:AppsFolder\$id\""`) e espera 1,5 s antes do próximo.
   - Com `-Simular`: escreve `[SIMULACAO] abriria <nome>` e **não** chama o `$OPEN_APP`. Log no `modo-jogo.log` também na simulação, com o prefixo `[SIMULACAO]`.
   - Manter o BOM e o fim de linha do arquivo.
7. `CONTRATOS.md`: §4.

**Testes da executora (nenhum app real abre)**
- `modo-jogo-apps.test.ps1`: dot-source do `game.ps1` com falsos (`Read-NoteConfig`, `Save-NoteConfigSection` gravando numa variável, `Update-StartApps`, `$script:startApps`/`startAppIds`, `Send-ToUi`, `Update-FpsNeed`, `Get-IconKey`, `$HAS_AVELL`, `$SCRIPTS` numa pasta temporária, `$script:GAME_TARGET_READER`). Casos:
  - Steam → `processos ['steam']`; FACEIT (alvo `…\faceit-launcher.exe`) → `['faceit-launcher','faceit']`.
  - `…\FACEIT AC\faceitclient.exe` recusado; `GCAC.exe` recusado; nome "Gamers Club Anti-Cheat" recusado; app "FACEIT" **aceito**.
  - `steam://rungameid/730` aceito com `processos` vazio.
  - Id fora do Iniciar recusado, mas mantido se já estava salvo.
  - Mais de 6 corta; repetido sai; id com `\n` ou com 301 caracteres sai.
  - `openApps` ausente mantém a lista.
  - Salvar não perde `fecharApps`, `avellTurbo` etc., nem campos desconhecidos.
  - JSON do `gameConfig`: `openApps` com 1 item é **lista**; `openBlocked: []` nunca `{}`; `canOpenApps` false sem o script.
  - Leitor de alvo que lança → `processos []` sem derrubar.
- `scripts/testes/modo-jogo.test.ps1`:
  - (a) Extrai `Get-GameOpenPlan` pela AST e testa: aberto pula, fora do Iniciar pula, bloqueado pula mesmo vindo da config editada à mão, item torto pula, ordem mantida.
  - (b) Confere pela AST que `$GAME_OPEN_BLOCK` e `$GAME_OPEN_BLOCK_NAMES` são iguais no script e no `game.ps1`.
  - (c) Roda `powershell.exe -File scripts\modo-jogo.ps1 -Simular` num processo filho com `LOCALAPPDATA` numa pasta temporária e um `config.json` só com `abrirApps` (Steam e um id inexistente). Confere "[SIMULACAO] … Steam" ou "já aberto" e "fora do Iniciar"; confere que **não** criou `modo-jogo.ativo` e que o `modo-jogo.log` temporário tem as linhas.
- Parser e BOM dos arquivos mexidos, `host-lint.ps1`, `cs-bundle.test.ps1`, `api.test.ps1`, `atalhos.test.ps1`, `celular-vigias.test.ps1` e `modos.test.ps1`.
- **Nunca** rodar o `modo-jogo.ps1` sem `-Simular`, nunca com o `LOCALAPPDATA` real, e nunca criar `modo-jogo.ativo`.

## 6. MJ2 › parte 2 de 2: tela "Abrir ao ligar"

| Arquivo | Muda |
|---|---|
| `notch2/ui/src/lib/device.ts` | `GameSettings.openApps?: string[]`; `GameConfig.openApps`, `openBlocked`, `canOpenApps` |
| `notch2/ui/src/lib/game-apps.ts` (novo) | `normalizeGameConfig` (campos ausentes → `[]`/`false`; tira duplicados), `GAME_OPEN_MAX = 6`, `gameOpenSuggestions(startApps, chosen, blocked)` (nomes exatos `Steam`, `FACEIT`, `Counter-Strike 2`), `isCs2(id)` (`steam://rungameid/730`), `pickableApps` (tira escolhidos e bloqueados, A-Z) |
| `notch2/ui/src/hooks/use-game.ts` | normaliza ao receber; o `save` manda `openApps` |
| `notch2/ui/src/components/game-config.tsx` | abas no cartão da esquerda; manda `openApps` em todo save |
| `notch2/ui/src/components/game-open-list.tsx` (novo) | a lista "Abrir ao ligar" e a escolha |
| `notch2/ui/tools/testes/modo-jogo-apps.test.mjs` (novo) | funções puras |
| `notch2/ui/tools/scenes/modo-jogo-apps.mjs` (novo) | prévia, **`PREVIEW_SLOT=156`** |

**Passos**
1. Cartão da esquerda: duas abas no cabeçalho, "Fechar ao jogar · N" e "Abrir ao ligar · N" (estilo das pílulas do notch). Sem `canOpenApps`, só a de hoje, sem abas.
2. "Abrir ao ligar":
   - Lista ordenada dos escolhidos: ícone do Iniciar (`useApps().apps` + `images`), nome, "não está no Iniciar" quando `missing`, subir/descer (`ChevronUp`/`ChevronDown`) e tirar (`X`).
   - Linha "Sugeridos" com as sugestões como pílulas "+ Steam".
   - Botão "Escolher outro app", que abre a lista do Iniciar rolável **sem campo de busca** (igual ao editor de Atalhos). Liga o `appsWatch` enquanto a aba estiver na tela, como em `settings-shortcuts.tsx`.
   - Com 6 escolhidos, a escolha fica desativada com o aviso "Até 6 apps".
3. Avisos discretos no pé do cartão:
   - Sempre: "Abre na ordem, depois do Turbo. O que já estiver aberto fica como está. Anti-cheat não entra: a FACEIT liga o dela quando você clica em jogar."
   - Com o CS2 na lista: "Abrir o CS2 por aqui joga sem o anti-cheat da FACEIT."
4. Cada mudança salva na hora. Todo `save` leva `openApps` com os ids atuais.
5. Claro e escuro legíveis. `Esc` volta da escolha para a lista (e da lista para a tela anterior, como hoje). O card inteiro de cada app é clicável.

**Testes da executora**
- `modo-jogo-apps.test.mjs`: `normalizeGameConfig` com campos ausentes (Linux), `openApps` torto e `canOpenApps` texto; sugestões somem quando já escolhidas, bloqueadas ou fora do Iniciar; `pickableApps` sem bloqueados; limite de 6; `isCs2`.
- Interface: `npm run build`, `npm run lint`, suíte de `tools/testes` e `test:phone`.
- Cena `modo-jogo-apps` (`PREVIEW_SLOT=156`, M e G, Padrão e Floresta, claro e escuro): `modo-jogo-abrir-vazio`, `modo-jogo-abrir-lista`, `modo-jogo-abrir-cs2`, `modo-jogo-abrir-escolher` (sem o "FACEIT AC"), `modo-jogo-abrir-faltando`, `modo-jogo-abrir-cheio`, `modo-jogo-linux` (sem abas), `modo-jogo-fechar` (a aba de hoje igual). Clique em sugestão manda `gameConfigSave` com `openApps`; `Esc` fecha a escolha.

## 7. O que só o Gustavo testa (numa rodada)

1. Reabrir o notch pelo Menu Iniciar.
2. Engrenagem do Modo Jogo › "Abrir ao ligar": as sugestões Steam e FACEIT aparecem; "FACEIT AC" e "Gamers Club Anti-Cheat" **não** aparecem. Pôr Steam e FACEIT.
3. Fechar a Steam e a FACEIT. Ligar o Modo Jogo pelo botão: Turbo, **depois** a Steam e, 1,5 s depois, a FACEIT. Conferir o `modo-jogo.log`, o `FACEITService` parado e o `faceitclient` não subiu.
4. Desligar e ligar de novo com as duas abertas: nada reabre, nenhuma janela vem para frente. Se a FACEIT voltar para frente, anotar o nome real do processo.
5. Repetir pelo celular e por um Atalho com `game.on`.
6. Fluxo real: jogar pela FACEIT com o notch aberto.
7. Modo Normal: nada é fechado.

## 8. Riscos

- **App abrindo enquanto a Avell troca para Turbo**: o passo 6 fica depois do 5, que é síncrono.
- **Nome do processo da FACEIT diferente do esperado:** a FACEIT só é focada de novo (inofensivo).
- **Iniciar desatualizado:** o item vira `missing`, o script loga "fora do Iniciar" e não abre nada solto.
- **Anti-cheat por engano:** bloqueio duplo (host e script). `faceit*` não é bloqueado.
- **Botão "Trocando…" mais longo:** até ~9 s a mais com 6 apps. Aceitável.
- **`Save-GameConfig` regrava a seção:** os testes conferem que nenhum campo some.
- Nada exige admin, sem binário novo nem serviço iniciado, sem handle em processo de anti-cheat. Desfazer = esvaziar a lista na tela ou voltar os arquivos.

## 9. Ordem

MJ1 e MJ2 em paralelo (arquivos separados). Juntar MJ1, depois MJ2. Teste real numa rodada só (§7).

## 10. Perguntas para o Gustavo (valem as recomendações)

1. Lista nasce vazia com sugestões de um clique (Steam, FACEIT, CS2)? **Sim.**
2. O "Gamers Club Anti-Cheat" fica bloqueado como os outros? **Sim.**
3. CS2 pode entrar, com o aviso? **Sim.**
4. O Modo Normal fecha o que o Modo Jogo abriu? **Não.**
5. A config fica na engrenagem do Modo Jogo? **Sim.**
