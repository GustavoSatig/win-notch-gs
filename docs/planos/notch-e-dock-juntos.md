# Plano: Notch e Dock › Os dois ao mesmo tempo

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 22/12/2026, base `main` em `0a042c6`. Nenhum arquivo do repo foi alterado; o notch real não foi tocado.
> **[V]** = conferido no código ou medido. **[S]** = suposição, conferir antes de depender.
> Slots de prévia: **181 a 188** (o `notch-mais-vivo.md` usa 170 a 178).
> Caminhos sem prefixo são de `notch2/ui/src`; `host/` é `notch2/host`. Os números de linha são da base acima.
> Lidos: `CLAUDE.md`, `.claude/agents/executor.md`, `docs/referencia-notchpixel.md`, `docs/refatoracao-modos-notch-dock.md`, `docs/quadro.md` (partes) e os planos `modos-2a-2b`, `desempenho`, `estilo`, `central-configuravel`, `notch-mais-vivo` (por trechos); `CONTRATOS.md` §2, §5, §6 e §8.

## 0. O que já existe

| Assunto | Hoje | Onde |
|---|---|---|
| Modo | `notch` ou `dock`; qualquer outro valor vira `notch` | `host/settings-extra.ps1` (`$LAYOUTS`, `ConvertTo-Layout`), `lib/settings.ts:361` |
| Janela | uma, de 900×420, com um WebView2 | `host/notch2.ps1:20-21`, `host/window.ps1` |
| Região | até 4 retângulos; recorta desenho e clique | `host/region.ps1`, `Set-HitRegion` em `host/window.ps1` |
| Quem pergunta "é dock?" | posição, reserva, status, atenção, recentes, Win+1…9 | `placement.ps1:24,27,31,71,86,106,135`, `dock.ps1:383,481,637,675`, `jumplist.ps1:104,205`, `winkey.ps1:77,124` |
| Estado da interface | todo em `notch.tsx`; `docked = placement.layout === 'dock'` | `components/notch.tsx:289` |
| Cartões | um por vez; no dock, avisos baixos viram trecho ao lado do Neko | `lib/surface.ts` (`resolveCard`, `resolveDockNotice`) |
| O que aparece | `closed` (11 itens) vale para os dois modos; `dock.*` só no dock | `settings-closed.tsx`, `settings-dock.tsx` |
| Ordem e esconder | já existe um molde pronto, na Central | `lib/control-layout.ts`, `components/control-edit.tsx`, `ConvertTo-ControlLayout` |
| Botão Windows (⊞) | **foi tirado do dock em 16/12**; o menu dele (`powerMenu`) continua | commit `35c500c`, `lib/menus.ts:4` |
| Rolar sobre o volume | **já existe** | `DockStatusIcons` em `components/dock-bar.tsx` |

## 1. Objetivo e o que fica de fora

**Objetivo:** um terceiro modo, "Os dois": dock na base com ⊞, apps, bandeja e Neko; notch no topo com o resto. Uma tela só para escolher o que aparece em cada um.

**Fica de fora:** notch numa tela e dock em outra; dock nas laterais; dois painéis abertos ao mesmo tempo; dock no topo junto com o notch; visual novo (é do `notch-mais-vivo.md`).

## 2. Arquitetura

### 2.1 Decisão

**Segunda janela WPF com um segundo WebView2, aberto pela própria página (`window.open`) e preenchido com `createPortal` do React.** São duas janelas, com um só programa por trás: um React, um estado, um canal de mensagens.

### 2.2 O que medi

Sonda isolada, fora do repo: DLLs do `host/lib`, pasta de dados própria, janelas fora da tela, sem tocar no notch. Máquina: ThinkPad, 60 Hz. Uma rodada de memória por opção.

| Opção | Memória privada | Working set |
|---|---|---|
| Uma janela 900×420 (hoje) | 291 MB | 497 MB |
| Uma janela do tamanho da tela | 306 MB (+15) | 500 MB (+3) |
| **Duas janelas, uma página (escolhida)** | **306 MB (+15)** | **526 MB (+29)** |
| Duas janelas, duas páginas | 339 MB (+48) | 582 MB (+85) |

Os totais são da sonda, não do notch. Valem as diferenças. A CPU parada variou demais entre rodadas para decidir algo.

Também confirmado na segunda janela [V]:
- `window.open` funciona **sem clique do usuário** e leva ~55 ms com a janela já pronta.
- React por portal recebe mouse entrar, sair e clique (eventos simulados pelo DevTools).
- Animação a ~60 quadros/s nas duas; `ResizeObserver` e `AnimatePresence popLayout` funcionam.
- As duas suspendem (`IsSuspended` verdadeiro) e voltam.
- Depois de recarregar a página, `window.open('', 'notch-dock')` acha a mesma janela em 2 ms, com o conteúdo velho dentro. **Usar sempre URL vazia.** Com `'about:blank'` a sonda não reconectou depois da recarga.
- **`instanceof HTMLElement` dá falso** para elementos da segunda janela. Quebra 4 pontos (ver 5, passo 7).

