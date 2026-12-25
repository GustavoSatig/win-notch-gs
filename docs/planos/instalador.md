# Instalador › Instalar e atualizar sem clonar (partes 1 a 7)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (20/12/2026, base `main` em `304e805`). Frente **Instalador**, 7 partes. Executoras Sonnet; uma sessão por parte. Os códigos IN1 a IN7 são só âncoras.
> Fora deste plano: o acabamento do notch e do dock (energia, menus), que outro planejador está fazendo. Se ele mexer em `settings-about.tsx` ou `maintenance.ps1` (o "Fechar notch" e o "Reiniciar" ficam lá), junte uma por vez.

## 0. Resposta direta

- **Windows.** A release ganha um **pacote completo** (`notch-windows.zip`: host, scripts, interface pronta, DLLs do WebView2 assinadas pela Microsoft, hooks) e um script pequeno `instalar.ps1`. A instalação e a atualização usam **um comando só**, que funciona colado no cmd, no PowerShell 5.1, no PowerShell 7 e no Win+R:
  ```
  powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar.ps1 | iex"
  ```
  - O notch vai para `%LOCALAPPDATA%\Programs\Notch`, com uma pasta por versão e uma junção `atual`.
  - Aparece em **Aplicativos instalados** (por usuário, HKCU), com desinstalar.
  - Atualiza pelo **Sobre** ("Atualizar para 0.7.1").
  - Sem Node, o instalador baixa o **Node portátil oficial** (nodejs.org, conferido por sha256 e Authenticode) para a integração com o Claude Code.
- **Linux.** A release ganha `notch-linux.tar.gz` (interface pronta, host JS com as dependências de produção) e `instalar-linux.sh`. O comando é:
  ```
  curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh
  ```
  - **Não precisa mais de Node.** O Electron oficial é baixado e conferido pelo sha256 fixado no pacote.
  - Os hooks rodam com o node do sistema ou, sem ele, com o próprio Electron como node.
  - Pasta: `~/.local/share/gustavo-notch`.
  - O config do i3 nunca é editado: o instalador só imprime a linha.
  - Quem já tem `~/note-setup` é migrado sozinho (hooks e `.desktop`). A pasta antiga fica, e o instalador avisa.
- **O que continua igual.** O Avell continua no clone de desenvolvimento: `Notch.cmd`, git pull, build e hooks `node "<repo>/notch/claude/hook.js"` ficam exatamente como hoje.

## 1. Pesquisa e decisões (com o motivo)

### 1.1 Por que `irm | iex` e não "baixar e rodar"
- O Smart App Control bloqueia `.ps1`, `.cmd`, `.lnk`, `.dll` e outras extensões **quando vêm da internet** (lista oficial da Microsoft).
- Um `.ps1` ou zip baixado pelo navegador ganha a marca da internet. Ao extrair pelo Explorer, todos os arquivos herdam a marca, e no Avell o `Notch.cmd` e os `.ps1` podem ser barrados.
- O `irm | iex` não grava arquivo nenhum. O `Invoke-WebRequest` e o `ZipFile.ExtractToFile` também não gravam a marca. Mesmo assim, o instalador roda `Unblock-File` em tudo, sem admin.
- **Não verifiquei** se o SAC barra `powershell -File x.ps1` com a marca. Por isso o caminho do zip pelo navegador não é o recomendado.
- `powershell -Command "..."` é a forma que bun, uv e deno usam. Ela funciona colada no cmd e nos dois PowerShell.
- Digitado no pwsh 7, o `powershell.exe` é aberto direto pelo 7, que limpa o `PSModulePath` (doc `about_PSModulePath`). Quem é aberto por um processo no meio do caminho herda o caminho do 7: por isso o `instalar.ps1` abre o 5.1 **sem** `PSModulePath`, como o `Notch.cmd` já faz.
- O `[Net.ServicePointManager]::SecurityProtocol='Tls12'` fica na linha porque o 5.1 em alguns Windows 10 não liga o TLS 1.2 sozinho. **Não verificado no Windows 11**; custa pouco deixar.
- **O `instalar.ps1` precisa ser só ASCII, sem BOM e sem acento.** O anexo da release chega como `application/octet-stream` sem charset. O 5.1 decodifica como Latin-1: o BOM vira `ï»¿` e quebra o `iex`, e os acentos viram lixo.
  - As mensagens com acento ficam no `scripts/notch.ps1`, que roda de arquivo, com BOM.
  - Fica uma checagem automática (lint) de bytes > 0x7F.
- **Não verificado:** que o `irm` do 5.1 devolve texto para `octet-stream`. O ensaio da IN3 serve o arquivo assim de propósito.

### 1.2 Pasta, versões e junção `atual` (o mesmo desenho do Scoop)
```
%LOCALAPPDATA%\Programs\Notch\          (NOTCH_INSTALL_DIR)
  atual\          junção -> versoes\0.7.0   (atalhos, hooks e registro apontam sempre para cá)
  versoes\0.7.0\  conteúdo do zip
  versoes\0.6.2\  a anterior (fica uma, para voltar)
  node\node.exe   Node portátil (IN6), fora das versões
```
Por que junção, e não sobrescrever no lugar:
- o host carrega as DLLs e as deixa presas;
- um `PermissionRequest` pendente prende o `node.exe` por até 600 s;
- o Claude Code guarda o caminho do `hook.js`.

Com a junção:
- trocar de versão é apagar o link e criar outro (não mexe em arquivo aberto);
- o host antigo continua rodando da pasta dele até fechar pelo `-Reabrir`;
- o caminho dos hooks nunca muda.

Junção não pede admin. No Linux é o mesmo desenho, com link simbólico `atual` e troca atômica `ln -s ... atual.novo && mv -T atual.novo atual`.

### 1.3 Hooks do Claude Code sem Node
| Opção | Veredito |
| :--- | :--- |
| Reescrever o `hook.js` (864 linhas) em PowerShell | Não. Duas implementações para manter, e o 5.1 leva ~300 ms para abrir a cada ferramenta (o `PostToolUse` é síncrono). |
| Exigir Node e oferecer o winget | Não como padrão. `OpenJS.NodeJS.LTS` é MSI por máquina e pede admin. |
| **Node portátil oficial** (zip do nodejs.org, sha256 fixado no repo, Authenticode `OpenJS Foundation`) em `Programs\Notch\node`, com a pasta no **PATH do usuário** | **Recomendado no Windows.** |
| Linux: Electron como node (`ELECTRON_RUN_AS_NODE=1`) por um lançador `notch/claude/notch-node` | **Recomendado no Linux.** O host Linux já faz isso para os scripts do `notch/claude`. Medir o tempo na IN4; se passar de ~300 ms por hook, abrir uma fase para o Node portátil no Linux. |

Por que o PATH, e não o caminho absoluto no comando:
- A status line roda pelo Git Bash ou, sem ele, pelo **PowerShell** (doc do Claude Code), e não tem forma sem shell.
- `"C:/.../node.exe" "x.js"` é erro de sintaxe no PowerShell. `node "x.js"` funciona nos dois.
- Com o PATH, o comando gravado continua `node "<atual>/notch/claude/hook.js" Evento`, igual ao do Avell.
- Os hooks aceitam `command` + `args` (forma sem shell), mas a status line não; um formato só para os dois é mais simples.
- Custo: apps que já estavam abertos (VS Code, terminal, Claude Desktop) só veem o PATH novo depois de reabrir. O instalador avisa.

**Caminho fixo:** o Node resolve junção e link no `__dirname`, então o `instalar-hooks.js` gravaria o caminho da versão. A variável nova `NOTCH_APP_DIR` (IN2) faz ele gravar o caminho de `atual`.

### 1.4 Comparação com projetos parecidos
| Projeto | Como instala | O que aproveitamos |
| :--- | :--- | :--- |
| Scoop | `irm get.scoop.sh \| iex`; `~/scoop/apps/<app>/<versão>` + junção `current` | o desenho de pastas inteiro |
| uv, bun, deno | `powershell -c "irm .../install.ps1 \| iex"`; no Linux `curl ... \| sh` com o script todo dentro de uma função `main` | a linha única; o `main()` no fim, para um download cortado não rodar pela metade |
| VS Code (instalador do usuário) | entrada em HKCU `...\Uninstall` | Aplicativos instalados sem admin |
| winget portátil | só aceita `.exe` (ou zip com `.exe`) como comando | **não serve**: o notch não tem exe, e um exe sem assinatura cai no SAC |

