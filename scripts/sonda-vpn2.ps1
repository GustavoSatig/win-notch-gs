# Sonda VPN 2 (so leitura) para o ThinkPad.
# Nao imprime nome de conexao, usuario, servidor nem caminho: so contagens, sim/nao e descricao de placa.
# Rodar tres vezes: (a) tudo desligado, com a janela do FortiClient aberta na tela de VPN;
#                   (b) com um perfil do OpenVPN ligado pelo app dele; (c) com o FortiClient ligado.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sonda-vpn2.ps1
# A parte dos protocolos de URL leva de 10 a 30 s.
$ErrorActionPreference = 'SilentlyContinue'
function Say($k, $v) { Write-Output ('{0}: {1}' -f $k, $v) }

# OpenVPN GUI: perfis (so contagens)
$gui = Join-Path $env:ProgramFiles 'OpenVPN\bin\openvpn-gui.exe'
Say 'openvpn-gui.exe existe' (Test-Path $gui)
if (Test-Path $gui) { Say 'openvpn-gui versao' ((Get-Item $gui).VersionInfo.FileVersion) }
$hk = Get-ItemProperty 'HKCU:\Software\OpenVPN-GUI'
$lm = Get-ItemProperty 'HKLM:\SOFTWARE\OpenVPN'
foreach ($n in 'config_dir', 'config_ext', 'log_dir', 'silent_connection') { Say "HKCU OpenVPN-GUI tem $n" ($null -ne $hk.$n) }
Say 'HKLM OpenVPN tem config_dir' ($null -ne $lm.config_dir)
$ext = if ($hk.config_ext) { [string]$hk.config_ext } else { 'ovpn' }
Say 'extensao dos perfis' $ext
$userDefault = Join-Path $env:USERPROFILE 'OpenVPN\config'
$userDir = if ($hk.config_dir) { [Environment]::ExpandEnvironmentVariables([string]$hk.config_dir) } else { $userDefault }
$sysDir = if ($lm.config_dir) { [string]$lm.config_dir } else { Join-Path $env:ProgramFiles 'OpenVPN\config' }
Say 'pasta do usuario e a padrao' ($userDir.TrimEnd('\') -ieq $userDefault)
$profileNames = New-Object System.Collections.Generic.List[string]
foreach ($r in @(@{ n = 'usuario'; p = $userDir }, @{ n = 'sistema'; p = $sysDir })) {
    if (-not [IO.Directory]::Exists($r.p)) { Say "$($r.n): pasta existe" $false; continue }
    $files = @(); try { $files = @([IO.Directory]::GetFiles($r.p, "*.$ext", [IO.SearchOption]::AllDirectories)) } catch { Say "$($r.n): erro ao listar" $_.Exception.GetType().Name }
    $subs = @([IO.Directory]::GetDirectories($r.p))
    $depth = @{}
    foreach ($f in $files) { $d = $f.Substring($r.p.TrimEnd('\').Length).Trim('\').Split('\').Count - 1; $depth[$d] = 1 + [int]$depth[$d] }
    $same = 0; $none = 0; $many = 0
    foreach ($s in $subs) {
        $inside = @([IO.Directory]::GetFiles($s, "*.$ext", [IO.SearchOption]::AllDirectories))
        if ($inside.Count -eq 0) { $none++ } elseif ($inside.Count -gt 1) { $many++ }
        if ((@($inside | Where-Object { [IO.Path]::GetFileNameWithoutExtension($_) -ieq [IO.Path]::GetFileName($s) })).Count) { $same++ }
    }
    Say "$($r.n): subpastas" $subs.Count
    Say "$($r.n): arquivos .$ext em qualquer nivel" $files.Count
    Say "$($r.n): arquivos por nivel (0 = solto)" (($depth.Keys | Sort-Object | ForEach-Object { "$_=$($depth[$_])" }) -join ' ')
    Say "$($r.n): subpastas com arquivo do mesmo nome da pasta" $same
    Say "$($r.n): subpastas sem arquivo / com mais de um" "$none / $many"
    foreach ($f in $files) { $profileNames.Add([IO.Path]::GetFileNameWithoutExtension($f).ToLowerInvariant()) }
}
$distinct = @($profileNames | Sort-Object -Unique)
Say 'perfis com nome distinto' $distinct.Count
Say 'nomes repetidos' ($profileNames.Count - $distinct.Count)
$logDir = if ($hk.log_dir) { [Environment]::ExpandEnvironmentVariables([string]$hk.log_dir) } else { Join-Path $env:USERPROFILE 'OpenVPN\log' }
Say 'arquivos .log' ((@([IO.Directory]::GetFiles($logDir, '*.log'))).Count)
Say 'OpenVPN Connect instalado' (Test-Path (Join-Path $env:ProgramFiles 'OpenVPN Connect\OpenVPNConnect.exe'))

# Qual perfil esta ligado: linha de comando do openvpn.exe (so sim/nao)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class SondaVpnCmd {
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, IntPtr buf, int len, out int ret);
    public static string Read(int pid) {
        IntPtr h = OpenProcess(0x1000, false, pid);
        if (h == IntPtr.Zero) return null;
        try {
            int len; NtQueryInformationProcess(h, 60, IntPtr.Zero, 0, out len);
            if (len <= 0) return null;
            IntPtr buf = Marshal.AllocHGlobal(len);
            try {
                if (NtQueryInformationProcess(h, 60, buf, len, out len) != 0) return null;
                int bytes = Marshal.ReadInt16(buf) & 0xFFFF;
                IntPtr text = Marshal.ReadIntPtr(buf, IntPtr.Size);
                return Marshal.PtrToStringUni(text, bytes / 2);
            } finally { Marshal.FreeHGlobal(buf); }
        } finally { CloseHandle(h); }
    }
}
'@
Say 'openvpn-gui.exe rodando' ((@(Get-Process 'openvpn-gui')).Count)
$ovpn = @(Get-Process 'openvpn')
Say 'openvpn.exe rodando' $ovpn.Count
foreach ($p in $ovpn) {
    $line = [SondaVpnCmd]::Read($p.Id)
    Say '  linha de comando legivel' ($null -ne $line)
    if ($line -match '--config\s+(?:"([^"]+)"|(\S+))') {
        $cfg = if ($matches[1]) { $matches[1] } else { $matches[2] }
        Say '  --config so com o nome do arquivo' (-not $cfg.Contains('\'))
        Say '  bate com um perfil listado' ($distinct -contains [IO.Path]::GetFileNameWithoutExtension($cfg).ToLowerInvariant())
    } elseif ($line) { Say '  tem --config' $false }
}

# Placas (a descricao nao e segredo)
foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($nic.Description -match 'Fortinet|TAP-Windows|OpenVPN|ovpn-dco|Data Channel Offload|Wintun') { Say "placa [$($nic.Description)]" $nic.OperationalStatus }
}

# FortiClient: conexoes salvas (so contagem de subchaves; nenhum valor e lido)
$fortiNames = New-Object System.Collections.Generic.List[string]
foreach ($hive in 'LocalMachine', 'CurrentUser') {
    $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, [Microsoft.Win32.RegistryView]::Registry64)
    foreach ($sub in 'SOFTWARE\Fortinet\FortiClient\Sslvpn\Tunnels', 'SOFTWARE\Fortinet\FortiClient\IPSec\Tunnels') {
        $key = $base.OpenSubKey($sub)
        if ($key) { $names = $key.GetSubKeyNames(); foreach ($x in $names) { $fortiNames.Add($x.ToLowerInvariant()) }; Say "$hive $($sub.Split('\')[3]) conexoes" $names.Count; $key.Close() }
        else { Say "$hive $($sub.Split('\')[3])" 'nao existe' }
    }
}
Say 'FortiClient: nomes distintos (HKLM + HKCU)' ((@($fortiNames | Sort-Object -Unique)).Count)
$fdir = Join-Path $env:ProgramFiles 'Fortinet\FortiClient'
Say 'FortiClient.exe existe' (Test-Path (Join-Path $fdir 'FortiClient.exe'))
Say 'FortiClient: interface Chromium/Electron' ((@(Get-ChildItem $fdir -Recurse -Depth 2 -Include '*.asar', 'libcef.dll', 'resources.pak')).Count -gt 0)
Say 'FortiSSLVPNclient.exe existe' ((@(Get-ChildItem $fdir -Recurse -Filter 'FortiSSLVPNclient.exe')).Count -gt 0)
foreach ($n in 'FortiClient', 'FortiTray', 'FortiSSLVPNdaemon') { Say "processo $n" ((@(Get-Process $n)).Count) }
foreach ($rootKey in 'HKCU:\Software\Classes', 'HKLM:\SOFTWARE\Classes') {
    foreach ($k in Get-ChildItem $rootKey) {
        if ($null -eq $k.GetValue('URL Protocol')) { continue }
        $cmd = (Get-ItemProperty -LiteralPath (Join-Path $k.PSPath 'shell\open\command')).'(default)'
        if ($cmd -match 'Fortinet|Forti') { Say 'protocolo de URL do FortiClient' $k.PSChildName }
    }
}

# FortiClient na tela (janela aberta na tela de VPN, sem conectar)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$win = Get-Process 'FortiClient' | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
Say 'janela do FortiClient aberta' ($null -ne $win)
if ($win) {
    $top = [System.Windows.Automation.AutomationElement]::FromHandle($win.MainWindowHandle)
    $all = $top.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    Start-Sleep -Seconds 1
    $all = $top.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    Say 'UIA: elementos' $all.Count
    $types = @{}
    foreach ($e in $all) { $t = $e.Current.ControlType.ProgrammaticName -replace '^ControlType\.', ''; $types[$t] = 1 + [int]$types[$t] }
    Say 'UIA: tipos' (($types.Keys | Sort-Object | ForEach-Object { "$_=$($types[$_])" }) -join ' ')
    Say 'UIA: elementos com nome de conexao salva (so contagem)' ((@($all | Where-Object { $fortiNames -contains ([string]$_.Current.Name).ToLowerInvariant() })).Count)
    foreach ($e in $all) {
        $ct = $e.Current.ControlType
        if ($ct -eq [System.Windows.Automation.ControlType]::ComboBox) { Say 'UIA: combo com padroes' (($e.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'Identifiers\.Pattern$', '' }) -join ',') }
        if ($ct -eq [System.Windows.Automation.ControlType]::Button -and $e.Current.Name -match '^(Conectar|Connect|Desconectar|Disconnect|Login SAML|SAML Login|SAML)$') { Say 'UIA: botao' $matches[1] }
    }
}
