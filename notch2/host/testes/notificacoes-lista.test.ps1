# Teste da lista de notificações dos Avisos (notification-feed.ps1 e notification-feed.cs): quando pode ler, ocultar/restaurar, montagem da mensagem,
# o parser do XML do toast, a leitura só leitura de um banco de TESTE (pasta temporária, em WAL) e a PRIVACIDADE: título e texto só na tela.
# Nunca abre o wpndatabase.db de verdade, nunca mostra toast (LOCALAPPDATA e a pasta de dados são trocados no powershell.exe filho).
# O texto sentinela ZQX-SENTINELA-91 entra no título, no texto, na atribuição e em payloads quebrados; depois do fluxo inteiro (com falhas forçadas)
# nenhum arquivo, log, variável do host nem a saída do teste pode ter esse texto (só a mensagem notifFeed, que vai para a tela).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\notificacoes-lista.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

$FEED_PS1 = Join-Path $HOST_DIR 'notification-feed.ps1'
$FEED_CS = Join-Path $HOST_DIR 'notification-feed.cs'
$NOTIF_PS1 = Join-Path $HOST_DIR 'notifications.ps1'
foreach ($b in (Import-HostFunctions $FEED_PS1 @('Get-NotificationFeedBlock', 'Test-NotificationFeedAllowed', 'ConvertFrom-NotificationHiddenText', 'ConvertTo-NotificationHiddenText', 'Set-NotificationHidden',
        'Resolve-NotificationFeedKey', 'ConvertTo-NotificationFeed', 'Get-NotificationFeedSig', 'New-NotificationFeedOff'))) { . $b }
foreach ($b in (Import-HostFunctions $NOTIF_PS1 @('ConvertTo-NotificationToken', 'Resolve-NotificationApp', 'Get-NotificationMapEntry'))) { . $b }
$NOTIF_GENERIC_EXE = @('app', 'client', 'desktop', 'host', 'setup', 'update', 'launcher', 'service', 'windows')
$NOTIF_FEED_ACTIONS = 'hide', 'restore'; $NOTIF_FEED_APP_MAX = 256
$SENTINEL = 'ZQX-SENTINELA' + '-91'

# ---------- 1. Quando a lista pode ser lida ----------
$on = @{ dock = @{ notificacoes = $true } }; $off = @{ dock = @{ notificacoes = $false } }
$cases = @(
    @('tudo certo', $on, $true, $false, $false, ''),
    @('ajuste desligado', $off, $true, $false, $false, 'off'),
    @('vigia parado', $on, $false, $false, $false, 'off'),
    @('Modo Jogo', $on, $true, $true, $false, 'game'),
    @('tela cheia', $on, $true, $false, $true, 'fullscreen'),
    @('Modo Jogo e tela cheia: o jogo vence', $on, $true, $true, $true, 'game'),
    @('Modo Jogo com o vigia parado: o jogo vence', $on, $false, $true, $false, 'game'),
    @('ajuste desligado vence o Modo Jogo', $off, $true, $true, $false, 'off'),
    @('sem configuração', $null, $true, $false, $false, 'off'),
    @('sem seção dock', @{}, $true, $false, $false, 'off'),
    @('notificacoes com lixo ("sim") não liga', @{ dock = @{ notificacoes = 'sim' } }, $true, $false, $false, 'off'),
    @('só miniaturas ligadas não basta', @{ dock = @{ miniaturas = $true } }, $true, $false, $false, 'off')
)
foreach ($c in $cases) {
    Check "bloqueio: $($c[0])" (Get-NotificationFeedBlock $c[1] $c[2] $c[3] $c[4]) $c[5]
    Check "permitido: $($c[0])" (Test-NotificationFeedAllowed $c[1] $c[2] $c[3] $c[4]) ($c[5] -eq '')
}
$offMsg = New-NotificationFeedOff 'game'
Check 'mensagem sem leitura: available falso, motivo, listas vazias' @($offMsg.type, $offMsg.available, $offMsg.reason, $offMsg.items.Count, $offMsg.apps.Count, $offMsg.truncated, $offMsg.hidden) @('notifFeed', $false, 'game', 0, 0, $false, 0)
Check 'mensagem sem leitura: o JSON leva "items":[] e "apps":[]' ((ConvertTo-Json $offMsg -Compress -Depth 5) -match '"items":\[\].*"apps":\[\]|"apps":\[\].*"items":\[\]') $true

# ---------- 2. Arquivo das ocultas (só números) ----------
Check 'ocultas/texto: lista normal' (@(ConvertFrom-NotificationHiddenText '[1,2,3]' 500) -join ',') '1,2,3'
Check 'ocultas/texto: vazio e sem arquivo' @((@(ConvertFrom-NotificationHiddenText '[]' 500)).Count, (@(ConvertFrom-NotificationHiddenText '' 500)).Count, (@(ConvertFrom-NotificationHiddenText $null 500)).Count) @(0, 0, 0)
Check 'ocultas/texto: espaços e quebra de linha no fim' (@(ConvertFrom-NotificationHiddenText "[ 1, 2 ,3 ]`r`n" 500) -join ',') '1,2,3'
Check 'ocultas/texto: repetidos saem' (@(ConvertFrom-NotificationHiddenText '[1,1,2,2,1]' 500) -join ',') '1,2'
Check 'ocultas/texto: respeita o máximo' (@(ConvertFrom-NotificationHiddenText '[1,2,3,4]' 2) -join ',') '1,2'
Check 'ocultas/texto: número com mais de 19 dígitos é ignorado' (@(ConvertFrom-NotificationHiddenText '[12345678901234567890,7]' 500) -join ',') '7'
foreach ($bad in @('texto', '[1,"a"]', '{"a":1}', '[-1]', '[1.5]', '[1,2]; DROP TABLE x', '[1,2', '1,2,3', '[[1]]', '["1"]')) {
    Check "ocultas/texto: lixo vale nenhuma ($bad)" (@(ConvertFrom-NotificationHiddenText $bad 500)).Count 0
}
Check 'ocultas/gravar: ordem por tamanho e valor' (ConvertTo-NotificationHiddenText @('10', '9', '100', '2')) '[2,9,10,100]'
Check 'ocultas/gravar: nenhuma, nulo e vazios' @((ConvertTo-NotificationHiddenText @()), (ConvertTo-NotificationHiddenText $null), (ConvertTo-NotificationHiddenText @('', $null))) @('[]', '[]', '[]')
Check 'ocultas/gravar: o que sai é lido de volta igual' (@(ConvertFrom-NotificationHiddenText (ConvertTo-NotificationHiddenText @('3', '12', '7')) 500) -join ',') '3,7,12'

