> **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
<!-- fim do cabeçalho -->

# Pesquisa: ferramentas parecidas e o que falta no nosso (22/12/2026)

> Pedido do Gustavo em 22/12. **Nada daqui é fase ainda: só entra quando ele escolher.** Conferido no código pela orquestradora: não existe `ExitPlanMode`, `permission_suggestions`, `SetThreadExecutionState` nem `RegisterHotKey` em `notch2/` e `notch/` (o último chega com o Microfone mudo).

O maior buraco está no cartão do Claude (planos, permissões, respostas escritas), não em visual ou mídia. Movimento, música, microfone, lembretes, avisos empilhados, "…" no dock e esconder sozinho já estão planejados.

## Ferramentas vistas
| Nome | Onde | O melhor dela | Link |
|---|---|---|---|
| NotchNook | macOS | agenda, espelho da câmera, widgets reposicionáveis | [análise](https://macsources.com/notchnook-mac-app-review/) |
| Boring Notch | macOS | música e HUDs no notch | [repo](https://github.com/TheBoredTeam/boring.notch) |
| Alcove | macOS | transições e gestos | [análise](https://macsources.com/alcove-for-mac-a-truly-native-looking-mac-app/) |
| DynamicLake | macOS | atividades ao vivo (downloads, timers) | [análise](https://thesweetbits.com/tools/dynamiclake-review/) |
| Atoll | macOS | gestos de dois dedos | [repo](https://github.com/Atoll-Labs/Atoll) |
| MediaMate | macOS | volume, brilho e música no notch | [site](https://wouter01.github.io/MediaMate) |
| Vibe Island | macOS | revisar plano e diff, aprovar por teclado | [página](https://vibeisland.app/claude-code/) |
| claude-notch | macOS | "sempre permitir", alerta em comando perigoso | [repo](https://github.com/rawsun007/claude-notch) |
| Notch Agent | macOS | responder à sessão pelo notch | [repo](https://github.com/FatBoy721/notch-agent) |
| windows-dynamic-island | Windows | API local de atividades, horário silencioso | [repo](https://github.com/HeyyCzer/windows-dynamic-island) |
| Islet | Windows | roda do mouse no notch, pop-up de Bluetooth | [repo](https://github.com/goprocker/Islet) |
| WhereMyTokens | Windows | histórico de uso e custo | [repo](https://github.com/jeongwookie/WhereMyTokens) |
| FluentFlyout | Windows | flyout de mídia, "a seguir" | [site](https://fluentflyout.com/) |
| YASB | Windows | 59 widgets de barra | [docs](https://docs.yasb.dev/latest/) |
| Zebar | Windows/macOS | barra montada em HTML | [repo](https://github.com/glzr-io/zebar) |
| Seelen UI | Windows | barra, dock e janelas lado a lado | [repo](https://github.com/eythaann/Seelen-UI) |
| Droptop Four | Windows | menus suspensos no topo | [org](https://github.com/Droptop-Four) |
| Nexus | Windows | dock com pilhas (pago) | [site](https://winstep.net/nexus.asp) |
| MyDockFinder | Windows | pilhas de pastas no dock | [Steam](https://store.steampowered.com/app/1787090/MyDockFinder/) |
| PowerToys Command Palette | Windows | dock com comandos fixados | [docs](https://learn.microsoft.com/windows/powertoys/command-palette/dock) |
| Raycast | macOS/Windows | trechos de texto, atalhos de link, janelas | [site](https://www.raycast.com/windows) |

## Ideias, da mais para a menos valiosa

1. **Revisar o plano do Claude no notch** (M). O plano formatado, com Aprovar ou Pedir mudança. De [Vibe Island](https://vibeisland.app/claude-code/). Toca hook e interface; host só se houver texto de volta.
   - Não temos: `ExitPlanMode` não aparece em `notch2/` nem em `notch/claude/`. Pelo código de `descreverPedido` (`notch/claude/hook.js:212`), sairia um JSON cortado em 200 caracteres (não testei).
   - Risco: há relatos de versões em que o "allow" do hook [foi ignorado](https://claudeissues.com/issue/74256-bug-permissionrequest-hook-allow-for-exitplanmode-is-ignored-since-v2-1-199-plan) para plano. Sondar antes.

2. **Aviso "o limite voltou"** (P). Cartão e som no reset, só se o limite tinha acabado. De [windows-dynamic-island](https://github.com/HeyyCzer/windows-dynamic-island). Ele já esperou a volta para abrir sessões (`docs/quadro.md`, 16/12). Só interface.
   - Não temos: `use-usage-alerts.ts` só avisa ao passar de um nível; o grep por "limite voltou/liberado" não achou nada.

3. **"Sempre permitir"** (P/M). Terceiro botão com a regra escrita, usando `permission_suggestions` ([docs](https://code.claude.com/docs/en/hooks)). Menos cliques em várias sessões. Toca hook, host (`Send-PermissionAnswer`) e interface.
   - Não temos: grep por `permission_suggestions|updatedPermissions` sem resultado.
   - Risco: aceitar só `addRules` (nunca `setMode`), de preferência na sessão. Conferir no Claude Desktop.

4. **Alerta em comando perigoso** (P). `rm -rf`, `push --force`, `reset --hard`: cartão vermelho e segurar para permitir. De [claude-notch](https://github.com/rawsun007/claude-notch). Só hook e interface; no celular, mesma marca.
   - Não temos: grep por `perigos|dangerous|force-push` sem nada ligado a permissão.
   - Risco: é aviso, não proteção; a lista nunca cobre tudo.

5. **Escrever ao Claude pelo cartão** (P/M). "Outra resposta" nas perguntas e motivo ao negar (o campo `message` do hook). De [claude-notch](https://github.com/rawsun007/claude-notch). Toca hook, host e interface.
   - Não temos: `hook.js:233` só aceita rótulos existentes; `:321` manda mensagem fixa. Se o Claude aceita resposta livre em `answers` pelo hook, não conferi.

6. **Atalho global para Permitir/Negar** (P/M). De [Vibe Island](https://vibeisland.app/claude-code/). Toca o host: `RegisterHotKey` só enquanto há pedido, solto em jogo e com anti-cheat, sem gancho.
   - Não temos: grep por `RegisterHotKey` em `notch2/` vazio (o plano do microfone o introduz; fazer depois).
   - Risco: aprovar sem ler. Exigir o cartão visível e não valer para comando perigoso.

7. **Print salvo vira cartão** (M). Mandar pro celular, abrir, copiar o caminho para colar no Claude. De [windows-dynamic-island](https://github.com/HeyyCzer/windows-dynamic-island). Toca o host: `FileSystemWatcher`, por evento. Não guarda arquivos, para não virar prateleira.
   - Não temos: grep por `Screenshots|Capturas de Tela` sem vigia.
   - Risco: print pode ter dado sensível; nada sai sozinho.

8. **Aviso vindo de script** (P/M). "Build terminou" pela API local (`notice.show`, texto curto). De [windows-dynamic-island](https://github.com/HeyyCzer/windows-dynamic-island). Toca o host.
   - Não temos: a lista branca de `notch2/host/api.ps1` não tem ação de aviso.
   - Risco: texto de fora; limitar tamanho, sem link nem comando, API continua desligada por padrão e sem porta.

9. **Não suspender enquanto o Claude trabalha** (P). Ideia do "lid awake" do [Islet](https://github.com/goprocker/Islet). Toca o host (`SetThreadExecutionState`, sem admin).
   - Não temos: grep por `SetThreadExecutionState|keepAwake` vazio.
   - Risco: sessão presa gasta bateria; prazo máximo. Antes, ver se o ajuste de manter acordado do Claude Desktop já resolve.

10. **Silêncio por 1 h ou durante o Foco** (P). De [Islet](https://github.com/goprocker/Islet). Só interface.
    - Não temos: há modo discreto em chamada e Modo Jogo, mas o grep por `Não incomodar|DoNotDisturb` veio vazio e não achei silêncio manual.

## Detalhes que valem copiar
- Roda do mouse sobre o notch fechado muda o volume ([Islet](https://github.com/goprocker/Islet)); hoje só no dock e nos sliders.
- Dois dedos na horizontal sobre a música troca de faixa ([Atoll](https://github.com/Atoll-Labs/Atoll)); encaixa na tela Música planejada.
- Teclas 1, 2, 3 escolhem a opção da pergunta ([Vibe Island](https://vibeisland.app/claude-code/)).
- Reabrir na última aba se voltar em poucos minutos ([windows-dynamic-island](https://github.com/HeyyCzer/windows-dynamic-island)); não conferi o que o nosso faz ao fechar.
- Ao sair do silêncio, mostrar só o último aviso (mesma fonte).
- Pop-up com bateria ao conectar o fone ([Islet](https://github.com/goprocker/Islet)); exige evento de dispositivo no host.

## Vi e não vale
- Prateleira, widgets, letra e histórico de cópias: recusados; nada visto muda o motivo.
- Espelhar o texto das notificações: privacidade; no windows-dynamic-island exige Modo de Desenvolvedor.
- Buscar texto na tela (OCR): pouco uso provável.
- GitHub Actions/PRs no notch: consulta periódica na rede o dia todo.
- Alerta de CPU alta: exige medir sempre.
- Custo em dólar: pouco útil com assinatura.
- Clima, hidratação, loja de plugins: fora do foco.
- Visualizador de várias bandas: exige capturar o áudio.
- Janelas lado a lado (Seelen): briga com o dock.

## Não confirmado
- Notchmeister: só achei uma descrição genérica.
- Alcove, DynamicLake, NotchNook e MediaMate: vêm de análises e agregadores, não dos sites oficiais.
- uBar é de macOS, não Windows.
- ModernFlyouts: só vi que o projeto existe, não abri.
- "Focus" do Raycast no Windows: sem descrição.
- Recursos tirados de READMEs são o que os autores declaram; não testei nada.