**Não medido:** transparência, região, NOACTIVATE, clique de verdade, 240 Hz e o Avell. É o que a parte 1 mede.

### 2.3 Por que não as outras

| Opção | O que quebra |
|---|---|
| (a) Uma janela do topo à base | A memória não é o problema. O arrasto do notch move a janela (`placement.ps1`, `$dragTimer`), então levaria o dock junto e teria de ser refeito dentro da página. Todas as contas supõem 420 de altura (`lib/bounds.ts`, `view()`). A área redesenhada pode crescer muito em 2560×1600 a 240 Hz [S]. Uma janela transparente, sempre por cima e do tamanho da tela é o perfil que anti-cheat procura [S]. |
| (b) Segunda janela com página própria | Estado em dobro: sons, avisos, foco, respostas ao Claude, `ready` e vigias. O `Send-ToUi` teria de escolher o destino. Gasta 33 MB privados a mais que a escolhida. |
| (c) Segundo processo | Outro host PowerShell inteiro. Disputa mutex, bandeja, barra do Windows, hooks e `config.json`. |

### 2.4 Como a escolhida se comporta

| Situação | Regra |
|---|---|
| Só notch / Só dock | A segunda janela **não é criada**. Custo zero. |
| Arrastar | Só o notch anda. O dock fica parado na base. |
| Foco | Cada janela tem o seu NOACTIVATE. O teclado liga só na que pediu. |
| Tela cheia | Somem as duas; as duas dormem e acordam juntas. |
| Troca de monitor / `-Reinicio` | Como hoje: o host reinicia e recria tudo. |
| "Outra tela" | As duas vão juntas. |
| Reserva de espaço | Só a do dock, na base. |
| Notch solto embaixo | Para acima da faixa do dock. |
| Página recarregada | O host avisa de novo e a página reencontra a janela pelo nome. |
| Processo do WebView2 caiu | O host destrói a segunda janela e cria outra. |

### 2.5 Números de corte (parte 1, na junção, no Avell)

| Medida | Corte |
|---|---|
| Os dois − Só dock, memória privada | ≤ 30 MB |
| Os dois − Só dock, working set | ≤ 60 MB |
| Os dois − Só dock, CPU parado | ≤ +0,3 % de um núcleo e ≤ +20 trocas/s |
| Só notch e Só dock contra a base | diferença ≤ 0,1 ponto |
| Dock na tela depois de escolher "Os dois" | ≤ 1,5 s |
| 10 recargas, 10 suspensões, 10 trocas de modo | nenhuma janela órfã ou vazia |

A meta de 1,5 % do `desempenho.md` ainda não é atingida hoje (1,94 % no Avell). Esta frente não pode piorá-la nos modos atuais.

**Se falhar:** plano B é a opção (b), segunda página só para o dock, com o host mandando a ela apenas `dock*`, `tray*`, `image` e `notchConfig`. As mensagens da §4 continuam valendo. **Parar e replanejar a parte 2.**

## 3. Quem mostra o quê

### 3.1 Itens de repouso

`+` ligado, `–` desligado, `·` não existe ali. "Chave" = onde mora o liga/desliga nos modos Só notch e Só dock.

| Item | id | Chave hoje | Só notch | Só dock | Os dois: notch | Os dois: dock |
|---|---|---|---|---|---|---|
| Neko | `neko` | `closed.mascot` (só notch) | atual | + | – | **+** |
| Botão Windows | `windows` | nova | · | – | · | **+** |
| Apps | `apps` | nova | · | + | · | **+** |
| Ícones da bandeja | `trayIcons` | `dock.tray` | · | atual | · | **+** |
| Bandeja (`^` e USB) | `tray` | nova | · | + | · | **+** |
| Hora | `time` | `closed.time` | atual | atual | **+** | – |
| Data | `date` | nova / `dock.date` | – | atual | **+** | – |
| Rede, som, bateria, teclado | `status` | nova / `dock.status` | – | atual | **+** | – |
| Música | `media` | `closed.media` | atual | atual | **+** | – |
| Uso da IA | `usage` | `closed.usage` | atual | atual | **+** | – |
| Limite do Claude | `limit` | `closed.limit` | atual | atual | **+** | – |
| Agentes | `agents` | `closed.agents` | atual | atual | **+** | – |
| Fila | `queue` | `closed.queue` | atual | atual | **+** | – |
| FPS | `fps` | `closed.fps` | atual | atual | **+** | – |
| CPU e RAM | `system` | `closed.system` | atual | atual | **+** | – |
| Bateria (fora da tomada) | `battery` | `closed.battery` | atual | atual | **+**, some se `status` está no mesmo lugar | – |
| Sino | `bell` | nova | – | + | **+** | – |
| Canto da área de trabalho | `desktop` | nova | · | + | · | – |

- `apps` pode sair do dock; `openApps` continua dizendo se os não fixados entram.
- `seconds` não é item: é opção da hora.
- **"+" no notch de "Os dois"** quer dizer: segue `closed.*` enquanto ele não mexer. Quem escondeu a Fila não a vê voltar.
- Um item pode ficar nos dois, se ele ligar. O padrão nunca repete.

