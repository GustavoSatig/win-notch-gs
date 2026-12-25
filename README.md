# Notch 2.0 para Windows

Um "notch" no topo da tela do Windows (ou um dock na base), feito em PowerShell + WebView2, com um gatinho (o Neko) que mostra o que está acontecendo.

- **Claude Code:** sessões trabalhando, perguntas e pedidos de permissão respondidos pelo notch, fila de mensagens, agentes e o limite de uso (inclusive como barra na borda).
- **Mídia e agenda:** música tocando com capa e controles, relógio e agenda.
- **Note:** brilho, volume, Wi-Fi, Bluetooth, bateria, CPU/RAM/GPU, Docker.
- **Modos:** Notch (faixa ou só o Neko no topo), Dock (barra de apps na base, com reserva de espaço e bandeja) ou os dois ao mesmo tempo.
- **Estilo:** temas, fundo, borda e brilho; Neko com 5 bichos, enfeites e gestos; pacotes de bichos em JSON.
- **Modo Jogo:** some em tela cheia e mostra o FPS (opcional).

Tudo roda no seu usuário, **sem admin**, e o Smart App Control pode continuar ligado: o notch não tem exe próprio. Só o instalador de dois cliques é um exe, e ele não tem assinatura digital. Seus dados ficam em `%LOCALAPPDATA%\gustavo-notch`.

## Instalar

1. **Instalador:** baixe o `Instalar-Notch.exe` da [última release](https://github.com/GustavoSatig/win-notch-gs/releases/latest) e dê dois cliques. Como ele não tem assinatura, o Windows mostra "O Windows protegeu o computador": **Mais informações › Executar assim mesmo**. Com o Smart App Control ligado o exe é bloqueado: use o jeito 2. Num PC do trabalho, não contorne bloqueio nenhum sem falar com o TI.
2. **Um comando** (numa janela do cmd ou do PowerShell):

   ```
   powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar.ps1 | iex"
   ```
3. **Para desenvolver (clone):**

   ```powershell
   git clone https://github.com/GustavoSatig/win-notch-gs.git
   ```

   Depois dê dois cliques no **`Notch.cmd`** (na raiz) e escolha **1 Instalar ou atualizar**.

O notch abre sozinho e passa a iniciar com o Windows.

**Requisitos:** Windows 10 ou 11 (64 bits) e WebView2 Runtime (já vem no Windows 11). O **Node.js 20.19+** é opcional: sem ele o instalador usa a interface pronta da release, e a integração com o Claude Code precisa de Node (o instalador pelos jeitos 1 e 2 oferece uma versão portátil).

Guia completo, verificação e desinstalação: [`notch2/INSTALAR.md`](notch2/INSTALAR.md).

## Atualizar
No próprio notch: **Ajustes › Sobre › Atualizar**. Quem usa o clone roda o `Notch.cmd` → **1** (ou Ajustes › Sobre › **Puxar do GitHub**).

## Linux
Um comando, sem root e sem Node, numa sessão **X11** (Wayland não funciona):

```sh
curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh
```

A versão lançada (0.9.0) atende i3 e Cinnamon. A próxima traz outros desktops, já testados em containers com sete gerenciadores de janelas (i3, Openbox, Xfwm4, Marco, Mutter, Muffin e KWin), ainda não num desktop completo. Detalhes em [`notch2/linux/LEIAME.md`](notch2/linux/LEIAME.md).

## Limitações conhecidas
- Sem Node não há integração com o Claude Code.
- O FPS do Modo Jogo pede permissão de log de desempenho (`scripts/fps-permissao.ps1`, opcional).
- Recursos da Avell (perfis de energia) só aparecem com o app da Avell instalado.

## O resto deste repositório
O índice da documentação é [`docs/README.md`](docs/README.md). Este repo também guarda o setup pessoal do notebook do autor (`PLAN.md`, `LOG.md`, `CLAUDE.md`, `scripts/`, `configs/`). **Não rode as fases do `PLAN.md` nem os scripts de sistema em outra máquina**: eles foram feitos para um note específico.

## Licença
[MIT](LICENSE).
