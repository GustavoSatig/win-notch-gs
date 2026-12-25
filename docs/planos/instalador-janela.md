# Instalador › Janela de instalação (partes 1 a 3)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (22/12/2026, base `main` em `b891467`). Continua o `docs/planos/instalador.md`. JI1 a JI3 são só âncoras.
> **[V]** = conferido no código, nesta máquina ou em fonte oficial. **[S]** = suspeita, falta provar. Não rodei suíte de teste nem instalador.

> **Decisões da orquestradora (22/12/2026), valem sobre o texto abaixo:**
> 1. **A linha do Win+R é a visível:** `powershell -nop -c "irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/janela.ps1|iex"`. Nada de `conhost --headless` nem `-w h` nela: console escondido é sinal de golpe para o Defender e esconde o erro quando falta internet. O `janela.ps1` pode minimizar o próprio console depois que a janela abrir, nunca antes.
> 2. Se o Defender ou o antivírus barrar a linha ou o exe, **não se contorna**: fica o comando do console e o arquivo vai para análise da Microsoft.
> 3. Sessões: parte 1 = `#105`, parte 2 = `#106` (juntas), parte 3 = `#107` (depois das duas).

## 0. Resposta direta
- **Uma janela só, um código só.** A janela é um arquivo C# com WPF (`scripts/janela/janela.cs` + `janela.xaml`), que sai de duas formas:
  - `Instalar-Notch.exe`, compilado no GitHub Actions: baixar e dar dois cliques;
  - `janela.ps1`, que compila o mesmo C# **em memória** (o que já passa no Smart App Control): uma linha no Win+R.
- **A janela não instala nada sozinha.** Ela roda o `instalar.ps1` de hoje com `-Sim` e mostra o andamento. Baixar, conferir, trocar de versão, hooks e atalhos continuam nos scripts atuais.
- **Linha do Win+R** (128 caracteres; a atual tem 202 [V]):
  ```
  conhost --headless powershell -nop -c "irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/janela.ps1|iex"
  ```
- **Dois avisos que não dá para esconder:**
  1. O exe sem assinatura mostra "O Windows protegeu o computador" a cada versão. A pessoa clica em **Mais informações › Executar assim mesmo** [V, Microsoft Learn].
  2. A linha do Win+R tem o formato dos golpes "ClickFix". O antivírus pode barrar [S]. Por isso ela só entra nas notas da release depois do ensaio no Avell (§7).
- **Conserto de carona:** hoje o Atualizar do Sobre reinstala os hooks e o atalho de abrir com o Windows que a pessoa recusou, porque `-Sim` responde "sim" a tudo [V, `Read-YesNo` e `Install-NotchShortcuts`]. As opções da janela só fazem sentido se a escolha for lembrada, então isso entra na parte 1.

## 1. Fora do escopo
- msi, admin, certificado, winget, Microsoft Store.
- Janela para desinstalar ou para o Atualizar do Sobre.
- Linux. ARM64 nativo.
- Porcentagem por byte (o pacote tem 1,6 MB [V]; a barra anda por etapa).
- Mudar o fluxo do clone ou o `maintenance.ps1`.

## 2. Decisões e motivos

### 2.1 Janela em C#, e não em PowerShell com uma casca em volta
| Opção | Veredito |
| :--- | :--- |
| Janela em `.ps1` + exe que grava o `.ps1` e chama o PowerShell | Não. Abre em dois tempos (exe, depois PowerShell) sem nada na tela, e obriga a cuidar de thread no PowerShell para não congelar. |
| Janela em C# só no exe, outra em PowerShell para o Win+R | Não. Duas janelas para manter. |
| **Um `janela.cs`, compilado no exe e também por `Add-Type`** | **Sim.** Mesma janela nas duas entradas. |

- `Add-Type` de C# em memória passa no Smart App Control [V, `CLAUDE.md`; o host já faz isso com dezenas de `.cs`].
- O `Add-Type` do 5.1 aceita só **C# 5**. O exe usa o `csc.exe` do próprio Windows (`Microsoft.NET\Framework64\v4.0.30319`, existe aqui com as DLLs do WPF e a `System.Web.Extensions` [V]), que também é C# 5. O que compila num compila no outro.
- O powershell.exe abre em STA, que o WPF exige [V].

