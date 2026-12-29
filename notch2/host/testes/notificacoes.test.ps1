# Teste do selo de notificações do dock (notifications.ps1 e notifications.cs): quando pode ler, o mapa app do banco -> app do dock,
# a leitura só leitura do banco (num banco de TESTE criado aqui, em pasta temporária, em WAL) e o vigia do arquivo -wal até a mensagem.
# Nunca abre o wpndatabase.db de verdade, nunca mostra toast: o banco real não é tocado (LOCALAPPDATA é trocado na parte do C#).
# O C# real roda num powershell.exe separado, depois dos tipos do host.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\notificacoes.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

$PS1 = Join-Path $HOST_DIR 'notifications.ps1'
$CS = Join-Path $HOST_DIR 'notifications.cs'
foreach ($b in (Import-HostFunctions $PS1 @('Test-NotificationsAllowed', 'ConvertTo-NotificationToken', 'Resolve-NotificationApp', 'ConvertTo-DockBadgeCounts', 'Get-NotificationDockApps', 'Clear-NotificationBadges', 'Update-NotificationBadges',
        'Get-NotificationMapEntry', 'Find-NotificationStartId', 'Get-NotificationAppName', 'ConvertTo-NotificationList', 'Set-NotificationMapEntry', 'Get-NotificationMap', 'Get-NotificationTargets',
        'Send-NotificationList', 'Reset-NotificationList', 'Invoke-NotificationMapAction'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'settings-extra.ps1') @('Test-NotificationMapValue', 'ConvertTo-NotificationMap'))) { . $b }
$NOTIF_GENERIC_EXE = @('app', 'client', 'desktop', 'host', 'setup', 'update', 'launcher', 'service', 'windows')
$NOTIF_MAP_MAX = 50
$NOTIF_LIST_PENDING_MAX = 40; $NOTIF_MAP_ACTIONS = 'map', 'forget', 'reset', 'pin'; $NOTIF_NAME_MAX = 60; $NOTIF_ID_MAX = 256
$script:notifOn = $false; $script:notifSig = ''; $script:notifFailed = $false; $script:notifLogged = '0/0'
$script:notifRows = @(); $script:notifListOn = $false; $script:notifListSig = ''; $script:notifNames = @{}
# A lista dos Avisos (notification-feed.ps1) tem teste próprio (notificacoes-lista.test.ps1): aqui só substitutos que contam as chamadas
$script:notifFeedOn = $false; $script:feedUpdates = 0; $script:feedResets = 0
function Update-NotificationFeed { $script:feedUpdates++ }
function Reset-NotificationFeed { $script:feedResets++ }

# ---------- 1. Quando pode haver leitura ----------
$on = @{ dock = @{ notificacoes = $true } }; $off = @{ dock = @{ notificacoes = $false } }
$cases = @(
    @('tudo certo', $on, $true, $false, $false, $true),
    @('ajuste desligado', $off, $true, $false, $false, $false),
    @('dock sem observar (dockOn falso)', $on, $false, $false, $false, $false),
    @('Modo Jogo', $on, $true, $true, $false, $false),
    @('tela cheia', $on, $true, $false, $true, $false),
    @('Modo Jogo e tela cheia', $on, $true, $true, $true, $false),
    @('sem configuração', $null, $true, $false, $false, $false),
    @('sem seção dock', @{}, $true, $false, $false, $false),
    @('notificacoes com lixo ("sim") não liga', @{ dock = @{ notificacoes = 'sim' } }, $true, $false, $false, $false),
    @('só miniaturas ligadas não basta', @{ dock = @{ miniaturas = $true } }, $true, $false, $false, $false)
)
foreach ($c in $cases) { Check "permitido: $($c[0])" (Test-NotificationsAllowed $c[1] $c[2] $c[3] $c[4]) $c[5] }

# ---------- 2. Mapa app do banco -> app do dock ----------
function App($key, $name, $aumids = @(), $exes = @()) { @{ key = $key; name = $name; aumids = @($aumids); exes = @($exes) } }
$WHATS = 'aumid:5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'
$CLAUDE = 'exe:c:\program files\windowsapps\claude_1.0_x64__pzs8sxrjxfjjc\app\claude.exe'
$OPERA = 'exe:c:\users\x\appdata\local\programs\opera gx\opera.exe'
$SPOT = 'exe:c:\users\x\appdata\roaming\spotify\spotify.exe'
$DISC = 'exe:c:\users\x\appdata\local\discord\app-1.0.9\discord.exe'
$CODE = 'exe:c:\users\x\appdata\local\programs\microsoft vs code\code.exe'
$CLIENT = 'exe:c:\jogos\client.exe'
$APPS = @(
    (App $WHATS 'WhatsApp' @('5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App')),
    (App $CLAUDE 'Claude' @('Claude_pzs8sxrjxfjjc!Claude') @('c:\program files\windowsapps\claude_1.0_x64__pzs8sxrjxfjjc\app\claude.exe')),
    (App $OPERA 'Opera GX' @() @('c:\users\x\appdata\local\programs\opera gx\opera.exe')),
    (App $SPOT 'Spotify' @() @('c:\users\x\appdata\roaming\spotify\spotify.exe')),
    (App $DISC 'Discord' @() @('c:\users\x\appdata\local\discord\app-1.0.9\discord.exe')),
    (App $CODE 'Visual Studio Code' @() @('c:\users\x\appdata\local\programs\microsoft vs code\code.exe')),
    (App $CLIENT 'Cliente' @() @('c:\jogos\client.exe'))
)
function Who($id, $apps = $APPS) { $k = Resolve-NotificationApp $id $apps; if ($k) { $k } else { 'nenhum' } }

Check 'mapa: AUMID igual (WhatsApp da Store)' (Who '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App') $WHATS
Check 'mapa: AUMID igual sem diferenciar maiúsculas' (Who '5319275a.whatsappdesktop_cv1g1gvanyjgm!app') $WHATS
Check 'mapa: mesmo pacote, outro app do pacote (Claude)' (Who 'Claude_pzs8sxrjxfjjc!Outro') $CLAUDE
Check 'mapa: pacote de outro editor não casa' (Who 'Zeta_pzs8sxrjxfjjc!App') 'nenhum'
Check 'mapa: Spotify.desktop.client casa pelo .exe (spotify) e não pelo "client"' (Who 'Spotify.desktop.client') $SPOT
Check 'mapa: Opera GX casa pelo pedaço "operasoftware" do id' (Who 'OperaSoftware.OperaGXWebBrowser.1781542159') $OPERA
Check 'mapa: Discord (id de instalador Squirrel)' (Who 'com.squirrel.Discord.Discord') $DISC
Check 'mapa: .exe de 4 letras só casa por pedaço inteiro (code)' (Who 'Microsoft.Code') $CODE
Check 'mapa: "decoder" não casa com code.exe' (Who 'Some.Decoder.App') 'nenhum'
Check 'mapa: .exe genérico (client) nunca casa' (Who 'Outro.client') 'nenhum'
Check 'mapa: id desconhecido' (Who 'Microsoft.Windows.Desconhecido') 'nenhum'
Check 'mapa: id vazio' (Who '') 'nenhum'
Check 'mapa: sem apps no dock' (Who 'Spotify.desktop.client' @()) 'nenhum'
$byName = @((App 'exe:c:\x\launcher.exe' 'Opera GX' @() @('c:\x\launcher.exe')))
Check 'mapa: .exe genérico (launcher), cai no nome do app dentro do id' (Who 'OperaSoftware.OperaGXWebBrowser.1781542159' $byName) 'exe:c:\x\launcher.exe'
Check 'mapa: nome curto (< 4 letras) não casa' (Who 'Algum.Ps.App' @((App 'exe:c:\x\a.exe' 'Ps' @() @('c:\x\a.exe')))) 'nenhum'
Check 'mapa: o primeiro app do dock vence quando dois servem' (Who 'Spotify.desktop.client' @((App 'k1' 'A' @() @('c:\a\spotify.exe')), (App 'k2' 'B' @() @('c:\b\spotify.exe')))) 'k1'
Check 'mapa: AUMID igual vence o .exe (prioridade)' (Who 'Spotify.desktop.client' @((App 'k1' 'A' @() @('c:\a\spotify.exe')), (App 'k2' 'B' @('Spotify.desktop.client') @()))) 'k2'

