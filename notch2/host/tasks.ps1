# ---------- LISTA DE HOJE: TAREFAS E HÁBITOS ----------
# Tarefas e hábitos do Gustavo (tela Hoje, dentro da Agora, e "> tarefa ..." na busca). Plano: docs/planos/lista-hoje.md; contrato: CONTRATOS.md.
# Ficam só neste PC, em <dados>\tarefas.json (texto legível, como a fila.json: não é lugar para senha). Nunca vão ao celular, ao log nem a ajuste algum.
# Arquivo: { "v": 1, "tarefas": [ { "id", "texto", "dia", "hora", "avisarEm", "feitaDia" } ], "habitos": [ { "id", "texto", "dias", "ultimo", "seguidos", "antesUltimo", "antesSeguidos" } ] }
#   dia, feitaDia e ultimo: "AAAA-MM-DD" do dia local ("" = nenhum). hora: "HH:MM" ou "". avisarEm: milissegundos Unix (0 = nenhum). dias: máscara 1 a 127 (bit 0 = domingo).
# A lista inteira é gravada de uma vez (a ordem do arquivo é a da tela); o host só confere formato e limites, sem conta de data (a virada do dia é conta da interface).
# Gravação atômica: .tmp ao lado, Flush no disco e troca (File.Replace). Se a troca falhar, o arquivo antigo continua e a resposta é "io".
# A lista fica em memória e só muda depois de o disco confirmar. Arquivo preso por outro programa: não lê nem grava, e tenta ler de novo no próximo pedido.
# Arquivo ilegível (ou item torto dentro dele): vai uma cópia tarefas.json.ilegivel-<data> antes de qualquer gravação; sem conseguir copiar, não grava.
# Log: só "Tarefas (<ação>): <tipo do erro>". Nunca o texto, nem a mensagem da exceção (ela pode trazer um pedaço dele).
# Usa:       Send-ToUi, Write-NotchLog e $DATA (notch2.ps1 e window.ps1)
# Expõe:     $TASKS_READY, Send-Tasks, Save-Tasks
# Mensagens: tasks, tasksSave (para a interface: tasks { ok, tasks, habits } e tasksResult { seq, ok, reason })
# Na carga:  só define; não lê nem cria arquivo (a primeira leitura é no primeiro pedido da interface)
$TASKS_READY = $true                                  # capacidade tasks (capabilities.ps1)
$TASKS_FILE = Join-Path $DATA 'tarefas.json'
$TASKS_MAX = 100                                      # tarefas no máximo (50 à vista mais as feitas de ontem)
$HABITS_MAX = 20                                      # hábitos no máximo
$TASK_TEXT_MAX = 120                                  # caracteres por tarefa ou hábito
$TASKS_TRIES = 5                                      # tentativas de ler e de trocar o arquivo
$TASKS_TRY_MS = 30

$script:tasksList = @()                               # tarefas em memória: @{ id; text; day; time; alertAt; doneDay }
$script:habitsList = @()                              # hábitos em memória: @{ id; text; days; last; streak; prevLast; prevStreak }
$script:tasksLoaded = $false                          # false = ainda não leu (ou o arquivo estava preso)
$script:tasksNeedBackup = $false                      # o arquivo no disco está torto: copiar antes da primeira gravação

# Número inteiro dentro da faixa (o JSON do 5.1 traz int, long, decimal ou double; texto e booleano não valem)
function Test-TaskInt($value, [int64]$min, [int64]$max) {
    if ($value -isnot [int] -and $value -isnot [long] -and $value -isnot [double] -and $value -isnot [decimal]) { return $false }
    try {
        if ([math]::Floor([double]$value) -ne [double]$value) { return $false }
        $n = [int64]$value
        return ($n -ge $min -and $n -le $max)
    } catch { return $false }
}

# Dia 'AAAA-MM-DD' (só o formato) ou '' quando $allowEmpty
function Test-TaskDay($value, [bool]$allowEmpty) {
    if ($value -isnot [string]) { return $false }
    if ($allowEmpty -and $value -ceq '') { return $true }
    $value -cmatch '^[0-9]{4}-[0-9]{2}-[0-9]{2}\z'
}

