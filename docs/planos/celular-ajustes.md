# Celular › Ajustes pelo celular (NI4)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (21/12/2026, Opus, só leitura), sobre a `main` em `167ca43` (v0.8.0). **[V]** = conferido no código; **[S]** = suposição a confirmar. **Substitui a §NI4 de `docs/planos/celular-notch-inteiro.md`.** A arquitetura do espelho (§0 a §4 daquele plano) e as partes NI1, NI2 e NI3 continuam valendo. Slots de prévia: **142** (NI4a) e **143** (NI4b); o 140 e o 141 já são do `desempenho.md` [V].
> **Status:** pronto; as perguntas do §8 esperam o ok do Gustavo (sem resposta, vale a recomendação).

| Código | Nome para o Gustavo | Tamanho | Mexe no host |
| :--- | :--- | :--- | :--- |
| NI4a | Celular › Ajustes pelo celular (parte 1 de 2): base, Geral, Aparência, Claude e Módulos | M | sim (roda sozinha no host) |
| NI4b | Celular › Ajustes pelo celular (parte 2 de 2): Indicadores, Estilo e Neko | P/M | não |

É a última parte de "O notch inteiro no celular". **Ordem: NI4a → NI4b, uma de cada vez** (mesmos arquivos da interface do celular).

## 0. Estado real [V]

- **App do celular, detalhe de um note** (`ui/src/phone/phone-app.tsx` › `NoteDetail`). Abas fixas (`NOTE_TABS` em `phone-logic.ts`): Agora, Controle, Apps, Tela, Energia e **Ajustes**. A aba Ajustes de hoje só tem o `PushCard` e o `Connection`: são ajustes **do app**, não do notch.
- **Espelho:** `PhoneNotch` (`phone/notch-remote.tsx`) só monta nas abas Agora e Controle (`mirrored = mirrorOn && (tab === 'now' || tab === 'control')`), com `RemoteContext` e `RemoteCaps`. O `RemoteCaps` troca as capacidades pelas de `remoteCapabilities()`: só as `keep` valem; `dock`, `fps`, `transparency`, `aiChat` e `work` viram `false`.
- **Ajustes já chegam ao celular:** `notchConfig` é `mirror`. A ponte (`phone/mirror.js`, `SETTINGS_KEEP`) só deixa passar `size`, `layout`, `variant`, `thin`, `openPanel`, `closed`, `sound`, `focusMinutes`, `meetingAlerts`, `autoQueue`, `usageAlerts`, `usageAccounts`, `neko`, `style`, `modules` e `control`. `phone`, `api`, `winKey`, `hideTaskbar`, `dock`, `keyOsd` e `desktopClick` nunca saem do PC. Na volta, `notchConfig {}` é `relay` (pede o reenvio) e `notchConfigSave` é `drop` (`lib/remote.ts`).
- **Como o PC salva** (`host/settings.ps1` › `Save-NotchSettings`): recebe o **conjunto inteiro** e remonta **todas** as chaves pelas `ConvertFrom-Ui*` (`settings-extra.ps1`); chave ausente vira o padrão (sem `phone` → ponte **desligada**). Por isso o celular **não pode** usar `notchConfigSave`.
- Cada `ConvertFrom-Ui*` lê só a sua chave (`ConvertFrom-UiLayout`, `-UiVariants`, `-UiThin`, `-UiOpenPanel`, `-UiUsageAlerts`, `-UiNeko`, `-UiStyle($msg, $current)` (lixo → mantém), `-UiModules`): dá para juntar chave por chave em cima do salvo.
- **Volta do celular no host** (`host/phone-mirror.ps1`): `Invoke-PhoneUiPass` → `ConvertTo-PhoneUiMessage` (switch por tipo, remonta só os campos validados; `$confirm` vem do pedido) → recusa no Modo Jogo e na tela cheia o que não está em `Test-PhoneUiLight` → `Invoke-UiMessage`. Na ponte: `RULES` em `phone/relay.js` (`light`, `needsConfirm`). Na interface: `relayBody` em `phone/mirror-core.ts`. Um teste compara as três listas (`ui/tools/testes/notch-remoto.test.mjs`).
- As páginas de Ajustes do PC (`components/settings-*.tsx`) são grades de 760 px, texto de 11 px, detalhes no `title` (hover); `SettingsClaude` tem botões que instalam e removem hooks e status line.
- O PC recebe `notchConfig` a qualquer hora e a tela de Ajustes aberta se atualiza (`useNotchSettings`).