**Publicar no winget depois: não recomendo.** Sem exe assinado não há manifesto que funcione. Um bucket do Scoop é possível e barato, mas quase ninguém do círculo do Gustavo usa Scoop; fica para depois do 1.0, se alguém pedir.

### 1.5 Linux: Electron
| Opção | Veredito |
| :--- | :--- |
| AppImage nossa | Não. Baixa ~100 MB a cada versão, precisa de FUSE2 e não dá para rodar o hook por ela sem montar a imagem a cada chamada. |
| Electron dentro do nosso tar | Não. A confiança passa a ser nossa, e o pacote fica com ~100 MB. |
| **Zip oficial do Electron** (`github.com/electron/electron/releases`), sha256 tirado do `checksums.json` do pacote `electron` no build, guardado por versão em `~/.local/share/gustavo-notch/electron/<versão>` | **Recomendado.** Atualizar o notch baixa só ~3 a 5 MB; o Electron só é baixado quando muda de versão. |

## 2. Fora do escopo
- `.exe`, `.msi`, DLL própria, assinatura de código, atestado de build.
- winget e Scoop.
- Atualização sozinha (sem clique).
- macOS, ARM64 e Wayland.
- Node portátil no Linux (só se a medição da IN4 mandar).
- Renomear `gustavo-notch` e os mutex.
- Windows Sandbox.
- Mudar o fluxo do clone (Avell e desenvolvimento).
- Editar o config do i3 ou do picom.
- O README é da orquestradora.

## 3. Ondas, ordem e arquivos exclusivos
| Onda | Parte | Tamanho | Roda junto com | Mexe em host? |
| :--- | :--- | :--- | :--- | :--- |
| 1 | IN1 Pacotes prontos na release | M | IN2 | não |
| 1 | IN2 Claude Code com caminho fixo | M | IN1 | **sim** (`usage.ps1`, `integration.ps1`) |
| 2 | IN3 Instalar no Windows com um comando | G | IN4 | não |
| 2 | IN4 Pacote pronto e comando único no Linux | G | IN3 | não (Linux) |
| 3 | IN5 Aplicativos instalados e desinstalar no Windows | M | IN7 | não |
| 3 | IN6 Node portátil no Windows | P | IN7 (depois da IN5) | não |
| 3 | IN7 Atualizar pelo notch | M | IN5, IN6 | **sim** (`maintenance.ps1`) |

Regras:
- `scripts/notch.ps1` é uma por vez: IN3, depois IN5, depois IN6.
- O host é um por vez: IN2 na onda 1, IN7 na onda 3.
- `notch2/linux/notch.sh` e `main.js`: IN2 e IN4, em ondas diferentes.
- Juntar sempre IN1 e IN2 antes de abrir a onda 2.

| Arquivo | Dono |
| :--- | :--- |
| `.github/workflows/release-ui.yml`, `scripts/montar-pacote.ps1`, `notch2/linux/montar-pacote.sh`, `scripts/pacote-conteudo.json` (criação), `notch2/host/node-portatil.json`, `.gitattributes`, `.gitignore`, `docs/release-notas-modelo.md` | IN1 |
| `notch/claude/instalar-hooks.js`, `instalar-statusline.js`, `notch-node` (novo), `testes/instaladores.test.js`, `notch2/host/usage.ps1`, `integration.ps1`, `notch2/linux/usage.js`, `notch2/linux/instalar.sh`, `notch2/host/testes/instalador-node.test.ps1` (novo) | IN2 |
| `scripts/instalar.ps1` (novo), `scripts/notch-pacote.ps1` (novo), `scripts/notch.ps1`, `scripts/testes/*` (novos), `notch2/ui/src/contracts/files.ts`, `notch2/INSTALAR.md` | IN3 (depois IN5 e IN6 em `notch.ps1`, `notch-pacote.ps1`, `testes/instalador.test.ps1` e `INSTALAR.md`) |
| `notch2/linux/instalar-linux.sh` (novo), `notch.sh`, `main.js`, `install-info.js` (novo), `diagnostico.js`, `LEIAME.md`, `testes/instalar-linux.test.sh`, `testes/pacote-linux.smoke.sh`, `testes/install-info.test.js` | IN4 |
| `scripts/notch-atalhos.ps1`, `notch2/notch.ico` (novo) | IN5 |
| `notch2/host/maintenance.ps1`, `notch2/ui/src/lib/about.ts`, `hooks/use-about.ts`, `components/settings-about.tsx`, `lib/settings-index.ts`, `ui/tools/scenes/sobre.mjs` (novo), `notch2/host/testes/manutencao-pacote.test.ps1` (novo) | IN7 |
| `notch2/CONTRATOS.md` | cada parte só na seção dela (§10 nova; §2 `about` na IN7; §8 na IN4); juntar mantendo os dois lados |

## 4. Contratos novos ou mudados (vão para `notch2/CONTRATOS.md` §10, "Instalação por pacote")

### 4.1 Anexos da release
| Anexo | Para quê |
| :--- | :--- |
| `notch-ui-dist.zip` + `.sha256` | **continua**: clones antigos sem Node (`Step-UiWithoutNode`) |
| `notch-windows.zip` + `.sha256` | pacote do Windows |
| `notch-linux.tar.gz` + `.sha256` | pacote do Linux |
| `instalar.ps1` + `.sha256` | o comando do Windows (cópia de `scripts/instalar.ps1`) |
| `instalar-linux.sh` + `.sha256` | o comando do Linux (cópia de `notch2/linux/instalar-linux.sh`) |

- `.sha256`: formato do `sha256sum` (`<hash>  <nome>`).
- Os pacotes não têm pasta de topo: `pacote.json` fica na raiz.
- **Nunca trocar o anexo de uma tag publicada.** Corrigiu, sai tag nova.

### 4.2 `pacote.json` (raiz do pacote; JSON com uma chave por linha e plano, sem objetos, para o `sh` ler com `sed`)
```json
{
  "formato": 1,
  "plataforma": "windows",
  "versao": "0.7.0",
  "tag": "v0.7.0",
  "commit": "<sha completo>",
  "quando": "2026-12-20T12:00:00Z",
  "webview2": "1.0.4370.26",
  "nodeVersao": "24.x.y",
  "nodeArquivo": "node-v24.x.y-win-x64.zip",
  "nodeUrl": "https://nodejs.org/dist/v24.x.y/node-v24.x.y-win-x64.zip",
  "nodeSha256": "<64 hex>",
  "electronVersao": null,
  "electronUrl": null,
  "electronSha256": null
}
```
- No Linux: `plataforma: "linux"`, campos `node*` e `webview2` em `null`, e os `electron*` preenchidos (`electron-v45.6.1-linux-x64.zip`, url do GitHub do Electron, sha do `checksums.json`).
- Junto vai `arquivos.sha256` (formato `sha256sum`, caminhos com `/`, todos os arquivos menos ele mesmo e o `pacote.json`). Serve para conferir a integridade depois de extrair e para o "Verificar" achar arquivo mexido.
- O repositório nunca tem `pacote.json` na raiz: o `.gitignore` ganha `/pacote.json` e `/arquivos.sha256`. **É assim que tudo distingue pacote de clone.**

