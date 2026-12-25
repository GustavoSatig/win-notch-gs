# Conexões › Comandos de fora (API local do notch)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026). `PREVIEW_SLOT=59`, M (~250 host, ~100 cliente, ~60 interface). Mexe no host: **depois de "Dock › Recentes no menu"** (dividem os três arquivos de capacidades) **e do medidor de áudio** (`micMute`). Perguntas (fim) respondidas pela recomendação.

## Objetivo / fora
- Scripts locais disparam **ações por ID** no notch; depois, o "Executar comando" do KDE Connect ou um gateway do app Android.
- **Fora:** porta de rede de qualquer tipo; gateway do Tailscale e pareamento (fase própria, escreveria os mesmos pedidos); host Linux (só `api: false`); ações do Claude (Permitir/Negar), mudar ajustes, abrir app por nome, comando arbitrário.

## Transporte
| | Arquivo de pedido | Pipe nomeado | HTTP em 127.0.0.1 |
| :--- | :--- | :--- | :--- |
| Quem pode chamar | quem escreve na pasta de dados (o mesmo usuário; mesma fronteira do `claude/respostas`) | precisa de ACL à mão e negar o SID NETWORK (sem `CurrentUserOnly` no .NET Framework) | **qualquer site no navegador** (POST sem CORS, DNS rebinding) e outros usuários: exige token e checar `Host` |
| Admin | não | não | `HttpListener` pode exigir `urlacl` [S] |
| No host | reusa `Notch2.FolderWatch` | thread de servidor nova em C# | thread e parser HTTP novos |
| Linux | mesmo formato com `fs.watch` | socket Unix | igual |
| Testar | pasta temporária com `NOTCH_DATA_DIR` | difícil | médio |

**Escolha: arquivo de pedido** (nenhuma superfície nova, respeita a regra 4; latência dominada pela partida do PowerShell do cliente, ~0,4 s).

