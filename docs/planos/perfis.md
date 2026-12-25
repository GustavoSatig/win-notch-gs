# Plano: Perfis

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 24/12/2026, base `main` em `acd4f91` (0.9.0). Nenhum arquivo do repo foi alterado e o notch real não foi tocado.
> **[V]** = conferido no código ou medido. **[S]** = suposição, conferir antes de depender.
> `host/` é `notch2/host`; caminhos sem prefixo são de `notch2/ui/src`. Slots de prévia: **210 a 214** (o maior achado é o 194).
> Lidos: `CLAUDE.md`, `executor.md`, `notch-e-dock-juntos.md`, `notch-mais-vivo.md` (só o começo), `quadro.md` e `retomada.md` (partes), `CONTRATOS.md` §3.1, §5 e §8 (partes). `NOTCH2.md` não foi lido inteiro.

## 0. As fases

| # | Fase | Tam. | Host? | Depende de | Arquivos |
|---|---|---|---|---|---|
| 1 | Perfis › Guardar e trocar (parte 1 de 5): **juntada em 24/12** | M | **sim** | nada | `host/`: **novos** `profiles.ps1`, `profiles-auto.ps1` e `settings-transfer.ps1` (os dois últimos vazios); `config.ps1`, `settings.ps1`, `monitors.ps1`, `capabilities.ps1`, `notch2.ps1`; `linux/capabilities.js`; `CONTRATOS.md`; testes |
| 2 | Perfis › A tela e a busca (parte 2 de 5): **juntada em 24/12** | M | não | contratos do §2 | `contracts/messages.ts`, `lib/{profiles,settings,capabilities,remote,launcher,settings-pages,settings-index}.ts`, `components/{settings-view,settings-items,launcher-results,apps-tab,panel-view,notch}.tsx`, `use-launcher-commands.ts`; **novos** no §4 |
| 3 | Perfis › Trocar sozinho (parte 3 de 5): **juntada em 24/12** | M | **sim** | 1 e 2 na main | `host/profiles-auto.ps1`, `host/watchers.cs`, `components/settings-profile-auto.tsx`, `hooks/use-profile-auto.ts`, testes e cena |
| 4 | Perfis › Levar para outro PC: o arquivo (parte 4 de 5): **juntada em 24/12** | M | **sim** | 1 na main | `host/settings-transfer.ps1`, teste |
| 5 | Perfis › Levar para outro PC: a tela (parte 5 de 5): **juntada em 24/12** | M | não | 2 na main | `components/settings-transfer.tsx`, `hooks/use-settings-transfer.ts`, `lib/transfer.ts`, teste e cena |

**Ao mesmo tempo:** 1 com 2; depois 3, 4 e 5 juntas. Nenhum arquivo se repete dentro de cada leva, porque 1 e 2 já criam os "encaixes" (carga, despacho, tipos, capacidade falsa) das outras. 3 e 4 tocam o host em arquivos separados: escrever junto pode, juntar uma por vez. Dá para parar depois da 2 com o pedido principal pronto.
`CONTRATOS.md` é só da 1, que escreve o §2 inteiro. As outras devolvem correções no texto da entrega.

**Fora:** perfil com posição do notch, perfil por horário ou por app aberto, sincronizar pela nuvem, trocar perfil pelo celular ou pela API local.

## 1. Decisões

**Um conceito só.** Hoje "Mínimo" e "Padrão" são remendos da interface, sem nome salvo [V `lib/profiles.ts:6-44`, `settings-items.tsx:32,263-333`]. Passam a ser **modelos** para criar perfil. Em "O que aparece", o botão Mínimo sai e entra o nome do perfil ligado (leva à aba Perfis). "Padrão" fica, valendo para os itens do perfil ligado. Sem a capacidade (Linux), essa tela continua como hoje.