function Pairs { $a = @(); foreach ($p in $args) { $a += , @{ id = $p[0]; total = $p[1] } }; , $a }
function Flat($h) { (@($h.Keys | Sort-Object) | ForEach-Object { "$_=$($h[$_])" }) -join ';' }
$st = @{}
$r = ConvertTo-DockBadgeCounts (Pairs @('5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App', 3) @('Spotify.desktop.client', 1) @('Desconhecido.App', 7)) $APPS $st
Check 'contagem: casa o que conhece e ignora o resto' (Flat $r) "$WHATS=3;$SPOT=1"
Check 'contagem: estatística (3 com pendentes, 2 casaram)' @($st.pending, $st.matched) @(3, 2)
$r = ConvertTo-DockBadgeCounts (Pairs @('OperaSoftware.OperaGXWebBrowser.1', 2) @('Opera.Outro.Id', 4)) $APPS
Check 'contagem: dois ids do banco no mesmo app do dock somam' (Flat $r) "$OPERA=6"
$r = ConvertTo-DockBadgeCounts (Pairs @('Spotify.desktop.client', 0) @('com.squirrel.Discord.Discord', -2)) $APPS
Check 'contagem: zero e negativo não entram' (Flat $r) ''
Check 'contagem: pares nulos e lista vazia' @((Flat (ConvertTo-DockBadgeCounts @($null) $APPS)), (Flat (ConvertTo-DockBadgeCounts @() $APPS)), (Flat (ConvertTo-DockBadgeCounts $null $APPS))) @('', '', '')
Check 'contagem: sem apps no dock nada casa' (Flat (ConvertTo-DockBadgeCounts (Pairs @('Spotify.desktop.client', 1)) @())) ''
Check 'contagem: total que não é número é ignorado' (Flat (ConvertTo-DockBadgeCounts @(@{ id = 'Spotify.desktop.client'; total = 'x' }) $APPS)) ''
Check 'contagem: chamada antiga (3 argumentos) e com mapa nulo/vazio dão o mesmo resultado' @((Flat (ConvertTo-DockBadgeCounts (Pairs @('Spotify.desktop.client', 1)) $APPS $null)), (Flat (ConvertTo-DockBadgeCounts (Pairs @('Spotify.desktop.client', 1)) $APPS $null $null)), (Flat (ConvertTo-DockBadgeCounts (Pairs @('Spotify.desktop.client', 1)) $APPS $null ([ordered]@{})))) @("$SPOT=1", "$SPOT=1", "$SPOT=1")

# ---------- 2b. Mapa manual no casamento ----------
$WID = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'
$st = @{}
$r = ConvertTo-DockBadgeCounts (Pairs @($WID, 3)) $APPS $st ([ordered]@{ $WID = $SPOT })
Check 'mapa manual: vence o AUMID (WhatsApp mapeado para o Spotify)' (Flat $r) "$SPOT=3"
Check 'mapa manual: o estado é mapped e o alvo é o Spotify' @($st.rows[0].state, $st.rows[0].target, $st.rows[0].total, $st.matched) @('mapped', $SPOT, 3, 1)
$st = @{}
$r = ConvertTo-DockBadgeCounts (Pairs @($WID, 3)) $APPS $st ([ordered]@{ $WID = 'exe:c:\fora\do\dock.exe' })
Check 'mapa manual: chave fora dos apps do dock = sem selo, mapped e sem heurística' @((Flat $r), $st.rows[0].state, $st.rows[0].target, $st.matched, $st.pending) @('', 'mapped', 'exe:c:\fora\do\dock.exe', 0, 1)
$st = @{}
$r = ConvertTo-DockBadgeCounts (Pairs @($WID, 3) @('Spotify.desktop.client', 2)) $APPS $st ([ordered]@{ $WID = '' })
Check 'mapa manual: "" = esquecido, sem selo; os outros seguem a heurística' @((Flat $r), (($st.rows | ForEach-Object { $_.state }) -join '/'), $st.matched, $st.pending) @("$SPOT=2", 'forgotten/auto', 1, 2)
$st = @{}
$r = ConvertTo-DockBadgeCounts (Pairs @($WID.ToUpperInvariant(), 1)) $APPS $st ([ordered]@{ $WID = $OPERA })
Check 'mapa manual: id sem diferenciar maiúsculas' (Flat $r) "$OPERA=1"
$r = ConvertTo-DockBadgeCounts (Pairs @('A.App', 2) @('B.App', 3)) $APPS $null @{ 'A.App' = $OPERA; 'B.App' = $OPERA }
Check 'mapa manual: dois ids no mesmo app somam' (Flat $r) "$OPERA=5"
$r = ConvertTo-DockBadgeCounts (Pairs @('A.App', 2) @('OperaSoftware.OperaGXWebBrowser.1', 4)) $APPS $null @{ 'A.App' = $OPERA }
Check 'mapa manual + heurística no mesmo app somam' (Flat $r) "$OPERA=6"
$st = @{}
$null = ConvertTo-DockBadgeCounts (Pairs @('Desc.App', 1) @('Spotify.desktop.client', 2) @('M.App', 4) @('F.App', 5)) $APPS $st @{ 'M.App' = $OPERA; 'F.App' = '' }
Check 'stats.rows: os 4 estados com o alvo' (($st.rows | ForEach-Object { "$($_.id):$($_.state):$($_.target)" }) -join '|') "Desc.App:unmatched:|Spotify.desktop.client:auto:$SPOT|M.App:mapped:$OPERA|F.App:forgotten:"

# ---------- 2c. ConvertTo-NotificationMap (config -> mapa limpo) ----------
$long = 'x' * 257
$json = ('{"A.App":"exe:c:\\a.exe","B.App":"aumid:B!App","vazio":"","' + $long + '":"exe:c:\\z.exe","ctl\u0001":"exe:c:\\z.exe","num":5,"barra":"exe:c:\\a.exe|9","sem":"c:\\a.exe","longo":"exe:' + ('y' * 1030) + '","nulo":null,"lista":["exe:c:\\a.exe"]}')
$m = ConvertTo-NotificationMap ($json | ConvertFrom-Json)
Check 'ConvertTo-NotificationMap (JSON): fica só o válido, "" incluso, na ordem do arquivo' (@($m.Keys) -join '|') 'A.App|B.App|vazio'
Check 'ConvertTo-NotificationMap: valores' (@($m.Values) -join '|') 'exe:c:\a.exe|aumid:B!App|'
$m = ConvertTo-NotificationMap @{ 'X.App' = 'exe:c:\x.exe'; 'Y.App' = 3 }
Check 'ConvertTo-NotificationMap (hashtable)' (@($m.Keys) -join '|') 'X.App'
$dup = New-Object System.Collections.Specialized.OrderedDictionary   # este não junta maiúsculas e minúsculas
$dup['Spotify.App'] = 'exe:c:\a.exe'; $dup['spotify.app'] = 'exe:c:\b.exe'; $dup[''] = 'exe:c:\c.exe'; $dup['Outro.App'] = 'aumid:o'
$m = ConvertTo-NotificationMap $dup
Check 'ConvertTo-NotificationMap: ids iguais sem diferenciar maiúsculas ficam com o primeiro; id vazio sai' (@($m.Keys) -join '|') 'Spotify.App|Outro.App'
Check 'ConvertTo-NotificationMap: o valor do primeiro fica' $m['Spotify.App'] 'exe:c:\a.exe'
$big = [ordered]@{}; 1..60 | ForEach-Object { $big["id$_"] = 'exe:c:\a.exe' }
$m = ConvertTo-NotificationMap $big
Check 'ConvertTo-NotificationMap: 60 entradas viram 50 (as primeiras)' @($m.Count, @($m.Keys)[0], @($m.Keys)[-1]) @(50, 'id1', 'id50')
Check 'ConvertTo-NotificationMap: texto, lista, número e nulo viram mapa vazio' @((ConvertTo-NotificationMap 'texto').Count, (ConvertTo-NotificationMap @('a', 'b')).Count, (ConvertTo-NotificationMap 5).Count, (ConvertTo-NotificationMap $null).Count) @(0, 0, 0, 0)

