# Teste dos atalhos do cartão do Claude (mic-key.cs e ask-keys.ps1): as duas combinações (C# puro), o ajuste, o registro só com pedido em pé e a interface pedindo,
# as pausas (Modo Jogo, tela cheia, anti-cheat, interface), conflito em uma tecla só, pedido que some, "allow" mudando, id inválido, aperto repetido e fechamento.
# Pergunta (options): os números registrados sem o negar, o enviar, conflito em um número, o lado do Alt (AltGr solta até o pedido mudar) e a troca permissão <-> pergunta.
# Tudo com REGISTRO FALSO: este teste nunca registra atalho no Windows e nunca escreve config.json nem toca em claude\pedidos de verdade (pasta temporária).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\atalho-pedido.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-atalho-pedido-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$REQUESTS = Join-Path $TMP 'pedidos'
$null = New-Item -ItemType Directory -Force -Path $REQUESTS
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
function States { , @($script:sent | Where-Object { $_.type -eq 'askKeysState' } | ForEach-Object { if ($_.reason) { "$($_.state):$($_.reason)" } else { $_.state } }) }
function Add-Request([string]$id) { [IO.File]::WriteAllText((Join-Path $REQUESTS "$id.json"), '{}') }
function Remove-Request([string]$id) { Remove-Item (Join-Path $REQUESTS "$id.json") -ErrorAction SilentlyContinue }
function Ask([string]$id, $options, $allow = $false) { [pscustomobject]@{ type = 'askKeys'; id = $id; allow = $allow; options = $options } }
function Msg([string]$id, $allow) { [pscustomobject]@{ type = 'askKeys'; id = $id; allow = $allow } }

Add-Type -AssemblyName WindowsBase

# O mic.ps1 compila o mic-key.cs sozinho (fora do notch2.ps1 não há $script:csBundled). Nada é registrado: o tipo só é carregado
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false
function Test-WinKeyAnticheat { $script:anticheat }
. (Join-Path $HOST_DIR 'mic.ps1')
. (Join-Path $HOST_DIR 'ask-keys.ps1')
Check 'mic.ps1 compilou o mic-key.cs sem erro no log' @(@($script:logs | Where-Object { $_ -like 'Mudo do microfone (compilar)*' }).Count, [bool]('Notch2.MicKey.Hotkey' -as [type])) @(0, $true)

