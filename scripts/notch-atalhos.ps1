# Atalhos do Notch (pasta Inicializar e Menu Iniciar), só do usuário, sem admin.
# Só define funções (usado por notch.ps1 e iniciar-com-windows.ps1).
# NOTCH_STARTUP_DIR e NOTCH_PROGRAMS_DIR trocam as pastas (testes sem mexer nas reais).

$NOTCH_PS51    = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$NOTCH_CONHOST = "$env:WINDIR\System32\conhost.exe"   # conhost --headless: PowerShell sem janela (o Windows Terminal padrão ignora -WindowStyle Hidden)
$NOTCH_CMD     = "$env:WINDIR\System32\cmd.exe"

# Pasta de atalhos: Startup (inicia com o Windows) ou Programs (Menu Iniciar)
function Get-NotchShortcutDir([string]$kind) {
    if ($kind -eq 'Startup') {
        if ($env:NOTCH_STARTUP_DIR) { return $env:NOTCH_STARTUP_DIR }
        return [Environment]::GetFolderPath('Startup')
    }
    if ($env:NOTCH_PROGRAMS_DIR) { return $env:NOTCH_PROGRAMS_DIR }
    [Environment]::GetFolderPath('Programs')
}

# Linha de comando que abre um .ps1 sem janela: conhost --headless powershell ... -File <script> <extras>
function Get-NotchHeadlessArgs([string]$scriptPath, [string]$extra = '') {
    "--headless `"$NOTCH_PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$scriptPath`"$extra"
}

# Linha completa (com o conhost) para Win32_Process.Create: abre o host do notch (extra: ' -Reabrir', ' -Reinicio'...)
function Get-NotchHostCommandLine([string]$repoRoot, [string]$extra = '') {
    $host2 = Join-Path $repoRoot 'notch2\host\notch2.ps1'
    "`"$NOTCH_CONHOST`" " + (Get-NotchHeadlessArgs $host2 $extra)
}

# Ícone dos atalhos: notch2\notch.ico da raiz ("<arquivo>,0"); $null se a raiz não tem o arquivo (aí o atalho fica com o ícone padrão)
function Get-NotchShortcutIcon([string]$repoRoot) {
    $ico = Join-Path $repoRoot 'notch2\notch.ico'
    if ([IO.File]::Exists($ico)) { return "$ico,0" }
    $null
}

