# Teste de Ajustes › Sobre no pacote: maintenance.ps1 com um pacote falso numa pasta temporária e um instalar.ps1 falso
# (checkUpdate, installUpdate, recusas, o `about` sem {} nos campos nulos) e o clone, que continua como era.
# Nada de notch real, de atualização de verdade, de rede ou de GitHub: o instalar.ps1 é um arquivo de texto que o teste escreve.
# Rodar: powershell.exe -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\manutencao-pacote.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-manut-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]
Add-Type -AssemblyName WindowsBase   # DispatcherTimer (o acompanhamento do instalador)

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Last-About { @($script:sent | Where-Object { $_.type -eq 'about' }) | Select-Object -Last 1 }
function Reset-Sent { $script:sent.Clear(); $script:logs.Clear() }
function Has-Log([string]$pattern) { [bool](@($script:logs | Where-Object { $_ -match $pattern }).Count) }

# O instalar.ps1 falso: o modo vem de FAKE_MODO; cada chamada anota os argumentos e NOTCH_INSTALL_DIR em FAKE_CHAMADAS
$FAKE_INSTALAR = @'
param([switch]$SoVerificar, [switch]$Sim, [string]$Log = '')
$linha = ($(if ($SoVerificar) { 'verificar' } else { 'instalar' })) + '|Sim=' + $Sim.IsPresent + '|Log=' + $Log + '|Dir=' + $env:NOTCH_INSTALL_DIR
Add-Content -Path $env:FAKE_CHAMADAS -Value $linha
$modo = $env:FAKE_MODO
if ($SoVerificar) {
    Write-Host 'ruido antes da linha'
    switch ($modo) {
        'nova'    { Write-Host '{"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}' }
        'igual'   { Write-Host '{"atual":"0.7.0","nova":"0.7.0","tag":"v0.7.0","temNova":false,"erro":null}' }
        'erro'    { Write-Host '{"atual":"0.7.0","nova":null,"tag":null,"temNova":false,"erro":"Nao consegui falar com o GitHub (http://127.0.0.1:1/x): sem rede"}' }
        'quebrado'{ Write-Host '{"atual":"0.7.0", isto nao fecha' }
        'semlinha'{ }
        'lento'   { Start-Sleep -Seconds 30 }
    }
    exit 0
}
if ($Log) { Set-Content -Path $Log -Value @('Baixando o pacote do Notch 2.0 v0.7.1 ...') }
if ($modo -eq 'falha') {
    if ($Log) { Add-Content -Path $Log -Value @('', '[FALHA] O sha256 do pacote baixado nao bate com o da release.', 'RESULTADO: falha') }
    exit 1
}
if ($Log) { Add-Content -Path $Log -Value 'RESULTADO: ok' }
exit 0
'@
$FAKE_NOTCH = @'
param([string]$Acao, [switch]$Sim, [switch]$SemClaude, [switch]$Pull, [string]$Log = '')
Add-Content -Path $env:FAKE_CHAMADAS -Value ('notch|Acao=' + $Acao + '|Sim=' + $Sim.IsPresent + '|SemClaude=' + $SemClaude.IsPresent + '|Pull=' + $Pull.IsPresent + '|Log=' + $Log)
exit 0
'@

# Monta uma instalação falsa: -Pacote cria pacote.json; sempre cria notch2\, scripts\instalar.ps1 e scripts\notch.ps1.
# Devolve a pasta que o host chama de $ROOT (a notch2)
function New-FakeInstall([string]$dir, [bool]$Pacote) {
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $dir 'notch2'), (Join-Path $dir 'scripts')
    [IO.File]::WriteAllText((Join-Path $dir 'scripts\instalar.ps1'), $FAKE_INSTALAR, (New-Object System.Text.UTF8Encoding $false))
    [IO.File]::WriteAllText((Join-Path $dir 'scripts\notch.ps1'), $FAKE_NOTCH, (New-Object System.Text.UTF8Encoding $false))
    if ($Pacote) {
        $json = '{"formato":1,"plataforma":"windows","versao":"0.7.0","tag":"v0.7.0","commit":"abc1234def5678abc1234def5678abc1234def56","quando":"2026-12-20T12:00:00Z"}'
        [IO.File]::WriteAllText((Join-Path $dir 'pacote.json'), $json, (New-Object System.Text.UTF8Encoding $false))
    }
    Join-Path $dir 'notch2'
}