# ---------- 1. As combinações (C# puro, sem registrar nada) ----------
function Parse-Combo([string]$name) {
    $mods = [uint32]0; $vk = [uint32]0
    $ok = [Notch2.MicKey.Spec]::TryParse($name, [ref]$mods, [ref]$vk)
    '{0}/{1}/{2}' -f $ok, $mods, $vk
}
Check 'Ctrl+Alt+Enter: Ctrl (2) + Alt (1) + NOREPEAT (0x4000) e a tecla Enter (0x0D)' (Parse-Combo 'ctrlAltEnter') 'True/16387/13'
Check 'Ctrl+Alt+Backspace: os mesmos modificadores e a tecla Backspace (0x08)' (Parse-Combo 'ctrlAltBackspace') 'True/16387/8'
Check 'os nomes do cartão são os que o ask-keys.ps1 usa' @([Notch2.MicKey.Spec]::AskAllow, [Notch2.MicKey.Spec]::AskDeny, $ASK_KEY_COMBO.allow, $ASK_KEY_COMBO.deny) @('ctrlAltEnter', 'ctrlAltBackspace', 'ctrlAltEnter', 'ctrlAltBackspace')
Check 'as opções do microfone continuam as três de sempre (as do cartão não entram em Names)' ([Notch2.MicKey.Spec]::Names -join ',') 'off,ctrlAltM,pause'
Check 'o microfone continua igual (ctrlAltM e pause) e o resto não registra' @((Parse-Combo 'ctrlAltM'), (Parse-Combo 'pause'), (Parse-Combo 'ctrlAltReturn'), (Parse-Combo 'enter'), (Parse-Combo 'CTRLALTENTER'), (Parse-Combo '')) @('True/16387/77', 'True/16384/19', 'False/0/0', 'False/0/0', 'False/0/0', 'False/0/0')
Check 'Ctrl+Alt+1 a 6: os números de cima das letras (0x31 a 0x36), com os mesmos modificadores' (1..6 | ForEach-Object { Parse-Combo "ctrlAlt$_" }) (1..6 | ForEach-Object { "True/16387/$(48 + $_)" })
Check 'fora de 1 a 6 (0, 7, 12, letra, número de outro alfabeto) não registra' @((Parse-Combo 'ctrlAlt0'), (Parse-Combo 'ctrlAlt7'), (Parse-Combo 'ctrlAlt12'), (Parse-Combo 'ctrlAltA'), (Parse-Combo 'ctrlAlt'), (Parse-Combo ('ctrlAlt' + [char]0x0661)), (Parse-Combo 'CTRLALT1')) (@('False/0/0') * 7)
Check 'os números do ask-keys.ps1 são os do C#' @((1..6 | ForEach-Object { $ASK_KEY_COMBO["option$_"] -ceq ([Notch2.MicKey.Spec]::AskOption + $_) }) + @($ASK_KEY_OPTIONS -eq [Notch2.MicKey.Spec]::AskOptions)) (@($true) * 7)
Check 'lado do Alt: esquerdo, direito (AltGr), os dois (na dúvida, AltGr) e nenhum' @([Notch2.MicKey.Spec]::AltSide($true, $false), [Notch2.MicKey.Spec]::AltSide($false, $true), [Notch2.MicKey.Spec]::AltSide($true, $true), [Notch2.MicKey.Spec]::AltSide($false, $false)) @(1, 2, 2, 0)
Check 'os lados no ask-keys.ps1 são os do C#' @($ASK_KEY_ALT_LEFT, $ASK_KEY_ALT_RIGHT) @([Notch2.MicKey.Spec]::ALT_LEFT, [Notch2.MicKey.Spec]::ALT_RIGHT)
# O bloco de cada tecla, sem registrar nada: New-Object e Receive-AskKey falsos só aqui
$realReceive = ${function:Receive-AskKey}
$script:pressed = @()
function New-Object($TypeName, $ArgumentList) { , $ArgumentList }
function Receive-AskKey([string]$action) { $script:pressed += $action }
$names = @($ASK_KEY_COMBO.Keys | Sort-Object)
$combos = @(foreach ($n in $names) { $made = New-AskKeyHook $ASK_KEY_COMBO[$n] $n; $made[1].Invoke(); $made[2] })
Remove-Item function:New-Object
${function:Receive-AskKey} = $realReceive
Check 'cada tecla registrada avisa a própria ação, com a combinação dela' @(($script:pressed -join '/'), ($combos -join '/')) @(($names -join '/'), (@($names | ForEach-Object { $ASK_KEY_COMBO[$_] }) -join '/'))
$csText = Get-FileText 'mic-key.cs'; $psText = Get-FileText 'ask-keys.ps1'
Check 'sem gancho de teclado: só RegisterHotKey (o Windows avisa estas duas combinações e mais nada)' @(($csText -match 'RegisterHotKey\('), ($csText -match 'SetWindowsHookEx'), ($psText -match 'SetWindowsHookEx'), ($psText -match 'WH_KEYBOARD')) @($true, $false, $false, $false)