# ---------- 3. Pedidos de ocultar e restaurar (validados contra a última leitura) ----------
$PEND = @{ '1' = 'A'; '2' = 'A'; '3' = 'B'; '100' = 'B' }
function Hid($hidden, $action, $ids, $app = '', $cap = 500, $batch = 100) {
    $x = Set-NotificationHidden $hidden $action $ids $app $PEND $cap $batch
    "$($x.ok)|$($x.reason)|" + ((@($x.hidden.Keys) | Sort-Object { [long]$_ }) -join ',')
}
$H0 = @{ '3' = $true }
Check 'ocultar/ids pendentes' (Hid @{} 'hide' @(1, 2)) 'True||1,2'
Check 'ocultar/ids somam com as já ocultas' (Hid $H0 'hide' @(1)) 'True||1,3'
Check 'ocultar/ids em texto' (Hid @{} 'hide' @('1', '100')) 'True||1,100'
Check 'ocultar/id que não está pendente: recusa tudo' (Hid $H0 'hide' @(7)) 'False|id|3'
Check 'ocultar/um inválido no meio recusa o pedido inteiro' (Hid $H0 'hide' @(1, 7, 2)) 'False|id|3'
Check 'ocultar/id que não é número' @((Hid $H0 'hide' @('abc')), (Hid $H0 'hide' @('1;2')), (Hid $H0 'hide' @('1 OR 1=1')), (Hid $H0 'hide' @('-1')), (Hid $H0 'hide' @('12345678901234567890'))) @('False|id|3', 'False|id|3', 'False|id|3', 'False|id|3', 'False|id|3')
Check 'ocultar/lista vazia' (Hid $H0 'hide' @()) 'False|ids|3'
Check 'ocultar/mais ids que o limite do pedido' (Hid $H0 'hide' @(1, 2, 3, 100) '' 500 3) 'False|ids|3'
Check 'ocultar/sem ids nem app' (Hid $H0 'hide' $null) 'False|ids|3'
Check 'ocultar/por app (todos os pendentes dele)' @((Hid @{} 'hide' $null 'A'), (Hid @{} 'hide' $null 'B')) @('True||1,2', 'True||3,100')
Check 'ocultar/app com outro caso, desconhecido, longo ou com controle' @((Hid $H0 'hide' $null 'a'), (Hid $H0 'hide' $null 'Z'), (Hid $H0 'hide' $null ('x' * 300)), (Hid $H0 'hide' $null ('A' + [char]1))) @('False|app|3', 'False|app|3', 'False|app|3', 'False|app|3')
Check 'ocultar/ação desconhecida (caso importa)' @((Hid $H0 'apagar' @(1)), (Hid $H0 'Hide' @(1)), (Hid $H0 '' @(1))) @('False|action|3', 'False|action|3', 'False|action|3')
Check 'ocultar/restaurar devolve todas' (Hid @{ '1' = $true; '2' = $true } 'restore' $null) 'True||'
Check 'ocultar/teto: passa do limite recusa (full)' (Hid @{ '1' = $true; '2' = $true } 'hide' @(3, 100) '' 3) 'False|full|1,2'
Check 'ocultar/teto: cabendo, passa; e as já ocultas não contam duas vezes' @((Hid @{ '1' = $true; '2' = $true } 'hide' @(3, 100) '' 4), (Hid @{ '1' = $true; '2' = $true } 'hide' @(1, 2, 3) '' 3)) @('True||1,2,3,100', 'True||1,2,3')
$orig = @{ '3' = $true }
$null = Set-NotificationHidden $orig 'hide' @(1) '' $PEND 500 100
Check 'ocultar/o mapa de origem não é alterado' @($orig.Count, $orig.ContainsKey('1')) @(1, $false)

# ---------- 4. Montagem da lista (função pura) ----------
function App($key, $name, $aumids = @(), $exes = @()) { @{ key = $key; name = $name; aumids = @($aumids); exes = @($exes) } }
$ZAPKEY = 'aumid:Zap.App!App'; $SPOTKEY = 'exe:c:\x\spotify.exe'
$DOCKAPPS = @((App $ZAPKEY 'Zap' @('Zap.App!App')), (App $SPOTKEY 'Spotify' @() @('c:\x\spotify.exe')))
$ITEMS = @(
    @{ id = '5'; app = 'Zap.App!App'; title = 'T5'; body = 'B5'; at = 1000 },
    @{ id = '4'; app = 'Outro.App'; title = ''; body = ''; at = $null },
    @{ id = '3'; app = 'Zap.App!App'; title = 'T3'; body = 'B3'; at = 0 },
    $null,
    @{ id = '2'; app = 'Outro.App'; title = 'T2'; body = ''; at = -5 },
    @{ id = '1'; app = 'Spotify.desktop.client'; title = 'T1'; body = 'B1'; at = 7 }
)
$NAMES = @{ 'Zap.App!App' = 'Zap'; 'Outro.App' = 'Outro do Iniciar'; 'Spotify.desktop.client' = '' }
$STARTS = @{ 'Outro.App' = 'st-outro' }
$f = ConvertTo-NotificationFeed $ITEMS @{ '3' = $true } $DOCKAPPS $null $NAMES $STARTS $true 1
Check 'lista: ocultos saem, a ordem do banco fica, item nulo é ignorado' (($f.items | ForEach-Object { $_.id }) -join ',') '5,4,2,1'
Check 'lista: apps na ordem do item mais novo, com a contagem dos visíveis' (($f.apps | ForEach-Object { "$($_.id):$($_.count)" }) -join '|') 'Zap.App!App:1|Outro.App:2|Spotify.desktop.client:1'
Check 'lista: hora vazia, zero e negativa viram nulo; a boa fica' (($f.items | ForEach-Object { if ($null -eq $_.at) { 'nulo' } else { $_.at } }) -join ',') '1000,nulo,nulo,7'
Check 'lista: chave do dock (AUMID igual), sem chave para o desconhecido e para o .exe do Spotify' (($f.apps | ForEach-Object { if ($_.key) { $_.key } else { '-' } }) -join '|') "$ZAPKEY|-|$SPOTKEY"
Check 'lista: nome (o do Iniciar quando existe) e app do Iniciar' @((($f.apps | ForEach-Object { $_.name }) -join '|'), (($f.apps | ForEach-Object { if ($_.startId) { $_.startId } else { '-' } }) -join '|')) @('Zap|Outro do Iniciar|', '-|st-outro|-')
Check 'lista: o ícone vem vazio (o host põe depois, com o Get-AppIconKey)' (@($f.apps | Where-Object { $null -ne $_.icon }).Count) 0
Check 'lista: truncado e total de ocultas passam' @($f.truncated, $f.hidden) @($true, 1)
$f2 = ConvertTo-NotificationFeed $ITEMS $null $DOCKAPPS @{ 'Outro.App' = $ZAPKEY; 'Zap.App!App' = ''; 'Spotify.desktop.client' = 'exe:c:\fora.exe' } $NAMES $STARTS $false 0
Check 'mapa manual: manda no dono; "" esquece; alvo fora do dock fica sem chave' (($f2.apps | ForEach-Object { if ($_.key) { $_.key } else { '-' } }) -join '|') "-|$ZAPKEY|-"
Check 'lista: sem hidden nulo e sem itens' @((ConvertTo-NotificationFeed @() @{} $DOCKAPPS $null @{} @{} $false 0).items.Count, (ConvertTo-NotificationFeed $null $null $DOCKAPPS $null @{} @{} $false 0).apps.Count) @(0, 0)
$emptyJson = ConvertTo-Json (@{ type = 'notifFeed'; available = $true; items = @($f2.items | Where-Object { $false }); apps = @() }) -Compress -Depth 5
Check 'lista: o JSON de lista vazia leva [] (não vira nulo)' ($emptyJson -match '"items":\[\]' -and $emptyJson -match '"apps":\[\]') $true
$sigA = Get-NotificationFeedSig @{ available = $true; reason = $null; truncated = $false; hidden = 0; items = @(@{ id = '5'; title = $SENTINEL; body = 'x' }); apps = @(@{ id = 'A'; name = 'N'; key = 'k'; startId = $null; icon = 'app:i'; count = 1 }) }
$sigB = Get-NotificationFeedSig @{ available = $true; reason = $null; truncated = $false; hidden = 0; items = @(@{ id = '5'; title = 'outro texto'; body = 'y' }); apps = @(@{ id = 'A'; name = 'N'; key = 'k'; startId = $null; icon = 'app:i'; count = 1 }) }
$sigC = Get-NotificationFeedSig @{ available = $true; reason = $null; truncated = $false; hidden = 0; items = @(@{ id = '6'; title = 'x'; body = 'x' }); apps = @(@{ id = 'A'; name = 'N'; key = 'k'; startId = $null; icon = 'app:i'; count = 1 }) }
Check 'assinatura: não leva título nem texto, muda com os ids' @(($sigA -notmatch 'ZQX'), ($sigA -ceq $sigB), ($sigA -cne $sigC)) @($true, $true, $true)