# Texto de uma linha, de 1 a 120 caracteres, com algo além de espaços
function Test-TaskText($value) {
    if ($value -isnot [string]) { return $false }
    if ([string]::IsNullOrWhiteSpace($value) -or $value.Length -gt $TASK_TEXT_MAX) { return $false }
    $value -cnotmatch '[\r\n]'
}

function Test-TaskId($value) {
    ($value -is [string]) -and ($value -cmatch '^[0-9a-f]{16}\z')
}

# Confere os seis campos de uma tarefa e devolve a tabela da memória (ou $null se algo está torto). Os nomes dos campos são os de quem chama
function ConvertTo-TaskItem($id, $text, $day, $time, $alertAt, $doneDay) {
    if (-not (Test-TaskId $id) -or -not (Test-TaskText $text) -or -not (Test-TaskDay $day $false)) { return $null }
    if ($time -isnot [string] -or ($time -cne '' -and $time -cnotmatch '^([01][0-9]|2[0-3]):[0-5][0-9]\z')) { return $null }
    if (-not (Test-TaskInt $alertAt 0 9007199254740991) -or -not (Test-TaskDay $doneDay $true)) { return $null }
    @{ id = $id; text = $text; day = $day; time = $time; alertAt = [int64]$alertAt; doneDay = $doneDay }
}

# Confere os sete campos de um hábito e devolve a tabela da memória (ou $null)
function ConvertTo-HabitItem($id, $text, $days, $last, $streak, $prevLast, $prevStreak) {
    if (-not (Test-TaskId $id) -or -not (Test-TaskText $text)) { return $null }
    if (-not (Test-TaskInt $days 1 127) -or -not (Test-TaskDay $last $true) -or -not (Test-TaskDay $prevLast $true)) { return $null }
    if (-not (Test-TaskInt $streak 0 100000) -or -not (Test-TaskInt $prevStreak 0 100000)) { return $null }
    @{ id = $id; text = $text; days = [int]$days; last = $last; streak = [int]$streak; prevLast = $prevLast; prevStreak = [int]$prevStreak }
}

# Lê o arquivo. state: ok | missing | broken | locked; torn = tinha item torto (descartado)
function Read-TasksFile {
    $result = @{ state = 'missing'; tasks = @(); habits = @(); torn = $false }
    $text = $null
    for ($i = 1; $i -le $TASKS_TRIES; $i++) {
        if (-not [IO.File]::Exists($TASKS_FILE)) { return $result }
        try { $text = [IO.File]::ReadAllText($TASKS_FILE); break }
        catch { if ($i -eq $TASKS_TRIES) { $result.state = 'locked'; return $result }; Start-Sleep -Milliseconds $TASKS_TRY_MS }
    }
    $result.state = 'broken'
    $value = $null
    try { $value = $text | ConvertFrom-Json -ErrorAction Stop } catch { return $result }
    if ($value -isnot [System.Management.Automation.PSCustomObject]) { return $result }
    $version = $value.PSObject.Properties['v']
    $taskRows = $value.PSObject.Properties['tarefas']
    $habitRows = $value.PSObject.Properties['habitos']
    if (-not $version -or -not $taskRows) { return $result }
    if ($version.Value -isnot [int] -or $version.Value -ne 1) { return $result }
    if ($taskRows.Value -isnot [array]) { return $result }
    if ($habitRows -and $habitRows.Value -isnot [array]) { return $result }   # habitos ausente vale vazio; presente e que não é lista é arquivo torto
    $tasks = New-Object System.Collections.ArrayList
    $habits = New-Object System.Collections.ArrayList
    $seen = @{}
    foreach ($raw in $taskRows.Value) {
        $item = $null
        if ($raw -is [System.Management.Automation.PSCustomObject]) { $item = ConvertTo-TaskItem $raw.id $raw.texto $raw.dia $raw.hora $raw.avisarEm $raw.feitaDia }
        if (-not $item -or $seen.ContainsKey($item.id)) { $result.torn = $true; continue }
        $seen[$item.id] = $true
        [void]$tasks.Add($item)
    }
    if ($habitRows) {
        foreach ($raw in $habitRows.Value) {
            $item = $null
            if ($raw -is [System.Management.Automation.PSCustomObject]) { $item = ConvertTo-HabitItem $raw.id $raw.texto $raw.dias $raw.ultimo $raw.seguidos $raw.antesUltimo $raw.antesSeguidos }
            if (-not $item -or $seen.ContainsKey($item.id)) { $result.torn = $true; continue }
            $seen[$item.id] = $true
            [void]$habits.Add($item)
        }
    }
    $result.state = 'ok'
    $result.tasks = @($tasks)
    $result.habits = @($habits)
    $result
}

