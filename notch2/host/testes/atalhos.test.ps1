# Teste do shortcuts.ps1 (Celular › Atalhos): validação (os mesmos casos do editor, ui\tools\testes\fixtures\atalhos-casos.json), leitura da config,
# execução passo a passo com relógio e runners falsos (ordem, Avell ocupado, espera, Modo Jogo, um por vez) e a API (shortcuts.list, shortcut.run, state.get).
# Sem notch, sem janela e sem mexer no sistema: Invoke-UiMessage, Send-ToUi e o abridor de apps são falsos e só registram o que receberam.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\atalhos.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$CASES = Join-Path (Split-Path $HOST_DIR -Parent) 'ui\tools\testes\fixtures\atalhos-casos.json'
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ('notch-atalhos-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$VERSION = '9.9.9'
$HAS_AVELL = $true
$win = $null
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:avellProc = 'avell'; $script:gameProc = 'game'
$script:notchSettings = @{ api = @{ ligada = $true }; atalhos = @() }
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]        # JSON que foi para o Invoke-UiMessage
$script:shell = New-Object System.Collections.Generic.List[string]     # JSON que foi para o Send-ToUi
$script:launched = New-Object System.Collections.Generic.List[string]  # AppIDs que o abridor falso recebeu
$script:running = @()                                                  # processos "rodando" (avell, game)
$script:blockedTypes = @(); $script:modulesOff = @(); $script:screenBusy = $false
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Invoke-UiMessage($json) { $script:ui.Add($json) }
function Send-ToUi($obj) { $script:shell.Add(($obj | ConvertTo-Json -Compress)) }
function Test-ModuleBlocked([string]$type) { $script:blockedTypes -contains $type }
function Test-ModuleOn([string]$key) { $script:modulesOff -notcontains $key }
function Test-Capability([string]$name) { $true }
function Test-Running($proc) { $script:running -contains $proc }
function Get-RemotePowerPending { $null }
function Test-RemoteScreenBusy { [bool]$script:screenBusy }
function Update-StartApps { }
$script:startAppIds = @{ 'Microsoft.Teams!App' = 'Teams'; 'Code!App' = 'VS Code'; 'Steam!App' = 'Steam' }
$script:REMOTE_LAUNCHER = { param($aumid) $script:launched.Add([string]$aumid) }
. (Join-Path $HOST_DIR 'api.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1')
function Find-ApiMediaId { 'spotify' }
function Read-ApiMute { $false }
function Read-ApiMicMute { $false }
function Read-ApiSystem { @{ cpu = 1; ram = 2; bateria = $null } }
function Read-ApiVolume { 35 }
function Read-ApiPowerMode { 'balanced' }
function Read-ApiAvellMode { 'Balance' }
# o relógio do atalho e o Dispatcher: falsos
$script:clockNow = 1000.0
$script:SHORTCUT_CLOCK = { $script:clockNow }
$script:timerOn = $false
function Start-ShortcutTimer { $script:timerOn = $true }
function Stop-ShortcutTimer { $script:timerOn = $false }

function Reset-Fakes {
    $script:ui.Clear(); $script:shell.Clear(); $script:launched.Clear(); $script:logLines.Clear(); $script:apiStamps.Clear()
    $script:gameOn = $false; $script:fullscreen = $false; $script:running = @(); $script:blockedTypes = @(); $script:modulesOff = @(); $script:screenBusy = $false
    $script:shortcutRun = $null; $script:shortcutEnd = $null; $script:timerOn = $false; $script:clockNow = 1000.0
}
function New-Step([string]$acao, $valor = $null) { [pscustomobject]@{ acao = $acao; valor = $valor } }
function Set-Shortcuts($items) { $script:notchSettings.atalhos = ConvertTo-ShortcutList $items }
function New-Item2([string]$id, [string]$nome, $passos, [string]$icone = 'zap') { [pscustomobject]@{ id = $id; nome = $nome; icone = $icone; passos = @($passos) } }
# Anda o relógio de 0,25 em 0,25 s e chama o Update-ShortcutRun; devolve os segundos andados (até acabar o atalho ou chegar no limite)
function Step-Run([double]$maxS = 120) {
    $t = 0.0
    while ($script:shortcutRun -and $t -lt $maxS) { $script:clockNow += 0.25; $t += 0.25; Update-ShortcutRun }
    $t
}
function Ui-Types { @($script:ui | ForEach-Object { $j = $_ | ConvertFrom-Json; if ($j.type -eq 'avell') { "avell:$($j.mode)" } elseif ($j.type -eq 'volume') { "volume:$($j.value)" } elseif ($j.type -eq 'gameMode') { "game:$($j.on)" } elseif ($j.type -eq 'media') { "media:$($j.action)" } elseif ($j.type -eq 'launch') { "launch:$($j.target)" } elseif ($j.type -eq 'powerMode') { "power:$($j.mode)" } else { $j.type } }) }

