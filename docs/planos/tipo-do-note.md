# Tipo do note: pacotes Jogos e Trabalho

> **Estado (01/01/2027): parcial.** Na main: partes 1 e 2. Faltam Linux (3) e instalador (4). Registro do que entrar: `docs/feito.md`.

> Base: main em `c3b801b`. `[V]` = conferido no código; `[S]` = suposição, a executora confere antes de usar. Números de linha são âncora de leitura: se mudou, vale o nome da função.
> Nada foi rodado nem alterado para escrever este plano.

## 1. Objetivo e o que fica de fora

**Objetivo.** Dizer ao notch para que o note serve. Dois pacotes independentes, **Jogos** e **Trabalho**, os dois ligados por padrão. Pacote desligado não carrega e não mostra a parte dele. Os dois desligados = note "normal".

**A ideia que economiza código.** O pacote é uma camada **por cima das capacidades**: desligado, as capacidades dele valem `false`. Módulos, interface, atalho, cartão e celular já obedecem às capacidades. A chave `modulos` nunca é tocada, então religar devolve cada módulo como estava.

| Pacote | Capacidades que ele segura | O que some |
| :--- | :--- | :--- |
| Jogos | `gameMode`, `fps` | Modo Jogo (aba Controle, menu rápido, menu do dock, busca, configuração, Ctrl+Alt+J), chip de FPS, sessão ETW, resumo da partida, "Vai jogar?" e a vigia dele, "Modo Jogo ligado" nos perfis automáticos, bloco do Modo Jogo no celular |
| Trabalho | `work`, `docker`, `vpn` | Aba Trabalho, VPNs (lista, pílulas, cadeado, aviso de queda), Docker, aviso de reunião |

**Nunca desligam, com qualquer combinação:** sumir em tela cheia, sono em jogo, pausa da captura com anti-cheat, lista de processos protegidos.

**Decisões pequenas já tomadas**
- **Modo Jogo ativo ao desligar Jogos:** o notch sai do Modo Jogo sozinho, pelo mesmo caminho do botão (`modo-normal.ps1`: apaga a marca e volta a Avell para Balance; não fecha nem reabre app).
- **Script do Modo Jogo rodando nesse instante:** o host não desliga o pacote; a chave volta na tela. É só tentar de novo ao terminar.
- **Modo Jogo ligado por fora** (script na mão, com Jogos desligado): continua valendo, com todas as proteções, e o botão de **sair** aparece. Ligar é recusado.
- **Trabalho desligado não desconecta VPN nenhuma.** Só para de ler e de mostrar.
- **Tailscale não entra em Trabalho:** é o caminho do celular.
- **Agenda, calendário e "Entrar na call" da Agenda continuam.** Só o aviso de 10 e 2 min some; o valor de "Avisar reuniões" fica salvo.
- **Global:** não entra em Perfis nem no arquivo de levar ajustes (descreve a máquina).
- **Celular:** mostra de acordo, mas não muda os pacotes.

**Fora:** perfil "normal/jogo/trabalho" pronto, pacote para outras áreas, trocar sozinho por horário ou lugar, desinstalar algo, perguntar no instalador do Linux, mudar pela API ou pelo celular.

## 2. Divisão em partes

Quatro partes com arquivos exclusivos: podem rodar em paralelo. Juntar na ordem 1, 2, 3, 4. Só a parte 1 toca `notch2/host`. `notch2/CONTRATOS.md` é o único arquivo dividido, por seção.

| Parte | Tamanho | Depende de |
| :--- | :--- | :--- |
| Tipo do note › Pacotes no host (parte 1 de 4) | M | nada |
| Tipo do note › Interface e celular (parte 2 de 4) | M | só do contrato (§3) |
| Tipo do note › Linux (parte 3 de 4) | P | só do contrato |
| Tipo do note › Instalador (parte 4 de 4) | M | só da chave do config |

**Regras para todas:** não rodar `npm ci`, `npm run build` nem preview (é do orquestrador); não editar `LOG.md`, `NOTCH2.md`, `CLAUDE.md` nem `README.md`; manter o fim de linha e o BOM de cada arquivo.

