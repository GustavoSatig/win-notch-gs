# Plano: Entradas › Print vira cartão e Aviso vindo de script

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 24/12/2026, base `main` em `acd4f91` (0.9.0). Só leitura: nada foi alterado, buildado nem aberto.
> **[V]** = conferido no código ou medido neste ThinkPad. **[S]** = suposição, conferir antes de depender.
> Slots de prévia: **200** (aviso) e **201** (print). Portas 4317+slot×10 e 9444+slot×10 (`ui/tools/preview.mjs:22`) [V].
> Sem prefixo = `notch2/ui/src`; `host/` = `notch2/host`.
> Lidos: `CLAUDE.md`, `executor.md`, `api-local.md`, `pesquisa-ferramentas-22-12.md`, `CONTRATOS.md` (§1, §3.1 e §10 por trechos), `notch-mais-vivo.md` e `quadro.md` por trechos. **`NOTCH2.md` não foi lido.**

## 0. Fases

| Fase | Tam. | Host | Arquivos que muda | Depende de |
|---|---|---|---|---|
| **Entradas › Print vira cartão: o vigia (parte 1 de 3)**: juntada em 24/12 | M | sim | novos `host/screenshots.cs`, `host/screenshots.ps1`, `host/testes/prints.test.ps1`; `cs-bundle.ps1`, `capabilities.ps1`, `settings.ps1`, `notch2.ps1`, `phone-transfer.ps1`, `phone-inbox.cs`, `testes/envios.test.ps1`, `linux/capabilities.js`; `CONTRATOS.md` §2.5, §5, §6 | nada |
| **Entradas › Aviso vindo de script (parte 2 de 3)**: juntada em 24/12 | M | sim (só `api.ps1`) | novos `notch2/api/notch-aviso.ps1`, `lib/entry-delivery.ts`, `lib/script-notice.ts`, `hooks/use-script-notice.ts`, `components/script-notice-card.tsx`, teste e cena; `host/api.ps1`, `testes/api.test.ps1`, `lib/notices.ts`, `notices-view.tsx`, `settings-about.tsx`, **arquivos de cartão**; `CONTRATOS.md` §3.1, `INSTALAR.md` | nada |
| **Entradas › Print vira cartão: o cartão (parte 3 de 3)**: juntada em 24/12 | M | não | novos `lib/screenshot.ts`, `hooks/use-screenshot.ts`, `components/screenshot-card.tsx`, teste e cena; `lib/settings.ts`, `settings-pages.ts`, `settings-index.ts`, `capabilities.ts`, `settings-general.tsx`, **arquivos de cartão** | 1 (contrato) e 2 (arquivos) |

**Arquivos de cartão** (partes 2 e 3): `lib/surface.ts`, `surface-owner.ts`, `card-stack.ts`, `notch-modes.ts`, `remote.ts`, `contracts/messages.ts`, `components/notch.tsx` e os testes com `SurfaceInput` completo (`alt-tab`, `avisos-pilha`, `compartilhar`, `lembretes`, `fino`, `dock-esperto`).

- **Podem rodar juntas:** 1 e 2. Só dividem o `CONTRATOS.md`, em seções diferentes. As duas tocam `host/`, mas em arquivos separados: a orquestradora decide se usa a exceção.
- **Uma depois da outra:** 2 e 3.
- **"Avisos e tempo"** deve disputar `surface.ts`, `notch.tsx`, `notices.ts` e talvez `settings-general.tsx` [S]. Não rodar com a 2 ou a 3; tanto faz quem entra primeiro (ver §1.1).

**Fora:** prateleira, histórico ou lista de prints; editar print; ler texto da imagem; print que só vai para a área de transferência; gravação de tela; botões, links ou ações no aviso; porta de rede; API no Linux.

## 1. Decisões