# ---------- 2d. Set-NotificationMapEntry (tabela) ----------
$TK = @($SPOT, $OPERA, $WHATS)
$M0 = [ordered]@{ 'Antigo.App' = $OPERA; 'Calado.App' = '' }
function Try-Map($manual, $action, $id, $key, $pending = @('Novo.App', 'Outro.App'), $cap = 50) {
    $x = Set-NotificationMapEntry $manual $action $id $key $pending $TK $cap
    "$($x.ok)|$($x.reason)|" + ((@($x.map.Keys) | ForEach-Object { "$_=$($x.map[$_])" }) -join ';')
}
Check 'mapa/ação: map de id pendente' (Try-Map $M0 'map' 'Novo.App' $SPOT) "True||Antigo.App=$OPERA;Calado.App=;Novo.App=$SPOT"
Check 'mapa/ação: id desconhecido dá id' (Try-Map $M0 'map' 'Nada.App' $SPOT) "False|id|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: mesmo id com outro caso do banco dá id' (Try-Map $M0 'map' 'novo.app' $SPOT) "False|id|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: chave fora dos alvos dá target' (Try-Map $M0 'map' 'Novo.App' 'exe:c:\fora.exe') "False|target|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: chave com | dá target' (Try-Map $M0 'map' 'Novo.App' 'exe:c:\a.exe|9') "False|target|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: map sem chave dá target' (Try-Map $M0 'map' 'Novo.App' $null) "False|target|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: forget grava ""' (Try-Map $M0 'forget' 'Novo.App' $null) "True||Antigo.App=$OPERA;Calado.App=;Novo.App="
Check 'mapa/ação: reset de entrada existente (outro caso) ok' (Try-Map $M0 'reset' 'antigo.app' $null) 'True||Calado.App='
Check 'mapa/ação: reset de entrada inexistente dá id' (Try-Map $M0 'reset' 'Novo.App' $null) "False|id|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: id só do mapa (sem pendência) aceita map e forget, com a chave guardada' @((Try-Map $M0 'map' 'calado.app' $SPOT @()), (Try-Map $M0 'forget' 'ANTIGO.APP' $null @())) @("True||Antigo.App=$OPERA;Calado.App=$SPOT", 'True||Antigo.App=;Calado.App=')
$FULL = [ordered]@{}; 1..3 | ForEach-Object { $FULL["k$_"] = '' }
Check 'mapa/ação: mapa cheio com id novo dá full' (Try-Map $FULL 'map' 'Novo.App' $SPOT @('Novo.App') 3) 'False|full|k1=;k2=;k3='
Check 'mapa/ação: mapa cheio com id existente é ok' (Try-Map $FULL 'map' 'k2' $SPOT @() 3) "True||k1=;k2=$SPOT;k3="
Check 'mapa/ação: ação desconhecida dá action' (Try-Map $M0 'apagar' 'Novo.App' $null) "False|action|Antigo.App=$OPERA;Calado.App="
Check 'mapa/ação: id vazio, longo ou com caractere de controle dá id' @((Try-Map $M0 'forget' '' $null @('')), (Try-Map $M0 'forget' ('x' * 257) $null @('x' * 257)), (Try-Map $M0 'forget' ('a' + [char]1 + 'b') $null @(('a' + [char]1 + 'b')))) @("False|id|Antigo.App=$OPERA;Calado.App=", "False|id|Antigo.App=$OPERA;Calado.App=", "False|id|Antigo.App=$OPERA;Calado.App=")
Check 'mapa/ação: pin só de id pendente e não muda o mapa' @((Try-Map $M0 'pin' 'Novo.App' $null), (Try-Map $M0 'pin' 'Antigo.App' $null)) @("True||Antigo.App=$OPERA;Calado.App=", "False|id|Antigo.App=$OPERA;Calado.App=")
Check 'mapa/ação: mapa de origem não é alterado' (@($M0.Keys) -join '|') 'Antigo.App|Calado.App'
Check 'mapa/ação: sem mapa ($null) funciona' (Try-Map $null 'forget' 'Novo.App' $null) 'True||Novo.App='

# ---------- 2e. Get-NotificationAppName ----------
$IDX = @{ byAumid = @{ 'spotify.desktop.client' = 'st-spot'; 'claude_pzs8sxrjxfjjc!claude' = 'st-claude' } }
$START = @{ 'st-spot' = 'Spotify'; 'st-claude' = 'Claude' }
Check 'nome: Iniciar exato (AUMID igual sem diferenciar maiúsculas)' (Get-NotificationAppName 'Spotify.Desktop.Client' $IDX $START '') 'Spotify'
Check 'nome: mesmo pacote (família antes do "!")' (Get-NotificationAppName 'Claude_pzs8sxrjxfjjc!Outro' $IDX $START '') 'Claude'
Check 'nome: nome do registro quando o Iniciar não tem' (Get-NotificationAppName 'Opera.Algo' $IDX $START 'Opera GX') 'Opera GX'
Check 'nome: o Iniciar vence o registro' (Get-NotificationAppName 'Spotify.desktop.client' $IDX $START 'Outro nome') 'Spotify'
Check 'nome: id em forma de caminho dá o nome do .exe' (Get-NotificationAppName '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe' $IDX $START '') 'powershell'
Check 'nome: sem nada dá ""' (Get-NotificationAppName 'Algo.Desconhecido' $IDX $START '') ''
Check 'nome: sem índice nem nomes não quebra' @((Get-NotificationAppName 'A!B' $null $null ''), (Get-NotificationAppName '' $IDX $START '')) @('', '')
Check 'nome: cortado em 60 caracteres' (Get-NotificationAppName 'X.App' $IDX $START ('n' * 80)).Length 60

# ---------- 2f. ConvertTo-NotificationList ----------
$TG = @(@{ key = $SPOT; name = 'Spotify'; icon = 'app:a' }, @{ key = $OPERA; name = 'Opera GX'; icon = $null })
$ROWS = @(
    @{ id = 'F.App'; total = 9; state = 'forgotten'; target = $null },
    @{ id = 'Au.App'; total = 2; state = 'auto'; target = $SPOT },
    @{ id = 'U2.App'; total = 1; state = 'unmatched'; target = $null },
    @{ id = 'U1.App'; total = 5; state = 'unmatched'; target = $null },
    @{ id = 'M.App'; total = 3; state = 'mapped'; target = $OPERA },
    @{ id = 'U3.App'; total = 5; state = 'unmatched'; target = $null }
)
$NAMES = @{ 'U1.App' = 'Zeta'; 'U3.App' = 'alfa'; 'U2.App' = ''; 'Au.App' = 'Auto' }
$MAN = [ordered]@{ 'F.App' = ''; 'M.App' = $OPERA; 'Parado.App' = $SPOT; 'Calado2.App' = '' }
$L = ConvertTo-NotificationList $ROWS $MAN $TG $NAMES $true 40 50 @{ 'U1.App' = $true }
Check 'lista: ordem dos grupos, número decrescente e nome' (($L.apps | ForEach-Object { "$($_.id):$($_.state):$($_.count)" }) -join '|') 'U3.App:unmatched:5|U1.App:unmatched:5|U2.App:unmatched:1|Au.App:auto:2|M.App:mapped:3|Parado.App:mapped:0|F.App:forgotten:9|Calado2.App:forgotten:0'
Check 'lista: pinnable só no que veio marcado e não casado' (($L.apps | Where-Object { $_.pinnable } | ForEach-Object { $_.id }) -join '|') 'U1.App'
Check 'lista: alvo e nome' @(($L.apps | Where-Object { $_.id -eq 'M.App' }).target, ($L.apps | Where-Object { $_.id -eq 'U1.App' }).name, ($L.apps | Where-Object { $_.id -eq 'U2.App' }).name) @($OPERA, 'Zeta', '')
Check 'lista: available e full' @($L.available, $L.full) @($true, $false)
Check 'lista: alvos com ícone e sem' (($L.targets | ForEach-Object { "$($_.key)>$($_.name)>$($_.icon)" }) -join '|') "$SPOT>Spotify>app:a|$OPERA>Opera GX>"
$many = @(1..45 | ForEach-Object { @{ id = "P$_.App"; total = $_; state = 'unmatched'; target = $null } })
$L2 = ConvertTo-NotificationList $many ([ordered]@{}) $TG @{} $true 40 50
Check 'lista: 45 pendentes viram 40 (os de maior número)' @($L2.apps.Count, $L2.apps[0].count, $L2.apps[-1].count) @(40, 45, 6)
$L3 = ConvertTo-NotificationList $ROWS $MAN $TG $NAMES $false 40 50
Check 'lista: sem leitura só as entradas do mapa, todas com 0' (($L3.apps | ForEach-Object { "$($_.id):$($_.state):$($_.count)" }) -join '|') 'M.App:mapped:0|Parado.App:mapped:0|Calado2.App:forgotten:0|F.App:forgotten:0'
Check 'lista: available falso' $L3.available $false
$full = [ordered]@{}; 1..50 | ForEach-Object { $full["k$_"] = '' }
Check 'lista: full com 50 entradas' (ConvertTo-NotificationList @() $full @() @{} $true 40 50).full $true

