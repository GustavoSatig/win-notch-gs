# Plano: Nome › Notch no lugar de Notch 2.0

> **Estado (25/12/2026): parcial.** Plano escrito, falta executar. Entra por último, depois das quatro fases que estão no quadro. Vale sobre qualquer status abaixo.

> Escrito em 25/12/2026, base `main` em `95af75a`. Só leitura: nada foi alterado nem buildado.
> **[V]** = conferido no código ou nesta máquina. **[S]** = suposição, conferir antes de depender.
> Âncora: **NN1**. Sessão: `Hub - notch #151`. Sem slot de prévia novo.
> Lidos: `CLAUDE.md`, `executor.md`, `docs.test.mjs`, `docs/quadro.md`, `docs/release-notas-modelo.md`. Só por trechos: `NOTCH2.md`, `CONTRATOS.md`, `INSTALAR.md`, `LEIAME.md`, `mao-rapida.md`.

## 1. A fase

| Âncora | Nome | Tam. | Host? | Depende de |
|---|---|---|---|---|
| NN1 | Nome › Notch no lugar de Notch 2.0 (parte 1 de 1) | M em arquivos, P em lógica | **sim** (só textos e títulos) | VPN caiu, última aba, atalho do Modo Jogo e bateria do celular já na main |

**Objetivo:** o produto se chama **Notch** em tudo o que alguém lê. A numeração segue: a próxima é a 0.10.0.

**Fica como está**
- Identificadores: `notch2/`, `notch2.ps1`, `notch2.vivo`, `notch2.log`, `notch2-ui`, `[Notch2.*]`, `Notch2DockAppBar`, `Local\gustavo-notch2`, `Local\notch-instalador`, `GustavoSatig.Notch`, `gustavo-notch`, `notch-linux`.
- O nome do arquivo `NOTCH2.md`: é citado por `CLAUDE.md`, `PLAN.md`, `docs/README.md` e `.claude/agents/*` [V].
- Registro da época: `LOG.md`, `docs/historico/`, `docs/planos/`, releases publicadas e `PLAN.md` (4 linhas; lá "2.0" separa este notch do antigo `notch/notch.ps1`).

**Fora:** subir a versão, mudar ícone, renomear pasta ou repositório, reescrever textos além do nome.

**Tamanho hoje [V]:** 140 ocorrências em 67 arquivos, sem `LOG.md`, `docs/historico/` e `docs/planos/`.

| Quem | Ocorrências | Arquivos |
|---|---|---|
| Executora | 122 | 60 |
| Orquestradora na junção (`README.md`, `NOTCH2.md`, `docs/quadro.md`) | 3 | 3 |
| Patch com o ok do Gustavo (`CLAUDE.md`, `.claude/agents/*`) | 11 | 3 |
| Fica (`PLAN.md`) | 4 | 1 |

## 2. Decisões

### 2.1 O título das janelas muda

"Notch 2.0" vira **"Notch"** e "Notch 2.0 Dock" vira **"Notch Dock"**.

**Onde alguém lê o título hoje**
- Alt+Tab e barra de tarefas: não aparece. As janelas são `TOOLWINDOW` e `ShowInTaskbar = false` [V] (`window.ps1:18`, `Set-NotchWindowStyle`).
- Gerenciador de Tarefas ("WebView2: título") e Narrador [S].
- Linux: `xprop`, barras e trocadores que listam a janela [S].

**Quem acha a janela pelo título**

| Quem | Hoje | Vira |
|---|---|---|
| `scripts/diag-clique-jogo.ps1:137` | `FindWindow(null, "Notch 2.0")` [V] | classe + título exato (abaixo) |
| `notch2/linux/diag-desktop.js:111` | `title === 'Notch 2.0 Dock'`, já filtrado pela classe `notch-linux` [V] | `/ Dock$/.test(title \|\| '')`: vale também com um notch antigo aberto |
| `notch2/linux/testes/desktops/casos.js:81` e `:208` | classe + **começo** do título [V] | classe + título **exato** `'Notch'`; senão casa com "Notch Dock" |
| `scripts/janela/janela.cs:1079` | título da própria janela do instalador [V] | `Notch - Instalador`, igual ao `janela.xaml:3` |
| `CLAUDE.md:43` (teste com SendKeys) | olha o título | classe + processo (seção 7) |

