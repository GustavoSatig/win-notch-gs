# NOTCH2.md — especificação do Notch 2.0

O que já existe está em [`docs/feito.md`](docs/feito.md), o que falta em [`docs/quadro.md`](docs/quadro.md) e o índice em [`docs/README.md`](docs/README.md). O status por fase, as ondas e as perguntas respondidas até dezembro de 2026 estão em [`docs/historico/notch2-status-dez-2026.md`](docs/historico/notch2-status-dez-2026.md).

## Objetivo
Um notch estilo Dynamic Island no topo da tela, **moderno, fluido e bonito**, que funciona como **central de controle do note**
e mostra o que importa: Claude Code, música, sistema, jogos. Leve o bastante para nunca atrapalhar FPS.

## Arquitetura
- **Janela:** PowerShell + WPF host transparente, sempre no topo, sem foco, cliques atravessam áreas vazias
- **Interface:** **WebView2** (SDK `Microsoft.Web.WebView2` do NuGet, DLLs assinadas) carregando um app **React + Vite** buildado (arquivos estáticos)
  - fundo transparente no WebView2 (`DefaultBackgroundColor` transparente)
  - animações, blur/vidro, gradientes
- **Ponte sistema ↔ interface:** PowerShell expõe ações (mídia, brilho, Avell, Claude etc.) via `postMessage`/`WebMessageReceived` em JSON; o contrato está em [`notch2/CONTRATOS.md`](notch2/CONTRATOS.md)
- **Módulos:** cada integração pode ser ligada ou desligada nos Ajustes
- **Configuração:** `%LOCALAPPDATA%\gustavo-notch\config.json` e a aba de Ajustes no próprio notch
- **Leveza:** meta menor que 1% de CPU parado e menor que 200 MB de RAM; nada atualiza com o notch fechado além do necessário; pausa total no Modo Jogo

## Módulos principais (prioridade)
1. **Claude Code:** sessões, estado, resumo, aviso e permissão respondida pelo notch
2. **Mídia:** Spotify e navegador, capa e controles; ícone do app quando não há capa (nada de letra)
3. **Controles do note:** modos Avell (Office/Game/Turbo), brilho, volume, Wi-Fi, Bluetooth, Modo Jogo
4. **Sistema:** CPU, RAM, GPU, temperatura, bateria
5. **Configurações:** o que fechar no Modo Jogo, módulos ligados, aparência
6. Ideias futuras em [`docs/ideias-para-depois.md`](docs/ideias-para-depois.md)

## Visual
- Gustavo quer: "pica e moderno", cor **não tão preta**, **borda bonita**, notch **pequeno e calmo** fechado, status rápido (música, Claude)
- **Referência principal: TwoCode** (twocode.nl, vídeo em `Downloads\robo-demo.mp4`), "Dynamic Island" para Windows com mascote:
  - Fechado: pílula preta mínima colada no topo, só o mascote; **brilho da borda na cor do estado** (laranja trabalhando, verde pronto, azul parado)
  - Pedido de permissão: a pílula vira barra larga `Allow: git push origin main?` com botões Allow/Deny
  - Aberto: barra de ícones e grade de cards (Claude com projeto, ação atual, diff ao vivo e resumo; Spotify; timer de foco; relógio; configurações)
  - Mascote com humores que reage ao estado. O mascote deles (Robo) é personagem deles: o nosso é **próprio**
- Também citado: NotchiDex (gato em pixel art no notch)

## Como rodar
```powershell
cd notch2\ui; npm install; npm run build                                   # interface -> ui\dist
powershell -ExecutionPolicy Bypass -File notch2\host\baixar-webview2.ps1    # só na 1ª vez (DLLs -> host\lib)
conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch2\host\notch2.ps1   # sem janela de terminal
```
Desenvolvimento com recarga ao vivo: `npm run dev` em `notch2\ui` e o host com `-Dev` (e `-DevTools` para inspecionar).

## Notch antigo (v0.6)
`notch/notch.ps1` (PowerShell + WPF) não inicia mais; serve de referência de funcionalidade e das chamadas de sistema que já funcionavam.

## Roteiro e perguntas pendentes
O roteiro e o que está esperando o Gustavo ficam em [`docs/quadro.md`](docs/quadro.md).