## 3. Contratos

**`config.json`** (seção `notch`):
```json
"pacotes": { "jogos": true, "trabalho": true }
```
- Chave ausente, seção ausente ou valor que não é booleano = **ligado**. Atualizar não muda nada para quem já usa.

**Host ↔ interface:** campo novo `packs: { games: boolean, work: boolean }` em `notchConfig` (H→U) e `notchConfigSave` (U→H).
- `notchConfigSave` sem `packs`, ou com valor inválido: mantém o salvo.
- Nenhuma mensagem nova e nenhuma capacidade nova. Quando um pacote muda, o host reenvia `capabilities`.
- `gameMode { on: true }` com Jogos desligado é ignorado; `{ on: false }` sempre vale. `vpn*`, `docker*` e mensagens do Trabalho são ignoradas com Trabalho desligado.

**API e celular**
- `game.on`, e `game.toggle` quando ligaria, respondem `modulo` com Jogos desligado. `game.off` continua.
- Atalhos do celular com `game.on` param com `modulo` (o caminho já existe `[V]`).
- `state.get` ganha `podeJogar: boolean` (capacidade `gameMode`). A ponte entrega `pc.canGame`; ausente = `true`. É preciso porque a tela de comandos do celular (`control.tsx`) não recebe capacidades.
- Espelho: `packs` entra em `SETTINGS_KEEP` (leitura). Fica **fora** de `SETTINGS_KEYS` do `relay.js`, de `PHONE_SETTINGS_KEYS` da interface e de `$PHONE_SETTINGS_KEYS` do host.

**Instalador:** `NOTCH_OPCAO_JOGOS` e `NOTCH_OPCAO_TRABALHO` = `sim` ou `nao`. Ausente ou inválido = ligado. Só valem na primeira instalação.

---

## 4. Tipo do note › Pacotes no host (parte 1 de 4)

**Arquivos exclusivos** (em `notch2/host/`): `settings-extra.ps1`, `settings.ps1`, `capabilities.ps1`, `modules.ps1`, `device.ps1`, `fps.ps1`, `vpn.ps1`, `api.ps1`, `settings-transfer.ps1`; em `testes/`: `pacotes.test.ps1` (novo), `capacidades-modulos.test.ps1`, `perfis.test.ps1`, `levar-ajustes.test.ps1`, `api.test.ps1`, `vpn.test.ps1`. `CONTRATOS.md` §2.2, §5, §5.3, §6, §7 (inclui o `state.get`).

**Não mexer:** `game-key.ps1`, `game-ask.ps1`, `game.ps1`, `profiles*.ps1`, `phone-settings.ps1`, `watchers.cs`, `screen-share.ps1`, `input-share.ps1`, `notch2.ps1`, qualquer coisa de anti-cheat. Já obedecem à capacidade ou não podem depender do pacote.

**Passos**

1. **`settings-extra.ps1`**, junto de `$MODULE_KEYS`/`$MODULE_UI` (l.197) e dos três conversores de módulos:
   - `$PACK_KEYS = 'jogos', 'trabalho'` e `$PACK_UI = @{ jogos = 'games'; trabalho = 'work' }`.
   - `ConvertTo-PackSettings $raw`, `ConvertFrom-UiPacks $msg $kept`, `ConvertTo-UiPacks $packs`, no mesmo molde dos módulos, com `ConvertTo-ExtraBool … $true`.
2. **`settings.ps1`**, ao lado da linha de `modulos`:
   - `Get-NotchSettings` (l.77): `pacotes = ConvertTo-PackSettings (Get-ExtraProp $cfg 'pacotes')`.
   - `Send-NotchSettings` (l.142): `packs`.
   - `ConvertFrom-UiNotchSettings` (l.234): `pacotes = ConvertFrom-UiPacks $msg $kept.pacotes`.
   - `Save-NotchSettings` (l.250): depois do `ConvertFrom-UiNotchSettings`, se `jogos` ia de ligado para desligado e `Test-Running $script:gameProc`, manter `$next.pacotes.jogos = $true` e logar `Pacote Jogos: Modo Jogo mudando agora, continua ligado`.
   - `Use-NotchSettings`: `Sync-NotchPacks` na linha imediatamente antes de `Sync-NotchModules` (l.185).