# O mapa do dock (Get-NotificationDockApps) com o estado fake do dock.ps1
function Test-DockFrameHost([string]$exe) { [bool]($exe -match '(^|\\)applicationframehost\.exe$') }
$script:fakeIdx = @{ aumidOf = @{ 'st1' = 'Spotify.desktop.client'; 'st2' = '' }; exeOf = @{ 'st1' = 'c:\spotify\spotify.exe'; 'st2' = 'c:\windows\system32\applicationframehost.exe' } }
function Get-DockStartIndex { $script:fakeIdx }
$script:dockApps = @(
    @{ key = 'aumid:Loja.App!App'; name = 'Loja'; windows = @(@{ id = '11' }, @{ id = '12' }) },
    @{ key = 'exe:c:\spotify\spotify.exe'; name = 'Spotify'; windows = @() },
    @{ key = 'exe:c:\windows\system32\applicationframehost.exe|99'; name = 'Configurações'; windows = @(@{ id = '99' }) },
    @{ key = 'aumid:fixado'; name = 'Fixado'; windows = @() }
)
$script:dockIndex = @{ 'exe:c:\spotify\spotify.exe' = @{ startId = 'st1' }; 'aumid:fixado' = @{ startId = 'st2' } }
$script:dockAumids = @{ [long]11 = 'Loja.App!App'; [long]12 = 'Loja.App!Outra'; [long]99 = 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel' }
$da = @(Get-NotificationDockApps)
Check 'dock: um item por app, na ordem da lista' (($da | ForEach-Object { $_.key }) -join '|') ((@($script:dockApps | ForEach-Object { $_.key })) -join '|')
Check 'dock: AUMID da chave e das janelas (sem repetir o que já está)' ($da[0].aumids -join '|') 'Loja.App!App|Loja.App!App|Loja.App!Outra'
Check 'dock: .exe da chave e AUMID/.exe do atalho do Iniciar' @(($da[1].exes -join '|'), ($da[1].aumids -join '|')) @('c:\spotify\spotify.exe|c:\spotify\spotify.exe', 'Spotify.desktop.client')
Check 'dock: ApplicationFrameHost não vira .exe (só o AUMID da janela)' @(($da[2].exes -join '|'), ($da[2].aumids -join '|')) @('', 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel')
Check 'dock: fixado sem .exe e sem AUMID no índice' @(($da[3].exes -join '|'), ($da[3].aumids -join '|')) @('', 'fixado')
$tg = @(Get-NotificationTargets)
Check 'alvos do mapa: os apps do dock na ordem, sem a chave de janela instável (com |)' (($tg | ForEach-Object { $_.key }) -join ';') 'aumid:Loja.App!App;exe:c:\spotify\spotify.exe;aumid:fixado'
Check 'alvos do mapa: nome e ícone' @($tg[1].name, ($null -eq $tg[1].icon)) @('Spotify', $true)

# ---------- 3. Update-NotificationBadges com leitura e dock falsos ----------
$script:fakePairs = @(); $script:fakeBoom = $false; $script:reads = 0
function Read-NotificationCounts { $script:reads++; if ($script:fakeBoom) { throw 'banco travado (SEGREDO-ERRO)' }; $script:fakePairs }
function Get-NotificationDockApps { $APPS }
$script:notchSettings = $on; $script:dockOn = $true; $script:gameOn = $false; $script:fullscreen = $false
function Badges { @($script:sent | Where-Object { $_.type -eq 'dockBadges' } | ForEach-Object { Flat $_.counts }) }
function Reset-Fake { $script:sent.Clear(); $script:logged.Clear(); $script:reads = 0; $script:notifSig = ''; $script:notifFailed = $false; $script:notifLogged = '0/0'; $script:fakeBoom = $false }

Reset-Fake
Update-NotificationBadges
Check 'update: vigia desligado não lê nem manda' @($script:reads, $script:sent.Count) @(0, 0)
$script:notifOn = $true
$script:fakePairs = @(@{ id = 'Spotify.desktop.client'; total = 2 }, @{ id = 'Desconhecido.App'; total = 5 })
Update-NotificationBadges
Check 'update: manda a contagem dos apps que casaram' (Badges) @("$SPOT=2")
Check 'update: a mensagem é dockBadges com counts' @($script:sent[0].type, ($script:sent[0].counts -is [hashtable])) @('dockBadges', $true)
Check 'update: log só com números' ($script:logged -join '|') 'Notificações: 2 apps com pendentes, 1 casaram com o dock'
Update-NotificationBadges
Check 'update: leitura igual não repete a mensagem nem o log' @((Badges).Count, $script:logged.Count) @(1, 1)
$script:fakePairs = @(@{ id = 'Spotify.desktop.client'; total = 3 }, @{ id = 'Desconhecido.App'; total = 5 })
Update-NotificationBadges
Check 'update: número mudou, manda de novo' (Badges) @("$SPOT=2", "$SPOT=3")
Check 'update: mesmos pendentes/casaram não repetem o log' $script:logged.Count 1
$script:fakePairs = @()
Update-NotificationBadges
Check 'update: acabaram as notificações, manda counts vazio' (Badges) @("$SPOT=2", "$SPOT=3", '')
Check 'update: o log registra o zero' ($script:logged[-1]) 'Notificações: 0 apps com pendentes, 0 casaram com o dock'
Update-NotificationBadges
Check 'update: vazio repetido não manda' (Badges).Count 3

# Modo Jogo / tela cheia / ajuste desligado: limpa e para de ler
$script:fakePairs = @(@{ id = 'Spotify.desktop.client'; total = 1 })
Update-NotificationBadges
$script:reads = 0
foreach ($case in @(
    @('Modo Jogo', { $script:gameOn = $true }, { $script:gameOn = $false }),
    @('tela cheia', { $script:fullscreen = $true }, { $script:fullscreen = $false }),
    @('ajuste desligado', { $script:notchSettings = $off }, { $script:notchSettings = $on }),
    @('dock fora da tela', { $script:dockOn = $false }, { $script:dockOn = $true }))) {
    Reset-Fake
    Update-NotificationBadges                      # selo na tela
    $script:reads = 0; $script:sent.Clear()
    & $case[1]
    Update-NotificationBadges
    Check "update com $($case[0]): limpa os selos sem ler o banco" @((Badges), $script:reads) @('', 0)
    Update-NotificationBadges
    Check "update com $($case[0]): continua sem ler e sem repetir" @((Badges).Count, $script:reads) @(1, 0)
    & $case[2]
    Update-NotificationBadges
    Check "update depois de $($case[0]): volta a ler e a mostrar" @((Badges)[-1], $script:reads) @("$SPOT=1", 1)
}

# Falha de leitura: mantém os selos, loga uma vez, sem texto do erro
Reset-Fake
Update-NotificationBadges
$script:fakeBoom = $true
Update-NotificationBadges; Update-NotificationBadges
Check 'falha: mantém o selo (não manda vazio)' (Badges) @("$SPOT=1")
Check 'falha: uma linha de log genérica, sem o texto do erro' @(($script:logged | Where-Object { $_ -eq 'Notificações: falhou ao ler o banco' }).Count, ($script:logged | Where-Object { $_ -like '*SEGREDO*' }).Count) @(1, 0)
$script:fakeBoom = $false
Update-NotificationBadges
Check 'falha: depois que volta a ler, avisa de novo se falhar' $script:notifFailed $false

# Clear-NotificationBadges (ready, ProcessFailed, Closed)
Reset-Fake
Clear-NotificationBadges
Check 'clear sem selo não manda nada' $script:sent.Count 0
Update-NotificationBadges
Clear-NotificationBadges
Check 'clear com selo manda counts vazio uma vez' (Badges) @("$SPOT=1", '')
Clear-NotificationBadges
Check 'clear repetido não manda' (Badges).Count 2

# ---------- 3b. Lista "Notificações por app" e ações do mapa (leitura, gravação e interface falsas) ----------
$script:saves = 0; $script:requests = 0; $script:pinned = @()
function Save-NotchSection { $script:saves++ }
function Request-NotificationRead { $script:requests++ }
function Invoke-AppsAction($m) { $script:pinned += $m }
function Get-NotificationRegistryName([string]$id) { if ($id -eq 'Navegador.Reg') { 'Opera do Registro' } else { '' } }
$script:dockApps = @(
    @{ key = $SPOT; name = 'Spotify'; icon = 'app:s'; windows = @() },
    @{ key = $OPERA; name = 'Opera GX'; icon = 'app:o'; windows = @() },
    @{ key = 'exe:c:\x\h.exe|9'; name = 'Janela'; icon = 'app:j'; windows = @() })
$script:fakeIdx = @{ byAumid = @{ 'zeta.app!app' = 'st-z' }; aumidOf = @{}; exeOf = @{} }
$script:startAppIds = @{ 'st-z' = 'Zeta do Iniciar' }
function Lists { ,@($script:sent | Where-Object { $_.type -eq 'dockNotifList' }) }
function Msg($type, $on = $null, $action = $null, $id = $null, $key = $null) { [pscustomobject]@{ type = $type; on = $on; action = $action; id = $id; key = $key } }
function Reset-Fake2 {
    Reset-Fake
    $script:saves = 0; $script:requests = 0; $script:pinned = @(); $script:notifRows = @(); $script:notifListOn = $false; $script:notifListSig = ''
    $script:notifOn = $true; $script:notchSettings = @{ dock = [ordered]@{ notificacoes = $true } }
    $script:dockOn = $true; $script:gameOn = $false; $script:fullscreen = $false
}
function Last-App($id) { @((Lists)[-1].apps | Where-Object { $_.id -eq $id })[0] }

Reset-Fake2
Invoke-NotificationMapAction (Msg 'dockNotifWatch' $true)
Check 'lista: watch on manda a lista na hora, mesmo sem mudança, e pede leitura' @((Lists).Count, $script:requests, (Lists)[0].available) @(1, 1, $true)
Check 'lista: sem apps o JSON sai "apps":[] e com os alvos' @(((ConvertTo-Json (Lists)[0] -Compress -Depth 5) -match '"apps":\[\]'), ((Lists)[0].targets.Count)) @($true, 2)
$script:fakePairs = @(@{ id = 'Zeta.App!App'; total = 3 }, @{ id = 'Spotify.desktop.client'; total = 2 }, @{ id = 'Desc.App'; total = 1 }, @{ id = 'Navegador.Reg'; total = 4 })
Update-NotificationBadges
$l = (Lists)[-1]
Check 'lista: leitura nova manda a lista; o JSON sai "apps":[{' @((Lists).Count, ((ConvertTo-Json $l -Compress -Depth 5) -match '"apps":\[\{')) @(2, $true)
Check 'lista: nomes (Iniciar, registro, vazio) e estados' (($l.apps | ForEach-Object { "$($_.id):$($_.name):$($_.state)" }) -join '|') "Navegador.Reg:Opera do Registro:unmatched|Zeta.App!App:Zeta do Iniciar:unmatched|Desc.App::unmatched|Spotify.desktop.client::auto"
Check 'lista: pinnable só no que tem app no Iniciar' (($l.apps | Where-Object { $_.pinnable } | ForEach-Object { $_.id }) -join '|') 'Zeta.App!App'
Check 'lista: os alvos não trazem a chave de janela (com |)' (($l.targets | ForEach-Object { $_.key }) -join ';') "$SPOT;$OPERA"
Update-NotificationBadges
Check 'lista: leitura igual não manda de novo' (Lists).Count 2
Invoke-NotificationMapAction (Msg 'dockNotifWatch' $false)
$script:fakePairs = @(@{ id = 'Spotify.desktop.client'; total = 9 })
Update-NotificationBadges
Check 'lista: com watch off a leitura manda o selo mas não a lista' @((Badges)[-1], (Lists).Count) @("$SPOT=9", 2)
$script:fakePairs = @(@{ id = 'Zeta.App!App'; total = 3 }, @{ id = 'Spotify.desktop.client'; total = 2 }, @{ id = 'Desc.App'; total = 1 })
Update-NotificationBadges
$script:sent.Clear(); $script:logged.Clear(); $script:reads = 0
Invoke-NotificationMapAction (Msg 'dockNotifWatch' $true)
Check 'lista: watch on de novo manda a lista (Force)' (Lists).Count 1

# map: grava no mapa, salva uma vez, manda o selo novo e reenvia a lista
$script:sent.Clear(); $script:logged.Clear(); $script:reads = 0
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'map' 'Zeta.App!App' $SPOT)
Check 'map: grava em notchSettings.dock.notificacoesMapa e salva 1 vez' @($script:notchSettings.dock.notificacoesMapa['Zeta.App!App'], $script:saves) @($SPOT, 1)
Check 'map: manda dockBadges com a chave nova e reenvia a lista' @(@(Badges)[-1], (Lists).Count, (Last-App 'Zeta.App!App').state, (Last-App 'Zeta.App!App').target) @("$SPOT=5", 1, 'mapped', $SPOT)
Check 'map: leu o banco na hora da ação (e de novo ao atualizar os selos)' $script:reads 2
Check 'map: uma linha de log de sucesso, sem id' ($script:logged -join '|') 'Notificações: ajuste do mapa salvo|Notificações: 3 apps com pendentes, 2 casaram com o dock'

# recusa: não salva, uma linha de log genérica sem id, lista reenviada
$script:sent.Clear(); $script:logged.Clear(); $script:saves = 0
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'map' 'Nada.App' $SPOT)
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'map' 'Desc.App' 'exe:c:\fora.exe')
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'apagar' 'Desc.App' $null)
Check 'recusa: não salva e reenvia a lista a cada recusa' @($script:saves, (Lists).Count, (Badges).Count) @(0, 3, 0)
Check 'recusa: log genérico com o motivo, sem id nem chave' ($script:logged -join '|') 'Notificações: ajuste do mapa recusado (id)|Notificações: ajuste do mapa recusado (target)|Notificações: ajuste do mapa recusado (action)'
$script:fakeBoom = $true; $script:sent.Clear(); $script:logged.Clear()
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'forget' 'Desc.App' $null)
Check 'recusa: leitura que falha dá motivo read, sem o texto do erro' @(($script:logged -join '|'), $script:saves) @('Notificações: ajuste do mapa recusado (read)', 0)
$script:fakeBoom = $false