## 1. Decisões

1. **Tipo novo `notchConfigPatch { patch }`**, só pelo caminho do celular, com **só as chaves de cima que mudaram**. PC e celular ao mesmo tempo só brigam na mesma chave.
2. **O host junta em cima do salvo, chave por chave** (`Merge-PhoneSettings`). Ele nem lê as chaves de fora da lista: `celular`, `api`, `teclaWin`, `dock`, `atalhos` e as outras **não são remontadas**.
3. **Não passa pelo `Invoke-UiMessage`**: o `Invoke-PhoneUiPass` chama `Merge-PhoneSettings` direto. `notchConfigPatch` vindo da interface do PC é ignorado.
4. **Telas próprias no celular** (linhas grandes), reaproveitando listas e lógica pura (`STYLE_PRESETS`, `MODULES`, `USAGE_LEVELS`, `BUILTIN_SKINS`…), não os componentes do PC. **Zero mudança visual no PC.**
5. **Onde fica:** a aba **Ajustes** do app ganha no topo o bloco **"Notch do PC"** (só com o espelho ligado), com linhas que abrem cada tela ("‹ Ajustes" volta); embaixo, avisos e conexão. Com o espelho desligado: "Para mudar os ajustes do notch daqui, ligue 'Notch inteiro no celular' no PC (Ajustes › Celular)". Nada liga isso pelo celular.
6. **Atalho "Notch do PC: Normal | Fino"** na aba Agora (fileira embaixo da faixa de problema); também em Aparência.
7. **Muda pelo celular (lista fechada, igual nas três pontas):** `size`, `layout`, `variant`, `thin`, `openPanel`, `closed`, `sound`, `focusMinutes`, `meetingAlerts`, `autoQueue`, `usageAlerts`, `neko`, `style`, `modules` (sem `chat` e `work`).
8. **Nunca muda pelo celular:** `phone` inteiro; `api`, `shortcuts`, `winKey`, `keyOsd`, `hideTaskbar`, `dock`, `desktopClick`, `usageAutoRefresh`; `usageAccounts`, `control`, posição e telas; módulos `chat` e `work`.
9. **Notch ↔ Dock só com confirmação** (`confirm`, como ligar o Modo Jogo).
10. **Nada passa no Modo Jogo nem na tela cheia** (`light: false`): ponte 409 `jogo` e o host recusa de novo; no celular, "Modo Jogo no PC: os ajustes voltam quando ele desligar" e tudo desativado (`useGameMode`).
11. **Consentimento:** junto do "Notch inteiro no celular", sem chave nova; só o aviso do ajuste muda.
12. **Capacidades reais do PC:** as telas ficam **fora** do `RemoteCaps` (dentro do `RemoteContext`) e usam `useCapabilities()`; "Dock" só com `dock`, FPS só com `fps`; módulo indisponível aparece como "indisponível".
13. **Log:** ponte `celular (notch): notchConfigPatch ok|recusado (<motivo>)`; host `Celular (notch): ajustes mudados (<chaves>)`, **nunca valores**.

## 2. Contratos

### 2.1 Volta (U→H): `notchConfigPatch`
- `{ type: 'notchConfigPatch', patch: { <chaves da lista>: valor } }` por `POST /api/ui { message, confirm? }`; `confirm: true` obrigatório com `layout`.
- `patch`: objeto com **1 a 14 chaves, todas da lista**. Chave fora (`phone`, `Phone`, `api`, `__proto__`…) recusa **o pedido inteiro** com 400 `campo`. TS e ponte montam objeto novo, nunca espalham o que veio.

