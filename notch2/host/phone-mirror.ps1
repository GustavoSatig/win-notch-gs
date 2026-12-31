# ---------- CELULAR: NOTCH INTEIRO (espelho) ----------
# Ajuste "Notch inteiro no celular" (celular.notchInteiro, desligado por padrão): o celular abre o notch do PC. A ida (host -> celular) é um espelho
# curado: só os tipos de $PHONE_MIRROR_TYPES, guardados em memória (o último de cada tipo; imagem por chave) e gravados em lotes de 250 ms em
# <dados>\celular\espelho\<seq 12 dígitos>.json, SÓ enquanto a ponte renova celular\espelho.ativo (um aparelho olhando; 30 s sem renovar = para).
# A volta (celular -> host) chega em celular\interface\<id>.json: o host valida de novo, remonta só os campos conhecidos e chama o mesmo tratador
# que a interface do PC usa (Invoke-UiMessage). Nunca vem do celular: permission, ready, bounds, panel, keyboard, sound, focus e tudo que é do PC.
# Marcador celular\espelho.ligado = ajuste ligado (a ponte só serve o espelho com ele). Log: só o tipo e o motivo, nunca o conteúdo.
# Contrato: CONTRATOS.md §9. Usa: $PHONE_DIR (phone.ps1), $DATA, $win, Send-ToUi/Send-ToUiJson (window.ps1), Write-NotchLog, Test-PhoneEnabled,
#           Test-ApiFolders (api.ps1), Invoke-UiMessage (notch2.ps1), Notch2.FolderWatch (watchers.cs)

$PHONE_MIRROR_ON    = Join-Path $PHONE_DIR 'espelho.ligado'
$PHONE_MIRROR_LEASE = Join-Path $PHONE_DIR 'espelho.ativo'
$PHONE_MIRROR_DIR   = Join-Path $PHONE_DIR 'espelho'
$PHONE_INTERFACE    = Join-Path $PHONE_DIR 'interface'
$PHONE_MIRROR_TYPES = @('capabilities', 'notchConfig', 'claude', 'media', 'image', 'usage', 'agents', 'queue', 'game', 'controls', 'system', 'audio', 'bluetooth', 'battery', 'docker', 'dockerInstalled', 'printer')
$PHONE_WATCH_TYPES  = @('deviceWatch', 'audioWatch', 'btWatch', 'dockerWatch', 'printerWatch')   # vigias que o celular também liga (espelho.ativo › watches)
$PHONE_MIRROR_MSG_MAX  = 900000     # mensagem maior que isto fica fora do espelho (o lote tem 1 MB)
$PHONE_MIRROR_IMG_MAX  = 32         # imagens guardadas (as mais antigas saem)
$PHONE_MIRROR_LEASE_S  = 30         # espelho.ativo mais velho que isto = ninguém olhando
$PHONE_MIRROR_IDLE_S   = 30         # reserva sem ninguém olhando: confere o marcador a cada tanto (o vigia de pasta já acorda na hora)
$PHONE_MIRROR_UI_MAX   = 16384      # tamanho máximo de um pedido do celular (interface\<id>.json)
$PHONE_MIRROR_UI_AGE_S = 10         # pedido do celular mais velho que isto é descartado
$PHONE_QUEUE_TEXT_MAX  = 2000       # tamanho máximo de um prompt da fila vindo do celular (no PC vale 8000)