**Fixos, não se escondem:** chip "Tela vista", chip de microfone e câmera, contagem do foco, controle do Modo Jogo. Em "Os dois" ficam no notch.

**Tudo desligado no notch:** vira a linha do Modo fino, para continuar existindo um lugar de abrir o painel.

**Variantes em "Os dois":** `variant` não vale (notch = faixa, dock = completo). Assim não aparece um segundo Neko. O Modo fino afina **só o notch**.

### 3.2 Cartões, avisos e painel em "Os dois"

| O quê | Onde |
|---|---|
| Permissão, pergunta, terminou, reunião, fila mandada, foco, VPN no jogo | notch |
| Volume, bateria, uso, resumo da partida, impressora | notch (nunca trecho ao lado do Neko) |
| Celular (texto, link, atalho, tela vista), energia pedida de longe | notch |
| Faixa do Alt+Tab | notch |
| Janela piscando (`dockAttention`) | dock, no ícone |
| Prévia das janelas, menu do app e recentes, menu do `^`, menu do ⊞ | dock |
| Menu rápido (botão direito) | onde clicou |
| Painel pedido por clique ou mouse | onde pediu |
| Win, Win+S, Win+B, Win+Tab | dock |
| Win+N, Win+A | notch |
| Win+1…9 | dock, na ordem que aparece |
| "Notificações do app" (selo do ícone) | dock |
| Soltar arquivo para o celular | notch |

**Regras contra repetição:**
1. **Um painel só.** Abrir em um lado fecha o outro.
2. **Um dono por cartão**, decidido numa função pura (`cardOwner`).
3. Cartões de lados diferentes podem conviver: o menu do ícone fica aberto embaixo enquanto uma permissão aparece em cima.
4. No mesmo lado, vale a prioridade de hoje.
5. Som, contagem e sino continuam num lugar só, porque o estado é um só.

## 4. Contratos

### 4.1 Config

```jsonc
// config.json › notch
"modo": "ambos",                    // "notch" | "dock" | "ambos"
"itens": {                          // só o que foge do padrão; sem nada fora do padrão, a chave não existe
  "notch": { "ordem": ["time"], "ligados": { "bell": true } },     // Só notch
  "dock":  { "ordem": [],       "ligados": { "windows": true } },  // Só dock
  "ambos": {
    "notch": { "ordem": [], "ligados": { "date": false } },
    "dock":  { "ordem": [], "ligados": { "time": true } }
  }
},
"dock": { "esconderSozinho": false, "ampliar": false }              // junto das chaves de hoje
```

| Config | Interface |
|---|---|
| `modo: "ambos"` | `layout: "both"` |
| `itens` `{ ordem, ligados }` | `surfaceItems` `{ order, on }`; em `ambos` ↔ `both` |
| `dock.esconderSozinho`, `dock.ampliar` | `dock.autoHide`, `dock.magnify` (booleanos, padrão desligado) |

**Regras:**
- Ids são os da §3.1, iguais nos dois lados. Desconhecido ou fora do lugar: descartado. Lixo vira padrão.
- **Uma verdade só:** em Só notch e Só dock, item que já tem chave (`closed.*`, `dock.tray`, `dock.status`, `dock.date`) continua nela, e `ligados` o ignora. Exceção: o Neko do dock usa `ligados.neko`, porque `closed.mascot` nunca valeu no dock. Em "Os dois", `ligados` aceita todos.
- `ordem` vale em todos os modos. Item que falta entra na posição padrão (molde: `mergeOrder`).
- `surfaceItems` ausente no `notchConfigSave`: o host mantém o salvo (padrão de `controle`). O mesmo para `autoHide` e `magnify`.
- Em "Os dois", barra do Windows e reserva seguem o **dock**: `dock.esconderBarra` e `dock.reservar`. Com `esconderSozinho`, reserva 0.
- Em "Os dois", `dock.borda` conta como `base` sem apagar a escolha salva.

**Ordem padrão.** Notch: `neko agents fps queue system battery usage limit media status date time bell`. Dock: `neko windows apps agents fps queue system battery usage limit media trayIcons tray status date time bell desktop`.

O foco, "Tela vista" e o chip de privacidade ficam onde estão hoje, fora da ordem. A primeira cena da parte 3 compara com a imagem de hoje.

**Migração:** nenhuma. Sem `itens`, tudo sai de `closed` e `dock`, igual a hoje.

**Volta para versão antiga:** `ambos` abre como Notch, com a barra do Windows do Modo Notch (visível por padrão). A versão antiga descarta `itens` quando salvar; o resto fica.

### 4.2 Mensagens host ↔ interface

Campo `surface: "notch" | "dock"` ausente = janela principal, em todas.