# Carrega o maintenance.ps1 de verdade com o ROOT da instalação falsa. Quem usa faz `. $LOAD_MAINT` no escopo do script
# (num dot-source dentro de função, as funções sumiriam no fim dela); o que carregar vem de $script:next
$LOAD_MAINT = {
    $ROOT = $script:next.root; $DATA = $script:next.data; $DIST = Join-Path $ROOT 'ui\dist'
    $VERSION = '0.7.0'
    $PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
    $CONHOST = "$env:WINDIR\System32\conhost.exe"
    $LOG = Join-Path $DATA 'notch2.log'
    $null = New-Item -ItemType Directory -Force -Path $DATA
    . (Join-Path $HOST_DIR 'maintenance.ps1')
    $script:maintSync = $true          # processos curtos rodam na hora, sem timer
    $MAINT_PROC_MS = 3000              # o "tempo esgotado" não leva 20 s no teste
    Reset-Sent
}
function Set-Next([string]$root, [string]$data) { $script:next = @{ root = $root; data = $data } }

# Espera o instalador (conhost) acabar e roda o acompanhamento do host (o timer de 2 s do dispatcher) até ele terminar de tratar
function Wait-UpdateDone([int]$maxSec = 20) {
    $until = [DateTime]::UtcNow.AddSeconds($maxSec)
    $frame = New-Object System.Windows.Threading.DispatcherFrame
    $watch = New-Object System.Windows.Threading.DispatcherTimer
    $watch.Interval = [TimeSpan]::FromMilliseconds(250)
    $watch.Add_Tick({ if (-not $script:updateProc -or [DateTime]::UtcNow -gt $until) { $frame.Continue = $false } })
    $watch.Start()
    [System.Windows.Threading.Dispatcher]::PushFrame($frame)
    $watch.Stop()
}
function Get-Calls { if ([IO.File]::Exists($env:FAKE_CHAMADAS)) { return ,@(Get-Content $env:FAKE_CHAMADAS) } ; return ,@() }
function Reset-Calls { Remove-Item $env:FAKE_CHAMADAS -ErrorAction SilentlyContinue }

