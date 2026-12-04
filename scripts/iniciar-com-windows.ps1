# Faz o Notch 2.0 abrir sozinho quando o Windows inicia e coloca "Notch" no Menu Iniciar
# O "Notch" do Menu Iniciar abre ou reabre: se o notch sumiu com o processo aberto, fecha esse e abre de novo (Win, "Notch", Enter)
# Atalhos só do usuário (pasta Inicializar e Programas), sem admin
# Uso: iniciar-com-windows.ps1            -> cria os atalhos (substitui o do notch antigo, se existir)
#      iniciar-com-windows.ps1 -Remover   -> remove os atalhos
# Precisa da interface buildada (notch2\ui\dist) e das DLLs do WebView2 (notch2\host\lib)
param([switch]$Remover)

# caminho = onde fica o atalho; opcao = parâmetro extra do host
$atalhos = @(
    @{ caminho = (Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk');  opcao = '' },           # abre com o Windows
    @{ caminho = (Join-Path ([Environment]::GetFolderPath('Programs')) 'Notch.lnk'); opcao = ' -Reabrir' }   # Menu Iniciar: abre ou reabre
)
$host2 = Join-Path (Split-Path $PSScriptRoot -Parent) 'notch2\host\notch2.ps1'

if ($Remover) {
    $atalhos | ForEach-Object { Remove-Item $_.caminho -ErrorAction SilentlyContinue }
    Write-Host 'Notch não abre mais com o Windows e saiu do Menu Iniciar.' -ForegroundColor Yellow
    exit
}

# Atalho: host do Notch 2.0 sem janela nenhuma (sem -Reabrir, se já estiver aberto o host não abre outro)
# conhost --headless: console sem janela. Só o -WindowStyle Hidden não basta com o Windows Terminal como terminal padrão (abre a janela dele)
$shell = New-Object -ComObject WScript.Shell
foreach ($a in $atalhos) {
    $lnk = $shell.CreateShortcut($a.caminho)
    $lnk.TargetPath = "$env:WINDIR\System32\conhost.exe"
    $lnk.Arguments = "--headless `"$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$host2`"$($a.opcao)"
    $lnk.WorkingDirectory = Split-Path $host2 -Parent
    $lnk.WindowStyle = 7          # 7 = minimizado (não pisca janela)
    $lnk.Description = 'Notch 2.0'
    $lnk.Save()
}
Write-Host "Notch 2.0 abre com o Windows e está no Menu Iniciar ('Notch')" -ForegroundColor Green