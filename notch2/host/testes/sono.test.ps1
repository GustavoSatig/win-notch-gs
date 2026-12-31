# Teste do sono em jogo, tela cheia e tela bloqueada ou apagada (sleep.ps1): níveis, timers pausados e devolvidos, lista branca (reserva do
# dock), fila de mensagens por tipo, WebView2 sem mensagem no deep, acordar sem resposta (refazer e reiniciar), NOTCH_SLEEP=0, o away (sinais,
# celular olhando, junto com Modo Jogo e tela cheia, conferência) e as costuras nos outros arquivos.
# Windows e WebView2 falsos: nada de timer rodando de verdade. A única janela é a de mensagens do session-watch.cs (nunca mostrada), que
# recebe sinais falsos: nada de bloquear a tela, apagar o monitor ou simular teclado.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\sono.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o host, com o Windows falso -----
Add-Type -AssemblyName WindowsBase   # o DispatcherTimer do wake e da conferência do suspend (só são criados, nunca rodam)
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function New-FakeTimer([string]$name, [bool]$on = $true, [double]$seconds = 5) {
    $t = New-Object psobject -Property @{ Name = $name; IsEnabled = $on; Interval = [TimeSpan]::FromSeconds($seconds) }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true; $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false; $script:calls.Add("$($this.Name).Stop") }
    $t
}
$MEDIA_INTERVAL_MS = 1500; $MEDIA_CLOSED_MS = 3000; $BATTERY_EVERY_MIN = 2
$script:panelOpen = $false; $script:uiReady = $true; $script:dockOn = $true; $script:trayWatching = $true
$script:notchSettings = @{ fechado = @{ sistema = $true; bateria = $true } }
function Test-SurfaceItemOn([string]$id) { [bool]$script:notchSettings.fechado[@{ system = 'sistema'; battery = 'bateria' }[$id]] }   # o do settings.ps1, sem o resto dele
function Test-MiniPowerNeeded { Test-SurfaceItemOn 'battery' }   # idem: sem os segundos do relógio
$script:batteryAt = (Get-Date).AddMinutes(-10)
$script:desktopAsk = $null
$script:gameOn = $false; $script:fullscreen = $false; $script:notchFsHidden = $false; $script:fsGame = $false
$script:modulesOff = @{}
function Test-ModuleOn([string]$key) { -not $script:modulesOff[$key] }
foreach ($fn in 'Stop-MediaPeak', 'Reset-MediaCache', 'Update-Media', 'Send-MiniSystem', 'Send-MiniPower', 'Start-BatteryRead', 'Request-Agenda', 'Send-DockStatus', 'Update-Dock', 'Start-TrayRead') {
    Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')"))
}
function Stop-DesktopQuestions { $script:calls.Add('Stop-DesktopQuestions'); $script:desktopAsk = $null }
function Start-DesktopQuestions { $script:calls.Add('Start-DesktopQuestions'); $script:desktopAsk = 'ligada' }
function Set-PanelOpen([bool]$open) { $script:calls.Add("Set-PanelOpen:$open"); $script:panelOpen = $open }
$script:posted = New-Object System.Collections.Generic.List[string]
$script:core = New-Object psobject -Property @{ MemoryUsageTargetLevel = 'Normal'; IsSuspended = $false }
$script:core | Add-Member -MemberType ScriptMethod -Name PostWebMessageAsJson -Value { param($json) $script:posted.Add([string]$json) }
$script:core | Add-Member -MemberType ScriptMethod -Name TrySuspendAsync -Value { $script:calls.Add('TrySuspendAsync'); $null }
$script:wvHistory = New-Object System.Collections.Generic.List[string]
$wv = New-Object psobject -Property @{ Name = 'wv'; _v = '' }
$wv | Add-Member -MemberType ScriptProperty -Name Visibility -Value { $this._v } -SecondValue { param($v) $this._v = [string]$v; $script:wvHistory.Add([string]$v) }
$script:wvHistory.Clear()
$script:SleepRestart = { $script:calls.Add('reiniciou') }

# os timers da tabela (e os da lista branca)
$script:timers = @{}
$sleepNames = 'mediaTimer', 'miniSystemTimer', 'miniPowerTimer', 'batteryTimer', 'agendaTimer', 'printerTimer', 'phoneMirrorTimer', 'dockStatusTimer', 'dockFallback', 'trayTimer', 'mediaPeakTimer'
$keepNames = 'screenFsTimer', 'claudeTimer', 'phoneTimer', 'apiTimer', 'dockReserveTimer', 'traySpyRefresh', 'fpsTimer', 'gameGpuTimer', 'displayTimer'
function Reset-FakeTimers {
    foreach ($n in $sleepNames + $keepNames) { Set-Variable -Name $n -Value (New-FakeTimer $n) -Scope Script }
    $script:calls.Clear()
}
Reset-FakeTimers

. (Join-Path $HOST_DIR 'sleep.ps1')
function Timer($name) { Get-Variable -Name $name -ValueOnly }
function Reset-Sleep {
    Reset-FakeTimers
    $script:sleepLevel = 'awake'; $script:sleepSaved = @{}; $script:sleepDesktopWas = $false
    $script:uiAsleep = $false; $script:uiHidden = $false; $script:uiDeep = $false
    $script:sleepQueue.Clear(); $script:sleepQueueImages = 0; $script:sleepQueueEvents = 0; $script:sleepQueueSeq = 0
    $script:posted.Clear(); $script:wvHistory.Clear(); $script:modulesOff = @{}; $script:desktopAsk = $null
    $script:gameOn = $false; $script:fullscreen = $false; $script:notchFsHidden = $false; $script:fsGame = $false
    $script:panelOpen = $false; $script:wakeId = 0; $script:wakeAckId = 0; $script:wakeTries = 0; $wakeTimer.Stop()
    $env:NOTCH_SLEEP = $null
    $script:calls.Clear()
}
function Level($game, $fs, $hidden, $isGame) { $r = Get-SleepLevel $game $fs $hidden $isGame; "$($r.level)/$($r.reason)" }

