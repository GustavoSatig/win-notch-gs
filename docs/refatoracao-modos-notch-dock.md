# Refatoração dos modos: Notch e Dock

> Especificação para implementar sem o histórico das sessões. Repositório: `note-setup` (Avell: `C:\Projetos\Pessoal\note-setup`; ThinkPad: `C:\dev\win-notch-gs`), Notch 2.0 na pasta `notch2/`. Antes de qualquer código, leia o `CLAUDE.md` (máquina, lições e regras) e o `NOTCH2.md`. Base: `main` em `99ef2f6` (tudo commitado). Status: **implementado (07/12/2026**, Modos onda 1 = sessão `note-setup #5`, 2A = `#10`, 2B = `#8`, onda 3 = `#12`; detalhe no `LOG.md` e no `NOTCH2.md`, Roteiro, passos 3 a 5). O texto abaixo é o plano original e fica como histórico.

## 1. Resumo e glossário

**Objetivo.** Hoje o jeito como o notch aparece sai de várias configs soltas: exibição Fixo/Dinâmico, posição topo/ilha/"barra", `dock.apps`, `dock.onde` e "Esconder a barra". Elas se combinam por regras implícitas: o modo dock depende de a posição salva ser exatamente `x 0.5, y 1.0, flutuante`. A refatoração troca isso por **dois modos explícitos**, cada um com **duas variantes**; redefine o que cada estado mostra e o que cada botão abre; reorganiza Ajustes › Barra/Fechado e migra a config antiga sem perder nada.

**Glossário (nomes propostos; a pergunta 9 da seção 10 confirma)**

| Nome na interface | Chave na config (pt) | Chave na UI (en) | O que é |
| :--- | :--- | :--- | :--- |
| **Modo Notch** | `modo: "notch"` | `layout: 'notch'` | Notch no topo da tela. Pode deslizar no topo ou virar ilha flutuante arrastando |
| **Modo Dock** | `modo: "dock"` | `layout: 'dock'` | Barra na base da tela, centralizada, no lugar da barra do Windows |
| **Notch · Neko** | `variante.notch: "neko"` | `variant.notch: 'neko'` | Em repouso, só o Neko pendurado no topo. Mouse parado nele abre o painel (é o "Dinâmico" de hoje) |
| **Notch · Faixa** | `variante.notch: "faixa"` | `variant.notch: 'strip'` | Em repouso, a faixa com Neko, chips e hora (é o "Fixo" de hoje) |
| **Dock · Neko** | `variante.dock: "neko"` | `variant.dock: 'neko'` | Em repouso, só o Neko sentado na base. Mouse parado nele mostra o **dock inteiro**. Não reserva espaço |
| **Dock · Completo** | `variante.dock: "completo"` | `variant.dock: 'full'` | Dock inteiro sempre à mostra: apps, bandeja, status, hora, avisos. Pode reservar espaço |

Termos: **repouso** = o que aparece quando nada acontece; **cartão** = aviso (peek), menu ou painel; **base** = no modo Dock, o Neko sentado ou o dock; **destino** = a parte do painel que um botão abre.
Por que não "Notch–Docked": "docked" já é o nome do modo Dock no código e na conversa; "Faixa" descreve o que aparece e não colide. Alternativa para "Completo": "Barra" (evitado porque "barra" já quer dizer "barra do Windows").

## 2. Estado atual (referência curta)

