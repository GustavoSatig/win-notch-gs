# Notch 2.0 no Linux (host Electron)

Mesma interface do Windows (`notch2/ui/dist`) numa janela do Electron, no topo da tela (ou na base, no Modo Dock). Alvo: Linux Mint com **i3** em X11. Contrato: `notch2/CONTRATOS.md` seção 8. Plano: `docs/planos/fase-linux.md`.

**Fase L1 (esqueleto):** janela, foco, `config.json`, Claude Code (sessões, pedidos de permissão, resposta, som, foco no VS Code) e os ajustes.

**Fase L2 (sistema e Claude completo):** mídia (MPRIS: Spotify, navegador, VLC…), aba Note (volume, brilho, Wi-Fi, Bluetooth, bateria, CPU/RAM/GPU, acessórios), telas de Som, Rede (entrar em rede com senha) e Bluetooth (conectar e desconectar), atalhos (configurações, monitor do sistema, print, bloquear), fila do Claude, limite de uso e agentes. Fora do Linux: Agenda, Docker, Modo Avell, layout de teclado e teste de microfone.

**Fase L3 (dock, janelas, tela cheia, Modo Jogo):** Modo Dock (o notch vira barra de tarefas na base, com apps fixados e abertos, janelas agrupadas por app e status de rede, som e bateria), reserva de espaço na base (janela maximizada para acima do dock), aba Apps (apps dos `.desktop`, fixados e janelas abertas), arrastar o notch no topo ou soltar como ilha, "Outra tela" com dois monitores, o notch some com vídeo/jogo em tela cheia na tela dele (maximizada não conta) e Modo Jogo simples (só o arquivo `modo-jogo.ativo`: não fecha apps nem mede FPS).

## Instalar (sem root)

Precisa de Node 22+ e de um X11 (i3 ou Cinnamon). Wayland não funciona. Não precisa de `git` nem de root.

```sh
mkdir -p ~/note-setup
curl -L https://github.com/GustavoSatig/win-notch-gs/archive/refs/heads/main.tar.gz | tar xz -C ~/note-setup --strip-components=1
~/note-setup/notch2/linux/instalar.sh
```

O `instalar.sh` compila a interface, instala o Electron (`npm ci` + download conferido por SHA256), instala os hooks do Claude Code (`notch/claude/instalar-hooks.js`, com backup do `~/.claude/settings.json`) e cria o `.desktop` de início automático e o atalho "Notch (reabrir)". **Não edita** o config do i3 nem do picom: ele imprime as linhas.

No `~/.config/i3/config` (o i3 não lê `~/.config/autostart`):

```
exec --no-startup-id "/caminho/do/repo/notch2/linux/notch.sh"
```

Recarregue o i3 (`mod+Shift+r`). Com picom, para o notch não ganhar sombra nem animação, no `picom.conf`:

```
shadow-exclude = [ "class_g = 'notch-linux'" ];
fade-exclude = [ "class_g = 'notch-linux'" ];
```

## Atualizar

É o mesmo comando da instalação: extrai por cima da pasta e roda o instalador de novo. Para fixar uma versão, troque `refs/heads/main` por `refs/tags/vX.Y.Z`.

```sh
curl -L https://github.com/GustavoSatig/win-notch-gs/archive/refs/heads/main.tar.gz | tar xz -C ~/note-setup --strip-components=1
~/note-setup/notch2/linux/instalar.sh
~/note-setup/notch2/linux/notch.sh --reabrir
```

- **Nada seu se perde:** `config.json`, apps fixados, fila e conversas ficam em `~/.local/state/gustavo-notch/`, fora da pasta do programa, e o instalador não mexe neles. A linha do i3 e o `picom.conf` também não são tocados.
- O `instalar.sh` refaz os hooks do Claude Code (com backup do `settings.json` antes) e reescreve os dois `.desktop` com o mesmo conteúdo.
- Arquivo que você editou dentro da pasta do programa é sobrescrito; arquivo que sumiu numa versão nova continua lá, sem efeito.
- Depois de atualizar, `notch.sh --diagnostico` confere se tudo foi lido.

## Usar

