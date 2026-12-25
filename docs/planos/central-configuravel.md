# Central configurável: o que falta (app de cada botão e tamanho dos blocos)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador, 21/12/2026 (base `main` em `23f6ea8`). **[V]** = conferido no código; **[S]** = suspeita, a executora confere. Âncoras: **CC1**, **CC2**, **CC3**. Slots de prévia: **161**, **162**, **163**. Ideia original: `docs/ideias-para-depois.md` §5. Fase anterior: `docs/planos/controle-editavel.md` (CE1, commit `c7e6307`).
> Perguntas do §10: valem as recomendações (o Gustavo aprovou seguir pela recomendação dos planos em 21/12).

## 0. O que já existe (não refazer)
| Pedido da ideia §5 | Situação | Onde |
|---|---|---|
| Esconder e mostrar cada item da aba Controle | **Pronto** [V]: 25 itens em 7 grupos (`sliders`, `tiles`, `connections`, `power`, `stats`, `screens`, `windows`) | `ui/src/lib/control-layout.ts`, `components/control-edit.tsx` |
| Ver uma prévia | **Pronto** [V]: a edição é no próprio painel (lápis, selos − e +, escondido apagado no lugar) | `panel-view.tsx` (lápis), `EditSlot` |
| Arrastar para mudar a ordem | **Pronto** [V] dentro do grupo (mais as setas ← e → e o "Padrão"). Energia e Números só escondem | `moveItem`, `dropSlot`, `control-drag.ts` |
| Salvar e o celular seguir o PC | **Pronto** [V]: `config.json` › `notch.controle` `{ ordem, escondidos }`; `control` vai ao espelho (`phone/mirror.js` › `SETTINGS_KEEP`) | `host/settings.ps1`, `settings-extra.ps1` |
| **Aumentar ou diminuir o bloco** | **Falta** | → **CC3** |
| **Escolher o app que cada botão abre (Windows e Linux)** | **Falta** [V]: Windows usa a tabela fixa `$LAUNCH` (`host/device.ps1`; `snip` = `ms-screenclip:`, `taskmgr` = `taskmgr.exe`, `settings` = `ms-settings:`). Linux usa a lista fixa `launch.js` (vale o 1º do PATH) | → **CC1** (host) + **CC2** (interface) |
| Mover item de um grupo para outro | Não foi pedido | fica fora |

**Base já pronta para o app de cada botão [V]:**
- Windows: a lista do Menu Iniciar (`Update-StartApps`, `$script:startAppIds`, `host/apps.ps1`) e o `appLaunch` só com id da lista (`shell:AppsFolder\<AUMID>`).
- Os atalhos do celular já guardam um AppID no `config.json` e conferem contra essa lista na hora de rodar (`host/shortcuts.ps1`, `$SHORTCUT_APP_PATTERN`). Seletor de app na interface em `settings-shortcuts.tsx` (com `useApps`).
- Linux: `linux/apps.js` lê os `.desktop` e abre só ids da lista (`launch(id)` pelo `gtk-launch`).

**Quem abre esses botões [V]:** o botão do cartão Sistema (`device-panel.tsx`), a busca `>` (`hooks/use-launcher-commands.ts`), o menu de energia do ⊞ (`taskmgr`, `settings`). O celular só pode mandar `launch` com `lock`; a API local só conhece `windows.lock`; o `notchConfigSave` é `drop` no celular. Só o PC grava e dispara a escolha.

## 1. Objetivo e o que fica de fora
**Objetivo:**
1. **Captura**, **Tarefas** e **Config.** podem abrir outro app em vez do padrão do sistema, no Windows e no Linux. O app sai sempre de uma lista do sistema (Menu Iniciar / `.desktop`); no Linux também programas conhecidos com o argumento certo (ex.: `flameshot gui`). Se o app escolhido sumiu, o notch avisa e abre o padrão.
2. Os blocos (Wi-Fi, Bluetooth, Modo Jogo) e as pílulas de Conexões podem ficar **largos** (2 colunas) ou **normais**, sem nunca passar da altura de hoje.

