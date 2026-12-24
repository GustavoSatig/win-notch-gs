# ---------- FOCO DO WINDOWS (só leitura) ----------
# Diz à interface se o Foco do Windows está ligado, para o notch ficar em silêncio junto (ajuste silencio.focoWindows; quem decide é a interface, lib/quiet.ts).
# - Lê o FocusSessionManager.IsFocusActive (API pública, sem admin, menos de 1 ms). Nunca liga nem desliga o Foco.
# - Não olha o "Não incomodar": quem o deixa sempre ligado teria o notch mudo para sempre.
# - Sem timer próprio: roda no ready e no $claudeTimer de 15 s, que nunca para. Só manda quando muda.
# - Windows sem esse tipo, ou leitura que falhou: fica quieto até o notch reiniciar e anota uma vez no log.
# Mensagem para a interface: { type = 'windowsFocus'; on = $true|$false }. Não está em $PHONE_MIRROR_TYPES: nunca chega ao celular.
# Usa:   $script:uiReady, Send-ToUi (window.ps1), Write-NotchLog (notch2.ps1)
# Expõe: Sync-WindowsFocus

# Ponto de troca (os testes põem um leitor falso)
$script:WINDOWS_FOCUS_READ = {
    $null = [Windows.UI.Shell.FocusSessionManager, Windows.UI.Shell, ContentType = WindowsRuntime]
    [Windows.UI.Shell.FocusSessionManager]::GetDefault().IsFocusActive
}
$script:windowsFocusSent = $null       # último valor mandado
$script:windowsFocusBroken = $false    # a leitura falhou: não tenta mais

# -Force: manda mesmo sem mudança (a página acabou de carregar)
function Sync-WindowsFocus([switch]$Force) {
    if ($script:windowsFocusBroken -or -not $script:uiReady) { return }
    try { $on = [bool](& $script:WINDOWS_FOCUS_READ) }
    catch {
        $script:windowsFocusBroken = $true
        Write-NotchLog "Foco do Windows: sem leitura ($($_.Exception.GetType().Name))"
        if ($script:windowsFocusSent) { $script:windowsFocusSent = $false; Send-ToUi @{ type = 'windowsFocus'; on = $false } }   # estava ligado: não deixa o notch mudo para sempre
        return
    }
    if (-not $Force -and $on -eq $script:windowsFocusSent) { return }
    $script:windowsFocusSent = $on
    Send-ToUi @{ type = 'windowsFocus'; on = $on }
}
