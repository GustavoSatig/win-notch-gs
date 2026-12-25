# Plano: Antes da 0.10.0

> **Estado (25/12/2026): feito.** Saiu na v0.10.0. O que falta ver no uso de verdade está no quadro, em "Esperando você". Vale sobre qualquer status abaixo.

> Escrito em 25/12/2026, base `main` em `3dfcdc4`. Só leitura: nada foi alterado nem buildado.
> **[V]** = conferido no código, nesta máquina ou no link. **[S]** = suposição, conferir antes de depender.
> Âncoras: **AD1 a AD4**. Sessões: `Hub - notch #147` a `#150`. Slots de prévia: **270 a 273** (nenhuma cena nem plano usa de 220 em diante [V]).
> Caminhos sem prefixo são de `C:\dev\win-notch-gs\notch2\ui\src`; `host/`, `phone/`, `linux/` e `ui/tools/` são de `C:\dev\win-notch-gs\notch2`.
> Lidos: `CLAUDE.md`, `docs/retomada.md` §5, `docs/quadro.md`, `docs.test.mjs`. Só por trechos: `CONTRATOS.md`, `mao-rapida.md`, `celular.md`, `pente-fino.md`, `nome-notch.md`, `PLAN.md`. `vpns-tela.md` não foi lido.

## 1. Fases

| Âncora | Nome | Sessão | Tam. | Host? | Slot |
|---|---|---|---|---|---|
| AD1 | Conexões › Aviso "a VPN caiu" (parte 1 de 1), §2 | `#149` | M | **sim** | 270 |
| AD2 | Notch › Reabrir na última aba (parte 1 de 1), §3 | `#147` | P | não | 271 |
| AD3 | Jogo › Atalho de teclado do Modo Jogo (parte 1 de 1), §4 | `#148` | M | **sim** | 272 |
| AD4 | Celular › Bateria do celular no notch (parte 1 de 1), §5 | `#150` | M | **sim** (pouco) + ponte | 273 |

**Regras das quatro**
- Em texto novo escreva sempre "Notch". A troca do nome antigo é a `#151`.
- A executora não edita `LOG.md`, `NOTCH2.md`, `CLAUDE.md`, `README.md`, `docs/quadro.md`, `CONTRATOS.md` nem `data/novidades.json`. Ela entrega na resposta o texto para o `CONTRATOS.md`.
- Todas rodam: `tsc`, lint, `node --test` dos testes citados e dos vizinhos. Com host: parser, `host-lint.ps1`, `cs-bundle.test.ps1` e os `*.test.ps1` citados. Build e prévia ficam com a orquestradora.
- `.ps1` com acento: BOM UTF-8. Siga o fim de linha que o arquivo já tem.

## 2. Conexões › Aviso "a VPN caiu" (AD1)

**Objetivo:** uma VPN que estava ligada caiu sem ele pedir, e o notch avisa, mesmo fechado.

**Fora:** religar sozinho; clicar no cartão para abrir a tela de VPNs; ajuste novo; WireGuard, Cisco, OpenVPN Connect e outros clientes; Linux; celular.

### 2.1 Hoje
- Sem a tela de VPNs aberta, `host/vpn.ps1` não lê nada [V, `:16`].
- Ler as placas pelo .NET custa ~26 ms e não usa `Get-NetAdapter` [V, `vpn.ps1:7,133`].
- Já existe a classe `Notch2.NetworkWatch(Dispatcher, Action)`: avisa quando o endereço de uma placa muda e junta avisos por 1 s [V, `host/watchers.cs:35-57`]. O `profiles-auto.ps1` já a usa.
- `vpnNotice`, o cartão `vpnGame` (6 s) e a linha no sino já existem, para "VPN ligada no Modo Jogo" [V].

### 2.2 Decisões
- **Sem ficar perguntando.** Um `NetworkWatch` próprio lê as placas só quando a rede muda. O único relógio é um disparo de **10 s** para confirmar a queda.
- **Só liga** se o FortiClient ou o OpenVPN estiver instalado (`$script:VPN_READERS.appPath`).
- **Início em `Reset-VpnWatch`**, que já roda no `ready`, se ainda não existir. **Fim em `Stop-Vpn`.** Assim o `notch2.ps1` não muda.
- **Leitura base** no início. Depois, em cada aviso, comparar a contagem `active` por cliente de `ConvertTo-VpnAdapterItems`. Diminuiu = queda em suspeita.