# ---------- 5. O C# real, o fluxo inteiro e a privacidade, num powershell.exe separado ----------
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-feed-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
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
            if (rc != 0) throw new Exception("exec (teste) rc=" + rc);
        }
        public static void Close(IntPtr db) { if (db != IntPtr.Zero) sqlite3_close_v2(db); }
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
$childTemplate = @'
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText('__HOST__\native.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\watchers.cs')) -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\system.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\apps.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\taskbar.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\monitors.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\dock.cs')) -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\region.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__HOST__\dock-thumbs.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('__TMP__\maker.cs'))
$TMP = '__TMP__'
$S = 'ZQX-SENTINELA' + '-91'
$dataDir = Join-Path $TMP 'data'
$null = New-Item -ItemType Directory -Force -Path $dataDir
$LOGFILE = Join-Path $dataDir 'host.log'
$script:msgs = New-Object System.Collections.Generic.List[object]
$script:boomSend = $false
$script:capOn = $true; $script:capDock = $true
# O log do teste vai para um arquivo (como o do host de verdade); o Send-ToUi guarda a mensagem só na memória do teste
function Write-NotchLog($m) { [IO.File]::AppendAllText($LOGFILE, [string]$m + "`n", (New-Object Text.UTF8Encoding($false))) }
function Send-ToUi($o) { if ($script:boomSend) { throw ('falha ao mandar ' + ($o | ConvertTo-Json -Depth 8 -Compress)) }; $script:msgs.Add($o) }
function Test-Capability([string]$n) { $script:capOn }
function Get-OneCapability([string]$n) { $script:capDock }
function Test-DockFrameHost([string]$exe) { $false }
$script:fakeIdx = @{ byAumid = @{ 'outro.app' = 'st-outro' }; aumidOf = @{}; exeOf = @{} }
function Get-DockStartIndex { $script:fakeIdx }
$script:startAppIds = @{ 'st-outro' = 'Outro do Iniciar' }
$script:dockApps = @(@{ key = 'aumid:Zap.App!App'; name = 'Zap'; windows = @() })
$script:dockIndex = @{}; $script:dockAumids = @{}
$script:dockOn = $false; $script:gameOn = $false; $script:fullscreen = $false; $script:uiReady = $true
$script:notchSettings = @{ dock = @{ notificacoes = $true } }
$win = [pscustomobject]@{ Dispatcher = [System.Windows.Threading.Dispatcher]::CurrentDispatcher }
$DATA = $dataDir
$script:zapWindows = @()
$script:focused = @(); $script:kbd = @(); $script:launched = @()
function Get-AppIconKey($p) { 'app:' + $p }
function Find-DockApp($k) { if ($k -eq 'aumid:Zap.App!App') { @{ icon = 'app:zap'; windows = @($script:zapWindows) } } else { $null } }
function Set-KeyboardMode($on, [switch]$NoRestore) { $script:kbd += ('' + $on + $NoRestore.IsPresent) }
function Set-DockWindowFocus($id) { $script:focused += [string]$id }
function Invoke-AppsAction($m) { $script:launched += ([string]$m.type + ':' + [string]$m.id) }
$root = Join-Path $TMP 'local'
$notifDir = Join-Path $root 'Microsoft\Windows\Notifications'
$null = New-Item -ItemType Directory -Force -Path $notifDir
$realLocal = $env:LOCALAPPDATA
$env:LOCALAPPDATA = $root
. '__HOST__\notifications.ps1'
. '__HOST__\notification-feed.ps1'
function Say([string]$k, $v) { Write-Output ($k + '=' + (([string]$v) -replace "[\r\n]+", '¶')) }
Say tipos ([bool]('Notch2.Notifications.Feed' -as [type]) -and [bool]('Notch2.Notifications.Db' -as [type]))
# depois de carregar: contador de aberturas do banco, vigia falso, nome do registro vazio (nada de ler o registro do usuário)
$script:opens = 0
function Get-NotificationsDbPath { $script:opens++; [Notch2.Notifications.Db]::DefaultPath() }
function Get-NotificationRegistryName([string]$id) { '' }
$realStop = ${function:Stop-NotificationWatch}
$script:watchStarts = 0; $script:watchStops = 0
function Start-NotificationWatch { $script:watchStarts++ }
function Stop-NotificationWatch { $script:watchStops++ }

function Hex([byte[]]$b) { "X'" + (($b | ForEach-Object { $_.ToString('x2') }) -join '') + "'" }
function Toast([string]$title, [string]$body, [string]$extra = '') { '<toast launch="x"><visual><binding template="ToastGeneric"><text>' + $title + '</text><text>' + $body + '</text>' + $extra + '</binding></visual></toast>' }
function P([string]$xml) { $r = [Notch2.Notifications.Feed]::Parse([Text.Encoding]::UTF8.GetBytes($xml)); $r[0] + '|' + $r[1] }
function PB($bytes) { $r = [Notch2.Notifications.Feed]::Parse($bytes); $r[0] + '|' + $r[1] }
function FileHash([string]$p) {
    if (-not (Test-Path $p)) { return 'ausente' }
    $fs = [IO.File]::Open($p, 'Open', 'Read', 'ReadWrite')
    try { $sha = [Security.Cryptography.SHA256]::Create(); [BitConverter]::ToString($sha.ComputeHash($fs)) } finally { $fs.Dispose() }
}

# ----- A. o parser do XML do toast -----
Say p_generico (P (Toast 'Maria' 'Oi, tudo bem?' '<text>Linha 3</text>'))
Say p_atribuicao (P (Toast 'Título' 'Corpo' ('<text placement="attribution">via ' + $S + '</text><image src="x"/>')))
Say p_template2 (P '<toast><visual><binding template="ToastText02"><text id="1">Titulo</text><text id="2">Corpo</text></binding></visual></toast>')
Say p_dois_bindings (P '<toast><visual><binding template="ToastText01"><text>Velho</text></binding><binding template="ToastGeneric"><text>Novo</text></binding></visual></toast>')
Say p_grupo (P '<toast><visual><binding template="ToastGeneric"><group><subgroup><text>T</text></subgroup><subgroup><text>B</text></subgroup></group></binding></visual></toast>')
Say p_marcadores (P (Toast '{0}' 'Real' '<text>{nome}</text>'))
Say p_vazios (P (Toast '' '   ' '<text>Só este</text>'))
Say p_cinco (P (Toast 'a' 'b' '<text>c</text><text>d</text><text>e</text>'))
$long = [Notch2.Notifications.Feed]::Parse([Text.Encoding]::UTF8.GetBytes((Toast ('x' * 200) ('y' * 800))))
Say p_cortes ($long[0].Length.ToString() + '/' + $long[1].Length)
$emoji = [char]::ConvertFromUtf32(0x1F600)
$sur = [Notch2.Notifications.Feed]::Parse([Text.Encoding]::UTF8.GetBytes((Toast (('a' * 119) + $emoji + 'b') 'x')))
Say p_par_substituto ($sur[0].Length.ToString() + '/' + [char]::IsHighSurrogate($sur[0][$sur[0].Length - 1]))
Say p_controle (P '<toast><visual><binding template="ToastGeneric"><text>a&#10;b&#9;c</text></binding></visual></toast>')
Say p_unicode_quebra (P (Toast ('a' + [char]0x2028 + 'b') ('c' + [char]0x85 + 'd')))
Say p_cdata (P '<toast><visual><binding template="ToastGeneric"><text><![CDATA[x < y]]></text></binding></visual></toast>')
Say p_acentos (P (Toast ('Açaí ñ 日本語 ' + $emoji) 'ok'))
Say p_quebrado (P ('<toast><visual><binding><text>' + $S + ' sem fechar'))
Say p_lixo (P 'isto não é xml')
Say p_nulo ((PB $null) + '/' + (PB (New-Object byte[] 0)) + '/' + (PB ([byte[]](0, 1, 2, 255))))
$decoy = Join-Path $TMP 'xxe.txt'
[IO.File]::WriteAllText($decoy, 'XXE-DECOY-77')
$xxeXml = '<?xml version="1.0"?><!DOCTYPE t [<!ENTITY x SYSTEM "file:///' + ($decoy -replace '\\', '/') + '">]><toast><visual><binding template="ToastGeneric"><text>&x;</text></binding></visual></toast>'
$xxe = P $xxeXml
Say p_xxe (($xxe -ceq '|').ToString() + '/' + ($xxe -match 'XXE-DECOY').ToString())
Say p_dtd_interno (P '<!DOCTYPE t [<!ENTITY a "bomba">]><toast><visual><binding template="ToastGeneric"><text>&a;</text></binding></visual></toast>')
$base = Toast 'T' 'B'
$u8 = [Text.Encoding]::UTF8
$at32k = $base + (' ' * (32768 - $u8.GetByteCount($base)))
Say p_limite_32k ((PB $u8.GetBytes($at32k)) + '/' + (PB $u8.GetBytes($at32k + ' ')))
Say p_grande (PB $u8.GetBytes((Toast ('x' * 40000) 'b')))
$txt = Toast 'Título' 'Corpo'
$bom16 = [byte[]](0xFF, 0xFE) + [Text.Encoding]::Unicode.GetBytes($txt)
$bom8 = [byte[]](0xEF, 0xBB, 0xBF) + $u8.GetBytes($txt)
Say p_codificacoes ((PB $bom16) + '/' + (PB ([Text.Encoding]::Unicode.GetBytes($txt))) + '/' + (PB $bom8) + '/' + (PB ([Text.Encoding]::BigEndianUnicode.GetBytes($txt))))
Say p_nul_no_fim (PB $u8.GetBytes($base + [char]0))
$bad8 = $u8.GetBytes((Toast 'Ab' 'x')); $bad8[($bad8.Length - ('</text></binding></visual></toast>').Length - 1)] = 0xFF
Say p_utf8_invalido (([Notch2.Notifications.Feed]::Parse($bad8))[1].Length -ge 1)

