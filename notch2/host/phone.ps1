# ---------- CELULAR (ponte + pareamento por QR) ----------
# Liga a ponte do celular: notch2\phone\server.js rodando no node.exe (Find-NodeExe), só em 127.0.0.1:47630.
# O celular chega pelo "tailscale serve" (HTTPS só na tailnet); o host não abre porta nem mexe em firewall.
# Host <-> ponte só por arquivos em <dados>\celular\: pedidos\<id>.json (host -> ponte), estado.json (ponte -> host).
# Pareamento: o host gera o código (128 bits, 5 min, uso único) e entrega à ponte só o SHA-256 dele; o código fica só na memória do host
# (e no QR da tela de Ajustes). Token e código nunca vão para log nem para arquivo.
# Config: celular.ligado do config.json (padrão: desligado). Sem node ou sem ui\dist\phone a capacidade phone é falsa.
# Mensagens: phoneWatch | phonePair | phoneForget (U->H); phone (H->U). Contrato: CONTRATOS.md §2.11 e §9
# A área de transferência entre o PC e o celular é do phone-transfer.ps1 (pasta celular\area\); este arquivo só passa o estado.json dele
# Usa: $DATA, $ROOT, $win, Send-ToUi, Write-NotchLog (notch2.ps1), Find-NodeExe (usage.ps1), $script:notchSettings (settings.ps1), Notch2.FolderWatch (watchers.cs), Notch2.Idle.Input (idle.cs: ausente.ativo)

$PHONE_PORT      = 47630
$PHONE_DIR       = Join-Path $DATA 'celular'
$PHONE_REQUESTS  = Join-Path $PHONE_DIR 'pedidos'
$PHONE_STATE     = Join-Path $PHONE_DIR 'estado.json'
$PHONE_STOP      = Join-Path $PHONE_DIR 'parar.pedido'
$PHONE_THIN_ON   = Join-Path $PHONE_DIR 'fino.ativo'   # Modo fino ligado com a ponte de pé (vazio): só então a ponte manda o push "Claude terminou"
$PHONE_AWAY_ON   = Join-Path $PHONE_DIR 'ausente.ativo' # Sem teclado nem mouse há 2 min, com a ponte de pé (vazio; a data do arquivo é renovada): a ponte avisa em 3 s e o hook segura o pedido até 9 min
$PHONE_SERVER    = Join-Path $ROOT 'phone\server.js'
$PHONE_INDEX     = Join-Path $ROOT 'ui\dist\phone\index.html'
$PHONE_PAIR_MS   = 5 * 60 * 1000   # validade do código
$PHONE_STALE_S   = 25              # estado.json mais velho que isso = a ponte não está respondendo
$PHONE_TICK_S    = 15              # reserva do Update-Phone (a ponte grava o estado.json a cada ≤ 10 s e o vigia acorda o host na hora)
$PHONE_STEP_S    = 5               # passo do $phoneTimer: a cada passo confere a ociosidade; a cada 3 passos ($PHONE_TICK_S) roda o Update-Phone
$PHONE_AWAY_S    = 120             # sem teclado nem mouse por tanto tempo = longe do PC
$PHONE_AWAY_RENEW_S = 10           # enquanto longe, regrava a data do marcador a cada tanto (a ponte ignora o marcador sem renovação há 30 s)
$PHONE_RETRY_S   = 30              # depois de a ponte cair, espera isso para abrir de novo
$PHONE_MAX_FAILS = 3               # quedas seguidas antes de desistir (reason "error")

$script:phoneProc      = $null     # processo do node
$script:phoneWatch     = $false    # tela Ajustes › Celular à mostra (só então o QR existe)
$script:phonePair      = $null     # pareamento aberto: @{ code; expiresAt (ms); devices (quantos havia) }; o código nunca sai daqui
$script:phoneFails     = 0
$script:phoneLastStart = [DateTime]::MinValue
$script:phoneExitCode  = $null
$script:phoneLastJson  = ''
$script:phoneFolderWatch = $null
$script:phoneSteps     = 0         # passos do $phoneTimer desde que ligou
$script:phoneAwayRenew = [DateTime]::MinValue   # última vez que a data do ausente.ativo foi regravada