### 2.2 Progresso por arquivo, sem tocar no que é impresso
- Variável nova `NOTCH_PROGRESSO=<arquivo>`. Com ela, `instalar.ps1` e `notch.ps1` acrescentam linhas ao arquivo (§4.2). **Sem ela, nada muda.**
- O Sobre lê `[FALHA]` e `RESULTADO: falha` do `atualizar.log` [V, `Get-MaintUpdateError`]. Essas linhas continuam idênticas.
- Por que não ler a saída impressa: ela passa por dois processos e troca a página de código (850 ou 65001), e isso estraga acento.
- **Log próprio:** `%LOCALAPPDATA%\gustavo-notch\instalar.log`, por `-Log`. Nunca o `atualizar.log`, senão o Sobre mostraria um erro que não é dele.

### 2.3 Como a janela não congela
- O instalador roda em outro processo (`UseShellExecute=false`, `CreateNoWindow=true`, sem `-WindowStyle Hidden`), então nenhum console aparece.
- `BeginOutputReadLine` e `BeginErrorReadLine` esvaziam a saída; sem isso o processo trava com a saída cheia.
- Um `DispatcherTimer` de 200 ms lê as linhas novas do arquivo de progresso.
- **Quem decide sucesso ou falha é o código de saída.** O arquivo só dá o texto.
- Limite de 15 min: encerra a árvore de processos e mostra erro. Sobra `.novo`, que a próxima tentativa já limpa [V, contrato 10.5].

### 2.4 O exe
- **Embute:** a janela, o `janela.xaml` e o `instalar.ps1` do mesmo commit. **Baixa:** só o que o `instalar.ps1` já baixa (pacote e, se faltar, Node), com as conferências atuais (sha256, `arquivos.sha256`, assinatura das DLLs e do Node).
- **Integridade do exe:** anexo `.sha256` e HTTPS do GitHub. Isso pega download corrompido; **não prova autoria**, que só um certificado daria.
- **`janela.ps1`** leva as mesmas três partes num arquivo só, então não há segundo download para conferir. Tudo fica dentro de uma função chamada na última linha: download cortado não roda pela metade.
- **`Instalar` no nome e UAC:** o manifesto leva `asInvoker`, para o Windows não tratar o exe como instalador que pede admin.
- **SmartScreen:** sem assinatura, a reputação recomeça do zero a cada versão, e pode levar centenas de instalações [V, Microsoft Learn]. Com poucos usuários, o aviso vai aparecer sempre.
- **Smart App Control ligado:** exe sem assinatura e sem reputação é bloqueado [V, Microsoft Learn]. O exe nem chega a abrir, então quem explica a saída são as notas da release.
- **Falso positivo de antivírus:** chance média [S], porque é um exe novo, sem assinatura, que chama o PowerShell com `Bypass`. Para reduzir:
  - nada de base64, `-EncodedCommand`, compactador ou ofuscação;
  - nome, versão, descrição e ícone preenchidos;
  - se marcar, enviar o arquivo à Microsoft (portal WDSI). Não contornar.