**Queda ou desligamento?** Conferir de cima para baixo, no fim dos 10 s:

| Situação | Como o notch sabe | Resultado |
|---|---|---|
| Desligada pelo notch | `disconnect` ou `disconnectAll` em `vpnPending`, ou pedido há menos de 30 s | silêncio |
| PC dormiu | "acordado" menor que "ligado" desde a última leitura (§2.3) | silêncio por 3 min depois de acordar |
| Jogo ou tela cheia | `$script:gameOn`, `$script:fullscreen` ou `$script:VPN_PROC_READERS.blocked` | silêncio, só atualiza a base |
| Voltou sozinha | contagem igual à de antes | silêncio |
| Rede trocada ou cabo tirado | IP do cabo e do Wi-Fi (`Get-NetLinks`) diferente do de antes | silêncio |
| Sem rede agora | cabo e Wi-Fi sem IP | espera até 120 s: voltou com o mesmo IP e a VPN não voltou = **avisa**; passou disso = silêncio |
| OpenVPN desligado no app dele | o `openvpn.exe` daquela conexão encerrou | silêncio |
| OpenVPN caiu | placa caiu e o `openvpn.exe` continua vivo, tentando voltar | **avisa** |
| FortiClient desligado na janela dele | a janela da frente era do FortiClient quando a placa caiu | silêncio |
| FortiClient, qualquer outro caso | não dá para separar | **avisa** |

