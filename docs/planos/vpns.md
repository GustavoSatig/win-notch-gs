# Conexões › VPNs ativas e configuradas (parte 1 de 6 aqui; partes 2 a 6 em `vpns-tela.md`)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> **Numeração única (16/12/2026):** vale "parte 1 de 6": a parte 1 (ver o FortiClient e o OpenVPN) é a daqui e já está na main (#44); as **partes 2 a 6 são as de `docs/planos/vpns-tela.md`**. Os "partes 1 a 4" e "parte X de 4" deste arquivo são histórico.

> Plano do planejador (15/12/2026, base `main` em `88d6365`). **Nada aqui começou**: só roda quando o Gustavo pedir.
> Âncoras internas: **VP1** a **VP4**.
> Prévia: slots **95** (VP1), **96** (VP2) e **97** (VP3). O último usado nos planos é o 93; confira antes de abrir.
>
> **Atualização de 15/12 (tela com todas as conexões): `docs/planos/vpns-tela.md` substitui a §11.3 a §11.6 (partes VP2 a VP6).** A VP1 (ver o FortiClient e o OpenVPN) continua valendo como está aqui.
>
> **Atualização de 15/12 (sonda do ThinkPad): a seção 11 prevalece sobre as seções 2 a 8.** O ThinkPad usa FortiClient e OpenVPN, então a parte de VPN nativa do Windows saiu e o controle passou a ser do OpenVPN pelo app dele.

## 0. O que foi conferido no Avell (só leitura)

- `Get-VpnConnection` volta vazio, inclusive com `-AllUserConnection`. Levou **694 ms**, contando a subida do `powershell.exe` 5.1. É CIM/WMI, então não serve para timer.
- `rasdial` sem argumentos respondeu em **21 ms**: "No connections".
- `[NetworkInterface]::GetAllNetworkInterfaces()` leva **26 ms**. Na lista:
  - o Tailscale aparece como tipo 53, descrição `Tailscale Tunnel`, Up;
  - aparecem dezenas de pseudo-placas que **não são VPN** e têm de ser filtradas: as de filtro (`...-0000`), `WAN Miniport (IKEv2/L2TP/PPTP/SSTP/PPPOE)`, `Teredo`, `IP-HTTPS`, `6to4`, `Hyper-V`, `Npcap` e `Kernel Debug`. O status delas costuma ser `Unknown`.
