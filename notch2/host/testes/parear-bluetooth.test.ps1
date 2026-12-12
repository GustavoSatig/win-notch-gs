# Teste do bluetooth-pair.ps1 e do winrt\bluetooth-pair.cs (Bluetooth › Parear aparelho novo). Nunca pareia nada de verdade.
#   Parte A (este processo): o fluxo das mensagens com uma sessão FALSA (ids desconhecidos, um pareamento por vez, resposta fora do lugar,
#            tempos de busca, de pareamento e da pergunta do PIN, cancelar, parar tudo).
#   Parte B (um powershell.exe separado, depois dos tipos do host): compila o C# de verdade, as regras puras (filtro, tipo, sinal, motivo)
#            e uma busca REAL de 10 s só de leitura (sem Pair; se não há aparelho novo por perto, a lista vem vazia e está certo).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\parear-bluetooth.test.ps1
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

# ===================== Parte A: sessão falsa =====================
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework

# O que o notch2.ps1 e o bluetooth.ps1 dariam de pronto (falsos)
$script:uiSent = New-Object System.Collections.Generic.List[object]
$script:log = New-Object System.Collections.Generic.List[string]
$script:callLog = New-Object System.Collections.Generic.List[string]
$script:radioOn = $true
$script:uiReady = $true
$script:capsCache = @{ btPair = $true }
function Send-ToUi($obj) { $script:uiSent.Add(($obj | ConvertTo-Json -Compress -Depth 5 | ConvertFrom-Json)) }
function Write-NotchLog($msg) { $script:log.Add([string]$msg) }
function Send-Capabilities { $script:callLog.Add('Send-Capabilities') }
function Get-BluetoothRadio { @{ available = $true; on = $script:radioOn } }
function Start-BluetoothRead { $script:callLog.Add('Start-BluetoothRead') }
$btSoon = New-Object psobject
$btSoon | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:callLog.Add('btSoon.Start') }
$btSoon | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:callLog.Add('btSoon.Stop') }

. (Join-Path $HOST_DIR 'bluetooth-pair.ps1')
function Initialize-BluetoothPair { $true }   # a compilação de verdade é a parte B

# Tempos curtos para o teste (as funções leem estas variáveis)
$BTPAIR_SCAN_MS = 400; $BTPAIR_CONFIRM_MS = 300; $BTPAIR_MAX_MS = 700; $BTPAIR_GRACE_MS = 250