3. **`capabilities.ps1`**:
   - `$PACK_CAPABILITY = @{ gameMode = 'jogos'; fps = 'jogos'; docker = 'trabalho'; work = 'trabalho'; vpn = 'trabalho' }`.
   - `Test-PackOn([string]$key)`: lê `$script:notchSettings.pacotes`; sem ajustes lidos = `$true`.
   - Em `Get-OneCapability` (l.123), **primeira linha, antes do cache**: capacidade de pacote desligado devolve `$false` **sem gravar em `$script:capsCache`**. Assim religar devolve na hora o que já foi detectado.
4. **`modules.ps1`**:
   - `Test-ModuleBlocked` (l.42): também barra `$type -clike 'vpn*'` quando `-not (Test-Capability 'vpn')`.
   - `Sync-NotchPacks` (nova). A primeira chamada só guarda o estado em `$script:packsApplied` e sai. Sem mudança, sai. Com mudança:
     - Jogos ligado → desligado e `$GAME_FLAG` existe: `Invoke-DeviceAction` com `{ type = 'gameMode'; on = $false }`, uma vez.
     - Jogos mudou: `Sync-GameKey` e `Sync-GameAsk` (com `Get-Command`, como os vizinhos do `Use-NotchSettings`).
     - Trabalho desligou: `Stop-Vpn`. Trabalho ligou e `$script:uiReady`: `$script:vpnCountStale = $true` e `Start-VpnDropWatch`.
     - No fim, `Send-Capabilities` se `$script:uiReady`.
   - Docker e Trabalho param e voltam sozinhos pelo `Sync-NotchModules` logo depois, porque `Test-ModuleOn` consulta a capacidade `[V]`.
5. **`device.ps1`**, caso `'gameMode'` (l.465): `if ($msg.on -and -not (Test-Capability 'gameMode')) { return }` antes de tudo. `on = $false` nunca é barrado.
6. **`fps.ps1`**: `Test-PackOn 'jogos'` na conta do `$live` em `Update-FpsNeed` (l.53) e no começo de `Start-FpsMeter` (l.32, devolve `$false`), com guarda `Get-Command Test-PackOn` para os testes que carregam só este arquivo. **`Start-GameRun` continua marcando `$script:fsGame = $true` antes de chamar o medidor:** o sono e a tela cheia dependem disso.
7. **`vpn.ps1`**: sem a capacidade `vpn`, `Get-VpnActiveCount` (l.753) devolve `@{ count = 0; labels = @() }` sem ler nada, e `Start-VpnDropWatch` (l.855) sai cedo. Isso apaga o cadeado do dock, o aviso de VPN do Modo Jogo, "VPN caiu" e o número no celular.
8. **`api.ps1`**:
   - `Get-ApiContext` (l.377, bloco `game.*`): `$ctx.gameOff = -not (Test-Capability 'gameMode')`.
   - `game.on`, e `game.toggle` com `-not $ctx.gameOn`: `New-ApiRefusal 'modulo'` se `$ctx.gameOff`.
   - `Read-ApiState`: `podeJogar = [bool](Test-Capability 'gameMode')`.
9. **`settings-transfer.ps1`**:
   - `'pacotes'` em `$SETTINGS_FILE_NEVER` (l.36). O teste que cobra decisão para toda chave nova falha sem isso.
   - Lista `moduleOff` da importação (l.289): não incluir módulo que só falta porque o **pacote** está desligado. Senão a tela diria "não existe neste PC", o que é mentira. O valor do módulo já é importado do mesmo jeito.

**Cuidado do PowerShell 5.1:** calcular os booleanos antes e pôr a variável na tabela (nada de `$(if …)` sem valor em `@{}`).