- Não existe `rasphone.pbk` nem em `%APPDATA%\Microsoft\Network\Connections\Pbk\` nem em `%ProgramData%\...\Pbk\`. Ou seja, nenhuma VPN nativa no Avell.
- `rasdial.exe`, `rasphone.exe` e `rasapi32.dll` estão em `System32` com assinatura **Valid** (`CN=Microsoft Windows`).
- Consequência: no Avell a lista fica vazia (o Tailscale fica de fora de propósito). O teste de verdade é no **ThinkPad**.

## 1. Objetivo e o que fica de fora

**Objetivo:** mostrar no notch as VPNs configuradas e quais estão ligadas.
- No Windows, as VPNs nativas também ligam e desligam pelo notch.
- No Linux, as do NetworkManager também ligam e desligam.
- Aviso ao ligar o Modo Jogo com VPN ligada.
- Cadeado no ícone de rede do dock.
- O celular só vê quantas VPNs estão ligadas.

**Fica de fora:**
- Ligar, desligar, abrir ou fechar app de VPN de terceiro (Cisco, GlobalProtect, Forti, WireGuard app, OpenVPN): só mostra o estado.
- Criar, editar ou apagar perfis de VPN.
- Ler ou mostrar servidor, endereço, usuário, chave, certificado ou qualquer outra configuração.
- Exit node e rotas do Tailscale.
- Controle de VPN pelo celular.
- Módulo novo em Ajustes › Módulos e ajuste novo no `config.json`.
- Ações novas na API local.
- Página nova em Ajustes.

## 2. Decisões e premissas

1. **Não usar `Get-VpnConnection`.** É WMI (proibido em detector e em timer pelo `CONTRATOS.md` §6) e lento. No lugar:
   - **VPNs nativas configuradas:** ler os phonebooks `rasphone.pbk`. Só os cabeçalhos `[Nome]` e a linha `Type=`; o resto do arquivo (servidor e afins) é descartado na leitura.
   - **Quais estão ligadas:** `RasEnumConnections` por P/Invoke (`rasapi32.dll`, assinada; `Add-Type` em memória passa no Smart App Control). Se a API falhar, vale a placa com o mesmo nome em Up.
   - **Terceiros:** pela descrição da placa (`NetworkInterface`), sem `Get-NetAdapter`.
2. **O Tailscale nunca entra na lista de VPNs, no cadeado nem no aviso do Modo Jogo.** Ele já tem mensagem, chave e linha próprias e, sem exit node, não passa o tráfego do jogo. Na tela Rede a linha dele continua onde está e a seção VPNs vem logo abaixo, então não aparece duplicado.
3. **O nome da VPN só aparece na tela do PC.** Nunca em log, disco, celular, espelho do notch nem push. Os testes usam nomes-sentinela.
4. **O celular só recebe o número de VPNs ligadas, sem nome e sem controle.**
5. **A leitura só roda quando alguém precisa:** tela aberta (`vpnWatch`), dock com status à mostra, `state.get` do celular e uma leitura na hora em que o Modo Jogo liga. Por isso não precisa de módulo nem de ajuste novo.
6. **Ligar e desligar nativas:**
   - `rasdial.exe "<nome>"` e `rasdial.exe "<nome>" /disconnect`, pelo caminho absoluto em `System32`.
   - Usa só as credenciais que o Windows já guardou. **Nunca** passar usuário, senha nem `*`.
   - `ProcessStartInfo` com `CreateNoWindow`, entrada padrão fechada na hora e prazo com `Kill` só do `rasdial`. É o mesmo executor do `tailscale.ps1`, que já roda assim sem abrir janela do Windows Terminal. O `conhost --headless` não é necessário: o problema dele aparece só com ShellExecute de `powershell`.
7. **Login que precisa de senha ou MFA:**
   - O notch abre a janela do próprio Windows (`rasphone.exe -d "<nome>"`); a senha vai direto para o Windows. É uma exceção justificada à regra "o notch substitui o Windows", porque credencial não passa pelo notch.
   - Reserva, se o `rasphone -d` não funcionar no Win11 [S]: `ms-settings:network-vpn`.
8. **Linux pelo D-Bus do NetworkManager, não pelo `nmcli`.** Motivos:
   - o host já usa NM por D-Bus no Wi-Fi (`network.js`, `ActivateConnection`);
   - não cria processo, não depende de texto traduzido e tem eventos;
   - os testes já têm D-Bus em memória;
   - o polkit `network-control` libera a sessão ativa sem root [S: padrão do Mint].
9. **Cadeado em vez de selinho novo no dock.** Um cadeado pequeno sobre o ícone de rede do status não ocupa largura nem compete com os selos de notificação. Um selinho separado não vale a pena.
10. **A pílula "VPN" da aba Note abre uma folha; nunca desliga direto.** Assim não se derruba a VPN da empresa sem querer.
11. **Aviso do Modo Jogo:** só quando o Modo Jogo passa de **desligado para ligado** (não no `ready` nem na abertura do notch) e com VPN ligada sem contar o Tailscale. É só aviso: nunca desliga nada.
12. **Sem resposta do Gustavo, vale a recomendação** (regra de 12/12).

## 3. Desenho

### 3.1 Host Windows: leitura (VP1)

`notch2/host/vpn.ps1` (BOM UTF-8) e `notch2/host/vpn.cs` (C# 5).

**`vpn.cs`, namespace `Notch2.Vpn`:**
- `public static class Ras { public static string[] ActiveNames() }`
  - `RasEnumConnectionsW` com a struct `RASCONN` do Win7+ em Unicode, `Pack = 4` (o `ras.h` usa `pshpack4`) [S]. Campos: `dwSize`, `hrasconn`, `szEntryName[257]`, `szDeviceType[17]`, `szDeviceName[129]`, `szPhonebook[260]`, `dwSubEntry`, `guidEntry`, `dwFlags`, `luid` (dois `int`), `guidCorrelationId`.
  - Erro 603 (`ERROR_BUFFER_TOO_SMALL`): realoca pelo `lpcb`.
  - Qualquer outro erro, inclusive 632 (`ERROR_INVALID_SIZE`): devolve `null`, e o `.ps1` cai na placa com o mesmo nome em Up.
- `public static class NetWatch { Start(); TakeChanged() }`
  - Bandeira **própria**, sem consumir a do `Notch2.Dock.NetWatch`.
  - `NetworkAddressChanged` e `NetworkAvailabilityChanged` só marcam a bandeira.
- Entra em `$CS_BUNDLE` (`cs-bundle.ps1`). A linha `Add-Type` do `vpn.ps1` fica protegida por `if ($script:csBundled -notcontains 'vpn.cs')`.

**`vpn.ps1`, constantes em MAIÚSCULAS** (variáveis locais com outro nome: o PowerShell não diferencia maiúsculas):
- `$VPN_PHONEBOOKS`: usuário `%APPDATA%\Microsoft\Network\Connections\Pbk\rasphone.pbk`, todos `%ProgramData%\Microsoft\Network\Connections\Pbk\rasphone.pbk` e oculto `%ProgramData%\...\Pbk\_hiddenPbk\rasphone.pbk`.
- `$VPN_EVERY_MS = 10000`, `$VPN_FAST_MS = 1000`, `$VPN_FAST_FOR_MS = 10000`, `$VPN_MAX_ITEMS = 20`, `$VPN_NAME_MAX = 60`.
- `$VPN_ADAPTER_SKIP` (regex na descrição): `Tailscale|WAN Miniport|Teredo|IP-HTTPS|6to4|Hyper-V|Loopback|Npcap|WSL|VirtualBox|VMware|Bluetooth|Wi-Fi Direct|Kernel Debug|-\d{4}$`. Também saem placas do tipo `Ppp`/`Loopback` e status `Unknown`/`NotPresent`/`Testing`.
- `$VPN_ADAPTERS`: lista em ordem de `@{ match (regex na descrição); kind; label }`:

| Descrição casa com | `kind` | `label` (nome na tela) |
| :--- | :--- | :--- |
| `WireGuard Tunnel` | `wireguard` | o **Name** da placa (nome do túnel) |
| `NordLynx` | `wireguard` | `NordVPN` |
| `Cisco AnyConnect\|Cisco Secure Client` | `cisco` | `Cisco Secure Client` |
| `PANGP` | `globalprotect` | `GlobalProtect` |
| `Fortinet` | `fortinet` | `FortiClient` |
| `Juniper Networks Virtual Adapter\|Pulse Secure\|Ivanti` | `other` | `Ivanti Secure Access` |
| `Check Point Virtual Network Adapter` | `other` | `Check Point` |
| `SonicWALL\|NetExtender` | `other` | `SonicWall` |
| `Zscaler` | `other` | `Zscaler` |
| `Cloudflare WARP` | `other` | `Cloudflare WARP` |
| `ZeroTier` | `other` | `ZeroTier` |
| `TAP-Windows\|OpenVPN\|ovpn-dco` | `openvpn` | `OpenVPN` |
| `Wintun` | `other` | o Name da placa, ou `Túnel` se ele for genérico (`^(Ethernet\|Conexão local\|Local Area Connection)( \d+)?$`) |

**Funções puras (todas testáveis com dados falsos):**
- `ConvertFrom-VpnPhonebook([string]$text, [string]$scope)` → `@(@{ name; scope })`.
  - Só as seções com `Type=2` (`RASET_Vpn` [S]); `Type=5` (banda larga, PPPoE) e as outras ficam de fora.
  - Até 64 seções. Nenhuma outra chave é guardada.
  - `scope` = `user`, `allUsers` ou `hidden`.
- `ConvertTo-VpnAdapterItems($nics)` → `@(@{ key; name; kind; state })`.
  - Entrada: objetos `{ Id; Name; Description; Type; Status }` como texto.
  - `Up` = `on`; `Down`/`Dormant`/`LowerLayerDown` = `off`.
  - O mesmo `label` só aparece uma vez (vale o que está Up). WireGuard: uma linha por túnel. `key` = `nic|<Id>`.
- `Merge-VpnItems($native, $activeNames, $adapters, $nics)` → lista final.
  - Nativa: `key` = `ras|<scope>|<nome>`, `kind` = `windows`. `on` se o nome está em `$activeNames` (ou, com `$activeNames` nulo, se há placa Up com `Name` igual ao nome).
  - Ligadas primeiro, depois por nome; corta em 20.
  - `name` sem caracteres de controle, até 60.
  - `control` = `none` em VP1.
- `Get-VpnId([string]$key)`: id opaco `v<N>`, por um mapa só na memória. Fica estável enquanto o host roda.

**Fontes trocáveis nos testes** (`$script:VPN_READERS = @{ phonebook = {...}; nics = {...}; rasActive = {...} }`):
- Phonebook lido com `[IO.File]::ReadAllText`, que detecta BOM UTF-16/UTF-8. Cache por `LastWriteTimeUtc`: arquivo que não mudou não é relido.

**Ritmo:**
- `vpnWatch on`: lê na hora, liga um `DispatcherTimer` de 1 s e manda `vpn -Force`.
- A cada tique, relê se a bandeira `NetWatch` mudou, se passaram 10 s ou se está na janela rápida (1 s por 10 s depois de uma ação).
- Manda só quando o JSON muda.
- `vpnWatch off` (último assinante): para o timer. O host zera no `ready`.
- `Stop-Vpn` no `Add_Closed`.
- **Sem assinante, nada roda.**

**Log:**
- `VPN: N na lista, K ligadas` (só quando os números mudam).
- `VPN: leitura do Windows falhou (<Tipo da exceção>)` (uma vez por mudança).
- Nunca nome nem conteúdo de phonebook.

**Capacidade:** `vpn = { [bool]('Notch2.Vpn.Ras' -as [type]) }`.

**`launch`:** novo alvo `vpn = 'ms-settings:network-vpn'` em `$LAUNCH` (`device.ps1`), para o botão "Configurações de VPN".

### 3.2 Host Windows: ligar e desligar as nativas (VP2)

**Quem pode ser controlada:**
- `control: 'toggle'` só para item `windows` com `scope` `user` ou `allUsers` (o `hidden` é túnel do sistema: `none`) e nome que passa em `Test-VpnControlName`:
  - 1 a 256 caracteres, sem `"`, sem caractere de controle;
  - não começa com `/` nem `-` e não termina com `\` (barra antes da aspa vira escape na linha de comando).
- Nome que não passa fica só mostrado.

**Executor trocável:** `$script:VPN_RUNNER = { param([string]$exe, [string]$arguments) ... }`, que devolve `@{ Poll; Kill }`, como o `TS_RUNNER`.
- `UseShellExecute = $false`, `CreateNoWindow`.
- `RedirectStandardInput` com `StandardInput.Close()` na hora: um pedido de senha lê fim de arquivo.
- Saídas redirecionadas e descartadas; só o código de saída vale.
- Linha de comando montada só como `'"' + $name + '"'` ou `'"' + $name + '" /disconnect'`.

**`vpnSet { id, on }`:**
- `id` tem de estar na última lista, o item com `toggle` e `on` booleano. Um pedido por vez: outro durante um em andamento é ignorado.
- Estado `connecting`/`disconnecting` na hora.
- Prazo: **45 s** para ligar e **15 s** para desligar; estourou = `Kill` do `rasdial` e `error: 'timeout'`.
- Depois relê, liga a janela rápida e guarda o erro do item por ~15 s.

**Código de saída do `rasdial` (= código RAS) → `error`** [S: ponto de partida; o log guarda só o número para ajustar]:

| Código | `error` |
| :--- | :--- |
| 0 | `null` (ok) |
| 691, 703 | `needsLogin` |
| 678, 800, 809, 815, 868 | `unreachable` |
| 812 | `notAllowed` |
| prazo estourado | `timeout` |
| qualquer outro | `failed` |

**`vpnLogin { id }`:** `rasphone.exe -d "<nome>"` (GUI, sem esperar, sem redirecionar), só para item com `toggle`. Não precisa estar em erro.

**Modo Jogo e anti-cheat:** os dois comandos são aceitos (é clique do Gustavo; o `rasdial` não abre handle em processo de ninguém). O celular não tem caminho (`drop` no relay).

**Log:** `VPN: ligar (notch) ok`, `VPN: ligar (notch) erro <motivo> código N`, `VPN: desligar (notch) ok`, `VPN: janela do Windows aberta`. Nunca o nome.

**No fechamento:** `Stop-Vpn` mata só o `rasdial` em andamento.

### 3.3 Linux (VP4)

`notch2/linux/vpn.js`, com `createVpn({ bus, send, log, interfaces })`.

**Lista configurada:**
- `Settings.ListConnections` e `GetSettings` de cada uma, guardando só:
  - `connection.id` (nome);
  - `connection.type` (`vpn` ou `wireguard`; o resto sai);
  - `vpn.service-type`;
  - `connection.interface-name`.
- `vpn.data` e o resto são descartados na hora. `GetSecrets` nunca é chamado.
- Relida ao ligar o vigia e nos sinais `NewConnection` e `ConnectionRemoved`.

**`kind`:** sempre `networkmanager`. O rótulo do tipo vem de `service-type`: `openvpn` → OpenVPN, `openconnect` → OpenConnect, `vpnc` → Cisco, `fortisslvpn` → FortiClient, `l2tp`/`strongswan`/`libreswan`/`pptp`/`sstp` → IPsec/L2TP/PPTP/SSTP, `wireguard` → WireGuard.

**Ligadas:** propriedade `ActiveConnections` do NM e `GetAll` de cada `Connection.Active` (`Id`, `Type`, `State`, `Connection`).
- `State` 1 = `connecting`, 2 = `on`, 3 = `disconnecting`, 4 = `off`.
- Sinais só com o vigia: `PropertiesChanged` no `/org/freedesktop/NetworkManager` e `StateChanged` em `pathNamespace` `/org/freedesktop/NetworkManager/ActiveConnection`, juntados em 250 ms, com reserva de 10 s.

**Ligar e desligar:**
- `ActivateConnection(<conexão>, '/', '/')` e `DeactivateConnection(<ativa>)`.
- Erro D-Bus `org.freedesktop.NetworkManager.PermissionDenied` → `notAllowed`.
- `StateChanged` com motivo 9 (sem segredos) ou 10 (login falhou) → `needsLogin` [S].
- Motivo 6 ou 7 → `timeout`; o resto → `failed`.
- Prazo de 45 s.
- `vpnLogin` não existe no Linux: quem pede a senha é o agente de segredos do sistema (nm-applet), se estiver rodando.

**Túneis fora do NM:** `os.networkInterfaces()` com nomes `wg*`, `tun*`, `tap*`, `ppp*`, `ipsec*` (o `tailscale0` fica de fora).
- `kind` `wireguard` para `wg*`, senão `other`; nome `Túnel <iface>`; `on`; `control: 'none'`.
- Some quando o NM já mostra a mesma conexão: o `interface-name` de uma WireGuard ativa, ou qualquer VPN `vpn` do NM ativa esconde `tun*`/`tap*`/`ppp*` [S].

**Ligações no resto do host Linux:**
- `capabilities.js`: `vpn: true`.
- Sem NetworkManager no barramento: `vpn { available: false, reason: 'noManager', items: [] }`.
- `main.js`: rotas `vpnWatch`/`vpnSet`, zera no `ready`, `stop()` ao fechar.
- `dock.js` (`dockStatusFrom` ganha `vpn`), `game.js` (aviso ao ligar), `launch.js` (`vpn` → `nm-connection-editor`).

### 3.4 Interface

**`lib/vpn.ts`:**
- Tipos `VpnItem`, `VpnInfo`, `VpnKind`, `VpnState`, `VpnError`.
- `parseVpnMessage(raw)` confere tudo:
  - `id` `^v\d{1,4}$`;
  - `name` em texto, sem controle, cortado em 60;
  - `kind` e `state` fora da lista viram `other` e `off`; `error` fora da lista vira `null`;
  - `available` diferente de `true` vira lista vazia.
- `VPN_KIND_LABEL`: `windows` Windows, `wireguard` WireGuard, `openvpn` OpenVPN, `cisco` Cisco, `globalprotect` GlobalProtect, `fortinet` FortiClient, `networkmanager` Sistema, `other` Túnel.
- `describeVpn(item)` → `{ label, hint, tone, canToggle, next }`.
- `vpnPillDetail(items)`: `Desligada` / o nome da única ligada / `N ligadas`.
- `activeVpnCount(items)`.
- Textos:
  - estados: "Conectada", "Desconectada", "Conectando…", "Desconectando…";
  - `needsLogin` "Precisa de login.";
  - `unreachable` "Servidor fora de alcance.";
  - `timeout` "Demorou demais. Tente de novo.";
  - `notAllowed` "O sistema não deixou.";
  - `failed` "Não deu certo. Tente pela janela do Windows." (no Linux: "pelo app de rede do sistema");
  - dica do item só de leitura: "Controle pelo app da VPN".

**`hooks/use-vpn.ts`:** estado no módulo e contador de assinantes, como o `use-tailscale.ts`. O primeiro manda `vpnWatch on` e o último `off`. Expõe `{ info, set(id, on), login(id) }`; `set` e `login` entram em VP2.

**`components/vpn-list.tsx`:** `VpnList({ items, compact })`.
- Linha: ícone (`ShieldCheck` ligada, `Shield` desligada, `LoaderCircle` trocando), nome (com `title`), subtítulo `<tipo> · <estado>` (o tipo só aparece se for diferente do nome) e, à direita:
  - em VP2, o interruptor (`role="switch"`) quando `control === 'toggle'`;
  - nos outros casos, nada (a dica explica);
  - erro: linha âmbar e, em `needsLogin` no Windows, o botão "Entrar…".
- Vazio: "Nenhuma VPN neste computador."

**Tela Rede (`network-view.tsx`):**
- Com `useCan('vpn')` e `info.available`: cabeçalho "VPNs" logo abaixo da linha do Tailscale, com o botão "Configurações ↗" (`launch vpn`), e depois a `VpnList` num bloco com rolagem (`notch-scroll`, altura máxima ~3 linhas).
- O subtítulo da tela vira "cabo, Wi-Fi, ping, Tailscale e VPN".

**Aba Note (`quick-toggles.tsx`):**
- Pílula `VPN`: menu, `aria-haspopup`, acesa se alguma está ligada, detalhe `vpnPillDetail`.
- Abre uma folha (`POPOVER`) com a `VpnList` compacta (até 4 linhas, rolagem) e o rodapé "Configurações de VPN ↗".
- Só aparece com `info.available && items.length > 0`. No Avell não aparece e o layout fica igual.
- Com Tailscale **e** VPN na mesma fileira: Tailscale `col-span-2` e VPN `col-span-1`; sozinha, cada uma fica `col-span-3`. A altura do cartão não muda (cabe nos 310 px).

**No celular (`useRemote`):** a fileira e a tela Rede já não existem, então não sai nenhum `vpnWatch`.

### 3.5 Celular (só ver, VP3)

- `state.get` ganha `vpn: { ativas: N } | null` (`null` sem a capacidade). O número é o mesmo cache do cadeado.
- A ponte traduz para `pc.vpn: { active } | null` (inteiro de 0 a 20, senão `null`).
- `ui/src/phone/control.tsx` mostra o chip "VPN ligada" ou "N VPNs ligadas" no estado do PC. Sem nome e sem botão.
- `vpn` e `vpnNotice` são `skip` no `MIRROR_KIND` (o espelho nunca leva nome). `vpnWatch`, `vpnSet` e `vpnLogin` são `drop` no relay.
- **Recomendação: não ligar nem desligar VPN pelo celular.** Ligar uma VPN da empresa pode cortar a rota do Tailscale (faixa 100.64.0.0/10) e o próprio caminho do celular. E o nome revela cliente.
  - Se o Gustavo quiser mesmo assim: só desligar, ação da API com `confirm: true` e segundo toque, como o `tailscale.down`. Fica para outra fase.

### 3.6 Aviso do Modo Jogo (VP3)

**Host:**
- `Update-ScreenState` (`notch2.ps1`) guarda o valor anterior e chama `Send-VpnGameNotice` só quando `$prev -eq $false -and $on`. O `ready` zera `$script:gameOn` para `$null`, então recarregar a interface não repete o aviso.
- `Send-VpnGameNotice` lê na hora (adaptadores, phonebook e RAS: sem handle em processo, leve). Com 1 ou mais ligadas sem o Tailscale, manda `vpnNotice`.
- Log: `VPN: aviso do Modo Jogo (N ligadas)`.

**Interface:**
- `hooks/use-vpn-notice.ts`: cartão `vpnGame` por 6 s e `pushNotice` no sino (`source: 'vpn'`, título "VPN ligada no Modo Jogo", texto com os nomes ou "N VPNs ligadas").
- `lib/surface.ts`:
  - `CardKind` e `DockNoticeKind` ganham `vpnGame`; `SurfaceInput` ganha `vpnGame: boolean`.
  - No Modo Notch o cartão vem depois de `focus` e antes de `shortcut`; no Modo Dock vira trecho ao lado do Neko (primeiro em `resolveDockNotice`).
  - **Não** entra no `quiet()` do Modo fino: é raro e acionável.
- `peeks.tsx`: `VpnGamePeek` com escudo âmbar, "VPN ligada: o ping pode subir" e a segunda linha com os nomes.

### 3.7 Cadeado no dock (VP3)

- `dockStatus` ganha `vpn?: number`, a quantidade ligada sem o Tailscale.
- Host:
  - `Get-DockStatus` usa `Get-VpnActiveCount`, que relê só com a bandeira do `Notch2.Vpn.NetWatch` ou depois de 30 s;
  - a assinatura do `Send-DockStatus` inclui `vpn`.
- Interface:
  - `DockStatusIcons` põe um `Lock` de 8 px no canto do ícone de rede quando `vpn > 0`;
  - `dockStatusTitle` acrescenta " · VPN ligada" ou " · N VPNs ligadas".

### 3.8 Anti-cheat, Modo Jogo e custo

- A leitura usa `NetworkInterface`, arquivos `.pbk` e `RasEnumConnections`: **nenhum handle em processo de outro** e nada no processo da VPN de terceiro.
- No Modo Jogo nada roda no fundo:
  - o vigia só existe com o painel aberto;
  - o cadeado pega carona na releitura por mudança de rede;
  - há uma leitura só na hora em que o Modo Jogo liga.
- Em tela cheia o notch some e ninguém assina o vigia.
- `rasdial` e `rasphone` só rodam no clique.
- Painel fechado e dock sem status: custo zero.

### 3.9 Privacidade e log

- Lido e guardado: só nome e estado.
- Phonebook: só seção e `Type`.
- NetworkManager: só id, tipo, service-type e interface-name.
- `name` só vai à interface do PC.
- Testes com sentinelas: o nome nunca no log; o servidor nunca em mensagem.

## 4. Contratos (texto para o `CONTRATOS.md`, junto com os tipos em `contracts/`)

**§2.4 Mídia, som e rede, linhas novas:**

| Tipo | Direção | Quando |
| :--- | :--- | :--- |
| `vpn` | H->U | `{ available, reason, items }`. Só com `vpnWatch` ligado e só quando muda (e no começo e no fim de um liga/desliga). `available: false` = o host não lê VPN aqui (`reason`: `noManager` = sem NetworkManager no Linux, `error` = a leitura falhou; senão `null`). `items` = até 20 `VpnItem { id, name, kind, state, control, error }`: `id` opaco (`v1`, `v2`…, o mesmo enquanto o host roda; só vale o da **última** lista); `name` **só para a tela** (até 60 caracteres, sem controle; nunca vai a log, disco, celular, espelho nem push); `kind` = `windows` (VPN nativa do Windows, inclusive de app da Loja) \| `wireguard` \| `openvpn` \| `cisco` \| `globalprotect` \| `fortinet` \| `networkmanager` (Linux) \| `other`; `state` = `on` \| `off` \| `connecting` \| `disconnecting`; `control` = `toggle` (o notch liga e desliga) \| `none` (só mostra: app de terceiro, túnel do sistema ou nome que não dá para passar com segurança); `error` = `needsLogin` \| `unreachable` \| `timeout` \| `notAllowed` \| `failed` \| `null` (última falha do item, por ~15 s). Ligadas primeiro, depois por nome. **O Tailscale nunca entra** (tem a mensagem `tailscale`). **Só nome e estado:** servidor, endereço, usuário, chave, certificado e o resto da configuração não são lidos ou são descartados na leitura. Windows (`host/vpn.ps1` + `vpn.cs`): nativas pelos phonebooks `rasphone.pbk` (do usuário, de todos e o oculto; só `[seção]` e `Type=2`) e `RasEnumConnections`; terceiros pela descrição da placa (`NetworkInterface`, nunca `Get-NetAdapter` nem WMI). Linux: NetworkManager pelo D-Bus (conexões `vpn` e `wireguard`) e túneis `wg*`/`tun*`/`tap*`/`ppp*`/`ipsec*` fora dele. Log: `VPN: N na lista, K ligadas`, sem nome |
| `vpnWatch` | U->H | `{ on }`: a lista de VPNs está na tela (tela Rede ou a pílula VPN da aba Note). A interface conta os assinantes (o primeiro liga, o último desliga); o host zera no `ready`. Com `on`, o host lê na hora e depois quando a rede muda, a cada 10 s e a cada 1 s por 10 s depois de uma ação. Sem assinante não lê nada |
| `vpnSet` | U->H | `{ id, on }`: liga (`rasdial "<nome>"`) ou desliga (`rasdial "<nome>" /disconnect`) uma VPN com `control: 'toggle'` da última lista; no Linux, `ActivateConnection`/`DeactivateConnection` do NetworkManager. `on` tem de ser booleano; um pedido por vez (outro durante um em andamento é ignorado). Só credenciais que o sistema já guardou: o notch nunca passa usuário nem senha. Prazo de 45 s para ligar e 15 s para desligar (estourou = encerra só o `rasdial`, `error: 'timeout'`). Responde com `vpn` (`connecting`/`disconnecting` na hora e o resultado ao terminar). Log: `VPN: ligar (notch) ok\|erro <motivo> código N`, sem nome |
| `vpnLogin` | U->H | `{ id }` (só Windows): abre a janela de conexão do próprio Windows para aquela VPN (`rasphone.exe -d "<nome>"`); a senha vai direto ao Windows e o notch nunca a vê. Só para item com `control: 'toggle'` |
| `vpnNotice` | H->U | `{ kind: 'game', count, names }`: o Modo Jogo acabou de ligar (de desligado para ligado; nunca no `ready`) com VPN ligada, sem contar o Tailscale. `names` = até 3 nomes (até 40 caracteres, só para a tela), `count` = quantas. A interface mostra o cartão "VPN ligada: o ping pode subir" por 6 s (no Modo Dock, o trecho ao lado do Neko) e guarda no sino. **Nunca desliga nada.** Classe do espelho: `skip` |

**§2.6 `dockStatus`:** acrescentar "`vpn?: number` = VPNs ligadas, sem o Tailscale (ausente ou 0 = nenhuma). O ícone de rede ganha um cadeado e a dica diz "VPN ligada". O host relê só quando a rede muda ou a cada 30 s."

**§3.1 `state.get`:** acrescentar "Também devolve `vpn`: `{ ativas }` (quantas VPNs ligadas, sem o Tailscale; nunca nome) ou `null` sem a capacidade."

**§9 `GET /api/pc`:** acrescentar "`pc.vpn: { active } | null` (de `vpn.ativas`, inteiro de 0 a 20)."

**§6 Capacidades, linha nova:**

| Chave | Detector no Windows | O que a interface faz sem ela |
| :--- | :--- | :--- |
| `vpn` | tipo `Notch2.Vpn.Ras` carregado (`vpn.cs`) | some a seção VPNs da tela Rede, a pílula VPN da aba Note, o cadeado do dock e o aviso do Modo Jogo. Linux: `false` até a VP4, depois `true` (sem NetworkManager, `vpn` vem com `available: false`) |

**§8.3 e §8.6 (VP4):** a lista `false` perde `vpn`, e a tabela 8.6 ganha a linha "VPN | NetworkManager (D-Bus) + túneis fora dele | com `vpnWatch`".

**Tipos:**
- `messages.ts`: `vpn`, `vpnNotice`, `vpnWatch`, `vpnSet`, `vpnLogin`; `DockStatus.vpn?`.
- `capabilities.ts`: `vpn`.
- `files.ts`: `RawApiState.vpn`.
- `remote.ts`: `vpn`/`vpnNotice` como `skip`; `vpnWatch`/`vpnSet`/`vpnLogin` como `drop`.
- `notices.ts`: `NoticeSource` ganha `'vpn'`.

## 5. Partes, arquivos e ordem

| Parte | Nome | Tamanho | Mexe em `notch2\host`? |
| :--- | :--- | :--- | :--- |
| VP1 | Conexões › VPNs (parte 1 de 4): ver as VPNs no Windows | **M** (~250 linhas de host, ~80 de C#, ~250 de interface, testes) | sim |
| VP2 | Conexões › VPNs (parte 2 de 4): ligar e desligar as VPNs do Windows | **M** (~150 de host, ~100 de interface) | sim |
| VP3 | Conexões › VPNs (parte 3 de 4): aviso no Modo Jogo, cadeado no dock e celular | **M** (~70 de host, ~200 de interface, ponte) | sim |
| VP4 | Conexões › VPNs (parte 4 de 4): VPNs no Linux | **M** (~300 de JS e testes) | não (só `notch2/linux` e `CONTRATOS.md` §8) |

**Ordem recomendada:**
1. **VP1** primeiro. Teste do Gustavo: no Avell (sanidade) e, principalmente, **no ThinkPad**, onde estão as VPNs.
2. Leitura das descrições de placa no ThinkPad para ajustar a tabela.
3. **VP2**, que só vale se o ThinkPad tiver VPN nativa; se for só cliente de terceiro, pular.
4. **VP3**.
5. **VP4** por último e só quando o Gustavo pedir (regra "Linux só quando pedir").

VP1, VP2 e VP3 tocam o host e os mesmos `vpn.ps1`/`vpn.test.ps1`: **uma de cada vez**. A VP4 não toca o host e poderia rodar em paralelo, mas depende do contrato fechado na VP3.

**Antes da VP3:** o `notch2/host/dock.ps1` (e o `testes/modos.test.ps1`) tinham mudança local **sem commit** na main em 15/12 (a correção do dock para o CS, esperando teste). Commitar ou descartar antes de abrir a VP3, que mexe no `dock.ps1`.

**Arquivos por parte:**
- **VP1:**
  - criar: `host/vpn.ps1` (BOM), `host/vpn.cs`, `host/testes/vpn.test.ps1` (BOM), `ui/src/lib/vpn.ts`, `ui/src/hooks/use-vpn.ts`, `ui/src/components/vpn-list.tsx`, `ui/tools/testes/vpn.test.mjs`, `ui/tools/scenes/vpn.mjs`;
  - alterar:
    - `host/notch2.ps1` (dot-source depois do `tailscale.ps1`, caso `vpnWatch` no `Invoke-UiMessage`, `Reset` no `ready`, `Stop-Vpn` no `Add_Closed`, comentário da lista de mensagens);
    - `host/cs-bundle.ps1` (`$CS_BUNDLE += 'vpn.cs'`) e `host/capabilities.ps1` (detector `vpn`);
    - `host/device.ps1` (`$LAUNCH.vpn`) e o tipo do alvo `launch` na interface;
    - `ui/src/contracts/messages.ts`, `ui/src/lib/capabilities.ts`, `ui/src/lib/remote.ts`;
    - `ui/src/components/network-view.tsx`, `ui/src/components/quick-toggles.tsx`;
    - `linux/capabilities.js` (`vpn: false`);
    - `CONTRATOS.md` (§2.4 `vpn` e `vpnWatch`, §6).
- **VP2:**
  - alterar: `host/vpn.ps1`, `host/testes/vpn.test.ps1`, `ui/src/contracts/messages.ts`, `ui/src/lib/remote.ts`, `ui/src/lib/vpn.ts`, `ui/src/hooks/use-vpn.ts`, `ui/src/components/vpn-list.tsx`, `ui/tools/testes/vpn.test.mjs`, `ui/tools/scenes/vpn.mjs`, `CONTRATOS.md` (`vpnSet`, `vpnLogin`).
- **VP3:**
  - criar: `ui/src/hooks/use-vpn-notice.ts`;
  - alterar:
    - host: `host/vpn.ps1`, `host/notch2.ps1` (`Update-ScreenState`), `host/dock.ps1`, `host/api.ps1` (`Read-ApiState`), `host/testes/vpn.test.ps1`, `host/testes/api.test.ps1`;
    - ponte: `phone/actions.js`, `phone/testes/acoes.test.js`;
    - interface: `ui/src/contracts/messages.ts`, `ui/src/contracts/files.ts`, `ui/src/lib/remote.ts`, `ui/src/lib/notices.ts`, `ui/src/lib/surface.ts`, `ui/src/lib/dock.ts`, `ui/src/components/dock-bar.tsx`, `ui/src/components/notch.tsx`, `ui/src/components/peeks.tsx`;
    - celular: `ui/src/phone/control-logic.ts`, `ui/src/phone/control.tsx`;
    - testes e cenas: `ui/tools/testes/surface.test.mjs`, `vpn.test.mjs`, `phone.test.mjs`, `ui/tools/scenes/vpn.mjs`;
    - `CONTRATOS.md` (`vpnNotice`, `dockStatus`, `state.get`, §9).
- **VP4:**
  - criar: `linux/vpn.js`, `linux/testes/vpn.test.js`;
  - alterar: `linux/main.js`, `linux/capabilities.js`, `linux/dock.js`, `linux/game.js`, `linux/launch.js`, `linux/LEIAME.md`, `CONTRATOS.md` §8.

## 6. Passos para a executora

**VP1:**
1. Ler `tailscale.ps1`, `network.ps1`, `tailscale.test.ps1`, `use-tailscale.ts`, `quick-toggles.tsx` e `network-view.tsx` (padrões).
2. Escrever `vpn.cs` (`Ras.ActiveNames`, `NetWatch`) em C# 5 e pôr no `$CS_BUNDLE`, com a linha protegida no `vpn.ps1`.
3. Escrever `vpn.ps1`: constantes, funções puras (3.1), leitores trocáveis, cache do phonebook por data, `Read-VpnState`, `Get-VpnMessage`, `Send-Vpn [-Force]`, timer de 1 s, `Invoke-VpnAction` (`vpnWatch`), `Reset-VpnWatch` (no `ready`) e `Stop-Vpn`.
4. Ligar no `notch2.ps1`, no `capabilities.ps1` e no `$LAUNCH`.
5. Interface: `lib/vpn.ts`, `use-vpn.ts`, `vpn-list.tsx`, a seção na tela Rede e a pílula com folha na aba Note.
6. Contratos: tipos, `remote.ts`, `capabilities.ts`; `linux/capabilities.js` com `vpn: false`; `CONTRATOS.md`.
7. Testes (seção 7) e cenas `vpn-rede`, `vpn-pilula`, `vpn-folha` e `vpn-vazio` (slot 95, sem rodar).

**VP2:**
1. `Test-VpnControlName` e `control: 'toggle'` nas nativas que passam.
2. `$script:VPN_RUNNER`, fila de um pedido por vez, prazos, mapa de códigos, erro com validade, janela rápida.
3. `vpnSet` e `vpnLogin` no `Invoke-VpnAction`.
4. Interface: o interruptor (desativado com `busy`), "Entrar…" em `needsLogin`, `set` e `login` no hook.
5. Contratos, testes e cenas `vpn-ligando` e `vpn-erro-login` (slot 96).

**VP3:**
1. `Get-VpnActiveCount` (cache por bandeira ou 30 s) e `Send-VpnGameNotice`.
2. `Update-ScreenState` com o valor anterior (só de `$false` para `$true`).
3. `dockStatus.vpn` e a assinatura no `dock.ps1`; `state.get.vpn` no `api.ps1`; `pc.vpn` no `phone/actions.js`.
4. Interface: `use-vpn-notice.ts`, `surface.ts`, `VpnGamePeek` e o trecho do dock, o cadeado no `DockStatusIcons`, o chip do celular e `notices.ts`.
5. Contratos, testes e cenas `vpn-jogo-notch`, `vpn-jogo-dock` e `vpn-dock-cadeado` (slot 97).

**VP4:**
1. `vpn.js`: funções puras (`kindLabelOf(serviceType)`, `vpnItemsFrom(conns, actives, ifaces)`, `tunnelInterfaces(ifaces, hidden)`, `errorFromReason(n)`), mais `createVpn`.
2. Rotas no `main.js`, capacidade, `dock.js`, `game.js` e `launch.js`.
3. Testes com o barramento em memória; `LEIAME.md` e `CONTRATOS.md` §8.

## 7. Testes que a executora roda sozinha

**Host** (`powershell.exe -NoProfile -ExecutionPolicy Bypass -File ...`), em `testes/vpn.test.ps1`:
- **Phonebook** gravado pelo próprio teste numa pasta temporária, em UTF-8 e em UTF-16LE com BOM:
  - `[SENTINELA-CLIENTE]` com `Type=2` e `PhoneNumber=SENTINELA-SERVIDOR`;
  - `[Banda larga]` com `Type=5`;
  - `[Cliente Ação]` com `Type=2`.
  - Confere: só as duas VPNs entram; acentos certos; `SENTINELA-SERVIDOR` em nenhuma mensagem (`ConvertTo-Json` de tudo que foi mandado).
- **Placas falsas:**
  - `Tailscale Tunnel` fica de fora;
  - `WAN Miniport (IKEv2)` e `...-0000` ficam de fora;
  - `PANGP Virtual Ethernet Adapter` em Down vira `off`;
  - `WireGuard Tunnel` em Up com Name `trabalho` vira `on` com nome `trabalho`;
  - placa `Ppp` é ignorada;
  - duas placas da Cisco viram uma só, valendo a Up.
- `RasActive` nulo: vale a placa com o mesmo nome.
- Ids estáveis entre leituras; ordem (ligadas primeiro); limite de 20; nome cortado em 60 e sem caractere de controle.
- **Vigia:**
  - sem `vpnWatch`, nenhum leitor é chamado (contador);
  - com ele, manda na hora;
  - não reenvia sem mudança;
  - `off` para o timer.
- **Log:** nenhuma linha contém `SENTINELA-CLIENTE`.
- **VP2:**
  - o executor falso recebe exatamente `"SENTINELA-CLIENTE"` e `"SENTINELA-CLIENTE" /disconnect`;
  - nome com `"`, terminado em `\` ou começando por `/` fica `control: 'none'`;
  - `id` desconhecido, item `none` e pedido com outro em andamento são ignorados;
  - códigos 691/703/868/812/999 e o prazo (relógio trocável) viram o erro certo, com `Kill` chamado;
  - `vpnLogin` chama `rasphone.exe -d` pelo executor falso;
  - nunca roda o `rasdial` de verdade.