$env:FAKE_CHAMADAS = Join-Path $TMP 'chamadas.txt'
try {
    # ================= PACOTE =================
    $base = Join-Path $TMP 'Programs\Notch'
    $app = Join-Path $base 'atual'
    $root = New-FakeInstall $app $true
    $data = Join-Path $TMP 'dados'
    Set-Next $root $data; . $LOAD_MAINT

    Write-Host '--- pacote: about (a primeira abertura do Sobre também confere sozinha: nunca conferiu)'
    Check 'MAINT_PACKAGE: com pacote.json na raiz' $MAINT_PACKAGE $true
    $env:FAKE_MODO = 'nova'
    Reset-Calls
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'about' })
    $first = @($script:sent | Where-Object { $_.type -eq 'about' })[0]   # o que a interface recebeu antes de a conferência acabar
    $a = $first
    Check 'about: install.kind = package' $a.install.kind 'package'
    Check 'about: install.dir = pasta acima de atual' $a.install.dir $base
    Check 'about: install.tag vem do pacote.json' $a.install.tag 'v0.7.0'
    Check 'about: commit vem do pacote.json' $a.commit 'abc1234def5678abc1234def5678abc1234def56'
    Check 'about: branch nulo no pacote' ($null -eq $a.branch) $true
    Check 'about: sem conferência o update nasce idle com campos nulos' ("$($a.update.state)|$($null -eq $a.update.latest)|$($null -eq $a.update.checkedAt)|$($null -eq $a.update.error)") 'idle|True|True|True'

    Write-Host '--- pacote: o about não vira {} nos campos nulos (ConvertTo-Json do 5.1)'
    $json = $first | ConvertTo-Json -Compress -Depth 5
    Check 'JSON sem {} em lugar nenhum' ($json -match '\{\}') $false
    Check 'JSON: commit é texto' ($json -match '"commit":"abc1234def5678abc1234def5678abc1234def56"') $true
    Check 'JSON: branch é null' ($json -match '"branch":null') $true
    $upd = ([regex]::Match($json, '"update":\{[^{}]*\}')).Value
    Check 'JSON: update com null nos campos latest, checkedAt e error' (($upd -match '"latest":null') -and ($upd -match '"checkedAt":null') -and ($upd -match '"error":null') -and ($upd -match '"state":"idle"')) $true
    Check 'JSON: install com tag e dir' ($json -match '"install":\{[^{}]*"kind":"package"') $true
    Check 'JSON: updateError é null' ($json -match '"updateError":null') $true

    Write-Host '--- pacote: abrir o Sobre confere sozinho (nunca conferiu) e usa a pasta certa'
    $calls = Get-Calls
    Check 'about dispara uma conferência (verificar)' @($calls | Where-Object { $_ -like 'verificar|*' }).Count 1
    Check 'a conferência leva NOTCH_INSTALL_DIR da instalação' ($calls[0] -like "*|Dir=$base") $true
    Check 'estado final: available 0.7.1 com hora' ("$($script:maintUpdate.state)|$($script:maintUpdate.latest)|$([bool]$script:maintUpdate.checkedAt)") 'available|0.7.1|True'
    $states = @($script:sent | Where-Object { $_.type -eq 'about' } | ForEach-Object { $_.update.state })
    Check 'a interface viu idle, checking e available' ($states -join '>') 'idle>checking>available'
    Check 'checkedAt é ISO em UTC' ($script:maintUpdate.checkedAt -match '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$') $true

    Write-Host '--- pacote: abrir de novo logo depois NÃO confere (menos de 6 h)'
    Reset-Calls; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'about' })
    Check 'nenhuma chamada nova' (Get-Calls).Count 0
    $script:maintUpdate.checkedAt = [DateTime]::UtcNow.AddHours(-7).ToString('yyyy-MM-ddTHH:mm:ssZ')
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'about' })
    Check 'com a conferência de 7 h atrás, confere de novo' @((Get-Calls) | Where-Object { $_ -like 'verificar|*' }).Count 1

    Write-Host '--- pacote: checkUpdate'
    foreach ($case in @(
        @{ modo = 'igual';    state = 'current';   latest = '0.7.0'; error = $null;  nome = 'sem versão nova' },
        @{ modo = 'nova';     state = 'available'; latest = '0.7.1'; error = $null;  nome = 'versão nova' }
    )) {
        $env:FAKE_MODO = $case.modo; Reset-Sent
        Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
        Check "checkUpdate ($($case.nome)): estado" "$($script:maintUpdate.state)|$($script:maintUpdate.latest)" "$($case.state)|$($case.latest)"
        Check "checkUpdate ($($case.nome)): sem erro" ($null -eq $script:maintUpdate.error) $true
    }
    $env:FAKE_MODO = 'erro'; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Check 'checkUpdate (erro do instalador): state error' $script:maintUpdate.state 'error'
    Check 'checkUpdate (erro): a mensagem do instalador passa' ($script:maintUpdate.error -like 'Nao consegui falar com o GitHub*') $true
    Check 'checkUpdate (erro): guarda a última versão achada' $script:maintUpdate.latest '0.7.1'
    Check 'checkUpdate (erro): vai para o log' (Has-Log 'Nao consegui falar com o GitHub') $true
    $env:FAKE_MODO = 'quebrado'; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Check 'checkUpdate (JSON quebrado): error' "$($script:maintUpdate.state)|$($script:maintUpdate.error)" 'error|Resposta inesperada do verificador'
    $env:FAKE_MODO = 'semlinha'; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Check 'checkUpdate (sem saída): error' "$($script:maintUpdate.state)|$($script:maintUpdate.error)" 'error|Resposta inesperada do verificador'
    $env:FAKE_MODO = 'lento'; Reset-Sent
    $t0 = [DateTime]::UtcNow
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Check 'checkUpdate (tempo esgotado): error' "$($script:maintUpdate.state)|$($script:maintUpdate.error)" 'error|Demorou demais para falar com o GitHub'
    Check 'checkUpdate (tempo esgotado): não esperou os 30 s do falso' (([DateTime]::UtcNow - $t0).TotalSeconds -lt 15) $true
    Check 'checkUpdate (tempo esgotado): o último about já não está checking' (Last-About).update.state 'error'

    Write-Host '--- pacote: installUpdate recusado sem versão nova'
    foreach ($st in 'idle', 'checking', 'current', 'error') {
        $script:maintUpdate = @{ state = $st; latest = '0.7.1'; checkedAt = $null; error = $null }
        Reset-Calls; Reset-Sent
        Invoke-MaintenanceAction ([pscustomobject]@{ action = 'installUpdate' })
        Check "installUpdate com state=${st}: não roda nada" ((Get-Calls).Count) 0
        Check "installUpdate com state=${st}: nenhum processo" ($null -eq $script:updateProc) $true
        Check "installUpdate com state=${st}: uma linha no log" (Has-Log 'installUpdate recusado') $true
    }

    Write-Host '--- pacote: update e pullUpdate recusados'
    foreach ($act in 'update', 'pullUpdate') {
        Reset-Calls; Reset-Sent
        Invoke-MaintenanceAction ([pscustomobject]@{ action = $act })
        Check "$act no pacote: não roda nada" ((Get-Calls).Count) 0
        Check "$act no pacote: nenhum processo" ($null -eq $script:updateProc) $true
        Check "$act no pacote: uma linha no log" (Has-Log 'recusado \(instalação por pacote') $true
    }

    Write-Host '--- pacote: installUpdate com versão nova roda o instalador solto, com -Sim e o log'
    $env:FAKE_MODO = 'falha'
    $script:maintUpdate = @{ state = 'available'; latest = '0.7.1'; checkedAt = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ'); error = $null }
    Reset-Calls; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'installUpdate' })
    Check 'installUpdate: o instalador está rodando' ($null -ne $script:updateProc) $true
    Check 'installUpdate: o about já diz updating' (Last-About).updating $true
    Wait-UpdateDone
    $calls = Get-Calls
    Check 'installUpdate: uma chamada de instalar' @($calls | Where-Object { $_ -like 'instalar|*' }).Count 1
    Check 'installUpdate: com -Sim, -Log atualizar.log e a pasta da instalação' ($calls[0] -eq "instalar|Sim=True|Log=$(Join-Path $data 'atualizar.log')|Dir=$base") $true
    Check 'installUpdate (falhou): o processo foi liberado' ($null -eq $script:updateProc) $true
    $a = Last-About
    Check 'installUpdate (falhou): updating volta a false' $a.updating $false
    Check 'installUpdate (falhou): updateError traz o [FALHA] do log' $a.updateError 'O sha256 do pacote baixado nao bate com o da release.'
    Check 'installUpdate (falhou): continua oferecendo a versão nova' $a.update.state 'available'

    Write-Host '--- pacote: installUpdate que deu certo e o notch continua vivo: confere de novo'
    $env:FAKE_MODO = 'igual'
    $script:maintUpdate = @{ state = 'available'; latest = '0.7.1'; checkedAt = $null; error = $null }
    Reset-Calls; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'installUpdate' })
    Wait-UpdateDone
    $calls = Get-Calls
    Check 'depois do instalar, uma conferência (verificar)' (($calls | ForEach-Object { ($_ -split '\|')[0] }) -join ',') 'instalar,verificar'
    Check 'depois da conferência: current' $script:maintUpdate.state 'current'
    Check 'sem erro de atualização' ($null -eq (Last-About).updateError) $true

    Write-Host '--- pacote: o instalador some do disco'
    Remove-Item (Join-Path $app 'scripts\instalar.ps1')
    $script:maintUpdate = @{ state = 'available'; latest = '0.7.1'; checkedAt = $null; error = $null }
    Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Check 'checkUpdate sem instalar.ps1: error com texto claro' "$($script:maintUpdate.state)|$($script:maintUpdate.error)" 'error|Não achei o instalador (scripts\instalar.ps1)'
    Reset-Sent
    $script:maintUpdate = @{ state = 'available'; latest = '0.7.1'; checkedAt = $null; error = $null }
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'installUpdate' })
    Check 'installUpdate sem instalar.ps1: nada roda' ($null -eq $script:updateProc) $true

    # ================= PACOTE em versoes\<v> (sem junção) =================
    Write-Host '--- pacote: a pasta da instalação também vale quando o host roda de versoes\<v>'
    $base2 = Join-Path $TMP 'Outra\Notch'
    $root2 = New-FakeInstall (Join-Path $base2 'versoes\0.7.0') $true
    Set-Next $root2 (Join-Path $TMP 'dados2'); . $LOAD_MAINT
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'about' })
    Check 'install.dir = avô de versoes\<v>' (Last-About).install.dir $base2
    # layout fora do padrão (só testes): sem NOTCH_INSTALL_DIR no filho
    $root3 = New-FakeInstall (Join-Path $TMP 'solto') $true
    Set-Next $root3 (Join-Path $TMP 'dados3'); . $LOAD_MAINT
    Reset-Calls
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Check 'layout sem atual/versoes: a conferência roda sem NOTCH_INSTALL_DIR' (((Get-Calls)[0]) -like '*|Dir=') $true

    # ================= CLONE =================
    Write-Host '--- clone: igual a antes'
    $env:FAKE_MODO = 'nova'; Reset-Calls
    $cloneDir = Join-Path $TMP 'clone'
    $rootC = New-FakeInstall $cloneDir $false
    $dataC = Join-Path $TMP 'dadosC'
    Set-Next $rootC $dataC; . $LOAD_MAINT
    Check 'MAINT_PACKAGE: sem pacote.json' $MAINT_PACKAGE $false
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'about' })
    $a = Last-About
    Check 'clone: install.kind = clone, sem pasta nem tag' ("$($a.install.kind)|$($null -eq $a.install.dir)|$($null -eq $a.install.tag)") 'clone|True|True'
    Check 'clone: o about não leva o campo update' ($a.ContainsKey('update')) $false
    Check 'clone: abrir o Sobre não confere versão' (Get-Calls).Count 0
    $jsonC = $a | ConvertTo-Json -Compress -Depth 5
    Check 'clone: JSON sem {}' ($jsonC -match '\{\}') $false
    Reset-Calls; Reset-Sent
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'checkUpdate' })
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'installUpdate' })
    Check 'clone: checkUpdate e installUpdate são ignorados' ((Get-Calls).Count) 0
    Check 'clone: sem processo' ($null -eq $script:updateProc) $true
    # "update" (só recompilar) continua rodando scripts\notch.ps1 -Acao Atualizar
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'update' })
    Check 'clone: update inicia o notch.ps1' ($null -ne $script:updateProc) $true
    Check 'clone: o about diz updating' (Last-About).updating $true
    Wait-UpdateDone
    $calls = Get-Calls
    Check 'clone: update chamou notch.ps1 -Acao Atualizar -Sim -SemClaude com o log' ($calls[0] -eq "notch|Acao=Atualizar|Sim=True|SemClaude=True|Pull=False|Log=$(Join-Path $dataC 'atualizar.log')") $true
    # pullUpdate sem o git conferido: recusado como sempre
    Reset-Calls
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'pullUpdate' })
    Check 'clone: pullUpdate sem repositório limpo é recusado' ((Get-Calls).Count) 0
    # com o git conferido (limpo e com upstream) o pull sai com -Pull
    $script:gitState = @{ repo = $true; clean = $true; upstream = $true }
    Invoke-MaintenanceAction ([pscustomobject]@{ action = 'pullUpdate' })
    Wait-UpdateDone
    Check 'clone: pullUpdate limpo chama o notch.ps1 com -Pull' (((Get-Calls)[0]) -like 'notch|Acao=Atualizar|Sim=True|SemClaude=True|Pull=True|*') $true
} finally {
    Remove-Item -LiteralPath $TMP -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item Env:FAKE_CHAMADAS, Env:FAKE_MODO -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
exit 0