1. **Ponto de encaixe do silêncio.** `lib/entry-delivery.ts`, função pura: `entryDelivery({ game, inCall, thin, quiet }) → 'card' | 'bell'`. No `notch.tsx` fica **uma linha só**, `const entryState = { game, inCall, thin: settings.thin, quiet: false }`. "Avisos e tempo" troca o `quiet: false` (ou o objeto) pela fonte única.
2. **O print responde a um gesto dele.** Aparece em silêncio, em chamada e no Modo fino, **sempre sem som**. Em chamada, sem miniatura (a tela pode estar compartilhada).
3. **O script é de fora.** Em jogo, chamada, silêncio ou Modo fino vai só para o sino, sem cartão nem som.
4. **Pasta dos prints:** `SHGetKnownFolderPath` com `{B7BEDE81-DF94-4682-A7D8-57A52620B86F}` e `KF_FLAG_DONT_VERIFY` (0x4000), que devolve o caminho mesmo sem a pasta. Aqui dá `Pictures\Screenshots`, sem valor em `User Shell Folders` [V]. Nunca caminho fixo.
5. **Win+Shift+S já vira arquivo.** Os 2.112 prints da pasta têm o nome "Captura de tela data hora" [V], padrão da Ferramenta de Captura com o salvamento automático [S]. **Print só na área de transferência não é tratado:** exigiria escutar toda cópia do PC (histórico de cópias, já recusado) e gravar um arquivo que o notch não deve guardar. O ajuste explica isso em uma linha.
6. **Sem "Copiar imagem".** Logo depois do print ela já está na área de transferência [S]. Os botões são Copiar caminho, Celular e Abrir.
7. **Vários prints seguidos:** o mais novo troca o anterior no mesmo cartão. Sem contador, para não virar lista.
8. **Mandar para o celular já existe:** `Send-OutboxPath` (`host/phone-transfer.ps1:401`), até 100 MB, um por vez, 10 min, uso único [V]. Reuso direto, mais um conserto:
   - `Test-OutboxFile` (`:356`) recusa todo ponto de reanálise como "link". Arquivo do OneDrive **já baixado** também tem essa marca (atributos `0x420`, etiqueta `0x9000601A`) [V]. No Avell, com Imagens no OneDrive, o print seria recusado.
   - O lado da ponte (`phone/outbox.js:223`) não precisa mudar: o `lstat` do Node vê esse arquivo como normal [V].
9. **Aviso por script sem `.cmd`.** O `%*` do cmd interpreta `&` e aspas: um título vindo de mensagem de commit poderia rodar comando. Só `.ps1` com `-File`.

## 2. Entradas › Print vira cartão: o vigia (parte 1 de 3)