# ----- 1. validação: os mesmos casos do editor -----
$cases = Get-Content -LiteralPath $CASES -Raw -Encoding UTF8 | ConvertFrom-Json
Check 'casos: o arquivo tem os casos' ($cases.Count -ge 30) $true
foreach ($case in $cases) {
    $steps = @(foreach ($s in @($case.passos)) { [pscustomobject]@{ acao = $s.action; valor = $s.value } })
    $expected = if ($null -eq $case.problema) { '' } else { [string]$case.problema }
    Check "passos: $($case.nome)" ([string](Test-ShortcutSteps $steps)) $expected
}

# ----- 2. leitura da config: item inválido sai inteiro, sem o nome no log -----
Reset-Fakes
$ok1 = New-Item2 'trab0001' 'Modo trabalho' @((New-Step 'avell.office'), (New-Step 'app.open' 'Microsoft.Teams!App'), (New-Step 'sound.volume' 30)) 'briefcase'
$list = ConvertTo-ShortcutList @($ok1, (New-Item2 'ABCD1234' 'Segredo1' @(New-Step 'wait' 1)), (New-Item2 'trab0001' 'Segredo2' @(New-Step 'wait' 1)), (New-Item2 'nome0001' ('x' * 25) @(New-Step 'wait' 1)), (New-Item2 'nome0002' '   ' @(New-Step 'wait' 1)), (New-Item2 'icon0001' 'Segredo3' @(New-Step 'wait' 1) 'skull'), (New-Item2 'pass0001' 'Segredo4' @(New-Step 'pc.shutdown')), (New-Item2 'jogo0001' 'Jogo' @((New-Step 'game.on'), (New-Step 'media.next'))), $null)
Check 'config: ficam só os válidos' @($list | ForEach-Object { $_.id }) @('trab0001', 'jogo0001')
Check 'config: nome limpo e passos copiados' @($list[0].nome, $list[0].passos.Count, $list[0].passos[2].valor, ($null -eq $list[0].passos[0].valor)) @('Modo trabalho', 3, 30, $true)
Check 'config: 6 itens descartados, 6 linhas no log' @($script:logLines | Where-Object { $_ -like 'Atalhos: item descartado*' }).Count 6
Check 'config: o log nunca leva o nome' (@($script:logLines | Where-Object { $_ -like '*Segredo*' -or $_ -like '*xxxx*' }).Count) 0
Check 'config: nome com espaços juntos e aparado' (ConvertTo-ShortcutList @((New-Item2 'aaaaaaaa' "  Modo   do`tcafé  " @(New-Step 'wait' 1))))[0].nome 'Modo do café'
$many = @(1..14 | ForEach-Object { New-Item2 ('aaaaaa{0:d2}' -f $_) "A$_" @(New-Step 'wait' 1) })
Check 'config: no máximo 12 atalhos' (ConvertTo-ShortcutList $many).Count 12
Check 'config: lista vazia e $null' @((ConvertTo-ShortcutList $null).Count, (ConvertTo-ShortcutList @()).Count) @(0, 0)
Check 'config: um item só continua lista' ((ConvertTo-ShortcutList (New-Item2 'aaaaaaaa' 'Um' @(New-Step 'wait' 1))) -is [array]) $true
# hashtable também vale (a conversão vinda da interface monta hashtables)
Check 'config: hashtable vale como item' (ConvertTo-ShortcutList @(@{ id = 'bbbbbbbb'; nome = 'Hash'; icone = 'moon'; passos = @(@{ acao = 'sound.volume'; valor = 10 }) }))[0].nome 'Hash'