| Sentido | Mensagem | Regra |
|---|---|---|
| H→U | `dockWindow { state: "ready" \| "off" }` | nova. `ready`: a janela do dock existe, pode chamar `window.open`. Repete depois de cada `ready` da página |
| U→H | `dockWindowOpened { ok }` | nova. O host só mostra a janela com `ok: true`; `false` vai para o log |
| U→H | `bounds { x, y, w, h, rects?, surface? }` | região da janela pedida |
| U→H | `panel { open, surface? }` | o host confere o cursor só nessa janela |
| U→H | `keyboard { on, surface? }` | qual janela aceita foco |
| H→U | `pointer { inside, surface? }` | saiu daquela janela |
| U→H | `dockThumbs` / `windowThumbs { items, surface? }` | em qual janela o DWM desenha |
| H→U | `placement` | **não muda.** Em "Os dois" é o do notch, com `layout: "notch"` |

- O dock em "Os dois" não recebe `placement`: fica sempre no centro da base, a 6 px. Uma segunda mensagem do mesmo tipo quebraria duas coisas: a fila do sono guarda só a última de cada tipo (`Add-SleepQueue`), e o painel fecha quando `layout` alterna (`use-panel-close.ts:24`).
- `dockWindow` não vai para o celular: pôr na lista de ignoradas de `lib/remote.ts` e conferir a de `host/phone-mirror.ps1`.
- Capacidade nova `dockWindow`. Os hosts sem suporte mandam `false`. **Na interface, a ausência desta capacidade também conta como `false`**, como já é com `hibernate`.

### 4.3 Celular e Linux

- **Celular:** mostra um notch só e nunca vê `placement`; o espelho não muda. `relay.js` (~l.60) e `phone-settings.ps1` (~l.38) passam a aceitar `both`, com a mesma confirmação.
- **Linux até a parte 6:** `both` vira `notch` (`linux/settings.js:96`) e a opção não aparece, pela capacidade.

## 5. Parte 1 de 6: As duas janelas (M, toca o host)

**Ele vê:** escolhe "Os dois" e aparece o notch em cima com o dock embaixo. Ícones abrem e trocam apps. Painel, menus e prévia do dock ainda ficam de fora: o Neko do dock abre o painel no notch, e o botão direito nos ícones não faz nada.

**Arquivos**
- Novos: `host/dock-window.ps1`, `host/testes/janela-dupla.test.ps1`, `hooks/use-dock-window.ts`, `lib/surface-docs.ts`, `components/dock-surface.tsx`, `tools/testes/janela-dupla.test.mjs`, `tools/scenes/janela-dupla.mjs`.
- Host: `notch2.ps1`, `window.ps1`, `placement.ps1`, `monitors.ps1`, `sleep.ps1`, `dock.ps1`, `dock-thumbs.ps1`, `jumplist.ps1`, `winkey.ps1`, `settings-extra.ps1`, `settings.ps1` e o arquivo das capacidades.
- Interface: `notch.tsx`, `use-click-area.ts`, `lib/settings.ts`, `lib/capabilities.ts`, `contracts/messages.ts`, `lib/remote.ts`, `settings-mode.tsx`, `tools/preview.mjs`, os 4 pontos de `instanceof`.
- `CONTRATOS.md` §2, §5, §6.

**Host**
1. `settings-extra.ps1`: `$LAYOUTS` também é usado para percorrer as variantes (`ConvertFrom-UiVariants`). **Não acrescentar `ambos` nele.** Criar `$MODES = 'notch','dock','ambos'` para `ConvertTo-Layout` (que aceita `ambos` e `both`) e `ConvertTo-UiLayout` para a volta. `Test-HideTaskbarFor`: `ambos` = regra do dock. O vigia usa a mesma função.
2. `placement.ps1`:
   - `Test-DockMode` = há um dock na tela (`dock` ou `ambos`). Continua servindo a `dock.ps1`, `jumplist.ps1` e `winkey.ps1`.
   - `Test-MainDock` (nova) = a janela principal é o dock (só `dock`). Trocar nas linhas 27, 31, 71, 86, 106 e 135.
   - `Get-DockWindowPlace($monitor, $zoom)`: pura, devolve o canto da janela do dock.
3. `dock.ps1`: `Get-DockReservePx`, em `ambos`, usa `reservar` sem olhar variante nem fino. `Get-DockReserveEdge`, em `ambos`, devolve `bottom`.
4. `dock-window.ps1`:
   - `Sync-DockWindow`: cria em `ambos`, destrói fora dele. Chamada por `Use-NotchSettings` e no `ready`.
   - Janela com os mesmos ajustes de `window.ps1` (transparência, NOACTIVATE, TOOLWINDOW, sem canto). Extrair `Set-NotchWindowStyle($win)` e usar nas duas. Título `Notch 2.0 Dock`.
   - `EnsureCoreWebView2Async($script:core.Environment)`, mesma `UserDataFolder`, mesmos argumentos e o mesmo host virtual. **Não navegar.**
   - `Get-SurfaceWindow([string]$surface)` devolve `{ win; wv; hwnd; hitRects }`. Sem a janela do dock, devolve a principal.