| Chave | Formato aceito (TS `relayBody` = ponte `RULES` = host `ConvertTo-PhoneUiMessage`) |
| :--- | :--- |
| `size` | `'P' \| 'M' \| 'G'` |
| `layout` | `'notch' \| 'dock'`, só com `confirm` (senão 400 `confirmacao`) |
| `variant` | objeto com **os dois**: `notch ∈ {neko, strip}` e `dock ∈ {neko, full}` |
| `thin`, `sound`, `meetingAlerts`, `autoQueue` | booleano |
| `openPanel` | `'hover' \| 'click'` |
| `focusMinutes` | `25 \| 50` (inteiro) |
| `closed` | objeto, chaves ⊆ `mascot,time,seconds,media,limit,system,queue,fps,usage,agents,battery`, booleanos |
| `usageAlerts` | `{ on: boolean, levels: [] }` com os dois; `levels` ⊆ `50,75,90,95`, sem repetir |
| `modules` | objeto, chaves ⊆ `MODULE_IDS` **menos** `chat` e `work`, booleanos |
| `neko` | objeto; ponte e TS conferem o raso (chaves ⊆ `glow, moods, species, accessories, gestures`); o host valida pelo `ConvertFrom-UiNeko`; o celular manda o `neko` inteiro que recebeu |
| `style` | objeto, chaves ⊆ `dockSameAsNotch, notch, dock, limitOnEdge`; o host valida pelo `ConvertFrom-UiStyle` (lixo → mantém) |

- **Ponte:** 202; 400 `tipo`/`campo`/`confirmacao`; 409 `desligado`/`fechado`/`jogo`; 413 (> 16 KB); 429 (30 em 10 s por aparelho).
- **Host, regras:** `-is [bool]`, `-cin`/`-ccontains`; chaves de `$patch.PSObject.Properties.Name` contra `$PHONE_SETTINGS_KEYS` (`-ccontains`); `focusMinutes` com `-is [int] -or -is [long]`; devolve `@{ type = 'notchConfigPatch'; patch = [pscustomobject]<só o validado> }`; um `case` por linha `'notchConfigPatch' {` (o teste das três listas conta).
- **Host, aplicação** (`Merge-PhoneSettings $patch`, em `host/phone-settings.ps1`):
  1. Sai se `$script:notchSettings` for `$null`.
  2. Copia a seção atual (rasa; `fechado` e `modulos` copiados de novo antes de mexer).
  3. Por chave presente: `size` → `tamanho`; `layout` → `modo` (`ConvertFrom-UiLayout`); `variant` → `variante`; `thin` → `fino`; `openPanel` → `abrirPainel`; `closed` → só os itens que vieram (`$CLOSED_UI`); `sound`/`meetingAlerts`/`autoQueue` → `som`/`reunioes`/`filaAuto`; `focusMinutes` → `foco`; `usageAlerts` → `avisosUso`; `neko` → `ConvertFrom-UiNeko`; `style` → `estilo` (`ConvertFrom-UiStyle $patch $atual.estilo`); `modules` → só os ids que vieram, **pulando `chat` e `work`** (`$MODULE_UI`).
  4. Troca `$script:notchSettings` pela cópia e chama `Complete-NotchSettingsSave`.
  5. Loga as chaves.
- **`Complete-NotchSettingsSave`** (`settings.ps1`): as 4 linhas do fim do `Save-NotchSettings` (`Save-NotchSection; Use-NotchSettings; Send-NotchSettings; Update-QueueDispatch`) viram função chamada pelos dois caminhos. O PC não muda.
- **Interface:** `contracts/messages.ts` ganha `{ type: 'notchConfigPatch'; patch: PhoneSettingsPatch }`; `RELAY_KIND.notchConfigPatch = 'relay'`; `notchConfigSave` continua `drop`.

