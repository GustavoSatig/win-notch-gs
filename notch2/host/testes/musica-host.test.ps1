# Teste da música que responde no host (V5): o seek da mídia (media.ps1), o medidor leve de pico (audio.ps1 + audio.cs) e o sono.
# Tudo com SESSÃO FALSA e TIMERS/MEDIDOR FALSOS: nunca toca na mídia que está tocando, nunca muda posição de nada e não lê o som de verdade
# (o C# real é carregado só num powershell.exe separado, depois dos tipos do host, e só LÊ o pico da saída padrão).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\musica-host.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Get-FileText([string]$name) { [IO.File]::ReadAllText((Join-Path $HOST_DIR $name)) }

# Traz só as funções pedidas de um .ps1 (pela AST), sem rodar o resto do arquivo (que pede o gerenciador de mídia do Windows e cria timers)
function Import-HostFunctions([string]$file, [string[]]$names) {
    $tokens = $null; $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$tokens, [ref]$errors)
    if ($errors.Count) { throw "$file não compila: $($errors[0].Message)" }
    foreach ($name in $names) {
        $def = $ast.Find({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq $name }, $true)
        if (-not $def) { throw "$file não tem a função $name" }
        Invoke-Expression ($def.Extent.Text -replace ('^function\s+' + [regex]::Escape($name)), ('function script:' + $name))
    }
}

# ---------- 1. Seek da mídia (sessão falsa) ----------
Import-HostFunctions 'media.ps1' @('ConvertTo-SeekSeconds', 'Invoke-MediaSeek', 'Invoke-MediaAction')

$script:soonCalls = 0
$mediaSoon = New-Object psobject
$mediaSoon | Add-Member -MemberType ScriptMethod -Name Stop -Value { }
$mediaSoon | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:soonCalls++ }

# Sessão falsa: só anota o que o notch pediu. Nenhuma mídia de verdade é tocada
function New-FakeSession([bool]$canSeek, [double]$duration) {
    $s = New-Object psobject -Property @{ CanSeek = $canSeek; Duration = $duration; Ticks = (New-Object System.Collections.Generic.List[long]); Toggled = 0; Skipped = 0 }
    $s | Add-Member -MemberType ScriptMethod -Name GetPlaybackInfo -Value { New-Object psobject -Property @{ Controls = (New-Object psobject -Property @{ IsPlaybackPositionEnabled = $this.CanSeek }) } }
    $s | Add-Member -MemberType ScriptMethod -Name GetTimelineProperties -Value { New-Object psobject -Property @{ EndTime = [TimeSpan]::FromSeconds($this.Duration) } }
    $s | Add-Member -MemberType ScriptMethod -Name TryChangePlaybackPositionAsync -Value { param($ticks) $this.Ticks.Add([long]$ticks); $null }
    $s | Add-Member -MemberType ScriptMethod -Name TryTogglePlayPauseAsync -Value { $this.Toggled++; $null }
    $s | Add-Member -MemberType ScriptMethod -Name TrySkipNextAsync -Value { $this.Skipped++; $null }
    $s
}
function Seek-Ticks($session, $position) {
    $session.Ticks.Clear(); $script:soonCalls = 0
    $script:mediaSessions = @{ fake = $session }
    Invoke-MediaAction 'fake' 'seek' $position
    @($session.Ticks)
}

