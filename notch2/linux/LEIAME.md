# Notch 2.0 no Linux (host Electron)

Mesma interface do Windows (`notch2/ui/dist`) numa janela do Electron, no topo da tela (ou na base, no Modo Dock). Alvo: Linux Mint com **i3** em X11. Contrato: `notch2/CONTRATOS.md` seção 8. Plano: `docs/planos/fase-linux.md`.

**Fase L1 (esqueleto):** janela, foco, `config.json`, Claude Code (sessões, pedidos de permissão, resposta, som, foco no VS Code) e os ajustes.

**Fase L2 (sistema e Claude completo):** mídia (MPRIS: Spotify, navegador, VLC…), aba Note (volume, brilho, Wi-Fi, Bluetooth, bateria, CPU/RAM/GPU, acessórios), telas de Som, Rede (entrar em rede com senha) e Bluetooth (conectar e desconectar), atalhos (configurações, monitor do sistema, print, bloquear), fila do Claude, limite de uso e agentes. Fora do Linux: Agenda, Docker, Modo Avell, layout de teclado e teste de microfone.

**Fase L3 (dock, janelas, tela cheia, Modo Jogo):** Modo Dock (o notch vira barra de tarefas na base, com apps fixados e abertos, janelas agrupadas por app e status de rede, som e bateria), reserva de espaço na base (janela maximizada para acima do dock), aba Apps (apps dos `.desktop`, fixados e janelas abertas), arrastar o notch no topo ou soltar como ilha, "Outra tela" com dois monitores, o notch some com vídeo/jogo em tela cheia na tela dele (maximizada não conta) e Modo Jogo simples (só o arquivo `modo-jogo.ativo`: não fecha apps nem mede FPS).

## Instalar (um comando, sem root, sem Node)

Precisa de uma sessão X11 (i3 ou Cinnamon; **Wayland não funciona**, veja abaixo), de `curl` (ou `wget`), `tar` e `unzip` (ou `python3`). Não precisa de Node, de `git` nem de root.

```sh
curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh
```

O comando baixa o pacote da última release (`notch-linux.tar.gz`, com a interface pronta) e confere o sha256 dele e de cada arquivo; baixa o **Electron oficial** (sha256 conferido) só se aquela versão do Electron ainda não estiver na pasta; instala os hooks do Claude Code (`notch/claude/instalar-hooks.js`, com backup do `~/.claude/settings.json`; a status line só é refeita se já era a do notch); cria o `.desktop` de início automático e o atalho "Notch (reabrir)"; e abre o notch. **Não edita** o config do i3 nem do picom: só imprime o que falta.

Onde fica tudo (nada precisa de root):

| O quê | Onde |
| :--- | :--- |
| Programa | `~/.local/share/gustavo-notch/` (`atual` → `versoes/<versão>`, `electron/<versão>`, o lançador `notch`) |
| Seus dados (config, log, fila, conversas) | `~/.local/state/gustavo-notch/` (nunca é tocado pela atualização) |

Os hooks do Claude Code rodam pelo `notch/claude/notch-node`: com `node` no PATH usa ele; sem, usa o próprio Electron como node.

No `~/.config/i3/config` (o i3 não lê `~/.config/autostart`; o instalador diz se a linha já está certa, se há uma velha para trocar ou se o `dex --autostart` já abre o notch):

```
exec --no-startup-id "$HOME/.local/share/gustavo-notch/notch"
```

Recarregue o i3 (`mod+Shift+r`). Com picom, para o notch não ganhar sombra nem animação, no `picom.conf`:

```
shadow-exclude = [ "class_g = 'notch-linux'" ];
fade-exclude = [ "class_g = 'notch-linux'" ];
```

Opções (depois do `sh -s --`): `--versao v0.7.0` (instala ou volta para uma versão), `--so-verificar` (só diz se há versão nova, numa linha JSON), `--diagnostico` (só mostra o sistema e o desktop; não baixa nem grava nada), `--sem-abrir`, `--desinstalar [--apagar-dados]`, `--ajuda`. Exemplo: `curl -fsSL .../instalar-linux.sh | sh -s -- --versao v0.7.0`.