5. `notch2.ps1`: `add_NewWindowRequested`. Só aceita nome `notch-dock` com URI vazia ou `about:blank`; aí põe `NewWindow` e `Handled`. **Qualquer outra: `Handled = $true` e nada abre.** Hoje não há tratador nenhum. Na janela do dock, `NavigationStarting` cancela tudo que não for `about:blank`.
6. `window.ps1`: `Set-HitRegion`, `$pointerTimer`, `Set-PanelOpen` e `Set-KeyboardMode` recebem a superfície. Guardar qual janela está com o teclado: o desligar mexe nela, não na principal. Zoom e `DpiChanged` valem para as duas.
7. `monitors.ps1`: `ShowWindow` nas duas (l.188 e 191). `Move-NotchToScreen` leva as duas. Em `ambos`, o limite de baixo do notch não recebe de volta a faixa reservada (l.41); o dock recebe.
8. `sleep.ps1`: `Visibility`, `TrySuspendAsync`, nível de memória e a repetição do `wake` nas duas.
9. `ProcessFailed` e fechamento: destruir a janela do dock.

**Interface**
1. `lib/surface-docs.ts`, sem React: registro dos documentos abertos, `onSurfaceEvent(tipo, fn, opções)` (liga nas duas janelas), `activeField()`, `anyFocus()`, `isElement(x)` por `nodeType`.
2. `use-dock-window.ts`: ao receber `ready`, `window.open('', 'notch-dock', 'popup')`; limpa `head` e `body`; copia folhas de estilo com endereço absoluto, `lang`, classes e variáveis do `<html>`; espera o CSS carregar; manda `dockWindowOpened`. No StrictMode o efeito roda duas vezes: a segunda chamada acha a mesma janela.
3. `dock-surface.tsx`: portal com o `DockStack` e o `DockBar` de hoje. `window.innerWidth/innerHeight` passam a vir da janela da superfície (`dock-bar.tsx:92`, `dock-stack.tsx:76`, `use-click-area.ts:9`).
4. `use-click-area.ts`: tirar o `ready` para um efeito próprio, que roda uma vez. O gancho aceita `surface` e é usado duas vezes.
5. `use-drop-guard.ts`: ligar também na janela do dock. Sem isso, soltar um arquivo ali navega a página para ele.
6. `settings-mode.tsx`: quinto quadro, "Os dois", só com a capacidade `dockWindow`.
7. Trocar `instanceof` por `isElement`: `agents-view.tsx:11`, `use-drop-guard.ts:38`, `use-typing-field.ts:34`, `launcher.ts:223`.
8. `preview.mjs`: `--disable-popup-blocking` e acesso à segunda página pelo CDP (`dockPage()`).

**Testes sozinho:** `tsc`, `lint`, `node --test`; parser, `host-lint.ps1`, `modos.test.ps1`, `regiao.test.ps1`, `miniaturas.test.ps1`, `jumplist.test.ps1`, `tecla-win-numeros.test.ps1`, `sono.test.ps1`, `barra.test.ps1`, `capacidades-modulos.test.ps1`. O novo cobre: ida e volta de `ambos`, reserva e borda, lugar do dock em três escalas, recusa de outros `window.open`, `Get-SurfaceWindow` sem a janela.
**Regressão:** `bounds` de Só notch e Só dock idênticos aos da base.
**Cena (slot 181):** `janela-dupla.mjs`: as duas superfícies, recarga, troca de modo.

## 6. Parte 2 de 6: Cada coisa no seu lugar (M, só interface)

**Ele vê:** prévia, menus e painel abrem em cima do dock; avisos do Claude aparecem no notch; Win abre no dock.

**Arquivos**
- Novos: `lib/surface-owner.ts`, `components/notch-surface.tsx`, `tools/testes/superficie-dupla.test.mjs`, `tools/scenes/superficie-dupla.mjs`.
- Alterados: `notch.tsx`, `lib/surface.ts`, `dock-surface.tsx`, `dock-stack.tsx`, `dock-peek.tsx`, `use-panel-close.ts`, `use-esc-back.ts`, `use-typing-field.ts`, `quick-menu*.tsx`, `use-launcher-commands.ts`, `lib/launcher.ts`, `apps-tab.tsx`, `queue-tab.tsx`, `windows-view.tsx` e os demais ouvintes de `window`.

**Contrato interno**
```ts
export type SurfaceId = 'notch' | 'dock'
export function cardOwner(card: CardKind, openedAt: SurfaceId): SurfaceId
export function resolveSurfaces(input: SurfaceInput, panelAt: SurfaceId, menuAt: SurfaceId): { notch: Surface; dock: Surface }
```
Nos modos atuais, `resolveSurfaces` chama `resolveSurface` sem mudar nada.

**Passos**
1. `surface-owner.ts` com a tabela 3.2 e teste para **todos** os `CardKind`. Um tipo novo sem dono não compila (`Record<CardKind, …>`).
2. `notch.tsx`: estados `panelAt` e `menuAt`. `openPart`, `openPanel` e `openMenu` recebem a origem. Tirar o desenho do notch para `notch-surface.tsx`: move sem mudar.
3. Temporizadores de entrar e sair (`handleEnter`, `handleLeave`) por superfície. Sair do notch não fecha o painel do dock.
4. `pointer`: fecha só se a superfície é a do painel.
5. Ouvintes de `window` (Esc, clique fora, foco) passam por `onSurfaceEvent`. `document.hasFocus()` vira `anyFocus()` e `document.activeElement` vira `activeField()`. Lista: `grep -rn "window.addEventListener\|document.activeElement\|document.hasFocus" src`, fora de `src/phone`.
6. Painel aberto num lado e pedido no outro: fecha, troca `panelAt`, abre. Sem animação cruzada.
7. Menu rápido e lançador usam `settings.layout`, não `docked`. Em "Os dois", o item do menu rápido vira "Só o notch" ou "Só o dock", conforme onde clicou. No lançador entra "Notch e dock juntos".
8. `appsBody({ docked })`: em "Os dois", só busca, como no dock. Miniaturas mandam `surface`.