**Testes da executora**
- `pacotes.test.ps1` (modelo: o começo de `capacidades-modulos.test.ps1`, com funções falsas):
  - ausente, `null`, `"não"`, `1` e `[]` = ligado; só `false` desliga; `notchConfigSave` sem `packs` mantém o salvo;
  - Jogos off: `gameMode` e `fps` falsos; Trabalho off: `work`, `docker` e `vpn` falsos; religar devolve o valor detectado sem rodar o detector de novo;
  - `modulos.docker = false` e `modulos.trabalho = true` iguais depois de desligar e religar;
  - mensagens `vpnWatch`, `vpnConnect`, docker e work barradas com Trabalho off e aceitas com ele ligado;
  - desligar Jogos com a marca chama o script normal uma vez; sem a marca, nenhuma; na abertura do host, nenhuma; com o script rodando, o pacote fica ligado;
  - `gameMode on` recusado e `off` aceito com Jogos off;
  - `Start-GameRun` com Jogos off: `fsGame` verdadeiro e nenhum `FpsMeter` criado;
  - `Test-AnticheatBlock` e a lista de protegidos iguais com os dois pacotes desligados.
- Ajustes: `api` (`modulo`, `podeJogar`), `perfis` (trocar de perfil não mexe em `pacotes`), `levar-ajustes` (`pacotes` fora do arquivo; docker sem motivo falso), `vpn` (contagem 0 sem ler placas).
- Config mínimo `{ "notch": { "pacotes": { "jogos": false } } }` lê igual a config inexistente em todo o resto. Cobre o config escrito pelo instalador.
- Rodar: parser dos `.ps1`, todos os `*.test.ps1` da área (mais `modo-jogo-*`, `celular-ajustes`, `config-rapidas`), `host-lint.ps1`, `cs-bundle.test.ps1`.

---

## 5. Tipo do note › Interface e celular (parte 2 de 4)

**Arquivos exclusivos**
- `notch2/ui/src/lib/`: `settings.ts`, `modules.ts`, `settings-pages.ts`, `settings-index.ts`.
- `notch2/ui/src/components/`: `settings-general.tsx`, `settings-modules.tsx`, `settings-items.tsx`, `settings-profile-auto.tsx`, `settings-shortcuts.tsx`, `notch.tsx`, `quick-menu.tsx`, `device-panel.tsx`.
- `notch2/ui/src/phone/`: `remote-settings-pages.tsx`, `control.tsx`, `control-logic.ts`. `notch2/ui/src/contracts/files.ts` (tipo do `state.get`).
- `notch2/phone/`: `mirror.js`, `actions.js`, `testes/espelho.test.js`, `testes/acoes.test.js`.
- `notch2/ui/tools/`: `scenes/tipo-do-note.mjs` e `testes/tipo-do-note.test.mjs` (novos), `testes/ajustes.test.mjs`, `testes/phone.test.mjs`, `scenes/ajustes-arrumar.mjs`.
- `CONTRATOS.md` §9.

**Passos**

1. **`lib/settings.ts`**: `PackId = 'games' | 'work'`, `PackSettings`, campo `packs` logo depois de `modules` em `NotchSettings`, no padrão (os dois `true`), no `Raw…` e na normalização (`!== false`).
2. **`lib/modules.ts`**: campo opcional `pack?: PackId` em `docker` e `work`, e uma função `missingReason(info, packs)`. Com o pacote desligado: `o pacote Trabalho está desligado (Ajustes › Geral)`; senão, o `missing` de hoje. Usar em `settings-modules.tsx` (l.42) e no `ModulesPage` do celular (l.186). A chave do módulo fica travada, sem mudar o valor salvo.
3. **`settings-general.tsx`**, cartão da esquerda, depois de "Painel":
   - `Field` "Uso do note", `settingId="general.packs"`, com duas pílulas independentes `role="switch"`: **Jogos** e **Trabalho** (marcadas = ligadas).
   - Dica de Jogos: `Desligado: somem o Modo Jogo, o FPS e a pergunta ao abrir a FACEIT. Em tela cheia o notch continua sumindo.`
   - Dica de Trabalho: `Desligado: somem a aba Trabalho, as VPNs, o Docker e o aviso de reunião. A agenda continua.`
   - O parágrafo "Passar: … Clicar: …" vira a dica (`title`) da linha Painel, para caber no tamanho G sem rolar.
   - "Avisar reuniões" só aparece com `settings.packs.work`.
