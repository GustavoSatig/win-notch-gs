# Teste do mudo do microfone (mic-key.cs e mic.ps1): a combinação do atalho (C# puro), a conversão do ajuste, o atalho ligando e soltando em jogo, tela cheia e anti-cheat,
# o conflito de combinação, "lê, inverte, relê", sem microfone, o estado só quando muda e a leitura no ciclo de 5 s da privacidade.
# Tudo com REGISTRO FALSO e MICROFONE FALSO: este teste nunca registra atalho no Windows, nunca lê nem muda o microfone de verdade e nunca escreve config.json.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\microfone.test.ps1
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
function Sent([string]$type) { , @($script:sent | Where-Object { $_.type -eq $type }) }
function Reset-Sent { $script:sent.Clear() }
function Get-FileText([string]$name) { [IO.File]::ReadAllText((Join-Path $HOST_DIR $name)) }

Add-Type -AssemblyName WindowsBase

# O mic.ps1 compila o mic-key.cs sozinho (fora do notch2.ps1 não há $script:csBundled). Nada é registrado: o tipo só é carregado
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false
function Test-WinKeyAnticheat { $script:anticheat }
. (Join-Path $HOST_DIR 'mic.ps1')
Check 'mic.ps1 carregou e compilou o mic-key.cs sem erro no log' @(@($script:logs | Where-Object { $_ -like 'Mudo do microfone (compilar)*' }).Count, [bool]('Notch2.MicKey.Hotkey' -as [type])) @(0, $true)

# ---------- 1. A combinação do atalho (C# puro, sem registrar nada) ----------
function Parse-Combo([string]$name) {
    $mods = [uint32]0; $vk = [uint32]0
    $ok = [Notch2.MicKey.Spec]::TryParse($name, [ref]$mods, [ref]$vk)
    '{0}/{1}/{2}' -f $ok, $mods, $vk
}
Check 'Ctrl+Alt+M: Ctrl (2) + Alt (1) + NOREPEAT (0x4000) e a tecla M (0x4D)' (Parse-Combo 'ctrlAltM') 'True/16387/77'
Check 'Pause: só NOREPEAT (segurar não fica ligando e desligando) e a tecla Pause (0x13)' (Parse-Combo 'pause') 'True/16384/19'
Check 'sem atalho (off) e texto desconhecido não registram nada' @((Parse-Combo 'off'), (Parse-Combo 'nenhum'), (Parse-Combo 'ctrlM'), (Parse-Combo '')) @('False/0/0', 'False/0/0', 'False/0/0', 'False/0/0')
Check 'os dois modificadores e a tecla são constantes do Windows' @([Notch2.MicKey.Spec]::MOD_ALT, [Notch2.MicKey.Spec]::MOD_CONTROL, [Notch2.MicKey.Spec]::MOD_NOREPEAT) @(1, 2, 16384)

# Privacidade e escopo: é RegisterHotKey (o Windows só avisa esta combinação), nunca gancho de teclado
$csText = Get-FileText 'mic-key.cs'
$psText = Get-FileText 'mic.ps1'
Check 'mic-key.cs usa RegisterHotKey e MOD_NOREPEAT' @(($csText -match 'RegisterHotKey\('), ($csText -match 'MOD_NOREPEAT')) @($true, $true)
Check 'mic-key.cs e mic.ps1 não têm gancho de teclado (SetWindowsHookEx, WH_KEYBOARD)' @(($csText -match 'SetWindowsHookEx'), ($csText -match 'WH_KEYBOARD'), ($psText -match 'SetWindowsHookEx'), ($psText -match 'WH_KEYBOARD')) @($false, $false, $false, $false)

