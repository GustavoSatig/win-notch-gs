# Compara o host de um commit (-Base) com o host desta pasta carregando os dois "a seco": sem janela, sem ShowDialog,
# sem mutex, sem tocar no notch aberto, na barra, no config.json ou em qualquer arquivo de dados de verdade.
# Rodar:  powershell.exe -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\host-snapshot.ps1 -Base <commit>
#         -Self   compara o commit com ele mesmo (confere que o teste é estável)
#         -Keep   não apaga as pastas temporárias (para olhar os arquivos)
# Como funciona (para cada lado, antigo e novo):
#   - copia o notch2\host (o antigo vem do "git archive" do commit) para uma pasta temporária e põe as DLLs do WebView2 (lib\);
#   - na cópia do notch2.ps1, tira o bloco "Uma instância só" (mutex) e tudo de "Ajustes do notch aplicados" até o fim
#     (Use-NotchSettings e ShowDialog): nada aparece na tela e nada do sistema é mudado;
#   - roda num powershell.exe 5.1 novo, com NOTCH_DATA_DIR temporário e NOTCH_CLAUDE_* apontando para o nada;
#   - no fim da carga grava um arquivo de texto (uma linha por item, em ordem fixa) com: funções (nome + SHA-256 do corpo),
#     variáveis de script (tipo e valor resumido; timers com Interval/IsEnabled), tipos Notch2.* com os membros,
#     $Error, notch2.log sem horário e Get-NotchSettings;
#   - compara os dois arquivos: tem que ser idêntico. Escreve também funcoes.txt (função -> arquivo:linha) do lado novo.
# Efeitos reais da carga: só leitura (HID das baterias, gerenciador de mídia do Windows) e compilação em memória.
param(
    [Parameter(Mandatory)][string]$Base,
    [string]$HostDir,
    [string]$LibDir,
    [string]$OutDir,
    [switch]$Self,
    [switch]$Keep
)

if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
if (-not $HostDir) { $HostDir = Split-Path $PSScriptRoot -Parent }
$HostDir = (Get-ChildItem -LiteralPath $HostDir -Filter notch2.ps1 -File).DirectoryName
$repoRoot = (& git -C $PSScriptRoot rev-parse --show-toplevel).Trim()
if (-not $LibDir) {
    # lib\ é ignorado pelo git: vem do repositório principal (primeiro item do "git worktree list")
    $mainRoot = ((& git -C $repoRoot worktree list --porcelain | Select-Object -First 1) -replace '^worktree ', '').Trim()
    $LibDir = Join-Path $mainRoot 'notch2\host\lib'
}
if (-not (Test-Path (Join-Path $LibDir 'Microsoft.Web.WebView2.Wpf.dll'))) { Write-Host "Sem as DLLs do WebView2 em $LibDir (use -LibDir)" -ForegroundColor Red; exit 2 }
Add-Type -AssemblyName System.IO.Compression.FileSystem

$work = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) ('Temp\host-snapshot-' + [guid]::NewGuid().ToString('n').Substring(0, 8))   # caminho longo (o TEMP pode vir no formato 8.3)
New-Item -ItemType Directory -Force -Path $work | Out-Null

# ---------- trecho que roda dentro do notch2.ps1 copiado ----------
# Logo depois do param(): anota o que já existe (variáveis e funções do próprio PowerShell)
$BASELINE = @'
$__sBaseVars = @{}; foreach ($__sv in Get-Variable) { $__sBaseVars[$__sv.Name] = 1 }
$__sBaseFuncs = @{}; foreach ($__sf in Get-ChildItem Function:) { $__sBaseFuncs[$__sf.Name] = 1 }
'@
# No fim: grava o arquivo de comparação
$DUMP = @'

