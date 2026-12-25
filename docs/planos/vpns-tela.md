# Conexões › VPNs: tela com todas as conexões e liga/desliga (partes 2 a 6 de 6)

> **Estado (25/12/2026): parcial.** Vale sobre qualquer status abaixo. Falta a parte 4 (FortiClient na conexão escolhida), que espera a sonda no ThinkPad. Ver `docs/quadro.md`.

Plano de 15/12/2026 (planejador Opus, esforço alto), sobre a main em `0af6502`, com a parte 1 (`e503be8`) já juntada. **Substitui a §11.3 a §11.6 de `vpns.md`**; as §0 a §11.2 de lá ficam como histórico. Âncoras internas: **VP2 a VP6**. Prévia: slots **96** (VP2), **97** (VP3), **98** (VP4) e **99** (VP5); o 95 é da VP1 (conferir se estão livres antes de abrir).

Pedido do Gustavo (15/12, depois de testar a VP1 no ThinkPad): "listar tudo"; "conexão direto com o notch" ou "abrir o app já tentando conectar na conta que tem" (FortiClient deve ter 2 contas salvas; o OpenVPN tem várias); a folha atual cobre os sliders e é pequena.

**Depende da Central › Organização (parte 1)**, que cria o gancho `onOpenVpn` (`docs/planos/central-organizacao.md` §5). A VP2 só começa depois dela juntada.

---

## 1. Fatos pesquisados

### 1.1 OpenVPN GUI 11.62
- **Nome que o `--command` aceita:** o **nome do arquivo `.ovpn` sem a extensão**, não o nome da subpasta (`openvpn_config.c`, `AddConfigFileToList`; a extensão vem do ajuste `config_ext`, padrão `ovpn`).
- **Subpastas:** o GUI desce até **20 níveis**. Lê primeiro a pasta do usuário (`config_dir` em `HKCU\Software\OpenVPN-GUI`, padrão `%USERPROFILE%\OpenVPN\config`) e depois a global (`config_dir` em `HKLM\SOFTWARE\OpenVPN`, padrão `%ProgramFiles%\OpenVPN\config`). Dentro de cada pasta, arquivos antes das subpastas.
- **Nome repetido:** compara só o nome do arquivo, sem a pasta; **o primeiro achado vence**. Se cada subpasta tiver um `client.ovpn`, o GUI mostra um perfil só. A lista do notch segue a mesma regra [S: a sonda conta os repetidos].
- **Comandos:** `--command connect <nome>` (se já está conectado, mostra a janela de status), `disconnect <nome>`, `reconnect <nome>`, `disconnect_all`, `exit`, `rescan`, `silent_connection 0|1`.
- **Sem o GUI aberto:** os comandos não fazem nada, **exceto o `connect`**, que vira `--connect <nome>` e esse processo **vira o próprio GUI** (bandeja, conecta). Com o GUI aberto, o processo novo repassa o pedido e sai. O notch dispara e **nunca espera nem mata** o processo.
- **Senha, usuário e OTP:** quem pede é a janela do GUI. O notch não passa credencial. O serviço interativo (`openvpnserv`, já rodando no ThinkPad) deixa um usuário comum conectar sem admin.
- **Saber o resultado:** a **placa** sobe; com mais de uma conexão, cada uma usa uma placa (nº de placas do OpenVPN em Up = nº de conexões ligadas). **Qual perfil está ligado não sai do GUI** (dica de bandeja própria do Windows 11; `szTip` só traz "OpenVPN GUI"; sem `--command status`; gerência com senha gerada). O caminho limpo é a **linha de comando do `openvpn.exe`**, que o GUI monta com `--config "<arquivo>.ovpn"`: `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)` + `NtQueryInformationProcess(ProcessCommandLineInformation = 60)`, sem ler memória e sem WMI [S]. O log por perfil foi **descartado** (abrir negando escrita pode derrubar o `openvpn.exe`).

### 1.2 FortiClient 7.0.x: conectar uma conexão salva
- **Não há caminho suportado na instalação completa.** O `FortiSSLVPNclient.exe` não vem no FortiClient instalado (está no pacote *FortiClientTools*, do portal de suporte com conta); exige `-u user:pass` e não tem SAML/SSO; no 7.2.4 nem o pacote traz mais a pasta. Baixar ferramenta no ThinkPad da firma está fora de cogitação. `ipsec.exe` é do FortiClient 3/4 e pede admin. `FCConfig.exe` importa/exporta config (admin, mexe na config): fora. Protocolo de URL: nenhum documentado [S].
- **O que sobra:** abrir o app e, no máximo, deixá-lo com a conexão certa escolhida por UI Automation (como o `scripts/avell-modo.ps1`). **É frágil** (árvore de acessibilidade pode só aparecer com cliente de automação se for Chromium/Electron; idioma; versão atualizada pela TI; com VPN ligada a escolha trava).
- **Máximo realista:** (1) listar nomes (sólido); (2) estado do cliente (sólido); (3) abrir o FortiClient (sólido); (4) escolher a conexão no app (experimental) [S]; (5) clicar em "Login SAML/Conectar" (mais frágil, opcional): abre o navegador e ele termina o MFA lá. **Nunca** senha, código ou usuário.