**Fora:** comando livre ou argumentos digitados; escolher app pelo celular ou pela API; botão novo de app; tamanho das ferramentas, sliders, Energia e Números; mover item entre grupos; Bloquear e Avell com outro app; a aba Controle própria da PWA (`phone/control.tsx`); Ajustes › índice/busca.

## 2. Decisões
1. **Onde escolhe o app:** no próprio lápis da aba Controle. Na edição, Config., Tarefas e Captura ganham um 2º selo "app" (canto de baixo à esquerda), que abre uma folha na coluna da direita (`PanelSheet`) com busca e lista. Sem entrada nos Ajustes.
2. **Vale em todo lugar:** o host decide pelo `target`, então a escolha vale no botão, na busca `>` e no menu do ⊞.
3. **Se o app escolhido sumiu:** aviso curto no grupo "Windows ↗" / "Sistema ↗" + abre o padrão.
4. **Tamanho:** só normal e largo (2 colunas), só em Blocos e Conexões. Cada grupo tem no máximo as fileiras de hoje (Blocos 1 × 3, Conexões 2 × 3). "Largo" só liga se couber; se deixar de caber, volta a normal sozinho na tela.
5. **Escondido na edição, em Blocos e Conexões:** vira um quadradinho só com o ícone (altura da fileira) em vez de ocupar uma coluna. Retoque do CE1 §2. Nos outros grupos continua como está.
6. **Nomes no arquivo:** `botoes` fica fora de `controle` (o "Padrão" do desenho não apaga a escolha de app). `tamanhos` fica dentro de `controle` (o "Padrão" apaga junto).

## 3. Divisão em partes
| Parte | Nome para o Gustavo | Tamanho | Toca o host? | Depende de |
|---|---|---|---|---|
| **CC1** | Central › App de cada botão (parte 1 de 3): o notch abre o app escolhido (Windows e Linux) | M | **Sim** (`device.ps1`, `settings.ps1`, `settings-extra.ps1`) + Linux (`launch.js`, `main.js`) | Uma fase de host por vez |
| **CC2** | Central › App de cada botão (parte 2 de 3): escolher o app no lápis | M | Não | Contrato do §4 (pode rodar junto com a CC1; juntar **depois** dela) |
| **CC3** | Central › Blocos largos (parte 3 de 3): aumentar e diminuir Blocos e Conexões | M | Sim, pequeno (`settings-extra.ps1`) | Depois da CC1, da CC2 e das partes de interface das VPNs (`quick-toggles.tsx`) |

**Arquivos exclusivos:**
- CC1: `host/device.ps1`, `host/settings.ps1`, `host/settings-extra.ps1` (funções novas de `botoes`), `host/testes/botoes.test.ps1`, `linux/launch.js`, `linux/main.js`, `linux/testes/botoes.test.js`, `CONTRATOS.md` (§5, mensagens, §8.4), `linux/LEIAME.md`.
- CC2: `ui/src/lib/button-apps.ts`, `ui/src/components/button-app-sheet.tsx`, `control-edit.tsx`, `device-panel.tsx` (só `Tools`/`ToolButton`), `panel-view.tsx` (dica), `lib/settings.ts`, `contracts/messages.ts`, `lib/device.ts` (tipo), testes e cena `central-botoes`.
- CC3: `lib/control-layout.ts`, `control-edit.tsx`, `device-panel.tsx` (só `ControlsCard`), `quick-toggles.tsx`, `host/settings-extra.ps1` (`ConvertTo-ControlLayout`), `host/testes/controle.test.ps1`, testes e cena `central-tamanho`.

## 4. Contratos
### 4.1 `config.json` (Windows, seção `notch`) ↔ `notchConfig` / `notchConfigSave`
| Config (pt) | Interface (en) | Valores |
|---|---|---|
| `botoes` `{ <alvo>: { tipo: 'app', id, nome } }` | `buttonApps` `{ <target>: { kind: 'app', id, name } }` | alvo ∈ `settings`, `taskmgr`, `snip`; `id` = AppID do Menu Iniciar, `^[^\x00-\x1f\x7f]{1,300}\z` (o mesmo `$SHORTCUT_APP_PATTERN`); `nome` = 1 a 80 caracteres sem controle |
| `controle.tamanhos` `{ <id>: 2 }` (CC3) | `control.sizes` `{ <id>: 2 }` | id `^[A-Za-z]{1,24}$`, até 12; valor só `2` (1 = padrão, não se grava) |

