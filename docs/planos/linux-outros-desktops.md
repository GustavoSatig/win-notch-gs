# Plano: Linux › Outros desktops

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 24/12/2026, base `main` em `acd4f91` (0.9.0). Só leitura: nada foi buildado, instalado nem rodado em container ou no WSL.
> **[V]** = conferido (arquivo:linha ou fonte do WM ou link). **[S]** = suposição: o container ou a máquina real confirma.
> Sem prefixo = `notch2/linux`. Lidos: `CLAUDE.md`, `executor.md`, `LEIAME.md`, `LOG.md`, `fase-linux.md`, `NOTCH2.md` › Pendentes do Linux, `CONTRATOS.md` §8 e o código citado. Do `fase-ai-preparo-linux.md` só vi que existe, não li o conteúdo.

## 0. Fases

| Fase | Tam. | Arquivos que muda | Depende de |
|---|---|---|---|
| **Linux › Diagnóstico e avisos claros (parte 1 de 4)** (LD1): juntada em 24/12 | M | novos `diag-desktop.js`, `testes/diag-desktop.test.js`; `wm/detect.js`, `diagnostico.js`, `notch.sh`, `instalar-linux.sh`, `testes/{wm,diagnostico}.test.js`, `testes/instalar-linux.test.sh`, `LEIAME.md`; `CONTRATOS.md` §8 | nada |
| **Linux › Teste automático por desktop (parte 2 de 4)** (LD2): juntada em 24/12, rodada no Docker em 25/12 (sete WMs ok) | M | só novos, em `testes/desktops/` | nada |
| **Linux › Notch e dock certos em cada desktop (parte 3 de 4)** (LD3): juntada em 24/12, provada fora do i3 no Docker em 25/12 | M | novos `panels.js`, `testes/desktops-regras.test.js`; `window.js`, `reserve.js`, `placement.js`, `drag.js`, `launch.js`, `capabilities.js`, `main.js` e os testes deles; `LEIAME.md`; `CONTRATOS.md` §8 | 1 e 2 |
| **Linux › Aviso de outro dock nos Ajustes (parte 4 de 4)** (LD4): juntada em 24/12, provada com o Plank no Docker em 25/12 | P | `main.js`, `panels.js`; `ui/src/contracts/messages.ts`, `ui/src/lib/remote.ts`, `ui/src/components/settings-mode.tsx`, um hook novo, teste e cena; `CONTRATOS.md` §8 | 3 |

- **Em paralelo:** 1 e 2 entre si. As partes **1, 2 e 3 não tocam `notch2/ui` nem `notch2/host`**: rodam junto com qualquer fase dessas frentes. A 3 divide só o `capabilities.js` do Linux com Entradas 1, Mão rápida 1, Perfis 1 e Avisos 4 (uma linha cada, conflito trivial).
- **A 4 mexe na interface:** depois da onda 3 do quadro (`messages.ts` e `remote.ts` são disputados).
- **A 1 e a 3 só chegam ao amigo com uma release.**

**Fora:** suporte a Wayland, layer-shell, encerrar o Plank ou tirá-lo do início automático, mexer na configuração do desktop, atalhos globais, pacote para ARM.

