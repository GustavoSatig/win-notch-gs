# Próximas melhorias do Notch 2.0 (proposta de 10/12/2026)

> **Estado (25/12/2026): parcial.** Vale sobre qualquer status abaixo. A ideia das abas do navegador virou o plano [abas do navegador](abas-do-navegador.md). Ver `docs/quadro.md`.

> **Status (16/12/2026): itens 2, 3 e 4 implementados** (selo com mapa manual, impressora OctoPrint e botão do meio com prévia no Modo Notch, em 10/12; ver `LOG.md` e `NOTCH2.md`). O **item 1** foi resolvido de outro jeito: a tarefa agendada de logon (11/12, `iniciar-com-windows.ps1 -Tarefa`). **Seguem pendentes** os itens 5 (abas do navegador, "não por ora"), 6 (log do uso com data) e 7 (testes do Linux sem o módulo `x11`): 6 e 7 estão no quadro como consertos de carona.
>
> Rascunho para o Gustavo escolher. Cada item só vira sessão `note-setup #N` (a partir da #29) quando ele pedir. Base: `main` em `a87e4ea`, F1 a F5 do Dock já na main.

## 1. O que já foi ajustado hoje
- **Teste `edgeLimit` (style.test.mjs):** falhava porque o texto da dica de leitura velha mudou em `26a14ba` ("pode estar desatualizado (leitura de N h atrás)") e o teste ficou com o texto antigo. Ajustei o teste, o código estava certo. Resultado: 155 de 155 passam.
- **Sessões #25 a #28** arquivadas (o conteúdo delas já está na main).
- **"Notch não abriu no boot de 10/12":** não é bug de abertura. O PC ligou às 07:49, você entrou no Windows às 08:01:16 e o notch abriu às 08:02:25 (v0.5.0, sem erro no `notch2.log`). Ele demora cerca de 1 minuto depois do login, que é o atraso normal do Windows com itens da pasta Inicializar. Vira o item 1 abaixo.
- **Linux, 8 suítes que falham aqui:** é só o módulo `x11` que não está instalado neste Windows (item 7).

## 2. Propostas, na ordem que eu recomendo

| # | Proposta | Tamanho | Host? | Precisa de você |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Notch abrir mais cedo depois do login | S | não | OK para mexer em 1 chave do registro |
| 2 | Selo de notificação para os apps que não casaram | S/M | sim (pouco) | testar WhatsApp, Spotify e Opera GX |
| 3 | Impressora 3D (OctoPrint) no notch | M | sim (módulo novo) | criar a chave de API |
| 4 | Botão do meio fecha a janela e prévia no Modo Notch | S/M | não | nada |
| 5 | Abas do navegador na prévia do dock | L | sim | escolher UI Automation ou extensão |
| 6 | Log com data quando a leitura é de outro dia | S | sim (1 linha) | nada |
| 7 | Testes do Linux pulam sozinhos sem o módulo `x11` | S | não | nada |

### 1. Notch abrir mais cedo depois do login (S)
- **Hoje:** o login foi às 08:01:16 e o notch começou a abrir às 08:02:15 (59 s), mais 10 s para ficar pronto.
- **Causa provável (não confirmada):** o Windows segura os itens da pasta Inicializar até o sistema "descansar". A chave `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Serialize\StartupDelayInMSec` não existe, então vale o padrão.
- **Plano:** criar a chave com valor `0` (só do usuário, sem admin, reversível apagando a chave), reiniciar uma vez e medir o tempo entre o `explorer.exe` e o "Iniciado" no log. Se não ajudar, desfaço e anoto no `LOG.md`.
- **Atenção:** vale para todos os itens da pasta Inicializar, não só o notch.
- **Aceite:** notch pronto em menos de 20 s depois do login.

### 2. Selo de notificação para os apps que não casaram (S/M)
- **Problema:** o id do app no banco do Windows é casado com o ícone do dock por heurística. WhatsApp, Spotify e Opera GX ainda não foram conferidos, e app fechado na bandeja sem ícone fixado não tem onde aparecer.
- **Plano:** (a) mapa manual `dock.notificacoesMapa` (id do banco → app do dock) em `config.json`; (b) em Ajustes › Modo, lista "Apps com notificação que não casaram" mostrando só o **nome do app e a contagem** (nunca texto de notificação), com botão "Associar a…".
- **Regras mantidas:** só leitura do `wpndatabase.db`, nunca selecionar `Payload`/`Tag`/`Group`, SQL barrado por teste.
- **Aceite:** WhatsApp ou Spotify com notificação pendente mostram selo no ícone certo.

### 3. Impressora 3D (OctoPrint) no notch (M, novo)
- **Por quê:** hoje você precisou de um print do Opera para saber que a Ender 3 V3 SE estava parada a 210 °C / 60 °C. Um aviso no notch resolve isso.
- **O que mostra:** estado (Operational, Printing, Paused, Error), % da impressão e tempo restante, temperaturas do bico e da mesa. Câmera ao vivo é opcional e fica para depois.
- **Avisos:** "Aquecida e parada há N min" (alvo acima de 0, sem impressão, mais de 15 min) e "Impressão terminou".
- **Ação:** botão "Esfriar tudo" (alvos para 0), só com clique seu e com confirmação.
- **Chave de API:** só você cria no OctoPrint (Configurações › API) e cola num arquivo local `%LOCALAPPDATA%\gustavo-notch\octoprint.json`, fora do repositório e nunca no log. Eu não peço nem uso a chave aqui no chat.
- **Rede:** `octoprint.local:5000` na LAN; fora de casa, o IP do Tailscale. Consulta a cada 60 s (a cada 5 s com o card aberto), com limite de tempo de 3 s, sem travar o host.
- **Contrato novo:** mensagem `printer` do host para a interface, capacidade `printer` (falsa no Linux na 1ª versão), interruptor em Ajustes.
- **Aceite:** com a impressora ligada o card mostra o estado real; deixando o bico aquecido sem imprimir, o aviso aparece.
- **Pergunta:** quer isso? Se sim, qual endereço usar quando estiver fora de casa?

### 4. Botão do meio e prévia no Modo Notch (S/M)
- Botão do meio no ícone abre uma nova janela (se o app permitir) e, na linha do cartão, fecha a janela direto.
- Prévia das janelas também no Modo Notch (topo), reaproveitando o cartão do dock. A parte difícil é a região clicável no topo, que hoje é recortada ao tamanho exato do que aparece.

### 5. Abas do navegador na prévia do dock (L)
- **Caminho A, UI Automation:** lê os títulos das abas do Opera GX/Chrome pela acessibilidade e ativa a aba clicada. Não precisa instalar nada, mas Chromium só expõe as abas depois que o Windows liga a acessibilidade e pode ser lento.
- **Caminho B, extensão do Opera:** mais confiável e dá o ícone da aba, mas é uma extensão a manter.
- **Privacidade:** título de aba é dado sensível. Só em memória, nunca em log, nunca em disco.
- **Recomendo A primeiro**, com teste de 1 h antes de decidir (como foi o S0 do DWM).

### 6. Log com data (S)
- "Uso: cache do Claude Code de 08:34" apareceu às 08:02 porque a leitura era de ontem; sem data parece erro. Mostrar `dd/MM HH:mm` quando não for de hoje (`notch2/host/usage.ps1:55`).

### 7. Testes do Linux sem o módulo `x11` (S)
- 8 suítes falham em máquinas sem o módulo (aqui, por exemplo). Fazer o runner pular essas com um aviso claro em vez de falhar, e documentar `npm ci` em `notch2/linux` no `LEIAME.md`.

## 3. Fora do plano (só você pode fechar)
- Testar: prévia, miniaturas (incluindo janela minimizada a 150% no note), selos, interruptor "Notificações no selo", partida completa de CS2 com o Modo Jogo.
- Linux do amigo: testar o ponteiro no i3 com dois monitores.
- Bateria do mouse 2.4 GHz: falta marca e modelo.
- v0.5.1 no ThinkPad (`NOTCH_SEM_NODE=1`) e a release v0.5.0 (plano pronto em `release-v0-5-0.md`, só quando você mandar).

## 4. Como executar
- Uma sessão por item, Opus com esforço alto, cada uma no próprio worktree. Os itens 2, 3, 5 e 6 mexem em `notch2/host` e rodam **uma de cada vez**. Os itens 1, 4 e 7 podem rodar junto de um deles.
- Ordem sugerida: **1 → 3 → 2 → 4**, depois 5 se você quiser as abas. Os itens 6 e 7 entram de carona.
- Cada fase: eu mostro o plano detalhado, a sessão implementa, eu junto e testo no notch real, você testa, um commit por fase.