# ---------- 1. Níveis ----------
Check 'normal: awake' (Level $false $false $false $false) 'awake/'
Check 'Modo Jogo com o notch na tela: light (modo jogo)' (Level $true $false $false $false) 'light/modo jogo'
Check 'Modo Jogo e jogo em tela cheia na outra tela: light (modo jogo)' (Level $true $true $false $true) 'light/modo jogo'
Check 'jogo em tela cheia na outra tela, sem Modo Jogo: light (outra tela)' (Level $false $true $false $true) 'light/outra tela'
Check 'vídeo em tela cheia na outra tela: awake' (Level $false $true $false $false) 'awake/'
Check 'vídeo em tela cheia na tela do notch: hidden' (Level $false $true $true $false) 'hidden/tela cheia video'
Check 'jogo em tela cheia na tela do notch: deep (tela cheia jogo)' (Level $false $true $true $true) 'deep/tela cheia jogo'
Check 'vídeo em tela cheia com Modo Jogo ligado: deep (modo jogo)' (Level $true $true $true $false) 'deep/modo jogo'
Check 'jogo e Modo Jogo juntos: o motivo é o jogo' (Level $true $true $true $true) 'deep/tela cheia jogo'
Check 'tela cheia escondida sem tela cheia (estado velho): não conta' (Level $false $false $true $true) 'awake/'

# ---------- 2. Entrar e sair de cada nível ----------
Reset-Sleep
$script:gameOn = $true; Update-NotchSleep   # Modo Jogo: light
Check 'light: mídia a 10 s, bateria, agenda e espelho do celular param' @((Timer mediaTimer).Interval.TotalSeconds, (Timer mediaTimer).IsEnabled, (Timer batteryTimer).IsEnabled, (Timer agendaTimer).IsEnabled, (Timer phoneMirrorTimer).IsEnabled) @(10, $true, $false, $false, $false)
Check 'light: o resto segue como estava' @((Timer miniSystemTimer).IsEnabled, (Timer printerTimer).IsEnabled, (Timer trayTimer).IsEnabled, (Timer dockStatusTimer).IsEnabled, (Timer dockFallback).IsEnabled) @($true, $true, $true, $true, $true)
Check 'light: o medidor da música (mediaPeakTimer) para' (Timer mediaPeakTimer).IsEnabled $false
Check 'light: o Claude Desktop para' ($script:calls -contains 'Stop-DesktopQuestions') $true
Check 'light: log' ($script:calls -contains 'log:Sono: light (modo jogo)') $true
Check 'light: a interface não dorme (WebView2 intocado)' @($script:uiHidden, $script:uiAsleep, $script:wvHistory.Count) @($false, $false, 0)
$script:calls.Clear(); $script:gameOn = $false; Update-NotchSleep
Check 'sai do light: tudo volta (mídia a 3 s, ligados de novo) e o acordar roda' @((Timer mediaTimer).Interval.TotalMilliseconds, (Timer batteryTimer).IsEnabled, (Timer agendaTimer).IsEnabled, (Timer phoneMirrorTimer).IsEnabled) @(3000, $true, $true, $true)
Check 'sai do light: acorda bateria (leitura velha) e agenda; a mídia só estava espaçada, não relê' @($script:calls | Where-Object { $_ -in 'Reset-MediaCache', 'Update-Media', 'Start-BatteryRead', 'Request-Agenda' }) @('Start-BatteryRead', 'Request-Agenda')
Check 'sai do light: log awake' ($script:calls -contains 'log:Sono: awake') $true
Check 'sai do light: o acordar do medidor da música para e solta o pedido (a interface pede de novo no wake)' ($script:calls -contains 'Stop-MediaPeak') $true

Reset-Sleep   # vídeo em F11 na tela do notch: hidden
$script:fullscreen = $true; $script:notchFsHidden = $true; $script:fsGame = $false
Enter-UiHidden $false; Update-NotchSleep
Check 'hidden: param mídia, chips, bateria, agenda, impressora, espelho, dock, bandeja e o medidor da música' @($sleepNames | ForEach-Object { (Timer $_).IsEnabled }) @($false, $false, $false, $false, $false, $false, $false, $false, $false, $false, $false)
Check 'hidden: WebView2 escondido, sem suspender nem guardar mensagem' @($wv.Visibility, $script:uiHidden, $script:uiAsleep, ($script:calls -contains 'TrySuspendAsync')) @('Hidden', $true, $false, $false)
Check 'hidden: painel fechado antes' ($script:calls -contains 'Set-PanelOpen:False') $true
Check 'hidden: log do motivo' ($script:calls -contains 'log:Sono: hidden (tela cheia video)') $true
$script:calls.Clear(); $script:fullscreen = $false; $script:notchFsHidden = $false
$woke = Exit-UiHidden; Update-NotchSleep
Check 'sai do hidden: WebView2 visível de novo e pede o wake' @($wv.Visibility, $woke) @('Visible', $true)
Check 'sai do hidden: todos os timers de volta, no intervalo de antes' @($sleepNames | ForEach-Object { (Timer $_).IsEnabled }) @($true, $true, $true, $true, $true, $true, $true, $true, $true, $true, $true)
Check 'sai do hidden: intervalos de antes' @((Timer batteryTimer).Interval.TotalSeconds, (Timer trayTimer).Interval.TotalSeconds, (Timer mediaTimer).Interval.TotalMilliseconds) @(5, 5, 3000)
Check 'sai do hidden: acorda mídia, chips, bateria, agenda, dock e bandeja' @($script:calls | Where-Object { $_ -in 'Reset-MediaCache', 'Send-MiniSystem', 'Send-MiniPower', 'Start-BatteryRead', 'Request-Agenda', 'Send-DockStatus', 'Update-Dock', 'Start-TrayRead' }) @('Reset-MediaCache', 'Send-MiniSystem', 'Send-MiniPower', 'Start-BatteryRead', 'Request-Agenda', 'Send-DockStatus', 'Update-Dock', 'Start-TrayRead')

Reset-Sleep   # jogo em tela cheia: deep
$script:fullscreen = $true; $script:notchFsHidden = $true; $script:fsGame = $true
Enter-UiHidden $true; Update-NotchSleep
Check 'deep: WebView2 escondido e suspenso, mensagens guardadas' @($wv.Visibility, $script:uiHidden, $script:uiDeep, $script:uiAsleep, ($script:calls -contains 'TrySuspendAsync')) @('Hidden', $true, $true, $true, $true)
Check 'deep: timers parados como no hidden' @($sleepNames | ForEach-Object { (Timer $_).IsEnabled }) @($false, $false, $false, $false, $false, $false, $false, $false, $false, $false, $false)
Check 'deep: log do motivo' ($script:calls -contains 'log:Sono: deep (tela cheia jogo)') $true
$script:calls.Clear(); $script:fullscreen = $false; $script:notchFsHidden = $false; $script:fsGame = $false
$woke = Exit-UiHidden; Update-NotchSleep
Check 'sai do deep: visível, acordando e sem estado de suspensão' @($wv.Visibility, $woke, $script:uiDeep, $script:uiAsleep) @('Visible', $true, $false, $false)