### 1.3 FortiClient: onde ficam as conexões salvas
- **SSL VPN:** `HKLM\SOFTWARE\Fortinet\FortiClient\Sslvpn\Tunnels\<nome>` e cópia por usuário em `HKCU\Software\Fortinet\FortiClient\Sslvpn\Tunnels\<nome>`. **IPsec:** `...\FortiClient\IPSec\Tunnels\<nome>`. O nome da subchave é o "Nome da VPN".
- Os valores (endereço, usuário cifrado, `sso_enabled`, `use_external_browser`, `azure_auto_login`, `promptusername`...) **nunca são abertos**: só `GetSubKeyNames()` das duas chaves `Tunnels`, nos dois hives, em `RegistryView.Registry64`.
- **Estado por conexão:** não há. A placa `Fortinet Virtual Ethernet Adapter (NDIS 6.30)` sobe tanto com SSL quanto com IPsec no 7.0 (até a 7.4.5 pode haver também uma placa "SSL VPN" separada [S]). O processo do túnel roda como SYSTEM: a linha de comando dele não é legível.

### 1.4 Largura do painel
O painel aberto mede sempre **760 × 310 px de CSS** (`SIZES.open`); P/M/G só mudam o zoom. O "mais estreito" do ThinkPad é só físico, o layout é o mesmo. Uma tela própria ocupa o painel inteiro como a Rede: duas colunas de cartão, ~240 px úteis, ~6 a 7 linhas por cartão, com rolagem. **Cabe.**

### 1.5 Pontos do código que importam
- `Send-ToUi` não loga a carga. O espelho do celular é lista de tipos permitidos (`$PHONE_MIRROR_TYPES`, sem `vpn`); os pedidos do celular passam pela lista do `phone-mirror.ps1`, que recusa tipo desconhecido.
- **O sino (`lib/notices.ts`) grava em `localStorage` (disco).** O aviso do Modo Jogo (VP5) não pode levar nome de perfil.
- `useScreenShare().share.on` = o celular está vendo a tela do PC: serve para esconder nomes.
- A folha atual (`quick-toggles.tsx`, `open === 'vpn'`, `POPOVER`) some. A tela Rede continua sem seção de VPN.

---

## 2. Decisões

1. **Tela própria "VPNs"** (`NoteView = 'vpn'`), aberta pela pílula "VPN" (via `onOpenVpn`). A pílula inteira abre, com `›`; **nunca liga nem desliga nada**. A folha é removida.
2. **A lista é de conexões, agrupadas por cliente.** Cliente vem da placa (como na VP1) ou da presença do app (`openvpn-gui.exe` / `FortiClient.exe`). Conexões vêm de:
   - **OpenVPN:** nomes de `.ovpn` com a mesma regra do GUI (usuário depois global; arquivos antes das subpastas; até 20 níveis; primeiro nome vence; extensão do `config_ext`). Os arquivos **nunca são abertos**: só `Directory.GetFiles/GetDirectories`.
   - **FortiClient:** só os nomes das subchaves `Sslvpn\Tunnels` e `IPSec\Tunnels` (HKLM e HKCU, juntos pelo nome).
   - Limites: 40 por cliente, 60 no total.
3. **Leiaute:** o grupo com mais conexões (OpenVPN) no cartão da direita (`1.4fr`), com busca acima de 6; os demais (FortiClient, WireGuard, Cisco...) no da esquerda (`1fr`). Com um grupo só: um cartão na largura toda, linhas em `grid-cols-2`.
4. **Busca** sem diferença de maiúscula nem de acento (NFD), com `useTypingField`/`onTyping` (como o formulário de Wi-Fi). `Esc` no campo limpa a busca e solta o foco.
5. **Nomes só na tela do PC, com uma camada nova:**
   - com o celular vendo a tela (`share.on`), tela e pílula trocam os nomes por "Conexão 1…N", desligam a busca e avisam "Nomes ocultos enquanto o celular vê a tela";
   - nunca em log, `config.json`, `localStorage`, espelho, celular, push nem sino;
   - logs só com números e códigos; toda exceção do `vpn.ps1` é logada só pelo **tipo** (`$_.Exception.GetType().Name`), nunca `$_`.