# ---------- 2. Conversão do ajuste (settings-extra.ps1) ----------
. (Join-Path $HOST_DIR 'settings-extra.ps1')
Check 'ajuste: sem a chave vale Ctrl+Alt+M' (ConvertTo-MicSettings $null).atalho 'ctrlAltM'
Check 'ajuste: nenhum, ctrlAltM e pause valem' @((ConvertTo-MicSettings @{ atalho = 'nenhum' }).atalho, (ConvertTo-MicSettings @{ atalho = 'ctrlAltM' }).atalho, (ConvertTo-MicSettings ([pscustomobject]@{ atalho = 'pause' })).atalho) @('nenhum', 'ctrlAltM', 'pause')
Check 'ajuste: lixo (texto, maiúscula errada, número, booleano) vira o padrão' @((ConvertTo-MicSettings @{ atalho = 'F13' }).atalho, (ConvertTo-MicSettings @{ atalho = 'CTRLALTM' }).atalho, (ConvertTo-MicSettings @{ atalho = 3 }).atalho, (ConvertTo-MicSettings @{ atalho = $true }).atalho) @('ctrlAltM', 'ctrlAltM', 'ctrlAltM', 'ctrlAltM')
Check 'ajuste: para a interface, nenhum vira off e o resto fica igual' @((ConvertTo-UiMic @{ atalho = 'nenhum' }).hotkey, (ConvertTo-UiMic @{ atalho = 'pause' }).hotkey, (ConvertTo-UiMic $null).hotkey) @('off', 'pause', 'ctrlAltM')
Check 'ajuste: da interface, off vira nenhum; valor inválido vira o padrão' @((ConvertFrom-UiMic ([pscustomobject]@{ mic = [pscustomobject]@{ hotkey = 'off' } })).atalho, (ConvertFrom-UiMic ([pscustomobject]@{ mic = [pscustomobject]@{ hotkey = 'pause' } })).atalho, (ConvertFrom-UiMic ([pscustomobject]@{ mic = [pscustomobject]@{ hotkey = 'x' } })).atalho) @('nenhum', 'pause', 'ctrlAltM')
Check 'ajuste: mensagem sem o campo mic não conta (o salvamento mantém o salvo)' @((Test-UiMic ([pscustomobject]@{ size = 'M' })), (Test-UiMic ([pscustomobject]@{ mic = [pscustomobject]@{} })), (Test-UiMic ([pscustomobject]@{ mic = [pscustomobject]@{ hotkey = 'pause' } }))) @($false, $false, $true)

# ---------- 3. mic.ps1 com registro e microfone falsos ----------
# Registro falso do atalho: quais combinações o "Windows" aceita e quais outro programa já usa (erro 1409)
$script:accept = @{ ctrlAltM = $true; pause = $true }
$script:hooks = New-Object System.Collections.Generic.List[object]
function New-MicKeyHook([string]$name) {
    $ok = [bool]$script:accept[$name]
    $h = New-Object psobject -Property @{ Name = $name; Registered = $ok; Error = $(if ($ok) { 0 } else { 1409 }); Disposed = $false }
    $h | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }
    $script:hooks.Add($h)
    $h
}
# Microfone falso: nunca o de verdade
$script:micPresent = $true; $script:micMuted = $false; $script:micStuck = $false
$script:writes = New-Object System.Collections.Generic.List[bool]
$script:MIC_READER = { if ($script:micPresent) { [bool]$script:micMuted } else { $null } }
$script:MIC_WRITER = { param([bool]$mute) $script:writes.Add($mute); if (-not $script:micStuck) { $script:micMuted = $mute } }
function Mic-Msgs { , @($script:sent | Where-Object { $_.type -eq 'micKey' } | ForEach-Object { if ($_.reason) { "$($_.state):$($_.reason)" } else { $_.state } }) }

$script:notchSettings = [ordered]@{ microfone = [ordered]@{ atalho = 'ctrlAltM' } }
Check 'tudo normal: sem pausa' (Get-MicKeyPause) $null
Check 'o atalho escolhido sai do ajuste' (Get-MicKeyName) 'ctrlAltM'
Sync-MicKey -Force
Check 'liga: um atalho Ctrl+Alt+M registrado e o estado on mandado' @($script:hooks.Count, $script:hooks[0].Name, $script:hooks[0].Registered, (Mic-Msgs)[-1]) @(1, 'ctrlAltM', $true, 'on')
Sync-MicKey; Sync-MicKey
Check 'sincronizar de novo não cria outro atalho nem repete o estado' @($script:hooks.Count, (Mic-Msgs).Count) @(1, 1)
Sync-MicKey -Force
Check '-Force (interface recarregou) manda o estado de novo, sem outro atalho' @($script:hooks.Count, (Mic-Msgs).Count) @(1, 2)