**Não usam o título do notch [V]**
- `medir-notch.ps1`: linha de comando.
- `vigia.ps1`: mutex.
- `-Reabrir`: arquivo `reabrir.pedido` e mutex.
- `game.ps1:122`: pula o próprio processo.
- `apps.cs`: pula o próprio processo.
- `FindWindowContaining`: procura o projeto no título do VS Code.
- picom e i3 no `LEIAME.md` e no `instalar.sh`: a regra é pela classe `notch-linux`. **Ninguém precisa mexer no config dele.**

**Por que só o título não basta:** `FindWindow` não diferencia maiúsculas, então "Notch" casaria com uma pasta "notch" aberta no Explorer. A classe do host é `HwndWrapper[DefaultDomain;...]` [V, lida do notch aberto]; a do Explorer é outra.

Trecho para o `diag-clique-jogo.ps1` (C# 5; acrescentar o `DllImport` de `GetWindowText`, que o script não tem):
```csharp
/// <summary>Janela principal do notch: WPF (classe HwndWrapper[...]) com o título exato. Só o título casaria com uma pasta "notch" no Explorer</summary>
static IntPtr FindNotch() {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (!Cls(h).StartsWith("HwndWrapper[", StringComparison.Ordinal)) return true;
        StringBuilder t = new StringBuilder(64);
        GetWindowText(h, t, 64);
        if (t.ToString() != "Notch") return true;
        found = h; return false;
    }, IntPtr.Zero);
    return found;
}
```
Conferir se `Cls` devolve a classe inteira, sem cortar.

**Linux:** com `<title>` no HTML, o Electron ignora o `title` da janela [V, `electron.d.ts:4493`]. O título principal vem do `notch2/ui/index.html:6`. Trocar `index.html` e `window.js` juntos.

### 2.2 Atualizar da 0.9.0 para a 0.10.0

Quem grava é o código novo: o `instalar.ps1` baixa o pacote e chama o `notch.ps1` da versão nova [V].

| O que | Nome ou chave | Ao atualizar |
|---|---|---|
| Aplicativos instalados | chave fixa `GustavoSatig.Notch`, igual na 0.9.0 [V] | `DisplayName` é regravado sempre [V]. Não duplica |
| Atalhos (4) | arquivos `Notch*.lnk`, iguais desde a 0.5.0 [V] | **a dica ficaria velha**: `Get-NotchShortcutStatus` não compara a descrição [V]. Corrigir |
| Tarefa agendada | "Notch (abre ao entrar no Windows)", igual [V] | **a descrição ficaria velha** [V]. Corrigir |
| Mutex e `-Reabrir` | iguais [V] | nada muda |
| `.desktop` do Linux | `gustavo-notch.desktop`, igual na 0.9.0 [V] | regravados em toda instalação [V] (`instalar-linux.sh:581`) |
| `Instalar-Notch.exe` já baixado | é um arquivo da pessoa | continua com o nome velho e instala a versão nova normalmente |
| Pacotes do Neko já importados | cópia na pasta de dados | continuam "por Notch 2.0"; não mexer nos dados dela |

**Atalhos:** `Get-NotchShortcutStatus` passa a comparar também `$l.Description -ceq $s.desc`. Diferente = `errado`, e o Instalar regrava. A descrição com acento volta igual na leitura [V, atalho de teste, página 1252]; em outra página de código, [S].

**Tarefa:** `Get-NotchLogonTaskState` **não muda**. No `Install-NotchLogonTask`, com estado `ok` e descrição diferente, trocar só a descrição e devolver `atualizada`:
```powershell
$t = Get-NotchLogonTask
$t.Description = $NOTCH_TASK_DESC
[void](Set-ScheduledTask -InputObject $t)
```
- Não usar `Register-ScheduledTask -Force` nesse caso: ligaria de novo uma tarefa que a pessoa desligou [S].
- A descrição vira a constante `$NOTCH_TASK_DESC`, usada nos dois lugares.
- `Set-ScheduledTask` sem admin na tarefa do próprio usuário: [S], o teste confirma.
- No clone o Instalar não mexe na tarefa [V] (`notch.ps1:693`). Quem usa clone roda `iniciar-com-windows.ps1 -Tarefa` uma vez.

**Desinstalar cruzado:** cada versão se desinstala pela própria pasta `atual`, por chave, arquivo e nome de tarefa que não mudam [V].
- Instalar a 0.9.0 por cima da 0.10.0 devolve "Notch 2.0" à lista, sem duplicar.
- As dicas dos atalhos ficam "Notch", porque a 0.9.0 não as compara.

### 2.3 Celular
Nada a fazer. `manifest.webmanifest`, `phone.html` e o título da página já são "Notch" [V]. O app instalado não muda e não precisa reinstalar.

### 2.4 Release e novidades
- `docs/release-notas-modelo.md`: o corpo começa com `## Notch vX.Y.Z` e o título do `gh release create` vira `"Notch vX"`.
- `scripts/notas-release.mjs`: não muda; não tem o nome.
- **Tag antiga não quebra:** o workflow usa o código da própria tag [V]. Nas tags até a v0.9.0 o `novidades.json` não existe e o passo é pulado [V].
- Rodar o gerador na main para a 0.9.0 passa a dar "Notch v0.9.0". Não republicar notas antigas.
- **`novidades.json`: sem item.** A 0.10.0 já tem 12, o teto [V]. O cartão já diz "Notch atualizado para a 0.10.0".

## 3. Tabela de trocas

Regra: tirar o " 2.0" e manter o resto da frase. Só o que foge disso traz o texto novo. As linhas são de `95af75a`; depois das quatro fases, localizar pelo texto.

### 3.1 O que a pessoa lê

| Arquivo:linha | O que vira |
|---|---|
| `notch2/host/window.ps1`:12 | `'Notch'` |
| `notch2/host/dock-window.ps1`:139 | `'Notch Dock'` |
| `notch2/host/notch2.ps1`:1, 48 | comentário; `O Notch já está aberto.` |
| `notch2/ui/index.html`:6 | `<title>Notch</title>` |
| `notch2/ui/src/components/settings-about.tsx`:117 | `Notch` |
| `notch2/exemplos/neko/coelho.json`:5, `flor.json`:5 | `"author": "Notch"` |
| `scripts/notch-pacote.ps1`:1, 273 | comentário; `DisplayName` = `'Notch'` |
| `scripts/notch-atalhos.ps1`:1, 46, 47, 48, 181 | comentário; descrições: `Notch`; `Abre o Notch (se já estiver aberto, fecha e abre de novo)`; `Instalar, atualizar, verificar ou desinstalar o Notch`; tarefa `Abre o Notch logo depois do logon (...)` |
| `scripts/notch.ps1`:1, 706, 812, 898, 910, 932, 971, 1009, 1097, 1169, 1183, 1232 | regra |
| `scripts/instalar.ps1`:1, 187, 251, 259, 295 | regra; **só ASCII, sem BOM** |
| `scripts/iniciar-com-windows.ps1`:1, 32 | regra |
| `scripts/medir-notch.ps1`:1, 336 | regra |
| `scripts/janela/janela.xaml`:3, 99, 129 | `Notch - Instalador`; `Notch &#x2014; Instalador`; `Notch` |
| `scripts/janela/janela.cs`:1, 853, 1035, 1042 | comentário; `"Notch " + verbo`; `Title = "Notch - Instalador"` (igual ao XAML); mensagem de erro |
| `scripts/janela/janela.modelo.ps1`:1, 33 | regra; **só ASCII** |
| `scripts/janela/montar-janela.ps1`:1, 76, 77, 79 | comentário; `AssemblyTitle`, `AssemblyDescription`, `AssemblyProduct` |
| `scripts/janela/Instalar-Notch.manifest`:4 | `Instalador do Notch` |
| `notch2/linux/instalar-linux.sh`:2, 38, 231, 438, 574 | regra; o `Comment` vira `Notch: Claude Code, mídia e sistema` |
| `notch2/linux/instalar.sh`:2, 41 | regra; mesmo `Comment` |
| `notch2/linux/package.json`:5 | regra |
| `notch2/linux/window.js`:47, 76 (duas) | `'Notch'`, `'Notch Dock'` |
| `notch2/linux/main.js`:3, 703 | comentário; `'Notch Dock'` |

### 3.2 Documentos vivos

| Arquivo:linha | O que vira |
|---|---|
| `notch2/INSTALAR.md`:1, 34, 191, 249 | regra |
| `notch2/linux/LEIAME.md`:1 | regra |
| `notch2/CONTRATOS.md`:1, 1247, 1364, 1387 | regra. Na linha "Janela" da tabela Windows/Linux (833), acrescentar: títulos `Notch` e `Notch Dock`; quem procura a janela usa classe + título, nunca só o título. No trecho dos atalhos (1259): a descrição também é comparada |
| `docs/README.md`:1, 18 | regra |
| `docs/feito.md`:23 | `Notch (base)` |
| `docs/refatoracao-modos-notch-dock.md`:3 | regra |
| `docs/release-notas-modelo.md`:1, 3, 17 | regra |
| `README.md`:1, `NOTCH2.md`:1, `docs/quadro.md`:16 | **orquestradora, na junção** (seção 6) |

### 3.3 Só comentário

| Arquivo:linha |
|---|
| `notch/claude/hook.js`:3, 16, 54, 443 |
| `notch/claude/instalar-hooks.js`:40 |
| `notch/claude/statusline.js`:1 |
| `notch2/api/notch-acao.cmd`:2 |
| `notch2/api/notch-acao.ps1`:1 |
| `notch2/api/notch-aviso.ps1`:1 |
| `notch2/linux/montar-pacote.sh`:2 |
| `notch2/linux/notch.sh`:2 |
| `scripts/montar-pacote.ps1`:1 |
| `scripts/vigia.ps1`:1 |

### 3.4 Quem procura a janela, testes e cenas

| Arquivo:linha | O que vira |
|---|---|
| `scripts/diag-clique-jogo.ps1`:137 | `FindNotch()` (seção 2.1) |
| `notch2/linux/diag-desktop.js`:111 | `/ Dock$/.test(title \|\| '')` |
| `notch2/linux/testes/desktops/casos.js`:81, 208 | comparar com `===`; `'Notch'`; ajustar o comentário da 76 |
| `notch2/linux/testes/diag-desktop.test.js`:58, 171 | `'Notch'`, `'Notch Dock'` |
| `notch2/linux/testes/l3-fluxos.test.js`:163 | `'Notch'` |
| `notch2/linux/testes/os-dois.test.js`:329, 375, 377 | `'Notch Dock'` |
| `notch2/host/testes/manutencao-pacote.test.ps1`:45 | regra |
| `scripts/testes/instalador.test.ps1`:279, 508 | `'Notch'`; regex `'Notch - verifica'` |
| `scripts/testes/janela.test.ps1`:251, 337 | `'Notch instalado'`, `'Notch atualizado'` |
| `notch2/ui/tools/testes/novidades.test.mjs`:153 | `` `## Notch v${v.versao}\n` `` |
| `notch2/ui/tools/preview.mjs`:101 | regra (dado falso) |
| `notch2/ui/tools/scenes/silencio.mjs`:19, 20, 142, 147, 164 | regra; nas três regex, `Notch s9` e `Notch s13` (sai também o `\.`) |
| `notch2/ui/tools/scenes/base.mjs`:88, 145 | regra |
| `avisos-pilha.mjs`:17, `botao-do-meio.mjs`:51, `chamada-discreta.mjs`:28, `claude-atalho.mjs`:20, `claude-perigo.mjs`:16, `claude-plano.mjs`:19, `pergunta-teclado.mjs`:16 (todas em `notch2/ui/tools/scenes/`) | regra |

**Outras grafias [V]:** procurei quebra de linha, `\u00a0`, `&nbsp;`, `&#160;`, "NOTCH 2.0" e "notch 2" solto. Só apareceu `Notch 2\.0` dentro de regex, já na tabela. Os outros "Notch2" são identificadores e ficam.

## 4. Teste permanente

`notch2/ui/tools/testes/nome.test.mjs`, com a lista de arquivos no molde do `docs.test.mjs` (`git ls-files -co --exclude-standard`). Testei a regex fora do repositório: acha as 140 ocorrências de hoje e nenhum identificador [V].

```js
// "Notch 2.0" em qualquer grafia: espaço comum ou fixo, quebra de linha, hífen, ponto escapado numa regex
const OLD = /notch(?:[\s\u00a0#/*>|_-]|\\u00a0|&nbsp;|&#(?:160|xa0);)*2\s*\\?[.,]\s*0(?!\d)/gi
// registro da época: não muda
const isRecord = (f) => f === 'LOG.md' || f.startsWith('docs/planos/') || f.startsWith('docs/historico/')
// arquivo -> por que ainda pode ter o nome antigo
const ALLOWED = {
  'PLAN.md': 'fases antigas: "2.0" separa do notch/notch.ps1',
  'CLAUDE.md': 'regra do Gustavo: sai daqui quando o patch dele entrar',
  '.claude/agents/executor.md': 'idem',
  '.claude/agents/planejador.md': 'idem',
}
```

Casos:
1. A lista de arquivos foi lida (mais de 300, inclui `README.md`).
2. Nenhum arquivo fora das exceções tem o nome. A mensagem diz `arquivo:linha` e "o produto se chama Notch".
3. **Exceção que não precisa mais é acusada:** arquivo de `ALLOWED` sem o nome falha com "tire da lista".
4. Falsos que têm de ser pegos: `Notch 2.0`, com quebra de linha e `#` no meio, com `\u00a0`, `Notch 2\.0`, `notch2.0`.
5. Falsos que têm de passar: `notch2.ps1`, `notch2/ui`, `Notch v0.10.0`, `notch #2`, `Notch2.Native`.
6. Título igual em todo lugar: `index.html`, `window.ps1` e `window.js` com `Notch`; `dock-window.ps1`, `window.js` e `main.js` com `Notch Dock`; `Title` do `janela.xaml` igual ao `const string Title` do `janela.cs`.

Os exemplos do próprio teste são montados em pedaços (`'Notch ' + '2' + '.0'`), para ele não se acusar.

## 5. Passos da executora

1. **Partir da main com as quatro fases dentro.** Se alguma faltar, parar e avisar.
2. Criar o `nome.test.mjs` primeiro e rodar. **A lista que ele acusar é a que vale**, não a tabela.
3. Comparar com a seção 3: ocorrência nova segue a mesma regra e vai na entrega.
4. Ver se as quatro fases trouxeram alguém que acha a janela pelo título:
   `git grep -nE "FindWindow|MainWindowTitle|GetWindowText\(|_NET_WM_NAME" -- "*.ps1" "*.cs" "*.js"`. Comparar com a seção 2.1.
5. Títulos e quem procura por eles, juntos: `window.ps1`, `dock-window.ps1`, `index.html`, `window.js`, `main.js`, `diag-desktop.js`, `diag-clique-jogo.ps1`, `casos.js`.
6. `notch-atalhos.ps1`: descrições, `$NOTCH_TASK_DESC`, comparação da descrição e troca só da descrição da tarefa.
7. O resto das tabelas 3.1 a 3.4, com o Edit. Nada de troca em massa por script: BOM, CRLF do Avell e arquivos só ASCII.
8. Testes novos:
   - `instalador.test.ps1`, bloco `u`: atalho com descrição diferente = `errado` só nele; o Instalar regrava só ele; depois os 4 `ok`.
   - `tarefa-logon.test.ps1`: tarefa com outra descrição e **desligada** → `atualizada`, descrição nova, continua desligada.
9. Rodar o `nome.test.mjs`: só pode acusar `README.md`, `NOTCH2.md` e `docs/quadro.md`, que são da orquestradora.

**A executora roda**
- `notch2/ui`: `tsc`, `npm run lint`, `node --test` de `nome`, `novidades`, `docs`, `sobre-atualizar` e `neko-skin`; `npm run check:hooks` e `npm run test:hooks` (o `hook.js` muda só em comentário).
- `notch2/linux`: `node --test` de `diag-desktop`, `os-dois`, `l3-fluxos` e `install-info`; `sh -n` nos `.sh` mexidos.
- Windows PowerShell 5.1: parser de todo `.ps1` mexido, `host-lint.ps1`, `cs-bundle.test.ps1`, `janela-dupla.test.ps1`, `manutencao-pacote.test.ps1`, `instalador.test.ps1`, `janela.test.ps1` e `neko-skins.test.ps1`.
- C# do `diag-clique-jogo.ps1` compilado num `powershell.exe` separado, sem rodar o script.
- `git ls-files --eol` nos arquivos mexidos; `instalar.ps1` e `janela.modelo.ps1` só ASCII.

## 6. Junção e notch real (orquestradora)

**Na junção**
1. `README.md:1` vira `# Notch para Windows`.
2. `NOTCH2.md:1` vira `# NOTCH2.md — especificação do Notch`. O arquivo e os outros títulos ficam, então nenhuma citação quebra.
3. Em `docs/quadro.md` e `docs/feito.md`, chamar a fase de **"Nome › Só Notch, sem o número"**, com o link do plano. Se a linha disser "Notch 2.0", o teste acusa.
4. No fim: Estado `feito` e linha no `feito.md`.
5. Rodar todos os testes da interface e do Linux, build, `tarefa-logon.test.ps1` (cria e apaga uma tarefa de teste) e as cenas `base`, `silencio` e as outras da tabela 3.4.
6. Se o Docker estiver de pé: `notch2\linux\testes\desktops\rodar.ps1 -Wm i3`. É a prova do título de verdade no Electron.

**No notch real, sozinha**
1. Abrir pelo clone e listar as janelas: "Notch" com classe `HwndWrapper[`. Em "Os dois", também "Notch Dock".
2. Com uma pasta chamada `notch` aberta no Explorer, rodar o `diag-clique-jogo.ps1` por alguns segundos: o retângulo no log é o do notch.
3. Ajustes › Sobre mostra "Notch". Menu Iniciar › Notch fecha e reabre.
4. Digitar num campo do notch, abrir um app pelo dock e usar o Alt+Tab do notch: nada muda.
5. Gerenciador de Tarefas: anotar o que aparece (hoje é suposição).
6. `montar-janela.ps1` em pasta temporária: ler nome e descrição do exe com `(Get-Item).VersionInfo`.

**Só numa atualização de verdade (0.10.0)**
1. Atualizar pelo Sobre. Este notebook está na 0.8.0, com o nome antigo nos quatro lugares abaixo [V]:
   - Aplicativos instalados: um item só, "Notch", versão 0.10.0;
   - as três dicas de atalho sem "2.0";
   - a descrição da tarefa sem "2.0", e o notch continua abrindo no login;
   - o notch reabre sozinho.
2. Instalar com o exe novo e ver título e Propriedades › Detalhes.
3. Desinstalar por Aplicativos instalados: some a entrada, os atalhos e a tarefa; os dados ficam. Fazer só com o ok do Gustavo.
4. Linux: o `Comment` do menu depois de atualizar.

## 7. Patch à parte, só com o ok do Gustavo

São regras dele. No mesmo commit, tirar os três arquivos de `ALLOWED`, senão o teste acusa.

| Arquivo:linha | O que vira |
|---|---|
| `CLAUDE.md`:4, 6 (duas), 22, 29 | tirar o " 2.0" |
| `CLAUDE.md`:43 | "Em teste com SendKeys, conferir antes que o foreground é a janela do host: título `Notch`, classe começando com `HwndWrapper[` e processo `powershell` (só o título não basta: uma pasta "notch" no Explorer tem o mesmo)" |
| `.claude/agents/executor.md`:3, 8 | tirar o " 2.0" |
| `.claude/agents/planejador.md`:3, 9 | tirar o " 2.0" |

Enquanto o patch não entra, a linha 43 manda procurar um título que não existe mais. Pedir o ok junto com o teste da fase.

## 8. Riscos

- **Linux:** trocar o `window.js` e esquecer o `index.html` (ou o contrário) deixa o título diferente do esperado. O caso 6 do teste pega.
- **Tarefa agendada:** se o `Set-ScheduledTask` falhar, registrar e seguir. Descrição velha não pode derrubar a instalação.
- **Instalador velho aberto junto com o novo:** o mutex é o mesmo e o título não, então o novo sai sem trazer o velho para a frente. Raro; aceito.
- **Regra de i3 ou picom por título que alguém tenha escrito por conta própria** deixa de casar. O `LEIAME.md` sempre mandou usar a classe [V].
- **"Notch" é também o nome de um lugar** (Notch, Dock, Os dois). No Sobre e no instalador o contexto resolve.
- **Conflito com as quatro fases:** muitos arquivos, uma linha cada. Por isso esta entra por último.

## 9. Perguntas para o Gustavo

1. Pode trocar o nome também no `CLAUDE.md` e nos dois arquivos de `.claude/agents/`? Recomendo que sim.