# ---------- snapshot ----------
$__sOut = New-Object System.Collections.Generic.List[string]
$__sMap = New-Object System.Collections.Generic.List[string]
$__sNorm = { param($t) $t = [string]$t; $t = $t.Replace($env:NOTCH_SNAP_DIR, '<SNAP>').Replace("`r`n", "`n"); $t -replace ', [a-z0-9]{8}, Version=0\.0\.0\.0', ', <asm>, Version=0.0.0.0' }   # o Add-Type dá um nome ao acaso à DLL em memória
$__sHash = { param($t) $sha = [Security.Cryptography.SHA256]::Create(); (($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(([string]$t).Replace("`r`n", "`n").Trim()))) | ForEach-Object { $_.ToString('x2') }) -join '' }
$__sSum = {
    param($v, [int]$d)
    if ($null -eq $v) { return 'null' }
    if ($v -is [string]) { return '"' + (& $__sNorm $v) + '"' }
    if ($v -is [System.Windows.Threading.DispatcherTimer]) { return "Timer(Interval=$($v.Interval.TotalMilliseconds)ms, IsEnabled=$($v.IsEnabled))" }
    if ($v -is [scriptblock]) { return 'scriptblock#' + (& $__sHash $v.ToString()).Substring(0, 12) }
    if ($v -is [bool] -or $v -is [ValueType] -and ($v.GetType().IsPrimitive -or $v -is [enum] -or $v -is [timespan] -or $v -is [guid] -or $v -is [datetime] -or $v -is [decimal])) { return (& $__sNorm $v) }
    if ($v -is [System.Collections.IDictionary]) {
        if ($d -ge 3) { return "{...$($v.Count)}" }
        $keys = @($v.Keys | ForEach-Object { [string]$_ } | Sort-Object)
        return '{' + (($keys | ForEach-Object { "$_=" + (& $__sSum $v[$_] ($d + 1)) }) -join ', ') + '}'
    }
    if ($v -is [System.Collections.IEnumerable]) {
        $items = @($v)
        if ($d -ge 3) { return "[...$($items.Count)]" }
        return "[$($items.Count): " + ((@($items | Select-Object -First 30) | ForEach-Object { & $__sSum $_ ($d + 1) }) -join ', ') + ']'
    }
    return '<' + (& $__sNorm $v.GetType().FullName) + '>'
}

# funções
foreach ($__sf in (Get-ChildItem Function: | Sort-Object Name)) {
    if ($__sBaseFuncs.ContainsKey($__sf.Name)) { continue }
    $__sOut.Add("FUNCTION $($__sf.Name) $((& $__sHash $__sf.ScriptBlock.ToString()))")
    $__sAst = $__sf.ScriptBlock.Ast
    $__sMap.Add("$($__sf.Name)`t$([IO.Path]::GetFileName([string]$__sAst.Extent.File))")
}

# variáveis de script
foreach ($__sv in (Get-Variable | Sort-Object Name)) {
    if ($__sBaseVars.ContainsKey($__sv.Name) -or $__sv.Name.StartsWith('__s')) { continue }
    $__sOut.Add("VAR $($__sv.Name) = $((& $__sSum $__sv.Value 0))")
}

# tipos Notch2*
foreach ($__sa in [AppDomain]::CurrentDomain.GetAssemblies()) {
    try { $__st = $__sa.GetTypes() } catch { continue }
    foreach ($__t in ($__st | Where-Object { $_.FullName -like 'Notch2*' } | Sort-Object FullName)) {
        $__sOut.Add("TYPE $($__t.FullName) public=$($__t.IsPublic) nested=$($__t.IsNested) base=$($__t.BaseType)")
        $__flags = [Reflection.BindingFlags]'Public,NonPublic,Static,Instance,DeclaredOnly'
        foreach ($__m in ($__t.GetMembers($__flags) | ForEach-Object { $_.ToString() } | Sort-Object)) { $__sOut.Add("  MEMBER $__m") }
    }
}

# erros
$__sIdx = 0
$__sErrs = @($Error); [array]::Reverse($__sErrs)
foreach ($__se in $__sErrs) {
    if ($null -eq $__se) { continue }
    $__sIdx++
    $__sOut.Add("ERROR $__sIdx $($__se.FullyQualifiedErrorId) | $(& $__sNorm $__se.Exception.Message)")
}

# log (sem horário)
if (Test-Path $LOG) {
    foreach ($__sl in [IO.File]::ReadAllLines($LOG)) { $__sOut.Add('LOG ' + (& $__sNorm ($__sl -replace '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d ', ''))) }
}

