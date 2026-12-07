# ---------- AGENDA ----------
# Várias agendas (Google, Outlook, iCloud...) pelo link iCal secreto, só leitura. Os links e as cópias ficam só neste note,
# em $DATA (%LOCALAPPDATA%\gustavo-notch, fora do repositório); os links nunca vão para a interface nem para o log.
# Também abre o link de reunião ("Entrar na call"), só de domínios conhecidos.
# Carregado pelo notch2.ps1: usa $DATA, Send-ToUi e Write-NotchLog dele.
Add-Type -AssemblyName System.Net.Http
$AGENDA_FILE      = Join-Path $DATA 'agenda.json'   # { agendas: [ { id, nome, cor, url } ] }
$AGENDA_OLD_CACHE = Join-Path $DATA 'agenda.ics'    # cópia do formato antigo (um link só): vira a da primeira agenda
$AGENDA_EVERY     = 15                              # minutos entre downloads
$AGENDA_STALE     = 5                               # abrir a agenda com cópia mais velha que isso: baixa de novo
$AGENDA_MAX_MB    = 10                              # arquivo maior que isso é recusado
$AGENDA_YEARS     = 1                               # eventos sem repetição de mais de 1 ano atrás ficam de fora (arquivo menor)
$AGENDA_MAX       = 8                               # quantas agendas no máximo (uma cor para cada)
$AGENDA_NAME_MAX  = 30                              # caracteres no nome
$AGENDA_COLORS    = 'sky', 'violet', 'emerald', 'amber', 'rose', 'orange', 'teal', 'fuchsia'   # paleta fixa (a interface traduz em cor)
$MEETING_HOSTS    = 'meet.google.com', 'teams.microsoft.com', 'teams.live.com'               # além de zoom.us e *.zoom.us

$script:agendaTasks     = @{}     # id -> download em andamento
$script:agendaErrors    = @{}     # id -> 'download' | 'format'
$script:agendaAdd       = $null   # agenda nova sendo testada antes de salvar: @{ id; nome; cor; url; seq; task }
$script:agendaAddResult = $null   # resultado da última tentativa de adicionar: @{ seq; error } (error: invalid | duplicate | full | download | format | $null)
$script:agendaHttp      = $null

function Get-AgendaCachePath([string]$id) { Join-Path $DATA "agenda-$id.ics" }
function New-AgendaId { [guid]::NewGuid().ToString('N').Substring(0, 8) }
function Test-AgendaId([string]$id) { $id -cmatch '^[a-f0-9]{8}$' }   # id vira nome de arquivo: só hex

function Save-AgendaList($items) {
    $null = New-Item -ItemType Directory -Force -Path $DATA
    $json = ConvertTo-Json -InputObject @{ agendas = @($items) } -Depth 4 -Compress
    [IO.File]::WriteAllText($AGENDA_FILE, $json, (New-Object Text.UTF8Encoding $false))
}

# Formato antigo ({ url }): vira a lista com uma agenda "Pessoal" e a cópia agenda.ics passa a ser a dela
function Convert-AgendaOld([string]$url) {
    $item = [ordered]@{ id = (New-AgendaId); nome = 'Pessoal'; cor = $AGENDA_COLORS[0]; url = $url }
    Save-AgendaList @($item)
    if (Test-Path $AGENDA_OLD_CACHE) { Move-Item $AGENDA_OLD_CACHE (Get-AgendaCachePath $item.id) -Force }
    Write-NotchLog 'Agenda: link antigo migrado para a lista (Pessoal)'
}

# Agendas salvas, na ordem (cada uma: id, nome, cor, url)
function Get-AgendaList {
    if (-not (Test-Path $AGENDA_FILE)) { return }
    try { $cfg = [IO.File]::ReadAllText($AGENDA_FILE, [Text.Encoding]::UTF8) | ConvertFrom-Json }
    catch { Write-NotchLog "Agenda: agenda.json ilegível ($($_.Exception.GetType().Name))"; return }
    if ($null -eq $cfg.agendas -and $cfg.url) {
        Convert-AgendaOld ([string]$cfg.url)
        $cfg = [IO.File]::ReadAllText($AGENDA_FILE, [Text.Encoding]::UTF8) | ConvertFrom-Json
    }
    $saved = @($cfg.agendas)
    foreach ($a in $saved) {
        if (-not $a -or -not (Test-AgendaId ([string]$a.id)) -or -not $a.url) { continue }
        [ordered]@{
            id   = [string]$a.id
            nome = $(if ("$($a.nome)".Trim()) { "$($a.nome)".Trim() } else { 'Agenda' })
            cor  = $(if ([string]$a.cor -in $AGENDA_COLORS) { [string]$a.cor } else { $AGENDA_COLORS[0] })
            url  = [string]$a.url
        }
    }
}