```json
"botoes": { "snip": { "tipo": "app", "id": "{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\ShareX\\ShareX.exe", "nome": "ShareX" } },
"controle": { "ordem": {}, "escondidos": ["gameMode"], "tamanhos": { "wifi": 2 } }
```

**Regras do host do Windows:** só confere o formato (entrada inválida sai; seção inválida vale vazio; `tipo` diferente de `app` sai). `notchConfigSave` sem `buttonApps` = mantém o salvo. `notchConfig` sempre leva `buttonApps`, mesmo vazio: `{}` (objeto de verdade). Vazio não grava `botoes`. `tamanhos` segue as regras de `controle` (`Test-ControlLayoutSet` passa a contar `tamanhos`); `ConvertTo-UiControlLayout` sempre manda `sizes: {}`.

**Linux:** guarda `notch` como veio (CONTRATOS §8.4). `buttonApps` e `control.sizes` passam direto. O `kind` pode ser `'app'` (id de `.desktop`) ou `'known'` (`id` = nome do programa numa entrada da lista fixa daquele alvo no `launch.js`). Quem confere é o `launch.js` na hora de abrir.

**Espelho do celular:** `buttonApps` **não** entra no `SETTINGS_KEEP` (`phone/mirror.js`). `control.sizes` vai junto com `control` e o celular desenha igual.

### 4.2 Mensagens novas
- **H→U `launchResult`** `{ type: 'launchResult'; target: 'settings' | 'taskmgr' | 'snip'; ok: false; reason: 'missing' | 'failed'; app: string | null; fallback: boolean }`. Sai só quando o app escolhido não abriu.
- **H→U `launchOptions`** (só o Linux manda) `{ type: 'launchOptions'; options: Partial<Record<'settings'|'taskmgr'|'snip', { id: string; name: string }[]>> }`: programas conhecidos da lista fixa que existem no PATH, junto com cada `notchConfig`. A interface trata a falta como `{}`. **Nenhuma mensagem nova U→H.**
- `launch` continua igual (`{ type: 'launch'; target }`).

### 4.3 Como o host decide (`launch` com alvo `settings`, `taskmgr` ou `snip`)
**Windows**, `device.ps1`, ramo `'launch'`, antes do `$LAUNCH`:
1. Busca `$script:notchSettings.botoes[$target]`.
2. Se existe: `Update-StartApps`; com o id em `$script:startAppIds`, chama `Invoke-AppsAction ([pscustomobject]@{ type = 'appLaunch'; id = $id })` e encerra.
3. Sem o id: `Send-ToUi @{ type='launchResult'; target; ok=$false; reason='missing'; app=$nome; fallback=$true }` e segue para o padrão.
4. Erro no `Start-Process`: mesma coisa com `failed`.
5. Sem escolha: igual a hoje.

**Linux**, função pura nova em `launch.js`: `resolveButtonLaunch(target, choice, { appIds, table, pathVar, exists })` → `{ kind: 'app', id } | { kind: 'cmd', cmd, args } | { kind: 'default', reason: null | 'missing' }`. `known` só vale se `table[target]` tiver uma entrada com `cmd === id` que exista no PATH. O `main.js` lê `settings.notchSettings(config).buttonApps` a cada `launch`.

**Programas conhecidos no Linux:** entram **no fim** das listas (o padrão automático não muda). `snip`: `spectacle -r`, `ksnip`. `taskmgr`: `plasma-systemmonitor`. Cada entrada ganha `name`.