| Comando | O que faz |
| :--- | :--- |
| `notch.sh` | abre o notch (se já houver um aberto, a segunda cópia sai) |
| `notch.sh --reabrir` | fecha o aberto e abre de novo (sem resposta em 15 s, encerra à força) |
| `notch.sh --dev` | usa a interface do `npm run dev` em `http://127.0.0.1:5173/` |
| `notch.sh --diagnostico` | não abre janela: imprime o que o notch enxerga (sistema, hooks, sessões, uso, log) para colar numa conversa |

Ajustes (engrenagem do notch) salvam na hora. Dados e log: `~/.local/state/gustavo-notch/` (`NOTCH_DATA_DIR` troca a pasta): `notch-linux.log`, `config.json`, `claude/`.

### `config.json`, chave `linux` (à mão; depois `notch.sh --reabrir`)

```json
{ "linux": { "offsetY": 32, "gpu": "auto" } }
```

- `offsetY`: pixels que descem o notch (padrão 0, de -100 a 400). Com 0 ele cobre a polybar; desça o tamanho da barra para ficar embaixo dela.
- `gpu`: `"off"` desliga a aceleração por GPU (se o driver de vídeo der problema).

O host também grava ali `screen` (tela escolhida em "Outra tela") e `places` (posição do notch arrastado, por tela, em fração da tela). Para voltar tudo ao centro: menu do notch › "Voltar pro centro", ou apague essas duas chaves com o notch fechado.

### Modo Dock e reserva de espaço

Ajustes › Modo › Dock. Com "Reservar espaço" ligado (Completo e Neko lembram cada um), as janelas maximizadas param acima do dock; desligado, o dock fica por cima dos apps:

- **i3 4.22 ou mais novo:** o notch muda o `gaps bottom` de **todas** as áreas de trabalho (de todas as telas) pelo IPC e devolve o valor de antes ao fechar ou sair do Modo Dock. Se o notch cair com a reserva ligada, o valor de antes fica em `i3-gaps.json` na pasta de dados e volta na próxima abertura (ou `i3-msg gaps bottom all set 0`).
- **i3 mais antigo:** uma janela invisível do tipo dock com a altura da reserva na base da tela do notch (o i3 abre a faixa como faria com uma barra).
- **Cinnamon e outros:** `_NET_WM_STRUT_PARTIAL` na janela do notch. Só funciona se a tela do notch encostar na base da área total das telas (monitor mais baixo, ou alinhado pela base); senão o log avisa e não reserva.

No i3 o clique no app que está na frente não minimiza (o i3 não minimiza janelas): só foca. A polybar/i3bar embaixo continua onde está; o dock fica por cima dela, e a área útil dela não é descontada no i3 (que não publica `_NET_WORKAREA`).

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
12. Se algo falhar: `notch2/linux/notch.sh --diagnostico` imprime, só lendo (sem abrir janela, sem token, e-mail ou caminho de projeto), o que o notch enxerga: sistema, se o notch está rodando, hooks do Claude Code (e se o `hook.js` apontado existe), status line, sessões, uso do limite (de onde vem e de quando é) e as últimas linhas do log. É o texto para colar numa conversa. O log completo fica em `~/.local/state/gustavo-notch/notch-linux.log`: a linha do WM diz se achou compositor, a do som mostra a placa de brilho e a GPU, e a `Claude:` resume hooks, status line e cache de uso.

### Do que cada parte precisa

Tudo pelo D-Bus ou por programa que o Mint já tem; nada roda como root.