# ---------- 2. Registro falso ----------
$script:accept = @{ ctrlAltEnter = $true; ctrlAltBackspace = $true; ctrlAlt1 = $true; ctrlAlt2 = $true; ctrlAlt3 = $true; ctrlAlt4 = $true; ctrlAlt5 = $true; ctrlAlt6 = $true }
$script:hooks = New-Object System.Collections.Generic.List[object]
function New-AskKeyHook([string]$name, [string]$action) {
    $ok = [bool]$script:accept[$name]
    $h = New-Object psobject -Property @{ Name = $name; Action = $action; Registered = $ok; Error = $(if ($ok) { 0 } else { 1409 }); Disposed = $false; Alt = 1 }
    $h | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }
    $script:hooks.Add($h)
    $h
}
function LiveList { @($script:hooks | Where-Object { $_.Registered -and -not $_.Disposed } | ForEach-Object { $_.Action }) }
function Live { (@(LiveList) | Sort-Object) -join '+' }   # as teclas registradas agora, em ordem: '' | 'deny' | 'allow+deny'
function LiveN { @(LiveList).Count }

$script:notchSettings = [ordered]@{ atalhoPedido = $true }
Check 'sem pedido: nada registrado e estado idle' @($script:hooks.Count, (Get-AskKeysPause)) @(0, $null)
Sync-AskKeys -Force
Check 'sem pedido: estado idle, nenhuma tecla' @((States)[-1], $script:hooks.Count) @('idle', 0)

# O pedido existe e a interface o pede, sem permitir ainda (cartão recém-chegado, perigoso ou cortado)
Add-Request 'abc-1'
Invoke-AskKeysAction (Msg 'abc-1' $false)
Check 'pedido na tela e allow false: só o Negar (Ctrl+Alt+Backspace) é registrado' @((Live), (States)[-1]) @('deny', 'on')
Check 'log diz ligado (só negar), nunca o pedido' @(@($script:logs | Where-Object { $_ -like 'Atalho do pedido: ligado (deny)' }).Count, @($script:logs | Where-Object { $_ -like '*abc-1*' }).Count) @(1, 0)
Invoke-AskKeysAction (Msg 'abc-1' $true)
Check 'allow true: o Permitir (Ctrl+Alt+Enter) entra e o Negar fica o mesmo' @((Live), $script:hooks.Count) @('allow+deny', 2)
Invoke-AskKeysAction (Msg 'abc-1' $true)
Check 'repetir a mesma mensagem não registra de novo' $script:hooks.Count 2
Invoke-AskKeysAction (Msg 'abc-1' $false)
Check 'allow voltou a false: o Permitir é solto, o Negar continua' @((Live), @($script:hooks | Where-Object { $_.Action -eq 'allow' -and $_.Disposed }).Count) @('deny', 1)

# allow só vale com um booleano true de verdade
foreach ($bad in @('true', 1, 'sim', $null)) {
    Invoke-AskKeysAction (Msg 'abc-1' $bad)
}
Check 'allow que não é booleano true (texto, número, nulo) nunca registra o Permitir' (Live) 'deny'

# Id fora do formato = sem pedido: solta tudo
foreach ($badId in @('', '../x', 'a b', "abc-1`n", ('a' * 129), 'ação')) {
    Invoke-AskKeysAction (Msg 'abc-1' $true)
    Invoke-AskKeysAction (Msg $badId $true)
    Check "id inválido ($($badId.Length) caracteres) solta as duas teclas" @((LiveN), $script:askWant.id) @(0, $null)
}
Invoke-AskKeysAction ([pscustomobject]@{ type = 'askKeys'; id = $null; allow = $true })
Check 'id nulo (a interface soltou) mantém as duas soltas' (LiveN) 0
Invoke-AskKeysAction ([pscustomobject]@{ type = 'askKeys'; id = 42; allow = $true })
Check 'id que não é texto não registra' (LiveN) 0

# O pedido não existe no disco (pedido de outra origem, "desk-", já respondido): nada registra
Invoke-AskKeysAction (Msg 'desk-9' $true)
Check 'pedido sem arquivo em claude\pedidos (ex.: desk-): nenhuma tecla' @((LiveN), $script:askWant.id) @(0, $null)