# Link aceito: https (webcal/webcals viram https), sem espaços. Se é mesmo um iCal, o download confere
function ConvertTo-AgendaUrl([string]$text) {
    $url = "$text".Trim() -replace '^webcals?://', 'https://'
    if ($url.Length -le 2048 -and $url -match '^https://[^\s/?#]+[/?]\S*$') { $url }
}

# Nome limpo (sem quebras, até $AGENDA_NAME_MAX letras); vazio = "Pessoal" (primeira) ou "Agenda N"
function Get-AgendaName([string]$name, [int]$count) {
    $clean = ($name -replace '[\x00-\x1f]', ' ').Trim()
    if ($clean.Length -gt $AGENDA_NAME_MAX) { $clean = $clean.Substring(0, $AGENDA_NAME_MAX).Trim() }
    if ($clean) { $clean } elseif ($count -eq 0) { 'Pessoal' } else { "Agenda $($count + 1)" }
}

# Cor pedida (se for da paleta) ou a primeira ainda sem uso
function Get-AgendaColor([string]$color, $items) {
    if ($color -in $AGENDA_COLORS) { return $color }
    $used = @($items | ForEach-Object { $_.cor })
    $free = @($AGENDA_COLORS | Where-Object { $_ -notin $used })
    if ($free.Count) { $free[0] } else { $AGENDA_COLORS[0] }
}

# Deixa só os eventos que importam: com repetição ou que começam a partir de 1 ano atrás
function Optimize-Agenda([string]$ics) {
    $minYear = (Get-Date).Year - $AGENDA_YEARS
    $parts = $ics -split '(?=BEGIN:VEVENT)'
    $kept = foreach ($p in $parts) {
        if (-not $p.StartsWith('BEGIN:VEVENT')) { $p; continue }
        if ($p -match '(?m)^RRULE' -or $p -notmatch '(?m)^DTSTART[^:\r\n]*:(\d{4})' -or [int]$matches[1] -ge $minYear) { $p }
        elseif ($p -match 'END:VCALENDAR') { 'END:VCALENDAR' }   # o fim do calendário vem colado no último evento
    }
    -join $kept
}

function Get-AgendaHttp {
    if (-not $script:agendaHttp) {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        $script:agendaHttp = New-Object System.Net.Http.HttpClient
        $script:agendaHttp.Timeout = [TimeSpan]::FromSeconds(30)
        $script:agendaHttp.MaxResponseContentBufferSize = $AGENDA_MAX_MB * 1MB
    }
    $script:agendaHttp
}

# Resultado de um download: @{ text } (iCal já enxugado) ou @{ error = 'download' | 'format' }
function Read-AgendaTask($task, [string]$name) {
    if ($task.IsFaulted -or $task.IsCanceled) {
        $reason = if ($task.Exception) { $task.Exception.InnerException.Message } else { 'cancelado' }
        Write-NotchLog "Agenda ($name): falhou o download ($reason)"   # a mensagem do HttpClient não traz o link
        return @{ error = 'download' }
    }
    $text = [Text.Encoding]::UTF8.GetString($task.Result)
    if ($text -notmatch 'BEGIN:VCALENDAR') { Write-NotchLog "Agenda ($name): o link não devolveu um iCal"; return @{ error = 'format' } }
    @{ text = (Optimize-Agenda $text) }
}

function Write-AgendaCache([string]$id, [string]$text) {
    [IO.File]::WriteAllText((Get-AgendaCachePath $id), $text, (New-Object Text.UTF8Encoding $false))
}