# forget e reset
$script:sent.Clear(); $script:logged.Clear(); $script:reads = 0
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'forget' 'Desc.App' $null)
Check 'forget: grava "" e o app fica forgotten' @($script:notchSettings.dock.notificacoesMapa['Desc.App'], (Last-App 'Desc.App').state) @('', 'forgotten')
$script:reads = 0
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'map' 'zeta.app!app' $OPERA)
Check 'map: id já no mapa (outro caso) não precisa de leitura nova e usa a chave guardada' @($script:reads, (@($script:notchSettings.dock.notificacoesMapa.Keys) -join '|'), $script:notchSettings.dock.notificacoesMapa['Zeta.App!App']) @(1, 'Zeta.App!App|Desc.App', $OPERA)

# Modo Jogo: leitura pausada; id novo é recusado sem ler; reset funciona
$script:gameOn = $true
Update-NotificationBadges
$script:sent.Clear(); $script:logged.Clear(); $script:reads = 0; $script:saves = 0
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'forget' 'Novo.App' $null)
Check 'Modo Jogo: id novo é recusado sem abrir o banco' @($script:reads, $script:saves, ($script:logged -join '|')) @(0, 0, 'Notificações: ajuste do mapa recusado (read)')
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'reset' 'desc.app' $null)
Check 'Modo Jogo: reset funciona (salva e some do mapa)' @($script:saves, (@($script:notchSettings.dock.notificacoesMapa.Keys) -join '|'), $script:reads) @(1, 'Zeta.App!App', 0)
$lg = (Lists)[-1]
Check 'Modo Jogo: a lista vai com available falso e só o mapa, com 0' @($lg.available, (($lg.apps | ForEach-Object { "$($_.id):$($_.count)" }) -join '|')) @($false, 'Zeta.App!App:0')
$script:gameOn = $false
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'reset' 'Zeta.App!App' $null)
Check 'reset do último: o mapa vazio some do dock (a chave nem existe)' @($script:notchSettings.dock.Contains('notificacoesMapa'), $script:saves) @($false, 2)

# pin (fixar no dock)
$script:pinned = @(); $script:sent.Clear(); $script:logged.Clear(); $script:saves = 0
Update-NotificationBadges
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'pin' 'Zeta.App!App' $null)
Check 'pin: chama o appPin com o id do Iniciar e não mexe no mapa' @($script:pinned.Count, $script:pinned[0].type, $script:pinned[0].id, $script:pinned[0].on, $script:saves) @(1, 'appPin', 'st-z', $true, 0)
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'pin' 'Desc.App' $null)
Check 'pin: id sem app no Iniciar é recusado' @($script:pinned.Count, ($script:logged -join '|')) @(1, 'Notificações: app fixado no dock|Notificações: ajuste do mapa recusado (id)')

# Reset-NotificationList e dockNotifMap sem tipo conhecido
Reset-NotificationList
Check 'Reset-NotificationList desliga e limpa a assinatura' @($script:notifListOn, $script:notifListSig) @($false, '')
$script:sent.Clear()
Update-NotificationBadges; Send-NotificationList
Check 'lista: com a lista desligada nada é mandado' (Lists).Count 0

# mapa cheio (50): "Associar" e "Esquecer" de app novo recusados, "Desfazer" e "Trocar" continuam
$script:notchSettings.dock.notificacoesMapa = [ordered]@{}
1..50 | ForEach-Object { $script:notchSettings.dock.notificacoesMapa["Id$_"] = '' }
$script:notifListOn = $true; $script:sent.Clear(); $script:logged.Clear(); $script:saves = 0
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'forget' 'Desc.App' $null)
Check 'mapa cheio: app novo é recusado (full) e a lista diz full' @($script:saves, ($script:logged -join '|'), (Lists)[-1].full) @(0, 'Notificações: ajuste do mapa recusado (full)', $true)
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'map' 'id7' $SPOT)
Invoke-NotificationMapAction (Msg 'dockNotifMap' $null 'reset' 'Id8' $null)
Check 'mapa cheio: trocar e desfazer continuam' @($script:saves, $script:notchSettings.dock.notificacoesMapa['Id7'], $script:notchSettings.dock.notificacoesMapa.Count) @(2, $SPOT, 49)
$script:notifOn = $false; $script:notifListOn = $false