6. **OpenVPN liga/desliga pelo próprio GUI (VP3):** `"%ProgramFiles%\OpenVPN\bin\openvpn-gui.exe" --command connect "<nome>"` / `disconnect "<nome>"` / `disconnect_all`, por `Start-Process` (app de janela, sem console), com a linha de argumentos montada como **uma string só** (o `-ArgumentList` do 5.1 não põe aspas); nunca espera nem mata. O `<nome>` sai da lista fechada do host (a interface só manda o `id`) e passa em `Test-VpnProfileName`: 1 a 255 caracteres, sem `"`, sem controle, não termina em `\`, não começa com `-`.
7. **Qual perfil está ligado (VP3):**
   - **Leitura A, sempre:** atribuição em memória. O notch pediu `connect X`, o número de placas Up subiu, então é X. Vale por até 3 min depois do pedido; some quando o número volta a 0 ou com `disconnect X`.
   - **Leitura B, se a sonda confirmar [S] e o Gustavo deixar:** linha de comando dos `openvpn.exe` do próprio usuário (`Notch2.Vpn.ProcCmd`, C# 5, em `vpn.cs`). Só com a tela aberta e **nunca com o Modo Jogo ligado nem com processo de anti-cheat rodando** (mesma regra do `$TRAY_BLOCK_EXES`). Do texto só sai o nome do arquivo do `--config`; o resto é descartado na hora. **Revoga a §11.2.1** ("sem abrir handle em outro processo") só para o `openvpn.exe`.
   - **Sem perfil identificado** vira `untracked` no cliente ("1 ligada fora do notch", com "Desligar todas").
8. **FortiClient:** VP2 = só "Abrir no FortiClient ↗" (`vpnOpenApp`). VP4 (experimental, depende da sonda e do ok do Gustavo) = abre o app e escolhe a conexão por UI Automation num **processo filho** (`forticlient-pick.ps1`) com prazo de 15 s e `Kill` só dele; o nome vai pela **entrada padrão**, nunca pela linha de comando; clicar em "Login SAML/Conectar" fica atrás de uma constante desligada por padrão. Estado por conexão: placa Down = todas desligadas; Up com uma conexão só = aquela ligada; Up com várias = a que o notch escolheu há menos de 3 min (VP4), senão `unknown` ("Uma delas está ligada (veja no app)").
9. **Nada prende o notch:** nenhuma chamada síncrona espera processo externo; um pedido em andamento por cliente (botões desativados com a dica "Espere a outra terminar"); o `DispatcherTimer` de pendência (1 s) roda mesmo sem a tela aberta, só até resolver, lendo só placas e, na leitura B, os processos; prazo de **45 s para ligar e 15 s para desligar**.
10. **Extras (decisão do Gustavo; sem resposta vale a recomendação):**
    - **E1 "Lembrar a última usada"** (selo "última" e primeira do grupo): **sim**, na VP3. Fica em `%LOCALAPPDATA%\gustavo-notch\vpn.json` como **HMAC-SHA256 (sal aleatório do arquivo, `kind|nome`), 16 caracteres hexadecimais**, nunca o nome; separado do `config.json`.
    - **E2 "Fixar até 2 no topo da tela":** **não agora** (com a busca e a "última", não compensa).
    - **E3 "Botão na pílula para ligar a última":** **não** (liga sem querer, e a pílula tem ~120 px).
11. **A tela Rede não muda.** O celular continua só com o número (VP5). A API local não ganha ação de VPN.

### Divisão em partes (substitui a §11.3)

| Antes | Agora | Nome | Tamanho | Host |
| :--- | :--- | :--- | :--- | :--- |
| VP1 | VP1 | Conexões › VPNs (parte 1 de 6): ver o FortiClient e o OpenVPN ✅ | — | — |
| VP2 (metade) | **VP2** | Conexões › VPNs (parte 2 de 6): tela das VPNs com todas as conexões | M | sim |
| VP2 (metade) | **VP3** | Conexões › VPNs (parte 3 de 6): ligar e desligar o OpenVPN pelo notch | M | sim (+ C# se a sonda confirmar) |
| — (novo) | **VP4** | Conexões › VPNs (parte 4 de 6): abrir o FortiClient já na conexão escolhida (experimental) | P/M | sim |
| VP3 | **VP5** | Conexões › VPNs (parte 5 de 6): aviso no Modo Jogo, cadeado no dock e celular | M | sim |
| VP4 | **VP6** | Conexões › VPNs (parte 6 de 6): VPNs no Linux | M | não |

**Ordem:** sonda no ThinkPad (§8) → VP2 → VP3 → teste no ThinkPad → VP4 (só se a sonda mostrar a árvore acessível e ele quiser) → VP5 → VP6 (só quando ele pedir). Todas tocam o `vpn.ps1`, então **uma de cada vez**. A VP2 não depende da sonda (a regra de nomes já segue o GUI; a sonda confirma).

**Ajustes na VP5 (antiga VP3):** a contagem de ligadas soma as placas Up por cliente (o OpenVPN pode ter 2); `vpnNotice.names` vira **rótulos de cliente** (FortiClient, OpenVPN, WireGuard), nunca nome de perfil ou de túnel (o sino grava em disco).
**Na VP6:** o NetworkManager entra no mesmo `connections` (cliente `networkmanager`, `control: 'toggle'`, `type: 'nm'`); a tela da VP2 serve sem mudança, e `vpnConnect`/`vpnDisconnect` viram `ActivateConnection`/`DeactivateConnection`. O `vpnSet` e o `vpnLogin` da §3 do plano base deixam de existir.

---

## 3. Contratos (para `CONTRATOS.md` §2.4 e `contracts/messages.ts`)

**`vpn` (H->U), ampliada na VP2:**
```
{ type: 'vpn', available, reason, items: VpnItem[], connections: VpnConnection[] }
VpnItem       { id: 'v<N>', name, kind, state: 'on'|'off', control: 'none'|'app'|'toggle', error: null,
                profiles?: number,   // OpenVPN: nº de perfis distintos (nomes de .ovpn, não mais subpastas)
                active?: number,     // placas do cliente em Up (0–9)
                untracked?: number } // VP3: ligadas cujo perfil o notch não sabe