# ---------- 3. O pedido some do disco ----------
Invoke-AskKeysAction (Msg 'abc-1' $true)
Check 'de volta com os dois registrados' (Live) 'allow+deny'
Reset-Sent; $script:logs.Clear()
Remove-Request 'abc-1'
Sync-AskKeys   # (o Update-Claude chama isto quando a pasta muda)
Check 'o pedido sumiu: as duas teclas soltas na hora, sem a interface pedir' @((LiveN), $script:askWant.id, (States)[-1]) @(0, $null, 'idle')
Check 'log: solto (sem pedido)' @(@($script:logs | Where-Object { $_ -eq 'Atalho do pedido: solto (sem pedido)' }).Count) @(1)
Sync-AskKeys; Sync-AskKeys
Check 'sincronizar de novo não repete log nem estado' @(@($script:logs | Where-Object { $_ -like 'Atalho do pedido: solto*' }).Count, (States).Count) @(1, 1)

# ---------- 4. Pausas: Modo Jogo, tela cheia, anti-cheat, interface não pronta, ajuste desligado ----------
Add-Request 'p2'
function Arm { Invoke-AskKeysAction (Msg 'p2' $true) }
Arm
Check 'pedido novo: as duas teclas' (Live) 'allow+deny'
$script:gameOn = $true; Reset-Sent; Sync-AskKeys
Check 'Modo Jogo: tudo solto, estado paused:game' @((LiveN), (Get-AskKeysPause), (States)[-1]) @(0, 'game', 'paused:game')
Invoke-AskKeysAction (Msg 'p2' $true)
Check 'Modo Jogo: a interface pedir de novo não registra nada' (LiveN) 0
$script:gameOn = $false; Arm
Check 'saiu do Modo Jogo e a interface pediu de novo: duas teclas' (Live) 'allow+deny'
$script:fullscreen = $true; Reset-Sent; Sync-AskKeys
Check 'tela cheia: solto, paused:fullscreen' @((LiveN), (States)[-1]) @(0, 'paused:fullscreen')
$script:fullscreen = $false; Arm
$script:anticheat = $true; Reset-Sent; Sync-AskKeys
Check 'anti-cheat aberto (FACEIT, Gamers Club): solto, paused:anticheat' @((LiveN), (States)[-1]) @(0, 'paused:anticheat')
Invoke-AskKeysAction (Msg 'p2' $true)
Check 'anti-cheat: pedir de novo não registra nada' (LiveN) 0
$script:anticheat = $false; Arm
$script:uiReady = $false; Reset-Sent; Sync-AskKeys
Check 'interface não pronta: solto, paused:noUi' @((LiveN), (States)[-1]) @(0, 'paused:noUi')
$script:uiReady = $true; Arm
$script:notchSettings.atalhoPedido = $false; Reset-Sent; Sync-AskKeys
Check 'ajuste desligado: solto e estado off' @((LiveN), (Get-AskKeysPause), (States)[-1]) @(0, 'off', 'off')
Invoke-AskKeysAction (Msg 'p2' $true)
Check 'ajuste desligado: a interface pedir não registra nada' (LiveN) 0
$script:notchSettings.atalhoPedido = $true; Arm
Check 'ajuste ligado de novo: as duas teclas' (Live) 'allow+deny'
$script:notchSettings = [pscustomobject]@{ nada = 1 }
Check 'config antiga sem a chave atalhoPedido: ligado' (Get-AskKeysPause) $null
$script:notchSettings = [ordered]@{ atalhoPedido = $true }

