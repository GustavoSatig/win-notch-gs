# Dock › Recentes no menu dos apps (jump list, T5)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026). Base: `barra-completa-no-notch.md` §3.6 (S0 deu GO; o slot 52 antigo já foi usado). `PREVIEW_SLOT=57`, G (~350 host, ~200 interface + testes). **Começa só depois de juntar o medidor de áudio** (host, `messages.ts`, `CONTRATOS.md` §2) **e a busca/launcher** (`notch.tsx`). Pergunta (fim) respondida pela recomendação.

## Objetivo / fora
- No menu do botão direito de um app do dock, seção **"Recentes"** com até 5 itens (nome e ícone); clique abre o item com o próprio app.
- **Fora:** tarefas do app, frequentes, fixar/remover itens, prévia da aba Apps no Modo Notch, Linux, itens em `\\…` (rede).

## Arquivos (exclusivos)
- Novos: `notch2/host/jumplist.cs` (`Notch2.JumpList`), `host/jumplist.ps1`, `host/testes/jumplist.test.ps1`, `ui/src/hooks/use-dock-jump.ts`, `ui/tools/testes/dock-recentes.test.mjs`, `ui/tools/scenes/dock-recentes.mjs`.
- Alterados: `host/cs-bundle.ps1` (lista), `host/notch2.ps1` (carrega, roteia `dockJump`/`dockJumpOpen`, comentário das mensagens), `host/capabilities.ps1` (`dockJump`), `host/testes/capacidades-modulos.test.ps1`, `ui/src/contracts/messages.ts`, `ui/src/lib/dock.ts` (tipo `DockJumpItem`, `dockMenuHeight(app, jumpRows)`, `DOCK_MENU_MAX_H` = 380), `ui/src/components/dock-app-menu.tsx`, `ui/src/components/notch.tsx` (só o hook e a altura), `ui/src/lib/capabilities.ts`, `notch2/linux/capabilities.js` (`dockJump: false`) e `linux/testes/misc.test.js`, `CONTRATOS.md` §2.6, §6, §8.3.

## Contrato
- U→H `dockJump { key }`: o menu do app `key` abriu (chave do último `dock`).
- H→U `dockJumpList { key, items: { id, name, icon: string | null }[] }`: até 5; `items: []` sem lista, Modo Jogo, tela cheia, passou de 1,5 s ou erro. `id` opaco (`j<geração>-<n>`). `icon` = chave `jump:<tipo>` mandada uma vez por `image`; tipo = extensão minúscula (`^[a-z0-9]{1,8}$`), `pasta` ou `item` (ícone por tipo, nunca por arquivo; nenhuma chave leva nome).
- U→H `dockJumpOpen { key, id }`: só aceito se `key` = a da última lista e o `id` estiver nela. O host nunca recebe caminho da interface. Responde só ao pedido mais novo.
- Capacidade `dockJump`: tipo `Notch2.JumpList.Reader` carregado; sem ela a seção não aparece.
- **Privacidade:** nomes só na tela; nada em log, disco ou cache; log só erros genéricos com o `hr`.