**Já usava pelo `~/note-setup`?** O mesmo comando migra: os hooks, a status line e os `.desktop` passam a apontar para a instalação nova, o notch antigo fecha e o novo abre. A pasta `~/note-setup` **não é apagada** (o instalador só avisa que ela não é mais usada). Se o i3 ainda abre o notch pela pasta antiga, o instalador mostra a linha para trocar.

### Não sabe se vai funcionar no seu desktop?

Rode isto, mesmo sem o notch instalado, e mande o que aparecer. Não baixa o notch nem grava nada, e a saída não tem seu nome, o nome da máquina, títulos de janela ou rede:

```sh
curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh -s -- --diagnostico
```

### Wayland

Numa sessão Wayland o instalador e o `notch.sh` param e dizem qual sessão X11 escolher na tela de login do seu desktop (o `notch.sh` sai com o código 3 e manda também uma notificação). O **GNOME 50** e o **KDE Plasma 6.8** em diante não têm mais sessão X11: neles o notch só abre em outro desktop (Cinnamon, Xfce, MATE, i3). `NOTCH_XWAYLAND=1` abre assim mesmo, pelo XWayland e sem garantia: o dock não vê as janelas nativas do Wayland, e a tela cheia delas não esconde o notch.

### O notch não abre no Ubuntu 23.10 ou mais novo

Esses sistemas (AppArmor) bloqueiam programas baseados no Chromium que não vieram do pacote do sistema. Se o notch não abrir em 8 s, o instalador mostra um perfil do AppArmor que libera só o Electron do notch, com os comandos para aplicar e desfazer. Aplicar é escolha sua (pede `sudo`); o instalador não mexe nisso.

## Atualizar

- **Pelo notch:** Ajustes › Sobre confere sozinho (no máximo a cada 6 h, ao abrir a página) e mostra "Atualizar para X". Um clique instala e o notch reabre sozinho (a saída fica em `~/.local/state/gustavo-notch/atualizar.log`).
- **Pelo terminal:** o mesmo comando de instalar. Se já está na última versão, ele diz "nada a fazer".
- Troca a ligação `atual` de uma vez e guarda a versão anterior (o Electron só é baixado de novo quando a versão dele muda). **Nada seu se perde:** o instalador não mexe nos dados, na linha do i3 nem no `picom.conf`.
- Depois de atualizar, `~/.local/share/gustavo-notch/notch --diagnostico` confere se tudo foi lido (a linha "Instalação" diz a versão do pacote).

## Desinstalar

```sh
sh ~/.local/share/gustavo-notch/atual/notch2/linux/instalar-linux.sh --desinstalar
```

Fecha o notch, tira os hooks (e a status line, se for a do notch) do Claude Code, apaga os `.desktop` que apontam para esta instalação e a pasta `~/.local/share/gustavo-notch`. **Seus dados ficam** (`--apagar-dados` apaga também). Tire a linha do i3 à mão (o instalador a mostra).

## Usar

| Comando | O que faz |
| :--- | :--- |
| `notch.sh` | abre o notch (se já houver um aberto, a segunda cópia sai) |
| `notch.sh --reabrir` | fecha o aberto (SIGTERM; sem sair em 15 s, encerra à força) e abre **esta** versão: é o que o instalador e o atalho "Notch (reabrir)" usam |
| `notch.sh --dev` | usa a interface do `npm run dev` em `http://127.0.0.1:5173/` |
| `notch.sh --diagnostico` | não abre janela: imprime o que o notch enxerga (sistema, desktop, hooks, sessões, uso, log) para colar numa conversa |

Ajustes (engrenagem do notch) salvam na hora. Dados e log: `~/.local/state/gustavo-notch/` (`NOTCH_DATA_DIR` troca a pasta): `notch-linux.log`, `config.json`, `claude/`.

### `config.json`, chave `linux` (à mão; depois `notch.sh --reabrir`)

```json
{ "linux": { "offsetY": 32, "gpu": "auto" } }
```