function New-Found([string]$key, [string]$name, [string]$kind = 'headset', [bool]$le = $false, [int]$signal = 70) { [pscustomobject]@{ Key = $key; Name = $name; Kind = $kind; Le = $le; Signal = $signal } }
function New-FakeSession {
    $f = [pscustomobject]@{ Scanning = $false; Pairing = $false; Found = @(); StateObj = $null; PairAccepts = $true }
    $f | Add-Member -MemberType ScriptMethod -Name StartScan -Value { $script:callLog.Add('StartScan'); if ($this.Scanning -or $this.Pairing) { return $false }; $this.StateObj = $null; $this.Scanning = $true; $true }
    $f | Add-Member -MemberType ScriptMethod -Name StopScan -Value { $script:callLog.Add('StopScan'); $this.Scanning = $false }
    $f | Add-Member -MemberType ScriptMethod -Name Snapshot -Value { , @($this.Found) }
    $f | Add-Member -MemberType ScriptMethod -Name State -Value { $this.StateObj }
    $f | Add-Member -MemberType ScriptMethod -Name Pair -Value {
        param($key)
        $script:callLog.Add("Pair:$key")   # só a sessão FALSA: o Pair de verdade nunca é chamado
        if ($this.Pairing -or -not ($this.Found | Where-Object { $_.Key -eq $key })) { return $false }
        $this.Scanning = $false; $this.Pairing = $true
        $this.StateObj = [pscustomobject]@{ Key = $key; Name = 'x'; Stage = 'pairing'; Pin = $null; Reason = $null }
        $true
    }
    $f | Add-Member -MemberType ScriptMethod -Name Answer -Value {
        param($accept)
        $script:callLog.Add("Answer:$accept")
        if (-not $this.StateObj -or $this.StateObj.Stage -ne 'confirmPin') { return $false }
        $this.StateObj.Stage = 'pairing'; $this.StateObj.Pin = $null; $true
    }
    $f | Add-Member -MemberType ScriptMethod -Name Cancel -Value {
        param($expired)
        $script:callLog.Add("Cancel:$expired")
        if (-not $this.Pairing) { return }
        if ($expired) { $this.StateObj.Stage = 'failed'; $this.StateObj.Reason = 'timeout'; $this.Pairing = $false } elseif ($this.CompleteCancel) { $this.StateObj = $null; $this.Pairing = $false }
    }
    $f | Add-Member -MemberType ScriptMethod -Name Reset -Value { $script:callLog.Add('Reset'); $this.StateObj = $null; $this.Pairing = $false }
    $f | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $script:callLog.Add('Dispose') }
    $f | Add-Member -NotePropertyName CompleteCancel -NotePropertyValue $true
    $f
}
function Set-Stage($f, [string]$stage, $pin = $null, $reason = $null) {
    $f.StateObj.Stage = $stage; $f.StateObj.Pin = $pin; $f.StateObj.Reason = $reason
    $f.Pairing = $stage -in 'pairing', 'confirmPin', 'showPin'
}
function Take-Calls { $c = $script:callLog.ToArray(); $script:callLog.Clear(); $c }
function Take-Sent { $s = $script:uiSent.ToArray(); $script:uiSent.Clear(); $s }
function Tally { "$(@(Take-Calls).Count)/$(@(Take-Sent).Count)" }   # quantas chamadas e quantas mensagens saíram desde a última conferência
function Msg($type, $props = @{}) { $m = [pscustomobject]@{ type = $type }; foreach ($k in $props.Keys) { $m | Add-Member -NotePropertyName $k -NotePropertyValue $props[$k] }; $m }
function Reset-Test { $script:uiSent.Clear(); $script:callLog.Clear(); $script:log.Clear(); $script:radioOn = $true; $script:btPairSession = New-FakeSession; $script:btFoundKeys = @{}; $script:btFoundSig = ''; $script:btPairSig = ''; Clear-BluetoothPairWatches; $btPairTimer.Stop(); $script:btPairSession }

# ----- arquivos e capacidade -----
Check 'referências: 6 arquivos, todos existem' @((Get-BluetoothPairReferences).Count, @(Get-BluetoothPairReferences | Where-Object { [IO.File]::Exists($_) }).Count) @(6, 6)
Check 'referências: os dois winmd e as DLLs de apoio' (@(Get-BluetoothPairReferences | ForEach-Object { [IO.Path]::GetFileName($_) }) -join ',') 'Windows.Devices.winmd,Windows.Foundation.winmd,System.Runtime.dll,System.Runtime.InteropServices.WindowsRuntime.dll,System.dll,System.Core.dll'
Check 'capacidade: disponível quando os arquivos existem' (Test-BluetoothPairAvailable) $true
$script:btPairBroken = $true
Check 'capacidade: compilação que falhou = indisponível' (Test-BluetoothPairAvailable) $false
$script:btPairBroken = $false
$savedCs = $BTPAIR_CS; $BTPAIR_CS = Join-Path $HOST_DIR 'winrt\nao-existe.cs'
Check 'capacidade: sem o .cs = indisponível' (Test-BluetoothPairAvailable) $false
$BTPAIR_CS = $savedCs

# ----- rádio desligado: não procura -----
$s = Reset-Test
$script:radioOn = $false
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true })
$sent = @(Take-Sent)
Check 'rádio desligado: nenhuma busca começa' (Take-Calls) @()
Check 'rádio desligado: btFound vazio e parado' @($sent.Count, $sent[0].type, $sent[0].scanning, @($sent[0].devices).Count) @(1, 'btFound', $false, 0)