VpnConnection { id: 'c<N>', client: 'v<N>', name, type: 'ovpn'|'ssl'|'ipsec'|'nm',
                state: 'on'|'off'|'connecting'|'disconnecting'|'unknown',
                error: 'timeout'|'waitingApp'|'failed'|'appMissing'|'pickFailed'|null,
                last?: true }        // E1
```
- `control` de cliente: `app` = FortiClient com o `FortiClient.exe` presente; `toggle` = OpenVPN com o `openvpn-gui.exe` presente (só a partir da VP3; na VP2 fica `none`); `none` = o resto.
- `id` de conexão: opaco, `^c\d{1,4}$`, estável enquanto o host roda (`Get-VpnConnId`); só vale o da última lista.
- `name`: até 60 caracteres, sem controle, **só para a tela**.
- A interface ordena: ligadas e trocando primeiro, depois `last`, depois `localeCompare('pt-BR')`. O host corta em 40 por cliente, por nome (ordinal, sem maiúsculas).
- `error` dura ~15 s. `waitingApp` = passou o prazo e o `openvpn.exe` daquele perfil ainda existe (o GUI está pedindo senha; só com a leitura B). `timeout` = passou o prazo sem processo e sem placa.

**U->H novas** (validadas no host contra a última lista; um pedido por cliente; o resto é ignorado e logado sem nome):

| Tipo | Parte | Carga | O que faz |
| :--- | :--- | :--- | :--- |
| `vpnOpenApp` | VP2 (VP4 amplia) | `{ id }`: cliente com `app` ou conexão dele | abre `%ProgramFiles%\Fortinet\FortiClient\FortiClient.exe`. Na VP4, com `id` de conexão, também roda o `forticlient-pick.ps1` |
| `vpnConnect` | VP3 | `{ id }`: conexão de cliente `toggle` | `openvpn-gui.exe --command connect "<nome>"`; estado `connecting` na hora, prazo de 45 s |
| `vpnDisconnect` | VP3 | `{ id }`: conexão ou cliente | conexão: `--command disconnect "<nome>"`; cliente: `--command disconnect_all`; estado `disconnecting`, prazo de 15 s |
| `vpnCancel` | VP3 | `{ id }`: conexão em `connecting` | `--command disconnect "<nome>"` e encerra a espera [S: o GUI cancelar quem está conectando] |
| `vpnPin` | só com E2 | `{ id, on }` | — |

**Espelho e celular:** em `remote.ts` os tipos novos são `drop` e `vpn` continua `skip`; `$PHONE_MIRROR_TYPES` e a lista do `phone-mirror.ps1` não mudam (o teste confere a recusa); `api.ps1` sem ação nova.

**Arquivo (só com E1/E2):** `%LOCALAPPDATA%\gustavo-notch\vpn.json` = `{ v: 1, salt: '<base64 16 bytes>', last: { openvpn: '<hex16>'|null, fortinet: '<hex16>'|null }, pins: ['<hex16>'] }`. Gravado só depois de uma ação do Gustavo; lido no `vpnWatch on`.

**Log (só números e códigos):** `VPN: N na lista, K ligadas, C conexões`; `VPN: FortiClient aberto (notch)` | `VPN: FortiClient não abriu (<Tipo>)`; `VPN: ligar OpenVPN (notch) pedido` | `... ok em Ns` | `... sem resposta em 45 s` | `... esperando a janela do app`; `VPN: desligar (notch) ok|sem resposta`; `VPN: cancelar`; `VPN: pedido ignorado (outro em andamento|id desconhecido|sem controle)`; `VPN: escolher no FortiClient: código N`; `VPN: perfil ligado não identificado (leitura do processo indisponível)` (uma vez).

**§6 Capacidades:** `vpn` continua fixo `true`. Trocar a menção à "seção da tela Rede" por "a pílula abre a tela VPNs".

---

## 4. Arquivos por parte

**VP2 (tela e lista):**
- Criar: `notch2/ui/src/components/vpn-view.tsx`.
- Alterar:
  - `notch2/host/vpn.ps1` (BOM): leitores trocáveis novos `ovpnSettings` (registro do GUI: `config_dir`, `config_ext`), `ovpnFiles` (listagem de nomes) e `fortiTunnels` (`GetSubKeyNames`); `Get-VpnOpenVpnProfiles`, `Get-VpnFortiTunnels`, `Get-VpnConnections`, `Get-VpnConnId`, cache por data de **cada** pasta visitada; `profiles` = nº de nomes distintos; `control: 'app'` no FortiClient; `vpnOpenApp`; mensagem com `connections`.
  - `notch2/host/notch2.ps1` (rota `vpnOpenApp`, comentário da lista), `notch2/host/testes/vpn.test.ps1`.
  - `notch2/ui/src/lib/vpn.ts` (tipos, `parseVpnMessage` com `connections`, `filterConnections`, `maskNames`, `describeConnection`, `vpnPillDetail` com nome de perfil), `hooks/use-vpn.ts` (`openApp`), `components/vpn-list.tsx` (vira a linha usada pela tela), `components/quick-toggles.tsx` (pílula abre a tela, sai a folha), `components/device-panel.tsx` (`onOpenVpn` até o `QuickToggles`), `components/note-tab.tsx` (`'vpn'`, fora no celular), `contracts/messages.ts`, `lib/remote.ts`.
  - `notch2/ui/tools/testes/vpn.test.mjs`, `notch2/ui/tools/scenes/vpn.mjs` (cenas novas, slot 96; as cenas `vpn-folha` saem), `notch2/CONTRATOS.md`.

**VP3 (OpenVPN):**
- Criar: `notch2/host/vpn.cs` (C# 5, `Notch2.Vpn.ProcCmd.Read(int pid)`), só se a sonda confirmar e o Gustavo deixar.
- Alterar: `notch2/host/cs-bundle.ps1` (linha protegida `$script:csBundled -notcontains 'vpn.cs'`); `notch2/host/vpn.ps1` (`$script:VPN_RUNNER`, `Test-VpnProfileName`, pendência, timer e atribuição, leitura B com a trava de Modo Jogo e anti-cheat, `vpnConnect`/`vpnDisconnect`/`vpnCancel`, E1, `Stop-Vpn` para o timer de pendência); `notch2/host/notch2.ps1` (rotas); `notch2/host/testes/vpn.test.ps1`, `cs-bundle.test.ps1`, `celular-espelho.test.ps1` (recusa dos tipos novos); interface (`lib/vpn.ts`, `use-vpn.ts`, `vpn-view.tsx`, `vpn-list.tsx`, `messages.ts`, `remote.ts`, testes e cenas slot 97); `CONTRATOS.md`.

**VP4 (FortiClient, experimental):**
- Criar: `notch2/host/forticlient-pick.ps1` (BOM) e `notch2/host/testes/forticlient-pick.test.ps1` (BOM).
- Alterar: `vpn.ps1` (executor do ajudante, códigos de saída, atribuição de 3 min), `vpn.test.ps1`, `lib/vpn.ts` e `vpn-view.tsx` (o botão vira "Conectar no FortiClient ↗" e a dica de falha), cenas (slot 98), `CONTRATOS.md`.

**VP5 e VP6:** os arquivos da §5 do plano base (antigas VP3 e VP4), com os ajustes da §2.

---

## 5. Passos (executora)

**VP2:**
1. Ler `vpn.ps1`, `vpn.test.ps1`, `network-view.tsx`, `quick-toggles.tsx`, `note-tab.tsx`, `use-typing-field.ts`, `use-screen-share.ts` e `wifi-join-form.tsx`.
2. **Host:** regra do GUI para os perfis (duas raízes, primeiro nome vence, arquivos antes das subpastas, até 20 níveis, no máximo 500 entradas visitadas); registro do FortiClient (Registry64, HKLM + HKCU, só `GetSubKeyNames`); cliente presente pela placa **ou** pelo app instalado; ids `c<N>`; `vpnOpenApp` (`Start-Process` no exe, `try/catch` logando só o tipo); releitura das conexões no `vpnWatch on` e a cada 10 s com a tela aberta (as placas seguem a cada 2 s).
3. **Interface:** `vpn-view.tsx` com cabeçalho "‹ VPNs" e resumo "N ligadas"; cartões por grupo; linha com nome, tipo (`SSL`/`IPsec`) e estado; botão "Abrir no FortiClient ↗"; nas linhas do OpenVPN, ainda sem botão (dica "Ligar pelo notch chega na próxima parte"); busca acima de 6; vazio "Nenhuma VPN neste computador."; máscara com `share.on`; assina `useVpn` (a pílula desmonta quando a tela abre).
4. Pílula: `onClick` → `onOpenVpn`; tirar o `aria-haspopup` e o `POPOVER` da VPN.
5. Contratos, `remote.ts`, `CONTRATOS.md`, testes e cenas.

**VP3:**
1. `Test-VpnProfileName` e o executor trocável `$script:VPN_RUNNER = { param($exe, [string]$arguments) ... }`, que devolve `@{ ok }` (sem `Poll`/`Kill`).
2. **Pendência** `@{ client; connId; action; startedAt; baseline }`: sucesso do ligar = Up > base (e, com a leitura B, o processo do perfil existe); sucesso do desligar = Up < base (ou o processo sumiu); prazo de 45 s / 15 s; depois vira `timeout`, ou `waitingApp` se o processo existe (só com B).
3. Atribuição A e, se confirmada, leitura B (`vpn.cs` no bundle; testar **depois de carregar os tipos do host**).
4. `vpnConnect`, `vpnDisconnect`, `vpnCancel` e E1.
5. **Interface:** linha com [Conectar] / spinner "Conectando… Ns" + [Cancelar] / [Desconectar]; linha âmbar de erro com "Tentar de novo"; cabeçalho do OpenVPN "N ligadas · 1 fora do notch" e [Desligar todas]; pílula com spinner e "Conectando…".
6. Contratos, testes e cenas.

**VP4:**
1. `forticlient-pick.ps1`: lê o nome da entrada padrão; acha a janela do processo `FortiClient` (até 10 s); restaura se minimizada; acha o combo, `ExpandCollapse.Expand`, item com `Name` igual (sem diferença de maiúsculas), `SelectionItem.Select`, `Collapse`; confere o valor; opcional: clicar no botão `^(Conectar|Connect|Login SAML|SAML Login)$` (constante `$CLICK_CONNECT = $false`). Códigos de saída: 0 ok, 10 sem janela, 11 sem combo, 12 nome fora da lista, 13 não deu para escolher (VPN ligada?), 14 a conferência falhou, 15 sem o botão. Parâmetro só de teste: `-ProcessName`.
2. Executor no `vpn.ps1` (`ProcessStartInfo` do `powershell.exe`, `CreateNoWindow`, entrada redirecionada, nome escrito e fechado, `Kill` só dele aos 15 s).
3. Interface: o botão vira "Conectar no FortiClient ↗". Falha: "Abri o FortiClient; escolha a conexão lá."

---

## 6. Testes que a executora roda sozinha

**Host** (`powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\vpn.test.ps1`), tudo numa pasta temporária e com sentinelas:
- **Perfis do OpenVPN:** pastas falsas com `SENTINELA-A\SENTINELA-A.ovpn` (conteúdo `remote SENTINELA-SERVIDOR`); `B\client.ovpn` e `C\client.ovpn` (o primeiro vence); `.ovpn` solto; 3 níveis; `.txt` que não conta; um `.ovpn` trancado com `FileShare.None` (a listagem funciona, então nada foi aberto); pasta global com nome igual ao do usuário (vence o do usuário); `config_ext` falso `conf`.
- **FortiClient:** leitor falso; teste real numa chave temporária `HKCU\Software\notch-vpn-teste-<guid>\...\Sslvpn\Tunnels\SENTINELA-SSL` com o valor `Server = SENTINELA-SERVIDOR` (o leitor recebe as raízes por parâmetro; o teste apaga a chave no fim); verificação por texto: a função dos túneis não contém `GetValue` nem `Get-ItemProperty`.
- **Privacidade:** `ConvertTo-Json` de tudo que foi mandado não contém `SENTINELA-SERVIDOR`, `.ovpn`, `\` de caminho nem o caminho temporário; **o log nunca contém `SENTINELA`**, inclusive com um executor falso que lança uma exceção com a sentinela na mensagem.
- **Comandos:** o executor falso recebe exatamente `--command connect "SENTINELA-A"`, `--command disconnect "SENTINELA-A"` e `--command disconnect_all`; ids desconhecidos, de outro cliente, `on` não booleano e pedido durante outro são ignorados; nomes inválidos (`"`, `\` no fim, `-x`, controle) não ganham `toggle`.
- **Prazos** (relógio trocável): `timeout` aos 45 s; `waitingApp` com processo falso vivo; sucesso pela placa; o timer de pendência para sozinho; nunca roda o `openvpn-gui` de verdade.
- **Leitura B:** leitor falso; trava do Modo Jogo e do anti-cheat (o leitor não é chamado).
- **E1:** o `vpn.json` não contém a sentinela; o hash fica estável com o mesmo sal.
- **VP4:** o ajudante contra uma janela WPF de teste (processo filho com um ComboBox `SENTINELA-1`/`SENTINELA-2` e um botão "Conectar"): códigos 0, 12 e 10; o nome nunca aparece na linha de comando do filho.
- **Também:** parser de todos os `.ps1` mexidos e `host-lint.ps1`; `cs-bundle.test.ps1` com o `vpn.cs` (junto e sozinho, depois dos tipos do host); uma chamada real de `ProcCmd.Read` no próprio `$PID` (só leitura); `celular-espelho.test.ps1` recusando os tipos `vpn*`.