# Manda para a interface: cada agenda com a cópia e o status (sem o link)
function Send-Agenda {
    $calendars = foreach ($a in @(Get-AgendaList)) {
        $cache = Get-AgendaCachePath $a.id
        $ics = $null; $at = $null
        if (Test-Path $cache) {
            $ics = [IO.File]::ReadAllText($cache, [Text.Encoding]::UTF8)
            $at = (Get-Item $cache).LastWriteTime.ToUniversalTime().ToString('o')
        }
        @{ id = $a.id; name = $a.nome; color = $a.cor; ics = $ics; fetchedAt = $at; loading = $script:agendaTasks.ContainsKey($a.id); error = $script:agendaErrors[$a.id] }
    }
    Send-ToUi @{ type = 'agenda'; calendars = @($calendars); adding = [bool]$script:agendaAdd; addResult = $script:agendaAddResult; max = $AGENDA_MAX }
}

# Baixa as agendas (ou só uma) sem travar a janela; o agendaPoll confere quando terminou
function Start-AgendaFetch([string]$only) {
    if (-not (Test-ModuleOn 'agenda')) { return }
    foreach ($a in @(Get-AgendaList)) {
        if (($only -and $a.id -ne $only) -or $script:agendaTasks.ContainsKey($a.id)) { continue }
        try { $script:agendaTasks[$a.id] = (Get-AgendaHttp).GetByteArrayAsync($a.url) }
        catch { $script:agendaErrors[$a.id] = 'download'; Write-NotchLog "Agenda ($($a.nome)): não deu para baixar ($($_.Exception.GetType().Name))" }
    }
    if ($script:agendaTasks.Count) { $agendaPoll.Start() }
}

# Confere os downloads que terminaram (chamado pelo agendaPoll); devolve $true se algo mudou
function Update-AgendaTasks {
    $changed = $false
    $items = @(Get-AgendaList)
    foreach ($id in @($script:agendaTasks.Keys)) {
        $task = $script:agendaTasks[$id]
        if (-not $task.IsCompleted) { continue }
        $script:agendaTasks.Remove($id)
        $changed = $true
        $a = $items | Where-Object { $_.id -eq $id } | Select-Object -First 1
        if (-not $a) { continue }   # desconectada enquanto baixava
        $r = Read-AgendaTask $task $a.nome
        if ($r.error) { $script:agendaErrors[$id] = $r.error }
        else { Write-AgendaCache $id $r.text; $script:agendaErrors.Remove($id) }
    }
    $p = $script:agendaAdd
    if ($p -and $p.task.IsCompleted) {
        $script:agendaAdd = $null
        $changed = $true
        $r = Read-AgendaTask $p.task $p.nome
        if (-not $r.error -and $items.Count -ge $AGENDA_MAX) { $r = @{ error = 'full' } }
        if (-not $r.error) {
            $added = [ordered]@{ id = $p.id; nome = $p.nome; cor = $p.cor; url = $p.url }
            Save-AgendaList @($items; $added)
            Write-AgendaCache $p.id $r.text
            Write-NotchLog "Agenda ($($p.nome)): adicionada"
        }
        $script:agendaAddResult = @{ seq = $p.seq; error = $r.error }
    }
    $changed
}

$agendaPoll = New-Object System.Windows.Threading.DispatcherTimer
$agendaPoll.Interval = [TimeSpan]::FromMilliseconds(500)
$agendaPoll.Add_Tick({
    $changed = Update-AgendaTasks
    if (-not $script:agendaTasks.Count -and -not $script:agendaAdd) { $agendaPoll.Stop() }
    if ($changed) { Send-Agenda }
})

$agendaTimer = New-Object System.Windows.Threading.DispatcherTimer
$agendaTimer.Interval = [TimeSpan]::FromMinutes($AGENDA_EVERY)
$agendaTimer.Add_Tick({ Start-AgendaFetch })
$agendaTimer.Start()

# Agenda aberta na interface: manda as cópias e baixa de novo as que estiverem velhas
function Request-Agenda {
    Send-Agenda
    $stale = foreach ($a in @(Get-AgendaList)) {
        $cache = Get-AgendaCachePath $a.id
        if (-not (Test-Path $cache) -or ((Get-Date) - (Get-Item $cache).LastWriteTime).TotalMinutes -ge $AGENDA_STALE) { $a.id }
    }
    if ($stale) { foreach ($id in @($stale)) { Start-AgendaFetch $id }; Send-Agenda }
}

