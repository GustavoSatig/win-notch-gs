# ---------- RECENTES DO DOCK (jump list) ----------
# No menu do botão direito de um app do dock, a seção "Recentes": até 5 itens (nome e ícone) da jump list do Windows, e o clique abre o item com o app.
# - A lista vem do Windows (IApplicationDocumentLists, jumplist.cs) numa thread própria; o menu não espera: a seção chega quando a leitura termina.
#   Passou de $JUMP_TIMEOUT_MS, em Modo Jogo, em tela cheia ou com erro: a lista vai vazia (items: []).
# - Cada app tem até 4 AppIDs candidatos (Resolve-JumpAppIds); vale o primeiro que devolve itens. Fica guardado por app: o que funcionou, 10 min; "nenhum", 20 s.
# - Ícones por tipo (extensão, pasta, item), nunca por arquivo: lidos à parte (a primeira vez de cada tipo pode levar mais de 1 s), uma imagem por tipo,
#   chave "app:jump:<tipo>" (o prefixo app: cai no mesmo guardião de ícones da interface).
# - Privacidade: nomes de arquivo só existem na memória, para a tela. Nada vai para log, disco ou cache. O log só tem erros genéricos (hr ou código).
#   Em memória: o AppID que funcionou por app e a última lista (id opaco -> item, só para abrir).
# - A interface nunca manda caminho: só a chave do app (a do último "dock") e o id da última lista.
# Mensagens da interface: dockJump (key) | dockJumpOpen (key, id)
# Mensagens para a interface: dockJumpList (key, items: { id, name, icon }[]), image (key app:jump:<tipo>)
# Usa:   Write-NotchLog, Send-ToUi, Send-Image, Set-KeyboardMode, Test-DockMode, $script:imageCache (media.ps1), $script:gameOn, $script:fullscreen,
#        $script:dockApps, $script:dockIndex, $script:dockAumids, $script:dockTargets, Find-DockApp, Get-DockStartIndex (dock.ps1)
# Expõe: Resolve-JumpAppIds, Get-JumpStoreAumid, Test-JumpAllowed, Get-JumpIconType, Request-DockJump, Open-DockJump, Invoke-DockJumpAction, tipo Notch2.JumpList.Reader
if ($script:csBundled -notcontains 'jumplist.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'jumplist.cs'))) } catch { Write-NotchLog "Recentes (compilar): $_" } }

$JUMP_MAX         = 5      # itens por app
$JUMP_TIMEOUT_MS  = 1500   # passou disso, a lista vai vazia
$JUMP_CANDIDATES  = 4      # AppIDs tentados por app
$JUMP_ID_TTL_S    = 600    # o AppID que funcionou vale 10 min
$JUMP_NONE_TTL_S  = 20     # app sem lista (ou com a lista vazia): não procura de novo por isso
$JUMP_LAST_TTL_S  = 600    # a última lista só deixa abrir item por isso
$JUMP_ICON_PREFIX = 'app:jump:'   # chave do ícone de um tipo

$script:jumpGen      = 0                   # número do pedido mais novo (resposta de pedido velho é descartada)
$script:jumpJob      = $null               # leitura em andamento: @{ gen; key; ctx; task }
$script:jumpLast     = $null               # a última lista mandada: @{ key; at; ctx; items = id -> JumpItem }
$script:jumpApps     = @{}                 # chave do app -> @{ appId; none; at; ttl; logged }
$script:jumpIconJobs = New-Object System.Collections.Generic.List[object]   # leituras de ícone em andamento: @{ types; task }
$script:jumpIconWait = @{}                 # tipo -> $true enquanto o ícone dele está sendo lido
$script:jumpOpenJobs = New-Object System.Collections.Generic.List[object]   # aberturas em andamento (só para logar o código de erro)

# ---------- Regras puras (recebem os dados e devolvem o resultado) ----------

# AppIDs candidatos de um app do dock: até $max, sem repetir (sem diferenciar maiúsculas), nesta ordem:
#   1. a chave aumid:X -> X
#   2. o AUMID das janelas do app (pega o AUMID explícito do Opera e de outros apps do Chromium)
#   3. o AUMID do app do Iniciar ($aumidOf[$startId])
#   4. o id do Iniciar com "\" ({KNOWNFOLDER}\...\app.exe): o AppID implícito dos apps Win32
#   5. o caminho do .exe da chave exe:X
function Resolve-JumpAppIds([string]$key, [string[]]$windowAumids, [string]$startId, $aumidOf, [int]$max = 4) {
    $raw = New-Object System.Collections.Generic.List[string]
    if ($key -and $key.StartsWith('aumid:', [StringComparison]::Ordinal)) { $raw.Add($key.Substring(6)) }
    foreach ($a in @($windowAumids)) { $raw.Add([string]$a) }
    if ($startId -and $aumidOf -and $aumidOf.ContainsKey($startId)) { $raw.Add([string]$aumidOf[$startId]) }
    if ($startId -and $startId.Contains('\')) { $raw.Add($startId) }
    if ($key -and $key.StartsWith('exe:', [StringComparison]::Ordinal)) { $raw.Add($key.Substring(4).Split('|')[0]) }   # "exe:<caminho>|<janela>" é janela sem app do Iniciar
    $out = New-Object System.Collections.Generic.List[string]
    $seen = @{}
    foreach ($id in $raw) {
        if ($out.Count -ge $max) { break }
        if (-not $id -or $id.Length -gt 520) { continue }
        $lower = $id.ToLowerInvariant()
        if ($seen.ContainsKey($lower)) { continue }
        $seen[$lower] = $true
        $out.Add($id)
    }
    $out.ToArray()   # quem chama envolve em @(): zero itens não devolvem nada
}

# O AUMID de app da Store entre os candidatos (tem "!" e não é caminho): é o que abre o item pelo ActivateForFile; '' se nenhum
function Get-JumpStoreAumid([string[]]$candidates) {
    foreach ($c in @($candidates)) { if ($c -and $c.IndexOf('!') -gt 0 -and $c -notmatch '[\\/]') { return $c } }
    ''
}

# Pode ler ou abrir recentes agora? Só no Modo Dock, fora do Modo Jogo e da tela cheia e com o tipo carregado
function Test-JumpAllowed([bool]$dockMode, [bool]$game, [bool]$fullscreen, [bool]$typeLoaded) {
    $dockMode -and -not $game -and -not $fullscreen -and $typeLoaded
}

# Tipo de ícone aceito da leitura (extensão minúscula de 1 a 8 letras e números, pasta ou item); qualquer outra coisa vira item
function Get-JumpIconType($type) {
    $t = [string]$type
    if ($t -ceq 'pasta' -or $t -ceq 'item' -or $t -cmatch '^[a-z0-9]{1,8}$') { return $t }
    'item'
}

# ---------- Leitura ----------

function Test-JumpReady { [bool]('Notch2.JumpList.Reader' -as [type]) }

# Contexto do app: candidatos a AppID, o AUMID da Store (se for app da Store) e o .exe (para abrir o item com ele)
function Get-JumpContext($app) {
    $key = [string]$app.key
    $startId = $(if ($script:dockIndex.ContainsKey($key)) { [string]$script:dockIndex[$key].startId } else { '' })
    $idx = Get-DockStartIndex
    $windowAumids = @(foreach ($w in @($app.windows)) { $a = $script:dockAumids[[long]$w.id]; if ($a) { [string]$a } })
    $candidates = @(Resolve-JumpAppIds $key $windowAumids $startId $idx.aumidOf $JUMP_CANDIDATES)
    $exe = ''
    if ($key.StartsWith('exe:', [StringComparison]::Ordinal)) { $exe = $key.Substring(4).Split('|')[0] }
    elseif ($startId -and $script:dockTargets.ContainsKey($startId)) { $exe = [string]$script:dockTargets[$startId].exe }
    @{ key = $key; candidates = $candidates; aumid = (Get-JumpStoreAumid $candidates); exe = $exe }
}

# A interface abriu o menu do app $key: lê a lista e responde com dockJumpList (só ao pedido mais novo)
function Request-DockJump([string]$key) {
    $script:jumpGen++
    $gen = $script:jumpGen
    $script:jumpJob = $null   # pedido velho: a leitura dele termina sozinha e o resultado é descartado
    if ($script:jumpLast -and $script:jumpLast.key -cne $key) { $script:jumpLast = $null }
    $app = Find-DockApp $key
    if (-not $app -or -not (Test-JumpAllowed (Test-DockMode) ([bool]$script:gameOn) ([bool]$script:fullscreen) (Test-JumpReady))) { Send-DockJumpList $key @() $null; return }
    $ctx = Get-JumpContext $app
    $ids = @($ctx.candidates)
    $cache = $script:jumpApps[$key]
    if ($cache -and ((Get-Date) - $cache.at).TotalSeconds -lt $cache.ttl) {
        if ($cache.none) { Send-DockJumpList $key @() $ctx; return }
        $ids = @($cache.appId)
    }
    if (-not $ids.Count) { Send-DockJumpList $key @() $ctx; return }
    $script:jumpJob = @{ gen = $gen; key = $key; ctx = $ctx; task = [Notch2.JumpList.Reader]::ReadAsync([string[]]$ids, $JUMP_MAX, $JUMP_TIMEOUT_MS) }
    $jumpPoll.Start()
}

# A leitura terminou: guarda o que funcionou e manda a lista
function Receive-JumpRead($job) {
    if ($job.gen -ne $script:jumpGen) { return }
    $r = $job.task.Result
    $items = @($r.Items)
    $key = $job.key
    if ($items.Count) {
        $script:jumpApps[$key] = @{ appId = [string]$r.AppId; none = $false; at = (Get-Date); ttl = $JUMP_ID_TTL_S; logged = $false }
    } elseif (-not $r.TimedOut) {
        $was = $script:jumpApps[$key]
        $script:jumpApps[$key] = @{ appId = ''; none = $true; at = (Get-Date); ttl = $JUMP_NONE_TTL_S; logged = [bool]($was -and $was.logged) }
        # erro do Windows em todos os candidatos: uma linha por app (o menu volta várias vezes), só com o hr
        if ($r.Tried -gt 0 -and $r.Failed -eq $r.Tried -and -not $script:jumpApps[$key].logged) {
            $script:jumpApps[$key].logged = $true
            Write-NotchLog ('Recentes: o Windows não leu a lista (hr=0x{0:X8}, {1} AppIDs) de {2}' -f $r.Hr, $r.Tried, $key)
        }
    }
    if ($r.TimedOut) { Write-NotchLog "Recentes: a leitura passou de $JUMP_TIMEOUT_MS ms ($key)" }
    Send-DockJumpList $key $items $job.ctx
}

# Manda dockJumpList (até $JUMP_MAX itens) e guarda a lista na memória, para abrir só o que está nela
function Send-DockJumpList([string]$key, $items, $ctx) {
    $byId = @{}
    $list = New-Object System.Collections.Generic.List[object]
    $types = New-Object System.Collections.Generic.List[string]
    foreach ($item in @($items)) {
        if ($list.Count -ge $JUMP_MAX) { break }
        $id = 'j{0}-{1}' -f $script:jumpGen, ($list.Count + 1)
        $type = Get-JumpIconType $item.IconType
        $iconKey = "$JUMP_ICON_PREFIX$type"
        $types.Add($type)
        $byId[$id] = $item
        $list.Add(@{ id = $id; name = [string]$item.Name; icon = $(if ($script:imageCache[$iconKey] -eq $false) { $null } else { $iconKey }) })
    }
    $script:jumpLast = $(if ($byId.Count) { @{ key = $key; at = (Get-Date); ctx = $ctx; items = $byId } } else { $null })
    Send-ToUi @{ type = 'dockJumpList'; key = $key; items = $list.ToArray() }
    if ($types.Count) { Start-JumpIcons $types.ToArray() }
    if ($byId.Count) { $jumpExpire.Stop(); $jumpExpire.Start() }
}

# ---------- Ícones por tipo ----------

# Lê o ícone dos tipos que a interface ainda não tem (uma imagem por tipo; só em segundo plano)
function Start-JumpIcons([string[]]$types) {
    $missing = @($types | Select-Object -Unique | Where-Object { -not $script:imageCache.ContainsKey("$JUMP_ICON_PREFIX$_") -and -not $script:jumpIconWait.ContainsKey($_) })
    if (-not $missing.Count) { return }
    foreach ($t in $missing) { $script:jumpIconWait[$t] = $true }
    $script:jumpIconJobs.Add(@{ types = $missing; task = [Notch2.JumpList.Reader]::IconsAsync([string[]]$missing) })
    $jumpPoll.Start()
}

# PNG de um ícone (pixels BGRA pré-multiplicados, como o Send-AppIcons)
function ConvertTo-JumpIconPng($icon) {
    $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($icon.Width, $icon.Height, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32, $null, $icon.Pixels, $icon.Width * 4)
    $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
    $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bmp))
    $mem = New-Object System.IO.MemoryStream
    $enc.Save($mem)
    $mem.ToArray()
}

# A leitura dos ícones terminou: manda uma imagem por tipo; tipo sem ícone fica marcado (a interface usa o quadradinho)
function Receive-JumpIcons($job) {
    $got = @{}
    foreach ($icon in @($job.task.Result)) {
        $key = "$JUMP_ICON_PREFIX$($icon.Type)"
        try {
            Send-Image $key (ConvertTo-JumpIconPng $icon)
            $script:imageCache[$key] = $true
            $got[[string]$icon.Type] = $true
        } catch { Write-NotchLog "Recentes (ícone): $($_.Exception.GetType().Name)" }
    }
    foreach ($t in $job.types) {
        $script:jumpIconWait.Remove($t)
        if (-not $got.ContainsKey($t)) { $script:imageCache["$JUMP_ICON_PREFIX$t"] = $false }
    }
}

# ---------- Abrir ----------

# A interface pediu para abrir o item $id da lista do app $key: só vale se for da última lista mandada
function Open-DockJump([string]$key, [string]$id) {
    $last = $script:jumpLast
    if (-not $last -or $last.key -cne $key -or -not $id -or -not $last.items.ContainsKey($id) -or ((Get-Date) - $last.at).TotalSeconds -gt $JUMP_LAST_TTL_S) {
        Write-NotchLog 'Recentes: pedido de abrir recusado (fora da última lista)'
        return
    }
    if (-not (Test-JumpAllowed (Test-DockMode) ([bool]$script:gameOn) ([bool]$script:fullscreen) (Test-JumpReady))) { return }
    Set-KeyboardMode $false -NoRestore
    $script:jumpOpenJobs.Add(@{ task = [Notch2.JumpList.Reader]::OpenAsync($last.items[$id], [string]$last.ctx.aumid, [string]$last.ctx.exe) })
    $jumpPoll.Start()
}

# Mensagens da interface: dockJump | dockJumpOpen
function Invoke-DockJumpAction($msg) {
    try {
        switch ([string]$msg.type) {
            'dockJump'     { Request-DockJump ([string]$msg.key) }
            'dockJumpOpen' { Open-DockJump ([string]$msg.key) ([string]$msg.id) }
        }
    } catch { Write-NotchLog "Recentes: $($_.Exception.GetType().Name)" }   # nunca a mensagem: ela poderia ter caminho
}

# ---------- Acompanhamento das leituras em segundo plano ----------

$jumpPoll = New-Object System.Windows.Threading.DispatcherTimer
$jumpPoll.Interval = [TimeSpan]::FromMilliseconds(40)
$jumpPoll.Add_Tick({
    try {
        $job = $script:jumpJob
        if ($job -and $job.task.IsCompleted) { $script:jumpJob = $null; Receive-JumpRead $job }
        # percorre de trás para frente (sem @($lista): no PowerShell 5.1 a conversão da List[object] falha)
        for ($i = $script:jumpIconJobs.Count - 1; $i -ge 0; $i--) {
            $j = $script:jumpIconJobs[$i]
            if ($j.task.IsCompleted) { $script:jumpIconJobs.RemoveAt($i); Receive-JumpIcons $j }
        }
        for ($i = $script:jumpOpenJobs.Count - 1; $i -ge 0; $i--) {
            $j = $script:jumpOpenJobs[$i]
            if (-not $j.task.IsCompleted) { continue }
            $script:jumpOpenJobs.RemoveAt($i)
            if ($j.task.Result -ne 0) { Write-NotchLog "Recentes: não abriu o item (código $($j.task.Result))" }
        }
    } catch { Write-NotchLog "Recentes: $($_.Exception.GetType().Name)" }
    if (-not $script:jumpJob -and $script:jumpIconJobs.Count -eq 0 -and $script:jumpOpenJobs.Count -eq 0) { $jumpPoll.Stop() }
})

# A lista guardada (para abrir) some depois de $JUMP_LAST_TTL_S
$jumpExpire = New-Object System.Windows.Threading.DispatcherTimer
$jumpExpire.Interval = [TimeSpan]::FromSeconds($JUMP_LAST_TTL_S)
$jumpExpire.Add_Tick({ $jumpExpire.Stop(); $script:jumpLast = $null })