# ajustes lidos do config.json (que não existe: padrões)
try { $__sOut.Add('SETTINGS ' + (& $__sNorm (Get-NotchSettings | ConvertTo-Json -Depth 8 -Compress))) } catch { $__sOut.Add('SETTINGS erro: ' + (& $__sNorm $_)) }

[IO.File]::WriteAllLines($env:NOTCH_SNAP_OUT, $__sOut, (New-Object Text.UTF8Encoding $false))
[IO.File]::WriteAllLines($env:NOTCH_SNAP_OUT + '.funcoes', $__sMap, (New-Object Text.UTF8Encoding $false))
[Environment]::Exit(0)
'@

function Export-Side([string]$label, [string]$source) {
    # monta <work>\<label>\notch2\host com os arquivos do host + lib\
    $dir = Join-Path $work "$label\notch2\host"
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    if ($source -eq 'git') {
        $zip = Join-Path $work "$label.zip"
        & git -C $repoRoot archive --format=zip -o $zip $Base notch2/host
        if ($LASTEXITCODE -ne 0) { throw "git archive falhou para $Base" }
        $tmp = Join-Path $work "$label-zip"
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
        Get-ChildItem (Join-Path $tmp 'notch2\host') -File | Copy-Item -Destination $dir
    } else {
        Get-ChildItem $HostDir -File | Copy-Item -Destination $dir
    }
    Copy-Item $LibDir (Join-Path $dir 'lib') -Recurse
    # notch2.ps1 da cópia: sem o mutex e sem o final (ver o topo deste arquivo)
    $path = Join-Path $dir 'notch2.ps1'
    $raw = [IO.File]::ReadAllText($path).TrimStart([char]0xFEFF)
    $nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
    $lines = $raw -split "\r?\n"
    $start = [array]::IndexOf($lines, '# Uma instância só')
    $stop = -1; for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match '^Remove-Item \$REOPEN_FLAG') { $stop = $i; break } }
    $tail = -1; for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -eq '# Ajustes do notch aplicados antes de a janela aparecer (tamanho certo desde o início)') { $tail = $i; break } }
    $paramAt = -1; for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match '^param\(\[switch\]\$Dev') { $paramAt = $i; break } }
    if ($start -lt 0 -or $stop -lt $start -or $tail -lt 0 -or $paramAt -lt 0 -or $paramAt -gt $start) { throw "não achei os marcadores no notch2.ps1 de $label (início=$start, fim do mutex=$stop, final=$tail, param=$paramAt)" }
    $kept = @($lines[0..$paramAt]) + @($BASELINE -split "\r?\n") + @($lines[($paramAt + 1)..($start - 1)]) + @($lines[($stop + 1)..($tail - 1)]) + @($DUMP -split "\r?\n")
    [IO.File]::WriteAllText($path, ($kept -join $nl), (New-Object Text.UTF8Encoding $true))
    Join-Path $work $label
}

