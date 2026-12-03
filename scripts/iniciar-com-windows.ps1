# Faz o Notch 2.0 abrir sozinho quando o Windows inicia e coloca "Notch" no Menu Iniciar (para reabrir: Win, "Notch", Enter)
# Atalhos só do usuário (pasta Inicializar e Programas), sem admin
# Uso: iniciar-com-windows.ps1            -> cria os atalhos (substitui o do notch antigo, se existir)
#      iniciar-com-windows.ps1 -Remover   -> remove os atalhos
# Precisa da interface buildada (notch2\ui\dist) e das DLLs do WebView2 (notch2\host\lib)
param([switch]$Remover)

$atalhos = @(
    (Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk'),    # abre com o Windows
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'Notch.lnk')    # Menu Iniciar
)
$host2 = Join-Path (Split-Path $PSScriptRoot -Parent) 'notch2\host\notch2.ps1'

if ($Remover) {
    $atalhos | ForEach-Object { Remove-Item $_ -ErrorAction SilentlyContinue }
    Write-Host 'Notch não abre mais com o Windows e saiu do Menu Iniciar.' -ForegroundColor Yellow
    exit
}

# Atalho: host do Notch 2.0 sem janela nenhuma (se já estiver aberto, o host não abre outro)
# conhost --headless: console sem janela. Só o -WindowStyle Hidden não basta com o Windows Terminal como terminal padrão (abre a janela dele)
$shell = New-Object -ComObject WScript.Shell
foreach ($caminho in $atalhos) {
    $lnk = $shell.CreateShortcut($caminho)
    $lnk.TargetPath = "$env:WINDIR\System32\conhost.exe"
    $lnk.Arguments = "--headless `"$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$host2`""
    $lnk.WorkingDirectory = Split-Path $host2 -Parent
    $lnk.WindowStyle = 7          # 7 = minimizado (não pisca janela)
    $lnk.Description = 'Notch 2.0'
    $lnk.Save()
}
Write-Host "Notch 2.0 abre com o Windows e está no Menu Iniciar ('Notch')" -ForegroundColor Green