# ----- B. banco de teste: leitura, ordem, limite, só toast e banco intacto -----
$dbPath = Join-Path $notifDir 'wpndatabase.db'
$w = [NotifTest.Maker]::CreateWpn($dbPath)
[NotifTest.Maker]::Exec($w, "INSERT INTO NotificationHandler (RecordId, PrimaryId, HandlerType) VALUES (1, 'Zap.App!App', 'app:immersive'), (2, 'Spotify.desktop.client', 'app:desktop'), (3, 'Outro.App', 'app:desktop')")
function Add-T([long]$id, [int]$handler, [byte[]]$payload, [long]$ft, [string]$type = 'toast') {
    [NotifTest.Maker]::Exec($w, ('INSERT INTO Notification (Id, HandlerId, Type, Payload, ArrivalTime) VALUES (' + $id + ',' + $handler + ",'" + $type + "'," + (Hex $payload) + ',' + $ft + ')'))
}
$ftKnown = ([DateTime]::SpecifyKind([DateTime]'2026-12-01T12:00:00', 'Utc')).ToFileTimeUtc()
$msKnown = (New-Object DateTimeOffset -ArgumentList 2026, 12, 1, 12, 0, 0, ([TimeSpan]::Zero)).ToUnixTimeMilliseconds()
foreach ($i in 1..110) {
    $ft = [DateTime]::UtcNow.AddMinutes(-300 + $i).ToFileTimeUtc()
    if ($i -eq 110) { $ft = $ftKnown }
    Add-T $i 1 $u8.GetBytes((Toast ('Zap T' + $i) ('corpo ' + $i))) $ft
}
Add-T 111 2 $u8.GetBytes((Toast ($S + ' título') ('linha 2 ' + $S) ('<text placement="attribution">atr ' + $S + '</text>'))) ([DateTime]::UtcNow.AddMinutes(-2).ToFileTimeUtc())
Add-T 112 3 $u8.GetBytes(('<toast><visual><binding template="ToastGeneric"><text>' + $S + ' quebrado')) ([DateTime]::UtcNow.AddMinutes(-1).ToFileTimeUtc())
Add-T 113 2 $u8.GetBytes(('<!DOCTYPE t [<!ENTITY x "' + $S + '">]><toast><visual><binding template="ToastGeneric"><text>&x;</text></binding></visual></toast>')) ([DateTime]::UtcNow.AddSeconds(-30).ToFileTimeUtc())
Add-T 114 1 $u8.GetBytes((Toast 'Zap T114' 'corpo 114')) 0
Add-T 200 1 $u8.GetBytes((Toast ($S + ' tile') 'x')) $ftKnown 'tile'
Add-T 201 1 $u8.GetBytes((Toast ($S + ' badge') 'x')) $ftKnown 'badge'
$h0 = (FileHash $dbPath) + (FileHash ($dbPath + '-wal'))
$read = [Notch2.Notifications.Feed]::Read($dbPath, 100)
$ids = @($read.Items | ForEach-Object { $_.Id })
Say r_100 ($read.Items.Count.ToString() + '/' + $read.Truncated + '/' + $ids[0] + '/' + $ids[-1])
Say r_ordem (($ids -join ',') -eq ((@($ids | Sort-Object -Descending)) -join ','))
Say r_so_toast (@($ids | Where-Object { $_ -ge 200 }).Count)
$i110 = @($read.Items | Where-Object { $_.Id -eq 110 })[0]; $i114 = @($read.Items | Where-Object { $_.Id -eq 114 })[0]
Say r_texto ($i110.Title + '/' + $i110.Body + '/' + $i110.App)
Say r_hora (($i110.AtMs -eq $msKnown).ToString() + '/' + $i114.AtMs)
Say r_199 ((([Notch2.Notifications.Feed]::Read($dbPath, 1000)).Items.Count).ToString() + '/' + (([Notch2.Notifications.Feed]::Read($dbPath, 1000)).Truncated))
$r114 = [Notch2.Notifications.Feed]::Read($dbPath, 114); $r113 = [Notch2.Notifications.Feed]::Read($dbPath, 113)
Say r_fronteira ($r114.Items.Count.ToString() + '/' + $r114.Truncated + '/' + $r113.Items.Count + '/' + $r113.Truncated)
Say r_minimo (([Notch2.Notifications.Feed]::Read($dbPath, 0)).Items.Count)
$h1 = (FileHash $dbPath) + (FileHash ($dbPath + '-wal'))
Say r_banco_intacto ($h0 -ceq $h1)
Say ft_limites ([Notch2.Notifications.Feed]::FileTimeToMs(0).ToString() + '/' + [Notch2.Notifications.Feed]::FileTimeToMs(1).ToString() + '/' + [Notch2.Notifications.Feed]::FileTimeToMs([long]::MaxValue).ToString() + '/' + ([Notch2.Notifications.Feed]::FileTimeToMs($ftKnown) -eq $msKnown))

# ----- C. esquema e capacidade -----
Say e_ok ('[' + [Notch2.Notifications.Feed]::CheckSchema($dbPath) + ']')
Say e_sem_arquivo ([Notch2.Notifications.Feed]::CheckSchema((Join-Path $TMP 'nao-existe.db')))
foreach ($def in @(@('payload', 'CREATE TABLE Notification (Id INTEGER, HandlerId INTEGER, Type TEXT, ArrivalTime INTEGER)'), @('hora', 'CREATE TABLE Notification (Id INTEGER, HandlerId INTEGER, Type TEXT, Payload BLOB)'), @('tabela', 'CREATE TABLE Outra (x INTEGER)'))) {
    $p = Join-Path $TMP ('esq-' + $def[0] + '.db')
    $b = [NotifTest.Maker]::OpenWrite($p); [NotifTest.Maker]::Exec($b, $def[1]); [NotifTest.Maker]::Close($b)
    Say ('e_' + $def[0]) ([Notch2.Notifications.Feed]::CheckSchema($p))
}
$garbage = Join-Path $TMP 'lixo.db'
[IO.File]::WriteAllText($garbage, ('isto não é um banco de dados ' * 40))
Say e_lixo (-not [string]::IsNullOrEmpty([Notch2.Notifications.Feed]::CheckSchema($garbage)))
$script:capDock = $true
Say c_ok (Test-NotificationFeedAvailable)
$script:capDock = $false
Say c_sem_selo (Test-NotificationFeedAvailable)
$script:capDock = $true
$badRoot = Join-Path $TMP 'badroot'
$null = New-Item -ItemType Directory -Force -Path (Join-Path $badRoot 'Microsoft\Windows\Notifications')
Copy-Item (Join-Path $TMP 'esq-payload.db') (Join-Path $badRoot 'Microsoft\Windows\Notifications\wpndatabase.db')
$env:LOCALAPPDATA = $badRoot
Say c_esquema_errado (Test-NotificationFeedAvailable)
Remove-Item (Join-Path $badRoot 'Microsoft\Windows\Notifications\wpndatabase.db') -Force
Say c_sem_banco (Test-NotificationFeedAvailable)
$env:LOCALAPPDATA = $root
Say c_log (@([IO.File]::ReadAllLines($LOGFILE) | Where-Object { $_ -like 'Notificações: o banco não tem as colunas da lista*' }).Count)

