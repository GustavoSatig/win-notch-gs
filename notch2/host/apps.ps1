# Usa:       Send-ToUi, Send-Image e Set-KeyboardMode (window.ps1); $script:imageCache (media.ps1); Notch2.Native; Write-NotchLog e $DATA (notch2.ps1); apps.cs
# Expõe:     Update-StartApps, Get-AppIconKey, Get-PinnedApps, Move-PinnedApp, Get-ExeName, Set-AppsWatch, Invoke-AppsAction, $APPS_MAX_PINNED (o dock.ps1 regrava com 24 depois), $appsTimer
# Mensagens: appsWatch, appIcons, appLaunch, windowFocus, appPin, appPinMove (interna: só o dock.ps1 manda, com o dockPinMove)
# ---------- APPS ----------
# Aba Apps: apps fixados, janelas abertas (clique traz para frente) e busca nos apps do Menu Iniciar.
# Abre só apps da lista do Iniciar (shell:AppsFolder) e foca só janelas da lista enviada; fixados ficam no LOCALAPPDATA
if ($script:csBundled -notcontains 'apps.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'apps.cs'))) } catch { Write-NotchLog "Apps (compilar): $_" } }
$APPS_FILE       = Join-Path $DATA 'apps.json'   # fixados: [ { id, name } ]
$APPS_MAX_PINNED = 16                            # fixados no máximo
$APPS_LIST_MIN   = 10                            # minutos que a lista do Iniciar vale antes de ler de novo
$APPS_SETTLE_S   = 20, 40, 60, 120               # segundos entre as releituras da abertura (logo após o login o Windows entrega a lista vazia ou pela metade)
$APP_ICON_PX     = 64                            # tamanho dos ícones em pixels

$script:startApps     = @()   # [ @{ id; name } ] do Get-StartApps
$script:startAppIds   = @{}   # id -> nome
$script:startAppsAt   = [datetime]::MinValue
$script:appsWatching  = $false   # aba Apps aberta: lista nova vai para a tela na hora
$script:appsEmptyLogged = $false   # já avisou no log que a lista veio vazia
$script:appsSettle    = @{ step = 0; same = 0; count = 0 }   # releituras da abertura: quantas já foram, quantas seguidas vieram iguais e o total da última
$script:iconSources   = @{}   # chave do ícone -> nome que o Windows entende (shell:AppsFolder\... ou .exe)
$script:windowIds     = @{}   # janelas da última lista (só elas podem ser focadas)
$script:windowsSig    = ''
$script:exeNames      = @{}   # .exe -> nome do app (descrição do arquivo)

# Apps do Menu Iniciar (os da Store também); ~0,5 s, então fica guardada por alguns minutos.
# Lista vazia nunca é guardada: fica a anterior e a próxima chamada lê de novo
function Update-StartApps([switch]$Force) {
    if (-not $Force -and ((Get-Date) - $script:startAppsAt).TotalMinutes -lt $APPS_LIST_MIN) { return }
    try {
        $list = @(Get-StartApps | Where-Object { $_.AppID -and $_.Name } | ForEach-Object { @{ id = [string]$_.AppID; name = [string]$_.Name } })
        if (-not $list.Count) {
            if (-not $script:appsEmptyLogged) { $script:appsEmptyLogged = $true; Write-NotchLog 'Apps: o Windows devolveu o Menu Iniciar vazio; tento de novo' }   # uma linha só, não uma por tentativa
            return
        }
        $script:startApps = $list
        $script:startAppIds = @{}
        foreach ($a in $script:startApps) { $script:startAppIds[$a.id] = $a.name }
        $script:startAppsAt = Get-Date
    } catch { Write-NotchLog "Apps: não deu para ler o Menu Iniciar ($_)" }
}

# Chave do ícone de um app do Iniciar ou de um .exe (a interface pede os que vai mostrar)
function Get-AppIconKey([string]$parsing) {
    $key = "app:$parsing"
    $script:iconSources[$key] = $parsing
    $key
}

# Manda os ícones pedidos (só chaves conhecidas; uma vez cada)
function Send-AppIcons($keys) {
    foreach ($key in @($keys)) {
        $key = [string]$key
        if (-not $script:iconSources.ContainsKey($key) -or $script:imageCache.ContainsKey($key)) { continue }
        $ok = $false
        try {
            $w = 0; $h = 0
            $px = [Notch2.Apps.Icons]::Pixels($script:iconSources[$key], $APP_ICON_PX, [ref]$w, [ref]$h)
            if ($px) {
                $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32, $null, $px, $w * 4)
                $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
                $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bmp))
                $mem = New-Object System.IO.MemoryStream
                $enc.Save($mem)
                Send-Image $key $mem.ToArray()
                $ok = $true
            }
        } catch { Write-NotchLog "Apps (ícone): $_" }
        $script:imageCache[$key] = $ok
    }
}