4. **`settings-pages.ts` e `settings-index.ts`**: `general.packs` depois de `general.openPanel`, com palavras de busca `jogos trabalho tipo do note pacote modo jogo vpn docker fps desligar office`. `general.meetings` ganha `fallback: 'general.packs'`.
5. **`notch.tsx`**:
   - l.428: aviso de reunião com `settings.meetingAlerts && settings.packs.work && active.agenda`.
   - Largura do menu rápido (l.652): usar `canGame || game` (calcular depois de `useGameMode()`). O `useGameAsk(canGame && !game)` não muda.
6. **Saída do Modo Jogo ligado por fora**: `quick-menu.tsx` (l.35-38) mostra o item com `canGame || game`; `device-panel.tsx` (l.197) com `canGame || c?.gameMode?.on`.
7. **`settings-items.tsx`** (`lockText`, l.60, usado em l.368 e l.400): com Jogos desligado, o cadeado do FPS diz `FPS: o pacote Jogos está desligado (Ajustes › Geral)`.
8. **`settings-profile-auto.tsx`** (l.71): esconder "Modo Jogo ligado" sem `useCan('gameMode')`. Não mexer em `when.game`, que continua salvo e volta ao religar.
9. **`settings-shortcuts.tsx`** (l.235): sem a capacidade `gameMode`, não oferecer `game.on` nem `game.off` em "adicionar passo". Passo que já existe fica.
10. **Celular**:
    - `mirror.js` l.38: `'packs'` em `SETTINGS_KEEP`.
    - `actions.js` `normalizePcState`: `canGame: r.podeJogar !== false`. `control-logic.ts`: `canGame: r.canGame !== false`.
    - `control.tsx`: a seção "Modo Jogo" some com `pc?.canGame === false && !gameMode`. Ligado por fora, mostra só o botão de desligar.
    - `remote-settings-pages.tsx` `GeneralPage`: "Avisar reuniões" some com `settings.packs.work === false`.

**Testes da executora**
- `npx tsc -b --noEmit`, `npm run lint`, `node --test` dos testes tocados.
- `tipo-do-note.test.mjs`: normalização; `missingReason` nos dois casos; `activeModules` não altera `settings.modules`; busca por "vpn" e "modo jogo" acha `general.packs`; `packs` fora de `PHONE_SETTINGS_KEYS` e dentro de `SETTINGS_KEEP`.
- Ajustar os testes com lista fechada: `ajustes.test.mjs` l.197 (chaves) e l.216 (linhas de Geral), `acoes.test.js` l.380 e l.450, `phone.test.mjs` l.808-828, `SETTINGS_KEYS` de `ajustes-arrumar.mjs` l.111.
- Cena `tipo-do-note.mjs`, `PREVIEW_SLOT=330`, só escrita pela executora. Cobre: Geral nos tamanhos M e G, temas claro e escuro, com os quatro estados; clique salva só `packs`; com as capacidades falsas somem o bloco do Modo Jogo, as VPNs, o Docker e a linha de reunião. O preview não tem host: a cena manda `capabilities` com os valores falsos junto com `notchConfig`.

---

## 6. Tipo do note › Linux (parte 3 de 4)

**O que existe lá `[V]`:** `gameMode` e `vpn` são verdadeiras; `fps`, `docker` e `work` já são falsas. Então os pacotes mexem só em Modo Jogo, VPNs e aviso de reunião (este é da interface).

**Arquivos exclusivos:** `notch2/linux/settings.js`, `capabilities.js`, `main.js`, `testes/pacotes.test.js` (novo). `CONTRATOS.md` §8.

