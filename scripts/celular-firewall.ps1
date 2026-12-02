param([switch]$Desfazer)
# KDE Connect só pela rede do Tailscale: restringe as regras de ENTRADA que a Microsoft Store criou
# (perfil Any = aceitava conexão até da rede do prédio) à interface "Tailscale".
# Regras de saída não mudam. Precisa rodar como administrador.
# -Desfazer: volta as regras de entrada para qualquer interface (como a Store deixou).
# Se o KDE Connect for atualizado pela Store e recriar as regras, rodar de novo.

$ErrorActionPreference = 'Stop'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Error 'Rode como administrador.'; exit 1 }

# Regras de entrada do executável do KDE Connect (kdeconnectd.exe da pasta da Store)
$regras = Get-NetFirewallRule -Direction Inbound | Where-Object {
    ($_ | Get-NetFirewallApplicationFilter).Program -like '*\WindowsApps\KDEe.V.KDEConnect_*\kdeconnectd.exe'
}
if (-not $regras) { Write-Error 'Regras de entrada do KDE Connect não encontradas.'; exit 1 }

# Interface alvo: só o Tailscale (ou qualquer uma, no -Desfazer)
$interface = if ($Desfazer) { 'Any' } else { 'Tailscale' }
foreach ($r in $regras) {
    $r | Set-NetFirewallRule -InterfaceAlias $interface
    $proto = ($r | Get-NetFirewallPortFilter).Protocol
    "KDE Connect entrada $proto -> interface $interface"
}