# ---------- 4. Privacidade do SQL (o que o código consulta) ----------
$csText = [IO.File]::ReadAllText($CS)
$psText = [IO.File]::ReadAllText($PS1)
$literals = @()
foreach ($text in $csText, $psText) { $literals += @([regex]::Matches($text, '"(?:[^"\\]|\\.)*"|''[^'']*''') | ForEach-Object { $_.Value }) }
$sqlLits = @($literals | Where-Object { $_ -match '(?i)^["'']\s*(select|pragma|insert|update|delete|create|drop|alter|attach|replace)\s' })
$banned = '(?i)\b(payload|tag)\b|\bgroup\b(?!\s+by\b)'
Check 'SQL: achou os literais de SQL do código (a consulta e o PRAGMA)' ($sqlLits.Count -ge 2) $true
Check 'SQL: nenhum literal cita Payload, Tag nem Group (coluna)' (@($sqlLits | Where-Object { $_ -match $banned }).Count) 0
Check 'SQL: a consulta é só contagem por app (PrimaryId e COUNT)' ((($sqlLits | Where-Object { $_ -match 'COUNT' }) -join '') -match '^"SELECT h\.PrimaryId, COUNT\(\*\) FROM Notification n JOIN NotificationHandler h ON h\.RecordId = n\.HandlerId WHERE n\.Type = ''toast'' GROUP BY h\.PrimaryId"$') $true
Check 'SQL: a consulta de ids pendentes pede só Notification.Id e o id do app (nunca o Payload)' ((($sqlLits | Where-Object { $_ -match 'n\.Id' }) -join '') -match '^"SELECT n\.Id, h\.PrimaryId FROM Notification n JOIN NotificationHandler h ON h\.RecordId = n\.HandlerId WHERE n\.Type = ''toast''"$') $true
Check 'SQL: só SELECT e PRAGMA table_info (nada que escreva)' (@($sqlLits | Where-Object { $_ -match '(?i)\b(insert|update|delete|create|drop|alter|attach|replace)\b' }).Count) 0
Check 'SQL: a conexão só abre com SQLITE_OPEN_READONLY (1), sem sqlite3_exec' @(($csText -match 'READONLY = 1;'), ($csText -notmatch 'sqlite3_exec'), ($csText -notmatch 'READWRITE|OPEN_CREATE'), ($csText -notmatch 'sqlite3_column_blob')) @($true, $true, $true, $true)
Check 'SQL: o .ps1 não tem SQL próprio (só chama o wrapper)' (@($psText -split "`n" | Where-Object { $_ -notmatch '^\s*#' -and $_ -match '(?i)\bselect\b.*\bfrom\b' }).Count) 0
Check 'privacidade: nenhum Write-NotchLog interpola id de app ou contagem de app' (@($psText -split "`n" | Where-Object { $_ -match 'Write-NotchLog' -and $_ -match '\$(id|key|name|pairs|p|r|app|counts|wantId|wantKey|dbId|manual|target|rows|mapNow)\b' }).Count) 0
Check 'privacidade: o registro só é lido no valor DisplayName (nada de listar subchaves ou valores)' (([regex]::Matches($psText, 'GetValue\(([^)]*)\)') | ForEach-Object { $_.Groups[1].Value }) -join '|'), ($psText -notmatch 'GetSubKeyNames|GetValueNames|OpenBaseKey|LocalMachine'), ($psText -notmatch '\.(Payload|Tag|Group)\b|\$(payload|tag|group)\b') @('''DisplayName''', $true, $true)