**O perfil ligado são os ajustes de agora.** `notch` continua sendo a única verdade do que vale. A cópia salva do perfil ligado é **como ele estava ao ligar**. Consequências:
- Mexeu num ajuste: já é do perfil, sem gravar nada em dobro.
- **Desfazer** = "Voltar como estava ao ligar". Sobrevive a reinício.
- Ao trocar, o host guarda os ajustes de agora no perfil que sai e aplica o que entra.
- Mudança pelo celular ou pelo menu rápido também cai no perfil ligado.

**Sem perfil criado, nada muda:** a seção `perfis` nem existe. Ao criar o primeiro, o host guarda antes o estado atual como "Principal". Apagar o último remove a seção e mantém os ajustes.

**O que é de quem**

| Do perfil | Sempre global |
|---|---|
| `modo`, `variante`, `fino`, `tamanho`, `abrirPainel` | `posicao`, `tela`, `telas` (já são por monitor) |
| `fechado`, `itens` (o que aparece, ordem e lugar) | `modulos`: desligar um para o chat, o Docker ou o Claude no meio [V `modules.ps1`]; troca automática não pode fazer isso |
| `estilo`, `visual`, `neko` | `celular`, `api`, `desktopClique` (segurança) |
| `dock.*`, menos `menuBandeja` e `notificacoesMapa` | `dock.menuBandeja`, `dock.notificacoesMapa` |
| `esconderBarra` (raiz) e `dock.esconderBarra` | `teclaWin`, `microfone`, `atalhoPedido`, `avisoTeclas` |
| `som` | `foco`, `reunioes`, `filaAuto`, `usoAoVivo`, `avisosUso`, `contasUso`, `controle`, `botoes`, `atalhos`, seção `modoJogo` |

**Volta para versão antiga.** `perfis` é uma seção **ao lado** de `notch`. A 0.9.0 regrava as seções que não conhece [V `config.ps1:39-48`], então os perfis sobrevivem. Dentro de `notch` seriam apagados, porque o salvamento monta a seção do zero [V `settings.ps1:183-211`].

## 2. Contratos (fixos; quem precisar mudar avisa a orquestradora)

```jsonc
// config.json, ao lado de "notch"
"perfis": {
  "formato": 1, "ativo": "a1b2c3d4", "padrao": "a1b2c3d4",       // padrao = quando nenhuma condição casa
  "lista": [ { "id": "a1b2c3d4", "nome": "Casa", "icone": "home",
    "ajustes": { /* só as chaves "Do perfil", em pt */ },
    "quando": { "jogo": false, "monitor": null, "rede": null } } ],  // monitor: "qualquer" | { chave, nome }; rede: { id, nome }
  "escolha": { "perfil": "a1b2c3d4", "sinal": "…" }               // escolha manual (parte 3)
}
```
Até 8 perfis. `id` = 8 `[a-z0-9]`. `nome` de 1 a 24, sem caractere de controle, sem repetir (sem diferenciar maiúsculas). `icone`: `home briefcase gamepad moon monitor star`. Perfil inválido sai sozinho; `ativo` inexistente vira o primeiro.

| Sentido | Mensagem |
|---|---|
| U→H | `profiles` (pede o estado) · `profileApply { id }` · `profileCreate { name, icon, settings? }` (cria e liga; `settings` no formato do `notchConfigSave`; sem ele, como está agora) |
| U→H | `profileRename { id, name, icon }` · `profileDelete { id }` · `profileRestore` (voltar como estava ao ligar) |
| U→H | `profileAutoAsk` · `profileAuto { id, when: { game, monitor: null\|"any"\|"<chave>", network: null\|"keep"\|"<id>" }, fallback }` |
| U→H | `settingsTransfer` · `settingsExport` · `settingsImportPick` · `settingsImportApply { token, groups, turnOn }` · `settingsImportCancel` · `settingsImportUndo` |
| H→U | `profiles { active, changed, max, error, items: [{ id, name, icon, layout, fallback, when }] }`; `error`: `null` `name` `limit` `missing` |
| H→U | `profileAutoState { monitors: [{ key, name }], networks: [{ id, name }], reason, holding }` |
| H→U | `settingsTransfer { state, token, file, version, groups: [{ id, label, changes, on }], skipped: [{ what, why }], undo, error }`; `state`: `idle` `saved` `preview` `done` `undone` `error` |