# ----- busca -----
$s = Reset-Test
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true })
$sent = @(Take-Sent)
Check 'busca: começa uma vez' (Take-Calls) @('StartScan')
Check 'busca: manda btFound procurando e vazio' @($sent[0].type, $sent[0].scanning, @($sent[0].devices).Count) @('btFound', $true, 0)
Check 'busca: o timer liga' $btPairTimer.IsEnabled $true
$s.Found = @((New-Found 'n1' 'Fone A' 'headset' $false 70), (New-Found 'n2' 'Mouse B' 'mouse' $true -1))
Update-BluetoothPair
$sent = @(Take-Sent)
Check 'busca: a lista nova vai à interface' @($sent.Count, $sent[0].type, $sent[0].scanning, @($sent[0].devices).Count) @(1, 'btFound', $true, 2)
Check 'busca: aparelho com id, nome, tipo, LE e sinal' @($sent[0].devices[0].id, $sent[0].devices[0].name, $sent[0].devices[0].kind, $sent[0].devices[0].le, $sent[0].devices[0].signal) @('n1', 'Fone A', 'headset', $false, 70)
Check 'busca: sem sinal vai como null' ($null -eq $sent[0].devices[1].signal) $true
Update-BluetoothPair
Check 'busca: lista igual não é mandada de novo' (@(Take-Sent).Count) 0
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true })
Check 'busca: btScan de novo com a busca ligada só reenvia a lista' (Tally) '0/1'

# ----- id desconhecido e um por vez -----
Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n99' })
Check 'btPair com id fora da lista é ignorado' (Tally) '0/0'
Invoke-BluetoothPairAction (Msg 'btPair' @{ id = "n1'; calc" })
Check 'btPair com id esquisito é ignorado' (Tally) '0/0'
Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' })
$sent = @(Take-Sent)
Check 'btPair: pareia o aparelho da lista (a busca para)' (Take-Calls) @('Pair:n1')
Check 'btPair: manda pairing e a lista parada' @($sent[0].type, $sent[0].id, $sent[0].stage, $sent[1].type, $sent[1].scanning) @('btPairState', 'n1', 'pairing', 'btFound', $false)
Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n2' })
Check 'btPair: só um por vez (o segundo é ignorado)' (Tally) '0/0'

# ----- resposta do PIN -----
Invoke-BluetoothPairAction (Msg 'btPairAnswer' @{ id = 'n1'; accept = $true })
Check 'resposta fora de confirmPin é ignorada' (Take-Calls) @()
Set-Stage $s 'confirmPin' '123456'
Update-BluetoothPair
$sent = @(Take-Sent)
Check 'confirmPin: o PIN vai à interface' @($sent[0].type, $sent[0].stage, $sent[0].pin) @('btPairState', 'confirmPin', '123456')
Invoke-BluetoothPairAction (Msg 'btPairAnswer' @{ id = 'n2'; accept = $true })
Check 'resposta para outro aparelho é ignorada' (Take-Calls) @()
Invoke-BluetoothPairAction (Msg 'btPairAnswer' @{ id = 'n1'; accept = $true })
Check 'resposta certa chega ao Windows' (Take-Calls) @('Answer:True')
$sent = @(Take-Sent)
Check 'depois da resposta volta a "pareando" (sem PIN)' @($sent[0].stage, ($null -eq $sent[0].pin)) @('pairing', $true)
Invoke-BluetoothPairAction (Msg 'btPairAnswer' @{ id = 'n1'; accept = $false })
Check 'uma segunda resposta é ignorada (a pergunta já foi respondida)' (@(Take-Sent).Count) 0
[void](Take-Calls)

# ----- mostrar PIN (teclado) e resultado -----
Set-Stage $s 'showPin' '482915'
Update-BluetoothPair
$sent = @(Take-Sent)
Check 'showPin: o PIN vai à interface' @($sent[0].stage, $sent[0].pin) @('showPin', '482915')
Set-Stage $s 'paired'
Update-BluetoothPair
$sent = @(Take-Sent)
Check 'pareou: manda paired' @($sent[0].stage, ($null -eq $sent[0].reason)) @('paired', $true)
Check 'pareou: relê os pareados agora e daqui a pouco' (Take-Calls) @('Start-BluetoothRead', 'btSoon.Stop', 'btSoon.Start')
Check 'pareou: o timer para' $btPairTimer.IsEnabled $false
Update-BluetoothPair
Check 'pareou: nada é mandado de novo' (@(Take-Sent).Count) 0