**Interface** (`notch2/ui`): `npx tsc -b --noEmit`, `npm run lint` e `tools/testes/vpn.test.mjs`: `parseVpnMessage` com lixo (id `c` inválido, `client` que não existe, nome com controle, mais de 60 conexões); `filterConnections` com e sem acento; `maskNames`; `describeConnection` (todos os estados e erros); `vpnPillDetail` (perfil conhecido, várias ligadas, conectando e máscara).

**Prévia** (`PREVIEW_SLOT=96/97/98`, `NOTCH_DIST` próprio, tem de dar "sem ERRADO"):
- Slot 96: `vpn-tela` (12 OpenVPN e 2 FortiClient em 760×310, nada vazando nem truncado no cabeçalho), `vpn-tela-um-grupo`, `vpn-busca` (digitar filtra; Esc limpa), `vpn-mascara` (`screenShare` ligado deixa o DOM sem sentinela), `vpn-pilula-abre-tela` (clique abre a tela, sem folha, `vpnWatch` termina ligado), `vpn-voltar`, `vpn-vazio`; também no tamanho G.
- Slot 97: `vpn-ligando` (com Cancelar), `vpn-prazo`, `vpn-fora-do-notch` (Desligar todas) e as mensagens mandadas só com `id`, nunca com o nome.
- Slot 98: `vpn-forti-escolher`.