**Onde não dá para separar**
- **FortiClient pelo menu da bandeja:** pode avisar à toa. Aceito: é um cartão de 6 s.
- **OpenVPN que morre com erro** (senão religa): fica em silêncio, igual a um desligamento.
- **OpenVPN com `persist-tun` no perfil:** a reconexão não fecha a placa ([documentação do OpenVPN](https://openvpn.net/community-docs/controlling-a-running-openvpn-process/), lida só no resumo da busca). Então a placa pode seguir ligada durante a queda e **o notch não avisa** [S no Windows dele]. Não contornar: ler o perfil ou o log dele é proibido, e medir tráfego exigiria ficar perguntando.

### 2.3 Detalhes de implementação
- **Dormiu:** `GetTickCount64` (conta o sono) menos `QueryUnbiasedInterruptTime / 10000` (não conta). Guardar a diferença em cada leitura; cresceu mais de 30 s = dormiu. Conferido no ThinkPad, que só tem Modern Standby: 68 h de diferença acumulada [V]. C# novo em `host/vpn.cs`, compatível com C# 5.
- **Processos do OpenVPN:** guardar os pids de `$script:VPN_PROC_READERS.procPids` enquanto ligado. Só lista nomes, sem abrir handle [V]. **Não usar `procCmd`**, que abre handle. Cada placa ligada tem um processo: se os pids guardados ainda vivos passam das placas ligadas, há um tentando voltar.
- **Janela da frente:** pid da janela (molde: `ForegroundPid` em `host/fps.cs:166`) comparado com os pids de `GetProcessesByName` para `FortiClient`, `FortiTray` e `FortiSettings`. Sem handle. `FortiTray` e `FortiSettings` existem nesta máquina [V]; `FortiClient` é o nome da janela principal [S]. Ler no momento da suspeita, nunca em jogo, tela cheia ou anti-cheat.
- **Leitores trocáveis:** relógio (`$script:VPN_NOW`), sono, pids, janela da frente e links entram em blocos que o teste substitui.
- **Lógica separada:** `Test-VpnDrop` recebe os fatos e devolve `warn`, `wait` ou `silent` com o motivo. Quem lê o sistema é outra função.

### 2.4 O que a pessoa vê
- Cartão: **"A VPN caiu"**, segunda linha **"FortiClient"** ou **"OpenVPN"**. 6 s, clique fecha.
- Sino: título **"A VPN caiu"**, texto com o cliente.
- Duas quedas juntas: um cartão só, "FortiClient, OpenVPN".

### 2.5 Contrato
`vpnNotice` (H→U) ganha um campo opcional:

`{ type: 'vpnNotice', count: 1, names: ['FortiClient'], reason: 'dropped' }`

- `reason` ausente, ou diferente de `'dropped'` = o aviso do Modo Jogo, como hoje.
- `count` = clientes que caíram. `names` = só rótulo do cliente, nunca perfil nem túnel.
- No log: `VPN: caiu (FortiClient)` e `VPN: queda ignorada (<motivo>)`.
- No sino o id é `vpn-dropped`, separado de `vpn-game`.
- Celular: `vpnNotice` já é `skip` em `lib/remote.ts:100` [V]. Sem config nova.

### 2.6 Arquivos

| Arquivo | Muda |
|---|---|
| `host/vpn.ps1`, `host/vpn.cs` | vigia, `Test-VpnDrop`, envio, tempo dormindo |
| `contracts/messages.ts`, `lib/vpn.ts`, `hooks/use-vpn-notice.ts` | `reason`, título e aviso no sino |
| `components/peeks.tsx` (`VpnGamePeek`), `components/dock-notice.tsx` | título conforme `reason` |
| `host/testes/vpn.test.ps1`, `ui/tools/testes/vpn.test.mjs` | casos novos |
| `ui/tools/scenes/vpn-caiu.mjs` | novo |

### 2.7 Passos
1. `vpn.cs`: tempo dormindo.
2. `vpn.ps1`: leitores trocáveis e `Test-VpnDrop`, com os testes.
3. `vpn.ps1`: vigia, suspeita de 10 s, espera de até 120 s, envio e fim no `Stop-Vpn`.
4. Interface: `reason`, título e sino.
5. Cena.

### 2.8 Testes e cena
- **Host:** uma verificação para cada linha da tabela da §2.2. Mais: sem cliente instalado o vigia não nasce; dois `ready` seguidos não criam dois vigias; `Stop-Vpn` solta tudo; nenhum nome de perfil no log nem na mensagem (usar os `SENTINELA` que o teste já tem); o trecho novo não usa `procCmd`.
- **Interface:** `reason` ausente, válido e inválido; textos; ids diferentes no sino.
- **Cena `vpn-caiu` (slot 270):** cartão no notch e no dock, "Os dois", dois clientes, linha no sino. O aviso do Modo Jogo continua com o texto dele.

### 2.9 No notch real
- **Orquestradora:** abrir o notch, esperar 5 min e conferir no `notch2.log` que não há aviso nem erro. Ligar e desligar o Wi-Fi com a VPN desligada: nada aparece.
- **Só o Gustavo:** (1) FortiClient ligado e desligado pela janela dele: silêncio. (2) Desligado pelo menu da bandeja: o cartão pode aparecer, e isso prova o caminho todo. (3) OpenVPN desligado no GUI: silêncio. (4) Dormir e acordar com VPN ligada: silêncio. (5) Uso normal: avisou quando caiu de verdade?

### 2.10 Linux, celular e novidade
- **Linux:** fora. Quando for feito, o NetworkManager dá o motivo exato (`StateChanged`, motivo 2 = a pessoa desligou) [V, `linux/vpn.js`], então não precisa de adivinhação.
- **Celular:** não aparece.
- **Novidade:** §7.

### 2.11 Riscos

| Risco | Como lidar |
|---|---|
| OpenVPN com `persist-tun` nunca avisa | escrito na §2.2; o teste real diz |
| Aviso à toa no FortiClient | 10 s de espera e janela da frente; se incomodar, tirar o FortiClient em uma linha |
| VPN troca o IP que `Get-NetLinks` lê | comparar só IP de cabo e Wi-Fi, nunca gateway nem rota |

## 3. Notch › Reabrir na última aba (AD2)

**Objetivo:** abriu de novo em até 5 minutos, o painel volta como estava. Passou disso, abre na aba Agora.

**Fora:** lembrar depois de reiniciar o notch; ajuste para mudar o prazo; rolagem, busca digitada e telas internas da aba Controle.

### 3.1 Hoje
- **A aba já é lembrada, sem prazo:** `closePanel` e `closeSide` não mexem em `tab` [V, `components/notch.tsx:286-322`].
- **O que se perde ao fechar:** Ajustes, Agenda, Agentes e Música [V].

### 3.2 Decisões

| O que estava aberto | Volta? | Por quê |
|---|---|---|
| Aba | sim | |
| Agenda, Agentes, Música | sim | são telas de leitura |
| Ajustes, na mesma página | sim | sair com o mouse no meio de um ajuste é o caso que mais incomoda |
| Avisos, visão de tarefas | não, volta a aba de baixo | são consultas rápidas |
| Telas da aba Controle (Som, Rede, VPNs, Docker) | não, volta a aba Controle | cada uma liga uma leitura ao abrir |
| Aba Apps na Bandeja | não, volta em Janelas | é o comportamento de hoje |

- **Prazo:** `LAST_PANE_MS = 5 * 60_000`. **Premissa:** abrir na Agora depois do prazo muda o que existe hoje. Para voltar ao de antes, basta essa constante.
- **Destino pedido sempre vence.** A lembrança só vale para quem abre sem destino.

| Como abriu | O que faz |
|---|---|
| Mouse na faixa, clique na faixa, mouse no dock ou no Neko | usa a lembrança |
| Pedido ou aviso do Claude (`openNow`) | aba Agora |
| Tecla Win, busca, chip, botão do dock, selo, atalho (`openPart`) | o destino pedido |
| Prévia do arquivo de ajustes | Ajustes › Perfis |
| Trocar de janela em "Os dois" com o painel aberto | continua no que está aberto |
| Notch no celular | não muda: usa peças próprias |

- **Uma lembrança só** para notch e dock.
- Some com o recarregar da página. Nada em `localStorage`.
- A folha que não existe mais (música parou, sem agentes, módulo Agenda desligado) não volta: fica só a aba.

### 3.3 Implementação

`lib/last-pane.ts` (novo, sem React):
```ts
export const LAST_PANE_MS = 5 * 60_000
export type LastSheet = 'calendar' | 'agents' | 'media' | 'settings' | null
export interface LastPane { tab: Tab; sheet: LastSheet; page: SettingsPage | null; at: number }
/** O que abrir: a lembrança dentro do prazo, ou a aba Agora */
export function paneToOpen(last: LastPane | null, now: number): { tab: Tab; sheet: LastSheet; page: SettingsPage | null }
```

No `components/notch.tsx`:
1. `shown.current` ganha `agents`, `media` e a página dos Ajustes.
2. `rememberPane()` grava a lembrança se `shown.current.open`. Chamar em três lugares, **antes** de zerar os estados: `closePanel`, `closeSide` e o `setOpen(false)` do menu rápido (`:1448`). Fechar de novo com o painel já fechado não pode renovar a hora.
3. `openLast(at)`: painel fechado = aplica `paneToOpen`; já aberto = não mexe. Depois chama `openPanel(at)`.
4. Trocar `openPanel` por `openLast` só nos pontos sem destino: `:930` (mouse, por `setTimeout`), `:964` (dock), `:1371` (aviso do dock que não é "terminou") e `:1438` (clique). `openNow` e `openPart` ficam com `openPanel`.
5. Página dos Ajustes: hoje ela mora dentro do `SettingsView` [V, `settings-view.tsx:61`]. Acrescentar `onPage(page)` e guardar em ref no `notch.tsx`, sem redesenhar. Reabrir usa o `openSettings(page)` que já existe.

Data do futuro ou relógio que andou para trás = lembrança vencida.

### 3.4 Arquivos

| Arquivo | Muda |
|---|---|
| `lib/last-pane.ts`, `ui/tools/testes/last-pane.test.mjs`, `ui/tools/scenes/ultima-aba.mjs` | novos |
| `components/notch.tsx` | §3.3 |
| `components/panel-view.tsx`, `components/settings-view.tsx` | `onPage` |

Sem mensagem, config, host nem ajuste.

### 3.5 Testes e cena
- **`last-pane.test.mjs`:** sem lembrança; 4 min 59 s; 5 min e 1 ms; relógio para trás; cada folha; `openNow` e `openPart` continuam em `openPanel` (conferir pelo texto do `notch.tsx`).
- **Cena `ultima-aba` (slot 271):** fechar e reabrir em cada aba e folha; Ajustes numa página que não é Geral; cartão do Claude vence; tecla Win vence; prazo vencido (trocar `Date.now` na página); música que parou; "Os dois"; Modo Dock.
- **Cuidado:** cenas que fecham com os Ajustes abertos agora reabrem neles. A executora procura com grep as cenas que fecham e reabrem sem `load` e lista na entrega. `botao-do-meio.mjs:73` e `botoes.mjs:130` contam com "lembra a última aba" e seguem valendo, porque estão dentro do prazo.

### 3.6 No notch real
- **Orquestradora:** Ajustes › Teclado, sair com o mouse, voltar: mesma página. Win+N com a aba Trabalho lembrada: abre Avisos. Esperar 5 min: abre na Agora.
- **Só o Gustavo:** dizer se 5 minutos é o tempo certo no uso.

### 3.7 Linux, novidade e riscos
- **Linux:** igual, é só interface.
- **Novidade:** nenhuma. A aba já voltava, e a 0.10.0 está no teto de itens.
- **Riscos:** passar o mouse para ver a Agora e cair nos Ajustes. Se incomodar, tirar `settings` da lista de folhas é uma linha.

## 4. Jogo › Atalho de teclado do Modo Jogo (AD3)

**Objetivo:** ligar o Modo Jogo pelo teclado, sem risco de fechar apps por engano.

**Fora:** ligar sozinho quando o CS2 abre; desligar pelo teclado; escolher outra combinação; Linux.

### 4.1 Hoje
- Só liga pelo notch. O pedido é `Invoke-DeviceAction @{ type='gameMode'; on=$true }` [V, `host/device.ps1:465`]: roda o `modo-jogo.ps1`, que fecha apps e encerra os de segundo plano.
- `host/mic.ps1` e `host/mic-key.cs` já trazem o molde: `RegisterHotKey`, pausas, conflito e registro falso para teste [V].
- O `PLAN.md:153-154` já sugeria **Ctrl+Alt+J** [V].

### 4.2 Decisões
- **Ctrl+Alt+J, dois apertos.** O primeiro só avisa. O segundo, de 400 ms a 5 s depois, liga. Segurar a tecla não conta (`MOD_NOREPEAT`).
- **Só com o Alt da esquerda.** AltGr chega como Ctrl+Alt: conferir `Hotkey.Alt`, como o `ask-keys.ps1` já faz.
- **Só liga.** No Modo Jogo o atalho é solto, então desligar continua pelo notch. Manter tecla registrada durante o jogo quebraria a regra das outras.
- **Pausas iguais às do microfone:** ajuste desligado, interface não pronta, Modo Jogo, tela cheia e anti-cheat. A tecla volta ao Windows, sem gancho de teclado e sem handle em outro processo.
- **O segundo aperto confere tudo de novo:** pausas, capacidade `gameMode` e `$script:gameProc` parado.
- **O ajuste fica em Controle › Modo Jogo**, na coluna da direita. A página Teclado está cheia, e ali já se vê o que vai fechar.
- **Padrão ligado.** O primeiro aperto não faz nada além de avisar.

### 4.3 O que a pessoa vê

Cartão de 300 x 46, o mesmo do volume e do microfone:

| Momento | Primeira linha | Segunda linha | Tempo |
|---|---|---|---|
| 1º aperto | **Aperte de novo para ligar o Modo Jogo** | Ctrl+Alt+J · fecha até 6 apps | 5 s |
| 1º aperto, nada marcado para fechar | igual | Ctrl+Alt+J | 5 s |
| 2º aperto | **Ligando o Modo Jogo…** | | 1,5 s |

- Um app só: "fecha 1 app". O número é a soma das duas listas salvas, por isso "até".
- Com o painel aberto (faixa de 260 x 30), só "De novo liga o Modo Jogo".
- Linha do ajuste: **"Ligar com Ctrl+Alt+J"**, detalhe **"Aperte duas vezes para confirmar"**. Com conflito, o detalhe vira **"Outro programa já usa Ctrl+Alt+J"**, em âmbar.

### 4.4 Contratos
- **H→U `gameKey`:** `{ type: 'gameKey', phase: 'ask' | 'start', apps: number }`. Entra em `SLEEP_EVENT_TYPES` (`host/sleep.ps1:39`), ao lado de `keyOsd`: atrasada não serve. No celular, `skip` em `lib/remote.ts`.
- **H→U `gameConfig`:** ganha `hotkey: { on: boolean, taken: boolean }`. **Ausente = o host não tem o atalho e a linha some.** Dispensa capacidade nova e cobre o Linux.
- **U→H `gameConfigSave`:** ganha `hotkey?: boolean`. Ausente = mantém o salvo, igual ao `openApps`. A tela só manda se recebeu `hotkey`.
- **Config:** `config.json › modoJogo › atalho`, booleano. Chave ausente ou de outro tipo = ligado.

### 4.5 Arquivos

| Arquivo | Muda |
|---|---|
| `host/game-key.ps1` | novo: `Get-GameKeyPause`, `New-GameKeyHook`, `Sync-GameKey`, `Stop-GameKey`, `Receive-GameKey` |
| `host/mic-key.cs` | nome `ctrlAltJ` no `Spec`, fora de `Names` |
| `host/game.ps1` | ler e gravar `atalho`, `hotkey` na mensagem |
| `host/notch2.ps1` | carregar o arquivo e chamar `Sync-GameKey` e `Stop-GameKey` onde o `Sync-MicKey` e o fim dele já são chamados |
| `host/sleep.ps1`, `host/settings-transfer.ps1` | evento; `atalho` junto de `desligarWSL` (`:350,551,552,572`), com o cuidado de que ausente = ligado |
| `contracts/messages.ts`, `lib/device.ts`, `lib/game-apps.ts`, `hooks/use-game.ts` | tipos e leitura |
| `lib/key-osd.ts`, `hooks/use-key-osd.ts`, `components/key-osd.tsx` | `kind: 'game'`, com tempo próprio |
| `components/game-config.tsx`, `components/notch.tsx` (`:1523`, a roda ignora também `game`), `lib/remote.ts` | linha do ajuste e exceções |
| `host/testes/modo-jogo-atalho.test.ps1`, `ui/tools/testes/modo-jogo-atalho.test.mjs`, `ui/tools/scenes/modo-jogo-atalho.mjs` | novos |

Atualizar também `ui/tools/scenes/modo-jogo-apps.mjs:175`, que confere a lista exata de campos, e os testes `modo-jogo-apps` e `levar-ajustes`.

### 4.6 Passos
1. `mic-key.cs` e o teste da combinação.
2. `game-key.ps1` com registro, relógio e ligação falsos nos testes.
3. Config em `game.ps1` e em "Levar ajustes".
4. Ligar no `notch2.ps1`.
5. Interface: aviso, linha do ajuste, cena.

### 4.7 Testes e cena
- **Host, sempre com registro falso e sem rodar o `modo-jogo.ps1`:** um aperto não liga; dois em 200 ms não ligam; dois em 2 s ligam uma vez; dois em 6 s voltam a perguntar; AltGr não conta; pausa entre os dois apertos cancela; `gameProc` rodando não liga de novo; conflito 1409; config ausente = ligado; salvar sem `hotkey` mantém.
- **Interface:** textos com 0, 1 e 6 apps; tempos; `hotkey` ausente não mostra a linha nem manda o campo.
- **Cena `modo-jogo-atalho` (slot 272):** os dois cartões, painel aberto, dock, Modo fino, linha do ajuste nos três estados, tela sem cortar a última linha da coluna.

### 4.8 No notch real
- **Orquestradora:** com as listas de fechar **vazias**, ou só o primeiro aperto: cartão aparece e some em 5 s. `notch2.log` mostra o registro. Criar o arquivo `modo-jogo.ativo` à mão: o atalho é solto; apagar: volta. **Não dar o segundo aperto com os apps dele abertos.**
- **Só o Gustavo:** os dois apertos de verdade; conferir se algum programa dele já usa Ctrl+Alt+J.

### 4.9 Linux, celular, novidade e riscos
- **Linux:** não tem (`hotkey` ausente). **Celular:** não aparece.
- **Novidade:** §7.

| Risco | Como lidar |
|---|---|
| Fecha apps com trabalho aberto | dois apertos e o número de apps no aviso |
| O cartão pode estar coberto por um pedido do Claude | o segundo aperto ainda liga; aceito, a combinação não sai sem querer duas vezes |
| Outro programa usa Ctrl+Alt+J | aviso na linha do ajuste |
| AltGr+J que digita algo em outro teclado | a tecla se perde enquanto o atalho está ligado; ABNT2 não usa [S] |

## 5. Celular › Bateria do celular no notch (AD4)

**Objetivo:** ver no notch a bateria do celular pareado, com a hora da leitura.

**Fora:** ler com o app fechado; aviso de bateria baixa (a leitura velha avisaria errado); iPhone e Firefox; faixa fechada; Linux.

**Vale o custo?** Sim, se ficar deste tamanho. O limite é real: a leitura é de quando o app esteve aberto. Sem a hora ao lado, o número enganaria.

### 5.1 O que o Chrome no Android entrega
- `navigator.getBattery()` existe no Chrome e no Samsung Internet, só em contexto seguro (HTTPS). Não existe no Firefox nem no Safari [V, [compatibilidade da MDN](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Navigator.json)]. A ponte já usa HTTPS pelo Tailscale.
- **Não existe em service worker** [V, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Battery_Status_API)]: com o app fechado não há leitura.
- **Em segundo plano a página pode ser congelada.** O último momento confiável é `visibilitychange` para escondida [V, [Chrome](https://developer.chrome.com/docs/web-platform/page-lifecycle-api)].
- Sem dado, o navegador finge "100%, carregando" [V, [W3C](https://www.w3.org/TR/battery-status/)]. Não dá para distinguir de cheio na tomada. Aceito: o celular sempre tem bateria.
- A permissão `battery` vale por padrão para a própria página, e a ponte não manda `Permissions-Policy` [V, `phone/server.js`].

### 5.2 Decisões
- **O app manda** ao abrir, ao voltar para a tela, quando o nível ou a tomada mudam com o app visível, e ao sair da tela (com `keepalive`).
- **Manda para todos os notes** do painel que têm token. Falha é ignorada: não conta na saúde da conexão nem mostra erro. **404 = ponte antiga**, não tenta mais até recarregar.
- **A hora é a da ponte**, não a do celular.
- **Só na memória da ponte.** Some quando ela reinicia. Nada no log.
- **Sem limite de envio:** só guarda o último valor por aparelho pareado, e o `estado.json` sai no ciclo que já existe [V, `phone/server.js:780`].

### 5.3 O que a pessoa vê
- **Aba Controle, cartão Sistema:** célula "Celular", ao lado das dos acessórios, com valor **"62% · 14:32"** e o raio quando carrega. Só o aparelho de leitura mais nova.
  - Até 30 min: normal. De 30 min a 24 h: esmaecida. Mais de 24 h: some.
  - Dica do mouse: "Celular: Pixel · 62% · lido às 14:32 · atualiza com o app aberto".
- **Ajustes › Celular, em cada aparelho:** "visto agora · 62% às 14:32", mais "carregando" quando for o caso. De outro dia: "62% há 2 dias".
- iPhone, Firefox ou app antigo: nada muda.

### 5.4 Contratos

**Rota `POST /api/battery`**, na mesma ordem das outras: Host → Origin → dono do Tailscale → Bearer. Fica depois de `/api/device`.
- Corpo: `{ level: 0 a 100 (inteiro), charging: boolean }`.
- **204** guardou. **400** `{ error: 'pedido' }` fora do formato. **413** corpo grande. **405** outro método. O aparelho sai do Bearer, nunca do corpo.

**`celular\estado.json › devices[]`** ganha `battery?: { level, charging, at }`, com `at` em ISO. Ausente = nunca leu.

**Mensagem `phone` › `state.devices[]`** ganha o mesmo `battery?`. No PowerShell, montar a tabela do aparelho e **só acrescentar a chave se houver leitura válida**: `$(if ...)` vazio vira `{}`. No celular, `phone` já é `skip` [V, `lib/remote.ts:71`].

### 5.5 Arquivos

| Arquivo | Muda |
|---|---|
| `phone/battery.js`, `phone/testes/bateria.test.js` | novos: valida e guarda por aparelho |
| `phone/server.js` | rota; `buildState` junta `battery`; esquecer o aparelho apaga |
| `phone/battery-logic.ts`, `phone/use-battery.ts` (em `ui/src`) | novos: conta sem React e o hook |
| `phone/phone-api.ts`, `phone/panel-app.tsx` (em `ui/src`) | `sendBattery` com `health: 'none'` e 4 s; ligar o hook |
| `host/phone.ps1` | `Get-PhoneMessage` (`:148`) |
| `contracts/files.ts`, `lib/phone.ts` | tipo, leitura e textos |
| `components/device-panel.tsx`, `components/note-tab.tsx`, `components/accessories.tsx`, `components/settings-phone.tsx` | célula e linha |
| `host/testes/celular.test.ps1`, `ui/tools/testes/phone.test.mjs`, `ui/tools/scenes/celular-bateria.mjs` | casos e cena |

O CORS já libera POST com `Authorization` e `Content-Type` [V, `phone/cors.js`]: não mexer.

### 5.6 Passos
1. Ponte: módulo, rota, estado e testes.
2. Host: repassar e testar com e sem bateria.
3. App: lógica, hook e envio.
4. Notch: célula, linha dos Ajustes e cena.

### 5.7 Testes e cena
- **Ponte:** sem Bearer 401; Origin de fora 403; dono errado 403; nível -1, 101, 50.5 e texto = 400; `charging` ausente = 400; dois aparelhos não se misturam; esquecer apaga; nenhuma linha no log.
- **Host:** sem bateria a chave não existe no JSON (nunca `{}`); lixo não passa.
- **Interface e app:** 0.62 vira 62; sem `getBattery` não manda; 404 para de tentar; idades 29 min, 31 min e 25 h; escolhe a leitura mais nova.
- **Cena `celular-bateria` (slot 273):** célula normal, esmaecida, carregando e baixa; com 0 e 2 acessórios; Ajustes com dois aparelhos, um sem leitura; sem celular.

### 5.8 No notch real
- **Orquestradora, sem celular:** subir a ponte de teste (`phone/testes/ponte-extra.js`, pasta temporária, porta 47631), mandar um POST com um token de teste criado ali e ver o `estado.json` temporário mudar. O token não vai a chat nem log.
- **Só o Gustavo, no Avell:** abrir o app e comparar o número; ligar o carregador com o app aberto; fechar o app e ver a hora parar. O ThinkPad não tem Tailscale, então lá não há o que testar.

### 5.9 Linux, novidade e riscos
- **Linux:** o host não tem ponte do celular. Nada aparece.
- **Novidade:** §7.

| Risco | Como lidar |
|---|---|
| Número velho parecer atual | hora sempre à vista, esmaece e some |
| Envio ao sair da tela se perder | o anterior fica, com a hora certa |
| Célula a mais fazer o cartão Sistema rolar no Avell | já rola com 2 ou mais acessórios; a cena confere |
| App antigo guardado no celular | a rota nova só entra quando o app se atualiza |

## 6. Ao mesmo tempo e ordem de junção

**As quatro podem rodar juntas**, dentro do limite de 4 executoras.

| Arquivo | `#147` aba | `#148` atalho | `#149` VPN | `#150` bateria |
|---|---|---|---|---|
| `components/notch.tsx` | **muito** | 1 linha (`:1523`) | | |
| `contracts/messages.ts` | | sim | sim | |
| `host/notch2.ps1` | | sim | | |
| `lib/remote.ts` | | sim | | |

Todo o resto é de uma fase só. `CONTRATOS.md` e `novidades.json` são escritos pela orquestradora na junção.

**Ordem:** `#147` (só interface, mexe mais no `notch.tsx`) → `#148` → `#149` → `#150` → `#151` (nome). Nenhuma depende de outra: se uma atrasar, junta a seguinte.

## 7. Novidades da 0.10.0 (orquestradora)

A versão já tem 12 itens, que é o máximo [V]. Para caber:

**Trocar os três itens do grupo "Perfis" por um:**
```json
{ "grupo": "Perfis", "texto": "Guarde os ajustes em perfis: troque com um clique ou sozinho (jogo, monitor, rede) e leve para outro PC", "onde": "Ajustes › Aparência › Perfis", "so": "windows" }
```

**Acrescentar dois:**
```json
{ "grupo": "Jogo", "texto": "Ctrl+Alt+J duas vezes liga o Modo Jogo", "onde": "Controle › Modo Jogo", "so": "windows" },
{ "grupo": "Conexões", "texto": "Aviso quando a VPN cai, e a bateria do celular na aba Controle", "so": "windows" }
```

Total: 12.

## 8. Rodada no notch real e como desfazer

**Rodada única, depois das quatro juntas:** §3.6, §4.8, §2.9 e §5.8, nessa ordem. O que é só do Gustavo vai para `docs/quadro.md` › "Esperando você".

**Desfazer:** um commit por fase, `git revert` do que incomodar. Sobra no máximo a chave `modoJogo › atalho` no `config.json`, que as versões antigas ignoram e preservam [V, `host/game.ps1`]. Nada muda no Windows: sem admin, sem firewall, sem registro.

## 9. Perguntas

Nenhuma. Premissas assumidas:
- depois de 5 min o painel abre na Agora;
- Ajustes também volta;
- o atalho só liga o Modo Jogo e vem ligado;
- a queda do OpenVPN só aparece quando a placa cai.