$script:phoneMirrorOn      = $false                                                # ajuste ligado e pastas seguras (o tee do Send-ToUi só olha isto)
$script:phoneMirrorLive    = $false                                                # a ponte renovou espelho.ativo há pouco
$script:phoneMirrorEpoch   = ''                                                    # época do espelho.ativo que o host já atendeu
$script:phoneMirrorReset   = $false                                                # época nova: o próximo lote leva o cache todo
$script:phoneMirrorSeq     = 0
$script:phoneMirrorChecked = [DateTime]::MinValue
$script:phoneMirrorCache   = New-Object System.Collections.Specialized.OrderedDictionary   # chave -> JSON (tipo; imagem: image:<chave>)
$script:phoneMirrorPending = New-Object System.Collections.Specialized.OrderedDictionary
$script:phoneMirrorWatch   = $null                                                 # Notch2.FolderWatch de interface\
$script:phoneMirrorLeaseWatch = $null                                              # Notch2.FolderWatch do espelho.ativo (a ponte renova a cada 10 s): acorda o espelho sem timer de 250 ms rodando à toa
$script:phoneWatchRaw      = @{}                                                   # vigias que o celular segura (lidos do espelho.ativo)
$script:watchUi            = @{}                                                   # vigias que a interface do PC pediu (window.ps1 também zera ao fechar o painel)
$script:phoneHold          = @{}                                                   # vigias do celular que valem agora (espelho vivo, fora do Modo Jogo e da tela cheia)
$script:audioQuiet         = $false                                                # só o celular olha o som: sem medidor de pico (audio.ps1)
$script:watchMode          = @{ deviceWatch = 'off'; audioWatch = 'off'; btWatch = 'off'; dockerWatch = 'off'; printerWatch = 'off' }   # o que está aplicado: off | on | quiet

function Test-PhoneMirrorEnabled {
    $s = $script:notchSettings
    [bool]($s -and $s.celular -and [bool]$s.celular.notchInteiro) -and (Test-PhoneEnabled)
}

# Chamada pelo tee do Send-ToUi / Send-ToUiJson a cada mensagem enviada à interface (com o ajuste ligado)
function Add-PhoneMirror([string]$type, [string]$json, [string]$key) {
    if ($PHONE_MIRROR_TYPES -notcontains $type) { return }
    if ($json.Length -gt $PHONE_MIRROR_MSG_MAX) { return }
    $k = $type
    if ($type -eq 'image') {
        if ($key.StartsWith('app:') -or $key.StartsWith('wallpaper:') -or $key.Length -eq 0) { return }   # ícones de app e o papel de parede do vidro ficam no PC
        $k = 'image:' + $key
    }
    $script:phoneMirrorCache.Remove($k); $script:phoneMirrorCache[$k] = $json
    if ($type -eq 'image') {
        $images = @($script:phoneMirrorCache.Keys | Where-Object { ([string]$_).StartsWith('image:') })
        for ($i = 0; $i -lt $images.Count - $PHONE_MIRROR_IMG_MAX; $i++) { $script:phoneMirrorCache.Remove($images[$i]) }
    }
    if ($script:phoneMirrorLive) { $script:phoneMirrorPending.Remove($k); $script:phoneMirrorPending[$k] = $json }
}