### 2.5 A linha do Win+R
- **Tamanho:** 128 caracteres. O limite conhecido é perto de 259 [S, não achei fonte oficial], e a atual, de 202, já cabe.
- **TLS:** o 5.1 deste Windows 11 usa `SystemDefault`, e o `irm` do GitHub funcionou sem o trecho `Tls12` [V]. No Windows 10 é [S]; lá a linha longa atual continua valendo.
- **`https://` fica:** sem ele o `irm` começa por http, e a primeira resposta poderia ser trocada na rede.
- **`-ExecutionPolicy` sai:** o `iex` roda texto, não arquivo. O `instalar.ps1` filho continua com `Bypass`.
- **`conhost --headless`:** `-w h` não esconde com o Windows Terminal como padrão [V, `CLAUDE.md`]. O host do notch já abre janela WPF desse jeito [V].
- **ClickFix:** a Microsoft lista `irm`, `iex` e janela escondida no Win+R como sinais desse golpe, com detecções próprias do Defender [V, blog da Microsoft]. Há relato de `conhost --headless` nas variantes [S, fonte secundária].
- **Plano B, se o Defender barrar no ensaio:** `powershell -nop -c "irm <mesmo endereço>|iex"`. O console fica visível atrás da janela, sem perguntar nada. O `janela.ps1` funciona nos dois casos sem mudança.
- **Limite aceito:** se o `irm` falhar (sem internet), a linha escondida não mostra nada. As notas dizem: "não abriu em 20 segundos? Use o comando do console".

### 2.6 Cada pergunta de hoje
| Hoje no console | Na janela |
| :--- | :--- |
| Trocar o clone pela instalada? | **Aviso na tela 1**, antes do clique: "Este PC usa o Notch da pasta X. Instalar troca os atalhos e o Claude Code para a versão instalada. A pasta não é alterada." O botão vira **Instalar e trocar**. |
| Instalar hooks? e Instalar status line? | **Uma opção:** "Mostrar o Claude Code no notch". Desmarcar remove os hooks e a status line do notch (com backup, como hoje). |
| Baixar o Node portátil? | **Automático com a opção do Claude ligada.** Sem Node 20.19+, aparece embaixo dela: "Baixa também o Node.js oficial, cerca de 35 MB". Com a opção desligada, não baixa. |
| Enter para fechar | Some: `-Sim` já não pergunta [V]. |
| (não existia) abrir com o Windows | Opção "Abrir junto com o Windows". |

| Situação | Comportamento |
| :--- | :--- |
| Primeira instalação | As duas opções ligadas. |
| Sem `~/.claude` no PC | Opção do Claude desligada e travada: "O Claude Code não está neste PC". Não conta como recusa: um Atualizar futuro liga sozinho. O Node não é baixado; o celular fica sem a ponte até existir Node. |
| Já instalado, há versão nova | "Você tem a 0.8.0", botão **Atualizar**, opções como estão hoje no PC. |
| Já na última versão | "Já está na última versão", botão **Reinstalar** (não baixa de novo se estiver íntegra [V]). |
| **Notch aberto** (mutex existe) | O instalador reabre o notch no fim, para não ficar rodando a versão velha. A tela 3 diz "O notch reabriu na versão nova", botão **Fechar**. |
| Notch fechado | Roda com `-SemAbrir`; a tela 3 tem **Abrir o Notch**, que executa o atalho `Notch.lnk` do Menu Iniciar. |
| Janela aberta como administrador | Aviso: "Não precisa de administrador". Não bloqueia. |
| Dois cliques duplos | Mutex `Local\notch-instalador`: a segunda traz a primeira para a frente e sai. |

### 2.7 Texto sobre a pasta do clone
Função pura em `notch-pacote.ps1`:
- com `.git` na pasta (pasta ou arquivo, que é o caso de worktree): "A pasta do clone (X) não é mais usada pelo notch. Ela é um repositório git: o instalador não mexeu nela, continue usando para desenvolver.";
- sem `.git`: "A pasta antiga (X) não é mais usada pelo notch. O instalador não mexeu nela."

**Nunca sugere apagar**, em nenhum caso. Não roda git: a presença do `.git` basta. O trecho `não é mais usada pelo notch` fica, porque o teste atual procura por ele [V].

## 3. Partes, arquivos e paralelo
| Parte | Tamanho | Roda junto com |
| :--- | :--- | :--- |
| **Instalador › Janela de instalação (parte 1 de 3): escolhas e progresso nos scripts** (JI1) | M | parte 2 |
| **(parte 2 de 3): a janela** (JI2) | M | parte 1 |
| **(parte 3 de 3): exe na release e textos** (JI3) | P | nenhuma; depois das duas |