# ----- D. o fluxo inteiro: ligar, ler, ocultar, restaurar, limpar na Central, bloqueios -----
function Feeds { ,@($script:msgs | Where-Object { $_.type -eq 'notifFeed' }) }   # a vírgula evita que a lista de uma mensagem só vire a própria mensagem
function Badges { ,@($script:msgs | Where-Object { $_.type -eq 'dockBadges' }) }
function Flat($h) { (@($h.Keys | Sort-Object) | ForEach-Object { "$_=$($h[$_])" }) -join ';' }
function Msg($type, $props) { $o = New-Object psobject -Property @{ type = $type }; foreach ($k in $props.Keys) { $o | Add-Member NoteProperty $k $props[$k] }; $o }
function HiddenFile { $f = Join-Path $dataDir 'notificacoes-ocultas.json'; if (Test-Path $f) { [IO.File]::ReadAllText($f) } else { 'sem arquivo' } }
function LogCount([string]$like) { $f = $LOGFILE; if (-not (Test-Path $f)) { return 0 }; @([IO.File]::ReadAllLines($f) | Where-Object { $_ -like $like }).Count }

$script:notifOn = $true
$script:opens = 0
Update-NotificationFeed
Say d0_desligada ((Feeds).Count.ToString() + '/' + $script:opens)
Set-NotificationFeedWatch $true
$f = (Feeds)[-1]
Say d1_estado ((Feeds).Count.ToString() + '/' + $f.available + '/' + $f.items.Count + '/' + $f.truncated + '/' + $f.hidden + '/' + $f.items[0].id + '/' + $script:notifFeedOn + '/' + $script:watchStarts)
Say d1_apps (($f.apps | ForEach-Object { $_.id + ':' + $_.count }) -join '|')
Say d1_chaves (($f.apps | ForEach-Object { if ($_.key) { $_.key } else { '-' } }) -join '|')
Say d1_icones (($f.apps | ForEach-Object { if ($_.icon) { $_.icon } else { '-' } }) -join '|')
Say d1_nomes (($f.apps | ForEach-Object { if ($_.name) { $_.name } else { '-' } }) -join '|')
Say d1_iniciar (($f.apps | ForEach-Object { if ($_.startId) { $_.startId } else { '-' } }) -join '|')
$t111 = @($f.items | Where-Object { $_.id -eq '111' })[0]
Say d1_texto_na_tela (($t111.title -ceq ($S + ' título')).ToString() + '/' + ($t111.body -ceq ('linha 2 ' + $S)).ToString())
Say d1_payload_ruim ((@($f.items | Where-Object { $_.id -eq '112' })[0].title) + '|' + (@($f.items | Where-Object { $_.id -eq '113' })[0].title) + '|' + (@($f.items | Where-Object { $_.id -eq '113' })[0].body))
$t110 = @($f.items | Where-Object { $_.id -eq '110' })[0]; $t114 = @($f.items | Where-Object { $_.id -eq '114' })[0]
Say d1_hora (($t110.at -eq $msKnown).ToString() + '/' + ([Math]::Abs($t114.at - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) -lt 120000).ToString())
$json = ConvertTo-Json $f -Depth 6 -Compress
Say d1_json (($json -match '"items":\[\{') -and ($json -match '"apps":\[\{') -and ($json -match '"type":"notifFeed"'))
Update-NotificationFeed
Say d2_igual_nao_repete ((Feeds).Count)
Update-NotificationFeed -Force
Say d2_force_repete ((Feeds).Count.ToString() + '/' + ((Feeds)[-1].items[0].at -eq $f.items[0].at))

# ocultar por ids: a lista e o selo do dock perdem os ocultos, o arquivo só tem números
$script:dockOn = $true
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'hide'; ids = @(114, 113) })
$f = (Feeds)[-1]
Say d4_lista ($f.items.Count.ToString() + '/' + $f.hidden + '/' + (@($f.items | Where-Object { $_.id -in '114', '113' }).Count) + '/' + (($f.apps | ForEach-Object { $_.id + ':' + $_.count }) -join '|'))
Say d4_arquivo (HiddenFile)
Say d4_selo (Flat (Badges)[-1].counts)
Say d4_log ((@([IO.File]::ReadAllLines($LOGFILE) | Where-Object { $_ -like 'Notificações: * ocultas' }))[-1])

# pedidos recusados: nada muda, a interface recebe a lista de agora
$before = (Feeds).Count
$bad = @(
    @{ action = 'hide'; ids = @(999) }, @{ action = 'hide'; ids = @('abc') }, @{ action = 'hide'; ids = @() }, @{ action = 'hide'; ids = @(1..101) },
    @{ action = 'apagar'; ids = @(1) }, @{ action = 'hide'; app = 'Nada' }, @{ action = 'hide' }, @{ action = 'hide'; ids = @('1 OR 1=1') }
)
foreach ($b in $bad) { Invoke-NotificationFeedAction (Msg 'notifHide' $b) }
Say d5_recusas ((LogCount 'Notificações: pedido de ocultar recusado').ToString() + '/' + ((Feeds).Count - $before) + '/' + (HiddenFile) + '/' + (Feeds)[-1].items.Count)

# ocultar por app (todos os pendentes dele) e depois por um app grande
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'hide'; app = 'Outro.App' })
$f = (Feeds)[-1]
Say d6_app_pequeno ((HiddenFile) + '/' + $f.items.Count + '/' + $f.hidden + '/' + (($f.apps | ForEach-Object { $_.id + ':' + $_.count }) -join '|'))
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'hide'; app = 'Zap.App!App' })
$f = (Feeds)[-1]
$file = HiddenFile
Say d6_app_grande (([regex]::Matches($file, '\d+')).Count.ToString() + '/' + ($file -match '^\[[\d,\s]*\]$') + '/' + $f.items.Count + '/' + $f.hidden + '/' + (($f.apps | ForEach-Object { $_.id + ':' + $_.count }) -join '|'))
Say d6_selo (Flat (Badges)[-1].counts)

# restaurar
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'restore' })
$f = (Feeds)[-1]
Say d7_restaurar ((HiddenFile) + '/' + $f.items.Count + '/' + $f.hidden + '/' + (Flat (Badges)[-1].counts))

# limpou na Central: o id some do arquivo na leitura seguinte
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'hide'; ids = @(114, 1) })
Say d8_antes (HiddenFile)
[NotifTest.Maker]::Exec($w, 'DELETE FROM Notification WHERE Id = 114')
Update-NotificationBadges
$f = (Feeds)[-1]
Say d8_depois ((HiddenFile) + '/' + $f.hidden + '/' + $f.items[0].id)
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'restore' })
Say d8_apagou_arquivo (HiddenFile)

# bloqueios: o banco nem abre
$script:dockOn = $false
foreach ($case in @(
    @('jogo', { $script:gameOn = $true }, { $script:gameOn = $false }),
    @('tela cheia', { $script:fullscreen = $true }, { $script:fullscreen = $false }),
    @('ajuste desligado', { $script:notchSettings = @{ dock = @{ notificacoes = $false } } }, { $script:notchSettings = @{ dock = @{ notificacoes = $true } } }),
    @('sem configuracao', { $script:notchSettings = $null }, { $script:notchSettings = @{ dock = @{ notificacoes = $true } } }),
    @('vigia parado', { $script:notifOn = $false }, { $script:notifOn = $true }))) {
    $opens0 = $script:opens
    & $case[1]
    Update-NotificationFeed -Force
    $f = (Feeds)[-1]
    Say ('d9_' + ($case[0] -replace ' ', '_')) ($f.available.ToString() + '/' + $f.reason + '/' + $f.items.Count + '/' + ($script:opens - $opens0) + '/' + $script:notifFeedPending.Count)
    Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'hide'; ids = @(1) })
    & $case[2]
}
Say d9_ocultar_bloqueado ((LogCount 'Notificações: pedido de ocultar recusado').ToString() + '/' + (HiddenFile))
Update-NotificationFeed -Force
Say d9_volta ((Feeds)[-1].available.ToString() + '/' + (Feeds)[-1].items.Count)