# ---------- 5. Conflito: outro programa já usa uma das combinações ----------
Stop-AskKeys; Reset-Sent; $script:logs.Clear(); $before = $script:hooks.Count
$script:accept.ctrlAltEnter = $false
Add-Request 'c3'
Invoke-AskKeysAction (Msg 'c3' $true)
Check 'conflito só no Permitir: o Negar continua registrado e o estado é conflict:allow' @((Live), (States)[-1], $script:hooks[$before + 1].Disposed) @('deny', 'conflict:allow', $true)
Check 'conflito vai para o log uma vez, com o código do Windows' @(@($script:logs | Where-Object { $_ -like '*recusou a tecla de allow*1409*' }).Count) @(1)
Sync-AskKeys; Invoke-AskKeysAction (Msg 'c3' $true)
Check 'tentar de novo não repete o log' @(@($script:logs | Where-Object { $_ -like '*recusou*' }).Count) @(1)
Remove-Request 'c3'; Sync-AskKeys
Check 'o pedido acabou: solto, mas o conflito fica anotado para os Ajustes' @((LiveN), (States)[-1]) @(0, 'conflict:allow')
$script:accept.ctrlAltBackspace = $false
Add-Request 'c4'; Invoke-AskKeysAction (Msg 'c4' $true)
Check 'as duas ocupadas: nada registrado e conflict:both' @((LiveN), (States)[-1]) @(0, 'conflict:both')
$script:accept.ctrlAltEnter = $true; $script:accept.ctrlAltBackspace = $true
Invoke-AskKeysAction (Msg 'c4' $true)
Check 'o outro programa largou as combinações: as duas ligam e o conflito some' @((Live), (States)[-1]) @('allow+deny', 'on')
$script:accept.ctrlAltEnter = $false
Stop-AskKeys; Invoke-AskKeysAction (Msg 'c4' $true)
$script:notchSettings.atalhoPedido = $false; Sync-AskKeys
Check 'ajuste desligado apaga o conflito anotado' @((States)[-1], [bool]$script:askConflict.allow) @('off', $false)
$script:notchSettings.atalhoPedido = $true; $script:accept.ctrlAltEnter = $true
Stop-AskKeys; Remove-Request 'c4'

# ---------- 6. O aperto: o host só avisa; ignora o que a interface não pediu ----------
Add-Request 'k5'
Invoke-AskKeysAction (Msg 'k5' $false)
Reset-Sent
Receive-AskKey 'allow'
Check 'Permitir apertado com allow false (não deveria estar registrado): nada é avisado' @((Sent 'askKey').Count) @(0)
$script:askKeyLastAt = @{}
Receive-AskKey 'deny'
$k = (Sent 'askKey')
Check 'Negar apertado: a interface é avisada com o id e a ação' @($k.Count, $k[0].id, $k[0].action) @(1, 'k5', 'deny')
Receive-AskKey 'deny'
Check 'segundo aperto em menos de 400 ms vale um só' (Sent 'askKey').Count 1
$script:askKeyLastAt = @{ deny = [DateTime]::UtcNow.AddMilliseconds(-500) }
Invoke-AskKeysAction (Msg 'k5' $true)
Receive-AskKey 'allow'
Check 'passados 400 ms o Permitir (agora liberado) é avisado' @((Sent 'askKey').Count, (Sent 'askKey')[-1].action) @(2, 'allow')
Check 'ação desconhecida é ignorada' @(((& { $script:askKeyLastAt = @{}; Receive-AskKey 'xyz'; (Sent 'askKey').Count }))) @(2)
# Pedido some entre o registro e o aperto: o aperto solta tudo em vez de avisar
Remove-Request 'k5'; $script:askKeyLastAt = @{}; Reset-Sent
Receive-AskKey 'deny'
Check 'aperto com o pedido já apagado: nada é avisado e as teclas soltam' @((Sent 'askKey').Count, (LiveN)) @(0, 0)
# Pausa entre o registro e o aperto
Add-Request 'k6'; Invoke-AskKeysAction (Msg 'k6' $true); Reset-Sent
$script:gameOn = $true; $script:askKeyLastAt = @{}
Receive-AskKey 'deny'
Check 'aperto já em Modo Jogo: nada é avisado e solta' @((Sent 'askKey').Count, (LiveN)) @(0, 0)
$script:gameOn = $false
Check 'sem pedido em pé (interface soltou), aperto atrasado não avisa' @(((& { Stop-AskKeys; $script:askKeyLastAt = @{}; Receive-AskKey 'deny'; (Sent 'askKey').Count }))) @(0)
Remove-Request 'k6'

