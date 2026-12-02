# Ajustes do notebook SEM desinstalar nada: so desliga/restringe (tudo reversivel)
# Rodar no PowerShell como ADMINISTRADOR
# Log de tudo que foi feito: ajustes-log.txt na Area de Trabalho

$desk = [Environment]::GetFolderPath('Desktop')
Start-Transcript -Path (Join-Path $desk 'ajustes-log.txt') -Force | Out-Null

# Ponto de restauracao antes de mexer (permite desfazer tudo pelo Windows)
Write-Host "`n[0] Criando ponto de restauracao..." -ForegroundColor Cyan
Enable-ComputerRestore -Drive 'C:\' -ErrorAction SilentlyContinue
Checkpoint-Computer -Description 'Antes dos ajustes do Claude' -RestorePointType MODIFY_SETTINGS -ErrorAction SilentlyContinue

# ---------- 1. PROGRAMAS QUE ABREM COM O WINDOWS ----------
# Desliga do mesmo jeito que o Gerenciador de Tarefas (aba Inicializar); da pra religar por la
Write-Host "`n[1] Desligando programas da inicializacao..." -ForegroundColor Cyan
$run      = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$aprovado = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$padrao   = 'Docker Desktop|^Teams$|EpicGamesLauncher|Notion|MicrosoftEdgeAutoLaunch|Opera GX Browser Assistant|^Spotify$|^Steam$'
$desligado = [byte[]](3,0,0,0,0,0,0,0,0,0,0,0)   # valor que o Windows usa para "Desabilitado"

if (-not (Test-Path $aprovado)) { New-Item $aprovado | Out-Null }
(Get-Item $run).Property | Where-Object { $_ -match $padrao } | ForEach-Object {
    Set-ItemProperty -Path $aprovado -Name $_ -Value $desligado -Type Binary
    Write-Host "   desligado: $_"
}

# ---------- 2. TELEMETRIA DA INTEL ----------
# Para e desativa os servicos que so coletam dados de uso (os programas continuam instalados)
Write-Host "`n[2] Desativando servicos de telemetria da Intel..." -ForegroundColor Cyan
$telemetria = 'Telemetry Agent|Energy Server Service queencreek|SystemUsageReportSvc_QUEENCREEK|Intel\(R\) Collector Service'
Get-Service | Where-Object DisplayName -match $telemetria | ForEach-Object {
    Stop-Service $_.Name -Force -ErrorAction SilentlyContinue
    Set-Service  $_.Name -StartupType Disabled
    Write-Host "   desativado: $($_.DisplayName)"
}
Get-ScheduledTask -TaskName 'USER_ESRV_SVC_QUEENCREEK' -ErrorAction SilentlyContinue | Disable-ScheduledTask | Out-Null

# ---------- 3. RESTOS DO DONO ANTERIOR ----------
# Desativa tarefas agendadas ligadas a contas que nao sao a sua (SID diferente do usuario atual)
Write-Host "`n[3] Desativando tarefas da conta antiga..." -ForegroundColor Cyan
$meuSid = ([Security.Principal.WindowsIdentity]::GetCurrent()).User.Value
Get-ScheduledTask | Where-Object {
    $alvo = "$($_.TaskPath)$($_.TaskName)"
    $alvo -match 'S-1-5-21-\d+-\d+-\d+-\d+' -and $alvo -notmatch [regex]::Escape($meuSid) -and $_.State -ne 'Disabled'
} | ForEach-Object {
    Disable-ScheduledTask -TaskName $_.TaskName -TaskPath $_.TaskPath | Out-Null
    Write-Host "   desativada: $($_.TaskName)"
}

# ---------- 4. FIREWALL: TIRA APPS DE DEV/DESKTOP DA REDE PUBLICA ----------
# Regras de "permitir entrada" que valiam em rede publica passam a valer so em rede privada (casa)
Write-Host "`n[4] Restringindo regras de firewall a rede privada..." -ForegroundColor Cyan
$apps = 'Node.js JavaScript Runtime','OpenJDK Platform binary','Docker Desktop Backend','dartvm.exe','adb.exe','opera.exe','spotify.exe'
Get-NetFirewallRule -DisplayName $apps -ErrorAction SilentlyContinue |
    Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' -and $_.Profile.ToString() -match 'Public|Any' } |
    ForEach-Object {
        Set-NetFirewallRule -Name $_.Name -Profile Private
        Write-Host "   so rede privada: $($_.DisplayName)"
    }

# Mostra o que a regra "LINK" libera (nao altera nada)
Write-Host "`n   Regra LINK (so leitura):" -ForegroundColor Yellow
Get-NetFirewallRule -DisplayName 'LINK' -ErrorAction SilentlyContinue | ForEach-Object {
    $prog  = ($_ | Get-NetFirewallApplicationFilter).Program
    $porta = $_ | Get-NetFirewallPortFilter
    Write-Host "   Programa: $prog | Protocolo: $($porta.Protocol) | Portas: $($porta.LocalPort) | Perfil: $($_.Profile)"
}

# ---------- 5. WI-FI SEM ECONOMIA DE ENERGIA ----------
# Evita a placa "dormir" e derrubar a conexao
Write-Host "`n[5] Wi-Fi em desempenho maximo..." -ForegroundColor Cyan
Disable-NetAdapterPowerManagement -Name 'Wi-Fi' -ErrorAction SilentlyContinue
powercfg /setacvalueindex SCHEME_CURRENT 19cbb8fa-5279-450e-9fac-8a3d5fedd0c1 12bbebe6-58d6-4636-95bb-3217ef867c1a 0
powercfg /setdcvalueindex SCHEME_CURRENT 19cbb8fa-5279-450e-9fac-8a3d5fedd0c1 12bbebe6-58d6-4636-95bb-3217ef867c1a 0
powercfg /setactive SCHEME_CURRENT
Write-Host "   ok"

Write-Host "`nPronto! Log salvo em ajustes-log.txt na Area de Trabalho. Reinicie o note." -ForegroundColor Green
Stop-Transcript | Out-Null