# interface caiu, seção saiu da tela, capacidade falsa
$stops0 = $script:watchStops
$script:uiReady = $false
Update-NotificationFeed
Say d10_ui_caiu ($script:notifFeedOn.ToString() + '/' + ($script:watchStops - $stops0) + '/' + $script:notifFeedPending.Count)
$script:uiReady = $true
$n0 = (Feeds).Count
Update-NotificationFeed -Force
Say d10_parada_nao_manda ((Feeds).Count - $n0)
Invoke-NotificationFeedAction (Msg 'notifFeedWatch' @{ on = $true })
Say d10_liga_pela_mensagem ($script:notifFeedOn.ToString() + '/' + ((Feeds).Count - $n0))
Invoke-NotificationFeedAction (Msg 'notifFeedWatch' @{ on = $false })
Say d10_desliga_pela_mensagem ($script:notifFeedOn.ToString() + '/' + ($script:watchStops - $stops0))
$script:capOn = $false
Invoke-NotificationFeedAction (Msg 'notifFeedWatch' @{ on = $true })
Say d10_sem_capacidade $script:notifFeedOn
$script:capOn = $true
$script:notifOn = $true; $script:notifFeedOn = $true; & $realStop
Say d11_stop_com_lista ($script:notifOn)
$script:notifFeedOn = $false; & $realStop
Say d11_stop_sem_lista ($script:notifOn)
$script:notifOn = $true

# abrir o app dono da notificação (só app que o banco devolveu na última leitura)
Set-NotificationFeedWatch $true
$script:zapWindows = @(@{ id = 77 }, @{ id = 78 })
Invoke-NotificationFeedAction (Msg 'notifOpen' @{ app = 'Zap.App!App' })
Say d12_com_janela (($script:focused -join ',') + '/' + ($script:kbd -join ',') + '/' + $script:launched.Count)
$script:zapWindows = @()
Invoke-NotificationFeedAction (Msg 'notifOpen' @{ app = 'Zap.App!App' })
Say d12_sem_janela_nem_iniciar (($script:focused -join ',') + '/' + $script:launched.Count)
Invoke-NotificationFeedAction (Msg 'notifOpen' @{ app = 'Outro.App' })
Say d12_abre_pelo_iniciar ($script:launched -join ',')
foreach ($a in @('Nada.App', 'zap.app!app', ('x' * 300), ('Outro.App' + [char]1), '')) { Invoke-NotificationFeedAction (Msg 'notifOpen' @{ app = $a }) }
Say d12_recusados (($script:focused -join ',') + '/' + ($script:launched -join ','))

# falhas forçadas: a exceção traz o texto (com a sentinela) e mesmo assim nada vai para o log
$n0 = (Feeds).Count
$script:boomSend = $true; $script:notifFeedSig = ''
Update-NotificationFeed -Force
Update-NotificationFeed -Force
$script:boomSend = $false
Say d13_envio_falho ((LogCount 'Notificações: falhou ao ler a lista do banco').ToString() + '/' + ((Feeds).Count - $n0))
Update-NotificationFeed -Force
Say d13_reenvia ((Feeds).Count - $n0)
$corrupt = Join-Path $TMP 'corrupt'
$null = New-Item -ItemType Directory -Force -Path (Join-Path $corrupt 'Microsoft\Windows\Notifications')
[IO.File]::WriteAllText((Join-Path $corrupt 'Microsoft\Windows\Notifications\wpndatabase.db'), ($S + ' ' + ('isto não é um banco ' * 100)))
$env:LOCALAPPDATA = $corrupt
$script:notifFeedSig = ''
Update-NotificationFeed -Force
$f = (Feeds)[-1]
Say d13_banco_corrompido ($f.available.ToString() + '/' + $f.reason + '/' + $f.items.Count)
$env:LOCALAPPDATA = (Join-Path $TMP 'sem-banco')
$script:notifFeedSig = ''
Update-NotificationFeed -Force
$f = (Feeds)[-1]
Say d13_sem_banco ($f.available.ToString() + '/' + $f.reason)
$env:LOCALAPPDATA = $root
Update-NotificationFeed -Force
Say d13_volta ((Feeds)[-1].available.ToString() + '/' + (Feeds)[-1].items.Count)