# Jogo, tela cheia, anti-cheat e interface não pronta soltam o atalho (em tela cheia o notch some: mudar o microfone sem aviso seria perigoso)
Reset-Sent
$first = $script:hooks[0]
$script:gameOn = $true; Sync-MicKey
Check 'Modo Jogo: atalho solto (volta ao Windows e aos outros programas)' @($first.Disposed, ($null -eq $script:micKeyHook), (Get-MicKeyPause), (Mic-Msgs)[-1]) @($true, $true, 'game', 'paused:game')
$script:gameOn = $false; Sync-MicKey
Check 'saiu do Modo Jogo: atalho de novo' @(($null -ne $script:micKeyHook), $script:hooks.Count, (Mic-Msgs)[-1]) @($true, 2, 'on')
$second = $script:hooks[1]
$script:fullscreen = $true; Sync-MicKey
Check 'tela cheia: atalho solto' @($second.Disposed, ($null -eq $script:micKeyHook), (Get-MicKeyPause), (Mic-Msgs)[-1]) @($true, $true, 'fullscreen', 'paused:fullscreen')
$script:fullscreen = $false; Sync-MicKey
$script:anticheat = $true; Sync-MicKey
Check 'anti-cheat aberto: atalho solto' @(($null -eq $script:micKeyHook), (Get-MicKeyPause), (Mic-Msgs)[-1]) @($true, 'anticheat', 'paused:anticheat')
$script:anticheat = $false; Sync-MicKey
$script:uiReady = $false; Sync-MicKey
Check 'interface não pronta: atalho solto' @(($null -eq $script:micKeyHook), (Get-MicKeyPause), (Mic-Msgs)[-1]) @($true, 'noUi', 'paused:noUi')
$script:uiReady = $true; Sync-MicKey
Check 'tudo normal de novo: atalho ligado' @(($null -ne $script:micKeyHook), (Mic-Msgs)[-1]) @($true, 'on')
Check 'pausar e voltar nunca mexeu no microfone' $script:writes.Count 0

# Ajuste: trocar a combinação refaz o atalho; "nenhum" solta
$old = $script:micKeyHook
$script:notchSettings.microfone.atalho = 'pause'; Sync-MicKey
Check 'trocou para Pause: o atalho antigo foi solto e o novo é Pause' @($old.Disposed, $script:micKeyHook.Name, $script:micKeyHook.Registered, (Mic-Msgs)[-1]) @($true, 'pause', $true, 'on')
$old = $script:micKeyHook
$script:notchSettings.microfone.atalho = 'nenhum'; Sync-MicKey
Check 'nenhum: atalho solto e estado off' @($old.Disposed, ($null -eq $script:micKeyHook), (Get-MicKeyPause), (Mic-Msgs)[-1]) @($true, $true, 'off', 'off')
$script:notchSettings = [pscustomobject]@{ nada = 1 }
Check 'config antiga sem a chave microfone: vale Ctrl+Alt+M' @((Get-MicKeyName), (Get-MicKeyPause)) @('ctrlAltM', $null)
$script:notchSettings = [ordered]@{ microfone = [ordered]@{ atalho = 'ctrlAltM' } }

# Conflito: outro programa já usa a combinação (o Windows recusa com 1409)
Stop-MicKey
Reset-Sent; $script:logs.Clear(); $before = $script:hooks.Count
$script:accept.ctrlAltM = $false
Sync-MicKey
Check 'conflito: nenhum atalho fica registrado e a interface é avisada' @(($null -eq $script:micKeyHook), (Mic-Msgs)[-1], $script:hooks[$before].Disposed) @($true, 'conflict', $true)
Check 'conflito: vai para o log, com o código do Windows' @(@($script:logs | Where-Object { $_ -like '*recusou o atalho ctrlAltM*' -and $_ -like '*1409*' }).Count) @(1)
Sync-MicKey; Sync-MicKey
Check 'conflito: tentar de novo não repete o log nem a mensagem' @(@($script:logs | Where-Object { $_ -like '*recusou*' }).Count, (Mic-Msgs).Count) @(1, 1)
$script:notchSettings.microfone.atalho = 'pause'; Sync-MicKey
Check 'conflito: escolher outra combinação resolve' @(($null -ne $script:micKeyHook), $script:micKeyHook.Name, (Mic-Msgs)[-1]) @($true, 'pause', 'on')
$script:notchSettings.microfone.atalho = 'ctrlAltM'; Sync-MicKey
Check 'conflito: voltar para a combinação ocupada mostra o conflito de novo' @(($null -eq $script:micKeyHook), (Mic-Msgs)[-1]) @($true, 'conflict')
$script:accept.ctrlAltM = $true; Sync-MicKey
Check 'conflito: o outro programa largou a combinação, o atalho liga' @(($null -ne $script:micKeyHook), (Mic-Msgs)[-1]) @($true, 'on')
Check 'conflito, pausas e trocas nunca mexeram no microfone' $script:writes.Count 0