| Assunto | Como é hoje | Onde |
| :--- | :--- | :--- |
| Posições | Topo (centro ou deslizado), ilha flutuante (arrastada; na metade de baixo abre para cima) e posição "barra" = ilha com `x 0.5, y 1.0, flutuante` | `notch2.ps1` `Move-NotchTo`, `Restore-NotchPlace`, `Stop-NotchDrag`; `taskbar.ps1` `$BAR_PLACE`, `Test-NotchBarPlace`, `Set-NotchBarPlace` |
| Posição salva | `posicao` (cópia da tela atual), `telas.{chave}` (por tela, fração 0–1), `tela` | `monitors.ps1` `Add-NotchScreens`, `Set-ActiveMonitor`, `Save-NotchSection` |
| Modo dock | `dock.apps && (posição barra \|\| dock.onde == 'sempre')` | UI `lib/settings.ts` `isDockMode`; host `settings-extra.ps1` `Test-DockModeFor`, `notch2.ps1` `Test-DockMode` |
| Métricas do dock | Folga da borda 6 px (fora do dock: 30) e altura 40 (fora: 34) | `notch2.ps1` `Update-DockMetrics`, `$DOCK_EDGE_GAP`, `$DOCK_PILL_H`; UI `DOCK_H`, `DOCK_R` |
| Exibição | `exibicao: fixo\|dinamico`. Dinâmico + nada acontecendo + não flutuante (ou dock) = estado `hidden` (Neko pendurado ou sentado) | `notch.tsx` `idleMode`, `busy` |
| `busy` | Modo Jogo, foco e, **só fora do dock**, Claude trabalhando/esperando | `notch.tsx` |
| Estados (`Mode`) | `hidden`, `closed`, `permission`, `question`, `done`, `meeting`, `sent`, `focus`, `battery`, `usage`, `summary`, `menu`, `appMenu`, `trayMenu`, `open`; uma caixa só que muda de forma (prioridade no `const mode`) | `notch.tsx` (`const mode`); `lib/notch-modes.ts` (`Mode`, `SIZES`) |
| Avisos no dock | `done` sem fila, `sent`, `battery`, `usage`, `summary` viram um trecho dentro do dock (`DockNotice`); os outros substituem o dock | `notch.tsx` `dockNotice`, `dock-notice.tsx` |
| Dinâmico no dock | Neko sentado (30×24). Mouse parado 320 ms mostra o dock (`dockPeek`); ao sair, volta ao Neko em 1,5 s | `notch.tsx` `handleEnter`/`handleLeave`, `mascot.tsx` `SittingMascot` |
| Abrir o painel | `abrirPainel: passar\|clicar`. No dock só a zona do Neko abre (300 ms) ou clique num vão | `notch.tsx`, `dock-bar.tsx` `startWake` |
| Painel | 760×310: abas Agora/Fila/Note/Apps/Agentes, chip de uso, sino (Avisos), engrenagem (Ajustes); Agenda pelo card do relógio | `panel-view.tsx` (conteúdo), `lib/panel-tabs.ts` (abas), `notch.tsx` (`mode === 'open'`) |
| Reserva | AppBar na base: (40 + 6 + 4) × zoom × escala. Só com dock + Fixo + `esconderBarra` + `dock.reservar` | `dock.ps1` `Get-DockReservePx`, `Sync-DockReserve`; `monitors.ps1` desconta a reserva da área útil |
| Esconder a barra do Windows | `esconderBarra` (bool): oculta automaticamente + faixa de 4 px; volta ao fechar o notch; vigia reabre o notch se ele cair | `taskbar.ps1` `Sync-TaskbarHidden`; `maintenance.ps1` `Sync-Watchdog`; `scripts/vigia.ps1` `Test-BarraEscondida` |
| "Usar como barra" | Liga `esconderBarra` + `dock.apps` e manda `barPlace`; "Voltar" desliga os dois e manda `resetPlace` | `settings-bar.tsx` |
| Menu do botão direito | Modo Jogo, Note, Ajustes, Foco, Outra tela, Voltar pro centro, Colocar como barra, Fechar | `quick-menu.tsx`, `quick-menu-card.tsx`, `lib/notch-modes.ts` (`quickMenuWidth`); estado único dos menus em `lib/menus.ts` + `hooks/use-card-menus.ts` |
| Tecla Win | Win e Win+S → Apps; Win+N → Avisos; Win+A → Note; Win+B → Apps › Segundo plano; contrato `shellOpen`/`shellAck` | `winkey.ps1`, `lib/shell.ts`, `notch.tsx` `openPart` |
| Modo Jogo | Controle verde no lugar do Neko, sem avisos do Claude, chip de FPS (jogo em janela) | `notch.tsx`, `closed-pill.tsx`, `dock-bar.tsx` |
| Tela cheia | Na tela do notch a janela some (`ShowWindow 0`) e as faixas da barra somem junto | `notch2.ps1` `Update-ScreenState`, `monitors.ps1` `Update-FullscreenHide` |
| Monitor externo | Troca de telas reinicia o host (`-Reinicio`); "Outra tela" leva o notch/dock junto; a reserva é por monitor | `notch2.ps1` `$displayTimer`, `monitors.ps1` `Move-NotchToScreen` |
| Região clicável | Um retângulo (`bounds`) → `SetWindowRgn`; recorta também o desenho; cresce antes da animação e encolhe no fim; `tight` = só o notch | `hooks/use-click-area.ts` (`reportBounds`); `notch2.ps1` `Set-HitRegion`, `$pointerTimer` |
| Janela do host | 900×420 DIPs × zoom (P 0,85 / M 1 / G 1,15) | `notch2.ps1` `$WINDOW_W`, `$WINDOW_H`, `$ZOOM` |

## 3. Modelo-alvo: modo × estado
Regras gerais:
- **Modo Notch = uma caixa que muda de forma**, como hoje: o repouso vira aviso, menu ou painel.
- **Modo Dock = duas camadas.** Embaixo fica a **base** (Neko sentado ou dock); em cima, o **cartão** (aviso, menu ou painel) flutuando 8 px acima do dock. O dock **nunca vira outra coisa**; no Dock · Neko, qualquer cartão faz o dock aparecer embaixo. A pergunta 1 (seção 10) decide entre isso (recomendado) e o jeito de hoje (o dock vira o painel).

### 3.1 Matriz

| Estado | Notch · Neko | Notch · Faixa | Dock · Neko | Dock · Completo |
| :--- | :--- | :--- | :--- | :--- |
| **Repouso** | Neko pendurado 30×22, sem fundo, colado no topo. Na ilha flutuante vale a Faixa | Faixa 34 de altura, largura do conteúdo (mín. 64), r 15 | Neko sentado 30×24, 6 px acima da base, sem fundo | Dock 40 de altura, largura do conteúdo (máx. 880), r 18, 6 px acima da base |
| **Atividade** (Modo Jogo, foco, Claude trabalhando/esperando) | Vira Faixa enquanto durar | Faixa (humor no Neko e no brilho) | Modo Jogo e foco mostram o dock; Claude trabalhando **não** (só a cor do Neko) | Dock |
| **Mouse parado** | 320 ms no Neko → painel (vale também com "Painel: clicar") | 140 ms → painel ("passar"); "clicar" = só com clique | 320 ms no Neko → dock; ao sair, 1,5 s → Neko | Nada (passar o mouse nos ícones não abre o painel) |
| **Painel** | Caixa 760×310 descendo do topo (ilha na metade de baixo: subindo) | Igual | Cartão 760×310 em cima do dock (o dock aparece e fica) | Cartão 760×310 em cima do dock |
| **Aviso de baixa prioridade** (terminou sem fila, fila enviada, bateria, uso, resumo) | Cartão-aviso (a caixa vira o aviso) | Igual | O dock aparece com um trecho de aviso ao lado do Neko (até 260 px) | Trecho dentro do dock |
| **Aviso com botões** (permissão, pergunta, terminou com fila, reunião, foco acabou) | A caixa vira o aviso | Igual | Cartão em cima do dock (o dock aparece) | Cartão em cima do dock |
| **Menu rápido** (botão direito) | A caixa vira o menu | Igual | Cartão centrado em cima do dock | Igual |
| **Menu de app / do `^`** | Não existe | Não existe | Cartão 320 × até 240 em cima do ícone clicado | Igual |
| **Tela cheia na tela do notch** | Janela some | Igual | Janela some; a reserva fica | Igual |
| **Modo Jogo** | Faixa com o controle no lugar do Neko e chip de FPS (jogo em janela); sem avisos do Claude; reunião só no sino | Igual | Dock com o controle no botão do Neko | Igual |
| **Reserva de espaço** | Nunca | Nunca | Se `dock.reservarNeko` (altura do dock, fixa; desde 08/12) | Se `dock.reservar` (com ou sem a barra do Windows; desde 08/12) |
| **Barra do Windows** | Escondida se `esconderBarra` | Igual | Igual | Igual |
| **Arrastar** | Sim (topo ou ilha) | Sim | **Não** (mudar de tela: "Outra tela") | Não |
| **Região clicável em repouso** | Só o Neko (`tight`, 450 ms depois da animação) | Faixa + margem do brilho (30) | Só o Neko (`tight`) | Dock + 12 px nas laterais + 6 embaixo, **0 em cima** (3.3) |