function Invoke-Side([string]$sideDir, [string]$label) {
    $out = Join-Path $sideDir 'snapshot.txt'
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
    $psi.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $sideDir 'notch2\host\notch2.ps1') + '" -Dev'
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $nothing = Join-Path $work 'nao-existe'
    $psi.EnvironmentVariables['NOTCH_DATA_DIR'] = Join-Path $sideDir 'dados'
    $psi.EnvironmentVariables['NOTCH_CLAUDE_SETTINGS'] = Join-Path $nothing 'settings.json'
    $psi.EnvironmentVariables['NOTCH_CLAUDE_JSON'] = Join-Path $nothing 'claude.json'
    $psi.EnvironmentVariables['NOTCH_CLAUDE_DATA_DIR'] = Join-Path $nothing 'Claude-Data'
    $psi.EnvironmentVariables['NOTCH_SNAP_DIR'] = $sideDir
    $psi.EnvironmentVariables['NOTCH_SNAP_OUT'] = $out
    # o PSModulePath do pwsh 7 (se o pai for ele) atrapalha o 5.1: usa o do próprio Windows PowerShell
    $psi.EnvironmentVariables['PSModulePath'] = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'WindowsPowerShell\Modules') + ";$env:ProgramFiles\WindowsPowerShell\Modules;$env:WINDIR\System32\WindowsPowerShell\v1.0\Modules"
    $proc = [System.Diagnostics.Process]::Start($psi)
    $stdout = $proc.StandardOutput.ReadToEndAsync(); $stderr = $proc.StandardError.ReadToEndAsync()
    if (-not $proc.WaitForExit(240000)) { $proc.Kill(); throw "a carga do lado $label passou de 240 s" }
    $so = $stdout.Result; $se = $stderr.Result
    if (-not (Test-Path $out)) { throw "o lado $label não gravou o snapshot (exit $($proc.ExitCode)).`nstdout: $so`nstderr: $se" }
    # a saída da carga também entra na comparação
    $extra = @()
    foreach ($l in ($so -split "\r?\n")) { if ($l.Trim()) { $extra += 'STDOUT ' + $l.Replace($sideDir, '<SNAP>') } }
    foreach ($l in ($se -split "\r?\n")) { if ($l.Trim()) { $extra += 'STDERR ' + $l.Replace($sideDir, '<SNAP>') } }
    if ($extra) { [IO.File]::AppendAllLines($out, [string[]]$extra, (New-Object Text.UTF8Encoding $false)) }
    $out
}

try {
    Write-Host "Preparando as cópias em $work ..."
    $oldDir = Export-Side 'antigo' 'git'
    $newDir = if ($Self) { Export-Side 'novo' 'git' } else { Export-Side 'novo' 'work' }
    Write-Host 'Carregando o host antigo ...'
    $oldOut = Invoke-Side $oldDir 'antigo'
    Write-Host 'Carregando o host novo ...'
    $newOut = Invoke-Side $newDir 'novo'

    $oldLines = [IO.File]::ReadAllLines($oldOut)
    $newLines = [IO.File]::ReadAllLines($newOut)
    $counts = @{}
    foreach ($l in $newLines) { $k = ($l -split ' ')[0]; if (-not $counts.ContainsKey($k)) { $counts[$k] = 0 }; $counts[$k]++ }
    Write-Host ("Itens comparados (lado novo): " + ((($counts.Keys | Sort-Object) | ForEach-Object { "$_=$($counts[$_])" }) -join ', '))

    if ($OutDir) {
        New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
        Copy-Item $oldOut (Join-Path $OutDir 'snapshot-antigo.txt') -Force
        Copy-Item $newOut (Join-Path $OutDir 'snapshot-novo.txt') -Force
        Copy-Item ($newOut + '.funcoes') (Join-Path $OutDir 'funcoes.txt') -Force
    }

    if (($oldLines -join "`n") -ceq ($newLines -join "`n")) {
        Write-Host "SNAPSHOT IDÊNTICO (antigo $Base x $(if ($Self) { 'o mesmo commit' } else { 'esta pasta' }))" -ForegroundColor Green
        $code = 0
    } else {
        # Compare-Object com SyncWindow 0 só marca posição; para mostrar de forma útil compara os conjuntos
        $onlyOld = @(Compare-Object $oldLines $newLines | Where-Object { $_.SideIndicator -eq '<=' } | ForEach-Object { $_.InputObject })
        $onlyNew = @(Compare-Object $oldLines $newLines | Where-Object { $_.SideIndicator -eq '=>' } | ForEach-Object { $_.InputObject })
        Write-Host "SNAPSHOT DIFERENTE: $($onlyOld.Count) linha(s) só no antigo, $($onlyNew.Count) só no novo" -ForegroundColor Red
        $onlyOld | Select-Object -First 40 | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
        $onlyNew | Select-Object -First 40 | ForEach-Object { Write-Host "  + $_" -ForegroundColor Yellow }
        if (-not $onlyOld.Count -and -not $onlyNew.Count) { Write-Host '  (mesmas linhas em outra ordem)' -ForegroundColor Yellow }
        $code = 1
    }
} finally {
    if ($Keep) { Write-Host "Pastas temporárias mantidas em $work" } else { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}
exit $code
