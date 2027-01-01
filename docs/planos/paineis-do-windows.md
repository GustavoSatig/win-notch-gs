# Painéis do Windows no notch

> **Estado (01/01/2027): parcial.** Na main: partes 1 (Iniciar no host) e 5 (peças do calendário). Registro do que entrar: `docs/feito.md`.

> Planejador, 01/01/2027, só leitura, conferido no Avell (build 26300). `PREVIEW_SLOT` 320 a 325. **[V]** conferido; **[S]** suposição. Dúvidas pequenas já decididas aqui.

Três frentes: **Iniciar completo** (partes 1, 2 e 3), **Configurações rápidas › Mais do Windows** (parte 4) e **Calendário e avisos numa tela só** (partes 5 e 6).

## 1. O que está errado hoje

- **No modo "Os dois" (o do Gustavo [V], `config.json`) a aba Apps sem busca só mostra a Bandeja.** O `notch.tsx:1344` passa `docked={docked || both}` e o `appsBody` (`lib/apps.ts`) cai em `dockTray` [V]. Fixados, janelas e lista não existem ali.
- **Pedir vários ícones trava a janela.** Cada ícone custa 16 ms em média, 67 ms no pior caso; os 130 somam 2,1 s [V]. O `Send-AppIcons` roda tudo de uma vez na thread da janela [V].
- **App recém-instalado demora a aparecer.** A lista do Iniciar vale 10 min (`$APPS_LIST_MIN`) [V].
- **Win+N e o relógio abrem telas diferentes** (Avisos e Agenda). Com o módulo Agenda desligado, o relógio leva aos Ajustes [V].

## 2. Fora

- **Iniciar:** recomendados e recentes do Windows, pastas e categorias, arrastar fixados na grade (fica "Mover para o começo"), busca na web, contas de outros usuários.
- **Configurações rápidas:** escrever no registro; economia de energia de dentro do notch (§5); editar a lista da folha "Mais".
- **Calendário:** criar evento, outros fusos, clima.
- **Celular:** nada muda. Ele tem a própria aba Apps (`ui/src/phone/apps.tsx`) e não mostra `AppsTab`, `CalendarView` nem `NoticesView` [V].

---

# Frente A. Iniciar completo

## 3. Desenho

Igual nos três modos. O modo só muda quais seções aparecem.

```
Agora  Fila  Controle  Apps                                    ✎  🔔  ⚙  ⏻
( 🔍 Buscar app, = conta, > comando, / arquivo ) [Início|Janelas 5|Bandeja] [Windows ▾] (GS)
┌ Fixados ─────────────────────────┐ ┌ Todos · 130 ────────────────────────────┐
│ [ic]   [ic]   [ic]   [ic]   [ic] │ │ # A B C D E F G H I J K L M N O … X Y Z │
│ Opera  Steam  Discord VSCode Spot│ │ Novos                                   │
│ [ic]   [ic]   [ic]   [ic]   [ic] │ │  [ic] Epic Games Launcher        Novo   │
│ Notion Claude Docker Term.  Calc │ │ A                                       │
│ [ic]   [ic]   [ic]   [ic]   [ic] │ │  [ic] Android Studio                    │
│ ...                              │ │  [ic] Avell Custom Control              │
└──────────────────────────────────┘ └─────────────────────────────────────────┘
```

| Seção | Notch | Dock e "Os dois" |
| :--- | :--- | :--- |
| Início (fixados e Todos) | sim, padrão | sim, padrão |
| Janelas | sim, largura inteira | não (o dock já mostra) |
| Bandeja | sim | sim |

- Win e Win+S abrem Início. Win+B abre Bandeja.
- Colunas `1fr 1fr`. Grade de 5 colunas, que rola. Lista com linhas de 30 px.
- **Faixa de letras:** uma linha de 18 px, com 27 letras de ~15 px em ~405 px. Letra sem app fica apagada. Clicar rola até ela. "#" junta números e símbolos.
- **"Novos":** até 3, no topo da lista. Cada um também aparece na letra dele, com o selo.
- Parar o mouse num fixado com janelas continua abrindo a prévia (`DockPeek`).