### 3.2 Medidas e animação (px de CSS × zoom)

| Peça | Medida | Posição | Animação (sem loop) |
| :--- | :--- | :--- | :--- |
| Neko pendurado | 30×22 | Topo, centro + `dx` | Entra descendo com balanço (spring 240/8), só na entrada |
| Neko sentado | 30×24 | Base − 6 | Entra subindo (spring 260/10), só na entrada |
| Faixa | h 34, w do conteúdo | Topo ou ilha | Spring 420/36 em largura e altura |
| Dock | h 40, w ≤ 880 (o que não cabe vai para o cartão do "…") | Centro da base − 6 | Neko → dock: opacidade + escala 0,97 → 1 em 160 ms |
| Cartão no dock | Tamanhos de `SIZES` (painel 760×310; pergunta até **320** no dock, por causa da janela de 420) | Base do cartão = base − 6 − 40 − **8**; x no centro (menus de app/`^`: no centro do ícone, preso dentro da janela) | Opacidade + `y: 8 → 0` + escala 0,97 → 1, 220 ms, origem embaixo no centro; tamanho por spring 420/36 |
| Caixa do Notch | Igual a hoje | Igual a hoje | Igual a hoje |

Proibido: `filter: blur` animado e animação CSS em loop com o notch fechado (tela de 240 Hz). O brilho "respirando" continua só com o painel aberto. Altura no dock: cartão 310 + 8 + dock 40 + 6 = 364 ≤ 420 (janela); pergunta de 320 chega a 374; acima disso a margem do brilho no topo é cortada.

### 3.3 Região clicável no modo Dock
`SetWindowRgn` também recorta o desenho, então a região tem que conter tudo o que aparece.
- Com cartão aberto, a região é a **união de dois retângulos**: o da base (Neko ou dock) e o do cartão + 30 px de brilho em volta (encostando no dock, sem vão). O host precisa aceitar vários retângulos (contrato `bounds.rects`, seção 7).
- Em cima do dock a margem é 0: o brilho (`box-shadow: 0 12px 32px -12px`) aponta para baixo.
- Risco ainda não medido: hoje sobram 30 px de área clicável acima do dock; com a reserva de 50 px, ~26 px disso ficam por cima das janelas maximizadas e os cliques vão para o notch. Conferir no notch real que isso sumiu.

## 4. Composição de cada peça

| Peça | Notch · Neko | Notch · Faixa | Dock · Neko | Dock · Completo | Config | Padrão |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Neko** | Pendurado (repouso), na Faixa (atividade) | Na faixa, opcional | Sentado (repouso); botão à esquerda do dock | Botão à esquerda do dock, **sempre** (é quem abre o painel) | `fechado.mascote` (só na Faixa) | Ligado |
| **Chips** (agentes, FPS, foco, fila, CPU/RAM, uso, limite, música) | Na Faixa (atividade) | Sim | No dock | Sim, entre os apps e o `^` | `fechado.agentes`, `fps`, `fila`, `sistema`, `uso`, `limite`, `musica` (o foco não tem chave) | Tudo ligado menos `sistema` |
| **Hora** | Na Faixa | Sim | No dock | Sim | `fechado.hora`, `fechado.segundos` | Ligado / ligado |
| **Data** | Não | Não | No dock | Sim | `dock.data` | Ligado |
| **⊞ Apps** | Não | Não | No dock | Sim | — | Sempre |
| **Apps fixados** | Não | Não | No dock | Sim | Fixados de `apps.json` | Sempre |
| **Apps abertos** | Não | Não | No dock | Sim | `dock.abertos` | Ligado |
| **`^` Bandeja** | Não | Não | No dock | Sim | — | Sempre |
| **Status** (rede, som, bateria) | Não | Não | No dock | Sim | `dock.status` | Ligado |
| **Sino** (ponto âmbar) | Só no cabeçalho do painel | Igual | No dock e no painel | Igual | — | Sempre |
| **Canto da área de trabalho** | Não | Não | Na ponta direita do dock | Igual | — | Sempre |
| **Trecho de aviso** | Não (vira cartão-aviso) | Não | Dentro do dock | Igual | — | — |
| **Avisos com botão** | Caixa | Caixa | Cartão | Cartão | `reunioes`, `avisosUso`, `som` | Como hoje |
| **Modo Jogo** | Controle no lugar do Neko | Igual | Igual | Igual | Menu, Note › Modo Jogo | — |

Ordem do dock (esquerda → direita), igual à de hoje: Neko · trecho de aviso · ⊞ · | · apps (abertos primeiro; o que não cabe vai para o "…") · | · chips · `^` · status · hora/data · sino · canto.

## 5. Mapa de botões → destino
Destinos novos, todos internos da interface (o host continua mandando só `apps | notices | device | tray`): `now` (aba Agora), `queue` (aba Fila), `agents` (aba Agentes), `calendar` (aba Agora com a Agenda aberta), `background` (aba Note › Segundo plano: o que abre com o Windows e o que está rodando), `settings:<página>`.

