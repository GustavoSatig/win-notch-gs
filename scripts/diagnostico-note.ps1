# Relatorio de hardware, drivers e quedas de rede -> diagnostico-note.txt na Area de Trabalho
$out = "$env:USERPROFILE\Desktop\diagnostico-note.txt"

# Escreve um titulo de secao no arquivo
function Sec($t) { "`n===== $t =====" | Out-File $out -Append -Encoding utf8 }

# Salva qualquer saida no arquivo, sem cortar linhas longas
function Save { $input | Out-String -Width 300 | Out-File $out -Append -Encoding utf8 }

"Gerado em $(Get-Date)" | Out-File $out -Encoding utf8
Write-Host "Coletando informacoes..." -ForegroundColor Cyan

Sec "MODELO / BIOS"
Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model | Format-List | Save
Get-CimInstance Win32_BIOS | Select-Object SMBIOSBIOSVersion, ReleaseDate | Format-List | Save

Sec "WINDOWS / CANAL INSIDER"
Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber | Format-List | Save
# BranchName so existe se o PC estiver no programa Insider
$insider = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\WindowsSelfHost\Applicability' -ErrorAction SilentlyContinue
if ($insider) { $insider | Select-Object BranchName, ContentType, Ring | Format-List | Save } else { "Nao esta no Insider" | Save }

Sec "PLACAS DE VIDEO"
Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate | Format-List | Save

Sec "DRIVERS IMPORTANTES (sem genericos da Microsoft)"
# Classes: video, audio, rede, bluetooth, touchpad/HID, mouse, chipset
$classes = 'DISPLAY','MEDIA','NET','BLUETOOTH','HIDCLASS','MOUSE','SYSTEM'
Get-CimInstance Win32_PnPSignedDriver |
    Where-Object { $classes -contains $_.DeviceClass -and $_.DriverProviderName -ne 'Microsoft' } |
    Sort-Object DeviceClass, DeviceName |
    Select-Object DeviceClass, DeviceName, DriverProviderName, DriverVersion,
        @{ n = 'Data'; e = { if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } } } |
    Format-Table -AutoSize | Save

Sec "DISPOSITIVOS COM PROBLEMA"
Get-PnpDevice -PresentOnly | Where-Object Status -ne 'OK' |
    Select-Object Class, FriendlyName, Status | Format-Table -AutoSize | Save

Sec "WI-FI (driver e conexao atual)"
netsh wlan show drivers | Save
netsh wlan show interfaces | Save

Sec "QUEDAS DE WI-FI NAS ULTIMAS 24H"
# 8003 = desconectou do Wi-Fi; 8001 = conectou
$filtroWlan = @{
    LogName   = 'Microsoft-Windows-WLAN-AutoConfig/Operational'
    Id        = 8001, 8003
    StartTime = (Get-Date).AddDays(-1)
}
Get-WinEvent -FilterHashtable $filtroWlan -MaxEvents 40 -ErrorAction SilentlyContinue |
    Select-Object TimeCreated, Id, @{ n = 'Msg'; e = { ($_.Message -split "`n")[0..6] -join ' | ' } } |
    Format-Table -AutoSize -Wrap | Save

Sec "ERROS DE REDE NO LOG DO SISTEMA (24H)"
# Erros/avisos do driver de rede (Netwtw = Wi-Fi Intel, Realtek = rede cabo, NDIS = pilha de rede)
$filtroSys = @{
    LogName   = 'System'
    Level     = 2, 3
    StartTime = (Get-Date).AddDays(-1)
}
Get-WinEvent -FilterHashtable $filtroSys -ErrorAction SilentlyContinue |
    Where-Object ProviderName -match 'Netwtw|NDIS|Tcpip|Realtek|rt6|e1d|WLAN|Dhcp' |
    Select-Object -First 40 TimeCreated, ProviderName, Id, @{ n = 'Msg'; e = { ($_.Message -split "`n")[0] } } |
    Format-Table -AutoSize -Wrap | Save

Write-Host "Pronto! Arquivo salvo em $out" -ForegroundColor Green
notepad $out