- **VP3:**
  - `$false` → `$true` manda `vpnNotice`; `$null` → `$true` não;
  - só com o Tailscale ligado não manda;
  - `names` até 3;
  - `api.test.ps1` com `state.get.vpn`;
  - `dockStatus` com `vpn`.
- Também: parser de todo `.ps1` mexido, `host-lint.ps1`, `cs-bundle.test.ps1` (o `vpn.cs` compila junto e sozinho, **depois de carregar os tipos do host**) e uma chamada real a `[Notch2.Vpn.Ras]::ActiveNames()`, que é só leitura e deve devolver vazio no Avell sem exceção.

**Interface** (`notch2/ui`): `npx tsc -b --noEmit`, `npm run lint` e:
- `tools/testes/vpn.test.mjs`: `parseVpnMessage` com lixo, `describeVpn`, `vpnPillDetail`, `dockStatusTitle` com `vpn`;
- `surface.test.mjs`: prioridade de `vpnGame` nos dois modos e no Modo fino;
- `notch-remoto.test.mjs`: as classes novas;
- `phone.test.mjs`: `pc.vpn`.

**Ponte:** `npm run test:phone` (normalização de `vpn` em `acoes.test.js`).

**Linux** (`node --test` em `notch2/linux`), em `testes/vpn.test.js`, com o barramento em memória:
- conexões `vpn` (`service-type` openvpn), `wireguard` e Wi-Fi (fica de fora);
- `vpn.data` com `SENTINELA-SERVIDOR` que não pode aparecer na mensagem;
- `ActiveConnections` com `State` 1 e 2;
- `ActivateConnection` com erro `PermissionDenied` → `notAllowed`; `StateChanged` com motivo 9 → `needsLogin`;
- `os.networkInterfaces` falso com `wg0`, `tun0` e `tailscale0`, incluindo a regra de esconder;
- sem NetworkManager → `available: false`;
- log sem o nome.

