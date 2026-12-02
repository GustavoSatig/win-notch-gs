# Libera a leitura de FPS do notch: coloca o usuário atual no grupo "Usuários de log de desempenho"
# (permite abrir sessões de eventos de desempenho do Windows sem ser admin; não dá outros poderes)
# Rodar como administrador. Depois, sair e entrar no Windows (ou reiniciar) para valer.
#   powershell -ExecutionPolicy Bypass -File .\scripts\fps-permissao.ps1             -> adiciona
#   powershell -ExecutionPolicy Bypass -File .\scripts\fps-permissao.ps1 -Desfazer   -> remove
param([switch]$Desfazer)

$GROUP_SID = 'S-1-5-32-559'   # Usuários de log de desempenho (Performance Log Users), mesmo SID em qualquer idioma

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Rode como administrador.' -ForegroundColor Red; exit 1 }

$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value   # SID do usuário em texto (funciona com conta Microsoft)
$group = Get-LocalGroup -SID $GROUP_SID
$member = Get-LocalGroupMember -SID $GROUP_SID -ErrorAction SilentlyContinue | Where-Object { $_.SID.Value -eq $me }

if ($Desfazer) {
    if ($member) {
        try { Remove-LocalGroupMember -SID $GROUP_SID -Member $me -ErrorAction Stop }
        catch { Write-Host "Não consegui remover: $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
        Write-Host "Removido do grupo '$($group.Name)'." -ForegroundColor Green
    }
    else { Write-Host "Já não estava no grupo '$($group.Name)'." }
    exit 0
}

if ($member) { Write-Host "Já está no grupo '$($group.Name)'. Nada a fazer." ; exit 0 }

# Ponto de restauração (o Windows só cria um a cada 24 h; se já existir, segue)
$aviso = $null
try {
    Checkpoint-Computer -Description 'note-setup: FPS do notch' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop -WarningVariable aviso -WarningAction SilentlyContinue
    if ($aviso) { Write-Host 'Ponto de restauração não criado (já existe um das últimas 24 h). Seguindo.' -ForegroundColor Yellow }
    else { Write-Host 'Ponto de restauração criado.' }
}
catch { Write-Host "Ponto de restauração não criado ($($_.Exception.Message)). Seguindo." -ForegroundColor Yellow }

try { Add-LocalGroupMember -SID $GROUP_SID -Member $me -ErrorAction Stop }
catch { Write-Host "Não consegui adicionar ao grupo: $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
Write-Host "Adicionado ao grupo '$($group.Name)'. Saia e entre no Windows para o FPS funcionar no notch." -ForegroundColor Green