# ---------- 4. Ler, inverter, reler ----------
Reset-Sent; $script:micMuted = $false
Set-MicToggle 'key'
$m = (Sent 'micState')[0]
Check 'atalho com o microfone ligado: fica mudo e manda muted true, source key' @($script:micMuted, $m.type, $m.muted, $m.source, @($script:writes)[-1]) @($true, 'micState', $true, 'key', $true)
Set-MicToggle 'command'
$m = (Sent 'micState')[-1]
Check 'comando com o microfone mudo: volta a ligar (a pedido do Gustavo) e manda muted false, source command' @($script:micMuted, $m.muted, $m.source) @($false, $false, 'command')
Check 'cada pedido gravou uma vez' $script:writes.Count 2

# A releitura não bate (o driver ignorou): o aviso mostra o estado de verdade
Reset-Sent; $script:logs.Clear(); $script:micMuted = $false; $script:micStuck = $true
Set-MicToggle 'key'
$m = (Sent 'micState')[0]
Check 'releitura diferente do pedido: o aviso mostra o estado real (ainda ligado)' @($m.muted, $m.source) @($false, 'key')
Check 'releitura diferente: vai para o log' @(@($script:logs | Where-Object { $_ -like '*releitura não bateu*' }).Count) @(1)
$script:micStuck = $false

# Sem microfone
Reset-Sent; $script:micPresent = $false; $script:writes.Clear()
Set-MicToggle 'key'
$m = (Sent 'micState')[0]
Check 'sem microfone: muted null (nada gravado) e o aviso diz isso' @($m.muted, $m.source, $script:writes.Count, ($null -eq $m.muted)) @($null, 'key', 0, $true)
$json = ConvertTo-Json $m -Compress
Check 'sem microfone: o null vai como null no JSON (não vira {})' @(($json -match '"muted":null')) @($true)
$script:micPresent = $true

# Erro ao ler ou gravar não derruba nada
Reset-Sent; $script:logs.Clear()
$script:MIC_WRITER = { param([bool]$mute) throw 'driver quebrou' }
Set-MicToggle 'key'
Check 'gravar com erro: vai para o log e o aviso mostra o estado de verdade' @(@($script:logs | Where-Object { $_ -like 'Mudo do microfone (gravar)*' }).Count, (Sent 'micState').Count, (Sent 'micState')[0].muted) @(1, 1, $false)
$script:MIC_WRITER = { param([bool]$mute) $script:writes.Add($mute); if (-not $script:micStuck) { $script:micMuted = $mute } }

# O atalho apertado e a mensagem da interface
Reset-Sent; $script:micMuted = $false
Receive-MicKey
Check 'atalho apertado: inverte e conta source key' @($script:micMuted, (Sent 'micState')[0].source) @($true, 'key')
Invoke-MicAction ([pscustomobject]@{ type = 'micToggle' })
Check 'micToggle da interface: inverte e conta source command' @($script:micMuted, (Sent 'micState')[1].source) @($false, 'command')
$n = $script:sent.Count
Invoke-MicAction ([pscustomobject]@{ type = 'outra' })
Check 'mensagem de outro tipo não faz nada' $script:sent.Count $n

# ---------- 5. Estado lido no ciclo de 5 s (só avisa quando muda) ----------
$script:micLast = 'none'; Reset-Sent; $script:micMuted = $true
Read-MicState
Read-MicState
Check 'primeira leitura manda; a repetida não' @((Sent 'micState').Count, (Sent 'micState')[0].muted, (Sent 'micState')[0].source) @(1, $true, 'system')
$script:micMuted = $false; Read-MicState
Check 'mudou por fora (outro programa ou a tela Som): manda de novo, source system' @((Sent 'micState').Count, (Sent 'micState')[1].muted) @(2, $false)
$script:micPresent = $false; Read-MicState; Read-MicState
Check 'o microfone sumiu: manda null uma vez' @((Sent 'micState').Count, ($null -eq (Sent 'micState')[2].muted)) @(3, $true)
$script:micPresent = $true; $script:micMuted = $false; $script:MIC_READER = { throw 'leitura quebrou' }; $script:logs.Clear()
Read-MicState
Check 'leitura com erro: log e nenhuma mensagem nova' @((Sent 'micState').Count, @($script:logs | Where-Object { $_ -like 'Mudo do microfone (ler)*' }).Count) @(3, 1)
$script:MIC_READER = { if ($script:micPresent) { [bool]$script:micMuted } else { $null } }