function Get-PinnedApps {
    try {
        if (Test-Path $APPS_FILE) {
            $data = Get-Content $APPS_FILE -Raw -Encoding UTF8 | ConvertFrom-Json   # na variável: o PowerShell 5.1 não desmonta o array no pipe
            return @($data | Where-Object { $_.id })
        }
    } catch {}
    @()
}

function Save-PinnedApps($pinned) {
    $null = New-Item -ItemType Directory -Force -Path $DATA
    [IO.File]::WriteAllText($APPS_FILE, (ConvertTo-Json @($pinned) -Compress), (New-Object Text.UTF8Encoding $false))
}

# Muda a ordem dos fixados: o app $id vai para antes do app $beforeId ('' = vai para o fim). Pura: recebe a lista de apps.json e devolve a lista nova,
# ou $null quando nada muda (id ou destino fora da lista, destino igual ao próprio app, já estava nessa posição). Nunca cria nem tira fixado
function Move-PinnedApp($pinned, [string]$id, [string]$beforeId) {
    $items = @($pinned)
    $ids = @($items | ForEach-Object { [string]$_.id })
    $from = -1; $target = -1
    for ($i = 0; $i -lt $ids.Count; $i++) {
        if ($from -lt 0 -and $ids[$i] -ceq $id) { $from = $i }
        if ($target -lt 0 -and $beforeId -and $ids[$i] -ceq $beforeId) { $target = $i }
    }
    if ($from -lt 0 -or $target -eq $from) { return $null }
    if ($beforeId -and $target -lt 0) { return $null }
    $rest = New-Object System.Collections.Generic.List[object]
    for ($i = 0; $i -lt $items.Count; $i++) { if ($i -ne $from) { $rest.Add($items[$i]) } }
    $at = $(if ($beforeId) { $target - $(if ($target -gt $from) { 1 } else { 0 }) } else { $rest.Count })   # posição do destino depois de tirar o app
    $rest.Insert($at, $items[$from])
    if ($at -eq $from) { return $null }
    return , $rest.ToArray()
}

# Uma releitura da abertura. Devolve os segundos até a próxima, ou 0 quando acabou: duas leituras seguidas iguais, ou todas feitas.
# Vazia até o fim: continua no último intervalo. Em jogo ou tela cheia não lê, só espera
function Step-AppsSettle {
    $s = $script:appsSettle
    $last = $APPS_SETTLE_S[$APPS_SETTLE_S.Count - 1]
    if ($script:gameOn -or $script:fullscreen) { return $last }
    Update-StartApps -Force
    $count = $script:startApps.Count
    $s.step++
    if ($count -and $count -eq $s.count) { $s.same++ } else {
        $s.same = 0
        if ($count) { Write-NotchLog "Apps: $count no Menu Iniciar" }
        if ($count -and $script:appsWatching) { Send-AppList }
    }
    $s.count = $count
    if ($count -and ($s.same -ge 2 -or $s.step -ge $APPS_SETTLE_S.Count)) { return 0 }
    $APPS_SETTLE_S[[math]::Min($s.step, $APPS_SETTLE_S.Count - 1)]
}

function Send-AppList {
    $apps = @(foreach ($a in $script:startApps) { @{ id = $a.id; name = $a.name; icon = (Get-AppIconKey "shell:AppsFolder\$($a.id)") } })
    $pinned = @(foreach ($p in Get-PinnedApps) {
        @{ id = [string]$p.id; name = [string]$p.name; icon = (Get-AppIconKey "shell:AppsFolder\$($p.id)"); missing = -not $script:startAppIds.ContainsKey([string]$p.id) }
    })
    Send-ToUi @{ type = 'appList'; apps = $apps; pinned = $pinned }
}

# Nome do app de uma janela: a descrição do .exe (ex.: "Visual Studio Code"); sem descrição, o nome do arquivo
function Get-ExeName([string]$path) {
    if (-not $path) { return '' }
    if (-not $script:exeNames.ContainsKey($path)) {
        $name = try { [Diagnostics.FileVersionInfo]::GetVersionInfo($path).FileDescription } catch { $null }
        if (-not $name) { $name = [IO.Path]::GetFileNameWithoutExtension($path) }
        $name = "$name" -replace ' (Internet Browser|Host)$', ''   # "Opera GX Internet Browser" -> "Opera GX"
        $script:exeNames[$path] = "$name".Trim()
    }
    $script:exeNames[$path]
}