# ----- 3. ida e volta com a interface (pt <-> en) -----
Set-Shortcuts @($ok1)
$uiList = ConvertTo-UiShortcuts $script:notchSettings.atalhos
$json = (@{ shortcuts = $uiList } | ConvertTo-Json -Compress -Depth 5)
Check 'interface: passos em inglês no JSON' ($json.Contains('"action":"avell.office"') -and $json.Contains('"steps":[')) $true
$back = ConvertFrom-UiShortcuts ($json | ConvertFrom-Json)
Check 'interface: volta igual' @($back[0].id, $back[0].nome, $back[0].icone, $back[0].passos.Count, $back[0].passos[1].valor) @('trab0001', 'Modo trabalho', 'briefcase', 3, 'Microsoft.Teams!App')
Check 'interface: sem o campo shortcuts o Test-UiShortcuts diz que não (quem salva mantém os atalhos)' @((Test-UiShortcuts ('{"x":1}' | ConvertFrom-Json)), (Test-UiShortcuts ($json | ConvertFrom-Json)), (Test-UiShortcuts ('{"shortcuts":[]}' | ConvertFrom-Json))) @($false, $true, $true)
Check 'interface: lista vazia grava lista vazia (apagar o último atalho)' (ConvertFrom-UiShortcuts ('{"shortcuts":[]}' | ConvertFrom-Json)).Count 0
Check 'interface: atalho inválido da interface não passa' (ConvertFrom-UiShortcuts ('{"shortcuts":[{"id":"abcd1234","name":"X","icon":"zap","steps":[{"action":"pc.shutdown","value":null}]}]}' | ConvertFrom-Json)).Count 0
# config.json de verdade: ConvertTo-NoteJson e leitura de volta
$ROOT = Join-Path $DATA 'notch2'
. (Join-Path $HOST_DIR 'config.ps1')
$CONFIG_FILE = Join-Path $DATA 'config.json'
Save-NoteConfigSection 'notch' ([ordered]@{ atalhos = $script:notchSettings.atalhos })
$read = (Read-NoteConfig).notch.atalhos
Check 'config.json: grava e lê os atalhos (passos em lista)' @((ConvertTo-ShortcutList $read)[0].id, (ConvertTo-ShortcutList $read)[0].passos.Count) @('trab0001', 3)
Save-NoteConfigSection 'notch' ([ordered]@{ atalhos = (ConvertTo-ShortcutList @((New-Item2 'umpasso1' 'Um passo' @(New-Step 'game.off')))) })
Check 'config.json: atalho de um passo só continua lista' @((ConvertTo-ShortcutList (Read-NoteConfig).notch.atalhos)[0].passos.Count) @(1)

# ----- 4. execução -----
Reset-Fakes
$work = New-Item2 'trab0001' 'Modo trabalho' @((New-Step 'avell.office'), (New-Step 'app.open' 'Microsoft.Teams!App'), (New-Step 'app.open' 'Code!App'), (New-Step 'sound.volume' 30)) 'briefcase'
$game = New-Item2 'jogo0001' 'Modo jogo completo' @((New-Step 'avell.turbo'), (New-Step 'app.open' 'Steam!App'), (New-Step 'game.on')) 'gamepad'
$lock = New-Item2 'lock0001' 'Sair' @((New-Step 'media.playPause'), (New-Step 'windows.lock')) 'moon'
$wait = New-Item2 'espe0001' 'Com espera' @((New-Step 'sound.volume' 10), (New-Step 'wait' 4), (New-Step 'sound.volume' 20)) 'zap'
Set-Shortcuts @($work, $game, $lock, $wait)
Check 'lista: confirmar só com game.on ou windows.lock' @((Invoke-ShortcutApi 'shortcuts.list' $null).resultado.atalhos | ForEach-Object { "$($_.id)=$($_.confirmar)" }) @('trab0001=False', 'jogo0001=True', 'lock0001=True', 'espe0001=False')
Check 'lista: nome e ícone' @((Invoke-ShortcutApi 'shortcuts.list' $null).resultado.atalhos[0].nome, (Invoke-ShortcutApi 'shortcuts.list' $null).resultado.atalhos[0].icone) @('Modo trabalho', 'briefcase')