# Integração com o ciclo da privacidade (system-icons.ps1 > Send-Privacy): lê o mudo só com algum app no microfone
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'system-icons.ps1'), [ref]$null, [ref]$null)
$sendPrivacy = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Send-Privacy' }, $true) | Select-Object -First 1
. ([scriptblock]::Create($sendPrivacy.Extent.Text))
Add-Type -TypeDefinition 'namespace Notch2.SysIcons { public class Consent { } }'
function ConvertTo-PrivacyUses($uses, $startApps) { , @($uses | Where-Object { $_ }) }
$privacyTimer = New-Object psobject -Property @{ IsEnabled = $false }
$privacyTimer | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true }
$privacyTimer | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false }
$script:startApps = @(); $script:sysIconsOn = $true; $script:privacySig = $null
$script:readCalls = 0
$script:MIC_READER = { $script:readCalls++; if ($script:micPresent) { [bool]$script:micMuted } else { $null } }
$script:PRIVACY_READER = { [pscustomobject]@{ Mic = @(); Cam = @() } }
$script:micLast = 'none'; Reset-Sent
Send-Privacy -Force
Check 'privacidade: ninguém no microfone, nenhuma leitura do mudo' $script:readCalls 0
$script:PRIVACY_READER = { [pscustomobject]@{ Mic = @('Teams'); Cam = @() } }
$script:micMuted = $true
Send-Privacy -Force
Check 'privacidade: Teams no microfone, o mudo é lido no mesmo ciclo e vai à interface' @($script:readCalls, (Sent 'micState').Count, (Sent 'micState')[0].muted, (Sent 'micState')[0].source) @(1, 1, $true, 'system')
$script:PRIVACY_READER = { [pscustomobject]@{ Mic = @(); Cam = @('Zoom') } }
Send-Privacy -Force
Check 'privacidade: só a câmera em uso, o mudo do microfone não é lido' $script:readCalls 1

# ---------- 6. Nunca liga o microfone sozinho ----------
$script:writes.Clear(); $script:micMuted = $true; Reset-Sent
Stop-MicKey; Sync-MicKey; $script:gameOn = $true; Sync-MicKey; $script:gameOn = $false; Sync-MicKey; Stop-MicKey
Check 'ligar, pausar, soltar e fechar o notch com o microfone mudo: nada foi gravado e continua mudo' @($script:writes.Count, $script:micMuted) @(0, $true)
Check 'Stop-MicKey solta tudo e esquece o estado' @(($null -eq $script:micKeyHook), ($null -eq $script:micKeyState)) @($true, $true)
Check 'o texto de mic.ps1 só grava o mudo dentro de Set-MicToggle' @(([regex]::Matches($psText, '& \$script:MIC_WRITER')).Count) @(1)

# ---------- 7. Ligação no host ----------
$notchText = Get-FileText 'notch2.ps1'
Check 'notch2.ps1: carrega mic.ps1 depois do osd-keys.ps1' @(($notchText.IndexOf("'mic.ps1'") -gt $notchText.IndexOf("'osd-keys.ps1'")), ($notchText.IndexOf("'osd-keys.ps1'") -gt 0)) @($true, $true)
Check 'notch2.ps1: o vigia de estado sincroniza o atalho junto do aviso das teclas' @(([regex]::Matches($notchText, 'Sync-MicKey')).Count -ge 2) @($true)
Check 'notch2.ps1: ao abrir a interface manda o estado do atalho (Sync-MicKey -Force)' @($notchText -match 'Sync-KeyOsd; Sync-MicKey -Force') @($true)
Check 'notch2.ps1: micToggle chama Invoke-MicAction' @($notchText -match "'micToggle'\s+\{ Invoke-MicAction") @($true)
Check 'notch2.ps1: ao fechar e quando a interface cai o atalho é solto' @(([regex]::Matches($notchText, 'Stop-KeyOsd; Stop-MicKey')).Count) @(2)
Check 'cs-bundle.ps1 lista o mic-key.cs' @((Get-FileText 'cs-bundle.ps1') -match "'mic-key\.cs'") @($true)
Check 'capabilities.ps1 tem o detector micKey' @((Get-FileText 'capabilities.ps1') -match 'micKey\s+=\s+\{') @($true)
Check 'settings.ps1 lê, manda e salva o microfone e sincroniza o atalho' @(((Get-FileText 'settings.ps1') -match 'microfone = ConvertTo-MicSettings'), ((Get-FileText 'settings.ps1') -match 'mic\s+= ConvertTo-UiMic'), ((Get-FileText 'settings.ps1') -match 'Test-UiMic \$msg'), ((Get-FileText 'settings.ps1') -match 'Sync-MicKey')) @($true, $true, $true, $true)
Check 'audio.ps1: o botão de mudo da tela Som atualiza o chip' @((Get-FileText 'audio.ps1') -match "micMute'\s+\{[^}]*Read-MicState") @($true)

Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo passou.' -ForegroundColor Green; exit 0 }
Write-Host "$script:failures falha(s)." -ForegroundColor Red
exit 1