# Lê o marcador da ponte: vivo = renovado há menos de 30 s. Época nova (ou volta de uma pausa) = lote com o cache todo
function Update-PhoneMirrorLease {
    $script:phoneMirrorChecked = [DateTime]::UtcNow
    $live = $false; $epoch = ''; $raw = @{}
    try {
        if ([IO.File]::Exists($PHONE_MIRROR_LEASE) -and (([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($PHONE_MIRROR_LEASE)).TotalSeconds -lt $PHONE_MIRROR_LEASE_S)) {
            $lease = [IO.File]::ReadAllText($PHONE_MIRROR_LEASE) | ConvertFrom-Json
            if ($lease -and [string]$lease.epoch -match '^[0-9a-f]{16}$') {
                $live = $true; $epoch = [string]$lease.epoch
                foreach ($w in @($lease.watches)) { if ($w -is [string] -and $PHONE_WATCH_TYPES -ccontains $w) { $raw[$w] = $true } }   # só os nomes da lista fechada
            }
        }
    } catch { $live = $false; $raw = @{} }
    if ($live -and $epoch -ne $script:phoneMirrorEpoch) { $script:phoneMirrorEpoch = $epoch; $script:phoneMirrorReset = $true }
    if (-not $live) { $script:phoneMirrorEpoch = ''; $script:phoneMirrorPending.Clear() }
    $script:phoneMirrorLive = $live
    $script:phoneWatchRaw = $raw
}

# ---------- vigias: a interface do PC e o celular ----------
# Os vigias (deviceWatch, audioWatch, btWatch, dockerWatch, printerWatch) só leem o PC com alguém olhando. Vale o vigia da interface OU o do celular:
#   ui    = a interface do PC pediu (passa por Resolve-WatchFlag em Invoke-UiMessage)
#   phone = o celular pediu (espelho.ativo › watches), SÓ com o espelho vivo e fora do Modo Jogo e da tela cheia (aí o vigia do celular é ignorado)
# Sem celular segurando nada, o resultado é sempre o que a interface pediu: o comportamento do PC não muda.
# Painel fechado (Set-PanelOpen, em window.ps1) chama Suspend-UiWatches: a interface fica sem vigia de controles e som, e o que o celular segura continua.
function Get-WatchMode([string]$name) {
    if ($script:watchUi[$name]) { return 'on' }
    if ($script:phoneHold[$name] -and -not (Test-ModuleBlocked $name)) { if ($name -eq 'audioWatch') { return 'quiet' }; return 'on' }   # só o celular no som: sem medidor de pico (audioPeaks não vai ao celular)
    return 'off'
}

# Interface do PC (source 'ui') pediu o vigia: guarda e devolve o valor que vale (ui OR celular) para o tratador de sempre usar
function Resolve-WatchFlag([string]$name, [string]$source, [bool]$on) {
    if ($source -eq 'ui') { $script:watchUi[$name] = $on }
    $mode = Get-WatchMode $name
    if ($name -eq 'audioWatch') { $script:audioQuiet = ($mode -eq 'quiet') }
    $script:watchMode[$name] = $mode
    return ($mode -ne 'off')
}

# Painel do PC fechou (Set-PanelOpen em window.ps1): a interface não olha mais os controles nem o som. Para os timers deles, a menos que o celular os segure
function Suspend-UiWatches {
    foreach ($name in 'deviceWatch', 'audioWatch') { [void]$script:watchUi.Remove($name) }
    $device = Get-WatchMode 'deviceWatch'; $audio = Get-WatchMode 'audioWatch'
    $script:watchMode['deviceWatch'] = $device; $script:watchMode['audioWatch'] = $audio
    $script:audioQuiet = ($audio -eq 'quiet')
    if ($device -eq 'off') { $deviceTimer.Stop() }
    if ($audio -eq 'off') { $audioTimer.Stop() } else { Stop-PeakMeter }   # só o celular no som: sem medidor
    Set-MicTest $false
}

function Set-WatchMode([string]$name, [string]$mode) {
    $script:watchMode[$name] = $mode
    $on = ($mode -ne 'off')
    try {
        switch ($name) {
            'deviceWatch'  { Set-DeviceWatch $on }
            'audioWatch'   { $script:audioQuiet = ($mode -eq 'quiet'); Set-AudioWatch $on -NoPeaks:($mode -eq 'quiet') }
            'btWatch'      { Set-BluetoothWatch $on }
            'dockerWatch'  { Set-DockerWatch $on }
            'printerWatch' { Invoke-PrinterAction ([pscustomobject]@{ type = 'printerWatch'; on = $on }) }
        }
    } catch { Write-NotchLog "Celular (vigia $name): $($_.Exception.GetType().Name)" }
}

# Uma vez por segundo (junto da leitura do espelho.ativo): recalcula o que o celular segura e aplica só o que mudou
function Sync-PhoneWatches {
    $allowed = $script:phoneMirrorOn -and $script:phoneMirrorLive -and -not $script:gameOn -and -not $script:fullscreen
    $hold = @{}
    if ($allowed) { foreach ($name in @($script:phoneWatchRaw.Keys)) { $hold[$name] = $true } }
    $script:phoneHold = $hold
    foreach ($name in $PHONE_WATCH_TYPES) {
        $mode = Get-WatchMode $name
        if ($mode -ne [string]$script:watchMode[$name]) { Set-WatchMode $name $mode }
    }
}

# Apaga lote que a ponte não leu em 30 s e pedido do celular parado (arquivo velho)
function Clear-PhoneMirrorOld {
    try {
        foreach ($f in @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR))) { if (([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($f)).TotalSeconds -gt $PHONE_MIRROR_LEASE_S) { [IO.File]::Delete($f) } }
    } catch {}
}

