# ---------- ÍCONES DO SISTEMA ----------
# Remover hardware com segurança (pendrive, cartão SD) e o aviso de microfone/câmera em uso. Tudo com o tipo Notch2.SysIcons (system-icons.cs).
# Unidades: a leitura (IOCTL + SetupDi, só leitura, sem admin) roda numa thread de fundo e só repete quando o vigia (DriveWatch, a cada 2 s)
#   vê letra ou cartão mudar. "Ejetar" pede ao Windows o mesmo que "Remover hardware com segurança" (numa Task, com tempo limite);
#   o resultado volta como "Pode remover" (reason null), "Em uso por algum app" (inUse) ou falha (failed).
# Microfone e câmera: o Windows grava em HKCU\...\CapabilityAccessManager\ConsentStore quem usa agora (LastUsedTimeStop = 0). O vigia
#   (ConsentWatch) avisa quando o registro muda; app comum só vale se o processo existe (Stop = 0 velho de um app que caiu); com anti-cheat
#   aberto nenhum processo é consultado. Enquanto há uso, uma releitura a cada 5 s tira o aviso de quem caiu sem atualizar o registro.
# Mensagens: UI -> host: sysIcons (pede o estado das duas coisas) | driveEject { id }
#            host -> UI: drives { items = @{ id; label; letters; size; busy } } | privacy { mic = @{ name; icon }; cam = @{ name; icon } }
#                        driveEjectResult { id; ok; reason = $null | 'inUse' | 'failed'; label }  (só quando muda, os dois primeiros)
# Usa: Write-NotchLog, Send-ToUi, Get-AppIconKey, $script:startApps (apps.ps1), $win, $ANTICHEATS (fps.ps1), $script:capsCache, Notch2.SysIcons (system-icons.cs)
# Teste: $script:DRIVE_LISTER, $script:DRIVE_EJECTOR e $script:PRIVACY_READER trocam a leitura e a ejeção (o teste nunca ejeta de verdade)
if ($script:csBundled -notcontains 'system-icons.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'system-icons.cs'))) } catch { Write-NotchLog "Ícones do sistema (compilar): $_" } }

$DRIVE_EJECT_TIMEOUT_MS = 45000   # o Windows não respondeu à ejeção neste tempo: conta como falha
$PRIVACY_RECHECK_S      = 5       # com algo em uso, relê a cada tanto (app que caiu deixa o registro como "em uso")
$DRIVE_LABEL_REMOVABLE  = 'Disco removível'
$DRIVE_LABEL_CARD       = 'Cartão de memória'

# O que o host sabe ler (tipos carregados); a interface também vê as capacidades drives e privacyUse
$script:DRIVE_LISTER   = { [Notch2.SysIcons.Drives]::ListAsync() }
$script:DRIVE_EJECTOR  = { param([string]$instanceId) [Notch2.SysIcons.Drives]::EjectAsync($instanceId) }
$script:PRIVACY_READER = { [Notch2.SysIcons.Consent]::Read([string[]]@($ANTICHEATS | ForEach-Object { ([string]$_).ToLowerInvariant() + '.exe' })) }

$script:driveIds      = @{}   # instância do dispositivo -> id opaco da interface (d1, d2...), o mesmo enquanto o notch roda
$script:driveNext     = 1
$script:driveInfo     = @{}   # id -> @{ instance; label } da última leitura (só esses ids recebem ejeção)
$script:driveItems    = @()   # última lista (sem o estado "busy")
$script:driveSig      = $null
$script:driveTask     = $null # leitura em andamento
$script:driveAgain    = $false  # mudou durante a leitura: lê de novo ao terminar
$script:driveEjects   = @{}   # id -> @{ task; label; since } ejeções em andamento
$script:privacyNames  = @{}   # .exe -> descrição do arquivo
$script:privacySig    = $null
$script:sysIconsOn    = $false   # a interface já pediu (sysIcons)
$script:driveWatch    = $null
$script:consentWatch  = $null

# ---------- Funções puras ----------

# Nome da unidade: o do volume ou, sem nome, o do tipo ("Disco removível", "Cartão de memória" para SD/MMC)
function Get-DriveName([string]$volumeLabel, [uint32]$bus) {
    if ($volumeLabel -and $volumeLabel.Trim()) { return $volumeLabel.Trim() }
    if ($bus -eq 12 -or $bus -eq 13) { $DRIVE_LABEL_CARD } else { $DRIVE_LABEL_REMOVABLE }
}

# "Kingston (E:)" ou, com mais de uma letra no mesmo disco, "Kingston (E:, F:)"
function Format-DriveLabel([string]$name, [string[]]$letters) {
    $list = (@($letters | Where-Object { $_ } | ForEach-Object { "$($_.ToUpperInvariant()):" }) -join ', ')
    if ($list) { "$name ($list)" } else { $name }
}

# Id da interface para uma instância de dispositivo (o mesmo toda vez)
function Get-DriveId([string]$instance) {
    if (-not $script:driveIds.ContainsKey($instance)) { $script:driveIds[$instance] = 'd' + $script:driveNext; $script:driveNext++ }
    [string]$script:driveIds[$instance]
}

# Unidades (Notch2.SysIcons.DriveGroup) -> itens da mensagem drives; guarda em driveInfo quem pode receber ejeção
function ConvertTo-DriveItems($groups) {
    $info = @{}
    $items = @(foreach ($g in @($groups)) {
        if (-not $g -or -not $g.InstanceId) { continue }
        $id = Get-DriveId ([string]$g.InstanceId)
        $label = Format-DriveLabel (Get-DriveName ([string]$g.VolumeLabel) ([uint32]$g.Bus)) ([string[]]@($g.Letters))
        $info[$id] = @{ instance = [string]$g.InstanceId; label = $label }
        @{ id = $id; label = $label; letters = @($g.Letters | ForEach-Object { [string]$_ }); size = $(if ([long]$g.Size -ge 0) { [long]$g.Size } else { $null }) }
    })
    $script:driveInfo = $info
    , $items
}

# Microfone/câmera em uso -> lista da mensagem privacy: @{ name; icon }, um item por nome de app
#   $uses: Notch2.SysIcons.ConsentUse (Key, Exe, Package); $startApps: apps do Menu Iniciar @{ id; name } (acha o app da Store)
function Get-PrivacyExeName([string]$exe) {
    if (-not $script:privacyNames.ContainsKey($exe)) {
        $text = try { [string][Diagnostics.FileVersionInfo]::GetVersionInfo($exe).FileDescription } catch { '' }
        $text = $text.Trim()
        if (-not $text) { $text = [IO.Path]::GetFileNameWithoutExtension($exe) }
        $script:privacyNames[$exe] = $text
    }
    [string]$script:privacyNames[$exe]
}

# Nome legível de um pacote da Store sem entrada no Menu Iniciar: "Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe" -> "Windows Sound Recorder"
function Get-PackageDisplayName([string]$package) {
    $name = ($package -split '_')[0]
    if ($name.Contains('.')) { $name = $name.Substring($name.LastIndexOf('.') + 1) }
    $name = ([regex]::Replace($name, '(?<=[a-z0-9])(?=[A-Z])', ' ')).Trim()
    if ($name) { $name } else { $package }
}

function ConvertTo-PrivacyUses($uses, $startApps) {
    $seen = @{}
    $list = @(foreach ($u in @($uses)) {
        if (-not $u) { continue }
        $name = $null; $icon = $null
        if ([string]$u.Exe) {
            $name = Get-PrivacyExeName ([string]$u.Exe)
            $icon = [string](Get-AppIconKey ([string]$u.Exe))
        } elseif ([string]$u.Package) {
            $family = ([string]$u.Package).ToLowerInvariant() + '!'
            $app = @($startApps) | Where-Object { ([string]$_.id).ToLowerInvariant().StartsWith($family) } | Select-Object -First 1
            if ($app) { $name = [string]$app.name; $icon = [string](Get-AppIconKey ('shell:AppsFolder\' + [string]$app.id)) }
            else { $name = Get-PackageDisplayName ([string]$u.Package) }
        }
        if (-not $name) { continue }
        $key = $name.ToLowerInvariant()
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        @{ name = $name; icon = $(if ($icon) { $icon } else { $null }) }
    })
    , $list
}

# O que a ejeção respondeu -> reason da mensagem: $null (pode remover) | 'inUse' | 'failed'. $result = Notch2.SysIcons.EjectResult (ou $null = falhou sem resposta)
function Get-EjectReason($result) {
    if (-not $result) { return 'failed' }
    $reason = $result.Reason
    if ($reason) { [string]$reason } else { $null }
}

# ---------- Unidades ----------

function Send-Drives([switch]$Force) {
    $items = @(foreach ($d in $script:driveItems) {
        @{ id = $d.id; label = $d.label; letters = @($d.letters); size = $d.size; busy = [bool]($script:driveEjects.ContainsKey($d.id)) }
    })
    $sig = (@($items | ForEach-Object { "$($_.id)|$($_.label)|$($_.size)|$($_.busy)" }) -join "`n")
    if (-not $Force -and $null -ne $script:driveSig -and $sig -ceq $script:driveSig) { return }
    $script:driveSig = $sig
    if ($script:sysIconsOn -or $Force) { Send-ToUi @{ type = 'drives'; items = $items } }
}

function Start-DriveRead {
    if (-not ('Notch2.SysIcons.Drives' -as [type])) { return }
    if ($script:driveTask) { $script:driveAgain = $true; return }
    try {
        $script:driveTask = & $script:DRIVE_LISTER
        $drivePoll.Start()
    } catch { Write-NotchLog "Unidades (ler): $_" }
}

# Busca o resultado da leitura sem travar a interface
$drivePoll = New-Object System.Windows.Threading.DispatcherTimer
$drivePoll.Interval = [TimeSpan]::FromMilliseconds(150)
$drivePoll.Add_Tick({
    $task = $script:driveTask
    if (-not $task -or -not $task.IsCompleted) { return }
    $drivePoll.Stop()
    $script:driveTask = $null
    try {
        if ($task.IsFaulted) { Write-NotchLog "Unidades (ler): $($task.Exception.InnerException.Message)" }
        else {
            $script:driveItems = [object[]](ConvertTo-DriveItems $task.Result)
            Send-Drives
        }
    } catch { Write-NotchLog "Unidades: $_" }
    if ($script:driveAgain) { $script:driveAgain = $false; Start-DriveRead }
})

# Ejetar: só um id da última lista; o Windows responde numa Task. Quem responde: driveEjectResult
function Send-DriveEjectResult([string]$id, $reason, [string]$label) {
    Send-ToUi @{ type = 'driveEjectResult'; id = $id; ok = ($null -eq $reason); reason = $reason; label = $label }
}

function Invoke-DriveEject([string]$id) {
    $info = $script:driveInfo[$id]
    if (-not $info) { Write-NotchLog 'Unidades: id fora da última lista'; Send-DriveEjectResult $id 'failed' ''; return }
    if ($script:driveEjects.ContainsKey($id)) { return }   # já está ejetando
    try {
        $task = & $script:DRIVE_EJECTOR ([string]$info.instance)
        $script:driveEjects[$id] = @{ task = $task; label = [string]$info.label; since = [Environment]::TickCount }
        Send-Drives
        $driveEjectTimer.Start()
        Write-NotchLog "Unidades: pedido para ejetar ($($info.label))"
    } catch {
        Write-NotchLog "Unidades (ejetar): $_"
        Send-DriveEjectResult $id 'failed' ([string]$info.label)
    }
}

# Acompanha as ejeções (a cada 300 ms); devolve true se ainda há alguma em andamento
function Update-DriveEjects {
    $waiting = $false
    foreach ($id in @($script:driveEjects.Keys)) {
        $e = $script:driveEjects[$id]
        $reason = $null; $done = $false
        if ($e.task.IsCompleted) {
            $done = $true
            if ($e.task.IsFaulted) { Write-NotchLog "Unidades (ejetar): $($e.task.Exception.InnerException.Message)"; $reason = 'failed' }
            else { $reason = Get-EjectReason $e.task.Result }
        } elseif (([Environment]::TickCount - $e.since) -ge $DRIVE_EJECT_TIMEOUT_MS) {
            $done = $true; $reason = 'failed'
            Write-NotchLog 'Unidades: o Windows não respondeu à ejeção a tempo'
        }
        if (-not $done) { $waiting = $true; continue }
        $script:driveEjects.Remove($id)
        Send-DriveEjectResult $id $reason $e.label
        Write-NotchLog "Unidades: ejeção de $($e.label) = $(if ($reason) { $reason } else { 'ok' })"
        Send-Drives
        if (-not $reason) { Start-DriveRead }   # a unidade já saiu: a lista nova a tira
    }
    $waiting
}
$driveEjectTimer = New-Object System.Windows.Threading.DispatcherTimer
$driveEjectTimer.Interval = [TimeSpan]::FromMilliseconds(300)
$driveEjectTimer.Add_Tick({ try { if (-not (Update-DriveEjects)) { $driveEjectTimer.Stop() } } catch { Write-NotchLog "Unidades (acompanhar): $_" } })

# ---------- Microfone e câmera ----------

# Lê quem usa e manda privacy se mudou (ou sempre, com -Force). Uma conta barata: poucas subchaves do registro
function Send-Privacy([switch]$Force) {
    if (-not ('Notch2.SysIcons.Consent' -as [type])) { return }
    try {
        $state = & $script:PRIVACY_READER
        $mic = [object[]](ConvertTo-PrivacyUses $state.Mic $script:startApps)
        $cam = [object[]](ConvertTo-PrivacyUses $state.Cam $script:startApps)
    } catch { Write-NotchLog "Privacidade (ler): $_"; return }
    $any = ($mic.Count + $cam.Count) -gt 0
    if ($mic.Count -gt 0 -and (Get-Command Read-MicState -ErrorAction SilentlyContinue)) { Read-MicState 'system' }   # com algum app no microfone, relê o mudo no mesmo ciclo (mic.ps1); sem uso, nenhuma leitura
    if ($any) { if (-not $privacyTimer.IsEnabled) { $privacyTimer.Start() } } else { $privacyTimer.Stop() }
    $sig = 'mic:' + (@($mic | ForEach-Object { "$($_.name)|$($_.icon)" }) -join ',') + ';cam:' + (@($cam | ForEach-Object { "$($_.name)|$($_.icon)" }) -join ',')
    if (-not $Force -and $null -ne $script:privacySig -and $sig -ceq $script:privacySig) { return }
    $script:privacySig = $sig
    if ($script:sysIconsOn -or $Force) { Send-ToUi @{ type = 'privacy'; mic = @($mic); cam = @($cam) } }
}
$privacyTimer = New-Object System.Windows.Threading.DispatcherTimer
$privacyTimer.Interval = [TimeSpan]::FromSeconds($PRIVACY_RECHECK_S)
$privacyTimer.Add_Tick({ Send-Privacy })

# ---------- Ligar, desligar, mensagens ----------

function Start-SystemIcons {
    if (-not $win) { return }
    if (('Notch2.SysIcons.DriveWatch' -as [type]) -and -not $script:driveWatch) {
        try { $script:driveWatch = New-Object Notch2.SysIcons.DriveWatch($win.Dispatcher, [Action]{ Start-DriveRead }) } catch { Write-NotchLog "Unidades (vigia): $_" }
    }
    if (('Notch2.SysIcons.ConsentWatch' -as [type]) -and -not $script:consentWatch) {
        try { $script:consentWatch = New-Object Notch2.SysIcons.ConsentWatch($win.Dispatcher, [Action]{ Send-Privacy }) } catch { Write-NotchLog "Privacidade (vigia): $_" }
    }
    Start-DriveRead
    Send-Privacy   # já deixa guardado o estado de agora (quem pede depois recebe sem esperar)
}

function Stop-SystemIcons {
    $drivePoll.Stop(); $driveEjectTimer.Stop(); $privacyTimer.Stop()
    foreach ($w in $script:driveWatch, $script:consentWatch) { if ($w) { try { $w.Dispose() } catch {} } }
    $script:driveWatch = $null; $script:consentWatch = $null
}

# Mensagens da interface: sysIcons | driveEject
function Invoke-SysIconsAction($msg) {
    switch ([string]$msg.type) {
        'sysIcons'   {
            $script:sysIconsOn = $true
            Send-Drives -Force
            Send-Privacy -Force
            Start-DriveRead   # lê de novo (o cache pode ter ficado velho)
        }
        'driveEject' { Invoke-DriveEject ([string]$msg.id) }
    }
}

if ($win) {
    $win.Add_Loaded({ try { Start-SystemIcons } catch { Write-NotchLog "Ícones do sistema: $_" } })
    $win.Add_Closed({ try { Stop-SystemIcons } catch {} })
}