$ok = New-FakeSession $true 200
Check 'seek: 61,5 s vira 615000000 ticks (100 ns) e relê a mídia logo depois' @((Seek-Ticks $ok 61.5), $script:soonCalls) @(615000000, 1)
Check 'seek: inteiro (JSON sem fração) vale' (Seek-Ticks $ok 30) 300000000
Check 'seek: decimal e long também valem' @((Seek-Ticks $ok ([decimal]12.5)), (Seek-Ticks $ok ([long]7))) @(125000000, 70000000)
Check 'seek: negativo vira o começo (0)' @((Seek-Ticks $ok (-40)), (Seek-Ticks $ok (-0.5))) @(0, 0)
Check 'seek: além da duração vira o fim (200 s)' (Seek-Ticks $ok 9999) 2000000000
Check 'seek: exatamente a duração e exatamente 0 passam sem mudar' @((Seek-Ticks $ok 200), (Seek-Ticks $ok 0)) @(2000000000, 0)
foreach ($bad in @(@('texto', 'abc'), @('texto numérico', '30'), @('null', $null), @('NaN', [double]::NaN), @('+infinito', [double]::PositiveInfinity), @('-infinito', [double]::NegativeInfinity), @('booleano', $true), @('caractere', [char]'a'), @('lista', @(1, 2)), @('objeto', (New-Object psobject -Property @{ a = 1 })), @('data', (Get-Date)))) {
    $before = $script:soonCalls
    Check "seek: valor inválido ($($bad[0])) é recusado: nada vai ao Windows e não relê" @((Seek-Ticks $ok $bad[1]).Count, $script:soonCalls) @(0, 0)
}
$noSeek = New-FakeSession $false 200
Check 'seek: sessão sem canSeek (IsPlaybackPositionEnabled falso) é recusada' @((Seek-Ticks $noSeek 50).Count, $script:soonCalls) @(0, 0)
$live = New-FakeSession $true 0
Check 'seek: sem duração (ao vivo) é recusado' (Seek-Ticks $live 50).Count 0
Check 'seek: id que não existe não faz nada e não quebra' @((& { $script:mediaSessions = @{}; Invoke-MediaAction 'nada' 'seek' 10; 'sem erro' })) @('sem erro')
$script:mediaSessions = @{ fake = $ok }
$ok.Toggled = 0; $ok.Skipped = 0
Invoke-MediaAction 'fake' 'playpause'; Invoke-MediaAction 'fake' 'next'
Check 'os botões de sempre seguem iguais (tocar/pausar e próxima, sem posição)' @($ok.Toggled, $ok.Skipped, $ok.Ticks.Count) @(1, 1, 0)
$boom = New-FakeSession $true 100
$boom | Add-Member -MemberType ScriptMethod -Name TryChangePlaybackPositionAsync -Force -Value { param($t) throw 'o Windows recusou' }
$script:logs.Clear(); $script:mediaSessions = @{ fake = $boom }; $script:soonCalls = 0
Invoke-MediaAction 'fake' 'seek' 10
Check 'seek: erro do Windows vira log curto (sem o texto do erro) e não derruba o host' @($script:logs.Count, ($script:logs[0] -match 'seek'), ($script:logs[0] -match 'recusou'), $script:soonCalls) @(1, $true, $false, 0)

# O texto do host: canSeek vai na mensagem media e na assinatura (muda o canSeek, reenvia)
$media = Get-FileText 'media.ps1'
Check 'media.ps1: canSeek sai da sessão e entra na assinatura' @(($media -match 'canSeek\s+=\s+\[bool\]\$pb\.Controls\.IsPlaybackPositionEnabled'), ($media -match '\$\(\$_\.canNext\)\|\$\(\$_\.canSeek\)')) @($true, $true)
Check 'notch2.ps1: media passa a posição ao Invoke-MediaAction e peakWatch chama Set-MediaPeak com a janela' @(((Get-FileText 'notch2.ps1') -match 'Invoke-MediaAction \$msg\.id \$msg\.action \$msg\.position'), ((Get-FileText 'notch2.ps1') -match "'peakWatch'\s+\{ Set-MediaPeak \(\[bool\]\`$msg\.on\) \(\[string\]\`$msg\.surface\)")) @($true, $true)
Check 'modules.ps1: peakWatch é do módulo de mídia (desligado nos Ajustes, o host ignora)' ((Get-FileText 'modules.ps1') -match "peakWatch = 'midia'") $true

# ---------- 2. Medidor leve (audio.ps1) com timers e medidor falsos ----------
Add-Type -AssemblyName WindowsBase
# Medidor falso no lugar do C# real: conta Reset e devolve o nível que o teste mandar
Add-Type -TypeDefinition @'
namespace Notch2.Sound {
    public static class Meters {
        public static int ResetCount; public static int Value = 0; public static int Reads;
        public static void Reset() { ResetCount++; }
        public static int Level() { Reads++; return Value; }
    }
}
'@
Import-HostFunctions 'audio.ps1' @('Stop-PeakMeter', 'Send-MediaPeak', 'Stop-MediaPeak', 'Set-MediaPeak')
# Timer falso do medidor da tela Som e da música (o real é um DispatcherTimer; aqui só interessa ligado ou não)
function New-FakeTimer { $t = New-Object psobject -Property @{ IsEnabled = $false; Interval = [TimeSpan]::FromMilliseconds(100) }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false }
    $t }
