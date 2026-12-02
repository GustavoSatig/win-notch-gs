# Auditoria do notebook: hardware, drivers, saude, seguranca e sobras do dono anterior
# Saida: auditoria-note.txt + relatorio-bateria.html na Area de Trabalho
# Rodar como ADMINISTRADOR para pegar disco, BitLocker e bateria completos

$desk = [Environment]::GetFolderPath('Desktop')
$out  = Join-Path $desk 'auditoria-note.txt'

# Escreve qualquer saida no arquivo, sem cortar linhas
function Save { $input | Out-String -Width 300 | Out-File $out -Append -Encoding utf8 }

# Roda uma secao; se der erro, registra o erro e segue para a proxima
function Run($titulo, [scriptblock]$bloco) {
    Write-Host "-> $titulo" -ForegroundColor Cyan
    "`n===== $titulo =====" | Out-File $out -Append -Encoding utf8
    try { & $bloco | Save } catch { "ERRO: $($_.Exception.Message)" | Save }
}

# Verifica se o PowerShell foi aberto como administrador
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
"Gerado em $(Get-Date) | Admin: $admin" | Out-File $out -Encoding utf8
if (-not $admin) { Write-Host "AVISO: rode como administrador para o relatorio completo" -ForegroundColor Yellow }

# ---------- SISTEMA ----------
Run "MODELO / BIOS" {
    Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model, TotalPhysicalMemory | Format-List
    Get-CimInstance Win32_BIOS | Select-Object SMBIOSBIOSVersion, ReleaseDate | Format-List
}

Run "WINDOWS / INSIDER / ATIVACAO" {
    Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber, InstallDate | Format-List
    # Canal Insider escolhido na tela do Windows Update (vazio = nao configurado)
    Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\WindowsSelfHost\UI\Selection' -ErrorAction SilentlyContinue | Select-Object UIBranch, UIContentType | Format-List
    # LicenseStatus 1 = ativado
    Get-CimInstance SoftwareLicensingProduct -Filter "PartialProductKey IS NOT NULL AND Name LIKE 'Windows%'" |
        Select-Object Name, LicenseStatus, Description | Format-List
}

Run "ULTIMAS ATUALIZACOES DO WINDOWS" {
    Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 5 HotFixID, Description, InstalledOn | Format-Table -AutoSize
}

# ---------- SAUDE DO HARDWARE ----------
Run "SSD / DISCOS" {
    Get-PhysicalDisk | Select-Object FriendlyName, MediaType, @{n='GB';e={[math]::Round($_.Size/1GB)}}, HealthStatus | Format-Table -AutoSize
    # Wear = % de desgaste do SSD; PowerOnHours = horas ligado (precisa admin)
    Get-PhysicalDisk | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue |
        Select-Object DeviceId, Wear, Temperature, PowerOnHours, ReadErrorsTotal, WriteErrorsTotal | Format-Table -AutoSize
    Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, FileSystemLabel,
        @{n='TotalGB';e={[math]::Round($_.Size/1GB)}}, @{n='LivreGB';e={[math]::Round($_.SizeRemaining/1GB)}} | Format-Table -AutoSize
}

Run "BATERIA (capacidade original x atual)" {
    $design = (Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData -ErrorAction Stop).DesignedCapacity
    $full   = (Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity -ErrorAction Stop).FullChargedCapacity
    "Capacidade de fabrica (mWh): $design"
    "Capacidade atual     (mWh): $full"
    if ($design) { "Saude da bateria: $([math]::Round($full / $design * 100))%" }
    # Relatorio detalhado da Microsoft (ciclos, historico de uso)
    powercfg /batteryreport /output (Join-Path $desk 'relatorio-bateria.html') | Out-Null
    "Relatorio completo salvo em relatorio-bateria.html"
}

# ---------- DRIVERS ----------
Run "PLACAS DE VIDEO" {
    Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate | Format-List
}

Run "DRIVERS IMPORTANTES (sem genericos da Microsoft)" {
    $classes = 'DISPLAY','MEDIA','NET','BLUETOOTH','HIDCLASS','MOUSE','SYSTEM'
    Get-CimInstance Win32_PnPSignedDriver |
        Where-Object { $classes -contains $_.DeviceClass -and $_.DriverProviderName -ne 'Microsoft' } |
        Sort-Object DeviceClass, DeviceName |
        Select-Object DeviceClass, DeviceName, DriverProviderName, DriverVersion,
            @{ n = 'Data'; e = { if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } } } |
        Format-Table -AutoSize
}