# Janelas abertas (mais recente primeiro); só manda quando muda
function Send-Windows([switch]$Force) {
    $list = try { [Notch2.Apps.Windows]::List($PID) } catch { @() }
    $windows = @(foreach ($w in $list) {
        $app = Get-ExeName $w.Path
        $source = $w.Path
        # Apps da Store rodam dentro do ApplicationFrameHost: acha o app do Iniciar pelo título da janela
        if ($w.Path -match '\\ApplicationFrameHost\.exe$') {
            $match = $script:startApps | Where-Object { $w.Title -eq $_.name -or $w.Title.EndsWith("- $($_.name)") } | Sort-Object { $_.name.Length } -Descending | Select-Object -First 1
            if ($match) { $app = $match.name; $source = "shell:AppsFolder\$($match.id)" }
        }
        @{ id = [string]$w.Handle; title = $w.Title; app = $app; icon = $(if ($source) { Get-AppIconKey $source } else { $null }) }
    })
    $sig = ($windows | ForEach-Object { "$($_.id)|$($_.title)" }) -join "`n"
    if (-not $Force -and $sig -eq $script:windowsSig) { return }
    $script:windowsSig = $sig
    $script:windowIds = @{}
    foreach ($w in $windows) { $script:windowIds[$w.id] = $true }
    Send-ToUi @{ type = 'windows'; windows = $windows }
}

$appsTimer = New-Object System.Windows.Threading.DispatcherTimer
$appsTimer.Interval = [TimeSpan]::FromSeconds(1.5)
$appsTimer.Add_Tick({
    if (-not $script:startApps.Count) { Update-StartApps; if ($script:startApps.Count) { Send-AppList } }   # aba aberta e ainda sem lista: tenta até vir
    Send-Windows
})

# Releituras da abertura ($APPS_SETTLE_S)
$appsSettleTimer = New-Object System.Windows.Threading.DispatcherTimer
$appsSettleTimer.Interval = [TimeSpan]::FromSeconds($APPS_SETTLE_S[0])
$appsSettleTimer.Add_Tick({
    $next = try { Step-AppsSettle } catch { Write-NotchLog "Apps (releitura): $_"; 0 }
    if ($next -gt 0) { $appsSettleTimer.Interval = [TimeSpan]::FromSeconds($next) } else { $appsSettleTimer.Stop() }
})
$appsSettleTimer.Start()

# Aba Apps aberta: lista do Iniciar, fixados e janelas; fechada: para de ler
function Set-AppsWatch([bool]$on) {
    $script:appsWatching = $on
    if ($on) { Update-StartApps; Send-AppList; Send-Windows -Force; $appsTimer.Start() }
    else { $appsTimer.Stop() }
}

function Invoke-AppsAction($msg) {
    switch ($msg.type) {
        'appIcons' { Send-AppIcons $msg.keys }
        'appLaunch' {
            $id = [string]$msg.id
            if (-not $script:startAppIds.ContainsKey($id)) { Write-NotchLog 'Apps: app fora da lista do Iniciar'; return }
            Set-KeyboardMode $false -NoRestore
            try { Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$id`"" } catch { Write-NotchLog "Apps: não abriu $($script:startAppIds[$id]) ($_)" }
        }
        'windowFocus' {
            $id = [string]$msg.id
            if (-not $script:windowIds.ContainsKey($id)) { return }
            Set-KeyboardMode $false -NoRestore
            [void][Notch2.Native]::FocusWindow([IntPtr][long]$id)
        }
        'appPin' {
            $id = [string]$msg.id
            $pinned = @(Get-PinnedApps | Where-Object { [string]$_.id -ne $id })
            if ($msg.on) {
                if (-not $script:startAppIds.ContainsKey($id) -or $pinned.Count -ge $APPS_MAX_PINNED) { Send-AppList; return }
                $pinned += [pscustomobject]@{ id = $id; name = $script:startAppIds[$id] }
            }
            Save-PinnedApps $pinned
            Send-AppList
        }
        'appPinMove' {
            # Vem do dock (dockPinMove): só reordena fixados que já estão no apps.json
            $moved = Move-PinnedApp @(Get-PinnedApps) ([string]$msg.id) ([string]$msg.before)
            if ($null -ne $moved) { Save-PinnedApps $moved }
            Send-AppList
        }
    }
}