- `offsetY`: pixels que descem o notch (padrão 0, de -100 a 400). No i3, com 0 ele cobre a polybar; desça o tamanho da barra para ficar embaixo dela. Nos outros desktops o notch já abre logo abaixo do painel do topo: o valor soma dali, e um negativo o põe por cima do painel.
- `gpu`: `"off"` desliga a aceleração por GPU (se o driver de vídeo der problema).
- `dockWindow`: `false` tira a opção "Os dois" dos Ajustes (saída de emergência se a segunda janela não funcionar no seu gerenciador de janelas). Sem a chave vale `true`; a variável `NOTCH_DOCKWINDOW=0` faz o mesmo só naquela abertura.

O host também grava ali `screen` (tela escolhida em "Outra tela") e `places` (posição do notch arrastado, por tela, em fração da tela). Para voltar tudo ao centro: menu do notch › "Voltar pro centro", ou apague essas duas chaves com o notch fechado.

### Modo Dock e reserva de espaço

Ajustes › Modo › Dock. Com "Reservar espaço" ligado (Completo e Neko lembram cada um), as janelas maximizadas param acima do dock; desligado, o dock fica por cima dos apps:

- **i3 4.22 ou mais novo:** o notch muda o `gaps bottom` de **todas** as áreas de trabalho (de todas as telas) pelo IPC e devolve o valor de antes ao fechar ou sair do Modo Dock. Se o notch cair com a reserva ligada, o valor de antes fica em `i3-gaps.json` na pasta de dados e volta na próxima abertura (ou `i3-msg gaps bottom all set 0`).
- **i3 mais antigo:** uma janela invisível do tipo dock com a altura da reserva na base da tela do notch (o i3 abre a faixa como faria com uma barra).
- **Cinnamon e outros:** `_NET_WM_STRUT_PARTIAL` na janela do notch, somada ao painel que estiver embaixo (o dock para acima dele). Só funciona se a tela do notch encostar na base da área total das telas (monitor mais baixo, ou alinhado pela base); senão o log avisa e não reserva.

No i3 o clique no app que está na frente não minimiza (o i3 não minimiza janelas): só foca. A polybar/i3bar embaixo continua onde está; o dock fica por cima dela, e a área útil dela não é descontada no i3 (que não publica `_NET_WORKAREA`).

### Outros desktops (fora do i3)

Cinnamon, Xfce, KDE, GNOME, MATE e Openbox, sempre em X11. O notch se ajusta sozinho:

- **Painel do sistema ou outro dock (Plank...):** o notch abre logo abaixo do que estiver no topo e o dock para acima do que estiver embaixo; se ele nascer, sumir ou mudar de tamanho, os dois acompanham. Com o Plank na base reservando espaço, os dois docks ficam empilhados: feche um (Ajustes › Aparência › Modo avisa quando há outro dock aberto; o notch nunca encerra o outro). No Cinnamon e no GNOME o painel não tem janela própria: se ele mudar ou aparecer com o dock já reservando espaço, vá ao Modo Notch e volte ao Dock para o notch medir de novo.
- **Bloquear e Sair:** cada desktop usa o próprio comando (tabela "Do que cada parte precisa"). Num gerenciador de janelas que o notch não conhece, e no LXQt e LXDE, "Sair da sessão" não faz nada (só uma linha no log).
- **Gerenciador de janelas desconhecido:** se ele não informa as janelas abertas, o Modo Dock e "Os dois" somem dos Ajustes, e um Dock já salvo abre como Notch; se ele não reserva espaço, some "Reservar espaço". O log diz `Limites do desktop: ...` ou `Reserva: o gerenciador de janelas não aceitou`.

### Os dois (notch e dock ao mesmo tempo)

Ajustes › Modo › Os dois. O notch fica no topo e o dock numa segunda janela, parada no centro da base da tela do notch (só o notch arrasta); a reserva de espaço segue o dock. A segunda janela nasce de um `window.open` da própria página (o mesmo programa, a mesma interface) e recebe o mesmo tratamento da principal: sem foco no clique, recorte pelo SHAPE, sticky no i3 e some com tela cheia. Se ela não abrir em 5 s, o notch volta para o Modo Notch só na memória (o `config.json` guarda "Os dois"). Sem conexão com o X, ou com `linux.dockWindow: false`, a opção não aparece.