## 5. CC1: host do Windows e Linux
**Passos:**
1. **`settings-extra.ps1`:** `ConvertTo-ButtonApps($raw)`, `ConvertTo-UiButtonApps($b)` (vazio = `@{}`), `ConvertFrom-UiButtonApps($msg)` (`$null` sem o campo). Edit tool, BOM e fim de linha do arquivo. Nada de `chave = $(if ...)` sem `else` em tabela; variável de `if` começa com `$x = $null`.
2. **`settings.ps1`:** `Get-NotchSettings` (`botoes` só se não vazio); `Send-NotchSettings` (`buttonApps = ConvertTo-UiButtonApps $s.botoes`); `Save-NotchSettings` (sem o campo mantém; vazio não grava).
3. **`device.ps1`:** a regra do §4.3. [S: conferir a ordem de carga de `apps.ps1` no `notch2.ps1`; se precisar, chamar pelo `$script:REMOTE_LAUNCHER`, como o `shortcuts.ps1`.]
4. **`linux/launch.js`:** entradas novas no fim das listas e `name` em cada uma; `resolveButtonLaunch` e `knownOptions(table, pathVar, exists)`; `createLauncher` ganha `getChoice(target)`, `appExists(id)`, `launchApp(id)` e `onResult(msg)` (sem eles, comportamento igual ao de hoje).
5. **`linux/main.js`:** liga o launcher ao `config` e a uma instância de `createApps` (hoje ela nasce dentro do Dock: preferir uma só e passar ao Dock [S]); manda `launchOptions` junto com cada `notchConfig`; `launchResult` pelo `send`.
6. **`CONTRATOS.md`:** §5 (linha `botoes`/`buttonApps`), mensagens (`launchResult`, `launchOptions`), §8.4.
7. **`linux/LEIAME.md`:** 3 linhas sobre a escolha e o `.desktop` próprio.

**Testes (executora):**
- Parser e BOM em `settings.ps1`, `settings-extra.ps1` e `device.ps1`.
- `host/testes/botoes.test.ps1` (padrão do `controle.test.ps1`): lixo vira vazio; `tipo` desconhecido, alvo fora da lista, id com caractere de controle e `nome` grande saem; vazio sai `"buttonApps":{}`; `Save-NotchSettings` simulado (sem o campo mantém, com o campo troca, vazio não escreve `botoes`); ramo `launch` com stubs (escolhido presente → abre o app e não o padrão; ausente → `launchResult missing` + padrão; sem escolha → padrão; `lock` e energia iguais).
- `estilo.test.ps1`, `controle.test.ps1`, `host-lint.ps1` e os demais `*.test.ps1` ligados.
- Linux: `npm test` em `notch2/linux`, com `testes/botoes.test.js` novo (`resolveButtonLaunch` para app presente, ausente, `known` presente, `known` fora da lista (ex.: `rm`) → padrão, `known` fora do PATH → padrão; `knownOptions`; 1º candidato de cada alvo não mudou); `energia.test.js` e `sistema.test.js` passando.

## 6. CC2: interface, escolher o app no lápis
**Passos:**
1. **`lib/button-apps.ts` (puro):** tipos `ButtonTarget`, `ButtonApp = { kind: 'app' | 'known'; id; name }`, `ButtonApps`; `BUTTON_TARGETS`; `normalizeButtonApps(raw)`; `setButtonApp(map, target, app | null)`; `defaultAppName(target, platform)` (Windows = "Captura de Tela" / "Gerenciador de Tarefas" / "Configurações"; Linux = "Automático (o 1º que existir)"); `buttonTitle(target, app)` (ex. "Captura de tela · ShareX"); `launchNotice(msg)` (ex. "ShareX não foi achado · abri o padrão").
2. **`lib/settings.ts`:** `buttonApps` em `NotchSettings`, `DEFAULT_SETTINGS` (`{}`), `normalizeSettings`, `RawNotchSettings`.
3. **`contracts/messages.ts`:** `launchResult` e `launchOptions` (H→U).
4. **`button-app-sheet.tsx`:** folha na coluna da direita (`PanelSheet`, `sheetHost`, como em `quick-toggles.tsx`). Título "Abrir com · Captura"; 1ª linha "Padrão do sistema (<nome>)"; no Linux, seção "Programas conhecidos" (de `launchOptions`); "Apps" com busca (`searchApps`; campo com `useTypingField(onTyping)`, regra do NOACTIVATE) e a lista de `useApps().apps`, com `watch(true)` enquanto aberta. Escolhido em negrito; clicar escolhe, salva e fecha. Rodapé: "Não achou? Crie um atalho no Menu Iniciar (Windows) ou um .desktop em ~/.local/share/applications (Linux)". Esc fecha a folha antes de sair da edição. Sem animação em loop.
5. **`control-edit.tsx`:** `EditSlot` ganha `onPickApp?: () => void`; com ele, selo "app" (`AppWindow`, 14 px, canto de baixo à esquerda, `data-edit-app={id}`), que não esconde (para o evento). `title` "Escolher o app que abre".
6. **`device-panel.tsx` (`Tools`):** estado da folha aberta; `onPickApp` só para `settings`, `taskmgr` e `snip`, e só sem `useRemote()`; `ToolButton` com `title={buttonTitle(...)}`; recebe `buttonApps` e `onButtonAppsChange` pelas props (`NoteTab` → `DevicePanel` → `Tools`).
7. **`panel-view.tsx`:** passa `settings.buttonApps` e `onButtonAppsChange={(b) => saveSettings({ ...settings, buttonApps: b })}`. Dica da edição: "Clique esconde · arraste muda de lugar · ▢ troca o app". O "Padrão" do desenho **não** mexe em `buttonApps`.
8. **Aviso:** guarda o último `launchResult` por 5 s; o título do grupo "Windows ↗"/"Sistema ↗" troca pelo aviso em âmbar (`text-amber-300`, sem animação).
9. Celular: nada muda.