Reset-Sleep   # hidden vira deep (Modo Jogo ligou durante o vídeo) e volta a hidden
$script:fullscreen = $true; $script:notchFsHidden = $true
Enter-UiHidden $false; Update-NotchSleep
$script:gameOn = $true; Update-NotchSleep
Check 'hidden -> deep: suspende no meio da tela cheia' @($script:uiDeep, $script:uiAsleep, ($script:calls -contains 'TrySuspendAsync')) @($true, $true, $true)
$script:gameOn = $false; Update-NotchSleep
Check 'deep -> hidden: volta a aceitar mensagens, ainda escondido' @($script:uiDeep, $script:uiAsleep, $script:uiHidden, $script:sleepLevel) @($false, $false, $true, 'hidden')

# ---------- 3. Quem estava desligado continua desligado; módulo desligado e timer religado no meio ----------
Reset-Sleep
(Timer printerTimer).IsEnabled = $false; (Timer trayTimer).IsEnabled = $false
$script:fullscreen = $true; $script:notchFsHidden = $true
Enter-UiHidden $false; Update-NotchSleep
(Timer dockFallback).Start()   # um módulo religou no meio do sono
$script:calls.Clear(); $script:fullscreen = $false; $script:notchFsHidden = $false; [void](Exit-UiHidden); Update-NotchSleep
Check 'os que estavam desligados continuam desligados' @((Timer printerTimer).IsEnabled, (Timer trayTimer).IsEnabled) @($false, $false)
Check 'o que um módulo religou no meio fica ligado (sem Start repetido)' @((Timer dockFallback).IsEnabled, @($script:calls | Where-Object { $_ -eq 'dockFallback.Start' }).Count) @($true, 0)
Check 'os que não rodavam não acordam nada (bandeja desligada: sem leitura nova)' ($script:calls -contains 'Start-TrayRead') $false
Reset-Sleep
$script:modulesOff = @{ midia = $true; agenda = $true }
$script:fullscreen = $true; $script:notchFsHidden = $true; Enter-UiHidden $false; Update-NotchSleep
$script:fullscreen = $false; $script:notchFsHidden = $false; [void](Exit-UiHidden); Update-NotchSleep
Check 'módulo desligado nos Ajustes durante o sono não é religado (mídia e agenda)' @((Timer mediaTimer).IsEnabled, (Timer agendaTimer).IsEnabled, (Timer batteryTimer).IsEnabled) @($false, $false, $true)

# ---------- 4. Claude Desktop ----------
Reset-Sleep
$script:desktopAsk = 'ligada'; $script:gameOn = $true; Update-NotchSleep
Check 'Claude Desktop ligado: para ao dormir' @($script:desktopAsk, ($script:calls -contains 'Stop-DesktopQuestions')) @($null, $true)
$script:calls.Clear(); $script:gameOn = $false; Update-NotchSleep
Check 'Claude Desktop ligado: volta ao acordar' @($script:desktopAsk, ($script:calls -contains 'Start-DesktopQuestions')) @('ligada', $true)
Reset-Sleep
$script:gameOn = $true; Update-NotchSleep; $script:calls.Clear(); $script:gameOn = $false; Update-NotchSleep
Check 'Claude Desktop que estava desligado continua desligado' ($script:calls -contains 'Start-DesktopQuestions') $false

# ---------- 5. Lista branca: nada do que mantém o notch certo para ----------
Reset-Sleep
$script:gameOn = $true; Update-NotchSleep
$script:fullscreen = $true; $script:notchFsHidden = $true; $script:fsGame = $true; Enter-UiHidden $true; Update-NotchSleep
$script:fullscreen = $false; $script:notchFsHidden = $false; $script:fsGame = $false; [void](Exit-UiHidden); Update-NotchSleep
$script:gameOn = $false; Update-NotchSleep
$touched = @($script:calls | Where-Object { $_ -match '^(\w+)\.(Start|Stop)$' } | ForEach-Object { ($_ -split '\.')[0] } | Select-Object -Unique)
Check 'nenhum timer da lista branca recebeu Start ou Stop em todos os níveis' @($touched | Where-Object { $keepNames -contains $_ }) @()
Check 'o dockReserveTimer nunca é tocado (reserva do dock no CS2)' @($script:calls | Where-Object { $_ -like 'dockReserveTimer.*' }).Count 0
Check 'a lista branca e a tabela não têm timer em comum' @($SLEEP_KEEP | Where-Object { $SLEEP_PAUSE.Contains($_) }) @()
Check 'dockReserveTimer está na lista branca e não na tabela' @(($SLEEP_KEEP -contains 'dockReserveTimer'), $SLEEP_PAUSE.Contains('dockReserveTimer')) @($true, $false)
$sleepText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'sleep.ps1'))
Check 'sleep.ps1 só cita o dockReserveTimer na lista branca e em comentário' @([regex]::Matches(($sleepText -split "`n" | Where-Object { $_ -notmatch '^\s*#' -and $_ -notmatch '^\$SLEEP_KEEP' }) -join "`n", 'dockReserveTimer').Count) @(0)
Check 'mídia, espelho e as ações de acordar não tocam timers fora da tabela' @($SLEEP_PAUSE.Keys | Where-Object { $keepNames -contains $_ }) @()