# ---------- 7. Fechamento e queda do WebView2 ----------
Add-Request 'z7'; Invoke-AskKeysAction (Msg 'z7' $true)
$live = @($script:hooks | Where-Object { -not $_.Disposed -and $_.Registered })
Stop-AskKeys
Check 'Stop-AskKeys solta as duas, esquece o pedido e o estado' @($live.Count, @($live | Where-Object { -not $_.Disposed }).Count, $script:askWant.id, ($null -eq $script:askKeysState)) @(2, 0, $null, $true)
Sync-AskKeys -Force
Check 'depois de fechar, ready (-Force) manda o estado de novo' (States)[-1] 'idle'
Remove-Request 'z7'

# ---------- 8. Pergunta: números, enviar, AltGr e conflito ----------
function Set-Alt([string]$action, [int]$side) { foreach ($h in $script:hooks) { if ($h.Action -ceq $action -and $h.Registered -and -not $h.Disposed) { $h.Alt = $side } } }
Stop-AskKeys; $script:askKeyLastAt = @{}; $script:logs.Clear(); Reset-Sent
Add-Request 'q1'; Add-Request 'q2'; Add-Request 'perm'
Invoke-AskKeysAction (Ask 'q1' 3)
Check 'pergunta de 3 opções: só os números 1 a 3, sem negar nem enviar' @((Live), (States)[-1]) @('option1+option2+option3', 'on')
Check 'log diz ligado (options), nunca o pedido nem quantas' @(@($script:logs | Where-Object { $_ -ceq 'Atalho do pedido: ligado (options)' }).Count, @($script:logs | Where-Object { $_ -like '*q1*' }).Count) @(1, 0)
$made = $script:hooks.Count
Invoke-AskKeysAction (Ask 'q1' 3 $true)
Check 'marcou uma (várias escolhas): entra o enviar e os números continuam os mesmos' @((Live), ($script:hooks.Count - $made)) @('allow+option1+option2+option3', 1)
Invoke-AskKeysAction (Ask 'q1' 3 $false)
Check 'desmarcou tudo: solta só o enviar' (Live) 'option1+option2+option3'
Invoke-AskKeysAction (Ask 'q1' 6)
Check '6 opções: os seis números' (LiveN) 6
Invoke-AskKeysAction (Ask 'q1' 2)
Check 'pergunta menor no mesmo pedido: sobram só os dela' (Live) 'option1+option2'
foreach ($bad in @(7, -1, 2.5, '3', $true)) {
    Invoke-AskKeysAction (Ask 'q1' 2)
    Invoke-AskKeysAction (Ask 'q1' $bad $true)
    Check "options inválido ($bad) solta tudo: nunca vira permissão" @((LiveN), $script:askWant.id) @(0, $null)
}
Invoke-AskKeysAction (Ask 'perm' 0 $true)
Check 'options 0 = permissão, como sempre' (Live) 'allow+deny'
Invoke-AskKeysAction (Ask 'q1' 2)
Check 'permissão -> pergunta: negar e permitir soltos, números ligados' (Live) 'option1+option2'
Invoke-AskKeysAction (Msg 'perm' $false)
Check 'pergunta -> permissão: números soltos, só o negar' (Live) 'deny'

