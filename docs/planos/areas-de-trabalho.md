# Notch › Áreas de trabalho virtuais (parte única)

> **Estado (28/12/2026): parcial.** Implementado e na main; falta o roteiro no notch real (§7) com o Gustavo.

Raiz do repositório: `C:\Projetos\Pessoal\note-setup\`. Os caminhos abaixo são a partir dela. As âncoras arquivo:linha foram conferidas na main em `36e6c10`. Se outra fase entrar antes, procure pelo nome, não pelo número.

**Para o orquestrador**
- Sugestão de nome do plano: `docs/planos/areas-de-trabalho.md`.
- Com estado `parcial`, o `docs.test.mjs` exige o link dele em `docs/quadro.md`.
- **Faça a sonda do item 2.3 antes de abrir a executora.** Ela leva um minuto e decide se a fase vale.

## 1. Objetivo e o que fica de fora

**Objetivo:** com duas ou mais áreas de trabalho do Windows, o notch mostra em qual você está (`2/3`) e troca para a anterior ou a próxima com um clique. Com uma área só, nada aparece.

**Veredito:** vale a pena e dá com segurança. A leitura sai do registro, por aviso e sem polling. A troca usa o atalho do próprio Windows (Ctrl+Win+seta). Se a leitura falhar, o controle não aparece e nada mais muda.

**Fora:**
- criar, fechar ou renomear área; mover janela entre áreas; ir direto à área N;
- miniatura das áreas e aviso ao trocar;
- atalho de teclado próprio e ação na API local;
- ajuste novo e item novo em "O que aparece";
- celular e Linux.

## 2. O que foi verificado e o que é suposição

### 2.1 Verificado nesta máquina (só leitura)

- Windows 11 build 26300.10253; `twinui.pcshell.dll` 10.0.26100.9278.
- Com **uma área**, a chave `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops` existe, mas **sem** os valores `VirtualDesktopIDs` e `CurrentVirtualDesktop`. Ausência dos valores = uma área.
- A subchave `Desktops` tem 5 GUIDs que são sobras (só papel de parede). **Nunca contar as subchaves.**
- A `twinui.pcshell.dll` deste build contém os textos do caminho da chave, `VirtualDesktopIDs` e `CurrentVirtualDesktop`. Os nomes continuam em uso no código do Windows.
- A API pública `IVirtualDesktopManager` funciona, mas só diz em que área uma janela está. Ela não troca de área.
- As janelas "Notch" e "Notch Dock" respondem com GUID zerado e "está na área atual", ou seja, não pertencem a nenhuma área.
- O gancho de teclado do notch ignora o que ele mesmo injeta (`notch2/host/winkey.cs:188`, `SELF_MAGIC`). Ele também deixa passar Ctrl+Win+seta física.
- A vigia do sistema (`notch2/host/watchers.cs:207-211`) chama `Update-ScreenState` quando muda Modo Jogo, tela cheia **ou** anti-cheat. Não precisa de vigia nova para o bloqueio.
- Config atual do Gustavo: "Os dois", Modo fino ligado, painel abre ao passar o mouse. O notch fechado dele é uma linha. Por isso o controle precisa estar **no dock e no cabeçalho do painel**.

### 2.2 Apoiado em documentação

- `SendInput`: uma janela elevada na frente bloqueia a injeção sem devolver erro. A função também não solta teclas que já estejam apertadas.
- `IVirtualDesktopManagerInternal` (a API que troca de verdade) é interna e muda de GUID entre versões do Windows. O projeto MScholtes/VirtualDesktop mantém um arquivo por versão. **Descartada.**

### 2.3 Suposição que decide a fase (sonda)

Falta provar que, com duas áreas, este build grava os dois valores nessa chave e os atualiza a cada troca. O Gustavo cria a segunda área (Win+Ctrl+D), e o orquestrador roda, uma vez em cada área:

```powershell
$p = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops'
$ids = [byte[]]$p.VirtualDesktopIDs; $cur = [byte[]]$p.CurrentVirtualDesktop
$at = 0; for ($i = 0; $i -lt $ids.Length; $i += 16) { if (([BitConverter]::ToString($ids, $i, 16)) -eq [BitConverter]::ToString($cur)) { $at = $i / 16 + 1 } }
"total=$($ids.Length / 16) atual=$at"
```

Esperado: `total=2 atual=2` e, depois de voltar, `total=2 atual=1`.

**Resultado (28/12, no Avell): aprovada.** Ao criar: `total=2 atual=2`; seta esquerda: `total=2 atual=1`; seta direita: `total=2 atual=2`; ao fechar a segunda: `total=1 atual=1`. Antes da primeira criação os dois valores não existem; depois de fechar, a lista fica com 1.

### 2.4 Suposição a conferir no notch real

- O notch e o dock continuam visíveis depois da troca. É provável, pelo GUID zerado, mas não foi testado trocando.

## 3. Decisões

1. **Um controle só, `‹ 2/3 ›`.** Cada clique envia um Ctrl+Win+seta. Não dá a volta do fim para o começo. Seta da ponta fica desabilitada. O nome da área aparece só na dica do mouse.
2. **Onde aparece:**

   | Lugar | Quando | Forma |
   | :--- | :--- | :--- |
   | Dock (Só dock e "Os dois") | dock completo à mostra | número e setas |
   | Cabeçalho do painel | painel aberto no PC | número e setas |
   | Notch fechado | só em Só notch | setas se o painel abre por clique; só o número se abre ao passar o mouse, porque o painel cobriria em 140 ms |

   Não aparece no Modo fino, na prévia dos Ajustes nem no celular.
3. **É fixo, sem ajuste.** Só surge para quem criou a segunda área.
4. **O número é sempre o que o host leu.** A interface não adianta a mudança.
5. **Bloqueio:** com anti-cheat aberto, Modo Jogo ou tela cheia, fica só o número, sem setas. No clique, o host confere tudo de novo e também procura os processos de anti-cheat na hora (`$ANTICHEATS`, `notch2/host/fps.ps1:19`), porque a vigia só olha a cada 5 s. **Nenhuma tecla é injetada com anti-cheat aberto.**
6. **Modificador físico apertado** (Shift, Ctrl, Alt ou Win): não injeta. Evita virar outro atalho.
7. **Não usar `Invoke-TaskbarShortcut`.** Ele só faz Win+tecla, não marca a injeção e não confere anti-cheat.
8. **Antes de injetar, `Set-KeyboardMode $false -NoRestore`.** Sem isso, o notch poderia devolver o foco depois a uma janela da área antiga e puxar o Windows de volta.
9. **Log só com texto fixo.** Nunca nome, GUID ou quantidade de áreas.
10. **Sem config nova**, portanto sem mudança em `config.json`, perfis ou levar ajustes.

## 4. Contratos

**Capacidade `virtualDesktops`:** ausente = **não tem** (entra em `ONLY_IF_SAID`). O host diz `true` com o tipo `Notch2.SysIcons.ConsentWatch` carregado, o método `StepDesktop` em `Notch2.WinKey.Hook` e a chave `VirtualDesktops` existente.

**Host para interface**
```ts
/** área de trabalho virtual atual (index a partir de 1) e quantas existem; uma só, ou leitura ruim = 0, 0, null. blocked = por que não dá para trocar agora */
| { type: 'virtualDesktops'; index: number; count: number; name: string | null; blocked: WindowsViewReason | null }
```
- `WindowsViewReason` já é importado em `messages.ts`. Conferir que ele é `'anticheat' | 'game' | 'fullscreen'`; se tiver mais valores, escrever a união literal.
- Enviada no `ready` (sempre) e depois só quando algum campo muda.
- `name`: valor `Desktops\{GUID}\Name`, sem caracteres de controle, cortado em 40; vazio = `null`.
- No PowerShell, calcular `name` e `blocked` antes, começando com `$null`, e pôr as variáveis na tabela. `$(if ...)` dentro da tabela é barrado pelo `host-lint`.

**Interface para host**
```ts
/** troca para a área de trabalho anterior ou próxima (Ctrl+Win+seta); o host recusa com anti-cheat, Modo Jogo, tela cheia ou na ponta */
| { type: 'virtualDesktopStep'; dir: 'prev' | 'next' }
```
Outro valor de `dir` é ignorado. Não há resposta própria: se trocou, chega um `virtualDesktops`. Se foi recusado por bloqueio, o host reenvia o estado com `-Force`.

**C#**
- `public static int[] DesktopStepKeys(bool right)`: pura. Códigos no formato do `SendKeys` (`| Decider.UP` para soltar): Ctrl(0x11)↓, LWin↓, seta↓, seta↑, LWin↑, Ctrl↑. Seta: 0x25 (esquerda) ou 0x27 (direita).
- `public static bool StepDesktop(bool right)`: `false` se houver modificador apertado ou se o Windows não aceitar tudo. Nesse segundo caso, solta seta, LWin e Ctrl.
- `public ConsentWatch(Dispatcher dispatcher, Action onChange, string[] paths)`: caminhos dentro de HKCU.

## 5. Passos, na ordem

### Passo 1: C#

**`notch2/host/winkey.cs`**
- Depois de `ReplayAltTab` (420-422): `DesktopStepKeys` e `StepDesktop`. `GetAsyncKeyState` já está importado (298). Conferir 0x10, 0x11, 0x12, 0x5B e 0x5C.
- Em `SendKeys` (425-436), linha 432: somar as setas à condição de `KEYEVENTF_EXTENDEDKEY`. Sem isso a seta sai como a do teclado numérico.

**`notch2/host/system-icons.cs`**
- `ConsentWatch` (525): o corpo do construtor (539-553) passa para a sobrecarga com `string[] paths` e abre `Registry.CurrentUser.OpenSubKey(path, false)`.
- O construtor de dois argumentos vira `: this(dispatcher, onChange, new string[] { Consent.STORE + "microphone", Consent.STORE + "webcam" }) { }`. O comportamento dele não muda.
- Ajustar o comentário da classe. C# 5 apenas. Nenhum `.cs` novo, então `cs-bundle.ps1` não muda.

### Passo 2: módulo do host

**Novo: `notch2/host/virtual-desktops.ps1`** (BOM UTF-8, cabeçalho Usa / Expõe / Mensagens como em `windows-view.ps1`)

| Peça | O que faz |
| :--- | :--- |
| `$VDESK_KEY` | caminho da chave, sem o `HKCU:\` |
| `ConvertFrom-DesktopIds([byte[]]$ids, [byte[]]$current)` | pura: `@{ index; count; guid }`. Vazio, tamanho que não é múltiplo de 16, `$current` diferente de 16 bytes, atual fora da lista ou só uma área = `0, 0, $null` |
| `ConvertTo-DesktopName($raw)` | pura: limpa, corta em 40; vazio = `$null` |
| `$script:VDESK_READER` | bloco trocável no teste: lê os dois valores e o nome (`[guid]::new($bytes).ToString('B')`) |
| `$script:VDESK_STEPPER` | bloco trocável: `[Notch2.WinKey.Hook]::StepDesktop($right)` |
| `$script:VDESK_ANTICHEAT` | bloco trocável: `[bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue)` |
| `Test-VirtualDesktopsAvailable` | a regra da capacidade |
| `Send-VirtualDesktops([switch]$Force)` | lê, compara com a última assinatura e envia. Se a área mudou, chama `Request-WindowsView` (a grade só lista janelas da área atual) |
| `Sync-VirtualDesktops` | cria a vigia se ainda não existe e chama `Send-VirtualDesktops`. Não faz nada antes de `$script:uiReady` |
| `Invoke-VirtualDesktopStep([string]$dir)` | ver a ordem abaixo |
| `Stop-VirtualDesktops` | `Dispose` da vigia |

Ordem do `Invoke-VirtualDesktopStep`:
1. `$dir` com `-cin 'prev', 'next'`; senão, sai.
2. Bloqueio: `Get-WindowsViewBlockNow` (`windows-view.ps1:87`) e depois `VDESK_ANTICHEAT`. Bloqueado: log `Áreas de trabalho: troca recusada (<motivo>)`, reenvia com `-Force` e sai.
3. Lê de novo. Menos de duas áreas ou já na ponta: sai sem injetar.
4. `Set-KeyboardMode $false -NoRestore` (`window.ps1:195`).
5. `VDESK_STEPPER`. Se `false`: log `Áreas de trabalho: o Windows não aceitou a troca`.

Vigia: `New-Object Notch2.SysIcons.ConsentWatch($win.Dispatcher, [Action]{ Send-VirtualDesktops }, [string[]]@($VDESK_KEY))`. Se `Watching` for falso, descarta e tenta no próximo `Sync`. No fim do arquivo, `if ($win)` com `Add_Closed`, como em `system-icons.ps1`. Erro em log: só o nome do tipo da exceção.

**`notch2/host/notch2.ps1`**
- Carregar logo depois de `system-icons.ps1` (224).
- `Sync-VirtualDesktops` no fim da lista de `Sync-*` do `Update-ScreenState` (depois de `Sync-ProfileAuto`, perto de 189).
- Mensagem na lista em comentário (253-282).
- `'virtualDesktopStep' { Invoke-VirtualDesktopStep ([string]$msg.dir) }`, perto de 336.
- Caso próprio `'ready' { Sync-VirtualDesktops; Send-VirtualDesktops -Force }`, junto dos outros `'ready'` (351-370).

**`notch2/host/capabilities.ps1`**: `virtualDesktops = { [bool](Test-VirtualDesktopsAvailable) }` depois de `settingsTransfer` (~110), com comentário "chave ausente na interface = false".

`notch2/host/sleep.ps1`: nada a mudar. A fila já guarda a última mensagem de cada tipo.

### Passo 3: contratos na interface

- `notch2/ui/src/contracts/messages.ts`: H->U depois de `privacy` (177); U->H depois de `driveEject` (429).
- `notch2/ui/src/lib/capabilities.ts`: tipo `Capability` (perto de 50) e `ONLY_IF_SAID` (67).
- `notch2/ui/src/lib/remote.ts`: `MIRROR_KIND.virtualDesktops: 'skip'`, `RELAY_KIND.virtualDesktopStep: 'drop'`, `REMOTE_CAPS.virtualDesktops: 'off'`. Os três são obrigatórios para compilar.
- `notch2/linux/capabilities.js` (71): `virtualDesktops: false`, com comentário curto.
- `notch2/CONTRATOS.md`: mensagens depois de `privacy` (204); capacidade depois de `privacyUse` (767), dizendo que ausente = false.

### Passo 4: interface

**Novos**
- `notch2/ui/src/lib/virtual-desktops.ts` (puro, roda no `node --test`):
  - `normalizeDesktops(message)`: qualquer coisa incoerente vira `{ index: 0, count: 0, name: null, blocked: null }` (não inteiro, menos de 2, `index` fora de 1 a `count`; `name` que não é texto = `null`);
  - `canStep(state, dir)`; `desktopTitle(state)`.
  - Textos: "Área de trabalho 2 de 3: Trabalho" (sem nome, sem os dois-pontos). Bloqueado: acrescenta " · troca pausada" e "com o anti-cheat aberto", "no Modo Jogo" ou "em tela cheia". Botões: "Área de trabalho anterior" e "Próxima área de trabalho".
- `notch2/ui/src/hooks/use-virtual-desktops.ts`: molde `use-mic.ts` (estado fora do React, `useSyncExternalStore`), mais `stepDesktop(dir)`.
- `notch2/ui/src/components/desktop-switcher.tsx`: `DesktopSwitcher({ arrows = true })`.
  - Devolve `null` sem a capacidade ou com menos de 2 áreas.
  - Raiz com `data-desktop-switcher` e `data-dock-item`, para o clique no número não abrir o painel do dock.
  - Setas são `<button type="button">` com `ChevronLeft` / `ChevronRight`, `disabled` na ponta e ausentes com `blocked` ou `arrows={false}`.
  - Número com `tabular-nums`. Cores iguais às dos chips vizinhos. Sem animação em loop. Largura alvo de até 64 px com `12/12`.

**Alterados**
- `dock-bar.tsx:493-495`: entre `<Separator />` e `{tailRuns.map(renderRun)}`, `{!preview && <DesktopSwitcher />}`. **Não usar `noFixed`**: ele é verdadeiro em "Os dois", onde o controle deve aparecer. A conta de largura (`measure`, 258-266) já inclui o que está fora da faixa dos apps; não mexer nela.
- `closed-pill.tsx`: prop `desktops?: 'off' | 'number' | 'full'` (padrão `'off'`). Logo depois de `<FixedChips key="fixed" ...>` (dentro de `ClosedPill`, 98-166), com `!preview` e diferente de `'off'`, `<DesktopSwitcher key="desktops" arrows={desktops === 'full'} />`.
- `notch.tsx:1574`: `desktops={both ? 'off' : settings.openPanel === 'click' ? 'full' : 'number'}`.
- `panel-view.tsx:248-249`: entre `<span className="flex-1" />` e `<ScreenViewStop />`, `{!remote && <DesktopSwitcher />}`.
- `settings-items.tsx:28` (`FIXED_DETAIL`): acrescentar "área de trabalho atual (com duas ou mais)".

### Arquivos compartilhados com as fases em paralelo

| Arquivo | Conflito provável com |
| :--- | :--- |
| `notch2.ps1`, `capabilities.ps1`, `messages.ts`, `lib/capabilities.ts`, `lib/remote.ts`, `CONTRATOS.md`, `linux/capabilities.js` | as duas (manter os dois lados) |
| `capacidades-modulos.test.ps1:55` (contagem 48) | as duas: na junção, somar todas as capacidades novas |
| `notch.tsx`, `panel-view.tsx` | notas rápidas |
| `dock-bar.tsx` | abas do navegador (aqui é uma linha e um import) |

**Exclusivos desta fase:** os arquivos novos, `winkey.cs`, `system-icons.cs`, `closed-pill.tsx` e `settings-items.tsx` (salvo se as outras fases disserem que também mexem neles).

## 6. Testes automáticos

**Regra: nenhum teste chama `StepDesktop` nem escreve no registro.**

**Novo: `notch2/host/testes/areas.test.ps1`** (molde: `icones-sistema.test.ps1` para a carga dos tipos, `alt-tab.test.ps1` para o Decider)
1. `ConvertFrom-DesktopIds`: vazio, nulo, 1 área, 2 (primeira e última), 12, 17 bytes, atual de 15 bytes, atual fora da lista.
2. `ConvertTo-DesktopName`: controle removido, corte em 40, vazio = nulo, acento mantido.
3. JSON com uma área: `"name":null` e `"blocked":null`, nunca `{}`.
4. Envio só quando muda; `-Force` repete; mudar só `blocked` envia.
5. Troca com injetor falso: `prev` e `next` corretos; ponta, uma área, `dir` inválido e cada bloqueio **não chamam** o injetor. Vigia dizendo "sem anti-cheat" e processo presente também não chama. `Set-KeyboardMode` é chamado antes do injetor.
6. `DesktopStepKeys`: sequência exata nas duas direções, tudo que aperta solta. Cada tecla passada ao `Decider.OnKey` com `SELF_MAGIC` = passa, sem ação.
7. `ConsentWatch` com caminho inexistente: `Watching` falso e `Dispose` sem erro. Construtor antigo segue funcionando.
8. Log: com nome `SEGREDO-AREA`, nenhuma linha contém o nome nem o GUID.

**Novo: `notch2/ui/tools/testes/areas.test.mjs`**
- `normalizeDesktops` com lixo; `canStep` nas pontas e com bloqueio; textos.
- `can` com a chave ausente = `false`.
- `remote.ts`: `skip`, `drop` e `off`.

**Rodar (executora)**
- `npx tsc -b --noEmit` (ou o comando de tipos do `executor.md`), lint, `node --test`, parser dos `.ps1`.
- `areas`, `icones-sistema`, `barra`, `tecla-win-numeros`, `alt-tab`, `janelas`, `capacidades-modulos` (48 → 49) e `host-lint`, todos `.test.ps1` ou `.ps1` em `notch2/host/testes/`, no `powershell.exe` 5.1.
- Testes do Linux, se a lista de `notch2/linux/testes/misc.test.js` cobrar a chave nova.

**Nova cena: `notch2/ui/tools/scenes/areas.mjs`** (a executora escreve, a orquestradora roda com `PREVIEW_SLOT=274`; as outras fases usam outro)

| Cena | Confere |
| :--- | :--- |
| `areas-uma` | uma área, ou capacidade ausente: nenhum `[data-desktop-switcher]` |
| `areas-dock` | Só dock e "Os dois", 2, 3 e 12 áreas: aparece uma vez no dock; dock dentro da largura máxima |
| `areas-pontas` | primeira e última: seta certa desabilitada |
| `areas-clique` | clique manda **um** `virtualDesktopStep`, não abre o painel, e o número só muda com a mensagem do host |
| `areas-bloqueada` | três motivos: número sem setas |
| `areas-notch` | Só notch: por clique, com setas; ao passar o mouse, só número |
| `areas-painel` | cabeçalho em M e G, com a aba Controle em edição e "Tela vista" ligada: nada corta nem quebra linha |
| `areas-previa` | prévia dos Ajustes sem o controle |

Capturas em tema claro e escuro.

## 7. Roteiro no notch real (orquestrador com o Gustavo)

Avisar antes: a tela vai trocar de área algumas vezes.

1. Com uma área: nada novo no dock nem no painel.
2. Win+Ctrl+D: aparece `2/2` no dock, sem reiniciar o notch.
3. Trocar pelas setas do dock e do painel, por Ctrl+Win+seta e pelos gestos do touchpad: o número acompanha.
4. Nas duas áreas, notch e dock visíveis; "mostrar área de trabalho" e a reserva do dock continuam normais.
5. Escrever num campo do painel e trocar pela seta do cabeçalho: não volta sozinho para a área antiga.
6. Grade Win+Tab aberta durante a troca: a lista passa a ser a da área nova.
7. Renomear uma área: a dica mostra o nome. Conferir que o nome **não** está no log do notch.
8. Gerenciador de Tarefas na frente (elevado): o clique pode não fazer nada, mas nenhuma tecla fica presa.
9. Modo Jogo ligado pelo Gustavo no próprio notch (nunca criar o arquivo dele na mão) e, depois, o anti-cheat da FACEIT aberto: só o número, sem setas.
10. Fechar a segunda área: o controle some.
11. Tecla Win e Alt+Tab do notch seguem iguais.

Na junção: tirar a linha de `docs/ideias-para-depois.md:12` e pôr o item em `novidades.json`.

## 8. Riscos

| Risco | Efeito | O que segura |
| :--- | :--- | :--- |
| Este build não grava os valores com duas áreas | a fase não funciona | sonda do item 2.3 antes de começar |
| A Microsoft muda a chave numa atualização | o controle some | leitura incoerente = nada na tela; o resto do notch não depende disso |
| Janela elevada na frente | o clique não faz nada | o número não muda antes da hora; limite do Windows, aceito |
| Win Key Lock da Avell ligado | a troca pode não acontecer | testar uma vez; o número continua certo |
| Tecla presa se a injeção falhar no meio | Ctrl ou Win "apertados" | envio único; na falha, solta as três |
| Mudança no `ConsentWatch` quebrar o aviso de microfone e câmera | chip de privacidade para | construtor antigo mantido e `icones-sistema.test.ps1` |
| Cabeçalho do painel ou dock apertados | algo corta | cenas `areas-painel` e `areas-dock` com 12 áreas |
| O notch sumir em alguma área | sem controle ali | passo 4 do roteiro; se acontecer, parar e replanejar, sem usar a API interna |

## 9. Perguntas para o Gustavo

Nenhuma trava a fase. Só é preciso ele criar a segunda área para a sonda e o teste. Padrões adotados, que ele pode mudar ao testar:
- controle fixo, sem chave para desligar;
- um passo por clique, sem dar a volta;
- nome da área só na dica do mouse.