# ---------- 6. Fila de mensagens com a interface dormindo ----------
Reset-Sleep
Add-SleepQueue 'media' '{"type":"media","n":1}'
Add-SleepQueue 'claude' '{"type":"claude","n":1}'
Add-SleepQueue 'media' '{"type":"media","n":2}'
Check 'fila: a última de cada tipo, a mais nova no fim' @($script:sleepQueue.Values) @('{"type":"claude","n":1}', '{"type":"media","n":2}')
Add-SleepQueue 'pointer' '{"type":"pointer","inside":false}'
Check 'fila: pointer não é guardado' $script:sleepQueue.Count 2
Add-SleepQueue 'image' '{"type":"image","key":"a","n":1}' 'a'
Add-SleepQueue 'image' '{"type":"image","key":"b","n":1}' 'b'
Add-SleepQueue 'image' '{"type":"image","key":"a","n":2}' 'a'
Check 'fila: imagem por chave, a mesma chave troca' @($script:sleepQueue.Keys | Where-Object { $_ -like 'image|*' }) @('image|b', 'image|a')
Reset-Sleep
for ($i = 1; $i -le 60; $i++) { Add-SleepQueue 'image' ('{"type":"image","key":"k' + $i + '"}') "k$i" }
$imgKeys = @($script:sleepQueue.Keys | Where-Object { $_ -like 'image|*' })
Check 'fila: no máximo 50 imagens, as mais velhas saem' @($imgKeys.Count, $imgKeys[0], $imgKeys[-1]) @(50, 'image|k11', 'image|k60')
Reset-Sleep
Add-SleepQueue 'gameSummary' '{"type":"gameSummary","n":1}'
Add-SleepQueue 'gameSummary' '{"type":"gameSummary","n":2}'
Add-SleepQueue 'game' '{"type":"game","on":false}'
Check 'fila: evento guarda todas as ocorrências (gameSummary); estado só a última' @($script:sleepQueue.Values) @('{"type":"gameSummary","n":1}', '{"type":"gameSummary","n":2}', '{"type":"game","on":false}')
Reset-Sleep
for ($i = 1; $i -le 210; $i++) { Add-SleepQueue 'keyOsd' ('{"type":"keyOsd","n":' + $i + '}') }
Check 'fila: no máximo 200 eventos, os mais velhos saem' @($script:sleepQueue.Count, @($script:sleepQueue.Values)[0]) @(200, '{"type":"keyOsd","n":11}')

# ---------- 7. Deep: nada chega ao WebView2 até acordar; a fila sai na ordem ----------
function Send-ToUi($obj) {   # o caminho do window.ps1 (cópia fiel do trecho do sono)
    $json = ($obj | ConvertTo-Json -Compress -Depth 5)
    if ($script:uiAsleep) { Add-SleepQueue ([string]$obj.type) $json ([string]$obj.key) } else { $script:core.PostWebMessageAsJson($json) }
}
Reset-Sleep
$script:fullscreen = $true; $script:notchFsHidden = $true; $script:fsGame = $true; Enter-UiHidden $true; Update-NotchSleep
Send-ToUi @{ type = 'media'; n = 1 }; Send-ToUi @{ type = 'claude'; n = 1 }; Send-ToUi @{ type = 'media'; n = 2 }; Send-ToUi @{ type = 'gameSummary'; app = 'cs2' }
Check 'deep: nenhum PostWebMessageAsJson no WebView2' $script:posted.Count 0
$script:fullscreen = $false; $script:notchFsHidden = $false; [void](Exit-UiHidden)
Check 'ao acordar: a fila sai na ordem, a última de cada tipo' @($script:posted | ForEach-Object { ($_ | ConvertFrom-Json).type + ':' + ($_ | ConvertFrom-Json).n }) @('claude:1', 'media:2', 'gameSummary:')
Check 'ao acordar: fila vazia e mensagens voltam a ir direto' @($script:sleepQueue.Count, $script:uiAsleep) @(0, $false)
Send-ToUi @{ type = 'game'; on = $true }
Check 'depois de acordar: direto ao WebView2' $script:posted.Count 4

# ---------- 8. Acordar: wake / awake ----------
Reset-Sleep
$script:wakeAckOn = $true
Start-UiWake
$w = $script:posted[0] | ConvertFrom-Json
Check 'wake: manda { type wake, id 1 } e cobra a resposta' @($script:posted.Count, $w.type, $w.id, $wakeTimer.IsEnabled) @(1, 'wake', 1, $true)
Receive-UiAwake 1
Check 'awake com o id certo: para de cobrar' $wakeTimer.IsEnabled $false
Invoke-WakeCheck
Check 'awake recebido: o tique não faz nada' @($script:wvHistory.Count, ($script:calls -contains 'reiniciou')) @(0, $false)

Reset-Sleep; $script:wakeAckOn = $true; Start-UiWake
Invoke-WakeCheck
$w = $script:posted[-1] | ConvertFrom-Json
Check '1ª falta de resposta: esconde e mostra de novo, manda wake novo e espera mais 4 s' @(($script:wvHistory -join ','), $w.type, $w.id, $wakeTimer.IsEnabled, ($script:calls -contains 'log:Sono: sem resposta ao acordar, refazendo')) @('Hidden,Visible', 'wake', 2, $true, $true)
Receive-UiAwake 1   # resposta atrasada do id velho não vale
Invoke-WakeCheck
Check '2ª falta de resposta: reinicia o host' @(($script:calls -contains 'reiniciou'), ($script:calls -contains 'log:Sono: sem resposta de novo, reiniciando')) @($true, $true)

Reset-Sleep; $script:wakeAckOn = $true; Start-UiWake
$script:fullscreen = $true; $script:notchFsHidden = $true; $script:uiHidden = $true
Invoke-WakeCheck
Check 'sem resposta mas já dormindo de novo (tela cheia): não reinicia nem refaz' @($script:wvHistory.Count, ($script:calls -contains 'reiniciou')) @(0, $false)

Reset-Sleep; $script:wakeAckOn = $false
Start-UiWake
Check 'interface sem wakeAck no ready: o wake sai mas ninguém cobra' @($script:posted.Count, $wakeTimer.IsEnabled) @(1, $false)

# ---------- 9. NOTCH_SLEEP=0 ----------
Reset-Sleep
$env:NOTCH_SLEEP = '0'
$script:fullscreen = $true; $script:notchFsHidden = $true; $script:fsGame = $true; $script:gameOn = $true
Enter-UiHidden $true; Update-NotchSleep
Check 'NOTCH_SLEEP=0: nível awake, nenhum timer mexe, WebView2 intocado' @($script:sleepLevel, ($sleepNames | Where-Object { -not (Timer $_).IsEnabled }).Count, $script:uiHidden, $script:wvHistory.Count, ($script:calls -contains 'TrySuspendAsync')) @('awake', 0, $false, 0, $false)
Check 'NOTCH_SLEEP=0: Exit-UiHidden não pede wake' (Exit-UiHidden) $false
$env:NOTCH_SLEEP = $null