**Passos**
1. `settings.js`: `packOn(notch, id)` no molde de `moduleEnabled` (l.75). O Linux guarda a mensagem em inglês, então lê `notch.packs.games`.
2. `capabilities.js`: `buildCapabilities({ …, packs = { games: true, work: true } })`, com `gameMode: packs.games` (l.84) e `vpn: packs.work` (l.69). O padrão mantém os testes atuais valendo.
3. `main.js`:
   - `sendCapabilities` (l.380) passa os pacotes de `currentNotch()`. Manter `canHibernate,` antes de `dockWindow:`, porque `energia.test.js` l.271 confere esse trecho por expressão regular.
   - `notchConfigSave` (l.530): comparar os pacotes antes e depois. Mudou: reenviar capacidades. Jogos desligou: `game.set(false)`. Trabalho desligou: parar a lista com a mesma mensagem que a tela manda ao fechar.
   - `onUiMessage`: ignorar `gameMode` com `on: true` sem Jogos e `vpn*` sem Trabalho (l.485 e l.519).
   - l.666 (status do dock): contagem 0 sem Trabalho. `createGame` (l.670): sem `vpn.sendGameNotice()` sem Trabalho.

**Testes da executora:** `node --test` na pasta `linux/testes`. `pacotes.test.js`: ausente e lixo = ligado, capacidades nos quatro estados, mensagens ignoradas.

---

## 7. Tipo do note › Instalador (parte 4 de 4)

**Arquivos exclusivos:** `scripts/notch.ps1`, `scripts/notch-pacote.ps1`, `scripts/instalar.ps1` (só comentário), `scripts/janela/janela.xaml`, `scripts/janela/janela.cs`, `scripts/testes/instalador-opcoes.test.ps1`, `scripts/testes/janela.test.ps1`, `scripts/testes/janela-instalador-falso.ps1`, `notch2/INSTALAR.md`. `CONTRATOS.md` §10.

**Regra única:** só pergunta e só grava na **primeira instalação**, que é quando faltam os três: `instalacao.json`, `config.json` (ambos em `$DADOS`) e o `notch-config.json` antigo na raiz do clone. O terceiro importa porque o host copia esse arquivo quando não há `config.json`; criar um por cima perderia ajustes.

**Passos**
1. `notch-pacote.ps1`, perto de `Get-InstallChoice` (l.711): função `Get-PackChoice([string]$nome)`, que lê a variável de ambiente e devolve `$true`, `$false` ou `$null`.
2. `notch.ps1`: `Step-Packs`, chamada logo depois de `Step-Claude` no pacote (`Invoke-InstalarPacote`, l.875) e no clone (`Invoke-Instalar`, l.957). Tem que ser antes de `Write-InstallInfo` (que cria o `instalacao.json`) e de `Open-Notch`.
   - Não é a primeira instalação: sai calada, mesmo com as variáveis definidas.
   - Com a variável, usa ela. Sem ela, `Read-YesNo` com padrão `$true`: `Vai jogar neste note? (Modo Jogo, FPS)` e `Vai trabalhar neste note? (tickets, VPN, Docker, aviso de reunião)`. Com `-Sim` ou sem terminal, `Read-YesNo` já devolve o padrão `[V]`.
   - Só grava se alguma resposta for "não": `{ "notch": { "pacotes": { … } } }` com `Write-JsonFile` (l.425, UTF-8 sem BOM).
   - `Write-Step` sem o segundo parâmetro, para não criar um passo que a janela não conhece.
   - Não entra em `opcoes` do `instalacao.json`: a verdade é o `config.json`.
3. Atualizar o comentário do cabeçalho de `notch.ps1` (l.22-24), de `notch-pacote.ps1` (l.686) e de `instalar.ps1`. **`instalar.ps1` é só ASCII e sem BOM.**
4. `janela.xaml`, Tela1, Row 2 (depois de `DicaClaude`): bloco `BlocoUso`, oculto por padrão, com o texto `Este note é para` e as caixas `OpJogos` ("Jogos") e `OpTrabalho` ("Trabalho") lado a lado, estilo `Opcao`, marcadas.
5. `janela.cs`:
   - Nomes novos na lista obrigatória (l.527).
   - `MachineState`: `FirstInstall`, pela mesma regra dos arquivos. `FillScreen1` (l.585) mostra o bloco só com ela.
   - `StartInstall` (l.719): passar as duas variáveis **só** na primeira instalação.
   - Resultado de teste (l.1137): incluir `jogos` e `trabalho`.