### 4.3 Variáveis de ambiente novas
| Variável | Quem lê | O que faz |
| :--- | :--- | :--- |
| `NOTCH_INSTALL_DIR` | `instalar.ps1`, `notch.ps1`, `instalar-linux.sh` | Pasta da instalação (padrão `%LOCALAPPDATA%\Programs\Notch` / `${XDG_DATA_HOME:-~/.local/share}/gustavo-notch`) |
| `NOTCH_RELEASE_API` | já existe; agora também o `instalar.ps1` e o `instalar-linux.sh` | Endereço do JSON da release (`/releases/latest` ou `/releases/tags/<tag>`) |
| `NOTCH_RELEASE_BASE` | `instalar-linux.sh` | Base dos anexos (padrão `https://github.com/GustavoSatig/win-notch-gs/releases/download`); aceita `file://` nos testes |
| `NOTCH_APP_DIR` | `instalar-hooks.js`, `instalar-statusline.js`, `notch-node` | Raiz **estável** (pasta com `notch/claude`): os comandos gravados usam ela. Ausente = `__dirname` (clone, como hoje) |
| `NOTCH_NODE_CMD` | os dois instaladores do `notch/claude` | Executável gravado no começo do comando. Ausente = `node`. Com espaço ou `/` vai entre aspas |
| `NOTCH_FAKE_REGISTRY` | `notch-pacote.ps1` | Arquivo JSON no lugar do registro (entrada de desinstalar e PATH do usuário); só testes |
| `NOTCH_MUTEX_NAME` | já existe no vigia; agora também `notch.ps1` | Mutex do host (testes não enxergam o notch real) |
| `NOTCH_SEM_ABRIR=1` | `instalar.ps1`, `notch.ps1`, `instalar-linux.sh` | Igual ao `-SemAbrir` (o `iex` não recebe parâmetro) |
| `NOTCH_SIM=1` | `instalar.ps1` | Igual ao `-Sim` |
| `NOTCH_TESTE=1` | `notch.ps1`, `instalar.ps1` | **Trava de isolamento:** exige `NOTCH_DATA_DIR`, `NOTCH_INSTALL_DIR`, `NOTCH_STARTUP_DIR`, `NOTCH_PROGRAMS_DIR`, `NOTCH_CLAUDE_SETTINGS`, `NOTCH_FAKE_REGISTRY`, `NOTCH_TASK_NAME`, `NOTCH_MUTEX_NAME` e o "sem abrir"; faltou uma, sai com erro **antes** de tocar em qualquer coisa |

### 4.4 Comandos gravados no `settings.json` do Claude Code
- **Clone sem variáveis (Avell):** sem mudança, `node "<repo>/notch/claude/hook.js" <Evento>` e `node "<repo>/notch/claude/statusline.js"`.
- **Pacote no Windows:** `node "C:/Users/<u>/AppData/Local/Programs/Notch/atual/notch/claude/hook.js" <Evento>`. O `node` vem do sistema ou do PATH do usuário (IN6).
- **Linux (clone e pacote):** `"<raiz>/notch/claude/notch-node" "<raiz>/notch/claude/hook.js" <Evento>`.
  - O `notch-node` roda `node` se existir no PATH.
  - Sem ele, roda `ELECTRON_RUN_AS_NODE=1` com o primeiro Electron que achar, nesta ordem: `<raiz>/electron/electron` e `<raiz>/notch2/linux/node_modules/electron/dist/electron`.
  - Sem nenhum dos dois, escreve no stderr e sai com 0.
- A marca `notch/claude/hook.js` continua valendo: a reinstalação tira os comandos antigos, de qualquer pasta (migração automática).

### 4.5 `instalacao.json` (pasta de dados; o Linux passa a gravar também)
- Os campos de hoje ficam. Campos novos:
  - `tipo: "clone" | "pacote"`;
  - `tag`;
  - `pasta` (pasta da instalação; `null` no clone);
  - `versaoPasta`;
  - `anterior` (versão que estava ativa; `null`);
  - `nodeOrigem: "sistema" | "portatil" | "recusado" | "sem" | null`;
  - `pacoteSha256`.
- `raiz` = `...\Notch\atual` no pacote.
- `RawInstallInfo` (`contracts/files.ts`) ganha esses campos, todos opcionais (arquivo antigo continua válido).

### 4.6 Entrada em Aplicativos instalados (Windows, IN5)
- Chave: `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\GustavoSatig.Notch`. Valores:
  - `DisplayName` "Notch 2.0", `DisplayVersion`, `Publisher` "GustavoSatig";
  - `InstallLocation` (a pasta), `DisplayIcon` `<atual>\notch2\notch.ico`;
  - `UninstallString`: `"%WINDIR%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "<atual>\scripts\notch.ps1" -Acao Desinstalar`;
  - `QuietUninstallString` (o mesmo com `-Sim`);
  - `NoModify=1`, `NoRepair=1`, `EstimatedSize` (KB), `InstallDate` (`yyyyMMdd`);
  - `URLInfoAbout` (repositório), `HelpLink` (releases).
- Gravada a cada Instalar ou Atualizar; apagada no Desinstalar.

### 4.7 Sobre (`about` / `maintenance`, IN7; o Linux implementa o lado dele na IN4)
```ts
// acrescentado ao AboutInfo (ausente = clone, hosts antigos)
install?: { kind: 'clone' | 'package'; dir: string | null; tag: string | null }
update?: { state: 'idle' | 'checking' | 'available' | 'current' | 'error'; latest: string | null; checkedAt: string | null; error: string | null }
// MaintenanceAction ganha 'checkUpdate' | 'installUpdate'
```
- `checkUpdate`: o host roda `instalar.ps1 -SoVerificar` (ou `instalar-linux.sh --so-verificar`), até 20 s. A última linha do stdout é `{"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}`.
  - `temNova` só fica `true` se a release já tiver o pacote da plataforma.
  - No pacote, o host confere sozinho ao abrir o Sobre se a última conferência tem mais de 6 h. Nada periódico.
- `installUpdate`: só no pacote e com `state = available`. Roda o instalador em segundo plano, com saída em `atualizar.log`; o notch reabre sozinho (`updating: true` enquanto isso).
- No pacote, `update` e `pullUpdate` são recusados (vai uma linha no log).
- `commit` vem do `pacote.json`.

## 5. Partes

### IN1 · Instalador › Pacotes prontos na release (parte 1 de 7) · M
**Objetivo:** a cada release, o workflow monta e anexa os dois pacotes, os `.sha256` e os dois scripts do comando único. Mantém o `notch-ui-dist.zip`.

**Arquivos:**
- `.github/workflows/release-ui.yml`: troca o `name` para "Release (pacotes)" e mantém o nome do arquivo.
- `scripts/montar-pacote.ps1` (novo, BOM).
- `notch2/linux/montar-pacote.sh` (novo, bash, +x).
- `scripts/pacote-conteudo.json` (novo).
- `notch2/host/node-portatil.json` (novo).
- `.gitattributes`: `*.sh text eol=lf` e `notch/claude/notch-node text eol=lf`. Sem isso, os `.sh` em CRLF do Avell quebram no sh.
- `.gitignore`.
- `docs/release-notas-modelo.md` (novo).
- `CONTRATOS.md` §10.1 e §10.2.

**`pacote-conteudo.json`:** `incluir` (pastas e arquivos do git), `excluir` (globs) e `gerados`.
- Windows:
  - `Notch.cmd`, `LICENSE`, `README.md`;
  - em `scripts/`: `notch.ps1`, `notch-atalhos.ps1`, `vigia.ps1`, `iniciar-com-windows.ps1`, `instalar-notch.ps1`, `modo-jogo.ps1`, `modo-normal.ps1`, `avell-modo.ps1`, `fps-permissao.ps1`;
  - `notch/claude`, `notch2/host`, `notch2/phone`, `notch2/api`, `notch2/exemplos`, `notch2/INSTALAR.md`;
  - exclui `**/testes/**`, `jsconfig.json` e `tipos-node.d.ts`;
  - gerados: `notch2/ui/dist`, `notch2/host/lib`.
- Linux:
  - `LICENSE`, `README.md`, `notch/claude`, `notch2/linux`, `notch2/exemplos`;
  - exclui `**/testes/**`, `notch2/linux/tools/**`, `tsconfig.json` e os `montar-pacote.*`;
  - gerados: `notch2/ui/dist` e as dependências de produção de `notch2/linux/node_modules` (pacotes sem `dev: true` no lock; `electron` nunca entra).
- Os scripts do celular e do Avell que mexem no sistema (`celular*.ps1`, `ajustes-note.ps1`, `bandeja-intel.ps1`) ficam fora.