# ---------- 11. Away (tela bloqueada ou apagada): níveis ----------
function Level6($game, $fs, $hidden, $isGame, $locked, $off) { $r = Get-SleepLevel $game $fs $hidden $isGame $locked $off; "$($r.level)/$($r.reason)" }
Check 'tela bloqueada: away' (Level6 $false $false $false $false $true $false) 'away/tela bloqueada'
Check 'tela apagada: away' (Level6 $false $false $false $false $false $true) 'away/tela apagada'
Check 'bloqueada e apagada: o motivo é o bloqueio' (Level6 $false $false $false $false $true $true) 'away/tela bloqueada'
Check 'away vale mais que o light (Modo Jogo e jogo na outra tela)' @((Level6 $true $false $false $false $true $false), (Level6 $false $true $false $true $false $true)) @('away/tela bloqueada', 'away/tela apagada')
Check 'hidden e deep não mudam com a tela bloqueada' @((Level6 $false $true $true $false $true $true), (Level6 $false $true $true $true $true $true), (Level6 $true $true $true $false $true $false)) @('hidden/tela cheia video', 'deep/tela cheia jogo', 'deep/modo jogo')

Reset-Sleep
$script:screenLocked = $true; $script:uiReady = $false
Check 'interface ainda não pronta: os sinais não valem (acordado)' (Get-CurrentSleep).level 'awake'
$script:uiReady = $true

# ---------- 12. Away: entrar, sair, o celular olhando e o Modo Jogo ----------
# Janela de mensagens falsa: o sono só lê Locked e DisplayOff dela
function New-FakeWatch {
    $w = New-Object psobject -Property @{ Locked = $false; DisplayOff = $false; LockRegistered = $true; DisplayRegistered = $true }
    $w | Add-Member -MemberType ScriptMethod -Name Reset -Value { param($l, $d) $this.Locked = $l; $this.DisplayOff = $d }
    $w | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $script:calls.Add('watch.Dispose') }
    $w
}
function Reset-Away {
    Reset-Sleep
    $script:sessionWatch = New-FakeWatch
    $script:screenLocked = $false; $script:displayOff = $false; $script:lockDoubts = 0; $script:displayDoubts = 0
    $script:sleepLight = $false; $script:sleepAux = ''; $script:phoneMirrorOn = $false; $script:phoneMirrorLive = $false
    $script:wakeAckOn = $true; $script:dockWin = $null; $script:dockWv = $null
    $signalWakeTimer.Stop(); $signalCheckTimer.Stop()
    (Timer mediaTimer).Interval = [TimeSpan]::FromMilliseconds($MEDIA_CLOSED_MS)   # o timer real está a 3 s com o notch fechado
}
function Send-Signal([bool]$locked, [bool]$off) { $script:sessionWatch.Locked = $locked; $script:sessionWatch.DisplayOff = $off; Receive-SleepSignal }
function Types { @($script:posted | ForEach-Object { ($_ | ConvertFrom-Json).type }) }
$awayStop = 'mediaTimer', 'mediaPeakTimer', 'miniSystemTimer', 'miniPowerTimer', 'dockStatusTimer', 'dockFallback', 'trayTimer'
$awayKeep = 'batteryTimer', 'agendaTimer', 'printerTimer', 'phoneMirrorTimer'
function On($names) { @($names | ForEach-Object { (Timer $_).IsEnabled }) }

Reset-Away
$script:desktopAsk = 'ligada'
Send-Signal $true $false
Check 'bloqueou: away na hora, sem esperar' @($script:sleepLevel, ($script:calls -contains 'log:Sono: away (tela bloqueada)'), $signalCheckTimer.IsEnabled) @('away', $true, $true)
Check 'away: WebView2 escondido, sem suspender nem guardar mensagem' @($wv.Visibility, $script:uiHidden, $script:uiAsleep, $script:uiDeep, ($script:calls -contains 'TrySuspendAsync')) @('Hidden', $true, $false, $false, $false)
Check 'away: painel recolhido (pointer para a interface)' @((Types), ($script:calls -contains 'Set-PanelOpen:False')) @('pointer', $true)
Check 'away: param mídia, medidor, chips, status e plano B do dock e bandeja' (On $awayStop) @($false, $false, $false, $false, $false, $false, $false)
Check 'away: bateria, agenda, impressora e espelho do celular seguem' (On $awayKeep) @($true, $true, $true, $true)
Check 'away: o Claude Desktop para' $script:desktopAsk $null

$script:posted.Clear(); $script:calls.Clear()
Send-Signal $false $false
Check 'desbloqueou: espera 1 s antes de acordar' @($script:sleepLevel, $signalWakeTimer.IsEnabled, $signalWakeTimer.Interval.TotalSeconds, $wv.Visibility) @('away', $true, 1, 'Hidden')
Complete-SleepSignal
Check 'passado 1 s: acordado, WebView2 visível e wake cobrado' @($script:sleepLevel, $wv.Visibility, $script:uiHidden, ((Types) -contains 'wake'), $wakeTimer.IsEnabled, $signalCheckTimer.IsEnabled) @('awake', 'Visible', $false, $true, $true, $false)
Check 'acordou: todos os timers de volta e a mídia a 3 s' @((On ($awayStop + $awayKeep) | Where-Object { -not $_ }).Count, (Timer mediaTimer).Interval.TotalMilliseconds) @(0, 3000)
Check 'acordou: relê mídia, chips, dock e bandeja, e religa o Claude Desktop' @(@($script:calls | Where-Object { $_ -in 'Reset-MediaCache', 'Update-Media', 'Send-MiniSystem', 'Send-MiniPower', 'Send-DockStatus', 'Update-Dock', 'Start-TrayRead' }).Count, $script:desktopAsk, ($script:calls -contains 'log:Sono: awake')) @(7, 'ligada', $true)

Reset-Away
Send-Signal $false $true; Send-Signal $false $false; Send-Signal $true $false
Check 'sinal de sono no meio da espera cancela o acordar' @($script:sleepLevel, $signalWakeTimer.IsEnabled, $wv.Visibility) @('away', $false, 'Hidden')