### 2.2 Ida (H→U)
Nada novo: o `Send-NotchSettings` do fim passa pelo tee e chega como `notchConfig`.

### 2.3 Confirmação no celular (lógica pura em `ui/src/lib/remote-settings.ts`)
- `settingsPatch(prev, next)`: chaves da lista cujo `JSON.stringify` mudou (em `modules`, sem `chat`/`work`); nada → `null`.
- Junta por 400 ms (`mergePatch`) num pedido só; na tela o valor novo aparece na hora (camada `applyPatch`).
- **Chegou** = veio um `notchConfig` novo depois do envio: a camada some.
- **Não chegou em 5 s:** a camada some e aparece "Não chegou ao PC. Tente de novo." (sem comparar valores: o host normaliza).

### 2.4 Aviso do ajuste no PC
`settings-phone-mirror.tsx`: "Leva os prompts, a fila de prompts, resumos e diffs das sessões do Claude ao celular pareado, **e deixa o celular mudar a aparência, o Neko e os módulos do notch (nunca os ajustes do Celular, do Teclado, do Dock nem a API)**." A linha "Neste PC, isso inclui as da empresa." continua.

## 3. NI4a — base, Geral, Aparência, Claude e Módulos (M, host)

**Objetivo:** tipo novo nas três pontas, junção no host, bloco "Notch do PC" com 4 telas e o atalho Normal/Fino na Agora.

**Telas (fonte ≥ 14 px, linha inteira clicável, alvo ≥ 44 px):**
- **Geral:** Tamanho (Pequeno/Médio/Grande), Painel (Passar/Clicar), Foco (25/50 min), Avisar reuniões.
- **Aparência:** Modo (Notch | Dock; Dock só com a capacidade `dock`; tocar abre um `ConfirmStep`: "Virar Dock no PC? O notch vai para a base da tela e a barra do Windows pode sumir. Para voltar, escolha Notch aqui."); "Em repouso" só da variante do modo atual (Faixa/Neko no Notch, Completo/Neko no Dock); Modo fino.
- **Claude e uso:** Som do Claude; Oferecer a fila ao terminar (desativado com o módulo Fila desligado); Avisos de uso (chave + fichas 50/75/90/95). Sem botões de hooks e status line.
- **Módulos:** os 11 sem Chat e Trabalho; `info.detail` escrito embaixo do nome; indisponível pela capacidade real = desativado com "indisponível".

**Arquivos (exclusivos da NI4a):**
- **Host:** `notch2/host/phone-settings.ps1` (**novo**, BOM: `$PHONE_SETTINGS_KEYS`, `$PHONE_SETTINGS_MODULES_OUT = 'chat','work'`, `Merge-PhoneSettings`); `notch2/host/notch2.ps1` (**1 linha**, carregar depois do `phone-mirror.ps1`); `notch2/host/phone-mirror.ps1` (`case 'notchConfigPatch'` e o desvio no `Invoke-PhoneUiPass`); `notch2/host/settings.ps1` (`Complete-NotchSettingsSave`); `notch2/host/testes/celular-ajustes.test.ps1` (**novo**). BOM e fim de linha do arquivo.
- **Ponte:** `notch2/phone/relay.js` (`RULES.notchConfigPatch`: `light: false`, `needsConfirm: (m) => 'layout' in m.patch`) e o teste das regras.
- **Interface:** `ui/src/contracts/messages.ts`, `ui/src/lib/remote.ts`, `ui/src/phone/mirror-core.ts` (`relayBody` com o validador); **novos** `ui/src/lib/remote-settings.ts`, `ui/src/phone/remote-settings.tsx` (bloco, navegação, `useRemoteSettingsSave`) e `ui/src/phone/remote-settings-pages.tsx` (4 telas); `ui/src/phone/notch-remote.tsx` (`RemoteTab` ganha `'settings'`, telas fora do `RemoteCaps`, fileira Normal/Fino; se passar de ~320 linhas, a fileira vai para `remote-views.tsx`); `ui/src/phone/phone-app.tsx` (`mirrored` inclui `settings`; texto com espelho desligado); `ui/src/components/settings-phone-mirror.tsx` (só o texto); `ui/tools/testes/notch-remoto.test.mjs`.
- **Cena nova:** `ui/tools/scenes/celular-notch-ajustes.mjs` (`PREVIEW_SLOT=142`), na montagem da `celular-notch-fila.mjs`.
- **Docs:** `notch2/CONTRATOS.md` §2.2, §2.11, §9.