$r = Invoke-ShortcutApi 'shortcut.run' 'trab0001'
Check 'rodar: começou e ligou o relógio' @($r.ok, $script:timerOn) @($true, $true)
$card = $script:shell[0] | ConvertFrom-Json
Check 'rodar: cartão no notch com o nome e os passos' @($card.type, $card.name, $card.total) @('shortcutRun', 'Modo trabalho', 4)
Check 'rodar: estado no começo' @((Get-ShortcutState).id, (Get-ShortcutState).passo, (Get-ShortcutState).total, (Get-ShortcutState).fim) @('trab0001', 1, 4, $false)
$s = Step-Run
Check 'rodar: ordem dos passos' ((Ui-Types) + @($script:launched)) @('avell:Office', 'volume:30', 'Microsoft.Teams!App', 'Code!App')
Check 'rodar: terminou e parou o relógio' @(($null -eq $script:shortcutRun), $script:timerOn) @($true, $false)
Check 'rodar: estado do fim fica (passo = total, fim)' @((Get-ShortcutState).passo, (Get-ShortcutState).total, (Get-ShortcutState).erro, (Get-ShortcutState).fim) @(4, 4, $null, $true)
$script:clockNow += 6
Check 'rodar: depois de 5 s o estado some' ($null -eq (Get-ShortcutState)) $true
Check 'log: id, passo, ação e resultado; nunca nome nem AppID' @($script:logLines | Where-Object { $_ -like 'Atalho:*' }) @('Atalho: trab0001 começou (4 passos)', 'Atalho: trab0001 passo 1/4 avell.office ok', 'Atalho: trab0001 passo 2/4 app.open ok', 'Atalho: trab0001 passo 3/4 app.open ok', 'Atalho: trab0001 passo 4/4 sound.volume ok')
Check 'log: sem nome nem AppID' (@($script:logLines | Where-Object { $_ -like '*Modo trabalho*' -or $_ -like '*Teams*' -or $_ -like '*Code!*' }).Count) 0

# um por vez
Reset-Fakes
[void](Invoke-ShortcutApi 'shortcut.run' 'trab0001')
Check 'um por vez: o segundo recebe ocupado' @((Invoke-ShortcutApi 'shortcut.run' 'espe0001').erro) @('ocupado')
Check 'um por vez: o primeiro segue' (Get-ShortcutState).id 'trab0001'
[void](Step-Run)

# atalho desconhecido, id fora do padrão pela API e atalho inválido guardado à mão
Reset-Fakes
Check 'rodar: id desconhecido = falhou' (Invoke-ShortcutApi 'shortcut.run' 'nao00000').erro 'falhou'
Check 'rodar: ação desconhecida = acao' (Invoke-ShortcutApi 'pc.shutdown' $null).erro 'acao'
$script:notchSettings.atalhos = @([ordered]@{ id = 'ruim0001'; nome = 'X'; icone = 'zap'; passos = @([ordered]@{ acao = 'windows.lock'; valor = $null }, [ordered]@{ acao = 'wait'; valor = 1 }) })
Check 'rodar: atalho inválido na memória é recusado ao rodar (windows.lock no meio)' (Invoke-ShortcutApi 'shortcut.run' 'ruim0001').erro 'falhou'
$script:notchSettings.atalhos = @([ordered]@{ id = 'ruim0002'; nome = 'X'; icone = 'zap'; passos = @([ordered]@{ acao = 'game.on'; valor = $null }, [ordered]@{ acao = 'app.open'; valor = 'Code!App' }) })
Check 'rodar: atalho inválido na memória é recusado ao rodar (app depois do Modo Jogo)' (Invoke-ShortcutApi 'shortcut.run' 'ruim0002').erro 'falhou'
Check 'rodar: nada foi para o notch' @($script:ui.Count, $script:launched.Count, ($null -eq $script:shortcutRun)) @(0, 0, $true)

