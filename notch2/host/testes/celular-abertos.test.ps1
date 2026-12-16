# Teste da lista de abertos do celular (remote-apps.ps1): agrupar por app (Steam, WhatsApp, Discord, Docker, Chrome), onde está (janela, bandeja,
# fundo), o que nunca aparece (Windows, notch, anti-cheat, jogos, terminais, editores), conta de protegidos, ordem e limite de 80, lista de proteção
# ilegível = lista mínima com uma linha no log, trava do anti-cheat e nenhum nome de app no log.
# Tudo com linhas de processo falsas: nenhum processo real é lido, aberto, fechado ou morto.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-abertos.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase

# ----- o que o notch2.ps1 e os outros módulos dariam (falsos) -----
$script:logs = New-Object System.Collections.Generic.List[string]
function Write-NotchLog([string]$m) { $script:logs.Add($m) }
function Send-ToUi($msg) { }
function Update-StartApps { }
$script:startApps = @(); $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:phoneProc = $null
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'

# Partes reais do host: tray.ps1 (proteção, nome do app da Store), dock.ps1 (família do pacote) e apps.ps1 (nome do app)
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'tray.cs')))
function Get-HostParts([string]$file, [string[]]$functions, [string[]]$variables) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $found = $ast.FindAll({ param($n)
        ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and $functions -contains $n.Name) -or
        ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -match '^\$(script:)?(\w+)$' -and $variables -contains $Matches[2])
    }, $true)
    if (@($found).Count -ne ($functions.Count + $variables.Count)) { throw "Trecho de $file não achado (veio $(@($found).Count) de $($functions.Count + $variables.Count))" }
    foreach ($n in $found) { [scriptblock]::Create($n.Extent.Text) }
}
foreach ($part in (Get-HostParts 'tray.ps1' @('Test-TrayCloseProtected', 'Get-TraySelfPids', 'Get-TrayFreshPids', 'Find-TrayStartApp') @('TRAY_CLOSE_PROTECTED', 'TRAY_BLOCK_EXES'))) { . $part }
foreach ($part in (Get-HostParts 'dock.ps1' @('Get-DockPackageFamily') @())) { . $part }
foreach ($part in (Get-HostParts 'apps.ps1' @('Get-ExeName') @('exeNames'))) { . $part }
. (Join-Path $HOST_DIR 'remote.ps1')
. (Join-Path $HOST_DIR 'remote-apps.ps1')   # também compila o running-apps.cs (nos testes não há bundle)

$script:now = 1000.0
$script:REMOTE_CLOCK = { $script:now }
$script:fakeRows = @(); $script:snapBlocked = $false; $script:snapReads = 0; $script:trayExes = @(); $script:trayLive = $null
$script:REMOTE_SNAPSHOT = { $script:snapReads++; @{ blocked = $script:snapBlocked; rows = $script:fakeRows } }
$script:REMOTE_TRAYEXES = { , @($script:trayExes) }
$script:REMOTE_TRAYLIVE = { $script:trayLive }
$script:REMOTE_ANTICHEAT = { $false }

# Uma linha de processo: id, pai, .exe, hora de início, janelas, RAM
function Row([int]$procId, [int]$parent, [string]$path, [long]$created, [int]$windows = 0, [long]$ram = 10MB) {
    [pscustomobject]@{ Pid = $procId; ParentPid = $parent; Created = $created; Name = [IO.Path]::GetFileNameWithoutExtension($path); Path = $path; PrivateBytes = $ram; Windows = $windows }
}
$PROT = Read-ProtectedApps
function Get-ExeName([string]$path) { [IO.Path]::GetFileNameWithoutExtension($path) }   # o nome do arquivo (os .exe reais desta máquina teriam a descrição deles)
function Groups($rows, $tray = @(), $live = $null, $apps = @(), $self = @()) { ConvertTo-RemoteAppGroups $rows $tray $live $apps ([int[]]$self) $PROT @{} 1000.0 }
function Names($g) { (@($g.items | ForEach-Object { $_.nome }) -join '|') }
$WIN = $env:WINDIR

