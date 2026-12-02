# Faz o notch abrir sozinho quando o Windows inicia (atalho na pasta Inicializar do usuario, sem admin)
# Uso: iniciar-com-windows.ps1            -> cria o atalho
#      iniciar-com-windows.ps1 -Remover   -> remove o atalho
param([switch]$Remover)

$atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk'
$notch  = Join-Path (Split-Path $PSScriptRoot -Parent) 'notch\notch.ps1'

if ($Remover) {
    Remove-Item $atalho -ErrorAction SilentlyContinue
    Write-Host 'Notch nao abre mais com o Windows.' -ForegroundColor Yellow
    exit
}

# Atalho: powershell escondido rodando o notch.ps1
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($atalho)
$lnk.TargetPath = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$notch`""
$lnk.WindowStyle = 7          # 7 = minimizado (nao pisca janela)
$lnk.Description = 'Notch do note'
$lnk.Save()
Write-Host "Notch vai abrir com o Windows ($atalho)" -ForegroundColor Green
