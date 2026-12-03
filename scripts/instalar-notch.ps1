# Instala o Notch 2.0 nesta máquina, sem admin:
#   confere os requisitos, baixa as DLLs do WebView2, builda a interface, instala os hooks do Claude Code,
#   faz o notch abrir com o Windows e abre o notch
# O notch detecta sozinho o que a máquina tem: app da Avell (modos Office/Balance/Turbo), GPU NVIDIA, acessórios Razer/GameSir e Bluetooth.
# Sem Avell, a aba Note mostra o modo de energia do Windows (Eficiência / Equilíbrio / Turbo).
# Uso: powershell -ExecutionPolicy Bypass -File .\scripts\instalar-notch.ps1 [-Verificar] [-SemClaude] [-SemIniciar]
#   -Verificar   só confere os requisitos (não muda nada)
#   -SemClaude   não instala os hooks do Claude Code (o notch funciona, só sem as sessões do Claude)
#   -SemIniciar  não faz o notch abrir com o Windows
# Para desfazer: iniciar-com-windows.ps1 -Remover, node notch\claude\instalar-hooks.js --remover
#   e apagar %LOCALAPPDATA%\gustavo-notch (config, agenda, apps fixados)
param([switch]$Verificar, [switch]$SemClaude, [switch]$SemIniciar)

$RAIZ   = Split-Path $PSScriptRoot -Parent
$HOST2  = Join-Path $RAIZ 'notch2\host\notch2.ps1'
$UI     = Join-Path $RAIZ 'notch2\ui'
$LIB    = Join-Path $RAIZ 'notch2\host\lib'
$DADOS  = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
$PS51   = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"

# O host só roda no Windows PowerShell 5.1 (WPF + WinRT): no pwsh 7, roda de novo no 5.1
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    $extra = @()
    if ($Verificar) { $extra += '-Verificar' }
    if ($SemClaude) { $extra += '-SemClaude' }
    if ($SemIniciar) { $extra += '-SemIniciar' }
    & $PS51 -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath @extra
    exit $LASTEXITCODE
}

$script:falhas = 0
function Write-Check([string]$nome, [string]$estado, [string]$detalhe = '') {
    $cor = @{ ok = 'Green'; aviso = 'Yellow'; falha = 'Red'; info = 'Gray' }[$estado]
    $marca = @{ ok = '[ok]   '; aviso = '[aviso]'; falha = '[FALHA]'; info = '[info] ' }[$estado]
    Write-Host "$marca $nome" -ForegroundColor $cor -NoNewline
    if ($detalhe) { Write-Host " - $detalhe" -ForegroundColor DarkGray } else { Write-Host '' }
    if ($estado -eq 'falha') { $script:falhas++ }
}

Write-Host "`nNotch 2.0 - requisitos`n" -ForegroundColor Cyan

# 1. Windows 10/11 64 bits
$os = Get-CimInstance Win32_OperatingSystem
if ([Environment]::Is64BitOperatingSystem) { Write-Check 'Windows 64 bits' ok "$($os.Caption) (build $($os.BuildNumber))" }
else { Write-Check 'Windows 64 bits' falha 'o WebView2Loader usado é x64' }

# 2. PowerShell sem restrição (AppLocker/WDAC de empresa deixam em ConstrainedLanguage: aí o host não roda)
$modo = $ExecutionContext.SessionState.LanguageMode
if ($modo -eq 'FullLanguage') { Write-Check 'PowerShell liberado' ok 'FullLanguage' }
else { Write-Check 'PowerShell liberado' falha "$modo (política da empresa: AppLocker/WDAC). Precisa de liberação do TI" }

# 3. Política de execução: GPO com AllSigned bloqueia script sem assinatura (o -ExecutionPolicy Bypass não vence GPO)
$gpo = Get-ExecutionPolicy -List | Where-Object { $_.Scope -in 'MachinePolicy', 'UserPolicy' -and $_.ExecutionPolicy -ne 'Undefined' }
if ($gpo | Where-Object ExecutionPolicy -in 'AllSigned', 'Restricted') { Write-Check 'Política de execução' falha "GPO: $(($gpo | ForEach-Object { "$($_.Scope)=$($_.ExecutionPolicy)" }) -join ', ')" }
elseif ($gpo) { Write-Check 'Política de execução' ok "GPO: $(($gpo | ForEach-Object { "$($_.Scope)=$($_.ExecutionPolicy)" }) -join ', ') (scripts locais rodam)" }
else { Write-Check 'Política de execução' ok 'sem GPO (o atalho usa -ExecutionPolicy Bypass)' }

# 4. C# em memória (Add-Type): o host compila os leitores de áudio, janelas, bateria e FPS assim
try {
    Add-Type -TypeDefinition 'namespace NotchInstall { public static class Probe { public static int One() { return 1; } } }' -ErrorAction Stop
    if ([NotchInstall.Probe]::One() -eq 1) { Write-Check 'Add-Type (C# em memória)' ok }
} catch { Write-Check 'Add-Type (C# em memória)' falha "$($_.Exception.Message)" }

# 5. WPF (janela do notch)
try { Add-Type -AssemblyName PresentationFramework -ErrorAction Stop; Write-Check 'WPF' ok }
catch { Write-Check 'WPF' falha "$($_.Exception.Message)" }

