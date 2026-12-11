# Teste do aviso próprio das teclas de volume (osd-keys.cs e osd-keys.ps1): o Decider real (volume, repetição, mudo, tecla injetada, SELF_MAGIC, pausa),
# o Worker com um volume falso na memória (passo, mudo, tira do mudo, junta teclas seguradas, falha = tecla devolvida ao Windows) e as funções reais do
# osd-keys.ps1 (Get-KeyOsdPause, Sync-KeyOsd, Receive-KeyOsd) com um gancho falso: jogo, tela cheia e anti-cheat soltam o gancho.
# Nenhuma tecla é injetada de verdade, nenhum gancho real, nenhum volume real, nenhum config.json. O marcador aviso-teclas-teste.ativo vive numa pasta temporária.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\aviso-teclas.test.ps1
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
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

Add-Type -AssemblyName WindowsBase
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'osd-keys.cs')))

$TMP = Join-Path ([IO.Path]::GetTempPath()) ("teste-aviso-teclas-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TMP | Out-Null
$KEYOSD_TEST_FLAG = Join-Path $TMP 'aviso-teclas-teste.ativo'
Set-Content -Path $KEYOSD_TEST_FLAG -Value '' -Encoding ASCII

try {
    # ---------- 1. Decider real ----------
    $T = [Notch2.KeyOsd.Decider]::TEST_MAGIC
    $SELF = [Notch2.KeyOsd.Decider]::SELF_MAGIC
    $UP = 0xAF; $DOWN = 0xAE; $MUTE = 0xAD
    function New-TestDecider { $d = New-Object Notch2.KeyOsd.Decider; $d.AcceptTestInjected = $true; $d }
    function Sig($r) { "$($r.Swallow)/$($r.Action)" }
    function Ev($d, [int]$vk, [bool]$up, [long]$extra = $T) { $d.OnKey($vk, $up, $true, $extra) }

    $d = New-TestDecider
    Check 'volume +: engole e pede a ação 1' (Sig (Ev $d $UP $false)) 'True/1'
    Check 'volume +: soltar também é engolido, sem ação' (Sig (Ev $d $UP $true)) 'True/0'
    Check 'volume -: engole e pede a ação 2' (Sig (Ev $d $DOWN $false)) 'True/2'
    Check 'volume -: soltar é engolido' (Sig (Ev $d $DOWN $true)) 'True/0'
    Check 'volume + segurado: cada repetição é um passo' @((Sig (Ev $d $UP $false)), (Sig (Ev $d $UP $false)), (Sig (Ev $d $UP $false))) @('True/1', 'True/1', 'True/1')
    [void](Ev $d $UP $true)
    Check 'mudo: engole e pede a ação 3' (Sig (Ev $d $MUTE $false)) 'True/3'
    Check 'mudo segurado: a repetição é engolida sem ligar e desligar de novo' (Sig (Ev $d $MUTE $false)) 'True/0'
    Check 'mudo: soltar é engolido' (Sig (Ev $d $MUTE $true)) 'True/0'
    Check 'mudo apertado de novo depois de soltar: vale outra vez' (Sig (Ev $d $MUTE $false)) 'True/3'
    [void](Ev $d $MUTE $true)
    Check 'outra tecla (A) passa' (Sig (Ev $d 0x41 $false)) 'False/0'
    Check 'tecla de mídia (próxima faixa, 0xB0) passa' (Sig (Ev $d 0xB0 $false)) 'False/0'
    Check 'tecla de microfone/outras (0xB3 play) passam' (Sig (Ev $d 0xB3 $false)) 'False/0'
    Check 'tecla reinjetada pelo próprio host (SELF_MAGIC) passa' (Sig (Ev $d $UP $false $SELF)) 'False/0'
    Check 'tecla injetada por outro programa (extraInfo 0) passa' (Sig (Ev $d $UP $false 0)) 'False/0'
    $dNoTest = New-Object Notch2.KeyOsd.Decider
    Check 'sem o marcador de teste, nem a marca de teste vale como tecla física' (Sig ($dNoTest.OnKey($UP, $false, $true, $T))) 'False/0'
    Check 'tecla física (não injetada) vale' (Sig ($dNoTest.OnKey($UP, $false, $false, 0))) 'True/1'
    [void]$dNoTest.OnKey($UP, $true, $false, 0)

    # Pausa: tudo volta ao Windows; o "soltar" de uma tecla engolida antes da pausa ainda é engolido
    $d = New-TestDecider
    [void](Ev $d $UP $false)
    $d.Enabled = $false
    Check 'pausado: volume + passa' (Sig (Ev $d $DOWN $false)) 'False/0'
    Check 'pausado: mudo passa' (Sig (Ev $d $MUTE $false)) 'False/0'
    Check 'pausado: o soltar de uma tecla engolida antes ainda é engolido (o Windows não vê soltar sem apertar)' (Sig (Ev $d $UP $true)) 'True/0'
    Check 'pausado: soltar de tecla que passou também passa' (Sig (Ev $d $DOWN $true)) 'False/0'
    $d.Enabled = $true
    Check 'despausado: volta a engolir' (Sig (Ev $d $UP $false)) 'True/1'

    # ---------- 2. Worker com volume falso ----------
    $audio = New-Object Notch2.KeyOsd.MemoryAudio
    $audio.Level = 40
    $w = New-Object Notch2.KeyOsd.Worker($audio, $null, $null)
    $w.Enqueue(1); [void]$w.Drain(1000)
    $n = $w.Notices()
    Check 'volume +: um passo de 2 pontos e um aviso' @($audio.Level, $n.Count, $n[0].Percent, $n[0].Muted, $n[0].Mute) @(42, 1, 42, $false, $false)
    $w.Enqueue(2); [void]$w.Drain(1000)
    Check 'volume -: um passo para baixo' @($audio.Level, $w.Notices()[1].Percent) @(40, 40)
    $w.Enqueue(3); [void]$w.Drain(1000)
    $last = $w.Notices()[2]
    Check 'mudo: liga o mudo e o aviso diz que foi o mudo' @($audio.Muted, $last.Mute, $last.Muted, $last.Percent) @($true, $true, $true, 40)
    $w.Enqueue(1); [void]$w.Drain(1000)
    $last = $w.Notices()[3]
    Check 'volume + com mudo: tira do mudo e sobe' @($audio.Muted, $audio.Level, $last.Muted, $last.Mute) @($false, 42, $false, $false)
    $w.Enqueue(3); $w.Enqueue(3); [void]$w.Drain(1000)
    Check 'mudo duas vezes seguidas: volta ao que era' $audio.Muted $false
    # Volume nos limites
    $audio.Level = 99; $w.Enqueue(1); $w.Enqueue(1); [void]$w.Drain(1000)
    Check 'teto: nunca passa de 100' $audio.Level 100
    $audio.Level = 1; $w.Enqueue(2); $w.Enqueue(2); [void]$w.Drain(1000)
    Check 'piso: nunca passa de 0' $audio.Level 0
    # Tecla segurada: vários passos juntos, o valor final vale (o número de avisos pode ser menor que o de passos)
    $audio.Level = 20
    $before = @($w.Notices()).Count
    1..10 | ForEach-Object { $w.Enqueue(1) }; [void]$w.Drain(2000)
    Check 'segurar o volume +: dez passos feitos, volume final 40' $audio.Level 40
    $all = @($w.Notices())
    $added = $all.Count - $before
    Check 'segurar: o último aviso tem o volume final' $all[$all.Count - 1].Percent 40
    Check 'segurar: no máximo um aviso por passo, pelo menos um' @(($added -ge 1), ($added -le 10)) @($true, $true)
    Check 'nada foi devolvido ao Windows até aqui' $w.Reinjected().Count 0

    # Falha do Core Audio: a tecla volta ao Windows e nenhum aviso é mandado
    $broken = New-Object Notch2.KeyOsd.MemoryAudio
    $broken.Fail = $true
    $w2 = New-Object Notch2.KeyOsd.Worker($broken, $null, $null)
    $w2.Enqueue(1); $w2.Enqueue(2); $w2.Enqueue(3); [void]$w2.Drain(1000)
    Check 'sem áudio: as três teclas voltam ao Windows (+ = 0xAF, - = 0xAE, mudo = 0xAD)' @($w2.Reinjected()) @(0xAF, 0xAE, 0xAD)
    Check 'sem áudio: nenhum aviso' $w2.Notices().Count 0
    $w2.Dispose(); $w.Dispose()
    Start-Sleep -Milliseconds 100
    Check 'Dispose: a thread do Worker termina' @($w.Alive, $w2.Alive) @($false, $false)

    # ---------- 3. osd-keys.ps1 com gancho falso: ajuste, jogo, tela cheia e anti-cheat ----------
    foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'osd-keys.ps1') @('Get-KeyOsdPause', 'Sync-KeyOsd', 'Stop-KeyOsdHook', 'Stop-KeyOsd', 'Receive-KeyOsd'))) { . $fn }
    function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
    function Send-ToUi($obj) { $script:sent.Add($obj) }
    $script:controls = 0
    function Send-Controls { $script:controls++ }
    function New-FakeTimer {
        $t = New-Object psobject -Property @{ IsEnabled = $false }
        $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true }
        $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false }
        $t
    }
    $script:anticheat = $false
    function Test-WinKeyAnticheat { $script:anticheat }
    function New-KeyOsdHook {
        $h = New-Object psobject -Property @{ Decider = (New-Object Notch2.KeyOsd.Decider); Installed = $true; Disposed = $false }
        $h | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }
        $h
    }
    $script:keyOsdWatch = New-FakeTimer
    $script:keyOsdHook = $null
    $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
    $script:notchSettings = [pscustomobject]@{ avisoTeclas = $true }

    Check 'tudo normal: sem pausa' (Get-KeyOsdPause) $null
    Sync-KeyOsd
    Check 'ajuste ligado: o gancho liga e o vigia roda' @(($null -ne $script:keyOsdHook), $script:keyOsdWatch.IsEnabled) @($true, $true)
    $hookBefore = $script:keyOsdHook
    $script:gameOn = $true; Sync-KeyOsd
    Check 'Modo Jogo: gancho solto (as teclas voltam ao Windows)' @(($null -eq $script:keyOsdHook), $hookBefore.Disposed, (Get-KeyOsdPause)) @($true, $true, 'game')
    $script:gameOn = $false; Sync-KeyOsd
    Check 'saiu do Modo Jogo: gancho de novo' ($null -ne $script:keyOsdHook) $true
    $script:fullscreen = $true; Sync-KeyOsd
    Check 'tela cheia: gancho solto' @(($null -eq $script:keyOsdHook), (Get-KeyOsdPause)) @($true, 'fullscreen')
    $script:fullscreen = $false; Sync-KeyOsd
    $script:anticheat = $true; Sync-KeyOsd
    Check 'anti-cheat aberto: gancho solto' @(($null -eq $script:keyOsdHook), (Get-KeyOsdPause)) @($true, 'anticheat')
    $script:anticheat = $false; Sync-KeyOsd
    $script:uiReady = $false; Sync-KeyOsd
    Check 'interface não pronta: gancho solto' @(($null -eq $script:keyOsdHook), (Get-KeyOsdPause)) @($true, 'noUi')
    $script:uiReady = $true; Sync-KeyOsd
    $script:notchSettings.avisoTeclas = $false; Sync-KeyOsd
    Check 'ajuste desligado: gancho solto e o vigia para' @(($null -eq $script:keyOsdHook), $script:keyOsdWatch.IsEnabled, (Get-KeyOsdPause)) @($true, $false, 'off')
    $script:notchSettings = [pscustomobject]@{ nada = 1 }
    Check 'config antiga sem a chave: vale ligado' (Get-KeyOsdPause) $null
    Sync-KeyOsd
    Stop-KeyOsd
    Check 'Stop-KeyOsd solta tudo' @(($null -eq $script:keyOsdHook), $script:keyOsdWatch.IsEnabled) @($true, $false)

    # Resultado do gancho vira a mensagem da interface e atualiza os controles
    $script:sent.Clear(); $script:controls = 0
    Receive-KeyOsd $false 42 $false
    Check 'volume: mensagem keyOsd volume 42' @($script:sent[0].type, $script:sent[0].kind, $script:sent[0].value, $script:sent[0].muted) @('keyOsd', 'volume', 42, $false)
    Receive-KeyOsd $true 42 $true
    Check 'mudo: mensagem keyOsd mute, muted true' @($script:sent[1].kind, $script:sent[1].muted) @('mute', $true)
    Check 'cada resultado atualiza os controles (Send-Controls)' $script:controls 2
} finally {
    Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
