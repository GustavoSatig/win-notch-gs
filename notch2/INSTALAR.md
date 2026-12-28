# Instalar o Notch em outra máquina

Guia para o Claude Code (ou para quem for instalar) num note que **não** é o Avell A65 do Gustavo.
Exemplo: o ThinkPad do trabalho.

## Resumo
Dois caminhos. O primeiro é o recomendado para quem só quer usar o notch; o segundo é o de quem desenvolve (o Avell fica nele).

**A. Instalar sem clonar** (Windows 10 ou 11, 64 bits, sem admin). Três jeitos, do mais simples ao mais manual; todos instalam e atualizam ("nada a baixar" quando já está na última versão). Os jeitos 1 e 2 valem a partir da `v0.9.0`; o jeito 2 ainda não foi ensaiado num PC com Smart App Control:

1. **`Instalar-Notch.exe`** (anexo da release): baixe e dê dois cliques. Abre uma janela com **Instalar** (ou **Atualizar**, **Reinstalar**) e o andamento. Sem assinatura digital, o Windows mostra **"O Windows protegeu o computador"**: **Mais informações › Executar assim mesmo**. Com o **Smart App Control** ligado, o exe é bloqueado e não há botão para liberar: use o jeito 2 ou 3. Em PC de empresa o TI pode tirar o "Executar assim mesmo"; não contorne.
2. **A mesma janela, por uma linha** (para quando o Windows bloqueia o exe): **Win+R**, colar e Enter. Um console fica visível por trás da janela. Não abriu em 20 segundos? Olhe o console (internet ou antivírus). Se o antivírus barrar a linha, não contorne: use o jeito 3.

   ```
   powershell -nop -c "irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/janela.ps1|iex"
   ```

3. **Pelo console, sem janela:** cole numa janela do cmd ou do PowerShell (5.1 ou 7), ou no Win+R:

   ```
   powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar.ps1 | iex"
   ```

Detalhes da janela e do comando na seção "Instalado por pacote" abaixo.

**B. Clonar o repositório** (desenvolvimento):
1. Clone o repositório (`GustavoSatig/win-notch-gs`, público).
2. Dois cliques no **`Notch.cmd`** (na raiz) e escolha **1 Instalar ou atualizar**.
3. O notch abre sozinho no topo da tela. Rodar de novo só refaz o que mudou ("ok, nada a fazer").

Daqui até "Instalado por pacote" tudo descreve o caminho B (o clone).

## Leia antes
- Aqui só se instala o **Notch** (`notch2/` + hooks do Claude em `notch/claude/`).
- **Não** rode as fases do `PLAN.md` nem os scripts de `scripts/` que mexem no sistema. Eles foram feitos para o Avell:
  - `ajustes-note.ps1`, `bandeja-intel.ps1`, `celular*.ps1`, `avell-modo.ps1`.
- O `CLAUDE.md` da raiz descreve o Avell. Das regras dele, valem aqui:
  - não desinstalar nada;
  - instalar só com `winget install --id <id> -e`;
  - nunca abrir porta de entrada;
  - avisar antes de comando de admin;
  - `.ps1` com acento precisa de BOM UTF-8.
- Máquina da empresa: não contorne política do TI (AppLocker, WDAC, GPO, antivírus).
  - Se a verificação acusar bloqueio, pare e explique o que precisa ser liberado.
- Nada aqui pede admin.
  - Só o FPS de jogo pede (`scripts/fps-permissao.ps1`), e ele é opcional.
  - O `winget install` do Node pode pedir admin, mas só se você aceitar a oferta.

## Requisitos
- Windows 10 ou 11, 64 bits.
- Windows PowerShell 5.1 (já vem no Windows). O instalador roda nele mesmo se for chamado pelo `pwsh`.
- WebView2 Runtime: já vem no Windows 11. No 10: `winget install --id Microsoft.EdgeWebView2Runtime -e`.
- Internet, para:
  - as DLLs do WebView2 SDK (nuget.org), na versão fixada em `notch2/host/webview2-versao.txt`;
  - as dependências da interface (registry do npm), se houver Node;
  - a interface pronta (GitHub Releases), se **não** houver Node.
