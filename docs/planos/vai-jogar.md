# Jogo › Cartão "Vai jogar?"

**Estado:** plano fechado em 27/12/2026 com o ok do Gustavo. Fase única, tamanho M. Executora: `Hub - notch #152`. `PREVIEW_SLOT=152`.

## 1. O que é
Quando a janela da FACEIT vem para a frente e o Modo Jogo está desligado, o notch mostra o cartão **"Vai jogar?"** com **[Ligar Modo Jogo]** e **×**. Nunca liga sozinho: a lista dele fecha o Claude e o VS Code, e ligar sem perguntar pode perder trabalho.

## 2. Decisões
1. **Gatilho = janela da FACEIT em primeiro plano**, não o processo abrir: a FACEIT inicia com o Windows (chave Run) e o cartão apareceria em toda inicialização. Processo do app: `FACEIT.exe`. `FACEIT-launcher`, `FACEIT-voice-nano`, `faceitclient` e `faceitservice` não contam (comparação exata, sem curinga). Steam não é gatilho: serve para muita coisa além de jogar.
2. **Uma vez por abertura da FACEIT.** Rearma só quando o processo `FACEIT.exe` some da lista em duas leituras seguidas. FACEIT que já estava na frente quando o notch abriu ou reiniciou não pergunta.
3. **Não pergunta com:** Modo Jogo ligado; `modo-jogo.ps1` ou `modo-normal.ps1` rodando (`Test-Running $script:gameProc`); anti-cheat aberto (`AnticheatOn`); `cs2` rodando; tela cheia (`Fullscreen`) ou jogo minimizado (`Parked`); interface não pronta; capacidade `gameMode` desligada; ajuste desligado. Pausa **não gasta** a vez: se passar com a FACEIT ainda na frente, pergunta.
4. **Fica 12 s**, a contagem para com o mouse em cima e segue ao sair (mínimo 1,5 s), como o cartão do print. Sem som. Não pega foco e não rouba o teclado.
5. **O cartão some** se alguma pausa do item 3 começar (`gameAsk` com `show: false`).
6. **O botão manda a mensagem que já existe:** `gameMode { on: true }`, a mesma do botão da aba Controle. Nenhum caminho novo para ligar o modo. Um clique liga; o texto avisa o que fecha.
7. **Texto:** título "Vai jogar?"; linha "O Modo Jogo fecha N apps" (N = `Get-GameKeyApps`, a mesma conta do Ctrl+Alt+J), "O Modo Jogo fecha 1 app" ou, com 0, "Deixa o PC pronto para o jogo".
8. **Ajuste:** Controle › Modo Jogo, linha "Perguntar ao abrir a FACEIT" (padrão ligado). Config `modoJogo › perguntarFaceit` (booleano; ausente = ligado). A coluna da direita já tem quatro linhas e tem de continuar sem rolar no tamanho M.
9. **Silêncio, foco e chamada:** segue a regra do cartão do print (responde a um gesto da pessoa).
10. **Celular:** nada vai (`skip`). **Linux:** não existe; sem a mensagem e sem o campo, a linha do ajuste some.

## 3. Segurança
- **Nenhum handle em processo de jogo, da FACEIT ou de anti-cheat.** Só `GetForegroundWindow` + `GetWindowThreadProcessId` (dá o pid) e o nome pelo snapshot do toolhelp, que o `StateWatch` já tira a cada 5 s. Proibido `Process.GetProcessById`, `OpenProcess` e `MainModule` neste caminho.
- Nenhum título de janela é lido, mandado ou registrado. Log: `Modo Jogo: perguntou (FACEIT na frente)`, uma linha por pergunta.
- Nada roda com mais frequência do que hoje: aproveita a leitura de 5 s. Sem timer novo no host.