| Elemento | Clique | Botão direito | Meio | Passar o mouse | Teclado | Destino |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Neko pendurado (Notch · Neko) | Painel | Menu rápido | — | 320 ms → painel | — | Última aba usada |
| Faixa (fora dos chips) | Painel (só no "clicar") | Menu rápido | — | 140 ms → painel ("passar") | — | Última aba |
| Neko sentado (Dock · Neko) | Mostra o dock | Menu rápido | — | 320 ms → dock | — | — |
| Neko no dock | Painel | Menu rápido | — | 300 ms → painel (só "passar") | — | Última aba |
| Vão do dock | Painel | Menu rápido | — | — | — | Última aba |
| ⊞ Apps | Aba Apps (janelas) | Menu rápido | — | Dica | Win, Win+S | Apps (busca focada quando vem da tecla) |
| Ícone de app | Abre / foca / minimiza / alterna (`dockClick`) | Menu do app (janelas, Nova janela, Fixar, Fechar) | Nova instância (`dockLaunch`) | Dica "Nome · N janelas" | — | — |
| `^` | Menu da Bandeja (cartão) | Menu rápido | — | Dica | Win+B → Apps › Bandeja | Menu: ícones + "Bandeja do Windows" |
| Status | Aba Note | Menu rápido | — | Dica com rede/som/bateria | Win+A | Note |
| Hora/data (dock) | **Novo:** Agenda | Menu rápido | — | Dica com a data por extenso | — | `calendar` |
| Hora (Faixa) | **Novo:** Agenda (só no "clicar") | Menu rápido | — | — | — | `calendar` |
| Sino | Avisos | Menu rápido | — | Dica com não lidos | Win+N | Avisos |
| Canto | Mostra a área de trabalho (`ToggleDesktop`) | — | — | Realça | — | — |
| Chip de uso da IA | Ajustes › Uso da IA (como hoje) | Menu rápido | — | Dica | — | `settings:usage` |
| Chip de agentes | **Novo:** aba Agentes | Menu rápido | — | Dica | — | `agents` |
| Chip da fila | **Novo:** aba Fila | Menu rápido | — | Dica | — | `queue` |
| Chip CPU/RAM | **Novo:** Note › Segundo plano | Menu rápido | — | Dica | — | `background` |
| Chip de limite | **Novo:** aba Agora (faixa do limite no card do Claude) | Menu rápido | — | Dica | — | `now` |
| Capa da música | **Novo:** aba Agora | Menu rápido | — | Dica com título e artista | — | `now` |
| Chips de foco e FPS | Nada | Menu rápido | — | Dica | — | — |
| Painel › sino / engrenagem | Avisos / Ajustes (alterna) | — | — | — | Esc fecha o painel | — |
| Menu rápido › Virar dock / Virar notch | Troca o modo (6.3) | — | — | — | — | — |

Notas: na Faixa com "Painel: passar", parar o mouse já abre o painel antes do clique, então os destinos dos chips da Faixa só valem no "clicar"; no dock valem sempre. Esc fecha o cartão; a Win de novo, com a mesma parte aberta pela tecla, fecha (como hoje).
**Nomes:** hoje "Segundo plano" quer dizer duas coisas (ícones da bandeja em `^`/Apps/Win+B, e Note › Segundo plano com inicialização e processos). Proposta: os ícones da bandeja passam a se chamar **"Bandeja"** (menu do `^`, aba Apps, Ajustes › Teclado) e "Segundo plano" fica só na aba Note (pergunta 8).

## 6. Configuração
### 6.1 `config.json` (seção `notch`, chaves em português)
```json
{
  "notch": {
    "tamanho": "M",
    "modo": "dock",
    "variante": { "notch": "faixa", "dock": "completo" },
    "abrirPainel": "passar",
    "fechado": { "mascote": true, "hora": true, "segundos": true, "musica": true, "limite": true, "sistema": false, "fila": true, "fps": true, "uso": true, "agentes": true },
    "esconderBarra": true,
    "dock": { "abertos": true, "reservar": true, "status": true, "data": true },
    "posicao": { "x": 0.3, "y": 0, "flutuante": false },
    "telas": { "<chave>": { "x": 0.3, "y": 0, "flutuante": false } },
    "tela": "<chave>"
  }
}
```
- **Novas:** `modo` (`notch` \| `dock`, padrão `notch`) e `variante` (`notch`: `neko` \| `faixa`, padrão `faixa`; `dock`: `neko` \| `completo`, padrão `completo`).
- **Saem:** `exibicao`, `dock.apps` e `dock.onde` (a próxima gravação descarta).
- **Ficam:** `esconderBarra` continua **booleano** (`scripts/vigia.ps1` e `maintenance.ps1` leem como bool; virar objeto por modo faria o vigia achar que a barra está sempre escondida); `fechado` mantém o nome (na interface vira a página "Faixa"); `posicao`/`telas`/`tela` só valem no modo Notch (o Dock vai sempre para o centro da base da tela escolhida, e `tela` vale nos dois).
- Valor inválido vira o padrão; chave desconhecida é descartada (padrão do `settings-extra.ps1`).

### 6.2 Migração (só quando a seção não tem `modo`)
Função pura `Resolve-LegacyLayout($cfg)` em `settings-extra.ps1`:

| Config antiga | Resultado |
| :--- | :--- |
| `dock.apps` verdadeiro e (`posicao` ou alguma entrada de `telas` igual a `{x 0.5, y 1, flutuante true}`, ou `dock.onde == "sempre"`) | `modo: "dock"`; as entradas iguais à posição barra saem de `posicao` e `telas` |
| Qualquer outro caso | `modo: "notch"` (a posição barra com `dock.apps` desligado continua como ilha, que é válida) |
| `exibicao == "dinamico"` | `variante: { notch: "neko", dock: "neko" }` |
| `exibicao` fixo ou ausente | `variante: { notch: "faixa", dock: "completo" }` |
| `dock.abertos/reservar/status/data` e `esconderBarra` | Mantidos |

Voltar para uma versão antiga do host (sem `exibicao` e sem `dock.apps`) abre o notch no topo, fixo: aceitável.