# ----- falhas -----
$s = Reset-Test
$s.Found = @((New-Found 'n1' 'Fone A'))
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); [void](Take-Sent); [void](Take-Calls)
Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' }); [void](Take-Sent); [void](Take-Calls)
Set-Stage $s 'failed' $null 'needsPin'
Update-BluetoothPair
$sent = @(Take-Sent)
Check 'falhou: manda failed com o motivo' @($sent[0].stage, $sent[0].reason) @('failed', 'needsPin')
Check 'falhou: não relê os pareados' (Take-Calls) @()
Check 'falhou: o timer para' $btPairTimer.IsEnabled $false

# ----- tempos -----
# pergunta do PIN sem resposta: recusa pelo tempo (Cancel com expired)
$s = Reset-Test
$s.Found = @((New-Found 'n1' 'Fone A'))
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' }); [void](Take-Sent); [void](Take-Calls)
Set-Stage $s 'confirmPin' '111222'
Update-BluetoothPair
Start-Sleep -Milliseconds 350
Update-BluetoothPair
Check 'PIN sem resposta em 30 s (aqui 300 ms): cancela como tempo esgotado' (Take-Calls) @('Cancel:True')
$sent = @(Take-Sent)
Check 'PIN sem resposta: a interface recebe failed/timeout' @($sent[-1].stage, $sent[-1].reason) @('failed', 'timeout')
# pareamento passando de 60 s (aqui 700 ms)
$s = Reset-Test
$s.Found = @((New-Found 'n1' 'Fone A'))
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' }); [void](Take-Sent); [void](Take-Calls)
Start-Sleep -Milliseconds 750
Update-BluetoothPair
Check 'pareamento acima do máximo: cancela como tempo esgotado' (Take-Calls) @('Cancel:True')
# Windows que não termina o pedido cancelado: larga depois da folga e avisa timeout
$s = Reset-Test
$s.CompleteCancel = $false
$s | Add-Member -MemberType ScriptMethod -Name Cancel -Force -Value { param($expired); $script:callLog.Add("Cancel:$expired") }
$s.Found = @((New-Found 'n1' 'Fone A'))
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' }); [void](Take-Sent); [void](Take-Calls)
Start-Sleep -Milliseconds 750
Update-BluetoothPair
Start-Sleep -Milliseconds 300
Update-BluetoothPair
$got = Take-Calls
Check 'pedido que não termina: depois da folga o pedido é largado (Reset)' @(($got -contains 'Cancel:True'), ($got -contains 'Reset')) @($true, $true)
$sent = @(Take-Sent)
Check 'pedido que não termina: a interface recebe failed/timeout' @($sent[-1].stage, $sent[-1].reason) @('failed', 'timeout')
Check 'pedido que não termina: o timer para' $btPairTimer.IsEnabled $false
# busca acaba sozinha em 30 s (aqui 400 ms)
$s = Reset-Test
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); [void](Take-Sent); [void](Take-Calls)
Start-Sleep -Milliseconds 450
Update-BluetoothPair
Check 'busca passando de 30 s: para sozinha' (Take-Calls) @('StopScan')
$sent = @(Take-Sent)
Check 'busca passando de 30 s: avisa que parou' @($sent[-1].type, $sent[-1].scanning) @('btFound', $false)
Check 'busca passando de 30 s: o timer para' $btPairTimer.IsEnabled $false

# ----- cancelar -----
$s = Reset-Test
$s.Found = @((New-Found 'n1' 'Fone A'))
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' }); [void](Take-Sent); [void](Take-Calls)
Invoke-BluetoothPairAction (Msg 'btPairCancel')
Check 'btPairCancel: cancela (sem ser tempo esgotado)' (Take-Calls) @('Cancel:False')
Update-BluetoothPair
Check 'btPairCancel: cancelado não vira erro na interface' (@(Take-Sent).Count) 0
Check 'btPairCancel: o timer para' $btPairTimer.IsEnabled $false
# depois do cancelamento a busca volta
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true })
Check 'depois de cancelar, a busca volta' (Take-Calls) @('StartScan')
[void](Take-Sent)
# cancelar sem nada em andamento só esquece o resultado
$s = Reset-Test
$s.StateObj = [pscustomobject]@{ Key = 'n1'; Name = 'x'; Stage = 'failed'; Pin = $null; Reason = 'rejected' }
Invoke-BluetoothPairAction (Msg 'btPairCancel')
Check 'btPairCancel com resultado pronto: só esquece (Reset)' (Take-Calls) @('Reset')