**Passos:**
1. `remote-settings.ts` e `messages.ts`; depois `remote.ts` (o `tsc` aponta o `relayBody` incompleto).
2. `mirror-core.ts › relayBody`: `layout` sem `options.confirm` → `null`; com → `confirm: true`.
3. `relay.js`: a regra com as mesmas constantes; objeto novo, sem `{...m.patch}`.
4. Host: `settings.ps1`, `phone-settings.ps1` + linha no `notch2.ps1`, `phone-mirror.ps1`. Constantes globais em MAIÚSCULAS e locais com outro nome; nada de `$(if …)` sem `else` em tabela (`host-lint`, checagem 10).
5. `remote-settings.tsx`, `remote-settings-pages.tsx`, `notch-remote.tsx`, `phone-app.tsx`.
6. Aviso, testes, cena, `CONTRATOS.md`.
7. Conferir que o `switch` do `Invoke-UiMessage` ignora tipo desconhecido.

## 4. NI4b — Indicadores, Estilo e Neko (P/M, só interface)

Mais 3 telas no bloco, sem mudança de contrato (`closed`, `style` e `neko` já passam na NI4a).
- **Indicadores:** um interruptor por item de `closed`; "Segundos" desativado sem a hora; Fila, Uso e Agentes desativados com o módulo desligado; FPS só com a capacidade real `fps`; Modo fino como atalho.
- **Estilo:** temas prontos (`STYLE_PRESETS`) e "Dock igual ao notch"; fundo pelas amostras (`BACKGROUND_SWATCHES`); borda (ligada, cor do humor / neutra / amostras `ACCENT_SWATCHES`, largura 1/2); brilho (ligado, cor, suave/média/forte); "Limite na borda". **Sem seletor de cor livre.** Com `transparency` real `false`, o fundo em degradê some, como no PC.
- **Neko:** brilho geral, gestos (nenhum / só nos eventos / todos); humores liga/desliga ("De boa" sempre ligado); bicho pela `BUILTIN_SKINS` (bicho importado aparece "Do PC (<id>)"). **Enfeites e cor por humor ficam no PC.**
- **Arquivos:** `ui/src/phone/remote-settings-pages.tsx` (ou `remote-settings-look.tsx` novo se passar de ~350 linhas), `ui/src/phone/remote-settings.tsx` (3 linhas), `ui/tools/testes/notch-remoto.test.mjs`, cena nova `ui/tools/scenes/celular-notch-ajustes-visual.mjs` (`PREVIEW_SLOT=143`).

## 5. Testes da executora (modo leve do `executor.md`)

**Interface (`notch2/ui`), nas duas partes:** `npx tsc --noEmit`, `npm run lint`, `node --test tools/testes/notch-remoto.test.mjs tools/testes/phone.test.mjs tools/testes/ajustes.test.mjs tools/testes/abas.test.mjs`. Casos novos (NI4a):
- As três listas de chaves (TS, `relay.js`, `phone-settings.ps1`, por regex) iguais; `notchConfigPatch` nas três listas de relay.
- `relayBody` válido: `{thin:true}`, `{size:'G'}`, `{modules:{docker:false}}`, `{layout:'dock'}` com `confirm`. `null`: `{}`, `{phone:{…}}`, `{api:…}`, `{Phone:…}`, `{__proto__:…}` (via `JSON.parse`), `{modules:{chat:false}}`, `{layout:'dock'}` sem `confirm`, `{variant:{notch:'neko'}}` sem `dock`, `{focusMinutes:30}`, `{thin:'sim'}`, `{usageAlerts:{on:true,levels:[60]}}`. `notchConfigSave` continua `drop`.
- `settingsPatch`: `phone.mirror` e `size` juntos → só `size`; `modules.chat` → `null`; nada → `null`. `mergePatch` junta; `applyPatch` não altera o original.