- `notchConfig` ganha `profile` (id ou `""`), que volta no `notchConfigSave`. **Id diferente do ligado: o host descarta o salvamento e reenvia `notchConfig`.** Sem isso, um clique dado no instante da troca gravaria os ajustes do perfil antigo no novo, porque a interface manda tudo a cada mudança [V `use-notch-settings.ts:18-21`]. Sem o campo (interface antiga): salva como hoje.
- `Send-ToUi` corta em profundidade 5 [V `window.ps1:122`]: `when` leva só texto, booleano ou `{ key, name }`. Testar o JSON final. Nada de `$(if …)` sem `else` em tabela.
- Capacidades novas: `profiles`, `profilesAuto`, `settingsTransfer`. **Ausente conta como `false`** (molde: `canDockWindow`).
- **Celular:** não aparece. O espelho só leva tipos e chaves de lista fechada [V `phone-mirror.ps1`, `mirror.js:28,71`]. Em `lib/remote.ts`: `skip` na vinda, `drop` na ida.
- **Linux:** as três capacidades `false`, com a página escondida. O campo `profile` guardado lá é inofensivo.

## 3. Parte 1: Guardar e trocar (host)

1. `config.ps1`: `Save-NoteConfigSections($sections)` grava várias seções de uma vez, por `.tmp` e troca; `Save-NoteConfigSection` passa a usá-la. Hoje a gravação é direta, e um arquivo ilegível faz o próximo salvamento **perder as outras seções** [V `config.ps1:12-14,39-48`]. Se o arquivo existe e não lê: copiar para `config.json.ilegivel` antes. Em `[IO.File]::Replace` usar `[NullString]::Value` (o 5.1 troca `$null` por texto vazio e dá erro).
2. `profiles.ps1`, funções puras: `$PROFILE_KEYS` e `$PROFILE_DOCK_KEYS` (tabela do §1), `ConvertTo-ProfileSection`, `Get-ProfileSlice($settings)`, `Merge-ProfileSlice($settings, $slice)`, `Test-ProfileChanged`.
   - **A fatia guarda o "vazio" de propósito:** `itens: {}` e `esconderSozinho`/`ampliar` como `false`. No config essas chaves somem quando estão no padrão [V `settings-extra.ps1:225`, `settings.ps1:215`]; sem isso, o perfil herdaria o valor do outro.
   - Na aplicação, chave **ausente** na fatia mantém o valor atual (versão futura com ajuste novo). Tudo passa pelos `ConvertTo-*` atuais.
   - Com `$script:dockFellBack`, a fatia guarda `ambos`, não o `notch` da memória [V `monitors.ps1:136`].
3. `Switch-NotchProfile($id, $why)`: guarda o que sai, junta o que entra, zera `dockFellBack`, grava `notch` e `perfis` **na mesma gravação** e segue o fim de `Complete-NotchSettingsSave`. `Save-NotchSection` ganha um parâmetro para a seção extra. `Remove-Item` de chaves vazias como em `Save-NotchSettings`.
4. `settings.ps1`: extrair de `Save-NotchSettings` a conversão `ConvertFrom-UiNotchSettings($msg, $kept)`, sem mudar o resultado, e usá-la também no `profileCreate`. Pôr `profile` no `notchConfig` e a recusa do §2. `Complete-NotchSettingsSave` manda `profiles` só se `changed` mudou, com `Get-Command` de guarda (os testes carregam o arquivo sozinho).
5. Apagar o perfil ligado: troca antes para o `padrao` (ou o primeiro). Apagar o `padrao`: o primeiro assume.
6. Encaixes: `profiles-auto.ps1` com `Sync-ProfileAuto`, `Set-ProfileChoice`, `Select-BootProfile`, `Stop-ProfileAuto` e `Invoke-ProfileAutoAction` sem efeito; `settings-transfer.ps1` com `Invoke-SettingsTransferAction` sem efeito. As capacidades deles vêm de `$PROFILE_AUTO_READY` e `$SETTINGS_TRANSFER_READY`, ambas `$false`.
7. `notch2.ps1`: carga dos três arquivos, despacho, envio no `ready`, `Select-BootProfile` entre as linhas 431 e 432, `Sync-ProfileAuto` no fim de `Update-ScreenState`, `Stop-ProfileAuto` ao fechar.