# ----- E. varredura de privacidade (com um arquivo de ocultas existente) -----
Invoke-NotificationFeedAction (Msg 'notifHide' @{ action = 'hide'; ids = @(112, 111) })
Say z_arquivo_final (HiddenFile)
$skip = @('\local\Microsoft\Windows\Notifications\', '\corrupt\', '\xxe.txt', '\child.ps1', '\maker.cs', '\lixo.db', '\esq-', '\badroot\')
$scanned = @(Get-ChildItem $TMP -Recurse -File | Where-Object { $p = $_.FullName; -not @($skip | Where-Object { $p -like ('*' + $_ + '*') }).Count })
$needles = @($S, 'Zap T', 'corpo ', 'linha 2')
$hits = 0
foreach ($file in $scanned) {
    $bytes = [IO.File]::ReadAllBytes($file.FullName)
    $latin = [Text.Encoding]::GetEncoding(28591).GetString($bytes)
    $utf16 = [Text.Encoding]::Unicode.GetString($bytes)
    foreach ($n in $needles) { if ($latin.Contains($n) -or $utf16.Contains($n)) { $hits++ } }
}
Say z_arquivos (($scanned | ForEach-Object { $_.FullName.Substring($TMP.Length + 1) } | Sort-Object) -join ',')
Say z_ocorrencias_em_arquivos $hits
$allowed = '^Notificações: (\d+ apps com pendentes, \d+ casaram com o dock|\d+ ocultas|pedido de ocultar recusado|falhou ao ler a lista do banco|o banco não tem as colunas da lista; lista dos Avisos desligada)$'
$logLines = @([IO.File]::ReadAllLines($LOGFILE))
Say z_log_linhas ($logLines.Count -gt 5)
Say z_log_fora_do_padrao (@($logLines | Where-Object { $_ -notmatch $allowed }).Count)
$leaks = @(Get-Variable | Where-Object { $_.Name -like 'notif*' -and ($_.Value -is [string] -or $_.Value -is [array] -or $_.Value -is [Collections.IDictionary]) } | Where-Object {
    try { $text = ConvertTo-Json $_.Value -Depth 4 -Compress } catch { $text = [string]$_.Value }
    $text -match 'ZQX|Zap T|corpo |linha 2'
} | ForEach-Object { $_.Name })
Say z_variaveis_com_texto ($leaks -join ',')
$tmpLeft = @(Get-ChildItem $dataDir -Filter '*.tmp').Count
Say z_tmp_sobrando $tmpLeft
$env:LOCALAPPDATA = $realLocal
[NotifTest.Maker]::Close($w)
Say fim ok
'@
$child = $childTemplate.Replace('__HOST__', $HOST_DIR).Replace('__TMP__', $TMP)
$childFile = Join-Path $TMP 'child.ps1'
[IO.File]::WriteAllText($childFile, $child, (New-Object Text.UTF8Encoding($true)))
$ErrorActionPreference = 'Continue'
try {
    $out = & "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $childFile 2>&1 | ForEach-Object { [string]$_ }
} finally { $ErrorActionPreference = 'Stop' }
$res = @{}
foreach ($line in $out) { if ($line -match '^([A-Za-z0-9_]+)=(.*)$') { $res[$Matches[1]] = $Matches[2] } else { Write-Host "      (saída) $line" } }
$outText = $out -join "`n"

Check 'C#: os tipos Feed e Db compilaram ao carregar notification-feed.ps1 e notifications.ps1' $res.tipos 'True'
# parser
Check 'parser: ToastGeneric (título, texto, terceira linha)' $res.p_generico 'Maria|Oi, tudo bem?¶Linha 3'
Check 'parser: texto de atribuição e imagem ficam de fora' $res.p_atribuicao 'Título|Corpo'
Check 'parser: modelo antigo ToastText02' $res.p_template2 'Titulo|Corpo'
Check 'parser: com dois bindings vale o ToastGeneric' $res.p_dois_bindings 'Novo|'
Check 'parser: group/subgroup (texto em descendentes)' $res.p_grupo 'T|B'
Check 'parser: marcadores {0} e {nome} são pulados' $res.p_marcadores 'Real|'
Check 'parser: textos vazios ou só espaços são pulados' $res.p_vazios 'Só este|'
Check 'parser: no máximo 4 textos' $res.p_cinco 'a|b¶c¶d'
Check 'parser: título cortado em 120 e texto em 500' $res.p_cortes '120/500'
Check 'parser: o corte não parte um par substituto no meio' $res.p_par_substituto '119/False'
Check 'parser: tab e quebra de linha viram espaço' $res.p_controle 'a b c|'
Check 'parser: U+2028 vira espaço e U+0085 (controle) some' $res.p_unicode_quebra 'a b|cd'
Check 'parser: CDATA' $res.p_cdata 'x < y|'
Check 'parser: acentos, CJK e emoji passam inteiros' $res.p_acentos ('Açaí ñ 日本語 ' + [char]::ConvertFromUtf32(0x1F600) + '|ok')
Check 'parser: XML quebrado devolve vazio (sem lançar)' $res.p_quebrado '|'
Check 'parser: texto que não é XML devolve vazio' $res.p_lixo '|'
Check 'parser: nulo, vazio e bytes soltos devolvem vazio' $res.p_nulo '|/|/|'
Check 'parser: DOCTYPE com entidade de arquivo (XXE) é recusado e o arquivo não vaza' $res.p_xxe 'True/False'
Check 'parser: DOCTYPE com entidade interna também é recusado' $res.p_dtd_interno '|'
Check 'parser: 32 KB exatos passam, 32 KB + 1 não' $res.p_limite_32k 'T|B/|'
Check 'parser: payload grande demais devolve vazio' $res.p_grande '|'
Check 'parser: UTF-16 com e sem BOM, UTF-8 com BOM, UTF-16 BE' $res.p_codificacoes 'Título|Corpo/Título|Corpo/Título|Corpo/Título|Corpo'
Check 'parser: NUL no fim do payload' $res.p_nul_no_fim 'T|B'
Check 'parser: byte inválido de UTF-8 não lança' $res.p_utf8_invalido 'True'
# leitura
Check 'leitura: 100 itens, truncado, do mais novo (114) ao mais velho (15)' $res.r_100 '100/True/114/15'
Check 'leitura: ordem decrescente de Notification.Id' $res.r_ordem 'True'
Check 'leitura: tile e badge (com texto) nunca entram' $res.r_so_toast '0'
Check 'leitura: título, texto e id do app em UTF-8' $res.r_texto 'Zap T110/corpo 110/Zap.App!App'
Check 'leitura: hora do FILETIME em ms; hora zero vira 0 (o host usa a hora em que viu)' $res.r_hora 'True/0'
Check 'leitura: pedir 1000 vale no máximo 500 e traz os 114 toasts, sem truncar' $res.r_199 '114/False'
Check 'leitura: fronteira do truncamento (114 cabem; 113 truncam)' $res.r_fronteira '114/False/113/True'
Check 'leitura: o limite mínimo é 1' $res.r_minimo '1'
Check 'leitura: o banco (arquivo e -wal) fica byte a byte igual depois das leituras' $res.r_banco_intacto 'True'
Check 'FILETIME: 0, 1 e o valor máximo viram 0; valor bom confere' $res.ft_limites '0/0/0/True'
# esquema e capacidade
Check 'esquema: banco de teste confere' $res.e_ok '[]'
Check 'esquema: arquivo inexistente' $res.e_sem_arquivo 'banco de notificações não encontrado'
Check 'esquema: sem Payload, sem ArrivalTime, sem a tabela, arquivo que não é banco' @($res.e_payload, $res.e_hora, $res.e_tabela, $res.e_lixo) @('esquema: Notification sem a coluna Payload', 'esquema: Notification sem a coluna ArrivalTime', 'esquema: tabela Notification não existe', 'True')
Check 'capacidade notifList: verdadeira com selo + esquema; falsa sem o selo, com esquema errado e sem banco' @($res.c_ok, $res.c_sem_selo, $res.c_esquema_errado, $res.c_sem_banco) @('True', 'False', 'False', 'False')
Check 'capacidade notifList: o esquema errado e o banco ausente registram uma linha de log cada, fixa' $res.c_log '2'
# fluxo
Check 'fluxo: lista desligada não abre o banco nem manda nada' $res.d0_desligada '0/0'
Check 'fluxo: ligar manda a lista (100 itens, truncada, 0 ocultas, mais novo 114) e liga o vigia' $res.d1_estado '1/True/100/True/0/114/True/1'
Check 'fluxo: apps na ordem do item mais novo, com a contagem dos 100 lidos' $res.d1_apps 'Zap.App!App:97|Spotify.desktop.client:2|Outro.App:1'
Check 'fluxo: chave do dock só para o app que está no dock' $res.d1_chaves 'aumid:Zap.App!App|-|-'
Check 'fluxo: ícone do dock, nenhum para o desconhecido, o do Iniciar para o Outro' $res.d1_icones 'app:zap|-|app:shell:AppsFolder\st-outro'
Check 'fluxo: nome do Iniciar quando existe' $res.d1_nomes '-|-|Outro do Iniciar'
Check 'fluxo: app do Iniciar só para quem tem' $res.d1_iniciar '-|-|st-outro'
Check 'fluxo: título e texto chegam na mensagem da tela (a atribuição fica de fora)' $res.d1_texto_na_tela 'True/True'
Check 'fluxo: payload quebrado ou com DOCTYPE vira item sem texto' $res.d1_payload_ruim '||'
Check 'fluxo: hora do banco, e a hora em que o host viu quando o banco não tem' $res.d1_hora 'True/True'
Check 'fluxo: a mensagem vira JSON com items e apps como listas' $res.d1_json 'True'
Check 'fluxo: leitura igual não repete a mensagem' $res.d2_igual_nao_repete '1'
Check 'fluxo: -Force repete e a hora do item sem hora do banco é a mesma' $res.d2_force_repete '2/True'
Check 'ocultar: a lista perde os ocultos (98 itens, 2 ocultas) e os apps se recontam (ordem pelo item mais novo que sobrou)' $res.d4_lista '98/2/0/Outro.App:1|Spotify.desktop.client:1|Zap.App!App:96'
Check 'ocultar: o arquivo tem só os números' $res.d4_arquivo '[113,114]'
Check 'ocultar: o selo do dock desconta as ocultas (110 do Zap; 114 estava oculta)' $res.d4_selo 'aumid:Zap.App!App=110'
Check 'ocultar: log só com o número' $res.d4_log 'Notificações: 2 ocultas'
Check 'recusa: 8 pedidos ruins = 8 linhas de log fixas, 8 listas reenviadas, arquivo igual, lista igual' $res.d5_recusas '8/8/[113,114]/98'
Check 'ocultar por app pequeno: some o Outro e o arquivo ganha o id dele' $res.d6_app_pequeno '[112,113,114]/97/3/Spotify.desktop.client:1|Zap.App!App:96'
Check 'ocultar por app grande: 113 ids, só números, só o Spotify (111) visível' $res.d6_app_grande '113/True/1/113/Spotify.desktop.client:1'
Check 'ocultar por app grande: o selo do dock zera o Zap' $res.d6_selo ''
Check 'restaurar: apaga o arquivo, volta a lista e o selo' $res.d7_restaurar 'sem arquivo/100/0/aumid:Zap.App!App=111'
Check 'limpar na Central: o id que saiu deixa de ser oculto (só o 114; o 1 ainda está lá)' @($res.d8_antes, $res.d8_depois) @('[1,114]', '[1]/1/113')
Check 'limpar na Central: restaurar apaga o arquivo' $res.d8_apagou_arquivo 'sem arquivo'
Check 'bloqueio: Modo Jogo manda available falso (game), sem itens, sem abrir o banco e sem pendentes' $res.d9_jogo 'False/game/0/0/0'
Check 'bloqueio: tela cheia' $res.d9_tela_cheia 'False/fullscreen/0/0/0'
Check 'bloqueio: ajuste desligado' $res.d9_ajuste_desligado 'False/off/0/0/0'
Check 'bloqueio: sem configuração' $res.d9_sem_configuracao 'False/off/0/0/0'
Check 'bloqueio: vigia parado' $res.d9_vigia_parado 'False/off/0/0/0'
Check 'bloqueio: ocultar durante o bloqueio é recusado (5 recusas novas, total 13) e nada é gravado' $res.d9_ocultar_bloqueado '13/sem arquivo'
Check 'bloqueio: ao liberar a lista volta' $res.d9_volta 'True/100'
Check 'interface caiu: a lista para, esquece os pendentes e solta o vigia (o dock não usa)' $res.d10_ui_caiu 'False/1/0'
Check 'seção fora da tela: nada é mandado' $res.d10_parada_nao_manda '0'
Check 'notifFeedWatch on liga e manda a lista; off desliga e solta o vigia' @($res.d10_liga_pela_mensagem, $res.d10_desliga_pela_mensagem) @('True/1', 'False/2')
Check 'sem a capacidade notifList as mensagens da lista são ignoradas' $res.d10_sem_capacidade 'False'
Check 'Stop-NotificationWatch: com a lista na tela o vigia continua (só o selo some)' $res.d11_stop_com_lista 'True'
Check 'Stop-NotificationWatch: sem a lista o vigia desliga' $res.d11_stop_sem_lista 'False'
Check 'abrir: app com janela no dock foca a mais recente e solta o teclado' $res.d12_com_janela '77/FalseTrue/0'
Check 'abrir: sem janela e sem app no Iniciar não faz nada' $res.d12_sem_janela_nem_iniciar '77/0'
Check 'abrir: sem janela, abre pelo Iniciar' $res.d12_abre_pelo_iniciar 'appLaunch:st-outro'
Check 'abrir: app que o banco não devolveu, com outro caso, longo, com controle ou vazio é ignorado' $res.d12_recusados '77/appLaunch:st-outro'
Check 'falha forçada: envio que lança (com o texto na exceção) vira uma linha fixa de log e não derruba nada' $res.d13_envio_falho '1/0'
Check 'falha forçada: passada a falha a lista é reenviada (a assinatura só vale depois de mandar)' $res.d13_reenvia '1'
Check 'falha forçada: banco corrompido manda o estado de erro, sem itens' $res.d13_banco_corrompido 'False/error/0'
Check 'falha forçada: banco ausente manda o estado de erro' $res.d13_sem_banco 'False/error'
Check 'depois das falhas a lista volta sozinha' $res.d13_volta 'True/100'
# privacidade
Check 'privacidade: o arquivo de ocultas final tem só números' $res.z_arquivo_final '[111,112]'
Check 'privacidade: os arquivos varridos são o log e o arquivo de ocultas (nada mais foi escrito)' $res.z_arquivos 'data\host.log,data\notificacoes-ocultas.json'
Check 'privacidade: nenhum arquivo tem a sentinela, "Zap T", "corpo " nem "linha 2" (UTF-8 ou UTF-16)' $res.z_ocorrencias_em_arquivos '0'
Check 'privacidade: o log tem linhas e todas são fixas ou só números' @($res.z_log_linhas, $res.z_log_fora_do_padrao) @('True', '0')
Check 'privacidade: nenhuma variável notif* do host guarda título ou texto' $res.z_variaveis_com_texto ''
Check 'privacidade: nenhum .tmp sobrou' $res.z_tmp_sobrando '0'
Check 'privacidade: a saída do teste também não tem a sentinela' ($outText -match 'ZQX-SENTINELA') $false
Check 'C#/PowerShell: o script filho chegou ao fim' $res.fim 'ok'

# ---------- 6. Verificações estáticas do código ----------
$psLines = @([IO.File]::ReadAllLines($FEED_PS1))
$code = @($psLines | Where-Object { $_ -notmatch '^\s*#' })
$logCalls = @($code | ForEach-Object { [regex]::Matches($_, "Write-NotchLog\s+(?:'[^']*'|\([^)]*\))") } | ForEach-Object { $_.Value })
$okLog = @($logCalls | Where-Object { $_ -match "^Write-NotchLog\s+'[^'`$]*'$" -or $_ -ceq "Write-NotchLog ('Notificações: ' + `$hiddenNow + ' ocultas')" })
Check 'estático: todo Write-NotchLog do notification-feed.ps1 é texto fixo (ou a contagem de ocultas)' @(($logCalls.Count -gt 5), $okLog.Count) @($true, $logCalls.Count)
Check 'estático: o número de Write-NotchLog bate com o de chamadas no arquivo' (@($code | Where-Object { $_ -match 'Write-NotchLog' } | ForEach-Object { ([regex]::Matches($_, 'Write-NotchLog')).Count } | Measure-Object -Sum).Sum) $logCalls.Count
$writers = @($code | Where-Object { $_ -match 'Out-File|Set-Content|Add-Content|WriteAll|AppendAll|Export-|Invoke-WebRequest|Invoke-RestMethod|WebClient|HttpClient|Console\]::Write|Write-Host|Write-Output|Write-Error|Write-Warning|Write-Verbose|Write-Debug|Start-Transcript|Tee-Object|Out-String|ConvertTo-Json|ConvertTo-Csv' })
Check 'estático: o único jeito de gravar no notification-feed.ps1 é o arquivo de ocultas, com ids' @($writers.Count, (($writers -join '') -match 'WriteAllText\(\$temp, \(ConvertTo-NotificationHiddenText')) @(1, $true)
Check 'estático: nenhuma exceção é lida (nada de .Message, $Error, $_.Exception nem $PSItem)' (@($code | Where-Object { $_ -match '\.Message|\$Error|\$_\.Exception|\$PSItem|\$_\.ToString|ErrorRecord' }).Count) 0
$csLines = @([IO.File]::ReadAllLines($FEED_CS) | Where-Object { $_ -notmatch '^\s*///?' })
Check 'estático: o notification-feed.cs não escreve em arquivo, log, console nem rede' (@($csLines | Where-Object { $_ -match 'File\.(Write|Append|Create|Open|Delete|Move|Copy)|StreamWriter|FileStream|Console\.|Debug\.|Trace\.|EventLog|WebClient|HttpClient|Socket|Process\.' }).Count) 0
Check 'estático: os erros lançados no C# só têm texto fixo e o código numérico (nada de dado do banco)' (@($csLines | Where-Object { $_ -match 'throw new' } | Where-Object { $_ -notmatch 'throw new InvalidOperationException\("[^"]*"( \+ rc)?\)' }).Count) 0
Check 'estático: o C# nunca guarda a mensagem de exceção (catch sem variável)' (@($csLines | Where-Object { $_ -match 'catch\s*\(\s*Exception\s+\w' -or $_ -match '\.Message' }).Count) 0
Check 'estático: só leitura (SQLITE_OPEN_READONLY, sem exec nem escrita)' @((($csLines -join "`n") -match 'READONLY = 1;'), (($csLines -join "`n") -notmatch 'sqlite3_exec|READWRITE|OPEN_CREATE|sqlite3_bind')) @($true, $true)
$sqlLits = @([regex]::Matches(($csLines -join "`n"), '"(?:[^"\\]|\\.)*"') | ForEach-Object { $_.Value } | Where-Object { $_ -match '(?i)^"\s*(select|pragma|insert|update|delete|create|drop|alter|attach|replace)\s' })
Check 'estático: SQL do C# é a leitura dos toasts e o PRAGMA table_info, nada que escreva' @($sqlLits.Count, @($sqlLits | Where-Object { $_ -match '(?i)\b(insert|update|delete|create|drop|alter|attach|replace)\b' }).Count) @(2, 0)
Check 'estático: a única consulta com Payload é a leitura dos toasts pendentes' (@($sqlLits | Where-Object { $_ -match 'Payload' }).Count) 1
$bytes = [IO.File]::ReadAllBytes($FEED_PS1)
Check 'notification-feed.ps1 tem BOM UTF-8 (tem acento)' ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) $true

if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s) (arquivos do teste mantidos em $TMP)" -ForegroundColor Red; exit 1 }
try { Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue } catch {}
Write-Host "`ntudo certo" -ForegroundColor Green