**Testes (executora):**
- `npx tsc -b --noEmit`, `npm run lint`, `node --test tools/testes/*.test.mjs`, `test:phone`.
- `tools/testes/central-botoes.test.mjs`: `normalizeButtonApps` (lixo, alvo `lock`, `kind` estranho e id com `\n` saem); `setButtonApp`, `buttonTitle`, `launchNotice`, `normalizeSettings({}).buttonApps` = `{}`; selo app só com `onPickApp`; `onPickApp` condicionado a `!useRemote()`; folha sem `animate-`/`infinite`; `buttonApps` fora do `SETTINGS_KEEP` de `phone/mirror.js`.
- Prévia `PREVIEW_SLOT=161`, cena `tools/scenes/central-botoes.mjs` (M e G, Padrão e Floresta): `botoes-selo`, `botoes-escolher` (filtro "sha" → ShareX → `notchConfigSave` com `buttonApps.snip`), `botoes-padrao`, `botoes-linux` (Flameshot `kind: 'known'`), `botoes-aviso` (5 s), `botoes-esc`, `botoes-celular`; `document.getAnimations()` sem `iterations: Infinity`.

## 7. CC3: blocos largos (Blocos e Conexões)
**Edição:** alça "↔" (`MoveHorizontal`, 14 px, canto de baixo à direita, `data-edit-size={id}`); clique alterna normal ↔ largo; acesa quando largo; sem espaço, apagada com `title` "Sem espaço nesta fileira: esconda um item para aumentar". Shift+→ aumenta, Shift+← diminui. Escondido (só Blocos e Conexões): quadradinho com o ícone, altura da fileira, 35% de opacidade, tracejado, selo +, 0 colunas. Fora da edição, o largo ocupa 2 colunas com o mesmo conteúdo.

**Regra do espaço (pura, `lib/control-layout.ts`):**
- `SIZE_GROUPS = { tiles: { cols: 3, rows: 1, fill: 'stretch' }, connections: { cols: 3, rows: 2, fill: 'align' } }`.
- `packRows(spans, cols)`: em ordem, sem reordenar; item que não cabe vai para a próxima fileira.
- `fitSizes(group, visible, layout)` → `Map<id, 1|2>`: aplica os largos; se passar de `rows`, volta a normal o **último** largo até caber. Vale sempre na tela, inclusive no celular e com item que apareceu depois (VPN).
- `canWiden`, `toggleSize`. `ControlLayout` ganha `sizes`; `normalizeControlLayout`, `compactLayout` e `isDefaultLayout` contam `sizes`. Ação da edição que causaria estouro grava junto os tamanhos já encaixados.

**Desenho:** Blocos e Conexões trocam o `grid` por fileiras do `packRows` (`flex`, gap de hoje). Blocos sem nenhum largo = igual a hoje. Conexões com espaçador no fim da fileira para as colunas continuarem alinhadas. **Sem `sizes`, igual ao de hoje** (medir larguras na cena).