| Parte | Usa | Se faltar |
| :--- | :--- | :--- |
| Mídia | MPRIS no D-Bus da sessão (`playerctld` é ignorado para não duplicar) | cartão vazio |
| Volume, saídas, apps | `pactl` (PipeWire/Pulse); sem ele, `wpctl` | volume some |
| Brilho | `/sys/class/backlight` + logind `SetBrightness`; sem logind, `brightnessctl` | brilho some (desktop/monitor externo) |
| Wi-Fi e cabo | NetworkManager (D-Bus do sistema); ping pelo `ping` | Rede vazia |
| Bluetooth | BlueZ (D-Bus do sistema); rádio travado: `rfkill unblock bluetooth` | Bluetooth some |
| Bateria e acessórios | UPower | bateria some |
| GPU NVIDIA | `nvidia-smi` (só com a placa acordada: não acorda a GPU dormindo) | GPU some |
| Bloquear | i3: `i3lock -c 000000`; senão `loginctl lock-session` | |
| Print | `gnome-screenshot -i`, `flameshot gui` ou `xfce4-screenshooter` | |
| Dock e aba Apps | janelas por EWMH (`_NET_CLIENT_LIST_STACKING`, `WM_CLASS`, `_NET_WM_ICON`); apps pelos `.desktop` (`~/.local/share/applications`, `/usr/share/applications`, flatpak) e ícones do tema `hicolor`/`pixmaps`; abre com `gtk-launch` (sem ele, o `Exec` do `.desktop`) | app sem `.desktop` aparece pelo nome da classe e não dá para fixar nem abrir outra |
| Reserva no i3 | i3 ≥ 4.22 (`gaps`) ou janela-fantasma | |
| Uso do Claude | `~/.claude.json` (só `cachedUsageUtilization`) e a status line (`notch/claude/instalar-statusline.js`, pelo botão dos Ajustes) | uso some |

Com o notch fechado nada é consultado em ciclo (a tela cheia vem por evento do X; o Modo Jogo confere o arquivo a cada 15 s, além do aviso da pasta): mídia, Bluetooth, fila, uso e agentes chegam por sinal do D-Bus ou por mudança de arquivo. Volume, rede e o resto da aba Note só são lidos com o painel aberto (o item CPU/RAM do notch fechado, se ligado nos Ajustes, lê a cada 3 s).

## Desenvolver

```sh
cd notch2/linux
npm ci
npm run check   # tsc (checkJs)
npm test        # node --test, sem Electron
```

No Windows dá para rodar `check` e `test` sem baixar o Electron: `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`. Os testes cobrem as partes puras (geometria, config, hooks do WM, quadros do i3, Claude, mídia, som, rede, Bluetooth, fila, uso, agentes; na L3: ícone ARGB, `.desktop`, dock, strut e `gaps` com um i3 falso, `_NET_WM_STATE`, telas, posição e arrasto, Modo Jogo) com um D-Bus em memória (`testes/fakes/memory-bus.js`); a janela de verdade só roda no X11.

Teste com D-Bus de verdade sem mexer no sistema (ex.: WSL): um `dbus-daemon --session` e outro com `testes/fakes/barramento.conf` (exporte `DBUS_SYSTEM_BUS_ADDRESS`), e neles `testes/fakes/mpris-falso.js <capa.png>` e `testes/fakes/sistema-falso.js` (NetworkManager, UPower, BlueZ e logind falsos). `testes/fakes/pactl` faz o papel do `pactl` (ponha a pasta no `PATH`). Variáveis só de teste: `NOTCH_BACKLIGHT_DIR` (pasta no lugar de `/sys/class/backlight`), `NOTCH_CLAUDE_JSON` e `NOTCH_CLAUDE_SETTINGS` (no lugar de `~/.claude.json` e `~/.claude/settings.json`), `NOTCH_FAKE_AUDIO` (estado do `pactl` falso).

Arquivos: `main.js` (roteador e ciclo de vida), `window.js` (janela, foco, recorte), `pointer.js` (devolve o foco sem o ponteiro saltar de monitor), `diagnostico.js` (`notch.sh --diagnostico`), `geometry.js`, `wm/` (X11 e i3), `claude.js`, `settings.js`, `capabilities.js`, `focus.js`, `sound.js`, `preload.js`, `opaque.css`, `dbus.js` (D-Bus), `media.js` (MPRIS), `audio.js` (pactl/wpctl), `brightness.js`, `system.js` (CPU, RAM, GPU, bateria, acessórios), `network.js` (NetworkManager), `bluetooth.js` (BlueZ), `launch.js` (atalhos), `device.js` (aba Note), `queue.js` (fila), `usage.js` (limite de uso), `agents.js`, `placement.js` (lugar da janela, telas, arrastar), `drag.js` e `screens.js` (contas), `dock.js` (dock e aba Apps), `windows.js` (janelas pelo X), `apps.js` (`.desktop`), `reserve.js` (espaço na base), `fullscreen.js` (tela cheia), `game.js` (Modo Jogo), `tools/spike-janela.js` (teste manual da janela).
