# Faz o Notch 2.0 abrir sozinho quando o Windows inicia (atalho na pasta Inicializar do usuário, sem admin)
# Uso: iniciar-com-windows.ps1            -> cria o atalho (substitui o do notch antigo, se existir)
#      iniciar-com-windows.ps1 -Remover   -> remove o atalho
# Precisa da interface buildada (notch2\ui\dist) e das DLLs do WebView2 (notch2\host\lib)
param([switch]$Remover)

$atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk'
$host2  = Join-Path (Split-Path $PSScriptRoot -Parent) 'notch2\host\notch2.ps1'

if ($Remover) {
    Remove-Item $atalho -ErrorAction SilentlyContinue
    Write-Host 'Notch não abre mais com o Windows.' -ForegroundColor Yellow
    exit
}

# Atalho: powershell escondido rodando o host do Notch 2.0
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($atalho)
$lnk.TargetPath = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$host2`""
$lnk.WorkingDirectory = Split-Path $host2 -Parent
$lnk.WindowStyle = 7          # 7 = minimizado (não pisca janela)
$lnk.Description = 'Notch 2.0'
$lnk.Save()
Write-Host "Notch 2.0 vai abrir com o Windows ($atalho)" -ForegroundColor Green