| Arquivos exclusivos | Parte |
| :--- | :--- |
| `scripts/instalar.ps1`, `notch.ps1`, `notch-pacote.ps1`, `notch-atalhos.ps1`; `scripts/testes/instalador.test.ps1` (só o caso h); novos `scripts/testes/apoio-instalador.ps1`, `instalador-progresso.test.ps1`, `instalador-opcoes.test.ps1`; `notch2/ui/src/contracts/files.ts`; `CONTRATOS.md` §10.5, §10.6 e §10.11 (nova) | JI1 |
| pasta nova `scripts/janela/`: `janela.cs`, `janela.xaml`, `janela.modelo.ps1`, `Instalar-Notch.manifest`, `montar-janela.ps1`; novos `scripts/testes/janela.test.ps1` e `scripts/testes/janela-instalador-falso.ps1`; `CONTRATOS.md` §10.12 (nova) | JI2 |
| `.github/workflows/janela.yml` (novo), `.github/workflows/release-ui.yml`, `scripts/testes/pacote-windows.smoke.ps1`, `docs/release-notas-modelo.md`, `notch2/INSTALAR.md`, `CONTRATOS.md` §10.1 | JI3 |

**Conflito com o que está rodando:** nenhum em código.
- #103 mexe em `device.ps1`, `settings.ps1`, `settings-extra.ps1` e Linux; #102 mexe em `game.ps1` e `scripts/modo-jogo.ps1` [V, `git status` dos dois worktrees].
- O único arquivo em comum é o `notch2/CONTRATOS.md` (#102), em outra seção: juntar mantendo os dois lados.
- Nada aqui toca `notch2/host`, então roda em paralelo com a próxima fase da aba Controle.

`scripts/janela/` não entra no pacote: o `pacote-conteudo.json` é uma lista fechada [V] e não muda.

## 4. Contratos

### 4.1 Variáveis de ambiente
| Variável | Quem lê | Valor |
| :--- | :--- | :--- |
| `NOTCH_PROGRESSO` | `instalar.ps1`, `notch.ps1` | arquivo que recebe o progresso; ausente = nada muda |
| `NOTCH_OPCAO_INICIAR` | `notch.ps1` (só no pacote) | `sim` ou `nao`; ausente = escolha lembrada, senão como hoje |
| `NOTCH_OPCAO_CLAUDE` | `notch.ps1` (só no pacote) | `sim`, `nao` ou `auto` (PC sem `~/.claude`: não baixa Node e não registra recusa) |
| `NOTCH_JANELA_SCRIPT` | janela, **só com `NOTCH_TESTE=1`** | usa este script no lugar do `instalar.ps1` embutido |

Por ambiente, e não por parâmetro, por dois motivos:
- os processos filhos herdam, sem mudar as chamadas no meio, e um pacote antigo ignora em vez de quebrar;
- um parâmetro `-Claude` colidiria com a variável `$claude` do `notch.ps1` (o PowerShell não diferencia maiúsculas).

### 4.2 Arquivo de progresso
UTF-8 sem BOM, uma linha por evento, três campos separados por TAB (TAB e quebra de linha no texto viram espaço): `tipo`, `id`, `texto`. Falha ao gravar é ignorada: nunca derruba a instalação.

| `tipo` | `id` | `texto` |
| :--- | :--- | :--- |
| `etapa` | no `instalar.ps1`: `verificar`, `baixar`, `conferir`. No `notch.ps1`: `requisitos`, `pacote`, `webview2`, `clone`, `ativar`, `node`, `claude`, `atalhos`, `registro`, `aplicativos`, `limpeza`, `abrir` | vazio |
| `aviso` | nome do item do `Write-Check` | detalhe |
| `nota` | `reabrir-apps` (o PATH mudou) | vazio |
| `erro` | código abaixo | motivo original |

Códigos de `erro`: `github`, `montando`, `hash`, `pacote`, `sistema`, `politica`, `webview2`, `em-uso`, `geral`. A janela traduz o código para um texto com acento (o `instalar.ps1` é ASCII); `geral` ou código desconhecido mostra o motivo original. Com vários erros, vale o último.

### 4.3 `instalacao.json`
Campo novo e opcional: `opcoes: { "iniciar": true | false | null, "claude": true | false | null }`. `null` = nunca escolheu.
- Calcular antes em variáveis que começam em `$null` (senão o 5.1 grava `{}`).
- Arquivo antigo sem `opcoes` e com `claude.hooks = "recusado"` conta como `claude: false`.

Ordem de decisão no pacote:
1. `-SemClaude` / `-SemIniciar`: não toca, e mantém o que estava em `opcoes`.
2. A variável de ambiente.
3. No console interativo: pergunta como hoje e **grava a resposta**.
4. Com `-Sim`: a escolha lembrada; sem escolha, como hoje.

### 4.4 Janela
- `NotchSetup.App.Run(string xaml, string installerScript, string[] args)` devolve 0 (instalou ou fechou sem instalar), 1 (terminou em erro) ou 3 (`NOTCH_TESTE=1` sem isolamento).
- Comando que ela roda: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File <temp>\instalar.ps1 -Sim [-SemAbrir] -Log <dados>\instalar.log`, com `<temp>` = `%TEMP%\notch-janela-<guid>`, apagada ao fechar.
- Versão da tela 1: o mesmo script com `-SoVerificar` (última linha JSON, `atual`/`nova`/`erro`), sem prender a janela. O botão Instalar fica ligado desde o começo.
- `--teste <pasta>` (só com `NOTCH_TESTE=1`): não mostra nada, grava `tela-1.png` a `tela-4.png` e o `resultado.json` (`tela`, `etapas`, `avisos`, `erro`, `codigo`, `maiorPausaMs`).

### 4.5 Anexos da release (de 10 para 14)
`Instalar-Notch.exe`, `janela.ps1` e os dois `.sha256`. Nenhum anexo atual muda de nome ou formato.

## 5. As telas
Janela fixa de uns 460 x 440, escura como o notch, com a pílula desenhada no próprio XAML e título próprio para arrastar. Enter = botão principal; Esc = fechar (desligado durante o progresso).

1. **Instalar.** "Notch 2.0", versão ("Procurando a versão…" → "Versão 0.9.0"), linha "Só para o seu usuário, sem administrador", avisos do §2.6, as duas opções, botão.
2. **Instalando.** Barra e cinco linhas que vão sendo marcadas:
   - Baixar (`verificar`, `baixar`);
   - Conferir (`conferir`, `requisitos`, `pacote`, `webview2`);
   - Instalar (`clone`, `ativar`);
   - Claude Code (`node`, `claude`; some com a opção desligada);
   - Atalhos (`atalhos` até `abrir`).
3. **Pronto.** Versão instalada e botão conforme o §2.6. Se couber:
   - `reabrir-apps`: "Feche e abra de novo o VS Code, os terminais e o Claude Desktop";
   - avisos, em texto curto;
   - clone: o texto do §2.7.
4. **Não deu certo.** Motivo em português, **Tentar de novo** e **Abrir o log** (Bloco de Notas). Exemplos:
   - `github`: "Não consegui falar com o GitHub. Confira a internet e tente de novo.";
   - `montando`: "A versão nova ainda está sendo publicada. Tente em alguns minutos.";
   - `politica`: "A política deste PC bloqueia o PowerShell. Fale com o TI.";
   - `webview2`: "Falta o WebView2 Runtime da Microsoft, que já vem no Windows 11. No Windows 10: `winget install --id Microsoft.EdgeWebView2Runtime -e`."

## 6. Passos

### JI1 · Escolhas e progresso nos scripts
1. **`notch-pacote.ps1`** (funções puras, testáveis sem instalar): `Send-NotchProgress`, `Get-InstallChoice` (ambiente → lembrada → vazio) e `Get-OldFolderMessage` (§2.7).
2. **`instalar.ps1`** (continua ASCII puro):
   - versão própria da `Send-NotchProgress` e as três etapas;
   - cada `throw` passa a levar o código em `Exception.Data['codigo']`; a mensagem impressa não muda;
   - o `catch` manda o `erro`.
3. **`notch.ps1`**:
   - `Write-Step` ganha um segundo parâmetro opcional (`id`) e manda a `etapa`. `Write-Check` manda `aviso` ou `erro` e ganha um código opcional. O texto impresso fica igual;
   - o `catch` final manda `erro geral`;
   - `Step-NodePath`: `nota reabrir-apps` quando acrescentou no PATH;
   - `Step-PortableNode`: `NOTCH_OPCAO_CLAUDE=nao` não baixa e conta como recusa; `auto` não baixa e não conta;
   - `Step-Claude`: `nao` vindo do ambiente roda os dois `--remover` se houver algo do notch (sem Node, avisa); recusa lembrada com `-Sim` só pula;
   - `Write-InstallInfo` grava `opcoes`;
   - troca a linha 793 pelo `Get-OldFolderMessage`;
   - `Verificar`: atalho de iniciar ausente por escolha vira `[info]`.
4. **`notch-atalhos.ps1`**: `Install-NotchShortcuts` ganha `-SemInicializar` (os outros 3 continuam). Função nova apaga o `Notch.lnk` da pasta Inicializar e a tarefa de logon, **só se o comando deles passa por `notch2\host\notch2.ps1`** e só com `nao` vindo do ambiente. `iniciar-com-windows.ps1` continua igual.
5. `files.ts`, contratos e testes.

### JI2 · A janela
1. **`janela.xaml`:** as quatro telas, sem `x:Class`; o C# acha os controles por nome.
2. **`janela.cs`** (C# 5; acento só em string normal, nunca em `@"..."`):
   - `MachineState`: lê instalada, clone, `opcoes`, `~/.claude`, Node (versão pelo arquivo `node.exe`, sem executar), notch aberto e elevado. Respeita `NOTCH_DATA_DIR`, `NOTCH_INSTALL_DIR`, `NOTCH_STARTUP_DIR`, `NOTCH_PROGRAMS_DIR`, `NOTCH_CLAUDE_SETTINGS`, `NOTCH_MUTEX_NAME`, `NOTCH_SEM_ABRIR` e a trava `NOTCH_TESTE`;
   - `ProgressLine.Parse` e o mapa etapa → linha da tela;
   - `InstallerRun`: §2.3. Põe as variáveis `NOTCH_*` **só no processo filho** e tira o `PSModulePath`;
   - `SetupWindow`: telas, foco (`Topmost` por um instante e `Activate`, porque quem abre pelo Win+R pode ficar atrás), ícone desenhado por `RenderTargetBitmap`.
   - Sem `opcoes` gravadas numa máquina já instalada: "Abrir com o Windows" segue a existência do atalho; "Claude" segue `claude.hooks`.
3. **`janela.modelo.ps1`** (só ASCII): confere `FullLanguage`, `Add-Type` com `PresentationFramework`, `PresentationCore`, `WindowsBase`, `System.Xaml` e `System.Web.Extensions`, chama `App.Run`. Qualquer erro antes da janela vai para um `.txt` no `%TEMP%`, aberto no Bloco de Notas. Usar só .NET e cmdlets binários (nada de `Get-FileHash`), por causa da política de execução padrão.
4. **`montar-janela.ps1 -Saida <pasta> -Tag vX.Y.Z [-SoScript]`** (BOM):
   - exe: `csc /target:winexe /platform:x64`, ícone `notch2\notch.ico`, manifesto `asInvoker`, recursos `janela.xaml` e `instalar.ps1`, e um `.cs` gerado com nome, editor e versão;
   - `janela.ps1`: preenche o modelo com as três partes em `@'...'@`. Acento vira `\uXXXX` no C# e `&#xXXXX;` no XAML. Falha se sobrar byte acima de 0x7F ou se alguma parte tiver linha começando com `'@`;
   - grava os dois `.sha256`. Nada é gravado dentro do repositório.

### JI3 · Exe na release e textos
1. **`janela.yml`** (`workflow_call` com entradas `ref` e `tag`, `workflow_dispatch`, e `push` na main que toque `scripts/janela/**` ou `scripts/instalar.ps1`): `windows-latest`, `montar-janela.ps1`, `janela.test.ps1` com o exe de verdade, guarda os arquivos com `upload-artifact`. Assim há um exe do CI para testar **antes** da release.
2. **`release-ui.yml`**: job `janela` chama o `janela.yml` com a tag; job `janela-anexar` baixa e anexa. **Separados do job `windows`**: se a janela falhar, o pacote e o comando atual saem do mesmo jeito.
3. **`pacote-windows.smoke.ps1`**: o caso `a` roda com `NOTCH_PROGRESSO` e confere as etapas e o `opcoes`.
4. **Textos** (`release-notas-modelo.md` e `INSTALAR.md`): exe primeiro, com o passo do SmartScreen; depois a linha do Win+R para quando o Windows bloquear; por último o comando do console.

## 7. Testes

### Da executora (cada arquivo em cerca de um minuto, um por vez; medir e anotar na entrega)
| Arquivo | O que prova |
| :--- | :--- |
| `instalador-progresso.test.ps1` (JI1) | Um pacote falso, release por `file:`. Instala com `NOTCH_PROGRESSO`: etapas na ordem, código 0. sha errado: `erro hash`. Endereço inexistente: `erro github`. **Sem a variável:** nenhum arquivo criado, e `[ok]`, `[FALHA]`, `RESULTADO:` iguais. |
| `instalador-opcoes.test.ps1` (JI1) | Funções puras primeiro (`.git` pasta, `.git` arquivo, sem `.git`: nenhum texto contém "apagar"). Depois três rodadas de `notch.ps1`: `nao/nao` (3 atalhos, sem hooks), `-Sim` sem variável (continua desligado: é o Atualizar do Sobre), `sim/sim` (volta tudo). |
| `janela.test.ps1` (JI2) | `montar-janela.ps1`, checagem ASCII e parser. `janela.ps1` gerado e, **só no CI** (`NOTCH_JANELA_EXE`), o exe, os dois com `--teste` e o `janela-instalador-falso.ps1`, que simula: sucesso, erro com código, erro sem código, 200 KB de saída, 3 s de demora. Confere `resultado.json`, que o filho recebeu as opções certas e que a maior pausa da interface ficou abaixo de 1 s (2 s no CI). |

- Se algum passar de um minuto, separar os cenários em outro arquivo, sem cortar conferência.
- `apoio-instalador.ps1` monta o pacote uma vez; `NOTCH_TESTE_ZIP` reaproveita um já pronto.
- Também: parser de todo `.ps1` mexido, `notch2/host/testes/manutencao-pacote.test.ps1`, `atalhos.test.ps1` e `tarefa-logon.test.ps1`; `tsc --noEmit` na JI1.
- **Nenhuma janela na tela.** Os PNGs das telas vão na entrega para a orquestradora olhar.
- O `instalador.test.ps1` completo é demorado: a orquestradora roda uma vez, na junção da JI1, com a máquina livre.

### Orquestradora, depois de juntar
1. Ver os PNGs das quatro telas.
2. Conferir o `janela.yml` verde no push da main e baixar o exe do CI.
3. Ensaio local com o `servidor-release.js` em `127.0.0.1` e `NOTCH_TESTE=1`: a linha com o endereço local, instalar, atualizar e erro de rede.

### Só o Gustavo
**Avell (Smart App Control ligado), antes da release:**
1. Com o ensaio montado pela orquestradora, colar no **Win+R** a linha com o endereço local. Esperado: nenhum console, janela em poucos segundos, nítida. **Fechar sem instalar**: assim nada muda no PC.
2. No terminal preparado pela orquestradora (pastas temporárias), rodar a mesma linha e instalar até o fim.
3. Conferir Segurança do Windows › Histórico de proteção. Se o Defender barrou a linha, vale o plano B do §2.5.
4. Dois cliques no exe do CI, **baixado pelo navegador**. Esperado: bloqueado. Anotar a mensagem para as notas da release.

**ThinkPad (Smart App Control desligado [V]):**
1. Exe do CI baixado pelo navegador. Esperado: aviso do SmartScreen, **Mais informações › Executar assim mesmo**, janela.
2. Tela 1 mostra a versão instalada e as opções como estão. Reinstalar com o notch aberto: ele reabre sozinho.
3. Desmarcar "Abrir junto com o Windows", reinstalar, conferir que o atalho saiu. Marcar de novo.
4. **Não testar a linha do Win+R no ThinkPad:** é o PC do trabalho, e o formato pode gerar alerta para o TI [S].

**Depois da release:** exe e linha com os endereços reais, e Sobre › Atualizar a partir da 0.8.0.

## 8. Riscos
- **Defender ou EDR barrar a linha do Win+R** [S]: ensaio antes de divulgar, plano B e comando do console. Em PC de empresa, não contornar.
- **SmartScreen em toda versão** [V]: só certificado muda isso, e mesmo ele leva tempo. A política da empresa pode tirar o "Executar assim mesmo" [V].
- **Antivírus marcar o exe** [S]: §2.4.
- **Smart App Control e o `Add-Type` com WPF:** o mecanismo já funciona no Avell [V], mas este arquivo ainda não rodou lá [S]. É o passo 1 do ensaio.
- **`irm` sem internet:** a linha escondida falha calada (§2.5).
- **Janela e Atualizar do Sobre ao mesmo tempo:** os dois mexem na mesma `.novo`. Raro; o que perder mostra erro, e tentar de novo resolve.
- **Notch desligado em Segundo plano ou no Gerenciador de Tarefas:** o Windows guarda esse bloqueio à parte, então marcar "Abrir junto com o Windows" pode não bastar [S]. Fora desta frente.
- **Instalar no Avell de verdade** tiraria os atalhos e os hooks do clone: por isso o ensaio usa pastas temporárias.
- **Primeira execução no CI:** o runner tem `Add-Type` do 5.1 e, portanto, o `csc` [V, o teste de fumaça já depende disso]. Gerar PNG de WPF sem tela é [S]; se falhar, os PNGs ficam só no teste local.

## 9. Documentos a atualizar
- **Executoras:** `notch2/CONTRATOS.md` (§10.1, 10.5, 10.6, 10.11, 10.12), `notch2/INSTALAR.md`, `docs/release-notas-modelo.md`.
- **Orquestradora:**
  - `README.md`: "Instalar" ainda ensina o clone como caminho principal, e o texto "sem exe próprio" deixa de valer;
  - `LOG.md`, `NOTCH2.md`, `docs/quadro.md`, `docs/retomada.md`;
  - `docs/planos/instalador.md`: nota no §2 e no §6 (14 anexos), apontando para este plano;
  - `CLAUDE.md`, só depois do ensaio: o que o Smart App Control e o Defender fizeram com o exe e com a linha.

## 10. Premissas assumidas
- Desmarcar o Claude Code **remove** os hooks do notch, em vez de só não instalar.
- Com o notch já aberto, ele reabre sozinho no fim da instalação.
- Desligar o Claude também evita baixar o Node; a ponte do celular fica sem Node nesse caso.
- A escolha feita na janela vale para as atualizações seguintes pelo Sobre.

**Perguntas para o Gustavo:** nenhuma.

## 11. Fontes
- SmartScreen, reputação e Smart App Control: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation
- Extensões bloqueadas pelo Smart App Control quando vêm da internet (tem `.ps1`; `.exe` não está nessa lista, segue a regra de assinatura e reputação): https://support.microsoft.com/en-us/topic/smart-app-control-has-blocked-an-app-with-a-dangerous-file-extension-60343058-66f2-4548-b978-e484e13abe89
- Perguntas frequentes do Smart App Control: https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003
- ClickFix e detecções do Defender: https://www.microsoft.com/en-us/security/blog/2025/08/21/think-before-you-clickfix-analyzing-the-clickfix-social-engineering-technique/