- **Node.js 20.19 ou mais novo** é opcional:
  - com Node: compila a interface na máquina e instala a integração com o Claude Code;
  - sem Node: o instalador explica e oferece `winget install --id OpenJS.NodeJS.LTS -e`; se você recusar, baixa a interface pronta e **deixa a integração do Claude desligada** (avisa);
  - **instalado por pacote** (o comando do caminho A): sem Node 20.19+ ele oferece o **Node.js portátil oficial**, sem admin e sem winget (veja "Node.js portátil" abaixo).

## O menu do `Notch.cmd`
```
1 Instalar ou atualizar (recomendado)
2 Só verificar
3 Devolver a barra do Windows
4 Desinstalar
0 Sair
```

O mesmo pelo terminal (sem menu):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\notch.ps1 -Acao Verificar    # só confere, não muda nada
powershell -ExecutionPolicy Bypass -File .\scripts\notch.ps1 -Acao Instalar     # instala ou atualiza
```

Opções: `-Sim` (não pergunta nada), `-SemClaude`, `-SemIniciar`, `-SemAbrir`, `-Pull` (Atualizar: puxa do GitHub sem perguntar), `-Simular` (devolver a barra: só mostra o que faria).
O `scripts\instalar-notch.ps1` continua funcionando: só repassa para o `notch.ps1`.

## O que o "Instalar ou atualizar" faz
Cada etapa diz "ok, nada a fazer" quando não há o que fazer.
1. Confere os requisitos (mostra um `[ok]`, `[aviso]` ou `[FALHA]` por item).
2. DLLs do WebView2 SDK em `notch2/host/lib`: baixa só se faltam ou se a versão mudou. A assinatura de cada DLL (Microsoft) é conferida.
3. Interface (React):
   - **com Node:** `npm ci` só se o `package-lock.json` mudou ou falta `node_modules`; `npm run build` só se `src`, `index.html`, `vite.config.ts`, `package.json` ou o lock mudaram ou falta `dist`;
   - **sem Node:** baixa `notch-ui-dist.zip` da última release do GitHub (pela API pública, sem token), **confere o sha256** e extrai em `notch2/ui/dist`. Se a pasta já tem essa release, não baixa de novo.
4. Hooks do Claude Code e status line: mostra o que falta e pergunta antes (`Instalar hooks? (S/n)` e `Instalar status line? Ela só funciona em sessões no terminal (S/n)`). Antes de gravar, faz backup do `~/.claude/settings.json`.
5. Atalhos (só do usuário):
   - Inicializar: **Notch** (abre com o Windows);
   - Menu Iniciar: **Notch** (abre ou reabre), **Notch - manutenção** (abre o `Notch.cmd`) e **Notch - devolver a barra**.
6. Grava `%LOCALAPPDATA%\gustavo-notch\instalacao.json` (versão, commit, pasta, Node, hooks).
7. Abre o notch fora do terminal (se já houver um aberto, ele fecha sozinho e o novo abre no lugar). Use `-SemAbrir` para pular.

Para conferir que funcionou:
- O notch aparece no topo da tela.
- `Notch.cmd` → **2 Só verificar**: tudo `[ok]`.
- O log fica em `%LOCALAPPDATA%\gustavo-notch\notch2.log`. A linha `Iniciado v…` deve aparecer sem erro depois dela.
- Numa sessão nova do Claude Code, o mascote reage. Hooks só valem em sessões abertas **depois** da instalação.

## Atualizar
- **Pelo notch:** Ajustes › Sobre:
  - **Recompilar e reabrir** refaz a interface (se o código mudou) e abre o notch de novo;
  - **Puxar do GitHub** faz `git pull --ff-only` e recompila (só com o repositório limpo e com upstream).
- **Pelo `Notch.cmd`:** opção 1. Se houver git, repositório limpo e upstream, mostra quantos commits chegaram e pergunta `git pull --ff-only? (S/n)`. Com `-Pull`, puxa sem perguntar.
- Atualizar não apaga config, agenda, fixados nem fila.
- Sem Node, a interface pronta é a da **última release**, que pode ser mais nova que o código clonado. O ideal é clonar na tag da release.

## O notch sumiu
Win, digite "Notch", Enter.
- Fechado pelo ⏻: o atalho abre o notch.
- Aberto mas sumido (processo vivo, nada na tela): o atalho pede para ele fechar e abre de novo.
  - Se ele não responder em 15 s, o atalho encerra o processo à força.
- Leva uns 10 s para aparecer.
- Também confira se ele não está no outro monitor (menu do botão direito → "Outra tela").

### A barra do Windows ficou escondida
Quando o notch esconde a barra ("Esconder a barra" nos Ajustes), ela volta ao fechar o notch.
Enquanto o notch esconde a barra, a janela dela também fica escondida: assim um app pedindo atenção (ex.: mensagem do Teams) não faz a barra subir. A tecla Win, Win+N, Win+A e Win+B continuam funcionando.
Se o notch cair, a barra continua escondida (nem encostando o mouse na borda ela aparece) até o vigia reabrir o notch ou devolver a barra.
- **Vigia:** com a barra escondida, o host inicia o `scripts/vigia.ps1` (um PowerShell a mais, uns 40 MB). A cada ~5 s ele confere se o notch está aberto. Se caiu sem ser fechado pelo menu, reabre. No máximo 3 reaberturas em 2 min; depois desiste e devolve a barra. Para sozinho se você fechar o notch pelo menu. Liga e desliga em Ajustes › Sobre. Log: `vigia.log`.
- **Devolver a barra na mão:** Menu Iniciar → **Notch - devolver a barra**, ou `Notch.cmd` → **3**. Aplica o estado salvo (`barra.json`) e apaga o arquivo.

## O que se adapta sozinho
| Recurso | Com | Sem |
| :--- | :--- | :--- |
| Modo de desempenho | App Avell Custom Control: Office / Balance / Turbo | Modo de energia do Windows: Eficiência / Equilíbrio / Turbo (o mesmo de Configurações → Energia) |
| GPU / VRAM | Driver da NVIDIA (`nvml.dll` assinado) ou `nvidia-smi` no PATH | As linhas somem |
| Atalho da Avell e "Avell em Turbo" no Modo Jogo | App da Avell | Somem |
| Bateria de acessórios | Razer (mouse e fone) e GameSir Nova (receptor); qualquer aparelho Bluetooth conectado que informa bateria ao Windows (fone, mouse, teclado); mouse USB genérico (receptor 2.4 GHz ou com fio) aparece só como "conectado" | Nada aparece |
| Bateria do note | Note com bateria | "sem bateria" |
| FPS | Permissão do `fps-permissao.ps1` (admin, opcional) | O notch funciona; só não mede FPS |
| Integração com o Claude Code | Node.js 20.19+ | Desligada (o notch abre, mas sem as sessões do Claude) |

Config, agenda, apps fixados e fila ficam em `%LOCALAPPDATA%\gustavo-notch\`, fora do repositório:
- `config.json`
- `agenda.json` / `agenda.ics`
- `apps.json`
- `fila.json`
- `instalacao.json`, `barra.json` (só enquanto a barra está escondida), `vigia.log`, `atualizar.log`, `notch2.log`

Uma máquina nova começa limpa.
- **Agenda**: o link secreto do Google Agenda se cola pelo próprio notch. Clique no relógio na aba Agora.
- **Modo Jogo**: por padrão não fecha nada. Configure na engrenagem do botão.

## Avisos dos seus scripts
Um script do PC pode mostrar um aviso no notch ("Build terminou"). Ligue antes a **API local** em Ajustes › Sobre (vem desligada).
Os exemplos usam a pasta da instalação por pacote. No clone, troque por `<repo>\notch2\api\notch-aviso.ps1`.

No PowerShell, um comando curto `aviso` (cole no arquivo do `$PROFILE`):
```powershell
function aviso { & "$env:LOCALAPPDATA\Programs\Notch\atual\notch2\api\notch-aviso.ps1" @args }
```
```powershell
npm run build; if ($?) { aviso 'Build terminou' -Tipo ok } else { aviso 'Build falhou' -Tipo erro }
```
No `package.json`:
```json
"postbuild": "powershell -NoProfile -ExecutionPolicy Bypass -File \"%LOCALAPPDATA%\\Programs\\Notch\\atual\\notch2\\api\\notch-aviso.ps1\" \"Build terminou\" -Tipo ok -Origem npm"
```
No Git Bash ou em `.git/hooks/post-merge` (o `&` do fim não segura o git):
```bash
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$LOCALAPPDATA/Programs/Notch/atual/notch2/api/notch-aviso.ps1" "Merge terminou" "$(git log -1 --format=%s)" -Origem git &
```
- Título até 60 caracteres e texto até 160, só texto (endereço não vira link). `-Tipo`: `ok`, `erro` ou `info`.
- Todo aviso fica no sino. Em jogo, chamada, silêncio ou Modo fino ele vai só para o sino, sem cartão nem som.
- No máximo 6 por minuto.
- O comando sai sempre com 0, mesmo com o notch fechado: não quebra o build. Para o script saber se avisou, use `-Estrito` (0 = avisou, 1 = recusado, 2 = sem resposta).

## Instalado por pacote (o caminho A)
A release do GitHub traz o `notch-windows.zip` (host, scripts, interface pronta, DLLs do WebView2 assinadas pela Microsoft e os hooks), o `instalar.ps1` e a janela (`Instalar-Notch.exe` e `janela.ps1`). O comando do jeito 3 baixa o `instalar.ps1` e roda; ele não grava arquivo nenhum no disco antes de conferir o pacote.

### A janela de instalação (jeitos 1 e 2)
A janela **não instala nada sozinha**: ela roda o mesmo `instalar.ps1` (o da própria release, embutido no exe e no `janela.ps1`) com `-Sim` e mostra o andamento. Baixar, conferir sha256, trocar de versão, hooks e atalhos são os mesmos do comando; o texto de cada passo está logo abaixo. Quatro telas:
1. **Instalar** (ou **Atualizar**, **Reinstalar**, **Instalar e trocar**): versão disponível e as duas opções.
   - **Abrir junto com o Windows** (atalho em Inicializar). Desmarcar tira o atalho do notch que estiver lá.
   - **Mostrar o Claude Code no notch** (hooks e status line). Desmarcar remove os do notch (com backup do `settings.json`). Sem `~/.claude` no PC a opção fica desligada ("O Claude Code não está neste PC"). Sem Node 20.19+, ligada, aparece "Baixa também o Node.js oficial, cerca de 35 MB" (desligada, não baixa).
   - Quem usa o Notch de um clone vê "Este PC usa o Notch da pasta X…" e o botão vira **Instalar e trocar**: os atalhos e o Claude Code passam para a versão instalada; a pasta do clone não é alterada.
   - A escolha fica lembrada (`instalacao.json` › `opcoes`): o Atualizar do Sobre não refaz o que você desmarcou.
2. **Instalando**: cinco linhas (Baixar, Conferir, Instalar, Claude Code, Atalhos). Não feche; passou de 15 minutos, encerra e mostra erro.
3. **Pronto**: com o notch aberto ele reabre sozinho na versão nova (botão **Fechar**); fechado, aparece **Abrir o Notch**, e a janela fica em "Abrindo…" até ele aparecer (num PC ocupado pode levar alguns minutos; se fechar a janela, ele abre do mesmo jeito). Se o PATH mudou, pede para reabrir o VS Code, os terminais e o Claude Desktop. Sobre a pasta do clone: "não é mais usada pelo notch, o instalador não mexeu nela" (nunca sugere apagar).
4. **Não deu certo**: o motivo em português, **Tentar de novo** e **Abrir o log** (`%LOCALAPPDATA%\gustavo-notch\instalar.log`; o `atualizar.log` do Sobre não é usado).

Outros detalhes: uma janela só por vez (a segunda traz a primeira para a frente); aberta como administrador, avisa que não precisa; nenhum arquivo fica no PC além da instalação (a pasta temporária da janela é apagada ao fechar). Aberta pela linha do Win+R, a janela minimiza o console depois de desenhada, só se ele foi aberto para ela.
**Integridade:** o exe e o `janela.ps1` têm `.sha256` na release; isso pega download corrompido e **não prova autoria** (sem assinatura digital). O que a janela baixa depois (pacote, Node) passa pelas conferências de sempre (sha256, `arquivos.sha256`, assinatura das DLLs e do Node).

O que o comando faz:
1. Confere o Windows (64 bits), o PowerShell liberado (`FullLanguage`) e o TLS 1.2.
2. Descobre a última release (API pública do GitHub, sem token) e baixa o `notch-windows.zip` e o `.sha256` numa pasta temporária.
3. Confere o **sha256** (sem hash, não instala), recusa zip com caminho fora da pasta (`../x`), extrai em `versoes\<versão>.novo`, confere o `pacote.json` e todos os arquivos pelo `arquivos.sha256`, tira a marca da internet (`Unblock-File`) e só então renomeia para `versoes\<versão>`.
4. Entrega para o `scripts\notch.ps1` do pacote (`-Acao Instalar`), que confere as DLLs (assinatura da Microsoft), troca a junção `atual`, oferece o Node.js portátil se a máquina não tem Node 20.19+, instala os hooks e a status line do Claude Code (**sem Node a integração fica desligada**, o notch abre normalmente), cria os 4 atalhos (com o ícone do notch), grava o `instalacao.json`, registra o **Notch em Configurações › Aplicativos › Aplicativos instalados**, apaga as versões velhas (fica a ativa e a anterior) e abre o notch.

Onde fica (`%LOCALAPPDATA%\Programs\Notch`):
```
atual\          junção para versoes\<versão> (atalhos, hooks e registro apontam sempre para cá)
versoes\0.7.0\  o conteúdo do zip (pacote.json e arquivos.sha256 na raiz)
versoes\0.6.2\  a anterior (uma só, para voltar)
node\          o Node.js portátil (só se a máquina não tinha Node 20.19+), fora das versões
```
Os dados (config, agenda, fixados, fila) ficam, como sempre, em `%LOCALAPPDATA%\gustavo-notch\`.

- **Atualizar:** rode o mesmo comando, ou o `Notch.cmd` da pasta `atual` (opção 1, "Atualizar"). Mesma versão e arquivos íntegros: "nada a baixar". Versão ativa com arquivo faltando ou mexido: baixa de novo e instala em `versoes\<versão>-2`. Uma versão específica: `... -Versao 0.7.0` (com `-File`; o `iex` não recebe parâmetro, use as variáveis `NOTCH_SIM=1` e `NOTCH_SEM_ABRIR=1`).
- **Node.js portátil:** só se a máquina não tem Node 20.19+ (o do sistema vale sempre). O instalador pergunta `Baixar o Node.js portátil oficial (nodejs.org, v<x>, ~35 MB, sem admin)? (S/n)` (com `-Sim`, vale o padrão S). Ele não usa winget nem pede admin, e nada é executado antes das conferências:
  1. baixa o zip oficial do **nodejs.org** (o endereço e o **sha256** vêm do `pacote.json`, fixados na release; endereço de outro site é recusado) e confere o sha256;
  2. extrai **só** `node.exe` para `node\node.exe.novo` e confere a assinatura Authenticode: tem de ser `Valid` e da **OpenJS Foundation** (ou Node.js Foundation); senão apaga e avisa, e a integração fica desligada;
  3. troca pelo `node\node.exe` (se o antigo está em uso, fica o antigo, com aviso) e grava `node\versao.txt`;
  4. põe a pasta `node\` no **PATH do usuário** (`HKCU\Environment\Path`, sem admin, uma vez só, no fim, mantendo o tipo do valor; o `%LOCALAPPDATA%` fica literal) e avisa o Windows da mudança. **Feche e abra de novo o VS Code, os terminais e o Claude Desktop**: só os abertos depois enxergam o Node. Se há um Node velho (< 20.19) antes dele no PATH, o instalador avisa que ele vence o portátil.
  - **Recusou?** Fica `nodeOrigem: "recusado"` no `instalacao.json`: com `-Sim` (o botão de atualizar do notch) ele não pergunta de novo. Para reconsiderar, rode o `Notch.cmd` (opção 1) e responda S.
  - O host (`usage.ps1`) e o Verificar acham o `node\node.exe` mesmo antes de o PATH valer. **Verificar** mostra "Node portátil" e acusa se a pasta não está no PATH.
  - Atualizar o Node portátil por si só não é feito: o instalador só baixa quando **não há** Node 20.19+.
- **Só ver se há versão nova:** `instalar.ps1 -SoVerificar` imprime uma linha JSON (`atual`, `nova`, `tag`, `temNova`, `erro`).
- **Verificar:** `Notch.cmd` da pasta `atual` → 2. Confere os arquivos do pacote contra o `arquivos.sha256`, a junção, as versões guardadas, os atalhos e os hooks.
- **Quem já instalou pelo clone** (Windows): o comando troca os atalhos e os hooks para a pasta instalada e avisa que a pasta do clone não é mais usada (nunca apaga). Interativo, pergunta antes; com `NOTCH_SIM=1` troca direto. O contrário também avisa: rodando o `Notch.cmd` de um clone com uma versão instalada na máquina, o aviso diz que os atalhos voltam para o clone.
- **Pacote baixado pelo navegador:** extraia o zip e dê dois cliques no `Notch.cmd` da pasta extraída: ele copia para `versoes\<versão>` e segue de lá (a pasta extraída fica onde está). A marca da internet do zip passa para os arquivos extraídos pelo Explorer: rode antes `Get-ChildItem -Recurse -File "<pasta extraída>" | Unblock-File`. **Não verificado** se o Smart App Control barra o `Notch.cmd` e os `.ps1` com a marca; por isso o comando (que não grava arquivo antes de conferir) é o caminho recomendado.
- **Aplicativos instalados:** o notch aparece na lista do Windows (Configurações › Aplicativos › Aplicativos instalados), com versão, tamanho, ícone e o botão **Desinstalar**. A entrada é só do seu usuário (`HKCU`, sem admin), é regravada a cada Instalar ou Atualizar e o **Verificar** (`Notch.cmd` → 2) confere se ela está certa.
- **Desinstalar:** pelo botão da lista do Windows, pelo atalho "Notch - manutenção" ou por `Notch.cmd` → 4 (veja "Desinstalar" abaixo). Tira atalhos, hooks, a pasta `%LOCALAPPDATA%\Programs\Notch` inteira e a entrada da lista; **os dados ficam** (só saem se você responder sim).
- **Antivírus, SmartScreen ou TI barrando o exe, a linha do Win+R ou o `irm | iex`:** não contorne. A linha do Win+R tem o formato de golpes conhecidos ("ClickFix") e o Defender pode barrar. Use o caminho do zip acima e fale com o TI; o que a janela e o comando fazem está listado aqui. Um falso positivo do exe pode ser enviado à Microsoft pelo portal de análise do Defender (WDSI).
- **Testes sem mexer no sistema:** `NOTCH_TESTE=1` trava o teste: exige as pastas de teste (`NOTCH_DATA_DIR`, `NOTCH_INSTALL_DIR`, `NOTCH_STARTUP_DIR`, `NOTCH_PROGRAMS_DIR`, `NOTCH_CLAUDE_SETTINGS`, `NOTCH_FAKE_REGISTRY`, `NOTCH_TASK_NAME`, `NOTCH_MUTEX_NAME`) e o `NOTCH_SEM_ABRIR=1`; faltou uma, sai antes de criar qualquer pasta. Nos testes do Node portátil, `NOTCH_SEM_NODE=1` faz o instalador ignorar o Node do sistema (o portátil de `<instalação>\node` ainda vale) e `NOTCH_NODE_RESPOSTA=s|n` responde a pergunta (só vale com `NOTCH_TESTE=1`); o PATH do usuário vai para a chave `path` do `NOTCH_FAKE_REGISTRY`. Os testes estão em `scripts\testes\` (`instalador.test.ps1`, `pacote-windows.smoke.ps1`).

## Máquina da empresa: o que pode barrar
- **PowerShell em `ConstrainedLanguage`** (AppLocker/WDAC): o host não roda. Precisa de exceção do TI.
- **GPO com `AllSigned`**: bloqueia os `.ps1`. O `-ExecutionPolicy Bypass` não vence GPO.
- **Smart App Control ou WDAC**: bloqueiam exe/dll sem assinatura. O notch foi feito para passar:
  - as DLLs do WebView2 são assinadas pela Microsoft;
  - o C# é compilado em memória;
  - o Node.js é assinado;
  - o `Notch.cmd` só chama `powershell.exe` (assinado), e os atalhos só usam `cmd.exe`, `conhost.exe` e `powershell.exe`.
- **Proxy da empresa**: pode barrar o nuget.org, o npm ou o `api.github.com`. A mensagem de erro diz qual falhou.
  - Configure o proxy do npm (`npm config set proxy …`).
  - Ou baixe as DLLs/a interface em outra rede.
- **Antivírus**: pode estranhar o `.cmd` ou o PowerShell escondido do atalho de inicialização. Se ele avisar, mostre o `Notch.cmd`, o `scripts/notch.ps1` e o `notch2/host/notch2.ps1` ao TI.

## Desinstalar
`Notch.cmd` → **4 Desinstalar**. Cada passo pede confirmação:
1. Fecha o notch (e devolve a barra do Windows, se ela ficou escondida).
2. Apaga os atalhos.
3. Remove os hooks e a status line do notch do Claude Code (com backup do `settings.json`).
4. Apagar dados (config, agenda, fixados, fila)? (s/N)
5. Apagar `node_modules` e `dist` da interface? (s/N)

No clone, nunca apaga o repositório.

**Instalado por pacote** (o comando do caminho A): o mesmo menu (`Notch.cmd` da pasta `atual`, opção 4), o botão Desinstalar de Aplicativos instalados ou `scripts\notch.ps1 -Acao Desinstalar` (com `-Sim` não pergunta nada, e os dados ficam). Em ordem:
1. Fecha o notch (e devolve a barra do Windows, se ela ficou escondida).
2. Apaga os atalhos e a tarefa de logon **que apontam para a pasta instalada** (os de um clone ficam).
3. Remove os hooks e a status line do notch do Claude Code (com backup do `settings.json`; antes de apagar o Node portátil, que é quem roda isso).
4. Apagar dados (config, agenda, fixados, fila)? (s/N)
5. Tira a pasta `node\` do PATH do usuário (o resto do PATH não muda) e apaga o programa: a junção `atual`, `versoes\` e `node\`, sem nunca seguir junção, e a pasta `Programs\Notch` se ficar vazia (arquivo seu lá dentro fica). Arquivo em uso não derruba o resto: aparece na lista **"Ficou para apagar depois"** no fim; feche o que o está usando e apague à mão.
6. Tira o Notch de Aplicativos instalados.

Para instalar de novo, rode o comando de instalar do GitHub.
