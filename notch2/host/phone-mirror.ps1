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
$PHONE_MIRROR_TYPES = @('capabilities', 'notchConfig', 'claude', 'media', 'image', 'usage', 'agents', 'game')
$PHONE_MIRROR_MSG_MAX  = 900000     # mensagem maior que isto fica fora do espelho (o lote tem 1 MB)
$PHONE_MIRROR_IMG_MAX  = 32         # imagens guardadas (as mais antigas saem)
$PHONE_MIRROR_LEASE_S  = 30         # espelho.ativo mais velho que isto = ninguém olhando
$PHONE_MIRROR_UI_MAX   = 16384      # tamanho máximo de um pedido do celular (interface\<id>.json)
$PHONE_MIRROR_UI_AGE_S = 10         # pedido do celular mais velho que isto é descartado

$script:phoneMirrorOn      = $false                                                # ajuste ligado e pastas seguras (o tee do Send-ToUi só olha isto)
$script:phoneMirrorLive    = $false                                                # a ponte renovou espelho.ativo há pouco
$script:phoneMirrorEpoch   = ''                                                    # época do espelho.ativo que o host já atendeu
$script:phoneMirrorReset   = $false                                                # época nova: o próximo lote leva o cache todo
$script:phoneMirrorSeq     = 0
$script:phoneMirrorChecked = [DateTime]::MinValue
$script:phoneMirrorCache   = New-Object System.Collections.Specialized.OrderedDictionary   # chave -> JSON (tipo; imagem: image:<chave>)
$script:phoneMirrorPending = New-Object System.Collections.Specialized.OrderedDictionary
$script:phoneMirrorWatch   = $null                                                 # Notch2.FolderWatch de interface\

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
        if ($key.StartsWith('app:') -or $key.Length -eq 0) { return }   # ícones de app ficam no PC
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
    $live = $false; $epoch = ''
    try {
        if ([IO.File]::Exists($PHONE_MIRROR_LEASE) -and (([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($PHONE_MIRROR_LEASE)).TotalSeconds -lt $PHONE_MIRROR_LEASE_S)) {
            $lease = [IO.File]::ReadAllText($PHONE_MIRROR_LEASE) | ConvertFrom-Json
            if ($lease -and [string]$lease.epoch -match '^[0-9a-f]{16}$') { $live = $true; $epoch = [string]$lease.epoch }
        }
    } catch { $live = $false }
    if ($live -and $epoch -ne $script:phoneMirrorEpoch) { $script:phoneMirrorEpoch = $epoch; $script:phoneMirrorReset = $true }
    if (-not $live) { $script:phoneMirrorEpoch = ''; $script:phoneMirrorPending.Clear() }
    $script:phoneMirrorLive = $live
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

# A cada 250 ms: confere o marcador (1 vez por segundo) e grava o que mudou
function Invoke-PhoneMirrorTick {
    if (-not $script:phoneMirrorOn) { return }
    try {
        if (([DateTime]::UtcNow - $script:phoneMirrorChecked).TotalMilliseconds -ge 1000) { Update-PhoneMirrorLease; Clear-PhoneMirrorOld }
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

# Valida DE NOVO o pedido e remonta só os campos conhecidos. Devolve a mensagem para o Invoke-UiMessage ou $null (motivo em $script:phoneUiWhy)
function ConvertTo-PhoneUiMessage($message) {
    $script:phoneUiWhy = ''
    if (-not $message -or -not ($message.PSObject.Properties.Name -contains 'type')) { $script:phoneUiWhy = 'tipo'; return $null }
    switch ([string]$message.type) {
        'media' {
            $id = [string]$message.id; $action = [string]$message.action
            if ($id -notmatch '^[\w.:|-]{1,200}$' -or @('playpause', 'next', 'prev') -notcontains $action) { $script:phoneUiWhy = 'campo'; return $null }
            return @{ type = 'media'; id = $id; action = $action }
        }
        'notchConfig' { return @{ type = 'notchConfig' } }
        default { $script:phoneUiWhy = 'tipo'; return $null }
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
            $msg = ConvertTo-PhoneUiMessage $req.message
            if (-not $msg) { $what = ([string]$req.message.type) -replace '[^\w]', ''; Write-NotchLog "Celular (notch): $what recusado ($script:phoneUiWhy)"; continue }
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
            $script:phoneMirrorTimer.Start()
            Write-NotchLog 'Celular (notch): espelho ligado'
            # a interface já mandou isto antes do ajuste: manda de novo para o cache do espelho
            if ($script:uiReady) { Send-Capabilities; Send-NotchSettings; Update-Claude -Force; Reset-MediaCache; Update-Media; Update-Usage -Force; Update-Agents -Force; Send-ToUi @{ type = 'game'; on = [bool]$script:gameOn } }
        } catch { Write-NotchLog "Celular (notch): espelho não ligou ($($_.Exception.GetType().Name))" }
    } elseif (-not $want -and ($script:phoneMirrorOn -or [IO.File]::Exists($PHONE_MIRROR_ON))) {
        Stop-PhoneMirror
    }
}

function Stop-PhoneMirror {
    $was = $script:phoneMirrorOn
    $script:phoneMirrorOn = $false; $script:phoneMirrorLive = $false; $script:phoneMirrorEpoch = ''
    try { $script:phoneMirrorTimer.Stop() } catch {}
    if ($script:phoneMirrorWatch) { try { $script:phoneMirrorWatch.Dispose() } catch {}; $script:phoneMirrorWatch = $null }
    $script:phoneMirrorCache.Clear(); $script:phoneMirrorPending.Clear()
    try { [IO.File]::Delete($PHONE_MIRROR_ON) } catch {}
    try { [IO.File]::Delete($PHONE_MIRROR_LEASE) } catch {}
    foreach ($dir in @($PHONE_MIRROR_DIR, $PHONE_INTERFACE)) { try { if ([IO.Directory]::Exists($dir)) { foreach ($f in @([IO.Directory]::GetFiles($dir))) { [IO.File]::Delete($f) } } } catch {} }
    if ($was) { Write-NotchLog 'Celular (notch): espelho desligado' }
}

$script:phoneMirrorTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:phoneMirrorTimer.Interval = [TimeSpan]::FromMilliseconds(250)
$script:phoneMirrorTimer.Add_Tick({ Invoke-PhoneMirrorTick })