6. `INSTALAR.md`: uma frase sobre a pergunta e onde mudar depois (Ajustes › Geral).

**Testes da executora** (tudo em pasta temporária, com `NOTCH_DATA_DIR`)
- `-Sim` sem variáveis: nenhum `config.json` criado.
- Primeira instalação com `nao`/`sim`: grava só `pacotes`, sem BOM. Valor inválido = ligado.
- Atualização e reinstalação com as variáveis definidas: `config.json` idêntico byte a byte.
- `notch-config.json` antigo no clone: não cria `config.json`.
- Janela com e sem `instalacao.json`: bloco visível ou não, variáveis passadas ou não.
- Parser dos `.ps1`, teste de ASCII do `instalar.ps1`, `instalador-opcoes.test.ps1`, `janela.test.ps1`.

---

## 8. Junção e roteiro do teste real (orquestrador)

1. Juntar 1, 2, 3, 4. Build, lint, todos os testes, cenas `tipo-do-note` (slot 330), `ajustes-cabe` e `ajustes-arrumar`. Avisar antes do teste visual.
2. **Nada mudou:** abrir o notch atualizado; tudo igual e os dois ligados em Ajustes › Geral.
3. **Trabalho:** em Módulos, desligar Docker. Em Geral, desligar Trabalho: somem a aba, as VPNs, o Docker e a linha de reunião; a Agenda fica. Uma VPN conectada continua conectada. Religar: a aba volta e o Docker continua desligado.
4. **Jogos com o Modo Jogo ligado:** desligar o pacote. O Modo Jogo sai sozinho e a Avell volta para Balance. **Avisar antes:** o painel da Avell abre na tela.
5. **Jogos desligado:** Ctrl+Alt+J não faz nada, abrir a FACEIT não pergunta, sem FPS. Vídeo em tela cheia ainda esconde o notch.
6. **Celular:** sem bloco do Modo Jogo nos comandos e no notch espelhado; "Avisar reuniões" some com Trabalho desligado.
7. **Trocar de perfil** com um pacote desligado: o pacote não muda.
8. **Instalador em janela** numa pasta de teste: bloco aparece na primeira instalação e some na segunda.

## 9. Riscos

- **Proteção desligada por engano.** Tela cheia, sono e anti-cheat não podem consultar `Test-PackOn`. O teste com os dois pacotes desligados cobre; na junção, conferir `git grep Test-PackOn` só em `capabilities.ps1`, `fps.ps1` e `modules.ps1`.
- **Cache de capacidade sujo.** Se o `false` do pacote entrar no cache, religar só funciona reiniciando. Há teste.
- **Sair do Modo Jogo mexe na Avell** por automação de tela, igual ao botão. Acontece uma vez, na hora do clique, nunca na abertura do host.
- **Config só com `pacotes`.** `Resolve-LegacyLayout` com o resto vazio devolve notch + faixa, com os padrões `[V]` na leitura; o teste da parte 1 confirma que fica igual a config inexistente.
- **Altura.** Geral no tamanho G e a janela do instalador (440 px) com o bloco novo e os avisos de admin e de clone juntos `[S]`. Se não couber na janela, aumentar a altura dela; não cortar texto.
- **Testes antigos que carregam só um arquivo do host** podem não ter `Test-PackOn` `[S]`: por isso a guarda em `fps.ps1`.
- **Ponte antiga com interface nova** (ou o contrário) no celular: campo ausente = pode jogar. O host ainda recusa com `modulo`.

## 10. Perguntas para o Gustavo

Nenhuma trava o trabalho. Vou com o rótulo **"Uso do note"**, com as pílulas **Jogos** e **Trabalho**; se ele preferir outro nome, é trocar um texto.