## 4. Arquivos
| Arquivo | O que muda |
| :--- | :--- |
| `notch2/host/watchers.cs` | `StateWatch`: na mesma volta do snapshot, três leituras novas: `LauncherOn` (`faceit` na lista), `LauncherFront` (o pid da janela da frente é de um `faceit`) e `GameExeOn` (`cs2` na lista). Um snapshot só para tudo; `onChange` também dispara quando elas mudam. `ReadAnticheat` não pode mais sair no primeiro achado se isso esconder as outras |
| `notch2/host/game-ask.ps1` (novo) | Função pura `Step-GameAsk` (estado + leitura → `show`, `hide` ou nada), `Get-GameAskOn`, `Sync-GameAsk` (chamada do `onChange` do `StateWatch`). Cabeçalho "Usa / Expõe / Mensagens" como o `game-key.ps1` |
| `notch2/host/notch2.ps1` | Carrega o arquivo e chama `Sync-GameAsk` onde o `onChange` já é tratado |
| `notch2/host/game.ps1` | `perguntarFaceit` no `Send-GameConfig` (`askFaceit`) e no `Save-GameConfig` (ausente = mantém), no molde do `atalho` |
| `notch2/ui/src/contracts/messages.ts`, `notch2/CONTRATOS.md` | `{ type: 'gameAsk'; show: boolean; apps: number }` (host → interface); `askFaceit?: boolean` em `gameConfig` e `gameConfigSave` |
| `notch2/ui/src/lib/game-ask.ts`, `hooks/use-game-ask.ts`, `components/game-ask-card.tsx` (novos) | Validação e textos puros; a contagem reaproveita `createShotCountdown` com o tempo por parâmetro (padrão 8 s inalterado) |
| `lib/surface.ts`, `card-stack.ts`, `surface-owner.ts`, `notch-modes.ts`, `components/notch.tsx` | Cartão `gameAsk`, nos mesmos pontos em que o `screenshot` aparece, logo depois dele na prioridade. Rótulo na pilha: "Modo Jogo". Em `NO_AUTO_OPEN` e `SELF_CARDS` |
| `lib/remote.ts` | `gameAsk: 'skip'` |
| `lib/game-apps.ts`, `lib/device.ts`, `components/game-config.tsx`, `lib/settings-index.ts` (se o Modo Jogo já tiver entradas lá) | A linha do ajuste |

Visual: o mesmo do cartão do print (altura, botões redondos, ×), ícone `Gamepad2`, legível nos temas claro e escuro.

## 5. Testes
- **Host, `testes/modo-jogo-perguntar.test.ps1`:** `Step-GameAsk` com leituras falsas: pergunta uma vez; não repete ao ir e voltar; rearma só depois de sumir em duas leituras; já na frente ao iniciar não pergunta; cada pausa do §2.3 segura sem gastar a vez; pausa com o cartão na tela manda `show: false`; ajuste desligado. Config: ausente = ligado, ida e volta, salvar sem o campo mantém, campos desconhecidos preservados.
- **Host, já existentes:** `host-lint`, `cs-bundle.test.ps1`, `modo-jogo*.test.ps1` e os do atalho e do anti-cheat.
- **Interface, `tools/testes/vai-jogar.test.mjs`:** mensagem torta ignorada, textos com 0, 1 e N, prioridade contra permissão, reunião e print, nada no Modo Jogo, nada para o celular.
- **Cena `vai-jogar-*`:** notch, dock e "Os dois"; tema claro; pilha com outro aviso; clicar manda só `gameMode { on: true }`; × não manda nada; 12 s e mouse em cima; a tela do Modo Jogo com a linha nova sem rolar no M.
- **Proibido nos testes:** criar `modo-jogo.ativo`, rodar `modo-jogo.ps1` ou `modo-normal.ps1`, abrir a FACEIT, usar o `LOCALAPPDATA` de verdade.

## 6. Só o Gustavo testa
Abrir a FACEIT: o cartão aparece em até 5 s. Clicar em **×**, ir e voltar da FACEIT: não pergunta de novo. Fechar e abrir: pergunta. Ligar pelo cartão e jogar uma partida (com o trabalho salvo, porque fecha o Claude e o VS Code). Ligar o PC: não pergunta com a FACEIT na bandeja.

## 7. Fora desta fase
Ligar sem perguntar, desligar o Modo Jogo ao fechar o CS2, Steam e Gamers Club como gatilho, Linux e celular.