# ----- btScan desligado -----
$s = Reset-Test
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); [void](Take-Sent); [void](Take-Calls)
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $false })
$sent = @(Take-Sent)
Check 'btScan off: para a busca e avisa' @((Take-Calls), $sent[-1].scanning) @('StopScan', $false)
Check 'btScan off: o timer para' $btPairTimer.IsEnabled $false
# btScan off durante um pareamento não derruba o pareamento
$s = Reset-Test
$s.Found = @((New-Found 'n1' 'Fone A'))
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); Invoke-BluetoothPairAction (Msg 'btPair' @{ id = 'n1' }); [void](Take-Sent); [void](Take-Calls)
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $false })
Check 'btScan off durante o pareamento é ignorado' (Take-Calls) @()

# ----- parar tudo (tela fechada, módulo desligado, host saindo) -----
$s = Reset-Test
Invoke-BluetoothPairAction (Msg 'btScan' @{ on = $true }); [void](Take-Sent); [void](Take-Calls)
Stop-BluetoothPair
Check 'Stop-BluetoothPair: solta a sessão do Windows' @((Take-Calls), ($null -eq $script:btPairSession), $btPairTimer.IsEnabled) @('Dispose', $true, $false)
Stop-BluetoothPair
Check 'Stop-BluetoothPair: sem sessão não faz nada' (Tally) '0/0'
Set-BluetoothPairAnswer 'n1' $true; Start-BluetoothPairing 'n1'; Stop-BluetoothPairing
Check 'sem sessão, nenhuma mensagem solta é aceita' (Tally) '0/0'

# ----- ligação com o resto do host (texto dos arquivos) -----
$notch = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1 carrega o bluetooth-pair.ps1 depois do bluetooth.ps1' ($notch.IndexOf("'bluetooth.ps1'") -ge 0 -and $notch.IndexOf("'bluetooth-pair.ps1'") -gt $notch.IndexOf("'bluetooth.ps1'")) $true
Check 'notch2.ps1 manda as 4 mensagens para Invoke-BluetoothPairAction' ([regex]::IsMatch($notch, "'btScan', 'btPair', 'btPairAnswer', 'btPairCancel' \} \{ Invoke-BluetoothPairAction")) $true
$bt = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'bluetooth.ps1'))
Check 'bluetooth.ps1: fechar a tela e desligar o módulo param a busca e o pareamento' ([regex]::Matches($bt, 'Stop-BluetoothPair').Count) 2

# ===================== Parte B: C# de verdade num powershell.exe separado =====================
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch-btpair-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $bad = Join-Path $tmp 'quebrado.cs'
    [IO.File]::WriteAllText($bad, 'namespace Notch2.BtPair { esta linha nao compila }')
    $child = Join-Path $tmp 'filho.ps1'
    $childText = @'
param([string]$HostDir, [string]$BadCs)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$script:failures = 0
$script:log = New-Object System.Collections.Generic.List[string]
$script:capCalls = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:log.Add([string]$msg) }
function Send-Capabilities { $script:capCalls++ }
function Send-ToUi($obj) { }
function Get-BluetoothRadio { @{ available = $true; on = $true } }
function Start-BluetoothRead { }

# Os tipos do host primeiro (a mesma ordem do notch2.ps1): o tipo novo não pode brigar com nenhum deles
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HostDir 'native.cs')))
. (Join-Path $HostDir 'cs-bundle.ps1')
Check 'tipos do host compilados juntos' (@($script:csBundled).Count -gt 10) $true
$script:log.Clear()
$btSoon = New-Object psobject
$btSoon | Add-Member -MemberType ScriptMethod -Name Start -Value { }
$btSoon | Add-Member -MemberType ScriptMethod -Name Stop -Value { }
$script:uiReady = $true
$script:capsCache = @{ btPair = $true }
. (Join-Path $HostDir 'bluetooth-pair.ps1')