## O que conferir depois de instalar

1. O notch aparece no topo, no centro da tela principal, em **todas** as áreas de trabalho.
2. Clicar na polybar fora do notch funciona (o clique atravessa a janela).
3. Clicar no notch **não rouba o foco** do terminal/editor (a digitação continua onde estava).
4. Num projeto aberto no VS Code, rodar o Claude Code: o notch mostra a sessão; pedir uma permissão mostra o cartão e o Permitir/Negar chega ao Claude.
5. Tocar algo no Spotify ou no navegador: aparece no Agora, com capa; pausar e pular pelo notch funcionam.
6. Aba Note: volume, mudo e brilho mudam de verdade; bateria e CPU/RAM aparecem. Tela de Som troca a saída (fone ↔ alto-falante).
7. Tela de Rede: lista as redes por perto; entrar numa rede nova com senha (senha errada mostra o erro e não deixa conexão sobrando). Tela de Bluetooth: conectar e desconectar o fone.
8. Modo Dock (Ajustes › Modo): o dock aparece na base com os apps abertos; clicar num app foca a janela (Cinnamon: clicar de novo minimiza); botão direito fixa; com "Reservar espaço" ligado (Completo e Neko lembram cada um), maximizar uma janela deixa o dock livre embaixo. Voltar ao Modo Notch devolve o espaço.
9. Vídeo em tela cheia (F11 ou o botão do player) na tela do notch: o notch some e volta ao sair. Janela só maximizada não esconde.
10. Arrastar o notch fechado pelo topo e soltar mais para baixo (vira ilha); menu › "Voltar pro centro". Com dois monitores: menu › "Outra tela". Com o app em outro monitor, clicar na engrenagem não leva o mouse junto (o notch devolve o foco e recoloca o ponteiro; o log mostra `ponteiro: voltou para ...` quando precisou).
11. Modo Jogo (aba Note): liga e desliga; o arquivo `modo-jogo.ativo` aparece e some na pasta de dados.
12. Se algo falhar: `notch2/linux/notch.sh --diagnostico` imprime, só lendo (sem abrir janela, sem token, e-mail, projeto, título de janela, seu usuário ou o nome da máquina), o que o notch enxerga: sistema, desktop (sessão, gerenciador de janelas, telas, outros docks, painéis e a janela do notch, com os problemas achados), se o notch está rodando, hooks do Claude Code (e se o `hook.js` apontado existe), status line, sessões, uso do limite (de onde vem e de quando é) e as últimas linhas do log (as que podem ter dado pessoal são omitidas). É o texto para colar numa conversa. O log completo fica em `~/.local/state/gustavo-notch/notch-linux.log`: a linha do WM diz se achou compositor, a do som mostra a placa de brilho e a GPU, e a `Claude:` resume hooks, status line e cache de uso.

### Do que cada parte precisa

Tudo pelo D-Bus ou por programa que o Mint já tem; nada roda como root.