---

## 7. Riscos
1. **Perfil com nome repetido** (`client.ovpn` em toda pasta): o GUI só enxerga o primeiro, e o notch também. A tela diz "N perfis com nome repetido não aparecem no OpenVPN".
2. **Leitura B indisponível** (acesso negado, ou `--config` com caminho): cai na atribuição A; perfil ligado por fora vira "fora do notch".
3. **`openvpn-gui` aberto pelo notch morrer quando o notch reinicia:** improvável (app de janela, sem console); fica no teste real.
4. **`disconnect` não cancelar quem está conectando** [S]: o "Cancelar" vira "Desligar todas" se o teste mostrar isso.
5. **Nome na linha de comando do `openvpn-gui`:** é como o app funciona; o EDR da firma pode registrar (nomes da própria firma); o notch não grava.
6. **VP4 frágil:** idioma, versão, VPN ligada travando a escolha, TI atualizando o FortiClient. Por isso é parte separada, com saída por código e queda para "escolha lá".
7. **Máscara** só cobre o "ver a tela" do celular, não reunião do Teams. A tela é aberta só a pedido.
8. **Sino e localStorage:** a VP5 não pode pôr nome de perfil no `pushNotice` (teste com sentinela).
9. **Liga/desliga duplo** (sai a pílula, entra a tela): `vpnWatch off/on` seguidos, inofensivo.
10. **OpenVPN Connect** (placa "for OpenVPN Connect"): se estiver instalado e ligado, conta como OpenVPN sem perfil identificado [S].
11. **BOM e fim de linha:** `.ps1` novo com acento leva BOM; usar o Edit; C# 5.

