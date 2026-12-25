# Plano: barra de tarefas completa no notch e barra no topo

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

Escrito pelo planejador em 11/12/2026 (só leitura, nada implementado). Pedido do Gustavo: o dock do notch cobrir tudo que a barra de tarefas do Windows faz e, no Modo Notch, poder usar o notch lá em cima como barra, sem a do Windows.

## Atualização do orquestrador (11/12/2026, depois do plano)
- O Gustavo quer **100% no notch, nada do Windows**. A **T3** abaixo (contador que abre a Central do Windows) **fica no lugar da "Central de notificações do notch"**: lista das notificações dentro do notch, com a Central do Windows fora do caminho. Isso exige ler o **título e o texto** das notificações no `wpndatabase.db`, o que hoje a regra de privacidade proíbe (só contagem). **Depende de o Gustavo liberar essa regra** (só para mostrar na tela do notch, sem log nem arquivo). Até lá, nada de T3.
- O selo do dock que abria a Central do Windows foi **desfeito** (era a escolha errada). O clique no selo volta a abrir o app.
- Correção minha ao Gustavo: eu tinha dito que no Modo Notch a barra do Windows só some com o notch aberto. **Está errado** (ver §0, item 1): ela já some com o notch fechado.
- **Respostas da §6 (11/12/2026):** o Gustavo mandou tocar a fila ("pode dale"), então valem todas as recomendações da §6.
- **Fila e estado (11/12/2026):** T1a ✅ (#31) · selo ✅ (#32) · T1b ✅ (#33) · T2 ✅ (#34) · T4 ✅ (#35) · T6 ✅ (#36) · **T7 em andamento (#37)** · depois S0 (teste de viabilidade da jump list) e, se passar, T5. **T3 fica fora** até o Gustavo liberar ler título e texto das notificações. Cada fase concluída está no `LOG.md` e no `NOTCH2.md`; todas esperam o teste dele no notch real (roteiros nas seções de cada fase) e o F0 (§3.0) ainda não foi feito.

## Resumo
- **Já existe e funciona:** o Dock (Modo Dock) cobre a maior parte do dia a dia da barra do Windows. Tem apps fixados e abertos agrupados, clique que abre, foca, minimiza e alterna, botão do meio, menu do app, prévia com miniaturas, piscar e selos, bandeja como lista, rede/som/bateria, hora e data, área de trabalho, reserva de espaço e Win → Apps.
- **Correção importante ao pedido:** "Esconder a barra" **já vale com o notch fechado** (a pílula). O "notch fechado" do log `Barra: devolvida (notch fechado)` é o **processo** fechando (`notch2.ps1:323`, no `Add_Closed`), não o painel. Em qualquer modo, com o ajuste do modo ligado, a barra do Windows fica escondida o tempo todo enquanto o notch roda. O que falta para a parte (B) é só **o conteúdo de barra no topo**.
- **Falta para viver sem a barra do Windows:**
  - botões de Visão de tarefas e do menu Win+X (energia, Gerenciador de Dispositivos);
  - contagem da Central de Notificações do Windows no notch;
  - indicador de teclado no dock, roda do mouse no volume, Shift+clique (nova instância), arrastar arquivo sobre o ícone;
  - reordenar fixados arrastando;
  - Win+1…9;
  - lista de atalhos (jump list);
  - ícones da bandeja à vista;
  - atalhos rápidos que só o Windows tem (projetar, transmitir, modo avião, luz noturna).
- **Sem API pública (fica fora):** progresso e selo de sobreposição no ícone, botões da miniatura, menu de cada ícone da bandeja, Aero Peek.
- **Recomendação para a barra no topo:** o Dock ganha **"Posição: Embaixo | No topo"**. No topo ele fica colado na borda com as curvas do notch, reserva o espaço com AppBar `ABE_TOP` e os cartões (painel, prévia, menus, avisos) abrem **abaixo** da barra, que nunca some. Reaproveita todo o código do Dock. Uma variante nova do Modo Notch (a caixa que vira painel) faria a barra sumir a cada prévia ou menu e mexeria no Modo Notch, que hoje funciona.
- **Fases:** 1 teste rápido no notch real (F0), 8 sessões executoras e 1 teste de viabilidade.
  - Barra no topo: T1a (só interface, pode rodar já) e T1b (host + Ajustes).
  - Barra completa: T2 (botões e atalhos), T3 (Central de Notificações), T4 (reordenar), T6 (Win+1…9), T7 (bandeja à vista).
  - Jump list: S0 (teste de viabilidade) e depois T5.
  - Multi-monitor com dock em todas as telas fica fora por enquanto.

---

## 0. Correções ao pedido (conferido no código)
1. **Barra do Windows "só com o notch aberto":** errado.
   - `Sync-TaskbarHidden` (`host/taskbar.ps1:107-110`) roda em `Use-NotchSettings` (`host/settings.ps1:115`) e só olha `Test-HideTaskbarFor` (modo atual). Não depende de painel aberto.
   - `Restore-Taskbar 'notch fechado'` só roda no `$win.Add_Closed` (`notch2.ps1:323`), ou seja, ao sair do notch.
   - Quem induz ao erro:
     - o texto de Ajustes › Modo, `settings-mode.tsx:57-61` ("Com o notch aberto a barra some… ao fechar o notch, ela volta");
     - o comentário de `lib/settings.ts:145`.
   - Corrigir o texto entra na T1b.
2. **"No Modo Dock o dock é sempre visível e reserva 50 px":**
   - É assim só no **Dock · Completo**. O Dock · Neko mostra só o Neko sentado (`surface.ts:93`).
   - A reserva é por variante (`dock.reservar` / `dock.reservarNeko`, `dock.ps1:193-198`).
   - Os 50 são px de CSS: (40 + 6 + 4) × zoom. O log mostra pixels físicos: 75 a 150%.
3. **Atalhos usados na interface:** além do `desktop` e do menu Windows:
   - `start` é usado pelo ⊞ com o módulo Apps desligado (`dock-bar.tsx:149`);
   - `tray`, pelo "Bandeja do Windows" do menu do ^ (`use-tray.ts:39`, `tray-menu.tsx:37`);
   - `search` e `taskview` existem só no host (`taskbar.cs:122-123`), sem botão.
4. **Reserva em tela cheia:** a §2.5 do `barra-sobreposta.md` diz que "a reserva fica", mas o código **devolve** o espaço em tela cheia (`dock.ps1:562-563`). Vale o código; a barra no topo segue igual.
5. **Plano antigo:** o `docs/planos/barra-sobreposta.md` §2.3 tinha deixado "reservar o topo" de fora, pelos motivos abaixo. Com a barra no topo como **Dock** (sem arrasto), três deles caem. O quarto (polybar) se resolve deixando o topo fora no Linux:
   - largura: a barra tem até 880 px e reserva a tela inteira, como a própria barra do Windows;
   - arrasto: o Dock não arrasta;
   - `ABE_BOTTOM` fixo: vira parâmetro no C#;
   - polybar do Linux: o Linux fica de fora.

---

## 1. Inventário: barra de tarefas do Windows 11 × notch
Legenda: **C** coberto, **P** parcial, **F** falta, **N** não faz sentido ou não dá. Esforço P/M/G. Prioridade 1 (alta) a 3 (baixa). Caminhos relativos a `notch2/`.

| Item | O que a barra do Windows faz | Notch hoje | Evidência | Esforço | Prio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Iniciar (clique) | Abre o Iniciar | C (⊞ e Win → aba Apps com busca; sem o módulo Apps, o Iniciar do Windows; "Iniciar do Windows" no menu Windows) | `ui/src/components/dock-bar.tsx:149-151`, `host/winkey.ps1:18`, `ui/src/components/windows-menu.tsx:8` | — | — |
| Botão direito no Iniciar (Win+X) | Menu de energia, Dispositivos, Terminal, Desligar/Reiniciar | F | nenhum `onContextMenu` no ⊞; `taskbar.cs:115-126` sem X | P | 1 (T2) |
| Desligar/Reiniciar/Suspender | Pelo Iniciar | F (só Bloquear) | `device-panel.tsx:307` | P (via Win+X) | 1 (T2) |
| Pesquisa | Botão ou caixa, Win+S (apps, arquivos, web) | P (busca de apps; Win+S → Apps; `search` sem botão) | `apps-tab.tsx:41-43`, `taskbar.cs:122` | P | 2 (T2, pergunta 4) |
| Visão de tarefas | Botão e Win+Tab | F (só a tecla do Windows) | `taskbar.cs:123`, sem botão no dock | P | 1 (T2) |
| Áreas de trabalho virtuais | Barra mostra só as janelas da área atual; trocar | C na lista (janela "cloaked" sai); trocar só pelo teclado do Windows | `host/apps.cs:56` | conferir no F0 | 2 |
| Widgets / Copilot | Botão e Win+W / Win+C | N (não vale: só abriria o painel do Windows) | — | P (só a tecla) | 3 |
| Fixados e abertos | Ícones | C | `host/dock.ps1:131-176`, `dock-bar.tsx:79-82` | — | — |
| Agrupar janelas do app | Um ícone por app | C (inclusive processo auxiliar e app da Store) | `dock.ps1:85-95`, `131-176` | — | — |
| Reordenar arrastando | Arrastar ícones | F (ordem = `apps.json`; abertos primeiro) | `dock-bar.tsx:79-82`, `apps.ps1:146` | M | 1 (T4) |
| Ícone grande/pequeno | "Botões menores" | C (Tamanho P/M/G do notch inteiro) | `lib/settings.ts:7`, `host/settings.ps1:100-108` | — | — |
| Nunca combinar / rótulos | Mostra o título ao lado | N (o dock tem prévia) | — | — | 3 |
| Clique | Abre, foca ou minimiza | C | `dock.ps1:181-189`, `dock-bar.tsx:262` | — | — |
| Shift+clique | Nova instância | F (o clique ignora os modificadores) | `dock-bar.tsx:262` | P | 2 (T2) |
| Ctrl+clique | Alterna entre as janelas do grupo | C, equivalente (o clique com o app na frente passa para a próxima) | `dock.ps1:184-188` | — | — |
| Ctrl+Shift+clique | Abre como administrador | N (UAC; fora por segurança) | — | — | — |
| Botão do meio | Nova instância | C (fechar pela prévia vem na #30) | `dock-bar.tsx:268-273` | — | — |
| Botão direito no app | Jump list + fixar + fechar | P (janelas, Nova janela, Fixar, Fechar, sem jump list) | `dock-app-menu.tsx:41-108` | — | — |
| Jump list (recentes e frequentes) | Arquivos recentes do app | F | — | S0 P + G | 2 (S0 → T5) |
| Jump list (tarefas do app) | "Nova janela anônima" etc. | N (sem API; arquivo binário do app) | — | — | — |
| Fechar janela e fechar todas | Pelo menu, pela prévia | C | `dock-app-menu.tsx:55-107`, `dock.ps1:499-508` | — | — |
| Prévia ao passar o mouse | Miniaturas | C (lista e miniaturas DWM) | `dock-peek.tsx`, `dock-thumbs.cs` | — | — |
| Aero Peek ao passar na miniatura | Mostra a janela transparente | N (API interna do DWM) | — | — | — |
| Botões da miniatura | Play/pausa etc. | N (sem API; a mídia já está no notch) | — | — | — |
| Progresso no ícone | `ITaskbarList3::SetProgressValue` | N (fica no processo do Explorer; ler exigiria injetar nele) | — | — | — |
| Selo de sobreposição | `SetOverlayIcon` | P (número do título e dos toasts no lugar) | `lib/dock-badge.ts`, `dock-bar.tsx:296-314` | — | — |
| Piscar (atenção) | Botão laranja | C (ponto âmbar, `dockAttention`) | `dock.ps1:353-387`, `dock-bar.tsx:316` | — | — |
| Barra do Windows sobe quando um app pisca | — | P (limite conhecido; o dock mostra o app) | `dock.ps1:11-13` | — | 3 |
| Bandeja: lista de ícones | ^ e ícones à vista | C como lista (^ e Apps › Bandeja) | `host/tray.ps1:68-95`, `dock-bar.tsx:177-189` | — | — |
| Bandeja: ícones à vista na barra | Ícones "promovidos" | F (o `Promoted` é lido mas não é usado) | `host/tray.cs:16` | M | 2 (T7) |
| Bandeja: clique esquerdo | Abre o app | P (janela, Store, relança alguns, URL) | `tray.ps1:99-114` | — | — |
| Bandeja: menu de cada ícone | Menu do app (Sair etc.) | N (UIA testada na fase J não abre o menu; atalho "Bandeja do Windows" = Win+B e Enter) | `NOTCH2.md:212`, `taskbar.cs:120`, `tray-menu.tsx:37` | — | — |
| Mostrar/ocultar ícones da bandeja | Configurações | N (o notch mostra todos) | — | — | — |
| Ícones de privacidade (mic/câmera em uso) | Na bandeja | F | — | M | 3 |
| Ejetar USB | Na bandeja | P (pela "Bandeja do Windows") | — | — | 3 |
| Relógio e data | Hora, data e segundos | C | `dock-bar.tsx:350-366` | — | — |
| Flyout do calendário | Calendário | C (Agenda do notch) | `dock-bar.tsx:192` → `calendar` | — | — |
| Rede, som e bateria | Ícones | C (abrem a aba Note) | `dock-bar.tsx:323-347`, `dock.ps1:438-455` | — | — |
| Roda do mouse no ícone de som | Muda o volume | F | `dock-bar.tsx:329-336` | P | 2 (T2) |
| Configurações rápidas | Wi-Fi, BT, som, brilho, energia | C (aba Note: F1, F2, rádios, brilho, energia) | `device-panel.tsx:101,180` | — | — |
| Configurações rápidas: o resto | Avião, luz noturna, projetar, transmitir, hotspot, acessibilidade | F (só pelo "Configurações rápidas do Windows") | `windows-menu.tsx:10` | P | 2 (T2) |
| Central de Notificações | Sino com número, Win+N | P (o sino é o dos Avisos do notch; "Notificações do Windows" no menu Windows; o selo por app mostra a contagem) | `dock-bar.tsx:194-199`, `windows-menu.tsx:9` | P | 1 (T3, ver atualização do orquestrador) |
| Não perturbe | Dentro da Central | N (sem API pública; fica na Central do Windows) | — | — | — |
| Idioma/teclado | Indicador e Win+Espaço | P (botão na aba Note; nada no dock) | `device.ps1:125-136`, `notch.tsx:892` | P | 2 (T2) |
| Mostrar a área de trabalho | Canto direito | C | `dock-bar.tsx:200-212`, `taskbar.ps1:125-142` | — | — |
| Botão direito na barra | Gerenciador de Tarefas, config. da barra | P (menu rápido do notch; o Gerenciador fica na aba Note) | `notch.tsx:1168-1179`, `device-panel.tsx:305` | P | 2 (T2) |
| Win+1…9 | Abre o app N da barra | F (a tecla vai para a barra escondida do Windows, com outra ordem) | `host/winkey.cs:53-56` | M | 2 (T6) |
| Win+T / teclado na barra | Foco na barra | F | — | M | 3 |
| Arrastar arquivo sobre o ícone | Traz a janela | F (nada trata drop; risco de o WebView2 navegar para o arquivo) | nenhum `onDrop`/`dragover` em `notch2/ui` | P | 1 (T2, conferir no F0) |
| Barra em todas as telas | Uma barra por monitor | F (um dock só; as faixas de proteção valem em cada barra) | `monitors.ps1:134-153`, `taskbar.cs:240-259` | G | 3 (fora) |
| Janela de outra tela | Aparece na barra | C (a lista não filtra tela) | `apps.cs:46-72` | — | — |
| "Só apps da tela da barra" | Opção | F | — | P/M | 3 |
| Posição da barra | Embaixo (no 11, só embaixo) | P (só embaixo) | `placement.ps1:80` | G | 1 (T1a/T1b) |
| Ocultar automaticamente | Auto-ocultar | C (Dock · Neko) | `surface.ts:93` | — | — |
| Reservar espaço | Janelas maximizadas acima | C (base) | `dock.ps1:558-586` | — | — |
| Tela cheia | Barra some | C (a janela some e a reserva é devolvida) | `monitors.ps1:179-191`, `dock.ps1:562-563` | — | — |

---

## 2. Barra no topo no Modo Notch: decisão de design

### 2.1 Opções
| Opção | Como funciona | Prós | Contras |
| :--- | :--- | :--- | :--- |
| **(a) Dock com "Posição: No topo"** (recomendada) | Modo Dock com `dock.borda = topo`. A base (dock ou Neko pendurado) fica colada no topo. Cartões (painel, prévia, menus, permissão, pergunta) abrem **abaixo** dela. AppBar `ABE_TOP` | Reaproveita tudo do Dock: `DockStack`, prévia, miniaturas, selos, atenção, bandeja, status, reserva e barra do Windows por modo. A barra nunca some quando um menu abre. O mouse jogado no topo acerta os ícones (lei de Fitts) | Não arrasta nem vira ilha (igual ao Dock). Na tela aparece como "Dock" |
| (b) Variante nova "Notch · Barra" (a caixa vira a barra e o painel) | Modo Notch de hoje, com o repouso mais largo | Nome "Notch" | No Modo Notch o cartão **é a própria caixa** (`notch.tsx:398`, `1245-1263`): prévia, menu de app e menu do ^ fariam a barra sumir debaixo do mouse. A área clicável do Modo Notch é um retângulo só (`bounds.ts:29`). Fazer direito = reescrever o Modo Notch em duas camadas, ou seja, refazer a (a) dentro dele. Também briga com arrasto e ilha (a reserva teria que ligar e desligar) |
| (c) Mini-dock na faixa | Alguns ícones na faixa do topo | Pequeno | Não é "barra completa" (sem bandeja, status, menus). Mesma limitação de região e cartão da (b) |
| (d) Duas janelas (ilha + barra) | Notch e barra separados | Mantém a ilha | Dois WebView2 (+~170 MB), dois hosts de mensagem. Não |

**Recomendação:** (a). Na tela:
- Ajustes › Modo ganha, embaixo dos 4 quadros, a linha **"Dock: Embaixo · No topo"**, e os desenhos dos quadros Dock passam a mostrar a barra no topo.
- Na coluna do Modo Notch entra a dica "Quer apps, bandeja e hora sempre no topo? Escolha um Dock e a posição No topo."
- O "Virar dock" do menu rápido respeita a posição escolhida.

### 2.2 Como fica cada ponto
- **Visual:**
  - Dock · Completo no topo = barra colada na borda (`y = 0`), cantos de cima retos, cantos de baixo r 18 e as curvas "ombro" do notch (`SurfaceLayers` com ombro, `data-floating="false"`).
  - Dock · Neko no topo = Neko pendurado (`HangingMascot`, 30×22). Parar o mouse mostra a barra, como o Dock · Neko na base.
- **Reserva da área de trabalho:**
  - Hoje `Notch2.Dock.AppBar` (`dock.cs:247-357`) só sabe `ABE_BOTTOM` (`:257`, `:331`, `:334`). Passa a receber a borda.
  - Topo: `uEdge = ABE_TOP (1)`. Depois do `ABM_QUERYPOS`, mantém `Bottom = Top + h`.
  - Altura no topo = (40 + 0 + 4) × zoom × escala = **66 px** a 150%, contra 75 na base.
  - Tela cheia devolve o espaço, como hoje.
  - `monitors.ps1:40` só desconta a reserva na base. Com reserva no topo não desconta nada: o `top` do monitor já é o topo físico (`monitors.ps1:44`), e o notch fica na faixa reservada.
- **Painel:** desce como cartão 8 px abaixo da barra (360 de altura cabem nos 420 da janela: 40 + 8 + 310 ≤ 420; pergunta de até 320: 40 + 8 + 320 + 30 = 398). Abrir por passar ou por clicar e Esc: como no Dock.
- **Seletor de janelas do Insider (mouse no topo central):** é exatamente onde a barra fica. Conferir no F0, antes de tudo (seção 3.0). Se ele abrir com o mouse em cima de uma janela topmost, a barra no topo fica chata de usar.
- **Faixa de proteção (`taskbar.ps1`):** não muda. Ela fica na borda da barra do Windows (embaixo no Avell e no ThinkPad). Risco só se alguém puser a barra do Windows no topo: as faixas de 4 px ficariam por cima do topo da barra. Fica anotado, não está nas máquinas do Gustavo.
- **"Esconder a barra" com o notch fechado:** já vale (correção 1). A barra no topo usa a escolha do Dock (`dock.esconderBarra`, padrão ligado): "sem a do Windows" sai de graça.
- **Tela cheia e Modo Jogo:**
  - Tela cheia na tela do notch: a janela some (`monitors.ps1:179-191`) e a reserva é devolvida (`dock.ps1:563`). Nada muda.
  - Modo Jogo: como o Dock na base (barra à mostra, controle no lugar do Neko). Com reserva, o jogo em janela maximizada fica abaixo da barra.
  - Nenhuma mudança no FPS, no anti-cheat nem na tecla Win.
- **Multi-monitor:** a barra fica na tela escolhida e a reserva é por monitor. "Outra tela" leva a barra e a reserva junto (`Sync-DockReserve` já troca de tela). As outras telas ficam sem barra (como hoje no Dock).
- **Troca de telas:** o host reinicia (`notch2.ps1:122-139`), devolve a reserva ao fechar (`Stop-DockWatch`) e reaplica no topo ao abrir. As janelas pulam duas vezes, como hoje na base.
- **Configuração:**
  - `dock.borda`: `base` | `topo` (pt), padrão `base` ↔ `dock.edge`: `bottom` | `top` (en).
  - Capacidade nova `dockTop`.
  - Mensagem `placement` com `edge` (ausente = `bottom`).
- **Linux (`notch2/linux`):** fica fora na 1ª leva. `capabilities.js` manda `dockTop: false` e a interface esconde "No topo". O `placement` sem `edge` continua na base. No i3 do amigo a polybar fica no topo (`gaps top` ou strut no topo brigariam com ela).

---

## 3. Fases

Regras de todas as fases:
- Caminhos relativos a `notch2/`.
- Use o Edit tool. Siga o fim de linha de cada arquivo (CRLF no working tree do Avell) e confira com `git ls-files --eol`.
- `.ps1` com BOM. C# 5 (`Add-Type` do PowerShell 5.1). Locais do PowerShell com nome diferente das constantes.
- Executor não edita `LOG.md`, `NOTCH2.md`, `CLAUDE.md` nem `docs/**`.
- Testes de interface: `cd notch2/ui && npm ci && npm run build && npm run lint && node --test tools/testes/*.test.mjs`.
- Testes do host: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\host-lint.ps1` (sem `-Base` quando um `.cs` muda de propósito), `host-snapshot.ps1` e os `*.test.ps1` citados.
- Preview: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=<n> node tools/preview.mjs <scratchpad>/<pasta> <cenas>`.
- Nada que mexa na tela ou no sistema de verdade.

### 3.0 F0: testes rápidos no notch real (orquestrador, ~10 min, sem código)
1. **Seletor do Insider:**
   - Em Notch · Faixa, jogar o mouse até `y = 0` em cima da faixa e clicar no Neko 5 vezes. Anotar se o seletor abre.
   - Repetir com o mouse a 2 px do topo.
   - Se abrir mesmo em cima da janela do notch, procurar a opção em Configurações › Sistema › Multitarefa. Sem como desligar, a T1 continua, mas com a pergunta 2 respondida "flutuando 6 px".
2. **Área de trabalho virtual:** no Dock, Win+Ctrl+D (área nova vazia) e depois Win+Ctrl+Esquerda. O dock deve atualizar sozinho em ~1 s. Se ficar velho, entra na T2 um vigia de `EVENT_OBJECT_CLOAKED`/`UNCLOAKED` (`SetWinEventHook` fora do processo, sem injetar nada).
3. **Arquivo solto no dock:** arrastar um `.txt` do Explorador e soltar num ícone do dock. Se o notch **navegar para o arquivo** (a interface some), é bug: a T2 corrige primeiro, e se for o caso o orquestrador corrige direto (3 linhas: `dragover`/`drop` com `preventDefault` na janela).

### 3.1 T1a: Dock no topo, interface (`note-setup #N`, `PREVIEW_SLOT=45`, M, ~300 linhas + testes)
**Objetivo:** a interface sabe desenhar o Dock colado no topo quando o host manda `placement.edge = 'top'`. Ninguém manda ainda, então nada muda para o usuário.

**Fora:** host, Ajustes, capacidade, Linux, reserva.

**Arquivos (exclusivos da T1a):** `ui/src/lib/dock.ts` (só o tipo), `ui/src/lib/bounds.ts`, `ui/src/components/dock-stack.tsx`, `ui/src/components/surface-layers.tsx`, `ui/tools/testes/bounds.test.mjs`, `ui/tools/scenes/dock-topo.mjs` (novo).

**Divididos:**
- `ui/src/lib/settings.ts`: só o tipo `Placement`, linhas 286-301 (a #29 mexe em outras partes);
- `ui/src/components/notch.tsx`: 4 trechos pequenos (a #30 mexe em 364-365 e 1073).

**Passos:**
1. `lib/dock.ts`: `export type DockEdge = 'bottom' | 'top'`.
2. `lib/settings.ts`, `Placement`: `edge?: DockEdge`, com comentário "Modo Dock: borda da tela onde o host pôs o dock; ausente = base".
3. `lib/bounds.ts`:
   - `export const NEKO_HANG = { w: 30, h: 22 }`.
   - `cardTop(card, view, edge = 'bottom')`: no topo, `DOCK_H + DOCK_CARD_GAP`.
   - `dockBounds({ …, edge = 'bottom' })`, no topo:
     - base dock = `{ x: cx − w/2 − DOCK_SIDE_HIT, y: 0, w: w + 2·DOCK_SIDE_HIT, h: DOCK_H }`;
     - Neko = `islandBounds(NEKO_HANG.w, NEKO_HANG.h, dx, false, false, 0, tight, view)`;
     - cartão = `{ x: ccx − card.w/2 − GLOW_MARGIN, y: DOCK_H, w: card.w + 2·GLOW_MARGIN, h: DOCK_CARD_GAP + card.h + GLOW_MARGIN }` (encosta na base, sem vão).
   - Ordem dos `rects`: base primeiro (o `mergeRects` depende disso).
   - Sem `edge`, os resultados de hoje não mudam (os testes atuais guardam isso).
4. `components/surface-layers.tsx`: prop opcional `shoulders?: boolean` (padrão `kind === 'box'`).
5. `components/dock-stack.tsx`: prop `edge: DockEdge`. No topo:
   - base com `style={{ top: 0 }}` e altura `bh` (sem `DOCK_BASE_GAP`);
   - `Piece` da base com `data-floating="false"`, `borderRadius: 0 0 R R` e `shoulders`;
   - Neko com `NEKO_HANG`;
   - `CardBox` com `top: DOCK_H`, `transformOrigin: '50% 0%'`, `y: -8 → 0` na entrada e na saída;
   - `Piece` do cartão com `top: DOCK_CARD_GAP, bottom: GLOW_MARGIN`;
   - painel preso em cima (`top: 0` no lugar de `bottom: 0`).
   - Conferir `index.css:96-130` (ombro e borda com `data-floating`).
6. `components/notch.tsx`:
   - perto da linha 319: `const dockEdge: DockEdge = docked && placement.edge === 'top' ? 'top' : 'bottom'`;
   - 517-518: `dockBounds({ …, edge: dockEdge })`, com `dockEdge` nas dependências (524);
   - 1108-1109: `dockEdge === 'top' ? <HangingMascot …/> : <SittingMascot …/>`;
   - 1187: `<DockStack edge={dockEdge} …>`.
7. `tools/testes/bounds.test.mjs`:
   - topo: base em `y = 0`, 12 nas laterais;
   - cartão começa em `y = 40`, com 30 de margem embaixo e dos lados;
   - Neko pendurado `tight` = 30×22 em `y = 0`;
   - menu de app preso na janela;
   - sem `edge` = igual a hoje.
8. `tools/scenes/dock-topo.mjs`: `load({ settings: DOCK_SETTINGS, placement: { ...DOCK_PLACEMENT, floating: false, up: false, edgeGap: 0, edge: 'top' } })` e depois os mesmos `host(dock/dockStatus/image)` do `dockLoad`. Cenas e o que conferir:
   - `dock-topo`: último `bounds` com `rects[0].y === 0`; print dos 120 px de cima (`shot`); `dockCheck` sem corte;
   - `dock-topo-painel`: Neko 0,4 s, cartão do painel com `rects[1].y === 40`, `clipCheck` sem corte;
   - `dock-topo-previa`: 0,6 s no VS Code, a prévia abre abaixo do ícone;
   - `dock-topo-menu`: botão direito no app, menu abaixo;
   - `dock-topo-pergunta`: pergunta de 320, inteira dentro dos 440 do preview;
   - `dock-topo-neko` (variante neko): `rects` = 30×22 em `y = 0`; passar o mouse faz a barra aparecer.
   - Regressão: `dockFixados,dockMenuApp,dockPermissao,dockDinamico,dock-previa-lista,dock-completo,dock-neko,notch-faixa`.
   - Abrir os PNGs: barra colada no topo com os ombros, cartões abaixo, nada cortado.

**Contratos:** nenhum novo. O `placement` ganha só o campo opcional (o host ainda não manda).

**Depende de:** nada. Pode rodar **junto da #29** (não toca o host). Conflito com a #30 em `notch.tsx` (trechos a mais de 100 linhas de distância): quem entrar depois usa `git apply -3`.

**Riscos:**
- Tirar o `DOCK_BASE_GAP` no topo muda a altura animada da base: conferir que a base não "pula" quando o host troca a borda (só a T1b mostra isso).
- A dica nativa (`title`) aparece abaixo do cursor: sem problema.

### 3.2 T1b: Dock no topo, host, reserva e Ajustes (`PREVIEW_SLOT=46`, G)
**Objetivo:** "Dock: Embaixo · No topo" funcionando de ponta a ponta (posição, reserva `ABE_TOP`, capacidade, Ajustes) e o texto de "Esconder a barra" corrigido.

**Fora:** Linux com o topo, barra lateral, barra em todas as telas.

**Arquivos:**
- host: `placement.ps1`, `dock.ps1`, `dock.cs`, `monitors.ps1`, `settings-extra.ps1` (bloco do dock, 148-195), `capabilities.ps1`;
- testes do host: `testes/modos.test.ps1`, `testes/capacidades-modulos.test.ps1`;
- interface: `ui/src/lib/settings.ts` (`DockSettings`, `DEFAULT_SETTINGS`, `normalizeSettings`), `ui/src/lib/capabilities.ts`, `ui/src/components/settings-mode.tsx`, `ui/src/lib/settings-index.ts`, `ui/src/lib/settings-pages.ts`, `ui/tools/testes/dock-topo.test.mjs` (novo), `ui/tools/scenes/ajustes-modo-topo.mjs` (novo);
- Linux: `linux/capabilities.js`;
- `CONTRATOS.md`.

**Depende de:** T1a juntada; **#29 e #31 juntadas** (as duas mexem em `settings-extra.ps1`, `capabilities.ps1`/`settings.ps1`, e a #31 tem `settings-mode.tsx` como exclusivo).

**Contratos:**
| O quê | Mudança |
| :--- | :--- |
| `placement` (H->U) | `edge: 'bottom' \| 'top'`. No topo: `floating: false`, `up: false`, `edgeGap: 0`, `layout: 'dock'` |
| config (pt ↔ en) | `dock.borda`: `base` (padrão) \| `topo` ↔ `dock.edge`: `bottom` \| `top`. Valor inválido = `base` |
| `capabilities` | `dockTop`: Windows = tipos `Notch2.Dock.Identity` e `Notch2.Dock.AppBar` carregados; Linux = `false` explícito. Sem ela, some a linha "Dock: Embaixo · No topo" |
| Reserva | Mesmas chaves (`dock.reservar` / `dock.reservarNeko`); no topo a altura é (40 + 0 + 4) × zoom × escala |
| Barra do Windows | Mesma chave do Dock (`dock.esconderBarra`) |

**Passos (host):**
1. `placement.ps1`:
   - `$DOCK_TOP_GAP = 0`;
   - `function Test-DockTop { (Test-DockMode) -and $script:notchSettings.dock -and $script:notchSettings.dock.borda -eq 'topo' }`;
   - `Update-DockMetrics`: no topo, `edgeGap = $DOCK_TOP_GAP`;
   - `Restore-NotchPlace` (80): no topo `Move-NotchTo (centro) $m.top $false`;
   - `Send-Placement`: campo `edge` e `edge` na assinatura `$key`.
2. `dock.cs`, `AppBar`:
   - `const uint ABE_TOP = 1`;
   - `Rect(int l, int t, int r, int b, int h, bool top)` (pura; no topo `{ l, t, r, t + h }`);
   - `Apply(l, t, r, b, h, bool top)`: `uEdge`; depois do `QUERYPOS`, no topo `d.rc.Bottom = d.rc.Top + h`;
   - mantém a sobrecarga antiga chamando com `false`;
   - comentários em português.
3. `dock.ps1`:
   - `Get-DockReservePx` com a folga da borda (`$DOCK_TOP_GAP` no topo);
   - `Get-DockReserveEdge($settings)` (pura): `'top'`/`'bottom'`;
   - `Sync-DockReserve`:
     - assinatura `"$handle|$px|$edge"`;
     - mudou de borda = `Remove-DockReserve` antes;
     - `Apply(..., $edge -eq 'top')`;
     - `$script:dockReserve = @{ handle; px; edge }`;
     - log "Dock: reservando N px no topo/na base da tela X".
4. `monitors.ps1:40`: só desconta com `$script:dockReserve.edge -ne 'top'`.
5. `settings-extra.ps1`:
   - `ConvertTo-DockSettings` ganha `borda` (`-ceq 'topo'` senão `'base'`);
   - `ConvertFrom-UiDock` lê `edge`;
   - `ConvertTo-UiDock` escreve `edge`;
   - comentário de formato atualizado.
6. `capabilities.ps1`: detector `dockTop`.

**Passos (interface):**
7. `lib/settings.ts`: `DockSettings.edge: DockEdge` (padrão `'bottom'`, normaliza `raw.dock?.edge === 'top'`); comentário da linha 145 vira "esconde a barra do Windows enquanto o notch está ligado (volta ao usar Fechar notch)".
8. `lib/capabilities.ts`: `'dockTop'`.
9. `settings-mode.tsx`:
   - Linha nova embaixo da grade dos 4 quadros, só com `canDock && canDockTop`: rótulo "Dock" e dois botões **"Embaixo"** e **"No topo"** (`aria-pressed`, `data-setting="mode.dockEdge"`). Clicar muda só `dock.edge`; com o Dock em uso, o host move na hora.
   - `ModeSketch` desenha a barra e a faixa reservada no topo quando `edge` é topo.
   - Coluna do Notch: dica "Quer apps, bandeja e hora sempre no topo? Escolha um Dock e a posição No topo."
   - Texto de "Esconder a barra":
     - Notch: "Some enquanto o notch está ligado (com ele fechado também) e volta quando você usa Fechar notch. Sem ela: apps e bandeja no painel › Apps; rede, som e bateria na aba Note."
     - Dock: "Some enquanto o notch está ligado e volta ao usar Fechar notch."
   - Ler o tamanho da coluna: nada pode cortar (a coluna do Dock já tem 7 linhas).
10. `settings-index.ts` e `settings-pages.ts`: `mode.dockEdge` com as palavras `topo cima embaixo base barra no topo notch como barra posição`.
11. `linux/capabilities.js`: `dockTop: false`.
12. `CONTRATOS.md`: §2.1 (`placement.edge`), §5 (linha do `dock` com `borda`), §5.2 (reserva no topo), §6 (linha `dockTop`), §8.3 (Linux manda `false`).

**Testes do executor:**
- `modos.test.ps1`:
  - ida e volta `borda`: `topo`, `base`, `"TOPO"`, `5`, ausente → `base`;
  - atualizar a conferência das chaves do `dock` (perto da linha 132);
  - `Get-DockReservePx` no topo = 66 (M, 1,5) e base = 75 (sem mudança);
  - `Get-DockReserveEdge`;
  - `Restore-NotchPlace` com `Move-NotchTo` simulado: topo → `top = $m.top`, `floating = $false`;
  - `Send-Placement` com `edge`;
  - `[Notch2.Dock.AppBar]::Rect(0, 0, 2560, 1600, 66, $true)` = `0, 0, 2560, 66` e com `$false` = `0, 1534, 2560, 1600`. Carregar o `dock.cs` num PowerShell 5.1 **depois** dos tipos do host (`native.cs`, `apps.cs`), como manda o `CLAUDE.md`.
- `capacidades-modulos.test.ps1`: `dockTop` com detectores falsos.
- `dock-topo.test.mjs`: `normalizeSettings` (`edge`), `can(…, 'dockTop')` ausente = `true`.
- Preview `ajustes-modo-topo`:
  - Ajustes › Modo com Dock · Completo, clicar "No topo" → `notchConfigSave` com `dock.edge: 'top'`;
  - `capabilities { dockTop: false }` → a linha some;
  - print M e G sem corte; tema Padrão e Floresta.
- Regressão: `ajustes-modo-dock-completo` e as cenas da T1a.

**Roteiro no notch real (orquestrador):**
- **Aviso ao Gustavo:** "a barra vai da base para o topo e as janelas maximizadas descem ~66 px por ~5 min; um vídeo em tela cheia por 10 s".
- Antes: backup de `config.json` (`.bak`), `npm run build`, reabrir com `-Reabrir`.

1. Ajustes › Modo › Dock · Completo › No topo:
   - a barra vai para o topo e o log mostra "Dock: reservando 66 px no topo";
   - VS Code e Opera maximizados começam abaixo da barra;
   - a barra do Windows continua escondida.
2. Mouse jogado no topo em cima do ⊞ e de um app: clica, e o seletor do Insider não atrapalha (resultado do F0).
3. Neko: o painel abre abaixo. Prévia, menu do app, ^, permissão do Claude e pergunta: todos abaixo, nada cortado.
4. Dock · Neko no topo: só o Neko pendurado; passar o mouse mostra a barra.
5. Reserva desligada: a barra fica por cima das abas e a área útil volta.
6. YouTube em tela cheia: a barra some e o log mostra "Dock: espaço devolvido". Ao sair, volta.
7. `modo-jogo.ativo` criado à mão: a barra continua.
8. "Outra tela" (se estiver com o AOC): a reserva vai junto.
9. Embaixo de novo: reserva na base.
10. Fechar notch: reserva e barra do Windows voltam. Reabrir.
11. Restaurar o `.bak`.

**Riscos:**
- O Windows recusa ou ajusta o `ABE_TOP` com o auto-ocultar ligado: aparece no log ("o Windows recusou").
- Janelas restauradas (não maximizadas) por baixo da barra quando a reserva está desligada.
- Seletor do Insider (F0).
- Barra do Windows configurada no topo: as faixas de 4 px por cima da barra (não é o caso das duas máquinas).
- A `host-lint` regra 9 vai acusar a mudança de propósito do `dock.cs`: rodar sem `-Base`.
- **Jogo (aviso do orquestrador, 11/12):** a reserva de espaço (AppBar) mexida na hora em que o CS troca de resolução é suspeita de desalinhar o mouse. Esta fase **não pode** piorar isso: conferir com o gravador `scripts/diag-clique-jogo.ps1` e com uma partida de teste antes de dar por fechada.

### 3.3 T2: botões e atalhos que faltam na barra (`PREVIEW_SLOT=47`, M)
**Objetivo:**
- botão direito no ⊞ abre o menu Win+X (energia, Gerenciador de Dispositivos, Terminal…);
- botão **Visão de tarefas** depois do ⊞ (e Pesquisar do Windows, se a pergunta 4 disser sim);
- Shift+clique abre nova instância;
- roda do mouse nos ícones de status muda o volume;
- indicador do teclado no dock (clique troca para o próximo layout);
- arrastar um arquivo sobre um ícone por 0,6 s traz a janela, e soltar não navega;
- "Gerenciador de Tarefas" no menu rápido do Dock;
- atalhos rápidos que só o Windows tem: Projetar (Win+P), Transmitir (Win+K), Modo avião, Luz noturna, Hotspot e Acessibilidade (`ms-settings:`), no menu "Windows" da aba Apps.

**Fora:** botões configuráveis, menu de energia próprio (o Win+X já tem "Desligar ou sair"), widgets (pergunta 4).

**Arquivos:**
- host: `taskbar.cs` (115-126: `powerMenu` 0x58, `project` 0x50, `cast` 0x4B), `taskbar.ps1:120` (lista), `device.ps1` (`$LAUNCH` 43-48: `airplane = 'ms-settings:network-airplanemode'`, `nightlight = 'ms-settings:nightlight'`, `hotspot = 'ms-settings:network-mobilehotspot'`, `access = 'ms-settings:easeofaccess'`; no `'volume'` (230), `Send-DockStatus -Force` se o dock observa), `dock.ps1` (`Get-DockStatus` 438-448: `kb = Get-KeyboardState` só com mais de um layout; assinatura 453 com `kb.current`);
- interface: `ui/src/lib/taskbar.ts`, `ui/src/lib/dock.ts` (`DockStatus.kb?`, `nextVolume(v, deltaY)` pura, passo 2, 0-100, `nextLayout(kb)` pura), `ui/src/components/dock-bar.tsx`, `ui/src/components/windows-menu.tsx`, `ui/src/components/quick-menu.tsx`, `ui/src/components/notch.tsx` (efeito de `dragover`/`drop` na janela; `menuW` 414-416; `onTaskmgr` no `QuickMenu` 950-975), `ui/src/contracts/messages.ts` (`dockStatus.kb`; `TaskbarKey` já vem do `taskbar.ts`);
- testes: `ui/tools/testes/barra-atalhos.test.mjs` (novo), `ui/tools/scenes/barra-atalhos.mjs` (novo), `host/testes/barra.test.ps1` (novo: `ShortcutKeys` pura de todas as chaves e `$TASKBAR_SHORTCUTS` igual à lista da interface);
- `CONTRATOS.md` §2.5 e §2.6.

**Passos (interface, `dock-bar.tsx`):**
- ⊞ com `onContextMenu` (`preventDefault` + `stopPropagation`, `onDesktop?.()` para fechar cartões, `pressKey('powerMenu')`), só com `useCan('taskbar')`. A dica ganha "botão direito: menu do Windows".
- `DockButton` "Visão de tarefas" (`pressKey('taskview')`) logo depois do ⊞.
- `DockSlot onClick`: `event.shiftKey && app.launchable ? actions.launch : actions.click`.
- `DockStatusIcons onWheel`: `send({ type: 'volume', value: nextVolume(...) })`.
- Indicador `kb` (texto "ABNT"/"US", `title` "Teclado: … (clique troca)") → `kbLayout` com o próximo id.
- Slot com `onDragEnter`/`onDragLeave` e timer de 600 ms → `actions.window(app.windows[0].id, 'focus')` (a primeira janela é a mais recente, `dock.ps1:128`).
- No `notch.tsx`, `dragover` e `drop` com `preventDefault` em `window`.

**Contratos:** `taskbarKey` aceita `powerMenu | project | cast` (o host ignora o resto, como hoje); `dockStatus.kb?: { current: string | null; layouts: { id, label, name }[] }` (formato de `Get-KeyboardState`); `launch` com as quatro chaves novas.

**Linux:** `taskbar: false` esconde os botões do Windows; sem `kb`, sem indicador.

**Testes:**
- `nextVolume`, `nextLayout`, e a lista de `TaskbarKey` igual à do host.
- Cena `barra-atalhos`:
  - botão direito no ⊞ → `taskbarKey powerMenu`;
  - Visão de tarefas → `taskview`;
  - Shift+clique (`Input.dispatchMouseEvent` com `modifiers: 8`) → `dockLaunch`;
  - roda no status → `volume`;
  - indicador → `kbLayout`;
  - menu rápido no Dock com o Gerenciador (`launch taskmgr`);
  - menu Windows com os 6 itens novos;
  - `capabilities { taskbar: false }` esconde tudo;
  - prints M e G sem corte (o dock ficou mais largo).
- Regressão: `dockFixados`, `dockCliques`, `apps`.

**Roteiro real:**
1. Botão direito no ⊞: abre o Win+X (com a tecla Win ligada no notch também).
2. Visão de tarefas abre.
3. Shift+clique no Bloco de Notas: nova janela.
4. Roda no som: o volume muda e a dica atualiza em ~1 s.
5. Trocar ABNT ↔ US pelo dock com o VS Code na frente.
6. Arrastar um arquivo sobre o ícone do VS Code: a janela vem; soltar no dock não faz nada.
7. Projetar e Luz noturna abrem.

**Riscos:**
- Win+X injetado com o gancho da tecla Win ligado (as injetadas passam, `winkey.cs:223`: conferir).
- O dock fica ~60 px mais largo (o `dockSlots` tira vagas de app).
- Arrastar para uma janela NOACTIVATE do WebView2 pode não disparar `dragenter` (conferir no real; se não vier, só fica a proteção do `drop`).

### 3.4 T3: Central de Notificações no notch (`PREVIEW_SLOT=48`, P) — **REVISTA, ver atualização do orquestrador**
**Como o planejador escreveu (contador que abre a Central do Windows):**
- número total de notificações pendentes do Windows ao lado da hora do dock (como o Windows 11 faz), e o clique abre a Central (Win+N);
- na central de Avisos do notch, o botão **"Notificações do Windows (N)"**.
- Só contagem, nunca texto.

**O que o Gustavo pediu em 11/12:** nada de Windows; a lista tem de ser do notch. Então esta fase passa a ser a **Central de notificações do notch**: lista dentro dos Avisos com app, título, texto e hora de cada notificação pendente do Windows, clique no selo do app abre essa lista, "dispensar" só esconde no notch (o notch nunca escreve no banco do Windows). Isso **exige ler Payload** do `wpndatabase.db` (conteúdo da notificação), então depende da decisão de privacidade: só mostrar na tela, sem log, sem arquivo, sem mandar para fora. Plano detalhado a refazer pelo planejador depois da resposta dele.

**Decisão do Gustavo (11/12/2026): liberado ler título e texto das notificações, só para mostrar na tela do notch.** Nada em log, arquivo, cache em disco ou rede; o texto vive só na memória do host e da interface. Plano novo em `docs/planos/central-notificacoes.md`.

**Arquivos (da versão original, a refazer):**
- host: `notifications.ps1`, `testes/notificacoes.test.ps1`;
- interface: `ui/src/contracts/messages.ts`, `ui/src/hooks/use-dock-badges.ts`, `ui/src/components/dock-bar.tsx`, `ui/src/components/notices-view.tsx`;
- `CONTRATOS.md` §2.6.

**Depende de:** #31 (dona de `notifications.ps1`) e #29 (`notices-view.tsx`); depois da T2 (`dock-bar.tsx`).

### 3.5 T4: reordenar fixados arrastando (`PREVIEW_SLOT=49`, M)
**Objetivo:**
- arrastar um fixado no dock muda a ordem no `apps.json` (vale também na aba Apps);
- "Abertos primeiro" vira opção (padrão ligado, como hoje; pergunta 5).

**Fora:** arrastar app aberto não fixado; arrastar na aba Apps.

**Arquivos:**
- host: `apps.ps1` (`Move-PinnedApp` pura + gravação; só ids que já estão em `apps.json`), `dock.ps1` (`Invoke-DockAction` 521-529: `dockPinMove`), `notch2.ps1` (2 linhas: comentário e `switch` 237), `settings-extra.ps1` (`$DOCK_FLAGS` + `abertosPrimeiro`), `testes/modos.test.ps1` (conversão) e `testes/fixados.test.ps1` (novo, `Move-PinnedApp`);
- interface: `ui/src/components/dock-bar.tsx` (pointer capture, limiar de 6 px, cancela o clique, fantasma do ícone, sem animação em loop), `ui/src/lib/dock.ts` (`reorderPinned(keys, from, to)` pura), `ui/src/hooks/use-dock.ts` (`actions.move`), `ui/src/lib/settings.ts` (`dock.openFirst`), `ui/src/components/settings-mode.tsx` (1 linha compacta), `ui/src/contracts/messages.ts`;
- Linux: `linux/dock.js` (mesma mensagem; os fixados são o mesmo formato, `CONTRATOS.md` §8.8);
- `CONTRATOS.md` §2.6 e §5.

**Contrato:**
- `dockPinMove { key, before: string | null }` (U->H): a chave do fixado vai para antes de `before` (`null` = fim). O host confere as duas chaves na última lista, grava e responde com `dock` e `appList`.
- Config: `dock.abertosPrimeiro` ↔ `dock.openFirst` (padrão `true`).

**Testes:**
- `reorderPinned` (casos de ponta);
- `Move-PinnedApp` (id desconhecido não muda nada; lista cheia);
- teste do Linux em `linux/testes/l3-puros.test.js`;
- cena `dock-arrastar`: arrastar o Calculator para antes do Claude → `dockPinMove`; clique curto continua `dockClick`; `openFirst: false` mantém a ordem dos fixados.

**Roteiro real:** arrastar 3 fixados, conferir a aba Apps, reabrir o notch (a ordem fica) e desligar "Abertos primeiro".

**Risco:** o arrasto dentro da faixa que rola na horizontal (`dock-bar.tsx:155-165`). A roda continua rolando, e o arrasto perto da borda não rola sozinho nesta fase.

### 3.6 S0 e T5: lista de atalhos (jump list)
**S0 (teste de viabilidade, orquestrador ou sessão curta, P):**
- Script avulso de PowerShell 5.1 no scratchpad (não vai para o repo), com `IApplicationDocumentLists` (`CLSID {86bec222-30f2-47e0-9f25-60d11cd75c28}`, `SetAppID`, `GetList(ADLT_RECENT/ADLT_FREQUENT)`), criado pelo CLSID (`Activator.CreateInstance(Type.GetTypeFromCLSID(...))`, lição do `CLAUDE.md`).
- Testar os AUMIDs do VS Code, do Opera GX, do Explorador e do Bloco de Notas.
- **Imprimir só a quantidade de itens por app, nunca nomes de arquivo.**
- Go se pelo menos VS Code ou Explorador devolverem itens.

**Resultado do S0 (11/12/2026, no ThinkPad): GO.**
- Contagens (só números): VS Code (`Microsoft.VisualStudioCode`) 127 recentes/127 frequentes; Explorador (`Microsoft.Windows.Explorer`) 176/51; Bloco de Notas (`Microsoft.WindowsNotepad_8wekyb3d8bbwe!App`) 28/28. Notepad++ devolve `0x80030002` (sem lista: normal). Opera GX não está no `Get-StartApps`: o AUMID do T5 tem que vir da janela/`.exe` do dock, não de valor fixo.
- **IID certo de `IApplicationDocumentLists`: `3c594f9f-9f30-47a1-979a-c9e83d3d0a06`** (o `...c9e23c3925b0` dá `E_NOINTERFACE`). CLSID `86bec222-...` certo.
- Assinatura que funcionou: `SetAppID(LPWStr)` e `GetList(int adlt, uint n, ref Guid riid, out object)` com `[PreserveSig]`, pedindo `IObjectArray` (`92CA9DCD-5622-4bba-A805-5E9F541BD8C9`); `GetCount` ok. `GetAt` (o `IShellItem`) ainda não testado. Compila em C# 5, STA e MTA iguais.
- O T5 mexe no host: roda depois do mixer de áudio (`Hub - notch #2`), uma sessão de host por vez.

**T5 (`PREVIEW_SLOT=52`, G, só depois do go):**
- Seção "Recentes" (até 5) no menu do app (`dock-app-menu.tsx`).
- Host novo: `jumplist.cs` e `jumplist.ps1`. Lê só quando o menu abre. Mensagens `dockJump { key }` → `dockJumpList { key, items: { id, name, icon }[] }` e `dockJumpOpen { key, id }`. O host só abre ids da última lista, pelo `IShellItem` guardado; nada de caminho vindo da interface.
- Nomes de arquivo só na tela: nada em log ou disco.
- Capacidade `dockJump` (Linux `false`).
- As tarefas do app ficam de fora.

### 3.7 T6: Win+1…9 abrem o app N do dock (`PREVIEW_SLOT=50`, M)
**Objetivo:** com a tecla Win do notch ligada e o Dock à mostra, Win+1…9 fazem o mesmo que o clique na vaga N (na ordem que aparece).

**Fora:** Win+Alt+N, Win+T.

**Arquivos:**
- host: `winkey.cs` (`Decider.MapDigits`, ações 11-19), `winkey.ps1` (`$WINKEY_PARTS`, só com `Test-DockMode`; pausa em Modo Jogo, tela cheia e anti-cheat como hoje), `settings-extra.ps1` (`teclaWin.numeros`);
- interface: `ui/src/lib/settings.ts` (`WinKeySettings.digits`, `WIN_KEY_FIELDS`), `ui/src/components/settings-keys.tsx`, `ui/src/lib/shell.ts` (`ShellPart` + `slot`), `ui/src/components/notch.tsx` (o `shellOpen` com `slot` chama `dockActions.click` da vaga N e responde `shellAck`), `ui/src/components/dock-bar.tsx` (expõe a lista visível por callback ou ref);
- `CONTRATOS.md` §2.7 e §5.

**Contrato:** `shellOpen { part: 'slot', index: 1..9 }` com `shellAck { part: 'slot' }`. Sem `ack` em 1 s vale a regra de hoje (Passthrough). Config `teclaWin.numeros` ↔ `winKey.digits` (padrão ligado, só vale com a tecla ligada).

**Testes:**
- teste do `Decider` em PowerShell 5.1 com `tecla-win-teste.ativo` numa pasta temporária (como a AK);
- cena com `shellOpen slot 2` → `dockClick` da 2ª vaga;
- Modo Notch: não mapeia.

**Risco:** "abertos primeiro" muda as posições com o tempo (pergunta 5).

### 3.8 T7: ícones da bandeja à vista no dock (`PREVIEW_SLOT=51`, M)
**Objetivo:**
- os ícones "promovidos" da bandeja aparecem no dock antes do ^ (até 6);
- clique = `trayOpen`;
- botão direito = "Bandeja do Windows" (Win+B Enter), já que o menu do app não é acessível.

**Arquivos:**
- host: `tray.ps1` (`promoted` em `ConvertTo-TrayItems` 92 e `Send-TrayItems` 144; leitura a cada 5 s quando só o dock observa);
- interface: `ui/src/lib/tray.ts`, `ui/src/hooks/use-tray.ts` (contador já existe), `ui/src/components/dock-bar.tsx`, `ui/src/components/notch.tsx` (`useTray` ligado com o dock à mostra e a opção ligada), `ui/src/lib/settings.ts` + `settings-mode.tsx` (`dock.bandeja`), `settings-extra.ps1`;
- `CONTRATOS.md` §2.7.

**Testes:** cena com 3 promovidos e 2 não; CPU parado no real com o dock (alvo: até +0,3% de um núcleo).

**Risco:** custo da leitura (lista de processos a cada 5 s). Medir antes de deixar ligado por padrão.

### 3.9 Fora (não planejado)
- Barra em todas as telas: G, mais um WebView2 (~170 MB). Pergunta 7.
- "Só apps da tela da barra".
- Barra lateral (depende do notch vertical, fase P).
- Ícones de privacidade.
- Win+T.
- Hack para a barra do Windows não subir quando um app pisca.

---

## 4. Ordem sugerida e tamanho
| # | Fase | Por quê | Pode ir quando | Tamanho |
| :--- | :--- | :--- | :--- | :--- |
| 0 | F0 (orquestrador) | Decide o visual do topo e acha o bug do arquivo solto | já | ~10 min |
| 1 | T1a | Parte (B); só interface | **já**, em paralelo com a #29 (`git apply -3` com a #30) | M (~300 linhas) |
| 2 | T1b | Fecha a parte (B) | depois de #29 e #31 juntadas | G (~500 linhas, C# + PS + Ajustes) |
| 3 | T2 | Maior ganho para viver sem a barra (Win+X, Visão de tarefas, teclado, volume, arquivo solto) | depois da T1b (host, um por vez) | M |
| 4 | T3 | Central de notificações à vista (revista) | depois da T2 e da decisão de privacidade | P a M |
| 5 | T4 | Reordenar | depois da T3 | M |
| 6 | T6 | Win+1…9 | depois da T4 | M |
| 7 | T7 | Bandeja à vista | depois da T6 | M |
| 8 | S0 → T5 | Jump list | S0 a qualquer hora; T5 por último | S0 P; T5 G |

Se o arquivo solto navegar a interface (F0, item 3), a proteção de 3 linhas vai antes de tudo, feita direto pelo orquestrador. Só o S0 e a T1a não mexem no host; o resto entra na fila do host, uma sessão por vez.

## 5. Riscos gerais
- **Conflitos de arquivo:**
  - `notch.tsx` (T1a, T2, T6 com a #30);
  - `dock-bar.tsx` (T2, T3, T4, T6, T7 em sequência);
  - `settings-extra.ps1` e `settings-mode.tsx` (T1b, T4, T7 depois da #31).
  - Cada fase relê as linhas citadas na main do momento: os números vão mudar.
- **Tecla Win e teclas injetadas** (Win+X, Win+P, Win+K): conferir que passam pelo gancho com a captura ligada.
- **Dock mais largo** (T2, T7): o `dockSlots` tira vagas de app em P/M/G. Ver nos prints.
- **Tela cheia, Modo Jogo e anti-cheat:** nenhuma fase muda o que acontece em tela cheia (a janela some, a reserva sai). A T6 respeita a pausa da tecla Win com anti-cheat aberto. Nada é injetado em jogo.
- **Privacidade:** T3 (versão original) só conta; T5 mostra nomes de arquivo só na tela e o S0 imprime só quantidades. A T3 revista muda a regra (ver atualização).

## 6. Perguntas para o Gustavo (com a resposta que o planejador recomenda)
1. **Barra no topo:** "Dock › Posição: No topo" (a barra fica, os cartões abrem embaixo dela) ou uma variante nova do Modo Notch (a caixa vira o painel e a barra some enquanto um menu ou prévia está aberto)? **Recomendo: Dock no topo.**
2. **Visual no topo:** colada na borda com as curvas do notch, ou flutuando 6 px como o dock da base? **Recomendo: colada** (é "o notch como barra", e jogar o mouse no topo acerta os ícones). Muda para flutuando se o F0 mostrar o seletor do Insider atrapalhando.
3. **No topo, reservar espaço e esconder a barra do Windows com as mesmas chaves do Dock** (os dois ligados por padrão)? **Recomendo: sim** (sem reserva, a barra cobre as abas do Opera e do VS Code).
4. **Botões novos no dock:** Visão de tarefas, Pesquisar do Windows, Widgets; e o botão direito no ⊞ abrindo o Win+X? **Recomendo:** Visão de tarefas **sim**, Pesquisar **não** (o ⊞ já busca e o Win+S fica no menu Windows), Widgets **não**, Win+X no botão direito **sim**.
5. **Reordenar arrastando:** "Abertos primeiro" (como hoje) vira opção? **Recomendo: sim, padrão ligado.** Com ela desligada, os fixados ficam parados no lugar (como no Windows), o que também deixa o Win+1…9 previsível.
6. **Win+1…9 abrindo o app N do dock** (só com a tecla Win do notch ligada)? **Recomendo: sim.**
7. **Ícones da bandeja à vista no dock, jump list e dock em todas as telas:**
   - Bandeja: **sim**, se o CPU parado subir no máximo 0,3% de um núcleo.
   - Jump list: **fazer o teste S0 primeiro** (só recentes e frequentes).
   - Dock em todas as telas: **agora não**.

## Arquivos de referência
- `notch2/host/taskbar.ps1`, `notch2/host/taskbar.cs`
- `notch2/host/dock.ps1`, `notch2/host/dock.cs`
- `notch2/host/placement.ps1`, `notch2/host/monitors.ps1`, `notch2/host/notch2.ps1`
- `notch2/host/settings-extra.ps1`, `notch2/host/settings.ps1`
- `notch2/host/winkey.ps1`, `notch2/host/tray.ps1`, `notch2/host/device.ps1`, `notch2/host/apps.cs`
- `notch2/ui/src/components/notch.tsx`, `dock-stack.tsx`, `dock-bar.tsx`, `settings-mode.tsx`, `surface-layers.tsx`
- `notch2/ui/src/lib/bounds.ts`, `surface.ts`, `settings.ts`
- `notch2/CONTRATOS.md`
- `docs/planos/barra-sobreposta.md` (§2.3, que esta proposta revê)
- `docs/planos/selo-notificacao-mapa-manual.md` (#31: arquivos exclusivos)