**Prévia** (orquestradora, na junção): `PREVIEW_SLOT=95/96/97` com `NOTCH_DIST` próprio; tem de dar "sem ERRADO".

## 8. Roteiro no notch real (orquestradora)

**VP1 no Avell:**
- Aba Note: sem pílula VPN; a fileira fica igual à de hoje.
- Tela Rede: linha do Tailscale como antes e a seção "VPNs" com "Nenhuma VPN neste computador." e o botão "Configurações ↗" (abre o Windows em VPN).
- Painel fechado: CPU parada como antes.
- Opcional, **com o ok do Gustavo** (muda uma configuração do Windows, sem admin e reversível):
  - `Add-VpnConnection -Name 'Notch teste' -ServerAddress 'vpn.invalid' -TunnelType Ikev2` → aparece "Notch teste · Windows · Desconectada" e a pílula surge na aba Note;
  - o nome **não** aparece no `notch2.log`;
  - depois: `Remove-VpnConnection -Name 'Notch teste' -Force`.

**VP1 no ThinkPad (o teste que importa):**
- A lista mostra as VPNs da firma e a ligada aparece como "Conectada".
- Se algum cliente não aparecer, rodar (só leitura) `[System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Select-Object Description, OperationalStatus` e ajustar `$VPN_ADAPTERS`.