# O aperto
Invoke-AskKeysAction (Ask 'q1' 3); Reset-Sent
Receive-AskKey 'option2'
$k = (Sent 'askKey')
Check 'Ctrl+Alt+2: avisa option 2 do pedido' @($k.Count, $k[0].id, $k[0].action, $k[0].option, ($k[0].option -is [int])) @(1, 'q1', 'option', 2, $true)
Receive-AskKey 'option2'; Receive-AskKey 'option3'
Check 'o bloqueio de 400 ms é por tecla: o 2 repetido não vale, o 3 vale' @((Sent 'askKey' | ForEach-Object { $_ } | ForEach-Object { $_.option })) @(2, 3)
$script:askKeyLastAt = @{}
Receive-AskKey 'option4'; Receive-AskKey 'deny'; Receive-AskKey 'allow'
Check 'número além das opções, negar e enviar sem nada marcado: nada é avisado' (Sent 'askKey').Count 2
Set-Alt 'option1' 0; Receive-AskKey 'option1'
Check 'sem Alt no instante da mensagem (atrasada, janela de administrador): ignora e continua registrado' @((Sent 'askKey').Count, (Live)) @(2, 'option1+option2+option3')

# AltGr
$script:logs.Clear(); Set-Alt 'option2' 2; Receive-AskKey 'option2'
Check 'AltGr+2: não responde, solta os números e avisa paused:altgr' @((Sent 'askKey').Count, (LiveN), (States)[-1]) @(2, 0, 'paused:altgr')
Check 'log: solto (altgr)' @($script:logs | Where-Object { $_ -ceq 'Atalho do pedido: solto (altgr)' }).Count 1
Receive-AskKey 'option1'
Check 'aperto que já estava a caminho quando soltou: ignorado' (Sent 'askKey').Count 2
Invoke-AskKeysAction (Ask 'q1' 3 $true); Sync-AskKeys
Check 'o mesmo pedido continua sem teclas (marcar, sincronizar)' @((LiveN), (States)[-1]) @(0, 'paused:altgr')
Invoke-AskKeysAction (Ask $null 0); Invoke-AskKeysAction (Ask 'q1' 2)
Check 'passo seguinte ou cartão coberto e de volta: o mesmo pedido, ainda sem teclas' (LiveN) 0
Invoke-AskKeysAction (Ask 'q2' 2)
Check 'outro pedido na tela: os números voltam' @((Live), (States)[-1]) @('option1+option2', 'on')
Invoke-AskKeysAction (Ask 'q2' 2 $true); Set-Alt 'allow' 2; Reset-Sent; $script:askKeyLastAt = @{}; Receive-AskKey 'allow'
Check 'AltGr+Enter na pergunta também não envia' @((Sent 'askKey').Count, (LiveN)) @(0, 0)
Invoke-AskKeysAction (Msg 'perm' $true); Set-Alt 'allow' 0; $script:askKeyLastAt = @{}; Receive-AskKey 'allow'
Check 'o cartão de permissão continua igual: não olha o lado do Alt' (Sent 'askKey').Count 1

# Conflito em um número
$script:accept.ctrlAlt2 = $false; Stop-AskKeys; Reset-Sent; $script:logs.Clear()
Invoke-AskKeysAction (Ask 'q1' 3)
Check 'Ctrl+Alt+2 ocupado: 1 e 3 continuam, conflict:options com o número' @((Live), (States)[-1], ((Sent 'askKeysState')[-1].taken -join '/')) @('option1+option3', 'conflict:options', '2')
Check 'taken vai como lista mesmo com um só' (((Sent 'askKeysState')[-1] | ConvertTo-Json -Compress) -match '"taken":\[2\]') $true
Check 'recusa no log uma vez' @($script:logs | Where-Object { $_ -like '*recusou a tecla de option2*1409*' }).Count 1
Invoke-AskKeysAction (Ask 'q1' 1)
Check 'pergunta que não usa o número ocupado: on' (States)[-1] 'on'
$script:accept.ctrlAltEnter = $false; Invoke-AskKeysAction (Ask 'q1' 3 $true)
Check 'número e enviar ocupados: conflict:both' @((Live), (States)[-1]) @('option1+option3', 'conflict:both')
$script:accept.ctrlAltEnter = $true; Invoke-AskKeysAction (Msg 'perm' $true)
Check 'permissão não mostra conflito de número' @((Live), (States)[-1]) @('allow+deny', 'on')
$script:accept.ctrlAlt2 = $true