**Host (`settings-extra.ps1`):** `ConvertTo-ControlLayout` aprende `tamanhos` (ids `^[A-Za-z]{1,24}$`, até 12, valor só `2`; lista de 1 item continua tabela). `Test-ControlLayoutSet` conta `tamanhos`. `ConvertTo-UiControlLayout` manda `sizes` (`@{}` no padrão). `ConvertFrom-UiControlLayout` lê `sizes`.

**Testes (executora):**
- `controle-editavel.test.mjs`: `packRows`, `fitSizes` ([2,2,1,1] em 3×2 cabe só com um largo), `canWiden`, `toggleSize`, `normalizeControlLayout` com `sizes` inválidos, `compactLayout`/`isDefaultLayout` com `sizes`.
- Host: parser; `controle.test.ps1` cobre `tamanhos`; `host-lint`.
- Prévia `PREVIEW_SLOT=162`, cena `central-tamanho.mjs` (M e G; Padrão e Floresta): `tamanho-padrao` (±1 px de hoje), `tamanho-largo`, `tamanho-sem-espaco`, `tamanho-conexoes` (altura do cartão não muda), `tamanho-estouro`, `tamanho-edicao`, `tamanho-celular`, `tamanho-modos`.
- Regressão: cena `controle-editavel` no slot 163; trocar por invariantes novas só o que quebrar de propósito (escondido virou quadradinho).

## 8. Roteiro no notch real (com o Gustavo, numa rodada)
1. Reabrir o notch: aba Controle igual a antes.
2. Lápis → Captura → selo app → escolher ShareX (ou outro) → Captura abre o app; `> captura` também.
3. Tarefas → outro app → o menu do ⊞ abre o mesmo.
4. App sumido → aviso no título do grupo + abre a Captura do Windows.
5. Celular: sem selo, nada da escolha aparece.
6. "Padrão" do desenho: a escolha de app continua.
7. Tamanho: esconder Modo Jogo, alargar o Wi-Fi; mostrar o Modo Jogo de novo → Wi-Fi volta a normal sozinho; Tailscale largo; altura igual em M, G, Dock e Modo fino.
8. Reiniciar o notch: escolha e tamanhos ficam.
9. Linux (se der): Flameshot por "Programas conhecidos" abre em `flameshot gui`.

## 9. Riscos
- **Conflito com as VPNs:** `quick-toggles.tsx`, `contracts/messages.ts`, `CONTRATOS.md` e `notch2.ps1`. Quem vier depois mantém `arrangeGroup`/`EditSlot` e a VPN.
- **Ordem de carga do host** (`device.ps1` chamando funções de `apps.ps1`) [S].
- **Linux:** uma instância só de `createApps`.
- **Flameshot pelo `.desktop`** abre só a bandeja: por isso "Programas conhecidos".
- **App sem entrada no Menu Iniciar / sem `.desktop`** não aparece (a dica explica).
- **Busca no notch NOACTIVATE:** `useTypingField`; sem foco, a lista continua usável.
- **PowerShell 5.1:** tabela vazia `{}`, lista de 1 item, `$(if)` virando `{}`, BOM.
- **Mudança no que já existe:** o quadradinho do escondido quebra checagens da cena `controle-editavel` de propósito: trocar por invariantes.

## 10. Perguntas ao Gustavo (valem as recomendações)
1. Escolher o app pelo lápis da aba Controle? **Sim.**
2. A escolha vale em todo lugar (botão, busca `>`, menu do ⊞)? **Sim.**
3. App sumido: avisa e abre o padrão? **Sim.**
4. Só Captura, Tarefas e Config. trocam de app? **Sim.**
5. Tamanho só normal e largo, só em Blocos e Conexões? **Sim.**
6. Escondido de Blocos e Conexões vira quadradinho na edição? **Sim.**
7. Fazer as três partes? **Sim** (a CC3 por último).

## 11. O que só o Gustavo testa
- O roteiro do §8 no notch real (mouse e touchpad).
- O Linux real (Flameshot e gerenciador próprio).