# Node achado e interface do celular buildada (capacidade phone)
function Test-PhoneAvailable {
    [bool](Find-NodeExe) -and [IO.File]::Exists($PHONE_INDEX) -and [IO.File]::Exists($PHONE_SERVER)
}

# celular.ligado do config (sem a chave = desligado)
function Test-PhoneEnabled {
    $s = $script:notchSettings
    [bool]($s -and $s.celular -and [bool]$s.celular.ligado) -and (Test-Capability 'phone')
}

function Get-PhoneNow { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }

function ConvertTo-PhoneBase64Url([byte[]]$bytes) { [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_') }

# SHA-256 em hex minúsculo (o mesmo que a ponte calcula em auth.js)
function Get-PhoneHash([string]$text) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $bytes = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text)) } finally { $sha.Dispose() }
    (($bytes | ForEach-Object { $_.ToString('x2') }) -join '')
}

# Código de pareamento: 128 bits aleatórios
function New-PhoneCode {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $bytes = New-Object byte[] 16; $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    ConvertTo-PhoneBase64Url $bytes
}

# Grava um pedido para a ponte (.tmp e rename: a ponte nunca lê pela metade)
function Send-PhoneRequest($request) {
    try {
        $null = New-Item -ItemType Directory -Force -Path $PHONE_REQUESTS
        $id = [guid]::NewGuid().ToString('N').Substring(0, 16)
        $tmp = Join-Path $PHONE_REQUESTS "$id.tmp"
        [IO.File]::WriteAllText($tmp, ($request | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
        [IO.File]::Move($tmp, (Join-Path $PHONE_REQUESTS "$id.json"))
    } catch { Write-NotchLog "Celular (pedido): $($_.Exception.GetType().Name)" }
}

# estado.json da ponte (objeto) ou $null se não existe, está velho ou ilegível
function Read-PhoneState {
    try {
        if (-not [IO.File]::Exists($PHONE_STATE)) { return $null }
        $state = [IO.File]::ReadAllText($PHONE_STATE) | ConvertFrom-Json
        if (-not $state -or $state.v -ne 1) { return $null }
        $age = ([DateTime]::UtcNow - [DateTime]::Parse([string]$state.updatedAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)).TotalSeconds
        if ($age -gt $PHONE_STALE_S) { return $null }
        $state
    } catch { $null }
}

# A ponte está rodando?
function Test-PhoneRunning { [bool]($script:phoneProc -and -not $script:phoneProc.HasExited) }

function Start-PhoneBridge {
    if (Test-PhoneRunning) { return }
    $node = Find-NodeExe
    if (-not $node -or -not [IO.File]::Exists($PHONE_SERVER)) { return }
    try {
        $null = New-Item -ItemType Directory -Force -Path $PHONE_REQUESTS
        Remove-Item $PHONE_STOP, $PHONE_STATE -ErrorAction SilentlyContinue
        $psi = New-Object Diagnostics.ProcessStartInfo
        $psi.FileName = $node
        $psi.Arguments = "`"$PHONE_SERVER`" --parent $PID"
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.WindowStyle = 'Hidden'
        $psi.EnvironmentVariables['NOTCH_DATA_DIR'] = $DATA   # a ponte usa a mesma pasta de dados do host
        $script:phoneExitCode = $null
        $script:phoneLastStart = [DateTime]::UtcNow
        $script:phoneProc = [Diagnostics.Process]::Start($psi)
        Write-NotchLog 'Celular: ponte iniciada'
    } catch { Write-NotchLog "Celular (iniciar): $($_.Exception.GetType().Name)"; $script:phoneProc = $null; $script:phoneFails++ }
}

# Pede para a ponte sair (parar.pedido) e, se ela não sair em 1,5 s, encerra o processo
function Stop-PhoneBridge {
    $proc = $script:phoneProc
    $script:phoneProc = $null
    if (-not $proc) { return }
    try {
        if (-not $proc.HasExited) {
            [IO.File]::WriteAllText($PHONE_STOP, '')
            if (-not $proc.WaitForExit(1500)) { $proc.Kill() }
        }
        Write-NotchLog 'Celular: ponte encerrada'
    } catch { Write-NotchLog "Celular (parar): $($_.Exception.GetType().Name)" }
    try { $proc.Dispose() } catch {}
    Remove-Item $PHONE_STOP, $PHONE_STATE -ErrorAction SilentlyContinue
}

# Cancela o pareamento aberto (o código some da memória)
function Clear-PhonePair([switch]$Notify) {
    if (-not $script:phonePair) { return }
    $script:phonePair = $null
    if ($Notify) { Send-PhoneRequest @{ action = 'pair-cancel' } }
}

# Bateria do celular que a ponte guardou (estado.json › devices[].battery): { level 0 a 100, charging, at } ou $null.
# Só passa leitura inteira e no formato (nível inteiro de 0 a 100, charging booleano, hora válida); o que vier de outro jeito não entra.
# Quem chama só põe a chave `battery` na tabela do aparelho quando isto devolve uma tabela: `$(if ...)` vazio dentro de @{} sairia como {}
function ConvertTo-PhoneBattery($Raw) {
    if (-not $Raw) { return $null }
    $level = $Raw.level; $charging = $Raw.charging; $at = $Raw.at
    if (-not (($level -is [int]) -or ($level -is [long]))) { return $null }
    if ($level -lt 0 -or $level -gt 100) { return $null }
    if ($charging -isnot [bool]) { return $null }
    $time = [DateTime]::MinValue
    if ($at -is [DateTime]) { $time = $at.ToUniversalTime() }
    elseif ($at -is [string]) {
        if (-not [DateTime]::TryParse($at, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal, [ref]$time)) { return $null }
    } else { return $null }
    @{ level = [int]$level; charging = [bool]$charging; at = $time.ToString('yyyy-MM-ddTHH:mm:ss.fffZ', [Globalization.CultureInfo]::InvariantCulture) }
}

# Mensagem phone para a interface
function Get-PhoneMessage($State = $null, [switch]$HasState) {
    if (-not (Test-Capability 'phone')) { return @{ type = 'phone'; available = $false; reason = 'node'; state = $null } }
    if (-not (Test-PhoneEnabled)) { return @{ type = 'phone'; available = $false; reason = 'off'; state = $null } }
    $state = $(if ($HasState) { $State } else { Read-PhoneState })   # -HasState: quem chama já leu o estado.json nesta rodada
    if (-not $state) {
        $reason = $(if ($script:phoneFails -ge $PHONE_MAX_FAILS -or ($script:phoneExitCode -eq 3)) { 'error' } else { 'starting' })
        return @{ type = 'phone'; available = $false; reason = $reason; state = $null }
    }
    if ($state.error) { return @{ type = 'phone'; available = $false; reason = 'error'; state = $null } }
    $pairing = $null
    if ($script:phoneWatch -and $script:phonePair -and $state.url) {
        $pairing = @{ url = "$($state.url)/#parear=$($script:phonePair.code)"; expiresAt = [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$script:phonePair.expiresAt).UtcDateTime.ToString('o') }
    }
    $devices = @(foreach ($d in @($state.devices)) {
        if ($d) {
            $entry = @{ id = [string]$d.id; name = [string]$d.name; createdAt = [string]$d.createdAt; seenAt = [string]$d.seenAt }
            $reading = ConvertTo-PhoneBattery $d.battery
            if ($reading) { $entry.battery = $reading }   # sem leitura válida a chave não existe
            $push = [string]$d.push
            if ($push -ceq 'on' -or $push -ceq 'lost' -or $push -ceq 'off') { $entry.push = $push }   # aviso do aparelho: ligado, perdido ou desligado; sem a chave (ponte antiga) a tela não diz nada
            $entry
        }
    })
    @{
        type = 'phone'; available = $true
        state = @{ tailscale = [string]$state.tailscale; serve = [string]$state.serve; url = $(if ($state.url) { [string]$state.url } else { $null }); pairing = $pairing; devices = $devices; mirrorViewers = $(if ($state.mirror) { [int]$state.mirror.viewers } else { 0 }) }
    }
}

# Manda a mensagem phone (só quando mudou, ou com -Force)
function Send-Phone([switch]$Force, $State = $null, [switch]$HasState) {
    if (-not $script:uiReady) { return }
    $message = $(if ($HasState) { Get-PhoneMessage $State -HasState } else { Get-PhoneMessage })
    $json = $message | ConvertTo-Json -Compress -Depth 6
    if (-not $Force -and $json -eq $script:phoneLastJson) { return }
    $script:phoneLastJson = $json
    Send-ToUi $message
}

# Confere pareamento (venceu ou foi usado), a ponte (caiu?) e manda o estado
function Update-Phone([switch]$Force) {
    try {
        $state = $null
        $stateRead = $false   # o estado.json é lido uma vez por chamada e passa adiante (era até 3 leituras)
        if (Test-PhoneEnabled) {
            if (-not (Test-PhoneRunning)) {
                if ($script:phoneProc) { $script:phoneExitCode = $script:phoneProc.ExitCode; $script:phoneProc = $null; Write-NotchLog "Celular: a ponte saiu (código $($script:phoneExitCode))" }
                $wait = ([DateTime]::UtcNow - $script:phoneLastStart).TotalSeconds
                if ($script:phoneFails -lt $PHONE_MAX_FAILS -and $script:phoneExitCode -ne 3 -and ($wait -ge $PHONE_RETRY_S -or $script:phoneLastStart -eq [DateTime]::MinValue)) {
                    if ($script:phoneLastStart -ne [DateTime]::MinValue) { $script:phoneFails++ }
                    Start-PhoneBridge
                }
            }
            $state = Read-PhoneState; $stateRead = $true   # depois de (re)iniciar a ponte: ela ainda não gravou, então vem $null como antes
            if (([DateTime]::UtcNow - $script:phoneLastStart).TotalSeconds -gt 60 -and $script:phoneFails -gt 0 -and $state -and (Test-PhoneRunning)) { $script:phoneFails = 0 }
            if (Get-Command Update-PhoneTransfer -ErrorAction SilentlyContinue) { Update-PhoneTransfer $state }   # estado do texto mandado ao celular e pedidos do celular (phone-transfer.ps1)
            $pair = $script:phonePair
            if ($pair) {
                if ((Get-PhoneNow) -ge $pair.expiresAt) { Clear-PhonePair }                                   # venceu
                elseif ($state -and @($state.devices).Count -gt $pair.devices) { Clear-PhonePair }              # um aparelho entrou: código gasto
            }
        }
        if ($stateRead) { Send-Phone -Force:$Force -State $state -HasState } else { Send-Phone -Force:$Force }
    } catch { Write-NotchLog "Celular (atualizar): $($_.Exception.GetType().Name)" }
}

# Modo fino ligado (fino do config) e a ponte do celular de pé
function Test-PhoneThinEnabled {
    $s = $script:notchSettings
    [bool]($s -and $s.fino -eq $true) -and (Test-PhoneEnabled)
}

# Marcador celular\fino.ativo: existe só com o Modo fino ligado e a ponte de pé (a ponte confere a cada volta). Sem conteúdo (nenhum dado vai por ele);
# a pasta passa pela mesma conferência de permissões da API local antes de o host criar o arquivo. Apaga ao desligar o fino, a ponte ou o notch
function Sync-PhoneThin {
    $want = Test-PhoneThinEnabled
    $exists = [IO.File]::Exists($PHONE_THIN_ON)
    if ($want -and -not $exists) {
        try {
            $problem = $null
            if (Get-Command Test-ApiFolders -ErrorAction SilentlyContinue) { $problem = Test-ApiFolders @($PHONE_DIR) }
            if ($problem) { Write-NotchLog "Celular (fino): aviso no celular desligado, a pasta não é segura ($problem)"; return }
            [IO.File]::WriteAllText($PHONE_THIN_ON, '')
            Write-NotchLog 'Celular (fino): aviso de "Claude terminou" no celular ligado'
        } catch { Write-NotchLog "Celular (fino): não ligou ($($_.Exception.GetType().Name))" }
    } elseif (-not $want -and $exists) {
        try { [IO.File]::Delete($PHONE_THIN_ON) } catch {}
        Write-NotchLog 'Celular (fino): aviso de "Claude terminou" no celular desligado'
    }
}

if ($script:csBundled -notcontains 'idle.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'idle.cs'))) } catch { Write-NotchLog "Ociosidade (compilar): $_" } }

# Há quantos segundos não há teclado nem mouse (o Windows já conta; só leitura, idle.cs). -1 = sem o tipo ou sem resposta
function Get-PhoneIdleSeconds {
    try {
        if (-not ('Notch2.Idle.Input' -as [type])) { return -1 }
        [Notch2.Idle.Input]::SecondsSinceLastInput()
    } catch { -1 }
}

# Longe do PC: sem teclado nem mouse há $PHONE_AWAY_S s. Sem leitura = perto
function Test-PhoneAway {
    $idle = Get-PhoneIdleSeconds
    ($idle -ge $PHONE_AWAY_S)
}

# Marcador celular\ausente.ativo: existe só com o celular ligado e o PC parado há 2 min. Vazio (nenhum dado vai por ele); a data é regravada a cada
# $PHONE_AWAY_RENEW_S enquanto ele vale (marcador sem renovação há 30 s a ponte e o hook ignoram). Apaga ao voltar a mexer, ao desligar o celular e ao sair do notch.
# -Off apaga sem olhar a ociosidade (ligar, desligar, sair)
function Sync-PhoneAway([switch]$Off) {
    $want = $false
    if (-not $Off -and (Test-PhoneEnabled)) { $want = Test-PhoneAway }
    $exists = [IO.File]::Exists($PHONE_AWAY_ON)
    if ($want) {
        try {
            if (-not $exists) {
                $problem = $null
                if (Get-Command Test-ApiFolders -ErrorAction SilentlyContinue) { $problem = Test-ApiFolders @($PHONE_DIR) }
                if ($problem) { return }   # pasta sem a permissão segura: o marcador não nasce (o aviso segue com o prazo de sempre)
                [IO.File]::WriteAllText($PHONE_AWAY_ON, '')
                $script:phoneAwayRenew = [DateTime]::UtcNow
                Write-NotchLog 'Celular: longe do PC, aviso mais cedo ligado'
            } elseif (([DateTime]::UtcNow - $script:phoneAwayRenew).TotalSeconds -ge $PHONE_AWAY_RENEW_S) {
                [IO.File]::SetLastWriteTimeUtc($PHONE_AWAY_ON, [DateTime]::UtcNow)
                $script:phoneAwayRenew = [DateTime]::UtcNow
            }
        } catch { Write-NotchLog "Celular (ausente): $($_.Exception.GetType().Name)" }
    } elseif ($exists) {
        try { [IO.File]::Delete($PHONE_AWAY_ON) } catch {}
        Write-NotchLog 'Celular: de volta ao PC, aviso mais cedo desligado'
    }
}

# Passo do $phoneTimer (5 s): confere a ociosidade; a cada 3 passos faz o Update-Phone de reserva
function Step-Phone {
    Sync-PhoneAway
    $script:phoneSteps++
    if (($script:phoneSteps % [Math]::Max(1, [int]($PHONE_TICK_S / $PHONE_STEP_S))) -eq 0) { Update-Phone }
}

# Fica de pé com os Ajustes: liga a ponte e o vigia do estado.json, ou desliga tudo
function Sync-Phone {
    $want = Test-PhoneEnabled
    if ($want) {
        if (-not $script:phoneTimer.IsEnabled) {
            $script:phoneFails = 0; $script:phoneLastStart = [DateTime]::MinValue; $script:phoneExitCode = $null
            $null = New-Item -ItemType Directory -Force -Path $PHONE_DIR
            Sync-PhoneAway -Off   # marcador velho de outra execução: apaga; quem decide se ele vale é a próxima conferência
            $script:phoneSteps = 0
            if (-not $script:phoneFolderWatch -and $win -and ('Notch2.FolderWatch' -as [type])) {
                try { $script:phoneFolderWatch = New-Object Notch2.FolderWatch($PHONE_DIR, 'estado.json', $false, $win.Dispatcher, [Action]{ Update-Phone }) } catch { Write-NotchLog "Celular (vigia): $($_.Exception.GetType().Name)" }
            }
            $script:phoneTimer.Start()
        }
        Update-Phone
    } else {
        if ($script:phoneTimer.IsEnabled -or (Test-PhoneRunning)) {
            $script:phoneTimer.Stop()
            Clear-PhonePair
            Stop-PhoneBridge
        }
        Sync-PhoneAway -Off
        Send-Phone
    }
    Sync-PhoneThin   # o marcador do Modo fino (celular\fino.ativo) segue a ponte
    if (Get-Command Sync-PhoneMirror -ErrorAction SilentlyContinue) { Sync-PhoneMirror }   # o espelho do notch no celular segue o mesmo ajuste (phone-mirror.ps1)
    if (Get-Command Sync-PhoneTransfer -ErrorAction SilentlyContinue) { Sync-PhoneTransfer }   # a área de transferência também (phone-transfer.ps1)
    if (Get-Command Sync-PhoneInbox -ErrorAction SilentlyContinue) { Sync-PhoneInbox }     # link e arquivo mandados pelo celular (phone-inbox.ps1)
}

# Parar de vez (janela fechando)
function Stop-Phone {
    try { $script:phoneTimer.Stop() } catch {}
    Clear-PhonePair
    Stop-PhoneBridge
    if ($script:phoneFolderWatch) { try { $script:phoneFolderWatch.Dispose() } catch {}; $script:phoneFolderWatch = $null }
    try { [IO.File]::Delete($PHONE_THIN_ON) } catch {}   # o notch fechou: o Modo fino não vale mais para a ponte
    try { [IO.File]::Delete($PHONE_AWAY_ON) } catch {}   # e a ausência também (o hook volta ao prazo de sempre)
    if (Get-Command Stop-PhoneMirror -ErrorAction SilentlyContinue) { Stop-PhoneMirror }
    if (Get-Command Stop-PhoneTransfer -ErrorAction SilentlyContinue) { Stop-PhoneTransfer }
    if (Get-Command Stop-PhoneInbox -ErrorAction SilentlyContinue) { Stop-PhoneInbox }
}

$script:phoneTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:phoneTimer.Interval = [TimeSpan]::FromSeconds($PHONE_STEP_S)
$script:phoneTimer.Add_Tick({ Step-Phone })

# phoneWatch { on } | phonePair { action: 'start' | 'cancel' } | phoneForget { id }
function Invoke-PhoneAction($msg) {
    switch ([string]$msg.type) {
        'phoneWatch' {
            $script:phoneWatch = [bool]$msg.on
            if (-not $script:phoneWatch -and $script:phonePair) { Clear-PhonePair -Notify }   # tela fechou: o código não fica de pé
            Update-Phone -Force
        }
        'phonePair' {
            if (-not (Test-PhoneEnabled)) { return }
            $action = [string]$msg.action
            if ($action -eq 'cancel') { Clear-PhonePair -Notify; Update-Phone -Force; return }
            if ($action -ne 'start') { return }
            $state = Read-PhoneState
            if (-not $state -or -not $state.url -or $state.error) { return }   # sem endereço do Tailscale não há QR
            $code = New-PhoneCode
            $expires = (Get-PhoneNow) + $PHONE_PAIR_MS
            $script:phonePair = @{ code = $code; expiresAt = $expires; devices = @($state.devices).Count }
            Send-PhoneRequest @{ action = 'pair-start'; codeHash = (Get-PhoneHash $code); expiresAt = $expires }
            Update-Phone -Force
        }
        'phoneForget' {
            $id = [string]$msg.id
            if ($id -cmatch '^[a-f0-9]{16}$' -and (Test-PhoneEnabled)) { Send-PhoneRequest @{ action = 'forget'; id = $id } }
        }
    }
}