**Sono e jogo:** a troca à mão só chega com o notch à vista. **Os dois:** trocar cria ou destrói a janela do dock pelo caminho de hoje (`Sync-DockWindow`). Dois perfis em "Os dois" não a recriam.
**Log:** só o id e o motivo, nunca o nome.

**Testes:** novo `perfis.test.ps1`: ida e volta de todas as chaves; `itens` e opções do dock não vazam entre perfis; globais intactas; lixo; `dockFellBack`; salvamento atrasado recusado; config sem `perfis` com gravação idêntica à da base; simulação da 0.9.0 regravando `notch`; arquivo ilegível preservado; JSON a profundidade 5. Rodar `itens-superficie`, `modos`, `estilo`, `visual`, `celular-ajustes`, `janela-dupla`, `capacidades-modulos` (**43 chaves viram 46** [V linha 55]), `host-lint`, `cs-bundle`, `host-snapshot` e os testes do Linux.

**Riscos:** a refatoração de `Save-NotchSettings` toca todo salvamento: comparar o JSON antes e depois com os mesmos casos.

## 4. Parte 2: A tela e a busca

**Novos:** `lib/profile-set.ts` (tipos e normalização), `lib/transfer.ts` (só tipos), `hooks/use-profiles.ts`, `components/settings-profiles.tsx`; vazios: `settings-profile-auto.tsx`, `settings-transfer.tsx`, `use-profile-auto.ts`, `use-settings-transfer.ts`; teste `perfis.test.mjs` e cena `perfis.mjs`.

**Lugar:** Ajustes › Aparência › **Perfis** (quarta aba, `parent: 'items'`), escondida sem a capacidade.
```
[O que aparece] [Modo] [Estilo] [Perfis]
(casa) Casa      Os dois    Ligado · mudado   [Voltar como estava]   ⋯
(mala) Trabalho  Só dock                      [Ligar]                ⋯
[+ Novo perfil]  a partir de: Como está agora | Mínimo | Padrão
Trocar sozinho …                                  (parte 3)
Levar seus ajustes para outro PC …                (parte 5)
```
1. `lib/profiles.ts`: `ProfileId` vira `TemplateId`; `minimalPatch`, `applyPatch` e `inversePatch` ficam. Modelo "Padrão" = `DEFAULT_SETTINGS` só nas chaves do perfil. Se já existe perfil chamado "Mínimo", liga esse em vez de criar outro.
2. ⋯: renomear, ícone, apagar (dois cliques, `use-confirm`). O campo de texto liga o teclado pelo `useTypingField`.
3. Depois de trocar: **Desfazer** por 10 s, que é `profileApply` do anterior. "Voltar como estava" também oferece desfazer, reenviando os ajustes de antes. O Desfazer do "Padrão" em "O que aparece" some quando `settings.profile` muda.
4. **Busca:** `> perfil trabalho`. Tipo do comando ganha `` `profile:${string}` ``; `LauncherContext` ganha `profiles`; um comando "Perfil: Trabalho" por perfil não ligado e "Perfis do notch" (abre a página). `prefixOnly`, para Enter na busca de apps não trocar o notch sem querer. `launcher-results.tsx` tem ícone por id: pôr um reserva.
5. Ids da busca dos Ajustes: `profiles.list`, `profiles.new`, `profiles.auto`, `profiles.transfer` (os dois últimos com a capacidade própria). Tirar "perfil" das palavras de `items.profile`. `modo` tem de continuar dando `items.profile` primeiro [V `ajustes.test.mjs:88`] e a lista de abas do teste ganha a quarta (linha 54).
6. `notch.tsx`: ao receber `settingsTransfer` em `preview`, abre Ajustes › Perfis (`openPart({ settings: 'profiles' })`), porque a caixa de arquivo fecha o painel.

