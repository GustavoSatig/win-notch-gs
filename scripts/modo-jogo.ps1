# Modo Jogo: aplica o que estiver configurado no config.json do notch (secao "modoJogo")
#   (%LOCALAPPDATA%\gustavo-notch\config.json; se nao existir, usa o notch-config.json antigo da raiz do repo)
#   fecharApps           -> apps com janela para fechar educadamente (nome do processo, ex.: "opera", "Code")
#   encerrarSegundoPlano -> processos para encerrar (ex.: "Docker Desktop", "Notion")
#   desligarWSL          -> true/false
#   avellTurbo           -> true/false (coloca a Avell em Turbo)
# Padrao: nao fecha nada, so liga o Turbo
# Uso: modo-jogo.ps1 [-Simular]   (-Simular so mostra o que faria)
param([switch]$Simular)

$raiz   = Split-Path $PSScriptRoot -Parent
$PASTA  = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
$arquivo = @((Join-Path $PASTA 'config.json'), (Join-Path $raiz 'notch-config.json')) | Where-Object { Test-Path $_ } | Select-Object -First 1
$config = if ($arquivo) { (Get-Content $arquivo -Raw -Encoding UTF8 | ConvertFrom-Json).modoJogo } else { $null }
$temAvell = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')   # app Avell Custom Control instalado
New-Item -ItemType Directory -Force -Path $PASTA | Out-Null
$faria  = if ($Simular) { '[SIMULACAO] ' } else { '' }

Write-Host "MODO JOGO$(if ($Simular) { ' (simulacao)' })" -ForegroundColor Green

# 1. Fecha educadamente os apps da lista (como clicar no X; app com algo nao salvo pergunta)
foreach ($nome in @($config.fecharApps)) {
    foreach ($p in Get-Process -Name $nome -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) {
        Write-Host " - ${faria}fechando $($p.ProcessName) ($($p.MainWindowTitle))"
        if (-not $Simular) { [void]$p.CloseMainWindow() }
    }
}

# 2. Encerra os processos de segundo plano da lista
foreach ($nome in @($config.encerrarSegundoPlano)) {
    foreach ($p in Get-Process -Name $nome -ErrorAction SilentlyContinue) {
        Write-Host " - ${faria}encerrando $($p.ProcessName)"
        if (-not $Simular) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    }
}

# 3. WSL
if ($config.desligarWSL) { Write-Host " - ${faria}desligando o WSL"; if (-not $Simular) { wsl --shutdown 2>$null } }

# 4. Marca Modo Jogo ativo (o notch para de atualizar e mostra o icone de jogo)
if (-not $Simular) { Set-Content -Path (Join-Path $PASTA 'modo-jogo.ativo') -Value (Get-Date -Format o) }

# 5. Avell em Turbo (so em note com o app da Avell)
if ($config.avellTurbo -and $temAvell) {
    Write-Host " - ${faria}Avell em Turbo"
    if (-not $Simular) { & (Join-Path $PSScriptRoot 'avell-modo.ps1') -Modo Turbo }
}
Write-Host "Pronto. Bom jogo!" -ForegroundColor Green