**Ponte (NI4a):** `npm run test:phone`: 202 com arquivo em `interface\` contendo **exatamente** `{type, patch}` e só as chaves enviadas; `layout` sem `confirm` → 400 `confirmacao`; `modo-jogo.ativo` (de teste) → 409 `jogo`; chave proibida / `__proto__` / `modules.chat` → 400 `campo`; 17 KB → 413; 409 `desligado`/`fechado`. **Sentinela:** `"SEGREDO-AJUSTE"` dentro de `style`, aceito e recusado, nunca no `ponte.log`.

**Host (NI4a, PS 5.1):** parser de `phone-settings.ps1`, `phone-mirror.ps1`, `settings.ps1`, `notch2.ps1`. `celular-ajustes.test.ps1` (molde do `fino.test.ps1`, `config.json` em pasta temporária):
1. `{thin:true}` → `fino` verdadeiro; `celular`, `api`, `teclaWin`, `dock`, `atalhos`, `contasUso`, `controle`, `esconderBarra`, `avisoTeclas`, `desktopClique` e `usoAoVivo` **idênticos** (`ConvertTo-Json -Depth 10` antes e depois), com `celular.ligado` e `notchInteiro` ligados no começo.
2. Chave proibida, `Phone` com maiúscula ou patch vazio → `$null` com `campo`; nada muda.
3. `modules {claude:false, chat:false, work:false}` direto no `Merge-PhoneSettings` → só o `claude` muda.
4. `layout` sem `$confirm` → `confirmacao`; com → `modo = dock`.
5. `$script:gameOn = $true` (e depois `$script:fullscreen`): pedido válido em `interface\` recusado, `Merge` não roda.
6. `size 'X'`, `focusMinutes 30`, `thin 'sim'`, `variant {notch:'full', dock:'neko'}` → `campo`.
7. `style` com lixo → `estilo` igual.
8. `usageAlerts {on:true, levels:[90]}` → grava `[90]` como lista (armadilha do PS que desembrulha lista de um item).
9. `$script:logLines` com `ajustes mudados (thin)`, nunca valor nem "SEGREDO-AJUSTE".
10. Fluxo inteiro por arquivo em `interface\` → `Send-NotchSettings` uma vez.

Também: `celular-espelho`, `celular-vigias`, `fino`, `modos`, `estilo`, `neko`, `controle`, `bateria-fechada`, `capacidades-modulos`, `host-lint`, `cs-bundle`.

**Cenas (escrever; a orquestradora roda):**
- `celular-notch-ajustes` (142): espelho desligado = texto; ligado = 4 linhas; Tamanho → Grande faz o host falso ler `{size:'G'}` sozinho e devolver `notchConfig`; Dock → confirmação → `confirm`; Módulos sem Chat e Trabalho; Normal/Fino na Agora manda `{thin:true}`; `modo-jogo.ativo` = aviso e desativado; host mudo = "Não chegou ao PC" e o valor volta; sem rolagem lateral em 360 e 412 px.
- `celular-notch-ajustes-visual` (143): FPS escondido sem a capacidade; tema pronto → `{style}`; bicho importado "Do PC"; 360 px.

**Na junção (orquestradora):** `npm run build`, cenas 142/143, `celular-notch` (76), `celular-notch-note` (77), `celular-notch-fila` (79). Cenas do PC **antes e depois, com hash dos PNG iguais**: `base`, `abas-topo`, `botoes` e as de Ajustes; só o texto do aviso em Ajustes › Celular muda.

## 6. Roteiro no notch real (Avell + Android, "Notch inteiro no celular" ligado; reabrir o notch e recarregar o app)

1. Aba Ajustes do celular: "Notch do PC". Espelho desligado no PC: só o texto.
2. Geral › Tamanho Grande: o notch muda em ≤ 2 s; os Ajustes do PC abertos acompanham.
3. Agora › "Fino" e "Normal".
4. Aparência › Dock: confirmação; vira Dock (a barra do Windows segue o que o Dock lembra); voltar para Notch pelo celular.
5. Claude e uso: desligar o Som do Claude e conferir no PC.
6. Módulos: desligar Docker (some no PC e na aba Controle do celular) e religar.
7. (NI4b) Tema pronto, borda e brilho mudam no PC; Neko: desligar um humor e trocar o bicho.
8. Modo Jogo: aviso no celular e nada muda.
9. Notch fechado no PC: faixa "Notch fechado no PC"; mudar um ajuste mostra "Não chegou ao PC" e o valor volta.
10. Depois: Ajustes › Celular, Teclado, Dock e Atalhos do PC iguais; `config.json` sem chave nova.
11. Logs: só `ajustes mudados (<chaves>)` no notch e `notchConfigPatch ok|recusado` na ponte.

## 7. Riscos

- **Chave ausente vira padrão no `Save-NotchSettings`:** junção chave por chave; `variant`/`usageAlerts` exigem as duas metades; teste 1 compara as chaves de fora.
- **Refazer o fim do `Save-NotchSettings`:** extração pura, coberta pelos testes de modos, estilo, Neko, fino, controle e bateria.
- **Lista de um item desembrulhada no PS 5.1** (`levels`): teste 8.
- **Dock à distância** pode esconder a barra de quem está no PC: confirmação; desfaz pelo celular.
- **Cada pedido regrava o `config.json` e reaplica tudo** (`Set-NotchZoom` → `Restore-NotchPlace`): 400 ms de junção e 30 em 10 s seguram rajadas [S: conferir no real que o notch não pisca].
- **PC e celular ao mesmo tempo:** quem salva por último ganha, só na mesma chave; a tela de Ajustes do PC manda o conjunto inteiro e pode desfazer uma mudança do celular de milissegundos antes. Aceitável.
- **O espelho corta textos em 200 caracteres:** nenhum valor da lista passa disso [V para cores e ids].
- **"Chegou" = qualquer `notchConfig` novo:** um recusado pode parecer aceito, mas a tela volta ao valor do PC sozinha.
- **Segurança:** o celular não liga Celular, API, Teclado, Atalhos nem Chat/Trabalho; três camadas conferem e o host nem lê essas chaves; o espelho só existe se o PC ligou "Notch inteiro no celular"; Tailscale, dono e token continuam na frente.

## 8. Perguntas para o Gustavo (com recomendação)

1. **Onde ficam os ajustes do notch no celular?** Recomendo **dentro da aba Ajustes do app** (bloco "Notch do PC" no topo). Alternativa: uma 7ª aba (apertada).
2. **Chave própria "Deixar o celular mudar os ajustes"** ou junto do "Notch inteiro no celular"? Recomendo **junto**, com o aviso novo (§2.4).
3. **Notch ↔ Dock pelo celular:** recomendo **sim, com confirmação**.
4. **Aviso no PC quando o celular muda um ajuste?** Recomendo **não** (o PC já mostra a mudança e o log registra).
5. **Cor livre do Estilo e enfeites/cores por humor do Neko só no PC nesta fase?** Recomendo **sim**.
6. **Módulos Chat e Trabalho fora da lista do celular?** Recomendo **sim**.
7. **Nome da fase:** "Celular › Ajustes pelo celular (parte 1 de 2 / 2 de 2)", fechando "O notch inteiro no celular". Recomendo **sim**.

## 9. O que só o Gustavo testa
Os passos do §6 com o celular dele. No ThinkPad, ligar o espelho continua sendo escolha dele (leva as sessões do Claude da empresa); os ajustes em si não levam dado da empresa.