# Os atalhos que existem: onde ficam, para onde apontam e como aparecem
function Get-NotchShortcutSpecs([string]$repoRoot) {
    $host2 = Join-Path $repoRoot 'notch2\host\notch2.ps1'
    $icon = Get-NotchShortcutIcon $repoRoot
    $notchPs1 = Join-Path $repoRoot 'scripts\notch.ps1'
    $cmdFile = Join-Path $repoRoot 'Notch.cmd'
    $startup = Get-NotchShortcutDir 'Startup'
    $programs = Get-NotchShortcutDir 'Programs'
    @(
        @{ name = 'Notch (abre com o Windows)'; inicializar = $true; path = (Join-Path $startup 'Notch.lnk');   target = $NOTCH_CONHOST; args = (Get-NotchHeadlessArgs $host2);              dir = (Split-Path $host2 -Parent); style = 7; desc = 'Notch'; icon = $icon }
        @{ name = 'Notch (Menu Iniciar)';         path = (Join-Path $programs 'Notch.lnk'); target = $NOTCH_CONHOST; args = (Get-NotchHeadlessArgs $host2 ' -Reabrir');   dir = (Split-Path $host2 -Parent); style = 7; desc = 'Abre o Notch (se já estiver aberto, fecha e abre de novo)'; icon = $icon }
        @{ name = 'Notch - manutenção';           path = (Join-Path $programs 'Notch - manutenção.lnk'); target = $NOTCH_CMD; args = "/c `"$cmdFile`""; dir = $repoRoot; style = 1; desc = 'Instalar, atualizar, verificar ou desinstalar o Notch'; icon = $icon }
        @{ name = 'Notch - devolver a barra';     path = (Join-Path $programs 'Notch - devolver a barra.lnk'); target = $NOTCH_CONHOST; args = (Get-NotchHeadlessArgs $notchPs1 ' -Acao DevolverBarra -Sim'); dir = $repoRoot; style = 7; desc = 'Devolve a barra de tarefas do Windows se o notch a deixou escondida'; icon = $icon }
    )
}

# Ícone de um atalho já gravado, no mesmo formato de Get-NotchShortcutIcon ("<arquivo>,0")
function Get-LinkIcon($link) {
    ([string]$link.IconLocation) -replace '\s*,\s*', ','
}

# Estado de cada atalho: ok (existe, aponta para esta raiz, tem o ícone e a dica do notch) | errado (existe, mas aponta para outro lugar ou tem outro ícone ou outra dica) | falta
function Get-NotchShortcutStatus([string]$repoRoot) {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($s in (Get-NotchShortcutSpecs $repoRoot)) {
        $state = 'falta'
        if ([IO.File]::Exists($s.path)) {
            try {
                $l = $shell.CreateShortcut($s.path)
                $iconOk = (-not $s.icon) -or ((Get-LinkIcon $l) -ieq $s.icon)
                $descOk = ([string]$l.Description -ceq [string]$s.desc)   # a dica do atalho também conta: quem atualiza de uma versão com outro texto a recebe nova
                $state = $(if ($l.TargetPath -ieq $s.target -and $l.Arguments -ieq $s.args -and $iconOk -and $descOk) { 'ok' } else { 'errado' })
            } catch { $state = 'errado' }
        }
        @{ name = $s.name; path = $s.path; state = $state }
    }
}

# Cria ou atualiza só o que mudou. Devolve a lista { name; state = ok | criado | atualizado } ; Simulate = só calcula
# SemInicializar: não cria nem atualiza o atalho da pasta Inicializar (abrir com o Windows); os outros 3 seguem
function Install-NotchShortcuts([string]$repoRoot, [switch]$Simulate, [switch]$SemInicializar) {
    $shell = New-Object -ComObject WScript.Shell
    $current = @{}
    foreach ($c in (Get-NotchShortcutStatus $repoRoot)) { $current[$c.path] = $c.state }
    foreach ($s in (Get-NotchShortcutSpecs $repoRoot)) {
        if ($SemInicializar -and $s.inicializar) { continue }
        $was = $current[$s.path]
        if ($was -eq 'ok') { @{ name = $s.name; state = 'ok' }; continue }
        if (-not $Simulate) {
            $null = New-Item -ItemType Directory -Force -Path (Split-Path $s.path -Parent)
            $l = $shell.CreateShortcut($s.path)
            $l.TargetPath = $s.target
            $l.Arguments = $s.args
            $l.WorkingDirectory = $s.dir
            $l.WindowStyle = $s.style
            $l.Description = $s.desc
            if ($s.icon) { $l.IconLocation = $s.icon }
            $l.Save()
        }
        @{ name = $s.name; state = $(if ($was -eq 'falta') { 'criado' } else { 'atualizado' }) }
    }
}

# Apaga os atalhos do notch (só os que ele criou) e a tarefa de logon, se existir. Devolve os nomes removidos.
# OnlyUnder (pasta): só apaga o atalho e a tarefa cujo comando passa por essa pasta (a instalada não leva embora os atalhos do clone)
function Remove-NotchShortcuts([string]$repoRoot, [switch]$Simulate, [string]$OnlyUnder = '') {
    $shell = $null
    foreach ($s in (Get-NotchShortcutSpecs $repoRoot)) {
        if ([IO.File]::Exists($s.path)) {
            if ($OnlyUnder) {
                if (-not $shell) { $shell = New-Object -ComObject WScript.Shell }
                $linkArgs = ''
                try { $linkArgs = [string]$shell.CreateShortcut($s.path).Arguments } catch {}
                if ($linkArgs.IndexOf($OnlyUnder, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
            }
            if (-not $Simulate) { Remove-Item $s.path -ErrorAction SilentlyContinue }
            $s.name
        }
    }
    $tarefa = Get-NotchLogonTask
    if ($tarefa) {
        $minha = $true
        if ($OnlyUnder) {
            $acao = @($tarefa.Actions)[0]
            $minha = [bool]($acao -and ([string]$acao.Arguments).IndexOf($OnlyUnder, [StringComparison]::OrdinalIgnoreCase) -ge 0)
        }
        if ($minha) {
            if (-not $Simulate) { [void](Remove-NotchLogonTask) }
            $NOTCH_TASK_NAME
        }
    }
}

# Tira o "abrir com o Windows" (o Notch.lnk da pasta Inicializar e a tarefa de logon), mas só o que abre o host do notch
# (o comando passa por notch2\host\notch2.ps1): atalho de outra coisa com o mesmo nome fica. Devolve os nomes removidos
function Remove-NotchAutostart {
    $marca = 'notch2\host\notch2.ps1'
    $lnk = Join-Path (Get-NotchShortcutDir 'Startup') 'Notch.lnk'
    if ([IO.File]::Exists($lnk)) {
        $linkArgs = ''
        try { $linkArgs = [string](New-Object -ComObject WScript.Shell).CreateShortcut($lnk).Arguments } catch {}
        if ($linkArgs.IndexOf($marca, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            Remove-Item -LiteralPath $lnk -ErrorAction SilentlyContinue
            'Notch (abre com o Windows)'
        }
    }
    $tarefa = Get-NotchLogonTask
    if ($tarefa) {
        $acao = @($tarefa.Actions)[0]
        if ($acao -and ([string]$acao.Arguments).IndexOf($marca, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            if (Remove-NotchLogonTask) { $NOTCH_TASK_NAME }
        }
    }
}

# ---------- Tarefa agendada de logon (opcional, sem admin) ----------
# A pasta Inicializar só dispara os itens ~10 a 14 s depois do login; a tarefa "ao fazer logon" dispara em ~3 s.
# O atalho da pasta Inicializar pode ficar junto: o host é instância única, o segundo a abrir sai na hora.
$NOTCH_TASK_NAME  = $(if ($env:NOTCH_TASK_NAME) { $env:NOTCH_TASK_NAME } else { 'Notch (abre ao entrar no Windows)' })   # NOTCH_TASK_NAME troca o nome, só para testes
$NOTCH_TASK_DELAY = 'PT3S'   # espera depois do logon (o Explorer termina de subir a barra)
$NOTCH_TASK_DESC  = 'Abre o Notch logo depois do logon (mais cedo que a pasta Inicializar). Desfazer: scripts\iniciar-com-windows.ps1 -SemTarefa'   # texto que aparece no Agendador de Tarefas

function Get-NotchLogonTask { Get-ScheduledTask -TaskName $NOTCH_TASK_NAME -ErrorAction SilentlyContinue }

# Estado da tarefa: ok (existe e abre este host) | errado (existe, mas abre outra coisa) | falta
function Get-NotchLogonTaskState([string]$repoRoot) {
    $t = Get-NotchLogonTask
    if (-not $t) { return 'falta' }
    $a = @($t.Actions)[0]
    $host2 = Join-Path $repoRoot 'notch2\host\notch2.ps1'
    if ($a -and $a.Execute -ieq $NOTCH_CONHOST -and $a.Arguments -ieq (Get-NotchHeadlessArgs $host2)) { 'ok' } else { 'errado' }
}

# Cria ou atualiza a tarefa do usuário atual (sem admin, nível limitado, sem limite de tempo). Devolve ok | criada | atualizada
# Tarefa que já abre este host mas tem outra descrição (versão antiga): troca só a descrição, sem religar uma tarefa que a pessoa desligou
function Install-NotchLogonTask([string]$repoRoot) {
    $was = Get-NotchLogonTaskState $repoRoot
    if ($was -eq 'ok') {
        $t = Get-NotchLogonTask
        if ([string]$t.Description -ceq $NOTCH_TASK_DESC) { return 'ok' }
        try {
            $t.Description = $NOTCH_TASK_DESC
            [void](Set-ScheduledTask -InputObject $t)
            return 'atualizada'
        } catch { return 'ok' }   # descrição velha não pode derrubar a instalação
    }
    $host2 = Join-Path $repoRoot 'notch2\host\notch2.ps1'
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $action = New-ScheduledTaskAction -Execute $NOTCH_CONHOST -Argument (Get-NotchHeadlessArgs $host2) -WorkingDirectory (Split-Path $host2 -Parent)
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $trigger.Delay = $NOTCH_TASK_DELAY
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    # sem limite de tempo (o padrão do Windows encerra a tarefa em 72 h), roda na bateria e não abre uma segunda cópia
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
    [void](Register-ScheduledTask -TaskName $NOTCH_TASK_NAME -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
        -Description $NOTCH_TASK_DESC -Force)
    if ($was -eq 'falta') { 'criada' } else { 'atualizada' }
}

# Apaga a tarefa. Devolve $true se existia
function Remove-NotchLogonTask {
    if (-not (Get-NotchLogonTask)) { return $false }
    Unregister-ScheduledTask -TaskName $NOTCH_TASK_NAME -Confirm:$false -ErrorAction SilentlyContinue
    $true
}