# ----- compilação que falha: capacidade cai e o log diz por quê -----
Check 'antes de compilar o tipo não existe' ([bool]('Notch2.BtPair.Session' -as [type])) $false
$goodCs = $BTPAIR_CS
$BTPAIR_CS = $BadCs
Check 'compilar arquivo quebrado devolve falso' (Initialize-BluetoothPair) $false
Check 'compilação que falhou: btPair indisponível' @($script:btPairBroken, (Test-BluetoothPairAvailable)) @($true, $false)
Check 'compilação que falhou: a capacidade é refeita e mandada de novo' @($script:capCalls, $script:capsCache.ContainsKey('btPair')) @(1, $false)
Check 'compilação que falhou: uma linha no log' (@($script:log | Where-Object { $_ -like 'Bluetooth (parear, compilar):*CS*' }).Count) 1
Check 'compilação que falhou: nada de tipo pela metade' ([bool]('Notch2.BtPair.Session' -as [type])) $false
Check 'depois de falhar não tenta de novo' (Initialize-BluetoothPair) $false
Start-BluetoothPairScan
Check 'btScan com compilação quebrada: sem sessão' ($null -eq $script:btPairSession) $true

# ----- compilação de verdade -----
$script:btPairBroken = $false
$BTPAIR_CS = $goodCs
$sw = [Diagnostics.Stopwatch]::StartNew()
Check 'compila o bluetooth-pair.cs' (Initialize-BluetoothPair) $true
Write-Host "      (compilou em $($sw.ElapsedMilliseconds) ms)"
Check 'o tipo existe e a capacidade volta' @([bool]('Notch2.BtPair.Session' -as [type]), (Test-BluetoothPairAvailable)) @($true, $true)
Check 'segunda chamada não compila de novo' (Initialize-BluetoothPair) $true
$Rules = [Notch2.BtPair.Rules]

# ----- filtro e propriedades -----
$f = $Rules::Filter()
Check 'filtro: Bluetooth clássico e LE' @($f.Contains('{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}'), $f.Contains('{bb7bb05e-5972-42b5-94fc-76eaa7084d49}')) @($true, $true)
Check 'filtro: só não pareados, na forma que o Windows aceita (IsPaired:=False dá "Full text search is not supported")' @($f.Contains('System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#False'), $f.Contains('IsPaired:=False')) @($true, $false)
Check 'propriedades pedidas: sinal, classe, aparência, pode parear e conectável' (@($Rules::Properties()) -join ',') 'System.Devices.Aep.ProtocolId,System.Devices.Aep.SignalStrength,System.Devices.Aep.CanPair,System.Devices.Aep.Bluetooth.Cod.Major,System.Devices.Aep.Bluetooth.Cod.Minor,System.Devices.Aep.Bluetooth.Le.Appearance.Category,System.Devices.Aep.Bluetooth.Le.Appearance.Subcategory,System.Devices.Aep.Bluetooth.Le.IsConnectable'

# ----- nome que dá para mostrar -----
foreach ($case in @(@('Razer Barracuda X (BT)', $true), @('Fone', $true), @('AA:BB:CC:DD:EE', $true), @('', $false), @('   ', $false), @('AA:BB:CC:DD:EE:FF', $false), @('aa-bb-cc-dd-ee-ff', $false), @(' 11:22:33:44:55:66 ', $false))) {
    Check "nome '$($case[0])'" ($Rules::IsUsableName($case[0])) $case[1]
}
Check 'nome nulo' ($Rules::IsUsableName($null)) $false