# 6. WebView2 Runtime (vem com o Windows 11; no 10 pode faltar)
$WV_ID = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$wvVersao = @(
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$WV_ID",
    "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$WV_ID"
) | ForEach-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).pv } | Where-Object { $_ -and $_ -ne '0.0.0.0' } | Select-Object -First 1
if ($wvVersao) { Write-Check 'WebView2 Runtime' ok $wvVersao }
else { Write-Check 'WebView2 Runtime' falha 'instalar: winget install --id Microsoft.EdgeWebView2Runtime -e' }

# 7. Node.js 20.19+ (build da interface com Vite 8 e hooks do Claude Code)
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Write-Check 'Node.js' falha 'instalar: winget install --id OpenJS.NodeJS.LTS -e (e abrir um terminal novo)' }
else {
    $nodeVersao = [version]((& node --version) -replace '^v', '')
    if ($nodeVersao -ge [version]'20.19') { Write-Check 'Node.js' ok "v$nodeVersao" }
    else { Write-Check 'Node.js' falha "v${nodeVersao}: precisa de 20.19 ou mais (winget upgrade --id OpenJS.NodeJS.LTS -e)" }
}

# 8. Smart App Control: só informa (o notch foi feito para passar com ele ligado)
$sac = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -ErrorAction SilentlyContinue).VerifiedAndReputablePolicyState
$sacTexto = switch ($sac) { 0 { 'desligado' } 1 { 'ligado' } 2 { 'em avaliação' } default { 'n/d' } }
Write-Check 'Smart App Control' info $sacTexto

# 9. O que a máquina tem (o notch se adapta sozinho)
$temAvell = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')
Write-Check 'App da Avell' info $(if ($temAvell) { 'sim: modos Office/Balance/Turbo' } else { 'não: usa o modo de energia do Windows' })
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
Write-Check 'GPU NVIDIA' info $(if ($smi) { 'sim: GPU e VRAM na aba Note' } else { 'não: linhas de GPU somem' })
$claude = Test-Path (Join-Path $env:USERPROFILE '.claude')
Write-Check 'Claude Code' info $(if ($claude) { 'sim: hooks mostram as sessões no notch' } else { 'pasta ~/.claude não existe ainda' })

if ($script:falhas -gt 0) {
    Write-Host "`n$($script:falhas) requisito(s) com falha. Resolva e rode de novo." -ForegroundColor Red
    exit 1
}
if ($Verificar) { Write-Host "`nTudo certo para instalar." -ForegroundColor Green; exit 0 }

Write-Host "`nNotch 2.0 - instalação`n" -ForegroundColor Cyan
$ErrorActionPreference = 'Stop'

# 1. DLLs do WebView2 SDK (NuGet da Microsoft, assinatura conferida)
$dlls = 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll'
if (@($dlls | Where-Object { -not (Test-Path (Join-Path $LIB $_)) }).Count -gt 0) {
    Write-Host '> Baixando as DLLs do WebView2 SDK'
    & (Join-Path $RAIZ 'notch2\host\baixar-webview2.ps1')
} else { Write-Host '> DLLs do WebView2 já estão em notch2\host\lib' }

# 2. Interface (React): instala as dependências travadas no package-lock e gera notch2\ui\dist
Write-Host '> Instalando as dependências da interface (npm ci)'
Push-Location $UI
try {
    & npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm ci falhou' }
    Write-Host '> Buildando a interface (npm run build)'
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'npm run build falhou' }
} finally { Pop-Location }

# 3. Hooks do Claude Code (sessões, permissões e limite no notch); faz backup do settings.json antes
if ($SemClaude) { Write-Host '> Hooks do Claude Code: pulado (-SemClaude)' }
else {
    Write-Host '> Instalando os hooks do Claude Code'
    & node (Join-Path $RAIZ 'notch\claude\instalar-hooks.js')
    if ($LASTEXITCODE -ne 0) { throw 'instalar-hooks.js falhou' }
}

# 4. Abre com o Windows + "Notch" no Menu Iniciar
if ($SemIniciar) { Write-Host '> Abrir com o Windows: pulado (-SemIniciar)' }
else { & (Join-Path $PSScriptRoot 'iniciar-com-windows.ps1') }

# 5. (Re)abre o notch fora deste terminal (processo aberto pelo terminal morre quando o terminal fecha)
$aberto = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'notch2\.ps1' }
if ($aberto) {
    Write-Host '> Fechando o notch que estava aberto'
    $aberto | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 1
}
# conhost --headless: sem janela de terminal (o Windows Terminal como padrão ignora o -WindowStyle Hidden)
$linha = "`"$env:WINDIR\System32\conhost.exe`" --headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$HOST2`""
$null = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $linha }
Write-Host '> Notch aberto (topo da tela). Log: ' -NoNewline; Write-Host (Join-Path $DADOS 'notch2.log') -ForegroundColor DarkGray

Write-Host "`nPronto!" -ForegroundColor Green
Write-Host 'Opcional, só para FPS em jogo (pede admin): scripts\fps-permissao.ps1' -ForegroundColor DarkGray
