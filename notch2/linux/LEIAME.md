# Notch 2.0 no Linux (host Electron)

Mesma interface do Windows (`notch2/ui/dist`) numa janela do Electron, no topo da tela principal. Alvo: Linux Mint com **i3** em X11. Contrato: `notch2/CONTRATOS.md` seção 8. Plano: `docs/planos/fase-linux.md`.

**Fase L1 (esqueleto):** janela, foco, `config.json`, Claude Code (sessões, pedidos de permissão, resposta, som, foco no VS Code) e os ajustes.

**Fase L2 (sistema e Claude completo):** mídia (MPRIS: Spotify, navegador, VLC…), aba Note (volume, brilho, Wi-Fi, Bluetooth, bateria, CPU/RAM/GPU, acessórios), telas de Som, Rede (entrar em rede com senha) e Bluetooth (conectar e desconectar), atalhos (configurações, monitor do sistema, print, bloquear), fila do Claude, limite de uso e agentes. Fora do Linux: Agenda, Docker, Modo Jogo, Modo Avell, layout de teclado e teste de microfone.

## Instalar (sem root)

Precisa de Node 22+, `git` e um X11 com i3. Wayland não funciona.

```sh
git clone <repositório> ~/note-setup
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

## Usar

| Comando | O que faz |
| :--- | :--- |
| `notch.sh` | abre o notch (se já houver um aberto, a segunda cópia sai) |
| `notch.sh --reabrir` | fecha o aberto e abre de novo (sem resposta em 15 s, encerra à força) |
| `notch.sh --dev` | usa a interface do `npm run dev` em `http://127.0.0.1:5173/` |

Ajustes (engrenagem do notch) salvam na hora. Dados e log: `~/.local/state/gustavo-notch/` (`NOTCH_DATA_DIR` troca a pasta): `notch-linux.log`, `config.json`, `claude/`.

### `config.json`, chave `linux` (à mão; depois `notch.sh --reabrir`)

```json
{ "linux": { "offsetY": 32, "gpu": "auto" } }
```

- `offsetY`: pixels que descem o notch (padrão 0, de -100 a 400). Com 0 ele cobre a polybar; desça o tamanho da barra para ficar embaixo dela.
- `gpu`: `"off"` desliga a aceleração por GPU (se o driver de vídeo der problema).

## O que conferir depois de instalar

1. O notch aparece no topo, no centro da tela principal, em **todas** as áreas de trabalho.
2. Clicar na polybar fora do notch funciona (o clique atravessa a janela).
3. Clicar no notch **não rouba o foco** do terminal/editor (a digitação continua onde estava).
4. Num projeto aberto no VS Code, rodar o Claude Code: o notch mostra a sessão; pedir uma permissão mostra o cartão e o Permitir/Negar chega ao Claude.
5. Tocar algo no Spotify ou no navegador: aparece no Agora, com capa; pausar e pular pelo notch funcionam.
6. Aba Note: volume, mudo e brilho mudam de verdade; bateria e CPU/RAM aparecem. Tela de Som troca a saída (fone ↔ alto-falante).
7. Tela de Rede: lista as redes por perto; entrar numa rede nova com senha (senha errada mostra o erro e não deixa conexão sobrando). Tela de Bluetooth: conectar e desconectar o fone.
8. Se algo falhar: `tail -f ~/.local/state/gustavo-notch/notch-linux.log` (a primeira linha diz o WM e se achou compositor; a segunda, a ferramenta de som, a placa de brilho e a GPU).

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
| Uso do Claude | `~/.claude.json` (só `cachedUsageUtilization`) e a status line (`notch/claude/instalar-statusline.js`, pelo botão dos Ajustes) | uso some |

Com o notch fechado nada é consultado em ciclo: mídia, Bluetooth, fila, uso e agentes chegam por sinal do D-Bus ou por mudança de arquivo. Volume, rede e o resto da aba Note só são lidos com o painel aberto (o item CPU/RAM do notch fechado, se ligado nos Ajustes, lê a cada 3 s).

## Desenvolver

```sh
cd notch2/linux
npm ci
npm run check   # tsc (checkJs)
npm test        # node --test, sem Electron
```

No Windows dá para rodar `check` e `test` sem baixar o Electron: `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`. Os testes cobrem as partes puras (geometria, config, hooks do WM, quadros do i3, Claude, mídia, som, rede, Bluetooth, fila, uso, agentes) com um D-Bus em memória (`testes/fakes/memory-bus.js`); a janela de verdade só roda no X11.

Teste com D-Bus de verdade sem mexer no sistema (ex.: WSL): um `dbus-daemon --session` e outro com `testes/fakes/barramento.conf` (exporte `DBUS_SYSTEM_BUS_ADDRESS`), e neles `testes/fakes/mpris-falso.js <capa.png>` e `testes/fakes/sistema-falso.js` (NetworkManager, UPower, BlueZ e logind falsos). `testes/fakes/pactl` faz o papel do `pactl` (ponha a pasta no `PATH`). Variáveis só de teste: `NOTCH_BACKLIGHT_DIR` (pasta no lugar de `/sys/class/backlight`), `NOTCH_CLAUDE_JSON` e `NOTCH_CLAUDE_SETTINGS` (no lugar de `~/.claude.json` e `~/.claude/settings.json`), `NOTCH_FAKE_AUDIO` (estado do `pactl` falso).

Arquivos: `main.js` (roteador e ciclo de vida), `window.js` (janela, foco, recorte), `geometry.js`, `wm/` (X11 e i3), `claude.js`, `settings.js`, `capabilities.js`, `focus.js`, `sound.js`, `preload.js`, `opaque.css`, `dbus.js` (D-Bus), `media.js` (MPRIS), `audio.js` (pactl/wpctl), `brightness.js`, `system.js` (CPU, RAM, GPU, bateria, acessórios), `network.js` (NetworkManager), `bluetooth.js` (BlueZ), `launch.js` (atalhos), `device.js` (aba Note), `queue.js` (fila), `usage.js` (limite de uso), `agents.js`, `tools/spike-janela.js` (teste manual da janela).