# ----- tipo do aparelho (classe do clássico: major, minor de 6 bits; LE: categoria e subcategoria; -1 = não informado) -----
$kinds = @(
    @('fone (major 4, minor 1)',       @($false, 4, 1, -1, -1, 'QCY H3'),                 'headset'),
    @('celular (major 2)',             @($false, 2, 3, -1, -1, 'Aparelho'),                'phone'),
    @('teclado (periférico, tipo 1)',  @($false, 5, 16, -1, -1, 'X'),                      'keyboard'),
    @('mouse (periférico, tipo 2)',    @($false, 5, 32, -1, -1, 'X'),                      'mouse'),
    @('teclado com mouse (tipo 3)',    @($false, 5, 48, -1, -1, 'X'),                      'keyboard'),
    @('joystick (periférico, 1)',      @($false, 5, 1, -1, -1, 'X'),                       'controller'),
    @('gamepad (periférico, 2)',       @($false, 5, 2, -1, -1, 'X'),                       'controller'),
    @('LE teclado (HID, 1)',           @($true, -1, 0, 15, 1, 'K380'),                     'keyboard'),
    @('LE mouse (HID, 2)',             @($true, -1, 0, 15, 2, 'M720'),                     'mouse'),
    @('LE joystick (HID, 3)',          @($true, -1, 0, 15, 3, 'X'),                        'controller'),
    @('LE gamepad (HID, 4)',           @($true, -1, 0, 15, 4, 'X'),                        'controller'),
    @('LE celular (categoria 1)',      @($true, -1, 0, 1, 0, 'X'),                         'phone'),
    @('classe desconhecida, nome teclado', @($false, 1, 0, -1, -1, 'Meu Teclado BT'),      'keyboard'),
    @('sem classe, nome controle',     @($false, -1, 0, -1, -1, 'DualSense Wireless Controller'), 'controller'),
    @('LE sem aparência, nome mouse',  @($true, -1, 0, -1, -1, 'MX Master Mouse'),         'mouse'),
    @('sem nada e nome de fone',       @($true, -1, 0, -1, -1, 'Redmi Buds 6 Lite'),       'headset'),
    @('sem nada',                      @($false, -1, 0, -1, -1, 'Coisa'),                  'other'),
    @('nome nulo',                     @($false, -1, 0, -1, -1, $null),                    'other')
)
foreach ($k in $kinds) { $a = $k[1]; Check "tipo: $($k[0])" ($Rules::Kind($a[0], $a[1], $a[2], $a[3], $a[4], $a[5])) $k[2] }

# ----- sinal (RSSI em dBm -> 0 a 100, em passos de 10) -----
foreach ($case in @(@(0, -1), @(127, -1), @(-30, 100), @(-40, 100), @(-60, 70), @(-70, 50), @(-75, 40), @(-85, 30), @(-90, 20), @(-100, 0), @(-127, 0))) {
    Check "sinal $($case[0]) dBm" ($Rules::SignalPercent($case[0])) $case[1]
}

# ----- motivo da falha (DevicePairingResultStatus) -----
$reasons = @(
    @('Paired',                        @(0, $false, $false),  $null),
    @('AlreadyPaired',                 @(3, $false, $false),  $null),
    @('pareou apesar de o tempo estourar', @(0, $false, $true), $null),
    @('NotReadyToPair',                @(1, $false, $false),  'notReady'),
    @('AuthenticationTimeout',         @(7, $false, $false),  'timeout'),
    @('ConnectionRejected',            @(4, $false, $false),  'rejected'),
    @('AuthenticationNotAllowed',      @(8, $false, $false),  'rejected'),
    @('PairingCanceled',               @(14, $false, $false), 'rejected'),
    @('RejectedByHandler',             @(17, $false, $false), 'rejected'),
    @('RequiredHandlerNotRegistered',  @(16, $false, $false), 'needsPin'),
    @('pediu PIN digitado (recusado)', @(17, $true, $false),  'needsPin'),
    @('tempo nosso estourou',          @(14, $false, $true),  'timeout'),
    @('tempo nosso estourou (recusado)', @(17, $false, $true), 'timeout'),
    @('Failed',                        @(19, $false, $false), 'failed'),
    @('AuthenticationFailure',         @(9, $false, $false),  'failed'),
    @('HardwareFailure',               @(6, $false, $false),  'failed'),
    @('AccessDenied',                  @(12, $false, $false), 'failed'),
    @('NotPaired',                     @(2, $false, $false),  'failed')
)
foreach ($r in $reasons) { $a = $r[1]; Check "motivo: $($r[0])" ($Rules::Reason($a[0], $a[1], $a[2])) $r[2] }

