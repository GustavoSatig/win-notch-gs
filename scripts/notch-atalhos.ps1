# Atalhos do Notch 2.0 (pasta Inicializar e Menu Iniciar), só do usuário, sem admin.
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

# Os atalhos que existem: onde ficam, para onde apontam e como aparecem
function Get-NotchShortcutSpecs([string]$repoRoot) {
    $host2 = Join-Path $repoRoot 'notch2\host\notch2.ps1'
    $notchPs1 = Join-Path $repoRoot 'scripts\notch.ps1'
    $cmdFile = Join-Path $repoRoot 'Notch.cmd'
    $startup = Get-NotchShortcutDir 'Startup'
    $programs = Get-NotchShortcutDir 'Programs'
    @(
        @{ name = 'Notch (abre com o Windows)'; path = (Join-Path $startup 'Notch.lnk');   target = $NOTCH_CONHOST; args = (Get-NotchHeadlessArgs $host2);              dir = (Split-Path $host2 -Parent); style = 7; desc = 'Notch 2.0' }
        @{ name = 'Notch (Menu Iniciar)';         path = (Join-Path $programs 'Notch.lnk'); target = $NOTCH_CONHOST; args = (Get-NotchHeadlessArgs $host2 ' -Reabrir');   dir = (Split-Path $host2 -Parent); style = 7; desc = 'Abre o Notch 2.0 (se já estiver aberto, fecha e abre de novo)' }
        @{ name = 'Notch - manutenção';           path = (Join-Path $programs 'Notch - manutenção.lnk'); target = $NOTCH_CMD; args = "/c `"$cmdFile`""; dir = $repoRoot; style = 1; desc = 'Instalar, atualizar, verificar ou desinstalar o Notch 2.0' }
        @{ name = 'Notch - devolver a barra';     path = (Join-Path $programs 'Notch - devolver a barra.lnk'); target = $NOTCH_CONHOST; args = (Get-NotchHeadlessArgs $notchPs1 ' -Acao DevolverBarra -Sim'); dir = $repoRoot; style = 7; desc = 'Devolve a barra de tarefas do Windows se o notch a deixou escondida' }
    )
}

# Estado de cada atalho: ok (existe e aponta para esta raiz) | errado (existe, mas aponta para outro lugar) | falta
function Get-NotchShortcutStatus([string]$repoRoot) {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($s in (Get-NotchShortcutSpecs $repoRoot)) {
        $state = 'falta'
        if ([IO.File]::Exists($s.path)) {
            try {
                $l = $shell.CreateShortcut($s.path)
                $state = $(if ($l.TargetPath -ieq $s.target -and $l.Arguments -ieq $s.args) { 'ok' } else { 'errado' })
            } catch { $state = 'errado' }
        }
        @{ name = $s.name; path = $s.path; state = $state }
    }
}

# Cria ou atualiza só o que mudou. Devolve a lista { name; state = ok | criado | atualizado } ; Simulate = só calcula
function Install-NotchShortcuts([string]$repoRoot, [switch]$Simulate) {
    $shell = New-Object -ComObject WScript.Shell
    $current = @{}
    foreach ($c in (Get-NotchShortcutStatus $repoRoot)) { $current[$c.path] = $c.state }
    foreach ($s in (Get-NotchShortcutSpecs $repoRoot)) {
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
            $l.Save()
        }
        @{ name = $s.name; state = $(if ($was -eq 'falta') { 'criado' } else { 'atualizado' }) }
    }
}

# Apaga os atalhos do notch (só os que ele criou). Devolve os nomes removidos
function Remove-NotchShortcuts([string]$repoRoot, [switch]$Simulate) {
    foreach ($s in (Get-NotchShortcutSpecs $repoRoot)) {
        if ([IO.File]::Exists($s.path)) {
            if (-not $Simulate) { Remove-Item $s.path -ErrorAction SilentlyContinue }
            $s.name
        }
    }
}