**VP2:**
- Com a "Notch teste": Conectar → falha rápido com "Servidor fora de alcance". Nenhuma janela abre e `Get-Process rasdial` fica vazio depois.
- "Entrar…" abre a janela do Windows.
- No ThinkPad, com VPN nativa e senha guardada: liga e desliga.

**VP3:**
- Sem jogo: criar só o arquivo `modo-jogo.ativo` com uma VPN ligada (ThinkPad) → cartão "VPN ligada: o ping pode subir" por 6 s e entrada no sino.
- Reabrir o notch com o Modo Jogo já ligado **não** repete o aviso.
- Modo Dock: cadeado no ícone de rede e dica "VPN ligada".
- Celular: chip "VPN ligada" no estado do PC, sem nome.
- No Avell (só Tailscale): nem aviso nem cadeado.

**VP4 no Mint, com o ok do Gustavo:**
- Importar um WireGuard de teste (chave qualquer, peer `192.0.2.1:51820`); ele "conecta" localmente sem servidor.
- Aparece, liga e desliga pelo notch.
- Desfazer: `nmcli connection delete <nome>`.

## 9. Riscos e como mitigar

1. **Tamanho da struct `RASCONN` errado (erro 632).** `ActiveNames` devolve `null` e vale a placa com o mesmo nome; o log registra uma vez. Conferir no ThinkPad com VPN nativa ligada.
2. **`rasdial` preso ou janela de EAP/MFA aparecendo.**
   - Entrada fechada, prazo de 45 s e `Kill` só do `rasdial`.
   - Os erros 703 e 691 levam ao "Entrar…" (janela do Windows).
   - O notch nunca passa senha.