# Grava um lote (JSON montado por concatenação: o texto cru de cada mensagem entra como está)
function Write-PhoneMirrorBatch([string[]]$msgs, [bool]$reset) {
    if ($msgs.Count -eq 0 -and -not $reset) { return }
    $script:phoneMirrorSeq++
    $name = $script:phoneMirrorSeq.ToString('000000000000')
    $text = '{"v":1,"epoch":"' + $script:phoneMirrorEpoch + '","seq":' + $script:phoneMirrorSeq + ',"reset":' + $(if ($reset) { 'true' } else { 'false' }) + ',"msgs":[' + ($msgs -join ',') + ']}'
    $tmp = Join-Path $PHONE_MIRROR_DIR ($name + '.tmp')
    [IO.File]::WriteAllText($tmp, $text, (New-Object Text.UTF8Encoding $false))
    [IO.File]::Move($tmp, (Join-Path $PHONE_MIRROR_DIR ($name + '.json')))
}

# Junta as mensagens pendentes em lotes de até ~900 KB (imagem grande vai sozinha)
function Send-PhoneMirrorBatches($source, [bool]$reset) {
    $group = New-Object System.Collections.Generic.List[string]
    $size = 0
    $first = $true
    foreach ($json in $source) {
        if ($size + $json.Length -gt $PHONE_MIRROR_MSG_MAX -and $group.Count -gt 0) { Write-PhoneMirrorBatch $group.ToArray() ($reset -and $first); $first = $false; $group.Clear(); $size = 0 }
        $group.Add([string]$json); $size += $json.Length
    }
    if ($group.Count -gt 0 -or ($reset -and $first)) { Write-PhoneMirrorBatch $group.ToArray() ($reset -and $first) }
}

# O timer de 250 ms só roda com o marcador vivo (alguém olhando) e fora do sono; sem celular olhando para (a reserva de 30 s e o vigia do marcador religam).
# Tela bloqueada ou apagada (away) não é sono para o espelho: é longe do PC que o celular é usado. Só com o Modo Jogo junto ($script:sleepLight) ele para
function Sync-PhoneMirrorTimer {
    if (-not $script:phoneMirrorOn) { return }
    $level = [string]$script:sleepLevel
    $awake = ($level -eq '') -or ($level -eq 'awake') -or ($level -eq 'away' -and -not $script:sleepLight)
    if ($script:phoneMirrorLive -and $awake) { if (-not $script:phoneMirrorTimer.IsEnabled) { $script:phoneMirrorTimer.Start() } }
    elseif (-not $script:phoneMirrorLive -and $script:phoneMirrorTimer.IsEnabled) { $script:phoneMirrorTimer.Stop() }
}

# Lê o marcador, limpa lote velho, ajusta os vigias do celular e liga ou desliga o timer de 250 ms (vigia de pasta, reserva de 30 s e o próprio tique)
function Update-PhoneMirrorState {
    if (-not $script:phoneMirrorOn) { return }
    try { Update-PhoneMirrorLease; Clear-PhoneMirrorOld; Sync-PhoneWatches; Sync-PhoneMirrorTimer; Sync-PhoneMirrorSleep }
    catch { Write-NotchLog "Celular (espelho): $($_.Exception.GetType().Name)" }
}

# Alguém começou ou parou de olhar: o sono refaz a tabela (com a tela bloqueada, a mídia só roda com o celular olhando; sleep.ps1)
$script:phoneMirrorSeen = $false
function Sync-PhoneMirrorSleep {
    $looking = [bool]($script:phoneMirrorOn -and $script:phoneMirrorLive)
    if ($looking -eq $script:phoneMirrorSeen) { return }
    $script:phoneMirrorSeen = $looking
    if (Get-Command Update-NotchSleep -ErrorAction SilentlyContinue) { Update-NotchSleep }
}