**Menu do botão direito** (fixado, linha de Todos ou resultado da busca):

```
┌ [ic] Steam ─────────────────────┐
│ ▸ Abrir                         │
│ 📌 Soltar / Fixar               │
│ ⇤ Mover para o começo           │  só fixado que não é o 1º
│ 🛡 Abrir como administrador     │  só .exe e .msc
│ 📁 Abrir local do arquivo       │  só com arquivo que existe
│ 🗑 Desinstalar no Windows ↗     │  abre a tela, nunca desinstala
└─────────────────────────────────┘
```

**Menu do usuário** (foto redonda de 28 px; sem foto, as iniciais): nome, "Sua conta ↗", "Bloquear" e "Sair da conta…".

**Energia:** o ⏻ com o `PowerMenu` já está no cabeçalho de todas as abas (`panel-power.tsx`) [V], a uns 40 px dali. Não repetir.

**Teclado**
- ↓ na busca vazia entra nos fixados. Setas andam na grade. → na última coluna vai para Todos, ← volta.
- Na lista, ↑↓, PageUp/PageDown, Home e End. Enter abre.
- Shift+F10 ou a tecla de menu abre o menu do item.
- Letra digitada fora da busca volta para a busca, já com a letra.
- Esc fecha o menu, depois volta à busca, depois fecha o painel.

## 4. Decisões técnicas

**De onde sai o "Novo"**
- **Comparar a lista do Iniciar com a última vista**, num arquivo do notch. Cobre app comum e da Store e não gasta nada.
- Descartados:
  - data do atalho `.lnk`: o próprio instalador do notch recria os dele, e só 71 de 88 apps comuns casam pelo nome [V];
  - data do item no `shell:AppsFolder`: vem vazia [V];
  - pasta do pacote da Store: muda a cada atualização.
- **Regras:**
  - a primeira leitura vira base, sem nenhum "Novo";
  - a base só é gravada **depois que as releituras da abertura acabam** (`Step-AppsSettle` devolve 0), porque logo após o login a lista vem pela metade;
  - id nunca sai da base;
  - o selo some em 7 dias ou ao abrir o app pelo notch;
  - link (`http…`) e nome com "uninstall" ou "desinstalar" nunca ganham selo.
- **Consequência:** o Epic Games Launcher, instalado em 31/12, não aparecerá como novo.

**Lista em dia:** duas vigias `Notch2.FolderWatch` em `*.lnk`, com subpastas, nas pastas Programs do usuário e do sistema. Mudou: zera `$script:startAppsAt` e, com a aba aberta, relê 2 s depois. App da Store segue os 10 min.

**Ícones aos poucos:** no host, fila com `DispatcherTimer` em prioridade `Background`, no máximo 2 por volta, que para quando esvazia. Na interface, `IntersectionObserver` pede só o que está perto da tela.

**Desinstalar**
- App da Store: `ms-settings:appsfeatures-app?<PFN>`, com PFN = o que vem antes do `!`. O endereço é documentado pela Microsoft [V].
- App comum: `ms-settings:appsfeatures`.

**Administrador:** `ShellExecuteEx` com o verbo `runas` em `shell:AppsFolder\<id>`. O item oferece "Run as administrator" [V]; que `runas` funcione por esse caminho é [S]. Plano B: `runas` no `.exe` do alvo com os argumentos do atalho. Roda em thread STA própria, porque o pedido do Windows bloqueia quem chamou. Cancelar (código 1223) não é erro.

### Contratos