Reset-Away
$script:phoneMirrorOn = $true; $script:phoneMirrorLive = $true
Send-Signal $true $false
Check 'celular olhando ao bloquear: mídia segue a 3 s e o espelho também' @((Timer mediaTimer).IsEnabled, (Timer mediaTimer).Interval.TotalMilliseconds, (Timer phoneMirrorTimer).IsEnabled, (Timer miniSystemTimer).IsEnabled) @($true, 3000, $true, $false)
$script:calls.Clear(); $script:phoneMirrorLive = $false; Update-NotchSleep
Check 'parou de olhar com o PC bloqueado: a mídia para (sem novo log de nível)' @((Timer mediaTimer).IsEnabled, $script:sleepLevel, @($script:calls | Where-Object { $_ -like 'log:Sono: away*' }).Count) @($false, 'away', 0)
$script:calls.Clear(); $script:phoneMirrorLive = $true; Update-NotchSleep
Check 'voltou a olhar: a mídia religa e relê; o WebView2 continua escondido' @((Timer mediaTimer).IsEnabled, ($script:calls -contains 'Update-Media'), $wv.Visibility) @($true, $true, 'Hidden')

Reset-Away
$script:gameOn = $true; Update-NotchSleep
Send-Signal $true $false
Check 'Modo Jogo e bloqueada: away, e o que o light pausa continua pausado' @($script:sleepLevel, (Timer batteryTimer).IsEnabled, (Timer agendaTimer).IsEnabled, (Timer phoneMirrorTimer).IsEnabled, (Timer mediaTimer).IsEnabled, $wv.Visibility) @('away', $false, $false, $false, $false, 'Hidden')
$script:phoneMirrorOn = $true; $script:phoneMirrorLive = $true; Update-NotchSleep
Check 'Modo Jogo, bloqueada e celular olhando: mídia a 10 s, como no light' @((Timer mediaTimer).IsEnabled, (Timer mediaTimer).Interval.TotalSeconds, (Get-MediaIntervalMs $false)) @($true, 10, 10000)
$script:gameOn = $false; Update-NotchSleep
Check 'desligou o Modo Jogo com a tela bloqueada: bateria, agenda e espelho voltam; mídia a 3 s' @((Timer batteryTimer).IsEnabled, (Timer agendaTimer).IsEnabled, (Timer phoneMirrorTimer).IsEnabled, (Timer mediaTimer).Interval.TotalMilliseconds) @($true, $true, $true, 3000)
$script:gameOn = $true; Update-NotchSleep; Send-Signal $false $false; Complete-SleepSignal
Check 'desbloqueou em Modo Jogo: light, com o WebView2 visível' @($script:sleepLevel, $wv.Visibility, (Timer batteryTimer).IsEnabled) @('light', 'Visible', $false)

# ---------- 13. Away junto com a tela cheia (a ordem do Update-FullscreenHide: Enter/Exit-UiHidden e depois Update-NotchSleep) ----------
function Enter-Fs([bool]$isGame) { $script:fullscreen = $true; $script:notchFsHidden = $true; $script:fsGame = $isGame; Enter-UiHidden ((Get-CurrentSleep $true).level -eq 'deep'); Update-NotchSleep }
function Leave-Fs { $script:fullscreen = $false; $script:notchFsHidden = $false; $script:fsGame = $false; $script:fsWoke = Exit-UiHidden; if ($script:fsWoke) { Start-UiWake }; Update-NotchSleep }

Reset-Away
Enter-Fs $false; $script:posted.Clear()
Send-Signal $true $false
Check 'vídeo em tela cheia e bloqueou: segue hidden' @($script:sleepLevel, $wv.Visibility) @('hidden', 'Hidden')
Leave-Fs   # o Windows deixa de ver tela cheia com a sessão bloqueada
Check 'a tela cheia acabou com a tela bloqueada: não mostra o WebView2 nem cobra wake; away' @($script:sleepLevel, $wv.Visibility, $script:fsWoke, ((Types) -contains 'wake'), $wakeTimer.IsEnabled) @('away', 'Hidden', $false, $false, $false)
Send-Signal $false $false; Complete-SleepSignal
Check 'desbloqueou: visível, com wake e os timers de volta' @($script:sleepLevel, $wv.Visibility, ((Types) -contains 'wake'), @(On ($awayStop + $awayKeep) | Where-Object { -not $_ }).Count) @('awake', 'Visible', $true, 0)

Reset-Away
Send-Signal $true $false; Enter-Fs $true
Check 'bloqueada e apareceu tela cheia de jogo: deep, suspenso' @($script:sleepLevel, $script:uiDeep, $script:uiAsleep) @('deep', $true, $true)
Send-ToUi @{ type = 'media'; n = 1 }; $script:posted.Clear(); $script:calls.Clear()
Leave-Fs
Check 'a tela cheia acabou bloqueada: sai do deep sem mostrar, entrega a fila e fica em away' @($script:sleepLevel, $wv.Visibility, $script:uiDeep, $script:uiAsleep, ((Types) -contains 'media'), $script:fsWoke) @('away', 'Hidden', $false, $false, $true, $false)
Send-Signal $false $false; Complete-SleepSignal
Check 'desbloqueou depois: acordado e visível' @($script:sleepLevel, $wv.Visibility, $script:uiHidden) @('awake', 'Visible', $false)

Reset-Away
Enter-Fs $true; Send-Signal $true $false; Send-Signal $false $false; Complete-SleepSignal
Check 'desbloqueou com o jogo ainda em tela cheia: continua deep e escondido' @($script:sleepLevel, $wv.Visibility, $script:uiDeep) @('deep', 'Hidden', $true)
Leave-Fs
Check 'o jogo fechou: visível e acordado' @($script:sleepLevel, $wv.Visibility, $script:fsWoke) @('awake', 'Visible', $true)

Reset-Away
Enter-Fs $false; Send-Signal $false $true; Send-Signal $false $false
Leave-Fs   # a tela cheia acaba dentro do 1 s de espera
Check 'tela cheia acaba durante a espera do acordar: ainda away' @($script:sleepLevel, $wv.Visibility) @('away', 'Hidden')
Complete-SleepSignal
Check '... e o acordar mostra' @($script:sleepLevel, $wv.Visibility, ((Types) -contains 'wake')) @('awake', 'Visible', $true)

Reset-Away
Start-UiWake; Send-Signal $true $false; $script:calls.Clear(); Invoke-WakeCheck
Check 'bloqueou antes do awake: a cobrança não refaz nem reinicia' @(($script:calls -contains 'reiniciou'), $wv.Visibility) @($false, 'Hidden')