# Adicionar: confere o link e baixa uma vez; só salva se vier um iCal ($seq volta no addResult para a interface saber)
function Add-Agenda([string]$url, [string]$name, [string]$color, [int]$seq) {
    if ($script:agendaAdd) { return }
    $items = @(Get-AgendaList)
    $fail = $null
    if ($items.Count -ge $AGENDA_MAX) { $fail = 'full' }
    elseif (-not $url) { $fail = 'invalid' }
    elseif ($items | Where-Object { $_.url -eq $url }) { $fail = 'duplicate' }
    if ($fail) { $script:agendaAddResult = @{ seq = $seq; error = $fail }; Send-Agenda; return }
    $p = @{ id = (New-AgendaId); nome = (Get-AgendaName $name $items.Count); cor = (Get-AgendaColor $color $items); url = $url; seq = $seq; task = $null }
    try { $p.task = (Get-AgendaHttp).GetByteArrayAsync($url) }
    catch {
        Write-NotchLog "Agenda ($($p.nome)): não deu para baixar ($($_.Exception.GetType().Name))"
        $script:agendaAddResult = @{ seq = $seq; error = 'download' }; Send-Agenda; return
    }
    $script:agendaAdd = $p
    $script:agendaAddResult = $null
    $agendaPoll.Start()
    Send-Agenda
}

# Colar o link: o que estiver copiado (o link não passa pela interface)
function Add-AgendaFromClipboard([string]$name, [string]$color, [int]$seq) {
    $url = try { ConvertTo-AgendaUrl ([System.Windows.Clipboard]::GetText()) } catch { $null }
    Add-Agenda $url $name $color $seq
}

# Renomear e/ou trocar a cor
function Edit-Agenda([string]$id, [string]$name, [string]$color) {
    $items = @(Get-AgendaList)
    $a = $items | Where-Object { $_.id -eq $id } | Select-Object -First 1
    if (-not $a) { return }
    if ("$name".Trim()) { $a.nome = Get-AgendaName $name $items.Count }
    if ($color -in $AGENDA_COLORS) { $a.cor = $color }
    Save-AgendaList $items
    Send-Agenda
}

# Desconectar: apaga o link e a cópia desta agenda
function Remove-Agenda([string]$id) {
    if (-not (Test-AgendaId $id)) { return }
    $items = @(Get-AgendaList)
    $a = $items | Where-Object { $_.id -eq $id } | Select-Object -First 1
    $rest = @($items | Where-Object { $_.id -ne $id })
    if ($rest.Count) { Save-AgendaList $rest } else { Remove-Item $AGENDA_FILE -ErrorAction SilentlyContinue }
    Remove-Item (Get-AgendaCachePath $id) -ErrorAction SilentlyContinue
    $script:agendaTasks.Remove($id)
    $script:agendaErrors.Remove($id)
    if ($a) { Write-NotchLog "Agenda ($($a.nome)): desconectada" }
    Send-Agenda
}

# Link de reunião aceito: https (porta padrão, sem usuário) de Meet, Teams ou Zoom; devolve o link normalizado
function Test-MeetingUrl([string]$text) {
    $uri = $null
    if ("$text".Length -gt 2048 -or -not [Uri]::TryCreate("$text".Trim(), [UriKind]::Absolute, [ref]$uri)) { return }
    if ($uri.Scheme -ne 'https' -or $uri.UserInfo -or -not $uri.IsDefaultPort) { return }
    $h = $uri.Host.ToLowerInvariant()
    if ($h -in $MEETING_HOSTS -or $h -eq 'zoom.us' -or $h.EndsWith('.zoom.us')) { $uri.AbsoluteUri }
}

# "Entrar na call": confere o domínio de novo e abre no navegador padrão (o log leva só o domínio)
function Open-Meeting([string]$url) {
    $safe = Test-MeetingUrl $url
    if (-not $safe) { Write-NotchLog 'Reunião: link recusado (domínio não permitido)'; return }
    try { Start-Process $safe; Write-NotchLog "Reunião: abrindo $(([Uri]$safe).Host)" } catch { Write-NotchLog "Reunião: não abriu ($($_.Exception.GetType().Name))" }
}

# Ao iniciar: baixa uma vez (se já tem link)
Start-AgendaFetch