# A cada 250 ms (só com o marcador vivo): confere o marcador (1 vez por segundo) e grava o que mudou
function Invoke-PhoneMirrorTick {
    if (-not $script:phoneMirrorOn) { return }
    try {
        if (([DateTime]::UtcNow - $script:phoneMirrorChecked).TotalMilliseconds -ge 1000) { Update-PhoneMirrorState }
        if (-not $script:phoneMirrorLive) { return }
        if ($script:phoneMirrorReset) {
            $script:phoneMirrorReset = $false
            $script:phoneMirrorPending.Clear()
            # ordem do lote reset: capabilities, notchConfig, imagens, o resto na ordem em que chegou
            $order = @('capabilities', 'notchConfig')
            $all = @($order | Where-Object { $script:phoneMirrorCache.Contains($_) } | ForEach-Object { $script:phoneMirrorCache[$_] })
            $all += @($script:phoneMirrorCache.Keys | Where-Object { ([string]$_).StartsWith('image:') } | ForEach-Object { $script:phoneMirrorCache[$_] })
            $all += @($script:phoneMirrorCache.Keys | Where-Object { $order -notcontains $_ -and -not ([string]$_).StartsWith('image:') } | ForEach-Object { $script:phoneMirrorCache[$_] })
            Send-PhoneMirrorBatches $all $true
            return
        }
        if ($script:phoneMirrorPending.Count -eq 0) { return }
        $items = @($script:phoneMirrorPending.Values)
        $script:phoneMirrorPending.Clear()
        Send-PhoneMirrorBatches $items $false
    } catch { Write-NotchLog "Celular (espelho): $($_.Exception.GetType().Name)" }
}

# ---------- volta: o que o celular fez ----------

# Inteiro de 0 a 100 (volume, brilho) como veio do JSON
function Test-PhonePercent($v) {
    ($v -is [int] -or $v -is [long] -or $v -is [double] -or $v -is [decimal]) -and ([double]$v -eq [math]::Floor([double]$v)) -and [double]$v -ge 0 -and [double]$v -le 100
}

