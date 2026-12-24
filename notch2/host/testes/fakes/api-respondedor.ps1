# Respondedor falso da API local (testes do cliente notch-acao.ps1): carrega o api.ps1 de verdade num outro processo e lê api\pedidos a cada 50 ms.
# Sem notch, sem janela. O que o host "faria" vai para <dados>\mensagens.log (uma mensagem JSON por linha); o log do módulo vai para respondedor.log.
# Para antes de -Seconds ou quando o arquivo respondedor.parar aparece na pasta de dados.
param([string]$HostDir, [string]$Data, [int]$Seconds = 20)
$ErrorActionPreference = 'Stop'
$DATA = $Data
$VERSION = '9.9.9'
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:notchSettings = @{ api = @{ ligada = $true } }
function Write-NotchLog($m) { [IO.File]::AppendAllText((Join-Path $DATA 'respondedor.log'), "$m`n") }
function Invoke-UiMessage($json) { [IO.File]::AppendAllText((Join-Path $DATA 'mensagens.log'), "$json`n") }
function Send-ToUi($o) { [IO.File]::AppendAllText((Join-Path $DATA 'mensagens.log'), (($o | ConvertTo-Json -Compress -Depth 5) + "`n")) }
function Test-ModuleBlocked($type) { $false }
function Test-ModuleOn($key) { $true }
function Test-Capability($name) { $true }
function Test-Running($proc) { $false }
. (Join-Path $HostDir 'api.ps1')
[void][IO.Directory]::CreateDirectory($API_REQUESTS)
[void][IO.Directory]::CreateDirectory($API_ANSWERS)
$script:apiOn = $true
$end = [DateTime]::UtcNow.AddSeconds($Seconds)
while ([DateTime]::UtcNow -lt $end -and -not [IO.File]::Exists((Join-Path $Data 'respondedor.parar'))) {
    Invoke-ApiPass
    Start-Sleep -Milliseconds 50
}