**`node-portatil.json`:** `{ "versao": "24.x.y", "arquivo": "node-v24.x.y-win-x64.zip", "sha256": "..." }`. A executora escolhe a LTS 24 mais recente e copia o sha do `SHASUMS256.txt` daquela versão. O workflow confere de novo.

**Passos:**
1. `montar-pacote.ps1 -Plataforma windows -Tag vX -Saida <pasta> [-Raiz <repo>] [-VersaoFalsa 9.9.9] [-NodeUrl <url>]`. Os dois últimos parâmetros são só para teste.
   - Copia da árvore de trabalho os arquivos de `git ls-files -co --exclude-standard` que batem com `incluir` e não com `excluir`. O worktree da executora tem arquivo não commitado; por isso não usar `git archive`.
   - Copia `ui/dist` (exige `index.html` e `phone/index.html`) e `host/lib` (exige as 3 DLLs e o `versao.txt`; Authenticode `Valid` e `O=Microsoft Corporation`).
   - Grava `ui/dist/.notch-build.json` com `origem: release`.
   - Grava `pacote.json` (§4.2, com o node do `node-portatil.json`) e `arquivos.sha256`.
   - Zipa com `tar -a -c -f notch-windows.zip -C <stage> <entradas de topo>`, sem o prefixo `./` (o `Compress-Archive` do 5.1 grava `\`).
   - Grava o `.sha256`.
2. `montar-pacote.sh --tag vX --saida <pasta> [--node-modules <dir>] [--versao-falsa ...] [--electron-url <url> --electron-sha <sha>]`.
   - Mesma cópia por lista.
   - O sha do Electron sai de `<node_modules>/electron/checksums.json`, chave `electron-v<versão>-linux-x64.zip`; a versão vem do `package.json` do pacote `electron`.
   - Copia só as dependências de produção.
   - `chmod +x` em `notch2/linux/*.sh` e `notch/claude/notch-node`.
   - `tar --owner=0 --group=0 --numeric-owner -czf notch-linux.tar.gz -C <stage> .` e o `.sha256`.
3. Workflow (só por variável de ambiente, nunca `${{ }}` dentro do `run`):
   - **`versao`** (ubuntu): a tag bate com o `$VERSION` do host, o `notch2/ui/package.json` e o `notch2/linux/package.json`.
   - **`ui-dist`** (`needs: versao`): como hoje (zip, sha, upload). Também sobe o `dist` com `actions/upload-artifact@v4`.
   - **`windows`** (`windows-latest`, `needs: ui-dist`):
     - `download-artifact` para `notch2/ui/dist`;
     - `powershell -File notch2/host/baixar-webview2.ps1`;
     - confere o `node-portatil.json` contra `https://nodejs.org/dist/v<versao>/SHASUMS256.txt` (diferente = falha);
     - checagem ASCII e parser do `scripts/instalar.ps1`, **se existir**;
     - `montar-pacote.ps1`;
     - `scripts/testes/pacote-windows.smoke.ps1`, **se existir** (`if: hashFiles(...) != ''`);
     - `gh release upload --clobber` do zip, do `instalar.ps1` e dos `.sha256`.
   - **`linux`** (ubuntu, `needs: ui-dist`):
     - Node 22;
     - `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci` em `notch2/linux`;
     - `shellcheck` e `sh -n` no `instalar-linux.sh`, se existir;
     - `montar-pacote.sh`;
     - `notch2/linux/testes/pacote-linux.smoke.sh`, se existir;
     - upload.
   - No fim, um aviso (não falha) se o corpo da release não tiver `releases/latest/download/instalar.ps1`.
4. `docs/release-notas-modelo.md`: as duas linhas do §0, "atualizar: Ajustes › Sobre", os requisitos e "seus dados ficam em ...".

**Testes da executora:**
- Parser do `montar-pacote.ps1`.
- `montar-pacote.ps1` numa pasta temporária, com `dist` e `lib` copiados da main só para ler. Conferir:
  - o zip tem `pacote.json`, `Notch.cmd` em CRLF e `notch2/host/lib`;
  - não tem `testes/` nem `notch2/linux`;
  - `arquivos.sha256` bate (re-hash);
  - nenhuma entrada com `\` nem `./`.
- `montar-pacote.sh` no Git Bash com `--node-modules` da main: o tar tem `notch2/linux/node_modules/x11` e não tem `electron`; o `pacote.json` tem o sha `c0970f34…` do Electron 45.6.1.
- Passo de versão no Git Bash com `TAG` certa (passa) e errada (falha).
- `actionlint` se houver; senão, revisão.

### IN2 · Instalador › Claude Code com caminho fixo (parte 2 de 7) · M
**Objetivo:** os hooks e a status line gravam a raiz estável e o node certo. No Avell nada muda.

**Arquivos:** os da tabela do §3 e `CONTRATOS.md` §10.3 e §10.4.

**Passos:**
1. `instalar-hooks.js` e `instalar-statusline.js`:
   - `ROOT = NOTCH_APP_DIR ? path.resolve(NOTCH_APP_DIR) : path.resolve(__dirname, '..', '..')`;
   - `HOOK`/`SCRIPT` = `ROOT/notch/claude/<x>.js` com `/`;
   - `NODE_CMD = NOTCH_NODE_CMD ? '"' + cmd com / + '"' : 'node'`;
   - o `--verificar` compara com o mesmo comando;
   - `NOTCH_APP_DIR` sem `notch/claude/hook.js` dentro: sai com código 1 e não grava nada;
   - a marca e o encadeamento da status line não mudam.
2. `notch/claude/notch-node` (sh, LF, +x por `git update-index --chmod=+x`): §4.4. Calcula a raiz por `dirname "$0"` sem `-P` (vale o caminho pelo link).
3. Windows:
   - `usage.ps1` › `Find-NodeExe`: no pacote (existe `pacote.json` em `Split-Path $ROOT -Parent`), procura também `<pasta de instalação>\node\node.exe`, sendo a pasta = pai do pai de `notch2`.
   - `integration.ps1` › `Start-NodeTool`: no pacote, põe `NOTCH_APP_DIR = Split-Path $ROOT -Parent` no ambiente do processo (`$psi.EnvironmentVariables`).
4. Linux:
   - `usage.js` (spawn dos instaladores) passa `NOTCH_APP_DIR` (o do ambiente, ou `path.resolve(__dirname,'..','..')`) e `NOTCH_NODE_CMD = <appDir>/notch/claude/notch-node`.
   - `instalar.sh` (clone) exporta os dois antes de rodar o `instalar-hooks.js`.
   - **`notch.sh` exporta `NOTCH_APP_DIR`** (raiz pelo `pwd` lógico). É a única linha da IN2 no `notch.sh`.

**Testes da executora:**
- `instaladores.test.js` com casos novos:
  - sem variáveis, o comando é **byte a byte** o de hoje, e o `--verificar` dá `ok` num `settings.json` no formato do Avell;
  - `NOTCH_APP_DIR` por uma junção temporária (`cmd /c mklink /J`) grava o caminho da junção;
  - pasta sem `hook.js` sai com 1 e deixa o arquivo intacto;
  - `NOTCH_NODE_CMD` com espaço: aspas e `ok`; trocar de `node` para o lançador dá `opcoes-diferentes`, e reinstalar não duplica;
  - status line encadeada continua encadeada.
- `notch-node` no WSL: com node; com PATH mínimo e um Electron falso (script que imprime `$ELECTRON_RUN_AS_NODE`); sem nada (sai com 0 e escreve no stderr).
- `notch2/host/testes/instalador-node.test.ps1`: layout de pacote numa pasta temporária. `Find-NodeExe` acha `<inst>\node\node.exe` (arquivo falso, não roda). `Start-NodeTool` com `integrationSync` e um script `env-teste.js` falso que imprime o `NOTCH_APP_DIR`.
- `host-lint.ps1`, `cs-bundle.test.ps1`, `npm run check:hooks`, `test:hooks`.
- Linux `node --test` (os que cobrem `usage.js`).

### IN3 · Instalador › Instalar no Windows com um comando (parte 3 de 7) · G
**Objetivo:** a linha do §0 instala e atualiza (pasta, junção, atalhos, hooks, abre o notch). Clone sem mudança.

**Arquivos:**
- `scripts/instalar.ps1` (novo, **ASCII puro, sem BOM**).
- `scripts/notch-pacote.ps1` (novo, BOM): junção, versões, cópia e conferência do pacote, trava de teste.
- `scripts/notch.ps1`.
- `scripts/pacote-conteudo.json` (+`scripts/instalar.ps1`, `scripts/notch-pacote.ps1`).
- `scripts/testes/instalador.test.ps1`, `servidor-release.js` e `pacote-windows.smoke.ps1` (novos).
- `notch2/ui/src/contracts/files.ts`, `notch2/INSTALAR.md`, `CONTRATOS.md` §10.5 e §10.6 (layout, `instalacao.json`).

**`instalar.ps1`:** roda no 5.1 e no 7, por `iex` ou por `-File`.
- Parâmetros: `param([string]$Versao='', [switch]$Sim, [switch]$SoVerificar, [switch]$SemAbrir, [switch]$SemClaude, [string]$Log='')`, com `NOTCH_SIM` e `NOTCH_SEM_ABRIR` valendo o mesmo.
- **Sem `exit` no topo** quando veio por `iex` (`-not $PSCommandPath`: usar `return` ou `throw`). Senão fecha o terminal de quem colou o `irm | iex` direto.
1. Windows 64 bits; `FullLanguage` (senão: "política da empresa bloqueia; fale com o TI"); TLS 1.2.
2. Pasta = `NOTCH_INSTALL_DIR` ou `%LOCALAPPDATA%\Programs\Notch`. Versão atual = `atual\pacote.json`.
3. Release: `NOTCH_RELEASE_API`, ou `/releases/latest`, ou `/releases/tags/$Versao`. Sem o `notch-windows.zip`: "a release ainda está montando o pacote, tente em alguns minutos".
4. `-SoVerificar`: imprime a linha JSON do §4.7 e para (erro vira `erro`, código 0).
5. Mesma versão, ativa e íntegra: não baixa nada e vai direto ao passo 8.
6. Baixa o zip e o `.sha256` numa pasta temporária nova e confere com .NET (sem `Get-FileHash`); sem hash, não instala.
   - Extrai com `ZipFile` em `versoes\<v>.novo` (recusa entrada fora da pasta).
   - Confere `pacote.json` `versao` = tag e o `arquivos.sha256`.
   - `Get-ChildItem -Recurse -File | Unblock-File` em `try`.
   - Renomeia para `versoes\<v>`. Já existe e não é a ativa: apaga antes. É a ativa e estava estragada: usa `versoes\<v>-2`.
7. Imprime "Notch 2.0 v<v> baixado e conferido".
8. Abre `powershell.exe` (5.1) com `ProcessStartInfo`, **sem `PSModulePath`** e no mesmo console: `-NoProfile -ExecutionPolicy Bypass -File <versoes\v>\scripts\notch.ps1 -Acao Instalar` mais as opções. Espera e devolve o código.

**`notch.ps1` (modo pacote = existe `$RAIZ\pacote.json`):**
1. `$MUTEX_HOST` vem de `NOTCH_MUTEX_NAME`. `Assert-TestIsolation` quando `NOTCH_TESTE=1`.
2. Calcula a pasta de instalação e `$APP`:
   - `$RAIZ` em `...\versoes\<v>`: `$APP` = `...\atual`;
   - `$RAIZ` termina em `atual`: `$APP` = `$RAIZ`;
   - fora da pasta de instalação (zip extraído à mão): copia a árvore para `versoes\<v>` (com `Unblock-File`) e roda de novo de lá.
3. `Invoke-Instalar` no pacote, em ordem:
   - Requisitos.
   - `Test-PackageFiles` (`arquivos.sha256`; diferente = falha e para).
   - DLLs: Authenticode e `versao.txt`. Faltando, `baixar-webview2.ps1`.
   - **Ativar:** grava `anterior` = alvo atual da junção. Cria a junção `atual.novo`, depois `cmd /c rmdir atual` e renomeia.
   - Node: só o do sistema nesta parte; o portátil vem na IN6.
   - `Step-Claude` com `$env:NOTCH_APP_DIR = $APP`.
   - `Step-Shortcuts $APP`. A tarefa de logon é atualizada só se já existe.
   - `Write-InstallInfo` (§4.5).
   - `Remove-OldVersions`: mantém a ativa e a `anterior`; só apaga pasta dentro de `versoes\` que não seja ponto de nova análise; arquivo em uso fica para a próxima.
   - `Open-Notch` pelo `$APP`.
   - Não roda npm, git nem build.
4. `Atualizar` no pacote (Notch.cmd → 1, Sobre): roda `scripts\instalar.ps1` como filho no 5.1 (sem `PSModulePath`), repassando `-Sim`, `-SemAbrir`, `-SemClaude`, `-Log` e `-Versao`. O `notch.ps1` ganha o parâmetro `-Versao`.
5. **Migração e convivência:**
   - Antes de ativar, se o `instalacao.json` diz `tipo` clone (ou não tem `tipo`) com outra `raiz`: interativo pergunta "Trocar a instalação do clone (<raiz>) pela instalada? (S/n)"; com `-Sim`, troca. Depois avisa: "a pasta <raiz> não é mais usada; pode apagar".
   - No **clone**, se existir `<pasta>\atual`: aviso "há uma versão instalada; os atalhos vão voltar para o clone. Para tirar a instalada: Aplicativos instalados".
6. `Verificar` no pacote: pacote e arquivos, junção (alvo), versões guardadas, atalhos no `$APP`, `instalacao.json`.
7. Menu no pacote: "1 Atualizar (baixa a versão nova do GitHub)".

**Regra de ouro em `notch-pacote.ps1`:**
- Nunca `Remove-Item -Recurse` em junção nem em pasta que contenha uma: no 5.1 ele segue a junção e apaga o conteúdo do alvo.
- A junção sai só com `cmd /c rmdir "<link>"`.
- Toda remoção recursiva confere antes que o caminho está dentro de `<pasta>\versoes\` e não é ponto de nova análise.

**Testes da executora** (`instalador.test.ps1`, tudo em `%TEMP%`, `NOTCH_TESTE=1`, servidor `node servidor-release.js <pasta> <porta>` só em `127.0.0.1`, que serve o `instalar.ps1` e o zip como `application/octet-stream` sem charset):

| Caso | Esperado |
| :--- | :--- |
| a. A linha do §0 de verdade (`powershell -NoProfile -ExecutionPolicy Bypass -Command "...irm http://127.0.0.1:<p>/instalar.ps1 \| iex"`), com stdin redirecionado | `versoes\0.6.0`, `atual` aponta para lá, 4 atalhos nas pastas falsas apontando para `atual`, `instalacao.json` `tipo: pacote`, nada no `%LOCALAPPDATA%\Programs` real |
| b. Rodar de novo | "nada a fazer" sem baixar |
| c. Pacotes 0.6.1 e depois 0.6.2 (`-VersaoFalsa`) | troca de `atual`; com 0.6.2 a 0.6.0 é apagada e a 0.6.1 fica |
| d. `.sha256` errado | recusa; `atual` igual; sem `.novo` sobrando |
| e. Zip com `../x` | recusa |
| f. Arquivo do pacote mexido | `Verificar` acusa |
| g. `-SoVerificar` | JSON com `temNova` true e false |
| h. Migração: `instalacao.json` falso de clone (pasta temporária com `.git`) e `-Sim` | atalhos trocados e aviso da pasta antiga |
| i. Sentinela: junção para uma pasta com `sentinela.txt` e troca de versão | a sentinela continua lá |
| j. `instalar.ps1` rodado do pwsh 7 (se houver) com `PSModulePath` do 7 | o filho 5.1 roda `Get-AuthenticodeSignature` sem erro |
| k. `NOTCH_TESTE=1` sem uma das variáveis | sai antes de criar qualquer pasta |
| l. Clone (`Notch.cmd -Acao Verificar` no worktree) | mesmas linhas de hoje, mais o aviso da instalada quando existir |

Mais:
- Lint ASCII do `instalar.ps1` (nenhum byte > 0x7F, sem BOM).
- Parser nos 3 `.ps1`.
- `pacote-windows.smoke.ps1`: casos a, b e k contra um zip local, sem servidor (`NOTCH_RELEASE_API` = arquivo JSON via `file:`, só no 5.1), para o CI.

### IN4 · Instalador › Pacote pronto e comando único no Linux (parte 4 de 7) · G
**Objetivo:** `curl ... | sh` instala e atualiza sem Node, migra o `~/note-setup` e implementa o lado Linux do Sobre (§4.7).

**Arquivos:** os da tabela do §3, `CONTRATOS.md` §8.5 e §10.

**`instalar-linux.sh`:** POSIX `sh` (dash), tudo numa função `main "$@"` na última linha, sem perguntas (o stdin é o próprio script).
- Opções: `--versao vX`, `--so-verificar`, `--desinstalar [--apagar-dados]`, `--sem-abrir`.
1. Conferências:
   - `uname -m` = `x86_64`;
   - `XDG_SESSION_TYPE=wayland`: erro ("Wayland não funciona; entre numa sessão X11");
   - `curl` (ou `wget`), `tar`, `sha256sum`, `unzip` (ou `python3`).
2. `INSTALL` e `DATA` (§4.3). Tag: `--versao` ou o `"tag_name"` do JSON da API (por `sed`). Anexos em `${NOTCH_RELEASE_BASE}/<tag>/<nome>`.
3. `--so-verificar`: a linha JSON do §4.7 (`printf`).
4. Baixar e conferir:
   - baixa num `mktemp -d` e confere o sha256;
   - lista o tar e recusa caminho absoluto ou com `..`;
   - extrai em `versoes/<v>.novo`, roda `sha256sum -c --quiet arquivos.sha256`, lê a `versao` do `pacote.json` (tem de bater com a tag) e faz `mv` para `versoes/<v>`.
5. Electron:
   - se falta `electron/<ev>/electron`: baixa o `electronUrl`, confere o `electronSha256` e extrai em `electron/<ev>.novo`;
   - com `python3`: `chmod +x electron chrome-sandbox chrome_crashpad_handler`;
   - `mv` para `electron/<ev>`;
   - cria o link `versoes/<v>/electron -> ../../electron/<ev>`;
   - apaga os Electron que nenhuma versão guardada usa.
6. Ativa (`ln -s` + `mv -T`) e grava `anterior`. Grava o lançador estável `$INSTALL/notch`: `exec "$(dirname "$0")/atual/notch2/linux/notch.sh" "$@"`.
7. Hooks: com `~/.claude` ou `NOTCH_CLAUDE_SETTINGS`, `NOTCH_APP_DIR=$INSTALL/atual NOTCH_NODE_CMD=$INSTALL/atual/notch/claude/notch-node <notch-node> instalar-hooks.js`. A status line só é regravada se já for a do notch (`--verificar` diz `ours` ou `chained`).
8. Regrava os `.desktop` (início automático e "Notch (reabrir)") com `Exec="$INSTALL/notch"`.
9. Grava o `instalacao.json` (§4.5).
10. i3, **nunca edita**. Lê `~/.config/i3/config` e `~/.i3/config`:
    - já tem `gustavo-notch/notch`: "ok";
    - tem `notch2/linux/notch.sh`: imprime "troque a linha X por `exec --no-startup-id "$HOME/.local/share/gustavo-notch/notch"`";
    - tem `dex --autostart` ativo e o `dex` está instalado: "o i3 já abre pelo .desktop";
    - nenhum desses: imprime a linha.
11. Migração: existe `~/note-setup/notch2/linux/notch.sh`, ou o `.desktop` antigo apontava para outra pasta: avisa que a pasta antiga não é mais usada. **Nunca apaga.**
12. Limpa as versões (mantém a ativa e a `anterior`).
13. Abre, salvo `--sem-abrir`, `NOTCH_SEM_ABRIR` ou sem `DISPLAY`: `setsid "$INSTALL/notch" --reabrir >/dev/null 2>&1 &`.
14. `--desinstalar`:
    - SIGTERM pelo `notch-linux.pid`;
    - `--remover` dos hooks (e da status line, se for a do notch);
    - apaga os `.desktop`;
    - `rm -rf "$INSTALL"`, só se ele tem `atual` e `versoes`;
    - os dados só com `--apagar-dados`;
    - imprime a linha do i3 a tirar.

**`notch.sh`:**
- Electron = `$DIR/node_modules/electron/dist/electron`; sem ele, `$DIR/../../electron/electron` (o link da versão).
- **`--reabrir` passa a fechar por SIGTERM** o processo do pid (o `main.js` já trata SIGTERM com `app.quit`), espera 15 s, depois `kill -9`, e abre este.
- Motivo: o `app.relaunch()` de hoje reabriria a versão **antiga** depois de uma atualização ou de uma migração.
- O `second-instance --reabrir` do `main.js` fica, por compatibilidade com lançadores velhos.

**`main.js` e `install-info.js`:**
- `readInstall(appDir)` (pacote ou clone, tag e commit do `pacote.json`) e `parseCheck(text)` (última linha JSON).
- No `about`: `install`, `update` e `commit`.
- `checkUpdate`: spawn `sh instalar-linux.sh --so-verificar`, até 20 s; automático ao abrir o Sobre se passou de 6 h.
- `installUpdate`: spawn `sh instalar-linux.sh` com `detached: true`, `unref()` e stdout e stderr em `DATA/atualizar.log`; `updating: true`.
- No clone, os dois são ignorados.
- `diagnostico.js`: linha "Instalação: pacote v… em … / clone em …".

**`LEIAME.md`:** o comando novo em primeiro lugar, atualizar e desinstalar, migração do `~/note-setup`. O caminho do clone vai para "Desenvolver".

**Testes da executora:**
- `testes/instalar-linux.test.sh` no **WSL (Ubuntu)**, com `HOME` e `XDG_*` temporários, `NOTCH_RELEASE_API` e `NOTCH_RELEASE_BASE` em `file://`, pacote montado pelo `montar-pacote.sh` com `--electron-url` de um zip falso (o `electron` é um script que grava os argumentos e o `ELECTRON_RUN_AS_NODE`), `NOTCH_CLAUDE_SETTINGS` temporário e `--sem-abrir`:
  1. instala;
  2. de novo, nada a fazer;
  3. versão nova troca `atual` sem baixar o Electron de novo;
  4. sha errado recusa;
  5. tar com `../` recusa;
  6. migração: `~/note-setup` falso, `.desktop` velho e `~/.config/i3/config` com a linha velha. O `.desktop` é regravado, o i3 tem o **mesmo sha256 antes e depois** e a mensagem de troca aparece;
  7. `--so-verificar`;
  8. `--desinstalar` tira tudo e deixa os dados;
  9. Wayland recusa.
- `shellcheck -s sh` se houver no WSL.
- `node --test testes/install-info.test.js` e os testes que cobrem o `main.js`.
- `pacote-linux.smoke.sh`: casos 1, 2 e 8, para o CI.
- **Medir:** o tempo de `notch-node hook.js SessionStart` com o Electron de verdade (o da main) e sem node no PATH, 10 vezes. Anotar a mediana na entrega.

### IN5 · Instalador › Aplicativos instalados e desinstalar no Windows (parte 5 de 7) · M
**Objetivo:** o notch aparece em Configurações › Aplicativos instalados, e o Desinstalar do pacote tira tudo menos os dados (que só saem se a pessoa pedir).

**Arquivos:**
- `scripts/notch-pacote.ps1`: `Set-UninstallEntry` e `Remove-UninstallEntry`, que gravam no `NOTCH_FAKE_REGISTRY` nos testes.
- `scripts/notch.ps1`.
- `scripts/notch-atalhos.ps1`: `IconLocation` = `notch.ico`; o estado do atalho passa a comparar também o ícone (no Avell os atalhos são regravados uma vez).
- `notch2/notch.ico` (novo: pílula preta de 16 a 256 px, ICO com PNG dentro, gerado por um script descartável na pasta temporária; só o `.ico` entra).
- `pacote-conteudo.json` (+ico), `testes/instalador.test.ps1`, `INSTALAR.md`, `CONTRATOS.md` §10.7.

**Passos:**
1. No pacote, o Instalar grava ou atualiza a entrada do §4.6 (`EstimatedSize` = tamanho da versão ativa mais o `node\`).
2. Desinstalar no pacote:
   1. fechar (como hoje);
   2. atalhos e tarefa;
   3. hooks e status line (**antes** de apagar o node);
   4. dados (s/N);
   5. programa:
      - `Set-Location $env:TEMP`;
      - `cmd /c rmdir` na `atual`;
      - `Remove-Item -Recurse` em `versoes` e `node`, com a conferência do §IN3;
      - a pasta sai se ficar vazia;
      - arquivo em uso vai para a lista "apague depois";
   6. remove a entrada do registro.
   - "Nunca apaga o repositório" continua só no clone.
3. `Verificar` mostra a entrada (versão certa? aponta para `atual`?).

**Testes da executora:**
- Instalar grava a entrada no JSON falso, com `DisplayVersion` e `UninstallString` certos.
- `Desinstalar -Sim`: some a entrada, os atalhos, a pasta da instalação e os hooks do `settings.json` temporário; os dados ficam.
- Sentinela fora da pasta intacta.
- Arquivo travado (aberto pelo próprio teste) entra no "apague depois" sem derrubar o resto.
- Parser e `atalhos` sem regressão (`Get-NotchShortcutStatus` com e sem ícone).

### IN6 · Instalador › Node portátil no Windows (parte 6 de 7) · P
**Objetivo:** sem Node no sistema, a integração com o Claude Code e a ponte do celular funcionam sem admin.

**Arquivos:** `scripts/notch.ps1`, `scripts/notch-pacote.ps1` (PATH do usuário e aviso de mudança), `testes/instalador.test.ps1`, `INSTALAR.md`, `CONTRATOS.md` §10.

**Passos:**
1. No pacote, sem node ≥ 20.19 (`Find-NodeTool`, que passa a procurar também `<pasta>\node\node.exe`) e sem `nodeOrigem: recusado` com `-Sim`:
   - pergunta: "A integração com o Claude Code e o celular precisam do Node.js. Baixar o Node.js portátil oficial (nodejs.org, v<x>, ~35 MB, sem admin)? (S/n)".
2. Baixar e conferir:
   - baixa o `nodeUrl` do `pacote.json`, confere o `nodeSha256` e extrai **só** `node-v…-win-x64/node.exe` para `node\node.exe.novo`;
   - Authenticode `Valid` com `O=OpenJS Foundation` (ou `Node.js Foundation`); senão apaga e avisa;
   - troca pelo antigo (em uso: fica o antigo, com aviso); grava `node\versao.txt`.
3. PATH do usuário:
   - lê `HKCU\Environment\Path` **sem expandir** (`DoNotExpandEnvironmentNames`);
   - acrescenta `%LOCALAPPDATA%\Programs\Notch\node` (o literal, se a pasta foi trocada) se não está lá;
   - grava como `ExpandString` (o `[Environment]::SetEnvironmentVariable` vira `REG_SZ` e expande tudo; não usar);
   - avisa os programas por `SendMessageTimeout(HWND_BROADCAST, WM_SETTINGCHANGE, 0, "Environment")`, por `Add-Type` em C# 5; pula com `NOTCH_FAKE_REGISTRY`;
   - também põe no `$env:PATH` deste processo.
   - Mensagem: "Feche e abra de novo o VS Code, os terminais e o Claude Desktop".
   - Node do sistema mais velho que 20.19 na frente do PATH: aviso de que ele vence o portátil.
4. `instalacao.json` `nodeOrigem`. Desinstalar tira a pasta do PATH e o `node\`.

**Testes da executora:**
- O servidor falso serve um zip com uma **cópia do `node.exe` assinado da máquina**, e o `pacote.json` falso traz o sha desse zip: instala; PATH no JSON falso uma vez só (rodar duas vezes não duplica).
- Um `node.exe` falso sem assinatura (arquivo de texto, nunca executado): recusa.
- Recusar (interativo simulado) e depois `-Sim`: não pergunta de novo.
- `Desinstalar` limpa o PATH falso.
- O `REG_EXPAND_SZ` é preservado (o JSON falso guarda o tipo).

### IN7 · Instalador › Atualizar pelo notch (parte 7 de 7) · M
**Objetivo:** no pacote, o Sobre mostra "Procurar versão nova" e "Atualizar para X". No clone, fica como hoje.

**Arquivos:** os da tabela do §3 e `CONTRATOS.md` §2 (`about`, §4.7).

**Host (`maintenance.ps1`):**
- `$MAINT_PACKAGE` = existe `pacote.json` na raiz.
- No `Send-About`, entram `install` e `update`.
  - **Variáveis calculadas antes, começando em `$null`; nada de `$(if ...)` direto na tabela** (lição do `{}` no JSON; o `host-lint` barra).
  - `commit` e `tag` vêm do `pacote.json`.
- `checkUpdate`: `Start-MaintProcess $PS51 @('-NoProfile','-ExecutionPolicy','Bypass','-File',<APP>\scripts\instalar.ps1,'-SoVerificar')`, lê a última linha JSON e manda o Sobre de novo. No `about`, dispara sozinho se o pacote não conferiu nas últimas 6 h.
- `installUpdate`: como o `Start-NotchUpdate`, mas a linha é `conhost --headless powershell ... -File <APP>\scripts\instalar.ps1 -Sim -Log atualizar.log`. O `Get-MaintUpdateError` continua lendo o mesmo log, com as mesmas marcas `[FALHA]` e `RESULTADO:`; o `instalar.ps1` imprime as duas.
- `update` e `pullUpdate` são recusados no pacote.

**Interface:**
- `lib/about.ts`: tipos.
- `lib/about-update.ts` (novo, puro, com teste): estado → texto e ação da linha.
- `settings-about.tsx`, só no pacote:
  - esconde "Recompilar e reabrir" e "Puxar do GitHub";
  - mostra uma linha que, conforme o estado, é:
    - "Procurar versão nova" (`idle`);
    - "Procurando…" (`checking`, com spinner);
    - "Atualizado · conferido às 14:02" (`current`);
    - "Atualizar para 0.7.1 · baixa do GitHub, confere e reabre" (`available`);
    - "Não consegui falar com o GitHub" (`error`, clicar tenta de novo);
  - "Commit" vira "abc1234 · release v0.7.0".
- `use-about.ts`: `installUpdate` liga o `updating` na hora, como o `update`.
- `settings-index.ts`: entrada `about.checkUpdate` para a busca dos Ajustes.
- Cenas novas em `tools/scenes/sobre.mjs`: `sobre-pacote-atualizado`, `sobre-pacote-versao-nova`, `sobre-pacote-erro` e `sobre-clone` (igual a hoje).

**Testes da executora:**
- `manutencao-pacote.test.ps1` com `maintSync`, `$ROOT` num pacote temporário e um `instalar.ps1` falso que imprime JSON:
  - `checkUpdate` → `available`, `current`, `error` (JSON quebrado e tempo esgotado);
  - `installUpdate` recusado sem `available`;
  - `pullUpdate` recusado no pacote;
  - o `about` sem `{}` nos campos `null` (`ConvertTo-Json` conferido).
- `host-lint.ps1`, `cs-bundle.test.ps1`.
- Interface: `npx tsc -b --noEmit`, `npm run lint` e `node --test` do `about-update`. As cenas ficam escritas, sem rodar (a orquestradora roda).

## 6. Ritual da release (orquestradora, com ok do Gustavo)
1. **Versão igual em três lugares:** `$VERSION` em `notch2/host/notch2.ps1` (Edit tool, BOM) e `npm version X --no-git-tag-version` em `notch2/ui` e `notch2/linux`. Sem isso o job `versao` falha.
2. **Na main:**
   - build, lint e testes;
   - `scripts\montar-pacote.ps1` numa pasta temporária;
   - `scripts\testes\instalador.test.ps1`;
   - no WSL, `notch2/linux/testes/instalar-linux.test.sh`.
3. **Commit, push, tag e push da tag:** `git tag -a vX -m "Notch 2.0 vX"`, depois `git push origin vX`.
4. **Notas** do `docs/release-notas-modelo.md` num arquivo fora do repositório: `gh release create vX --verify-tag --title "Notch 2.0 vX" --notes-file <notas>`. **Sem `--prerelease` e sem `--draft`**: o `/releases/latest` ignora os dois.
5. **Acompanhar** com `gh run watch` (~5 a 8 min). Enquanto roda, o comando diz "a release ainda está montando o pacote" (esperado).
6. **Conferir:**
   - `gh release view vX --json assets` lista **10 anexos** (§4.1);
   - baixar numa pasta vazia, comparar com `Get-FileHash` e com `sha256sum`;
   - rodar a linha do §0 numa máquina de teste.
7. **Se der problema:**
   - o workflow caiu por infraestrutura: `gh workflow run release-ui.yml -f tag=vX`;
   - corrigiu código: tag nova;
   - para esconder rápido: `gh release edit vX --draft=true`. O "latest" volta para a anterior, e o Sobre deixa de oferecer a versão.

## 7. Roteiro no notch real (orquestradora; junta as partes numa rodada)
1. **Avell, Smart App Control ligado, ensaio isolado (antes da release):** é o teste que importa para o SAC.
   - Fechar o notch real (~10 min).
   - Montar o pacote da main e servir em `127.0.0.1`.
   - Rodar a linha do §0 com `NOTCH_RELEASE_API` do servidor e `NOTCH_TESTE=1` (pastas temporárias de instalação, dados, atalhos, registro falso e `NOTCH_TASK_NAME`), **sem** o "sem abrir". O mutex está livre porque o notch real está fechado.
   - Conferir:
     - nenhum bloqueio do SAC (Segurança do Windows › Histórico de proteção);
     - o host abre de `<temp>\Notch\atual`, com log na pasta temporária;
     - Sobre: pacote, "Procurar versão nova";
     - trocar para uma 0.6.1 falsa pelo Sobre: o notch reabre na nova.
   - Fechar o de teste e reabrir o real pelo Menu Iniciar. Os atalhos reais não mudaram (conferir com `Notch.cmd -Acao Verificar` do clone).
2. **Avell, clone:** `Notch.cmd` → 1 diz "nada a fazer" nos hooks (`node "<repo>/..."`, igual ao de hoje), e o Sobre continua com Recompilar e Puxar.
3. **Depois da release, PC Windows limpo** (amigo ou conta nova):
   - a linha do §0 colada no **cmd**, depois no **PowerShell 5.1**, depois no **pwsh 7**: 1ª instala, 2ª "nada a fazer";
   - Aplicativos instalados mostra "Notch 2.0 <versão>" com ícone;
   - Claude Code aberto **depois** da instalação: mascote reage, permissão chega no notch, status line no terminal. Com Node portátil, conferir também sem Git Bash, se der;
   - na release seguinte: Sobre › Atualizar;
   - por fim: desinstalar por Configurações, com os dados mantidos.
4. **Quem instalou pelo clone (Windows):** a linha do §0 troca os atalhos e os hooks e avisa da pasta antiga; o notch reabre do `atual`.
5. **Linux do amigo (`~/note-setup`):** `curl ... | sh`.
   - O notch antigo fecha e o novo abre do `~/.local/share/gustavo-notch`.
   - A mensagem do i3 manda trocar a linha; depois de trocar e `mod+Shift+r`, reiniciar a sessão abre o notch.
   - `notch --diagnostico` mostra "pacote"; os hooks funcionam sem Node.
   - Na release seguinte: Sobre › Atualizar.

## 8. Riscos
- **SAC e a marca da internet** (`.ps1` e `.cmd` estão na lista oficial): só se baixa por PowerShell ou curl, com `Unblock-File` de garantia. O zip pelo navegador não é o caminho recomendado. Teste 7.1 com o SAC ligado.
- **`irm` de anexo `octet-stream`** (texto, charset, BOM): `instalar.ps1` em ASCII, com lint; o ensaio a serve assim de propósito. **Não verificado** antes do ensaio.
- **`Remove-Item -Recurse` do 5.1 segue junção:** só `cmd /c rmdir` e conferência de caminho; teste da sentinela.
- **`__dirname` resolve link:** sem `NOTCH_APP_DIR` os hooks apontariam para a pasta da versão e quebrariam na limpeza; testado na IN2.
- **PATH novo invisível para apps abertos:** aviso, e o mascote só vale em sessões novas (já é assim com os hooks). Node antigo do sistema na frente do PATH: aviso.
- **EDR ou antivírus de empresa estranha `irm | iex`:** pode barrar. Não contornar; o `INSTALAR.md` explica o caminho do zip (`Unblock-File` e depois `Notch.cmd`) e diz para falar com o TI.
- **Janela entre publicar e anexar** (~5 a 8 min): mensagem clara, e o `-SoVerificar` só diz `temNova` com o anexo pronto.
- **API do GitHub sem token (60 por hora por IP):** a conferência do Sobre fica guardada por 6 h; o erro vira "Não consegui falar com o GitHub".
- **Linux:**
  - **Não verificado:** `unzip` faltando no Mint (há o `python3` com `chmod`) e o sandbox do Electron (`chrome-sandbox`, namespaces do usuário no Mint 22). O sandbox fica igual ao de hoje.
  - Electron como node pode ficar lento por hook: medido na IN4.
- **Duas instalações na mesma máquina** (clone e pacote): avisos nos dois sentidos e o último a instalar fica com os atalhos.
- **`notch-ui-dist.zip`** precisa continuar saindo enquanto existir clone sem Node.

## 9. Perguntas para o Gustavo (cada uma com a recomendação)
1. **Node portátil:** sem Node no PC, o instalador baixa o Node oficial do nodejs.org (conferido por sha256 e assinatura), guarda em `Programs\Notch\node` e põe a pasta no **PATH do usuário**. É exceção à regra "instalar só pelo winget", porque o Node do winget é por máquina e pede admin. **Recomendo: sim**, perguntando na instalação (padrão sim) e com desinstalar que desfaz tudo.
2. **Quem já instalou pelo clone (amigos, Windows e Linux):** o comando novo assume os atalhos, o início automático e os hooks sozinho, e só avisa que a pasta antiga pode ser apagada (nunca apaga). **Recomendo: sim.** O Avell continua no clone e **nunca** roda o comando, salvo no ensaio isolado.
3. **Conferir versão nova sozinho:** ao abrir o Sobre, no máximo a cada 6 h, sem nada periódico e sem atualizar sem clique. **Recomendo: sim.** Atualizar continua sendo sempre um clique.
4. **Nomes:** pastas `%LOCALAPPDATA%\Programs\Notch` e `~/.local/share/gustavo-notch`; em Aplicativos instalados, "Notch 2.0", editor "GustavoSatig". **Recomendo esses**, porque seguem o nome que os dados já usam e não colidem com outro "notch".
5. **Onde testar:** ensaio isolado no Avell com o SAC ligado (fechar o notch real por ~10 min), mais um PC Windows limpo de um amigo e o Linux do amigo do `~/note-setup` depois da release. **Recomendo: sim.** O ThinkPad fica de fora porque é máquina de desenvolvimento e está com o SAC desligado.

## 10. Fontes
- Extensões que o Smart App Control bloqueia quando vêm da internet: https://support.microsoft.com/en-us/topic/smart-app-control-has-blocked-an-app-with-a-dangerous-file-extension-60343058-66f2-4548-b978-e484e13abe89
- `PSModulePath` ao abrir o Windows PowerShell pelo 7: https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_psmodulepath?view=powershell-7.5
- Script enforcement e ConstrainedLanguage no App Control: https://learn.microsoft.com/en-us/windows/security/threat-protection/windows-defender-application-control/design/script-enforcement
- Hooks do Claude Code (shell no Windows: Git Bash, senão PowerShell; campos `shell` e `args`): https://code.claude.com/docs/en/hooks.md
- Status line do Claude Code (Git Bash ou PowerShell, barras `/`): https://code.claude.com/docs/en/statusline
- Downloads e a marca da internet: https://textslashplain.com/2016/04/04/downloads-and-the-mark-of-the-web/