# Valida DE NOVO o pedido e remonta só os campos conhecidos. Devolve a mensagem para o Invoke-UiMessage ou $null (motivo em $script:phoneUiWhy)
# $confirm = a pessoa confirmou no celular (ligar o Modo Jogo e esfriar a impressora só passam assim)
function ConvertTo-PhoneUiMessage($message, [bool]$confirm = $false) {
    $script:phoneUiWhy = ''
    if (-not $message -or -not ($message.PSObject.Properties.Name -contains 'type')) { $script:phoneUiWhy = 'tipo'; return $null }
    $bad = 'campo'
    switch ([string]$message.type) {
        'media' {
            $id = [string]$message.id; $action = [string]$message.action
            if ($id -notmatch '^[\w.:|-]{1,200}$' -or @('playpause', 'next', 'prev') -notcontains $action) { $script:phoneUiWhy = $bad; return $null }
            return @{ type = 'media'; id = $id; action = $action }
        }
        'notchConfig' { return @{ type = 'notchConfig' } }
        'notchConfigPatch' { $patch = ConvertTo-PhoneSettingsPatch $message.patch $confirm; if (-not $patch) { return $null }; return @{ type = 'notchConfigPatch'; patch = $patch } }   # phone-settings.ps1; ajustes pelo celular (nunca no Modo Jogo)
        'volume' { if (-not (Test-PhonePercent $message.value)) { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'volume'; value = [int]$message.value } }
        'brightness' { if (-not (Test-PhonePercent $message.value)) { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'brightness'; value = [int]$message.value } }
        'mute' { if ($message.on -isnot [bool]) { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'mute'; on = [bool]$message.on } }
        'micMute' { if ($message.on -isnot [bool]) { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'micMute'; on = [bool]$message.on } }
        'radio' {
            $kind = [string]$message.kind
            if ($message.on -isnot [bool] -or @('wifi', 'bluetooth') -cnotcontains $kind) { $script:phoneUiWhy = $bad; return $null }
            if ($kind -eq 'wifi' -and -not $message.on) { $script:phoneUiWhy = $bad; return $null }   # desligar o Wi-Fi pelo celular cortaria o caminho de volta
            return @{ type = 'radio'; kind = $kind; on = [bool]$message.on }
        }
        'gameMode' {
            if ($message.on -isnot [bool]) { $script:phoneUiWhy = $bad; return $null }
            if ($message.on -and -not $confirm) { $script:phoneUiWhy = 'confirmacao'; return $null }   # ligar fecha apps do PC: só com a confirmação do celular
            return @{ type = 'gameMode'; on = [bool]$message.on }
        }
        'avell' { $mode = [string]$message.mode; if (@('Office', 'Balance', 'Turbo') -cnotcontains $mode) { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'avell'; mode = $mode } }
        'powerMode' { $mode = [string]$message.mode; if (@('efficiency', 'balanced', 'performance') -cnotcontains $mode) { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'powerMode'; mode = $mode } }
        'launch' { if ([string]$message.target -cne 'lock') { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'launch'; target = 'lock' } }   # só bloquear a tela
        'audioDefault' { $id = [string]$message.id; if ($id -notmatch '^[\w{}.:|-]{1,200}$') { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'audioDefault'; id = $id } }
        'audioApp' {
            $props = @($message.PSObject.Properties.Name)
            $pid2 = $message.pid
            if (-not ($pid2 -is [int] -or $pid2 -is [long]) -or $pid2 -lt 0 -or $pid2 -gt 4194304) { $script:phoneUiWhy = $bad; return $null }
            $out = @{ type = 'audioApp'; pid = [int]$pid2 }
            if ($props -contains 'volume') { if (-not (Test-PhonePercent $message.volume)) { $script:phoneUiWhy = $bad; return $null }; $out.volume = [int]$message.volume }
            if ($props -contains 'muted') { if ($message.muted -isnot [bool]) { $script:phoneUiWhy = $bad; return $null }; $out.muted = [bool]$message.muted }
            if (-not ($out.ContainsKey('volume') -or $out.ContainsKey('muted'))) { $script:phoneUiWhy = $bad; return $null }
            return $out
        }
        'btLink' {
            $id = [string]$message.id
            if ($id -notmatch '^bt:[\w:.-]{1,60}$' -or $message.on -isnot [bool]) { $script:phoneUiWhy = $bad; return $null }
            return @{ type = 'btLink'; id = $id; on = [bool]$message.on }
        }
        'battery' { return @{ type = 'battery' } }
        'dockerCheck' { return @{ type = 'dockerCheck' } }
        'dockerAction' {
            $id = [string]$message.id; $action = [string]$message.action
            if ($id -cnotmatch '^[0-9a-f]{12,64}$' -or @('start', 'stop', 'restart') -cnotcontains $action) { $script:phoneUiWhy = $bad; return $null }
            return @{ type = 'dockerAction'; id = $id; action = $action }
        }
        'dockerProject' {
            $project = [string]$message.project; $action = [string]$message.action
            if ($project -notmatch '^[\w.-]{1,64}$' -or @('start', 'stop', 'restart') -cnotcontains $action) { $script:phoneUiWhy = $bad; return $null }
            return @{ type = 'dockerProject'; project = $project; action = $action }
        }
        'printerAction' {
            $action = [string]$message.action
            if ($action -ceq 'refresh') { return @{ type = 'printerAction'; action = 'refresh' } }
            if ($action -ceq 'cool') {
                if (-not $confirm) { $script:phoneUiWhy = 'confirmacao'; return $null }   # esfriar: só com a confirmação do celular (o host ainda recusa imprimindo)
                return @{ type = 'printerAction'; action = 'cool'; confirm = $true }
            }
            $script:phoneUiWhy = $bad; return $null
        }
        # fila de prompts: só mexe no fila.json (nada de janela, foco ou área de transferência). \z e não $: no .NET o $ aceita um \n no fim
        'queue' { return @{ type = 'queue' } }
        'queueAdd' {
            if ($message.text -isnot [string] -or $message.session -isnot [string]) { $script:phoneUiWhy = $bad; return $null }
            $text = [string]$message.text; $session = [string]$message.session
            if ($text.Length -gt $PHONE_QUEUE_TEXT_MAX -or $text.Trim().Length -eq 0 -or $text -match '[\x00-\x08\x0B-\x1F\x7F]' -or $session -cnotmatch '^[A-Za-z0-9_-]{0,64}\z') { $script:phoneUiWhy = $bad; return $null }
            return @{ type = 'queueAdd'; text = $text; session = $session }
        }
        'queueRemove' { if ($message.id -isnot [string] -or $message.id -cnotmatch '^[A-Za-z0-9_-]{1,64}\z') { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'queueRemove'; id = [string]$message.id } }
        'queueUp' { if ($message.id -isnot [string] -or $message.id -cnotmatch '^[A-Za-z0-9_-]{1,64}\z') { $script:phoneUiWhy = $bad; return $null }; return @{ type = 'queueUp'; id = [string]$message.id } }
        'queueTarget' {
            if ($message.id -isnot [string] -or $message.session -isnot [string]) { $script:phoneUiWhy = $bad; return $null }
            if ($message.id -cnotmatch '^[A-Za-z0-9_-]{1,64}\z' -or $message.session -cnotmatch '^[A-Za-z0-9_-]{0,64}\z') { $script:phoneUiWhy = $bad; return $null }
            return @{ type = 'queueTarget'; id = [string]$message.id; session = [string]$message.session }
        }
        default { $script:phoneUiWhy = 'tipo'; return $null }
    }
}