### 6.3 `lib/settings.ts` (inglês)
```ts
export type Layout = 'notch' | 'dock'
export type NotchVariant = 'neko' | 'strip'
export type DockVariant = 'neko' | 'full'
export interface LayoutVariants { notch: NotchVariant; dock: DockVariant }
export interface DockSettings { openApps: boolean; reserve: boolean; status: boolean; date: boolean } // sem apps e where
// NotchSettings: sai `display`; entram `layout: Layout` e `variant: LayoutVariants`; `hideTaskbar: boolean` continua
// Placement: sai `bar`; entra `layout: Layout` (verdade do host: já reposicionou a janela)
export const nekoRest = (s: NotchSettings, layout: Layout) => s.variant[layout] === 'neko'
```
- Padrões: `layout: 'notch'`, `variant: { notch: 'strip', dock: 'full' }`, `dock: { openApps: true, reserve: true, status: true, date: true }`.
- `normalizeSettings`: `layout` diferente de `'dock'` vira `'notch'`; sem `variant`, usa o `display` antigo se vier (preview antigo): `dynamic` vira `neko` nos dois.
- `isDockMode` sai; em `notch.tsx`, `docked = placement.layout === 'dock'`. A posição vem do host para não desenhar um dock no topo por um instante enquanto a janela ainda não mudou de lugar.
- **Trocar o modo:** a interface salva `{ ...settings, layout: 'dock', hideTaskbar: true }` ou `{ ...settings, layout: 'notch', hideTaskbar: false }` (vale para os quadros dos Ajustes e para "Virar dock/notch" do menu). Trocar só a variante não mexe em `hideTaskbar`. Depois da troca o Gustavo pode religar/desligar "Esconder a barra" à mão (pergunta 4).

### 6.4 Ajustes reorganizados
Coluna lateral: **Geral · Modo · Faixa · Teclado · Claude · Neko · Uso da IA · Módulos · Sobre**. A página `bar` vira `mode`; a `closed` mantém o id com rótulo "Faixa". Área útil da página: ~590×250 px; nada pode passar do fundo.

**Geral** (`settings-general.tsx`): esquerda Tamanho, Painel (Passar/Clicar), Foco; direita Som do Claude, Avisar reuniões. **Exibição sai** (virou variante). Texto do Painel: "Passar: abre ao parar o mouse no notch (no dock, no Neko). Clicar: só abre com um clique."

**Modo** (novo `settings-mode.tsx`, substitui `settings-bar.tsx`), grade de 2 colunas.
- Esquerda, card "Modo" com 4 quadros 2×2 (`data-setting="mode.layout"`), cada um com mini-desenho em CSS (retângulo de tela 44×28 com ponto = Neko ou barra, no topo ou na base, e o nome embaixo); selecionado com `bg-white/[0.14]` + anel esmeralda. Linha de descrição do selecionado:
  - Notch · Neko: "Só o Neko pendurado no topo. Pare o mouse nele para abrir o painel; quando algo acontece (Claude trabalhando, foco, Modo Jogo), aparece a faixa."
  - Notch · Faixa: "Faixa no topo com o Neko, a hora e os chips que você escolher em Faixa."
  - Dock · Neko: "Só o Neko sentado na base. Pare o mouse nele para ver o dock inteiro. Não reserva espaço."
  - Dock · Completo: "Dock inteiro na base: apps, bandeja, status, hora e avisos."
- Direita, opções do modo selecionado:
  - Notch: "Esconder a barra do Windows" (`mode.hideTaskbar`: "Com o notch aberto a barra some e o espaço volta para os apps; ao fechar o notch, ela volta."); texto "Arraste o notch para mudar de lugar. Botão direito › Voltar pro centro."
  - Dock: "Esconder a barra do Windows"; "Reservar espaço" (`mode.reserve`: "Janelas maximizadas param acima do dock.", desativado com motivo "Só no Dock · Completo com a barra do Windows escondida."); "Apps abertos" (`mode.openApps`); "Ícones de status" (`mode.status`: "Rede, som e bateria (clique abre a aba Note)."); "Data" (`mode.date`: "Dia e data embaixo da hora.").
- Trocar o modo nos Ajustes muda a janela de lugar e fecha o painel; a descrição avisa "A tela muda de lugar na hora."

**Faixa** (`settings-closed.tsx`, rótulo "Faixa"): título "A faixa e o dock mostram"; os mesmos 10 itens e ids `closed.*`; nota "No dock o Neko fica sempre: é o botão do painel. Data e ícones de status ficam em Modo."

**Busca** (`settings-pages.ts` + `settings-index.ts`): saem `general.display` e `bar.*`; entram `mode.layout`, `mode.hideTaskbar`, `mode.reserve`, `mode.openApps`, `mode.status`, `mode.date`. As palavras-chave mantêm as antigas ("barra dock taskbar dinamico fixo exibicao neko pendurado sentado faixa base topo").

**Teclado:** "Win+B → Segundo plano" vira "Win+B → Bandeja" (se a pergunta 8 confirmar).

## 7. Contratos host ↔ interface e arquivos
### 7.1 Mensagens

| Mensagem | Hoje | Depois |
| :--- | :--- | :--- |
| `notchConfig` (host → UI) e `notchConfigSave` (UI → host) | `display`, `dock.{apps,openApps,reserve,status,date,where}` | Sem `display`; com `layout`, `variant {notch: 'neko'\|'strip', dock: 'neko'\|'full'}`; `dock.{openApps,reserve,status,date}` |
| `placement` (host → UI) | `{dx, floating, up, dragging, moved, bar, edgeGap}` | `{dx, floating, up, dragging, moved, layout, edgeGap}`. No dock: `floating: true`, `up: true`, `moved: false`, `edgeGap: 6` |
| `barPlace` (UI → host) | Põe na posição barra | **Sai** (a troca vai por `notchConfigSave`) |
| `resetPlace` | Volta ao centro | Igual; no modo Dock não faz nada |
| `dragStart`/`dragEnd` | Arrasta | No modo Dock a UI não manda e o host ignora |
| `bounds` (UI → host) | `{x, y, w, h}` | `{x, y, w, h, rects?: {x,y,w,h}[]}`: `x..h` = retângulo que contém tudo (compatível); `rects` = união; sem `rects`, o host usa o retângulo único |
| `shellOpen`/`shellAck` | `apps\|notices\|device\|tray` | Igual (os destinos novos são só da UI) |