**Aposta:** o Plank original só abre em X11 ([bug 1281799](https://bugzilla.redhat.com/show_bug.cgi?id=1281799)) e o Plank Reloaded diz "designed for X11 desktop environments only", com foco em Cinnamon, MATE, Xfce e KDE ([README](https://github.com/zquestz/plank-reloaded)) [V]. O amigo quase certamente **está em X11** [S]; por isso o esforço vai para X11, não para Wayland.

## 1. O que depende do i3 e o que é só X11/EWMH

Só do i3 [V]: `sticky`, `border none` e posição por IPC (`window.js:137,166,237`), `gaps` e janela-fantasma (`reserve.js:163-176`), "não minimiza" (`windows.js:154,218`), `i3lock` e `i3-msg` (`launch.js:21-26`). O resto é EWMH ou SHAPE.

Legenda: **ok** = a fonte do WM diz que funciona; **falha** = defeito achado, a parte 3 corrige; **?** = só testando.

| Função | Cinnamon | Xfce | KDE em X11 | GNOME em X11 | MATE | Openbox |
|---|---|---|---|---|---|---|
| Sempre por cima (tipo `dock`) | ok; painel cobre (a) | ok | ok | ok; barra cobre (a) | falha (b) | ok |
| Clique sem roubar o foco | ok | ok | ok | ok | ok | ok |
| Digitar no notch | ok | ok (c) | ok | ok [S] | ok | ok |
| Todas as áreas de trabalho | ok | ok | **falha (d)** | ok [S] | ok | **falha (d)** |
| Reserva de espaço | **falha com painel embaixo (e)** | falha (e) | falha (e) | ok, sem painel embaixo | falha (e) | ok sem painel; falha (e) com |
| Tela cheia; lista, troca e fechar janelas | ok | ok | ok | ok | ok | ok |
| Vários monitores | ? (f) | ? | ? | ? | ? | ? |
| Transparência e sombra | ok, sem sombra [S] | ok, sem sombra; compositor pode estar desligado | ok; pode ser desligado | ok | ok, sem sombra; pode estar desligado | sem compositor próprio: opaco |
| Cantos | arredondados com compositor; em degraus no topo e quadrados no dock sem ele (`geometry.js:57-69`) [V] | igual | igual | igual | igual | quase sempre em degraus |
| Bloquear, sair, Configurações | ok | falha (g) | falha (g) | ok | falha (g) | falha (g) |
| Início automático | ok | ok | ok | ok | ok | só com `openbox-session` [S] |

Atalhos globais não existem no notch do Linux em nenhum desktop (`capabilities.js:40-44`) [V].

- **(a)** Cinnamon e GNOME desenham o painel na própria tela do shell, acima do grupo de janelas ([`panel.js`](https://github.com/linuxmint/cinnamon/blob/master/js/ui/panel.js) usa `addChrome`; [`layout.js`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/48.0/js/ui/layout.js)) [V]. O notch deve ficar **atrás** dele [S].
- **(b)** Marco rebaixa a janela `dock` quando o mouse sai dela ([`display.c`, LeaveNotify](https://github.com/mate-desktop/marco/blob/master/src/core/display.c)) [V]: depois do primeiro uso, o painel do topo cobre o notch [S]. O Muffin faz o mesmo entre docks (`meta_window_handle_leave`) [V].
- **(c)** Só quebra com "impedir roubo de foco" ligado, que vem desligado ([`defaults`](https://gitlab.xfce.org/xfce/xfwm4/-/blob/master/defaults/defaults)) [V].
- **(d)** Depois de sumir na tela cheia, o notch volta **só na área atual**: `setHidden(false)` refaz o "todas as áreas" só no i3 (`window.js:235-238`); o Openbox apaga `_NET_WM_DESKTOP` ao esconder e só força "todas" no tipo desktop ([`client.c`](https://github.com/danakj/openbox/blob/master/openbox/client.c)); o KWin zera a área ao soltar a janela ([`x11window.cpp` 6.3](https://github.com/KDE/kwin/blob/Plasma/6.3/src/x11window.cpp)) [V].
- **(e)** Com painel de 40 px embaixo, o dock reserva 50 px **da borda** (`reserve.js:56`) e `screenArea` devolve os 50 (`drag.js:45-46`): o dock desce para cima do painel [V na conta; efeito visual S].
- **(f)** Monitor que não encosta na base da tela X: já não reserva e avisa no log (`reserve.js:55,179`) [V].
- **(g)** `cinnamon-session-quit` e `gnome-session-quit` são as únicas saídas fora do i3 (`launch.js:25-27`) [V]; em outros desktops o botão não faz nada.
- **Nome:** o Muffin se anuncia como "Mutter (Muffin)" ([fonte](https://github.com/linuxmint/muffin/blob/master/src/x11/meta-x11-display.c)) e o `classifyWm` só aceita "muffin" exato (`detect.js:11`): Cinnamon real cai em `other` [V]. Hoje é inofensivo, porque só `i3` muda o comportamento.

Fontes de foco, camada e strut: [xfwm4 `netwm.c`](https://gitlab.xfce.org/xfce/xfwm4/-/blob/master/src/netwm.c), [marco](https://github.com/mate-desktop/marco/tree/master/src/core), [muffin `window-x11.c`](https://github.com/linuxmint/muffin/blob/master/src/x11/window-x11.c), [KWin 6.3](https://github.com/KDE/kwin/tree/Plasma/6.3/src) e Openbox [V].

## 2. Wayland: não suportar e avisar com clareza (tamanho P, dentro da parte 1)

Estado no fim de 2026:
- **GNOME 50** (março/2026) tirou a sessão X11 ([ghacks](https://www.ghacks.net/2026/03/20/gnome-50-releases-with-x11-session-support-removed-and-wayland/)); **Fedora** já é só Wayland no GNOME ([wiki](https://fedoraproject.org/wiki/Changes/WaylandOnlyGNOME)).
- **Ubuntu** ficou sem "Ubuntu on Xorg" desde a 25.10 ([anúncio](https://discourse.ubuntu.com/t/ubuntu-25-10-drops-support-for-gnome-on-xorg/62538)); a 26.04 segue assim ([guia](https://linuxconfig.org/how-to-disable-wayland-on-ubuntu-26-04)).
- **KDE Plasma 6.8** (outubro/2026) é só Wayland; a 6.7 é a última com X11 ([The Register](https://www.theregister.com/a/5303293), [KDE](https://planet.kde.org/david-edmundson-2026-06-02-ex-11-prepping-for-plasmas-last-x11-supported-release/)).
- **Seguem em X11:** Linux Mint 23, padrão X11 com Wayland opcional ([OMG Ubuntu](https://www.omgubuntu.co.uk/2026/07/linux-mint-wayland-fully-supported)); Xfce, cujo compositor Wayland é experimental ([roteiro](https://wiki.xfce.org/releng/wayland_roadmap)); MATE, cujo WM não tem modo Wayland ([It's FOSS](https://itsfoss.com/news/mate-desktop-third-party-wayland-efforts/)); i3 e Openbox.

| Caminho | O que dá | Veredito |
|---|---|---|
| XWayland | Notch no topo com Claude, mídia e volume. Perde: janelas nativas de Wayland fora do dock, tela cheia delas não esconde o notch, cursor só confiável sobre janela X11 [S]. No KDE a reserva acabou: o KWin para Wayland (6.5 em diante) não lê mais strut de janela X11 ([fonte](https://github.com/KDE/kwin/blob/Plasma/6.5/src/x11window.cpp)) [V] | Não. O dock, que é o que o amigo quer, é o que mais quebra |
| layer-shell | wlroots, KDE e COSMIC têm, GNOME não ([pedido no mutter](https://gitlab.gnome.org/GNOME/mutter/-/issues/973)). Não achei suporte no Electron: seria outro host, tamanho G | Não |
| **Não suportar e avisar** | O notch não abre pela metade | **Recomendado** |

O bloqueio vale só com `XDG_SESSION_TYPE=wayland`, a regra que o instalador já usa (`instalar-linux.sh:127`). `NOTCH_XWAYLAND=1` abre assim mesmo, sem promessa. Rever se alguém de Wayland pedir.

## 3. Parte 1: Diagnóstico e avisos claros

**Objetivo:** o amigo roda uma linha, mesmo sem o notch instalado, e sabemos distro, desktop, sessão, compositor e o que falhou. Nenhum comportamento da janela muda.

**Passos**
1. `wm/detect.js`: `WmKind` passa a `'i3' | 'cinnamon' | 'xfce' | 'kde' | 'gnome' | 'mate' | 'openbox' | 'gala' | 'other'`. `classifyWm` por trecho, testando `muffin` **antes** de `mutter`; o teste do i3 não muda. Atualizar `wm.test.js:98` ("GNOME Shell" vira `gnome`) e os tipos JSDoc (`window.js`, `launch.js`, `windows.js`, `reserve.js`).
2. `wm/detect.js`: `sessionKind(env)` → `x11 | wayland | unknown`; `isXwayland(conn)` pela extensão `XWAYLAND` (`QueryExtension` existe no pacote `x11` [V]); `supportedHints(conn)` lê `_NET_SUPPORTED`.
3. `diag-desktop.js`, assíncrono, só leitura, 3 s no total. Junta sistema e X e acha a janela do notch pela classe `notch-linux`. `report()` continua síncrona, para os testes atuais.
4. `diagnostico.js`: a chamada direta imprime `report()` + `desktopReport()`, passando tudo por `redact()`.
5. `instalar-linux.sh --diagnostico`, **antes** do `conferir_sistema`: não baixa nem grava, funciona em Wayland e em ARM. Imprime o bloco curto; se há instalação, chama depois `notch --diagnostico`.
6. `notch.sh`: em Wayland, mensagem no terminal, `notify-send` se existir, saída 3. `--diagnostico` continua passando.
7. Mensagem do instalador e do `notch.sh` por desktop: GNOME 50+ e Plasma 6.8+ não têm mais sessão X11 (dizer isso); nos outros, qual sessão escolher no login.
8. Instalador: 8 s depois de abrir, confere o `notch-linux.pid`. Sem processo vivo **e** `/proc/sys/kernel/apparmor_restrict_unprivileged_userns` = 1, imprime o perfil AppArmor para o usuário decidir (precisa de `sudo`). O Ubuntu 23.10+ bloqueia Chromium fora do pacote ([doc](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md)) [V]. Só dica: nunca bloqueia, nunca usa `--no-sandbox`.

**Contrato do texto** (rótulos fixos; "não sei" quando faltar)
```
Desktop
  distro: <PRETTY_NAME>; kernel; arquitetura; glibc
  sessão: x11 | wayland | não sei; XWayland: sim|não; desktop: <XDG_CURRENT_DESKTOP>
  sessões instaladas: <nomes em /usr/share/xsessions e wayland-sessions>
  WM: <_NET_WM_NAME> (<tipo>); compositor: sim|não (<nome>)
  telas: 1920x1200+0+0, ...; escala; área útil
  outros docks: plank | nenhum; painéis: topo N px, base N px
  o WM não anuncia: <dicas EWMH que faltam>
  sandbox: restrição do AppArmor sim|não
Janela do notch
  notch: tipo, posição, por cima sim|não, todas as áreas sim|não, foco desligado sim|não, reserva N px
Problemas achados
  - <uma linha por problema> | nenhum
```
**Privacidade:** `redact()` troca a pasta pessoal por `~`, o usuário por `<usuário>` e a máquina por `<máquina>`. Nunca imprime título nem classe de janela (só docks de uma lista fixa), nome de monitor ou rede. As linhas do log passam por **lista de permissão**: hoje `focus.js:79` grava o nome do projeto e `diagnostico.js:146` o imprime [V].

**Testes:** `node --test` de `wm`, `diag-desktop` (X falso: todo WM da tabela, sem X, sem notch, XWayland, tempo esgotado) e `diagnostico` (usuário, máquina, projeto e título plantados não aparecem); `tsc`; `sh -n`; `instalar-linux.test.sh` com casos novos (`--diagnostico` em Wayland e sem instalação). **Real:** o amigo roda e manda.

## 4. Parte 2: Teste automático por desktop

**Viável** com Docker (29.5.3 instalado e em uso [V]), sem instalar nada no Windows. Base `debian:13-slim`: tem `xfwm4` 4.20, `kwin-x11` 6.3, `mutter` 48, `muffin` 6.4, `marco` 1.26, `openbox` 3.6, `i3` 4.24, `picom`, `plank` e `xdotool` ([pacotes](https://packages.debian.org/trixie/kwin-x11)) [V]. Imagem de 1,5 a 2 GB [S], removível com um comando.

**Arquivos em `testes/desktops/`:** `Dockerfile` (usuário comum, Electron do `package-lock.json`, sha conferido), `rodar.ps1` (`-Wm xfwm4|kwin|mutter|muffin|marco|openbox|i3|todos`), `entrada.sh` (Xvfb 1920x1080x24, `dbus-run-session`, WM), `casos.js`, `esperado.json`.
- `docker run --rm --init --cpus 2 --memory 2g --network none`, um WM por vez, repositório montado **só leitura**, dados em pasta temporária dentro do container. Nunca o `DISPLAY` do WSLg.
- `--no-sandbox` **só** no comando do container. A interface é comandada pela porta de depuração do Electron (WebSocket do próprio Node), chamando `window.notchHost.send`. Estados de janela pelo `wm/x11.js` do projeto; janela de teste = `xterm`.

| Caso | Prova |
|---|---|
| 1 | Janela mapeada, tipo certo, no topo e no centro |
| 2 | `xterm` maximizado não cobre o notch |
| 3 | Clicar no notch não muda `_NET_ACTIVE_WINDOW`; clicar fora do recorte chega ao `xterm` |
| 4 | Modo teclado: o texto cai no notch e o foco volta |
| 5 | Dock com reserva: `xterm` maximizado para acima; sair do modo e fechar devolvem |
| 6 | Tela cheia esconde e volta; **depois, troca de área e o notch continua visível** |
| 7 | Dock foca, minimiza e fecha a janela |
| 8 | Painel falso (janela `dock` de 40 px) no topo e na base: nem coberto, nem cobrindo |
| 9 | Com e sem compositor (`picom` no i3 e no Openbox) |
| 10 | Plank aberto: detectado e continua vivo |

- `esperado.json` marca por WM o que falha hoje e a parte que corrige. Falha não marcada = erro; marcada que passou = pedir para atualizar.
- Saída `ok/FALHOU`, uma captura por WM e código de saída.
- **Primeiro critério:** o i3 passa em tudo na main de hoje, menos o que estiver marcado com motivo.
- Dois monitores: `Xvfb` 21.1 tem uma tela só; o driver `dummy` 0.4 cria várias saídas ([fonte](https://gitlab.freedesktop.org/xorg/driver/xf86-video-dummy)) [V]. Caso opcional, não trava a fase.

**Quem roda:** o `executor.md` proíbe mexer em containers. O executor escreve e valida a sintaxe; a **orquestradora constrói e roda**, fora de qualquer medição de consumo.

**Só VM ou o amigo provam:** a barra do GNOME e o painel do Cinnamon por cima (o container roda o WM puro, sem o shell), início automático, sandbox do Ubuntu, GPU, escala fracionária, bloquear e sair, aparência. Muffin sozinho pode exigir os esquemas do Cinnamon [S]: se não abrir em 1 h de trabalho, marcar "só VM" e seguir.

## 5. Parte 3: Notch e dock certos em cada desktop

**Regra:** todo desvio novo entra atrás de `wm.kind !== 'i3'`. Nenhuma linha do caminho do i3 muda.

1. **Todas as áreas (d):** em `setHidden(false)`, fora do i3, chamar `win.setVisibleOnAllWorkspaces(true)` depois do `showInactive()`.
2. **`panels.js`:** `readPanels(conn, monitor, own)` → `{ top, bottom, docks }` em pixels, pelas janelas `DOCK` alheias (`_NET_WM_STRUT_PARTIAL`, senão `_NET_WM_STRUT`) que cruzam a tela do notch. Cinnamon e GNOME não têm janela de painel: valer também a área útil medida **antes** da nossa reserva; usar o maior.
3. **Reserva (e):** strut = `painel + px`. O `giveBack` do `screenArea` segue só com `px`, então o dock para acima do painel. Reler ao mudar telas, ajuste ou a lista de docks, por evento.
4. **Topo (a, b):** fora do i3, com painel no topo, o notch parte de **logo abaixo dele**. `linux.offsetY` definido pelo usuário continua somando e, negativo, sobe por cima.
5. **Compositor:** em `cinnamon`, `gnome` e `kde`, esperar até 3 s por ele antes de criar a janela.
6. **Atalhos (g):** candidatos por desktop no início das listas, só para os tipos novos: `systemsettings`, `mate-control-center`; bloquear com `xflock4`, `mate-screensaver-command --lock`, `loginctl lock-session`; sair com `xfce4-session-logout --logout`, `mate-session-save --logout`, `openbox --exit` e o D-Bus do KDE [S, conferir nomes e opções]. WM desconhecido: só log, nunca encerrar a sessão à força.
7. **Degradação:** `desktopLimits({ kind, hints, conn })` → `{ dock, appBar, dockWindow }`. No i3, sempre como hoje. Nos conhecidos, tudo ligado. Em `other`, sem `_NET_CLIENT_LIST` ou `_NET_ACTIVE_WINDOW` → `dock: false`; sem `_NET_WM_STRUT_PARTIAL` → `appBar: false`; sem X, os três `false`. A interface **já esconde** com `false` (`settings-mode.tsx:45-46,173`) [V]. Modo Dock salvo e indisponível vira Notch **só na memória**, como o `dockFellBack` faz.
8. **Conferir a reserva:** com uma tela só, 1,5 s depois, comparar `_NET_WORKAREA`. Se não mudou, log "Reserva: o gerenciador de janelas não aceitou" e `capabilities` de novo com `appBar: false`.

**Testes:** puros (painel 40 px + reserva 50 = strut 90 e dock acima; painel em outra tela não conta; limites por WM; sequência de comandos do i3 **idêntica** à de hoje, comparada chamada a chamada); os testes do Linux que já existem; a bateria da parte 2 com as marcas de falha removidas, i3 primeiro.
**Real:** Mint Cinnamon numa VM (painel embaixo, dock acima, tela cheia, trocar de área) e o desktop do amigo.
**Riscos:** painel que se esconde sozinho muda de tamanho (reler por evento); dois docks brigando pela base (a soma os empilha, a parte 4 avisa); área útil por tela só quando o WM publica `_GTK_WORKAREAS`, senão vale para uma tela ([Chromium](https://github.com/chromium/chromium/blob/main/ui/base/x/x11_display_util.cc)) [V].

## 6. Parte 4: Aviso de outro dock nos Ajustes

- **Contrato** host → interface, no `ready` e quando muda: `{ type: 'linuxDesktop', name: string, otherDock: 'plank' | 'cairo-dock' | 'docky' | 'latte-dock' | null, limits: ('dock' | 'reserve')[] }`. No `remote.ts`: `skip`.
- Detecção pelo `docks` do `panels.js` (janelas do X, por evento), sem listar processos.
- **Tela:** Ajustes › Modo, só com `platform === 'linux'`. Em Dock ou "Os dois": "O Plank também está aberto. Feche-o e tire-o dos aplicativos de início para não ficarem dois docks." Com limite: "Este gerenciador de janelas não deixa reservar espaço." Sem botão de encerrar.
- **Testes:** teste puro da mensagem e do texto; cena `linux-outro-dock` (Plank, sem Plank, limite, Windows sem nada); no container, abrir e fechar o Plank com o notch ligado.

## 7. Ordem e o que perguntar ao amigo

Partes 1 e 2 juntas → release → resposta do amigo → parte 3 → parte 4. Se o desktop dele for um dos seis, a parte 3 não muda; se for outro (elementary, Budgie, LXQt), entra mais um WM na bateria.

Já dá para pedir hoje, sem release nem instalação. Que ele cole no terminal e mande a saída:
```sh
( . /etc/os-release; echo "$PRETTY_NAME | $XDG_CURRENT_DESKTOP | $XDG_SESSION_TYPE | $(uname -m)"; ls /usr/share/xsessions /usr/share/wayland-sessions 2>/dev/null; ps -e -o comm= | grep -Ei 'plank|xfwm4|muffin|cinnamon|marco|kwin|openbox|gnome-shell|mutter|gala|i3' | sort -u )
```
E perguntar só:
1. Usa um ou dois monitores? Tem painel do sistema, e em que lado?
2. Quer só o dock embaixo ou também o notch em cima?
3. O que o Plank faz hoje que ele não quer perder (esconder sozinho, tamanho, docklets)?

Nenhuma pergunta depende do Gustavo. Só avisar que a parte 2 baixa uma imagem de 1,5 a 2 GB no Docker dele, removível.