# Avell ocupada: tenta de novo a cada 500 ms e desiste em 20 s
Reset-Fakes; Set-Shortcuts @($work)
$script:running = @('avell')
[void](Invoke-ShortcutApi 'shortcut.run' 'trab0001')
$s = Step-Run
Check 'Avell ocupada o tempo todo: desiste em ~20 s com falhou' @(($s -ge 20 -and $s -le 21.5), (Get-ShortcutState).erro, (Get-ShortcutState).passo, $script:ui.Count) @($true, 'falhou', 1, 0)
Check 'Avell ocupada: log do passo recusado' (@($script:logLines | Where-Object { $_ -eq 'Atalho: trab0001 passo 1/4 avell.office recusado falhou' }).Count) 1
# ... mas libera depois de 3 s: segue
Reset-Fakes; Set-Shortcuts @($work)
$script:running = @('avell')
[void](Invoke-ShortcutApi 'shortcut.run' 'trab0001')
$t = 0.0; while ($t -lt 3) { $script:clockNow += 0.25; $t += 0.25; Update-ShortcutRun }
Check 'Avell ocupada 3 s: nada foi feito ainda' $script:ui.Count 0
$script:running = @()
[void](Step-Run)
Check 'Avell liberou: o atalho todo rodou' ((Ui-Types) + @($script:launched)) @('avell:Office', 'volume:30', 'Microsoft.Teams!App', 'Code!App')
# passo seguinte espera a Avell terminar de trocar o perfil (processo vivo)
Reset-Fakes; Set-Shortcuts @($work)
[void](Invoke-ShortcutApi 'shortcut.run' 'trab0001')
$script:clockNow += 0.25; Update-ShortcutRun   # avell.office sai
$script:running = @('avell')                    # o processo da Avell ainda trabalha
$t = 0.0; while ($t -lt 10) { $script:clockNow += 0.25; $t += 0.25; Update-ShortcutRun }
Check 'espera o processo da Avell: nenhum app abriu enquanto ele roda' @($script:launched.Count, (Get-ShortcutState).passo) @(0, 2)
$script:running = @()
[void](Step-Run)
Check 'processo acabou: o resto segue' @($script:launched.Count, ($null -eq $script:shortcutRun)) @(2, $true)
# processo que não acaba nunca: desiste em 45 s
Reset-Fakes; Set-Shortcuts @($work)
[void](Invoke-ShortcutApi 'shortcut.run' 'trab0001')
$script:clockNow += 0.25; Update-ShortcutRun; $script:running = @('avell')
$s = Step-Run
Check 'processo da Avell que não acaba: para em ~45 s com falhou' @(($s -ge 45 -and $s -le 46.5), (Get-ShortcutState).erro) @($true, 'falhou')

# espera (wait)
Reset-Fakes; Set-Shortcuts @($wait)
[void](Invoke-ShortcutApi 'shortcut.run' 'espe0001')
$s = Step-Run
Check 'espera: o passo wait segura 4 s antes do próximo' ((@(($s -ge 4 -and $s -le 5.5)) + (Ui-Types))) @($true, 'volume:10', 'volume:20')

# app fora do Menu Iniciar (desinstalado) para no passo
Reset-Fakes
Set-Shortcuts @((New-Item2 'app00001' 'App sumido' @((New-Step 'sound.volume' 5), (New-Step 'app.open' 'Naoexiste!App'), (New-Step 'sound.volume' 6))))
[void](Invoke-ShortcutApi 'shortcut.run' 'app00001')
[void](Step-Run)
Check 'app.open fora do Iniciar: para no passo 2 com falhou, o 3º não roda' (@(Ui-Types) + @((Get-ShortcutState).erro, (Get-ShortcutState).passo, $script:launched.Count)) @('volume:5', 'falhou', 2, 0)
Check 'app.open fora do Iniciar: o log não leva o AppID' (@($script:logLines | Where-Object { $_ -like '*Naoexiste*' }).Count) 0

# módulo desligado: o passo recusa e o atalho para
Reset-Fakes; Set-Shortcuts @((New-Item2 'mod00001' 'Mídia' @((New-Step 'sound.volume' 5), (New-Step 'media.next'))))
$script:blockedTypes = @('media')
[void](Invoke-ShortcutApi 'shortcut.run' 'mod00001'); [void](Step-Run)
Check 'módulo desligado: para com modulo' @((Get-ShortcutState).erro, (Get-ShortcutState).passo) @('modulo', 2)
Reset-Fakes; Set-Shortcuts @((New-Item2 'avl00001' 'Avell' @(New-Step 'avell.office')))
$script:HAS_AVELL = $false
[void](Invoke-ShortcutApi 'shortcut.run' 'avl00001'); [void](Step-Run)
Check 'sem Avell neste PC: para com modulo' (Get-ShortcutState).erro 'modulo'
$script:HAS_AVELL = $true