3. **Formato do phonebook** (`Type=2` [S], codificação ANSI com acento, Always On e Loja). Pura e testada com dados falsos. A VP1 é só leitura, então o pior caso é a VPN não aparecer. Conferir no ThinkPad.
4. **Cliente de terceiro que a tabela não conhece.** Não aparece (não quebra nada). Ajusta-se a tabela pela descrição lida no ThinkPad.
5. **`Wintun`, `Zscaler` ou WARP sempre ligados** viram cadeado e aviso constantes. Aceitável, porque eles passam o tráfego. Se incomodar, a tabela ganha uma lista de "não avisar".
6. **Nome revela cliente da firma.** Só na tela; sentinelas nos testes; `skip` no espelho; celular só com número.
7. **Ligar a VPN da empresa corta o Tailscale** (faixa 100.64/10). É escolha local do Gustavo, sem controle pelo celular. A dica do item pode lembrar.
8. **Mexer no `dock.ps1` com a correção do CS sem commit.** Resolver antes da VP3 (seção 5).
9. **Linux:** polkit fora do padrão (`notAllowed` explicado), agente de segredos ausente no i3 (`needsLogin` com o texto do Linux) e a regra de esconder túneis [S].
10. **Fim de linha e BOM:** os `.ps1` novos com acento precisam de BOM; seguir o fim de linha do arquivo e usar o Edit.