- H→U `appList` ganha `apps[].isNew: boolean` e `user: { name: string, picture: 'app:user' | null }`. Sem `user`, a interface esconde a foto.
- U→H `appInfo { id }` → H→U `appInfo { id, admin: boolean, folder: boolean, uninstall: boolean }`. Pedido ao abrir o menu. Nunca manda caminho.
- U→H `appAction { id, action: 'admin' | 'folder' | 'uninstall' }`. Lista fixa; o id tem de estar em `$script:startAppIds`.
- U→H `appPinMove { id, before: string | null }`. Já existe por dentro (`apps.ps1`); passa a ser aceito da interface.
- `launch` ganha `account` = `ms-settings:yourinfo`.
- Capacidade nova `appActions`, com chave ausente = `false` (`ONLY_IF_SAID` em `lib/capabilities.ts`). Linux: `false`; o menu dele fica com Abrir e Fixar.
- `appInfo` e `appAction` entram em `$MODULE_MESSAGES` (módulo `apps`). Ficam **fora** do espelho do celular: `ConvertTo-PhoneUiMessage` já recusa o que não conhece [V].
- Arquivo `%LOCALAPPDATA%\gustavo-notch\apps-vistos.json`: `{ "formato": 1, "ids": { "<AppID>": 0 | <ms da 1ª vez> } }`. 0 = já conhecido ou já aberto. Corrompido ou ausente: nova base.

---

## Parte 1 de 6: Iniciar › Lista e ações no host (M, slot 320)

**Exclusivos:** `host/apps.ps1`, `host/app-actions.cs` (novo), `host/testes/apps-vistos.test.ps1` (novo), `host/testes/apps-acoes.test.ps1` (novo), `ui/src/lib/apps.ts` (só tipos).

**Blocos curtos:**

| Arquivo | O que entra |
| :--- | :--- |
| `cs-bundle.ps1` | `$CS_BUNDLE += 'app-actions.cs'` |
| `notch2.ps1:321` | os três tipos novos na linha do `appIcons` |
| `modules.ps1:17` | `appInfo` e `appAction` |
| `capabilities.ps1`, `lib/capabilities.ts`, `linux/capabilities.js` | `appActions` |
| `device.ps1` `$LAUNCH`, `lib/device.ts:5` | `account` |
| `contracts/messages.ts:114` e `:323` | os contratos acima |
| `CONTRATOS.md:151` | idem |