# Tipos que continuam valendo no Modo Jogo e na tela cheia (o resto o host recusa: o celular não mexe no PC de quem está jogando). Mesma lista da ponte (relay.js)
function Test-PhoneUiLight($msg) {
    switch ([string]$msg.type) {
        { $_ -in 'media', 'notchConfig', 'volume', 'mute', 'micMute', 'queue', 'queueAdd', 'queueRemove', 'queueUp', 'queueTarget' } { return $true }
        'gameMode' { return (-not [bool]$msg.on) }
        default { return $false }
    }
}

function Invoke-PhoneUiPass {
    if (-not $script:phoneMirrorOn) { return }
    try {
        $files = @([IO.Directory]::GetFiles($PHONE_INTERFACE, '*.json') | Sort-Object | Select-Object -First 20)
        foreach ($file in $files) {
            $age = ([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($file)).TotalSeconds
            $size = 0; try { $size = ([IO.FileInfo]$file).Length } catch {}
            $attrs = 0; try { $attrs = [int][IO.File]::GetAttributes($file) } catch {}
            $text = $null
            if ($size -le $PHONE_MIRROR_UI_MAX -and $age -le $PHONE_MIRROR_UI_AGE_S -and -not ($attrs -band [int][IO.FileAttributes]::ReparsePoint)) { try { $text = [IO.File]::ReadAllText($file) } catch {} }
            try { [IO.File]::Delete($file) } catch {}
            if ($null -eq $text) { Write-NotchLog 'Celular (notch): pedido recusado (velho, grande ou link)'; continue }
            $req = $null; try { $req = $text | ConvertFrom-Json } catch {}
            if (-not $req -or [int]$req.v -ne 1 -or -not $req.message) { Write-NotchLog 'Celular (notch): pedido recusado (formato)'; continue }
            $msg = ConvertTo-PhoneUiMessage $req.message ($req.confirm -is [bool] -and $req.confirm)
            if (-not $msg) { $what = ([string]$req.message.type) -replace '[^\w]', ''; Write-NotchLog "Celular (notch): $what recusado ($script:phoneUiWhy)"; continue }
            # Modo Jogo ou tela cheia: só o que é leve (mídia, volume, mudo, microfone, desligar o Modo Jogo); o resto o host recusa mesmo que a ponte tenha deixado passar
            if (($script:gameOn -or $script:fullscreen) -and -not (Test-PhoneUiLight $msg)) { Write-NotchLog "Celular (notch): $([string]$msg.type) recusado (jogo)"; continue }
            if ([string]$msg.type -ceq 'notchConfigPatch') { Merge-PhoneSettings $msg.patch; continue }   # ajustes do notch: junta em cima do salvo, não passa pelo Invoke-UiMessage (phone-settings.ps1)
            Invoke-UiMessage ($msg | ConvertTo-Json -Compress)
        }
    } catch { Write-NotchLog "Celular (notch): $($_.Exception.GetType().Name)" }
}

# ---------- liga e desliga ----------

function Sync-PhoneMirror {
    $want = Test-PhoneMirrorEnabled
    if ($want -and -not $script:phoneMirrorOn) {
        try {
            [void][IO.Directory]::CreateDirectory($PHONE_MIRROR_DIR); [void][IO.Directory]::CreateDirectory($PHONE_INTERFACE)
            if (Get-Command Test-ApiFolders -ErrorAction SilentlyContinue) {
                $problem = Test-ApiFolders @($PHONE_MIRROR_DIR, $PHONE_INTERFACE)   # mesma regra da API local: só o usuário escreve
                if ($problem) { Write-NotchLog "Celular (notch): espelho desligado, a pasta não é segura ($problem)"; return }
            }
            foreach ($f in @([IO.Directory]::GetFiles($PHONE_INTERFACE))) { try { [IO.File]::Delete($f) } catch {} }
            foreach ($f in @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR))) { try { [IO.File]::Delete($f) } catch {} }
            $script:phoneMirrorWatch = New-Object Notch2.FolderWatch($PHONE_INTERFACE, '*.json', $false, $win.Dispatcher, [Action]{ Invoke-PhoneUiPass })
            [IO.File]::WriteAllText($PHONE_MIRROR_ON, '')
            $script:phoneMirrorOn = $true
            # sem celular olhando não há timer de 250 ms: o vigia do marcador e a reserva de 30 s ligam quando ele aparecer
            if ($win -and ('Notch2.FolderWatch' -as [type])) {
                try { $script:phoneMirrorLeaseWatch = New-Object Notch2.FolderWatch($PHONE_DIR, 'espelho.ativo', $false, $win.Dispatcher, [Action]{ Update-PhoneMirrorState }) } catch { Write-NotchLog "Celular (vigia do espelho): $($_.Exception.GetType().Name)" }
            }
            $script:phoneMirrorIdleTimer.Start()
            Update-PhoneMirrorState   # a ponte já pode estar com alguém olhando
            Write-NotchLog 'Celular (notch): espelho ligado'
            # a interface já mandou isto antes do ajuste: manda de novo para o cache do espelho
            if ($script:uiReady) { Send-Capabilities; Send-NotchSettings; Update-Claude -Force; Reset-MediaCache; Update-Media; Update-Usage -Force; Update-Agents -Force; Send-PromptQueue; Send-ToUi @{ type = 'game'; on = [bool]$script:gameOn }; Send-DockerInstalled; Send-Battery }
        } catch { Write-NotchLog "Celular (notch): espelho não ligou ($($_.Exception.GetType().Name))" }
    } elseif (-not $want -and ($script:phoneMirrorOn -or [IO.File]::Exists($PHONE_MIRROR_ON))) {
        Stop-PhoneMirror
    }
}