**Testes:** o novo, `surface`, `bounds`, `launcher`, `busca`; todas as cenas de `dock-*`, `modos`, `superficie`, `alt-tab`, `janelas`.
**Cena (slot 182):** permissão com menu de app aberto; painel no dock e depois no notch; Win duas vezes; Esc com campo de texto no dock.

## 7. Parte 3 de 6: Itens de cada um (M, toca o host)

**Ele vê:** o padrão pedido, sem nada repetido: ⊞, apps, bandeja e Neko embaixo; hora, data, status, música e Claude em cima.

**Arquivos**
- Novos: `lib/surface-items.ts`, `components/status-icons.tsx`, `tools/testes/itens-superficie.test.mjs`, `host/testes/itens-superficie.test.ps1`, `tools/scenes/itens-superficie.mjs`.
- Alterados: `host/settings-extra.ps1`, `host/settings.ps1`, `host/dock.ps1`, `lib/settings.ts`, `closed-pill.tsx`, `dock-bar.tsx`, `closed-battery.ts`, `notch.tsx`, `dock-surface.tsx`, `CONTRATOS.md` §5.

**Passos**
1. Host: `ConvertTo-SurfaceItems`, `ConvertFrom-UiSurfaceItems` (ausente = `$null`), `ConvertTo-UiSurfaceItems`, `Test-SurfaceItemsSet`, no molde de `ConvertTo-ControlLayout`. Incluir em `Get-`, `Send-` e `Save-NotchSettings`.
2. Host: `esconderSozinho` e `ampliar`, lidos e gravados. Reserva 0 com `esconderSozinho`. **As opções só aparecem na tela na parte 4.**
3. Host: leituras seguem o que está à mostra. CPU/RAM e bateria (`Use-NotchSettings`), `Send-DockStatus` (`dock.ps1:481`) e bandeja passam por `Test-SurfaceItemOn($id)`. O status no notch usa as mesmas leituras de hoje, sem temporizador novo.
4. `Send-ToUi` usa `-Depth 5` e `surfaceItems.both.notch.order` chega nesse limite: testar o JSON final, com lista vazia, de um item e cheia. Conferir a profundidade da gravação do `config.json`.
5. `lib/surface-items.ts`: tabela única `SURFACE_ITEMS: Record<ItemId, { label, icon, notch, dock, caps?, module? }>`, `itemsFor(settings, surface)` (lista ordenada do que aparece), `setItem`, `moveItem`, `resetItems`.
6. `closed-pill.tsx` e `dock-bar.tsx` desenham a partir de `itemsFor`. Os dois usam um mapa id → elemento.
7. ⊞: clique abre Apps com a busca (dock); botão direito abre o `powerMenu` no lugar do ícone. Sem o módulo Apps, o clique abre o `powerMenu`.
8. Sem o Neko no dock, clicar num vão continua abrindo o painel.

**Testes:** sem `itens`, `itemsFor` dá a lista de hoje em todas as combinações de `closed` × `dock.*`; ida e volta; lixo; mensagem sem o campo mantém. `host-snapshot.ps1` igual ao da base.
**Cena (slot 183):** imagem de Só notch e Só dock igual à base; padrão de "Os dois"; notch vazio; ordem trocada.

## 8. Parte 5 de 6: Dock mais esperto (M, só interface)

**Entra na main antes da parte 4**, para nenhuma opção aparecer sem efeito.

**Arquivos:** novos `lib/dock-overflow.ts`, `components/dock-overflow-card.tsx`, `hooks/use-dock-autohide.ts`, `lib/dock-magnify.ts`, testes e cena; alterados `dock-bar.tsx`, `dock-stack.tsx`, `dock-surface.tsx`, `lib/surface.ts`, `lib/surface-owner.ts`, `lib/notch-modes.ts`, `lib/bounds.ts`, `use-click-area.ts`, `notch.tsx`.

| O quê | Regra |
|---|---|
| **"…"** | Substitui a rolagem quando os apps não cabem. Abre um cartão com os escondidos: clique, botão direito, selo e atenção iguais. App em foco ou piscando sobe para a barra. Ocupa uma vaga e não conta para Win+1…9. |
| **Esconder sozinho** | Só no dock completo. Some 800 ms depois de o mouse sair, sem cartão, aviso, atenção, arrasto nem teclado. Desce em 0,2 s. |
| **Acordar** | Faixa de 8 px na borda, da largura do dock, por 150 ms. A proteção da barra do Windows tem 4 px (`$TASKBAR_GUARD`) e pode ficar por cima da faixa [S]: testar com a barra escondida. |
| **Escondido** | A barra continua montada: Win+1…9 segue valendo. A região vira só a faixa. |
| **Ícones que crescem** | Desligado por padrão. Ícone 1,35×, vizinhos 1,15×, só `transform`, 120 ms. Cresce para dentro da tela; `lib/bounds.ts` dá 12 px a mais só com o mouse no dock. Desliga com movimento reduzido, ao arrastar e no Modo Jogo. |