---

## 8. Sonda só de leitura para o ThinkPad (antes da VP3)
Script: **`scripts/sonda-vpn2.ps1`** (só ASCII, sem BOM; só imprime contagens, sim/não e descrições de placa; nunca nome de conexão, usuário, servidor ou caminho). Rodar **três vezes**: (a) tudo desligado, com a janela do FortiClient aberta na tela de VPN; (b) com um perfil do OpenVPN ligado pelo app dele; (c) com o FortiClient ligado.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sonda-vpn2.ps1
```

**O que depende dela [S]:** leitura B (linha legível, `--config` só com o nome do arquivo e batendo com a lista); perfis repetidos e pasta global; `config_dir`/`config_ext` personalizados; SSL e IPsec com placas diferentes; protocolo de URL; VP4 inteira (combo com `ExpandCollapse`/`Selection`, nomes visíveis na árvore, botão achável); OpenVPN Connect.

---

## 9. Perguntas para o Gustavo (sem resposta vale a recomendação)
1. **VP4 (abrir o FortiClient já com a conexão escolhida) é experimental e pode quebrar quando a TI atualizar o app. Quer?** Recomendação: sim, **se a sonda mostrar o combo acessível**; senão fica só "Abrir no FortiClient".
2. **Na VP4, o notch também clica em "Login SAML/Conectar"** (abre o navegador e ele termina o MFA)? Recomendação: **não**, só escolher a conexão; o clique final é dele.
3. **Pode ler a linha de comando do `openvpn.exe`** (só o nome do arquivo do perfil; nunca no Modo Jogo nem com anti-cheat aberto) para saber qual perfil está ligado? Recomendação: **sim**; sem isso o notch só sabe o perfil que ele mesmo ligou.
4. **Extras:** lembrar a última usada (E1), fixar 2 no topo (E2), botão na pílula para ligar a última (E3). Recomendação: **E1 sim; E2 e E3 não**.
5. **Esconder os nomes enquanto o celular vê a tela?** Recomendação: sim.

---

## 10. O que só o Gustavo testa (no ThinkPad, numa rodada só, depois da VP2 e da VP3)
1. **Pílula e tela:** a pílula "VPN" abre a tela (sem folha por cima dos sliders). A tela mostra os 2 do FortiClient e todos os perfis do OpenVPN com os nomes certos, iguais aos do menu do OpenVPN GUI. A busca filtra.
2. **FortiClient:** "Abrir no FortiClient" traz o app (aberto ou fechado na bandeja). Com o FortiClient ligado, a linha certa aparece "Conectada", ou "Uma delas está ligada".
3. **OpenVPN com o GUI fechado:** "Conectar" num perfil abre o GUI e pede a senha/OTP **na janela dele**. Ao terminar, a linha fica "Conectada" e a pílula mostra o nome. "Desconectar" desliga.
4. **OpenVPN com o GUI aberto:** a mesma coisa.
5. **Cancelar no meio** e deixar passar dos 45 s sem digitar a senha: aparece a mensagem e o notch continua respondendo.
6. **Perfil ligado pelo próprio GUI:** aparece no notch (com a leitura B) ou como "fora do notch", com "Desligar todas".
7. **Reabrir o notch pelo Menu Iniciar** com a VPN ligada: o GUI e a VPN continuam de pé.
8. **Celular vendo a tela:** os nomes viram "Conexão 1…".
9. **Nome nunca no disco** (só conta ocorrências, sem imprimir nada; tem de dar 0):
```powershell
$names = @((Get-ChildItem "$env:USERPROFILE\OpenVPN\config", "$env:ProgramFiles\OpenVPN\config" -Recurse -Filter *.ovpn -EA 0).BaseName) + @((Get-ChildItem 'HKLM:\SOFTWARE\Fortinet\FortiClient\Sslvpn\Tunnels', 'HKLM:\SOFTWARE\Fortinet\FortiClient\IPSec\Tunnels', 'HKCU:\Software\Fortinet\FortiClient\Sslvpn\Tunnels' -EA 0).PSChildName) | Where-Object { $_.Length -ge 4 } | Sort-Object -Unique
$hits = 0
foreach ($f in Get-ChildItem "$env:LOCALAPPDATA\gustavo-notch" -Recurse -File -EA 0) {
    $bytes = [IO.File]::ReadAllBytes($f.FullName); $u8 = [Text.Encoding]::UTF8.GetString($bytes); $u16 = [Text.Encoding]::Unicode.GetString($bytes)
    foreach ($n in $names) { if ($u8.IndexOf($n, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $u16.IndexOf($n, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $hits++ } }
}
"ocorrencias de nome de VPN nos arquivos do notch: $hits"
```
10. **VP4 (se aprovada):** escolher a outra conexão do FortiClient pelo notch deixa o app com ela selecionada. Com uma VPN já ligada, cai em "escolha lá".

No Avell só vale a prévia e uma olhada: sem OpenVPN nem FortiClient, a pílula não aparece e nada muda.

## Fontes
- OpenVPN GUI: README, `openvpn_config.c` (nome do perfil, 20 níveis, nome repetido) e `tray.c` (dica da bandeja), em `github.com/OpenVPN/openvpn-gui`.
- Fortinet Community: FortiClient SSL VPN pela linha de comando (só com FortiClientTools); FortiClient VPN sem executável no 7.2.4; chave `Sslvpn\Tunnels\<nome>` no HKLM e no HKCU; `ipsec.exe` (v3/v4, admin); XML reference 7.0 (`sso_enabled`); SAML no FortiClient (navegador Electron a partir da 7.0.11); placas virtuais da Fortinet (NDIS 6.30 versus SSL VPN).