$peakTimer = New-FakeTimer; $mediaPeakTimer = New-FakeTimer
$script:peaksSent = $null; $script:gameOn = $false
function Reset-Peak { $peakTimer.Stop(); $mediaPeakTimer.Stop(); $script:mediaPeakSurfaces = @{}; $script:mediaPeakSent = -2; $script:sent.Clear(); [Notch2.Sound.Meters]::ResetCount = 0; [Notch2.Sound.Meters]::Reads = 0; [Notch2.Sound.Meters]::Value = 0 }
function Resets { [Notch2.Sound.Meters]::ResetCount }

Reset-Peak
Set-MediaPeak $true
Check 'peakWatch ligado: o timer da música liga e nenhum Reset acontece' @($mediaPeakTimer.IsEnabled, (Resets)) @($true, 0)
Check 'o medidor da música usa o timer próprio (não liga o da tela Som nem o audioWatch)' $peakTimer.IsEnabled $false
Set-MediaPeak $false
Check 'peakWatch desligado: o timer para e os objetos do Windows são soltos (Reset) já que a tela Som não usa' @($mediaPeakTimer.IsEnabled, (Resets)) @($false, 1)

# Os dois medidores dividem os objetos: Reset só quando nenhum dos dois está ligado
Reset-Peak
$peakTimer.Start()   # a tela Som aberta
Set-MediaPeak $true; Set-MediaPeak $false
Check 'tela Som aberta: a música liga e desliga e NENHUM Reset acontece (os objetos são da tela Som também)' @($mediaPeakTimer.IsEnabled, (Resets)) @($false, 0)
Stop-PeakMeter
Check 'a tela Som fecha por último: agora sim o Reset' @($peakTimer.IsEnabled, (Resets)) @($false, 1)
Reset-Peak
Set-MediaPeak $true; $peakTimer.Start()
Stop-PeakMeter
Check 'música ligada e a tela Som fecha: nenhum Reset (a música ainda lê)' @($mediaPeakTimer.IsEnabled, (Resets)) @($true, 0)
Set-MediaPeak $false
Check 'a música desliga por último: Reset' (Resets) 1

# Duas janelas ("Os dois"): cada uma pede a sua; desligar uma não desliga a outra
Reset-Peak
Set-MediaPeak $true 'notch'; Set-MediaPeak $true 'dock'
Check 'duas janelas pedindo: o timer liga e guarda as duas' @($mediaPeakTimer.IsEnabled, ((@($script:mediaPeakSurfaces.Keys) | Sort-Object) -join '+')) @($true, 'dock+notch')
Set-MediaPeak $false 'dock'
Check 'a janela do dock desliga: o timer continua (a principal ainda pede) e sem Reset' @($mediaPeakTimer.IsEnabled, ((@($script:mediaPeakSurfaces.Keys) | Sort-Object) -join '+'), (Resets)) @($true, 'notch', 0)
Set-MediaPeak $false 'dock'
Check 'desligar a janela do dock duas vezes não derruba a da principal' @($mediaPeakTimer.IsEnabled, ((@($script:mediaPeakSurfaces.Keys) | Sort-Object) -join '+')) @($true, 'notch')
Set-MediaPeak $true 'dock'; Set-MediaPeak $false 'notch'
Check 'a principal desliga: o timer continua (a do dock pede)' @($mediaPeakTimer.IsEnabled, ((@($script:mediaPeakSurfaces.Keys) | Sort-Object) -join '+')) @($true, 'dock')
Set-MediaPeak $false 'dock'
Check 'as duas desligaram: o timer para e solta tudo' @($mediaPeakTimer.IsEnabled, (Resets)) @($false, 1)
Reset-Peak
Set-MediaPeak $true 'qualquer-coisa'
Check 'janela desconhecida vale como a principal (lista fechada)' @($script:mediaPeakSurfaces.Keys) @('notch')