Run "DISPOSITIVOS COM PROBLEMA" {
    Get-PnpDevice -PresentOnly | Where-Object Status -ne 'OK' | Select-Object Class, FriendlyName, Status | Format-Table -AutoSize
}

Run "TOUCHPAD (Precision = aparece 'touch pad' na lista)" {
    Get-PnpDevice -PresentOnly | Where-Object FriendlyName -match 'touch ?pad|I2C HID' | Select-Object FriendlyName, Status | Format-Table -AutoSize
}

# ---------- SEGURANCA ----------
Run "CONTAS LOCAIS E ADMINISTRADORES" {
    Get-LocalUser | Select-Object Name, Enabled, LastLogon | Format-Table -AutoSize
    # S-1-5-32-544 = grupo Administradores (funciona em qualquer idioma)
    Get-LocalGroupMember -SID 'S-1-5-32-544' | Select-Object Name, ObjectClass, PrincipalSource | Format-Table -AutoSize
}

Run "ANTIVIRUS / DEFENDER" {
    Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | Select-Object displayName | Format-Table -AutoSize
    Get-MpComputerStatus | Select-Object AMServiceEnabled, RealTimeProtectionEnabled, AntivirusSignatureLastUpdated, QuickScanEndTime | Format-List
}

Run "BITLOCKER (criptografia do disco)" {
    Get-BitLockerVolume | Select-Object MountPoint, VolumeStatus, ProtectionStatus, EncryptionPercentage | Format-Table -AutoSize
}

Run "FIREWALL: PORTAS LIBERADAS EM REDE PUBLICA (fora as do Windows)" {
    # Regras de entrada ativas que valem para rede publica, criadas por apps (sem grupo do sistema)
    Get-NetFirewallRule -Enabled True -Direction Inbound -Action Allow |
        Where-Object { -not $_.DisplayGroup -and $_.Profile.ToString() -match 'Public|Any' } |
        Select-Object DisplayName, Profile | Sort-Object DisplayName -Unique | Format-Table -AutoSize
}

# ---------- PROGRAMAS E SOBRAS ----------
Run "PROGRAMAS DE ACESSO REMOTO INSTALADOS (conferir se sao seus)" {
    $chaves = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
              'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
              'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    $remoto = Get-ItemProperty $chaves -ErrorAction SilentlyContinue |
        Where-Object DisplayName -match 'AnyDesk|TeamViewer|RustDesk|Remote Desktop|Radmin|VNC|Parsec|Splashtop|Ammyy|LogMeIn|ScreenConnect' |
        Select-Object DisplayName, Publisher, InstallDate
    if ($remoto) { $remoto | Format-Table -AutoSize } else { "Nenhum encontrado" }
}

Run "TODOS OS PROGRAMAS INSTALADOS" {
    $chaves = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
              'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
              'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    Get-ItemProperty $chaves -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -and -not $_.SystemComponent } |
        Sort-Object DisplayName -Unique |
        Select-Object DisplayName, DisplayVersion, Publisher, InstallDate | Format-Table -AutoSize
}

Run "PROGRAMAS QUE ABREM COM O WINDOWS" {
    Get-CimInstance Win32_StartupCommand | Select-Object Name, User, Location, Command | Format-Table -AutoSize -Wrap
}

Run "SERVICOS DE TERCEIROS EM INICIO AUTOMATICO" {
    # Servicos fora da pasta do Windows que iniciam sozinhos
    Get-CimInstance Win32_Service |
        Where-Object { $_.StartMode -eq 'Auto' -and $_.PathName -and $_.PathName -notmatch '\\Windows\\' } |
        Select-Object DisplayName, State, PathName | Sort-Object DisplayName | Format-Table -AutoSize -Wrap
}

Run "TAREFAS AGENDADAS DE TERCEIROS" {
    Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' -and $_.State -ne 'Disabled' } |
        Select-Object TaskName, TaskPath, State, Author | Format-Table -AutoSize
}

# ---------- REDE ----------
Run "QUEDAS DE WI-FI NAS ULTIMAS 24H (8003 = caiu, 8001 = conectou)" {
    $f = @{ LogName = 'Microsoft-Windows-WLAN-AutoConfig/Operational'; Id = 8001, 8003; StartTime = (Get-Date).AddDays(-1) }
    Get-WinEvent -FilterHashtable $f -MaxEvents 40 -ErrorAction SilentlyContinue | Select-Object TimeCreated, Id | Format-Table -AutoSize
}

Write-Host "`nPronto! Arquivos na Area de Trabalho: auditoria-note.txt e relatorio-bateria.html" -ForegroundColor Green
notepad $out
