# Central › Aba Controle editável (fase única)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador, 20/12/2026 (base `main` em `fedb6c1`). **[V]** = conferido no código; **[S]** = suspeita, a executora confere. Âncora interna: **CE1**. Slot de prévia: **127**. Status: aprovado pela orquestradora em 20/12 (o Gustavo pediu e aprovou tudo; as perguntas do §10 valem a recomendação).

**Não é só interface:** o host do Windows monta a seção `notch` do zero a cada `notchConfigSave` e descarta chave que não conhece (`Save-NotchSettings`, `notch2/host/settings.ps1`; CONTRATOS §5) [V]. A chave nova precisa de uma parte pequena no host (`settings.ps1` e `settings-extra.ps1`). O Linux guarda a seção `notch` como chega (§8.4) e não muda [V]. Fase **M**: interface + essa parte do host.

## 0. Pesquisa: como os melhores fazem
- **iOS 18 (Central de Controle):** "+" ou segurar num espaço vazio; "−" para tirar, alça para o tamanho, arrastar para mudar de lugar, galeria "Adicionar um controle". Os ícones tremem (loop).
- **Android 16 (Configurações rápidas):** lápis; em cima os ativos, embaixo os disponíveis; arrasta para ordenar, "Remover", alça de tamanho, "Desfazer" e "Redefinir".
- **Windows 11 (Win+A):** lápis "Editar"; alfinete para tirar, arrastar para ordenar, "Adicionar" com os que faltam, "Concluído". Brilho e volume ficam fora.
- **macOS 26 (Control Center):** "Editar controles" abre a galeria; arrastar, "−", Control+clique muda o tamanho.

Os quatro editam **no próprio painel**. A galeria só existe porque lá há mais blocos que espaço; no notch o painel é fixo (760 x 310, `lib/notch-modes.ts` › `open` [V]) e o desenho de hoje já cabe.

**Recomendação: edição no lugar, como no Windows 11.** Lápis na aba Controle; cada item ganha um selo − ou +; os escondidos ficam apagados no próprio lugar só durante a edição (sem lista "Mais"); arrastar muda a ordem dentro do grupo; "Concluir" ou Esc saem; "Padrão" volta ao de hoje. Sem tremer (loop a 240 Hz), sem mudar tamanho, sem galeria.

## 1. Objetivo e o que fica de fora
**Objetivo:** esconder e mostrar cada item da aba Controle e mudar a ordem dentro de cada grupo. Salva na hora no `config.json` (seção `notch`, chave `controle`). Sem a chave, igual a hoje.