| Parte | Usa | Se faltar |
| :--- | :--- | :--- |
| Mídia | MPRIS no D-Bus da sessão (`playerctld` é ignorado para não duplicar) | cartão vazio |
| Volume, saídas, apps | `pactl` (PipeWire/Pulse); sem ele, `wpctl` | volume some |
| Brilho | `/sys/class/backlight` + logind `SetBrightness`; sem logind, `brightnessctl` | brilho some (desktop/monitor externo) |
| Wi-Fi e cabo | NetworkManager (D-Bus do sistema); ping pelo `ping` | Rede vazia |
| VPNs | NetworkManager (D-Bus do sistema: conexões `vpn` e `wireguard`, só nome e estado) e túneis `wg*`/`tun*`/`tap*`/`ppp*`/`ipsec*` fora dele; senha/OTP pelo agente de segredos do sistema (nm-applet) | lista de VPNs vazia ("Nenhuma VPN neste computador."); sem NetworkManager a lista some |
| Bluetooth | BlueZ (D-Bus do sistema); rádio travado: `rfkill unblock bluetooth` | Bluetooth some |
| Bateria e acessórios | UPower | bateria some |
| GPU NVIDIA | `nvidia-smi` (só com a placa acordada: não acorda a GPU dormindo) | GPU some |
| Bloquear | i3: `i3lock -c 000000`; Cinnamon: `cinnamon-screensaver-command --lock`; Xfce: `xflock4`; MATE: `mate-screensaver-command --lock`; nos outros, ou sem esses, `loginctl lock-session` | nada acontece se não houver um bloqueador ouvindo o `loginctl` (ex.: `xss-lock` no Openbox) |
| Sair da sessão | i3: `i3-msg exit`; Cinnamon: `cinnamon-session-quit`; GNOME: `gnome-session-quit`; Xfce: `xfce4-session-logout --logout`; MATE: `mate-session-save --logout`; KDE: `org.kde.Shutdown` no D-Bus (`dbus-send` ou `gdbus`); Openbox: `openbox --exit` | só uma linha no log; nunca à força |
| Print | `gnome-screenshot -i`, `flameshot gui`, `xfce4-screenshooter`, `spectacle -r` ou `ksnip` (o 1º que existir; dá para escolher outro, ver abaixo) | |
| Dock e aba Apps | janelas por EWMH (`_NET_CLIENT_LIST_STACKING`, `WM_CLASS`, `_NET_WM_ICON`); apps pelos `.desktop` (`~/.local/share/applications`, `/usr/share/applications`, flatpak) e ícones do tema `hicolor`/`pixmaps`; abre com `gtk-launch` (sem ele, o `Exec` do `.desktop`) | app sem `.desktop` aparece pelo nome da classe e não dá para fixar nem abrir outra |
| Reserva no i3 | i3 ≥ 4.22 (`gaps`) ou janela-fantasma | |
| Uso do Claude | `~/.claude.json` (só `cachedUsageUtilization`) e a status line (`notch/claude/instalar-statusline.js`, pelo botão dos Ajustes) | uso some |

**App de Config., Tarefas e Captura:** no lápis da aba Controle, o selo "app" de cada um dos três botões escolhe outro programa em vez do 1º que existir. A lista tem os apps dos `.desktop` e os "Programas conhecidos" que estão no PATH (ex.: `flameshot gui`, `spectacle -r`, `plasma-systemmonitor`; só uma lista fixa, nada de comando livre).
Quem não tem `.desktop` (ou não aparece na lista) cria um em `~/.local/share/applications` (`Name=`, `Exec=`, `Type=Application`) e ele passa a aparecer na lista. A escolha fica em `config.json` › `notch` › `buttonApps`.
Se o programa escolhido sumiu, o notch avisa no título do grupo ("<nome> não foi achado · abri o padrão") e abre o padrão.

Com o notch fechado nada é consultado em ciclo (a tela cheia vem por evento do X; o Modo Jogo confere o arquivo a cada 15 s, além do aviso da pasta): mídia, Bluetooth, fila, uso e agentes chegam por sinal do D-Bus ou por mudança de arquivo. Volume, rede e o resto da aba Note só são lidos com o painel aberto (o item CPU/RAM do notch fechado, se ligado nos Ajustes, lê a cada 3 s).

## Desenvolver

Para mexer no código, use o clone do repositório (o pacote não tem testes nem fontes de desenvolvimento). Precisa de Node 22+; o `instalar.sh` do clone compila a interface, instala o Electron (`npm ci` + download conferido por SHA256) e os hooks, e liga o início automático apontando para o clone (o `notch.sh` do clone usa o `node_modules/electron`):

```sh
git clone https://github.com/GustavoSatig/win-notch-gs.git ~/note-setup
~/note-setup/notch2/linux/instalar.sh
```

Se instalar o clone e depois o pacote (ou o contrário), o último a instalar fica com os atalhos e os hooks. Testes e checagem:

```sh
cd notch2/linux
npm ci
npm run check   # tsc (checkJs)
npm test        # node --test, sem Electron
```

No Windows dá para rodar `check` e `test` sem baixar o Electron: `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`. Os testes cobrem as partes puras (geometria, config, hooks do WM, quadros do i3, Claude, mídia, som, rede, Bluetooth, fila, uso, agentes; na L3: ícone ARGB, `.desktop`, dock, strut e `gaps` com um i3 falso, `_NET_WM_STATE`, telas, posição e arrasto, Modo Jogo) com um D-Bus em memória (`testes/fakes/memory-bus.js`); a janela de verdade só roda no X11.

Teste com D-Bus de verdade sem mexer no sistema (ex.: WSL): um `dbus-daemon --session` e outro com `testes/fakes/barramento.conf` (exporte `DBUS_SYSTEM_BUS_ADDRESS`), e neles `testes/fakes/mpris-falso.js <capa.png>` e `testes/fakes/sistema-falso.js` (NetworkManager, UPower, BlueZ e logind falsos). `testes/fakes/pactl` faz o papel do `pactl` (ponha a pasta no `PATH`). Variáveis só de teste: `NOTCH_BACKLIGHT_DIR` (pasta no lugar de `/sys/class/backlight`), `NOTCH_CLAUDE_JSON` e `NOTCH_CLAUDE_SETTINGS` (no lugar de `~/.claude.json` e `~/.claude/settings.json`), `NOTCH_FAKE_AUDIO` (estado do `pactl` falso), `NOTCH_APPARMOR_ARQ` (arquivo no lugar do `/proc` do AppArmor, no instalador).

Bateria por desktop: `testes/desktops/rodar.ps1 -Construir` (uma vez; baixa a imagem) e depois `rodar.ps1 -Wm todos` abrem o notch de verdade em containers, um por gerenciador de janelas (i3, Openbox, xfwm4, marco, mutter, muffin e kwin).
O que ainda falha de propósito está em `testes/desktops/esperado.json`; os testes dela sem container: `node --test testes/desktops/desktops.test.js`.

Teste do instalador (precisa de um Linux ou do WSL e de uma cópia do repositório como repositório git; usa pastas temporárias, `file://` e um Electron falso): `bash notch2/linux/testes/instalar-linux.test.sh`. O pacote da release é montado por `notch2/linux/montar-pacote.sh`; o teste de fumaça do CI é `testes/pacote-linux.smoke.sh`.

Arquivos: `instalar-linux.sh` (o comando de instalar, atualizar e desinstalar do pacote), `install-info.js` (pacote ou clone e o atualizar do Sobre), `montar-pacote.sh` (monta o pacote da release), `main.js` (roteador e ciclo de vida), `window.js` (janela, foco, recorte), `pointer.js` (devolve o foco sem o ponteiro saltar de monitor), `diagnostico.js` (`notch.sh --diagnostico`), `diag-desktop.js` (a parte do desktop no diagnóstico), `geometry.js`, `wm/` (X11 e i3), `claude.js`, `settings.js`, `capabilities.js`, `focus.js`, `sound.js`, `preload.js`, `opaque.css`, `dbus.js` (D-Bus), `media.js` (MPRIS), `audio.js` (pactl/wpctl), `brightness.js`, `system.js` (CPU, RAM, GPU, bateria, acessórios), `network.js` (NetworkManager), `vpn.js` (VPNs), `bluetooth.js` (BlueZ), `launch.js` (atalhos), `device.js` (aba Note), `queue.js` (fila), `usage.js` (limite de uso), `agents.js`, `placement.js` (lugar da janela, telas, arrastar), `drag.js` e `screens.js` (contas), `dock.js` (dock e aba Apps), `windows.js` (janelas pelo X), `apps.js` (`.desktop`), `reserve.js` (espaço na base), `panels.js` (painéis e docks de outros programas, fora do i3), `fullscreen.js` (tela cheia), `game.js` (Modo Jogo), `tools/spike-janela.js` (teste manual da janela).
