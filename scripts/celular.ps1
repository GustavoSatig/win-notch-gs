param([Parameter(Mandatory)][string]$Acao)
# Ações que o celular dispara pelo KDE Connect (plugin "Executar comandos")
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File scripts\celular.ps1 -Acao <ação>
# Ações: discord | opera | spotify | steam | code | bloquear | dormir | modo-jogo | modo-normal | desligar | cancelar-desligar
# Só aceita as ações da lista (o celular não consegue rodar outra coisa por aqui)

$ErrorActionPreference = 'Stop'
$PASTA = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
New-Item -ItemType Directory -Force -Path $PASTA | Out-Null

# Registra o que o celular pediu (celular.log, recomeça ao passar de 50 KB)
function Write-PhoneLog($texto) {
    $log = Join-Path $PASTA 'celular.log'
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 50KB) { Remove-Item $log }
    Add-Content $log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $texto" -Encoding utf8
}

# Apps: caminho do exe e argumentos
$APPS = @{
    'discord' = @("$env:LOCALAPPDATA\Discord\Update.exe", '--processStart Discord.exe')
    'opera'   = @("$env:LOCALAPPDATA\Programs\Opera GX\opera.exe", '')
    'spotify' = @("$env:APPDATA\Spotify\Spotify.exe", '')
    'steam'   = @("${env:ProgramFiles(x86)}\Steam\steam.exe", '')
    'code'    = @("$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe", '')
}

try {
    switch ($Acao) {
        { $APPS.ContainsKey($_) } {
            $exe, $argumentos = $APPS[$_]
            if ($argumentos) { Start-Process $exe -ArgumentList $argumentos } else { Start-Process $exe }
        }
        'bloquear' { rundll32.exe user32.dll, LockWorkStation }
        # Dormir: bloqueia e apaga a tela; no Modern Standby (S0) o note entra em espera sozinho, com rede ligada
        'dormir' {
            rundll32.exe user32.dll, LockWorkStation
            Start-Sleep -Milliseconds 800
            Add-Type -Namespace Celular -Name Tela -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr SendMessage(System.IntPtr h, uint m, System.IntPtr w, System.IntPtr l);'
            # WM_SYSCOMMAND (0x0112) + SC_MONITORPOWER (0xF170) + 2 = desligar a tela, para todas as janelas (HWND_BROADCAST)
            [void][Celular.Tela]::SendMessage([IntPtr]0xffff, 0x0112, [IntPtr]0xF170, [IntPtr]2)
        }
        'modo-jogo'   { & (Join-Path $PSScriptRoot 'modo-jogo.ps1') }
        'modo-normal' { & (Join-Path $PSScriptRoot 'modo-normal.ps1') }
        # Desligar com 60 s de folga (aviso do Windows na tela); "cancelar-desligar" desfaz
        'desligar'          { shutdown.exe /s /t 60 /c 'Desligando pelo celular em 60 s. Para cancelar: botão "Cancelar desligamento" no KDE Connect.' }
        'cancelar-desligar' { shutdown.exe /a }
        default { Write-PhoneLog "ação desconhecida: $Acao"; exit 1 }
    }
    Write-PhoneLog "ok: $Acao"
} catch {
    Write-PhoneLog "erro em ${Acao}: $_"
    exit 1
}