# Garante a lista em memória. $false = não deu para ler agora (preso): a interface recebe "io" ou ok:false e pode tentar de novo
function Initialize-Tasks {
    if ($script:tasksLoaded) { return $true }
    $file = $null
    try { $file = Read-TasksFile } catch { Write-NotchLog "Tarefas (ler): $($_.Exception.GetType().Name)"; return $false }
    if ($file.state -eq 'locked') { Write-NotchLog 'Tarefas (ler): arquivo preso por outro programa'; return $false }
    $script:tasksList = @($file.tasks)
    $script:habitsList = @($file.habits)
    $script:tasksNeedBackup = ($file.state -eq 'broken') -or $file.torn
    $script:tasksLoaded = $true
    if ($script:tasksNeedBackup) { Write-NotchLog 'Tarefas (ler): arquivo ilegível ou com item torto; a cópia sai antes da primeira gravação' }
    $true
}

# Copia o arquivo torto para tarefas.json.ilegivel-<data> (sem sobrescrever uma cópia anterior). $false = não copiou: então não grava
function Backup-TasksFile {
    try {
        if (-not [IO.File]::Exists($TASKS_FILE)) { return $true }
        $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
        $dest = "$TASKS_FILE.ilegivel-$stamp"
        for ($n = 2; [IO.File]::Exists($dest); $n++) { $dest = "$TASKS_FILE.ilegivel-$stamp-$n" }
        [IO.File]::Copy($TASKS_FILE, $dest)
        $true
    } catch { Write-NotchLog "Tarefas (copiar): $($_.Exception.GetType().Name)"; $false }
}

# Grava a lista inteira por um arquivo ao lado (.tmp) e uma troca: o PC pode cair no meio e sobra o arquivo velho ou o novo, nunca um pela metade.
# $false = não gravou; o arquivo antigo fica como estava e o .tmp é apagado
function Write-TasksFile($tasks, $habits) {
    $tmpFile = "$TASKS_FILE.tmp"
    try {
        $null = New-Item -ItemType Directory -Force -Path $DATA
        $taskRows = @($tasks | ForEach-Object { [ordered]@{ id = [string]$_.id; texto = [string]$_.text; dia = [string]$_.day; hora = [string]$_.time; avisarEm = [int64]$_.alertAt; feitaDia = [string]$_.doneDay } })
        $habitRows = @($habits | ForEach-Object { [ordered]@{ id = [string]$_.id; texto = [string]$_.text; dias = [int]$_.days; ultimo = [string]$_.last; seguidos = [int]$_.streak; antesUltimo = [string]$_.prevLast; antesSeguidos = [int]$_.prevStreak } })
        $doc = [ordered]@{ v = 1; tarefas = $taskRows; habitos = $habitRows }
        $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes((ConvertTo-Json -InputObject $doc -Depth 5))
        $stream = New-Object System.IO.FileStream($tmpFile, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }   # $true: espera chegar ao disco antes da troca
        $lastError = ''
        for ($i = 1; $i -le $TASKS_TRIES; $i++) {
            try {
                if ([IO.File]::Exists($TASKS_FILE)) { [IO.File]::Replace($tmpFile, $TASKS_FILE, [NullString]::Value) }   # NullString: o 5.1 troca $null por texto vazio, que dá erro
                else { [IO.File]::Move($tmpFile, $TASKS_FILE) }
                return $true
            } catch { $lastError = $_.Exception.GetType().Name; Start-Sleep -Milliseconds $TASKS_TRY_MS }
        }
        Write-NotchLog "Tarefas (gravar): $lastError"
    } catch { Write-NotchLog "Tarefas (gravar): $($_.Exception.GetType().Name)" }
    try { if ([IO.File]::Exists($tmpFile)) { [IO.File]::Delete($tmpFile) } } catch { }
    $false
}