## Arquivos (exclusivos)
- Novos: `notch2/host/api.ps1` (sem C#), `host/testes/api.test.ps1`, `notch2/api/notch-acao.ps1` (com BOM), `notch2/api/notch-acao.cmd` (limpa `PSModulePath` e chama `powershell.exe -NoProfile -ExecutionPolicy Bypass -File`).
- Alterados: `host/notch2.ps1` (carrega, liga no `Loaded`, para no `Closed`), `host/capabilities.ps1` (`api`), `host/settings-extra.ps1` (`api.ligada`), `ui/src/contracts/files.ts` (`RawApiRequest`, `RawApiAnswer`), `ui/src/lib/settings.ts`, `ui/src/lib/capabilities.ts`, `ui/src/components/settings-about.tsx` (chave "API local (scripts e atalhos)"), `notch2/linux/capabilities.js` (`api: false`), `CONTRATOS.md` §3 (+ "3.1 API local"), §5, §6.

## Contrato (campos em português; ids das ações em inglês)
- **Pedido** `api/pedidos/<id>.json`, `id` `^[a-z0-9-]{8,64}$`, gravado como `.tmp` e renomeado: `{ "formato": 1, "acao": "game.toggle", "valor": null, "origem": "kde" }`; `origem` `^[a-z0-9-]{1,24}$` (fora disso `?`); até 2 KB.
- **Resposta** `api/respostas/<id>.json`: `{ "formato": 1, "id", "ok", "erro", "resultado" }`; `erro` ∈ `desligada`, `acao`, `valor`, `limite`, `velho`, `jogo`, `modulo`, `falhou`; `resultado` só no `ping` (`{ versao }`).
- **Config** `api { ligada }` ↔ `api { enabled }`, padrão `false`. **Capacidade** `api` (o `api.ps1` carregou).

## Ações iniciais (todas por `Invoke-UiMessage (ConvertTo-Json …)`, valendo `Test-ModuleBlocked` e as validações atuais)
| Ação | Vira |
| :--- | :--- |
| `ping` | resposta com a versão |
| `notch.open` + `valor` ∈ `apps`, `notices`, `device`, `tray` | `shellOpen` à interface (só com `ready` recebido e fora da tela cheia) |
| `notch.reopen` | `maintenance restart` |
| `game.on` / `game.off` / `game.toggle` | `gameMode` |
| `media.playPause` / `media.next` / `media.previous` | `media` na sessão tocando, senão a primeira de `$script:mediaSessions` |
| `sound.muteToggle` / `mic.muteToggle` | `mute` / `micMute` (conferir a assinatura depois do medidor) |
| `power.efficiency` / `power.balanced` / `power.performance` | `powerMode` |
| `avell.office` / `avell.balance` / `avell.turbo` | `avell` (com a capacidade) |
| `windows.lock` | `launch lock` |

No Modo Jogo só passam `ping`, `game.off`, `game.toggle`, `media.*`, `sound.*`, `mic.*`; o resto responde `jogo`.

## Regras do host (`api.ps1`)
- Vigia `FolderWatch(api\pedidos, '*.json')`. A cada leitura: até 20 arquivos, do mais velho ao mais novo; cada um lido e **apagado na hora**; > 30 s responde `velho`; > 10 pedidos em 10 s responde `limite`; resposta gravada em temporário e renomeada.
- Ao abrir e fechar o notch: esvazia as duas pastas (pedido com o notch fechado não roda depois); respostas > 60 s apagadas.
- Na partida: confere o ACL de `api\`; escrita para Todos (S-1-1-0), Usuários (S-1-5-32-545) ou Usuários Autenticados (S-1-5-11) → API desligada, log diz por quê.
- Log: uma linha por pedido `API: <acao> (<origem>) ok|recusado <erro>`; `valor` só se for da lista permitida.

## Cliente `notch-acao.ps1 -Acao <id> [-Valor x] [-Origem x] [-Esperar 3]`
- Mesma pasta de dados do `dados.js` (respeita `NOTCH_DATA_DIR`); espera a resposta a cada 100 ms.
- Saída: 0 ok; 1 recusado (imprime `erro`); 2 notch não respondeu ou `notch2.vivo` > 15 s.
- Exemplo KDE Connect: `conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<repo>\notch2\api\notch-acao.ps1" -Acao media.playPause -Origem kde`.

## Passos
1. `api.ps1` com as puras: `Test-ApiRequest`, `ConvertTo-ApiMessage`, limitador. 2. Vigia e respostas. 3. Config e capacidade. 4. Cliente. 5. Chave nos Ajustes. 6. `CONTRATOS.md`.

## Testes da executora
- Parser de todo `.ps1`.
- `api.test.ps1` em pasta temporária com `Invoke-UiMessage` falso que registra o JSON: recusas (`id` inválido, arquivo grande, ação/valor desconhecidos, velho, limite, filtro do Modo Jogo, API desligada); tradução de cada ação; resposta gravada de uma vez; limpeza das pastas; ACL simulado.
- Cliente sem host: código 2 no tempo esperado; com respondedor falso (job que grava a resposta): código 0.
- Interface: `npm ci`, `npm run build`, `npm run lint`, testes (`api.enabled` padrão `false`, capacidade), preview `PREVIEW_SLOT=59`, cena `ajustes-sobre-api`.

## Roteiro no notch real (orquestradora)
Ligar a API nos Ajustes · `ping` código 0 · `media.playPause` com Spotify · `notch.open apps` foca a busca e dá para digitar · `sound.muteToggle` duas vezes · com `modo-jogo.ativo`: `notch.open` responde `jogo` (não rodar `game.on` de verdade sem o Gustavo: fecha apps) · desligar a API → `desligada` · conferir log e `Get-Acl` · KDE Connect só depois do teste do KDE.

## Riscos
`notch.open` vindo de fora pode ter o foco recusado pelo Windows [S] (painel abre, campo sem digitar) · script pode ligar o Modo Jogo e fechar apps · ACL herdado estranho (pasta redirecionada) · o medidor pode mudar a assinatura do `micMute`.

## Perguntas (respondidas pela recomendação)
1. API ligada por padrão: **não, desligada, chave em Ajustes › Sobre**.
2. `game.*` e `notch.reopen` na lista inicial: **sim** (Claude Permitir/Negar fica fora).
3. Pedido feito com o notch fechado: **descartar**.