### 7.2 Arquivos e funções, na ordem
**Host (Onda 1)**
1. `notch2/host/settings-extra.ps1`: entram `$LAYOUTS`, `$BAR_PLACE` (vem do `taskbar.ps1`), `ConvertTo-Layout`, `ConvertTo-Variants`, `ConvertFrom-UiLayout`, `ConvertFrom-UiVariants`, `ConvertTo-UiVariants` (`faixa`↔`strip`, `completo`↔`full`), `Test-BarPlace`, `Resolve-LegacyLayout`, `Remove-BarPlaces`; `$DOCK_FLAGS` sem `apps` e `ConvertTo/From-UiDock` sem `onde`/`where`; sai `Test-DockModeFor`.
2. `notch2/host/notch2.ps1`: `Get-NotchSettings` lê `modo`/`variante` ou migra (sem `exibicao`) e, depois de `Add-NotchScreens`, chama `Remove-BarPlaces` se a migração deu dock; `Send-NotchSettings` e `Save-NotchSettings` com `layout`/`variant` no lugar de `display`; `Test-DockMode` = `$script:notchSettings.modo -eq 'dock'`; `Restore-NotchPlace`: no dock, `Move-NotchTo (centro da tela) ($m.bottom) $true`; `Start-NotchDrag` e `Reset-NotchPlace` não fazem nada no dock; `Send-Placement` com `layout` no lugar de `bar` e `moved` só no notch; `Use-NotchSettings` chama `Sync-DockReserve` logo depois de `Sync-TaskbarHidden` (o `Set-NotchZoom` já reposiciona); `Invoke-UiMessage` perde `barPlace` (e o comentário da linha ~2131).
3. `notch2/host/taskbar.ps1`: saem `$BAR_PLACE`, `Test-NotchBarPlace` e `Set-NotchBarPlace`.
4. `notch2/host/dock.ps1`: em `Get-DockReservePx`, a condição passa a ser `variante.dock -eq 'completo'` + `esconderBarra` + `dock.reservar`; atualizar o comentário do cabeçalho.
5. Sem mudança, mas conferir: `monitors.ps1` (no dock, `posicao` nunca é gravada), `maintenance.ps1`, `scripts/vigia.ps1`, `winkey.ps1`.