# ---------- 1. a lista de proteção ----------
Check 'protected-apps.json lido sem erro e sem log' "$($PROT.minimal)/$($script:logs.Count)" 'False/0'
Check 'protected-apps.json tem dezenas de padrões' ($PROT.count -gt 40) $true
foreach ($n in 'Code', 'WindowsTerminal', 'node', 'claude', 'tailscaled', 'Forti-client', 'ControlCenter', 'RazerCentral', 'nvidia-share', 'com.docker.backend', 'python3', 'faceit', 'GCAC', 'EMAC_x', 'cs2', 'powershell', 'Notch') {
    Check "protegido: $n" (Test-RemotePattern $PROT.names $n) $true
}
foreach ($n in 'steam', 'Discord', 'opera', 'Docker Desktop', 'Notepad', 'WhatsApp.Root', 'chrome') { Check "não protegido: $n" (Test-RemotePattern $PROT.names $n) $false }
Check 'só-fechar: Docker Desktop' (Test-RemotePattern $PROT.only 'Docker Desktop') $true
Check 'pacote protegido: o Windows Terminal' (Test-RemotePattern $PROT.packages 'microsoft.windowsterminal') $true

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch-abertos-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    foreach ($case in @(@('inexistente', $null), @('quebrado', '{ isto nao e json'), @('versao-2', '{"versao":2,"protegidos":[{"padrao":"x"}]}'), @('vazio', '{"versao":1,"protegidos":[]}'))) {
        $script:logs.Clear()
        $file = Join-Path $tmp ($case[0] + '.json')
        if ($case[1]) { [IO.File]::WriteAllText($file, [string]$case[1]) }
        $min = Read-ProtectedApps $file
        Check "arquivo $($case[0]): lista mínima e uma linha no log" "$($min.minimal)/$($script:logs.Count)" 'True/1'
        Check "arquivo $($case[0]): a mínima protege o notch, o explorer, o anti-cheat e o terminal" @((Test-RemotePattern $min.names 'notch'), (Test-RemotePattern $min.names 'explorer'), (Test-RemotePattern $min.names 'faceitclient'), (Test-RemotePattern $min.names 'WindowsTerminal'), (Test-RemotePattern $min.packages 'microsoft.windowsterminal')) @($true, $true, $true, $true, $true)
        Check "arquivo $($case[0]): o log não leva caminho" ($script:logs[0] -match [regex]::Escape($tmp)) $false
    }
    $ok = Join-Path $tmp 'ok.json'
    [IO.File]::WriteAllText($ok, '{"versao":1,"protegidos":[{"padrao":"AppSecreto*","motivo":"x"}],"pacotes":[],"soFechar":[{"padrao":"Doc","motivo":"y"}]}')
    $script:logs.Clear()
    $mine = Read-ProtectedApps $ok
    Check 'arquivo bom e pequeno: usado como está, sem log' "$($mine.minimal)/$($script:logs.Count)/$(Test-RemotePattern $mine.names 'AppSecreto2')/$(Test-RemotePattern $mine.names 'notch')" 'False/0/True/False'
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
$script:logs.Clear()

# ---------- 2. pacote, pasta de instalação e caminho do sistema ----------
$pk = Get-RemotePackage 'c:\program files\windowsapps\5319275a.whatsappdesktop_2.2548.1.0_x64__cv1g1gvanyjgm\whatsapp.root.exe'
Check 'pacote: nome e chave (nome_editor)' "$($pk.name)/$($pk.key)" '5319275a.whatsappdesktop/pkg:5319275a.whatsappdesktop_cv1g1gvanyjgm'
Check 'pacote: fora de WindowsApps = nada' ($null -eq (Get-RemotePackage 'c:\program files\steam\steam.exe')) $true
Check 'pacote: pasta que não é pacote = nada' ($null -eq (Get-RemotePackage 'c:\program files\windowsapps\deleted\x.exe')) $true
foreach ($case in @(
    @('c:\program files (x86)\steam\bin\cef\cef.win7x64\steamwebhelper.exe', 'c:\program files (x86)\steam'),
    @('c:\users\g\appdata\local\discord\app-1.0.9\discord.exe', 'c:\users\g\appdata\local\discord'),
    @('c:\users\g\appdata\local\discord\update.exe', 'c:\users\g\appdata\local\discord'),
    @('c:\users\g\appdata\local\programs\microsoft vs code\code.exe', 'c:\users\g\appdata\local\programs\microsoft vs code'),
    @('c:\program files\google\chrome\application\chrome.exe', 'c:\program files\google\chrome'),
    @('c:\program files\nvidia corporation\nvcontainer\nvcontainer.exe', 'c:\program files\nvidia corporation\nvcontainer'),
    @('c:\users\g\appdata\roaming\spotify\spotify.exe', 'c:\users\g\appdata\roaming\spotify'),
    @('c:\program files\x.exe', 'c:\program files'),
    @('d:\ferramentas\app\app.exe', 'd:\ferramentas\app')
)) { Check "pasta de instalação: $($case[0])" (Get-RemoteInstallDir $case[0]) $case[1] }
Check 'sistema: pasta do Windows' (Test-RemoteSystemPath "$($WIN.ToLowerInvariant())\system32\svchost.exe") $true
Check 'sistema: o menu Iniciar (pacote com ponto)' (Test-RemoteSystemPath 'c:\program files\windowsapps\microsoft.windows.startmenuexperiencehost_1.0_x64__8wekyb3d8bbwe\x.exe') $true
Check 'sistema: MicrosoftWindows.Client' (Test-RemoteSystemPath 'c:\program files\windowsapps\microsoftwindows.client.cbs_1.0_x64__cw5n1h2txyewy\x.exe') $true
Check 'sistema: o Bloco de Notas NÃO é (sem ponto depois de windows)' (Test-RemoteSystemPath 'c:\program files\windowsapps\microsoft.windowsnotepad_11.0_x64__8wekyb3d8bbwe\notepad\notepad.exe') $false
Check 'sistema: a Calculadora NÃO é' (Test-RemoteSystemPath 'c:\program files\windowsapps\microsoft.windowscalculator_11.0_x64__8wekyb3d8bbwe\calculatorapp.exe') $false