## 10. Perguntas que só o Gustavo responde (sem resposta, vale a recomendação)

1. **Que cliente de VPN o ThinkPad usa?** (VPN do próprio Windows, Cisco, GlobalProtect, FortiClient, WireGuard ou outro.)
   *Recomendação:* seguir com o desenho plugável. Depois da VP1, rodar no ThinkPad a leitura das descrições de placa e ajustar a tabela. Se não houver VPN nativa lá, **pular a VP2**.

   **Resposta do Gustavo (15/12): o ThinkPad usa FortiClient e OpenVPN** (nenhuma VPN nativa do Windows). O que muda:
   - A VP2 como está escrita (`rasdial`) não serve para esses dois. Vira: **OpenVPN** liga e desliga pelo `openvpn-gui.exe --command connect|disconnect <config>` [S, conferir]; **FortiClient** só mostra o estado (login costuma pedir MFA ou SAML, que fica na janela do próprio app e nunca passa pelo notch).
   - A VP1 precisa listar também as **configuradas** desses dois, não só a placa que está ligada: OpenVPN pelos **nomes** das pastas e arquivos de configuração (`%USERPROFILE%\OpenVPN\config` e `%ProgramFiles%\OpenVPN\config`); FortiClient pelos **nomes** das chaves de túnel no registro (`...\Fortinet\FortiClient\Sslvpn\Tunnels` e `...\IPSec\Tunnels`) [S, conferir]. Nunca ler conteúdo de configuração, servidor nem usuário.
   - O estado "ligada" desses dois vem do adaptador (`Fortinet`, `TAP-Windows`, `Wintun`, `ovpn-dco`). Sem como saber qual perfil está ligado quando há vários: decidir no plano revisado como mostrar isso.
   - **Sonda feita em 15/12:** resultado e revisão do plano na seção 11 (que prevalece sobre as seções 2 a 8).
2. **Ligar ou desligar VPN pelo celular?**
   *Recomendação:* não. O celular só vê "VPN ligada (N)", sem nome.
3. **Mostrar o nome da VPN na tela do PC (lista e aviso do Modo Jogo)?**
   *Recomendação:* sim, só na tela, nunca em log nem no celular.
4. **O Tailscale conta como VPN para o cadeado e o aviso do Modo Jogo?**
   *Recomendação:* não (sem exit node, não passa o tráfego do jogo).
5. **Linux:** tem VPN configurada no Mint?
   *Recomendação:* VP4 só depois do teste das partes 1 a 3 e quando ele pedir.

## 11. Revisão depois da sonda do ThinkPad (15/12) — **prevalece sobre as seções 2 a 8**

### 11.1 O que a sonda mostrou (só leitura, sem nomes de VPN nem servidores)

- **FortiClient** (7.0.x): a placa `Fortinet Virtual Ethernet Adapter (NDIS 6.30)` fica **Up com a VPN ligada** e **Down desligada**. É uma placa só, que serve ao SSL VPN e ao IPsec. No registro há 1 túnel SSL VPN e 1 chave de túnel IPsec. O túnel SSL tem as propriedades de login único (`sso_enabled`, `use_external_browser`, `azure_auto_login`; os valores não foram lidos). Tratar como login que pode abrir navegador: o notch não conecta o FortiClient.
- **OpenVPN** (GUI 11.62): `openvpn-gui.exe` está em `%ProgramFiles%\OpenVPN\bin` e o serviço interativo (`openvpnserv`, `openvpnserv2`) roda, mas o app `openvpn-gui` **não** estava aberto. Há **vários perfis** em `%USERPROFILE%\OpenVPN\config`, todos no formato **uma subpasta por perfil** (nenhum `.ovpn` solto), e uma subpasta em `%ProgramFiles%\OpenVPN\config`.
- **Placas do OpenVPN:** cinco, todas Down com ele desligado: `TAP-Windows Adapter V9`, `TAP-Windows Adapter V9 for OpenVPN Connect`, `TAP-Windows Adapter V9 #2`, `OpenVPN Data Channel Offload` e `OpenVPN Data Channel Offload #2`.
- **Faltou:** a sonda não pegou o OpenVPN **ligado**. Qual placa sobe (TAP ou Data Channel Offload) fica para conferir no teste da VP1.
- Nenhuma VPN nativa do Windows foi informada (nem no Avell, nem no ThinkPad).

### 11.2 Decisões novas