function Stop-PhoneMirror {
    $was = $script:phoneMirrorOn
    $script:phoneMirrorOn = $false; $script:phoneMirrorLive = $false; $script:phoneMirrorEpoch = ''
    try { Sync-PhoneMirrorSleep } catch {}
    try { $script:phoneMirrorTimer.Stop() } catch {}
    try { $script:phoneMirrorIdleTimer.Stop() } catch {}
    if ($script:phoneMirrorWatch) { try { $script:phoneMirrorWatch.Dispose() } catch {}; $script:phoneMirrorWatch = $null }
    if ($script:phoneMirrorLeaseWatch) { try { $script:phoneMirrorLeaseWatch.Dispose() } catch {}; $script:phoneMirrorLeaseWatch = $null }
    $script:phoneMirrorCache.Clear(); $script:phoneMirrorPending.Clear()
    $script:phoneWatchRaw = @{}
    try { Sync-PhoneWatches } catch {}   # solta os vigias que só o celular segurava
    try { [IO.File]::Delete($PHONE_MIRROR_ON) } catch {}
    try { [IO.File]::Delete($PHONE_MIRROR_LEASE) } catch {}
    foreach ($dir in @($PHONE_MIRROR_DIR, $PHONE_INTERFACE)) { try { if ([IO.Directory]::Exists($dir)) { foreach ($f in @([IO.Directory]::GetFiles($dir))) { [IO.File]::Delete($f) } } } catch {} }
    if ($was) { Write-NotchLog 'Celular (notch): espelho desligado' }
}

$script:phoneMirrorTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:phoneMirrorTimer.Interval = [TimeSpan]::FromMilliseconds(250)
$script:phoneMirrorTimer.Add_Tick({ Invoke-PhoneMirrorTick })
# Reserva: com o espelho ligado e ninguém olhando, só confere o marcador de tempos em tempos (um stat; nada de 4 Hz)
$script:phoneMirrorIdleTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:phoneMirrorIdleTimer.Interval = [TimeSpan]::FromSeconds($PHONE_MIRROR_IDLE_S)
$script:phoneMirrorIdleTimer.Add_Tick({ if (-not $script:phoneMirrorTimer.IsEnabled) { Update-PhoneMirrorState } })
