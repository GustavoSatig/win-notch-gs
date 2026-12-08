# Notch 2.0 para Windows

Um "notch" no topo da tela do Windows (ou um dock na base), feito em PowerShell + WebView2, com um gatinho (o Neko) que mostra o que está acontecendo.

- **Claude Code:** sessões trabalhando, perguntas e pedidos de permissão respondidos pelo notch, fila de mensagens, agentes e o limite de uso (inclusive como barra na borda).
- **Mídia e agenda:** música tocando com capa e controles, relógio e agenda.
- **Note:** brilho, volume, Wi-Fi, Bluetooth, bateria, CPU/RAM/GPU, Docker.
- **Modos:** Notch (faixa ou só o Neko no topo) e Dock (barra de apps na base, com reserva de espaço e bandeja).
- **Estilo:** temas, fundo, borda e brilho; Neko com 5 bichos, enfeites e gestos; pacotes de bichos em JSON.
- **Modo Jogo:** some em tela cheia e mostra o FPS (opcional).

Tudo roda no seu usuário, **sem admin** e sem exe próprio (o Smart App Control continua ligado). Seus dados ficam em `%LOCALAPPDATA%\gustavo-notch`.

## Instalar
1. Clone o repositório:
   ```powershell
   git clone https://github.com/GustavoSatig/win-notch-gs.git
   ```
   Sem git: baixe o "Source code (zip)" da [última release](https://github.com/GustavoSatig/win-notch-gs/releases/latest) e extraia.
2. Dois cliques no **`Notch.cmd`** (na raiz) e escolha **1 Instalar ou atualizar**.
3. O notch abre sozinho e passa a iniciar com o Windows.

**Requisitos:** Windows 10 ou 11 (64 bits) e WebView2 Runtime (já vem no Windows 11). **Node.js 20.19+** é opcional: com ele a interface é compilada na máquina e a integração com o Claude Code é instalada; sem ele, o instalador baixa a interface pronta da release (conferida por sha256) e deixa a integração do Claude desligada.

Guia completo, menu do `Notch.cmd`, verificação e desinstalação: [`notch2/INSTALAR.md`](notch2/INSTALAR.md).

## Atualizar
- `Notch.cmd` → **1** de novo (puxa do GitHub com `git pull --ff-only`, recompila o que mudou e reabre o notch), ou
- no próprio notch: Ajustes › Sobre › **Puxar do GitHub**.

## Linux
Há um host experimental para Linux (X11: Cinnamon e i3) em [`notch2/linux`](notch2/linux/LEIAME.md).

## Limitações conhecidas
- Sem Node não há integração com o Claude Code.
- O FPS do Modo Jogo pede permissão de log de desempenho (`scripts/fps-permissao.ps1`, opcional).
- Recursos da Avell (perfis de energia) só aparecem com o app da Avell instalado.

## O resto deste repositório
Este repo também guarda o setup pessoal do notebook do autor (`PLAN.md`, `LOG.md`, `CLAUDE.md`, `scripts/`, `configs/`). **Não rode as fases do `PLAN.md` nem os scripts de sistema em outra máquina**: eles foram feitos para um note específico.

## Licença
[MIT](LICENSE).