**Host (Onda 2A)**
6. Novo `notch2/host/region.cs` (namespace `Notch2.Region`, C# 5): `CreateRectRgn` + `CombineRgn(RGN_OR = 2)` + `DeleteObject` dos pedaços; `IntPtr Union(int[] ltrb)`.
7. `notch2.ps1`: `Set-HitRegion($x,$y,$w,$h,$rects)` guarda `hitCss` com os retângulos (o `DpiChanged` refaz); `$pointerTimer` confere o cursor em cada retângulo; `'bounds'` repassa `$msg.rects`; carregar `region.cs` com `Add-Type` em try/catch (se não compilar, usa o retângulo único).

## 8. Plano em ondas

| Onda | Fase | Arquivos (exclusivos) | Depende de |
| :--- | :--- | :--- | :--- |
| 1 | **Contrato + host + migração** | Host 1–5 da 7.2; `lib/settings.ts`, `lib/bridge.ts`, `hooks/use-notch-settings.ts`; o mínimo em `notch.tsx` (`docked` por `placement.layout`, `idleMode` por `nekoRest`, menu "Virar dock/notch"), `quick-menu.tsx` (`onBar` vira `onLayout`), `settings-bar.tsx` e `settings-general.tsx` (só para compilar: os botões salvam `layout`, a Exibição grava a variante do modo atual, sai o "Onde") | — |
| 2A | **Superfície** (camadas do dock e região) | `notch.tsx`, novo `lib/surface.ts`, novo `lib/bounds.ts`, novo `components/dock-stack.tsx`, `dock-bar.tsx`, `dock-notice.tsx`, `mascot.tsx`, `lib/dock.ts`, `index.css`/`styles/dock.css`, host 6–7 | 1 |
| 2B | **Ajustes** | `settings-view.tsx`, `lib/settings-pages.ts`, `lib/settings-index.ts`, `settings-general.tsx`, novo `settings-mode.tsx` (apaga `settings-bar.tsx`), `settings-closed.tsx`, `settings-keys.tsx` | 1 (roda junto com a 2A) |
| 3 | **Mapa de botões** | `lib/shell.ts` (`PanelTarget`), `notch.tsx` (`openPart` com os destinos novos), `closed-pill.tsx` (chips com `onOpen`), `dock-bar.tsx` (hora vira botão), `note-tab.tsx` (pedido de tela inicial com chave), `tray-menu.tsx`, `apps-tab.tsx`, `tray-grid.tsx` (renomear Bandeja), `settings-index.ts` (palavras) | 2A e 2B |

**Onda 1: contrato e host.** Passos: (1) `settings-extra.ps1` com funções puras e migração; (2) host (`Get/Send/Save-NotchSettings`, posição, arrasto, `placement`); (3) `taskbar.ps1`/`dock.ps1`; (4) tipos da UI; (5) mínimo nas telas para compilar e manter o comportamento de hoje.
Aceite: a config atual do Gustavo abre exatamente como hoje (Dock · Completo se estiver com a barra); `config.json` ganha `modo`/`variante` na primeira gravação e perde `exibicao`/`dock.apps`/`dock.onde`; "Virar dock/notch" troca o lugar na hora; a reserva só existe no Dock · Completo.

**Onda 2A: superfície.**
1. `lib/surface.ts`, função pura: `resolveSurface(input): { rest: 'neko' | 'strip' | 'dock'; card: CardKind | null; dockNotice: DockNoticeKind | null; dockVisible: boolean }`. `CardKind` = `permission | question | done | meeting | sent | focus | battery | usage | summary | menu | appMenu | trayMenu | panel`; prioridade igual ao `const mode` de hoje (copiar a ordem); `dockVisible = variant.dock === 'full' || card !== null || dockNotice !== null || busyDock || dockPeek`.
2. `lib/bounds.ts`: `notchCenter` e `reportBounds` saem do `notch.tsx`; entram `islandBounds(...)` (igual a hoje) e `dockBounds(base, card, ...)` com `rects`.
3. `components/dock-stack.tsx`: desenha a base (Neko sentado ou `DockBar`) e o cartão em cima (`AnimatePresence`, 3.2); o conteúdo do cartão vem do `notch.tsx` por `renderCard(kind)` (peeks, menus e painel ficam onde estão, sem duplicar código).
4. `notch.tsx`: no Notch continua a caixa única (`card ?? rest`); no Dock usa `DockStack`; `Mode` vira `Surface` (`hidden` vira `neko`; manter `data-hidden` no CSS ou renomear junto em `index.css`); pergunta com teto de 320 no dock.
5. Host: `region.cs` + `Set-HitRegion` com retângulos.
Aceite: no dock, painel, menus e avisos aparecem em cima do dock e o dock continua usável (clicar num app com o painel aberto funciona); ao lado de um menu estreito o clique atravessa para a janela de baixo; nada clicável acima do dock em repouso; Dock · Neko faz Neko → dock → painel e volta ao Neko 1,5 s depois de sair; Notch sem mudança visível.

**Onda 2B: Ajustes.** Páginas, textos e índice da 6.4. Aceite: os 4 quadros salvam e mostram o selecionado; as opções da direita mudam com o modo; "Reservar espaço" aparece desativado com motivo; a busca por "barra", "dock", "dinamico" e "faixa" leva para Modo/Faixa; nada passa do fundo nas 9 páginas.

**Onda 3: mapa de botões.** Tabela da seção 5: `PanelTarget = ShellPart | 'now' | 'queue' | 'agents' | 'calendar' | 'background' | { settings: SettingsPage }`; `NoteTab` recebe `request?: { view: 'background'; key: number }`. Aceite: cada chip, a hora e o `^` abrem o destino da tabela e a tecla Win continua igual.

### Testes que o executor roda sozinho (no worktree)
- `cd notch2/ui && npm ci && npm run build && npm run lint`.
- Sintaxe de todo `.ps1` mexido com `[System.Management.Automation.Language.Parser]::ParseFile`, 0 erros; `.ps1` com acento em **UTF-8 com BOM**; fim de linha igual ao que o arquivo já tem (repo em LF, Avell em CRLF; troca de texto por script pode falhar calada; usar o Edit).
- Onda 1: script num `powershell.exe` 5.1 carregando só `settings-extra.ps1`: tabela de migração (config antiga com posição barra + `dock.apps`; barra sem `dock.apps`; `onde: "sempre"`; dinâmico; config vazia; lixo nos valores); ida e volta pt ↔ UI; `Get-DockReservePx` por dot-source de `dock.ps1` com stubs (`$DATA` temporário, `function Write-NotchLog {}`, `function Send-ToUi {}`).
- Onda 2A: `region.cs` compilado num `powershell.exe` separado **depois** dos tipos do host (`apps.cs`, `taskbar.cs`, `dock.cs`, `monitors.cs`…); conferir a união com `GetRgnBox`.
- **Preview headless (Edge + CDP com host simulado):** copiar uma base de preview para o scratchpad (nunca editar o original), perfil do Edge próprio, rodar com `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=<23..26> node preview-<onda>.mjs <saida> <cenas>`; `window.__sent` guarda o que a UI manda; recriar se a pasta temporária sumiu (servidor HTTP do `dist`, `msedge --headless=new --remote-debugging-port`, `window.chrome.webview` falso injetado com `Page.addScriptToEvaluateOnNewDocument`, mensagens do host por `window.__host(msg)`, viewport de 1000×440 com escala 1,5). A pergunta 12 decide levar o `preview.mjs` para o repositório.
- Cenas mínimas — Onda 1: `notch-faixa`, `notch-neko`, `dock-completo`, `dock-neko`, `menu-virar` (conferir a `notchConfigSave`); Onda 2A: as 4 variantes × (repouso, painel, aviso de permissão, pergunta longa, menu de app, menu do `^`, trecho de aviso, Modo Jogo), conferindo as `bounds.rects`; Onda 2B: `ajustes-modo-<4 modos>`, `ajustes-faixa`, `busca-barra`, `busca-dinamico`; Onda 3: clicar em cada chip, na hora e no `^`; `shellOpen` simulado com as 4 partes.

### Roteiro no notch real (orquestrador)
1. Avisar o Gustavo antes (a tela vai mudar; a barra do Windows some e volta).
2. Copiar `%LOCALAPPDATA%\gustavo-notch\config.json` para `config.json.bak`.
3. `npm run build` em `notch2/ui`.
4. Reabrir com `Invoke-CimMethod Win32_Process Create` e `conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch2\host\notch2.ps1 -Reabrir` (processo aberto direto pelo terminal do Claude morre junto com ele).
5. Onda 1: abre como antes; `config.json` migrado; menu › Virar notch devolve a barra e leva o notch ao topo; Virar dock esconde a barra e leva o dock à base com a reserva; fechar o notch devolve barra e espaço.
6. Onda 2A: painel, menu de app e permissão em cima do dock; clicar num app com o painel aberto; clique atravessa ao lado do menu; janela maximizada sem área morta acima do dock; vídeo em tela cheia; Modo Jogo (criar só `modo-jogo.ativo`); "Outra tela" com o monitor externo; CPU parado < 0,1% de um núcleo depois de 30 s; print em bitmap de **24 bits** para conferir cortes do brilho.
7. Ondas 2B e 3: só a interface (Recarregar), clicando em cada destino.
8. Se der errado: restaurar o `.bak` e reabrir.

## 9. Riscos e lições que se aplicam
- **`SetWindowRgn` recorta o desenho:** brilho e cartão têm que caber nos retângulos; encolher a região no fim da animação (como hoje), nunca antes.
- **NOACTIVATE:** o cartão em cima do dock não pode pegar foco; teclado só pelo caminho existente (`keyboard` + `FocusWindow`), que desliga se o foco não voltar em ~200 ms.
- **240 Hz:** nada em loop com o painel fechado; só opacidade e transform; nada de `filter: blur` animado.
- **Janela de 420 DIPs:** cartão alto em cima do dock tem teto de 320 na pergunta; não aumentar a janela sem medir o custo de desenho.
- **Monitor externo:** trocar de tela reinicia o host; a reserva é por monitor (`Sync-DockReserve` compara a assinatura); testar "Outra tela" nos dois modos.
- **Reserva + própria área útil:** `Get-NotchMonitors` já desconta a reserva do próprio dock; não mexer nessa conta.
- **Barra do Windows:** `esconderBarra` continua booleano por causa do vigia; se o host cair, o vigia reabre e o próximo início devolve a barra (`barra.json`).
- **SAC:** `region.cs` compila em memória (`Add-Type`), como os outros; nada de DLL nova.
- **PowerShell 5.1:** C# 5 (sem `?.`, `$""`, `out var`); variáveis não diferenciam maiúsculas (constantes globais em MAIÚSCULAS, locais com outro nome); `[math]::Max(0, 0.2)` devolve 0 (usar `0.0`); `.ps1` com BOM.
- **Fim de linha:** repo em LF, working tree do Avell em CRLF; troca por script pode falhar calada.
- **Migração:** errar a detecção da posição barra joga o Gustavo no topo sem dock; o teste da tabela de migração é obrigatório antes do real.
- **Tecla Win:** o contrato `shellOpen` não muda; não mexer no `winkey.ps1`.
- **Anti-cheat/tela cheia:** nada novo por cima do jogo; a janela continua sumindo inteira em tela cheia.
- **Paralelo 2A × 2B:** os arquivos não se cruzam (`notch.tsx` só da 2A; `settings-*` só da 2B).

## 10. Decisões em aberto e fora de escopo
Perguntas para o Gustavo (recomendação entre parênteses):
**Respondidas em 07/12:** 1 = em cima do dock; 2 = mostrar o dock; 3 = mostrar a faixa; 4 = **cada modo lembra a sua escolha** de esconder a barra (contra a recomendação: entra no escopo mudar `vigia.ps1`, `maintenance.ps1` e o formato de `esconderBarra`). 5 a 11 = como recomendado (sem arrasto no Dock; sai o dock no topo; chips numa página "Faixa"; "Bandeja" e "Segundo plano" só na Note; nomes Notch · Neko/Faixa e Dock · Neko/Completo; destinos novos da seção 5; ilha mostra a faixa); 12 = sim, reaproveitando o `notch2/ui/tools/preview.mjs` que a AI-1 traz (Modos só acrescenta cenas).
**Efeito da 4 na Onda 1:** `esconderBarra` passa a ser por modo (ex.: `notch.esconderBarra` e `dock.esconderBarra`, migrando o booleano atual para o modo em uso); `Sync-TaskbarHidden`, `scripts/vigia.ps1` e `maintenance.ps1` leem a escolha do modo atual; trocar de modo aplica a escolha do modo novo. O executor detalha o formato no plano da onda antes de codar.
**Formato escolhido na Onda 1 (07/12):** `notch.esconderBarra` (raiz da seção, continua booleano) vale no Modo Notch, padrão `false`; `notch.dock.esconderBarra` vale no Modo Dock, padrão `true`. Migração: o booleano antigo vai para o modo em uso e o outro fica no padrão (config do Gustavo: Dock escondida, Notch visível). Na interface, `hideTaskbar: { notch, dock }`. Uma regra só, `Test-HideTaskbarFor` (`settings-extra.ps1`, pura): `Sync-TaskbarHidden`, `Sync-Watchdog`/Sobre e o `vigia.ps1` (que carrega o `settings-extra.ps1`) leem a escolha do modo atual; sem `modo` (config antiga), vale o booleano antigo. O vigia e a manutenção só leem; quem esconde é o host, e o fechamento e o `barra.json` devolvem. Trocar de modo (`notchConfigSave` com `layout`) aplica a escolha do modo novo e a reserva. Isso substitui o "esconderBarra continua booleano" da 6.1 e o `hideTaskbar: true/false` da 6.3. Detalhes em `notch2/CONTRATOS.md` 5.1 e 5.2.
1. No modo Dock, o painel e os avisos abrem **em cima do dock, com o dock inteiro embaixo**, ou o dock **vira** o painel como hoje? (Em cima: é o jeito de barra de tarefas e os apps continuam à mão. O jeito de hoje dá menos trabalho; nesse caso a Onda 2A encolhe para só `surface.ts` + `bounds.ts`.)
2. Dock · Neko: parar o mouse no Neko **mostra o dock** e o Neko do dock abre o painel, ou abre direto o painel? (Mostrar o dock.)
3. Notch · Neko: Claude trabalhando mostra a faixa, como o Dinâmico de hoje, ou fica só o Neko pendurado com a cor do humor? (Mostrar a faixa.)
4. Trocar de modo liga/desliga "Esconder a barra do Windows" sozinho (Dock liga, Notch desliga), ou cada modo lembra a sua escolha? (Sozinho; cada modo lembrar exige mudar `vigia.ps1` e `maintenance.ps1`.)
5. No modo Dock, arrastar fica desligado (mudar de tela pelo "Outra tela")? (Sim.)
6. O dock no topo ("Onde: Sempre") pode sair? (Sim; quem tinha isso migra para Dock.)
7. Chips: a mesma lista para a faixa e para o dock? (Sim, uma página só, "Faixa".)
8. Os ícones da bandeja passam a se chamar "Bandeja" e "Segundo plano" fica só na aba Note? (Sim.)
9. Nomes: Notch · Neko, Notch · Faixa, Dock · Neko, Dock · Completo? (Sim; alternativa para o último: "Dock · Barra".)
10. Destinos novos da seção 5: Hora → Agenda; CPU/RAM → Note › Segundo plano; agentes → Agentes; fila → Fila; limite e música → Agora? (Sim.)
11. Na ilha flutuante, Notch · Neko continua mostrando a faixa, como hoje? (Sim.)
12. Trazer o `preview.mjs` para o repositório (`notch2/ui/tools/`) junto com a Onda 1, para outra conta/máquina conseguir testar? (Sim. Hoje ele só existe numa pasta temporária.)

Fora de escopo: notch vertical nas laterais; Neko novo (formatos, poses, editor); sino ou não lidos na Faixa; modo diferente por monitor; preparo para o Linux (AI); dividir o `notch2.ps1` (AJ); release `v0.5.0`; mudar o que a tecla Win abre.
