# Tira da bandeja os dois apps da Intel que não precisam rodar sempre (nada é desinstalado):
# - Intel Graphics Software: sai da inicialização (o driver de vídeo continua igual; o painel abre pelo Menu Iniciar)
# - Intel Driver & Support Assistant: serviços em Manual (não fica checando driver; abrir o DSA pelo Menu Iniciar quando quiser)
# Rodar como administrador.
#   powershell -ExecutionPolicy Bypass -File .\scripts\bandeja-intel.ps1             -> aplica
#   powershell -ExecutionPolicy Bypass -File .\scripts\bandeja-intel.ps1 -Desfazer   -> volta como era
param([switch]$Desfazer)

$GRAPHICS_NAME = 'Intel® Graphics Software'                                                       # nome da entrada de inicialização
$APPROVED_KEY = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32'   # liga/desliga entradas do Run de 32 bits
$DSA_SERVICES = 'DSAService', 'DSAUpdateService'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Rode como administrador.' -ForegroundColor Red; exit 1 }

# Estado na inicialização: 1º byte 02 = ligado, 03 = desligado (mesmo formato do Gerenciador de Tarefas)
function Set-StartupState([bool]$on) {
    if (-not (Test-Path $APPROVED_KEY)) { New-Item $APPROVED_KEY -Force | Out-Null }
    $value = [byte[]](@($(if ($on) { 2 } else { 3 })) + @(0) * 11)
    Set-ItemProperty $APPROVED_KEY -Name $GRAPHICS_NAME -Value $value -Type Binary
}

if ($Desfazer) {
    Set-StartupState $true
    foreach ($s in $DSA_SERVICES) { Set-Service $s -StartupType Automatic; Start-Service $s -ErrorAction SilentlyContinue }
    Write-Host 'Intel Graphics volta a abrir com o Windows e o Intel DSA voltou para Automático.' -ForegroundColor Green
    exit 0
}

# Ponto de restauração (o Windows só cria um a cada 24 h; se já existir, segue)
$aviso = $null
try {
    Checkpoint-Computer -Description 'note-setup: bandeja Intel' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop -WarningVariable aviso -WarningAction SilentlyContinue
    if ($aviso) { Write-Host 'Ponto de restauração não criado (já existe um das últimas 24 h). Seguindo.' -ForegroundColor Yellow }
    else { Write-Host 'Ponto de restauração criado.' }
}
catch { Write-Host "Ponto de restauração não criado ($($_.Exception.Message)). Seguindo." -ForegroundColor Yellow }

try {
    Set-StartupState $false
    Get-Process IntelGraphicsSoftware -ErrorAction SilentlyContinue | Stop-Process -Force
    Write-Host 'Intel Graphics Software fora da inicialização.' -ForegroundColor Green
} catch { Write-Host "Intel Graphics: $($_.Exception.Message)" -ForegroundColor Red }

try {
    foreach ($s in $DSA_SERVICES) { Set-Service $s -StartupType Manual -ErrorAction Stop; Stop-Service $s -Force -ErrorAction SilentlyContinue }
    Get-Process DSATray -ErrorAction SilentlyContinue | Stop-Process -Force
    Write-Host 'Intel DSA em Manual (abre pelo Menu Iniciar quando quiser checar driver).' -ForegroundColor Green
} catch { Write-Host "Intel DSA: $($_.Exception.Message)" -ForegroundColor Red }