# Troca as listas no disco; só então a memória muda. $false = não gravou (cópia do arquivo torto falhou ou a troca falhou)
function Save-TasksLists($tasks, $habits) {
    if ($script:tasksNeedBackup) {
        if (-not (Backup-TasksFile)) { return $false }
        $script:tasksNeedBackup = $false
    }
    if (-not (Write-TasksFile $tasks $habits)) { return $false }
    $script:tasksList = @($tasks)
    $script:habitsList = @($habits)
    $true
}

function ConvertTo-TaskSeq($seq) {
    $value = 0L
    try { $value = [int64]$seq } catch { $value = 0L }
    $value
}

function Send-TasksResult([int64]$seq, [bool]$ok, [string]$reason) {
    Send-ToUi @{ type = 'tasksResult'; seq = $seq; ok = $ok; reason = $reason }
}

# Listas para a interface, na ordem da tela. ok:false = arquivo preso (a tela mostra "Não deu para ler a lista", não o vazio)
function Send-Tasks {
    if (-not (Initialize-Tasks)) { Send-ToUi @{ type = 'tasks'; ok = $false; tasks = @(); habits = @() }; return }
    $tasks = @($script:tasksList | ForEach-Object { @{ id = [string]$_.id; text = [string]$_.text; day = [string]$_.day; time = [string]$_.time; alertAt = [int64]$_.alertAt; doneDay = [string]$_.doneDay } })
    $habits = @($script:habitsList | ForEach-Object { @{ id = [string]$_.id; text = [string]$_.text; days = [int]$_.days; last = [string]$_.last; streak = [int]$_.streak; prevLast = [string]$_.prevLast; prevStreak = [int]$_.prevStreak } })
    Send-ToUi @{ type = 'tasks'; ok = $true; tasks = $tasks; habits = $habits }
}

# Troca as duas listas inteiras. Qualquer item inválido recusa tudo (invalid) e o disco fica como estava. Responde só com tasksResult
function Save-Tasks($msg) {
    $seq = ConvertTo-TaskSeq $msg.seq
    $reason = ''
    try {
        $taskRows = $msg.tasks
        $habitRows = $msg.habits
        $tasks = New-Object System.Collections.ArrayList
        $habits = New-Object System.Collections.ArrayList
        $seen = @{}
        if ($taskRows -isnot [array] -or $habitRows -isnot [array]) { $reason = 'invalid' }
        elseif ($taskRows.Count -gt $TASKS_MAX -or $habitRows.Count -gt $HABITS_MAX) { $reason = 'invalid' }
        else {
            foreach ($raw in $taskRows) {
                $item = $null
                if ($raw -is [System.Management.Automation.PSCustomObject]) { $item = ConvertTo-TaskItem $raw.id $raw.text $raw.day $raw.time $raw.alertAt $raw.doneDay }
                if (-not $item -or $seen.ContainsKey($item.id)) { $reason = 'invalid'; break }
                $seen[$item.id] = $true
                [void]$tasks.Add($item)
            }
            if ($reason -eq '') {
                foreach ($raw in $habitRows) {
                    $item = $null
                    if ($raw -is [System.Management.Automation.PSCustomObject]) { $item = ConvertTo-HabitItem $raw.id $raw.text $raw.days $raw.last $raw.streak $raw.prevLast $raw.prevStreak }
                    if (-not $item -or $seen.ContainsKey($item.id)) { $reason = 'invalid'; break }
                    $seen[$item.id] = $true
                    [void]$habits.Add($item)
                }
            }
            if ($reason -eq '') {
                if (-not (Initialize-Tasks)) { $reason = 'io' }
                elseif (-not (Save-TasksLists @($tasks) @($habits))) { $reason = 'io' }
            }
        }
    } catch { Write-NotchLog "Tarefas (guardar): $($_.Exception.GetType().Name)"; $reason = 'io' }
    Send-TasksResult $seq ($reason -eq '') $reason
}