## AppID (função pura `Resolve-JumpAppIds $app $idx`)
Até 4 candidatos sem repetir, nesta ordem: (1) chave `aumid:X` → `X`; (2) AUMID das janelas (`$script:dockAumids[<id>]`; pega o explícito do Opera/Chromium); (3) `$idx.aumidOf[<startId>]` (via `$script:dockIndex[key].startId`); (4) o `startId` com `\` (`{KNOWNFOLDER}\…\app.exe`) [S: AppID implícito de Win32; Notepad++ deu `0x80030002` no S0, talvez só sem lista]; (5) caminho do `.exe` da chave `exe:` [S]. Vale o primeiro com `hr = 0` e > 0 itens; resultado (inclusive "nenhum") guardado por chave 10 min.

## `jumplist.cs` (C# 5)
- Interfaces próprias: `IApplicationDocumentLists` IID **`3c594f9f-9f30-47a1-979a-c9e83d3d0a06`** (`SetAppID(LPWStr)`, `[PreserveSig] int GetList(int, uint, ref Guid, out object)`); `IObjectArray` (`92CA9DCD-5622-4bba-A805-5E9F541BD8C9`); `IShellItem` (`43826d1e-e718-42ee-bc55-a1e261c37bfe`); `IShellLinkW` (`000214F9-0000-0000-C000-000000000046`); `IShellItemImageFactory`.
- Criar pelo CLSID: `Activator.CreateInstance(Type.GetTypeFromCLSID(86bec222-30f2-47e0-9f25-60d11cd75c28))`. Nunca classe `[ComImport]`.
- `Reader.ReadAsync(string[] appIds, int max, int timeoutMs, string[] knownIconTypes)` em thread STA própria → `JumpResult`: `GetList(ADLT_RECENT = 0, 10, IID_IObjectArray)`; `GetAt(i, IID_IUnknown)`: `IShellItem` direto; `IShellLinkW` → alvo por `GetIDList` + `SHCreateItemFromIDList`, guardando `GetPath`, `GetArguments`, `GetWorkingDirectory`. Nome `GetDisplayName(SIGDN_NORMALDISPLAY)`, caminho `SIGDN_FILESYSPATH` (se houver), PIDL absoluto em `byte[]` (`SHGetIDListFromObject` + `ILGetSize`). COM não sai da thread. Ícone `ICONONLY` só para tipos novos. Pula item sem nome e em `\\`.
- `Reader.Open(item, appAumid, appExe)`: (1) atalho → `ProcessStartInfo` com caminho, argumentos e pasta (`UseShellExecute`); (2) app da Store (AUMID com `!`) → `IApplicationActivationManager.ActivateForFile`, CLSID `45BA127D-10A8-46EA-8AB7-56EA9078943C`; (3) Win32 que não é `explorer.exe` → `Process.Start(exe, "\"<caminho>\"")`; (4) resto → `ShellExecuteEx` com `SEE_MASK_IDLIST`. [S] imita a barra do Windows; confirmar no teste real.
- Teste de referência do S0: `C:\Users\Gustavo Satig\AppData\Local\Temp\claude\s\200009673776\scratchpad\s0-jumplist\s0.ps1` (pode ter sumido; o essencial está acima).

## `jumplist.ps1`
- `Request-DockJump $key`: Modo Dock, fora do Modo Jogo e da tela cheia, app na última lista; resolve candidatos, dispara `ReadAsync`, acompanha com `DispatcherTimer` (como o `dockTargetsPoll`); pedido velho descartado.
- `Send-DockJumpList`: guarda `$script:jumpLast = @{ key; gen; items }` só em memória.
- `Open-DockJump $key $id`: valida, `Set-KeyboardMode $false -NoRestore`, `Reader.Open`.

## Interface
- `use-dock-jump.ts(key | null)`: manda `dockJump` ao abrir o menu, guarda a lista daquela `key`.
- `notch.tsx`: `dockMenuHeight(appMenuApp, jump.length)`; a seção só aparece quando a lista chega (sem "Lendo…").
- `dock-app-menu.tsx`: "Recentes" entre as janelas e os chips; linhas de 28 px, ícone, nome com reticências e `title`; clique manda `dockJumpOpen` e chama `onDone`.

## Passos
1. `jumplist.cs` testado em PowerShell 5.1 separado **com os tipos do host carregados antes** (lista do `cs-bundle`). 2. `jumplist.ps1`, roteamento e capacidade. 3. Contratos (`messages.ts`, `dock.ts`), hook e menu. 4. Cena e testes. 5. `CONTRATOS.md`.

## Testes da executora
- Parser de todo `.ps1`; `cs-bundle.test.ps1`.
- `jumplist.test.ps1`: candidatos de `Resolve-JumpAppIds` (chave `aumid`, AUMID de janela, `startId` com caminho, sem repetição, máx. 4), recusa de `key`/`id` fora da última lista, regras do tipo do ícone.
- Leitura real só com contagens, sem imprimir nome: Explorador (`Microsoft.Windows.Explorer`) devolve quantidade, tipos (`file`/`folder`/`link`), se tem ícone, tempo em ms.
- Interface: `npm ci`, `npm run build`, `npm run lint`, `node --test tools/testes/*.test.mjs` (`dockMenuHeight` com recentes, limite 380, capacidade ausente = `true`).
- Preview `PREVIEW_SLOT=57`, `dock-recentes-*`: 5 itens com nomes longos, sem itens, 4 janelas + 5 recentes, dock no topo; nada cortado, menu dentro da região.

## Roteiro no notch real (orquestradora)
VS Code: abrir uma pasta abre no VS Code · Explorador: pasta abre no Explorador · Bloco de Notas: `.txt` abre no Bloco de Notas mesmo com outro padrão · Opera GX e app sem lista: sem seção ou vazia · pendrive removido nos recentes não trava · `modo-jogo.ativo`: nada lido · `notch2.log` sem nome de arquivo · seção chega em < 300 ms.

## Riscos
AppID implícito de Win32 [S] (sem ele, só apps com AUMID) · abrir com o app certo [S] · shell lento em rede/disco removido (thread, 1,5 s, pula `\\`) · IID pode mudar num Insider · erro no `.cs` derruba a compilação junta (o `cs-bundle.test` pega).

## Pergunta (respondida pela recomendação)
1. Sem recentes, mostrar frequentes: **não** (só recentes, até 5).