# Modo Jogo: o 1º passo decide ao começar; no meio, o que não passa para o atalho
Reset-Fakes; Set-Shortcuts @($work, $wait, (New-Item2 'jogo0009' 'Só mídia' @((New-Step 'media.next'), (New-Step 'sound.volume' 5))))
$script:gameOn = $true
Check 'Modo Jogo: atalho cujo 1º passo não passa = jogo' (Invoke-ShortcutApi 'shortcut.run' 'trab0001').erro 'jogo'
Check 'Modo Jogo: atalho que começa com volume passa' (Invoke-ShortcutApi 'shortcut.run' 'espe0001').ok $true
[void](Step-Run)
Check 'Modo Jogo: mídia, volume e espera rodam inteiros' (Ui-Types) @('volume:10', 'volume:20')
Reset-Fakes; Set-Shortcuts @((New-Item2 'meio0001' 'Meio' @((New-Step 'sound.volume' 5), (New-Step 'wait' 1), (New-Step 'power.balanced'))))
[void](Invoke-ShortcutApi 'shortcut.run' 'meio0001')
$script:clockNow += 0.25; Update-ShortcutRun
$script:gameOn = $true   # o Modo Jogo ligou no meio (por outro caminho)
[void](Step-Run)
Check 'Modo Jogo ligou no meio: o passo pesado é recusado com jogo' (@((Get-ShortcutState).erro, (Get-ShortcutState).passo) + @(Ui-Types)) @('jogo', 3, 'volume:5')

# game.on: roda e o atalho só termina com o script do Modo Jogo acabado
Reset-Fakes; Set-Shortcuts @($game)
[void](Invoke-ShortcutApi 'shortcut.run' 'jogo0001')
[void](Step-Run)
Check 'game.on: o Modo Jogo é o último passo a rodar (Avell, Steam e depois o jogo)' ((Ui-Types) + @($script:launched)) @('avell:Turbo', 'game:True', 'Steam!App')
Check 'game.on: o atalho só termina depois do script do Modo Jogo' @(($null -eq $script:shortcutRun), (Get-ShortcutState).fim) @($true, $true)
Reset-Fakes; Set-Shortcuts @($game)
$script:gameOn = $true
Check 'game.on: com o Modo Jogo ligado o atalho de Avell + Modo Jogo volta jogo' (Invoke-ShortcutApi 'shortcut.run' 'jogo0001').erro 'jogo'
# o último passo é o Modo Jogo: o atalho só acaba quando o processo do jogo acabar
Reset-Fakes; Set-Shortcuts @((New-Item2 'ult00001' 'Último' @(New-Step 'game.on')))
[void](Invoke-ShortcutApi 'shortcut.run' 'ult00001')
$script:clockNow += 0.25; Update-ShortcutRun; $script:running = @('game')
$t = 0.0; while ($t -lt 5) { $script:clockNow += 0.25; $t += 0.25; Update-ShortcutRun }
Check 'game.on como último: com o processo vivo o atalho continua rodando' @((Get-ShortcutState).fim, ($null -ne $script:shortcutRun)) @($false, $true)
$script:running = @()
[void](Step-Run)
Check 'game.on como último: processo acabou, o atalho terminou' (Get-ShortcutState).fim $true

# windows.lock: último passo
Reset-Fakes; Set-Shortcuts @($lock)
[void](Invoke-ShortcutApi 'shortcut.run' 'lock0001'); [void](Step-Run)
Check 'windows.lock: roda por último' (Ui-Types) @('media:playpause', 'launch:lock')

# tela cheia / abrir app com tela ocupada
Reset-Fakes; Set-Shortcuts @((New-Item2 'tela0001' 'App' @(New-Step 'app.open' 'Code!App')))
$script:screenBusy = $true
[void](Invoke-ShortcutApi 'shortcut.run' 'tela0001'); [void](Step-Run)
Check 'abrir app com Modo Jogo/tela cheia: recusa com jogo e não abre nada' @((Get-ShortcutState).erro, $script:launched.Count) @('jogo', 0)