# Pausas e pedido que some
Invoke-AskKeysAction (Ask 'q1' 4)
$script:gameOn = $true; Sync-AskKeys
Check 'Modo Jogo solta os números' @((LiveN), (States)[-1]) @(0, 'paused:game')
$script:gameOn = $false; Invoke-AskKeysAction (Ask 'q1' 4); $script:anticheat = $true; Sync-AskKeys
Check 'anti-cheat aberto solta os números' @((LiveN), (States)[-1]) @(0, 'paused:anticheat')
$script:anticheat = $false; Invoke-AskKeysAction (Ask 'q1' 4)
Remove-Request 'q1'; Sync-AskKeys
Check 'a pergunta sumiu do disco: tudo solto' @((LiveN), $script:askWant.id, $script:askWant.options) @(0, $null, 0)
Invoke-AskKeysAction (Ask 'q2' 2 $true); Stop-AskKeys
Check 'fechar o notch solta números e enviar' (LiveN) 0
Remove-Request 'q2'; Remove-Request 'perm'

# ---------- 9. Ligação no host ----------
$notchText = Get-FileText 'notch2.ps1'
Check 'notch2.ps1: carrega ask-keys.ps1 depois do mic.ps1' @(($notchText.IndexOf("'ask-keys.ps1'") -gt $notchText.IndexOf("'mic.ps1'")), ($notchText.IndexOf("'mic.ps1'") -gt 0)) @($true, $true)
Check 'notch2.ps1: o vigia de estado (jogo, tela cheia) sincroniza os atalhos do pedido' @($notchText -match 'Sync-MicKey\s+#[^\r\n]*\r?\n\s*Sync-AskKeys') @($true)
Check 'notch2.ps1: ao abrir a interface esquece o pedido antigo e manda o estado (Stop-AskKeys; Sync-AskKeys -Force)' @($notchText -match 'Sync-MicKey -Force; Stop-AskKeys; Sync-AskKeys -Force') @($true)
Check "notch2.ps1: 'askKeys' chama Invoke-AskKeysAction" @($notchText -match "'askKeys'\s+\{ Invoke-AskKeysAction") @($true)
Check 'notch2.ps1: ao fechar e quando a interface cai as teclas são soltas' @(([regex]::Matches($notchText, 'Stop-MicKey; Stop-AskKeys')).Count) @(2)
Check 'claude.ps1: Update-Claude sincroniza as teclas (pedido que sumiu)' @((Get-FileText 'claude.ps1') -match 'Sync-AskKeys') @($true)
Check 'settings.ps1: lê, manda, salva e sincroniza atalhoPedido' @(((Get-FileText 'settings.ps1') -match 'atalhoPedido = ConvertTo-ExtraBool \(Get-ExtraProp \$cfg'), ((Get-FileText 'settings.ps1') -match 'askKeys\s+= ConvertTo-ExtraBool \$s\.atalhoPedido'), ((Get-FileText 'settings.ps1') -match 'ConvertTo-ExtraBool \$msg\.askKeys'), ((Get-FileText 'settings.ps1') -match 'Sync-AskKeys')) @($true, $true, $true, $true)
Check 'capabilities.ps1 tem o detector askKeys' @((Get-FileText 'capabilities.ps1') -match 'askKeys\s+=\s+\{') @($true)
Check 'o mic-key.cs continua no pacote (as duas combinações vivem nele)' @((Get-FileText 'cs-bundle.ps1') -match "'mic-key\.cs'") @($true)

Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo passou.' -ForegroundColor Green; exit 0 }
Write-Host "$script:failures falha(s)." -ForegroundColor Red
exit 1