**Passos**
1. `app-actions.cs` (`Notch2.AppActions`, C# 5): `Target(id)` devolve `[caminho, argumentos]` com maiúsculas preservadas; `RunAsAdminAsync(id)`. Reler o aviso sobre `[ComImport]` com CLSID repetido no `CLAUDE.md`.
2. Puras em `apps.ps1`: `Update-SeenApps($seen, $apps, $nowMs)`, `Test-AppIsNew`, `Get-AppUninstallUri($id)`. PFN só passa com `^[A-Za-z0-9.\-]+_[a-z0-9]{13}$` (os 42 da máquina passam [V]).
3. `Sync-SeenApps` é chamada no tick do `$appsSettleTimer` e no `Set-AppsWatch`. **Não** dentro de `Update-StartApps`, porque o `apps-iniciar.test.ps1` extrai essa função sozinha.
4. Fila de ícones e vigias das pastas. Soltar tudo no `$win.Add_Closed`.
5. Usuário: `FullName` do `Win32_UserAccount` (93 ms [V], uma vez por execução), senão `UserName`. Foto: `HKLM\…\AccountPicture\Users\<SID>` › `Image96` [V], só leitura, mandada com a chave `app:user`. O `Send-AppIcons` ignora essa chave. Conferir que ela não entra no espelho do celular, que aceita `image`.
6. `folder`: `explorer.exe /select,"<alvo>"`, só se o arquivo existe (molde em `phone-inbox.ps1:263`).
7. Ações por `$script:APP_RUNNERS`, trocáveis nos testes. `appLaunch` zera o "novo".

**Testes**
- Base só depois das releituras; lista parcial não gera "Novo"; app novo ganha selo; some em 7 dias e ao abrir; arquivo corrompido.
- URIs, ids fora da lista recusados, ação desconhecida recusada.
- Fila: no máximo 2 por volta e para vazia.
- `Target` de verdade para Steam, Git Bash e Calculadora (só leitura).
- **Nunca** chamar `RunAsAdminAsync` nem abrir Configurações de verdade.
- `apps-iniciar`, `fixados`, `barra`, `capacidades-modulos`, `cs-bundle`, `celular-espelho` e `host-lint`.

## Parte 2 de 6: Iniciar › Tela nova (G, slot 321, depois da 1)

**Exclusivos:** `components/apps-start.tsx` (novo), `lib/apps-start.ts` (novo), `hooks/use-visible-icons.ts` (novo), `components/apps-tab.tsx`, `lib/apps.ts`, `hooks/use-apps.ts`, `tools/testes/apps-iniciar-tela.test.mjs` (novo), `tools/scenes/iniciar.mjs` (novo).

**Blocos curtos:** `lib/shell.ts` (`appsPane: 'start' | 'windows' | 'tray'`; `apps` → `'start'`), `panel-view.tsx` (tipo de `appsPane`), `notch.tsx:209` e `:923` (tipo, padrão `'start'` e o alternar da Win).

**Passos**
1. `lib/apps-start.ts` puro: `groupByLetter` (sem acento, "#" por último, `pt-BR`), `newApps`, `moveInGrid`, `moveInList`, `letterAt`.
2. `appsBody` passa a devolver `'results' | 'start' | 'windows' | 'tray'`. Entra o segmento Início/Janelas/Bandeja e saem `dockTray` e `dockHint`. Se a parte guardada não existe no modo atual, mostra Início.
3. `apps-start.tsx`: fixados e prévia saem do `apps-tab.tsx` sem mudar o comportamento. Seção de cada letra com `content-visibility: auto`. Sem animação em laço e sem timer.
4. **Teclado:** hoje ele desliga 200 ms depois de a busca perder o foco (`keyboardOnBlur`). Passa a ficar ligado enquanto o foco estiver dentro da aba **e** a navegação for por teclas. `pointerdown` limpa essa marca, senão o painel não fecharia ao sair com o mouse.
5. `actions.watch(true)` vale nos três modos. Sem a seção Janelas à mostra, não pedir ícones de janela.
6. Limite de fixados continua 24. Cheio, o alfinete mostra "Já são 24".

**Testes:** agrupar com acento e número, navegação nas pontas, modos, seção inválida. Atualizar `apps-dock.test.mjs:12-23` e `shell.test.mjs:13`. Conferir as cenas `apps-dock`, `busca`, `busca-frequentes`, `botao-do-meio`, `dock` e `dock-bandeja`.

**Cena `iniciar`:** P, M e G; notch, dock e "Os dois"; 0, 5 e 24 fixados; 130 apps; com e sem "Novos"; pulo para "S"; só os ícones visíveis pedidos (contar os `appIcons`); Linux sem foto.

## Parte 3 de 6: Iniciar › Botão direito e usuário (M, slot 322, depois da 2)

**Exclusivos:** `components/start-app-menu.tsx` (novo), `components/user-menu.tsx` (novo), `lib/start-app-menu.ts` (novo: linhas e altura), `tools/testes/iniciar-menu.test.mjs` (novo), `tools/scenes/iniciar-menu.mjs` (novo). Nesta rodada também são só dela: `apps-start.tsx`, `apps-tab.tsx`, `use-apps.ts`.

**Passos**
1. Menu com `MenuHeader` e `MenuRow` (`menu-parts.tsx`), preso dentro da aba. `onContextMenu` com `preventDefault` **e** `stopPropagation`, senão abre o menu rápido do notch (molde: `tray-grid.tsx:118`).
2. Abre na hora com Abrir e Fixar. As outras linhas entram quando o `appInfo` chega; a altura já conta com as 6.
3. Fecha ao rolar, com Esc, com clique fora e ao trocar de seção. Toda ação fecha o painel, menos Fixar, Soltar e Mover.
4. Menu do usuário: "Sair da conta…" usa `powerItemMessage` (contagem de 10 s já existente). Nada de energia por caminho novo.

**Testes:** linhas por tipo (Store, `.exe`, `.msc`, link, sumido, Linux), posição nas bordas, Shift+F10, Esc em camadas. A cena grava as mensagens; nenhuma abre nada.

---

# Frente B. Configurações rápidas

## 5. O que dá para ligar de dentro do notch

| Controle | Veredito | Por quê |
| :--- | :--- | :--- |
| **Legendas ao vivo** | **Liga e desliga no notch**, com sonda antes | `C:\Windows\System32\LiveCaptions.exe` existe e tem assinatura válida [V]. Estado = o processo existe (leitura de 3 ms [V]). Ligar = abrir o `.exe` [S]; desligar = fechar a janela dele [S]. O português do Brasil é aceito, mas o primeiro uso baixa o pacote numa janela do Windows. **Não** injetar Win+Ctrl+L: se o Ctrl se perder, sobra Win+L, que bloqueia o PC |
| **Luz noturna** | **Botão que abre a tela** | Sem API pública. O estado fica num binário não documentado (`CloudStore`, 27 bytes aqui [V]). Nem ler para mostrar |
| **Transmitir** | **Botão** (Win+K, já existe) | O seletor é do Windows e funciona com a barra escondida |
| **Compartilhar por proximidade** | **Botão** (`ms-settings:crossdevice`) | Não achei API para ligar. As chaves `HKCU\…\CDP` existem [V], mas o significado dos números não é documentado: não mostrar estado |
| **Economia de bateria** | **Botão com o estado à mostra** (`ms-settings:batterysaver`) | Ler é confiável (`PowerManager.EnergySaverStatus` responde [V]). Para ligar só há o limite `ESBATTTHRESHOLD`, que muda o plano de energia, aqui vale 30% na bateria e 0 na tomada [V], e não desligaria o que o Windows ligou. O note vive na tomada e a aba já tem "Melhor eficiência" |
| **Acessibilidade** | **Botão** | É um conjunto de telas |

## 6. Desenho

**Um item novo só, "Mais"**, em Conexões. O grupo tem 6 vagas (3 × 2) e 5 itens [V]: o "Mais" ocupa a que sobra, sem fileira nova e sem mudar a altura do painel. Seis botões soltos estourariam o grupo.

```
┌ Controle ───────────────────────────┐ ┌ ‹ Mais do Windows ─────────────────┐
│ ☀ ━━━━━━━━●━━━━  62                 │ │ 💬 Legendas ao vivo        [ ●─ ]  │
│ 🔊 ━━━━●━━━━━━━  40             ›   │ │    Desligadas                      │
│ [Wi-Fi ›] [Bluetooth ›] [Jogo ›]    │ │ 🌙 Luz noturna                  ↗  │
│ Conexões                            │ │ 📺 Transmitir para uma tela     ↗  │
│ (Tailscale) (Avião)   (Hotspot ›)   │ │ 📡 Compartilhar por perto       ↗  │
│ (Projetar ›) (VPN ›)  (Mais ›)      │ │ 🔋 Economia de bateria · Desl.  ↗  │
│                                     │ │ ♿ Acessibilidade               ↗  │
└─────────────────────────────────────┘ └────────────────────────────────────┘
```

- Id `more`, no fim de `connections`. Esconde, arrasta e alarga pelo lápis como os outros. Quem já tem ordem salva recebe o item no fim, pelo `mergeOrder` [V].
- Com legendas ligadas, a pílula acende e diz "Legendas".
- As folhas abrem na coluna da direita, como Hotspot e Projetar.
- O menu "Windows ▾" da aba Apps perde a coluna da direita (Transmitir, Luz noturna, Acessibilidade) e fica com os três itens "do Windows".

## Parte 4 de 6: Configurações rápidas › Mais do Windows (M, slot 323)

**Contratos**
- H→U `quick` ganha `captions: { available, on, busy, failed }` e `energySaver: { available, on }`. Ausentes (host antigo): `available: false`.
- U→H `quickAction { action: 'captions', on: boolean }`.
- `launch` ganha `nearby`, `captions` (`ms-settings:easeofaccess-closedcaptioning`) e `energy`. `cast` continua por `taskbarKey`.

**Exclusivos:** `host/quick-settings.ps1`, `host/testes/config-rapidas.test.ps1`, `scripts/legendas-sonda.ps1` (novo), `lib/quick-settings.ts`, `hooks/use-quick-settings.ts`, `lib/central.ts`, `lib/control-layout.ts`, `components/quick-toggles.tsx`, `components/quick-sheets.tsx`, `components/windows-menu.tsx`, `tools/scenes/mais-do-windows.mjs` (novo) e os testes `config-rapidas`, `central`, `controle-editavel` e `controle-compacto`.

**Blocos curtos:** `device.ps1` `$LAUNCH`, `lib/device.ts:5`, `messages.ts:296`, `CONTRATOS.md` (linhas do `quickAction` e do `launch`).

**Passos**
1. `legendas-sonda.ps1`: abre, mede em quanto tempo o processo aparece, fecha com `CloseMainWindow()` e mede de novo. **Só a orquestradora roda, com o Gustavo olhando.** Falhou: legendas viram botão para a tela `captions`, e o resto segue.
2. Host: executor `captions` em `$script:QUICK_RUNNERS`, caminho fixo em `System32`. Acompanhar a mudança pelo `$quickPoll`, sem travar a janela, com prazo de 5 s. Desligar só por `CloseMainWindow()`, nunca matando o processo. Não desligou: `failed`, e a folha diz "Feche pela janela da legenda".
3. Leitura junto com a do `quick`, a cada 3 s e só com a aba à vista. Nada novo ligado em repouso.
4. Interface: `more` em `quickPillIds`, `PILL_NAME` e `PILL_SQUARE`; folha `MoreSheetBody`.

**Testes**
- Executores falsos sempre; **nunca** abrir o `LiveCaptions.exe`. Conferir `on`/`busy`/`failed`, valor não booleano, prazo.
- `more` na ordem salva do Gustavo (`tailscale, airplane, hotspot, display, vpn`) vai para o fim; 6 itens cabem em 2 fileiras; a conexão única que vira bloco continua.
- Ajustar `config-rapidas.test.mjs:132-135` e a cena `barra-atalhos.mjs:160-169`.

---

# Frente C. Calendário e avisos numa tela só

## 7. Desenho

```
‹ Central    Sexta, 1 de janeiro  14:32:07                     [🔕 Silêncio 1 h]
┌ Avisos [Notch|Windows 3]  Limpar ┐┌ ‹ Janeiro 2027 › ─┐┌ Hoje · 1 de janeiro  Agendas ┐
│ ⏰ Lembrete: PR            15:00 ││ D  S  T  Q  Q  S  S ││ ▌ Confraternização Universal  │
│ 📅 Daily em 10 min       Entrar ││                1  2 ││ ▌ 16:00 – 16:30 Daily      📹 │
│ 🔋 Bateria em 20%        há 1 h ││  3  4  5  6  7  8  9││                               │
│                                  ││ 10 11 12 13 14 15 16│├ Foco ─────────────────────────┤
│                                  ││ 17 18 19 20 21 22 23││  (−) 30 min (+)   [▶ Iniciar] │
│                                  ││ 24 25 26 27 28 29 30││  rodando: 24:59   [■ Parar]   │
└──────────────────────────────────┘└─────────────────────┘└───────────────────────────────┘
```

- Três colunas: `1.25fr`, `232px`, `1fr`. Altura 350 (`TALL`) em todo modo, porque agora há mês.
- **Gerenciar agendas** (botão "Agendas"): a coluna dos avisos sai e o formulário ocupa o lugar dela e o do dia. Em ~268 px o formulário atual ficaria apertado.
- **Abre por:** Win+N, relógio, data, sino, chip de silêncio, cartão "Hoje" e os comandos "Agenda" e "Avisos". Todos caem na mesma tela.
- **Agenda desligada:** mês e feriados continuam; a coluna do dia diz "Agenda desligada" com "Ligar" (Ajustes › Módulos). Foco e avisos funcionam.
- **Segundos:** sempre nesta tela, menos no Modo Jogo e fora da tomada (`closedClockSeconds(true, game, power)`). Só o componente do relógio redesenha, e só com a tela aberta.
- **Foco:** parte de `settings.focusMinutes`, anda de 5 em 5 e não altera os Ajustes. Iniciar usa `startFocus(minutos, settings.focusBreak)`. Mostra a pausa quando for pausa.
- **Linux:** só a seção Notch nos avisos, como hoje.

## Parte 5 de 6: Calendário e avisos › Separar as peças (P, slot 324)

Não muda nada na tela. **Exclusivos:** `calendar-view.tsx`, `notices-view.tsx`, `settings-general.tsx`, `minute-stepper.tsx` (novo), `lib/calendar-month.ts` (novo).

1. `minute-stepper.tsx`: o `MinuteStepper` de `settings-general.tsx:91`, exportado.
2. `calendar-month.ts`: `startOfDay`, `addDays`, `touchesDay` e a grade de 42 dias.
3. Exportar `MonthGrid`, `DayEvents`, `SyncStatus`, `NoticesList` e `SilenceControl` dos arquivos atuais, sem mudar textos nem classes: `silencio.test.mjs:428` lê o `notices-view.tsx` por regex [V].

**Testes:** grade na virada de ano, bissexto, evento que atravessa a meia-noite; `silencio`, `foco-ciclo`, `ajustes`; cenas `agora-hoje` e `silencio` iguais.

## Parte 6 de 6: Calendário e avisos › Tela única (M, slot 325, depois da 2 e da 5)

**Exclusivos:** `components/center-view.tsx`, `center-clock.tsx` e `center-focus.tsx` (novos), `calendar-view.tsx`, `notices-view.tsx`, `lib/shell.ts`, `lib/panel-size.ts`, `lib/last-pane.ts`, `lib/launcher.ts` (só textos), `notch.tsx`, `panel-view.tsx`, `tools/testes/central-do-dia.test.mjs` e `tools/scenes/central-do-dia.mjs` (novos).

**Blocos curtos:** dicas "Abrir a Agenda" viram "Abrir a Central" em `closed-pill.tsx:319` e `:341` e `dock-bar.tsx:775`.

**Contratos:** nenhuma mensagem nova. Win+N continua `shellOpen { part: 'notices' }`.

**Passos**
1. Uma tela só: `noticesOpen` passa a ser a Central. Saem `calendarOpen`, o painel `'calendar'` e o campo `calendar` do `PanelView`. `panelView('calendar')` devolve o mesmo que `'notices'`, sem depender do módulo Agenda.
2. `panelHeight('notices')` = 350.
3. `last-pane`: sai `'calendar'`. A Central não volta sozinha ao reabrir, como os Avisos hoje.
4. Mantém o pedido com filtro (selo do dock), o Win+N que alterna, `markNoticesSeen` e o texto das notificações só em memória.
5. Esc com formulário de agenda aberto volta ao dia; senão, segue como hoje.

**Testes:** atualizar `shell.test.mjs:38-39`, `painel-altura.test.mjs:16-21` e `:70-80`, `last-pane.test.mjs:39-60`; cenas `agora-hoje`, `ultima-aba`, `silencio`, `avisos-windows`, `dock-selos`, `foco`, `lembretes`, `base`.

**Cena:** P, M e G; notch e dock; vazia e cheia; agenda desligada; formulário; foco parado, rodando e em pausa; segundos sumindo no Modo Jogo e na bateria.

---

## 8. Ordem

| Rodada | Ao mesmo tempo | Motivo |
| :--- | :--- | :--- |
| 1 | Parte 1 (host) e Parte 5 | sem arquivo em comum |
| 2 | Parte 2 e Parte 4 (host) | a 4 só entra depois da 1 (`device.ps1`, `messages.ts`) |
| 3 | Parte 3 e Parte 6 | a 6 precisa do `notch.tsx` e do `panel-view.tsx` já com a 2 |

Nunca há duas partes no host juntas. Junção uma a uma, na ordem da tabela. Todas em Sonnet, esforço alto; a parte 2 é a candidata a Opus se travar duas vezes. Fechar a linha em `feito.md`, `quadro.md` e `novidades.json` a cada parte.

Testes de toda parte: os do modo leve do `executor.md`. Build e prévias ficam com a orquestradora.

## 9. No notch real (com o Gustavo)

**Iniciar**
1. Em "Os dois": Win abre a busca com fixados e lista. Repetir só no dock e só no notch.
2. Rolar de A a Z: os ícones chegam aos poucos e o painel não engasga.
3. Só no teclado: Win, ↓, setas, Enter; Win, letra, Enter.
4. Botão direito na Steam e na Calculadora: local do arquivo, Desinstalar (só a tela abre) e administrador. Cancelar o pedido do Windows uma vez.
5. Instalar um app pequeno que ele queira: aparece em segundos, com "Novo"; abrir tira o selo.
6. Sair da conta…: cancelar na contagem.

**Configurações rápidas**
1. Rodar a sonda das legendas e avisar antes: aparece uma barra de legenda e, na primeira vez, o pedido do Windows para baixar o idioma.
2. Ligar e desligar pela folha "Mais" e pela própria janela da legenda.
3. Cada `↗` abre a tela certa. Esconder e arrastar "Mais" com o lápis.

**Calendário e avisos**
1. Win+N, relógio, data e sino abrem a mesma tela; Win+N de novo fecha.
2. Selo de um app no dock abre filtrado.
3. Foco de 35 min pela tela; tirar da tomada e ver os segundos sumirem.

## 10. Riscos

- **Pedido de administrador atrás das janelas [S]:** o notch não pega foco, e o Windows pode só piscar o ícone na barra escondida. Soltar o teclado antes e testar cedo; se ocorrer, usar o plano B.
- **Lista pela metade virando base:** todo o resto sairia como "Novo". Coberto pela regra das releituras e por teste.
- **Painel preso aberto** pelo foco do teclado na grade (parte 2, passo 4).
- **Foto e nome da conta** ficam só no PC: conferir o espelho do celular.
- **Notificações à mostra:** o relógio agora também abre o texto delas. Compartilhando a tela, aparece mais fácil que antes.
- **Anti-cheat:** nada aqui abre outro processo para leitura nem injeta tecla nova.
- **Insider:** `LiveCaptions.exe` e as telas `ms-settings` podem mudar. Falha em abrir só registra no log.
- **Conflitos na junção:** `messages.ts`, `CONTRATOS.md`, `lib/device.ts`, `notch.tsx`. Manter os dois lados.

## 11. Para o Gustavo

1. **Luz noturna feita pelo notch?** A do Windows só dá para abrir pela tela dele. Dá para estudar um filtro quente nosso, que sumiria ao fechar o notch, mas precisa de sonda (efeito em jogo, print e brilho) e não entra neste plano. Recomendo ficar com o botão por enquanto.
2. **Vale uma olhada, sem depender do plano:** o compartilhamento por proximidade do Avell está com o valor 2 no registro, que parece ser "todos por perto" [S]. Como a rede do apartamento é compartilhada, abra Configurações › Sistema › Compartilhamento por proximidade e veja se é isso mesmo que quer.

Fontes: [endereços ms-settings](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings), [Energy Saver](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/energy-saver), [Battery threshold](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/battery-threshold), [Legendas ao vivo](https://support.microsoft.com/accessibility/windows/use-live-captions-to-better-understand-audio).