# ---------- 14. "Os dois": os dois WebView2 ----------
Reset-Away
$script:dockWin = 'janela'
$script:dockWv = New-Object psobject -Property @{ Visibility = 'Visible' }
$script:dockCore = New-Object psobject -Property @{ MemoryUsageTargetLevel = 'Normal'; IsSuspended = $false }
Send-Signal $true $false
Check 'away: notch e dock escondidos, painel recolhido nos dois' @($wv.Visibility, $script:dockWv.Visibility, @((Types) | Where-Object { $_ -eq 'pointer' }).Count) @('Hidden', 'Hidden', 2)
$script:dockWv = New-Object psobject -Property @{ Visibility = 'Visible' }; Sync-SleepDockView
Check 'janela do dock recriada durante o away: nasce escondida' $script:dockWv.Visibility 'Hidden'
Send-Signal $false $false; Complete-SleepSignal
Check 'acordou: os dois visíveis' @($wv.Visibility, $script:dockWv.Visibility) @('Visible', 'Visible')
Sync-SleepDockView
Check 'acordado, o Sync-SleepDockView não esconde nada' $script:dockWv.Visibility 'Visible'
$script:dockWin = $null; $script:dockWv = $null

# ---------- 15. Nunca preso dormindo ----------
$lockQuery = $script:SESSION_LOCK_QUERY; $idleQuery = $script:INPUT_IDLE_QUERY
Reset-Away
$script:SESSION_LOCK_QUERY = { -1 }
Send-Signal $true $false; Test-SleepSignal; Test-SleepSignal; Test-SleepSignal
Check 'Windows sem resposta sobre o bloqueio: segue dormindo (o aviso vale)' $script:sleepLevel 'away'
$script:SESSION_LOCK_QUERY = { 0 }; Test-SleepSignal
$script:SESSION_LOCK_QUERY = { 1 }; Test-SleepSignal
$script:SESSION_LOCK_QUERY = { 0 }; Test-SleepSignal
Check 'uma leitura solta dizendo desbloqueada não acorda' $script:sleepLevel 'away'
Test-SleepSignal
Check 'duas seguidas desbloqueada: o aviso se perdeu, acorda e zera a janela' @($script:sleepLevel, $wv.Visibility, $script:sessionWatch.Locked, ($script:calls -contains 'log:Sono: aviso da tela perdido, acordando')) @('awake', 'Visible', $false, $true)
Reset-Away
$script:INPUT_IDLE_QUERY = { 600 }
Send-Signal $false $true; Test-SleepSignal; Test-SleepSignal
Check 'tela apagada e ninguém no teclado: segue dormindo' $script:sleepLevel 'away'
$script:INPUT_IDLE_QUERY = { 1 }; Test-SleepSignal; Test-SleepSignal
Check 'tela "apagada" com alguém no teclado duas vezes: acorda' @($script:sleepLevel, $wv.Visibility) @('awake', 'Visible')
$script:SESSION_LOCK_QUERY = $lockQuery; $script:INPUT_IDLE_QUERY = $idleQuery

Reset-Away
$script:sessionWatch = $null; Receive-SleepSignal
Check 'sem a janela de sinais (registro falhou): acordado' @($script:sleepLevel, $script:wvHistory.Count) @('awake', 0)

Reset-Away
$env:NOTCH_SLEEP = '0'
Send-Signal $true $true
Check 'NOTCH_SLEEP=0: bloqueada e apagada não mexem em nada' @($script:sleepLevel, $script:uiHidden, $script:wvHistory.Count) @('awake', $false, 0)
$script:sessionWatch = $null; Start-SleepSignals
Check 'NOTCH_SLEEP=0: nem registra os avisos' $script:sessionWatch $null
$env:NOTCH_SLEEP = $null

# ---------- 16. A janela de mensagens (session-watch.cs): sinais falsos mandados só a ela ----------
Add-Type -Namespace NotchTest -Name Msg -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr SendMessageW(System.IntPtr hwnd, uint msg, System.IntPtr w, System.IntPtr l);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindow(System.IntPtr hwnd);
'@
function Wait-Dispatch {
    $frame = New-Object System.Windows.Threading.DispatcherFrame
    [void][System.Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvoke([System.Windows.Threading.DispatcherPriority]::Background, [Action]{ $frame.Continue = $false })
    [System.Windows.Threading.Dispatcher]::PushFrame($frame)
}
function Send-Session($w, [int]$what) { [void][NotchTest.Msg]::SendMessageW($w.Handle, 0x2B1, [IntPtr]$what, [IntPtr]::Zero) }
function Send-Display($w, [int]$state) {
    $mem = [Runtime.InteropServices.Marshal]::AllocHGlobal(24)
    try {
        [Runtime.InteropServices.Marshal]::StructureToPtr([Guid]'6fe69556-704a-47a0-8f24-c28d936fda47', $mem, $false)
        [Runtime.InteropServices.Marshal]::WriteInt32($mem, 16, 4)
        [Runtime.InteropServices.Marshal]::WriteInt32($mem, 20, $state)
        [void][NotchTest.Msg]::SendMessageW($w.Handle, 0x218, [IntPtr]0x8013, $mem)
    } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($mem) }
}
$script:signals = 0
$real = New-Object Notch2.SessionSignals.Watch([System.Windows.Threading.Dispatcher]::CurrentDispatcher, [Action]{ $script:signals++ })
Check 'registra os dois avisos, numa janela própria, sem nada ligado' @($real.LockRegistered, $real.DisplayRegistered, [NotchTest.Msg]::IsWindow($real.Handle), $real.Locked) @($true, $true, $true, $false)
Wait-Dispatch; $real.Reset($false, $false); $script:signals = 0
Send-Session $real 7; Wait-Dispatch
Check 'bloqueio falso: Locked e um aviso' @($real.Locked, $script:signals) @($true, 1)
Send-Session $real 7; Send-Session $real 5; Wait-Dispatch
Check 'repetido ou outro evento de sessão: sem aviso' @($real.Locked, $script:signals) @($true, 1)
Send-Session $real 8; Wait-Dispatch
Check 'desbloqueio falso' @($real.Locked, $script:signals) @($false, 2)
Send-Display $real 0; Wait-Dispatch
Check 'tela apagada falsa' @($real.DisplayOff, $script:signals) @($true, 3)
Send-Display $real 2; Wait-Dispatch
Check 'escurecida conta como ligada' @($real.DisplayOff, $script:signals) @($false, 4)
Check 'consulta do bloqueio responde 1, 0 ou -1' (@(-1, 0, 1) -contains [Notch2.SessionSignals.Watch]::QueryLocked()) $true
$handle = $real.Handle; $real.Dispose(); $real.Dispose()
Check 'Dispose destrói a janela (e pode repetir)' @([NotchTest.Msg]::IsWindow($handle), $real.LockRegistered, $real.DisplayRegistered) @($false, $false, $false)