# ---------- 5. O C# real e o vigia, num powershell.exe separado (banco de teste em pasta temporária) ----------
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-notif-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$maker = @'
using System;
using System.Runtime.InteropServices;
using System.Text;
// Só para teste: cria e escreve num banco de TESTE no formato do wpndatabase (o notch em si nunca escreve)
namespace NotifTest {
    public static class Maker {
        const string DLL = "winsqlite3.dll";
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_open_v2(byte[] f, out IntPtr db, int flags, IntPtr vfs);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_exec(IntPtr db, byte[] sql, IntPtr cb, IntPtr arg, out IntPtr err);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_close_v2(IntPtr db);
        static byte[] Z(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }
        public static IntPtr OpenWrite(string path) {
            IntPtr db;
            int rc = sqlite3_open_v2(Z(path), out db, 6, IntPtr.Zero);   // READWRITE | CREATE
            if (rc != 0) throw new Exception("abrir (teste) rc=" + rc);
            return db;
        }
        public static void Exec(IntPtr db, string sql) {
            IntPtr err;
            int rc = sqlite3_exec(db, Z(sql), IntPtr.Zero, IntPtr.Zero, out err);
            if (rc != 0) throw new Exception("exec (teste) rc=" + rc + " " + sql);
        }
        public static void Close(IntPtr db) { if (db != IntPtr.Zero) sqlite3_close_v2(db); }
        // Esquema do wpndatabase (só as colunas que importam mais as que o notch nunca lê)
        public static IntPtr CreateWpn(string path) {
            IntPtr db = OpenWrite(path);
            Exec(db, "PRAGMA journal_mode=WAL");
            Exec(db, "CREATE TABLE NotificationHandler (RecordId INTEGER PRIMARY KEY, PrimaryId TEXT, WNSId TEXT, HandlerType TEXT)");
            Exec(db, "CREATE TABLE Notification ([Order] INTEGER PRIMARY KEY, Id INTEGER, HandlerId INTEGER, ActivityId TEXT, Type TEXT, Payload BLOB, Tag TEXT, [Group] TEXT, ExpiryTime INTEGER, ArrivalTime INTEGER)");
            return db;
        }
    }
}
'@
[IO.File]::WriteAllText((Join-Path $TMP 'maker.cs'), $maker, (New-Object Text.UTF8Encoding($false)))
$child = @"
`$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText('$HOST_DIR\native.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\watchers.cs')) -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\system.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\apps.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\taskbar.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\monitors.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\dock.cs')) -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\region.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\dock-thumbs.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$TMP\maker.cs'))
`$script:logLines = New-Object System.Collections.Generic.List[string]
`$script:msgs = New-Object System.Collections.Generic.List[object]
function Write-NotchLog(`$m) { `$script:logLines.Add([string]`$m) }
function Send-ToUi(`$o) { `$script:msgs.Add(`$o) }
function Test-Capability([string]`$n) { `$true }
function Test-DockFrameHost([string]`$exe) { `$false }
function Get-DockStartIndex { `$null }
`$script:dockApps = @(@{ key = 'aumid:Zap.App!App'; name = 'Zap'; windows = @() }, @{ key = 'exe:c:\x\spotify.exe'; name = 'Spotify'; windows = @() })
`$script:dockIndex = @{}; `$script:dockAumids = @{}
`$script:dockOn = `$true; `$script:gameOn = `$false; `$script:fullscreen = `$false
`$script:notchSettings = @{ dock = @{ notificacoes = `$true } }
`$win = [pscustomobject]@{ Dispatcher = [System.Windows.Threading.Dispatcher]::CurrentDispatcher }
`$root = '$TMP\local'
`$DATA = '$TMP\data'
function Get-AppIconKey(`$p) { 'app:' + `$p }
function Find-DockApp(`$k) { `$null }
`$notifDir = Join-Path `$root 'Microsoft\Windows\Notifications'
`$null = New-Item -ItemType Directory -Force -Path `$notifDir
`$realLocal = `$env:LOCALAPPDATA
`$env:LOCALAPPDATA = `$root
# o próprio notifications.ps1 compila o notifications.cs ao ser carregado (depois dos tipos do host)
. '$HOST_DIR\notifications.ps1'
. '$HOST_DIR\notification-feed.ps1'   # o Update-NotificationBadges chama a lista dos Avisos e a contagem lê as ocultas
'tipo=' + [bool]('Notch2.Notifications.Db' -as [type])
'compilou=' + (@(`$script:logLines | Where-Object { `$_ -like 'Notificações (compilar)*' }).Count -eq 0)
function Pump([int]`$ms) {
    `$frame = New-Object System.Windows.Threading.DispatcherFrame
    `$t = New-Object System.Windows.Threading.DispatcherTimer
    `$t.Interval = [TimeSpan]::FromMilliseconds(`$ms)
    `$t.Add_Tick({ `$t.Stop(); `$frame.Continue = `$false }.GetNewClosure())
    `$t.Start()
    [System.Windows.Threading.Dispatcher]::PushFrame(`$frame)
}
function Flat(`$h) { (@(`$h.Keys | Sort-Object) | ForEach-Object { "`$_=`$(`$h[`$_])" }) -join ';' }
function Last-Counts { `$m = @(`$script:msgs | Where-Object { `$_.type -eq 'dockBadges' }); if (`$m.Count) { Flat `$m[-1].counts } else { 'nenhuma' } }
function Msgs { @(`$script:msgs | Where-Object { `$_.type -eq 'dockBadges' }).Count }

# ----- A. o wrapper contra um banco de teste em WAL -----
`$dbPath = Join-Path `$notifDir 'wpndatabase.db'
'caminho=' + ([Notch2.Notifications.Db]::DefaultPath() -eq `$dbPath)
'semBancoEsquema=' + [Notch2.Notifications.Db]::CheckSchema(`$dbPath)
'semBancoDisponivel=' + (Test-NotificationsAvailable)
'semBancoLog=' + @(`$script:logLines | Where-Object { `$_ -like 'Notificações: banco*' }).Count
`$script:logLines.Clear()
try { [void][Notch2.Notifications.Db]::CountByApp(`$dbPath); 'semBancoLer=sem erro' } catch { 'semBancoLer=erro' }
'semBancoCriou=' + (Test-Path `$dbPath)
`$w = [NotifTest.Maker]::CreateWpn(`$dbPath)
[NotifTest.Maker]::Exec(`$w, "INSERT INTO NotificationHandler (RecordId, PrimaryId, HandlerType) VALUES (1, 'Zap.App!App', 'app:immersive'), (2, 'Spotify.desktop.client', 'app:desktop'), (3, 'So.Tiles', 'app:desktop'), (4, 'Açaí.App', 'app:desktop')")
[NotifTest.Maker]::Exec(`$w, "INSERT INTO Notification (Id, HandlerId, Type, Payload, Tag, [Group]) VALUES (1,1,'toast','SEGREDO-ZAP','tag-secreta','grupo-secreto'), (2,1,'toast','SEGREDO-ZAP2',NULL,NULL), (3,2,'toast','SEGREDO-SPOT',NULL,NULL), (4,1,'tile','x',NULL,NULL), (5,1,'badge','x',NULL,NULL), (6,3,'tile','x',NULL,NULL), (7,3,'tile','x',NULL,NULL), (8,4,'toast','x',NULL,NULL), (9,4,'toast','x',NULL,NULL), (10,4,'toast','x',NULL,NULL)")
'wal=' + (Test-Path (`$dbPath + '-wal'))
'esquema=[' + [Notch2.Notifications.Db]::CheckSchema(`$dbPath) + ']'
'disponivel=' + (Test-NotificationsAvailable)
`$rows = [Notch2.Notifications.Db]::CountByApp(`$dbPath)
'linhas=' + ((`$rows | ForEach-Object { `$_[0] + ':' + `$_[1] } | Sort-Object) -join '|')
`$pend = @(`$([Notch2.Notifications.Db]::PendingIds(`$dbPath) | ForEach-Object { `$_[0] + ':' + `$_[1] })); [Array]::Sort(`$pend, [StringComparer]::Ordinal)
'pendentes=' + (`$pend -join '|')
'vazamento=' + (@(`$rows | ForEach-Object { `$_ } | Where-Object { `$_ -match 'SEGREDO|secret|grupo' }).Count)
'colunas=' + ((`$rows | ForEach-Object { `$_.Count } | Select-Object -Unique) -join ',')
'banco=' + (Test-Path `$dbPath)
# só leitura: a escrita é recusada e nada muda
`$ro = [Notch2.Notifications.Db]::Open(`$dbPath)
try { [void][Notch2.Notifications.Db]::Query(`$ro, "INSERT INTO Notification (Id, HandlerId, Type) VALUES (99, 1, 'toast')", 1); 'escrita=aceita' } catch { 'escrita=recusada' }
try { [void][Notch2.Notifications.Db]::Query(`$ro, "DELETE FROM Notification", 1); 'apagar=aceito' } catch { 'apagar=recusado' }
[Notch2.Notifications.Db]::Close(`$ro)
'depoisDaEscrita=' + (([Notch2.Notifications.Db]::CountByApp(`$dbPath) | ForEach-Object { `$_[0] + ':' + `$_[1] } | Sort-Object) -join '|')
# SQL proibido
foreach (`$pair in @(@('payload', 'SELECT Payload FROM Notification'), @('payloadMin', 'select payload from notification'), @('tag', 'SELECT n.Tag FROM Notification n'), @('group', 'SELECT [Group] FROM Notification'), @('groupBy', 'SELECT 1 FROM Notification GROUP BY HandlerId'), @('count', [Notch2.Notifications.Db]::CountSql), @('pragma', 'PRAGMA table_info(Notification)'), @('vazio', ''))) {
    'proibido_' + `$pair[0] + '=' + [Notch2.Notifications.Db]::IsForbidden(`$pair[1])
}
`$ro = [Notch2.Notifications.Db]::Open(`$dbPath)
try { [void][Notch2.Notifications.Db]::Query(`$ro, 'SELECT Payload FROM Notification', 5); 'queryPayload=rodou' } catch { 'queryPayload=recusada' }
[Notch2.Notifications.Db]::Close(`$ro)
# esquemas errados e arquivos que não são banco
`$bad1 = Join-Path `$root 'sem-type.db'
`$b = [NotifTest.Maker]::OpenWrite(`$bad1); [NotifTest.Maker]::Exec(`$b, 'CREATE TABLE Notification (HandlerId INTEGER, Payload BLOB)'); [NotifTest.Maker]::Exec(`$b, 'CREATE TABLE NotificationHandler (RecordId INTEGER, PrimaryId TEXT)'); [NotifTest.Maker]::Close(`$b)
'semType=' + [Notch2.Notifications.Db]::CheckSchema(`$bad1)
`$bad2 = Join-Path `$root 'sem-handler.db'
`$b = [NotifTest.Maker]::OpenWrite(`$bad2); [NotifTest.Maker]::Exec(`$b, 'CREATE TABLE Notification (HandlerId INTEGER, Type TEXT)'); [NotifTest.Maker]::Close(`$b)
'semHandler=' + [Notch2.Notifications.Db]::CheckSchema(`$bad2)
`$bad3 = Join-Path `$root 'sem-primaryid.db'
`$b = [NotifTest.Maker]::OpenWrite(`$bad3); [NotifTest.Maker]::Exec(`$b, 'CREATE TABLE Notification (HandlerId INTEGER, Type TEXT)'); [NotifTest.Maker]::Exec(`$b, 'CREATE TABLE NotificationHandler (RecordId INTEGER, Outro TEXT)'); [NotifTest.Maker]::Close(`$b)
'semPrimaryId=' + [Notch2.Notifications.Db]::CheckSchema(`$bad3)
`$bad4 = Join-Path `$root 'vazio.db'
`$b = [NotifTest.Maker]::OpenWrite(`$bad4); [NotifTest.Maker]::Close(`$b)
'bancoVazio=' + [Notch2.Notifications.Db]::CheckSchema(`$bad4)
`$bad5 = Join-Path `$root 'lixo.db'
[IO.File]::WriteAllText(`$bad5, ('isto não é um banco de dados ' * 40))
'arquivoLixo=' + ([Notch2.Notifications.Db]::CheckSchema(`$bad5)).Length.ToString().Replace('0', 'z').Substring(0, 1)
'arquivoLixoMotivo=' + (-not [string]::IsNullOrEmpty([Notch2.Notifications.Db]::CheckSchema(`$bad5)))
'esquemaErradoCapacidade=' + (`$(`$env:LOCALAPPDATA = (Join-Path `$root 'outro'); `$null = New-Item -ItemType Directory -Force -Path (Join-Path `$root 'outro\Microsoft\Windows\Notifications'); Copy-Item `$bad1 (Join-Path `$root 'outro\Microsoft\Windows\Notifications\wpndatabase.db'); Test-NotificationsAvailable))
'esquemaErradoLog=' + @(`$script:logLines | Where-Object { `$_ -like 'Notificações: esquema mudou*Type*' }).Count
`$env:LOCALAPPDATA = `$root
`$script:logLines.Clear()

# ----- B. o vigia do -wal até a mensagem (banco de teste, escrita por outra conexão) -----
`$script:notifOn = `$false
Start-NotificationWatch
'ligou=' + `$script:notifOn
Pump 1100
'b1=' + (Last-Counts)
'b1log=' + ((`$script:logLines | Where-Object { `$_ -like 'Notificações: * apps*' }) -join '')
[NotifTest.Maker]::Exec(`$w, "INSERT INTO Notification (Id, HandlerId, Type) VALUES (20,1,'toast')")
Pump 1300
'b2=' + (Last-Counts)
`$before = Msgs
1..5 | ForEach-Object { [NotifTest.Maker]::Exec(`$w, "INSERT INTO Notification (Id, HandlerId, Type) VALUES (3`$_,1,'toast')") }
Pump 1300
'b3=' + (Last-Counts)
'b3mensagens=' + ((Msgs) - `$before)
`$script:gameOn = `$true; Update-NotificationBadges
'b4jogo=' + (Last-Counts)
`$script:gameOn = `$false; Update-NotificationBadges
'b4volta=' + (Last-Counts)
[NotifTest.Maker]::Exec(`$w, "DELETE FROM Notification WHERE Type = 'toast'")
Pump 1300
'b5=[' + (Last-Counts) + ']'
Stop-NotificationWatch
'parou=' + (-not `$script:notifOn)
`$after = Msgs
[NotifTest.Maker]::Exec(`$w, "INSERT INTO Notification (Id, HandlerId, Type) VALUES (50,1,'toast')")
Pump 1300
'b6mensagens=' + ((Msgs) - `$after)
Stop-NotificationWatch
'paraDeNovo=ok'
'logTemApp=' + @(`$script:logLines | Where-Object { `$_ -match 'Zap|Spotify|Açaí|SEGREDO' }).Count
[NotifTest.Maker]::Close(`$w)
`$env:LOCALAPPDATA = `$realLocal
'fim=ok'
"@
$childFile = Join-Path $TMP 'child.ps1'
[IO.File]::WriteAllText($childFile, $child, (New-Object Text.UTF8Encoding($true)))
$ErrorActionPreference = 'Continue'
try {
    $out = & "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $childFile 2>&1 | ForEach-Object { [string]$_ }
} finally { $ErrorActionPreference = 'Stop' }
$res = @{}
foreach ($line in $out) { if ($line -match '^([A-Za-z0-9_]+)=(.*)$') { $res[$Matches[1]] = $Matches[2] } else { Write-Host "      (saída) $line" } }
try { Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue } catch {}

Check 'C#: notifications.ps1 carrega e compila o notifications.cs depois dos tipos do host' @($res.tipo, $res.compilou) @('True', 'True')
Check 'C#: DefaultPath aponta para %LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db' $res.caminho 'True'
Check 'banco inexistente: CheckSchema diz que não achou' $res.semBancoEsquema 'banco de notificações não encontrado'
Check 'banco inexistente: capacidade falsa, com uma linha de log' @($res.semBancoDisponivel, $res.semBancoLog) @('False', '1')
Check 'banco inexistente: ler dá erro e o banco não é criado (só leitura)' @($res.semBancoLer, $res.semBancoCriou) @('erro', 'False')
Check 'banco de teste: está em WAL (arquivo -wal ao lado)' $res.wal 'True'
Check 'banco de teste: esquema confere' $res.esquema '[]'
Check 'banco de teste: capacidade verdadeira' $res.disponivel 'True'
Check 'contagem: só toast (tile e badge ficam de fora), por app, com UTF-8' $res.linhas 'Açaí.App:3|Spotify.desktop.client:1|Zap.App!App:2'
Check 'ids pendentes: só toast, com o id da notificação e o id do app, em UTF-8' $res.pendentes '10:Açaí.App|1:Zap.App!App|2:Zap.App!App|3:Spotify.desktop.client|8:Açaí.App|9:Açaí.App'
Check 'contagem: app com só tile não aparece' ($res.linhas -notmatch 'So\.Tiles') $true
Check 'contagem: só duas colunas (app e número); nada do Payload, Tag ou Group vaza' @($res.colunas, $res.vazamento) @('2', '0')
Check 'só leitura: INSERT e DELETE recusados em conexão de leitura' @($res.escrita, $res.apagar) @('recusada', 'recusado')
Check 'só leitura: o banco continua igual depois das tentativas' $res.depoisDaEscrita 'Açaí.App:3|Spotify.desktop.client:1|Zap.App!App:2'
Check 'SQL proibido: Payload, payload, Tag, Group (coluna) recusados' @($res.proibido_payload, $res.proibido_payloadMin, $res.proibido_tag, $res.proibido_group) @('True', 'True', 'True', 'True')
Check 'SQL proibido: GROUP BY, a consulta do notch e o PRAGMA passam; vazio é recusado' @($res.proibido_groupBy, $res.proibido_count, $res.proibido_pragma, $res.proibido_vazio) @('False', 'False', 'False', 'True')
Check 'SQL proibido: Query lança antes de tocar o banco' $res.queryPayload 'recusada'
Check 'esquema: Notification sem Type' ($res.semType -like 'esquema mudou: Notification sem a coluna Type') $true
Check 'esquema: sem NotificationHandler' ($res.semHandler -like 'esquema mudou: tabela NotificationHandler não existe') $true
Check 'esquema: NotificationHandler sem PrimaryId' ($res.semPrimaryId -like 'esquema mudou: NotificationHandler sem a coluna PrimaryId') $true
Check 'esquema: banco vazio (sem tabelas)' ($res.bancoVazio -like 'esquema mudou: tabela Notification não existe') $true
Check 'esquema: arquivo que não é banco dá motivo' $res.arquivoLixoMotivo 'True'
Check 'esquema errado: capacidade falsa, com uma linha de log que cita a coluna' @($res.esquemaErradoCapacidade, $res.esquemaErradoLog) @('False', '1')
Check 'vigia: ligou' $res.ligou 'True'
Check 'vigia: a primeira leitura manda os apps que casam (Açaí não está no dock)' $res.b1 'aumid:Zap.App!App=2;exe:c:\x\spotify.exe=1'
Check 'vigia: log só com números (3 apps com pendentes, 2 casaram)' $res.b1log 'Notificações: 3 apps com pendentes, 2 casaram com o dock'
Check 'vigia: escrita no banco chega pelo aviso do -wal e vira selo' $res.b2 'aumid:Zap.App!App=3;exe:c:\x\spotify.exe=1'
Check 'vigia: rajada de 5 toasts vira no máximo 2 mensagens e o número final certo' @($res.b3, ([int]$res.b3mensagens -le 2 -and [int]$res.b3mensagens -ge 1)) @('aumid:Zap.App!App=8;exe:c:\x\spotify.exe=1', $true)
Check 'vigia: Modo Jogo limpa e, ao sair, volta' @($res.b4jogo, $res.b4volta) @('', 'aumid:Zap.App!App=8;exe:c:\x\spotify.exe=1')
Check 'vigia: toasts limpos na Central, selo some' $res.b5 '[]'
Check 'vigia: parado não lê nem manda mais nada' @($res.parou, $res.b6mensagens) @('True', '0')
Check 'vigia: parar de novo não dá erro' $res.paraDeNovo 'ok'
Check 'privacidade: o log não tem nome de app nem texto' $res.logTemApp '0'
Check 'C#: o script filho chegou ao fim' $res.fim 'ok'

# ---------- 6. Arquivos ----------
$bytes = [IO.File]::ReadAllBytes($PS1)
Check 'notifications.ps1 tem BOM UTF-8 (tem acento)' ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) $true

# ---------- 7. Persistência do mapa (config.json -> Get-NotchSettings -> Save-NotchSettings -> config.json) ----------
# settings-extra.ps1 e settings.ps1 reais, com o resto falso; Save-NotchSection devolve o texto que o host gravaria, lido de volta
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')   # o settings.ps1 chama o ConvertTo-ShortcutList
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'config.ps1') @('ConvertTo-NoteJson'))) { . $fnBlock }
function Add-NotchScreens($s, $cfg) { }
function Use-NotchSettings { }
function Update-QueueDispatch { }
function Save-NotchSection { $script:savedSection = ConvertFrom-Json (ConvertTo-NoteJson $script:notchSettings) }
function Read-NoteConfig { $script:cfgNow }
function Read-Case([string]$sectionJson) { $script:cfgNow = $(if ($sectionJson) { ('{"notch":' + $sectionJson + '}') | ConvertFrom-Json } else { $null }); Get-NotchSettings }
$PS_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$mapJson = '{"dock":{"abertos":true,"notificacoesMapa":{"5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App":"exe:c:\\users\\x\\spotify.exe","{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe":"","Esquecido.Id":"aumid:Loja.App!App"}}}'
$s7 = Read-Case $mapJson
Check 'persistência: o Get-NotchSettings lê o mapa (ids com !, {} e \, valor "")' @($s7.dock.notificacoesMapa.Count, $s7.dock.notificacoesMapa['5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'], ($s7.dock.notificacoesMapa[$PS_ID] -ceq ''), $s7.dock.notificacoesMapa['Esquecido.Id']) @(3, 'exe:c:\users\x\spotify.exe', $true, 'aumid:Loja.App!App')
Check 'persistência: o ConvertTo-UiDock não leva o mapa para a interface' (@((ConvertTo-UiDock $s7.dock).Keys | Sort-Object) -join ',') 'autoHide,browserTabs,date,edge,magnify,notifications,openApps,openFirst,reserve,reserveNeko,status,thumbnails,tray,trayMenu'
$s7 = Read-Case '{"dock":{"abertos":true}}'
Check 'persistência: config sem mapa deixa o dock com as mesmas 13 chaves (a borda entra no fim)' (@($s7.dock.Keys) -join ',') 'abertos,reservar,reservarNeko,status,data,miniaturas,notificacoes,abertosPrimeiro,bandeja,menuBandeja,abasNavegador,esconderBarra,borda'
$s7 = Read-Case '{"dock":{"notificacoesMapa":"lixo"}}'
Check 'persistência: mapa que não é objeto vira "sem mapa"' $s7.dock.Contains('notificacoesMapa') $false
$script:notchSettings = Read-Case $mapJson
$ui = ('{"type":"notchConfigSave","layout":"dock","variant":{"notch":"strip","dock":"full"},"hideTaskbar":{"notch":false,"dock":true},"dock":{"openApps":true,"reserve":true,"reserveNeko":false,"status":true,"date":true,"thumbnails":true,"notifications":true}}' | ConvertFrom-Json)
Save-NotchSettings $ui
$back = $script:savedSection
Check 'persistência: salvar os Ajustes pela interface (sem o mapa) MANTÉM o mapa no config.json' @(@($back.dock.notificacoesMapa.PSObject.Properties).Count, $back.dock.notificacoesMapa.'5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App') @(3, 'exe:c:\users\x\spotify.exe')
Check 'persistência: ida e volta pelo JSON com !, {}, \ e valor ""' @(($back.dock.notificacoesMapa.$PS_ID -ceq ''), $back.dock.notificacoesMapa.'Esquecido.Id') @($true, 'aumid:Loja.App!App')
$again = Read-Case (ConvertTo-NoteJson $script:notchSettings)
Check 'persistência: relendo o que foi gravado o mapa continua igual' (@($again.dock.notificacoesMapa.Keys) -join '|') (@($script:notchSettings.dock.notificacoesMapa.Keys) -join '|')
$script:notchSettings = Read-Case '{"dock":{"abertos":true}}'
Save-NotchSettings $ui
Check 'persistência: sem mapa salvo, salvar pela interface não cria a chave' ($script:savedSection.dock.PSObject.Properties.Name -notcontains 'notificacoesMapa') $true

if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