**Testes:** `tsc`, `lint`, `perfis`, `itens-tela`, `ajustes`, `launcher`, `notch-remoto`.
**Cenas (slot 210):** lista com 1 e 8 perfis em P, M e G; as quatro abas sem corte [S: confirmar no P]; criar pelos 3 modelos; renomear; "mudado" e voltar; nome repetido; `> perfil trabalho` com Enter; sem a capacidade, tela igual à de hoje. **Slot 211:** cenas `o-que-aparece-*` atualizadas.

## 5. Parte 3: Trocar sozinho

**Sinais, todos por evento**

| Condição | De onde | Observação |
|---|---|---|
| Modo Jogo | `$script:gameOn` em `Update-ScreenState` | vigia que já roda [V `watchers.cs:142`] |
| Monitor externo | `Get-NotchMonitors`: alguma tela com `internal` falso, ou a chave escolhida | mudar de tela **já reinicia o host** [V `notch2.ps1:127-144`], então decide ao abrir, antes de desenhar |
| Rede | `NetworkItem.NetworkId` (GUID do Windows) de cada conexão ativa, por `GetConnectionProfiles()` | sem nome de Wi-Fi |

**Rede sem localização.** Hoje o nome vem do `netsh` e a lista da wlanapi, que o Windows nega sem Localização [V `network.ps1:40-48`, `wifi.ps1:9,29`]. A lista da Microsoft de APIs restritas não cita `GetConnectionProfiles` nem `NetworkId`: https://learn.microsoft.com/windows/win32/nativewifi/wi-fi-access-location-changes. Medi no ThinkPad, no PowerShell 5.1: 33 conexões salvas, 4 ativas, todas com id, ~0,2 s [V]. **A Localização estava ligada nessa medição; funcionar com ela desligada é [S]** e é o primeiro teste da junção.
- `ProfileName` serve só de rótulo na tela. Se vier vazio: "Rede 1".
- Só tipos 6 (cabo) e 71 (Wi-Fi), com a placa casada pelo GUID e sem `$NOT_PHYSICAL`: na medição apareceram VPN e placas virtuais entre as ativas.
- Aviso: classe `NetworkWatch` em `watchers.cs` (`NetworkAddressChanged` → `Dispatcher`). Não reusar o `NetWatch` do `dock.cs:385`, que só marca e espera um timer. Só liga se algum perfil usa rede.

**Quem ganha.** No mesmo perfil, **todas** as condições marcadas têm de valer. Entre perfis: Modo Jogo 4, rede 2, monitor 1; a maior soma ganha; empate = ordem da lista. Nada casou: `padrao`.
**Escolha manual.** Grava `escolha { perfil, sinal }`, onde `sinal` são os fatos que alguma condição usa. Vale até o sinal mudar e fica no disco, porque ligar o monitor reinicia o host. Modo Jogo é uma camada por cima, fora do `sinal`: ao desligar, volta para a escolha de antes. Escolha feita **durante** o jogo vale até o Modo Jogo desligar.
**Espera.** Modo Jogo 2 s; rede nova 5 s; rede que sumiu 30 s (inclusive ao abrir com o Wi-Fi ainda subindo: mantém o perfil salvo); no mínimo 30 s entre duas trocas automáticas, menos as do Modo Jogo. Timers de disparo único.
**Não troca agora** (`Test-ProfileHold`, devolve o motivo): interface não pronta ou dormindo; `panelOpen`; `keyboardOn`; `dragging`; `fullscreen`; `fsParked` (jogo minimizado: mexer na reserva desloca o mouse no CS2); `$dockOpenTimer` ligado; arquivo em `claude\pedidos`; pergunta do Claude Desktop em pé; contagem de energia. Fica pendente e tenta de novo a cada 2 s **só enquanto há pendência e fora de tela cheia**. Em tela cheia o timer para, e o `Update-ScreenState` retoma.

