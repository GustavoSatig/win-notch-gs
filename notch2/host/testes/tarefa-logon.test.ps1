# Teste da tarefa agendada de logon do notch (scripts\notch-atalhos.ps1): cria com um nome de teste (NOTCH_TASK_NAME),
# confere o estado, os ajustes (sem admin, sem limite de tempo, uma cópia só, atraso depois do logon), a atualização
# quando aponta para outra pasta, e a remoção. Não mexe na tarefa real nem nos atalhos; apaga a de teste no fim.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\tarefa-logon.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$REPO = Split-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) -Parent
$script:failures = 0

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

$env:NOTCH_TASK_NAME = 'Notch-teste-tarefa-' + [guid]::NewGuid().ToString('n').Substring(0, 8)
. (Join-Path $REPO 'scripts\notch-atalhos.ps1')
Check 'o nome de teste valeu (a tarefa real não é a usada)' ($NOTCH_TASK_NAME -like 'Notch-teste-tarefa-*') $true

try {
    Check 'antes: não existe' (Get-NotchLogonTaskState $REPO) 'falta'
    Check 'antes: simular a remoção não lista a tarefa' (@(Remove-NotchShortcuts $REPO -Simulate | Where-Object { $_ -eq $NOTCH_TASK_NAME }).Count) 0

    Check 'criar devolve "criada"' (Install-NotchLogonTask $REPO) 'criada'
    Check 'depois: estado ok' (Get-NotchLogonTaskState $REPO) 'ok'
    Check 'criar de novo não muda nada' (Install-NotchLogonTask $REPO) 'ok'

    $t = Get-NotchLogonTask
    $a = @($t.Actions)[0]
    $host2 = Join-Path $REPO 'notch2\host\notch2.ps1'
    Check 'ação: abre pelo conhost (sem janela de terminal)' $a.Execute $NOTCH_CONHOST
    Check 'ação: roda o host deste repositório, sem janela' $a.Arguments (Get-NotchHeadlessArgs $host2)
    Check 'uma ação só' @($t.Actions).Count 1
    $trg = @($t.Triggers)[0]
    Check 'gatilho: ao fazer logon' $trg.CimClass.CimClassName 'MSFT_TaskLogonTrigger'
    Check 'gatilho: só do usuário atual' $trg.UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
    Check 'gatilho: espera depois do logon' $trg.Delay $NOTCH_TASK_DELAY
    Check 'nível limitado (sem admin)' ([string]$t.Principal.RunLevel) 'Limited'
    Check 'entra só com o usuário logado (interativo)' ([string]$t.Principal.LogonType) 'Interactive'
    Check 'sem limite de tempo (o padrão do Windows mataria o notch em 72 h)' $t.Settings.ExecutionTimeLimit 'PT0S'
    Check 'roda na bateria' $t.Settings.DisallowStartIfOnBatteries $false
    Check 'não para ao ir para a bateria' $t.Settings.StopIfGoingOnBatteries $false
    Check 'não abre uma segunda cópia' ([string]$t.Settings.MultipleInstances) 'IgnoreNew'
    Check 'habilitada' $t.Settings.Enabled $true

    Check 'em outra pasta o estado é "errado"' (Get-NotchLogonTaskState 'C:\outra\pasta') 'errado'
    Check 'em outra pasta, criar atualiza' (Install-NotchLogonTask 'C:\outra\pasta') 'atualizada'
    Check 'voltando para esta pasta, atualiza de novo' (Install-NotchLogonTask $REPO) 'atualizada'
    Check 'e fica ok' (Get-NotchLogonTaskState $REPO) 'ok'
    Check 'a descrição é a do notch' (Get-NotchLogonTask).Description $NOTCH_TASK_DESC

    # tarefa de uma versão com outra descrição e desligada pela pessoa: só a descrição muda, e ela continua desligada
    $t = Get-NotchLogonTask
    $t.Description = 'Abre o Notch ' + '2.0 logo depois do logon (texto antigo)'
    [void](Set-ScheduledTask -InputObject $t)
    Disable-ScheduledTask -TaskName $NOTCH_TASK_NAME | Out-Null
    Check 'descrição antiga: o estado continua ok (só a ação conta)' (Get-NotchLogonTaskState $REPO) 'ok'
    Check 'descrição antiga e desligada: atualiza' (Install-NotchLogonTask $REPO) 'atualizada'
    Check 'a descrição nova é a do notch' (Get-NotchLogonTask).Description $NOTCH_TASK_DESC
    Check 'a descrição nova não traz o nome antigo' ((Get-NotchLogonTask).Description -match '2\.0') $false
    Check 'e a tarefa continua desligada' (Get-NotchLogonTask).Settings.Enabled $false
    Check 'a ação não mudou' (@((Get-NotchLogonTask).Actions)[0].Arguments) (Get-NotchHeadlessArgs $host2)
    Check 'de novo: nada a fazer' (Install-NotchLogonTask $REPO) 'ok'
    Enable-ScheduledTask -TaskName $NOTCH_TASK_NAME | Out-Null

    Check 'a remoção dos atalhos simulada lista a tarefa' (@(Remove-NotchShortcuts $REPO -Simulate | Where-Object { $_ -eq $NOTCH_TASK_NAME }).Count) 1
    Check 'e a tarefa continua lá depois da simulação' (Get-NotchLogonTaskState $REPO) 'ok'

    Check 'apagar devolve verdadeiro' (Remove-NotchLogonTask) $true
    Check 'depois de apagar: falta' (Get-NotchLogonTaskState $REPO) 'falta'
    Check 'apagar de novo devolve falso' (Remove-NotchLogonTask) $false
} finally {
    Unregister-ScheduledTask -TaskName $env:NOTCH_TASK_NAME -Confirm:$false -ErrorAction SilentlyContinue
    $env:NOTCH_TASK_NAME = $null
}

# A tarefa real (se existir) não foi tocada: o nome dela é outro
Check 'a tarefa de teste não ficou para trás' (@(Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like 'Notch-teste-tarefa-*' }).Count) 0

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