Reset-Away
$script:sessionWatch = $null
$win = New-Object psobject -Property @{ Dispatcher = [System.Windows.Threading.Dispatcher]::CurrentDispatcher }
Start-SleepSignals
$first = $script:sessionWatch; Start-SleepSignals
Check 'Start-SleepSignals registra uma vez só' @([bool]$first, [object]::ReferenceEquals($first, $script:sessionWatch)) @($true, $true)
Wait-Dispatch; $first.Reset($false, $false); Set-SleepSignal $false $false
Send-Session $first 7; Wait-Dispatch
Check 'do aviso do Windows ao nível: away' @($script:sleepLevel, $wv.Visibility) @('away', 'Hidden')
$handle = $first.Handle; Stop-SleepSignals
Check 'Stop-SleepSignals desfaz tudo' @($script:sessionWatch, [NotchTest.Msg]::IsWindow($handle), $signalCheckTimer.IsEnabled, $signalWakeTimer.IsEnabled) @($null, $false, $false, $false)

# ---------- 10. As costuras nos outros arquivos ----------
$windowText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'window.ps1'))
Check 'Send-ToUi e Send-ToUiJson guardam na fila com a interface dormindo' @([regex]::Matches($windowText, 'if \(\$script:uiAsleep\) \{ Add-SleepQueue').Count) @(2)
Check 'Set-PanelOpen usa Get-MediaIntervalMs' $windowText.Contains('Get-MediaIntervalMs $open') $true
$monText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'monitors.ps1'))
$hideBody = $monText.Substring($monText.IndexOf('function Update-FullscreenHide'))
$iEnter = $hideBody.IndexOf('Enter-UiHidden'); $iHide = $hideBody.IndexOf('ShowWindow($script:hwnd, 0)'); $iExit = $hideBody.IndexOf('Exit-UiHidden'); $iShow = $hideBody.IndexOf('ShowWindow($script:hwnd, 4)'); $iWake = $hideBody.IndexOf('Start-UiWake')
Check 'Update-FullscreenHide: esconde o WebView2 antes de esconder a janela, mostra antes de mostrar e manda o wake depois' @(($iEnter -lt $iHide), ($iExit -lt $iShow), ($iShow -lt $iWake), $hideBody.Contains('Update-NotchSleep')) @($true, $true, $true, $true)
$notchText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1: carrega o sleep.ps1 depois do api.ps1, lê o wakeAck, roteia o awake e para o wakeTimer ao fechar' @(($notchText.IndexOf("'sleep.ps1'") -gt $notchText.IndexOf("'api.ps1'")), $notchText.Contains('$script:wakeAckOn = [bool]$msg.wakeAck'), $notchText.Contains("'awake'      { Receive-UiAwake"), $notchText.Contains('$wakeTimer.Stop()')) @($true, $true, $true, $true)
Check 'notch2.ps1: registra os sinais da tela junto das vigias e desfaz ao fechar' @(($notchText.IndexOf('Start-SleepSignals') -gt $notchText.IndexOf('New-Object Notch2.StateWatch')), $notchText.Contains('Stop-SleepSignals')) @($true, $true)
$dockWinText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'dock-window.ps1'))
Check 'dock-window.ps1: a janela aberta durante o sono não desenha' $dockWinText.Contains('Sync-SleepDockView') $true
$fpsText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'fps.ps1'))
$fpsCode = ($fpsText -split "`n" | Where-Object { $_ -notmatch '^\s*#' } | ForEach-Object { $_ -replace '\s+#.*$', '' }) -join "`n"
Check 'fps.ps1: sem MainModule (nenhum handle no processo do jogo)' $fpsCode.Contains('MainModule') $false
$startRun = $fpsText.Substring($fpsText.IndexOf('function Start-GameRun'), $fpsText.IndexOf('function Stop-GameRun') - $fpsText.IndexOf('function Start-GameRun'))
Check 'Start-GameRun marca fsGame antes dos returns do anti-cheat e do medidor' @(($startRun.IndexOf('$script:fsGame = $true') -gt 0), ($startRun.IndexOf('$script:fsGame = $true') -lt $startRun.IndexOf('Test-AnticheatBlock')), ($startRun.IndexOf('$script:fsGame = $true') -lt $startRun.IndexOf('Start-FpsMeter'))) @($true, $true, $true)
$stopRun = $fpsText.Substring($fpsText.IndexOf('function Stop-GameRun'))
Check 'Stop-GameRun zera o fsGame' $stopRun.Contains('$script:fsGame = $false') $true
Check 'timer de GPU da partida a 10 s (a leitura é pelo NVML, sem processo)' $fpsText.Contains('$gameGpuTimer.Interval = [TimeSpan]::FromSeconds(10)') $true
# Test-AnticheatBlock com e sem a vigia em C#
foreach ($b in (& { $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'fps.ps1'), [ref]$null, [ref]$null); $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-AnticheatBlock' }, $true) | ForEach-Object { [scriptblock]::Create($_.Extent.Text) } })) { . $b }
$ANTICHEATS = 'processo-que-nao-existe-notch-teste'
$script:anticheatPause = $true; $script:stateWatch = New-Object psobject -Property @{ AnticheatOn = $true }
Check 'Test-AnticheatBlock usa a vigia em C# quando existe (anti-cheat ligado)' (Test-AnticheatBlock) $true
$script:stateWatch.AnticheatOn = $false
Check 'Test-AnticheatBlock usa a vigia em C# (anti-cheat desligado)' (Test-AnticheatBlock) $false
$script:stateWatch = $null
Check 'sem a vigia: confere os processos (nenhum aberto)' (Test-AnticheatBlock) $false
$script:anticheatPause = $false; $script:stateWatch = New-Object psobject -Property @{ AnticheatOn = $true }
Check 'opção "Pausar FPS com anti-cheat" desligada: nunca bloqueia' (Test-AnticheatBlock) $false

Remove-Item Env:NOTCH_SLEEP -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