**Tela:** folha por perfil com três linhas (Modo Jogo; Monitor: nenhum, qualquer externo ou este; Rede: nenhuma ou a de agora) e "Usar quando nada casar". Mostra o motivo atual ("Ligado sozinho: monitor externo") e o que está segurando.
**Os dois:** igual. **Sono:** pendente. **Celular e Linux:** não aparece.

**Testes:** `perfis-auto.test.ps1` com relógio e sinais falsos: tabela de vencedores; manual até o sinal mudar; camada do jogo; rede que pisca por 10 s não troca; cada motivo de espera; pendência que perde o sentido some; reinício com monitor novo; nenhum timer ligado em repouso. C# novo compilado depois dos tipos do host; `cs-bundle`, `host-lint`, `sono`.
**Cena (slot 212):** folha das condições, sem rede, "segurando: painel aberto".
**Riscos:** o Windows pode criar outra identidade para a mesma rede [S]: a tela permite escolher de novo. A chave do monitor pode mudar com a porta [S]: o padrão sugerido é "qualquer externo".

## 6. Parte 4: O arquivo

`notch-ajustes-AAAA-MM-DD.json`: `{ tipo: "notch-ajustes", formato: 1, versao, blocos: { aparencia, geral, teclado, central, atalhos, apps, modoJogo } }`.

**Pode sair (lista fechada, chave por chave; o resto não existe para o exportador)**

| Bloco | Conteúdo |
|---|---|
| `aparencia` | perfis (nome, ícone, `ajustes`, só `quando.jogo`) e qual estava ligado; sem perfis, a fatia atual |
| `geral` | `foco`, `reunioes`, `filaAuto`, `usoAoVivo`, `avisosUso`, `modulos`, `dock.menuBandeja` |
| `teclado` | `teclaWin`, `microfone`, `atalhoPedido`, `avisoTeclas` |
| `central` | `controle`, `botoes` |
| `atalhos` | `atalhos` |
| `apps` | fixados do `apps.json` |
| `modoJogo` | as chaves que o `Save-GameConfig` conhece |