# ----- 5. API de ponta a ponta (pedido -> Resolve-ApiRequest) -----
Reset-Fakes; Set-Shortcuts @($work, $wait)
$stamps = $script:apiStamps
$script:apiNow = 100.0
function Call-Api([string]$acao, $valor = $null) { $script:apiNow += 5; $res = Resolve-ApiRequest (@{ formato = 1; acao = $acao; valor = $valor; origem = 'celular' } | ConvertTo-Json -Compress) 0 $stamps $script:apiNow; $out = $res; if ($res.ok -and $res.run) { $ran = @(& $res.run); $out = $res.Clone(); $last = $ran[-1]; if ($last -is [hashtable]) { $out.ok = [bool]$last.ok; $out.erro = $last.erro; $out.resultado = $last.resultado } }; $out }
$res = Call-Api 'shortcuts.list'
Check 'API: shortcuts.list volta os atalhos, fora do limitador' @($res.ok, $res.quiet, $stamps.Count, @($res.resultado.atalhos).Count) @($true, $true, 0, 2)
$res = Call-Api 'shortcut.run' 'trab0001'
Check 'API: shortcut.run começa e conta UMA vez no limitador' @($res.ok, $stamps.Count) @($true, 1)
[void](Step-Run)
Check 'API: os 4 passos não gastaram o limitador (continua 1)' $stamps.Count 1
Write-ApiLog @{ ok = $true; erro = $null; acao = 'shortcut.run'; valor = 'trab0001'; origem = 'celular'; quiet = $false }
Check 'API: log do pedido não leva o id' (@($script:logLines | Where-Object { $_ -like 'API: shortcut.run*' }) -join '|') 'API: shortcut.run (celular) ok'
foreach ($bad in 'ABCD1234', 'abcd123', 'abcd12345', 'abcd-123', '0123456789ab') {
    $res = Call-Api 'shortcut.run' $bad
    Check "API: valor $bad recusado" @($res.ok, $res.erro) @($false, 'valor')
}
$res = Resolve-ApiRequest '{"formato":1,"acao":"shortcut.run","valor":1234,"origem":"x"}' 0 $stamps 1001.0
Check 'API: valor numérico recusado' @($res.ok, $res.erro) @($false, 'valor')
$res = Resolve-ApiRequest '{"formato":1,"acao":"shortcut.run","origem":"x"}' 0 $stamps 1010.0
Check 'API: sem valor recusado' @($res.ok, $res.erro) @($false, 'valor')
$res = Call-Api 'shortcut.run' 'nao00000'
Check 'API: id que não existe = falhou' @($res.ok, $res.erro) @($false, 'falhou')
$res = Call-Api 'shortcuts.list' 'x'
Check 'API: shortcuts.list com valor recusado' $res.erro 'valor'
$script:gameOn = $true
$res = Call-Api 'shortcuts.list'
Check 'API: no Modo Jogo a lista continua vindo' $res.ok $true
$res = Call-Api 'shortcut.run' 'trab0001'
Check 'API: no Modo Jogo o atalho pesado volta jogo (decidido pelo host)' @($res.ok, $res.erro) @($false, 'jogo')
$res = Call-Api 'shortcut.run' 'espe0001'
Check 'API: no Modo Jogo um atalho leve começa' $res.ok $true
$script:shortcutRun = $null; $script:gameOn = $false
# state.get leva o atalho
Reset-Fakes; Set-Shortcuts @($wait)
$st = (Get-ApiContext 'state.get').state
Check 'state.get: sem atalho = $null' ($null -eq $st.atalho) $true
[void](Invoke-ShortcutApi 'shortcut.run' 'espe0001')
$st = (Get-ApiContext 'state.get').state
Check 'state.get: atalho rodando' @($st.atalho.id, $st.atalho.passo, $st.atalho.total, $st.atalho.fim) @('espe0001', 1, 3, $false)
[void](Step-Run)
$st = (Get-ApiContext 'state.get').state
Check 'state.get: depois do fim fica por 5 s com fim' @($st.atalho.passo, $st.atalho.fim) @(3, $true)

# capacidade e arquivo
Check 'capacidade shortcuts: o arquivo carregou' (Test-ShortcutsAvailable) $true
$text = Get-Content -LiteralPath (Join-Path $HOST_DIR 'shortcuts.ps1') -Raw -Encoding UTF8
Check 'o arquivo não tem Invoke-Expression nem Start-Process (nada de comando livre)' ($text -match 'Invoke-Expression|Start-Process|iex ') $false

Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)"; exit 1 }
Write-Host "`ntudo ok"
exit 0