Partes ligáveis uma a uma vêm da parte 3. Rolar sobre o volume já existe.

**Testes:** `dock-overflow` (0, no limite, muitos, foco escondido), máquina de estados do esconder, `bounds` sem mudança com tudo desligado; cenas `dock-*`.
**Cena (slot 185):** 30 apps, cartão "…", escondido, acordando, piscando enquanto escondido, ícones crescidos.

## 9. Parte 4 de 6: A tela "O que aparece" (M, só interface)

**Lugar:** Ajustes › Aparência › **O que aparece**, a primeira aba.

```
[ prévia: mini tela com o notch em cima e o dock embaixo ]      fixa, ~84 px
[Só notch] [Só dock] [Os dois] [Mínimo]            [Padrão]
Notch   (Hora) (Data) (Status) (Música) (Uso) ...               arrastar = ordem
Dock    (⊞) (Apps) (Bandeja) (Neko)
Fora    (CPU e RAM) (Canto da área de trabalho) ...
```

- **Uma ficha por item.** Clique liga ou desliga ali. Arrastar na linha muda a ordem; arrastar para outra linha muda de lugar. O menu da ficha oferece "Notch", "Dock", "Nos dois", "Nenhum". Tudo funciona pelo teclado.
- Linha sem superfície no modo atual não aparece. Item fixo tem cadeado e explicação.
- Ficha travada por módulo ou capacidade diz o motivo, como hoje.
- **Prévia:** `ClosedPill` e `DockBar` de verdade, com dados de exemplo, em escala, com `inert` e sem animação. Eles mandam mensagens (`dockSlots`, pedidos de ícone): receber `preview` e **não mandar nada**.

| Botão | O que grava |
|---|---|
| Só notch / Só dock / Os dois | só `layout`; cada um lembra os seus itens |
| Mínimo | `layout: notch`, só Neko e Hora ligados |
| Padrão | itens e ordem do modo atual |

"Mínimo" e "Padrão" mostram **Desfazer** por 10 s, com a cópia dos ajustes só na memória.

**O que sai de onde**

| Hoje | Vai para |
|---|---|
| Aba Indicadores (11 itens) | "O que aparece"; a aba some |
| Segundos | menu da ficha Hora |
| Modo fino | aba Modo |
| Dock › Ícones da bandeja, Status, Data | "O que aparece" |
| Dock › Apps abertos, Abertos primeiro, Miniaturas, Notificações, por app, Menu da bandeja | ficam em Dock, com **Esconder sozinho** e **Ícones que crescem** |
| Aparência › Modo | variante, borda do dock, barra do Windows, reserva e Modo fino. O quadro "Os dois" da parte 1 sai daqui |

**Busca:** nenhum `SettingId` some. Só muda o campo `page` em `lib/settings-index.ts`, e a ficha leva `data-setting`. `mode.layout` aponta para os perfis. Ids novos: `items.windows`, `items.apps`, `items.trayMenu`, `items.bell`, `items.desktop`, `items.profile`, `dock.autoHide`, `dock.magnify`. `mode.dockEdge` em "Os dois" usa o `fallback` e explica que o topo é do notch.

**Arquivos:** novos `components/settings-items.tsx`, `components/surface-preview.tsx`, `components/item-chip.tsx`, `lib/item-drag.ts`, `lib/profiles.ts`, testes e cena. Alterados `settings-mode.tsx`, `settings-dock.tsx`, `lib/settings-pages.ts`, `lib/settings-index.ts`, `reveal-setting.ts`, `dock-bar.tsx` e `closed-pill.tsx` (só o `preview`). Sai `settings-closed.tsx`.

**Testes:** todo `SettingId` tem linha ou `fallback`; perfis e desfazer; soltar em cada linha; a prévia não manda mensagem. Cenas `ajustes-*`, `organizar-ajustes`, `estilo`.
**Cena (slot 184):** os três modos em P, M e G, sem rolagem horizontal; arrastar; busca por "relógio", "bandeja", "iniciar".

## 10. Parte 6 de 6: Celular e Linux (M, não toca o host do Windows além de uma lista)

1. **Celular (P):** `phone/relay.js`, `host/phone-settings.ps1` e `phone/remote-settings-pages.tsx` aceitam `both` com confirmação. A opção só aparece com a capacidade `dockWindow`. Testes: `test:phone` e `celular-ajustes.test.ps1`.
2. **Linux:** `setWindowOpenHandler` aceita só `notch-dock` e abre a segunda `BrowserWindow`, com recorte, sticky e sem foco, como a principal [S: não testei no Electron]. Arquivos: `linux/window.js`, `main.js`, `settings.js`, `placement.js`, `reserve.js`, `dock.js`, teste novo.
   - `window.js` guarda `rects`, `hidden` e `keyboardOn` por janela: criar a segunda pela mesma função, com nome.
   - A guarda de foco (`watchFocus`) precisa reconhecer as **duas** janelas como nossas; senão uma devolve o foco para a outra.
   - Se não funcionar no i3, a capacidade fica `false` e o Linux segue com um por vez.

