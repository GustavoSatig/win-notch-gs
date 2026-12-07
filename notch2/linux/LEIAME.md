# Notch 2.0 no Linux (host Electron)

Mesma interface do Windows (`notch2/ui/dist`) numa janela do Electron, no topo da tela principal. Alvo: Linux Mint com **i3** em X11. Contrato: `notch2/CONTRATOS.md` seção 8. Plano: `docs/planos/fase-linux.md`.

**Fase L1 (esqueleto):** janela, foco, `config.json`, Claude Code (sessões, pedidos de permissão, resposta, som, foco no VS Code) e os ajustes. Mídia, volume, brilho, rede, Bluetooth, apps e fila ainda não existem (L2); a interface mostra cartões vazios e ainda tem controles de Windows (Wi-Fi, Bluetooth, Modo Jogo, Modo Avell, aba Teclado).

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
5. Se algo falhar: `tail -f ~/.local/state/gustavo-notch/notch-linux.log` (a primeira linha diz o WM e se achou compositor).

## Desenvolver

```sh
cd notch2/linux
npm ci
npm run check   # tsc (checkJs)
npm test        # node --test, sem Electron
```

No Windows dá para rodar `check` e `test` sem baixar o Electron: `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`. Os testes cobrem as partes puras (geometria, config, hooks do WM, quadros do i3, Claude); a janela de verdade só roda no X11.

Arquivos: `main.js` (roteador e ciclo de vida), `window.js` (janela, foco, recorte), `geometry.js`, `wm/` (X11 e i3), `claude.js`, `settings.js`, `capabilities.js`, `focus.js`, `sound.js`, `preload.js`, `opaque.css`, `tools/spike-janela.js` (teste manual da janela).
