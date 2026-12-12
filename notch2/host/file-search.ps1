# Usa:       Send-ToUi e Set-KeyboardMode (window.ps1); Write-NotchLog (notch2.ps1); Notch2.Files (file-search.cs)
# Expõe:     Invoke-FileSearchAction, Start-FileSearch, Open-FileResult, Open-FileItem, $fileTimer
# Mensagens: fileSearch, fileOpen (U->H); fileResults (H->U)
# ---------- BUSCA DE ARQUIVOS ----------
# Prefixo "/" da busca da aba Apps: procura pelo nome nos arquivos que o Windows já indexou (Windows Search, só leitura).
# O texto vai só da interface ao host e à consulta local: nunca para o log (o log tem só a quantidade e o tempo).
# Só abre ou mostra na pasta o que veio no último resultado (id -> caminho); programa e script nunca rodam pelo Enter.
if ($script:csBundled -notcontains 'file-search.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'file-search.cs'))) -ReferencedAssemblies System.Data } catch { Write-NotchLog "Busca de arquivos (compilar): $_" } }
$FILE_TEXT_MAX = 80    # caracteres do texto buscado que o host aceita (sem a barra)
$FILE_POLL_MS  = 100   # de quanto em quanto tempo olha se a consulta terminou (o timer só roda com consulta pendente)

$script:fileTask      = $null   # consulta em andamento: @{ seq; task }; uma só (a pergunta nova troca a velha)
$script:fileItems     = @{}     # id -> @{ path; kind } do último resultado (só eles abrem)
$script:fileLastState = ''      # último estado mandado: só uma linha de log por mudança de "unavailable" ou "error"

# O que abre ou mostra na pasta; trocável nos testes (nunca abrir arquivo de verdade). Recebe o caminho e a ação ('open' | 'reveal')
$script:fileOpener = { param([string]$path, [string]$action) Open-FileItem $path $action }

function Send-FileResults([int]$seq, [string]$state, $items) {
    Send-ToUi @{ type = 'fileResults'; seq = $seq; state = $state; items = @($items) }
}

# Pergunta nova da interface. Texto vazio cancela a consulta e esquenta a conexão (mandado ao digitar a "/")
function Start-FileSearch([int]$seq, [string]$text) {
    $script:fileTask = $null
    $script:fileItems = @{}
    $text = "$text"
    if ($text.Length -gt $FILE_TEXT_MAX) { $text = $text.Substring(0, $FILE_TEXT_MAX) }
    if (-not $text.Trim()) {
        $fileTimer.Stop()
        try { [void][Notch2.Files.Search]::WarmAsync() } catch { Write-NotchLog "Arquivos: não esquentou ($($_.Exception.GetType().Name))" }
        return
    }
    try {
        $words = [string[]]@([Notch2.Files.Search]::Words($text))
        if ([Notch2.Files.Search]::CharCount($words) -lt [Notch2.Files.Search]::MinChars) { $fileTimer.Stop(); Send-FileResults $seq 'empty' @(); return }
        $script:fileTask = @{ seq = $seq; task = [Notch2.Files.Search]::SearchAsync($words) }
        $fileTimer.Start()
    } catch {
        $fileTimer.Stop()
        Write-NotchLog "Arquivos: busca não começou ($($_.Exception.GetType().Name))"
        Send-FileResults $seq 'error' @()
    }
}

# A consulta terminou: guarda id -> caminho e manda a lista (sem o texto buscado em lugar nenhum do log)
function Complete-FileSearch($job) {
    $state = 'error'
    $items = @()
    $script:fileItems = @{}
    $detail = ''
    if ($job.task.IsFaulted) { $detail = $job.task.Exception.GetBaseException().GetType().Name }
    else {
        $outcome = $job.task.Result
        $state = [string]$outcome.State
        $detail = [string]$outcome.ErrorType
        $userHome = $env:USERPROFILE
        $i = 0
        $items = @(foreach ($hit in $outcome.Items) {
            $id = "f$($job.seq)-$i"
            $i++
            $script:fileItems[$id] = @{ path = [string]$hit.Path; kind = [string]$hit.Kind }
            @{
                id       = $id
                name     = [string]$hit.Name
                folder   = [Notch2.Files.Search]::ShortFolder([string]$hit.Folder, $userHome)
                kind     = [string]$hit.Kind
                modified = $(if ($hit.ModifiedMs -ge 0) { [long]$hit.ModifiedMs } else { $null })
            }
        })
        if ($state -eq 'ok' -or $state -eq 'empty') { Write-NotchLog "Arquivos: $($items.Count) de $($outcome.Found) em $($outcome.Ms) ms" }
    }
    if (($state -eq 'unavailable' -or $state -eq 'error') -and $state -ne $script:fileLastState) { Write-NotchLog "Arquivos: busca $state ($detail)" }
    $script:fileLastState = $state
    Send-FileResults ([int]$job.seq) $state $items
}

$fileTimer = New-Object System.Windows.Threading.DispatcherTimer
$fileTimer.Interval = [TimeSpan]::FromMilliseconds($FILE_POLL_MS)
$fileTimer.Add_Tick({
    try {
        $job = $script:fileTask
        if (-not $job) { $fileTimer.Stop(); return }
        if (-not $job.task.IsCompleted) { return }
        $script:fileTask = $null
        $fileTimer.Stop()
        Complete-FileSearch $job
    } catch { $fileTimer.Stop(); Write-NotchLog "Arquivos: $($_.Exception.GetType().Name)" }
})

# Enter ou "Mostrar na pasta" numa linha: só ids do último resultado; programa e script (Notch2.Files.Search.OpensAsReveal) viram "mostrar na pasta"
function Open-FileResult([string]$id, [string]$action) {
    $entry = if ($id -and $script:fileItems.ContainsKey($id)) { $script:fileItems[$id] } else { $null }
    if (-not $entry -or ($action -cne 'open' -and $action -cne 'reveal')) { Write-NotchLog 'Arquivos: pedido de abrir recusado'; return }
    if ($action -ceq 'open' -and [Notch2.Files.Search]::OpensAsReveal($entry.path)) { $action = 'reveal' }
    Set-KeyboardMode $false -NoRestore
    & $script:fileOpener $entry.path $action
}

# O abridor de verdade: confere que o item ainda existe; pasta abre no Explorer, arquivo abre no app padrão dele
function Open-FileItem([string]$path, [string]$action) {
    try {
        $isDir = [IO.Directory]::Exists($path)
        if (-not $isDir -and -not [IO.File]::Exists($path)) { Write-NotchLog 'Arquivos: o item não existe mais'; return }
        if ($action -eq 'reveal') {
            if (-not [Notch2.Files.Search]::Reveal($path)) { Write-NotchLog 'Arquivos: não deu para mostrar na pasta' }
            return
        }
        if ($isDir) { Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$path`"" } else { Start-Process -FilePath $path }
    } catch { Write-NotchLog "Arquivos: não abriu ($($_.Exception.GetType().Name))" }
}

function Invoke-FileSearchAction($msg) {
    switch ($msg.type) {
        'fileSearch' {
            $seq = 0
            if (-not [int]::TryParse([string]$msg.seq, [ref]$seq)) { return }
            Start-FileSearch $seq ([string]$msg.text)
        }
        'fileOpen' { Open-FileResult ([string]$msg.id) ([string]$msg.action) }
    }
}