**Fora:** tamanho dos blocos; mover item de um grupo para outro; escolher o app de cada botão (`ideias-para-depois.md` §5); acessórios (já em Ajustes › Módulos); editar pelo celular; a aba Controle própria da PWA (`phone/control.tsx`); entrada pela busca e pelo índice dos Ajustes (`settings-index.ts` é da #76); os consertos do host do §9 (fase de carona à parte).

Esconder tira só o botão: a função continua por Win+A, pela busca `>`, pelo menu rápido e pelo chip de CPU.

## 2. Como funciona
**Entrar:** lápis (`Pencil`, 28 px) no cabeçalho do painel, antes do sino, **só com a aba Controle ativa** e só no PC (`!useRemote()`). Aceso (`aria-pressed`) na edição; `title` "Editar a aba Controle" / "Concluir". Botão direito não (já abre o menu rápido, `notch.tsx` › `onSurfaceMenu` [V]); segurar o clique não (ruim no touchpad).

**Sair:** lápis de novo; Esc (o 1º sai da edição, o 2º fecha o notch, `useEscBack`); trocar de aba; abrir Ajustes, Avisos ou Janelas; fechar o painel ou um cartão do Claude tomar o lugar (`PanelView` só existe com `card === 'panel'` [V]). Nada se perde: cada mudança já foi salva.

**Durante a edição:**
- Some o chip de uso do cabeçalho; no lugar, a dica "Clique esconde · arraste muda de lugar" e, se o desenho não for o padrão, **"Padrão"** (dois cliques em 4 s, `useConfirm`, "Voltar ao padrão?"). O `ScreenViewStop` continua à vista.
- Tela interna (Som, Rede…) volta para a principal.
- Cada item disponível ganha uma camada-botão (`data-edit-item={id}`) que **segura o clique** (clicar no Wi-Fi não liga nem desliga). À mostra: selo "−" de 14 px no canto de cima à direita. Escondido: 35% de opacidade, contorno tracejado, selo "+".
- Clique esconde ou mostra. **Arrastar** (mais de 6 px, `PIN_DRAG_THRESHOLD` de `lib/dock.ts`) move dentro do grupo: o item segue o mouse (`transform`, sem transição no arrasto), a vaga de destino ganha `ring-2 ring-white/50`, soltar fora cancela. No arrasto o painel não fecha se o mouse sair: `onTyping(true)` e, no fim, `onTyping(false)` [V].
- Teclado (raro, notch NOACTIVATE): Enter ou Espaço esconde e mostra; ← e → movem uma casa.
- `title` de Volume, Wi-Fi, Bluetooth e Modo Jogo: "Esconder também tira a entrada para a tela Som" (Rede, Bluetooth, config do Modo Jogo).
- Grupo vazio fora da edição: o título some. Cartão da esquerda vazio: "Nada à mostra aqui. Use o lápis para mostrar".
- Animação: só transição ≤ 150 ms ao soltar. Nada em loop.

**Grupos** (ids em inglês no código e no arquivo):

| Grupo | Itens, na ordem padrão | Ordem muda? |
|---|---|---|
| `sliders` | `brightness`, `volume` | sim |
| `tiles` | `wifi`, `bluetooth`, `gameMode` | sim |
| `connections` | `airplane`, `hotspot`, `display`, `tailscale`, `vpn` | sim |
| `power` | `power` (Energia ou Modo Avell) | não (só esconder) |
| `stats` | `cpu`, `ram`, `gpu` (GPU e VRAM juntas), `battery` | não (só esconder) |
| `screens` | `background`, `docker`, `printer`, `phone`, `keyboard` | sim |
| `windows` | `settings`, `taskmgr`, `snip`, `lock`, `avell` | sim |

**O que a máquina não tem continua sumindo:** a disponibilidade sai das regras de hoje (`quickPillIds`, `toolRows`, `useCan` para `bluetooth`, `gameMode`, `gpu`, `avell`, `usePlatform`, módulos, celular pareado). O desenho só arruma o que já está disponível; indisponível **não aparece nem na edição**. Id salvo que a máquina não tem fica guardado e é ignorado. Item novo de versão futura entra na posição padrão. Esconder só tira e reordenar mantém o número de itens: **nada passa da altura** em M e G.

## 3. Contratos
### 3.1 `config.json` (seção `notch`) ↔ `notchConfig` / `notchConfigSave`
| Config (pt) | Interface (en) | Valores |
|---|---|---|
| `controle` `{ ordem: { <grupo>: [ids] }, escondidos: [ids] }` | `control` `{ order: { <group>: ids[] }, hidden: ids[] }` | ids e grupos iguais nos dois lados, sem tradução |

```json
"controle": { "ordem": { "connections": ["tailscale","vpn","hotspot","airplane","display"], "windows": ["lock","settings","taskmgr","snip","avell"] }, "escondidos": ["brightness","display","snip"] }
```

**Host do Windows** (só confere o formato): grupo `^[a-z]{1,16}$`, até 8; id `^[A-Za-z]{1,24}$`, até 12 por grupo e até 48 em `escondidos`; sem repetição; entrada inválida sai; seção inválida inteira vale vazio. Sem a chave ou vazia: padrão. **Não grava** `controle` com `ordem` e `escondidos` vazios (como `dock.notificacoesMapa`); o "Padrão" apaga a chave. `notchConfigSave` sem `control` = **mantém o salvo** (como `contasUso` e `atalhos` [V]). O `notchConfig` sempre leva `control`, mesmo vazio: `{ order: {}, hidden: [] }` (`[]` de verdade, nunca `{}` nem `null`).

**Linux:** guarda e devolve como veio (§8.4); uma linha nova na doc. **Interface:** `normalizeControlLayout` aceita só grupos e ids conhecidos; `normalizeSettings` sem `control` dá o padrão.

### 3.2 Espelho do celular
O `notchConfig` já vai ao celular (`lib/remote.ts`: `mirror` e `relay`) e o `notchConfigSave` é `drop` [V]. O celular **segue o PC**, com as regras de lá. Sem lápis no celular (a camada de edição nunca monta com `useRemote()`). PWA antiga ignora a chave.

### 3.3 Props novas (interface)
`NoteTab` e `DevicePanel`: `layout: ControlLayout`, `editing: boolean`, `onLayoutChange?: (next: ControlLayout) => void`. `QuickToggles`: os mesmos. `SystemCard`, `PowerSection` e `Tools`: só o que usarem. Nenhuma mensagem nova ao host.

## 4. Arquivos
No host só `settings.ps1` e `settings-extra.ps1`. A orquestradora liberou rodar junto com a #76 (que está em `maintenance.ps1`, `settings-about.tsx`, `lib/about.ts`, `settings-index.ts`): arquivos diferentes, sem função em comum.

**Criados:**
- `notch2/ui/src/lib/control-layout.ts` (puro): tipos `ControlGroupId`, `ControlItemId`, `ControlLayout`; `CONTROL_GROUPS` (itens, `reorder`, rótulos); `DEFAULT_CONTROL_LAYOUT`; `normalizeControlLayout`; `mergeOrder(group, stored)` (ordem salva + ids que faltam na posição padrão relativa); `arrangeGroup(group, available, layout, editing)` → `{ id, hidden }[]`; `toggleHidden`; `moveItem(layout, group, id, before | null)` (reaproveita `reorderPinned` de `lib/dock.ts`, grava a ordem inteira mesclada, inclusive indisponíveis); `moveByStep`; `dropSlot(rects, x, y)` (vaga de centro mais perto, 2D); `isDefaultLayout`; `compactLayout`; `powerKind(controls, canAvell, platform)` → `'avell' | 'windows' | null` (§9).
- `notch2/ui/src/components/control-edit.tsx`: `EditSlot` (camada `data-edit-item`, selo, tracejado, arrasto por pointer capture como o `DockSlot`) e `EditHint` (dica e "Padrão").
- `notch2/ui/tools/testes/controle-editavel.test.mjs`, `notch2/ui/tools/scenes/controle-editavel.mjs`, `notch2/host/testes/controle.test.ps1` (padrão do `estilo.test.ps1`, BOM).

**Alterados:**
- `ui/src/lib/settings.ts`: `control` em `NotchSettings`, `DEFAULT_SETTINGS`, `normalizeSettings`; `control?: unknown` em `RawNotchSettings`.
- `ui/src/components/panel-view.tsx`: estado `controlEditing`, lápis, troca do chip pela `EditHint`, saída ao trocar de aba ou de tela, props para o `NoteTab` com `onLayoutChange={(c) => saveSettings({ ...settings, control: compactLayout(c) })}`.
- `note-tab.tsx`: repassa; com `editing` volta para `view = 'main'`; `useEscBack(editing, sair)`.
- `device-panel.tsx`: sliders, blocos, `PowerSection`, números e `Tools` na ordem de `arrangeGroup`, com `EditSlot`; grade dos blocos conta os mostrados (na edição, inclusive escondidos); título de grupo vazio some; conserto de "carregando" (§9).
- `quick-toggles.tsx`: `ids = arrangeGroup('connections', quickPillIds(...), ...)` com `EditSlot`; na edição as folhas não abrem.
- `slider.tsx`: prop opcional `pending` ("…" no lugar de "n/d").
- `ui/src/phone/notch-remote.tsx`: `layout={settings.control}` no `NoteTab` (l. 176 [V]).
- `host/settings-extra.ps1`: `ConvertTo-ControlLayout($raw)` (arquivo → pt), `ConvertTo-UiControlLayout($c)` (pt → en), `ConvertFrom-UiControlLayout($msg)` (en → pt; `$null` sem o campo).
- `host/settings.ps1`: `Get-NotchSettings` (`controle = ConvertTo-ControlLayout (Get-ExtraProp $cfg 'controle')`), `Send-NotchSettings` (`control = ...`), `Save-NotchSettings` (mantém sem o campo; não grava vazio).
- `host/testes/estilo.test.ps1`: só se o `Import-HostFunctions` precisar das funções novas.
- Testes por regex que podem quebrar (`central`, `config-rapidas`, `tailscale`, `vpn`): **trocar pelas invariantes novas**, sem só apagar.
- `notch2/CONTRATOS.md`: §5 (linha `controle`/`control`) e §8.4 (uma frase).

**Não mexe:** `notch.tsx`, `lib/central.ts`, `lib/dock.ts` (só importa), Linux, `settings-index.ts`, `LOG.md`, `NOTCH2.md`, `quadro.md`.

## 5. Passos, na ordem
1. `lib/control-layout.ts` e os testes puros.
2. `lib/settings.ts` (chave `control`); rodar os testes de ajustes.
3. Host com o Edit tool (BOM e fim de linha do arquivo): as três conversões; nada de `chave = $(if ...)` sem `else` em tabela (checagem 10 do `host-lint`); lista de 1 item continua lista no 5.1 (`,@(...)` no retorno, `[object[]]` na tabela); `controle.test.ps1`.
4. `device-panel.tsx` e `quick-toggles.tsx`: render pela ordem e pelos escondidos, sem a edição. A prévia com o padrão sai idêntica à de hoje.
5. `control-edit.tsx`: clique, arrasto, teclado e `onTyping`.
6. `panel-view.tsx` e `note-tab.tsx`: lápis, estado, saídas, Esc, "Padrão", dica.
7. Celular (`notch-remote.tsx`).
8. Conserto de "carregando" (§9).
9. CONTRATOS.
10. Cena 127.

## 6. Testes da executora
**Interface:** `npx tsc -b --noEmit`, `npm run lint`, `node --test tools/testes/*.test.mjs`. `controle-editavel.test.mjs` cobre `normalizeControlLayout` (lixo → padrão; repetidos, não texto e desconhecidos saem), `mergeOrder`, `arrangeGroup` (escondido sai fora da edição e aparece com `hidden` nela; indisponível nunca; `reorder: false` ignora a ordem), `moveItem`/`moveByStep` (bordas, mesmo lugar devolve o mesmo objeto), `toggleHidden`, `dropSlot` (grade de 3 e de 5 colunas), `compactLayout`, `isDefaultLayout`, `normalizeSettings({})`, `powerKind`, e invariantes (`control-edit.tsx` sem `animate-` nem `infinite`; lápis condicionado a `useRemote()`; `data-edit-item` no `device-panel` e no `quick-toggles`).

**Host (5.1):** parser em `settings.ps1` e `settings-extra.ps1`; `controle.test.ps1` (lixo vira vazio; limites e regex; lista de 1 item sai `["wifi"]`; vazio sai `"control":{"order":{},"hidden":[]}`; `Save-NotchSettings` simulado: sem `control` mantém, com `control` troca, vazio não escreve `controle`); `estilo.test.ps1`, `host-lint.ps1` e os demais `*.test.ps1`.

**Prévia:** `npm run build` e `PREVIEW_SLOT=127 node tools/preview.mjs <saida> <cenas>`. Cenas (M e G, temas Padrão e Floresta numa cena cada):
- `controle-padrao`: sem `control`, ordem igual à de hoje; lápis só na aba Controle.
- `controle-editar`: lápis → todo item disponível com `[data-edit-item]`; clique no Wi-Fi **não** manda `radio` e manda `notchConfigSave` com `control.hidden = ['wifi']`; Concluir → Wi-Fi some e a grade dos blocos vira 2 colunas.
- `controle-arrastar`: Tailscale para a 1ª vaga de Conexões → `order.connections[0] === 'tailscale'`; Bloquear para a 1ª de Windows; ← por CDP move uma casa; soltar fora não muda nada.
- `controle-salvo`: escondidos, ordem, id desconhecido e `avell` com caps de ThinkPad → respeita, ignora, sem erro; "Telas" inteira escondida → título some.
- `controle-maquinas`: ThinkPad (`avell` e `gpu` falsos) e Linux (sem `quickSettings` e sem energia); na edição não aparece o que não existe.
- `controle-modos`: Dock e Modo fino, lápis funciona, nada cortado; `document.getAnimations()` sem `iterations: Infinity`.
- `controle-esc`: Esc sai da edição e o notch fica aberto; o 2º Esc fecha (`Input.dispatchKeyEvent`); trocar de aba sai.
- `controle-celular`: espelho com `control` escondendo `docker` → some, sem lápis [S: seguir as cenas `celular-notch-*.mjs`].
- `controle-carregando` (§9): antes do 1º `controls`, com `caps.avell: false`: "Energia" (nunca "Modo Avell"), blocos "Lendo…", sliders "…"; depois, os valores de verdade.

## 7. Roteiro no notch real
1. ThinkPad reaberto: a aba Controle igual a antes.
2. Lápis: selos aparecem, nada em loop; clicar no Wi-Fi na edição não muda o Wi-Fi.
3. Esconder Projetar, Captura e Brilho → Concluir: somem; fechar e abrir o painel, continuam; o `config.json` tem `controle`.
4. Arrastar o Tailscale para o começo de Conexões (mouse e touchpad) e o Bloquear para o começo de Windows; mouse saindo do painel no arrasto não fecha; soltar fora não muda. Se o arrasto falhar no WebView2 sem foco, anotar: retoque com setas no cabeçalho.
5. Esc sai da edição e o 2º fecha; trocar de aba sai.
6. "Padrão" (dois cliques): volta ao de hoje e a chave `controle` some do arquivo.
7. Dock, Modo fino e tamanho G: lápis funciona, nada corta.
8. Celular com o espelho: sem o que foi escondido, sem lápis.
9. Avell: esconder o Modo Avell e mover o botão Avell.
10. Reiniciar o notch: o desenho fica. Config sem a chave = padrão.
11. §9: logo depois de reabrir, abrir a Controle e tirar prints em 0 s e 5 s: "Energia" e "Lendo…", nunca "Modo Avell".

## 8. Riscos
- Arrasto no WebView2 sem foco (o reordenar do dock ainda não foi testado no notch real, `NOTCH2.md`): roteiro passo 4, teclado, e retoque com setas se precisar.
- Esconder Volume, Wi-Fi, Bluetooth ou Modo Jogo tira a entrada para as telas internas: aviso no `title`; o lápis e o "Padrão" desfazem.
- Interface nova com host antigo descarta a chave (o instalador atualiza os dois juntos).
- Cada clique salva a seção inteira e o host reaplica (`Use-NotchSettings`): salvar só ao soltar o arrasto.
- PowerShell 5.1: lista de 1 item, `$(if)` virando `{}`, BOM (cobertos no §6).
- Testes por regex quebram de propósito: trocar pelas invariantes novas.
- Conflito futuro com a tela de VPNs (`vpns-tela.md`): quem vier depois mantém `arrangeGroup` e `EditSlot`.
- Sonnet travando duas vezes: reabrir com Opus alto.

## 9. Investigação: a Controle "vazia" no ThinkPad (print de 20/12)
O print é o estado **antes da 1ª mensagem `controls` e da 1ª `system`**: `useDevice` começa com `controls = null` e `system = null` e nunca volta a `null` [V `hooks/use-device.ts`]. Com `controls` nulo, o `PowerSection` cai no "Modo Avell" (só usa a energia do Windows com `c && !hasAvell`) [V `device-panel.tsx`], os sliders mostram "n/d" [V `slider.tsx`] e os blocos "Desligado" [V]; com `system` nulo, "–" [V]. Tailscale "Sem resposta": o host começa com `$script:tsState = 'error'` e manda esse estado antes de ler [V `tailscale.ps1`]. VPN "Desligada" prova que o host estava vivo [V `quick-toggles.tsx`].

**Causa mais provável [S]:** print nos primeiros segundos da 1ª abertura da Controle depois de o notch (re)abrir. O `Set-DeviceWatch` é síncrono e faz tudo antes de mandar qualquer coisa [V `device.ps1`]: `Initialize-Radios` (na 1ª vez, duas esperas WinRT de até 1,5 s), `Update-Gpu`, brilho por WMI sem tempo máximo, `netsh`, `Get-NetLinks`; só então `controls` e `system`. **Descartado [V]:** módulo bloqueando o `deviceWatch`; celular (no espelho não haveria Conexões); erro abortando (`ErrorActionPreference` padrão; o timer de 2 s manda depois). **Achado [V]:** se as esperas WinRT estouram, `$script:radios` fica `@{}` e nunca se tenta de novo.

**Conserto nesta fase (interface, `device-panel.tsx`):** `PowerSection` usa `powerKind` (sem `controls`, decide pela capacidade `avell`; ThinkPad manda `false`, `capabilities.ps1` [V]): "Energia" desativada com "Lendo…"; Linux sem `controls`: nada; "Modo Avell" só com `canAvell`. Blocos sem `controls`: "Lendo…". Sliders: `pending` → "…".

**Carona no host (fase P à parte, depois; a orquestradora pode fazer direto):**
1. `Set-DeviceWatch` manda primeiro `Send-System` e um `Send-Controls` leve (volume, energia, teclado) e só depois rádios, GPU e `Send-Controls -Full`.
2. Tailscale: estado inicial "não lido" vira `available: $false` até a 1ª leitura (conferir `tailscale.test.ps1`).
3. `Initialize-Radios` não guarda a lista vazia quando a espera estoura.

## 10. Perguntas ao Gustavo (sem resposta, vale a recomendação)
1. Lápis no cabeçalho, só na aba Controle, editando no lugar? *Sim.*
2. Deixar esconder Volume, Wi-Fi, Bluetooth e Modo Jogo, com o aviso? *Sim.*
3. Números e Energia só esconder, sem reordenar? *Sim.*
4. O celular segue o PC? *Sim.*
5. Tamanho dos blocos e app de cada botão em outra fase? *Sim.*

## Fontes
- [Use Control Center on Mac (Apple)](https://support.apple.com/ml-in/guide/mac-help/mchl50f94f8f)
- [How to customize the Control Center in macOS Tahoe 26 (Tom's Guide)](https://www.tomsguide.com/computing/macos/how-to-customize-the-control-center-in-macos-tahoe-26)
- [macOS Tahoe has big Control Center upgrades (9to5Mac)](https://9to5mac.com/2025/09/11/macos-tahoe-has-big-control-center-upgrades-heres-everything-new/)
- [Android 16 Quick Settings tiles (Android Authority)](https://www.androidauthority.com/android-16-quick-settings-tiles-3529584/)
- [Android 16 QPR1 Quick Settings customize (9to5Google)](https://9to5google.com/2025/05/24/android-16-qpr1-quick-settings-customize/)
- [Android 16 double tap to rearrange Quick Settings (9to5Google)](https://9to5google.com/2025/09/10/android-16-lets-you-double-tap-to-precisely-rearrange-quick-settings-on-pixel/)
- [How to add or remove Quick Settings icons on Windows 11 (Windows Central)](https://www.windowscentral.com/how-add-or-remove-quick-settings-icons-windows-11)
- [Customize the Quick Settings panel in Windows 11 24H2 (allthings.how)](https://allthings.how/customize-the-quick-settings-panel-in-windows-11-24h/)
- iOS 18: de conhecimento do planejador, sem busca.