# O nível só vai quando muda, como número ou null (sem medidor)
Reset-Peak
[Notch2.Sound.Meters]::Value = 40; Send-MediaPeak; Send-MediaPeak
[Notch2.Sound.Meters]::Value = 41; Send-MediaPeak
[Notch2.Sound.Meters]::Value = -1; Send-MediaPeak; Send-MediaPeak
Check 'mediaPeak: manda só quando muda (40, 41, null) e o -1 do C# vira null' @($script:sent.Count, (@($script:sent | ForEach-Object { if ($null -eq $_.level) { 'null' } else { [string]$_.level } }) -join '/'), (($script:sent | Where-Object { $_.type -ne 'mediaPeak' }).Count)) @(3, '40/41/null', 0)
Check 'mediaPeak: o JSON de null sai como null (não como {})' ((($script:sent[2]) | ConvertTo-Json -Compress)) '{"level":null,"type":"mediaPeak"}'
Set-MediaPeak $true 'dock'   # a janela que entra agora recebe o nível atual mesmo sem mudança
$script:sent.Clear(); [Notch2.Sound.Meters]::Value = -1; Send-MediaPeak
Check 'janela nova recebe o nível atual (o último enviado é esquecido ao ligar)' $script:sent.Count 1

# Modo Jogo: não liga
Reset-Peak; $script:gameOn = $true
Set-MediaPeak $true
Check 'Modo Jogo: peakWatch não liga o medidor' @($mediaPeakTimer.IsEnabled, $script:mediaPeakSurfaces.Count) @($false, 0)
$script:gameOn = $false

# ---------- 3. Texto: ligação com o painel, o sono e a mensagem ----------
$audio = Get-FileText 'audio.ps1'
$window = Get-FileText 'window.ps1'
$sleep = Get-FileText 'sleep.ps1'
Check 'Set-PanelOpen: fechar o painel desliga a janela dele (Set-MediaPeak $false $Surface), só a dele' ($window -match 'Suspend-UiWatches; Set-MediaPeak \$false \$Surface;') $true
Check 'Suspend-UiWatches não mexe no medidor da música (o painel da outra janela segue)' ((Get-FileText 'phone-mirror.ps1') -notmatch 'MediaPeak') $true
Check 'o medidor da música não usa o audioWatch nem relê os aparelhos (só Meters.Level, sem Json)' @(($audio -match 'Meters\]::Level\(\)'), ([regex]::Matches(($audio -split "`n" | Where-Object { $_ -match 'function Send-MediaPeak' -or $_ -match 'Send-MediaPeak' -or $_ -match 'Level\(\)' }) -join "`n", 'Json\(\)').Count)) @($true, 0)
Check 'sleep.ps1: mediaPeakTimer para em light, away, hidden e deep' ($sleep -match "mediaPeakTimer\s+=\s+@\{ light = 'stop'; away = 'stop'; hidden = 'stop'; deep = 'stop'; module = 'midia'") $true
Check 'sleep.ps1: acordar o medidor solta o pedido (Stop-MediaPeak): a interface pede de novo' ($sleep -match "mediaPeakTimer .*wake = \{ Stop-MediaPeak \}") $true

# ---------- 4. C# real (audio.cs) num powershell.exe separado, depois dos tipos do host ----------
# Só lê o pico da saída padrão. Sem aparelho de saída o Level devolve -1 e o Json devolve null: os dois valem
$child = @'
param($hostDir)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $hostDir 'audio.cs')))
$out = @()
$a = [Notch2.Sound.Meters]::Level()
$out += "level:$($a -ge -1 -and $a -le 100)"
$j = [Notch2.Sound.Meters]::Json()
$out += "json:$($null -eq $j -or $j.StartsWith('{""type"":""audioPeaks""'))"
$b = [Notch2.Sound.Meters]::Level()
$out += "level2:$($b -ge -1 -and $b -le 100)"
[Notch2.Sound.Meters]::Reset()
$c = [Notch2.Sound.Meters]::Level()
$out += "depoisDoReset:$($c -ge -1 -and $c -le 100)"
[Notch2.Sound.Meters]::Reset(); [Notch2.Sound.Meters]::Reset()
$out += 'resetDuplo:ok'
$out -join ';'
'@
$childFile = Join-Path ([IO.Path]::GetTempPath()) ("musica-host-" + [guid]::NewGuid().ToString('N') + '.ps1')
[IO.File]::WriteAllText($childFile, $child, (New-Object System.Text.UTF8Encoding $true))
try {
    $result = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $childFile -hostDir $HOST_DIR 2>&1 | Out-String
} finally { Remove-Item $childFile -ErrorAction SilentlyContinue }
Check 'C# real (audio.cs) compila e Level/Json/Reset respondem na ordem certa, sem lançar' $result.Trim() 'level:True;json:True;level2:True;depoisDoReset:True;resetDuplo:ok'

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo passou" -ForegroundColor Green