1. **A linha da lista é o cliente, não o perfil.** `FortiClient` e `OpenVPN` aparecem uma vez cada, com o estado vindo das placas (qualquer placa do cliente em Up = Conectada; as várias placas do OpenVPN viram uma linha). Motivo: o notch não sabe qual perfil está ligado (o OpenVPN não diz isso sem abrir handle em outro processo ou usar WMI), e o FortiClient tem uma placa só para SSL e IPsec.
2. **VPN nativa do Windows sai do plano:** phonebook `rasphone.pbk`, `RasEnumConnections`, `rasdial`, `rasphone`, `Test-VpnControlName`, `vpnLogin` e os códigos de saída do `rasdial`. Ninguém usa. Se um dia ele usar, vira uma parte nova (VP5).
3. **VP1 sem C# novo.** Sem a leitura do RAS, não há `vpn.cs`. A leitura das placas (26 ms) roda **a cada 2 s só com `vpnWatch` ligado**. O cadeado do dock (VP3) pega carona na leitura de rede que o `Get-DockStatus` já faz, sem timer novo.
4. **Tabela de placas real (`$VPN_ADAPTERS`):** `Fortinet` → `fortinet` / `FortiClient`; `TAP-Windows|OpenVPN|ovpn-dco|Data Channel Offload` → `openvpn` / `OpenVPN`. As demais linhas da tabela continuam (WireGuard, Cisco, GlobalProtect etc.), por serem baratas.
5. **Perfis do OpenVPN:**
   - Lidos só como **nomes de subpastas** de `%USERPROFILE%\OpenVPN\config` e de `%ProgramFiles%\OpenVPN\config`. Nunca o conteúdo nem os `.ovpn`.
   - Na VP1 a linha do OpenVPN mostra só o **número** de perfis ("N perfis"). Os nomes aparecem na VP2, na folha de conectar.
   - Lidos quando o `vpnWatch` liga e só se a data da pasta mudou. Até 40 nomes, cortados em 60 caracteres, sem caractere de controle.
6. **FortiClient: só estado**, mais um botão **"Abrir FortiClient"** (`$LAUNCH.forticlient` = `%ProgramFiles%\Fortinet\FortiClient\FortiClient.exe`). Login único e MFA ficam no app dele; nada de senha passa pelo notch.
7. **OpenVPN liga e desliga pelo próprio app (VP2 nova)** [S: conferir no ThinkPad]:
   - `"%ProgramFiles%\OpenVPN\bin\openvpn-gui.exe" --command connect "<perfil>"` e `--command disconnect_all`, pelo caminho absoluto.
   - O `<perfil>` só vale se estiver na **lista fechada** lida da pasta e passar na validação (sem `"`, `\`, `/`, controle; não começa com `-`). Nunca texto livre vindo da interface.
   - **Dispara sem esperar nem matar o processo** (se o app não estava aberto, ele sobe na bandeja e tem de ficar vivo). O resultado vem da placa: Up em até **45 s** = Conectada; passou disso = erro `timeout` ("Demorou demais. Tente de novo.").
   - Sem usuário nem senha: o app pede senha ou MFA na janela dele. O serviço interativo do OpenVPN (já rodando) deixa um usuário comum conectar sem admin.
   - Qual perfil está ligado **não aparece** (só "OpenVPN conectada"). Para desligar vale `disconnect_all`. Ideia guardada, não fazer agora: olhar só a **data** de modificação dos arquivos de log por perfil, sem ler o conteúdo.
8. **Aviso do Modo Jogo e cadeado do dock:** continuam como na §3.6 e §3.7, contando FortiClient e OpenVPN com placa Up (o Tailscale segue de fora).
9. **Celular:** igual à §3.5, só o número de VPNs ligadas.
10. **Linux (VP4):** sem mudança; só quando ele pedir e se tiver VPN configurada no Mint.

### 11.3 Partes revisadas (substitui a tabela da §5) — **substituída por `vpns-tela.md` (16/12/2026)**

| Parte | Nome | Tamanho | Mexe em `notch2\host`? |
| :--- | :--- | :--- | :--- |
| VP1 | Conexões › VPNs (parte 1 de 4): ver o FortiClient e o OpenVPN no Windows | **M pequeno** (sem C#, sem RAS) | sim |
| VP2 | Conexões › VPNs (parte 2 de 4): ligar e desligar o OpenVPN e abrir o FortiClient | **M pequeno** | sim |
| VP3 | Conexões › VPNs (parte 3 de 4): aviso no Modo Jogo, cadeado no dock e celular | **M** | sim |
| VP4 | Conexões › VPNs (parte 4 de 4): VPNs no Linux | **M** | não |

**Ordem:** VP1 → teste no ThinkPad (inclusive com o **OpenVPN ligado**, que a sonda não pegou) → VP2 → VP3 → VP4 só quando ele pedir. As três primeiras tocam o host: uma de cada vez. A regra de resolver a correção do dock do CS antes da VP3 continua valendo.

### 11.4 O que muda nos arquivos e nos testes — **substituída por `vpns-tela.md`**

- **Sai:** `host/vpn.cs` (e a linha no `$CS_BUNDLE`), `ConvertFrom-VpnPhonebook`, `Merge-VpnItems` nativo, `Test-VpnControlName` e `vpnLogin` (mensagem, contrato e `drop` no relay).
- **Entra na VP1:** `Get-VpnProfileCount` (nomes das subpastas, com a data da pasta como cache) e o campo `profiles` (número) no item `openvpn`. O `kind` `windows` deixa de ser usado (a lista de `kind` do contrato perde `windows`).
- **Entra na VP2:** `vpnConnect { profile }` e `vpnDisconnect {}` (no lugar de `vpnSet` e `vpnLogin`), `launch forticlient`, a lista de perfis na folha e o executor trocável `$script:VPN_RUNNER` (dispara e devolve, sem `Kill`).
- **Testes da VP1:** as seis placas reais da sonda como dados falsos (Fortinet Down e Up; cinco OpenVPN Down; uma OpenVPN Up de cada tipo, uma por vez); pastas falsas de perfis (subpastas, um `.ovpn` solto e um arquivo dentro de uma subpasta, que **não** pode ser lido); nomes-sentinela nunca no log nem no celular; leitor de placas trocável contando chamadas (sem `vpnWatch`, zero).
- **Testes da VP2:** o executor falso recebe exatamente `--command connect "<perfil>"` e `--command disconnect_all`; perfil fora da lista, vazio, com `"`, `\`, `/`, controle ou começando por `-` é recusado; nunca roda o `openvpn-gui` de verdade.

### 11.5 Para conferir no ThinkPad (uma rodada, depois da VP1 e da VP2) — **substituída por `vpns-tela.md`**

1. Com o OpenVPN **ligado**: qual placa vai a Up (TAP, Data Channel Offload ou as duas). Basta a primeira parte da sonda.
2. `openvpn-gui.exe --command connect <perfil>` com o app fechado e com ele aberto, e `--command disconnect_all`. Se o nome do perfil que o app aceita for diferente do nome da subpasta, ajustar na VP2.
3. O que a pasta de `%ProgramFiles%\OpenVPN\config` tem (se é um perfil de verdade ou só exemplo): só a contagem e o formato, sem nomes.
4. Que o FortiClient abre pelo botão.

### 11.6 Perguntas (sem resposta vale o padrão) — **substituída por `vpns-tela.md`**

1. **Mostrar os nomes dos perfis do OpenVPN na folha de conectar (VP2)?** Padrão: sim, só na tela do PC, nunca em log nem no celular.
2. **O botão "Abrir FortiClient" tem de existir?** Padrão: sim (1 clique, sem senha no notch).

## Fontes

- [Error codes for dial-up VPN connection (Microsoft)](https://learn.microsoft.com/en-US/troubleshoot/windows-client/networking/error-codes-for-dial-up-vpn-connection)
- [VPN setup problem on Windows 10 Pro (Tech Community, erro 703 com rasdial)](https://techcommunity.microsoft.com/discussions/windows10space/vpn-setup-problem-on-windows-10-pro/3886881)
- [rasdial changing username and password (Microsoft Q&A)](https://learn.microsoft.com/en-us/answers/questions/2185744/rasdial-changing-username-and-password-fails-estab)
- [Phone book files and connection information (Win32 RRAS)](https://learn.microsoft.com/en-ca/Windows/Win32/rras/phone-book-files-and-connection-information)
- [Error messages in Network Connections (Windows Server 2003)](https://technet.microsoft.com/nl-nl/library/cc773153%28v=ws.10%29.aspx)