**Cena (slot 186):** Ajustes do celular com as três opções.

## 11. Ordem e o que roda junto

| Ordem | Parte | Host? | Junto com |
|---|---|---|---|
| 0 | `notch-mais-vivo` V1, **se ele já pediu** | não | nada desta frente |
| 1 | As duas janelas (1 de 6) | **sim** | nada em `notch.tsx` |
| 2 | Cada coisa no seu lugar (2 de 6) | não | fases só de host |
| 3 | Itens de cada um (3 de 6) | **sim** | 6 (Linux) |
| 4 | Dock mais esperto (5 de 6) | não | 6 |
| 5 | A tela "O que aparece" (4 de 6) | não | 6 |
| 6 | Celular e Linux (6 de 6) | lista em `phone-settings.ps1` | 3, 4 ou 5 |

- As partes 4 e 5 podem ser escritas em paralelo. Só `dock-bar.tsx` se cruza. Juntar a 5 antes.
- **V1 do visual:** muda a altura do painel e a mola em `notch.tsx` e `dock-stack.tsx`. Fazer antes da parte 1 ou depois da 2, nunca no meio. A altura do painel deve usar o `view` da superfície.
- **V4 do visual** e a parte 4 mexem nos mesmos Ajustes: uma de cada vez.
- Dá para parar depois da parte 3 com o pedido principal funcionando.
- Executoras em Sonnet, esforço alto. Build e prévia ficam com a orquestradora.

## 12. Riscos

| Risco | O que fazer |
|---|---|
| Transparência ou região falha na segunda janela | corte da parte 1; plano B na §2.5 |
| A principal para de desenhar e congela as animações do dock (o relógio das animações é o dela) | as duas somem e voltam juntas, nunca uma só |
| 240 Hz com duas janelas | nada em loop; medir parado e abrindo o painel no Avell |
| Ouvinte ligado só na janela principal (Esc não fecha no dock) | `onSurfaceEvent`; teste que procura `window.addEventListener` fora da lista permitida |
| Neko ou avisos em dobro | um dono por cartão e teste de repetição no padrão |
| Memória no fechamento do host | destruir a segunda antes da principal |
| Anti-cheat | nenhuma injeção nem handle novo; a segunda janela é pequena e some em tela cheia |
| Smart App Control | nenhuma DLL nova; as mesmas três, assinadas |
| Barra do Windows some e o dock não aparece | `Sync-TaskbarHidden` em `ambos` só depois do `dockWindowOpened { ok: true }`; sem resposta em 5 s, volta para Notch **só na memória** e registra no log |
| `notch.tsx` grande e disputado | parte 2 tira o desenho para arquivo próprio |

**Para desfazer:** escolher "Só notch". A segunda janela fecha e a barra do Windows segue a regra do Modo Notch.

## 13. Roteiro no notch real (orquestradora)

Avisar antes. Copiar `config.json` para `.bak`, `npm run build`, reabrir pelo comando do `CLAUDE.md`. Prints em 24 bits.

1. **Parte 1:** ligar "Os dois". Clicar em janelas entre o notch e o dock, e ao lado deles. Maximizar uma janela: para acima do dock. Arrastar o notch, soltar no meio e embaixo. Vídeo em tela cheia: somem os dois e voltam. Trocar de monitor. Recarregar 10 vezes. Fechar: a barra do Windows volta.
2. Medir com `scripts/medir-notch.ps1 -Segundos 60`: base e versão nova em Só notch e Só dock; versão nova em Os dois. Comparar com a §2.5.
3. **Parte 2:** permissão do Claude com menu de app aberto; digitar na busca do dock; Win, Win+N, Win+1; Esc; Alt+Tab.
4. **Parte 3:** nada repetido; ⊞ com os dois botões; tirar da tomada; tocar música.
5. **Parte 5:** 20 apps abertos; esconder sozinho com a barra do Windows escondida e visível; ícones crescendo a 240 Hz.
6. **Parte 4:** arrastar fichas, perfis, desfazer, busca.
7. **No Avell, em casa:** CS2 com Modo Jogo; mira e mouse certos; FACEIT aberto.

Deu errado: restaurar o `.bak` e reabrir.

## 14. Decisões que são do Gustavo (já assumidas, não travam)

1. **Botão ⊞ de volta?** Ele saiu do dock em 16/12. **Assumido:** volta ligado em "Os dois", como no pedido, e fica desligado em Só dock.
2. **Onde a tecla Win abre em "Os dois"?** **Assumido:** no dock, perto dos apps. Avisos (Win+N) e Controle (Win+A) abrem no notch.
3. **Notch e dock em telas diferentes?** **Assumido:** não nesta frente; os dois na mesma tela.