# ---------- 3. agrupar por app ----------
$steam = Groups @(
    (Row 100 1 'C:\Program Files (x86)\Steam\steam.exe' 10 1 80MB), (Row 101 100 'C:\Program Files (x86)\Steam\bin\cef\cef.win7x64\steamwebhelper.exe' 11 1 120MB),
    (Row 102 101 'C:\Program Files (x86)\Steam\bin\cef\cef.win7x64\steamwebhelper.exe' 12 0 50MB),
    (Row 600 100 'D:\SteamLibrary\steamapps\common\Jogo\jogo.exe' 60 1 900MB)
)
Check 'Steam com o webhelper = uma linha só, e o jogo da Steam fica de fora' (Names $steam) 'steam'
Check 'Steam: 3 processos, 2 janelas, 250 MB (o jogo não entra no grupo)' "$($steam.items[0].processos)/$($steam.items[0].janelas)/$($steam.items[0].ramMb)" '3/2/250'
Check 'Steam: o jogo conta como protegido' $steam.protegidos 1

$whats = 'C:\Program Files\WindowsApps\5319275A.WhatsAppDesktop_2.2548.1.0_x64__cv1g1gvanyjgm\WhatsApp.Root.exe'
$webview = 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application\126.0.1\msedgewebview2.exe'
$wa = @((Row 200 1 $whats 20 0 100MB), (Row 201 200 $webview 21 0 40MB), (Row 202 201 $webview 22 0 30MB), (Row 203 202 $webview 23 0 20MB))
$waApps = @(@{ id = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'; name = 'WhatsApp' })
$g = Groups $wa @($whats.ToLowerInvariant()) $null $waApps
Check 'WhatsApp com os WebView2 (2 níveis) = uma linha "WhatsApp" (nome do Iniciar, não "WhatsApp.Root")' (Names $g) 'WhatsApp'
Check 'WhatsApp: na bandeja, 4 processos, 190 MB, sem janela' "$($g.items[0].onde)/$($g.items[0].processos)/$($g.items[0].ramMb)/$($g.items[0].janelas)" 'bandeja/4/190/0'
Check 'WhatsApp: o id vem da chave do pacote' $g.items[0].id (Get-RemoteId 'run' 'pkg:5319275a.whatsappdesktop_cv1g1gvanyjgm')
Check 'WhatsApp sem o app do Iniciar: o nome vem do .exe' (Names (Groups $wa @() $null @())) 'WhatsApp.Root'
Check 'WhatsApp com espiã ligada e ícone ao vivo do pid 200 = bandeja' (Groups $wa @() @(200) $waApps).items[0].onde 'bandeja'
Check 'WhatsApp com espiã ligada e ícone de outro pid = fundo' (Groups $wa @($whats.ToLowerInvariant()) @(999) $waApps).items[0].onde 'fundo'
Check 'WhatsApp com espiã ligada e nenhum ícone = fundo (o registro não vale com espiã)' (Groups $wa @($whats.ToLowerInvariant()) @() $waApps).items[0].onde 'fundo'
Check 'WhatsApp sem espiã e sem registro = fundo' (Groups $wa @() $null $waApps).items[0].onde 'fundo'
$waWin = @((Row 200 1 $whats 20 1 100MB), (Row 201 200 $webview 21 0 40MB))
Check 'WhatsApp com a janela aberta = janela' (Groups $waWin @($whats.ToLowerInvariant()) $null $waApps).items[0].onde 'janela'

$discord = Groups @(
    (Row 300 1 'C:\Users\g\AppData\Local\Discord\Update.exe' 30 0 5MB), (Row 301 300 'C:\Users\g\AppData\Local\Discord\app-1.0.9\Discord.exe' 31 1 200MB),
    (Row 302 301 'C:\Users\g\AppData\Local\Discord\app-1.0.9\Discord.exe' 32 0 90MB), (Row 303 302 'C:\Users\g\AppData\Local\Discord\app-1.0.9\Discord.exe' 33 0 90MB)
)
Check 'Discord (Update + app-1.x) = uma linha, o nome vem do .exe da janela' (Names $discord) 'Discord'
Check 'Discord: 4 processos e 1 janela' "$($discord.items[0].processos)/$($discord.items[0].janelas)" '4/1'
$disExes = $discord.exes[$discord.items[0].id].exe
Check 'Discord: mapa id -> .exe da janela' $disExes 'C:\Users\g\AppData\Local\Discord\app-1.0.9\Discord.exe'

$chrome = Groups @(
    (Row 700 1 'C:\Program Files\Google\Chrome\Application\chrome.exe' 70 1), (Row 701 700 'C:\Program Files\Google\Chrome\Application\chrome.exe' 71 0),
    (Row 702 701 'C:\Program Files\Google\Chrome\Application\chrome.exe' 72 0), (Row 703 700 'C:\Program Files\Google\Chrome\Application\126.0\elevation_service.exe' 73 0)
)
Check 'Chrome com os filhos (pasta de fabricante, 2 níveis) = uma linha' (Names $chrome) 'chrome'
Check 'Chrome: 4 processos' $chrome.items[0].processos 4
$two = Groups @((Row 710 1 'C:\Apps\Foo\foo.exe' 10 1), (Row 711 1 'C:\Apps\Foo\foo.exe' 11 1))
Check 'duas instâncias do mesmo .exe (pais diferentes) = uma linha' "$(Names $two)/$($two.items[0].processos)/$($two.items[0].janelas)" 'foo/2/2'
$reuse = Groups @((Row 720 1 'C:\Program Files\Baz\baz.exe' 100 1), (Row 721 720 'C:\Program Files\Baz\qux.exe' 50 1))
Check 'pid reaproveitado (pai mais novo que o filho) não junta' (Names $reuse) 'baz|qux'
Check 'pai e filho com a mesma hora não juntam' (Names (Groups @((Row 722 1 'C:\Program Files\Baz\baz.exe' 100 1), (Row 723 722 'C:\Program Files\Baz\qux.exe' 100 1)))) 'baz|qux'
$cut = Groups @((Row 730 1 "$WIN\explorer.exe" 10 1), (Row 731 730 'C:\Program Files\Baz\baz.exe' 11 1), (Row 732 1 "$WIN\System32\svchost.exe" 10), (Row 733 732 'C:\Program Files\Baz\qux.exe' 12 0))
Check 'a pasta do Windows corta a cadeia: o filho do Explorer e do svchost aparece sozinho (e o sistema nunca aparece)' (Names $cut) 'baz|qux'
Check 'sistema não conta como protegido' $cut.protegidos 0
$other = Groups @((Row 740 1 'C:\Program Files\Foo\foo.exe' 10 1), (Row 741 740 'C:\Program Files\Bar\bar.exe' 11 1))
Check 'pai e filho em pastas de instalação diferentes não juntam' (Names $other) 'bar|foo'
$dock = Groups @((Row 750 1 'C:\Program Files\Docker\Docker\Docker Desktop.exe' 10 1), (Row 751 750 'C:\Program Files\Docker\Docker\resources\com.docker.backend.exe' 11 0), (Row 752 751 'C:\Program Files\Docker\Docker\resources\com.docker.build.exe' 12 0))
Check 'Docker Desktop continua à mostra (só-fechar), mesmo com filhos protegidos' (Names $dock) 'Docker Desktop'
Check 'Docker Desktop: soFechar e sem forçar' "$($dock.items[0].soFechar)/$($dock.items[0].forcar)" 'True/False'
$dockClosing = ConvertTo-RemoteAppGroups @((Row 750 1 'C:\Program Files\Docker\Docker\Docker Desktop.exe' 10 1)) @() $null @() ([int[]]@()) $PROT @{ (Get-RemoteId 'run' 'c:\program files\docker\docker\docker desktop.exe') = @{ exe = 'x'; at = 990.0 } } 1000.0
Check 'Docker Desktop 10 s depois do Fechar: continua, mas sem "forçar"' "$($dockClosing.items[0].estado)/$($dockClosing.items[0].fechando)/$($dockClosing.items[0].forcar)" 'continua/True/False'
$plain = ConvertTo-RemoteAppGroups @((Row 760 1 'C:\Apps\Foo\foo.exe' 10 1)) @() $null @() ([int[]]@()) $PROT @{ (Get-RemoteId 'run' 'c:\apps\foo\foo.exe') = @{ exe = 'x'; at = 990.0 } } 1000.0
Check 'app comum 10 s depois do Fechar: continua e pode forçar' "$($plain.items[0].estado)/$($plain.items[0].forcar)" 'continua/True'

# ---------- 4. o que não aparece ----------
$hidden = Groups @(
    (Row 800 1 'C:\Users\g\AppData\Local\Programs\Microsoft VS Code\Code.exe' 10 1), (Row 801 800 'C:\Users\g\AppData\Local\Programs\Microsoft VS Code\Code.exe' 11 0),
    (Row 810 1 'C:\Program Files\WindowsApps\Microsoft.WindowsTerminal_1.22.0.0_x64__8wekyb3d8bbwe\WindowsTerminal.exe' 12 1), (Row 811 810 'C:\Program Files\WindowsApps\Microsoft.WindowsTerminal_1.22.0.0_x64__8wekyb3d8bbwe\OpenConsole.exe' 13 0),
    (Row 820 1 'C:\Program Files\nodejs\node.exe' 14 0), (Row 821 1 'C:\Program Files\nodejs\node.exe' 15 0),
    (Row 830 1 'C:\Program Files\Claude\claude.exe' 16 1), (Row 840 1 'C:\Program Files\Tailscale\tailscaled.exe' 17 0), (Row 841 1 'C:\Program Files\Fortinet\FortiClient\FortiClient.exe' 18 1),
    (Row 850 1 'C:\Program Files\ASUS\ControlCenter\ControlCenter.exe' 19 1),
    (Row 860 1 'C:\Program Files\WindowsApps\Microsoft.Windows.StartMenuExperienceHost_1.0_x64__8wekyb3d8bbwe\StartMenuExperienceHost.exe' 20 1),
    (Row 870 1 'C:\Program Files\WindowsApps\Microsoft.WindowsNotepad_11.2508.38.0_x64__8wekyb3d8bbwe\Notepad\Notepad.exe' 21 1),
    (Row 871 1 'C:\Program Files\WindowsApps\Microsoft.WindowsCalculator_11.2508.4.0_x64__8wekyb3d8bbwe\CalculatorApp.exe' 22 1),
    (Row 880 1 'D:\SteamLibrary\steamapps\common\Jogo\jogo.exe' 23 1), (Row 881 1 'C:\Jogos\cs2.exe' 24 1), (Row 890 1 '' 25 0), (Row 891 1 'C:\Apps\Visivel\visivel.exe' 26 1)
) @() $null @(@{ id = 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'; name = 'Bloco de Notas' }, @{ id = 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'; name = 'Calculadora' })
Check 'escondidos: só aparecem Bloco de Notas, Calculadora e o app comum' (Names $hidden) 'Bloco de Notas|Calculadora|visivel'
Check 'protegidos contados por app (VS Code, Terminal, node, claude, tailscale, Forti, ControlCenter, jogo e CS2); sistema e sem caminho não contam' $hidden.protegidos 9
$faceit = Groups @([pscustomobject]@{ Pid = 900; ParentPid = 1; Created = 10; Name = 'FACEIT'; Path = ''; PrivateBytes = 5MB; Windows = 1 }, (Row 901 1 'C:\Apps\Visivel\visivel.exe' 11 1))
Check 'faceit.exe (nome protegido, sem caminho lido) fica escondido e conta' "$(Names $faceit)/$($faceit.protegidos)" 'visivel/1'
$self = Groups @(
    (Row 500 1 'C:\Program Files\PowerShell\7\pwsh.exe' 10 0), (Row 501 500 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application\126.0.1\msedgewebview2.exe' 11 1), (Row 502 501 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application\126.0.1\msedgewebview2.exe' 12 1)
) @() $null @() @(500, 501)
Check 'o WebView2 do próprio notch (filho do PowerShell) fica escondido' "$(Names $self)/$($self.items.Count)/$($self.protegidos)" '/0/1'
$orphan = Groups @((Row 510 1 $webview 10 1), (Row 511 510 $webview 11 1), (Row 520 1 'C:\Apps\Visivel\visivel.exe' 12 1))
Check 'auxiliar compartilhado sem grupo visível nunca vira app (e não conta como protegido)' "$(Names $orphan)/$($orphan.protegidos)" 'visivel/0'
$crash = Groups @((Row 530 1 'C:\Apps\Foo\foo.exe' 10 1), (Row 531 530 'C:\Apps\Foo\crashpad_handler.exe' 11 0), (Row 532 1 'C:\Apps\Outro\crashpad_handler.exe' 12 0))
Check 'crashpad entra no grupo do pai; o solto não aparece' "$(Names $crash)/$($crash.items[0].processos)" 'foo/2'
$jogoFilho = Groups @((Row 540 1 'D:\SteamLibrary\steamapps\common\Jogo\jogo.exe' 10 1), (Row 541 540 $webview 11 0))
Check 'filho auxiliar de um jogo fica no grupo do jogo (escondido)' "$(Names $jogoFilho)/$($jogoFilho.protegidos)" '/1'

# ---------- 5. ordem, limite e formato ----------
$ord = Groups @(
    (Row 2001 1 'C:\A\zeta.exe' 10 1), (Row 2002 1 'C:\A\alfa.exe' 11 2), (Row 2003 1 'C:\A\bandeja2.exe' 12 0 5MB), (Row 2004 1 'C:\A\bandeja1.exe' 13 0 5MB),
    (Row 2005 1 'C:\A\fundo-pequeno.exe' 14 0 20MB), (Row 2006 1 'C:\A\fundo-grande.exe' 15 0 300MB)
) @('c:\a\bandeja1.exe', 'c:\a\bandeja2.exe')
Check 'ordem: janela A-Z, bandeja A-Z, fundo por RAM' (Names $ord) 'alfa|zeta|bandeja1|bandeja2|fundo-grande|fundo-pequeno'
Check 'onde de cada item' (@($ord.items | ForEach-Object { $_.onde }) -join ',') 'janela,janela,bandeja,bandeja,fundo,fundo'
$many = @(1..120 | ForEach-Object { Row (1000 + $_) 1 ("C:\Apps\app$_\app$_.exe") (100 + $_) 0 (($_ % 7) * 1MB) })
$big = Groups $many
Check 'limite: 80 itens' $big.items.Count 80
Check 'limite: o que passa sai do fim (os de menos RAM)' ($big.items[79].ramMb -le $big.items[0].ramMb) $true
$mix = Groups @((Row 2011 1 'C:\A\fundo.exe' 10 0 900MB), (Row 2012 1 'C:\A\janela.exe' 11 1 1MB))
Check 'limite: janela vem antes de fundo mesmo com RAM menor' (Names $mix) 'janela|fundo'
$huge = Groups @((Row 1 1 'C:\A\x.exe' 10 5000 (3000000 * 1MB)))
Check 'janelas, RAM e processos têm teto (999, 999999)' "$($huge.items[0].janelas)/$($huge.items[0].ramMb)/$($huge.items[0].processos)" '999/999999/1'
$tiny = Groups @((Row 1 1 'C:\A\x.exe' 10 0 100KB))
Check 'RAM pequena arredonda para inteiro (0 MB)' ($tiny.items[0].ramMb -is [int]) $true
$json = ($hidden.items | ConvertTo-Json -Depth 5 -Compress)
Check 'JSON do item: estado nulo vira null (não {})' ($json -match '"estado":null') $true
Check 'JSON do item: nenhum título, caminho ou pasta' ($json -match 'Program Files|WindowsApps|\\\\') $false

# ---------- 6. a ação running.list ----------
function Reset-Fakes { $script:logs.Clear(); $script:fakeRows = @(); $script:snapBlocked = $false; $script:snapReads = 0; $script:remoteRunning = @{}; $script:remoteClosing = @{}; $script:gameOn = $false; $script:fullscreen = $false; $script:startApps = @(); $script:trayExes = @(); $script:trayLive = $null }
Reset-Fakes
$script:fakeRows = @((Row 1 1 'C:\Apps\AppSecreto\AppSecreto.exe' 10 1 50MB), (Row 2 1 'C:\Apps\Visivel\visivel.exe' 11 0 40MB), (Row 3 1 'C:\Program Files\nodejs\node.exe' 12 0))
$x = Invoke-RemoteAction 'running.list' $null
Check 'running.list: ok, lista e protegidos' "$($x.ok)/$(@($x.resultado.apps).Count)/$($x.resultado.protegidos)" 'True/2/1'
Check 'running.list: chaves do resultado' (@($x.resultado.Keys | Sort-Object) -join ',') 'apps,protegidos'
Check 'running.list: o mapa id -> .exe da última lista fica na memória' ($script:remoteRunning.Count) 2
Check 'running.list: nenhum nome de app no log' (($script:logs -join '|') -match 'AppSecreto|Visivel|node') $false
$script:snapBlocked = $true
$x = Invoke-RemoteAction 'running.list' $null
Check 'running.list com anti-cheat/CS2 achado pela leitura = jogo' "$($x.ok)/$($x.erro)" 'False/jogo'
Check 'running.list travada: o mapa antigo continua e nenhum nome vai ao log' ((($script:logs -join '|') -match 'AppSecreto|Visivel')) $false
Reset-Fakes
$script:gameOn = $true; $script:fakeRows = @((Row 1 1 'C:\Apps\x\x.exe' 10 1))
$x = Invoke-RemoteAction 'running.list' $null
Check 'Modo Jogo = jogo sem ler os processos' "$($x.erro)/$($script:snapReads)" 'jogo/0'
Reset-Fakes
$script:REMOTE_SNAPSHOT = { throw 'leitura falhou' }
Check 'leitura que falha = falhou (nunca lança)' (Invoke-RemoteAction 'running.list' $null).erro 'falhou'
$script:REMOTE_SNAPSHOT = { $script:snapReads++; @{ blocked = $script:snapBlocked; rows = $script:fakeRows } }
Check 'o log da falha não leva nome' (($script:logs -join '|') -match 'leitura falhou|AppSecreto') $false

# ---------- 7. o ícone do app (running.icon) ----------
# Extrator falso: grava a origem pedida (shell:AppsFolder\<AUMID> ou .exe) e devolve os bytes combinados; nenhum ícone nem app de verdade
$script:iconCalls = New-Object System.Collections.Generic.List[string]
$script:iconBytes = [byte[]](1..40); $script:iconThrow = $false
$script:REMOTE_ICON = { param($source) $script:iconCalls.Add($source); if ($script:iconThrow) { throw 'AppSecreto explodiu' }; , $script:iconBytes }
function Reset-Icons { Reset-Fakes; $script:remoteIcons = @{}; $script:iconCalls.Clear(); $script:iconBytes = [byte[]](1..40); $script:iconThrow = $false; $script:remoteProtection = $PROT }
function Ask-Icon([string]$id) { Invoke-RemoteAction 'running.icon' $id }
function Id-Named([string]$nome) { @((Invoke-RemoteAction 'running.list' $null).resultado.apps | Where-Object { $_.nome -ceq $nome })[0].id }

Reset-Icons
$script:fakeRows = @((Row 2 1 'C:\Apps\Visivel\visivel.exe' 11 1 40MB), (Row 3 1 'C:\Program Files\nodejs\node.exe' 12 0))
$idVis = Id-Named 'visivel'
$x = Ask-Icon $idVis
Check 'ícone: id da última lista = ok e { png } em base64' "$($x.ok)/$(@($x.resultado.Keys) -join ',')/$($x.resultado.png -ceq [Convert]::ToBase64String([byte[]](1..40)))" 'True/png/True'
Check 'ícone: app comum = o .exe do grupo, uma extração só' ($script:iconCalls -join '|') 'C:\Apps\Visivel\visivel.exe'
$x = Ask-Icon $idVis
Check 'ícone: segunda vez vem do que ficou guardado (nenhuma extração nova)' "$($x.ok)/$($script:iconCalls.Count)" 'True/1'
Check 'ícone: nada de caminho no resultado e nenhum nome no log' ((($x.resultado | ConvertTo-Json -Compress) + ($script:logs -join '|')) -match 'Apps|Visivel|\\') $false
$script:now = 1061.0
Check 'ícone: lista de mais de 60 s = falhou, sem extrair' "$((Ask-Icon $idVis).erro)/$($script:iconCalls.Count)" 'falhou/1'
$script:now = 1000.0
$idNode = Get-RemoteId 'run' 'c:\program files\nodejs\node.exe'
Check 'ícone: app escondido (node, protegido) nunca está na lista = falhou, sem extrair' "$((Ask-Icon $idNode).erro)/$($script:iconCalls.Count)" 'falhou/1'
Check 'ícone: id fora da última lista = falhou, sem extrair' "$((Ask-Icon 'aaaaaaaaaaaa').erro)/$($script:iconCalls.Count)" 'falhou/1'
foreach ($bad in 'ABC', '0123456789AB', '0123456789abc', '', "0123456789ab`n") { Check "ícone: id fora do padrão ($($bad -replace "`n", '\n')) = falhou" (Ask-Icon $bad).erro 'falhou' }
$script:fakeRows = @((Row 3 1 'C:\Program Files\nodejs\node.exe' 12 0))
[void](Invoke-RemoteAction 'running.list' $null)
Check 'ícone: o app saiu da lista = o ícone guardado some e o id vira falhou' "$($script:remoteIcons.Count)/$((Ask-Icon $idVis).erro)" '0/falhou'

# app da Store: o ícone do Iniciar pelo AUMID; sem o app no Iniciar, o .exe
Reset-Icons
$script:fakeRows = $wa; $script:startApps = $waApps
$idWa = Id-Named 'WhatsApp'
$x = Ask-Icon $idWa
Check 'ícone da Store: shell:AppsFolder\<AUMID> (não o caminho do pacote)' "$($x.ok)/$($script:iconCalls -join '|')" 'True/shell:AppsFolder\5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'
Reset-Icons
$script:fakeRows = $wa; $script:startApps = @()
$idWa2 = Id-Named 'WhatsApp.Root'
[void](Ask-Icon $idWa2)
Check 'ícone da Store sem o app no Iniciar: tenta o .exe do pacote' ($script:iconCalls -join '|') $whats

# trava: Modo Jogo, tela cheia e anti-cheat = jogo, sem extrair nada (nem o ícone guardado sai)
Reset-Icons
$script:fakeRows = @((Row 2 1 'C:\Apps\Visivel\visivel.exe' 11 1 40MB)); $idVis = Id-Named 'visivel'; [void](Ask-Icon $idVis); $script:iconCalls.Clear()
$script:gameOn = $true;  Check 'ícone no Modo Jogo = jogo, sem extrair' "$((Ask-Icon $idVis).erro)/$($script:iconCalls.Count)" 'jogo/0'
$script:gameOn = $false; $script:fullscreen = $true;  Check 'ícone com tela cheia = jogo, sem extrair' "$((Ask-Icon $idVis).erro)/$($script:iconCalls.Count)" 'jogo/0'
$script:fullscreen = $false; $script:REMOTE_ANTICHEAT = { $true }
Check 'ícone com anti-cheat rodando = jogo, sem extrair (e o ícone guardado também não sai: a trava vem antes)' "$((Ask-Icon $idVis).erro)/$($script:iconCalls.Count)/$($script:remoteIcons.Count)" 'jogo/0/1'
$script:REMOTE_ANTICHEAT = { $false }
Check 'ícone: pedir ícone não lê a lista de processos (só o running.list de antes leu)' $script:snapReads 1
Check 'ícone: sem a trava, o ícone guardado volta a sair' (Ask-Icon $idVis).ok $true

# nomes da lista de "não abrir" e jogos nunca são abertos para o ícone, mesmo que um id desses chegasse ao mapa
Reset-Icons
foreach ($bad in 'C:\Program Files\FACEIT AC\faceit.exe', 'C:\Program Files\FACEIT AC\faceitclient.exe', 'C:\GC\GCAC.exe', 'C:\GC\emac_x.exe', 'C:\Riot\vgc.exe', 'C:\Riot\vgtray.exe', 'C:\EAC\EasyAntiCheat_EOS.exe', 'C:\BE\BEService.exe', 'C:\Jogos\cs2.exe', 'D:\SteamLibrary\steamapps\common\Jogo\jogo.exe', 'C:\Program Files\Epic Games\Fortnite\f.exe') {
    $script:remoteRunning = @{ 'bbbbbbbbbbbb' = @{ exe = $bad; at = 1000.0; key = $bad.ToLowerInvariant(); nome = 'x' } }
    Check "ícone: $([IO.Path]::GetFileName($bad)) nunca é aberto" "$((Ask-Icon 'bbbbbbbbbbbb').erro)/$($script:iconCalls.Count)" 'falhou/0'
}

# tamanho, falha e erro do extrator
Reset-Icons
$script:fakeRows = @((Row 2 1 'C:\Apps\Visivel\visivel.exe' 11 1 40MB)); $idVis = Id-Named 'visivel'
$script:iconBytes = New-Object byte[] (24 * 1024 + 1)
Check 'ícone de 24 KB + 1 byte = falhou (e não fica guardado)' "$((Ask-Icon $idVis).erro)/$($script:remoteIcons.Count)" 'falhou/0'
$script:iconBytes = New-Object byte[] (24 * 1024)
Check 'ícone de exatamente 24 KB = ok' (Ask-Icon $idVis).ok $true
$script:remoteIcons = @{}; $script:iconBytes = [byte[]]@()
Check 'extrator sem bytes = falhou' (Ask-Icon $idVis).erro 'falhou'
$script:REMOTE_ICON = { param($source) $script:iconCalls.Add($source); $null }
Check 'extrator sem ícone ($null) = falhou' (Ask-Icon $idVis).erro 'falhou'
$script:REMOTE_ICON = { param($source) $script:iconCalls.Add($source); throw 'AppSecreto explodiu' }
$script:logs.Clear()
$x = Ask-Icon $idVis
Check 'extrator que lança = falhou, nunca lança, e o log só leva o tipo do erro' "$($x.erro)/$($script:logs -join '|')" 'falhou/Celular (ícone): RuntimeException'
Check 'extrator que lança: nenhum nome no log' (($script:logs -join '|') -match 'AppSecreto|Visivel') $false
$script:REMOTE_ICON = { param($source) $script:iconCalls.Add($source); if ($script:iconThrow) { throw 'AppSecreto explodiu' }; , $script:iconBytes }

# guardados: no máximo 120 (passou, recomeça)
Reset-Icons
$script:fakeRows = @((Row 2 1 'C:\Apps\Visivel\visivel.exe' 11 1 40MB)); $idVis = Id-Named 'visivel'
foreach ($i in 1..$REMOTE_ICON_CACHE_MAX) { $script:remoteIcons["{0:x12}" -f $i] = 'AAAA' }
[void](Ask-Icon $idVis)
Check 'ícones guardados passam de 120 = recomeça só com o novo' "$($script:remoteIcons.Count)/$($script:remoteIcons.ContainsKey($idVis))" '1/True'

# o extrator de verdade (só lê o ícone de um arquivo do Windows: nenhum app é aberto): PNG de 32 px, até 24 KB
Add-Type -AssemblyName PresentationCore
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'apps.cs')))
$png = Get-RemoteIconPng "$env:WINDIR\explorer.exe"
$sig = if ($png) { ($png[0..7] -join ',') } else { '' }
Check 'ícone de verdade: assinatura PNG' $sig '137,80,78,71,13,10,26,10'
Check 'ícone de verdade: até 24 KB' ($png.Length -gt 0 -and $png.Length -le (24 * 1024)) $true
$dec = New-Object System.Windows.Media.Imaging.PngBitmapDecoder((New-Object IO.MemoryStream (, [byte[]]$png)), 'PreservePixelFormat', 'None')
Check 'ícone de verdade: 32 x 32' "$($dec.Frames[0].PixelWidth)x$($dec.Frames[0].PixelHeight)" '32x32'
Check 'ícone de verdade: arquivo que não existe = $null' ($null -eq (Get-RemoteIconPng 'C:\naoexiste\nada.exe')) $true

# ---------- 8. o arquivo ----------
$apps = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'remote-apps.ps1'))
$cs = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'running-apps.cs'))
Check 'remote-apps.ps1 tem BOM UTF-8' ([IO.File]::ReadAllBytes((Join-Path $HOST_DIR 'remote-apps.ps1'))[0..2] -join ',') '239,187,191'
$errs = $null; [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'remote-apps.ps1'), [ref]$null, [ref]$errs)
Check 'remote-apps.ps1 sem erro de parser' $errs.Count 0
Check 'o notch2.ps1 carrega o remote-apps.ps1 logo depois do remote.ps1' (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1')) -replace '(?s).*?(remote\.ps1).*?(remote-apps\.ps1).*?(api\.ps1).*', '$1 $2 $3')) 'remote.ps1 remote-apps.ps1 api.ps1'
Check 'remote-apps.ps1 não fecha, não mata e não abre processo' ($apps -match 'Stop-Process|taskkill|CloseMainWindow|Get-Process|Start-Process|TerminateProcess') $false
Check 'running-apps.cs nunca lê título de janela (só o tamanho)' ($cs -match 'GetWindowText\(') $false
Check 'running-apps.cs: só dois OpenProcess de verdade, o do caminho (depois da trava) e o do TerminateChecked' ([regex]::Matches($cs, 'OpenProcess\(').Count) 3   # declaração + ProcessPath + TerminateChecked
Check 'running-apps.cs: a trava vem antes de qualquer caminho lido' ($cs.IndexOf('blocked = true; return') -lt $cs.IndexOf('ProcessPath(r.Pid)')) $true
Check 'running-apps.cs: o OpenProcess só é chamado dentro de ProcessPath' ([regex]::Matches($cs, 'ProcessPath\(').Count) 2   # definição + a chamada de Read
Check 'o cs-bundle.ps1 lista o running-apps.cs' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'cs-bundle.ps1')).Contains("'running-apps.cs'")) $true

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