**`screenshots.cs`** (C# 5, autossuficiente, `Notch2.Screenshots`)
- `Folder.Path()`: a pasta conhecida, ou `null`. Caminho de rede (`\\` ou `DriveType.Network`) = `null`.
- `Watch(folder, dispatcher, Action<Shot> onShot, Action<string> onGone, Action onLost)`: `FileSystemWatcher` sem subpastas, eventos `Created`, `Renamed`, `Deleted` e `Error`. **Não usar o `Notch2.FolderWatch`:** ele não diz qual arquivo mudou [V `watchers.cs:8-38`] e obrigaria a listar mais de 2 mil itens por evento.
- Pasta ausente: vigia a pasta-mãe só até ela nascer (`NotifyFilters.DirectoryName`) e chama `onLost`, que refaz o vigia. Sem timer. Nunca cria a pasta.
- Filtro barato: extensão `png`, `jpg` ou `jpeg`; o mesmo caminho não repete em 10 s.
- Confirmação fora da thread da janela, com **uma vaga só** (o mais novo vence), até 20 tentativas de 150 ms:
  - abrir com `FileShare.Read | FileShare.Delete`, tamanho acima de 0 e até 50 MB, e a imagem abrir. Aqui a gravação leva de 0,2 a 0,8 s depois de criar [V];
  - criação **e** última gravação há menos de 30 s (cópia antiga e lote não contam);
  - atributo `0x400000` ou `0x1000` (só na nuvem) = ignora: é print sincronizado de outro PC;
  - sumiu no meio = desiste calado.
- Miniatura: `System.Drawing`, de um `MemoryStream`, cabe em 192x120, JPEG, só na memória. Medido: 11 a 52 ms e 4 a 12 KB em base64 [V].
- `cs-bundle.ps1`: entra em `$CS_BUNDLE`, e `System.Drawing` em `$CS_BUNDLE_REFS` e no `Add-Type` do módulo.

**`screenshots.ps1`**
1. `Sync-Screenshots`: de pé só com ajuste ligado, `$script:uiReady`, fora do Modo Jogo e com `$script:notchFsHidden` falso. Fora disso solta o vigia: print em jogo não decodifica nada nem aparece depois.
2. Chamar em `Update-ScreenState`, **depois** do `Update-FullscreenHide` (`notch2.ps1:178-186`), no `ready` e ao salvar ajustes (junto do `Sync-MicKey`, `settings.ps1:159`). `Stop-Screenshots` no `Add_Closed` e no `ProcessFailed`.
3. Guarda os 3 últimos (`id` de 16 hex → caminho, 10 min), só na memória.
4. `Invoke-ScreenshotAction`: só `id` conhecido e arquivo que ainda existe.
   - `copyPath`: `SetText` com até 3 tentativas de 50 ms; com aspas se houver espaço.
   - `open`: `UseShellExecute`, conferindo a extensão de novo.
   - `send`: `Send-OutboxPath`; o estado volta pelo `phoneTransfer` de sempre.
5. Log com texto fixo: `Print: cartão`, `Print: caminho copiado`, `Print: falhou <tipo da exceção>`. Nunca nome, caminho nem a mensagem da exceção.
6. Conserto do envio: `Notch2.PhoneInbox.Files.IsLocalCloudFile(path)` lê a etiqueta por `FindFirstFileW` (`dwReserved0`). Vale se `(tag & 0xFFFF0FFF) == 0x9000001A` e sem `0x400000` nem `0x1000`. Link simbólico, junção e arquivo só na nuvem seguem recusados.

**Contrato**
```
H→U  screenshot { shot: { id, at, w, h, bytes, thumb } | null }    null = apagado; thumb = data:image/jpeg;base64,...
H→U  screenshotResult { id, action, ok }
U→H  screenshotAct { id, action: 'copyPath' | 'open' | 'send' }
config  notch.cartaoPrint ↔ screenshotCard, padrão true; sem o campo na mensagem mantém o salvo (como askKeys, settings.ps1:203)
capacidade  screenshots (tipo carregado e pasta local achada); Linux: false
```
- A miniatura vai **dentro** de `screenshot`, nunca pela mensagem `image`, que o espelho repassa (`phone-mirror.ps1:14,53`) [V]. `screenshot` fora de `$PHONE_MIRROR_TYPES` já garante que não chega ao celular.
- Nome e caminho nunca vão à interface (o nome pode levar título de janela).

**Testes:** `prints.test.ps1` em pasta temporária, com área de transferência, abrir e envio falsos: arquivo gravado aos poucos, criado e renomeado, apagado no meio, vazio, imagem quebrada, data antiga, 5 seguidos (chega o último), pasta que nasce depois, id desconhecido, Modo Jogo. O log não pode conter nome nem caminho. `envios.test.ps1`: etiqueta de nuvem local aceita, só na nuvem recusada. Mais parser, `host-lint`, `cs-bundle.test`, `capacidades-modulos.test` e o C# compilado depois dos tipos do host.

**Riscos:** pasta trocada com o notch aberto (OneDrive ativado) só vale no próximo `Sync` ou ao reabrir · Ferramenta de Captura configurada para outra pasta não é vista [S] · print sincronizado que já chega baixado e com data de agora viraria cartão (raro).

## 3. Entradas › Aviso vindo de script (parte 2 de 3)

**Pedido**
```json
{ "formato": 1, "acao": "notice.show", "valor": { "titulo": "Build terminou", "texto": "win-notch-gs, 42 s", "tipo": "ok" }, "origem": "npm" }
```
- `titulo` de 1 a 60 caracteres; `texto` opcional até 160; `tipo` `info` (padrão), `ok` ou `erro`. Chave a mais, tipo errado, lista ou tamanho maior = `valor`.
- O pedido continua limitado a 2 KB; as recusas são as de hoje.

**Host (`api.ps1`)**
1. `'notice.show' = @{ values = $null; game = $true; notice = $true }`. No Modo Jogo o pedido passa, mas a interface só guarda no sino.
2. `ConvertTo-ApiNotice` (pura): tira controle, `\p{Cf}` (texto invertido e invisível), `\p{Zl}`, `\p{Zp}` e surrogate solto; quebra de linha vira espaço; junta espaços. Vazio depois da limpeza = `valor`.
3. **`Write-ApiLog` (`:394`) hoje escreve o valor de toda ação sem `pattern`** [V]: excluir também `notice`. O log fica `API: notice.show (npm) ok`.
4. Limite próprio de **6 por minuto**, além dos 10 em 10 s. `Test-ApiRate` ganha máximo e janela opcionais; estourou = `limite`.
5. Tipo de plano `notice`; interface não pronta = `falhou`.
6. Mensagem de **estado**: `scriptNotice { items: [{ id, at, title, text, kind, origin }] }`, com os últimos 10 e `at` sempre crescente. O sono guarda só a última de cada tipo (`sleep.ps1:177`) [V]: com a lista, nada se perde e o `sleep.ps1` não muda.

**Interface**
1. `lib/script-notice.ts` confere tudo de novo e ignora `at` já visto (`localStorage` `notch.scriptNotice.last`): recarregar a interface não ressuscita aviso limpo.
2. Novo `NoticeSource` `'script'`, ícone de terminal, cinza. `pushNotice` guarda **no máximo 10 de script** entre os 30, para uma enxurrada não apagar reuniões e lembretes. Prioridade sempre `normal`, sem ações.
3. Cartão `scriptNotice`, 520x54, **6 s**, só com o ×. Um aviso novo troca o anterior. Chegou com mais de 60 s = só sino.
4. **Sem imitar:** a primeira linha é sempre escrita pelo notch, "Script · npm", com ícone próprio e sem as cores do Claude. Origem que contém `claude`, `anthropic`, `notch`, `windows`, `microsoft`, `celular` ou `sistema` vira só "Script". Texto puro: endereço aparece, mas não é clicável.
5. Som: `ok` = `done`, `erro` = `attention`, `info` = nenhum.
6. `surface.ts`: prioridade logo depois de `shortcutCard` e antes do `if (dock)`; `quiet()` também o zera. `surface-owner`: `notch` (em "Os dois" aparece só no notch). `card-stack`: rótulo "Aviso de script". Entra em `NO_AUTO_OPEN`. `remote.ts`: `skip`.
7. Ajustes › Sobre: o detalhe da API local ganha "e mostrarem avisos". Sem chave nova: continua desligada por padrão.

**Cliente `notch-aviso.ps1`** (BOM; `notch2/api` já entra no pacote, `scripts/pacote-conteudo.json:22` [V])
- `notch-aviso.ps1 <titulo> [<texto>] [-Tipo ok|erro|info] [-Origem x] [-Estrito]`. Corta no tamanho certo sem partir emoji, espera até 2 s.
- **Sai sempre com 0** (motivo no stderr): aviso não quebra build. Com `-Estrito` usa 0, 1 e 2, como o `notch-acao.ps1`.
- Só .NET, sem cmdlet de módulo e **sem mexer no `PSModulePath`**, porque roda também dentro da sessão dele.

Exemplos para `INSTALAR.md` e `CONTRATOS.md` (caminho da instalação; no clone, trocar pela pasta do repo):
```powershell
# no $PROFILE: comando curto "aviso"
function aviso { & "$env:LOCALAPPDATA\Programs\Notch\atual\notch2\api\notch-aviso.ps1" @args }
npm run build; if ($?) { aviso 'Build terminou' -Tipo ok } else { aviso 'Build falhou' -Tipo erro }
```
```json
"postbuild": "powershell -NoProfile -ExecutionPolicy Bypass -File \"%LOCALAPPDATA%\\Programs\\Notch\\atual\\notch2\\api\\notch-aviso.ps1\" \"Build terminou\" -Tipo ok -Origem npm"
```
```bash
# Git Bash ou .git/hooks/post-merge (o & não segura o git)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$LOCALAPPDATA/Programs/Notch/atual/notch2/api/notch-aviso.ps1" "Merge terminou" "$(git log -1 --format=%s)" -Origem git &
```

**Contrato:** §3.1 diz hoje que nada leva texto livre. Trocar por "só o `notice.show`, limpo e sem ação". `RawApiRequest.valor` ganha o objeto. O celular não ganha essa ação: a lista de `phone/actions.js` é separada [V].

**Testes:** `api.test.ps1` (a contagem passa de 41 para 42 nas linhas 112 e 467; o laço da 166 precisa de um valor de exemplo): tamanhos, chaves a mais, invertidos, quebras, surrogate, 7º em um minuto, Modo Jogo aceito, API desligada, **texto fora do log e da resposta**. Cliente com o respondedor falso (0, `-Estrito`, notch fechado, `&` e aspas no título chegando literais). `aviso-script.test.mjs`: conferência, origem reservada, limite de 10, repetição, `entryDelivery`, prioridade e "Os dois". Rodar `phone/testes/acoes.test.js`.
**Cenas (slot 200), `aviso-script.mjs`:** ok, erro e info; título e texto no máximo; notch, dock, "Os dois"; em chamada, fino e jogo (sem cartão, com sino); lista do sino; atrás de um pedido do Claude.

**Riscos:** qualquer programa do usuário pode mandar aviso (mesma fronteira de hoje) · o texto fica no `localStorage` até limpar o sino · partida do PowerShell de ~0,4 s por aviso.

## 4. Entradas › Print vira cartão: o cartão (parte 3 de 3)

1. `lib/screenshot.ts`: confere a mensagem (`id` hex; `thumb` só `data:image/jpeg;base64,` até 60 mil caracteres) e monta os textos. `hooks/use-screenshot.ts`: cartão por **8 s**, pausado com o mouse em cima; `shot: null` some na hora. Um `setTimeout`, nada em loop.
2. Cartão `screenshot`, 600x76: miniatura até 96x60 (clicar abre), "Print · 2560x1600 · 1,2 MB", [Copiar caminho] [Celular] [Abrir] ×.
   - Copiar: "Caminho copiado" por 1,5 s e fecha. Falhou: "Não consegui copiar", o cartão fica.
   - Celular: só com `settings.phone.enabled`, ponte sem erro e ao menos um aparelho (`usePhoneInfo`). Mostra a linha do `fileLine` por 4 s e fecha; o resto segue em Controle › Celular.
   - Em chamada: ícone no lugar da miniatura.
3. `surface.ts`: depois de `phoneClip` e antes de `phoneInbox`, com `!i.game`; **não** entra em `quiet()`. Pedido do Claude e painel aberto vencem. Entra em `SELF_CARDS` e no `armKey` (`notch.tsx:712`) com o `id`, e em `NO_AUTO_OPEN`. `surface-owner`: `notch`. `card-stack`: "Print".
4. `remote.ts`: `screenshot` e `screenshotResult` `skip`, `screenshotAct` `drop`, capacidade `off`.
5. Capacidade ausente (host antigo, Linux) = **não existe** (`caps.screenshots === true`, como `askKeys`).
6. Ajustes › Geral, embaixo de "Avisar reuniões": **"Print vira cartão"** (`general.screenshots`), com índice da busca. Detalhe: "Cartão com o caminho e o envio ao celular. Só prints salvos em arquivo: na Ferramenta de Captura, deixe ligado salvar automaticamente." Fora da lista de ajustes do celular.

**Testes:** `print-cartao.test.mjs`: conferência da mensagem, troca pelo mais novo, apagado, prioridade, jogo, chamada, fino, "Os dois", espelho. Atualizar `ajustes.test.mjs:195` (lista de chaves) e os testes com `SurfaceInput` completo.
**Cenas (slot 201), `print-cartao.mjs`:** paisagem, retrato e print minúsculo; com e sem celular; copiado; falha; esperando o celular; em chamada; sem capacidade (o ajuste some); notch M e G, dock, "Os dois"; Geral sem rolar.

**Riscos:** o cartão pode sair no print seguinte de tela cheia (aceito: esconder a janela de capturas também tiraria o notch de prints e gravações que ele quer) · copiar o caminho tira a imagem da área de transferência; clicar na miniatura abre o arquivo.

## 5. Como cada situação fica

| Situação | Print | Aviso de script |
|---|---|---|
| Modo Jogo, ou tela cheia na tela do notch | não aparece, vigia solto | só sino; na tela cheia, ao acordar (cartão se tiver menos de 60 s e nada pedir silêncio) |
| Tela cheia em outra tela, sem Modo Jogo | aparece | aparece |
| Chamada | cartão sem miniatura | só sino |
| Silêncio | cartão, sem som | só sino |
| Modo fino | cartão | só sino |
| Só dock / "Os dois" | em cima do dock / no notch | igual |
| Espelho do celular | não aparece | não aparece |
| Linux | não existe | não existe |

## 6. Só no notch real (orquestradora)

1. Win+Shift+S, PrtSc e Win+PrtSc: tempo até o cartão, e um cartão só por print.
2. Colar o caminho no Claude Code (terminal e VS Code): confere que as aspas são aceitas e a imagem é anexada [S].
3. Mandar ao celular, no ThinkPad e **no Avell com Imagens no OneDrive**.
4. Três prints seguidos; apagar logo depois; print com o painel aberto; Ferramenta de Captura editando e salvando de novo.
5. Print em chamada de verdade; `modo-jogo.ativo` criado à mão (nada aparece e o vigia volta depois).
6. `aviso` pelo PowerShell 7, npm e Git Bash, com acento, `&` e aspas; API desligada; 7 avisos em um minuto.
7. `notch2.log` sem caminho, nome nem texto. CPU fechado igual ao de antes (`scripts/medir-notch.ps1`).

## 7. Perguntas

Nenhuma. As premissas da §1 valem até o Gustavo vetar. As que ele mais pode querer mudar: cartão de print **ligado por padrão**, sem o botão "Copiar imagem", e aviso de script indo só para o sino no Modo fino.