**Nunca sai:** `celular`, `api`, `desktopClique`, `contasUso`, `notificacoesMapa`, `posicao`, `tela`, `telas`, condições de monitor e rede, e qualquer outro arquivo. O exportador só lê `config.json` e `apps.json`; os links da agenda, a chave do OctoPrint, os tokens do celular, o Trabalho e o chat ficam em outros. AppID com caminho (`:\` ou `\\`) fica de fora, com aviso.

**Importar**
1. Caixa de arquivo no molde do `phone-transfer.ps1:312-327` (janela dona por cima). Até 256 KB, só JSON com `tipo` e `formato` certos. Recusa em Modo Jogo e tela cheia.
2. Só as chaves da tabela são lidas, e cada uma passa pelo `ConvertTo-*` que já existe. Chave ausente mantém a atual. **Bloco em que o conversor muda algum valor recebido é recusado inteiro, com aviso**, para um valor inválido não virar o padrão calado. Função pura `Test-CleanMatches($raw, $clean)`, que compara só as chaves que vieram.
3. Fora com aviso: passo `avell.*` e `avellTurbo` sem `$HAS_AVELL`; atalho, fixado e botão de app que não está no Iniciar; módulo sem capacidade (importa o valor, avisa que não aparece); bicho do Neko que não existe; "Os dois" sem `dockWindow` (vira notch).
4. Perfil de mesmo nome substitui; os outros entram até 8. `turnOn` liga o que estava ligado na origem. Destino sem perfis e arquivo sem perfis: aplica direto, sem criar a seção. Fixados: só acrescenta os que faltam, até 24.
5. `modoJogo` vem **desmarcado**, porque fecha programas, e grava pelo `Save-GameConfig` (protegidos nunca entram [V `game.ps1`]).
6. A prévia vive só na memória, com `token` novo a cada arquivo e 10 min de validade. Aplicar com token velho: `error`.
7. **Voltar em um clique:** antes de aplicar, grava `importar-volta.json` com os blocos da tabela, mais `perfis` inteiro e os fixados. Não inclui `celular` nem `api`: voltar não pode religar um acesso que ele desligou depois. Fica até a próxima importação.

**Log:** blocos e contagens, nunca nome, caminho ou valor.
**Testes:** `levar-ajustes.test.ps1`: sentinela em **cada** chave proibida, numa chave inventada em cada nível e nos outros arquivos da pasta, e nenhuma aparece; todo item de `Get-NotchSettings` está em "pode" ou "nunca" (chave nova sem decisão **quebra o teste**); ida e volta; campo a campo com tipo errado, lista gigante, JSON quebrado e nomes repetidos; máquina sem Avell; aplicar e voltar devolve o mesmo `config.json`.

## 7. Parte 5: A tela de levar

Folha a partir da aba Perfis: **Salvar num arquivo** (com a frase "Não leva senhas, celular, contas nem agenda") e **Abrir um arquivo**. Prévia: blocos com caixa de marcar, até 6 mudanças por bloco no formato "Tamanho: M → G" e "mais N", lista do que ficou de fora e por quê, "Ligar o perfil Casa agora". Depois: "Pronto" com **Voltar como era**, que continua ali em outra abertura do painel enquanto `undo` for verdadeiro.
Todo texto do arquivo entra como texto puro do React, cortado em 80 caracteres.
**Testes:** `levar-ajustes.test.mjs` (normalização de mensagem com lixo). **Cenas (slot 213):** salvar, prévia curta e longa em P, só avisos, erro, voltar. **Slot 214:** a prévia chega com o painel fechado e ele abre na página certa.
**Celular e Linux:** não aparece. **Sono e jogo:** botões desligados no Modo Jogo.

## 8. Só no notch real (orquestradora)

Antes: copiar `config.json` e `apps.json`. Prints em 24 bits.
1. **Partes 1 e 2:** criar Casa (Os dois) e Trabalho (Só dock); trocar 10 vezes pelos Ajustes e pela busca; dock na tela em até 1,5 s; barra do Windows certa em cada um; mexer, reabrir o notch e "Voltar como estava". Mudar o modo pelo celular e ver o perfil "mudado".
2. **Volta de versão:** abrir a 0.9.0, mexer num ajuste, voltar: perfis inteiros.
3. **Parte 3:** ligar e tirar o monitor; Wi-Fi e cabo; **repetir com a Localização do Windows desligada**; suspender e acordar; pedido do Claude na tela na hora da troca; abrir com o Windows (Wi-Fi ainda subindo).
4. **Avell, em casa:** Modo Jogo com CS2: perfil Jogo antes da tela cheia, mira e mouse certos, volta ao sair. FACEIT aberto.
5. **Partes 4 e 5:** Avell → ThinkPad e de volta; abrir o arquivo e procurar tokens, e-mail e caminhos; "Voltar como era".
6. CPU parada com `scripts/medir-notch.ps1`, com e sem perfis automáticos: sem diferença mensurável.

**Para desfazer tudo:** apagar os perfis na tela, ou a seção `perfis` do `config.json`. Os ajustes atuais ficam.

## 9. Perguntas para o Gustavo

Nenhuma trava. Assumido e fácil de mudar depois: módulos ficam globais; o som é do perfil; Modo Jogo ganha de rede, que ganha de monitor; importar não mexe em celular nem API.