# ----- sessão de verdade, só leitura -----
$s = New-Object Notch2.BtPair.Session
Check 'sessão nova: sem busca, sem pareamento, sem estado' @($s.Scanning, $s.Pairing, ($null -eq $s.State())) @($false, $false, $true)
Check 'sessão: pareamento com chave desconhecida é recusado (nada é pareado)' @($s.Pair('n99'), $s.Pairing) @($false, $false)
Check 'sessão: resposta sem pergunta é recusada' $s.Answer($true) $false
$s.Cancel($false); $s.Reset()
Check 'sessão: cancelar e esquecer sem nada em andamento não dá erro' @($s.Scanning, $s.Pairing) @($false, $false)
$paired = @{}
try {
    $reader = [Notch2.Battery.Reader]::PairedAsync()
    if ($reader.Wait(15000)) { foreach ($d in $reader.Result) { $paired[$d.Name] = $true } }
} catch { Write-Host "      (pareados não lidos: $($_.Exception.Message))" }
Write-Host "      (busca real de 10 s, só leitura; já pareados: $($paired.Count))"
Check 'busca real: começa' $s.StartScan() $true
Check 'busca real: uma segunda busca em cima é recusada' $s.StartScan() $false
$seen = @{}
$sw = [Diagnostics.Stopwatch]::StartNew()
while ($sw.ElapsedMilliseconds -lt 10000) {
    foreach ($d in $s.Snapshot()) { $seen["$($d.Key)|$($d.Name)|$($d.Kind)|$($d.Le)|$($d.Signal)"] = $d }
    Start-Sleep -Milliseconds 400
}
Check 'busca real: ainda procurando depois de 10 s (quem para é o host, aos 30 s)' $s.Scanning $true
$snap = @($s.Snapshot())
Write-Host "      (achou $($snap.Count) aparelho(s) novo(s); nomes vistos: $((($seen.Values | ForEach-Object { $_.Name }) | Select-Object -Unique) -join ', '))"
Check 'busca real: no máximo 30 aparelhos' ($snap.Count -le 30) $true
Check 'busca real: todos com nome, tipo válido e sinal de -1 a 100' (@($snap | Where-Object { -not $_.Name -or $_.Kind -notin 'mouse', 'keyboard', 'headset', 'controller', 'phone', 'other' -or $_.Signal -lt -1 -or $_.Signal -gt 100 }).Count) 0
Check 'busca real: chaves opacas n<número>' (@($snap | Where-Object { $_.Key -notmatch '^n\d+$' }).Count) 0
Check 'busca real: nenhum já pareado aparece (o filtro é de não pareados)' (@($seen.Values | Where-Object { $paired.ContainsKey($_.Name) }).Count) 0
$order = @($snap | ForEach-Object { $_.Signal })
Check 'busca real: do sinal mais forte ao mais fraco' (($order -join ',') -ceq ((@($order | Sort-Object -Descending)) -join ',')) $true
$s.StopScan()
Check 'busca real: StopScan para' $s.Scanning $false
Check 'busca real: depois de parar o estado continua nulo (nada foi pareado)' ($null -eq $s.State()) $true
$s.Dispose()
Check 'Dispose não deixa busca nem pareamento' @($s.Scanning, $s.Pairing) @($false, $false)

# ----- o módulo com o tipo de verdade (o btScan pelo host real, sem aparelho) -----
$script:btPairSession = $null
$sent = New-Object System.Collections.Generic.List[object]
function Send-ToUi($obj) { $sent.Add($obj) }
Start-BluetoothPairScan
Check 'host: btScan cria a sessão e procura' @(($null -ne $script:btPairSession), $script:btPairSession.Scanning, $sent[0].type, $sent[0].scanning) @($true, $true, 'btFound', $true)
Check 'host: o timer liga' $btPairTimer.IsEnabled $true
Update-BluetoothPair
Stop-BluetoothPair
Check 'host: Stop-BluetoothPair solta tudo' @(($null -eq $script:btPairSession), $btPairTimer.IsEnabled) @($true, $false)

if ($script:failures) { Write-Host "FILHO: $($script:failures) falha(s)"; exit 1 }
Write-Host 'FILHO: tudo ok'
exit 0
'@
    [IO.File]::WriteAllText($child, $childText, (New-Object System.Text.UTF8Encoding($true)))
    $out = @(& "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $child -HostDir $HOST_DIR -BadCs $bad 2>&1 | ForEach-Object { [string]$_ })
    foreach ($line in $out) { Write-Host $line }
    $childFails = @($out | Where-Object { $_ -like 'FALHA *' }).Count
    Check 'parte B (powershell.exe separado) terminou sem falha' @($childFails, ($out | Where-Object { $_ -like 'FILHO:*' })) @(0, 'FILHO: tudo ok')
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
